// Exercise the real GPS callback and animation frames with a virtual clock.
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
    const start=Date.parse('2026-12-14T08:00:00+09:00');
    await page.clock.install({time:new Date(start)});
    await page.clock.pauseAt(new Date(start+60000));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok,fail){window.fix=ok;window.lost=()=>fail({code:2});return 7},
        clearWatch(){}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.evaluate(()=>{
      const nav=RailNav.build(Routes[0],[0,1,2,6,7,8,9,10,11]);
      window.send=(remaining,speed)=>{
        const [latitude,longitude]=nav.pointAt(nav.km[6]-remaining);
        fix({timestamp:Date.now(),coords:{latitude,longitude,speed,accuracy:5}});
      };
      document.getElementById('geo').click();
      send(8,50);
    });
    const read=()=>page.evaluate(()=>Object.fromEntries(
      ['kmh','nextkm','customkm','endkm','station','phase'].map(id=>[id,document.getElementById(id).dataset.value.trim()])));
    const first=await read();
    assert.equal(first.kmh,'180.0');
    assert.equal(first.nextkm,'8.00');
    await page.clock.runFor(1000);
    await page.evaluate(()=>send(7.95,52));
    const frames=[await read()];
    for(let i=0;i<10;i++){
      await page.clock.runFor(100);
      frames.push(await read());
    }
    const speeds=frames.map(f=>Number(f.kmh));
    assert.ok(new Set(speeds.filter(v=>v>180&&v<187.2)).size>=3);
    assert.equal(speeds.at(-1),187.2);
    for(const id of ['nextkm','customkm','endkm']){
      const values=frames.map(f=>Number(f[id]));
      assert.ok(new Set(values).size>=3,id+' should advance between fixes');
      assert.ok(values.every((v,i)=>!i||v<=values[i-1]),id+' should not jump back');
    }

    // Interrupt an active transition. Old frames must not restore invalid data.
    await page.evaluate(()=>send(7.898,50));
    await page.clock.runFor(200);
    await page.evaluate(()=>lost());
    await page.clock.runFor(800);
    const missing=await read();
    assert.equal(missing.kmh,'---.-');
    for(const id of ['nextkm','customkm','endkm'])assert.equal(missing[id],'---.--');
    await page.evaluate(()=>send(7.85,48));
    const resumed=await read();
    assert.equal(resumed.kmh,'172.8');
    assert.equal(resumed.nextkm,'7.85');

    // The next call can cross the 1 km boundary while the other meters stay in km.
    await page.evaluate(()=>{
      const geo=document.getElementById('geo');
      geo.click();geo.click();send(1.01,20);
    });
    const units=()=>page.locator('.meter .unit').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')));
    assert.equal((await read()).nextkm,'1.01');
    await page.clock.runFor(1000);
    assert.deepEqual(await units(),['m','km','km']);
    const metres=Number((await read()).nextkm);
    assert.ok(metres===990||metres===991);
    await page.evaluate(()=>document.getElementById('pick').click());
    const choice=page.locator('#choices button').filter({hasText:'熊本'}).first();
    assert.ok((await choice.textContent()).endsWith(metres+' m'));
    await choice.evaluate(b=>b.click());
    assert.deepEqual(await units(),['m','m','km']);
    await page.evaluate(()=>lost());
    assert.deepEqual(await units(),['km','km','km']);

    // Restart very near Kumamoto. Only a new fix can confirm arrival.
    await page.evaluate(()=>{
      const geo=document.getElementById('geo');
      geo.click();geo.click();send(.01,15);
    });
    await page.clock.runFor(1200);
    assert.equal((await read()).nextkm,'1');
    assert.equal((await read()).station,'熊本');
    assert.equal((await read()).phase,'まもなく');
    await page.evaluate(()=>send(0,0));
    await page.clock.runFor(1100);
    const stopped=await read();
    assert.equal(stopped.phase,'ただいま');
    assert.equal(stopped.nextkm,'0');
    assert.equal(stopped.customkm,'0');
    assert.deepEqual(await units(),['m','m','km']);
    assert.equal(stopped.kmh,'0.0');
    await page.clock.runFor(2000);
    assert.deepEqual(await read(),stopped);
    assert.deepEqual(errors,[]);
    console.log('1秒間隔の測位、計器の中間表示、受信エラーと復帰、停車駅の判定を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
