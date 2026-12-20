// server.js — KIMS Icon Hospital: bed, nurse, discharge, rounds & meal management API
process.env.TZ = process.env.TZ || 'Asia/Kolkata';
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const { connectDb } = require('./db');
const M = require('./models');
const C = require('./core');
const meals = require('./meals');
const { User, Floor, Ward, Room, Bed, Doctor, Patient, Admission, Ticket, Round, Notification, Audit, MealFile, Setting } = M;
const { HttpError, id, dateStr, startOfDay, nat, roomLabel } = C;

const DEFAULT_SECRET = 'change-this-secret-in-production';
const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_SECRET;
const IS_PROD = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ah = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// ---------- health check + safe start-up checks (works on Vercel serverless) ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date() }));
app.use('/api', async (_req, res, next) => {
  if (IS_PROD && (JWT_SECRET === DEFAULT_SECRET || JWT_SECRET.length < 16))
    return res.status(500).json({ error: 'Server setup incomplete: set a long JWT_SECRET in the Vercel environment variables.' });
  try { await connectDb(); next(); }
  catch (e) { console.error('Database connect failed:', e.message); res.status(503).json({ error: 'Cannot reach the database. Check MONGODB_URI and the Atlas network access list.' }); }
});

// ---------- auth: login gives a token; app sends "Authorization: Bearer <token>" ----------
// Excel downloads from the phone app open in the browser, so they use a 3-minute link token (?t=...)
const DL_PATHS = [/^\/meals\/export$/, /^\/meals\/files\/[a-f0-9]{24}$/, /^\/patients\/today\/export$/];
app.use('/api', async (req, _res, next) => {
  let t = (req.headers.authorization || '').replace('Bearer ', ''), dl = false;
  if (!t && req.query.t && DL_PATHS.some(r => r.test(req.path))) { t = String(req.query.t); dl = true; }
  if (t) {
    try {
      const { uid, dl: isDl } = jwt.verify(t, JWT_SECRET);
      if (dl && !isDl) throw new Error('not a download token');
      const u = await User.findById(uid).lean();
      if (u && u.active) req.user = { ...u, id: id(u._id) };
    } catch (_) { /* bad or expired token -> treated as not logged in */ }
  }
  next();
});
const need = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please login again' });
  if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this' });
  next();
};
const ALL = [], FRONT = ['ACCOUNTS', 'SUPERVISOR', 'DIRECTOR'], BOSS = ['SUPERVISOR', 'DIRECTOR'];

app.post('/api/login', ah(async (req, res) => {
  const { username, password } = req.body || {};
  const u = await User.findOne({ username: String(username || '').toLowerCase().trim() });
  if (u && u.lockUntil && u.lockUntil > new Date()) throw new HttpError(429, 'Too many wrong attempts. Please try again after 10 minutes.');
  if (!u || !u.active || C.hashPassword(String(password || ''), u.salt) !== u.hash) {
    if (u) {   // 8 wrong passwords -> lock this account for 10 minutes
      const n = await User.findOneAndUpdate({ _id: u._id }, { $inc: { failCount: 1 } }, { returnDocument: 'after' });
      if (n.failCount >= 8) await User.updateOne({ _id: u._id }, { $set: { failCount: 0, lockUntil: new Date(Date.now() + 10 * 60000) } });
    }
    throw new HttpError(401, 'Wrong username or password');
  }
  if (u.failCount) await User.updateOne({ _id: u._id }, { $set: { failCount: 0 } });
  await C.audit(u, 'LOGIN');
  res.json({ token: jwt.sign({ uid: id(u._id) }, JWT_SECRET, { expiresIn: '14h' }), user: { id: u._id, name: u.name, role: u.role } });
}));
app.post('/api/me/password', need(), ah(async (req, res) => {
  const { current, password } = req.body || {};
  if (!password || String(password).length < 6) throw new HttpError(400, 'New password must be at least 6 characters');
  const u = await User.findById(req.user._id);
  if (C.hashPassword(String(current || ''), u.salt) !== u.hash) throw new HttpError(401, 'Your current password is wrong');
  u.hash = C.hashPassword(String(password), u.salt); await u.save();
  await C.audit(req.user, 'PASSWORD_CHANGE'); res.json({ ok: true });
}));
app.get('/api/me', need(), (req, res) => res.json({ id: req.user._id, name: req.user.name, role: req.user.role }));

// ---------- reference data ----------
app.get('/api/settings', need(), ah(async (_req, res) => res.json(await C.getSettings())));
app.put('/api/settings', need('DIRECTOR'), ah(async (req, res) => {
  const { rates, nurseCap } = req.body || {};
  const $set = {};
  if (rates) for (const k of M.ROOM_TYPES) if (rates[k] != null && +rates[k] >= 0) $set[`rates.${k}`] = +rates[k];
  if (nurseCap && +nurseCap >= 1 && +nurseCap <= 20) $set.nurseCap = +nurseCap;
  await C.getSettings();
  await Setting.updateOne({ key: 'main' }, { $set });
  await C.audit(req.user, 'SETTINGS', JSON.stringify($set));
  res.json(await C.getSettings());
}));
app.get('/api/doctors', need(), ah(async (_req, res) => res.json(await Doctor.find().sort('name').lean())));
app.post('/api/doctors', need('DIRECTOR'), ah(async (req, res) => {
  if (!req.body.name) throw new HttpError(400, 'Doctor name needed');
  res.json(await Doctor.create({ name: req.body.name.trim(), speciality: req.body.speciality || '' }));
}));
app.get('/api/wards', need(), ah(async (_req, res) => {
  const [f, w] = await Promise.all([Floor.find().lean(), Ward.find().lean()]);
  res.json(w.map(x => ({ id: x._id, name: x.name, floorId: x.floorId, floor: (f.find(y => id(y._id) === id(x.floorId)) || {}).name })));
}));

// ---------- floors, wards, rooms, beds ----------
app.get('/api/floors', need(), ah(async (_req, res) => res.json(await C.loadTree())));

app.get('/api/availability', need(...FRONT), ah(async (req, res) => {
  const S = await C.snapshot(), settings = await C.getSettings(), today = dateStr();
  const want = String(req.query.gender || '').toLowerCase() === 'female' ? 'Female' : String(req.query.gender || '').toLowerCase() === 'male' ? 'Male' : null;
  // who is in each room now (a man and a woman never share a room)
  const roomG = {};
  S.rows.forEach(x => { if (x.adm && x.patient) { const g = String(x.patient.gender || '').toLowerCase() === 'female' ? 'Female' : 'Male'; if (!roomG[id(x.room._id)]) roomG[id(x.room._id)] = g; } });
  const types = {};
  M.ROOM_TYPES.forEach(t => types[t] = { type: t, total: 0, free: 0, willFreeToday: 0, rate: settings.rates[t], rooms: [] });
  const roomMap = {};
  S.rows.forEach(x => {
    const T = types[x.room.type]; T.total++;
    if (x.bed.status === 'AVAILABLE') {
      T.free++;
      const k = id(x.room._id);
      if (!roomMap[k]) { roomMap[k] = { roomId: x.room._id, roomNo: x.room.roomNo, floor: x.floor.name, ward: x.ward.name, capacity: x.room.capacity, rate: C.roomRate(x.room, settings), gender: x.room.capacity > 1 ? (roomG[k] || null) : null, allowed: !(x.room.capacity > 1 && want && roomG[k] && roomG[k] !== want), freeBeds: [] }; T.rooms.push(roomMap[k]); }
      roomMap[k].freeBeds.push({ id: x.bed._id, bedNo: x.bed.bedNo });
    }
    if (x.adm && x.adm.planned && x.adm.planned.date && x.adm.planned.date <= today) T.willFreeToday++;
  });
  Object.values(types).forEach(T => T.rooms.sort((a, b) => nat(a.floor, b.floor) || nat(a.roomNo, b.roomNo)));
  res.json(Object.values(types));
}));

