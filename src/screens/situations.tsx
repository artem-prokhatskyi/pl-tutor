import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Phrase, Situation } from '../types';
import { labelKey, loadIndex, loadSituation, loadSituations } from '../content';
import { shuffle, tiles, type Verdict } from '../check';
import { bump, get, subscribe, update } from '../store';
import { addCard, hasCard } from '../srs';
import { play, stop } from '../audio';
import { go, say, useAsync, useStore } from '../ui';
import { Icon, Loading, Pl, PlayBtn, Progress, Rich, Speak, TopBar } from '../ui/basic';
import { Builder, Choice, TypeAnswer } from '../ui/drills';
import { VocabList } from './course';

export function Situations() {
  const list = useAsync(loadSituations, []);
  const sit = useStore(subscribe, () => get().sit);
  if (!list) return <Loading />;
  return (
    <div class="screen">
      <h1>Ситуації</h1>
      <p class="lead">Що тобі скажуть і що сказати самому — у магазині, банку, уженді, в лікаря. Відкрий перед справою або проходь як урок, а потім потренуй.</p>
      <div class="grid2">
        {list.map((s) => (
          <button type="button" class="card sit-card" onClick={() => go(`situation/${s.id}`)}>
            <div class="sit-emoji">{s.emoji}</div>
            <div class="card-title">{s.title}</div>
            <div class="card-sub" lang="pl">{s.pl}</div>
            <div class="sit-meta">{s.phrases} фраз{s.recorded ? ` · ${s.recorded} зі звуком` : ''}{sit[s.id]?.trained ? ' · ✓' : ''}</div>
          </button>
        ))}
      </div>
      <p class="credit">Записи речень: Tatoeba (автори вказані в «Налаштування → Джерела»), ліцензії CC BY-NC-ND / CC BY-NC — лише для некомерційного користування. Фрази без кнопки звуку записів не мають.</p>
    </div>
  );
}

function PhraseRow({ p }: { p: Phrase }) {
  const [chain, setChain] = useState(false);
  return (
    <div class={`phrase ${p.who || ''}`}>
      <div class="phrase-who">{p.who === 'them' ? 'почуєш' : p.who === 'me' ? 'скажеш' : ''}</div>
      <div class="grow">
        <div class="phrase-pl" lang="pl"><Pl text={p.pl} tr={p.uk} /></div>
        <div class="phrase-uk">{p.uk}</div>
        {p.note && <Rich text={p.note} cls="phrase-note" />}
      </div>
      {p.audio && <PlayBtn file={p.audio} label={p.pl} />}
      {!p.audio && <button type="button" class={`iconbtn chain-toggle ${chain ? 'on' : ''}`} onClick={() => setChain(!chain)} aria-label="Послухати по словах"><Icon name="play" /></button>}
      {chain && <div class="phrase-chain"><WordChain pl={p.pl} /></div>}
    </div>
  );
}

export function SituationScreen({ id }: { id: string }) {
  const s = useAsync(() => loadSituation(id), [id]);
  const [open, setOpen] = useState<number | null>(0);
  useEffect(() => { update((st) => { st.sit[id] = { ...(st.sit[id] || {}), opened: Date.now() }; }); }, [id]);
  if (!s) return <Loading />;
  const all = s.sections.flatMap((x) => x.phrases);
  const saved = all.filter((p) => hasCard('phrase', p.pl)).length;
  return (
    <div class="screen">
      <TopBar title={s.title} sub={s.pl} onBack={() => go('situations')} />
      <div class="sit-hero"><span>{s.emoji}</span><h1>{s.title}</h1></div>
      <Rich text={s.intro} cls="lead" />
      <button type="button" class="btn primary wide" onClick={() => go(`situation/${id}/train`)}>Тренувати всю ситуацію</button>

      {s.sections.map((sec, i) => (
        <section class="block">
          <button type="button" class="block-head" onClick={() => setOpen(open === i ? null : i)}>
            <span>{sec.title}</span><span class="muted">{sec.phrases.length} <Icon name={open === i ? 'up' : 'down'} /></span>
          </button>
          {open === i && (
            <>
              {sec.phrases.map((p) => <PhraseRow p={p} />)}
              <button type="button" class="btn wide" onClick={() => go(`situation/${id}/train/${i}`)}>Тренувати цей розділ</button>
            </>
          )}
        </section>
      ))}

      {s.dialogs.length > 0 && <h2>Діалоги</h2>}
      {s.dialogs.map((d) => <Dialog d={d} />)}

      {s.words.length > 0 && (
        <section class="block">
          <div class="block-title">Ключові слова</div>
          <VocabList words={s.words} />
          <button type="button" class="btn wide" onClick={() => {
            let k = 0;
            for (const w of s.words) if (addCard({ kind: 'word', pl: w.pl, uk: w.uk, note: w.note, src: `S:${id}` })) k++;
            say(k ? `Додано слів: ${k}` : 'Ці слова вже в повторенні');
          }}>Додати слова до повторення</button>
        </section>
      )}
      <p class="credit">У повторенні з цієї ситуації: {saved} з {all.length} фраз. Фрази додаються після тренування.</p>
    </div>
  );
}

