# 駅名フリップと距離指定のデータ

2026年12月13日版の `stations.js` は、全国47都道府県で9,039件、同じ表記をまとめると8,502種類の駅名を収録しています。九州7県では1,006件、994種類です。乗り換え駅を共有する場合や事業者によって表記が異なる場合があり、駅名の種類数は営業中の駅数と一致しません。

## 範囲

- 内蔵経路の各駅は、名前・読みと300m以内の座標で照合しました。JR九州公式案内へのリンクを持つ547駅をすべて含みます。新たな駅名には肥薩線の不通区間の人吉、大畑、矢岳、真幸などを含みます。
- 別府（べっぷ／べふ）、高田（こうだ／たかた）などの同名駅も、都道府県・代表路線と位置で区別できます。人吉と人吉温泉は別の駅名として扱います。
- フリップと距離の指定用です。収録は列車の運行、停車や乗降の可否、時刻表、線路に沿った案内を保証しません。駅間の距離を直線で計算すると、線路に沿った距離と差が出ます。
- [JR九州の運転状況](https://www.jrkyushu.co.jp/railway/notice/index.html)も確認してください。休止区間の駅、臨時駅、一部の一般旅客が乗降できない駅を含みます。日田彦山線のうち[ひこぼしライン](https://www.jrkyushu.co.jp/train/hikoboshiline/station/)に転換した8駅は旧鉄道駅付近の地点です。BRTの新設停留所、索道、将来開業する駅は対象外です。

## 出典と加工

- [Seo-4d696b75 / station_database v20261130](https://github.com/Seo-4d696b75/station_database/tree/v20261130) の main データセット（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）を加工しました。このデータの作成には[駅データ.jp](https://www.ekidata.jp/)などが使われています。廃止の印がない8,987件すべてを取り込み、読みや代表路線の表示を整理し、一部の複合駅名を分けました。[くま川鉄道の2026年9月改称](https://kumagawa-rail.com/2026/09/19/4880/)も確認しました。
- [国土交通省 国土数値情報「鉄道データ（N02）」2024年度版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）を加工しました。[antfu/mlit-json の変換済みデータ](https://github.com/antfu/mlit-json/tree/8e19627dc5db492ea4a3d9fd8501d5ccb862ef28/data)の駅名・駅位置を使用してケーブルカー各線と黒部峡谷鉄道の計47件を補い、読みを加えました。
- 座標は小数点以下6桁に丸めました。元の駅データの位置精度を表すものではありません。加工後の駅データも [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja) で提供します。再利用時は出典、変更内容、ライセンスを表示してください。

## 再生成とテスト

リポジトリのルートで次を実行してください。Python 3.11 以上と Node.js 22 以上を想定しています。外部パッケージは不要です。

```sh
python3 tools/build_stations.py
cp tools/stations.js stations.js
node --test tests/stations.test.cjs
```

スクリプトは指定の版の入力データを取得し、SHA-256 を照合します。同じフォルダーに `db.zip`、`stations.json` がある場合はそちらを使用します。実行後、`window.ExtraStations` は各行を `[駅名, 読み, 緯度, 経度, 都道府県名, 代表路線名]` の順に公開します。
