import { useRef, useState } from 'preact/hooks';
import { audioUrl, imgUrl, loadCredits, loadMediaList, loadWordCredits } from '../content';
import { exportData, get, importData, resetAll, subscribe, update } from '../store';
import { go, say, useAsync, useStore } from '../ui';
import { TopBar } from '../ui/basic';

export function Settings() {
  const s = useStore(subscribe, () => get().settings);
  const credits = useAsync(loadCredits, []);
  const media = useAsync(loadMediaList, []);
  const wordBy = useAsync(loadWordCredits, []);
  const file = useRef<HTMLInputElement>(null);
  const [dl, setDl] = useState<{ done: number; total: number; failed: number } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const save = () => {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `polska-progres-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    try { importData(await f.text()); say('Прогрес відновлено'); } catch (e) { say((e as Error).message || 'Не вдалося прочитати файл'); }
  };
  const offline = async () => {
    if (!media || dl) return;
    if (!('caches' in window)) { say('Офлайн-режим працює лише через HTTPS'); return; }
    const cache = await caches.open('pl-media-v1');
    const urls = media.files.map((f) => (f.startsWith('i/') ? imgUrl(f.slice(2)) : audioUrl(f.startsWith('a/') ? f.slice(2) : f)));
    let done = 0, failed = 0;
    setDl({ done, total: urls.length, failed });
    const queue = urls.slice();
    const worker = async () => {
      for (;;) {
        const u = queue.pop();
        if (!u) return;
        try {
          if (!(await cache.match(u))) { const r = await fetch(u); if (r.ok) await cache.put(u, r); else failed++; }
        } catch { failed++; }
        done++;
        if (done % 20 === 0 || done === urls.length) setDl({ done, total: urls.length, failed });
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setDl({ done: urls.length, total: urls.length, failed });
    say(failed ? `Завантажено, але ${failed} файлів не вдалося — спробуй ще раз` : 'Усі матеріали доступні без інтернету');
  };

  return (
    <div class="screen">
      <TopBar title="Налаштування" onBack={() => go('')} />

      <section class="block">
        <div class="block-title">Навчання</div>
        <label class="field">
          <span>Нових карток на день</span>
          <select value={s.newPerDay} onChange={(e) => update((st) => { st.settings.newPerDay = Number((e.target as HTMLSelectElement).value); })}>
            {[5, 10, 15, 20, 30].map((n) => <option value={n}>{n}</option>)}
          </select>
        </label>
        <label class="field">
          <span>Швидкість записів</span>
          <select value={s.rate} onChange={(e) => update((st) => { st.settings.rate = Number((e.target as HTMLSelectElement).value); })}>
            <option value={1}>звичайна</option><option value={0.85}>0.85×</option><option value={0.75}>0.75×</option>
          </select>
        </label>
        <label class="field">
          <span>Автоматично програвати звук у картках</span>
          <input type="checkbox" checked={s.autoplay} onChange={(e) => update((st) => { st.settings.autoplay = (e.target as HTMLInputElement).checked; })} />
        </label>
        <label class="field">
          <span>Одразу показувати переклад і пояснення в уроках</span>
          <input type="checkbox" checked={s.showUk} onChange={(e) => update((st) => { st.settings.showUk = (e.target as HTMLInputElement).checked; })} />
        </label>
      </section>

      <section class="block">
        <div class="block-title">Без інтернету</div>
        <p class="muted small">Тексти уроків і словник зберігаються автоматично. Звук і картинки зберігаються, коли ти їх відкриваєш, — або завантаж усе одразу{media ? ` (≈${Math.round(media.bytes / 1e6)} МБ, краще через Wi-Fi)` : ''}.</p>
        <button type="button" class="btn wide" disabled={!!dl && dl.done < dl.total} onClick={offline}>
          {dl ? (dl.done < dl.total ? `Завантаження… ${dl.done} з ${dl.total}` : 'Завантажено') : 'Завантажити звук і картинки'}
        </button>
        <p class="muted small">На iPhone: відкрий у Safari → «Поділитися» → «На початковий екран». Тоді застосунок відкривається як звичайна програма і не втрачає прогрес.</p>
      </section>

      <section class="block">
        <div class="block-title">Прогрес</div>
        <p class="muted small">Прогрес зберігається тільки на цьому телефоні. Час від часу зберігай копію у «Файли».</p>
        <button type="button" class="btn wide" onClick={save}>Зберегти копію прогресу</button>
        <button type="button" class="btn wide" onClick={() => file.current?.click()}>Відновити з копії</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => load((e.target as HTMLInputElement).files?.[0])} />
        {!confirmReset
          ? <button type="button" class="btn ghost wide danger" onClick={() => setConfirmReset(true)}>Почати з нуля</button>
          : <button type="button" class="btn wide danger" onClick={() => { resetAll(); setConfirmReset(false); say('Прогрес стерто'); }}>Так, стерти весь прогрес</button>}
      </section>

      <section class="block">
        <div class="block-title">Джерела</div>
        <div class="rich small">
          <p><b>Курс, звук і картинки уроків:</b> «Po polsku po Polsce» — Centrum Języka i Kultury Polskiej w Świecie Uniwersytetu Jagiellońskiego та Fundacja Bratniak, popolskupopolsce.edu.pl, ліцензія CC BY 3.0 PL. Матеріал адаптовано для телефона; український переклад і пояснення додано.</p>
          <p><b>Записи фраз у «Ситуаціях»:</b> Tatoeba.org{credits && Object.keys(credits).length > 0 ? ' — ' + Object.entries(credits).map(([by, c]) => `${by} (${c.license}, ${c.n})`).join(', ') : ''}. Некомерційне використання.</p>
          <p><b>Записи окремих слів:</b> Wikimedia Commons — файли вимови польського Вікісловника{wordBy?.wikt ? ` (${wordBy.wikt})` : ''} та Lingua Libre{wordBy?.Olaf ? ` (диктор Olaf, ${wordBy.Olaf})` : ''}; вільні ліцензії (CC BY / CC BY-SA), автор і ліцензія кожного запису — на сторінці файлу в Commons.</p>
          <p><b>Форми слів:</b> PoliMorf (ліцензія BSD). <b>Значення слів:</b> посилання на Wielki słownik języka polskiego PAN (wsjp.pl) — відкривається на сайті словника.</p>
          <p>Перевірка вправ працює за ключами відповідей, без штучного інтелекту. Усі записи — живі голоси, синтезу мовлення немає.</p>
        </div>
      </section>
    </div>
  );
}
