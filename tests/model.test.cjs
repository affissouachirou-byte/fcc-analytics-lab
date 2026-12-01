const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../dist/model.js');

function reconciles(m) {
  assert.equal(m.tp + m.fp + m.fn + m.tn, m.transactions);
  assert.equal(m.alerts, m.tp + m.fp);
  assert.equal(m.positives, m.tp + m.fn);
  assert.equal(m.benign, m.fp + m.tn);
  assert.equal(m.channels.reduce((s, c) => s + c.transactions, 0), m.transactions);
  assert.ok(Math.abs(m.channels.reduce((s, c) => s + c.share, 0) - 1) < 1e-10);
  for (const c of m.channels) {
    for (const k of ['transactions', 'tp', 'fp', 'fn', 'tn', 'alerts', 'positives', 'benign']) {
      assert.ok(Number.isInteger(c[k]) && c[k] >= 0, `${c.id} ${k}: ${c[k]}`);
    }
    assert.equal(c.tp + c.fp + c.fn + c.tn, c.transactions);
    if (!c.enabled) assert.equal(c.transactions + c.alerts, 0);
  }
  for (const k of ['recall', 'fpShare', 'precision', 'falsePositiveRate', 'prevalence']) {
    assert.ok(m[k] === null || (Number.isFinite(m[k]) && m[k] >= 0 && m[k] <= 100), `${k}: ${m[k]}`);
  }
  for (const k of ['hours', 'cost', 'utilization', 'requiredAnalysts', 'backlogHours', 'capacity']) assert.ok(Number.isFinite(m[k]) && m[k] >= 0);
}

