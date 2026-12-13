"""Build the static timetable for Fukuoka City Subway and two Kumamoto operators.

Python 3.11+, openpyxl, xlrd. Set --download to update local source files. Inspect
new releases before updating the applicability dates or adding a new service.
"""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import os
from collections import Counter, defaultdict
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import openpyxl
import xlrd

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
SRC = {
    'kumamoto.zip': 'https://api.gtfs-data.jp/v2/organizations/kumamoto-shiden/feeds/kumamotoshiden/files/feed.zip',
    'kumaden.zip': 'https://api.gtfs-data.jp/v2/organizations/kumamotodentetsu/feeds/kumamotodentetsu/files/feed.zip',
    'fukuoka.csv': 'https://data.bodik.jp/ja/dataset/caf51a86-c429-4e15-a033-658de1de1945/resource/5a25672e-f6c4-4910-a15a-61d9ecdacb40/download/subway202607-3.csv',
    'kukohakozaki_timetable.xls': 'https://subway.city.fukuoka.lg.jp/subway/about/data/kukohakozaki_timetable.xls',
    'nanakuma_timetable.xlsx': 'https://subway.city.fukuoka.lg.jp/subway/about/data/nanakuma_timetable.xlsx',
}

# Holiday calendar, April 2026 to December 2027 (inclusive).
# https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
HOLIDAYS = (
    20260429,20260503,20260504,20260505,20260506,20260720,20260811,20260921,
    20260922,20260923,20261012,20261103,20261123,
    20270101,20270111,20270211,20270223,20270321,20270322,20270429,20270503,
    20270504,20270505,20270719,20270811,20270920,20270923,20271011,20271103,20271123,
)
WEEK = 'sunday monday tuesday wednesday thursday friday saturday'.split()
stations = []
profiles = []
services = []
patterns = []
summary = Counter()
events = Counter()

def intern(rows, row):
    try:
        return rows.index(row)
    except ValueError:
        rows.append(row)
        return len(rows) - 1

def station(name, lat, lon):
    assert 30 < float(lat) < 34 and 129 < float(lon) < 131
    return intern(stations, [name, float(lat), float(lon)])

def add(company, line, service, points, destination=None):
    assert len(points) >= 2
    assert len(set(st for st,_,_ in points)) == len(points)
    assert all(0 <= a <= d < 48*60 for _,a,d in points)
    assert all(l[2] <= r[1] for l,r in zip(points,points[1:])), (line,points)
    summary[company, service[0]] += 1
    events[company, service[0]] += len(points)
    first = points[0][1]
    prof = [[st,a-first,d-first] for st,a,d in points]
    dest = destination or stations[points[-1][0]][0]
    key = [company, line, intern(services,service), intern(profiles,prof), dest]
    patterns.append([*key, first])

def hhmm(v):
    h,m,s = map(int,v.split(':'))
    assert 0<=m<60 and s==0
    return 60*h+m

