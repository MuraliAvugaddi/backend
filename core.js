// core.js — shared logic: settings, audit/notify, snapshot of beds, nurse picking, admission
const crypto = require('crypto');
const M = require('./models');
const { User, Floor, Ward, Room, Bed, Patient, Admission, Notification, Audit, Counter, Setting, Ticket } = M;

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// ---------- small helpers ----------
const pad = n => String(n).padStart(2, '0');
const dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
const id = x => String(x);
const roomLabel = (r, bed) => `Room ${r.roomNo}${bed ? '-' + bed.bedNo : ''}`;

// price per bed per day: the room's own price if the owner set one, else the default for its type
const roomRate = (room, settings) => (room && room.rate != null ? room.rate : ((settings && settings.rates) || {})[room && room.type] || 0);
const typeForBeds = n => (n === 1 ? 'SINGLE' : n === 2 ? 'DOUBLE' : n === 3 ? 'TRIPLE' : 'WARD');
// a room's type follows its number of beds (remove bed C -> 2 Sharing, remove B too -> Single). General wards stay wards.
async function syncRoom(roomId) {
  const room = await Room.findById(roomId).lean();
  if (!room) return null;
  const capacity = await Bed.countDocuments({ roomId });
  const keepWard = room.general === true || (room.general === undefined && room.type === 'WARD');
  const type = keepWard ? 'WARD' : typeForBeds(capacity);
  await Room.updateOne({ _id: roomId }, { $set: { capacity, type } });
  return { capacity, type };
}
// names for new beds: A, B, C... in sharing rooms, 1, 2, 3... in wards
function nextBedNos(existing, count, numeric) {
  const out = [];
  const used = new Set(existing);
  if (!numeric) {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') { if (out.length >= count) break; if (!used.has(ch)) out.push(ch); }
  }
  let n = existing.reduce((m, b) => (/^\d+$/.test(b) ? Math.max(m, +b) : m), 0);
  while (out.length < count) { n++; if (!used.has(String(n))) out.push(String(n)); }
  return out;
}

function hashPassword(password, salt) { return crypto.scryptSync(password, salt, 32).toString('hex'); }
async function createUser({ username, name, role, password, phone }) {
  const salt = crypto.randomBytes(16).toString('hex');
  return User.create({ username, name, role, phone, salt, hash: hashPassword(password, salt) });
}

async function getSettings() {
  let s = await Setting.findOne({ key: 'main' }).lean();
  if (!s) s = (await Setting.create({ key: 'main' })).toObject();
  return s;
}
async function audit(user, action, detail) { await Audit.create({ user: user && user.name, action, detail: detail || '' }); }
async function notify({ roles = [], userId, title, body, kind }) { await Notification.create({ roles, userId, title, body, kind }); }

// ---------- snapshot: every bed joined with room, ward, floor, patient, nurse ----------
async function snapshot() {
  const [floors, wards, rooms, beds, adms, openTickets] = await Promise.all([
    Floor.find().lean(), Ward.find().lean(), Room.find().lean(), Bed.find().lean(),
    Admission.find({ status: 'ADMITTED' }).lean(), Ticket.find({ status: { $ne: 'RESOLVED' } }).lean()
  ]);
  const [patients, nurses] = await Promise.all([
    Patient.find({ _id: { $in: adms.map(a => a.patientId) } }).lean(),
    User.find({ role: 'NURSE' }).lean()
  ]);
  const F = Object.fromEntries(floors.map(x => [id(x._id), x]));
  const W = Object.fromEntries(wards.map(x => [id(x._id), x]));
  const R = Object.fromEntries(rooms.map(x => [id(x._id), x]));
  const P = Object.fromEntries(patients.map(x => [id(x._id), x]));
  const N = Object.fromEntries(nurses.map(x => [id(x._id), x]));
  const AByBed = Object.fromEntries(adms.map(a => [id(a.bedId), a]));
  const ticketsByRoom = {};
  openTickets.forEach(t => { if (t.roomId) ticketsByRoom[id(t.roomId)] = (ticketsByRoom[id(t.roomId)] || 0) + 1; });
  const rows = beds.map(bed => {
    const room = R[id(bed.roomId)], adm = AByBed[id(bed._id)] || null;
    return { bed, room, ward: W[id(room.wardId)], floor: F[id(room.floorId)], adm,
             patient: adm ? P[id(adm.patientId)] : null, nurse: adm && adm.nurseId ? N[id(adm.nurseId)] : null };
  }).sort((a, b) => (a.floor.level - b.floor.level) || nat(a.ward.name, b.ward.name) || nat(a.room.roomNo, b.room.roomNo) || nat(a.bed.bedNo, b.bed.bedNo));
  return { floors, wards, rooms, beds, adms, rows, F, W, R, P, N, ticketsByRoom };
}

