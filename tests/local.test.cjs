'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
global.Board={addStation(){}};
require('../routes.js');
for(const name of ['rapid','municipal','routing','local','index'])require('../jr/'+name+'.js');

const entries=date=>{
  const result=[];
  JRLocal.index(date,(id,name,e)=>result.push({id,name,...e}));
  return result;
};

test('普通と快速の参考時刻。平日、土日、工事日と収録境界',()=>{
  for(const [date,total,rapid] of [
    ['2026-11-19',0,0],['2026-12-08',109,3],['2026-12-12',123,7],
    ['2026-12-13',123,7],['2026-12-14',121,3],['2027-03-01',0,0]
  ]){
    const runs=JRLocal.builtIn(date);
    assert.equal(runs.length,total);
    assert.equal(runs.filter(t=>t.kind==='快速').length,rapid);
    const indexed=entries(date);
    assert.equal(new Set(indexed.map(e=>e.trip.id)).size,total);
    for(const e of indexed){
      assert.equal(e.name,e.trip.stops[e.index][0]);
      assert.equal(e.time,e.trip.stops[e.index][4]);
      assert.ok(Number.isInteger(e.time));
      assert.equal(Math.abs(e.direction),1);
    }
    for(const trip of runs){
      const {r,indices}=JRRail.calling(trip);
      assert.equal(r.segments.length,r.stations.length-1);
      assert.deepEqual(indices.map(i=>r.stations[i][0]),trip.stops.map(s=>s[0]));
      assert.equal(trip.stops.at(-1)[0],trip.destination);
      let minute=-1;
      for(const stop of trip.stops)for(const v of stop.slice(3))if(v!==null){
        assert.ok(Number.isInteger(v)&&v>=minute,trip.id+' '+stop[0]);
        minute=v;
      }
    }
  }
});

test('筑肥線の直通便は地下鉄の駅とJRの駅の両方から選択できる',()=>{
  const day=entries('2026-12-13');
  const t=day.find(e=>e.id==='line-99905'&&e.name==='福岡空港'&&e.time===561);
  assert.ok(t);
  assert.ok(day.some(e=>e.id==='chikuhi'&&e.name==='福吉'&&e.trip===t.trip));
  assert.equal(t.trip.destination,'西唐津');
});

test('保存分を優先し、乗車駅以降が一致する併結便だけをまとめる',()=>{
  const date='2026-12-13';
  const original=JRLocal.builtIn(date).find(t=>t.routeId==='gotoji');
  const base={...original,planned:false,dates:'10'};
  const same={...base,id:'other',stops:base.stops.map(s=>s.slice())};
  same.stops[0][3]=same.stops[0][4]-1;
  const other={...base,id:'different',stops:base.stops.map(s=>s.slice())};
  other.stops.at(-1)[3]++;
  JRLocal.set({start:date,end:'2026-12-14',trips:[base,same,other]});
  const lookup=d=>entries(d).filter(e=>e.id==='gotoji'&&e.name==='新飯塚');
  assert.equal(lookup(date).length,2);
  assert.ok(lookup(date).every(e=>e.trip.importedLocal));
  assert.equal(lookup('2026-12-14').length,1);
  assert.ok(lookup('2026-12-14')[0].trip.planned);
  assert.equal(JRLocal.summary('2026-12-14').today,0);
  JRLocal.set(null);
  assert.equal(JRLocal.summary(date),null);
  assert.equal(lookup(date).length,1);
});
