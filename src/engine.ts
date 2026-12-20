// State, grading and solving of the six exercise kinds of the course.
// All checking is a comparison with the answer key stored in the content.
import type { N, Step } from './types';
import { judge } from './check';

export interface Answers {
  /** single choice: "<exId>:<group>" -> option id */
  sel: Record<string, string>;
  /** pick-all-that-apply options that are switched on */
  on: Record<string, boolean>;
  /** typed text by input id */
  val: Record<string, string>;
  /** answer chip id -> slot id it sits in */
  place: Record<string, string>;
  /** sortable list id -> item indexes in their current order */
  sorts: Record<string, number[]>;
  /** click-in-order exercise id -> clicked item ids */
  seq: Record<string, string[]>;
  /** word-search: chosen word ids */
  found: Record<string, boolean>;
}
export type Mark = 'ok' | 'bad' | 'near' | 'miss';
export interface Grade { right: number; total: number; errors: number; marks: Record<string, Mark>; near: boolean }

interface Group { key: string; opts: N[]; radio: boolean; example: boolean; graded: boolean }
export interface ExInfo {
  ex: N;
  groups: Group[];
  ins: N[];
  slots: N[];
  chips: N[];
  sorts: N[];
  ords: N[];
  sws: N[];
}
export interface StepInfo { exs: ExInfo[]; byId: Record<string, N>; exOf: Record<string, ExInfo>; chipHome: Record<string, string>; free: N[] }

function each(nodes: N[], fn: (n: N, ex: N | null, box: N[]) => void, ex: N | null = null) {
  for (const n of nodes) {
    const cur = n.t === 'ex' ? n : ex;
    fn(n, cur, nodes);
    if (n.c) each(n.c, fn, cur);
    if (n.init) each(n.init, fn, cur);
    if (n.t === 'list') n.items!.forEach((it: N[]) => each(it, fn, cur));
    if (n.t === 'sort') n.items!.forEach((it: { c: N[] }) => each(it.c, fn, cur));
    if (n.rows) n.rows.forEach((r) => r.forEach((cell) => each(cell.c, fn, cur)));
  }
}

/** What the learner sees on an answer: two chips that look the same are the same answer. */
export function sig(nodes: N[] | undefined): string {
  return (nodes || []).map((n) => (n.t === 'tx' ? n.v : n.t === 'img' ? `<${n.src}>` : sig(n.c))).join('').replace(/\s+/g, ' ').trim().toLowerCase();
}
const same = (x: N, y: N) => x === y || (sig(x.c) !== '' && sig(x.c) === sig(y.c));
/** Does this chip fit the gap? Its own key, or the key of a chip that looks exactly the same. */
export const fits = (e: ExInfo, s: N, c: N) => s.ok.includes(c.a) || e.chips.some((o) => o !== c && s.ok.includes(o.a) && same(o, c));

