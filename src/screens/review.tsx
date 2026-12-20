import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Card } from '../types';
import { bump, get } from '../store';
import { markFirst, nextInterval, queue, rate, scheduleStep, type Rating } from '../srs';
import { loadLesson, loadLessonUk, imgUrl } from '../content';
import { play, stop } from '../audio';
import { go, useAsync } from '../ui';
import { Icon, Loading, Pl, PlayBtn, Progress, Rich, Speak, TopBar } from '../ui/basic';
import { Builder, TypeAnswer } from '../ui/drills';
import { StepView } from '../ui/stepview';

type Mode = 'new' | 'recall' | 'listen' | 'type' | 'build' | 'step';
interface Item { id: string; mode: Mode }

function modeFor(c: Card): Mode {
  if (c.kind === 'step') return 'step';
  if (c.due === 0) return 'new';
  const words = c.pl.trim().split(/\s+/).length;
  // a card that lists several words cannot be checked by typing one of them
  if (/[\/,]/.test(c.pl)) return c.audio && c.reps % 2 === 1 ? 'listen' : 'recall';
  // first meeting again: recognise; from the second on: produce the Polish yourself
  if (c.reps === 0) return 'recall';
  if (c.reps === 1) return c.audio ? 'listen' : words > 3 ? 'build' : 'type';
  // from the third success on: produce the Polish yourself
  if (c.reps % 3 === 2 && c.audio) return 'listen';
  return words > 3 ? 'build' : 'type';
}

const ivlLabel = (d: number) => (d === 0 ? 'ще раз' : d === 1 ? 'завтра' : d < 30 ? `за ${d} дн.` : `за ${Math.round(d / 30)} міс.`);

export function Review() {
  const [items, setItems] = useState<Item[]>(() => {
    const q = queue();
    return [...q.due.slice(0, 80), ...q.fresh].map((c) => ({ id: c.id, mode: modeFor(c) }));
  });
  const [pos, setPos] = useState(0);
  const [count, setCount] = useState(0);
  const [again, setAgain] = useState(0);
  const total = items.length;
  const item = items[pos];
  const card = item ? get().cards[item.id] : undefined;

  useEffect(() => () => stop(), []);
  // a card may have been deleted meanwhile
  useEffect(() => { if (item && !card) setPos(pos + 1); }, [pos, item, card]);

  const advance = () => { stop(); setPos((p) => p + 1); window.scrollTo(0, 0); };
  const answer = (r: Rating) => {
    if (!card) return;
    rate(card.id, r);
    bump('reviews');
    setCount((n) => n + 1);
    if (r === 'again') {
      setAgain((n) => n + 1);
      // come back to it later in this session
      setItems((list) => { const l = list.slice(); l.splice(Math.min(l.length, pos + 4), 0, { id: card.id, mode: 'recall' }); return l; });
    }
    advance();
  };
  const introduced = () => {
    if (!card) return;
    markFirst(card.id);
    setItems((list) => { const l = list.slice(); l.splice(Math.min(l.length, pos + 4), 0, { id: card.id, mode: 'recall' }); return l; });
    advance();
  };

  if (!total) {
    return (
      <div class="screen">
        <TopBar title="Повторення" onBack={() => go('')} />
        <div class="empty">
          <h2>На зараз усе повторено</h2>
          <p>Нові картки з'являються, коли ти проходиш уроки й ситуації або додаєш слова з картки слова.</p>
          <button type="button" class="btn primary" onClick={() => go('course')}>До курсу</button>
        </div>
      </div>
    );
  }
  if (!item) {
    return (
      <div class="screen">
        <TopBar title="Повторення" onBack={() => go('')} />
        <div class="empty">
          <h2>Сесію завершено</h2>
          <p>Відповідей: {count}. {again ? `Повернулися ще раз: ${again}.` : 'Без повторів.'}</p>
          <button type="button" class="btn primary" onClick={() => go('')}>Готово</button>
        </div>
      </div>
    );
  }
  if (!card) return <Loading />;
  return (
    <div class="screen review">
      <TopBar title="Повторення" sub={`${Math.min(pos + 1, total)} з ${total}`} onBack={() => go('')} />
      <Progress value={pos} max={total} />
      {item.mode === 'step'
        ? <StepCard key={`${card.id}:${pos}`} card={card} onDone={advance} />
        : item.mode === 'new'
          ? <NewCard key={`${card.id}:${pos}`} card={card} onNext={introduced} />
          : <Quiz key={`${card.id}:${pos}`} card={card} mode={item.mode} onRate={answer} />}
    </div>
  );
}

function Face({ card, showPl = true }: { card: Card; showPl?: boolean }) {
  return (
    <>
      {card.img && <img class="card-img" src={imgUrl(card.img)} alt="" />}
      {showPl && <div class="card-pl" lang="pl"><Pl text={card.pl} tr={card.uk} /></div>}
    </>
  );
}

