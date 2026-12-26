'use strict';
if (window === window.top && window.chrome && window.chrome.webview) {
  const host = window.chrome.webview;

  // Add "手机扫码装 APK" QR share button in Windows sidebar footer
  const launch = document.createElement('button');
  launch.id = 'share';
  launch.innerHTML = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h-3zM21 13v4m-8 4h4m4-2v3"/></svg>手机扫码装 APK';
  document.querySelector('.sidefoot')?.prepend(launch);

  let timer = null;
  const modal = document.querySelector('dialog');
  const inside = document.querySelector('#inside');
  const titleEl = document.querySelector('#modalTitle');

  launch.onclick = () => {
    modal.className = 'share';
    titleEl.textContent = '手机扫码安装 APK';
    inside.innerHTML = '<p>正在生成局域网临时下载二维码…</p>';
    if (!modal.open) modal.showModal();
    host.postMessage('share');
  };
  modal.addEventListener('close', () => { clearInterval(timer); host.postMessage('stop'); });

  host.addEventListener('message', ({ data }) => {
    if (typeof data !== 'string') return;
    if (data.startsWith('httpRes:')) {
      try {
        const res = JSON.parse(data.slice(8));
        window.__f50NativeResolve?.(res.id, res.status, res.body, res.error || '');
      } catch (_) {}
      return;
    }
    if (data.startsWith('gateway:')) {
      const ip = data.slice(8).trim();
      if (ip && !window.__f50Started) {
        window.__f50Started = true;
        window.__f50Start?.(ip);
      } else if (ip) {
        window.__f50DefaultHost = ip;
      }
      return;
    }
    if (data.startsWith('netChanged:')) {
      const ip = data.slice(11).trim();
      window.__f50NetworkChanged?.(ip);
      return;
    }
    if (data.startsWith('power:')) {
      window.__f50Power?.(data.slice(6));
      return;
    }
    if (data.startsWith('share:')) {
      if (!modal.open || !modal.classList.contains('share')) return;
      const payload = data.slice(6);
      if (payload === 'error') {
        inside.innerHTML = '<p>找不到可用的局域网地址。请连接 Wi-Fi 后重试，或直接把 <b>F50-Multilink.apk</b> 传到手机安装。</p>';
        return;
      }
      const isApk = payload.endsWith('.apk');
      const qr = qrcode(0, 'M');
      qr.addData(payload);
      qr.make();
      inside.innerHTML = `<div style="text-align:center">
        <p>${isApk ? '手机与电脑连接同一 Wi-Fi（或连设备热点），<br>扫码即可直接下载安装 <b>APK 客户端</b>。' : '手机与电脑连接同一 Wi-Fi，扫码打开网页版。'}</p>
        ${qr.createSvgTag(6, 20)}
        <div id="address" style="font-size:12px;overflow-wrap:anywhere;user-select:all;margin:8px 0"></div>
        <p style="font-size:12px">临时分享，关闭弹窗即停止 · <span id="end"></span></p>
        <button data-do="close" class="primary">停止分享</button>
      </div>`;
      document.querySelector('#address').textContent = payload;
      const end = Date.now() + 300000;
      const tick = () => {
        const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (s === 0) { clearInterval(timer); modal.close(); return; }
        const el = document.querySelector('#end');
        if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} 后自动停止`;
      };
      tick();
      timer = setInterval(tick, 500);
    }
  });

  // Request detected LAN gateway IP immediately on load
  host.postMessage('detect');
}
