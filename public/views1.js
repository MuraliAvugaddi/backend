/* =====================  Overview · Bed map · Admit patient · Discharges today  ===================== */

/* ---------- OVERVIEW ---------- */
VIEWS.overview = async () => {
  const [o, d] = await Promise.all([api('/overview'), api('/discharges/today')]);
  const t = o.total, notReady = t.NEEDS_CLEANING + t.CLEANING + t.MAINTENANCE, max = Math.max(1, ...o.week.map(w => Math.max(w.admitted, w.discharged)));
  const catColor = { HOUSEKEEPING: 'var(--dirty)', MAINTENANCE: 'var(--maint)', MEAL: 'var(--red)', OTHER: 'var(--teal)' };
  return `
  <div class="grid tiles">
    ${tile(t.total, 'Total beds')}
    ${tile(t.OCCUPIED, 'Occupied', 'var(--occ)', o.occupancyPct + '% occupancy')}
    ${tile(t.AVAILABLE, 'Free now', 'var(--free)', o.plannedToday ? `+${o.plannedToday} after today's discharges` : '')}
    ${tile(notReady, 'Not ready', 'var(--dirty)', 'cleaning or repair')}
    ${tile(o.admittedToday + ' / ' + o.dischargedToday, 'Admitted / Discharged today')}
    ${tile(o.plannedToday, 'Going home today', 'var(--teal)', 'planned in doctor rounds')}
    ${tile(o.openTickets, 'Open issues', 'var(--red)', 'from room rounds')}
    ${tile(o.satisfaction ? o.satisfaction + ' ★' : '—', 'Patient rating', '#f2b01e', o.ratingCount + ' ratings this week')}
    ${o.avgStayDays != null ? tile(o.avgStayDays + ' d', 'Average stay', 'var(--teal)', 'last 30 days') : ''}
    ${o.revenueToday != null ? tile(inr(o.revenueToday), 'Bed revenue today', 'var(--free)', 'estimate from room rates') : ''}
  </div>
  <div class="grid cols2" style="margin-top:16px">
    <div class="card"><h3>Beds by floor</h3>${legend}
      ${o.byFloor.map(f => `<div class="row"><span class="nm">${esc(f.name)}</span><div class="bar">${segBar(f)}</div><span class="cnt">${f.OCCUPIED}/${f.total} used</span></div>`).join('')}</div>
    <div class="card"><h3>Free beds by room type</h3>
      ${Object.entries(o.byType).map(([k, v]) => `<div class="row"><span class="nm" style="width:110px">${TYPE[k]}</span><div class="bar"><span style="width:${v.total ? 100 * v.free / v.total : 0}%;background:var(--free)"></span></div>
        <span class="cnt" style="min-width:140px">${v.free} free of ${v.total}${d.willFree[k] ? ` <b style="color:var(--free)">+${d.willFree[k]}</b>` : ''}</span></div>`).join('')}
      <div class="muted" style="font-size:12px;margin-top:6px"><b style="color:var(--free)">+n</b> = beds that will be free after today's planned discharges</div></div>
    <div class="card"><h3>Going home today <small>${d.planned.length} patients</small></h3>
      ${d.planned.length ? `<table><tbody>${d.planned.slice(0, 6).map(p => `<tr class="click" onclick="openPatient('${p.admissionId}')"><td><b>${esc(p.name)}</b><br><small class="muted">${esc(p.doctor)}</small></td><td>Room ${esc(p.location.room)}-${esc(p.location.bed)}</td><td><span class="tag green">${SLOTS[p.planned.slot][0]}</span></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No discharge planned yet. Nurses mark this after the doctor\'s morning round.</div>'}</div>
    <div class="card"><h3>Nurse workload <small>max ${o.nurses[0] ? o.nurses[0].cap : 9} each</small></h3>
      ${o.nurses.length ? o.nurses.map(n => `<div class="row"><span class="nm" style="width:100px">${esc(n.name)}</span><div style="flex:1">${meter(n.load, n.cap)}</div><span class="cnt">${n.load} / ${n.cap}</span></div>`).join('') : '<div class="empty">No nurse accounts yet.</div>'}</div>
    <div class="card"><h3>Last 7 days</h3>
      <div class="week">${o.week.map(w => `<div class="d"><div class="st"><i style="height:${90 * w.admitted / max}px;background:var(--teal)" title="Admitted ${w.admitted}"></i><i style="height:${90 * w.discharged / max}px;background:var(--red)" title="Discharged ${w.discharged}"></i></div>${w.date.slice(8)}</div>`).join('')}</div>
      <div class="legend" style="margin:10px 0 0"><span><b style="background:var(--teal)"></b>Admitted</span><span><b style="background:var(--red)"></b>Discharged</span></div></div>
    <div class="card"><h3>Open issues by type</h3>
      ${Object.entries(o.ticketsByCategory).map(([k, v]) => `<div class="row"><span class="nm" style="width:130px">${k[0] + k.slice(1).toLowerCase()}</span><div class="bar"><span style="width:${o.openTickets ? 100 * v / o.openTickets : 0}%;background:${catColor[k]}"></span></div><span class="cnt">${v}</span></div>`).join('')}</div>
  </div>`;
};

/* ---------- BED MAP ---------- */
function bedCard(b) {
  const s = STATUS[b.status], p = b.patient;
  return `<button class="bed" style="--c:${s.color}" onclick="openBed('${b.id}')"><div class="t"><span>Bed ${esc(b.bedNo)}</span><span>${s.label}</span></div>
    ${p ? `<div class="p">${esc(p.name)} ${dietTag(p.dietType)}</div><div class="s">${p.age ? p.age + 'y · ' : ''}${esc(p.doctor)}${p.nurse ? ' · ' + esc(p.nurse.name) : ''}</div>
      ${p.planned ? `<div class="s" style="color:var(--free);font-weight:700">Going home: ${SLOTS[p.planned.slot][0]}</div>` : ''}` : ''}
    ${b.note ? `<div class="note">💬 ${esc(b.note)}</div>` : ''}</button>`;
}
const bedMatches = (b, r) => {
  if (statusFilter !== 'all' && b.status !== statusFilter) return false;
  if (!search) return true; const q = search.toLowerCase();
  return (b.patient && (b.patient.name.toLowerCase().includes(q) || (b.patient.uhid || '').toLowerCase().includes(q))) || r.roomNo.toLowerCase().includes(q) || (b.note || '').toLowerCase().includes(q);
};
VIEWS.beds = async () => { floors = await api('/floors'); return bedMapHtml(); };
function bedMapHtml() {
  const list = floorTab === 'all' ? floors : floors.filter(f => String(f.id) === String(floorTab));
  const cnt = { all: 0 }; Object.keys(STATUS).forEach(k => cnt[k] = 0);
  floors.forEach(f => f.wards.forEach(w => w.rooms.forEach(r => r.beds.forEach(b => { cnt.all++; cnt[b.status]++; }))));
  const body = list.map(f => f.wards.map(w => {
    const rooms = w.rooms.map(r => ({ r, beds: r.beds.filter(b => bedMatches(b, r)) })).filter(x => x.beds.length);
    const free = w.rooms.reduce((n, r) => n + r.beds.filter(b => b.status === 'AVAILABLE').length, 0), all = w.rooms.reduce((n, r) => n + r.beds.length, 0);
    return `<div class="ward"><h2>${esc(f.name)} · ${esc(w.name)} <small>${free} free of ${all} beds</small></h2>${rooms.length ? `<div class="rooms">${rooms.map(({ r, beds }) => `
      <div class="room ${r.type === 'WARD' ? 'wide' : ''}"><div class="rh"><span class="rn">Room ${esc(r.roomNo)} ${r.openTickets ? `<span class="tk">⚠ ${r.openTickets} issue${r.openTickets > 1 ? 's' : ''}</span>` : ''}</span><span class="rt">${TYPE[r.type]}${r.type === 'WARD' ? ' · ' + r.capacity + ' beds' : ''}</span></div>
      ${r.type === 'WARD' ? `<div class="bedgrid">${beds.map(bedCard).join('')}</div>` : beds.map(bedCard).join('')}</div>`).join('')}</div>` : '<div class="empty">No beds match.</div>'}</div>`;
  }).join('')).join('');
  return `<div class="toolbar"><div class="chips"><button class="chip ${floorTab === 'all' ? 'on' : ''}" onclick="floorTab='all';redrawBeds()">All floors</button>
    ${floors.map(f => `<button class="chip ${String(floorTab) === String(f.id) ? 'on' : ''}" onclick="floorTab='${f.id}';redrawBeds()">${esc(f.name)}</button>`).join('')}</div>
    <input placeholder="Search patient, UHID, room, comment…" value="${esc(search)}" oninput="search=this.value;redrawBeds(true)"></div>
    <div class="chips" style="margin-bottom:6px"><button class="chip ${statusFilter === 'all' ? 'on' : ''}" onclick="statusFilter='all';redrawBeds()">All (${cnt.all})</button>
    ${Object.entries(STATUS).map(([k, s]) => `<button class="chip ${statusFilter === k ? 'on' : ''}" onclick="statusFilter='${k}';redrawBeds()"><span class="dot" style="background:${s.color}"></span>${s.label} (${cnt[k]})</button>`).join('')}</div>${body}`;
}
function redrawBeds(keepFocus) {
  const pos = keepFocus ? document.activeElement.selectionStart : 0; $('#view').innerHTML = bedMapHtml();
  if (keepFocus) { const i = $('#view input'); i.focus(); i.setSelectionRange(pos, pos); }
}
function openBed(id) {
  const { f, w, r, b } = findBed(id), s = STATUS[b.status], p = b.patient, front = ['ACCOUNTS', 'SUPERVISOR', 'DIRECTOR'].includes(user.role);
  let body = '';
  if (b.status === 'AVAILABLE') body = `<div class="actions">${front ? `<button class="btn" onclick="closeModal();go('admit','${b.id}')">${ic('userplus')} Admit patient here</button>` : ''}
    ${isBoss() ? `<button class="btn ghost" onclick="setBed('${b.id}','NEEDS_CLEANING')">Mark needs cleaning</button><button class="btn grey" onclick="setBed('${b.id}','MAINTENANCE')">Send to maintenance</button>` : ''}</div>`;
  else if (b.status === 'OCCUPIED') body = `<div class="kv"><span class="k">Patient</span><span><b>${esc(p.name)}</b> · ${p.age || ''}y ${esc(p.gender || '')}</span><span class="k">UHID</span><span>${esc(p.uhid)}</span><span class="k">Doctor</span><span>${esc(p.doctor)}</span><span class="k">Nurse</span><span>${p.nurse ? esc(p.nurse.name) : '—'}</span><span class="k">Diet</span><span>${dietTag(p.dietType)}</span></div>
    <div class="actions"><button class="btn" onclick="closeModal();openPatient('${p.admissionId}')">Open patient file</button></div>`;
  else if (isBoss()) body = `<div class="actions">
    ${b.status === 'NEEDS_CLEANING' ? `<button class="btn sky" onclick="setBed('${b.id}','CLEANING')">Start cleaning</button>` : ''}
    ${b.status === 'CLEANING' ? `<button class="btn green" onclick="setBed('${b.id}','AVAILABLE')">${ic('check')} Mark clean — bed is free</button><button class="btn amber" onclick="setBed('${b.id}','NEEDS_CLEANING')">Not clean yet</button>` : ''}
    ${b.status === 'MAINTENANCE' ? `<button class="btn amber" onclick="setBed('${b.id}','NEEDS_CLEANING')">Repair done → needs cleaning</button>` : ''}</div>`;
  modal(`<h2>Room ${esc(r.roomNo)} · Bed ${esc(b.bedNo)}</h2><div class="sub">${esc(f.name)} · ${esc(w.name)} · ${TYPE[r.type]} · <b style="color:${s.color}">${s.label}</b></div>${body}
    ${isBoss() ? `<label style="margin-top:18px">Housekeeping comment</label><div style="display:flex;gap:8px"><input id="c_note" value="${esc(b.note)}" placeholder="e.g. washroom not clean, AC not working"><button class="btn ghost sm" onclick="act(()=>api('/beds/${b.id}/comment',{method:'POST',body:{note:$('#c_note').value}}),'Comment saved',()=>go(tab))">Save</button></div>` : b.note ? `<div class="note" style="margin-top:12px;background:#fff6dd;padding:8px;border-radius:8px">💬 ${esc(b.note)}</div>` : ''}`);
}
const setBed = (id, status) => act(() => api(`/beds/${id}/status`, { method: 'PATCH', body: { status, note: ($('#c_note') || {}).value } }), 'Bed updated', () => go(tab));

/* ---------- ADMIT PATIENT (one screen) ---------- */
let A = {};
VIEWS.admit = async () => {
  const [avail, nurses, doctors] = await Promise.all([api('/availability'), api('/nurses'), api('/doctors')]);
  A = { avail, nurses, doctors, type: null, bedId: null, patientId: null, gender: '' };
  if (window.__preset) { const t = avail.find(t => t.rooms.some(r => r.freeBeds.some(b => String(b.id) === String(window.__preset)))); if (t) { A.type = t.type; A.bedId = window.__preset; } window.__preset = null; }
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return `<div class="admit" id="admitForm">
  <div class="grid">
    <div class="card"><div class="step"><i>1</i><h3 style="margin:0">Patient details</h3></div>
      <div class="lookup"><label>Returning patient? Search by name, phone or UHID</label><input id="f_search" placeholder="Type at least 2 letters…" oninput="lookupPatient(this.value)" autocomplete="off"><div class="res hidden" id="f_res"></div></div>
      <div id="f_locked" class="hidden" style="margin-top:8px"></div>
      <div class="two"><div><label>Patient name *</label><input id="f_name"></div><div><label>Age *</label><input id="f_age" type="number" min="0" max="120"></div></div>
      <label>Gender *</label><div class="seg" id="f_gender"><button type="button" onclick="pickGender('Male')">Male</button><button type="button" onclick="pickGender('Female')">Female</button><button type="button" onclick="pickGender('Other')">Other</button></div>
      <div class="two"><div><label>Patient phone</label><input id="f_phone" type="tel" placeholder="10-digit number"></div><div><label>Admission date &amp; time</label><input id="f_at" type="datetime-local" value="${now}"></div></div>
      <label>Location / address</label><input id="f_addr" placeholder="Area, city">
      <div class="muted" style="font-size:12.5px;margin-top:10px">🔖 The unique patient number (UHID) is created automatically when you save.</div></div>
    <div class="card"><div class="step"><i>2</i><h3 style="margin:0">Doctor &amp; diet</h3></div>
      <div class="two"><div><label>Doctor name *</label><input id="f_doc" list="docs" placeholder="Assigned doctor"><datalist id="docs">${doctors.map(d => `<option value="${esc(d.name)}">${esc(d.speciality || '')}</option>`).join('')}</datalist></div>
        <div><label>Diagnosis / reason</label><input id="f_dx"></div></div>
      <div class="two"><div><label>Meal type</label><select id="f_diet">${DIETS.map(x => `<option value="${x}">${dietName(x)}</option>`).join('')}</select></div><div><label>Diet notes / allergies</label><input id="f_dn" placeholder="e.g. no spicy"></div></div></div>
    <div class="card"><div class="step"><i>3</i><h3 style="margin:0">Who came with the patient</h3></div>
      <div class="three"><div><label>Attendant name</label><input id="f_an"></div><div><label>Attendant phone</label><input id="f_ap" type="tel"></div>
        <div><label>Relation</label><select id="f_ar"><option>Spouse</option><option>Son</option><option>Daughter</option><option>Father</option><option>Mother</option><option>Brother</option><option>Sister</option><option>Friend</option><option>Other</option></select></div></div></div>
  </div>
  <div class="card sticky"><div class="step"><i>4</i><h3 style="margin:0">Choose room</h3></div>
    <div class="muted" style="margin-bottom:10px">Which room does the patient want?</div><div class="types" id="types"></div><div class="picker" id="picker"></div><div id="summary"></div></div></div>`;
};
AFTER.admit = () => renderChooser();
function pickGender(g) { A.gender = g; document.querySelectorAll('#f_gender button').forEach(b => b.classList.toggle('on', b.textContent === g)); }
let lk; function lookupPatient(q) {
  clearTimeout(lk); const box = $('#f_res'); if (q.length < 2) return box.classList.add('hidden');
  lk = setTimeout(async () => {
    const list = await api('/patients?q=' + encodeURIComponent(q)); A.found = list;
    box.innerHTML = list.length ? list.map((p, i) => `<div onclick="usePatient(${i})"><b>${esc(p.name)}</b> <span class="tag">${esc(p.uhid)}</span> ${p.admitted ? '<span class="tag red">Already admitted</span>' : ''}<br><small class="muted">${p.age || ''}y ${esc(p.gender || '')} · ${esc(p.phone || '')}</small></div>`).join('') : '<div class="muted">No match — fill the form to create a new patient</div>';
    box.classList.remove('hidden');
  }, 250);
}
function usePatient(i) {
  const p = A.found[i]; if (p.admitted) return toast('This patient is already admitted');
  A.patientId = p._id; $('#f_res').classList.add('hidden'); $('#f_search').value = '';
  $('#f_name').value = p.name; $('#f_age').value = p.age || ''; $('#f_phone').value = p.phone || ''; $('#f_addr').value = p.address || ''; pickGender(p.gender || '');
  ['f_name', 'f_age', 'f_phone', 'f_addr'].forEach(x => $('#' + x).disabled = true);
  $('#f_locked').innerHTML = `<span class="tag green">Returning patient · ${esc(p.uhid)}</span> <a href="#" onclick="clearPatient();return false">Not this person?</a>`; $('#f_locked').classList.remove('hidden');
}
function clearPatient() { A.patientId = null; ['f_name', 'f_age', 'f_phone', 'f_addr'].forEach(x => { $('#' + x).disabled = false; $('#' + x).value = ''; }); $('#f_locked').classList.add('hidden'); }

function renderChooser() {
  $('#types').innerHTML = A.avail.map(t => `<button class="type ${A.type === t.type ? 'on' : ''} ${t.free ? '' : 'off'}" onclick="pickType('${t.type}')">
    <div class="tn">${TYPE[t.type]}</div><div class="tf">${t.free}<span style="font-size:13px;color:var(--muted);font-weight:600"> free</span></div>
    <div class="ts">${inr(t.rate)} / day${t.type === 'WARD' ? ' · 8–12 patients' : ''}</div>${t.willFreeToday ? `<div class="soon">+${t.willFreeToday} free after today's discharges</div>` : ''}</button>`).join('');
  const T = A.avail.find(t => t.type === A.type);
  $('#picker').innerHTML = !T ? '' : T.rooms.length ? T.rooms.map(r => `<div class="pr"><span class="nm">Room ${esc(r.roomNo)}</span><span class="fl">${esc(r.floor)} · ${esc(r.ward)}${T.type === 'WARD' ? ` · ${r.freeBeds.length} of ${r.capacity} free` : ''}</span>
    <span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">${r.freeBeds.map(b => `<button class="bedchip ${String(A.bedId) === String(b.id) ? 'on' : ''}" onclick="pickBed('${b.id}')">${T.type === 'WARD' ? 'Bed ' : ''}${esc(b.bedNo)}</button>`).join('')}</span></div>`).join('')
    : `<div class="empty">No free ${TYPE[T.type]} bed right now.${T.willFreeToday ? ` ${T.willFreeToday} will be free after today's discharges — see "Discharges Today".` : ''}</div>`;
  let sum = '';
  if (A.bedId && T) {
    const room = T.rooms.find(r => r.freeBeds.some(b => String(b.id) === String(A.bedId))), bed = room.freeBeds.find(b => String(b.id) === String(A.bedId));
    const auto = A.nurses.filter(n => n.load < n.cap).sort((a, b) => a.load - b.load)[0];
    sum = `<div class="summary"><small>Selected</small><div class="big">${TYPE[T.type]} · Room ${esc(room.roomNo)} · Bed ${esc(bed.bedNo)}</div><small>${esc(room.floor)} · ${esc(room.ward)} · ${inr(T.rate)} per day</small></div>
      <label>Nurse</label><select id="f_nurse"><option value="">Auto — ${auto ? esc(auto.name) + ' (' + auto.load + '/' + auto.cap + ' patients)' : 'all nurses are full'}</option>
      ${A.nurses.map(n => `<option value="${n.id}" ${n.load >= n.cap ? 'disabled' : ''}>${esc(n.name)} — ${n.load}/${n.cap} patients${n.load >= n.cap ? ' (full)' : ''}</option>`).join('')}</select>
      <button class="btn lg block" style="margin-top:14px" onclick="submitAdmit()">${ic('check')} Create account &amp; admit</button>`;
  } else sum = `<div class="muted" style="margin-top:14px">${A.type ? 'Now tap a bed number above.' : 'Select a room type to see free rooms.'}</div>`;
  $('#summary').innerHTML = sum;
}
function pickType(t) { const T = A.avail.find(x => x.type === t); if (!T.free) return toast(`No free ${TYPE[t]} bed right now`); A.type = t; A.bedId = null; renderChooser(); }
function pickBed(id) { A.bedId = id; renderChooser(); }
async function submitAdmit() {
  const v = id => $('#' + id).value.trim();
  const body = {
    patientId: A.patientId, patient: { name: v('f_name'), age: v('f_age'), gender: A.gender, phone: v('f_phone'), address: v('f_addr') },
    doctorName: v('f_doc'), diagnosis: v('f_dx'), dietType: v('f_diet'), dietNotes: v('f_dn'), bedId: A.bedId, nurseId: $('#f_nurse').value || undefined,
    attendant: { name: v('f_an'), phone: v('f_ap'), relation: v('f_ar') }, admittedAt: v('f_at') ? new Date(v('f_at')).toISOString() : undefined
  };
  try {
    const r = await api('/admissions', { method: 'POST', body });
    $('#view').innerHTML = `<div class="slip"><img src="logo.png" style="width:230px;border-radius:8px"><div class="muted" style="margin-top:6px">Patient admission slip</div>
      <div class="uhid">${esc(r.uhid)}</div><div style="font-size:21px;font-weight:800">${esc(r.patient)}</div>
      <div class="kv"><span class="k">Room</span><span><b>${TYPE[r.location.type]} · Room ${esc(r.location.room)} · Bed ${esc(r.location.bed)}</b><br>${esc(r.location.floor)} · ${esc(r.location.ward)}</span>
        <span class="k">Doctor</span><span>${esc(r.doctor)}</span><span class="k">Nurse</span><span>${r.nurse ? esc(r.nurse.name) + ' (' + r.nurse.load + '/' + r.nurse.cap + ' patients)' : '<span class="tag red">None — assign in Nurses</span>'}</span>
        <span class="k">Admitted</span><span>${fmtDT(r.admittedAt)}</span><span class="k">Room rate</span><span>${inr(r.rate)} per day</span></div>
      <div class="actions" style="justify-content:center"><button class="btn" onclick="window.print()">${ic('printer')} Print slip</button><button class="btn ghost" onclick="go('admit')">Admit another patient</button></div></div>`;
    toast('Patient admitted · ' + r.uhid);
  } catch (e) { toast(e.message); }
}

