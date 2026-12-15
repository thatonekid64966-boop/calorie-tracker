import { NUTRIENTS, BY_KEY, GROUPS, ACTIVITY, GOALS, calculateTargets, addNutrients, scaleNutrients, fmt } from './nutrients.js';
import * as store from './store.js';
import { searchUSDA, searchOFF, lookupBarcode } from './api.js';

const APP_VERSION = 17; // shown on the Targets page; bump with each update
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MEALS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
];
const mealLabel = id => MEALS.find(m => m.id === id)?.label || 'Snacks';

function defaultMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}

const ui = {
  tab: 'today',
  day: store.dayKey(),
  showAllNutrients: false,
  weekEnd: store.dayKey(),
  add: { meal: 'breakfast', mode: 'search', source: 'usda', query: '', results: null, loading: false, error: '' },
};

// ---------- setup ----------
function ensureTargets() {
  const s = store.getState();
  if (!s.targets) {
    s.targets = calculateTargets(s.profile).targets;
    store.save();
  }
}

function S() { return store.getState(); }

function entryTotals(entries) {
  return entries.reduce((acc, e) => addNutrients(acc, e.nutrients, e.servings || 1), {});
}

function dayTotals(day) {
  return entryTotals(S().log[day] || []);
}

// ---------- navigation ----------
function setTab(tab) {
  ui.tab = tab;
  $$('.tabbar [data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  render();
  window.scrollTo(0, 0);
}

function render() {
  const v = $('#view');
  if (ui.tab === 'today') v.innerHTML = renderToday();
  else if (ui.tab === 'history') v.innerHTML = renderHistory();
  else if (ui.tab === 'favorites') v.innerHTML = renderFavorites();
  else if (ui.tab === 'settings') v.innerHTML = renderSettings();
  bindView();
}

// ---------- date helpers ----------
function prettyDay(key) {
  const today = store.dayKey();
  if (key === today) return 'Today';
  if (key === store.shiftDay(today, -1)) return 'Yesterday';
  if (key === store.shiftDay(today, 1)) return 'Tomorrow';
  return store.parseDay(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

// ---------- shared bits ----------
function progressBar(value, target, { limit = false, cls = '' } = {}) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  const over = target && value > target;
  return `<div class="bar ${cls} ${over && limit ? 'over' : ''}"><span style="width:${pct}%"></span></div>`;
}

function nutrientRows(totals, targets, keys) {
  return keys.map(k => {
    const n = BY_KEY[k];
    const v = totals[k];
    const t = targets?.[k];
    const pct = t ? Math.round(((v || 0) / t) * 100) : null;
    const over = n.limit && t && v > t;
    return `<div class="nrow">
      <div class="nrow-top"><span>${esc(n.label)}</span><span class="muted">${fmt(v, n.unit)}${t ? ' / ' + fmt(t, n.unit) : ''} ${n.unit}${pct != null ? ` · <b class="${over ? 'warn' : ''}">${pct}%${over ? ' ⚠ over' : ''}</b>` : ''}</span></div>
      ${t ? progressBar(v || 0, t, { limit: n.limit }) : ''}
    </div>`;
  }).join('');
}

function ring(eaten, target) {
  const r = 54, c = 2 * Math.PI * r;
  const pct = target ? Math.min(1, eaten / target) : 0;
  const over = target && eaten > target;
  const left = Math.round(target - eaten);
  return `<div class="ring-wrap">
    <svg viewBox="0 0 128 128" class="ring ${over ? 'over' : ''}" role="img" aria-label="${Math.round(eaten)} of ${target} calories eaten">
      <circle cx="64" cy="64" r="${r}" class="ring-bg"/>
      <circle cx="64" cy="64" r="${r}" class="ring-fg" stroke-dasharray="${c * pct} ${c}" transform="rotate(-90 64 64)"/>
    </svg>
    <div class="ring-label">
      <div class="big">${Math.abs(left).toLocaleString()}</div>
      <div class="muted small">${over ? '⚠ over' : 'left'}</div>
    </div>
  </div>`;
}

// ---------- TODAY ----------
function renderToday() {
  const s = S();
  const t = s.targets;
  const entries = s.log[ui.day] || [];
  const totals = entryTotals(entries);
  const macro = (k, cls) => `<div class="macro">
      <div class="macro-top"><span><i class="dot ${cls}"></i>${BY_KEY[k].label}</span><span class="muted">${fmt(totals[k] || 0, 'g')} / ${t[k]} g</span></div>
      ${progressBar(totals[k] || 0, t[k], { cls })}
    </div>`;

  const allKeys = GROUPS.map(g => ({ g, keys: NUTRIENTS.filter(n => n.group === g.id).map(n => n.key) }));

  return `
  <header class="day-nav">
    <button class="icon-btn" data-act="prev-day" aria-label="Previous day">‹</button>
    <h1>${prettyDay(ui.day)}</h1>
    <button class="icon-btn" data-act="next-day" aria-label="Next day">›</button>
  </header>

  <section class="card summary">
    ${ring(totals.kcal || 0, t.kcal)}
    <div class="summary-side">
      <div class="kv"><span class="muted">Target</span><b>${t.kcal.toLocaleString()}</b></div>
      <div class="kv"><span class="muted">Eaten</span><b>${Math.round(totals.kcal || 0).toLocaleString()}</b></div>
      ${macro('protein', 's1')}
      ${macro('carbs', 's2')}
      ${macro('fat', 's3')}
    </div>
  </section>

  <section class="card">
    <button class="row-btn" data-act="toggle-nutrients">
      <span>All nutrients &amp; vitamins</span><span class="muted">${ui.showAllNutrients ? '▲' : '▼'}</span>
    </button>
    ${ui.showAllNutrients ? `
      ${allKeys.map(({ g, keys }) => `<h3 class="group-h">${g.label}</h3>${nutrientRows(totals, t, keys)}`).join('')}
      <p class="muted small">Vitamins and minerals only add up from foods that list them. Database foods usually do; quick-add foods only count what you typed.</p>
    ` : ''}
  </section>

  ${MEALS.map(m => {
    const list = entries.filter(e => e.meal === m.id);
    const mt = entryTotals(list);
    return `<section class="card meal">
      <div class="meal-head">
        <h2>${m.label}</h2>
        <span class="muted">${list.length ? Math.round(mt.kcal || 0).toLocaleString() + ' kcal' : ''}</span>
      </div>
      ${list.map(e => {
        const et = scaleNutrients(e.nutrients, e.servings || 1);
        return `<button class="entry" data-act="edit-entry" data-id="${e.id}">
          <span class="entry-main"><span class="entry-name">${esc(e.name)}</span>
          <span class="muted small">${esc([e.brand, (e.servings && e.servings !== 1 ? e.servings + ' × ' : '') + (e.amountLabel || '')].filter(Boolean).join(' · '))}</span>
          <span class="muted small">P ${fmt(et.protein || 0, 'g')} · C ${fmt(et.carbs || 0, 'g')} · F ${fmt(et.fat || 0, 'g')}</span></span>
          <span class="entry-kcal">${Math.round(et.kcal || 0)}</span>
        </button>`;
      }).join('')}
      <div class="meal-actions">
        <button class="link" data-act="add-to" data-meal="${m.id}">+ Add food</button>
        ${list.length > 1 ? `<button class="link" data-act="save-meal" data-meal="${m.id}">☆ Save as meal</button>` : ''}
      </div>
    </section>`;
  }).join('')}
  <div class="spacer"></div>`;
}

// ---------- HISTORY ----------
function weekDays(endKey) {
  return Array.from({ length: 7 }, (_, i) => store.shiftDay(endKey, i - 6));
}

function barChartSVG({ days, values, target, stacks, height = 180 }) {
  const W = 340, H = height, padL = 36, padR = 8, padT = 12, padB = 24;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const max = Math.max(target || 0, ...values, 1) * 1.1;
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const y = v => padT + plotH - (v / top) * plotH;
  const slot = plotW / days.length;
  const bw = Math.min(28, slot - 10);
  let g = '';
  for (let v = 0; v <= top; v += step) {
    g += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    g += `<text x="${padL - 6}" y="${y(v) + 4}" class="axis" text-anchor="end">${v >= 1000 ? (v / 1000) + 'k' : v}</text>`;
  }
  days.forEach((d, i) => {
    const x = padL + slot * i + (slot - bw) / 2;
    const dt = store.parseDay(d);
    g += `<text x="${x + bw / 2}" y="${H - 6}" class="axis" text-anchor="middle">${dt.toLocaleDateString(undefined, { weekday: 'narrow' })}</text>`;
    if (stacks) {
      let base = 0;
      stacks[i].forEach((seg, si) => {
        if (seg <= 0) return;
        const y0 = y(base), y1 = y(base + seg);
        const h = Math.max(0, y0 - y1 - (base > 0 ? 2 : 0));
        const isTop = si === stacks[i].length - 1 || stacks[i].slice(si + 1).every(v => v <= 0);
        g += barPath(x, y1, bw, h, isTop, `s${si + 1}`);
        base += seg;
      });
    } else if (values[i] > 0) {
      g += barPath(x, y(values[i]), bw, y(0) - y(values[i]), true, 's1');
    }
    g += `<rect x="${padL + slot * i}" y="${padT}" width="${slot}" height="${plotH}" class="hit" data-i="${i}"/>`;
  });
  if (target) {
    g += `<line x1="${padL}" x2="${W - padR}" y1="${y(target)}" y2="${y(target)}" class="target-line"/>`;
    g += `<text x="${W - padR}" y="${y(target) - 4}" class="axis" text-anchor="end">target ${target.toLocaleString()}</text>`;
  }
  g += `<line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" class="baseline"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${g}</svg>`;
}

function barPath(x, yTop, w, h, roundTop, cls) {
  if (h <= 0) return '';
  const r = roundTop ? Math.min(4, h, w / 2) : 0;
  const yb = yTop + h;
  return `<path class="${cls}" d="M${x},${yb} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yb} Z"/>`;
}

function niceStep(max) {
  const raw = max / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function renderHistory() {
  const s = S();
  const t = s.targets;
  const days = weekDays(ui.weekEnd);
  const totals = days.map(dayTotals);
  const kcal = totals.map(x => x.kcal || 0);
  const logged = totals.filter((x, i) => (s.log[days[i]] || []).length);
  const avg = logged.length ? logged.reduce((a, x) => addNutrients(a, x), {}) : {};
  const avgN = logged.length ? scaleNutrients(avg, 1 / logged.length) : {};
  const stacks = totals.map(x => [(x.protein || 0) * 4, (x.carbs || 0) * 4, (x.fat || 0) * 9]);
  const first = store.parseDay(days[0]), last = store.parseDay(days[6]);
  const range = `${first.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  const isCurrent = ui.weekEnd >= store.dayKey();

  return `
  <header class="day-nav">
    <button class="icon-btn" data-act="prev-week" aria-label="Previous week">‹</button>
    <h1 class="h-small">${range}</h1>
    <button class="icon-btn" data-act="next-week" aria-label="Next week" ${isCurrent ? 'disabled' : ''}>›</button>
  </header>

  <section class="card">
    <h2>Calories per day</h2>
    <p class="muted small">${logged.length ? `Average ${Math.round(avgN.kcal || 0).toLocaleString()} kcal on ${logged.length} logged day${logged.length > 1 ? 's' : ''}` : 'Nothing logged this week yet'}</p>
    <div class="chart-wrap" data-chart="kcal">${barChartSVG({ days, values: kcal, target: t.kcal })}<div class="tip" hidden></div></div>
  </section>

  <section class="card">
    <h2>Calories from protein, carbs and fat</h2>
    <div class="legend"><span><i class="dot s1"></i>Protein</span><span><i class="dot s2"></i>Carbs</span><span><i class="dot s3"></i>Fat</span></div>
    <div class="chart-wrap" data-chart="macros">${barChartSVG({ days, values: stacks.map(a => a[0] + a[1] + a[2]), stacks })}<div class="tip" hidden></div></div>
  </section>

  <section class="card">
    <h2>Day by day</h2>
    <table class="table">
      <thead><tr><th>Day</th><th>kcal</th><th>Protein</th><th>Carbs</th><th>Fat</th></tr></thead>
      <tbody>
      ${days.map((d, i) => `<tr data-act="goto-day" data-day="${d}">
        <td>${store.parseDay(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</td>
        <td>${(s.log[d] || []).length ? Math.round(kcal[i]).toLocaleString() : '–'}</td>
        <td>${(s.log[d] || []).length ? fmt(totals[i].protein || 0, 'g') + ' g' : ''}</td>
        <td>${(s.log[d] || []).length ? fmt(totals[i].carbs || 0, 'g') + ' g' : ''}</td>
        <td>${(s.log[d] || []).length ? fmt(totals[i].fat || 0, 'g') + ' g' : ''}</td>
      </tr>`).join('')}
      </tbody>
    </table>
    <p class="muted small">Tap a day to open it.</p>
  </section>

  ${logged.length ? `<section class="card">
    <h2>Daily averages vs. targets</h2>
    ${nutrientRows(avgN, t, ['kcal', 'protein', 'carbs', 'fat'])}
    ${GROUPS.map(g => `<h3 class="group-h">${g.label}</h3>${nutrientRows(avgN, t, NUTRIENTS.filter(n => n.group === g.id).map(n => n.key))}`).join('')}
  </section>` : ''}
  <div class="spacer"></div>`;
}

function bindCharts() {
  const s = S();
  const days = weekDays(ui.weekEnd);
  const totals = days.map(dayTotals);
  $$('.chart-wrap').forEach(wrap => {
    const tip = $('.tip', wrap);
    const show = (i, ev) => {
      const tt = totals[i];
      const d = store.parseDay(days[i]).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      if (!(s.log[days[i]] || []).length) {
        tip.innerHTML = `<b>${d}</b><br>Nothing logged`;
      } else if (wrap.dataset.chart === 'kcal') {
        tip.innerHTML = `<b>${d}</b><br>${Math.round(tt.kcal || 0).toLocaleString()} kcal<br><span class="muted">Target ${s.targets.kcal.toLocaleString()}</span>`;
      } else {
        tip.innerHTML = `<b>${d}</b><br><i class="dot s1"></i>Protein ${fmt(tt.protein || 0, 'g')} g (${Math.round((tt.protein || 0) * 4)} kcal)<br><i class="dot s2"></i>Carbs ${fmt(tt.carbs || 0, 'g')} g (${Math.round((tt.carbs || 0) * 4)} kcal)<br><i class="dot s3"></i>Fat ${fmt(tt.fat || 0, 'g')} g (${Math.round((tt.fat || 0) * 9)} kcal)`;
      }
      tip.hidden = false;
      const rect = wrap.getBoundingClientRect();
      const hit = ev.target.getBoundingClientRect();
      const cx = hit.left + hit.width / 2 - rect.left;
      tip.style.left = Math.max(4, Math.min(rect.width - tip.offsetWidth - 4, cx - tip.offsetWidth / 2)) + 'px';
      $$('.hit', wrap).forEach(h => h.classList.toggle('active', h === ev.target));
    };
    $$('.hit', wrap).forEach(h => {
      h.addEventListener('pointerenter', ev => show(+h.dataset.i, ev));
      h.addEventListener('click', ev => show(+h.dataset.i, ev));
    });
    wrap.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') { tip.hidden = true; $$('.hit', wrap).forEach(h => h.classList.remove('active')); } });
  });
}

// ---------- FAVORITES ----------
function itemsTotal(items) { return entryTotals(items); }

function renderFavorites() {
  const favs = S().favorites;
  const foods = favs.filter(f => f.kind === 'food');
  const meals = favs.filter(f => f.kind === 'meal');
  const card = f => {
    const tot = itemsTotal(f.items);
    const isMeal = f.kind === 'meal';
    return `<section class="card fav">
      <div class="fav-main">
        <div class="entry-name">${isMeal ? '🍽 ' : ''}${esc(f.name)}</div>
        <div class="muted small">${isMeal ? f.items.length + ' foods' : esc(f.items[0]?.amountLabel || '')} · ${Math.round(tot.kcal || 0)} kcal · P ${fmt(tot.protein || 0, 'g')} · C ${fmt(tot.carbs || 0, 'g')} · F ${fmt(tot.fat || 0, 'g')}</div>
        ${isMeal ? `<div class="muted small">${f.items.map(i => esc(i.name)).join(', ')}</div>` : ''}
      </div>
      <div class="fav-actions">
        <button class="btn small primary" data-act="log-menu" data-id="${f.id}" aria-expanded="${ui.logMenu === f.id}">Log ${ui.logMenu === f.id ? '▴' : '▾'}</button>
        <button class="link danger-link" data-act="del-fav" data-id="${f.id}">Delete</button>
      </div>
      ${ui.logMenu === f.id ? `<div class="log-menu" role="menu">
        ${MEALS.map(m => `<button role="menuitem" data-act="fav-meal" data-id="${f.id}" data-meal="${m.id}">${m.label}</button>`).join('')}
      </div>` : ''}
    </section>`;
  };
  return `
  <header class="page-head"><h1>Saved foods &amp; meals</h1></header>
  <button class="btn primary wide" data-act="new-food">+ New food</button>
  ${favs.length ? '' : `<section class="card"><p>Nothing saved yet.</p><p class="muted">Tap “+ New food” to type one in, or tap ☆ on any food you search or scan. Use “Save as meal” on a meal with two or more foods to save the whole meal.</p></section>`}
  ${foods.length ? `<h3 class="group-h">Foods</h3>${foods.map(card).join('')}` : ''}
  ${meals.length ? `<h3 class="group-h">Meals</h3>${meals.map(card).join('')}` : ''}
  <div class="spacer"></div>`;
}

function logFavorite(fav, meal, day = ui.tab === 'today' ? ui.day : store.dayKey()) {
  const ids = fav.items.map(item => store.addEntry(day, meal, item, normalizeSaved(item)).id);
  toast(`Logged ${fav.name} to ${mealLabel(meal)}`, () => { ids.forEach(id => store.removeEntry(day, id)); render(); });
  render();
}

// ---------- SETTINGS / TARGETS ----------
function renderSettings() {
  const s = S();
  const p = s.profile;
  const calc = calculateTargets(p);
  const t = s.targets;
  const opt = (list, val) => list.map(o => `<option value="${o.id}" ${o.id === val ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  const manual = s.targetsMode === 'manual';

  return `
  <header class="page-head"><h1>Targets &amp; settings</h1></header>

  <section class="card">
    <div class="seg" role="tablist">
      <button class="${!manual ? 'on' : ''}" data-act="mode" data-mode="calculated">Calculate for me</button>
      <button class="${manual ? 'on' : ''}" data-act="mode" data-mode="manual">Set my own</button>
    </div>

    ${!manual ? `
    <form id="profile-form" class="form">
      <label>Sex <select name="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option></select></label>
      <label>Age <input name="age" type="number" step="any" inputmode="numeric" min="13" max="100" value="${p.age}"></label>
      <div class="label-row">Height
        <span class="unit-toggle"><button type="button" class="${p.heightUnit === 'in' ? 'on' : ''}" data-act="hu" data-u="in">ft/in</button><button type="button" class="${p.heightUnit === 'cm' ? 'on' : ''}" data-act="hu" data-u="cm">cm</button></span>
      </div>
      ${p.heightUnit === 'in'
        ? `<div class="two"><label>Feet <input name="heightFt" type="number" step="any" inputmode="numeric" value="${p.heightFt}"></label><label>Inches <input name="heightIn" type="number" step="any" inputmode="decimal" value="${p.heightIn}"></label></div>`
        : `<label>Centimeters <input name="heightCm" type="number" step="any" inputmode="decimal" value="${p.heightCm}"></label>`}
      <div class="label-row">Weight
        <span class="unit-toggle"><button type="button" class="${p.weightUnit === 'lb' ? 'on' : ''}" data-act="wu" data-u="lb">lb</button><button type="button" class="${p.weightUnit === 'kg' ? 'on' : ''}" data-act="wu" data-u="kg">kg</button></span>
      </div>
      <label><input name="weight" type="number" step="any" inputmode="decimal" value="${p.weight}" aria-label="Weight"></label>
      <label>Activity level <select name="activity">${opt(ACTIVITY, p.activity)}</select></label>
      <label>Goal <select name="goal">${opt(GOALS, p.goal)}</select></label>
      <div class="label-row">Macro split (% of calories)</div>
      <div class="three">
        <label>Protein <input name="sp" type="number" step="any" inputmode="numeric" value="${p.split.protein}"></label>
        <label>Carbs <input name="sc" type="number" step="any" inputmode="numeric" value="${p.split.carbs}"></label>
        <label>Fat <input name="sf" type="number" step="any" inputmode="numeric" value="${p.split.fat}"></label>
      </div>
      <p class="muted small" id="split-msg">${p.split.protein + p.split.carbs + p.split.fat !== 100 ? '⚠ These should add up to 100.' : ''}</p>
    </form>
    <div class="calc-box">
      <div class="kv"><span class="muted">Calories at rest (BMR)</span><b>${calc.bmr.toLocaleString()}</b></div>
      <div class="kv"><span class="muted">Daily burn with activity</span><b>${calc.tdee.toLocaleString()}</b></div>
      <div class="kv"><span class="muted">Your daily target</span><b class="accent">${t.kcal.toLocaleString()} kcal</b></div>
      <div class="kv"><span class="muted">Protein · Carbs · Fat</span><b>${t.protein} g · ${t.carbs} g · ${t.fat} g</b></div>
      <p class="muted small">Uses the Mifflin-St Jeor formula. Vitamin and mineral targets are the standard daily amounts for your age and sex. Want to tweak any number? Switch to “Set my own”, which starts from these values.</p>
    </div>` : `
    <form id="targets-form" class="form">
      <p class="muted small">Type your own daily targets. Leave a box empty to stop tracking that target.</p>
      <h3 class="group-h">Calories &amp; macros</h3>
      ${['kcal', 'protein', 'carbs', 'fat'].map(k => targetInput(k, t[k])).join('')}
      ${GROUPS.map(g => `<h3 class="group-h">${g.label}</h3>${NUTRIENTS.filter(n => n.group === g.id).map(n => targetInput(n.key, t[n.key])).join('')}`).join('')}
    </form>
    <button class="btn" data-act="reset-calc">Reset to calculated values</button>`}
  </section>

  <section class="card">
    <h2>Food database key (optional)</h2>
    <p class="muted small">Whole-food search uses the free USDA database. Without your own key it is limited to about 30 searches an hour. A free key takes a minute: sign up at <a href="https://fdc.nal.usda.gov/api-key-signup" target="_blank" rel="noopener">fdc.nal.usda.gov/api-key-signup</a>, then paste the key it emails you here.</p>
    <input id="usda-key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste your USDA key" value="${esc(s.settings.usdaKey)}">
  </section>

  <section class="card">
    <h2>Your data</h2>
    <p class="muted small">Everything is saved on this device only. Make a backup now and then, and use it to move your data to a new phone.</p>
    <div class="btn-row">
      <button class="btn" data-act="export">Download backup</button>
      <label class="btn">Restore backup<input type="file" id="import-file" accept="application/json,.json" hidden></label>
    </div>
    <button class="btn ghost danger" data-act="reset-all">Erase all data</button>
  </section>
  <p class="muted small center">Food data from USDA FoodData Central and Open Food Facts (openfoodfacts.org, ODbL).<br>App version ${APP_VERSION}</p>
  <div class="spacer"></div>`;
}

function targetInput(k, v) {
  const n = BY_KEY[k];
  return `<label class="tline"><span>${esc(n.label)}</span><span class="tin"><input name="${k}" type="number" step="any" inputmode="decimal" value="${v ?? ''}"><span class="muted">${n.unit}</span></span></label>`;
}

function readProfileForm() {
  const f = $('#profile-form');
  if (!f) return;
  const s = S();
  const p = s.profile;
  const num = (name, fallback) => { const el = f.elements[name]; if (!el) return fallback; const v = parseFloat(el.value); return isNaN(v) ? fallback : v; };
  p.sex = f.elements.sex.value;
  p.age = num('age', p.age);
  p.heightFt = num('heightFt', p.heightFt);
  p.heightIn = num('heightIn', p.heightIn);
  p.heightCm = num('heightCm', p.heightCm);
  p.weight = num('weight', p.weight);
  p.activity = f.elements.activity.value;
  p.goal = f.elements.goal.value;
  p.split = { protein: num('sp', 30), carbs: num('sc', 40), fat: num('sf', 30) };
  s.targets = calculateTargets(p).targets;
  store.save();
}

// ---------- ADD FOOD SHEET ----------
// meal is only set when adding from a meal's own "+ Add food"; otherwise you pick it when you tap Add.
function openAdd(meal = null, mode) {
  ui.add.meal = meal;
  if (mode) ui.add.mode = mode;
  ui.add.day = ui.tab === 'today' ? ui.day : store.dayKey();
  // Start each visit with an empty search so Recent foods show.
  ui.add.query = ''; ui.add.results = null; ui.add.error = '';
  const sheet = openSheet(`<div class="add-sheet"></div>`, { full: true, onClose: stopScanner });
  renderAdd(sheet);
}

function renderAdd(sheet) {
  const a = ui.add;
  const root = $('.add-sheet', sheet);
  root.innerHTML = `
    <div class="sheet-head">
      <button class="icon-btn" data-close aria-label="Close">✕</button>
      <div class="add-title">${a.meal ? `Add to ${mealLabel(a.meal)}` : 'Add food'}
        <span class="muted small">${a.day !== store.dayKey() ? '· ' + prettyDay(a.day) : ''}</span>
      </div>
    </div>
    <div class="seg modes">
      ${[['search', '🔎 Search'], ['scan', '▦ Scan'], ['quick', '✎ Type in'], ['saved', '★ Saved']].map(([id, l]) => `<button class="${a.mode === id ? 'on' : ''}" data-mode="${id}">${l}</button>`).join('')}
    </div>
    <div class="add-body">${addBody()}</div>`;

  $$('.modes button', root).forEach(b => b.onclick = () => { stopScanner(); a.mode = b.dataset.mode; renderAdd(sheet); });
  bindAddBody(sheet);
}

function addBody() {
  const a = ui.add;
  if (a.mode === 'search') {
    const recents = S().recents;
    return `
      <form id="search-form" class="search-row">
        <input id="q" type="search" placeholder="${a.source === 'usda' ? 'e.g. banana, chicken breast, rice' : 'e.g. Cheerios, Chobani, Clif bar'}" value="${esc(a.query)}" enterkeyhint="search" autocomplete="off">
        <button class="btn primary" type="submit">Search</button>
      </form>
      <div class="seg small-seg">
        <button class="${a.source === 'usda' ? 'on' : ''}" data-src="usda">Whole foods</button>
        <button class="${a.source === 'off' ? 'on' : ''}" data-src="off">Packaged &amp; brands</button>
      </div>
      <div id="results">${resultsHTML()}</div>
      ${!a.query && recents.length ? `<h3 class="group-h">Recent</h3>${recents.slice(0, 15).map((r, i) => itemRow(normalizeSaved(r), `data-recent="${i}"`)).join('')}` : ''}`;
  }
  if (a.mode === 'scan') {
    return `
      <p class="muted small">Point your camera at the barcode on a package. It works best in good light, held steady.</p>
      <div class="scan-live" id="scan-live" role="status" hidden><span class="throbber" aria-hidden="true"></span><span id="scan-live-text">Looking for a barcode…</span></div>
      <div id="reader"></div>
      <div class="note" id="scan-help" hidden></div>
      <div class="btn-row">
        <button class="btn primary" id="start-scan">Start camera</button>
        <button class="btn" id="stop-scan" hidden>Stop camera</button>
        <label class="btn">Use a photo<input type="file" id="scan-file" accept="image/*" capture="environment" hidden></label>
      </div>
      <form id="barcode-form" class="search-row">
        <input id="barcode" inputmode="numeric" placeholder="Or type the barcode number">
        <button class="btn" type="submit">Look up</button>
      </form>
      <div id="scan-status" class="muted"></div>`;
  }
  if (a.mode === 'quick') {
    return `
      <form id="quick-form" class="form">
        <label>Food name <input name="name" required placeholder="e.g. Homemade chili"></label>
        <label>Serving size in grams (from the label, optional) <input name="servingGrams" type="number" step="any" inputmode="decimal" placeholder="e.g. 112"></label>
        <h3 class="group-h">Nutrition for one serving</h3>
        <div class="two">
          <label>Calories <input name="kcal" type="number" step="any" inputmode="decimal" required></label>
          <label>Protein (g) <input name="protein" type="number" step="any" inputmode="decimal"></label>
        </div>
        <div class="two">
          <label>Carbs (g) <input name="carbs" type="number" step="any" inputmode="decimal"></label>
          <label>Fat (g) <input name="fat" type="number" step="any" inputmode="decimal"></label>
        </div>
        <details>
          <summary>More nutrients (fiber, sugar, sodium, vitamins…)</summary>
          ${NUTRIENTS.filter(n => n.group !== 'main').map(n => `<label class="tline"><span>${esc(n.label)}</span><span class="tin"><input name="${n.key}" type="number" step="any" inputmode="decimal"><span class="muted">${n.unit}</span></span></label>`).join('')}
        </details>
        <p class="muted small">The food is saved to ★ Saved so you can log it any time. You'll pick how much you ate (servings or grams) when you log it.</p>
        <button class="btn primary wide" type="submit">Save food</button>
      </form>`;
  }
  // saved
  const favs = S().favorites;
  const recents = S().recents;
  return `
    ${favs.length ? `<p class="muted small">Tap a food to choose how much, then add it. Meals are logged in one tap.</p>` : `<p class="muted">No saved foods yet. Tap ☆ on any food to save it.</p>`}
    ${favs.map(f => {
      const tot = itemsTotal(f.items);
      return `<button class="result" data-fav="${f.id}"><span class="entry-main"><span class="entry-name">${f.kind === 'meal' ? '🍽 ' : '★ '}${esc(f.name)}</span>
      <span class="muted small">${f.kind === 'meal' ? f.items.length + ' foods' : esc(f.items[0]?.amountLabel || '')}</span></span><span class="entry-kcal">${Math.round(tot.kcal || 0)}</span></button>`;
    }).join('')}
    ${recents.length ? `<h3 class="group-h">Recent</h3>${recents.slice(0, 20).map((r, i) => itemRow(normalizeSaved(r), `data-recent="${i}"`)).join('')}` : ''}`;
}

function itemRow(item, attrs) {
  const n = scaleNutrients(item.nutrients, item.servings || 1);
  return `<button class="result" ${attrs}><span class="entry-main"><span class="entry-name">${esc(item.name)}</span>
    <span class="muted small">${esc([item.brand, item.amountLabel].filter(Boolean).join(' · '))}</span></span><span class="entry-kcal">${Math.round(n.kcal || 0)}</span></button>`;
}

function resultsHTML() {
  const a = ui.add;
  if (a.loading) return `<div class="loading">Searching…</div>`;
  if (a.error) return `<div class="error">${a.error}</div>`;
  if (!a.results) return '';
  if (!a.results.length) return `<p class="muted">No matches. Try fewer words${a.source === 'usda' ? ', or switch to “Packaged &amp; brands”' : ', or switch to “Whole foods”'}.</p>`;
  return a.results.map((f, i) => {
    const p = f.portions[0];
    const kcal = p ? (f.per100g.kcal * p.grams) / 100 : f.per100g.kcal;
    return `<button class="result" data-result="${i}"><span class="entry-main"><span class="entry-name">${esc(f.name)}</span>
      <span class="muted small">${esc([f.brand, p ? p.label : '100 g'].filter(Boolean).join(' · '))}</span></span><span class="entry-kcal">${Math.round(kcal)}</span></button>`;
  }).join('');
}

function friendlyError(e) {
  if (e.code === 'rate') return `The free whole-food search limit is used up for now. Add your own free USDA key on the Targets tab to remove the limit, or try “Packaged &amp; brands”.`;
  if (e.code === 'key') return `The USDA key on the Targets tab was not accepted. Check it was pasted correctly, or clear it to use the shared key.`;
  return esc(e.message || 'Something went wrong.');
}

async function runSearch(sheet) {
  const a = ui.add;
  if (!a.query.trim()) return;
  a.loading = true; a.error = ''; a.results = null;
  $('#results', sheet).innerHTML = resultsHTML();
  const token = (a.token = Symbol());
  try {
    const res = a.source === 'usda' ? await searchUSDA(a.query, S().settings.usdaKey) : await searchOFF(a.query);
    if (a.token !== token) return;
    a.results = res;
  } catch (e) {
    if (a.token !== token) return;
    a.error = friendlyError(e);
  }
  a.loading = false;
  renderAdd(sheet);
}

function bindAddBody(sheet) {
  const a = ui.add;
  const body = $('.add-body', sheet);
  if (a.mode === 'search') {
    $('#search-form', body).onsubmit = e => { e.preventDefault(); a.query = $('#q', body).value; $('#q', body).blur(); runSearch(sheet); };
    $$('[data-src]', body).forEach(b => b.onclick = () => {
      a.query = $('#q', body).value;
      a.source = b.dataset.src; a.results = null; a.error = '';
      renderAdd(sheet);
      if (a.query.trim()) runSearch(sheet);
    });
    $$('[data-result]', body).forEach(b => b.onclick = () => openFood(a.results[+b.dataset.result]));
    if (!a.query) setTimeout(() => $('#q', body)?.focus(), 50);
  }
  $$('[data-recent]', body).forEach(b => b.onclick = () => {
    const { food, start } = foodFromItem(S().recents[+b.dataset.recent]);
    openFood(food, start);
  });
  $$('[data-fav]', body).forEach(b => b.onclick = () => {
    const fav = S().favorites.find(f => f.id === b.dataset.fav);
    if (fav.kind === 'food' && fav.items.length === 1) {
      const { food, start } = foodFromItem(fav.items[0]);
      openFood({ ...food, name: fav.name }, start);
      return;
    }
    const logTo = meal => {
      const ids = fav.items.map(it => store.addEntry(a.day, meal, it, normalizeSaved(it)).id);
      const day = a.day;
      closeAllSheets(); render();
      toast(`Logged ${fav.name} to ${mealLabel(meal)}`, () => { ids.forEach(id => store.removeEntry(day, id)); render(); });
    };
    if (a.meal) logTo(a.meal); else chooseMeal(logTo);
  });
  if (a.mode === 'quick') {
    $('#quick-form', body).onsubmit = e => {
      e.preventDefault();
      const f = e.target;
      const perServing = {};
      for (const n of NUTRIENTS) {
        const v = parseFloat(f.elements[n.key]?.value);
        if (!isNaN(v)) perServing[n.key] = v;
      }
      const name = f.elements.name.value.trim();
      const sg = parseFloat(f.elements.servingGrams.value);
      const food = sg > 0
        ? { name, source: 'Typed in', per100g: scaleNutrients(perServing, 100 / sg), portions: [{ label: `serving (${fmt(sg)} g)`, grams: sg }] }
        : { name, source: 'Typed in', perServing, portions: [{ label: 'serving' }] };
      store.saveTypedFood(savedVersion(food));
      // Keep the form filled in the background, but move on to logging it.
      openFood(food, null, { note: `✓ Saved to your saved foods. Log it now, or close this and add it later from ★ Saved.` });
    };
  }
  if (a.mode === 'scan') bindScan(sheet);
}

// ---------- barcode scanning ----------
let scanner = null;
let scanTimer = null;
let scanUi = null; // updates the scan screen when the camera stops
let found = false;

function bindScan(sheet) {
  const status = $('#scan-status', sheet);
  const handle = async code => {
    await stopScanner();
    status.textContent = `Found ${code}. Looking it up…`;
    try {
      const food = await lookupBarcode(code);
      if (!food) {
        status.innerHTML = `No product found for barcode ${esc(code)}. You can use “Type in” to add it yourself, or search by name.`;
        return;
      }
      if (food.per100g.kcal == null) {
        status.innerHTML = `Found “${esc(food.name)}”, but it has no nutrition info yet. Use “Type in” to add it from the label.`;
        return;
      }
      status.textContent = '';
      openFood(food);
    } catch (e) {
      status.innerHTML = friendlyError(e);
    }
  };

  $('#barcode-form', sheet).onsubmit = e => {
    e.preventDefault();
    const code = $('#barcode', sheet).value.replace(/\D/g, '');
    if (code.length >= 6) handle(code);
  };

  const live = $('#scan-live', sheet), liveText = $('#scan-live-text', sheet), help = $('#scan-help', sheet);
  const startBtn = $('#start-scan', sheet), stopBtn = $('#stop-scan', sheet);
  const showScanning = on => {
    live.hidden = !on; stopBtn.hidden = !on; startBtn.hidden = on;
    if (!on) { help.hidden = true; clearInterval(scanTimer); }
  };
  scanUi = showScanning;

  startBtn.onclick = async () => {
    if (!window.Html5Qrcode) { status.textContent = 'Scanner is still loading, try again in a second.'; return; }
    const F = window.Html5QrcodeSupportedFormats;
    status.textContent = '';
    found = false;
    scanner = new window.Html5Qrcode('reader', {
      formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128],
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      verbose: false,
    });
    const config = {
      fps: 15,
      qrbox: (w, h) => ({ width: Math.floor(Math.min(w * 0.85, 340)), height: Math.floor(Math.min(h * 0.45, 170)) }),
      aspectRatio: 1.333,
    };
    const onCode = code => {
      if (found) return;
      found = true;
      navigator.vibrate?.(60);
      liveText.textContent = `✓ Got it: ${code}`;
      handle(code);
    };
    startBtn.hidden = true;
    liveText.textContent = 'Starting camera…';
    live.hidden = false;
    try {
      try {
        // Ask for a sharper picture: barcodes read much faster at higher resolution.
        await scanner.start({ facingMode: 'environment' }, { ...config, videoConstraints: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }, onCode, () => {});
      } catch {
        await scanner.start({ facingMode: 'environment' }, config, onCode, () => {});
      }
    } catch (e) {
      showScanning(false);
      scanner = null;
      status.textContent = 'Could not open the camera. Allow camera access for this site in your phone settings, or use “Use a photo”.';
      return;
    }
    showScanning(true);
    const started = Date.now();
    const tick = () => {
      if (found) return;
      const secs = Math.floor((Date.now() - started) / 1000);
      liveText.textContent = `Scanning… ${secs}s`;
      if (secs >= 6 && help.hidden) {
        help.hidden = false;
        help.innerHTML = `<b>Not picking it up yet.</b> Try:<br>• Fit the barcode inside the box, lines going up and down<br>• Hold the phone about 6 inches (15 cm) away, then slowly move closer<br>• Use good light and tilt a little to avoid glare<br>• Hold still for a second`;
      }
      if (secs === 15) {
        help.innerHTML += `<br><br><b>Still nothing.</b> Tap “Use a photo” to take a close, sharp picture instead, or type the number printed under the barcode.`;
      }
    };
    clearInterval(scanTimer);
    scanTimer = setInterval(tick, 1000);
    tick();
  };

  stopBtn.onclick = () => { stopScanner(); };

  $('#scan-file', sheet).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!window.Html5Qrcode) return;
    const F = window.Html5QrcodeSupportedFormats;
    status.textContent = 'Reading the photo…';
    try {
      const s = new window.Html5Qrcode('reader', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128], verbose: false });
      const code = await s.scanFile(file, false);
      s.clear();
      handle(code);
    } catch {
      status.textContent = 'Could not find a barcode in that photo. Try again closer up, or type the number.';
    }
  };
}

