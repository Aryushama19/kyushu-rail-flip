"""Generate the public Kyushu route dataset. See SOURCES.md for data licenses."""
from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import heapq
import json
import math
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
STATIONS = 'https://raw.githubusercontent.com/Seo-4d696b75/station_database/v20261130/out/main/json.zip'
MLIT = 'https://raw.githubusercontent.com/antfu/mlit-json/8e19627dc5db492ea4a3d9fd8501d5ccb862ef28/data/'

def read_source(file, url, digest):
    saved = HERE / file
    if saved.exists():
        raw = saved.read_bytes()
    else:
        with urlopen(url, timeout=90) as stream:
            raw = stream.read()
    if sha256(raw).hexdigest() != digest:
        raise ValueError(f'{file} has changed, please verify the source version')
    return raw

archive = ZipFile(BytesIO(read_source('db.zip', STATIONS, 'c3da8f05cfb737365f97714de1e69137103f1dd02dda96974b7072a80591a0d9')))
national = json.loads(read_source('stations.json', MLIT+'stations.json', '9cfecdd6cdbb674abdb063c00e07d4afcdab31a70beb74464ca2de7d38e6852f'))
sections = json.loads(read_source('sections.json', MLIT+'sections.json', '9f263c23235adb796d039fc3a99641056de78c55d6ec5b07b1f5d9be8305a7a6'))

def stations(code, start=None, end=None):
    rows = json.loads(archive.read(f'json/line/{code}.json'))['station_list']
    points = [[x['original_name'],x['lat'],x['lng'],x['name_kana']] for x in rows if not x['closed']]
    names = [p[0] for p in points]
    return points[names.index(start) if start else 0:names.index(end)+1 if end else len(points)]

def concatenate(*parts):
    merged = []
    for part in parts:
        if isinstance(part, int):
            part = stations(part)
        if merged:
            assert merged[-1][0] == part[0][0], (merged[-1],part[0])
            merged.extend(part[1:])
        else:
            merged = list(part)
    return merged

routes = []
def route(identifier, name, itinerary, company='JR九州'):
    points = [list(row) for row in concatenate(itinerary)]
    for p in points:
        if p[0]=='西鉄福岡（天神）':
            p[3]='にしてつふくおか（てんじん）'
    if name.startswith('くま川'):
        points[0] = ['人吉温泉', *points[0][1:3],'ひとよしおんせん']
    assert len(set(p[0] for p in points)) == len(points), name
    assert len(points) >= 2 and all(30 < a < 36 and 128 < b < 140 for _, a, b, _ in points)
    routes.append(dict(id=identifier, name=name, company=company, stations=points))

# Split branches before joining through routes. Some input lines contain both branches.
kagoshima = concatenate(stations(11902,'門司港'),11903)
nippo = concatenate(stations(11906,'小倉'),11907)
nagasaki = concatenate(stations(11905,end='現川'))+stations(11905,'浦上')
old_nagasaki = stations(11905,'諫早','喜々津')+stations(11905,'東園')
route('kyushu-shinkansen','九州新幹線',1010)
route('nishi-kyushu-shinkansen','西九州新幹線',1012)
route('sanyo-shinkansen','山陽新幹線',1003,'JR西日本')
route('sanyo-kyushu','山陽・九州新幹線',concatenate(1003,1010),'JR西日本・JR九州')
route('kagoshima','鹿児島本線',kagoshima)
route('kagoshima-south','鹿児島本線（川内〜鹿児島）',11904)
route('nippo','日豊本線',nippo)
route('nagasaki','長崎本線',nagasaki)
route('nagasaki-nagayo','長崎本線（長与経由）',old_nagasaki)
route('sasebo','佐世保線',11918)
route('omura','大村線',11922)
route('kyudai','久大本線',11913)
route('hohi','豊肥本線',11923)
route('kashii','香椎線',concatenate(11916,11917))
route('sasaguri','篠栗線',11908)
route('chikuho','筑豊本線',concatenate(11910,11911,11912))
route('fukuhoku','福北ゆたか線',concatenate(stations(11902,'黒崎','折尾'),11911,11908))
route('chikuhi','筑肥線',11909)
route('chikuhi-west','筑肥線（西唐津〜伊万里）',11920)
route('karatsu','唐津線',11921)
route('hitahiko','日田彦山線',stations(11914,end='添田'))
route('gotoji','後藤寺線',11915)
route('misumi','三角線',11924)
route('hisatsu','肥薩線',11926)
route('kitto','吉都線',11929)
route('miyazaki-airport','宮崎空港線',11927)
route('nichinan','日南線',11928)
route('ibusuki','指宿枕崎線',11930)
route('sanyo','山陽本線',stations(11902,end='下関')+stations(11902,'門司','小倉'))
route('hakata-minami','博多南線',11901,'JR西日本')

