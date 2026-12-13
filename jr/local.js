// Timetables added by the passenger stay in IndexedDB on this device.
(() => {
  'use strict';
  const routes=new Map(window.Routes.map(r=>[r.id,r]));
  let local,archive;
  const day=(date,data)=>Math.floor((Date.parse(date)-Date.parse(data.start))/86400000);
  function set(data){
    local=data;
    if(data)for(const t of data.trips)for(const [name] of t.stops)window.Board.addStation(name);
  }
  const active=(date,data)=>data&&date>=data.start&&date<=data.end;
  const source=date=>active(date,local)?local:active(date,archive)?archive:null;
  const count=(date,data)=>{
    if(!active(date,data))return 0;
    const offset=day(date,data);
    return data.trips.reduce((n,t)=>n+(t.dates[offset]==='1'),0);
  };
  const summary=date=>local?{start:local.start,end:local.end,count:local.trips.length,
    today:count(date,local)}:null;
  function status(date){
    const data=source(date);
    return data?{manual:data===local,count:data.trips.length,start:data.start,end:data.end,today:count(date,data)}:null;
  }
  function parse(file,progress){
    return new Promise((resolve,reject)=>{
      const worker=new Worker('./jr/worker.js');
      worker.onerror=()=>{worker.terminate();reject(new Error('処理を開始できません。公開ページを再読み込みしてください。'))};
      worker.onmessage=({data:m})=>{
        if(m.progress){progress(m.progress);return}
        worker.terminate();
        if(m.error)reject(new Error(m.error));else resolve(m.data);
      };
      worker.postMessage(file);
    });
  }
  function builtIn(date){
    const supplied=[...window.LocalRapidTrips(date),...window.JRMunicipalTrips(date)];
    return LocalRouting.prepare(supplied).map((t,i)=>({...t,
      name:supplied[i].name,kind:supplied[i].kind,planned:true}));
  }
  function index(date,put){
    const covered=new Map(),knownTrips=new Set();
    const keyOf=t=>t.stops[0][0]+'|'+t.stops[0][4]+'|'+t.stops.at(-1)[0];
    // Coupled trains can start on different lines. A common departure
    // is interchangeable only if every remaining stop and time agrees.
    function sameJourney(a,b){
      const first=a.trip.stops,second=b.trip.stops;
      if(first.length-a.index!==second.length-b.index)return false;
      for(let i=a.index+1,j=b.index+1;i<first.length;i++,j++){
        if(first[i][0]!==second[j][0]||first[i][3]!==second[j][3]||first[i][4]!==second[j][4])return false;
      }
      return true;
    }
    function record(trip){
      const variants=new Map();
      trip.stops.forEach(([station,,,,time],index)=>{
        if(index===trip.stops.length-1||!Number.isFinite(time))return;
        const label=trip.classes?.[index];
        if(label&&!variants.has(label))variants.set(label,{...trip,kind:label,stationClass:true});
        const selected=variants.get(label)||trip;
        const views=new Map([trip.views[index]]);
        if(trip.direction)views.set(trip.routeId,trip.direction);
        if(trip.aliases[index])views.set(...trip.aliases[index]);
        for(const [id,direction] of views){
          if(!id)continue;
          const key=[id,station,time,direction].join('|');
          const prior=covered.get(key),entry={trip:selected,index,time,direction};
          if(prior&&(trip.planned||prior.some(e=>sameJourney(e,entry))))continue;
          if(trip.importedLocal||trip.archive){
            if(prior)prior.push(entry);
            else covered.set(key,[entry]);
          }
          put(id,station,entry);
        }
      });
    }
    const data=source(date);
    if(data){
      const offset=day(date,data);
      for(const row of data.trips){
        if(row.dates[offset]!=='1')continue;
        knownTrips.add(keyOf(row));
        const route=routes.get(row.routeId);
        record({...row,id:(data===local?'local-file-':'archive-')+row.id,company:'JR九州',line:route?.name||'JR在来線',
          importedLocal:data===local,archive:data===archive,number:'',destination:row.stops.at(-1)[0]});
      }
    }
    for(const t of builtIn(date))if(!knownTrips.has(keyOf(t)))record(t);
  }
  window.JRLocal={set,setArchive:data=>{archive=data},status,summary,parse,index,builtIn};
})();
