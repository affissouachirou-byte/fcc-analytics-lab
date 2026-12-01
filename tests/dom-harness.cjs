// Dependency-free DOM/event harness. Exercises the actual app handlers; does not render CSS or emulate a browser engine.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const M = require('../dist/model.js');
const decode = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function harness(initialStorage = null, unavailable = false, options = {}) {
  const elements = new Map(), storage = new Map(), downloads = [], timers = [], blobs = [], revoked = [];
  class Element {
    constructor(tag = 'div', id = '', attrs = {}) {
      this.tag = tag; this.id = id; this.attrs = attrs; this.listeners = {}; this.dataset = {};
      this._value = ''; this.checked = false; this.disabled = false; this.hidden = 'hidden' in attrs; this.textContent = ''; this._html = ''; this.className = '';
      for (const [k, v] of Object.entries(attrs)) if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = decode(v);
      if (id) elements.set(id, this);
    }
    set value(v) { this._value = String(v); } get value() { return this._value; }
    set innerHTML(html) { this._html = html; parse(html); } get innerHTML() { return this._html; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    fire(type, overrides = {}) {
      const event = { type, target: this, preventDefault() { this.prevented = true; }, ...overrides };
      for (const handler of this.listeners[type] || []) handler(event);
      return event;
    }
    click() { if (!this.disabled) { if (this.tag === 'a' && this.download) downloads.push({ name: this.download, href: this.href }); this.fire('click'); } }
    closest(selector) { return this.tag === 'button' && (selector === 'button[data-action]' && this.dataset.action || selector === 'button[data-case-action]' && this.dataset.caseAction) ? this : null; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 620, height: 250 }; }
    appendChild() {} remove() {}
    scrollIntoView() {} focus() { this.focused = true; }
  }
  function attributes(text) {
    const attrs = {};
    for (const match of text.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[match[1]] = match[2] === undefined ? '' : match[2];
    return attrs;
  }
  function parse(html) {
    for (const match of html.matchAll(/<([\w-]+)\b([^>]*)>/g)) {
      const attrs = attributes(match[2]);
      if (attrs.id && !elements.has(attrs.id)) new Element(match[1], attrs.id, attrs);
    }
  }
  parse(fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8'));
  elements.get('preset').value = 'balanced';
  if (initialStorage) storage.set('fcc-screening-lab-v1', typeof initialStorage === 'string' ? initialStorage : JSON.stringify(initialStorage));
  if (options.caseState) storage.set('fcc-fixed-case-analysis-v1', JSON.stringify(options.caseState));
  if (options.mode) storage.set('fcc-lab-active-mode', options.mode);
  const document = {
    getElementById(id) { const el = elements.get(id); if (!el) throw Error('Missing DOM element: ' + id); return el; },
    createElement(tag) { return new Element(tag); }, body: new Element('body')
  };
  const localStorage = { getItem(k) { if (unavailable) throw Error('storage blocked'); return storage.get(k) || null; }, setItem(k, v) { if (unavailable) throw Error('storage blocked'); storage.set(k, v); } };
  const url = { createObjectURL(blob) { blobs.push(blob); return 'blob:synthetic-' + blobs.length; }, revokeObjectURL(u) { revoked.push(u); } };
  const context = vm.createContext({ window: { FCCModel: M, FCCCases: options.cases ? require('../dist/cases-model.js') : undefined, localStorage }, document, Intl, Blob, URL: url, setTimeout: fn => timers.push(fn), console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/app.js'), 'utf8'), context, { filename: 'app.js' });
  if (options.cases) vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/cases-app.js'), 'utf8'), context, { filename: 'cases-app.js' });
  const $ = id => document.getElementById(id);
  function action(action, id) {
    const btn = new Element('button', '', { 'data-action': action, ...(id ? { 'data-id': id } : {}) });
    $('scenarioTable').fire('click', { target: btn });
  }
  return { $, storage, downloads, blobs, timers, revoked, action,
    state: () => JSON.parse(storage.get('fcc-screening-lab-v1')),
    caseState: () => JSON.parse(storage.get('fcc-fixed-case-analysis-v1')),
    caseAction(container, action, value) { const btn = new Element('button', '', { 'data-case-action': action, 'data-case-value': value }); $(container).fire('click', { target: btn }); },
    input(id, value, type = 'input') { $(id).value = value; $(id).fire(type); },
    enable(id, checked) { $('enabled-' + id).checked = checked; $('enabled-' + id).fire('change'); } };
}
module.exports = harness;
