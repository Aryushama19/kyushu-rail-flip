(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const kana=s=>s.normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/\s/g,'');
  const names=new Map();
  const records=window.ExtraStations.map(([name,y,lat,lon,pref,line])=>{
    const item={name,y,lat,lon,pref,line,term:kana(name+' '+y+' '+pref)};
    if(!names.has(name))names.set(name,[]);
    names.get(name).push(item);
    return item;
  });
  function distance([lat,lon],s){
    const rad=Math.PI/180;
    const square=Math.sin((s.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(s.lat*rad)*Math.sin((s.lon-lon)*rad/2)**2;
    return 12742*Math.asin(Math.sqrt(Math.min(1,square)));
  }
  function matches(term){
    const q=kana(term).replace(/駅$/,'');
    if(!q)return records.slice();
    const first=[],later=[];
    for(const s of records)if(s.term.includes(q))(s.name===q||s.y===q?first:later).push(s);
    return first.concat(later);
  }
  function item(name,note,action,chosen=false){
    const b=document.createElement('button');
    b.textContent=name;
    if(chosen)b.classList.add('selected');
    const small=document.createElement('small');small.textContent=note;b.append(small);
    b.onclick=action;return b;
  }
  function inspect(){
    const deck=Board.decks.station;
    const list=deck.filter(n=>n&&n!=='―');
    const current=$('station').dataset;
    let index=Math.max(0,list.indexOf(current.value)),playing=false,timer;
    window.present('駅名フリップ',
      '<div class="deckView"><div id="sampleFlap" class="flap"></div></div>'+
      '<div class="deckNav"><span id="deckPos"></span><button id="deckNext">次の1枚</button><button class="primary" id="deckPlay">連続送り</button></div>'+
      '<p>全国の駅名を共通の順番で収録しています。連続送りでは1枚ずつ進みます。</p>'+
      '<input id="deckQuery" type="search" placeholder="駅名・読み・都道府県" aria-label="駅名を探す"><div class="picker" id="deckHits"></div>'+
      '<button class="wide" id="deckMore" hidden>さらに表示</button>');
    const sample=$('sampleFlap'),play=$('deckPlay'),hits=$('deckHits');
    const show=y=>{
      Board.change('sampleFlap',list[index],y||'');
      $('deckPos').textContent=(index+1).toLocaleString('ja-JP')+' / '+list.length.toLocaleString('ja-JP')+'枚';
    };
    const stop=()=>{playing=false;clearInterval(timer);play.textContent='連続送り'};
    function next(){
      if(!sample.isConnected||!$('modal').open){stop();return}
      index=(index+1)%list.length;show();
    }
    $('modal').addEventListener('close',stop,{once:true});
    play.onclick=()=>{
      if(playing){stop();return}
      playing=true;play.textContent='停止';next();timer=setInterval(next,260);
    };
    $('deckNext').onclick=()=>{stop();next()};
    function find(){
      const q=$('deckQuery').value;
      hits.replaceChildren();
      const results=matches(q);
      const add=(n,y,info)=>hits.append(item(n,info,()=>{
        stop();index=list.indexOf(n);show(y);$('body').scrollTop=0;
      }));
      for(const n of list)if(!names.has(n)&&kana(n).includes(kana(q)))results.push({name:n,y:'',pref:'追加済み'});
      let offset=0;
      const more=$('deckMore');
      more.onclick=()=>{
        for(const s of results.slice(offset,offset+50))add(s.name,s.y,s.y+'　'+s.pref);
        offset+=50;
        more.hidden=offset>=results.length;
      };
      more.onclick();
      if(!hits.children.length)hits.textContent='該当する駅名はありません。';
    }
    $('deckQuery').oninput=find;
    find();show(current.kana);
  }
  function pick({route,point,km,nav,stops,target,known,choose}){
    function distanceLabel(kilometres,precision){
      const {value,unit}=Board.formatDistance(kilometres,precision);
      return '　'+value+' '+unit;
    }
    let anywhere=typeof target==='object';
    window.present('距離を表示する駅',
      '<div class="scopeTabs"><button id="along">乗車区間</button><button id="allStations">全国の駅</button></div>'+
      '<input type="search" id="filter" placeholder="駅名・読み・都道府県" aria-label="駅名で検索">'+
      '<p id="scopeNote"></p><div id="choices" class="picker"></div><button class="wide" id="moreStations" hidden>さらに表示</button>');
    const box=$('choices'),input=$('filter'),more=$('moreStations');
    let visible=60;
    function fill(){
      $('allStations').setAttribute('aria-pressed',String(anywhere));$('along').setAttribute('aria-pressed',String(!anywhere));
      const q=kana(input.value).replace(/駅$/,'');
      box.replaceChildren();more.hidden=true;
      $('scopeNote').textContent=anywhere?'選んだ駅までの直線距離を表示します。同名駅は地域と路線で選べます。':'前方の駅まで線路に沿った距離を表示します。';
      if(!anywhere){
        route.stations.forEach(([n,,,y],i)=>{
          if(known&&km>nav.km[i]+.095||!kana(n+' '+(y||'')).includes(q))return;
          box.append(item(n,(stops.includes(i)?'停車':'通過')+(known?distanceLabel(nav.km[i]-km):''),()=>choose(i),i===target));
        });
        if(!box.children.length){
          const b=item('全国の駅から検索','乗車区間に該当する駅がありません',()=>switchTo(true));
          box.append(b);
        }
      }else{
        const results=matches(q);
        for(const s of results.slice(0,visible)){
          const label=s.pref+'・'+s.line+(known?distanceLabel(distance(point,s),1):'');
          box.append(item(s.name,label,()=>choose(s),s===target));
        }
        more.hidden=results.length<=visible;
        if(!results.length)box.textContent='該当する駅がありません。';
      }
    }
    const switchTo=all=>{anywhere=all;visible=60;fill()};
    more.onclick=()=>{visible+=60;fill()};
    $('along').onclick=()=>switchTo(false);$('allStations').onclick=()=>switchTo(true);
    input.oninput=()=>switchTo(anywhere);fill();
  }
  function restore(s){
    return names.get(s?.name)?.find(t=>t.lat===s.lat && t.lon===s.lon);
  }
  window.StationPicker={inspect,pick,restore,distance};
})();
