'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(__dirname, 'regression.cjs'), 'utf8');
const fixture = source.slice(source.indexOf('function installF50Fixture('), source.indexOf('async function checkLayout'));
const htmlFile = path.resolve(root, process.env.F50_DIST || 'dist-v3.2', 'F50-Multilink.html');
assert.ok(fs.existsSync(htmlFile), 'Build first: python -B build.py');
const html = require('node:url').pathToFileURL(htmlFile).href;

(async () => {
  const launchOpts = { headless: true };
  if (process.platform === 'win32') launchOpts.channel = 'msedge';
  const browser = await chromium.launch(launchOpts);
  try {
    for (const [width, height] of [[320, 680], [393, 873], [873, 393], [890, 1333], [1333, 890], [1366, 800]]) {
      const p = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      p.setDefaultTimeout(3000);
      p.on('pageerror', e => errors.push(e.message));
      await p.route(/^https?:/, r => { errors.push('NETWORK'); return r.abort(); });
      await p.addInitScript(() => { window.__f50Started = true; window.F50Android = { setTheme() {} }; });
      await p.goto(html);
      await p.evaluate('(async ' + fixture.trim() + ')()');
      await p.waitForSelector('dialog', { state: 'hidden' });
      await p.evaluate(() => {
        window.actions = [];
        F50API.hotspot = async () => ({ up: true, usb: true, mode: 'idle' });
        F50API.center = async (op) => {
          window.actions.push(op);
          return ({
            messages: { total: 1, unread: 0, msgs: [{ id: 8, peer: '<img src=x>', preview: '<b>mock</b>', time: '12:00' }] },
            message: { ok: 1, text: '<b>private</b>' },
            ad: { status: { protection_enabled: true }, stats: { num_dns_queries: 500, num_blocked_filtering: 40 }, allow: ['example.org'] },
            wifi: { usb: innerWidth > 900, ready: true },
            remote: { running: false },
            usage: { usage: { columns: ['mac', 'rx_bytes', 'tx_bytes'], data: [['aa:bb:cc:dd:ee:ff', 123456, 457]] } },
            summary: { guard: true, ad: true, usb: true }
          })[op] || { ok: true };
        };
        document.querySelector('nav [data-page=device]').click();
      });
      for (const key of ['temp', 'usage', 'summary', 'ad', 'remote', 'wifi', 'messages']) {
        await p.click('[data-center="' + key + '"]');
        await p.waitForSelector('.centerView');
        assert(await p.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth + 1));
        if (key === 'wifi') assert.equal(await p.locator('#joinForm').count(), width > 900 ? 1 : 0);
        if (key === 'ad') {
          await p.click('[data-task=adOff]');
          assert(await p.evaluate(() => window.actions.includes('adOff')));
        }
        if (key === 'messages') {
          await p.click('.smsItem');
          assert.equal(await p.innerText('.smsText'), '<b>private</b>');
        }
        await p.evaluate(() => document.querySelector('dialog').close());
      }
      await p.evaluate(() => { F50API.center = async () => { throw new Error('not deployed'); }; });
      await p.click('[data-center=wifi]');
      await p.getByText('not deployed').waitFor();
      assert.equal(await p.locator('#joinForm').count(), 0);
      assert.deepEqual(errors, []);
      console.log('[F50 Center]', width, 'x', height, 'PASS');
      await p.close();
    }
    console.log('ALL v3.2.0 CENTER TESTS PASSED');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
