// GTFS Schedule (https://gtfs.org/documentation/schedule/reference/).
// Browser-only reader. The selected file stays on the device.
(() => {
  'use strict';
  const MB = 1024 * 1024;
  const MAX_TRIPS = 40000, MAX_STOPS = 500000;
  const tables = new Set(['agency', 'calendar', 'calendar_dates', 'routes', 'stops', 'trips', 'stop_times', 'frequencies']);
  const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const fail = msg => { throw new Error(msg) };
  const large = () => fail('ダイヤのデータ量が上限を超えています。事業者別などに分かれたファイルをご利用ください。');
  const badZip = () => fail('ZIPが破損しているか、対応していないZIP形式です。');
  const crcTable = Uint32Array.from({length:256}, (_, n) => {
    for (let i=0; i<8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function checksum(bytes) {
    let c = -1;
    for (let i=0; i<bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  // Read only the named tables. No files are extracted to the filesystem.
  async function zip(file) {
    if (!file || !Number.isFinite(file.size) || file.size < 22) badZip();
    if (file.size > 32 * MB) fail('32 MB以下のGTFSのZIPファイルを選んでください。');
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()) } catch { fail('ファイルを読み取れません。') }
    const view = new DataView(bytes.buffer);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    let e = bytes.length-22;
    while (e >= Math.max(0,bytes.length-65557) && (u32(e)!==0x06054b50 || e+22+u16(e+20)!==bytes.length)) e--;
    if (e<Math.max(0,bytes.length-65557) || u16(e+4) || u16(e+6) || u16(e+8)!==u16(e+10)) badZip();
    const count = u16(e+10), start = u32(e+16);
    if (count>4096 || start+u32(e+12)>e) badZip();
    const entries = new Map();
    let pos=start, total=0;
    for (let i=0; i<count; i++) {
      if (pos+46>e || u32(pos)!==0x02014b50) badZip();
      const p = pos, len = u16(p+28);
      pos += 46+len+u16(p+30)+u16(p+32);
      if (pos>e) badZip();
      const path = new TextDecoder().decode(bytes.subarray(p+46,p+46+len)).replace(/\\/g,'/');
      if (path.startsWith('__MACOSX/')) continue;
      const name = path.split('/').pop().toLowerCase();
      const table = name.slice(0,-4);
      if (!name.endsWith('.txt') || !tables.has(table)) continue;
      if (entries.has(table)) fail(name+' が複数あります。1つのフィードのみ選んでください。');
      const method=u16(p+10), crc=u32(p+16), size=u32(p+24), packed=u32(p+20), local=u32(p+42);
      if (u16(p+8)&1 || (method!==0 && method!==8)) fail('パスワードなしの標準的なZIPを選んでください。');
      if (size>64*MB || (total+=size)>96*MB) large();
      if (local+30>start || u32(local)!==0x04034b50 || u16(local+8)!==method) badZip();
      const offset=local+30+u16(local+26)+u16(local+28);
      if (offset+packed>start) badZip();
      entries.set(table,{method,crc,size,bytes:bytes.subarray(offset,offset+packed)});
    }
    async function read(table) {
      const entry=entries.get(table);
      if (!entry) return null;
      let raw=entry.bytes;
      if (entry.method===8) {
        let inflate;
        try { inflate = new DecompressionStream('deflate-raw') }
        catch { fail('このブラウザはZIPの解凍に対応していません。最新版をご利用ください。') }
        const reader=new Blob([raw]).stream().pipeThrough(inflate).getReader();
        raw=new Uint8Array(entry.size);
        let offset=0;
        try {
          for (;;) {
            const {done,value}=await reader.read();
            if (done) break;
            if (value.length+offset>entry.size) { await reader.cancel(); badZip() }
            raw.set(value,offset); offset+=value.length;
          }
        } catch { badZip() }
        if (offset!==entry.size) badZip();
      }
      if (raw.length!==entry.size || checksum(raw)!==entry.crc) badZip();
      try { return new TextDecoder('utf-8',{fatal:true}).decode(raw) }
      catch { fail(table+'.txt をUTF-8で読み込めません。') }
    }
    for (const n of ['routes','stops','trips','stop_times']) {
      if (!entries.has(n)) fail('GTFSの '+n+'.txt が見つかりません。');
    }
    if (!entries.has('calendar') && !entries.has('calendar_dates')) fail('運行日を示す calendar.txt または calendar_dates.txt が必要です。');
    return read;
  }

  // Consume rows one by one, including quoted commas and embedded newlines.
  async function csv(read, table, required, visit) {
    const text=await read(table);
    if (text===null) return;
    let pos=0, header, count=0;
    const invalid=msg => fail(table+'.txt の'+(count+1)+'件目を確認してください。'+msg);
    while (pos<text.length) {
      if (text[pos]==='\r' || text[pos]==='\n') { pos++; continue }
      const row=[];
      for (;;) {
        let field='';
        if (text[pos]==='"') {
          pos++;
          for (;;) {
            const end=text.indexOf('"',pos);
            if (end<0) invalid('引用符が閉じていません。');
            if (end-pos>8192) large();
            field+=text.slice(pos,end);
            if (field.length>8192) large();
            pos=end+1;
            if (text[pos]!=='"') break;
            field+='"'; pos++;
          }
          while (text[pos]===' ' || text[pos]==='\t') pos++;
          if (pos<text.length && !',\r\n'.includes(text[pos])) invalid('引用符の後に不明な文字があります。');
        } else {
          const begin=pos;
          while (pos<text.length && text[pos]!==',' && text[pos]!=='\r' && text[pos]!=='\n') pos++;
          if (pos-begin>8192) large();
          field=text.slice(begin,pos);
        }
        row.push(field.trim());
        if (row.length>200) large();
        if (text[pos]!==',') break;
        pos++;
      }
      if (!row.some(Boolean)) continue;
      if (!header) {
        header=row;
        if (new Set(header).size!==header.length) invalid('列の名前が重複しています。');
        for (const key of required.split(' ')) if (!header.includes(key)) invalid(key+' 列がありません。');
      } else {
        if (row.length>header.length && row.slice(header.length).some(Boolean)) invalid('列の数が多すぎます。');
        const item=Object.create(null);
        for (let i=0;i<header.length;i++) item[header[i]]=row[i]||'';
        visit(item,invalid);
      }
      if (++count>1500000) large();
      if (count%15000===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    if (!header && !['agency','calendar','calendar_dates','frequencies'].includes(table)) invalid('表が空です。');
  }

  const iso = s => s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);
  function dateValid(s) {
    if (!/^\d{8}$/.test(s)) return false;
    const t=Date.parse(iso(s)+'T00:00:00Z');
    return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===iso(s);
  }
  // A display refresh normally checks every trip against the same service day.
  let cachedDate='', cachedDay=-1;
  function active(data,trip,date) {
    const d=String(date).replace(/-/g,'');
    if (!data || !trip) return false;
    if (d!==cachedDate) {
      cachedDate=d;
      cachedDay=dateValid(d) ? new Date(iso(d)+'T00:00:00Z').getUTCDay() : -1;
    }
    if (cachedDay<0) return false;
    const id='$'+trip.service;
    const exception=data.exceptions?.[id]?.[d];
    if (exception!==undefined) return exception===1;
    const rule=data.calendar?.[id];
    return !!(rule && d>=rule[0] && d<=rule[1] && rule[2][cachedDay]==='1');
  }
  const pad=n=>String(n).padStart(2,'0');
  function seconds(s,invalid) {
    const m=/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(s);
    if (!m) invalid('時刻は HH:MM:SS 形式で指定してください。');
    return +m[1]*3600 + +m[2]*60 + +(m[3]||0);
  }
  function clock(n) {
    if (n==null) return '';
    if (n<0 || n>=360000) fail('時刻が表示できる範囲を超えています。');
    return pad(Math.floor(n/3600))+':'+pad(Math.floor(n/60)%60);
  }
  function serviceInfo(route,t) {
    const short=(t.trip_short_name||'').normalize('NFKC');
    const text=[short,t.train_type,t.train_name,t.jp_trip_desc,route.name].join(' ').normalize('NFKC');
    const hasName=short+' '+(t.train_name||'');
    const type=(route.code===101 || /新幹線/.test(text)) ? '新幹線' :
      /区間快速|区快/.test(text) ? '区快' : /快速/.test(text) ? '快速' :
      /特急/.test(text) || /リレーかもめ|ソニック|にちりん|きりしま|かいおう|きらめき|みどり|ゆふいんの森|あそぼーい|ひゅうが/.test(hasName) ? '特急' : '普通';
    const nameplate=type==='普通' ? '' : (t.train_name||text.match(/リレーかもめ|かもめ|つばめ|さくら|みずほ|ソニック|にちりんシーガイア|にちりん|きりしま|かいおう|きらめき|ハウステンボス|みどり|ゆふいんの森|ゆふ|かわせみ やませみ|あそぼーい!|九州横断特急|指宿のたまて箱|シーサイドライナー|なのはな|日南マリーン号|くまがわ|ひゅうが|有明|のぞみ|ひかり|こだま/)?.[0]||'');
    const number=type==='普通' ? '' : (short.match(/(\d{1,5})\s*号/)?.[1] || (/^\d{1,5}$/.test(short)?short:'') || (t.trip_headsign||'').normalize('NFKC').match(/(\d{1,5})\s*号/)?.[1]||'');
    return {type,nameplate,number};
  }
  function rail(code) {
    return [0,1,2,5,7,12,300,405,500,600,1400].includes(code) || (code>=100 && code<=117)
      || (code>=400 && code<=404) || (code>=900 && code<=906);
  }

  async function parse(file) {
    const read=await zip(file);
    const agency=new Map(), routes=new Map(), stops=new Map(), jobs=new Map();
    const calendar={}, exceptions={}, warnings=[];
    const bounds=new Map();
    let exceptionCount=0, nStops=0, nServices=0;
    const extend=(key,start,end) => {
      const b=bounds.get(key);
      bounds.set(key,[b && b[0]<start ? b[0]:start,b && b[1]>end ? b[1]:end]);
    };
    await csv(read,'agency','agency_name',a=>agency.set(a.agency_id||'',a.agency_name));
    await csv(read,'calendar','service_id '+days.join(' ')+' start_date end_date',(a,invalid)=>{
      const key='$'+a.service_id, mask=days.map(d=>a[d]).join('');
      if (++nServices>MAX_TRIPS) large();
      if (!a.service_id || calendar[key] || !dateValid(a.start_date) || !dateValid(a.end_date) ||
          a.start_date>a.end_date || !days.every(d=>/^[01]$/.test(a[d]))) invalid('運行日の範囲・曜日・IDが不正です。');
      calendar[key]=[a.start_date,a.end_date,mask];
      extend(key,a.start_date,a.end_date);
    });
    await csv(read,'calendar_dates','service_id date exception_type',(a,invalid)=>{
      if (++exceptionCount>200000) large();
      if (!a.service_id || !dateValid(a.date) || !/^[12]$/.test(a.exception_type)) invalid('運行日または例外の種類が不正です。');
      const key='$'+a.service_id, ex=exceptions[key]??={};
      if (ex[a.date]) invalid('運行日の例外が重複しています。');
      ex[a.date]=+a.exception_type;
      if (a.exception_type==='1') extend(key,a.date,a.date);
    });
    await csv(read,'routes','route_id route_type',(r,invalid)=>{
      const code=Number(r.route_type);
      if (!r.route_type || !rail(code)) return;
      if (!r.route_id || routes.has(r.route_id)) invalid('路線IDが不正です。');
      const company=agency.get(r.agency_id||'') || (agency.size===1 ? agency.values().next().value:'');
      routes.set(r.route_id,{name:r.route_long_name||r.route_short_name||r.route_id,company,code});
    });
    if (!routes.size) fail('このGTFSに鉄道・地下鉄・市電などの路線がありません。');
    await csv(read,'stops','stop_id stop_name stop_lat stop_lon',(s,invalid)=>{
      if (stops.size>=100000) large();
      if (!s.stop_id || stops.has(s.stop_id)) invalid('駅IDが不正です。');
      stops.set(s.stop_id,{name:s.stop_name,lat:s.stop_lat?+s.stop_lat:NaN,lon:s.stop_lon?+s.stop_lon:NaN,parent:s.parent_station});
    });
    await csv(read,'trips','route_id service_id trip_id',(t,invalid)=>{
      const route=routes.get(t.route_id);
      if (!route) return;
      if (jobs.size>=MAX_TRIPS) large();
      if (!t.trip_id || jobs.has(t.trip_id)) invalid('便IDが不正です。');
      if (!bounds.has('$'+t.service_id)) invalid('運行日が定義されていません。');
      const info={id:t.trip_id,name:route.name,company:route.company,service:t.service_id,
        direction:t.direction_id||'',headsign:t.trip_headsign||'',...serviceInfo(route,t)};
      if (t.jp_trip_desc) info.note=t.jp_trip_desc;
      jobs.set(t.trip_id,{info,rows:[],freq:[]});
    });
    await csv(read,'frequencies','trip_id start_time end_time headway_secs',(f,invalid)=>{
      const job=jobs.get(f.trip_id);
      if (!job) return;
      const from=seconds(f.start_time,invalid), until=seconds(f.end_time,invalid), step=+f.headway_secs;
      if (until<=from || !Number.isSafeInteger(step) || step<1) invalid('運行間隔が不正です。');
      job.freq.push({from,until,step,exact:f.exact_times==='1'});
    });
    await csv(read,'stop_times','trip_id stop_id stop_sequence arrival_time departure_time',(row,invalid)=>{
      const job=jobs.get(row.trip_id);
      if (!job || (row.pickup_type==='1' && row.drop_off_type==='1')) return;
      if (++nStops>MAX_STOPS) large();
      const s=stops.get(row.stop_id), parent=stops.get(s?.parent);
      if (!s) invalid('未登録の駅IDが含まれています。');
      const name=parent?.name||s.name, point=Number.isFinite(s.lat)&&Number.isFinite(s.lon)?s:parent;
      if (!name || !(Math.abs(point?.lat)<=90 && Math.abs(point?.lon)<=180)) invalid('駅名または座標が不正です。');
      if (!/^\d+$/.test(row.stop_sequence) || !Number.isSafeInteger(+row.stop_sequence)) invalid('停車順が不正です。');
      const arr=row.arrival_time||row.departure_time, dep=row.departure_time||arr;
      job.rows.push([+row.stop_sequence,name,point.lat,point.lon,arr?seconds(arr,invalid):null,dep?seconds(dep,invalid):null]);
    });

    const trips=[];
    let start='',end='',approx=false,missing=false,output=0,short=0;
    for (const {info,rows,freq} of jobs.values()) {
      if (rows.length<2) { short++; continue }
      rows.sort((a,b)=>a[0]-b[0]);
      let previous=-1,sequence=-1;
      for (const [seq,,,,arr,dep] of rows) {
        if (seq===sequence) fail('同じ便で停車順が重複しています。');
        sequence=seq;
        if (arr==null) { missing=true; continue }
        if (arr<previous || dep<arr) fail('停車時刻の順序が不正です。日をまたぐ便は24時以降の表記が必要です。');
        previous=dep;
      }
      if (rows[0][5]===null || rows[rows.length-1][4]===null) fail('始発または終着時刻が不足しています。');
      const [first,last]=bounds.get('$'+info.service);
      if (!start || first<start) start=first;
      if (!end || last>end) end=last;
      const add=(offset,id,estimated)=>{
        if (trips.length>=MAX_TRIPS || (output+=rows.length)>MAX_STOPS) large();
        const stations=rows.map(([,name,lat,lon,a,d])=>[name,lat,lon,
          a==null?'':clock(a+offset),d==null?'':clock(d+offset)]);
        trips.push({...info,id,estimated,stations});
      };
      if (!freq.length) add(0,info.id,false);
      for (const {from,until,step,exact} of freq) {
        if (!exact) approx=true;
        for (let t=from;t<until;t+=step) add(t-rows[0][5],info.id+'@'+t,!exact);
      }
    }
    if (!trips.length) fail('2駅以上に停車する列車がありません。');
    if (short) warnings.push('停車駅が2駅未満の'+short+'便を除きました。');
    if (missing) warnings.push('一部の途中駅の時刻が未設定です。');
    if (approx) warnings.push('運行間隔から求めた目安の時刻を含みます。');
    return {calendar,exceptions,trips,warnings,start:iso(start),end:iso(end)};
  }

  // For IndexedDB or JSON. Share stop coordinates and stop patterns across trips.
  function pack(data) {
    const {trips,...meta}=data, paths=[], points=[], byPath=new Map(), byPoint=new Map();
    const rows=trips.map(({stations,...trip})=>{
      let a='',d='';
      const path=stations.map(([name,lat,lon,arrival,departure])=>{
        const point=[name,lat,lon], key=JSON.stringify(point);
        if (!byPoint.has(key)) byPoint.set(key,points.push(point)-1);
        a+=arrival||'     '; d+=departure||'     ';
        return byPoint.get(key);
      });
      const key=path.join(',');
      if (!byPath.has(key)) byPath.set(key,paths.push(path)-1);
      return [trip,byPath.get(key),a,a===d?'':d];
    });
    return {...meta,format:'rail-gtfs-1',points,paths,rows};
  }
  function unpack(data) {
    if (data?.format!=='rail-gtfs-1') return data;
    const {format,points,paths,rows,...meta}=data;
    const trips=rows.map(([trip,id,a,d])=>({...trip,stations:paths[id].map((n,i)=>
      [...points[n],a.slice(5*i,5*i+5).trim(),(d||a).slice(5*i,5*i+5).trim()])}));
    return {...meta,trips};
  }
  window.RailGTFS=Object.freeze({parse,active,pack,unpack});
})();
