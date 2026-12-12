import { runQuiz, esc, shuffle } from './quiz.js';
import { speak, speakSequence, speechSupported } from './speech.js';

const COUNT = 10;
const TYPES = { すべて: null, '応答': 'response', '会話・アナウンス': 'talk' };
const LETTERS = 'ABCD';

export const lsOptions = {
  kind: 'ls',
  hideChoices: q => q.readChoices,
  question: q => `<p class="muted">${q.type === 'response' ? '応答問題' : '会話・アナウンス'}</p>
    <div class="play-row">
      <button class="btn primary" id="lsPlay">▶ 再生</button>
      <button class="btn" id="lsSlow">🐢 遅め</button>
    </div>
    <p class="q-text">${esc(q.question)}</p>`,
  bind: (root, q) => {
    const play = rate => {
      const texts = [q.script];
      if (q.readChoices) q.choices.forEach((c, k) => texts.push(`${LETTERS[k]}. ${c}`));
      speakSequence(texts, { rate });
    };
    root.querySelector('#lsPlay').onclick = () => play();
    root.querySelector('#lsSlow').onclick = () => play(0.65);
  },
  extra: q => `<p class="script">スクリプト: ${esc(q.script)}</p>`,
};

export function renderListening(el, data) {
  const all = data.listening;
  let typeLabel = 'すべて';

  function home() {
    if (!all.length) {
      el.innerHTML = `<div class="card"><p>問題データがありません。</p><p class="muted">data/listening.json に追加してください。</p></div>`;
      return;
    }
    if (!speechSupported) {
      el.innerHTML = `<div class="card"><p>このブラウザは読み上げに対応していません。</p></div>`;
      return;
    }
    const pool = () => TYPES[typeLabel] ? all.filter(q => q.type === TYPES[typeLabel]) : all;
    el.innerHTML = `<div class="card"><p>種類</p>
      <div class="chips">${Object.keys(TYPES).map(t =>
        `<button class="chip ${t === typeLabel ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <p class="muted">${pool().length} 問から最大 ${COUNT} 問出題。音声を聞いて答えます（画面に英文は出ません）。</p></div>
      <button class="btn primary" id="lsStart">始める</button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { typeLabel = c.dataset.t; home(); });
    el.querySelector('#lsStart').onclick = () => runQuiz(el, {
      items: shuffle(pool()).slice(0, COUNT),
      ...lsOptions,
      onExit: home,
    });
  }

  home();
}
