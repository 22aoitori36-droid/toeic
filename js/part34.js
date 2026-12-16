import { addSetPractice } from './setquiz.js';
import { esc } from './quiz.js';
import { speechSupported, bindPlayback, playRow, dialogueSegments } from './speech.js';
import { load } from './storage.js';
import { dateStr } from './srs.js';
import { choicesTr, lines } from './trhtml.js';

const WHO = { female: '女性', male: '男性' };

let audioMap = {};
let audioMapPromise = null;
function loadAudioMap() {
  if (!audioMapPromise) {
    audioMapPromise = fetch('data/part34-audio.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : {}))
      .then(m => { audioMap = m && typeof m === 'object' ? m : {}; return audioMap; })
      .catch(() => audioMap);
  }
  return audioMapPromise;
}
loadAudioMap();

function makeOptions(part) {
  const kind = `p${part}`;
  const noun = part === 3 ? '会話' : '説明文';
  return {
    kind,
    title: set => `${noun}：${set.topic ?? ''}`,
    stimulus: (set, { showFull }) => `${playRow()}
        ${showFull ? '' : '<p class="hint">スクリプトと全文訳は、この音声の全問に答えた後に表示されます。</p>'}`,
    bind: (root, set, state, opts) => {
      const segments = () => {
        const list = dialogueSegments(set.lines, set.speakers);
        const fixed = audioMap[set.id];
        if (Array.isArray(fixed?.files) && fixed.files.length === list.length) {
          list.forEach((seg, idx) => { seg.audio = { src: fixed.files[idx] }; });
        }
        return list;
      };
      bindPlayback(root, segments, state, opts);
    },
    question: (q, set) => `<div class="qmeta"><span class="tag subj">Part ${part}</span>
      ${set.topic ? `<span class="tag">${esc(set.topic)}</span>` : ''}${audioMap[set.id] ? '<span class="tag">固定音声</span>' : ''}</div><p class="qtext">${esc(q.question)}</p>`,
    extra: (q, set, n, showFull) => choicesTr(q, { question: q.question_ja }) + (!showFull ? '' : `<div class="point"><div class="pt">スクリプト</div>${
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
      const scoped = pool().reduce((s, x) => s + x.questions.length, 0);
      const filtered = scoped !== qTotal;
      el.innerHTML = `
        <div class="summary">
          <div class="stat"><div class="num">${filtered ? `${scoped}<small> / ${qTotal}</small>` : qTotal}</div><div class="lbl">${filtered ? `${esc(topic)}｜全体` : '収録設問'}</div></div>
          <div class="stat"><div class="num">${today[1]}</div><div class="lbl">このPartの今日の解答</div></div>
          <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
        </div>
        <h2 class="sec">場面</h2>
        <div class="chips">${topics.map(t => {
          const c = all.reduce((sum, s) => sum + (t === 'すべて' || s.topic === t ? s.questions.length : 0), 0);
          return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === topic}">${esc(t)}<span class="cn">${c}</span></button>`;
        }).join('')}</div>
        <p class="hint" style="margin-top:12px">${part === 3 ? '2人の会話を聞いて、設問に答えます。男女で声が変わります（端末の声の種類によって聞こえ方は変わります）。' : '1人の話（案内・留守番電話など）を聞いて、設問に答えます。'}</p>
        <button class="cta primary" id="startBtn"><b><span data-size></span>問を始める</b><span data-condition>${esc(topic)}</span><i>→</i></button>`;
      el.querySelectorAll('.chip').forEach(c => c.onclick = () => { topic = c.dataset.t; home(); });
      addSetPractice(el, pool(), opts, home, qTotal);
    }
    home();
  };
}

export const renderPart3 = makeRender(3, p3Options);
export const renderPart4 = makeRender(4, p4Options);
