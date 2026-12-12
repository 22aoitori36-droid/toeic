import { load, getSettings, setSettings } from './storage.js';
import { dateStr, addDays } from './srs.js';
import { runQuiz, esc, shuffle } from './quiz.js';
import { p5Options } from './part5.js';
import { lsOptions } from './listening.js';
import { speechSupported } from './speech.js';

const activity = d => d ? (d.vocab ?? 0) + (d.p5?.[1] ?? 0) + (d.ls?.[1] ?? 0) : 0;
const pct = ([c, n]) => n ? `${Math.round(c / n * 100)}%` : '—';
const accClass = (c, n) => !n ? '' : c / n >= 0.8 ? 'good' : c / n >= 0.6 ? 'mid' : 'bad';

function streak(log, today) {
  let day = activity(log[today]) ? today : addDays(today, -1); // 今日まだなら昨日から数える
  let n = 0;
  while (activity(log[day])) { n++; day = addDays(day, -1); }
  return n;
}

export function renderStats(el, data) {
  document.body.classList.remove('inquiz');
  const log = load('log', {});
  const wrong = load('wrong', {});
  const genre = load('genre', {});
  const today = dateStr();
  const t = log[today] ?? {};
  const tc = (t.p5?.[0] ?? 0) + (t.ls?.[0] ?? 0), tn = (t.p5?.[1] ?? 0) + (t.ls?.[1] ?? 0);

  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const max = Math.max(1, ...days.map(d => activity(log[d])));
  const bars = days.map(d => `<div class="bar-col ${d === today ? 'today' : ''}">
      <div class="col" style="height:${activity(log[d]) / max * 100}%" title="${d}: ${activity(log[d])}"></div>
      <span>${+d.slice(8)}</span></div>`).join('');

  const genreRows = Object.entries(genre).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])
    .map(([g, [c, n]]) => `<li class="row"><span class="name">${esc(g)}</span>
      <span class="acc ${accClass(c, n)}">${pct([c, n])}</span>
      <div class="bar"><span style="width:${n ? c / n * 100 : 0}%"></span></div>
      <span class="meta">${c} / ${n} 問正解</span></li>`).join('');

  const wrongP5 = data.part5.filter(q => wrong[q.id]);
  const wrongLs = data.listening.filter(q => wrong[q.id]);
  const s = getSettings();

  el.innerHTML = `
    <div class="summary">
      <div class="stat"><div class="num">${streak(log, today)}<small> 日</small></div><div class="lbl">連続学習</div></div>
      <div class="stat"><div class="num">${t.vocab ?? 0}<small> 枚</small></div><div class="lbl">今日の単語</div></div>
      <div class="stat"><div class="num">${pct([tc, tn])}</div><div class="lbl">今日の正答率</div></div>
    </div>

    <h2 class="sec">直近14日の学習量</h2>
    <div class="panel"><div class="bars">${bars}</div></div>

    ${genreRows ? `<h2 class="sec">PART 5 ジャンル別正答率（低い順）</h2><ul class="rows">${genreRows}</ul>` : ''}

    <h2 class="sec">間違えた問題の復習</h2>
    <button class="cta" id="rvP5" ${wrongP5.length ? '' : 'disabled'}><b>Part 5</b><span>${wrongP5.length} 問</span><i>→</i></button>
    <button class="cta" id="rvLs" ${wrongLs.length && speechSupported ? '' : 'disabled'}><b>リスニング</b><span>${wrongLs.length} 問</span><i>→</i></button>
    <p class="hint" style="margin-top:8px">復習で正解すると、間違いリストから消えます。</p>

    <h2 class="sec">設定</h2>
    <div class="panel">
      <label>読み上げ速度 <b id="rateV">${s.rate}</b><input id="setRate" type="range" min="0.6" max="1.2" step="0.1" value="${s.rate}"></label>
      <label>1日の新しい単語数<input id="setNew" type="number" min="1" max="100" value="${s.newPerDay}"></label>
      <button class="btn" id="bkExport">バックアップを書き出す</button>
      <button class="btn" id="bkImport">バックアップを読み込む</button>
      <input type="file" id="bkFile" accept="application/json,.json" hidden>
    </div>`;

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
