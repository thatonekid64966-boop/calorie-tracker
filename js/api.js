// Food lookups: USDA FoodData Central (whole foods, detailed vitamins and minerals)
// and Open Food Facts (packaged foods and barcodes). Both are free.
import { NUTRIENTS } from './nutrients.js';

const USDA = 'https://api.nal.usda.gov/fdc/v1';
const OFF = 'https://world.openfoodfacts.org';

// A "food" here: { id, name, brand, source, per100g: {nutrients}, portions: [{label, grams}] }

export class LookupError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

async function getJSON(url, opts) {
  let res;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    throw new LookupError('Could not reach the food database. Check your internet connection.', 'network');
  }
  if (res.status === 429) throw new LookupError('rate', 'rate');
  if (res.status === 403) throw new LookupError('key', 'key');
  if (res.status === 404) return null;
  if (!res.ok) throw new LookupError(`The food database returned an error (${res.status}). Try again in a moment.`, 'http');
  return res.json();
}

// ---------- USDA ----------
function usdaNutrients(list) {
  const byNum = {};
  for (const fn of list || []) {
    const num = String(fn.nutrientNumber ?? fn.nutrient?.number ?? '');
    const val = fn.value ?? fn.amount;
    if (num && val != null) byNum[num] = { value: val, unit: (fn.unitName ?? fn.nutrient?.unitName ?? '').toLowerCase() };
  }
  const out = {};
  for (const n of NUTRIENTS) {
    for (const num of n.usda) {
      const hit = byNum[num];
      if (!hit) continue;
      let v = hit.value;
      if (n.key === 'kcal' && hit.unit === 'kj') v = v / 4.184;
      out[n.key] = v;
      break;
    }
  }
  if (out.kcal == null && byNum['268']) out.kcal = byNum['268'].value / 4.184;
  return out;
}

function titleCase(s) {
  if (!s) return s;
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function usdaFood(f) {
  const portions = [];
  for (const m of f.foodMeasures || []) {
    if (m.gramWeight > 0 && m.disseminationText && m.disseminationText !== 'Quantity not specified') {
      portions.push({ label: m.disseminationText, grams: m.gramWeight });
    }
  }
  for (const p of f.foodPortions || []) {
    if (p.gramWeight > 0) {
      const label = [p.amount && p.amount !== 1 ? p.amount : '', p.portionDescription || p.modifier || p.measureUnit?.name].filter(Boolean).join(' ').trim();
      if (label && label !== 'undetermined') portions.push({ label, grams: p.gramWeight });
    }
  }
  if (f.servingSize && /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit || '')) {
    const label = f.householdServingFullText ? `${f.householdServingFullText} (${Math.round(f.servingSize)} ${f.servingSizeUnit.toLowerCase().startsWith('m') ? 'ml' : 'g'})` : `1 serving (${Math.round(f.servingSize)} g)`;
    portions.unshift({ label, grams: f.servingSize });
  }
  return {
    id: 'usda:' + f.fdcId,
    name: titleCase(f.description),
    brand: f.brandName || f.brandOwner || '',
    source: f.dataType === 'Branded' ? 'USDA (branded)' : 'USDA',
    per100g: usdaNutrients(f.foodNutrients),
    portions: dedupePortions(portions),
  };
}

function dedupePortions(list) {
  const seen = new Set();
  return list.filter(p => {
    const k = p.label.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 8);
}

export async function searchUSDA(query, apiKey, { branded = false } = {}) {
  const params = new URLSearchParams({
    query,
    pageSize: '25',
    api_key: apiKey || 'DEMO_KEY',
  });
  const types = branded ? ['Branded'] : ['Foundation', 'SR Legacy', 'Survey (FNDDS)'];
  types.forEach(t => params.append('dataType', t));
  const data = await getJSON(`${USDA}/foods/search?${params}`);
  return (data?.foods || []).map(usdaFood).filter(f => f.per100g.kcal != null);
}

// ---------- Open Food Facts ----------
const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,nutriments,serving_size,serving_quantity,quantity';

function offFood(p) {
  if (!p) return null;
  const nm = p.nutriments || {};
  const per100g = {};
  for (const n of NUTRIENTS) {
    let v = nm[`${n.off}_100g`];
    if (v == null || v === '') continue;
    v = Number(v);
    if (isNaN(v)) continue;
    per100g[n.key] = n.key === 'kcal' ? v : v * n.offScale;
  }
  if (per100g.kcal == null && nm['energy_100g'] != null) {
    const unit = String(nm['energy_unit'] || 'kJ').toLowerCase();
    per100g.kcal = unit === 'kcal' ? Number(nm['energy_100g']) : Number(nm['energy_100g']) / 4.184;
  }
  if (per100g.sodium == null && nm['salt_100g'] != null) per100g.sodium = Number(nm['salt_100g']) * 400;
  const portions = [];
  const sq = Number(p.serving_quantity);
  if (sq > 0) portions.push({ label: p.serving_size ? `1 serving (${p.serving_size})` : `1 serving (${sq} g)`, grams: sq });
  const name = p.product_name_en || p.product_name || p.generic_name || 'Unnamed product';
  return {
    id: 'off:' + p.code,
    barcode: p.code,
    name,
    brand: (p.brands || '').split(',')[0].trim(),
    source: 'Open Food Facts',
    per100g,
    portions,
    packageSize: p.quantity || '',
  };
}

export async function searchOFF(query) {
  const params = new URLSearchParams({
    search_terms: query,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '25',
    sort_by: 'unique_scans_n',
    fields: OFF_FIELDS,
  });
  const data = await getJSON(`${OFF}/cgi/search.pl?${params}`);
  return (data?.products || []).map(offFood).filter(f => f && f.per100g.kcal != null);
}

export async function lookupBarcode(code) {
  const clean = String(code).replace(/\D/g, '');
  const tries = [clean];
  // UPC-A (12 digits) is often stored as EAN-13 with a leading 0, and vice versa.
  if (clean.length === 12) tries.push('0' + clean);
  if (clean.length === 13 && clean.startsWith('0')) tries.push(clean.slice(1));
  for (const c of tries) {
    const data = await getJSON(`${OFF}/api/v2/product/${c}.json?fields=${OFF_FIELDS}`);
    if (data && data.status === 1 && data.product) {
      return offFood({ ...data.product, code: data.product.code || c });
    }
  }
  return null;
}
