import { choicesTr } from './trhtml.js';
import { esc, addSinglePractice } from './quiz.js';
import { speechSupported, bindPlayback, playRow, splitSentences, speak, scaledRate } from './speech.js';
import { load, getSettings } from './storage.js';
import { dateStr } from './srs.js';

const TALK_LABEL = '短い会話・アナウンス練習';
const TYPES = { '応答': 'response', [TALK_LABEL]: 'talk' };
const TYPE_NAME = { response: '応答問題', talk: TALK_LABEL };
const LETTERS = 'ABCD';

export const lsOptions = {
  kind: 'ls',
  hideChoices: q => q.readChoices,
  question: q => `<div class="qmeta"><span class="tag subj">${TYPE_NAME[q.type]}</span></div>
    ${playRow()}
    <p class="qtext">${esc(q.question)}</p>`,
  bind: (root, q, state, opts) => {
    const segments = () => {
      // 会話・アナウンスは文ごとに区切って、区間リピートで選べるようにする。
      const parts = q.type === 'talk' ? splitSentences(q.script) : [q.script];
      const list = parts.map((text, k) => ({
        text, gap: k === parts.length - 1 ? 500 : 250,
        label: q.type === 'talk' ? `${k + 1}文目` : '問いかけ',
      }));
      if (q.readChoices) q.choices.forEach((c, k) => list.push({ text: `${LETTERS[k]}. ${c}`, label: `(${LETTERS[k]})`, gap: 500 }));
      return list;
    };
    bindPlayback(root, segments, state, opts);
  },
  extra: q => {
    const lines = q.type === 'talk' ? splitSentences(q.script) : [q.script];
    const quick = speechSupported ? `<div class="script-actions">
      <button type="button" class="btn sm" data-p2play="prompt">▶ 問いだけ</button>
      ${q.readChoices ? '<button type="button" class="btn sm" data-p2play="answer">▶ 正解の応答だけ</button>' : ''}
      <button type="button" class="btn sm" data-p2toggle="en" aria-pressed="false">英文を隠す</button>
      ${q.script_ja ? '<button type="button" class="btn sm" data-p2toggle="ja" aria-pressed="false">和訳を隠す</button>' : ''}
    </div>` : '';
    const lineHtml = lines.map((line, idx) => speechSupported
      ? `<button type="button" class="script-line" data-line="${idx}" title="タップしてこの文を再生">${esc(line)}</button>`
      : `<p class="en">${esc(line)}</p>`).join('');
    return `<div class="point p2-script"><div class="pt">スクリプト${speechSupported ? '（文をタップして再生）' : ''}</div>${quick}<div class="script-en">${lineHtml}</div>${q.script_ja ? `<p class="tr script-ja">${esc(q.script_ja)}</p>` : ''}<span class="hint p2-audio-err" role="status"></span></div>${choicesTr(q, { question: q.type === 'talk' ? q.question_ja : '' })}`;
  },
  afterAnswer: (root, q) => {
    const box = root.querySelector('.p2-script');
    if (!box) return;
    const err = box.querySelector('.p2-audio-err');
    const lines = q.type === 'talk' ? splitSentences(q.script) : [q.script];
    async function say(text) {
      if (err) { err.textContent = ''; err.classList.remove('audio-error'); }
      const ok = await speak(text, { rate: scaledRate(getSettings().listeningSpeed) });
      if (!ok && err) {
        err.textContent = '音声を再生できませんでした。端末の音声設定を確認して再度お試しください。';
        err.classList.add('audio-error');
      }
    }
    box.querySelector('[data-p2play="prompt"]')?.addEventListener('click', () => say(q.script));
    box.querySelector('[data-p2play="answer"]')?.addEventListener('click', () => say(q.choices[q.answer]));
    box.querySelectorAll('.script-line').forEach(btn => {
      btn.onclick = () => say(lines[Number(btn.dataset.line)]);
    });
    box.querySelectorAll('[data-p2toggle]').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.p2toggle === 'en' ? box.querySelector('.script-en') : box.querySelector('.script-ja');
        if (!target) return;
        const hidden = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(hidden));
        target.classList.toggle('is-hidden-text', hidden);
        btn.textContent = btn.dataset.p2toggle === 'en'
          ? (hidden ? '英文を表示' : '英文を隠す')
          : (hidden ? '和訳を表示' : '和訳を隠す');
      };
    });
  },
  summaryText: q => q.script,
  summaryTag: q => TYPE_NAME[q.type],
};

export function renderListening(el, data) {
  const all = data.listening;
  let typeLabel = '応答';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) {
      el.innerHTML = `<div class="empty">問題データがありません。data/listening.json に追加してください。</div>`;
      return;
    }
    if (!speechSupported) {
      el.innerHTML = `<div class="empty">このブラウザは読み上げに対応していません。</div>`;
      return;
    }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.ls ?? [0, 0];
    const wrongCount = all.filter(q => wrong[q.id]).length;
    const pool = () => TYPES[typeLabel] ? all.filter(q => q.type === TYPES[typeLabel]) : all;
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${all.length}</div><div class="lbl">収録問題</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">このPartの今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">種類</h2>
      <div class="chips">${Object.entries(TYPES).map(([t, v]) => {
        const c = v ? all.filter(q => q.type === v).length : all.length;
        return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === typeLabel}">${esc(t)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      ${typeLabel === TALK_LABEL ? '<p class="hint">会話・説明文を聞き、1問ずつ答えます。</p>' : ''}
      <p class="hint" style="margin-top:12px">音声を聞いて答えます。画面に英文は出ません。</p>
      <button class="cta primary" id="lsStart"><b><span data-size></span>問を始める</b><span data-condition>${esc(typeLabel)}</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { typeLabel = c.dataset.t; home(); });
    addSinglePractice(el, pool(), lsOptions, home, all.length, () => { typeLabel = '応答'; home(); });
  }

  home();
}
