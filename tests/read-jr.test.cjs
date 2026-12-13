'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crc32,deflateRawSync}=require('node:zlib');
global.self=global;
require('../jr/read-jr.js');

// Tiny synthetic data with two connecting operators, a non-JR service,
// Shimonoseki and a pair of stations on the Yamaguchi side of the strait.
const fixture={
  feed_info:'feed_publisher_name,feed_start_date,feed_end_date\njr-gtfs,20261213,20261214',
  stops:'stop_id,stop_name,stop_lat,stop_lon\n1,小倉(福岡県),33.88,130.88\n2,下関,33.95,130.92\n3,博多,33.59,130.42\n4,下山門,33.58,130.3\n5,肥後大津,32.8,130.8\n6,高森,32.8,131.1\n7,長門本山,33.94,131.17\n8,雀田,33.96,131.19',
  routes:'route_id,route_short_name,route_type,agency_id\na,a,106,JR\nb,b,106,福岡市交通局\nc,c,106,南阿蘇鉄道\nd,d,106,JR\ne,e,103,JR\nf,f,106,福岡市交通局',
  trips:'route_id,service_id,trip_id\n'+[...'abcdef'].map(k=>[k,k,k].join(',')).join('\n'),
  stop_times:'trip_id,stop_id,arrival_time,departure_time,stop_sequence\n'+
    [[1,2],[3,4],[6,5],[7,8],[1,3],[3,3]].map(([a,b],i)=>{
      const id='abcdef'[i];return id+','+a+',23:57:00,23:57:00,0\n'+id+','+b+',24:18:00,24:18:00,1';
    }).join('\n'),
  calendar_dates:'service_id,exception_type,date\na,1,20261213\nb,1,20261214\nc,1,20261213\nc,1,20261214\nd,1,20261213\ne,1,20261213\nf,1,20261213'
};
function archive(changes={},options={}) {
  const head=[],tail=[];
  let offset=0;
  for (const [key,text] of Object.entries({...fixture,...changes})) {
    if (text===null) continue;
    const file=Buffer.from(''+key+'.txt'), raw=Buffer.from(text);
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

test('全国鉄道の元ファイルと列順の異なる配布形式を読み、JR九州の普通系統と直通便のみ抽出',async()=>{
  const a=await self.readJRFile(archive());
  const b=await self.readJRFile(archive({calendar_dates:fixture.calendar_dates.split('\n').map(s=>{
    const [id,x,d]=s.split(',');return [id,d,x].join(',');
  }).join('\n')},{stored:true}));
  assert.deepEqual(a,b);
  assert.equal(a.start,'2026-12-13');assert.equal(a.end,'2026-12-14');
  assert.deepEqual(a.trips.map(t=>t.id),['a','b','c']);
  assert.deepEqual(a.trips.map(t=>t.dates),['10','01','11']);
  assert.deepEqual(a.trips[0].stops,[['小倉',33.88,130.88,1437,1437],['下関',33.95,130.92,1458,1458]]);
});

test('全国鉄道の形式違い・日付異常・破損・暗号化・過大なZIPを拒否',async()=>{
  const check=f=>assert.rejects(self.readJRFile(f));
  await check(archive({feed_info:null}));
  await check(archive({feed_info:fixture.feed_info.replace('20261213','20260231')}));
  await check(archive({stop_times:fixture.stop_times.replace('23:57','23:63')}));
  await check(archive({calendar_dates:fixture.calendar_dates.replace('20261213','20261131')}));
  await check(archive({}, {badCRC:true}));
  await check(archive({}, {encrypted:true}));
  await check(archive({}, {size:500*1024*1024}));
  await check(new Blob(['broken']));
  await check({size:97*1024*1024});
});