const infoCache = new WeakMap<Step, StepInfo>();
export function stepInfo(step: Step): StepInfo {
  const hit = infoCache.get(step);
  if (hit) return hit;
  const byId: Record<string, N> = {};
  const exOf: Record<string, ExInfo> = {};
  const exs: ExInfo[] = [];
  const map = new Map<N, ExInfo>();
  const orphans: N[] = [];
  const free: N[] = [];
  const optsByEx = new Map<N, N[]>();
  const boxOf = new Map<N, N[]>();
  const inBoxes = new Set<N[]>();
  each(step.c, (n, ex, box) => {
    if (n._id) byId[n._id] = n;
    if (n.t === 'ex') {
      const info: ExInfo = { ex: n, groups: [], ins: [], slots: [], chips: [], sorts: [], ords: [], sws: [] };
      map.set(n, info); exs.push(info); optsByEx.set(n, []);
      return;
    }
    const info = ex ? map.get(ex)! : null;
    if (n._id && info) exOf[n._id] = info;
    if (n.t === 'chip') { if (info && info.ex.type === 'dnd') info.chips.push(n); else orphans.push(n); return; }
    if (!info) { if (n.t === 'opt') free.push(n); return; }
    if (n.t === 'opt') { optsByEx.get(ex!)!.push(n); boxOf.set(n, box); }
    // a gap without a key that already shows a word is a worked example
    else if (n.t === 'slot' && !n.ok.length && !n.ex && !n.init && n.c?.length) { n.ex = true; info.slots.push(n); }
    else if (n.t === 'in') { info.ins.push(n); inBoxes.add(box); }
    else if (n.t === 'slot') info.slots.push(n);
    else if (n.t === 'sort') info.sorts.push(n);
    else if (n.t === 'ord') info.ords.push(n);
    else if (n.t === 'sw') info.sws.push(n);
  });
  for (const info of exs) {
    // answer chips that live outside the exercise element belong to the exercise that has none
    if (info.ex.type === 'dnd' && !info.chips.length) { info.chips = orphans; orphans.forEach((c) => (exOf[c._id!] = info)); }
    const all = optsByEx.get(info.ex)!;
    // the source sometimes reuses one group name for two questions: then each line is its own question
    const okCount = new Map<string, number>();
    for (const o of all) if (o.g && o.ok) okCount.set(o.g, (okCount.get(o.g) || 0) + 1);
    const boxes: N[][] = [];
    const boxNo = (o: N) => { const b = boxOf.get(o)!; let i = boxes.indexOf(b); if (i < 0) i = boxes.push(b) - 1; return i; };
    const by = new Map<string, N[]>();
    for (const o of all) {
      const g = o.g || '';
      const k = !g ? `${info.ex._id}:#${o._id}` : (okCount.get(g) || 0) > 1 ? `${info.ex._id}:${g}@${boxNo(o)}` : `${info.ex._id}:${g}`;
      if (!by.has(k)) by.set(k, []);
      by.get(k)!.push(o);
    }
    for (const [key, opts] of by) {
      info.groups.push({
        key, opts,
        radio: opts.length > 1,
        example: opts.some((o) => o.ex),
        // a choice with several options and no key cannot be judged (a slip in the source)
        graded: opts.length === 1 || opts.some((o) => o.ok),
      });
    }
  }
  // "in which adverts…? [2], [3]": gaps that stand side by side and take numbers or letters accept them in any order
  let run = 0;
  for (const box of inBoxes) {
    let cur: N[] = [];
    const close = () => { if (cur.length > 1) { run++; cur.forEach((i) => (i.set = `s${run}`)); } cur = []; };
    for (const n of box) {
      if (n.t === 'in' && !n.ex && n.ok.length && n.ok.every((k: string) => /^\s*(\d{1,3}|[a-zA-Z])\s*[,.;]?\s*$/.test(k))) cur.push(n);
      else if (n.t === 'tx' && /^[\s,;]*(i\s*)?$/.test(n.v!)) continue;
      else close();
    }
    close();
  }
  // every answer already sits in its own gap: that is a labelled picture to study, not a task
  for (const info of exs) {
    const open = info.slots.filter((x) => !x.ex);
    if (open.length && open.every((x) => x.ok.length && x.init?.length === 1 && x.ok.includes(x.init[0].a))) open.forEach((x) => (x.ex = true));
  }
  // where each chip sits before the learner touches it
  const chipHome: Record<string, string> = {};
  each(step.c, (n) => { if (n.t === 'slot' && n.init && !n.ex) n.init.forEach((c) => (chipHome[c._id!] = n._id!)); });
  const res = { exs: exs.filter((e) => e.groups.length || e.ins.length || e.slots.some((s) => !s.ex) || e.sorts.length || e.ords.length || e.sws.length), byId, exOf, chipHome, free };
  infoCache.set(step, res);
  return res;
}

