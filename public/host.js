/* Evolet Live — экран ведущего (большой экран в зале). */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SH = ["▲", "◆", "●", "■"];
const CSRF = document.body.dataset.csrf;
const LOGO = '<div class="logo"><i><b></b><b></b><b></b><b></b></i>Evolet <em>Live</em></div>';
function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); }
let S = null, skew = 0, lastSig = "", busy = false, lastPhase = "", lastTickSec = -1, finishSure = 0;
let sound = true; try { sound = localStorage.getItem("evlive-sound") !== "0"; } catch (e) {}
const now = () => Date.now() + skew;
const JOIN_URL = location.origin + "/";

/* Звуки (WebAudio, без файлов) */
let AC = null;
document.addEventListener("pointerdown", () => { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch (e) {} });
function tone(f, d, type = "sine", v = .2, at = 0) { if (!sound || !AC) return; try { const t = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .05); } catch (e) {} }
const sTick = () => tone(1000, .07, "square", .07), sGo = () => { tone(660, .15, "triangle", .2); tone(990, .3, "triangle", .2, .12); },
  sReveal = () => { tone(392, .25, "triangle", .2); tone(523, .25, "triangle", .2, .12); tone(784, .5, "triangle", .22, .24); }, sJoin = () => tone(1320, .08, "sine", .08);

