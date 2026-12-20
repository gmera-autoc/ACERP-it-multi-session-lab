// Aplicación de destino SINTÉTICA para pruebas locales del laboratorio.
// No es ACERP ni contiene datos reales. Usuarios y contraseña son ficticios
// y existen solo para demostrar autenticaciones independientes.
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.TARGET_PORT || 4600);
const HOST = process.env.TARGET_HOST || '127.0.0.1';
// Contraseña de demostración del destino sintético (no es una credencial real).
const DEMO_PASSWORD = process.env.TARGET_DEMO_PASSWORD || 'demo';
const USERS = ['recepcion', 'supervisor', 'tecnico01', 'tecnico02', 'almacen', 'cotizacion',
  'calidad', 'admin', 'entrega', 'gerente', 'usuario11', 'usuario12', 'usuario13', 'usuario14', 'usuario15'];

const sessions = new Map(); // sid -> { user, loads }
let notes = []; // registro compartido, para ver concurrencia entre usuarios

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => {
  const i = c.indexOf('='); return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1))];
}));
const body = (req) => new Promise((res) => { const ch = []; req.on('data', (d) => ch.push(d)); req.on('end', () => res(Buffer.concat(ch))); });

function page(title, inner, user) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Destino sintético</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;background:#f4f6f8;color:#1d2733}
header{background:#24415f;color:#fff;padding:10px 16px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
main{padding:16px;max-width:900px}
.card{background:#fff;border:1px solid #d5dbe1;border-radius:4px;padding:12px;margin-bottom:12px}
label{display:block;margin:8px 0 4px;font-size:14px}
input,textarea,select,button{font-size:16px;padding:8px;box-sizing:border-box}
input[type=text],input[type=password],textarea{width:100%}
button{background:#24415f;color:#fff;border:0;border-radius:3px;cursor:pointer}
nav a{color:#fff;margin-right:12px}
code{background:#eef1f4;padding:1px 4px}
#hit{width:100%;height:120px;background:#dfe7ef;border:2px dashed #7a8ea3;display:flex;align-items:center;justify-content:center;user-select:none}
</style></head><body>
<header><strong>Destino sintético MSL</strong>
<nav>${user ? `<a href="/">Inicio</a><a href="/clicks">Eventos</a><a href="/scroll">Desplazamiento</a><a href="/upload">Archivo</a><a href="/logout">Salir</a>` : ''}</nav>
<span id="who">${user ? 'Usuario: ' + esc(user) : 'Sin sesión'}</span></header>
<main>${inner}</main>
<script>document.body.dataset.loadId='${crypto.randomUUID()}';</script>
</body></html>`;
}

function send(res, code, html, headers = {}) {
  res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const c = cookies(req);
  const s = c.sid && sessions.get(c.sid);
  const user = s?.user;

  if (url.pathname === '/health') { res.end('ok'); return; }

  if (url.pathname === '/login' && req.method === 'POST') {
    const f = new URLSearchParams((await body(req)).toString());
    const u = f.get('usuario'); const p = f.get('clave');
    if (USERS.includes(u) && p === DEMO_PASSWORD) {
      const sid = crypto.randomBytes(16).toString('hex');
      sessions.set(sid, { user: u, loads: 0 });
      res.writeHead(303, { location: '/', 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/` }); res.end(); return;
    }
    send(res, 401, page('Acceso', `<div class="card" id="login-error">Usuario o clave inválidos.</div><a href="/login">Volver</a>`)); return;
  }
  if (url.pathname === '/login') {
    send(res, 200, page('Acceso', `<div class="card"><h2>Iniciar sesión</h2>
<form method="post" action="/login" id="login-form">
<label for="usuario">Usuario</label><input type="text" id="usuario" name="usuario" autocomplete="off">
<label for="clave">Clave</label><input type="password" id="clave" name="clave">
<p><button type="submit" id="entrar">Entrar</button></p></form>
<p style="font-size:13px">Aplicación sintética de pruebas. Usuarios: ${USERS.slice(0, 10).map(esc).join(', ')}…</p></div>`)); return;
  }
  if (url.pathname === '/logout') { if (c.sid) sessions.delete(c.sid); res.writeHead(303, { location: '/login', 'set-cookie': 'sid=; Max-Age=0; Path=/' }); res.end(); return; }
  if (url.pathname === '/redirect') { res.writeHead(302, { location: url.searchParams.get('to') || '/' }); res.end(); return; }
  if (url.pathname === '/slow') { await new Promise((r) => setTimeout(r, Number(url.searchParams.get('ms') || 4000))); send(res, 200, page('Lenta', '<div class="card">Carga lenta completada</div>', user)); return; }
  if (url.pathname === '/error500') { send(res, 500, page('Error', '<div class="card">Error 500 sintético</div>', user)); return; }

  if (!user) { res.writeHead(303, { location: '/login' }); res.end(); return; }
  s.loads++;

  if (url.pathname === '/' ) {
    if (req.method === 'POST') { const f = new URLSearchParams((await body(req)).toString()); notes.push({ user, text: (f.get('nota') || '').slice(0, 200), at: new Date().toISOString() }); notes = notes.slice(-20); res.writeHead(303, { location: '/' }); res.end(); return; }
    send(res, 200, page('Inicio', `
<div class="card"><h2 id="welcome">Bienvenido, ${esc(user)}</h2>
<p>Cargas de esta sesión: <strong id="loads">${s.loads}</strong> · Cargada: <span id="loaded-at">${new Date().toISOString()}</span></p>
<p>localStorage: <code id="ls"></code> · sessionStorage: <code id="ss"></code></p></div>
<div class="card"><h3>Formulario en curso</h3>
<form method="post" action="/"><label for="nota">Nota de trabajo</label><textarea id="nota" name="nota" rows="3"></textarea>
<label for="prioridad">Prioridad</label><select id="prioridad" name="prioridad"><option>Normal</option><option>Alta</option></select>
<p><button type="submit" id="guardar">Guardar nota</button></p></form></div>
<div class="card"><h3>Notas compartidas</h3><ul id="notes">${notes.map((n) => `<li>${esc(n.user)}: ${esc(n.text)}</li>`).join('')}</ul></div>
<script>
const k='msl-user'; if(!localStorage.getItem(k)) localStorage.setItem(k,'${esc(user)}@'+Date.now());
if(!sessionStorage.getItem(k)) sessionStorage.setItem(k,'tab-'+Math.random().toString(36).slice(2,8));
document.getElementById('ls').textContent=localStorage.getItem(k); document.getElementById('ss').textContent=sessionStorage.getItem(k);
</script>`, user)); return;
  }
  if (url.pathname === '/clicks') {
    send(res, 200, page('Eventos', `<div class="card"><div id="hit" tabindex="0">Zona de prueba</div>
<p>click: <b id="c">0</b> · dblclick: <b id="d">0</b> · touchstart: <b id="t">0</b> · teclas: <b id="k">0</b> · wheel: <b id="w">0</b></p>
<input type="text" id="campo" placeholder="Escriba aquí"></div>
<script>const h=document.getElementById('hit');const inc=id=>{const e=document.getElementById(id);e.textContent=+e.textContent+1};
h.addEventListener('click',()=>inc('c'));h.addEventListener('dblclick',()=>inc('d'));h.addEventListener('touchstart',()=>inc('t'),{passive:true});
document.addEventListener('keydown',()=>inc('k'));document.addEventListener('wheel',()=>inc('w'),{passive:true});</script>`, user)); return;
  }
  if (url.pathname === '/scroll') {
    send(res, 200, page('Desplazamiento', `<div style="width:3000px;height:4000px;background:linear-gradient(135deg,#fff,#cbd6e2)"><p id="pos">0,0</p></div>
<script>addEventListener('scroll',()=>{document.getElementById('pos').textContent=scrollX+','+scrollY})</script>`, user)); return;
  }
  if (url.pathname === '/upload' && req.method === 'POST') {
    const b = await body(req); const m = /filename="([^"]*)"/.exec(b.toString('latin1'));
    send(res, 200, page('Archivo', `<div class="card" id="upload-result">Recibido: ${esc(m ? m[1] : '(ninguno)')} · ${b.length} bytes</div>`, user)); return;
  }
  if (url.pathname === '/upload') {
    send(res, 200, page('Archivo', `<div class="card"><form method="post" enctype="multipart/form-data" action="/upload">
<input type="file" id="archivo" name="archivo" accept="image/*"><p><button id="subir">Subir</button></p></form></div>`, user)); return;
  }
  send(res, 404, page('No encontrado', '<div class="card">404</div>', user));
});

server.listen(PORT, HOST, () => console.log(`[destino-sintético] http://${HOST}:${PORT}`));
