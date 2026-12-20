// The card that opens when a Polish word is tapped: what the word is, which form this is,
// how it inflects, how it sounds — and a link to the full entry in WSJP.
import { useState } from 'preact/hooks';
import { labelKey, loadDict, loadIndex } from '../content';
import { aspectUk, CASES, CASE_PL, CASE_Q, CASE_UK, genderUk, genderWord, lookup, POS_UK, sameForm, type Lemma, type Reading } from '../morph';
import { addCard, hasCard, removeCard, cardId } from '../srs';
import { say, useAsync, wordCard } from '../ui';
import { Icon, PlayBtn, Sheet, Speak } from './basic';

/**
 * A written form often fits several dictionary words ("go" is "його", but also the game of go).
 * Put the reading a learner most likely means first and drop the ones that are only
 * artefacts of automatic analysis or archaic words.
 */
const POS_RANK: Record<string, number> = { ppron3: 0, ppron12: 0, siebie: 0, prep: 1, conj: 1, comp: 1, qub: 2, num: 3, verb: 4, adj: 4, subst: 4, adv: 4, interj: 6, burk: 6 };
function rank(readings: Reading[], dict: Record<string, string>, word: string): Reading[] {
  const rare = (r: Reading) => { const t = dict[r.lemma.l]; return t === '' || (t !== undefined && /\((заст|діал|рідк)\.\)/.test(t)); };
  const cap = /^\p{Lu}/u.test(word);
  const proper = (r: Reading) => /^\p{Lu}/u.test(r.lemma.l) && !cap;
  // "Ameryki" written with a capital is America, not the element americium
  const name = (r: Reading) => cap && /^\p{Lu}/u.test(r.lemma.l);
  const score = (r: Reading) => (rare(r) ? 100 : 0) + (proper(r) ? 20 : 0) + (name(r) ? -6 : 0) + (dict[r.lemma.l] === undefined ? 10 : 0) + (POS_RANK[r.lemma.p] ?? 5);
  const sorted = readings.map((r, i) => ({ r, i })).sort((a, b) => score(a.r) - score(b.r) || a.i - b.i).map((x) => x.r);
  const good = sorted.filter((r) => !rare(r));
  return (good.length ? good : sorted.filter((r) => dict[r.lemma.l] !== '')).slice(0, 4);
}

/** Pronoun forms mean something else than their dictionary form ("jej" is not "він"). */
const FORM_UK: Record<string, string> = {
  ja: 'я', mnie: 'мене; мені', mi: 'мені', mną: 'мною',
  ty: 'ти', cię: 'тебе', ciebie: 'тебе', ci: 'тобі', tobie: 'тобі', tobą: 'тобою',
  on: 'він', go: 'його', jego: 'його', niego: 'нього', mu: 'йому', jemu: 'йому', niemu: 'нього (ku niemu — до нього)', nim: 'ним; (про) нього',
  ona: 'вона', jej: 'її; їй', ją: 'її', nią: 'нею', niej: 'неї; (про) неї',
  ono: 'воно', je: 'його (воно); їх (не про чоловіків)',
  my: 'ми', nas: 'нас', nam: 'нам', nami: 'нами',
  wy: 'ви', was: 'вас', wam: 'вам', wami: 'вами',
  oni: 'вони (чоловіки або мішана група)', one: 'вони (жінки, діти, речі)', ich: 'їх; їхній', im: 'їм', nimi: 'ними', nich: 'них',
  się: 'себе; -ся', siebie: 'себе', sobie: 'собі', sobą: 'собою',
};
const PRON = new Set(['ppron3', 'ppron12', 'siebie']);

const wsjp = (w: string) => `https://wsjp.pl/szukaj/podstawowe/wyniki?szukaj=${encodeURIComponent(w)}`;

export function WordCard() {
  const req = wordCard.use();
  if (!req) return null;
  return <Card key={req.word + (req.sentence || '')} word={req.word} sentence={req.sentence} translation={req.translation} />;
}

