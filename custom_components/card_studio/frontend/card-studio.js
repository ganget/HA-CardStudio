import yaml from './js-yaml.mjs';

const COLS = 12, ROW = 20, TYPE = 'custom:card-studio-card';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// {{ sensor.x }} gives the state, {{ sensor.x.attribute }} an attribute
const fill = (html, hass) => html.replace(/{{\s*([a-z_]+\.[a-z0-9_]+)(?:\.(\w+))?\s*}}/g, (_, id, attr) => {
  const s = hass.states[id];
  return esc((s && (attr ? s.attributes[attr] : s.state)) ?? '–');
});

const ON = ['on', 'open', 'opening', 'playing', 'cleaning', 'heat', 'cool', 'unlocked', 'home'];
const rgb = (hex) => hex.match(/\w\w/g).map((h) => parseInt(h, 16)).join(',');
const toHex = (c) => '#' + String(c).split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('');

const BASE = `
  .item.off{opacity:.35}
  .grid{container-type:inline-size} .grid{position:relative}
  .box.column{flex-direction:column} .box.auto{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(var(--min,140px),100%),1fr))}
  @container (max-width:399px){
    .box.n-row{display:flex;flex-direction:row} .box.n-column{display:flex;flex-direction:column} .item.hide-narrow{display:none}
    .grid>.stack{grid-column:1/-1!important;grid-row:auto!important}}
  @container (min-width:400px) and (max-width:699px){
    .box.m-row{display:flex;flex-direction:row} .box.m-column{display:flex;flex-direction:column} .item.hide-medium{display:none}}
  @container (min-width:700px){.item.hide-wide{display:none}}
  .item[data-anim=pulse]{animation:pulse 1.5s ease-in-out infinite} .item[data-anim=blink]{animation:blink 1s steps(2) infinite}
  .item[data-anim=spin]{--spin:spin 2s linear infinite}
  @keyframes pulse{50%{transform:scale(.96);opacity:.7}} @keyframes blink{50%{opacity:.25}}
  @media(prefers-reduced-motion:reduce){.item,.links line{animation:none!important}}
  .grid{position:relative} .item{z-index:1} .box{display:flex;gap:6px} .box>.item{flex:1}
  svg.links{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
  .links line{stroke:rgb(var(--c));stroke-width:3;stroke-linecap:round;stroke-dasharray:4 12;animation:flow 1s linear infinite}
  .links line.idle{animation:none;opacity:.3} @keyframes flow{to{stroke-dashoffset:-16}}
  :host{display:block} ha-card{--c:139,155,196;position:relative;overflow:hidden;padding:12px}
  ha-card.fp300{border:1px solid transparent;box-shadow:none;padding-bottom:20px;background:linear-gradient(135deg,rgba(var(--c),.12),transparent 55%),var(--card-background-color)}
  ha-card.fp300:hover{border-color:rgba(var(--c),.7)}
  ha-card.fp300::after{content:"";position:absolute;left:7.5%;bottom:0;width:85%;height:5px;border-radius:5px 5px 0 0;background:rgb(var(--c));opacity:.6}
  ha-card.glass{background:rgba(var(--c),.1);backdrop-filter:blur(14px);border:1px solid rgba(var(--c),.3)}
  ha-card.solid{background:linear-gradient(160deg,rgba(var(--c),.4),rgba(var(--c),.15)),var(--card-background-color)}
  ha-card.outline{background:transparent;box-shadow:none;border:2px solid rgb(var(--c))}
  .grid{display:grid;grid-template-columns:repeat(${COLS},minmax(0,1fr));grid-auto-rows:minmax(${ROW}px,auto);gap:4px}
  .item{position:relative;min-width:0;overflow:auto}
  button{font:inherit;font-size:12px;color:var(--primary-text-color);background:rgba(127,127,127,.12);border:0;border-radius:10px;padding:7px 10px;cursor:pointer}
  button:hover{background:rgba(var(--c),.3)}
  .edit .item{cursor:move;outline:1px dashed var(--divider-color);touch-action:none;user-select:none}
  .edit .item:not(.box)>*:not(.grip){pointer-events:none} .edit .sel{outline:2px solid var(--primary-color)}
  .grip{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--primary-color) 50%)}`;