function Dialog({ d }: { d: Situation['dialogs'][number] }) {
  const [uk, setUk] = useState(false);
  const first = d.lines[0]?.who;
  return (
    <section class="block dialog">
      <div class="block-head static"><span>{d.title}</span><button type="button" class={`chipbtn ${uk ? 'on' : ''}`} onClick={() => setUk(!uk)}>Переклад</button></div>
      {d.lines.map((l) => (
        <div class={`n-bub ${l.who === first ? '' : 'right'}`}>
          <div class="bub-body">
            <div class="bub-head">{l.who}</div>
            <div lang="pl"><Pl text={l.pl} tr={l.uk} /></div>
            {uk && <div class="uk">{l.uk}</div>}
          </div>
        </div>
      ))}
    </section>
  );
}

// ---- trainer ---------------------------------------------------------------------------
type TaskKind = 'meaning' | 'build' | 'cloze';
interface Task { p: Phrase; kind: TaskKind; retry?: boolean }

/** The word to hide in a gap task: a key word of the situation if the phrase has one, otherwise the longest. */
const POLITE = /^(przepraszam|proszę|dziękuję|dzień|dobry|widzenia|bardzo|jestem|chciałbym|chciałabym|poproszę)$/i;
function clozeWord(pl: string, keys?: Set<string>): string | null {
  const words = pl.replace(/[.,!?…„”":;()]/g, '').split(/\s+/).filter((w) => /^\p{L}{4,}$/u.test(w));
  if (!words.length) return null;
  const stem = (w: string) => w.toLowerCase().slice(0, Math.max(4, w.length - 3));
  const key = keys && words.find((w) => keys.has(stem(w)));
  if (key) return key;
  const rest = words.filter((w) => !POLITE.test(w));
  return (rest.length ? rest : words).sort((a, b) => b.length - a.length)[0];
}
const keyStems = (s: Situation) => new Set(s.words.flatMap((w) => w.pl.split(/[\s,\/]+/)).filter((w) => w.length >= 4).map((w) => w.toLowerCase().slice(0, Math.max(4, w.length - 3))));

/** No sentence recording: the phrase can still be heard word by word from single-word recordings. */
function WordChain({ pl }: { pl: string }) {
  const index = useAsync(loadIndex, []);
  if (!index) return null;
  const parts = tiles(pl).map((w) => ({ w, file: index.audio[labelKey(w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))] }));
  const have = parts.filter((x) => x.file);
  if (have.length < Math.max(1, Math.ceil(parts.length / 2))) return null;
  const run = (i: number) => { const x = have[i]; if (x) play(x.file!, { onEnd: () => run(i + 1) }); };
  return (
    <div class="chain">
      <button type="button" class="pill" onClick={() => run(0)}><Icon name="play" /> По словах</button>
      <span class="chain-words" lang="pl">{parts.map((x) => (x.file ? <button type="button" class="chain-w" onClick={() => play(x.file!)}>{x.w}</button> : <span class="chain-w none">{x.w}</span>))}</span>
    </div>
  );
}

function plan(s: Situation, section?: number): Task[] {
  const pool = section !== undefined && s.sections[section] ? s.sections[section].phrases : s.sections.flatMap((x) => x.phrases);
  // prefer phrases not yet in the review deck
  const fresh = pool.filter((p) => !hasCard('phrase', p.pl));
  const size = section !== undefined ? 10 : 12;
  const from = shuffle(fresh.length >= 6 ? fresh : pool);
  // what you will hear is trained by ear: recorded phrases go first
  const heard = from.filter((p) => p.who === 'them' && p.audio).slice(0, Math.ceil(size / 3));
  const chosen = shuffle([...heard, ...from.filter((p) => !heard.includes(p)).slice(0, size - heard.length)]);
  const keys = keyStems(s);
  return chosen.map((p, i) => {
    const n = tiles(p.pl).length;
    if (p.who === 'them') return { p, kind: 'meaning' as TaskKind };
    if (n >= 2 && n <= 9) return { p, kind: (i % 3 === 2 && n > 2 && clozeWord(p.pl, keys) ? 'cloze' : 'build') as TaskKind };
    if (clozeWord(p.pl, keys) && n > 1) return { p, kind: 'cloze' as TaskKind };
    return { p, kind: 'meaning' as TaskKind };
  });
}

export function Train({ id, section }: { id: string; section?: string }) {
  const s = useAsync(() => loadSituation(id), [id]);
  const [round, setRound] = useState(0);
  if (!s) return <Loading />;
  return <TrainRun key={`${id}/${section}/${round}`} again={() => setRound(round + 1)} s={s} section={section !== undefined ? Number(section) : undefined} />;
}

function TrainRun({ s, section, again }: { s: Situation; section?: number; again: () => void }) {
  const [tasks, setTasks] = useState<Task[]>(() => plan(s, section));
  const [pos, setPos] = useState(0);
  const [answered, setAnswered] = useState<boolean | null>(null);
  const [right, setRight] = useState(0);
  const first = useMemo(() => tasks.filter((t) => !t.retry).length, []);
  const all = useMemo(() => s.sections.flatMap((x) => x.phrases), [s]);
  const task = tasks[pos];

  useEffect(() => () => stop(), []);
  useEffect(() => {
    setAnswered(null);
    if (task?.kind === 'meaning' && task.p.audio) play(task.p.audio);
  }, [pos]);

  const done = (ok: boolean) => {
    setAnswered(ok);
    if (ok && !task.retry) setRight((n) => n + 1);
    if (!ok && !task.retry) setTasks((t) => [...t, { ...task, retry: true }]);
    if (task.p.audio && task.kind !== 'meaning') play(task.p.audio);
  };

  if (!task) {
    return <TrainEnd again={again} s={s} right={right} total={first} phrases={[...new Set(tasks.map((t) => t.p))]} />;
  }
  // wrong answers come from the same part of the situation, so they cannot be ruled out by topic alone
  const mates = (s.sections.find((x) => x.phrases.includes(task.p))?.phrases || []).filter((x) => x.uk !== task.p.uk);
  const others = [...shuffle(mates.filter((x) => x.who === task.p.who)), ...shuffle(mates.filter((x) => x.who !== task.p.who)), ...shuffle(all.filter((x) => x.uk !== task.p.uk && !mates.includes(x)))];
  const options = task.kind === 'meaning' ? shuffle([task.p.uk, ...[...new Set(others.map((x) => x.uk))].slice(0, 3)]) : [];
  const hidden = task.kind === 'cloze' ? clozeWord(task.p.pl, keyStems(s))! : '';
  const byEar = task.kind === 'meaning' && task.p.who === 'them' && !!task.p.audio;
  const section_ = s.sections.find((x) => x.phrases.includes(task.p));
  const tileExtra = (section_?.phrases || all).filter((x) => x !== task.p).map((x) => x.pl);
  return (
    <div class="screen review">
      <TopBar title={s.title} sub={`${pos + 1} з ${tasks.length}`} onBack={() => go(`situation/${s.id}`)} />
      <Progress value={pos} max={tasks.length} />
      <div class="flash" key={pos}>
        {task.retry && <div class="badge">ще раз</div>}
        {task.kind === 'meaning' && (
          <>
            <div class="badge">{byEar ? 'тобі кажуть — послухай і зрозумій' : task.p.who === 'them' ? 'тобі кажуть — що це означає?' : 'що це означає?'}</div>
            {task.p.audio && <div class="center"><PlayBtn file={task.p.audio} label={task.p.pl} big /></div>}
            {byEar && answered === null
              ? <Peek pl={task.p.pl} />
              : <div class="card-pl" lang="pl"><Pl text={task.p.pl} /></div>}
            <MemoChoice options={options} correct={task.p.uk} onDone={done} />
          </>
        )}
        {task.kind === 'build' && (
          <>
            <div class="badge">скажи польською</div>
            <div class="card-uk prompt">{task.p.uk}</div>
            <Builder pl={task.p.pl} extra={tileExtra} onDone={done} />
          </>
        )}
        {task.kind === 'cloze' && (
          <>
            <div class="badge">допиши слово</div>
            <div class="card-uk prompt">{task.p.uk}</div>
            <div class="card-pl small" lang="pl">{task.p.pl.replace(hidden, '＿＿＿')}</div>
            <TypeAnswer accepted={[hidden]} placeholder="пропущене слово" onDone={(v: Verdict) => done(v === 'ok')} />
          </>
        )}
        {answered !== null && (
          <>
            {task.kind !== 'meaning' && <div class="card-pl small" lang="pl"><Pl text={task.p.pl} tr={task.p.uk} /></div>}
            {task.p.note && <Rich text={task.p.note} cls="card-note" />}
            {!task.p.audio && <WordChain pl={task.p.pl} />}
            {task.p.who !== 'them' && <><div class="label">Тепер скажи це вголос:</div><Speak file={task.p.audio} label={task.p.pl} /></>}
            <div class="flash-foot"><button type="button" class="btn primary wide" onClick={() => { stop(); setPos(pos + 1); window.scrollTo(0, 0); }}>Далі <Icon name="next" /></button></div>
          </>
        )}
      </div>
    </div>
  );
}
/** A phrase to understand by ear: the text stays hidden unless the learner asks for it. */
function Peek({ pl }: { pl: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <div class="card-pl" lang="pl"><Pl text={pl} /></div>;
  return <button type="button" class="peek" onClick={() => setOpen(true)}>Не розчув — показати текст</button>;
}

/** Keeps the shuffled options stable while the task is on screen. */
function MemoChoice({ options, correct, onDone }: { options: string[]; correct: string; onDone: (ok: boolean) => void }) {
  const opts = useMemo(() => options, [correct]);
  return <Choice options={opts} correct={correct} onDone={onDone} />;
}

function TrainEnd({ s, right, total, phrases, again }: { again: () => void; s: Situation; right: number; total: number; phrases: Phrase[] }) {
  const added = useMemo(() => {
    let k = 0;
    for (const p of phrases) if (addCard({ kind: 'phrase', pl: p.pl, uk: p.uk, note: p.note, audio: p.audio, src: `S:${s.id}` })) k++;
    update((st) => { st.sit[s.id] = { ...(st.sit[s.id] || {}), trained: Date.now(), best: Math.max(st.sit[s.id]?.best || 0, total ? Math.round((right / total) * 100) : 0) }; });
    bump('sit');
    return k;
  }, []);
  return (
    <div class="screen">
      <TopBar title={s.title} onBack={() => go(`situation/${s.id}`)} />
      <div class="empty">
        <h2>Тренування завершено</h2>
        <p>З першої спроби: {right} з {total}.</p>
        {added > 0 && <p>До повторення додано фраз: {added}. Вони повертатимуться з інтервалами, доки не запам'ятаються.</p>}
        <button type="button" class="btn primary" onClick={again}>Ще одне тренування</button>
        <button type="button" class="btn" onClick={() => go(`situation/${s.id}`)}>До ситуації</button>
      </div>
    </div>
  );
}
