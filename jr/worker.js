'use strict';
// Operate on an explicitly selected local file. No network data is sent out.
self.window=self;
importScripts('../routes.js','read-jr.js','routing.js');
self.onmessage=async({data:file})=>{
  try {
    const data=await readJRFile(file,progress=>self.postMessage({progress}));
    self.postMessage({progress:'路線と停車駅を照合中…'});
    // The date of an overnight train belongs to the previous service day.
    for(const t of data.trips)if(t.stops[0][4]<180){
      t.dates=t.dates.slice(1)+'0';
      for(const stop of t.stops)for(const col of [3,4])if(stop[col]!==null)stop[col]+=1440;
    }
    // Some versions provide the same train under more than one ID.
    // Never combine truncated and through services or different call times.
    const unique=new Map();
    for(const t of LocalRouting.prepare(data.trips)){
      const key=JSON.stringify([t.kind,t.name,t.stops]);
      const existing=unique.get(key);
      if(!existing){unique.set(key,t);continue}
      if(existing.dates!==t.dates)existing.dates=Array.from(t.dates,(v,i)=>v==='1'?'1':existing.dates[i]).join('');
    }
    data.trips=[...unique.values()];
    self.postMessage({data});
  }catch(e){self.postMessage({error:e.message||'時刻表の読み込みに失敗しました。'})}
};
