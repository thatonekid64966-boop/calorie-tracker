// Every nutrient the app knows about.
// key: internal name. usda: USDA FoodData Central nutrient numbers (first match wins).
// off: Open Food Facts nutriment key (values there are in grams per 100 g, except energy).
// offScale: multiply the OFF gram value by this to get our unit.
export const NUTRIENTS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', group: 'main', usda: ['208', '958', '957'], off: 'energy-kcal', offScale: 1 },
  { key: 'protein', label: 'Protein', unit: 'g', group: 'main', usda: ['203'], off: 'proteins', offScale: 1 },
  { key: 'carbs', label: 'Carbs', unit: 'g', group: 'main', usda: ['205'], off: 'carbohydrates', offScale: 1 },
  { key: 'fat', label: 'Fat', unit: 'g', group: 'main', usda: ['204'], off: 'fat', offScale: 1 },

  { key: 'fiber', label: 'Fiber', unit: 'g', group: 'detail', usda: ['291'], off: 'fiber', offScale: 1 },
  { key: 'sugar', label: 'Sugar', unit: 'g', group: 'detail', usda: ['269'], off: 'sugars', offScale: 1, limit: true },
  { key: 'addedSugar', label: 'Added sugar', unit: 'g', group: 'detail', usda: ['539'], off: 'added-sugars', offScale: 1, limit: true },
  { key: 'satFat', label: 'Saturated fat', unit: 'g', group: 'detail', usda: ['606'], off: 'saturated-fat', offScale: 1, limit: true },
  { key: 'transFat', label: 'Trans fat', unit: 'g', group: 'detail', usda: ['605'], off: 'trans-fat', offScale: 1, limit: true },
  { key: 'cholesterol', label: 'Cholesterol', unit: 'mg', group: 'detail', usda: ['601'], off: 'cholesterol', offScale: 1000, limit: true },
  { key: 'sodium', label: 'Sodium', unit: 'mg', group: 'detail', usda: ['307'], off: 'sodium', offScale: 1000, limit: true },

  { key: 'vitA', label: 'Vitamin A', unit: 'µg', group: 'vitamin', usda: ['320'], off: 'vitamin-a', offScale: 1e6 },
  { key: 'vitC', label: 'Vitamin C', unit: 'mg', group: 'vitamin', usda: ['401'], off: 'vitamin-c', offScale: 1000 },
  { key: 'vitD', label: 'Vitamin D', unit: 'µg', group: 'vitamin', usda: ['328'], off: 'vitamin-d', offScale: 1e6 },
  { key: 'vitE', label: 'Vitamin E', unit: 'mg', group: 'vitamin', usda: ['323'], off: 'vitamin-e', offScale: 1000 },
  { key: 'vitK', label: 'Vitamin K', unit: 'µg', group: 'vitamin', usda: ['430'], off: 'vitamin-k', offScale: 1e6 },
  { key: 'thiamin', label: 'Thiamin (B1)', unit: 'mg', group: 'vitamin', usda: ['404'], off: 'vitamin-b1', offScale: 1000 },
  { key: 'riboflavin', label: 'Riboflavin (B2)', unit: 'mg', group: 'vitamin', usda: ['405'], off: 'vitamin-b2', offScale: 1000 },
  { key: 'niacin', label: 'Niacin (B3)', unit: 'mg', group: 'vitamin', usda: ['406'], off: 'vitamin-pp', offScale: 1000 },
  { key: 'vitB6', label: 'Vitamin B6', unit: 'mg', group: 'vitamin', usda: ['415'], off: 'vitamin-b6', offScale: 1000 },
  { key: 'folate', label: 'Folate', unit: 'µg', group: 'vitamin', usda: ['435', '417'], off: 'vitamin-b9', offScale: 1e6 },
  { key: 'vitB12', label: 'Vitamin B12', unit: 'µg', group: 'vitamin', usda: ['418'], off: 'vitamin-b12', offScale: 1e6 },

  { key: 'calcium', label: 'Calcium', unit: 'mg', group: 'mineral', usda: ['301'], off: 'calcium', offScale: 1000 },
  { key: 'iron', label: 'Iron', unit: 'mg', group: 'mineral', usda: ['303'], off: 'iron', offScale: 1000 },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg', group: 'mineral', usda: ['304'], off: 'magnesium', offScale: 1000 },
  { key: 'phosphorus', label: 'Phosphorus', unit: 'mg', group: 'mineral', usda: ['305'], off: 'phosphorus', offScale: 1000 },
  { key: 'potassium', label: 'Potassium', unit: 'mg', group: 'mineral', usda: ['306'], off: 'potassium', offScale: 1000 },
  { key: 'zinc', label: 'Zinc', unit: 'mg', group: 'mineral', usda: ['309'], off: 'zinc', offScale: 1000 },
  { key: 'selenium', label: 'Selenium', unit: 'µg', group: 'mineral', usda: ['317'], off: 'selenium', offScale: 1e6 },
];

