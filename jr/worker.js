'use strict';
// Operate on an explicitly selected local file. No network data is sent out.
self.window=self;
importScripts('../routes.js','read-jr.js','routing.js');
self.onmessage=async({data:file})=>{
  try {
    const data=await readJRFile(file,progress=>self.postMessage({progress}));
    self.postMessage({progress:'路線と停車駅を照合中…'});
    LocalRouting.normalize(data);
    self.postMessage({data});
  }catch(e){self.postMessage({error:e.message||'時刻表の読み込みに失敗しました。'})}
};
