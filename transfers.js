// Physical interchanges and the onboard display. Departure candidates come from onward.js.
// Station and line sources (CC BY 4.0) are listed in tools/SOURCES.md.
(() => {
  'use strict';
  const links={
    '西鉄千早':'千早','西鉄香椎':'香椎','西鉄小郡':'小郡','西鉄福岡（天神）':'天神','天神南':'天神',
    '九州鉄道記念館':'門司港','企救丘':'志井公園','紫':'二日市','朝倉街道':'天拝山',
    '純心学園前':'郡元','脇田':'宇宿','西浦上':'住吉'
  };
  const area=n=>Object.hasOwn(links,n)?links[n]:n.replace(/駅前$/,'');
  // The same name can be several kilometres apart, even in the same city.
  function together(a,b){
    const limit=area(a[0])==='天神' ? .52 : .32;
    return 111.2*Math.hypot(a[1]-b[1],(a[2]-b[2])*Math.cos(a[1]*Math.PI/180))<=limit;
  }
  const key=n=>n.normalize('NFKC').replace(/\(.*\)$/,'').replace(/^JR|^福岡市地下鉄/,'');
  const short={
    '篠栗線':'福北ゆたか線','北九州高速鉄道':'北九州モノレール',
    '肥薩おれんじ鉄道線':'肥薩おれんじ鉄道','松浦鉄道西九州線':'松浦鉄道',
    '平成筑豊鉄道門司港レトロ観光線':'門司港レトロ観光線','甘木鉄道甘木線':'甘木鉄道',
    '南阿蘇鉄道高森線':'南阿蘇鉄道','空港線':'地下鉄空港線','七隈線':'地下鉄七隈線','箱崎線':'地下鉄箱崎線'
  };
  const label=n=>short[n]||n;
  const places=new Map();
  for(const route of [...window.Routes,window.JRTokaido].filter(Boolean)){
    // Only physical lines. A joined journey is not a separate transfer.
    if(route.name.includes('・')||route.id==='fukuhoku')continue;
    const name=key(route.name);
    route.stations.forEach((station,i,all)=>{
      const id=area(station[0]);
      const neighbors=[all[i-1]?.[0],all[i+1]?.[0]].filter(Boolean).sort().join('|');
      if(!places.has(id))places.set(id,[]);
      places.get(id).push({station,name,neighbors});
    });
  }
  // Selected lines beyond the Kyushu network, from the station_database
  // station groups for the Sanyo and Tokaido Shinkansen. Use short sign names.
  const east={
    '新下関':'山陽本線','新山口':'山陽本線 山口線 宇部線','徳山':'山陽本線 岩徳線',
    '広島':'山陽本線 芸備線 呉線 可部線','三原':'山陽本線 呉線','福山':'山陽本線 福塩線',
    '新倉敷':'山陽本線','岡山':'山陽本線 赤穂線 伯備線 宇野線 吉備線 津山線',
    '相生':'山陽本線 赤穂線','姫路':'山陽本線 姫新線 播但線','西明石':'JR神戸線',
    '新神戸':'地下鉄西神・山手線 北神線','新大阪':'JR京都線 おおさか東線 地下鉄御堂筋線',
    '京都':'JR京都線 琵琶湖線 湖西線 嵯峨野線 奈良線 近鉄京都線 地下鉄烏丸線',
    '米原':'東海道本線 北陸本線 近江鉄道','名古屋':'東海道本線 中央本線 関西本線 あおなみ線 地下鉄東山線 地下鉄桜通線',
    '三河安城':'東海道本線','豊橋':'東海道本線 飯田線 名鉄名古屋本線','浜松':'東海道本線',
    '掛川':'東海道本線 天竜浜名湖鉄道','静岡':'東海道本線','三島':'東海道本線 伊豆箱根鉄道',
    '熱海':'東海道本線 伊東線','小田原':'東海道本線 小田急線 大雄山線 箱根登山電車',
    '新横浜':'横浜線 東急新横浜線 相鉄新横浜線 地下鉄ブルーライン',
    '品川':'山手線 京浜東北線 東海道線 横須賀線 京急線',
    '東京':'東北新幹線 上越新幹線 山手線 中央線 京浜東北線 東海道線 横須賀線 総武快速線 京葉線 地下鉄丸ノ内線'
  };
  function connections(station,lines){
    const riding=new Set(lines.filter(Boolean).map(key));
    if(riding.has('福北ゆたか線')){
      riding.add('篠栗線');riding.add('筑豊本線');
    }
    const nearby=(places.get(area(station[0]))||[]).filter(s=>together(station,s.station));
    // Don't announce a change at every stop on shared tracks. At a junction
    // (e.g. 唐津) the same line can have more than one pair of neighbours.
    const sameTrack=new Set();
    for(const name of riding){
      const paths=new Set(nearby.filter(s=>s.name===name).map(s=>s.neighbors));
      if(paths.size===1)sameTrack.add([...paths][0]);
    }
    const result=new Set();
    for(const s of nearby){
      if(riding.has(s.name))continue;
      if(sameTrack.has(s.neighbors)&&(s.neighbors.includes('|')||/市電|電軌/.test(s.name)))continue;
      result.add(label(s.name));
    }
    if(riding.has('福北ゆたか線')&&nearby.some(s=>s.name==='筑豊本線')){
      if(station[0]==='折尾')result.add('若松線');
      if(station[0]==='桂川')result.add('原田線');
    }
    if(nearby.some(s=>s.name==='山陽新幹線'||s.name==='東海道新幹線')){
      for(const name of east[station[0]]?.split(' ')||[])if(!riding.has(key(name)))result.add(name);
    }
    return [...result];
  }

  const colors={
    '九州新幹線':'#ad304b','西九州新幹線':'#ae2836','山陽新幹線':'#1467ac','東海道新幹線':'#d96a15',
    '鹿児島本線':'#c33736','日豊本線':'#226ab0','福北ゆたか線':'#ca8b12','博多南線':'#256aab',
    '豊肥本線':'#b54423','三角線':'#297aa4','地下鉄空港線':'#d46323','地下鉄七隈線':'#138755',
    '地下鉄箱崎線':'#2867a5','北九州モノレール':'#047aad','久大本線':'#318054','長崎本線':'#2878be'
  };
  function color(name){
    return colors[name]||(/市電|電軌/.test(name)?'#16856c':/鉄道|西鉄/.test(name)?'#73559a':'#325b83');
  }

  function create(){
    const panel=document.getElementById('transferPanel');
    const station=document.getElementById('transferAt'),lines=document.getElementById('transferLines');
    const roman=document.getElementById('transferRoman');
    const next=document.getElementById('transferPages'),dots=document.getElementById('transferDots');
    const hide=document.getElementById('hideTransfer');
    const services=document.getElementById('transferServices');
    const title=document.getElementById('transferTitle'),sub=document.getElementById('transferSub');
    let current=null,dismissed=null,timer=null,page=0,pages=[],generation=0,refresh=null,manual=false;
    let reload=null;
    function close(){
      clearInterval(timer);
      clearInterval(refresh);generation++;
      reload=null;current=null;
      panel.inert=true;
      panel.setAttribute('aria-hidden','true');
      panel.classList.remove('visible');
    }
    // Both rows stay in view on every page. Page turns change only the
    // contents of the rows, never between a line-only and a train-only page.
    function layout(names,trains){
      const groups=[];
      for(let i=0;i<names.length;){
        let size=trains.length?2:4;
        if(trains.length&&names[i+1]&&names[i].length+names[i+1].length>13)size=1;
        groups.push(names.slice(i,i+size));
        i+=size;
      }
      if(!groups.length)return trains.length?[{names:[],trains}]:[];
      return Array.from({length:Math.max(groups.length,trains.length)},(_,i)=>({
        names:groups[i%groups.length],
        trains:trains.length?[trains[i%trains.length]]:[]
      }));
    }
    function render(){
      const {names,trains}=pages[page],count=pages.length;
      const combined=!!(names.length&&trains.length);
      title.textContent=combined?'乗換・乗継':names.length?'乗換案内':'乗継案内';
      sub.textContent=combined?'':names.length?'Transfers':'Trains';
      panel.setAttribute('aria-label',station.textContent+'の'+title.textContent);
      next.classList.toggle('combined',combined);
      lines.hidden=!names.length;services.hidden=!trains.length;
      next.disabled=count<2;
      if(dots.children.length!==(next.disabled?0:count)){
        dots.replaceChildren(...(next.disabled?[]:Array.from({length:count},()=>document.createElement('i'))));
      }
      for(const [i,dot] of [...dots.children].entries())dot.classList.toggle('active',i===page);
      const text=[...names,...trains.map(t=>t.time+'発 '+t.kind+' '+t.service+' '+t.destination+'行 乗継'+t.wait+'分')].join('、');
      next.setAttribute('aria-label',text+(count>1?'。次のページを表示 '+(page+1)+'/'+count:''));
      services.replaceChildren(...trains.map(t=>{
        const row=document.createElement('span');
        row.dataset.kind=t.kind;
        row.classList.toggle('sameMinute',t.wait===0);
        row.style.setProperty('--dest-size',Math.max(3.5,Math.min(7,t.destination.length+1.4))+'em');
        row.innerHTML='<strong></strong><b></b><span></span><em></em><small></small>';
        [t.time,t.kind,t.service,t.destination+' 行',t.wait+'分'].forEach((v,i)=>row.children[i].textContent=v);
        return row;
      }));
      if(!names.length){lines.replaceChildren();return}
      const cols=names.length===1||names.length===2&&names.join('').length>13?1:2;
      const lengths=Array(cols).fill(0);
      const chips=names.map((name,i)=>{
        const chip=document.createElement('span');
        chip.style.setProperty('--route-color',color(name));
        const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
        const use=document.createElementNS(icon.namespaceURI,'use');
        use.setAttribute('href','#rail');
        icon.setAttribute('aria-hidden','true');
        icon.append(use);
        chip.append(icon,name);
        const width=name.length-(name.match(/[A-Z0-9]/g)||[]).length*.35;
        lengths[i%cols]=Math.max(lengths[i%cols],width);
        return chip;
      });
      lines.style.setProperty('--letters',lengths.reduce((a,b)=>a+b));
      lines.style.setProperty('--columns',cols);
      lines.classList.toggle('twoRows',names.length>cols);
      lines.replaceChildren(...chips);
    }
    function advance(){page=(page+1)%pages.length;render()}
    next.onclick=()=>{manual=true;clearInterval(timer);advance()};
    hide.onclick=()=>{dismissed=current;close()};
    function show(index,point,names,context){
      current=index;
      const name=point[0];
      station.textContent=name;
      const reading=Board.reading(name,point[3]);
      roman.textContent=reading;
      roman.hidden=!reading||reading.length>20;
      roman.classList.toggle('long',name.length*2.6+reading.length>16);
      roman.style.setProperty('--letters',Math.max(1,reading.length));
      station.style.setProperty('--chars',name.length);
      manual=false;page=0;pages=layout(names,[]);
      function display(){
        clearInterval(timer);
        if(!pages.length){
          services.replaceChildren();
          services.hidden=true;
          panel.inert=true;panel.setAttribute('aria-hidden','true');panel.classList.remove('visible');
          return;
        }
        if(page>=pages.length)page=0;
        render();
        if(!manual&&!next.disabled)timer=setInterval(advance,4000);
        panel.inert=false;panel.setAttribute('aria-hidden','false');
        panel.classList.add('visible');
      }
      if(pages.length)display();
      if(!context)return;
      async function updateTrains(restart=false){
        const id=++generation;
        const results=await Onward.board(context()).catch(()=>[]);
        if(generation!==id)return;
        if(restart)page=0;
        pages=layout(names,results);
        display();
      }
      reload=()=>updateTrains(true);
      updateTrains();
      if(context().gps)refresh=setInterval(updateTrains,30000);
    }
    return {
      reset(){close();dismissed=null},
      refresh(){reload?.()},
      update(state,unknown,route,stops,lineAt,through,connectionContext){
        const i=stops[state.next];
        // Latch the approach through braking and dwell, even if the
        // speed-dependent warning distance shrinks while the train slows.
        if(current!==null&&(current!==i||unknown))close();
        if(unknown||!i||current===i||dismissed===i||!(state.soon||state.at))return;
        const riding=[lineAt(i-1),route.name];
        if(i<route.stations.length-1)riding.push(lineAt(i));
        else if(through&&route.stations[i][0]==='姪浜')riding.push('筑肥線');
        const names=connections(route.stations[i],riding);
        const context=connectionContext&&(()=>connectionContext(state.next));
        const trip=state.terminal&&!through&&context?.().journey;
        if(names.length||trip&&(trip.schedule||trip.name&&trip.number))show(i,route.stations[i],names,context);
        else current=i;
      }
    };
  }
  window.Transfers={connections,create,area,together,line:n=>label(key(n))};
})();
