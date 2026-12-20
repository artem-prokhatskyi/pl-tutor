// Converts the "Po polsku po Polsce" lessons (CC BY 3.0 PL, popolskupopolsce.edu.pl)
// from their source HTML into the app's lesson JSON, and collects the media they use.
//
//   node tools/import-course.mjs            convert (HTML is cached in .cache/ppp)
//   node tools/import-course.mjs --media    also download audio and images
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = 'https://popolskupopolsce.edu.pl';
const CACHE = path.join(ROOT, '.cache/ppp');
const OUT = path.join(ROOT, 'public/content');
const MEDIA = path.join(ROOT, 'public/media');
const LESSONS = [
  '1/MAZOWIECKIE', '2/WARMIŃSKO-MAZURSKIE', '3/POMORSKIE', '4/ZACHODNIOPOMORSKIE',
  '5/LUBUSKIE', '6/WIELKOPOLSKIE', '7/KUJAWSKO-POMORSKIE', '8/ŁÓDZKIE',
  '9/DOLNOŚLĄSKIE', '10/OPOLSKIE', '11/ŚLĄSKIE', '12/ŚWIĘTOKRZYSKIE',
  '13/PODLASKIE', '14/LUBELSKIE', '15/PODKARPACKIE', '16/MAŁOPOLSKIE',
];
const wantMedia = process.argv.includes('--media');
const UA = 'Mozilla/5.0 (pl-tutor personal study app)';

fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

/** source url -> local file name, kept across runs so names stay stable */
const media = { audio: new Map(), img: new Map() };
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
function audioRef(rel) {
  const clean = rel.trim();
  if (!clean) return null;
  const url = `${SRC}/UI/app/audio/${clean.split('/').map(encodeURIComponent).join('/')}`;
  if (!media.audio.has(url)) media.audio.set(url, { file: `${hash(url)}.m4a`, name: clean });
  return media.audio.get(url).file;
}
function imgRef(src) {
  if (!src) return null;
  const abs = new URL(src, SRC + '/').href;
  if (!media.img.has(abs)) media.img.set(abs, { file: `${hash(abs)}.webp`, name: src });
  return media.img.get(abs).file;
}

async function fetchLesson(slug) {
  const n = slug.split('/')[0];
  const file = path.join(CACHE, `l${n}.html`);
  if (!fs.existsSync(file)) {
    const res = await fetch(`${SRC}/lekcja/${slug.split('/').map(encodeURIComponent).join('/')}`, { headers: { 'user-agent': UA } });
    if (!res.ok) throw new Error(`${slug}: HTTP ${res.status}`);
    fs.writeFileSync(file, await res.text());
    await new Promise((r) => setTimeout(r, 800));
  }
  return fs.readFileSync(file, 'utf8');
}

const INLINE = new Set(['tx', 'in', 'b', 'i', 'sw', 'br']);
const clsOf = (el) => (el.attribs?.class || '').split(/\s+/).filter(Boolean);
const has = (el, c) => clsOf(el).includes(c);

