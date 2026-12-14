import { runSetQuiz, addSetPractice } from './setquiz.js';
import { esc, shuffle } from './quiz.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';

const COUNT = 3; // 1回に出す文書の数

// 本文の [1]〜[4] を、現在の空所（強調）・他の空所（番号だけ）・解答済み（正解の文）に置き換える
const passageHtml = (set, ctx) => esc(set.passage).split('\n').map(p => `<p>${
  p.replace(/\[(\d)\]/g, (_, d) => {
    const n = +d;
    if (ctx.filled[n]) return `<mark class="fill">${esc(ctx.filled[n])}</mark>`;
    return `<span class="gap ${n === ctx.n ? 'cur' : ''}">${n}</span>`;
  })}</p>`).join('');

export const p6Options = {
  kind: 'p6',
  title: set => `${set.docType}：${set.title}`,
  stimulus: (set, ctx) => `<div class="doc">${passageHtml(set, ctx)}</div>`,
  question: (q, set, n) => `<div class="qmeta"><span class="tag subj">${esc(q.kind)}</span></div>
    <p class="qtext">空所 <b>${n}</b> に入る最も適切なものを選びましょう。</p>`,
  extra: (q, set) => set.translation_ja
    ? `<div class="point"><div class="pt">全文の訳</div><p class="tr">${esc(set.translation_ja)}</p></div>` : '',
  genre: q => `P6 ${q.kind}`,
  summaryText: (set, q, n) => `空所 ${n}（${q.kind}）`,
};

export function renderPart6(el, data) {
  const all = data.part6 ?? [];
  let docType = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) {
      el.innerHTML = `<div class="empty">問題データがありません。data/part6.json に追加してください。</div>`;
      return;
    }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.p6 ?? [0, 0];
    const qTotal = all.reduce((s, x) => s + x.questions.length, 0);
    const wrongCount = all.reduce((s, x) => s + x.questions.filter((_, k) => wrong[`${x.id}-${k + 1}`]).length, 0);
    const types = ['すべて', ...new Set(all.map(s => s.docType))];
    const pool = () => docType === 'すべて' ? all : all.filter(s => s.docType === docType);
    const n = Math.min(COUNT, pool().length);
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${qTotal}</div><div class="lbl">収録設問</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">文書の種類</h2>
      <div class="chips">${types.map(t => {
        const c = t === 'すべて' ? all.length : all.filter(s => s.docType === t).length;
        return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === docType}">${esc(t)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <p class="hint" style="margin-top:12px">文書の空所に入る語句・文を選びます。1文書に空所が4つあります。</p>
      <button class="cta primary" id="p6Start"><b>始める</b><span>${esc(docType)} から ${n} 文書</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { docType = c.dataset.t; home(); });
    addSetPractice(el, pool(), COUNT, p6Options, home);
    el.querySelector('#p6Start').onclick = () => runSetQuiz(el, {
      sets: shuffle(pool()).slice(0, COUNT),
      ...p6Options,
      onExit: home,
    });
  }

  home();
}