function NewCard({ card, onNext }: { card: Card; onNext: () => void }) {
  useEffect(() => { if (card.audio && get().settings.autoplay) play(card.audio); }, []);
  return (
    <div class="flash">
      <div class="badge">нове {card.kind === 'phrase' ? 'речення' : 'слово'}</div>
      <Face card={card} />
      {card.audio && <div class="center"><PlayBtn file={card.audio} label={card.pl} big /></div>}
      <div class="card-uk">{card.uk}</div>
      {card.note && <Rich text={card.note} cls="card-note" />}
      {card.audio && <Speak file={card.audio} label={card.pl} />}
      {!card.audio && <div class="note">Для цього {card.kind === 'phrase' ? 'речення' : 'слова'} немає запису носія. Торкнись слова, щоб побачити його форми.</div>}
      <div class="flash-foot"><button type="button" class="btn primary wide" onClick={onNext}>Запам'ятав, далі <Icon name="next" /></button></div>
    </div>
  );
}

function Quiz({ card, mode, onRate }: { card: Card; mode: Mode; onRate: (r: Rating) => void }) {
  const [open, setOpen] = useState(false);
  const [suggest, setSuggest] = useState<Rating | null>(null);
  useEffect(() => { if (card.audio && (mode === 'listen' || (mode === 'recall' && get().settings.autoplay))) play(card.audio); }, []);
  const reveal = (s?: Rating) => { setOpen(true); if (s) setSuggest(s); if (card.audio && mode !== 'recall' && mode !== 'listen') play(card.audio); };

  return (
    <div class="flash">
      {mode === 'recall' && (
        <>
          <div class="badge">що це означає?</div>
          <Face card={card} />
          {card.audio && <div class="center"><PlayBtn file={card.audio} label={card.pl} big /></div>}
        </>
      )}
      {mode === 'listen' && (
        <>
          <div class="badge">послухай і згадай</div>
          <div class="center"><PlayBtn file={card.audio!} label={open ? card.pl : ''} big /></div>
          {open && <Face card={card} />}
        </>
      )}
      {(mode === 'type' || mode === 'build') && (
        <>
          <div class="badge">{mode === 'type' ? 'напиши польською' : 'склади польською'}</div>
          <div class="card-uk prompt">{card.uk}</div>
          {mode === 'type'
            ? <TypeAnswer accepted={accept(card.pl)} onDone={(v) => reveal(v === 'ok' ? 'good' : v === 'near' ? 'hard' : 'again')} />
            : <Builder pl={card.pl} onDone={(ok) => reveal(ok ? 'good' : 'again')} />}
          {open && <Face card={card} />}
        </>
      )}

      {!open && (mode === 'recall' || mode === 'listen') && (
        <div class="flash-foot"><button type="button" class="btn primary wide" onClick={() => reveal()}>Показати відповідь</button></div>
      )}
      {open && (
        <>
          {(mode === 'recall' || mode === 'listen') && <div class="card-uk">{card.uk}</div>}
          {card.note && <Rich text={card.note} cls="card-note" />}
          {card.audio && <Speak file={card.audio} label={card.pl} />}
          <div class="flash-foot">
            <div class="rate-q">{suggest ? 'Оцінка за перевіркою — можеш змінити:' : 'Наскільки добре ти це знав?'}</div>
            <div class="rate">
              {(['again', 'hard', 'good'] as Rating[]).map((r) => (
                <button type="button" class={`btn rate-${r} ${suggest === r ? 'suggested' : ''}`} onClick={() => onRate(r)}>
                  <b>{r === 'again' ? 'Не знав' : r === 'hard' ? 'Важко' : 'Знав'}</b>
                  <small>{ivlLabel(nextInterval(card, r))}</small>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Variants separated by "/" or "," in a vocabulary entry are all accepted when typing. */
function accept(pl: string): string[] {
  const clean = pl.replace(/\(.*?\)/g, '').trim();
  const parts = clean.split(/\s*[\/,]\s*/).filter(Boolean);
  return [...new Set([clean, ...parts])];
}

/** An exercise the learner got wrong earlier, served again. */
function StepCard({ card, onDone }: { card: Card; onDone: () => void }) {
  const [lessonN, stationN, stepId] = (card.ref || '').split('/');
  const data = useAsync(() => Promise.all([loadLesson(Number(lessonN)), loadLessonUk(Number(lessonN))]), [card.id]);
  const step = useMemo(() => data?.[0].stations.find((s) => s.n === Number(stationN))?.steps.find((s) => s.id === stepId), [data]);
  if (!data) return <Loading />;
  if (!step) { scheduleStep(card.ref!, card.pl, true); scheduleStep(card.ref!, card.pl, true); onDone(); return null; }
  return (
    <div>
      <div class="badge pad">вправа, де були помилки · урок {lessonN}</div>
      <StepView
        step={step}
        uk={data[1]}
        ukKey={`${stationN}/${stepId}`}
        onResult={(r) => {
          if (!r.first || !r.grade) return;
          scheduleStep(card.ref!, card.pl, r.grade.right === r.grade.total && r.grade.errors === 0);
          bump('reviews');
        }}
        onNext={onDone}
      />
    </div>
  );
}