# Through trains crossing infrastructure boundaries
tosu = stations(11903,end='鳥栖')
kohoku = concatenate(tosu,stations(11905,end='江北'))
haiki = stations(11918,end='早岐')
route('hakata-oita','鹿児島・日豊本線',concatenate(stations(11902,'小倉')[::-1][:-2]+stations(11902,'小倉','小倉'),stations(11906,'小倉'),stations(11907,end='宮崎')))
route('hakata-takeo','長崎・佐世保線',concatenate(kohoku,11918))
route('hakata-htb','長崎・佐世保・大村線',concatenate(kohoku,haiki,stations(11922,end='ハウステンボス')))
route('hakata-hizenkashima','鹿児島・長崎本線',concatenate(tosu,stations(11905,end='肥前鹿島')))
route('hakata-yufu','鹿児島・久大本線',concatenate(stations(11903,end='久留米'),11913,stations(11906,'別府','大分')[::-1]))
route('sasebo-nagasaki','大村・長崎本線',concatenate(stations(11918,'早岐')[::-1],11922,nagasaki[nagasaki.index(next(p for p in nagasaki if p[0]=='諫早')):]))
route('miyazaki-oita','日豊本線・宮崎空港線',concatenate(stations(11906,'別府'),stations(11907,end='宮崎'),11927))
route('aso','豊肥・日豊本線',concatenate(11923,stations(11906,'別府','大分')[::-1]))
route('shimonoseki-hakata','山陽・鹿児島本線',stations(11902,end='下関')+stations(11902,'門司'))
route('subway-chikuhi','空港線・筑肥線',concatenate(99905,11909),'福岡市地下鉄・JR九州')
route('nishitetsu-dazaifu','天神大牟田・太宰府線',concatenate(stations(36001,end='西鉄二日市'),36002),'西日本鉄道')
route('nishitetsu-amagi','甘木・天神大牟田線',concatenate(stations(36003)[::-1],stations(36001,'宮の陣')),'西日本鉄道')

operators = {26:'西日本鉄道',229:'甘木鉄道',230:'平成筑豊鉄道',231:'福岡市地下鉄',
    232:'北九州高速鉄道',233:'筑豊電気鉄道',234:'松浦鉄道',235:'島原鉄道',
    236:'長崎電気軌道',237:'熊本電気鉄道',238:'南阿蘇鉄道',239:'くま川鉄道',
    240:'肥薩おれんじ鉄道',241:'熊本市交通局',242:'鹿児島市交通局'}
labels = {99901:'甘木鉄道甘木線',99908:'北九州モノレール',99909:'筑豊電気鉄道線',
    99910:'松浦鉄道西九州線',99912:'島原鉄道線',99921:'肥薩おれんじ鉄道線'}
for l in json.loads(archive.read('json/line.json')):
    code = l['code']
    if l.get('company_code') in operators and code != 99911 and not l['closed']:
        route('line-'+str(code),labels.get(code,l['name']),concatenate(99910,99911) if code==99910 else code,operators[l['company_code']])
