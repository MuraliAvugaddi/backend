// npm run layout   — builds the KIMS Icon 2nd floor (rooms 201-220, B to G wards) in an EMPTY or existing database.
const { connectDb } = require('../db');
const { mongoose } = require('../models');
const { applyFloor2 } = require('../layout');
(async () => {
  await connectDb();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const r = await applyFloor2();
  console.log(`Floor 2 ready: ${r.blocks} new blocks, ${r.rooms} new rooms, ${r.beds} new beds.`);
  process.exit(0);
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
