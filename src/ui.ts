// Small global UI signals: the word card, the "last played" dock, toasts, navigation.
import { useEffect, useState } from 'preact/hooks';

type Listener = () => void;
function signal<T>(initial: T) {
  let value = initial;
  const subs = new Set<Listener>();
  return {
    get: () => value,
    set(v: T) { value = v; subs.forEach((f) => f()); },
    use(): T {
      const [, force] = useState(0);
      useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
      return value;
    },
  };
}

export interface WordRequest { word: string; sentence?: string; translation?: string }
export const wordCard = signal<WordRequest | null>(null);
export const openWord = (word: string, sentence?: string, translation?: string) => wordCard.set({ word, sentence, translation });

export interface DockItem { file: string; label: string }
export const dock = signal<DockItem | null>(null);

export const toast = signal<string>('');
let toastTimer: number | undefined;
export function say(msg: string) {
  toast.set(msg);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.set(''), 2600);
}

// ---- hash router -----------------------------------------------------------------------
const route = signal<string[]>(parse());
function parse(): string[] {
  return decodeURI(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
}
window.addEventListener('hashchange', () => { dock.set(null); route.set(parse()); });
export const useRoute = () => route.use();
export function go(path: string, replace = false) {
  const h = '#/' + path.replace(/^\//, '');
  if (replace) history.replaceState(null, '', h); else location.hash = h;
  if (replace) route.set(parse());
  window.scrollTo(0, 0);
}
export const back = (fallback: string) => { if (history.length > 1) history.back(); else go(fallback); };

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): T | undefined {
  const [val, setVal] = useState<T | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setVal(undefined);
    fn().then((v) => { if (live) setVal(v); }).catch(() => { /* shown as "loading" until retried */ });
    return () => { live = false; };
  }, deps);
  return val;
}

export function useStore<T>(sub: (f: () => void) => () => void, read: () => T): T {
  const [, force] = useState(0);
  useEffect(() => sub(() => force((n) => n + 1)), []);
  return read();
}
