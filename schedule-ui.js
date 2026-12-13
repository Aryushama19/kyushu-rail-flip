(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const minutes=text=>text ? Number(text.split(':')[0])*60 + Number(text.split(':')[1]) : null;
  const hm=n=>Number.isFinite(n) ? pad(Math.floor(n/60))+':'+pad(n%60) : '―';
  const iso=t=>new Date(t).toISOString().slice(0,10);
  const dayName=date=>date+'（'+'日月火水木金土'[new Date(date+'T00:00:00Z').getUTCDay()]+'）';
  function now() {
    const japan=Date.now()+9*3600000;
    const time=new Date(japan).toISOString().slice(11,16);
    const afterMidnight=minutes(time)<180;
    return {date:iso(japan-(afterMidnight?86400000:0)),time,afterMidnight};
  }
  const source='<a href="./sources.html">収録範囲・出典</a>';
  const feeds=new Map();
  let opening, loaded, storageWarning='', importing=false;
  let filter={line:'line-99905',station:'博多',destination:'',...now()};
  const baseRoutes=new Map();
  const pageSize=12;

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
    feeds.set(record.id,{id:record.id,filename:record.filename,groups:[...groups.values()],data});
  }
  function load() {
    if (!loaded) loaded=store('getAll').then(rows=>{
      for (const row of rows) register(row);
    }).catch(()=>{ storageWarning='保存済みの時刻表を読み込めません。ブラウザでサイトデータの保存を許可してください。' });
    return loaded;
  }
  function toTrip(trip,routeId) {
    const stops=trip.stations.map(([name,lat,lon,a,d])=>[name,lat,lon,minutes(a),minutes(d)]);
    return {id:routeId+'-'+trip.id,company:trip.company,line:trip.name,routeId,
      kind:trip.type,name:trip.nameplate,number:trip.number,destination:stops.at(-1)[0],
      stops,headsign:trip.headsign,note:trip.note,estimated:trip.estimated};
  }
  function catalogue() {
    const groups=new Map();
    for (const t of window.KyushuTimetable.trips(filter.date)) {
      if (!groups.has(t.routeId)) {
        const info={id:t.routeId,label:t.company+'　'+t.line,line:t.line};
        baseRoutes.set(t.routeId,info);
        groups.set(t.routeId,{...info,trips:[]});
      }
      groups.get(t.routeId).trips.push(t);
    }
    for (const [id,info] of baseRoutes) if (!groups.has(id)) groups.set(id,{...info,trips:[]});
    const order=window.KyushuTimetable.lines||[];
    const result=[...groups.values()].sort((a,b)=>order.indexOf(a.line)-order.indexOf(b.line));
    for (const feed of feeds.values()) {
      for (const group of feed.groups) {
        result.push({...group,imported:true,trips:group.trips.filter(t=>window.RailGTFS.active(feed.data,t,filter.date))});
      }
    }
    return result;
  }

  // Native options keep user-supplied route and stop names as literal text.
  function options(select,items,value) {
    select.replaceChildren(...items.map(([id,text])=>new Option(text,id)));
    if (items.some(([id])=>id===value)) select.value=value;
    select.disabled=!items.length;
    return select.value;
  }
  const service=t=>[t.kind,t.name,t.number? t.number+'号':''].filter(Boolean).join(' ');
  const summary=t=>[t.company,t.line,service(t)].filter(Boolean).join('　');
  function detail(entry,back) {
    const {trip:t,index}=entry;
    const end=t.stops.at(-1)[0], from=t.stops[index];
    const notice=[];
    if (t.destination!==end) notice.push('停車駅と時刻の案内は'+end+'までです。終点までの距離は'+t.destination+'までを含みます。');
    if (t.estimated) notice.push('運行間隔をもとにした目安の時刻です。');
    if (t.note) notice.push(t.note);
    const lines=t.stops.map(([name,,,a,d],i)=>
      '<tr'+(i===index?' class="match"':'')+'><td style="overflow-wrap:anywhere">'+esc(name)+(i===index?'　乗車':'')+
      '</td><td>'+(i===0?'―':esc(hm(a)))+'</td><td>'+(i===t.stops.length-1?'―':esc(hm(d)))+'</td></tr>').join('');
    window.present('停車駅と時刻',
      '<p style="margin:0">'+esc(dayName(filter.date))+'　'+esc(summary(t))+'</p>'+
      '<h3 style="margin-top:.4em;overflow-wrap:anywhere">'+esc(hm(from[4]))+' '+esc(from[0])+' 発　'+esc(t.destination)+' 行</h3>'+
      notice.map(text=>'<p class="notice">'+esc(text)+'</p>').join('')+
      '<table><thead><tr><th scope="col">停車駅</th><th scope="col">着</th><th scope="col">発</th></tr></thead><tbody>'+lines+'</tbody></table>'+
      '<div class="formfoot"><button id="ttBack">一覧へ</button><button class="primary" id="ttChoose" style="flex:2">この列車を選択</button></div>');
    byId('ttBack').onclick=back;
    byId('ttChoose').onclick=()=>window.chooseTrip({...t,date:filter.date},index);
  }

  function search(limit=pageSize,scroll=0) {
    window.present('時刻表',
      '<div class="inline" style="margin-bottom:1em"><span>'+source+'</span><button id="manageFeeds">GTFSを追加・管理</button></div>'+
      '<p id="ttNotice" class="notice" hidden></p>'+
      '<label>路線<select id="lineSelect"></select></label>'+
      '<div class="fields"><label>乗車駅<select id="stationSelect"></select></label><label>方向・行先<select id="directionSelect"></select></label></div>'+
      '<div class="fields"><label>運行日（日本時間）<input id="daySelect" type="date" min="1900-01-01" max="2099-12-31" required></label>'+
      '<label>発時刻以降<input id="timeSearch" type="time" required></label></div>'+
      '<div style="display:flex;align-items:center;gap:.45em"><label style="display:flex;align-items:center;gap:.4em;flex:1;margin:0">'+
      '<input id="nextDayTime" type="checkbox">翌日（24時〜）</label><button id="ttFirst">始発</button><button id="ttNow">現在</button></div>'+
      '<hr><div id="ttSummary" class="hint" role="status"></div><div id="ttResults"></div>'+
      '<button class="wide" id="ttMore" hidden>さらに表示</button>');
    const date=byId('daySelect'),time=byId('timeSearch'),nextDay=byId('nextDayTime');
    const line=byId('lineSelect'),station=byId('stationSelect'),direction=byId('directionSelect');
    const results=byId('ttResults'),more=byId('ttMore'),count=byId('ttSummary');
    let groups, trips, entries, matches;
    const drawItems=(start=0)=>{
      if (!start) results.replaceChildren();
      for (let i=start;i<Math.min(matches.length,limit);i++) {
        const entry=matches[i],t=entry.trip, last=t.stops.at(-1);
        const button=document.createElement('button');
        button.className='tripitem';
        const endLabel=hm(last[3])+' '+last[0]+'着'+(t.destination!==last[0]?'まで収録':'');
        button.innerHTML='<strong>'+esc(hm(entry.time))+'</strong><span>'+esc(t.destination)+' 行<br><small>'+
          esc((t.estimated?'目安　':'')+service(t)+'　'+endLabel)+'</small></span><svg aria-hidden="true"><use href="#arrow"/></svg>';
        button.onclick=()=>{
          const saved=byId('body').scrollTop;
          detail(entry,()=>search(limit,saved));
        };
        results.append(button);
      }
      more.hidden=matches.length<=limit;
    };
    const show=(keepLimit=false)=>{
      if (!keepLimit) limit=pageSize;
      filter.time=time.value; filter.afterMidnight=nextDay.checked;
      filter.destination=direction.value;
      if (!date.checkValidity() || !time.checkValidity()) {
        count.textContent='運行日と時刻を指定してください。';
        results.replaceChildren(); more.hidden=true;return;
      }
      const start=minutes(filter.time)+(filter.afterMidnight?1440:0);
      const trains=entries.filter(e=>!filter.destination || e.trip.destination===filter.destination);
      matches=trains.filter(e=>e.time>=start);
      const prefix=dayName(filter.date)+'　'+hm(start)+' 以降';
      count.textContent=!trips.length ? 'この運行日の時刻表がありません。路線または日付を変更してください。' :
        !trains.length ? 'この駅からの発車時刻が登録されていません。' :
        matches.length ? prefix+'　'+matches.length+'便' : '該当する便はありません。この条件の最終は '+hm(trains.at(-1).time)+' 発です。';
      drawItems();
    };
    function setStation(keep=false) {
      if (!keep) { filter.notice=''; byId('ttNotice').hidden=true }
      filter.station=station.value;
      entries=[];
      for (const trip of trips) {
        for (let index=0;index<trip.stops.length-1;index++) {
          const s=trip.stops[index];
          if (s[0]===filter.station && Number.isFinite(s[4])) entries.push({trip,index,time:s[4]});
        }
      }
      entries.sort((a,b)=>a.time-b.time);
      const ends=[...new Set(entries.map(e=>e.trip.destination))];
      options(direction,[['','全方向'],...ends.map(n=>[n,n+' 行'])],keep?filter.destination:'');
      show(keep);
    }
    function setRoute(keep=false) {
      filter.line=line.value;
      const group=groups.find(g=>g.id===filter.line);
      if (!keep) filter.notice='';
      byId('ttNotice').hidden=!filter.notice;
      byId('ttNotice').textContent=filter.notice||'';
      trips=!group?[]:group.imported?group.trips.map(t=>toTrip(t,group.id)):group.trips;
      const route=window.Routes?.find(r=>r.id===filter.line);
      const names=new Set();
      for (const trip of trips) for (let i=0;i<trip.stops.length-1;i++) {
        if (Number.isFinite(trip.stops[i][4])) names.add(trip.stops[i][0]);
      }
      const order=(route?.stations||[]).map(s=>s[0]).filter(n=>names.has(n));
      const all=[...new Set([...order,...names])];
      options(station,all.map(n=>[n,n]),filter.station);
      setStation(keep);
    }
    function setDate(keep=false) {
      if (!date.checkValidity()) {show(); return}
      filter.date=date.value;
      groups=catalogue();
      const first=groups.find(g=>g.trips.length);
      let selected=filter.line;
      if (!groups.some(g=>g.id===selected) && first) {
        selected=first.id;
        filter.station='博多';
        filter.destination='';
        filter.notice='選んだ路線のダイヤは未収録です。'+
          (selected==='line-99905'?'福岡市地下鉄の博多駅':first.label)+'の時刻表を表示しています。';
      }
      options(line,groups.map(g=>[g.id,g.label+(g.trips.length?'':'（運行なし）')]),selected);
      setRoute(keep);
    }
    function sync() {
      date.value=filter.date;
      time.value=filter.time;
      nextDay.checked=filter.afterMidnight;
      setDate(true);
    }
    byId('manageFeeds').onclick=()=>manage();
    byId('ttFirst').onclick=()=>{ time.value='00:00'; nextDay.checked=false; show() };
    byId('ttNow').onclick=()=>{ Object.assign(filter,now());limit=pageSize;sync() };
    date.onchange=()=>{limit=pageSize;setDate(true)};
    line.onchange=()=>setRoute();
    station.onchange=()=>setStation();
    direction.onchange=time.oninput=nextDay.onchange=()=>show();
    more.onclick=()=>{const before=limit;limit+=pageSize;drawItems(before)};
    sync();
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
    filter={line:(group||feed.groups[0]).id,station:'',destination:'',date,time:'00:00',afterMidnight:false};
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
  function manage(message='') {
    window.present('時刻表の管理',
      '<p class="notice" style="margin-top:0">福岡市地下鉄・熊本電鉄・熊本市電の時刻表を収録しています。'+source+'</p>'+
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
            feeds.delete(feed.id);
            if (list.isConnected) manage(feed.filename+' を削除しました。');
          } catch {
            if (list.isConnected) manage('削除できませんでした。ブラウザの保存設定をご確認ください。');
          }
        };
      };
      list.append(section);
    }
  }

  window.openTimetable=async(routeId,boardingName)=>{
    Object.assign(filter,now());
    filter.notice='';
    if (typeof routeId==='string' && routeId) {
      filter.line=routeId;
      filter.station=boardingName||'';
      filter.destination='';
    }
    window.present('時刻表','<p id="ttLoading" role="status">時刻表を読み込み中…</p>');
    const loading=byId('ttLoading');
    await load();
    if (loading.isConnected && byId('modal').open) search();
  };
})();
