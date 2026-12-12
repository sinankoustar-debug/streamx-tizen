#!/usr/bin/env node
'use strict';
/* Node-only host harness. The browser runtime itself is ES5 and dependency-free. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const base = __dirname;
const allowed = { '/': 'index.html', '/probe.js': 'probe.js', '/ui.js': 'ui.js' };
const sizes = process.argv.slice(2).map(Number);
if (!sizes.length || sizes.some(n => ![2000, 10000, 50000].includes(n))) {
  console.error('Usage: node tests/compact-idb-probe/host-run.js 2000 [10000] [50000]');
  process.exit(2);
}
async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'streamx-compact-'));
  const profile = path.join(work, 'profile');
  const scratch = path.join(work, 'scratch');
  fs.mkdirSync(profile); fs.mkdirSync(scratch);
  let browser, server, socket;
  try {
    const executable = process.env.CHROMIUM || 'chromium';
    console.log('Browser: ' + execFileSync(executable, ['--version'], {encoding:'utf8'}).trim());
    server = http.createServer((req, res) => {
      const file = allowed[req.url];
      if (!file) { res.writeHead(404); res.end(); return; }
      res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html' : 'text/javascript');
      res.end(fs.readFileSync(path.join(base, file)));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = 'http://127.0.0.1:' + server.address().port + '/';
    browser = spawn(executable, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
      '--user-data-dir=' + profile, 'about:blank'], {cwd:base, env:{...process.env, TMPDIR:scratch}, stdio:['ignore','ignore','pipe']});
    const wsurl = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('BrowserStartTimeout')), 30000);
      browser.on('exit', (code, signal) => { clearTimeout(timer); reject(new Error('BrowserExit ' + code + ' ' + signal + ' ' + output.slice(0, 1500))); });
      browser.stderr.on('data', chunk => {
        output += chunk.toString();
        const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(output);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
    });
    socket = new WebSocket(wsurl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const msg = JSON.parse(event.data), entry = pending.get(msg.id);
      if (entry) { pending.delete(msg.id); msg.error ? entry.reject(new Error(msg.error.message)) : entry.resolve(msg.result); }
    };
    function cdp(method, params, sessionId) {
      return new Promise((resolve, reject) => {
        const n = ++id; pending.set(n, {resolve, reject});
        socket.send(JSON.stringify({id:n, method, params, sessionId}));
      });
    }
    const target = await cdp('Target.createTarget', {url:address});
    const attached = await cdp('Target.attachToTarget', {targetId:target.targetId, flatten:true});
    async function evaluate(expression) {
      const result = await cdp('Runtime.evaluate', {expression, returnByValue:true, awaitPromise:true}, attached.sessionId);
      if (result.exceptionDetails) throw new Error('BrowserEvaluationFailed');
      return result.result.value;
    }
    for (let i = 0; i < 100; i++) {
      if (await evaluate('typeof window.startCompactLab === "function"')) break;
      await new Promise(resolve => setTimeout(resolve, 100));
      if (i === 99) throw new Error('PageLoadTimeout');
    }
    const invalid = await evaluate('new Promise(function(resolve){CompactLab.run(1,function(){},function(e){resolve(e && e.message);});})');
    if (invalid !== 'InvalidSize') throw new Error('InvalidSizeTestFailed');
    console.log('Invalid size: PASS');
    for (const size of sizes) {
      await evaluate('window.startCompactLab(' + size + ');');
      let text = '', status = '', deadline = Date.now() + 900000;
      while (Date.now() < deadline) {
        const result = await evaluate('(function(){var e=document.getElementById("output");return {status:e.getAttribute("data-status"),text:e.textContent};}())');
        status = result.status; text = result.text;
        if (status === 'pass' || status === 'fail') break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      if (status !== 'pass') throw new Error('Run ' + size + ' ' + (text || 'HostTimeout'));
      console.log(text);
      const cleanup = await evaluate('new Promise(function(resolve){CompactLab.cleanup(function(e,r){resolve(e ? null : r);});})');
      if (!cleanup) throw new Error('CleanupFailed');
      console.log('Explicit cleanup: PASS ' + JSON.stringify(cleanup));
    }
  } finally {
    if (socket) socket.close();
    if (browser && browser.exitCode === null) {
      browser.kill('SIGTERM');
      await new Promise(resolve => {
        const timer = setTimeout(() => browser.kill('SIGKILL'), 5000);
        browser.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    if (server) await new Promise(resolve => server.close(resolve));
    fs.rmSync(work, {recursive:true, force:true});
  }
}
main().catch(e => { console.error('FAIL ' + e.message); process.exitCode = 1; });
