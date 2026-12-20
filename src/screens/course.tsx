import { useEffect, useMemo, useState } from 'preact/hooks';
import { labelKey, loadCourse, loadIndex, loadLesson, loadLessonUk, loadUkIndex } from '../content';
import { bump, get, stepKey, subscribe, update } from '../store';
import { addCard, scheduleStep } from '../srs';
import type { CourseIndexEntry, Lesson, LessonUk, Station, Step } from '../types';
import { go, say, useAsync, useStore } from '../ui';
import { Icon, Loading, Pl, PlayBtn, Progress, Rich, TopBar } from '../ui/basic';
import { StepView, type StepResult } from '../ui/stepview';
import { stop } from '../audio';

const doneCount = (l: CourseIndexEntry, steps: Record<string, unknown>) =>
  l.stations.reduce((a, s) => a + s.steps.filter((x) => steps[stepKey(l.n, s.n, x.id)]).length, 0);
const totalCount = (l: CourseIndexEntry) => l.stations.reduce((a, s) => a + s.steps.length, 0);

/** The first step of the course that is not done yet. */
export function nextStep(course: CourseIndexEntry[], steps: Record<string, unknown>) {
  for (const l of course) for (const s of l.stations) for (const x of s.steps) {
    if (!steps[stepKey(l.n, s.n, x.id)]) return { lesson: l.n, station: s.n, step: x.id, title: l.title, stationTitle: s.title };
  }
  return null;
}

export function Course() {
  const data = useAsync(() => Promise.all([loadCourse(), loadUkIndex()]), []);
  const steps = useStore(subscribe, () => get().steps);
  if (!data) return <Loading />;
  const [course, uk] = data;
  return (
    <div class="screen">
      <h1>Курс</h1>
      <p class="lead">16 уроків рівня A1 — подорож Польщею. Кожен урок має три станції: діалоги зі звуком, граматика, вправи з перевіркою.</p>
      <div class="list">
        {course.map((l) => {
          const done = doneCount(l, steps), total = totalCount(l);
          return (
            <button type="button" class="card lesson-card" onClick={() => go(`lesson/${l.n}`)}>
              <div class="lesson-num">{l.n}</div>
              <div class="grow">
                <div class="card-title">{uk.lessons[l.n]?.title || l.title}</div>
                <div class="card-sub" lang="pl">{l.title}</div>
                <Progress value={done} max={total} />
              </div>
              <div class="card-side">{done === total ? <Icon name="check" /> : `${done}/${total}`}</div>
            </button>
          );
        })}
      </div>
      <p class="credit">Курс: «Po polsku po Polsce», Centrum Języka i Kultury Polskiej w Świecie UJ та Fundacja Bratniak, ліцензія CC BY 3.0 PL. Український переклад і пояснення додано в цьому застосунку.</p>
    </div>
  );
}

