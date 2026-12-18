/* Evolet Live — серверная логика: база, сессии, викторина. Ответы и баллы считает только сервер. */
const crypto = require('crypto');
const { DEPS, TEST, FULL, PEOPLE } = require('./presets.js');
const DK = Object.keys(DEPS);
const GRACE = 1500, COUNTDOWN = 3000;

/* ---------- База (Neon Postgres; LOCAL_PG — для локальной проверки) ---------- */
let q;
function db() {
  if (q) return q;
  if (process.env.LOCAL_PG) { const { Pool } = require('pg'); const p = new Pool({ connectionString: process.env.LOCAL_PG }); q = (t, a = []) => p.query(t, a).then(r => r.rows); }
  else {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error('DATABASE_URL не задан');
    const { neon } = require('@neondatabase/serverless'); const s = neon(url); q = (t, a = []) => s.query(t, a);
  }
  return q;
}
let ready = null;
function init() {
  return ready ??= (async () => {
    const sql = db();
    // Таблицы с префиксом live_, чтобы игру можно было держать в одной базе с другими
    await sql(`CREATE TABLE IF NOT EXISTS live_questions(id SERIAL PRIMARY KEY, pos INTEGER NOT NULL, type TEXT NOT NULL CHECK (type IN ('ch','ord','poll')),
      q TEXT NOT NULL, opts JSONB NOT NULL DEFAULT '[]', answer INTEGER, fact TEXT NOT NULL DEFAULT '', lim INTEGER NOT NULL DEFAULT 20, dep TEXT NOT NULL DEFAULT '')`);
    await sql(`CREATE TABLE IF NOT EXISTS live_state(id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), sess TEXT, phase TEXT NOT NULL DEFAULT 'none', qi INTEGER NOT NULL DEFAULT 0,
      started BIGINT NOT NULL DEFAULT 0, qs JSONB NOT NULL DEFAULT '[]', updated BIGINT NOT NULL DEFAULT 0)`);
    await sql(`CREATE TABLE IF NOT EXISTS live_players(id TEXT NOT NULL, sess TEXT NOT NULL, name TEXT NOT NULL, dept TEXT NOT NULL, joined BIGINT NOT NULL, PRIMARY KEY(sess,id))`);
    await sql(`CREATE TABLE IF NOT EXISTS live_answers(sess TEXT NOT NULL, pid TEXT NOT NULL, qi INTEGER NOT NULL, v JSONB NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY(sess,pid,qi))`);
    await sql(`CREATE TABLE IF NOT EXISTS live_login_attempts(ip TEXT NOT NULL, ts BIGINT NOT NULL)`);
    await sql(`INSERT INTO live_state(id) VALUES(1) ON CONFLICT DO NOTHING`);
    const [{ n }] = await sql('SELECT COUNT(*)::int AS n FROM live_questions');
    if (!n) await saveQuestions(TEST);
  })().catch(e => { ready = null; throw e; });
}

/* ---------- Вопросы ---------- */
function cleanQuestion(x) {
  const type = ['ch', 'ord', 'poll'].includes(x.type) ? x.type : null;
  if (!type) throw new Error('Неизвестный тип вопроса');
  const text = String(x.q || '').trim().slice(0, 300);
  if (!text) throw new Error('Пустой текст вопроса');
  let opts = Array.isArray(x.opts) ? x.opts.map(o => String(o || '').trim().slice(0, 120)).filter(Boolean) : [];
  let answer = null;
  if (type === 'ch') {
    if (opts.length < 2 || opts.length > 4) throw new Error(`«${text.slice(0, 40)}…»: нужно от 2 до 4 вариантов`);
    answer = x.answer | 0; if (answer < 0 || answer >= opts.length) throw new Error(`«${text.slice(0, 40)}…»: не выбран верный вариант`);
  } else if (type === 'ord') {
    if (opts.length < 3 || opts.length > 7) throw new Error(`«${text.slice(0, 40)}…»: в цепочке нужно от 3 до 7 этапов`);
  } else opts = [];
  const lim = Math.min(120, Math.max(5, x.lim | 0 || (type === 'ord' ? 45 : 20)));
  let dep = String(x.dep || '').trim(); if (!DK.includes(dep)) dep = type === 'ch' && DK.includes(opts[answer]) ? opts[answer] : '';
  return { type, q: text, opts, answer, fact: String(x.fact || '').trim().slice(0, 400), lim, dep };
}
async function listQuestions() {
  return (await db()('SELECT id,type,q,opts,answer,fact,lim,dep FROM live_questions ORDER BY pos,id'));
}
async function saveQuestions(list) {
  const clean = list.map(cleanQuestion);
  if (!clean.length) throw new Error('Нужен хотя бы один вопрос');
  if (clean.length > 60) throw new Error('Не больше 60 вопросов');
  const sql = db();
  await sql('DELETE FROM live_questions');
  for (let i = 0; i < clean.length; i++) { const c = clean[i]; await sql('INSERT INTO live_questions(pos,type,q,opts,answer,fact,lim,dep) VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8)', [i, c.type, c.q, JSON.stringify(c.opts), c.answer, c.fact, c.lim, c.dep]); }
  return clean.length;
}

