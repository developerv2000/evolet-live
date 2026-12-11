/* Evolet Live — экран ведущего (большой экран в зале). */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SH = ["▲", "◆", "●", "■"];
const CSRF = document.body.dataset.csrf;
function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); }
let S = null, skew = 0, lastSig = "", busy = false;
const now = () => Date.now() + skew;
const JOIN_URL = location.origin + "/";

async function api(path, body) {
  try {
    const r = await fetch("/api/host/" + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json", "X-CSRF": CSRF } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { location.href = "/host/login"; return null; }
    return await r.json();
  } catch (e) { return null; }
}
async function poll() { if (busy) return; const d = await api("state"); if (!d || d.error) return; skew = d.now ? d.now - Date.now() : skew; S = d; render(); }
async function act(a) { if (busy) return; busy = true; const r = await api("action", { a }); busy = false; if (r && !r.ok && r.msg) toast(r.msg); lastSig = ""; poll(); }

function render() {
  const d = S, sig = JSON.stringify(d); if (sig === lastSig) return; lastSig = sig;
  const head = `<div class="brand"><div class="logo">Evolet <b>Live</b> · ведущий</div><div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn ghost sm" href="/host/questions">Вопросы</a><form method="post" action="/host/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(CSRF)}"><button class="btn ghost sm">Выйти</button></form></div></div>`;
  let body = "";
  if (d.phase === "none") body = `<div class="card"><h2 style="font-size:36px">Новая игра</h2><p class="small" style="margin:10px 0 18px">В игре ${d.qcount} вопросов. Изменить их можно в разделе «Вопросы». После создания игры участники смогут подключиться с телефонов.</p><button class="btn" data-a="new">Создать игру</button></div>`;
  else if (d.phase === "lobby") body = `<div class="hs"><div class="join"><div><p class="small" style="font-size:20px">Откройте на телефоне:</p><h2 style="font-size:clamp(26px,3vw,44px);word-break:break-all">${esc(JOIN_URL)}</h2><p class="small" style="font-size:18px;margin-top:10px">или наведите камеру на QR-код. Введите имя и выберите отдел — аккаунт не нужен.</p></div><div id="qr"></div></div>
    <div class="stat">Игроков: <span>${d.players}</span></div><div class="names">${d.names.map(p => `<span class="nm">${esc(p.name)} · ${esc(p.dept)}</span>`).join("")}</div>
    <div class="foot"><span class="small">${d.n} вопросов</span><span style="display:flex;gap:10px"><button class="btn ghost" data-a="stop">Отменить игру</button><button class="btn" data-a="start" ${d.players ? "" : "disabled"}>Начать</button></span></div></div>`;
  else if (d.phase === "question") {
    const q = d.q;
    body = `<div class="hs"><div class="brand"><span class="stat">Вопрос <span>${d.qi + 1}</span> из ${d.n}${q.type === "ord" ? " · Собери цепочку" : q.type === "poll" ? " · Мнение зала" : ""}</span><span class="stat"><span id="secs"></span></span></div>
    <div class="timer"><i id="tbar" style="width:100%"></i></div><h1 class="hq">${esc(q.q)}</h1>
    ${q.type === "ch" ? `<div class="hopts">${q.opts.map((o, j) => `<div class="hopt o${j}"><span class="sh">${SH[j]}</span>${esc(o)}</div>`).join("")}</div>` : q.type === "ord" ? `<div class="olh">${q.items.map(it => `<div>${esc(it.t)}</div>`).join("")}</div>` : `<p class="small" style="font-size:22px">Голосуйте на телефоне: выберите отдел.</p>`}
    <div class="foot"><span class="stat">Ответили: <span>${d.answered}</span> из ${d.players}</span><button class="btn" data-a="reveal">Показать ответ</button></div></div>`;
  }
  else if (d.phase === "reveal") {
    const q = d.q; let mid = "";
    if (q.type === "ch") { const mx = Math.max(1, ...d.counts); mid = `<div class="hopts">${q.opts.map((o, j) => `<div class="hopt o${j} ${j === q.answer ? "win" : "dim"}"><span class="sh">${j === q.answer ? "✓" : SH[j]}</span>${esc(o)}<span class="cnt">${d.counts[j]}</span><span class="bar" style="width:${d.counts[j] / mx * 100}%"></span></div>`).join("")}</div>`; }
    else if (q.type === "ord") mid = `<div class="olh">${q.order.map((s, n) => `<div><b>${n + 1}</b>${esc(s)}</div>`).join("")}</div><p class="stat">Собрали верно: <span>${d.okCount}</span> из ${d.players}</p>`;
    else { const mx = Math.max(1, ...d.poll.map(x => x.c)); mid = `<div class="rows">${d.poll.map(x => `<div class="dbar"><b>${esc(x.d)}</b><div class="t" style="width:${x.c / mx * 100}%"></div><span>${x.c}</span></div>`).join("")}</div>`; }
    body = `<div class="hs"><span class="stat">Вопрос <span>${d.qi + 1}</span> из ${d.n}</span><h1 class="hq" style="font-size:clamp(26px,3vw,40px)">${esc(q.q)}</h1>${mid}${q.fact ? `<div class="fact">${esc(q.fact)}</div>` : ""}
    <div class="foot"><span></span><button class="btn" data-a="board">${q.type === "poll" ? (d.qi + 1 < d.n ? "Дальше" : "Итоги") : "Таблица лидеров"}</button></div></div>`;
  }
  else if (d.phase === "board" || d.phase === "end") {
    const b = d.board, dmx = Math.max(1, ...b.depts.map(x => x.avg));
    body = `<div class="hs"><h1 class="hq">${d.phase === "end" ? "🏆 Итоги Evolet Live" : "Таблица лидеров"}</h1><div class="lb">
    <div><p class="stat" style="margin:0 0 10px">Топ-10 игроков</p><div class="rows">${b.top.map((r, n) => `<div class="rw"><span class="p">${n + 1}</span><span>${esc(r.name)} <span class="d">${esc(r.dept)}</span>${r.streak >= 3 ? " 🔥" : ""}</span><span class="s">${r.tot}</span></div>`).join("") || '<p class="small">Пока нет игроков</p>'}</div></div>
    <div><p class="stat" style="margin:0 0 10px">Рейтинг отделов</p><div class="rows">${b.depts.map(x => `<div class="dbar"><b>${esc(x.d)}</b><div class="t" style="width:${x.avg / dmx * 100}%"></div><span>${x.avg}</span></div>`).join("")}</div>
    ${d.phase === "end" && b.alien ? `<div class="fact" style="margin-top:16px">«Знаток чужих отделов»: <b>${esc(b.alien.name)}</b> — верных ответов о чужих отделах: ${b.alien.n}</div>` : ""}</div></div>
    <div class="foot"><span class="small">Средний балл отдела = сумма баллов его игроков ÷ число игроков</span>${d.phase === "end" ? '<button class="btn ghost" data-a="stop">Закрыть игру</button>' : `<button class="btn" data-a="next">${d.qi + 1 < d.n ? "Следующий вопрос" : "Итоги"}</button>`}</div></div>`;
  }
  $("app").innerHTML = head + `<div style="margin-top:20px">${body}</div>`;
  $("app").querySelectorAll("[data-a]").forEach(b => b.onclick = () => act(b.dataset.a));
  if (d.phase === "lobby" && window.QRCode && $("qr")) { try { new QRCode($("qr"), { text: JOIN_URL, width: 220, height: 220 }); } catch (e) {} }
  tick();
}
function tick() {
  if (!S || S.phase !== "question") return;
  const lim = S.q.lim * 1000, left = Math.max(0, S.ends - now());
  const b = $("tbar"), s = $("secs"); if (b) b.style.width = (left / lim * 100) + "%"; if (s) s.textContent = Math.ceil(left / 1000) + " с";
}
setInterval(poll, 1000); setInterval(tick, 250); poll();
})();
