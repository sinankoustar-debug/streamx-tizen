/* StreamX Player Lab: independent ES5 session owner. No persistence or retries. */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) { module.exports = factory(); }
    else { root.PlayerLabCore = factory(); }
}(this, function () {
    'use strict';
    var errors = ['NotSupportedError', 'InvalidValuesError', 'InvalidAccessError',
        'InvalidStateError', 'TypeMismatchError', 'SecurityError', 'UnknownError',
        'PLAYER_ERROR_NONE', 'PLAYER_ERROR_INVALID_PARAMETER', 'PLAYER_ERROR_NO_SUCH_FILE',
        'PLAYER_ERROR_INVALID_OPERATION', 'PLAYER_ERROR_SEEK_FAILED',
        'PLAYER_ERROR_INVALID_STATE', 'PLAYER_ERROR_NOT_SUPPORTED_FILE',
        'PLAYER_ERROR_NOT_SUPPORTED_FORMAT', 'PLAYER_ERROR_INVALID_URI',
        'PLAYER_ERROR_CONNECTION_FAILED', 'PLAYER_ERROR_GENEREIC',
        'MEDIA_ERR_ABORTED', 'MEDIA_ERR_NETWORK', 'MEDIA_ERR_DECODE', 'MEDIA_ERR_SRC_NOT_SUPPORTED'];
    function safeError(value) {
        var name = typeof value === 'string' ? value : value && value.name;
        return errors.indexOf(name) >= 0 ? name : 'UNKNOWN_ENGINE_ERROR';
    }
    function number(value) { return typeof value === 'number' && isFinite(value) && value >= 0 ? value : null; }
    function create(options) {
        var clock = options.now || Date.now, later = options.setTimeout || setTimeout;
        var cancel = options.clearTimeout || clearTimeout, active = null, serial = 0;
        var state = 'IDLE', history = [], disposed = false, fault = 'NONE', last = null;
        function log(code, detail) {
            var owner = active || last;
            var row = { ms: clock(), run: owner ? owner.run : 'NONE', code: code,
                engine: owner ? owner.engine : 'NONE', source: owner ? owner.source : 'NONE' };
            if (typeof detail === 'number' && isFinite(detail)) { row.value = detail; }
            if (typeof detail === 'string' && errors.indexOf(detail) >= 0) { row.detail = detail; }
            history.push(row); if (history.length > 200) { history.shift(); }
        }
        function fresh(s) { return active === s; }
        function update(next) { state = next; }
        function clear(s) { s.watchToken += 1; if (s.timer !== null) { cancel(s.timer); s.timer = null; } }
        function finish(s, next) {
            if (!fresh(s)) { return false; }
            if (s.busy && !s.adapter.cancelSafe) { update('RETIRING'); return false; }
            clear(s);
            try {
                if (!s.adapter.close()) { throw new Error('release'); }
            } catch (ignore) { fault = 'RELEASE_UNCONFIRMED'; update('BLOCKED'); log(fault); return false; }
            s.closed = true; s.finished = clock(); active = null; last = s; update(next || 'IDLE'); log('RELEASE_CONFIRMED');
            return true;
        }
        function fail(s, code, error) {
            if (!fresh(s) || s.closed) { return; }
            fault = code; log(code, safeError(error)); s.retire = true;
            if (!s.busy || s.adapter.cancelSafe) { finish(s, 'ERROR'); }
            else { update('RETIRING'); }
        }
        function arm(s, duration, code) {
            clear(s);
            var token = s.watchToken;
            s.timer = later(function () {
                if (!fresh(s) || token !== s.watchToken) { return; }
                s.timer = null;
                s.retire = true; fault = code; log(code);
                if (!s.busy || s.adapter.cancelSafe) { finish(s, 'ERROR'); }
                else { update('BLOCKED'); }
            }, duration);
        }
        function play(s) {
            if (!fresh(s) || s.retire || s.busy || disposed) { return false; }
            var token = ++s.playToken;
            try {
                s.adapter.play(function (error) {
                    if (!fresh(s) || s.retire || token !== s.playToken) { return; }
                    if (error) { fail(s, 'PLAY_FAILED', error); }
                });
                if (fresh(s) && !s.retire) { s.paused = false; update('PLAYING'); log('PLAY_REQUESTED'); arm(s, options.progressTimeout || 15000, 'PROGRESS_TIMEOUT'); }
            } catch (error) { fail(s, 'PLAY_FAILED', error); return false; }
            return true;
        }
        function event(s, type, value) {
            if (!fresh(s) || s.retire || s.closed) { return; }
            if (type === 'error') { fail(s, 'ENGINE_FAILED', value); return; }
            if (type === 'time') {
                if (number(value) !== null) {
                    if (value !== s.positionMs && !s.busy && state === 'PLAYING') {
                        arm(s, options.progressTimeout || 15000, 'PROGRESS_TIMEOUT');
                    }
                    s.positionMs = value;
                    if (value > 0 && s.firstProgressMs === null) {
                        s.firstProgressMs = clock() - s.started; log('FIRST_PROGRESS_MS', s.firstProgressMs);
                    }
                }
            } else if (type === 'playing') {
                if (s.firstPlayingMs === null) { s.firstPlayingMs = clock() - s.started; log('PLAYING_EVENT_MS', s.firstPlayingMs); }
            } else if (type === 'bufferStart' || type === 'bufferEnd') {
                s.buffering = type === 'bufferStart'; log(type === 'bufferStart' ? 'BUFFER_START' : 'BUFFER_END');
            } else if (type === 'bufferPercent') { s.bufferPercent = number(value); }
            else if (type === 'ended') {
                log('MEDIA_ENDED'); s.retire = true; finish(s, 'ENDED');
            }
        }
        function start(engine, source, sourceIndex, mode4k) {
            if (disposed) { return false; }
            if (engine !== 'AVPLAY' && engine !== 'HTML5') { fault = 'ENGINE_INVALID'; log(fault); return false; }
            if (!source || typeof source.url !== 'string' || source.url.length > 8192 ||
                    !/^https?:\/\/[^\s]+$/i.test(source.url) || (source.kind !== 'live' && source.kind !== 'vod')) {
                fault = 'SOURCE_INVALID'; log(fault); return false;
            }
            if (mode4k && (engine !== 'AVPLAY' || source.adaptiveMissingResolution !== true)) {
                fault = 'MODE_4K_NOT_ELIGIBLE'; log(fault); return false;
            }
            if (active) {
                if (active.busy || state === 'BLOCKED') { log('START_REJECTED_BUSY'); return false; }
                active.retire = true; if (!finish(active)) { return false; }
            }
            var adapter;
            try { adapter = options.factory(engine); }
            catch (error) { fault = 'ENGINE_UNAVAILABLE'; log(fault, safeError(error)); update('ERROR'); return false; }
            if (!adapter) { fault = 'ENGINE_UNAVAILABLE'; log(fault); update('ERROR'); return false; }
            serial += 1;
            var s = { run: 'LAB-' + clock() + '-' + serial, engine: engine,
                source: 'S' + (Math.max(0, Math.floor(number(sourceIndex) || 0)) + 1), kind: source.kind,
                adapter: adapter, started: clock(), busy: true, retire: false, closed: false,
                timer: null, watchToken: 0, operation: 1, playToken: 0, paused: false, positionMs: null,
                prepareMs: null, firstPlayingMs: null, firstProgressMs: null,
                buffering: false, bufferPercent: null, image: 'UNKNOWN', mode4k: !!mode4k };
            active = s; last = null; fault = 'NONE'; update('PREPARING'); log('OPEN_REQUESTED');
            arm(s, options.openTimeout || 20000, 'PREPARE_TIMEOUT');
            var complete = false;
            function prepared(error) {
                if (!fresh(s) || complete) { return; }
                complete = true; s.busy = false; clear(s);
                if (s.retire || disposed) { finish(s, fault === 'NONE' ? 'IDLE' : 'ERROR'); return; }
                if (error) { fail(s, 'PREPARE_FAILED', error); return; }
                s.prepareMs = clock() - s.started; log('PREPARED_MS', s.prepareMs); play(s);
            }
            try { adapter.load(source.url, { mode4k: !!mode4k }, function (type, value) { event(s, type, value); }, prepared); }
            catch (error) { prepared(error); }
            return true;
        }
        function stop() {
            if (!active) { return true; }
            var s = active; s.retire = true; s.playToken += 1; log('STOP_REQUESTED');
            if (s.busy && !s.adapter.cancelSafe) {
                if (state !== 'BLOCKED') { update('RETIRING'); } return false;
            }
            return finish(s);
        }
        function pause() {
            var s = active;
            if (!s || s.busy || s.retire || state !== 'PLAYING') { log('PAUSE_REJECTED'); return false; }
            try { s.playToken += 1; s.adapter.pause(); clear(s); s.paused = true; update('PAUSED'); log('PAUSED'); return true; }
            catch (error) { fail(s, 'PAUSE_FAILED', error); return false; }
        }
        function info(s) {
            if (!s || s.closed || s.busy || s.retire) { return null; }
            try { s.lastInfo = s.adapter.info(); return s.lastInfo; } catch (ignore) { return null; }
        }
        function seek(deltaMs) {
            var s = active, data = info(s);
            if (!s || s.busy || s.retire || (state !== 'PLAYING' && state !== 'PAUSED') ||
                    s.kind !== 'vod' || !data || number(data.durationMs) === null || data.durationMs <= 2000 ||
                    number(data.positionMs) === null || !isFinite(deltaMs) || data.seekable === false) {
                log('SEEK_UNAVAILABLE'); return false;
            }
            var target = Math.max(1000, Math.min(data.durationMs - 1000, data.positionMs + deltaMs));
            var token = ++s.operation, complete = false, wasPaused = s.paused;
            s.busy = true; update('SEEKING'); log('SEEK_REQUESTED_MS', target);
            arm(s, options.seekTimeout || 8000, 'SEEK_TIMEOUT');
            function done(error) {
                if (!fresh(s) || complete || token !== s.operation) { return; }
                complete = true; s.busy = false; clear(s);
                if (s.retire || disposed) { finish(s, fault === 'NONE' ? 'IDLE' : 'ERROR'); return; }
                if (error) { fail(s, 'SEEK_FAILED', error); return; }
                try { if (wasPaused) { s.adapter.pause(); } }
                catch (pauseError) { fail(s, 'PAUSE_FAILED', pauseError); return; }
                s.positionMs = target; update(wasPaused ? 'PAUSED' : 'PLAYING'); log('SEEK_COMPLETED_MS', target);
                if (!wasPaused) { arm(s, options.progressTimeout || 15000, 'PROGRESS_TIMEOUT'); }
            }
            try { s.adapter.seek(target, done); } catch (error) { done(error); }
            return true;
        }
        function snapshot() {
            var s = active || last, data = active ? info(active) : last ? last.lastInfo || null : null;
            return { state: state, error: fault, run: s ? s.run : 'NONE', engine: s ? s.engine : 'NONE',
                source: s ? s.source : 'NONE', busy: !!(active && active.busy),
                mode4k: s ? s.mode4k : false, image: s ? s.image : 'UNKNOWN',
                prepareMs: s ? s.prepareMs : null, firstPlayingMs: s ? s.firstPlayingMs : null,
                firstProgressMs: s ? s.firstProgressMs : null,
                buffering: s ? s.buffering : false, bufferPercent: s ? s.bufferPercent : null,
                positionMs: data ? data.positionMs : s ? s.positionMs : null,
                durationMs: data ? data.durationMs : null, metadata: data,
                elapsedMs: s ? (typeof s.finished === 'number' ? s.finished : clock()) - s.started : 0, events: history.slice() };
        }
        return { start: start, stop: stop, pause: pause, seek: seek, snapshot: snapshot,
            play: function () { return active && (state === 'PAUSED') ? play(active) : false; },
            confirmImage: function (value) {
                if (!active || active.retire || state !== 'PLAYING' ||
                        ['VIDEO_CONFIRMED', 'AUDIO_ONLY', 'NO_IMAGE'].indexOf(value) < 0) { return false; }
                active.image = value; log(value); return true;
            },
            destroy: function () { disposed = true; stop(); } };
    }
    return { create: create, safeError: safeError, number: number };
}));
