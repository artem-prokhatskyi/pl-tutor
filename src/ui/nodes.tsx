// Renders converted lesson content and makes its exercises work on a phone:
// tap to choose, tap a gap to pick its answer, arrows to reorder, type with Polish keys.
import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import type { N, Step } from '../types';
import { imgUrl } from '../content';
import { play } from '../audio';
import type { Answers, Mark, StepInfo } from '../engine';
import { dock } from '../ui';
import { Icon, Pl, PlayBtn, PolishKeys, Sheet } from './basic';

export interface StepCtx {
  step: Step;
  info: StepInfo;
  answers: Answers;
  set: (fn: (a: Answers) => void) => void;
  /** marks are shown after "check" */
  marks: Record<string, Mark> | null;
  locked: boolean;
  /** show the key beside wrong answers */
  reveal?: boolean;
  lookup: boolean;
  showUk: boolean;
  tr: Record<string, string>;
}
const Ctx = createContext<StepCtx>(null as any);
/** true inside buttons and other tappable answers: words there are not links */
const Inside = createContext(false);

const INLINE = new Set(['tx', 'in', 'b', 'i', 'sw', 'br']);
const textOf = (nodes: N[] | undefined): string => (nodes || []).map((n) => (n.t === 'tx' ? n.v : n.t === 'sw' ? n.v + ' ' : textOf(n.c))).join('').replace(/\s+/g, ' ').trim();

export function StepNodes({ ctx, nodes }: { ctx: StepCtx; nodes: N[] }) {
  const [slot, setSlot] = useState<string | null>(null);
  return (
    <Ctx.Provider value={ctx}>
      <Pick.Provider value={setSlot}>
        <Nodes nodes={nodes} />
        {slot && <SlotPicker slotId={slot} onClose={() => setSlot(null)} />}
      </Pick.Provider>
    </Ctx.Provider>
  );
}
const Pick = createContext<(id: string | null) => void>(() => {});

/** true inside an exercise */
const InEx = createContext(false);
const NUMBERED = /^\s*(?:\d{1,2}\.\s*(?=[A-ZĄĆĘŁŃÓŚŹŻ(_]|$)|[a-z][.)]\s+\S)/;
const FLOW = new Set(['tx', 'in', 'b', 'i', 'opt', 'slot', 'sw']);

export function Nodes({ nodes }: { nodes: N[] }) {
  const inEx = useContext(InEx);
  return <>{nodes.map((n, i) => {
    // "1. … 2. …" printed in one run in the source: each numbered item starts a new line
    const brk = inEx && i > 0 && n.t === 'tx' && NUMBERED.test(n.v!) && FLOW.has(nodes[i - 1].t);
    return brk ? <><span class="item-break" /><Node key={n._id || i} n={n} /></> : <Node key={n._id || i} n={n} />;
  })}</>;
}

const live = (ns: N[] | undefined): boolean => !!ns && ns.some((n) => n.t === 'in' || n.t === 'slot' || n.t === 'opt' || live(n.c));

/** A picture that opens full-screen on tap: maps, forms and small drawings are unreadable otherwise. */
function Img({ n }: { n: N }) {
  const inside = useContext(Inside);
  const [zoom, setZoom] = useState(false);
  const src = imgUrl(n.src!);
  if (inside || n.k === 'avatar' || n.k === 'person') return <img class={`n-img ${n.k}`} src={src} alt="" loading="lazy" />;
  return (
    <>
      <img class={`n-img ${n.k} zoomable`} src={src} alt="" loading="lazy" onClick={() => setZoom(true)} />
      {zoom && <div class="zoom" onClick={() => setZoom(false)}><div class="zoom-scroll"><img src={src} alt="" /></div><span class="zoom-x"><Icon name="close" /></span></div>}
    </>
  );
}

const SORT_HINT: Record<string, string> = {
  order: 'Розстав у правильному порядку: стрілки пересувають на один рядок, номер — одразу на потрібне місце.',
  match: 'Рядки зліва стоять на місці. Пересувай відповіді стрілками або торкнись номера, щоб кожна стала навпроти своєї пари.',
};

