import { loadCourse, loadSituations, loadUkIndex } from '../content';
import { get, streak, subscribe, today } from '../store';
import { deckStats, queue } from '../srs';
import { go, useAsync, useStore } from '../ui';
import { Icon, Loading, Progress } from '../ui/basic';
import { nextStep } from './course';

/** The daily plan: review first, then the next piece of the course, then a situation. */
export function Home() {
  const data = useAsync(() => Promise.all([loadCourse(), loadUkIndex(), loadSituations()]), []);
  const s = useStore(subscribe, get);
  if (!data) return <Loading />;
  const [course, uk, sits] = data;
  const q = queue();
  const day = today();
  const next = nextStep(course, s.steps);
  const total = course.reduce((a, l) => a + l.stations.reduce((b, st) => b + st.steps.length, 0), 0);
  const done = Object.keys(s.steps).length;
  const deck = deckStats();
  const days = streak();
  const sit = sits.find((x) => !s.sit[x.id]?.trained) || sits[0];
  const started = done > 0 || deck.total > 0;

  return (
    <div class="screen">
      <div class="home-head">
        <div>
          <h1>Сьогодні</h1>
          <div class="muted">{days > 0 ? `${days} ${plural(days, 'день', 'дні', 'днів')} поспіль` : 'Почни з 10–15 хвилин на день'}</div>
        </div>
        <button type="button" class="iconbtn" onClick={() => go('settings')} aria-label="Налаштування"><Icon name="gear" /></button>
      </div>

      {!started && (
        <div class="block intro-block">
          <div class="block-title">Як тут навчатися</div>
          <div class="bullet"><span>1</span><div><b>Курс</b> — урок за уроком: діалоги зі звуком, граматика, вправи з перевіркою.</div></div>
          <div class="bullet"><span>2</span><div><b>Повторення</b> — слова й фрази повертаються саме тоді, коли починають забуватися.</div></div>
          <div class="bullet"><span>3</span><div><b>Ситуації</b> — готові фрази для магазину, банку, уженду, лікаря.</div></div>
          <div class="bullet"><span>4</span><div>Торкнись будь-якого польського слова — побачиш переклад, відмінки й посилання на словник WSJP.</div></div>
        </div>
      )}

      <button type="button" class={`card plan ${q.total ? 'hot' : ''}`} onClick={() => go('review')}>
        <div class="plan-n">1</div>
        <div class="grow">
          <div class="card-title">Повторення</div>
          <div class="card-sub">{q.total
            ? `${q.due.length ? `${q.due.length} на повторення` : ''}${q.due.length && q.fresh.length ? ' · ' : ''}${q.fresh.length ? `${q.fresh.length} нових` : ''}`
            : deck.total ? 'На зараз усе повторено' : 'Картки з\'являться після першого уроку'}</div>
        </div>
        <div class="card-side">{q.total ? <Icon name="next" /> : <Icon name="check" />}</div>
      </button>

      {next ? (
        <button type="button" class="card plan" onClick={() => go(`lesson/${next.lesson}/${next.station}`)}>
          <div class="plan-n">2</div>
          <div class="grow">
            <div class="card-title">{done ? 'Продовжити курс' : 'Почати курс'}</div>
            <div class="card-sub">Урок {next.lesson}: {uk.lessons[next.lesson]?.title || next.title}</div>
            <Progress value={done} max={total} />
          </div>
          <div class="card-side"><Icon name="next" /></div>
        </button>
      ) : (
        <div class="card plan"><div class="plan-n">2</div><div class="grow"><div class="card-title">Курс пройдено</div><div class="card-sub">Повторюй і тренуй ситуації.</div></div></div>
      )}

      {sit && (
        <button type="button" class="card plan" onClick={() => go(`situation/${sit.id}`)}>
          <div class="plan-n">3</div>
          <div class="grow">
            <div class="card-title">Ситуація: {sit.title}</div>
            <div class="card-sub" lang="pl">{sit.pl} · {sit.phrases} фраз</div>
          </div>
          <div class="card-side">{sit.emoji}</div>
        </button>
      )}

      <button type="button" class="card plan" onClick={() => go('speak/train')}>
        <div class="plan-n">4</div>
        <div class="grow">
          <div class="card-title">Вимова: 5 хвилин уголос</div>
          <div class="card-sub">Послухай носія, запиши себе, порівняй</div>
        </div>
        <div class="card-side"><Icon name="mic" /></div>
      </button>

      <div class="stats">
        <div><b>{day.steps}</b><span>кроків сьогодні</span></div>
        <div><b>{day.reviews}</b><span>повторень</span></div>
        <div><b>{day.speak}</b><span>записів голосу</span></div>
        <div><b>{deck.known}</b><span>слів засвоєно</span></div>
      </div>
    </div>
  );
}

export function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}
