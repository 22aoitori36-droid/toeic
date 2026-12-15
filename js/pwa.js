// 起動・復帰時の確認と、利用者が選んだタイミングでの切り替え。
function checkMaterials(worker) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => {
      channel.port1.close();
      reject(Error('更新確認がタイムアウトしました'));
    }, 30000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(data.ok);
    };
    worker.postMessage({ type: 'check-materials' }, [channel.port2]);
  });
}

export function initUpdates() {
  const sw = navigator.serviceWorker;
  const notice = document.getElementById('updateNotice');
  const apply = document.getElementById('applyUpdate');
  let registration;
  let previous = sw.controller;
  let lastCheck = 0;
  let checking;
  let applying = false;
  let applyTimeout;

  const offlineStatus = document.getElementById('offlineStatus');
  function prepare() {
    if (!sw.controller) return;
    offlineStatus.textContent = 'オフライン教材を確認しています…';
    sw.controller.postMessage({ type: 'prepare-offline' });
  }
  window.addEventListener('online', prepare);
  prepare();

  const offer = () => { notice.hidden = false; };
  function observeInstall() {
    const worker = registration.installing;
    if (registration.waiting && sw.controller) offer();
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && sw.controller) offer();
    });
  }

  async function getRegistration() {
    if (registration) return registration;
    const reg = await sw.register('sw.js', { updateViaCache: 'none' });
    registration = reg;
    reg.addEventListener('updatefound', observeInstall);
    observeInstall();
    return reg;
  }

  sw.addEventListener('message', event => {
    if (event.source !== sw.controller) return;
    if (event.data?.type === 'material-updated') offer();
    if (event.data?.type === 'offline-status') {
      offlineStatus.textContent = event.data.ready ? 'オフライン教材の準備ができました。'
        : 'オフライン教材の保存が完了していません。通信と空き容量を確認して、もう一度開いてください。';
    }
  });
  sw.addEventListener('controllerchange', () => {
    if (applying && sw.controller) {
      clearTimeout(applyTimeout);
      location.reload();
    } else if (previous) {
      offer();
    }
    previous = sw.controller;
    prepare();
  });

  apply.onclick = () => {
    if (applying || !notice.getClientRects().length) return;
    if (!registration?.waiting) {
      location.reload();
      return;
    }
    applying = true;
    apply.disabled = true;
    document.querySelector('main').inert = true;
    document.querySelector('.tabbar').inert = true;
    applyTimeout = setTimeout(() => {
      applying = false;
      apply.disabled = false;
      document.querySelector('main').inert = false;
      document.querySelector('.tabbar').inert = false;
      notice.querySelector('[role=status]').textContent = '切り替えをもう一度お試しください。';
    }, 10000);
    registration.waiting.postMessage({ type: 'apply-update' });
  };

  async function check(manual = false) {
    if (checking) return checking;
    if (!manual && Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    checking = (async () => {
      const reg = await getRegistration();
      if (!reg.active) return '初回の準備中です。しばらくしてから確認してください。';
      const [shell, materials] = await Promise.allSettled([reg.update(), checkMaterials(reg.active)]);
      if (reg.waiting) offer();
      if (shell.status === 'rejected' || materials.status === 'rejected' || !materials.value) {
        return '更新を確認できませんでした。通信状況を確認してください。';
      }
      if (reg.installing) return '新版を準備しています。';
      return notice.hidden ? '最新です。' : '更新の準備ができました。画面上部の「更新する」から反映できます。';
    })().finally(() => { checking = null; });
    return checking;
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('#checkUpdate');
    if (!button) return;
    button.disabled = true;
    const status = document.getElementById('updateStatus');
    status.textContent = '更新を確認しています…';
    try {
      status.textContent = await check(true);
      if (!notice.hidden) window.scrollTo(0, 0);
    }
    catch { status.textContent = '更新を確認できませんでした。'; }
    finally { button.disabled = false; }
  });
  const onResume = () => {
    if (!document.hidden) check().catch(console.warn);
  };
  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('pageshow', onResume);
  window.addEventListener('online', () => check(true).catch(console.warn));
  onResume();
}
