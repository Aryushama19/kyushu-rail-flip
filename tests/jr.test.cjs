'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../routes.js');
for(const file of ['links','local-profiles','profiles','ds','shinkansen','tokaido','shinkansen-calendar','west','east','extra','index'])require('../jr/'+file+'.js');
const {JRRail,Routes,JRProfiles,jrStationLink}=window;
const sunday='2026-12-13';
const trips=JRRail.trips(sunday);
function departures(date,line,station){
  const entries=[];
  JRRail.index(date,(id,name,e)=>{if(id===line&&name===station)entries.push(e)});
  return entries.sort((a,b)=>a.time-b.time);
}
test('JRの停車順・経路・着発時刻を照合',()=>{
  assert.equal(trips.length,611);
  assert.equal(new Set(trips.map(t=>t.id)).size,trips.length);
  for(const t of [...trips,...JRRail.trips('2026-12-14')]){
    assert.equal(t.destination,t.stops.at(-1)[0]);
    assert.equal(t.stops.at(-1)[4],null);
    const path=JRRail.calling(t);
    assert.ok(path,t.id);
    assert.equal(path.r.segments.length+1,path.r.stations.length);
    if(path.r.lines)assert.equal(path.r.lines.length,path.r.segments.length);
    let time=-1;
    t.stops.forEach(([station,lat,lon,a,d],i)=>{
      const pos=path.r.stations[path.indices[i]];
      assert.equal(pos[0],station);
      assert.ok(Math.hypot(lat-pos[1],lon-pos[2])<.006,station);
      for(const v of [a,d])if(v!==null){
        assert.ok(Number.isInteger(v)&&v>=time&&v<27*60,t.id+' '+station);
        time=v;
      }
    });
  }
  assert.deepEqual(JRRail.trips('2026-02-30'),[]);
  assert.deepEqual(JRRail.trips('2027-03-13'),[]);
});
test('九州新幹線の博多発。山陽直通便を含め、列車の到着分と発車分を分ける',()=>{
  const d=departures(sunday,'kyushu-shinkansen','博多');
  assert.equal(d.length,53);
  assert.equal(d[0].time,6*60+10);
  assert.equal(d.at(-1).time,23*60+1);
  assert.ok(d.every(e=>e.direction===1));
  const sakura=d.find(e=>e.trip.number==='401');
  assert.equal(sakura.trip.stops[sakura.index][3],7*60+56);
  assert.equal(sakura.time,7*60+58);
  assert.equal(sakura.trip.destination,'鹿児島中央');
  assert.equal(departures(sunday,'kyushu-shinkansen','鹿児島中央').length,38);
  assert.equal(window.JRShinkansenTrips('2026-09-17').length,0);
  assert.equal(window.JRShinkansenTrips('2026-09-18').length,108);
});
test('直通サービスは分岐駅の発車方向と路線で区別',()=>{
  const names=(id,n)=>new Set(departures(sunday,id,n).map(e=>e.trip.name));
  assert.deepEqual([...names('sasaguri','博多')],['かいおう']);
  assert.ok(names('kagoshima','博多').has('ソニック'));
  assert.ok(!names('kagoshima','小倉').has('にちりん'));
  assert.ok(!names('sanyo','門司').has('きらめき'));
  assert.ok(!names('nippo','小倉').has('かささぎ'));
  assert.ok(names('nagasaki','鳥栖').has('リレーかもめ'));
  assert.ok(names('nishi-kyushu-shinkansen','武雄温泉').has('かもめ'));
  assert.ok(names('kyudai','由布院').has('ゆふいんの森'));
});
test('博多南線の平日・土曜・日祝切替、観光列車の運転日',()=>{
  const cases=[['2026-12-14','平日',28],['2026-12-12','土曜',25],[sunday,'日祝',25],['2027-01-11','日祝',25]];
  for(const [date,day,length] of cases){
    assert.equal(JRRail.dayType(date),day);
    assert.equal(departures(date,'hakata-minami','博多南').length,length);
    assert.equal(departures(date,'hakata-minami','博多').length,28);
  }
  assert.equal(window.JRDesignTrips(sunday).length,24);
  assert.equal(window.JRDesignTrips('2027-03-01').length,0);
  assert.ok(!window.JRDesignTrips('2027-01-01').some(t=>t.name==='海幸山幸'));
});
test('手動用の停車駅例とJRの公式駅別リンク',()=>{
  assert.equal(JRProfiles.length,95);
  const urls=new Set();
  for(const r of Routes)for(const [name] of r.stations){
    const url=jrStationLink(r.id,name);
    if(!url)continue;
    assert.ok(r.company.includes('JR'));
    assert.ok(url.startsWith('https://www.jrkyushu-timetable.jp/'));
    urls.add(url);
  }
  assert.equal(urls.size,547);
  for(const profile of JRProfiles){
    const stations=Routes.find(r=>r.id===profile.id).stations.map(s=>s[0]);
    let prev=-1;
    for(const s of profile.stops){
      const i=stations.indexOf(s);
      assert.ok(i>prev,profile.name+' '+s);
      prev=i;
    }
  }
});

