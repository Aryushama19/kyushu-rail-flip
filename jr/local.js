// Timetables added by the passenger stay in IndexedDB on this device.
(() => {
  'use strict';
  const routes=new Map(window.Routes.map(r=>[r.id,r]));
  let local;
  const day=(date)=>Math.floor((Date.parse(date)-Date.parse(local.start))/86400000);
  function set(data){
    local=data;
    if(data)for(const t of data.trips)for(const [name] of t.stops)window.Board.addStation(name);
  }
  const active=date=>local&&date>=local.start&&date<=local.end;
  const summary=date=>local?{start:local.start,end:local.end,count:local.trips.length,
    today:active(date)?local.trips.filter(t=>t.dates[day(date)]==='1').length:0}:null;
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
      trip.stops.forEach(([station,,,,time],index)=>{
        if(index===trip.stops.length-1||!Number.isFinite(time))return;
        const views=new Map([trip.views[index]]);
        if(trip.direction)views.set(trip.routeId,trip.direction);
        if(trip.aliases[index])views.set(...trip.aliases[index]);
        for(const [id,direction] of views){
          if(!id)continue;
          const key=[id,station,time,direction].join('|');
          const prior=covered.get(key),entry={trip,index,time,direction};
          if(prior&&(trip.planned||prior.some(e=>sameJourney(e,entry))))continue;
          if(trip.importedLocal){
            if(prior)prior.push(entry);
            else covered.set(key,[entry]);
          }
          put(id,station,entry);
        }
      });
    }
    if(active(date)){
      const offset=day(date);
      for(const row of local.trips){
        if(row.dates[offset]!=='1')continue;
        knownTrips.add(keyOf(row));
        const route=routes.get(row.routeId);
        record({...row,id:'local-file-'+row.id,company:'JR九州',line:route?.name||'JR在来線',
          importedLocal:true,number:'',destination:row.stops.at(-1)[0]});
      }
    }
    for(const t of builtIn(date))if(!knownTrips.has(keyOf(t)))record(t);
  }
  window.JRLocal={set,summary,parse,index,builtIn};
})();
