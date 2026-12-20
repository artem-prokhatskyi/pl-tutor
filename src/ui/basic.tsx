import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { onAudio, play, playing, stop, canRecord, startRecording, stopRecording, cancelRecording, lastFailed } from '../audio';
import { dock, openWord, say, useStore } from '../ui';
import { bump, get, update } from '../store';

const WORD = /(\p{L}+(?:[-’']\p{L}+)*)/u;

/** Polish text whose every word opens the word card. */
export function Pl({ text, tr, plain, cls }: { text: string; tr?: string; plain?: boolean; cls?: string }) {
  if (plain) return <span class={cls} lang="pl">{text}</span>;
  const parts = text.split(WORD);
  return (
    <span class={cls} lang="pl">
      {parts.map((p, i) => (i % 2 ? (
        <span class="w" onClick={(e) => { e.stopPropagation(); openWord(p, text.trim(), tr); }}>{p}</span>
      ) : p))}
    </span>
  );
}

/** Ukrainian explanatory text: {{polski}} is tappable Polish, **bold**, "• " bullets, \n lines. */
export function Rich({ text, cls }: { text: string; cls?: string }) {
  const lines = text.split('\n').filter((l) => l.trim());
  const inline = (s: string) => s.split(/(\{\{.+?\}\}|\*\*.+?\*\*)/g).map((part) => {
    if (part.startsWith('{{')) return <Pl text={part.slice(2, -2)} cls="pl" />;
    if (part.startsWith('**')) return <b>{part.slice(2, -2)}</b>;
    return part;
  });
  return (
    <div class={`rich ${cls || ''}`}>
      {lines.map((l) => (/^[•\-–]\s/.test(l.trim())
        ? <div class="bullet"><span>•</span><div>{inline(l.trim().replace(/^[•\-–]\s+/, ''))}</div></div>
        : <p>{inline(l)}</p>))}
    </div>
  );
}

export const Icon = ({ name }: { name: string }) => {
  const paths: Record<string, string> = {
    play: 'M8 5v14l11-7z',
    stop: 'M6 6h12v12H6z',
    mic: 'M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z',
    back: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
    next: 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4L13.2 12z',
    close: 'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z',
    search: 'M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z',
    check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
    up: 'M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z',
    down: 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z',
    plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
    gear: 'M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.9c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5z',
    ext: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2zM14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3z',
    bulb: 'M9 21h6v-1H9zm3-19a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z',
    turtle: 'M19 9.5c-.6 0-1.1.2-1.5.5A6 6 0 0 0 6.2 9H5a2 2 0 0 0-2 2v1h2.1c.1.7.4 1.4.8 2L5 16h3l.6-.8c.8.5 1.8.8 2.9.8s2-.3 2.800-.8l.7.8h3l-.9-2c.4-.6.7-1.300.8-2h1.100a2 2 0 0 0 0-2.500z',
    trash: 'M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.500l-1-1h-5l-1 1H5v2h14z',
    home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    book: 'M18 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM9 4h2v5l-1-.75L9 9zm9 16H6V4h1v9l3-2.250L13 13V4h5z',
    chat: 'M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z',
    wave: 'M3 10v4h2v-4zm4-3v10h2V7zm4-4v18h2V3zm4 4v10h2V7zm4 3v4h2v-4z',
    cards: 'M4 6H2v14a2 2 0 0 0 2 2h14v-2H4zm16-4H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H8V4h12z',
    refresh: 'M17.650 6.350A8 8 0 1 0 19.700 14h-2.100A6 6 0 1 1 12 6a5.900 5.900 0 0 1 4.200 1.800L13 11h7V4z',
  };
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] || ''} /></svg>;
};

export function usePlaying(): string { return useStore(onAudio, playing); }

/** A round play / stop button for one recording. */
export function PlayBtn({ file, label, big, cls }: { file: string; label?: string; big?: boolean; cls?: string }) {
  const now = usePlaying();
  const on = now === file;
  return (
    <button
      type="button"
      class={`playbtn ${big ? 'big' : ''} ${on ? 'on' : ''} ${cls || ''}`}
      aria-label={on ? 'Зупинити' : 'Послухати'}
      onClick={(e) => {
        e.stopPropagation();
        if (on) stop(); else { play(file).then(() => { if (lastFailed()) say('Запис недоступний без інтернету'); }); dock.set({ file, label: label || '' }); }
      }}
    >
      <Icon name={on ? 'stop' : 'play'} />
    </button>
  );
}

/** Listen – record yourself – compare. The recording never leaves the phone. */
export function Speak({ file, label, onDone }: { file?: string; label?: string; onDone?: () => void }) {
  const [state, setState] = useState<'idle' | 'rec' | 'done'>('idle');
  const [mine, setMine] = useState('');
  const [err, setErr] = useState('');
  const now = usePlaying();
  useEffect(() => () => { cancelRecording(); if (mine) URL.revokeObjectURL(mine); }, []);
  useEffect(() => { setState('idle'); setMine(''); }, [file, label]);
  const rec = async () => {
    setErr('');
    try { await startRecording(); setState('rec'); } catch { setErr(canRecord() ? 'Немає доступу до мікрофона. Дозволь його в налаштуваннях Safari.' : 'Запис голосу працює лише через HTTPS.'); }
  };
  const finish = async () => {
    try { const url = await stopRecording(); if (mine) URL.revokeObjectURL(mine); setMine(url); setState('done'); bump('speak'); onDone?.(); } catch { setState('idle'); }
  };
  return (
    <div class="speak">
      {file && <button type="button" class={`pill ${now === file ? 'on' : ''}`} onClick={() => (now === file ? stop() : play(file))}><Icon name={now === file ? 'stop' : 'play'} /> Зразок</button>}
      {state !== 'rec'
        ? <button type="button" class="pill rec" onClick={rec}><Icon name="mic" /> {state === 'done' ? 'Ще раз' : 'Записати себе'}</button>
        : <button type="button" class="pill rec live" onClick={finish}><Icon name="stop" /> Стоп</button>}
      {state === 'done' && <button type="button" class={`pill ${now === mine ? 'on' : ''}`} onClick={() => (now === mine ? stop() : play(mine, { rate: 1 }))}><Icon name="play" /> Мій запис</button>}
      {state === 'done' && file && <button type="button" class="pill" onClick={() => play(file, { onEnd: () => play(mine, { rate: 1 }) })}>Порівняти</button>}
      {err && <div class="note warn">{err}</div>}
    </div>
  );
}

/** Appears once something was played: replay it, slow it down, record yourself. */
export function Dock() {
  const item = dock.use();
  const [open, setOpen] = useState(false);
  const rate = useStore((f) => onAudio(f), () => get().settings.rate);
  const [, force] = useState(0);
  useEffect(() => { setOpen(false); }, [item?.file]);
  // sit above whatever is fixed to the bottom of the screen (check bar, tabs, letter keys), never on top of it
  const shown = !!item;
  useEffect(() => {
    const box = document.querySelector<HTMLElement>('.floating');
    if (!shown || !box) return;
    const fit = () => {
      let h = 0;
      document.querySelectorAll<HTMLElement>('.step-foot, .flash-foot, .tabs, .in-keys').forEach((f) => {
        if (getComputedStyle(f).position !== 'fixed') return;
        const r = f.getBoundingClientRect();
        if (r.height && r.bottom >= window.innerHeight - 4) h = Math.max(h, window.innerHeight - r.top);
      });
      box.style.bottom = `${h + 8}px`;
      document.documentElement.style.setProperty('--dock-h', `${box.offsetHeight + 12}px`);
    };
    fit();
    const t = window.setInterval(fit, 250);
    return () => { clearInterval(t); box.style.bottom = ''; document.documentElement.style.setProperty('--dock-h', '0px'); };
  }, [shown]);
  if (!item) return null;
  const slow = get().settings.rate < 1;
  void rate;
  return (
    <div class="dock">
      <div class="dock-row">
        <PlayBtn file={item.file} label={item.label} />
        <div class="dock-label" lang="pl">{item.label || 'Запис'}</div>
        <button type="button" class={`chipbtn ${slow ? 'on' : ''}`} onClick={() => { update((s) => { s.settings.rate = slow ? 1 : 0.75; }); force((n) => n + 1); play(item.file); }} aria-label="Повільніше">0.75×</button>
        <button type="button" class={`chipbtn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-label="Повторити вголос"><Icon name="mic" /></button>
        <button type="button" class="chipbtn ghost" onClick={() => { stop(); dock.set(null); }} aria-label="Закрити"><Icon name="close" /></button>
      </div>
      {open && <Speak file={item.file} label={item.label} />}
    </div>
  );
}

export function Sheet({ onClose, children, title }: { onClose: () => void; children: ComponentChildren; title?: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  return (
    <div class="sheet-wrap" onClick={onClose}>
      <div class="sheet" ref={ref} onClick={(e) => e.stopPropagation()} role="dialog">
        <div class="sheet-head">
          <div class="sheet-title">{title}</div>
          <button type="button" class="iconbtn" onClick={onClose} aria-label="Закрити"><Icon name="close" /></button>
        </div>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}

const KEYS = ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'];
/** Polish letters missing from a non-Polish keyboard; inserts into the focused input. */
export function PolishKeys({ target }: { target: () => HTMLInputElement | null }) {
  return (
    <div class="plkeys">
      {KEYS.map((k) => (
        <button
          type="button"
          // keep the keyboard open: do not let the button take focus
          onMouseDown={(e) => e.preventDefault()}
          onTouchStart={(e) => { e.preventDefault(); insert(target(), k); }}
          onClick={() => insert(target(), k)}
        >{k}</button>
      ))}
    </div>
  );
}
function insert(el: HTMLInputElement | null, ch: string) {
  if (!el) return;
  const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? el.value.length;
  const upper = s === 0 && false;
  el.value = el.value.slice(0, s) + (upper ? ch.toUpperCase() : ch) + el.value.slice(e);
  el.setSelectionRange(s + 1, s + 1);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.focus();
}

export function TopBar({ title, sub, onBack, right }: { title: ComponentChildren; sub?: ComponentChildren; onBack?: () => void; right?: ComponentChildren }) {
  return (
    <header class="topbar">
      {onBack ? <button type="button" class="iconbtn" onClick={onBack} aria-label="Назад"><Icon name="back" /></button> : <span class="iconbtn-space" />}
      <div class="topbar-title"><div class="t1">{title}</div>{sub && <div class="t2">{sub}</div>}</div>
      <div class="topbar-right">{right}</div>
    </header>
  );
}

export const Progress = ({ value, max }: { value: number; max: number }) => (
  <div class="progress" role="progressbar" aria-valuenow={value} aria-valuemax={max}><div style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>
);

export const Loading = () => <div class="loading">Завантаження…</div>;
