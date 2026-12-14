'use strict';
window.Board=(()=>{
  const $=id=>document.getElementById(id), create=cl=>Object.assign(document.createElement('div'),{className:cl});
  const stations=new Map();
  window.Routes.forEach(r=>r.stations.forEach(([s,,,y])=>{if(!stations.has(s))stations.set(s,y)}));
  for(const [name,kana] of window.ExtraStations)if(!stations.has(name))stations.set(name,kana);
  const names=['','さくら','つばめ','みずほ','かもめ','のぞみ','ひかり','こだま','ソニック','にちりん','にちりんシーガイア','ひゅうが','きりしま','リレーかもめ','みどり','ハウステンボス','かささぎ','かいおう','ゆふ','ゆふいんの森','あそぼーい！','九州横断特急','あそ','Ａ列車で行こう','あそぼーい！','海幸山幸','指宿のたまて箱','ふたつ星４０４７','３６ぷらす３','かんぱち','いちろく','有明','シーサイドライナー','なのはな','マリンライナー西戸崎','SL人吉','おれんじ食堂','しまてつカフェトレイン'];
  const stationDeck=['',...stations.keys()], serviceDeck=[...new Set([...names,...window.JRProfiles.map(p=>p.name),"A列車で行こう"])];
  const numbers=['','号'];
  const phases={'ただいま':'NOW AT','次は':'NEXT','まもなく':'ARRIVING','次は 終点':'NEXT · LAST','まもなく 終点':'ARRIVING · LAST','測位中':'LOCATING','位置不明':'NO SIGNAL'};
  const decks={stationCode:StationCodes.frames,sampleFlap:stationDeck,station:stationDeck,dest:stationDeck,target:stationDeck,stop0:stationDeck,stop1:stationDeck,stop2:stationDeck,service:serviceDeck,number:numbers,phase:Object.keys(phases),kind:['普通','快速','区快','特急','新幹線'],route:[...new Set(Routes.map(r=>r.name))]};
  function addStation(name,kana=''){
    if(!name)return;
    if(!stations.has(name)){stations.set(name,kana);stationDeck.push(name)}
  }
  const sounds={on:false,ac:null};
  function enableSound(on){
    if(on){
      const C=window.AudioContext||window.webkitAudioContext;
      if(!C) return false;
      sounds.ac??=new C(); sounds.ac.resume();
    }
    sounds.on=on;
    if(on) click();
    return on;
  }
  let last=0;
  function click(){
    if(!sounds.on||performance.now()-last<44) return;
    last=performance.now();
    const c=sounds.ac,b=c.createBuffer(1,Math.floor(c.sampleRate*.036),c.sampleRate),a=b.getChannelData(0);
    for(let i=0;i<a.length;i++) a[i]=(Math.random()-.5)*.32*Math.exp(-i/a.length*6);
    const source=c.createBufferSource(),f=c.createBiquadFilter();f.type='bandpass';f.frequency.value=1450;f.Q.value=.6;
    source.buffer=b;source.connect(f).connect(c.destination);source.start();
  }
  const kana='あいうえおかきくけこがぎぐげごさしすせそざじずぜぞたちつてとだぢづでどなにぬねのはひふへほばびぶべぼぱぴぷぺぽまみむめもやゆよらりるれろわをんぁぃぅぇぉ';
  const rom='a i u e o ka ki ku ke ko ga gi gu ge go sa shi su se so za ji zu ze zo ta chi tsu te to da ji zu de do na ni nu ne no ha hi fu he ho ba bi bu be bo pa pi pu pe po ma mi mu me mo ya yu yo ra ri ru re ro wa o n a i u e o'.split(' ');
  const special={'新鳥栖':'SHIN-TOSU','新水俣':'SHIN-MINAMATA','新八代':'SHIN-YATSUSHIRO','新玉名':'SHIN-TAMANA','新大牟田':'SHIN-OMUTA','鹿児島中央':'KAGOSHIMA-CHUO','新大阪':'SHIN-OSAKA','小倉':'KOKURA','大分':'OITA','長崎':'NAGASAKI','西鉄福岡（天神）':'NISHITETSU FUKUOKA (TENJIN)'};
  function reading(station,kanaOverride){
    if(special[station]) return special[station];
    const s=kanaOverride||stations.get(station)||'';let t='',double=false;
    for(let c of s){
      if(c==='っ'){double=true;continue}
      if(c==='ー')continue;
      if('ゃゅょ'.includes(c)){t=t.replace(/(sh|ch|j)i$/,'$1').replace(/i$/,'y')+'auo'['ゃゅょ'.indexOf(c)];continue}
      const syll=rom[kana.indexOf(c)]||c;t+=(double?syll[0]:'')+syll;double=false;
    }
    return t.replaceAll('ou','o').replaceAll('oo','o').replaceAll('uu','u').toUpperCase();
  }
  // Long names share one physical leaf. Keep both rows together as it turns.
  const wrapAt={service:6,dest:7,station:8,sampleFlap:8,stop0:7,stop1:7,stop2:7,target:6,route:15};
  const breaks=new Map([['シーサイドライナー',5],['にちりんシーガイア',4],['ハウステンボス',3],
    ['リレーかもめ',3],['ゆふいんの森',4],['西鉄福岡（天神）',4],['南阿蘇水の生まれる里白水高原',7]]);
  function numberText(value){
    return value.normalize('NFKC').replace(/号$/,'').padStart(3,' ');
  }
  function writeLabel(label,id,value){
    if(id==='number'&&value){
      const digits=document.createElement('span');
      digits.className='trainDigits';
      paint(digits,numberText(value));
      label.className='numberPlate';
      label.append(digits,'号');
      return;
    }
    const chars=Array.from(value);
    if(id==='phase'&&value.includes(' ')){
      const cut=value.indexOf(' ')+1;
      label.append(value.slice(0,cut),document.createElement('br'),value.slice(cut));
    }else if(chars.length>=wrapAt[id]){
      let cut=breaks.get(value)||Math.ceil(chars.length/2);
      if(/[ーぁぃぅぇぉっゃゅょァィゥェォッャュョ）]/.test(chars[cut]))cut++;
      label.append(chars.slice(0,cut).join(''),document.createElement('br'),chars.slice(cut).join(''));
    }else{
      label.textContent=value;return;
    }
    label.className='pair';
  }
  // Light inks for the dark split-flap board. The train class only
  // controls the separate service plate. Section suffixes share one ink.
  const lineInks={
    九州新幹線:'#ff85a1',西九州新幹線:'#ff9785',山陽新幹線:'#74c3ff',東海道新幹線:'#ffaf62',
    鹿児島本線:'#ff8076',日豊本線:'#71baff',長崎本線:'#66d4f5',佐世保線:'#b4a2ff',
    大村線:'#65dbba',久大本線:'#8cd581',豊肥本線:'#ff996a',香椎線:'#92abff',
    篠栗線:'#ffce59',福北ゆたか線:'#ffce59',筑豊本線:'#ed94c5',若松線:'#ed94c5',
    原田線:'#91d896',筑肥線:'#cc9fff',唐津線:'#f7d665',日田彦山線:'#ffa559',
    後藤寺線:'#a1d488',三角線:'#70d5eb',肥薩線:'#89d598',吉都線:'#d6d57a',
    宮崎空港線:'#fdac67',日南線:'#68dbca',指宿枕崎線:'#ffe06c',山陽本線:'#ffbd66',博多南線:'#91b5ff',
    空港線:'#ffab65',箱崎線:'#72baff',七隈線:'#6fdda2',北九州モノレール:'#70d0ff',
    西鉄天神大牟田線:'#6fc5ff',西鉄太宰府線:'#f99ac2',西鉄甘木線:'#ffbf6e',西鉄貝塚線:'#80dccc',
    甘木鉄道甘木線:'#ffab78',平成筑豊鉄道伊田線:'#fa9fa1',平成筑豊鉄道糸田線:'#ffce74',
    平成筑豊鉄道田川線:'#87dca2',平成筑豊鉄道門司港レトロ観光線:'#8ed6ea',
    筑豊電気鉄道線:'#ffbb76',松浦鉄道西九州線:'#79d9ef',島原鉄道線:'#ffd865',
    長崎電軌1系統:'#80b6ff',長崎電軌3系統:'#ff8b8d',長崎電軌4系統:'#ffcf68',長崎電軌5系統:'#83d892',
    熊本電鉄本線:'#82ccff',熊本電鉄上熊本線:'#ffa67c',南阿蘇鉄道高森線:'#94dc81',
    くま川鉄道湯前線:'#9cceef',肥薩おれんじ鉄道線:'#ffae55',
    熊本市電A系統:'#ff8289',熊本市電B系統:'#77baff',鹿児島市電1系統:'#78dbb0',鹿児島市電2系統:'#ff887a',
    皿倉山ケーブルカー:'#a8dc81',別府ラクテンチケーブル線:'#ffc579'
  };
  function lineInk(name){
    const line=name.normalize('NFKC').trim().replace(/^JR\s*/,'').replace(/\s*\(.*\)$/,'');
    if(Object.hasOwn(lineInks,line))return lineInks[line];
    const short=line.replace(/^(?:九州|西日本|東海|(?:福岡市)?地下鉄)\s*/,'');
    if(Object.hasOwn(lineInks,short))return lineInks[short];
    // Imported routes also keep a consistent color across sessions.
    let hue=0;
    for(const c of line)hue=(hue*31+c.codePointAt(0))%360;
    return 'hsl('+hue+' 78% 74%)';
  }
  // Each side of the hinge carries a row of 12-segment cells. The six outer
  // strokes, middle bar, four diagonals and central upright are independent.
  const codeBars={
    A:'M3 1H29L24 6H8Z', B:'M26 8L31 3V22L28 25L26 23Z',
    C:'M28 27L31 30V49L26 44V29Z', D:'M3 51L8 46H24L29 51Z',
    E:'M1 30L4 27L6 29V44L1 49Z', F:'M1 3L6 8V23L4 25L1 22Z',
    G:'M5 26L8 23.5H24L27 26L24 28.5H8Z',
    H:'M7 7H11L17 22H12L7 12Z', I:'M21 7H25V12L20 22H15Z',
    J:'M15 30H20L25 40V45H21Z', K:'M12 30H17L11 45H7V40Z',
    L:'M13.5 7H18.5V45H13.5Z'
  };
  const codeMasks={
    '0':'ABCDEFIK','1':'BCI','2':'ABDEG','3':'ABCDG','4':'BCFG',
    '5':'ACDFG','6':'CDEFG','7':'AIK','8':'ABCDEFG','9':'ABCFG',
    A:'ABCEFG',B:'ABCDGL',C:'ADEF',D:'ABCDL',E:'ADEFG',F:'AEFG',
    G:'ACDEF',H:'BCEFG',I:'ADL',J:'BCDE',K:'EFIJ',N:'BCEFHJ',
    O:'ABCDEF',R:'ABEFGJ',T:'AL'
  };
  function makeCodeRow(columns){
    const row=create('codeRow');
    if(columns>2)row.classList.add('wide');
    const ns='http://www.w3.org/2000/svg';
    for(let i=0;i<columns;i++){
      const cell=document.createElementNS(ns,'svg');
      cell.setAttribute('viewBox','0 0 32 52');
      cell.setAttribute('preserveAspectRatio','none');
      cell.classList.add('codeDigit');
      for(const d of Object.values(codeBars)){
        const path=document.createElementNS(ns,'path');
        path.setAttribute('d',d);cell.append(path);
      }
      row.append(cell);
    }
    return row;
  }
  // A lit pattern may change in place, but a different layout must flip in.
  function paintCodeRow(row,chars){
    row.classList.toggle('empty',!chars);
    for(let i=0;i<row.children.length;i++){
      const cell=row.children[i];
      const ch=chars[i]||' ';
      if(cell.dataset.char===ch)continue;
      cell.dataset.char=ch;
      const mask=codeMasks[ch]||'';
      let j=0;
      for(const key in codeBars)cell.children[j++].classList.toggle('lit',mask.includes(key));
    }
  }
  function codeFace(face,entry,low){
    if(!entry)return;
    const rim=create('codeFrame '+entry.frame.shape);
    rim.style.setProperty('--rim',entry.frame.color);
    const row=makeCodeRow(entry.frame.columns);
    paintCodeRow(row,low?entry.bottom:entry.top);
    rim.append(row);face.append(rim);
  }
  function half(id,value,low){
    const h=create(low?'half low':'half'), f=create('face'), label=document.createElement('span');
    if(id==='stationCode'){codeFace(f,value,low);h.append(f);return h}
    if(id==='kind')h.dataset.kind=value;
    if(id==='route')h.style.color=lineInk(value);
    writeLabel(label,id,value);f.append(label);
    const sub=id==='station'||id==='sampleFlap'?reading(value,$(id).dataset.value===value?$(id).dataset.kana:''):id==='phase'?phases[value]:null;
    if(sub){const small=document.createElement('small');small.textContent=sub;f.append(small)}
    h.append(f);return h;
  }
  function fit(el){
    const leaf=el.firstElementChild;
    if(el.id==='stationCode'||!leaf?.clientWidth)return;
    const width=leaf.clientWidth-Math.min(16,Math.max(6,leaf.clientWidth*.087));
    const height=leaf.clientHeight-1;
    const labels=[];
    for(const f of leaf.querySelectorAll('.face')){
      const label=f.firstElementChild,sub=label.nextElementSibling;
      label.style.fontSize='';
      labels.push({label,sub});
    }
    // Measure outside the turn's transform. Narrow the glyphs a little before
    // reducing their height. Re-measure with the actual font and letter spacing.
    for(const item of labels){
      const {label,sub}=item;
      if(!label.textContent)continue;
      const room=height-(sub?sub.offsetHeight+parseFloat(getComputedStyle(sub).marginTop):0);
      const factor=Math.min(1,room/label.offsetHeight,width/(.72*label.offsetWidth));
      if(factor<1)item.size=Math.max(1,parseFloat(getComputedStyle(label).fontSize)*factor);
    }
    for(const {label,size} of labels)if(size)label.style.fontSize=size+'px';
    for(const {label,sub} of labels){
      for(const text of [label,sub])if(text){
        const w=text.offsetWidth;
        text.style.transform=w>width?'scaleX('+width/w+')':'';
      }
    }
  }
  const ro=new ResizeObserver(entries=>entries.forEach(e=>fit(e.target)));
  // The pointer is per display. A retargeted animation starts at its last
  // completed leaf, never at a future destination that was still in flight.
  function change(id,value,kana=''){
    const el=$(id),deck=decks[id],isCode=id==='stationCode';
    if(isCode){
      if(el._entry===value)return;
      el._entry=value;
    }else{
      value=String(value??'');
      if(el.dataset.value===value && el.dataset.kana===kana)return;
      el.dataset.kana=kana;
    }
    if(id==='route')el.parentElement.style.color=lineInk(value);
    if(deck===stationDeck)addStation(value,kana);
    // A number or station code can change without changing its physical leaf.
    const faceOf=v=>isCode&&v?v.frame:deck===numbers&&v?'号':v;
    if(!deck.includes(faceOf(value)))deck.push(faceOf(value));
    const old=el._shown;
    el.dataset.value=isCode&&value?value.code:value;
    el.setAttribute('aria-label',isCode?(value?'駅番号 '+value.code:'駅番号なし'):value||'空欄');
    if(isCode&&value&&old&&old.frame===value.frame&&!el._cancel){
      const rows=el.querySelectorAll('.codeRow');
      paintCodeRow(rows[0],value.top);
      paintCodeRow(rows[1],value.bottom);
      el._shown=value;
      return;
    }
    if(deck===numbers&&old&&value&&!el._cancel){
      for(const digits of el.querySelectorAll('.trainDigits'))paint(digits,numberText(value));
      el._shown=value;
      return;
    }
    if(el._cancel)el._cancel();
    if(!el.firstChild){const face=create('leaf');face.setAttribute('aria-hidden','true');el.append(face);ro.observe(el)}
    const leaf=el.firstChild;
    const show=v=>{el._shown=v;leaf.replaceChildren(half(id,v,false),half(id,v,true));fit(el)};
    if(old===undefined||faceOf(old)===faceOf(value)||matchMedia('(prefers-reduced-motion:reduce)').matches||document.hidden||!el.clientWidth){show(value);return}
    // All station displays use the same cyclic deck. Long changes compress
    // travel time for the passenger view. The inspector can step every leaf.
    const a=deck.indexOf(faceOf(old)),delta=(deck.indexOf(faceOf(value))-a+deck.length)%deck.length;
    const turns=isCode?1:Math.min(deck===stationDeck?14:6,delta);
    const duration=id==='sampleFlap'?100:turns<=2?160:Math.max(65,Math.min(115,980/turns));
    let timeout, i=0,prior=old;
    el._cancel=()=>{clearTimeout(timeout);el._cancel=null};
    function step(){
      if(!el.isConnected)return;
      i++;
      const offset=turns===delta||i<4?i:delta-(turns-i);
      const v=i===turns?value:deck[(a+offset)%deck.length];
      const up=half(id,prior,false),down=half(id,v,true);
      up.classList.add('turn');down.classList.add('turn');
      leaf.replaceChildren(half(id,v,false),half(id,prior,true),up,down);fit(el);
      up.animate([{transform:'rotateX(0)'},{transform:'rotateX(-90deg)',filter:'brightness(.55)'}],{duration:duration*.5,easing:'ease-in',fill:'forwards'});
      down.animate([{transform:'rotateX(90deg)',filter:'brightness(.65)'},{transform:'rotateX(0)'}],{duration:duration*.5,delay:duration*.5,easing:'ease-out',fill:'both'});
      prior=v;click();
      timeout=setTimeout(()=>{el._shown=v;if(i<turns)step();else{show(value);el._cancel=null}},duration);
    }
    step();
  }
  // The meters and their units use the same 16 segments and a separate point.
  // A B = top, C D = right, E F = bottom, G H = left, I J = waist.
  // K L M radiate from the centre towards the top, N O P towards the bottom.
  const bars={
    A:'M4 1H16.3L17.6 2.4V5L16.3 6.4H8.3Z',
    B:'M18.4 2.4L19.7 1H32L27.7 6.4H19.7L18.4 5Z',
    C:'M33.1 2L35 4V28L32.2 31 29.5 28.3V7Z',
    D:'M32.2 33L35 36V60L33.1 62 29.5 57V35.7Z',
    E:'M18.4 59L19.7 57.6H27.7L32 63H19.7L18.4 61.6Z',
    F:'M4 63L8.3 57.6H16.3L17.6 59V61.6L16.3 63Z',
    G:'M1 36L3.8 33 6.5 35.7V57L2.9 62 1 60Z',
    H:'M1 4L2.9 2 6.5 7V28.3L3.8 31 1 28Z',
    I:'M4.9 32L7.7 29.3H13.2L17.1 32 13.2 34.7H7.7Z',
    J:'M18.9 32L22.8 29.3H28.3L31.1 32 28.3 34.7H22.8Z',
    K:'M7.4 7.4H10.6L15.4 18.5 17.4 31 11.6 26.8 7.4 14.4Z',
    L:'M15.6 8.7L18 6.8 20.4 8.7V16.4L18 28.9 15.6 16.4Z',
    M:'M25.4 7.4H28.6V14.4L24.4 26.8 18.6 31 20.6 18.5Z',
    N:'M18.6 33L24.4 37.2 28.6 49.6V56.6H25.4L20.6 45.5Z',
    O:'M15.6 47.6L18 35.1 20.4 47.6V55.3L18 57.2 15.6 55.3Z',
    P:'M7.4 49.6L11.6 37.2 17.4 33 15.4 45.5 10.6 56.6H7.4Z'
  };
  const masks={
    0:'ABCDEFGHMP',1:'CDM',2:'ABCEFGIJ',3:'ABCDEFIJ',4:'CDHIJ',
    5:'ABDEFHIJ',6:'DEFGHIJ',7:'ABMP',8:'ABCDEFGHIJ',9:'ABCDHIJ',
    A:'ABCDGHIJ',B:'ABCDEFJLO',C:'ABEFGH',D:'ABCDEFLO',E:'ABEFGHIJ',
    F:'ABGHIJ',G:'ABDEFGHJ',H:'CDGHIJ',I:'ABEFLO',J:'CDEFG',
    K:'GHIMN',L:'EFGH',M:'CDGHKM',N:'CDGHKN',O:'ABCDEFGH',
    P:'ABCGHIJ',Q:'ABCDEFGHN',R:'ABCGHIJN',S:'ABDEFHIJ',T:'ABLO',
    U:'CDEFGH',V:'GHMP',W:'CDGHNP',X:'KMNP',Y:'KMO',Z:'ABEFMP',
    '-':'IJ','/':'MP',' ':''
  };
  const svgNode=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
  function path(d){
    const p=svgNode('path');
    p.setAttribute('d',d);
    return p;
  }
  function svgBox(name,width){
    const svg=svgNode('svg');
    svg.classList.add(name);
    svg.setAttribute('viewBox','0 0 '+width+' 64');
    svg.setAttribute('preserveAspectRatio','none');
    return svg;
  }

  // The point belongs to the cell. A colon is a pair of fixed separator lamps.
  const keys=Object.keys(bars);
  function cell(c){
    const colon=c===':',svg=svgBox(colon?'colon':'segment',colon?14:44);
    svg.setAttribute('aria-hidden','true');
    if(colon){
      const dots=path('M3 15h7v7H3ZM3 42h7v7H3Z');
      dots.classList.add('lit');svg.append(dots);
    }else{
      const dot=svgNode('circle');
      dot.classList.add('dot');
      dot.setAttribute('cx',39.5);dot.setAttribute('cy',59.5);dot.setAttribute('r',3.9);
      svg.append(...keys.map(k=>path(bars[k])),dot);
    }
    return svg;
  }
  function paint(el,text){
    let slot=0;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(c==='.')continue;
      let svg=el.children[slot++];
      if(!svg||svg.classList.contains('colon')!==(c===':')){
        const replacement=cell(c);
        if(svg)svg.replaceWith(replacement);
        else el.append(replacement);
        svg=replacement;
      }
      if(c===':')continue;
      if(svg.dataset.char!==c){
        svg.dataset.char=c;
        const mask=masks[c.toUpperCase()]||'';
        for(let j=0;j<keys.length;j++)svg.children[j].classList.toggle('lit',mask.includes(keys[j]));
      }
      svg.lastElementChild.classList.toggle('lit',text[i+1]==='.');
    }
    while(el.childElementCount>slot)el.lastElementChild.remove();
  }
  const distances=new Set(['nextkm','customkm','endkm']);
  function formatDistance(km,precision=2){
    if(!Number.isFinite(km))return {value:'---.--',unit:'km'};
    // Decide before rounding so the last metres never read 1.00 KM or 1000 M.
    if(km<1)return {value:String(Math.min(999,Math.round(Math.max(0,km)*1000))),unit:'m'};
    return {value:km.toFixed(precision),unit:'km'};
  }
  function distanceMeter(id,km){
    const {value,unit}=formatDistance(km);
    digital(id,value,unit);
  }
  function digital(id,str,unit='km'){
    const el=$(id);
    if(el.dataset.value===str)return;
    el.dataset.value=str;
    el.setAttribute('aria-label',str.trim());
    if(distances.has(id)){
      // Keep all six numeric cells and both unit cells in the same positions.
      str=str.padStart(unit==='m'?6:7,' ');
      const label=el.nextElementSibling;
      if(label.getAttribute('aria-label')!==unit){
        label.setAttribute('aria-label',unit);
        paint(label,unit.padStart(2,' '));
      }
    }
    paint(el,str);
  }
  for(const unit of document.querySelectorAll('.well .unit'))paint(unit,unit.getAttribute('aria-label'));
  function tick(){
    const iso=new Date(Date.now()+32400000).toISOString();
    digital('date',iso.slice(0,10).replaceAll('-','/'));
    digital('time',iso.slice(11,20));
    digital('msec',iso.slice(20,23));
    requestAnimationFrame(tick);
  }
  tick();
  return {change,digital,formatDistance,distanceMeter,decks,enableSound,stations,addStation,reading};
})();
