(function () {
  'use strict';
  const M = window.FCCModel;
  const $ = id => document.getElementById(id);
  const STORAGE_KEY = 'fcc-screening-lab-v1';
  const nf = new Intl.NumberFormat('en-CH', { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat('en-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const number = x => x == null ? '—' : nf.format(x);
  const pct = x => x == null ? '—' : decimal.format(x) + '%';
  const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cleanName = (s, fallback) => String(s || '').trim().slice(0, 48) || fallback;
  const diff = (a, b, suffix = '', decimals = 0) => {
    if (a == null || b == null) return 'Δ —';
    const d = a - b, rounded = +d.toFixed(decimals), n = decimals ? Math.abs(rounded).toFixed(decimals) : number(Math.abs(rounded));
    return 'Δ ' + (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + n + suffix;
  };
  let storageAvailable = true, current = M.clone(M.DEFAULTS), baseline = M.clone(M.DEFAULTS), saved = [], latest, currentCurve;
  let stored;
  try { stored = window.localStorage.getItem(STORAGE_KEY); } catch (_) { storageAvailable = false; }
  if (stored) {
    try {
      const data = JSON.parse(stored);
      if (data && data.version === 1) {
        const loadedCurrent = M.normalize(data.current || {}), loadedBaseline = M.normalize(data.baseline || {});
        const loadedSaved = Array.isArray(data.saved) ? data.saved.filter(s => s && typeof s === 'object').slice(0, 4).map((s, i) => ({ id: 'loaded-' + i, name: cleanName(s.name, 'Scenario ' + (i + 1)), params: M.normalize(s.params || {}) })) : [];
        current = loadedCurrent; baseline = loadedBaseline; saved = loadedSaved;
      }
    } catch (_) { /* Discard invalid old state; browser storage can still be available. */ }
  }
  function persist() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, current, baseline, saved })); }
    catch (_) { storageAvailable = false; }
    $('storageNote').textContent = storageAvailable ? 'Inputs and snapshots stay in this browser. No customer data or uploads.' : 'Browser storage is unavailable. The lab works for this session; snapshots will not persist after reload.';
  }
  function status(message) { $('scenarioStatus').textContent = message; }
  function buildChannelControls() {
    $('channelControls').innerHTML = M.CHANNELS.map(c => `<div id="channel-${c.id}" class="channel-control"><div class="channel-label-row"><label for="enabled-${c.id}"><input id="enabled-${c.id}" type="checkbox">${c.name}</label><output id="share-${c.id}" aria-label="${c.name} normalized share"></output></div><input id="weight-${c.id}" type="range" min="1" max="80" step="1" aria-label="${c.name} relative mix weight"></div>`).join('');
  }
  function syncControls() {
    const plain = ['transactions', 'referenceAlerts', 'fpShare', 'threshold', 'referenceRecall', 'highRiskShare', 'riskMultiplier', 'reviewMinutes', 'hourlyCost', 'analysts'];
    for (const key of plain) $(key).value = current[key];
    $('transactionsRange').value = current.transactions;
    $('referenceAlertsRange').value = current.referenceAlerts;
    $('referenceAlerts').max = $('referenceAlertsRange').max = Math.min(200000, current.transactions * .3);
    const labels = { fpShare: pct(current.fpShare), threshold: number(current.threshold), referenceRecall: pct(current.referenceRecall), highRiskShare: pct(current.highRiskShare), riskMultiplier: current.riskMultiplier.toFixed(2) + '×', reviewMinutes: number(current.reviewMinutes) + ' min', hourlyCost: 'CHF ' + number(current.hourlyCost), analysts: number(current.analysts) };
    for (const [key, value] of Object.entries(labels)) $(key + 'Value').textContent = value;
    for (const c of latest.channels) {
      $('enabled-' + c.id).checked = current.channels[c.id].enabled;
      $('weight-' + c.id).value = current.channels[c.id].weight;
      $('weight-' + c.id).disabled = !c.enabled;
      $('share-' + c.id).textContent = c.enabled ? pct(c.share * 100) : 'Off';
      $('channel-' + c.id).className = 'channel-control' + (c.enabled ? '' : ' disabled');
    }
    $('mixTotal').textContent = '100%';
    $('thresholdPill').textContent = 'Score ' + current.threshold;
    $('thresholdChart').setAttribute('aria-valuenow', current.threshold);
    $('thresholdChart').setAttribute('aria-valuetext', `Score ${current.threshold}: ${number(latest.alerts)} alerts, ${pct(latest.recall)} recall`);
  }
  function renderKpis(b) {
    const cards = [
      { label: 'Alert volume', value: number(latest.alerts), sub: decimal.format(latest.alertRate) + ' alerts per 1,000 transactions', delta: diff(latest.alerts, b.alerts) + ' alerts', formula: 'TP + FP. One alert per flagged synthetic transaction.', accent: true },
      { label: 'False-positive share', value: pct(latest.fpShare), sub: number(latest.fp) + ' false positives · precision ' + pct(latest.precision), delta: diff(latest.fpShare, b.fpShare, ' pp', 1), formula: 'FP ÷ (TP + FP) × 100. Denominator: alerts.' },
      { label: 'Detection recall', value: pct(latest.recall), sub: number(latest.tp) + ' of ' + number(latest.positives) + ' positives detected', delta: diff(latest.recall, b.recall, ' pp', 1), formula: 'TP ÷ (TP + FN) × 100. Denominator: synthetic positives.' },
      { label: 'Missed positives', value: number(latest.fn), sub: number(latest.highRiskMisses) + ' estimated high-risk misses', delta: diff(latest.fn, b.fn) + ' missed positives', formula: 'FN. Synthetic positives below the matching threshold.' },
      { label: 'Monthly review cost', value: number(latest.cost), unit: 'CHF', sub: number(latest.hours) + ' hours · ' + number(current.reviewMinutes) + ' min per alert', delta: diff(latest.cost, b.cost) + ' CHF', formula: 'Alerts × review minutes ÷ 60 × hourly cost. Illustrative CHF cost.' },
      { label: 'Capacity utilization', value: pct(latest.utilization), sub: decimal.format(latest.requiredAnalysts) + ' FTE needed · ' + current.analysts + ' available', delta: diff(latest.utilization, b.utilization, ' pp', 1), formula: 'Review hours ÷ (analysts × 140 monthly hours) × 100. Values above 100% exceed capacity.' }
    ];
    $('kpiGrid').innerHTML = cards.map(c => `<div class="kpi${c.accent ? ' accent' : ''}"><div class="kpi-label"><span>${c.label}</span><span class="info-icon" tabindex="0" title="${escape(c.formula)}" aria-label="${escape(c.formula)}">i</span></div><div class="kpi-value">${c.value}${c.unit ? '<span class="kpi-unit">' + c.unit + '</span>' : ''}</div><div class="kpi-sub">${c.sub}</div><div class="kpi-delta">${c.delta} vs baseline</div></div>`).join('');
  }
  function renderCurve() {
    currentCurve = M.curve(current);
    const W = 620, H = 250, L = 53, R = 42, T = 24, B = 36, plotW = W - L - R, plotH = H - T - B;
    const max = Math.max(100, ...currentCurve.map(p => p.alerts));
    const ceiling = Math.ceil(max / Math.pow(10, Math.floor(Math.log10(max)) - 1)) * Math.pow(10, Math.floor(Math.log10(max)) - 1);
    const x = score => L + (score - 40) / 55 * plotW;
    const yAlerts = value => T + plotH * (1 - value / ceiling);
    const yRecall = value => T + plotH * (1 - (value == null ? 0 : value) / 100);
    const short = v => v >= 1000000 ? (v / 1000000).toFixed(1) + 'm' : v >= 1000 ? number(v / 1000) + 'k' : number(v);
    const grid = Array.from({ length: 5 }, (_, i) => {
      const y = T + plotH * i / 4;
      return `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="#e4eae5"/><text x="${L - 10}" y="${y + 4}" text-anchor="end">${short(ceiling * (1 - i / 4))}</text><text x="${W - R + 10}" y="${y + 4}">${100 - i * 25}%</text>`;
    }).join('');
    const ticks = [40, 50, 60, 70, 80, 90, 95].map(s => `<text x="${x(s)}" y="${H - 15}" text-anchor="middle">${s}</text>`).join('');
    const path = (key, y) => currentCurve.map((p, i) => `${i ? 'L' : 'M'}${x(p.threshold).toFixed(2)},${y(p[key]).toFixed(2)}`).join(' ');
    const alertPath = path('alerts', yAlerts), recallPath = path('recall', yRecall), marker = x(current.threshold);
    const recallElements = latest.recall == null ? `<text x="${L + 12}" y="${T + 18}">No synthetic positives · recall unavailable</text>` : `<path d="${recallPath}" fill="none" stroke="#6273b8" stroke-width="2.8"/><circle cx="${marker}" cy="${yRecall(latest.recall)}" r="4.5" fill="#6273b8" stroke="white" stroke-width="2"/>`;
    $('thresholdChart').innerHTML = `<title>Threshold trade-off: alert workload and detection recall</title><desc>For the current inputs, increasing the threshold lowers alerts and recall when positives exist. Use left and right arrow keys or click a score to update the simulation.</desc><text x="${L}" y="12">Alerts</text><text x="${W - R}" y="12" text-anchor="end">Recall</text><path d="${alertPath} L${x(95)},${T + plotH} L${L},${T + plotH} Z" fill="#eaf5ee"/>${grid}<path d="${alertPath}" fill="none" stroke="#15836d" stroke-width="2.8"/>${recallElements}<line x1="${marker}" y1="${T}" x2="${marker}" y2="${T + plotH}" stroke="#738582" stroke-width="1.2" stroke-dasharray="4 4"/><circle cx="${marker}" cy="${yAlerts(latest.alerts)}" r="4.5" fill="#15836d" stroke="white" stroke-width="2"/>${ticks}<text x="${L + plotW / 2}" y="${H - 1}" text-anchor="middle">Minimum match score</text>`;
    $('chartTooltip').hidden = true;
  }
  function renderConfusion() {
    const cells = [ ['tp', 'True positives', latest.tp, 'Detected synthetic positives'], ['fp', 'False positives', latest.fp, 'Benign transactions alerted'], ['fn', 'False negatives', latest.fn, 'Missed synthetic positives'], ['tn', 'True negatives', latest.tn, 'Benign transactions passed'] ];
    $('confusionMatrix').innerHTML = cells.map(([key, name, value, caption]) => `<div class="matrix-cell ${key}"><span>${name} · ${key.toUpperCase()}</span><strong>${number(value)}</strong><small>${caption}</small></div>`).join('');
    $('statFpr').textContent = pct(latest.falsePositiveRate);
  }
  function renderChannels() {
    const max = Math.max(1, ...latest.channels.map(c => c.alerts));
    $('channelChart').innerHTML = latest.channels.map(c => `<div class="bar-row${c.enabled ? '' : ' inactive'}"><div class="bar-name">${c.name}<small>${c.enabled ? pct(c.share * 100) + ' of transactions' : 'Channel excluded'}</small></div><div class="bar-track" title="${escape(c.name)}: ${number(c.fp)} FP, ${number(c.tp)} TP"><div class="bar-segment fp" style="width:${c.fp / max * 100}%"></div><div class="bar-segment tp" style="width:${c.tp / max * 100}%"></div></div><div class="bar-total">${number(c.alerts)}<small>${c.enabled ? decimal.format(c.alertRate) + ' / 1,000' : '—'}</small></div></div>`).join('') + `<div class="bar-axis"><span></span><div><span>0</span><span>${number(max)} alerts</span></div><span></span></div>`;
    $('channelChart').setAttribute('aria-label', latest.channels.filter(c => c.enabled).map(c => `${c.name}: ${number(c.alerts)} alerts, ${number(c.fp)} false positives, ${number(c.tp)} true positives`).join('; '));
    $('channelTable').innerHTML = latest.channels.map(c => `<tr><td>${c.name}${c.enabled ? '' : ' · off'}</td><td>${pct(c.share * 100)}</td><td>${number(c.transactions)}</td><td>${number(c.alerts)}</td><td>${c.alerts ? pct(c.fpShare) : '—'}</td><td>${c.transactions ? decimal.format(c.alertRate) : '—'}</td><td>${number(c.fn)}</td></tr>`).join('') + `<tr><td><strong>Total</strong></td><td>100.0%</td><td><strong>${number(latest.transactions)}</strong></td><td><strong>${number(latest.alerts)}</strong></td><td>${pct(latest.fpShare)}</td><td>${decimal.format(latest.alertRate)}</td><td><strong>${number(latest.fn)}</strong></td></tr>`;
  }
  function renderInsight(b) {
    const removed = b.fp - latest.fp, missed = latest.fn - b.fn;
    let tradeoff;
    if (removed > 0 && missed > 0) tradeoff = `<strong>${number(removed)} fewer false positives</strong> alongside <strong>${number(missed)} additional missed positives</strong> versus the baseline.`;
    else if (removed < 0 && missed < 0) tradeoff = `<strong>${number(-missed)} fewer missed positives</strong> alongside <strong>${number(-removed)} additional false positives</strong> versus the baseline.`;
    else if (removed === 0 && missed === 0) tradeoff = `The detection counts match your baseline. Change the threshold, channel mix, or risk assumptions to explore the balance.`;
    else tradeoff = `Compared with baseline: ${diff(latest.fp, b.fp)} false positives and ${diff(latest.fn, b.fn)} missed positives. Review the assumptions as well as the counts.`;
    const capacity = latest.backlogHours > 0 ? `<strong>${number(latest.backlogHours)} review hours above capacity.</strong>` : `${number(latest.capacity - latest.hours)} review hours of capacity remain.`;
    $('insight').innerHTML = `<span class="insight-icon" aria-hidden="true">↔</span><div><strong class="insight-title">The balance in this scenario</strong>${tradeoff} ${capacity} <span>Volume, mix, and risk changes can alter the positive population; compare recall as well as missed counts.</span></div>`;
    $('modelNotice').hidden = !latest.saturation;
    $('modelNotice').textContent = 'This combination reaches the model’s 80% positive-population cap in at least one channel. Reduce reference volume or risk assumptions for a more useful screening experiment.';
  }
  function comparisonRows() {
    return [ { name: 'Baseline', tag: 'FROZEN', params: baseline, type: 'baseline' }, { name: 'Current scenario', tag: 'LIVE', params: current, type: 'live' }, ...saved.map(s => ({ ...s, tag: 'SAVED', type: 'saved' })) ];
  }
  function renderScenarios(b) {
    $('scenarioTable').innerHTML = comparisonRows().map(s => {
      const m = s.type === 'live' ? latest : s.type === 'baseline' ? b : M.calculate(s.params);
      const cell = (key, formatter = number, suffix = '', decimals = 0) => `${formatter(m[key])}${s.type === 'baseline' ? '' : '<small>' + diff(m[key], b[key], suffix, decimals) + '</small>'}`;
      const actions = s.type === 'saved' ? `<button type="button" data-action="load" data-id="${escape(s.id)}" aria-label="Load ${escape(s.name)}">Load</button><button type="button" data-action="remove" data-id="${escape(s.id)}" aria-label="Remove ${escape(s.name)}">×</button>` : s.type === 'baseline' ? '<button type="button" data-action="baseline" aria-label="Load baseline inputs">Load</button>' : '—';
      return `<tr class="${s.type === 'live' ? 'live-row' : ''}"><td class="scenario-name">${escape(s.name)}<small>${number(m.transactions)} tx · risk ${m.params.riskMultiplier.toFixed(2)}×</small><small>${m.channels.filter(c => c.enabled).length} channels · ${pct(m.params.highRiskShare)} high risk</small><span class="row-tag">${s.tag}</span></td><td>${m.params.threshold}</td><td>${cell('alerts')}</td><td>${cell('fpShare', pct, ' pp', 1)}</td><td>${cell('recall', pct, ' pp', 1)}</td><td>${cell('fn')}</td><td>${cell('hours')}</td><td>${cell('cost')}</td><td><div class="table-actions">${actions}</div></td></tr>`;
    }).join('');
    $('saveScenario').disabled = saved.length >= 4;
    $('saveScenario').textContent = saved.length >= 4 ? '4 / 4 saved' : 'Save scenario';
    $('clearSaved').disabled = saved.length === 0;
  }
  function render() {
    current = M.normalize(current);
    latest = M.calculate(current);
    const b = M.calculate(baseline);
    syncControls(); renderKpis(b); renderCurve(); renderConfusion(); renderChannels(); renderInsight(b); renderScenarios(b); persist();
  }
  function update(key, value) { current[key] = value; render(); }
  function scoreFromPointer(event) {
    const box = $('thresholdChart').getBoundingClientRect();
    if (!box.width) return current.threshold;
    const viewX = (event.clientX - box.left) / box.width * 620;
    return Math.max(40, Math.min(95, Math.round(40 + (viewX - 53) / 525 * 55)));
  }
  function tooltip(score) {
    const point = currentCurve[score - 40];
    if (!point) return;
    $('chartTooltip').innerHTML = `<strong>Score ${score}</strong>${number(point.alerts)} alerts · ${pct(point.recall)} recall<br>${number(point.fn)} missed positives · ${pct(point.fpShare)} FP share`;
    $('chartTooltip').hidden = false;
  }
  function exportCsv() {
    const header = ['Scenario', 'Type', 'Threshold', 'Transactions', 'Reference alerts', 'Reference FP share pct', 'Reference sensitivity pct', 'High-risk share pct', 'Risk multiplier', 'Review minutes', 'Hourly cost CHF', 'Available analysts', 'Alerts', 'True positives', 'False positives', 'False negatives', 'True negatives', 'FP share pct', 'Precision pct', 'Recall pct', 'Statistical FP rate pct', 'Alerts per 1000', 'Review hours', 'Cost CHF', 'Capacity utilization pct', ...M.CHANNELS.flatMap(c => [c.name + ' enabled', c.name + ' mix pct'])];
    const quote = value => {
      let s = value == null ? '' : String(value);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const rows = comparisonRows().map(s => {
      const m = M.calculate(s.params), p = m.params;
      return [s.name, s.type, p.threshold, m.transactions, p.referenceAlerts, p.fpShare, p.referenceRecall, p.highRiskShare, p.riskMultiplier, p.reviewMinutes, p.hourlyCost, p.analysts, m.alerts, m.tp, m.fp, m.fn, m.tn, m.fpShare, m.precision, m.recall, m.falsePositiveRate, m.alertRate, m.hours, m.cost, m.utilization, ...m.channels.flatMap(c => [c.enabled, c.share * 100])];
    });
    const text = [header, ...rows].map(r => r.map(quote).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'fcc-synthetic-scenarios.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('Exported baseline, current, and saved scenarios with all assumptions. Synthetic data only.');
  }
  function bind() {
    for (const key of ['fpShare', 'threshold', 'referenceRecall', 'highRiskShare', 'riskMultiplier', 'reviewMinutes', 'hourlyCost', 'analysts']) $(key).addEventListener('input', e => update(key, +e.target.value));
    for (const key of ['transactions', 'referenceAlerts']) {
      $(key).addEventListener('change', e => update(key, e.target.value === '' ? M.DEFAULTS[key] : +e.target.value));
      $(key + 'Range').addEventListener('input', e => update(key, +e.target.value));
    }
    for (const c of M.CHANNELS) {
      $('enabled-' + c.id).addEventListener('change', e => {
        if (!e.target.checked && M.CHANNELS.filter(x => current.channels[x.id].enabled).length === 1) {
          e.target.checked = true;
          status('Keep at least one channel enabled.');
          return;
        }
        current.channels[c.id].enabled = e.target.checked; render();
      });
      $('weight-' + c.id).addEventListener('input', e => { current.channels[c.id].weight = +e.target.value; render(); });
    }
    $('resetInputs').addEventListener('click', () => { current = M.clone(M.DEFAULTS); $('preset').value = 'balanced'; render(); status('Inputs reset. Your baseline and saved scenarios are retained.'); });
    $('applyPreset').addEventListener('click', () => { current = M.preset(current, $('preset').value); render(); status('Experiment applied. Other simulation inputs are retained.'); });
    $('setBaseline').addEventListener('click', () => { baseline = M.clone(current); render(); status('Current assumptions captured as the frozen baseline.'); });
    $('restoreBaseline').addEventListener('click', () => { baseline = M.clone(M.DEFAULTS); render(); status('Original baseline restored. Current inputs and saved scenarios are retained.'); });
    $('saveScenario').addEventListener('click', () => {
      if (saved.length >= 4) { status('Four scenarios are saved. Remove one to save another.'); return; }
      const name = cleanName($('scenarioName').value, 'Scenario ' + (saved.length + 1));
      saved.push({ id: 'scenario-' + Date.now() + '-' + saved.length, name, params: M.clone(current) });
      $('scenarioName').value = ''; render(); status('Saved “' + name + '”. Change inputs or load a snapshot to compare.');
    });
    $('clearSaved').addEventListener('click', () => { saved = []; render(); status('Saved scenarios cleared. Baseline and current inputs are retained.'); });
    $('scenarioTable').addEventListener('click', e => {
      const button = e.target.closest('button[data-action]');
      if (!button) return;
      const action = button.dataset.action, s = saved.find(x => x.id === button.dataset.id);
      if (action === 'baseline') { current = M.clone(baseline); render(); status('Baseline inputs loaded into the current scenario.'); }
      if (action === 'load' && s) { current = M.clone(s.params); render(); status('Loaded “' + s.name + '”. The snapshot remains frozen.'); }
      if (action === 'remove' && s) { saved = saved.filter(x => x.id !== s.id); render(); status('Removed “' + s.name + '”.'); }
    });
    $('scenarioName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('saveScenario').click(); } });
    $('exportScenarios').addEventListener('click', exportCsv);
    $('thresholdChart').addEventListener('pointermove', e => tooltip(scoreFromPointer(e)));
    $('thresholdChart').addEventListener('pointerleave', () => { $('chartTooltip').hidden = true; });
    $('thresholdChart').addEventListener('click', e => { update('threshold', scoreFromPointer(e)); tooltip(current.threshold); });
    $('thresholdChart').addEventListener('focus', () => tooltip(current.threshold));
    $('thresholdChart').addEventListener('blur', () => { $('chartTooltip').hidden = true; });
    $('thresholdChart').addEventListener('keydown', e => {
      const key = e.key;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
      e.preventDefault();
      const score = key === 'Home' ? 40 : key === 'End' ? 95 : current.threshold + (key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1);
      update('threshold', score); tooltip(current.threshold);
    });
  }
  buildChannelControls(); bind(); render();
})();
