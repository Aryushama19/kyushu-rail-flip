// Optional Playwright checks for the distance meters, speedometer and clock.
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
    await page.addInitScript(()=>Date.now=()=>Date.parse('2026-12-14T17:07:01.690+09:00'));
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.click('#pauseBtn');
    assert.equal(await page.locator('#station small svg,#phase small svg,#geo .segment').count(),0);
    assert.equal(await page.locator('#station small').first().textContent(),'KUMAMOTO');
    assert.equal(await page.locator('#time .colon').count(),2);
    for(const [width,height] of [[320,568],[390,844],[568,320],[1366,900]]){
      await page.setViewportSize({width,height});
      const {meters,rows}=await page.evaluate(()=>{
        const cells=el=>[...el.querySelectorAll(':scope > svg.segment')];
        const box=el=>el.getBoundingClientRect();
        const mask=svg=>[...svg.querySelectorAll('path')].flatMap((p,i)=>p.classList.contains('lit')?[i]:[]);
        const meters=[...document.querySelectorAll('.distances .digits[id]')].map(el=>{
          return ['  0.00','999.99','1000.00','---.--','2000.00','9999.99','1076.90'].map(value=>{
            Board.digital(el.id,value);
            const digits=cells(el);
            return {value,label:el.getAttribute('aria-label'),positions:digits.map(s=>box(s).x),
              thousands:mask(digits[0]),dots:digits.map(s=>!!s.querySelector('.dot.lit'))};
          });
        });
        Board.digital('kmh','170.6');
        const rows={};
        for(const el of document.querySelectorAll('.well > .digits[id]')){
          const well=el.parentElement,outer=box(well),unit=well.querySelector('.unit');
          const digits=cells(el),letters=unit?cells(unit):[],all=[...digits,...letters];
          const size=box(digits[0]);
          const color=nodes=>getComputedStyle(nodes[0].querySelector('path.lit')).fill;
          rows[el.id]={
            digits:digits.map(mask),letters:letters.map(mask),color:color(digits),unit:unit&&color(letters),
            dots:digits.flatMap((s,i)=>s.querySelector('.dot.lit')?[i]:[]),
            fits:all.every((s,i)=>{
              const r=box(s),dot=box(s.querySelector('circle.dot'));
              return s.querySelectorAll('path').length===16&&s.querySelectorAll('circle.dot').length===1&&
                dot.x>r.x+r.width/2&&dot.y>r.y+r.height/2&&r.width>0&&r.height>0&&
                Math.abs(r.width-size.width)<.1&&Math.abs(r.height-size.height)<.1&&
                r.left>=outer.left-.5&&r.right<=outer.right+.5&&r.top>=outer.top-.5&&r.bottom<=outer.bottom+.5&&
                (!i||box(all[i-1]).right<=r.left+.5);
            })
          };
        }
        return {meters,rows};
      });
      const zero=[0,1,2,3,4,5,6,7,12,15],one=[2,3,12],seven=[0,1,12,15];
      const six=[3,4,5,6,7,8,9],nine=[0,1,2,3,7,8,9];
      assert.equal(meters.length,3);
      for(const states of meters)for(const s of states){
        assert.equal(s.label,s.value.trim());
        assert.deepEqual(s.positions,states[0].positions);
        assert.deepEqual(s.dots,[false,false,false,true,false,false]);
        if(s.value.length<7)assert.deepEqual(s.thousands,[]);
        else assert.ok(s.thousands.length>0);
      }
      for(const [id,count,dots] of [['nextkm',6,[3]],['customkm',6,[3]],['endkm',6,[3]],
        ['kmh',4,[2]],['date',10,[]],['time',6,[5]],['msec',3,[]]]){
        const row=rows[id];
        assert.ok(row.fits,id+' at '+width+' x '+height);
        assert.equal(row.digits.length,count);
        assert.deepEqual(row.dots,dots);
        const hasUnit=id.endsWith('km')||id==='kmh';
        assert.equal(row.color,hasUnit?'rgb(255, 182, 79)':'rgb(255, 224, 161)');
        if(hasUnit){
          assert.equal(row.unit,'rgb(201, 185, 152)');
          assert.deepEqual(row.letters,rows.kmh.letters.slice(0,id==='kmh'?4:2));
          assert.deepEqual(row.digits,id==='kmh'?[one,seven,zero,six]:[one,zero,seven,six,nine,zero]);
        }
      }
      assert.deepEqual(rows.kmh.letters,[[6,7,8,12,13],[2,3,6,7,10,12],[12,15],[2,3,6,7,8,9]]);
      assert.deepEqual(rows.date.digits[4],rows.kmh.letters[2]);
      assert.deepEqual(rows.date.digits[7],rows.kmh.letters[2]);
      assert.deepEqual(rows.time.digits,[one,seven,zero,seven,zero,one]);
      assert.deepEqual(rows.msec.digits,[six,nine,zero]);
      const changes=await page.evaluate(()=>[...document.querySelectorAll('.distances .digits')].map(el=>{
        const unit=el.nextElementSibling;
        const cells=[...el.children,...unit.children];
        const positions=cells.map(s=>s.getBoundingClientRect().left);
        return [1,.99999,.999,.998,.052,.001,0,-.01,null,1.23].map(km=>{
          Board.distanceMeter(el.id,km);
          const current=[...el.children,...unit.children];
          return [el.getAttribute('aria-label'),unit.getAttribute('aria-label'),
            current.map(s=>s.dataset.char).join(''),el.querySelectorAll('.dot.lit').length,
            current.length===8&&current.every((s,i)=>s===cells[i]&&s.getBoundingClientRect().left===positions[i])];
        });
      }));
      for(const changesForMeter of changes){
        assert.deepEqual(changesForMeter,[
          ['1.00','km','   100km',1,true],
          ...['999','999','998','52','1','0','0'].map(n=>[n,'m',n.padStart(6)+' m',0,true]),
          ['---.--','km',' -----km',1,true],['1.23','km','   123km',1,true]
        ]);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('16セグの字形、距離計の4桁、等幅の単位、時計、ドットの位置と色を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