app.patch('/api/beds/:id/status', need(...BOSS), ah(async (req, res) => {
  const { status, note } = req.body || {};
  const NEXT = { NEEDS_CLEANING: ['CLEANING', 'MAINTENANCE'], CLEANING: ['AVAILABLE', 'NEEDS_CLEANING', 'MAINTENANCE'], AVAILABLE: ['NEEDS_CLEANING', 'MAINTENANCE'], MAINTENANCE: ['NEEDS_CLEANING'], OCCUPIED: [] };
  const bed = await Bed.findById(req.params.id);
  if (!bed) throw new HttpError(404, 'Bed not found');
  if (!(NEXT[bed.status] || []).includes(status)) throw new HttpError(409, `Cannot change ${bed.status} to ${status}`);
  const n = note != null ? String(note) : (status === 'AVAILABLE' ? '' : bed.note);
  await Bed.updateOne({ _id: bed._id, status: bed.status }, { $set: { status, note: n, noteAt: n ? new Date() : null } });
  await C.audit(req.user, 'BED_STATUS', `${bed._id}: ${bed.status} -> ${status}`);
  res.json({ ok: true });
}));
app.post('/api/beds/:id/comment', need(...BOSS), ah(async (req, res) => {
  const note = String((req.body || {}).note || '').trim();
  await Bed.updateOne({ _id: req.params.id }, { $set: { note, noteAt: note ? new Date() : null } });
  res.json({ ok: true });
}));

// ---------- director setup: floors > blocks (wards) > rooms > beds ----------
const money = v => { const n = +v; if (v === '' || v == null || !(n >= 0)) throw new HttpError(400, 'Price must be a number, 0 or more'); return n; };
const trimName = (v, what) => { const n = String(v || '').trim(); if (!n) throw new HttpError(400, `${what} name needed`); return n; };

app.post('/api/floors', need('DIRECTOR'), ah(async (req, res) => {
  const name = trimName(req.body.name, 'Floor');
  if (await Floor.exists({ name })) throw new HttpError(409, `${name} already exists`);
  res.json(await Floor.create({ name, level: +req.body.level || 0 }));
}));
app.patch('/api/floors/:id', need('DIRECTOR'), ah(async (req, res) => {
  const f = await Floor.findById(req.params.id); if (!f) throw new HttpError(404, 'Floor not found');
  const $set = {};
  if (req.body.name != null) { const name = trimName(req.body.name, 'Floor'); if (await Floor.exists({ name, _id: { $ne: f._id } })) throw new HttpError(409, `${name} already exists`); $set.name = name; }
  if (req.body.level != null) $set.level = +req.body.level || 0;
  await Floor.updateOne({ _id: f._id }, { $set });
  await C.audit(req.user, 'EDIT_FLOOR', `${f.name} -> ${JSON.stringify($set)}`);
  res.json({ ok: true });
}));
app.delete('/api/floors/:id', need('DIRECTOR'), ah(async (req, res) => {
  const f = await Floor.findById(req.params.id); if (!f) throw new HttpError(404, 'Floor not found');
  if (await Ward.exists({ floorId: f._id })) throw new HttpError(409, 'This floor still has blocks. Delete them first.');
  await Floor.deleteOne({ _id: f._id });
  await C.audit(req.user, 'DELETE_FLOOR', f.name);
  res.json({ ok: true });
}));

app.post('/api/wards', need('DIRECTOR'), ah(async (req, res) => {
  const name = trimName(req.body.name, 'Block');
  if (!req.body.floorId || !(await Floor.exists({ _id: req.body.floorId }))) throw new HttpError(400, 'Choose a floor');
  if (await Ward.exists({ floorId: req.body.floorId, name })) throw new HttpError(409, `${name} already exists on this floor`);
  res.json(await Ward.create({ name, floorId: req.body.floorId }));
}));
app.patch('/api/wards/:id', need('DIRECTOR'), ah(async (req, res) => {
  const w = await Ward.findById(req.params.id); if (!w) throw new HttpError(404, 'Block not found');
  const $set = {};
  if (req.body.name != null) {
    const name = trimName(req.body.name, 'Block');
    if (await Ward.exists({ floorId: w.floorId, name, _id: { $ne: w._id } })) throw new HttpError(409, `${name} already exists on this floor`);
    $set.name = name;
  }
  let moved = 0;
  if (Array.isArray(req.body.nurseIds)) {
    // the nurses on duty in this block / board. Every patient of the block is looked after by one of them.
    const ids = [...new Set(req.body.nurseIds.map(String))];
    const found = await User.find({ _id: { $in: ids }, role: 'NURSE', active: true }, '_id').lean();
    if (found.length !== ids.length) throw new HttpError(400, 'Choose only active nurses');
    $set.nurseIds = found.map(u => u._id);
  }
  await Ward.updateOne({ _id: w._id }, { $set });
  if ($set.nurseIds) moved = await C.syncWardNurses(w._id, req.user);
  await C.audit(req.user, 'EDIT_WARD', `${w.name}${$set.name ? ' -> ' + $set.name : ''}${$set.nurseIds ? ' nurses: ' + $set.nurseIds.length : ''}`);
  res.json({ ok: true, patientsMoved: moved });
}));
app.delete('/api/wards/:id', need('DIRECTOR'), ah(async (req, res) => {
  const w = await Ward.findById(req.params.id); if (!w) throw new HttpError(404, 'Block not found');
  if (await Room.exists({ wardId: w._id })) throw new HttpError(409, 'This block still has rooms. Delete the rooms first.');
  await Ward.deleteOne({ _id: w._id });
  await C.audit(req.user, 'DELETE_WARD', w.name);
  res.json({ ok: true });
}));

