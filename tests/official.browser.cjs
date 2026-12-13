// Verify the official viewer without contacting JR or storing its pages.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({locale:'ja-JP',reducedMotion:'reduce',hasTouch:true});
    const errors=[],visits=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('https://**/*',route=>{
      const request=route.request();
      if(new URL(request.url()).hostname!=='www.jrkyushu-timetable.jp')return route.abort();
      visits.push([request.url(),request.headers().referer]);
      return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Test</title><p>Test page</p>'});
    });
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    const state=()=>page.evaluate(()=>['stationSelect','lineSelect','daySelect'].map(id=>document.getElementById(id).value)
      .concat(document.querySelector('#directionSelect [aria-pressed=true]')?.value,document.getElementById('body').scrollTop));
    const close=async()=>{
      await page.click('.officialBar button');
      await page.waitForSelector('#jrOfficial',{state:'detached'});
      assert.equal(await page.locator('#modal[open]').count(),1);
    };
    await page.evaluate(()=>window.openTimetable('nippo','宮崎','1'));
    await page.fill('#daySelect','2026-12-14');
    await page.click('#directionSelect [value="1"]');
    assert.equal(visits.length,0);
    for(const [width,height] of [[320,568],[390,844],[844,390],[1240,860]]){
      await page.setViewportSize({width,height});
      const open=page.locator('#ttContext .officialAccess button');
      await open.scrollIntoViewIfNeeded();
      const before=await state();
      await open.click();
      await page.frameLocator('#jrOfficial iframe').locator('p').waitFor();
      assert.match(visits.at(-1)[0],/sp-tt_dep\.cgi\/2890301\//);
      assert.equal(visits.at(-1)[1],undefined);
      const sizes=await page.evaluate(()=>['#body','#jrOfficial'].map(id=>{
        const e=document.querySelector(id);return e.scrollWidth-e.clientWidth;
      }));
      assert.deepEqual(sizes,[0,0]);
      await page.getByRole('button',{name:'方面一覧'}).click();
      assert.match(await page.getAttribute('#jrOfficial iframe','src'),/sp-tt_list\.cgi\/28903$/);
      await page.getByRole('button',{name:'発車一覧'}).click();
      assert.match(await page.getAttribute('#jrOfficial iframe','src'),/sp-tt_dep\.cgi\/2890301\//);
      await close();
      assert.deepEqual(await state(),before);
    }
    await page.locator('[data-hour="14"] [title*="きりしま"]').first().click();
    await page.click('#tripOfficial button');
    await close();
    assert.ok(await page.locator('#ttChoose').isVisible());
    await page.click('#ttBack');
    await page.context().setOffline(true);
    await page.click('#ttContext .officialAccess button');
    assert.ok(await page.isVisible('.officialOffline'));
    assert.equal(await page.getAttribute('#jrOfficial iframe','src'),null);
    await page.context().setOffline(false);
    await page.click('.officialOffline button');
    await page.frameLocator('#jrOfficial iframe').locator('p').waitFor();
    await close();
    await page.evaluate(()=>window.editStationTrip('nippo','宮崎',1,null,'2026-12-14'));
    await page.selectOption('#type','特急');
    await page.fill('#name','きりしま');
    await page.click('#editOfficial button');
    await close();
    assert.equal(await page.inputValue('#name'),'きりしま');
    assert.deepEqual(errors,[]);
    console.log('Official timetable navigation, offline retry and form state passed');
  }finally{await browser.close()}
})();
