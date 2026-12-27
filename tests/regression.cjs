// F50 Multilink v3.2.1 comprehensive offline regression suite.
// Covers: 26 device viewports, safe-area & IME, ZTE F50 / Generic OpenWrt / No-PassWall2 modes,
// multi-subscription isolation & rollback, hotspot anti-lockout guard, and clean preview screenshots.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const htmlFile = path.resolve(root, process.env.F50_DIST || 'dist-v3.2', 'F50-Multilink.html');
assert.ok(fs.existsSync(htmlFile), 'Build first: python -B build.py');
const fileUrl = pathToFileURL(htmlFile).href;
const wantShots = process.argv.includes('--shots');
const tmpDir = path.resolve(root, 'work', 'ui-check-tmp');
fs.mkdirSync(tmpDir, { recursive: true });

// 26 viewports covering compact phones, mainstream/Pro Max phones, landscape phones,
// foldable cover & inner screens, portrait & landscape tablets, split windows, 1080p & 2K desktops.
const VIEWS = [
  // Phones portrait
  [320, 568, true], [360, 740, true], [360, 800, true],
  [390, 844, true], [393, 873, true], [412, 915, true], [430, 932, true],
  // Phones landscape
  [740, 360, true], [844, 390, true], [873, 393, true], [932, 430, true],
  // Foldables (cover & unfolded)
  [320, 680, true], [673, 841, true], [717, 512, true], [768, 900, true],
  // Tablets portrait & landscape
  [768, 1024, true], [800, 1280, true], [890, 1333, true],
  [1024, 768, true], [1333, 890, true], [1600, 1068, true],
  // Desktops & split windows
  [700, 900, false], [1024, 640, false], [1366, 850, false],
  [1920, 1080, false], [2560, 1440, false],
];

async function installF50Fixture() {
  const traffic = { available: true, month_used: 84600000000, monthly_limit: 268435456000, today_used: 2530000000 };
  const list = ['Pixel 9 Pro', 'Tablet Pro 12', 'Workstation-USB', 'Living-Room-TV'].map((host, i) => ({
    host, mac: '02:00:00:00:00:0' + (i + 1), ip: '192.168.77.' + (i === 2 ? 200 : 13 + i)
  }));
  const info = {
    deviceName: 'ZTE F50',
    model: 'ZTE F50',
    kernel: '6.12.58', uptime: 124223,
    mem: { total_kb: 516096, avail_kb: 207872 },
    storage: { total_kb: 786432, used_kb: 249856 },
    temps: { soc: 44.5, modem: 42.0 },
    boot: { default: 'linux' },
    wifi: { enabled: true, ssid: 'F50-Multilink-5G', band: '5g', width: '80 MHz', channel: 44, clients: list.slice(0, 2) },
    lan: { list }, conns: 106, wan: { up: true, ip4: '192.0.2.9' }, traffic
  };
  const nodes = [];
  for (let i = 0; i < 16; i++) {
    const c = ['sg', 'hk', 'jp', 'us'][i % 4];
    const cn = ['新加坡', '香港', '日本', '美国'][i % 4];
    nodes.push({ id: 'a' + i, code: c, name: `${cn} 0${1 + Math.floor(i / 4)} | ${c.toUpperCase()}`, engine: 'sing-box', group: 'SubAlpha', groupLabel: 'SubAlpha', protocol: 'Shadowsocks' });
  }
  for (let i = 0; i < 8; i++) {
    const c = ['hk', 'tw', 'jp', 'sg'][i % 4];
    const cn = ['香港', '台湾', '日本', '新加坡'][i % 4];
    nodes.push({ id: 'b' + i, code: c, name: `${cn} Lite 0${i + 1}`, engine: 'Xray', group: 'SubBeta', groupLabel: 'SubBeta', protocol: 'VLESS' });
  }
  const pw = {
    pwInstalled: true,
    enabled: true, mode: 'rule', running: true, activeNodeId: 'a0',
    nodes, nodeMap: new Map(nodes.map(n => [n.id, n])),
    subscriptions: [
      { remark: 'SubAlpha', id: 'subA', count: 16, displayName: 'SubAlpha' },
      { remark: 'SubBeta', id: 'subB', count: 8, displayName: 'SubBeta' },
    ],
    shuntRules: [{ id: 'OverseasAI', label: '海外 AI', desc: 'OpenAI / Claude / Gemini', count: 14 }],
    rulenode: { default_node: 'a0' }
  };
  window.stress = () => {
    list[0].host = 'LongDeviceName' + 'AB'.repeat(24);
    list[0].ip = '2001:0db8:1234:5678:90ab:cdef:1234:1234';
    info.wifi.ssid = 'Multilink-' + 'W'.repeat(24);
    nodes[1].name = 'UltraLongNodeName-' + 'Wide'.repeat(16);
    pw.subscriptions[0].displayName = 'LongSubscription-' + 'XYZ'.repeat(10);
  };
  let rateTick = 0;
  Object.assign(F50API, {
    connect: async host => Object.assign(F50API.state, {
      connected: true, host, deviceName: 'ZTE F50', model: 'ZTE F50',
      caps: { mu300: true, passwall2: true }
    }),
    fetchSysinfo: async () => info,
    fetchCellStatus: async () => ({ operator: '5G Carrier', plmn: '46000', rat: '5G SA', band: 'n41', bw: '100 MHz', rsrp: -84, sinr: 20, rsrq: -9, pci: 421 }),
    fetchLock: async () => ({ mode: { label: 'auto' } }),
    fetchPasswall: async () => pw,
    fetchRates: async () => {
      rateTick++;
      return { available: true, boot_id: 'mock', ts: 1000 + rateTick * 2, rx: rateTick * 4200000, tx: rateTick * 1150000 };
    },
    fetchTraffic: async () => ({ status: traffic, days: [] }),
  });
  await window.__f50Start('192.168.77.1');
  document.querySelector('#loginForm input[type=password]').value = 'offline';
  document.querySelector('#loginForm').requestSubmit();
}

