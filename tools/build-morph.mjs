// Builds the offline word-card data from PoliMorf (BSD 2-clause, zil.ipipan.waw.pl/PoliMorf):
// for every word form that occurs in the app's content — its lemma, grammatical tags and
// the lemma's inflection table. Output: public/content/morph.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';

const ROOT = path.resolve(import.meta.dirname, '..');
const DICT = path.join(ROOT, '.cache/morph/PoliMorf-0.6.7.tab.gz');
const CONTENT = path.join(ROOT, 'public/content');

const CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'loc', 'voc'];
const WORD = /\p{L}+(?:[-’']\p{L}+)*/gu;

// ---- 1. every word form used in the content -------------------------------------------
const tokens = new Map(); // form as written -> count
function addText(s) {
  for (const m of String(s).matchAll(WORD)) tokens.set(m[0], (tokens.get(m[0]) || 0) + 1);
}
function walkJson(v, key) {
  if (typeof v === 'string') {
    if (key === 'src' || key === 'img' || key === 'audio' || key === 'avatar' || key === 'id' || key === 'a' || key === 'g' || key === 't' || key === 'type' || key === 'uk' || key === 'k') return;
    addText(v);
  } else if (Array.isArray(v)) v.forEach((x) => walkJson(x, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkJson(x, k);
}
for (const f of fs.readdirSync(CONTENT)) {
  if (/^lesson-\d+\.json$/.test(f) || f === 'situations.json' || f === 'phonetics.json') walkJson(JSON.parse(fs.readFileSync(path.join(CONTENT, f), 'utf8')));
}
// the everyday situations: phrases, dialogues and key words
const sitDir = path.join(CONTENT, 'situations');
if (fs.existsSync(sitDir)) for (const f of fs.readdirSync(sitDir)) {
  if (f.endsWith('.json')) walkJson(JSON.parse(fs.readFileSync(path.join(sitDir, f), 'utf8')));
}
// Polish fragments inside the Ukrainian notes ({{…}}) and the lesson vocabularies
const ukDir = path.join(CONTENT, 'uk');
if (fs.existsSync(ukDir)) for (const f of fs.readdirSync(ukDir)) {
  if (!/^lesson-\d+\.json$/.test(f)) continue;
  let uk; try { uk = JSON.parse(fs.readFileSync(path.join(ukDir, f), 'utf8')); } catch { continue; }
  const txt = JSON.stringify(uk);
  for (const m of txt.matchAll(/\{\{(.+?)\}\}/g)) addText(m[1]);
  for (const w of uk.vocab || []) addText(w.pl || '');
}
const wanted = new Set();
for (const t of tokens.keys()) { wanted.add(t); wanted.add(t.toLowerCase()); }
// past-tense forms are stored without the personal ending (robił + em): look those up too
const AGLT = [['śmy', 'pl:pri'], ['ście', 'pl:sec'], ['em', 'sg:pri'], ['eś', 'sg:sec'], ['m', 'sg:pri'], ['ś', 'sg:sec']];
const aglt = new Map(); // full form -> [{base, person}]
for (const t of [...wanted]) {
  const low = t.toLowerCase();
  for (const [end, person] of AGLT) {
    if (!low.endsWith(end) || low.length - end.length < 2) continue;
    const base = low.slice(0, -end.length);
    wanted.add(base);
    if (!aglt.has(low)) aglt.set(low, []);
    aglt.get(low).push({ base, person });
  }
  // conditional: robiłbym, chciałabym, mogłaby
  const cond = /^(.+?)(bym|byś|by|byśmy|byście)$/.exec(low);
  if (cond && cond[1].length > 2) {
    wanted.add(cond[1]);
    if (!aglt.has(low)) aglt.set(low, []);
    aglt.get(low).push({ base: cond[1], person: 'cond:' + cond[2] });
  }
}
console.log(`${tokens.size} distinct word forms in content`);

// ---- 2. pass one: analyses of those forms ----------------------------------------------
const VERB = new Set(['fin', 'praet', 'inf', 'impt', 'bedzie', 'imps', 'ger', 'pact', 'ppas', 'pcon', 'pant', 'winien', 'pred']);
const posClass = (pos) => (VERB.has(pos) ? 'verb' : pos === 'depr' ? 'subst' : pos === 'adja' || pos === 'adjp' || pos === 'adjc' ? 'adj' : pos);
function lemmaKey(lemma, tag) {
  const parts = tag.split(':');
  const cls = posClass(parts[0]);
  let extra = '';
  if (cls === 'subst') extra = parts[3] || '';
  return `${lemma}|${cls}|${extra}`;
}
async function scan(onLine) {
  const rl = readline.createInterface({ input: fs.createReadStream(DICT).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    const i = line.indexOf('\t');
    if (i < 0) continue;
    onLine(line, i);
  }
}
const analyses = new Map(); // form -> [{key, tag, kind}]
const lemmaKeys = new Set();
await scan((line, i) => {
  const form = line.slice(0, i);
  if (!wanted.has(form)) return;
  const [, lemma, tag, kind] = line.split('\t');
  if (!tag || tag.startsWith('aglt') || tag === 'xxx' || tag.startsWith('brev')) return;
  const key = lemmaKey(lemma, tag);
  if (!analyses.has(form)) analyses.set(form, []);
  analyses.get(form).push({ key, tag, kind: kind || '' });
  lemmaKeys.add(key);
});
console.log(`${analyses.size} forms found, ${lemmaKeys.size} lemma entries`);

// ---- 3. pass two: full paradigms of those lemmas ---------------------------------------
const paradigms = new Map(); // key -> [{form, tag}]
await scan((line) => {
  const [form, lemma, tag] = line.split('\t');
  if (!tag) return;
  const key = lemmaKey(lemma, tag);
  if (!lemmaKeys.has(key)) return;
  if (!paradigms.has(key)) paradigms.set(key, []);
  paradigms.get(key).push({ form, tag });
});

const uniq = (a) => [...new Set(a)];
const cell = (set) => uniq(set).slice(0, 3).join(' / ');
function nounTable(rows) {
  const t = { sg: CASES.map(() => []), pl: CASES.map(() => []) };
  for (const { form, tag } of rows) {
    const p = tag.split(':');
    if (p[0] !== 'subst') continue;
    for (const c of p[2].split('.')) { const ci = CASES.indexOf(c); if (ci >= 0 && t[p[1]]) t[p[1]][ci].push(form); }
  }
  const out = {};
  for (const n of ['sg', 'pl']) if (t[n].some((x) => x.length)) out[n] = t[n].map(cell);
  return out;
}
function genderCols(numberTag, genders, pos) {
  const cols = new Set();
  if (genders === '_') return new Set(numberTag === 'sg' ? ['ma', 'mi', 'f', 'n'] : ['pv', 'pn']);
  for (const g of genders.split('.')) {
    if (pos === 'num') {
      // numerals agree in gender only: virile / other masculine and neuter / feminine
      if (g === 'm1') cols.add('pv'); else if (g === 'm2' || g === 'm3' || g === 'n2') cols.add('mi'); else if (g === 'f') cols.add('f');
    } else if (numberTag === 'sg') cols.add(g === 'm1' || g === 'm2' ? 'ma' : g === 'm3' ? 'mi' : g === 'f' ? 'f' : 'n');
    else cols.add(g === 'm1' || g === 'p1' ? 'pv' : 'pn');
  }
  return cols;
}
function adjTable(rows, pos) {
  const t = {};
  let com = '', sup = '';
  for (const { form, tag } of rows) {
    const p = tag.split(':');
    if (p[0] !== pos) continue;
    let number, cases, genders;
    if (pos === 'adj') {
      [, number, cases, genders] = p;
      const deg = p[4];
      if (deg === 'com') { if (number === 'sg' && cases.split('.').includes('nom') && genders.includes('m1')) com = form; continue; }
      if (deg === 'sup') { if (number === 'sg' && cases.split('.').includes('nom') && genders.includes('m1')) sup = form; continue; }
    } else if (pos === 'ppron3') [, number, cases, genders] = p;
    else if (pos === 'num') [, number, cases, genders] = p;
    else continue;
    if (!cases || !genders) continue;
    if (pos === 'num' && (p[4] || '') === 'rec' && !genders.includes('m1')) continue; // collective numerals
    for (const col of genderCols(number, genders, pos)) {
      t[col] = t[col] || CASES.map(() => []);
      for (const c of cases.split('.')) { const ci = CASES.indexOf(c); if (ci >= 0) t[col][ci].push(form); }
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(t)) out[k] = v.map(cell);
  if (com) out.com = com;
  if (sup) out.sup = sup;
  return out;
}
const PERS = ['sg:pri', 'sg:sec', 'sg:ter', 'pl:pri', 'pl:sec', 'pl:ter'];
function verbTable(rows) {
  const out = {};
  const pres = PERS.map(() => []), fut = PERS.map(() => []);
  const past = { m: [], f: [], n: [], pv: [], pn: [] };
  const imp = [[], []];
  for (const { form, tag } of rows) {
    const p = tag.split(':');
    if (p[0] === 'inf') { out.inf = form; out.asp = p[1]; }
    else if (p[0] === 'fin') { const i = PERS.indexOf(`${p[1]}:${p[2]}`); if (i >= 0) pres[i].push(form); out.asp = out.asp || p[3]; }
    else if (p[0] === 'bedzie') { const i = PERS.indexOf(`${p[1]}:${p[2]}`); if (i >= 0) fut[i].push(form); }
    else if (p[0] === 'praet') {
      if (p[4] === 'agl') { if (p[1] === 'sg' && p[2].split('.').includes('m1')) out.agl = form; continue; } // stem used before endings: mogł-em, niosł-em
      const g = p[2].split('.');
      if (p[1] === 'sg') { if (g.includes('m1')) past.m.push(form); if (g.includes('f')) past.f.push(form); if (g.some((x) => x.startsWith('n'))) past.n.push(form); }
      else { if (g.includes('m1')) past.pv.push(form); if (g.includes('f') || g.includes('m3')) past.pn.push(form); }
    } else if (p[0] === 'impt') { if (p[1] === 'sg' && p[2] === 'sec') imp[0].push(form); if (p[1] === 'pl' && p[2] === 'sec') imp[1].push(form); }
  }
  if (pres.some((x) => x.length)) out.pres = pres.map(cell);
  if (fut.some((x) => x.length)) out.fut = fut.map(cell);
  if (Object.values(past).some((x) => x.length)) out.past = [past.m, past.f, past.n, past.pv, past.pn].map(cell);
  if (imp.some((x) => x.length)) out.imp = imp.map(cell);
  return out;
}
function pronounTable(rows) {
  const t = CASES.map(() => []);
  for (const { form, tag } of rows) {
    const p = tag.split(':');
    const cases = p[0] === 'siebie' ? p[1] : p[2];
    if (!cases) continue;
    for (const c of cases.split('.')) { const ci = CASES.indexOf(c); if (ci >= 0) t[ci].push(form); }
  }
  return { c: t.map((x) => uniq(x).slice(0, 4).join(' / ')) };
}

// ---- 4. assemble ------------------------------------------------------------------------
const lemmaList = [];
const lemmaIndex = new Map();
function lemmaId(key) {
  if (lemmaIndex.has(key)) return lemmaIndex.get(key);
  const [lemmaRaw, cls, extra] = key.split('|');
  const lemma = lemmaRaw.replace(/:[a-z0-9]+$/i, '');
  const rows = paradigms.get(key) || [];
  const e = { l: lemma, p: cls };
  if (cls === 'subst') { e.g = extra; Object.assign(e, { f: nounTable(rows) }); }
  else if (cls === 'adj') e.f = adjTable(rows, 'adj');
  else if (cls === 'ppron3') e.f = adjTable(rows, 'ppron3');
  else if (cls === 'num') e.f = adjTable(rows, 'num');
  else if (cls === 'verb') e.f = verbTable(rows);
  else if (cls === 'ppron12' || cls === 'siebie') e.f = pronounTable(rows);
  else if (cls === 'prep') e.c = uniq(rows.flatMap((r) => (r.tag.split(':')[1] || '').split('.'))).filter((c) => CASES.includes(c));
  else if (cls === 'adv') {
    const com = rows.find((r) => r.tag === 'adv:com'), sup = rows.find((r) => r.tag === 'adv:sup');
    if (com || sup) e.f = { com: com?.form || '', sup: sup?.form || '' };
  }
  const id = lemmaList.push(e) - 1;
  lemmaIndex.set(key, id);
  return id;
}

// how often a lemma is the only reading of a token — used to rank ambiguous readings
const weight = new Map();
for (const [form, list] of analyses) {
  const keys = uniq(list.map((a) => a.key));
  if (keys.length === 1) weight.set(keys[0], (weight.get(keys[0]) || 0) + (tokens.get(form) || 1));
}
const CLASS_RANK = { verb: 3, subst: 3, adj: 2, prep: 4, conj: 4, ppron12: 4, ppron3: 4, adv: 2, qub: 1, num: 2 };
function rank(a) {
  let r = (weight.get(a.key) || 0) + (CLASS_RANK[a.key.split('|')[1]] || 0);
  if (a.kind && a.kind !== 'pospolita') r -= 50; // names
  if (/^(ger|pact|ppas|depr|burk|interj|pcon|pant|imps)/.test(a.tag)) r -= 20;
  return r;
}
const forms = {};
function entries(form) {
  const list = analyses.get(form);
  if (!list) return [];
  // merge tags per lemma
  const by = new Map();
  for (const a of list) {
    if (!by.has(a.key)) by.set(a.key, { key: a.key, tags: [], r: rank(a) });
    const e = by.get(a.key);
    e.tags.push(a.tag);
    e.r = Math.max(e.r, rank(a));
  }
  return [...by.values()].sort((x, y) => y.r - x.r).slice(0, 4).map((e) => [lemmaId(e.key), uniq(e.tags).slice(0, 6).join('|')]);
}
let missing = [];
for (const t of tokens.keys()) {
  const low = t.toLowerCase();
  if (forms[low]) continue;
  let res = entries(low);
  if (!res.length && t !== low) res = entries(t);
  if (t !== low && analyses.has(t) && analyses.has(low)) {
    // capitalised word that is also a name: keep both, common reading first
    const extra = entries(t).filter((e) => !res.some((r) => r[0] === e[0]));
    res = [...res, ...extra].slice(0, 4);
  }
  if (!res.length && aglt.has(low)) {
    for (const { base, person } of aglt.get(low)) {
      const baseList = (analyses.get(base) || []).filter((a) => a.tag.startsWith('praet'));
      for (const a of baseList) res.push([lemmaId(a.key), `${a.tag}+${person}`]);
      if (res.length) break;
    }
    res = res.slice(0, 3);
  }
  if (res.length) forms[low] = res; else missing.push(t);
}
missing = missing.filter((m) => m.length > 1);
fs.writeFileSync(path.join(CONTENT, 'morph.json'), JSON.stringify({ lemmas: lemmaList, forms }));
fs.writeFileSync(path.join(ROOT, '.cache/morph/missing.txt'), missing.join('\n'));
const size = fs.statSync(path.join(CONTENT, 'morph.json')).size;
console.log(`morph.json: ${Object.keys(forms).length} forms, ${lemmaList.length} lemmas, ${(size / 1024).toFixed(0)} KB; ${missing.length} forms without analysis`);
console.log('sample missing:', missing.slice(0, 60).join(', '));