test('reference calibration reproduces configured alert volume and FP share', () => {
  const m = M.calculate(M.DEFAULTS);
  assert.equal(m.alerts, 20000); assert.equal(m.fp, 19000); assert.equal(m.tp, 1000); assert.equal(m.fn, 87);
  assert.equal(m.fpShare, 95); assert.equal(m.precision, 5);
  assert.ok(Math.abs(m.recall - 92) < .01);
  assert.equal(m.hours, 4000); assert.equal(m.cost, 340000); assert.equal(m.capacity, 4200);
  reconciles(m);
});
test('false-positive share and statistical FPR use different denominators', () => {
  const m = M.calculate(M.DEFAULTS);
  assert.equal(m.fpShare, m.fp / m.alerts * 100);
  assert.equal(m.falsePositiveRate, m.fp / m.benign * 100);
  assert.ok(m.falsePositiveRate < 2); assert.equal(m.fpShare, 95);
});
test('stricter thresholds reduce FP and TP; missed positives increase', () => {
  const points = M.curve(M.DEFAULTS);
  assert.equal(points.length, 56); assert.equal(points[0].threshold, 40); assert.equal(points[55].threshold, 95);
  let prior = M.calculate({ ...M.DEFAULTS, threshold: 40 });
  for (let threshold = 41; threshold <= 95; threshold++) {
    const m = M.calculate({ ...M.DEFAULTS, threshold });
    assert.ok(m.fp <= prior.fp); assert.ok(m.tp <= prior.tp); assert.ok(m.fn >= prior.fn);
    assert.ok(m.alerts <= prior.alerts); assert.equal(m.positives, prior.positives);
    reconciles(m); prior = m;
  }
});
test('risk multiplier changes prevalence, not sensitivity', () => {
  const a = M.calculate(M.DEFAULTS), b = M.calculate({ ...M.DEFAULTS, riskMultiplier: 2 });
  assert.ok(b.positives > a.positives); assert.ok(b.fn > a.fn); assert.ok(b.tp > a.tp);
  assert.ok(Math.abs(b.recall - a.recall) < .15); assert.ok(b.fp <= a.fp);
});
test('high-risk share increases positive population and estimated high-risk misses', () => {
  const a = M.calculate({ ...M.DEFAULTS, highRiskShare: 0 }), b = M.calculate({ ...M.DEFAULTS, highRiskShare: 60 });
  assert.equal(a.highRiskMisses, 0); assert.ok(b.highRiskMisses > 0); assert.ok(b.positives > a.positives);
  assert.ok(b.highRiskMisses <= b.fn);
});
test('channel mix changes outcomes; disabled channels contribute zero', () => {
  const only = id => ({ ...M.DEFAULTS, channels: Object.fromEntries(M.CHANNELS.map(c => [c.id, { enabled: c.id === id, weight: c.weight }])) });
  const tf = M.calculate(only('trade')), internal = M.calculate(only('internal'));
  assert.ok(tf.alerts > internal.alerts); assert.ok(tf.positives > internal.positives);
  assert.equal(tf.channels.find(c => c.id === 'trade').share, 1); reconciles(tf); reconciles(internal);
});
test('review cost and capacity are independent of detection counts', () => {
  const a = M.calculate(M.DEFAULTS), b = M.calculate({ ...M.DEFAULTS, reviewMinutes: 24, hourlyCost: 170, analysts: 60 });
  assert.equal(b.alerts, a.alerts); assert.equal(b.fn, a.fn); assert.equal(b.hours, 2 * a.hours);
  assert.equal(b.cost, 4 * a.cost); assert.equal(b.capacity, 2 * a.capacity); assert.equal(b.utilization, a.utilization);
});
test('capacity overload is quantified in hours', () => {
  const m = M.calculate({ ...M.DEFAULTS, analysts: 1 });
  assert.equal(m.backlogHours, 3860); assert.ok(m.utilization > 100);
});
test('normalization clamps invalid numeric inputs and restores a channel', () => {
  const p = M.normalize({ transactions: -5, referenceAlerts: 1e9, threshold: 1e9, fpShare: NaN, analysts: 0,
    channels: Object.fromEntries(M.CHANNELS.map(c => [c.id, { enabled: false, weight: 0 }])) });
  assert.equal(p.transactions, 100000); assert.equal(p.referenceAlerts, 30000); assert.equal(p.threshold, 95);
  assert.equal(p.fpShare, 95); assert.equal(p.analysts, 1); assert.equal(p.channels.swift.enabled, true);
  reconciles(M.calculate(p));
});
test('rounding reconciles odd transaction volumes and uneven weights', () => {
  const p = M.clone(M.DEFAULTS); p.transactions = 123457; p.referenceAlerts = 321;
  M.CHANNELS.forEach((c, i) => { p.channels[c.id].weight = i + 1; });
  reconciles(M.calculate(p));
});
test('zero positive denominator returns null rather than NaN', () => {
  const p = { ...M.DEFAULTS, referenceAlerts: 100, fpShare: 99.9, riskMultiplier: .25, highRiskShare: 0 };
  const m = M.calculate(p); assert.equal(m.positives, 0); assert.equal(m.recall, null); reconciles(m);
});
test('extreme risk produces a visible saturation flag and valid counts', () => {
  const m = M.calculate({ ...M.DEFAULTS, transactions: 100000, referenceAlerts: 30000, fpShare: 50, referenceRecall: 75, riskMultiplier: 3, highRiskShare: 70 });
  assert.equal(m.saturation, true); reconciles(m);
});
test('model normalization and presets do not mutate defaults or supplied snapshots', () => {
  const p = M.clone(M.DEFAULTS), before = JSON.stringify(p);
  const r = M.preset(p, 'workload'); r.channels.swift.weight = 2;
  assert.equal(JSON.stringify(p), before); assert.equal(M.DEFAULTS.channels.swift.weight, 35);
  assert.equal(r.threshold, 85); assert.equal(r.referenceAlerts, p.referenceAlerts);
});
test('all presets perform the documented changes', () => {
  const p = { ...M.DEFAULTS, threshold: 80, riskMultiplier: 1.5 };
  assert.equal(M.preset(p, 'balanced').threshold, 70); assert.equal(M.preset(p, 'balanced').riskMultiplier, 1);
  assert.equal(M.preset(p, 'workload').riskMultiplier, 1.5);
  assert.equal(M.preset(p, 'coverage').threshold, 55);
  assert.equal(M.preset(p, 'stress').riskMultiplier, 2);
});
test('500 deterministic combinations satisfy transaction and ratio invariants', () => {
  let seed = 6831;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 500; i++) {
    const p = { transactions: Math.round(100000 + random() * 4900000), referenceAlerts: Math.round(100 + random() * 199900),
      fpShare: 50 + random() * 49.9, threshold: 40 + random() * 55, referenceRecall: 75 + random() * 24.5,
      highRiskShare: random() * 70, riskMultiplier: .25 + random() * 2.75,
      reviewMinutes: 2 + random() * 43, hourlyCost: 40 + random() * 160, analysts: 1 + random() * 99,
      channels: Object.fromEntries(M.CHANNELS.map(c => [c.id, { enabled: random() > .3, weight: 1 + random() * 79 }])) };
    reconciles(M.calculate(p));
  }
});
