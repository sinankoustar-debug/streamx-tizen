(function () {
    'use strict';
    var doc = document, index = 0, selectedEngine = 'HTML5', mode4k = false, overlay = true;
    var sources = window.PLAYER_LAB_SOURCES, panel = doc.getElementById('panel');
    var nativeApi = window.webapis && window.webapis.avplay;
    var htmlSurface = doc.getElementById('htmlSurface'), paintTimer = null, trackPage = 0, trackPages = 1, logOffset = 0;
    if (!Array.isArray(sources)) { sources = []; }
    sources = sources.slice(0, 50);
    function text(id, value) { doc.getElementById(id).textContent = value; }
    function value(n) { return n === null || typeof n === 'undefined' ? 'unbekannt' : String(n); }
    var controller = window.PlayerLabCore.create({ factory: function (engine) {
        if (engine === 'AVPLAY') { return window.PlayerLabEngines.avplay(nativeApi); }
        /* Fresh media node prevents queued events from a previous HTML source
           being interpreted by listeners belonging to a later attempt. */
        var video = doc.createElement('video');
        while (htmlSurface.firstChild) { htmlSurface.removeChild(htmlSurface.firstChild); }
        htmlSurface.appendChild(video); return window.PlayerLabEngines.html5(video);
    } });
    function render() {
        var s = controller.snapshot(), m = s.metadata, lines = [], i, tracks, row;
        text('selection', sources.length ? 'Quelle S' + (index + 1) + ' / ' + sources.length + ' (Adresse verborgen)' : 'Keine Testquelle konfiguriert. Externe Konfiguration erforderlich.');
        text('engine', 'Engine wählen: ' + selectedEngine);
        text('mode4k', '4K-Experiment: ' + (mode4k ? 'AN' : 'AUS'));
        doc.getElementById('mode4k').setAttribute('aria-pressed', mode4k ? 'true' : 'false');
        text('status', s.run + ' | ' + s.engine + ' | ' + s.source + ' | ' + s.state + ' | ' + s.error);
        text('badge', s.image + ' | ' + s.state + ' | ' + s.engine);
        lines.push('Laufzeit ' + s.elapsedMs + ' ms; Prepare ' + value(s.prepareMs) + ' ms');
        lines.push('playing-Ereignis ' + value(s.firstPlayingMs) + ' ms; erster Fortschritt ' + value(s.firstProgressMs) + ' ms (kein First Frame)');
        lines.push('Position / Dauer ' + value(s.positionMs) + ' / ' + value(s.durationMs) + ' ms');
        lines.push('Buffering ' + s.buffering + '; Prozent ' + value(s.bufferPercent) + '; 4K ' + s.mode4k);
        lines.push('Native State / Version: ' + (m && m.nativeState ? m.nativeState : 'unbekannt') + ' / ' + (m && m.version ? m.version : 'unbekannt'));
        lines.push('CSS ' + window.innerWidth + '×' + window.innerHeight + '; AVPlay-Rechteck 1920×1080');
        lines.push('HTML-Auflösung ' + value(m && m.width) + '×' + value(m && m.height) + '; Codec ' + (m ? m.codec : 'UNKNOWN'));
        tracks = m && m.tracks;
        trackPages = tracks ? Math.max(1, Math.ceil(tracks.length / 4)) : 1;
        lines.push('Verfügbare Tracks: ' + (tracks === null || !tracks ? 'unbekannt / nicht unterstützt' : tracks.length + ' (max. 32)'));
        if (tracks) {
            trackPage = Math.min(trackPage, Math.max(0, Math.ceil(tracks.length / 4) - 1));
            for (i = trackPage * 4; i < Math.min(tracks.length, trackPage * 4 + 4); i += 1) { row = tracks[i]; lines.push(row.type + ' #' + row.index + ' ' + row.codec + ' ' + value(row.width) + '×' + value(row.height)); }
        }
        lines.push('Aktuelle Tracks: ' + (m && m.currentTracks ? m.currentTracks.slice(0, 3).map(function (t) { return t.type + ' #' + t.index + ' ' + t.codec; }).join(', ') + (m.currentTracks.length > 3 ? ' (weitere ' + (m.currentTracks.length - 3) + ')' : '') : 'unbekannt'));
        text('diagnostics', lines.join('\n'));
        logOffset = Math.min(logOffset, Math.max(0, s.events.length - 6));
        text('events', s.events.slice(Math.max(0, s.events.length - logOffset - 6), s.events.length - logOffset).map(function (e) { return e.run + ' ' + e.engine + ' ' + e.source + ' ' + e.ms + ' ' + e.code + (typeof e.value === 'number' ? ' ' + e.value : '') + (e.detail ? ' ' + e.detail : ''); }).join('\n'));
        htmlSurface.style.display = s.engine === 'HTML5' && s.state !== 'IDLE' && s.state !== 'ERROR' && s.state !== 'ENDED' ? 'block' : 'none';
        doc.getElementById('avSurface').style.display = s.engine === 'AVPLAY' ? 'block' : 'none';
        doc.getElementById('idleCover').style.display = s.engine === 'NONE' || ['IDLE', 'ERROR', 'ENDED'].indexOf(s.state) >= 0 ? 'block' : 'none';
    }
    function activate(action) {
        if (action === 'sourcePrev' || action === 'sourceNext') {
            if (sources.length) { index = (index + (action === 'sourceNext' ? 1 : sources.length - 1)) % sources.length; }
            mode4k = false;
        } else if (action === 'engine') { selectedEngine = selectedEngine === 'HTML5' ? 'AVPLAY' : 'HTML5'; mode4k = false; }
        else if (action === 'start') { controller.start(selectedEngine, sources[index], index, mode4k); }
        else if (action === 'stop') { controller.stop(); }
        else if (action === 'play') { controller.play(); }
        else if (action === 'pause') { controller.pause(); }
        else if (action === 'seekBack' || action === 'seekForward') { controller.seek(action === 'seekBack' ? -15000 : 15000); }
        else if (action === 'mode4k') {
            mode4k = selectedEngine === 'AVPLAY' && sources[index] && sources[index].adaptiveMissingResolution === true ? !mode4k : false;
        } else if (action === 'imageYes') { controller.confirmImage('VIDEO_CONFIRMED'); }
        else if (action === 'audioOnly') { controller.confirmImage('AUDIO_ONLY'); }
        else if (action === 'imageNo') { controller.confirmImage('NO_IMAGE'); }
        else if (action === 'tracksNext') { trackPage = (trackPage + 1) % trackPages; }
        else if (action === 'logPrev') { logOffset += 6; }
        else if (action === 'logNext') { logOffset = Math.max(0, logOffset - 6); }
        else if (action === 'overlay') { overlay = !overlay; panel.style.display = overlay ? 'block' : 'none'; doc.getElementById('overlay').focus(); }
        render();
    }
    var remote = window.PlayerLabRemote.create(doc, activate, function () {
        if (!overlay) { activate('overlay'); } else { controller.stop(); render(); }
    });
    function visibility() { if (doc.hidden) { controller.stop(); render(); } }
    doc.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', function () { controller.destroy(); });
    window.addEventListener('unload', function () {
        if (paintTimer !== null) { window.clearInterval(paintTimer); paintTimer = null; }
        remote.destroy(); doc.removeEventListener('visibilitychange', visibility); controller.destroy();
    });
    paintTimer = window.setInterval(render, 1000); render(); doc.getElementById('start').focus();
}());