/** Ukrainian translations of the text held directly by a block, shown under it. */
function Uk({ nodes }: { nodes: N[] | undefined }) {
  const { tr, showUk } = useContext(Ctx);
  if (!showUk || !nodes) return null;
  const lines = nodes.filter((n) => n.t === 'tx' || n.t === 'b' || n.t === 'i').map((n) => tr[(n.t === 'tx' ? n.v! : textOf(n.c)).trim()]).filter(Boolean);
  if (!lines.length) return null;
  return <div class="uk">{lines.join(' ')}</div>;
}

function Node({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const inside = useContext(Inside);
  switch (n.t) {
    case 'tx': {
      const key = n.v!.trim();
      return <Pl text={n.v!} tr={ctx.tr[key]} plain={inside && !ctx.lookup} />;
    }
    case 'br': return <br />;
    case 'b': return <b><Nodes nodes={n.c!} /></b>;
    case 'i': return <i><Nodes nodes={n.c!} /></i>;
    case 'h': return <div class="n-h"><Nodes nodes={n.c!} /><Uk nodes={n.c} /></div>;
    case 'p': return <div class="n-p"><Nodes nodes={n.c!} /><Uk nodes={n.c} /></div>;
    case 'img': return <Img n={n} />;
    case 'au': return <AudioNode n={n} />;
    case 'tip': return (
      <div class="n-tip">
        {n.img && <img class="tip-face" src={imgUrl(n.img)} alt="" loading="lazy" />}
        <div class="tip-body">
          {n.title && <div class="tip-title"><Pl text={n.title} tr={ctx.tr[n.title]} /></div>}
          <div class="tip-text"><Nodes nodes={n.c!} /></div>
          {ctx.showUk && <UkDeep nodes={n.c!} title={n.title} />}
        </div>
        {n.audio && <PlayBtn file={n.audio} label={n.title} />}
      </div>
    );
    case 'bub': return (
      <div class={`n-bub ${n.right ? 'right' : ''}`}>
        {n.avatar && <BubFace src={imgUrl(n.avatar)} big={live(n.c) || !textOf(n.c)} />}
        <div class="bub-body">
          {n.head && <div class="bub-head">{n.head}</div>}
          <Nodes nodes={n.c!} />
          {ctx.showUk && <UkDeep nodes={n.c!} />}
        </div>
        {n.audio && <PlayBtn file={n.audio} label={textOf(n.c)} />}
      </div>
    );
    case 'row': return <div class="n-row"><Nodes nodes={n.c!} /></div>;
    case 'col': return <div class={`n-col ${n.xs ? 'xs' + n.xs : ''} ${n.k || ''}`}><Nodes nodes={n.c!} /><Uk nodes={n.c} /></div>;
    case 'div': return <div class={`n-div ${n.c!.every((x) => INLINE.has(x.t)) ? 'line' : ''}`}><Nodes nodes={n.c!} /><Uk nodes={n.c} /></div>;
    case 'tag': return <div class="n-tag"><Nodes nodes={n.c!} /><Uk nodes={n.c} /></div>;
    case 'list': return <ul class="n-list">{n.items!.map((it: N[]) => <li><Nodes nodes={it} /><Uk nodes={it} /></li>)}</ul>;
    case 'table': return (
      <div class="n-table-wrap"><table class={`n-table ${n.rows!.some((r) => r.some((cell) => live(cell.c))) ? 'live' : ''}`}><tbody>
        {n.rows!.map((r) => <tr>{r.map((cell) => (cell.h
          ? <th colSpan={cell.cs} rowSpan={cell.rs}><Nodes nodes={cell.c} /></th>
          : <td colSpan={cell.cs} rowSpan={cell.rs}><Nodes nodes={cell.c} /><Uk nodes={cell.c} /></td>))}</tr>)}
      </tbody></table></div>
    );
    case 'ex': return <div class={`n-ex ex-${n.type}`}><InEx.Provider value={true}><Nodes nodes={n.c!} /></InEx.Provider></div>;
    case 'opt': return <Opt n={n} />;
    case 'in': return <Input n={n} />;
    case 'slot': return <Slot n={n} />;
    case 'chip': return <ChipAtHome n={n} />;
    case 'bank': return <div class="n-bank"><Nodes nodes={n.c!} /></div>;
    case 'sort': return <Sort n={n} />;
    case 'ord': return <Ord n={n} />;
    case 'sw': return <SearchWord n={n} />;
    default: return n.c ? <Nodes nodes={n.c} /> : null;
  }
}

/** Translations for every text inside (dialogue lines, tips), one per line. */
function UkDeep({ nodes, title }: { nodes: N[]; title?: string }) {
  const { tr } = useContext(Ctx);
  const out: string[] = [];
  if (title && tr[title]) out.push(tr[title]);
  const walk = (n: N) => { if (n.t === 'tx') { const t = tr[n.v!.trim()]; if (t) out.push(t); } n.c?.forEach(walk); };
  nodes.forEach(walk);
  if (!out.length) return null;
  return <div class="uk">{out.map((l) => <div>{l}</div>)}</div>;
}

function AudioNode({ n }: { n: N }) {
  const label = textOf(n.c);
  if (n.k === 'letter') {
    return (
      <button type="button" class="n-letter" onClick={() => { play(n.src!); dock.set({ file: n.src!, label: '' }); }}>
        {n.img && <img src={imgUrl(n.img)} alt="" loading="lazy" />}
      </button>
    );
  }
  if (!label) return <span class="n-audio"><PlayBtn file={n.src!} big /></span>;
  return (
    <span class="n-word">
      <PlayBtn file={n.src!} label={label} />
      <Inside.Provider value={false}><span class="n-word-text"><Nodes nodes={n.c!} /></span></Inside.Provider>
    </span>
  );
}

const markCls = (m?: Mark) => (m === 'ok' ? 'ok' : m === 'bad' ? 'bad' : m === 'near' ? 'near' : m === 'miss' ? 'miss' : '');

function Opt({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const e = ctx.info.exOf[n._id!];
  if (!e) return <FreeOpt n={n} />;
  const grp = e.groups.find((g) => g.opts.includes(n))!;
  const selected = grp.radio ? ctx.answers.sel[grp.key] === n._id : !!ctx.answers.on[n._id!];
  const mark = ctx.marks?.[n._id!] || (ctx.marks?.[grp.key] === 'miss' ? 'miss' : ctx.reveal && n.ok && !selected && !grp.example ? 'key' : undefined);
  const disabled = ctx.locked || grp.example;
  const tap = () => {
    if (disabled) return;
    ctx.set((a) => {
      if (grp.radio) { if (a.sel[grp.key] === n._id) delete a.sel[grp.key]; else a.sel[grp.key] = n._id!; }
      else if (a.on[n._id!]) delete a.on[n._id!]; else a.on[n._id!] = true;
    });
  };
  return (
    <button type="button" class={`n-opt ${selected ? 'sel' : ''} ${mark === 'key' ? 'key' : markCls(mark as Mark)} ${grp.example ? 'example' : ''} ${n.c!.some((x) => x.t === 'img') ? 'pic' : ''}`} onClick={ctx.lookup ? undefined : tap} aria-pressed={selected}>
      <Inside.Provider value={true}><Nodes nodes={n.c!} /></Inside.Provider>
    </button>
  );
}
/** "I can do this" switches of the self-assessment page: nothing to grade. */
function FreeOpt({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const key = `free:${n.g}`;
  const selected = ctx.answers.sel[key] === n._id;
  return (
    <button type="button" class={`n-opt ${selected ? 'sel' : ''}`} onClick={() => ctx.set((a) => { a.sel[key] = n._id!; })}>
      <Inside.Provider value={true}><Nodes nodes={n.c!} /></Inside.Provider>
    </button>
  );
}

function Input({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const ref = useRef<HTMLInputElement>(null);
  const [focus, setFocus] = useState(false);
  const mark = ctx.marks?.[n._id!];
  const longest = Math.max(4, ...n.ok.map((s: string) => s.length));
  return (
    <span class={`n-in ${markCls(mark)} ${n.ex ? 'example' : ''}`}>
      <input
        ref={ref}
        type="text"
        lang="pl"
        value={ctx.answers.val[n._id!] || ''}
        readOnly={ctx.locked || n.ex}
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck={false}
        enterkeyhint="next"
        style={{ width: `${Math.min(22, longest + 2)}ch` }}
        onInput={(e) => { const v = (e.target as HTMLInputElement).value; ctx.set((a) => { a.val[n._id!] = v; }); }}
        onFocus={() => setFocus(true)}
        onBlur={() => setTimeout(() => setFocus(false), 120)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          const all = Array.from(document.querySelectorAll<HTMLInputElement>('.n-in input:not([readonly])'));
          const next = all[all.indexOf(e.target as HTMLInputElement) + 1];
          if (next) next.focus(); else (e.target as HTMLInputElement).blur();
        }}
      />
      {mark === 'near' && <span class="in-hint">перевір літери ą ć ę ł ń ó ś ź ż</span>}
      {ctx.reveal && (mark === 'bad' || mark === 'near') && <span class="in-key" lang="pl">{n.ok[0]}</span>}
      {focus && !ctx.locked && !n.ex && <KeysBar target={() => ref.current} />}
    </span>
  );
}

/** The letter bar must sit on top of the iPhone keyboard, which covers the bottom of the page. */
function KeysBar({ target }: { target: () => HTMLInputElement | null }) {
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => setBottom(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    fit();
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, []);
  return <span class={`in-keys ${bottom > 40 ? 'on-kb' : ''}`} style={{ bottom: `${bottom}px` }}><PolishKeys target={target} /></span>;
}

function BubFace({ src, big }: { src: string; big: boolean }) {
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <img class={`bub-face ${big ? 'big' : ''}`} src={src} alt="" loading="lazy" onClick={() => setZoom(true)} />
      {zoom && <div class="zoom" onClick={() => setZoom(false)}><div class="zoom-scroll"><img src={src} alt="" /></div><span class="zoom-x"><Icon name="close" /></span></div>}
    </>
  );
}

function ChipBody({ n }: { n: N }) {
  return <Inside.Provider value={true}><span class="chip-t"><Nodes nodes={n.c!} /></span></Inside.Provider>;
}

function Slot({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const pick = useContext(Pick);
  if (n.ex && n.init) return (
    <span class="n-slot example">
      {n.c && <Nodes nodes={n.c} />}
      {n.init.map((c: N) => (
        <span class="n-chip placed label" onClick={() => { if (c.audio) { play(c.audio); dock.set({ file: c.audio, label: textOf(c.c) }); } }}>
          {c.audio && <Icon name="play" />}<Inside.Provider value={false}><Nodes nodes={c.c!} /></Inside.Provider>
        </span>
      ))}
    </span>
  );
  if (n.ex) return <span class="n-slot example"><span class="n-chip placed ok"><Nodes nodes={n.c || []} /></span></span>;
  const e = ctx.info.exOf[n._id!];
  const here = e ? e.chips.filter((c) => ctx.answers.place[c._id!] === n._id) : [];
  const miss = ctx.marks?.[n._id!] === 'miss';
  const open = () => { if (!ctx.locked && !ctx.lookup) pick(n._id!); };
  const wrong = here.some((c) => ctx.marks?.[c._id!] === 'bad');
  const keys = ctx.reveal && e && (miss || wrong) ? e.chips.filter((c) => n.ok.includes(c.a)).filter((c, i, all) => all.findIndex((o) => textOf(o.c) === textOf(c.c)) === i) : [];
  return (
    <span class={`n-slot ${n.multi ? 'multi' : ''} ${here.length ? 'filled' : ''} ${miss ? 'miss' : ''}`} onClick={open} role="button">
      {n.c && <Nodes nodes={n.c} />}
      {here.map((c) => (
        <span
          class={`n-chip placed ${markCls(ctx.marks?.[c._id!])}`}
          onClick={(ev) => {
            if (ctx.locked || ctx.lookup) return;
            ev.stopPropagation();
            if (c.audio) play(c.audio);
            if (ctx.info.chipHome[c._id!] === n._id) { pick(n._id!); return; }
            ctx.set((a) => { delete a.place[c._id!]; });
          }}
        ><ChipBody n={c} /></span>
      ))}
      {(!here.length || n.multi) && !ctx.locked && <span class="slot-plus">{here.length ? '+' : 'обери'}</span>}
      {keys.map((c) => <span class="n-chip placed key"><ChipBody n={c} /></span>)}
    </span>
  );
}

/** A chip where the page shows it before it is placed: a word bank or next to a picture. */
function ChipAtHome({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const placed = ctx.answers.place[n._id!];
  if (placed) return <span class="n-chip ghost"><ChipBody n={n} /></span>;
  return (
    <span class="n-chip" onClick={() => { if (n.audio) { play(n.audio); dock.set({ file: n.audio, label: textOf(n.c) }); } }}>
      {n.audio && <Icon name="play" />}<ChipBody n={n} />
    </span>
  );
}

function SlotPicker({ slotId, onClose }: { slotId: string; onClose: () => void }) {
  const ctx = useContext(Ctx);
  const slot = ctx.info.byId[slotId];
  const e = ctx.info.exOf[slotId];
  if (!slot || !e) return null;
  const here = e.chips.filter((c) => ctx.answers.place[c._id!] === slotId);
  const free = e.chips.filter((c) => !ctx.answers.place[c._id!]);
  // identical answers are offered once
  const seen = new Set<string>();
  const offer = free.filter((c) => { const k = textOf(c.c) || JSON.stringify(c.c); if (seen.has(k)) return false; seen.add(k); return true; });
  const place = (c: N) => {
    if (c.audio) play(c.audio);
    ctx.set((a) => {
      if (!slot.multi) for (const o of e.chips) if (a.place[o._id!] === slotId) delete a.place[o._id!];
      a.place[c._id!] = slotId;
    });
    if (!slot.multi) onClose();
  };
  return (
    <Sheet onClose={onClose} title={slot.multi ? 'Що сюди належить?' : 'Обери відповідь'}>
      {here.length > 0 && (
        <div class="picker-here">
          <div class="label">Зараз тут (торкнись, щоб прибрати):</div>
          <div class="picker-list">
            {here.map((c) => <button type="button" class="n-chip placed" onClick={() => ctx.set((a) => { delete a.place[c._id!]; })}><ChipBody n={c} /> <Icon name="close" /></button>)}
          </div>
        </div>
      )}
      <div class="picker-list">
        {offer.map((c) => <button type="button" class="n-chip" onClick={() => place(c)}><ChipBody n={c} /></button>)}
        {!offer.length && <div class="note">Усі варіанти вже розставлено.</div>}
      </div>
      {slot.multi && <button type="button" class="btn primary wide" onClick={onClose}>Готово</button>}
    </Sheet>
  );
}

function Sort({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const [from, setFrom] = useState<number | null>(null);
  const order: number[] = ctx.answers.sorts[n._id!] || n.items!.map((_: unknown, i: number) => i);
  const moveTo = (pos: number, j: number) => ctx.set((a) => {
    const o = (a.sorts[n._id!] || order).slice();
    if (j < 0 || j >= o.length || j === pos) return;
    const [it] = o.splice(pos, 1);
    o.splice(j, 0, it);
    a.sorts[n._id!] = o;
  });
  const e = ctx.info.exOf[n._id!];
  // the first sortable list of an exercise explains itself
  const first = e && e.sorts[0] === n;
  const matching = e && e.sorts.length === 1 && e.ex.c && sortBesideText(e.ex.c, n);
  return (
    <div class="n-sort">
      {first && !ctx.locked && <div class="sort-hint">{SORT_HINT[matching ? 'match' : 'order']}</div>}
      {order.map((idx: number, pos: number) => {
        const it = n.items![idx];
        return (
          <div class={`sort-item ${markCls(ctx.marks?.[`${n._id}:${idx}`])}`} key={idx}>
            <button type="button" class="sort-pos" disabled={ctx.locked} onClick={() => setFrom(pos)} aria-label="Перемістити на інше місце">{pos + 1}</button>
            {it.audio && <PlayBtn file={it.audio} label={textOf(it.c)} />}
            <div class="sort-body"><Nodes nodes={it.c} /></div>
            {!ctx.locked && (
              <span class="sort-arrows">
                <button type="button" disabled={pos === 0} onClick={() => moveTo(pos, pos - 1)} aria-label="Вище"><Icon name="up" /></button>
                <button type="button" disabled={pos === order.length - 1} onClick={() => moveTo(pos, pos + 1)} aria-label="Нижче"><Icon name="down" /></button>
              </span>
            )}
          </div>
        );
      })}
      {from !== null && (
        <Sheet onClose={() => setFrom(null)} title="На яке місце поставити?">
          <div class="note sort-what"><Inside.Provider value={true}><Nodes nodes={n.items![order[from]].c} /></Inside.Provider></div>
          <div class="picker-list">
            {order.map((_, j) => <button type="button" class={`n-chip sort-num ${j === from ? 'placed' : ''}`} onClick={() => { moveTo(from, j); setFrom(null); }}>{j + 1}</button>)}
          </div>
        </Sheet>
      )}
    </div>
  );
}
/** A sortable column that stands next to a fixed column of text is a matching task. */
function sortBesideText(nodes: N[], sort: N): boolean {
  const holds = (x: N): boolean => x === sort || !!x.c?.some(holds);
  for (const x of nodes) {
    if (!holds(x)) continue;
    if (x.t === 'row' && x.c!.length > 1) return x.c!.some((col) => !holds(col) && textOf(col.c).length > 0);
    return x.c ? sortBesideText(x.c, sort) : false;
  }
  return false;
}

function Ord({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const e = ctx.info.exOf[n._id!];
  if (!e) return <span class="n-tag"><Nodes nodes={n.c!} /></span>;
  const seq = ctx.answers.seq[e.ex._id!] || [];
  const pos = seq.indexOf(n._id!);
  const tap = () => {
    if (ctx.locked || ctx.lookup) return;
    ctx.set((a) => {
      const s = (a.seq[e.ex._id!] || []).slice();
      const i = s.indexOf(n._id!);
      if (i >= 0) s.splice(i, 1); else s.push(n._id!);
      a.seq[e.ex._id!] = s;
    });
  };
  return (
    <button type="button" class={`n-opt n-ord ${pos >= 0 ? 'sel' : ''} ${markCls(ctx.marks?.[n._id!])} ${n.c!.some((x) => x.t === 'img') ? 'pic' : ''}`} onClick={tap}>
      {pos >= 0 && <span class="ord-badge">{pos + 1}</span>}
      <Inside.Provider value={true}><Nodes nodes={n.c!} /></Inside.Provider>
    </button>
  );
}

function SearchWord({ n }: { n: N }) {
  const ctx = useContext(Ctx);
  const on = !!ctx.answers.found[n._id!];
  const mark = ctx.marks?.[n._id!];
  return (
    <span
      class={`n-sw ${on ? 'sel' : ''} ${markCls(mark)}`}
      role="button"
      onClick={() => { if (!ctx.locked && !ctx.lookup) ctx.set((a) => { if (a.found[n._id!]) delete a.found[n._id!]; else a.found[n._id!] = true; }); }}
    >
      {ctx.lookup ? <Pl text={n.v!} /> : n.v}
    </span>
  );
}
