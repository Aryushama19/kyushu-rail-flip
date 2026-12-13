"""Create stations.js for the name plates and straight-line distance selector.

No timetables are generated. Source versions and licenses are in STATIONS.md.
"""
from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.request import urlopen
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
DATABASE = 'https://raw.githubusercontent.com/Seo-4d696b75/station_database/v20261130/out/main/json.zip'
MLIT = 'https://raw.githubusercontent.com/antfu/mlit-json/8e19627dc5db492ea4a3d9fd8501d5ccb862ef28/data/stations.json'
PREF = ('北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 '
        '新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 '
        '奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 '
        '長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県').split()
assert len(PREF) == 47
# Where two operators' signs are combined in a single source record, both
# names receive their own plate. Retain the station group's shared coordinates.
PAIRS = {
    '人吉(人吉温泉)': [('人吉', 'ひとよし', 'JR肥薩線'), ('人吉温泉', 'ひとよしおんせん', 'くま川鉄道湯前線')],
    '鷹ノ巣(鷹巣)': [('鷹ノ巣', 'たかのす', 'JR奥羽本線'), ('鷹巣', 'たかのす', '秋田内陸線')],
    '四ツ谷(四ッ谷)': [('四ツ谷', 'よつや', 'JR中央線・東京メトロ')],
    '市ケ谷(市ヶ谷)': [('市ケ谷', 'いちがや', 'JR中央・総武線'), ('市ヶ谷', 'いちがや', '東京メトロ・都営地下鉄')],
    '三宮(神戸三宮)': [('神戸三宮', 'こうべさんのみや', '阪急神戸本線・阪神本線'), ('三宮', 'さんのみや', '神戸市営地下鉄・ポートライナー')],
    '近鉄四日市（あすなろう四日市）': [('近鉄四日市', 'きんてつよっかいち', '近鉄名古屋線'), ('あすなろう四日市', 'あすなろうよっかいち', '四日市あすなろう鉄道内部線')],
}
BRT = set('歓遊舎ひこさん 豊前桝田 彦山 筑前岩屋 大行司 宝珠山 大鶴 今山'.split())
# Passenger cable railways and the MLIT-listed service stops of the Kurobe
# Gorge Railway. The locations are from MLIT, the kana have been supplied here.
SUPPLEMENTS = [
    ('皿倉登山鉄道', 40, '皿倉山ケーブルカー', '山麓 さんろく 山上 さんじょう'),
    ('ラクテンチ', 44, '別府ラクテンチケーブル線', '雲泉寺 うんせんじ 乙原 おとばる'),
    ('一般財団法人青函トンネル記念館', 2, '青函トンネル竜飛斜坑線', '青函トンネル記念館 せいかんとんねるきねんかん 体験坑道 たいけんこうどう'),
    ('筑波観光鉄道', 8, '筑波山ケーブルカー', '宮脇 みやわき 筑波山頂 つくばさんちょう'),
    ('御岳登山鉄道', 13, '御岳登山鉄道', '滝本 たきもと 御岳山 みたけさん'),
    ('高尾登山電鉄', 13, '高尾登山電鉄', '清滝 きよたき 高尾山 たかおさん'),
    ('大山観光電鉄', 14, '大山ケーブルカー', '大山ケーブル おおやまけーぶる 大山寺 おおやまでら 阿夫利神社 あふりじんじゃ'),
    ('小田急箱根', 14, '箱根登山ケーブルカー', '公園下 こうえんしも 公園上 こうえんかみ 中強羅 なかごうら 上強羅 かみごうら 早雲山 そううんざん'),
    ('黒部峡谷鉄道', 16, '黒部峡谷鉄道', '柳橋 やなぎばし 森石 もりいし 笹平 ささだいら 出平 だしだいら 猫又 ねこまた 小屋平 こやだいら'),
    ('立山黒部貫光', 16, '立山ケーブルカー', '美女平 びじょだいら'),
    ('立山黒部貫光', 16, '黒部ケーブルカー', '黒部湖 くろべこ 黒部平 くろべだいら'),
    ('十国峠', 22, '十国峠パノラマケーブルカー', '十国峠山麓 じゅっこくとうげさんろく 十国峠山頂 じゅっこくとうげさんちょう'),
    ('比叡山鉄道', 25, '坂本ケーブル', 'ケーブル坂本 けーぶるさかもと ほうらい丘 ほうらいおか もたて山 もたてやま ケーブル延暦寺 けーぶるえんりゃくじ'),
    ('京福電気鉄道', 26, '叡山ケーブル', 'ケーブル八瀬 けーぶるやせ ケーブル比叡 けーぶるひえい'),
    ('丹後海陸交通', 26, '天橋立ケーブルカー', '府中 ふちゅう 傘松 かさまつ'),
    ('鞍馬寺', 26, '鞍馬山鋼索鉄道', '山門 さんもん 多宝塔 たほうとう'),
    ('神戸六甲鉄道', 28, '六甲ケーブル', '六甲ケーブル下 ろっこうけーぶるした 六甲山上 ろっこうさんじょう'),
    ('こうべ未来都市機構', 28, '摩耶ケーブル', '摩耶ケーブル まやけーぶる 虹 にじ'),
    ('四国ケーブル', 37, '八栗ケーブル', '八栗登山口 やくりとざんぐち 八栗山上 やくりさんじょう'),
]


