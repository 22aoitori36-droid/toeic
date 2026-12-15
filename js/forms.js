// Googleフォームの「事前入力したリンク」から URL と entry 番号を設定する。
// カテゴリの値はフォームの選択肢と同じ表記にする。
// フォーム側のメールアドレス収集はオフにし、個人情報を必須にしない。
const sharedUrl = 'https://docs.google.com/forms/d/e/1FAIpQLSdYqcXCEFRxjru9noxOMyDx0L2_mugDTq3f3t_5PcUPRiWSUA/viewform?usp=pp_url';
const categoryField = 'entry.1177947703';

export const forms = {
  report: { url: sharedUrl, questionField: 'entry.616382819', categoryField, category: '問題文や選択肢の誤り' },
  feedback: { url: sharedUrl, categoryField, category: '改善案・やってほしいこと' },
};

export function formLink(type, id, part, prompt = '') {
  const config = forms[type];
  const link = document.createElement('a');
  link.className = 'form-link';
  link.textContent = type === 'report' ? '問題の誤りを報告' : 'ご意見・改善案を送る';
  let url;
  try { url = new URL(config.url); } catch { /* 設定前 */ }
  if (url?.protocol !== 'https:') {
    const note = document.createElement('small');
    note.className = 'hint';
    note.textContent = link.textContent + '（準備中）';
    return note;
  }
  if (config.categoryField) url.searchParams.set(config.categoryField, config.category);
  if (type === 'report' && config.questionField) {
    const chars = Array.from(prompt.replace(/\s+/gu, ' ').trim());
    const excerpt = chars.length > 50 ? chars.slice(0, 49).join('') + '…' : chars.join('');
    url.searchParams.set(config.questionField, [`Part ${part}`, id, excerpt].filter(Boolean).join(' / '));
  }
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
