/* =====================  KIMS Icon · Care Manager — core  ===================== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IC = {
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  bed: '<path d="M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M3 15h18M3 21v-3M21 21v-3M7 9V6h4v3"/>',
  userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  utensils: '<path d="M4 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M6 3v18M18 3c-2 2-3 5-3 8h3v10"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24">${IC[n] || ''}</svg>`;
const STATUS = {
  AVAILABLE: { label: 'Free', color: 'var(--free)' }, OCCUPIED: { label: 'Occupied', color: 'var(--occ)' },
  NEEDS_CLEANING: { label: 'Needs cleaning', color: 'var(--dirty)' }, CLEANING: { label: 'Cleaning', color: 'var(--clean)' }, MAINTENANCE: { label: 'Maintenance', color: 'var(--maint)' }
};
const TYPE = { SINGLE: 'Single', DOUBLE: '2 Sharing', TRIPLE: '3 Sharing', WARD: 'General Ward' };
const DIETS = ['NORMAL', 'DIABETIC', 'SOFT', 'LIQUID', 'LOW_SALT', 'NPO'];
const SLOTS = { MORNING: ['Morning', 'before 12 PM'], AFTERNOON: ['Afternoon', '12 – 4 PM'], EVENING: ['Evening', '4 – 8 PM'], NIGHT: ['Night', 'after 8 PM'] };
const dietName = d => String(d || '').replace('_', ' ');
const dietTag = d => `<span class="diet ${d === 'NPO' ? 'npo' : ''}">${dietName(d)}</span>`;
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const fmtDT = iso => iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const fmtT = iso => iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
const ago = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago'; };
const locStr = l => `${l.floor} · ${l.ward} · Room ${l.room}${l.type === 'WARD' ? ' (Bed ' + l.bed + ')' : '-' + l.bed}`;

let token = localStorage.getItem('kims_token'), user = null, tab = '', floors = [];
let floorTab = 'all', statusFilter = 'all', search = '';

async function api(path, opts = {}) {
  const r = await fetch('/api' + path, {
    method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (r.status === 401 && path !== '/login') { logout(); throw new Error('Please login again'); }
  if (opts.blob) { if (!r.ok) throw new Error((await r.json()).error); return r.blob(); }
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3000); }
async function saveBlob(path, filename) {
  try { const b = await api(path, { blob: true }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = filename; a.click(); toast('Excel downloaded'); }
  catch (e) { toast(e.message); }
}

/* ---------- roles → menu ---------- */
const NAV = {
  DIRECTOR: [['overview', 'Overview', 'grid'], ['beds', 'Bed Map', 'bed'], ['admit', 'Admit Patient', 'userplus'], ['discharges', 'Discharges Today', 'calendar'], ['patients', 'Patients', 'users'], ['nurses', 'Nurses', 'heart'], ['tickets', 'Issues', 'alert'], ['meals', 'Meals', 'utensils'], ['staff', 'Staff Accounts', 'users'], ['setup', 'Setup', 'settings'], ['activity', 'Activity Log', 'list']],
  ACCOUNTS: [['admit', 'Admit Patient', 'userplus'], ['discharges', 'Discharges Today', 'calendar'], ['beds', 'Bed Availability', 'bed'], ['patients', 'Patients', 'users'], ['overview', 'Overview', 'grid']],
  SUPERVISOR: [['overview', 'Overview', 'grid'], ['beds', 'Bed Map', 'bed'], ['admit', 'Admit Patient', 'userplus'], ['discharges', 'Discharges Today', 'calendar'], ['nurses', 'Nurses', 'heart'], ['tickets', 'Issues', 'alert'], ['rounds', 'Room Rounds', 'clipboard'], ['meals', 'Meals', 'utensils'], ['patients', 'Patients', 'users']],
  NURSE: [['mine', 'My Patients', 'heart'], ['discharges', "Today's Discharges", 'calendar']],
  CARE: [['rounds', 'Room Rounds', 'clipboard'], ['myissues', 'Issues I Reported', 'alert']]
};
const ROLE_NAME = { DIRECTOR: 'Health Director', ACCOUNTS: 'Accounts', SUPERVISOR: 'Supervisor', NURSE: 'Nurse', CARE: 'Patient Care' };
const SUBTITLE = {
  overview: 'Live numbers for the whole hospital', beds: 'Every floor, room and bed right now', admit: 'Create the patient account and give a bed',
  discharges: 'Who is going home today, and which rooms will be free', patients: 'Everyone admitted, and recent discharges', nurses: 'Each nurse looks after up to 9 patients',
  tickets: 'Problems found during room rounds', meals: 'Excel sheets for the kitchen — floor-wise and room-wise', staff: 'Create and manage login accounts',
  setup: 'Rooms, rates and doctors', activity: 'Who did what, and when', mine: 'Your patients on this shift', rounds: 'Visit each room and note any problem', myissues: 'Problems you have reported'
};

