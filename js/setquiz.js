import { recordResult } from './storage.js';
import { dateStr } from './srs.js';
import { stopSpeech } from './speech.js';
import { esc, shuffle, showResults, addQuestionFlag, addPracticeGroups } from './quiz.js';

const LETTERS = 'ABCD';

export function setQuestions(sets) {
  return sets.flatMap(set => set.questions.map((q, k) => ({
    set, q, n: k + 1, id: `${set.id}-${k + 1}`,
  })));
}

export function addSetPractice(el, sets, options, onExit) {
  addPracticeGroups(el, setQuestions(sets), options.kind, (questions, count) => {
    const grouped = new Map();
    for (const item of questions) {
      if (!grouped.has(item.set)) grouped.set(item.set, []);
      grouped.get(item.set).push(item.id);
    }
    const selected = [], onlyIds = new Set();
    for (const set of shuffle(grouped.keys())) {
      const ids = grouped.get(set);
      const room = count - onlyIds.size;
      if (!room) break;
      selected.push(set);
      // 最終セットの一部だけを出す場合も、先頭の設問に偏らせない。
      const take = ids.length > room ? shuffle(ids).slice(0, room) : ids;
      take.forEach(id => onlyIds.add(id));
    }
    runSetQuiz(el, { ...options, sets: selected, onlyIds, onExit });
  });
}

// セット問題（1つの文書／音声に複数の設問）の共通部品。Part 3・4・6・7 で使う。
// opts:
//   sets            [{ id, questions:[{choices, answer, explanation_ja, ...}], ... }]
//   kind            'p3'|'p4'|'p6'|'p7'（記録用）
//   onlyIds?        Set。指定すると、その設問（"<セットid>-<番号>"）だけ出す（間違い復習用）
//   title(set)      文書ヘッダに出す短い名前
//   stimulus(set, ctx) → HTML   文書または音声ボタン。ctx = { n, filled:{番号:選んだ文}, answered }
//   bind?(root, set)            stimulus を描いたあとに呼ぶ（音声ボタンの設定など）
//   question(q, set, n) → HTML  設問の表示
//   hideChoices?(q, set) → bool 解答前は選択肢の文字を隠す
//   extra?(q, set, n) → HTML    同じ資料の最後の解答後と結果の見返しで表示する訳・スクリプト
//   genre?(q, set)              ジャンル別正答率用の名前
//   summaryText(set, q, n)      結果一覧の1行
//   review, onExit
export function runSetQuiz(el, opts) {
  const { sets, kind, onlyIds, title, stimulus, bind, question, hideChoices, extra, genre, review = false, onExit } = opts;
  const items = setQuestions(sets)
    .filter(it => !onlyIds || onlyIds.has(it.id));
  let i = 0, stimOpen = true;
  const filled = {};              // セットid → { 空所番号: 正解の文 }
  const results = [];
  document.body.classList.add('inquiz');
  window.scrollTo(0, 0);

  const leave = () => { stopSpeech(); document.body.classList.remove('inquiz'); onExit(); window.scrollTo(0, 0); };
  const ctxOf = (it, answered) => ({ n: it.n, filled: filled[it.set.id] ?? {}, answered });

  function show() {
    if (i >= items.length) return showResults(el, results, opts, leave);
    const it = items[i], { set, q, n } = it;
    const hidden = hideChoices?.(q, set);
    const group = items.filter(item => item.set === set);
    const position = group.indexOf(it) + 1;
    el.innerHTML = `
      <div class="qbar">
        <button class="iconbtn" id="qExit" aria-label="終了">✕</button>
        <div class="prog"><span style="width:${i / items.length * 100}%"></span></div>
        <span class="cnt">${i + 1}/${items.length}</span>
      </div>
      <details class="stim" ${stimOpen ? 'open' : ''}>
        <summary><span>${esc(title(set))}</span><small>今回の設問 ${position}/${group.length}</small></summary>
        <div class="stimbody">${stimulus(set, ctxOf(it, false))}</div>
      </details>
      <div class="qcard">${question(q, set, n)}</div>
      <ul class="choices">${q.choices.map((c, k) => `<li><button class="choice" data-k="${k}">
        <span class="key">${LETTERS[k]}</span><span class="ctext">${hidden ? '—' : esc(c)}</span></button></li>`).join('')}</ul>
      <div id="qFb"></div>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="qNext" disabled>選択肢を選んでください</button></div></div>`;
    el.querySelector('.stim').addEventListener('toggle', e => { stimOpen = e.target.open; });
    bind?.(el, set);
    el.querySelector('#qExit').onclick = leave;
    el.querySelectorAll('.choice').forEach(b => b.onclick = () => answer(it, +b.dataset.k, hidden));
  }

  function answer(it, k, hidden) {
    stopSpeech();
    const { set, q, n, id } = it;
    // 同じ資料の設問は連続する。絞り込み・復習では今回出題する最後の設問で判定する。
    const lastInSet = items[i + 1]?.set !== set;
    const supplement = lastInSet ? extra?.(q, set, n) ?? '' : '';
    const ok = k === q.answer;
    results.push({ ...it, ok, chosen: k });
    recordResult(dateStr(), kind, id, ok, review, genre?.(q, set));
    (filled[set.id] ??= {})[n] = q.choices[q.answer];
    el.querySelectorAll('.choice').forEach((b, idx) => {
      b.disabled = true;
      if (hidden) b.querySelector('.ctext').textContent = q.choices[idx];
      if (idx === q.answer) b.classList.add('is-correct');
      else if (idx === k) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
    });
    // 解答後は、文書の空所に正解を入れて見せる（音声ボタンの場合はそのまま）
    el.querySelector('.stimbody').innerHTML = stimulus(set, ctxOf(it, true));
    bind?.(el, set);
    el.querySelector('#qFb').innerHTML = `<div class="fb">
      <div class="verdict ${ok ? 'ok' : 'ng'}"><span class="mark">${ok ? '○' : '×'}</span>
        <div><b>${ok ? '正解' : '不正解'}</b><span>正解は ${LETTERS[q.answer]}. ${esc(q.choices[q.answer])}</span></div></div>
      <div class="expl"><h3>解説</h3><p>${esc(q.explanation_ja)}</p>${supplement}</div></div>`;
    addQuestionFlag(el, id);
    const next = el.querySelector('#qNext');
    next.disabled = false;
    next.textContent = i + 1 >= items.length ? '結果を見る' : '次へ';
    next.onclick = () => { stopSpeech(); i++; show(); };
    el.querySelector('#qFb').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  show();
}
