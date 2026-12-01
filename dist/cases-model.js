(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.FCCCases = model;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 'FCC-SYN-CASES-1.0';
  const SEED = 27462026;
  const SIZE = 50000;
  const CHANNELS = [
    { id: 'swift', name: 'SWIFT', share: .35, risk: 1.35, noise: 1.3 },
    { id: 'sepa', name: 'SEPA', share: .25, risk: .7, noise: .7 },
    { id: 'ach', name: 'ACH', share: .2, risk: .85, noise: .8 },
    { id: 'internal', name: 'Internal', share: .15, risk: .4, noise: .45 },
    { id: 'trade', name: 'Trade Finance', share: .05, risk: 2.6, noise: 1.8 }
  ];
  const DEFAULTS = Object.freeze({ baseline: 70, candidate: 85, minutes: 12, hourlyCost: 85,
    channel: 'all', risk: 'all', outcome: 'all', transition: 'all', below: false, band: 5, query: '', sort: 'distance' });
  const OUTCOMES = ['all', 'alerts', 'positives', 'TP', 'FP', 'FN', 'TN'];
  const TRANSITIONS = ['all', 'changed', 'lost', 'removed', 'recovered', 'added', 'unchanged'];
  function normalize(raw = {}) {
    if (!raw || typeof raw !== 'object') raw = {};
    const n = (key, min, max, fallback, round = false) => {
      const v = Number.isFinite(+raw[key]) && raw[key] !== '' && raw[key] != null ? +raw[key] : fallback;
      return round ? Math.round(Math.max(min, Math.min(max, v))) : Math.max(min, Math.min(max, v));
    };
    return { baseline: n('baseline', 40, 100, 70, true), candidate: n('candidate', 40, 100, 85, true),
      minutes: n('minutes', 2, 45, 12), hourlyCost: n('hourlyCost', 40, 200, 85),
      channel: CHANNELS.some(c => c.id === raw.channel) ? raw.channel : 'all',
      risk: ['High', 'Standard'].includes(raw.risk) ? raw.risk : 'all',
      outcome: OUTCOMES.includes(raw.outcome) ? raw.outcome : 'all',
      transition: TRANSITIONS.includes(raw.transition) ? raw.transition : 'all',
      below: raw.below === true, band: n('band', 1, 20, 5, true),
      query: String(raw.query || '').trim().slice(0, 80), sort: ['distance', 'score_desc', 'score_asc', 'id'].includes(raw.sort) ? raw.sort : 'distance' };
  }
  function randomGenerator(seed) {
    let a = seed >>> 0;
    return () => {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function fingerprint(rows) {
    let hash = 2166136261;
    for (const r of rows) {
      const s = [r.id, r.channel, r.risk, r.amount, r.positive ? 1 : 0, r.score.toFixed(1), r.pattern, r.entity, r.candidate].join('|') + '\n';
      for (let i = 0; i < s.length; i++) { hash ^= s.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    }
    return 'fnv1a32-' + (hash >>> 0).toString(16).padStart(8, '0');
  }
  function generate(size = SIZE, seed = SEED) {
    const rng = randomGenerator(seed);
    const count = Number.isInteger(size) ? Math.max(0, Math.min(100000, size)) : SIZE;
    const rows = [];
    for (let i = 0; i < count; i++) {
      const pick = rng();
      let cursor = 0;
      const channel = CHANNELS.find(c => { cursor += c.share; return pick < cursor; }) || CHANNELS[4];
      const high = rng() < .15;
      // Assign synthetic ground truth before generating scores. No threshold is an input.
      const positive = rng() < .0025 * channel.risk * (high ? 3 : 1);
      const p = rng(), spread = rng();
      let score, pattern;
      if (positive) {
        if (p < .4) { pattern = 'Exact-token surrogate'; score = 93 + spread * 6.8; }
        else if (p < .65) { pattern = 'Token-order surrogate'; score = 78 + spread * 17; }
        else if (p < .8) { pattern = 'Transliteration surrogate'; score = 63 + spread * 25; }
        else if (p < .9) { pattern = 'Truncation surrogate'; score = 51 + spread * 28; }
        else { pattern = 'Spelling-variation surrogate'; score = 39 + spread * 36; }
      } else if (p < .05 * channel.noise) {
        pattern = spread > .5 ? 'Common-token collision' : 'Short-token collision';
        score = 50 + spread * 48;
      } else {
        pattern = 'Distinct synthetic entities'; score = 6 + Math.pow(spread, 1.35) * 62;
      }
      const idPart = String(i + 1).padStart(6, '0');
      rows.push(Object.freeze({ id: 'SYN-TX-' + idPart, channel: channel.id, channelName: channel.name,
        risk: high ? 'High' : 'Standard', amount: Math.round(Math.exp(5.5 + rng() * 6.5) * 100) / 100,
        positive, score: Math.round(Math.min(99.9, Math.max(0, score)) * 10) / 10, pattern,
        entity: 'SYN-ENTITY-' + idPart, candidate: 'SYN-ENTITY-' + (positive ? idPart : String(count + i + 1).padStart(6, '0')) }));
    }
    const records = Object.freeze(rows);
    const manifest = Object.freeze({ datasetVersion: VERSION, generatorVersion: '1.0', seed: seed >>> 0,
      recordCount: records.length, fingerprint: fingerprint(records), fingerprintAlgorithm: 'FNV-1a 32-bit; reproducibility check, not a security hash',
      positiveCount: records.filter(r => r.positive).length,
      classificationRule: 'Alert when generated score >= threshold; TP/FP/FN/TN use fixed synthetic ground truth',
      labelBasis: 'Invented shared or distinct underlying entity identity; assigned before scoring and independent of selected threshold',
      provenance: 'All records, identity tokens, risk labels, amounts and scores are generated. No real people, clients, payments, watchlists or screening-engine outputs.',
      limitations: 'Aggregate population simulator and fixed-case benchmark are separate modes. Match-pattern annotations are illustrative; no actual name matching, candidate generation, or sanctions determination is performed.',
      channels: CHANNELS.map(c => ({ name: c.name, shareAssumption: c.share, prevalenceMultiplier: c.risk, collisionMultiplier: c.noise })),
      highRiskShareAssumption: .15, highRiskPrevalenceMultiplier: 3, standardPrevalenceBase: .0025 });
    return Object.freeze({ records, manifest });
  }
  const outcome = (row, threshold) => row.score >= threshold ? row.positive ? 'TP' : 'FP' : row.positive ? 'FN' : 'TN';
  function transition(row, baseline, candidate) {
    const a = row.score >= baseline, b = row.score >= candidate;
    if (a === b) return 'unchanged';
    return row.positive ? a ? 'lost' : 'recovered' : a ? 'removed' : 'added';
  }
  function cohort(records, raw) {
    const p = normalize(raw);
    return records.filter(r => (p.channel === 'all' || r.channel === p.channel) && (p.risk === 'all' || r.risk === p.risk));
  }
  function metrics(records, threshold, minutes = 12, hourlyCost = 85) {
    const t = Math.min(100, Math.max(0, +threshold || 0));
    const m = { transactions: records.length, tp: 0, fp: 0, fn: 0, tn: 0, highRiskMisses: 0 };
    for (const r of records) {
      const label = outcome(r, t).toLowerCase(); m[label]++;
      if (label === 'fn' && r.risk === 'High') m.highRiskMisses++;
    }
    m.alerts = m.tp + m.fp; m.positives = m.tp + m.fn; m.benign = m.fp + m.tn;
    m.recall = m.positives ? m.tp / m.positives * 100 : null;
    m.precision = m.alerts ? m.tp / m.alerts * 100 : null;
    m.fpShare = m.alerts ? m.fp / m.alerts * 100 : null;
    m.falsePositiveRate = m.benign ? m.fp / m.benign * 100 : null;
    m.hours = m.alerts * minutes / 60; m.cost = m.hours * hourlyCost;
    return m;
  }
  function compare(records, raw) {
    const p = normalize(raw), a = metrics(records, p.baseline, p.minutes, p.hourlyCost), b = metrics(records, p.candidate, p.minutes, p.hourlyCost);
    const changes = { lost: 0, removed: 0, recovered: 0, added: 0, unchanged: 0 };
    for (const r of records) changes[transition(r, p.baseline, p.candidate)]++;
    return { baseline: a, candidate: b, changes, changed: records.length - changes.unchanged,
      fpRemovedPerPositiveLost: changes.lost ? changes.removed / changes.lost : null };
  }
  function selectCases(records, raw) {
    const p = normalize(raw), q = p.query.toLowerCase();
    const selected = records.filter(r => {
      const label = outcome(r, p.candidate), change = transition(r, p.baseline, p.candidate);
      return (p.outcome === 'all' || p.outcome === label || p.outcome === 'alerts' && ['TP', 'FP'].includes(label) || p.outcome === 'positives' && r.positive)
        && (p.transition === 'all' || p.transition === change || p.transition === 'changed' && change !== 'unchanged')
        && (!p.below || r.score >= p.candidate - p.band && r.score < p.candidate)
        && (!q || r.id.toLowerCase().includes(q) || r.pattern.toLowerCase().includes(q));
    });
    const tie = (a, b) => a.id.localeCompare(b.id);
    return selected.sort((a, b) => p.sort === 'id' ? tie(a, b) : p.sort === 'score_asc' ? a.score - b.score || tie(a, b) : p.sort === 'score_desc' ? b.score - a.score || tie(a, b) : Math.abs(a.score - p.candidate) - Math.abs(b.score - p.candidate) || tie(a, b));
  }
  function sweep(records, raw) {
    const p = normalize(raw), positives = records.filter(r => r.positive).length;
    const binsP = new Int32Array(1001), binsB = new Int32Array(1001);
    for (const r of records) (r.positive ? binsP : binsB)[Math.round(r.score * 10)]++;
    let tp = 0, fp = 0;
    const byScore = [];
    for (let score = 1000; score >= 0; score--) {
      tp += binsP[score]; fp += binsB[score];
      if (score % 10 === 0 && score >= 400) byScore.push({ threshold: score / 10, alerts: tp + fp, tp, fp, fn: positives - tp,
        recall: positives ? tp / positives * 100 : null, hours: (tp + fp) * p.minutes / 60 });
    }
    return byScore.reverse();
  }
  function csv(records, raw) {
    const p = normalize(raw);
    const quote = x => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
    const headers = ['DatasetVersion', 'TransactionID', 'PaymentChannel', 'RiskRating', 'AmountCHF', 'SyntheticPositive', 'SimilarityScore', 'MatchPattern', 'SyntheticEntityToken', 'SyntheticCandidateToken', 'BaselineThreshold', 'CandidateThreshold', 'BaselineOutcome', 'CandidateOutcome', 'Transition'];
    const rows = records.map(r => [VERSION, r.id, r.channelName, r.risk, r.amount.toFixed(2), r.positive, r.score.toFixed(1), r.pattern, r.entity, r.candidate, p.baseline, p.candidate, outcome(r, p.baseline), outcome(r, p.candidate), transition(r, p.baseline, p.candidate)]);
    return '\uFEFF' + [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n');
  }
  return { VERSION, SEED, SIZE, CHANNELS, DEFAULTS, normalize, generate, fingerprint, outcome, transition, cohort, metrics, compare, selectCases, sweep, csv };
});
