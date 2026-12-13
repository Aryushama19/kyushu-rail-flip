'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
global.window=global;
require('../routes.js');
for(const m of ['index','routing','rapid','municipal','local','calendar','shinkansen-calendar','archive'])require('../jr/'+m);

test('冬の運行日と停車パターン。平日・土日を別に数える',()=>{
  const {start,end,runs,paths,stations,days}=JRCalendar;
  const span=(Date.parse(end)-Date.parse(start))/86400000+1;
  assert.equal(span,101);
  const all=new Set(Routes.flatMap(r=>r.stations.map(s=>s[0])));
  assert.ok(stations.every(n=>all.has(n)));
  assert.ok(paths.every(p=>p.length>=2&&p.every(i=>stations[i])));
  assert.ok(days.every(t=>t.length===span&&/^[01]+$/.test(t)));
  assert.equal(runs.length,2919);
  for(const [p,d,reference,shift,changes=[]] of runs){
    assert.ok(paths[p]&&days[d]);
    assert.ok(Number.isInteger(reference));
    if(reference<0)assert.equal(paths[p].length,changes.length);
    assert.ok(changes.every(([i],j)=>i<paths[p].length&&(!j||i>changes[j-1][0])));
  }
  const count=date=>runs.filter(r=>days[r[1]][(Date.parse(date)-Date.parse(start))/86400000]==='1').length;
  assert.equal(count('2026-12-12'),2585);
  assert.equal(count('2026-12-13'),2584);
  assert.equal(count('2026-12-14'),2620);
});

test('各駅の種別を使い分け、途中の時刻変更を優先する',()=>{
  const original=JRCalendar;
  try{
    global.JRCalendar={start:'2026-12-13',end:'2026-12-13',paths:[[0,1,2]],stations:['博多','竹下','笹原'],
      days:['1'],runs:[[0,0,2,0,[[2,430,-1]]]]};
    const rows=new Map([[2,[[-1,420,'区快'],[425,426,'普通'],[429,-1,'']]]]);
    const data=JRArchive.assemble(rows);
    JRLocal.setArchive(data);
    assert.equal(JRLocal.status('2026-12-13').manual,false);
    assert.equal(JRLocal.status('2027-01-01'),null);
    const kinds={};
    JRLocal.index('2026-12-13',(id,n,e)=>{
      if(!e.trip.archive)return;
      kinds[n]=e.trip.kind;
      assert.equal(e.trip.stops.at(-1)[3],430);
    });
    assert.deepEqual(kinds,{'博多':'区快','竹下':'普通'});
    JRLocal.set({start:data.start,end:data.end,trips:[]});
    assert.equal(JRLocal.status('2026-12-13').manual,true);
    JRLocal.set(null);
    assert.equal(JRLocal.status('2026-12-13').today,1);
    assert.throws(()=>JRArchive.assemble(new Map()));
  }finally{global.JRCalendar=original;JRLocal.setArchive(null);JRLocal.set(null)}
});

test('公開済み3日分から全便を復元して、駅順と発車分を照合する',{skip:!process.env.JOURNEYS_DIR},()=>{
  const refs=new Map();
  for(const [date,hash] of JRCalendar.inputs){
    const file=fs.readFileSync(path.join(process.env.JOURNEYS_DIR,date+'.json'));
    assert.equal(createHash('sha256').update(file).digest('hex'),hash);
    JRArchive.extract(JSON.parse(file),refs);
  }
  const data=JRArchive.assemble(refs);
  let count=0;
  for(const trip of data.trips){
    const {indices,r}=JRRail.calling(trip);
    assert.deepEqual(indices.map(i=>r.stations[i][0]),trip.stops.map(s=>s[0]));
    let last=-1;
    for(const stop of trip.stops){
      for(const t of stop.slice(3))if(t!==null){assert.ok(t>=last);last=t}
      count++;
    }
  }
  assert.equal(count,43703);
});

test('新幹線の各停車駅が保存済みの旅程に対応する',{skip:!process.env.JOURNEYS_DIR},()=>{
  const refs=new Map();
  for(const [date] of JRCalendar.inputs){
    JRArchive.extract(JSON.parse(fs.readFileSync(path.join(process.env.JOURNEYS_DIR,date+'.json'))),refs);
  }
  let matched=0;
  const {paths,runs}=JRShinkansenCalendar;
  for(const [name,no,p,,id,offset,local] of runs){
    if(id>=0){matched++;assert.ok(refs.has(id),name+no)}
    const known=new Map(local.map(([i,a,d])=>[i,[a,d]]));
    let last=-1;
    for(const [i,station] of paths[p].entries()){
      const [a,d]=known.get(i)||refs.get(id)[i+offset];
      if(i)assert.ok(a>=last,name+no+station);
      else assert.equal(a,-1);
      if(i===paths[p].length-1)assert.equal(d,-1);
      else assert.ok(d>=a&&d>=0&&d<27*60);
      last=d;
    }
  }
  assert.equal(matched,341);
});