class StudioCard extends HTMLElement {
  setConfig(config) {
    if (!Array.isArray(config.items)) throw new Error('items must be a list');
    this._config = config;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._click(e));
    }
    this._build();
  }
  set hass(hass) { this._hass = hass; this._update(); }
  getCardSize() { return Math.ceil(Math.max(1, ...this._config.items.map((i) => (i.y || 0) + (i.h || 4))) / 2); }
  async _build() {
    const run = (this._run = (this._run || 0) + 1);
    const c = this._config;
    const helpers = await window.loadCardHelpers?.();
    if (run !== this._run) return;
    this.shadowRoot.innerHTML = `<style>${BASE}${c.css || ''}</style><ha-card class="${esc(c.style || 'fp300')}"><div class="grid ${this.editing ? 'edit' : ''}"></div></ha-card>`;
    const card = this.shadowRoot.querySelector('ha-card');
    if (c.accent) card.style.setProperty('--c', c.accent);
    if (c.radius != null) card.style.borderRadius = `${c.radius}px`;
    this._items = [];
    const grid = card.firstChild;
    const make = (item, path, parent) => {
      const el = document.createElement('div');
      el.className = 'item';
      el.dataset.p = path;
      if (item.id) el.dataset.id = item.id;
      parent.append(el);
      let child;
      if (item.children) {
        el.classList.add('box');
        el.classList.add(item.layout || 'row');
        if (item.narrow) el.classList.add(`n-${item.narrow}`);
        if (item.medium) el.classList.add(`m-${item.medium}`);
        if (item.min) el.style.setProperty('--min', `${item.min}px`);
        if (item.gap != null) el.style.gap = `${item.gap}px`;
        item.children.forEach((sub, i) => make(sub, `${path}.${i}`, el));
      } else if (item.card) {
        try { child = helpers.createCardElement(item.card); } catch (err) { el.textContent = err.message; }
        if (child) { el.append(child); if (item.css) this._style(child, item.css); }
      } else {
        child = document.createElement('div');
        child.attachShadow({ mode: 'open' }).addEventListener('change', (e) => this._slide(e));
        el.append(child);
      }
      for (const size of ['narrow', 'medium', 'wide']) if (!this.editing && item[`hide_${size}`]) el.classList.add(`hide-${size}`);
      if (this.editing && ['narrow', 'medium', 'wide'].some((z) => item[`hide_${z}`])) el.title = 'Hidden at some widths';
      if (parent === grid) {
        if (c.stack !== false && !this.editing) el.classList.add('stack');
        this._place(el, item);
        if (this.editing) el.insertAdjacentHTML('beforeend', '<div class="grip"></div>');
      }
      if (!this.editing && !item.card && item.actions) this._gestures(el, item);
      this._items.push({ el, child, item });
    };
    c.items.map((item, i) => [item, i]).sort(([a], [b]) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0)).forEach(([item, i]) => make(item, `${i}`, grid));
    grid.insertAdjacentHTML('beforeend', '<svg class="links"></svg>');
    if (window.ResizeObserver) { this._ro?.disconnect(); this._ro = new ResizeObserver(() => this._draw()); this._ro.observe(grid); }
    this._update();
  }
  _draw() {
    const svg = this.shadowRoot?.querySelector('svg.links');
    if (!svg || !this._hass) return;
    const base = svg.parentElement.getBoundingClientRect();
    const box = (id) => this._items.find((r) => r.item.id === id)?.el.getBoundingClientRect();
    // where the line from the middle of a towards b leaves a
    const edge = (a, b) => {
      const x = a.left + a.width / 2, y = a.top + a.height / 2;
      const dx = b.left + b.width / 2 - x, dy = b.top + b.height / 2 - y;
      const t = Math.min(0.5, a.width / 2 / Math.abs(dx || 1e-6), a.height / 2 / Math.abs(dy || 1e-6));
      return [x + dx * t - base.left, y + dy * t - base.top];
    };
    const links = this._config.links || [];
    while (svg.children.length > links.length) svg.lastChild.remove();
    links.forEach((link, i) => {
      // lines are reused so the animation does not restart on every state change
      const line = svg.children[i] || svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line'));
      const a = box(link.from), b = box(link.to);
      line.style.display = a?.width && b?.width ? '' : 'none';
      if (!a?.width || !b?.width) return;
      const [x1, y1] = edge(a, b), [x2, y2] = edge(b, a);
      for (const [k, val] of Object.entries({ x1, y1, x2, y2 })) line.setAttribute(k, val);
      const value = link.entity ? Number(this._hass.states[link.entity]?.state) || 0 : 1;
      line.classList.toggle('idle', !value);
      line.style.animationDirection = value < 0 ? 'reverse' : 'normal';
      line.style.animationDuration = `${link.entity ? Math.max(0.3, 2 / (1 + Math.abs(value) / 500)) : 1}s`;
    });
  }
  _place(el, { x = 0, y = 0, w = COLS, h = 4 }) {
    el.style.gridColumn = `${x + 1} / span ${w}`;
    el.style.gridRow = `${y + 1} / span ${h}`;
  }
  async _style(child, css) {
    await customElements.whenDefined(child.localName);
    await child.updateComplete;
    const style = document.createElement('style');
    style.textContent = css;
    child.shadowRoot?.append(style);
  }
  _update() {
    if (!this._hass || !this._items) return;
    for (const { el, child, item } of this._items) {
      const entity = item.entity || this._config.entity || 'sun.sun';
      const v = item.visible;
      if (el && v) {
        const state = this._hass.states[v.entity || entity]?.state;
        const show = !v.state || (state === String(v.state)) !== !!v.not;
        el.style.visibility = show || this.editing ? '' : 'hidden';
        el.classList.toggle('off', !show && !!this.editing);
      }
      if (item.anim) {
        if (ON.includes(this._hass.states[entity]?.state)) el.dataset.anim = item.anim; else delete el.dataset.anim;
      }
      if (item.levels) {
        const src = this._hass.states[entity];
        const num = parseFloat(item.attribute ? src?.attributes[item.attribute] : src?.state);
        const hit = [...item.levels].sort((x, y) => x[0] - y[0]).filter(([min]) => num >= min).pop();
        if (hit) el.style.setProperty('--c', hit[1]); else el.style.removeProperty('--c');
      }
      if (item.active && !item.levels) {
        if (ON.includes(this._hass.states[entity]?.state)) el.style.setProperty('--c', item.active);
        else el.style.removeProperty('--c');
      }
      if (!child) continue;
      if (item.card) { child.hass = this._hass; continue; }
      const html = `<style>:host{color:var(--primary-text-color)}${BASE.match(/button\{.*\n.*/)[0]}${DEVICE_CSS}ha-icon{animation:var(--spin,none)}@keyframes spin{to{transform:rotate(1turn)}}${item.css || ''}</style>${fill((item.html || '').replaceAll('[[entity]]', () => esc(entity)), this._hass)}`;
      if (child._html !== html) child.shadowRoot.innerHTML = child._html = html;
    }
    this._draw();
  }
  _gestures(el, item) {
    const a = item.actions, control = (e) => e.composedPath().some((n) => n.matches?.('button,input,summary,a'));
    let timer, last, held;
    el.style.cursor = 'pointer';
    el.addEventListener('pointerdown', (e) => {
      held = false;
      if (a.hold && !control(e)) timer = setTimeout(() => { held = true; this._act(a.hold, item); }, 500);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(type, () => clearTimeout(timer));
    el.addEventListener('click', (e) => {
      if (control(e)) return;
      e.stopPropagation();
      if (held) return;
      if (!a.double) return this._act(a.tap, item);
      if (last) { clearTimeout(last); last = null; this._act(a.double, item); }
      else last = setTimeout(() => { last = null; this._act(a.tap, item); }, 250);
    }, true);
  }
  _act(action, item) {
    const entity_id = item.entity || this._config.entity, path = item.actions.path || '';
    if (action === 'toggle' && entity_id) this._hass.callService('homeassistant', 'toggle', { entity_id });
    if (action === 'more-info' && entity_id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: entity_id } }));
    if (action === 'navigate' && path.startsWith('/')) { history.pushState(null, '', path); window.dispatchEvent(new CustomEvent('location-changed')); }
    if (action === 'url' && /^https?:/.test(path)) window.open(path, '_blank', 'noopener');
  }
  _slide(e) {
    const el = e.target;
    if (this.editing || !el.dataset.key) return;
    const [domain, service] = el.dataset.service.split('.');
    this._hass.callService(domain, service, { entity_id: el.dataset.entity, [el.dataset.key]: Number(el.value) });
  }
  _click(e) {
    if (this.editing) return;
    const el = e.composedPath().find((n) => n.dataset?.service || n.dataset?.info);
    if (!el || el.dataset.key) return;
    if (el.dataset.confirm && !el.dataset.armed) { el.dataset.armed = 1; el.textContent = 'Confirm'; return; }
    if (el.dataset.info) {
      this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: el.dataset.info } }));
    } else {
      const [domain, service] = el.dataset.service.split('.');
      this._hass.callService(domain, service, JSON.parse(el.dataset.data || '{}'));
    }
  }
}

