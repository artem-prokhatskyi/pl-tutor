// One step of a lesson: Ukrainian title and explanation, the content, and the check bar.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LessonUk, Step } from '../types';
import { clearWrong, gradeStep, hasExercises, initAnswers, solveStep, stepInfo, type Answers, type Grade } from '../engine';
import { get, update } from '../store';
import { dock } from '../ui';
import { Icon, Pl, Rich } from './basic';
import { StepNodes, type StepCtx } from './nodes';

export interface StepResult { grade: Grade | null; first: boolean }

export function StepView({ step, uk, ukKey, onResult, onNext, nextLabel }: {
  step: Step;
  uk: LessonUk;
  ukKey: string;
  /** called on every check; `first` is true for the first attempt */
  onResult?: (r: StepResult) => void;
  onNext: () => void;
  nextLabel?: string;
}) {
  const info = useMemo(() => stepInfo(step), [step]);
  const [answers, setAnswers] = useState<Answers>(() => initAnswers(step));
  const [grade, setGrade] = useState<Grade | null>(null);
  const [shown, setShown] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [lookup, setLookup] = useState(false);
  const [showUk, setShowUk] = useState(get().settings.showUk);
  const [helpOpen, setHelpOpen] = useState(get().settings.help);
  const exercises = hasExercises(step);
  const meta = uk.steps[ukKey];

  useEffect(() => {
    setAnswers(initAnswers(step)); setGrade(null); setShown(false); setAttempts(0); setLookup(false);
    setHelpOpen(get().settings.help);
    dock.set(null);
  }, [step]);
  const toggleHelp = () => { const v = !helpOpen; setHelpOpen(v); update((s) => { s.settings.help = v; }); };

  const ctx: StepCtx = {
    step, info, answers,
    set: (fn) => { setAnswers((a) => { const n: Answers = JSON.parse(JSON.stringify(a)); fn(n); return n; }); if (grade) setGrade(null); },
    marks: grade ? grade.marks : null,
    locked: !!grade,
    // after a second miss the key is shown next to every wrong answer
    reveal: !!grade && (attempts >= 2 || shown),
    lookup, showUk, tr: uk.tr,
  };

  const check = () => {
    const g = gradeStep(step, answers);
    setGrade(g);
    onResult?.({ grade: g, first: attempts === 0 && !shown });
    setAttempts(attempts + 1);
  };
  const perfect = grade && grade.right === grade.total && grade.errors === 0;
  const toggleUk = () => { const v = !showUk; setShowUk(v); update((s) => { s.settings.showUk = v; }); };

  return (
    <div class="step">
      <div class="step-head">
        <h2 class="step-title">{meta?.title || step.title}</h2>
        {meta?.title && <div class="step-title-pl"><Pl text={step.title} /></div>}
        <div class="step-tools">
          {meta?.help && <button type="button" class={`chipbtn ${helpOpen ? 'on' : ''}`} onClick={toggleHelp}><Icon name="bulb" /> Пояснення</button>}
          <button type="button" class={`chipbtn ${showUk ? 'on' : ''}`} onClick={toggleUk}>Переклад</button>
          {exercises && <button type="button" class={`chipbtn ${lookup ? 'on' : ''}`} onClick={() => setLookup(!lookup)}><Icon name="search" /> Слова</button>}
        </div>
        {lookup && <div class="note">Режим словника: торкнись будь-якого слова, навіть у відповідях. Вимкни, щоб відповідати.</div>}
        {helpOpen && meta?.help && <Rich text={meta.help} cls="help" />}
      </div>

      <div class="step-body" lang="pl">
        <StepNodes ctx={ctx} nodes={step.c} />
      </div>

      <div class="step-foot">
        {exercises && !grade && (
          <div class="foot-row">
            <button type="button" class="btn ghost" onClick={onNext}>Пропустити</button>
            <button type="button" class="btn primary grow" onClick={check}>Перевірити</button>
          </div>
        )}
        {exercises && grade && (
          <>
            <div class={`result ${perfect ? 'ok' : 'bad'}`}>
              {shown ? 'Ось правильні відповіді. Переглянь їх і йди далі.'
                : perfect ? (attempts > 1 ? 'Тепер усе правильно.' : 'Усе правильно!')
                : `Правильно ${grade.right} з ${grade.total}${grade.errors ? `, помилок: ${grade.errors}` : ''}.${grade.near ? ' Перевір польські літери (ł, ą, ę…).' : ''}`}
            </div>
            <div class="foot-row">
              {!perfect && !shown && <button type="button" class="btn" onClick={() => { setAnswers(clearWrong(step, answers, grade.marks)); setGrade(null); }}>Виправити</button>}
              {!perfect && !shown && <button type="button" class="btn" onClick={() => { const a = solveStep(step); setAnswers(a); setGrade(gradeStep(step, a)); setShown(true); }}>Відповіді</button>}
              <button type="button" class="btn primary grow" onClick={onNext}>{nextLabel || 'Далі'} <Icon name="next" /></button>
            </div>
          </>
        )}
        {!exercises && (
          <div class="foot-row">
            <button type="button" class="btn primary grow" onClick={() => { onResult?.({ grade: null, first: true }); onNext(); }}>{nextLabel || 'Далі'} <Icon name="next" /></button>
          </div>
        )}
      </div>
    </div>
  );
}