export function initAnswers(step: Step): Answers {
  const info = stepInfo(step);
  const a: Answers = { sel: {}, on: {}, val: {}, place: {}, sorts: {}, seq: {}, found: {} };
  for (const e of info.exs) {
    for (const g of e.groups) if (g.example) { const ok = g.opts.find((o) => o.ok) || g.opts.find((o) => o.ex); if (ok) { if (g.radio) a.sel[g.key] = ok._id!; else a.on[ok._id!] = true; } }
    for (const i of e.ins) if (i.ex) a.val[i._id!] = i.ok[0] || '';
    for (const s of e.sorts) {
      let order = s.items!.map((_: unknown, i: number) => i);
      // never start from the solved order
      if (order.every((i: number, pos: number) => s.items![i].pos === pos + 1) && order.length > 1) order = [...order.slice(1), order[0]];
      a.sorts[s._id!] = order;
    }
    a.seq[e.ex._id!] = [];
  }
  Object.assign(a.place, info.chipHome);
  return a;
}

export function gradeEx(e: ExInfo, a: Answers): Grade {
  const g: Grade = { right: 0, total: 0, errors: 0, marks: {}, near: false };
  // choices
  for (const grp of e.groups) {
    if (grp.example || !grp.graded) continue;
    if (grp.radio) {
      g.total++;
      const chosen = a.sel[grp.key];
      const opt = grp.opts.find((o) => o._id === chosen);
      if (opt) { if (opt.ok) { g.right++; g.marks[opt._id!] = 'ok'; } else { g.errors++; g.marks[opt._id!] = 'bad'; } }
      else g.marks[grp.key] = 'miss';
    } else {
      const o = grp.opts[0];
      if (o.ok) g.total++;
      if (a.on[o._id!]) { if (o.ok) { g.right++; g.marks[o._id!] = 'ok'; } else { g.errors++; g.marks[o._id!] = 'bad'; } }
    }
  }
  // typed answers
  const taken = new Set<N>();
  for (const i of e.ins) {
    if (i.ex) continue;
    g.total++;
    let v = judge(a.val[i._id!] || '', i.ok);
    if (i.set) {
      // any still unused key of the neighbouring gaps will do
      const mate = e.ins.filter((o) => o.set === i.set && !taken.has(o)).find((o) => judge(a.val[i._id!] || '', o.ok) === 'ok');
      if (mate) { taken.add(mate); v = 'ok'; } else if (v === 'ok') v = 'bad';
    }
    if (v === 'ok') { g.right++; g.marks[i._id!] = 'ok'; }
    else if (v === 'near') { g.errors++; g.near = true; g.marks[i._id!] = 'near'; }
    else { if ((a.val[i._id!] || '').trim()) g.errors++; g.marks[i._id!] = 'bad'; }
  }
  // drag and drop
  if (e.slots.length) {
    const slots = e.slots.filter((s) => !s.ex);
    const chipIds = new Set(e.chips.map((c) => c._id));
    for (const s of slots) {
      const here = e.chips.filter((c) => a.place[c._id!] === s._id);
      const expected = s.multi ? e.chips.filter((c) => s.ok.includes(c.a)).length : s.ok.length ? 1 : 0;
      g.total += expected;
      let good = 0;
      for (const c of here) {
        if (fits(e, s, c) && good < Math.max(expected, 1)) { good++; g.marks[c._id!] = 'ok'; } else { g.errors++; g.marks[c._id!] = 'bad'; }
      }
      g.right += Math.min(good, expected);
      if (good < expected) g.marks[s._id!] = 'miss';
    }
    // several slots may share an answer: the total cannot exceed what can be placed
    void chipIds;
  }
  // put in order
  for (const s of e.sorts) {
    const order = a.sorts[s._id!] || [];
    order.forEach((idx, pos) => {
      g.total++;
      const it = s.items![idx];
      if (it.pos === pos + 1 || s.items!.some((o: any) => o.pos === pos + 1 && same(o, it))) { g.right++; g.marks[`${s._id}:${idx}`] = 'ok'; } else { g.errors++; g.marks[`${s._id}:${idx}`] = 'bad'; }
    });
  }
  // click in the order you hear
  if (e.ex.type === 'order' && e.ex.order?.length) {
    const want = e.ex.order;
    const seq = a.seq[e.ex._id!] || [];
    g.total += want.length;
    seq.forEach((id, i) => {
      const ord = e.ords.find((o) => o._id === id);
      if (ord && ord.n === want[i]) { g.right++; g.marks[id] = 'ok'; } else { g.errors++; g.marks[id] = 'bad'; }
    });
  }
  // find the words
  if (e.sws.length) {
    for (const w of e.sws) {
      if (w.ok) g.total++;
      if (a.found[w._id!]) { if (w.ok) { g.right++; g.marks[w._id!] = 'ok'; } else { g.errors++; g.marks[w._id!] = 'bad'; } }
    }
  }
  return g;
}

