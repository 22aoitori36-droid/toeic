import { load, getSettings, setSettings, exportBackup, parseBackup, restoreBackup, resetLearning, getQuestionFlags } from './storage.js';
import { dateStr, addDays } from './srs.js';
import { runQuiz, esc, shuffle } from './quiz.js';
import { runSetQuiz, setQuestions } from './setquiz.js';
import { p5Options } from './part5.js';
import { p6Options } from './part6.js';
import { p7Options } from './part7.js';
import { lsOptions } from './listening.js';
import { p3Options, p4Options } from './part34.js';
import { p1Options } from './part1.js';
import { speechSupported } from './speech.js';
import { getPlanState, statsCountdownHTML, examSettingsHTML, bindExamSettings } from './plan.js';

// 学習の種類（ログのキー）。単語以外は [正解数, 解答数]
const KINDS = [['p1', 'Part 1'], ['ls', 'Part 2'], ['p3', 'Part 3'], ['p4', 'Part 4'], ['p5', 'Part 5'], ['p6', 'Part 6'], ['p7', 'Part 7']];
const sumKinds = d => KINDS.reduce(([c, n], [k]) => [c + (d?.[k]?.[0] ?? 0), n + (d?.[k]?.[1] ?? 0)], [0, 0]);
const activity = d => d ? (d.vocab ?? 0) + sumKinds(d)[1] : 0;
const pct = ([c, n]) => n ? `${Math.round(c / n * 100)}%` : '—';
const accClass = (c, n) => !n ? '' : c / n >= 0.8 ? 'good' : c / n >= 0.6 ? 'mid' : 'bad';

export function streak(log, today, restDays = getPlanState().restDays) {
  const active = d => activity(log[d]) > 0;
  const keep = d => active(d) || restDays[d] === 1;
  let day = keep(today) ? today : addDays(today, -1); // 今日まだなら昨日から数える
  let n = 0;
  let steps = 0;
  while (steps < 4000 && keep(day)) {
    if (active(day)) n++;
    day = addDays(day, -1);
    steps++;
  }
  return n;
}

function flaggedQuestions(data) {
  const flags = getQuestionFlags();
  const parts = [
    [p1Options, data.part1 ?? []], [lsOptions, data.listening],
    [p3Options, (data.part34 ?? []).filter(s => s.part === 3)],
    [p4Options, (data.part34 ?? []).filter(s => s.part === 4)],
    [p5Options, data.part5], [p6Options, data.part6 ?? []], [p7Options, data.part7 ?? []],
  ];
  return parts.flatMap(([options, source]) => {
    const questions = options.title ? setQuestions(source) : source.map(q => ({ id: q.id, q }));
    return questions.filter(item => flags[item.id]).map(item => ({ ...item, options }));
  });
}

function showFlagged(el, data) {
  const items = flaggedQuestions(data);
  el.innerHTML = `
    <button class="btn sm" id="flagBack">← 記録に戻る</button>
    <h2 class="sec">要注意の問題（${items.length} 問）</h2>
    ${items.length ? '' : '<p class="empty">要注意の問題はありません。</p>'}
    ${items.map(({ options, set, q, n, id }, index) => {
      const part = options.kind === 'ls' ? 2 : Number(options.kind.slice(1));
      const label = set ? options.title(set) : options.summaryTag?.(q);
      // 写真描写の結果用テキストには正解が含まれるため、一覧には写真を使う。
      const preview = part === 1
        ? `<img src="${esc(q.image)}" alt="出題写真" loading="lazy" width="96">`
        : esc(set ? options.summaryText(set, q, n) : options.summaryText(q));
      const disabled = part <= 4 && !speechSupported;
      return `<button class="cta flagged-item" data-index="${index}" ${disabled ? 'disabled' : ''}>
        <b>Part ${part} · ${esc(label)} ${set ? '設問 ' + n : esc(id)}</b>
        <span>${preview}</span><i>→</i></button>`;
    }).join('')}`;
  el.querySelector('#flagBack').onclick = () => renderStats(el, data);
  el.querySelectorAll('.flagged-item').forEach(button => {
    button.onclick = () => {
      const { options, set, q, id } = items[button.dataset.index];
      const onExit = () => showFlagged(el, data);
      if (set) runSetQuiz(el, { ...options, homeLabel: '要注意一覧に戻る', sets: [set], onlyIds: new Set([id]), onExit });
      else {
        const item = options.kind === 'p1' ? { ...q, genre: 'Part 1' } : q;
        runQuiz(el, { ...options, homeLabel: '要注意一覧に戻る', items: [item], onExit });
      }
    };
  });
  window.scrollTo(0, 0);
}