const COVER = ['Closed:0', '25%:25', '50%:50', '75%:75', 'Open:100'].map((p) => { const [l, v] = p.split(':'); return `<button data-service="cover.set_cover_position" data-data='{"entity_id":"[[entity]]","position":${v}}'>${l}</button>`; }).join('');
const DEVICE_CSS = `.h{display:flex;gap:12px;align-items:center;cursor:pointer;margin-bottom:8px}
.h i{display:flex;padding:10px;border-radius:14px;background:rgba(var(--c,139,155,196),.18);color:rgb(var(--c,139,155,196))}
.h small{display:block;color:var(--secondary-text-color)} .r{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
input[type=range]{width:100%;accent-color:rgb(var(--c,139,155,196))}`;
const btn = (label, service, extra = '') => `<button data-service="${service}" data-data='{"entity_id":"[[entity]]"}' ${extra}>${label}</button>`;
const slider = (service, key, min, max, step, attr = key) => `<input type="range" aria-label="${key}" min="${min}" max="${max}" step="${step}" value="{{ [[entity]].${attr} }}" data-service="${service}" data-key="${key}" data-entity="[[entity]]">`;
const device = (domain, icon, h, body, info = '{{ [[entity]] }}') => ({ w: 12, h, domain, entity: '', html:
  `<div class="h" data-info="[[entity]]"><i><ha-icon icon="${icon}"></ha-icon></i><span><b>{{ [[entity]].friendly_name }}</b><small>${info}</small></span></div>\n${body}` });
