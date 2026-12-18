// School Onboarding — demo target app for QAgent. Zero dependencies: `node server.js`
// Planted defects (for the hackathon demo):
//   BUG_DUPLICATES=1 (default) → CSV with duplicate student_id returns 500 + stack trace in logs/app.log
//   BREAK_UI=1                 → "Create school" button renamed to "Save school" (breaks generated selectors)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 4000);
const BREAK_UI = process.env.BREAK_UI === '1';
const BUG_DUPLICATES = process.env.BUG_DUPLICATES !== '0';
const MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MB
const LOG_FILE = path.join(__dirname, 'logs', 'app.log');
fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });

function log(entry) {
  fs.appendFileSync(LOG_FILE, JSON.stringify({ ts: new Date().toISOString(), service: 'school-api', ...entry }) + '\n');
}

// ---------------- data ----------------
const USERS = {
  'admin@school.test': { password: 'Admin@123', role: 'admin', name: 'Asha (Admin)' },
  'teacher@school.test': { password: 'Teacher@123', role: 'teacher', name: 'Ravi (Teacher)' },
};
const sessions = new Map();
let db;
function seed() {
  db = {
    nextId: 3,
    schools: [
      { id: 1, name: 'Green Valley High', code: 'GVH01', email: 'office@greenvalley.test', city: 'Chennai',
        students: [{ student_id: 'S1001', name: 'Meena S', grade: '8' }, { student_id: 'S1002', name: 'Arjun P', grade: '9' }] },
      { id: 2, name: 'Riverside Public School', code: 'RPS02', email: 'admin@riverside.test', city: 'Bengaluru', students: [] },
    ],
  };
}
seed();

// ---------------- helpers ----------------
class HttpError extends Error { constructor(status, body) { super(body.error || 'error'); this.status = status; this.body = body; } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 8 * MAX_UPLOAD_BYTES) { reject(new HttpError(413, { error: 'Request too large' })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new HttpError(400, { error: 'Body must be valid JSON' }); }
}
function currentUser(req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
  return m && sessions.get(m[1]);
}
function send(res, status, body, headers = {}) {
  const isHtml = typeof body === 'string';
  res.writeHead(status, { 'content-type': isHtml ? 'text/html; charset=utf-8' : 'application/json', ...headers });
  res.end(isHtml ? body : JSON.stringify(body));
}

// ---------------- business logic ----------------
function validateSchool(b) {
  const errors = {};
  if (!b.name || !String(b.name).trim()) errors.name = 'School name is required';
  if (!b.code || !String(b.code).trim()) errors.code = 'School code is required';
  else if (!/^[A-Z0-9]{3,10}$/.test(b.code)) errors.code = 'School code must be 3–10 capital letters or digits';
  if (!b.email || !String(b.email).trim()) errors.email = 'Contact email is required';
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) errors.email = 'Enter a valid email address';
  if (!b.city || !String(b.city).trim()) errors.city = 'City is required';
  return errors;
}

function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (!lines.length) throw new HttpError(400, { error: 'The CSV file is empty' });
  const header = lines[0].split(',').map(h => h.trim().toLowerCase());
  const required = ['student_id', 'name', 'grade'];
  const missing = required.filter(c => !header.includes(c));
  if (missing.length) throw new HttpError(400, { error: `Missing columns: ${missing.join(', ')}`, missingColumns: missing });
  return lines.slice(1).map((l, i) => {
    const cells = l.split(',').map(c => c.trim());
    const row = Object.fromEntries(header.map((h, j) => [h, cells[j] || '']));
    row._line = i + 2;
    return row;
  });
}

// Simulates the persistence layer. The DB has a UNIQUE index on student_id.
function insertStudents(school, rows) {
  const seen = new Set(school.students.map(s => s.student_id));
  for (const r of rows) {
    if (seen.has(r.student_id)) {
      // PLANTED BUG: the import service never de-duplicates, so the DB constraint error escapes as a 500.
      throw new Error(`SqliteError: UNIQUE constraint failed: students.student_id (value='${r.student_id}', line ${r._line})`);
    }
    seen.add(r.student_id);
  }
  rows.forEach(r => school.students.push({ student_id: r.student_id, name: r.name, grade: r.grade }));
}

