#!/usr/bin/env node
'use strict';
/* Node-only host harness. The browser runtime itself is ES5 and dependency-free. */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const base = __dirname;
const allowed = { '/': 'index.html', '/probe.js': 'probe.js', '/ui.js': 'ui.js',
  '/semantics.js': 'semantics.js', '/safety.js': 'safety.js' };
const repetitions = 3;
const sizes = process.argv.slice(2).map(Number);
if (!sizes.length || sizes.some(n => ![2000, 10000, 50000].includes(n))) {
  console.error('Usage: node tests/compact-idb-probe/host-run.js 2000 [10000] [50000]');
  process.exit(2);
}
async function main() {
  const work = fs.mkdtempSync('/tmp/streamx-compact-');
  const profile = path.join(work, 'profile');
  const scratch = path.join(work, 'scratch');
  let browser, server, socket;
  try {
    fs.mkdirSync(profile); fs.mkdirSync(scratch);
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
      browser.once('error', error => { clearTimeout(timer); reject(error); });
      browser.on('exit', (code, signal) => { clearTimeout(timer); reject(new Error('BrowserExit ' + code + ' ' + signal + ' ' + output.slice(0, 1500))); });
      browser.stderr.on('data', chunk => {
        output += chunk.toString();
        const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(output);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
    });
    socket = new WebSocket(wsurl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error('BrowserConnectionFailed'));
      socket.onclose = () => reject(new Error('BrowserConnectionClosed'));
    });
    let id = 0;
    const pending = new Map();
    socket.onmessage = event => {
      const msg = JSON.parse(event.data), entry = pending.get(msg.id);
      if (entry) {
        pending.delete(msg.id); clearTimeout(entry.timer);
        msg.error ? entry.reject(new Error(msg.error.message)) : entry.resolve(msg.result);
      }
    };
    socket.onclose = () => {
      for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error('BrowserConnectionClosed')); }
      pending.clear();
    };
    function cdp(method, params, sessionId) {
      return new Promise((resolve, reject) => {
        const n = ++id;
        const timer = setTimeout(() => { pending.delete(n); reject(new Error('BrowserCommandTimeout ' + method)); }, 900000);
        pending.set(n, {resolve, reject, timer});
        try { socket.send(JSON.stringify({id:n, method, params, sessionId})); }
        catch (error) { clearTimeout(timer); pending.delete(n); reject(error); }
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
    const semantics = await evaluate('CompactSemantics.runTests()');
    console.log('SEMANTICS ' + JSON.stringify(semantics));
    if (!semantics || semantics.failed !== 0 || !Number.isInteger(semantics.passed) || semantics.passed < 1) {
      throw new Error('SemanticsTestsFailed');
    }
    const safety = await evaluate('new Promise(function(resolve){CompactSafety.run(function(e,r){resolve({error:e ? {name:e.name,message:e.message} : null,report:r || null});});})');
    console.log('SAFETY ' + JSON.stringify(safety));
    if (safety && safety.error && safety.error.name === 'UncertainOutcomeError') {
      console.error('BLOCKED UncertainOutcomeError; stopping without benchmarks');
      process.exitCode = 1;
      return;
    }
    const report = safety && safety.report;
    const tests = report && report.tests;
    const blocked = !!(safety && safety.error && safety.error.name === 'NativeOutcomeUncertaintyBlockedError' &&
      report && report.status === 'blocked' && Array.isArray(report.blockers) && report.blockers.length === 1 &&
      Array.isArray(tests) &&
      tests.filter(test => test.name === 'genuine-native-outcome-uncertainty' && test.status === 'BLOCKED').length === 1 &&
      tests.every(test => test.status === 'PASS' ||
        (test.name === 'genuine-native-outcome-uncertainty' && test.status === 'BLOCKED')));
    const passed = !!(safety && !safety.error && report && report.status === 'pass' &&
      Array.isArray(tests) && tests.length && tests.every(test => test.status === 'PASS') &&
      Array.isArray(report.blockers) && report.blockers.length === 0);
    if (!blocked && !passed) throw new Error('SafetyTestsFailed');
    for (const size of sizes) {
      const runs = [];
      for (let repetition = 1; repetition <= repetitions; repetition++) {
        const reverse = repetition % 2 === 0;
        const order = reverse ? ['compact', 'production'] : ['production', 'compact'];
        await evaluate('window.startCompactLab(' + size + ',' + reverse + ');');
        let text = '', status = '', deadline = Date.now() + 900000;
        while (Date.now() < deadline) {
          const result = await evaluate('(function(){var e=document.getElementById("output");return {status:e.getAttribute("data-status"),text:e.textContent};}())');
          status = result.status; text = result.text;
          if (status === 'pass' || status === 'fail') break;
          await new Promise(resolve => setTimeout(resolve, 250));
        }
        if (status !== 'pass') throw new Error('Run ' + size + ' repetition ' + repetition + ' ' + (text || 'HostTimeout'));
        if (!text.startsWith('PASS ')) throw new Error('InvalidRunResult');
        const result = JSON.parse(text.slice(5));
        if (result.size !== size) throw new Error('InvalidRunSize');
        const cleanup = await evaluate('new Promise(function(resolve){CompactLab.cleanup(function(e,r){resolve(e ? null : r);});})');
        if (!cleanup || !Number.isFinite(cleanup.cleanupMs)) throw new Error('CleanupFailed');
        runs.push({result, cleanup});
        console.log('RUN ' + JSON.stringify({size, repetition, order, result, cleanup}));
      }
      function summarize(field) {
        return summarizeObjects(runs.map(run => run.result[field]), field);
      }
      console.log('SUMMARY ' + JSON.stringify({
        size, repetitions, timingsMs:summarize('timingsMs'), logicalBytes:summarize('logicalBytes'),
        totalMs:statistics(runs.map(run => run.result.totalMs)),
        cleanupMs:statistics(runs.map(run => run.cleanup.cleanupMs)),
        cleanup:summarizeObjects(runs.map(run => run.cleanup), 'cleanup')
      }));
    }
    if (blocked) {
      console.error('BLOCKED NativeOutcomeUncertaintyBlockedError; benchmarks completed, acceptance incomplete');
      process.exitCode = 1;
    }
  } finally {
    if (socket) socket.close();
    if (browser && browser.exitCode === null && browser.signalCode === null && browser.pid) {
      await new Promise(resolve => {
        const timer = setTimeout(() => browser.kill('SIGKILL'), 5000);
        browser.once('exit', () => { clearTimeout(timer); resolve(); });
        browser.kill('SIGTERM');
      });
    }
    if (server) await new Promise(resolve => server.close(resolve));
    fs.rmSync(work, {recursive:true, force:true});
  }
}
function summarizeObjects(objects, label) {
  if (objects.some(value => !value || typeof value !== 'object' || Array.isArray(value))) {
    throw new Error('InvalidMetrics ' + label);
  }
  const keys = Object.keys(objects[0]).sort(), summary = Object.create(null);
  if (objects.some(value => JSON.stringify(Object.keys(value).sort()) !== JSON.stringify(keys))) {
    throw new Error('InconsistentMetrics ' + label);
  }
  for (const key of keys) {
    const values = objects.map(value => value[key]);
    summary[key] = typeof values[0] === 'number' ? statistics(values) : summarizeObjects(values, label + '.' + key);
  }
  return summary;
}
function statistics(values) {
  if (values.some(value => !Number.isFinite(value))) throw new Error('InvalidNumericMetric');
  const sorted = values.slice().sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return {median:sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    min:sorted[0], max:sorted[sorted.length - 1]};
}
main().catch(e => { console.error('FAIL ' + e.message); process.exitCode = 1; });
