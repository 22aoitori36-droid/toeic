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

export function saveExamGoal({ examDate, targetScore }) {
  const patch = {};
  if (examDate !== undefined) patch.examDate = isValidDate(examDate) ? examDate : '';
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

export function countdownLabel(days) {
  if (days > 1) return `試験まであと ${days} 日`;
  if (days === 1) return '試験まであと 1 日（前日）';
  if (days === 0) return '試験当日';
  return '試験日が過ぎました';
}

function parseScoreInput(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: '目標スコアは10〜990の5点刻みで入力してください。' };
  const num = Number(trimmed);
  if (!isValidScore(num)) return { ok: false, error: '目標スコアは10〜990の5点刻みで入力してください。' };
  return { ok: true, value: num };
}

function validateGoalInputs(dateRaw, scoreRaw, today, allowExistingPast = '') {
  const dateVal = String(dateRaw ?? '').trim();
  if (dateVal) {
    if (!isValidDate(dateVal)) return { ok: false, error: '試験日を正しく入力してください。' };
    if (dateVal < today && dateVal !== allowExistingPast) {
      return { ok: false, error: '試験日は今日以降の日付を選んでください。' };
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
  return `
    <form class="exam-inline-form" id="${prefix}Form" novalidate>
      <div class="exam-fields">
        <div class="exam-field">
          <label for="${prefix}Date">試験日（任意）</label>
          <input id="${prefix}Date" type="date" min="${today}" value="${esc(examDate)}">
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
    container.innerHTML = `
      <section class="exam-card exam-empty" aria-label="試験日と目標スコアの設定">
        <div class="exam-empty-row">
          <div>
            <b>試験日・目標スコア（任意）</b>
            <p class="hint">設定すると、残り日数と目標スコアをいつでも確認できます。</p>
          </div>
          <button type="button" class="btn sm" id="openExamInput">設定</button>
        </div>
        <div id="homeGoalEditor" hidden>
          ${goalFormHTML('homeGoal', { examDate: '', targetScore: null, today, showDelete: false })}
        </div>
      </section>`;
    const toggle = container.querySelector('#openExamInput');
    const editor = container.querySelector('#homeGoalEditor');
    toggle.onclick = () => {
      editor.hidden = !editor.hidden;
      if (!editor.hidden) container.querySelector('#homeGoalDate').focus();
    };
    bindGoalForm(container, 'homeGoal', { examDate: '', today, onSaved: onRefresh });
    return;
  }

  const days = examDate ? diffDays(today, examDate) : null;
  const note = days === 0
    ? 'これまでの積み重ねを信じて、落ち着いて取り組んできてください。応援しています。'
    : days !== null && days < 0
      ? '試験おつかれさまでした。次の予定が決まったら「編集」から更新できます。'
      : '';

  container.innerHTML = `
    <section class="exam-card" aria-label="試験までの日程と目標スコア">
      <div class="exam-goal-head">
        <span class="tag subj">目標・日程</span>
        <button type="button" class="btn sm" id="editHomeGoal">編集</button>
      </div>
      <div class="exam-goal-metrics ${examDate && targetScore !== null ? 'two' : ''}">
        ${examDate ? `
          <div class="exam-metric">
            <span class="exam-metric-label">${days >= 0 ? formatJapaneseDate(examDate) : `${formatJapaneseDate(examDate)}（終了）`}</span>
            <strong class="exam-metric-value">${esc(countdownLabel(days))}</strong>
          </div>` : ''}
        ${targetScore !== null ? `
          <div class="exam-metric">
            <span class="exam-metric-label">目標スコア</span>
            <strong class="exam-metric-value">${targetScore}<small> 点</small></strong>
          </div>` : ''}
      </div>
      ${note ? `<p class="hint">${esc(note)}</p>` : ''}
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
  if (!examDate && targetScore === null) return '';
  const days = examDate ? diffDays(today, examDate) : null;
  return `
    <div class="exam-banner">
      ${examDate ? `
        <div class="exam-banner-item">
          <span class="tag subj">試験日</span>
          <b>${esc(countdownLabel(days))}</b>
          <small>${esc(formatJapaneseDate(examDate))}</small>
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
  const summary = [
    examDate ? `試験日：${formatJapaneseDate(examDate)}` : '',
    targetScore !== null ? `目標：${targetScore}点` : '',
  ].filter(Boolean).join('　／　');
  return `
    <div class="exam-setting">
      <h3>試験日・目標スコア</h3>
      ${goalFormHTML('statsGoal', { examDate, targetScore, today, showDelete: !!(examDate || targetScore !== null) })}
      <p class="hint">${summary ? `設定中：${esc(summary)}` : '未設定です。設定するとホームと記録画面の上部に表示されます。'}</p>
    </div>`;
}

export function bindExamSettings(el, onChanged) {
  const today = dateStr();
  const examDate = getExamDate();
  if (!el.querySelector('#statsGoalForm')) return;
  bindGoalForm(el, 'statsGoal', { examDate, today, onSaved: onChanged });
}
