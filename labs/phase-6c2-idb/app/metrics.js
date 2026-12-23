(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Phase6C2Metrics = factory();
  }
}(this, function () {
  'use strict';

  var MAX_RUNS = 8;
  var MAX_BUCKETS = 32;
  var MAX_SAMPLES = 128;
  var MAX_COUNTER = 1000000000;
  var MAX_DURATION = 86400000;
  var MAX_BYTES = 2000000;
  var DEFAULT_KEY = 'phase-6c2-metrics-v1';

  function integer(value, min, max) {
    return typeof value === 'number' && isFinite(value) &&
      Math.floor(value) === value && value >= min && value <= max;
  }

  function label(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 80;
  }

  function duration(value) {
    return typeof value === 'number' && isFinite(value) && value >= 0 &&
      value <= MAX_DURATION;
  }

  function category(phase) {
    if (phase === 'idle') return 'idle';
    if (phase === 'write' || phase === 'writing') return 'write';
    return 'other';
  }

  function findRun(data, runId) {
    var i;
    for (i = 0; i < data.runs.length; i += 1) {
      if (data.runs[i].runId === runId) return data.runs[i];
    }
    return null;
  }

  function findBucket(run, variant, phase, path) {
    var i;
    for (i = 0; i < run.buckets.length; i += 1) {
      if (run.buckets[i].variant === variant && run.buckets[i].phase === phase &&
          run.buckets[i].path === path) return run.buckets[i];
    }
    return null;
  }

  function validate(data) {
    var i, j, k, run, bucket, counts;
    if (!data || data.version !== 1 || !Array.isArray(data.runs) ||
        data.runs.length > MAX_RUNS) throw new Error('Invalid metrics data');
    for (i = 0; i < data.runs.length; i += 1) {
      run = data.runs[i];
      if (!run || !label(run.runId) || !Array.isArray(run.buckets) ||
          run.buckets.length > MAX_BUCKETS * 3) throw new Error('Invalid metrics data');
      for (k = 0; k < i; k += 1) {
        if (data.runs[k].runId === run.runId) throw new Error('Invalid metrics data');
      }
      counts = { idle: 0, write: 0, other: 0 };
      for (j = 0; j < run.buckets.length; j += 1) {
        bucket = run.buckets[j];
        if (!bucket || !label(bucket.variant) || !label(bucket.phase) ||
            !label(bucket.path) || !Array.isArray(bucket.samples) ||
            bucket.samples.length > MAX_SAMPLES ||
            !integer(bucket.totalSamples, 0, MAX_COUNTER) ||
            !integer(bucket.dropped, 0, MAX_COUNTER) ||
            !integer(bucket.errors, 0, MAX_COUNTER) ||
            !integer(bucket.missing, 0, MAX_COUNTER) ||
            bucket.totalSamples !== bucket.samples.length + bucket.dropped) {
          throw new Error('Invalid metrics data');
        }
        counts[category(bucket.phase)] += 1;
        if (counts[category(bucket.phase)] > MAX_BUCKETS) throw new Error('Invalid metrics data');
        for (k = 0; k < bucket.samples.length; k += 1) {
          if (!duration(bucket.samples[k])) throw new Error('Invalid metrics data');
        }
        for (k = 0; k < j; k += 1) {
          if (run.buckets[k].variant === bucket.variant && run.buckets[k].phase === bucket.phase &&
              run.buckets[k].path === bucket.path) throw new Error('Invalid metrics data');
        }
      }
    }
    return data;
  }

  function limit(value, fallback, maximum) {
    if (value === undefined) return fallback;
    if (!integer(value, 1, maximum)) throw new Error('Invalid metrics limit');
    return value;
  }

  function createMetrics(adapter, options) {
    options = options || {};
    if (!adapter || typeof adapter.getItem !== 'function' ||
        typeof adapter.setItem !== 'function') throw new Error('Invalid metrics adapter');
    var maxRuns = limit(options.maxRuns, MAX_RUNS, MAX_RUNS);
    var maxBuckets = limit(options.maxBucketsPerPhase, MAX_BUCKETS, MAX_BUCKETS);
    var maxSamples = limit(options.maxSamplesPerBucket, MAX_SAMPLES, MAX_SAMPLES);
    var key = options.key === undefined ? DEFAULT_KEY : options.key;
    if (!label(key)) throw new Error('Invalid metrics key');

    function load() {
      var raw = adapter.getItem(key);
      if (raw === null || raw === undefined) return { version: 1, runs: [] };
      if (typeof raw !== 'string' || raw.length > MAX_BYTES) throw new Error('Invalid metrics data');
      return validate(JSON.parse(raw));
    }

    function save(data) {
      var raw = JSON.stringify(data);
      if (raw.length > MAX_BYTES) throw new Error('Metrics storage limit');
      adapter.setItem(key, raw);
    }

    function record(entry) {
      var data, run, bucket, i, count, hasDuration;
      if (!entry || !label(entry.runId) || !label(entry.variant) ||
          !label(entry.phase) || !label(entry.path) ||
          (entry.failed !== undefined && typeof entry.failed !== 'boolean') ||
          (entry.missing !== undefined && typeof entry.missing !== 'boolean')) {
        throw new Error('Invalid metrics entry');
      }
      hasDuration = entry.durationMs !== undefined && entry.durationMs !== null;
      if ((hasDuration && !duration(entry.durationMs)) ||
          (!hasDuration && !entry.failed && !entry.missing)) throw new Error('Invalid metrics entry');
      data = load();
      run = findRun(data, entry.runId);
      if (!run) {
        if (data.runs.length >= maxRuns) throw new Error('Metrics run limit');
        run = { runId: entry.runId, buckets: [] };
        data.runs.push(run);
      }
      bucket = findBucket(run, entry.variant, entry.phase, entry.path);
      if (!bucket) {
        count = 0;
        for (i = 0; i < run.buckets.length; i += 1) {
          if (category(run.buckets[i].phase) === category(entry.phase)) count += 1;
        }
        if (count >= maxBuckets) throw new Error('Metrics bucket limit');
        bucket = { variant: entry.variant, phase: entry.phase, path: entry.path,
          samples: [], totalSamples: 0, dropped: 0, errors: 0, missing: 0 };
        run.buckets.push(bucket);
      }
      if (bucket.samples.length > maxSamples ||
          (hasDuration && bucket.totalSamples >= MAX_COUNTER) ||
          (entry.failed && bucket.errors >= MAX_COUNTER) ||
          (entry.missing && bucket.missing >= MAX_COUNTER)) throw new Error('Metrics limit');
      if (hasDuration) {
        if (bucket.samples.length === maxSamples) {
          bucket.samples.shift();
          bucket.dropped += 1;
        }
        bucket.samples.push(entry.durationMs);
        bucket.totalSamples += 1;
      }
      if (entry.failed) bucket.errors += 1;
      if (entry.missing) bucket.missing += 1;
      save(data);
    }

    function getSummary(runId) {
      var run, result = [], i, j, bucket, values, median, p95, outliers;
      if (!label(runId)) throw new Error('Invalid run ID');
      run = findRun(load(), runId);
      if (!run) return result;
      for (i = 0; i < run.buckets.length; i += 1) {
        bucket = run.buckets[i];
        values = bucket.samples.slice().sort(function (a, b) { return a - b; });
        median = null;
        p95 = null;
        outliers = [];
        if (values.length) {
          j = Math.floor(values.length / 2);
          median = values.length % 2 ? values[j] : (values[j - 1] + values[j]) / 2;
          p95 = values[Math.ceil(values.length * 0.95) - 1];
          for (j = 0; j < values.length; j += 1) {
            if (values[j] > 2 * median) outliers.push(values[j]);
          }
        }
        result.push({ runId: runId, variant: bucket.variant, phase: bucket.phase,
          path: bucket.path, samples: bucket.samples.slice(), count: values.length,
          median: median, p95: p95, outliers: outliers.length, outlierValues: outliers,
          errors: bucket.errors, failures: bucket.errors, missing: bucket.missing,
          totalSamples: bucket.totalSamples, dropped: bucket.dropped });
      }
      return result;
    }

    function clearRun(runId) {
      var data, i;
      if (!label(runId)) throw new Error('Invalid run ID');
      data = load();
      for (i = 0; i < data.runs.length; i += 1) {
        if (data.runs[i].runId === runId) {
          data.runs.splice(i, 1);
          save(data);
          return true;
        }
      }
      return false;
    }

    return {
      record: record,
      getSummary: getSummary,
      clearRun: clearRun,
      getRunIds: function () {
        return load().runs.map(function (run) { return run.runId; });
      }
    };
  }

  function legacyData(samples) {
    var data = { version: 1, runs: [] };
    var i, j, sample, parts, variant, phase, path, bucket, run, prefix, count;
    for (i = 0; i < samples.length; i += 1) {
      sample = samples[i];
      if (!sample || typeof sample.name !== 'string' ||
          !duration(sample.value)) continue;
      parts = sample.name.split(' · ');
      variant = parts[0] || 'legacy';
      phase = sample.name.indexOf('während Schreiben') >= 0 ? 'write' :
        (sample.name.indexOf('Leerlauf') >= 0 ? 'idle' : 'other');
      if (/^([AB])$/.test(variant) && /^\d+$/.test(parts[1] || '')) {
        prefix = variant + ' · ' + parts[1] + (parts[2] ? ' · ' + parts[2] : '');
        path = sample.name.slice(prefix.length).replace(/^\s*·\s*/, '') || 'legacy';
      } else {
        prefix = 'legacy';
        path = 'legacy-import';
      }
      if (prefix.length > 80) prefix = prefix.slice(0, 80);
      if (path.length > 80) path = path.slice(0, 80);
      run = findRun(data, 'legacy-import');
      if (!run) {
        run = { runId: 'legacy-import', buckets: [] };
        data.runs.push(run);
      }
      bucket = findBucket(run, prefix, phase, path);
      if (!bucket) {
        count = 0;
        for (j = 0; j < run.buckets.length; j += 1) {
          if (category(run.buckets[j].phase) === category(phase)) count += 1;
        }
        if (count >= MAX_BUCKETS - 1) {
          prefix = 'legacy-overflow';
          path = 'legacy-overflow';
          bucket = findBucket(run, prefix, phase, path);
        }
      }
      if (!bucket) {
        bucket = { variant: prefix, phase: phase, path: path, samples: [],
          totalSamples: 0, dropped: 0, errors: 0, missing: 0 };
        run.buckets.push(bucket);
      }
      if (bucket.samples.length >= MAX_SAMPLES) {
        bucket.samples.shift();
        bucket.dropped += 1;
      }
      bucket.samples.push(sample.value);
      bucket.totalSamples += 1;
      if (sample.outcome === 'error' || sample.outcome === 'abort') bucket.errors += 1;
      if (sample.outcome === 'missing') bucket.missing += 1;
    }
    return data;
  }

  function createAsyncMetrics(adapter, options) {
    if (!adapter || typeof adapter.read !== 'function' ||
        typeof adapter.write !== 'function') throw new Error('Invalid async metrics adapter');
    options = options || {};
    var metrics = null;
    var loaded = false;
    var loading = false;
    var waiters = [];
    var queue = [];
    var writing = false;
    var lastError = null;
    var storageFailure = null;
    var memory = Object.create(null);
    var localAdapter = {
      getItem: function (key) {
        return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
      },
      setItem: function (key, value) { memory[key] = value; }
    };

    function ensure(callback) {
      if (storageFailure) { callback(storageFailure); return; }
      if (loaded) { callback(null); return; }
      waiters.push(callback);
      if (loading) return;
      loading = true;
      adapter.read(function (readError, stored, legacy) {
        var callbacks = waiters;
        var i;
        waiters = [];
        loading = false;
        if (!readError) {
          try {
            var value = stored || legacyData(Array.isArray(legacy) ? legacy : []);
            if (!stored && legacy) memory[DEFAULT_KEY] = JSON.stringify(value);
            if (stored) memory[DEFAULT_KEY] = JSON.stringify(stored);
            metrics = createMetrics(localAdapter, options);
            loaded = true;
          } catch (validationError) {
            readError = validationError;
          }
        }
        if (readError) storageFailure = readError;
        for (i = 0; i < callbacks.length; i += 1) callbacks[i](readError || null);
      });
    }

    function drain() {
      if (writing || !queue.length) return;
      writing = true;
      if (queue[0].type === 'reload') {
        storageFailure = null;
        loaded = false;
        delete memory[DEFAULT_KEY];
        ensure(function (reloadError) {
          if (!reloadError) {
            try { metrics.getRunIds(); }
            catch (invalidData) {
              reloadError = invalidData;
              storageFailure = invalidData;
              loaded = false;
            }
          }
          var reload = queue.shift();
          var previousError = lastError;
          if (!reloadError) lastError = null;
          writing = false;
          reload.callback(reloadError || null, previousError);
          drain();
        });
        return;
      }
      ensure(function (loadError) {
        if (loadError) {
          var failed = queue.shift();
          lastError = loadError;
          writing = false;
          failed.callback(loadError);
          drain();
          return;
        }
        var job = queue[0];
        if (storageFailure && job.type !== 'flush') {
          queue.shift();
          lastError = storageFailure;
          writing = false;
          job.callback(storageFailure);
          drain();
          return;
        }
        if (job.type === 'flush') {
          queue.shift();
          writing = false;
          var flushError = lastError;
          lastError = null;
          job.callback(flushError);
          drain();
          return;
        }
        if (job.type === 'summary' || job.type === 'all' || job.type === 'capacity') {
          queue.shift();
          writing = false;
          var readError = null;
          try {
            var ids = metrics.getRunIds();
            var result, i, j;
            if (job.type === 'summary') {
              result = metrics.getSummary(job.value);
            } else if (job.type === 'capacity') {
              result = { runIds: ids, limit: limit(options.maxRuns, MAX_RUNS, MAX_RUNS),
                free: Math.max(0, limit(options.maxRuns, MAX_RUNS, MAX_RUNS) - ids.length) };
            } else {
              result = [];
              for (i = 0; i < ids.length; i += 1) {
                var summaries = metrics.getSummary(ids[i]);
                for (j = 0; j < summaries.length; j += 1) result.push(summaries[j]);
              }
            }
          } catch (summaryError) {
            readError = summaryError;
          }
          job.callback(readError, result);
          drain();
          return;
        }
        var before = memory[DEFAULT_KEY] || null;
        try {
          var cleared = false;
          if (job.type === 'record') metrics.record(job.value);
          else if (job.type === 'clear') cleared = metrics.clearRun(job.value);
          if (job.type === 'clear' && !cleared) {
            queue.shift();
            writing = false;
            job.callback(null, false);
            drain();
            return;
          }
          var candidate = JSON.parse(memory[DEFAULT_KEY] || '{"version":1,"runs":[]}');
          adapter.write(candidate, function (writeError) {
            if (writeError) {
              storageFailure = writeError;
              lastError = writeError;
              if (before === null) delete memory[DEFAULT_KEY];
              else memory[DEFAULT_KEY] = before;
            }
            queue.shift();
            writing = false;
            job.callback(writeError || null, job.type === 'clear' && !writeError ? true : undefined);
            drain();
          });
        } catch (mutationError) {
          lastError = mutationError;
          if (before === null) delete memory[DEFAULT_KEY];
          else memory[DEFAULT_KEY] = before;
          queue.shift();
          writing = false;
          job.callback(mutationError);
          drain();
        }
      });
    }

    function enqueue(type, value, callback) {
      queue.push({ type: type, value: value, callback: callback || function () {} });
      drain();
    }

    return {
      record: function (entry, callback) { enqueue('record', entry, callback); },
      getSummary: function (runId, callback) { enqueue('summary', runId, callback); },
      getAllSummaries: function (callback) { enqueue('all', null, callback); },
      getCapacity: function (callback) { enqueue('capacity', null, callback); },
      clearRun: function (runId, callback) { enqueue('clear', runId, callback); },
      reload: function (callback) { enqueue('reload', null, callback); },
      flush: function (callback) {
        queue.push({ type: 'flush', callback: callback || function () {} });
        drain();
      }
    };
  }

  return { createMetrics: createMetrics, createAsyncMetrics: createAsyncMetrics };
}));