app.post('/api/rooms', need('DIRECTOR'), ah(async (req, res) => {
  const { wardId, roomNo, type } = req.body || {};
  const ward = await Ward.findById(wardId);
  if (!ward || !roomNo || !M.ROOM_TYPES.includes(type)) throw new HttpError(400, 'Block, room number and room type are needed');
  let cap = { SINGLE: 1, DOUBLE: 2, TRIPLE: 3 }[type];
  if (type === 'WARD') { cap = +req.body.capacity; if (!(cap >= 2 && cap <= 40)) throw new HttpError(400, 'A general ward can have 2 to 40 beds'); }
  const rate = req.body.rate === undefined || req.body.rate === null || req.body.rate === '' ? undefined : money(req.body.rate);
  const count = Math.min(Math.max(parseInt(req.body.count) || 1, 1), 30);   // "add 10 rooms from 201" in one go
  const first = String(roomNo).trim();
  if (count > 1 && !/^\d+$/.test(first)) throw new HttpError(400, 'To add many rooms, the first room number must be digits only, like 201');
  const names = Array.from({ length: count }, (_, i) => count > 1 ? String(+first + i).padStart(first.length, '0') : first);
  for (const no of names) if (await Room.findOne({ roomNo: no })) throw new HttpError(409, `Room ${no} already exists`);
  for (const no of names) {
    const room = await Room.create({ wardId: ward._id, floorId: ward.floorId, roomNo: no, type, capacity: cap, general: type === 'WARD', ...(rate !== undefined ? { rate } : {}) });
    await Bed.insertMany(Array.from({ length: cap }, (_, i) => ({ roomId: room._id, wardId: ward._id, floorId: ward.floorId, bedNo: type === 'WARD' ? String(i + 1) : 'ABC'[i] })));
  }
  await C.audit(req.user, 'ADD_ROOM', `${names.join(', ')} ${type} x${cap}`);
  res.json({ ok: true, added: names.length });
}));

// price for many rooms at once: { rate, wardId? floorId? type? all? }  (rate = null puts the default back)
app.post('/api/rooms/rate', need('DIRECTOR'), ah(async (req, res) => {
  const { wardId, floorId, type } = req.body || {};
  const q = {};
  if (wardId) q.wardId = wardId;
  if (floorId) q.floorId = floorId;
  if (type) { if (!M.ROOM_TYPES.includes(type)) throw new HttpError(400, 'Bad room type'); q.type = type; }
  if (!Object.keys(q).length && !req.body.all) throw new HttpError(400, 'Choose a block, a floor, a room type, or all rooms');
  if (req.body.rate === undefined) throw new HttpError(400, 'Price needed');
  const upd = req.body.rate === null || req.body.rate === '' ? { $unset: { rate: 1 } } : { $set: { rate: money(req.body.rate) } };
  const r = await Room.updateMany(q, upd);
  await C.audit(req.user, 'ROOM_PRICE', `${JSON.stringify(q)} -> ${req.body.rate === null || req.body.rate === '' ? 'default' : req.body.rate} (${r.matchedCount} rooms)`);
  res.json({ ok: true, rooms: r.matchedCount });
}));
app.patch('/api/rooms/:id', need('DIRECTOR'), ah(async (req, res) => {
  const room = await Room.findById(req.params.id); if (!room) throw new HttpError(404, 'Room not found');
  const $set = {}, $unset = {};
  if (req.body.roomNo != null) {
    const no = trimName(req.body.roomNo, 'Room number');
    if (await Room.exists({ roomNo: no, _id: { $ne: room._id } })) throw new HttpError(409, `Room ${no} already exists`);
    $set.roomNo = no;
  }
  if (req.body.rate !== undefined) { if (req.body.rate === null || req.body.rate === '') $unset.rate = 1; else $set.rate = money(req.body.rate); }
  const upd = {}; if (Object.keys($set).length) upd.$set = $set; if (Object.keys($unset).length) upd.$unset = $unset;
  if (Object.keys(upd).length) await Room.updateOne({ _id: room._id }, upd);
  await C.audit(req.user, 'EDIT_ROOM', `Room ${room.roomNo}: ${JSON.stringify(req.body)}`);
  res.json({ ok: true });
}));
app.delete('/api/rooms/:id', need('DIRECTOR'), ah(async (req, res) => {
  const room = await Room.findById(req.params.id); if (!room) throw new HttpError(404, 'Room not found');
  const beds = await Bed.find({ roomId: room._id }, '_id status').lean();
  if (beds.some(b => b.status === 'OCCUPIED') || await Admission.exists({ bedId: { $in: beds.map(b => b._id) }, status: 'ADMITTED' }))
    throw new HttpError(409, 'A patient is in this room. Discharge or move the patient first.');
  await Bed.deleteMany({ roomId: room._id });
  await Room.deleteOne({ _id: room._id });
  await C.audit(req.user, 'DELETE_ROOM', `Room ${room.roomNo}`);
  res.json({ ok: true });
}));
// add a bed: Single -> 2 Sharing -> 3 Sharing -> general ward (the room type follows the number of beds)
app.post('/api/rooms/:id/beds', need('DIRECTOR'), ah(async (req, res) => {
  const room = await Room.findById(req.params.id); if (!room) throw new HttpError(404, 'Room not found');
  const n = Math.min(Math.max(parseInt(req.body.count) || 1, 1), 20);
  const existing = (await Bed.find({ roomId: room._id }, 'bedNo').lean()).map(b => b.bedNo);
  if (existing.length + n > 40) throw new HttpError(400, 'A room can have at most 40 beds');
  const numeric = room.general === true || (room.general === undefined && room.type === 'WARD') || existing.some(b => /^\d+$/.test(b));
  const nos = C.nextBedNos(existing, n, numeric);
  await Bed.insertMany(nos.map(bedNo => ({ roomId: room._id, wardId: room.wardId, floorId: room.floorId, bedNo })));
  const now = await C.syncRoom(room._id);
  await C.audit(req.user, 'ADD_BED', `Room ${room.roomNo}: +${nos.join(', ')} -> ${now.capacity} beds (${now.type})`);
  res.json({ ok: true, added: nos, ...now });
}));
// remove a bed (only an empty one). A 3-sharing room with bed C removed becomes a 2-sharing room.
app.delete('/api/beds/:id', need('DIRECTOR'), ah(async (req, res) => {
  const bed = await Bed.findById(req.params.id); if (!bed) throw new HttpError(404, 'Bed not found');
  if (bed.status === 'OCCUPIED' || await Admission.exists({ bedId: bed._id, status: 'ADMITTED' })) throw new HttpError(409, 'A patient is in this bed. Discharge or move the patient first.');
  if (await Bed.countDocuments({ roomId: bed.roomId }) <= 1) throw new HttpError(409, 'A room needs at least one bed. Delete the room instead.');
  const room = await Room.findById(bed.roomId).lean();
  await Bed.deleteOne({ _id: bed._id });
  const now = await C.syncRoom(bed.roomId);
  await C.audit(req.user, 'REMOVE_BED', `Room ${room && room.roomNo}: -${bed.bedNo} -> ${now.capacity} beds (${now.type})`);
  res.json({ ok: true, ...now });
}));

