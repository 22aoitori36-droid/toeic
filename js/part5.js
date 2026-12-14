import { runQuiz, esc, shuffle, addPracticeGroups } from './quiz.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';

const COUNT = 10;
const blankText = s => String(s).replace(/-{3,}/g, '____');

export const p5Options = {
  kind: 'p5',
  question: q => `<div class="qmeta"><span class="tag subj">${esc(q.genre)}</span></div>
    <p class="qtext">${esc(q.sentence).replace(/-{3,}/g, '<span class="blank">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>')}</p>`,
  extra: q => q.translation_ja
    ? `<div class="point"><div class="pt">全訳</div><p class="en">${esc(q.sentence.replace(/-{3,}/, q.choices[q.answer]))}</p><p class="tr">${esc(q.translation_ja)}</p></div>` : '',
  summaryText: q => blankText(q.sentence),
  summaryTag: q => q.genre,
};

export function renderPart5(el, data) {
  const all = data.part5;
  let genre = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) {
      el.innerHTML = `<div class="empty">問題データがありません。data/part5.json に追加してください。</div>`;
      return;
    }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.p5 ?? [0, 0];
    const wrongCount = all.filter(q => wrong[q.id]).length;
    const genres = ['すべて', ...new Set(all.map(q => q.genre))];
    const pool = () => genre === 'すべて' ? all : all.filter(q => q.genre === genre);
    const n = Math.min(COUNT, pool().length);
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${all.length}</div><div class="lbl">収録問題</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">ジャンル</h2>
      <div class="chips">${genres.map(g => {
        const c = g === 'すべて' ? all.length : all.filter(q => q.genre === g).length;
        return `<button class="chip" data-g="${esc(g)}" aria-pressed="${g === genre}">${esc(g)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <button class="cta primary" id="p5Start"><b>始める</b><span>${esc(genre)} から ${n} 問</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { genre = c.dataset.g; home(); });
    const start = questions => runQuiz(el, {
      items: shuffle(questions).slice(0, COUNT),
      ...p5Options,
      onExit: home,
    });
    el.querySelector('#p5Start').onclick = () => start(pool());
    addPracticeGroups(el, pool(), start);
  }

  home();
}
