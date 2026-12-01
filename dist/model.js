(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.FCCModel = model;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CHANNELS = [
    { id: 'swift', name: 'SWIFT', weight: 35, noise: 1.3, risk: 1.35 },
    { id: 'sepa', name: 'SEPA', weight: 25, noise: 0.7, risk: 0.7 },
    { id: 'ach', name: 'ACH', weight: 20, noise: 0.8, risk: 0.85 },
    { id: 'internal', name: 'Internal', weight: 15, noise: 0.45, risk: 0.4 },
    { id: 'trade', name: 'Trade Finance', weight: 5, noise: 1.8, risk: 2.6 }
  ];
  const DEFAULTS = {
    transactions: 1000000, referenceAlerts: 20000, fpShare: 95, threshold: 70,
    referenceRecall: 92, highRiskShare: 15, riskMultiplier: 1,
    reviewMinutes: 12, hourlyCost: 85, analysts: 30,
    channels: Object.fromEntries(CHANNELS.map(c => [c.id, { enabled: true, weight: c.weight }]))
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  const clamp = (x, min, max, fallback) => Math.min(max, Math.max(min, Number.isFinite(+x) ? +x : fallback));
  const logistic = x => 1 / (1 + Math.exp(-x));
  const logit = p => Math.log(p / (1 - p));
  function normalize(raw = {}) {
    const p = clone(DEFAULTS);
    p.transactions = Math.round(clamp(raw.transactions, 100000, 5000000, p.transactions));
    p.referenceAlerts = Math.round(clamp(raw.referenceAlerts, 100, Math.min(200000, p.transactions * .3), p.referenceAlerts));
    p.fpShare = clamp(raw.fpShare, 50, 99.9, p.fpShare);
    p.threshold = Math.round(clamp(raw.threshold, 40, 95, p.threshold));
    p.referenceRecall = clamp(raw.referenceRecall, 75, 99.5, p.referenceRecall);
    p.highRiskShare = clamp(raw.highRiskShare, 0, 70, p.highRiskShare);
    p.riskMultiplier = clamp(raw.riskMultiplier, .25, 3, p.riskMultiplier);
    p.reviewMinutes = clamp(raw.reviewMinutes, 2, 45, p.reviewMinutes);
    p.hourlyCost = clamp(raw.hourlyCost, 40, 200, p.hourlyCost);
    p.analysts = Math.round(clamp(raw.analysts, 1, 100, p.analysts));
    for (const c of CHANNELS) {
      const input = raw.channels && raw.channels[c.id];
      if (input) p.channels[c.id] = { enabled: input.enabled !== false, weight: clamp(input.weight, 1, 80, c.weight) };
    }
    if (!CHANNELS.some(c => p.channels[c.id].enabled)) p.channels.swift.enabled = true;
    return p;
  }
  function allocate(total, shares) {
    const values = shares.map(s => total * s);
    const counts = values.map(Math.floor);
    const order = values.map((v, i) => ({ i, fraction: v - counts[i] })).sort((a, b) => b.fraction - a.fraction);
    for (let i = 0, remaining = total - counts.reduce((a, b) => a + b, 0); i < remaining; i++) counts[order[i % order.length].i]++;
    return counts;
  }
  function calculate(raw) {
    const p = normalize(raw);
    const weightSum = CHANNELS.reduce((s, c) => s + (p.channels[c.id].enabled ? p.channels[c.id].weight : 0), 0);
    const shares = CHANNELS.map(c => p.channels[c.id].enabled ? p.channels[c.id].weight / weightSum : 0);
    const txCounts = allocate(p.transactions, shares);
    const noiseNorm = CHANNELS.reduce((s, c) => s + c.weight / 100 * c.noise, 0);
    const riskNorm = CHANNELS.reduce((s, c) => s + c.weight / 100 * c.risk, 0);
    const fp = p.fpShare / 100, referenceRecall = p.referenceRecall / 100;
    const riskScale = p.riskMultiplier * (1 + 2 * p.highRiskShare / 100) / 1.3;
    const sensitivity = logistic(logit(referenceRecall) - (p.threshold - 70) / 9);
    let saturation = false;
    const channels = CHANNELS.map((c, i) => {
      const basePrevalence = p.referenceAlerts * (1 - fp) / referenceRecall * c.risk / riskNorm / p.transactions;
      const prevalence = Math.min(.8, basePrevalence * riskScale);
      if (basePrevalence * riskScale > .8) saturation = true;
      const baseFpr = Math.min(.98, p.referenceAlerts * fp * c.noise / noiseNorm / (p.transactions * (1 - basePrevalence)));
      const fpr = logistic(logit(baseFpr) - (p.threshold - 70) / 8);
      const tx = txCounts[i], positives = Math.round(tx * prevalence), benign = tx - positives;
      const tp = Math.round(positives * sensitivity), fn = positives - tp;
      const falsePositives = Math.round(benign * fpr), tn = benign - falsePositives;
      return { id: c.id, name: c.name, enabled: p.channels[c.id].enabled, share: shares[i], transactions: tx,
        positives, benign, tp, fp: falsePositives, fn, tn, alerts: tp + falsePositives,
        alertRate: tx ? (tp + falsePositives) / tx * 1000 : 0,
        fpShare: tp + falsePositives ? falsePositives / (tp + falsePositives) * 100 : 0 };
    });
    const totals = channels.reduce((s, c) => {
      for (const k of ['transactions', 'positives', 'benign', 'tp', 'fp', 'fn', 'tn', 'alerts']) s[k] += c[k];
      return s;
    }, { transactions: 0, positives: 0, benign: 0, tp: 0, fp: 0, fn: 0, tn: 0, alerts: 0 });
    const hours = totals.alerts * p.reviewMinutes / 60, capacity = p.analysts * 140;
    return { params: p, channels, ...totals, riskScale, saturation,
      fpShare: totals.alerts ? totals.fp / totals.alerts * 100 : null,
      precision: totals.alerts ? totals.tp / totals.alerts * 100 : null,
      recall: totals.positives ? totals.tp / totals.positives * 100 : null,
      falsePositiveRate: totals.benign ? totals.fp / totals.benign * 100 : null,
      alertRate: totals.alerts / totals.transactions * 1000,
      prevalence: totals.positives / totals.transactions * 100,
      highRiskMisses: Math.round(totals.fn * (3 * p.highRiskShare / 100) / (1 + 2 * p.highRiskShare / 100)),
      hours, cost: hours * p.hourlyCost, capacity, utilization: hours / capacity * 100,
      requiredAnalysts: hours / 140, backlogHours: Math.max(0, hours - capacity) };
  }
  function curve(raw) {
    const p = normalize(raw);
    return Array.from({ length: 56 }, (_, i) => {
      const m = calculate({ ...p, threshold: 40 + i });
      return { threshold: 40 + i, alerts: m.alerts, recall: m.recall, fn: m.fn, fpShare: m.fpShare };
    });
  }
  function preset(raw, name) {
    const p = normalize(raw);
    const values = { balanced: { threshold: 70, riskMultiplier: 1 }, workload: { threshold: 85 }, coverage: { threshold: 55 }, stress: { threshold: 70, riskMultiplier: 2 } };
    return normalize({ ...p, ...(values[name] || {}) });
  }
  return { CHANNELS, DEFAULTS, clone, normalize, calculate, curve, preset };
});