async function stopScanner() {
  clearInterval(scanTimer);
  scanUi?.(false);
  if (!scanner) return;
  const s = scanner; scanner = null;
  try { await s.stop(); s.clear(); } catch {}
}

// ---------- food detail sheet ----------
// What gets stored in Saved foods: one serving (or 100 g when there is no serving size).
function savedVersion(food) {
  if (food.perServing) {
    const label = food.portions[0].label;
    return { name: food.name, brand: food.brand, amountLabel: /^\d/.test(label) ? label : `1 ${label}`, source: food.source, servings: 1, nutrients: { ...food.perServing }, servingNutrients: { ...food.perServing }, servingLabel: label, servingQty: 1 };
  }
  const p = food.portions[0];
  const grams = p?.grams || 100;
  return {
    name: food.name, brand: food.brand, amountLabel: p ? (/^\d/.test(p.label) ? p.label : `1 ${p.label}`) + (/\d\s*g\)?$/.test(p.label) ? '' : ` (${fmt(p.grams)} g)`) : '100 g', source: food.source, servings: 1,
    nutrients: scaleNutrients(food.per100g, grams / 100), per100g: { ...food.per100g }, grams, ...(p?.grams ? { servingGrams: p.grams, servingLabel: p.label } : {}),
  };
}

// Turn any logged or saved item into the "one serving" form that Saved foods should hold.
function normalizeSaved(item) {
  return savedVersion(foodFromItem(item).food);
}

