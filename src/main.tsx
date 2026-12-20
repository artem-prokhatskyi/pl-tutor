import { render } from 'preact';
import './styles.css';
import { toast, useRoute, go } from './ui';
import { Dock, Icon } from './ui/basic';
import { WordCard } from './ui/wordcard';
import { Home } from './screens/home';
import { Course, LessonScreen, StationScreen } from './screens/course';
import { Review } from './screens/review';
import { Situations, SituationScreen, Train } from './screens/situations';
import { SpeakScreen } from './screens/speak';
import { Words } from './screens/words';
import { Settings } from './screens/settings';

const TABS: [string, string, string][] = [
  ['', 'Сьогодні', 'home'],
  ['course', 'Курс', 'book'],
  ['situations', 'Ситуації', 'chat'],
  ['speak', 'Вимова', 'wave'],
  ['words', 'Слова', 'cards'],
];

function App() {
  const r = useRoute();
  const msg = toast.use();
  const [a, b, c, d] = r;
  let screen;
  let tabs = true;
  if (!a) screen = <Home />;
  else if (a === 'course') screen = <Course />;
  else if (a === 'lesson' && b && c) { screen = <StationScreen lesson={Number(b)} station={Number(c)} stepId={d} />; tabs = false; }
  else if (a === 'lesson' && b) screen = <LessonScreen n={Number(b)} />;
  else if (a === 'review') { screen = <Review />; tabs = false; }
  else if (a === 'situations') screen = <Situations />;
  else if (a === 'situation' && b && c === 'train') { screen = <Train id={b} section={d} />; tabs = false; }
  else if (a === 'situation' && b) screen = <SituationScreen id={b} />;
  else if (a === 'speak') screen = <SpeakScreen tab={b} />;
  else if (a === 'words') screen = <Words />;
  else if (a === 'settings') screen = <Settings />;
  else screen = <Home />;
  const active = a === 'lesson' ? 'course' : a === 'situation' ? 'situations' : a === 'review' ? 'words' : a || '';
  return (
    <div class={`app ${tabs ? 'with-tabs' : ''}`}>
      <main>{screen}</main>
      <div class="floating">
        {msg && <div class="toast">{msg}</div>}
        <Dock />
      </div>
      {tabs && (
        <nav class="tabs">
          {TABS.map(([path, label, icon]) => (
            <button type="button" class={active === path ? 'on' : ''} onClick={() => go(path)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
      )}
      <WordCard />
    </div>
  );
}

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support is optional */ }); });
}
// ask the browser not to evict the learner's progress and cached recordings
navigator.storage?.persist?.().catch(() => {});
