// Station number plates on the main board, including a change of line.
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
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>({state:'prompt'})}});
      Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(ok,fail){window.fix=ok;window.lost=()=>fail({code:2});return 1},
        clearWatch(){}
      }});
    });
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.evaluate(()=>document.fonts.ready);
    const read=()=>page.evaluate(()=>{
      const el=document.querySelector('#stationCode.flap');
      const box=el.getBoundingClientRect();
      const bounds=s=>document.querySelector(s).getBoundingClientRect();
      const route=bounds('#route'),button=bounds('#deckBtn'),bar=bounds('.linebar');
      const digits=Array.from(el.querySelectorAll('svg.codeDigit'));
      const fits=box.width>0&&box.height>0&&route.right<=box.left&&box.right<=button.left&&
        button.right<=bar.right+1&&box.top>=bar.top-1&&box.bottom<=bar.bottom+1&&
        digits.every(d=>{
          const r=d.getBoundingClientRect(),lit=!!d.querySelector('path.lit');
          const half=d.closest('.half').getBoundingClientRect();
          return d.querySelectorAll('path').length===16&&!d.querySelector('.dot')&&
            lit===!!d.dataset.char.trim()&&(!lit||r.width>0&&r.height>0&&
            r.left>=box.left-1&&r.top>=half.top-1&&r.right<=box.right+1&&r.bottom<=half.bottom+1);
        });
      const cols=digits.length/2;
      const rows=[0,cols].map(i=>digits.slice(i,i+cols).map(d=>d.dataset.char).join('').trim());
      return {code:el.dataset.value,count:digits.length,rows,fits};
    });
    const check=async(top='',bottom='',columns=2)=>assert.deepEqual(await read(),{
      code:top+bottom,count:bottom?columns*2:0,rows:[top,bottom],fits:true
    });
    const step=()=>page.evaluate(()=>document.getElementById('advance').click());
    await check(); // 九州新幹線
    for(const [width,height] of [[320,568],[390,844],[568,320],[1366,900]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>{
        const r=Routes.find(r=>r.id==='hakata-oita');
        const stops=['博多','小倉','大分'].map(n=>r.stations.find(s=>s[0]===n).slice(0,3));
        chooseTrip({routeId:r.id,company:r.company,direction:1,kind:'特急',stops,destination:'大分'},0);
        document.getElementById('pauseBtn').click();
      });
      await check('','00'); // 博多
      await step();await check('JA','28'); // 小倉・鹿児島本線
      await step();await check('JF','01'); // 小倉・日豊本線
      await step();await check(); // 大分
      const tram=name=>page.evaluate(n=>Board.change('stationCode',StationCodes.lookup('長崎電軌1系統',n)),name);
      await tram('千歳町');await check('','13');
      await tram('昭和町通');await check('','13A',3);
      await tram('住吉');await check('','12');
      await page.evaluate(()=>{
        const r=Routes.find(r=>r.id==='line-99928');
        chooseTrip({routeId:r.id,company:r.company,kind:'普通',stops:r.stations,destination:r.stations.at(-1)[0]},0);
        document.getElementById('pauseBtn').click();
      });
      assert.ok((await read()).fits,'long route at '+width+'px');
    }

    await page.evaluate(()=>{
      const r=Routes.find(r=>r.id==='line-99905');
      const stops=['祇園','博多','東比恵'].map(n=>r.stations.find(s=>s[0]===n).slice(0,3));
      chooseTrip({routeId:r.id,company:r.company,kind:'普通',stops,destination:'東比恵'},0);
      const [,latitude,longitude]=stops[1];
      window.hakata=()=>fix({timestamp:Date.now(),coords:{latitude,longitude,speed:0,accuracy:5}});
      document.getElementById('pauseBtn').click();
    });
    await check('K','10');
    await page.evaluate(()=>document.getElementById('geo').click());
    await check(); // 測位中
    await page.evaluate(()=>hakata());
    await check('K','11'); // 空港線の博多
    await page.evaluate(()=>lost());
    await check(); // 位置不明
    await page.evaluate(()=>document.getElementById('geo').click());
    await page.evaluate(()=>{
      document.getElementById('pauseBtn').click();
      Board.change('stationCode','');
    });
    // Check the full 16-segment layout, including unlit paths, and probe
    // the lit strokes independently for each station glyph.
    const glyphs=await page.evaluate(()=>{
      const probes=[[11,4],[25,4],[32,16],[32,48],[25,60],[11,60],[4,48],[4,16],
        [10,32],[26,32],[12,19],[18,14],[24,19],[24,45],[18,50],[12,45]];
      const readMask=svg=>{
        const lit=[...svg.querySelectorAll('path.lit')];
        return probes.map(([x,y],i)=>lit.some(p=>p.isPointInFill({x,y}))?'ABCDEFGHIJKLMNOP'[i]:'').join('');
      };
      const plate=document.getElementById('stationCode'),seen=new Set(),station={};
      const layout=svg=>[...svg.querySelectorAll('path')].map(p=>p.getAttribute('d'));
      const referenceBars=layout(document.querySelector('#kmh .segment'));
      if(referenceBars.length!==16)throw Error('計器のセグメント数が不正です');
      for(const line of Routes)for(const [i,[name]] of line.stations.entries()){
        for(const neighbor of [line.stations[i-1],line.stations[i+1]]){
          if(!neighbor)continue;
          const entry=StationCodes.lookup(line.name,name,neighbor[0]);
          if(!entry||seen.has(entry))continue;
          seen.add(entry);
          Board.change('stationCode',entry);
          const cells=[...plate.querySelectorAll('.codeDigit')];
          if(cells.map(c=>c.dataset.char).join('').replaceAll(' ','')!==entry.code)throw Error(entry.code);
          for(const cell of cells){
            const ch=cell.dataset.char,mask=readMask(cell);
            const bars=layout(cell);
            if(cell.childElementCount!==16||bars.length!==16||bars.some((d,i)=>d!==referenceBars[i]))
              throw Error('16セグの配置が異なります '+entry.code);
            if(!!mask!==!!ch.trim())throw Error('点灯不良 '+entry.code);
            if(ch===' ')continue;
            if(ch in station&&station[ch]!==mask)throw Error('字形の不一致 '+entry.code);
            station[ch]=mask;
          }
        }
      }
      Board.change('stationCode','');
      const meter=document.getElementById('kmh'),saved=meter.dataset.value;
      Board.digital('kmh',Object.keys(station).join(''));
      const reference=Object.fromEntries([...meter.children].map(c=>[c.dataset.char,readMask(c)]));
      Board.digital('kmh',saved);
      return {station,reference};
    });
    assert.equal(glyphs.station.K,'GHIMN'); // left upright, half bar and both right diagonals
    assert.equal(glyphs.station.G,'ABDEFGHJ');
    assert.equal(glyphs.station.B,'ABCDEFJLO');
    assert.deepEqual(glyphs.station,glyphs.reference);
    assert.equal(new Set(Object.values(glyphs.station)).size,Object.keys(glyphs.station).length);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const turn=(name,line='鹿児島本線')=>page.evaluate(([n,l])=>{
      Board.change('stationCode',n?StationCodes.lookup(l,n):'');
      return document.querySelectorAll('#stationCode .turn').length;
    },[name,line]);
    const settled=()=>page.waitForFunction(()=>!document.querySelector('#stationCode .turn'));
    assert.equal(await turn('吉塚'),2);
    await settled();await check('JA','01');
    assert.equal(await turn('箱崎'),0); // same frame, just the digits change
    await check('JA','02');
    assert.equal(await turn('小倉','日豊本線'),2); // different rim color
    await settled();await check('JF','01');
    assert.equal(await turn('博多','福岡市地下鉄空港線'),2); // square to circle
    await settled();await check('K','11');
    // Same rim, separate physical leaves. Both changes must turn forwards.
    const tramLine='長崎電軌１系統';
    await turn('千歳町',tramLine);await settled();await check('','13');
    const size=()=>page.locator('#stationCode').boundingBox();
    const housing=await size();
    for(const [name,code,from,to] of [['昭和町通','13A',2,3],['住吉','12',3,2]]){
      const halves=await page.evaluate(([line,n])=>{
        Board.change('stationCode',StationCodes.lookup(line,n));
        return Array.from(document.querySelectorAll('#stationCode .turn'),half=>{
          const low=half.classList.contains('low');
          const frames=half.getAnimations()[0].effect.getKeyframes();
          return [low,half.querySelectorAll('.codeDigit').length,frames[low?0:1].transform];
        });
      },[tramLine,name]);
      assert.deepEqual(halves,[[false,from,'rotateX(-90deg)'],[true,to,'rotateX(90deg)']]);
      await settled();await check('',code,to);
      assert.deepEqual(await size(),housing);
    }
    assert.equal(await turn('赤迫',tramLine),0); // 12 to 11 stays on the two-digit leaf
    await check('','11');
    assert.deepEqual(await size(),housing);
    assert.equal(await turn(''),2);
    await settled();await check();
    assert.deepEqual(errors,[]);
    console.log('駅番号の16セグ2段、乗入れ時の番号変更、無地の札と画面幅を確認しました。');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
