'use strict';
// Host-only native IDB regression runner. Node 22+ and an installed Chromium; no dependencies.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const profile = path.join(os.tmpdir(), 'streamx-chromium-owner-' + process.pid);
const allPages = ['browser.html', 'browser-empty.html', 'browser-cancel.html',
  'browser-revision.html', 'browser-ui-metrics.html', 'browser-owner.html',
  'browser-owner-cancel.html', 'browser-owner-ui.html', 'browser-owner-lab-cleanup.html',
  'browser-owner-large.html'];
const pages = process.argv.length > 2 ? process.argv.slice(2) : allPages;
assert(pages.every(page => allPages.includes(page)), 'only allowlisted browser pages');
const pending = new Map();
let sequence = 0, socket, browser;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = http.createServer((request, response) => {
  const file = path.resolve(root, '.' + new URL(request.url, 'http://localhost').pathname);
  if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404).end(); return; }
    response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' :
      file.endsWith('.css') ? 'text/css' : 'text/html');
    response.end(data);
  });
});
function send(method, params = {}, sessionId) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('CDP timeout: ' + method));
    }, 190000);
    pending.set(id, {
      resolve(value) { clearTimeout(timer); resolve(value); },
      reject(error) { clearTimeout(timer); reject(error); }
    });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}
async function evaluate(expression, sessionId) {
  const result = await send('Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
async function main() {
  assert.equal(fs.existsSync(profile), false, 'refuse existing browser profile');
  fs.mkdirSync(profile);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { cwd: profile, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TMPDIR: '.' } });
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Chromium startup timeout')), 30000);
    browser.once('error', error => { clearTimeout(timer); reject(error); });
    browser.stderr.on('data', data => {
      output = (output + data.toString()).slice(-8192);
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    browser.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Chromium exited: ' + output.slice(-2000)));
    });
  });
  socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  };
  for (const page of pages) {
    const { browserContextId } = await send('Target.createBrowserContext');
    try {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Page.navigate', {
        url: 'http://127.0.0.1:' + port + '/labs/phase-6c2-idb/tests/' + page
      }, sessionId);
      const began = Date.now();
      let result;
      do {
        await sleep(100);
        result = await evaluate("document.getElementById('result') && document.getElementById('result').textContent",
          sessionId);
        if (result && /^(PASS|FAIL)/.test(result)) break;
      } while (Date.now() - began < (page === 'browser-owner-large.html' ? 3600000 : 600000));
      assert.match(result || '', /^PASS/, page + ': ' + result);
      console.log(page + ': ' + result);
      if (page === 'browser-owner-ui.html') {
        await send('Page.bringToFront', {}, sessionId);
        await evaluate(`(async function () {
          var frame = document.getElementById('lab'), w = frame.contentWindow;
          window.abBeforeEnter = await new Promise(function (resolve) {
            w.Phase6C2Storage.readMetricData(function (e, value) { resolve(JSON.stringify(value)); });
          });
          window.nativeClicks = 0;
          var button = frame.contentDocument.getElementById('owner-metrics-refresh');
          button.addEventListener('click', function () { window.nativeClicks += 1; });
          button.focus();
        }())`, sessionId);
        await send('Input.dispatchKeyEvent', {
          type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r'
        }, sessionId);
        await send('Input.dispatchKeyEvent', {
          type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13
        }, sessionId);
        await sleep(100);
        const enter = await evaluate(`(async function () {
          var after = await new Promise(function (resolve) {
            document.getElementById('lab').contentWindow.Phase6C2Storage.readMetricData(
              function (e, value) { resolve(JSON.stringify(value)); });
          });
          return { clicks: window.nativeClicks, unchanged: after === window.abBeforeEnter };
        }())`, sessionId);
        assert.deepEqual(enter, { clicks: 1, unchanged: true },
          'trusted Enter must activate one intended button without A/B idle samples');
        console.log('Trusted remote Enter: PASS exactly one owner action; A/B metrics unchanged');
      }
    } finally {
      await send('Target.disposeBrowserContext', { browserContextId });
    }
  }
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (socket) socket.close();
  for (const request of pending.values()) request.reject(new Error('runner closed'));
  if (browser && browser.exitCode === null && browser.signalCode === null) {
    const exited = new Promise(resolve => browser.once('exit', resolve));
    browser.kill('SIGTERM');
    await exited;
  }
  await new Promise(resolve => server.close(resolve));
  if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true });
});
