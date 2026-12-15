/* Единая серверная функция Vercel: страницы, вход ведущего и API игры. */
const crypto = require('crypto');
const G = require('../lib/game.js');
const P = require('../lib/pages.js');

const SEC = {
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'"
};
const send = (res, code, body, type = 'text/html; charset=utf-8', extra = {}) => { res.writeHead(code, { ...SEC, 'Content-Type': type, ...extra }); res.end(body); };
const json = (res, obj, code = 200, extra = {}) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8', extra);
const redirect = (res, to, extra = {}) => { res.writeHead(303, { ...SEC, Location: to, ...extra }); res.end(); };
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const secure = req => (req.headers['x-forwarded-proto'] || '') === 'https';
const cookie = (req, name, val, path = '/', maxAge) => `${name}=${val}; Path=${path}; HttpOnly; SameSite=Lax${secure(req) ? '; Secure' : ''}${maxAge !== undefined ? '; Max-Age=' + maxAge : ''}`;
const ip = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim().slice(0, 64);
async function body(req) {
  if (req.body !== undefined) return req.body;
  let d = ''; for await (const ch of req) { d += ch; if (d.length > 2e5) break; } return d;
}
const parseForm = s => typeof s === 'object' && s ? s : Object.fromEntries(new URLSearchParams(String(s || '')));
const parseJson = s => { if (typeof s === 'object' && s) return s; try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };

module.exports = async (req, res) => {
  try {
    await G.init();
    const url = new URL(req.url, 'http://x'), path = url.pathname.replace(/\/+$/, '') || '/', method = req.method, ck = cookies(req);
    const host = G.readHost(ck.lv_host);

    /* ---------- Игрок (вход без аккаунта) ---------- */
    let pid = G.readPid(ck.lv_pid), setPid = {};
    if (!pid && (path === '/' || path.startsWith('/api/')) && !path.startsWith('/api/host')) {
      const t = G.newPid(); pid = G.readPid(t); setPid = { 'Set-Cookie': cookie(req, 'lv_pid', t, '/', 86400 * 30) };
    }
    if (path === '/') return send(res, 200, P.playerPage(), undefined, setPid);
    if (path === '/api/state') return json(res, await G.playerView(pid), 200, setPid);
    if (path === '/api/join' && method === 'POST') { const b = parseJson(await body(req)); return json(res, await G.join(pid, b.name, b.dept), 200, setPid); }
    if (path === '/api/leave' && method === 'POST') return json(res, await G.leave(pid), 200, setPid);
    if (path === '/api/answer' && method === 'POST') { const b = parseJson(await body(req)); return json(res, await G.answer(pid, b.qi, b.v), 200, setPid); }

    /* ---------- Вход ведущего ---------- */
    if (path === '/host/login') {
      if (host) return redirect(res, '/host');
      let lc = ck.lv_lc; if (!lc || !/^[0-9a-f]{32}$/.test(lc)) lc = crypto.randomBytes(16).toString('hex');
      const lcCookie = { 'Set-Cookie': `lv_lc=${lc}; Path=/host/login; HttpOnly; SameSite=Strict${secure(req) ? '; Secure' : ''}` };
      if (method === 'POST') {
        const f = parseForm(await body(req)); let err = '';
        if (f.csrf !== ck.lv_lc) err = 'Сессия устарела. Попробуйте ещё раз.';
        else if (await G.loginBlocked(ip(req))) err = 'Слишком много неудачных попыток. Подождите 10 минут.';
        else if (G.checkHostPassword(f.password)) return redirect(res, '/host', { 'Set-Cookie': cookie(req, 'lv_host', G.hostToken()) });
        else { await G.loginFailed(ip(req)); err = 'Неверный пароль.'; }
        return send(res, 200, P.loginPage({ err, csrf: lc }), undefined, lcCookie);
      }
      return send(res, 200, P.loginPage({ err: '', csrf: lc }), undefined, lcCookie);
    }
    if (path === '/host/logout') {
      if (method === 'POST' && host) { const f = parseForm(await body(req)); if (f.csrf !== host.csrf) return redirect(res, '/host'); }
      return redirect(res, '/host/login', { 'Set-Cookie': cookie(req, 'lv_host', '', '/', 0) });
    }

    /* ---------- Ведущий (только по паролю) ---------- */
    if (path.startsWith('/api/host/')) {
      if (!host) return json(res, { error: 'auth' }, 401);
      if (method === 'POST' && req.headers['x-csrf'] !== host.csrf) return json(res, { error: 'csrf' }, 403);
      const a = path.slice(10), b = method === 'POST' ? parseJson(await body(req)) : {};
      if (a === 'state') return json(res, await G.hostView());
      if (a === 'action' && method === 'POST') return json(res, await G.hostAction(String(b.a || '')));
      if (a === 'questions' && method === 'GET') return json(res, { questions: await G.listQuestions(), deps: G.DEPS });
      if (a === 'questions' && method === 'POST') {
        try { return json(res, { ok: true, count: await G.saveQuestions(Array.isArray(b.questions) ? b.questions : []) }); }
        catch (e) { return json(res, { ok: false, msg: e.message }); }
      }
      if (a === 'preset' && method === 'POST') {
        const list = b.name === 'full' ? G.FULL : b.name === 'people' ? G.PEOPLE : b.name === 'test' ? G.TEST : null;
        if (!list) return json(res, { ok: false, msg: 'Неизвестный набор' });
        return json(res, { ok: true, count: await G.saveQuestions(list) });
      }
      return json(res, { error: 'unknown' }, 404);
    }
    if (path === '/host' || path === '/host/questions') {
      if (!host) return redirect(res, '/host/login');
      return send(res, 200, path === '/host' ? P.hostPage({ csrf: host.csrf }) : P.editorPage({ csrf: host.csrf }));
    }
    return send(res, 404, 'Не найдено', 'text/plain; charset=utf-8');
  } catch (e) {
    console.error('evolet-live:', e);
    const msg = /HOST_PASSWORD|DATABASE_URL/.test(e.message) ? 'Сервер не настроен: ' + e.message + '. См. README.' : 'Ошибка сервера. Попробуйте ещё раз.';
    if ((req.url || '').startsWith('/api/')) return json(res, { ok: false, msg }, 500);
    return send(res, 500, msg, 'text/plain; charset=utf-8');
  }
};
