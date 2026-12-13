// Built-in schedules only, with no network or actual device fixes.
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
    await page.route('https://**/*',r=>r.abort());
    await page.addInitScript(()=>Date.now=()=>Date.parse('2026-12-13T08:10:00+09:00'));
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    page.setDefaultTimeout(9000);
    await page.click('#pauseBtn');
    await page.click('#onward');
    await page.waitForSelector('.connectionRow');
    assert.equal(await page.inputValue('#connTime'),'08:36');
    await page.selectOption('#connStation','1');
    await page.waitForFunction(()=>document.querySelector('#connTime').value==='08:50');
    await page.click('#closeBtn');
    await page.evaluate(()=>{
      const date='2026-12-13';
      const trip=JRRail.trips(date).find(t=>t.name==='リレーかもめ'&&String(t.number)==='1');
      chooseTrip({...trip,date},trip.stops.length-2);
      document.getElementById('pauseBtn').click();
      document.getElementById('advance').click();
    });
    await page.waitForSelector('#transferServices:not([hidden])');
    assert.match(await page.textContent('#transferServices'),/07:03新幹線かもめ1号長崎 行/);
    await page.click('#onward');
    const first=page.locator('.connectionRow').first();
    await first.waitFor();
    assert.equal(await page.inputValue('#connTime'),'07:00');
    assert.match(await first.textContent(),/07:033分後.*かもめ1号.*長崎 行/);
    await page.selectOption('#connGap','5');
    await page.waitForFunction(()=>!document.getElementById('connList').textContent.includes('07:03'));
    await page.selectOption('#connGap','3');
    await first.click();
    assert.match(await page.textContent('#body'),/07:03 武雄温泉 発/);
    await page.click('#ttBack');
    await first.waitFor();
    assert.equal(await page.inputValue('#connGap'),'3');
    assert.ok(await page.evaluate(()=>document.getElementById('body').scrollWidth<=document.getElementById('body').clientWidth));
    await first.click();
    await page.click('#ttChoose');
    assert.equal(await page.locator('#dest').getAttribute('data-value'),'長崎');
    assert.equal(await page.locator('#service').getAttribute('data-value'),'かもめ');

    const approach=async(id,testArrival=null)=>{
      await page.evaluate(([id,arrival])=>{
        const date='2026-12-13';
        const trip=structuredClone(JRRail.trips(date).find(t=>t.id===id));
        // A synthetic inbound train for an exact-minute connection.
        if(arrival!=null){
          trip.id='test-inbound';trip.name='';trip.number='';
          trip.stops.at(-1)[3]=arrival;
        }
        chooseTrip({...trip,date},trip.stops.length-2);
        document.getElementById('pauseBtn').click();
        document.getElementById('advance').click();
      },[id,testArrival]);
      await page.waitForSelector('#transferPages.combined');
      assert.equal(await page.textContent('#transferAt'),'大分');
      assert.equal(await page.textContent('#transferLines'),'久大本線豊肥本線');
    };
    await approach('jr-east-kyushu-1-6');
    assert.match(await page.textContent('#transferServices'),/11:11特急ソニック24号博多 行1分/);
    await approach('jr-east-kyushu-0-37');
    assert.match(await page.textContent('#transferServices'),/18:07特急にちりん15号南宮崎 行2分/);
    await approach('jr-east-kyushu-1-6',11*60+11);
    await page.waitForSelector('#transferServices .sameMinute');
    assert.equal(await page.textContent('#transferServices small'),'0分');
    await page.click('#onward');
    await page.waitForSelector('.connectionRow.sameMinute');
    assert.match(await first.textContent(),/11:110分.*ソニック24号/);
    await page.selectOption('#connGap','5');
    await page.waitForFunction(()=>!document.querySelector('.sameMinute'));
    await page.selectOption('#connGap','0');
    await page.waitForSelector('.connectionRow.sameMinute');
    await page.click('#closeBtn');
    await page.waitForSelector('#transferServices .sameMinute');
    assert.ok(await page.locator('#transferLines').isVisible());
    assert.deepEqual(errors,[]);
    console.log('Onward call times, station selection, 武雄温泉, 大分, shared LCD, zero-minute connections and boarding passed.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
