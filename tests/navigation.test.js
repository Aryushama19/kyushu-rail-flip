// node --test tests/navigation.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('../navigation.js');
const { build, meterMotion } = window.RailNav;

const route = {
  stations: [['A', 33, 130], ['B', 33.01, 130], ['C', 33.02, 130], ['D', 33.04, 130]]
};
function fix(lat, speed = null, timestamp = 0, accuracy = 8, lon = 130) {
  return { coords: {latitude: lat, longitude: lon, accuracy, speed}, timestamp };
}
function near(actual, expected, tolerance = .001) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected);
}

test('計器は実測値を変えずに補間し、途中で次の測位が入っても表示を連続させる', () => {
  const m = meterMotion();
  const fix = Object.freeze({km: 1, speed: 180});
  m.update(fix, 8, 0);
  near(m.sample(1000).km, 1.05);
  m.update({km: 1.06, speed: 187.2}, 8, 1000);
  near(m.sample(1000).km, 1.05);
  const midway = m.sample(1450);
  near(midway.speed, 183.6);
  near(midway.km, 1.0784);
  m.update({km: 1.08, speed: 162}, 8, 1450);
  assert.deepEqual(m.sample(1450), midway);
  near(m.sample(1900).speed, 162);
  m.reset();
  assert.equal(m.sample(2000), null);
});

test('遅れて届いた測位で残距離が逆戻りせず、受信が途切れても進み続けない', () => {
  const m = meterMotion();
  m.update({km: 0, speed: 288}, 8, 0);
  m.update({km: .032, speed: 288}, 8, 1000, 600);
  let last = .08;
  for (let t = 1000; t <= 2000; t += 10) {
    const {km} = m.sample(t);
    assert.ok(km >= last && km <= .084001);
    last = km;
  }
  assert.equal(m.sample(2000).active, false);
  near(m.sample(20000).km, .084);
  m.update({km: 2, speed: 72}, 8, 20000, 3000);
  near(m.sample(22000).km, 2);
});

test('次の停車駅を予測で越えず、停車中・速度不明時は先へ進めない', () => {
  const m = meterMotion();
  m.update({km: .95, speed: 216}, 1, 0);
  near(m.sample(1500).km, .999, .00001);
  m.update({km: .9994, speed: 20}, 1, 1500);
  near(m.sample(2900).km, .9994, .00001);
  m.update({km: 1, speed: 0}, 1, 2900);
  assert.deepEqual(m.sample(2900), {km: 1, speed: 0, active: false});
  near(m.sample(6000).km, 1);
  m.update({km: 1.1, speed: null}, 8, 6000);
  assert.deepEqual(m.sample(7500), {km: 1.1, speed: null, active: false});
});

test('線形補間と折り返し方向', () => {
  const stations = [['A',33,130], ['B',33.01,130.01]];
  const segments = [[[33,130], [33,130.01], [33.01,130.01]]];
  const nav = build({stations, segments}, [0,1]);
  near(nav.km[1], 2.0445);
  const p = nav.locate(fix(33.005, 20, 0, 6, 130.01));
  near(p.km, 1.4885);
  near(p.speed, 72);
  near(p.error, 0);
  assert.equal(p.offRoute, false);
  const backwards = build({stations: [...stations].reverse(), segments: [[...segments[0]].reverse()]}, [0,1]);
  near(backwards.km[1], nav.km[1]);
  near(backwards.locate(fix(33.005, 10, 0, 6, 130.01)).km, nav.km[1] - p.km);
});

test('通過駅を停車駅とせず、停車・接近・終点を区別', () => {
  const nav = build(route,[0,2,3]);
  const state = (i,v) => nav.status(nav.km[i],v);
  assert.deepEqual(state(0, 0), {at:true, next:0, soon:false, terminal:false});
  assert.deepEqual(state(0, 30), {at:false, next:1, soon:false, terminal:false});
  assert.deepEqual(state(1, 0), {at:false, next:1, soon:false, terminal:false});
  assert.deepEqual(nav.status(nav.km[2] - .20, 20), {at:false, next:1, soon:true, terminal:false});
  assert.deepEqual(state(2, null), {at:true, next:1, soon:false, terminal:false});
  assert.deepEqual(nav.status(nav.km[2] + .2, 50), {at:false, next:2, soon:false, terminal:true});
  assert.deepEqual(nav.status(nav.km[3] - .2, 30), {at:false, next:2, soon:true, terminal:true});
  assert.deepEqual(state(3, 0), {at:true, next:2, soon:false, terminal:true});
});