function Card({ word, sentence, translation }: { word: string; sentence?: string; translation?: string }) {
  const data = useAsync(async () => {
    const [readings, dict, index] = await Promise.all([lookup(word), loadDict(), loadIndex()]);
    return { readings: rank(readings, dict, word), dict, index };
  }, [word]);
  const [which, setWhich] = useState(0);
  const [, force] = useState(0);
  const close = () => wordCard.set(null);
  const readings = data?.readings || [];
  const r: Reading | undefined = readings[which];
  const lemma = r?.lemma.l || word;
  const lemmaUk = data ? (data.dict[lemma] || data.dict[lemma.toLowerCase()] || data.dict[word.toLowerCase()]) : undefined;
  const formUk = r && PRON.has(r.lemma.p) ? FORM_UK[word.toLowerCase()] : undefined;
  const uk = formUk || lemmaUk;
  const audio = data ? (data.index.audio[labelKey(word)] || data.index.audio[labelKey(lemma)]) : undefined;
  const audioIsForm = data ? !!data.index.audio[labelKey(word)] : false;
  const saved = hasCard('word', lemma);
  const toggleSave = () => {
    if (saved) { removeCard(cardId('word', lemma)); say('Прибрано з повторення'); }
    else if (!uk) { say('Для цього слова ще немає перекладу — відкрий WSJP'); return; }
    else { addCard({ kind: 'word', pl: lemma, uk: lemmaUk || uk, src: 'my', audio: data?.index.audio[labelKey(lemma)] }); say('Додано до повторення'); }
    force((n) => n + 1);
  };

  return (
    <Sheet onClose={close} title={<span class="wc-word" lang="pl">{word}</span>}>
      {!data && <div class="note">Шукаю…</div>}
      {data && (
        <div class="wc">
          {readings.length > 1 && (
            <div class="wc-tabs">
              {readings.map((x, i) => (
                <button type="button" class={`chipbtn ${i === which ? 'on' : ''}`} onClick={() => setWhich(i)}>{x.lemma.l} <small>{POS_UK[x.lemma.p] || ''}</small></button>
              ))}
            </div>
          )}

          {r ? (
            <>
              <div class="wc-lemma">
                {r.lemma.p === 'subst' && <span class="wc-gender">{genderWord(r.lemma.g)}</span>}
                <b lang="pl">{r.lemma.l}</b>
                <span class="wc-pos">{[POS_UK[r.lemma.p] || '', r.lemma.p === 'subst' ? genderUk(r.lemma.g) : '', r.lemma.p === 'verb' ? aspectUk(r.lemma.f?.asp) : ''].filter(Boolean).join(' · ')}</span>
              </div>
              {uk && <div class="wc-uk">{uk}</div>}
              {formUk && lemma.toLowerCase() !== word.toLowerCase() && lemmaUk && <div class="wc-base">початкова форма: <b lang="pl">{lemma}</b> — {lemmaUk}</div>}
              {!uk && <div class="note">Перекладу в словнику застосунку немає — значення дивись у WSJP.</div>}
              {r.desc.length > 0 && r.lemma.l.toLowerCase() !== word.toLowerCase() || r.desc.length > 0 ? (
                <div class="wc-form">
                  <span class="label">Форма «{word}»:</span>
                  {r.desc.map((d) => <div>{d}</div>)}
                </div>
              ) : null}
            </>
          ) : (
            <div class="note">Цього слова немає в морфологічному словнику (власна назва, скорочення або іншомовне слово).{uk ? '' : ' Спробуй WSJP.'}</div>
          )}
          {!r && uk && <div class="wc-uk">{uk}</div>}

          {sentence && translation && sentence.trim().split(/\s+/).length > 1 && (
            <div class="wc-ctx"><div lang="pl">{sentence}</div><div class="uk">{translation}</div></div>
          )}

          {audio && (
            <div class="wc-audio">
              <PlayBtn file={audio} label={audioIsForm ? word : lemma} />
              <span>Запис носія{audioIsForm ? '' : ` (форма «${lemma}»)`}</span>
            </div>
          )}
          {audio && <Speak file={audio} label={lemma} />}

          <div class="wc-actions">
            <button type="button" class={`btn ${saved ? '' : 'primary'}`} onClick={toggleSave}><Icon name={saved ? 'check' : 'plus'} /> {saved ? 'У повторенні' : 'До повторення'}</button>
            <a class="btn" href={wsjp(r ? lemma : word)} target="_blank" rel="noopener">WSJP <Icon name="ext" /></a>
          </div>

          {r && <Paradigm lemma={r.lemma} form={word} />}
          <div class="wc-foot">Відмінювання: PoliMorf. Значення, приклади й фразеологія — у Wielkim słowniku języka polskiego (кнопка WSJP, потрібен інтернет).</div>
        </div>
      )}
    </Sheet>
  );
}

const caseHead = (c: string) => (
  <th class="case"><span>{CASE_UK[c]}</span><small lang="pl">{CASE_PL[c]}</small><small class="q" lang="pl">{CASE_Q[c]}</small></th>
);
const Cell = ({ v, form }: { v: string; form: string }) => <td class={v && sameForm(v, form) ? 'hit' : ''} lang="pl">{v || '—'}</td>;