// Rebuild a food from something already logged or saved, so its amount can be chosen again.
function foodFromItem(item) {
  const base = { name: item.name, brand: item.brand, source: item.source === 'manual' ? 'Typed in' : (item.source || '') };
  if (item.per100g) {
    const sg = item.servingGrams;
    const grams = (item.grams || 100) * (item.servings || 1);
    return {
      food: { ...base, per100g: item.per100g, portions: sg ? [{ label: item.servingLabel || `serving (${fmt(sg)} g)`, grams: sg }] : [] },
      // Start at one serving (or 100 g when there is no serving size); change it to what you ate.
      start: sg ? { qty: 1, unit: 0 } : { qty: 100, unit: -1 },
    };
  }
  if (item.servingNutrients) {
    return { food: { ...base, perServing: item.servingNutrients, portions: [{ label: item.servingLabel || 'serving' }] }, start: { qty: 1, unit: 0 } };
  }
  // Older entries only kept the total for the amount eaten. If that amount was written in grams
  // (like "192 g" or "2 × 1 cup (240 g)"), work out the food per 100 g so any number of grams can be used.
  const g = gramsFromLabel(item.amountLabel);
  if (g) {
    const per100g = scaleNutrients(item.nutrients, 100 / g);
    return { food: { ...base, per100g, portions: [] }, start: { qty: 100, unit: -1 } };
  }
  return { food: { ...base, perServing: item.nutrients, portions: [{ label: item.amountLabel || 'serving' }] }, start: { qty: 1, unit: 0 } };
}

