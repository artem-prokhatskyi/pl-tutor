// Everything the learner produces lives here, in localStorage, as one JSON document.
// It can be exported to a file and imported back (Settings).
import type { Card } from './types';

export interface StepRec { done: number; first?: [number, number]; last?: [number, number] }
export interface DayRec { steps: number; reviews: number; speak: number; sit: number }

export interface State {
  v: 1;
  steps: Record<string, StepRec>;
  cards: Record<string, Card>;
  days: Record<string, DayRec>;
  /** lessons whose vocabulary was already offered to the review deck */
  vocabFrom: Record<string, number>;
  sit: Record<string, { opened?: number; trained?: number; best?: number }>;
  settings: { newPerDay: number; rate: number; showUk: boolean; autoplay: boolean; help: boolean };
  last?: { lesson: number; station: number; step: string };
}

const KEY = 'pl-tutor:v1';
const fresh = (): State => ({
  v: 1, steps: {}, cards: {}, days: {}, vocabFrom: {}, sit: {},
  settings: { newPerDay: 10, rate: 1, showUk: false, autoplay: true, help: true },
});

let state: State = load();
const subs = new Set<() => void>();

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const f = fresh();
      return { ...f, ...s, settings: { ...f.settings, ...(s.settings || {}) } };
    }
  } catch { /* corrupted or unavailable storage: start clean */ }
  return fresh();
}

let timer: number | undefined;
function persist() {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full */ }
  }, 150);
}
window.addEventListener('pagehide', () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
});

export const get = () => state;
export function update(fn: (s: State) => void) {
  fn(state);
  state = { ...state };
  persist();
  subs.forEach((f) => f());
}
export function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

export const dayKey = (t = Date.now()) => {
  const d = new Date(t - 4 * 3600_000); // the study day rolls over at 04:00
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export function today(): DayRec {
  return state.days[dayKey()] || { steps: 0, reviews: 0, speak: 0, sit: 0 };
}
export function bump(field: keyof DayRec, by = 1) {
  update((s) => {
    const k = dayKey();
    const d = s.days[k] || { steps: 0, reviews: 0, speak: 0, sit: 0 };
    d[field] += by;
    s.days[k] = d;
  });
}
export function streak(): number {
  let n = 0;
  const active = (k: string) => { const d = state.days[k]; return !!d && d.steps + d.reviews + d.speak + d.sit > 0; };
  let t = Date.now();
  if (!active(dayKey(t))) t -= 86400_000; // today not started yet: the streak is still alive
  while (active(dayKey(t))) { n++; t -= 86400_000; }
  return n;
}

export const stepKey = (lesson: number, station: number, id: string) => `${lesson}/${station}/${id}`;

export function exportData(): string { return JSON.stringify(state, null, 1); }
export function importData(json: string) {
  const s = JSON.parse(json);
  if (!s || s.v !== 1 || typeof s.steps !== 'object' || typeof s.cards !== 'object') throw new Error('Це не файл прогресу цього застосунку');
  const f = fresh();
  state = { ...f, ...s, settings: { ...f.settings, ...(s.settings || {}) } };
  persist();
  subs.forEach((fn) => fn());
}
export function resetAll() {
  state = fresh();
  persist();
  subs.forEach((fn) => fn());
}
