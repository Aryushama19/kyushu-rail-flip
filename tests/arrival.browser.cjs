// A late train must finish counting down to its current stop before the next leg.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({locale:'ja-JP',viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    const departure=Date.parse('2026-12-14T08:01:00+09:00');
    await page.clock.install({time:new Date(departure-60000)});
    await page.clock.pauseAt(new Date(departure-2000));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok){window.fix=ok;return 1},clearWatch(){}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.evaluate(()=>{
      const stops=[['始発',33,130,null,475],['途中駅',33.02,130,480,481],['終点',33.04,130,486,null]];
      const nav=RailNav.build({stations:stops},[0,1,2]);
      window.select=(minute=481)=>{
        stops[1][4]=minute;
        chooseTrip({id:'arrival',routeId:'test',company:'試験鉄道',line:'試験線',
          kind:'普通',destination:'終点',date:'2026-12-14',stops},0);
      };
      window.send=(metres,speed)=>{
        const [latitude,longitude]=nav.pointAt(nav.km[1]-metres/1000);
        fix({timestamp:Date.now(),coords:{latitude,longitude,speed,accuracy:5}});
      };
      select();
      document.getElementById('geo').click();
      send(50,3);
    });
    const meter=()=>page.evaluate(()=>{
      const el=document.getElementById('nextkm');
      return el.dataset.value.trim()+' '+el.nextElementSibling.getAttribute('aria-label');
    });
    const send=(m,speed)=>page.evaluate(([m,s])=>send(m,s),[m,speed]);
    assert.equal(await meter(),'50 m','徐行中の残り50 m');
    await page.clock.runFor(2200);
    assert.match(await meter(),/^(4[0-9]|50) m$/,'発車時刻を過ぎても途中駅までの距離');
    for(const remaining of [32,12,4,1]){
      await page.clock.fastForward(5000);
      await send(remaining,Math.min(4,remaining));
      assert.equal(await meter(),remaining+' m');
    }
    await page.clock.runFor(1000);
    assert.equal(await meter(),'1 m','測位の合間の推定だけで到着させない');
    async function checkArrival(offset){
      await send(offset,0);
      assert.equal(await meter(),'0 m','到着時は必ず0 mを経由');
      await page.clock.runFor(500);
      assert.equal(await meter(),'0 m');
      await send(offset,0);
      await page.clock.runFor(650);
      assert.equal(await meter(),'2.22 km','発車時刻を過ぎたら次の駅へ');
    }
    await checkArrival(0);

    // Two consecutive positions straddle the station without ever measuring 0 m.
    await page.evaluate(()=>{select();send(1,3)});
    await page.clock.runFor(1000);
    assert.equal(await meter(),'1 m');
    await checkArrival(-2);
    // A tunnel can hide the whole approach, including the 'soon' announcement.
    await page.evaluate(()=>{select();send(1200,25)});
    await page.clock.fastForward(65000);
    await page.clock.runFor(100);
    assert.equal(await meter(),'---.-- km');
    await checkArrival(0);

    // Cross at more than 15 km/h, bypassing the stationary platform state.
    await page.evaluate(()=>{select();send(5,6)});
    await page.clock.runFor(1000);
    await send(-1,6);
    assert.equal(await meter(),'0 m');
    await page.clock.runFor(1100);
    assert.equal(await meter(),'2.22 km');

    // The same crossing before the scheduled time must keep zero.
    await page.evaluate(()=>{select(484);send(5,6)});
    await page.clock.runFor(1000);
    await send(-1,6);
    await page.clock.runFor(1500);
    assert.equal(await meter(),'0 m');

    // The terminal has no following leg.
    await page.clock.fastForward(120000);
    await send(-2225,0);
    await page.clock.runFor(1500);
    assert.equal(await meter(),'0 m');
    assert.deepEqual(errors,[]);
    console.log('徐行中に発車時刻を過ぎた場合と測位で駅をまたいだ場合の0 m表示を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
