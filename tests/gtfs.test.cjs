// Run with Node 22 or newer: node --test tests/gtfs.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const {crc32,deflateRawSync} = require('node:zlib');
globalThis.window=globalThis;
require('../gtfs.js');
const {parse,active,pack,unpack}=globalThis.RailGTFS;

// Minimal synthetic schedule, with a bus sharing the same stops as a train.
const fixture={
  agency:'\uFEFFagency_id,agency_name\r\nT,"試験, ""鉄道"""\r\n',
  routes:'route_id,agency_id,route_short_name,route_long_name,route_type\nr,T,S,試験新幹線,2\nb,T,B,路線バス,3',
  stops:'stop_id,stop_name,stop_lat,stop_lon,parent_station\np,始発,33.2,130.4,\na,のりば,,,p\nb,通過,33,131,\nc,終点,32.5,130.6,\nd,途中,32.9,130.5,',
  trips:'route_id,service_id,trip_id,trip_headsign,trip_short_name,direction_id\nr,wd,1,終点,さくら９９号,0\nr,we,2,始発,,1\nb,wd,3,除外,,0',
  calendar:'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwd,1,1,1,1,1,0,0,20261201,20261231\nwe,0,0,0,0,0,1,1,20261201,20261231',
  calendar_dates:'service_id,date,exception_type\nwd,20261214,2\nwe,20261214,1',
  stop_times:'trip_id,stop_id,stop_sequence,arrival_time,departure_time,pickup_type,drop_off_type\n1,c,99,24:12:45,,1,0\n1,a,5,,23:59:10,0,1\n1,b,7,24:00:00,24:00:00,1,1\n1,d,9,24:03:00,24:04:30,0,0\n2,c,0,8:00:00,8:00:00,0,1\n2,a,1,8:15:00,8:15:00,1,0\n3,a,0,8:15:00,8:15:00,0,1\n3,c,1,8:55:00,8:55:00,1,0'
};

function archive(changes={},options={}) {
  const head=[],tail=[];
  let offset=0;
  for (const [key,text] of Object.entries({...fixture,...changes})) {
    if (text===null) continue;
    const file=Buffer.from('test/'+key+'.txt'), raw=Buffer.from(text);
    const data=options.stored ? raw : deflateRawSync(raw);
    const h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0);
    h.writeUInt16LE(20,4);
    h.writeUInt16LE(options.encrypted ? 1:0,6);
    h.writeUInt16LE(options.stored ? 0:8,8);
    h.writeUInt32LE(options.badCRC ? 0:crc32(raw),14);
    h.writeUInt32LE(data.length,18);
    h.writeUInt32LE(options.size||raw.length,22);
    h.writeUInt16LE(file.length,26);
    const c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50,0);
    c.writeUInt16LE(20,4);
    h.copy(c,6,4);
    c.writeUInt32LE(offset,42);
    head.push(h,file,data); tail.push(c,file);
    offset+=h.length+file.length+data.length;
  }
  const e=Buffer.alloc(22),central=Buffer.concat(tail);
  e.writeUInt32LE(0x06054b50,0);
  e.writeUInt16LE(tail.length/2,8);e.writeUInt16LE(tail.length/2,10);
  e.writeUInt32LE(central.length,12);e.writeUInt32LE(offset,16);
  return new Blob([...head,central,e]);
}

test('鉄道のみ、CSV引用符、駅の順序、通過駅、方面、深夜の時刻',async()=>{
  const data=await parse(archive());
  assert.equal(data.trips.length,2);
  const [wd,we]=data.trips;
  assert.equal(wd.name,'試験新幹線');
  assert.equal(wd.company,'試験, "鉄道"');
  assert.equal(wd.type,'新幹線');
  assert.equal(wd.nameplate,'さくら');
  assert.equal(wd.number,'99');
  assert.equal(we.direction,'1');
  assert.equal(we.headsign,'始発');
  assert.deepEqual(wd.stations,[
    ['始発',33.2,130.4,'23:59','23:59'],
    ['途中',32.9,130.5,'24:03','24:04'],
    ['終点',32.5,130.6,'24:12','24:12']
  ]);
  assert.equal(we.stations[0][3],'08:00');
  assert.equal(data.start,'2026-12-01'); assert.equal(data.end,'2026-12-31');
});