function patientView(adm, patient, nurse) {
  if (!adm) return null;
  return {
    admissionId: adm._id, uhid: adm.uhid, name: patient && patient.name, age: patient && patient.age, gender: patient && patient.gender,
    phone: patient && patient.phone, address: patient && patient.address,
    doctor: adm.doctorName, diagnosis: adm.diagnosis, dietType: adm.dietType, dietNotes: adm.dietNotes,
    attendant: adm.attendant, admittedAt: adm.admittedAt, planned: adm.planned && adm.planned.date ? adm.planned : null,
    nurse: nurse ? { id: nurse._id, name: nurse.name } : null, roomType: adm.roomType, rate: adm.rate
  };
}

async function loadTree() {
  const S = await snapshot();
  const out = [], fm = {}, wm = {}, rm = {};
  const settings = await getSettings();
  const nurseName = Object.fromEntries((await User.find({ role: 'NURSE', active: true }, 'name').lean()).map(u => [id(u._id), u.name]));
  S.floors.sort((a, b) => a.level - b.level).forEach(f => { fm[id(f._id)] = { id: f._id, name: f.name, level: f.level, wards: [] }; out.push(fm[id(f._id)]); });
  S.wards.sort((a, b) => nat(a.name, b.name)).forEach(w => { if (!fm[id(w.floorId)]) return; wm[id(w._id)] = { id: w._id, floorId: w.floorId, name: w.name, nurses: (w.nurseIds || []).map(n => ({ id: n, name: (nurseName[id(n)] || '') })).filter(n => n.name), rooms: [] }; fm[id(w.floorId)].wards.push(wm[id(w._id)]); });
  S.rooms.sort((a, b) => nat(a.roomNo, b.roomNo)).forEach(r => {
    if (!wm[id(r.wardId)]) return;
    rm[id(r._id)] = { id: r._id, roomNo: r.roomNo, type: r.type, capacity: r.capacity, rate: roomRate(r, settings), customRate: r.rate != null ? r.rate : null, general: r.general === true || (r.general === undefined && r.type === 'WARD'), openTickets: S.ticketsByRoom[id(r._id)] || 0, beds: [] };
    wm[id(r.wardId)].rooms.push(rm[id(r._id)]);
  });
  S.rows.forEach(x => rm[id(x.room._id)].beds.push({
    id: x.bed._id, bedNo: x.bed.bedNo, status: x.bed.status, note: x.bed.note, noteAt: x.bed.noteAt,
    patient: patientView(x.adm, x.patient, x.nurse)
  }));
  return out;
}

