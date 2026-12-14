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
          const labels=leaves.map(e=>{
            const label=e.querySelector('.face span');
            const digits=Array.from(label.querySelectorAll('.segment'),s=>s.dataset.char).join('');
            return digits+label.textContent;
          });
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
      const numbers=await page.evaluate(()=>{
        const el=document.getElementById('number'),first=el.querySelector('.segment');
        return ['7','24','401','１２３','1001','12345',''].map(n=>{
          Board.change('number',n?n+'号':'');
          const box=el.getBoundingClientRect();
          const faces=[...el.querySelectorAll('.face')].map(f=>{
            const cells=[...f.querySelectorAll('.segment')];
            const chars=cells.map(s=>s.dataset.char).join('');
            const fits=cells.every(s=>{
              const r=s.getBoundingClientRect();
              return r.width>0&&r.left>=box.left&&r.right<=box.right&&
                s.querySelectorAll('path').length===16&&!s.querySelector('.dot.lit')&&
                Boolean(s.querySelector('path.lit'))===(s.dataset.char!==' ');
            });
            return {chars,suffix:f.textContent,fits};
          });
          return {n,faces,same:first===el.querySelector('.segment'),label:el.getAttribute('aria-label')};
        });
      });
      for(const {n,faces,same,label} of numbers){
        const expected={chars:n?n.normalize('NFKC').padStart(3):'',suffix:n?'号':'',fits:true};
        assert.deepEqual(faces,[expected,expected]);
        assert.equal(label,n?n+'号':'空欄');
        if(n)assert.ok(same);
      }
    }
    // A through train changes lines at Kokura. The route and its stripe
    // follow the track, independently of the service class.
    const lines=await page.evaluate(()=>{
      const r=Routes.find(r=>r.id==='hakata-oita');
      const stops=['博多','小倉','大分'].map(name=>r.stations.find(s=>s[0]===name).slice(0,3));
      const read=()=>({
        name:document.getElementById('route').dataset.value,
        ink:getComputedStyle(document.querySelector('#route .face span')).color,
        stripe:getComputedStyle(document.querySelector('.line-sign b')).backgroundColor
      });
      return Board.decks.kind.map(kind=>{
        chooseTrip({routeId:r.id,company:r.company,direction:1,kind,stops,destination:'大分'},0);
        document.getElementById('pauseBtn').click();
        const before=read();
        const advance=document.getElementById('advance');
        advance.click();advance.click();
        return [before,read()];
      });
    });
    for(const pair of lines)assert.deepEqual(pair,lines[0]);
    assert.deepEqual(lines[0].map(s=>s.name),['鹿児島本線','日豊本線']);
    assert.notEqual(lines[0][0].ink,lines[0][1].ink);
    for(const s of lines[0])assert.equal(s.ink,s.stripe);
    const inks=await page.evaluate(()=>[
      'JR鹿児島本線（川内〜鹿児島）','九州新幹線','ＪＲ九州新幹線',
      '空港線','福岡市地下鉄空港線','七隈線','長崎電軌１系統','長崎電軌1系統'
    ].map(name=>{
      Board.change('route',name);
      return getComputedStyle(document.querySelector('#route .face span')).color;
    }));
    assert.equal(inks[0],lines[0][0].ink);
    assert.equal(inks[1],inks[2]);
    assert.equal(inks[3],inks[4]);
    assert.notEqual(inks[3],inks[5]);
    assert.equal(inks[6],inks[7]);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const turn=value=>page.evaluate(v=>{
      Board.change('number',v);
      return document.querySelectorAll('#number .turn').length;
    },value);
    const settled=()=>page.waitForFunction(()=>!document.querySelector('#number .turn'));
    assert.equal(await turn('401号'),2); // upper and lower halves of one turn
    await settled();
    assert.equal(await turn('2号'),0);
    assert.equal(await turn(''),2);
    await settled();
    assert.equal(await page.locator('#number svg').count(),0);
    assert.equal(await page.locator('#number').textContent(),'');
    assert.deepEqual(await page.evaluate(()=>Board.decks.number),['','号']);
    assert.deepEqual(errors,[]);
    console.log('直通列車の路線色、列車種別5種の色、号数の2枚の札と16セグ、列幅と文字の収まりを確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
