import { runSetQuiz, addSetPractice } from './setquiz.js';
import { esc, shuffle } from './quiz.js';
import { speakDialogue, speechSupported } from './speech.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';
import { choicesTr, lines } from './trhtml.js';

const COUNT = 3; // 1回に出すセットの数
const WHO = { female: '女性', male: '男性' };

function makeOptions(part) {
  const kind = `p${part}`;
  const noun = part === 3 ? '会話' : '説明文';
  return {
    kind,
    title: set => `${noun}：${set.topic ?? ''}`,
    stimulus: () => `<div class="playrow">
        <button class="btn primary" id="lsPlay">▶ 再生</button>
        <button class="btn" id="lsSlow">🐢 遅め</button></div>
        <p class="hint">音声を聞いて、すべての設問に答えます。英文は最後の設問のあとに表示されます。</p>`,
    bind: (root, set) => {
      const play = rate => speakDialogue(set.lines, set.speakers, { rate });
      root.querySelector('#lsPlay').onclick = () => play();
      root.querySelector('#lsSlow').onclick = () => play(0.65);
    },
    question: (q, set) => `<div class="qmeta"><span class="tag subj">Part ${part}</span>
      ${set.topic ? `<span class="tag">${esc(set.topic)}</span>` : ''}</div><p class="qtext">${esc(q.question)}</p>`,
    // 設問・選択肢の訳は毎問、英文スクリプトと全文の訳は最後の設問のあと（途中で出すと、あとの設問の答えがわかるため）
    extra: (q, set, n, lastInSet) => choicesTr(q, { question: q.question_ja }) + (!lastInSet ? '' : `<div class="point"><div class="pt">スクリプト</div>${
      set.lines.map(l => `<p class="en" style="font-weight:400;margin:4px 0"><b>${esc(set.speakers[l.s]?.name ?? '')}</b>　${esc(l.text)}</p>`).join('')}${
      set.translation_ja ? `<div class="pt" style="margin-top:12px">全文の訳</div>${lines(set.translation_ja)}` : ''}</div>`),
    genre: () => `Part ${part}`,
    summaryText: (set, q) => q.question,
  };
}

export const p3Options = makeOptions(3);
export const p4Options = makeOptions(4);

function makeRender(part, opts) {
  const kind = `p${part}`;
  const noun = part === 3 ? '会話' : '説明文';
  return function (el, data) {
    const all = (data.part34 ?? []).filter(s => s.part === part);
    let topic = 'すべて';

    function home() {
      document.body.classList.remove('inquiz');
      if (!all.length) {
        el.innerHTML = `<div class="empty">問題データがありません。data/part34.json に追加してください。</div>`;
        return;
      }
      if (!speechSupported) {
        el.innerHTML = `<div class="empty">このブラウザは読み上げに対応していません。</div>`;
        return;
      }
      const wrong = load('wrong', {});
      const today = load('log', {})[dateStr()]?.[kind] ?? [0, 0];
      const qTotal = all.reduce((s, x) => s + x.questions.length, 0);
      const wrongCount = all.reduce((s, x) => s + x.questions.filter((_, k) => wrong[`${x.id}-${k + 1}`]).length, 0);
      const topics = ['すべて', ...new Set(all.map(s => s.topic).filter(Boolean))];
      const pool = () => topic === 'すべて' ? all : all.filter(s => s.topic === topic);
      const n = Math.min(COUNT, pool().length);
      el.innerHTML = `
        <div class="summary">
          <div class="stat"><div class="num">${qTotal}</div><div class="lbl">収録設問</div></div>
          <div class="stat"><div class="num">${today[1]}</div><div class="lbl">今日の解答</div></div>
          <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
        </div>
        <h2 class="sec">場面</h2>
        <div class="chips">${topics.map(t => {
          const c = t === 'すべて' ? all.length : all.filter(s => s.topic === t).length;
          return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === topic}">${esc(t)}<span class="cn">${c}</span></button>`;
        }).join('')}</div>
        <p class="hint" style="margin-top:12px">${part === 3 ? '2人の会話を聞いて、設問に答えます。男女で声が変わります（端末の声の種類によって聞こえ方は変わります）。' : '1人の話（案内・留守番電話など）を聞いて、設問に答えます。'}</p>
        <button class="cta primary" id="startBtn"><b>始める</b><span>${esc(topic)} から ${n} ${noun}</span><i>→</i></button>`;
      el.querySelectorAll('.chip').forEach(c => c.onclick = () => { topic = c.dataset.t; home(); });
      addSetPractice(el, pool(), COUNT, opts, home);
      el.querySelector('#startBtn').onclick = () => runSetQuiz(el, {
        sets: shuffle(pool()).slice(0, COUNT),
        ...opts,
        onExit: home,
      });
    }
    home();
  };
}

export const renderPart3 = makeRender(3, p3Options);
export const renderPart4 = makeRender(4, p4Options);