async function checkLayout(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const bad = [...document.querySelectorAll('header,header *,aside,nav,main section:not([hidden]),section:not([hidden]) *,dialog[open],dialog[open] *')]
      .filter(el => el instanceof HTMLElement && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !el.matches('input,select,small,.hero,.nodetext b,#quick b,.hostTxt'))
      .map(el => (el.id || el.className || el.tagName) + '+' + (el.scrollWidth - el.clientWidth));
    return { width: root.scrollWidth, inner: innerWidth, x: scrollX, bad: bad.slice(0, 6) };
  });
}

async function runViewportSuite(browser) {
  const fails = [];
  const errors = [];
  for (const [w, h, mobile] of VIEWS) {
    const dpr = (w === 393 || w === 873) ? 2.5 : (w === 890 || w === 1333) ? 2 : 1;
    const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
    p.on('pageerror', e => errors.push(`${w}x${h}: ${e.message}`));
    await p.route(/^https?:/, r => { errors.push(`unexpected net ${r.url()}`); return r.abort(); });
    await p.addInitScript(() => { window.__f50Started = true; window.F50Android = { setTheme: () => {} }; });
    await p.goto(fileUrl);
    await p.evaluate(installF50Fixture);
    await p.waitForSelector('dialog', { state: 'hidden' });
    await p.evaluate(() => document.querySelector('.toast')?.classList.remove('show'));

    const go = id => p.evaluate(id => document.querySelector(`nav [data-page=${id}]`).click(), id);
    const verify = async tag => {
      const r = await checkLayout(p);
      if (r.width > w || r.inner !== w || r.x || r.bad.length) fails.push([`${w}x${h}`, tag, r]);
    };

    await go('device');
    await p.waitForSelector('[data-netmode]');
    await verify('device-normal');

    // Safe-area & IME check on portrait phones
    if (w === 393 && h === 873) {
      await p.evaluate(() => {
        const s = document.documentElement.style;
        s.setProperty('--safe-top', '44px');
        s.setProperty('--safe-bottom', '28px');
        s.setProperty('--safe-left', '12px');
        s.setProperty('--safe-right', '12px');
      });
      await verify('safe-area');
      await p.evaluate(() => document.documentElement.classList.add('ime-open'));
      const navDisplay = await p.evaluate(() => getComputedStyle(document.querySelector('aside')).display);
      assert.equal(navDisplay, 'none', 'aside/bottom nav must hide when IME is open');
      await p.evaluate(() => {
        document.documentElement.classList.remove('ime-open');
        const s = document.documentElement.style;
        s.removeProperty('--safe-top'); s.removeProperty('--safe-bottom');
        s.removeProperty('--safe-left'); s.removeProperty('--safe-right');
      });
    }

    if (wantShots && ((w === 393 && h === 873) || (w === 1333 && h === 890) || (w === 873 && h === 393) || (w === 1366 && h === 850))) {
      const shot = name => p.screenshot({ path: path.join(tmpDir, `${name}-${w}.png`), animations: 'disabled', scale: 'css' });
      await shot('device');
      await go('home');
      // Verify PassWall 2 card is active (never falsely '未安装')
      assert.equal(await p.locator('#corePill').innerText(), '运行中');
      await shot('home');
      await go('rules'); await shot('rules');
      await go('nodes'); await shot('nodes');
      if (w === 1366) {
        await p.click('[data-do=theme]');
        await go('home'); await shot('home-dark');
        await p.click('[data-do=theme]');
      }
      await go('device');
    }

    // Stress overflow check across all 9 views + clients dialog
    await p.evaluate(() => window.stress());
    for (const id of ['device', 'home', 'rules', 'subs', 'nodes', 'traffic', 'logs', 'tests', 'more']) {
      await go(id);
      await verify(id);
    }
    await go('home');
    await p.click('[data-do=clients]');
    await verify('clients-dialog');
    await p.click('dialog [data-do=close]');
    await p.close();
  }
  console.log(`[Viewports] checked ${VIEWS.length} sizes x 10 views | fails=${fails.length} errors=${errors.length}`);
  if (fails.length) console.error('Layout failures:', JSON.stringify(fails.slice(0, 10)));
  if (errors.length) console.error('Page errors:', errors.slice(0, 10));
  assert.equal(fails.length, 0);
  assert.equal(errors.length, 0);

  if (wantShots) {
    const outDir = path.resolve(root, 'docs', 'screenshots');
    fs.mkdirSync(outDir, { recursive: true });
    const comp = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const img = n => 'data:image/png;base64,' + fs.readFileSync(path.join(tmpDir, n + '.png')).toString('base64');
    await comp.setContent(`
      <style>
        *{box-sizing:border-box}
        body{margin:0;padding:30px 42px;background:linear-gradient(135deg,#e6f0f5,#dde9f0);color:#122b3e;font:16px "Segoe UI","Microsoft YaHei UI",sans-serif}
        header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:22px}
        header b{font-size:28px;letter-spacing:-0.5px}
        header span{color:#466377;font-size:15px}
        main{display:grid;grid-template-columns:360px 360px 1fr;gap:28px;align-items:start}
        .card img{width:100%;display:block;border-radius:18px;box-shadow:0 10px 28px rgba(18,43,62,.14)}
        .card p{margin:10px 0 0;color:#3c5b6e;font-weight:600;font-size:14px}
        .right{display:grid;gap:20px}
      </style>
      <header>
        <b>F50 Multilink 3.1</b>
        <span>OpenWrt / 5G CPE 多端控制台 · Windows / Android / 平板 / 折叠屏 · 示例数据</span>
      </header>
      <main>
        <div class="card"><img src="${img('home-393')}"><p>手机 · 代理总览与订阅切换</p></div>
        <div class="card"><img src="${img('rules-393')}"><p>手机 · 通用分流策略组</p></div>
        <div class="right">
          <div class="card"><img src="${img('device-1333')}" style="max-height:460px;object-fit:cover;object-position:top"><p>平板 / 桌面浅色 · 设备状态与热点保护</p></div>
          <div class="card"><img src="${img('home-dark-1366')}" style="max-height:380px;object-fit:cover;object-position:top"><p>桌面深色模式 · 随系统或一键切换</p></div>
        </div>
      </main>
    `);
    const outPath = path.join(outDir, 'preview-multi-device.png');
    await comp.screenshot({ path: outPath });
    await comp.close();
    console.log(`[Shots] Saved clean preview to ${outPath}`);
  }
}

