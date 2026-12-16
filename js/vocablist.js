import { speak, stopSpeech, speechSupported, playSegments, unlockAudio } from './speech.js';
import { load, getKnownWords, setWordMark } from './storage.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let vocabAudio = {};
fetch('data/vocab-audio.json', { cache: 'no-cache' })
  .then(r => (r.ok ? r.json() : {}))
  .then(m => { if (m && typeof m === 'object') vocabAudio = m; })
  .catch(() => {});
const PAGE = 48;
const STATUS = [['all', 'すべて'], ['flag', '⚑ チェック'], ['known', '出題から外した単語'], ['new', '未学習'], ['learning', '学習中'], ['done', '定着']];

export const BLOCK = 1000;
const PRIORITY = ['すべて', '最優先', '標準', '発展'];
export const priorityLabel = w => PRIORITY[w.priority] || '標準';
export const priorityOptions = selected => PRIORITY.map((label, i) =>
  `<option value="${i}" ${selected === i ? 'selected' : ''}>${label}</option>`).join('');

export function rangeLabel(count, start) {
  const fmt = n => n.toLocaleString('ja-JP');
  return start === -1 ? '全範囲' : `${fmt(start + 1)}〜${fmt(Math.min(start + BLOCK, count))}語`;
}

export function rangeOptions(words, selected, srs, known, priority) {
  let options = '<option value="-1">すべて</option>';
  for (let i = 0; i < words.length; i += BLOCK) {
    const remaining = words.slice(i, i + BLOCK).filter(w =>
      !srs[w.id] && !known[w.id] && (!priority || (w.priority ?? 2) === priority)).length;
    options += `<option value="${i}" ${selected === i ? 'selected' : ''}>${rangeLabel(words.length, i)}（未学習 ${remaining}語）</option>`;
  }
  return options;
}

export function inRange(index, start) {
  return start === -1 || (index >= start && index < start + BLOCK);
}

// 習熟度: 0=未学習 1=学習中 2=定着（箱4以上）
const level = e => (!e ? 0 : e.box >= 4 ? 2 : 1);

const listSessions = new Map();

