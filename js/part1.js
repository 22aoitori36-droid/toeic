import { esc, addSinglePractice } from './quiz.js';
import { speechSupported, bindPlayback, playRow, sequenceSegments } from './speech.js';
import { load } from './storage.js';
import { choicesTr } from './trhtml.js';
import { dateStr } from './srs.js';

const KINDS = { すべて: null, 人物: 'people', '物・場所': 'scene' };
const KIND_NAME = { people: '人物', scene: '物・場所' };
const LETTERS = 'ABCD';

let audioMap = {};
let audioMapPromise = null;
function loadAudioMap() {
  if (!audioMapPromise) {
    audioMapPromise = fetch('data/part1-audio.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : {}))
      .then(m => { audioMap = m && typeof m === 'object' ? m : {}; return audioMap; })
      .catch(() => audioMap);
  }
  return audioMapPromise;
}
loadAudioMap();

// 写真の出典表示（CC BY / CC BY-SA は表示が条件）
function creditHtml(c) {
  if (!c) return '';
  const who = c.artist ? `${esc(c.artist)} / ` : '';
  return `<p class="credit">写真: ${who}${esc(c.license)}${c.license?.startsWith('CC BY-SA ') ? '（縮小して表示しています）' : ''}${c.url ? ` ・ <a href="${esc(c.url)}" target="_blank" rel="noopener">出典</a>` : ''}</p>`;
}

export const p1Options = {
  kind: 'p1',
  hideChoices: () => true,
  question: q => `<div class="qmeta"><span class="tag subj">写真描写</span><span class="tag">${KIND_NAME[q.kind] ?? ''}</span>${audioMap[q.id] ? '<span class="tag">固定音声</span>' : ''}</div>
    <figure class="photo"><button type="button" class="photo-zoom" aria-label="写真を拡大表示"><img src="${esc(q.image)}" alt="" decoding="async"><span class="photo-hint">タップで拡大</span></button></figure>
    ${playRow()}
    <p class="qtext">写真を見て、最も適切な文を選びましょう。</p>`,
  bind: (root, q, state, opts) => {
    const segments = () => {
      const list = sequenceSegments(q.choices.map((c, k) => `${LETTERS[k]}. ${c}`), [...LETTERS].map(l => `(${l})`));
      const fixed = audioMap[q.id];
      if (Array.isArray(fixed?.files) && fixed.files.length === list.length) {
        list.forEach((seg, idx) => { seg.audio = { src: fixed.files[idx] }; });
      }
      return list;
    };
    bindPlayback(root, segments, state, opts);
    const zoom = root.querySelector('.photo-zoom');
    if (zoom && !zoom.dataset.bound) {
      zoom.dataset.bound = '1';
      zoom.onclick = () => {
        const dialog = document.createElement('dialog');
        dialog.className = 'photo-dialog';
        dialog.setAttribute('aria-label', '拡大写真');
        dialog.innerHTML = `<img src="${esc(q.image)}" alt=""><form method="dialog"><button class="btn primary wide" autofocus>閉じる</button></form>`;
        root.append(dialog);
        dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
        dialog.onclose = () => dialog.remove();
        dialog.showModal();
      };
    }
  },
  extra: q => {
    const words = (q.words ?? []).map(w => `<li><b>${esc(w.en)}</b> ${esc(w.ja)}</li>`).join('');
    return `${choicesTr(q)}${words ? `<div class="point"><div class="pt">語彙</div><ul class="vlist">${words}</ul></div>` : ''}${creditHtml(q.credit)}`;
  },
  genre: 'Part 1',
  summaryText: q => q.choices[q.answer],
  summaryTag: q => KIND_NAME[q.kind] ?? '',
};
// runQuiz は項目ごとの genre を q.genre から読む
const withGenre = list => list.map(q => ({ ...q, genre: 'Part 1' }));

export function renderPart1(el, data) {
  const all = withGenre(data.part1 ?? []);
  let kindLabel = 'すべて';

  function home() {
    document.body.classList.remove('inquiz');
    if (!all.length) { el.innerHTML = `<div class="empty">Part 1 の問題データがありません。</div>`; return; }
    if (!speechSupported) { el.innerHTML = `<div class="empty">このブラウザは読み上げに対応していません。</div>`; return; }
    const wrong = load('wrong', {});
    const today = load('log', {})[dateStr()]?.p1 ?? [0, 0];
    const wrongCount = all.filter(q => wrong[q.id]).length;
    const pool = () => KINDS[kindLabel] ? all.filter(q => q.kind === KINDS[kindLabel]) : all;
    const scoped = pool().length;
    const filtered = scoped !== all.length;
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${filtered ? `${scoped}<small> / ${all.length}</small>` : all.length}</div><div class="lbl">${filtered ? `${esc(kindLabel)}｜全体` : '収録問題'}</div></div>
        <div class="stat"><div class="num">${today[1]}</div><div class="lbl">このPartの今日の解答</div></div>
        <div class="stat"><div class="num">${wrongCount}</div><div class="lbl">復習待ち</div></div>
      </div>
      <h2 class="sec">写真の種類</h2>
      <div class="chips">${Object.entries(KINDS).map(([t, v]) => {
        const c = v ? all.filter(q => q.kind === v).length : all.length;
        return `<button class="chip" data-t="${esc(t)}" aria-pressed="${t === kindLabel}">${esc(t)}<span class="cn">${c}</span></button>`;
      }).join('')}</div>
      <p class="hint" style="margin-top:12px">写真を見て、読み上げられる4つの文から正しいものを選びます。文は解答後に表示されます。</p>
      <button class="cta primary" id="p1Start"><b><span data-size></span>問を始める</b><span data-condition>${esc(kindLabel)}</span><i>→</i></button>`;
    el.querySelectorAll('.chip').forEach(c => c.onclick = () => { kindLabel = c.dataset.t; home(); });
    addSinglePractice(el, pool(), p1Options, home, all.length);
  }
  home();
}