for company, identifier, name, start in [('皿倉登山鉄道','sarakura','皿倉山ケーブルカー','山麓'), ('ラクテンチ','rakutenchi','別府ラクテンチケーブル線','雲泉寺')]:
    coords = [[x['name'],x['lat'],x['lng'],{'山麓':'さんろく','山上':'さんじょう','雲泉寺':'うんせんじ','乙原':'おとばる'}[x['name']]] for x in national if x['operator']==company]
    route(identifier,name,sorted(coords,key=lambda p:p[0]!=start),company)
# A separate continuation for trains going east of Shin-Osaka. Do not
# shift stored station indices on the existing Sanyo route.
route('tokaido-shinkansen','東海道新幹線',1002,'JR東海')
assert len({r['id'] for r in routes})==len(routes)
def save():
    dataset = json.dumps(routes,ensure_ascii=False,separators=(',',':'))+'\n'
    (HERE/'routes.json').write_text(dataset,encoding='utf-8')
    print(f"{len(routes)} routes / {len(set(p[0] for r in routes for p in r['stations']))} station names / {len(dataset.encode())} bytes")

# Use one network per service family so that parallel routes (e.g. shinkansen
# and local trains) and different operators are never conflated.
def network(row):
    operator, line = row['operator'], row['line']
    if operator=='東海旅客鉄道':
        return line if line=='東海道新幹線' else None
    if operator in ('九州旅客鉄道','西日本旅客鉄道'):
        if '新幹線' in line or line=='博多南線':
            return 'shinkansen' if line in ('九州新幹線','山陽新幹線') else line
        if operator=='九州旅客鉄道' and line in ('香椎線','山陽線'):
            return line
        return 'JR九州' if operator=='九州旅客鉄道' else None
    if operator=='福岡市':
        return line
    return {'熊本市':'熊本市交通局','鹿児島市':'鹿児島市交通局'}.get(operator,operator)

def network_for(route, station_name):
    identifier=route['id']
    if identifier=='tokaido-shinkansen':
        return '東海道新幹線'
    if identifier=='kashii':
        return '香椎線'
    if station_name=='下関':
        return '山陽線'
    if identifier=='nishi-kyushu-shinkansen':
        return '西九州新幹線'
    if '新幹線' in route['name']:
        return 'shinkansen'
    if identifier=='hakata-minami':
        return '博多南線'
    if identifier=='subway-chikuhi':
        if station_name in [p[0] for p in stations(99905)]:
            return '1号線(空港線)'
        return 'JR九州'
    return {'line-99905':'1号線(空港線)','line-99906':'2号線(箱崎線)','line-99907':'3号線(七隈線)'}.get(identifier,route['company'])

def distance(a,b):
    return math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*111195*math.cos((a[0]+b[0])*math.pi/360))

def projection(p,a,b):
    dy=b[0]-a[0]
    dx=(b[1]-a[1])*0.84
    t = ((p[0]-a[0])*dy+(p[1]-a[1])*0.84*dx)/(dx*dx+dy*dy) if dx or dy else 0
    t = max(0,min(1,t))
    return a[0]+dy*t,a[1]+(b[1]-a[1])*t

def simplify(points,tolerance=6):
    if len(points)<3:
        return points
    first,last=points[0],points[-1]
    gap,index=max((distance(p,projection(p,first,last)),i) for i,p in enumerate(points[1:-1],1))
    if gap<=tolerance:
        return [first,last]
    return simplify(points[:index+1],tolerance)[:-1]+simplify(points[index:],tolerance)

used = {network_for(r,p[0]) for r in routes for p in r['stations']}
centres = defaultdict(list)
for row in national:
    centres[network(row),row['name']].append((row['lat'],row['lng']))
graphs = defaultdict(lambda:defaultdict(dict))
cells = defaultdict(list)
def cell(p):
    return int(p[0]*100),int(p[1]*100)
for row in sections:
    group=network(row)
    if group not in used:
        continue
    vertices=[(lat,lng) for lng,lat in row['coordinates']]
    graph=graphs[group]
    for a,b in zip(vertices,vertices[1:]):
        if a==b:
            continue
        graph[a][b]=graph[b][a]=distance(a,b)
        i,j=cell(a)
        k,l=cell(b)
        for x in range(min(i,k)-1,max(i,k)+2):
            for y in range(min(j,l)-1,max(j,l)+2):
                cells[group,x,y].append((a,b))

