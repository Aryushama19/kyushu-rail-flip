const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../routes.js');
require('../navigation.js');
const {Routes,RailNav}=window;
test('全経路の座標・キロ程・停車駅を確認',()=>{
  assert.equal(Routes.length,73);
  assert.equal(new Set(Routes.map(r=>r.id)).size,Routes.length);
  let segments=0;
  for(const route of Routes){
    const {stations}=route;
    const nav=RailNav.build(route,stations.map((_,i)=>i));
    assert.equal(route.segments.length,stations.length-1);
    segments+=route.segments.length;
    for(let i=0;i<stations.length;i++){
      assert.ok(stations[i][0]&&stations[i][3]);
      if(i>0)assert.ok(nav.km[i]>nav.km[i-1]);
      const state=nav.status(nav.km[i],0);
      assert.equal(state.at,true);
      assert.equal(state.next,i);
      assert.equal(state.terminal,i===stations.length-1);
    }
  }
  assert.equal(segments,1662);
});
