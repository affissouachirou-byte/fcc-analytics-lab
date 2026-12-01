const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./dom-harness.cjs');
const M = require('../dist/model.js');

test('initial render populates six KPIs, charts, matrix, glossary comparison, and labels', () => {
  const h = harness();
  assert.equal((h.$('kpiGrid').innerHTML.match(/class="kpi(?: accent)?"/g) || []).length, 6);
  assert.match(h.$('kpiGrid').innerHTML, /20[’']?000/);
  assert.match(h.$('thresholdChart').innerHTML, /<path/);
  assert.match(h.$('channelChart').innerHTML, /Trade Finance/);
  assert.match(h.$('confusionMatrix').innerHTML, /True negatives/);
  assert.match(h.$('scenarioTable').innerHTML, /Current scenario/);
  assert.equal(h.$('threshold').value, '70'); assert.equal(h.$('thresholdChart').attrs['aria-valuenow'], '70');
});
test('threshold control immediately recalculates outcomes and charts', () => {
  const h = harness(), before = h.$('kpiGrid').innerHTML;
  h.input('threshold', 85);
  assert.equal(h.state().current.threshold, 85); assert.notEqual(h.$('kpiGrid').innerHTML, before);
  assert.equal(h.$('thresholdPill').textContent, 'Score 85');
  assert.match(h.$('insight').innerHTML, /additional missed positives/);
});
test('volume number inputs and sliders stay synchronized with model limits', () => {
  const h = harness();
  h.input('referenceAlerts', 150000, 'change');
  h.input('transactionsRange', 100000);
  assert.equal(h.state().current.referenceAlerts, 30000);
  assert.equal(h.$('referenceAlerts').max, 30000); assert.equal(h.$('referenceAlertsRange').value, '30000');
  h.input('transactions', '', 'change'); assert.equal(h.state().current.transactions, M.DEFAULTS.transactions);
  h.input('referenceAlertsRange', 5000); assert.equal(h.$('referenceAlerts').value, '5000');
});
test('all assumption sliders update state and visible output', () => {
  const h = harness();
  const settings = { fpShare: 90, referenceRecall: 95, highRiskShare: 50, riskMultiplier: 2, reviewMinutes: 20, hourlyCost: 100, analysts: 12 };
  for (const [key, value] of Object.entries(settings)) { h.input(key, value); assert.equal(h.state().current[key], value); assert.ok(h.$(key + 'Value').textContent.length > 0); }
  assert.match(h.$('insight').innerHTML, /above capacity/);
});
test('channel enabling and weights update normalized mix; last channel cannot be disabled', () => {
  const h = harness();
  h.input('weight-swift', 80); assert.equal(h.state().current.channels.swift.weight, 80);
  h.enable('sepa', false); assert.equal(h.$('weight-sepa').disabled, true); assert.equal(h.$('share-sepa').textContent, 'Off');
  h.enable('ach', false); h.enable('internal', false); h.enable('trade', false);
  assert.equal(h.$('share-swift').textContent, '100.0%');
  h.enable('swift', false); assert.equal(h.$('enabled-swift').checked, true); assert.equal(h.state().current.channels.swift.enabled, true);
  assert.match(h.$('scenarioStatus').textContent, /at least one/);
});
test('presets retain volume and mix while changing their documented assumptions', () => {
  const h = harness(); h.input('referenceAlertsRange', 30000); h.input('weight-swift', 50);
  h.$('preset').value = 'workload'; h.$('applyPreset').click();
  assert.equal(h.state().current.threshold, 85); assert.equal(h.state().current.referenceAlerts, 30000); assert.equal(h.state().current.channels.swift.weight, 50);
  h.$('preset').value = 'stress'; h.$('applyPreset').click(); assert.equal(h.state().current.riskMultiplier, 2);
});
test('save, load, and remove snapshots preserve their frozen assumptions', () => {
  const h = harness(); h.input('threshold', 85); h.$('scenarioName').value = 'Workload test'; h.$('saveScenario').click();
  const id = h.state().saved[0].id;
  h.input('threshold', 55); assert.equal(h.state().saved[0].params.threshold, 85);
  h.action('load', id); assert.equal(h.state().current.threshold, 85); assert.equal(h.state().saved.length, 1);
  h.input('threshold', 90); assert.equal(h.state().saved[0].params.threshold, 85);
  h.action('remove', id); assert.equal(h.state().saved.length, 0); assert.equal(h.$('saveScenario').disabled, false);
});
test('snapshot limit and clearing controls behave correctly', () => {
  const h = harness();
  for (let i = 0; i < 5; i++) h.$('saveScenario').click();
  assert.equal(h.state().saved.length, 4); assert.equal(h.$('saveScenario').disabled, true);
  h.$('clearSaved').click(); assert.equal(h.state().saved.length, 0); assert.equal(h.$('saveScenario').disabled, false); assert.equal(h.$('clearSaved').disabled, true);
});
test('captured baseline is frozen; loading and restoring it are separate controls', () => {
  const h = harness(); h.input('threshold', 85); h.$('setBaseline').click();
  h.input('threshold', 55); assert.equal(h.state().baseline.threshold, 85);
  h.action('baseline'); assert.equal(h.state().current.threshold, 85);
  h.$('restoreBaseline').click(); assert.equal(h.state().baseline.threshold, 70); assert.equal(h.state().current.threshold, 85);
});
test('reset inputs retains baseline and saved snapshots', () => {
  const h = harness(); h.input('threshold', 85); h.$('setBaseline').click(); h.$('saveScenario').click();
  h.$('resetInputs').click();
  assert.deepEqual(h.state().current, M.DEFAULTS); assert.equal(h.state().baseline.threshold, 85); assert.equal(h.state().saved.length, 1);
});
test('keyboard and chart pointer interactions set threshold and show accurate tooltip', () => {
  const h = harness();
  const event = h.$('thresholdChart').fire('keydown', { key: 'ArrowRight' });
  assert.equal(event.prevented, true); assert.equal(h.state().current.threshold, 71);
  h.$('thresholdChart').fire('keydown', { key: 'Home' }); assert.equal(h.state().current.threshold, 40);
  h.$('thresholdChart').fire('keydown', { key: 'End' }); assert.equal(h.state().current.threshold, 95);
  h.$('thresholdChart').fire('click', { clientX: 53 + 30 / 55 * 525 }); assert.equal(h.state().current.threshold, 70);
  h.$('thresholdChart').fire('pointermove', { clientX: 53 + 45 / 55 * 525 }); assert.match(h.$('chartTooltip').innerHTML, /Score 85/);
  assert.equal(h.$('chartTooltip').hidden, false);
  h.$('thresholdChart').fire('pointerleave'); assert.equal(h.$('chartTooltip').hidden, true);
  h.$('thresholdChart').fire('focus'); assert.equal(h.$('chartTooltip').hidden, false);
  h.$('thresholdChart').fire('blur'); assert.equal(h.$('chartTooltip').hidden, true);
});
test('chart keyboard cannot exceed threshold boundaries', () => {
  const h = harness(); h.$('thresholdChart').fire('keydown', { key: 'Home' }); h.$('thresholdChart').fire('keydown', { key: 'ArrowLeft' });
  assert.equal(h.state().current.threshold, 40);
  h.$('thresholdChart').fire('keydown', { key: 'End' }); h.$('thresholdChart').fire('keydown', { key: 'ArrowRight' }); assert.equal(h.state().current.threshold, 95);
});
test('Enter in the scenario name field saves a snapshot', () => {
  const h = harness(); h.$('scenarioName').value = 'Coverage';
  h.$('scenarioName').fire('keydown', { key: 'Enter' }); assert.equal(h.state().saved[0].name, 'Coverage');
});
test('user scenario names are HTML escaped and length limited', () => {
  const h = harness(); h.$('scenarioName').value = '<img src=x onerror=alert(1)>';
  h.$('saveScenario').click(); assert.match(h.$('scenarioTable').innerHTML, /&lt;img/); assert.doesNotMatch(h.$('scenarioTable').innerHTML, /<img/);
  h.$('scenarioName').value = 'x'.repeat(100); h.$('saveScenario').click(); assert.equal(h.state().saved[1].name.length, 48);
});
test('CSV export includes scenario inputs, model outputs, and mix; formulas are neutralized', async () => {
  const h = harness(); h.$('scenarioName').value = '=SUM(1,2)'; h.$('saveScenario').click(); h.$('exportScenarios').click();
  assert.equal(h.downloads.length, 1); assert.equal(h.downloads[0].name, 'fcc-synthetic-scenarios.csv');
  const csv = await h.blobs[0].text();
  assert.match(csv, /Reference sensitivity pct/); assert.match(csv, /False negatives/); assert.match(csv, /Trade Finance mix pct/);
  assert.match(csv, /"'=SUM\(1,2\)"/); assert.equal(csv.split('\r\n').length, 4);
  h.timers.forEach(fn => fn()); assert.equal(h.revoked.length, 1);
});
test('current inputs and snapshots survive reload in browser storage', () => {
  const h = harness(); h.input('threshold', 85); h.$('saveScenario').click(); h.$('setBaseline').click();
  const reloaded = harness(h.state()); assert.equal(reloaded.state().current.threshold, 85); assert.equal(reloaded.state().saved.length, 1); assert.equal(reloaded.state().baseline.threshold, 85);
  reloaded.action('load', reloaded.state().saved[0].id); assert.equal(reloaded.state().current.threshold, 85);
});
test('unavailable and corrupted local storage fail gracefully', () => {
  const h = harness(null, true); assert.match(h.$('storageNote').textContent, /unavailable/);
  h.input('threshold', 85); assert.equal(h.$('thresholdPill').textContent, 'Score 85');
  const corrupted = harness('{bad JSON'); assert.equal(corrupted.$('threshold').value, '70');
  assert.doesNotMatch(corrupted.$('storageNote').textContent, /unavailable/);
});
test('extreme assumptions show the model cap notice and zero denominator displays safely', () => {
  const h = harness();
  h.input('transactions', 100000, 'change'); h.input('referenceAlerts', 30000, 'change'); h.input('fpShare', 50); h.input('referenceRecall', 75); h.input('riskMultiplier', 3); h.input('highRiskShare', 70);
  assert.equal(h.$('modelNotice').hidden, false); assert.match(h.$('modelNotice').textContent, /80%/);
  h.$('resetInputs').click(); h.input('referenceAlerts', 100, 'change'); h.input('fpShare', 99.9); h.input('riskMultiplier', .25); h.input('highRiskShare', 0);
  assert.match(h.$('kpiGrid').innerHTML, /—/); assert.doesNotMatch(h.$('kpiGrid').innerHTML, /NaN|Infinity/);
  assert.match(h.$('thresholdChart').innerHTML, /recall unavailable/);
  assert.doesNotMatch(h.$('thresholdChart').innerHTML, /stroke="#6273b8"/);
});
