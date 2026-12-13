# JR九州の観光特急6種

2026年12月13日に、JR九州が2026年10月22日に更新した各列車案内の運転日カレンダーと停車駅の案内を照合。2026年12月1日から2027年2月28日までの日本時間の日付ごとに、次の運転予定を収録した。個々の運転事実をもとに組み立て、元の時刻表のレイアウト・画像や紹介文は使用していない。

| 案内・運転日の出典 | 期間内の延べ便数 | 反映した条件 |
| --- | ---: | --- |
| [指宿のたまて箱](https://www.jrkyushu.co.jp/trains/ibusukinotamatebako/) | 540 | 90日間、1日3往復。鹿児島中央と指宿の間の途中停車なし。 |
| [ゆふいんの森](https://www.jrkyushu.co.jp/trains/yufuinnomori/) | 506 | 由布院発着の1・2・5・6号は2月18日を除外。別府発着の3・4号は12月8〜11日、1月19〜22日、2月15〜21日を除外。代走の「ゆふ」は収録外。 |
| [A列車で行こう](https://www.jrkyushu.co.jp/trains/atrain/) | 200 | 50日、1日2往復。網田は三角行のみ停車。 |
| [あそぼーい！](https://www.jrkyushu.co.jp/trains/asoboy/) | 220 | 55日、1日2往復。新水前寺停車。 |
| [かわせみ やませみ](https://www.jrkyushu.co.jp/trains/kawasemiyamasemi/) | 66 | 33日、1日1往復。新水前寺は通過。 |
| [海幸山幸](https://www.jrkyushu.co.jp/trains/umisachiyamasachi/) | 22 | 12月に11日、1日1往復。南郷行は宮崎空港、宮崎行は田吉に停車。1〜2月は運休。 |

「海幸山幸」は、[9月24日付の改装予告](https://www.jrkyushu.co.jp/trains/umisachiyamasachi/__icsFiles/afieldfile/2026/09/24/20260924.pdf)では12月上旬から運休の予定とされていた。後から発表された[12月の運転日](https://www.jrkyushu.co.jp/trains/umisachiyamasachi/img/index/cal_202612.png)と[1〜2月の運休案内](https://www.jrkyushu.co.jp/trains/umisachiyamasachi/img/index/cal_common.png)を採用。利用時には最新の案内を確認すること。

途中駅は発時刻、終点は着時刻のみ。未確認の時刻は null とした。天ケ瀬は既存の路線データでの駅名「天ヶ瀬」に合わせた。座標は routes.js の各路線から参照し、海幸山幸の宮崎空港だけは宮崎空港線の座標を使う。リアルタイムの変更は反映しない。対象期間外および不正な日付は空配列を返し、曜日での推測はしない。

90日間の検証で延べ1,554便、5,916件の駅発時刻を確認。駅の座標、時刻の順序、終点、片方向のみの停車駅、運転除外日、収録範囲外の扱いを検査した。
