import { load, save, getSettings, logVocab, getKnownWords, setWordMark } from './storage.js';
import { rate, buildQueue, dateStr, requeueIndex } from './srs.js';
import { speak, stopSpeech, speechSupported } from './speech.js';
import { renderVocabList } from './vocablist.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderVocab(el, data) {
  const words = data.vocab;
  const srs = load('srs', {});
  let queue = [], done = 0, total = 0;

  function leave() { stopSpeech(); document.body.classList.remove('inquiz'); start(); }

  function start() {
    document.body.classList.remove('inquiz');
    if (!words.length) {
      el.innerHTML = `<div class="empty">単語データがありません。data/vocab.json に追加してください。</div>`;
      return;
    }
    const known = getKnownWords();
    const eligible = words.filter(w => !known[w.id]);
    const q = buildQueue(eligible, srs, getSettings().newPerDay);
    const dueCount = q.filter(w => srs[w.id]).length;
    const freshCount = q.length - dueCount;
    const mastered = words.filter(w => srs[w.id]?.box >= 4).length;
    el.innerHTML = `
      <div class="summary">
        <div class="stat"><div class="num">${dueCount}</div><div class="lbl">今日の復習</div></div>
        <div class="stat"><div class="num">${freshCount}</div><div class="lbl">新しい単語</div></div>
        <div class="stat"><div class="num">${mastered}<small> / ${words.length}</small></div><div class="lbl">定着</div></div>
      </div>
      ${q.length
        ? `<button class="cta primary" id="vStart"><b>今日の学習を始める</b><span>復習 ${dueCount} ＋ 新規 ${freshCount}</span><i>→</i></button>`
        : `<div class="empty" style="margin-top:12px">今日の分は完了です 🎉<br>明日また復習が出ます。</div>`}
      <button class="cta" id="vList"><b>単語一覧</b><span>全 ${words.length} 語を、意味と一緒に見る</span><i>→</i></button>
      <button class="cta" id="vKnown"><b>覚えた</b><span>${words.length - eligible.length} 語</span><i>→</i></button>`;
    el.querySelector('#vList').onclick = () => renderVocabList(el, words, srs, start);
    el.querySelector('#vKnown').onclick = () => renderVocabList(el, words, srs, start, 'known');
    el.querySelector('#vStart')?.addEventListener('click', () => { queue = q; done = 0; total = q.length; showCard(); });
  }

  function showCard() {
    if (!queue.length) return finish();
    const w = queue[0];
    document.body.classList.add('inquiz');
    window.scrollTo(0, 0);
    el.innerHTML = `
      <div class="qbar">
        <button class="iconbtn" id="vExit" aria-label="終了">✕</button>
        <div class="prog"><span style="width:${done / total * 100}%"></span></div>
        <span class="cnt">${done}/${total}</span>
      </div>
      <div class="qcard vcard">
        <div class="qmeta">${(w.tags ?? []).map(t => `<span class="tag subj">${esc(t)}</span>`).join('')}</div>
        <div class="vword">${esc(w.word)}</div>
        ${speechSupported ? '<button class="btn sm" id="vSpeak">🔊 発音</button>' : ''}
        <div class="vback" id="vBack" hidden>
          <p class="vmean"><span class="tag">${esc(w.pos)}</span>${esc(w.meaning)}</p>
          <p class="vex">${esc(w.example)}</p>
          <p class="hint">${esc(w.example_ja)}</p>
          ${speechSupported ? '<button class="btn sm" id="vSpeakEx">🔊 例文</button>' : ''}
          <button class="btn sm vflag" id="vFlag" aria-pressed="${!!load('flag', {})[w.id]}">⚑ わからない単語としてチェック</button>
        </div>
      </div>
      <div class="actionbar">
        <div class="in" id="vShowRow"><button class="btn primary wide" id="vShow">答えを見る</button></div>
        <div class="in two" id="vRate" hidden>
          <button class="btn r-unknown" data-r="unknown">わからない</button>
          <button class="btn r-know" data-r="know">覚えた</button>
        </div>
      </div>`;
    el.querySelector('#vExit').onclick = leave;
    el.querySelector('#vSpeak')?.addEventListener('click', () => speak(w.word));
    if (speechSupported && getSettings().autoSpeak) speak(w.word);
    el.querySelector('#vSpeakEx')?.addEventListener('click', () => speak(w.example));
    el.querySelector('#vFlag').onclick = e => {
      const marked = !load('flag', {})[w.id];
      if (setWordMark(w.id, 'flag', marked)) e.currentTarget.setAttribute('aria-pressed', String(marked));
      else alert('チェックを保存できませんでした。');
    };
    el.querySelector('#vShow').onclick = () => {
      el.querySelector('#vBack').hidden = false;
      el.querySelector('#vShowRow').hidden = true;
      el.querySelector('#vRate').hidden = false;
    };
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => answer(b.dataset.r));
  }

  function answer(r) {
    stopSpeech();
    const w = queue.shift();
    srs[w.id] = rate(srs[w.id], r);
    save('srs', srs);
    logVocab(dateStr());
    if (r === 'unknown') {
      // わからない単語は「チェック」の一覧に入れる（単語一覧の ⚑ チェック で見られる）
      if (!setWordMark(w.id, 'flag', true)) alert('チェックを保存できませんでした。');
      queue.splice(requeueIndex(queue.length), 0, w);
    }
    else done++;
    showCard();
  }

  function finish() {
    el.innerHTML = `
      <div class="score"><div class="big">${total}<small> 語</small></div><p class="hint">おつかれさま 🎉 今日の学習が終わりました</p></div>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="vDone">戻る</button></div></div>`;
    el.querySelector('#vDone').onclick = leave;
  }

  start();
}
