// JRの参考ダイヤと、直通列車を実際に発車する路線に振り分ける索引。
(() => {
  'use strict';
  const routes=new Map(window.Routes.map(r=>[r.id,r]));
  const holidays=new Set([
    '2026-01-01','2026-01-12','2026-02-11','2026-02-23','2026-03-20','2026-04-29',
    '2026-05-03','2026-05-04','2026-05-05','2026-05-06','2026-07-20','2026-08-11',
    '2026-09-21','2026-09-22','2026-09-23','2026-10-12','2026-11-03','2026-11-23',
    '2027-01-01','2027-01-11','2027-02-11','2027-02-23','2027-03-21','2027-03-22',
    '2027-04-29','2027-05-03','2027-05-04','2027-05-05','2027-07-19','2027-08-11',
    '2027-09-20','2027-09-23','2027-10-11','2027-11-03','2027-11-23'
  ]);
  const dayType=date=>{
    const day=new Date(date+'T00:00Z').getUTCDay();
    return holidays.has(date)||day===0?'日祝':day===6?'土曜':'平日';
  };
  // 那珂川市・JR西日本の改正発表。上りの到着時刻は未収録。
  function minami(date) {
    if (date<'2026-03-14'||date>'2027-03-12') return [];
    const r=routes.get('hakata-minami');
    const hourly=(first,last,m)=>Array.from({length:last-first+1},(_,i)=>(i+first)*100+m);
    const down=[721,753,822,914,...hourly(10,16,9),1653,1717,1753,1828,1853,
      1912,1930,1953,2015,2030,2053,2112,2148,2212,2242,2312,2342];
    const up=[601,633,652,724,739,756,821,837,850,917,939,...hourly(10,15,38),
      1642,1742,1810,1848,1950,2048,2129,2210];
    if(dayType(date)==='平日' && !(date>='2026-12-30'&&date<='2027-01-03')) up.push(619,704,806);
    return [down,up].flatMap((times,i)=>times.map(time=>{
      const m=Math.floor(time/100)*60+time%100;
      const start=r.stations[i],end=r.stations[1-i];
      return {id:'hm-'+i+'-'+time,routeId:r.id,company:r.company,line:r.name,kind:'特急',
        name:'',number:'',destination:end[0],
        stops:[[...start.slice(0,3),null,m],[...end.slice(0,3),i?null:m+8,null]]};
    }));
  }
  function trips(date) {
    if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
        new Date(date).toISOString().slice(0,10)!==date) return [];
    return [minami,window.JRShinkansenTrips,window.JRWestKyushuTrips,
      window.JREastKyushuTrips,window.JRExtraTrips,window.JRDesignTrips].flatMap(get=>get(date));
  }

  // A train can continue beyond a saved route. Preserve the line geometry on
  // both sides of the junction, including stations the train passes through.
  function piece(id,from,to,line) {
    const r=routes.get(id);
    const a=from?r.stations.findIndex(s=>s[0]===from):0;
    const b=to?r.stations.findIndex(s=>s[0]===to):r.stations.length-1;
    const stations=r.stations.slice(Math.min(a,b),Math.max(a,b)+1);
    const segments=r.segments.slice(Math.min(a,b),Math.max(a,b));
    if(a>b){stations.reverse();segments.reverse();segments.forEach((s,i)=>segments[i]=s.slice().reverse())}
    return {stations,segments,lines:segments.map(()=>line||r.name)};
  }
  function path(t) {
    const r=routes.get(t.routeId), has=name=>t.stops.some(s=>s[0]===name);
    const pathParts=[];
    if (['hakata-takeo','hakata-hizenkashima','hakata-htb'].includes(r.id) &&
        t.stops.some(s=>!r.stations.some(p=>p[0]===s[0]))) {
      pathParts.push(piece('kagoshima',null,'博多'),piece(r.id,'博多','鳥栖','鹿児島本線'));
      if(r.id==='hakata-hizenkashima') pathParts.push(piece(r.id,'鳥栖',null,'長崎本線'));
      else {
        pathParts.push(piece(r.id,'鳥栖','江北','長崎本線'),piece(r.id,'江北',r.id==='hakata-htb'?'早岐':null,'佐世保線'));
        if(r.id==='hakata-htb') pathParts.push(piece(r.id,'早岐',null,'大村線'));
      }
    } else if (r.id==='hakata-oita' && (has('南宮崎')||has('宮崎空港'))) {
      pathParts.push(piece(r.id,null,'小倉','鹿児島本線'),piece(r.id,'小倉',null,'日豊本線'),
        piece('miyazaki-airport','宮崎','南宮崎','日豊本線'),
        piece('miyazaki-airport','南宮崎','田吉','日南線'),piece('miyazaki-airport','田吉',null,'宮崎空港線'));
    } else if(r.id==='nichinan' && has('宮崎空港')){
      pathParts.push(piece('miyazaki-airport','宮崎','南宮崎','日豊本線'),
        piece('miyazaki-airport','南宮崎','田吉','日南線'),piece('miyazaki-airport','田吉',null,'宮崎空港線'),
        piece('miyazaki-airport','宮崎空港','田吉','宮崎空港線'),piece('nichinan','田吉',null,'日南線'));
    } else return r;
    return {id:'via-'+r.id,company:r.company,name:r.name,
      stations:pathParts.flatMap((p,i)=>p.stations.slice(i?1:0)),
      segments:pathParts.flatMap(p=>p.segments),lines:pathParts.flatMap(p=>p.lines)};
  }
  const byStation=(r,name)=>r.stations.findIndex(s=>s[0]===name);
  function calling(t) {
    if(t.views)return window.LocalRouting.calling(t);
    const r=path(t);
    const indices=t.stops.map(s=>byStation(r,s[0]));
    const sign=Math.sign(indices.at(-1)-indices[0]);
    if(indices.some((x,i)=>x<0 || (i && (x-indices[i-1])*sign<=0))) return null;
    return {r,indices,sign};
  }
  // Additional views of the same departures by physical line. Match the
  // outgoing track, not just the station, at junctions like Hakata and Tosu.
  // Shared track alone is insufficient. Hakata–Yoshizuka, for instance,
  // carries trains for both the Kagoshima and the Fukuhoku Yutaka lines.
  const corridors={
    'sanyo-kyushu':['kyushu-shinkansen','sanyo-shinkansen'],
    'hakata-takeo':['kagoshima','nagasaki','sasebo'],
    'hakata-htb':['kagoshima','nagasaki','sasebo','omura'],
    'hakata-hizenkashima':['kagoshima','nagasaki'],
    'hakata-oita':['kagoshima','nippo','miyazaki-airport'],
    'hakata-yufu':['kagoshima','kyudai','nippo'],
    'miyazaki-oita':['nippo','miyazaki-airport'],
    fukuhoku:['chikuho','sasaguri'],aso:['hohi','nippo'],misumi:['kagoshima'],
    nichinan:['miyazaki-airport']
  };
  const physical=new Set(Object.values(corridors).flat());
  const tracks=new Map();
  for(const id of physical){
    const r=routes.get(id);
    r.stations.forEach(([name],i)=>{
      for(const direction of [1,-1]){
        const next=r.stations[i+direction]?.[0];
        if(!next)continue;
        const key=name+'→'+next;
        if(!tracks.has(key))tracks.set(key,[]);
        tracks.get(key).push({id,direction});
      }
    });
  }
  function index(date,put) {
    for(const trip of trips(date)) {
      const path=calling(trip);
      trip.stops.slice(0,-1).forEach(([station,,,,time],i)=>{
        if(!Number.isFinite(time))return;
        const next=path?.r.stations[path.indices[i]+path.sign]?.[0]||trip.stops[i+1][0];
        const entry={trip,index:i,time};
        put(trip.routeId,station,{...entry,direction:path?.sign||0});
        for(const view of tracks.get(station+'→'+next)||[]){
          if(!corridors[trip.routeId]?.includes(view.id))continue;
          if(view.id==='kagoshima'&&trip.routeId==='hakata-oita'&&station==='小倉'&&next==='西小倉')continue;
          if(view.id==='miyazaki-airport'&&!trip.stops.some(s=>s[0]==='宮崎空港'))continue;
          if(view.id==='nippo' && station==='宮崎' && next==='南宮崎')continue;
          put(view.id,station,{...entry,direction:view.direction});
        }
      });
    }
  }
  window.JRRail={dayType,trips,index,calling};
})();
