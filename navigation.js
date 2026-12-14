/* 位置と距離はブラウザ内で計算。単位は km, km/h、測位精度のみ m。 */
(function (root) {
  'use strict';

  const rad = Math.PI / 180;
  const kmPerDegree = 6371.0088 * rad;
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
  const valid = (lat, lon) => Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    Number.isFinite(lon) && Math.abs(lon) <= 180;

  // Display only. Never feed a projected position back into locate() or status().
  function meterMotion() {
    let leg;
    const maxAge = 1250;
    function sample(now) {
      if (!leg) return null;
      const {km, speed, start, from, blend, horizon, limit} = leg;
      const elapsed = Math.max(0, now - start);
      const t = blend ? Math.min(1, elapsed / blend) : 1;
      const shownSpeed = speed == null || from.speed == null ? speed :
        from.speed + (speed - from.speed) * t;
      // Start exactly where the previous frame left off. Absorb the GPS
      // correction while travelling at the latest measured speed.
      // A late fix can leave less time than the speed transition. Finish
      // correcting the position before travel freezes to avoid rolling back.
      const progress = horizon && horizon < blend ? Math.min(1, elapsed / horizon) : t;
      const travel = (speed || 0) * Math.min(elapsed, horizon) / 3600000;
      const pos = km + travel + (from.km - km) * (1 - progress);
      return {km: clamp(pos, from.km, limit), speed: shownSpeed,
        active: elapsed < Math.max(blend, horizon)};
    }
    function update(fix, stopKm, now, age = 0) {
      const {km, speed} = fix;
      const gap = leg ? now - leg.start : Infinity;
      // Stop extrapolating just beyond one normal GPS interval. A cached
      // position must not start a new prediction window.
      const horizon = speed > 0 ? clamp(maxAge - age, 0, maxAge) : 0;
      const continuous = leg && gap >= 0 && gap <= 2500 && age < maxAge && speed !== 0 &&
        km >= leg.km && km - leg.km <= .35;
      const from = continuous ? sample(now) : {km, speed};
      const blend = continuous ? clamp(gap * .9, 100, 900) : 0;
      // Keep at least one displayed distance step before the next call,
      // unless a real fix has already placed the train closer.
      const limit = Math.max(km, stopKm - .001);
      leg = {km, speed, start: now, from, blend, horizon, limit};
    }
    return {update, sample, reset() { leg = null; }};
  }

  function build(route, stops) {
    const stations = route.stations;
    if (!stations?.length || !stops?.length || stops.some((i, j) =>
      !Number.isInteger(i) || i < 0 || i >= stations.length || (j && i <= stops[j - 1]))) {
      throw new Error('停車駅の順序をご確認ください。');
    }
    const km = [0], edges = [];
    let total = 0, a;
    for (let i = 0; i < stations.length; i++) {
      const [, lat, lon] = stations[i];
      if (!valid(lat, lon)) throw new Error('駅の座標が正しくありません。');
      const station = [lat, lon];
      if (i) {
        const points = (route.segments?.[i - 1] || []).filter(p => p && valid(p[0], p[1]));
        points.push(station);
        // 各辺の平均緯度で東西方向の縮尺を補正。補間点の重複は距離に加えない。
        for (const b of points) {
          const scale = kmPerDegree * Math.cos((a[0] + b[0]) * rad / 2);
          const x = (b[1] - a[1]) * scale, y = (b[0] - a[0]) * kmPerDegree;
          const length = Math.hypot(x, y);
          if (length > 0) {
            edges.push({ a, x, y, scale, length, start: total });
            total += length;
          }
          a = b;
        }
        km.push(total);
      }
      a = station;
    }

    const stopKm = stops.map(i => km[i]);
    const last = stopKm.length - 1;
    let prev, suspect, history;
    function reset() {
      prev = suspect = null;
      history = [];
    }
    reset();

    function approachKm(next, speed) {
      // 現在の速度で約50秒分の距離から「まもなく」。短い駅間でも前半は「次は」を保つ。
      const leg = stopKm[next] - (stopKm[next-1] ?? 0);
      return Math.min(leg * .48, clamp(Number.isFinite(speed) ? speed / 72 : 0, .7, 3.5));
    }

    function status(distance, speed) {
      const s = Number.isFinite(speed) ? Math.max(0, speed) : 0;
      const pos = clamp(distance, 0, total);
      let next = 0;
      while (next < last && stopKm[next] < pos) next++;
      let closest = next;
      if (next && pos - stopKm[next - 1] < stopKm[next] - pos) closest--;
      const here = stopKm[closest];
      const delta = Math.abs(pos - here);
      // 短い電停間で停車範囲が重ならないよう調整。通過駅は対象外。
      const radius = Math.min(0.095, .25 * (here - (stopKm[closest-1] ?? -Infinity)),
        .25 * ((stopKm[closest+1] ?? Infinity) - here));
      // Keep counting down on approach, even at walking speed. The wider
      // platform radius only applies once the remaining metres round to zero.
      const reached = here - pos < .0005;
      const at = (reached && delta <= radius && s <= 15) || (pos >= stopKm[last] && closest === last);
      if (at) next = closest;
      else if (pos >= stopKm[next] && next < last) next++;
      return { at, next, soon: !at && stopKm[next] - pos <= approachKm(next, s), terminal: next === last };
    }

    function project(lat, lon, dt) {
      const predicted = prev ? prev.km + (prev.speed || 0) * dt / 3600 : 0;
      let best = null;
      for (const e of edges) {
        const x = (lon - e.a[1]) * e.scale, y = (lat - e.a[0]) * kmPerDegree;
        const t = clamp((x * e.x + y * e.y) / (e.length * e.length), 0, 1);
        const error = Math.hypot(x - t * e.x, y - t * e.y);
        const progress = e.start + t * e.length;
        // 交差・並走区間では直近の進行位置に近い線路を優先。
        // 小倉などの折り返しで同じ線路を二度通る場合も、列車の進行方向を優先。
        const backward = prev ? Math.max(0, prev.km - progress) : 0;
        const continuity = prev && dt < 30 ?
          Math.min(.085, .22 * Math.abs(progress - predicted)) + Math.min(.04, backward * .4) : 0;
        const score = error + continuity;
        if (!best || score < best.score) {
          // 補間点のない長い駅間はカーブのずれを許容。端点付近の許容幅は小さく保つ。
          const reach = Math.min(t, 1 - t) * e.length;
          best = { km: progress, error, score, margin: .16 + Math.min(3.5, reach * .5) };
        }
      }
      if (best) return best;
      const [, y, x] = stations[0];
      return { km: 0, error: Math.hypot(lat - y, (lon - x) * Math.cos(y * rad)) * kmPerDegree, margin: .16 };
    }

    function plausible(h, p) {
      // 400 km/h の移動、両端の測位誤差と線形補正の余裕を含む。
      return Math.abs(p.km - h.km) <= .10 + (h.accuracy + p.accuracy) / 1000 + (p.time - h.time) / 9000;
    }

    function speedOf(reading, p) {
      if (Number.isFinite(reading) && reading >= 0 && reading * 3.6 <= 400) {
        return reading < .25 ? 0 : reading * 3.6;
      }
      // 速度が未提供なら直近数秒の移動から推定。精度より細かな揺らぎは無視。
      const h = history[0];
      if (!h) return null;
      const dt = (p.time - h.time) / 1000;
      if (dt < .8 || dt > 15) return null;
      const delta = Math.abs(p.km - h.km);
      const noise = Math.max(.004, (h.accuracy + p.accuracy) * .0006);
      if (delta < noise) return dt >= 3 && noise < .04 ? 0 : null;
      const speed = delta / dt * 3600;
      return speed <= 400 ? speed : null;
    }

    function locate(position) {
      const {latitude: lat, longitude: lon, accuracy: acc, speed} = position?.coords || {};
      const accuracy = Number.isFinite(acc) && acc >= 0 ? acc : Infinity;
      const timed = Number.isFinite(position?.timestamp);
      const time = timed ? position.timestamp : Date.now();
      const fail = error => ({ km: prev?.km ?? 0, speed: null, error, offRoute: true, accuracy });
      if (!valid(lat, lon)) return fail(Infinity);
      const dt = prev ? (time - prev.time) / 1000 : 0;
      const fix = project(lat, lon, dt);
      if (accuracy > 250 || fix.error > fix.margin + accuracy / 1000 || dt < 0) return fail(fix.error);
      const p = {km: fix.km, time, accuracy};
      if (timed && prev && dt < 60 && !plausible(prev, p)) {
        // 単発の位置飛びを棄却。次の測位でも同じ位置なら復帰する。
        if (!suspect || time <= suspect.time || !plausible(suspect, p)) {
          suspect = p;
          return fail(fix.error);
        }
        reset();
      }
      suspect = null;
      if (prev && dt >= 60) reset();
      if (prev && prev.km > p.km && prev.km - p.km < Math.max(.065, accuracy / 500)) p.km = prev.km;
      history = history.filter(h => time - h.time <= 6000);
      p.speed = speedOf(speed, p);
      if (!history.length || time - history[history.length - 1].time >= 200) history.push(p);
      prev = p;
      return { km: p.km, speed: p.speed, error: fix.error, offRoute: false, accuracy };
    }
    function pointAt(distance) {
      const d=clamp(distance,0,total);
      let l=0,h=edges.length-1;
      if(h<0)return stations[0].slice(1,3);
      while(l<h){const mid=Math.ceil((l+h)/2);if(edges[mid].start>d)h=mid-1;else l=mid;}
      const e=edges[l],f=clamp((d-e.start)/e.length,0,1);
      return [e.a[0]+e.y*f/kmPerDegree,e.a[1]+e.x*f/e.scale];
    }
    return { km, locate, status, reset, pointAt, approachKm };
  }

  root.RailNav = { build, meterMotion };
})(window);
