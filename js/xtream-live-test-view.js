(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-live-test-view'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamLiveTestView = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var enabled = options.enabled === true, active = false, revision = 0;
    var bridge = options.bridge, source = options.source, doc = options.document;
    var root = options.root, listRoot = options.listRoot || options.root;
    var contentRoot = options.contentRoot, loginRoot = options.loginRoot, credentials = options.credentials;
    var hostInput = options.hostInput, userInput = options.userInput, passInput = options.passInput;
    var loginButton = options.loginButton, loginRevision = 0;
    var groupsRoot = options.groupsRoot, groupsPreviousButton = options.groupsPreviousButton;
    var groupsNextButton = options.groupsNextButton, previousButton = options.previousButton;
    var nextButton = options.nextButton, closeButton = options.closeButton;
    var list = null, page = null, origin = null, viewType = 'live', suspended = false, playFocus = null;
    var hierarchy = null, detailsPending = false;
    var status = options.status;
    var controller = options.controller, operation = 0, refreshing = false, loggingOut = false, playRevision = 0, playFailure = 0;
    var refreshButton = options.refreshButton, cancelButton = options.cancelButton, logoutButton = options.logoutButton;
    var liveButton = options.liveButton, moviesButton = options.moviesButton, seriesButton = options.seriesButton;
    var searchInput = options.searchInput, searchButton = options.searchButton;
    var groupNavigation = options.groupNavigation, pagesRoot = options.pagesRoot;
    var searchMode = false, searchResults = false, searchQuery = '', editValue = '';
    var formats = { mp4: true, mkv: true, avi: true, m3u8: true, ts: true, mov: true, webm: true };

    function message(text) { if (status) status.textContent = text; }
    function responseTooLarge(error, result) {
      return !!((error && error.code === 'XTREAM_FETCH_TOO_LARGE') ||
        (result && result.errorCode === 'XTREAM_FETCH_TOO_LARGE'));
    }
    function available(node) {
      if (!node || !doc.body.contains(node)) return false;
      while (node && node !== doc.body) {
        if (node.disabled || node.hidden || node.getAttribute && node.getAttribute('aria-hidden') === 'true' ||
            node.classList && node.classList.contains('hidden')) return false;
        if (doc.defaultView && doc.defaultView.getComputedStyle) {
          var style = doc.defaultView.getComputedStyle(node);
          if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
        }
        node = node.parentNode;
      }
      return true;
    }
    function scope() {
      try { return source.snapshot(); } catch (ignore) { return null; }
    }
    function hasCredentials() {
      try { return !credentials || !!credentials.read(); } catch (ignore) { return false; }
    }
    function showLogin(show) {
      if (loginRoot) loginRoot.classList.toggle('hidden', !show);
      if (contentRoot) contentRoot.classList.toggle('hidden', show);
      if (show) {
        message('Nur RAM-Sitzung; gespeicherte Anmeldung wird nicht wiederhergestellt.');
        if (hostInput) hostInput.focus();
      }
    }
    function sameScope(a, b) {
      return !!a && !!b && a.sourceId === b.sourceId &&
        a.epoch === b.epoch && a.generation === b.generation;
    }
    function inView(node) { return !!node && root.contains(node); }
    function searchVisibility() {
      if (groupNavigation) groupNavigation.classList.toggle('hidden', searchMode && !hierarchy);
      if (listRoot !== root) listRoot.classList.toggle('hidden', searchMode && !searchResults);
      if (pagesRoot) pagesRoot.classList.toggle('hidden', searchMode && !searchResults);
    }
    function categoryButton() {
      return viewType === 'series' ? seriesButton : viewType === 'movies' ? moviesButton : liveButton;
    }
    function searchCategories(focus) {
      searchMode = true;
      searchResults = false;
      revision += 1;
      playRevision += 1;
      var focused = doc.activeElement;
      clearPage();
      searchVisibility();
      message('Testansicht: Suchkategorie wählen (nur Titel, keine Episoden).');
      if (focus && categoryButton()) categoryButton().focus();
      else if (focused === searchInput) searchInput.focus();
    }
    function startSearch() {
      if (!active || suspended || !searchInput || refreshing) return false;
      var query = searchInput.value.trim();
      if (!query) { message('Testansicht: Suchtext eingeben.'); searchInput.focus(); return false; }
      searchQuery = query;
      searchMode = true;
      searchResults = true;
      hierarchy = null;
      page = null;
      list.setWindow([]);
      searchVisibility();
      load({}, true);
      return true;
    }
    function clearPage() {
      var owned = inView(doc.activeElement);
      hierarchy = null;
      detailsPending = false;
      page = null;
      list.setWindow([]);
      renderGroups([]);
      searchVisibility();
      if (owned) root.focus();
    }
    function renderGroups(groups) {
      if (!groupsRoot) return;
      var focusedId = doc.activeElement && doc.activeElement.getAttribute ?
        doc.activeElement.getAttribute('data-group-id') : null;
      var owned = groupsRoot.contains(doc.activeElement);
      groupsRoot.textContent = '';
      groups.forEach(function (group) {
        var button = doc.createElement('button');
        button.type = 'button';
        button.textContent = group.name;
        button.setAttribute('data-group-id', group.id);
        button.setAttribute('aria-pressed', page && page.groupId === group.id ? 'true' : 'false');
        if (page && page.groupId === group.id) button.classList.add('active');
        button.addEventListener('click', function () { selectGroup(group.id); });
        groupsRoot.appendChild(button);
      });
      if (owned && focusedId) {
        var buttons = groupsRoot.querySelectorAll('button'), i;
        for (i = 0; i < buttons.length; i += 1) {
          if (buttons[i].getAttribute('data-group-id') === focusedId) {
            buttons[i].focus();
            break;
          }
        }
      }
    }
    function initList() {
      root.setAttribute('tabindex', '-1');
      list = options.virtualList.create({
        root: listRoot, document: doc, rowHeight: 52, maxRows: 40,
        key: function (row) { return row.stableId; },
        create: function () {
          var button = doc.createElement('button');
          button.addEventListener('click', function () {
            activate(button);
          });
          return button;
        },
        bind: function (button, row) {
          button.textContent = row.name;
          button.setAttribute('aria-label', row.name + (controller && options.play ? ' – Testwiedergabe' : ' – Wiedergabe gesperrt'));
        }
      });
    }
    function activate(button) {
      if (!currentPage() || !button.streamxRecord || page.rows.indexOf(button.streamxRecord) < 0) return;
      if (viewType === 'series' && !hierarchy) {
        openSeries(button.streamxRecord);
        return;
      }
      if (!controller || typeof controller.resolvePlay !== 'function' || typeof options.play !== 'function' ||
          page.status !== 'complete' || !page.scopeComplete) {
        message('Testansicht: Wiedergabe gesperrt.');
        return;
      }
      var row = button.streamxRecord, expected = scope(), focused = doc.activeElement, token = ++playRevision, called = false;
      var playType = hierarchy ? 'episode' : viewType;
      message('Testansicht: Wiedergabe wird aufgelöst.');
      try {
        controller.resolvePlay({sourceId:expected.sourceId,epoch:expected.epoch,generation:expected.generation,
          type:playType,stableId:row.stableId,seriesId:row.seriesId}, function (error, result) {
          if (called) return;
          called = true;
          if (!active || token !== playRevision || doc.activeElement !== focused || !sameScope(expected, scope()) ||
              !page || page.status !== 'complete' || !page.scopeComplete ||
              !sameScope(expected, page) || page.rows.indexOf(row) < 0) return;
          if (error || !result || result.type !== playType || result.stableId !== row.stableId ||
              typeof result.url !== 'string' || !Object.prototype.hasOwnProperty.call(formats, result.format)) {
            message('Testansicht: Wiedergabe nicht verfügbar.');
            return;
          }
          try {
            var failure = playFailure;
            playFocus = row.stableId;
            if (options.play(row, result) === false) { message('Testansicht: Wiedergabe nicht verfügbar.'); return; }
            if (failure === playFailure) message('Testansicht: Wiedergabe angefordert.');
            if (!suspended && (inView(doc.activeElement) || doc.activeElement === options.video)) button.focus();
          } catch (ignore) { message('Testansicht: Wiedergabe nicht verfügbar.'); }
        });
      } catch (ignore) {
        if (!called && active && token === playRevision) message('Testansicht: Wiedergabe nicht verfügbar.');
      }
    }
    function showPage(value, focus, focused) {
      page = value;
      var owned = inView(doc.activeElement);
      renderGroups(value.groups);
      if (groupsPreviousButton) groupsPreviousButton.disabled = value.groupsPreviousDone;
      if (groupsNextButton) groupsNextButton.disabled = value.groupsDone;
      if (previousButton) previousButton.disabled = value.previousDone;
      if (nextButton) nextButton.disabled = value.done;
      list.setWindow(value.rows);
      message(value.status === 'partial' || !value.scopeComplete ?
        'Testansicht: unvollständige Daten; Wiedergabe gesperrt.' :
        searchResults && !hierarchy && !value.rows.length ? 'Testansicht: keine Titel gefunden.' :
        searchResults && !hierarchy ? 'Testansicht: Titelsuche vollständig; keine Episoden-Vollsuche.' :
        viewType === 'series' && !hierarchy ? 'Testansicht: OK öffnet Staffeln.' :
        controller && options.play ? 'Testansicht: OK startet synthetische Wiedergabe.' :
        'Testansicht: Wiedergabe gesperrt.');
      if (!value.rows.length && owned) {
        if (searchMode && !hierarchy && categoryButton()) categoryButton().focus();
        else root.focus();
      }
      else if (focus && doc.activeElement === focused) list.focus(0);
    }
    function load(request, focus) {
      detailsPending = false;
      playRevision += 1;
      var token = ++revision, expected = scope(), focused = doc.activeElement, called = false;
      request.type = viewType;
      if (searchMode && searchResults) {
        request.search = searchQuery;
        request.searchAll = true;
      }
      request.current = function () { return active && token === revision && sameScope(expected, scope()); };
      message('Testansicht: lädt.');
      try {
        bridge.load(request, function (error, value) {
          if (called) return;
          called = true;
          if (!active || token !== revision) return;
          if (!sameScope(expected, scope())) {
            clearPage();
            message('Testansicht: Quelle geändert; erneut öffnen.');
            return;
          }
          if (error && error.code === 'XTREAM_STALE') {
            clearPage();
            message('Testansicht: Suche oder Quelle veraltet.');
            return;
          }
          if (error || !value || !sameScope(expected, value) || value.type !== viewType ||
              !Array.isArray(value.rows) || value.rows.length > 50 ||
              !Array.isArray(value.groups) || value.groups.length > 50 ||
              (value.status !== 'complete' && value.status !== 'partial')) {
            message('Testansicht: Daten nicht verfügbar.');
            return;
          }
          showPage(value, focus, focused);
        });
      } catch (ignore) {
        if (!called && active && token === revision) message('Testansicht: Daten nicht verfügbar.');
      }
    }
    function openSeries(row) {
      if (!controller || typeof controller.listEpisodes !== 'function' || detailsPending ||
          page.status !== 'complete' || !page.scopeComplete) {
        message('Testansicht: Serieninformationen nicht verfügbar.');
        return;
      }
      var expected = scope(), focused = doc.activeElement, parent = page, token = ++revision, called = false;
      detailsPending = true;
      playRevision += 1;
      message('Testansicht: Staffeln werden geladen.');
      try {
        controller.listEpisodes(row.stableId, function (result) {
          if (called) return;
          called = true;
          if (!active || token !== revision || viewType !== 'series') return;
          detailsPending = false;
          if (!sameScope(expected, scope()) || !result || !sameScope(expected, result)) {
            if (!sameScope(expected, scope())) clearPage();
            message('Testansicht: Quelle geändert; erneut öffnen.');
            return;
          }
          if (result.status !== 'complete' || result.complete !== true ||
              !Array.isArray(result.seasons) || !Array.isArray(result.items) ||
              result.seasons.length + result.items.length > 200000) {
            message(result.status === 'partial' ? 'Testansicht: unvollständige Seriendaten; Wiedergabe gesperrt.' :
              'Testansicht: Serieninformationen nicht verfügbar.');
            return;
          }
          var groups = [], byId = Object.create(null), valid = true;
          result.seasons.forEach(function (season) {
            if (!season || typeof season.id !== 'string' || typeof season.name !== 'string' ||
                season.seriesId !== row.stableId || byId['$' + season.id]) { valid = false; return; }
            var group = { id: season.id, name: season.name, rows: [] };
            groups.push(group);
            byId['$' + group.id] = group;
          });
          result.items.forEach(function (item) {
            var group = item && byId['$' + item.seasonId];
            if (!group || item.type !== 'episode' || item.seriesId !== row.stableId ||
                item.sourceId !== expected.sourceId || typeof item.id !== 'string' || typeof item.name !== 'string') {
              valid = false; return;
            }
            group.rows.push({ stableId: item.id, type: 'episode', seriesId: item.seriesId,
              name: item.name, group: group.name, groupId: group.id, sequence: group.rows.length });
          });
          if (!valid) { message('Testansicht: unvollständige Seriendaten; Wiedergabe gesperrt.'); return; }
          hierarchy = { parent: parent, seriesId: row.stableId, groups: groups, scope: expected };
          searchVisibility();
          showHierarchy(0, 0, 0, doc.activeElement === focused);
        });
      } catch (ignore) {
        if (!called && active && token === revision) {
          detailsPending = false;
          message('Testansicht: Serieninformationen nicht verfügbar.');
        }
      }
    }
    function showHierarchy(groupIndex, groupStart, rowStart, focus) {
      var groups = hierarchy.groups, group = groups[groupIndex] || null, rows = group ? group.rows : [];
      var shownGroups = groups.slice(groupStart, groupStart + 50);
      var shownRows = rows.slice(rowStart, rowStart + 50);
      var focused = doc.activeElement;
      hierarchy.groupIndex = groupIndex;
      hierarchy.groupStart = groupStart;
      hierarchy.rowStart = rowStart;
      showPage({ sourceId: hierarchy.scope.sourceId, epoch: hierarchy.scope.epoch,
        generation: hierarchy.scope.generation, type: 'series', status: 'complete', scopeComplete: true,
        rows: shownRows, groups: shownGroups, groupId: group && group.id,
        done: rowStart + shownRows.length >= rows.length, previousDone: rowStart === 0,
        groupsDone: groupStart + shownGroups.length >= groups.length, groupsPreviousDone: groupStart === 0
      }, focus, focused);
    }
    function back() {
      if (!active) return false;
      if (detailsPending) {
        detailsPending = false;
        revision += 1;
        message('Testansicht: Serienauswahl.');
        return true;
      }
      if (hierarchy) {
        var old = hierarchy;
        hierarchy = null;
        searchVisibility();
        revision += 1;
        playRevision += 1;
        if (!sameScope(old.scope, scope())) { clearPage(); message('Testansicht: Quelle geändert; erneut öffnen.'); return true; }
        showPage(old.parent, false, doc.activeElement);
        if (!list.focusKey(old.seriesId)) root.focus();
        return true;
      }
      if (searchMode && searchResults && listRoot.contains(doc.activeElement)) {
        searchCategories(true);
        return true;
      }
      return exit();
    }
    function enter() {
      if (!enabled || active || !bridge || typeof bridge.load !== 'function' ||
          !source || typeof source.snapshot !== 'function' || !doc || !root ||
          !options.virtualList || typeof options.virtualList.create !== 'function') return false;
      active = true;
      suspended = false;
      searchMode = false;
      searchResults = false;
      searchVisibility();
      origin = doc.activeElement;
      root.classList.remove('hidden');
      initList();
      if (controller) {
        if (hasCredentials()) {
          showLogin(false);
          root.focus();
          connect();
        } else showLogin(true);
      } else load({}, true);
      return true;
    }
    function login() {
      if (!active || !credentials || typeof credentials.write !== 'function' ||
          !hostInput || !userInput || !passInput || !loginButton) return false;
      var value = { host: hostInput.value.trim(), user: userInput.value.trim(), pass: passInput.value };
      if (!value.host || !value.user || !value.pass) {
        message('Synthetische Testdaten vollständig eingeben.');
        if (hostInput) hostInput.focus();
        return false;
      }
      var token = ++loginRevision, called = false;
      message('RAM-Sitzung wird vorbereitet.');
      function reject() {
        if (!called) return;
        try { credentials.logout(function () {}); } catch (ignore) {}
        if (active && token === loginRevision) message('RAM-Anmeldung nicht verfügbar.');
      }
      try {
        credentials.write(value, true, function (error, stored) {
          if (called) return;
          called = true;
          if (!active || token !== loginRevision) { reject(); return; }
          var capability;
          try { capability = credentials.capability(); } catch (ignore) { capability = null; }
          if (error || stored !== 'session' || !capability || capability.persistent !== false) {
            reject();
            return;
          }
          credentials.requestPersistence('session', function (sessionError, mode) {
            if (!active || token !== loginRevision) { reject(); return; }
            if (sessionError || mode !== 'session') { reject(); return; }
            hostInput.value = '';
            userInput.value = '';
            passInput.value = '';
            showLogin(false);
            root.focus();
            connect();
          });
        });
      } catch (ignore) {
        message('RAM-Anmeldung nicht verfügbar.');
      }
      return true;
    }
    function connect() {
      if (!hasCredentials()) { showLogin(true); return; }
      var token = ++operation, called = false, focusOwner = doc.activeElement;
      message('Testansicht: verbindet.');
      try {
        controller.connect(function (result) {
          if (called) return;
          called = true;
          if (!active || token !== operation) return;
          if (!result || (result.status !== 'complete' && result.status !== 'partial')) {
            if (responseTooLarge(null, result)) {
              showLogin(true);
              message('Eine Katalogantwort ist zu groß. Anmeldung nicht abgeschlossen.');
              return;
            }
            message('Testansicht: Verbindung nicht verfügbar.');
            return;
          }
          load({}, doc.activeElement === focusOwner);
        });
      } catch (ignore) {
        if (!called && active && token === operation) message('Testansicht: Verbindung nicht verfügbar.');
      }
    }
    function refresh() {
      if (!active || !controller || refreshing || !currentPage()) return false;
      var token = ++operation, called = false, parent = hierarchy ? hierarchy.parent : page;
      playRevision += 1;
      refreshing = true;
      revision += 1;
      detailsPending = false;
      message('Testansicht: aktualisiert.');
      try {
        controller.refresh(viewType, function (error, result) {
          if (called) return;
          called = true;
          if (!active || token !== operation) return;
          refreshing = false;
          if (error || !result || result.status !== 'complete') {
            if (responseTooLarge(error, result)) {
              message('Eine Katalogantwort ist zu groß; bisherige Daten bleiben erhalten.');
              return;
            }
            message('Testansicht: Aktualisierung fehlgeschlagen; bisherige Daten bleiben.');
            return;
          }
          hierarchy = null;
          searchVisibility();
          load(parent ? { groupId: parent.groupId, groupAfter: parent.groupAfter, after: parent.after } : {}, false);
        });
      } catch (ignore) {
        if (!called && active && token === operation) {
          refreshing = false;
          message('Testansicht: Aktualisierung fehlgeschlagen; bisherige Daten bleiben.');
        }
      }
      return true;
    }
    function cancel() {
      if (!active || !controller) return false;
      operation += 1;
      playRevision += 1;
      refreshing = false;
      revision += 1;
      controller.cancel();
      clearPage();
      message('Testansicht: abgebrochen.');
      return true;
    }
    function logout() {
      if (!active || !controller || loggingOut) return false;
      var token = ++operation, called = false;
      playRevision += 1;
      loggingOut = true;
      refreshing = false;
      revision += 1;
      clearPage();
      message('Testansicht: meldet ab.');
      try { if (typeof options.logout === 'function') options.logout(); } catch (ignore) {}
      try {
        controller.logout(function (result) {
          if (called) return;
          called = true;
          loggingOut = false;
          if (!active || token !== operation) return;
          if (result && result.loggedOut) {
            clearPage();
            showLogin(true);
            message('Testansicht: abgemeldet. Nur RAM-Sitzung; gespeicherte Anmeldung wird nicht wiederhergestellt.');
          } else message('Testansicht: Abmeldung fehlgeschlagen.');
        });
      } catch (ignore) {
        if (!called) {
          loggingOut = false;
          if (active && token === operation) message('Testansicht: Abmeldung fehlgeschlagen.');
        }
      }
      return true;
    }
    function exit() {
      if (!active) return false;
      active = false;
      suspended = false;
      searchMode = false;
      searchResults = false;
      searchVisibility();
      hierarchy = null;
      detailsPending = false;
      revision += 1;
      playRevision += 1;
      operation += 1;
      loginRevision += 1;
      refreshing = false;
      if (controller) controller.cancel();
      var owned = inView(doc.activeElement), fallback = null;
      list.destroy();
      list = null;
      page = null;
      renderGroups([]);
      root.classList.add('hidden');
      message('');
      if (owned && available(origin)) origin.focus();
      else if (owned) {
        try { fallback = typeof options.fallback === 'function' ? options.fallback() : options.fallback; } catch (ignore) {}
        if (available(fallback)) fallback.focus();
      }
      origin = null;
      return true;
    }
    function group(id) {
      if (searchMode && !hierarchy || !currentPage() || !page.groups.some(function (item) { return item.id === id; })) return false;
      if (hierarchy) {
        var index = -1;
        hierarchy.groups.some(function (item, i) { if (item.id === id) { index = i; return true; } return false; });
        if (index < 0) return false;
        playRevision += 1;
        showHierarchy(index, hierarchy.groupStart, 0, true);
        return true;
      }
      load({ groupId: id, groupAfter: page.groupAfter }, true);
      return true;
    }
    function next() {
      if (!currentPage() || page.done) return false;
      if (hierarchy) { playRevision += 1; showHierarchy(hierarchy.groupIndex, hierarchy.groupStart, hierarchy.rowStart + 50, true); return true; }
      load({ groupId: page.groupId, groupAfter: page.groupAfter, after: page.nextAfter }, true);
      return true;
    }
    function previous() {
      if (!currentPage() || page.previousDone) return false;
      if (hierarchy) { playRevision += 1; showHierarchy(hierarchy.groupIndex, hierarchy.groupStart, Math.max(0, hierarchy.rowStart - 50), true); return true; }
      load({ groupId: page.groupId, groupAfter: page.groupAfter, backward: true, before: page.previousAnchor }, true);
      return true;
    }
    function groupsNext() {
      if (searchMode && !hierarchy) return false;
      if (!currentPage() || page.groupsDone) return false;
      if (hierarchy) { showHierarchy(hierarchy.groupIndex, hierarchy.groupStart + 50, hierarchy.rowStart, false); return true; }
      load({ groupId: page.groupId, groupAfter: page.nextGroupAfter, after: page.after }, false);
      return true;
    }
    function groupsPrevious() {
      if (searchMode && !hierarchy) return false;
      if (!currentPage() || page.groupsPreviousDone) return false;
      if (hierarchy) { showHierarchy(hierarchy.groupIndex, Math.max(0, hierarchy.groupStart - 50), hierarchy.rowStart, false); return true; }
      load({ groupId: page.groupId, groupsBackward: true, groupsBefore: page.groupAfter + 1, after: page.after }, false);
      return true;
    }
    function currentPage() {
      if (!active || !page) return false;
      if (sameScope(page, scope())) return true;
      revision += 1;
      clearPage();
      message('Testansicht: Quelle geändert; erneut öffnen.');
      return false;
    }
    function selectType(type) {
      if (!active || suspended || ['live', 'movies', 'series'].indexOf(type) < 0 || type === viewType && !searchMode) return false;
      if (refreshing) { message('Testansicht: Aktualisierung läuft.'); return false; }
      if (searchMode) {
        searchQuery = searchInput ? searchInput.value.trim() : '';
        if (!searchQuery) { message('Testansicht: Suchtext eingeben.'); if (searchInput) searchInput.focus(); return false; }
      }
      viewType = type;
      hierarchy = null;
      detailsPending = false;
      playRevision += 1;
      page = null;
      list.setWindow([]);
      renderGroups([]);
      if (previousButton) previousButton.disabled = true;
      if (nextButton) nextButton.disabled = true;
      if (groupsPreviousButton) groupsPreviousButton.disabled = true;
      if (groupsNextButton) groupsNextButton.disabled = true;
      message('Testansicht: lädt.');
      if (liveButton) {
        liveButton.classList.toggle('active', type === 'live');
        liveButton.setAttribute('aria-pressed', type === 'live' ? 'true' : 'false');
      }
      if (moviesButton) {
        moviesButton.classList.toggle('active', type === 'movies');
        moviesButton.setAttribute('aria-pressed', type === 'movies' ? 'true' : 'false');
      }
      if (seriesButton) {
        seriesButton.classList.toggle('active', type === 'series');
        seriesButton.setAttribute('aria-pressed', type === 'series' ? 'true' : 'false');
      }
      if (options.heading) options.heading.textContent = type === 'series' ? 'Xtream Serien – Hosttest' : type === 'movies' ? 'Xtream Filme – Hosttest' : 'Xtream Live – Hosttest';
      if (groupsRoot) groupsRoot.setAttribute('aria-label', type === 'series' ? 'Synthetische Serienkategorien' : type === 'movies' ? 'Synthetische Filmkategorien' : 'Synthetische Gruppen');
      if (listRoot) listRoot.setAttribute('aria-label', type === 'series' ? 'Synthetische Serien' : type === 'movies' ? 'Synthetische Filme' : 'Synthetische Sender');
      if (searchMode) {
        searchResults = true;
        searchVisibility();
        load({}, true);
      } else load({}, false);
      return true;
    }
    function suspendForPlayback() {
      if (!active || suspended || viewType === 'live') return false;
      suspended = true;
      root.classList.add('hidden');
      return true;
    }
    function resumeAfterPlayback() {
      if (!active || !suspended) return false;
      suspended = false;
      root.classList.remove('hidden');
      if (!currentPage()) { root.focus(); return true; }
      if (!playFocus || !list.focusKey(playFocus)) root.focus();
      return true;
    }
    function navigate(key) {
      if (!active || suspended) return false;
      if (key === 'Back') return back();
      var focused = doc.activeElement;
      var groups = groupsRoot ? groupsRoot.querySelectorAll('button') : [];
      var groupIndex = -1, i;
      if (focused === root) {
        if (key === 'ArrowUp' && closeButton) closeButton.focus();
        else if (key === 'ArrowDown' && loginRoot && !loginRoot.classList.contains('hidden') && hostInput) hostInput.focus();
        else if (key === 'ArrowDown' && controller && cancelButton) cancelButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        return true;
      }
      if (loginRoot && !loginRoot.classList.contains('hidden') && loginRoot.contains(focused)) {
        var loginFields = [hostInput, userInput, passInput, loginButton], loginIndex = loginFields.indexOf(focused);
        if (key === 'ArrowDown' && loginIndex >= 0 && loginIndex + 1 < loginFields.length) loginFields[loginIndex + 1].focus();
        else if (key === 'ArrowUp' && loginIndex > 0) loginFields[loginIndex - 1].focus();
        else if (key === 'ArrowUp' && closeButton) closeButton.focus();
        return true;
      }
      if (focused === closeButton) {
        if (key === 'ArrowLeft' && seriesButton) { seriesButton.focus(); return true; }
        if (key === 'ArrowDown' && loginRoot && !loginRoot.classList.contains('hidden') && hostInput) hostInput.focus();
        if (key === 'ArrowRight' && searchInput) { searchInput.focus(); return true; }
        if (key === 'ArrowDown' && controller && refreshButton) refreshButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        return true;
      }
      if (focused === liveButton || focused === moviesButton || focused === seriesButton) {
        if (key === 'ArrowLeft' && focused === moviesButton) liveButton.focus();
        else if (key === 'ArrowLeft' && focused === seriesButton && moviesButton) moviesButton.focus();
        else if (key === 'ArrowRight' && focused === liveButton) moviesButton.focus();
        else if (key === 'ArrowRight' && focused === moviesButton && seriesButton) seriesButton.focus();
        else if (key === 'ArrowRight' && focused === seriesButton && closeButton) closeButton.focus();
        else if (key === 'ArrowDown' && searchMode && searchResults && page && page.rows.length) list.focus(0);
        else if (key === 'ArrowDown' && searchMode && searchInput) searchInput.focus();
        else if (key === 'ArrowDown' && groupsRoot && groupsRoot.querySelectorAll('button').length) groupsRoot.querySelector('button').focus();
        else if (key === 'ArrowUp' && closeButton) closeButton.focus();
        return true;
      }
      if (focused === searchInput || focused === searchButton) {
        if (key === 'ArrowUp' && categoryButton()) categoryButton().focus();
        else if (key === 'ArrowDown' && focused === searchInput && searchButton) searchButton.focus();
        else if (key === 'ArrowDown' && searchMode && searchResults && page && page.rows.length) list.focus(0);
        else if (key === 'ArrowDown' && groups.length && !searchMode) groups[0].focus();
        else if (key === 'ArrowRight' && focused === searchInput && searchButton) searchButton.focus();
        else if (key === 'ArrowLeft' && focused === searchButton && searchInput) searchInput.focus();
        return true;
      }
      if (controller && (focused === refreshButton || focused === cancelButton || focused === logoutButton)) {
        if (key === 'ArrowLeft' && focused === logoutButton) cancelButton.focus();
        else if (key === 'ArrowLeft' && focused === cancelButton) refreshButton.focus();
        else if (key === 'ArrowRight' && focused === refreshButton) cancelButton.focus();
        else if (key === 'ArrowRight' && focused === cancelButton) logoutButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        else if (key === 'ArrowUp' && closeButton) closeButton.focus();
        return true;
      }
      for (i = 0; i < groups.length; i += 1) if (groups[i] === focused) groupIndex = i;
      if (groupIndex >= 0) {
        if (key === 'ArrowUp' && controller && refreshButton) { refreshButton.focus(); return true; }
        if (key === 'ArrowDown' && page && page.rows.length) return list.focus(0);
        if (key === 'ArrowLeft' && groupIndex > 0) { groups[groupIndex - 1].focus(); return true; }
        if (key === 'ArrowRight' && groupIndex + 1 < groups.length) { groups[groupIndex + 1].focus(); return true; }
        if (key === 'ArrowRight' && groupsNextButton && !groupsNextButton.disabled) { groupsNextButton.focus(); return true; }
        if (key === 'ArrowLeft' && groupsPreviousButton && !groupsPreviousButton.disabled) { groupsPreviousButton.focus(); return true; }
        return true;
      }
      if (groupsPreviousButton && focused === groupsPreviousButton || groupsNextButton && focused === groupsNextButton) {
        if (key === 'ArrowLeft' && groupsPreviousButton && focused === groupsNextButton && !groupsPreviousButton.disabled) groupsPreviousButton.focus();
        else if (key === 'ArrowRight' && groupsNextButton && focused === groupsPreviousButton && !groupsNextButton.disabled) groupsNextButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        return true;
      }
      if (listRoot.contains(focused)) {
        if (searchMode && !hierarchy && (key === 'ArrowLeft' || key === 'ArrowUp' && !list.stats().index)) {
          if (categoryButton()) categoryButton().focus();
          return true;
        }
        if (key === 'ArrowUp') {
          if (!list.move(-1) && groups.length) groups[groups.length - 1].focus();
          return true;
        }
        if (key === 'ArrowDown') {
          if (!list.move(1) && nextButton && !nextButton.disabled) nextButton.focus();
          return true;
        }
        if (key === 'ArrowLeft' && groups.length) {
          for (i = 0; i < groups.length; i += 1) {
            if (groups[i].getAttribute('data-group-id') === (page && page.groupId)) {
              groups[i].focus(); return true;
            }
          }
          groups[0].focus(); return true;
        }
        if (key === 'ArrowRight' && nextButton && !nextButton.disabled) { nextButton.focus(); return true; }
      }
      if (key === 'ArrowUp' && previousButton && (focused === previousButton || focused === nextButton) && groups.length) {
        groups[0].focus(); return true;
      }
      if (key === 'ArrowDown' && (focused === previousButton || focused === nextButton) && closeButton) {
        closeButton.focus(); return true;
      }
      if (key === 'ArrowLeft' && nextButton && doc.activeElement === nextButton && previousButton) {
        previousButton.focus(); return true;
      }
      if (key === 'ArrowRight' && previousButton && doc.activeElement === previousButton && nextButton) {
        nextButton.focus(); return true;
      }
      return true;
    }
    function selectGroup(id) {
      if (!group(id)) return false;
      var buttons = groupsRoot ? groupsRoot.querySelectorAll('button') : [], i;
      for (i = 0; i < buttons.length; i += 1) {
        if (buttons[i].getAttribute('data-group-id') === id) {
          buttons[i].classList.add('active');
          buttons[i].setAttribute('aria-pressed', 'true');
        } else {
          buttons[i].classList.remove('active');
          buttons[i].setAttribute('aria-pressed', 'false');
        }
      }
      return true;
    }
    if (previousButton) previousButton.addEventListener('click', previous);
    if (nextButton) nextButton.addEventListener('click', next);
    if (groupsPreviousButton) groupsPreviousButton.addEventListener('click', groupsPrevious);
    if (groupsNextButton) groupsNextButton.addEventListener('click', groupsNext);
    if (closeButton) closeButton.addEventListener('click', back);
    if (liveButton) liveButton.addEventListener('click', function () { selectType('live'); });
    if (moviesButton) moviesButton.addEventListener('click', function () { selectType('movies'); });
    if (seriesButton) seriesButton.addEventListener('click', function () { selectType('series'); });
    if (searchButton && searchInput) {
      searchButton.addEventListener('click', startSearch);
      searchInput.addEventListener('focus', function () { editValue = searchInput.value; });
      searchInput.addEventListener('input', function () {
        if (active && searchMode && searchResults) searchCategories(false);
      });
      searchInput.streamxFinish = function (submit) {
        if (!submit) searchInput.value = editValue;
        if (submit) startSearch();
        else searchButton.focus();
      };
    }
    if (controller && refreshButton && cancelButton && logoutButton) {
      refreshButton.parentNode.classList.remove('hidden');
      refreshButton.addEventListener('click', refresh);
      cancelButton.addEventListener('click', cancel);
      logoutButton.addEventListener('click', logout);
    }
    if (loginButton) loginButton.addEventListener('click', login);
    return {
      enter: enter, back: back, disable: function () { enabled = false; return exit(); },
      playError: function () { playFailure += 1; if (active) message('Testansicht: Wiedergabe nicht verfügbar.'); },
      selectGroup: selectGroup, selectType: selectType, suspendForPlayback: suspendForPlayback,
      resumeAfterPlayback: resumeAfterPlayback, visible: function () { return active && !suspended; },
      next: next, previous: previous, navigate: navigate,
      groupsNext: groupsNext, groupsPrevious: groupsPrevious,
      active: function () { return active; },
      snapshot: function () { return currentPage() ? page : null; }
    };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-live-test-view'); } catch (streamxTraceIgnored) {} }());
