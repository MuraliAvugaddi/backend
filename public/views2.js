/* =====================  Patients · Nurses · Issues · Meals · Staff · Setup · Nurse & Care views  ===================== */

/* ---------- PATIENTS ---------- */
let pTab = 'active', pq = '', plist = [];
VIEWS.patients = async () => { plist = await api(pTab === 'active' ? '/admissions' : '/admissions?status=DISCHARGED&days=14'); return patientsHtml(); };
function patientsHtml() {
  const q = pq.toLowerCase(), list = plist.filter(p => !q || [p.name, p.uhid, p.phone, p.doctor, p.location && p.location.room, p.nurse && p.nurse.name].join(' ').toLowerCase().includes(q));
  return `<div class="toolbar"><div class="chips"><button class="chip ${pTab === 'active' ? 'on' : ''}" onclick="pTab='active';go('patients')">Admitted now</button><button class="chip ${pTab !== 'active' ? 'on' : ''}" onclick="pTab='done';go('patients')">Discharged (14 days)</button></div>
    <input placeholder="Search name, UHID, phone, doctor, room…" value="${esc(pq)}" oninput="pq=this.value;redrawPatients()"></div>
  <div class="card" id="ptable">${tableHtml(list)}</div>`;
}
const tableHtml = list => list.length ? `<table><thead><tr><th>Patient</th><th>${pTab === 'active' ? 'Room' : 'Discharged'}</th><th>Doctor</th><th>Nurse</th><th>Diet</th><th>Came with</th><th></th></tr></thead><tbody>
  ${list.map(p => `<tr class="click" onclick="openPatient('${p.admissionId}')"><td><b>${esc(p.name)}</b><br><small class="muted">${esc(p.uhid)} · ${p.age || ''}y ${esc((p.gender || '')[0] || '')} · ${esc(p.phone || '')}</small></td>
  <td>${p.location ? `Room ${esc(p.location.room)}-${esc(p.location.bed)}<br><small class="muted">${esc(p.location.floor)}</small>` : fmtDT(p.dischargedAt)}</td><td>${esc(p.doctor)}</td><td>${p.nurse ? esc(p.nurse.name) : '<span class="tag red">None</span>'}</td><td>${dietTag(p.dietType)}</td>
  <td>${p.attendant && p.attendant.name ? esc(p.attendant.name) + '<br><small class="muted">' + esc(p.attendant.phone || '') + '</small>' : '—'}</td><td>${p.planned ? '<span class="tag green">Going home</span>' : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No patients found.</div>';
function redrawPatients() {
  const q = pq.toLowerCase();
  $('#ptable').innerHTML = tableHtml(plist.filter(p => !q || [p.name, p.uhid, p.phone, p.doctor, p.location && p.location.room, p.nurse && p.nurse.name].join(' ').toLowerCase().includes(q)));
}

/* ---------- NURSES (supervisor) ---------- */
VIEWS.nurses = async () => {
  const [nurses, list] = await Promise.all([api('/nurses'), api('/admissions')]);
  const sel = (p) => `<select style="width:auto;padding:5px 8px;font-size:12.5px" onchange="this.value&&assignNurse('${p.admissionId}',this.value)"><option value="">Move to…</option>${nurses.filter(n => !p.nurse || String(n.id) !== String(p.nurse.id)).map(n => `<option value="${n.id}" ${n.load >= n.cap ? 'disabled' : ''}>${esc(n.name)} (${n.load}/${n.cap})</option>`).join('')}</select>`;
  const card = (title, load, cap, pts) => `<div class="card"><h3>${esc(title)} <small>${load}${cap ? ' / ' + cap : ''} patients</small></h3>${cap ? meter(load, cap) : ''}
    <table style="margin-top:8px"><tbody>${pts.map(p => `<tr><td><a href="#" onclick="openPatient('${p.admissionId}');return false"><b>${esc(p.name)}</b></a><br><small class="muted">Room ${esc(p.location.room)}-${esc(p.location.bed)} · ${esc(p.doctor)}</small></td><td style="text-align:right">${isBoss() ? sel(p) : ''}</td></tr>`).join('') || '<tr><td class="empty">No patients</td></tr>'}</tbody></table></div>`;
  const un = list.filter(p => !p.nurse);
  return `<div class="grid cols3">${un.length ? card('Not assigned yet', un.length, 0, un) : ''}${nurses.map(n => card(n.name, n.load, n.cap, list.filter(p => p.nurse && String(p.nurse.id) === String(n.id)))).join('')}</div>`;
};

/* ---------- ISSUES (tickets) ---------- */
const CAT = { HOUSEKEEPING: ['Cleaning', 'var(--dirty)'], MAINTENANCE: ['Repair', 'var(--maint)'], MEAL: ['Meal', 'var(--red)'], OTHER: ['Other', 'var(--teal)'] };
VIEWS.tickets = async () => {
  const t = await api('/tickets?recent=1'), cols = [['OPEN', 'Open'], ['IN_PROGRESS', 'In progress'], ['RESOLVED', 'Resolved today']];
  const card = x => { const mins = Math.round((Date.now() - new Date(x.createdAt)) / 60000), late = x.status !== 'RESOLVED' && mins > 30;
    return `<div class="tc" style="--cc:${CAT[x.category][1]}"><b>${esc(x.title)}</b><small>${CAT[x.category][0]} · by ${esc(x.raisedBy)} · <span class="${late ? 'late' : ''}">${ago(x.createdAt)}</span></small>
    ${x.status === 'RESOLVED' ? `<br><small>✔ ${esc(x.resolvedBy || '')} ${fmtT(x.resolvedAt)}</small>` : `<div class="a">${x.status === 'OPEN' ? `<button class="btn sm sky" onclick="setTicket('${x._id}','IN_PROGRESS')">Start work</button>` : ''}<button class="btn sm green" onclick="setTicket('${x._id}','RESOLVED')">Resolved ✓</button></div>`}</div>`; };
  return `<div class="kan">${cols.map(([k, n]) => { const l = t.filter(x => x.status === k); return `<div class="col"><h4>${n} <span class="muted">${l.length}</span></h4>${l.map(card).join('') || '<div class="empty" style="padding:6px">Nothing here</div>'}</div>`; }).join('')}</div>`;
};
const setTicket = (id, status) => act(() => api('/tickets/' + id, { method: 'PATCH', body: { status } }), 'Updated', pollNotifs);

/* ---------- MEALS ---------- */
VIEWS.meals = async () => {
  const [m, files] = await Promise.all([api('/meals/preview'), api('/meals/files')]);
  return `<div class="grid tiles">${tile(m.total, 'Plates per meal', 'var(--teal)')}${Object.entries(m.byDiet).map(([k, v]) => tile(v, dietName(k), 'var(--teal)')).join('')}${tile(m.nil, 'No food (NPO)', 'var(--red)')}</div>
  <div class="grid cols2" style="margin-top:16px">
  <div class="card"><h3>${ic('download')} Download meal sheet now</h3><p class="muted" style="margin-top:0">Made from patients admitted right now. One file has: <b>Summary</b> (how much to cook) · <b>Floor-wise</b> · <b>Room-wise</b> · and a plate-wise list for serving.</p>
    <div class="actions" style="margin:0">${['breakfast', 'lunch', 'dinner', 'all'].map(k => `<button class="btn ${k === 'all' ? 'ghost' : ''}" onclick="saveBlob('/meals/export?meal=${k}','KIMS-meals-${k}.xlsx')">${ic('download')} ${k === 'all' ? 'All 3 meals' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
    <h3 style="margin-top:22px">Plates by floor</h3>${Object.entries(m.byFloor).map(([k, v]) => `<div class="row"><span class="nm" style="width:140px">${esc(k)}</span><b>${v}</b></div>`).join('') || '<div class="empty">No patients.</div>'}</div>
  <div class="card"><h3>Automatic sheets <small>made every day</small></h3><div class="muted" style="margin-bottom:10px">Breakfast sheet 5:30 AM · Lunch 10:30 AM · Dinner 4:30 PM. Just open and download.</div>
    <div class="actions" style="margin:0 0 10px"><button class="btn ghost sm" onclick="act(()=>api('/meals/generate',{method:'POST',body:{meal:'all'}}),'Sheet created')">Create a sheet now</button></div>
    ${files.length ? `<table><tbody>${files.slice(0, 12).map(f => `<tr><td><b>${esc(f.meal[0].toUpperCase() + f.meal.slice(1))}</b> <span class="tag ${f.auto ? '' : 'amber'}">${f.auto ? 'auto' : 'manual'}</span><br><small class="muted">${fmtDT(f.at)} · ${f.plates} plates</small></td><td style="text-align:right"><button class="btn sm ghost" onclick="saveBlob('/meals/files/${f._id}','${esc(f.name)}')">${ic('download')}</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No automatic sheet yet. The first one is made at the next meal time.</div>'}</div></div>`;
};

/* ---------- STAFF ACCOUNTS (Health Director) ---------- */
VIEWS.staff = async () => {
  const users = await api('/users');
  const RN = { DIRECTOR: 'Health Director', ACCOUNTS: 'Accounts (admission desk)', SUPERVISOR: 'Supervisor', NURSE: 'Nurse', CARE: 'Patient Care (room rounds)' };
  return `<div class="grid cols2"><div class="card"><h3>${ic('userplus')} Create account</h3>
    <label>Full name</label><input id="u_name"><div class="two"><div><label>Username</label><input id="u_user" autocapitalize="none"></div><div><label>Password (min 6)</label><input id="u_pass" type="text"></div></div>
    <div class="two"><div><label>Role</label><select id="u_role">${Object.entries(RN).map(([k, v]) => `<option value="${k}" ${k === 'NURSE' ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div><label>Phone</label><input id="u_phone" type="tel"></div></div>
    <div class="actions"><button class="btn" onclick="act(()=>api('/users',{method:'POST',body:{name:$('#u_name').value,username:$('#u_user').value,password:$('#u_pass').value,role:$('#u_role').value,phone:$('#u_phone').value}}),'Account created')">Create account</button></div></div>
  <div class="card"><h3>All accounts <small>${users.length}</small></h3><table><tbody>${users.map(u => `<tr><td><b>${esc(u.name)}</b><br><small class="muted">${esc(u.username)} · ${esc(u.phone || '')}</small></td><td><span class="tag">${esc(RN[u.role].split(' (')[0])}</span></td>
    <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" onclick="resetPass('${u._id}','${esc(u.name).replace(/'/g, '')}')">Reset password</button> <button class="btn sm ${u.active ? 'grey' : 'green'}" onclick="act(()=>api('/users/${u._id}',{method:'PATCH',body:{active:${!u.active}}}),'Updated')">${u.active ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}</tbody></table></div></div>`;
};
const resetPass = (id, name) => modal(`<h2>Reset password</h2><div class="sub">${esc(name)}</div><label>New password (min 6)</label><input id="np"><div class="actions"><button class="btn" onclick="act(()=>api('/users/${id}',{method:'PATCH',body:{password:$('#np').value}}),'Password changed')">Save</button></div>`);

/* ---------- SETUP (Health Director) ---------- */
VIEWS.setup = async () => {
  const [s, wards, tree, docs] = await Promise.all([api('/settings'), api('/wards'), api('/floors'), api('/doctors')]);
  return `<div class="grid cols2">
  <div class="card"><h3>Room rates per day (₹)</h3><div class="two">${Object.keys(TYPE).map(k => `<div><label>${TYPE[k]}</label><input id="r_${k}" type="number" value="${s.rates[k]}"></div>`).join('')}</div>
    <label>Max patients per nurse</label><input id="r_cap" type="number" value="${s.nurseCap}">
    <div class="muted" style="font-size:12.5px;margin-top:8px">Sample rates — set your real prices here.</div>
    <div class="actions"><button class="btn" onclick="act(()=>api('/settings',{method:'PUT',body:{nurseCap:$('#r_cap').value,rates:{SINGLE:$('#r_SINGLE').value,DOUBLE:$('#r_DOUBLE').value,TRIPLE:$('#r_TRIPLE').value,WARD:$('#r_WARD').value}}}),'Saved')">Save</button></div></div>
  <div class="card"><h3>Add a room</h3><label>Ward</label><select id="a_ward">${wards.map(w => `<option value="${w.id}">${esc(w.floor)} · ${esc(w.name)}</option>`).join('')}</select>
    <div class="two"><div><label>Room number</label><input id="a_no" placeholder="e.g. 207"></div><div><label>Type</label><select id="a_type" onchange="$('#a_capw').classList.toggle('hidden',this.value!=='WARD')">${Object.entries(TYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
    <div id="a_capw" class="hidden"><label>Beds in general ward (8 to 12)</label><input id="a_cap" type="number" min="8" max="12" value="10"></div>
    <div class="actions"><button class="btn" onclick="act(()=>api('/rooms',{method:'POST',body:{wardId:$('#a_ward').value,roomNo:$('#a_no').value,type:$('#a_type').value,capacity:$('#a_cap').value}}),'Room added')">Add room</button></div></div>
  <div class="card"><h3>Add floor / ward</h3><div class="two"><div><label>New floor name</label><input id="n_floor" placeholder="Floor 4"></div><div><label>Level number</label><input id="n_level" type="number" value="4"></div></div>
    <div class="actions" style="margin-top:8px"><button class="btn ghost sm" onclick="act(()=>api('/floors',{method:'POST',body:{name:$('#n_floor').value,level:$('#n_level').value}}),'Floor added')">Add floor</button></div>
    <div class="two"><div><label>Floor</label><select id="n_wf">${tree.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></div><div><label>New ward name</label><input id="n_ward"></div></div>
    <div class="actions" style="margin-top:8px"><button class="btn ghost sm" onclick="act(()=>api('/wards',{method:'POST',body:{floorId:$('#n_wf').value,name:$('#n_ward').value}}),'Ward added')">Add ward</button></div></div>
  <div class="card"><h3>Doctors <small>${docs.length}</small></h3><div class="chips" style="margin-bottom:12px">${docs.map(d => `<span class="chip">${esc(d.name)}${d.speciality ? ' · ' + esc(d.speciality) : ''}</span>`).join('')}</div>
    <div class="two"><div><label>Doctor name</label><input id="d_name" placeholder="Dr. …"></div><div><label>Speciality</label><input id="d_sp"></div></div>
    <div class="actions"><button class="btn" onclick="act(()=>api('/doctors',{method:'POST',body:{name:$('#d_name').value,speciality:$('#d_sp').value}}),'Doctor added')">Add doctor</button></div></div></div>`;
};
VIEWS.activity = async () => { const a = await api('/audit'); return `<div class="card"><table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${a.map(x => `<tr><td style="white-space:nowrap">${fmtDT(x.at)}</td><td>${esc(x.user || '')}</td><td><b>${esc(x.action)}</b> <span class="muted">${esc(x.detail)}</span></td></tr>`).join('')}</tbody></table></div>`; };

/* ---------- NURSE: my patients ---------- */
VIEWS.mine = async () => {
  const [list, s] = await Promise.all([api('/admissions'), api('/settings')]);
  const planned = list.filter(p => p.planned).length, hr = new Date().getHours(), hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  list.sort((a, b) => a.location.room.localeCompare(b.location.room, undefined, { numeric: true }) || a.location.bed.localeCompare(b.location.bed));
  return `<div class="hero"><div><div style="opacity:.85">${hi}, ${esc(user.name)}</div><div class="big">${list.length} <span style="font-size:18px;opacity:.85">of ${s.nurseCap} patients</span></div></div>
    <div style="min-width:200px">${meter(list.length, s.nurseCap)}</div><div style="margin-left:auto;text-align:right"><div class="big" style="font-size:28px">${planned}</div><div style="opacity:.85">going home today</div></div></div>
  ${list.some(p => !p.planned) ? `<div class="card" style="margin-bottom:16px;background:var(--teal-soft);border-color:var(--teal-line)">🩺 <b>After the doctor's round:</b> open a patient and tap <b>Plan discharge</b> so Accounts and the Supervisor know which rooms will be free.</div>` : ''}
  <div class="grid cols3">${list.map(p => `<div class="pc"><div class="loc"><span class="tag">${esc(p.location.floor)}</span><span class="tag">Room ${esc(p.location.room)}-${esc(p.location.bed)}</span><span class="tag">${TYPE[p.location.type]}</span>${p.planned ? `<span class="tag green">Going home · ${SLOTS[p.planned.slot][0]}</span>` : ''}</div>
    <div class="nm">${esc(p.name)} ${dietTag(p.dietType)}</div><div class="meta">${p.age || ''}y ${esc(p.gender || '')} · ${esc(p.doctor)}<br>${esc(p.diagnosis || '')}</div>
    <div class="meta">Attendant: ${p.attendant && p.attendant.name ? esc(p.attendant.name) + ' · ' + esc(p.attendant.phone || '') : '—'}</div>
    <div class="act"><button class="btn sm ghost" onclick="openPatient('${p.admissionId}')">Open file</button>${p.planned ? '' : `<button class="btn sm amber" onclick="planModal('${p.admissionId}')">Plan discharge</button>`}<button class="btn sm red" onclick="dischargeModal('${p.admissionId}','${esc(p.name).replace(/'/g, '')}')">Discharge</button></div></div>`).join('') || '<div class="card empty">No patients assigned to you right now.</div>'}</div>`;
};

/* ---------- PATIENT CARE: room rounds ---------- */
let roundFloor = 'all', rooms = [], R = {};
VIEWS.rounds = async () => { rooms = await api('/care/rooms'); return roundsHtml(); };
function roundsHtml() {
  const fl = [...new Set(rooms.map(r => r.floor))], list = rooms.filter(r => roundFloor === 'all' || r.floor === roundFloor);
  const due = r => !r.lastRoundAt || Date.now() - new Date(r.lastRoundAt) > 3 * 3600e3;
  return `<div class="toolbar"><div class="chips"><button class="chip ${roundFloor === 'all' ? 'on' : ''}" onclick="roundFloor='all';$('#view').innerHTML=roundsHtml()">All floors</button>${fl.map(f => `<button class="chip ${roundFloor === f ? 'on' : ''}" onclick="roundFloor='${f}';$('#view').innerHTML=roundsHtml()">${esc(f)}</button>`).join('')}</div>
    <span class="muted">${list.filter(due).length} room${list.filter(due).length === 1 ? '' : 's'} not visited in the last 3 hours</span></div>
  <div class="grid cols3">${list.map(r => `<div class="pc" style="${due(r) ? 'border-color:var(--dirty)' : ''}"><div class="loc"><span class="tag">${esc(r.floor)}</span><span class="tag">${TYPE[r.type]}</span>${r.openTickets ? `<span class="tag red">⚠ ${r.openTickets} open</span>` : ''}</div>
    <div class="nm">${esc(r.label)}</div><div class="meta">${r.patients.map(p => esc(p.name)).join(', ')}</div><div class="meta">${r.lastRoundAt ? 'Last visit ' + ago(r.lastRoundAt) : '<b style="color:var(--dirty)">Not visited yet</b>'}</div>
    <div class="act"><button class="btn sm" onclick="roundModal('${r.roomId}')">${ic('clipboard')} Start round</button></div></div>`).join('') || '<div class="card empty">No occupied rooms.</div>'}</div>`;
}
const CHECKS = [['roomClean', 'Room clean?'], ['washroomClean', 'Washroom clean?'], ['fanWorking', 'Fan working?'], ['lightWorking', 'Light working?'], ['acWorking', 'AC working?'], ['waterAvailable', 'Water available?']];
function roundModal(roomId) {
  const r = rooms.find(x => String(x.roomId) === String(roomId)), h = new Date().getHours();
  R = { roomId, meal: h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : 'Dinner', checks: Object.fromEntries(CHECKS.map(c => [c[0], true])), pats: Object.fromEntries(r.patients.map(p => [p.admissionId, { admissionId: p.admissionId, name: p.name, mealServed: true, satisfaction: 0, comment: '' }])), room: r, comment: '' };
  drawRound();
}
function drawRound() {
  const r = R.room;
  modal(`<h2>${esc(r.label)} <span class="tag">${esc(r.floor)}</span></h2><div class="sub">Tick what you see. Any problem becomes an issue for the Supervisor.</div>
    ${CHECKS.map(([k, l]) => `<div class="chk"><b>${l}</b><div class="yn"><button class="ok ${R.checks[k] ? 'on' : ''}" onclick="R.checks.${k}=true;drawRound()">Yes</button><button class="bad ${R.checks[k] ? '' : 'on'}" onclick="R.checks.${k}=false;drawRound()">Problem</button></div></div>`).join('')}
    <label>Meal being checked</label><div class="seg">${['Breakfast', 'Lunch', 'Dinner'].map(m => `<button class="${R.meal === m ? 'on' : ''}" onclick="R.meal='${m}';drawRound()">${m}</button>`).join('')}</div>
    ${Object.values(R.pats).map(p => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;margin-top:12px"><b>${esc(p.name)}</b>
      <div class="chk" style="border:0"><span>Got ${R.meal.toLowerCase()}?</span><div class="yn"><button class="ok ${p.mealServed ? 'on' : ''}" onclick="R.pats['${p.admissionId}'].mealServed=true;drawRound()">Yes</button><button class="bad ${p.mealServed ? '' : 'on'}" onclick="R.pats['${p.admissionId}'].mealServed=false;drawRound()">No</button></div></div>
      <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button class="${p.satisfaction >= n ? 'on' : ''}" onclick="R.pats['${p.admissionId}'].satisfaction=${n};drawRound()">★</button>`).join('')} <span class="muted" style="font-size:12.5px">How is the patient feeling about the care?</span></div>
      <input placeholder="Any problem the patient told you?" value="${esc(p.comment)}" oninput="R.pats['${p.admissionId}'].comment=this.value"></div>`).join('')}
    <label>Other comment about the room</label><input value="${esc(R.comment)}" oninput="R.comment=this.value">
    <div class="actions"><button class="btn lg" onclick="saveRound()">${ic('check')} Save round</button></div>`, true);
}
async function saveRound() {
  try {
    const r = await api('/care/rounds', { method: 'POST', body: { roomId: R.roomId, meal: R.meal, roomChecks: R.checks, patients: Object.values(R.pats), comment: R.comment } });
    closeModal(); toast(r.ticketsCreated ? `Round saved · ${r.ticketsCreated} issue${r.ticketsCreated > 1 ? 's' : ''} sent to Supervisor` : 'Round saved · everything fine'); await render();
  } catch (e) { toast(e.message); }
}
VIEWS.myissues = async () => {
  const t = await api('/tickets'), st = { OPEN: ['Open', 'red'], IN_PROGRESS: ['In progress', 'amber'], RESOLVED: ['Fixed', 'green'] };
  return `<div class="card">${t.length ? `<table><tbody>${t.map(x => `<tr><td><b>${esc(x.title)}</b><br><small class="muted">${CAT[x.category][0]} · ${ago(x.createdAt)}</small></td><td><span class="tag ${st[x.status][1]}">${st[x.status][0]}</span></td></tr>`).join('')}</tbody></table>` : '<div class="empty">You have not reported any issue yet.</div>'}</div>`;
};

const myPassword = () => modal(`<h2>Change my password</h2><label>Current password</label><input id="pw0" type="password"><label>New password (min 6)</label><input id="pw1" type="password"><div class="actions"><button class="btn" onclick="act(()=>api('/me/password',{method:'POST',body:{current:$('#pw0').value,password:$('#pw1').value}}),'Password changed')">Save</button></div>`);
