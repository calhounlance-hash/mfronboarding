// Runs the real Code.gs and EntrataGoLive.gs against the in-memory mock. node tests/server.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const dir = path.join(__dirname, '..', 'apps-script');
const ctx = { console };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of [path.join(__dirname, 'mock-gas.js'), path.join(__dirname, 'load-fixture.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
for (const f of ['Code.gs', 'EntrataGoLive.gs']) if (fs.existsSync(path.join(dir, f))) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
ctx.__loadFixture__(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8')));
const call = (fn, ...a) => JSON.parse(JSON.stringify(ctx[fn](...a)));
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };

const d = call('getDashboard');
ok('dashboard lists the 3 property tabs only', () => assert.deepStrictEqual(d.properties.map(p => p.name), ['Bethune Lofts', 'Alverton Townhomes', 'Viking Cove']));
const beth = d.properties[0];
ok('details read', () => { assert.strictEqual(beth.details.goLive, '2026-12-11'); assert.strictEqual(beth.details.units, '48'); assert.strictEqual(beth.details.lead, 'Aamir'); });
ok('summary counts', () => { const s = beth.summary; assert.strictEqual(s.done, 1); assert.ok(s.total > 100); assert.strictEqual(s.waiting, 2); assert.ok(s.overdue > 0); assert.ok(s.next && s.next.due); });
ok('future property has nothing overdue', () => assert.strictEqual(d.properties[2].summary.overdue, 0));
ok('workload includes unassigned', () => { const u = d.workload.find(w => w.who === ''); assert.ok(u.open > 100); assert.strictEqual(d.workload.find(w => w.who === 'Aamir').open, 2); });

const p = call('getProperty', beth.sheetId);
ok('property phases and tasks', () => { assert.ok(p.phases.length >= 5); assert.strictEqual(p.tasks[0].done, true); assert.strictEqual(p.tasks[0].due, p.tasks[0].offset === null ? '' : p.tasks[0].due); });
ok('due = go-live + offset', () => { const t = p.tasks.find(t => t.offset === -45 || t.offset === 0); const g = new Date(Date.UTC(2026, 11, 11 + t.offset)).toISOString().slice(0, 10); assert.strictEqual(t.due, g); });

const t1 = p.tasks[1];
const u = call('updateTask', beth.sheetId, t1.row, t1.task, { done: true, notes: 'Closed in test', who: 'Cristali', status: '' });
ok('updateTask writes back', () => { assert.strictEqual(u.done, true); assert.strictEqual(u.notes, 'Closed in test'); assert.strictEqual(u.who, 'Cristali'); assert.strictEqual(u.status, ''); });
ok('updateTask rejects a moved row', () => assert.throws(() => ctx.updateTask(beth.sheetId, t1.row, 'some other task', { done: false }), /changed in the Sheet/));
ok('updateTask rejects bad person/status', () => { assert.throws(() => ctx.updateTask(beth.sheetId, t1.row, t1.task, { who: 'Bob' })); assert.throws(() => ctx.updateTask(beth.sheetId, t1.row, t1.task, { status: 'Done-ish' })); });
ok('updateTask rejects banner row', () => { const ph = 11; assert.throws(() => ctx.updateTask(beth.sheetId, ph, String(ctx.__SS__.getSheets()[2].getRange(ph, 2).getValue()), { done: true })); });

const my = call('getMyTasks', 'Cristali');
ok('my tasks excludes done, sorted', () => { assert.ok(my.tasks.every(t => !t.done)); assert.strictEqual(my.tasks.length, 1); assert.strictEqual(my.tasks[0].property, 'Bethune Lofts'); });
const un = call('getMyTasks', '');
ok('unassigned list sorted by due', () => { for (let i = 1; i < un.tasks.length; i++) if (un.tasks[i].due && un.tasks[i - 1].due) assert.ok(un.tasks[i - 1].due <= un.tasks[i].due); });

const p2 = call('updateDetails', beth.sheetId, { goLive: '2027-01-11', notes: 'Moved' });
ok('changing go-live moves due dates', () => { const a = p.tasks.find(t => t.offset !== null), b = p2.tasks.find(t => t.row === a.row); assert.strictEqual(Math.round((Date.parse(b.due) - Date.parse(a.due)) / 864e5), 31); assert.strictEqual(p2.details.notes, 'Moved'); });
ok('bad go-live rejected', () => assert.throws(() => ctx.updateDetails(beth.sheetId, { goLive: '1/2/27' })));

const newId = ctx.addProperty({ name: 'Test Gardens', sourceSheetId: beth.sheetId, goLive: '2027-03-01', owner: 'Test Owner', units: '12', transition: 'Onboarding', type: 'REO' });
const np = call('getProperty', newId);
ok('addProperty copies tasks and clears progress', () => {
  assert.strictEqual(np.name, 'Test Gardens'); assert.strictEqual(np.tasks.length, p.tasks.length);
  assert.ok(np.tasks.every(t => !t.done && !t.who && !t.status && !t.notes)); assert.strictEqual(np.details.goLive, '2027-03-01');
  assert.strictEqual(np.details.owner, 'Test Owner'); assert.strictEqual(np.details.notes, '');
  const sh = ctx.__SS__.getSheetByName('Test Gardens'); assert.ok(/^=COUNTIFS/.test(sh.getRange(11, 7).getFormulas()[0][0]), 'banner formula kept');
});
ok('new tab placed after last property', () => { const names = ctx.__SS__.getSheets().map(s => s.getName()); assert.strictEqual(names.indexOf('Test Gardens'), names.indexOf('Viking Cove') + 1); });
ok('addProperty rejects duplicate and bad names', () => { assert.throws(() => ctx.addProperty({ name: 'Viking Cove', sourceSheetId: beth.sheetId }), /already exists/); assert.throws(() => ctx.addProperty({ name: 'A/B', sourceSheetId: beth.sheetId })); });
ok('extras hook returns entrata data when add-on present', () => { const x = call('getPropertyExtras', beth.sheetId); if (typeof ctx.getEntrataGoLive === 'function') assert.ok(x.entrataGoLive && (x.entrataGoLive.items || x.entrataGoLive.error)); });
const d2 = call('getDashboard');
ok('dashboard cache refreshed after writes', () => { assert.strictEqual(d2.properties.length, 4); assert.strictEqual(d2.properties[0].details.goLive, '2027-01-11'); });
const d3 = call('getDashboard');
ok('dashboard served from cache matches', () => assert.deepStrictEqual(d3, d2));
console.log(n + ' checks passed');
