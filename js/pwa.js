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
  const dismiss = document.getElementById('dismissUpdate');
  let registration;
  let registering;
  let previous = sw.controller;
  let lastCheck = 0;
  let checking;
  let applying = false;
  let dismissed = false;
  let applyTimeout;

  const offlineStatus = document.getElementById('offlineStatus');
  const retry = document.getElementById('retryOffline');
  let slow;
  function failed() {
    clearTimeout(slow);
    offlineStatus.hidden = false;
    offlineStatus.textContent = 'オフライン用の教材を保存できませんでした。通信と端末の空き容量を確認してください。';
    retry.hidden = false;
  }
  function prepare() {
    clearTimeout(slow);
    retry.hidden = true;
    offlineStatus.hidden = false;
    slow = setTimeout(() => {
      offlineStatus.textContent = 'オフライン用の教材を準備中です。オンラインでの学習は続けられます。';
      retry.hidden = false;
    }, 12000);
    offlineStatus.textContent = 'オフライン教材を確認しています…';
    if (!sw.controller) {
      getRegistration().then(reg => {
        if (!reg.installing && !reg.waiting && !reg.active) {
          registration = null;
          return getRegistration();
        }
      }).catch(failed);
      return;
    }
    sw.controller.postMessage({ type: 'prepare-offline' });
  }
  retry.onclick = prepare;
  window.addEventListener('online', prepare);

  const offer = (force = false) => {
    if (force) dismissed = false;
    if (dismissed) return;
    notice.hidden = false;
  };
  if (dismiss) {
    dismiss.onclick = () => {
      dismissed = true;
      notice.hidden = true;
    };
  }
  function observeInstall() {
    if (!registration) return;
    const worker = registration.installing;
    if (registration.waiting && sw.controller) offer();
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'redundant' && !sw.controller) { registration = null; failed(); }
      if (worker.state === 'installed' && sw.controller) offer(true);
    });
  }

  async function getRegistration() {
    if (registration) return registration;
    registering ??= sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      registration = reg;
      reg.addEventListener('updatefound', observeInstall);
      observeInstall();
      return reg;
    }).finally(() => { registering = null; });
    return registering;
  }

  sw.addEventListener('message', event => {
    if (event.source !== sw.controller) return;
    if (event.data?.type === 'material-updated') offer();
    if (event.data?.type === 'offline-progress' && !offlineStatus.hidden) {
      offlineStatus.textContent = `オフライン用の写真を確認しています（${event.data.done} / ${event.data.total}枚）。`;
    }
    if (event.data?.type === 'offline-status') {
      clearTimeout(slow);
      if (event.data.ready) {
        offlineStatus.hidden = retry.hidden = true;
        offlineStatus.textContent = '';
      } else failed();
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
    notice.hidden = true;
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
      dismissed = false;
      notice.hidden = false;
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
      if (reg.waiting) offer(manual);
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
  prepare();
  onResume();
}
