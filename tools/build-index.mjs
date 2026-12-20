// Index of recorded words and pictures found in the course: label -> audio file / image.
// Used by the word card, the review cards and the pronunciation trainer.
// Output: public/content/index.json
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT = path.join(ROOT, 'public/content');
const text = (nodes) => {
  let s = '';
  const walk = (n) => { if (n.t === 'tx') s += n.v; for (const k of ['c']) if (Array.isArray(n[k])) n[k].forEach(walk); };
  (nodes || []).forEach(walk);
  return s.replace(/\s+/g, ' ').trim();
};
const audio = {}, pics = {}, where = {};
const key = (s) => s.toLowerCase().replace(/[.!?…]+$/, '').trim();
for (let n = 1; n <= 16; n++) {
  const L = JSON.parse(fs.readFileSync(path.join(CONTENT, `lesson-${n}.json`), 'utf8'));
  const visit = (nodes, parent) => {
    for (const x of nodes || []) {
      const label = x.t === 'au' || x.t === 'chip' || x.t === 'ord' ? text(x.c) : '';
      const file = x.t === 'au' ? x.src : x.audio;
      const words = label ? label.split(' ').length : 0;
      if (label && file && words <= 4 && /\p{L}/u.test(label) && !/^\d/.test(label)) {
        const k = key(label);
        if (!audio[k]) { audio[k] = file; where[k] = n; }
        // a picture card: an image next to the recorded word
        if (parent && (parent.k === 'pic' || parent.t === 'col')) {
          const img = (parent.c || []).find((y) => y.t === 'img' && y.k === 'pic');
          if (img && !pics[k] && (parent.c || []).filter((y) => y.t === 'img').length === 1) pics[k] = img.src;
        }
      }
      if (x.t === 'sort') for (const it of x.items) if (it.audio) { const k = key(text(it.c)); if (k && k.split(' ').length <= 4 && !audio[k]) { audio[k] = it.audio; where[k] = n; } }
      for (const kk of ['c', 'init']) if (Array.isArray(x[kk])) visit(x[kk], x);
      if (x.items && x.t === 'list') x.items.forEach((it) => visit(it, x));
      if (x.rows) x.rows.forEach((r) => r.forEach((cell) => visit(cell.c, x)));
    }
  };
  for (const s of L.stations) { visit(s.intro, null); for (const st of s.steps) visit(st.c, null); }
}
// ---- more recordings -------------------------------------------------------------------
const course = Object.keys(audio).length;
// (a) course recordings whose file name is the phrase itself ("dzien dobry.mp3")
const deacc = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const mediaFile = path.join(ROOT, '.cache/ppp/media.json');
const byName = {};
if (fs.existsSync(mediaFile)) for (const v of Object.values(JSON.parse(fs.readFileSync(mediaFile, 'utf8')).audio)) {
  const nm = deacc(v.name.replace(/^.*\//, '').replace(/\.\w+$/, '').toLowerCase());
  if (nm && !byName[nm]) byName[nm] = v.file;
}
const wanted = [];
for (let n = 1; n <= 16; n++) {
  const f = path.join(CONTENT, `uk/lesson-${n}.json`);
  if (fs.existsSync(f)) for (const w of JSON.parse(fs.readFileSync(f, 'utf8')).vocab) wanted.push(w.pl);
}
const sitDir = path.join(CONTENT, 'situations');
if (fs.existsSync(sitDir)) for (const f of fs.readdirSync(sitDir)) for (const w of JSON.parse(fs.readFileSync(path.join(sitDir, f), 'utf8')).words) wanted.push(w.pl);
let named = 0;
for (const pl of wanted) { const k = key(pl); const d = deacc(k); if (!audio[k] && d.includes(' ') && byName[d]) { audio[k] = byName[d]; named++; } }
// (b) Lingua Libre word recordings (tools/fetch-words.mjs)
const llFile = path.join(ROOT, '.cache/ll/map.json');
const llCredits = {};
let ll = 0;
if (fs.existsSync(llFile)) for (const [w, v] of Object.entries(JSON.parse(fs.readFileSync(llFile, 'utf8')))) {
  const k = key(w);
  if (!audio[k]) { audio[k] = `w/${v.file}`; ll++; llCredits[v.by] = (llCredits[v.by] || 0) + 1; }
}
fs.writeFileSync(path.join(CONTENT, 'credits-words.json'), JSON.stringify(llCredits));
console.log(`recordings: course ${course}, by file name ${named}, Lingua Libre ${ll}`);
let cov = 0; for (const pl of wanted) if (audio[key(pl)]) cov++;
console.log(`vocabulary entries with a recording: ${cov} of ${wanted.length}`);
fs.writeFileSync(path.join(CONTENT, 'index.json'), JSON.stringify({ audio, pics, lesson: where }));
console.log(`${Object.keys(audio).length} recorded labels, ${Object.keys(pics).length} with a picture`);
if (process.argv.includes('--list')) console.log(Object.keys(audio).map((k) => `${k}${pics[k] ? '*' : ''}`).join(' · '));
