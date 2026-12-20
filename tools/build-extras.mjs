// Builds the small derived files the app needs besides the lessons:
//   situations.json   – list of situation modules (and attaches recordings to their phrases)
//   uk-index.json     – Ukrainian lesson titles for the course list
//   phonetics.json    – the pronunciation guide with recordings resolved
//   credits.json      – who recorded the Tatoeba sentences that are used
//   media-list.json   – every media file, for "download for offline"
// Run: node tools/build-extras.mjs [--no-download]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'public/content');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const write = (name, data) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(data));
const download = !process.argv.includes('--no-download');

// ---- situations ------------------------------------------------------------------------
const ORDER = ['podstawy', 'sklep', 'bank', 'urzad', 'przychodnia', 'lekarz', 'apteka', 'pogotowie',
  'poczta', 'transport', 'mieszkanie', 'telefon', 'kawiarnia', 'uslugi', 'praca', 'szkola'];
const tatoeba = read(path.join(ROOT, '.cache/situations/tatoeba-audio.json'));
const sitDir = path.join(OUT, 'situations');
const tDir = path.join(ROOT, 'public/media/t');
fs.mkdirSync(tDir, { recursive: true });
const credits = {};
const sitIndex = [];
let fetched = 0, failed = 0;

for (const id of ORDER) {
  const file = path.join(sitDir, `${id}.json`);
  if (!fs.existsSync(file)) { console.log(`situation ${id}: not written yet`); continue; }
  const s = read(file);
  let recorded = 0, phrases = 0;
  for (const sec of s.sections) {
    for (const p of sec.phrases) {
      phrases++;
      delete p.audio; delete p.by;
      if (!p.tatoeba) continue;
      const t = tatoeba[String(p.tatoeba)];
      if (!t || t.pl !== p.pl) { console.log(`  ${id}: tatoeba ${p.tatoeba} does not match «${p.pl}»`); continue; }
      const name = `${t.audio}.mp3`;
      const dest = path.join(tDir, name);
      if (!fs.existsSync(dest) && download) {
        try {
          const r = await fetch(`https://tatoeba.org/audio/download/${t.audio}`);
          if (!r.ok) throw new Error(String(r.status));
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length < 800) throw new Error('too small');
          fs.writeFileSync(dest, buf);
          fetched++;
          await new Promise((res) => setTimeout(res, 120));
        } catch (e) { failed++; console.log(`  ${id}: audio ${t.audio} failed (${e.message})`); }
      }
      if (fs.existsSync(dest)) {
        p.audio = `t/${name}`; p.by = t.by; recorded++;
        const c = (credits[t.by] ||= { license: t.license, n: 0 });
        c.n++;
      }
    }
  }
  fs.writeFileSync(file, JSON.stringify(s, null, 1));
  sitIndex.push({ id: s.id, title: s.title, pl: s.pl, emoji: s.emoji, phrases, recorded });
}
write('situations.json', sitIndex);
write('credits.json', credits);
console.log(`situations: ${sitIndex.length}, recordings fetched ${fetched}, failed ${failed}`);

// ---- Ukrainian lesson titles -----------------------------------------------------------
const ukIndex = { lessons: {} };
for (let n = 1; n <= 16; n++) {
  const f = path.join(OUT, `uk/lesson-${n}.json`);
  if (fs.existsSync(f)) { const u = read(f); ukIndex.lessons[n] = { title: u.title }; }
}
write('uk-index.json', ukIndex);

// ---- phonetics -------------------------------------------------------------------------
const media = read(path.join(ROOT, '.cache/ppp/media.json'));
const index = read(path.join(OUT, 'index.json'));
const byName = {};
for (const v of Object.values(media.audio)) byName[v.name.normalize('NFC')] = v.file;
const src = read(path.join(ROOT, 'content-src/phonetics.json'));
let k = 0;
const phon = {
  intro: src.intro,
  rules: src.rules,
  extra: [
    byName['01/kasa kasza kasia.mp3'] && { label: 'kasa — kasza — Kasia', uk: 's — sz — ś: каса, каша, Кася', audio: byName['01/kasa kasza kasia.mp3'] },
    byName['01/na koncu wyrazu polacy.mp3'] && { label: 'Polacy', uk: '«c» у кінці слова — [ц]', audio: byName['01/na koncu wyrazu polacy.mp3'] },
  ].filter(Boolean),
  groups: src.groups.map((g) => ({
    title: g.title, note: g.note,
    sounds: g.sounds.map((s) => ({
      id: `s${k++}`, sign: s.sign, uk: s.uk, tip: s.tip,
      audio: byName[`01/${s.letter}.mp3`.normalize('NFC')],
      words: s.words.map(([pl, uk]) => ({ pl, uk, audio: index.audio[pl] })),
    })),
  })),
};
const noLetter = phon.groups.flatMap((g) => g.sounds).filter((s) => !s.audio).map((s) => s.sign);
if (noLetter.length) console.log('phonetics: no letter recording for', noLetter.join(', '));
write('phonetics.json', phon);

// ---- media list ------------------------------------------------------------------------
const list = [];
let bytes = 0;
for (const d of ['a', 'i', 't', 'w']) {
  const dir = path.join(ROOT, 'public/media', d);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (f.startsWith('.')) continue;
    list.push(`${d}/${f}`); bytes += fs.statSync(path.join(dir, f)).size;
  }
}
write('media-list.json', { files: list, bytes });
console.log(`media: ${list.length} files, ${(bytes / 1e6).toFixed(1)} MB`);
