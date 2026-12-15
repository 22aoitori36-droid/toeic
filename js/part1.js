import { esc, addSinglePractice } from './quiz.js';
import { speakSequence, speechSupported, bindPlayback } from './speech.js';
import { load } from './storage.js';
import { choicesTr } from './trhtml.js';
import { dateStr } from './srs.js';

const KINDS = { すべて: null, 人物: 'people', '物・場所': 'scene' };
const KIND_NAME = { people: '人物', scene: '物・場所' };
const LETTERS = 'ABCD';

// 写真の出典表示（CC BY / CC BY-SA は表示が条件）
function creditHtml(c) {
  if (!c) return '';
  const who = c.artist ? `${esc(c.artist)} / ` : '';
  return `<p class="credit">写真: ${who}${esc(c.license)}${c.url ? ` ・ <a href="${esc(c.url)}" target="_blank" rel="noopener">出典</a>` : ''}</p>`;
}

export const p1Options = {
  kind: 'p1',
  hideChoices: () => true,
  question: q => `<div class="qmeta"><span class="tag subj">写真描写</span><span class="tag">${KIND_NAME[q.kind] ?? ''}</span></div>
    <figure class="photo"><img src="${esc(q.image)}" alt="" decoding="async"></figure>
    <div class="playrow">
      <button class="btn primary" id="p1Play">▶ 再生</button>
      <button class="btn" id="p1Slow">🐢 遅め</button>
    </div>
    <p class="qtext">写真を見て、最も適切な文を選びましょう。</p>`,
  bind: (root, q, state) => {
    const play = rate => speakSequence(q.choices.map((c, k) => `${LETTERS[k]}. ${c}`), { rate });
    bindPlayback(root, play, state);
  },
  extra: q => {
    const words = (q.words ?? []).map(w => `<li><b>${esc(w.en)}</b> ${esc(w.ja)}</li>`).join('');
    return `${choicesTr(q)}${words ? `<div class="point"><div class="pt">語彙</div><ul class="vlist">${words}</ul></div>` : ''}${creditHtml(q.credit)}`;
  },
  genre: 'Part 1',
  summaryText: q => q.choices[q.answer],
  summaryTag: q => KIND_NAME[q.kind] ?? '',
};
// runQuiz は項目ごとの genre を q.genre から読む
const withGenre = list => list.map(q => ({ ...q, genre: 'Part 1' }));

// 写真は Part 1 を開いてから、少数ずつオフライン用に取得する。
let warming;
async function cachePhotos(questions) {
  let next = 0;
  async function worker() {
    while (next < questions.length) {
      const q = questions[next++];
      try {
        const res = await fetch(q.image);
        if (!res.ok) return;
      } catch { return; }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
}

export function renderPart1(el, data) {
  if (!warming && 'serviceWorker' in navigator) {
    warming = navigator.serviceWorker.ready.then(() => cachePhotos(data.part1));
  }
  const all = withGenre(data.part1 ?? []);
  let kindLabel = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) { el.innerHTML = `<div class="empty">Part 1 の問題データがありません。</div>`; return; }
    if (!speechSupported) { el.innerHTML = `<div class="empty">このブラウザは読み上げに対応していません。</div>`; return; }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.p1 ?? [0, 0];
    const wrongCount = all.filter(q => wrong[q.id]).length;
    const pool = () => KINDS[kindLabel] ? all.filter(q => q.kind === KINDS[kindLabel]) : all;
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${all.length}</div><div class="lbl">収録問題</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">写真の種類</h2>
      <div class="chips">${Object.entries(KINDS).map(([t, v]) => {
        const c = v ? all.filter(q => q.kind === v).length : all.length;
        return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === kindLabel}">${esc(t)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <p class="hint" style="margin-top:12px">写真を見て、読み上げられる4つの文から正しいものを選びます。文は解答後に表示されます。</p>
      <button class="cta primary" id="p1Start"><b>始める</b><span>${esc(kindLabel)} から <b data-size></b> 問</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { kindLabel = c.dataset.t; home(); });
    addSinglePractice(el, pool(), p1Options, home, all.length);
  }
  home();
}
