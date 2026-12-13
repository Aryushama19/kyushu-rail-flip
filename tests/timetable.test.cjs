// Run with: node tests/timetable.test.cjs
const assert = require('node:assert/strict');
global.window = {};
require('../timetable.js');
const { lines, trips } = window.KyushuTimetable;
const expected = new Map([
  ['2026-12-14', [988,151,380]],
  ['2026-12-12', [830,133,380]],
  ['2026-12-13', [822,123,379]],
  ['2027-01-11', [822,123,379]],
  ['2027-03-22', [822,123,379]],
  ['2027-04-01', [988,0,0]],
]);
const companies = ['福岡市地下鉄','熊本電鉄','熊本市電'];
for (const [date, counts] of expected) {
  const list = trips(date);
  assert.deepEqual(companies.map(c=>list.filter(t=>t.company===c).length),counts,date);
  assert.equal(new Set(list.map(t=>t.id)).size,list.length,date);
}
const calendar = ['2026-12-12','2026-12-13','2026-12-14','2026-09-26','2026-12-31','2027-01-01'];
const all = new Map(calendar.flatMap(d=>trips(d)).map(trip=>[trip.id,trip]));
assert.equal(all.size,4338);
let stops=0;
for (const trip of all.values()) {
  const {company,line,routeId,destination}=trip;
  assert.ok(companies.includes(company));
  assert.ok(lines.includes(line));
  assert.match(routeId,/^line-999[0-9]{2}$/);
  assert.ok(trip.stops.length>=2);
  const end=trip.stops.at(-1)[0];
  if (destination!==end) {
    assert.equal(end,'姪浜');
    assert.ok(['筑前前原','筑前深江','唐津','西唐津'].includes(destination));
  }
  let prev=-1;
  for (const [name,lat,lon,arrival,departure] of trip.stops) {
    assert.ok(name && lat>32 && lat<34 && lon>130 && lon<131);
    assert.ok(Number.isInteger(arrival)&&Number.isInteger(departure));
    assert.ok(arrival>=prev && departure>=arrival && departure<1700);
    prev=departure;
    stops++;
  }
}
assert.equal(stops,71884);
assert.equal(trips('2026-12-12').filter(t=>t.line==='空港線'&&t.destination==='姪浜').at(-1).stops.find(s=>s[0]==='博多')[4],1480);
assert.ok(trips('2026-12-31').some(t=>t.company==='熊本電鉄'&&t.stops.at(-1)[3]>1560));
assert.deepEqual(trips('2026-02-29'),[]);
assert.deepEqual(trips('2028-01-01'),[]);
console.log('Checked '+all.size+' trips and '+stops+' stop times in 7 lines.');
