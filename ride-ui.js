'use strict';
window.initRideSearch=pathFor=>{
  const $=id=>document.getElementById(id);
  const opener=$('findTrain'),modal=$('modal');
  const preference='kyushu-guide:ride-search';
  const title='乗車中の列車候補';
  const routes=new Map(Routes.map(r=>[r.id,r]));
  const tokaido=new Set(window.JRTokaido?.stations.slice(0,-1).map(s=>s[0]));
  let pending=0,automatic=false;
  function setting(){
    try{return localStorage.getItem(preference)}catch{return null}
  }
  function save(on){
    try{localStorage.setItem(preference,on?'on':'off')}catch{}
  }
  function cancel(){
    pending++;
    automatic=false;
    opener.removeAttribute('aria-busy');
  }
  function clear(){
    cancel();
    // Drop the event handlers holding the temporary fix and candidate list.
    $('ridePanel')?.remove();
  }
  modal.addEventListener('close',()=>{if(!modal.open&&$('ridePanel'))clear()});
  function panel(){
    present(title,`<section id="ridePanel">
      <div id="rideState" role="status"></div>
      <div id="rideChoices"></div>
      <div class="rideActions">
        <button id="rideRetry">再検索</button>
        <button id="rideTimetable"><svg><use href="#timetable"/></svg>駅別時刻表</button>
      </div>
      <label class="rideAuto"><input type="checkbox" id="rideAuto">起動時に自動で探す</label>
    </section>`);
    $('rideAuto').checked=setting()!=='off';
    $('rideAuto').onchange=e=>save(e.target.checked);
    $('rideRetry').onclick=()=>search(false,true);
    $('rideTimetable').onclick=()=>{clear();$('schedule').click()};
  }
  function state(text,note){
    const label=document.createElement('strong'),hint=document.createElement('p');
    label.textContent=text;
    hint.textContent=note;
    $('rideState').replaceChildren(label,hint);
  }
  const pad=n=>String(n).padStart(2,'0');
  const hm=n=>Number.isFinite(n)?pad(Math.floor(n/60)%24)+':'+pad(n%60):'';
  function row(item,clock,fix,received){
    const {trip:t,index:i,kind,lineId,direction}=item;
    const a=t.stops[i],b=t.stops[i+1];
    const button=document.createElement('button');
    button.className='rideChoice';
    button.dataset.kind=kind;
    button.innerHTML=`<span class="rideService"><b></b><span></span></span>
      <strong></strong><span class="rideLeg"><span></span><svg><use href="#arrow"/></svg><span></span></span>
      <svg class="rideGo"><use href="#down"/></svg>`;
    const line=routes.get(lineId);
    const east=t.tokaido&&[a,b].some(s=>tokaido.has(s[0]));
    const name=east?'東海道新幹線':line?.name||t.line;
    const company=east?'JR東海':line?.company||t.company;
    const badge=button.querySelector('b');
    badge.textContent=kind;
    badge.nextElementSibling.textContent=name.startsWith(company)?name:company+' '+name;
    const service=kind==='普通'?'':[t.name,t.number?t.number+'号':''].join('');
    button.querySelector('strong').textContent=(service?service+'　':'')+t.destination+' 行';
    const leg=button.querySelector('.rideLeg');
    leg.firstElementChild.textContent=a[0]+(a[4]!=null?' '+hm(a[4])+'発':'');
    leg.lastElementChild.textContent=b[0]+(b[3]!=null?' '+hm(b[3])+'着':b[4]!=null?' '+hm(b[4])+'発':'');
    button.onclick=()=>{
      if(Date.now()-received>120000){search(false);return}
      const selected={...t,kind,date:clock.date,selectedLine:lineId,selectedDirection:direction};
      chooseTrip(selected,i,{fix:Date.now()-received<10000?fix:null});
    };
    return button;
  }
  function show(matches,clock,fix,received){
    const accuracy=Math.round(fix.coords.accuracy);
    const stamp=clock.time+' 現在　測位精度 約'+accuracy+' m';
    if(!matches.length){
      state('近くを走る列車が見つかりません',stamp+'。トンネルや地下では、電波が戻ってから再検索してください。遅れている列車は駅別時刻表から、未収録の列車は列車設定から選べます。');
      return;
    }
    state(stamp,'時刻表からの推定です。乗っている列車を選ぶとGPS案内が始まります。');
    for(const item of matches)$('rideChoices').append(row(item,clock,fix,received));
  }
  function locate(maximumAge=2000){
    return new Promise((resolve,reject)=>{
      navigator.geolocation.getCurrentPosition(fix=>resolve({fix,received:Date.now()}),reject,
        {enableHighAccuracy:true,maximumAge,timeout:12000});
    });
  }
  async function search(auto,retry=false){
    const id=++pending;
    automatic=auto;
    const current=()=>id===pending&&(auto?!modal.open:modal.open&&$('ridePanel'));
    if(!auto){
      panel();
      state('現在地を確認しています','位置情報の利用を許可してください。現在地と時刻の照合はこの端末内で行います。');
      $('rideRetry').disabled=true;
    }
    function failure(label,note){
      if(!auto&&current()){
        state(label,note);
        $('rideRetry').disabled=false;
      }
    }
    opener.setAttribute('aria-busy','true');
    try{
      if(!window.isSecureContext||!navigator.geolocation){
        failure('位置情報を利用できません','位置情報に対応したブラウザで、HTTPSの公開ページを開いてください。');
        return;
      }
      let {fix,received}=await locate();
      if(!current())return;
      if(!auto&&setting()==null)save(true);
      if(!auto)state('時刻表と照合しています','初回はJRの時刻表の読み込みに少し時間がかかります。');
      await RideSchedule.ready(retry);
      if(!current())return;
      if(Date.now()-received>10000||!RideMatch.usable(fix)){
        ({fix,received}=await locate(0));
        if(!current())return;
      }
      if(!RideMatch.usable(fix)){
        failure('測位精度が足りません','窓際など電波が届きやすい場所で再検索してください。');
        return;
      }
      const clock=RideMatch.clock(received);
      const matches=RideMatch.rank(RideSchedule.catalogue(clock.date),clock.minute,fix,pathFor);
      if(auto){
        if(!matches.length||document.hidden)return;
        panel();
      }
      $('rideRetry').disabled=false;
      show(matches,clock,fix,received);
    }catch(error){
      if(error.code===1)failure('位置情報が許可されていません','ブラウザのサイト設定で位置情報を許可してから、再検索してください。');
      else if(error.code===2||error.code===3)failure('現在地を取得できません','端末の位置情報をオンにし、電波の届く場所で再検索してください。');
      else failure('列車を検索できませんでした','再検索するか、駅別時刻表から選んでください。');
    }finally{
      if(id===pending)cancel();
    }
  }
  opener.onclick=()=>search(false);
  // A late permission result must not interrupt another action or replace a dialog.
  function interrupt(){if(automatic)cancel()}
  for(const event of ['pointerdown','keydown','click'])document.addEventListener(event,interrupt,true);
  // A home-screen shortcut can resume the existing page instead of reloading.
  let hiddenAt=document.hidden?-Infinity:null;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){hiddenAt=Date.now();interrupt();return}
    if(hiddenAt!=null&&Date.now()-hiddenAt>120000&&!modal.open&&!$('geo').classList.contains('on'))launch();
    hiddenAt=null;
  });
  async function launch(){
    if(setting()==='off'||document.hidden||!window.isSecureContext||!navigator.geolocation)return;
    const id=pending;
    automatic=true;
    let granted=setting()==='on';
    try{
      const permission=await navigator.permissions.query({name:'geolocation'});
      granted=permission.state==='granted';
    }catch{} // Without Permissions API only repeat a user-initiated search.
    if(id!==pending)return;
    if(granted&&!modal.open&&!document.hidden)search(true);
    else cancel();
  }
  launch();
};
