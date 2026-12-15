import { load, save, update, getSettings, setSettings } from './storage.js';
import { dateStr, addDays } from './srs.js';
import { esc } from './quiz.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && addDays(value, 0) === value;
}

export function diffDays(from, to) {
  const toUtc = s => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
}

export function getExamDate() {
  const value = getSettings().examDate;
  return isValidDate(value) ? value : '';
}

export function saveExamDate(value) {
  const next = isValidDate(value) ? value : '';
  return setSettings({ examDate: next });
}

export function getPlanState() {
  const raw = load('plan', {});
  const restDays = raw.restDays && typeof raw.restDays === 'object' && !Array.isArray(raw.restDays)
    ? Object.fromEntries(Object.entries(raw.restDays).filter(([k, v]) => isValidDate(k) && v === 1))
    : {};
  const checklist = raw.checklist && typeof raw.checklist === 'object' && !Array.isArray(raw.checklist)
    ? raw.checklist
    : {};
  return { restDays, checklist };
}

export function isRestDay(today = dateStr()) {
  return getPlanState().restDays[today] === 1;
}

export function setRestDay(today, resting) {
  return update('plan', {}, current => {
    const state = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const restDays = state.restDays && typeof state.restDays === 'object' && !Array.isArray(state.restDays)
      ? { ...state.restDays } : {};
    if (resting) restDays[today] = 1;
    else delete restDays[today];
    return { ...state, restDays };
  });
}

function setChecklistItem(today, key, checked) {
  return update('plan', {}, current => {
    const state = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
    const prev = state.checklist && state.checklist.date === today ? state.checklist.items : {};
    const items = { ...(prev && typeof prev === 'object' ? prev : {}), [key]: !!checked };
    return { ...state, checklist: { date: today, items } };
  });
}

function getChecklistItems(today) {
  const { checklist } = getPlanState();
  return checklist.date === today && checklist.items && typeof checklist.items === 'object'
    ? checklist.items : {};
}

