/* Evolet Live — экран игрока (телефон). Только показывает; ответы проверяет сервер. */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SH = ["▲", "◆", "●", "■"];
function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3000); }
let S = null, skew = 0, sel = {}, lastKey = "", lastSig = "", busy = false;
let myName = "", myDept = "";
try { myName = localStorage.getItem("evlive-name") || ""; myDept = localStorage.getItem("evlive-dept") || ""; } catch (e) {}
const now = () => Date.now() + skew;

async function api(path, body) {
  try {
    const r = await fetch("/api/" + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    return await r.json();
  } catch (e) { return null; }
}
async function poll() {
  if (busy) return;
  const d = await api("state"); if (!d || d.error) return;
  skew = d.now - Date.now(); S = d;
  const key = d.sess + ":" + d.phase + ":" + d.qi; if (key !== lastKey) { lastKey = key; sel = {}; }
  if (!d.joined && d.sess && d.phase !== "none" && myName && myDept && !poll.tried) { poll.tried = d.sess; await join(true); return; }
  render();
}
async function join(silent) {
  const r = await api("join", { name: myName, dept: myDept });
  if (r && r.ok) { poll.tried = null; lastSig = ""; poll(); } else if (!silent) toast((r && r.msg) || "Нет связи с сервером");
}

function render(force) {
  const app = $("app"), d = S;
  const sig = JSON.stringify([d.phase, d.qi, d.sess, d.joined, d.me, d.answered, d.result, d.rank, sel.o || null, d.phase === "question" && d.ends < now() - 1500]);
  if (!force && sig === lastSig) return; lastSig = sig;
  const head = `<div class="brand"><div class="logo">Evolet <b>Live</b></div></div>`;
  let body = "";
  if (!d.joined) {
    const deps = d.deps || {};
    body = `<div class="card ph"><h2>Вход в игру</h2><p class="small">Введите имя и выберите свой отдел. Отвечать будете с этого телефона.</p>
    <label class="field">Имя и фамилия<input id="nm" maxlength="30" autocomplete="name" value="${esc(myName)}"></label>
    <label class="field">Ваш отдел<select id="dp"><option value="">Выберите отдел</option>${Object.keys(deps).map(k => `<option value="${esc(k)}" ${k === myDept ? "selected" : ""}>${esc(k)} · ${esc(deps[k])}</option>`).join("")}</select></label>
    <button class="btn" id="join">Играть</button>${!d.sess || d.phase === "none" ? '<p class="small">Ведущий ещё не открыл игру — нажмите «Играть», когда он скажет.</p>' : ""}</div>`;
  } else {
    const m = d.me;
    const bar = `<div class="brand"><span class="small">${esc(m.name)} · ${esc(m.dept)}</span><span class="small">Баллы: <b style="color:var(--gold)">${m.tot}</b>${m.streak >= 2 ? " · серия " + m.streak + " 🔥" : ""}</span></div>`;
    if (d.phase === "lobby") body = `<div class="card ph state"><div class="ic">✓</div><h2>Вы в игре!</h2><p class="small">Смотрите на большой экран. Игра скоро начнётся.</p></div>`;
    else if (d.phase === "question" && !d.answered) {
      const q = d.q, k = d.qi;
      if (d.ends < now() - 1500) body = `<div class="card ph state"><div class="ic">⏱</div><h2>Время вышло</h2></div>`;
      else if (q.type === "ch") body = `<div class="ph"><p class="small">Вопрос ${k + 1} из ${d.n} · смотрите на экран</p><div class="opts">${q.opts.map((o, j) => `<button class="opt o${j}" data-v="${j}"><span class="sh">${SH[j]}</span>${esc(o)}</button>`).join("")}</div></div>`;
      else if (q.type === "poll") body = `<div class="ph"><h2 style="font-size:22px">${esc(q.q)}</h2><div class="chipgrid">${Object.keys(d.deps).map((dp, j) => `<button class="chip" data-v="${j}">${esc(dp)}</button>`).join("")}</div></div>`;
      else {
        const order = sel.o || [];
        body = `<div class="ph"><h2 style="font-size:22px">${esc(q.q)}</h2><p class="small">Нажимайте этапы по порядку. Нажатие на этап в списке убирает его.</p>
        <div class="olist">${order.map((ix, n) => `<button class="oitem" data-r="${n}"><span class="n">${n + 1}</span>${esc(q.items.find(x => x.ix === ix).t)}</button>`).join("")}</div>
        <div class="olist">${q.items.map(it => `<button class="oitem ${order.includes(it.ix) ? "used" : ""}" data-c="${it.ix}" ${order.includes(it.ix) ? "disabled" : ""}><span class="n" style="background:#ffffff25;color:var(--ink)">·</span>${esc(it.t)}</button>`).join("")}</div>
        <button class="btn" id="sendOrd" ${order.length < q.items.length ? "disabled" : ""}>Отправить</button></div>`;
      }
    }
    else if (d.phase === "question") body = `<div class="card ph state"><div class="ic">✓</div><h2>Ответ принят</h2><p class="small">Ждём остальных…</p></div>`;
    else if (d.phase === "reveal" || d.phase === "board") {
      if (d.qtype === "poll") body = `<div class="card ph state"><div class="ic">📊</div><h2>Спасибо за голос!</h2><p class="small">Результаты — на большом экране.</p></div>`;
      else { const r = d.result || {}; body = `<div class="card ph state ${r.ok ? "res-ok" : "res-no"}"><div class="ic">${r.ok ? "✓" : "✕"}</div><h2>${r.ok ? "Верно!" : r.answered ? "Неверно" : "Нет ответа"}</h2><p style="font-size:24px;font-family:var(--hf);font-weight:800;margin:8px 0 0">+${r.pts || 0}</p>${r.alien ? '<p class="small" style="color:#fff">Бонус «Чужое поле» ×2</p>' : ""}</div>`; }
    }
    else if (d.phase === "end") body = `<div class="card ph state"><div class="ic">🏁</div><h2>Игра окончена</h2><p class="big" style="margin-top:10px">${m.tot}</p><p class="small">Ваше место: ${d.rank} из ${d.of}</p></div>`;
    else body = `<div class="card ph state"><div class="ic">⏳</div><h2>Ждём ведущего</h2></div>`;
    body = bar + body;
  }
  app.innerHTML = head + `<div style="margin-top:18px">${body}</div>`;
  const jb = $("join"); if (jb) jb.onclick = () => {
    const n = $("nm").value.trim(), dp = $("dp").value; if (!n || !dp) { toast("Введите имя и выберите отдел"); return; }
    myName = n.slice(0, 30); myDept = dp; try { localStorage.setItem("evlive-name", myName); localStorage.setItem("evlive-dept", myDept); } catch (e) {}
    join(false);
  };
  app.querySelectorAll("[data-v]").forEach(b => b.onclick = () => answer(+b.dataset.v));
  app.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { sel.o = [...(sel.o || []), +b.dataset.c]; render(true); });
  app.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { sel.o.splice(+b.dataset.r, 1); render(true); });
  const so = $("sendOrd"); if (so) so.onclick = () => answer(sel.o.slice());
}
async function answer(v) {
  if (busy || !S || S.phase !== "question") return;
  busy = true; const r = await api("answer", { qi: S.qi, v }); busy = false;
  if (r && r.ok) { S.answered = true; render(true); } else toast((r && r.msg) || "Ответ не отправлен. Проверьте связь.");
  poll();
}
setInterval(poll, 1500); setInterval(() => { if (S && S.phase === "question") render(); }, 1000);
poll();
})();