/* ---------- Подписанные cookie ---------- */
const secret = () => crypto.createHash('sha256').update('evolet-live:' + (process.env.SESSION_SECRET || process.env.HOST_PASSWORD || '')).digest();
const sign = v => v + '.' + crypto.createHmac('sha256', secret()).update(v).digest('base64url');
function unsign(t) {
  if (!t || !t.includes('.')) return null;
  const i = t.lastIndexOf('.'), v = t.slice(0, i), s = t.slice(i + 1), w = crypto.createHmac('sha256', secret()).update(v).digest('base64url');
  return s.length === w.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(w)) ? v : null;
}
function hostToken() { return sign('host:' + (Date.now() + 12 * 3600e3) + ':' + crypto.randomBytes(16).toString('hex')); }
function readHost(t) { const v = unsign(t); if (!v) return null; const [k, exp, csrf] = v.split(':'); return k === 'host' && +exp > Date.now() ? { csrf } : null; }
const newPid = () => sign('p' + crypto.randomBytes(12).toString('hex'));
const readPid = t => { const v = unsign(t); return v && v.startsWith('p') ? v : null; };
function checkHostPassword(pw) {
  const want = process.env.HOST_PASSWORD || '';
  if (!want) throw new Error('HOST_PASSWORD не задан');
  const a = crypto.createHash('sha256').update(String(pw || '')).digest(), b = crypto.createHash('sha256').update(want).digest();
  return crypto.timingSafeEqual(a, b);
}
async function loginBlocked(ip) {
  const sql = db(); await sql('DELETE FROM live_login_attempts WHERE ts<$1', [Date.now() - 3600e3]);
  const [r] = await sql('SELECT COUNT(*)::int AS n FROM live_login_attempts WHERE ip=$1 AND ts>$2', [ip, Date.now() - 600e3]);
  return r.n >= 10;
}
const loginFailed = ip => db()('INSERT INTO live_login_attempts(ip,ts) VALUES($1,$2)', [ip, Date.now()]);

