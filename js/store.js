// All data lives in this phone's browser storage (localStorage). Nothing is sent anywhere.
const KEY = 'calorieTracker.v1';

const DEFAULT_STATE = {
  version: 1,
  profile: {
    sex: 'male', age: 30,
    heightUnit: 'in', heightFt: 5, heightIn: 10, heightCm: 178,
    weightUnit: 'lb', weight: 170,
    activity: 'light', goal: 'maintain',
    split: { protein: 30, carbs: 40, fat: 30 },
  },
  targets: null, // filled on first run from the profile
  targetsMode: 'calculated', // or 'manual'
  log: {}, // { 'YYYY-MM-DD': [entry] }
  favorites: [], // [{ id, kind: 'food'|'meal', name, items: [item], createdAt }]
  recents: [], // [item] most recent first
  settings: { usdaKey: '' },
};

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return { ...structuredClone(DEFAULT_STATE), ...parsed, settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) } };
  } catch (e) {
    console.error('Could not read saved data', e);
    return structuredClone(DEFAULT_STATE);
  }
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach(fn => fn(state));
}

export function getState() { return state; }
export function onChange(fn) { listeners.add(fn); }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDay(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

// An "item" is a food with its nutrients already multiplied out for the amount eaten:
// { name, brand?, amountLabel, nutrients: {kcal, protein, ...}, source }
// `recent` is the food itself at its normal serving, which is what Recent should remember
// (not the amount eaten this time).
export function addEntry(day, meal, item, recent = item) {
  const entry = { id: uid(), meal, time: Date.now(), ...structuredClone(item) };
  (state.log[day] ||= []).push(entry);
  pushRecent(recent);
  save();
  return entry;
}

export function updateEntry(day, id, patch) {
  const list = state.log[day] || [];
  const e = list.find(x => x.id === id);
  if (e) Object.assign(e, patch);
  save();
}

export function removeEntry(day, id) {
  state.log[day] = (state.log[day] || []).filter(x => x.id !== id);
  if (!state.log[day].length) delete state.log[day];
  save();
}

function pushRecent(item) {
  // One entry per food, whatever amount was eaten.
  const sig = item.name.toLowerCase() + '|' + (item.brand || '');
  state.recents = [structuredClone(item), ...state.recents.filter(r => r.name.toLowerCase() + '|' + (r.brand || '') !== sig)].slice(0, 30);
}

export function addFavorite(fav) {
  state.favorites.unshift({ id: uid(), createdAt: Date.now(), ...structuredClone(fav) });
  save();
}

export function removeFavorite(id) {
  state.favorites = state.favorites.filter(f => f.id !== id);
  save();
}

export function isFavoriteFood(item) {
  return state.favorites.some(f => f.kind === 'food' && f.items[0]?.name === item.name && (f.items[0]?.brand || '') === (item.brand || ''));
}

// A food typed in by hand replaces an older saved one with the same name.
export function saveTypedFood(item) {
  const i = state.favorites.findIndex(f => f.kind === 'food' && f.items[0]?.source === 'Typed in' && f.name.toLowerCase() === item.name.toLowerCase());
  const fav = { id: i >= 0 ? state.favorites[i].id : uid(), createdAt: Date.now(), kind: 'food', name: item.name, items: [structuredClone(item)] };
  if (i >= 0) state.favorites.splice(i, 1);
  state.favorites.unshift(fav);
  save();
}

// Replace a food's saved details (e.g. a new serving size) in Saved foods and Recent.
export function updateFoodEverywhere(name, brand, item) {
  const same = x => x && x.name?.toLowerCase() === name.toLowerCase() && (x.brand || '') === (brand || '');
  let found = false;
  for (const f of state.favorites) {
    if (f.kind === 'food' && same(f.items[0])) { f.items = [{ ...structuredClone(item), name: f.items[0].name }]; found = true; }
  }
  state.recents = state.recents.map(r => (same(r) ? structuredClone(item) : r));
  save();
  return found;
}

export function exportData() {
  return JSON.stringify(state, null, 2);
}

export function importData(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.log) throw new Error('This does not look like a calorie tracker backup.');
  state = { ...structuredClone(DEFAULT_STATE), ...parsed };
  save();
}

export function resetAll() {
  state = structuredClone(DEFAULT_STATE);
  save();
}
