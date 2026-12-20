// npm run wipe -- YES "NewDirectorPassword"
// DELETES EVERYTHING in the database named in backend/.env (patients, rooms, floors, staff, logs ... all of it),
// then creates one fresh login:  director / <the password you typed>.
// It will not run unless the first word is YES, so you cannot do it by accident.
const { connectDb } = require('../db');
const { mongoose } = require('../models');
const { seedInit } = require('../seed');
(async () => {
  const [sure, password] = [process.argv[2], process.argv[3] || process.env.DIRECTOR_PASSWORD];
  if (sure !== 'YES') {
    console.log('Nothing deleted. To delete ALL data run:\n  npm run wipe -- YES "NewDirectorPassword"');
    process.exit(1);
  }
  if (!password || password.length < 8) { console.log('Give a new director password of at least 8 characters:\n  npm run wipe -- YES "NewDirectorPassword"'); process.exit(1); }
  await connectDb();
  console.log('Database:', mongoose.connection.name);
  for (const m of Object.values(mongoose.models)) {
    const r = await m.deleteMany({});
    console.log(`  cleared ${m.modelName}: ${r.deletedCount}`);
  }
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  await seedInit({ password });
  console.log('\nDone. The database is empty. Login:  username director  +  the password you typed.');
  console.log('Next: start the server (npm start), login, Hospital Structure -> "Load KIMS 2nd floor".');
  process.exit(0);
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
