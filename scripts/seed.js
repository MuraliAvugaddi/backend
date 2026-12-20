// npm run seed      Fills an EMPTY database with sample floors, rooms, staff and patients (for demo only).
const { connectDb } = require('../db');
const { mongoose } = require('../models');
const seedDemo = require('../seed');
(async () => {
  await connectDb();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const ok = await seedDemo();
  console.log(ok ? 'Sample data created.' : 'Database already has users. Nothing changed.');
  process.exit(0);
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
