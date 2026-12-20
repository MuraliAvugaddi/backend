// server.js — run on your own computer / server:  npm start   (Vercel uses api/index.js instead)
const app = require('./app');
const { connectDb } = require('./db');
const seedDemo = require('./seed');
const { seedInit } = require('./seed');
const { User } = require('./models');
const crypto = require('crypto');

// Empty database and no demo data: make the owner login so you can sign in.
// Password = DIRECTOR_PASSWORD from .env, or a random one that is printed ONCE here.
async function firstRun() {
  if (await User.countDocuments() > 0) return;
  const pw = process.env.DIRECTOR_PASSWORD && process.env.DIRECTOR_PASSWORD.length >= 8 ? process.env.DIRECTOR_PASSWORD : crypto.randomBytes(6).toString('base64url');
  await seedInit({ password: pw });
  console.log('\n  Empty database. Owner login created ->  username: director   password: ' + (process.env.DIRECTOR_PASSWORD && process.env.DIRECTOR_PASSWORD.length >= 8 ? '(DIRECTOR_PASSWORD from .env)' : pw) + '\n  (change it later with the lock icon in the app)\n');
}

(async () => {
  await connectDb();
  if (process.env.AUTO_SEED === '1') await seedDemo();   // sample data ONLY when you ask for it (AUTO_SEED=1). Normal start = no demo data.
  else await firstRun();
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`KIMS Icon Care Manager → http://localhost:${port}`));
})().catch(e => { console.error(e.message); process.exit(1); });
