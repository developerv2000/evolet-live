/* Evolet Live — редактор вопросов для ведущего. */
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CSRF = document.body.dataset.csrf;
const TYPES = { ch: "Выбор ответа (2–4 варианта)", ord: "Собери цепочку (3–7 этапов)", poll: "Мнение зала (голосование за отдел)" };
function toast(t) { const e = document.createElement("div"); e.className = "toast"; e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 3500); }
let Q = [], DEPS = {}, dirty = false;

async function api(path, body) {
  try {
    const r = await fetch("/api/host/" + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json", "X-CSRF": CSRF } : {}, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { location.href = "/host/login"; return null; }
    return await r.json();
  } catch (e) { toast("Нет связи с сервером"); return null; }
}
async function load() { const d = await api("questions"); if (!d) return; Q = d.questions; DEPS = d.deps; dirty = false; render(); }
const blank = t => t === "ch" ? { type: "ch", q: "", opts: ["", "", "", ""], answer: 0, fact: "", lim: 20, dep: "" } : t === "ord" ? { type: "ord", q: "", opts: ["", "", ""], answer: null, fact: "", lim: 45, dep: "" } : { type: "poll", q: "", opts: [], answer: null, fact: "", lim: 25, dep: "" };

function collect() {
  document.querySelectorAll(".qcard").forEach(c => {
    const i = +c.dataset.i, q = Q[i];
    q.q = c.querySelector("[data-f=q]").value; q.lim = +c.querySelector("[data-f=lim]").value || q.lim;
    const fe = c.querySelector("[data-f=fact]"); if (fe) q.fact = fe.value;
    const de = c.querySelector("[data-f=dep]"); if (de) q.dep = de.value;
    const ops = [...c.querySelectorAll("[data-o]")]; if (ops.length) q.opts = ops.map(x => x.value);
    const r = c.querySelector("input[type=radio]:checked"); if (r) q.answer = +r.value;
  });
}
function render() {
  const depOpts = v => `<option value="">— не выбран —</option>` + Object.keys(DEPS).map(d => `<option ${d === v ? "selected" : ""}>${esc(d)}</option>`).join("");
  $("list").innerHTML = Q.map((q, i) => `<div class="qcard" data-i="${i}" data-type="${q.type}">
   <div class="qhead2"><span class="qnum">${i + 1}. ${esc(TYPES[q.type])}</span><span style="display:flex;gap:6px;flex-wrap:wrap">
     <button class="btn ghost sm" data-up="${i}" ${i ? "" : "disabled"} aria-label="Выше">↑</button><button class="btn ghost sm" data-dn="${i}" ${i < Q.length - 1 ? "" : "disabled"} aria-label="Ниже">↓</button><button class="btn red sm" data-del="${i}">Удалить</button></span></div>
   <label class="field">Текст вопроса<textarea data-f="q" maxlength="300">${esc(q.q)}</textarea></label>
   ${q.type === "ch" ? `<div class="field">Варианты — отметьте верный<div class="grid2">${q.opts.map((o, j) => `<div class="optrow"><input type="radio" name="a${i}" value="${j}" ${q.answer === j ? "checked" : ""} aria-label="Верный вариант ${j + 1}"><input data-o="${j}" value="${esc(o)}" maxlength="120" placeholder="Вариант ${j + 1}"></div>`).join("")}</div></div>
     <div class="row" style="display:flex;gap:8px;flex-wrap:wrap">${q.opts.length < 4 ? `<button class="btn ghost sm" data-addo="${i}">+ вариант</button>` : ""}${q.opts.length > 2 ? `<button class="btn ghost sm" data-delo="${i}">− последний вариант</button>` : ""}</div>` : ""}
   ${q.type === "ord" ? `<div class="field">Этапы в правильном порядке (игрокам они покажутся перемешанными)<div class="olist">${q.opts.map((o, j) => `<div class="optrow"><span class="qnum" style="font-size:16px;width:24px">${j + 1}</span><input data-o="${j}" value="${esc(o)}" maxlength="120" placeholder="Этап ${j + 1}"></div>`).join("")}</div></div>
     <div style="display:flex;gap:8px;flex-wrap:wrap">${q.opts.length < 7 ? `<button class="btn ghost sm" data-addo="${i}">+ этап</button>` : ""}${q.opts.length > 3 ? `<button class="btn ghost sm" data-delo="${i}">− последний этап</button>` : ""}</div>` : ""}
   ${q.type === "poll" ? `<p class="small">Игроки выбирают один из 13 отделов. Баллы за голосование не начисляются.</p>` : ""}
   <div class="grid2"><label class="field">Время на ответ, сек<input data-f="lim" type="number" min="5" max="120" value="${q.lim}"></label>
   ${q.type !== "poll" ? `<label class="field">Отдел вопроса (бонус «Чужое поле» ×2 другим отделам)<select data-f="dep">${depOpts(q.dep)}</select></label>` : ""}</div>
   ${q.type !== "poll" ? `<label class="field">Пояснение после ответа (необязательно)<textarea data-f="fact" maxlength="400">${esc(q.fact)}</textarea></label>` : ""}
  </div>`).join("") || '<p class="small">Вопросов нет. Добавьте вопрос или загрузите набор.</p>';
  $("cnt").textContent = Q.length + " вопр." + (dirty ? " · есть несохранённые изменения" : "");
  const on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = e => { collect(); fn(b); dirty = true; render(); });
  on("[data-up]", b => { const i = +b.dataset.up;[Q[i - 1], Q[i]] = [Q[i], Q[i - 1]]; });
  on("[data-dn]", b => { const i = +b.dataset.dn;[Q[i + 1], Q[i]] = [Q[i], Q[i + 1]]; });
  on("[data-del]", b => { Q.splice(+b.dataset.del, 1); });
  on("[data-addo]", b => { Q[+b.dataset.addo].opts.push(""); });
  on("[data-delo]", b => { const q = Q[+b.dataset.delo]; q.opts.pop(); if (q.answer >= q.opts.length) q.answer = 0; });
  document.querySelectorAll(".qcard input,.qcard textarea,.qcard select").forEach(x => x.oninput = () => { if (!dirty) { dirty = true; $("cnt").textContent = Q.length + " вопр. · есть несохранённые изменения"; } });
}
$("add").onclick = () => { collect(); Q.push(blank($("newType").value)); dirty = true; render(); window.scrollTo(0, document.body.scrollHeight); };
$("save").onclick = async () => { collect(); const r = await api("questions", { questions: Q }); if (r && r.ok) { toast("Сохранено: " + r.count + " вопр. Новые вопросы попадут в следующую созданную игру."); load(); } else if (r) toast(r.msg || "Не удалось сохранить"); };
document.querySelectorAll("[data-preset]").forEach(b => b.onclick = async () => {
  if (!b.dataset.sure) { b.dataset.sure = "1"; const t = b.textContent; b.textContent = "Заменить все вопросы? Нажмите ещё раз"; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = t; } }, 4000); return; }
  delete b.dataset.sure; const r = await api("preset", { name: b.dataset.preset }); if (r && r.ok) { toast("Загружено вопросов: " + r.count); load(); } else if (r) toast(r.msg);
});
window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
load();
})();
