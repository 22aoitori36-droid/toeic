import { getSettings, setSettings, getInstallGuide, setInstallGuideDismissed } from './storage.js';
import { renderVocab } from './vocab.js';
import { renderReading } from './reading.js';
import { renderListeningTab } from './listeningtab.js';
import { renderMock } from './mock.js';
import { renderStats } from './stats.js';

const TITLES = { vocab: '単語', part5: 'リーディング', listening: 'リスニング', mock: '模試', stats: '記録' };

export const data = { vocab: [], part5: [], part6: [], part7: [], part34: [], part1: [], listening: [] };

async function loadData() {
  const entries = await Promise.all(Object.keys(data).map(async name => {
    const res = await fetch(`data/${name}.json`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    const items = await res.json();
    // オフラインでキャッシュがない場合、Service Worker は空配列を返す。
    if (!Array.isArray(items) || items.length === 0) throw new Error(`${name}: データがありません`);
    return [name, items];
  }));
  Object.assign(data, Object.fromEntries(entries));
  // Part 1 の写真を先に取得しておく（Service Worker が保存し、オフラインでも表示できる）
  for (const q of data.part1) fetch(q.image).catch(() => {});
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

function showView(name) {
  document.body.classList.remove('inquiz');
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
  document.querySelectorAll('.tab').forEach(b =>
    b.dataset.view === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.getElementById('title').textContent = TITLES[name];
  history.replaceState(null, '', `#${name}`);
  window.scrollTo(0, 0);
  render(name);
}

const renderers = { vocab: renderVocab, part5: renderReading, listening: renderListeningTab, mock: renderMock, stats: renderStats };

function render(name) {
  renderers[name](document.getElementById(`view-${name}`), data);
}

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

async function init() {
  applyTheme();
  initInstallGuide();
  document.getElementById('themeBtn').addEventListener('click', cycleTheme);
  const status = document.getElementById('loadStatus');
  const reload = document.getElementById('reloadApp');
  reload.onclick = () => location.reload();
  try {
    await loadData();
  } catch (error) {
    console.warn('failed to load study data', error);
    status.textContent = '学習データを読み込めませんでした。通信状況を確認して、再読み込みしてください。';
    reload.hidden = false;
    return;
  }
  status.hidden = true;
  document.querySelector('.tabbar').removeAttribute('inert');
  document.querySelectorAll('.tab').forEach(b =>
    b.addEventListener('click', () => showView(b.dataset.view)));
  const start = location.hash.slice(1);
  showView(TITLES[start] ? start : 'vocab');
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);

init();
