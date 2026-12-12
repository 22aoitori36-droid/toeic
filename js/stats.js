import { load, save, getSettings, setSettings } from './storage.js';
import { dateStr, addDays } from './srs.js';
import { runQuiz, esc, shuffle } from './quiz.js';
import { p5Options } from './part5.js';
import { lsOptions } from './listening.js';
import { speechSupported } from './speech.js';

const activity = d => d ? (d.vocab ?? 0) + (d.p5?.[1] ?? 0) + (d.ls?.[1] ?? 0) : 0;
const pct = ([c, n]) => n ? `${Math.round(c / n * 100)}%` : '—';

function streak(log, today) {
  let day = activity(log[today]) ? today : addDays(today, -1); // 今日まだなら昨日から数える
  let n = 0;
  while (activity(log[day])) { n++; day = addDays(day, -1); }
  return n;
}

export function renderStats(el, data) {
  const log = load('log', {});
  const wrong = load('wrong', {});
  const genre = load('genre', {});
  const today = dateStr();
  const t = log[today] ?? {};

  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const max = Math.max(1, ...days.map(d => activity(log[d])));
  const bars = days.map(d => {
    const a = activity(log[d]);
    return `<div class="bar-col"><div class="bar" style="height:${a / max * 100}%" title="${d}: ${a}"></div>
      <span>${+d.slice(8)}</span></div>`;
  }).join('');

  const genreRows = Object.entries(genre).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])
    .map(([g, v]) => `<tr><td>${esc(g)}</td><td class="r">${v[0]}/${v[1]}</td><td class="r">${pct(v)}</td></tr>`).join('');

  const wrongP5 = data.part5.filter(q => wrong[q.id]);
  const wrongLs = data.listening.filter(q => wrong[q.id]);
  const s = getSettings();

  el.innerHTML = `
    <div class="card center"><p class="muted">連続学習</p><p class="word">${streak(log, today)} 日</p></div>
    <div class="card"><p class="big">今日</p>
      <p>単語 <b>${t.vocab ?? 0}</b> 枚　／　Part 5 <b>${pct(t.p5 ?? [0, 0])}</b>（${t.p5?.[1] ?? 0}問）　／　リスニング <b>${pct(t.ls ?? [0, 0])}</b>（${t.ls?.[1] ?? 0}問）</p></div>
    <div class="card"><p class="big">直近14日の学習量</p><div class="bars">${bars}</div></div>
    ${genreRows ? `<div class="card"><p class="big">Part 5 ジャンル別正答率</p><table>${genreRows}</table><p class="muted">低い順</p></div>` : ''}
    <div class="card"><p class="big">間違えた問題の復習</p>
      <button class="btn primary" id="rvP5" ${wrongP5.length ? '' : 'disabled'}>Part 5（${wrongP5.length}問）</button>
      <button class="btn primary" id="rvLs" ${wrongLs.length && speechSupported ? '' : 'disabled'}>リスニング（${wrongLs.length}問）</button>
      <p class="muted">復習で正解すると、間違いリストから消えます。</p></div>
    <div class="card"><p class="big">設定</p>
      <label>読み上げ速度 <b id="rateV">${s.rate}</b><br><input id="setRate" type="range" min="0.6" max="1.2" step="0.1" value="${s.rate}" style="width:100%"></label>
      <p><label>1日の新しい単語数<br><input id="setNew" type="number" min="1" max="100" value="${s.newPerDay}" style="font-size:18px;width:6em;padding:6px"></label></p>
      <button class="btn" id="bkExport">バックアップを書き出す</button>
      <button class="btn" id="bkImport">バックアップを読み込む</button>
      <input type="file" id="bkFile" accept="application/json,.json" hidden></div>`;

  const review = (items, opts) => runQuiz(el, { items: shuffle(items), ...opts, review: true, onExit: () => renderStats(el, data) });
  el.querySelector('#rvP5').onclick = () => review(wrongP5, p5Options);
  el.querySelector('#rvLs').onclick = () => review(wrongLs, lsOptions);

  el.querySelector('#setRate').oninput = e => {
    setSettings({ rate: +e.target.value });
    el.querySelector('#rateV').textContent = e.target.value;
  };
  el.querySelector('#setNew').onchange = e => setSettings({ newPerDay: Math.max(1, +e.target.value || 10) });

  el.querySelector('#bkExport').onclick = () => {
    const dump = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith('toeic.')) dump[k] = localStorage.getItem(k);
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dump)], { type: 'application/json' }));
    a.download = `toeic-backup-${today}.json`;
    a.click();
  };
  el.querySelector('#bkImport').onclick = () => el.querySelector('#bkFile').click();
  el.querySelector('#bkFile').onchange = async e => {
    try {
      const dump = JSON.parse(await e.target.files[0].text());
      if (!confirm('今の記録を上書きして読み込みます。よろしいですか？')) return;
      for (const [k, v] of Object.entries(dump)) if (k.startsWith('toeic.')) localStorage.setItem(k, v);
      renderStats(el, data);
    } catch { alert('読み込めませんでした。バックアップファイルを確認してください。'); }
  };
}
