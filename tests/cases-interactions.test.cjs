const test = require('node:test');
const assert = require('node:assert/strict');
const harness = require('./dom-harness.cjs');
const M = require('../dist/cases-model.js');
const fresh = () => harness(null, false, { cases: true });
test('case mode opens with dataset identity, six traceable KPIs, chart, and comparison', () => {
  const h = fresh();
  assert.equal(h.$('caseWorkbench').hidden, false); assert.equal(h.$('simulationWorkspace').hidden, true);
  assert.match(h.$('caseDatasetMeta').textContent, /fnv1a32-17b607c4/); assert.match(h.$('caseKpis').innerHTML, /Missed positives/);
  assert.equal((h.$('caseKpis').innerHTML.match(/class="case-kpi"/g) || []).length, 6);
  assert.match(h.$('caseSweep').innerHTML, /<path/); assert.match(h.$('caseFinding').innerHTML, /750/); assert.match(h.$('caseFinding').innerHTML, /34/);
  assert.equal(h.$('caseBaseline').value, '70'); assert.equal(h.$('caseCandidate').value, '85');
});
test('switching modes retains legacy simulation state and scenarios', () => {
  const h = fresh(); h.input('threshold', 90); h.$('saveScenario').click();
  h.$('simulationMode').click(); assert.equal(h.$('caseWorkbench').hidden, true); assert.equal(h.$('simulationWorkspace').hidden, false);
  assert.equal(h.$('labSkipLink').attrs.href, '#results');
  h.$('caseMode').click(); assert.equal(h.state().current.threshold, 90); assert.equal(h.state().saved.length, 1);
  assert.equal(h.$('caseMode').attrs['aria-pressed'], 'true');
});
test('threshold inputs synchronize; lowering candidate reverses the change interpretation', () => {
  const h = fresh(); h.input('caseCandidateNumber', 55, 'change');
  assert.equal(h.$('caseCandidate').value, '55'); assert.match(h.$('caseFinding').innerHTML, /positives recovered/);
  h.input('caseBaseline', 55); assert.equal(h.$('caseBaselineNumber').value, '55'); assert.match(h.$('caseFinding').innerHTML, /thresholds are equal/);
  h.input('caseCandidateNumber', '', 'change'); assert.equal(h.$('caseCandidate').value, '85');
});
test('channel and risk filters change the shared cohort and comparison denominators', () => {
  const h = fresh(); h.input('caseChannel', 'trade', 'change'); h.input('caseRisk', 'High', 'change');
  assert.equal(h.caseState().state.channel, 'trade'); assert.equal(h.caseState().state.risk, 'High');
  assert.match(h.$('caseRows').innerHTML, /Trade Finance/); assert.doesNotMatch(h.$('caseRows').innerHTML, /<td>Standard<\/td>/);
  assert.doesNotMatch(h.$('caseCohortCount').textContent, /^50[’']?000 of/);
});
test('clicking an FN KPI clears conflicting explorer filters and shows exactly its records', () => {
  const h = fresh(); h.input('caseTransition', 'removed', 'change'); h.input('caseSearch', 'no-such-id');
  h.caseAction('caseKpis', 'outcome', 'FN');
  assert.equal(h.caseState().state.outcome, 'FN'); assert.equal(h.caseState().state.transition, 'all'); assert.equal(h.caseState().state.query, '');
  assert.match(h.$('caseExplorerStatus').textContent, /^69 matching records/); assert.equal(h.$('caseExplorer').focused, true);
});
test('transition buttons identify the exact changed records', () => {
  const h = fresh(); h.caseAction('caseTransitions', 'transition', 'lost');
  assert.equal(h.caseState().state.transition, 'lost'); assert.match(h.$('caseExplorerStatus').textContent, /^34 matching records/);
  h.caseAction('caseTransitions', 'transition', 'removed'); assert.match(h.$('caseExplorerStatus').textContent, /^750 matching records/);
});
test('below-threshold controls apply a score band without modifying KPI counts', () => {
  const h = fresh(), kpis = h.$('caseKpis').innerHTML;
  h.$('caseBelow').checked = true; h.$('caseBelow').fire('change'); h.input('caseBand', 3, 'change');
  assert.equal(h.caseState().state.below, true); assert.equal(h.$('caseBand').disabled, false);
  assert.equal(h.$('caseBandLabel').textContent, 'Score ≥ 82 and < 85'); assert.equal(h.$('caseKpis').innerHTML, kpis);
  h.$('caseClearFilters').click(); assert.equal(h.$('caseBelow').checked, false); assert.equal(h.$('caseBand').disabled, true);
});
test('search, sorting, empty results, and pagination respond without changing the cohort', () => {
  const h = fresh(); h.$('caseNext').click(); assert.match(h.$('casePageLabel').textContent, /Records 26–50/);
  h.$('casePrev').click(); assert.match(h.$('casePageLabel').textContent, /Records 1–25/);
  const cohort = h.$('caseCohortCount').textContent;
  h.input('caseSearch', 'SYN-TX-000001'); assert.match(h.$('caseExplorerStatus').textContent, /^1 matching records/);
  h.input('caseSearch', '<script>'); assert.match(h.$('caseRows').innerHTML, /No cases match/); assert.doesNotMatch(h.$('caseRows').innerHTML, /<script>/);
  assert.equal(h.$('caseDownloadFiltered').disabled, true); assert.equal(h.$('caseNext').disabled, true);
  assert.equal(h.$('caseCohortCount').textContent, cohort);
  h.$('caseClearFilters').click(); h.input('caseSort', 'score_desc', 'change'); assert.equal(h.caseState().state.sort, 'score_desc');
});
test('opening a record explains ground truth and both decisions; threshold changes refresh detail', () => {
  const h = fresh(); h.caseAction('caseRows', 'open', 'SYN-TX-000001');
  assert.equal(h.$('caseDetail').hidden, false); assert.match(h.$('caseDetailTitle').textContent, /SYN-TX-000001/);
  assert.match(h.$('caseDetailBody').innerHTML, /Label basis/); assert.match(h.$('caseDetailBody').innerHTML, /fixed before generating/);
  h.input('caseCandidate', 100); assert.match(h.$('caseDetailBody').innerHTML, /Candidate 100/);
  h.$('caseCloseDetail').click(); assert.equal(h.$('caseDetail').hidden, true);
});
test('review assumptions change hours and cost but retain detection outcomes', () => {
  const h = fresh(), transitions = h.$('caseTransitions').innerHTML;
  h.input('caseMinutes', 24, 'change'); h.input('caseHourlyCost', 100, 'change');
  assert.equal(h.caseState().state.minutes, 24); assert.equal(h.caseState().state.hourlyCost, 100);
  assert.equal(h.$('caseTransitions').innerHTML, transitions); assert.match(h.$('caseFinding').innerHTML, /313\.6/);
});
test('CSV exports all matching records, not only the visible page', async () => {
  const h = fresh(); h.caseAction('caseTransitions', 'transition', 'lost'); h.$('caseDownloadFiltered').click();
  const csv = await h.blobs[0].text(); assert.equal(csv.split('\r\n').length, 35);
  assert.match(csv, /"BaselineOutcome","CandidateOutcome","Transition"/); assert.match(csv, /"lost"/);
  assert.equal(h.downloads[0].name, 'fcc-synthetic-cases-1.0-filtered.csv');
});
test('full CSV ignores cohort filters and includes all 50,000 versioned records', async () => {
  const h = fresh(); h.input('caseChannel', 'trade', 'change'); h.$('caseDownloadAll').click();
  const csv = await h.blobs[0].text(); assert.equal(csv.split('\r\n').length, 50001); assert.match(csv, /"SWIFT"/);
});
test('manifest and comparison exports preserve reproducibility and denominator scope', async () => {
  const h = fresh(); h.input('caseChannel', 'swift', 'change'); h.$('caseDownloadManifest').click(); h.$('caseDownloadSummary').click();
  const manifest = JSON.parse(await h.blobs[0].text()), summary = JSON.parse(await h.blobs[1].text());
  assert.equal(manifest.recordCount, 50000); assert.equal(manifest.fingerprint, 'fnv1a32-17b607c4');
  assert.equal(summary.scope.channel, 'swift'); assert.ok(summary.scope.recordCount < 50000); assert.equal(summary.thresholds.candidate, 85);
  assert.equal(summary.results.baseline.positives, summary.results.candidate.positives); assert.match(summary.units, /not monthly/);
  h.timers.forEach(fn => fn()); assert.equal(h.revoked.length, 2);
});
test('case settings restore on reload and incompatible dataset versions reset safely', () => {
  const h = fresh(); h.input('caseCandidate', 90); h.input('caseRisk', 'High', 'change');
  const reloaded = harness(null, false, { cases: true, caseState: h.caseState(), mode: 'simulation' });
  assert.equal(reloaded.$('caseCandidate').value, '90'); assert.equal(reloaded.$('caseRisk').value, 'High'); assert.equal(reloaded.$('simulationWorkspace').hidden, false);
  const incompatible = harness(null, false, { cases: true, caseState: { datasetVersion: 'old-version', state: { candidate: 40 } } });
  assert.equal(incompatible.$('caseCandidate').value, '85');
});
test('reset restores analysis defaults without deleting simulation snapshots', () => {
  const h = fresh(); h.$('saveScenario').click(); h.input('caseCandidate', 95); h.input('caseSearch', 'test'); h.$('caseReset').click();
  assert.deepEqual(h.caseState().state, M.DEFAULTS); assert.equal(h.state().saved.length, 1);
});
test('zero-alert candidate and blocked browser storage remain usable', () => {
  const h = fresh(); h.input('caseCandidate', 100); assert.match(h.$('caseKpis').innerHTML, /—/); assert.doesNotMatch(h.$('caseKpis').innerHTML, /NaN|Infinity/);
  const blocked = harness(null, true, { cases: true }); assert.match(blocked.$('caseStorageNote').textContent, /unavailable/);
  blocked.input('caseCandidate', 95); assert.equal(blocked.$('caseCandidateNumber').value, '95');
});