/* ---------- Состояние игры ---------- */
async function getState() { const [s] = await db()('SELECT * FROM live_state WHERE id=1'); s.started = Number(s.started); s.updated = Number(s.updated); s.qi = Number(s.qi); return s; }
async function setState(patch) {
  const s = Object.assign(await getState(), patch, { updated: Date.now() });
  await db()('UPDATE live_state SET sess=$1,phase=$2,qi=$3,started=$4,qs=$5::jsonb,updated=$6 WHERE id=1', [s.sess, s.phase, s.qi, s.started, JSON.stringify(s.qs), s.updated]);
  return s;
}
const isCorrect = (Q, v) => Q.type === 'ch' ? v === Q.answer : Q.type === 'ord' ? Array.isArray(v) && v.length === Q.opts.length && v.every((x, i) => x === i) : false;
/* Баллы: до 1000 за скорость, ×2 за «Чужое поле», +200 за серию от 3 верных подряд */
function scoreOf(qs, ans, dept, upto) {
  let tot = 0, streak = 0, alien = 0, last = null;
  for (let k = 0; k <= upto && k < qs.length; k++) {
    const Q = qs[k]; if (Q.type === 'poll') { if (k === upto) last = null; continue; }
    const a = ans[k]; let pts = 0, ok = false, al = false, base = 0, bonus = 0;
    if (a && isCorrect(Q, a.v)) {
      ok = true; streak++; base = Math.round(1000 * (1 - 0.5 * Math.min(1, a.ms / (Q.lim * 1000)))); pts = base;
      if (Q.dep && dept && Q.dep !== dept) { pts *= 2; alien++; al = true; }
      if (streak >= 3) { bonus = 200; pts += 200; } tot += pts;
    } else streak = 0;
    if (k === upto) last = { ok, pts, base, alien: al, streakBonus: bonus, streak, answered: !!a, sec: a ? Math.round(a.ms / 100) / 10 : null };
  }
  return { tot, streak, alien, last };
}
const PCACHE = new Map();
async function cachedPlayers(sess, ttl = 1200) {
  const c = PCACHE.get(sess); if (c && Date.now() - c.t < ttl) return c.v;
  const v = await playersWithAnswers(sess); PCACHE.set(sess, { t: Date.now(), v }); if (PCACHE.size > 5) PCACHE.delete(PCACHE.keys().next().value); return v;
}
function ranking(s, players, upto) {
  return players.map(p => ({ id: p.id, name: p.name, dept: p.dept, ...scoreOf(s.qs, p.ans, p.dept, upto) })).sort((a, b) => b.tot - a.tot);
}
async function playersWithAnswers(sess) {
  const sql = db();
  const pl = await sql('SELECT id,name,dept,joined FROM live_players WHERE sess=$1 ORDER BY joined', [sess]);
  const an = await sql('SELECT pid,qi,v,ms FROM live_answers WHERE sess=$1', [sess]);
  const by = {}; for (const a of an) (by[a.pid] ??= {})[a.qi] = { v: a.v, ms: a.ms };
  return pl.map(p => ({ ...p, ans: by[p.id] || {} }));
}
/* Переход к показу ответа, когда время вышло или ответили все */
async function autoReveal(s, players) {
  if (s.phase !== 'question') return s;
  const Q = s.qs[s.qi]; const over = Date.now() > s.started + Q.lim * 1000 + 300;
  const all = players.length > 0 && players.every(p => p.ans[s.qi]);
  return over || all ? setState({ phase: 'reveal' }) : s;
}
function board(s, players, upto) {
  const rows = ranking(s, players, upto), prev = upto > 0 ? ranking(s, players, upto - 1) : null;
  const prevRank = {}; if (prev) prev.forEach((r, i) => prevRank[r.id] = i + 1);
  const dep = {}; rows.forEach(r => (dep[r.dept] ??= []).push(r.tot));
  const depts = Object.entries(dep).map(([d, a]) => ({ d, avg: Math.round(a.reduce((x, y) => x + y, 0) / a.length), n: a.length })).sort((a, b) => b.avg - a.avg);
  const al = [...rows].sort((a, b) => b.alien - a.alien)[0];
  return { total: rows.length, top: rows.slice(0, 10).map((r, i) => ({ name: r.name, dept: r.dept, tot: r.tot, streak: r.streak, move: prev && prevRank[r.id] ? prevRank[r.id] - (i + 1) : 0 })), depts, alien: al && al.alien ? { name: al.name, n: al.alien } : null };
}
/* Порядок этапов цепочки для показа (перемешан, одинаково для всех) */
function shuffled(n, seed) {
  const a = [...Array(n).keys()]; let x = seed | 0;
  const R = () => { x = x + 0x6D2B79F5 | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let i = n - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0;[a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const publicQ = (Q, k) => ({ type: Q.type, q: Q.q, lim: Q.lim, opts: Q.type === 'ch' ? Q.opts : [], items: Q.type === 'ord' ? shuffled(Q.opts.length, k * 7 + 3).map(ix => ({ ix, t: Q.opts[ix] })) : [] });

/* ---------- Игрок ---------- */
async function playerView(pid) {
  const s = await getState();
  const out = { phase: s.phase, qi: s.qi, n: s.qs.length, sess: s.sess, deps: DEPS, now: Date.now() };
  if (!s.sess || s.phase === 'none') return out;
  const [me] = await db()('SELECT name,dept FROM live_players WHERE sess=$1 AND id=$2', [s.sess, pid]);
  if (!me) return { ...out, joined: false };
  if (s.phase === 'lobby') { const [c] = await db()('SELECT COUNT(*)::int AS n FROM live_players WHERE sess=$1', [s.sess]); out.players = c.n; }
  const ansRows = await db()('SELECT qi,v,ms FROM live_answers WHERE sess=$1 AND pid=$2', [s.sess, pid]);
  const ans = {}; ansRows.forEach(a => ans[a.qi] = { v: a.v, ms: a.ms });
  const upto = s.phase === 'lobby' ? -1 : s.phase === 'question' ? s.qi - 1 : s.phase === 'end' ? s.qs.length : s.qi;
  const sc = scoreOf(s.qs, ans, me.dept, upto);
  Object.assign(out, { joined: true, me: { name: me.name, dept: me.dept, tot: sc.tot, streak: sc.streak } });
  if (s.phase === 'question') {
    const Q = s.qs[s.qi], [c] = await db()('SELECT (SELECT COUNT(*)::int FROM live_players WHERE sess=$1) AS p, (SELECT COUNT(*)::int FROM live_answers WHERE sess=$1 AND qi=$2) AS a', [s.sess, s.qi]);
    Object.assign(out, { q: publicQ(Q, s.qi), answered: !!ans[s.qi], starts: s.started, ends: s.started + Q.lim * 1000, players: c.p, answeredCount: c.a });
  }
  if (s.phase === 'reveal' || s.phase === 'board') {
    const Q = s.qs[s.qi]; out.qtype = Q.type; out.qtext = Q.q;
    if (Q.type === 'ch') { out.correct = Q.opts[Q.answer]; out.correctIx = Q.answer; out.mine = ans[s.qi] ? ans[s.qi].v : null; }
    if (Q.type === 'ord') out.order = Q.opts;
    if (Q.type !== 'poll') {
      out.result = scoreOf(s.qs, ans, me.dept, s.qi).last;
      const rows = ranking(s, await cachedPlayers(s.sess), s.qi), i = rows.findIndex(r => r.id === pid);
      out.rank = i + 1; out.of = rows.length; out.gap = i > 0 ? rows[i - 1].tot - rows[i].tot : 0;
    }
  }
  if (s.phase === 'end') {
    const rows = ranking(s, await cachedPlayers(s.sess), s.qs.length), i = rows.findIndex(r => r.id === pid);
    out.rank = i + 1; out.of = rows.length; out.alienCount = i >= 0 ? rows[i].alien : 0;
  }
  return out;
}
async function join(pid, name, dept) {
  name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 30); dept = String(dept || '');
  if (!name) return { ok: false, msg: 'Введите имя' };
  if (!DK.includes(dept)) return { ok: false, msg: 'Выберите отдел' };
  const s = await getState();
  if (!s.sess || s.phase === 'none') return { ok: false, msg: 'Ведущий ещё не открыл игру. Подождите немного.' };
  await db()('INSERT INTO live_players(id,sess,name,dept,joined) VALUES($1,$2,$3,$4,$5) ON CONFLICT (sess,id) DO UPDATE SET name=EXCLUDED.name, dept=EXCLUDED.dept', [pid, s.sess, name, dept, Date.now()]);
  return { ok: true };
}
async function leave(pid) {
  const s = await getState(); if (!s.sess) return { ok: true };
  await db()('DELETE FROM live_answers WHERE sess=$1 AND pid=$2', [s.sess, pid]);
  await db()('DELETE FROM live_players WHERE sess=$1 AND id=$2', [s.sess, pid]);
  PCACHE.delete(s.sess);
  return { ok: true };
}
async function answer(pid, qi, v) {
  const s = await getState();
  if (s.phase !== 'question' || +qi !== s.qi) return { ok: false, msg: 'Вопрос уже закрыт' };
  const Q = s.qs[s.qi], ms = Date.now() - s.started;
  if (ms < -300) return { ok: false, msg: 'Вопрос ещё не начался' };
  if (ms > Q.lim * 1000 + GRACE) return { ok: false, msg: 'Время вышло' };
  const [me] = await db()('SELECT 1 FROM live_players WHERE sess=$1 AND id=$2', [s.sess, pid]);
  if (!me) return { ok: false, msg: 'Сначала войдите в игру' };
  let val;
  if (Q.type === 'ch') { val = v | 0; if (val < 0 || val >= Q.opts.length) return { ok: false, msg: 'Неверный вариант' }; }
  else if (Q.type === 'poll') { val = v | 0; if (val < 0 || val >= DK.length) return { ok: false, msg: 'Неверный вариант' }; }
  else { if (!Array.isArray(v) || v.length !== Q.opts.length) return { ok: false, msg: 'Расставьте все этапы' }; val = v.map(x => x | 0); if (new Set(val).size !== val.length) return { ok: false, msg: 'Этапы повторяются' }; }
  const r = await db()('INSERT INTO live_answers(sess,pid,qi,v,ms) VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT DO NOTHING RETURNING qi', [s.sess, pid, s.qi, JSON.stringify(val), Math.max(0, ms)]);
  return r.length ? { ok: true } : { ok: false, msg: 'Ответ уже принят' };
}

/* ---------- Ведущий ---------- */
async function hostView() {
  let s = await getState();
  if (!s.sess || s.phase === 'none') return { phase: 'none', qcount: (await listQuestions()).length };
  const players = await playersWithAnswers(s.sess);
  s = await autoReveal(s, players);
  const out = { phase: s.phase, qi: s.qi, n: s.qs.length, sess: s.sess, now: Date.now(), players: players.length, names: players.slice(-60).map(p => ({ name: p.name, dept: p.dept })) };
  const Q = s.qs[s.qi];
  if (s.phase === 'question') Object.assign(out, { q: publicQ(Q, s.qi), starts: s.started, ends: s.started + Q.lim * 1000, answered: players.filter(p => p.ans[s.qi]).length });
  if (s.phase === 'reveal') {
    out.q = { ...publicQ(Q, s.qi), answer: Q.answer, order: Q.type === 'ord' ? Q.opts : [], fact: Q.fact };
    if (Q.type === 'ch') out.counts = Q.opts.map((_, j) => players.filter(p => p.ans[s.qi] && p.ans[s.qi].v === j).length);
    if (Q.type === 'ord') out.okCount = players.filter(p => p.ans[s.qi] && isCorrect(Q, p.ans[s.qi].v)).length;
    if (Q.type !== 'poll') { const f = players.filter(p => p.ans[s.qi] && isCorrect(Q, p.ans[s.qi].v)).sort((a, b) => a.ans[s.qi].ms - b.ans[s.qi].ms)[0]; if (f) out.fastest = { name: f.name, dept: f.dept, sec: Math.round(f.ans[s.qi].ms / 100) / 10 }; out.answeredTotal = players.filter(p => p.ans[s.qi]).length; }
    if (Q.type === 'poll') out.poll = DK.map((d, j) => ({ d, c: players.filter(p => p.ans[s.qi] && p.ans[s.qi].v === j).length })).sort((a, b) => b.c - a.c).slice(0, 8);
  }
  if (s.phase === 'board' || s.phase === 'end') out.board = board(s, players, s.phase === 'end' ? s.qs.length : s.qi);
  return out;
}
async function hostAction(a) {
  const s = await getState();
  switch (a) {
    case 'new': {
      const qs = await listQuestions(); if (!qs.length) return { ok: false, msg: 'Сначала добавьте вопросы' };
      const sess = 's' + Date.now().toString(36);
      await setState({ sess, phase: 'lobby', qi: 0, started: 0, qs: qs.map(({ id, ...x }) => x) });
      await db()('DELETE FROM live_players WHERE sess<>$1', [sess]);
      await db()('DELETE FROM live_answers WHERE sess<>$1', [sess]);
      return { ok: true };
    }
    case 'start': if (s.phase !== 'lobby') break; await setState({ phase: 'question', qi: 0, started: Date.now() + COUNTDOWN }); return { ok: true };
    case 'reveal': if (s.phase !== 'question') break; await setState({ phase: 'reveal' }); return { ok: true };
    case 'board': if (s.phase !== 'reveal') break;
      if (s.qs[s.qi].type === 'poll') return hostAction('next');
      await setState({ phase: 'board' }); return { ok: true };
    case 'next': if (s.phase !== 'board' && s.phase !== 'reveal') break;
      if (s.qi + 1 < s.qs.length) await setState({ phase: 'question', qi: s.qi + 1, started: Date.now() + COUNTDOWN }); else await setState({ phase: 'end' });
      return { ok: true };
    case 'finish': if (!['question', 'reveal', 'board'].includes(s.phase)) break; await setState({ phase: 'end' }); return { ok: true };
    case 'stop': await setState({ phase: 'none', sess: null, qs: [] }); return { ok: true };
  }
  return { ok: false, msg: 'Действие недоступно сейчас' };
}

module.exports = { DEPS, DK, TEST, FULL, PEOPLE, init, db, listQuestions, saveQuestions, hostToken, readHost, newPid, readPid, checkHostPassword, loginBlocked, loginFailed, playerView, join, leave, answer, hostView, hostAction };
