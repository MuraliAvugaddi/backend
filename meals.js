// meals.js — builds the meal Excel (floor-wise + room-wise) and saves the automatic daily sheets
const ExcelJS = require('exceljs');
const { snapshot, dateStr } = require('./core');
const { MealFile } = require('./models');

const TEAL = 'FF0C6C90', LIGHT = 'FFE3F1F6', RED = 'FFBE2A4F';
const MEALS = ['Breakfast', 'Lunch', 'Dinner'];
const TYPE_NAME = { SINGLE: 'Single', DOUBLE: '2 Sharing', TRIPLE: '3 Sharing', WARD: 'General Ward' };

// the label printed on the hospital boards: 202A (sharing), 215 (single), F-3 (ward bed)
function bedLabel(room, bed) {
  if (room.capacity <= 1) return String(room.roomNo);
  const general = room.general === true || (room.general === undefined && room.type === 'WARD');
  return general ? `${room.roomNo}-${bed.bedNo}` : `${room.roomNo}${bed.bedNo}`;
}
const nat = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

async function mealData() {
  const S = await snapshot();
  const all = S.rows.filter(r => r.adm && r.patient).sort((a, b) => nat(a.floor.name, b.floor.name) || nat(a.ward.name, b.ward.name) || nat(a.room.roomNo, b.room.roomNo) || nat(a.bed.bedNo, b.bed.bedNo));
  return { plates: all, npo: [] };   // everyone gets the same food: 1 admitted patient = 1 plate
}
function headerRow(ws, row) {
  const r = ws.getRow(row);
  r.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } }; c.alignment = { vertical: 'middle' }; });
}
function titleRow(ws, text, cols) {
  ws.mergeCells(1, 1, 1, cols);
  const c = ws.getCell(1, 1); c.value = text; c.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RED } }; ws.getRow(1).height = 26; c.alignment = { vertical: 'middle' };
}

async function buildWorkbook(mealPick) {
  const meals = mealPick === 'all' ? MEALS : [mealPick[0].toUpperCase() + mealPick.slice(1)];
  const { plates, npo } = await mealData();
  const when = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const title = `KIMS ICON HOSPITAL — Meal list — ${meals.join(' + ')} — ${when}`;
  const wb = new ExcelJS.Workbook(); wb.creator = 'KIMS Icon HMS';

  // 1) Summary — how much to cook
  const sum = wb.addWorksheet('Summary');
  sum.columns = [{ width: 30 }, { width: 14 }];
  titleRow(sum, title, 2);
  sum.addRow(['Floor', 'Plates per meal']); headerRow(sum, 2);
  const cnt = {}; plates.forEach(r => cnt[r.floor.name] = (cnt[r.floor.name] || 0) + 1);
  Object.entries(cnt).forEach(([k, v]) => sum.addRow([k, v]));
  const t = sum.addRow(['TOTAL PLATES (per meal)', plates.length]); t.font = { bold: true };
  sum.addRow([]);
  sum.addRow(['Meals in this file', meals.join(', ')]);

  // 2) Floor-wise — grouped by floor, subtotal per floor
  const fw = wb.addWorksheet('Floor-wise');
  fw.columns = [{ width: 18 }, { width: 12 }, { width: 14 }, { width: 30 }, { width: 16 }, { width: 10 }];
  titleRow(fw, title, 6);
  const floors = [...new Set(plates.map(r => r.floor.name))];
  floors.forEach(fname => {
    const rows = plates.filter(r => r.floor.name === fname);
    const h = fw.addRow([`${fname} — ${rows.length} plates`]); fw.mergeCells(h.number, 1, h.number, 6);
    h.font = { bold: true, size: 12 }; h.eachCell(c => c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } });
    fw.addRow(['Block', 'Room / Bed', 'Type', 'Patient name', 'UHID', 'Served ✓']); headerRow(fw, fw.lastRow.number);
    rows.forEach(r => fw.addRow([r.ward.name, bedLabel(r.room, r.bed), TYPE_NAME[r.room.type], r.patient.name, r.adm.uhid, '']));
    const s = fw.addRow([`${fname} total: ${rows.length} plates`]); fw.mergeCells(s.number, 1, s.number, 6); s.font = { bold: true, italic: true };
    fw.addRow([]);
  });

  // 3) Room-wise — one line per room
  const rw = wb.addWorksheet('Room-wise');
  rw.columns = [{ width: 12 }, { width: 18 }, { width: 9 }, { width: 14 }, { width: 10 }, { width: 60 }];
  titleRow(rw, title, 6);
  rw.addRow(['Floor', 'Block', 'Room', 'Type', 'Plates', 'Patients']); headerRow(rw, 2);
  const byRoom = new Map();
  plates.forEach(r => { const k = String(r.room._id); if (!byRoom.has(k)) byRoom.set(k, []); byRoom.get(k).push(r); });
  byRoom.forEach(rows => {
    const r0 = rows[0];
    rw.addRow([r0.floor.name, r0.ward.name, r0.room.roomNo, TYPE_NAME[r0.room.type], rows.length,
      rows.map(r => `${bedLabel(r.room, r.bed)}: ${r.patient.name}`).join(', ')]);
  });

  // 4) One sheet per meal — plate-wise list used while serving
  meals.forEach(m => {
    const ws = wb.addWorksheet(m);
    ws.columns = [{ width: 12 }, { width: 18 }, { width: 12 }, { width: 32 }, { width: 16 }, { width: 10 }];
    titleRow(ws, `${m} — ${when}`, 6);
    ws.addRow(['Floor', 'Block', 'Room / Bed', 'Patient name', 'UHID', 'Served ✓']); headerRow(ws, 2);
    plates.forEach(r => ws.addRow([r.floor.name, r.ward.name, bedLabel(r.room, r.bed), r.patient.name, r.adm.uhid, '']));
    ws.views = [{ state: 'frozen', ySplit: 2 }];
  });
  return { wb, plates: plates.length };
}