test('曜日別の運行日と例外日、開始日と終了日はいずれも含む',async()=>{
  const data=await parse(archive({}, {stored:true}));
  const [wd,we]=data.trips;
  for (const date of ['2026-12-01','2026-12-11','2026-12-31']) {
    assert.equal(active(data,wd,date),true); assert.equal(active(data,we,date),false);
  }
  for (const date of ['2026-12-12','2026-12-13','2026-12-14']) {
    assert.equal(active(data,wd,date),false); assert.equal(active(data,we,date),true);
  }
  for (const date of ['2026-11-30','2027-01-01','2026-12-32',null]) {
    assert.equal(active(data,wd,date),false); assert.equal(active(data,we,date),false);
  }
});

test('calendar_dates のみの運行、JSON保存と復元、時刻未設定の途中駅',async()=>{
  const data=await parse(archive({calendar:null,calendar_dates:fixture.calendar_dates.replace('1214,2','1215,1'),
    stop_times:fixture.stop_times.replace('24:03:00,24:04:30',',')}));
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(data)))),data);
  assert.equal(data.trips[0].stations[1][3],'');
  assert.equal(data.warnings.length,1);
  assert.equal(active(data,data.trips[0],'2026-12-14'),false);
  assert.equal(active(data,data.trips[0],'2026-12-15'),true);
  assert.equal(active(data,data.trips[1],'2026-12-14'),true);
});

test('市電と間隔運行、指定終了時刻を含まない。重複する停車順をまとめて保存',async()=>{
  const data=await parse(archive({routes:fixture.routes.replace('試験新幹線,2','試験市電,0'),
    frequencies:'trip_id,start_time,end_time,headway_secs,exact_times\n2,08:05:00,08:35:00,600,0'}));
  assert.equal(data.trips.length,4);
  assert.equal(data.trips[1].estimated,true);
  assert.equal(data.trips[1].type,'普通');
  assert.equal(data.trips[1].number,'');
  assert.equal(data.trips[3].stations[0][4],'08:25');
  assert.equal(data.trips[3].stations[1][3],'08:40');
  assert.equal(pack(data).paths.length,2);
  assert.deepEqual(unpack(pack(data)),data);
});

test('破損、暗号化、容量制限、UTF-8以外は日本語で拒否',async()=>{
  await assert.rejects(parse(new Blob(['破損ファイル'])),/ZIP/);
  await assert.rejects(parse({size:33*1024*1024}),/32 MB/);
  await assert.rejects(parse(archive({}, {badCRC:true})),/ZIP/);
  await assert.rejects(parse(archive({}, {size:1})),/ZIP/);
  await assert.rejects(parse(archive({}, {size:70*1024*1024})),/上限/);
  await assert.rejects(parse(archive({}, {encrypted:true})),/パスワード/);
  await assert.rejects(parse(archive({trips:Buffer.from([255,254,0])})),/UTF-8/);
});

test('必須項目がない場合と不正な値を拒否',async()=>{
  for (const [change,pattern] of [
    [{calendar:null,calendar_dates:null},/運行日/],
    [{calendar:fixture.calendar.replace('20261231','20261233')},/運行日/],
    [{stops:null},/stops/],
    [{agency:'agency_name\n"未完'},/引用符/],
    [{routes:fixture.routes.replace('試験新幹線,2','市バス,3')},/鉄道/],
    [{stops:fixture.stops.replace('32.5','92.5')},/座標/],
    [{stop_times:fixture.stop_times.replace('24:12','00:12')},/順序/],
    [{stop_times:fixture.stop_times.replace('24:12','24:60')},/時刻/],
    [{stop_times:fixture.stop_times.replace('c,99','c,5')},/停車順/]
  ]) await assert.rejects(parse(archive(change)),pattern);
});
