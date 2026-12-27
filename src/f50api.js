'use strict';
/**
 * F50-multilink 3.2.1 — Multi-Model OpenWrt CPE / Router + PassWall 2 Client
 * Supports:
 *  - ZTE F50 / MU300 / U30 Air / V50 (OpenWrt + mu300 plugins): full 5G telemetry, traffic, lock, hotspot guard, vault
 *  - Generic OpenWrt + PassWall 2 routers: automatic graceful degradation via standard ubus APIs
 *  - Zero-subprocess native bridge (Windows HttpClient / Android HttpURLConnection) with auto proxy bypass
 */
const F50Transport = (() => {
  const pending = new Map();
  let reqSeq = 1;

  // Resolve responses from native bridges (Windows WebView2 or Android JavascriptInterface)
  window.__f50NativeResolve = (id, status, body, err) => {
    const item = pending.get(id);
    if (!item) return;
    pending.delete(id);
    clearTimeout(item.timer);
    if (err) item.reject(new Error(err));
    else item.resolve({ status: Number(status) || 0, body: String(body ?? '') });
  };

  function getHostBridge() {
    if (window.F50Android && typeof window.F50Android.request === 'function') return 'android';
    if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') return 'windows';
    try {
      if (window !== window.top && window.parent && window.parent.__f50ProxyRequest) return 'iframe';
    } catch (_) {}
    return 'web';
  }

  function nativeRequest(opts) {
    const mode = getHostBridge();
    const timeout = opts.timeout || 9000;
    if (mode === 'iframe') {
      return window.parent.__f50ProxyRequest(opts);
    }
    if (mode === 'android' || mode === 'windows') {
      const id = 'r' + (reqSeq++);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('请求超时'));
        }, timeout + 1500);
        pending.set(id, { resolve, reject, timer });
        const payload = JSON.stringify({
          id,
          method: opts.method || 'GET',
          url: opts.url,
          headers: opts.headers || {},
          body: opts.body || '',
          timeout
        });
        if (mode === 'android') {
          window.F50Android.request(id, payload);
        } else {
          window.chrome.webview.postMessage('http:' + payload);
        }
      });
    }
    // Same-origin browser fallback
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    return fetch(opts.url, {
      method: opts.method || 'GET',
      headers: opts.headers || {},
      body: opts.method === 'POST' ? (opts.body || '') : undefined,
      credentials: 'include',
      redirect: 'error',
      signal: ctrl.signal
    }).then(async r => {
      clearTimeout(timer);
      return { status: r.status, body: await r.text() };
    }, err => {
      clearTimeout(timer);
      throw err;
    });
  }

  // Expose proxy helper so Windows Phone Preview iframe shares the host's native HTTP bridge
  window.__f50ProxyRequest = nativeRequest;

  return { nativeRequest, getHostBridge };
})();

