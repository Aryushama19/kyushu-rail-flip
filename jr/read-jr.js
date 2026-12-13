// Browser-only adapter for the jr-gtfs nationwide export (original or
// Transitous-processed). No network, no file extraction and no persistent state.
(() => {
  'use strict';
  const MiB=1024*1024;
  const limits={feed_info:1,stops:8,routes:32,trips:32,stop_times:280,calendar_dates:400};
  const fail=s=>{throw new Error(s)};
  const invalid=()=>fail('全国鉄道用の jr-gtfs 形式に対応しています。ファイルと配信元を確認してください。');
  const broken=()=>fail('ZIPが破損しているか、標準のZIP形式ではありません。');
  const excessive=()=>fail('ファイルの大きさ、行数または運行期間が上限を超えています。');
  const crcTable=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;
    return n;
  });
  const view=async blob=>new DataView(await blob.arrayBuffer());
  async function archive(file){
    if(!file||!Number.isSafeInteger(file.size)||file.size<22)broken();
    if(file.size>96*MiB)excessive();
    const tail=await view(file.slice(Math.max(0,file.size-65557)));
    let p=tail.byteLength-22;
    while(p>=0&&(tail.getUint32(p,true)!==0x06054b50||p+22+tail.getUint16(p+20,true)!==tail.byteLength))p--;
    if(p<0||tail.getUint32(p+4,true))broken();
    const count=tail.getUint16(p+10,true),size=tail.getUint32(p+12,true),start=tail.getUint32(p+16,true);
    if(count>64||size>131072||count!==tail.getUint16(p+8,true)||start+size>file.size-tail.byteLength+p)broken();
    const dir=await view(file.slice(start,start+size));
    const u16=i=>dir.getUint16(i,true),u32=i=>dir.getUint32(i,true);
    let at=0,total=0;
    const tables=new Map();
    for(let i=0;i<count;i++){
      const x=at;
      if(x+46>size||u32(x)!==0x02014b50)broken();
      const len=u16(x+28);
      at=x+46+len+u16(x+30)+u16(x+32);
      if(at>size)broken();
      const path=new TextDecoder().decode(new Uint8Array(dir.buffer,x+46,len));
      const table=/^([a-z_]+)\.txt$/.exec(path)?.[1];
      if(!Object.hasOwn(limits,table))continue;
      if(tables.has(table))broken();
      const local=u32(x+42),packed=u32(x+20),bytes=u32(x+24),method=u16(x+10);
      if(local+30>start||u16(x+8)&1||![0,8].includes(method))broken();
      if(bytes>limits[table]*MiB||(total+=bytes)>640*MiB)excessive();
      const header=await view(file.slice(local,local+30));
      if(header.getUint32(0,true)!==0x04034b50||header.getUint16(8,true)!==method||header.getUint16(6,true)&1)broken();
      const offset=local+30+header.getUint16(26,true)+header.getUint16(28,true);
      if(offset+packed>start)broken();
      tables.set(table,{blob:file.slice(offset,offset+packed),method,bytes,crc:u32(x+16)});
    }
    if(tables.size!==Object.keys(limits).length)invalid();
    return tables;
  }

  // This feed uses unquoted CSV with trip-ordered rows. Stream the two
  // nationwide tables; do not retain text or dates outside the selected area.
  async function rows(tables,key,fields,consume,notify){
    const t=tables.get(key);
    let stream=t.blob.stream();
    if(t.method===8){
      try{stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))}
      catch{fail('ZIPの展開に対応した最新のブラウザでお試しください。')}
    }
    const reader=stream.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let bytes=0,crc=-1,part='',columns,percent=-1,lines=0;
    while(true){
      let chunk;
      try{chunk=await reader.read()}catch{broken()}
      const {done,value}=chunk;
      if(!done){
        bytes+=value.byteLength;
        if(bytes>t.bytes){await reader.cancel();broken()}
        for(let j=0;j<value.length;j++)crc=crcTable[(crc^value[j])&255]^(crc>>>8);
      }
      let text;
      try{text=part+decoder.decode(value,{stream:!done})+(done?'\n':'')}catch{invalid()}
      let pos=0,end;
      while((end=text.indexOf('\n',pos))>=0){
        if(end-pos>4096||++lines>23000000)excessive();
        const line=text.slice(pos,text.charCodeAt(end-1)===13?end-1:end);
        pos=end+1;
        if(!line)continue;
        if(!columns){
          const header=line.split(',');
          columns=fields.map(f=>header.indexOf(f));
          if(columns.includes(-1))invalid();
        }else consume(line,columns);
      }
      part=text.slice(pos);
      if(part.length>4096)excessive();
      if(notify&&t.bytes){
        const p=Math.floor(100*bytes/t.bytes);
        if(p>=percent+3||p===100&&percent<100){notify(p);percent=p}
      }
      if(done)break;
    }
    if(!columns||bytes!==t.bytes||((crc^-1)>>>0)!==t.crc)broken();
  }
  function date(s){
    if(!/^\d{8}$/.test(s))invalid();
    const d=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);
    if(!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)invalid();
    return d;
  }
  const minute=s=>{
    if(!/^\d\d:[0-5]\d:[0-5]\d$/.test(s)||+s.slice(0,2)>=48)invalid();
    return +s.slice(0,2)*60+Number(s.slice(3,5));
  };
  const names=new Set(['竜ケ水','蓮ケ池','万ケ塚','天ケ瀬','松ケ浦','吉野ケ里公園','旭ケ丘','宮ケ浜','柳ケ浦']);
  function stationName(s){
    const n=s.replace(/\([^)]+\)$/,'');
    return names.has(n)?n.replace('ケ','ヶ'):n;
  }
  function includesJR(route,stops){
    const has=name=>stops.some(s=>s[0]===name);
    // Include the connecting direction when it starts on the other operator.
    if(route.agency==='福岡市交通局')return has('下山門')||has('筑前前原')||has('唐津')||has('西唐津');
    if(route.agency==='南阿蘇鉄道')return has('肥後大津');
    if(has('彦山')||route.code.startsWith('ひこぼし'))return false;
    // JR is also used as agency_id for third-sector-only Orange Railway runs.
    if(has('上川内')||has('出水')||has('肥後高田'))return has('隈之城')||has('新八代');
    return true;
  }
  self.readJRFile=async(file,progress=()=>{})=>{
    progress('全国鉄道ファイルを確認中…');
    const tables=await archive(file);
    let start,end;
    await rows(tables,'feed_info',['feed_publisher_name','feed_start_date','feed_end_date'],(line,[n,a,b])=>{
      const f=line.split(',');
      if(f[n]!=='jr-gtfs'||start)invalid();
      start=date(f[a]);end=date(f[b]);
    });
    if(!start||!end||end<start)invalid();
    const first=Date.parse(start),span=(Date.parse(end)-first)/86400000+1;
    if(span>400)excessive();
    const days=new Map();
    for(let i=0;i<span;i++)days.set(new Date(first+i*86400000).toISOString().slice(0,10).replaceAll('-',''),i);
    const stations=new Map(),routes=new Map(),trips=new Map();
    await rows(tables,'stops',['stop_id','stop_name','stop_lat','stop_lon'],(line,[i,n,y,x])=>{
      const f=line.split(','),lat=+f[y],lon=+f[x];
      if(!f[n]||f[n].length>100||!f[i]||f[i].length>40||!Number.isFinite(lat+lon))invalid();
      if(stations.size>=30000)excessive();
      if(stations.has(f[i]))invalid();
      stations.set(f[i],[stationName(f[n]),lat,lon]);
    });
    await rows(tables,'routes',['route_id','route_short_name','route_type','agency_id'],(line,[i,n,t,a])=>{
      const f=line.split(',');
      if(f[t]!=='106'||!['JR','福岡市交通局','南阿蘇鉄道'].includes(f[a]))return;
      if(!/^[0-9a-zA-Z]{1,30}$/.test(f[i]||'')||!f[n]||f[n].length>150||routes.has(f[i]))invalid();
      if(routes.size>=180000)excessive();
      routes.set(f[i],{code:f[n],agency:f[a]});
    });
    // The national export gives each trip its own route and service.
    await rows(tables,'trips',['trip_id','route_id','service_id'],(line,[t,r,s])=>{
      const f=line.split(',');
      if(f[t]!==f[r]||f[t]!==f[s]||!f[t])invalid();
    });
    let current='',route,stops=[],valid=true,kyushu=false,sum=0;
    function finish(){
      if(!route||!valid||!kyushu||stops.length<2||!includesJR(route,stops))return;
      if(trips.has(current))invalid();
      if(trips.size>=15000||(sum+=stops.length)>180000)excessive();
      trips.set(current,{id:current,code:route.code,stops,dates:new Uint8Array(span)});
    }
    await rows(tables,'stop_times',['trip_id','stop_id','arrival_time','departure_time','stop_sequence'],(line,[i,n,a,d,q])=>{
      if(i!==0)invalid();
      const id=line.slice(0,line.indexOf(','));
      if(id!==current){
        finish();
        current=id;route=routes.get(id);stops=[];valid=true;kyushu=false;
      }
      if(!route||!valid)return;
      const f=line.split(','),station=stations.get(f[n]);
      if(!station)invalid();
      const [,lat,lon]=station;
      // All stops must be in Kyushu, with Shimonoseki allowed for through trains.
      if(lon<129||lon>132.1||lat<30.95||lat>33.97||lat>33.8&&lon>131.05){valid=false;return}
      if(lat<33.9455)kyushu=true;
      const arrival=minute(f[a]),departure=minute(f[d]);
      if(stops.length>=300)excessive();
      if(+f[q]!==stops.length||arrival>departure||(stops.length&&arrival<stops.at(-1)[4]))invalid();
      stops.push([...station,arrival,departure]);
    },p=>progress('九州の停車駅を抽出中　'+p+'%'));
    finish();
    if(!trips.size)invalid();
    routes.clear();stations.clear();
    let prev='',selected;
    await rows(tables,'calendar_dates',['service_id','date','exception_type'],(line,[i,d,k])=>{
      if(i!==0)invalid();
      const id=line.slice(0,line.indexOf(','));
      if(id!==prev){prev=id;selected=trips.get(id)}
      if(!selected)return;
      const f=line.split(','),day=days.get(f[d]);
      if(day===undefined||(f[k]!=='1'&&f[k]!=='2'))invalid();
      selected.dates[day]=f[k]==='1'?1:0;
    },p=>progress('平日・土休日の運行日を照合中　'+p+'%'));
    const result=[];
    for(const trip of trips.values()){
      if(!trip.dates.includes(1))continue;
      trip.dates=trip.dates.join('');
      result.push(trip);
    }
    if(!result.length)invalid();
    return {start,end,trips:result};
  };
})();