export const BY_KEY = Object.fromEntries(NUTRIENTS.map(n => [n.key, n]));

export const GROUPS = [
  { id: 'detail', label: 'Fiber, sugar, fats & sodium' },
  { id: 'vitamin', label: 'Vitamins' },
  { id: 'mineral', label: 'Minerals' },
];

// Daily values for adults (US Dietary Reference Intakes, ages 19+).
export function recommendedMicros(sex, age) {
  const m = sex === 'male';
  const over50 = age > 50;
  return {
    fiber: null, // set from calories
    sugar: 50,
    addedSugar: 50,
    satFat: null, // set from calories
    transFat: 2,
    cholesterol: 300,
    sodium: 2300,
    vitA: m ? 900 : 700,
    vitC: m ? 90 : 75,
    vitD: age > 70 ? 20 : 15,
    vitE: 15,
    vitK: m ? 120 : 90,
    thiamin: m ? 1.2 : 1.1,
    riboflavin: m ? 1.3 : 1.1,
    niacin: m ? 16 : 14,
    vitB6: over50 ? (m ? 1.7 : 1.5) : 1.3,
    folate: 400,
    vitB12: 2.4,
    calcium: (m ? age > 70 : over50) ? 1200 : 1000,
    iron: m || over50 ? 8 : 18,
    magnesium: m ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    phosphorus: 700,
    potassium: m ? 3400 : 2600,
    zinc: m ? 11 : 8,
    selenium: 55,
  };
}

export const ACTIVITY = [
  { id: 'sedentary', label: 'Sedentary (little or no exercise)', factor: 1.2 },
  { id: 'light', label: 'Lightly active (1 to 3 days a week)', factor: 1.375 },
  { id: 'moderate', label: 'Moderately active (3 to 5 days a week)', factor: 1.55 },
  { id: 'very', label: 'Very active (6 to 7 days a week)', factor: 1.725 },
  { id: 'extra', label: 'Extra active (hard training or physical job)', factor: 1.9 },
];

export const GOALS = [
  { id: 'lose2', label: 'Lose about 1 lb a week', delta: -500 },
  { id: 'lose1', label: 'Lose about 0.5 lb a week', delta: -250 },
  { id: 'maintain', label: 'Maintain weight', delta: 0 },
  { id: 'gain1', label: 'Gain about 0.5 lb a week', delta: 250 },
  { id: 'gain2', label: 'Gain about 1 lb a week', delta: 500 },
];

// Mifflin-St Jeor resting energy, times activity, plus goal adjustment.
export function calculateTargets(p) {
  const kg = p.weightUnit === 'lb' ? p.weight * 0.453592 : p.weight;
  const cm = p.heightUnit === 'in' ? (p.heightFt * 12 + (p.heightIn || 0)) * 2.54 : p.heightCm;
  const bmr = 10 * kg + 6.25 * cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const act = ACTIVITY.find(a => a.id === p.activity) || ACTIVITY[0];
  const goal = GOALS.find(g => g.id === p.goal) || GOALS[2];
  const tdee = bmr * act.factor;
  const floor = p.sex === 'male' ? 1500 : 1200;
  const kcal = Math.round(Math.max(floor, tdee + goal.delta) / 10) * 10;
  const split = p.split || { protein: 30, carbs: 40, fat: 30 };
  const t = {
    kcal,
    protein: Math.round((kcal * split.protein) / 100 / 4),
    carbs: Math.round((kcal * split.carbs) / 100 / 4),
    fat: Math.round((kcal * split.fat) / 100 / 9),
    ...recommendedMicros(p.sex, p.age),
  };
  t.fiber = Math.round((kcal / 1000) * 14);
  t.satFat = Math.round((kcal * 0.1) / 9);
  return { targets: t, bmr: Math.round(bmr), tdee: Math.round(tdee) };
}

export function emptyNutrients() {
  return {};
}

export function addNutrients(a, b, factor = 1) {
  const out = { ...a };
  for (const k in b) {
    if (b[k] == null || isNaN(b[k])) continue;
    out[k] = (out[k] || 0) + b[k] * factor;
  }
  return out;
}

export function scaleNutrients(n, factor) {
  const out = {};
  for (const k in n) if (n[k] != null && !isNaN(n[k])) out[k] = n[k] * factor;
  return out;
}

export function fmt(value, unit) {
  if (value == null || isNaN(value)) return '–';
  let v;
  if (unit === 'kcal' || value >= 100) v = Math.round(value).toLocaleString();
  else if (value >= 10) v = (Math.round(value * 10) / 10).toString();
  else v = (Math.round(value * 100) / 100).toString();
  return v;
}
