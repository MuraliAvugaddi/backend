// layout.js — the KIMS Icon 2nd floor, built from the photos of the boards on the wall.
//
//   Floor 2 -> boards (blocks):   Rooms 1 (201-205) · Rooms 2 (206-209, 220) · Rooms 3 (210-219)
//                                 B Ward · C Ward · D Ward · E Ward · F Ward · G Ward
//
// "206 A / 206 B" = room 206 with beds A and B (2 sharing). "204 A/B/C" = 3 sharing. A single number = single room.
// Wards are general wards: one big room per ward, bed numbers like the board (B-2 … B-11, F-1 … F-10, G-1 … G-12).
// Safe to run again: whatever already exists is skipped.
const { Floor, Ward, Room, Bed } = require('./models');

// [roomNo, beds]   beds = 'AB' | 'ABC' | 'A' (a single room has one bed, called A)
const BOARDS = [
  ['Rooms 1 (201-205)', [['201', 'AB'], ['202', 'AB'], ['203', 'AB'], ['204', 'ABC'], ['205', 'AB']]],
  ['Rooms 2 (206-209, 220)', [['206', 'AB'], ['207', 'AB'], ['208', 'AB'], ['209', 'A'], ['220', 'AB']]],
  ['Rooms 3 (210-219)', [['210', 'A'], ['211', 'A'], ['214', 'AB'], ['215', 'A'], ['216', 'A'], ['217', 'A'], ['218', 'A'], ['219', 'A']]]
];
// [ward name, room letter, first bed, last bed]
const WARDS = [['B Ward', 'B', 2, 11], ['C Ward', 'C', 1, 10], ['D Ward', 'D', 1, 11], ['E Ward', 'E', 1, 14], ['F Ward', 'F', 1, 10], ['G Ward', 'G', 1, 12]];

async function applyFloor2() {
  const floor = await Floor.findOne({ name: 'Floor 2' }) || await Floor.create({ name: 'Floor 2', level: 2 });
  const made = { blocks: 0, rooms: 0, beds: 0 };
  const block = async name => {
    let w = await Ward.findOne({ floorId: floor._id, name });
    if (!w) { w = await Ward.create({ floorId: floor._id, name }); made.blocks++; }
    return w;
  };
  const room = async (w, roomNo, type, beds, general) => {
    let r = await Room.findOne({ wardId: w._id, roomNo });
    if (r) return;
    r = await Room.create({ floorId: floor._id, wardId: w._id, roomNo, type, capacity: beds.length, general });
    await Bed.insertMany(beds.map(bedNo => ({ roomId: r._id, wardId: w._id, floorId: floor._id, bedNo, status: 'AVAILABLE' })));
    made.rooms++; made.beds += beds.length;
  };
  for (const [name, rooms] of BOARDS) {
    const w = await block(name);
    for (const [no, letters] of rooms) await room(w, no, ({ 1: 'SINGLE', 2: 'DOUBLE', 3: 'TRIPLE' })[letters.length] || 'WARD', letters.split(''), false);
  }
  for (const [name, letter, from, to] of WARDS) {
    const w = await block(name);
    await room(w, letter, 'WARD', Array.from({ length: to - from + 1 }, (_, i) => String(from + i)), true);
  }
  return made;
}

module.exports = { applyFloor2 };
