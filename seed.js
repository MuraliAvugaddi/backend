// seed.js — sample data so the dashboards are not empty on first run (runs only when the database is empty)
// Names, rates and rooms are SAMPLES. The Health Director can change them from the dashboard.
const M = require('./models');
const C = require('./core');
const { User, Floor, Ward, Room, Bed, Doctor, Patient, Admission, Ticket, Round } = M;

async function seedDemo() {
  if (await User.countDocuments() > 0) return false;
  console.log('Creating sample data…');
  await C.getSettings();

  // staff accounts
  const users = [
    ['director', 'Health Director', 'DIRECTOR', 'director123'], ['accounts', 'Anitha (Accounts)', 'ACCOUNTS', 'accounts123'],
    ['supervisor', 'Suresh (Supervisor)', 'SUPERVISOR', 'super123'], ['care', 'Ravi (Patient Care)', 'CARE', 'care123'],
    ['nurse1', 'Priya', 'NURSE', 'nurse123'], ['nurse2', 'Lakshmi', 'NURSE', 'nurse123'],
    ['nurse3', 'Divya', 'NURSE', 'nurse123'], ['nurse4', 'Sunitha', 'NURSE', 'nurse123']
  ];
  for (const [username, name, role, password] of users) await C.createUser({ username, name, role, password, phone: '9' + Math.floor(100000000 + Math.random() * 899999999) });
  const sup = await User.findOne({ role: 'SUPERVISOR' }), actor = { name: 'System' };

  await Doctor.insertMany([['Dr. Rao', 'General Medicine'], ['Dr. Prasad', 'Orthopaedics'], ['Dr. Meena', 'Cardiology'], ['Dr. Sridevi', 'Gynaecology'], ['Dr. Kiran', 'Surgery']]
    .map(([name, speciality]) => ({ name, speciality })));

  // structure: Floor -> Ward -> Rooms -> Beds
  const mk = async (floorName, level, wardName, rooms) => {
    const f = await Floor.findOne({ name: floorName }) || await Floor.create({ name: floorName, level });
    const w = await Ward.create({ floorId: f._id, name: wardName });
    for (const [roomNo, type, cap] of rooms) {
      const r = await Room.create({ floorId: f._id, wardId: w._id, roomNo, type, capacity: cap });
      await Bed.insertMany(Array.from({ length: cap }, (_, i) => ({ roomId: r._id, wardId: w._id, floorId: f._id, bedNo: type === 'WARD' ? String(i + 1) : 'ABC'[i] })));
    }
  };
  await mk('Floor 1', 1, 'General Ward', [['G1', 'WARD', 10], ['G2', 'WARD', 12]]);
  await mk('Floor 2', 2, 'Ward B', [['201', 'TRIPLE', 3], ['202', 'TRIPLE', 3], ['203', 'TRIPLE', 3], ['204', 'DOUBLE', 2], ['205', 'DOUBLE', 2], ['206', 'DOUBLE', 2]]);
  await mk('Floor 3', 3, 'Private Wing', [['301', 'SINGLE', 1], ['302', 'SINGLE', 1], ['303', 'SINGLE', 1], ['304', 'SINGLE', 1], ['305', 'DOUBLE', 2], ['306', 'DOUBLE', 2]]);

  // the nurse of each block / board
  const nn = async u => (await User.findOne({ username: u }))._id;
  const setNurses = async (name, list) => Ward.updateOne({ name }, { $set: { nurseIds: await Promise.all(list.map(nn)) } });
  await setNurses('General Ward', ['nurse1', 'nurse2']); await setNurses('Ward B', ['nurse3']); await setNurses('Private Wing', ['nurse4']);

  const bedOf = async (roomNo, bedNo) => { const r = await Room.findOne({ roomNo }); return Bed.findOne({ roomId: r._id, bedNo }); };
  // [room, bed, name, age, gender, doctor, diagnosis, diet, notes, daysAgo, attendant, relation]
  const P = [
    ['G1', '1', 'Ramesh Kumar', 58, 'Male', 'Dr. Rao', 'Type 2 diabetes', 'DIABETIC', 'No sugar', 3, 'Suma', 'Wife'],
    ['G1', '2', 'Appa Rao', 66, 'Male', 'Dr. Rao', 'Pneumonia', 'SOFT', '', 2, 'Gopi', 'Son'],
    ['G1', '3', 'Suresh Babu', 45, 'Male', 'Dr. Prasad', 'Fracture - leg', 'NORMAL', '', 5, 'Raju', 'Brother'],
    ['G1', '4', 'Narayana', 52, 'Male', 'Dr. Kiran', 'Hernia surgery', 'LIQUID', '', 1, 'Lalitha', 'Wife'],
    ['G1', '5', 'Satyam', 61, 'Male', 'Dr. Meena', 'Heart failure', 'LOW_SALT', 'No pickles', 4, 'Kishore', 'Son'],
    ['G1', '6', 'Mohan Rao', 49, 'Male', 'Dr. Rao', 'Kidney stone', 'NORMAL', 'Allergic to peanuts', 2, 'Vani', 'Wife'],
    ['G2', '1', 'Parvathi', 70, 'Female', 'Dr. Rao', 'Fever, weakness', 'SOFT', '', 1, 'Ravi', 'Son'],
    ['G2', '2', 'Saroja', 55, 'Female', 'Dr. Sridevi', 'Gynae review', 'NORMAL', '', 2, 'Kumar', 'Husband'],
    ['201', 'A', 'Lakshmi Devi', 64, 'Female', 'Dr. Rao', 'Pneumonia', 'SOFT', '', 2, 'Madhavi', 'Daughter'],
    ['203', 'A', 'Venkata Rao', 71, 'Male', 'Dr. Meena', 'Heart failure', 'LOW_SALT', '', 4, 'Srinu', 'Son'],
    ['202', 'A', 'Kavya Sri', 28, 'Female', 'Dr. Sridevi', 'Delivery', 'NORMAL', '', 1, 'Naresh', 'Husband'],
    ['202', 'B', 'Bharathi', 31, 'Female', 'Dr. Sridevi', 'Delivery', 'NORMAL', '', 1, 'Mani', 'Husband'],
    ['204', 'B', 'Anitha Reddy', 33, 'Female', 'Dr. Kiran', 'Post surgery', 'LIQUID', '', 1, 'Prasad', 'Husband'],
    ['205', 'A', 'Rajesh', 40, 'Male', 'Dr. Prasad', 'Knee surgery', 'NORMAL', '', 3, 'Sunil', 'Friend'],
    ['301', 'A', 'Padma Latha', 60, 'Female', 'Dr. Meena', 'Hypertension', 'LOW_SALT', '', 1, 'Raghu', 'Son'],
    ['302', 'A', 'Srinivas M', 39, 'Male', 'Dr. Kiran', 'Appendix surgery', 'NORMAL', '', 0, 'Geeta', 'Wife'],
    ['305', 'A', 'Harika', 26, 'Female', 'Dr. Rao', 'Dengue', 'SOFT', '', 2, 'Mother', 'Mother']
  ];
  for (const [room, bedNo, name, age, gender, doctorName, diagnosis, dietType, dietNotes, daysAgo, an, rel] of P) {
    const bed = await bedOf(room, bedNo);
    await C.createAdmission({
      patient: { name, age, gender, phone: '9' + Math.floor(100000000 + Math.random() * 899999999), address: 'Visakhapatnam' },
      doctorName, diagnosis, dietType, dietNotes, bedId: bed._id,
      attendant: { name: an, phone: '8' + Math.floor(100000000 + Math.random() * 899999999), relation: rel },
      admittedAt: new Date(Date.now() - daysAgo * 864e5 - Math.floor(Math.random() * 5) * 36e5)
    }, actor);
  }

  // doctor rounds said: these go home today
  const today = C.dateStr();
  const plan = [['Ramesh Kumar', 'MORNING', '11:00'], ['Appa Rao', 'AFTERNOON', ''], ['Venkata Rao', 'EVENING', '6 PM'], ['Anitha Reddy', 'NIGHT', '']];
  for (const [name, slot, time] of plan) {
    const p = await Patient.findOne({ name });
    await Admission.updateOne({ patientId: p._id, status: 'ADMITTED' }, { $set: { planned: { date: today, slot, time, note: 'Doctor advised in morning round', byName: 'Priya', at: new Date() } } });
  }

  // a few beds that are not ready, with comments
  const setBed = async (room, bedNo, status, note) => { const b = await bedOf(room, bedNo); await Bed.updateOne({ _id: b._id }, { $set: { status, note, noteAt: new Date() } }); };
  await setBed('303', 'A', 'NEEDS_CLEANING', 'Washroom not clean');
  await setBed('304', 'A', 'CLEANING', 'Floor mopping in progress');
  await setBed('206', 'A', 'MAINTENANCE', 'AC not working');
  await setBed('206', 'B', 'MAINTENANCE', 'AC not working');

  // a care round + tickets so the supervisor board has something
  const care = await User.findOne({ role: 'CARE' }), room201 = await Room.findOne({ roomNo: '201' }), room205 = await Room.findOne({ roomNo: '205' });
  await Ticket.create({ roomId: room201._id, roomLabel: 'Room 201', category: 'MAINTENANCE', key: 'fanWorking', title: 'Room 201: Fan not working', raisedBy: care.name, raisedById: care._id, createdAt: new Date(Date.now() - 40 * 60000) });
  await Ticket.create({ roomId: room205._id, roomLabel: 'Room 205', category: 'HOUSEKEEPING', key: 'washroomClean', title: 'Room 205: Washroom needs cleaning', raisedBy: care.name, raisedById: care._id, createdAt: new Date(Date.now() - 12 * 60000) });
  const a201 = await Admission.find({ status: 'ADMITTED' }).lean();
  await Round.create({ roomId: room201._id, roomLabel: 'Room 201', meal: 'Lunch', roomChecks: { roomClean: true, washroomClean: true, fanWorking: false, lightWorking: true, acWorking: true, waterAvailable: true },
    patients: [{ name: 'Lakshmi Devi', mealServed: true, satisfaction: 4 }, { name: 'Venkata Rao', mealServed: true, satisfaction: 5 }], by: care.name, byId: care._id, at: new Date(Date.now() - 45 * 60000) });
  await C.notify({ roles: ['SUPERVISOR'], kind: 'TICKET', title: '2 new issues found in rounds', body: 'Room 201 fan, Room 205 washroom' });
  console.log('Sample data ready. Logins: director/director123, accounts/accounts123, supervisor/super123, care/care123, nurse1/nurse123');
  return true;
}

// Real go-live: only the Health Director login + default settings. The Director then adds floors, rooms, doctors and staff in the app.
async function seedInit({ username = 'director', name = 'Health Director', password }) {
  if (!password || String(password).length < 8) throw new Error('Password must be at least 8 characters');
  if (await User.countDocuments() > 0) return false;
  await C.getSettings();
  await C.createUser({ username, name, role: 'DIRECTOR', password: String(password) });
  return true;
}

module.exports = seedDemo;
module.exports.seedDemo = seedDemo;
module.exports.seedInit = seedInit;
