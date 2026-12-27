'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

  const PATHS = {
    vault:'M5 3h10l4 4v14H5z M9 6v4m3-4v4m3-3v3 M9 16h6',
    home: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    nodes: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
    rules: 'M4 5h9m4 0h3M4 12h3m4 0h9M4 19h10m4 0h2M15 3v4M9 10v4M16 17v4',
    subs: 'M7 18H6a4.5 4.5 0 0 1-.4-9A6.5 6.5 0 0 1 18 8a5 5 0 0 1 .4 10H17M12 11v10m-3-3 3 3 3-3',
    tests: 'M3 17a10 10 0 1 1 18 0M12 15l5-6M5 19h14M6 11l1 1M12 6v1',
    traffic: 'M4 20V10M10 20V4M16 20V8M22 20v-6',
    device: 'M3 11h18v9H3z M6 15.5h.5m3.5 0h.5M8 7q4-3 8 0M5 4q7-5 14 0',
    logs: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
    more: 'M4 12h1m6 0h2m6 0h1M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18',
    moon: 'M20 15a9 9 0 1 1-11-11 9 9 0 0 0 11 11z',
    sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10',
    phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2',
    refresh: 'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9.3 9a2.7 2.7 0 1 1 4.5 2c-1 .9-1.8 1-1.8 2.5M12 17h.01',
    bars: 'M4 19v-2m5 2v-6m5 6V9m5 10V5',
    next: 'M9 6l6 6-6 6',
    down: 'M12 4v16m-6-6 6 6 6-6',
    up: 'M12 20V4m-6 6 6-6 6 6',
    x: 'M6 6l12 12M18 6 6 18',
    check: 'M4 12l5 5L20 6',
    search: 'M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
    sort: 'M3 6h12M3 11h9M3 16h5M18 10v10m-4-4 4 4 4-4',
    pc: 'M4 4h16v12H4zM2 20h20',
    wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01',
    shield: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM9 11l2 2 4-4'
  };
  const icon = k => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[k] || ''}"/></svg>`;
  $$('i[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });

  const PAGES = {
    home: '总览', nodes: '代理节点', rules: '分流规则', subs: '订阅管理',
    tests: '网络测试', traffic: '流量统计', device: '我的设备', logs: '运行日志', more: '更多'
  };
  const MOBILE_PRIMARY = ['home', 'nodes', 'rules', 'device', 'more'];
  document.documentElement.classList.toggle('android', !!window.F50Android);
  $('nav').innerHTML = Object.entries(PAGES).map(([id, label]) => `<button data-page="${id}">${icon(id)}<span>${label}</span></button>`).join('');

  const TEST_SITES = [
    ['百度', 'baidu', 'https://www.baidu.com', '国内直连参照'],
    ['哔哩哔哩', 'bilibili', 'https://www.bilibili.com', '国内流媒体'],
    ['GitHub', 'github', 'https://github.com', '开发者平台'],
    ['Google', 'google', 'https://www.google.com/generate_204', '海外基础连通'],
    ['YouTube', 'youtube', 'https://www.youtube.com', '海外流媒体'],
    ['ChatGPT', 'chatgpt', 'https://chatgpt.com', '海外 AI 服务']
  ];

  // Only non-secret preferences are persisted.
  const store = {
    get(k, fb = '') { try { return localStorage.getItem('f50_' + k) ?? fb; } catch (_) { return fb; } },
    set(k, v) { try { localStorage.setItem('f50_' + k, String(v)); } catch (_) {} },
    del(k) { try { localStorage.removeItem('f50_' + k); } catch (_) {} }
  };

  // Remove credentials saved by older clients before any login or autofill.
  store.del('pwd');
  store.del('remember');

  function savedFavorites() {
    try {
      const list = JSON.parse(store.get('favs','[]'));
      if (Array.isArray(list)) return new Set(list);
    } catch (_) {}
    return new Set();
  }

  // App state
  const app = {
    page: 'home',
    pollMode: store.get('poll', window.innerWidth <= 760 ? 'eco' : 'realtime'),
    suspended: false,
    sysinfo: null,
    cell: null,
    pw: null,
    traffic: null,
    lock: null,
    pwLog: '',
    logTab: 'ops',
    opsLog: [],
    lastRate: null,
    series: Array.from({ length: 40 }, () => ({ down: 0, up: 0 })),
    // Node view state
    nodeFilter: '',
    nodeSearch: '',
    nodeSort: 'default', region: '', rawPw:null,
    nodeLimit: 60,
    latencies: new Map(), // id -> { ms: number|null, kind: 'tcp'|'url', busy?: boolean }
    favorites: savedFavorites(),
    pinging: false,
    pingAbort: false,
    pingDone: 0,
    pingTotal: 0,
    // Diagnostics
    siteChecks: {},
    siteTesting: false,
    // Traffic day selection
    dayIdx: -1,
    // Action lock
    busy: false,
    connecting: false,
    // Timestamps & stability state
    ts: { sys: 0, cell: 0, pw: 0, traffic: 0, lock: 0 },
    epoch: 0,
    failStreak: 0
  };

  function getRecentDevices() {
    try {
      const list = JSON.parse(store.get('recent_devices', '[]'));
      return Array.isArray(list) ? list.filter(x => x && x.host) : [];
    } catch (_) { return []; }
  }
  function saveRecentDevice(host, user, name) {
    const clean = getRecentDevices().filter(x => x.host !== host);
    clean.unshift({ host, user: user || 'root', name: name || 'OpenWrt' });
    store.set('recent_devices', JSON.stringify(clean.slice(0, 6)));
  }

  const modal = $('dialog'), inside = $('#inside');
  let toastTimer = null;
  function toast(msg) {
    const el = $('.toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }
  function openModal(title, html, cls = '') {
    modal.className = cls;
    $('#modalTitle').textContent = title;
    inside.innerHTML = html;
    if (!modal.open) modal.showModal();
    modal.scrollTop=0;
  }
  modal.onclose = () => { if (modal.open) return; inside.replaceChildren(); modal.className = ''; };
  modal.onclick = e => {
    if (e.target === modal && e.clientX !== 0) {
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    }
  };

  function logOp(type, text) {
    const t = new Date().toTimeString().slice(0, 8);
    app.opsLog.unshift({ time: t, type, text });
    if (app.opsLog.length > 120) app.opsLog.pop();
    if (app.page === 'logs' && app.logTab === 'ops') renderLogs();
  }

  // Formatting helpers
  function fmtBytes(b) {
    const n = Number(b) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(0) + ' KB';
    return n + ' B';
  }
  function fmtUptime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d} 天 ${h} 时`;
    if (h > 0) return `${h} 时 ${m} 分`;
    return `${m} 分钟`;
  }
  function fmtSpeed(mbps) {
    if (mbps >= 1) return [mbps.toFixed(1), 'Mbps'];
    const kbps = mbps * 1000;
    if (kbps >= 10) return [kbps.toFixed(0), 'Kbps'];
    return [mbps.toFixed(2), 'Mbps'];
  }
  function msClass(ms) {
    if (ms == null) return 'slow';
    if (ms < 160) return 'fast';
    if (ms < 400) return 'mid';
    return 'slow';
  }
  function pairs(obj) {
    return Object.entries(obj).map(([k, v]) => `<div class="pair"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  }
  function mergedClients() {
    const info = app.sysinfo;
    if (!info) return [];
    const map = new Map();
    for (const c of (info.lan?.list || [])) {
      const mac = String(c.mac || '').toLowerCase();
      map.set(mac || c.ip, {
        host: c.host && c.host !== '*' ? c.host : (c.ip || '未知设备'),
        ip: c.ip || '--',
        mac: mac || '--',
        via: /usb/i.test(c.host || '') ? 'USB' : 'LAN / Wi-Fi',
        left: c.left
      });
    }
    for (const w of (info.wifi?.clients || [])) {
      const mac = String(w.mac || w.addr || '').toLowerCase();
      if (mac && map.has(mac)) {
        map.get(mac).via = 'Wi-Fi · ' + (info.wifi?.band === '5g' ? '5 GHz' : '2.4 GHz');
      } else if (mac) {
        map.set(mac, {
          host: w.host || w.name || mac,
          ip: w.ip || '--',
          mac,
          via: 'Wi-Fi · ' + (info.wifi?.band === '5g' ? '5 GHz' : '2.4 GHz')
        });
      }
    }
    return [...map.values()];
  }

  const sessionNames = new Map();
  const nameKey = c => 'alias_' + F50API.state.host + '_' + c.mac;
  const clientName = c => sessionNames.get(nameKey(c)) ?? store.get(nameKey(c));
  function clientRows(clients) {
    return clients.map(c => `<button class="clientRow" data-client="${esc(c.mac)}" data-ip="${esc(c.ip)}">
      <span class="clientIcon">${icon(c.via === 'USB' ? 'pc' : 'wifi')}</span>
      <span class="clientName"><b>${esc(clientName(c) || c.host)}</b>${c.ip !== c.host || clientName(c) ? `<small>${esc(c.ip)}</small>` : ''}</span>
      <small>${esc(c.via)}${icon('next')}</small>
    </button>`).join('');
  }

  function clientDetail(c) {
    const canName = c.mac !== '--';
    openModal('设备详情', pairs({'设备名':c.host, 'IP 地址':c.ip, 'MAC 地址':c.mac, '连接方式':c.via}) +
      (canName ? `<form id="aliasForm">
        <label>本机备注<input name="alias" type="text" maxlength="32" autocomplete="off" value="${esc(clientName(c))}" placeholder="例如：我的平板"></label>
        <small>仅在本机显示，留空可恢复原名。设备更换 MAC 后需重新备注。</small>
        <button class="primary">保存备注</button>
      </form>` : '<p>没有读到 MAC 地址，暂时无法备注。</p>'));
    if (!canName) return;
    $('#aliasForm').onsubmit = e => {
      e.preventDefault();
      const value = e.target.elements.alias.value.trim();
      const key = nameKey(c);
      sessionNames.set(key,value);
      if (value) store.set(key,value); else store.del(key);
      modal.close();
      if (app.page === 'device') renderDevice();
      toast(store.get(key) === value ? (value ? '已保存本机备注' : '已恢复原名') : '本次打开期间有效');
    };
  }

  // Theme management (syncs with Android status bar too!)
  function applyTheme(dark) {
    document.documentElement.classList.toggle('dark', dark);
    const btn = $('[data-do=theme]');
    if (btn) btn.innerHTML = icon(dark ? 'sun' : 'moon');
    const meta = $('meta[name=theme-color]');
    if (meta) meta.content = dark ? '#0e1720' : '#f4f7f9';
    store.set('dark', dark ? '1' : '0');
    try { window.F50Android?.setTheme?.(dark); } catch (_) {}
  }
  if (store.get('dark', '') === '1') applyTheme(true);

  // Connection pill updater
  function updateConnUI(status, text) {
    const btn = $('#connBtn');
    btn.className = 'connPill ' + (status || '');
    $('#connLabel').textContent = text;
    $('#connHost').textContent = F50API.state.connected ? '· ' + F50API.state.host : '';
  }

  // Differential leaf updates for Hero & Speed Chart (zero full-page innerHTML churn!)
  let chartRaf = 0;
  function renderChart() {
    if (chartRaf) return;
    chartRaf = requestAnimationFrame(() => {
      chartRaf = 0;
      const vals = app.series;
      const latest = vals[vals.length - 1] || { down: 0, up: 0 };
      const [dv, du] = fmtSpeed(latest.down);
      const [uv, uu] = fmtSpeed(latest.up);
      $('#down').textContent = dv;
      $('#downUnit').textContent = du;
      $('#up').textContent = uv;
      $('#upUnit').textContent = uu;

      let peak = 0;
      for (const p of vals) {
        if (p.down > peak) peak = p.down;
        if (p.up > peak) peak = p.up;
      }
      const scaleMax = Math.max(0.1,Math.ceil(peak * 1.18 * 10) / 10);
      $('#scaleMax').textContent = app.hasRate ? '峰值 ' + fmtSpeed(peak).join(' ') : '峰值 --';

      const dx = 500 / (vals.length - 1);
      const makePath = key => {
        const y = i => (102 - Math.min(1, vals[i][key] / scaleMax) * 95).toFixed(1);
        let d = 'M0 ' + y(0);
        for (let i = 1; i < vals.length; i++) {
          const cx = (dx * (i - 0.5)).toFixed(1);
          d += ` C${cx} ${y(i - 1)} ${cx} ${y(i)} ${(dx * i).toFixed(1)} ${y(i)}`;
        }
        return d;
      };
      const dl = makePath('down');
      $('#dline').setAttribute('d', dl);
      $('#area').setAttribute('d', dl + 'V105H0Z');
      $('#uline').setAttribute('d', makePath('up'));

      $$('[data-poll]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.poll === app.pollMode)));
      const nowTxt = !F50API.state.connected ? '未连接' : (app.pollMode === 'paused' ? '已暂停' : (app.pollMode === 'eco' ? '每 5 秒' : '每 2 秒'));
      $('#now').textContent = nowTxt;
    });
  }

  function renderHeroAndHomeSummary() {
    const info = app.sysinfo, cell = app.cell;
    const online = $('#heroOnline');
    const isGeneric = !!(info && info.generic);
    const modelName = info?.deviceName || F50API.state.deviceName || 'OpenWrt CPE';
    const modelEl = $('#heroModel');
    if (modelEl) modelEl.textContent = modelName;

    if (F50API.state.connected && info) {
      online.classList.remove('off');
      $('#heroState').textContent = `OpenWrt · 已运行 ${fmtUptime(info.uptime)}`;
      $('#clientNum').textContent = String(mergedClients().length);

      if (isGeneric) {
        const memTot = Math.round((info.mem?.total_kb || 0) / 1024);
        const memAvail = Math.round((info.mem?.avail_kb || 0) / 1024);
        const memPct = memTot ? Math.round((memTot - memAvail) * 100 / memTot) : 0;
        $('#stat1Lbl').textContent = '内存占用';
        $('#db').textContent = memTot ? String(memPct) : '--';
        $('#stat1Unit').textContent = '%';
        $('#stat2Lbl').textContent = 'WAN 状态';
        $('#temp').textContent = info.wan?.up ? '在线' : '离线';
        $('#stat2Unit').textContent = '';
        $('#heroRat').textContent = info.fw || 'OpenWrt';
        $('#heroBand').textContent = info.wan?.ip4 || '通用路由模式';
        $('#heroOp').textContent = info.wifi?.ssid && info.wifi.ssid !== '--' ? 'Wi-Fi ' + info.wifi.ssid : 'LAN';
      } else {
        $('#stat1Lbl').textContent = '信号 RSRP';
        $('#stat1Unit').textContent = 'dBm';
        $('#stat2Lbl').textContent = '芯片温度';
        $('#stat2Unit').textContent = '°C';
        const hottest = info.temps?.soc ?? info.temps?.hottest ?? info.temps?.modem;
        $('#temp').textContent = hottest != null ? Number(hottest).toFixed(1) : '--';
      }

      const tr = info.traffic;
      const trCard = $('#homeTrafficCard');
      if (trCard) trCard.hidden = isGeneric && (!tr || !tr.available);
      if (tr && tr.available) {
        const monthUsed = tr.cycle_used ?? tr.month_used ?? 0;
        const todayUsed = tr.today_used ?? 0;
        const limitBytes = tr.monthly_limit || 0;
        if (limitBytes > 0) {
          const pct = Math.min(100, Math.round(monthUsed * 100 / limitBytes));
          const over = monthUsed > limitBytes;
          $('#homeUsage').innerHTML = `<span><b>${fmtBytes(monthUsed)}</b> / ${fmtBytes(limitBytes)}</span><span>今日 ${fmtBytes(todayUsed)}</span>`;
          $('#homeTrack').style.width = pct + '%';
          $('#homeTrack').classList.toggle('over', over);
        } else {
          $('#homeUsage').innerHTML = `<span>本月 <b>${fmtBytes(monthUsed)}</b></span><span>今日 ${fmtBytes(todayUsed)} · 未设限额</span>`;
          $('#homeTrack').style.width = '0%';
          $('#homeTrack').classList.remove('over');
        }
      }
    } else {
      online.classList.add('off');
      $('#heroState').textContent = '未连接设备 · 点击右上角登录';
    }
    if (cell) {
      $('#heroRat').textContent = cell.rat;
      $('#heroBand').textContent = cell.band + (cell.bw && cell.bw !== '--' ? ' · ' + cell.bw : '');
      $('#heroOp').textContent = cell.operator;
      $('#db').textContent = cell.rsrp != null ? cell.rsrp.toFixed(1) : '--';
    }
    renderQuickTiles();
  }

  function renderProxyCard() {
    const pw = app.pw;
    const sw = $('#pwSwitch'), pill = $('#corePill'), st = $('#status'), picked = $('#pickedBtn');
    if (!pw) {
      picked.innerHTML = '<span class="nodetext"><b>未读取节点</b><small>请检查设备连接</small></span>';
      sw.setAttribute('aria-checked', 'false');
      sw.disabled = true;
      pill.className = 'pill muted';
      pill.textContent = F50API.state.connected ? '读取中' : '未连接';
      st.textContent = '连接设备后可直接控制 PassWall 2';
      $$('[data-mode]').forEach(b => { b.setAttribute('aria-pressed', 'false'); b.disabled = true; });
      return;
    }
    if (pw.pwInstalled === false) {
      picked.innerHTML = '<span class="region gl">--</span><span class="nodetext"><b>未安装 PassWall 2</b><small>当前设备仍可使用状态监控、热点控制与随身空间</small></span>';
      sw.setAttribute('aria-checked', 'false');
      sw.disabled = true;
      pill.className = 'pill muted';
      pill.textContent = '未安装';
      st.textContent = '此 OpenWrt 设备未检测到 PassWall 2 插件';
      $$('[data-mode]').forEach(b => { b.setAttribute('aria-pressed', 'false'); b.disabled = true; });
      return;
    }
    sw.disabled = app.busy;
    sw.setAttribute('aria-checked', String(pw.enabled));
    if (app.busy) {
      pill.className = 'pill warn';
      pill.textContent = '应用中…';
    } else if (pw.enabled && pw.running) {
      pill.className = 'pill ok';
      pill.textContent = '运行中';
    } else if (pw.enabled) {
      pill.className = 'pill warn';
      pill.textContent = '启动中';
    } else {
      pill.className = 'pill muted';
      pill.textContent = '已关闭';
    }

    const modeDesc = pw.mode === 'rule'
      ? '智能分流 · 国内直连，海外经所选节点'
      : pw.mode === 'all'
        ? '全局代理 · 所有连接经所选节点'
        : '已关闭 · 当前全部直连';
    st.innerHTML = pw.enabled ? `<span class="live">${esc(modeDesc)}</span>` : esc(modeDesc);

    const active = pw.nodeMap.get(pw.activeNodeId);
    if (pw.foreign) st.textContent=pw.enabled?'当前出口未改变，请应用本组分流':'代理已关闭，请选择本组节点';
    if (active) {
      const lat = app.latencies.get(active.id);
      const msHtml = lat
        ? `<span class="ms ${msClass(lat.ms)}">${lat.ms != null ? lat.ms + ' ms' : '超时'}</span>`
        : '';
      picked.innerHTML = `<span class="region ${esc(active.code)}">${esc(active.code.toUpperCase())}</span>
        <span class="nodetext"><b>${esc(active.name)}</b><small>${esc(active.groupLabel)} · ${esc(active.protocol || active.engine)}</small></span>
        ${msHtml}${icon('next')}`;
    } else {
      picked.innerHTML = `<span class="region gl">--</span><span class="nodetext"><b>未选择节点</b><small>点此从 ${pw.nodes.length} 个节点中挑选</small></span>${icon('next')}`;
    }

    $$('[data-mode]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === pw.mode));
      b.disabled = app.busy;
    });
  }

  function renderQuickTiles() {
    const pw = app.pw, info = app.sysinfo;
    const subHint = pw ? `${pw.nodes.length} 个节点` : '等待读取';
    const subMain = pw && pw.subscriptions[0] ? pw.subscriptions.map(s => s.displayName).join(' / ') : 'PassWall 2';
    const connMain = info && info.conns != null ? `${info.conns} 连接` : '--';
    const connHint = info?.wan?.up ? `WAN ${info.wan.ip4 || '在线'}` : '等待 WAN 状态';
    const testedCnt = Object.keys(app.siteChecks).length;
    const testMain = testedCnt ? `${testedCnt} / ${TEST_SITES.length} 已测` : '实时测通';
    const testHint = pw?.enabled ? '检测 F50 代理出口' : '检测 F50 直连出口';

    const items = [
      ['subs', '订阅与节点', subMain, subHint],
      ['device', '路由与连接', connMain, connHint],
      ['tests', '连通性诊断', testMain, testHint]
    ];
    $('#quick').innerHTML = items.map(([pg, label, title, hint]) =>
      `<button class="card" data-page="${pg}"><span class="tile">${icon(pg)}</span><span><small>${esc(label)}</small><b>${esc(title)}</b><small>${esc(hint)}</small></span>${icon('next')}</button>`
    ).join('');
  }

  // Nodes view (chunked rendering for silky 60/120fps scrolling across 330+ nodes)
  function filteredNodes() {
    if (!app.pw) return [];
    const q = app.nodeSearch.trim().toLowerCase();
    let list = app.pw.nodes.filter(n => {
      if (app.nodeFilter === 'fav' && !app.favorites.has(n.id)) return false;
      if (app.nodeFilter === 'ok') {
        const l = app.latencies.get(n.id);
        if (!l || l.ms == null) return false;
      } else if (app.nodeFilter && app.nodeFilter !== 'fav' && n.group !== app.nodeFilter) {
        return false;
      }
      if (q && !(n.name.toLowerCase().includes(q) || n.groupLabel.toLowerCase().includes(q) || n.protocol.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });
    if (app.region) list = list.filter(n=>n.code===app.region);
    return NodeTools.sort(list,app.latencies,app.nodeSort);
  }

  $('#sortBtn').onchange = e => {app.nodeSort=e.target.value;app.nodeLimit=60;renderNodes();};
  $('#regionSelect').onchange = e => {app.region=e.target.value;app.nodeLimit=60;renderNodes();};
  function renderNodes() {
    const pw = app.pw;
    $('#sortBtn').value = app.nodeSort;
    $('#regionSelect').hidden = !pw;
    if (pw) {
      const areas = NodeTools.regions(pw.nodes);
      if (!areas.some(a=>a.code===app.region)) app.region='';
      $('#regionSelect').innerHTML = '<option value="">全部地区 · '+areas.length+'</option>'+areas.map(a=>
        `<option value="${esc(a.code)}">${esc(a.label)} · ${a.count}</option>`).join('');
      $('#regionSelect').value = app.region;
    }
    if (!pw) {
      $('#nodeCount').textContent = '0 个';
      $('#nodeFilters').innerHTML = '';
      $('#nodeList').innerHTML = '<p class="empty">连接 F50 后即可查看 PassWall 2 节点。</p>';
      $('#nodeMoreBtn').hidden = true;
      return;
    }

    const filterDefs = [['', `全部 ${pw.nodes.length}`]];
    filterDefs.push(['fav', `★ 收藏 ${pw.nodes.filter(n => app.favorites.has(n.id)).length}`]);
    filterDefs.push(['ok', '已测通']);
    $('#nodeFilters').innerHTML = filterDefs.map(([val, lbl]) =>
      `<button data-nfilter="${esc(val)}" aria-pressed="${app.nodeFilter === val}">${esc(lbl)}</button>`
    ).join('');

    const list = filteredNodes();
    $('#nodeCount').textContent = `${list.length} 个`;
    const pb = $('#pingAllBtn');
    pb.textContent = app.pinging ? `停止测速 (${app.pingDone}/${app.pingTotal})` : `批量测延迟 · ${list.length}`;
    pb.classList.toggle('danger', app.pinging);

    const visible = list.slice(0, app.nodeLimit);
    if (!visible.length) {
      $('#nodeList').innerHTML = `<p class="empty">${app.nodeFilter === 'fav' && !app.nodeSearch ? '点节点右侧星标即可收藏。<br><button class="accent" data-nfilter="">查看全部节点</button>' : '没有匹配的节点，试试换个关键词。'}</p>`;
    } else {
      $('#nodeList').innerHTML = visible.map(n => {
        const active = pw.activeNodeId === n.id;
        const lat = app.latencies.get(n.id);
        const msTxt = lat?.busy ? '测速…' : (lat ? (lat.ms != null ? lat.ms + ' ms' : '超时') : '测速');
        const msCls = lat?.busy ? '' : (lat ? msClass(lat.ms) : '');
        const fav = app.favorites.has(n.id);
        return `<div class="nodeItem">
          <button class="pick" data-picknode="${esc(n.id)}" aria-pressed="${active}">
            <span class="region ${esc(n.code)}">${esc(n.code.toUpperCase())}</span>
            <span class="nodetext"><b>${esc(n.name)}</b><small>${esc(n.groupLabel)} · ${esc(n.protocol || n.engine)}</small></span>
            <span class="ms ${msCls}" data-urltest="${esc(n.id)}" title="点击做真实 URL 连通测速">${msTxt}</span>
            <span class="radio ${active ? 'selected' : ''}">${active ? icon('check') : ''}</span>
          </button>
          <button class="star" data-fav="${esc(n.id)}" aria-label="收藏" aria-pressed="${fav}">${fav ? '★' : '☆'}</button>
        </div>`;
      }).join('');
    }
    const moreBtn = $('#nodeMoreBtn');
    moreBtn.hidden = list.length <= app.nodeLimit;
    if (!moreBtn.hidden) moreBtn.textContent = `再显示 60 个（剩余 ${list.length - app.nodeLimit} 个）`;
  }

  function updateNodeBadge(id) {
    const el = document.querySelector(`[data-urltest="${CSS.escape(id)}"]`);
    if (!el) return;
    const lat = app.latencies.get(id);
    if (!lat) return;
    el.textContent = lat.busy ? '测速…' : (lat.ms != null ? lat.ms + ' ms' : '超时');
    el.className = 'ms ' + (lat.busy ? '' : msClass(lat.ms));
  }

  // Bounded-concurrency TCPing batch (4 workers — fast & never overloads F50!)
  async function runBatchPing() {
    if (app.pinging) {
      app.pingAbort = true;
      return;
    }
    if (!F50API.state.connected || !app.pw) { toast('请先连接 F50'); return; }
    const epoch = app.epoch;
    const queue = filteredNodes();
    if (!queue.length) return;
    app.pinging = true;
    app.pingAbort = false;
    app.pingDone = 0;
    app.pingTotal = queue.length;
    renderNodes();

    let idx = 0;
    const worker = async () => {
      while (epoch === app.epoch && !app.pingAbort) {
        const i = idx++;
        if (i >= queue.length) break;
        const n = queue[i];
        app.latencies.set(n.id, { ms: null, kind: 'tcp', busy: true });
        updateNodeBadge(n.id);
        try {
          const ms = await F50API.tcpingNode(n);
          if (epoch !== app.epoch) return;
          app.latencies.set(n.id, { ms, kind: 'tcp', busy: false });
        } catch (_) {
          if (epoch !== app.epoch) return;
          app.latencies.set(n.id, { ms: null, kind: 'tcp', busy: false });
        }
        app.pingDone++;
        updateNodeBadge(n.id);
        const pb = $('#pingAllBtn');
        if (pb) pb.textContent = `停止测速 (${app.pingDone}/${app.pingTotal})`;
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (epoch !== app.epoch) return;
    app.pinging = false;
    const okCount = queue.filter(n => app.latencies.get(n.id)?.ms != null).length;
    logOp('测速', `TCP 测速完成：${okCount} / ${app.pingDone} 个节点可达`);
    toast(`测速完成 · ${okCount} 个可达`);
    renderNodes();
    renderProxyCard();
  }

  async function runSingleUrlTest(nodeId) {
    const epoch = app.epoch;
    if (!F50API.state.connected || !app.pw?.nodeMap.has(nodeId)) return;
    app.latencies.set(nodeId, { ms: null, kind: 'url', busy: true });
    updateNodeBadge(nodeId);
    try {
      const ms = await F50API.urltestNode(nodeId);
      if (epoch !== app.epoch) return;
      app.latencies.set(nodeId, { ms, kind: 'url', busy: false });
      toast(ms != null ? `真实连通延迟 ${ms} ms` : '节点连通超时');
    } catch (e) {
      if (epoch !== app.epoch) return;
      app.latencies.set(nodeId, { ms: null, kind: 'url', busy: false });
      toast('测速失败：' + e.message);
    }
    updateNodeBadge(nodeId);
    if (app.page==='nodes') renderNodes();
    renderProxyCard();
  }

  const providerKey = () => 'provider_' + F50API.state.host;
  const drafts = new Map();
  function prefs(pw) {
    const key = providerKey()+'_'+pw.policy.key+'_'+pw.sub.id;
    if (!drafts.has(key)) {
      let saved;
      try { saved = JSON.parse(store.get(key,'{}')); } catch (_) {}
      drafts.set(key,new Map(Object.entries(saved || {})));
    }
    const data = drafts.get(key);
    const values = {};
    const route = pw.routes?.get(pw.policy.key);
    const preferred = pw.nodeMap.get(pw.activeNodeId) || pw.nodeMap.get(route?.default_node) || pw.nodes[0];
    for (const g of pw.policy.groups) {
      const ruleIndex = pw.policy.rules.findIndex(r=>r.target===g.name);
      const previous = route?.[pw.policy.key+'R'+String(ruleIndex).padStart(2,'0')];
      const saved = data.get(g.name) ?? (previous && previous!==route.default_node ? previous : null);
      const fallback = g.first === 'node' ? preferred?.id || '' : g.first;
      values[g.name] = g.opts.includes(saved) || Routing.allowed(g,pw.nodeMap.get(saved)) ? saved : fallback;
    }
    return {values, set(name,id) {
      data.set(name,id);
      store.set(key,JSON.stringify(Object.fromEntries(data)));
    }};
  }

  function bindScope(raw, requested) {
    app.rawPw = raw;
    const pw = app.pw = Routing.scope(raw,requested);
    if (pw.sub) {
      app.scopeId=pw.sub.id;
      store.set(providerKey(),pw.sub.id);
    }
    renderScope();
  }
  function renderScope() {
    const bar = $('#scopeBar'), pw = app.pw;
    bar.hidden = !pw?.sub || !['home','nodes','rules','subs','tests'].includes(app.page);
    if (bar.hidden) return;
    const status = !pw.enabled ? '代理已关闭' : pw.foreign ? '当前出口在另一订阅' :
      pw.installed ? '本组分流已启用' : pw.activeNodeId ? '当前出口' : '未选本组节点';
    bar.innerHTML = `<div class="mode" role="group" aria-label="订阅总开关">${app.rawPw.subscriptions.map(s=>
      `<button data-provider="${esc(s.id)}" aria-pressed="${pw.sub.id===s.id}" ${app.busy?'disabled':''}>${esc(s.displayName)} <small>${s.count}</small></button>`).join('')}</div>
      <small>${pw.duplicate?'订阅标识重复，已隔离':status}</small>`;
  }
  function switchProvider(id) {
    if (app.busy || !app.rawPw.subscriptions.some(s=>s.id===id) || id===app.pw.sub?.id) return;
    if (app.pinging || app.siteTesting) { toast('请先结束测速'); return; }
    clearTimeout(searchTimer);
    app.nodeFilter = app.nodeSearch = app.region = $('#nodeSearch').value = '';
    app.nodeLimit = 60;
    app.siteChecks = {};
    bindScope(app.rawPw,id);
    renderProxyCard();
    renderQuickTiles();
    drawCurrentPage();
    toast('已切换列表 · 点击节点或应用分流后改变出口');
  }

  function renderPolicy(pw) {
    const p = pw.policy, {values} = prefs(pw);
    const desc = {DIRECT:'直连',REJECT:'屏蔽'};
    const options = pool => pw.nodes.filter(n=>Routing.allowed({pool},n)).map(n =>
      `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
    const pools = {all:options('all'),'hk-tw':options('hk-tw')};
    const rows = p.groups.map((g,i)=>{
      const groupRules = p.rules.filter(r=>r.target===g.name);
      const count = groupRules.reduce((sum,r)=>sum+r.items.length,0) + Number(p.fallback===g.name);
      const links = g.opts.map(x=>`<option value="${esc(x)}">${esc(desc[x] || x)}</option>`).join('');
      return `<div class="ruleRow">
        <div class="ruleInfo"><b>${esc(g.name)}</b>
        ${count?`<button data-detail="${i}">查看 ${count} 条匹配项 ${icon('next')}</button>`:''}
        ${g.type==='url-test'?'<button data-do="bestGroup">使用当前订阅实测最快节点</button>':''}
        </div><select data-policy="${i}" aria-label="${esc(g.name)}" ${app.busy||!g.pool&&g.opts.length===1?'disabled':''}>${links}${pools[g.pool]||''}</select>
      </div>`;
    }).join('');
    const skipped = Object.entries(p.skip || {}).map(([type,n])=>n+' 条'+(type==='PROCESS-NAME'?'进程名':'地理库')+'规则').join('、');
    $('#rules').innerHTML = `<article>
      <div class="spread"><h3>${esc(pw.sub.displayName)} · 策略组</h3><span class="pill muted">${p.groups.length} 组</span></div>
      <p class="hint">按当前订阅独立编译写入 PassWall 2 分流配置，原有路由器分流保留。选择会暂存，点击下方按钮确认后生效。${skipped?'已跳过 '+skipped+'。':''}</p>
      <div class="policyActions"><button class="accent" data-do="applyGroups" ${app.busy||!pw.nodes.length?'disabled':''}>${app.busy?'正在应用…':'应用到路由器'}</button><small id="draftState"></small></div>
    </article><article>${rows}</article>`;
    $$('[data-policy]').forEach(el=>el.value=values[p.groups[el.dataset.policy].name]);
    showDraft(pw);
  }
  function showDraft(pw) {
    const el = $('#draftState');
    if (!el) return;
    try {
      const plan = Routing.compile(pw,prefs(pw).values);
      const same = pw.installed && pw.enabled && Object.entries(plan.route).every(([k,v])=>pw.rulenode[k]===v);
      el.textContent = same ? '与路由器配置一致' : '待应用';
    } catch (e) { el.textContent = e.message; }
  }
  function applyGroups() {
    const pw=app.pw;
    let plan;
    try { plan = Routing.compile(pw,prefs(pw).values); }
    catch(e) { toast(e.message);return; }
    openModal('应用 '+pw.sub.displayName+' 分流？',`
      <p>将向 F50 写入本订阅的独立规则，并开启智能分流。原有订阅和分流配置保留。切换时网络可能短暂中断。</p>
      <p>默认出口 · ${esc(pw.nodeMap.get(plan.route.default_node)?.name || (plan.route.default_node==='_direct'?'直连':'屏蔽'))}</p>
      <button class="primary" id="applyNow">确认应用</button>`);
    $('#applyNow').onclick = () => {
      modal.close();
      if (app.pw?.sub?.id!==pw.sub.id) return;
      mutatePasswall('已应用 '+pw.sub.displayName+' 分流',()=>F50API.installPolicy(pw,plan),plan);
    };
  }
  function changeMode(mode) {
    const pw=app.pw;
    if (!pw) {openLoginModal();return;}
    if (mode==='rule' && pw.policy) { goPage('rules');applyGroups();return; }
    if (mode==='all' && !pw.activeNodeId) {goPage('nodes');toast('请先选择当前订阅的节点');return;}
    const label = { direct:'已关闭代理',rule:'已开启智能分流',all:'已开启全局代理' }[mode];
    mutatePasswall(label,()=>F50API.applyPasswallMode(pw,mode));
  }
  function chooseNode(n) {
    const pw=app.pw;
    if (app.busy || !pw.nodeMap.has(n.id)) return;
    if (pw.policy) {
      prefs(pw).set(pw.policy.groups[0].name,n.id);
      if (pw.mode==='rule') {applyGroups();return;}
    }
    mutatePasswall('已选择 '+n.name,()=>F50API.selectNode(pw,n.id));
  }

  // Rules view (Real PassWall 2 rulenode + shunt_rules)
  function renderRules() {
    const pw = app.pw;
    if (!pw) {
      $('#rules').innerHTML = '<article><p class="empty">连接 F50 后即可管理 PassWall 2 分流规则。</p></article>';
      return;
    }
    if (pw.policy) return renderPolicy(pw);
    const rn = pw.rulenode || {};
    const hasAI = pw.shuntRules.some(r => r.id === 'OverseasAI');
    const inShunt = pw.enabled && pw.mode === 'rule';

    const nodeOptGroups = pw.subscriptions.map(s => {
      const items = pw.nodes.filter(n => n.group === s.remark);
      if (!items.length) return '';
      return `<optgroup label="${esc(s.displayName)}">${items.map(n => `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('')}</optgroup>`;
    }).join('');

    const buildSelect = (ruleId, currentVal, isDefault = false) => {
      const baseOpts = isDefault
        ? `<option value="_direct">直连</option><option value="_blackhole">屏蔽</option>`
        : `<option value="_direct">直连（不走梯子）</option><option value="_default">跟随默认海外节点</option><option value="_blackhole">屏蔽</option><option value="nil">不启用此规则</option>`;
      const html = baseOpts + nodeOptGroups;
      return `<select data-shunt="${esc(ruleId)}" ${app.busy ? 'disabled' : ''}>${html}</select>`.replace(`value="${esc(currentVal)}"`, `value="${esc(currentVal)}" selected`);
    };

    const defNode = pw.nodeMap.get(rn.default_node) ? rn.default_node : (pw.activeNodeId || '_direct');
    const rows = pw.shuntRules.map(r => {
      const cur = rn[r.id] || (r.id === 'CN' || r.id.startsWith('Direct') ? '_direct' : (r.id.startsWith('Proxy') || r.id === 'OverseasAI' ? '_default' : 'nil'));
      return `<div class="ruleRow">
        <div class="ruleInfo">
          <b>${esc(r.label)}</b>
          <small>${esc(r.desc)}</small>
          <button data-ruleview="${esc(r.id)}">查看 ${r.count} 条匹配项 ${icon('next')}</button>
        </div>
        <div>${buildSelect(r.id, cur, false)}</div>
      </div>`;
    }).join('');

    $('#rules').innerHTML = `
      <article>
        <div class="spread">
          <div class="line" style="gap:8px"><h3>PassWall 2 分流规则</h3><span class="pill ${inShunt ? 'ok' : 'muted'}">${inShunt ? '智能分流已生效' : '未处于智能分流'}</span></div>
          ${inShunt ? '' : `<button class="accent" data-mode="rule" ${app.busy ? 'disabled' : ''}>启用智能分流</button>`}
        </div>
        <p class="hint">借鉴 Clash 策略组体验，直接读写 F50 内部 PassWall 2 的真实分流规则（<code>rulenode</code>）。国内直连、游戏分流和海外 AI 可各自指定出口。</p>
        <div class="ruleRow" style="margin-top:8px">
          <div class="ruleInfo"><b>默认海外节点（兜底）</b><small>未命中下方规则的流量默认走此节点</small></div>
          <div>${buildSelect('default_node', defNode, true)}</div>
        </div>
        ${hasAI ? '' : `<div class="spread" style="margin-top:14px;padding:12px 14px;background:var(--tint);border-radius:12px;border:1px solid var(--light)">
          <div><b style="font-size:14px">想要单独给 ChatGPT / Claude / Gemini 指定节点？</b><p class="hint" style="margin:2px 0 0">一键在 PassWall 2 添加「海外 AI 专用」分流规则，之后可单独指定美国/新加坡等节点。</p></div>
          <button class="accent" data-do="addAI" ${app.busy ? 'disabled' : ''} style="flex:none">+ 添加海外 AI</button>
        </div>`}
      </article>
      <article>
        <h3>各规则分流出口</h3>
        ${rows || '<p class="empty">暂无分流规则。</p>'}
      </article>`;
  }

  function showRuleDetail(ruleId, custom) {
    const r = custom || app.pw?.shuntRules.find(x => x.id === ruleId);
    if (!r) return;
    const all = [...r.domains.map(x => ['域名', x]), ...r.ips.map(x => ['IP / CIDR', x])];
    openModal(`${r.label} · ${all.length} 条`, `
      <input id="ruleQuery" type="search" placeholder="搜索域名或 IP…" style="width:100%;padding:9px 12px;border:1px solid var(--edge);border-radius:10px;background:var(--tint);margin-top:12px">
      <div id="records"></div>
    `, 'detail');
    const draw = () => {
      const q = ($('#ruleQuery').value || '').trim().toLowerCase();
      const hits = all.filter(([, v]) => !q || v.toLowerCase().includes(q));
      $('#records').innerHTML = hits.slice(0, 120).map(([k, v]) => `<div><small style="color:var(--muted)">${k}</small><br><b>${esc(v)}</b></div>`).join('') || '<p class="empty">无匹配项</p>';
    };
    $('#ruleQuery').oninput = draw;
    draw();
  }

  // Subscriptions view
  function renderSubs() {
    const pw = app.pw;
    if (!pw) {
      $('#subs').innerHTML = '<article><p class="empty">连接 F50 后即可查看 PassWall 2 订阅。</p></article>';
      return;
    }
    const cards = pw.subscriptions.map(s => {
      const active = pw.enabled && pw.nodeMap.get(pw.activeNodeId)?.group === s.remark;
      const meta = { '节点数量': s.count + ' 个' };
      if (s.remTraffic) meta['剩余流量'] = s.remTraffic;
      if (s.expiredDate) meta['到期时间'] = s.expiredDate;
      meta['标识分组'] = s.remark;
      return `<article class="subscription ${active ? 'inuse' : ''}">
        <div class="spread"><h3>${esc(s.displayName)}</h3><span class="pill ${active ? 'ok' : 'muted'}">${active ? '当前使用' : '已导入'}</span></div>
        <div class="used"><b>${s.count}</b> 个可用节点</div>
        ${pairs(meta)}
        <div class="subActions spread">
          <button class="subtle" data-subnodes="${esc(s.remark)}">浏览节点 ${icon('next')}</button>
          <button class="accent" data-updatesub="${esc(s.id)}" ${app.busy ? 'disabled' : ''}>更新订阅</button>
        </div>
      </article>`;
    }).join('');

    $('#subs').innerHTML = `
      <div class="subgrid">${cards || '<article><p class="empty">F50 PassWall 2 暂无订阅记录。</p></article>'}</div>
      <article>
        <h3>订阅同步说明</h3>
        <p class="hint">节点直接读取自 F50 内部 PassWall 2，本软件不保存也不外泄你的订阅链接与节点密钥。若使用 TAG 限时订阅，更新前请先在官网开启订阅窗口。</p>
      </article>`;
  }

  // Diagnostics / Network Tests view (Real F50 curl connect_status!)
  function renderTests() {
    const done = Object.keys(app.siteChecks).length;
    const info = app.sysinfo, pw = app.pw;
    const active = pw?.enabled && pw.nodeMap.get(pw.activeNodeId);
    $('#tests').innerHTML = `
      <article>
        <div class="spread">
          <h3>F50 真实网站连通测试</h3>
          <button class="accent" data-do="bench" ${app.siteTesting || !F50API.state.connected ? 'disabled' : ''}>${app.siteTesting ? '检测中…' : (done ? '重新检测' : '一键检测')}</button>
        </div>
        <p class="hint">直接由 F50 路由器通过 curl 发起真实探测（${done} / ${TEST_SITES.length} 完成），检验当前直连或 PassWall 2 出口的实际可达性与耗时。</p>
        <div class="targets">
          ${TEST_SITES.map(([name, type, url, desc], i) => {
            const v = app.siteChecks[i];
            const txt = v === 'busy' ? '检测中…' : (v === undefined ? '点击测试' : (v === null ? '超时 / 不通' : v + ' ms'));
            const cls = v === 'busy' || v === undefined ? '' : (v === null ? 'slow' : msClass(v));
            return `<button class="site" data-testsite="${i}" ${app.siteTesting || !F50API.state.connected ? 'disabled' : ''}>
              <span class="spread"><b>${esc(name)}</b><strong class="ms ${cls}">${txt}</strong></span>
              <small>${esc(desc)}</small>
            </button>`;
          }).join('')}
        </div>
      </article>
      <article>
        <h3>当前出口概览</h3>
        ${pairs({
          '代理状态': pw ? (pw.enabled ? (pw.mode === 'rule' ? '智能分流（运行中）' : '全局代理（运行中）') : '已关闭（直连）') : '--',
          'TCP 转发': pw?.forward || '未读取',
          'TUN 虚拟网卡': '此客户端不提供 TUN 开关',
          '当前代理节点': active ? `${active.groupLabel} · ${active.name}` : '--',
          '移动 WAN IPv4': info?.wan?.ip4 || '--',
          '移动 WAN IPv6': info?.wan?.ip6 || '--',
          '运营商 DNS': info?.wan?.dns || '--'
        })}
      </article>`;
  }

  async function runSiteTests(indices) {
    if (app.siteTesting || !F50API.state.connected) return;
    if (app.pw?.enabled && app.pw.foreign) {toast('请先将当前订阅应用到 F50');return;}
    const epoch = app.epoch;
    app.siteTesting = true;
    for (const i of indices) app.siteChecks[i] = 'busy';
    renderTests();
    for (const i of indices) {
      const [name, type, url] = TEST_SITES[i];
      try {
        const result = await F50API.testSite(type, url);
        if (epoch !== app.epoch) return;
        app.siteChecks[i] = result;
      } catch (_) {
        if (epoch !== app.epoch) return;
        app.siteChecks[i] = null;
      }
      if (app.page === 'tests') renderTests();
    }
    app.siteTesting = false;
    logOp('测试', indices.length === 1 ? `${TEST_SITES[indices[0]][0]} → ${app.siteChecks[indices[0]] ?? '超时'} ms` : `完成 ${indices.length} 项 F50 真实连通测试`);
    if (app.page === 'tests') renderTests();
    renderQuickTiles();
  }

  // Traffic view (Real mu300dash.traffic_get / traffic_set)
  function renderTraffic() {
    const tr = app.traffic;
    if (tr && tr.unsupported) {
      $('#traffic').innerHTML = '<article><h3>流量统计</h3><p class="empty">当前 OpenWrt 固件未提供蜂窝周期流量统计接口，可在总览查看实时网速。</p></article>';
      return;
    }
    if (!tr || !tr.status) {
      $('#traffic').innerHTML = '<article><p class="empty">连接设备后即可查看真实流量统计。</p></article>';
      return;
    }
    const st = tr.status, cfg = tr.config || {};
    const used = st.cycle_used ?? st.month_used ?? 0;
    const today = st.today_used ?? 0;
    const limit = st.monthly_limit || 0;
    const pct = limit > 0 ? Math.min(100, Math.round(used * 100 / limit)) : 0;
    const over = limit > 0 && used > limit;
    const days = (tr.days || []).slice(0, 7).reverse();
    if (app.dayIdx < 0 || app.dayIdx >= days.length) app.dayIdx = days.length - 1;
    const maxDay = Math.max(1, ...days.map(d => (d.rx || 0) + (d.tx || 0)));
    const selDay = days[app.dayIdx];

    $('#traffic').innerHTML = `
      <article>
        <div class="spread"><h3>本周期流量</h3><button class="subtle" data-do="quota">设置月额度 ${icon('next')}</button></div>
        <div class="used"><b>${fmtBytes(used)}</b>${limit > 0 ? ' / ' + fmtBytes(limit) : ' · 未设限额'}</div>
        <div class="track"><div class="${over ? 'over' : ''}" style="width:${pct}%"></div></div>
        <p id="left">今日已用 ${fmtBytes(today)} · 周期 ${esc(st.cycle_start || '--')} 至 ${esc(st.cycle_end || '--')} · 每月 ${cfg.reset_day || 1} 日重置</p>
      </article>
      <article>
        <div class="spread"><h3>近期每日用量</h3><span id="week">共 ${days.length} 天记录</span></div>
        ${days.length ? `<div id="bars">${days.map((d, i) => {
          const tot = (d.rx || 0) + (d.tx || 0);
          const h = Math.max(6, Math.round((tot / maxDay) * 76));
          const lbl = String(d.date || '').slice(5);
          return `<button data-day="${i}" aria-pressed="${i === app.dayIdx}"><b>${(tot / 1073741824).toFixed(2)}G</b><span style="height:${h}%"></span>${esc(lbl)}</button>`;
        }).join('')}</div>
        <p id="day">${selDay ? `${esc(selDay.date)}：合计 ${fmtBytes((selDay.rx || 0) + (selDay.tx || 0))}（下载 ${fmtBytes(selDay.rx)} / 上传 ${fmtBytes(selDay.tx)}）` : ''}</p>` : '<p class="empty">暂无每日记录。</p>'}
      </article>`;
  }

  const center = createF50Center({api:F50API, app, modal, inside, openModal, esc, fmtBytes, icon, mergedClients, toast});
  // Device view (Real F50 OpenWrt + 5G hardware + simple controls)
  function renderDevice() {
    const info = app.sysinfo, cell = app.cell, lock = app.lock;
    if (!info) {
      $('#device').innerHTML = '<article><p class="empty">连接 F50 后即可查看设备与蜂窝状态。</p></article>';
      return;
    }
    const memTotalMb = Math.round((info.mem?.total_kb || 0) / 1024);
    const memAvailMb = Math.round((info.mem?.avail_kb || 0) / 1024);
    const memUsedPct = memTotalMb ? Math.round((memTotalMb - memAvailMb) * 100 / memTotalMb) : 0;
    const storUsedMb = Math.round((info.storage?.used_kb || 0) / 1024);
    const storTotMb = Math.round((info.storage?.total_kb || 0) / 1024);
    const curMode = lock?.mode?.label;
    const guard = info.hotspotGuard;
    const wifiOn = guard ? guard.up && guard.mode === 'idle' : !!Number(info.wifi?.enabled);
    const wifiLabel = guard?.mode === 'timer' ? (guard.left > 0 ? '约 ' + Math.ceil(guard.left/60) + ' 分钟后恢复' : '正在恢复')
      : guard?.mode === 'usb' ? 'USB 断开或重启后恢复'
      : guard?.mode === 'restore' ? '正在恢复'
      : !guard && info.wifi?.enabled == null ? '未读取' : wifiOn ? '运行中' : '已关闭';
    const clients = mergedClients();

    const modeBtns = [['auto', '自动'], ['sa', '5G SA'], ['nsa', '5G NSA'], ['4g', '仅 4G']].map(([val, lbl]) =>
      `<button data-netmode="${val}" aria-pressed="${curMode === val}" ${app.busy || !lock ? 'disabled' : ''}>${lbl}</button>`
    ).join('');

    const isGeneric = !!info.generic;
    const devPairs = {
      '设备型号': info.deviceName || info.model || F50API.state.deviceName || 'OpenWrt',
      '系统内核': (info.fw ? info.fw.split('(')[0].trim() + ' · ' : 'OpenWrt · ') + (info.kernel || '--'),
      '已运行时长': fmtUptime(info.uptime),
      '内存占用': memTotalMb ? `${memTotalMb - memAvailMb} / ${memTotalMb} MB (${memUsedPct}%)` : '--'
    };
    if (info.temps) devPairs['芯片温度'] = `SoC ${info.temps?.soc ?? '--'}°C · Modem ${info.temps?.modem ?? '--'}°C`;
    if (info.storage) devPairs['存储空间'] = `${storUsedMb} / ${storTotMb} MB`;
    if (info.boot) devPairs['启动模式'] = info.boot?.default === 'linux' ? (info.boot.temporary ? 'OpenWrt（单次）' : 'OpenWrt（默认常驻）') : '双系统';

    const netCard = isGeneric ? `<article>
          <h3>${icon('bars')}网络概况</h3>
          ${pairs({
            '运行模式': '通用 OpenWrt 兼容模式',
            'WAN 状态': info.wan?.up ? '已连接' : '未连接',
            'WAN 接口': info.wan?.device || '--',
            'WAN IPv4': info.wan?.ip4 || '--',
            'WAN IPv6': info.wan?.ip6 || '--',
            'DNS': info.wan?.dns || '--'
          })}
        </article>` : `<article>
          <h3>${icon('bars')}蜂窝网络</h3>
          ${pairs({
            '运营商': cell ? `${cell.operator} (${cell.plmn || '--'})` : '--',
            '网络制式': cell?.rat || '--',
            '频段与频宽': cell ? `${cell.band} · ${cell.bw}` : '--',
            '信号强度 RSRP': cell?.rsrp != null ? `${cell.rsrp} dBm` : '--',
            '信噪比 SINR': cell?.sinr != null ? `${cell.sinr} dB` : '--',
            '信号质量 RSRQ': cell?.rsrq != null ? `${cell.rsrq} dB` : '--',
            '物理小区 PCI': cell?.pci ?? '--'
          })}
        </article>`;

    $('#device').innerHTML = `
        ${isGeneric ? '' : center.panel()}
        <article>
          <h3>${icon('device')}设备状态</h3>
          ${pairs(devPairs)}
        </article>
        ${netCard}
      <article class="deviceControls">
        <h3>${icon('rules')}快捷控制</h3>
        ${isGeneric ? '' : `<div class="networkChoice">
          <span id="netLabel">网络制式偏好${!curMode ? ' · 未读取' : ''}</span>
          <div class="mode" role="group" aria-labelledby="netLabel">${modeBtns}</div>
        </div>`}
        <div class="pair">
          <div class="hotspot">
            <span>Wi-Fi 热点 · ${wifiLabel}</span>
            <b>${esc(info.wifi?.ssid || '--')}</b>
            <small>${info.wifi?.band === '5g' ? '5 GHz' : (info.wifi?.band ? '2.4 GHz' : '--')} · ${esc(info.wifi?.width || '')} CH ${esc(info.wifi?.channel || '--')}</small>
          </div>
          <button class="accent" data-do="toggleWifi" ${app.busy || (!guard && info.wifi?.enabled == null) ? 'disabled' : ''}>${wifiOn ? '暂停热点' : '开启热点'}</button>
        </div>
        <div class="pair">
          <span>设备电源</span>
          <button class="accent danger" data-do="reboot" ${app.busy ? 'disabled' : ''}>重启设备</button>
        </div>
      </article>
      <article>
        <div class="spread"><h3>${icon('wifi')}已连设备</h3><span class="pill muted">${clients.length} 台</span></div>
        ${clients.length ? clientRows(clients) : '<p class="empty">当前未检测到其他已连客户端。</p>'}
      </article>`;
  }

  // Logs view
  function renderLogs() {
    const isPw = app.logTab === 'pw';
    $('#logs').innerHTML = `
      <article>
        <div class="spread">
          <h3>运行日志</h3>
          <div class="line" style="gap:8px">
            <div class="mode" style="width:auto;padding:3px">
              <button data-logtab="ops" aria-pressed="${!isPw}" style="padding:5px 11px;font-size:12.5px">本机操作</button>
              <button data-logtab="pw" aria-pressed="${isPw}" style="padding:5px 11px;font-size:12.5px">PassWall 2</button>
            </div>
            ${isPw ? `<button class="subtle" data-do="refreshLog">刷新</button>` : `<button class="subtle" data-do="clearLogs">清空</button>`}
          </div>
        </div>
        ${isPw
          ? `<pre class="rawLog">${esc(app.pwLog || '暂无 PassWall 2 日志，点右上角刷新读取。')}</pre>`
          : (app.opsLog.length
              ? app.opsLog.map(l => `<div class="event"><time>${esc(l.time)}</time><span class="pill muted">${esc(l.type)}</span><span>${esc(l.text)}</span></div>`).join('')
              : '<p class="empty">暂无操作记录。</p>')}
      </article>`;
  }

  // Mobile "More" menu
  $('#more').innerHTML = '<article>' + Object.keys(PAGES).filter(k => !MOBILE_PRIMARY.includes(k)).map(k =>
    `<button class="pair" data-page="${k}"><span>${icon(k)}${PAGES[k]}</span>${icon('next')}</button>`
  ).join('') + `<button class="pair" data-do="vault"><span>${icon('vault')}随身空间</span>${icon('next')}</button><button class="pair" data-do="login"><span>${icon('shield')}连接与登录设置</span>${icon('next')}</button></article>`;

  // Page router
  function goPage(id) {
    if (!PAGES[id]) return;
    app.page = id;
    renderScope();
    $$('main section').forEach(s => { s.hidden = s.id !== id; });
    $$('nav button').forEach(b => {
      const cur = b.dataset.page === id || (b.dataset.page === 'more' && !MOBILE_PRIMARY.includes(id));
      b.setAttribute('aria-current', cur ? 'page' : 'false');
    });
    $('h1').textContent = id === 'home' ? '设备总览' : PAGES[id];
    drawCurrentPage();
    onEnterPage(id);
    window.scrollTo(0, 0);
  }

  function drawCurrentPage() {
    if (app.page === 'home') { renderHeroAndHomeSummary(); renderProxyCard(); renderChart(); }
    else if (app.page === 'nodes') renderNodes();
    else if (app.page === 'rules') renderRules();
    else if (app.page === 'subs') renderSubs();
    else if (app.page === 'tests') renderTests();
    else if (app.page === 'traffic') renderTraffic();
    else if (app.page === 'device') renderDevice();
    else if (app.page === 'logs') renderLogs();
  }

  // Tiered low-power data fetchers with in-flight deduplication
  let inflight = {};
  const syncFailures = new Set();
  const syncNames = {sys:'设备',cell:'蜂窝网络',pw:'代理',rates:'网速',traffic:'流量',lock:'网络制式'};
  function showSyncFailures() {
    const banner = $('#syncNotice');
    banner.hidden = !syncFailures.size;
    banner.firstElementChild.textContent = [...syncFailures].map(k => syncNames[k]).join('、') + '读取失败，显示的数据可能已过期';
  }
  async function runDedup(key, fn) {
    const requests = inflight;
    if (requests[key]) return requests[key];
    const reqEpoch = app.epoch;
    requests[key] = fn().then(result => {
      if (reqEpoch !== app.epoch) return null;
      const hadBackoff = app.failStreak >= 3;
      app.failStreak = 0;
      if (syncFailures.delete(key)) showSyncFailures();
      if (hadBackoff) startPoller();
      return result;
    }, err => {
      if (reqEpoch !== app.epoch) throw err;
      app.failStreak = Math.min(app.failStreak + 1, 6);
      syncFailures.add(key);
      showSyncFailures();
      if (app.failStreak === 3 || app.failStreak === 5) startPoller();
      throw err;
    }).finally(() => { delete requests[key]; });
    return requests[key];
  }

  async function pullRates() {
    if (!F50API.state.connected) return;
    const reqEpoch = app.epoch;
    return runDedup('rates', async () => {
      const r = await F50API.fetchRates();
      if (reqEpoch !== app.epoch || !r || !r.available) return;
      if (app.lastRate && r.boot_id === app.lastRate.boot_id && r.ts > app.lastRate.ts) {
        const dt = r.ts - app.lastRate.ts;
        const drx = Math.max(0, (r.rx || 0) - (app.lastRate.rx || 0));
        const dtx = Math.max(0, (r.tx || 0) - (app.lastRate.tx || 0));
        app.hasRate = true;
        app.series.shift();
        app.series.push({ down: (drx * 8) / (dt * 1e6), up: (dtx * 8) / (dt * 1e6) });
      }
      app.lastRate = r;
      if (app.page === 'home') renderChart();
    });
  }

  async function pullSysinfo(force = false) {
    if (!F50API.state.connected) return;
    const ttl = app.pollMode === 'eco' ? 14000 : 7000;
    if (!force && Date.now() - app.ts.sys < ttl) return;
    const reqEpoch = app.epoch;
    return runDedup('sys', async () => {
      const [info, guard] = await Promise.all([F50API.fetchSysinfo(),
        app.page === 'device' ? F50API.hotspot().catch(() => null) : null]);
      if (reqEpoch !== app.epoch) return;
      app.sysinfo = { ...info, hotspotGuard: guard };
      center.sample(info);
      app.ts.sys = Date.now();
      if (app.page === 'home') renderHeroAndHomeSummary();
      else if (app.page === 'device') renderDevice();
    });
  }

  async function pullCell(force = false) {
    if (!F50API.state.connected) return;
    const ttl = app.pollMode === 'eco' ? 40000 : 18000;
    if (!force && Date.now() - app.ts.cell < ttl) return;
    const reqEpoch = app.epoch;
    return runDedup('cell', async () => {
      const cell = await F50API.fetchCellStatus();
      if (reqEpoch !== app.epoch) return;
      app.cell = cell;
      app.ts.cell = Date.now();
      if (app.page === 'home') renderHeroAndHomeSummary();
      else if (app.page === 'device') renderDevice();
    });
  }

  async function pullPasswall(force = false) {
    if (!F50API.state.connected) return;
    if (!force && app.pw && Date.now() - app.ts.pw < 25000) return;
    const reqEpoch = app.epoch;
    return runDedup('pw', async () => {
      const raw = await F50API.fetchPasswall();
      if (reqEpoch !== app.epoch) return;
      bindScope(raw, app.scopeId || store.get(providerKey()));
      app.ts.pw = Date.now();
      renderProxyCard();
      renderQuickTiles();
      if (app.page === 'nodes') renderNodes();
      else if (app.page === 'rules') renderRules();
      else if (app.page === 'subs') renderSubs();
      else if (app.page === 'tests') renderTests();
    });
  }

  async function pullTraffic(force = false) {
    if (!F50API.state.connected) return;
    if (!force && app.traffic && Date.now() - app.ts.traffic < 25000) return;
    const reqEpoch = app.epoch;
    return runDedup('traffic', async () => {
      const t = await F50API.fetchTraffic();
      if (reqEpoch !== app.epoch) return;
      app.traffic = t;
      app.ts.traffic = Date.now();
      if (app.page === 'traffic') renderTraffic();
    });
  }

  async function pullLock(force = false) {
    if (!F50API.state.connected) return;
    if (!force && app.lock && Date.now() - app.ts.lock < 30000) return;
    const reqEpoch = app.epoch;
    return runDedup('lock', async () => {
      const l = await F50API.fetchLock();
      if (reqEpoch !== app.epoch) return;
      app.lock = l;
      app.ts.lock = Date.now();
      if (app.page === 'device') renderDevice();
    });
  }

  async function pullPwLog() {
    if (!F50API.state.connected) return;
    try {
      const epoch = app.epoch;
      const data = await F50API.fetchPasswallLog();
      if (epoch !== app.epoch) return;
      app.pwLog = data;
      if (app.page === 'logs' && app.logTab === 'pw') renderLogs();
    } catch (e) {
      toast('读取日志失败：' + e.message);
    }
  }

  function onEnterPage(id) {
    if (!F50API.state.connected) return;
    if (id === 'home') { pullRates().catch(() => {}); pullSysinfo().catch(() => {}); pullCell().catch(() => {}); }
    else if (id === 'nodes' || id === 'rules' || id === 'subs') { pullPasswall().catch(() => {}); }
    else if (id === 'traffic') { pullTraffic().catch(() => {}); }
    else if (id === 'device') { pullSysinfo(true).catch(() => {}); pullCell().catch(() => {}); pullLock().catch(() => {}); }
    else if (id === 'logs' && app.logTab === 'pw') { pullPwLog(); }
  }

  // Smart visibility-aware tiered poller (0% CPU & 0 packets when backgrounded!)
  let pollTimer = null;
  let tickCount = 0;
  function stopPoller() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function startPoller() {
    stopPoller();
    if (app.suspended || document.hidden || app.pollMode === 'paused' || !F50API.state.connected) return;
    const baseMs = app.pollMode === 'eco' ? 5000 : 2000;
    const stepMs = app.failStreak >= 5 ? 30000 : (app.failStreak >= 3 ? 12000 : baseMs);
    pollTimer = setInterval(() => {
      if (app.suspended || document.hidden || modal.open || !F50API.state.connected) return;
      tickCount++;
      if (app.page === 'home') {
        pullRates().catch(() => {});
        const sysEvery = app.pollMode === 'eco' ? 3 : 4;
        const cellEvery = app.pollMode === 'eco' ? 8 : 9;
        if (tickCount % sysEvery === 0) pullSysinfo().catch(() => {});
        if (tickCount % cellEvery === 0) pullCell().catch(() => {});
      } else if (app.page === 'device') {
        if (tickCount % 4 === 0) pullSysinfo().catch(() => {});
        if (tickCount % 10 === 0) pullCell().catch(() => {});
      }
    }, stepMs);
  }

  window.__f50Power = state => {
    app.suspended = state === 'pause';
    if (app.suspended) stopPoller();
    else { startPoller(); if (F50API.state.connected && app.page === 'home') pullRates().catch(() => {}); }
  };
  window.__f50NetworkChanged = gw => {
    if (gw) window.__f50DefaultHost = gw;
    if (F50API.state.connected && syncFailures.size) {
      actions.refresh();
    }
  };
  document.addEventListener('visibilitychange', () => window.__f50Power(document.hidden ? 'pause' : 'resume'));
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey && e.key.toLowerCase() === 'r') || e.key === 'F5') {
      e.preventDefault();
      actions.refresh();
    }
  });

  // Android hardware back handler
  window.__f50Back = () => {
    if (modal.open) { modal.close(); return 'handled'; }
    if (app.page !== 'home') { goPage('home'); return 'handled'; }
    return 'exit';
  };

  // Login modal & initial connection (with multi-device quick switcher)
  function openLoginModal(errMsg = '') {
    if (app.busy || app.connecting || F50API.isWriting()) {
      toast('请等待当前操作完成后再切换设备');
      return;
    }
    const defHost = store.get('host', window.__f50DefaultHost || '192.168.77.1');
    const defUser = store.get('user', 'root');
    const recents = getRecentDevices();
    const recentHtml = recents.length ? `<div class="recentBox"><small>最近连接过的设备（点击填入）</small><div class="recentHosts">${recents.map(r =>
      `<button type="button" data-fillhost="${esc(r.host)}" data-filluser="${esc(r.user)}">${esc(r.name)} · ${esc(r.host)}</button>`
    ).join('')}</div></div>` : '';
    openModal('连接 OpenWrt 设备', `
      <p style="margin:8px 0 0;font-size:13px">支持中兴 F50 / U30 Air（OpenWrt）与通用 OpenWrt 路由器。仅直连局域网，密码不上传云端。</p>
      ${errMsg ? `<p style="color:var(--danger);font-size:13px;margin:8px 0 0">${esc(errMsg)}</p>` : ''}
      <form id="loginForm">
        <label>设备地址<input name="host" type="text" value="${esc(defHost)}" placeholder="例如 192.168.77.1 或 192.168.1.1" required autocomplete="off"></label>
        <label>用户名<input name="user" type="text" value="${esc(defUser)}" required autocomplete="username"></label>
        <label>管理密码<input name="password" type="password" placeholder="输入 OpenWrt 密码" required autocomplete="off"></label>
        <button class="primary" type="submit" id="loginSubmit">连接设备</button>
      </form>
      ${recentHtml}
    `);
    const form = $('#loginForm');
    const clearPassword = () => { form.elements.password.value = ''; };
    form.elements.host.oninput = form.elements.user.oninput = clearPassword;
    modal.addEventListener('close', clearPassword, { once: true });
    inside.querySelectorAll('[data-fillhost]').forEach(b => {
      b.onclick = () => {
        $('#loginForm input[name=host]').value = b.dataset.fillhost;
        $('#loginForm input[name=user]').value = b.dataset.filluser || 'root';
        clearPassword();
        form.elements.password.focus();
      };
    });
    $('#loginForm').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      if (app.busy || app.connecting || F50API.isWriting()) return;
      let host;
      try { host = F50API.normalizeHost(fd.get('host')); }
      catch (err) { toast(err.message); return; }
      const user = String(fd.get('user') || 'root').trim();
      const password = String(fd.get('password') || '');
      clearPassword();
      const btn = $('#loginSubmit');
      btn.disabled = true;
      btn.textContent = '正在连接…';
      try {
        app.connecting = true;
        await doConnect(host, user, password);
        modal.close();
      } catch (err) {
        app.connecting = false;
        btn.disabled = false;
        btn.textContent = '连接设备';
        toast(err.message || '连接失败');
        openLoginModal((err.message || '连接失败') + ' · 请确认已连上路由器 Wi-Fi 或 USB。');
      } finally {
        app.connecting = false;
      }
    };
  }

  async function doConnect(host, user, password) {
    stopPoller();
    app.epoch++;
    inflight = {};
    app.pinging = app.siteTesting = false;
    app.pwLog = '';
    app.failStreak = 0;
    updateConnUI('warn', '连接中…');
    await F50API.connect(host, user, password);
    store.set('host', host);
    store.set('user', user);
    saveRecentDevice(host, user, F50API.state.deviceName);
    updateConnUI('ok', '已连设备');
    logOp('设备', '已连接到 ' + (F50API.state.deviceName || host) + ' (' + host + ')');
    toast('已连接 · ' + (F50API.state.deviceName || host));
    app.lastRate = null;
    app.hasRate = false;
    app.series = app.series.map(() => ({ down: 0, up: 0 }));
    app.scopeId = '';
    center.clear();
    app.rawPw = app.pw = app.cell = app.sysinfo = app.lock = app.traffic = null;
    app.latencies.clear();
    app.siteChecks = {};
    app.ts = {};
    syncFailures.clear();
    showSyncFailures();
    await Promise.allSettled([pullSysinfo(true), pullCell(true), pullPasswall(true), pullRates(),
      app.page === 'device' && pullLock(true), app.page === 'traffic' && pullTraffic(true)]);
    drawCurrentPage();
    startPoller();
  }

  // Mutation helper with optimistic feedback + verification
  async function mutatePasswall(label, fn, plan=null) {
    if (!F50API.state.connected) { openLoginModal(); return; }
    if (app.busy || app.connecting) return;
    app.busy = true;
    $('#connBtn').disabled = true;
    renderScope();
    renderProxyCard();
    if (app.page === 'rules') renderRules();
    try {
      await fn();
      await new Promise(r => setTimeout(r, 900));
      await pullPasswall(true);
      if (plan && (!app.pw.enabled || app.pw.rawNode!==plan.name || Object.entries(plan.route).some(([k,v])=>app.pw.rulenode?.[k]!==v)))
        throw Error('F50 回读不一致，请刷新核对');
      logOp('代理', label);
      toast(label);
    } catch (e) {
      toast('操作失败：' + (e.message || e));
      logOp('代理', label + ' 失败：' + (e.message || e));
    } finally {
      app.busy = false;
      $('#connBtn').disabled = false;
      renderScope();
      drawCurrentPage();
    }
  }

  // Global actions
  function openNodeGroup(filter) {
    clearTimeout(searchTimer);
    app.nodeFilter = filter === app.pw?.sub?.remark ? '' : filter;
    app.region='';
    app.nodeSearch = $('#nodeSearch').value = '';
    app.nodeLimit = 60;
    goPage('nodes');
  }
  const actions = {
    vault(){
      const ip=(F50API.state.connected?F50API.state.host:store.get('host','192.168.77.1')).split(':')[0];
      if (!/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)||!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)||ip.split('.').some(n=>Number(n)>255)){
        toast('请先设置 F50 局域网 IPv4 地址');return;
      }
      const url='https://'+ip+':8787/';
      openModal('随身空间',`<p>连接 F50 网络后，使用浏览器打开随身空间。首次使用需先部署卡端服务，核对证书指纹。</p>
        <p style="user-select:all;color:var(--main)">${esc(url)}</p>
        <p>请输入独立的存储访问码。可在文件页多选照片上传，或在离线下载页添加任务。此处不发送路由密码。</p><button class="primary" id="visitVault">在浏览器打开</button>`);
      $('#visitVault').onclick=()=>{
        if(window.F50Android?.openVault)window.F50Android.openVault(ip);
        else if(window.chrome?.webview)window.chrome.webview.postMessage('vault:'+ip);
        else window.open(url,'_blank','noopener,noreferrer');
      };
    },
    favorites() { openNodeGroup('fav'); },
    login() { openLoginModal(); },
    theme() { applyTheme(!document.documentElement.classList.contains('dark')); },
    async refresh() {
      if (!F50API.state.connected) { openLoginModal(); return; }
      toast('正在同步 F50 实时状态…');
      await Promise.allSettled([pullRates(), pullSysinfo(true), pullCell(true), pullPasswall(true), 
        (app.page === 'traffic' || syncFailures.has('traffic')) && pullTraffic(true),
        (app.page === 'device' || syncFailures.has('lock')) && pullLock(true)]);
      toast(syncFailures.size ? '部分数据未更新，请检查 F50 连接' : '已刷新 F50 状态');
      drawCurrentPage();
    },
    help() {
      openModal('关于 F50 Multilink 3.2.1', `
        <p>专为 <b>中兴 F50 / U30 Air（OpenWrt）与通用 OpenWrt + PassWall 2 路由器</b> 打造的多端极简遥控器，直接对接路由器 <code>ubus</code> 与 <b>PassWall 2</b>，不触碰电脑本机 Clash。</p>
        <p><b>多端适配与低功耗架构：</b></p>
        <p>• 原生直连局域网（自动绕过代理，支持 Wi-Fi 与 USB/以太网，无子进程开销）<br>• 多机型适配：支持手机/挖孔屏/折叠屏/平板/高分屏电脑，切后台立即休眠零耗电<br>• 随身中心与稳定性：请求世代防串数据、掉线自动退避、热点低功耗守护、随身空间及 F50 随身中心扩展</p>
        <button class="primary" data-do="close">知道了</button>
      `);
    },
    close() { modal.close(); },
    clients() {
      const list = mergedClients();
      openModal(`已连设备 · ${list.length} 台`, list.length
        ? clientRows(list)
        : '<p class="empty">当前未检测到其他设备。</p>');
    },
    power() {
      if (!app.pw) { openLoginModal(); return; }
      changeMode(app.pw.enabled ? 'direct' : 'rule');
    },
    applyGroups,
    bestGroup() {
      const pw=app.pw;
      const best=NodeTools.sort(pw.nodes,app.latencies,'asc').find(n=>Number.isFinite(app.latencies.get(n.id)?.ms));
      if(!best){toast('请先在代理节点页测速');return;}
      prefs(pw).set(pw.policy.groups.find(g=>g.type==='url-test').name,best.id);
      renderRules();
      toast('已暂选 '+best.name);
    },
    ping() { runBatchPing(); },
    auto() {
      if (!app.pw) return;
      const tested = filteredNodes().filter(n => app.latencies.get(n.id)?.ms != null);
      if (!tested.length) { toast('请先点击「批量测延迟」获取真实延迟'); return; }
      tested.sort((a, b) => app.latencies.get(a.id).ms - app.latencies.get(b.id).ms);
      const best = tested[0];
      chooseNode(best);
    },
    moreNodes() { app.nodeLimit += 60; renderNodes(); },
    reloadPw() { pullPasswall(true).then(() => toast('已同步 PassWall 2 节点')).catch(e => toast(e.message)); },
    addAI() {
      mutatePasswall('已添加「海外 AI 专用」分流规则', () => F50API.addOverseasAIRule(app.pw));
    },
    bench() { runSiteTests(TEST_SITES.map((_, i) => i)); },
    quota() {
      if (!F50API.state.connected) { openLoginModal(); return; }
      const curGb = app.traffic?.config?.monthly_gb ?? 0;
      const curDay = app.traffic?.config?.reset_day ?? 1;
      openModal('设置 F50 每月流量额度', `
        <form id="quotaForm">
          <label>每月流量上限（GB，填 0 为不限制）<input name="gb" type="number" min="0" max="99999" step="0.1" value="${curGb}" required></label>
          <label>每月重置日（1–28）<input name="day" type="number" min="1" max="28" step="1" value="${curDay}" required></label>
          <button class="primary" type="submit">保存到 F50</button>
        </form>
      `);
      $('#quotaForm').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await F50API.setTrafficQuota(fd.get('gb'), fd.get('day'));
          modal.close();
          await Promise.allSettled([pullTraffic(true), pullSysinfo(true)]);
          drawCurrentPage();
          logOp('设备', `已更新月流量额度为 ${fd.get('gb')} GB`);
          toast('已写入 F50 流量额度');
        } catch (err) { toast('保存失败：' + err.message); }
      };
    },
    async toggleWifi() {
      const host = F50API.state.host;
      const prev = app.sysinfo?.hotspotGuard;
      const wasOn = prev ? prev.up && prev.mode === 'idle' : !!Number(app.sysinfo?.wifi?.enabled);
      openModal('Wi-Fi 热点', '<p id="guardCheck">正在核对 F50 的保护状态…</p>');
      const check = $('#guardCheck');
      const g = await F50API.hotspot().catch(() => null);
      if (!modal.open || !check.isConnected || host !== F50API.state.host) return;
      const pause = wasOn && g?.up && g.mode === 'idle';
      if (!g && wasOn) {
        openModal('无法确认自动恢复', '<p>已禁止暂停热点。请检查 F50 上的热点保护服务。</p><button class="primary" id="confirmWifi">尝试开启热点</button>');
      } else if (pause) {
        openModal('暂停 Wi-Fi 热点', `
          <p>所有 Wi-Fi 设备会立即断开。F50 会自行恢复热点，提前重启也会恢复。</p>
          <div class="wifiTimes" role="group" aria-label="暂停时长">
            <button data-pause="30" aria-pressed="true">30 分钟</button>
            <button data-pause="60" aria-pressed="false">1 小时</button>
            <button data-pause="120" aria-pressed="false">2 小时</button>
            <button data-pause="usb" aria-pressed="false" ${g.usb ? '' : 'disabled'}>关闭至拔掉 USB 或重启</button>
          </div>
          <p class="wifiHint">${g.usb ? '当前通过 USB 管理，可随时提前开启。' : '当前未通过 USB 管理，只能定时暂停。'}</p>
          <button class="primary" id="confirmWifi">确认暂停 30 分钟</button>`);
      } else {
        openModal('开启 Wi-Fi 热点', '<p>立即恢复热点并取消暂停计划。</p><button class="primary" id="confirmWifi">立即开启</button>');
      }
      const confirm = $('#confirmWifi');
      let op = pause ? '30' : 'on';
      const choices = inside.querySelectorAll('[data-pause]');
      for (const btn of choices) btn.onclick = () => {
        op = btn.dataset.pause;
        choices.forEach(b => b.setAttribute('aria-pressed',String(b === btn)));
        confirm.textContent = op === 'usb' ? '确认关闭至拔线或重启' : '确认暂停 ' + btn.textContent;
      };
      confirm.onclick = async () => {
        if (host !== F50API.state.host || confirm.disabled) return;
        confirm.disabled = true;
        choices.forEach(b => b.disabled = true);
        confirm.textContent = '正在提交…';
        try {
          if (g) await F50API.hotspot(op);
          else await F50API.enableWifi();
          const note = op === 'on' ? '已请求开启热点' : op === 'usb' ? '拔掉 USB 或重启后恢复热点' : '热点将在 ' + op + ' 分钟后恢复';
          logOp('设备', note);
          toast(note);
        } catch (e) {
          toast(pause && !g.usb ? '未收到确认，若 Wi-Fi 已断开请等待定时恢复' : e.message);
        } finally {
          if (confirm.isConnected) modal.close();
          setTimeout(() => pullSysinfo(true).catch(() => {}), 1500);
        }
      };
    },
    reboot() {
      openModal('确认重启中兴 F50？', `
        <p>设备将重启并保持默认进入 OpenWrt，约需 30–45 秒恢复网络。</p>
        <button class="primary" id="confirmReboot" style="background:var(--danger)">确认重启</button>
      `);
      $('#confirmReboot').onclick = async () => {
        modal.close();
        try {
          await F50API.rebootF50();
          logOp('设备', '已发送 F50 重启指令');
          toast('F50 正在重启，约 30 秒后可重新连接');
          updateConnUI('warn', '重启中…');
        } catch (e) { toast('重启指令失败：' + e.message); }
      };
    },
    refreshLog() { pullPwLog(); },
    clearLogs() { app.opsLog.length = 0; renderLogs(); },
    phone() {
      openModal('手机端实时预览', '<iframe title="手机端布局预览"></iframe>', 'preview');
      const frame = $('iframe');
      const src = window.__f50SelfHtml || ('<!doctype html>' + document.documentElement.outerHTML);
      frame.srcdoc = src;
    }
  };

  // Delegated event listeners (single listener = minimal memory footprint)
  let searchTimer = null;
  document.addEventListener('input', e => {
    if (e.target.id === 'nodeSearch') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        app.nodeSearch = e.target.value;
        app.nodeLimit = 60;
        renderNodes();
      }, 80);
    }
  });

  document.addEventListener('change', e => {
    if (e.target.dataset.policy!==undefined) {
      const pw=app.pw, group=pw.policy.groups[e.target.dataset.policy];
      prefs(pw).set(group.name,e.target.value);
      showDraft(pw);
      return;
    }
    const ruleId = e.target.dataset.shunt;
    if (ruleId) {
      const val = e.target.value;
      mutatePasswall(`分流规则 ${ruleId} 已更新`, () => F50API.setShuntRule(app.pw, ruleId, val));
    }
  });

  document.addEventListener('click', e => {
    // Check single-node URL test badge click first (inside .pick button)
    const ut = e.target.closest('[data-urltest]');
    if (ut) {
      e.stopPropagation();
      runSingleUrlTest(ut.dataset.urltest);
      return;
    }
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.center) { center.show(d.center); return; }
    if (d.provider) {switchProvider(d.provider);return;}
    if (d.detail !== undefined) {
      const p=app.pw.policy, label=p.groups[d.detail].name;
      const domains=[],ips=[];
      for (const r of p.rules) if (r.target===label) (r.field==='ip_list'?ips:domains).push(...r.items);
      if (p.fallback===label) domains.push('MATCH · 其余流量');
      showRuleDetail('',{label,domains,ips});
      return;
    }
    if (d.client) {
      const c = mergedClients().find(c => c.mac === d.client && c.ip === d.ip);
      if (c) clientDetail(c);
      return;
    }
    if (d.page) { goPage(d.page); return; }
    if (d.do && actions[d.do]) { actions[d.do](); return; }
    if (d.poll) {
      app.pollMode = d.poll;
      store.set('poll', d.poll);
      renderChart();
      startPoller();
      toast({ eco: '省电模式（5 秒）', realtime: '实时模式（2 秒）', paused: '已暂停实时曲线' }[d.poll]);
      return;
    }
    if (d.mode) {
      changeMode(d.mode);
      return;
    }
    if (d.nfilter !== undefined) {
      app.nodeFilter = d.nfilter;
      app.nodeLimit = 60;
      renderNodes();
      return;
    }
    if (d.fav) {
      if (app.favorites.has(d.fav)) app.favorites.delete(d.fav);
      else app.favorites.add(d.fav);
      store.set('favs', JSON.stringify([...app.favorites]));
      renderNodes();
      return;
    }
    if (d.picknode) {
      const n = app.pw?.nodeMap.get(d.picknode);
      if (!n) return;
      chooseNode(n);
      return;
    }
    if (d.ruleview) { showRuleDetail(d.ruleview); return; }
    if (d.subnodes) { openNodeGroup(d.subnodes); return; }
    if (d.updatesub) {
      mutatePasswall('已触发 PassWall 2 订阅更新', () => F50API.updateSubscription(d.updatesub));
      return;
    }
    if (d.testsite !== undefined) { runSiteTests([Number(d.testsite)]); return; }
    if (d.day !== undefined) { app.dayIdx = Number(d.day); renderTraffic(); return; }
    if (d.netmode) {
      if (d.netmode === app.lock?.mode?.label) return;
      const lbl = { auto: '自动模式', sa: '5G SA', nsa: '5G NSA', '4g': '仅 4G' }[d.netmode] || d.netmode;
      openModal('切换网络制式？', `
        <p>将把 F50 蜂窝网络切换为 <b>${lbl}</b>，切换期间移动网络会短暂重连约 3–8 秒。</p>
        <button class="primary" id="confirmNetMode">确认切换</button>
      `);
      $('#confirmNetMode').onclick = async () => {
        modal.close();
        try {
          await F50API.setNetworkMode(d.netmode);
          logOp('设备', '已切换网络制式 → ' + lbl);
          toast('已下发网络制式：' + lbl);
          setTimeout(() => Promise.allSettled([pullLock(true), pullCell(true)]), 3500);
        } catch (err) { toast('切换失败：' + err.message); }
      };
      return;
    }
    if (d.logtab) {
      app.logTab = d.logtab;
      renderLogs();
      if (d.logtab === 'pw') pullPwLog();
      return;
    }
  });

  // Boot sequence
  goPage('home');
  renderChart();
  renderProxyCard();
  renderQuickTiles();

  window.__f50Start = async (detectedHost) => {
    if (detectedHost) window.__f50DefaultHost = detectedHost;
    updateConnUI('', '未登录');
    // Only auto-open login modal in top-level window (avoid stealing focus in check/preview if needed)
    if (window === window.top && !window.__f50SkipAutoLogin) {
      openLoginModal();
    }
  };

  // Wait briefly for native host (Windows/Android) to inject detected gateway IP
  setTimeout(() => {
    if (!window.__f50Started) {
      window.__f50Started = true;
      window.__f50Start(window.__f50DefaultHost || '');
    }
  }, 120);
})();
