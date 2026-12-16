// 単語の聞き流し：「英語 → 間 → 日本語」を読み上げで続けて再生する。
// 学習記録（間隔反復・日別ログ）には書き込まない。設定だけを toeic.settings に保存する。
import { load, getKnownWords, getSettings, setSettings } from './storage.js';
import { playSegments, stopSpeech, speechSupported, scaledRate, normalizeSpeed, speedControl, bindSpeedControl, japaneseVoices, speak, unlockAudio } from './speech.js';
import { BLOCK, rangeLabel, priorityOptions, priorityLabel } from './vocablist.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const TARGETS = [
  ['all', 'すべて'], ['flag', 'チェック'], ['learning', '学習中'], ['done', '定着'], ['new', '未学習'], ['known', '出題から外した単語'],
];
const GAPS = [1, 2, 3];
const DEFAULTS = { target: 'all', priority: 0, range: -1, order: 'seq', gap: 2, speed: 1, example: false };

function readPrefs(words) {
  const saved = getSettings().vocabListen;
  const p = { ...DEFAULTS, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
  if (!TARGETS.some(([k]) => k === p.target)) p.target = DEFAULTS.target;
  if (![0, 1, 2, 3].includes(p.priority)) p.priority = 0;
  if (!(Number.isInteger(p.range) && (p.range === -1 || (p.range >= 0 && p.range < words.length && p.range % BLOCK === 0)))) p.range = -1;
  if (!['seq', 'shuffle'].includes(p.order)) p.order = 'seq';
  if (!GAPS.includes(p.gap)) p.gap = DEFAULTS.gap;
  p.speed = normalizeSpeed(p.speed);
  p.example = p.example === true;
  return p;
}

function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 日本語の読み上げ用に、記号や補足の括弧を整える。
const forJapanese = text => String(text ?? '').replace(/[〜~]/g, '').replace(/[／/;；]/g, '、');

let vocabAudio = {};
let vocabAudioPromise = null;
function loadVocabAudio() {
  if (!vocabAudioPromise) {
    vocabAudioPromise = fetch('data/vocab-audio.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : {}))
      .then(m => { vocabAudio = m && typeof m === 'object' ? m : {}; return vocabAudio; })
      .catch(() => vocabAudio);
  }
  return vocabAudioPromise;
}
loadVocabAudio();

export function renderVocabListen(el, words, onBack) {
  let prefs = readPrefs(words);
  let list = [];
  let index = 0;
  let playing = false;
  let session = 0;
  let wakeLock = null;
  let voiceEvents = null;

  function pick() {
    const srs = load('srs', {});
    const flags = load('flag', {});
    const known = getKnownWords();
    const level = id => (!srs[id] ? 'new' : srs[id].box >= 4 ? 'done' : 'learning');
    const selected = words.filter((w, i) =>
      (prefs.range === -1 || (i >= prefs.range && i < prefs.range + BLOCK)) &&
      (!prefs.priority || (w.priority ?? 2) === prefs.priority) &&
      (prefs.target === 'all' ? true
        : prefs.target === 'flag' ? flags[w.id]
          : prefs.target === 'known' ? known[w.id]
            : level(w.id) === prefs.target));
    return prefs.order === 'shuffle' ? shuffled(selected) : selected;
  }

  function savePrefs(patch) {
    prefs = { ...prefs, ...patch };
    setSettings({ vocabListen: prefs });
  }

  const rangeOpts = () => {
    let html = `<option value="-1" ${prefs.range === -1 ? 'selected' : ''}>すべて</option>`;
    for (let i = 0; i < words.length; i += BLOCK) {
      html += `<option value="${i}" ${prefs.range === i ? 'selected' : ''}>${rangeLabel(words.length, i)}</option>`;
    }
    return html;
  };

  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener?.('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        const lock = wakeLock;
        wakeLock = null;
        await lock.release();
      }
    } catch { wakeLock = null; }
  }

  function render() {
    document.body.classList.add('inquiz');
    window.scrollTo(0, 0);
    el.innerHTML = `
      <div class="qbar">
        <button class="btn sm exit-button" id="laExit">終了</button>
        <span class="cnt" id="laCount"></span>
        <span></span>
        <div class="prog"><span id="laProg" style="width:0%"></span></div>
      </div>
      <div class="qcard vcard listen-card" aria-live="off">
        <div class="qmeta" id="laMeta"></div>
        <div class="vword" id="laWord"></div>
        <p class="vmean" id="laMean"></p>
        <p class="vex" id="laEx" hidden></p>
        <p class="hint listen-now" id="laNow" role="status"></p>
      </div>
      <div class="listen-controls">
        <button class="btn" id="laPrev" aria-label="前の単語">⏮ 前へ</button>
        <button class="btn primary" id="laPlay">▶ 再生</button>
        <button class="btn" id="laNext" aria-label="次の単語">次へ ⏭</button>
      </div>
      ${speedControl(prefs.speed)}
      <details class="study-settings list-card listen-settings">
        <summary>聞き流しの設定 <span id="laSummary"></span></summary>
        <label class="word-range">対象<select id="laTarget">${TARGETS.map(([k, l]) => `<option value="${k}" ${prefs.target === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="word-range">優先度<select id="laPriority">${priorityOptions(prefs.priority)}</select></label>
        <label class="word-range">範囲<select id="laRange">${rangeOpts()}</select></label>
        <label class="word-range">順番<select id="laOrder">
          <option value="seq" ${prefs.order === 'seq' ? 'selected' : ''}>番号順</option>
          <option value="shuffle" ${prefs.order === 'shuffle' ? 'selected' : ''}>シャッフル</option></select></label>
        <label class="word-range">英語と日本語の間<select id="laGap">${GAPS.map(g => `<option value="${g}" ${prefs.gap === g ? 'selected' : ''}>${g}秒</option>`).join('')}</select></label>
        <label class="word-range">日本語の声<select id="laJaVoice"></select></label>
        <button type="button" class="btn sm" id="laJaTest">日本語の声を試す</button>
        <label class="chk"><input type="checkbox" role="switch" id="laExample" ${prefs.example ? 'checked' : ''}> 例文も読む（英語のみ）</label>
      </details>
      <p class="hint">画面を見なくても、英語 → 間 → 日本語の順に続けて読み上げます。聞き流しは学習記録に含めません。端末によっては、画面を消したりほかのアプリに切り替えたりすると止まります。日本語固定音声：VOICEVOX:No.7</p>`;

    el.querySelector('#laExit').onclick = leave;
    el.querySelector('#laPlay').onclick = () => (playing ? pause() : play());
    el.querySelector('#laPrev').onclick = () => jump(-1);
    el.querySelector('#laNext').onclick = () => jump(1);
    bindSpeedControl(el, f => { savePrefs({ speed: f }); summary(); });
    const change = (id, key, parse) => {
      el.querySelector('#' + id).onchange = e => {
        const value = parse(e.target);
        savePrefs({ [key]: value });
        if (['target', 'priority', 'range', 'order'].includes(key)) rebuild();
        summary();
      };
    };
    change('laTarget', 'target', t => t.value);
    change('laPriority', 'priority', t => Number(t.value));
    change('laRange', 'range', t => Number(t.value));
    change('laOrder', 'order', t => t.value);
    change('laGap', 'gap', t => Number(t.value));
    change('laExample', 'example', t => t.checked);
    const jaSelect = el.querySelector('#laJaVoice');
    const refreshJaVoices = () => {
      const saved = getSettings().jaVoice ?? '';
      jaSelect.replaceChildren(new Option('自動選択（推奨）', ''));
      for (const v of japaneseVoices()) jaSelect.add(new Option(`${v.name}（${v.lang}）`, v.voiceURI));
      jaSelect.value = japaneseVoices().some(v => v.voiceURI === saved) ? saved : '';
    };
    voiceEvents?.abort();
    voiceEvents = new AbortController();
    const sig = { signal: voiceEvents.signal };
    window.speechSynthesis?.addEventListener?.('voiceschanged', refreshJaVoices, sig);
    window.addEventListener('online', refreshJaVoices, sig);
    window.addEventListener('offline', refreshJaVoices, sig);
    refreshJaVoices();
    jaSelect.onchange = () => { if (playing) pause(); setSettings({ jaVoice: jaSelect.value }); };
    el.querySelector('#laJaTest').onclick = () => {
      if (playing) pause();
      speak('会議は午前9時に始まります。', { lang: 'ja-JP', rate: scaledRate(prefs.speed) });
    };
    rebuild();
    loadVocabAudio().then(() => { if (el.querySelector('#laWord')) show(); });
  }

  function summary() {
    const target = TARGETS.find(([k]) => k === prefs.target)?.[1];
    const parts = [target, prefs.priority ? priorityLabel({ priority: prefs.priority }) : '', prefs.range === -1 ? '' : rangeLabel(words.length, prefs.range), `間${prefs.gap}秒`];
    el.querySelector('#laSummary').textContent = parts.filter(Boolean).join(' · ');
  }

  function rebuild() {
    const wasPlaying = playing;
    if (playing) pause();
    list = pick();
    index = 0;
    show();
    summary();
    if (wasPlaying && list.length) play();
  }

  function show(phase = '') {
    const w = list[index];
    const has = !!w;
    el.querySelector('#laCount').textContent = has ? `${index + 1}/${list.length}` : '0/0';
    el.querySelector('#laProg').style.width = has ? `${(index + 1) / list.length * 100}%` : '0%';
    el.querySelector('#laPlay').disabled = !has;
    el.querySelector('#laPrev').disabled = !has || index === 0;
    el.querySelector('#laNext').disabled = !has || index >= list.length - 1;
    el.querySelector('#laPlay').textContent = playing ? '⏸ 一時停止' : '▶ 再生';
    if (!has) {
      el.querySelector('#laMeta').innerHTML = '';
      el.querySelector('#laWord').textContent = '';
      el.querySelector('#laMean').textContent = '';
      el.querySelector('#laEx').hidden = true;
      el.querySelector('#laNow').textContent = '条件に合う単語がありません。設定を変更してください。';
      return;
    }
    el.querySelector('#laMeta').innerHTML = `<span class="tag">${priorityLabel(w)}</span><span class="tag">${esc(w.pos)}</span>${vocabAudio[w.id]?.ja ? '<span class="tag">日本語固定音声</span>' : ''}`;
    el.querySelector('#laWord').textContent = w.word;
    el.querySelector('#laMean').textContent = w.meaning;
    const ex = el.querySelector('#laEx');
    ex.textContent = w.example ?? '';
    ex.hidden = !prefs.example || !w.example;
    el.querySelector('#laNow').textContent = playing ? phase : '一時停止中です。▶ 再生で続きから読み上げます。';
  }

  async function play() {
    if (!list.length || !speechSupported) return;
    unlockAudio();
    playing = true;
    const token = ++session;
    keepAwake(true);
    show('');
    await loadVocabAudio();
    if (!playing || token !== session) return;
    while (playing && token === session && index < list.length) {
      const w = list[index];
      const fixed = vocabAudio[w.id];
      const enSeg = { text: w.word, gap: prefs.gap * 1000, phase: '英語' };
      const jaSeg = { text: forJapanese(w.meaning), lang: 'ja-JP', gap: prefs.example && w.example ? 600 : 1200, phase: '日本語' };
      if (fixed?.en) enSeg.audio = { src: fixed.en };
      if (fixed?.ja) jaSeg.audio = { src: fixed.ja };
      const segments = [enSeg, jaSeg];
      if (prefs.example && w.example) segments.push({ text: w.example, gap: 1200, phase: '例文' });
      const result = await playSegments(segments, {
        rate: () => scaledRate(prefs.speed),
        onStart: k => { if (token === session) show(segments[k].phase); },
        alive: () => el.classList.contains('active') && el.contains(el.querySelector('#laWord')),
      });
      if (token !== session) return;
      if (result === false) {
        playing = false;
        keepAwake(false);
        show();
        el.querySelector('#laNow').textContent = '読み上げできませんでした。▶ 再生でもう一度お試しください。';
        return;
      }
      if (result === null) { pause(); return; }
      if (index >= list.length - 1) {
        playing = false;
        keepAwake(false);
        index = 0;
        show();
        el.querySelector('#laNow').textContent = '最後まで読み上げました。▶ 再生で最初からくり返します。';
        return;
      }
      index++;
    }
  }

  function pause() {
    playing = false;
    session++;
    stopSpeech();
    keepAwake(false);
    if (el.querySelector('#laWord')) show();
  }

  function jump(step) {
    const next = index + step;
    if (next < 0 || next >= list.length) return;
    const wasPlaying = playing;
    if (playing) { playing = false; session++; stopSpeech(); }
    index = next;
    show();
    if (wasPlaying) play();
  }

  function leave() {
    dispose();
    document.body.classList.remove('inquiz');
    onBack();
    window.scrollTo(0, 0);
  }

  function dispose() {
    voiceEvents?.abort();
    voiceEvents = null;
    viewObserver.disconnect();
    if (playing) pause();
    keepAwake(false);
  }

  // タブ切替で非表示になったら止める。同じタブで中身が差し替わったら後片付けする。
  const viewObserver = new MutationObserver(() => {
    if (!el.classList.contains('active') || !el.querySelector('#laWord')) {
      if (playing) pause();
      if (!el.querySelector('#laWord')) dispose();
    }
  });
  viewObserver.observe(el, { attributes: true, attributeFilter: ['class'], childList: true });

  render();
}