/* ---------- login / start ---------- */
async function doLogin(e) {
  e.preventDefault();
  try { const d = await api('/login', { method: 'POST', body: { username: $('#lu').value, password: $('#lp').value } }); token = d.token; localStorage.setItem('kims_token', token); await start(); }
  catch (er) { $('#lerr').textContent = er.message; }
}
function logout() { localStorage.removeItem('kims_token'); token = null; location.reload(); }
async function boot() { if (token) await start(); }
async function start() {
  try { user = await api('/me'); } catch { return; }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#who').textContent = user.name; $('#role').textContent = ROLE_NAME[user.role]; $('#avatar').textContent = user.name.trim()[0].toUpperCase();
  $('#bell').innerHTML = ic('bell'); $('#logoutBtn').innerHTML = ic('logout');
  go(NAV[user.role][0][0]); pollNotifs(); setInterval(pollNotifs, 20000);
  setInterval(() => { if (!$('#modalRoot').innerHTML && !['admit', 'staff', 'setup'].includes(tab) && !(document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) render(); }, 20000);
}
function renderNav() {
  $('#nav').innerHTML = NAV[user.role].map(([k, l, i]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}" onclick="go('${k}')">${ic(i)}<span>${l}</span>${k === 'tickets' && window.__openTickets ? `<span class="count">${window.__openTickets}</span>` : ''}</button>`).join('');
}
async function go(t, preset) { tab = t; window.__preset = preset; renderNav(); await render(); }
let renderSeq = 0;
async function render() {
  const t = tab, mine = ++renderSeq, def = NAV[user.role].find(x => x[0] === t);
  $('#title').textContent = def ? def[1] : ''; $('#subtitle').textContent = SUBTITLE[t] || '';
  try { const html = await VIEWS[t](); if (mine !== renderSeq) return; $('#view').innerHTML = html; if (AFTER[t]) AFTER[t](); }   // ignore answers that arrive late
  catch (e) { if (mine === renderSeq) $('#view').innerHTML = `<div class="card"><b>Could not load.</b><div class="muted">${esc(e.message)}</div></div>`; }
}
const VIEWS = {}, AFTER = {};

/* ---------- notifications ---------- */
let notifs = [];
async function pollNotifs() {
  try {
    notifs = await api('/notifications');
    const seen = +localStorage.getItem('kims_seen_' + user.id) || 0, n = notifs.filter(x => new Date(x.at) > seen).length;
    $('#bell').innerHTML = ic('bell') + (n ? `<span class="dot">${n}</span>` : '');
    if (user.role === 'SUPERVISOR' || user.role === 'DIRECTOR') { const t = await api('/tickets?status=OPEN'); window.__openTickets = t.length; renderNav(); }
  } catch (_) {}
}
function toggleNotifs() {
  const box = $('#notifs');
  if (!box.classList.contains('hidden')) return box.classList.add('hidden');
  const seen = +localStorage.getItem('kims_seen_' + user.id) || 0;
  box.innerHTML = notifs.length ? notifs.map(n => `<div class="n ${new Date(n.at) > seen ? 'new' : ''}"><b>${esc(n.title)}</b>${esc(n.body)}<br><small>${ago(n.at)}</small></div>`).join('') : '<div class="n muted">No notifications yet</div>';
  box.classList.remove('hidden'); localStorage.setItem('kims_seen_' + user.id, Date.now()); $('#bell').innerHTML = ic('bell');
}
document.addEventListener('click', e => { if (!e.target.closest('#notifs') && !e.target.closest('#bell')) $('#notifs') && $('#notifs').classList.add('hidden'); });

/* ---------- modal helpers ---------- */
function modal(html, wide) { $('#modalRoot').innerHTML = `<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal ${wide ? 'wide' : ''}"><button class="x" onclick="closeModal()">✕</button>${html}</div></div>`; }
function closeModal() { $('#modalRoot').innerHTML = ''; }
async function act(fn, msg, after) { try { const r = await fn(); if (msg) toast(msg); closeModal(); await render(); if (after) after(r); } catch (e) { toast(e.message); } }

/* ---------- shared pieces ---------- */
const segBar = o => ['OCCUPIED', 'NEEDS_CLEANING', 'CLEANING', 'MAINTENANCE', 'AVAILABLE'].map(k => o[k] ? `<span style="width:${100 * o[k] / o.total}%;background:${STATUS[k].color}" title="${STATUS[k].label}: ${o[k]}"></span>` : '').join('');
const legend = `<div class="legend">${Object.values(STATUS).map(s => `<span><b style="background:${s.color}"></b>${s.label}</span>`).join('')}</div>`;
const tile = (n, l, c, s) => `<div class="tile" style="--c:${c || 'var(--teal)'}"><div class="n">${n}</div><div class="l">${l}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const meter = (v, max) => `<div class="meter ${v >= max ? 'full' : v >= max - 2 ? 'warn' : ''}"><span style="width:${Math.min(100, 100 * v / max)}%"></span></div>`;
function findBed(id) { for (const f of floors) for (const w of f.wards) for (const r of w.rooms) for (const b of r.beds) if (b.id === id) return { f, w, r, b }; }
const isBoss = () => ['SUPERVISOR', 'DIRECTOR'].includes(user.role);

/* ---------- patient file (timeline + actions) ---------- */
async function openPatient(admId) {
  try {
    const p = await api('/admissions/' + admId), active = p.status === 'ADMITTED';
    const canAct = active && ['NURSE', 'SUPERVISOR', 'DIRECTOR'].includes(user.role);
    let nurses = []; if (active && isBoss()) nurses = await api('/nurses');
    modal(`
      <h2>${esc(p.name)} <span class="tag">${esc(p.uhid)}</span></h2>
      <div class="sub">${p.age || ''}${p.age ? ' yrs · ' : ''}${esc(p.gender || '')} · ${p.location ? 'Room ' + esc(p.location.room) + '-' + esc(p.location.bed) : ''} ${active ? '' : '· <b>Discharged ' + fmtDT(p.dischargedAt) + '</b>'}</div>
      <div class="kv"><span class="k">Doctor</span><span>${esc(p.doctor)}</span><span class="k">Diagnosis</span><span>${esc(p.diagnosis || '—')}</span>
        <span class="k">Diet</span><span>${dietTag(p.dietType)} ${esc(p.dietNotes || '')}</span><span class="k">Patient phone</span><span>${esc(p.phone || '—')}</span>
        <span class="k">Address</span><span>${esc(p.address || '—')}</span>
        <span class="k">Came with</span><span>${p.attendant && p.attendant.name ? esc(p.attendant.name) + ' (' + esc(p.attendant.relation || 'attendant') + ') · ' + esc(p.attendant.phone || '') : '—'}</span>
        <span class="k">Admitted</span><span>${fmtDT(p.admittedAt)}</span><span class="k">Nurse</span><span>${p.nurse ? esc(p.nurse.name) : '<span class="tag red">Not assigned</span>'}</span>
        ${p.planned ? `<span class="k">Discharge plan</span><span><span class="tag green">${p.planned.date === new Date().toLocaleDateString('en-CA') ? 'Today' : p.planned.date} · ${SLOTS[p.planned.slot][0]} ${esc(p.planned.time || '')}</span></span>` : ''}</div>
      ${canAct ? `<div class="actions">
        ${p.planned ? `<button class="btn ghost sm" onclick="cancelPlan('${admId}')">Cancel plan</button>` : `<button class="btn amber sm" onclick="planModal('${admId}')">${ic('calendar')} Plan discharge</button>`}
        <button class="btn red sm" onclick="dischargeModal('${admId}','${esc(p.name).replace(/'/g, '')}')">Discharge now</button>
        <button class="btn ghost sm" onclick="noteModal('${admId}')">Add note</button>
        <button class="btn ghost sm" onclick="dietModal('${admId}','${p.dietType}','${esc(p.dietNotes || '').replace(/'/g, '')}')">Change diet</button>
        <button class="btn ghost sm" onclick="transferModal('${admId}')">Move to another bed</button></div>` : ''}
      ${active && user.role === 'ACCOUNTS' ? `<div class="actions"><button class="btn ghost sm" onclick="transferModal('${admId}')">Move to another bed</button></div>` : ''}
      ${nurses.length ? `<label>Assign nurse</label><select onchange="assignNurse('${admId}',this.value)"><option value="">Choose nurse…</option>${nurses.map(n => `<option value="${n.id}" ${p.nurse && String(p.nurse.id) === String(n.id) ? 'selected' : ''}>${esc(n.name)} (${n.load}/${n.cap})</option>`).join('')}</select>` : ''}
      <h3 style="margin:20px 0 4px">Timeline</h3><div class="tl">${p.history.map(h => `<div><b>${esc(h.text)}</b><br><small>${fmtDT(h.at)} · ${esc(h.by || '')}</small></div>`).join('')}</div>`, true);
  } catch (e) { toast(e.message); }
}
const assignNurse = (id, nid) => nid && act(() => api(`/admissions/${id}/assign-nurse`, { method: 'POST', body: { nurseId: nid } }), 'Nurse assigned');
const cancelPlan = id => act(() => api(`/admissions/${id}/plan-discharge`, { method: 'DELETE' }), 'Plan cancelled');
function planModal(id) {
  window.__slot = 'MORNING';
  modal(`<h2>Plan discharge</h2><div class="sub">Doctor said this patient can go home. Accounts and Supervisor will see it now.</div>
    <label>When?</label><div class="seg" id="pd_day"><button class="on" onclick="pickDay(0)">Today</button><button onclick="pickDay(1)">Tomorrow</button></div>
    <label>Time slot</label><div class="types" id="pd_slots">${Object.entries(SLOTS).map(([k, [n, t]]) => `<button class="type ${k === 'MORNING' ? 'on' : ''}" onclick="pickSlot('${k}')"><div class="tn">${n}</div><div class="ts">${t}</div></button>`).join('')}</div>
    <div class="two"><div><label>Exact time (optional)</label><input id="pd_time" placeholder="e.g. 11:30 AM"></div><div><label>Note (optional)</label><input id="pd_note" placeholder="e.g. waiting for bill"></div></div>
    <div class="actions"><button class="btn" onclick="savePlan('${id}')">Save plan</button></div>`);
  window.__day = 0;
}
function pickSlot(k) { window.__slot = k; document.querySelectorAll('#pd_slots .type').forEach((b, i) => b.classList.toggle('on', Object.keys(SLOTS)[i] === k)); }
function pickDay(n) { window.__day = n; document.querySelectorAll('#pd_day button').forEach((b, i) => b.classList.toggle('on', i === n)); }
function savePlan(id) {
  const d = new Date(Date.now() + window.__day * 864e5).toLocaleDateString('en-CA');
  act(() => api(`/admissions/${id}/plan-discharge`, { method: 'POST', body: { slot: window.__slot, time: $('#pd_time').value, note: $('#pd_note').value, date: d } }), 'Discharge plan saved');
}
function dischargeModal(id, name) {
  modal(`<h2>Discharge ${esc(name)}?</h2><div class="sub">The exact time will be saved and the bed goes to <b>Needs cleaning</b>.</div>
    <div class="actions"><button class="btn red" onclick="doDischarge('${id}')">Yes, discharge now</button><button class="btn ghost" onclick="closeModal()">Cancel</button></div>`);
}
const doDischarge = id => act(() => api(`/admissions/${id}/discharge`, { method: 'POST' }), null, r => toast(`Discharged at ${fmtT(r.dischargedAt)} · stay ${r.stayDays} day${r.stayDays > 1 ? 's' : ''}${r.estimatedBill != null ? ' · est. bill ' + inr(r.estimatedBill) : ''}`));
const noteModal = id => modal(`<h2>Add note</h2><label>Note</label><textarea id="nt" rows="3" placeholder="e.g. Doctor changed medicine, patient comfortable"></textarea><div class="actions"><button class="btn" onclick="act(()=>api('/admissions/${id}/note',{method:'POST',body:{text:$('#nt').value}}),'Note saved')">Save</button></div>`);
const dietModal = (id, d, n) => modal(`<h2>Change diet</h2><label>Diet</label><select id="dt">${DIETS.map(x => `<option ${x === d ? 'selected' : ''} value="${x}">${dietName(x)}</option>`).join('')}</select><label>Notes</label><input id="dn" value="${n}"><div class="actions"><button class="btn" onclick="act(()=>api('/admissions/${id}',{method:'PATCH',body:{dietType:$('#dt').value,dietNotes:$('#dn').value}}),'Diet updated')">Save</button></div>`);
async function transferModal(id) {
  const opts = [], tree = await api('/floors');
  tree.forEach(f => f.wards.forEach(w => w.rooms.forEach(r => r.beds.forEach(b => { if (b.status === 'AVAILABLE') opts.push(`<option value="${b.id}">${esc(f.name)} · Room ${esc(r.roomNo)}-${esc(b.bedNo)} (${TYPE[r.type]})</option>`); }))));
  modal(`<h2>Move to another bed</h2><div class="sub">Old bed will be marked "Needs cleaning".</div><label>Free beds</label><select id="tb"><option value="">Select…</option>${opts.join('')}</select>
    <div class="actions"><button class="btn" onclick="$('#tb').value?act(()=>api('/admissions/${id}/transfer',{method:'POST',body:{bedId:$('#tb').value}}),'Patient moved'):toast('Select a bed')">Move patient</button></div>`);
}