// Printable list (HTML): floor > room > bed > patient name + a tick box. Open it and press Print.
const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function exportBuffer(mealPick) {
  const { wb } = await buildWorkbook(mealPick);
  return wb.xlsx.writeBuffer();
}

// ---------- everybody who is in hospital now: floor -> block -> room/bed -> patient ----------
async function patientRows() {
  const { plates } = await mealData();   // already sorted floor / block / room / bed
  return plates.map(r => ({
    admissionId: String(r.adm._id), floor: r.floor.name, block: r.ward.name, bed: bedLabel(r.room, r.bed), roomType: TYPE_NAME[r.room.type],
    patient: r.patient.name, age: r.patient.age, gender: r.patient.gender, uhid: r.adm.uhid,
    doctor: r.adm.doctorName || '', nurse: r.nurse ? r.nurse.name : '', admittedAt: r.adm.admittedAt,
    goingHome: r.adm.planned && r.adm.planned.date ? `${r.adm.planned.date} ${r.adm.planned.slot || ''}`.trim() : ''
  }));
}

async function patientsBuffer() {
  const rows = await patientRows();
  const wb = new ExcelJS.Workbook(); wb.creator = 'KIMS Icon Care Manager';
  const when = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const ws = wb.addWorksheet('Patients in hospital');
  ws.columns = [{ width: 6 }, { width: 12 }, { width: 18 }, { width: 12 }, { width: 14 }, { width: 30 }, { width: 10 }, { width: 16 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }];
  titleRow(ws, `Patients in hospital — ${rows.length} — ${when}`, 12);
  ws.addRow(['S.No', 'Floor', 'Block', 'Room / Bed', 'Room type', 'Patient name', 'Age / Sex', 'UHID', 'Doctor', 'Nurse', 'Admitted on', 'Going home']); headerRow(ws, 2);
  rows.forEach((r, i) => ws.addRow([i + 1, r.floor, r.block, r.bed, r.roomType, r.patient, `${r.age || ''} ${String(r.gender || '')[0] || ''}`.trim(), r.uhid, r.doctor, r.nurse || 'not assigned',
    r.admittedAt ? new Date(r.admittedAt).toLocaleDateString('en-IN') : '', r.goingHome]));
  ws.views = [{ state: 'frozen', ySplit: 2 }];
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: 12 } };
  const sm = wb.addWorksheet('By floor'); sm.columns = [{ width: 16 }, { width: 20 }, { width: 12 }];
  titleRow(sm, 'Patients by floor and block', 3);
  sm.addRow(['Floor', 'Block', 'Patients']); headerRow(sm, 2);
  const cnt = new Map(); rows.forEach(r => { const k = `${r.floor}|${r.block}`; cnt.set(k, (cnt.get(k) || 0) + 1); });
  cnt.forEach((n, k) => { const [f, b] = k.split('|'); sm.addRow([f, b, n]); });
  const t = sm.addRow(['TOTAL', '', rows.length]); t.font = { bold: true };
  return wb.xlsx.writeBuffer();
}

// Saves the sheet inside MongoDB (Vercel has no permanent disk), so the supervisor can open "Auto sheets" and download it.
async function generateMealFile(mealPick, auto) {
  const { wb, plates } = await buildWorkbook(mealPick);
  const data = Buffer.from(await wb.xlsx.writeBuffer());
  const day = dateStr();
  const name = `KIMS-${mealPick}-${day}${auto ? '' : '-' + Date.now().toString().slice(-5)}.xlsx`;
  if (auto) {   // one auto sheet per meal per day, even if two requests arrive together
    const r = await MealFile.updateOne({ day, meal: mealPick, auto: true }, { $setOnInsert: { name, plates, data, at: new Date() } }, { upsert: true });
    return r.upsertedCount ? { name, meal: mealPick, plates } : null;
  }
  const f = await MealFile.create({ name, meal: mealPick, plates, auto: false, day, data });
  return { _id: f._id, name, meal: mealPick, plates, auto: false, at: f.at };
}

// Automatic sheets: breakfast 5:30, lunch 10:30, dinner 16:30 (hospital time).
// Vercel has no always-running server, so a sheet is made the first time anyone opens "Meals" after that time
// (or by a Vercel Cron job on the Pro plan — see README). Old sheets are removed after 30 days.
const SCHEDULE = [['breakfast', 5, 30], ['lunch', 10, 30], ['dinner', 16, 30]];
async function ensureTodayFiles() {
  const now = new Date(), day = dateStr(now), made = [];
  for (const [meal, h, mi] of SCHEDULE) {
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + mi) continue;
    if (await MealFile.exists({ day, meal, auto: true })) continue;
    const f = await generateMealFile(meal, true);
    if (f) made.push(f.name);
  }
  await MealFile.deleteMany({ at: { $lt: new Date(Date.now() - 30 * 864e5) } });
  return { made };
}

module.exports = {
  bedLabel, patientRows, patientsBuffer, exportBuffer, generateMealFile, ensureTodayFiles, mealData };
