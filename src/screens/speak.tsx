// Pronunciation: the sounds with recordings, the reading rules, a "say it aloud" trainer
// and a listening quiz. Only real recordings are used.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadDict, loadIndex, loadPhonetics, loadSituations, loadSituation, type PhonSound, type Phonetics } from '../content';
import { shuffle, soundGap, sounds } from '../check';
import { play, stop } from '../audio';
import { bump, get } from '../store';
import { go, useAsync } from '../ui';
import { Icon, Loading, Pl, PlayBtn, Progress, Rich, Speak } from '../ui/basic';

const TABS: [string, string][] = [['', 'Звуки'], ['rules', 'Правила'], ['train', 'Уголос'], ['ear', 'На слух']];

export function SpeakScreen({ tab }: { tab?: string }) {
  const ph = useAsync(loadPhonetics, []);
  if (!ph) return <Loading />;
  const t = tab || '';
  return (
    <div class="screen">
      <h1>Вимова</h1>
      <div class="seg">
        {TABS.map(([id, label]) => <button type="button" class={t === id ? 'on' : ''} onClick={() => go(id ? `speak/${id}` : 'speak', true)}>{label}</button>)}
      </div>
      {t === '' && <Sounds ph={ph} />}
      {t === 'rules' && <Rules ph={ph} />}
      {t === 'train' && <Aloud />}
      {t === 'ear' && <Ear ph={ph} />}
    </div>
  );
}

function Sounds({ ph }: { ph: Phonetics }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <Rich text={ph.intro} cls="lead" />
      {ph.groups.map((g) => (
        <section class="block">
          <div class="block-title">{g.title}</div>
          {g.note && <p class="muted small">{g.note}</p>}
          {g.sounds.map((s) => <SoundRow s={s} open={open === s.id} toggle={() => setOpen(open === s.id ? null : s.id)} />)}
        </section>
      ))}
      {ph.extra.length > 0 && (
        <section class="block">
          <div class="block-title">Порівняй на слух</div>
          {ph.extra.map((x) => (
            <div class="vocab-row">
              <div class="grow"><div class="vocab-pl" lang="pl">{x.label}</div><div class="vocab-uk">{x.uk}</div></div>
              <PlayBtn file={x.audio} label={x.label} />
            </div>
          ))}
        </section>
      )}
      <p class="credit">Записи: «Po polsku po Polsce» (CC BY 3.0 PL).</p>
    </>
  );
}

function SoundRow({ s, open, toggle }: { s: PhonSound; open: boolean; toggle: () => void }) {
  return (
    <div class={`sound ${open ? 'open' : ''}`}>
      <div class="sound-head" onClick={toggle} role="button">
        {s.audio ? <PlayBtn file={s.audio} label={s.sign} /> : <span class="playbtn-space" />}
        <div class="sound-sign" lang="pl">{s.sign}</div>
        <div class="grow sound-uk">{s.uk}</div>
        <Icon name={open ? 'up' : 'down'} />
      </div>
      {open && (
        <div class="sound-body">
          {s.tip && <Rich text={s.tip} cls="tip" />}
          {s.words.map((w) => (
            <div class="vocab-row">
              <div class="grow"><div class="vocab-pl" lang="pl"><Pl text={w.pl} tr={w.uk} /></div><div class="vocab-uk">{w.uk}</div></div>
              {w.audio && <PlayBtn file={w.audio} label={w.pl} />}
            </div>
          ))}
          <p class="muted small">Після прослуховування з'явиться панель унизу: 0.75× — повільніше, мікрофон — записати себе й порівняти.</p>
        </div>
      )}
    </div>
  );
}

function Rules({ ph }: { ph: Phonetics }) {
  return (
    <>
      {ph.rules.map((r) => (
        <section class="block">
          <div class="block-title">{r.title}</div>
          <Rich text={r.text} />
        </section>
      ))}
    </>
  );
}

interface Clip { pl: string; uk?: string; audio: string }

/** Everything recorded that the learner has met: course words first, then situation phrases. */
async function clips(kind: 'words' | 'phrases'): Promise<Clip[]> {
  if (kind === 'words') {
    const ph = await loadPhonetics();
    const out = new Map<string, Clip>();
    for (const g of ph.groups) for (const s of g.sounds) for (const w of s.words) if (w.audio) out.set(w.pl, { pl: w.pl, uk: w.uk, audio: w.audio });
    for (const c of Object.values(get().cards)) if (c.audio && c.kind === 'word') out.set(c.pl, { pl: c.pl, uk: c.uk, audio: c.audio });
    return [...out.values()];
  }
  const list = await loadSituations();
  const opened = list.filter((s) => get().sit[s.id]?.opened);
  const use = (opened.length ? opened : list.slice(0, 2)).slice(0, 6);
  const sits = await Promise.all(use.map((s) => loadSituation(s.id)));
  const out: Clip[] = [];
  for (const s of sits) for (const sec of s.sections) for (const p of sec.phrases) if (p.audio && p.who !== 'them') out.push({ pl: p.pl, uk: p.uk, audio: p.audio });
  for (const c of Object.values(get().cards)) if (c.audio && c.kind === 'phrase' && !out.some((x) => x.pl === c.pl)) out.push({ pl: c.pl, uk: c.uk, audio: c.audio });
  return out;
}

