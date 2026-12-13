'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
global.window=global;
require('../routes.js');
require('../jr/tokaido.js');
require('../transfers.js');

function at(id,name,...otherLines){
  const route=Routes.find(r=>r.id===id);
  const station=route.stations.find(s=>s[0]===name);
  return Transfers.connections(station,[route.name,...otherLines]);
}

test('interchanges include nearby tram stops and differently named stations',()=>{
  assert.deepEqual(at('kyushu-shinkansen','熊本'),['鹿児島本線','豊肥本線','三角線','熊本市電A系統']);
  assert.ok(at('line-99922','熊本駅前').includes('九州新幹線'));
  assert.deepEqual(at('line-36001','西鉄福岡（天神）'),['地下鉄空港線','地下鉄七隈線']);
  assert.deepEqual(at('nishi-kyushu-shinkansen','諫早'),['長崎本線','大村線','島原鉄道線']);
  assert.ok(at('sanyo-shinkansen','小倉').includes('北九州モノレール'));
  assert.ok(at('sanyo-shinkansen','広島').includes('山陽本線'));
});

test('homonyms, non-interchanges and stops on shared tracks stay quiet',()=>{
  for(const [id,name] of [['nippo','別府'],['hitahiko','志井'],['kyushu-shinkansen','新大牟田'],
    ['kagoshima','西熊本'],['line-99922','通町筋']]){
    assert.deepEqual(at(id,name),[],name);
  }
  assert.deepEqual(Transfers.connections(['博多',34,134],['山陽新幹線']),[]);
});

test('through services omit both segments, preserving other connections at junctions',()=>{
  assert.deepEqual(at('sanyo-shinkansen','博多','九州新幹線'),
    ['鹿児島本線','福北ゆたか線','博多南線','地下鉄空港線','地下鉄七隈線']);
  assert.deepEqual(at('kagoshima','久留米','久大本線'),['九州新幹線']);
  assert.deepEqual(at('line-99905','姪浜','筑肥線'),[]);
  assert.deepEqual(at('fukuhoku','吉塚'),['鹿児島本線']);
  assert.deepEqual(at('fukuhoku','桂川'),['原田線']);
  assert.deepEqual(at('chikuhi','唐津'),['唐津線']);
  assert.ok(at('nippo','小倉').includes('日田彦山線'));
});
