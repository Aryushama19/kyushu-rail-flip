# 九州の鉄道データ

`routes.json` は、九州7県を中心に、直通経路と山陽新幹線の九州外区間を含む73経路をまとめたものです。駅名は、同一名の別駅も一つと数えて987種類あります。途中駅の数や同じ区間の重複を考慮すると、実際の駅数とは異なります。

東海道・山陽新幹線の直通列車のため、同じ出典と加工方法で東京〜新大阪間の17駅と16駅間の線路形状を `jr/tokaido.js` に収録しています。新大阪で山陽新幹線の経路と接続します。

## 出典と加工

- [国土交通省 国土数値情報「鉄道データ（N02）」2024年度版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html)（2024年12月31日時点、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）を加工しました。[antfu/mlit-json の変換済みデータ](https://github.com/antfu/mlit-json/tree/8e19627dc5db492ea4a3d9fd8501d5ccb862ef28/data)から鉄道区間と駅位置を抽出しました。国土交通省の[利用規約](https://nlftp.mlit.go.jp/ksj/other/agreement.html)もご参照ください。
- [Seo-4d696b75 / station_database v20261130](https://github.com/Seo-4d696b75/station_database/tree/v20261130)（2026年11月30日版、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）の駅名、読み、路線別の駅順、緯度・経度を加工しました。このデータの作成には[駅データ.jp](https://www.ekidata.jp/)などが使われています。

編集にあたり、支線を分け、直通列車向けの経路を追加し、駅名や読みの表記を一部補正しました。同名駅は位置と事業者などで照合しました。対応する国土数値情報の駅座標がない場合は station_database の座標を採用しています。駅間の経路は線路の形状から探索し、許容幅約6 mで折れ線を簡略化しました。この数値はデータ全体の位置精度を保証するものではありません。

このアプリの路線データは、国土交通省や鉄道事業者が作成・監修したものではありません。加工後の `routes.json` と `jr/tokaido.js` も [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja) で提供します。再利用時は出典、ライセンスへのリンク、変更内容を明記してください。

## 収録範囲と制約

経路は位置と距離を推定するためのもので、各列車の停車駅や運行予定を示す時刻表とは別のデータです。距離は地図上の概算で、営業キロや運賃計算キロと異なります。分岐、折り返し、並走区間、新設駅周辺では誤差が出やすくなります。

- 肥薩線は吉松〜隼人を、日田彦山線は小倉〜添田を収録しています。[肥薩線の不通区間](https://www.jrkyushu.co.jp/railway/notice/index.html)や日田彦山線のBRT区間は含みません。
- 臨時駅、片方向のみ停車する電停、異なる運行系統に注意してください。最新の運行状況と実際の停車駅は、各事業者の案内で確認してください。

## 再生成

Python 3.11 以上で、同じフォルダーから `python3 build_routes.py` を実行します。外部パッケージは不要です。指定バージョンの原データをダウンロードし、SHA-256を照合してから `routes.json` と `../jr/tokaido.js` を生成します。同じフォルダー内に入力ファイル `db.zip`、`sections.json`、`stations.json` が存在する場合はローカルのデータを使用します。

`stations` は駅名、緯度、経度、読みの配列です。`segments[i]` は駅 i から駅 i+1 までの中間点を緯度、経度の順で並べた配列で、両端駅の位置は含みません。