function Aloud() {
  const [kind, setKind] = useState<'words' | 'phrases'>('words');
  const [round, setRound] = useState(0);
  const all = useAsync(() => clips(kind), [kind]);
  const set = useMemo(() => (all ? shuffle(all).slice(0, 10) : []), [all, round]);
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [set]);
  useEffect(() => () => stop(), []);
  if (!all) return <Loading />;
  const c = set[i];
  return (
    <>
      <p class="lead">Послухай → скажи вголос і запиши → порівняй із носієм. Запис лишається тільки на телефоні.</p>
      <div class="seg small">
        <button type="button" class={kind === 'words' ? 'on' : ''} onClick={() => setKind('words')}>Слова</button>
        <button type="button" class={kind === 'phrases' ? 'on' : ''} onClick={() => setKind('phrases')}>Фрази</button>
      </div>
      {!c && set.length > 0 && (
        <div class="empty">
          <h2>Готово</h2>
          <p>Ти проговорив {set.length} {kind === 'words' ? 'слів' : 'фраз'}.</p>
          <button type="button" class="btn primary" onClick={() => setRound(round + 1)}>Ще 10</button>
        </div>
      )}
      {!set.length && <div class="empty"><p>Тут з'являться записані фрази із ситуацій, які ти відкривав.</p></div>}
      {c && (
        <div class="flash" key={c.pl + round}>
          <Progress value={i} max={set.length} />
          <div class="center"><PlayBtn file={c.audio} label={c.pl} big /></div>
          <div class="card-pl" lang="pl"><Pl text={c.pl} tr={c.uk} /></div>
          {c.uk && <div class="card-uk">{c.uk}</div>}
          <Speak file={c.audio} label={c.pl} />
          <div class="flash-foot"><button type="button" class="btn primary wide" onClick={() => { stop(); setI(i + 1); }}>Далі <Icon name="next" /></button></div>
        </div>
      )}
    </>
  );
}

function Ear({ ph }: { ph: Phonetics }) {
  const index = useAsync(loadIndex, []);
  const dict = useAsync(loadDict, []);
  const [round, setRound] = useState(0);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const tasks = useMemo(() => {
    if (!index || !dict) return [];
    const known = (w: string) => !!dict[w] && !/\((заст|діал|рідк)\.\)/.test(dict[w]);
    const all = Object.keys(index.audio).filter((w) => /^\p{Ll}{2,10}$/u.test(w)).map((w) => ({ w, s: sounds(w) }));
    // the word to recognise is an everyday one; the wrong answers are the recorded words that sound most like it
    const out: { w: string; options: string[]; gap: number }[] = [];
    for (const t of shuffle(all.filter((x) => known(x.w)))) {
      const near = all
        .filter((o) => o.w !== t.w && Math.abs(o.s.length - t.s.length) <= 1)
        .map((o) => ({ w: o.w, d: soundGap(t.s, o.s) }))
        .filter((o) => o.d > 0 && o.d <= 1.3)
        .sort((x, y) => x.d - y.d + (Math.random() - 0.5) * 0.2);
      if (!near.length || near[0].d >= 1) continue; // nothing confusable: not a useful task
      out.push({ w: t.w, options: shuffle([t.w, ...near.slice(0, 3).map((o) => o.w)]), gap: near[0].d });
      if (out.length === 10) break;
    }
    return out;
  }, [index, dict, round]);
  const t = tasks[i];
  useEffect(() => { setPicked(null); if (t && index && get().settings.autoplay && (i > 0 || round > 0)) play(index.audio[t.w]); }, [i, round, t?.w]);
  useEffect(() => () => stop(), []);
  void ph;
  if (!index || !dict) return <Loading />;
  if (!t) {
    return (
      <div class="empty">
        <h2>Результат: {right} з {tasks.length}</h2>
        <p>Помилки на слух — це нормально. Найчастіше плутаються s – sz – ś та c – cz – ć: послухай їх у вкладці «Звуки».</p>
        <button type="button" class="btn primary" onClick={() => { setRound(round + 1); setI(0); setRight(0); }}>Ще раз</button>
      </div>
    );
  }
  const file = index.audio[t.w];
  return (
    <>
      <p class="lead">Послухай слово й обери, як воно пишеться. Варіанти звучать схоже — як s, sz і ś, — тож слухай уважно, а після відповіді порівняй їх.</p>
      <div class="flash" key={`${round}:${i}`}>
        <Progress value={i} max={tasks.length} />
        <div class="center"><PlayBtn file={file} label="" big /></div>
        <div class="choice" lang="pl">
          {t.options.map((o) => (
            <button
              type="button" disabled={picked !== null}
              class={`choice-opt big ${picked !== null && o === t.w ? 'ok' : ''} ${picked === o && o !== t.w ? 'bad' : ''}`}
              onClick={() => { setPicked(o); if (o === t.w) setRight(right + 1); bump('speak'); }}
            >{o}</button>
          ))}
        </div>
        {picked !== null && (
          <>
            <div class="card-uk"><Pl text={t.w} tr={dict[t.w]} cls="pl" /> — {dict[t.w]}</div>
            <div class="label">Порівняй на слух усі варіанти:</div>
            <div class="ear-cmp" lang="pl">
              {t.options.map((o) => <span class={`ear-opt ${o === t.w ? 'ok' : ''}`}><PlayBtn file={index.audio[o]} label={o} /> {o}</span>)}
            </div>
            <div class="flash-foot"><button type="button" class="btn primary wide" onClick={() => { stop(); setI(i + 1); }}>Далі <Icon name="next" /></button></div>
          </>
        )}
      </div>
    </>
  );
}
