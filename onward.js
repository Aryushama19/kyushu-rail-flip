// Connections use the same service dates, station-specific classes and
// 24:xx times as the station timetable. No position is sent to a server.
(() => {
  'use strict';
  const pad=n=>String(n).padStart(2,'0');
  const hm=m=>pad(Math.floor(m/60))+':'+pad(m%60);
  const service=t=>[t.name,t.number?t.number+'号':''].join('');
  const minimum=ctx=>ctx.point[0]==='武雄温泉'?3:5;
  const preferences=new WeakMap();
  const $=id=>document.getElementById(id);
  let cache;

  function prepare(groups){
    const byStation=new Map(),named=new Map();
    for(const group of groups)for(const [name,entries] of group.entries){
      const area=Transfers.area(name);
      if(!byStation.has(area))byStation.set(area,[]);
      byStation.get(area).push({group,entries});
      for(const {trip:t} of entries){
        if(t.name&&t.number)named.set(service(t),t);
      }
    }
    return {byStation,named};
  }
  async function timetable(ctx){
    await RideSchedule.ready();
    const clock=RideMatch.clock(Date.now());
    const date=ctx.gps?clock.date:ctx.journey.date||clock.date;
    if(!cache||cache.date!==date||cache.revision!==RideSchedule.revision){
      cache={date,revision:RideSchedule.revision,...prepare(RideSchedule.catalogue(date))};
    }
    return {data:cache,clock};
  }
  function reference(ctx,data,clock){
    const {journey:j,point,index,gps}=ctx;
    let source=j.schedule, pair=source?.times[index];
    // Also recover the named demo and previously saved, numbered trains.
    if(!source&&j.name&&j.number){
      const t=data.named.get(service(j));
      const at=t?.stops.findIndex(s=>s[0]===point[0]&&Transfers.together(point,s));
      if(at>0&&t.stops.slice(0,at).some(s=>s[0]===ctx.previous[0])){
        source=t;pair=t.stops[at].slice(3);
      }
    }
    const scheduled=(!gps||!j.date||j.date===clock.date)?pair?.[0]??pair?.[1]:null;
    let minute=scheduled,reason=pair?.[0]!=null?'着予定':'発時刻基準';
    if(!Number.isFinite(scheduled)||gps&&scheduled<Math.floor(clock.minute)){
      const travel=gps&&ctx.speed>15&&ctx.remaining<=3.5?Math.ceil(ctx.remaining*60/ctx.speed):0;
      minute=Math.floor(clock.minute)+travel;
      reason=travel?'速度から推定':'現在時刻基準';
    }
    return {minute,reason,source,arrival:minute===scheduled&&pair?.[0]!=null&&!source?.estimated};
  }
  function backwards(ctx,group,entry){
    const stops=group.route.stations;
    const where=n=>stops.findIndex(s=>s[0]===n);
    const at=where(ctx.point[0]),back=where(ctx.before[0]);
    if(at>=0&&back>=0&&entry.direction)return Math.sign(back-at)===entry.direction;
    const next=entry.trip.stops[entry.index+1][0];
    return next===ctx.before[0]||next===ctx.previous[0];
  }
  function candidates(ctx,data,ref,gap){
    const {point,incoming,outgoing}=ctx;
    const riding=new Set([incoming,outgoing].filter(Boolean).map(Transfers.line));
    const found=new Map();
    // A single through train may be listed under several line names.
    // Prefer its actual line at this boarding stop.
    for(const {group,entries} of data.byStation.get(Transfers.area(point[0]))||[]){
      for(const entry of entries){
        const {trip:t,index:i,time}=entry,s=t.stops[i],wait=time-ref.minute;
        const walk=s[0]!==point[0];
        if(!Number.isFinite(time)||wait<gap||wait>120||!t.stops[i+1]||!Transfers.together(point,s))continue;
        // Never infer a same-minute interchange from a walk or a frequency estimate.
        if(wait===0&&(walk||t.estimated))continue;
        if(ref.source&&ref.source.id===t.id&&ref.source.routeId===t.routeId)continue;
        if(!ref.source&&ctx.journey.number&&service(t)===service(ctx.journey))continue;
        const line=Transfers.line(group.imported?t.line:group.route.name);
        const priority=group.id===t.views?.[i]?.[0]?3:group.route.name.includes('・')?0:group.id===t.routeId?2:1;
        const prior=found.get(t.stops);
        if(prior&&(prior.index<i||prior.index===i&&prior.priority>=priority))continue;
        const same=riding.has(line)||group.id===ctx.journey.tripRouteId;
        found.set(t.stops,{entry,index:i,priority,group,line,walk,same,wait,
          reverse:same&&backwards(ctx,group,entry),station:s[0]});
      }
    }
    return [...found.values()].filter(r=>!r.reverse).sort((a,b)=>a.wait-b.wait||a.walk-b.walk||b.same-a.same);
  }
  function search(ctx,data,ref){
    const rows=candidates(ctx,data,ref,0);
    // A same-line continuation can leave in the very minute the train arrives.
    // Do not lower the normal buffer for unrelated platforms or estimated times.
    const isContinuation=r=>ctx.terminal&&ref.arrival&&r.same&&!r.walk&&!r.entry.trip.estimated;
    const normal=minimum(ctx),gap=preferences.get(ctx.journey);
    const auto=Math.min(normal,rows.find(isContinuation)?.wait??normal);
    return {auto,rows:rows.filter(r=>gap!=null?r.wait>=gap:r.wait>=normal||isContinuation(r))};
  }
  function preview(ctx,rows){
    // Keep the compact board focused on rail connections. A change of
    // boarding stop needs the full name and walking note in the list.
    const options=rows.filter(r=>!r.walk&&(!r.same||ctx.terminal||r.wait===0)&&!r.entry.trip.estimated);
    const first=options[0];
    if(!first)return [];
    // Keep the earliest departure, but also show a connecting limited express
    // (e.g. Sonic / Nichirin at Oita) if a local train leaves just before it.
    const express=ctx.terminal&&ctx.journey.kind==='特急'&&
      options.find(r=>r.same&&r.entry.trip.kind==='特急'&&r.wait<=15);
    const second=express&&express!==first?express:
      options.find(r=>r.line!==first.line)||options.find(r=>r.entry.trip.destination!==first.entry.trip.destination)||options[1];
    return [first,second].filter(Boolean).map(({entry:{time,trip:t},line,wait})=>({
      time:hm(time),kind:t.kind,service:service(t)||line,destination:t.destination,wait
    }));
  }
  async function board(ctx){
    const {data,clock}=await timetable(ctx);
    const ref=reference(ctx,data,clock);
    return preview(ctx,search(ctx,data,ref).rows);
  }

  function row(r,show){
    const {entry:{time,trip:t},line,same,wait,walk,station}=r;
    const button=document.createElement('button');
    button.type='button';button.className='connectionRow';button.dataset.kind=t.kind;
    button.innerHTML='<span class="connTime"><strong></strong><small></small></span>'+
      '<span class="connTrain"><span><b></b><span></span></span><strong></strong></span>'+
      '<svg aria-hidden="true"><use href="#down"/></svg>';
    const [stamp,info]=button.children;
    stamp.firstChild.textContent=hm(time);
    button.classList.toggle('sameMinute',wait===0);
    stamp.lastChild.textContent=wait===0?'0分':wait+'分後';
    info.firstChild.firstChild.textContent=t.kind;
    const route=info.firstChild.lastChild;
    route.textContent=line;
    const extra=[same?'同じ路線':'',walk?station+'発':'',t.estimated?'時刻は目安':''].filter(Boolean).join(' · ');
    if(extra){
      const note=document.createElement('small');
      note.textContent=extra;
      route.append(note);
    }
    info.lastChild.textContent=[service(t),t.destination+' 行'].filter(Boolean).join('　');
    button.onclick=show;
    return button;
  }

  function open(stops,onGapChange){
    let pos=0,chosenLine='',custom=null;
    const journey=stops[0].journey;
    function show(scroll=0){
      present('乗継案内',`<section id="connectionSheet">
        <div class="connControls">
          <label>乗継駅<select id="connStation"></select></label>
          <label>乗継時間<select id="connGap"></select></label>
        </div>
        <div class="connClock"><span id="connDate"></span><label><span id="connBasis"></span><span class="connTimeEdit"><strong id="connHM"></strong><svg aria-hidden="true"><use href="#clock"/></svg><input type="time" id="connTime" aria-label="乗継の基準時刻"></span></label></div>
        <select id="connLine" aria-label="乗継先の路線" hidden></select>
        <p id="connNote" role="status"></p>
        <div id="connList"></div>
        <p>収録時刻表に基づく候補です。遅れ・運休やホーム間の移動時間は反映しません。駅名が異なる場合は徒歩移動にご注意ください。</p>
        <button id="connTimetable" class="wide">この駅の時刻表</button>
      </section>`);
      const station=$('connStation'),min=$('connGap'),line=$('connLine'),time=$('connTime'),note=$('connNote'),list=$('connList');
      stops.forEach(({point},i)=>station.add(new Option(point[0],i)));
      station.value=String(pos);
      min.add(new Option('自動','auto'));
      for(const n of [0,1,2,3,5,10,15,20,30])min.add(new Option(n+'分以上',n));
      min.value=String(preferences.get(journey)??'auto');
      let request=0;
      async function draw(top=0){
        const ctx=stops[pos],id=++request;
        list.replaceChildren();note.textContent='時刻表を確認しています…';
        $('connTimetable').onclick=()=>{
          const r=Routes.find(r=>r.name===ctx.incoming&&r.stations.some(s=>s[0]===ctx.point[0]));
          openTimetable(r?.id||ctx.journey.tripRouteId||ctx.journey.id,ctx.point[0],'',ctx.gps?'':ctx.journey.date);
        };
        try{
          const {data,clock}=await timetable(ctx);
          if(id!==request||!list.isConnected||!$('modal').open)return;
          const ref=reference(ctx,data,clock);
          if(custom!==null){ref.minute=custom;ref.reason='指定時刻';ref.arrival=false}
          const dt=new Date(data.date+'T00:00Z');
          $('connDate').textContent=(dt.getUTCMonth()+1)+'月'+dt.getUTCDate()+'日（'+'日月火水木金土'[dt.getUTCDay()]+'）';
          $('connBasis').textContent=(ref.minute>=1440?'翌日 ':'')+ref.reason;
          time.value=hm(ref.minute%1440);
          $('connHM').textContent=time.value;
          const {rows,auto}=search(ctx,data,ref);
          min.options[0].textContent='自動・'+auto+'分';
          const lines=[...new Set(rows.map(r=>r.line))];
          line.replaceChildren(new Option('すべての路線',''));
          for(const name of lines)line.add(new Option(name,name));
          if(!lines.includes(chosenLine))chosenLine='';
          line.value=chosenLine;line.hidden=lines.length<2;
          const filtered=rows.filter(r=>!chosenLine||r.line===chosenLine);
          note.textContent=filtered.length?'時刻表の候補　'+filtered.length+'本（2時間以内）':'条件に合う列車が2時間以内の収録時刻表にありません。';
          if(filtered.some(r=>r.wait===0))note.textContent+='　0分は基準時刻と同じ分の発車です。接続は駅でご確認ください。';
          if(typeof JRLocal!=='undefined'&&!JRLocal.status(data.date))note.textContent+='　JRの普通・快速は一部のみです。';
          const items=document.createDocumentFragment();
          for(const r of filtered)items.append(row(r,()=>{
            const y=$('body').scrollTop;
            RideSchedule.showConnection(r.entry,r.group.id,data.date,()=>show(y));
          }));
          list.append(items);
          $('body').scrollTop=top;
        }catch{
          if(id===request&&list.isConnected)note.textContent='時刻表を読み込めませんでした。駅別時刻表からも確認できます。';
        }
      }
      station.onchange=()=>{pos=+station.value;custom=null;chosenLine='';draw()};
      min.onchange=()=>{
        if(min.value==='auto')preferences.delete(journey);
        else preferences.set(journey,+min.value);
        onGapChange?.();
        draw();
      };
      line.onchange=()=>{chosenLine=line.value;draw()};
      time.onchange=()=>{
        const value=time.valueAsNumber/60000;
        custom=Number.isFinite(value)?value+(value<180?1440:0):null;
        draw();
      };
      draw(scroll);
    }
    show();
  }
  window.Onward={open,board,prepare,reference,candidates,search,preview};
})();
