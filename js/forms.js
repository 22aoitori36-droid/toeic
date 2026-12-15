// Googleフォームの「事前入力したリンク」から URL と entry 番号を設定する。
// 共用フォームの場合はカテゴリを選択済みの URL をそれぞれ指定する。
// フォーム側のメールアドレス収集はオフにし、個人情報を必須にしない。
const sharedUrl = 'https://forms.gle/TxrScdxpLBu187WNA';

export const forms = {
  report: { url: sharedUrl, questionField: '', partField: '' },
  feedback: { url: sharedUrl },
};

export function formLink(type, id, part) {
  const config = forms[type];
  const link = document.createElement('a');
  link.className = 'btn sm';
  link.textContent = type === 'report' ? '問題の誤りを報告' : 'ご意見・改善案を送る';
  let url;
  try { url = new URL(config.url); } catch { /* 設定前 */ }
  if (url?.protocol !== 'https:') {
    const note = document.createElement('small');
    note.className = 'hint';
    note.textContent = link.textContent + '（準備中）';
    return note;
  }
  if (config.questionField) url.searchParams.set(config.questionField, id);
  if (config.partField) url.searchParams.set(config.partField, 'Part ' + part);
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
