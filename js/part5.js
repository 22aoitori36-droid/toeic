import { runQuiz, esc, shuffle } from './quiz.js';

const COUNT = 10;

export const p5Options = {
  kind: 'p5',
  question: q => `<p class="muted">${esc(q.genre)}</p>
    <p class="q-text">${esc(q.sentence).replace(/-{3,}/g, '<span class="blank">&nbsp;</span>')}</p>`,
};

export function renderPart5(el, data) {
  const all = data.part5;
  let genre = 'すべて';

  function home() {
    if (!all.length) {
      el.innerHTML = `<div class="card"><p>問題データがありません。</p><p class="muted">data/part5.json に追加してください。</p></div>`;
      return;
    }
    const genres = ['すべて', ...new Set(all.map(q => q.genre))];
    const pool = () => genre === 'すべて' ? all : all.filter(q => q.genre === genre);
    el.innerHTML = `<div class="card"><p>ジャンル</p>
      <div class="chips">${genres.map(g =>
        `<button class="chip ${g === genre ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <p class="muted">${pool().length} 問から最大 ${COUNT} 問出題</p></div>
      <button class="btn primary" id="p5Start">始める</button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { genre = c.dataset.g; home(); });
    el.querySelector('#p5Start').onclick = () => runQuiz(el, {
      items: shuffle(pool()).slice(0, COUNT),
      ...p5Options,
      onExit: home,
    });
  }

  home();
}
