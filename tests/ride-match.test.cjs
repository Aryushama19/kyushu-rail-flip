'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
for(const file of ['navigation','ride-match','routes','timetable','jr/shinkansen','jr/tokaido',
  'jr/shinkansen-calendar','jr/west','jr/east','jr/extra','jr/ds','jr/index'])require('../'+file+'.js');

const date='2026-12-13';
const fix=(latitude,longitude,heading=null,speed=null,accuracy=10)=>({coords:{latitude,longitude,heading,speed,accuracy}});
function group(trips,id){
  const entries=new Map();
  for(const trip of trips)trip.stops.slice(0,-1).forEach(([name,,,,time],index)=>{
    if(!Number.isFinite(time))return;
    if(!entries.has(name))entries.set(name,[]);
    entries.get(name).push({trip,index,time,direction:trip.direction});
  });
  return {id,entries};
}
const simple=trip=>({r:{stations:trip.stops},indices:trip.stops.map((s,i)=>i)});
test('日本時間午前3時に運行日を切り替え、土曜深夜の地下鉄を検索',()=>{
  const clock=RideMatch.clock(Date.parse(date+'T00:41:00+09:00'));
  assert.deepEqual(clock,{date:'2026-12-12',minute:1481,time:'00:41',afterMidnight:true});
  assert.equal(RideMatch.clock(Date.parse(date+'T02:59:59+09:00')).date,'2026-12-12');
  assert.equal(RideMatch.clock(Date.parse(date+'T03:00:00+09:00')).date,date);
  const metro=KyushuTimetable.trips(clock.date).filter(t=>t.line==='空港線');
  const [result]=RideMatch.rank([group(metro,'line-99905')],clock.minute,fix(33.5918088,130.4174095,312,6.28),simple);
  assert.equal(result.trip.destination,'姪浜');
  assert.equal(result.trip.stops[result.index][0],'博多');
});
test('小倉発着の新幹線を線形で検索し、駅停車時は次に出る区間を使う',()=>{
  const trains=JRRail.trips(date).filter(t=>t.kind==='新幹線');
  const groups=['sanyo-kyushu','sanyo-shinkansen'].map(id=>group(trains,id));
  for(const [minute,position,from] of [
    [368.5,fix(33.7430533,130.6495231,62,55),'博多'],
    [377.5,fix(33.88712,130.883455,null,0),'小倉'],
    [386.5,fix(34.0748781,131.0544036,97,67),'小倉']
  ]){
    const results=RideMatch.rank(groups,minute,position,JRRail.calling);
    const {trip,index,lineId}=results[0];
    assert.equal(trip.name+trip.number,'のぞみ2');
    assert.equal(trip.stops[index][0],from);
    assert.equal(lineId,'sanyo-shinkansen');
    assert.equal(results.filter(x=>x.trip===trip).length,1);
    assert.ok(results.length<=8);
  }
});
test('並走、逆方向、時刻差、位置不明、終着駅の扱い',()=>{
  const a=['甲',33,130,null,600],b=['乙',33,130.02,602,null];
  const out={stops:[a,b],kind:'普通',destination:'乙',routeId:'local',classes:['快速'],direction:1};
  const back={...out,stops:[['乙',33,130.02,null,600],['甲',33,130,602,null]],destination:'甲',direction:-1};
  const groups=[group([out,back],'local')];
  const search=(pos,minute=601)=>RideMatch.rank(groups,minute,pos,simple);
  assert.equal(search(fix(33,130.01,90,14))[0].kind,'快速');
  assert.equal(search(fix(33,130.01,270,14))[0].trip,back);
  assert.equal(search(fix(33,130.01)).length,2);
  assert.equal(search(fix(33,130.01),606).length,2);
  assert.deepEqual(search(fix(33,130.01),635),[]);
  assert.deepEqual(search(fix(33.02,130.01)),[]);
  for(const bad of [null,{},fix(NaN,130),fix(33,130,null,0,300)])assert.deepEqual(search(bad),[]);
  assert.deepEqual(search(fix(33,130.02,null,0),602).map(x=>x.trip),[back]);
});
