const ORIGIN = process.env.TEST_ORIGIN || 'http://localhost:3000', B = ORIGIN + '/api'; let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
async function call(method, path, token, body) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
  return { s: r.status, d: data };
}
const login = async (u, p) => (await call('POST', '/login', null, { username: u, password: p })).d.token;
(async () => {
  const bad = await call('POST', '/login', null, { username: 'director', password: 'x' }); ok(bad.s === 401, 'wrong password -> 401');
  const T = {}; for (const [u, p] of [['director', 'director123'], ['accounts', 'accounts123'], ['supervisor', 'super123'], ['care', 'care123'], ['nurse1', 'nurse123'], ['nurse2', 'nurse123']]) T[u] = await login(u, p);
  ok(Object.values(T).every(Boolean), 'all 6 roles can login');
  // ---- permissions
  ok((await call('GET', '/overview', T.nurse1)).s === 403, 'nurse cannot see overview');
  ok((await call('GET', '/admissions', T.care)).s === 403, 'care cannot see patients');
  ok((await call('POST', '/users', T.accounts, { username: 'x' })).s === 403, 'accounts cannot create users');
  ok((await call('GET', '/overview')).s === 401, 'no token -> 401');
  // ---- overview + nurse balance
  const o = (await call('GET', '/overview', T.director)).d;
  ok(o.total.total === 45 && o.total.OCCUPIED === 17, `overview beds 45 / occupied 17 (got ${o.total.total}/${o.total.OCCUPIED})`);
  const loads = o.nurses.map(n => n.load).sort(); ok(loads.reduce((x, y) => x + y) === 17 && o.nurses.every(n => n.blocks.length === 1), `every nurse works in one block; total patients 17 (${loads})`);
  ok(o.plannedToday === 4 && o.revenueToday > 0, `planned today 4, revenue shown to director (${o.revenueToday})`);
  ok((await call('GET', '/overview', T.supervisor)).d.revenueToday === undefined, 'revenue hidden from supervisor');
  // ---- availability + admit
  const av = (await call('GET', '/availability', T.accounts)).d; const single = av.find(t => t.type === 'DOUBLE'), ward = av.find(t => t.type === 'WARD');
  ok(av.find(t => t.type === 'SINGLE').free === 0 && single.free >= 3 && ward.total === 22 && ward.willFreeToday >= 1, `availability single free ${single.free}, ward total ${ward.total}`);
  const bed = single.rooms[0].freeBeds[0].id;
  const body = { patient: { name: 'Test Patient', age: 40, gender: 'Female', phone: '', address: 'Marripalem' }, doctorName: 'Dr. Rao', diagnosis: 'Fever', dietType: 'DIABETIC', bedId: bed, attendant: { name: 'Rama', phone: '9000000002', relation: 'Son' } };
  const a1 = await call('POST', '/admissions', T.accounts, body);
  ok(a1.s === 200 && /^KIMS26-\d{6}$/.test(a1.d.uhid) && a1.d.nurse, `admit ok, UHID ${a1.d.uhid}, nurse ${a1.d.nurse && a1.d.nurse.name}`);
  ok((await call('POST', '/admissions', T.accounts, body)).s === 409, 'same bed again -> 409 (no double booking)');
  const missing = await call('POST', '/admissions', T.accounts, { ...body, doctorName: '', bedId: ward.rooms[0].freeBeds[0].id }); ok(missing.s === 400, 'missing doctor -> 400');
  ok((await call('GET', '/availability', T.accounts)).d.find(t => t.type === 'WARD').free === ward.free, 'failed admit did not use up a bed');
  // returning patient search
  const s = (await call('GET', '/patients?q=Test%20Pat', T.accounts)).d; ok(s.length === 1 && s[0].admitted, 'patient search finds admitted patient');
  // ---- gender: a man and a woman never share a room
  const avM = (await call('GET', '/availability?gender=Male', T.accounts)).d.flatMap(t => t.rooms); const r204 = avM.find(r => r.roomNo === '201'), r205 = avM.find(r => r.roomNo === '205');
  ok(r204.gender === 'Female' && r204.allowed === false && r205.gender === 'Male' && r205.allowed === true, 'availability: 201 is a women\'s room (not allowed for a man), 205 a men\'s room');
  const man = { patient: { name: 'Man Test', age: 30, gender: 'Male', phone: '' }, doctorName: 'Dr. Rao', attendant: { name: 'X', phone: '9000000003' } };
  const noMan = await call('POST', '/admissions', T.accounts, { ...man, bedId: r204.freeBeds[0].id }); ok(noMan.s === 409 && /woman/.test(noMan.d.error), `man into a women's room -> 409 (${noMan.d.error})`);
  ok(!(await call('GET', '/patients?q=Man%20Test', T.accounts)).d.length, 'refused admission did not leave a patient record behind');
  const r205free = r205.freeBeds[0].id;
  const noWoman = await call('POST', '/admissions', T.accounts, { ...man, patient: { ...man.patient, name: 'Woman Test', gender: 'Female' }, bedId: r205free }); ok(noWoman.s === 409 && /man patient/.test(noWoman.d.error), 'woman into a men\'s room -> 409');
  ok((await call('POST', '/admissions', T.accounts, { ...man, bedId: r205free })).s === 200, 'man into a men\'s room -> ok');
  // ---- nurses belong to a block (board). A block without a nurse still admits, with a warning.
  const gw = (await call('GET', '/wards', T.director)).d.find(w => w.name === 'General Ward'); const nl = (await call('GET', '/nurses', T.supervisor)).d; const idOf = n => nl.find(x => x.name === n).id;
  const wb = ward.rooms[0].freeBeds[0].id;
  ok((await call('PATCH', `/wards/${gw.id}`, T.director, { nurseIds: [] })).s === 200, 'block nurses removed');
  const capped = await call('POST', '/admissions', T.accounts, { ...body, patient: { ...body.patient, name: 'Cap Test', gender: 'Male' }, bedId: wb });
  ok(capped.s === 200 && capped.d.nurse === null && capped.d.nurseWarning, 'block without nurse -> admitted with a warning, no nurse');
  const setN = await call('PATCH', `/wards/${gw.id}`, T.director, { nurseIds: [idOf('Priya'), idOf('Lakshmi')] });
  ok(setN.s === 200 && setN.d.patientsMoved >= 8, `assign 2 nurses to General Ward -> ${setN.d.patientsMoved} patients got a nurse`);
  const gwp = (await call('GET', '/admissions', T.supervisor)).d.filter(p => p.location.ward === 'General Ward'); ok(gwp.length >= 8 && gwp.every(p => p.nurse && ['Priya', 'Lakshmi'].includes(p.nurse.name)), 'every patient of the block is looked after by one of its nurses');
  ok((await call('PATCH', `/wards/${gw.id}`, T.director, { nurseIds: ['000000000000000000000000'] })).s === 400, 'only real nurses can be assigned');
  ok((await call('PATCH', `/wards/${gw.id}`, T.accounts, { nurseIds: [] })).s === 403, 'only the director assigns block nurses');
  // ---- calendar: who was admitted on a day
  const todayStr = new Date().toISOString().slice(0, 10); const cal = await call('GET', `/admissions?admittedOn=${todayStr}&tz=0`, T.accounts);
  ok(cal.s === 200 && cal.d.some(p => p.name === 'Test Patient') && cal.d.every(p => p.status), `calendar: ${cal.d.length} admitted today`);
  ok((await call('GET', '/admissions?admittedOn=2001-01-01', T.accounts)).d.length === 0 && (await call('GET', '/admissions?admittedOn=bad', T.accounts)).s === 400, 'calendar: empty day -> [], bad date -> 400');
  // ---- nurse own patients only
  const mine = (await call('GET', '/admissions', T.nurse1)).d; ok(mine.length > 0 && mine.every(p => p.nurse.name === 'Priya'), `nurse1 sees only own patients (${mine.length})`);
  const others = (await call('GET', '/admissions', T.supervisor)).d.find(p => p.nurse && p.nurse.name !== 'Priya' && !p.planned);
  ok((await call('POST', `/admissions/${others.admissionId}/plan-discharge`, T.nurse1, { slot: 'EVENING' })).s === 403, "nurse cannot plan another nurse's patient");
  const own = mine.find(p => !p.planned);
  ok((await call('POST', `/admissions/${own.admissionId}/plan-discharge`, T.nurse1, { slot: 'EVENING', time: '6 PM' })).s === 200, 'nurse plans own discharge');
  const board = (await call('GET', '/discharges/today', T.accounts)).d; ok(board.planned.length === 5 && board.slots.EVENING >= 2, `accounts sees ${board.planned.length} planned, evening ${board.slots.EVENING}`);
  ok((await call('GET', '/notifications', T.accounts)).d.some(n => n.kind === 'DISCHARGE_PLAN'), 'accounts got discharge-plan notification');
  // ---- discharge
  const d1 = await call('POST', `/admissions/${own.admissionId}/discharge`, T.nurse1); ok(d1.s === 200 && d1.d.estimatedBill === undefined && d1.d.stayDays >= 1, `nurse discharge ok, no bill shown (${d1.d.stayDays}d)`);
  ok((await call('POST', `/admissions/${own.admissionId}/discharge`, T.nurse1)).s === 404, 'discharging twice -> 404');
  const sup = (await call('GET', '/admissions', T.supervisor)).d.find(p => p.name === 'Ramesh Kumar'); const d2 = await call('POST', `/admissions/${sup.admissionId}/discharge`, T.supervisor); ok(d2.s === 200 && d2.d.estimatedBill > 0, `supervisor discharge shows est. bill ${d2.d.estimatedBill}`);
  let tree = (await call('GET', '/floors', T.supervisor)).d; const flat = []; tree.forEach(f => f.wards.forEach(w => w.rooms.forEach(r => r.beds.forEach(b => flat.push({ ...b, room: r.roomNo })))));
  const rb = flat.find(b => b.patient === null && b.status === 'NEEDS_CLEANING' && b.room === 'G1' && b.bedNo === '1'); ok(!!rb, 'discharged bed is NEEDS_CLEANING');
  ok((await call('PATCH', `/beds/${rb.id}/status`, T.supervisor, { status: 'AVAILABLE' })).s === 409, 'cannot jump cleaning -> free');
  ok((await call('PATCH', `/beds/${rb.id}/status`, T.supervisor, { status: 'CLEANING' })).s === 200 && (await call('PATCH', `/beds/${rb.id}/status`, T.supervisor, { status: 'AVAILABLE' })).s === 200, 'cleaning flow -> free');
  // ---- care round + tickets
  const rooms = (await call('GET', '/care/rooms', T.care)).d; const rm = rooms.find(r => r.label === 'Room 202'); ok(!!rm, `care sees ${rooms.length} occupied rooms`);
  const round = { roomId: rm.roomId, meal: 'Lunch', roomChecks: { roomClean: true, washroomClean: false, fanWorking: true, lightWorking: false, acWorking: true, waterAvailable: true }, patients: rm.patients.map((p, i) => ({ admissionId: p.admissionId, name: p.name, mealServed: i !== 0, satisfaction: 4 })) };
  const r1 = await call('POST', '/care/rounds', T.care, round); ok(r1.s === 200 && r1.d.ticketsCreated === 3, `round created ${r1.d.ticketsCreated} tickets (washroom, light, meal)`);
  const r2 = await call('POST', '/care/rounds', T.care, round); ok(r2.d.ticketsCreated === 0, 'same problems again -> no duplicate tickets');
  const tk = (await call('GET', '/tickets?status=OPEN', T.supervisor)).d; const mealT = tk.find(t => t.category === 'MEAL'); ok(!!mealT && tk.length >= 5, `supervisor sees ${tk.length} open tickets`);
  ok((await call('PATCH', `/tickets/${mealT._id}`, T.supervisor, { status: 'RESOLVED' })).s === 200, 'ticket resolved');
  ok((await call('GET', '/tickets', T.care)).d.every(t => t.raisedBy.includes('Ravi')), 'care sees only own tickets');
  // ---- transfer
  const t2 = (await call('GET', '/admissions', T.supervisor)).d.find(p => p.name === 'Kavya Sri'); const free = flat.find(b => b.status === 'AVAILABLE' && b.room === '306');
  ok((await call('POST', `/admissions/${t2.admissionId}/transfer`, T.accounts, { bedId: free.id })).s === 200, 'transfer to another room');
  ok((await call('GET', `/admissions/${t2.admissionId}`, T.supervisor)).d.history.some(h => h.type === 'TRANSFER'), 'timeline has TRANSFER');
  // ---- users + setup
  ok((await call('POST', '/users', T.director, { name: 'New Nurse', username: 'nurse9', role: 'NURSE', password: 'abc12345' })).s === 200 && !!(await login('nurse9', 'abc12345')), 'director creates nurse, she can login');
  ok((await call('POST', '/users', T.director, { name: 'Dup', username: 'nurse9', role: 'NURSE', password: 'abc12345' })).s === 409, 'duplicate username -> 409');
  const w = (await call('GET', '/wards', T.director)).d[0];
  ok((await call('POST', '/rooms', T.director, { wardId: w.id, roomNo: 'G9', type: 'WARD', capacity: 1 })).s === 400, 'general ward with 1 bed rejected (2-40)');
  ok((await call('POST', '/rooms', T.director, { wardId: w.id, roomNo: 'G9', type: 'WARD', capacity: 12 })).s === 200, 'general ward with 12 beds ok');
  ok((await call('POST', '/rooms', T.director, { wardId: w.id, roomNo: 'G10', type: 'WARD', capacity: 25 })).s === 200, 'general ward with 25 beds ok (any size 2-40)');
  // ---- meals (files are stored in MongoDB now; auto sheets are made lazily)
  const ex = await call('GET', '/meals/export?meal=lunch', T.supervisor); ok(ex.s === 200 && ex.d.length > 5000, `excel export ${ex.d.length} bytes`); require('fs').writeFileSync('/tmp/lunch.xlsx', ex.d);
  const gen = await call('POST', '/meals/generate', T.supervisor, { meal: 'all' }); ok(gen.s === 200 && gen.d.name && !gen.d.data, 'manual meal file generated (no raw data in reply)');
  const files = (await call('GET', '/meals/files', T.supervisor)).d;
  const now = new Date(), mins = now.getHours() * 60 + now.getMinutes(), expectAuto = [330, 630, 990].filter(m => mins >= m).length;
  ok(files.filter(f => f.auto).length === expectAuto && files.filter(f => !f.auto).length === 1 && files.every(f => !f.data), `auto sheets made lazily (${expectAuto}) + 1 manual, list has no file data`);
  ok((await call('GET', '/meals/files', T.supervisor)).d.filter(f => f.auto).length === expectAuto, 'listing again does not duplicate auto sheets');
  const manual = files.find(f => !f.auto); const dl = await call('GET', `/meals/files/${manual._id}`, T.supervisor); ok(dl.s === 200 && dl.d.length > 5000, 'saved meal file downloads');
  ok((await call('GET', '/meals/export?meal=lunch', T.nurse1)).s === 403, 'nurse cannot download meals');

  // ---- NEW: download link for the phone app (short-lived ?t= token, no header)
  const lk = await call('GET', '/meals/link?meal=lunch', T.supervisor); ok(lk.s === 200 && lk.d.path.startsWith('/api/meals/export?meal=lunch&t='), 'supervisor gets a download link');
  const viaLink = await fetch(ORIGIN + lk.d.path); const buf = Buffer.from(await viaLink.arrayBuffer()); ok(viaLink.status === 200 && buf.length > 5000, `link downloads the Excel without a login header (${buf.length} bytes)`);
  const lk2 = await call('GET', `/meals/link?fileId=${manual._id}`, T.supervisor); const v2 = await fetch(ORIGIN + lk2.d.path); ok(v2.status === 200, 'link for a saved file works');
  ok((await call('GET', '/meals/link?meal=lunch', T.nurse1)).s === 403, 'nurse cannot get a download link');
  ok((await fetch(`${B}/meals/export?meal=lunch&t=${T.supervisor}`)).status === 401, 'a normal login token is NOT accepted in the URL');
  const dlTok = lk.d.path.split('t=')[1]; ok((await fetch(`${B}/overview?t=${dlTok}`)).status === 401, 'download token does not work on other pages');

  // ---- NEW: health, password change, lockout, bulk rooms, cron guard
  ok((await call('GET', '/health')).d.ok === true, '/api/health works');
  const n9 = await login('nurse9', 'abc12345');
  ok((await call('POST', '/me/password', n9, { current: 'wrong', password: 'newpass99' })).s === 401, 'password change: wrong current -> 401');
  ok((await call('POST', '/me/password', n9, { current: 'abc12345', password: '123' })).s === 400, 'password change: too short -> 400');
  ok((await call('POST', '/me/password', n9, { current: 'abc12345', password: 'newpass99' })).s === 200, 'password changed');
  ok((await call('POST', '/login', null, { username: 'nurse9', password: 'abc12345' })).s === 401 && !!(await login('nurse9', 'newpass99')), 'old password stops, new password works');
  for (let i = 0; i < 8; i++) await call('POST', '/login', null, { username: 'nurse9', password: 'bad' + i });
  ok((await call('POST', '/login', null, { username: 'nurse9', password: 'newpass99' })).s === 429, '8 wrong passwords -> account locked (429) even with the right password');
  const ward2 = (await call('GET', '/wards', T.director)).d[1];
  const bulk = await call('POST', '/rooms', T.director, { wardId: ward2.id, roomNo: '401', type: 'SINGLE', count: 3 }); ok(bulk.s === 200 && bulk.d.added === 3, 'bulk add 3 single rooms from 401');
  ok((await call('POST', '/rooms', T.director, { wardId: ward2.id, roomNo: '402', type: 'SINGLE' })).s === 409, 'duplicate room number -> 409');
  ok((await call('POST', '/rooms', T.director, { wardId: ward2.id, roomNo: 'X1', type: 'SINGLE', count: 2 })).s === 400, 'bulk add needs a numeric first room');
  const tree2 = (await call('GET', '/floors', T.director)).d; const nos = []; tree2.forEach(f => f.wards.forEach(w => w.rooms.forEach(r => nos.push(r.roomNo + ':' + r.beds.length))));
  ok(['401:1', '402:1', '403:1'].every(x => nos.includes(x)), 'new rooms 401-403 exist with 1 bed each');
  ok((await call('GET', '/cron/meals')).s === 401, 'cron endpoint refuses without secret');

  // =====================  NEW: owner builds the structure  =====================
  const treeNow = async () => (await call('GET', '/floors', T.director)).d;
  const findRoom = async no => { let r; (await treeNow()).forEach(f => f.wards.forEach(w => w.rooms.forEach(x => { if (x.roomNo === no) r = { ...x, ward: w, floor: f }; }))); return r; };
  const fA = (await call('POST', '/floors', T.director, { name: 'Test Floor A', level: 8 })).d, fB = (await call('POST', '/floors', T.director, { name: 'Test Floor B', level: 9 })).d;
  ok((await call('POST', '/floors', T.director, { name: 'Test Floor A' })).s === 409, 'duplicate floor name -> 409');
  const bA1 = await call('POST', '/wards', T.director, { floorId: fA._id, name: 'Block A' }); ok(bA1.s === 200, 'add Block A on floor A');
  ok((await call('POST', '/wards', T.director, { floorId: fA._id, name: 'Block A' })).s === 409, 'same block name on the same floor -> 409');
  const bA2 = await call('POST', '/wards', T.director, { floorId: fB._id, name: 'Block A' }); ok(bA2.s === 200, 'Block A again on floor B is allowed');
  ok((await call('POST', '/wards', T.accounts, { floorId: fA._id, name: 'Nope' })).s === 403, 'only the director can add blocks');
  ok((await call('PATCH', `/wards/${bA2.d._id}`, T.director, { name: 'Block B' })).s === 200, 'rename a block');
  // 3-sharing room with its own price
  ok((await call('POST', '/rooms', T.director, { wardId: bA1.d._id, roomNo: '9101', type: 'TRIPLE', rate: 3333 })).s === 200, 'add 3-sharing room with its own price');
  let rm1 = await findRoom('9101'); ok(rm1.type === 'TRIPLE' && rm1.beds.map(b => b.bedNo).join() === 'A,B,C' && rm1.rate === 3333 && rm1.customRate === 3333, 'room 9101 has beds A,B,C and price 3333');
  const av2 = (await call('GET', '/availability', T.accounts)).d.find(t => t.type === 'TRIPLE'); const ar = av2.rooms.find(x => x.roomNo === '9101');
  ok(ar && ar.rate === 3333 && av2.rooms.some(x => x.roomNo !== '9101' && x.rate === av2.rate), 'availability shows each room price (custom 3333, others default)');
  const adm = await call('POST', '/admissions', T.accounts, { patient: { name: 'Price Test', age: 30, gender: 'Male', phone: '9000000077' }, doctorName: 'Dr. Rao', bedId: ar.freeBeds[0].id });
  ok(adm.s === 200 && adm.d.rate === 3333, 'admission uses the room price (3333)');
  // owner changes the price
  ok((await call('PATCH', `/rooms/${rm1.id}`, T.director, { rate: 2000 })).s === 200 && (await findRoom('9101')).rate === 2000, 'owner changes one room price');
  ok((await call('POST', '/rooms/rate', T.director, { wardId: bA1.d._id, rate: 1500 })).d.rooms === 1 && (await findRoom('9101')).rate === 1500, 'bulk price for a whole block');
  ok((await call('POST', '/rooms/rate', T.director, { rate: 100 })).s === 400, 'bulk price needs a block/floor/type');
  ok((await call('PATCH', `/rooms/${rm1.id}`, T.director, { rate: null })).s === 200 && (await findRoom('9101')).customRate === null, 'price reset -> back to the default for the room type');
  ok((await call('PATCH', `/rooms/${rm1.id}`, T.director, { rate: -5 })).s === 400, 'negative price rejected');
  // beds: 3 sharing -> remove C -> 2 sharing -> remove B -> single
  const bedC = rm1.beds.find(b => b.bedNo === 'C'), bedB = rm1.beds.find(b => b.bedNo === 'B'), bedA = rm1.beds.find(b => b.bedNo === 'A');
  ok((await call('DELETE', `/beds/${bedA.id}`, T.director)).s === 409, 'cannot remove a bed with a patient (A is occupied)');
  const rc = await call('DELETE', `/beds/${bedC.id}`, T.director); ok(rc.s === 200 && rc.d.type === 'DOUBLE' && rc.d.capacity === 2, 'remove bed C -> room becomes 2 Sharing');
  const rb2 = await call('DELETE', `/beds/${bedB.id}`, T.director); ok(rb2.s === 200 && rb2.d.type === 'SINGLE', 'remove bed B -> room becomes Single');
  ok((await call('DELETE', `/beds/${bedA.id}`, T.director)).s === 409, 'last bed cannot be removed');
  const ab = await call('POST', `/rooms/${rm1.id}/beds`, T.director, {}); ok(ab.s === 200 && ab.d.added[0] === 'B' && ab.d.type === 'DOUBLE', 'add a bed -> B, room becomes 2 Sharing again');
  await call('POST', `/rooms/${rm1.id}/beds`, T.director, { count: 2 });
  const r4 = await findRoom('9101'); ok(r4.beds.map(b => b.bedNo).join() === 'A,B,C,D' && r4.type === 'WARD', 'two more beds -> A,B,C,D and the room is now a ward');
  ok((await call('POST', `/rooms/${rm1.id}/beds`, T.accounts, {})).s === 403, 'only the director can add beds');
  // general ward: any number of beds
  ok((await call('POST', '/rooms', T.director, { wardId: bA1.d._id, roomNo: '9200', type: 'WARD', capacity: 10 })).s === 200, 'add general ward with 10 beds');
  const g = await findRoom('9200'); const gb = await call('POST', `/rooms/${g.id}/beds`, T.director, { count: 2 }); ok(gb.d.capacity === 12 && gb.d.added.join() === '11,12', 'general ward +2 beds -> 12 beds, numbered 11,12');
  const gr = await call('DELETE', `/beds/${g.beds[9].id}`, T.director); ok(gr.s === 200 && gr.d.capacity === 11 && gr.d.type === 'WARD', 'general ward -1 bed -> 11 beds, still a ward');
  // delete rooms / blocks / floors
  ok((await call('DELETE', `/rooms/${rm1.id}`, T.director)).s === 409, 'cannot delete a room with a patient');
  ok((await call('DELETE', `/rooms/${g.id}`, T.director)).s === 200 && !(await findRoom('9200')), 'delete an empty room');
  ok((await call('DELETE', `/wards/${bA1.d._id}`, T.director)).s === 409, 'cannot delete a block that has rooms');
  ok((await call('DELETE', `/floors/${fA._id}`, T.director)).s === 409, 'cannot delete a floor that has blocks');
  ok((await call('DELETE', `/wards/${bA2.d._id}`, T.director)).s === 200 && (await call('DELETE', `/floors/${fB._id}`, T.director)).s === 200, 'delete an empty block and an empty floor');
  // ---- the 2nd floor from the boards
  const lay = await call('POST', '/layout/floor2', T.director); ok(lay.s === 200 && lay.d.rooms === 24 && lay.d.beds === 96, `floor-2 layout built (${JSON.stringify(lay.d)})`);
  const lay2 = await call('POST', '/layout/floor2', T.director); ok(lay2.d.rooms === 0 && lay2.d.beds === 0, 'running the layout twice adds nothing');
  const t3 = await treeNow(); const f2 = t3.filter(f => f.name === 'Floor 2')[0]; const bw = f2.wards.find(w => w.name === 'B Ward'), rm204 = f2.wards.find(w => w.name === 'Rooms 1 (201-205)').rooms.find(r => r.roomNo === '204');
  ok(bw.rooms[0].beds.map(b => b.bedNo).join() === '2,3,4,5,6,7,8,9,10,11' && rm204.type === 'TRIPLE' && rm204.beds.map(b => b.bedNo).join() === 'A,B,C', 'B Ward has beds 2..11 and room 204 has A,B,C like the board');
  ok((await call('POST', '/layout/floor2', T.accounts)).s === 403, 'only the director loads the layout');
  // =====================  NEW: same food for everyone, print list, history  =====================
  const mp = (await call('GET', '/meals/preview', T.supervisor)).d; ok(mp.nil === 0 && mp.total > 0 && !!mp.byFloor, `meals preview: ${mp.total} plates, nobody excluded`);
  ok((await fetch(`${B}/meals/print?meal=dinner`)).status === 404 || (await fetch(`${B}/meals/print?meal=dinner`)).status === 401, 'there is no print page any more (Excel only)');
  const hist = (await call('GET', '/meals/history?days=7', T.supervisor)).d; ok(hist.length === 7 && ['breakfast', 'lunch', 'dinner'].every(m => hist[0].meals[m] && 'served' in hist[0].meals[m]), 'meal history: 7 days with breakfast/lunch/dinner');
  ok((await call('GET', '/meals/history', T.nurse1)).s === 403, 'nurse cannot see meal history');
  const bd = (await call('GET', '/board', T.supervisor)).d; ok(bd.plates > 0 && Array.isArray(bd.rooms) && bd.rooms.every(r => 'clean' in r && Array.isArray(r.issues)), `supervisor board: ${bd.plates} plates, ${bd.rooms.length} rooms`);
  ok((await call('GET', '/board', T.nurse1)).s === 403 && (await call('GET', '/board', T.care)).s === 403, 'board is for supervisor/director only');
  // round with pest control + served counts show in history
  const cr = (await call('GET', '/care/rooms', T.care)).d[0];
  const rr = await call('POST', '/care/rounds', T.care, { roomId: cr.roomId, meal: 'Lunch', roomChecks: { pestFree: false, roomClean: true }, patients: cr.patients.map(p => ({ admissionId: p.admissionId, name: p.name, mealServed: true })) });
  ok(rr.s === 200 && rr.d.ticketsCreated === 1, 'pest-control problem in a round makes an issue');
  const h2 = (await call('GET', '/meals/history?days=1', T.supervisor)).d[0].meals.lunch; ok(h2.served >= cr.patients.length, `history counts served lunches (${h2.served})`);
  ok((await call('GET', '/tickets', T.supervisor)).d.some(t => /Pest control/.test(t.title)), 'supervisor sees "Pest control needed"');
  const bd2 = (await call('GET', '/board', T.supervisor)).d; ok(bd2.rooms.some(r => r.issues.some(i => /Pest control/.test(i.title))) && bd2.openIssues > 0, 'board shows the pest-control issue on that room');

  // ---- patients today: list + Excel ----
  const pt = await call('GET', '/patients/today', T.supervisor);
  ok(pt.s === 200 && pt.d.total > 0 && pt.d.floors.reduce((n, f) => n + f.count, 0) === pt.d.total && pt.d.floors.every(f => f.patients.every(p => p.patient && p.bed && p.uhid)), `patients today: ${pt.d.total} grouped by floor`);
  const ptNurse = await call('GET', '/patients/today', T.nurse1); ok(ptNurse.s === 200 && ptNurse.d.total <= pt.d.total, 'nurse sees only her own patients');
  ok((await call('GET', '/patients/today')).s === 401, 'patients today needs login');
  const pl = await call('GET', '/patients/today/link', T.supervisor); ok(pl.s === 200 && pl.d.path.startsWith('/api/patients/today/export?t='), 'link for patients Excel');
  const pf = await fetch(ORIGIN + pl.d.path); const pb = Buffer.from(await pf.arrayBuffer()); ok(pf.status === 200 && pb.length > 4000 && pb.slice(0, 2).toString() === 'PK', `patients Excel downloads (${pb.length} bytes)`);
  ok((await call('GET', '/patients/today/link', T.nurse1)).s === 403, 'nurse cannot download patients Excel');
  ok((await fetch(ORIGIN + '/api/patients/today/export')).status === 401, 'Excel export without token is refused');

  console.log(`\n${pass} passed, ${fail} failed`);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
