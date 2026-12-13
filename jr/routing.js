// Interpret an imported local train using its ordered calls. No timetable is embedded.
(() => {
  'use strict';
  const ordinary=[
    'kagoshima','kagoshima-south','nippo','nagasaki','nagasaki-nagayo','sasebo','omura',
    'kyudai','hohi','kashii','chikuho','sasaguri','chikuhi','chikuhi-west','karatsu',
    'hitahiko','gotoji','misumi','hisatsu','kitto','miyazaki-airport','nichinan','ibusuki',
    'sanyo','line-99905','line-99919','line-99921'
  ];
  const combined=['fukuhoku','subway-chikuhi','sasebo-nagasaki','miyazaki-oita','hakata-takeo',
    'hakata-htb','hakata-hizenkashima','hakata-yufu','hakata-oita','aso','shimonoseki-hakata'];
  let routes,lines,departures;
  function init(){
    if(routes)return;
    routes=new Map((globalThis.Routes||globalThis.window?.Routes).map(r=>[r.id,r]));
    lines=new Map();departures=new Map();
    for(const id of [...ordinary,...combined]){
      const r=routes.get(id);
      if(!r)continue;
      const names=r.stations.map(s=>s[0]);
      const line={id,r,names,pos:new Map(names.map((n,i)=>[n,i]))};
      lines.set(id,line);
      if(!ordinary.includes(id))continue;
      for(const n of names){
        if(!departures.has(n))departures.set(n,[]);
        departures.get(n).push(line);
      }
    }
  }
  // Resolve shared tracks from the longest continuous stretch of station calls.
  // A non-stop leg should not be routed over an unrelated longer branch.
  function leg(names,i){
    let best=null,score=-Infinity;
    for(const route of departures.get(names[i])||[]){
      const p=route.pos;
      const a=p.get(names[i]),b=p.get(names[i+1]);
      if(b===undefined||a===b)continue;
      const dir=Math.sign(b-a);
      let left=i,right=i+1;
      while(left>0&&(p.get(names[left])-p.get(names[left-1]))*dir>0)left--;
      while(right+1<names.length&&(p.get(names[right+1])-p.get(names[right]))*dir>0)right++;
      const weight=right-left-Math.abs(b-a)*names.length;
      if(weight>score){score=weight;best={route,dir,a,b}}
    }
    return best;
  }
  // Only accept a through path if it has the same intermediate stations too.
  function match(r,names){
    if(!r||names.length<2)return;
    const i=r.pos.get(names[0]),sign=Math.sign(r.pos.get(names[1])-i);
    if(sign&&names.every((n,k)=>r.names[i+k*sign]===n))return sign;
  }
  const localExceptions=new Set(['バルーンさが','竜ヶ水','仙巌園','青井岳','九郎原']);
  const kagoshimaLocal=new Set(('九州工大前 枝光 陣原 水巻 遠賀川 教育大前 東福間 千鳥 ししぶ 新宮中央 九産大前 箱崎 '+
    '笹原 水城 都府楼南 天拝山 けやき台 弥生が丘 田代 肥前旭 西牟田 南瀬高 渡瀬 吉野 銀水 南荒尾').split(' '));
  function service(code,names,skips){
    // The source has no reliable class field. Passing one of the optional
    // stops is not sufficient evidence of rapid service.
    const text=String(code||'');
    const name=text.includes('なのはな')?'なのはな':text.includes('シーサイドライナー')?'シーサイドライナー':
      /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}Ａ-ＺA-Zー・ ]{1,30}号$/u.test(text)?text:'';
    let kind='普通';
    if(name==='シーサイドライナー')kind=names.includes('小串郷')?'区快':'快速';
    else if(skips.size||name==='なのはな'||name==='日南マリーン号'){
      kind='快速';
      if(skips.has('kagoshima')&&names.some(n=>kagoshimaLocal.has(n)))kind='区快';
    }
    return {name,kind};
  }
  function describe(t){
    const names=t.stops.map(s=>s[0]),full=[names[0]],skips=new Set();
    const views=[],aliases=[];
    for(let i=0;i<names.length-1;i++){
      const dest=names[i+1],seg=leg(names,i);
      if(!seg){
        const route=departures.get(names[i])?.[0];
        views.push([route?.id||'',1]);full.push(dest);continue;
      }
      const {route,dir,a,b}=seg;
      views.push([route.id,dir]);
      for(let k=a+dir;k!==b;k+=dir){
        full.push(route.names[k]);
        if(!localExceptions.has(route.names[k]))skips.add(route.id);
      }
      full.push(dest);
      if(route.id==='sasaguri'||route.id==='chikuho'){
        const p=lines.get('fukuhoku')?.pos;
        if(p?.has(names[i])&&p.has(dest))aliases[i]=['fukuhoku',Math.sign(p.get(dest)-p.get(names[i]))];
      }
    }
    let routeId=views[0]?.[0]||'',direction=0;
    for(const id of [routeId,...combined,...new Set(views.map(v=>v[0]))]){
      const dir=match(lines.get(id),full);
      if(dir){routeId=id;direction=dir;break}
    }
    // A direction of zero means no single built-in route spans this train.
    if(!direction&&!routes.get(routeId)?.company.includes('JR')){
      routeId=views.find(([id])=>routes.get(id)?.company.includes('JR'))?.[0]||routeId;
    }
    if(aliases.length)for(let i=0;i<aliases.length;i++){
      if(aliases[i]?.[0]===routeId)aliases[i]=null;
    }
    return {routeId,direction,views,aliases,...service(t.code,names,skips)};
  }
  function prepare(rows){
    init();
    return rows.map(t=>({...t,...describe(t)}));
  }
  function calling(t){
    init();
    const line=lines.get(t.routeId);
    if(line&&t.direction){
      const indices=t.stops.map(s=>line.pos.get(s[0]));
      if(indices.every((k,i)=>k!==undefined&&(!i||(k-indices[i-1])*t.direction>0))){
        return {r:line.r,indices,sign:t.direction};
      }
    }
    // Build a forward copy only for the selected through train. Keep shape
    // points and intermediate stations even when they are not calls.
    const stations=[],segments=[],labels=[],indices=[0];
    for(let i=0;i<t.stops.length-1;i++){
      const x=t.stops[i],y=t.stops[i+1],r=lines.get(t.views[i]?.[0]);
      const a=r?.pos.get(x[0]),b=r?.pos.get(y[0]);
      if(!i)stations.push(r?.r.stations[a]||[...x.slice(0,3),'']);
      if(a===undefined||b===undefined||a===b){
        stations.push([...y.slice(0,3),'']);segments.push([]);labels.push(r?.r.name||'JR');
      }else{
        const d=Math.sign(b-a);
        for(let j=a;j!==b;j+=d){
          const k=Math.min(j,j+d),part=r.r.segments?.[k]||[];
          stations.push(r.r.stations[j+d]);segments.push(d>0?part:part.slice().reverse());
          labels.push(r.r.name);
        }
      }
      indices.push(stations.length-1);
    }
    return {r:{id:'local-'+t.routeId,company:'JR九州',name:line?.r.name||'JR',stations,segments,lines:labels},indices,sign:1};
  }
  function normalize(data){
    // The date of an overnight train belongs to the previous service day.
    for(const t of data.trips)if(t.stops[0][4]<180){
      t.dates=t.dates.slice(1)+'0';
      for(const stop of t.stops)for(const col of [3,4])if(stop[col]!==null)stop[col]+=1440;
    }
    // Some versions provide the same train under more than one ID.
    // Never combine truncated and through services or different call times.
    const unique=new Map();
    for(const t of prepare(data.trips)){
      const key=JSON.stringify([t.kind,t.name,t.stops]);
      const existing=unique.get(key);
      if(!existing){unique.set(key,t);continue}
      if(existing.dates!==t.dates)existing.dates=Array.from(t.dates,(v,i)=>v==='1'?'1':existing.dates[i]).join('');
    }
    data.trips=[...unique.values()];
    return data;
  }
  globalThis.LocalRouting={prepare,calling,normalize};
})();
