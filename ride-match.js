// Compare the device fix with the actual track between scheduled calls.
// All times are minutes from midnight on the timetable's service day.
(() => {
  'use strict';
  const rad=Math.PI/180;
  const stamp=s=>s[3]??s[4];
  function usable(fix){
    const c=fix?.coords;
    return !!c&&Number.isFinite(c.latitude)&&Math.abs(c.latitude)<=90&&
      Number.isFinite(c.longitude)&&Math.abs(c.longitude)<=180&&Number.isFinite(c.accuracy)&&
      c.accuracy>=0&&c.accuracy<=250;
  }
  function clock(ms){
    const japan=ms+9*3600000;
    const today=new Date(japan).toISOString();
    const afterMidnight=today.slice(11,13)<'03';
    const date=afterMidnight?new Date(japan-86400000).toISOString().slice(0,10):today.slice(0,10);
    return {date,time:today.slice(11,16),afterMidnight,minute:(japan-Date.parse(date))/60000};
  }

  // Only consider trains in service near this time and area. A through
  // train can occur under several lines, with a different class at each stop.
  function nearby(groups,minute,c){
    const sections=new Map();
    const scale=Math.cos(c.latitude*rad);
    for(const group of groups)for(const list of group.entries.values())for(const entry of list){
      const {trip,index:i,time}=entry,stops=trip.stops;
      const start=stops[i];
      if((start[3]??time)>minute+4)continue;
      let j=i+1;
      while(j<stops.length-1&&stamp(stops[j])==null)j++;
      const finish=stops[j],arrival=stamp(finish);
      if((arrival??time+30)<minute-12)continue;
      // Loose bound only. The final test uses the line geometry, including bends.
      const reach=Math.max(4,((arrival??time+30)-time+1)*7);
      if(Math.abs(c.latitude-start[1])*111>reach||Math.abs(c.longitude-start[2])*111*scale>reach)continue;
      let legs=sections.get(stops);
      if(!legs)sections.set(stops,legs=new Map());
      const preferred=trip.views?.[i]?.[0]||trip.routeId;
      if(!legs.has(i)||group.id===preferred)legs.set(i,{entry,group,j,arrival});
    }
    return sections;
  }

  function project(path,i,j,fix){
    const {r,indices}=path,a=indices[i],b=indices[j];
    const lo=Math.min(a,b),hi=Math.max(a,b);
    if(!(hi>lo))return;
    const nav=RailNav.build({stations:r.stations.slice(lo,hi+1),segments:r.segments?.slice(lo,hi)},[0,hi-lo]);
    const p=nav.locate(fix),length=nav.km.at(-1);
    if(p.offRoute||p.error>.16+p.accuracy/1000||!length)return;
    const sign=Math.sign(b-a);
    let alignment=null;
    const heading=fix.coords.heading;
    if(Number.isFinite(heading)&&heading>=0&&heading<360&&(p.speed==null||p.speed>=10)){
      const [lat,lon]=nav.pointAt(p.km-.05*sign),[y,x]=nav.pointAt(p.km+.05*sign);
      const bearing=Math.atan2((x-lon)*Math.cos(lat*rad),y-lat);
      alignment=Math.cos(heading*rad-bearing);
    }
    const progress=sign>0?p.km:length-p.km;
    // Offline long-distance services may omit intermediate clock times.
    // Interpolate only between known times, but keep the actual next call.
    let index=i;
    while(index+1<j&&(p.km-nav.km[indices[index+1]-lo])*sign>=0)index++;
    return {...p,alignment,progress,length,index};
  }

  function candidate(leg,path,minute,fix){
    const {entry,group,j,arrival}=leg;
    const {trip,index:i,time,direction}=entry;
    const p=project(path,i,j,fix);
    if(!p)return;
    const {length,progress,speed,alignment,index}=p;
    const bullet=trip.kind==='新幹線';
    if(!bullet&&speed>175)return;
    if(alignment!=null&&alignment<-.55&&speed>=15)return;
    const stationRange=Math.min(.10,length*.24);
    const slow=speed==null||speed<16;
    const atStart=slow&&progress<=stationRange;
    const atEnd=slow&&length-progress<=stationRange;
    // A stopped train belongs to the outgoing leg. Never offer a train
    // already at its terminus as if it were departing again.
    if(atEnd)return;
    const duration=arrival==null?length/(bullet?3:1):Math.max(0,arrival-time);
    let expected=time+duration*progress/length;
    if(atStart)expected=Math.max(stamp(trip.stops[i]),Math.min(minute,time));
    const delta=minute-expected;
    if(delta< -3.5||delta>12)return;
    // Scheduled minutes are rounded. Allow a little more lateness than
    // earliness. Distance from the track and opposite headings cost more.
    const timing=Math.max(0,Math.abs(delta)-.4)*(delta<0?1.45:1);
    const error=p.error/Math.max(.035,p.accuracy/1000);
    const heading=alignment==null?0:3*(1-alignment);
    const score=timing+error+heading+(slow&&!atStart ? .7 : 0)+(arrival==null?1:0);
    const lineId=trip.views?.[index]?.[0]||group.id;
    const kind=trip.classes?.[index]||trip.kind;
    return {trip,kind,index,score,lineId,direction:String(trip.views?.[index]?.[1]||direction||'to-'+trip.destination)};
  }

  function rank(groups,minute,fix,pathFor){
    if(!usable(fix)||!Number.isFinite(minute))return [];
    const matches=[];
    for(const legs of nearby(groups,minute,fix.coords).values()){
      const path=pathFor(legs.values().next().value.entry.trip);
      if(!path)continue;
      let best;
      for(const leg of legs.values()){
        const item=candidate(leg,path,minute,fix);
        if(item&&(!best||item.score<best.score))best=item;
      }
      if(best)matches.push(best);
    }
    const seen=new Set();
    return matches.sort((a,b)=>a.score-b.score).filter(({trip:t,index:i,kind})=>{
      const key=JSON.stringify([t.company,kind,t.name,t.number,t.destination,t.stops.slice(i).map(s=>[s[0],s[4]])]);
      if(seen.has(key))return false;
      seen.add(key);
      return true;
    }).slice(0,8);
  }
  window.RideMatch={clock,usable,rank};
})();
