import { load, save } from './storage.js';
import { esc } from './quiz.js';

// 画面上部の「Part 5 / Part 6 / Part 7」のような切替付き画面を作る共通部品
// key: 最後に開いたパートの保存キー, parts: [{ id, label, render(container, data) }]
export function renderSegmented(el, data, { key, parts, initial }) {
  const cur = parts.find(p => p.id === (initial ?? load(key, parts[0].id))) || parts[0];
  if (initial) save(key, cur.id);
  if (cur.hash) history.replaceState(null, '', `#${cur.hash}`);
  el.innerHTML = `
    <div class="seg" role="tablist">${parts.map(p =>
      `<button class="segbtn" role="tab" data-p="${esc(p.id)}" aria-selected="${p.id === cur.id}">${esc(p.label)}</button>`).join('')}</div>
    <div class="segbody"></div>`;
  el.querySelectorAll('.segbtn').forEach(b => b.onclick = () => {
    save(key, b.dataset.p);
    renderSegmented(el, data, { key, parts });
  });
  cur.render(el.querySelector('.segbody'), data);
}

export const comingSoon = name => el => {
  el.innerHTML = `<div class="empty">${esc(name)} は準備中です。</div>`;
};
