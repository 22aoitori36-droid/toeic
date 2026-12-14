import { recordResult, getSolved, getQuestionFlags, setQuestionFlag } from './storage.js';
import { dateStr } from './srs.js';
import { stopSpeech } from './speech.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const LETTERS = 'ABCD';

export function addQuestionFlag(el, id) {
  const button = document.createElement('button');
  button.className = 'btn sm question-flag';
  button.textContent = '⚑ わからなかった';
  button.setAttribute('aria-pressed', String(!!getQuestionFlags()[id]));
  button.onclick = () => {
    const marked = button.getAttribute('aria-pressed') !== 'true';
    if (setQuestionFlag(id, marked)) button.setAttribute('aria-pressed', String(marked));
    else alert('チェックを保存できませんでした。');
  };
  el.querySelector('#qFb .expl').before(button);
}

// 分類は既存のジャンル・場面などで絞り込んだ後の設問に適用する。
export function addPracticeGroups(el, questions, start) {
  const solved = getSolved();
  const flags = getQuestionFlags();
  const groups = { 新規: [], 学習済み: [], 要注意: [] };
  for (const question of questions) {
    const id = question.id;
    const group = flags[id] ? '要注意' : solved[id] ? '学習済み' : '新規';
    groups[group].push(question);
  }
  el.insertAdjacentHTML('beforeend', `
    <h2 class="sec">分類から始める</h2>
    <div class="practice-groups">${Object.entries(groups).map(([name, items]) => `
      <button class="btn" data-group="${name}" ${items.length ? '' : 'disabled'}>
        ${name}<span>${items.length} 問</span>
      </button>`).join('')}
    </div>
    <p class="hint practice-note">1回以上解いた問題は、要注意にチェックしたものを除き「学習済み」に入ります。これまでに正解した問題は「新規」と表示されることがあります。</p>`);
  el.querySelectorAll('[data-group]').forEach(button => {
    button.onclick = () => start(groups[button.dataset.group]);
  });
}

// 4択の共通部品（Part 5・リスニングで共用）
// opts: items, kind('p5'|'ls'), question(item)→HTML, bind?(el,item), hideChoices?(item)→bool,
//       extra?(item)→HTML, summaryText?(item)→string, summaryTag?(item)→string, review?, onExit()
export function runQuiz(el, opts) {
  const { items, kind, question, bind, hideChoices, extra, summaryText, summaryTag, review = false, onExit } = opts;
  let i = 0, correct = 0;
  const results = [];
  document.body.classList.add('inquiz');
  window.scrollTo(0, 0);

  const leave = () => { stopSpeech(); document.body.classList.remove('inquiz'); onExit(); };

  function show() {
    if (i >= items.length) return summary();
    const q = items[i];
    const hidden = hideChoices?.(q);
    el.innerHTML = `
      <div class="qbar">
        <button class="iconbtn" id="qExit" aria-label="終了">✕</button>
        <div class="prog"><span style="width:${i / items.length * 100}%"></span></div>
        <span class="cnt">${i + 1}/${items.length}</span>
      </div>
      <div class="qcard">${question(q)}</div>
      <ul class="choices">${q.choices.map((c, k) => `<li><button class="choice" data-k="${k}">
        <span class="key">${LETTERS[k]}</span><span class="ctext">${hidden ? '—' : esc(c)}</span></button></li>`).join('')}</ul>
      <div id="qFb"></div>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="qNext" disabled>選択肢を選んでください</button></div></div>`;
    bind?.(el, q);
    el.querySelector('#qExit').onclick = leave;
    el.querySelectorAll('.choice').forEach(b => b.onclick = () => answer(q, +b.dataset.k, hidden));
  }

  function answer(q, k, hidden) {
    stopSpeech();
    const ok = k === q.answer;
    if (ok) correct++;
    results.push({ q, ok });
    recordResult(dateStr(), kind, q.id, ok, review, q.genre);
    el.querySelectorAll('.choice').forEach((b, idx) => {
      b.disabled = true;
      if (hidden) b.querySelector('.ctext').textContent = q.choices[idx];
      if (idx === q.answer) b.classList.add('is-correct');
      else if (idx === k) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
    });
    const fb = el.querySelector('#qFb');
    fb.innerHTML = `<div class="fb">
      <div class="verdict ${ok ? 'ok' : 'ng'}"><span class="mark">${ok ? '○' : '×'}</span>
        <div><b>${ok ? '正解' : '不正解'}</b><span>正解は ${LETTERS[q.answer]}. ${esc(q.choices[q.answer])}</span></div></div>
      <div class="expl"><h3>解説</h3><p>${esc(q.explanation_ja)}</p>${extra?.(q) ?? ''}</div></div>`;
    addQuestionFlag(el, q.id);
    const next = el.querySelector('#qNext');
    next.disabled = false;
    next.textContent = i + 1 >= items.length ? '結果を見る' : '次へ';
    next.onclick = () => { stopSpeech(); i++; show(); };
    fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function summary() {
    const pct = Math.round(correct / items.length * 100);
    el.innerHTML = `
      <div class="score"><div class="big">${correct}<small> / ${items.length}</small></div>
        <p class="hint">正答率 ${pct}%</p></div>
      <h2 class="sec">結果</h2>
      <ul class="reslist">${results.map(r => `<li><span class="${r.ok ? 'o' : 'x'}">${r.ok ? '○' : '×'}</span>
        <div class="t">${esc(summaryText ? summaryText(r.q) : r.q.id)}${summaryTag ? `<small>${esc(summaryTag(r.q))}</small>` : ''}</div></li>`).join('')}</ul>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="qBack">戻る</button></div></div>`;
    el.querySelector('#qBack').onclick = leave;
    window.scrollTo(0, 0);
  }

  show();
}
