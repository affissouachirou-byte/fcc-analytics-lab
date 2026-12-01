const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../dist/cases-model.js');
const data = M.generate();
const fixture = [
  { id: 'P1', score: 69.9, positive: true, risk: 'High', channel: 'swift', pattern: 'Token' },
  { id: 'P2', score: 70, positive: true, risk: 'Standard', channel: 'swift', pattern: 'Token' },
  { id: 'P3', score: 84.9, positive: true, risk: 'High', channel: 'sepa', pattern: 'Typo' },
  { id: 'P4', score: 85, positive: true, risk: 'Standard', channel: 'sepa', pattern: 'Exact' },
  { id: 'B1', score: 69.9, positive: false, risk: 'High', channel: 'swift', pattern: 'Token' },
  { id: 'B2', score: 70, positive: false, risk: 'Standard', channel: 'swift', pattern: 'Token' },
  { id: 'B3', score: 84.9, positive: false, risk: 'High', channel: 'sepa', pattern: 'Typo' },
  { id: 'B4', score: 85, positive: false, risk: 'Standard', channel: 'sepa', pattern: 'Exact' }
];
test('benchmark identity, seed, labels, and fingerprint are stable for version 1.0', () => {
  assert.equal(data.records.length, 50000); assert.equal(data.manifest.datasetVersion, 'FCC-SYN-CASES-1.0');
  assert.equal(data.manifest.seed, 27462026); assert.equal(data.manifest.fingerprint, 'fnv1a32-17b607c4');
  assert.equal(data.manifest.positiveCount, 150);
  assert.deepEqual(M.generate(100, 18).records, M.generate(100, 18).records);
  assert.notEqual(M.generate(100, 18).manifest.fingerprint, M.generate(100, 19).manifest.fingerprint);
});
test('records are frozen, uniquely identified, synthetic, bounded, and independently labeled', () => {
  assert.equal(Object.isFrozen(data.records), true); assert.equal(Object.isFrozen(data.records[0]), true);
  assert.equal(new Set(data.records.map(r => r.id)).size, 50000);
  for (const r of data.records) {
    assert.match(r.id, /^SYN-TX-\d{6}$/); assert.match(r.entity, /^SYN-ENTITY-/);
    assert.equal(r.entity === r.candidate, r.positive); assert.ok(r.score >= 0 && r.score < 100);
    assert.ok(r.amount > 0 && Number.isFinite(r.amount)); assert.equal(typeof r.positive, 'boolean');
  }
});
test('inclusive threshold boundary is classified correctly for positive and benign records', () => {
  assert.equal(M.outcome(fixture[0], 70), 'FN'); assert.equal(M.outcome(fixture[1], 70), 'TP');
  assert.equal(M.outcome(fixture[2], 85), 'FN'); assert.equal(M.outcome(fixture[3], 85), 'TP');
  assert.equal(M.outcome(fixture[5], 70), 'FP'); assert.equal(M.outcome(fixture[4], 70), 'TN');
});
test('hand-calculated confusion counts, recall, precision, and cost match', () => {
  const a = M.metrics(fixture, 70, 12, 85), b = M.metrics(fixture, 85, 12, 85);
  assert.deepEqual([a.tp, a.fp, a.fn, a.tn], [3, 3, 1, 1]);
  assert.deepEqual([b.tp, b.fp, b.fn, b.tn], [1, 1, 3, 3]);
  assert.equal(a.recall, 75); assert.equal(b.recall, 25); assert.equal(a.precision, 50);
  assert.equal(a.falsePositiveRate, 75); assert.equal(a.hours, 1.2); assert.equal(a.cost, 102);
  assert.equal(b.highRiskMisses, 2);
});
test('raising and lowering thresholds reconcile all four decision transitions', () => {
  const up = M.compare(fixture, { baseline: 70, candidate: 85 }), down = M.compare(fixture, { baseline: 85, candidate: 70 });
  assert.deepEqual(up.changes, { lost: 2, removed: 2, recovered: 0, added: 0, unchanged: 4 });
  assert.deepEqual(down.changes, { lost: 0, removed: 0, recovered: 2, added: 2, unchanged: 4 });
  assert.equal(up.changed, 4); assert.equal(up.fpRemovedPerPositiveLost, 1);
});
test('equal thresholds and empty cohorts have defined behavior', () => {
  const equal = M.compare(fixture, { baseline: 70, candidate: 70 });
  assert.equal(equal.changed, 0); assert.equal(equal.changes.unchanged, 8); assert.equal(equal.fpRemovedPerPositiveLost, null);
  const empty = M.compare([], M.DEFAULTS);
  assert.equal(empty.candidate.recall, null); assert.equal(empty.candidate.precision, null); assert.equal(empty.candidate.falsePositiveRate, null);
  assert.equal(empty.changed, 0); assert.equal(empty.candidate.cost, 0);
});
test('full benchmark threshold change preserves labels and positive population', () => {
  const before = M.fingerprint(data.records), c = M.compare(data.records, M.DEFAULTS);
  assert.equal(c.baseline.positives, 150); assert.equal(c.candidate.positives, 150);
  assert.equal(c.changes.removed, 750); assert.equal(c.changes.lost, 34);
  assert.equal(c.baseline.alerts - c.candidate.alerts, c.changes.removed + c.changes.lost);
  assert.equal(M.fingerprint(data.records), before);
});
test('cohort filters apply channel and risk together', () => {
  const selected = M.cohort(fixture, { channel: 'swift', risk: 'High' });
  assert.deepEqual(selected.map(r => r.id), ['P1', 'B1']);
});
test('outcome and transition filters return the cases that reconcile to their KPI counts', () => {
  const c = M.compare(data.records, M.DEFAULTS);
  for (const label of ['TP', 'FP', 'FN', 'TN']) assert.equal(M.selectCases(data.records, { ...M.DEFAULTS, outcome: label }).length, c.candidate[label.toLowerCase()]);
  for (const change of ['lost', 'removed', 'recovered', 'added', 'unchanged']) assert.equal(M.selectCases(data.records, { ...M.DEFAULTS, transition: change }).length, c.changes[change]);
  assert.equal(M.selectCases(data.records, { ...M.DEFAULTS, outcome: 'positives' }).length, 150);
});
test('below-threshold band includes the lower bound and excludes threshold itself', () => {
  const result = M.selectCases(fixture, { candidate: 85, below: true, band: 15 });
  assert.deepEqual(new Set(result.map(r => r.id)), new Set(['P2', 'P3', 'B2', 'B3']));
});
test('search and sort operate on a copy and respect combined filters', () => {
  const snapshot = fixture.map(r => r.id).join(',');
  const result = M.selectCases(fixture, { candidate: 85, outcome: 'FN', query: 'typo', sort: 'score_desc' });
  assert.deepEqual(result.map(r => r.id), ['P3']);
  assert.equal(fixture.map(r => r.id).join(','), snapshot);
  assert.equal(M.selectCases(fixture, { query: 'no-such-record' }).length, 0);
});
test('histogram sweep equals direct row counts at every supported threshold', () => {
  const sweep = M.sweep(data.records, M.DEFAULTS);
  assert.equal(sweep.length, 61);
  for (const p of sweep) {
    const direct = M.metrics(data.records, p.threshold);
    assert.equal(p.alerts, direct.alerts); assert.equal(p.tp, direct.tp); assert.equal(p.fp, direct.fp); assert.equal(p.fn, direct.fn); assert.equal(p.recall, direct.recall);
    assert.equal(direct.tp + direct.fp + direct.fn + direct.tn, data.records.length);
    assert.equal(direct.positives, 150);
  }
});
test('threshold 100 gives zero alerts, undefined precision, and all positives missed', () => {
  const m = M.metrics(data.records, 100);
  assert.equal(m.alerts, 0); assert.equal(m.precision, null); assert.equal(m.fpShare, null); assert.equal(m.fn, 150); assert.equal(m.recall, 0);
});
test('CSV records carry dataset lineage, scores, labels, and both threshold decisions', () => {
  const csv = M.csv(data.records.slice(0, 3), M.DEFAULTS);
  assert.equal(csv.split('\r\n').length, 4); assert.match(csv, /"DatasetVersion"/); assert.match(csv, /"BaselineOutcome","CandidateOutcome","Transition"/);
  assert.match(csv, /FCC-SYN-CASES-1.0/); assert.match(csv, /SYN-TX-000001/);
});
test('invalid saved state is clamped and unexpected filter values are ignored', () => {
  const p = M.normalize({ baseline: -1, candidate: 999, minutes: '', hourlyCost: Infinity, channel: '<img>', risk: 'unknown', outcome: 'unknown', transition: 'bad', band: -3, query: 'x'.repeat(1000) });
  assert.equal(p.baseline, 40); assert.equal(p.candidate, 100); assert.equal(p.minutes, 12); assert.equal(p.hourlyCost, 85);
  assert.equal(p.channel, 'all'); assert.equal(p.risk, 'all'); assert.equal(p.outcome, 'all'); assert.equal(p.band, 1); assert.equal(p.query.length, 80);
  assert.equal(M.normalize(null).baseline, 70);
});
