import { speak, stopSpeech, speechSupported } from './speech.js';
import { load, save } from './storage.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PAGE = 100;
const STATUS = [['all', 'すべて'], ['flag', '⚑ チェック'], ['new', '未学習'], ['learning', '学習中'], ['done', '定着']];

// 習熟度: 0=未学習 1=学習中 2=定着（箱4以上）
const level = e => (!e ? 0 : e.box >= 4 ? 2 : 1);

export function renderVocabList(el, words, srs, onBack) {
  const flags = load('flag', {});
  const flagCount = () => words.filter(w => flags[w.id]).length;
  let q = '', tag = '', status = 'all', hide = false, shown = PAGE;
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
      <input class="vl-search" id="vlQ" type="search" placeholder="単語・意味で検索" autocomplete="off" autocapitalize="off" enterkeyhint="search">
      <div class="chips vl-chips" id="vlStatus">${STATUS.map(([k, l]) => `<button class="chip" data-s="${k}" aria-pressed="${k === 'all'}">${l}${k === 'flag' ? `<span class="cn" id="vlFlagN">${flagCount()}</span>` : ''}</button>`).join('')}</div>
      <div class="chips vl-chips" id="vlTags"><button class="chip" data-t="" aria-pressed="true">全分野</button>${tags.map(([t, n]) => `<button class="chip" data-t="${esc(t)}" aria-pressed="false">${esc(t)}<span class="cn">${n}</span></button>`).join('')}</div>
      <label class="vl-hide"><input type="checkbox" id="vlHide"> 意味を隠す（タップで表示）</label>
    </div>
    <ul class="vl-list" id="vlList"></ul>
    <button class="btn wide vl-more" id="vlMore" hidden></button>`;

  const list = el.querySelector('#vlList');
  const more = el.querySelector('#vlMore');

  function matches() {
    const k = q.trim().toLowerCase();
    return words.filter(w =>
      (!tag || (w.tags ?? []).includes(tag)) &&
      (status === 'all' || (status === 'flag' ? !!flags[w.id] : ['new', 'learning', 'done'][level(srs[w.id])] === status)) &&
      (!k || w.word.toLowerCase().includes(k) || (w.meaning ?? '').toLowerCase().includes(k)));
  }

  function row(w) {
    const lv = level(srs[w.id]);
    return `<li class="vl-row" data-id="${esc(w.id)}">
      <div class="vl-main"><b class="vl-w">${esc(w.word)}</b><span class="tag">${esc(w.pos)}</span><span class="vl-dot s${lv}" title="${['未学習', '学習中', '定着'][lv]}"></span><button class="vl-flag" aria-label="わからない単語としてチェック" aria-pressed="${!!flags[w.id]}">⚑</button></div>
      <div class="vl-m${hide ? ' masked' : ''}">${esc(w.meaning)}</div>
      <div class="vl-ex" hidden><p>${esc(w.example)}</p><p class="hint">${esc(w.example_ja)}</p></div>
    </li>`;
  }

  function draw() {
    const m = matches();
    el.querySelector('#vlCount').textContent = `${m.length} 語`;
    list.innerHTML = m.slice(0, shown).map(row).join('') || '<li class="empty">条件に合う単語がありません。</li>';
    more.hidden = m.length <= shown;
    more.textContent = `もっと見る（残り ${m.length - shown} 語）`;
  }

  const reset = () => { shown = PAGE; draw(); };
  const press = (box, attr, val) => box.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.dataset[attr] === val));

  let timer;
  el.querySelector('#vlQ').oninput = e => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value; reset(); }, 120); };
  el.querySelector('#vlStatus').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; status = b.dataset.s; press(e.currentTarget, 's', status); reset(); };
  el.querySelector('#vlTags').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; tag = b.dataset.t; press(e.currentTarget, 't', tag); reset(); };
  el.querySelector('#vlHide').onchange = e => { hide = e.target.checked; list.querySelectorAll('.vl-m').forEach(n => n.classList.toggle('masked', hide)); };
  more.onclick = () => { shown += PAGE; draw(); };
  el.querySelector('#vlBack').onclick = () => { stopSpeech(); onBack(); };

  // 行をタップ: 意味を表示・例文を開閉・単語を読み上げ
  list.onclick = e => {
    const r = e.target.closest('.vl-row'); if (!r) return;
    const w = words.find(x => x.id === r.dataset.id); if (!w) return;
    if (e.target.closest('.vl-flag')) {
      // チェックの付け外し（絞り込み中でも、その行はすぐには消さない）
      if (flags[w.id]) delete flags[w.id]; else flags[w.id] = 1;
      save('flag', flags);
      e.target.closest('.vl-flag').setAttribute('aria-pressed', String(!!flags[w.id]));
      el.querySelector('#vlFlagN').textContent = flagCount();
      return;
    }
    const meaning = r.querySelector('.vl-m');
    if (hide && meaning.classList.contains('masked')) { meaning.classList.remove('masked'); }
    else r.querySelector('.vl-ex').hidden = !r.querySelector('.vl-ex').hidden;
    if (speechSupported) speak(w.word);
  };
  draw();
}