app.get('/api/users', need('DIRECTOR'), ah(async (_req, res) => res.json(await User.find({}, '-salt -hash').sort('role name').lean())));
app.post('/api/users', need('DIRECTOR'), ah(async (req, res) => {
  const { username, name, role, password, phone } = req.body || {};
  if (!username || !name || !M.ROLES.includes(role) || !password || String(password).length < 6) throw new HttpError(400, 'Name, username, role and a password of at least 6 characters are needed');
  try { await C.createUser({ username, name, role, password: String(password), phone }); }
  catch (e) { if (e.code === 11000) throw new HttpError(409, 'That username is already taken'); throw e; }
  await C.audit(req.user, 'CREATE_USER', `${username} (${role})`);
  res.json({ ok: true });
}));
app.patch('/api/users/:id', need('DIRECTOR'), ah(async (req, res) => {
  const u = await User.findById(req.params.id); if (!u) throw new HttpError(404, 'User not found');
  const { active, password, name, phone } = req.body || {};
  if (active != null) { if (id(u._id) === req.user.id && !active) throw new HttpError(400, 'You cannot deactivate yourself'); u.active = !!active; }
  if (name) u.name = name; if (phone != null) u.phone = phone;
  if (password) { if (String(password).length < 6) throw new HttpError(400, 'Password too short'); u.hash = C.hashPassword(String(password), u.salt); }
  await u.save(); await C.audit(req.user, 'UPDATE_USER', u.username);
  res.json({ ok: true });
}));
app.get('/api/nurses', need(...FRONT), ah(async (_req, res) => res.json(await C.nurseLoads())));

