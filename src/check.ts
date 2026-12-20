// Deterministic answer checking: no guessing, only comparison with the key.

const DIA: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
export const stripDia = (s: string) => s.replace(/[ąćęłńóśźż]/g, (ch) => DIA[ch]);

/** Case, spacing, quotes and final punctuation do not matter; letters do. */
export function norm(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[„”“"«»]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .trim()
    .replace(/[.,;:!?…\s]+$/g, '');
}

const UNIT = 'zł|zl|gr|kg|dag|g|l|ml|km|cm|mm|m|%|°c|°';
const PREP = /^(w|we|na|do|z|ze|o|u|po|za|od|przy|nad|pod|dla|przez) (?=\S)/;

/** Ways of writing the same answer: "5zł" = "5 zł", "08.30" = "8:30", "kawa, herbata" = "herbata i kawa". */
function canon(s: string): string {
  const v = norm(s)
    .replace(/\bzl\b/g, 'zł')
    .replace(new RegExp(`(\\d)\\s*(${UNIT})(?![a-ząćęłńóśźż])`, 'g'), '$1 $2')
    .replace(/\b0?(\d{1,2})[.:](\d{2})\b/g, '$1:$2')
    .replace(/(\d),(\d)/g, '$1.$2');
  // lists: the order and the separator do not matter
  return v.split(/\s*[,;]\s*|\s+i\s+/).map((x) => x.trim()).filter(Boolean).sort().join(', ');
}
function variants(s: string, key: boolean): string[] {
  const c = canon(s);
  const out = [c];
  // the unit is printed next to the gap: the number alone is enough
  const num = key && c.match(new RegExp(`^(\\d+(?:\\.\\d+)?) (?:${UNIT})$`));
  if (num) out.push(num[1]);
  // a preposition that stands before the gap may be repeated or left out
  if (PREP.test(c)) out.push(c.replace(PREP, ''));
  return out;
}

export type Verdict = 'ok' | 'near' | 'bad';

/** `near` = right letters but Polish diacritics are missing or wrong (l instead of ł…). */
export function judge(answer: string, accepted: string[]): Verdict {
  if (!norm(answer)) return 'bad';
  const mine = variants(answer, false);
  const keys = accepted.flatMap((k) => variants(k, true));
  if (mine.some((m) => keys.includes(m))) return 'ok';
  const plain = keys.map(stripDia);
  if (mine.some((m) => plain.includes(stripDia(m)))) return 'near';
  return 'bad';
}

/** Character-level difference for showing exactly where a typed answer went wrong. */
export function diff(answer: string, key: string): { ch: string; ok: boolean }[] {
  const a = answer.normalize('NFC'), b = key.normalize('NFC');
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
    dp[i][j] = a[i].toLowerCase() === b[j].toLowerCase() ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const out: { ch: string; ok: boolean }[] = [];
  let i = 0, j = 0;
  while (j < n) {
    if (i < m && a[i].toLowerCase() === b[j].toLowerCase()) { out.push({ ch: b[j], ok: true }); i++; j++; }
    else if (i < m && dp[i + 1][j] >= dp[i][j + 1]) i++;
    else { out.push({ ch: b[j], ok: false }); j++; }
  }
  return out;
}

export function shuffle<T>(arr: T[], seed = Math.random()): T[] {
  const a = arr.slice();
  let s = Math.floor(seed * 2147483647) || 1;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Words of a Polish phrase, for "build the sentence" tasks. */
export const tiles = (s: string) => s.replace(/[„”"«»]/g, '').split(/\s+/).filter(Boolean);

// ---- how alike two words sound (for listening quizzes) ----------------------------------
const GRAPH = ['dzi', 'dź', 'dż', 'dz', 'sz', 'si', 'rz', 'zi', 'cz', 'ci', 'ch', 'ni'];
/** Sounds that a Ukrainian ear mixes up. */
const ALIKE = [['s', 'sz', 'ś', 'si'], ['z', 'ż', 'ź', 'zi'], ['c', 'cz', 'ć', 'ci'], ['dz', 'dż', 'dź', 'dzi'], ['l', 'ł', 'w'], ['ą', 'o', 'om', 'on'], ['ę', 'e', 'en', 'em'], ['y', 'i', 'e'], ['ń', 'ni', 'n'], ['h', 'g', 'k'], ['p', 'b'], ['t', 'd'], ['a', 'o']];
const cls = new Map<string, number[]>();
ALIKE.forEach((g, i) => g.forEach((x) => cls.set(x, [...(cls.get(x) || []), i])));
/** Letters → sounds; spellings that sound the same (rz/ż, ó/u, ch/h) become one. */
export function sounds(w: string): string[] {
  const out: string[] = [];
  const v = w.toLowerCase().replace(/rz/g, 'ż').replace(/ó/g, 'u').replace(/ch/g, 'h');
  for (let i = 0; i < v.length;) {
    const g = GRAPH.find((x) => v.startsWith(x, i));
    out.push(g || v[i]);
    i += g ? g.length : 1;
  }
  return out;
}
/** 0 = sound the same; below 1 = differ only in sounds that are easy to confuse. */
export function soundGap(a: string[], b: string[]): number {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const x = a[i - 1], y = b[j - 1];
      const sub = x === y ? 0 : (cls.get(x) || []).some((k) => (cls.get(y) || []).includes(k)) ? 0.3 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
    }
    prev = cur;
  }
  return prev[n];
}