cache={}
def vertices(group,p):
    if (group,p) not in cache:
        edges=[]
        for a,b in cells[group,*cell(p)]:
            nearest=projection(p,a,b)
            edges.append((distance(nearest,p),a,b))
        shortest=min(edges)[0] if edges else float('inf')
        if shortest>140:
            print('Far from tracks',group,p,round(shortest,1))
        ends=set()
        for d,a,b in edges:
            if d<=min(250,shortest+30):
                ends.update((a,b))
        cache[group,p]=[(distance(p,v),v) for v in sorted(ends)]
    return cache[group,p]

def path(group,a,b):
    initial=vertices(group,a)
    terminal={x:d for d,x in vertices(group,b)}
    graph=graphs[group]
    queue=list(initial)
    heapq.heapify(queue)
    best={x:d for d,x in initial}
    previous={}
    final=None
    limit=4*distance(a,b)+2500
    while queue:
        d,v=heapq.heappop(queue)
        if d>limit:
            break
        if best[v]<d:
            continue
        if v in terminal and d+terminal[v]<limit:
            final=v
            limit=d+terminal[v]
        for w,gap in graph[v].items():
            alt=d+gap
            if alt<best.get(w,limit):
                best[w]=alt
                previous[w]=v
                heapq.heappush(queue,(alt,w))
    if final is None:
        return None
    path=[final]
    while path[-1] in previous:
        path.append(previous[path[-1]])
    return path[::-1]

unmatched=set()
for route in routes:
    rows=route['stations']
    for p in rows:
        group=network_for(route,p[0])
        same=centres[group,p[0]]
        if group=='JR九州' and p[0]=='小倉':
            same=[(33.886923,130.883253)]
        if group=='JR九州' and p[0]=='折尾' and route['id'] not in ('chikuho','fukuhoku'):
            same=[(33.863903,130.711627)]
        if p[0]=='宮の陣' and route['id']!='line-36001':
            same=[(33.328970,130.530770)]

        if same:
            centre=min(same,key=lambda q:distance(p[1:3],q))
            gap=distance(centre,p[1:3])
            if gap<900:
                p[1:3]=centre
            else:
                print('Large displacement',p,centre)
        else:
            unmatched.add((group,p[0]))
    route['segments']=[]
    for p,q in zip(rows,rows[1:]):
        group=network_for(route,q[0])
        a,b=tuple(p[1:3]),tuple(q[1:3])
        if p[0]=='下関':
            group='山陽線'
        route_shape=path(group,a,b)
        if route_shape is None:
            raise ValueError(f"Missing shape {route['id']} {p[0]} → {q[0]}")
        points=simplify([a,*route_shape,b])
        length=sum(distance(x,y) for x,y in zip(points,points[1:]))
        if length/distance(a,b)>2.4:
            print('Circuitous',p[0],q[0],round(length),round(distance(a,b)))
        route['segments'].append([[round(y,5),round(x,5)] for y,x in points[1:-1]])
# Keep the station_database position for stations absent or labelled
# differently in N02, including new stations since the 2024 edition.
print('Using station_database coordinates for',len(unmatched),'station names')
east=routes.pop()
assert len(east['stations'])==17 and len(east['segments'])==16
assert east['stations'][-1]==routes[2]['stations'][0]
header='// 東海道新幹線の線形。国土数値情報（N02）2024年度・station_database v20261130 を加工。CC BY 4.0、tools/SOURCES.md 参照。\n'
(HERE.parent/'jr/tokaido.js').write_text(header+'window.JRTokaido='+json.dumps(east,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
assert len(routes)==73
assert all(len(r['segments'])==len(r['stations'])-1 for r in routes)
assert all(p[-1] for r in routes for p in r['stations'])
assert all(len(r['stations'])==n for r,n in zip(routes,[12,5,19,30]))
save()
