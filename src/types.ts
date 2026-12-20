/** A node of converted lesson content (see tools/import-course.mjs for the vocabulary). */
export interface N {
  t: string;
  v?: string;
  c?: N[];
  src?: string;
  img?: string;
  k?: string;
  title?: string;
  audio?: string;
  avatar?: string;
  head?: string;
  right?: boolean;
  ok?: any;
  ex?: boolean;
  g?: string;
  a?: string;
  n?: string;
  multi?: boolean;
  /** gaps that accept their keys in any order share this id */
  set?: string;
  init?: N[];
  items?: any[];
  rows?: { c: N[]; h?: boolean; cs?: number; rs?: number }[][];
  xs?: number;
  type?: string;
  order?: string[];
  /** assigned when a step is loaded */
  _id?: string;
}

export interface Step { id: string; title: string; ex: string[]; c: N[] }
export interface Station { n: number; title: string; kind?: string; intro: N[]; steps: Step[] }
export interface Lesson { n: number; region: string; title: string; stations: Station[] }

export interface CourseIndexEntry {
  n: number; region: string; title: string;
  stations: { n: number; title: string; steps: { id: string; ex: number }[] }[];
}

export interface LessonUk {
  title: string;
  intro: string;
  stations: Record<string, { title: string; sum?: string[] }>;
  steps: Record<string, { title: string; help?: string }>;
  tr: Record<string, string>;
  vocab: { pl: string; uk: string; note?: string }[];
}

export interface Phrase { who?: 'me' | 'them'; pl: string; uk: string; note?: string; audio?: string; by?: string }
export interface Situation {
  id: string; title: string; pl: string; emoji: string; intro: string;
  sections: { title: string; phrases: Phrase[] }[];
  dialogs: { title: string; lines: { who: string; pl: string; uk: string }[] }[];
  words: { pl: string; uk: string; note?: string }[];
}
export interface SituationIndexEntry { id: string; title: string; pl: string; emoji: string; phrases: number; recorded: number }

export interface Card {
  id: string;
  kind: 'word' | 'phrase' | 'step';
  pl: string;
  uk: string;
  note?: string;
  audio?: string;
  img?: string;
  /** where it came from: "L3", "S:bank", "my" */
  src: string;
  /** for kind "step": lesson/station/stepId */
  ref?: string;
  added: number;
  due: number;
  ivl: number;
  ease: number;
  reps: number;
  lapses: number;
}
