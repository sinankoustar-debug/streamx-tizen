'use strict';
// Host-only lifecycle test: two Chromium processes, one temporary profile and one origin.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'streamx-phase6c2-restart-'));
const pending = new Map();
let sequence = 0;
let socket;
let browser;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = http.createServer((request, response) => {
  const file = path.resolve(root, '.' + new URL(request.url, 'http://127.0.0.1').pathname);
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
    }, 120000);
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

async function launch(port) {
  browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { cwd: profile, stdio: ['ignore', 'ignore', 'pipe'], env: process.env });
  const processObject = browser;
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Chromium startup timeout')), 30000);
    processObject.once('error', error => { clearTimeout(timer); reject(error); });
    processObject.stderr.on('data', data => {
      output = (output + data.toString()).slice(-8192);
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    processObject.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Chromium exited during startup: ' + output.slice(-2000)));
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
  return processObject;
}

async function runStage(port, stage, extra) {
  const query = new URLSearchParams(Object.assign({ stage }, extra || {}));
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.navigate', {
    url: 'http://127.0.0.1:' + port +
      '/labs/phase-6c2-idb/tests/browser-owner-process-restart.html?' + query
  }, sessionId);
  const started = Date.now();
  let result;
  do {
    await sleep(100);
    result = await evaluate(
      "document.getElementById('result') && document.getElementById('result').textContent",
      sessionId);
    if (result && /^(PASS|FAIL)/.test(result)) break;
  } while (Date.now() - started < 180000);
  assert.match(result || '', /^PASS/, 'stage ' + stage + ': ' + result);
  console.log('stage ' + stage + ': ' + result);
}

async function stopBrowser(processObject) {
  const exited = new Promise((resolve, reject) => {
    if (processObject.exitCode !== null || processObject.signalCode !== null) {
      resolve();
      return;
    }
    processObject.once('exit', resolve);
    processObject.once('error', reject);
  });
  try { await send('Browser.close'); } catch (ignore) {}
  await exited;
  if (socket) socket.close();
  socket = null;
  browser = null;
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const firstProcess = await launch(port);
  await runStage(port, 'prepare');
  const firstPid = firstProcess.pid;
  await stopBrowser(firstProcess);
  assert.equal(firstProcess.exitCode, 0,
    'first Chromium process must terminate cleanly before restart');
  const secondProcess = await launch(port);
  assert.notEqual(secondProcess.pid, firstPid, 'restart must use a distinct OS process');
  await runStage(port, 'verify', {
    previousPid: String(firstPid), processPid: String(secondProcess.pid)
  });
  await stopBrowser(secondProcess);
  assert.equal(secondProcess.exitCode, 0, 'second Chromium process must terminate cleanly');
  console.log('Chromium lifecycle: distinct processes; same temporary profile and origin');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (browser && browser.exitCode === null && browser.signalCode === null) {
    const processObject = browser;
    const exited = new Promise(resolve => processObject.once('exit', resolve));
    processObject.kill('SIGTERM');
    await exited;
  }
  if (socket) socket.close();
  for (const request of pending.values()) request.reject(new Error('runner closed'));
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(profile, { recursive: true, force: true });
});
