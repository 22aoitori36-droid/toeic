import { load, save, getSettings, logVocab } from './storage.js';
import { rate, buildQueue, dateStr, requeueIndex } from './srs.js';
import { speak, speechSupported } from './speech.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderVocab(el, data) {
  const words = data.vocab;
  const srs = load('srs', {});
  let queue = [], done = 0, total = 0, revealed = false;

  function start() {
    const q = buildQueue(words, srs, getSettings().newPerDay);
    const dueCount = q.filter(w => srs[w.id]).length;
    if (!words.length) {
      el.innerHTML = `<div class="card"><p>単語データがありません。</p><p class="muted">data/vocab.json に追加してください。</p></div>`;
      return;
    }
    if (!q.length) {
      el.innerHTML = `<div class="card"><p>今日の分は完了です 🎉</p><p class="muted">全 ${words.length} 語。明日また復習が出ます。</p></div>`;
      return;
    }
    el.innerHTML = `<div class="card"><p>今日の学習</p>
      <p class="big">復習 ${dueCount} ＋ 新規 ${q.length - dueCount}</p>
      <button class="btn primary" id="vStart">始める</button></div>`;
    el.querySelector('#vStart').onclick = () => { queue = q; done = 0; total = q.length; showCard(); };
  }

  function showCard() {
    if (!queue.length) return finish();
    const w = queue[0];
    revealed = false;
    el.innerHTML = `<p class="muted center">${done} / ${total}</p>
      <div class="card center">
        <div class="word">${esc(w.word)}</div>
        ${speechSupported ? '<button class="btn" id="vSpeak">🔊 発音</button>' : ''}
        <div id="vBack" hidden>
          <p class="meaning"><span class="muted">${esc(w.pos)}</span> ${esc(w.meaning)}</p>
          <p class="example">${esc(w.example)}</p>
          <p class="muted">${esc(w.example_ja)}</p>
          ${speechSupported ? '<button class="btn" id="vSpeakEx">🔊 例文</button>' : ''}
        </div>
      </div>
      <button class="btn primary" id="vShow">答えを見る</button>
      <div class="rate-row" id="vRate" hidden>
        <button class="btn r-unknown" data-r="unknown">わからない</button>
        <button class="btn r-unsure" data-r="unsure">あやしい</button>
        <button class="btn r-know" data-r="know">覚えた</button>
      </div>`;
    el.querySelector('#vSpeak')?.addEventListener('click', () => speak(w.word));
    el.querySelector('#vSpeakEx')?.addEventListener('click', () => speak(w.example));
    el.querySelector('#vShow').onclick = () => {
      el.querySelector('#vBack').hidden = false;
      el.querySelector('#vRate').hidden = false;
      el.querySelector('#vShow').hidden = true;
    };
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => answer(b.dataset.r));
  }

  function answer(r) {
    const w = queue.shift();
    srs[w.id] = rate(srs[w.id], r);
    save('srs', srs);
    logVocab(dateStr());
    if (r === 'unknown') queue.splice(requeueIndex(queue.length), 0, w);
    else done++;
    showCard();
  }

  function finish() {
    el.innerHTML = `<div class="card center"><p class="big">おつかれさま 🎉</p>
      <p class="muted">${total} 語を学習しました。</p>
      <button class="btn primary" id="vBack2">戻る</button></div>`;
    el.querySelector('#vBack2').onclick = start;
  }

  start();
}
