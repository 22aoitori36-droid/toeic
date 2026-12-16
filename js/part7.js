import { addSetPractice } from './setquiz.js';
import { esc } from './quiz.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';

const FORMAT = { single: '1文書', double: '2文書', triple: '3文書' };

const docHtml = (p, label) => `<div class="doc">
  <p class="dh">${label ? `<b>${esc(label)}</b>　` : ''}${esc(p.docType)}${p.title ? `：${esc(p.title)}` : ''}</p>
  ${esc(p.text).split('\n').map(t => `<p>${t}</p>`).join('')}</div>`;

export const p7Options = {
  kind: 'p7',
  title: set => `${set.passages.map(p => p.docType).join('＋')}：${set.passages[0].title ?? ''}`,
  stimulus: set => set.passages.map((p, i) => docHtml(p, set.passages.length > 1 ? `文書${i + 1}` : '')).join('<hr class="docsep">'),
  question: (q, set) => `<div class="qmeta"><span class="tag subj">${FORMAT[set.format] ?? '読解'}</span></div>
    <p class="qtext">${esc(q.question)}</p>`,
  extra: (q, set, n, showFull) => showFull && set.passages.some(p => p.translation_ja)
    ? `<details class="full-tr"><summary>全文の訳を見る</summary><div class="point">${set.passages.map((p, i) => p.translation_ja
        ? `${set.passages.length > 1 ? `<p class="dh"><b>文書${i + 1}</b>　${esc(p.docType)}</p>` : ''}<p class="tr">${esc(p.translation_ja)}</p>` : '').join('<hr class="docsep">')}</div></details>` : '',
  genre: (q, set) => `P7 ${FORMAT[set.format] ?? '読解'}`,
  summaryText: (set, q) => q.question,
};

export function renderPart7(el, data) {
  const all = data.part7 ?? [];
  let fmt = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) {
      el.innerHTML = `<div class="empty">問題データがありません。data/part7.json に追加してください。</div>`;
      return;
    }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.p7 ?? [0, 0];
    const qTotal = all.reduce((s, x) => s + x.questions.length, 0);
    const wrongCount = all.reduce((s, x) => s + x.questions.filter((_, k) => wrong[`${x.id}-${k + 1}`]).length, 0);
    const fmts = ['すべて', ...Object.keys(FORMAT).filter(f => all.some(s => s.format === f))];
    const label = f => f === 'すべて' ? f : FORMAT[f];
    const pool = () => fmt === 'すべて' ? all : all.filter(s => s.format === fmt);
    const scoped = pool().reduce((s, x) => s + x.questions.length, 0);
    const filtered = scoped !== qTotal;
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${filtered ? `${scoped}<small> / ${qTotal}</small>` : qTotal}</div><div class="lbl">${filtered ? `${esc(label(fmt))}｜全体` : '収録設問'}</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">このPartの今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">文書の数</h2>
      <div class="chips">${fmts.map(f => {
        const c = all.reduce((sum, s) => sum + (f === 'すべて' || s.format === f ? s.questions.length : 0), 0);
        return `<button class="chip" data-f="${esc(f)}" aria-pressed="${f === fmt}">${esc(label(f))}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <p class="hint" style="margin-top:12px">文書を読んで設問に答えます。文書は見出しを押すと閉じられます。</p>
      <button class="cta primary" id="p7Start"><b><span data-size></span>問を始める</b><span data-condition>${esc(label(fmt))}</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { fmt = c.dataset.f; home(); });
    addSetPractice(el, pool(), p7Options, home, qTotal);
  }

  home();
}
