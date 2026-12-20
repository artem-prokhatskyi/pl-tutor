// Spaced repetition: a small SM-2 style scheduler over the cards kept in the store.
import type { Card } from './types';
import { get, update } from './store';

const DAY = 86400_000;
export type Rating = 'again' | 'hard' | 'good';

export const cardId = (kind: string, pl: string) => `${kind}:${pl.toLowerCase().trim()}`;

export function addCard(c: Pick<Card, 'kind' | 'pl' | 'uk' | 'src'> & Partial<Card>): boolean {
  const id = c.id || cardId(c.kind, c.kind === 'step' ? c.ref! : c.pl);
  if (get().cards[id]) return false;
  update((s) => {
    s.cards[id] = {
      added: Date.now(), due: c.due ?? 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0,
      ...c, id,
    } as Card;
  });
  return true;
}
export function removeCard(id: string) { update((s) => { delete s.cards[id]; }); }
export const hasCard = (kind: string, pl: string) => !!get().cards[cardId(kind, pl)];

/** Next interval in days for a rating — also shown on the answer buttons. */
export function nextInterval(c: Card, r: Rating): number {
  if (r === 'again') return 0;
  if (c.reps === 0) return r === 'hard' ? 1 : 2;
  if (c.ivl < 1) return r === 'hard' ? 1 : 2;
  if (r === 'hard') return Math.max(c.ivl + 1, Math.round(c.ivl * 1.3));
  return Math.max(c.ivl + 1, Math.round(c.ivl * c.ease));
}

export function rate(id: string, r: Rating) {
  update((s) => {
    const c = s.cards[id];
    if (!c) return;
    const ivl = nextInterval(c, r);
    if (r === 'again') { c.lapses++; c.ease = Math.max(1.5, c.ease - 0.2); c.reps = Math.min(c.reps, 1); c.ivl = 0; c.due = Date.now() + 5 * 60_000; }
    else {
      if (r === 'hard') c.ease = Math.max(1.5, c.ease - 0.1);
      c.reps++; c.ivl = ivl;
      // due at the start of that study day, so that a morning session finds it
      const d = new Date(Date.now() + ivl * DAY); d.setHours(4, 0, 0, 0);
      c.due = d.getTime();
    }
  });
}

export interface Queue { due: Card[]; fresh: Card[]; total: number }
/** Cards to study now: everything due, plus today's allowance of new cards. */
export function queue(now = Date.now()): Queue {
  const s = get();
  const cards = Object.values(s.cards);
  // a card that was never studied has due === 0; anything else is due once its time has come
  const due = cards.filter((c) => c.due > 0 && c.due <= now).sort((a, b) => a.due - b.due);
  const day = new Date(now - 4 * 3600_000); day.setHours(0, 0, 0, 0);
  const startOfDay = day.getTime() + 4 * 3600_000;
  const learnedToday = cards.filter((c) => ((c as any).first || 0) >= startOfDay).length;
  const allowance = Math.max(0, s.settings.newPerDay - learnedToday);
  const fresh = cards.filter((c) => c.kind !== 'step' && c.due === 0)
    .sort((a, b) => a.added - b.added).slice(0, allowance);
  return { due, fresh, total: due.length + fresh.length };
}
/** Remember the day a card was first studied (for the daily allowance of new cards). */
export function markFirst(id: string) {
  update((s) => { const c: any = s.cards[id]; if (c && !c.first) c.first = Date.now(); });
}

export function deckStats() {
  const cards = Object.values(get().cards).filter((c) => c.kind !== 'step');
  return {
    total: cards.length,
    fresh: cards.filter((c) => c.reps === 0).length,
    learning: cards.filter((c) => c.reps > 0 && c.ivl < 7).length,
    known: cards.filter((c) => c.ivl >= 7).length,
  };
}

/** A step the learner got wrong comes back tomorrow; solved cleanly it moves away and then leaves. */
export function scheduleStep(ref: string, title: string, perfect: boolean) {
  const id = cardId('step', ref);
  update((s) => {
    const c = s.cards[id];
    const at = (days: number) => { const d = new Date(Date.now() + days * DAY); d.setHours(4, 0, 0, 0); return d.getTime(); };
    if (!c) {
      if (perfect) return;
      s.cards[id] = { id, kind: 'step', pl: title, uk: '', src: 'steps', ref, added: Date.now(), due: at(1), ivl: 1, ease: 2.5, reps: 0, lapses: 1 };
    } else if (perfect) {
      c.reps++;
      if (c.reps >= 2) delete s.cards[id]; else { c.ivl = 4; c.due = at(4); }
    } else { c.reps = 0; c.lapses++; c.ivl = 1; c.due = at(1); }
  });
}