function convert($, root, exType) {
  const ctx = { type: exType || null };

  function kids(el, c = ctx) {
    const out = [];
    for (const ch of el.children || []) out.push(...node(ch, c));
    return tidy(out);
  }

  function tidy(nodes) {
    // drop whitespace-only text unless it separates two inline nodes
    const res = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.t === 'tx' && !n.v.trim()) {
        const prev = res[res.length - 1];
        const next = nodes.slice(i + 1).find((x) => !(x.t === 'tx' && !x.v.trim()));
        if (prev && next && INLINE.has(prev.t) && INLINE.has(next.t)) res.push({ t: 'tx', v: ' ' });
        continue;
      }
      res.push(n);
    }
    // merge adjacent text nodes
    const merged = [];
    for (const n of res) {
      const p = merged[merged.length - 1];
      if (n.t === 'tx' && p && p.t === 'tx') p.v = (p.v + n.v).replace(/\s+/g, ' ');
      else merged.push(n);
    }
    if (merged.length && merged[0].t === 'tx') merged[0].v = merged[0].v.replace(/^\s+/, '');
    const last = merged[merged.length - 1];
    if (last && last.t === 'tx') last.v = last.v.replace(/\s+$/, '');
    return merged.filter((n) => !(n.t === 'tx' && !n.v));
  }

  function node(el, c) {
    if (el.type === 'text') {
      const v = el.data.replace(/\s+/g, ' ');
      return v ? [{ t: 'tx', v }] : [];
    }
    if (el.type !== 'tag') return [];
    const a = el.attribs || {};
    const name = el.name;
    const cls = clsOf(el);
    if (name === 'script' || name === 'style') return [];
    if (/display:\s*none/.test(a.style || '') && !cls.includes('basket')) return [];

    // controls of the original page: our own check / hint / reset replace them
    if (cls.includes('check') || cls.includes('correct') || cls.includes('reset') || cls.includes('check-remember')) return [];
    if (cls.includes('arrow') || cls.includes('popover-icon')) return [];

    // an exercise scope nested inside the panel body
    if (a['data-exc-type'] && el !== root) {
      return [exNode(el)];
    }

    // content of an element: for an <img> used as a button it is the picture itself
    const own = () => {
      if (name !== 'img') return kids(el, c);
      const src = imgRef(a.src);
      return src ? [{ t: 'img', src, k: 'pic' }] : [];
    };
    const interactive = cls.includes('orderable') || cls.includes('selectable') || a['data-answer'] !== undefined;
    if (name === 'img' && !interactive) {
      const src = imgRef(a.src);
      if (a['data-audio'] && a['data-audio'].trim()) return [{ t: 'au', src: audioRef(a['data-audio']), img: src, k: 'letter' }];
      const k = cls.includes('comic-img') ? 'comic' : cls.includes('media-object') ? 'avatar' : cls.includes('popover-image') ? 'person' : 'pic';
      return src ? [{ t: 'img', src, k }] : [];
    }
    if (name === 'br') return [{ t: 'br' }];
    if (name === 'hr') return [];

    if (cls.includes('popover')) {
      const $el = $(el);
      const content = $el.children('.popover-content').get(0);
      const n = { t: 'tip', title: $el.children('.popover-title').text().replace(/\s+/g, ' ').trim(), c: content ? kids(content, c) : [] };
      const au = content && content.attribs['data-audio'];
      if (au && au.trim()) n.audio = audioRef(au);
      const im = $el.children('.popover-image').attr('src');
      if (im) n.img = imgRef(im);
      return n.c.length || n.title ? [n] : [];
    }

    if (cls.includes('dialog-comic') || (cls.includes('media') && $(el).children('.media-body').length)) {
      const $el = $(el);
      const body = $el.children('.media-body').get(0);
      const n = { t: 'bub', c: [] };
      const av = $el.find('.media-left img, .media-right img').first().attr('src');
      if (av) n.avatar = imgRef(av);
      if ($el.children('.media-right').length) n.right = true;
      if (body) {
        const head = $(body).children('.media-heading');
        if (head.length) n.head = head.text().replace(/\s+/g, ' ').trim();
        const out = [];
        for (const ch of body.children) {
          if (ch.type === 'tag' && has(ch, 'media-heading')) continue;
          out.push(...node(ch, c));
        }
        n.c = tidy(out);
      }
      const au = a['data-audio'] || (body && body.attribs['data-audio'])
        || $el.children('.media-left, .media-right').find('[data-audio]').first().attr('data-audio');
      if (au && au.trim()) n.audio = audioRef(au);
      return [n];
    }

    // ---- interactive leaves ----
    if (name === 'input') {
      if (!cls.includes('writable')) return [];
      const ok = (a['data-correct'] || '').split('|').map((s) => s.trim()).filter(Boolean);
      const n = { t: 'in', ok };
      if (cls.includes('correct-ans') || (a.value && ok.includes(a.value.trim()))) n.ex = true; // worked example
      return [n];
    }
    if (c.type === 'search' && cls.includes('searchable-word')) {
      const v = $(el).text().replace(/\s+/g, ' ').trim();
      if (!v) return [];
      const n = { t: 'sw', v };
      if (a['data-correct'] !== undefined) n.ok = true;
      return [n];
    }
    if (cls.includes('orderable')) {
      const n = { t: 'ord', c: own() };
      if (a['data-order'] !== undefined) n.n = a['data-order'];
      if (a['data-audio'] && a['data-audio'].trim()) n.audio = audioRef(a['data-audio']);
      return [n];
    }
    if (c.type === 'sort' && a['data-group'] !== undefined && $(el).find('[data-type="answer"]').length) {
      const items = [];
      $(el).find('[data-type="answer"]').each((_, it) => {
        const item = { pos: Number(it.attribs['data-correct']), c: kids(it, c) };
        if (it.attribs['data-audio'] && it.attribs['data-audio'].trim()) item.audio = audioRef(it.attribs['data-audio']);
        items.push(item);
      });
      return [{ t: 'sort', items }];
    }
    if ((a['data-type'] === 'answer' || a['data-type'] === 'yesno') && (c.type === 'select' || cls.includes('selectable'))) {
      const n = { t: 'opt', g: a['data-group'] || '', c: own() };
      if (a['data-correct'] !== undefined) n.ok = true;
      if (cls.includes('correct-ans')) n.ex = true;
      return [n];
    }
    if (a['data-answer'] !== undefined && (cls.includes('draggable') || cls.includes('draggable-hdl'))) {
      const n = { t: 'chip', a: a['data-answer'].trim(), c: own() };
      if (a['data-audio'] && a['data-audio'].trim()) n.audio = audioRef(a['data-audio']);
      return [n];
    }
    if (cls.includes('basket') && $(el).find('[data-answer]').length) {
      const inner = kids(el, c);
      const n = { t: 'bank', c: inner.filter((x) => x.t === 'chip') };
      const rest = inner.filter((x) => x.t !== 'chip');
      return [n, ...rest];
    }
    if (c.type === 'dnd') {
      if (a['data-type'] === 'answer') {
        const n = { t: 'slot', ok: (a['data-correct'] || '').split(',').map((s) => s.trim()).filter(Boolean) };
        if (cls.includes('multi')) n.multi = true;
        const inner = kids(el, c);
        const chips = inner.filter((x) => x.t === 'chip');
        const rest = inner.filter((x) => x.t !== 'chip');
        if (chips.length) n.init = chips;
        if (rest.length) n.c = rest;
        return [n];
      }
      // a pre-filled slot shown as a worked example
      if (cls.includes('droppable-hdl') && !cls.includes('droppable') && $(el).children('.draggable-hdl').length) {
        return [{ t: 'slot', ok: [], ex: true, c: kids($(el).children('.draggable-hdl').get(0), c) }];
      }
    }

    // anything else that plays a sound when tapped
    if (a['data-audio'] && a['data-audio'].trim()) {
      return [{ t: 'au', src: audioRef(a['data-audio']), c: kids(el, c) }];
    }
    if (name === 'button' && cls.includes('btn-volume')) return kids(el, c); // sound button without a file

    if (name === 'table') {
      const rows = [];
      $(el).find('tr').each((_, tr) => {
        if ($(tr).closest('table').get(0) !== el) return;
        const row = [];
        $(tr).children('td,th').each((_, td) => {
          const cell = { c: kids(td, c) };
          if (td.name === 'th') cell.h = true;
          if (td.attribs.colspan) cell.cs = Number(td.attribs.colspan);
          if (td.attribs.rowspan) cell.rs = Number(td.attribs.rowspan);
          row.push(cell);
        });
        if (row.length) rows.push(row);
      });
      return rows.length ? [{ t: 'table', rows }] : [];
    }
    if (name === 'ul' || name === 'ol') {
      const items = [];
      $(el).children('li').each((_, li) => { const k = kids(li, c); if (k.length) items.push(k); });
      return items.length ? [{ t: 'list', items }] : [];
    }

    const inner = kids(el, c);
    if (!inner.length) return [];

    if (/^h[1-6]$/.test(name) || cls.includes('word-title') || cls.includes('media-heading') || cls.includes('popover-title')) return [{ t: 'h', c: inner }];
    if (name === 'b' || name === 'strong' || cls.includes('klinic-bold')) return [{ t: 'b', c: inner }];
    if (name === 'i' || name === 'em' || name === 'u') return [{ t: 'i', c: inner }];
    if (name === 'p') return [{ t: 'p', c: inner }];
    if (name === 'span' || name === 'a' || name === 'font' || name === 'label' || name === 'small' || name === 'sup' || name === 'sub') return inner;
    if (cls.includes('writable-word') || cls.includes('searchable-word')) return inner.every((x) => INLINE.has(x.t)) ? [...inner, { t: 'tx', v: ' ' }] : inner;
    if (cls.includes('row')) return [{ t: 'row', c: inner }];
    const col = cls.map((x) => /^col-xs-(\d+)$/.exec(x)).find(Boolean);
    const anyCol = cls.some((x) => /^col-(xs|sm|md|lg)-\d+$/.test(x));
    if (anyCol) {
      const n = { t: 'col', c: inner };
      if (col && Number(col[1]) < 12) n.xs = Number(col[1]);
      if (cls.includes('img8btn')) n.k = 'pic';
      return [n];
    }
    if (name === 'button' || cls.includes('btn-word') || cls.includes('btn')) return [{ t: 'tag', c: inner }];
    if (name === 'div' || name === 'section' || name === 'center' || name === 'blockquote' || name === 'li' || name === 'td' || name === 'tbody') {
      if (inner.length === 1 && ['row', 'col', 'div', 'ex', 'table', 'p'].includes(inner[0].t)) return inner;
      return [{ t: 'div', c: inner }];
    }
    return inner;
  }

  function exNode(el) {
    const type = el.attribs['data-exc-type'];
    const n = { t: 'ex', type, c: convert($, el, type) };
    if (type === 'order') n.order = (el.attribs['data-correct-order'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    return n;
  }

  if (root.attribs && root.attribs['data-exc-type'] && !exType) return unwrapEmpty([exNode(root)]);
  return unwrapEmpty(kids(root, ctx));
}

const LEAVES = new Set(['opt', 'in', 'slot', 'sort', 'ord', 'sw']);
function hasLeaves(nodes) {
  let found = false;
  const walk = (n) => {
    if (found) return;
    if (LEAVES.has(n.t) && !(n.t === 'slot' && n.ex)) { found = true; return; }
    for (const k of ['c', 'init']) if (Array.isArray(n[k])) n[k].forEach(walk);
    if (n.items && n.t === 'list') n.items.forEach((it) => it.forEach(walk));
    if (n.rows) n.rows.forEach((r) => r.forEach((cell) => cell.c.forEach(walk)));
  };
  nodes.forEach(walk);
  return found;
}
function unwrapEmpty(nodes) {
  return nodes.flatMap((n) => {
    if (n.t === 'ex' && !hasLeaves(n.c)) return n.c;
    if (Array.isArray(n.c) && n.t !== 'ex') n.c = unwrapEmpty(n.c);
    return [n];
  });
}

// Known slips in the source data, fixed here so the exercises are solvable.
// Future tense of imperfective verbs has two equally correct forms (będę pisał / będę pisać);
// the original key of this exercise knows only one of them.
const FUT_ALT = {
  'Będę tęsknić': ['Będę tęsknił'], 'będziesz pił': ['będziesz pić'], 'Będę pił': ['Będę pić'], 'będziesz robił': ['będziesz robić'],
  'Będę zwiedzał': ['Będę zwiedzać'], 'będę spacerował': ['będę spacerować'], 'będę odwiedzał': ['będę odwiedzać'],
  'będę spotykał się': ['będę spotykać się', 'będę się spotykał', 'będę się spotykać'], 'będę podróżować': ['będę podróżował'],
  'będę mieszkać': ['będę mieszkał'], 'będziesz pisał': ['będziesz pisać'], 'będziemy rozmawiać': ['będziemy rozmawiali', 'będziemy rozmawiały'],
  'będziesz kupował': ['będziesz kupować'], 'będę kupował': ['będę kupować'],
  'będę przeprowadzać się': ['będę przeprowadzał się', 'będę się przeprowadzać', 'będę się przeprowadzał'],
};
function patch(lesson) {
  // the source repeats a grammar table as the very next exercise: keep one
  for (const st of lesson.stations) {
    const seen = new Set();
    st.steps = st.steps.filter((step) => { const k = JSON.stringify(step.c); if (k.length > 50 && seen.has(k)) return false; seen.add(k); return true; });
  }
  if (lesson.n === 14) {
    // "Dlaczego mi nie … , że się przeprowadzasz?" – a single act of telling: powiedziałaś (the source marks mówiłaś)
    const walk = (n) => {
      if (n.t === 'opt' && plain(n.c) === 'mówiłaś') delete n.ok;
      if (n.t === 'opt' && plain(n.c) === 'powiedziałaś') n.ok = true;
      (n.c || []).forEach(walk);
    };
    for (const st of lesson.stations) for (const step of st.steps) if (step.id === 'c-2-6') step.c.forEach(walk);
  }
  if (lesson.n === 16) {
    const walk = (n) => {
      if (n.t === 'in' && n.ok.length === 1 && FUT_ALT[n.ok[0]]) n.ok = [n.ok[0], ...FUT_ALT[n.ok[0]]];
      (n.c || []).forEach(walk);
      (n.rows || []).forEach((r) => r.forEach((cell) => cell.c.forEach(walk)));
    };
    for (const st of lesson.stations) for (const step of st.steps) if (step.id === 'c-3-4') step.c.forEach(walk);
  }
  if (lesson.n === 16) {
    // "Katowice" carries the same number as "Kielce"; the recording follows the lesson order (11 Śląskie, 12 Świętokrzyskie)
    const walk = (n) => {
      if (n.t === 'ord' && n.n === '12' && plain(n.c) === 'Katowice') n.n = '11';
      if (Array.isArray(n.c)) n.c.forEach(walk);
    };
    lesson.stations.forEach((s) => s.steps.forEach((st) => st.c.forEach(walk)));
  }
}

/** Plain text of a node tree, used for context and for word statistics */
export function plain(nodes) {
  let s = '';
  const walk = (n) => {
    if (n.t === 'tx') s += n.v;
    else if (n.t === 'sw') s += n.v + ' ';
    else if (n.t === 'in') s += ` [${n.ok.join('|')}] `;
    else if (n.t === 'br') s += '\n';
    else {
      if (n.title) s += `\n${n.title}: `;
      if (n.head) s += `${n.head}: `;
      for (const k of ['c', 'init']) if (Array.isArray(n[k])) n[k].forEach(walk);
      if (n.items) n.items.forEach((it) => (Array.isArray(it) ? it.forEach(walk) : it.c.forEach(walk)) || (s += '\n'));
      if (n.rows) n.rows.forEach((r) => { r.forEach((cell) => { cell.c.forEach(walk); s += ' | '; }); s += '\n'; });
      if (!INLINE.has(n.t)) s += '\n';
    }
  };
  nodes.forEach(walk);
  return s.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

function countEx(nodes) {
  const types = [];
  const walk = (n) => {
    if (n.t === 'ex') types.push(n.type);
    for (const k of ['c', 'init']) if (Array.isArray(n[k])) n[k].forEach(walk);
    if (n.items) n.items.forEach((it) => (Array.isArray(it) ? it : it.c).forEach(walk));
    if (n.rows) n.rows.forEach((r) => r.forEach((cell) => cell.c.forEach(walk)));
  };
  nodes.forEach(walk);
  return types;
}

async function main() {
  const index = [];
  for (const slug of LESSONS) {
    const n = Number(slug.split('/')[0]);
    const $ = cheerio.load(await fetchLesson(slug));
    // e-mail addresses in the page are obfuscated by the site's CDN: decode them
    $('[data-cfemail]').each((_, a) => {
      const hex = $(a).attr('data-cfemail');
      const key = parseInt(hex.slice(0, 2), 16);
      let out = '';
      for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
      $(a).replaceWith(out);
    });
    const lesson = { n, region: slug.split('/')[1], title: '', stations: [] };
    lesson.title = $('.lesson').children().first().text().replace(/\s+/g, ' ').trim().replace(/\s*\d+\.\s+\S.*$/, '');
    let station = null;
    let auto = 0;
    $('.panel-heading').each((_, h) => {
      const $h = $(h);
      const panel = $h.parent();
      const title = $h.text().replace(/\s+/g, ' ').trim();
      // some panels carry several bodies (one per sub-exercise): treat them as one
      const bodies = panel.children('.panel-body').get();
      const body = bodies.length > 1 ? { children: bodies, attribs: {} } : bodies[0];
      if ($h.hasClass('section')) {
        station = { n: lesson.stations.length + 1, title, intro: [], steps: [] };
        lesson.stations.push(station);
        if (body) {
          // the intro is whatever precedes the nested exercise panels
          const out = [];
          for (const ch of body.children) {
            if (ch.type === 'tag' && has(ch, 'panel')) continue;
            if (ch.type === 'tag' && $(ch).find('.panel-heading').length) continue;
            out.push(...convert($, { children: [ch], attribs: {} }));
          }
          if (panel.attr('id') === 'to-umiem') {
            // the closing "I can…" checklist becomes a self-assessment step
            station.kind = 'cando';
            if (out.length) station.steps.push({ id: 'umiem', title, ex: [], c: out });
          } else station.intro = out;
        }
        return;
      }
      if (!station) { station = { n: 1, title: '', intro: [], steps: [] }; lesson.stations.push(station); }
      if (!body) return;
      let id = ($h.attr('id') || '').trim();
      if (!/^c-\d+-\w+$/.test(id) || station.steps.some((s) => s.id === id)) id = `x-${station.n}-${++auto}`;
      const c = convert($, body);
      if (!c.length) return;
      station.steps.push({ id, title, ex: countEx(c), c });
    });
    lesson.stations = lesson.stations.filter((s) => s.steps.length || s.intro.length);
    patch(lesson);
    for (const st of lesson.stations) for (const step of st.steps) step.ex = countEx(step.c);
    fs.writeFileSync(path.join(OUT, `lesson-${n}.json`), JSON.stringify(lesson));
    index.push({
      n, region: lesson.region, title: lesson.title,
      stations: lesson.stations.map((s) => ({ n: s.n, title: s.title, steps: s.steps.map((x) => ({ id: x.id, ex: x.ex.length })) })),
    });
    const ex = lesson.stations.flatMap((s) => s.steps.flatMap((x) => x.ex));
    console.log(`L${n} ${lesson.title} — ${lesson.stations.length} stations, ${lesson.stations.reduce((a, s) => a + s.steps.length, 0)} steps, ${ex.length} exercises`);
  }
  fs.writeFileSync(path.join(OUT, 'course.json'), JSON.stringify(index));
  const manifest = {
    audio: [...media.audio].map(([url, v]) => ({ url, ...v })),
    img: [...media.img].map(([url, v]) => ({ url, ...v })),
  };
  fs.writeFileSync(path.join(CACHE, 'media.json'), JSON.stringify(manifest, null, 1));
  console.log(`media: ${manifest.audio.length} audio, ${manifest.img.length} images`);
  if (wantMedia) await downloadMedia(manifest);
}

/** Re-encode speech to mono AAC (about a quarter of the source size) with macOS afconvert. */
function encodeAudio(buf, dest) {
  const srcDir = path.join(ROOT, '.cache/audio-src');
  fs.mkdirSync(srcDir, { recursive: true });
  const ext = buf.subarray(0, 4).toString('latin1') === 'RIFF' ? 'wav' : 'mp3';
  const src = path.join(srcDir, path.basename(dest, '.m4a') + '.' + ext);
  fs.writeFileSync(src, buf);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', '-c', '1', src, dest]);
}

async function downloadMedia(manifest) {
  const sharp = (await import('sharp')).default;
  fs.mkdirSync(path.join(MEDIA, 'a'), { recursive: true });
  fs.mkdirSync(path.join(MEDIA, 'i'), { recursive: true });
  const jobs = [
    ...manifest.audio.map((m) => ({ ...m, kind: 'a' })),
    ...manifest.img.map((m) => ({ ...m, kind: 'i' })),
  ].filter((j) => !fs.existsSync(path.join(MEDIA, j.kind, j.file)));
  console.log(`downloading ${jobs.length} files…`);
  const failed = [];
  let done = 0;
  async function worker() {
    for (;;) {
      const j = jobs.shift();
      if (!j) return;
      try {
        const res = await fetch(j.url, { headers: { 'user-agent': UA } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        const dest = path.join(MEDIA, j.kind, j.file);
        if (j.kind === 'i') {
          await sharp(buf, { animated: false }).resize({ width: 760, withoutEnlargement: true }).webp({ quality: 78 }).toFile(dest);
        } else {
          if (buf.length < 200) throw new Error('empty');
          encodeAudio(buf, dest);
        }
      } catch (e) {
        failed.push({ url: j.url, file: j.file, kind: j.kind, error: String(e.message || e) });
      }
      if (++done % 200 === 0) console.log(`  ${done} done`);
      await new Promise((r) => setTimeout(r, 60));
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  fs.writeFileSync(path.join(CACHE, 'media-failed.json'), JSON.stringify(failed, null, 1));
  console.log(`media done, ${failed.length} failed`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
