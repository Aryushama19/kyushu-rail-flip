'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window=global;
require('../routes.js');
require('../station-codes.js');

const get=(...args)=>StationCodes.lookup(...args)?.code||'';

test('同名の駅を路線で区別し、別路線の番号を補わない',()=>{
  assert.equal(get('鹿児島本線','博多'),'00');
  assert.equal(get('九州新幹線','博多'),'');
  assert.equal(get('博多南線','博多'),'');
  assert.equal(get('福岡市地下鉄空港線','博多'),'K11');
  assert.equal(get('福岡市地下鉄七隈線','博多'),'N18');
  assert.equal(get('鹿児島本線','小倉'),'JA28');
  assert.equal(get('山陽本線','小倉'),'JA51');
  assert.equal(get('日豊本線','小倉'),'JF01');
  assert.equal(get('北九州モノレール','小倉'),'01');
  assert.equal(get('山陽新幹線','小倉'),'');
  assert.equal(get('鹿児島本線','荒尾'),'JB28');
  assert.equal(get('鹿児島本線','熊本'),'');
});

test('筑豊本線の分岐駅は隣接駅から番号を選択する',()=>{
  assert.equal(get('筑豊本線','折尾','本城'),'JE01');
  assert.equal(get('筑豊本線','折尾','東水巻'),'JC26');
  assert.equal(get('筑豊本線','桂川','天道'),'JC11');
  assert.equal(get('筑豊本線','桂川','上穂波'),'JG01');
  assert.equal(get('筑豊本線','桂川'),'');
});

test('欠番、接尾文字、ゼロの有無、全半角を区別して表示する',()=>{
  assert.equal(get('筑豊電気鉄道線','熊西'),'CK03');
  assert.equal(get('熊本電鉄本線','亀井'),'KD10');
  assert.equal(get('長崎電軌1系統','昭和町通'),'13A');
  assert.equal(get('熊本市電A系統','熊本駅前'),'3');
  assert.equal(get('熊本市電Ｂ系統','上熊本'),'B1');
  assert.equal(get('鹿児島市電１系統','郡元'),'T16');
  assert.equal(get('鹿児島市電２系統','郡元'),'N20');
  assert.equal(get('平成筑豊鉄道糸田線','金田'),'HC10');
  assert.equal(get('西鉄太宰府線','西鉄二日市'),'T13');
  assert.equal(get('西鉄貝塚線','貝塚'),'NK01');
});

test('長崎電軌の13Aは下段だけに収め、同じ枠では3桁分を確保する',()=>{
  const special=StationCodes.lookup('長崎電軌1系統','昭和町通');
  const next=StationCodes.lookup('長崎電軌1系統','住吉');
  assert.equal(special.top,'');
  assert.equal(special.bottom,'13A');
  assert.equal(special.frame.columns,3);
  assert.equal(special.frame,next.frame);
  assert.equal(StationCodes.lookup('鹿児島本線','小倉').frame.columns,2);
});

test('すべての駅番号を各枠の最大桁数で表示できる',()=>{
  const covered=new Set(),maxima=new Map();
  for(const line of Routes){
    for(const [i,[name]] of line.stations.entries()){
      for(const neighbor of [line.stations[i-1],line.stations[i+1]]){
        if(!neighbor)continue;
        const entry=StationCodes.lookup(line.name,name,neighbor[0]);
        if(!entry)continue;
        covered.add(line.id+'|'+name);
        assert.ok(StationCodes.frames.includes(entry.frame));
        assert.ok(['square','circle'].includes(entry.frame.shape));
        assert.match(entry.frame.color,/^#[0-9a-f]{6}$/i);
        assert.match(entry.top,/^[A-Z0-9]*$/);
        assert.match(entry.bottom,/^[A-Z0-9]+$/);
        maxima.set(entry.frame,Math.max(maxima.get(entry.frame)||2,entry.top.length,entry.bottom.length));
        assert.equal(entry.top+entry.bottom,entry.code);
      }
    }
  }
  assert.equal(covered.size,622);
  for(const [frame,n] of maxima)assert.equal(frame.columns,n);
});
