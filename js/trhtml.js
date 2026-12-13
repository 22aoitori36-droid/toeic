import { esc } from './quiz.js';

const LETTERS = 'ABCD';

// 解答後の「選択肢の訳」カード（設問の訳があれば先頭に付ける）。訳が無ければ空文字
export function choicesTr(q, { question } = {}) {
  const list = q.choices_ja;
  if (!Array.isArray(list) || !list.length) return '';
  return `<div class="point"><div class="pt">設問・選択肢の訳</div>
    ${question ? `<p class="tr qja">${esc(question)}</p>` : ''}
    <ul class="ctr">${list.map((t, k) => `<li${k === q.answer ? ' class="ok"' : ''}><b>${LETTERS[k]}</b>${esc(t)}</li>`).join('')}</ul></div>`;
}

// 「／」区切りの訳を、1行ずつの表示にする
export const lines = t => esc(t).split('／').map(s => `<p class="tr">${s}</p>`).join('');
