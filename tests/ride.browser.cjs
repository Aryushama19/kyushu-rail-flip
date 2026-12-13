// Browser-only GPS workflow. Use simulated fixes, with all network calls blocked.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({locale:'ja-JP',hasTouch:true,reducedMotion:'reduce',viewport:{width:320,height:568}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route('https://**/*',r=>r.abort());
    await page.addInitScript(()=>{
      const time=Date.parse('2026-12-13T06:08:30+09:00');
      Date.now=()=>time;
      const coords={latitude:33.7430533,longitude:130.6495231,heading:62,speed:55,accuracy:10};
      window.calls=[];
      window.sample=sessionStorage.getItem('sample')||'ok';
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:sessionStorage.getItem('permission')||'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        getCurrentPosition(ok,fail){
          calls.push('search');
          if(sample==='denied')return fail({code:1});
          if(sample==='waiting'){window.release=()=>ok({timestamp:time,coords});return}
          const extra=sample==='remote'?{latitude:38}:sample==='poor'?{accuracy:500}:{};
          ok({timestamp:time,coords:{...coords,...extra}});
        },
        watchPosition(ok){calls.push('watch');ok({timestamp:time,coords});return 7},
        clearWatch(id){calls.push('stop'+id)}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    const read=id=>page.locator('#'+id).getAttribute('data-value');
    await page.evaluate(()=>window.sample='denied');
    await page.click('#findTrain');
    await page.waitForSelector('#rideState:has-text("許可されていません")');
    for(const [sample,text] of [['poor','測位精度が足りません'],['remote','見つかりません'],['ok','GPS案内']]){
      await page.evaluate(s=>window.sample=s,sample);
      await page.click('#rideRetry');
      await page.waitForSelector('#rideState:has-text("'+text+'")');
    }
    await page.click('#closeBtn');
    assert.equal(await read('service'),'さくら');
    assert.equal(await page.evaluate(()=>calls.includes('watch')),false);
    await page.evaluate(()=>sessionStorage.setItem('permission','granted'));
    await page.reload();
    await page.waitForSelector('.rideChoice');
    const first=page.locator('.rideChoice').first();
    assert.match(await first.textContent(),/のぞみ2号.*東京/);
    assert.deepEqual(await page.evaluate(()=>calls),['search']);
    assert.equal(await page.evaluate(()=>document.querySelector('#body').scrollWidth>document.querySelector('#body').clientWidth),false);
    await first.click();
    assert.equal(await read('station'),'小倉');
    assert.equal(await read('dest'),'東京');
    assert.equal(await read('kmh'),'198.0');
    assert.equal(await page.textContent('#status'),'GPS受信中');
    assert.ok(+await read('nextkm')>20&&+await read('nextkm')<35);
    await page.click('#geo');
    assert.deepEqual(await page.evaluate(()=>calls),['search','watch','stop7']);
    await page.click('#findTrain');
    await page.uncheck('#rideAuto');
    await page.click('#rideTimetable');
    await page.waitForSelector('#stationSelect');
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    await page.click('#findTrain');
    await page.check('#rideAuto');
    await page.evaluate(()=>sessionStorage.setItem('sample','waiting'));
    await page.reload();
    await page.waitForFunction(()=>window.release);
    await page.click('#settings');
    await page.evaluate(()=>window.release());
    await page.waitForSelector('#edit');
    assert.equal(await page.locator('#ridePanel').count(),0);
    assert.deepEqual(errors,[]);
    console.log('起動時の検索、許可・精度・該当なし、再検索、乗車選択、GPS停止、設定変更を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
