// Word recordings by native speakers from Wikimedia Commons (Polish Wiktionary audio and
// Lingua Libre) for every word the app can show.
// Output: public/media/w/*.mp3 and .cache/ll/map.json  (word -> { file, by })
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const CACHE = path.join(ROOT, '.cache/ll');
const OUT = path.join(ROOT, 'public/media/w');
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const UA = { 'User-Agent': 'pl-learning-app/1.0 (personal study tool)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 2. wanted words -------------------------------------------------------------------
const want = new Set();
const morph = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/content/morph.json'), 'utf8'));
for (const l of morph.lemmas) want.add(l.l);
const clean = (s) => s.replace(/\(.*?\)/g, '').replace(/[.!?…]+$/, '').trim();
for (let n = 1; n <= 16; n++) {
  const f = path.join(ROOT, `public/content/uk/lesson-${n}.json`);
  if (!fs.existsSync(f)) continue;
  for (const w of JSON.parse(fs.readFileSync(f, 'utf8')).vocab) { want.add(clean(w.pl)); for (const part of clean(w.pl).split(/\s*[,/]\s*/)) want.add(part); }
}
const sitDir = path.join(ROOT, 'public/content/situations');
for (const f of fs.readdirSync(sitDir)) {
  const s = JSON.parse(fs.readFileSync(path.join(sitDir, f), 'utf8'));
  for (const w of s.words) { want.add(clean(w.pl)); for (const part of clean(w.pl).split(/\s*[,/]\s*/)) want.add(part); }
  for (const sec of s.sections) for (const p of sec.phrases) want.add(clean(p.pl));
}

// ---- 3. download -----------------------------------------------------------------------
// Two sets of recordings on Wikimedia Commons: the Polish Wiktionary pronunciation files
// ("Pl-słowo.ogg") and Lingua Libre ("LL-Q809 (pol)-Olaf-słowo.wav"). Commons serves an mp3
// version of each; the path contains the md5 of the file name.
const mapFile = path.join(CACHE, 'map.json');
const map = fs.existsSync(mapFile) ? JSON.parse(fs.readFileSync(mapFile, 'utf8')) : {};
const missFile = path.join(CACHE, 'miss.json');
const missed = new Set(fs.existsSync(missFile) ? JSON.parse(fs.readFileSync(missFile, 'utf8')) : []);
const mp3 = (name) => {
  const n = name.replace(/ /g, '_');
  const md5 = crypto.createHash('md5').update(n).digest('hex');
  const enc = encodeURIComponent(n);
  return `https://upload.wikimedia.org/wikipedia/commons/transcoded/${md5[0]}/${md5.slice(0, 2)}/${enc}/${enc}.mp3`;
};
let got = 0, miss = 0, failed = 0;
const todo = [...want].filter((w) => w && !map[w] && !missed.has(w) && w.length < 60 && !/[+\d]/.test(w));
console.log('to look up:', todo.length);
async function one(w) {
  const sources = [[`Pl-${w}.ogg`, 'wikt'], [`LL-Q809 (pol)-Olaf-${w}.wav`, 'Olaf']];
  for (const [name, by] of sources) {
    try {
      let r = await fetch(mp3(name), { headers: UA });
      if (r.status === 429) { await sleep(10000); r = await fetch(mp3(name), { headers: UA }); }
      if (r.status === 404) continue;
      if (!r.ok) throw new Error(String(r.status));
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 500) continue;
      const file = crypto.createHash('sha1').update(name).digest('hex').slice(0, 12) + '.mp3';
      fs.writeFileSync(path.join(OUT, file), buf);
      map[w] = { file, by, src: name };
      got++;
      if (got % 200 === 0) { fs.writeFileSync(mapFile, JSON.stringify(map)); console.log('downloaded', got); }
      return;
    } catch (e) { failed++; if (failed < 15) console.log('failed', w, e.message); return; }
  }
  miss++; missed.add(w);
}
const queue = todo.slice();
await Promise.all(Array.from({ length: 4 }, async () => { for (;;) { const w = queue.pop(); if (w === undefined) return; await one(w); await sleep(40); } }));
fs.writeFileSync(mapFile, JSON.stringify(map));
fs.writeFileSync(missFile, JSON.stringify([...missed]));
console.log(`wanted ${want.size}, have ${Object.keys(map).length}, new ${got}, no recording ${miss}, failed ${failed}`);

// ---- 4. shrink: mono AAC is half the size of the mp3 Commons serves (macOS afconvert) ----
import { execFileSync } from 'node:child_process';
let conv = 0;
for (const w of Object.keys(map)) {
  const f = map[w].file;
  if (!f.endsWith('.mp3')) continue;
  const src = path.join(OUT, f), dst = src.replace(/\.mp3$/, '.m4a');
  try {
    if (!fs.existsSync(dst)) execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '40000', '-c', '1', src, dst], { stdio: 'ignore' });
    if (fs.statSync(dst).size > 300) { map[w].file = f.replace(/\.mp3$/, '.m4a'); fs.rmSync(src, { force: true }); conv++; }
  } catch { /* keep the mp3 */ }
}
fs.writeFileSync(mapFile, JSON.stringify(map));
console.log('converted to m4a:', conv);
