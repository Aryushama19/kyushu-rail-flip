// 普通・快速・区間快速の停車駅の例。個々の列車の時刻は含まない。
// direction は一方向の設定例。-1 が路線データと逆順、1 が順方向。
(() => {
  'use strict';
  const routes=new Map(window.Routes.map(r=>[r.id,r.stations.map(s=>s[0])]));
  const profiles=[];
  const routeMap=id=>'https://rosen-zu.net/jrkyushu/jr_'+id+'-top/jr_'+id+'-rosenzu/jr_'+id+'/';
  const current='https://www.jrkyushu.co.jp/news/__icsFiles/afieldfile/2026/12/11/20261211_Spring_2027_timetable_revision.pdf';
  const oyster='https://www.jrkyushu.co.jp/byarea/fukuoka_saga/info/__icsFiles/afieldfile/2026/11/02/20261102_Rapid_trains_stop_at_Fukuyoshi_on_weekends_and_holiday_during_oyster_season.pdf';
  const interval=(id,from,to)=>{
    const route=routes.get(id);
    return route.slice(route.indexOf(from),route.indexOf(to)+1);
  };
  function add(id,kind,name,stops,url,detail='',direction=0){
    const range=direction===-1?stops.at(-1)+'→'+stops[0]:stops[0]+(direction===1?'→':'〜')+stops.at(-1);
    const label=range+(detail?'（'+detail+'）':'');
    profiles.push({id,kind,name,label,stops,url,...(direction?{direction}:{})});
  }
  function skip(id,kind,name,a,b,pass,url,detail,dir=0){
    const omitted=new Set(pass.split(' '));
    add(id,kind,name,interval(id,a,b).filter(s=>!omitted.has(s)),url,detail,dir);
  }

  // 鹿児島本線は快速運転の端点で停車駅を切り替える。
  const kg='kagoshima', north=routeMap('kagoshima_honsen_mojiko'),south=routeMap('kagoshima_honsen_hakata');
  const sections='https://travel.watch.impress.co.jp/docs/series/inoue/2142566.html';
  const special='https://www.jrkyushu.co.jp/common/inc/info/list/__icsFiles/afieldfile/2022/09/20/220915_rinji_entyou_1.pdf';
  const rapid=new Set('門司港 小森江 門司 小倉 西小倉 戸畑 八幡 黒崎 折尾 海老津 赤間 東郷 福間 古賀 福工大前 香椎 千早 吉塚 博多 南福岡 大野城 二日市 原田 基山 鳥栖 久留米 荒木 羽犬塚 筑後船小屋 瀬高 大牟田 荒尾'.split(' '));
  function kag(a,b,from=a,to=b,url=south,extra='',dir=0){
    const fast=interval(kg,from,to);
    const allFast=a===from&&b===to;
    const stops=interval(kg,a,b).filter(s=>!fast.includes(s)||rapid.has(s)||extra.split(' ').includes(s));
    const note=[allFast?'':from+'〜'+to+'快速',extra?extra.replaceAll(' ','・')+'停車':''].filter(Boolean).join('、');
    add(kg,allFast?'快速':'区快','',stops,url,note,dir);
  }
  kag('小倉','博多','小倉','博多',north);
  kag('門司港','南福岡','門司港','南福岡',north);
  kag('門司港','鳥栖');
  kag('門司港','久留米');
  kag('門司港','荒木');
  kag('小倉','羽犬塚');
  kag('博多','羽犬塚');
  kag('門司港','博多','門司港','博多',special,'スペースワールド',1);
  kag('小倉','荒尾','小倉','荒尾',special,'スペースワールド',1);
  kag('門司港','羽犬塚','門司港','羽犬塚',special,'スペースワールド 竹下',1);
  kag('小倉','博多','小倉','福間',current+'#page=16','',1);
  kag('小倉','博多','福間','博多',sections,'',-1);
  kag('小倉','二日市','福間','博多',sections,'',1);
  kag('門司港','博多','折尾','博多',current+'#page=22','',1);
  kag('門司港','鳥栖','福間','二日市',sections);
  kag('門司港','鳥栖','福間','二日市',special,'竹下',1);
  kag('門司港','久留米','福間','二日市',sections,'',-1);
  kag('門司港','羽犬塚','福間','二日市',sections,'',-1);
  kag('門司港','羽犬塚','折尾','羽犬塚',sections,'',1);
  kag('門司港','羽犬塚','折尾','羽犬塚',special,'竹下',-1);
  kag('門司港','荒尾','福間','鳥栖',south,'',1);
  kag('小倉','羽犬塚','福間','鳥栖',south,'',-1);
  kag('小倉','羽犬塚','福間','羽犬塚',sections);
  kag('鳥栖','八代','鳥栖','大牟田',south,'',-1);
  kag('鳥栖','熊本','鳥栖','大牟田',south,'',1);
  kag('鳥栖','荒尾','鳥栖','大牟田',south,'',1);
  skip('hakata-takeo','区快','','博多','江北','春日 水城 都府楼南 天拝山 けやき台 弥生が丘 田代 バルーンさが',
    'https://www.portable-recording-kyushu.2-d.jp/6saga.html','鳥栖から快速、竹下・笹原停車',-1);

  const fuku=routeMap('fukuhokuyutaka');
  skip('fukuhoku','快速','','折尾','博多','勝野 九郎原 筑前山手 門松 原町',fuku,'門松・原町通過',1);
  skip('fukuhoku','普通','','直方','博多','九郎原',fuku,'九郎原通過');
  skip('fukuhoku','普通','','新飯塚','博多','九郎原',fuku,'九郎原通過');
  skip('sasaguri','快速','','桂川','博多','九郎原 筑前山手',fuku,'門松・原町停車');
  skip('sasaguri','快速','','桂川','博多','九郎原 筑前山手 門松 原町',fuku,'門松・原町通過');
  skip('sasaguri','普通','','桂川','博多','九郎原',fuku,'九郎原通過');
  skip('chikuho','快速','','直方','桂川','勝野',fuku,'福北ゆたか線内');
  add('gotoji','快速','',['新飯塚','田川後藤寺'],'https://www.heichiku.net/wp-content/uploads/2022/post/b065f849afd76003fb9539c4e4bf561d.pdf','途中無停車',1);
  skip('hitahiko','快速','','小倉','添田','呼野 採銅所','https://japanese-transport.seesaa.net/article/201806article_10.html','採銅所・呼野通過',-1);
  skip('nippo','快速','','小倉','柳ヶ浦','安部山公園 朽網 苅田 小波瀬西工大前 南行橋 新田原 豊前松江 三毛門 吉富',current+'#page=20','朝の上り',-1);
  for(const to of ['都城','西都城'])skip('nippo','普通','','宮崎',to,'青井岳','https://news.mynavi.jp/article/20250209-3123757/','青井岳通過');

  const chikuhi=routeMap('chikuhi_meinohama');
  const skipWest='美咲が丘 加布里 一貴山 大入 福吉 鹿家 虹ノ松原';
  const skipHoliday='下山門 今宿 周船寺 波多江 糸島高校前 '+skipWest;
  for(const [id,start] of [['chikuhi','姪浜'],['subway-chikuhi','福岡空港']]){
    skip(id,'快速','',start,'西唐津',skipWest,chikuhi,'平日');
    skip(id,'快速','',start,'西唐津',skipHoliday,chikuhi,'土休日');
    skip(id,'快速','',start,'西唐津',skipHoliday.replace('福吉 ',''),oyster,'冬季・福吉臨時停車');
    skip(id,'快速','',start,'唐津',skipWest,chikuhi,'平日');
  }
  skip('chikuhi','快速','','筑前前原','唐津',skipWest,chikuhi,'筑前深江・浜崎停車',1);

  const seaside='シーサイドライナー',main='sasebo-nagasaki';
  const sea='https://news.mynavi.jp/article/20250209-3124671/';
  const depot='https://www.jrkyushu.co.jp/news/__icsFiles/afieldfile/2024/12/13/241213_2025daiya_kaisei_1.pdf#page=14';
  const exp='南風崎 小串郷 千綿 松原 大村車両基地 諏訪 岩松',local='諏訪 岩松 西諫早 市布 肥前古賀 現川';
  skip(main,'快速',seaside,'佐世保','長崎',exp,sea,'早岐〜諫早快速');
  skip(main,'快速',seaside,'佐世保','長崎',exp.replace('大村車両基地 ',''),depot,'大村車両基地停車',1);
  skip(main,'快速',seaside,'早岐','長崎',exp,sea,'早岐〜諫早快速',-1);
  skip(main,'快速',seaside,'竹松','長崎','諏訪 岩松',sea,'竹松〜諫早快速');
  skip(main,'区快',seaside,'佐世保','長崎',local,sea,'新大村〜長崎快速');
  skip('omura','快速',seaside,'早岐','諫早',exp,routeMap('omura'),'大村線内');
  skip('omura','快速',seaside,'早岐','諫早',exp.replace('大村車両基地 ',''),depot,'大村車両基地停車',1);
  skip('omura','区快',seaside,'早岐','諫早','諏訪 岩松',routeMap('omura'),'新大村から快速');
  skip('nagasaki','区快',seaside,'諫早','長崎','西諫早 市布 肥前古賀 現川','https://train.toremikke.com/regional-rapid-sea-side-liner/','長崎本線内');

  skip('nichinan','快速','日南マリーン号','南宮崎','志布志','南方 運動公園 曽山寺 子供の国 折生迫 内海 小内海 内之田 谷之口 日向北方 福島高松 大隅夏井',
    'https://train.toremikke.com/nichinan-marine/','夜の上り',-1);
  for(const to of ['指宿','山川'])skip('ibusuki','快速','なのはな','鹿児島中央',to,'瀬々串 中名 前之浜 生見 宮ヶ浜','https://train.toremikke.com/nanohana/','平川・喜入停車');
  window.LocalProfiles=profiles;
})();
