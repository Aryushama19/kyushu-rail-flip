// 参考時刻はJR九州発表・平成筑豊鉄道の接続案内から。出典は LOCAL.md。
// 運転日の基準は日本時間。未公表の時刻は補間しない。
(() => {
  'use strict';
  const routes=new Map(window.Routes.map(r=>[r.id,r]));
  const winterHolidays=new Set(['2026-11-23','2027-01-01','2027-01-11','2027-02-11','2027-02-23']);
  const fukuyoshi='姪浜 九大学研都市 筑前前原 筑前深江 福吉 浜崎 東唐津 和多田 唐津 西唐津'.split(' ');
  const metro=routes.get('subway-chikuhi').stations.slice(0,12).map(s=>s[0]);
  const down=metro.concat(fukuyoshi),up=[...down].reverse();
  const oyster='土日祝の福吉駅臨時停車便。地下鉄空港線内は各駅停車です。';
  // JRの案内にある発車分。姪浜着の時刻は福岡市交通局の運行データで補う。
  function make(id,routeId,names,times,note,arrivals={}){
    const r=routes.get(routeId);
    const m=hhmm=>hhmm==null?null:Math.floor(hhmm/100)*60+hhmm%100;
    const stops=names.map((name,i)=>{
      const [,lat,lon]=r.stations.find(s=>s[0]===name);
      const end=i===names.length-1;
      return [name,lat,lon,m(end?times[i]:arrivals[name]),end?null:m(times[i])];
    });
    return {id:'local-'+id,routeId,company:r.company,line:r.name,kind:'快速',name:'',number:'',
      destination:names.at(-1),stops,note};
  }
  window.LocalRapidTrips=date=>{
    if(!/^\d{4}-\d\d-\d\d$/.test(date)||date<'2026-11-20'||date>'2027-02-28')return [];
    const d=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==date)return [];
    const result=[
      make('gotoji','gotoji',['新飯塚','田川後藤寺'],[802,818],'途中駅には停車しません。'),
      make('nippo','nippo','柳ヶ浦 豊前善光寺 天津 今津 東中津 中津 宇島 椎田 築城 行橋 下曽根 城野 南小倉 西小倉 小倉'.split(' '),
        [709,null,null,null,null,728,740,null,null,758,807,null,null,null,821],
        '小倉方面のみ。発表資料で時刻を確認できた主要駅から選択できます。')
    ];
    if(d.getUTCDay()%6===0||winterHolidays.has(date)){
      result.push(
        make('fukuyoshi-1','subway-chikuhi',down,[921,924,927,928,930,933,935,936,938,940,942,944,948,955,1002,1009,1016,1027,1031,1034,1039,1042],oyster,{'姪浜':946}),
        make('fukuyoshi-2','subway-chikuhi',down,[1021,1024,1027,1029,1031,1033,1035,1037,1038,1041,1043,1044,1048,1055,1102,1110,1116,1126,1130,1133,1141,1145],oyster,{'姪浜':1046}),
        make('fukuyoshi-3','subway-chikuhi',up,[1554,1602,1604,1607,1611,1621,1629,1637,1644,1654,1656,1658,1700,1702,1704,1706,1708,1710,1712,1714,1716,1719],oyster),
        make('fukuyoshi-4','subway-chikuhi',up,[1703,1706,1709,1711,1716,1725,1733,1742,1750,1800,1802,1803,1806,1808,1809,1811,1813,1815,1817,1819,1822,1825],oyster)
      );
    }
    return result;
  };
})();
