// An early arrival must keep the next-stop meter at zero until departure.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    // 08:00 JST is still the previous day in the device's time zone.
    const page=await browser.newPage({timezoneId:'UTC',locale:'ja-JP',viewport:{width:390,height:844}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    const arrival=Date.parse('2026-12-14T08:00:00+09:00');
    await page.clock.install({time:new Date(arrival-60000)});
    await page.clock.pauseAt(new Date(arrival));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok,fail){
          window.lost=()=>fail({code:2});
          window.send=(latitude,speed,age=0)=>ok({
            timestamp:Date.now()-age,coords:{latitude,longitude:130,speed,accuracy:5}
          });
          return 1;
        },
        clearWatch(){}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.evaluate(()=>{
      window.selectTrip=(date='2026-12-14',departure=481)=>chooseTrip({id:'dwell',routeId:'test',company:'試験鉄道',line:'試験線',kind:'普通',
        destination:'終点',date,stops:[
          ['始発',33,130,null,departure-6],['停車中',33.02,130,departure-1,departure],
          ['次駅',33.04,130,departure+4,departure+5],['終点',33.06,130,departure+9,null]
        ]},0);
      selectTrip();
      for(const id of ['pauseBtn','advance','advance','pick'])document.getElementById(id).click();
    });
    const chooseNext=()=>page.locator('#choices button').filter({hasText:'次駅'}).evaluate(b=>b.click());
    await chooseNext();
    const read=()=>page.evaluate(()=>{
      const value=id=>document.getElementById(id).dataset.value.trim();
      return {station:value('station'),next:value('nextkm'),
        unit:document.querySelector('#nextkm + .unit').getAttribute('aria-label'),
        custom:Number(value('customkm')),end:Number(value('endkm'))};
    });
    async function stopped(label){
      const {station,next,unit,custom,end}=await read();
      assert.equal(station,'停車中',label);
      assert.deepEqual([next,unit],['0','m'],label);
      assert.ok(custom>2&&custom<2.3&&end>4&&end<4.5,label+'・指定駅と終点の距離');
    }
    await stopped('デモ停車中');
    await page.evaluate(()=>{document.getElementById('geo').click();send(33.02,0)});
    await stopped('08:00 到着');
    await page.clock.fastForward(10000);
    await page.evaluate(()=>send(33.02108,6)); // About 120 m past the stop.
    await page.clock.runFor(1000);
    await stopped('発車時刻前の位置ずれ');
    await page.evaluate(()=>lost());
    await stopped('発車時刻前の受信エラー');
    assert.equal(await page.locator('#kmh').getAttribute('data-value'),'---.-');
    const due=async label=>{
      const {station,next,unit,custom,end}=await read();
      assert.equal(station,'停車中',label);
      assert.equal(unit,'km',label);
      assert.equal(Number(next),custom,label);
      assert.ok(custom>2&&custom<2.3&&end>4&&end<4.5,label);
    };
    await page.clock.fastForward(48000);
    await page.evaluate(()=>send(33.02,0));
    await page.clock.runFor(999);
    await stopped('08:00:59.999 発車直前');
    await page.clock.runFor(51);
    await due('08:01 新しい測位を待たずに切り替え');
    await page.evaluate(()=>send(33.02,0));
    await due('発車予定を過ぎても停車中');
    await page.clock.fastForward(10000);
    await page.evaluate(()=>send(33.02135,10));
    await page.clock.runFor(1200);
    const departed=await read();
    assert.equal(departed.station,'次駅');
    assert.equal(departed.unit,'km');
    assert.ok(Number(departed.next)>1.9&&Number(departed.next)<2.2);
    assert.equal(Number(departed.next),departed.custom);
    // Midnight is 24:00 on the preceding service day.
    await page.clock.fastForward(Date.parse('2026-12-15T00:00:00+09:00')-await page.evaluate(()=>Date.now()));
    await page.evaluate(()=>{selectTrip('2026-12-14',1441);send(33.02,0);document.getElementById('pick').click()});
    await chooseNext();
    await page.clock.fastForward(21000);
    await page.clock.runFor(100);
    assert.equal(await page.textContent('#status'),'GPS受信待ち');
    await stopped('24:01 発の列車で測位が途切れたとき');
    await page.clock.fastForward(39000);
    await page.clock.runFor(100);
    await due('24:01 駅で測位が途切れたまま発車時刻に到達');
    await page.evaluate(()=>send(33.02108,6,1000));
    await due('発車予定を過ぎて届いた発車前の測位');
    await page.clock.fastForward(1500);
    await page.evaluate(()=>send(33.02135,10));
    assert.equal((await read()).station,'次駅');

    // Opening the journey after departure must skip the zero display.
    await page.evaluate(()=>{selectTrip('2026-12-14',1441);send(33.02,0)});
    assert.equal((await read()).next,'2.22');
    // A different service day's schedule must not lock the display.
    await page.evaluate(()=>{selectTrip('2026-12-15',1445);send(33.02,0)});
    await page.clock.fastForward(10000);
    await page.evaluate(()=>send(33.02135,10));
    assert.equal((await read()).station,'次駅');
    assert.deepEqual(errors,[]);
    console.log('到着後の0 m表示、発車予定時刻での距離切替、深夜便と測位の中断を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
