// Local board with simulated positions on the Kyushu Shinkansen.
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
    page.setDefaultTimeout(6500);
    await page.route('https://**/*',r=>r.abort());
    await page.addInitScript(()=>{
      Date.now=()=>Date.parse('2026-12-13T08:10:00+09:00');
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok,fail){window.fix=ok;window.lost=()=>fail({code:2});return 7},
        clearWatch(){}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    const panel=page.locator('#transferPanel');
    const at=async name=>{
      assert.equal(await panel.isVisible(),Boolean(name));
      if(name)assert.equal(await page.textContent('#transferAt'),name);
    };
    const step=()=>page.click('#advance');
    await page.click('#pauseBtn');
    await at(null);
    await step();await at('熊本');
    const read=id=>page.locator('#'+id).getAttribute('data-value');
    assert.equal(await read('phase'),'まもなく');
    assert.ok(+await read('nextkm')>3);
    assert.equal(await page.textContent('#transferRoman'),'KUMAMOTO');
    await page.waitForSelector('#transferPages.combined');
    assert.equal(await page.textContent('#transferTitle'),'乗換・乗継');
    assert.equal(await page.locator('#transferLines span').count(),2);
    assert.equal(await page.locator('#transferLines svg').count(),2);
    assert.ok(await page.locator('#transferServices').isVisible());
    for(const [width,height] of [[320,568],[390,844],[568,320],[1366,900]]){
      await page.setViewportSize({width,height});
      const fits=await page.evaluate(()=>{
        const box=id=>document.querySelector(id).getBoundingClientRect();
        const p=box('#transferPanel'),h=box('#hideTransfer'),m=box('.console'),lcd=box('.transferScreen');
        const head=box('.transferHeading'),list=box('#transferPages'),trains=box('#transferServices');
        return p.top<=m.top+.5&&p.bottom>=m.bottom-.5&&lcd.right<h.left&&h.right<=p.right&&
          p.top>=box('.distances').bottom&&p.bottom<=box('.toolbar').top&&
          (list.left>=head.right-.5||list.top>=head.bottom-.5)&&
          box('#transferLines').bottom<=trains.top+.5&&trains.height>0&&trains.bottom<=list.bottom+.5&&
          [...document.querySelectorAll('#transferLines > span')].every(s=>{
            const b=s.getBoundingClientRect();
            return b.left>=list.left&&b.right<=list.right&&b.top>=list.top-.5&&b.bottom<=list.bottom+.5&&
              s.scrollWidth<=s.clientWidth+1;
          });
      });
      assert.ok(fits,'panel at '+width+' x '+height);
    }
    await page.setViewportSize({width:390,height:844});
    await page.tap('#hideTransfer');await at(null);
    await step();await at(null); // still dismissed on arrival
    await step();await at('新八代');
    await step();await at('新八代');

    await page.click('#geo');await at(null);
    const send=(index,offset,speed)=>page.evaluate(([i,d,s])=>{
      const nav=RailNav.build(Routes[0],[0,1,2,6,7,8,9,10,11]);
      const [latitude,longitude]=nav.pointAt(nav.km[i]+d);
      window.testTime=(window.testTime||Date.now())+60000;
      fix({timestamp:testTime,coords:{latitude,longitude,accuracy:10,speed:s}});
    },[index,offset,speed]);
    await send(4,-.2,40);await at(null); // 筑後船小屋 is skipped
    await send(7,-1.1,20);await at(null);
    assert.equal(await read('phase'),'次は');
    await send(7,-.9,20);await at('新八代');
    assert.equal(await read('phase'),'まもなく');
    await send(7,-.8,10);await at('新八代');
    assert.equal(await read('phase'),'まもなく'); // slowing down mustn't retract the announcement
    await page.evaluate(()=>lost());await at(null);
    await send(7,0,0);await at('新八代');
    assert.equal(await read('phase'),'ただいま');
    await send(7,2,25);await at(null);
    assert.equal(await read('phase'),'次は');
    await page.click('#geo');

    await page.evaluate(()=>{
      const r=Routes[0],stops=r.stations.slice(0,2).reverse().map(s=>[...s.slice(0,3),null,null]);
      chooseTrip({id:'test',company:r.company,routeId:r.id,kind:'新幹線',name:'',line:r.name,stops,destination:'博多'},0);
      document.getElementById('pauseBtn').click();
    });
    await step();await at('博多');
    await page.waitForSelector('#transferPages.combined');
    await page.waitForSelector('#transferLines span:has-text("地下鉄七隈線")',{timeout:12000});
    assert.ok(await page.locator('#transferServices').isVisible());
    await page.tap('#transferPages');
    assert.equal(await page.textContent('#transferTitle'),'乗換・乗継');
    assert.equal(await page.locator('#transferLines span').count(),2);
    assert.ok(await page.locator('#transferServices').isVisible());
    await step();await at('博多');
    await page.tap('#hideTransfer');await at(null);
    assert.deepEqual(errors,[]);
    console.log('Transfer panel passed: sizing, per-stop dismissal, GPS, skipped stops, terminal and paging.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