export function renderVocabList(el, words, _srs, onBack, initialStatus = 'all', range = -1, priority = 0) {
  const srs = load('srs', {});
  let flags = load('flag', {});
  let known = getKnownWords();
  const initialRange = range, initialPriority = priority;
  const key = [initialStatus, range, priority].join('/');
  const saved = listSessions.get(key);
  let q = saved?.q ?? '', tag = saved?.tag ?? '', status = saved?.status ?? initialStatus, hide = saved?.hide ?? false;
  range = saved?.range ?? range;
  priority = saved?.priority ?? priority;
  let filtered = [], shown = 0;
  const tagCount = new Map();
  for (const w of words) for (const t of w.tags ?? []) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]);

  el.innerHTML = `
    <div class="vl-top">
      <button class="iconbtn" id="vlBack" aria-label="戻る">←</button>
      <h2 class="vl-title">単語一覧</h2>
      <span class="cnt" id="vlCount"></span>
    </div>
    <div class="vl-tools">
      <input class="vl-search" id="vlQ" value="${esc(q)}" type="search" placeholder="単語・意味で検索" autocomplete="off" autocapitalize="off" enterkeyhint="search">
      <button type="button" class="btn sm" id="vlClear" hidden>条件を解除</button>
      <div class="chips vl-chips" id="vlStatus">${STATUS.map(([k, l]) => `<button class="chip" data-s="${k}" aria-pressed="${k === status}">${l}${k === 'flag' || k === 'known' ? `<span class="cn"></span>` : ''}</button>`).join('')}</div>
      <details class="vl-filter" ${saved?.open ? 'open' : ''}>
      <summary>詳細な絞り込み <span id="vlSummary"></span></summary>
      <div class="chips vl-chips" id="vlTags"><button class="chip" data-t="" aria-pressed="${!tag}">全分野</button>${tags.map(([t, n]) => `<button class="chip" data-t="${esc(t)}" aria-pressed="${tag === t}">${esc(t)}<span class="cn">${n}</span></button>`).join('')}</div>
      <label class="word-range">表示範囲<select id="vlRange"></select></label>
      <label class="word-range">優先度<select id="vlPriority">${priorityOptions(priority)}</select></label>
      <label class="vl-hide"><input type="checkbox" role="switch" id="vlHide" ${hide ? 'checked' : ''}> 意味を隠す（タップで表示）</label>
    <p class="hint vl-known-note">定着は復習の結果です。出題から外した単語は「出題に戻す」で再び練習できます。</p>
      </details>
    </div>
    <ul class="vl-list" id="vlList"></ul>
    <div class="vl-sentinel" aria-hidden="true"></div>`;

  const list = el.querySelector('#vlList');
  const sentinel = el.querySelector('.vl-sentinel');

  function inSelection(w, i) {
    return inRange(i, range) && (!priority || (w.priority ?? 2) === priority);
  }

  el.querySelector('#vlPriority').onchange = e => {
    priority = Number(e.target.value);
    updateCounts();
    reset();
  };

  function updateCounts() {
    el.querySelector('#vlRange').innerHTML = rangeOptions(words, range, srs, known, priority);

    const counts = new Map();
    for (const [i, word] of words.entries()) {
      if (!inSelection(word, i)) continue;
      for (const t of word.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    el.querySelectorAll('#vlTags [data-t] .cn').forEach(node => {
      node.textContent = counts.get(node.parentElement.dataset.t) ?? 0;
    });
    el.querySelector('[data-s="flag"] .cn').textContent = words.filter((w, i) => inSelection(w, i) && flags[w.id]).length;
    el.querySelector('[data-s="known"] .cn').textContent = words.filter((w, i) => inSelection(w, i) && known[w.id]).length;
  }

  el.querySelector('#vlRange').onchange = e => {
    range = Number(e.target.value);
    updateCounts();
    reset();
  };

  function matchesStatus(w) {
    if (status === 'all') return true;
    if (status === 'flag') return flags[w.id];
    if (status === 'known') return known[w.id];
    return ['new', 'learning', 'done'][level(srs[w.id])] === status;
  }

  function matches() {
    const k = q.normalize('NFKC').trim().toLowerCase();
    return words.filter((w, i) => inSelection(w, i) &&
      (!tag || (w.tags ?? []).includes(tag)) &&
      matchesStatus(w) &&
      (!k || w.word.toLowerCase().includes(k) || (w.meaning ?? '').toLowerCase().includes(k)));
  }

  function row(w) {
    const lv = level(srs[w.id]);
    return `<li class="vl-row" data-id="${esc(w.id)}">
      <div class="vl-main"><div class="vl-entry">
        <b class="vl-w">${esc(w.word)}</b>
        <div class="vl-m${hide ? ' masked' : ''}">${esc(w.meaning)}</div>
        <small class="hint">${esc(w.pos)} · ${['未学習', '学習中', '定着'][lv]}</small></div>
        <div class="vl-marks">
          <button class="vl-flag" aria-label="わからない単語としてチェック" aria-pressed="${!!flags[w.id]}">⚑</button>
          <button class="vl-known" aria-pressed="${!!known[w.id]}">${known[w.id] ? '出題に戻す' : '出題から外す'}</button>
          <span class="vl-chev" aria-hidden="true">›</span>
        </div>
      </div>
      <div class="vl-ex" hidden><span class="tag">${priorityLabel(w)}</span><p>${esc(w.example)}</p><p class="hint">${esc(w.example_ja)}</p></div>
    </li>`;
  }

  function appendPage() {
    const page = filtered.slice(shown, shown + PAGE);
    list.insertAdjacentHTML('beforeend', page.map(row).join(''));
    shown += page.length;
    if (shown >= filtered.length) observer.disconnect();
  }

  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) appendPage();
  });

  function updateSummary() {
    el.querySelector('#vlSummary').textContent = [rangeLabel(words.length, range), PRIORITY[priority], tag, hide ? '意味を隠す' : ''].filter(Boolean).join(' · ');
  }

  function reset(restore = false) {
    observer.disconnect();
    observer.takeRecords();
    updateSummary();
    filtered = matches();
    shown = 0;
    list.replaceChildren();
    el.querySelector('#vlCount').textContent = `${filtered.length.toLocaleString('ja-JP')} 語`;
    el.querySelector('.vl-title').textContent = status === 'known' ? '出題から外した単語' : status === 'flag' ? 'チェック' : '単語一覧';
    el.querySelector('#vlClear').hidden = !!filtered.length;
    if (filtered.length) {
      appendPage();
      while (restore && shown < Math.min(filtered.length, saved.shown)) appendPage();
      if (restore && saved.scroll > 0) {
        while (shown < filtered.length && document.documentElement.scrollHeight < saved.scroll + window.innerHeight) {
          appendPage();
        }
      }
      if (shown < filtered.length) observer.observe(sentinel);
    } else {
      list.innerHTML = '<li class="empty">条件に合う単語がありません。</li>';
    }
    const targetScroll = restore ? saved.scroll : 0;
    window.scrollTo(0, targetScroll);
    if (restore && targetScroll > 0) {
      requestAnimationFrame(() => window.scrollTo(0, targetScroll));
    }
  }
  el.querySelector('#vlClear').onclick = () => {
    clearTimeout(timer);
    q = tag = '';
    status = 'all';
    range = -1;
    priority = 0;
    el.querySelector('#vlQ').value = '';
    el.querySelector('#vlPriority').value = '0';
    el.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === status)));
    el.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tag)));
    updateCounts();
    reset();
    el.querySelector('#vlQ').focus();
  };
  function remember() {
    listSessions.set(key, { q: el.querySelector('#vlQ').value, tag, status, hide, range, priority, shown,
      scroll: window.scrollY, open: el.querySelector('.vl-filter').open });
  }
  function onLeave() {
    remember();
    el.dataset.resumeList = JSON.stringify([initialStatus, initialRange, initialPriority]);
    dispose();
  }
  el.addEventListener('view-leave', onLeave);
  let timer;
  function dispose() {
    el.removeEventListener('view-leave', onLeave);
    clearTimeout(timer);
    observer.disconnect();
    observer.takeRecords();
    viewObserver.disconnect();
    stopSpeech();
  }

  // タブ切替では一覧が非表示になり、同じタブを押すと中身が差し替わる。
  const viewObserver = new MutationObserver(() => {
    if (!el.classList.contains('active') || !el.contains(list)) dispose();
  });
  viewObserver.observe(el, { attributes: true, attributeFilter: ['class'], childList: true });

  el.querySelector('#vlQ').oninput = e => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (q === e.target.value) return;
      q = e.target.value;
      reset();
    }, 120);
  };
  el.querySelector('.vl-tools').onclick = e => {
    const chip = e.target.closest('.chip');
    if (!chip || chip.getAttribute('aria-pressed') === 'true') return;
    if (chip.dataset.s !== undefined) status = chip.dataset.s;
    else tag = chip.dataset.t;
    chip.parentElement.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
    chip.setAttribute('aria-pressed', 'true');
    reset();
  };
  el.querySelector('#vlHide').onchange = e => {
    hide = e.target.checked;
    updateSummary();
    list.querySelectorAll('.vl-m').forEach(n => n.classList.toggle('masked', hide));
  };
  el.querySelector('#vlBack').onclick = () => {
    remember();
    dispose();
    onBack();
    window.scrollTo(0, 0);
  };

  // 行をタップ: 意味を表示・例文を開閉・単語を読み上げ
  list.onclick = e => {
    const r = e.target.closest('.vl-row'); if (!r) return;
    const w = words.find(x => x.id === r.dataset.id); if (!w) return;
    const button = e.target.closest('.vl-flag, .vl-known');
    if (button) {
      const key = button.classList.contains('vl-known') ? 'known' : 'flag';
      const marked = button.getAttribute('aria-pressed') !== 'true';
      if (!setWordMark(w.id, key, marked)) alert('印を保存できませんでした。');
      // 絞り込み結果を維持し、押した行の印と件数だけ更新する。
      flags = load('flag', {});
      known = getKnownWords();
      r.querySelector('.vl-flag').setAttribute('aria-pressed', String(!!flags[w.id]));
      r.querySelector('.vl-known').setAttribute('aria-pressed', String(!!known[w.id]));
      r.querySelector('.vl-known').textContent = known[w.id] ? '出題に戻す' : '出題から外す';
      updateCounts();
      return;
    }
    const meaning = r.querySelector('.vl-m');
    if (hide && meaning.classList.contains('masked')) { meaning.classList.remove('masked'); }
    else r.querySelector('.vl-ex').hidden = !r.querySelector('.vl-ex').hidden;
    if (speechSupported) {
      const enSrc = vocabAudio[w.id]?.en;
      if (enSrc) {
        unlockAudio();
        playSegments([{ text: w.word, audio: { src: enSrc }, gap: 0 }]);
      } else speak(w.word);
    }
  };
  updateCounts();
  reset(!!saved);
}
