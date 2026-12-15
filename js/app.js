import { initUpdates } from './pwa.js';
import { save, getSettings, setSettings, getInstallGuide, setInstallGuideDismissed } from './storage.js';
import { renderVocab } from './vocab.js';
import { renderReading } from './reading.js';
import { renderListeningTab } from './listeningtab.js';
import { renderMock } from './mock.js';
import { renderStats } from './stats.js';

const TITLES = { vocab: '単語', part5: 'リーディング', listening: 'リスニング', mock: '模試', stats: '記録' };

export const data = { vocab: [], part5: [], part6: [], part7: [], part34: [], part1: [], listening: [] };

const reading = ['part5', 'part6', 'part7'];
const listening = ['part1', 'listening', 'part34'];
const sources = { vocab: ['vocab'], part5: reading, listening, stats: [...listening, ...reading], mock: [] };
const pending = new Map();

async function loadData(name) {
  if (data[name].length) return;
  if (pending.has(name)) return pending.get(name);
  const request = (async () => {
    const url = `data/${name}.json`;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const items = await res.json();
    if (!Array.isArray(items) || !items.length) throw new Error(`${name}: データがありません`);
    data[name] = items;
  })();
  pending.set(name, request);
  try { await request; } finally { pending.delete(name); }
}

function applyTheme() {
  const t = getSettings().theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  const button = document.getElementById('themeBtn');
  const labels = { auto: '端末に合わせる', light: 'ライト', dark: 'ダーク' };
  button.title = `テーマ切替（現在：${labels[t] ?? labels.auto}）`;
  button.setAttribute('aria-label', button.title);
  button.querySelectorAll('[data-theme-icon]').forEach(icon => {
    icon.style.display = icon.dataset.themeIcon === t ? '' : 'none';
  });
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
    const dark = t === 'auto' ? meta.media.includes('dark') : t === 'dark';
    meta.content = dark ? '#0B1929' : '#F5F8FA';
  });
}

function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(getSettings().theme) + 1) % 3];
  setSettings({ theme: next });
  applyTheme();
}

let navigation = 0;
async function showView(name, options) {
  const current = ++navigation;
  const status = document.getElementById('loadStatus');
  const reload = document.getElementById('reloadApp');
  const el = document.getElementById(`view-${name}`);
  document.body.classList.remove('inquiz');
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
  document.querySelectorAll('.tab').forEach(b =>
    b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.getElementById('title').textContent = TITLES[name];
  history.replaceState(null, '', `#${name}`);
  window.scrollTo(0, 0);
  el.replaceChildren();
  status.hidden = reload.hidden = true;
  if (sources[name].some(key => !data[key].length)) {
    status.hidden = false;
    status.textContent = '読み込み中…';
    try {
      await Promise.all(sources[name].map(loadData));
    } catch (error) {
      if (current !== navigation) return;
      console.warn('failed to load study data', error);
      status.textContent = '学習データを読み込めませんでした。通信状況を確認して、再読み込みしてください。';
      reload.hidden = false;
      return;
    }
    if (current !== navigation) return;
    status.hidden = true;
  }
  renderers[name](el, data, options);
}

const renderers = { vocab: renderVocab, part5: renderReading, listening: renderListeningTab, mock: renderMock, stats: renderStats };

function initInstallGuide() {
  const ua = navigator.userAgent;
  // デスクトップ表示の iPad は Macintosh を名乗る。
  const apple = /iPhone|iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const androidChrome = /Android/i.test(ua) && /Chrome\//i.test(ua)
    && !/EdgA\/|OPR\/|SamsungBrowser\/|\bwv\b/i.test(ua);
  if (!apple && !androidChrome) return;

  const guide = document.getElementById('installGuide');
  const title = document.getElementById('installGuideTitle');
  const standalone = window.matchMedia('(display-mode: standalone)');
  const canShow = () => !standalone.matches && navigator.standalone !== true;
  title.textContent = apple ? 'iPhone・iPad の方へ' : 'Android（Chrome）の方へ';
  document.getElementById(apple ? 'installGuideApple' : 'installGuideAndroid').hidden = false;

  function renderGuide() {
    const { dismissed } = getInstallGuide();
    guide.hidden = !canShow() || dismissed;
    guide.parentElement.toggleAttribute('data-install-guide-dismissed', canShow() && dismissed);
  }

  document.getElementById('dismissInstallGuide').onclick = event => {
    event.preventDefault();
    if (!setInstallGuideDismissed(true)) {
      alert('案内の設定を保存できませんでした。');
      return;
    }
    renderGuide();
    document.getElementById('studyContent').focus();
  };
  document.getElementById('view-stats').addEventListener('click', event => {
    if (!event.target.closest('#restoreInstallGuide') || !canShow()) return;
    if (!setInstallGuideDismissed(false)) {
      alert('案内の設定を保存できませんでした。');
      return;
    }
    renderGuide();
    title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  standalone.addEventListener('change', renderGuide);
  renderGuide();
}

function init() {
  applyTheme();
  initInstallGuide();
  document.getElementById('themeBtn').addEventListener('click', cycleTheme);
  document.getElementById('reloadApp').onclick = () => location.reload();
  document.querySelector('.tabbar').removeAttribute('inert');
  document.querySelectorAll('.tab').forEach(b =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  window.addEventListener('qloop:open', event => {
    const detail = event.detail;
    if (!detail?.view || !Object.hasOwn(TITLES, detail.view)) return;
    if (detail.part) {
      save(detail.view === 'part5' ? 'ui.reading' : 'ui.listening', detail.part);
    }
    if (detail.kind && Number.isSafeInteger(detail.count) && detail.count > 0) {
      const counts = getSettings().questionCounts ?? {};
      setSettings({ questionCounts: { ...counts, [detail.kind]: detail.count } });
    }
    showView(detail.view, detail);
  });
  const start = location.hash.slice(1);
  showView(Object.hasOwn(TITLES, start) ? start : 'vocab');
}

if ('serviceWorker' in navigator) initUpdates();

init();
