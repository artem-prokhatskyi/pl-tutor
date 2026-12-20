import { useState } from 'preact/hooks';
import { get, subscribe } from '../store';
import { deckStats, queue, removeCard } from '../srs';
import { go, openWord, useStore } from '../ui';
import { Icon, Pl, PlayBtn } from '../ui/basic';

const FILTERS: [string, string][] = [['all', 'Усі'], ['fresh', 'Нові'], ['learning', 'Вчу'], ['known', 'Знаю']];

/** The learner's deck: what is in review, how well it is known, and a word lookup. */
export function Words() {
  const cards = useStore(subscribe, () => get().cards);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(false);
  const stats = deckStats();
  const due = queue();
  const list = Object.values(cards).filter((c) => c.kind !== 'step')
    .filter((c) => (filter === 'fresh' ? c.reps === 0 : filter === 'learning' ? c.reps > 0 && c.ivl < 7 : filter === 'known' ? c.ivl >= 7 : true))
    .filter((c) => !q || c.pl.toLowerCase().includes(q.toLowerCase()) || c.uk.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.pl.localeCompare(b.pl, 'pl'));
  const steps = Object.values(cards).filter((c) => c.kind === 'step').length;
  const lookup = q.trim() && /^[\p{L}-]+$/u.test(q.trim()) ? q.trim() : '';

  return (
    <div class="screen">
      <h1>Слова</h1>
      <div class="stats three">
        <div><b>{stats.fresh}</b><span>нових</span></div>
        <div><b>{stats.learning}</b><span>вчу</span></div>
        <div><b>{stats.known}</b><span>знаю</span></div>
      </div>
      <button type="button" class="btn primary wide" disabled={!due.total} onClick={() => go('review')}>
        {due.total ? `Повторити зараз: ${due.total}` : 'На зараз усе повторено'}
      </button>
      {steps > 0 && <p class="muted small">Також у повторенні вправ із помилками: {steps}.</p>}

      <div class="search">
        <Icon name="search" />
        <input type="search" lang="pl" placeholder="Пошук або будь-яке польське слово" value={q} autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck={false}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      {lookup && <button type="button" class="btn wide" onClick={() => openWord(lookup)}>Відкрити картку слова «{lookup}»</button>}

      <div class="seg small">
        {FILTERS.map(([id, label]) => <button type="button" class={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}</button>)}
      </div>
      {!list.length && <div class="empty"><p>{stats.total ? 'Нічого не знайдено.' : 'Слова додаються самі, коли ти починаєш урок, тренуєш ситуацію або натискаєш «До повторення» в картці слова.'}</p></div>}
      <div class="vocab">
        {list.slice(0, 300).map((c) => (
          <div class="vocab-row">
            <span class={`dot ${c.ivl >= 7 ? 'known' : c.reps > 0 ? 'learning' : ''}`} />
            <div class="grow">
              <div class="vocab-pl" lang="pl"><Pl text={c.pl} tr={c.uk} /></div>
              <div class="vocab-uk">{c.uk}</div>
            </div>
            {c.audio && !edit && <PlayBtn file={c.audio} label={c.pl} />}
            {edit && <button type="button" class="iconbtn danger" onClick={() => removeCard(c.id)} aria-label="Видалити"><Icon name="trash" /></button>}
          </div>
        ))}
      </div>
      {list.length > 300 && <p class="muted small">Показано 300 з {list.length} — уточни пошук.</p>}
      {list.length > 0 && <button type="button" class="btn ghost wide" onClick={() => setEdit(!edit)}>{edit ? 'Готово' : 'Редагувати список'}</button>}
    </div>
  );
}
