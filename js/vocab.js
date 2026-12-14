import { load, save, getSettings, setSettings, logVocab, getKnownWords, setWordMark } from './storage.js';
import { rate, buildQueue, dateStr, requeueIndex, INTERVALS, addDays } from './srs.js';
import { speak, stopSpeech, speechSupported } from './speech.js';
import { streak } from './stats.js';
import { renderVocabList, rangeOptions, inRange, priorityLabel, priorityOptions } from './vocablist.js';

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
    const knownCount = words.filter(w => known[w.id]).length;
    const today = dateStr();
    const { newPerDay, vocabStart, vocabPriority } = getSettings();
    const limit = Number.isInteger(newPerDay) && newPerDay >= 1 && newPerDay <= 100 ? newPerDay : 10;
    const range = Number.isInteger(vocabStart) && words[vocabStart] && vocabStart % 1000 === 0 ? vocabStart : -1;
    // 範囲指定は新規のみ。復習と当日の新規上限は単語帳全体で共有する。
    const priority = [1, 2, 3].includes(vocabPriority) ? vocabPriority : 0;
    const candidates = words.filter((w, i) => !known[w.id] &&
      (srs[w.id] || (inRange(i, range) && (!priority || (w.priority ?? 2) === priority))));
    const q = buildQueue(candidates, srs, limit, today);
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
        ${wordRow('vKnown', '覚えた', knownCount, check)}
        ${wordRow('vChecked', 'チェック', flagged, icon('M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0'))}
      </div>
      <label class="word-range">新しい単語の範囲<select id="vRange">${rangeOptions(words.length, range)}</select></label>
      <label class="word-range">新しい単語の優先度<select id="vPriority">${priorityOptions(priority)}</select></label>
      <p class="hint">熟語・フレーズを含みます。優先度は仕事や出張での使いやすさを基にした学習の目安です。公式の出題頻度ではありません。</p>
      <p class="hint">復習は全範囲・全優先度から出題します。新規の上限は共通です。</p>
      ${!freshCount && !candidates.some(w => !srs[w.id]) ? '<p class="hint">この条件の新しい単語はありません。範囲や優先度を変えてみましょう。</p>' : ''}
      <form class="daily-setting">
        <label for="vLimit">1日の新しい単語数</label>
        <div class="stepper">
          <button type="button" data-step="-1" aria-label="1日の新しい単語数を減らす">${icon('M5 12h14')}</button>
          <input id="vLimit" type="number" inputmode="numeric" min="1" max="100" required value="${limit}" aria-describedby="limitHint">
          <button type="button" data-step="1" aria-label="1日の新しい単語数を増やす">${icon('M5 12h14M12 5v14')}</button>
        </div>
        <span class="hint" id="limitHint">1〜100語で直接入力できます。</span>
        <button class="btn sm" type="submit" hidden>決定</button>
      </form>`;
    const input = el.querySelector('#vLimit');
    const form = input.form;
    const saveButton = form.querySelector('[type="submit"]');
    function syncInput() {
      const valid = input.validity.valid;
      saveButton.hidden = valid && input.valueAsNumber === limit;
      form.querySelector('[data-step="-1"]').disabled = !valid || input.valueAsNumber <= 1;
      form.querySelector('[data-step="1"]').disabled = !valid || input.valueAsNumber >= 100;
    }
    input.oninput = syncInput;
    input.onclick = () => input.select();
    syncInput();
    function apply(key, value, focus) {
      setSettings({ [key]: value });
      if (getSettings()[key] !== value) {
        alert('設定を保存できませんでした。');
        return;
      }
      start();
      if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
    }
    form.onsubmit = event => {
      event.preventDefault();
      apply('newPerDay', input.valueAsNumber);
    };
    el.querySelector('#vPriority').onchange = event => apply('vocabPriority', Number(event.target.value), '#vPriority');
    el.querySelector('#vRange').onchange = event => apply('vocabStart', Number(event.target.value), '#vRange');
    form.querySelectorAll('[data-step]').forEach(button => {
      button.onclick = () => {
        const step = Number(button.dataset.step);
        const value = input.valueAsNumber;
        const next = step > 0 ? Math.floor(value / 5) * 5 + 5 : Math.ceil(value / 5) * 5 - 5;
        apply('newPerDay', Math.max(1, Math.min(100, next)), `[data-step="${step}"]:enabled`);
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
        <div class="qmeta"><span class="tag">${priorityLabel(w)}</span>${(w.tags ?? []).map(t => `<span class="tag subj">${esc(t)}</span>`).join('')}</div>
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
