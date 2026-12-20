// Word lookup for the word card: lemma, grammatical description of the tapped form in
// Ukrainian, and the inflection table. Data: PoliMorf, prepared by tools/build-morph.mjs.
const BASE = import.meta.env.BASE_URL;

export interface Lemma { l: string; p: string; g?: string; f?: any; c?: string[] }
interface Morph { lemmas: Lemma[]; forms: Record<string, [number, string][]> }
let data: Promise<Morph> | null = null;
export const loadMorph = () => (data ??= fetch(`${BASE}content/morph.json`).then((r) => r.json()).catch(() => { data = null; return { lemmas: [], forms: {} }; }));

export interface Reading { lemma: Lemma; tags: string[]; desc: string[] }

export async function lookup(word: string): Promise<Reading[]> {
  const m = await loadMorph();
  const w = word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  const hit = m.forms[w.toLowerCase()] || m.forms[w];
  if (!hit) return [];
  return hit.map(([i, t]: [number, string]) => {
    const tags = t.split('|');
    return { lemma: m.lemmas[i], tags, desc: [...new Set(tags.map(describe).filter(Boolean))].slice(0, 4) };
  });
}

export const CASES = ['nom', 'gen', 'dat', 'acc', 'inst', 'loc', 'voc'] as const;
export const CASE_UK: Record<string, string> = { nom: 'називний', gen: 'родовий', dat: 'давальний', acc: 'знахідний', inst: 'орудний', loc: 'місцевий', voc: 'кличний' };
export const CASE_PL: Record<string, string> = { nom: 'mianownik', gen: 'dopełniacz', dat: 'celownik', acc: 'biernik', inst: 'narzędnik', loc: 'miejscownik', voc: 'wołacz' };
export const CASE_Q: Record<string, string> = { nom: 'kto? co?', gen: 'kogo? czego?', dat: 'komu? czemu?', acc: 'kogo? co?', inst: 'kim? czym?', loc: 'o kim? o czym?', voc: 'o!' };

export const POS_UK: Record<string, string> = {
  subst: 'іменник', adj: 'прикметник', verb: 'дієслово', adv: 'прислівник', prep: 'прийменник', conj: 'сполучник',
  comp: 'сполучник', qub: 'частка', num: 'числівник', ppron12: 'займенник', ppron3: 'займенник', siebie: 'займенник',
  interj: 'вигук', pred: 'присудкове слово', burk: 'слово у сталому виразі', numcol: 'збірний числівник', adjp: 'прикметник', adja: 'прикметник',
};
const GENDER_UK: Record<string, string> = { m1: 'чол. рід (особа)', m2: 'чол. рід (істота)', m3: 'чол. рід', f: 'жін. рід', n: 'сер. рід', n1: 'сер. рід', n2: 'сер. рід', p1: 'лише множина', p2: 'лише множина', p3: 'лише множина' };
export const genderUk = (g?: string) => (g ? GENDER_UK[g] || '' : '');
/** The demonstrative that shows a noun's gender: ten / ta / to. */
export const genderWord = (g?: string) => (!g ? '' : g.startsWith('m') ? 'ten' : g === 'f' ? 'ta' : g.startsWith('n') ? 'to' : 'te');

const NUM_UK: Record<string, string> = { sg: 'однина', pl: 'множина' };
const PERS_UK: Record<string, string> = { pri: '1-ша особа', sec: '2-га особа', ter: '3-тя особа' };
const cases = (s: string) => s.split('.').filter((c) => CASE_UK[c]).map((c) => `${CASE_UK[c]} (${CASE_PL[c]})`).join(' / ');
function genders(s: string, number: string): string {
  if (s === '_') return '';
  const g = s.split('.');
  if (number === 'pl') return g.includes('m1') || g.includes('p1') ? (g.length === 1 || g.every((x) => x === 'm1' || x === 'p1') ? 'чоловічо-особова форма' : '') : 'нечоловічо-особова форма';
  const set = new Set(g.map((x) => (x.startsWith('m') ? 'чол.' : x === 'f' ? 'жін.' : 'сер.')));
  return set.size === 3 ? '' : [...set].join('/') + ' рід';
}

/** A human description of one grammatical tag, e.g. "subst:sg:loc:m3" -> "однина, місцевий (miejscownik)". */
export function describe(tag: string): string {
  const [base, extra] = tag.split('+');
  const p = base.split(':');
  const join = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(', ');
  switch (p[0]) {
    case 'subst': case 'depr': return join(NUM_UK[p[1]], cases(p[2] || ''));
    case 'adj': return join(NUM_UK[p[1]], cases(p[2] || ''), genders(p[3] || '_', p[1]), p[4] === 'com' ? 'вищий ступінь' : p[4] === 'sup' ? 'найвищий ступінь' : '');
    case 'adja': case 'adjp': case 'adjc': return 'особлива форма прикметника';
    case 'ppron12': return join(NUM_UK[p[1]], cases(p[2] || ''), PERS_UK[p[4]]);
    case 'ppron3': return join(NUM_UK[p[1]], cases(p[2] || ''), genders(p[3] || '_', p[1]), p[6] === 'praep' ? 'після прийменника' : '');
    case 'siebie': return cases(p[1] || '');
    case 'num': return join(cases(p[2] || ''), genders(p[3] || '_', 'sg'));
    case 'fin': return join(p[3] === 'perf' ? 'майбутній час (доконаний вид)' : 'теперішній час', PERS_UK[p[2]], NUM_UK[p[1]]);
    case 'bedzie': return join('майбутній час', PERS_UK[p[2]], NUM_UK[p[1]]);
    case 'praet': {
      const g = p[1] === 'pl' ? (p[2].split('.').includes('m1') ? 'чоловічо-особова форма' : 'нечоловічо-особова форма') : genders(p[2], 'sg');
      if (extra?.startsWith('cond:')) return join('умовний спосіб', NUM_UK[p[1]], g);
      const person = extra ? PERS_UK[extra.split(':')[1]] : '3-тя особа';
      return join('минулий час', person, NUM_UK[p[1]], g);
    }
    case 'inf': return 'інфінітив';
    case 'impt': return join('наказовий спосіб', PERS_UK[p[2]], NUM_UK[p[1]]);
    case 'imps': return 'безособова форма минулого часу (-no/-to)';
    case 'ger': return join('віддієслівний іменник', NUM_UK[p[1]], cases(p[2] || ''));
    case 'pact': return join('активний дієприкметник', NUM_UK[p[1]], cases(p[2] || ''));
    case 'ppas': return join('пасивний дієприкметник', NUM_UK[p[1]], cases(p[2] || ''));
    case 'pcon': return 'дієприслівник (-ąc)';
    case 'pant': return 'дієприслівник минулого часу';
    case 'adv': return p[1] === 'com' ? 'вищий ступінь' : p[1] === 'sup' ? 'найвищий ступінь' : '';
    case 'prep': return `вимагає: ${cases(p[1] || '')}`;
    case 'winien': return 'форма «повинен»';
    default: return '';
  }
}

export const aspectUk = (a?: string) => (a === 'perf' ? 'доконаний вид' : a === 'imperf' ? 'недоконаний вид' : '');

/** Which cells of a paradigm equal the tapped form — to highlight it in the table. */
export const sameForm = (cell: string, form: string) => cell.split(' / ').some((x) => x.toLowerCase() === form.toLowerCase());
