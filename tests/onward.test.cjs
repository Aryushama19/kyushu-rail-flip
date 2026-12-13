'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
for(const f of ['routes','jr/tokaido','transfers','onward'])require('../'+f+'.js');
const {prepare,reference,candidates,search,preview}=Onward;
const point=['南福岡',33.54,130.46],before=['笹原',33.55,130.46],after=['春日',33.53,130.46];
const ctx={point,before,previous:before,index:1,incoming:'鹿児島本線',terminal:true,journey:{}};
function trip(id,time,to=after,from=point){
  return {id,routeId:'kagoshima',kind:'普通',destination:to[0],
    stops:[[...from,null,time],[...to,time+3,null]]};
}
function group(trips,id='kagoshima',name='鹿児島本線'){
  const entries=new Map();
  for(const t of trips){
    const station=t.stops[0][0];
    if(!entries.has(station))entries.set(station,[]);
    entries.get(station).push({trip:t,index:0,time:t.stops[0][4],direction:t.destination===before[0]?-1:1});
  }
  return {id,route:{name,stations:[before,point,after]},entries};
}
test('same-line onward journeys exclude turnbacks, the current train and duplicate views',()=>{
  const trains=[trip('late',522),trip('a',504),trip('turnback',508,before),trip('b',511),trip('own',512)];
  const data=prepare([group(trains,'joined','鹿児島・長崎本線'),group(trains)]);
  const actual=candidates(ctx,data,{minute:500,source:trains[4]},5);
  assert.deepEqual(actual.map(r=>[r.entry.trip.id,r.wait,r.line]),[['b',11,'鹿児島本線'],['late',22,'鹿児島本線']]);
  assert.equal(preview(ctx,actual)[0].destination,'春日');
  assert.deepEqual(preview({...ctx,terminal:false},actual),[]);
});

test('transfer time and 24:xx use minutes on one service day',()=>{
  const data=prepare([group([trip('before',1430),trip('too soon',1439),trip('late',1560),trip('night',1441)])]);
  assert.deepEqual(candidates(ctx,data,{minute:1438},3).map(r=>r.entry.trip.id),['night']);
  assert.equal(preview(ctx,candidates(ctx,data,{minute:1438},3))[0].time,'24:01');
  assert.equal(candidates(ctx,data,{minute:1438},5).length,0);
});

test('same-minute terminal connections use real arrivals and do not lower the margin for other lines',()=>{
  const schedule={id:'own',routeId:'kagoshima',times:[[null,420],[500,null]]};
  const ride={...ctx,journey:{schedule}};
  const data=prepare([
    group([trip('own',500),trip('reverse',500,before),trip('missed',499),trip('first',500),
      {...trip('estimate',500),estimated:true},trip('next',515)]),
    group([trip('other',501)],'branch','支線')
  ]);
  const ref=reference(ride,data,{minute:495});
  const {auto,rows}=search(ride,data,ref);
  assert.equal(auto,0);
  assert.deepEqual(rows.map(r=>r.entry.trip.id),['first','next']);
  assert.equal(preview(ride,rows)[0].wait,0);
  assert.equal(search({...ride,terminal:false},data,ref).auto,5);
  assert.equal(search(ride,data,reference({...ride,gps:true},data,{minute:501})).auto,5);
  schedule.estimated=true;
  assert.equal(search(ride,data,reference(ride,data,{minute:495})).auto,5);
  schedule.estimated=false;
  schedule.times[1]=[null,500];
  assert.equal(search(ride,data,reference(ride,data,{minute:495})).auto,5);
});

test('an earlier local train and a connecting limited express can share the board',()=>{
  const data=prepare([group([trip('local',505),{...trip('limited',510),kind:'特急',name:'接続列車'}]),
    group([trip('other',506)],'branch','支線')]);
  const rows=candidates(ctx,data,{minute:500},5);
  const board=preview({...ctx,journey:{kind:'特急'}},rows);
  assert.deepEqual(board.map(r=>[r.service,r.wait]),[['鹿児島本線',5],['接続列車',10]]);
});

test('distant homonyms are ignored, the boarding stop is explicit for nearby trams',()=>{
  const place=['熊本',32.79,130.69],tram=['熊本駅前',32.79,130.691];
  const data=prepare([group([trip('tram',514,after,tram),trip('distant',512,after,['熊本',33,130])],'tram','熊本市電Ａ系統')]);
  const actual=candidates({...ctx,point:place},data,{minute:500},5);
  assert.deepEqual(actual.map(r=>[r.station,r.walk]),[['熊本駅前',true]]);
  assert.deepEqual(preview(ctx,actual),[]);
  assert.deepEqual(candidates({...ctx,point:place},data,{minute:514},0),[]);
});

test('scheduled, delayed GPS, missing arrival and missing service are distinguished',()=>{
  const date='2026-12-13',clock={minute:511.1,date},schedule={times:[[null,489],[500,501]]};
  const data=prepare([]),journey={date,schedule};
  const when=(gps=false)=>reference({...ctx,journey,gps,speed:60,remaining:.51},data,clock);
  assert.equal(when().minute,500);
  assert.equal(when(true).minute,512);
  schedule.times[1][0]=null;
  assert.equal(when().reason,'発時刻基準');
  schedule.times[1][1]=null;
  assert.equal(when().reason,'現在時刻基準');
});
