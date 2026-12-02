// Builds public/data/katori.json from the Katori Indian food nutrition dataset (CC BY 4.0, getkatori.com/data):
// one entry per dish with its home / restaurant / dhaba versions, each with one countable unit ("katori", "roti",
// "idli" …) and its weight, per-100 g values, and other names people type (MFD's own list, below).
// Usage: node scripts-katori.cjs <katori-indian-food-dataset.csv>
const fs = require('fs'), path = require('path');
const src = process.argv[2];
if (!src) { console.error('Usage: node scripts-katori.cjs <katori-indian-food-dataset.csv>'); process.exit(1); }

// RFC 4180 CSV (quoted fields with commas, CRLF).
function parse(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1) rows.push(row); row = []; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// Other names people type, by dish slug (MFD's own list; Hindi/regional words and spellings).
const ALIASES = {
  roti: ['chapati', 'chapathi', 'phulka', 'fulka'], rice: ['chawal', 'plain rice', 'steamed rice'], 'jeera-rice': ['cumin rice'],
  'chana-masala': ['chole', 'chhole', 'chickpea curry'], 'chole-bhature': ['chhole bhature', 'bhatura'], 'rajma-chawal': ['rajma', 'kidney bean curry'],
  'dal-tadka': ['dal fry', 'daal', 'dal', 'yellow dal'], 'toor-dal': ['arhar dal', 'tuvar dal'], 'moong-dal': ['mung dal'], 'masoor-dal': ['red lentil dal'],
  'urad-dal': ['black gram dal'], 'chana-dal': ['bengal gram dal'], 'dal-makhani': ['maa ki dal'], sambar: ['sambhar'], idli: ['idly'],
  dosa: ['plain dosa', 'dosai'], 'masala-dosa': ['masala dosai'], paratha: ['parantha', 'plain paratha'], 'aloo-paratha': ['aloo parantha', 'potato paratha'],
  'gobi-paratha': ['gobhi paratha'], 'paneer-butter-masala': ['paneer makhani', 'butter paneer'], 'palak-paneer': ['saag paneer'],
  'chicken-curry': ['murgh curry'], 'butter-chicken': ['murgh makhani'], 'chicken-tikka': ['tikka'], 'tandoori-chicken': ['tandoori'],
  chai: ['tea', 'masala chai', 'milk tea'], lassi: ['mango lassi', 'sweet lassi'], pakora: ['pakoda', 'bhajji', 'bhaji'], 'pani-puri': ['golgappa', 'puchka', 'gol gappa'],
  poppadom: ['papad', 'papadum'], ladoo: ['laddu', 'laddoo', 'besan ladoo'], 'gulab-jamun': ['gulabjamun'], 'gajar-halwa': ['gajar ka halwa', 'carrot halwa'],
  'kaju-katli': ['kaju barfi'], barfi: ['burfi'], upma: ['uppittu'], poha: ['aval', 'pohe'], 'soya-chaap': ['soya chap'],
};

/** "2 medium idli (100 g)" → { label: 'idli', grams: 50 }; "1 plate (2 bhature, 1 katori chole, 308 g)" → plate, 308. */
function unitOf(serving, grams) {
  const words = serving.replace(/\(.*\)/, '').trim();
  const m = /^(\d+(?:\.\d+)?)\s+(.*)$/.exec(words);
  const count = m ? Number(m[1]) : 1;
  let label = (m ? m[2] : words).replace(/^(medium|small|large)\s+/, '').replace(/\s+(of|with)\s+.*$/, '').trim();
  label = label.replace(/\b(idli|samosa|pakora|roti|naan|dosa|paratha|poppadom|piece)s?\b/, '$1');
  return { label, grams: Math.round((grams / count) * 10) / 10, count };
}

const rows = parse(fs.readFileSync(src, 'utf8'));
const bySlug = new Map();
for (const r of rows) {
  const d = bySlug.get(r.slug) ?? { slug: r.slug, name: r.dish, family: r.family, aliases: ALIASES[r.slug] ?? [], url: r.url, versions: {} };
  const g = Number(r.serving_g), u = unitOf(r.serving, g);
  d.versions[r.preparation] = {
    serving: r.serving, unit: u.label, unitGrams: u.grams, servingG: g, servingMl: r.serving_ml ? Number(r.serving_ml) : null,
    kcal100: Number(r.kcal_per_100g), protein100: Number(r.protein_g_per_100g), carbs100: Number(r.carbs_g_per_100g), fat100: Number(r.fat_g_per_100g),
    confidence: r.confidence,
  };
  bySlug.set(r.slug, d);
}
for (const slug of Object.keys(ALIASES)) if (!bySlug.has(slug)) console.warn(`alias for unknown dish: ${slug}`);
const version = rows.map((r) => r.updated).sort().pop();
const out = {
  source: 'Katori Indian food nutrition dataset', version, licence: 'CC BY 4.0', url: 'https://getkatori.com/data',
  credit: 'Data: Katori Indian food nutrition dataset, getkatori.com/data (CC BY 4.0)',
  note: 'Recipe estimates from USDA FoodData Central ingredient values, not lab measurements. Other names (aliases) and single units are MFD\'s.',
  dishes: [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name)),
};
const dest = path.join(__dirname, 'public/data/katori.json');
fs.writeFileSync(dest, JSON.stringify(out) + '\n');
console.log(`${out.dishes.length} dishes, ${rows.length} versions, version ${version} → ${path.relative(process.cwd(), dest)} (${fs.statSync(dest).size} bytes)`);
