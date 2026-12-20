// models.js — all MongoDB collections (Mongoose)
const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const oid = Schema.Types.ObjectId;

const ROLES = ['DIRECTOR', 'ACCOUNTS', 'SUPERVISOR', 'NURSE', 'CARE'];
const ROOM_TYPES = ['SINGLE', 'DOUBLE', 'TRIPLE', 'WARD'];
const DIETS = ['NORMAL', 'DIABETIC', 'SOFT', 'LIQUID', 'LOW_SALT', 'NPO'];
const BED_STATUS = ['AVAILABLE', 'OCCUPIED', 'NEEDS_CLEANING', 'CLEANING', 'MAINTENANCE'];

const User = model('User', new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true },
  role: { type: String, enum: ROLES, required: true },
  phone: String,
  salt: String, hash: String,
  active: { type: Boolean, default: true },
  failCount: { type: Number, default: 0 }, lockUntil: Date,   // wrong-password lock
  createdAt: { type: Date, default: Date.now }
}));

const Floor = model('Floor', new Schema({ name: { type: String, unique: true }, level: Number }));
// a block/ward name only has to be unique on its floor (every floor can have "Block A" and "Block B")
const wardSchema = new Schema({ floorId: oid, name: String, nurseIds: [oid] });   // nurseIds = the nurses on duty in this block/board
wardSchema.index({ floorId: 1, name: 1 }, { unique: true });
const Ward = model('Ward', wardSchema);
const Room = model('Room', new Schema({
  floorId: oid, wardId: oid, roomNo: String,
  type: { type: String, enum: ROOM_TYPES },
  capacity: Number,                         // = number of beds. Follows the beds: 1 SINGLE, 2 DOUBLE, 3 TRIPLE, more = general ward
  general: Boolean,                         // true = general ward (stays a ward even with few beds)
  rate: Number                              // price per bed per day for THIS room (empty = use the default for its type)
}));
const Bed = model('Bed', (() => {
  const s = new Schema({
    roomId: oid, wardId: oid, floorId: oid, bedNo: String,
    status: { type: String, enum: BED_STATUS, default: 'AVAILABLE' },
    note: { type: String, default: '' }, noteAt: Date
  });
  s.index({ roomId: 1, bedNo: 1 }, { unique: true });
  return s;
})());

const Doctor = model('Doctor', new Schema({ name: { type: String, unique: true }, speciality: String }));

const Patient = model('Patient', new Schema({
  uhid: { type: String, unique: true },     // unique hospital number, e.g. KIMS26-000123
  name: String, age: Number, gender: String, phone: String, address: String,
  createdAt: { type: Date, default: Date.now }
}));

const Admission = model('Admission', new Schema({
  patientId: oid, uhid: String, bedId: oid,
  roomType: String, rate: Number,           // rate per day when admitted
  doctorName: String, diagnosis: String,
  dietType: { type: String, default: 'NORMAL' }, dietNotes: { type: String, default: '' },
  attendant: { name: String, phone: String, relation: String },   // who came with the patient
  nurseId: oid,
  admittedAt: { type: Date, default: Date.now },
  planned: { date: String, slot: String, time: String, note: String, byName: String, at: Date },
  dischargedAt: Date,
  status: { type: String, enum: ['ADMITTED', 'DISCHARGED'], default: 'ADMITTED' },
  history: [{ at: Date, type: { type: String }, text: String, by: String, _id: false }],
  createdBy: String
}));

const Ticket = model('Ticket', new Schema({
  roomId: oid, bedId: oid, admissionId: oid, roomLabel: String,
  category: { type: String, enum: ['HOUSEKEEPING', 'MAINTENANCE', 'MEAL', 'OTHER'] },
  key: String,                              // e.g. washroomClean (used to avoid duplicates)
  title: String, text: String,
  status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED'], default: 'OPEN' },
  raisedBy: String, raisedById: oid, createdAt: { type: Date, default: Date.now },
  resolvedAt: Date, resolvedBy: String, resolution: String
}));

const Round = model('Round', new Schema({
  roomId: oid, roomLabel: String, meal: String,
  roomChecks: Schema.Types.Mixed,           // {roomClean:true, washroomClean:false, ...}
  patients: [{ admissionId: oid, name: String, mealServed: Boolean, satisfaction: Number, comment: String, _id: false }],
  comment: String, by: String, byId: oid, at: { type: Date, default: Date.now }
}));

const Notification = model('Notification', new Schema({
  roles: [String], userId: oid, title: String, body: String, kind: String,
  at: { type: Date, default: Date.now }
}));
const Audit = model('Audit', new Schema({ at: { type: Date, default: Date.now }, user: String, action: String, detail: String }));
const MealFile = model('MealFile', new Schema({
  name: String, meal: String, plates: Number, auto: Boolean, day: String, data: Buffer, at: { type: Date, default: Date.now }
}));
const Counter = model('Counter', new Schema({ key: { type: String, unique: true }, seq: { type: Number, default: 0 } }));
const Setting = model('Setting', new Schema({
  key: { type: String, unique: true },
  rates: { SINGLE: { type: Number, default: 4000 }, DOUBLE: { type: Number, default: 2500 }, TRIPLE: { type: Number, default: 1800 }, WARD: { type: Number, default: 900 } },
  nurseCap: { type: Number, default: 9 }
}));

module.exports = {
  mongoose, ROLES, ROOM_TYPES, DIETS, BED_STATUS,
  User, Floor, Ward, Room, Bed, Doctor, Patient, Admission, Ticket, Round, Notification, Audit, MealFile, Counter, Setting
};