def load_gtfs(company, path):
    with ZipFile(path) as z:
        def table(name):
            with z.open(name+'.txt') as f:
                return list(csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig')))
        info, = table('feed_info')
        cal={}
        for c in table('calendar'):
            name = c['service_id']
            assert c['start_date'] >= info['feed_start_date'] and c['end_date'] <= info['feed_end_date']
            cal[name] = [name, int(c['start_date']), int(c['end_date']), ''.join(c[k] for k in WEEK), [], []]
        for ex in table('calendar_dates'):
            cal[ex['service_id']][int(ex['exception_type'])+3].append(int(ex['date']))
        routes={r['route_id']:r['route_long_name'] for r in table('routes') if r['route_type'] in ('0','2')}
        stops={r['stop_id']:station(r['stop_name'],r['stop_lat'],r['stop_lon']) for r in table('stops') if r['location_type']=='0'}
        points=defaultdict(list)
        for s in table('stop_times'):
            points[s['trip_id']].append((int(s['stop_sequence']),stops[s['stop_id']],hhmm(s['arrival_time']),hhmm(s['departure_time'])))
        for tr in table('trips'):
            seq=points.pop(tr['trip_id'])
            add(company, routes[tr['route_id']], cal[tr['service_id']], [(sid,a,d) for _,sid,a,d in sorted(seq)])
        assert not points

def sheets():
    a=xlrd.open_workbook('kukohakozaki_timetable.xls')
    for s in a.sheets():
        yield s.name, [s.row_values(i) for i in range(s.nrows)], False
    b=openpyxl.load_workbook('nanakuma_timetable.xlsx',data_only=True,read_only=True)
    for s in b:
        yield s.title, list(s.values), True
    b.close()

def minutes(t):
    if isinstance(t,float):
        minute=round(t*1440)
    elif isinstance(t,dt.timedelta):
        minute=int(t.total_seconds()//60)
    else:
        minute=t.hour*60+t.minute
    return minute+1440 if minute<4*60 else minute

def load_subway():
    coords = {}
    with open('fukuoka.csv', encoding='cp932') as f:
        for s in csv.DictReader(f):
            name = s['名称'].split('　')[-1].split('駅')[0]
            coords[name] = station(name,s['緯度'],s['経度'])
    for title,grid,nanakuma in sheets():
        service=title[1:3]
        mask={'平日':'0111110','土曜':'0000001','休日':'1000000'}[service]
        cal=[service, 20261121 if nanakuma else 20260401, 20271231, mask,
             HOLIDAYS if service=='休日' else [], HOLIDAYS if service!='休日' else []]
        blockrows = 23 if nanakuma else 26
        assert len(grid)==blockrows*2+1
        for base in (0,blockrows):
            assert grid[base][0]=='始発' and grid[base+1][0]=='行先'
            for col in range(2,len(grid[base])):
                origin, dest = grid[base][col],grid[base+1][col]
                rows=[]
                for row in grid[base+3:base+blockrows-2]:
                    if row[col] in (None,''): continue
                    name=row[0].removesuffix('(福岡県)')
                    m=minutes(row[col])
                    rows.append((name,m,m))
                if not rows:
                    assert not origin and not dest
                    continue
                assert origin and dest and (origin==rows[0][0] or rows[0][0]=='姪浜'), (origin,rows)
                assert dest==rows[-1][0] or rows[-1][0]=='姪浜', (dest,rows)
                line = '七隈線' if nanakuma else '箱崎線' if '貝塚' in (origin,dest) else '空港線'
                add('福岡市地下鉄',line,cal,[(coords[name],a,d) for name,a,d in rows],dest)

def write_js():
    assert len(patterns)==sum(summary.values())
    print('Trips',sum(summary.values()),dict(summary))
    print('Stop times',sum(events.values()),dict(events))
    print('Stops',len(stations),'profiles',len(profiles))
    def compact(x):
        return json.dumps(x,ensure_ascii=False,separators=(',',':'))
    rows = sorted(patterns,key=lambda r:r[-1])
    js = """// Static timetable derived from 福岡市交通局 CC BY 4.0, 熊本市交通局 CC BY 2.1 JP,
// 熊本電鉄 CC0 1.0. See sources.html for credits, coverage and dates.
(() => {
  'use strict';
"""
    for tag,obj in [('stations',stations), ('services',services), ('profiles',profiles), ('rows',rows)]:
        js += f'  const {tag} = [\n    ' + ',\n    '.join(map(compact,obj)) + '\n  ];\n'
    js += r"""
  const routeIds = {空港線:'line-99905',箱崎線:'line-99906',七隈線:'line-99907',本線:'line-99917',上熊本線:'line-99918',A系統:'line-99922',B系統:'line-99923'};
  const lines = Object.keys(routeIds);
  // date is the local service date in Japan. After-midnight services use minutes >= 1440.
  function trips(date) {
    if (date === undefined) date = new Date(Date.now() + 32400000).toISOString().slice(0, 10);
    if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) return [];
    const t = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(t.getTime()) || date !== t.toISOString().slice(0, 10)) return [];
    const day = Number(date.replaceAll('-', ''));
    const active = services.map(([,start,end,mask,added,removed]) =>
      added.includes(day) || (day >= start && day <= end && mask[t.getUTCDay()] === '1' && !removed.includes(day))
    );
    const result = [];
    rows.forEach(([company,line,service,profile,destination,first],i) => {
      if (!active[service]) return;
      const stops = profiles[profile].map(([id,arrival,departure]) =>
        [...stations[id], first + arrival, first + departure]);
      result.push({id:'tt'+i, routeId:routeIds[line],company,line,kind:'普通',name:'',number:'',destination,stops});
    });
    return result;
  }
  window.KyushuTimetable = {lines,trips};
})();
"""
    Path('timetable.js').write_text(js,encoding='utf-8')

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--download',action='store_true')
    args=cli.parse_args()
    for path,url in SRC.items():
        if args.download:
            with urlopen(url, timeout=60) as response:
                Path(path).write_bytes(response.read())
        print(hashlib.sha256(Path(path).read_bytes()).hexdigest(),path)
    load_subway()
    load_gtfs('熊本電鉄','kumaden.zip')
    load_gtfs('熊本市電','kumamoto.zip')
    write_js()
