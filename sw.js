const version='r3';
const prefix='kyushu-rail-flip:'+self.registration.scope+':';
const current=prefix+version;
const list=['./','index.html','style.css','station.css','jr/links.js','jr/profiles.js','jr/ds.js','jr/shinkansen.js','jr/west.js','jr/east.js','jr/extra.js','jr/index.js','display.js','app.js','navigation.js','gtfs.js','schedule-ui.js','routes.js','timetable.js','sources.html','icon.svg','manifest.webmanifest'];
const urls=list.map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(current);
  await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==current)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);url.search='';url.hash='';
  if(!urls.includes(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(current);
    return (await cache.match(url.href))||fetch(req);
  })());
});
