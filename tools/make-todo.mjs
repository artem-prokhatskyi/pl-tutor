// Lists, per lesson, every Polish string that needs a Ukrainian translation,
// with the plain text of each step as context. Output: .cache/todo/lesson-N.json
import fs from 'node:fs';
import path from 'node:path';
import { plain } from './import-course.mjs';
const ROOT = path.resolve(import.meta.dirname, '..');
const out = path.join(ROOT, '.cache/todo');
fs.mkdirSync(out, { recursive: true });
const wordCount = (s) => (s.match(/\p{L}+/gu) || []).length;
export function strings(nodes, acc = new Set()) {
  const walk = (n) => {
    if (n.t === 'tx') { const v = n.v.trim(); if (wordCount(v) >= 2) acc.add(v); }
    if (n.t === 'tip' && n.title) acc.add(n.title);
    for (const k of ['c', 'init']) if (Array.isArray(n[k])) n[k].forEach(walk);
    if (n.items) n.items.forEach((it) => (Array.isArray(it) ? it : it.c).forEach(walk));
    if (n.rows) n.rows.forEach((r) => r.forEach((cell) => cell.c.forEach(walk)));
  };
  nodes.forEach(walk);
  return acc;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  let total = 0;
  for (let n = 1; n <= 16; n++) {
    const L = JSON.parse(fs.readFileSync(path.join(ROOT, `public/content/lesson-${n}.json`), 'utf8'));
    const seen = new Set();
    const todo = { lesson: n, title: L.title, stations: [] };
    for (const s of L.stations) {
      const st = { n: s.n, title: s.title, intro: plain(s.intro), strings: [], steps: [] };
      for (const v of strings(s.intro)) if (!seen.has(v)) { seen.add(v); st.strings.push(v); }
      for (const step of s.steps) {
        const list = [];
        for (const v of strings(step.c)) if (!seen.has(v)) { seen.add(v); list.push(v); }
        st.steps.push({ id: step.id, title: step.title, exercises: step.ex, text: plain(step.c), strings: list });
      }
      todo.stations.push(st);
    }
    fs.writeFileSync(path.join(out, `lesson-${n}.json`), JSON.stringify(todo, null, 1));
    total += seen.size;
    console.log(`L${n}: ${seen.size} strings, ${fs.statSync(path.join(out, `lesson-${n}.json`)).size} bytes`);
  }
  console.log('total strings', total);
}
