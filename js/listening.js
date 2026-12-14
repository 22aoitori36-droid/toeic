import { choicesTr } from './trhtml.js';
import { runQuiz, esc, shuffle, addPracticeGroups } from './quiz.js';
import { speakSequence, speechSupported } from './speech.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';

const COUNT = 10;
const TALK_LABEL = '会話・アナウンス（1問形式）';
const TYPES = { すべて: null, '応答': 'response', [TALK_LABEL]: 'talk' };
const TYPE_NAME = { response: '応答問題', talk: TALK_LABEL };
const LETTERS = 'ABCD';

export const lsOptions = {
  kind: 'ls',
  hideChoices: q => q.readChoices,
  question: q => `<div class="qmeta"><span class="tag subj">${TYPE_NAME[q.type]}</span></div>
    <div class="playrow">
      <button class="btn primary" id="lsPlay">▶ 再生</button>
      <button class="btn" id="lsSlow">🐢 遅め</button>
    </div>
    <p class="qtext">${esc(q.question)}</p>`,
  bind: (root, q) => {
    const play = rate => {
      const texts = [q.script];
      if (q.readChoices) q.choices.forEach((c, k) => texts.push(`${LETTERS[k]}. ${c}`));
      speakSequence(texts, { rate });
    };
    root.querySelector('#lsPlay').onclick = () => play();
    root.querySelector('#lsSlow').onclick = () => play(0.65);
  },
  extra: q => `<div class="point"><div class="pt">スクリプト</div><p class="en">${esc(q.script)}</p>${q.script_ja ? `<p class="tr">${esc(q.script_ja)}</p>` : ''}</div>${choicesTr(q, { question: q.type === 'talk' ? q.question_ja : '' })}`,
  summaryText: q => q.script,
  summaryTag: q => TYPE_NAME[q.type],
};

export function renderListening(el, data) {
  const all = data.listening;
  let typeLabel = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) {
      el.innerHTML = `<div class="empty">問題データがありません。data/listening.json に追加してください。</div>`;
      return;
    }
    if (!speechSupported) {
      el.innerHTML = `<div class="empty">このブラウザは読み上げに対応していません。</div>`;
      return;
    }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.ls ?? [0, 0];
    const wrongCount = all.filter(q => wrong[q.id]).length;
    const pool = () => TYPES[typeLabel] ? all.filter(q => q.type === TYPES[typeLabel]) : all;
    const n = Math.min(COUNT, pool().length);
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${all.length}</div><div class="lbl">収録問題</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">種類</h2>
      <div class="chips">${Object.entries(TYPES).map(([t, v]) => {
        const c = v ? all.filter(q => q.type === v).length : all.length;
        return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === typeLabel}">${esc(t)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <p class="hint part2-format">Part 3・4 の形式の問題を、1問ずつ出題します</p>
      <p class="hint" style="margin-top:12px">音声を聞いて答えます。画面に英文は出ません。</p>
      <button class="cta primary" id="lsStart"><b>始める</b><span>${esc(typeLabel)} から ${n} 問</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { typeLabel = c.dataset.t; home(); });
    const start = questions => runQuiz(el, {
      items: shuffle(questions).slice(0, COUNT),
      ...lsOptions,
      onExit: home,
    });
    el.querySelector('#lsStart').onclick = () => start(pool());
    addPracticeGroups(el, pool(), start);
  }

  home();
}
