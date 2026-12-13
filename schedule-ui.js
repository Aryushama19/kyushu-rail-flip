(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const minutes=text=>text ? Number(text.split(':')[0])*60 + Number(text.split(':')[1]) : null;
  const hm=n=>Number.isFinite(n) ? pad(Math.floor(n/60))+':'+pad(n%60) : '―';
  const iso=t=>new Date(t).toISOString().slice(0,10);
  const dayName=date=>date+'（'+'日月火水木金土'[new Date(date+'T00:00:00Z').getUTCDay()]+'）';
  const now=()=>window.RideMatch.clock(Date.now());
  const source='<a href="./sources.html">収録範囲・出典</a>';
  const feeds=new Map();
  let revision=0;
  const wide=matchMedia('(min-width:800px)');
  byId('modal').addEventListener('close',()=>{if(!byId('modal').open)wide.onchange=null});
  let opening, loaded, storageWarning='', importing=false, localBusy=false;
  let filter={line:'line-99905',station:'博多',direction:'',...now()};

  function db() {
    if (!opening) opening=new Promise((resolve,reject)=>{
      const request=indexedDB.open('kyushu-rail-flip-schedules',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('feeds',{keyPath:'id'});
      request.onblocked=request.onerror=()=>reject(new Error('保存領域を開けません。'));
      request.onsuccess=()=>{
        const connection=request.result;
        connection.onversionchange=()=>{ connection.close(); opening=null };
        resolve(connection);
      };
    }).catch(e=>{ opening=null; throw e });
    return opening;
  }
  async function store(method,value) {
    const conn=await db();
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction('feeds',method==='getAll'?'readonly':'readwrite');
      const request=tx.objectStore('feeds')[method](value);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||request.error);
    });
  }
  function register(record,data=window.RailGTFS.unpack(record.data)) {
    const groups=new Map();
    for (const trip of data.trips) {
      const key=JSON.stringify([trip.company,trip.name]);
      if (!groups.has(key)) groups.set(key,{
        id:'gtfs-'+record.id+'-'+groups.size,
        label:[trip.company,trip.name].filter(Boolean).join('　')+' 〈'+record.filename+'〉',trips:[]
      });
      groups.get(key).trips.push(trip);
    }
    revision++;
    feeds.set(record.id,{id:record.id,filename:record.filename,groups:[...groups.values()],data});
  }
  function load() {
    if (!loaded) loaded=store('getAll').then(rows=>{
      for(const row of rows){
        if(row.id==='jr-local')window.JRLocal.set(row.data);
        else register(row);
      }
    }).catch(()=>{ storageWarning='保存済みの時刻表を読み込めません。ブラウザでサイトデータの保存を許可してください。' });
    return loaded;
  }
  function toTrip(trip,routeId) {
    const stops=trip.stations.map(([name,lat,lon,a,d])=>[name,lat,lon,minutes(a),minutes(d)]);
    return {id:routeId+'-'+trip.id,company:trip.company,line:trip.name,routeId,
      kind:trip.type,name:trip.nameplate,number:trip.number,destination:stops.at(-1)[0],
      stops,headsign:trip.headsign,note:trip.note,estimated:trip.estimated};
  }
  function catalogue(date=filter.date) {
    const groups=new Map();
    function register(r,imported=false){
      const names=r.stations.map(s=>s[0]);
      const label=r.name.startsWith(r.company)?r.name:r.company+' '+r.name;
      groups.set(r.id,{id:r.id,route:r,label,imported,jr:!imported&&r.company.includes('JR'),
        names:new Set(names),entries:new Map()});
    }
    for(const r of window.Routes)register(r);
    function put(id,name,entry){
      const group=groups.get(id);
      if(!group)return;
      group.names.add(name);
      if(!group.entries.has(name))group.entries.set(name,[]);
      group.entries.get(name).push(entry);
    }
    window.JRRail.index(date,put);
    window.JRLocal.index(date,put);
    function indexTrip(trip){
      const r=groups.get(trip.routeId).route;
      const times=trip.stops;
      for(let index=0;index<times.length-1;index++){
        const [station,,,a,time]=times[index];
        if(!Number.isFinite(time))continue;
        const next=times[index+1][0];
        const entry={trip,index,time};
        const directionOn=route=>{
          const i=route.stations.findIndex(s=>s[0]===station),j=route.stations.findIndex(s=>s[0]===next);
          return i<0||j<0?0:Math.sign(j-i);
        };
        let direction=directionOn(r);
        if(trip.routeId==='line-99906'){
          // 箱崎線直通の中洲川端以西は空港線にも掲載する。
          const airport=directionOn(groups.get('line-99905').route);
          if(airport){
            put('line-99905',station,{...entry,direction:airport});
            direction=-airport;
          }
        }
        // The local file can include the full Chikuhi journey; keep its
        // through stops instead of a duplicate ending at Meinohama.
        if(r.id==='line-99905'&&groups.get(r.id).entries.get(station)?.some(e=>
          e.time===time&&e.direction===direction&&e.trip.views))continue;
        put(r.id,station,{...entry,direction});
      }
    }
    for(const t of window.KyushuTimetable.trips(date))indexTrip(t);
    for (const feed of feeds.values()) {
      for (const group of feed.groups) {
        register({id:group.id,name:group.label,company:'',stations:[]},true);
        for(const t of group.trips)if(window.RailGTFS.active(feed.data,t,date))indexTrip(toTrip(t,group.id));
        if(!groups.get(group.id).names.size){
          for(const t of group.trips)for(const s of t.stations.slice(0,-1))groups.get(group.id).names.add(s[0]);
        }
      }
    }
    return [...groups.values()];
  }

  // Candidate searches always use today's service day, independent of the date
  // previously browsed in the station timetable.
  window.RideSchedule={
    ready:retry=>Promise.all([load(),retry&&navigator.onLine?JRArchive.retry():JRArchive.load()]),
    catalogue,
    get revision(){return revision+'-'+JRArchive.ready},
    showConnection(entry,line,date,back){
      const physical=window.Routes.find(r=>r.id===line);
      const trip=physical?{...entry.trip,line:physical.name}:entry.trip;
      detail({...entry,trip},back,{line,date,station:trip.stops[entry.index][0],direction:entry.direction});
    }
  };

  // Native options keep user-supplied route and stop names as literal text.
  function options(select,items,value) {
    select.replaceChildren(...items.map(([id,text])=>new Option(text,id)));
    if (items.some(([id])=>id===value)) select.value=value;
    select.disabled=!items.length;
    return select.value;
  }
  const service=t=>[t.kind,t.name,t.number? t.number+'号':''].filter(Boolean).join(' ');
  const summary=t=>[t.company,t.line,service(t)].filter(Boolean).join('　');

  // The official site handles its own timetable, day picker and train details.
  // Leave the current selection in place behind a separate dialog.
  function showOfficial(links) {
    const panel=document.createElement('dialog');
    panel.id='jrOfficial';
    panel.setAttribute('aria-labelledby','officialTitle');
    panel.innerHTML='<div class="officialBar"><button autofocus>‹ 戻る</button>'+
      '<h2 id="officialTitle">JR九州 公式時刻表</h2>'+
      '<a target="_blank" rel="noreferrer" aria-label="公式時刻表を別のタブで開く">別窓 ↗</a></div>'+
      '<div class="officialNav"><span role="status"></span><button>方面一覧</button><button>発車一覧</button></div>'+
      '<div class="officialOffline" hidden>公式時刻表にはインターネット接続が必要です。'+
      '<button>再読み込み</button></div>'+
      '<iframe title="JR九州の公式駅別時刻表" referrerpolicy="no-referrer" '+
      'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"></iframe>';
    const frame=panel.querySelector('iframe'),offline=panel.querySelector('.officialOffline');
    const nav=panel.querySelector('.officialNav'),[menu,departures]=nav.querySelectorAll('button');
    const status=nav.querySelector('span');
    const external=panel.querySelector('a');
    function visit(url){
      const list=url===links.list;
      external.href=url;
      departures.hidden=links.href===links.list;
      const date=links.date?dayName(links.date).slice(5).replace('-','/')+' 指定':'日付を確認';
      const label=links.station+'駅　'+(list?'方面・日付を選択':date);
      offline.hidden=navigator.onLine;
      frame.hidden=!offline.hidden;
      status.textContent=offline.hidden?'読み込み中…':label;
      frame.onload=()=>{status.textContent=label};
      if(offline.hidden)frame.src=url;
      offline.querySelector('button').onclick=()=>visit(url);
    }
    menu.onclick=()=>visit(links.list);
    departures.onclick=()=>visit(links.href);
    panel.querySelector('.officialBar button').onclick=()=>panel.close();
    panel.onclose=()=>panel.remove();
    document.body.append(panel);
    panel.showModal();
    visit(links.href);
  }

  function addOfficial(parent,links){
    const group=document.createElement('div');
    group.className='officialAccess';
    group.innerHTML='<button type="button">JR九州 公式時刻表</button>'+
      '<a target="_blank" rel="noreferrer" aria-label="JR九州の公式時刻表を別のタブで開く">↗</a>';
    group.querySelector('a').href=links.href;
    group.querySelector('button').onclick=()=>showOfficial(links);
    parent.append(group);
  }
  window.renderOfficial=(el,query,kind)=>{
    const links=window.jrOfficialLinks(query,kind);
    el.replaceChildren();
    if(links)addOfficial(el,links);
  };
  function detail(entry,back,selection=filter) {
    const {trip:t,index}=entry;
    const end=t.stops.at(-1)[0], from=t.stops[index];
    // A train shown on a shared section can continue on a different branch,
    // e.g. a Miyazaki Airport train listed under the Nippo Main Line.
    const query=t.direction&&t.views&&window.jrStationLink(selection.line,selection.station)?
      {...selection,line:t.routeId,direction:t.direction}:selection;
    const links=window.jrOfficialLinks(query,t.kind)||window.jrOfficialLinks(selection,t.kind);
    const notice=[];
    if (t.destination!==end) notice.push('停車駅と時刻の案内は'+end+'までです。終点までの距離は'+t.destination+'までを含みます。');
    if (t.estimated) notice.push('運行間隔をもとにした目安の時刻です。');
    if (t.note) notice.push(t.note);
    if(t.archive)notice.push('JRの参考時刻です。'+(t.stationClass?'乗車駅の種別を表示します。':'種別は停車駅などからの推定です。'));
    else if(t.importedLocal)notice.push('端末に保存した時刻です。種別は停車駅から推定しています。');
    else if(t.company.includes('JR'))notice.push('JRの参考時刻です。未収録の時刻は「―」で表示します。乗車前に公式案内をご確認ください。');
    const lines=t.stops.map(([name,,,a,d],i)=>
      '<tr'+(i===index?' class="match"':'')+'><td style="overflow-wrap:anywhere">'+esc(name)+(i===index?'　乗車':'')+
      '</td><td>'+(i===0?'―':esc(hm(a)))+'</td><td>'+(i===t.stops.length-1?'―':esc(hm(d)))+'</td></tr>').join('');
    window.present('停車駅と時刻',
      '<p style="margin:0">'+esc(dayName(selection.date))+'　'+esc(summary(t))+'</p>'+
      '<h3 style="margin-top:.4em;overflow-wrap:anywhere">'+esc(hm(from[4]))+' '+esc(from[0])+' 発　'+esc(t.destination)+' 行</h3>'+
      (links?'<div id="tripOfficial"></div>':'')+
      notice.map(text=>'<p class="notice">'+esc(text)+'</p>').join('')+
      (t.importedLocal||t.archive?'<label>列車種別<select id="tripKind">'+['普通','快速','区快'].map(k=>'<option'+(t.kind===k?' selected':'')+'>'+k+'</option>').join('')+'</select></label>':'')+
      '<table><thead><tr><th scope="col">停車駅</th><th scope="col">着</th><th scope="col">発</th></tr></thead><tbody>'+lines+'</tbody></table>'+
      '<div class="formfoot"><button id="ttBack">一覧へ</button><button class="primary" id="ttChoose" style="flex:2">この列車を選択</button></div>');
    if(links)addOfficial(byId('tripOfficial'),links);
    byId('ttBack').onclick=back;
    byId('ttChoose').onclick=()=>window.chooseTrip({...t,kind:byId('tripKind')?.value||t.kind,date:selection.date,selectedLine:selection.line,selectedDirection:selection.direction},index);
  }

  const dayTypes=['平日','土曜','日祝'];
  const onTokaido=(id,name)=>id==='sanyo-shinkansen'&&window.JRTokaido?.stations.slice(0,-1).some(s=>s[0]===name);
  const directionId=e=>String(e.direction||('to-'+e.trip.destination));
  function directionLabel(entries){
    const first=entries[0],id=filter.line,dir=first.direction,name=filter.station;
    if(id==='sanyo-shinkansen'||id==='sanyo-kyushu'){
      if(dir<0&&(name==='小倉'||name==='博多')){
        const tokyo=entries.some(e=>e.trip.destination==='東京');
        return (name==='博多'?'小倉・':'')+'新大阪'+(tokyo?'・東京':'')+'方面';
      }
      if(dir>0&&name==='小倉')return '博多・鹿児島中央方面';
    }
    if(id==='kyushu-shinkansen'){
      const order=window.Routes.find(r=>r.id===id).stations.map(s=>s[0]);
      const at=order.indexOf(name),k=order.indexOf('熊本');
      if(dir>0)return (at<k?'熊本・':'')+'鹿児島中央方面';
      return (at>k?'熊本・':'')+'博多'+(at<=k&&entries.some(e=>e.trip.destination==='新大阪')?'・新大阪':'')+'方面';
    }
    if(id==='kagoshima'&&name==='博多')return dir===1?'二日市・鳥栖方面':'小倉・門司港方面';
    const freq=new Map();
    for(const e of entries)freq.set(e.trip.destination,(freq.get(e.trip.destination)||0)+1);
    return [...freq.keys()].sort((a,b)=>freq.get(b)-freq.get(a)).slice(0,2).join('・')+'方面';
  }
  // Station signs use the readings from the route, never a guessed reading.
  const kana=text=>text.normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).trim();
  const color=t=>({'特急':'red','新幹線':'gold','快速':'blue','区快':'green'}[t.kind]||'local');
  const shortType=t=>t.kind==='新幹線'&&t.name?t.name:t.kind;
  function search(scroll=0,selectedKind='') {
    window.present('駅別時刻表',
      '<section id="stationSheet">'+
      '<div class="tt-top"><button id="findStation"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg>駅名から探す</button>'+
      '<button id="jrLocal">JRダイヤ</button></div>'+
      '<div id="ttFind" hidden><input id="ttQuery" type="search" aria-label="駅名検索" placeholder="駅名・ひらがな・カタカナ" autocomplete="off"><div id="ttHits"></div></div>'+
      '<div class="tt-fields"><label>乗車駅<select id="stationSelect"></select></label><label>路線・直通経路<select id="lineSelect"></select></label></div>'+
      '<div class="tt-days"><div id="ttDays" role="group" aria-label="曜日の切り替え"></div><input id="daySelect" type="date" min="1900-01-01" max="2099-12-31" aria-label="運行日（日本時間）" required></div>'+
      '<div class="tt-sign"><div><strong id="ttStation"></strong><span id="ttReading"></span></div><div id="ttLine"></div></div>'+
      '<div id="directionSelect" role="group" aria-label="方面"></div>'+
      '<div id="ttContext"></div><div id="ttManual"></div><div id="classTabs" role="group" aria-label="列車種別"></div>'+
      '<div id="ttPaper"><div class="tt-index"><span id="ttSummary" role="status"></span><button id="ttFirst">始発</button><button id="ttNow">現在時刻</button></div>'+
      '<div id="ttLegend"></div><div id="ttResults"></div></div>'+
      '<div class="tt-footer">'+source+'<button id="manageFeeds">GTFSを追加・管理</button><button id="ttTop">上に戻る ↑</button></div></section>');
    const date=byId('daySelect'),line=byId('lineSelect'),station=byId('stationSelect');
    const directions=byId('directionSelect'),results=byId('ttResults'),count=byId('ttSummary');
    const manual=byId('ttManual'),finder=byId('ttFind'),query=byId('ttQuery');
    let groups,group,entries,trains,anchor=filter.date;
    let kind=selectedKind;
    const reading=(n,g=group)=>g?.route.stations.find(s=>s[0]===n)?.[3]||window.Board.stations.get(n)||'';
    const selectStation=(g,n)=>{
      filter.station=n;filter.line=g.id;filter.direction='';
      finder.hidden=true;
      setRoute();
    };
    function find(){
      const term=kana(query.value).replace(/駅$/,'');
      const hits=byId('ttHits');
      hits.replaceChildren();
      const names=new Map();
      for(const g of groups)for(const name of g.names) {
        if(term&&!kana(name).includes(term)&&!kana(reading(name,g)).includes(term))continue;
        if(!names.has(name))names.set(name,[]);
        names.get(name).push(g);
      }
      const rank=n=>n===term||reading(n)===term?0:n.startsWith(term)||reading(n).startsWith(term)?1:2;
      const order=term?[...names.keys()].sort((a,b)=>rank(a)-rank(b)).slice(0,32):
        ['博多','小倉','熊本','鹿児島中央','大分','長崎','佐賀','宮崎','武雄温泉','久留米'];
      for(const n of order){
        const lines=names.get(n);
        const timed=lines.filter(g=>g.entries.has(n));
        const b=document.createElement('button');
        b.innerHTML='<b>'+esc(n)+'</b><small>'+esc((timed.length?timed:lines).slice(0,2).map(g=>g.route.name).join(' / '))+'</small>';
        b.onclick=()=>selectStation(timed.includes(group)?group:timed[0]||lines[0],n);
        hits.append(b);
      }
      if(!hits.children.length)hits.textContent='該当する駅がありません。';
    }
    function linkAndManual(){
      const name=filter.station,id=group.id,dir=Number(filter.direction)||0;
      const links=window.jrOfficialLinks(filter,kind);
      const east=onTokaido(id,name);
      const otherSite=east?'<a href="https://railway.jr-central.co.jp/jikoku/" target="_blank" rel="noreferrer">JR東海 ↗</a>':
        !links&&group.jr&&['sanyo','sanyo-shinkansen','sanyo-kyushu'].includes(id)?
          '<a href="https://www.jr-odekake.net/" target="_blank" rel="noreferrer">JR西日本 ↗</a>':'';
      const imported=trains.some(e=>e.trip.importedLocal);
      const estimated=trains.some(e=>e.trip.archive&&!e.trip.stationClass);
      const special=['hakata-minami','fukuhoku'].includes(id)&&filter.date>='2026-12-30'&&filter.date<='2027-01-03';
      const msg=trains.length?(special?'年末年始の土休日ダイヤ':imported?'普通・快速の種別は推定です':estimated?'一部の種別は推定です':group.jr?'参考時刻':''):
        'この駅・日付の発車時刻は未収録です。';
      const context=byId('ttContext');
      context.innerHTML='<span>'+esc(msg)+'</span>'+otherSite;
      if(links)addOfficial(context,links);
      context.hidden=!msg&&!links&&!otherSite;
      manual.replaceChildren();
      if(group.imported||(!group.jr&&trains.length))return;
      if(!group.route.stations.some(s=>s[0]===name))return;
      const presets=window.JRProfiles.filter(p=>p.id===id&&p.stops.includes(name)&&(!dir||!p.direction||p.direction===dir)&&
        (dir===0||(dir===1?p.stops.at(-1)!==name:p.stops[0]!==name)));
      const details=document.createElement('details');
      details.open=!trains.length;
      details.innerHTML='<summary>未収録の列車を手動で設定</summary>'+
        (presets.length?'<p>停車駅の例です。実際の列車に合わせて変更してください。</p>':'')+
        '<div class="tt-presets"></div>';
      const box=details.querySelector('.tt-presets');
      for(const p of [...presets,null]){
        const b=document.createElement('button');
        b.textContent=p?[p.kind,p.name,p.label].filter(Boolean).join(' '):name+'から停車駅を指定';
        b.onclick=()=>window.editStationTrip(id,name,dir,p,filter.date);
        box.append(b);
      }
      manual.append(details);
    }
    function draw(){
      const all=entries.filter(e=>directionId(e)===filter.direction);
      const byName=group.jr&&all.length>0&&all.every(e=>e.trip.kind==='新幹線'&&e.trip.name);
      const category=e=>byName?e.trip.name:e.trip.kind;
      const choices=(byName?['のぞみ','ひかり','こだま','みずほ','さくら','つばめ','かもめ']:
        ['普通','快速','区快','特急','新幹線']).filter(k=>all.some(e=>category(e)===k));
      if(!choices.includes(kind))kind='';
      const tabs=byId('classTabs');
      tabs.classList.toggle('nameTabs',byName);
      tabs.setAttribute('aria-label',byName?'列車名':'列車種別');
      tabs.replaceChildren();tabs.hidden=choices.length<2;
      if(!tabs.hidden)for(const k of ['',...choices]){
        const b=document.createElement('button');
        b.dataset.kind=k;
        b.textContent=k||'すべて';b.setAttribute('aria-pressed',String(k===kind));
        b.onclick=()=>{kind=k;draw()};
        tabs.append(b);
      }
      trains=kind?all.filter(e=>category(e)===kind):all;
      for(const b of directions.children)b.setAttribute('aria-pressed',String(b.value===filter.direction));
      linkAndManual();
      byId('ttPaper').hidden=!trains.length;
      const current=now();
      const m=minutes(current.time)+(current.afterMidnight?1440:0);
      const next=filter.date===current.date?trains.find(e=>e.time>=m):null;
      count.textContent=dayName(filter.date)+'　'+trains.length+'本';
      results.replaceChildren();
      if(!trains.length)return;
      const types=new Map(trains.map(e=>[shortType(e.trip),color(e.trip)]));
      byId('ttLegend').innerHTML=(byName&&!tabs.hidden?'':[...types].map(([name,c])=>'<span class="ink-'+esc(c)+'">'+esc(name)+'</span>').join(''))+
        '<small>発車分を押すと停車駅を表示</small>';
      const table=document.createElement('table');
      table.className='departureGrid'+(trains.some(e=>e.trip.name)||types.size>1?' annotated':'');
      table.setAttribute('aria-label',filter.station+'駅 '+group.route.name+' '+directionLabel(trains));
      table.innerHTML='<colgroup><col><col></colgroup><thead><tr><th scope="col">時</th><th scope="col">発車分　<small>上段は行先</small></th></tr></thead>';
      let tbody=table.createTBody();
      results.append(table);
      const first=Math.floor(trains[0].time/60),last=Math.floor(trains.at(-1).time/60);
      const split=wide.matches&&last-first>=10&&trains.length/(last-first+1)<=5;
      results.classList.toggle('split',split);
      let i=0;
      for(let hour=first;hour<=last;hour++){
        if(split&&hour===Math.ceil((last+first+1)/2)){
          const later=table.cloneNode(false);
          later.append(table.querySelector('colgroup').cloneNode(true),table.tHead.cloneNode(true));
          tbody=later.createTBody();results.append(later);
        }
        const row=tbody.insertRow();
        row.dataset.hour=hour;
        row.innerHTML='<th scope="row">'+pad(hour)+'</th><td><div class="minuteRow"></div></td>';
        const cells=row.querySelector('div');
        while(i<trains.length&&Math.floor(trains[i].time/60)===hour){
          const e=trains[i++],t=e.trip;
          const label=hm(e.time)+'発 '+service(t)+' '+t.destination+'行';
          const b=document.createElement('button');
          b.className='tripitem ink-'+color(t)+(e===next?' soon':'');
          b.setAttribute('aria-label',label);
          b.title=label;
          const sub=t.name?(t.name+(t.number||'')):types.size>1?t.kind:'';
          b.innerHTML='<small>'+esc(t.destination)+'</small><strong>'+pad(e.time%60)+'</strong>'+
            '<span>'+esc(sub)+'</span>';
          if(t.destination.length>5)cells.classList.add('tallDest');
          if(sub.length>6)cells.classList.add('tallName');
          b.onclick=()=>{
            const saved=byId('body').scrollTop;
            detail(e,()=>search(saved,kind));
          };
          cells.append(b);
        }
        if(!cells.children.length)cells.textContent='―';
      }
    }
    function setStation(){
      entries=[...(group.entries.get(filter.station)||[])].sort((a,b)=>a.time-b.time);
      const ways=new Map();
      for(const e of entries){
        const key=directionId(e);
        if(!ways.has(key))ways.set(key,[]);
        ways.get(key).push(e);
      }
      if(!ways.has(filter.direction))filter.direction=ways.has('1')?'1':ways.keys().next().value||'';
      const n=filter.station;
      const suffix=/電軌|市電/.test(group.route.name)?'電停':n.endsWith('駅')?'':'駅';
      byId('ttStation').textContent=n?n+suffix:'駅未選択';
      byId('ttReading').textContent=reading(n);
      const east=onTokaido(group.id,n);
      byId('ttLine').textContent=east?'東海道新幹線':group.route.name;
      directions.replaceChildren();
      for(const [key,list] of ways){
        const b=document.createElement('button');
        b.value=key;b.textContent=directionLabel(list);
        b.onclick=()=>{filter.direction=key;kind='';draw()};
        directions.append(b);
      }
      directions.hidden=!ways.size;
      draw();
    }
    function setRoute(){
      group=groups.find(g=>g.id===filter.line)||groups[0];
      filter.line=group.id;
      const saved=window.JRLocal.status(filter.date);
      byId('jrLocal').textContent=saved?(saved.manual?'JRダイヤ・端末版':'JRダイヤ'):(JRArchive.ready?'JRダイヤ・期間外':'JRダイヤ・再読込');
      if(!group.names.has(filter.station))filter.station=group.entries.has('博多')?'博多':
        [...group.names].find(n=>group.entries.has(n))||[...group.names][0]||'';
      options(station,[...group.names].map(n=>[n,n]),filter.station);
      line.replaceChildren();
      const switches=groups.filter(g=>g.names.has(filter.station));
      const rest=groups.filter(g=>!switches.includes(g));
      function section(title,rows){
        if(!rows.length)return;
        const folder=document.createElement('optgroup');folder.label=title;
        for(const g of rows){
          const label=onTokaido(g.id,filter.station)?'JR東海 東海道・山陽新幹線':g.label.trim();
          const text=label+(g.entries.size?'':'（時刻なし）');
          folder.append(new Option(text,g.id));
        }
        line.append(folder);
      }
      section(filter.station+'駅の路線',switches);
      section('他の駅・時刻収録あり',rest.filter(g=>g.entries.size));
      section('他の駅・手動設定',rest.filter(g=>!g.entries.size));
      line.value=filter.line;
      setStation();
    }
    function setDate(){
      date.value=filter.date;
      groups=catalogue();
      for(const b of byId('ttDays').children)b.setAttribute('aria-pressed',String(b.textContent===window.JRRail.dayType(filter.date)));
      setRoute();
      if(!finder.hidden)find();
    }
    for(const type of dayTypes){
      const b=document.createElement('button');
      b.textContent=type;
      b.onclick=()=>{
        for(let i=0;i<15;i++){
          const candidate=iso(Date.parse(anchor)+i*86400000);
          if(window.JRRail.dayType(candidate)===type){filter.date=candidate;break}
        }
        setDate();
      };
      byId('ttDays').append(b);
    }
    byId('findStation').onclick=()=>{finder.hidden=!finder.hidden;if(!finder.hidden){query.value='';find();query.focus()}};
    query.oninput=find;
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)byId('ttHits').querySelector('button')?.click()};

    wide.onchange=()=>{if(results.isConnected&&byId('modal').open)draw();else wide.onchange=null};
    byId('jrLocal').onclick=()=>localManager();
    byId('manageFeeds').onclick=()=>manage();
    byId('ttTop').onclick=()=>{byId('body').scrollTop=0;byId('findStation').focus({preventScroll:true})};
    byId('ttFirst').onclick=()=>results.querySelector('tbody tr')?.scrollIntoView({block:'start'});
    byId('ttNow').onclick=()=>{
      anchor=filter.date=now().date;
      setDate();
      const target=results.querySelector('.soon')||results.querySelector('table:last-child tbody tr:last-child');
      target?.scrollIntoView({block:'center'});
    };
    date.onchange=()=>{if(date.checkValidity()){anchor=filter.date=date.value;setDate()}else date.value=filter.date};
    date.onblur=()=>{if(!date.checkValidity())date.value=filter.date};
    line.onchange=()=>{filter.line=line.value;filter.direction='';kind='';setRoute()};
    station.onchange=()=>{filter.station=station.value;setRoute()};
    setDate();
    byId('body').scrollTop=scroll;
  }

  function browse(feed) {
    const {data}=feed;
    const has=(date,g)=>g.trips.some(t=>window.RailGTFS.active(data,t,date));
    let date=filter.date>=data.start && filter.date<=data.end?filter.date:data.start;
    let group=feed.groups.find(g=>has(date,g));
    if (!group) {
      // Find the first actual service day without assuming all feeds run weekly.
      const seen=new Set();
      const asDate=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
      for (const g of feed.groups) for (const trip of g.trips) {
        const key='$'+trip.service;
        if (seen.has(key)) continue;
        seen.add(key);
        const rule=data.calendar[key];
        let earliest;
        if (rule && rule[2].includes('1')) {
          const end=Date.parse(asDate(rule[1]));
          for (let t=Date.parse(asDate(rule[0]));t<=end;t+=86400000) {
            if (window.RailGTFS.active(data,trip,iso(t))) {earliest=iso(t);break}
          }
        }
        for (const [d,v] of Object.entries(data.exceptions[key]||{})) {
          if (v===1 && (!earliest || asDate(d)<earliest)) earliest=asDate(d);
        }
        if (earliest && (!group || earliest<date)) {group=g;date=earliest}
      }
    }
    filter={line:(group||feed.groups[0]).id,station:'',direction:'',date,time:'00:00',afterMidnight:false};
    search();
  }
  async function add(files) {
    if (importing || !files.length) return;
    importing=true;
    const messages=[];
    for (const file of files) {
      const status=byId('ttStorageStatus');
      if (status) status.textContent=file.name+' を読み込み中…';
      try {
        const data=await window.RailGTFS.parse(file);
        const id=window.crypto?.subtle ?
          Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('') :
          JSON.stringify([file.name,file.size,file.lastModified]);
        if (feeds.has(id)) { messages.push(file.name+' は追加済みです。'); continue }
        const record={id,filename:file.name,data:window.RailGTFS.pack(data)};
        try { await store('add',record) }
        catch { messages.push(file.name+' を保存できません。空き容量とブラウザの保存設定をご確認ください。');continue }
        register(record,data);
        messages.push(file.name+' の'+data.trips.length+'便を保存しました。');
      } catch (e) {messages.push(file.name+' を読み込めません。'+(e.message||''))}
    }
    importing=false;
    if (byId('ttStorageStatus') && byId('modal').open) manage(messages.join(' '));
  }
  function localManager(message=''){
    const data=window.JRLocal.summary(filter.date);
    const status=window.JRLocal.status(filter.date);
    const calendar=window.JRCalendar;
    window.present('JRの普通・快速',
      (status?'<h3>'+esc(dayName(filter.date))+'　'+status.today.toLocaleString('ja-JP')+'本</h3><p>'+
        (status.manual?'端末で追加したダイヤを優先中':'普通・快速・区間快速を自動収録')+'<br>'+
        esc(status.start+' 〜 '+status.end)+'　'+status.count.toLocaleString('ja-JP')+'パターン</p>':'')+
      (JRArchive.ready?'<p>標準ダイヤ　'+calendar.start+' 〜 '+calendar.end+'<br>'+
        (JRArchive.offline?'オフライン用に保存済み':'この画面を開いている間は利用できます')+'</p>':
        '<p>標準ダイヤの読み込みに失敗しました。接続を確認して再試行してください。</p><button id="jrRetry" class="wide">標準ダイヤを再読み込み</button>')+
      '<p>停車駅から種別を推定した便もあります。運休・臨時便は公式の案内をご確認ください。'+source+'</p>'+
      '<p><a href="https://www.jrkyushu-timetable.jp/sp/map_list.html" target="_blank" rel="noreferrer">JR九州 公式時刻表で全駅から探す ↗</a></p>'+
      '<details id="jrOptions"'+(data||message?' open':'')+'><summary>別のダイヤを追加・管理</summary>'+
      (data?'<p>追加済み　'+esc(data.start+' 〜 '+data.end)+'</p>':'')+
      '<p>新しい全国鉄道データを手動で追加できます。ファイルは端末内で処理します。</p>'+
      '<ol class="importSteps"><li><a href="https://jbb.ghsq.de/gtfs/jp-jr.gtfs.zip" target="_blank" rel="noreferrer">全国鉄道のZIPをダウンロード ↗</a><br>外部配信・約47 MB</li>'+
      '<li>解凍せずに「jp-jr.gtfs.zip」を選択してください。</li></ol>'+
      '<input type="file" id="jrFile" hidden accept=".zip,application/zip">'+
      '<button class="wide primary" id="jrImport">ZIPを選択して'+(data?'更新':'保存')+'</button>'+
      '<p id="jrStatus" role="status">'+esc(message)+'</p>'+
      (data?'<button id="jrDelete">追加分を削除</button>':'')+'</details><div class="formfoot">'+
      '<button id="jrReturn" style="flex:2">駅別時刻表へ</button></div>');
    const input=byId('jrFile'),button=byId('jrImport'),feedback=byId('jrStatus'),del=byId('jrDelete');
    const update=text=>{feedback.textContent=text};
    const busy=v=>{button.disabled=v;if(del)del.disabled=v};
    if(localBusy){busy(true);update('別の画面でデータを読み込み中です。')}
    button.onclick=()=>input.click();
    byId('jrReturn').onclick=()=>search();
    const retry=byId('jrRetry');
    if(retry)retry.onclick=async()=>{
      retry.disabled=true;retry.textContent='読み込み中…';
      await JRArchive.retry();
      if(retry.isConnected&&byId('modal').open)localManager();
      else if(byId('stationSheet')&&byId('modal').open)search();
    };
    input.onchange=async()=>{
      if(!input.files.length||localBusy)return;
      const file=input.files[0];input.value='';
      localBusy=true;busy(true);update('ファイルを確認中…');
      try{
        const data=await window.JRLocal.parse(file,update);
        update('端末に保存中…');
        await store('put',{id:'jr-local',data});
        window.JRLocal.set(data);revision++;
        if(byId('jrStatus')&&byId('modal').open){
          if(filter.date<data.start||filter.date>data.end)filter.date=data.start;
          localBusy=false;
          localManager('保存しました。路線と駅を選ぶと発車時刻を確認できます。');
        }else if(byId('stationSheet')&&byId('modal').open)search();
      }catch(e){
        const text=e.name==='QuotaExceededError'?'端末の空き容量が足りません。':e.message||'保存できませんでした。';
        if(byId('jrStatus')){localBusy=false;localManager(text)}
      }finally{localBusy=false;busy(false)}
    };
    if(del)del.onclick=()=>{
      del.textContent='削除を確定';
      del.onclick=async()=>{
        busy(true);
        try{await store('delete','jr-local');window.JRLocal.set(null);revision++;localManager('端末から削除しました。')}
        catch{busy(false);update('削除できませんでした。')}
      };
    };
  }
  function manage(message='') {
    window.present('時刻表の管理',
      '<p class="notice" style="margin-top:0">JRの一部列車と福岡市地下鉄・熊本電鉄・熊本市電の時刻表を収録しています。'+source+'</p>'+
      '<h3>GTFSを追加</h3><p>鉄道の時刻表をZIPのまま選択します。平日・土休日をまとめてこのブラウザに保存します。ファイルは外部に送信されません。</p>'+
      '<input id="ttFile" type="file" multiple accept=".zip,application/zip" hidden>'+
      '<button id="ttUpload" class="wide"'+(importing?' disabled':'')+'>ZIPファイルを選択</button>'+
      '<p>UTF-8形式・1件32 MBまで。サイトデータを消去すると、追加した時刻表も消えます。</p>'+
      '<p id="ttStorageStatus" role="status">'+esc([storageWarning,importing?'読み込み中…':message].filter(Boolean).join(' '))+'</p>'+
      '<hr><h3>端末に保存した時刻表</h3><div id="ttSaved"></div>'+
      '<div class="formfoot"><button id="ttReturn">時刻表に戻る</button></div>');
    const file=byId('ttFile');
    byId('ttUpload').onclick=()=>file.click();
    file.onchange=()=>add(Array.from(file.files));
    byId('ttReturn').onclick=()=>search();
    const list=byId('ttSaved');
    if (!feeds.size) list.innerHTML='<p>追加した時刻表はありません。</p>';
    for (const feed of feeds.values()) {
      const section=document.createElement('section');
      const {data}=feed;
      section.innerHTML='<strong style="overflow-wrap:anywhere">'+esc(feed.filename)+'</strong>'+
        '<p>'+esc(data.start+' 〜 '+data.end+'　'+data.trips.length+'便')+'<br>'+
        esc([...new Set(data.trips.map(t=>[t.company,t.name].filter(Boolean).join(' ')))].join('・'))+'</p>'+
        data.warnings.map(w=>'<p class="notice">'+esc(w)+'</p>').join('')+
        '<div class="inline"><button>時刻表を見る</button><button>削除</button></div><hr>';
      const [view,remove]=section.querySelectorAll('button');
      view.onclick=()=>browse(feed);
      remove.onclick=()=>{
        const actions=remove.parentElement;
        actions.innerHTML='<p class="wide" style="flex-basis:100%;margin:0">この時刻表を端末から削除しますか？</p><button>キャンセル</button><button>削除を確定</button>';
        const [cancel,confirm]=actions.querySelectorAll('button');
        cancel.onclick=()=>manage();
        confirm.onclick=async()=>{
          confirm.disabled=true;
          try {
            await store('delete',feed.id);
            feeds.delete(feed.id);revision++;
            if (list.isConnected) manage(feed.filename+' を削除しました。');
          } catch {
            if (list.isConnected) manage('削除できませんでした。ブラウザの保存設定をご確認ください。');
          }
        };
      };
      list.append(section);
    }
  }

  window.openTimetable=async(routeId,boardingName,direction='',selectedDate='')=>{
    Object.assign(filter,now());
    if (typeof routeId==='string' && routeId) {
      filter.line=routeId;
      filter.station=boardingName||'';
      filter.direction=direction||'';
      if(selectedDate&&selectedDate>=filter.date)filter.date=selectedDate;
    }
    window.present('駅別時刻表','<p id="ttLoading" role="status">時刻表を読み込み中…</p>');
    const loading=byId('ttLoading');
    await Promise.all([load(),JRArchive.load()]);
    if (loading.isConnected && byId('modal').open) search();
  };
})();
