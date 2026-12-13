'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../routes.js');
require('../jr/links.js');
require('../stations.js');
const {Routes, ExtraStations: stations, jrStationLink} = window;
const kyushu = new Set(['福岡県','佐賀県','長崎県','熊本県','大分県','宮崎県','鹿児島県']);
const local = stations.filter(s=>kyushu.has(s[4]));
const byName = new Map();
for (const row of stations) {
  if (!byName.has(row[0])) byName.set(row[0], []);
  byName.get(row[0]).push(row);
}
test('全国の駅名、読み、都道府県、代表路線、座標を確認', ()=>{
  assert.equal(stations.length, 9039);
  assert.equal(byName.size, 8502);
  assert.equal(new Set(stations.map(s=>s[4])).size, 47);
  assert.equal(new Set(stations.map(s=>JSON.stringify(s))).size, stations.length);
  assert.equal(local.length, 1006);
  assert.equal(new Set(local.map(s=>s[0])).size, 994);
  for (const [name, yomi, lat, lng, pref, line] of stations) {
    assert.ok(name && yomi && pref && line);
    assert.ok(lat >= 24 && lat < 46 && lng > 122 && lng < 146);
  }
});
test('内蔵経路の全停車地点とJR公式案内の全駅を照合', ()=>{
  const links = new Set();
  for (const r of Routes) for (const [name, lat, lng, yomi] of r.stations) {
    if (jrStationLink(r.id, name)) links.add(name);
    assert.ok(byName.get(name)?.some(([, y, a, b])=>
      y === yomi && Math.hypot((lat-a)*111000, (lng-b)*93000) < 300
    ), r.name+' '+name+' '+yomi);
  }
  assert.equal(links.size, 547);
  for (const n of links) assert.ok(byName.has(n));
});
test('同名異読、休止区間、臨時駅、地域の駅名変更に対応', ()=>{
  for (const [name, pref, yomi] of [
    ['別府','大分県','べっぷ'], ['別府','福岡県','べふ'],
    ['高田','長崎県','こうだ'], ['高田','福岡県','たかた'],
    ['人吉','熊本県','ひとよし'], ['人吉温泉','熊本県','ひとよしおんせん'],
    ['バルーンさが','佐賀県','ばるーんさが'], ['相良十島','熊本県','さがらとしま'],
    ['多良木青蓮寺','熊本県','たらぎしょうれんじ'], ['真幸','宮崎県','まさき'],
    ['東京','東京都','とうきょう'], ['函館','北海道','はこだて'], ['首里','沖縄県','しゅり']
  ]) assert.ok(byName.get(name)?.some(r=>r[4]===pref && r[1]===yomi), name);
});
