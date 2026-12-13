"""Build a dated index of Shinkansen services calling in Kyushu.

Match station sequences and times against the three existing 9shuu snapshots.
Use the same calendar input as build_local.cjs. No external fetches.
"""
from collections import defaultdict
import csv
import datetime as dt
import hashlib
import io
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
FAMILIES = re.compile(r'(のぞみ|ひかり|こだま|さくら|みずほ|つばめ|かもめ)([0-9]+)号')
def kyushu_stations():
    routes = json.loads((ROOT/'routes.js').read_text().split('=', 1)[1].strip().rstrip(';'))
    return {'小倉'} | {s[0] for r in routes if r['id'] in ('kyushu-shinkansen', 'nishi-kyushu-shinkansen')
                       for s in r['stations']}


KYUSHU = kyushu_stations()


def previous(project):
    routes = json.loads((project/'data/train-routes-kyushu.json').read_bytes())['routes']
    meta = (ROOT/'jr/calendar.js').read_text().split('window.JRCalendar=')[1].strip().rstrip(';')
    refs = defaultdict(list)
    seen = set()
    for day, digest in json.loads(meta)['inputs']:
        data = (project/'dist/data/journeys'/f'{day}.json').read_bytes()
        assert hashlib.sha256(data).hexdigest() == digest
        snapshot = json.loads(data)
        for key, calls in snapshot['trips']:
            if key in seen:
                continue
            seen.add(key)
            labels = {snapshot['services'][s][0].replace(' ', '') for _, _, _, s, *_ in calls
                      if s >= 0 and snapshot['services'][s][1] == 'shinkansen'}
            if not labels:
                continue
            seq = [r['station'] for r in routes[key]['stops']]
            assert len(seq) == len(calls)
            for label in labels:
                refs[label].append((key, seq, calls))
    return refs


def minute(clock):
    h, m, s = map(int, clock.split(':'))
    assert 0 <= h <= 26 and 0 <= m < 60 and s == 0
    return h*60 + m


def services(z):
    def read(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name+'.txt'), encoding='utf-8-sig'))

    info = next(read('feed_info'))
    assert info['feed_publisher_name'] == 'jr-gtfs'
    start, end = (dt.date.fromisoformat(info[k]) for k in ('feed_start_date', 'feed_end_date'))
    stations = {s['stop_id']: re.sub(r'\([^)]+\)$', '', s['stop_name']) for s in read('stops')}
    labels = {r['route_id']: r['route_short_name'] for r in read('routes')
              if r['agency_id'] == 'JR' and r['route_type'] == '101'}
    trips = {t['trip_id']: (labels[t['route_id']], t['service_id']) for t in read('trips')
             if t['route_id'] in labels}

    # Skip unrelated rows without parsing the rest of the nationwide CSV.
    def select(name, key, ids):
        with z.open(name+'.txt') as stream:
            header = next(stream).decode('utf-8-sig').strip().split(',')
            assert header[0] == key
            lines = (row.decode() for row in stream if row.partition(b',')[0] in ids)
            yield from csv.DictReader(lines, fieldnames=header)

    calls = defaultdict(list)
    for r in select('stop_times', 'trip_id', {t.encode() for t in trips}):
        seq = calls[r['trip_id']]
        a, d = minute(r['arrival_time']), minute(r['departure_time'])
        assert int(r['stop_sequence']) == len(seq) and a <= d and (not seq or a >= seq[-1][2])
        seq.append((stations[r['stop_id']], a, d))
    eligible = {t for t, seq in calls.items() if any(name in KYUSHU for name, _, _ in seq)}
    active = defaultdict(set)
    for r in select('calendar_dates', 'service_id', {trips[t][1].encode() for t in eligible}):
        day = dt.date.fromisoformat(r['date'])
        assert start <= day <= end
        dates = active[r['service_id']]
        if r['exception_type'] == '1':
            dates.add((day-start).days)
        else:
            assert r['exception_type'] == '2'
            dates.discard((day-start).days)
    merged = defaultdict(set)
    used = defaultdict(set)
    for tid in sorted(eligible):
        label, service = trips[tid]
        days = active[service]
        if not days:
            continue
        assert FAMILIES.fullmatch(label) and not used[label].intersection(days), label
        used[label].update(days)
        merged[label, tuple(calls[tid])].update(days)
    return start, end, merged


def build(project, source):
    refs = previous(project)
    with ZipFile(source) as z:
        start, end, rows = services(z)
    paths, days, runs = [], [], []

    def intern(table, item):
        if item not in table:
            table.append(item)
        return table.index(item)

    for (label, calls), dates in sorted(rows.items()):
        family, number = FAMILIES.fullmatch(label).groups()
        stations = [s for s, _, _ in calls]
        active = ''.join('1' if i in dates else '0' for i in range((end-start).days+1))
        # Some snapshots combine a Relay Kamome and a Kamome, or continue
        # to Hakata-Minami. Only use the matching section and its own termini.
        best = None
        for key, seq, old in refs[label]:
            if stations[0] not in seq:
                continue
            offset = seq.index(stations[0])
            if seq[offset:offset+len(stations)] != stations:
                continue
            if all((i == 0 or old[offset+i][1] == a) and
                   (i == len(calls)-1 or old[offset+i][2] == d)
                   for i, (_, a, d) in enumerate(calls)):
                best = (key, offset)
                break
        ref, offset = best or (-1, 0)
        # Always allow boarding in Kyushu, even without a first archive
        # download. For additional services, store the new calls as well.
        local = []
        for i, (s, a, d) in enumerate(calls):
            if not best or i in (0, len(calls)-1) or s in KYUSHU:
                local.append([i, a if i else -1, d if i < len(calls)-1 else -1])
        runs.append([family, number, intern(paths, stations), intern(days, active), ref, offset, local])
    assert len(runs) and len(paths)
    def encode(data):
        return json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    meta = dict(start=start.isoformat(), end=end.isoformat(), paths=paths, days=days)
    js = '// Generated by tools/build_shinkansen.py. See sources.html.\n'
    js += 'window.JRShinkansenCalendar=' + encode(meta)[:-1] + ',"runs":[\n'
    js += ',\n'.join(map(encode, runs)) + '\n]};\n'
    (ROOT/'jr/shinkansen-calendar.js').write_text(js, encoding='utf-8')
    print(start, end, len(paths), 'paths,', len(runs), 'patterns,', sum(r[4]>=0 for r in runs), 'matched')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]))