export function LessonScreen({ n }: { n: number }) {
  const data = useAsync(() => Promise.all([loadCourse(), loadLessonUk(n)]), [n]);
  const steps = useStore(subscribe, () => get().steps);
  const [showVocab, setShowVocab] = useState(false);
  if (!data) return <Loading />;
  const [course, uk] = data;
  const l = course.find((x) => x.n === n);
  if (!l) return <div class="screen"><p>Такого уроку немає.</p></div>;
  const inDeck = !!get().vocabFrom[n];
  return (
    <div class="screen">
      <TopBar title={`Урок ${n}`} sub={l.region} onBack={() => go('course')} />
      <h1>{uk.title || l.title}</h1>
      <div class="pl-sub" lang="pl"><Pl text={l.title} /></div>
      {uk.intro && <Rich text={uk.intro} cls="lead" />}
      <div class="list">
        {l.stations.map((s) => {
          const done = s.steps.filter((x) => steps[stepKey(n, s.n, x.id)]).length;
          const title = uk.stations[String(s.n)]?.title || s.title;
          return (
            <button type="button" class="card" onClick={() => go(`lesson/${n}/${s.n}`)}>
              <div class="grow">
                <div class="card-title">{title}</div>
                <div class="card-sub" lang="pl">{s.title}</div>
                <Progress value={done} max={s.steps.length} />
              </div>
              <div class="card-side">{done === s.steps.length && s.steps.length ? <Icon name="check" /> : `${done}/${s.steps.length}`}</div>
            </button>
          );
        })}
      </div>
      {uk.vocab.length > 0 && (
        <section class="block">
          <button type="button" class="block-head" onClick={() => setShowVocab(!showVocab)}>
            <span>Слова уроку ({uk.vocab.length})</span><Icon name={showVocab ? 'up' : 'down'} />
          </button>
          {showVocab && (
            <>
              <VocabList words={uk.vocab} />
              <button type="button" class="btn wide" disabled={inDeck} onClick={() => { const k = addVocab(n, uk); say(`Додано карток: ${k}`); }}>
                {inDeck ? 'Уже в повторенні' : 'Додати всі до повторення'}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function VocabList({ words }: { words: { pl: string; uk: string; note?: string }[] }) {
  const index = useAsync(loadIndex, []);
  return (
    <div class="vocab">
      {words.map((w) => (
        <div class="vocab-row">
          <div class="grow">
            <div lang="pl" class="vocab-pl"><Pl text={w.pl} tr={w.uk} /></div>
            <div class="vocab-uk">{w.uk}{w.note && <span class="vocab-note"> · <Rich text={w.note} cls="inline" /></span>}</div>
          </div>
          {index?.audio[labelKey(w.pl)] && <PlayInline file={index.audio[labelKey(w.pl)]} label={w.pl} />}
        </div>
      ))}
    </div>
  );
}
const PlayInline = ({ file, label }: { file: string; label: string }) => <PlayBtn file={file} label={label} />;

/** Puts the lesson vocabulary into the review deck (once per lesson). */
export function addVocab(n: number, uk: LessonUk): number {
  let k = 0;
  loadIndex().then((index) => {
    for (const w of uk.vocab) {
      const kind = w.pl.trim().split(/\s+/).length > 2 ? 'phrase' : 'word';
      if (addCard({ kind, pl: w.pl, uk: w.uk, note: w.note, src: `L${n}`, audio: index.audio[labelKey(w.pl)], img: index.pics[labelKey(w.pl)] })) k++;
    }
  });
  update((s) => { s.vocabFrom[n] = Date.now(); });
  return uk.vocab.length;
}

export function StationScreen({ lesson, station, stepId }: { lesson: number; station: number; stepId?: string }) {
  const data = useAsync(() => Promise.all([loadLesson(lesson), loadLessonUk(lesson)]), [lesson]);
  if (!data) return <Loading />;
  const [L, uk] = data;
  const st = L.stations.find((s) => s.n === station);
  if (!st) return <div class="screen"><TopBar title="Урок" onBack={() => go(`lesson/${lesson}`)} /><p>Такої станції немає.</p></div>;
  return <StationRun key={`${lesson}/${station}`} L={L} uk={uk} st={st} stepId={stepId} />;
}

function StationRun({ L, uk, st, stepId }: { L: Lesson; uk: LessonUk; st: Station; stepId?: string }) {
  const hasIntro = st.intro.length > 0;
  const pages: (Step | 'intro' | 'end')[] = useMemo(() => [...(hasIntro ? ['intro' as const] : []), ...st.steps, 'end' as const], [st]);
  const initial = () => {
    if (stepId === 'end') return pages.length - 1;
    if (stepId) { const i = pages.findIndex((p) => typeof p !== 'string' && p.id === stepId); if (i >= 0) return i; }
    const firstOpen = st.steps.findIndex((s) => !get().steps[stepKey(L.n, st.n, s.id)]);
    if (firstOpen <= 0) return 0;
    return firstOpen + (hasIntro ? 1 : 0);
  };
  const [i, setI] = useState(initial);
  const [session, setSession] = useState({ right: 0, total: 0, steps: 0 });
  const page = pages[i];
  const stationUk = uk.stations[String(st.n)];

  useEffect(() => {
    stop();
    window.scrollTo(0, 0);
    const id = typeof page === 'string' ? (page === 'end' ? 'end' : '') : page.id;
    history.replaceState(null, '', `#/lesson/${L.n}/${st.n}${id ? '/' + id : ''}`);
    if (typeof page !== 'string') update((s) => { s.last = { lesson: L.n, station: st.n, step: page.id }; });
  }, [i]);

  const onResult = (step: Step, r: StepResult) => {
    const key = stepKey(L.n, st.n, step.id);
    const was = get().steps[key];
    const score: [number, number] | undefined = r.grade ? [r.grade.right, r.grade.total] : undefined;
    update((s) => {
      const rec = s.steps[key] || { done: Date.now() };
      if (!s.steps[key] && score) rec.first = score;
      if (score) rec.last = score;
      s.steps[key] = rec;
    });
    if (!was) {
      bump('steps');
      if (!get().vocabFrom[L.n] && uk.vocab.length) addVocab(L.n, uk);
    }
    if (r.grade && r.first) {
      const perfect = r.grade.right === r.grade.total && r.grade.errors === 0;
      setSession((x) => ({ right: x.right + r.grade!.right, total: x.total + r.grade!.total, steps: x.steps + 1 }));
      if (r.grade.total > 0) scheduleStep(key, uk.steps[`${st.n}/${step.id}`]?.title || step.title, perfect);
    }
  };

  const nextStation = L.stations.find((s) => s.n > st.n && s.steps.length);
  const stepNo = typeof page === 'string' ? 0 : st.steps.indexOf(page) + 1;

  return (
    <div class="screen step-screen">
      <TopBar
        title={stationUk?.title || st.title}
        sub={`Урок ${L.n}${stepNo ? ` · крок ${stepNo} з ${st.steps.length}` : ''}`}
        onBack={() => go(`lesson/${L.n}`)}
        right={<>
          <button type="button" class="iconbtn" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Попередній крок"><Icon name="back" /></button>
          <button type="button" class="iconbtn" disabled={i === pages.length - 1} onClick={() => setI(i + 1)} aria-label="Наступний крок"><Icon name="next" /></button>
        </>}
      />
      <Progress value={i} max={pages.length - 1} />

      {page === 'intro' && (
        <StepView
          step={{ id: 'intro', title: st.title, ex: [], c: st.intro }}
          uk={{ ...uk, steps: { ...uk.steps, [`${st.n}/intro`]: { title: stationUk?.title || st.title } } }}
          ukKey={`${st.n}/intro`}
          onNext={() => setI(i + 1)}
          nextLabel="Почати"
        />
      )}
      {typeof page !== 'string' && (
        <StepView
          key={page.id}
          step={page}
          uk={uk}
          ukKey={`${st.n}/${page.id}`}
          onResult={(r) => onResult(page, r)}
          onNext={() => setI(i + 1)}
        />
      )}
      {page === 'end' && (
        <div class="step end">
          <h2>Станцію пройдено</h2>
          {session.total > 0 && <p class="lead">З першої спроби: {session.right} з {session.total} відповідей. Кроки з помилками повернуться в повторення завтра.</p>}
          {stationUk?.sum && stationUk.sum.length > 0 && (
            <section class="block">
              <div class="block-title">Що ти тепер умієш</div>
              {stationUk.sum.map((line) => <div class="bullet"><span>•</span><Rich text={line} cls="inline" /></div>)}
            </section>
          )}
          <div class="foot-col">
            {nextStation
              ? <button type="button" class="btn primary wide" onClick={() => go(`lesson/${L.n}/${nextStation.n}`)}>Наступна станція <Icon name="next" /></button>
              : L.n < 16 && <button type="button" class="btn primary wide" onClick={() => go(`lesson/${L.n + 1}`)}>До уроку {L.n + 1} <Icon name="next" /></button>}
            <button type="button" class="btn wide" onClick={() => go('review')}>Повторити слова</button>
            <button type="button" class="btn ghost wide" onClick={() => go(`lesson/${L.n}`)}>До змісту уроку</button>
          </div>
        </div>
      )}
    </div>
  );
}