export function gradeStep(step: Step, a: Answers): Grade {
  const all: Grade = { right: 0, total: 0, errors: 0, marks: {}, near: false };
  for (const e of stepInfo(step).exs) {
    const g = gradeEx(e, a);
    all.right += g.right; all.total += g.total; all.errors += g.errors; all.near = all.near || g.near;
    Object.assign(all.marks, g.marks);
  }
  return all;
}

/** The key: every exercise of the step filled in correctly. */
export function solveStep(step: Step): Answers {
  const info = stepInfo(step);
  const a = initAnswers(step);
  for (const e of info.exs) {
    for (const grp of e.groups) {
      if (!grp.graded) continue;
      if (grp.radio) { const ok = grp.opts.find((o) => o.ok); if (ok) a.sel[grp.key] = ok._id!; }
      else if (grp.opts[0].ok) a.on[grp.opts[0]._id!] = true;
    }
    for (const i of e.ins) a.val[i._id!] = i.ok[0] || '';
    const used = new Set<string>();
    for (const s of e.slots) {
      if (s.ex) continue;
      for (const c of e.chips) {
        if (used.has(c._id!) || !s.ok.includes(c.a)) continue;
        a.place[c._id!] = s._id!; used.add(c._id!);
        if (!s.multi) break;
      }
    }
    for (const c of e.chips) if (!used.has(c._id!) && !e.slots.some((s) => s.ex && a.place[c._id!] === s._id)) { if (!used.has(c._id!)) delete a.place[c._id!]; }
    for (const s of e.sorts) a.sorts[s._id!] = s.items!.map((_: unknown, i: number) => i).sort((x: number, y: number) => s.items![x].pos - s.items![y].pos);
    if (e.ex.type === 'order' && e.ex.order) a.seq[e.ex._id!] = e.ex.order.map((n) => e.ords.find((o) => o.n === n)?._id).filter(Boolean) as string[];
    for (const w of e.sws) if (w.ok) a.found[w._id!] = true; else delete a.found[w._id!];
  }
  return a;
}

/** Keeps what was right, clears what was wrong — for a second attempt. */
export function clearWrong(step: Step, a: Answers, marks: Record<string, Mark>): Answers {
  const info = stepInfo(step);
  const n: Answers = JSON.parse(JSON.stringify(a));
  for (const e of info.exs) {
    for (const grp of e.groups) {
      if (grp.radio) { const id = n.sel[grp.key]; if (id && marks[id] === 'bad') delete n.sel[grp.key]; }
      else if (marks[grp.opts[0]._id!] === 'bad') delete n.on[grp.opts[0]._id!];
    }
    for (const c of e.chips) if (marks[c._id!] === 'bad') delete n.place[c._id!];
    if (e.ex.type === 'order') { const seq = n.seq[e.ex._id!] || []; if (seq.some((id) => marks[id] === 'bad')) n.seq[e.ex._id!] = []; }
    for (const w of e.sws) if (marks[w._id!] === 'bad') delete n.found[w._id!];
  }
  return n;
}

export const hasExercises = (step: Step) => stepInfo(step).exs.length > 0;
