// Read the owner's three dated 9shuu journey indexes. Only the referenced
// journeys are used. Platform details and unrelated lines are not retained.
(() => {
  'use strict';
  const root='https://aryushama19.github.io/9shuu/data/journeys/';
  const invalid=()=>{throw new Error('保存版の運行データが一致しません。')};
  const references=new Set(JRCalendar.runs.map(t=>t[2]));
  for(const run of window.JRShinkansenCalendar?.runs||[])if(run[4]>=0)references.add(run[4]);
  function extract(file,byTrip){
    if(file.schema!==1)invalid();
    for(const [id,calls] of file.trips){
      if(!references.has(id)||byTrip.has(id))continue;
      byTrip.set(id,calls.map(([,arrival,departure,service])=>{
        const info=file.services[service];
        const kind=info?.[0]==='区快'?'区快':info?.[1]==='rapid'?'快速':info?.[1]==='local'?'普通':'';
        return [arrival,departure,kind];
      }));
    }
  }
  function assemble(byTrip){
    const {start,end,runs,stations,paths,days}=JRCalendar;
    const positions=new Map();
    for(const r of Routes)for(const s of r.stations)if(!positions.has(s[0]))positions.set(s[0],s.slice(0,3));
    const points=stations.map(name=>positions.get(name));
    const raw=runs.map(([path,calendar,ref,offset=0,edits=[],code=''],id)=>{
      const source=byTrip.get(ref);
      if(ref>=0&&!source)invalid();
      const calls=paths[path],classes=[];
      let clock=-1,patch=0;
      const stops=calls.map((index,i)=>{
        const original=source?.[i+offset],change=edits[patch];
        const changed=change?.[0]===i;
        const [a,d]=changed?edits[patch++].slice(1):original;
        if(!points[index]||i&&a<clock||i<calls.length-1&&d<a||Math.max(a,d)>=2880)invalid();
        clock=Math.max(a,d);
        // Class labels describe the station from which the train departs.
        classes.push(changed&&original?.[1]!==d?'':original?.[2]||'');
        return [...points[index],a<0?null:a,d<0?null:d];
      });
      if(patch!==edits.length)invalid();
      return {id,code,stops,classes,dates:days[calendar]};
    });
    const trips=LocalRouting.prepare(raw);
    for(const trip of trips){
      // The named Seaside Liner distinguishes rapid and sectional rapid
      // by its stopping pattern. On local sections the station label wins.
      if(trip.name==='シーサイドライナー'&&trip.kind==='区快')
        trip.classes=trip.classes.map(k=>k==='快速'?'区快':k);
    }
    return {start,end,trips};
  }

  let loading,ready=false,offline=false;
  async function readSource(cache,[date,hash],signal){
    const url=root+date+'.json',key=url+'?sha256='+hash;
    async function checked(response){
      const body=await response.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',body);
      if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')!==hash)invalid();
      const file=JSON.parse(new TextDecoder().decode(body));
      if(file.date!==date)invalid();
      return {file,body};
    }
    const saved=await cache?.match(key).catch(()=>null);
    if(saved){
      try{return (await checked(saved)).file}catch{await cache.delete(key).catch(()=>{})}
    }
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal});
    if(!response.ok)invalid();
    const {file,body}=await checked(response);
    if(cache)try{await cache.put(key,new Response(body))}catch{offline=false}
    return file;
  }
  async function initialize(){
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{
      let cache;
      try{cache=await caches.open('kyushu-rail-flip-journeys-v1')}catch{}
      offline=!!cache;
      const files=await Promise.all(JRCalendar.inputs.map(input=>readSource(cache,input,controller.signal)));
      const byTrip=new Map();
      for(const file of files)extract(file,byTrip);
      JRLocal.setArchive(assemble(byTrip));
      window.JRRail.setShinkansenTimes(byTrip);
      ready=true;
      return true;
    }catch{
      controller.abort();
      return false;
    }finally{clearTimeout(timeout)}
  }
  function load(){
    if(!loading)loading=initialize();
    return loading;
  }
  function retry(){
    if(!ready)loading=null;
    return load();
  }
  window.JRArchive={extract,assemble,load,retry,get ready(){return ready},get offline(){return ready&&offline}};
  if(typeof location!=='undefined'&&location.protocol.startsWith('http'))load();
})();