test('「まもなく」は速度に応じて50秒分、長い駅間では700 m〜3.5 km手前から', () => {
  const nav = build({stations:[['A',33,130],['B',33.1,130]]}, [0,1]);
  for (const [speed, warning] of [[null,.7], [30,.7], [72,1], [120,5/3], [240,10/3], [300,3.5]]) {
    const start = nav.km[1] - warning;
    assert.equal(nav.status(start - .001, speed).soon, false, String(speed));
    assert.equal(nav.status(start + .001, speed).soon, true, String(speed));
  }
});

test('通過駅を含む短い区間では停車駅間の残り48%から接近を表示', () => {
  const nav = build(route, [0,2,3]);
  assert.equal(nav.status(nav.km[1], 120).soon, false);
  assert.deepEqual(nav.status(nav.km[2] * .53, 120), {at:false, next:1, soon:true, terminal:false});
  const leg = nav.km[3] - nav.km[2];
  assert.equal(nav.status(nav.km[3] - leg * .49, 120).soon, false);
  assert.equal(nav.status(nav.km[3] - leg * .47, 120).soon, true);
});

test('短い駅間の接近タイミング', () => {
  const nav = build({stations:[['A',33,130],['B',33.0014,130],['C',33.0028,130]]},[0,1,2]);
  assert.equal(nav.status(.05, 8).at, false);
  assert.equal(nav.status(.05, 8).soon, false);
  assert.equal(nav.status(.11, 8).soon, true);
  assert.equal(nav.status(.13, 8).at, false);
  assert.equal(nav.status(nav.km[1], 8).at, true);
  assert.equal(nav.status(nav.km[1]+.02, 8).at, true);
  assert.equal(nav.status(nav.km[1]+.05, 8).at, false);
});

test('徐行・一時停止中も残り距離が0 mになるまでは到着扱いにしない', () => {
  const nav = build(route, [0,2,3]);
  for (const speed of [null,0,5,15]) {
    for (const meters of [95,50,3,1,.6]) {
      assert.deepEqual(nav.status(nav.km[2]-meters/1000, speed),
        {at:false, next:1, soon:true, terminal:false});
    }
    assert.equal(nav.status(nav.km[2]-.0004, speed).at, true);
    assert.equal(nav.status(nav.km[2]+.005, speed).at, true);
  }
});

test('精度不足・路線外・一時的な後退・異常値・測位再開', () => {
  const nav = build(route,[0,2,3]);
  const p = nav.locate(fix(33.01, 10, 1000));
  assert.equal(nav.locate(fix(33.0099, 9, 2000)).km, p.km);
  for (const bad of [fix(35, 10, 3000),fix(33.011, 10, 4000, 255),fix(33.01, 10, 500),
                     fix(33.038, 25, 5000),fix(NaN, 0, 6000),null]) {
    const q = nav.locate(bad);
    assert.equal(q.offRoute, true);
    assert.equal(q.speed, null);
    assert.equal(q.km, p.km);
  }
  const recovered = nav.locate(fix(33.0381, 20, 7000));
  assert.equal(recovered.offRoute, false);
  near(recovered.km, 4.2365);
  nav.reset();
  near(nav.locate(fix(33, 0, 0)).km,0);
});

test('測位速度がないときの推定、長い測位間隔の除外', () => {
  const nav = build(route,[0,2,3]);
  assert.equal(nav.locate(fix(33)).speed, null);
  assert.equal(nav.locate(fix(33.00002, null, 3000)).speed, 0);
  near(nav.locate(fix(33.001, null, 4000)).speed, 100.076, .01);
  assert.equal(nav.locate(fix(33.039, null, 65000)).speed, null);
});

test('同一座標がある場合にも結果は有限', () => {
  const nav = build({stations: [route.stations[0],route.stations[0]]}, [0,1]);
  near(nav.locate(fix(33)).km, 0);
  assert.equal(nav.status(0,0).at,true);
});

test('折り返し直後に同じ線路を戻る列車でもキロ程は前進', () => {
  const nav = build({stations:[['A',33,130],['B',33.002,130],['C',33.001,130]]}, [0,1,2]);
  nav.locate(fix(33, 20, 0));
  nav.locate(fix(33.001, 20, 5000));
  nav.locate(fix(33.002, 0, 10000));
  const outgoing = nav.locate(fix(33.001, 10, 20000));
  near(outgoing.km, nav.km[2]);
});
