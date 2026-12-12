import { recordResult } from './storage.js';
import { dateStr } from './srs.js';
import { stopSpeech } from './speech.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const LETTERS = 'ABCD';

// 4択の共通部品（Part 5・リスニングで共用）
// opts: items, kind('p5'|'ls'), question(item)→HTML, bind?(el,item), hideChoices?(item)→bool, extra?(item)→HTML,
//       review?, onExit()
export function runQuiz(el, opts) {
  const { items, kind, question, bind, hideChoices, extra, review = false, onExit } = opts;
  let i = 0, correct = 0;

  function show() {
    if (i >= items.length) return summary();
    const q = items[i];
    const hidden = hideChoices?.(q);
    el.innerHTML = `<p class="muted center">${i + 1} / ${items.length}</p>
      <div class="card">${question(q)}</div>
      <div id="qChoices">${q.choices.map((c, k) =>
        `<button class="btn choice" data-k="${k}">${LETTERS[k]}. ${hidden ? '' : esc(c)}</button>`).join('')}</div>
      <div id="qResult"></div>`;
    bind?.(el, q);
    el.querySelectorAll('.choice').forEach(b => b.onclick = () => answer(q, +b.dataset.k, hidden));
  }

  function answer(q, k, hidden) {
    stopSpeech();
    const ok = k === q.answer;
    if (ok) correct++;
    recordResult(dateStr(), kind, q.id, ok, review, q.genre);
    el.querySelectorAll('.choice').forEach((b, idx) => {
      b.disabled = true;
      if (hidden) b.textContent = `${LETTERS[idx]}. ${q.choices[idx]}`;
      if (idx === q.answer) b.classList.add('ok');
      else if (idx === k) b.classList.add('ng');
    });
    const last = i + 1 >= items.length;
    el.querySelector('#qResult').innerHTML = `<div class="card explain">
        <p class="big">${ok ? '✅ 正解' : '❌ 不正解'}　<span class="muted">正解 ${LETTERS[q.answer]}</span></p>
        <p>${esc(q.explanation_ja)}</p>${extra?.(q) ?? ''}</div>
      <button class="btn primary" id="qNext">${last ? '結果を見る' : '次へ'}</button>`;
    el.querySelector('#qNext').onclick = () => { stopSpeech(); i++; show(); };
    el.querySelector('#qNext').scrollIntoView({ block: 'nearest' });
  }

  function summary() {
    el.innerHTML = `<div class="card center"><p class="big">${correct} / ${items.length} 問正解</p>
      <p class="muted">正答率 ${Math.round(correct / items.length * 100)}%</p>
      <button class="btn primary" id="qBack">戻る</button></div>`;
    el.querySelector('#qBack').onclick = () => { stopSpeech(); onExit(); };
  }

  show();
}
