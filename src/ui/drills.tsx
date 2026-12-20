// Small self-checking tasks used by the review session and the situation trainer.
import { useMemo, useRef, useState } from 'preact/hooks';
import { diff, judge, shuffle, tiles, type Verdict } from '../check';
import { Icon, PolishKeys } from './basic';

/** Arrange the words of a Polish sentence. */
export function Builder({ pl, onDone, extra }: { pl: string; onDone: (ok: boolean) => void; extra?: string[] }) {
  // tiles carry no capital letter and no punctuation: they must not give away the first and the last word
  const words = useMemo(() => bare(pl), [pl]);
  const pool = useMemo(() => {
    const own = new Set(words);
    const odd = [...new Set((extra || []).flatMap(bare))].filter((w) => !own.has(w) && w.length > 1);
    const all = [...words, ...shuffle(odd).slice(0, words.length <= 2 ? 3 : 2)];
    let p = shuffle(all.map((w, i) => ({ w, i })));
    if (words.length > 1 && p.slice(0, words.length).every((x, k) => x.i === k)) p = [...p.slice(1), p[0]];
    return p;
  }, [pl]);
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const done = result !== null;
  const check = () => {
    const ok = picked.map((i) => pool.find((x) => x.i === i)!.w).join(' ') === words.join(' ');
    setResult(ok);
    onDone(ok);
  };
  return (
    <div class="builder">
      <div class={`builder-line ${result === true ? 'ok' : result === false ? 'bad' : ''}`} lang="pl">
        {picked.map((i, k) => <button type="button" class="tile" disabled={done} onClick={() => setPicked(picked.filter((_, j) => j !== k))}>{pool.find((x) => x.i === i)!.w}</button>)}
        {!picked.length && <span class="placeholder">Торкайся слів у правильному порядку</span>}
      </div>
      <div class="builder-pool" lang="pl">
        {pool.map(({ w, i }) => <button type="button" class={`tile ${picked.includes(i) ? 'used' : ''}`} disabled={done || picked.includes(i)} onClick={() => setPicked([...picked, i])}>{w}</button>)}
      </div>
      {result === false && <div class="answer" lang="pl">Правильно: <b>{pl}</b></div>}
      {!done && <button type="button" class="btn primary wide" disabled={picked.length < words.length} onClick={check}>Перевірити</button>}
    </div>
  );
}

/** Words of a phrase as neutral tiles: "Dzień dobry, poproszę…" → dzień · dobry · poproszę. Names keep their capital. */
function bare(pl: string): string[] {
  return tiles(pl).map((w, i) => {
    const v = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    return i === 0 || /^(Pan|Pani|Państwo|Panie|Panowie)$/.test(v) ? v.toLowerCase() : v;
  }).filter(Boolean);
}

/** Type the Polish answer; shows exactly which letters were wrong. */
export function TypeAnswer({ accepted, onDone, placeholder }: { accepted: string[]; onDone: (v: Verdict) => void; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const check = () => {
    const v = judge(value, accepted);
    setVerdict(v);
    ref.current?.blur();
    onDone(v);
  };
  return (
    <div class="typer">
      <input
        ref={ref} type="text" lang="pl" value={value} readOnly={verdict !== null}
        class={verdict || ''} placeholder={placeholder || 'Напиши польською'}
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck={false} enterkeyhint="done"
        onInput={(e) => setValue((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && value.trim() && verdict === null) check(); }}
      />
      {verdict === null && <PolishKeys target={() => ref.current} />}
      {verdict === null && <button type="button" class="btn primary wide" disabled={!value.trim()} onClick={check}>Перевірити</button>}
      {verdict === 'ok' && <div class="result ok"><Icon name="check" /> Правильно</div>}
      {verdict !== null && verdict !== 'ok' && (
        <div class={`result ${verdict === 'near' ? 'near' : 'bad'}`}>
          {verdict === 'near' ? 'Майже: помилка лише в польських літерах.' : 'Неправильно.'}
          <div class="answer" lang="pl">{diff(value, accepted[0]).map((d) => <span class={d.ok ? '' : 'miss'}>{d.ch}</span>)}</div>
        </div>
      )}
    </div>
  );
}

/** Pick one of several answers. */
export function Choice({ options, correct, onDone }: { options: string[]; correct: string; onDone: (ok: boolean) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div class="choice">
      {options.map((o) => (
        <button
          type="button"
          class={`choice-opt ${picked !== null && o === correct ? 'ok' : ''} ${picked === o && o !== correct ? 'bad' : ''}`}
          disabled={picked !== null}
          onClick={() => { setPicked(o); onDone(o === correct); }}
        >{o}</button>
      ))}
    </div>
  );
}
