'use strict';
window.Board=(()=>{
  const $=id=>document.getElementById(id), create=cl=>Object.assign(document.createElement('div'),{className:cl});
  const stations=new Map();
  window.Routes.forEach(r=>r.stations.forEach(([s,,,y])=>{if(!stations.has(s))stations.set(s,y)}));
  for(const [name,kana] of window.ExtraStations)if(!stations.has(name))stations.set(name,kana);
  const names=['','さくら','つばめ','みずほ','かもめ','のぞみ','ひかり','こだま','ソニック','にちりん','にちりんシーガイア','ひゅうが','きりしま','リレーかもめ','みどり','ハウステンボス','かささぎ','かいおう','ゆふ','ゆふいんの森','あそぼーい！','九州横断特急','あそ','Ａ列車で行こう','あそぼーい！','海幸山幸','指宿のたまて箱','ふたつ星４０４７','３６ぷらす３','かんぱち','いちろく','有明','シーサイドライナー','なのはな','マリンライナー西戸崎','SL人吉','おれんじ食堂','しまてつカフェトレイン'];
  const stationDeck=['',...stations.keys()], serviceDeck=[...new Set([...names,...window.JRProfiles.map(p=>p.name),"A列車で行こう"])], numbers=['',...Array.from({length:9999},(_,i)=>(i+1)+'号')];
  const phases={'ただいま':'NOW AT','次は':'NEXT','まもなく':'ARRIVING','次は 終点':'NEXT · LAST','まもなく 終点':'ARRIVING · LAST','測位中':'LOCATING','位置不明':'NO SIGNAL'};
  const decks={sampleFlap:stationDeck,station:stationDeck,dest:stationDeck,target:stationDeck,stop0:stationDeck,stop1:stationDeck,stop2:stationDeck,service:serviceDeck,number:numbers,phase:Object.keys(phases),kind:['普通','快速','区快','特急','新幹線'],route:[...new Set(Routes.map(r=>r.name))]};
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
  function writeLabel(label,id,value){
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
  function half(id,value,low){
    const h=create(low?'half low':'half'), f=create('face'), label=document.createElement('span');
    if(id==='kind')h.dataset.kind=value;
    writeLabel(label,id,value);f.append(label);
    const sub=id==='station'||id==='sampleFlap'?reading(value,$(id).dataset.value===value?$(id).dataset.kana:''):id==='phase'?phases[value]:null;
    if(sub){const small=document.createElement('small');small.textContent=sub;f.append(small)}
    h.append(f);return h;
  }
  function fit(el){
    const leaf=el.firstElementChild;
    if(!leaf?.clientWidth)return;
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
    const el=$(id),deck=decks[id];value=String(value??'');
    if(el.dataset.value===value && el.dataset.kana===kana)return;
    el.dataset.kana=kana;
    if(deck===stationDeck)addStation(value,kana);
    if(!deck.includes(value))deck.push(value);
    const old=el._shown;
    el.dataset.value=value;el.setAttribute('aria-label',value||'空欄');
    if(el._cancel)el._cancel();
    if(!el.firstChild){const face=create('leaf');face.setAttribute('aria-hidden','true');el.append(face);ro.observe(el)}
    const leaf=el.firstChild;
    const show=v=>{el._shown=v;leaf.replaceChildren(half(id,v,false),half(id,v,true));fit(el)};
    if(old===undefined||old===value||matchMedia('(prefers-reduced-motion:reduce)').matches||document.hidden||!el.clientWidth){show(value);return}
    // All station displays use the same cyclic deck. Long changes compress
    // travel time for the passenger view. The inspector can step every leaf.
    const a=deck.indexOf(old),delta=(deck.indexOf(value)-a+deck.length)%deck.length;
    const turns=Math.min(deck===stationDeck?14:6,delta);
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
  const p=['M4 1H28L24 5H8Z','M29 2 31 4V26L28 29 26 27V7Z','M28 31 31 34V56L29 58 26 53V33Z','M4 59 8 55H24L28 59Z','M1 34 4 31 6 33V53L3 58 1 56Z','M1 4 3 2 6 7V27L4 29 1 26Z','M5 30 8 28H24L27 30 24 32H8Z'];
  // Open-ended 6 and 9 omit the top (0) and bottom (3) segments respectively.
  const masks=['012345','12','01643','01623','5612','05623','56423','012','0123456','01256'];
  const namespace='http://www.w3.org/2000/svg';
  const distances=new Set(['nextkm','customkm','endkm']);
  const separators={
    '.':['0 0 8 60',['M1 53h6v6H1Z']],
    ':':['0 0 8 60',['M1 14h6v6H1ZM1 40h6v6H1Z']],
    '/':['0 0 17 60',['M0 59 12 1H16L4 59Z']]
  };
  const fullDigit=['0 0 32 60',p];
  // Crop the normal 1 to its two right-hand bars, keeping their original scale.
  const halfDigit=['25 0 7 60',p.slice(1,3)];
  function glyph(c,oneOnly){
    const svg=document.createElementNS(namespace,'svg'),sep=separators[c];
    const [box,paths]=sep||(oneOnly?halfDigit:fullDigit);
    svg.setAttribute('viewBox',box);svg.setAttribute('aria-hidden','true');
    for(const d of paths){
      const path=document.createElementNS(namespace,'path');
      path.setAttribute('d',d);
      if(sep)path.classList.add('lit');
      svg.append(path);
    }
    return svg;
  }
  function paint(el,char,oneOnly){
    if(oneOnly){
      for(const bar of el.children)bar.classList.toggle('lit',char==='1');
      return;
    }
    const marks=masks[char]||(char==='-'?'6':'');
    for(let i=0;i<el.children.length;i++)el.children[i].classList.toggle('lit',marks.includes(String(i)));
  }
  function digital(id,str){
    const el=$(id);
    let prev=el.dataset.value||'';
    if(prev===str)return;
    el.dataset.value=str;el.setAttribute('aria-label',str.trim());
    let oneOnly=false,layoutChanged=false;
    if(distances.has(id)){
      // Reserve a half digit even while unlit. Imported routes can exceed 1,999.99 km.
      str=str.padStart(7,' ');
      prev=prev.padStart(7,' ');
      oneOnly=str.length===7&&(str[0]===' '||str[0]==='1');
      const wide=!oneOnly;
      layoutChanged=el.classList.contains('long')!==wide;
      if(layoutChanged)el.classList.toggle('long',wide);
    }
    const resized=layoutChanged||el.childElementCount!==str.length;
    if(resized){
      el.replaceChildren(...Array.from(str,(c,i)=>glyph(c,oneOnly&&i===0)));
    }
    for(let i=0;i<str.length;i++){
      if((resized||prev[i]!==str[i])&&!separators[str[i]])paint(el.children[i],str[i],oneOnly&&i===0);
    }
  }
  function tick(){
    const iso=new Date(Date.now()+32400000).toISOString();
    digital('date',iso.slice(0,10).replaceAll('-','/'));digital('time',iso.slice(11,19));digital('msec',iso.slice(19,23));
    requestAnimationFrame(tick);
  }
  tick();
  return {change,digital,decks,enableSound,stations,addStation,reading};
})();
