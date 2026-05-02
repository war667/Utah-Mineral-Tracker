const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 80;
const DATA_DIR = '/data';
const HTML_FILE = path.join(__dirname, 'utah_mineral_tracker.html');

const USERS = { 'admin': hashPassword('Minerals2026!') };
const sessions = {};
const SESSION_HOURS = 72;

function hashPassword(pw) { return crypto.createHash('sha256').update(pw).digest('hex'); }
function createSession(user) { const t = crypto.randomBytes(32).toString('hex'); sessions[t] = { user, expires: Date.now() + SESSION_HOURS * 3600000 }; return t; }
function validateSession(t) { const s = sessions[t]; if (!s) return null; if (Date.now() > s.expires) { delete sessions[t]; return null; } return s.user; }

function dataFile(name) { return path.join(DATA_DIR, `${name}.json`); }
function loadData(name) { try { if (fs.existsSync(dataFile(name))) return JSON.parse(fs.readFileSync(dataFile(name), 'utf8')); } catch {} return { parcels: null, notes: {} }; }
function saveData(name, data) { try { if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(dataFile(name), JSON.stringify(data, null, 2)); return true; } catch { return false; } }

const LOGIN_HTML = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Login — Utah Mineral Tracker</title><link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap" rel="stylesheet"><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'JetBrains Mono',monospace;background:#0a0f1a;color:#e2e8f0;min-height:100vh;display:flex;align-items:center;justify-content:center}.login-box{background:#111827;border:1px solid #1e293b;border-radius:12px;padding:40px;width:380px;max-width:90vw}h1{font-size:16px;font-weight:700;letter-spacing:.05em;background:linear-gradient(135deg,#a855f7,#6366f1);-webkit-background-clip:text;-webkit-text-fill-color:transparent;margin-bottom:6px}.sub{font-size:10px;color:#64748b;letter-spacing:.06em;margin-bottom:30px}label{font-size:11px;color:#94a3b8;letter-spacing:.08em;display:block;margin-bottom:6px}input{width:100%;padding:10px 14px;background:#0a0f1a;border:1px solid #334155;border-radius:6px;color:#e2e8f0;font-family:inherit;font-size:13px;margin-bottom:18px}input:focus{outline:none;border-color:#a855f7}button{width:100%;padding:12px;border:none;border-radius:6px;background:linear-gradient(135deg,#a855f7,#6366f1);color:#fff;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer}.error{color:#ef4444;font-size:11px;margin-bottom:14px;display:none}</style></head><body><div class="login-box"><h1>UTAH MINERAL LEASE TRACKER</h1><div class="sub">BLM OIL & GAS • SITLA MINERALS</div><div class="error" id="err">Invalid username or password</div><label>USERNAME</label><input type="text" id="user" autocomplete="username" autofocus><label>PASSWORD</label><input type="password" id="pass" autocomplete="current-password"><button onclick="login()">LOGIN</button></div><script>document.getElementById('pass').addEventListener('keydown',e=>{if(e.key==='Enter')login()});async function login(){const user=document.getElementById('user').value.trim(),pass=document.getElementById('pass').value;if(!user||!pass)return;const res=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,pass})});if(res.ok){const d=await res.json();document.cookie='session='+d.token+';path=/;max-age='+(72*3600)+';SameSite=Strict';location.reload();}else document.getElementById('err').style.display='block';}</script></body></html>`;

function getCookie(req, name) { for (const c of (req.headers.cookie || '').split(';')) { const [k, v] = c.trim().split('='); if (k === name) return v; } return null; }
function readBody(req) { return new Promise((res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { try { res(JSON.parse(b)); } catch { res(b); } }); }); }
function send(res, code, data, type = 'application/json') { res.writeHead(code, { 'Content-Type': type }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/login' && req.method === 'POST') { const body = await readBody(req); if (USERS[body.user] && USERS[body.user] === hashPassword(body.pass || '')) return send(res, 200, { token: createSession(body.user) }); return send(res, 401, { error: 'Invalid' }); }
  if (url.pathname === '/api/logout') { const t = getCookie(req, 'session'); if (t) delete sessions[t]; return send(res, 200, { ok: true }); }
  const token = getCookie(req, 'session');
  const user = validateSession(token);
  if (!user) { if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) return send(res, 200, LOGIN_HTML, 'text/html'); return send(res, 401, { error: 'Not authenticated' }); }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) { try { return send(res, 200, fs.readFileSync(HTML_FILE, 'utf8'), 'text/html'); } catch { return send(res, 500, 'App not found'); } }
  const dataMatch = url.pathname.match(/^\/api\/data\/([\w_]+)$/);
  if (dataMatch) {
    const name = dataMatch[1];
    if (req.method === 'GET') return send(res, 200, loadData(name));
    if (req.method === 'POST') { const body = await readBody(req); body.updated = new Date().toISOString(); body.updatedBy = user; const ok = saveData(name, body); return send(res, ok ? 200 : 500, ok ? { ok: true } : { error: 'Save failed' }); }
  }
  if (url.pathname === '/api/me') return send(res, 200, { user });
  send(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => console.log(`Utah Mineral Tracker running on port ${PORT}`));
