/* Fresh adapter per attempt; all externally visible metadata is allow-listed. */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) { module.exports = factory(); }
    else { root.PlayerLabEngines = factory(); }
}(this, function () {
    'use strict';
    var mode4kApi = null;
    function finite(value) { return typeof value === 'number' && isFinite(value) && value >= 0 ? value : null; }
    function positive(value) { var n = finite(value); return n !== null && n > 0 ? n : null; }
    function dimension(value) {
        if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d{1,5}$/.test(value))) { return null; }
        var n = Number(value); return n > 0 && n <= 16384 && Math.floor(n) === n ? n : null;
    }
    function codec(value) {
        var allowed = ['H264', 'AVC1', 'HEVC', 'H265', 'HVC1', 'HEV1', 'MPEG2', 'MPG2', 'MP4V',
            'VP8', 'VP9', 'VP09', 'AACL', 'AAC', 'AC3', 'AC-3', 'EAC3', 'EC-3', 'MP3', 'MP2', 'PCM', 'FLAC', 'OPUS'];
        var key = typeof value === 'string' ? value.toUpperCase() : '';
        return allowed.indexOf(key) >= 0 ? key : 'UNKNOWN';
    }
    function tracks(raw) {
        if (!raw || typeof raw.length !== 'number') { return null; }
        var result = [], i, row, extra, type;
        for (i = 0; i < Math.min(raw.length, 32); i += 1) {
            row = raw[i]; if (!row) { continue; }
            type = row.type;
            if (['VIDEO', 'AUDIO', 'TEXT'].indexOf(type) < 0 || finite(row.index) === null || row.index > 1024 || Math.floor(row.index) !== row.index) { continue; }
            extra = {};
            if (typeof row.extra_info === 'string' && row.extra_info.length <= 8192) {
                try { extra = JSON.parse(row.extra_info) || {}; } catch (ignore) { extra = {}; }
            }
            result.push({ type: type, index: row.index, codec: codec(extra.fourCC),
                width: dimension(extra.Width), height: dimension(extra.Height) });
        }
        return result;
    }
    function avplay(api) {
        var names = ['open', 'setListener', 'setDisplayRect', 'prepareAsync', 'play', 'pause', 'seekTo', 'close', 'getState'];
        var i, pending = false, closed = false, opened = false, callbackDone = false;
        for (i = 0; i < names.length; i += 1) {
            if (!api || typeof api[names[i]] !== 'function') { throw new Error('unavailable'); }
        }
        function callInfo(name) { try { return typeof api[name] === 'function' ? api[name]() : null; } catch (ignore) { return null; } }
        function check() { if (pending || closed) { throw new Error('busy'); } }
        return {
            cancelSafe: false,
            load: function (url, opts, notify, done) {
                if (api.getState() !== 'NONE') { throw new Error('ownership'); }
                api.open(url); opened = true;
                api.setDisplayRect(0, 0, 1920, 1080);
                if (opts.mode4k) {
                    api.setStreamingProperty('SET_MODE_4K', 'TRUE'); mode4kApi = api;
                } else if (mode4kApi === api) {
                    /* Do not assume close/open resets this experimental setting. */
                    api.setStreamingProperty('SET_MODE_4K', 'FALSE'); mode4kApi = null;
                }
                api.setListener({
                    onbufferingstart: function () { if (!closed) { notify('bufferStart'); } },
                    onbufferingcomplete: function () { if (!closed) { notify('bufferEnd'); } },
                    onbufferingprogress: function (percent) { if (!closed) { notify('bufferPercent', finite(percent)); } },
                    oncurrentplaytime: function (ms) { if (!closed) { notify('time', finite(ms)); } },
                    onstreamcompleted: function () { if (!closed) { notify('ended'); } },
                    onerror: function (code) { if (!closed) { notify('error', code); } }
                });
                pending = true;
                function complete(error) {
                    if (callbackDone || closed) { return; }
                    callbackDone = true; pending = false; done(error);
                }
                try { api.prepareAsync(function () { complete(null); }, function (error) { complete(error || 'UnknownError'); }); }
                catch (error) { pending = false; complete(error); }
            },
            play: function () { check(); api.play(); },
            pause: function () { check(); api.pause(); },
            seek: function (ms, done) {
                check(); pending = true; var completed = false;
                function complete(error) {
                    if (completed || closed) { return; }
                    completed = true; pending = false; done(error);
                }
                try { api.seekTo(ms, function () { complete(null); }, function (error) { complete(error || 'UnknownError'); }); }
                catch (error) { pending = false; complete(error); }
            },
            info: function () {
                check();
                var nativeState = callInfo('getState'), version = callInfo('getVersion');
                return { durationMs: positive(callInfo('getDuration')), positionMs: finite(callInfo('getCurrentTime')),
                    tracks: tracks(callInfo('getTotalTrackInfo')), currentTracks: tracks(callInfo('getCurrentStreamInfo')),
                    width: null, height: null, codec: 'UNKNOWN', seekable: null,
                    nativeState: ['NONE', 'IDLE', 'READY', 'PLAYING', 'PAUSED'].indexOf(nativeState) >= 0 ? nativeState : 'UNKNOWN',
                    version: typeof version === 'string' && /^\d{1,3}(\.\d{1,5}){0,3}$/.test(version) ? version : 'UNKNOWN' };
            },
            close: function () {
                if (pending) { return false; }
                if (closed) { return true; }
                if (!opened && api.getState() !== 'NONE') { return false; }
                api.close();
                if (api.getState() !== 'NONE') { return false; }
                closed = true; return true;
            }
        };
    }
    function html5(video) {
        var listeners = [], closed = false, notify = null, ready = null, seekDone = null;
        function listen(name, fn) { video.addEventListener(name, fn); listeners.push({ name: name, fn: fn }); }
        function complete(error) { var cb = ready; ready = null; if (cb && !closed) { cb(error); } }
        function seekComplete(error) { var cb = seekDone; seekDone = null; if (cb && !closed) { cb(error); } }
        function trackList() {
            var result = [], known = false, arrays = [{ type: 'VIDEO', list: video.videoTracks }, { type: 'AUDIO', list: video.audioTracks }], i, j;
            for (i = 0; i < arrays.length; i += 1) {
                if (arrays[i].list && typeof arrays[i].list.length === 'number') {
                    known = true;
                    for (j = 0; j < Math.min(arrays[i].list.length, 16); j += 1) {
                        result.push({ type: arrays[i].type, index: j, codec: 'UNKNOWN', width: null, height: null });
                    }
                }
            }
            return known ? result : null;
        }
        return {
            cancelSafe: true,
            load: function (url, opts, sink, done) {
                notify = sink; ready = done;
                listen('loadedmetadata', function () { complete(null); });
                listen('error', function () {
                    var names = ['UNKNOWN_ENGINE_ERROR', 'MEDIA_ERR_ABORTED', 'MEDIA_ERR_NETWORK', 'MEDIA_ERR_DECODE', 'MEDIA_ERR_SRC_NOT_SUPPORTED'];
                    var code = video.error && video.error.code;
                    var error = names[code] || names[0];
                    if (ready) { complete(error); } else if (seekDone) { seekComplete(error); } else { notify('error', error); }
                });
                listen('playing', function () { notify('bufferEnd'); notify('playing'); });
                listen('waiting', function () { notify('bufferStart'); });
                listen('stalled', function () { notify('bufferStart'); });
                listen('timeupdate', function () { notify('time', finite(video.currentTime * 1000)); });
                listen('ended', function () { notify('ended'); });
                listen('seeked', function () { seekComplete(null); });
                video.preload = 'auto'; video.src = url; video.load();
            },
            play: function (done) {
                var result = video.play();
                if (result && typeof result.then === 'function') { result.then(function () {}, function (error) { if (!closed) { done(error); } }); }
            },
            pause: function () { video.pause(); },
            seek: function (ms, done) { seekDone = done; video.currentTime = ms / 1000; },
            info: function () {
                var canSeek = false;
                try { canSeek = !!(video.seekable && video.seekable.length > 0); } catch (ignore) {}
                return { durationMs: positive(video.duration * 1000), positionMs: finite(video.currentTime * 1000),
                    tracks: trackList(), currentTracks: null, width: dimension(video.videoWidth),
                    height: dimension(video.videoHeight), codec: 'UNKNOWN', seekable: canSeek };
            },
            close: function () {
                var i;
                if (closed) { return true; }
                ready = null; seekDone = null;
                for (i = 0; i < listeners.length; i += 1) { video.removeEventListener(listeners[i].name, listeners[i].fn); }
                listeners = []; video.pause(); video.removeAttribute('src'); video.load();
                closed = !video.getAttribute('src') && video.paused === true && video.readyState === 0;
                return closed;
            }
        };
    }
    return { avplay: avplay, html5: html5, tracks: tracks };
}));