const row = (...b) => `<div class="r">${b.join('')}</div>`;
const DEVICES = {
  'Light': device('light', 'mdi:lightbulb', 6, slider('light.turn_on', 'brightness', 1, 255, 1) + row(btn('On', 'light.turn_on'), btn('Off', 'light.turn_off'))),
  'Robot vacuum': device('vacuum', 'mdi:robot-vacuum', 5, row(btn('Start', 'vacuum.start'), btn('Pause', 'vacuum.pause'), btn('Stop', 'vacuum.stop'), btn('Dock', 'vacuum.return_to_base'), btn('Locate', 'vacuum.locate'))),
  'TV / media player': device('media_player', 'mdi:television', 8, row(btn('Power', 'media_player.toggle'), btn('⏮', 'media_player.media_previous_track'), btn('⏯', 'media_player.media_play_pause'), btn('⏭', 'media_player.media_next_track')) + slider('media_player.volume_set', 'volume_level', 0, 1, 0.01), '{{ [[entity]] }} · {{ [[entity]].source }}'),
  'Thermostat': device('climate', 'mdi:thermostat', 7, slider('climate.set_temperature', 'temperature', 7, 30, 0.5) + row(btn('Off', 'climate.turn_off'), btn('On', 'climate.turn_on')), 'Now {{ [[entity]].current_temperature }}°, set to {{ [[entity]].temperature }}°'),
  'Switch / plug': device('switch', 'mdi:power-socket-eu', 4, row(btn('Toggle', 'switch.toggle'))),
  'Fan / purifier': device('fan', 'mdi:fan', 6, slider('fan.set_percentage', 'percentage', 0, 100, 1) + row(btn('Toggle', 'fan.toggle'))),
  'Lock': device('lock', 'mdi:lock', 4, row(btn('Lock', 'lock.lock'), btn('Unlock', 'lock.unlock', 'data-confirm="1"'))),
  'Camera': { w: 12, h: 12, domain: 'camera', card: { type: 'picture-entity', entity: '' } },
};
const LOOKS = {
  'FP300': { style: 'fp300', accent: '139,155,196', radius: 24 },
  'Glass': { style: 'glass', accent: '120,200,220', radius: 20 },
  'Solid warm': { style: 'solid', accent: '255,160,70', radius: 16 },
  'Outline': { style: 'outline', accent: '110,190,130', radius: 12 },
  'Plain': { style: 'plain', accent: '139,155,196', radius: 12 },
};
const PRESETS = {
  'Auto grid (responsive)': { w: 12, h: 6, layout: 'auto', min: 140, children: [] },
  'Image': { w: 12, h: 10, html: '<img src="/static/icons/favicon-192x192.png" alt="" style="width:100%;border-radius:12px">' },
  'Row': { w: 12, h: 6, layout: 'row', children: [] },
  'Column': { w: 6, h: 10, layout: 'column', children: [] },
  'Energy node': { w: 4, h: 5, entity: '', domain: 'sensor', html: '<div style="text-align:center" data-info="[[entity]]"><ha-icon icon="mdi:flash" style="color:rgb(var(--c,139,155,196))"></ha-icon><br><b>{{ [[entity]] }} {{ [[entity]].unit_of_measurement }}</b><br><small>{{ [[entity]].friendly_name }}</small></div>' },
  'Button': { w: 4, h: 4, entity: '', actions: { tap: 'toggle', hold: 'more-info' }, active: '255,190,60', html: '<div style="text-align:center;padding:12px;border-radius:16px;background:rgba(var(--c,139,155,196),.2)"><ha-icon icon="mdi:power"></ha-icon><br>{{ [[entity]].friendly_name }}</div>' },
  'Gauge (0–100)': { w: 4, h: 6, entity: '', html: '<div style="width:96px;height:96px;margin:auto;border-radius:50%;display:grid;place-items:center;background:conic-gradient(rgb(var(--c,139,155,196)) calc({{ [[entity]] }} * 1%),rgba(127,127,127,.2) 0)"><b style="width:76px;height:76px;border-radius:50%;display:grid;place-items:center;background:var(--card-background-color)">{{ [[entity]] }}</b></div>' },
  'History graph': { w: 12, h: 8, domain: 'sensor', card: { type: 'sensor', entity: '', graph: 'line' } },
  'Curtain row': { w: 12, h: 5, entity: '', html: `<div data-info="[[entity]]"><b>{{ [[entity]].friendly_name }}</b><br><small>{{ [[entity]].current_position }}% open</small></div>
<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">${COVER}<button data-service="cover.stop_cover" data-data='{"entity_id":"[[entity]]"}'>Stop</button></div>` },
  'Heading': { w: 12, h: 3, html: '<h2 style="margin:4px">My card</h2>' },
  'Sensor value': { w: 4, h: 4, html: '<div data-info="sun.sun"><small>Sun</small><h2 style="margin:0">{{ sun.sun }}</h2></div>' },
  'Collapsible section': { w: 12, h: 6, html: '<details><summary>More</summary>\n  <p>Content here</p>\n</details>' },
  'Tile card': { w: 6, h: 3, card: { type: 'tile', entity: 'sun.sun' } },
  'Entities card': { w: 12, h: 7, card: { type: 'entities', entities: ['sun.sun'] } },
};

async function loadLovelace() {
  if (window.loadCardHelpers) return;
  try {
    await customElements.whenDefined('partial-panel-resolver');
    const resolver = document.createElement('partial-panel-resolver');
    resolver.hass = { panels: [{ url_path: 'tmp', component_name: 'lovelace' }] };
    resolver._updateRoutes();
    await resolver.routerOptions.routes.tmp.load();
  } catch (err) { console.warn('Card Studio: could not preload dashboard cards', err); }
}