test('小倉と博多の山陽新幹線。両経路の上下別、終着、運転日を確認',()=>{
  for(const line of ['sanyo-shinkansen','sanyo-kyushu']){
    const list=departures(sunday,line,'小倉');
    for(const [dir,counts] of [[-1,[45,1,21,19,8,0]],[1,[44,2,22,20,8,1]]]){
      const side=list.filter(e=>e.direction===dir);
      assert.equal(side.length,dir<0?94:97);
      assert.deepEqual(['のぞみ','ひかり','こだま','さくら','みずほ','つばめ'].map(
        n=>side.filter(e=>e.trip.name===n).length),counts);
    }
    assert.equal(list.length,new Set(list.map(e=>e.trip.id)).size);
    const hakata=departures(sunday,line,'博多').filter(e=>e.direction===-1);
    assert.equal(hakata.length,97);
    const ending=hakata.filter(e=>e.trip.destination==='小倉');
    assert.equal(ending.length,3);
    assert.ok(ending.every(e=>!list.some(v=>v.trip.id===e.trip.id)));
    const nozomi=list.find(e=>e.trip.name==='のぞみ'&&e.trip.number==='2');
    assert.equal(nozomi.time,6*60+18);
    assert.equal(nozomi.trip.stops[nozomi.index][3],6*60+17);
    assert.equal(nozomi.trip.destination,'東京');
    const path=JRRail.calling(nozomi.trip);
    const border=path.r.stations.findIndex(s=>s[0]==='新大阪');
    assert.deepEqual(path.r.lines.slice(border-1,border+1),['東海道新幹線','山陽新幹線']);
    assert.ok(path.indices.every((i,k)=>!k||i<path.indices[k-1]));
    const monday=departures('2026-12-14',line,'小倉');
    assert.equal(monday.filter(e=>e.direction<0).length,83);
    assert.equal(monday.filter(e=>e.direction>0).length,88);
    assert.equal(departures('2026-12-30',line,'小倉').filter(e=>e.trip.name==='のぞみ').length,127);
  }
  assert.ok(!departures(sunday,'kyushu-shinkansen','博多').some(e=>e.trip.name==='のぞみ'));
  assert.ok(departures(sunday,'sanyo-shinkansen','西明石').some(e=>e.trip.number==='747'&&e.time===554));
});
test('冬の新幹線。全運転日の号数と駅順、異なる始発駅、期間外の基本ダイヤ',()=>{
  const data=window.JRShinkansenCalendar;
  const span=(Date.parse(data.end)-Date.parse(data.start))/86400000+1;
  assert.equal(span,101);
  const unique=new Set();
  for(let i=0;i<span;i++){
    const date=new Date(Date.parse(data.start)+i*86400000).toISOString().slice(0,10);
    const runs=JRRail.trips(date).filter(t=>t.kind==='新幹線');
    assert.equal(runs.length,new Set(runs.map(t=>t.name+t.number)).size);
    for(const t of runs){
      const key=JSON.stringify([t.id,t.stops]);
      if(unique.has(key))continue;
      unique.add(key);
      const path=JRRail.calling(t);
      assert.ok(path);
      assert.deepEqual(path.indices.map(i=>path.r.stations[i][0]),t.stops.map(s=>s[0]));
      assert.equal(t.stops[0][3],null);
      assert.equal(t.stops.at(-1)[4],null);
    }
  }
  assert.equal(unique.size,410);
  const find=(date,name,n)=>JRRail.trips(date).find(t=>t.name===name&&t.number===n);
  assert.equal(find('2026-11-27','さくら','783').stops[0][0],'広島');
  assert.equal(find('2026-11-28','さくら','783').stops[0][0],'新大阪');
  assert.equal(find('2027-01-02','のぞみ','206').destination,'品川');
  assert.equal(find(sunday,'のぞみ','99').stops[0][0],'品川');
  assert.equal(find('2027-03-01','のぞみ','2'),undefined);
  assert.ok(find('2027-03-01','さくら','401'));
});
