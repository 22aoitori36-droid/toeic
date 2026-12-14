import { recordResult } from './storage.js';
import { dateStr } from './srs.js';
import { stopSpeech } from './speech.js';
import { esc, shuffle, addQuestionFlag, addPracticeGroups } from './quiz.js';

const LETTERS = 'ABCD';

export function setQuestions(sets) {
  return sets.flatMap(set => set.questions.map((q, k) => ({
    set, q, n: k + 1, id: `${set.id}-${k + 1}`,
  })));
}

export function addSetPractice(el, sets, limit, options, onExit) {
  addPracticeGroups(el, setQuestions(sets), questions => {
    // 設問単位で抽出し、同じ文書・音声の設問は元の順番でまとめて出す。
    const matchingSets = new Set(questions.map(item => item.set));
    runSetQuiz(el, {
      ...options,
      sets: shuffle(matchingSets).slice(0, limit),
      onlyIds: new Set(questions.map(item => item.id)),
      onExit,
    });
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
//   extra?(q, set, n) → HTML    解答後の解説に足す表示
//   genre?(q, set)              ジャンル別正答率用の名前
//   summaryText(set, q, n)      結果一覧の1行
//   review, onExit
export function runSetQuiz(el, opts) {
  const { sets, kind, onlyIds, title, stimulus, bind, question, hideChoices, extra, genre, summaryText, review = false, onExit } = opts;
  const items = setQuestions(sets)
    .filter(it => !onlyIds || onlyIds.has(it.id));
  let i = 0, correct = 0, stimOpen = true;
  const filled = {};              // セットid → { 空所番号: 正解の文 }
  const results = [];
  document.body.classList.add('inquiz');
  window.scrollTo(0, 0);

  const leave = () => { stopSpeech(); document.body.classList.remove('inquiz'); onExit(); };
  const ctxOf = (it, answered) => ({ n: it.n, filled: filled[it.set.id] ?? {}, answered });

  function show() {
    if (i >= items.length) return summary();
    const it = items[i], { set, q, n } = it;
    const hidden = hideChoices?.(q, set);
    const total = set.questions.length;
    el.innerHTML = `
      <div class="qbar">
        <button class="iconbtn" id="qExit" aria-label="終了">✕</button>
        <div class="prog"><span style="width:${i / items.length * 100}%"></span></div>
        <span class="cnt">${i + 1}/${items.length}</span>
      </div>
      <details class="stim" ${stimOpen ? 'open' : ''}>
        <summary><span>${esc(title(set))}</span><small>設問 ${n}/${total}</small></summary>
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
    const lastInSet = review ? n === set.questions.length : items[i + 1]?.set !== set;
    const ok = k === q.answer;
    if (ok) correct++;
    results.push({ it, ok });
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
      <div class="expl"><h3>解説</h3><p>${esc(q.explanation_ja)}</p>${extra?.(q, set, n, lastInSet) ?? ''}</div></div>`;
    addQuestionFlag(el, id);
    const next = el.querySelector('#qNext');
    next.disabled = false;
    next.textContent = i + 1 >= items.length ? '結果を見る' : '次へ';
    next.onclick = () => { stopSpeech(); i++; show(); };
    el.querySelector('#qFb').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function summary() {
    const pct = items.length ? Math.round(correct / items.length * 100) : 0;
    el.innerHTML = `
      <div class="score"><div class="big">${correct}<small> / ${items.length}</small></div>
        <p class="hint">正答率 ${pct}%</p></div>
      <h2 class="sec">結果</h2>
      <ul class="reslist">${results.map(({ it, ok }) => `<li><span class="${ok ? 'o' : 'x'}">${ok ? '○' : '×'}</span>
        <div class="t">${esc(summaryText(it.set, it.q, it.n))}<small>${esc(title(it.set))} 設問${it.n}</small></div></li>`).join('')}</ul>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="qBack">戻る</button></div></div>`;
    el.querySelector('#qBack').onclick = leave;
    window.scrollTo(0, 0);
  }

  show();
}