class StudioPanel extends HTMLElement {
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._init(); else if (this._preview) this._preview.hass = hass;
  }
  async _init() {
    this._design = { type: TYPE, accent: '139,155,196', radius: 24, style: 'fp300', items: [] };
    this._sel = [];
    this._past = []; this._at = -1; this._looks = {}; this._look = ''; this._flow = '';
    try { const d = JSON.parse(localStorage.getItem('card_studio_draft')); if (Array.isArray(d?.items)) this._design = d; } catch { /* no draft */ }
    addEventListener('keydown', (e) => this.isConnected && this._key(e));
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>
      :host{display:block;height:100%;overflow:auto;background:var(--primary-background-color);color:var(--primary-text-color)}
      header,.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center} header{padding:12px 16px;border-bottom:1px solid var(--divider-color)}
      main{display:grid;grid-template-columns:260px minmax(300px,520px) minmax(280px,1fr);gap:16px;padding:16px;align-items:start}
      @media(max-width:1000px){main{grid-template-columns:minmax(0,1fr)}}
      button,select,input,textarea{font:inherit;color:inherit;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;padding:6px 8px}
      label{display:block;font-size:13px;margin:8px 0} label input:not([type=color]),textarea{display:block;width:100%;box-sizing:border-box}
      textarea{font-family:var(--code-font-family,monospace);font-size:12px;white-space:pre;tab-size:2}
      #code{height:70vh} #stage{overflow:auto} #msg{font-size:13px;color:var(--secondary-text-color)}
    </style>
    <header><ha-menu-button></ha-menu-button><b>Card Studio</b>
      <select id="add"><option value="">Add element…</option><optgroup label="Devices">${Object.keys(DEVICES).map((n) => `<option>${n}</option>`).join('')}</optgroup><optgroup label="Building blocks">${Object.keys(PRESETS).map((n) => `<option>${n}</option>`).join('')}</optgroup></select>
      <select id="import"><option value="">Import from dashboard…</option></select>
      <select id="load"><option value="">Open saved…</option></select>
      <input id="name" placeholder="Design name"><select id="width" aria-label="Preview width"><option value="">Preview: fit</option><option value="360">Narrow (phone)</option><option value="600">Medium</option><option value="900">Wide</option></select><button id="save">Save</button><button id="copy">Copy card YAML</button><button id="undo">Undo</button><button id="redo">Redo</button><button id="new">New</button><select id="target" aria-label="Dashboard view"></select><button id="push">Add to dashboard</button><span id="msg" role="status"></span></header>
    <main><section id="inspect"></section><section id="stage"></section><section><textarea id="code" spellcheck="false" aria-label="Card YAML"></textarea></section></main>`;
    const $ = (this.$ = (id) => this.shadowRoot.getElementById(id));
    const menu = this.shadowRoot.querySelector('ha-menu-button');
    menu.hass = this._hass; menu.narrow = this.narrow;

    // loading card helpers registers the built-in cards
    await loadLovelace();
    const helpers = await window.loadCardHelpers?.();
    if (!helpers) this._say('Open a dashboard once, then come back, so Home Assistant loads its cards.');
    this._preview = document.createElement('card-studio-card');
    this._preview.editing = true;
    $('stage').append(this._preview);
    this._apply();

    $('add').onchange = (e) => {
      const preset = DEVICES[e.target.value] || PRESETS[e.target.value];
      if (preset) {
        const item = structuredClone(preset);
        if (item.domain) {
          const id = Object.keys(this._hass.states).find((k) => k.startsWith(`${item.domain}.`)) || `${item.domain}.change_me`;
          if (item.card) item.card.entity = id;
          else if (!this._design.entity?.startsWith(`${item.domain}.`)) item.entity = id;
        }
        this._add(item);
      }
      e.target.value = '';
    };
    $('import').onchange = (e) => {
      const card = this._found[e.target.value];
      if (card) this._add({ w: 12, h: 8, card: structuredClone(card) });
      e.target.value = '';
    };
    $('load').onchange = (e) => {
      const d = this._saved[e.target.value];
      if (d) { this._design = structuredClone(d); $('name').value = e.target.value; this._sel = []; this._apply(); }
    };
    $('save').onclick = () => this._save();
    $('copy').onclick = async () => {
      try { await navigator.clipboard.writeText($('code').value); this._say('Copied. Paste it into a Manual card.'); }
      catch { $('code').select(); this._say('Press Ctrl+C to copy the selected YAML.'); }
    };
    $('width').onchange = (e) => { this._preview.style.width = e.target.value ? `${e.target.value}px` : ''; };
    $('undo').onclick = () => this._step(-1);
    $('redo').onclick = () => this._step(1);
    $('new').onclick = () => { this._design = { ...this._design, items: [] }; this._sel = []; this._apply(); };
    $('push').onclick = () => this._push();
    $('target').onchange = () => { this._armed = false; $('push').textContent = 'Add to dashboard'; };
    $('code').oninput = () => {
      clearTimeout(this._timer);
      this._timer = setTimeout(() => {
        try {
          const d = yaml.load($('code').value);
          if (!Array.isArray(d?.items)) throw new Error('items must be a list');
          this._design = d; this._sel = []; this._apply(false); this._say('');
        } catch (err) { this._say(err.message.split('\n')[0]); }
      }, 500);
    };
    this._preview.addEventListener('pointerdown', (e) => this._drag(e));
    this._loadSaved();
    this._loadCards();
  }
  _ids(domain) { return `<datalist id="ids">${Object.keys(this._hass.states).filter((id) => !domain || id.startsWith(`${domain}.`)).map((id) => `<option value="${esc(id)}">`).join('')}</datalist>`; }
  _say(text) { this.$('msg').textContent = text; }
  _node(path) { return path.reduce((node, i) => node?.children[i], { children: this._design.items }); }
  _siblings() { return this._node(this._sel.slice(0, -1)).children; }
  _add(item) {
    const chosen = this._sel.length ? this._node(this._sel) : null;
    const path = chosen?.children ? this._sel : this._sel.slice(0, -1);
    if (path.length) {
      const list = this._node(path).children;
      list.push(item);
      this._sel = [...path, list.length - 1];
      return this._apply();
    }
    const y = Math.max(0, ...this._design.items.map((i) => i.y + i.h));
    this._design.items.push({ x: 0, ...item, y: item.y ?? y });
    this._sel = [this._design.items.length - 1];
    this._apply();
  }
  _record() {
    const now = JSON.stringify(this._design);
    if (now === this._past[this._at]) return;
    this._past.splice(this._at + 1, Infinity, now);
    if (this._past.length > 50) this._past.shift();
    this._at = this._past.length - 1;
    try { localStorage.setItem('card_studio_draft', now); } catch { /* storage off */ }
  }
  _step(d) {
    if (!this._past[this._at + d]) return;
    this._design = JSON.parse(this._past[(this._at += d)]);
    this._sel = [];
    this._apply(true, false);
  }
  _key(e) {
    if (e.composedPath()[0].matches?.('input,textarea,select')) return;
    const item = this._sel.length === 1 ? this._node(this._sel) : null, k = e.key;
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') this._step(e.shiftKey ? 1 : -1);
    else if (item && move) {
      item.x = Math.min(COLS - item.w, Math.max(0, item.x + move[0]));
      item.y = Math.max(0, item.y + move[1]);
      this._apply();
    } else return;
    e.preventDefault();
  }
  async _apply(code = true, record = true) {
    if (record) this._record();
    if (code) this.$('code').value = yaml.dump(this._design, { lineWidth: -1, noRefs: true });
    this._preview.setConfig(this._design);
    this._preview.hass = this._hass;
    this._inspect();
    setTimeout(() => this._mark(), 100);
  }
  _mark() { this._preview._items?.forEach(({ el }) => el.classList.toggle('sel', el.dataset.p === this._sel.join('.'))); }
  _drag(e) {
    const path = e.composedPath();
    const el = path.find((n) => n.classList?.contains('item'));
    if (!el) { this._sel = []; this._mark(); this._inspect(); return; }
    e.preventDefault();
    this._sel = el.dataset.p.split('.').map(Number);
    this._mark(); this._inspect();
    // dragging anything inside a row or column moves the whole container
    const top = this._preview._items.find((r) => r.el.dataset.p === String(this._sel[0])).el;
    const item = this._design.items[this._sel[0]];
    const resize = path[0].classList.contains('grip');
    const start = { ...item }, colW = top.parentElement.clientWidth / COLS;
    const move = (ev) => {
      const dx = Math.round((ev.clientX - e.clientX) / colW), dy = Math.round((ev.clientY - e.clientY) / (ROW + 4));
      if (resize) {
        item.w = Math.min(COLS - item.x, Math.max(1, start.w + dx));
        item.h = Math.max(1, start.h + dy);
      } else {
        item.x = Math.min(COLS - item.w, Math.max(0, start.x + dx));
        item.y = Math.max(0, start.y + dy);
      }
      this._preview._place(top, item);
      this._preview._draw();
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      this.$('code').value = yaml.dump(this._design, { lineWidth: -1, noRefs: true });
      this._record();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  _inspect() {
    const box = this.$('inspect'), d = this._design, item = this._sel.length ? this._node(this._sel) : null;
    const hex = toHex(d.accent || '139,155,196');
    const pick = (label, p, value) => `<label>${label} <select data-p="${p}">${['', 'more-info', 'toggle', 'navigate', 'url'].map((o) => `<option value="${o}" ${o === (value || '') ? 'selected' : ''}>${o || 'default'}</option>`).join('')}</select></label>`;
    let html = `<label>Main entity (used by elements without their own) <input data-k="entity" data-main list="all" value="${esc(d.entity)}"></label>
      ${this._ids().replace('id="ids"', 'id="all"')}<label>Accent colour <input type="color" data-k="accent" value="${hex}"></label>
      <label>Corner radius <input type="number" data-k="radius" value="${d.radius ?? 24}"></label>
      <label>Style <select data-look><option value="">Apply a style…</option>${Object.keys({ ...LOOKS, ...this._looks }).map((n) => `<option>${esc(n)}</option>`).join('')}</select></label>
      <label>Background <select data-k="style">${['fp300', 'glass', 'solid', 'outline', 'plain'].map((v) => `<option ${v === (d.style || 'fp300') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>CSS for the whole card <textarea data-k="cardcss" rows="3">${esc(d.css)}</textarea></label>
      <label>Style name <input data-lookname value="${esc(this._look)}"></label>
      <div class="bar"><button data-a="savelook">Save style</button><button data-a="dellook">Delete style</button></div>`;
    if (item) {
      html += '<hr>';
      if (item.children) {
        html += `<label>Direction <select data-k="layout">${['row', 'column', 'auto'].map((o) => `<option ${o === item.layout ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label>Auto: minimum item width <input type="number" data-p="min" value="${item.min ?? 140}"></label>
          ${['narrow', 'medium'].map((z) => `<label>On ${z} cards <select data-p="${z}">${['', 'row', 'column'].map((o) => `<option value="${o}" ${o === (item[z] || '') ? 'selected' : ''}>${o || 'same'}</option>`).join('')}</select></label>`).join('')}
          <label>Gap <input type="number" data-p="gap" value="${item.gap ?? 6}"></label><p>“Add element” now adds inside this ${esc(item.layout)}.</p>`;
      } else if (item.card) {
        html += `<label>Entity <input data-c="entity" list="ids" value="${esc(item.card.entity)}"></label>
          ${this._ids(item.domain)}
          <label>Name <input data-c="name" value="${esc(item.card.name)}"></label>
          <label>Icon <input data-c="icon" placeholder="mdi:curtains" value="${esc(item.card.icon)}"></label>`;
      } else {
        html += `<label>Entity for [[entity]] <input data-k="entity" list="ids" value="${esc(item.entity)}"></label>${this._ids(item.domain)}<label>HTML <textarea data-k="html" rows="8">${esc(item.html)}</textarea></label>`;
      }
      const v = item.visible || {}, a = item.actions || {};
      if (!item.card) html += `${pick('Tap', 'actions.tap', a.tap)}${pick('Hold', 'actions.hold', a.hold)}${pick('Double tap', 'actions.double', a.double)}
        <label>Page path or web address <input data-p="actions.path" value="${esc(a.path)}"></label>
        <label>Colour when on <input type="color" data-p="active" value="${toHex(item.active || '255,190,60')}"></label>`;
      html += `<label>Show only when entity <input data-p="visible.entity" list="all" value="${esc(v.entity)}"></label>
        <label>is in state <input data-p="visible.state" placeholder="on" value="${esc(v.state)}"></label>
        <label><input type="checkbox" data-p="visible.not" ${v.not ? 'checked' : ''} style="display:inline;width:auto"> Invert</label>`;
      html += `<p>Hide on ${['narrow', 'medium', 'wide'].map((z) => `<label style="display:inline;margin-right:8px"><input type="checkbox" data-p="hide_${z}" ${item[`hide_${z}`] ? 'checked' : ''} style="display:inline;width:auto"> ${z}</label>`).join('')}</p>
        <label>Animate when on <select data-p="anim">${['', 'pulse', 'blink', 'spin'].map((o) => `<option value="${o}" ${o === (item.anim || '') ? 'selected' : ''}>${o || 'none'}</option>`).join('')}</select></label>
        ${item.html?.startsWith('<img') ? '<label>Upload picture <input type="file" accept="image/*" data-upload></label>' : ''}`;
      const name = (i) => `${i + 1}. ${d.items[i].layout || d.items[i].card?.type || d.items[i].entity || 'element'}`;
      html += `<label>Colour by value, one per line: from value, colour<textarea data-levels rows="3" placeholder="0 #ff4040&#10;20 #ffaa00&#10;60 #40c060">${esc((item.levels || []).map(([n, c]) => `${n} ${toHex(c)}`).join('\n'))}</textarea></label>
        <label>Attribute to compare (empty = state) <input data-p="attribute" value="${esc(item.attribute)}"></label>`;
      if (this._sel.length === 1) html += `<label>Flow line to <select data-link><option value="">choose element…</option>${d.items.map((_, i) => i === this._sel[0] ? '' : `<option value="${i}">${esc(name(i))}</option>`).join('')}</select></label>
        <label>Power sensor for the next line (negative reverses) <input data-flow list="all" value="${esc(this._flow)}"></label>
        <button data-a="unlink">Remove this element’s lines</button>`;
      html += `<div class="bar" style="margin:8px 0"><button data-a="row">Wrap in row</button><button data-a="column">Wrap in column</button><button data-a="back">Move earlier</button>${this._sel.length > 1 ? '<button data-a="out">Take out</button>' : ''}</div>`;
      html += `<label>CSS for this element <textarea data-k="css" rows="5" placeholder="ha-card { background: none; border: 0 }">${esc(item.css)}</textarea></label>
        <div class="bar"><button data-a="dup">Duplicate</button><button data-a="del">Delete</button></div>`;
    } else html += `<label><input type="checkbox" data-stack ${d.stack === false ? '' : 'checked'} style="display:inline;width:auto"> Stack elements on narrow cards</label><p>Select an element to edit it.</p>`;
    const layers = (items, path) => items.map((n, i) => { const at = [...path, i]; return `<button data-layer="${at.join('.')}" style="display:block;width:100%;text-align:left;margin:2px 0;padding-left:${8 + path.length * 14}px${at.join('.') === this._sel.join('.') ? ';border-color:var(--primary-color)' : ''}">${esc(n.layout || n.card?.type || n.entity || (n.html || '').replace(/<[^>]*>|{{.*?}}/g, ' ').trim().slice(0, 20) || 'element')}</button>` + layers(n.children || [], at); }).join('');
    html += `<hr><b>Layers</b>${layers(d.items, [])}`;
    box.innerHTML = html;
    box.onchange = async (e) => {
      if ('stack' in e.target.dataset) { d.stack = e.target.checked; return this._apply(); }
      if ('upload' in e.target.dataset) {
        const body = new FormData();
        body.append('file', e.target.files[0]);
        const res = await this._hass.fetchWithAuth('/api/image/upload', { method: 'POST', body });
        if (!res.ok) return this._say(`Upload failed (${res.status}).`);
        item.html = `<img src="/api/image/serve/${(await res.json()).id}/original" alt="" style="width:100%;border-radius:12px">`;
        return this._apply();
      }
      const { k, c } = e.target.dataset, v = e.target.value;
      if ('lookname' in e.target.dataset) { this._look = v; return; }
      if ('look' in e.target.dataset) {
        const look = this._looks[v] || LOOKS[v];
        if (!look) return;
        this._look = v; delete d.css; Object.assign(d, look); this._apply(); return;
      }
      const { p } = e.target.dataset;
      if ('flow' in e.target.dataset) { this._flow = v; return; }
      if ('link' in e.target.dataset) {
        const id = () => `e${Math.random().toString(36).slice(2, 8)}`;
        const other = d.items[v];
        (d.links ||= []).push({ from: (item.id ||= id()), to: (other.id ||= id()), ...(this._flow && { entity: this._flow }) });
      }
      else if ('levels' in e.target.dataset) {
        const levels = [...v.matchAll(/(-?[\d.]+)\s*[ :]\s*(#[0-9a-f]{6})/gi)].map((m) => [Number(m[1]), rgb(m[2])]);
        if (levels.length) item.levels = levels; else delete item.levels;
      }
      else if (p) {
        const [key, sub] = p.split('.');
        const value = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'color' ? rgb(v) : v;
        const target = sub ? (item[key] ||= {}) : item, name = sub || key;
        if (value) target[name] = value; else delete target[name];
        if (sub && !Object.keys(target).length) delete item[key];
      }
      else if ('main' in e.target.dataset) { if (v) d.entity = v; else delete d.entity; }
      else if (c) { if (v) item.card[c] = v; else delete item.card[c]; }
      else if (k === 'accent') d.accent = v.match(/\w\w/g).map((h) => parseInt(h, 16)).join(',');
      else if (k === 'radius') d.radius = Number(v);
      else if (k === 'style') d.style = v;
      else if (k === 'cardcss') d.css = v;
      else item[k] = v;
      this._apply();
    };
    box.onclick = (e) => {
      const layer = e.target.dataset.layer;
      if (layer !== undefined) { this._sel = layer.split('.').map(Number); this._mark(); return this._inspect(); }
      const a = e.target.dataset.a;
      if (a === 'savelook' || a === 'dellook') this._editLook(a === 'dellook');
      if (!item || !a) return;
      const list = this._siblings(), i = this._sel.at(-1);
      if (a === 'dup') { const copy = structuredClone(item); delete copy.id; if (this._sel.length === 1) copy.y = Math.max(...d.items.map((n) => n.y + n.h)); list.splice(i + 1, 0, copy); }
      else if (a === 'del') { list.splice(i, 1); this._sel = []; }
      else if (a === 'unlink') d.links = (d.links || []).filter((l) => l.from !== item.id && l.to !== item.id);
      else if (a === 'row' || a === 'column') {
        const { x, y, w, h, ...inner } = item;
        list[i] = { ...(this._sel.length === 1 && { x, y, w, h }), layout: a, children: [inner] };
      }
      else if (a === 'back' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; this._sel = [...this._sel.slice(0, -1), i - 1]; }
      else if (a === 'out') {
        list.splice(i, 1);
        d.items.push({ w: 12, h: 4, ...item, x: 0, y: Math.max(0, ...d.items.map((n) => n.y + n.h)) });
        this._sel = [d.items.length - 1];
      }
      else return;
      this._apply();
    };
  }
  async _editLook(remove) {
    const name = (this._look || '').trim(), d = this._design;
    if (!name) return this._say('Enter a style name first.');
    if (remove && !this._looks[name]) return this._say('Only your saved styles can be deleted.');
    const looks = { ...this._looks };
    if (remove) delete looks[name];
    else looks[name] = { style: d.style || 'fp300', accent: d.accent, radius: d.radius, ...(d.css && { css: d.css }) };
    await this._hass.callWS({ type: 'frontend/set_user_data', key: 'card_studio_styles', value: looks });
    this._looks = looks;
    this._inspect();
    this._say(remove ? 'Style deleted.' : 'Style saved.');
  }
  async _loadSaved() {
    const looks = await this._hass.callWS({ type: 'frontend/get_user_data', key: 'card_studio_styles' });
    this._looks = looks.value || {};
    this._inspect();
    const res = await this._hass.callWS({ type: 'frontend/get_user_data', key: 'card_studio' });
    this._saved = res.value || {};
    this.$('load').innerHTML = '<option value="">Open saved…</option>' + Object.keys(this._saved).map((n) => `<option>${esc(n)}</option>`).join('');
  }
  async _save() {
    const name = this.$('name').value.trim();
    if (!name) return this._say('Enter a design name first.');
    await this._hass.callWS({ type: 'frontend/set_user_data', key: 'card_studio', value: { ...this._saved, [name]: this._design } });
    await this._loadSaved();
    this._say('Saved.');
  }
  async _push() {
    const target = this._targets[this.$('target').value], button = this.$('push');
    if (!target) return this._say('No editable dashboard found. Take control of one first.');
    if (!this._armed) { this._armed = true; button.textContent = 'Confirm add'; return; }
    this._armed = false; button.textContent = 'Add to dashboard';
    try {
      const { url_path, index } = target;
      const config = await this._hass.callWS({ type: 'lovelace/config', url_path, force: true });
      const view = config.views[index], card = structuredClone(this._design);
      if (view.type === 'sections') (view.sections ||= []).push({ type: 'grid', cards: [card] });
      else (view.cards ||= []).push(card);
      await this._hass.callWS({ type: 'lovelace/config/save', url_path, config });
      this._say('Added. Open the dashboard to see it.');
    } catch (err) { this._say(`Could not add: ${err.message}`); }
  }
  async _loadCards() {
    this._targets = [];
    this._found = [];
    const options = [];
    const walk = (node, where) => {
      for (const card of node.cards || []) {
        if (card.type !== TYPE) {
          options.push(`<option value="${this._found.length}">${esc(`${where}: ${card.type} ${card.title || card.name || card.entity || ''}`)}</option>`);
          this._found.push(card);
        }
        walk(card, where);
      }
      for (const section of node.sections || []) walk(section, where);
    };
    const dashboards = await this._hass.callWS({ type: 'lovelace/dashboards/list' });
    for (const url_path of [null, ...dashboards.map((d) => d.url_path)]) {
      try {
        const config = await this._hass.callWS({ type: 'lovelace/config', url_path });
        (config.views || []).forEach((view, i) => {
          const where = `${url_path || 'Overview'} / ${view.title || `View ${i + 1}`}`;
          walk(view, where);
          if (view.strategy) return;
          this.$('target').add(new Option(where, this._targets.length));
          this._targets.push({ url_path, index: i });
        });
      } catch { /* auto-generated dashboards have no stored config */ }
    }
    this.$('import').insertAdjacentHTML('beforeend', options.join(''));
  }
}

if (!customElements.get('card-studio-card')) {
  customElements.define('card-studio-card', StudioCard);
  customElements.define('card-studio-panel', StudioPanel);
  (window.customCards ||= []).push({ type: 'card-studio-card', name: 'Card Studio card', description: 'Cards designed in Card Studio' });
}
