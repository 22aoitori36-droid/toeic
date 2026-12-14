import { load, save, getSettings, setSettings, logVocab, getKnownWords, setWordMark } from './storage.js';
import { rate, buildQueue, dateStr, requeueIndex, INTERVALS, addDays } from './srs.js';
import { speak, stopSpeech, speechSupported } from './speech.js';
import { streak } from './stats.js';
import { renderVocabList } from './vocablist.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const icon = path => `<svg class="word-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const check = icon('M5 12l4 4L19 6');
const chevron = icon('M9 5l7 7-7 7');

function wordRow(id, label, count, symbol) {
  return `<button class="word-row" id="${id}">${symbol}<b>${label}</b>
    <span>${count.toLocaleString('ja-JP')} 語</span>${chevron}</button>`;
}

function progressRing(completed, remaining) {
  const planned = completed + remaining;
  const fraction = planned ? completed / planned : 0;
  // 両端では破線を使わず、12時位置の描画誤差を避ける。
  const arc = fraction > 0 && fraction < 1
    ? `pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 * (1 - fraction)}" transform="rotate(-90 70 70)"`
    : '';
  return `<div class="daily-ring" role="img" aria-label="今日の単語 残り${remaining}語、完了${completed}語、予定${planned}語">
    <svg class="ring-track" viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="70" r="64"/>
      ${fraction > 0 ? `<circle class="ring-fill" cx="70" cy="70" r="64" ${arc}/>` : ''}
    </svg>
    ${remaining ? `<span>今日の残り</span><strong>${remaining}</strong><span>完了 ${completed} / ${planned}</span>`
      : planned ? `${check}<b>完了</b><span>今日 ${completed} 語達成</span>`
        : '<b>予定なし</b><span>今日の単語</span>'}
  </div>`;
}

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
    const today = dateStr();
    const limit = getSettings().newPerDay;
    const q = buildQueue(eligible, srs, limit, today);
    const dueCount = q.filter(w => srs[w.id]).length;
    const freshCount = q.length - dueCount;
    const mastered = words.filter(w => srs[w.id]?.box >= 4).length;
    const flags = load('flag', {});
    const flagged = words.filter(w => flags[w.id]).length;
    // 「覚えた」で次回復習日が今日から各箱の間隔だけ先に進む。再出題中の箱0は数えない。
    const dueDates = INTERVALS.map(days => addDays(today, days));
    const completed = words.filter(w => {
      const entry = srs[w.id];
      return entry?.box > 0 && entry.due === dueDates[entry.box];
    }).length;
    const days = streak(load('log', {}), today);
    el.innerHTML = `
      ${progressRing(completed, q.length)}
      <div class="daily-breakdown">復習 ${dueCount} 語　·　新規 ${freshCount} 語
        ${days ? `<span>連続 ${days} 日</span>` : ''}
      </div>
      ${q.length ? `<button class="btn primary daily-start" id="vStart">
        ${completed ? '今日の学習を続ける' : '今日の学習を始める'}${icon('M4 12h16m-7-7 7 7-7 7')}</button>` : ''}
      <div class="word-heading"><h2>単語帳</h2><span>定着 ${mastered} / ${words.length.toLocaleString('ja-JP')} 語</span></div>
      <div class="list-card">
        ${wordRow('vList', '単語一覧', words.length, icon('M4 5h16v14H4zM8 9h8M8 13h5'))}
        ${wordRow('vKnown', '覚えた', words.length - eligible.length, check)}
        ${wordRow('vChecked', 'チェック', flagged, icon('M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0'))}
      </div>
      <div class="daily-setting">
        <span>1日の新しい単語数</span>
        <div class="stepper">
          <button data-step="-1" aria-label="1日の新しい単語数を減らす" ${limit <= 5 ? 'disabled' : ''}>${icon('M5 12h14')}</button>
          <output aria-live="polite">${limit} 語</output>
          <button data-step="1" aria-label="1日の新しい単語数を増やす" ${limit >= 100 ? 'disabled' : ''}>${icon('M5 12h14M12 5v14')}</button>
        </div>
      </div>`;
    el.querySelectorAll('[data-step]').forEach(button => {
      button.onclick = () => {
        const step = Number(button.dataset.step);
        const next = step > 0 ? Math.floor(limit / 5) * 5 + 5 : Math.ceil(limit / 5) * 5 - 5;
        const newPerDay = Math.max(5, Math.min(100, next));
        setSettings({ newPerDay });
        if (getSettings().newPerDay !== newPerDay) {
          alert('新しい単語数を保存できませんでした。');
          return;
        }
        start();
        const target = el.querySelector(`[data-step="${step}"]:enabled`) ?? el.querySelector('[data-step]:enabled');
        target.focus({ preventScroll: true });
      };
    });
    el.querySelector('#vChecked').onclick = () => renderVocabList(el, words, srs, start, 'flag');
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
