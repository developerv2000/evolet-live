/* Evolet Live — экран игрока (телефон). Только показывает; ответы и баллы считает сервер. */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SH = ["▲", "◆", "●", "■"];
const LOGO = '<div class="logo"><i><b></b><b></b><b></b><b></b></i>Evolet <em>Live</em></div>';
function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); }
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
let S = null, skew = 0, sel = {}, lastKey = "", lastSig = "", busy = false, fails = 0, lastResKey = "";
let myName = "", myDept = "";
try { myName = localStorage.getItem("evlive-name") || ""; myDept = localStorage.getItem("evlive-dept") || ""; } catch (e) {}
const now = () => Date.now() + skew;

async function api(path, body) {
  try {
    const r = await fetch("/api/" + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json(); fails = 0; offline(false); return j;
  } catch (e) { if (++fails >= 2) offline(true); return null; }
}
function offline(on) {
  let b = $("offline");
  if (on && !b) { b = document.createElement("div"); b.id = "offline"; b.className = "offline"; b.textContent = "Нет связи — переподключаемся…"; document.body.appendChild(b); }
  if (!on && b) b.remove();
}
async function poll() {
  if (busy) return;
  const d = await api("state"); if (!d || d.error) return;
  skew = d.now - Date.now(); S = d;
  const key = d.sess + ":" + d.phase + ":" + d.qi; if (key !== lastKey) { lastKey = key; sel = {}; }
  if (!d.joined && d.sess && d.phase !== "none" && myName && myDept && poll.tried !== d.sess && poll.tried !== "left:" + d.sess) { poll.tried = d.sess; await join(true); return; }
  render();
}
async function join(silent) {
  const r = await api("join", { name: myName, dept: myDept });
  if (r && r.ok) { buzz(30); lastSig = ""; poll(); } else if (!silent) toast((r && r.msg) || "Нет связи с сервером");
}
const ring = (left, lim, sz) => { const p = Math.max(0, Math.min(1, left / lim)); return `<div class="ring ${left <= 5000 ? "hot" : ""}" style="--p:${p};--sz:${sz}px"><svg viewBox="0 0 100 100"><circle class="bgc" cx="50" cy="50" r="45"/><circle class="fg" cx="50" cy="50" r="45"/></svg><span>${Math.ceil(left / 1000)}</span></div>`; };

function render(force) {
  const app = $("app"), d = S, t = now();
  const phaseKey = d.phase === "question" ? (t < d.starts ? "cd" + Math.ceil((d.starts - t) / 1000) : t > d.ends + 1500 ? "over" : "on") : "";
  const sig = JSON.stringify([d.phase, d.qi, d.sess, d.joined, d.me, d.answered, d.result, d.rank, d.players, d.answeredCount, sel.o || null, phaseKey]);
  if (!force && sig === lastSig) { tick(); return; } lastSig = sig;
  let body = "", top = LOGO;
  if (!d.joined) {
    const deps = d.deps || {}, open = d.sess && d.phase !== "none";
    body = `<div class="card ph rise" style="gap:16px"><div><h2>Вход в игру</h2><p class="small" style="margin-top:6px">Введите имя и выберите свой отдел. Отвечать будете с этого телефона — аккаунт не нужен.</p></div>
    <label class="field">Имя и фамилия<input id="nm" maxlength="30" autocomplete="name" value="${esc(myName)}" placeholder="Например, Анна Каримова"></label>
    <label class="field">Ваш отдел<select id="dp"><option value="">Выберите отдел</option>${Object.keys(deps).map(k => `<option value="${esc(k)}" ${k === myDept ? "selected" : ""}>${esc(k)} · ${esc(deps[k])}</option>`).join("")}</select></label>
    <button class="btn" id="join">Играть</button>${open ? "" : '<p class="small" style="text-align:center">Ведущий ещё не открыл игру. Заполните поля — войдёте, как только он её откроет.</p>'}</div>`;
  } else {
    const m = d.me;
    top = `<div class="topbar">${LOGO}<span style="display:flex;gap:6px;flex-wrap:wrap"><span class="pill">${esc(m.dept)}</span><span class="pill">★ <b>${m.tot}</b></span>${m.streak >= 2 ? `<span class="pill">🔥 ${m.streak}</span>` : ""}<button class="pill" id="leave" style="cursor:pointer" aria-label="Выйти из игры">Выйти</button></span></div>`;
    const qn = d.n ? `<span class="small">Вопрос ${d.qi + 1} из ${d.n}</span>` : "";
    if (d.phase === "lobby") body = `<div class="card ph state"><div class="ic">✓</div><h2>Вы в игре, ${esc(m.name.split(" ")[0])}!</h2><p class="small">Уже подключились: <b style="color:var(--gold)">${d.players}</b>. Смотрите на большой экран — игра скоро начнётся.</p><p class="small">Не выключайте экран телефона.</p></div>`;
    else if (d.phase === "question" && t < d.starts) body = `<div class="ph state"><p class="small">Вопрос ${d.qi + 1} из ${d.n}</p><h2>Приготовьтесь!</h2><div class="cd" id="cd">${Math.ceil((d.starts - t) / 1000)}</div></div>`;
    else if (d.phase === "question" && !d.answered && t <= d.ends + 1500) {
      const q = d.q, lim = q.lim * 1000;
      const head = `<div class="qhead"><div id="ringbox">${ring(d.ends - t, lim, 64)}</div><div style="flex:1">${qn}<div class="qtext">${esc(q.q)}</div></div></div>`;
      if (q.type === "ch") body = `<div class="ph">${head}<div class="opts ${q.opts.some(o => o.length > 22) ? "one" : ""}">${q.opts.map((o, j) => `<button class="opt o${j}" data-v="${j}"><span class="sh">${SH[j]}</span><span>${esc(o)}</span></button>`).join("")}</div></div>`;
      else if (q.type === "poll") body = `<div class="ph">${head}<p class="small">Выберите один отдел. Баллы за этот вопрос не начисляются.</p><div class="chipgrid">${Object.keys(d.deps).map((dp, j) => `<button class="chip" data-v="${j}">${esc(dp)}</button>`).join("")}</div></div>`;
      else {
        const order = sel.o || [];
        body = `<div class="ph">${head}<p class="small">Нажимайте этапы по порядку. Нажатие на этап в собранном списке убирает его.</p>
        <div class="olist">${order.map((ix, n) => `<button class="oitem" data-r="${n}"><span class="n">${n + 1}</span>${esc(q.items.find(x => x.ix === ix).t)}</button>`).join("")}</div>
        <div class="olist">${q.items.map(it => `<button class="oitem pick ${order.includes(it.ix) ? "used" : ""}" data-c="${it.ix}" ${order.includes(it.ix) ? "disabled" : ""}><span class="n">+</span>${esc(it.t)}</button>`).join("")}</div>
        <button class="btn" id="sendOrd" ${order.length < q.items.length ? "disabled" : ""}>Отправить${order.length < q.items.length ? ` · ${order.length}/${q.items.length}` : ""}</button></div>`;
      }
    }
    else if (d.phase === "question" && d.answered) body = `<div class="card ph state"><div class="ic">✓</div><h2>Ответ принят</h2><p class="small">Ответили ${d.answeredCount} из ${d.players}</p><div class="pbar" style="width:100%"><i style="width:${d.players ? d.answeredCount / d.players * 100 : 0}%"></i></div><div id="ringbox" style="margin-top:6px">${ring(d.ends - t, d.q.lim * 1000, 72)}</div><p class="small">Ждём остальных…</p></div>`;
    else if (d.phase === "question") body = `<div class="card ph state"><div class="ic">⏱</div><h2>Время вышло</h2><p class="small">Сейчас ведущий покажет правильный ответ.</p></div>`;
    else if (d.phase === "reveal" || d.phase === "board") {
      if (d.qtype === "poll") body = `<div class="card ph state"><div class="ic">📊</div><h2>Спасибо за голос!</h2><p class="small">Результаты голосования — на большом экране.</p></div>`;
      else {
        const r = d.result || {}, cls = r.ok ? "ok" : r.answered ? "no" : "none";
        const chips = r.ok ? `<div class="chips2"><span>Скорость +${r.base}</span>${r.alien ? "<span>Чужое поле ×2</span>" : ""}${r.streakBonus ? `<span>Серия ${r.streak} · +${r.streakBonus}</span>` : ""}${r.sec != null ? `<span>${r.sec} с</span>` : ""}</div>` : "";
        const corr = d.correct != null ? `<p style="font-weight:600">Правильный ответ: ${esc(d.correct)}</p>` : d.order ? `<p style="font-weight:600">Правильный порядок: ${d.order.map(esc).join(" → ")}</p>` : "";
        body = `<div class="ph"><p class="small">${qn}</p><div class="res ${cls}"><div style="font-size:46px;line-height:1">${r.ok ? "✓" : r.answered ? "✕" : "…"}</div><h2>${r.ok ? "Верно!" : r.answered ? "Неверно" : "Нет ответа"}</h2><div class="pts">+${r.pts || 0}</div>${chips}${r.ok ? "" : corr}</div>
        ${d.rank ? `<div class="card rankbox"><div><p class="small">Ваше место</p><div class="r">${d.rank} <span class="small">из ${d.of}</span></div></div><p class="small" style="text-align:right">${d.rank === 1 ? "Вы лидируете! 🏆" : `До ${d.rank - 1}-го места: <b style="color:var(--gold)">${d.gap + 1}</b> балл.`}</p></div>` : ""}</div>`;
        const rk = d.sess + d.qi; if (rk !== lastResKey) { lastResKey = rk; buzz(r.ok ? [40, 40, 40] : 200); }
      }
    }
    else if (d.phase === "end") body = `<div class="card ph state"><div class="ic">${d.rank === 1 ? "🥇" : d.rank === 2 ? "🥈" : d.rank === 3 ? "🥉" : "🏁"}</div><h2>Игра окончена</h2><div class="big">${m.tot}</div><p style="font-weight:600">Место: ${d.rank} из ${d.of}</p>${d.alienCount ? `<p class="small">Верных ответов о чужих отделах: ${d.alienCount}</p>` : ""}<p class="small">Спасибо за игру!</p></div>`;
    else body = `<div class="card ph state"><div class="ic">⏳</div><h2>Ждём ведущего</h2><p class="small">Игра закрыта. Если ведущий откроет новую, вы войдёте сюда же.</p></div>`;
  }
  app.innerHTML = `<div class="ph">${top}</div><div style="margin-top:16px">${body}</div>`;
  const jb = $("join"); if (jb) jb.onclick = () => {
    const n = $("nm").value.trim(), dp = $("dp").value; if (!n || !dp) { toast("Введите имя и выберите отдел"); return; }
    myName = n.slice(0, 30); myDept = dp; try { localStorage.setItem("evlive-name", myName); localStorage.setItem("evlive-dept", myDept); } catch (e) {}
    join(false);
  };
  app.querySelectorAll("[data-v]").forEach(b => b.onclick = () => answer(+b.dataset.v));
  app.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { sel.o = [...(sel.o || []), +b.dataset.c]; render(true); });
  app.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { sel.o.splice(+b.dataset.r, 1); render(true); });
  const so = $("sendOrd"); if (so) so.onclick = () => answer(sel.o.slice());
  const lv = $("leave"); if (lv) lv.onclick = () => {
    if (!lv.dataset.sure) { lv.dataset.sure = "1"; lv.textContent = "Точно выйти?"; lv.style.background = "var(--bad)"; setTimeout(() => { if (lv.isConnected && lv.dataset.sure) { delete lv.dataset.sure; lv.textContent = "Выйти"; lv.style.background = ""; } }, 4000); return; }
    leave();
  };
}
async function leave() {
  busy = true; const r = await api("leave", {}); busy = false;
  if (!r || !r.ok) { toast("Не удалось выйти. Проверьте связь."); return; }
  poll.tried = S && S.sess ? "left:" + S.sess : poll.tried; // не входить снова автоматически
  toast("Вы вышли из игры. Можно войти снова под другим именем или отделом.");
  lastSig = ""; poll();
}
function tick() {
  if (!S || S.phase !== "question") return;
  const t = now(), rb = $("ringbox"), cd = $("cd");
  if (cd) cd.textContent = Math.max(1, Math.ceil((S.starts - t) / 1000));
  if (rb) { const lim = S.q.lim * 1000, left = Math.max(0, S.ends - t), r = rb.firstElementChild; r.style.setProperty("--p", left / lim); r.classList.toggle("hot", left <= 5000); r.querySelector("span").textContent = Math.ceil(left / 1000); }
  const want = t < S.starts ? "cd" + Math.ceil((S.starts - t) / 1000) : t > S.ends + 1500 ? "over" : "on";
  if (render.pk !== want) { render.pk = want; render(); }
}
async function answer(v) {
  if (busy || !S || S.phase !== "question") return;
  busy = true; buzz(25); const r = await api("answer", { qi: S.qi, v }); busy = false;
  if (r && r.ok) { S.answered = true; S.answeredCount = (S.answeredCount || 0) + 1; render(true); } else toast((r && r.msg) || "Ответ не отправлен. Проверьте связь.");
  poll();
}
setInterval(poll, 1500); setInterval(tick, 250);
poll();
})();
