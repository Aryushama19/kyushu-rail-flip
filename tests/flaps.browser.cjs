// Optional Playwright regression test for the four independent service flaps.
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
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.evaluate(()=>document.fonts.ready);
    for(const [width,height] of [[320,568],[390,844],[568,320],[852,393],[1366,900]]){
      await page.setViewportSize({width,height});
      const states=await page.evaluate(()=>{
        const $=id=>document.getElementById(id);
        const names=['南阿蘇水の生まれる里白水高原','長陽','新鳥栖','鹿児島中央'];
        const stops=names.map((name,i)=>[name,33.5-i*.06,130.5+i*.05,null,400+5*i]);
        return Board.decks.kind.map(kind=>{
          chooseTrip({company:'テスト',routeId:'test',line:'テスト線',stops,kind,
            name:'シーサイドライナー',number:'123',destination:names.at(-1)},0);
          $('pauseBtn').click();
          const leaves=['kind','service','number','dest'].map($);
          const rects=leaves.map(e=>{
            const {x,y,width,height}=e.getBoundingClientRect();
            return [x,y,width,height];
          });
          const labels=leaves.map(e=>e.querySelector('.face span').textContent);
          const color=getComputedStyle($('kind').querySelector('.half')).backgroundColor;
          const overflow=[];
          for(const el of document.querySelectorAll('.app .flap')){
            const box=el.getBoundingClientRect();
            for(const label of el.querySelectorAll('.face > *')){
              if(!label.textContent)continue;
              const r=label.getBoundingClientRect();
              if(r.left<box.left-1||r.right>box.right+1||r.top<box.top-1||r.bottom>box.bottom+1)overflow.push(el.id);
            }
          }
          return {kind,rects,labels,color,overflow};
        });
      });
      for(const {kind,rects,labels,overflow} of states){
        assert.deepEqual(rects,states[0].rects);
        assert.ok(rects.every(([, ,w,h])=>w>0&&h>0));
        const local=kind==='普通';
        assert.deepEqual(labels,[kind,local?'':'シーサイドライナー',local?'':'123号','鹿児島中央']);
        assert.deepEqual(overflow,[]);
      }
      assert.equal(new Set(states.map(s=>s.color)).size,5);
    }
    assert.deepEqual(errors,[]);
    console.log('列車種別5種の色、空欄の札、列幅と文字の収まりを確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
