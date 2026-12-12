import { getSettings, setSettings } from './storage.js';
import { renderVocab } from './vocab.js';
import { renderReading } from './reading.js';
import { renderListeningTab } from './listeningtab.js';
import { renderStats } from './stats.js';

const TITLES = { vocab: '単語', part5: 'リーディング', listening: 'リスニング', stats: '記録' };
const EYEBROWS = { vocab: 'FLASH CARDS', part5: 'READING', listening: 'LISTENING', stats: 'RECORD' };

export const data = { vocab: [], part5: [], part6: [], part7: [], part34: [], part1: [], listening: [] };

async function loadData() {
  for (const name of Object.keys(data)) {
    try {
      const res = await fetch(`data/${name}.json`);
      data[name] = await res.json();
    } catch (e) {
      console.warn('failed to load', name, e);
    }
  }
  // Part 1 の写真を先に取得しておく（Service Worker が保存し、オフラインでも表示できる）
  for (const q of data.part1) fetch(q.image).catch(() => {});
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
  document.body.classList.remove('inquiz');
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
  document.querySelectorAll('.tab').forEach(b =>
    b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.getElementById('title').innerHTML = `<em>${TITLES[name]}</em>`;
  document.getElementById('eyebrow').textContent = EYEBROWS[name];
  history.replaceState(null, '', `#${name}`);
  window.scrollTo(0, 0);
  render(name);
}

const renderers = { vocab: renderVocab, part5: renderReading, listening: renderListeningTab, stats: renderStats };

function render(name) {
  renderers[name](document.getElementById(`view-${name}`), data);
}

async function init() {
  applyTheme();
  document.getElementById('themeBtn').addEventListener('click', cycleTheme);
  document.querySelectorAll('.tab').forEach(b =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  await loadData();
  const start = location.hash.slice(1);
  showView(TITLES[start] ? start : 'vocab');
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);

init();
