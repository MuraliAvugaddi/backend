# KIMS Icon Care Manager — Backend (Node.js + Express + MongoDB)

This folder is the **server** and also the **web dashboard** (`public/`). Vercel runs it as a serverless function (`api/index.js`).
See the main `README.md` one level up for the full step-by-step (run, MongoDB Atlas, Vercel, domain).

## Commands
| Command | What it does |
|---|---|
| `npm install` | install packages |
| `npm start` | run on your computer at http://localhost:3000 (makes sample data if the database is empty) |
| `npm run init -- "StrongPassword"` | **real hospital:** create only the Health Director login on an empty database |
| `npm run seed` | demo only: sample floors, rooms, staff and patients |
| `npm run wipe -- YES "Password"` | deletes EVERYTHING in the database, then makes the `director` login again |
| `npm run layout` | builds the KIMS 2nd floor layout (rooms 201–220, B–G wards) |
| `npm test` | 60+ automatic checks (needs the server running on port 3000) |

Settings come from environment variables (copy `.env.example` to `.env` on your computer; on Vercel use Settings → Environment Variables):
`MONGODB_URI` (your MongoDB address) and `JWT_SECRET` (long random text — login tokens are signed with it).

## Files
| File | Purpose |
|---|---|
| `app.js` | all API routes (Express app, no `listen`) |
| `api/index.js` | Vercel entry: `module.exports = require('../app')` |
| `server.js` | local runner (`npm start`) |
| `db.js` | one cached MongoDB connection (important on serverless) |
| `models.js` | MongoDB collections |
| `core.js` | shared logic: bed snapshot, nurse picking (max 9), admission (atomic bed claim) |
| `meals.js` | Excel builder; automatic daily sheets saved inside MongoDB |
| `seed.js`, `scripts/` | sample data and first-director creation |
| `vercel.json` | tells Vercel: static files from `public/`, `/api/*` goes to the function |
| `public/` | web dashboard (works on phone too) |
| `test/api.test.js` | automatic checks |

## How it is built for Vercel (simple explanation)
- Vercel has no always-running server and no permanent disk. So: **the database connection is cached** (`db.js`), **Excel files are stored in MongoDB** (not on disk), and **automatic meal sheets are made the first time someone opens "Meals" after 5:30 / 10:30 / 16:30** instead of using a timer.
- No MongoDB transactions are used, so a normal Atlas free/shared cluster works. A bed is claimed with one atomic update, so two people can never take the same bed.
- 8 wrong passwords lock that account for 10 minutes.

## API cheat sheet (all JSON, header `Authorization: Bearer <token>`)
| Call | Who | Purpose |
|---|---|---|
| `POST /api/login` {username,password} | all | returns `{token,user}` |
| `GET /api/availability` | Accounts, Supervisor, Director | free beds by room type, rooms + beds, rates, "free after today's discharges" |
| `POST /api/admissions` | Accounts, Supervisor, Director | one-screen admission (patient, doctorName, attendant, bedId, nurseId?) → UHID |
| `GET /api/admissions` | all but Care | active patients (a nurse gets only hers) · `?status=DISCHARGED&days=14` |
| `GET /api/admissions/:id` | | patient file + timeline |
| `POST /api/admissions/:id/plan-discharge` {slot,time,note,date} | Nurse(own), Supervisor, Director | doctor round → going home |
| `POST /api/admissions/:id/discharge` | Nurse(own), Supervisor, Director | final discharge |
| `POST /api/admissions/:id/transfer` {bedId} | Nurse(own), Accounts, Supervisor, Director | move bed |
| `POST /api/admissions/:id/assign-nurse` {nurseId} | Supervisor, Director | move to another nurse (cap 9) |
| `GET /api/discharges/today` | Accounts, Supervisor, Director, Nurse | board + forecast |
| `GET /api/floors` | all | floor → ward → room → bed tree |
| `PATCH /api/beds/:id/status` {status,note} | Supervisor, Director | cleaning flow |
| `GET /api/care/rooms`, `POST /api/care/rounds` | Care, Supervisor, Director | room rounds |
| `GET/PATCH /api/tickets` | Supervisor, Director (Care: own) | issues |
| `GET /api/meals/export?meal=breakfast\|lunch\|dinner\|all` | Supervisor, Director | Excel |
| `GET /api/meals/link?meal=lunch` (or `?fileId=`) | Supervisor, Director | returns a 3-minute download link (`?t=`) so a phone can open the Excel in the browser |
| `GET /api/meals/files`, `/api/meals/files/:id` | Supervisor, Director | automatic sheets |
| `GET /api/overview` | Accounts, Supervisor, Director | dashboard numbers |
| `GET/POST/PATCH /api/users` | Director | staff accounts |
| `PUT /api/settings`, `/doctors` | Director | default prices per room type, nurse cap, doctors |
| `POST/PATCH/DELETE /api/floors[/:id]` | Director | floors (delete only when it has no blocks) |
| `POST/PATCH/DELETE /api/wards[/:id]` | Director | blocks (a ward name is unique per floor; delete only when it has no rooms) |
| `POST /api/rooms` {wardId,roomNo,type,count?,capacity?,rate?} | Director | add rooms. General ward: 2–40 beds. `rate` = this room's own price |
| `PATCH/DELETE /api/rooms/:id` {roomNo?,rate?} | Director | rename / set price (`rate:null` = default) / delete (not with a patient) |
| `POST /api/rooms/rate` {wardId\|floorId\|type,rate} | Director | one price for a whole block / floor / type |
| `POST /api/rooms/:id/beds` {count} · `DELETE /api/beds/:id` | Director | add / remove a bed. Room type follows the bed count (1 Single, 2 Double, 3 Triple, 4+ Ward) |
| `GET /api/board` | Supervisor, Director | Today Board: plates, rooms (clean / pending / going home / issues), counts |
| `PATCH /api/wards/:id` {name?,nurseIds?} | Director | rename a block / set its nurses (patients of the block are re-assigned, returns `patientsMoved`) |
| `GET /api/availability?gender=` | Accounts, Supervisor, Director | rooms with `gender`, `allowed`, `rate`, `freeBeds`. Sharing rooms never mix men and women |
| `GET /api/admissions?admittedOn=YYYY-MM-DD&tz=330` | front office, Nurse (own) | calendar: everyone admitted on that day |
| `POST /api/layout/floor2` | Director | builds the KIMS 2nd floor (24 rooms, 96 beds), safe to repeat. Same as `npm run layout` |
| `GET /api/meals/history?days=7` | Supervisor, Director | per day and meal: plates made, served, not served |
| `POST /api/me/password` {current,password} | all | change my own password |
| `GET /api/health` | public | server is up |


## Optional: exact-time meal sheets (Vercel Pro only)
Add to `vercel.json` and set `CRON_SECRET` in Vercel (times are UTC; 5:30 IST = 00:00 UTC, 10:30 IST = 05:00, 16:30 IST = 11:00):
```json
"crons": [
  { "path": "/api/cron/meals", "schedule": "0 0 * * *" },
  { "path": "/api/cron/meals", "schedule": "0 5 * * *" },
  { "path": "/api/cron/meals", "schedule": "0 11 * * *" }
]
```
