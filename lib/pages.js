/* HTML-страницы. Логика — в public/*.js, оформление — в public/live.css. */
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const head = title => `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(title)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/live.css">
</head>`;

exports.playerPage = () => `${head('Evolet Live')}
<body><div class="wrap" id="app"><p class="small">Загрузка игры…</p></div><noscript>Включите JavaScript, чтобы играть.</noscript>
<script src="/player.js"></script></body></html>`;

exports.loginPage = ({ err, csrf }) => `${head('Вход ведущего — Evolet Live')}
<body><div class="wrap"><form class="card ph" method="post" action="/host/login" autocomplete="off" style="margin-top:8vh">
<div class="logo"><i><b></b><b></b><b></b><b></b></i>Evolet <em>Live</em></div>
<h2>Вход ведущего</h2><p class="small">Экран ведущего и редактор вопросов доступны только по паролю ведущего.</p>
${err ? `<div class="err" role="alert">${h(err)}</div>` : ''}
<input type="hidden" name="csrf" value="${h(csrf)}">
<label class="field">Пароль ведущего<input name="password" type="password" required autofocus></label>
<button class="btn" type="submit">Войти</button>
<a class="small" href="/" style="color:var(--mut)">← Экран игрока</a>
</form></div></body></html>`;

exports.hostPage = ({ csrf }) => `${head('Ведущий — Evolet Live')}
<body data-csrf="${h(csrf)}"><div class="wrap" id="app"><p class="small">Загрузка…</p></div>
<script src="/qrcode.js"></script>
<script src="/host.js"></script></body></html>`;

exports.editorPage = ({ csrf }) => `${head('Вопросы — Evolet Live')}
<body data-csrf="${h(csrf)}"><div class="wrap">
<div class="hbar"><div class="logo"><i><b></b><b></b><b></b><b></b></i>Evolet <em>Live</em></div><a class="btn ghost sm" href="/host">← Экран ведущего</a></div>
<div class="card" style="margin:20px 0;display:grid;gap:12px">
 <p class="small" style="font-size:16px">Изменения применяются к следующей созданной игре; идущая игра не меняется. Ответы игроков проверяет сервер — правильные ответы на телефоны не передаются.</p>
 <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center"><span class="small">Готовые наборы:</span>
 <button class="btn ghost sm" data-preset="test">3 тестовых вопроса</button><button class="btn ghost sm" data-preset="full">Полный набор Evolet (17)</button><button class="btn ghost sm" data-preset="people">Кто чем занимается (29)</button></div>
</div>
<div class="qed" id="list"><p class="small">Загрузка…</p></div>
<div class="bar2"><span style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><select id="newType" style="width:auto;min-height:44px;font-size:15px"><option value="ch">Выбор ответа</option><option value="ord">Собери цепочку</option><option value="poll">Мнение зала</option></select><button class="btn ghost sm" id="add">+ Добавить вопрос</button><span class="small" id="cnt"></span></span>
<button class="btn" id="save">Сохранить вопросы</button></div>
</div><script src="/editor.js"></script></body></html>`;
