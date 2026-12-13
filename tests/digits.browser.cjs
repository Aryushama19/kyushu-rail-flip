// Optional Playwright checks for the distance meters and the other digital displays.
'use strict';
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({locale:'ja-JP',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://**/*',r=>r.abort());
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.click('#pauseBtn');
    for(const [width,height] of [[320,568],[390,844],[568,320],[1366,900]]){
      await page.setViewportSize({width,height});
      const meters=await page.evaluate(()=>{
        return [...document.querySelectorAll('.distances .digits')].map(el=>{
          const first=el.firstElementChild;
          const values=['  0.00','999.99','1000.00','1999.99','---.--','1012.05','999.99','2000.00','1000.00'];
          return values.map(value=>{
            Board.digital(el.id,value);
            const [left,full]=el.children;
            const well=el.parentElement.getBoundingClientRect();
            const rect=el.getBoundingClientRect();
            const unit=el.nextElementSibling.getBoundingClientRect();
            return {value,label:el.getAttribute('aria-label'),count:el.childElementCount,
              bars:left.childElementCount,on:left.querySelectorAll('.lit').length,same:first===left,
              narrow:left.getBoundingClientRect().width<full.getBoundingClientRect().width/3,
              aligned:[...el.children].map(s=>s.getBoundingClientRect().x),
              fits:rect.left>=well.left&&unit.right<=well.right&&rect.right<=unit.left};
          });
        });
      });
      assert.equal(meters.length,3);
      for(const states of meters){
        for(const [i,s] of states.entries()){
          assert.equal(s.label,s.value.trim());
          assert.equal(s.count,7);
          assert.ok(s.fits);
          if(s.value==='2000.00'){
            assert.equal(s.bars,7);
            assert.equal(s.on,5);
            continue;
          }
          assert.equal(s.bars,2);
          assert.equal(s.on,s.value.startsWith('1')?2:0);
          assert.ok(s.narrow);
          if(i<7)assert.ok(s.same);
          assert.deepEqual(s.aligned,states[0].aligned);
        }
      }
    }
    const masks=await page.evaluate(()=>['nextkm','customkm','endkm','kmh','date','time','msec'].map(id=>{
      const el=document.getElementById(id);
      const template=el.closest('.distances')?'000.00':el.dataset.value;
      Board.digital(id,template.replace(/[0-9 ]/g,'6').replace(/6$/,'9'));
      const digits=[...el.children].filter(svg=>svg.childElementCount===7);
      const mask=svg=>[...svg.children].flatMap((path,i)=>path.classList.contains('lit')?[i]:[]).join('');
      return [digits.length,mask(digits[0]),mask(digits.at(-1))];
    }));
    assert.deepEqual(masks,[5,5,5,4,8,6,3].map(n=>[n,'23456','01256']));
    assert.deepEqual(errors,[]);
    console.log('距離計3台の千の位、桁位置、長距離表示と7セグの6・9を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