async function runMultiModelAndIsolationSuite(browser) {
  // 1) Generic OpenWrt WITH PassWall 2 (NO mu300dash / mu300rates / mu300cell)
  {
    const db = {
      global: { '.type': 'global', enabled: '0', node: 'rulenode' },
      rulenode: { '.type': 'nodes', protocol: '_shunt', default_node: 'SubAlpha0' },
      subA: { '.type': 'subscribe_list', remark: 'SubAlpha' },
      subB: { '.type': 'subscribe_list', remark: 'SubBeta' },
    };
    for (const g of ['SubAlpha', 'SubBeta']) {
      for (let i = 0; i < 8; i++) {
        db[g + i] = { '.type': 'nodes', type: g === 'SubAlpha' ? 'sing-box' : 'Xray', protocol: 'trojan', group: g, remarks: ['新加坡', '香港', '日本', '美国'][i % 4] + ' ' + (i + 1) };
      }
    }
    const p = await browser.newPage({ viewport: { width: 393, height: 873 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.route(/^https?:/, r => { errors.push(`unexpected net ${r.url()}`); return r.abort(); });
    await p.addInitScript(initialDb => {
      window.__f50Started = true;
      localStorage.setItem('f50_remember', '1');
      localStorage.setItem('f50_pwd', 'old-test-secret');
      localStorage.setItem('f50_recent_devices', JSON.stringify([{host:'192.168.2.1', user:'root', name:'B'}]));
      window.db = initialDb;
      window.writeHosts = [];
      window.loginCount = 0;
      window.uciCalls = [];
      window.failUciAdd = false;
      window.F50Android = {
        setTheme() {},
        request(id, raw) {
          const req = JSON.parse(raw);
          const reply = (status, body) => window.__f50NativeResolve(id, status, typeof body === 'string' ? body : JSON.stringify(body), '');
          if (req.url.endsWith('/cgi-bin/luci/')) return reply(302, '');
          if (req.url.includes('node_status')) return reply(200, { global_status: true });
          if (req.url.endsWith('/ubus')) {
            const [, obj, fn, args] = JSON.parse(req.body).params;
            if (obj === 'session' && fn === 'login') window.loginCount++;
            if (obj === 'session' && fn === 'login') return reply(200, { result: [0, { ubus_rpc_session: '0123456789abcdef0123456789abcdef' }] });
            if (obj === 'system' && fn === 'board') return reply(200, { result: [0, { model: 'GL.iNet GL-MT3000', kernel: '6.6.30', release: { description: 'OpenWrt 24.10' } }] });
            if (obj === 'system' && fn === 'info') return reply(200, { result: [0, { uptime: 86400, memory: { total: 536870912, available: 268435456 } }] });
            if (obj === 'network.interface' && fn === 'dump') return reply(200, { result: [0, { interface: [{ interface: 'wan', up: true, 'ipv4-address': [{ address: '203.0.113.10' }] }] }] });
            if (obj === 'luci-rpc' && fn === 'getDHCPLeases') return reply(200, { result: [0, { dhcp_leases: [{ hostname: 'Laptop-01', ipaddr: '192.168.1.50', macaddr: '02:11:22:33:44:55' }] }] });
            if (obj === 'luci-rpc' && fn === 'getWirelessDevices') return reply(200, { result: [0, { radio0: { up: true, config: { band: '5g', htmode: 'HE80', channel: '36' }, interfaces: [{ config: { ssid: 'OpenWrt-5G', disabled: false } }] } }] });
            if (obj.startsWith('mu300')) return reply(200, { error: { code: -32000, message: 'Object not found' } });
            if (obj === 'uci') {
              uciCalls.push(fn);
              if (fn !== 'get' && fn !== 'changes') writeHosts.push(new URL(req.url).host);
              if (fn === 'apply' && window.applyError === 'reject') return reply(200, { result: [1] });
              if (fn === 'apply' && window.applyError === 'lost') return window.__f50NativeResolve(id, 0, '', 'timeout');
              if (fn === 'revert' && args.config !== 'passwall2') throw Error('Unscoped revert');
              if (fn === 'get') return reply(200, { result: [0, { values: db }] });
              if (fn === 'changes') return reply(200, { result: [0, { changes: window.pendingChanges || {} }] });
              if (fn === 'revert' || fn === 'apply' || fn === 'commit') return reply(200, { result: [0, {}] });
              if (fn === 'add') {
                if (window.failUciAdd || db[args.name]) return reply(200, { result: [1] });
                db[args.name] = { '.type': args.type, ...args.values };
                if (window.holdFirstAdd) {
                  window.holdFirstAdd = false;
                  window.releaseAdd = () => reply(200, { result: [0, {}] });
                  return;
                }
                return reply(200, { result: [0, {}] });
              }
              if (fn === 'set') { Object.assign(db[args.section], args.values); return reply(200, { result: [0, {}] }); }
            }
            return reply(200, { error: { code: -32000, message: 'Method not found' } });
          }
          return reply(404, '');
        }
      };
    }, db);

    await p.goto(fileUrl);
    await p.evaluate(() => window.__f50Start('192.168.1.1'));
    const password = p.locator('#loginForm input[type=password]');
    assert.deepEqual(await p.evaluate(() => [loginCount, localStorage.getItem('f50_remember'),
      localStorage.getItem('f50_pwd')]), [0, null, null]);
    assert.equal(await password.inputValue(), '');
    await password.fill('must-clear');
    await p.click('[data-fillhost]');
    assert.equal(await password.inputValue(), '');
    await password.fill('must-clear');
    await p.fill('#loginForm input[name=host]', '192.168.1.1');
    assert.equal(await password.inputValue(), '');
    await password.fill('testpass');
    assert.deepEqual(await p.evaluate(() => ['127.0.0.1', '10.2.3.4:8080', '172.16.0.1', '172.31.0.1',
      '172.32.0.1', '127.0.0.2', 'foo.lan', 'test.local', 'localhost', '10.0.0.256', '010.0.0.1',
      '10.0.0.1:0', '10.0.0.1:65536', 'https://10.0.0.1', 'user@10.0.0.1'].map(host => {
      try { F50API.normalizeHost(host); return true; } catch { return false; }
    })), [true, true, true, true, ...Array(11).fill(false)]);
    await p.click('#loginForm button[type=submit]');
    await p.waitForSelector('dialog', { state: 'hidden' });
    await p.waitForSelector('#scopeBar');

    // Verify generic OpenWrt model detection & graceful mu300 degradation (no red sync error banner)
    const modelText = await p.locator('#heroModel').innerText();
    assert.ok(modelText.includes('GL-MT3000'), `Expected generic OpenWrt model, got: ${modelText}`);
    const syncHidden = await p.locator('#syncNotice').isHidden();
    assert.equal(syncHidden, true, 'Generic OpenWrt without mu300 must not show sync error banner');

    // Verify recentDevices stored ONLY host/user/name and ZERO password
    const savedRaw = await p.evaluate(() => localStorage.getItem('f50_recent_devices') || '');
    assert.ok(savedRaw.includes('192.168.1.1') && savedRaw.includes('GL-MT3000'), `Unexpected recent_devices: ${savedRaw}`);
    assert.ok(!savedRaw.includes('testpass'));
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('testpass')), false);

    // Verify open-source default policy template & multi-subscription isolation + rollback
    const goto = id => p.click(`nav button[data-page=${id}]`);
    const pick = name => p.locator('#scopeBar button').filter({ hasText: name }).click();

    await goto('home');
    assert.notEqual(await p.locator('#corePill').innerText(), '未安装', 'Installed PassWall 2 must not be shown as uninstalled');

    await goto('rules');
    assert.equal(await p.locator('[data-policy]').count(), 7, 'Default generic policy has 7 groups');

    // Foreign-node cross-subscription guard + rollback on UCI add error
    await p.evaluate(async () => {
      const pw = Routing.scope(await F50API.fetchPasswall(), 'SubAlpha');
      const values = Object.fromEntries(pw.policy.groups.map(g => [g.name, g.first === 'node' ? pw.nodes[0].id : g.first]));
      const foreign = Object.keys(db).find(k => db[k].group === 'SubBeta');
      let blocked = false;
      try { Routing.compile(pw, { ...values, [pw.policy.groups[0].name]: foreign }); } catch { blocked = true; }
      if (!blocked) throw Error('Cross-subscription node was NOT blocked');
      window.failUciAdd = true;
      try { await F50API.installPolicy(pw, Routing.compile(pw, values)); } catch {}
      window.failUciAdd = false;
      if (!uciCalls.includes('revert') || uciCalls.includes('apply')) throw Error('UCI rollback failed');
    });

    // Apply policies independently for SubAlpha (sing-box) and SubBeta (Xray)
    for (const group of ['SubAlpha', 'SubBeta']) {
      await pick(group);
      const first = group === 'SubAlpha';
      if (first) await p.evaluate(() => { window.holdFirstAdd = true; });
      await p.locator('[data-policy="0"]').selectOption({ index: 2 });
      await p.click('[data-do=applyGroups]');
      await p.click('#applyNow');
      if (first) {
        await p.waitForFunction(() => !!window.releaseAdd);
        assert.equal(await p.isDisabled('#connBtn'), true);
        assert.equal(await p.evaluate(async () => {
          document.querySelector('#connBtn').click();
          if (document.querySelector('dialog').open) return false;
          try { await F50API.connect('192.168.2.1', 'root', 'mockB'); return false; }
          catch { return F50API.state.host === '192.168.1.1' && loginCount === 1; }
          finally { releaseAdd(); }
        }), true);
      }
      await p.waitForFunction(() => document.querySelector('#draftState')?.textContent.includes('一致'));
      const ok = await p.evaluate(g => {
        const main = Object.values(db).find(s => s['.type'] === 'global');
        const route = db[main.node];
        return main.enabled === '1' && route.shunt_group === main.node &&
          Object.values(route).filter(x => x !== main.node && db[x]?.['.type'] === 'nodes').every(x => db[x].group === g);
      }, group);
      assert.equal(ok, true, `Policy isolation check failed for ${group}`);
    }

    await p.waitForFunction(() => !document.querySelector('#connBtn').disabled);
    assert.deepEqual(await p.evaluate(() => [...new Set(writeHosts)]), ['192.168.1.1']);
    await p.evaluate(async () => {
      const pw = Routing.scope(await F50API.fetchPasswall(), 'subB');
      const values = Object.fromEntries(pw.policy.groups.map(g => [g.name, g.first === 'node' ? pw.nodes[0].id : g.first]));
      const plan = Routing.compile(pw, values);
      const expectFailure = async (fn, message) => {
        uciCalls.length = 0;
        try { await fn(); } catch (e) {
          if (e.message.includes(message)) return;
          throw e;
        }
        throw Error('Expected failure: ' + message);
      };
      window.pendingChanges = { network: [['set', 'lan']] };
      await expectFailure(() => F50API.applyPasswallMode(pw, 'direct'), '待提交');
      if (uciCalls.join() !== 'changes') throw Error('Changed an already dirty config');
      window.pendingChanges = null;
      window.applyError = 'reject';
      await expectFailure(() => F50API.installPolicy(pw, plan), '撤回');
      if (uciCalls.slice(-2).join() !== 'apply,revert') throw Error('Missing revert on apply rejection');
      window.applyError = 'lost';
      await expectFailure(() => F50API.installPolicy(pw, plan), '结果未知');
      if (uciCalls.at(-1) !== 'apply') throw Error('Blind retry/revert after lost acknowledgement');
      window.applyError = null;
      await F50API.connect('192.168.2.1', 'root', 'mockB');
      await expectFailure(() => F50API.installPolicy(pw, plan), '设备已切换');
      if (uciCalls.length) throw Error('Stale device plan reached new device');
    });
    console.log('[Login migration, device isolation, UCI failure handling, LAN targets] PASS');

    // Verify network change hook works without error
    await p.evaluate(() => window.__f50NetworkChanged('192.168.77.1'));
    assert.deepEqual(errors, []);
    await p.close();
    console.log('[Generic OpenWrt + PassWall 2 + Sub Isolation] PASS');
  }

  // 2) Generic OpenWrt WITHOUT PassWall 2
  {
    const p = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.route(/^https?:/, r => { errors.push(`unexpected net ${r.url()}`); return r.abort(); });
    await p.addInitScript(() => {
      window.__f50Started = true;
      window.F50Android = {
        setTheme() {},
        request(id, raw) {
          const req = JSON.parse(raw);
          const reply = (status, body) => window.__f50NativeResolve(id, status, typeof body === 'string' ? body : JSON.stringify(body), '');
          if (req.url.endsWith('/cgi-bin/luci/')) return reply(302, '');
          if (req.url.endsWith('/ubus')) {
            const [, obj, fn] = JSON.parse(req.body).params;
            if (obj === 'session' && fn === 'login') return reply(200, { result: [0, { ubus_rpc_session: 'abcdef0123456789abcdef0123456789' }] });
            if (obj === 'system' && fn === 'board') return reply(200, { result: [0, { model: 'OpenWrt x86_64 VM', kernel: '6.6.40' }] });
            if (obj === 'system' && fn === 'info') return reply(200, { result: [0, { uptime: 3600, memory: { total: 1073741824, available: 805306368 } }] });
            if (obj === 'network.interface' && fn === 'dump') return reply(200, { result: [0, { interface: [{ interface: 'wan', up: true, 'ipv4-address': [{ address: '198.51.100.2' }] }] }] });
            if (obj === 'luci-rpc' && fn === 'getDHCPLeases') return reply(200, { result: [0, { dhcp_leases: [] }] });
            if (obj === 'luci-rpc' && fn === 'getWirelessDevices') return reply(200, { result: [0, {}] });
            if (obj === 'uci') return reply(200, { result: [4] }); // Entry not found (passwall2 not installed)
            return reply(200, { error: { code: -32000, message: 'Object not found' } });
          }
          return reply(404, '');
        }
      };
    });
    await p.goto(fileUrl);
    await p.evaluate(() => window.__f50Start('192.168.10.1'));
    await p.fill('#loginForm input[type=password]', 'rootpass');
    await p.click('#loginForm button[type=submit]');
    await p.waitForSelector('dialog', { state: 'hidden' });
    await p.waitForTimeout(250);
    const modelText = await p.locator('#heroModel').innerText();
    assert.ok(modelText.includes('OpenWrt x86_64'), `Expected x86_64 model, got ${modelText}`);
    await p.click('nav [data-page=home]');
    assert.equal(await p.locator('#corePill').innerText(), '未安装', 'Missing PassWall 2 should degrade cleanly to 未安装');
    await p.click('nav [data-page=nodes]');
    await p.click('nav [data-page=rules]');
    await p.evaluate(async () => {
      const boards = {
        '192.168.77.1': { model: 'ZTE MU300', board_name: 'sprd,ums9620-mu300', hostname: 'mu300' },
        '192.168.77.2': { model: 'ZTE U30 Air', board_name: 'zte,u30-air', hostname: 'U30Air' },
        '192.168.77.3': { model: 'ZTE V50', board_name: 'zte,mu3351', hostname: 'OpenWrt' },
        '192.168.77.4': { model: 'GL-MT3000', board_name: 'glinet,gl-mt3000', hostname: 'OpenWrt' }
      };
      const orig = window.F50Android.request;
      window.F50Android.request = (id, raw) => {
        const req = JSON.parse(raw);
        if (req.url.endsWith('/ubus')) {
          const [, obj, fn] = JSON.parse(req.body).params;
          if (obj === 'system' && fn === 'board') {
            const host = new URL(req.url).hostname;
            if (boards[host]) {
              window.__f50NativeResolve(id, 200, JSON.stringify({ result: [0, boards[host]] }), '');
              return;
            }
          }
        }
        return orig(id, raw);
      };
      for (const [host, expected] of [
        ['192.168.77.1', '中兴 F50'],
        ['192.168.77.2', '中兴 U30 Air'],
        ['192.168.77.3', '中兴 V50'],
        ['192.168.77.4', 'GL-MT3000']
      ]) {
        await F50API.connect(host, 'root', 'rootpass');
        if (F50API.state.deviceName !== expected) {
          throw Error(`Expected ${expected} for ${host}, got ${F50API.state.deviceName}`);
        }
      }
    });
    console.log('[Device Model Detection (mu300/F50 vs U30 Air vs V50)] PASS');
    assert.deepEqual(errors, []);
    await p.close();
    console.log('[Generic OpenWrt WITHOUT PassWall 2] PASS');
  }

  // 3) Hotspot Anti-Lockout Guard (Wi-Fi vs USB vs Offline)
  {
    for (const [w, h, usb] of [[393, 873, false], [1366, 800, true]]) {
      const p = await browser.newPage({ viewport: { width: w, height: h } });
      p.setDefaultTimeout(4000);
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.route(/^https?:/, r => { errors.push('unexpected net'); return r.abort(); });
      await p.addInitScript(() => { window.__f50Started = true; window.F50Android = { setTheme: () => {} }; });
      await p.goto(fileUrl);
      await p.evaluate(installF50Fixture);
      await p.waitForSelector('dialog', { state: 'hidden' });
      await p.evaluate(usbFlag => {
        window.ops = [];
        F50API.hotspot = async (op = 'status') => op === 'status' ? { up: true, mode: 'idle', usb: usbFlag } : ops.push(op);
        document.querySelector('nav [data-page=device]').click();
      }, usb);
      for (const op of ['30', '60', '120', ...(usb ? ['usb'] : [])]) {
        await p.click('[data-do="toggleWifi"]');
        await p.waitForSelector('[data-pause="usb"]');
        assert.equal(await p.isDisabled('[data-pause="usb"]'), !usb);
        await p.click(`[data-pause="${op}"]`);
        await p.click('#confirmWifi');
        assert.equal(await p.evaluate(() => ops.at(-1)), op);
      }
      await p.evaluate(() => { F50API.hotspot = async () => { throw Error('offline'); }; });
      await p.click('[data-do="toggleWifi"]');
      await p.waitForSelector('#confirmWifi');
      assert.equal(await p.locator('[data-pause]').count(), 0);
      assert.match(await p.innerText('#confirmWifi'), /开启/);
      assert.deepEqual(errors, []);
      await p.close();
    }
    console.log('[Hotspot Anti-Lockout Guard] PASS');
  }
}

(async () => {
  const launchOpts = { headless: true };
  if (process.platform === 'win32') launchOpts.channel = 'msedge';
  const browser = await chromium.launch(launchOpts);
  try {
    await runViewportSuite(browser);
    await runMultiModelAndIsolationSuite(browser);
    console.log('ALL v3.2.1 REGRESSION SUITES PASSED');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