function importStudents(school, rows) {
  const invalid = rows.filter(r => !r.student_id || !r.name || !r.grade).map(r => ({ line: r._line, reason: 'student_id, name and grade are required' }));
  let valid = rows.filter(r => r.student_id && r.name && r.grade);
  const duplicates = [];
  if (!BUG_DUPLICATES) {
    // Correct behaviour (BUG_DUPLICATES=0): report duplicates, import the rest.
    const seen = new Set(school.students.map(s => s.student_id));
    valid = valid.filter(r => { if (seen.has(r.student_id)) { duplicates.push({ line: r._line, student_id: r.student_id }); return false; } seen.add(r.student_id); return true; });
  }
  insertStudents(school, valid);
  return { imported: valid.length, duplicates, invalid };
}

// ---------------- pages ----------------
function layout(user, title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} · School Onboarding</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;font-family:Segoe UI,system-ui,sans-serif;background:#f5f7fb;color:#1f2937}
header{background:#1e3a8a;color:#fff;padding:12px 24px;display:flex;align-items:center;gap:24px}
header a{color:#c7d2fe;text-decoration:none}header a:hover{color:#fff}header .brand{font-weight:700;color:#fff}
header .who{margin-left:auto;font-size:13px}
main{max-width:900px;margin:28px auto;padding:0 20px}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:22px;margin-bottom:18px}
h1{font-size:22px;margin:0 0 16px}label{display:block;font-weight:600;margin:12px 0 4px;font-size:14px}
input{width:100%;padding:9px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:14px}
button,.btn{display:inline-block;background:#2563eb;color:#fff;border:0;border-radius:6px;padding:9px 16px;font-size:14px;cursor:pointer;text-decoration:none;margin-top:14px}
.field-error{color:#b91c1c;font-size:13px;margin:4px 0 0}
.alert{padding:10px 12px;border-radius:6px;margin-top:14px;font-size:14px}
.alert.error{background:#fef2f2;color:#991b1b;border:1px solid #fecaca}.alert.ok{background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:9px;border-bottom:1px solid #e5e7eb;font-size:14px}
.muted{color:#6b7280;font-size:13px}
</style></head><body>
${user ? `<header><span class="brand">🏫 School Onboarding</span>
<nav style="display:flex;gap:18px"><a href="/">Dashboard</a><a href="/schools">Schools</a>${user.role === 'admin' ? '<a href="/schools/new">Add school</a>' : ''}</nav>
<span class="who">${esc(user.name)} · <a href="/logout">Sign out</a></span></header>` : ''}
<main>${body}</main></body></html>`;
}

const loginPage = () => layout(null, 'Sign in', `
<div class="card" style="max-width:380px;margin:60px auto">
<h1>Sign in</h1>
<form id="f">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username">
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password">
<button type="submit">Sign in</button>
<div id="msg" role="alert"></div></form></div>
<script>
f.onsubmit=async e=>{e.preventDefault();msg.className='';msg.textContent='';
const r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:email.value,password:password.value})});
if(r.ok){location.href='/'}else{const j=await r.json();msg.className='alert error';msg.textContent=j.error}};
</script>`);

const dashboardPage = u => layout(u, 'Dashboard', `
<h1>Welcome, ${esc(u.name)}</h1>
<div class="card"><p><b>${db.schools.length}</b> schools onboarded · <b>${db.schools.reduce((n, s) => n + s.students.length, 0)}</b> students imported</p>
<a class="btn" href="/schools">View schools</a> ${u.role === 'admin' ? '<a class="btn" href="/schools/new">Onboard a new school</a>' : ''}</div>`);

const schoolsPage = u => layout(u, 'Schools', `
<h1>Schools</h1>
<div class="card"><table><thead><tr><th>Name</th><th>Code</th><th>City</th><th>Students</th></tr></thead><tbody>
${db.schools.map(s => `<tr><td><a href="/schools/${s.id}">${esc(s.name)}</a></td><td>${esc(s.code)}</td><td>${esc(s.city)}</td><td>${s.students.length}</td></tr>`).join('')}
</tbody></table></div>`);

const newSchoolPage = u => {
  const label = BREAK_UI ? 'Save school' : 'Create school';
  const testId = BREAK_UI ? 'save-school' : 'create-school';
  return layout(u, 'Add school', `
<h1>Onboard a new school</h1>
<form id="f" class="card" novalidate>
${[['name', 'School name', 'text'], ['code', 'School code', 'text'], ['email', 'Contact email', 'email'], ['city', 'City', 'text']].map(([id, l, t]) =>
  `<label for="${id}">${l}</label><input id="${id}" name="${id}" type="${t}"><p class="field-error" id="${id}-error"></p>`).join('')}
<button type="submit" data-testid="${testId}">${label}</button>
<div id="msg" role="alert"></div></form>
<script>
f.onsubmit=async e=>{e.preventDefault();document.querySelectorAll('.field-error').forEach(p=>p.textContent='');msg.className='';msg.textContent='';
const v=id=>document.getElementById(id).value;
const body={name:v('name'),code:v('code'),email:v('email'),city:v('city')};
const r=await fetch('/api/schools',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();
if(r.status===201){location.href='/schools/'+j.id+'?created=1';return}
if(j.errors){for(const k in j.errors){document.getElementById(k+'-error').textContent=j.errors[k]}}
msg.className='alert error';msg.textContent=j.error||'Could not create school'};
</script>`);
};

const schoolPage = (u, s, created) => layout(u, s.name, `
<h1>${esc(s.name)}</h1>
${created ? '<div class="alert ok" role="status">School created successfully.</div>' : ''}
<div class="card"><p class="muted">Code ${esc(s.code)} · ${esc(s.city)} · ${esc(s.email)}</p>
${u.role === 'admin' ? `<a class="btn" href="/schools/${s.id}/upload">Upload students</a>` : ''}</div>
<div class="card"><h2 style="font-size:17px;margin-top:0">Students (${s.students.length})</h2>
${s.students.length ? `<table><thead><tr><th>Student ID</th><th>Name</th><th>Grade</th></tr></thead><tbody>
${s.students.map(st => `<tr><td>${esc(st.student_id)}</td><td>${esc(st.name)}</td><td>${esc(st.grade)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No students imported yet.</p>'}</div>`);

const uploadPage = (u, s) => layout(u, 'Upload students', `
<h1>Upload students · ${esc(s.name)}</h1>
<form id="f" class="card">
<p class="muted">CSV with columns <code>student_id,name,grade</code>. Maximum size 1 MB.</p>
<label for="file">Student CSV file</label><input id="file" name="file" type="file">
<button type="submit">Upload</button>
<div id="msg" role="alert"></div></form>
<script>
f.onsubmit=async e=>{e.preventDefault();msg.className='';msg.textContent='';const fl=file.files[0];
if(!fl){msg.className='alert error';msg.textContent='Choose a CSV file to upload';return}
const csv=await fl.text();
const r=await fetch('/api/schools/${s.id}/students',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({filename:fl.name,size:fl.size,csv})});
let j={};try{j=await r.json()}catch{}
if(r.ok){msg.className='alert ok';msg.textContent='Imported '+j.imported+' students.'+(j.duplicates.length?' Duplicates skipped: '+j.duplicates.map(d=>d.student_id).join(', ')+'.':'')+(j.invalid.length?' Invalid rows: '+j.invalid.map(d=>d.line).join(', ')+'.':'')}
else{msg.className='alert error';msg.textContent=j.error||'Upload failed'}};
</script>`);

const deniedPage = u => layout(u, 'Access denied', `<div class="card"><h1>Access denied</h1><p>You do not have permission to view this page. Only school administrators can onboard schools.</p><a class="btn" href="/">Back to dashboard</a></div>`);
const notFoundPage = u => layout(u, 'Not found', `<div class="card"><h1>Page not found</h1><a class="btn" href="/">Back to dashboard</a></div>`);

// ---------------- router ----------------
async function handle(req, res, ctx) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname, m = req.method;
  const user = currentUser(req);
  ctx.user = user && user.email;

  // ----- public -----
  if (m === 'GET' && p === '/health') return send(res, 200, { ok: true, bugDuplicates: BUG_DUPLICATES, breakUi: BREAK_UI });
  if (m === 'GET' && p === '/login') return send(res, 200, loginPage());
  if (m === 'POST' && p === '/api/login') {
    const b = await readJson(req);
    const u = USERS[b.email];
    if (!u || u.password !== b.password) throw new HttpError(401, { error: 'Invalid email or password' });
    const sid = crypto.randomBytes(16).toString('hex');
    sessions.set(sid, { email: b.email, role: u.role, name: u.name });
    return send(res, 200, { ok: true, role: u.role }, { 'set-cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax` });
  }
  if (m === 'POST' && p === '/api/reset') { seed(); return send(res, 200, { ok: true }); } // test-data reset hook

  // ----- auth wall -----
  if (!user) {
    if (p.startsWith('/api/')) throw new HttpError(401, { error: 'Not signed in' });
    res.writeHead(302, { location: '/login' }); return res.end();
  }
  const isAdmin = user.role === 'admin';
  if (m === 'GET' && p === '/logout') {
    for (const [k, v] of sessions) if (v === user) sessions.delete(k);
    res.writeHead(302, { location: '/login', 'set-cookie': 'sid=; Path=/; Max-Age=0' }); return res.end();
  }

  // ----- pages -----
  if (m === 'GET' && p === '/') return send(res, 200, dashboardPage(user));
  if (m === 'GET' && p === '/schools') return send(res, 200, schoolsPage(user));
  if (m === 'GET' && p === '/schools/new') return isAdmin ? send(res, 200, newSchoolPage(user)) : send(res, 403, deniedPage(user));
  let mm;
  if (m === 'GET' && (mm = p.match(/^\/schools\/(\d+)$/))) {
    const s = db.schools.find(x => x.id === +mm[1]);
    return s ? send(res, 200, schoolPage(user, s, url.searchParams.has('created'))) : send(res, 404, notFoundPage(user));
  }
  if (m === 'GET' && (mm = p.match(/^\/schools\/(\d+)\/upload$/))) {
    if (!isAdmin) return send(res, 403, deniedPage(user));
    const s = db.schools.find(x => x.id === +mm[1]);
    return s ? send(res, 200, uploadPage(user, s)) : send(res, 404, notFoundPage(user));
  }

  // ----- API -----
  if (m === 'GET' && p === '/api/me') return send(res, 200, user);
  if (m === 'GET' && p === '/api/schools') return send(res, 200, db.schools.map(({ students, ...s }) => ({ ...s, studentCount: students.length })));
  if (m === 'POST' && p === '/api/schools') {
    if (!isAdmin) throw new HttpError(403, { error: 'Only administrators can onboard schools' });
    const b = await readJson(req);
    const errors = validateSchool(b);
    if (Object.keys(errors).length) throw new HttpError(400, { error: 'Please fix the highlighted fields', errors });
    if (db.schools.some(s => s.name.trim().toLowerCase() === b.name.trim().toLowerCase()))
      throw new HttpError(409, { error: `A school named "${b.name.trim()}" already exists`, errors: { name: 'This school name is already taken' } });
    const s = { id: db.nextId++, name: b.name.trim(), code: b.code.trim(), email: b.email.trim(), city: b.city.trim(), students: [] };
    db.schools.push(s);
    const { students, ...out } = s;
    return send(res, 201, out);
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/schools\/(\d+)$/))) {
    const s = db.schools.find(x => x.id === +mm[1]);
    if (!s) throw new HttpError(404, { error: 'School not found' });
    return send(res, 200, s);
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/schools\/(\d+)\/students$/))) {
    if (!isAdmin) throw new HttpError(403, { error: 'Only administrators can upload students' });
    const s = db.schools.find(x => x.id === +mm[1]);
    if (!s) throw new HttpError(404, { error: 'School not found' });
    const b = await readJson(req);
    if (!b.filename || !/\.csv$/i.test(b.filename)) throw new HttpError(415, { error: 'Only .csv files are accepted' });
    const size = Math.max(Number(b.size) || 0, Buffer.byteLength(b.csv || ''));
    if (size > MAX_UPLOAD_BYTES) throw new HttpError(413, { error: 'File is too large. The maximum size is 1 MB' });
    const rows = parseCsv(b.csv || '');
    return send(res, 200, importStudents(s, rows));
  }

  if (p.startsWith('/api/')) throw new HttpError(404, { error: 'Not found' });
  return send(res, 404, notFoundPage(user));
}

http.createServer(async (req, res) => {
  const correlationId = req.headers['x-correlation-id'] || crypto.randomUUID();
  res.setHeader('x-correlation-id', correlationId);
  const start = Date.now();
  const ctx = {};
  res.on('finish', () => log({ level: 'info', correlationId, user: ctx.user, method: req.method, path: req.url, status: res.statusCode, durationMs: Date.now() - start }));
  try {
    await handle(req, res, ctx);
  } catch (err) {
    if (err instanceof HttpError) {
      send(res, err.status, { ...err.body, correlationId });
      log({ level: 'warn', correlationId, user: ctx.user, method: req.method, path: req.url, status: err.status, message: err.message });
    } else {
      send(res, 500, { error: 'Internal Server Error', correlationId });
      log({ level: 'error', correlationId, user: ctx.user, method: req.method, path: req.url, status: 500, message: err.message, stack: err.stack });
    }
  }
}).listen(PORT, () => console.log(`School Onboarding running on http://localhost:${PORT}  (BUG_DUPLICATES=${BUG_DUPLICATES ? 1 : 0}, BREAK_UI=${BREAK_UI ? 1 : 0})`));
