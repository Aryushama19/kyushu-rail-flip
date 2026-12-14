const version='r25';
const prefix='kyushu-rail-flip:'+self.registration.scope+':';
const current=prefix+version;
// Only the app shell and its local assets. Leave the update page and remote feeds on the network.
const list=[
  './','index.html','style.css','station.css','stations.js','station-picker.js',
  'jr/local-profiles.js','jr/read-jr.js','jr/worker.js','jr/routing.js','jr/rapid.js',
  'jr/municipal.js','jr/calendar.js','jr/archive.js','jr/local.js','jr/links.js',
  'jr/profiles.js','jr/ds.js','jr/shinkansen.js','jr/west.js','jr/east.js',
  'jr/tokaido.js','jr/shinkansen-calendar.js',
  'jr/extra.js','jr/index.js','station-codes.js','display.js','transfers.js','onward.js','app.js','navigation.js','gtfs.js',
  'ride-match.js','ride-ui.js','schedule-ui.js','routes.js','timetable.js','sources.html','icon.svg','manifest.webmanifest'
];
const urls=new Set(list.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(current);
  // Fill the whole version before taking control, including on a device with an old HTTP cache.
  await cache.addAll([...urls].map(url=>new Request(url+'?v='+version,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==current)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data==='kyushu-rail-flip:check')event.source?.postMessage('kyushu-rail-flip:ready');
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);url.search='';url.hash='';
  if(!urls.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(current);
    return (await cache.match(url.href+'?v='+version))||fetch(req);
  })());
});
