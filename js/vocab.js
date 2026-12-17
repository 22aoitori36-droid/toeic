import { load, applyCard, getSettings, setSettings, getKnownWords, setWordMark } from './storage.js';
import { rate, buildQueue, dateStr, requeueIndex, INTERVALS, addDays } from './srs.js';
import { speak, stopSpeech, speechSupported, playSegments, unlockAudio } from './speech.js';
import { streak } from './stats.js';
import { renderHomePlan } from './plan.js';
import { renderVocabList, rangeOptions, inRange, priorityLabel, rangeLabel, BLOCK, priorityOptions } from './vocablist.js';
import { renderVocabListen } from './vocabaudio.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let vocabAudio = {};
fetch('data/vocab-audio.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : {}))
  .then(m => { if (m && typeof m === 'object') vocabAudio = m; })
  .catch(() => {});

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
  let previous;
  let queue = [], done = 0, total = 0, requeued = 0;

  function leave() { stopSpeech(); document.body.classList.remove('inquiz'); start(); }

  function start(expanded = false) {
    previous = null;
    const srs = load('srs', {});
    document.body.classList.remove('inquiz');
    if (!words.length) {
      el.innerHTML = `<div class="empty">単語データがありません。data/vocab.json に追加してください。</div>`;
      return;
    }
    const known = getKnownWords();
    const knownCount = words.filter(w => known[w.id]).length;
    const today = dateStr();
    const { newPerDay, vocabStart, vocabPriority } = getSettings();
    let limit = Number.isInteger(newPerDay) && newPerDay >= 1 && newPerDay <= 100 ? newPerDay : 10;
    const range = Number.isInteger(vocabStart) && words[vocabStart] && vocabStart % BLOCK === 0 ? vocabStart : -1;
    // 範囲指定は新規のみ。復習と当日の新規上限は単語帳全体で共有する。
    const priority = [1, 2, 3].includes(vocabPriority) ? vocabPriority : 0;
    const selected = words.filter((w, i) => inRange(i, range) && (!priority || (w.priority ?? 2) === priority));
    const fresh = selected.filter(w => !known[w.id] && !srs[w.id]);
    const candidates = [...words.filter(w => !known[w.id] && srs[w.id]), ...fresh];
    let q;
    const mastered = words.filter(w => srs[w.id]?.box >= 4).length;
    const flags = load('flag', {});
    const flagged = words.filter(w => flags[w.id]).length;
    // 「わかった」で次回復習日が今日から各箱の間隔だけ先に進む。再出題中の箱0は数えない。
    const dueDates = INTERVALS.map(days => addDays(today, days));
    const completed = words.filter(w => {
      const entry = srs[w.id];
      return entry?.box > 0 && entry.due === dueDates[entry.box];
    }).length;
    const days = streak(load('log', {}), today);
    el.innerHTML = `
      <section aria-label="今日の学習"><h2 class="sec">今日の学習</h2>
      <div id="vPlan" aria-live="polite"></div>
      <button class="btn primary daily-start" id="vStart">
        ${completed ? '今日の学習を続ける' : '今日の学習を始める'}${icon('M4 12h16m-7-7 7 7-7 7')}</button>
      </section>
      <div id="examPlan"></div>
      <div class="word-heading"><h2>単語帳</h2><span>定着 ${mastered.toLocaleString('ja-JP')} / ${words.length.toLocaleString('ja-JP')} 語</span></div>
      <p class="hint">復習を重ねると自動で「定着」になります。自分で出題から外した単語は、一覧から戻せます。</p>
      <div class="list-card">
        ${wordRow('vList', '単語一覧', selected.length, icon('M4 5h16v14H4zM8 9h8M8 13h5'))}
        ${wordRow('vKnown', '出題から外した単語', knownCount, check)}
        ${wordRow('vChecked', 'チェック', flagged, icon('M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0'))}
        ${speechSupported ? `<button class="word-row" id="vListenSeq">${icon('M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z')}<b>順番に聞き流す</b><span>英語 → 日本語</span>${chevron}</button>
        <button class="word-row" id="vListenRandom">${icon('M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5')}<b>ランダムに聞き流す</b><span>英語 → 日本語</span>${chevron}</button>` : ''}
      </div>
      <details class="study-settings list-card" ${expanded ? 'open' : ''}>
        <summary><b class="closed-label">学習設定</b><b class="open-label">学習設定を閉じる</b> <span>${rangeLabel(words.length, range)} · ${priority ? priorityLabel({ priority }) : '全優先度'}</span></summary>
        <label class="word-range">新しい単語の範囲<select id="vRange">${rangeOptions(words, range, srs, known, priority)}</select></label>
        <label class="word-range">優先度<select id="vPriority">${priorityOptions(priority)}</select></label>
        <p class="hint">優先度は仕事や出張で使う場面を想定した目安です。復習は全範囲から出題し、1日の新しい単語数の上限は共通です。</p>
        <div class="daily-setting">
          <label for="vLimit">1日の新しい単語数</label>
          <div class="stepper">
            <button type="button" data-step="-1" aria-label="1日の新しい単語数を減らす">${icon('M5 12h14')}</button>
            <input id="vLimit" type="number" inputmode="numeric" min="1" max="100" required value="${limit}" aria-describedby="limitHint">
            <button type="button" data-step="1" aria-label="1日の新しい単語数を増やす">${icon('M5 12h14M12 5v14')}</button>
          </div>
        </div>
        <p class="hint" id="limitHint" role="status"></p>
      </details>`;

    const input = el.querySelector('#vLimit');
    const hint = el.querySelector('#limitHint');
    const launch = el.querySelector('#vStart');
    const buttons = el.querySelectorAll('[data-step]');
    function refreshPlan() {
      q = buildQueue(candidates, srs, limit, today);
      const due = q.filter(w => srs[w.id]).length;
      const remaining = q.length - due;
      const reason = !fresh.length ? 'この条件の未学習の単語はありません。学習設定を変更できます。'
        : '今日の新しい単語は上限に達しました。';
      el.querySelector('#vPlan').innerHTML = `
        ${progressRing(completed, q.length)}
        <div class="daily-breakdown">復習 ${due} 語　·　今日の新しい単語 ${remaining} 語${days ? `　·　<span>連続 ${days} 日</span>` : ''}
        </div>
        ${remaining ? '' : `<p class="hint">${reason}</p>`}`;
      launch.hidden = !q.length;
    }
    function syncButtons() {
      const value = input.validity.valid ? input.valueAsNumber : limit;
      buttons.forEach(b => { b.disabled = Number(b.dataset.step) > 0 ? value >= 100 : value <= 1; });
    }
    function saveSetting(key, value) {
      setSettings({ [key]: value });
      if (getSettings()[key] === value) return true;
      alert('設定を保存できませんでした。');
      return false;
    }
    function applyLimit(value) {
      if (value !== limit && saveSetting('newPerDay', value)) {
        limit = value;
        refreshPlan();
      }
      input.value = limit;
      syncButtons();
    }
    input.oninput = () => {
      hint.textContent = input.validity.valid ? '' : '1〜100の整数を入力してください。';
      syncButtons();
    };
    // 入力確定時もボタンを作り直さず、続くタップを受け取る。
    input.onblur = input.onchange = () => {
      if (!input.validity.valid) hint.textContent = `1〜100の整数で指定してください。${limit}語に戻しました。`;
      applyLimit(input.validity.valid ? input.valueAsNumber : limit);
    };
    input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
    buttons.forEach(button => {
      button.onclick = () => {
        hint.textContent = '';
        const value = input.validity.valid ? input.valueAsNumber : limit;
        const next = value + Number(button.dataset.step) * 5;
        applyLimit(Math.max(1, Math.min(100, next)));
      };
    });
    syncButtons();
    refreshPlan();
    renderHomePlan(el.querySelector('#examPlan'), () => start(expanded));
    for (const [id, key] of [['vPriority', 'vocabPriority'], ['vRange', 'vocabStart']]) {
      el.querySelector('#' + id).onchange = event => {
        saveSetting(key, Number(event.target.value));
        start(true);
        el.querySelector('#' + id).focus({ preventScroll: true });
      };
    }
    el.querySelector('#vChecked').onclick = () => renderVocabList(el, words, srs, start, 'flag');
    el.querySelector('#vList').onclick = () => renderVocabList(el, words, srs, start, 'all', range, priority);
    el.querySelector('#vKnown').onclick = () => renderVocabList(el, words, srs, start, 'known');
    el.querySelector('#vListenSeq')?.addEventListener('click', () => {
      const open = !!el.querySelector('.study-settings')?.open;
      renderVocabListen(el, words, () => start(open), 'seq');
    });
    el.querySelector('#vListenRandom')?.addEventListener('click', () => {
      const open = !!el.querySelector('.study-settings')?.open;
      renderVocabListen(el, words, () => start(open), 'shuffle');
    });
    launch.addEventListener('click', () => { queue = q; done = 0; total = q.length; requeued = 0; showCard(); });
  }

  function showCard() {
    if (!queue.length) return finish();
    const w = queue[0];
    const srsEntry = load('srs', {})[w.id];
    const knowDays = INTERVALS[rate(srsEntry, 'know', dateStr()).box];
    document.body.classList.add('inquiz');
    window.scrollTo(0, 0);
    el.innerHTML = `
      <div class="qbar">
        <button class="btn sm exit-button" id="vExit">終了</button>
        <span class="cnt">完了 ${done}/${total}${requeued ? `（再練習 ${requeued}語）` : ''}</span>
        ${undoButton()}
        <div class="prog"><span style="width:${done / total * 100}%"></span></div>
      </div>
      <div class="qcard vcard is-front" id="vCard">
        <div class="qmeta"><span class="tag">${priorityLabel(w)}</span>${(w.tags ?? []).map(t => `<span class="tag subj">${esc(t)}</span>`).join('')}</div>
        <div class="vword">${esc(w.word)}</div>
        ${speechSupported ? '<button class="btn sm" id="vSpeak" type="button">▶ 発音</button>' : ''}
        <p class="hint vflip-hint" id="vFlipHint">カードをタップして答えを見る</p>
        <div class="vback" id="vBack" hidden>
          <p class="vmean"><span class="tag">${esc(w.pos)}</span>${esc(w.meaning)}</p>
          <p class="vex">${esc(w.example)}</p>
          <p class="vex-ja">${esc(w.example_ja)}</p>
          ${speechSupported ? '<button class="btn sm" id="vSpeakEx" type="button">▶ 例文</button>' : ''}
          <button class="btn sm vflag" id="vFlag" type="button" aria-pressed="${!!load('flag', {})[w.id]}">⚑ 後で見返す</button>
          <button class="btn sm" id="vExclude" type="button">今後の出題から外す</button>
          <p class="hint">あやしい＝1日後に再確認／わかった＝復習間隔を延長（4回連続で「定着」）</p>
        </div>
        <p class="hint play-status" id="vAudioStatus" role="status"></p>
      </div>
      <div class="actionbar">
        <div class="in" id="vShowRow"><button class="btn primary wide" id="vShow">答えを見る</button></div>
        <div class="in three" id="vRate" hidden>
          <button class="btn r-unknown" data-r="unknown"><span>もう一度練習</span><small>この後すぐ</small></button>
          <button class="btn r-unsure" data-r="unsure"><span>あやしい</span><small>1日後</small></button>
          <button class="btn r-know" data-r="know"><span>わかった</span><small>${knowDays}日後</small></button>
        </div>
      </div>`;
    el.querySelector('#vExit').onclick = leave;
    el.querySelector('#vExclude').onclick = () => answer('exclude');
    el.querySelector('#vUndo').onclick = undo;
    const audioStatus = el.querySelector('#vAudioStatus');
    let audioGen = 0;
    async function playVocab(text, btn, baseLabel, audioSrc = null) {
      const gen = ++audioGen;
      if (audioStatus) { audioStatus.textContent = ''; audioStatus.classList.remove('audio-error'); }
      let ok;
      if (audioSrc) {
        unlockAudio();
        ok = await playSegments([{ text, audio: { src: audioSrc }, gap: 0 }]);
      } else {
        ok = await speak(text);
      }
      if (gen !== audioGen || !el.isConnected) return;
      if (ok === false) {
        if (audioStatus) {
          audioStatus.textContent = '音声を再生できませんでした。端末の音声設定を確認して再試行してください。';
          audioStatus.classList.add('audio-error');
        }
        if (btn) btn.textContent = `再試行（${baseLabel}）`;
      } else if (btn) {
        btn.textContent = `▶ ${baseLabel}`;
      }
    }
    const speakBtn = el.querySelector('#vSpeak');
    const speakExBtn = el.querySelector('#vSpeakEx');
    const wordAudio = vocabAudio[w.id]?.en ?? null;
    speakBtn?.addEventListener('click', () => playVocab(w.word, speakBtn, '発音', wordAudio));
    if (speechSupported && getSettings().autoSpeak) {
      if (wordAudio) playSegments([{ text: w.word, audio: { src: wordAudio }, gap: 0 }]);
      else speak(w.word);
    }
    speakExBtn?.addEventListener('click', () => playVocab(w.example, speakExBtn, '例文'));
    el.querySelector('#vFlag').onclick = e => {
      const marked = !load('flag', {})[w.id];
      if (setWordMark(w.id, 'flag', marked)) e.currentTarget.setAttribute('aria-pressed', String(marked));
      else alert('チェックを保存できませんでした。');
    };
    const reveal = () => {
      const back = el.querySelector('#vBack');
      if (!back.hidden) return;
      back.hidden = false;
      el.querySelector('#vCard').classList.remove('is-front');
      el.querySelector('#vFlipHint').hidden = true;
      el.querySelector('#vShowRow').hidden = true;
      el.querySelector('#vRate').hidden = false;
    };
    el.querySelector('#vShow').onclick = reveal;
    el.querySelector('#vCard').onclick = e => {
      if (e.target.closest('button, a')) return;
      reveal();
    };
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => answer(b.dataset.r));
  }

  function undoButton() {
    return `<button class="btn sm" id="vUndo" ${previous ? '' : 'disabled'}>1つ戻す</button>`;
  }

  function undo() {
    if (!previous) return;
    if (!previous.revert()) {
      alert('記録が変更されたか、保存できないため、元に戻せません。');
      return;
    }
    stopSpeech();
    queue = previous.queue;
    done = previous.done;
    requeued = previous.requeued;
    previous = null;
    showCard();
  }

  function answer(r) {
    stopSpeech();
    const w = queue[0];
    const date = dateStr();
    const next = r === 'exclude' ? null : rate(load('srs', {})[w.id], r, date);
    const revert = applyCard(w.id, date, r, next);
    if (!revert) return alert('保存できませんでした。もう一度お試しください。');
    previous = { queue: queue.slice(), done, requeued, revert };
    queue.shift();
    if (r === 'unknown') {
      queue.splice(requeueIndex(queue.length), 0, w);
      requeued++;
    } else done++;
    showCard();
  }

  function finish() {
    const days = streak(load('log', {}), dateStr());
    el.innerHTML = `
      ${undoButton()}
      <div class="done-panel" role="status" aria-label="今日の分終わり！ ${total}語完了${days ? `、連続${days}日` : ''}">
        <div class="done-ring" aria-hidden="true">
          <svg viewBox="0 0 120 120">
            <circle class="done-ring-circle" cx="60" cy="60" r="52"/>
            <path class="done-ring-check" d="M38 62l15 15 30-32"/>
          </svg>
        </div>
        <h2 class="done-title">今日の分終わり！</h2>
        ${days ? `<div class="streak-stamp">連続 ${days} 日</div>` : ''}
      </div>
      <div class="actionbar"><div class="in"><button class="btn primary wide" id="vDone">戻る</button></div></div>`;
    el.querySelector('#vUndo').onclick = undo;
    el.querySelector('#vDone').onclick = leave;
  }

  if (el.dataset.resumeList) {
    const args = JSON.parse(el.dataset.resumeList);
    delete el.dataset.resumeList;
    renderVocabList(el, words, load('srs', {}), start, ...args);
  } else start();
}