/* ---------- DISCHARGES TODAY ---------- */
VIEWS.discharges = async () => {
  const d = await api('/discharges/today'), nurse = user.role === 'NURSE';
  const dc = p => `<div class="dc ${p.overdue ? 'over' : ''}" onclick="openPatient('${p.admissionId}')" style="cursor:pointer"><b>${esc(p.name)}</b><small>Room ${esc(p.location.room)}-${esc(p.location.bed)} · ${esc(p.location.floor)} · ${TYPE[p.location.type]}</small><br><small>${esc(p.doctor)}${p.nurse ? ' · Nurse ' + esc(p.nurse.name) : ''}${p.planned.time ? ' · ' + esc(p.planned.time) : ''}${p.overdue ? ' · <b style="color:var(--red)">still here from ' + p.planned.date + '</b>' : ''}</small></div>`;
  return `${nurse ? '' : `<div class="forecast">${Object.keys(TYPE).map(k => `<div class="fc"><div class="tn">${TYPE[k]}</div><div class="v">${d.freeNow[k]} free ${d.willFree[k] ? `<small>+${d.willFree[k]} today</small>` : ''}</div></div>`).join('')}</div>`}
  <div class="card" style="margin-bottom:16px;background:var(--teal-soft);border-color:var(--teal-line)"><b>${d.planned.length} patient${d.planned.length === 1 ? '' : 's'} going home today.</b> <span class="muted">${nurse ? 'Mark them after the doctor\'s round. Tap a patient to plan or discharge.' : 'These rooms will be free — you can promise them to new patients for the evening or night.'}</span></div>
  <div class="slots">${Object.entries(SLOTS).map(([k, [n, t]]) => { const l = d.planned.filter(p => p.planned.slot === k); return `<div class="slot"><h4>${n} <span>${t} · ${l.length}</span></h4>${l.map(dc).join('') || '<div class="empty" style="font-size:13px">Nobody</div>'}</div>`; }).join('')}</div>
  <div class="card" style="margin-top:16px"><h3>Already discharged today <small>${d.done.length}</small></h3>
    ${d.done.length ? `<table><tbody>${d.done.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.uhid)}</td><td>${TYPE[x.roomType] || ''}</td><td>${fmtT(x.dischargedAt)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No one yet.</div>'}</div>`;
};
