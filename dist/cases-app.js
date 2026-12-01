(function () {
  'use strict';
  const M = window.FCCCases, $ = id => document.getElementById(id);
  const benchmark = M.generate(), rowsById = new Map(benchmark.records.map(r => [r.id, r]));
  const KEY = 'fcc-fixed-case-analysis-v1', MODE_KEY = 'fcc-lab-active-mode';
  const nf = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 0 });
  const df = new Intl.NumberFormat('en-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const money = new Intl.NumberFormat('en-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const number = v => v == null ? '—' : nf.format(v), pct = v => v == null ? '—' : df.format(v) + '%';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const outcomeLabel = { TP: 'True positive', FP: 'False positive', FN: 'Missed positive', TN: 'True negative' };
  const transitionLabel = { lost: 'TP to FN · newly missed positive', removed: 'FP to TN · false positive removed', recovered: 'FN to TP · recovered positive', added: 'TN to FP · added false positive', unchanged: 'Decision unchanged' };
  const tag = v => `<span class="outcome-tag ${v}" title="${outcomeLabel[v]}">${v}</span>`;
  const delta = (a, b, percent = false, fractional = false) => {
    if (a == null || b == null) return '—';
    const v = +(a - b).toFixed(percent || fractional ? 1 : 0);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + (percent ? df.format(Math.abs(v)) + ' pp' : fractional ? df.format(Math.abs(v)) : number(Math.abs(v)));
  };
  let state = M.normalize(M.DEFAULTS), mode = 'cases', page = 1, scope, comparison, selected = [], detailId = null, storageOK = true;
  const PAGE_SIZE = 25;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (saved && saved.datasetVersion === M.VERSION) state = M.normalize(saved.state);
    if (window.localStorage.getItem(MODE_KEY) === 'simulation') mode = 'simulation';
  } catch (_) { /* Invalid or unavailable persisted state never blocks analysis. */ }
  function persist() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ datasetVersion: M.VERSION, state }));
      window.localStorage.setItem(MODE_KEY, mode);
    } catch (_) { storageOK = false; }
    $('caseStorageNote').textContent = storageOK ? 'Case-analysis settings are saved in this browser. Your population-simulation scenarios use their existing separate storage.' : 'Browser storage is unavailable. Case analysis works for this session; settings will not survive reload.';
  }
  function setMode(next) {
    mode = next === 'simulation' ? 'simulation' : 'cases';
    $('caseWorkbench').hidden = mode !== 'cases'; $('simulationWorkspace').hidden = mode === 'cases';
    $('caseMode').setAttribute('aria-pressed', mode === 'cases' ? 'true' : 'false');
    $('simulationMode').setAttribute('aria-pressed', mode === 'simulation' ? 'true' : 'false');
    $('caseMode').className = 'mode-button' + (mode === 'cases' ? ' is-active' : '');
    $('simulationMode').className = 'mode-button' + (mode === 'simulation' ? ' is-active' : '');
    $('modeDescription').textContent = mode === 'cases' ? 'Trace each KPI to a fixed synthetic record.' : 'Explore aggregate outcomes under adjustable assumptions.';
    $('labPeriod').textContent = mode === 'cases' ? 'Fixed synthetic benchmark' : 'Monthly population simulation';
    $('labPeriodSub').textContent = mode === 'cases' ? 'Same records. Two thresholds.' : 'One transaction · one screening decision';
    $('labSkipLink').setAttribute('href', mode === 'cases' ? '#caseWorkbench' : '#results');
    persist();
  }
  function syncControls() {
    for (const [id, key] of Object.entries({ caseBaseline: 'baseline', caseBaselineNumber: 'baseline', caseCandidate: 'candidate', caseCandidateNumber: 'candidate', caseMinutes: 'minutes', caseHourlyCost: 'hourlyCost', caseChannel: 'channel', caseRisk: 'risk', caseOutcome: 'outcome', caseTransition: 'transition', caseSearch: 'query', caseSort: 'sort', caseBand: 'band' })) $(id).value = state[key];
    $('caseBelow').checked = state.below;
    $('caseBand').disabled = !state.below;
    $('caseBandLabel').textContent = `Score ≥ ${state.candidate - state.band} and < ${state.candidate}`;
    $('caseCurrentScore').textContent = 'Candidate B · ' + state.candidate;
    $('caseCohortCount').textContent = `${number(scope.length)} of ${number(benchmark.records.length)} records · ${number(comparison.candidate.positives)} synthetic positives`;
  }
  function renderKpis() {
    const m = comparison.candidate;
    const cards = [
      ['Alert volume', number(m.alerts), 'TP + FP · above threshold', 'alerts'],
      ['False positives', number(m.fp), pct(m.fpShare) + ' of alerts', 'FP'],
      ['Missed positives', number(m.fn), number(m.highRiskMisses) + ' high-risk misses', 'FN'],
      ['Detection recall', pct(m.recall), number(m.tp) + ' / ' + number(m.positives) + ' positives', 'positives'],
      ['Precision', pct(m.precision), 'TP ÷ (TP + FP)', 'alerts'],
      ['Review hours', df.format(m.hours), 'Illustrative CHF ' + number(m.cost), 'alerts']
    ];
    $('caseKpis').innerHTML = cards.map(([label, value, sub, filter]) => `<button type="button" class="case-kpi" data-case-action="outcome" data-case-value="${filter}" aria-label="${label}: ${value}. Inspect associated cases."><span class="case-kpi-label">${label}</span><strong class="case-kpi-value">${value}</strong><span class="case-kpi-sub">${sub}</span><span class="case-kpi-link">Inspect cases</span></button>`).join('');
  }
  function renderSweep() {
    const points = M.sweep(scope, state), width = 760, height = 285, left = 65, right = 60, top = 27, bottom = 47;
    const pw = width - left - right, ph = height - top - bottom, max = Math.max(1, ...points.map(p => p.alerts));
    const x = s => left + (s - 40) / 60 * pw, y = v => top + ph * (1 - v / max), yr = v => top + ph * (1 - v / 100);
    const path = (key, fn) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.threshold).toFixed(2)},${fn(p[key] || 0).toFixed(2)}`).join(' ');
    const grid = [0, 1, 2, 3, 4].map(i => {
      const yy = top + ph * i / 4;
      return `<line x1="${left}" y1="${yy}" x2="${width - right}" y2="${yy}" stroke="#dfe7e1"/><text x="${left - 11}" y="${yy + 5}" text-anchor="end">${number(max * (1 - i / 4))}</text><text x="${width - right + 11}" y="${yy + 5}">${100 - i * 25}%</text>`;
    }).join('');
    const markers = [['A', state.baseline, '#758985'], ['B', state.candidate, '#193e35']].map(([name, score, color]) => `<line x1="${x(score)}" x2="${x(score)}" y1="${top}" y2="${height - bottom}" stroke="${color}" stroke-dasharray="5 4"/><text x="${x(score)}" y="${top - (name === 'A' && state.baseline === state.candidate ? 16 : 5)}" text-anchor="middle">${name} ${score}</text>`).join('');
    const labels = [40, 50, 60, 70, 80, 90, 100].map(s => `<text x="${x(s)}" y="${height - bottom + 24}" text-anchor="middle">${s}</text>`).join('');
    const recallLine = comparison.candidate.positives ? `<path d="${path('recall', yr)}" fill="none" stroke="#6273b8" stroke-width="3"/>` : `<text x="${left + 15}" y="${top + 27}">Recall unavailable · no positives in cohort</text>`;
    $('caseSweep').innerHTML = `<title>Alerts and recall across thresholds on fixed synthetic records</title><desc>Baseline ${state.baseline}, candidate ${state.candidate}, ${scope.length} records. See the adjacent comparison table for exact values.</desc>${grid}<path d="${path('alerts', y)}" fill="none" stroke="#15836d" stroke-width="3"/>${recallLine}${markers}${labels}<text x="${left + pw / 2}" y="${height - 3}" text-anchor="middle">Minimum generated match score</text>`;
  }
  function renderTransitions() {
    const c = comparison.changes;
    const items = [['removed', 'False positives removed', 'FP to TN · benign cases passed'], ['lost', 'Newly missed positives', 'TP to FN · positives no longer alerted'], ['recovered', 'Recovered positives', 'FN to TP · positives now alerted'], ['added', 'Added false positives', 'TN to FP · benign cases now alerted']];
    $('caseTransitions').innerHTML = items.map(([key, name, description]) => `<button type="button" class="case-transition ${key}" data-case-action="transition" data-case-value="${key}" aria-label="Inspect ${name.toLowerCase()}: ${c[key]} cases"><span>${name}<strong>${number(c[key])}</strong></span><small>${description}</small></button>`).join('');
    $('caseTransitionTotals').textContent = `${number(comparison.changed)} decisions change; ${number(c.unchanged)} remain unchanged. Click any change to inspect its records.`;
    const a = comparison.baseline, b = comparison.candidate;
    let finding;
    if (state.candidate > state.baseline) finding = `<strong>${number(c.removed)} false positives removed</strong> with <strong>${number(c.lost)} newly missed positives</strong>. Review demand falls by <strong>${df.format(a.hours - b.hours)} hours</strong> (illustrative CHF ${number(a.cost - b.cost)}).`;
    else if (state.candidate < state.baseline) finding = `<strong>${number(c.recovered)} positives recovered</strong> with <strong>${number(c.added)} added false positives</strong>. Review demand rises by <strong>${df.format(b.hours - a.hours)} hours</strong> (illustrative CHF ${number(b.cost - a.cost)}).`;
    else finding = 'The thresholds are equal. Every case keeps the same screening decision.';
    $('caseFinding').innerHTML = finding + ' The synthetic positive population is fixed at <strong>' + number(b.positives) + '</strong> in both scenarios. These counts describe this benchmark cohort; they are not monthly projections.';
  }
  function renderComparison() {
    const a = comparison.baseline, b = comparison.candidate;
    const metrics = [['positives', 'Synthetic positives · fixed'], ['alerts', 'Alert volume · TP + FP'], ['tp', 'True positives'], ['fp', 'False positives'], ['fn', 'Missed positives · FN'], ['fpShare', 'False-positive share', true], ['precision', 'Precision', true], ['recall', 'Recall / sensitivity', true], ['falsePositiveRate', 'Statistical false-positive rate', true], ['hours', 'Review hours · cohort estimate', false, true], ['cost', 'Illustrative review cost · CHF']];
    $('caseBaselineColumn').textContent = 'Baseline A · ' + state.baseline;
    $('caseCandidateColumn').textContent = 'Candidate B · ' + state.candidate;
    $('caseComparison').innerHTML = metrics.map(([key, label, percent, fractional]) => `<tr><td>${label}</td><td>${percent ? pct(a[key]) : fractional ? df.format(a[key]) : number(a[key])}</td><td>${percent ? pct(b[key]) : fractional ? df.format(b[key]) : number(b[key])}</td><td>${delta(b[key], a[key], percent, fractional)}</td></tr>`).join('');
    $('caseChannelChanges').innerHTML = M.CHANNELS.filter(c => state.channel === 'all' || c.id === state.channel).map(c => {
      const data = scope.filter(r => r.channel === c.id), d = M.compare(data, state).changes;
      return `<tr><td>${c.name}</td><td>${number(data.length)}</td><td>${number(d.removed)}</td><td>${number(d.lost)}</td><td>${number(d.recovered)}</td><td>${number(d.added)}</td></tr>`;
    }).join('');
  }
  function renderExplorer() {
    selected = M.selectCases(scope, state);
    const pages = Math.max(1, Math.ceil(selected.length / PAGE_SIZE)); page = Math.min(pages, Math.max(1, page));
    const start = (page - 1) * PAGE_SIZE, shown = selected.slice(start, start + PAGE_SIZE);
    $('caseRows').innerHTML = shown.length ? shown.map(r => `<tr><td>${r.id}</td><td>${r.channelName}</td><td>${r.risk}</td><td>${df.format(r.score)}</td><td>${r.positive ? 'Positive' : 'Benign'}</td><td>${tag(M.outcome(r, state.baseline))}</td><td>${tag(M.outcome(r, state.candidate))}</td><td>${r.pattern}</td><td><button type="button" class="case-open" data-case-action="open" data-case-value="${r.id}" aria-label="Inspect ${r.id}">Open</button></td></tr>`).join('') : '<tr><td colspan="9" class="case-empty">No cases match these explorer filters. Clear the explorer filters or widen the analysis cohort.</td></tr>';
    $('caseExplorerStatus').textContent = `${number(selected.length)} matching records within the ${number(scope.length)}-record analysis cohort. Explorer filters do not change the KPIs above.`;
    $('casePageLabel').textContent = selected.length ? `Records ${number(start + 1)}–${number(Math.min(start + PAGE_SIZE, selected.length))} of ${number(selected.length)} · page ${page} / ${pages}` : '0 matching records';
    $('casePrev').disabled = page <= 1; $('caseNext').disabled = page >= pages;
    $('caseDownloadFiltered').disabled = selected.length === 0;
    if (detailId) {
      const record = rowsById.get(detailId);
      if (record && (state.channel === 'all' || record.channel === state.channel) && (state.risk === 'all' || record.risk === state.risk)) renderDetail(record);
      else { detailId = null; $('caseDetail').hidden = true; }
    }
  }
  function renderDetail(r) {
    const a = M.outcome(r, state.baseline), b = M.outcome(r, state.candidate), change = M.transition(r, state.baseline, state.candidate);
    $('caseDetailTitle').textContent = r.id + ' · synthetic case';
    const fields = [['Channel', r.channelName], ['Risk rating', r.risk], ['Generated score', df.format(r.score)], ['Synthetic amount', 'CHF ' + money.format(r.amount)], ['Fixed ground truth', r.positive ? 'Positive · same invented identity' : 'Benign · distinct invented identities'], ['Pattern annotation', r.pattern], ['Entity identity token', r.entity], ['Candidate identity token', r.candidate]];
    $('caseDetailBody').innerHTML = `<dl class="case-detail-grid">${fields.map(([name, value]) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><div class="case-detail-decision"><span>Baseline ${state.baseline}: ${tag(a)}</span><span>Candidate ${state.candidate}: ${tag(b)}</span><strong>${transitionLabel[change]}</strong></div><p><strong>Why this outcome?</strong> Score ${df.format(r.score)} is ${r.score >= state.candidate ? 'at or above' : 'below'} candidate threshold ${state.candidate}, so the case is ${r.score >= state.candidate ? 'alerted' : 'passed'}. Its independently assigned synthetic label is ${r.positive ? 'positive' : 'benign'}, giving ${outcomeLabel[b].toLowerCase()} (${b}).</p><p><strong>Label basis:</strong> ${r.positive ? 'The record and candidate share the same invented underlying identity.' : 'The record and candidate represent different invented underlying identities.'} The label was fixed before generating the score and is unchanged by the threshold. Pattern annotations and scores are generated for practice; they are not results from an actual matching engine.</p><p class="case-secondary">${M.VERSION} · ${benchmark.manifest.fingerprint}</p>`;
    $('caseDetail').hidden = false;
  }
  function openRecord(id) {
    const r = rowsById.get(id); if (!r) return;
    detailId = id; renderDetail(r);
    $('caseDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); $('caseDetailTitle').focus({ preventScroll: true });
  }
  function render() {
    state = M.normalize(state); scope = M.cohort(benchmark.records, state); comparison = M.compare(scope, state);
    syncControls(); renderKpis(); renderSweep(); renderTransitions(); renderComparison(); renderExplorer(); persist();
  }
  function download(filename, content, type) {
    const blob = new Blob([content], { type }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('caseExplorerStatus').textContent = 'Downloaded ' + filename + '. Synthetic data only.';
  }
  function clearExplorer() { state = { ...state, outcome: 'all', transition: 'all', below: false, band: 5, query: '', sort: 'distance' }; detailId = null; $('caseDetail').hidden = true; page = 1; }
  function inspect(filter, value) {
    clearExplorer(); state[filter] = value; syncControls(); renderExplorer(); persist();
    $('caseExplorer').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('caseExplorer').focus({ preventScroll: true });
  }
  function bind() {
    $('caseMode').addEventListener('click', () => setMode('cases'));
    $('simulationMode').addEventListener('click', () => setMode('simulation'));
    for (const [id, key, event] of [ ['caseBaseline', 'baseline', 'input'], ['caseBaselineNumber', 'baseline', 'change'], ['caseCandidate', 'candidate', 'input'], ['caseCandidateNumber', 'candidate', 'change'], ['caseMinutes', 'minutes', 'change'], ['caseHourlyCost', 'hourlyCost', 'change'], ['caseChannel', 'channel', 'change'], ['caseRisk', 'risk', 'change'] ]) $(id).addEventListener(event, e => { state[key] = e.target.value; page = 1; render(); });
    for (const [id, key, event] of [['caseOutcome', 'outcome', 'change'], ['caseTransition', 'transition', 'change'], ['caseSort', 'sort', 'change'], ['caseBand', 'band', 'change'], ['caseSearch', 'query', 'input']]) $(id).addEventListener(event, e => {
      state[key] = e.target.value; state = M.normalize(state); page = 1;
      // Do not reset the search input while typing: preserve its caret.
      if (id !== 'caseSearch') syncControls(); renderExplorer(); persist();
    });
    $('caseBelow').addEventListener('change', e => { state.below = e.target.checked; page = 1; syncControls(); renderExplorer(); persist(); });
    $('caseClearFilters').addEventListener('click', () => { clearExplorer(); syncControls(); renderExplorer(); persist(); });
    $('caseReset').addEventListener('click', () => { state = M.normalize(M.DEFAULTS); detailId = null; $('caseDetail').hidden = true; page = 1; render(); });
    $('casePrev').addEventListener('click', () => { page--; renderExplorer(); });
    $('caseNext').addEventListener('click', () => { page++; renderExplorer(); });
    $('caseCloseDetail').addEventListener('click', () => { detailId = null; $('caseDetail').hidden = true; $('caseExplorer').focus({ preventScroll: true }); });
    for (const id of ['caseKpis', 'caseTransitions', 'caseRows']) $(id).addEventListener('click', e => {
      const b = e.target.closest('button[data-case-action]'); if (!b) return;
      if (b.dataset.caseAction === 'open') openRecord(b.dataset.caseValue);
      if (b.dataset.caseAction === 'outcome') inspect('outcome', b.dataset.caseValue);
      if (b.dataset.caseAction === 'transition') inspect('transition', b.dataset.caseValue);
    });
    $('caseDownloadAll').addEventListener('click', () => download('fcc-synthetic-cases-1.0-all.csv', M.csv(benchmark.records, state), 'text/csv;charset=utf-8'));
    $('caseDownloadFiltered').addEventListener('click', () => download('fcc-synthetic-cases-1.0-filtered.csv', M.csv(selected, state), 'text/csv;charset=utf-8'));
    $('caseDownloadManifest').addEventListener('click', () => download('fcc-synthetic-cases-1.0-manifest.json', JSON.stringify(benchmark.manifest, null, 2), 'application/json'));
    $('caseDownloadSummary').addEventListener('click', () => download('fcc-threshold-comparison.json', JSON.stringify({ dataset: benchmark.manifest, scope: { channel: state.channel, risk: state.risk, recordCount: scope.length }, thresholds: { baseline: state.baseline, candidate: state.candidate }, reviewAssumptions: { minutesPerAlert: state.minutes, hourlyCostCHF: state.hourlyCost }, results: comparison, explorerFilters: { outcome: state.outcome, transition: state.transition, below: state.below, band: state.band, query: state.query }, units: 'Counts and review estimates apply to the selected benchmark cohort, not monthly projections.', note: 'Explorer filters affect displayed records only; comparison metrics use the analysis cohort.' }, null, 2), 'application/json'));
  }
  $('caseDatasetMeta').textContent = `${M.VERSION} · ${number(benchmark.records.length)} records · seed ${M.SEED} · ${benchmark.manifest.fingerprint}`;
  bind(); render(); setMode(mode);
})();