// ---------- patients & admissions ----------
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// ---- everybody in hospital today: JSON list, Excel link and Excel file (declared BEFORE /api/patients/:id style routes) ----
app.get('/api/patients/today', need('ACCOUNTS', 'SUPERVISOR', 'DIRECTOR', 'NURSE'), ah(async (req, res) => {
  let list = await meals.patientRows();
  if (req.user.role === 'NURSE') list = list.filter(r => r.nurse === req.user.name);   // a nurse sees her own patients
  const floors = [];
  list.forEach(r => {
    let f = floors.find(x => x.floor === r.floor); if (!f) floors.push(f = { floor: r.floor, count: 0, patients: [] });
    f.count++; f.patients.push(r);
  });
  res.json({ total: list.length, floors });
}));
app.get('/api/patients/today/link', need('ACCOUNTS', ...BOSS), ah(async (req, res) => {
  const t = jwt.sign({ uid: req.user.id, dl: true }, JWT_SECRET, { expiresIn: '3m' });
  res.json({ path: `/api/patients/today/export?t=${t}` });
}));
app.get('/api/patients/today/export', need('ACCOUNTS', ...BOSS), ah(async (_req, res) => {
  const buf = await meals.patientsBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=KIMS-patients-${dateStr()}.xlsx`);
  res.send(Buffer.from(buf));
}));
app.get('/api/patients', need('ACCOUNTS', 'SUPERVISOR', 'DIRECTOR', 'NURSE'), ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json([]);
  const re = new RegExp(escRe(q), 'i');
  const list = await Patient.find({ $or: [{ name: re }, { uhid: re }, { phone: re }] }).limit(25).lean();
  const adm = await Admission.find({ patientId: { $in: list.map(p => p._id) }, status: 'ADMITTED' }, 'patientId').lean();
  res.json(list.map(p => ({ ...p, admitted: adm.some(a => id(a.patientId) === id(p._id)) })));
}));

// One-screen admission (Accounts / Supervisor / Director)
app.post('/api/admissions', need(...FRONT), ah(async (req, res) => {
  const r = await C.createAdmission(req.body || {}, req.user);
  const room = r.room, bed = r.bed, S = await Floor.findById(room.floorId).lean(), W = await Ward.findById(room.wardId).lean();
  res.json({
    ok: true, uhid: r.patient.uhid, admissionId: r.admission._id, patient: r.patient.name,
    location: { floor: S.name, ward: W.name, room: room.roomNo, bed: bed.bedNo, type: room.type },
    nurse: r.nurse ? { id: r.nurse.id, name: r.nurse.name, load: r.nurse.load + 1, cap: r.nurse.cap } : null, nurseWarning: r.nurseWarning,
    doctor: r.admission.doctorName, admittedAt: r.admission.admittedAt, rate: r.admission.rate
  });
}));

async function admissionRows(filter) {
  const S = await C.snapshot();
  return S.rows.filter(x => x.adm && filter(x));
}
const flat = x => ({
  ...C.patientView(x.adm, x.patient, x.nurse),
  location: { floor: x.floor.name, ward: x.ward.name, room: x.room.roomNo, bed: x.bed.bedNo, type: x.room.type, bedId: x.bed._id }
});

app.get('/api/admissions', need(), ah(async (req, res) => {
  if (req.user.role === 'CARE') throw new HttpError(403, 'You do not have access to this');
  if (req.query.status === 'DISCHARGED') {
    const days = Math.min(+req.query.days || 7, 60);
    const list = await Admission.find({ status: 'DISCHARGED', dischargedAt: { $gte: new Date(Date.now() - days * 864e5) } }).sort('-dischargedAt').limit(200).lean();
    const P = await Patient.find({ _id: { $in: list.map(a => a.patientId) } }).lean();
    return res.json(list.map(a => ({ ...C.patientView(a, P.find(p => id(p._id) === id(a.patientId))), dischargedAt: a.dischargedAt })));
  }
  if (req.query.admittedOn) {
    // calendar: everybody who was admitted on one day (still here or already discharged)
    const day = String(req.query.admittedOn);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HttpError(400, 'Date must look like 2026-12-19');
    const off = Math.max(-840, Math.min(840, +req.query.tz || 0));          // minutes east of UTC (India = 330)
    const from = new Date(Date.parse(day + 'T00:00:00Z') - off * 60000), to = new Date(from.getTime() + 864e5);
    const filter = { admittedAt: { $gte: from, $lt: to } };
    if (req.user.role === 'NURSE') filter.nurseId = req.user.id;
    const list = await Admission.find(filter).sort('admittedAt').lean();
    const [P, beds] = await Promise.all([Patient.find({ _id: { $in: list.map(a => a.patientId) } }).lean(), Bed.find({ _id: { $in: list.map(a => a.bedId) } }).lean()]);
    const R = await Room.find({ _id: { $in: beds.map(b => b.roomId) } }).lean();
    return res.json(list.map(a => {
      const bed = beds.find(b => id(b._id) === id(a.bedId)), room = bed && R.find(r => id(r._id) === id(bed.roomId));
      return { ...C.patientView(a, P.find(p => id(p._id) === id(a.patientId))), status: a.status, dischargedAt: a.dischargedAt, location: room ? { room: room.roomNo, bed: bed.bedNo } : null };
    }));
  }
  const mine = req.user.role === 'NURSE';
  const rows = await admissionRows(x => !mine || id(x.adm.nurseId) === req.user.id);
  res.json(rows.map(flat));
}));
app.get('/api/admissions/:id', need(), ah(async (req, res) => {
  if (req.user.role === 'CARE') throw new HttpError(403, 'You do not have access to this');
  const a = await Admission.findById(req.params.id).lean(); if (!a) throw new HttpError(404, 'Not found');
  if (req.user.role === 'NURSE' && id(a.nurseId) !== req.user.id) throw new HttpError(403, 'This is not your patient');
  const [p, n] = await Promise.all([Patient.findById(a.patientId).lean(), a.nurseId ? User.findById(a.nurseId).lean() : null]);
  const bed = await Bed.findById(a.bedId).lean(), room = bed && await Room.findById(bed.roomId).lean();
  res.json({ ...C.patientView(a, p, n), status: a.status, dischargedAt: a.dischargedAt, history: a.history.slice().reverse(), location: room && { room: room.roomNo, bed: bed.bedNo } });
}));

// permission: a nurse can act only on her own patients
async function loadAdmission(req, ...allowed) {
  const a = await Admission.findById(req.params.id);
  if (!a || a.status !== 'ADMITTED') throw new HttpError(404, 'No active admission found');
  if (!allowed.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this');
  if (req.user.role === 'NURSE' && id(a.nurseId) !== req.user.id) throw new HttpError(403, 'This is not your patient');
  return a;
}
async function whereIs(adm) {
  const bed = await Bed.findById(adm.bedId).lean(), room = bed && await Room.findById(bed.roomId).lean();
  const p = await Patient.findById(adm.patientId).lean();
  return { bed, room, p, label: room ? roomLabel(room, bed) : '' };
}
const NURSE_BOSS = ['NURSE', 'SUPERVISOR', 'DIRECTOR'];

// Doctor said "discharge today" during morning rounds -> nurse marks it. Accounts + Supervisor see it at once.
app.post('/api/admissions/:id/plan-discharge', need(...NURSE_BOSS), ah(async (req, res) => {
  const a = await loadAdmission(req, ...NURSE_BOSS);
  const { slot, time, note, date } = req.body || {};
  if (!['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'].includes(slot)) throw new HttpError(400, 'Choose a time slot');
  const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : dateStr();
  a.planned = { date: d, slot, time: time || '', note: note || '', byName: req.user.name, at: new Date() };
  a.history.push({ at: new Date(), type: 'PLANNED', text: `Discharge planned ${d === dateStr() ? 'today' : d} (${slot.toLowerCase()}${time ? ' ' + time : ''})`, by: req.user.name });
  await a.save();
  const w = await whereIs(a);
  await C.notify({ roles: ['ACCOUNTS', 'SUPERVISOR', 'DIRECTOR'], kind: 'DISCHARGE_PLAN', title: `Discharge planned ${d === dateStr() ? 'today' : d}`, body: `${w.p.name} · ${w.label} · ${slot.toLowerCase()}${time ? ' ' + time : ''}` });
  await C.audit(req.user, 'PLAN_DISCHARGE', `${w.p.name} ${w.label}`);
  res.json({ ok: true });
}));
app.delete('/api/admissions/:id/plan-discharge', need(...NURSE_BOSS), ah(async (req, res) => {
  const a = await loadAdmission(req, ...NURSE_BOSS);
  a.planned = undefined; a.history.push({ at: new Date(), type: 'PLAN_CANCEL', text: 'Planned discharge cancelled', by: req.user.name });
  await a.save(); res.json({ ok: true });
}));

// Final discharge: records the exact time, bed goes to "needs cleaning"
app.post('/api/admissions/:id/discharge', need(...NURSE_BOSS), ah(async (req, res) => {
  const before = await loadAdmission(req, ...NURSE_BOSS);
  const now = new Date();
  const a = await Admission.findOneAndUpdate({ _id: before._id, status: 'ADMITTED' },
    { $set: { status: 'DISCHARGED', dischargedAt: now }, $push: { history: { at: now, type: 'DISCHARGED', text: 'Discharged', by: req.user.name } } }, { returnDocument: 'after' });
  if (!a) throw new HttpError(409, 'Already discharged');
  await Bed.updateOne({ _id: a.bedId }, { $set: { status: 'NEEDS_CLEANING', note: '', noteAt: null } });
  const w = await whereIs(a);
  const stayDays = Math.max(1, Math.ceil((now - a.admittedAt) / 864e5));
  await C.notify({ roles: ['SUPERVISOR'], kind: 'CLEAN', title: 'Bed needs cleaning', body: `${w.label} — ${w.p.name} discharged at ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` });
  await C.audit(req.user, 'DISCHARGE', `${w.p.name} ${w.label}`);
  const out = { ok: true, dischargedAt: now, stayDays };
  if (req.user.role !== 'NURSE') out.estimatedBill = stayDays * (a.rate || 0);
  res.json(out);
}));

app.post('/api/admissions/:id/transfer', need('NURSE', 'SUPERVISOR', 'DIRECTOR', 'ACCOUNTS'), ah(async (req, res) => {
  const a = await loadAdmission(req, 'NURSE', 'SUPERVISOR', 'DIRECTOR', 'ACCOUNTS');
  const target = await Bed.findById(req.body.bedId).lean();
  if (!target) throw new HttpError(404, 'Bed not found');
  const old = await whereIs(a); const nr = await Room.findById(target.roomId).lean(); const settings = await C.getSettings();
  await C.assertGenderFits(nr, old.p && old.p.gender, a._id);   // a man and a woman never share a room
  const nb = await Bed.findOneAndUpdate({ _id: req.body.bedId, status: 'AVAILABLE' }, { $set: { status: 'OCCUPIED', note: '' } }, { returnDocument: 'after' });
  if (!nb) throw new HttpError(409, 'That bed is not available');
  a.bedId = nb._id; a.roomType = nr.type; a.rate = C.roomRate(nr, settings) || a.rate;
  const bn = await C.pickNurseForWard(nr.wardId);   // the nurse of the new block
  if (bn && id(bn.id) !== id(a.nurseId)) { a.nurseId = bn.id; a.history.push({ at: new Date(), type: 'NURSE', text: `Nurse ${bn.name} assigned (new block)`, by: req.user.name }); await C.notify({ userId: bn.id, title: 'Patient moved to your block', body: `${old.p.name} · ${roomLabel(nr, nb)}`, kind: 'ADMIT' }); }
  a.history.push({ at: new Date(), type: 'TRANSFER', text: `Moved ${old.label} → ${roomLabel(nr, nb)}`, by: req.user.name });
  await a.save();
  await Bed.updateOne({ _id: old.bed._id }, { $set: { status: 'NEEDS_CLEANING' } });
  await C.audit(req.user, 'TRANSFER', `${old.p.name}: ${old.label} -> ${roomLabel(nr, nb)}`);
  res.json({ ok: true });
}));
app.post('/api/admissions/:id/assign-nurse', need(...BOSS), ah(async (req, res) => {
  const a = await loadAdmission(req, ...BOSS);
  const n = (await C.nurseLoads()).find(x => id(x.id) === id(req.body.nurseId));
  if (!n) throw new HttpError(404, 'Nurse not found');
  if (n.load >= n.cap && id(a.nurseId) !== id(n.id)) throw new HttpError(409, `${n.name} already has ${n.cap} patients`);
  a.nurseId = n.id; a.history.push({ at: new Date(), type: 'NURSE', text: `Nurse ${n.name} assigned`, by: req.user.name }); await a.save();
  const w = await whereIs(a);
  await C.notify({ userId: n.id, kind: 'ADMIT', title: 'Patient assigned to you', body: `${w.p.name} · ${w.label}` });
  res.json({ ok: true });
}));
app.patch('/api/admissions/:id', need(...NURSE_BOSS), ah(async (req, res) => {
  const a = await loadAdmission(req, ...NURSE_BOSS);
  const { dietType, dietNotes } = req.body || {};
  if (dietType && M.DIETS.includes(dietType)) a.dietType = dietType;
  if (dietNotes != null) a.dietNotes = dietNotes;
  a.history.push({ at: new Date(), type: 'DIET', text: `Diet set to ${a.dietType}${a.dietNotes ? ' (' + a.dietNotes + ')' : ''}`, by: req.user.name });
  await a.save(); res.json({ ok: true });
}));
app.post('/api/admissions/:id/note', need(...NURSE_BOSS), ah(async (req, res) => {
  const a = await loadAdmission(req, ...NURSE_BOSS);
  const text = String(req.body.text || '').trim(); if (!text) throw new HttpError(400, 'Write a note');
  a.history.push({ at: new Date(), type: 'NOTE', text, by: req.user.name }); await a.save(); res.json({ ok: true });
}));

// ---------- today's discharge board ----------
app.get('/api/discharges/today', need(...FRONT, 'NURSE'), ah(async (req, res) => {
  const S = await C.snapshot(), today = dateStr(), start = startOfDay();
  const mine = req.user.role === 'NURSE';
  const planned = S.rows.filter(x => x.adm && x.adm.planned && x.adm.planned.date && x.adm.planned.date <= today && (!mine || id(x.adm.nurseId) === req.user.id))
    .map(x => ({ ...flat(x), overdue: x.adm.planned.date < today }));
  const slotOrder = { MORNING: 0, AFTERNOON: 1, EVENING: 2, NIGHT: 3 };
  planned.sort((a, b) => slotOrder[a.planned.slot] - slotOrder[b.planned.slot]);
  const doneList = await Admission.find({ status: 'DISCHARGED', dischargedAt: { $gte: start } }).sort('-dischargedAt').lean();
  const P = await Patient.find({ _id: { $in: doneList.map(a => a.patientId) } }).lean();
  const done = doneList.filter(a => !mine || id(a.nurseId) === req.user.id).map(a => ({ admissionId: a._id, name: (P.find(p => id(p._id) === id(a.patientId)) || {}).name, uhid: a.uhid, dischargedAt: a.dischargedAt, roomType: a.roomType }));
  const slots = { MORNING: 0, AFTERNOON: 0, EVENING: 0, NIGHT: 0 }; planned.forEach(p => slots[p.planned.slot]++);
  const freeNow = {}, willFree = {}; M.ROOM_TYPES.forEach(t => { freeNow[t] = 0; willFree[t] = 0; });
  S.rows.forEach(x => { if (x.bed.status === 'AVAILABLE') freeNow[x.room.type]++; });
  planned.forEach(p => willFree[p.location.type]++);
  res.json({ date: today, planned, done, slots, freeNow, willFree });
}));

// ---------- patient care rounds (room clean? washroom? meals? fan? light?) ----------
const CHECKS = {
  roomClean: ['HOUSEKEEPING', 'Room needs cleaning'], washroomClean: ['HOUSEKEEPING', 'Washroom needs cleaning'],
  fanWorking: ['MAINTENANCE', 'Fan not working'], lightWorking: ['MAINTENANCE', 'Light not working'],
  acWorking: ['MAINTENANCE', 'AC not working'], waterAvailable: ['MAINTENANCE', 'Water problem'],
  pestFree: ['HOUSEKEEPING', 'Pest control needed']
};
app.get('/api/care/rooms', need('CARE', ...BOSS), ah(async (_req, res) => {
  const S = await C.snapshot(), start = startOfDay();
  const rounds = await Round.find({ at: { $gte: new Date(Date.now() - 864e5) } }).sort('-at').lean();
  const map = new Map();
  S.rows.filter(x => x.adm && x.patient).forEach(x => {
    const k = id(x.room._id);
    if (!map.has(k)) map.set(k, { roomId: x.room._id, label: `Room ${x.room.roomNo}`, floor: x.floor.name, ward: x.ward.name, type: x.room.type, openTickets: S.ticketsByRoom[k] || 0, patients: [], lastRoundAt: (rounds.find(r => id(r.roomId) === k) || {}).at || null });
    map.get(k).patients.push({ admissionId: x.adm._id, name: x.patient.name, age: x.patient.age, bedNo: x.bed.bedNo, dietType: x.adm.dietType });
  });
  res.json([...map.values()].sort((a, b) => nat(a.floor, b.floor) || nat(a.label, b.label)));
}));
app.post('/api/care/rounds', need('CARE', ...BOSS), ah(async (req, res) => {
  const { roomId, meal, roomChecks = {}, patients = [], comment } = req.body || {};
  const room = await Room.findById(roomId).lean(); if (!room) throw new HttpError(404, 'Room not found');
  const label = `Room ${room.roomNo}`;
  const round = await Round.create({ roomId, roomLabel: label, meal, roomChecks, patients, comment, by: req.user.name, byId: req.user._id });
  let created = 0;
  const mk = async (key, category, title, extra = {}) => {
    if (await Ticket.findOne({ roomId, key, status: { $ne: 'RESOLVED' } })) return;
    await Ticket.create({ roomId, roomLabel: label, category, key, title: `${label}: ${title}`, text: extra.text || '', admissionId: extra.admissionId, raisedBy: req.user.name, raisedById: req.user._id });
    created++;
  };
  for (const [k, ok] of Object.entries(roomChecks)) if (ok === false && CHECKS[k]) await mk(k, CHECKS[k][0], CHECKS[k][1]);
  for (const p of patients) {
    if (p.mealServed === false) await mk(`meal-${p.admissionId}-${meal}`, 'MEAL', `${p.name} did not get ${String(meal || 'meal').toLowerCase()}`, { admissionId: p.admissionId });
    if (p.comment && String(p.comment).trim()) await mk(`cmt-${p.admissionId}-${Date.now()}`, 'OTHER', `${p.name}: ${String(p.comment).trim()}`, { admissionId: p.admissionId });
  }
  if (comment && String(comment).trim()) await mk(`room-cmt-${Date.now()}`, 'OTHER', String(comment).trim());
  if (created) await C.notify({ roles: ['SUPERVISOR'], kind: 'TICKET', title: `${created} new issue${created > 1 ? 's' : ''} in ${label}`, body: `Reported by ${req.user.name}` });
  res.json({ ok: true, ticketsCreated: created, roundId: round._id });
}));

// ---------- tickets (issues found during rounds) ----------
app.get('/api/tickets', need('CARE', ...BOSS), ah(async (req, res) => {
  const q = {}; if (req.query.status) q.status = req.query.status;
  if (req.user.role === 'CARE') q.raisedById = req.user._id;
  if (req.query.recent) q.$or = [{ status: { $ne: 'RESOLVED' } }, { resolvedAt: { $gte: startOfDay() } }];
  res.json(await Ticket.find(q).sort('-createdAt').limit(200).lean());
}));
app.post('/api/tickets', need('CARE', 'NURSE', ...BOSS), ah(async (req, res) => {
  const { roomId, category, title, text } = req.body || {};
  if (!title) throw new HttpError(400, 'Write the problem');
  const room = roomId && await Room.findById(roomId).lean();
  const t = await Ticket.create({ roomId, roomLabel: room ? `Room ${room.roomNo}` : '', category: ['HOUSEKEEPING', 'MAINTENANCE', 'MEAL', 'OTHER'].includes(category) ? category : 'OTHER', title, text, raisedBy: req.user.name, raisedById: req.user._id });
  await C.notify({ roles: ['SUPERVISOR'], kind: 'TICKET', title: 'New issue', body: title });
  res.json(t);
}));
app.patch('/api/tickets/:id', need(...BOSS), ah(async (req, res) => {
  const { status, resolution } = req.body || {};
  if (!['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(status)) throw new HttpError(400, 'Bad status');
  const $set = { status };
  if (status === 'RESOLVED') { $set.resolvedAt = new Date(); $set.resolvedBy = req.user.name; $set.resolution = resolution || ''; }
  await Ticket.updateOne({ _id: req.params.id }, { $set }); res.json({ ok: true });
}));

// the KIMS 2nd floor from the wall boards (Director). Safe to press twice.
app.post('/api/layout/floor2', need('DIRECTOR'), ah(async (req, res) => {
  const made = await require('./layout').applyFloor2();
  await C.audit(req.user, 'LOAD_LAYOUT', `Floor 2: ${made.rooms} rooms, ${made.beds} beds`);
  res.json(made);
}));

// ---------- meals ----------
app.get('/api/meals/preview', need(...BOSS), ah(async (_req, res) => {
  const { plates } = await meals.mealData();   // everyone gets the same food: 1 patient = 1 plate
  const byFloor = {}, byRoom = [];
  plates.forEach(r => { byFloor[r.floor.name] = (byFloor[r.floor.name] || 0) + 1; });
  const list = plates.map(r => ({ floor: r.floor.name, block: r.ward.name, bed: meals.bedLabel(r.room, r.bed), patient: r.patient.name, uhid: r.adm.uhid }));
  res.json({ total: plates.length, nil: 0, byDiet: { NORMAL: plates.length }, byFloor, list });
}));
app.get('/api/meals/export', need(...BOSS), ah(async (req, res) => {
  const pick = String(req.query.meal || 'all').toLowerCase();
  if (!['breakfast', 'lunch', 'dinner', 'all'].includes(pick)) throw new HttpError(400, 'meal must be breakfast, lunch, dinner or all');
  const buf = await meals.exportBuffer(pick);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=KIMS-meals-${pick}-${dateStr()}.xlsx`);
  res.send(Buffer.from(buf));
}));
// plates made and meals served, day by day (newest first). "Served" comes from the room rounds.
// Supervisor "Today Board": every room with its cleaning state, who is going home today, open problems, plates for today.
app.get('/api/board', need(...BOSS), ah(async (_req, res) => {
  const S = await C.snapshot(), today = dateStr(), start = startOfDay();
  const [tickets, rounds] = await Promise.all([Ticket.find({ status: { $ne: 'RESOLVED' } }).sort('createdAt').lean(), Round.find({ at: { $gte: start } }, 'roomId').lean()]);
  const checked = new Set(rounds.map(r => id(r.roomId)));
  const byRoom = {};
  tickets.forEach(t => { if (t.roomId) (byRoom[id(t.roomId)] = byRoom[id(t.roomId)] || []).push({ id: id(t._id), title: t.title, category: t.category, status: t.status, at: t.createdAt }); });
  const rooms = {};
  S.rows.forEach(x => {
    const rid = id(x.room._id);
    const r = rooms[rid] || (rooms[rid] = { roomId: rid, roomNo: x.room.roomNo, type: x.room.type, floor: x.floor.name, level: x.floor.level, ward: x.ward.name, beds: 0, patients: 0, free: 0, dirty: 0, cleaning: 0, repair: 0, going: [], people: [] });
    r.beds++;
    const st = x.bed.status;
    if (st === 'OCCUPIED') r.patients++; else if (st === 'AVAILABLE') r.free++; else if (st === 'NEEDS_CLEANING') r.dirty++; else if (st === 'CLEANING') r.cleaning++; else if (st === 'MAINTENANCE') r.repair++;
    if (x.adm) {
      r.people.push({ name: x.patient && x.patient.name, bedNo: x.bed.bedNo });
      if (x.adm.planned && x.adm.planned.date && x.adm.planned.date <= today) r.going.push({ name: x.patient && x.patient.name, bedNo: x.bed.bedNo, slot: x.adm.planned.slot });
    }
  });
  const list = Object.values(rooms).map(r => {
    const issues = byRoom[r.roomId] || [];
    const clean = r.dirty === 0 && r.cleaning === 0 && !issues.some(i => i.category === 'HOUSEKEEPING');
    return { ...r, issues, clean, checkedToday: checked.has(r.roomId), pendingClean: r.dirty + r.cleaning };
  }).sort((a, b) => (a.level - b.level) || nat(a.ward, b.ward) || nat(a.roomNo, b.roomNo));
  const plates = list.reduce((s, r) => s + r.patients, 0);
  res.json({
    plates, patientsToday: plates,
    goingHomeToday: list.reduce((s, r) => s + r.going.length, 0),
    roomsToClean: list.filter(r => r.pendingClean > 0).length,
    roomsNotChecked: list.filter(r => r.patients > 0 && !r.checkedToday).length,
    openIssues: tickets.length,
    broken: tickets.filter(t => t.category === 'MAINTENANCE').length,
    rooms: list
  });
}));
app.get('/api/meals/history', need(...BOSS), ah(async (req, res) => {
  const days = Math.min(Math.max(+req.query.days || 7, 1), 30);
  const from = startOfDay(new Date(Date.now() - (days - 1) * 864e5));
  const [files, rounds] = await Promise.all([
    MealFile.find({ at: { $gte: from } }, 'day meal plates auto at').sort('at').lean(),
    Round.find({ at: { $gte: from } }, 'meal patients at').lean()
  ]);
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = startOfDay(new Date(Date.now() - i * 864e5)), e = new Date(d.getTime() + 864e5), day = dateStr(d);
    const row = { date: day, meals: {} };
    for (const m of ['breakfast', 'lunch', 'dinner']) {
      const f = files.filter(x => x.day === day && x.meal === m).sort((a, b) => (b.auto ? 1 : 0) - (a.auto ? 1 : 0))[0];
      const served = new Set(), missed = new Set();
      rounds.filter(r => r.at >= d && r.at < e && String(r.meal || '').toLowerCase() === m).forEach(r => (r.patients || []).forEach(p => {
        const key = String(p.admissionId || p.name);
        if (p.mealServed === true) served.add(key); else if (p.mealServed === false) missed.add(key);
      }));
      served.forEach(k => missed.delete(k));
      row.meals[m] = { plates: f ? f.plates : null, served: served.size, notServed: missed.size };
    }
    out.push(row);
  }
  res.json(out);
}));
app.get('/api/meals/link', need(...BOSS), ah(async (req, res) => {
  const t = jwt.sign({ uid: req.user.id, dl: true }, JWT_SECRET, { expiresIn: '3m' });
  let p;
  if (req.query.fileId) {
    if (!/^[a-f0-9]{24}$/.test(String(req.query.fileId))) throw new HttpError(400, 'Bad file');
    p = `/api/meals/files/${req.query.fileId}?t=${t}`;
  } else {
    const pick = String(req.query.meal || 'all').toLowerCase();
    if (!['breakfast', 'lunch', 'dinner', 'all'].includes(pick)) throw new HttpError(400, 'Bad meal');
    p = `/api/meals/export?meal=${pick}&t=${t}`;
  }
  res.json({ path: p });
}));
app.get('/api/meals/files', need(...BOSS), ah(async (_req, res) => {
  await meals.ensureTodayFiles();   // makes today's breakfast / lunch / dinner sheet once its time has passed
  res.json(await MealFile.find({}, '-data').sort('-at').limit(30).lean());
}));
app.post('/api/meals/generate', need(...BOSS), ah(async (req, res) => {
  const pick = String(req.body.meal || 'all').toLowerCase();
  if (!['breakfast', 'lunch', 'dinner', 'all'].includes(pick)) throw new HttpError(400, 'Bad meal');
  res.json(await meals.generateMealFile(pick, false));
}));
app.get('/api/meals/files/:id', need(...BOSS), ah(async (req, res) => {
  const f = await MealFile.findById(req.params.id);
  if (!f || !f.data) throw new HttpError(404, 'File not found');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=${f.name}`);
  res.send(Buffer.from(f.data));
}));
// Optional: on Vercel Pro you can call this from a Vercel Cron job (see README). Needs CRON_SECRET.
app.get('/api/cron/meals', ah(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Not allowed');
  res.json(await meals.ensureTodayFiles());
}));

// ---------- dashboards ----------
app.get('/api/overview', need(...FRONT), ah(async (req, res) => {
  const S = await C.snapshot(), settings = await C.getSettings(), today = dateStr(), start = startOfDay();
  const total = { total: 0, AVAILABLE: 0, OCCUPIED: 0, NEEDS_CLEANING: 0, CLEANING: 0, MAINTENANCE: 0 };
  const byFloor = {}, byType = {}; M.ROOM_TYPES.forEach(t => byType[t] = { total: 0, free: 0 });
  let revenueToday = 0, plannedToday = 0;
  S.rows.forEach(x => {
    total.total++; total[x.bed.status]++;
    const f = byFloor[x.floor.name] || (byFloor[x.floor.name] = { name: x.floor.name, total: 0, AVAILABLE: 0, OCCUPIED: 0, NEEDS_CLEANING: 0, CLEANING: 0, MAINTENANCE: 0 });
    f.total++; f[x.bed.status]++; byType[x.room.type].total++; if (x.bed.status === 'AVAILABLE') byType[x.room.type].free++;
    if (x.adm) { revenueToday += x.adm.rate || 0; if (x.adm.planned && x.adm.planned.date && x.adm.planned.date <= today) plannedToday++; }
  });
  const weekAgo = new Date(Date.now() - 7 * 864e5);
  const [adm7, dis7, tickets, rounds, nurses, disMonth] = await Promise.all([
    Admission.find({ admittedAt: { $gte: startOfDay(weekAgo) } }, 'admittedAt').lean(),
    Admission.find({ dischargedAt: { $gte: startOfDay(weekAgo) } }, 'dischargedAt').lean(),
    Ticket.find({ status: { $ne: 'RESOLVED' } }, 'category createdAt status').lean(),
    Round.find({ at: { $gte: weekAgo } }, 'patients').lean(), C.nurseLoads(),
    Admission.find({ dischargedAt: { $gte: new Date(Date.now() - 30 * 864e5) } }, 'admittedAt dischargedAt').lean()
  ]);
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = startOfDay(new Date(Date.now() - i * 864e5)), e = new Date(d.getTime() + 864e5);
    week.push({ date: dateStr(d), admitted: adm7.filter(a => a.admittedAt >= d && a.admittedAt < e).length, discharged: dis7.filter(a => a.dischargedAt >= d && a.dischargedAt < e).length });
  }
  const ratings = []; rounds.forEach(r => r.patients.forEach(p => { if (p.satisfaction) ratings.push(p.satisfaction); }));
  const tk = { HOUSEKEEPING: 0, MAINTENANCE: 0, MEAL: 0, OTHER: 0 }; tickets.forEach(t => tk[t.category]++);
  const out = {
    total, occupancyPct: total.total ? Math.round(100 * total.OCCUPIED / total.total) : 0, byFloor: Object.values(byFloor), byType,
    admittedToday: adm7.filter(a => a.admittedAt >= start).length, dischargedToday: dis7.filter(a => a.dischargedAt >= start).length, plannedToday,
    week, openTickets: tickets.length, ticketsByCategory: tk, nurses,
    satisfaction: ratings.length ? +(ratings.reduce((s, n) => s + n, 0) / ratings.length).toFixed(1) : null, ratingCount: ratings.length,
    avgStayDays: disMonth.length ? +(disMonth.reduce((s, a) => s + (a.dischargedAt - a.admittedAt) / 864e5, 0) / disMonth.length).toFixed(1) : null
  };
  if (['DIRECTOR', 'ACCOUNTS'].includes(req.user.role)) out.revenueToday = revenueToday;
  res.json(out);
}));
app.get('/api/notifications', need(), ah(async (req, res) => {
  res.json(await Notification.find({ $or: [{ userId: req.user._id }, { roles: req.user.role }] }).sort('-at').limit(30).lean());
}));
app.get('/api/audit', need('DIRECTOR'), ah(async (_req, res) => res.json(await Audit.find().sort('-at').limit(120).lean())));

// ---------- errors ----------
app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API' }));
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.code).json({ error: err.message });
  if (err && err.name === 'CastError') return res.status(400).json({ error: 'Bad id' });
  console.error(err); res.status(500).json({ error: 'Server error' });
});

module.exports = app;
