'use strict';
(()=>{
const $=id=>document.getElementById(id), $q=s=>document.querySelector(s);
const {change,digital,distanceMeter,decks}=Board;
const transfers=Transfers.create();
const motion=RailNav.meterMotion();
const gpsTimeout=20000;
let movingMeters=null,meterKm=0,pendingStop=null,zeroUntil=0;
const modal=$('modal'), body=$('body'), geo=$('geo');
const setIcon=(b,n)=>b.querySelector('use').setAttribute('href','#'+n);
const title=(b,t)=>{b.title=t;b.setAttribute('aria-label',t)};
const showMessage=s=>{
  const note=journey?.through?'停車駅の案内は姪浜までです。終点までの距離は筑肥線の'+journey.through+'までを含みます。':'';
  $('message').textContent=[note,s].filter(Boolean).join(' ');
  $('message').hidden=!$('message').textContent;
};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const findRoute=id=>Routes.find(r=>r.id===id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const end=a=>a[a.length-1];
window.present=(t,html)=>{
  $('title').textContent=t;body.innerHTML=html;
  if(!modal.open) modal.showModal();
  body.scrollTop=0;
  $('closeBtn').focus({preventScroll:true});
};
$('closeBtn').onclick=()=>modal.close();
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
let audio=false;
$('audio').onclick=()=>{
  audio=Board.enableSound(!audio);setIcon($('audio'),audio?'sound':'muted');title($('audio'),audio?'フリップ音をオフ':'フリップ音をオン');
};
$('full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen();
    else present('全画面表示','<p>このブラウザは全画面切り替えに対応していません。ホーム画面に追加して開くと、アドレスバーを隠せる場合があります。</p>');
  }catch{showMessage('この環境では全画面に切り替えられません。')}
};
document.addEventListener('fullscreenchange',()=>{const on=!!document.fullscreenElement;setIcon($('full'),on?'collapse':'expand');title($('full'),on?'全画面を終了':'全画面')});
const example={id:'kyushu-shinkansen',kind:'新幹線',name:'さくら',number:'401',start:0,finish:11,indices:[0,1,2,6,7,8,9,10,11]};
const profiles={
 'kyushu-shinkansen':['新幹線','さくら'],'sanyo-shinkansen':['新幹線','のぞみ'],'sanyo-kyushu':['新幹線','さくら'],'nishi-kyushu-shinkansen':['新幹線','かもめ'],
 'hakata-oita':['特急','ソニック'],'hakata-takeo':['特急','リレーかもめ'],'hakata-htb':['特急','ハウステンボス'],'hakata-hizenkashima':['特急','かささぎ'],'hakata-yufu':['特急','ゆふいんの森'],'sasebo-nagasaki':['快速','シーサイドライナー'],'miyazaki-oita':['特急','にちりん'],'aso':['特急','あそぼーい！']
};
let journey,route,stops,nav,km=0,speed=0,target=0,paused=false,dwell=0,watch=null,mode='demo',lastFix=0,badGPS=false,finished=false;
let token=0,lastFrame=0,extraKm=0,approaching=null,scheduledStop=null;
// A timetable boundary is not a terminus. Use the track geometry beyond
// Meinohama only for remaining distance, without guessing calls or times.
function throughDistance(j,r){
  if(!j.through || end(r.stations)[0]!=='姪浜')return 0;
  const jr=findRoute('chikuhi');
  const to=jr.stations.findIndex(s=>s[0]===j.through);
  return to>0?RailNav.build(jr,[0,to]).km[to]:0;
}
function orient(base,a,b){
  const low=Math.min(a,b),high=Math.max(a,b),stations=base.stations.slice(low,high+1);
  const segments=(base.segments||[]).slice(low,high);
  if(a>b){stations.reverse();segments.reverse();for(let i=0;i<segments.length;i++)segments[i]=segments[i].slice().reverse()}
  const lines=base.lines?.slice(low,high);
  if(lines&&a>b)lines.reverse();
  return {...base,stations,segments,lines};
}
function remember(){
  try{localStorage.setItem('kyushu-guide:journey:v1',JSON.stringify({journey,target}))}catch{}
}
function load(j,initial=false,selected,atIndex=0){
  const base=j.custom||findRoute(j.id);
  if(!base||j.finish===j.start||!base.stations[j.start]||!base.stations[j.finish])throw Error('区間を確認してください。');
  const r=orient(base,j.start,j.finish),list=j.indices.map(i=>Math.abs(i-j.start));
  if(list[0]!==0||end(list)!==r.stations.length-1)throw Error('両端の駅が必要です。');
  const plan=RailNav.build(r,list);
  stopGPS();transfers.reset();approaching=null;
  journey=j;route=r;stops=list;nav=plan;mode='demo';paused=false;finished=false;
  extraKm=throughDistance(j,r);
  const startStop=clamp(atIndex,0,stops.length-2);
  km=initial?Math.max(0,nav.km[6]-12.45):nav.km[stops[startStop]];
  speed=initial?241.6:0;
  dwell=initial?0:3.8;
  target=StationPicker.restore(selected)??(Number.isInteger(selected)&&r.stations[selected]?selected:stops[Math.min(stops.length-1,initial?5:startStop+3)]);
  showMessage('');setUp();draw();updateMode();remember();
}
// The physical line changes at junctions on through services.
const boundaries={
  'sanyo-kyushu':['山陽新幹線','博多','九州新幹線'],
  'hakata-oita':['鹿児島本線','小倉','日豊本線'],
  'hakata-takeo':['鹿児島本線','鳥栖','長崎本線','江北','佐世保線'],
  'hakata-htb':['鹿児島本線','鳥栖','長崎本線','江北','佐世保線','早岐','大村線'],
  'hakata-hizenkashima':['鹿児島本線','鳥栖','長崎本線'],
  'hakata-yufu':['鹿児島本線','久留米','久大本線','大分','日豊本線'],
  'misumi':['鹿児島本線','宇土','三角線'],
  'nichinan':['日豊本線','南宮崎','日南線'],
  'aso':['豊肥本線','大分','日豊本線'],
  'sasebo-nagasaki':['佐世保線','早岐','大村線','諫早','長崎本線'],
  'subway-chikuhi':['福岡市地下鉄空港線','姪浜','筑肥線'],
  'shimonoseki-hakata':['山陽本線','門司','鹿児島本線'],
  'nishitetsu-dazaifu':['西鉄天神大牟田線','西鉄二日市','西鉄太宰府線'],
  'nishitetsu-amagi':['西鉄甘木線','宮の陣','西鉄天神大牟田線'],
  'miyazaki-oita':['日豊本線','南宮崎','日南線','田吉','宮崎空港線'],
  'miyazaki-airport':['日豊本線','南宮崎','日南線','田吉','宮崎空港線']
};
function activeLine(){
  const idx=nav.km.findIndex(k=>k>km+.002);
  const seg=idx<0?route.stations.length-2:Math.max(0,idx-1);
  return lineAt(seg);
}
function lineAt(seg){
  if(route.lines?.[seg])return route.lines[seg];
  const ends=[route.stations[seg][0],route.stations[seg+1][0]];
  if(journey.tripRouteId==='line-99906')return ends.every(n=>findRoute('line-99905').stations.some(s=>s[0]===n))?'福岡市地下鉄空港線':'福岡市地下鉄箱崎線';
  const parts=boundaries[route.id];
  if(!parts)return route.name;
  const base=findRoute(route.id);
  const absolute=journey.start<journey.finish?journey.start+seg:journey.start-seg-1;
  let name=parts[0];
  for(let i=1;i<parts.length;i+=2){
    const loc=base.stations.findIndex(s=>s[0]===parts[i]);
    if(loc>=0&&absolute>=loc)name=parts[i+1];
  }
  return name;
}
function stationCode(state,line){
  const i=stops[state.next],here=route.stations[i][0];
  const incoming=i>0?lineAt(i-1):'';
  const outgoing=i<route.stations.length-1?lineAt(i):'';
  // Approach on the incoming line, then follow the outgoing line at a junction.
  const forward=outgoing&&(!incoming||state.at||line===outgoing&&line!==incoming);
  return StationCodes.lookup(forward?outgoing:incoming,here,route.stations[forward?i+1:i-1][0]);
}
function displayClass(kind){
  const name=kind==='普通'?'':journey.name,num=kind==='普通'?'':journey.number;
  // Each drum has its own blank leaf, even when both name and number are absent.
  $q('.case').dataset.kind=kind;
  change('kind',kind);change('service',name);change('number',num?num+'号':'');
}
function displayLine(line){
  $('route').style.setProperty('--routeWidth',clamp(line.length*3.65+4,22,54)+'cqw');
  change('route',line);
}
function setUp(){
  displayLine(activeLine());
  displayClass(journey.kind);
  change('dest',journey.through||end(route.stations)[0]);updateTarget();
}
function updateTarget(){
  const external=typeof target==='object';
  const s=external?target.name:route.stations[target][0];
  $('targetSuffix').textContent=external?'直線':'まで';
  $('target').style.setProperty('--targetWidth',clamp(s.length*2.9+3,9.4,18.3)+'cqw');
  change('target',s);title($('pick'),s+(external?'（'+target.pref+'・直線）':'')+'までの距離・駅を変更');
}
function updateMode(){
  const gps=mode==='gps';
  $('player').hidden=gps;
  geo.classList.toggle('on',gps);geo.querySelector('span').textContent=gps?'GPS停止':'GPSを使う';
  title(geo,gps?'GPSを停止してデモに戻る':'GPSを使う');geo.setAttribute('aria-pressed',String(gps));
  $q('.mode').className='mode'+(gps?(badGPS?' warn':' live'):'');
  $('status').textContent=gps?(badGPS?'GPS受信待ち':lastFix?'GPS受信中':'測位中'):(finished?'デモ終了':paused?'デモ停止中':'デモ走行');
  const pause=$('pauseBtn');setIcon(pause,paused||finished?'play':'pause');title(pause,finished?'もう一度走行':paused?'再生':'一時停止');
  $('advance').disabled=finished;
}
function positionKnown(){
  return mode==='demo'||!!scheduledStop||!!lastFix&&!badGPS;
}
function currentStatus(){
  return scheduledStop?.state??nav.status(km,speed);
}
// Only a GPS fix can confirm arrival. Ignore platform drift and cached
// pre-departure positions until a fresh fix is received after departure.
function gpsStatus(fixTime){
  if(scheduledStop&&fixTime<scheduledStop.time)return scheduledStop.state;
  scheduledStop=null;
  const state=nav.status(km,speed);
  // Remember the countdown through GPS outages. If two fixes straddle
  // a stop, check the platform bounds even if the speed is still high.
  const previous=pendingStop;
  pendingStop=state.at?state.next+1:state.next;
  const crossed=!state.at&&previous!==null&&state.next===previous+1;
  const platform=crossed?nav.status(km,0):state;
  if(!platform.at)return state;
  if(platform.next===previous)zeroUntil=performance.now()+1000;
  if(platform.terminal)return state;
  const departure=journey.schedule?.times?.[platform.next]?.[1];
  if(!Number.isFinite(departure))return state;
  const {date}=RideMatch.clock(lastFix);
  if(journey.date&&journey.date!==date)return state;
  const time=Date.parse(date+'T00:00:00+09:00')+departure*60000;
  if(crossed&&lastFix>=time)return state;
  scheduledStop={state:platform,time,due:lastFix>=time};
  return platform;
}
function draw(a=currentStatus()){
  const unknown=!positionKnown();
  // Once announced, keep the same approach through braking.
  if(unknown||a.at||a.next!==approaching)approaching=null;
  if(!unknown&&a.soon)approaching=a.next;
  a.soon=approaching!==null;
  transfers.update(a,unknown,route,stops,lineAt,journey.through,connectionContext);
  const next=a.at?a.next+1:a.next;
  if(!unknown&&journey.kinds){
    const kind=journey.kinds[clamp(next-1,0,journey.kinds.length-1)];
    if(kind&&kind!==$('kind').dataset.value)displayClass(kind);
  }
  const line=activeLine();
  if(!unknown&&line!==$('route').dataset.value)displayLine(line);
  change('stationCode',unknown?'':stationCode(a,line));
  const phase=unknown?(badGPS?'位置不明':'測位中'):a.at?'ただいま':(a.soon?'まもなく':'次は')+(a.terminal&&!journey.through?' 終点':'');
  change('phase',phase);change('station',unknown?'―':route.stations[stops[a.next]][0],unknown?'':route.stations[stops[a.next]][3]||'');
  for(let n=0;n<3;n++){
    const i=stops[next+n],valid=!unknown&&i!==undefined;
    change('stop'+n,valid?route.stations[i][0]:'');
    if(n)$('stop'+n).previousElementSibling.classList.toggle('empty',!valid);
  }
  const current=a.at?nav.km[stops[a.next]]:km;
  if(!unknown&&typeof target!=='object'&&target<stops[a.next]&&nav.km[target]<current-.095){
    target=stops[Math.min(stops.length-1,next+2)];updateTarget();remember();
  }
  drawMeters(a,unknown);
}
// The animated readings never select a stop, route, target or connection.
function drawMeters(a,unknown,now=performance.now()){
  const reading=mode==='gps'&&!unknown&&!badGPS?motion.sample(now):{km,speed};
  const showZero=!unknown&&now<zeroUntil;
  movingMeters=reading.active||showZero?a:null;
  // At scheduled departure only the first meter advances. Keep the station
  // flap and the starting point of all three distances tied to GPS.
  meterKm=a.at?nav.km[stops[a.next]]:reading.km;
  const dist=(i,extra=0)=>unknown?null:(nav.km[i]??meterKm)-meterKm+extra;
  const next=a.at&&scheduledStop?.due?a.next+1:a.next;
  distanceMeter('nextkm',showZero?0:dist(stops[next]));
  const external=typeof target==='object';
  const custom=external&&!unknown?StationPicker.distance(nav.pointAt(meterKm),target):dist(target);
  distanceMeter('customkm',custom);distanceMeter('endkm',dist(end(stops),extraKm));
  digital('kmh',unknown||badGPS||!Number.isFinite(reading.speed)?'---.-':Math.abs(reading.speed).toFixed(1).padStart(5,' '));
}
function arrive(i){
  km=nav.km[stops[i]];speed=0;dwell=4.8;
  if(i===stops.length-1)finished=true;
  draw();updateMode();
}
function demo(dt,t){
  if(dwell>0){dwell-=dt;if(dwell>0)return}
  const upcoming=stops.findIndex(s=>nav.km[s]>km+.00001);
  if(upcoming<0){arrive(stops.length-1);return}
  const distance=nav.km[stops[upcoming]]-km;
  const fast=journey.kind==='新幹線',peak=fast?248:journey.kind==='特急'?118:route.name.includes('市電')?34:82;
  const cruise=peak*.97+Math.sin(t/6700)*peak*.018+Math.cos(t/3200)*peak*.007;
  const remain=distance*1000;
  speed=Math.min(speed+dt*(fast?10:7),cruise,Math.sqrt(2*(fast?1.3:1.1)*remain)*3.6);
  // Demonstration uses simulated speeds and compresses longer runs.
  const scale=fast?4:2.2;
  const step=dt*speed/3600*scale;
  if(distance<=step||distance<.0005)arrive(upcoming);
  else{km+=step;draw()}
}
function frame(t){
  // Use elapsed time even when a slow frame skips an instrument refresh.
  if(Math.floor(t*30/1000)!==Math.floor(lastFrame*30/1000)){
    const dt=Math.min(.4,(t-lastFrame)/1000);lastFrame=t;
    if(mode==='demo'&&!paused&&!finished&&!modal.open)demo(dt,t);
    if(mode==='gps'&&lastFix){
      const now=Date.now();
      if(!badGPS&&now-lastFix>gpsTimeout)gpsWaiting('測位が途切れました。受信が戻ると表示を再開します。');
      if(badGPS&&scheduledStop&&now-scheduledStop.time>gpsTimeout){
        scheduledStop=null;draw();
      }else if(scheduledStop&&!scheduledStop.due&&now>=scheduledStop.time){
        scheduledStop.due=true;
        drawMeters(scheduledStop.state,false,t);
      }else if(movingMeters)drawMeters(movingMeters,false,t);
    }
  }
  requestAnimationFrame(frame);
}
$('pauseBtn').onclick=()=>{if(finished){load(journey,false,target);return}paused=!paused;updateMode()};
$('advance').onclick=()=>{
  const a=nav.status(km,speed);let next=a.at?a.next+1:a.next;
  if(next>=stops.length)return;
  const d=nav.km[stops[next]]-km;
  if(approaching!==next&&d>.38){
    speed=Math.min(Math.max(70,speed),Math.sqrt(d*1000)*2.3);
    km=nav.km[stops[next]]-Math.min(nav.approachKm(next,speed)*.99,d*.8);dwell=0;draw();
  }else arrive(next);
};
function stopGPS(){
  if(watch!==null)navigator.geolocation.clearWatch(watch);
  motion.reset();movingMeters=null;scheduledStop=null;pendingStop=null;zeroUntil=0;
  watch=null;lastFix=0;badGPS=false;token++;
}
function gpsWaiting(message){
  motion.reset();
  badGPS=true;showMessage(message);draw();updateMode();
}
function startGPS(initialFix){
  if(!window.isSecureContext||!navigator.geolocation){showMessage('GPSを使うには、位置情報に対応したブラウザでHTTPSの公開ページを開いてください。');return}
  stopGPS();const request=token;
  mode='gps';nav.reset();approaching=null;
  const update=position=>{
    if(request!==token)return;
    const p=nav.locate(position);
    if(p.offRoute){
      gpsWaiting(p.accuracy>250?'測位精度が不足しています。窓際など電波の届きやすい場所でお試しください。':'選択区間から離れています。「列車設定」で現在の路線と乗車区間を確認してください。');
      return;
    }
    km=p.km;speed=p.speed;lastFix=Date.now();badGPS=false;
    const age=Number.isFinite(position.timestamp)?Math.max(0,lastFix-position.timestamp):0;
    const state=gpsStatus(lastFix-age);
    motion.update(p,nav.km[stops[state.next]],performance.now(),age);
    showMessage('');draw(state);updateMode();
    geo.title='GPSを停止（測位精度 約'+Math.round(p.accuracy)+'m）';
  };
  if(initialFix)update(initialFix);
  else{showMessage('端末の位置情報を取得しています。');draw();updateMode()}
  try{
    watch=navigator.geolocation.watchPosition(update,error=>{
      if(request!==token)return;
      if(error.code===1){load(journey,false,target);showMessage('位置情報が許可されていません。ブラウザのサイト設定で許可し、再度GPSを開始してください。現在はデモ走行です。');return}
      gpsWaiting('位置情報を受信できません。位置情報サービスや受信環境を確認してください。');
    },{enableHighAccuracy:true,timeout:15000,maximumAge:3000});
  }catch{stopGPS();mode='demo';draw();updateMode();showMessage('位置情報を取得できませんでした。現在はデモ走行です。')}
}
geo.onclick=()=>{
  if(mode==='gps'){load(journey,false,target);return}
  startGPS();
};
$('deckBtn').onclick=$('station').onclick=()=>StationPicker.inspect();
$('station').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();StationPicker.inspect()}};
$('pick').onclick=()=>StationPicker.pick({route,nav,km:meterKm,stops,target,point:nav.pointAt(meterKm),
  known:positionKnown(),
  choose:value=>{target=value;updateTarget();draw();remember();modal.close()}
});
const options=(list,val)=>list.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===val?' selected':'')+'>'+esc(v)+'</option>').join('');
function exampleTrip(p,station,dir){
  const base=findRoute(p.id);
  let indices=p.stops.map(n=>base.stations.findIndex(s=>s[0]===n));
  const from=base.stations.findIndex(s=>s[0]===station);
  const reverse=p.direction?p.direction<0:dir<0 || (!dir && end(indices)===from);
  if(reverse)indices.reverse();
  if(indices.includes(from)&&end(indices)!==from)indices=indices.slice(indices.indexOf(from));
  return {id:p.id,start:indices[0],finish:end(indices),indices,kind:p.kind,name:p.name,number:''};
}
window.editStationTrip=(id,station,dir,p,date)=>{
  if(p){editJourney({...exampleTrip(p,station,dir),date},true);return}
  const base=findRoute(id);
  const start=base.stations.findIndex(s=>s[0]===station);
  const finish=(dir<0&&start>0)||start===base.stations.length-1?0:base.stations.length-1;
  const [kind,name]=profiles[id]||['普通',''];
  editJourney({id,start:Math.max(0,start),finish,kind,name,number:'',date});
};
function editJourney(now=journey,exampleSelected=false){
  const groups=new Map();
  const available=now.custom?[now.custom,...Routes]:Routes;
  for(const r of available){
    if(!groups.has(r.company))groups.set(r.company,[]);
    groups.get(r.company).push([r.id,r.name]);
  }
  const groupOptions=[...groups].map(([k,v])=>'<optgroup label="'+esc(k)+'">'+options(v,now.id)+'</optgroup>').join('');
  present('列車設定',`
  <button id="fromSchedule" class="wide"><svg><use href="#timetable"/></svg>駅別時刻表から列車を選ぶ</button>
  <hr>
  <form id="edit">
  <label>路線・直通経路<select id="line">${groupOptions}</select></label>
  <div class="fields routefields">
    <label>乗車駅<select id="start"></select></label>
    <button id="switch" type="button" title="乗車駅と行先を入れ替え" aria-label="乗車駅と行先を入れ替え"><svg><use href="#swap"/></svg></button>
    <label><span id="finishLabel">行先</span><select id="finish"></select></label>
  </div>
  <label id="presetField" hidden>停車駅の例<select id="preset"></select></label>
  <div class="fields names">
    <label>種別<select id="type">${options(decks.kind.map(n=>[n,n]),now.kind)}</select></label>
    <label>列車名<input id="name" value="${esc(now.name)}" maxlength="30" placeholder="任意" list="names" autocomplete="off"></label>
    <datalist id="names">${options(decks.service.filter(Boolean).map(n=>[n,n]),'')}</datalist>
    <label>号数<input type="text" inputmode="numeric" id="no" pattern="[0-9０-９]{1,4}" value="${esc(now.number)}" maxlength="4" placeholder="任意"></label>
  </div>
  <details id="stoplist"><summary id="stopcount">停車駅を編集</summary><div class="inline"><button id="all" type="button">全駅に停車</button><button id="none" type="button">途中駅を通過</button></div><div id="checks" class="checks"></div></details>
  <div id="editOfficial"></div>
  <p id="infoText" class="notice"></p>
  <div class="formfoot"><button type="button" id="reset">初期デモ</button><button type="submit" class="primary" id="apply">この列車に設定</button></div>
  </form>`);
  let base=available.find(r=>r.id===now.id);
  const a=$('start'),b=$('finish'),kind=$('type'),name=$('name'),number=$('no');
  const setStations=(i,j)=>{
    const list=base.stations.map((s,k)=>[k,s[0]]);
    a.innerHTML=options(list,i);b.innerHTML=options(list,j);
  };
  const selected=()=>Array.from($('checks').querySelectorAll('input:checked'),n=>Number(n.value));
  function updateSummary(){
    window.renderOfficial($('editOfficial'),{line:base.id==='via-tokaido-sanyo'?'sanyo-shinkansen':base.id,station:base.stations[+a.value][0],
      direction:Math.sign(+b.value- +a.value),date:now.date},kind.value);
    $('apply').disabled=a.value===b.value;
    $('finishLabel').textContent=base===now.custom&&now.through&&+b.value===now.finish?'案内区間の末端':'行先';
    $('stopcount').textContent='停車駅を編集（'+selected().length+'駅）';
    $('infoText').textContent=a.value===b.value?'乗車駅と行先には別の駅を選択してください。':kind.value==='普通'?'チェックのある駅に停車します。位置を測定するには設定後にGPSを開始してください。':'手動設定では種別や号数だけで停車駅は決まりません。実際に停車する駅にチェックを入れてください。';
  }
  function setStops(initial){
    const start=Number(a.value),finish=Number(b.value),dir=start<=finish?1:-1;
    let items='';
    for(let i=start;;i+=dir){
      const locked=i===start||i===finish,station=base.stations[i][0];
      const stop=initial?initial.includes(i):station!=='バルーンさが'&&!(station==='昭和町通'&&dir===(base.id==='line-99913'?1:-1));
      items+='<label><input type="checkbox" value="'+i+'" '+(stop||locked?'checked ':'')+(locked?'disabled':'')+'>'+esc(station)+'</label>';
      if(i===finish)break;
    }
    $('checks').innerHTML=items;updateSummary();
  }
  function toggleName(){
    name.disabled=number.disabled=kind.value==='普通';
    if(name.disabled)name.value=number.value='';
    updateSummary();
  }
  const listPresets=()=>{
    const available=window.JRProfiles.flatMap((p,i)=>p.id===base.id?[[i,p.kind+' '+p.name+'　'+p.label]]:[]);
    if(base.company.includes('JR')&&!base.id.includes('shinkansen')&&base.id!=='hakata-minami'){
      available.unshift(['all-stops','普通　選択区間の各駅に停車']);
    }
    $('presetField').hidden=!available.length;
    $('preset').innerHTML=options([['','列車ごとの例を読み込む'],...available],'');
  };
  $('preset').onchange=e=>{
    if(e.target.value==='')return;
    if(e.target.value==='all-stops'){
      kind.value='普通';setStops();toggleName();$('stoplist').open=true;e.target.value='';return;
    }
    const p=window.JRProfiles[+e.target.value],from=base.stations[+a.value][0];
    const dir=p.stops.includes(from)&&from!==p.stops[0]&&from!==end(p.stops)?Math.sign(+b.value- +a.value):0;
    const plan=exampleTrip(p,from,dir);
    kind.value=plan.kind;name.value=plan.name;number.value='';
    setStations(plan.start,plan.finish);setStops(plan.indices);toggleName();$('stoplist').open=true;
    e.target.value='';
  };
  setStations(now.start,now.finish);setStops(now.indices);toggleName();listPresets();
  $('stoplist').open=exampleSelected;
  $('line').onchange=e=>{
    base=available.find(r=>r.id===e.target.value);
    const [k,n]=profiles[base.id]||['普通',''];
    kind.value=k;name.value=n;number.value='';
    const suggestion=({'hakata-oita':'大分','hakata-takeo':'武雄温泉'})[base.id];
    const last=base.stations.findIndex(s=>s[0]===suggestion);
    setStations(0,last<1?base.stations.length-1:last);setStops();toggleName();listPresets();
  };
  a.onchange=b.onchange=()=>setStops();
  $('switch').onclick=()=>{const old=selected();[a.value,b.value]=[b.value,a.value];
    const showa=base.stations.findIndex(s=>s[0]==='昭和町通');
    if(showa>=0){const toward=(+b.value>+a.value)===(base.id==='line-99914');setStops(toward?[...old,showa]:old.filter(v=>v!==showa))}
    else setStops(old)};
  $('checks').onchange=updateSummary;
  $('all').onclick=()=>setStops(base.stations.map((x,i)=>i));$('none').onclick=()=>setStops([]);
  kind.onchange=()=>{if(kind.value!=='普通')$('stoplist').open=true;toggleName()};
  $('fromSchedule').onclick=()=>window.openTimetable(base===now.custom?now.tripRouteId:base.id,base.stations[+a.value][0]);
  $('reset').onclick=()=>{load(example,true);modal.close()};
  $('edit').onsubmit=e=>{
    e.preventDefault();
    const gps=mode==='gps';
    const j={id:base.id,start:+a.value,finish:+b.value,indices:selected(),kind:kind.value,name:name.value.trim(),number:number.value.normalize('NFKC').trim()};
    if(now.custom===base){
      j.custom=base;j.tripRouteId=now.tripRouteId;
      if(now.through&&j.finish===now.finish)j.through=now.through;
    }
    load(j);modal.close();if(gps)startGPS();
  };
}
$('settings').onclick=()=>editJourney();
function connectionContext(index){
  const i=stops[index];
  return {point:route.stations[i],previous:route.stations[stops[index-1]],before:route.stations[i-1],
    incoming:lineAt(i-1),outgoing:i<route.stations.length-1?lineAt(i):journey.through?'筑肥線':'',
    journey,index,terminal:index===stops.length-1&&!journey.through,gps:mode==='gps',
    remaining:Math.max(0,nav.km[i]-km),speed:lastFix&&!badGPS?speed:null};
}
$('onward').onclick=()=>{
  const state=currentStatus();
  const first=positionKnown()?Math.max(1,state.next):1;
  Onward.open(stops.slice(first).map((_,i)=>connectionContext(first+i)),transfers.refresh);
};
$('schedule').onclick=()=>window.openTimetable(journey.tripRouteId||route.id,route.stations[0][0],journey.selectedDirection,journey.date);
const normalize=s=>s.normalize('NFKC').replace(/[ 　・()]/g,'');
const near=(s,p)=>Math.hypot(s[1]-p[1],s[2]-p[2])<.006;
function asRoute(trip,stopIndex){
  const raw=trip.stops.slice(stopIndex);
  const known=findRoute(trip.routeId);
  const connections=known?[known,...Routes.filter(r=>r.company===known.company&&r!==known)]:[];
  const points=raw.map(s=>{
    for(const r of connections){
      const match=r.stations.find(p=>normalize(p[0])===normalize(s[0])&&near(s,p));
      if(match)return match;
    }
    return [s[0],s[1],s[2],Board.stations.get(s[0])||''];
  });
  const paths=[];
  for(let i=1;i<points.length;i++){
    const from=points[i-1],to=points[i];
    let pts=[];
    for(const r of connections){
      const a=r.stations.indexOf(from),b=r.stations.indexOf(to);
      if(a>=0&&b>=0&&a!==b){
        const part=orient(r,a,b);
        part.segments.forEach((seg,j)=>{pts.push(...seg);if(j<part.stations.length-2)pts.push(part.stations[j+1].slice(1,3))});
        break;
      }
      const x=r.stations.findIndex(s=>s[0]===from[0]&&near(from,s)),y=r.stations.findIndex(s=>s[0]===to[0]&&near(to,s));
      if(x>=0&&y>=0&&Math.abs(x-y)===1){pts=orient(r,x,y).segments[0]||[];break}
    }
    paths.push(pts);
  }
  const id='selected-'+trip.id;
  return {id,name:known?.name||trip.line,company:trip.company,stations:points,segments:paths};
}
function railPath(trip){
  if(trip.company.includes('JR')&&findRoute(trip.routeId))return window.JRRail.calling(trip);
}
function pathForSearch(trip){
  const path=railPath(trip);
  if(path)return path;
  const r=asRoute(trip,0);
  return {r,indices:r.stations.map((s,i)=>i)};
}
window.chooseTrip=(trip,stopIndex,ride)=>{
  const gps=mode==='gps'||!!ride;
  const path=railPath(trip);
  const schedule={id:trip.id,routeId:trip.routeId,estimated:!!trip.estimated,times:trip.stops.slice(stopIndex).map(s=>[s[3],s[4]])};
  if(path){
    const indices=path.indices.slice(stopIndex);
    const j={id:path.r.id,kind:trip.kind,name:trip.name,number:String(trip.number||''),
      start:indices[0],finish:end(indices),indices,tripRouteId:trip.selectedLine||trip.routeId};
    if(trip.archive&&trip.classes&&trip.kind===trip.classes[stopIndex]){
      let current=trip.kind;
      j.kinds=trip.classes.slice(stopIndex,-1).map(k=>current=k||current);
    }
    j.selectedDirection=trip.selectedDirection;j.date=trip.date;j.schedule=schedule;
    if(!findRoute(j.id))j.custom=path.r;
    load(j);modal.close();if(gps)startGPS(ride?.fix);return;
  }
  const custom=asRoute(trip,stopIndex);
  const j={id:custom.id,custom,start:0,finish:custom.stations.length-1,indices:custom.stations.map((s,i)=>i),kind:decks.kind.includes(trip.kind)?trip.kind:'普通',name:trip.name||'',number:trip.number||'',tripRouteId:trip.routeId};
  j.selectedDirection=trip.selectedDirection;j.date=trip.date;j.schedule=schedule;
  for(const [s,,,y] of custom.stations)Board.addStation(s,y);
  if(trip.company==='福岡市地下鉄'&&end(custom.stations)[0]==='姪浜'&&
     findRoute('chikuhi').stations.some((s,i)=>i>0&&s[0]===trip.destination)){
    j.through=trip.destination;
  }
  load(j);modal.close();if(gps)startGPS(ride?.fix);
};
$('about').onclick=()=>{
  present('使い方・収録データ',`
  <h3>乗車中の列車を探す</h3>
  <p>「列車候補」を押して位置情報を許可してください。現在地と時刻、取得できた場合は進行方向や速度から、乗車中と考えられる列車を表示します。行先と前後の停車駅を確認して選ぶと、現在地からGPS案内が始まります。</p>
  <p>位置情報の許可が続いている間は、起動時に候補があれば自動で表示します。「列車候補」の「起動時に自動で探す」で切り替えられます。遅れや並走区間、地下などでは候補が違うことがあります。電波が戻ってから「再検索」を押してください。</p>
  <h3>手動で設定する</h3>
  <p>「列車設定」で路線・乗車駅・行先を選び、実際の停車駅にチェックを入れます。「駅別時刻表」では駅と路線、方面、乗車日を選び、発車分を押すと停車駅と時刻を確認できます。「この列車を選択」で案内に反映します。設定後に「GPSを使う」を押し、位置情報を許可してください。</p>
  <p>位置と速度は端末内で計算します。GPSの座標や移動履歴を保存、送信する機能はありません。乗車設定と追加した時刻表はこのブラウザに保存されます。</p>
  <h3>フリップと計器</h3>
  <p>路線名の右に、中央の駅名に対応する駅番号を表示します。上段は路線記号、下段は駅番号です。1～2桁は2桁用の札で表示し、昭和町通の「13A」では3桁用の札にめくります。番号のない駅や現在地が不明のときは無地になります。</p>
  <p>次の駅・選んだ駅・終点までの距離は、それぞれ1 km未満になると1 m単位で表示します。距離はGPSや線路形状に基づく目安です。</p>
  <p>「次の駅まで」は到着して0 mになるまで、その駅までの残り距離を表示します。発車予定時刻までは0 mを保ち、到着が遅れた場合も約1秒間は0 mを表示してから次の停車駅に切り替えます。時刻がない場合はGPSで発車を判定します。</p>
  <p>GPSの測位の合間は、速度計と3つの距離計に推定値を表示します。位置の推定は測位から最長1.25秒までです。駅名や乗換案内は受信した位置をもとに切り替えます。</p>
  <p>「まもなく」は現在の速度で約50秒走る距離を目安に表示します。短い駅間では中間地点を過ぎてから切り替わります。</p>
  <p>乗換駅で「まもなく」になると、時計と速度の上に白い液晶が出ます。上段は乗換路線、下段は乗継候補の発車時刻・列車・行先・待ち時間です。複数のページがあるときは4秒ごとに切り替わります。液晶を押すと手動でページを送れます。「非表示」でその駅の案内を閉じられます。</p>
  <p>赤い「0分」は同じ分の発車です。終点で同じ路線を先へ進む列車は短い乗継も自動表示します。画面下の「乗継」で「乗継時間」を「0分以上」にすると、他路線の同時刻発も候補に含めます。遅れやホーム間の移動時間は反映されません。接続は駅でご確認ください。</p>
  <p>「乗継」では先の停車駅や路線を選べます。時刻を押すと検索の基準時刻を変更できます。列車を押して停車駅を確認し、「この列車を選択」で次の案内を開始できます。</p>
  <p>停車中は現在の駅を、走行中は次の停車駅を表示します。下段にはこれから停まる駅を最大3駅表示します。中央の距離計の駅名を押すと、乗車区間の前方にある駅を指定できます。「全国の駅」から選ぶと直線距離を表示します。</p>
  <p>すべての駅名欄に同じ駅名札を収録しています。車内表示は前方向に進み、長い切り替えは早送りします。「駅名フリップ」では全札を1枚ずつ確認できます。端末の「視差効果を減らす」などが有効な場合は即時に切り替えます。時計は端末時刻を日本時間で表示します。</p>
  <h3>デモ走行</h3>
  <p>初期画面は九州新幹線の走行例です。再生・一時停止ボタンと「次の駅へ」で接近や停車を試せます。距離の進み方を早めた模擬走行で、実際の運行時刻と連動しません。GPSを停止するとデモに戻ります。</p>
  <h3>精度と収録範囲</h3>
  <p>距離は線路形状に沿った概算です。線路情報がない区間と汎用GTFSは駅間を直線で結びます。GPSの誤差、トンネル、並走区間、折り返し等により位置や速度に誤差が出ます。運休や遅延には対応していません。降車の際は車内の放送と表示をご確認ください。</p>
  <p>九州を中心に${Routes.length}経路を収録。時刻表にはJRの普通・快速・新幹線・在来線特急・観光列車・博多南線の一部と、福岡市地下鉄・熊本市電・熊本電鉄を収録。JRの時刻は公表時点の参考情報です。</p>
  <h3>小倉・博多の新幹線</h3>
  <p>小倉・博多から「のぞみ」などを探すときは、「駅別時刻表」で山陽新幹線を選び、方面と列車名を押します。「のぞみ」「ひかり」「こだま」は2026年11月20日〜2027年2月28日に九州に停車する列車が対象です。</p>
  <h3>JR九州の公式時刻表</h3>
  <p>「駅別時刻表」「停車駅と時刻」「列車設定」の「JR九州 公式時刻表」で公式サイトを開けます。日付・方面を確認し、発車時刻を押すと列車の詳細が表示されます。「戻る」で入力中の画面に戻ります。表示できないときは「別窓 ↗」をお試しください。公式サイトの閲覧には通信が必要です。</p>
  <h3>JRの普通・快速</h3>
  <p>初回は通信できる場所で開いてください。「駅別時刻表」→「JRダイヤ」で対象期間と保存状況を確認できます。各駅での種別と、停車駅から推定した種別を使っています。別のダイヤを使う場合は「別のダイヤを追加・管理」から全国鉄道のZIPを指定できます。</p>
  <p>国土交通省「国土数値情報（鉄道データ）2024年度」と Seo-4d696b75「station_database v20261130」を加工（CC BY 4.0）。本アプリは鉄道各社の公式サービスではありません。</p>
  <p><a href="sources.html">データの出典と利用条件</a></p>`);
};
function boot(){
  try{
    const {journey:j,target:t}=JSON.parse(localStorage.getItem('kyushu-guide:journey:v1'));
    if(j){load(j,JSON.stringify(j)===JSON.stringify(example),t);return}
  }catch{}
  load(example,true);
}
boot();requestAnimationFrame(frame);
window.initRideSearch(pathForSearch);
if(location.protocol.startsWith('http')&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