// ---------- nurses: each nurse can look after at most `nurseCap` (9) patients ----------
async function nurseLoads() {
  const [nurses, adms, s] = await Promise.all([
    User.find({ role: 'NURSE', active: true }).sort('name').lean(),
    Admission.find({ status: 'ADMITTED' }, 'nurseId').lean(), getSettings()
  ]);
  const count = {}; adms.forEach(a => { if (a.nurseId) count[id(a.nurseId)] = (count[id(a.nurseId)] || 0) + 1; });
  const [wards, floors] = await Promise.all([Ward.find({}, 'name floorId nurseIds').lean(), Floor.find({}, 'name').lean()]);
  const fn = Object.fromEntries(floors.map(f => [id(f._id), f.name]));
  const blocks = {}; wards.forEach(w => (w.nurseIds || []).forEach(n => (blocks[id(n)] = blocks[id(n)] || []).push({ id: w._id, name: `${fn[id(w.floorId)] || ''} · ${w.name}` })));
  return nurses.map(n => ({ id: n._id, name: n.name, phone: n.phone, load: count[id(n._id)] || 0, cap: s.nurseCap, blocks: blocks[id(n._id)] || [] }));
}
// the nurses of a block, least busy first
async function nursesOfWard(wardId) {
  const w = await Ward.findById(wardId, 'nurseIds').lean();
  const ids = ((w && w.nurseIds) || []).map(id);
  if (!ids.length) return [];
  return (await nurseLoads()).filter(n => ids.includes(id(n.id))).sort((a, b) => a.load - b.load || nat(a.name, b.name));
}
async function pickNurseForWard(wardId) { return (await nursesOfWard(wardId))[0] || null; }

// A man and a woman never share a room. Returns 'Male' | 'Female' | null (empty room), ignoring one admission (for a transfer).
async function roomGender(roomId, exceptAdmissionId) {
  const beds = await Bed.find({ roomId }, '_id').lean();
  const adms = await Admission.find({ status: 'ADMITTED', bedId: { $in: beds.map(b => b._id) } }, 'patientId').lean();
  const list = adms.filter(a => !exceptAdmissionId || id(a._id) !== id(exceptAdmissionId));
  if (!list.length) return null;
  const P = await Patient.find({ _id: { $in: list.map(a => a.patientId) } }, 'gender').lean();
  const g = P.map(p => String(p.gender || '').toLowerCase()).find(Boolean);
  return g === 'female' ? 'Female' : g === 'male' ? 'Male' : null;
}
async function assertGenderFits(room, gender, exceptAdmissionId) {
  if (!room || room.capacity <= 1 || !gender) return;
  const g = await roomGender(room._id, exceptAdmissionId);
  const mine = String(gender).toLowerCase() === 'female' ? 'Female' : 'Male';
  if (g && g !== mine) throw new HttpError(409, `Room ${room.roomNo} has ${g === 'Female' ? 'a woman' : 'a man'} patient. ${mine === 'Female' ? 'A woman' : 'A man'} cannot be placed there. Choose a ${mine === 'Female' ? "women's" : "men's"} room or an empty room.`);
}

// After the nurses of a block change: every patient in the block gets a nurse of that block (least busy).
async function syncWardNurses(wardId, user) {
  const nurses = await nursesOfWard(wardId);
  const beds = await Bed.find({ wardId }, '_id').lean();
  const adms = await Admission.find({ status: 'ADMITTED', bedId: { $in: beds.map(b => b._id) } });
  const ok = new Set(nurses.map(n => id(n.id))), load = Object.fromEntries(nurses.map(n => [id(n.id), n.load]));
  let moved = 0;
  for (const a of adms) {
    const cur = a.nurseId ? id(a.nurseId) : null;
    if (cur && ok.has(cur)) continue;
    if (!nurses.length) { if (cur) { a.nurseId = undefined; a.history.push({ at: new Date(), type: 'NURSE', text: 'Block has no nurse now', by: user && user.name }); await a.save(); moved++; } continue; }
    const pick = nurses.slice().sort((x, y) => load[id(x.id)] - load[id(y.id)])[0];
    if (cur && load[cur] != null) load[cur]--;
    a.nurseId = pick.id; load[id(pick.id)]++;
    a.history.push({ at: new Date(), type: 'NURSE', text: `Nurse ${pick.name} (block nurse) assigned`, by: user && user.name });
    await a.save(); moved++;
    await notify({ userId: pick.id, title: 'New patient in your block', body: `${a.uhid}`, kind: 'ADMIT' });
  }
  return moved;
}
async function pickNurse() {
  const list = (await nurseLoads()).filter(n => n.load < n.cap).sort((a, b) => a.load - b.load || nat(a.name, b.name));
  return list[0] || null;
}