async function api(path, body) {
  try {
    const r = await fetch("/api/host/" + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json", "X-CSRF": CSRF } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { location.href = "/host/login"; return null; }
    return await r.json();
  } catch (e) { return null; }
}
async function poll() { if (busy) return; const d = await api("state"); if (!d || d.error) return; if (d.now) skew = d.now - Date.now(); if (S && d.players > (S.players || 0) && d.phase === "lobby") sJoin(); S = d; render(); }
async function act(a) { if (busy) return; busy = true; const r = await api("action", { a }); busy = false; if (r && !r.ok && r.msg) toast(r.msg); lastSig = ""; poll(); }

const ring = (left, lim, sz) => { const p = Math.max(0, Math.min(1, left / lim)); return `<div class="ring ${left <= 5000 ? "hot" : ""}" style="--p:${p};--sz:${sz}px"><svg viewBox="0 0 100 100"><circle class="bgc" cx="50" cy="50" r="45"/><circle class="fg" cx="50" cy="50" r="45"/></svg><span>${Math.ceil(left / 1000)}</span></div>`; };
const dots = d => d.n ? `<div class="dots" aria-label="Вопрос ${d.qi + 1} из ${d.n}">${Array.from({ length: d.n }, (_, i) => `<i class="${i < d.qi || d.phase === "end" ? "done" : i === d.qi && d.phase !== "lobby" ? "cur" : ""}"></i>`).join("")}</div>` : "";

function render() {
  const d = S, sig = JSON.stringify({ ...d, now: 0, fs: Date.now() < finishSure }); if (sig === lastSig) return; lastSig = sig;
  if (d.phase !== lastPhase) { if (d.phase === "reveal") sReveal(); lastPhase = d.phase; }
  const head = `<div class="hbar">${LOGO}${dots(d)}<div class="tools"><button class="btn ghost sm icon" id="snd" title="Звук" aria-label="Звук">${sound ? "🔊" : "🔇"}</button><button class="btn ghost sm icon" id="fs" title="Полный экран (F)" aria-label="Полный экран">⛶</button>${["question", "reveal", "board"].includes(d.phase) ? `<button class="btn ghost sm" id="finish"${Date.now() < finishSure ? ' style="border-color:var(--gold);color:var(--gold)"' : ""}>${Date.now() < finishSure ? "Завершить игру? Нажмите ещё раз" : "Завершить игру"}</button>` : ""}<a class="btn ghost sm" href="/host/questions">Вопросы</a><form method="post" action="/host/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(CSRF)}"><button class="btn ghost sm">Выйти</button></form></div></div>`;
  let body = "";
  if (d.phase === "none") body = `<div class="hs"><div class="card rise" style="max-width:760px"><h1 style="font-size:clamp(30px,4vw,52px)">Готовы к эфиру?</h1><p class="small" style="font-size:18px;margin:14px 0 22px">В игре <b style="color:var(--gold)">${d.qcount}</b> вопросов. Нажмите «Создать игру» — на экране появятся ссылка и QR-код для телефонов. Вопросы можно изменить в разделе «Вопросы».</p><button class="btn" data-a="new" data-main>Создать игру <span class="kbd">Пробел</span></button></div>
    <div class="card" style="max-width:760px"><h3 style="font-size:18px;margin-bottom:8px">Подсказки ведущему</h3><p class="small" style="font-size:16px">Пробел или → — следующий шаг · F — полный экран · звук включается после первого нажатия на экран. Вопрос закрывается сам, когда вышло время или ответили все.</p></div></div>`;
  else if (d.phase === "lobby") body = `<div class="hs"><div class="join"><div style="display:grid;gap:14px"><p class="small" style="font-size:20px">Откройте на телефоне</p><div class="url">${esc(JOIN_URL.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</div><p class="small" style="font-size:18px">или наведите камеру на QR-код. Введите имя и выберите отдел — аккаунт не нужен.</p></div><div class="qrcard"><div id="qr"></div></div></div>
    <div class="stat">Игроков: <b>${d.players}</b></div><div class="names">${d.names.map(p => `<span class="nm">${esc(p.name)} · ${esc(p.dept)}</span>`).join("") || '<span class="small">Ждём первых игроков…</span>'}</div>
    <div class="foot"><span class="small">${d.n} вопросов</span><span style="display:flex;gap:10px"><button class="btn ghost" data-a="stop">Отменить игру</button><button class="btn" data-a="start" data-main ${d.players ? "" : "disabled"}>Начать игру <span class="kbd">Пробел</span></button></span></div></div>`;
  else if (d.phase === "question") {
    const q = d.q, t = now();
    body = `<div class="hs"><div class="qrow"><div><p class="stat">Вопрос <b>${d.qi + 1}</b> из ${d.n}${q.type === "ord" ? " · Собери цепочку" : q.type === "poll" ? " · Мнение зала" : ""}</p><h1 class="hq" style="margin-top:10px">${esc(q.q)}</h1></div><div id="ringbox">${ring(Math.max(0, d.ends - Math.max(t, d.starts)), q.lim * 1000, 150)}</div></div>
    ${q.type === "ch" ? `<div class="hopts">${q.opts.map((o, j) => `<div class="hopt o${j}"><span class="sh">${SH[j]}</span>${esc(o)}</div>`).join("")}</div>` : q.type === "ord" ? `<div class="olh">${q.items.map(it => `<div>${esc(it.t)}</div>`).join("")}</div>` : `<p class="small" style="font-size:22px">Голосуйте на телефоне: выберите отдел.</p>`}
    <div class="foot"><div class="ansbox"><span class="stat">Ответили <b>${d.answered}</b> / ${d.players}</span><div class="pbar"><i style="width:${d.players ? d.answered / d.players * 100 : 0}%"></i></div></div><button class="btn" data-a="reveal" data-main>Показать ответ <span class="kbd">Пробел</span></button></div></div>
    ${t < d.starts ? `<div class="overlay" id="ov"><div style="text-align:center"><p class="stat" style="margin-bottom:10px">Вопрос ${d.qi + 1} из ${d.n}</p><div class="cd" id="cd">${Math.ceil((d.starts - t) / 1000)}</div></div></div>` : ""}`;
  }
  else if (d.phase === "reveal") {
    const q = d.q; let mid = "";
    if (q.type === "ch") { const tot = Math.max(1, d.counts.reduce((a, b) => a + b, 0)); mid = `<div class="hopts">${q.opts.map((o, j) => `<div class="hopt o${j} ${j === q.answer ? "win" : "dim"}"><span class="fill" style="width:${d.counts[j] / tot * 100}%"></span><span class="sh">${j === q.answer ? "✓" : SH[j]}</span>${esc(o)}<span class="cnt">${d.counts[j]}<span class="pc">${Math.round(d.counts[j] / tot * 100)}%</span></span></div>`).join("")}</div>`; }
    else if (q.type === "ord") mid = `<div class="olh">${q.order.map((s, n) => `<div class="rise" style="animation-delay:${n * .12}s"><b>${n + 1}</b>${esc(s)}</div>`).join("")}</div><p class="stat">Собрали верно: <b>${d.okCount}</b> из ${d.answeredTotal ?? d.players}</p>`;
    else { const mx = Math.max(1, ...d.poll.map(x => x.c)); mid = `<div class="rows">${d.poll.map(x => `<div class="dbar"><b>${esc(x.d)}</b><div class="t" style="width:${x.c / mx * 100}%"></div><span>${x.c}</span></div>`).join("")}</div>`; }
    body = `<div class="hs"><p class="stat">Вопрос <b>${d.qi + 1}</b> из ${d.n}</p><h1 class="hq" style="font-size:clamp(24px,2.8vw,40px)">${esc(q.q)}</h1>${mid}
    ${d.fastest ? `<div class="fast">⚡ Самый быстрый верный ответ: <b>${esc(d.fastest.name)}</b> <span class="small">${esc(d.fastest.dept)}</span> — ${d.fastest.sec} с</div>` : ""}${q.fact ? `<div class="fact">${esc(q.fact)}</div>` : ""}
    <div class="foot"><span></span><button class="btn" data-a="board" data-main>${q.type === "poll" ? (d.qi + 1 < d.n ? "Следующий вопрос" : "Итоги") : "Таблица лидеров"} <span class="kbd">Пробел</span></button></div></div>`;
  }
  else if (d.phase === "board" || d.phase === "end") {
    const b = d.board, dmx = Math.max(1, ...b.depts.map(x => x.avg)), end = d.phase === "end";
    const mv = r => r.move > 0 ? `<span class="mv up">▲ ${r.move}</span>` : r.move < 0 ? `<span class="mv dn">▼ ${-r.move}</span>` : `<span class="mv"></span>`;
    const rows = (end ? b.top.slice(3) : b.top).map((r, n) => `<div class="rw" style="animation-delay:${n * .05}s"><span class="p">${(end ? 3 : 0) + n + 1}</span><span>${esc(r.name)}<span class="d">${esc(r.dept)}</span>${r.streak >= 3 ? " 🔥" : ""}</span>${end ? "<span></span>" : mv(r)}<span class="s">${r.tot}</span></div>`).join("");
    const pod = end && b.top.length ? `<div class="podium">${[1, 0, 2].map(i => b.top[i] ? `<div class="pd p${i + 1}"><div class="nmx">${esc(b.top[i].name)}</div><div class="small">${esc(b.top[i].dept)} · ${b.top[i].tot}</div><div class="blk">${i + 1}</div></div>` : "<div></div>").join("")}</div>` : "";
    body = `<div class="hs"><h1 class="hq">${end ? "🏆 Итоги Evolet Live" : "Таблица лидеров"}</h1>${pod}<div class="lb">
    <div><p class="stat" style="margin:0 0 10px">${end ? (b.top.length > 3 ? "Места 4–10" : "") : "Топ-10 игроков"}</p><div class="rows">${rows || (end ? "" : '<p class="small">Пока нет игроков</p>')}</div></div>
    <div><p class="stat" style="margin:0 0 10px">Рейтинг отделов</p><div class="rows">${b.depts.map(x => `<div class="dbar"><b>${esc(x.d)}</b><div class="t" style="width:${x.avg / dmx * 100}%"></div><span>${x.avg}</span></div>`).join("")}</div>
    ${end && b.alien ? `<div class="fact" style="margin-top:16px">🌍 «Знаток чужих отделов»: <b>${esc(b.alien.name)}</b> — верных ответов о чужих отделах: ${b.alien.n}</div>` : ""}</div></div>
    <div class="foot"><span class="small">Средний балл отдела = сумма баллов его игроков ÷ число игроков · всего игроков: ${b.total}</span>${end ? '<button class="btn ghost" data-a="stop">Закрыть игру</button>' : `<button class="btn" data-a="next" data-main>${d.qi + 1 < d.n ? "Следующий вопрос" : "Итоги"} <span class="kbd">Пробел</span></button>`}</div></div>`;
  }
  $("app").innerHTML = head + body;
  $("app").querySelectorAll("[data-a]").forEach(b => b.onclick = () => act(b.dataset.a));
  $("snd").onclick = () => { sound = !sound; try { localStorage.setItem("evlive-sound", sound ? "1" : "0"); } catch (e) {} lastSig = ""; render(); };
  $("fs").onclick = toggleFs;
  if ($("finish")) $("finish").onclick = () => {
    if (Date.now() >= finishSure) { finishSure = Date.now() + 4000; lastSig = ""; render(); setTimeout(() => { lastSig = ""; render(); }, 4100); return; }
    finishSure = 0; act("finish");
  };
  if (d.phase === "lobby" && window.qrcode && $("qr")) { try { const qr = qrcode(0, "M"); qr.addData(JOIN_URL); qr.make(); $("qr").innerHTML = qr.createSvgTag({ cellSize: 7, margin: 0, scalable: true }); const sv = $("qr").firstElementChild; sv.setAttribute("width", "240"); sv.setAttribute("height", "240"); } catch (e) {} }
  tick();
}
function toggleFs() { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) {} }
function tick() {
  if (!S || S.phase !== "question") return;
  const t = now(), lim = S.q.lim * 1000, left = Math.max(0, S.ends - Math.max(t, S.starts));
  const ov = $("ov"), cd = $("cd");
  if (ov) { if (t >= S.starts) { ov.remove(); sGo(); } else if (cd) { const n = Math.ceil((S.starts - t) / 1000); if (cd.textContent !== String(n)) { cd.textContent = n; cd.style.animation = "none"; void cd.offsetWidth; cd.style.animation = ""; tone(523, .12, "sine", .12); } } }
  const rb = $("ringbox"); if (rb) { const r = rb.firstElementChild; r.style.setProperty("--p", left / lim); r.classList.toggle("hot", left <= 5000); r.querySelector("span").textContent = Math.ceil(left / 1000); }
  const sec = Math.ceil(left / 1000); if (t >= S.starts && left > 0 && sec <= 5 && sec !== lastTickSec) { lastTickSec = sec; sTick(); }
}
document.addEventListener("keydown", e => {
  if (e.target.closest("input,textarea,select")) return;
  if (e.key === " " || e.key === "ArrowRight" || e.key === "Enter") { const b = document.querySelector("[data-main]:not([disabled])"); if (b) { e.preventDefault(); b.click(); } }
  if (e.key === "f" || e.key === "F" || e.key === "а" || e.key === "А") toggleFs();
});
setInterval(poll, 1000); setInterval(tick, 200); poll();
})();