export function renderStats(el, data, options = {}) {
  document.body.classList.remove('inquiz');
  const log = load('log', {});
  const wrong = load('wrong', {});
  const genre = load('genre', {});
  const today = dateStr();
  const t = log[today] ?? {};
  const [tc, tn] = sumKinds(t);
  const partTotals = Object.fromEntries(KINDS.map(([k]) => [k, [0, 0]]));
  for (const d of Object.values(log)) for (const [k] of KINDS) {
    partTotals[k][0] += d[k]?.[0] ?? 0; partTotals[k][1] += d[k]?.[1] ?? 0;
  }
  const row = (name, c, n) => `<li class="row"><span class="name">${esc(name)}</span>
      <span class="acc ${accClass(c, n)}">${pct([c, n])}</span>
      <div class="bar"><span style="width:${n ? c / n * 100 : 0}%"></span></div>
      <span class="meta">${c} / ${n} 問正解</span></li>`;
  const partRows = KINDS.filter(([k]) => partTotals[k][1]).map(([k, name]) => row(name, ...partTotals[k])).join('');

  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const max = Math.max(1, ...days.map(d => activity(log[d])));
  const bars = days.map(d => `<div class="bar-col ${d === today ? 'today' : ''}">
      <div class="col" style="height:${activity(log[d]) / max * 100}%" title="${d}: ${activity(log[d])}"></div>
      <span>${+d.slice(8)}</span></div>`).join('');

  // ジャンル・種類別。Part 3/4 はパート別の行と同じなので除く。接頭辞なしは Part 5 のジャンル。
  const genreRows = Object.entries(genre).filter(([g]) => !g.startsWith('Part '))
    .sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])
    .map(([g, [c, n]]) => row(/^P[67] /.test(g) ? g.replace(/^P(\d) /, 'Part $1　') : `Part 5　${g}`, c, n)).join('');

  const wrongP5 = data.part5.filter(q => wrong[q.id]);
  const wrongLs = data.listening.filter(q => wrong[q.id]);
  const wrongP1 = (data.part1 ?? []).filter(q => wrong[q.id]).map(q => ({ ...q, genre: 'Part 1' }));
  // セット問題: 間違えた設問のid（"<セットid>-<番号>"）と、それを含むセット
  const setWrong = sets => {
    const ids = new Set(), hit = [];
    for (const set of sets ?? []) {
      let any = false;
      set.questions.forEach((_, k) => { const id = `${set.id}-${k + 1}`; if (wrong[id]) { ids.add(id); any = true; } });
      if (any) hit.push(set);
    }
    return { ids, sets: hit };
  };
  const w6 = setWrong(data.part6), w7 = setWrong(data.part7);
  const w3 = setWrong((data.part34 ?? []).filter(s => s.part === 3)), w4 = setWrong((data.part34 ?? []).filter(s => s.part === 4));
  const s = getSettings();
  const wrongCap = Number.isSafeInteger(options?.wrongCap) && options.wrongCap > 0 ? options.wrongCap : 0;
  const reviewSources = [
    { name: 'Part 5', items: wrongP5, opts: p5Options, audio: false },
    { name: 'Part 6', sets: w6, opts: p6Options, audio: false },
    { name: 'Part 7', sets: w7, opts: p7Options, audio: false },
    { name: 'Part 2', items: wrongLs, opts: lsOptions, audio: true },
    { name: 'Part 1', items: wrongP1, opts: p1Options, audio: true },
    { name: 'Part 3', sets: w3, opts: p3Options, audio: true },
    { name: 'Part 4', sets: w4, opts: p4Options, audio: true },
  ].filter(src => (!src.audio || speechSupported) && (src.items ? src.items.length > 0 : src.sets.ids.size > 0));
  const presetReview = wrongCap && reviewSources.length ? reviewSources[0] : null;
  const presetCount = presetReview
    ? Math.min(wrongCap, presetReview.items ? presetReview.items.length : presetReview.sets.ids.size) : 0;

  el.innerHTML = `
    ${statsCountdownHTML(today)}
    <div class="summary">
      <div class="stat"><div class="num">${streak(log, today)}<small> 日</small></div><div class="lbl">連続学習</div></div>
      <div class="stat"><div class="num">${t.vocab ?? 0}<small> 枚</small></div><div class="lbl">今日の単語</div></div>
      <div class="stat"><div class="num">${pct([tc, tn])}</div><div class="lbl">今日の正答率</div></div>
    </div>

    <h2 class="sec">直近14日の学習量</h2>
    <div class="panel"><div class="bars">${bars}</div></div>

    ${partRows ? `<h2 class="sec">パート別の正答率</h2><ul class="rows">${partRows}</ul>` : ''}
    ${genreRows ? `<h2 class="sec">ジャンル・種類別の正答率（低い順）</h2><ul class="rows">${genreRows}</ul>` : ''}

    <h2 class="sec" id="reviewSection">問題の復習</h2>
    ${presetReview ? `<button class="cta primary plan-review-cta" id="rvPreset"><b>今日のおすすめ：間違い復習</b><span>${esc(presetReview.name)} から ${presetCount} 問</span><i>→</i></button>` : ''}
    <div class="list-card review-list">
    <button class="cta" id="flagList"><b>要注意の問題一覧</b><span>${flaggedQuestions(data).length} 問</span><i>→</i></button>
      <h3>間違えた問題の復習</h3>
    ${[['rvP1', 'リスニング Part 1', wrongP1.length, true], ['rvLs', 'リスニング Part 2', wrongLs.length, true], ['rvP3', 'リスニング Part 3', w3.ids.size, true], ['rvP4', 'リスニング Part 4', w4.ids.size, true],
       ['rvP5', 'Part 5', wrongP5.length, false], ['rvP6', 'Part 6', w6.ids.size, false], ['rvP7', 'Part 7', w7.ids.size, false]]
      .map(([id, name, n, audio]) => `<button class="cta" id="${id}" ${n && (!audio || speechSupported) ? '' : 'disabled'}><b>${name}</b><span>${n} 問</span><i>→</i></button>`).join('')}
    </div>
    <p class="hint practice-note">復習で正解すると、間違いリストから消えます。要注意のチェックは解説で外せます。</p>

    <h2 class="sec">設定</h2>
    <div class="panel">
      ${examSettingsHTML(today)}
      <label>読み上げ速度 <b id="rateV">${s.rate}</b><input id="setRate" type="range" min="0.6" max="1.2" step="0.1" value="${s.rate}"></label>
      <label class="chk"><input id="setAuto" type="checkbox" ${s.autoSpeak !== false ? 'checked' : ''}> 単語カードが出たら自動で発音する</label>
      <button class="btn" id="checkUpdate" type="button">更新を確認</button>
      <p class="hint" id="updateStatus" role="status"></p>
      <p class="hint" id="bkStatus" role="status"></p>
      <button class="btn" id="bkExport">バックアップを書き出す</button>
      <button class="btn" id="bkImport">バックアップを読み込む</button>
      <button class="btn" id="resetLearning">学習記録をリセット</button>
      <button class="btn install-guide-restore" id="restoreInstallGuide" type="button">ホーム画面への追加案内を再表示</button>
      <input type="file" id="bkFile" accept="application/json,.json" hidden>
    </div>`;

  el.querySelector('#flagList').onclick = () => showFlagged(el, data);
  const review = (items, opts) => runQuiz(el, { items: shuffle(items), ...opts, review: true, onExit: () => renderStats(el, data) });
  el.querySelector('#rvP5').onclick = () => review(wrongP5, p5Options);
  el.querySelector('#rvP1').onclick = () => review(wrongP1, p1Options);
  el.querySelector('#rvLs').onclick = () => review(wrongLs, lsOptions);
  const reviewSets = (w, opts) => runSetQuiz(el, { sets: shuffle(w.sets), onlyIds: w.ids, ...opts, review: true, onExit: () => renderStats(el, data) });
  el.querySelector('#rvP6').onclick = () => reviewSets(w6, p6Options);
  el.querySelector('#rvP7').onclick = () => reviewSets(w7, p7Options);
  el.querySelector('#rvP3').onclick = () => reviewSets(w3, p3Options);
  el.querySelector('#rvP4').onclick = () => reviewSets(w4, p4Options);
  if (presetReview) {
    el.querySelector('#rvPreset').onclick = () => {
      if (presetReview.items) {
        runQuiz(el, { items: shuffle(presetReview.items).slice(0, wrongCap), ...presetReview.opts, review: true, onExit: () => renderStats(el, data) });
      } else {
        const pickedSets = [];
        const pickedIds = new Set();
        for (const set of shuffle(presetReview.sets.sets)) {
          let added = false;
          set.questions.forEach((_, k) => {
            const id = `${set.id}-${k + 1}`;
            if (presetReview.sets.ids.has(id) && pickedIds.size < wrongCap) {
              pickedIds.add(id);
              added = true;
            }
          });
          if (added) pickedSets.push(set);
          if (pickedIds.size >= wrongCap) break;
        }
        runSetQuiz(el, { sets: pickedSets, onlyIds: pickedIds, ...presetReview.opts, review: true, onExit: () => renderStats(el, data) });
      }
    };
  }
  bindExamSettings(el, () => renderStats(el, data));
  if (options?.focusReview) {
    el.querySelector('#reviewSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  el.querySelector('#setRate').oninput = e => {
    setSettings({ rate: +e.target.value });
    el.querySelector('#rateV').textContent = e.target.value;
  };
  el.querySelector('#setAuto').onchange = e => setSettings({ autoSpeak: e.target.checked });

  function showBackupDate() {
    const last = getSettings().lastBackupDate;
    const date = typeof last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(last) && addDays(last, 0) === last ? last : '';
    const remind = !date || date <= addDays(dateStr(), -30);
    el.querySelector('#bkStatus').textContent = '最終バックアップ日　' + (date || '未保存') +
      (remind ? '　学習記録のバックアップをおすすめします。' : '');
  }
  showBackupDate();
  el.querySelector('#bkExport').onclick = () => {
    const date = dateStr();
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(exportBackup(date))], { type: 'application/json' }));
      a.download = `toeic-backup-${date}.json`;
      a.click();
      if (setSettings({ lastBackupDate: date })) showBackupDate();
      else alert('最終バックアップ日を保存できませんでした。');
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch { alert('バックアップを書き出せませんでした。'); }
  };
  el.querySelector('#bkImport').onclick = () => el.querySelector('#bkFile').click();
  el.querySelector('#bkFile').onchange = async e => {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;
    try {
      const json = await file.text();
      parseBackup(json);
      if (!confirm('今の記録を上書きして読み込みます。よろしいですか？')) return;
      restoreBackup(json);
      location.reload();
    } catch { alert('読み込めませんでした。バックアップファイルを確認してください。'); }
    finally { input.value = ''; }
  };

  el.querySelector('#resetLearning').onclick = () => {
    if (!confirm('先にバックアップを書き出すことをおすすめします。リセットの確認に進みますか？')) return;
    if (!confirm('学習記録をすべて消します。よろしいですか？')) return;
    if (resetLearning()) location.reload();
    else alert('学習記録をリセットできませんでした。');
  };
}
