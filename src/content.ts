import type { CourseIndexEntry, Lesson, LessonUk, N, Situation, SituationIndexEntry } from './types';

const BASE = import.meta.env.BASE_URL;
export const audioUrl = (file: string) => (file.includes('/') ? `${BASE}media/${file}` : `${BASE}media/a/${file}`);
export const imgUrl = (file: string) => `${BASE}media/i/${file}`;

const cache = new Map<string, Promise<any>>();
function json<T>(path: string, fallback?: T): Promise<T> {
  if (!cache.has(path)) {
    cache.set(path, fetch(`${BASE}content/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    }).catch((e) => {
      cache.delete(path);
      if (fallback !== undefined) return fallback;
      throw e;
    }));
  }
  return cache.get(path)!;
}

export const loadCourse = () => json<CourseIndexEntry[]>('course.json');

/** Gives every interactive node a stable id, so that answers can be stored by id. */
function assignIds(nodes: N[], prefix: string) {
  let i = 0;
  const walk = (n: N) => {
    if (['ex', 'opt', 'in', 'slot', 'chip', 'sort', 'ord', 'sw'].includes(n.t)) n._id = `${prefix}${i++}`;
    n.c?.forEach(walk);
    n.init?.forEach(walk);
    if (n.t === 'list') n.items?.forEach((it: N[]) => it.forEach(walk));
    if (n.t === 'sort') n.items?.forEach((it: { c: N[] }) => it.c.forEach(walk));
    n.rows?.forEach((r) => r.forEach((cell) => cell.c.forEach(walk)));
  };
  nodes.forEach(walk);
}

export async function loadLesson(n: number): Promise<Lesson> {
  const key = `lesson-${n}.json`;
  const fresh = !cache.has(key);
  const lesson = await json<Lesson>(key);
  if (fresh) for (const s of lesson.stations) for (const st of s.steps) assignIds(st.c, 'n');
  return lesson;
}

const EMPTY_UK: LessonUk = { title: '', intro: '', stations: {}, steps: {}, tr: {}, vocab: [] };
export const loadLessonUk = (n: number) => json<LessonUk>(`uk/lesson-${n}.json`, EMPTY_UK);

export interface ContentIndex { audio: Record<string, string>; pics: Record<string, string>; lesson: Record<string, number> }
export const loadIndex = () => json<ContentIndex>('index.json', { audio: {}, pics: {}, lesson: {} });

export interface UkIndex { lessons: Record<string, { title: string }> }
export const loadUkIndex = () => json<UkIndex>('uk-index.json', { lessons: {} });
export const loadCredits = () => json<Record<string, { license: string; n: number }>>('credits.json', {});
export const loadWordCredits = () => json<Record<string, number>>('credits-words.json', {});
export const loadMediaList = () => json<{ files: string[]; bytes: number }>('media-list.json', { files: [], bytes: 0 });

export const loadSituations = () => json<SituationIndexEntry[]>('situations.json', []);
export const loadSituation = (id: string) => json<Situation>(`situations/${id}.json`);

export interface PhonSound {
  id: string; sign: string; uk: string; tip?: string; audio?: string;
  words: { pl: string; uk?: string; audio?: string }[];
}
export interface Phonetics {
  intro: string;
  rules: { title: string; text: string }[];
  extra: { label: string; uk: string; audio: string }[];
  groups: { title: string; note?: string; sounds: PhonSound[] }[];
}
export const loadPhonetics = () => json<Phonetics>('phonetics.json');

export interface LemmaDict { [lemma: string]: string }
export const loadDict = () => json<LemmaDict>('dict.json', {});

/** Normalised key used to find a recording or a picture for a word or phrase. */
export const labelKey = (s: string) => s.toLowerCase().replace(/[.!?…]+$/, '').replace(/\s+/g, ' ').trim();