function Paradigm({ lemma, form }: { lemma: Lemma; form: string }) {
  const f = lemma.f;
  if (lemma.p === 'prep' && lemma.c?.length) {
    return <div class="wc-table-note">Після цього прийменника: {lemma.c.map((c) => `${CASE_UK[c]} (${CASE_PL[c]})`).join(', ')}.</div>;
  }
  if (!f) return null;
  if (lemma.p === 'subst' && (f.sg || f.pl)) {
    return (
      <table class="wc-table">
        <thead><tr><th /><th>однина</th><th>множина</th></tr></thead>
        <tbody>{CASES.map((c, i) => <tr>{caseHead(c)}<Cell v={f.sg?.[i] || ''} form={form} /><Cell v={f.pl?.[i] || ''} form={form} /></tr>)}</tbody>
      </table>
    );
  }
  if (lemma.p === 'adj' || lemma.p === 'ppron3' || lemma.p === 'num') {
    const m = (i: number) => {
      const a = f.ma?.[i] || '', b = f.mi?.[i] || '';
      return a && b && a !== b ? `${a} (істота) / ${b}` : a || b;
    };
    const cols: [string, (i: number) => string][] = lemma.p === 'num'
      ? [['чол.-особ.', (i) => f.pv?.[i] || ''], ['чол./сер.', (i) => f.mi?.[i] || ''], ['жін.', (i) => f.f?.[i] || '']]
      : [['чол.', m], ['жін.', (i) => f.f?.[i] || ''], ['сер.', (i) => f.n?.[i] || ''], ['мн. чол.-особ.', (i) => f.pv?.[i] || ''], ['мн. інші', (i) => f.pn?.[i] || '']];
    const used = cols.filter(([, get]) => CASES.some((_, i) => get(i)));
    if (!used.length) return null;
    return (
      <>
        <div class="wc-table-scroll">
          <table class="wc-table wide">
            <thead><tr><th />{used.map(([h]) => <th>{h}</th>)}</tr></thead>
            <tbody>{CASES.slice(0, lemma.p === 'ppron3' ? 6 : 7).map((c, i) => <tr>{caseHead(c)}{used.map(([, get]) => <Cell v={get(i)} form={form} />)}</tr>)}</tbody>
          </table>
        </div>
        {(f.com || f.sup) && <div class="wc-table-note">Ступені порівняння: <span lang="pl">{[lemma.l, f.com, f.sup].filter(Boolean).join(' → ')}</span></div>}
      </>
    );
  }
  if (lemma.p === 'verb') {
    const persons = ['ja', 'ty', 'on / ona / ono', 'my', 'wy', 'oni / one'];
    const perf = f.asp === 'perf';
    const past = f.past as string[] | undefined;
    const pastRows: [string, string][] = past ? [
      ['ja', [past[0] && (f.agl || past[0]) + 'em', past[1] && past[1] + 'm'].filter(Boolean).join(' / ')],
      ['ty', [past[0] && (f.agl || past[0]) + 'eś', past[1] && past[1] + 'ś'].filter(Boolean).join(' / ')],
      ['on / ona / ono', [past[0], past[1], past[2]].filter(Boolean).join(' / ')],
      ['my', [past[3] && past[3] + 'śmy', past[4] && past[4] + 'śmy'].filter(Boolean).join(' / ')],
      ['wy', [past[3] && past[3] + 'ście', past[4] && past[4] + 'ście'].filter(Boolean).join(' / ')],
      ['oni / one', [past[3], past[4]].filter(Boolean).join(' / ')],
    ] : [];
    return (
      <>
        {f.pres && (
          <table class="wc-table">
            <thead><tr><th /><th>{perf ? 'майбутній час (доконаний)' : 'теперішній час'}</th></tr></thead>
            <tbody>{persons.map((p, i) => <tr><th class="case" lang="pl">{p}</th><Cell v={f.pres[i]} form={form} /></tr>)}</tbody>
          </table>
        )}
        {f.fut && (
          <table class="wc-table">
            <thead><tr><th /><th>майбутній час</th></tr></thead>
            <tbody>{persons.map((p, i) => <tr><th class="case" lang="pl">{p}</th><Cell v={f.fut[i]} form={form} /></tr>)}</tbody>
          </table>
        )}
        {pastRows.length > 0 && (
          <table class="wc-table">
            <thead><tr><th /><th>минулий час (чол. / жін.{past![2] ? ' / сер.' : ''})</th></tr></thead>
            <tbody>{pastRows.map(([p, v]) => <tr><th class="case" lang="pl">{p}</th><Cell v={v} form={form} /></tr>)}</tbody>
          </table>
        )}
        {f.imp && (f.imp[0] || f.imp[1]) && <div class="wc-table-note">Наказовий спосіб: <span lang="pl">{[f.imp[0] && `(ty) ${f.imp[0]}!`, f.imp[1] && `(wy) ${f.imp[1]}!`].filter(Boolean).join('  ')}</span></div>}
        {!perf && f.inf && lemma.l !== 'być' && <div class="wc-table-note">Майбутній час недоконаних дієслів: <span lang="pl">będę {f.inf}</span>.</div>}
      </>
    );
  }
  if ((lemma.p === 'ppron12' || lemma.p === 'siebie') && f.c) {
    return (
      <table class="wc-table">
        <tbody>{CASES.slice(0, 6).map((c, i) => (f.c[i] ? <tr>{caseHead(c)}<Cell v={f.c[i]} form={form} /></tr> : null))}</tbody>
      </table>
    );
  }
  if (lemma.p === 'adv' && (f.com || f.sup)) return <div class="wc-table-note">Ступені порівняння: <span lang="pl">{[lemma.l, f.com, f.sup].filter(Boolean).join(' → ')}</span></div>;
  return null;
}