// Each login owns its credentials, refresh promise and RPC state. Only the
// transport (including its monotonically increasing request IDs) is shared.
function createDeviceSession() {
  const { nativeRequest, getHostBridge } = F50Transport;
  const owner = Symbol('device');
  let password = '';
  let writing = false;
  let retired = false;
  const PLMN_MAP = {
    '46000': '中国移动', '46002': '中国移动', '46004': '中国移动', '46007': '中国移动', '46008': '中国移动',
    '46001': '中国联通', '46006': '中国联通', '46009': '中国联通',
    '46003': '中国电信', '46005': '中国电信', '46011': '中国电信',
    '46015': '中国广电'
  };
  const ACT_MAP = {
    0: '2G', 2: '3G', 7: '4G LTE', 10: '5G NSA', 11: '5G SA', 12: '5G SA', 13: '5G NSA'
  };
  const SHUNT_META = {
    CN: { label: '国内流量直连', desc: 'geosite:cn / geoip:cn 国内站点与 IP' },
    DirectFront: { label: '直连前置', desc: '优先直连的特定域名' },
    ProxyFront: { label: '代理前置', desc: '优先走代理的静态资源域名' },
    DirectGame: { label: '游戏下载直连', desc: 'Steam 国内 CDN 与国服游戏域名/IP' },
    ProxyGame: { label: '游戏商店代理', desc: 'Steam 商店/社区/创意工坊等' },
    OverseasAI: { label: '海外 AI 专用', desc: 'ChatGPT / Claude / Gemini / Perplexity / Cursor 等' },
    Iran: { label: 'Iran 规则', desc: '内置区域分流规则' },
    Russia: { label: 'Russia 规则', desc: '内置区域分流规则' },
    Russia_Block: { label: 'Russia Block', desc: '内置区域分流规则' }
  };
  const AI_DOMAINS = [
    'domain:openai.com', 'domain:chatgpt.com', 'domain:oaistatic.com', 'domain:oaiusercontent.com',
    'domain:anthropic.com', 'domain:claude.ai', 'domain:claude.com',
    'domain:gemini.google.com', 'domain:aistudio.google.com', 'domain:generativelanguage.googleapis.com',
    'domain:deepmind.com', 'domain:perplexity.ai', 'domain:grok.com', 'domain:x.ai',
    'domain:copilot.microsoft.com', 'domain:cursor.sh', 'domain:cursor.com'
  ].join('\n');
  const INFO_NODE_RE = /剩余流量|到期|过期|重置|官网|套餐|网址|订阅|流量|失联|联系|维护|通知/;

  const state = {
    host: '192.168.77.1',
    user: 'root',
    sid: '',
    luciOk: false,
    connected: false,
    lastError: '',
    rpcId: 1,
    slot: '0',
    board: null,
    deviceName: 'OpenWrt CPE',
    wanDev: '',
    caps: {
      mu300: null,    // null = unknown, true = ZTE F50/U30 Air mu300 firmware, false = generic OpenWrt
      passwall2: null // null = unknown, true/false
    }
  };

  function normalizeHost(raw) {
    const h = String(raw || '').trim().replace(/^http:\/\//i, '').replace(/\/$/, '');
    const match = /^((?:\d{1,3}\.){3}\d{1,3})(?::([1-9]\d{0,4}))?$/.exec(h);
    if (match && (!match[2] || Number(match[2]) <= 65535)) {
      const parts = match[1].split('.').map(Number);
      const [a, b] = parts;
      if (parts.join('.') === match[1] && parts.every(v => v <= 255) &&
          (a === 10 || (a === 172 && b >= 16 && b <= 31) ||
           (a === 192 && b === 168) || match[1] === '127.0.0.1')) return h;
    }
    throw Error('请输入私网 IPv4 或 127.0.0.1，可附端口，仅支持 HTTP');
  }

  function baseUrl() {
    if (retired) throw Error('设备已切换');
    return 'http://' + state.host;
  }

  function encodeForm(obj) {
    return Object.entries(obj).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  }

  function friendlyDeviceName(board) {
    if (!board) return 'OpenWrt CPE';
    const raw = `${board.model || ''} ${board.board_name || ''} ${board.hostname || ''}`;
    if (/(?:^|[^a-z0-9])u30(?:[\s_-]*air)?(?:$|[^a-z0-9])/i.test(raw)) return '中兴 U30 Air';
    if (/(?:^|[^a-z0-9])(?:v50|mu3351)(?:$|[^a-z0-9])/i.test(raw)) return '中兴 V50';
    if (/(?:^|[^a-z0-9])(?:f50|mu300|ums9620)(?:$|[^a-z0-9])/i.test(raw)) return '中兴 F50';
    return board.model || board.hostname || 'OpenWrt 设备';
  }

  function isMissingObjectErr(err) {
    const m = String(err?.message || err || '');
    return /not found|Object not found|Method not found|状态码 4|Access denied|-32000|-32601/i.test(m);
  }

  async function loginUbus(user, password) {
    const res = await nativeRequest({
      method: 'POST',
      url: baseUrl() + '/ubus',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: state.rpcId++,
        method: 'call',
        params: ['00000000000000000000000000000000', 'session', 'login', { username: user, password }]
      }),
      timeout: 6500
    });
    if (res.status !== 200) throw new Error('无法连接设备（HTTP ' + res.status + '）');
    const data = JSON.parse(res.body);
    if (!data.result || data.result[0] !== 0 || !data.result[1]?.ubus_rpc_session) {
      throw new Error('管理密码不正确');
    }
    return data.result[1].ubus_rpc_session;
  }

  async function loginLuci(user, password) {
    const res = await nativeRequest({
      method: 'POST',
      url: baseUrl() + '/cgi-bin/luci/',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: encodeForm({ luci_username: user, luci_password: password }),
      timeout: 6500
    });
    return res.status >= 200 && res.status < 400;
  }

  async function login(host, user, input) {
    state.host = normalizeHost(host);
    state.user = String(user || 'root').trim() || 'root';
    password = String(input || '');
    const sid = await loginUbus(state.user, password);
    state.sid = sid;
    try {
      state.luciOk = await loginLuci(state.user, password);
    } catch (_) {
      state.luciOk = false;
    }
    try {
      state.board = await ubus('system', 'board', {}, false);
      state.deviceName = friendlyDeviceName(state.board);
    } catch (_) {
      state.deviceName = 'OpenWrt 设备';
    }
    state.connected = true;
    state.lastError = '';
    return true;
  }

  let reloginPromise = null;
  async function ensureSession() {
    if (!password && !state.sid) throw new Error('请先登录设备');
    if (reloginPromise) return reloginPromise;
    if (writing) throw Error('写入期间会话失效，请重新登录并核对配置');
    reloginPromise = loginUbus(state.user, password).then(sid => {
      state.sid = sid;
      state.luciOk = false;
    }).finally(() => { reloginPromise = null; });
    return reloginPromise;
  }

  async function ubus(obj, method, params = {}, retry = true) {
    if (!state.sid) await ensureSession();
    const res = await nativeRequest({
      method: 'POST',
      url: baseUrl() + '/ubus',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: state.rpcId++,
        method: 'call',
        params: [state.sid, obj, method, params]
      }),
      timeout: 8000
    });
    if (res.status !== 200) throw new Error('设备响应异常 (' + res.status + ')');
    const data = JSON.parse(res.body);
    if (data.error) {
      if ((data.error.code === -32002 || /Access denied/i.test(data.error.message || '')) && retry && password) {
        await ensureSession();
        return ubus(obj, method, params, false);
      }
      throw Object.assign(new Error(data.error.message || 'ubus 错误 ' + data.error.code), { rpcRejected: true });
    }
    const r = data.result;
    if (!Array.isArray(r) || !Number.isInteger(r[0])) throw new Error('无效 ubus 返回');
    if (r[0] !== 0) {
      if (r[0] === 6 && retry && password) {
        await ensureSession();
        return ubus(obj, method, params, false);
      }
      throw Object.assign(new Error('操作返回状态码 ' + r[0]), { rpcRejected: true });
    }
    return r[1];
  }

  async function luciGet(path, timeout = 12000, retry = true) {
    if (!state.luciOk && password) {
      try { state.luciOk = await loginLuci(state.user, password); } catch (_) {}
    }
    const res = await nativeRequest({
      method: 'GET',
      url: baseUrl() + path,
      timeout
    });
    if ((res.status === 403 || (res.status === 200 && res.body.includes('luci_username'))) && retry && password) {
      state.luciOk = await loginLuci(state.user, password);
      return luciGet(path, timeout, false);
    }
    if (res.status !== 200) throw new Error('LuCI HTTP ' + res.status);
    return res.body;
  }

  function friendlySubName(remark, subObj) {
    return remark || (subObj && subObj.remark) || '默认分组';
  }

  function parsePasswall(uciValues, statusObj) {
    let globalSec = null, globalVal = {};
    let rulenode = null, forward = '';
    const routes = new Map();
    const rawSubs = [];
    const shuntRules = [];
    const nodes = [];
    const nodeMap = new Map();

    for (const [sec, v] of Object.entries(uciValues || {})) {
      const t = v['.type'];
      if (t === 'global') {
        globalSec = sec;
        globalVal = v;
      } else if (t === 'global_forwarding') {
        forward = v.tcp_proxy_way || '';
      } else if (t === 'subscribe_list') {
        rawSubs.push({
          id: sec,
          remark: v.remark || sec,
          displayName: friendlySubName(v.remark, v),
          remTraffic: v.rem_traffic || '',
          expiredDate: v.expired_date || '',
          userAgent: v.user_agent || '',
          count: 0
        });
      } else if (t === 'shunt_rules') {
        const dLines = String(v.domain_list || '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
        const iLines = String(v.ip_list || '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
        const meta = SHUNT_META[sec] || {};
        shuntRules.push({
          id: sec,
          remarks: v.remarks || sec,
          label: meta.label || v.remarks || sec,
          desc: meta.desc || (v.group ? '规则组 ' + v.group : '自定义分流规则'),
          group: v.group || '',
          domains: dLines,
          ips: iLines,
          count: dLines.length + iLines.length
        });
      } else if (t === 'nodes') {
        if (sec === 'rulenode' || v.protocol === '_shunt') {
          routes.set(sec, { ...v, id: sec });
          continue;
        }
        if (sec === 'examplenode' || String(v.protocol || '').startsWith('_')) continue;
        const remarks = v.remarks || sec;
        if (INFO_NODE_RE.test(remarks)) continue;
        const group = v.group || 'default';
        const node = {
          id: sec,
          name: remarks,
          group,
          groupLabel: friendlySubName(group),
          engine: v.type || 'sing-box',
          protocol: v.protocol || '',
          address: v.address || '',
          port: v.port || '',
          code: NodeTools.code(remarks)
        };
        nodes.push(node);
        nodeMap.set(sec, node);
      }
    }

    for (const s of rawSubs) {
      s.count = nodes.filter(n => n.group === s.remark).length;
    }

    const enabled = globalVal.enabled === '1';
    const rawNode = globalVal.node || '';
    rulenode = routes.get(rawNode) || routes.get('rulenode') || null;
    const isShunt = routes.has(rawNode);
    const mode = !enabled ? 'direct' : (isShunt ? 'rule' : 'all');
    const activeNodeId = isShunt ? rulenode.default_node : rawNode;

    const order = ['OverseasAI', 'CN', 'DirectFront', 'ProxyFront', 'DirectGame', 'ProxyGame'];
    shuntRules.sort((a, b) => {
      const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    return {
      owner, pwInstalled: true,
      globalSec, forward, routes,
      enabled,
      running: !!(statusObj && statusObj.global_status),
      mode,
      rawNode,
      activeNodeId,
      rulenode,
      subscriptions: rawSubs,
      shuntRules,
      nodes,
      nodeMap
    };
  }

  async function fetchPasswall() {
    try {
      const [uciRes, stText] = await Promise.all([
        ubus('uci', 'get', { config: 'passwall2' }),
        luciGet('/cgi-bin/luci/admin/services/passwall2/index_status', 6000).catch(() => '{}')
      ]);
      state.caps.passwall2 = true;
      let stObj = {};
      try { stObj = JSON.parse(stText); } catch (_) {}
      return parsePasswall(uciRes.values || {}, stObj);
    } catch (err) {
      if (isMissingObjectErr(err)) {
        state.caps.passwall2 = false;
        return {
          pwInstalled: false, globalSec: null, forward: '', routes: new Map(),
          enabled: false, running: false, mode: 'direct', rawNode: '', activeNodeId: '',
          rulenode: null, subscriptions: [], shuntRules: [], nodes: [], nodeMap: new Map()
        };
      }
      throw err;
    }
  }

  async function fetchRates() {
    if (state.caps.mu300 !== false) {
      try {
        const r = await ubus('mu300rates', 'rates', {});
        if (r && r.available) {
          state.caps.mu300 = true;
          return r;
        }
      } catch (err) {
        if (isMissingObjectErr(err)) state.caps.mu300 = false;
        else throw err;
      }
    }
    // Generic OpenWrt fallback using network.device.status
    const dev = state.wanDev;
    if (!dev) return null;
    try {
      const st = await ubus('network.device', 'status', { name: dev }, false);
      const stats = st?.statistics;
      if (!stats) return null;
      return {
        available: true,
        device: dev,
        boot_id: 'std-' + dev,
        ts: Date.now() / 1000,
        rx: Number(stats.rx_bytes) || 0,
        tx: Number(stats.tx_bytes) || 0
      };
    } catch (_) {
      return null;
    }
  }

  async function fetchGenericSysinfo() {
    const [board, sys, ifDump, leases, wifiDevs] = await Promise.all([
      state.board ? Promise.resolve(state.board) : ubus('system', 'board', {}, false).catch(() => ({})),
      ubus('system', 'info', {}, false).catch(() => ({})),
      ubus('network.interface', 'dump', {}, false).catch(() => ({ interface: [] })),
      ubus('luci-rpc', 'getDHCPLeases', {}, false).catch(() => ({ dhcp_leases: [] })),
      ubus('luci-rpc', 'getWirelessDevices', {}, false).catch(() => ({}))
    ]);
    state.board = board;
    state.deviceName = friendlyDeviceName(board);

    const ifaces = ifDump?.interface || [];
    const wan = ifaces.find(i => i.interface === 'wan' && i.up)
      || ifaces.find(i => (i.interface === 'wan' || i.interface === 'wwan' || /wan|modem|4g|5g/i.test(i.interface || '')) && i.up)
      || ifaces.find(i => i.interface === 'wan')
      || null;
    state.wanDev = wan?.l3_device || wan?.device || '';

    let wifi = { available: 0, enabled: 0, ssid: '--', band: '', width: '', channel: '--', clients: [] };
    for (const radio of Object.values(wifiDevs || {})) {
      const ap = (radio.interfaces || []).find(x => x.config?.mode === 'ap') || (radio.interfaces || [])[0];
      if (ap) {
        wifi = {
          available: 1,
          enabled: radio.up && !radio.disabled ? 1 : 0,
          ssid: ap.config?.ssid || '--',
          band: radio.config?.band || (Number(ap.iwinfo?.frequency) > 4000 ? '5g' : '2g'),
          width: radio.config?.htmode || '',
          channel: String(ap.iwinfo?.channel ?? radio.config?.channel ?? '--'),
          clients: []
        };
        break;
      }
    }

    const mem = sys?.memory || {};
    const lanList = (leases?.dhcp_leases || []).map(l => ({
      host: l.hostname || l.ipaddr || '--',
      ip: l.ipaddr || '--',
      mac: String(l.macaddr || '').toLowerCase(),
      left: l.expires
    }));

    return {
      generic: true,
      deviceName: state.deviceName,
      model: board?.model || 'OpenWrt',
      fw: board?.release?.description || 'OpenWrt',
      kernel: board?.kernel || '--',
      uptime: sys?.uptime || 0,
      mem: {
        total_kb: Math.round((mem.total || 0) / 1024),
        avail_kb: Math.round((mem.available || mem.free || 0) / 1024)
      },
      storage: null,
      temps: null,
      wan: wan ? {
        up: wan.up ? 1 : 0,
        uptime: wan.uptime || 0,
        proto: wan.proto || '',
        device: state.wanDev,
        ip4: wan['ipv4-address']?.[0]?.address || '',
        ip6: wan['ipv6-address']?.[0]?.address || '',
        dns: (wan['dns-server'] || []).join(', ')
      } : null,
      wifi,
      lan: { list: lanList },
      conns: null,
      traffic: { available: false }
    };
  }

  async function fetchSysinfo() {
    if (state.caps.mu300 !== false) {
      try {
        const info = await ubus('mu300dash', 'sysinfo', {});
        state.caps.mu300 = true;
        if (info && info.modem && info.modem.data_sim != null) {
          state.slot = String(info.modem.data_sim);
        }
        if (info?.wan?.device) state.wanDev = info.wan.device;
        info.deviceName = state.deviceName || friendlyDeviceName(state.board || info);
        return info;
      } catch (err) {
        if (isMissingObjectErr(err)) state.caps.mu300 = false;
        else throw err;
      }
    }
    return fetchGenericSysinfo();
  }

  async function fetchCellStatus() {
    if (state.caps.mu300 === false) return null;
    try {
      const st = await ubus('mu300status', 'status', { slot: state.slot });
      const cell = st.cell || st.sig || {};
      const plmn = cell.operator && cell.operator.plmn ? String(cell.operator.plmn) : '';
      const operator = (cell.operator && cell.operator.name) || PLMN_MAP[plmn] || (plmn ? 'PLMN ' + plmn : '移动网络');
      const actCode = cell.operator?.act ?? cell.reg5g?.act ?? cell.reg?.act;
      const rat = cell.sig_src === 'nr' ? (ACT_MAP[actCode] || '5G SA') : (ACT_MAP[actCode] || (cell.sig_src === 'lte' ? '4G LTE' : '蜂窝网络'));
      const sig = cell.sig || cell.nr || cell.lte || {};
      const bandPrefix = cell.sig_src === 'nr' ? 'n' : 'B';
      return {
        raw: st,
        info: st.info || null,
        operator,
        plmn,
        rat,
        cfun: cell.cfun,
        band: sig.band ? bandPrefix + sig.band : '--',
        bw: sig.bw_mhz ? sig.bw_mhz + ' MHz' : '--',
        pci: sig.pci ?? '--',
        rsrp: sig.rsrp != null ? Number(sig.rsrp) : null,
        rsrq: sig.rsrq != null ? Number(sig.rsrq) : null,
        sinr: sig.sinr != null ? Number(sig.sinr) : null,
        qos: cell.qos || null,
        neighCount: Array.isArray(cell.neigh) ? cell.neigh.length : 0
      };
    } catch (err) {
      if (isMissingObjectErr(err)) return null;
      throw err;
    }
  }

  async function fetchTraffic() {
    if (state.caps.mu300 === false) return { unsupported: true };
    try {
      return await ubus('mu300dash', 'traffic_get', { slot: state.slot });
    } catch (err) {
      if (isMissingObjectErr(err)) return { unsupported: true };
      throw err;
    }
  }

  async function setTrafficQuota(monthlyGb, resetDay = 1) {
    const payload = JSON.stringify({
      monthly_gb: Number(monthlyGb),
      reset_day: Number(resetDay) || 1
    });
    return ubus('mu300dash', 'traffic_set', { slot: state.slot, payload });
  }

  async function fetchLock() {
    if (state.caps.mu300 === false) return null;
    try {
      return await ubus('mu300dash', 'lock_get', { fresh: '0', slot: state.slot });
    } catch (err) {
      if (isMissingObjectErr(err)) return null;
      throw err;
    }
  }

  async function setNetworkMode(val) {
    return ubus('mu300dash', 'lock_set', { kind: 'mode', val, slot: state.slot });
  }

  async function center(op, value = {}) {
    if (!state.connected || retired || state.caps.mu300 === false) throw Error('请连接 F50');
    if (op === 'messages') return ubus('mu300dash', 'sms_list', { page: String(value.page), slot: state.slot });
    if (op === 'message') return ubus('mu300dash', 'sms_show', { id: String(value.id), slot: state.slot });
    const write = !['summary', 'usage', 'scan', 'ad', 'remote', 'wifi'].includes(op);
    if (writing) throw Error('正在应用设置，请稍后再试');
    if (!state.sid) await ensureSession();
    if (retired || writing) throw Error('会话已切换或正在应用设置');
    if (write) writing = true;
    try {
      const res = await nativeRequest({
        method: 'POST', url: baseUrl() + '/cgi-bin/f50-center',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sid: state.sid, op, value }), timeout: 15000
      });
      if (res.status !== 200 || !res.body.trim().startsWith('{')) throw Error('未检测到随身中心组件，请先部署路由端 f50-center 服务');
      const data = JSON.parse(res.body);
      if (data.ok !== true) throw Error(({
        auth: '登录已过期，请重新登录', usb: '仅限当前 USB 管理连接', busy: '有其他配置正在更改',
        offline: '该服务未启动或组件未就绪', invalid: '参数无效', unsafe: '当前固件缺少安全切换条件', failed: '操作未完成，请刷新状态'
      })[data.error] || '路由端没有确认操作');
      return data;
    } finally { if (write) writing = false; }
  }

  async function hotspot(op = 'status', retry = true) {
    if (!['status', 'on', '30', '60', '120', 'usb'].includes(op)) throw Error('无效的热点操作');
    if (!state.sid) await ensureSession();
    const res = await nativeRequest({
      method: 'POST', url: baseUrl() + '/cgi-bin/f50-hotspot',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: state.sid, op }), timeout: 8500
    });
    if (res.status !== 200) throw Error('热点保护服务不可用');
    const r = JSON.parse(res.body);
    if (r?.error === 'auth' && retry && password) {
      await ensureSession();
      return hotspot(op, false);
    }
    if (r?.ok !== true) throw Error(({
      usb: '当前未通过 USB 管理，已阻止关闭', busy: '热点状态已改变，请刷新',
      auth: '请重新登录设备', offline: '热点保护服务未就绪'
    })[r?.error] || '热点请求未完成');
    if (op === 'status' && (typeof r.up !== 'boolean' || typeof r.usb !== 'boolean' ||
        !['idle', 'usb', 'timer', 'restore'].includes(r.mode))) throw Error('无法确认热点保护状态');
    return r;
  }

  async function enableWifi() {
    if (state.caps.mu300 !== false) {
      const r = await ubus('mu300dash', 'act', { op: 'wifi', arg: 'on', slot: state.slot });
      if (!Number(r?.ok)) throw Error('无法开启热点');
      return;
    }
    await ubus('network.wireless', 'up', {});
  }

  async function rebootF50() {
    if (state.caps.mu300 !== false) {
      return ubus('mu300dash', 'act', { op: 'reboot', arg: '' });
    }
    return ubus('system', 'reboot', {});
  }

  // Do not retry a transaction with another SID: UCI staging is session scoped.
  function transaction(stage, apply = () => true) {
    return async (pw, ...args) => {
      if (writing || !state.connected || pw?.owner !== owner)
        throw Error('设备已切换或正在写入，请稍后刷新');
      writing = true;
      const config = 'passwall2';
      let dirty = false, submitting = false;
      const call = (method, params) => ubus('uci', method, params, false);
      const edit = (method, params) => {
        dirty = true;
        return call(method, { ...params, config });
      };
      try {
        if (reloginPromise) await reloginPromise;
        const changes = (await call('changes', {}))?.changes;
        if (!changes || typeof changes !== 'object' ||
            Object.values(changes).some(v => !v || Object.keys(v).length))
          throw Error('无法确认路由器无待提交设置，请先在管理页处理');
        await stage(edit, pw, ...args);
        submitting = true;
        if (apply(pw)) await call('apply', { rollback: false });
        else await call('commit', { config });
      } catch (err) {
        if (!dirty) throw err;
        if (submitting && !err.rpcRejected)
          throw Error('提交结果未知，请先回读路由器配置，勿重复提交');
        try { await call('revert', { config }); }
        catch (_) { throw Error('未能撤回待提交设置，请检查路由器'); }
        if (submitting) throw Error('提交失败，已请求撤回待提交设置，请核对实际配置');
        throw err;
      } finally {
        writing = false;
      }
    };
  }

  // Install isolated sections only on explicit confirmation. Leave existing shunts intact.
  const installPolicy = transaction(async (edit, pw, plan) => {
    if (!pw.globalSec || !pw.policy || plan.name !== pw.policy.key) throw Error('请重新读取订阅');
    const config = 'passwall2';
    const current = (await ubus('uci', 'get', { config }, false)).values;
    if (!current[pw.sub.id] || current[pw.sub.id].remark !== pw.sub.remark ||
        current[pw.globalSec]?.node !== pw.rawNode) throw Error('订阅或出口已变化，请刷新');
    const jobs = [...plan.sections.map(x => ({ ...x, type: 'shunt_rules' })),
      { type: 'nodes', name: plan.name, values: plan.route }];
    for (const [name, row] of Object.entries(current)) {
      if (row['.type'] === 'shunt_rules' && row.group === plan.name && !plan.sections.some(s => s.name === name))
        throw Error('发现额外的同名规则，请检查路由器');
    }
    for (const job of jobs) {
      const old = current[job.name];
      if (old && (old['.type'] !== job.type || old.remarks !== job.values.remarks ||
          (old.group || old.shunt_group) !== plan.name)) throw Error('分组名称冲突，已停止写入');
    }
    for (const k of ['default_node', ...plan.sections.map(x => x.name)]) {
      const id = plan.route[k];
      if (!['_direct', '_blackhole'].includes(id) &&
          (!pw.nodeMap.has(id) || current[id]?.group !== pw.sub.remark || current[id]?.remarks !== pw.nodeMap.get(id).name))
        throw Error('节点已变化，请刷新后重选');
    }
    for (const { type, name, values } of jobs) {
      const old = current[name];
      if (!old) await edit('add', { type, name, values });
      else if (Object.keys(values).some(k => values[k] !== old[k]))
        await edit('set', { section: name, values });
    }
    await edit('set', { section: pw.globalSec, values: { enabled: '1', node: plan.name } });
    const staged = (await ubus('uci', 'get', { config }, false)).values;
    if (staged[pw.globalSec]?.node !== plan.name || jobs.some(j =>
      Object.entries(j.values).some(([k, v]) => staged[j.name]?.[k] !== v)))
      throw Error('写入校验未通过');
  });

  const applyPasswallMode = transaction(async (edit, pw, nextMode, nodeId) => {
    if (!pw || !pw.globalSec) throw new Error('未读到 PassWall 2 全局配置');
    const chosenId = nodeId || pw.activeNodeId;
    const chosenNode = pw.nodeMap.get(chosenId);

    if (nextMode === 'direct') {
      await edit('set', {
        section: pw.globalSec,
        values: { enabled: '0' }
      });
      return;
    }

    if (!chosenNode) throw new Error('请先选择本订阅的代理节点');

    if (nextMode === 'all') {
      await edit('set', {
        section: pw.globalSec,
        values: { enabled: '1', node: chosenNode.id }
      });
      return;
    }

    const rn = pw.routes.get('rulenode');
    if (!rn || pw.foreign) throw Error('请在分流规则中应用当前订阅');
    const rnVals = {
      type: chosenNode.engine || 'sing-box',
      protocol: '_shunt',
      default_node: chosenNode.id,
      PrivateIP: '_direct'
    };
    if (!rn.CN) rnVals.CN = '_direct';
    if (!rn.DirectFront) rnVals.DirectFront = '_direct';
    if (!rn.DirectGame) rnVals.DirectGame = '_direct';
    if (!rn.ProxyFront) rnVals.ProxyFront = '_default';
    if (!rn.ProxyGame) rnVals.ProxyGame = '_default';

    await edit('set', { section: rn.id, values: rnVals });
    await edit('set', { section: pw.globalSec, values: { enabled: '1', node: rn.id } });
  });

  const selectNode = transaction(async (edit, pw, nodeId) => {
    if (!pw || !pw.globalSec) throw new Error('未读到 PassWall 2 配置');
    const node = pw.nodeMap.get(nodeId);
    if (!node) throw new Error('节点不存在');

    if (pw.mode === 'rule' && pw.rulenode) {
      await edit('set', {
        section: pw.rulenode.id,
        values: { default_node: node.id, type: node.engine || 'sing-box' }
      });
    } else {
      await edit('set', {
        section: pw.globalSec,
        values: { node: node.id }
      });
    }
  }, pw => pw.enabled);

  const setShuntRule = transaction(async (edit, pw, ruleId, targetVal) => {
    if (!pw || !pw.rulenode) throw new Error('未找到 PassWall 2 分流节点');
    if (!['_direct', '_blackhole', '_default', 'nil'].includes(targetVal) && !pw.nodeMap.has(targetVal))
      throw Error('此节点不属于当前订阅');
    const vals = {};
    vals[ruleId] = targetVal;
    await edit('set', { section: pw.rulenode.id, values: vals });
  }, pw => pw.enabled && pw.mode === 'rule');

  const addOverseasAIRule = transaction(async (edit, pw) => {
    await edit('add', {
      type: 'shunt_rules',
      name: 'OverseasAI',
      values: { remarks: '海外AI', network: 'tcp,udp', group: 'CN', domain_list: AI_DOMAINS }
    });
    if (pw && pw.rulenode) {
      await edit('set', { section: pw.rulenode.id, values: { OverseasAI: '_default' } });
    }
  }, pw => pw.enabled && pw.mode === 'rule');

  async function tcpingNode(node) {
    if (!node || !node.address || !node.port) return null;
    const qs = 'address=' + encodeURIComponent(node.address) + '&port=' + encodeURIComponent(node.port) + '&type=tcping';
    const text = await luciGet('/cgi-bin/luci/admin/services/passwall2/ping_node?' + qs, 6500);
    const data = JSON.parse(text);
    const v = data.ping != null && String(data.ping).trim() !== '' ? Math.round(parseFloat(data.ping)) : null;
    return Number.isFinite(v) ? v : null;
  }

  async function urltestNode(nodeId) {
    const text = await luciGet('/cgi-bin/luci/admin/services/passwall2/urltest_node?id=' + encodeURIComponent(nodeId), 10000);
    const data = JSON.parse(text);
    const v = data.use_time != null && String(data.use_time).trim() !== '' ? Math.round(parseFloat(data.use_time)) : null;
    return Number.isFinite(v) ? v : null;
  }

  async function testSite(type, url) {
    const qs = 'type=' + encodeURIComponent(type) + '&url=' + encodeURIComponent(url);
    const text = await luciGet('/cgi-bin/luci/admin/services/passwall2/connect_status?' + qs, 10000);
    const data = JSON.parse(text);
    if (data.status === false || data.use_time == null || String(data.use_time).trim() === '') return null;
    const v = Math.round(parseFloat(data.use_time));
    return Number.isFinite(v) ? v : null;
  }

  async function updateSubscription(subId) {
    if (subId === 'all') {
      await luciGet('/cgi-bin/luci/admin/services/passwall2/subscribe_manual_all', 25000);
    } else {
      await luciGet('/cgi-bin/luci/admin/services/passwall2/subscribe_manual?section=' + encodeURIComponent(subId), 25000);
    }
  }

  async function fetchPasswallLog() {
    return luciGet('/cgi-bin/luci/admin/services/passwall2/get_log', 6000);
  }

  return {
    state,
    getHostBridge,
    normalizeHost,
    login,
    retire() { retired = true; password = state.sid = ''; state.connected = false; },
    isWriting: () => writing,
    center,
    fetchRates,
    fetchSysinfo,
    fetchCellStatus,
    fetchTraffic,
    setTrafficQuota,
    fetchLock,
    setNetworkMode,
    hotspot,
    enableWifi,
    rebootF50,
    fetchPasswall,
    installPolicy,
    applyPasswallMode,
    selectNode,
    setShuntRule,
    addOverseasAIRule,
    tcpingNode,
    urltestNode,
    testSite,
    updateSubscription,
    fetchPasswallLog
  };
}

const F50API = (() => {
  let connecting = false;
  const api = {};
  let retire;
  function activate({ login, retire: close, ...session }) {
    retire = close;
    Object.assign(api, session);
  }
  activate(createDeviceSession());
  api.connect = async (host, user, password) => {
    if (connecting || api.isWriting()) throw Error('正在连接或写入，请稍后切换设备');
    connecting = true;
    retire();
    try {
      const next = createDeviceSession();
      await next.login(host, user, password);
      activate(next);
      return true;
    } finally {
      connecting = false;
    }
  };
  return api;
})();
