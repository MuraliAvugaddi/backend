// db.js — one cached MongoDB connection (needed on Vercel: each function instance reuses it)
const { mongoose, Ward } = require('./models');

const URI = process.env.MONGODB_URI || process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/kims_hms';

async function connectDb() {
  const state = mongoose.connection.readyState;       // 0 off, 1 on, 2 connecting, 3 closing
  if (state === 1) return;
  if (state === 0) global.__kimsMongo = null;         // dropped: connect again
  if (!global.__kimsMongo) {
    global.__kimsMongo = mongoose.connect(URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000, bufferCommands: false })
      .catch(e => { global.__kimsMongo = null; throw e; });
  }
  await global.__kimsMongo;
  if (!global.__kimsMigrated) { global.__kimsMigrated = true; await migrate(); }
}

// Old databases had a unique index on Ward.name alone. Now the name only has to be unique on its floor.
async function migrate() {
  try {
    const idx = await Ward.collection.indexes();
    if (idx.some(i => i.name === 'name_1' && i.unique)) await Ward.collection.dropIndex('name_1');
    await Ward.init();
  } catch (e) { console.warn('Index migration skipped:', e.message); }
}
module.exports = { connectDb, URI };
