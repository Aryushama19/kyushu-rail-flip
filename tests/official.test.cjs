'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../routes.js');
require('../jr/links.js');
const {jrStationLink,jrOfficialLinks,Routes}=window;
const now=Date.parse('2026-12-13T12:00:00+09:00');
const base='https://www.jrkyushu-timetable.jp/cgi-bin/sp/sp-tt_';
const get=(line,station,direction,kind='',date='2026-12-14',time=now)=>
  jrOfficialLinks({line,station,direction,date},kind,time);

test('JR九州公式へのリンクは駅別の一覧を残し、JRの経路と方面だけを指定する',()=>{
  const stations=new Set();
  let count=0;
  for(const r of Routes)for(const [i,[station]] of r.stations.entries()){
    const list=jrStationLink(r.id,station);
    if(!list){
      assert.equal(get(r.id,station,'1'),null);
      continue;
    }
    const id=list.slice(-5);
    assert.equal(list,base+'list.cgi/'+id);
    for(const direction of [-1,1]){
      const links=get(r.id,station,direction);
      assert.equal(links.list,list);
      if(!r.stations[i+direction]||r.id==='subway-chikuhi'&&(station==='博多'||station==='姪浜'&&direction<0)){
        assert.equal(links.href,list);
      }else{
        assert.ok(links.href.startsWith(base+'dep.cgi/'+id));
        assert.match(links.href,/0[0-6]\/\?d=20261214#spContainer$/);
        stations.add(station);
        count++;
      }
    }
  }
  assert.equal(stations.size,547);
  assert.equal(count,2132);
  assert.equal(get('gtfs-1','博多',1),null);
  assert.equal(get('kagoshima','未知の駅',1),null);
  assert.equal(get('nippo','宮崎','').href,base+'list.cgi/28903');
  assert.equal(get('nippo','宮崎','to-大分').href,base+'list.cgi/28903');
});

test('博多・大分の種別別ページと、同じ区間を通る別路線・直通列車を区別する',()=>{
  for(const [line,name,dir,kind,key] of [
    ['kagoshima','博多','1','','2828302'],
    ['kagoshima','博多',1,'普通','2828302l'],
    ['kagoshima','博多',-1,'快速','2828301l'],
    ['hakata-takeo','博多',1,'特急','2828302e'],
    ['hakata-oita','博多',1,'特急','2828301e'],
    ['fukuhoku','博多',-1,'普通','2828303'],
    ['sanyo-kyushu','博多',1,'新幹線','2828300'],
    ['sanyo-kyushu','博多',-1,'新幹線','2828304'],
    ['kyushu-shinkansen','新鳥栖',1,'新幹線','0829101'],
    ['nagasaki','新鳥栖',-1,'普通','0829102'],
    ['nippo','大分',-1,'区快','2874200l'],
    ['nippo','宮崎',1,'特急','2890301'],
    ['miyazaki-oita','宮崎',1,'普通','2890302'],
    ['nichinan','宮崎',1,'普通','2890302'],
    ['hakata-oita','小倉',-1,'特急','2815502'],
    ['hakata-oita','小倉',1,'特急','2815503'],
    ['hitahiko','小倉',1,'普通','2815504'],
    ['kagoshima','八代',-1,'普通','2872700']
  ])assert.equal(get(line,name,dir,kind).href,base+'dep.cgi/'+key+'/?d=20261214#spContainer');
});

test('日付の妥当性と日本時間の4時切替。範囲外は公式の初期日を表示',()=>{
  const day=(date,time)=>get('nippo','宮崎',1,'',date,time);
  assert.equal(day('2026-12-12',Date.parse('2026-12-13T03:59:59+09:00')).date,'2026-12-12');
  assert.equal(day('2026-12-12',Date.parse('2026-12-13T04:00:00+09:00')).date,undefined);
  assert.equal(day('2027-02-28').date,'2027-02-28');
  for(const invalid of ['2026-12-12','2027-02-29','2027-03-01','2026-12-13&x=1','']){
    assert.equal(day(invalid).href,base+'dep.cgi/2890301/#spContainer');
  }
});
