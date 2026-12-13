// JR九州 D&S 列車。各列車案内・運転日カレンダー（2026-10-22発表分）。
// 日本時間の運行日を受け取る。期間外の定期運転や代走は推定しない。
(() => {
  const months = ['2026-12','2027-01','2027-02'];
  const aso = [
    [4,5,6,7,11,12,13,14,18,19,20,21,25,26,27,28,29,30,31],
    [1,2,3,8,9,10,11,15,16,17,18,22,23,24,25,29,30,31],
    [1,5,6,7,8,11,12,13,14,15,19,20,21,22,23,26,27,28]
  ];
  const aTrain = [aso[0],[1,2,3,9,10,11,16,17,23,24,25,30,31],aso[2]];
  const birds = [
    [5,6,12,13,19,20,26,27,29,30,31],
    [1,2,3,9,10,11,16,17,23,24,30,31],
    [6,7,11,13,14,20,21,23,27,28]
  ];
  const sea = [birds[0],[],[]];
  const yufuExcluded = [[8,9,10,11],[19,20,21,22],[15,16,17,18,19,20,21]];
  const yufu = '博多 鳥栖 久留米 日田 天ヶ瀬 豊後森 由布院';
  const miyaji = '熊本 新水前寺 肥後大津 立野 阿蘇 宮地';
  const routes = [
    ['ibu','ibusuki','指宿のたまて箱','鹿児島中央 指宿',null,[
      [1,956,1047],[2,1056,1148],[3,1156,1248],[4,1257,1348],[5,1356,1449],[6,1507,1600]
    ]],
    ['yuf','hakata-yufu','ゆふいんの森',yufu,null,[
      [1,917,943,951,1037,1049,1104,1131],[2,1201,1232,1247,1301,1346,1355,1419],
      [5,1438,1504,1512,1556,1609,1624,1650],[6,1717,1744,1759,1812,1854,1902,1927]
    ]],
    ['bep','hakata-yufu','ゆふいんの森',yufu+' 大分 別府',null,[
      [3,1011,1037,1047,1133,1145,1200,1232,1320,1331],
      [4,1436,1458,1556,1624,1640,1653,1736,1744,1810]
    ]],
    ['atr','misumi','A列車で行こう','熊本 宇土 網田 三角',aTrain,[
      [1,1021,1031,1117,1130],[2,1158,1226,1237],[3,1306,1317,1357,1410],[4,1635,1703,1713]
    ],'三角 宇土 熊本'],
    ['aso','hohi','あそぼーい！',miyaji,aso,[
      [1,957,1004,1032,1056,1127,1132],[2,1202,1212,1242,1254,1313,1320],
      [3,1336,1343,1406,1435,1506,1511],[4,1548,1556,1626,1639,1700,1708]
    ]],
    ['kaw','hohi','かわせみ やませみ','熊本 肥後大津 立野 阿蘇 宮地',birds,[
      [1,902,936,955,1037,1042],[2,1657,1702,1733,1753,1827]
    ]],
    ['umi','nichinan','海幸山幸','宮崎 南宮崎 宮崎空港 青島 北郷 飫肥 日南 油津 南郷',sea,[
      [1,943,947,1000,1021,1048,1109,1115,1119,1132],
      [2,1400,1417,1420,1429,1439,1510,1524,1531,1535]
    ],'南郷 油津 日南 飫肥 北郷 青島 田吉 南宮崎 宮崎']
  ];

  window.JRDesignTrips = function(date){
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    const month = months.indexOf(date.slice(0,7));
    const day = Number(date.slice(8));
    if (month < 0 || day < 1 || day > [31,31,28][month]) return [];
    const lines = new Map(window.Routes.map(r => [r.id,r]));
    const result = [];
    for (const [key,routeId,name,out,calendar,trains,back] of routes) {
      if (calendar && !calendar[month].includes(day)) continue;
      if (key === 'bep' && yufuExcluded[month].includes(day)) continue;
      if (key === 'yuf' && date === '2027-02-18') continue;
      const route = lines.get(routeId);
      if (!route) continue;
      const stations = new Map(route.stations.map(s => [s[0],s]));
      if (key === 'umi') {
        const airport = lines.get('miyazaki-airport')?.stations.find(s => s[0] === '宮崎空港');
        if (airport) stations.set(airport[0],airport);
      }
      const outward = out.split(' ');
      const inbound = back ? back.split(' ') : [...outward].reverse();
      for (const [order,...times] of trains) {
        const names = order % 2 ? outward : inbound;
        if (!names.every(s => stations.has(s))) continue;
        const stops = names.map((station,i) => {
          const [,lat,lon] = stations.get(station);
          const t = Math.floor(times[i] / 100) * 60 + times[i] % 100;
          return i === names.length-1 ? [station,lat,lon,t,null] : [station,lat,lon,null,t];
        });
        result.push({id:'ds-'+key+'-'+order, company:'JR九州',line:route.name,routeId,kind:'特急',
          name,number:key==='kaw'||key==='umi' ? '' : String(order),destination:names[names.length-1],stops});
      }
    }
    return result.sort((a,b) => a.stops[0][4]-b.stops[0][4]);
  };
})();