export function formatJapaneseDate(str) {
  if (!isValidDate(str)) return '';
  const [y, m, d] = str.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

// 残り日数によるフェーズ分類
export function getPhase(days) {
  if (days < 0) return { id: 'past', label: '試験終了', note: '試験おつかれさまでした。次の予定が決まったら試験日を更新できます。' };
  if (days === 0) return { id: 'today', label: '試験当日', note: 'これまでの積み重ねを信じて、落ち着いて取り組んできてください。応援しています。' };
  if (days === 1) return { id: 'eve', label: '試験前日', note: '前日は新しい問題に広げず、軽い確認だけにしてゆっくり休みましょう。' };
  if (days <= 7) return { id: 'final', label: '直前', note: '間違い復習とリスニングを中心に、本番の感覚を整えましょう。' };
  if (days <= 14) return { id: 'finish', label: '仕上げ', note: '復習を中心に、これまで解いた問題の抜け漏れを減らしましょう。' };
  if (days <= 30) return { id: 'practice', label: '実戦', note: '時間配分を意識し、週1回のハーフ模試も取り入れましょう。' };
  if (days <= 60) return { id: 'balance', label: 'バランス', note: '単語・リスニング・リーディングをバランスよく進めましょう。' };
  return { id: 'foundation', label: '基礎固め', note: '単語と Part 2・Part 5 を中心に基礎を固めましょう。' };
}

export function countdownLabel(days) {
  if (days > 1) return `試験まであと ${days} 日`;
  if (days === 1) return '試験まであと 1 日（前日）';
  if (days === 0) return '試験当日';
  return '試験日が過ぎました';
}

const EXAM_DAY_CHECKLIST = [
  ['ticket', '受験票と証明写真'],
  ['id', '本人確認書類（顔写真付き）'],
  ['pencil', 'HBの鉛筆またはシャープペンシル・消しゴム'],
  ['watch', '腕時計（音の出ないもの）'],
  ['route', '会場への行き方と集合時間の確認'],
];

function hasRecentMock(today) {
  const history = load('mock.history', []);
  if (!Array.isArray(history)) return false;
  const cutoff = addDays(today, -6); // 今日を含む直近7日間
  return history.some(item => {
    if (!item || !Number.isFinite(item.date)) return false;
    const d = dateStr(new Date(item.date));
    return d >= cutoff && d <= today;
  });
}

function dayNumber(today) {
  const [y, m, d] = today.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

// 今日の固定分量メニューを生成（前日の未完了分は繰り越さない）
export function buildDailyPlan(examDate, today = dateStr()) {
  if (!isValidDate(examDate)) return null;
  const days = diffDays(today, examDate);
  const phase = getPhase(days);
  const log = load('log', {})[today] ?? {};
  const wrongCount = Object.keys(load('wrong', {})).length;
  const reviewDone = log.review ?? 0;
  const vocabDone = log.vocab ?? 0;
  const partDone = kind => log[kind]?.[1] ?? 0;
  const even = dayNumber(today) % 2 === 0;

  const items = [];
  const newPerDay = getSettings().newPerDay;
  const vocabLimit = Number.isInteger(newPerDay) && newPerDay >= 1 && newPerDay <= 100 ? newPerDay : 10;
  const addVocab = fixed => { const target = Math.min(fixed, vocabLimit); items.push({
    id: 'vocab',
    title: `単語 ${target} 語`,
    meta: `${Math.min(vocabDone, target)} / ${target} 枚`,
    done: vocabDone >= target,
    action: { view: 'vocab', startVocab: true },
  }); };
  const addPart = (kind, label, target, unit = '問') => {
    const done = partDone(kind);
    const reading = kind === 'p5' || kind === 'p6' || kind === 'p7';
    items.push({
      id: kind,
      title: `${label} ${target}${unit}`,
      meta: `${Math.min(done, target)} / ${target} 問`,
      done: done >= target,
      action: { view: reading ? 'part5' : 'listening', part: kind === 'ls' ? 'p2' : kind, kind, count: target },
    });
  };
  const addWrong = cap => {
    if (wrongCount === 0 && reviewDone === 0) return;
    const target = Math.min(cap, Math.max(wrongCount, reviewDone));
    const done = wrongCount === 0 || reviewDone >= target;
    items.push({
      id: 'wrong',
      title: `間違い復習（最大${cap}問）`,
      meta: done ? '完了' : `${Math.min(reviewDone, target)} / ${target} 問`,
      done,
      action: { view: 'stats', focusReview: true, wrongCap: cap },
    });
  };
  const addWeeklyMock = () => {
    const done = hasRecentMock(today);
    items.push({
      id: 'mock',
      title: 'ハーフ模試（週1回）',
      meta: done ? '直近7日以内に受験済み' : '未受験',
      done,
      action: { view: 'mock' },
    });
  };

  if (phase.id === 'foundation') {
    addVocab(30);
    addPart('ls', 'Part 2（応答・会話）', 10);
    addPart('p5', 'Part 5（短文穴埋め）', 10);
    addWrong(5);
  } else if (phase.id === 'balance') {
    addVocab(25);
    addPart(even ? 'p3' : 'p4', even ? 'Part 3（2セット）' : 'Part 4（2セット）', 6);
    addPart('p5', 'Part 5（短文穴埋め）', 10);
    addPart(even ? 'p6' : 'p7', even ? 'Part 6（1セット）' : 'Part 7（1〜2セット）', 4);
    addWrong(5);
  } else if (phase.id === 'practice') {
    addVocab(20);
    addPart(even ? 'p3' : 'p4', even ? 'Part 3（2セット）' : 'Part 4（2セット）', 6);
    addPart('p7', 'Part 7（長文読解）', 8);
    addWrong(5);
    addWeeklyMock();
  } else if (phase.id === 'finish') {
    addWrong(10);
    addVocab(20);
    addPart(even ? 'p3' : 'p4', even ? 'Part 3（2セット）' : 'Part 4（2セット）', 6);
    addPart('p5', 'Part 5（短文穴埋め）', 10);
  } else if (phase.id === 'final') {
    addWrong(10);
    addPart('ls', 'Part 2（応答・会話）', 10);
    addPart('p3', 'Part 3（2セット）', 6);
    addVocab(15);
  } else if (phase.id === 'eve') {
    addVocab(10);
    addPart('ls', 'Part 2（耳慣らし）', 5);
    addWrong(5);
  }

  const completed = items.filter(item => item.done).length;
  return {
    examDate,
    days,
    phase,
    items,
    completed,
    total: items.length,
    resting: isRestDay(today),
  };
}

function dispatchOpen(detail) {
  window.dispatchEvent(new CustomEvent('qloop:open', { detail }));
}

export function renderHomePlan(container, onRefresh) {
  const today = dateStr();
  const examDate = getExamDate();

  if (!examDate) {
    container.innerHTML = `
      <section class="exam-card exam-empty" aria-label="試験日の設定">
        <div class="exam-empty-row">
          <div>
            <b>試験日を設定する（任意）</b>
            <p class="hint">試験日を入れると、残り日数と今日のおすすめを表示します。</p>
          </div>
          <button type="button" class="btn sm" id="openExamInput">設定</button>
        </div>
        <form class="exam-inline-form" id="homeExamForm" hidden>
          <label for="homeExamDate">試験日</label>
          <div class="exam-form-row">
            <input id="homeExamDate" type="date" min="${today}" required>
            <button type="submit" class="btn sm primary">保存</button>
          </div>
          <p class="hint" id="homeExamErr" role="status"></p>
        </form>
      </section>`;
    const toggle = container.querySelector('#openExamInput');
    const form = container.querySelector('#homeExamForm');
    toggle.onclick = () => {
      form.hidden = !form.hidden;
      if (!form.hidden) container.querySelector('#homeExamDate').focus();
    };
    form.onsubmit = e => {
      e.preventDefault();
      const val = container.querySelector('#homeExamDate').value;
      const err = container.querySelector('#homeExamErr');
      if (!isValidDate(val) || val < today) {
        err.textContent = '今日以降の日付を選んでください。';
        return;
      }
      if (!saveExamDate(val)) {
        err.textContent = '試験日を保存できませんでした。';
        return;
      }
      onRefresh();
    };
    return;
  }

  const plan = buildDailyPlan(examDate, today);
  const { days, phase, items, completed, total, resting } = plan;

  if (phase.id === 'past') {
    container.innerHTML = `
      <section class="exam-card" aria-label="試験日の再設定">
        <div class="exam-head">
          <span class="tag">${esc(phase.label)}</span>
          <span class="exam-date">${esc(formatJapaneseDate(examDate))}</span>
        </div>
        <h2 class="exam-count">${esc(countdownLabel(days))}</h2>
        <p class="hint">${esc(phase.note)}</p>
        <form class="exam-inline-form" id="nextExamForm">
          <label for="nextExamDate">次の試験日</label>
          <div class="exam-form-row">
            <input id="nextExamDate" type="date" min="${today}" required>
            <button type="submit" class="btn sm primary">設定する</button>
            <button type="button" class="btn sm" id="clearPastExam">削除</button>
          </div>
          <p class="hint" id="nextExamErr" role="status"></p>
        </form>
      </section>`;
    container.querySelector('#nextExamForm').onsubmit = e => {
      e.preventDefault();
      const val = container.querySelector('#nextExamDate').value;
      const err = container.querySelector('#nextExamErr');
      if (!isValidDate(val) || val < today) {
        err.textContent = '今日以降の日付を選んでください。';
        return;
      }
      if (!saveExamDate(val)) {
        err.textContent = '試験日を保存できませんでした。';
        return;
      }
      onRefresh();
    };
    container.querySelector('#clearPastExam').onclick = () => {
      if (!saveExamDate('')) {
        alert('試験日を削除できませんでした。');
        return;
      }
      onRefresh();
    };
    return;
  }

  if (phase.id === 'today') {
    const checked = getChecklistItems(today);
    container.innerHTML = `
      <section class="exam-card exam-today" aria-label="試験当日の確認">
        <div class="exam-head">
          <span class="tag subj">${esc(phase.label)}</span>
          <span class="exam-date">${esc(formatJapaneseDate(examDate))}</span>
        </div>
        <h2 class="exam-count">${esc(countdownLabel(days))}</h2>
        <p class="exam-note">${esc(phase.note)}</p>
        <h3 class="plan-sub">持ち物の確認</h3>
        <ul class="plan-checklist">${EXAM_DAY_CHECKLIST.map(([key, label]) => `
          <li><label class="chk"><input type="checkbox" data-check="${key}" ${checked[key] ? 'checked' : ''}><span>${esc(label)}</span></label></li>`).join('')}
        </ul>
      </section>`;
    container.querySelectorAll('[data-check]').forEach(input => {
      input.onchange = () => {
        if (!setChecklistItem(today, input.dataset.check, input.checked)) {
          input.checked = !input.checked;
          alert('チェック状態を保存できませんでした。');
        }
      };
    });
    return;
  }

  const pct = total ? Math.round(completed / total * 100) : 0;
  container.innerHTML = `
    <section class="exam-card" aria-label="試験カウントダウンと今日のプラン">
      <div class="exam-head">
        <span class="tag subj">${esc(phase.label)}</span>
        <span class="exam-date">${esc(formatJapaneseDate(examDate))}</span>
      </div>
      <div class="exam-top">
        <h2 class="exam-count">${esc(countdownLabel(days))}</h2>
        <button type="button" class="btn sm" id="planRestBtn" aria-pressed="${resting}">
          ${resting ? '休みを解除' : '今日は休む'}
        </button>
      </div>
      <p class="hint">${esc(resting ? '今日はお休み中です。連続日数は途切れません。未完了分は翌日に繰り越されません。' : phase.note)}</p>
      ${resting ? '' : `
        <div class="plan-prog-row">
          <span>今日やること</span>
          <b>${completed} / ${total} 完了</b>
        </div>
        <div class="prog plan-prog" aria-hidden="true"><span style="width:${pct}%"></span></div>
        <ul class="plan-items">${items.map((item, idx) => `
          <li>
            <button type="button" class="plan-item ${item.done ? 'is-done' : ''}" data-plan-idx="${idx}">
              <span class="plan-mark" aria-hidden="true">${item.done ? '✓' : '○'}</span>
              <span class="plan-body"><b>${esc(item.title)}</b><small>${esc(item.meta)}</small></span>
              <i aria-hidden="true">→</i>
            </button>
          </li>`).join('')}
        </ul>`}
    </section>`;

  container.querySelector('#planRestBtn').onclick = () => {
    if (!setRestDay(today, !resting)) {
      alert('休みの設定を保存できませんでした。');
      return;
    }
    onRefresh();
  };

  container.querySelectorAll('[data-plan-idx]').forEach(btn => {
    btn.onclick = () => {
      const item = items[Number(btn.dataset.planIdx)];
      if (!item) return;
      if (item.action.startVocab) {
        const launch = document.getElementById('vStart');
        if (launch && !launch.hidden) launch.click();
        else document.getElementById('vList')?.click();
        return;
      }
      dispatchOpen(item.action);
    };
  });
}

// 記録タブ上部のカウントダウン表示
export function statsCountdownHTML(today = dateStr()) {
  const examDate = getExamDate();
  if (!examDate) return '';
  const days = diffDays(today, examDate);
  const phase = getPhase(days);
  return `
    <div class="exam-banner">
      <div>
        <span class="tag subj">${esc(phase.label)}</span>
        <b>${esc(countdownLabel(days))}</b>
      </div>
      <small>${esc(formatJapaneseDate(examDate))}</small>
    </div>`;
}

// 記録タブ「設定」内の試験日設定フォーム
export function examSettingsHTML(today = dateStr()) {
  const examDate = getExamDate();
  return `
    <div class="exam-setting">
      <label for="setExamDate">試験日（任意）</label>
      <div class="exam-form-row">
        <input id="setExamDate" type="date" min="${today}" value="${esc(examDate)}">
        <button type="button" class="btn sm primary" id="saveExamDateBtn">保存</button>
        <button type="button" class="btn sm" id="deleteExamDateBtn" ${examDate ? '' : 'disabled'}>削除</button>
      </div>
      <p class="hint" id="examDateStatus" role="status">${examDate ? `設定中：${esc(formatJapaneseDate(examDate))}` : '未設定です。設定するとホームに残り日数と今日やることが表示されます。'}</p>
    </div>`;
}

export function bindExamSettings(el, onChanged) {
  const today = dateStr();
  const input = el.querySelector('#setExamDate');
  const status = el.querySelector('#examDateStatus');
  const saveBtn = el.querySelector('#saveExamDateBtn');
  const delBtn = el.querySelector('#deleteExamDateBtn');
  if (!input || !saveBtn || !delBtn) return;

  saveBtn.onclick = () => {
    const val = input.value;
    if (!isValidDate(val) || val < today) {
      status.textContent = '今日以降の日付を選んでください。';
      return;
    }
    if (!saveExamDate(val)) {
      status.textContent = '試験日を保存できませんでした。';
      return;
    }
    onChanged();
  };
  delBtn.onclick = () => {
    if (!saveExamDate('')) {
      status.textContent = '試験日を削除できませんでした。';
      return;
    }
    onChanged();
  };
}