function gramsFromLabel(label) {
  if (!label) return null;
  let m = label.match(/^\s*([\d.]+)\s*g\s*$/i);
  if (m) return parseFloat(m[1]) || null;
  m = label.match(/^\s*([\d.]+)\s*×.*\(([\d.]+)\s*g\)\s*$/i);
  if (m) return (parseFloat(m[1]) * parseFloat(m[2])) || null;
  return null;
}

// food.perServing (instead of per100g) means we only know one serving, not its weight: no grams option.
function openFood(food, start, opts = {}) {
  const fav = start ? { ...start } : { qty: food.portions.length ? 1 : 100, unit: food.portions.length ? 0 : -1 };
  const ctx = { meal: opts.meal || ui.add.meal || null, day: opts.day || ui.add.day || store.dayKey() };
  const sheet = openSheet(`<div class="food-sheet"></div>`);
  const root = $('.food-sheet', sheet);

  const item = () => {
    if (food.perServing) {
      const label = food.portions[0].label;
      return {
        name: food.name, brand: food.brand, amountLabel: fav.qty === 1 ? label : `${fmt(fav.qty)} × ${label}`, source: food.source, servings: 1,
        nutrients: scaleNutrients(food.perServing, fav.qty), servingNutrients: { ...food.perServing }, servingLabel: label, servingQty: fav.qty,
      };
    }
    const grams = fav.unit === -1 ? fav.qty : fav.qty * food.portions[fav.unit].grams;
    const label = fav.unit === -1 ? `${fmt(fav.qty)} g` : `${fmt(fav.qty)} × ${food.portions[fav.unit].label}`;
    return {
      name: food.name, brand: food.brand, amountLabel: label, source: food.source, servings: 1,
      nutrients: scaleNutrients(food.per100g, grams / 100),
      per100g: { ...food.per100g }, grams, ...((fav.unit !== -1 ? food.portions[fav.unit] : food.portions[0])?.grams ? { servingGrams: (fav.unit !== -1 ? food.portions[fav.unit] : food.portions[0]).grams } : {}),
    };
  };

  const numbersHTML = () => {
    const n = item().nutrients;
    const has = NUTRIENTS.filter(x => x.group !== 'main' && n[x.key] != null);
    return `<div class="food-macros">
        <div><b id="fk">${Math.round(n.kcal || 0)}</b><span class="muted small">kcal</span></div>
        <div><b>${fmt(n.protein || 0, 'g')}g</b><span class="muted small"><i class="dot s1"></i>protein</span></div>
        <div><b>${fmt(n.carbs || 0, 'g')}g</b><span class="muted small"><i class="dot s2"></i>carbs</span></div>
        <div><b>${fmt(n.fat || 0, 'g')}g</b><span class="muted small"><i class="dot s3"></i>fat</span></div>
      </div>
      ${has.length ? `<details class="food-more" ${moreOpen ? 'open' : ''}><summary>${has.length} more nutrients</summary>
        <table class="table">${has.map(x => `<tr><td>${esc(x.label)}</td><td>${fmt(n[x.key], x.unit)} ${x.unit}</td><td class="muted">${S().targets[x.key] ? Math.round((n[x.key] / S().targets[x.key]) * 100) + '%' : ''}</td></tr>`).join('')}</table>
      </details>` : `<p class="muted small">This food only lists calories and macros.</p>`}`;
  };
  let moreOpen = false;

  const draw = () => {
    const it = item();
    root.innerHTML = `
      <div class="sheet-head"><button class="icon-btn" data-close aria-label="Back">‹</button><span class="muted small">${esc(food.source)}</span></div>
      <h2 class="food-title">${esc(food.name)}</h2>
      ${food.brand ? `<div class="muted">${esc(food.brand)}${food.packageSize ? ' · ' + esc(food.packageSize) : ''}</div>` : ''}
      ${opts.note ? `<p class="note">${esc(opts.note)}</p>` : ''}
      <h3 class="group-h">How much did you eat?</h3>
      <div class="serving-info">
        <span class="muted small">${food.perServing ? 'Serving size: not set' : food.portions[0]?.grams ? `1 ${esc(food.portions[0].label)}` : 'Serving size: not set'}</span>
        <button class="link small" id="set-serving">${(food.portions[0]?.grams) ? 'Change serving size' : 'Set serving size'}</button>
      </div>
      <form class="search-row" id="serving-form" hidden>
        <input id="serving-g" type="number" inputmode="decimal" step="any" placeholder="${food.perServing ? 'This serving weighs … g' : 'Serving size in grams'}">
        <button class="btn" type="submit">Save</button>
      </form>
      <div class="amount-row">
        <input id="qty" type="number" inputmode="decimal" value="${fav.qty}" min="0" step="any" aria-label="Amount" onfocus="this.select()">
        <select id="unit">${food.portions.map((p, i) => `<option value="${i}" ${i === fav.unit ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}${food.perServing ? '' : `<option value="-1" ${fav.unit === -1 ? 'selected' : ''}>grams</option>`}</select>
      </div>
      <div id="food-numbers">${numbersHTML()}</div>
      <div class="btn-row sticky-actions">
        <button class="btn" id="fav-btn">${store.isFavoriteFood(it) ? '★ Saved' : '☆ Save'}</button>
        <button class="btn primary grow" id="add-btn" aria-expanded="false">${ctx.meal ? `Add to ${mealLabel(ctx.meal)}` : 'Add ▾'}</button>
      </div>
      <div class="log-menu add-menu" id="add-menu" role="menu" hidden>
        ${MEALS.map(m => `<button role="menuitem" data-add-meal="${m.id}">${m.label}</button>`).join('')}
      </div>`;
    $('#qty', root).oninput = e => { const v = parseFloat(e.target.value); fav.qty = isNaN(v) ? 0 : v; refresh(); };
    $('#unit', root).onchange = e => {
      const u = +e.target.value;
      if (u === -1 && fav.unit !== -1) fav.qty = Math.round(fav.qty * food.portions[fav.unit].grams);
      else if (u !== -1 && fav.unit === -1) fav.qty = 1;
      fav.unit = u;
      draw();
    };
    $('#set-serving', root).onclick = () => { const f = $('#serving-form', root); f.hidden = !f.hidden; if (!f.hidden) $('#serving-g', root).focus(); };
    $('#serving-form', root).onsubmit = e => {
      e.preventDefault();
      const sg = parseFloat($('#serving-g', root).value);
      if (!(sg > 0)) return;
      if (food.perServing) { food.per100g = scaleNutrients(food.perServing, 100 / sg); delete food.perServing; }
      food.portions = [{ label: `serving (${fmt(sg)} g)`, grams: sg }];
      fav.qty = 1; fav.unit = 0;
      // Remember it for next time: update this food in Saved foods and Recent.
      store.updateFoodEverywhere(food.name, food.brand, savedVersion(food));
      draw();
      toast(`Serving size set to ${fmt(sg)} g`);
    };
    const addTo = meal => {
      const it2 = item();
      store.addEntry(ctx.day, meal, it2, savedVersion(food));
      toast(`Added ${it2.name} to ${mealLabel(meal)}`);
      closeAllSheets(); render();
    };
    $('#add-btn', root).onclick = () => {
      if (!(fav.qty > 0)) { $('#qty', root).focus(); return; }
      if (ctx.meal) return addTo(ctx.meal);
      // No meal chosen yet: show the list of meals to pick from.
      const menu = $('#add-menu', root);
      menu.hidden = !menu.hidden;
      $('#add-btn', root).textContent = menu.hidden ? 'Add ▾' : 'Add ▴';
      if (!menu.hidden) menu.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    $$('[data-add-meal]', root).forEach(b => b.onclick = () => addTo(b.dataset.addMeal));
    $('#fav-btn', root).onclick = () => {
      const it2 = item();
      if (store.isFavoriteFood(it2)) return;
      store.addFavorite({ kind: 'food', name: it2.name, items: [savedVersion(food)] });
      $('#fav-btn', root).textContent = '★ Saved';
      toast('Saved. Find it under ★ Saved.');
    };
  };
  // Only the numbers are redrawn while typing, so the amount box and the phone keyboard stay put.
  const refresh = () => {
    const box = $('#food-numbers', root);
    moreOpen = !!$('details', box)?.open;
    box.innerHTML = numbersHTML();
  };
  draw();
}

// ---------- entry edit sheet ----------
function openEntry(id) {
  const day = ui.day;
  const e = (S().log[day] || []).find(x => x.id === id);
  if (!e) return;
  const sheet = openSheet(`<div class="entry-sheet"></div>`);
  const root = $('.entry-sheet', sheet);
  let servings = e.servings || 1;
  let meal = e.meal;
  // Gram mode: the food knows its nutrients per 100 g, so any number of grams can be worked out.
  let per100g = e.per100g || null;
  let grams = per100g ? Math.round((e.grams || 100) * servings * 10) / 10 : null;
  let servingGrams = e.servingGrams || null;

  const current = () => (per100g ? scaleNutrients(per100g, (grams || 0) / 100) : scaleNutrients(e.nutrients, servings));

  const numbersHTML = () => {
    const n = current();
    const has = NUTRIENTS.filter(x => x.group !== 'main' && n[x.key] != null);
    return `<div class="food-macros">
        <div><b>${Math.round(n.kcal || 0)}</b><span class="muted small">kcal</span></div>
        <div><b>${fmt(n.protein || 0, 'g')}g</b><span class="muted small"><i class="dot s1"></i>protein</span></div>
        <div><b>${fmt(n.carbs || 0, 'g')}g</b><span class="muted small"><i class="dot s2"></i>carbs</span></div>
        <div><b>${fmt(n.fat || 0, 'g')}g</b><span class="muted small"><i class="dot s3"></i>fat</span></div>
      </div>
      ${has.length ? `<details class="food-more"><summary>${has.length} more nutrients</summary><table class="table">${has.map(x => `<tr><td>${esc(x.label)}</td><td>${fmt(n[x.key], x.unit)} ${x.unit}</td></tr>`).join('')}</table></details>` : ''}`;
  };

  const draw = () => {
    root.innerHTML = `
      <div class="sheet-head"><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <h2 class="food-title">${esc(e.name)}</h2>
      ${e.brand ? `<div class="muted">${esc(e.brand)}</div>` : ''}
      ${per100g ? `
        <label class="form">Grams eaten
          <div class="stepper"><button data-g="-10" aria-label="10 grams less">−</button><input id="grams" type="number" inputmode="decimal" step="any" value="${grams}"><button data-g="10" aria-label="10 grams more">+</button></div>
        </label>
        ${servingGrams ? `<label class="form">Or servings (1 serving = ${fmt(servingGrams)} g)
          <div class="stepper"><button data-sv="-0.5" aria-label="Half a serving less">−</button><input id="sv" type="number" inputmode="decimal" step="any" value="${fmt(grams / servingGrams)}"><button data-sv="0.5" aria-label="Half a serving more">+</button></div>
        </label>` : ''}
        <p class="muted small">${Math.round(per100g.kcal || 0)} kcal per 100 g</p>
      ` : `
        <div class="muted">${esc(e.amountLabel || '')}</div>
        <label class="form">How many of this amount?
          <div class="stepper"><button data-s="-0.5" aria-label="Less">−</button><input id="servings" type="number" inputmode="decimal" step="any" value="${servings}"><button data-s="0.5" aria-label="More">+</button></div>
        </label>
        <details class="to-grams">
          <summary>Set a serving size to change it by grams</summary>
          <p class="muted small">What is one serving in grams? (Check the serving size on the label.)</p>
          <div class="search-row"><input id="label-grams" type="number" step="any" inputmode="decimal" placeholder="e.g. 100"><button class="btn" id="use-grams">Use it</button></div>
        </details>
      `}
      <label class="form">Meal <select id="meal">${MEALS.map(m => `<option value="${m.id}" ${m.id === meal ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
      <div id="numbers">${numbersHTML()}</div>
      <div class="btn-row">
        <button class="btn ghost danger" id="del">Delete</button>
        <button class="btn" id="fav">☆ Save</button>
        <button class="btn primary grow" id="done">Done</button>
      </div>`;
    const refreshNumbers = () => { $('#numbers', root).innerHTML = numbersHTML(); };
    if (per100g) {
      const gi = $('#grams', root);
      const si = $('#sv', root);
      const syncSv = () => { if (si) si.value = fmt(grams / servingGrams); };
      gi.oninput = () => { const v = parseFloat(gi.value); if (v >= 0) { grams = v; syncSv(); refreshNumbers(); } };
      $$('[data-g]', root).forEach(b => b.onclick = ev => { ev.preventDefault(); grams = Math.max(0, Math.round(((grams || 0) + +b.dataset.g) * 10) / 10); gi.value = grams; syncSv(); refreshNumbers(); });
      if (si) {
        si.oninput = () => { const v = parseFloat(si.value); if (v >= 0) { grams = Math.round(v * servingGrams * 10) / 10; gi.value = grams; refreshNumbers(); } };
        $$('[data-sv]', root).forEach(b => b.onclick = ev => { ev.preventDefault(); const v = Math.max(0, Math.round((grams / servingGrams + +b.dataset.sv) * 2) / 2); grams = Math.round(v * servingGrams * 10) / 10; gi.value = grams; syncSv(); refreshNumbers(); });
      }
    } else {
      $$('[data-s]', root).forEach(b => b.onclick = ev => { ev.preventDefault(); servings = Math.max(0.25, Math.round((servings + +b.dataset.s) * 100) / 100); draw(); });
      $('#servings', root).onchange = ev => { const v = parseFloat(ev.target.value); if (v > 0) { servings = v; draw(); } };
      $('#use-grams', root).onclick = ev => {
        ev.preventDefault();
        const lg = parseFloat($('#label-grams', root).value);
        if (!(lg > 0)) { $('#label-grams', root).focus(); return; }
        per100g = scaleNutrients(e.nutrients, 100 / lg);
        servingGrams = lg;
        grams = Math.round(lg * servings * 10) / 10;
        draw();
        $('#grams', root).focus();
      };
    }
    $('#meal', root).onchange = ev => { meal = ev.target.value; };
    $('#del', root).onclick = () => {
      const copy = structuredClone(e);
      store.removeEntry(day, e.id);
      closeAllSheets(); render();
      toast(`Deleted ${e.name}`, () => { (S().log[day] ||= []).push(copy); store.save(); render(); });
    };
    $('#fav', root).onclick = () => {
      // Save the food itself (one serving), never the amount eaten this time.
      const asItem = per100g ? { ...e, per100g, grams, servingGrams, servings: 1 } : e;
      if (!store.isFavoriteFood(e)) store.addFavorite({ kind: 'food', name: e.name, items: [normalizeSaved(asItem)] });
      $('#fav', root).textContent = '★ Saved';
    };
    $('#done', root).onclick = () => {
      if (per100g) {
        if (!(grams > 0)) { $('#grams', root).focus(); return; }
        store.updateEntry(day, e.id, { per100g, grams, servingGrams, nutrients: current(), servings: 1, amountLabel: `${fmt(grams)} g`, meal });
      } else {
        store.updateEntry(day, e.id, { servings, meal });
      }
      closeAllSheets(); render();
    };
  };
  draw();
}

function chooseMeal(fn) {
  const sheet = openSheet(`<div class="pad"><h2>Add to which meal?</h2>
    <div class="log-menu">${MEALS.map(m => `<button data-m="${m.id}">${m.label}</button>`).join('')}</div>
    <button class="btn wide" data-close>Cancel</button></div>`);
  $$('[data-m]', sheet).forEach(b => b.onclick = () => { closeSheet(sheet); fn(b.dataset.m); });
}

function saveMealFavorite(mealId) {
  const list = (S().log[ui.day] || []).filter(e => e.meal === mealId);
  const sheet = openSheet(`<div class="pad">
    <h2>Save as a meal</h2>
    <p class="muted small">${list.map(e => esc(e.name)).join(', ')}</p>
    <label class="form">Name <input id="meal-name" value="${esc(mealLabel(mealId))} ${esc(store.parseDay(ui.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}"></label>
    <div class="btn-row"><button class="btn" data-close>Cancel</button><button class="btn primary grow" id="save">Save meal</button></div>
  </div>`);
  $('#meal-name', sheet).select();
  $('#save', sheet).onclick = () => {
    const name = $('#meal-name', sheet).value.trim() || mealLabel(mealId);
    const items = list.map(e => ({ name: e.name, brand: e.brand, amountLabel: e.amountLabel, nutrients: e.nutrients, servings: e.servings || 1, source: e.source, ...(e.per100g ? { per100g: e.per100g, grams: e.grams, servingGrams: e.servingGrams } : {}) }));
    store.addFavorite({ kind: 'meal', name, items });
    closeAllSheets();
    toast(`Saved “${name}”. Log it in one tap from ★ Saved.`);
  };
}

// ---------- sheets & toast ----------
function openSheet(html, { full = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet ${full ? 'full' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  wrap._onClose = onClose;
  $('#sheets').appendChild(wrap);
  document.body.classList.add('noscroll');
  requestAnimationFrame(() => wrap.classList.add('open'));
  wrap.addEventListener('click', e => {
    if (e.target === wrap || e.target.closest('[data-close]')) closeSheet(wrap);
  });
  return wrap;
}

function closeSheet(wrap) {
  wrap._onClose?.();
  wrap.remove();
  if (!$('#sheets').children.length) { document.body.classList.remove('noscroll'); render(); }
}

function closeAllSheets() {
  [...$('#sheets').children].forEach(closeSheet);
}

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}`;
  t.hidden = false;
  if (undo) $('button', t).onclick = () => { undo(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

// ---------- event binding for the main view ----------
function bindView() {
  const v = $('#view');
  v.onclick = e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const s = S();
    switch (act) {
      case 'prev-day': ui.day = store.shiftDay(ui.day, -1); render(); break;
      case 'next-day': ui.day = store.shiftDay(ui.day, 1); render(); break;
      case 'toggle-nutrients': ui.showAllNutrients = !ui.showAllNutrients; render(); break;
      case 'add-to': openAdd(el.dataset.meal); break;
      case 'edit-entry': openEntry(el.dataset.id); break;
      case 'save-meal': saveMealFavorite(el.dataset.meal); break;
      case 'prev-week': ui.weekEnd = store.shiftDay(ui.weekEnd, -7); render(); break;
      case 'next-week': ui.weekEnd = store.shiftDay(ui.weekEnd, 7); if (ui.weekEnd > store.dayKey()) ui.weekEnd = store.dayKey(); render(); break;
      case 'goto-day': ui.day = el.dataset.day; setTab('today'); break;
      case 'log-menu': ui.logMenu = ui.logMenu === el.dataset.id ? null : el.dataset.id; render(); break;
      case 'fav-meal': {
        ui.logMenu = null;
        const f = s.favorites.find(x => x.id === el.dataset.id);
        if (f.kind === 'food' && f.items.length === 1) {
          const { food, start } = foodFromItem(f.items[0]);
          openFood({ ...food, name: f.name }, start, { meal: el.dataset.meal, day: store.dayKey() });
        } else logFavorite(f, el.dataset.meal, store.dayKey());
        break;
      }
      case 'new-food': openAdd(null, 'quick'); break;
      case 'del-fav': {
        const f = s.favorites.find(x => x.id === el.dataset.id);
        store.removeFavorite(f.id); render();
        toast(`Removed ${f.name}`, () => { s.favorites.unshift(f); store.save(); render(); });
        break;
      }
      case 'mode':
        if (el.dataset.mode === 'calculated') { s.targetsMode = 'calculated'; s.targets = calculateTargets(s.profile).targets; }
        else s.targetsMode = 'manual';
        store.save(); render(); break;
      case 'reset-calc': s.targets = calculateTargets(s.profile).targets; store.save(); render(); toast('Targets reset to calculated values'); break;
      case 'hu': readProfileForm(); s.profile.heightUnit = el.dataset.u; syncHeight(s.profile); store.save(); render(); break;
      case 'wu': readProfileForm(); convertWeight(s.profile, el.dataset.u); store.save(); render(); break;
      case 'export': downloadBackup(); break;
      case 'reset-all':
        if (confirm('Erase all your logged food, saved foods and targets from this device? This cannot be undone.')) { store.resetAll(); ensureTargets(); render(); toast('All data erased'); }
        break;
    }
  };

  if (ui.tab === 'history') bindCharts();

  if (ui.tab === 'settings') {
    const pf = $('#profile-form');
    if (pf) pf.onchange = () => { readProfileForm(); render(); };
    const tf = $('#targets-form');
    if (tf) tf.onchange = e => {
      const k = e.target.name; const v = parseFloat(e.target.value);
      const s = S();
      if (isNaN(v)) delete s.targets[k]; else s.targets[k] = v;
      if (!s.targets.kcal) s.targets.kcal = 2000;
      store.save();
    };
    const key = $('#usda-key');
    key.onchange = () => { S().settings.usdaKey = key.value.trim(); store.save(); toast('Key saved'); };
    $('#import-file').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        store.importData(await file.text());
        ensureTargets(); render(); toast('Backup restored');
      } catch (err) { toast(err.message || 'Could not read that file'); }
    };
  }
}

function syncHeight(p) {
  if (p.heightUnit === 'cm') p.heightCm = Math.round((p.heightFt * 12 + (p.heightIn || 0)) * 2.54);
  else { const inches = p.heightCm / 2.54; p.heightFt = Math.floor(inches / 12); p.heightIn = Math.round(inches - p.heightFt * 12); }
}

function convertWeight(p, unit) {
  if (unit === p.weightUnit) return;
  p.weight = unit === 'kg' ? Math.round(p.weight * 0.453592 * 10) / 10 : Math.round(p.weight / 0.453592);
  p.weightUnit = unit;
}

function downloadBackup() {
  const blob = new Blob([store.exportData()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `calorie-tracker-backup-${store.dayKey()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- boot ----------
ensureTargets();
// Older versions could save a food at the amount eaten instead of its serving size. Fix those once.
(function fixSavedFoods() {
  let changed = false;
  for (const f of S().favorites) {
    const it = f.items[0];
    if (f.kind !== 'food' || !it) continue;
    const legacyGrams = !it.per100g && !it.servingNutrients && gramsFromLabel(it.amountLabel);
    const off = legacyGrams ? true : it.servingGrams ? Math.abs((it.grams || 0) * (it.servings || 1) - it.servingGrams) > 0.01 : (it.servings || 1) !== 1 || (it.servingQty || 1) !== 1;
    if (off) { f.items = [{ ...normalizeSaved(it), name: it.name }]; changed = true; }
  }
  const seen = new Set();
  const asFood = S().recents.map(r => ({ ...normalizeSaved(r), name: r.name }));
  if (JSON.stringify(asFood) !== JSON.stringify(S().recents)) { S().recents = asFood; changed = true; }
  const recents = S().recents.filter(r => { const k = r.name.toLowerCase() + '|' + (r.brand || ''); if (seen.has(k)) return false; seen.add(k); return true; });
  if (recents.length !== S().recents.length) { S().recents = recents; changed = true; }
  if (changed) store.save();
})();
$$('.tabbar [data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab));
$('#fab').onclick = () => openAdd(null);
render();

// Day rolls over while the app stays open.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ui.tab === 'today' && !$('#sheets').children.length) render();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // When an update is installed, reload once so the new version shows right away.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded || $('#sheets').children.length) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    // Check for updates whenever the app comes back to the front.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
