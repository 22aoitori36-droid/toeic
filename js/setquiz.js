import { recordResult, getSolved, getSettings, saveLastChoice } from './storage.js';
import { dateStr } from './srs.js';
import { stopSpeech } from './speech.js';
import { choiceBadgeHtml, answerReason, positionAnswer, answerTime, questionTools, passageLayout, bindQuizExit, createPracticeTimer, esc, shuffle, showResults, partialNotice, addQuestionFlag, addPracticeGroups } from './quiz.js';

const LETTERS = 'ABCD';

export function setQuestions(sets) {
  return sets.flatMap(set => set.questions.map((q, k) => ({
    set, q, n: k + 1, id: `${set.id}-${k + 1}`,
  })));
}

export function addSetPractice(el, sets, options, onExit, total) {
  addPracticeGroups(el, setQuestions(sets), options.kind, total, (questions, count) => {
    const grouped = new Map();
    for (const item of questions) {
      if (!grouped.has(item.set)) grouped.set(item.set, []);
      grouped.get(item.set).push(item.id);
    }
    // 指定数に届く組み合わせを先に探す。各資料は一度だけ選ぶ。
    const target = Math.min(count, questions.length);
    const solved = getSolved();
    // 「新規」で前回の続きがあるときは、途中まで解いた資料から再開する。
    const unfinished = set => grouped.get(set).length < set.questions.length &&
      grouped.get(set).every(id => !solved[id]);
    const candidates = shuffle(grouped.keys()).sort((a, b) => Number(unfinished(b)) - Number(unfinished(a)));
    const plans = new Map([[0, []]]);
    for (const set of candidates) {
      const size = grouped.get(set).length;
      for (let n = target; n >= size; n--) {
        if (!plans.has(n) && plans.has(n - size)) plans.set(n, [...plans.get(n - size), set]);
      }
      if (plans.has(target)) break;
    }
    const selected = plans.get(Math.max(...plans.keys()));
    const onlyIds = new Set(selected.flatMap(set => grouped.get(set)));
    if (onlyIds.size < target) {
      const rest = candidates.filter(set => !selected.includes(set));
      // 端数は未解答の設問を優先し、空所を先頭から順に進める。
      const set = rest.find(s => grouped.get(s).some(id => !solved[id])) ?? rest[0];
      const ids = grouped.get(set);
      const next = [...ids.filter(id => !solved[id]), ...ids.filter(id => solved[id])];
      next.slice(0, target - onlyIds.size).forEach(id => onlyIds.add(id));
      selected.push(set);
    }
    runSetQuiz(el, { ...options, practice: true, sets: selected, onlyIds, onExit });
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
//   extra?(q, set, n, showFull) → HTML   設問訳は毎回、全文は全問解答後のみ
//   genre?(q, set)              ジャンル別正答率用の名前
//   summaryText(set, q, n)      結果一覧の1行
//   review, onExit
export function runSetQuiz(el, opts) {
  const { sets, kind, onlyIds, title, stimulus, bind, question, hideChoices, extra, genre, review = false, onExit } = opts;
  const items = setQuestions(sets)
    .filter(it => !onlyIds || onlyIds.has(it.id));
  let i = 0, skipped = 0, stimOpen = true, prevSet = null, passageScroll = 0;
  const layoutPassage = passageLayout(kind);
  // 今回出さない既習の空所だけ事前に補う。再出題する設問の答えは伏せる。
  const solved = getSolved();
  const filled = {};
  for (const set of sets) {
    const answers = filled[set.id] = {};
    set.questions.forEach((q, k) => {
      const id = `${set.id}-${k + 1}`;
      if (onlyIds && !onlyIds.has(id) && solved[id]) answers[k + 1] = q.choices[q.answer];
    });
  }
  const results = [];
  const timer = createPracticeTimer(kind, opts.practice);
  const once = opts.practice && bind && getSettings().listeningExamMode === true;
  let playback;
  document.body.classList.add('inquiz');
  window.scrollTo(0, 0);

  const leave = () => { timer?.stop(); stopSpeech(); document.body.classList.remove('inquiz'); onExit(); window.scrollTo(0, 0); };
  const ctxOf = (it, answered) => ({ n: it.n, filled: filled[it.set.id] ?? {}, answered });

  function findEvidenceParagraph(root, q) {
    const paras = [...root.querySelectorAll('.stimbody .doc p:not(.dh)')];
    if (!paras.length) return null;
    const stop = new Set(['the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'will', 'would', 'about', 'what', 'which', 'where', 'when', 'according', 'passage', 'article', 'email', 'notice', 'memo', 'letter', 'most', 'likely', 'true', 'not', 'are', 'was', 'were', 'been', 'into', 'your', 'their', 'they', 'there', 'than', 'then']);
    const tokens = `${q.question ?? ''} ${q.choices[q.answer] ?? ''} ${q.explanation_ja ?? ''}`
      .toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(w => !stop.has(w)) ?? [];
    let best = null, bestScore = 0;
    for (const p of paras) {
      const words = new Set(p.textContent.toLowerCase().match(/[a-z0-9]+/g));
      let score = 0;
      for (const t of tokens) if (words.has(t)) score += t.length >= 6 ? 2 : 1;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      } else if (score === bestScore) {
        best = null;
      }
    }
    return best;
  }

  function show() {
    if (i >= items.length) return showResults(el, results, opts, leave, timer, skipped);
    const it = items[i], { set, q, n } = it;
    const sameSet = prevSet === set;
    if (!sameSet) { passageScroll = 0; window.scrollTo(0, 0); }
    prevSet = set;
    const hidden = hideChoices?.(q, set);
    const group = items.filter(item => item.set === set);
    const position = group.indexOf(it) + 1;
    const rem = items.length - i - 1;
    let selected = null;
    const unitLabel = bind ? 'この音声の設問' : 'この文書の設問';
    el.innerHTML = `
      <div class="qbar">
        <button class="btn sm exit-button" id="qExit">終了</button>
        <span class="cnt">全体 ${i + 1}/${items.length}（残り${rem}問）</span>
        <div class="prog"><span style="width:${i / items.length * 100}%"></span></div>
      </div>
      <details class="stim" ${stimOpen ? 'open' : ''}>
        <summary><span>${esc(title(set))}</span><small>${unitLabel} ${position}/${group.length}</small></summary>
        <div class="stimbody">${stimulus(set, ctxOf(it, false))}</div>
      </details>
      <div class="qcard">${question(q, set, n)}</div>
      <ul class="choices">${q.choices.map((c, k) => `<li><button class="choice" data-k="${k}" aria-pressed="false">
        <span class="key">${LETTERS[k]}</span><span class="ctext">${hidden ? '—' : esc(c)}</span></button></li>`).join('')}</ul>
      <div id="qFb"></div>
      <div class="actionbar"><div class="in"><span class="hint" id="answerHint">選択肢を選んで「解答する」を押してください。</span><button class="btn primary wide" id="qConfirm" hidden>解答する</button><button class="btn primary wide" id="qNext" hidden></button></div></div>`;
    el.querySelector('.stim').addEventListener('toggle', e => { stimOpen = e.target.open; });
    layoutPassage(el);
    const stimBody = el.querySelector('.stimbody');
    if (sameSet && stimBody && passageScroll > 0) {
      stimBody.scrollTop = passageScroll;
      requestAnimationFrame(() => { stimBody.scrollTop = passageScroll; });
    }
    questionTools(el, kind, it.id, q.question || set.passage, group.length);
    timer.start(el);
    if (position === 1) playback = once ? {} : null;
    const onSkip = once ? null : () => {
      timer.stop();
      while (i < items.length && items[i].set === set) { skipped++; i++; }
      show();
    };
    bind?.(el, set, playback, { onSkip });
    bindQuizExit(el, results, timer, leave);
    const confirmBtn = el.querySelector('#qConfirm');
    const hint = el.querySelector('#answerHint');
    el.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      selected = +b.dataset.k;
      el.querySelectorAll('.choice').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      hint.hidden = true;
      confirmBtn.hidden = false;
    });
    confirmBtn.onclick = () => {
      if (selected === null) return;
      confirmBtn.hidden = true;
      answer(it, selected, hidden);
    };
  }

  function answer(it, k, hidden) {
    const duration = timer.stop();
    const stimBodyBefore = el.querySelector('.stimbody');
    if (stimBodyBefore) passageScroll = stimBodyBefore.scrollTop;
    el.querySelector('.prog span').style.width = ((i + 1) / items.length * 100) + '%';
    const { set, q, n, id } = it;
    // 同じ資料の設問は連続する。絞り込み・復習では今回出題する最後の設問で判定する。
    const lastInSet = items[i + 1]?.set !== set;
    // 本番モードでは同じ音声の途中で解答しても、次の設問まで再生を続ける。
    if (!once || lastInSet) stopSpeech();
    const ok = k === q.answer;
    const answers = filled[set.id];
    answers[n] = q.choices[q.answer];
    results.push({ ...it, ok, duration, chosen: k, filled: answers });
    recordResult(dateStr(), kind, id, ok, review, genre?.(q, set));
    saveLastChoice(id, k);
    const showFull = lastInSet && Object.keys(answers).length === set.questions.length;
    const supplement = extra?.(q, set, n, showFull) ?? '';
    let explanation = '<p class="hint">解説はこの資料の最後にまとめて表示します。</p>';
    if (lastInSet) {
      const group = results.filter(item => item.set === set);
      for (const result of group) result.showFull = showFull;
      if (showFull) {
        const entries = set.questions.map((question, index) => ({
          question, index, item: group.find(result => result.n === index + 1),
        }));
        // Part 7 は誤答を先に表示し、本文の根拠へ戻れるようにする。
        if (kind === 'p7') {
          entries.sort((a, b) => Number(a.item ? a.item.ok : true) - Number(b.item ? b.item.ok : true));
        }
        explanation = entries.map(({ question, index, item }) => {
          const mark = item ? (item.ok ? '○' : '×') : '解答済み';
          const mine = item ? `自分の答え ${LETTERS[item.chosen]} → ` : '';
          const evidenceBtn = kind === 'p7'
            ? `<button type="button" class="btn sm evidence-btn" data-qidx="${index}">本文の根拠へ</button>` : '';
          return `<div class="set-explanation ${item && !item.ok ? 'is-wrong-item' : ''}">
            <div class="set-exp-head"><h3>設問 ${index + 1}　${mark}</h3><span class="set-exp-ans">${mine}正解 ${LETTERS[question.answer]}</span>${evidenceBtn}</div>
            <p>${esc(question.explanation_ja)}</p></div>`;
        }).join('');
      } else {
        explanation = partialNotice;
      }
    }
    el.querySelectorAll('.choice').forEach((b, idx) => {
      b.disabled = true;
      b.removeAttribute('aria-pressed');
      if (hidden) b.querySelector('.ctext').textContent = q.choices[idx];
      if (idx === q.answer) b.classList.add('is-correct');
      else if (idx === k) b.classList.add('is-wrong');
      else b.classList.add('is-dim');
      const badge = choiceBadgeHtml(idx, q.answer, k);
      if (badge) b.insertAdjacentHTML('beforeend', badge);
    });
    // 解答後は、文書の空所に正解を入れて見せる（音声ボタンの場合はそのまま）
    const stimBody = el.querySelector('.stimbody');
    stimBody.innerHTML = stimulus(set, { ...ctxOf(it, true), showFull });
    if (passageScroll > 0) stimBody.scrollTop = passageScroll;
    bind?.(el, set, lastInSet ? null : playback);
    el.querySelector('#qFb').innerHTML = `<div class="fb">
      <div class="verdict ${ok ? 'ok' : 'ng'}"><span class="mark">${ok ? '○' : '×'}</span>
        <div><b>${ok ? '正解' : '不正解'}</b><span>正解は ${LETTERS[q.answer]}. ${esc(q.choices[q.answer])}</span></div></div>
      <div class="expl">${explanation}${supplement}</div></div>`;
    el.querySelector('#qFb .expl').after(answerTime(duration));
    addQuestionFlag(el, id);
    questionTools(el, kind, id, q.question || set.passage);
    if (kind === 'p7') {
      el.querySelectorAll('.evidence-btn').forEach(btn => {
        const target = findEvidenceParagraph(el, set.questions[+btn.dataset.qidx]);
        if (!target) btn.textContent = '本文全体を見る';
        btn.onclick = () => {
          const stim = el.querySelector('.stim');
          if (stim) stim.open = true;
          el.querySelectorAll('.evidence-hit').forEach(node => node.classList.remove('evidence-hit'));
          if (target) {
            target.classList.add('evidence-hit');
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } else {
            stim?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        };
      });
    }
    const next = el.querySelector('#qNext');
    el.querySelector('#answerHint').hidden = true;
    next.hidden = false;
    next.textContent = i + 1 >= items.length ? '結果を見る' : '次へ';
    next.onclick = () => {
      const sb = el.querySelector('.stimbody');
      if (sb) passageScroll = sb.scrollTop;
      if (!once || lastInSet) stopSpeech();
      i++;
      show();
    };
    positionAnswer(el);
  }

  show();
}
