// Content check for the Ukrainian layer of a lesson: node tools/check-uk.mjs 3 [4 …]
// Reports strings, step titles and station entries that still lack a translation.
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const lessons = process.argv.slice(2).map(Number).filter(Boolean);
let bad = 0;
for (const n of lessons.length ? lessons : Array.from({ length: 16 }, (_, i) => i + 1)) {
  const todo = JSON.parse(fs.readFileSync(path.join(ROOT, `.cache/todo/lesson-${n}.json`), 'utf8'));
  const file = path.join(ROOT, `public/content/uk/lesson-${n}.json`);
  if (!fs.existsSync(file)) { console.log(`L${n}: no file`); bad++; continue; }
  let uk;
  try { uk = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log(`L${n}: invalid JSON — ${e.message}`); bad++; continue; }
  const problems = [];
  if (!uk.title) problems.push('missing "title"');
  if (!uk.intro) problems.push('missing "intro"');
  const cyr = /[а-яіїєґ]/i;
  let help = 0, steps = 0;
  for (const s of todo.stations) {
    const st = uk.stations && uk.stations[String(s.n)];
    if (!st || !st.title) problems.push(`station ${s.n}: missing title`);
    else if (s.steps.length > 1 && (!Array.isArray(st.sum) || st.sum.length < 2)) problems.push(`station ${s.n}: missing "sum" (2+ points)`);
    for (const v of s.strings) if (!uk.tr || !uk.tr[v]) problems.push(`tr missing: ${JSON.stringify(v)}`);
    for (const step of s.steps) {
      steps++;
      const u = uk.steps && uk.steps[`${s.n}/${step.id}`];
      if (!u || !u.title) problems.push(`step ${s.n}/${step.id}: missing title`);
      if (u && u.help) help++;
      for (const v of step.strings) if (!uk.tr || !uk.tr[v]) problems.push(`tr missing: ${JSON.stringify(v)}`);
    }
  }
  for (const [k, v] of Object.entries(uk.tr || {})) if (typeof v !== 'string' || !cyr.test(v)) problems.push(`tr value is not Ukrainian text: ${JSON.stringify(k)}`);
  if (!Array.isArray(uk.vocab) || uk.vocab.length < 30) problems.push(`vocab: need 30+ entries, have ${(uk.vocab || []).length}`);
  else for (const w of uk.vocab) if (!w.pl || !w.uk) problems.push(`vocab entry incomplete: ${JSON.stringify(w)}`);
  if (help < steps * 0.5) problems.push(`help: only ${help} of ${steps} steps have a "help" note (aim for most steps)`);
  console.log(`L${n}: ${problems.length ? problems.length + ' problems' : 'OK'} (${Object.keys(uk.tr || {}).length} translations, ${help}/${steps} help notes, ${(uk.vocab || []).length} vocab)`);
  problems.slice(0, 40).forEach((p) => console.log('   - ' + p));
  if (problems.length > 40) console.log(`   … and ${problems.length - 40} more`);
  bad += problems.length;
}
process.exit(bad ? 1 : 0);
