// npm run init -- "YourStrongPassword"      (or set DIRECTOR_PASSWORD)
// Creates the Health Director login on an EMPTY database. Then login and add floors, rooms, doctors and staff.
const { connectDb } = require('../db');
const { mongoose } = require('../models');
const { seedInit } = require('../seed');
(async () => {
  await connectDb();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));   // create the unique indexes
  const ok = await seedInit({ password: process.argv[2] || process.env.DIRECTOR_PASSWORD });
  console.log(ok ? 'Done. Login with username: director  and the password you gave.' : 'Database already has users. Nothing changed.');
  process.exit(0);
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