def read(name, url, expected):
    path = HERE / name
    if path.exists():
        data = path.read_bytes()
    else:
        with urlopen(url, timeout=90) as f:
            data = f.read()
    if sha256(data).hexdigest() != expected:
        raise ValueError(f'Unexpected input data in {name}')
    return data


def places():
    db = read('db.zip', DATABASE, 'c3da8f05cfb737365f97714de1e69137103f1dd02dda96974b7072a80591a0d9')
    with ZipFile(BytesIO(db)) as z:
        lines = {r['code']: r['name'] for r in json.loads(z.read('json/line.json')) if not r['closed']}
        locations = [r for r in json.loads(z.read('json/station.json')) if not r['closed']]
    assert len(locations) == 8987
    entries = []
    for r in locations:
        name, kana = r['original_name'], r['name_kana']
        primary = next(lines[c] for c in r['lines'] if c in lines)
        label = re.sub(r'\(.+?～.+?\)$', '', primary)
        if not label or label.count('(') != label.count(')'):
            label = primary.split('(')[0]
        if name in BRT and 11914 in r['lines']:
            label = '日田彦山線BRT'
        if name == '西鉄福岡（天神）':
            kana = 'にしてつふくおか（てんじん）'
        if name == '鹿島サッカースタジアム（臨）':
            name = '鹿島サッカースタジアム'
        for n, y, line in PAIRS.get(name, [(name, kana, label)]):
            entries.append((n, y, r['lat'], r['lng'], r['prefecture'], line))
    mlit = json.loads(read('stations.json', MLIT, '9cfecdd6cdbb674abdb063c00e07d4afcdab31a70beb74464ca2de7d38e6852f'))
    for operator, pref, line, pairs in SUPPLEMENTS:
        words = pairs.split()
        for name, kana in zip(words[::2], words[1::2], strict=True):
            r, = [s for s in mlit if s['operator'] == operator and s['name'] == name]
            entries.append((name, kana, round(r['lat'], 6), round(r['lng'], 6), pref, line))
    # Keep Kyushu locations together near the front for the plate browser.
    entries.sort(key=lambda p: (not 40 <= p[4] <= 46, p[1], p[4], p[0], p[2]))
    assert len(entries) == len(set(entries))
    assert all(n and y and 24 <= a < 46 and 122 < b < 146 and l and 1 <= p <= 47 for n, y, a, b, p, l in entries)
    return entries


def output(entries):
    def js(x):
        return json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    lines = sorted({s[5] for s in entries})
    codes = {v: i for i, v in enumerate(lines)}
    # Delta-free 1e-6 degree integers and repeated string tables keep the
    # resource compact. The public API contains plain names and decimal degrees.
    rows = [js([n, y, round(a*1e6), round(b*1e6), p-1, codes[l]]) for n, y, a, b, p, l in entries]
    return ('// Seo-4d696b75 station_database v20261130 + 国土数値情報 N02 2024 加工 (CC BY 4.0)\n'
            '// See sources.html and tools/STATIONS.md.\n'
            'window.ExtraStations=(()=>{\n'
            f'const prefectures={js(PREF)};\n'
            f'const lines={js(lines)};\n'
            'return [\n' + ',\n'.join(rows) +
            '\n].map(([n,k,a,b,p,l])=>[n,k,a/1e6,b/1e6,prefectures[p],lines[l]]);\n})();\n')


if __name__ == '__main__':
    entries = places()
    code = output(entries)
    (HERE / 'stations.js').write_text(code, encoding='utf-8')
    by_pref = Counter(s[4] for s in entries)
    for area, rows in [('Japan', entries), ('Kyushu', [s for s in entries if 40 <= s[4] <= 46])]:
        print(area, len(rows), 'rows,', len(set(s[0] for s in rows)), 'different names')
    print('Kyushu counts', [by_pref[i] for i in range(40, 47)])
    print(len(code.encode('utf-8')), 'bytes')
