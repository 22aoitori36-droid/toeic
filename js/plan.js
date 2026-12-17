import { load, getSettings, setSettings } from './storage.js';
import { dateStr, addDays } from './srs.js';
import { esc } from './quiz.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && addDays(value, 0) === value;
}

export function isValidScore(value) {
  return Number.isInteger(value) && value >= 10 && value <= 990 && value % 5 === 0;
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

export function getTargetScore() {
  const value = getSettings().targetScore;
  return isValidScore(value) ? value : null;
}

export function getExamStart() {
  const value = getSettings().examStart;
  return isValidDate(value) ? value : '';
}

export function saveExamGoal({ examDate, targetScore }) {
  const patch = {};
  if (examDate !== undefined) {
    const nextDate = isValidDate(examDate) ? examDate : '';
    const prevDate = getExamDate();
    patch.examDate = nextDate;
    if (!nextDate) patch.examStart = '';
    else if (nextDate !== prevDate || !getExamStart()) patch.examStart = dateStr();
  }
  if (targetScore !== undefined) patch.targetScore = isValidScore(targetScore) ? targetScore : null;
  return setSettings(patch);
}

// 旧バージョンの休み記録が残っている場合も連続学習を壊さないよう参照だけ保持。
export function getPlanState() {
  const raw = load('plan', {});
  const restDays = raw.restDays && typeof raw.restDays === 'object' && !Array.isArray(raw.restDays)
    ? Object.fromEntries(Object.entries(raw.restDays).filter(([k, v]) => isValidDate(k) && v === 1))
    : {};
  return { restDays };
}

export function formatJapaneseDate(str) {
  if (!isValidDate(str)) return '';
  const [y, m, d] = str.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

export function maxExamDate(today = dateStr()) {
  const [y, m, d] = today.split('-').map(Number);
  const lastDay = new Date(y + 10, m, 0).getDate();
  const day = Math.min(d, lastDay);
  return `${y + 10}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function countdownLabel(days) {
  if (days > 1) return `試験まであと ${days} 日`;
  if (days === 1) return '試験まであと 1 日（前日）';
  if (days === 0) return '試験当日';
  return '試験日が過ぎています';
}

function countdownHTML(days) {
  if (days > 1) return `あと <span class="exam-days-num">${days}</span> 日`;
  if (days === 1) return `あと <span class="exam-days-num">1</span> 日<small>（前日）</small>`;
  if (days === 0) return `<span class="exam-days-num">試験当日</span>`;
  return '試験日終了';
}

export function examProgressPercent(examDate, today = dateStr()) {
  if (!isValidDate(examDate)) return 0;
  const days = diffDays(today, examDate);
  if (days <= 0) return 100;
  let start = getExamStart();
  if (!start) {
    start = today;
    setSettings({ examStart: start });
  }
  const total = diffDays(start, examDate);
  if (total <= 0) return 100;
  const elapsed = diffDays(start, today);
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
}

function parseScoreInput(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: '目標スコアは10〜990の5点刻みで入力してください。' };
  const num = Number(trimmed);
  if (!isValidScore(num)) return { ok: false, error: '目標スコアは10〜990の5点刻みで入力してください。' };
  return { ok: true, value: num };
}

function validateGoalInputs(dateRaw, scoreRaw, today, allowExisting = '') {
  const dateVal = String(dateRaw ?? '').trim();
  const maxDate = maxExamDate(today);
  if (dateVal) {
    if (!isValidDate(dateVal)) return { ok: false, error: '試験日を正しく入力してください。' };
    if (dateVal < today && dateVal !== allowExisting) {
      return { ok: false, error: '試験日は今日以降の日付を選んでください。' };
    }
    if (dateVal > maxDate && dateVal !== allowExisting) {
      return { ok: false, error: `試験日は${formatJapaneseDate(maxDate)}（10年先）までの日付を選んでください。` };
    }
  }
  const score = parseScoreInput(scoreRaw);
  if (!score.ok) return score;
  if (!dateVal && score.value === null) {
    return { ok: false, error: '試験日または目標スコアを入力してください。' };
  }
  return { ok: true, examDate: dateVal, targetScore: score.value };
}

function goalFormHTML(prefix, { examDate, targetScore, today, showDelete }) {
  const maxDate = maxExamDate(today);
  return `
    <form class="exam-inline-form" id="${prefix}Form" novalidate>
      <div class="exam-fields">
        <div class="exam-field">
          <label for="${prefix}Date">試験日（任意）</label>
          <input id="${prefix}Date" type="date" min="${today}" max="${maxDate}" value="${esc(examDate)}">
        </div>
        <div class="exam-field">
          <label for="${prefix}Score">目標スコア（任意）</label>
          <div class="score-input-wrap">
            <input id="${prefix}Score" type="number" min="10" max="990" step="5" inputmode="numeric" placeholder="例：730" value="${targetScore ?? ''}">
            <span>点</span>
          </div>
        </div>
      </div>
      <div class="exam-form-actions">
        <button type="submit" class="btn sm primary">保存</button>
        ${showDelete ? `<button type="button" class="btn sm" id="${prefix}Delete">削除</button>` : ''}
      </div>
      <p class="hint" id="${prefix}Err" role="status"></p>
    </form>`;
}

function bindGoalForm(container, prefix, { examDate, today, onSaved }) {
  const form = container.querySelector(`#${prefix}Form`);
  const dateInput = container.querySelector(`#${prefix}Date`);
  const scoreInput = container.querySelector(`#${prefix}Score`);
  const err = container.querySelector(`#${prefix}Err`);
  const delBtn = container.querySelector(`#${prefix}Delete`);

  form.onsubmit = e => {
    e.preventDefault();
    const res = validateGoalInputs(dateInput.value, scoreInput.value, today, examDate);
    if (!res.ok) {
      err.textContent = res.error;
      return;
    }
    if (!saveExamGoal({ examDate: res.examDate, targetScore: res.targetScore })) {
      err.textContent = '設定を保存できませんでした。';
      return;
    }
    onSaved();
  };

  if (delBtn) {
    delBtn.onclick = () => {
      if (!saveExamGoal({ examDate: '', targetScore: null })) {
        err.textContent = '設定を削除できませんでした。';
        return;
      }
      onSaved();
    };
  }
}

export function renderHomePlan(container, onRefresh) {
  const today = dateStr();
  const examDate = getExamDate();
  const targetScore = getTargetScore();

  if (!examDate && targetScore === null) {
    container.replaceChildren();
    return;
  }

  const days = examDate ? diffDays(today, examDate) : null;
  const pct = examDate ? examProgressPercent(examDate, today) : 0;

  container.innerHTML = `
    <section class="exam-card" aria-label="試験までの日程と目標スコア">
      <div class="exam-goal-head">
        <span class="tag subj">目標・日程</span>
        <button type="button" class="btn sm exam-edit-btn" id="editHomeGoal">編集</button>
      </div>
      <div class="exam-goal-metrics ${examDate && targetScore !== null ? 'two' : ''}">
        ${examDate ? `
          <div class="exam-metric">
            <span class="exam-metric-label">${days >= 0 ? formatJapaneseDate(examDate) : `${formatJapaneseDate(examDate)}（終了）`}</span>
            <strong class="exam-metric-value exam-days">${countdownHTML(days)}</strong>
          </div>` : ''}
        ${targetScore !== null ? `
          <div class="exam-metric">
            <span class="exam-metric-label">目標スコア</span>
            <strong class="exam-metric-value exam-score">${targetScore}<small> 点</small></strong>
          </div>` : ''}
      </div>
      ${examDate ? `<div class="exam-progress" role="progressbar" aria-label="試験日までの進捗" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>` : ''}
      <div id="homeGoalEditor" hidden>
        ${goalFormHTML('homeGoal', { examDate, targetScore, today, showDelete: true })}
      </div>
    </section>`;

  const editBtn = container.querySelector('#editHomeGoal');
  const editor = container.querySelector('#homeGoalEditor');
  editBtn.onclick = () => {
    editor.hidden = !editor.hidden;
    editBtn.textContent = editor.hidden ? '編集' : '閉じる';
  };
  bindGoalForm(container, 'homeGoal', { examDate, today, onSaved: onRefresh });
}

// 記録タブ上部の表示
export function statsCountdownHTML(today = dateStr()) {
  const examDate = getExamDate();
  const targetScore = getTargetScore();
  if (!examDate && targetScore === null) return `<div class="exam-banner"><b>試験日・目標スコア（任意）</b>
    <button class="btn sm" id="openExamSettings" aria-controls="statsSettings" aria-expanded="false">設定する</button></div>`;
  const days = examDate ? diffDays(today, examDate) : null;
  return `
    <div class="exam-banner">
      ${examDate ? `
        <div class="exam-banner-item">
          <span class="tag subj">試験日</span>
          <b>${esc(countdownLabel(days))}</b>
          <small>${esc(formatJapaneseDate(examDate))}${days < 0 ? '・設定から変更できます' : ''}</small>
        </div>` : ''}
      ${targetScore !== null ? `
        <div class="exam-banner-item">
          <span class="tag">目標</span>
          <b>${targetScore} 点</b>
        </div>` : ''}
    </div>`;
}

// 記録タブ「設定」内の設定フォーム
export function examSettingsHTML(today = dateStr()) {
  const examDate = getExamDate();
  const targetScore = getTargetScore();
  const past = examDate && diffDays(today, examDate) < 0;
  const summary = [
    examDate ? `試験日：${formatJapaneseDate(examDate)}` : '',
    targetScore !== null ? `目標：${targetScore}点` : '',
  ].filter(Boolean).join('　／　');
  return `
    <div class="exam-setting">
      <h3>試験日・目標スコア</h3>
      ${goalFormHTML('statsGoal', { examDate, targetScore, today, showDelete: !!(examDate || targetScore !== null) })}
      <p class="hint">${summary ? `設定中：${esc(summary)}（単語タブと記録タブ上部に表示されます）` : '未設定です。設定すると単語タブと記録タブ上部にカウントダウンが表示されます。'}</p>
      ${past ? '<p class="hint">試験日が過ぎています。次の予定が決まったら新しく設定してください。</p>' : ''}
    </div>`;
}

export function bindExamSettings(el, onChanged) {
  const today = dateStr();
  const examDate = getExamDate();
  if (!el.querySelector('#statsGoalForm')) return;
  bindGoalForm(el, 'statsGoal', { examDate, today, onSaved: onChanged });
}
