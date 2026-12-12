import { getSettings, setSettings } from './storage.js';
import { renderVocab } from './vocab.js';
import { renderPart5 } from './part5.js';
import { renderListening } from './listening.js';
import { renderStats } from './stats.js';

const TITLES = { vocab: '単語', part5: 'Part 5', listening: 'リスニング', stats: '記録' };

export const data = { vocab: [], part5: [], listening: [] };

async function loadData() {
  for (const name of Object.keys(data)) {
    try {
      const res = await fetch(`data/${name}.json`);
      data[name] = await res.json();
    } catch (e) {
      console.warn('failed to load', name, e);
    }
  }
}

function applyTheme() {
  const t = getSettings().theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
}

function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(getSettings().theme) + 1) % 3];
  setSettings({ theme: next });
  applyTheme();
  document.getElementById('themeBtn').title = next;
}

function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  document.getElementById('title').textContent = TITLES[name];
  location.hash = name;
  render(name);
}

// 各機能の画面は後の段階でここに登録する
const renderers = { vocab: renderVocab, part5: renderPart5, listening: renderListening, stats: renderStats };
export function register(name, fn) { renderers[name] = fn; }

function render(name) {
  const el = document.getElementById(`view-${name}`);
  if (renderers[name]) { renderers[name](el, data); return; }
  el.innerHTML = `<div class="card"><p>${TITLES[name]}（準備中）</p>
    <p class="muted">データ ${name === 'stats' ? '' : data[name].length + ' 件読み込み済み'}</p></div>`;
}

async function init() {
  applyTheme();
  document.getElementById('themeBtn').addEventListener('click', cycleTheme);
  document.querySelectorAll('.tabbar button').forEach(b =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  await loadData();
  const start = location.hash.slice(1);
  showView(TITLES[start] ? start : 'vocab');
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);

init();