// ---------- unique patient number (UHID) ----------
async function nextUhid() {
  const c = await Counter.findOneAndUpdate({ key: 'uhid' }, { $inc: { seq: 1 } }, { returnDocument: 'after', upsert: true });
  return `KIMS${String(new Date().getFullYear()).slice(2)}-${String(c.seq).padStart(6, '0')}`;
}

// ---------- admit a patient ----------
// No database transaction is used (works on a normal single MongoDB server).
// The bed is "claimed" with one atomic update, so two people can never take the same bed.
async function createAdmission(input, user) {
  const p = input.patient || {};
  const a = input.attendant || {};
  if (!input.bedId) throw new HttpError(400, 'Please choose a bed');
  if (!input.patientId) {
    if (!p.name || !String(p.name).trim()) throw new HttpError(400, 'Patient name is required');
    if (!p.age) throw new HttpError(400, 'Patient age is required');
    if (!p.gender) throw new HttpError(400, 'Select male or female');
  }
  if (!input.doctorName || !String(input.doctorName).trim()) throw new HttpError(400, 'Doctor name is required');

  const bed = await Bed.findOneAndUpdate({ _id: input.bedId, status: 'AVAILABLE' }, { $set: { status: 'OCCUPIED', note: '', noteAt: null } }, { returnDocument: 'after' });
  if (!bed) throw new HttpError(409, 'That bed was just taken or is not ready. Please choose another bed.');
  try {
    const room = await Room.findById(bed.roomId).lean();
    const settings = await getSettings();
    let patient;
    if (input.patientId) {
      patient = await Patient.findById(input.patientId);
      if (!patient) throw new HttpError(404, 'Patient not found');
      if (await Admission.findOne({ patientId: patient._id, status: 'ADMITTED' })) throw new HttpError(409, 'This patient is already admitted');
      await assertGenderFits(room, patient.gender);
    } else {
      await assertGenderFits(room, p.gender);
      patient = await Patient.create({ uhid: await nextUhid(), name: String(p.name).trim(), age: +p.age, gender: p.gender, phone: p.phone || '', address: p.address || '' });
    }
    const nurse = await pickNurseForWard(room.wardId);   // the nurse of this block / board
    const when = input.admittedAt ? new Date(input.admittedAt) : new Date();
    const adm = await Admission.create({
      patientId: patient._id, uhid: patient.uhid, bedId: bed._id, roomType: room.type, rate: roomRate(room, settings),
      doctorName: String(input.doctorName).trim(), diagnosis: input.diagnosis || '', dietType: 'NORMAL', dietNotes: '',     // everyone gets the same food
      attendant: { name: a.name || '', phone: a.phone || '', relation: a.relation || '' },
      nurseId: nurse ? nurse.id : undefined, admittedAt: isNaN(when) ? new Date() : when, createdBy: user && user.name,
      history: [
        { at: new Date(), type: 'ADMITTED', text: `Admitted to ${roomLabel(room, bed)} under ${input.doctorName}`, by: user && user.name },
        ...(nurse ? [{ at: new Date(), type: 'NURSE', text: `Nurse ${nurse.name} assigned`, by: user && user.name }] : [])
      ]
    });
    await audit(user, 'ADMIT', `${patient.name} (${patient.uhid}) -> ${roomLabel(room, bed)}`);
    if (nurse) await notify({ userId: nurse.id, title: 'New patient assigned', body: `${patient.name} · ${roomLabel(room, bed)} · Dr. ${input.doctorName}`, kind: 'ADMIT' });
    return { patient, admission: adm, bed, room, nurse, nurseWarning: nurse ? null : 'No nurse is assigned to this block yet. The Director can assign nurses in Hospital Structure.' };
  } catch (e) {
    await Bed.updateOne({ _id: bed._id }, { $set: { status: 'AVAILABLE' } });   // give the bed back if anything failed
    throw e;
  }
}

module.exports = {
  HttpError, pad, dateStr, startOfDay, nat, id, roomLabel, hashPassword, createUser, getSettings, audit, notify,
  roomRate, syncRoom, nextBedNos, snapshot, loadTree, patientView, nurseLoads, pickNurse, createAdmission, nursesOfWard, pickNurseForWard, roomGender, assertGenderFits, syncWardNurses
};
