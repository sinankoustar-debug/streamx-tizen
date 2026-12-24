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
    var groupsRoot = options.groupsRoot, groupsPreviousButton = options.groupsPreviousButton;
    var groupsNextButton = options.groupsNextButton, previousButton = options.previousButton;
    var nextButton = options.nextButton, closeButton = options.closeButton;
    var list = null, page = null, origin = null, viewType = 'live', suspended = false, playFocus = null;
    var status = options.status;
    var controller = options.controller, operation = 0, refreshing = false, loggingOut = false, playRevision = 0, playFailure = 0;
    var refreshButton = options.refreshButton, cancelButton = options.cancelButton, logoutButton = options.logoutButton;
    var liveButton = options.liveButton, moviesButton = options.moviesButton;
    var formats = { mp4: true, mkv: true, avi: true, m3u8: true, ts: true, mov: true, webm: true };

    function message(text) { if (status) status.textContent = text; }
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
    function sameScope(a, b) {
      return !!a && !!b && a.sourceId === b.sourceId &&
        a.epoch === b.epoch && a.generation === b.generation;
    }
    function inView(node) { return !!node && root.contains(node); }
    function clearPage() {
      var owned = inView(doc.activeElement);
      page = null;
      list.setWindow([]);
      renderGroups([]);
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
      if (!controller || typeof controller.resolvePlay !== 'function' || typeof options.play !== 'function' ||
          page.status !== 'complete' || !page.scopeComplete) {
        message('Testansicht: Wiedergabe gesperrt.');
        return;
      }
      var row = button.streamxRecord, expected = scope(), focused = doc.activeElement, token = ++playRevision, called = false;
      message('Testansicht: Wiedergabe wird aufgelöst.');
      try {
        controller.resolvePlay({sourceId:expected.sourceId,epoch:expected.epoch,generation:expected.generation,
          type:viewType,stableId:row.stableId}, function (error, result) {
          if (called) return;
          called = true;
          if (!active || token !== playRevision || doc.activeElement !== focused || !sameScope(expected, scope()) ||
              !page || page.status !== 'complete' || !page.scopeComplete ||
              !sameScope(expected, page) || page.rows.indexOf(row) < 0) return;
          if (error || !result || result.type !== viewType || result.stableId !== row.stableId ||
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
    function load(request, focus) {
      playRevision += 1;
      var token = ++revision, expected = scope(), focused = doc.activeElement, called = false;
      request.type = viewType;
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
          if (error || !value || !sameScope(expected, value) || value.type !== viewType ||
              !Array.isArray(value.rows) || value.rows.length > 50 ||
              !Array.isArray(value.groups) || value.groups.length > 50 ||
              (value.status !== 'complete' && value.status !== 'partial')) {
            message('Testansicht: Daten nicht verfügbar.');
            return;
          }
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
            controller && options.play ? 'Testansicht: OK startet synthetische Wiedergabe.' :
            'Testansicht: Wiedergabe gesperrt.');
          if (!value.rows.length && owned) root.focus();
          else if (focus && doc.activeElement === focused) list.focus(0);
        });
      } catch (ignore) {
        if (!called && active && token === revision) message('Testansicht: Daten nicht verfügbar.');
      }
    }
    function enter() {
      if (!enabled || active || !bridge || typeof bridge.load !== 'function' ||
          !source || typeof source.snapshot !== 'function' || !doc || !root ||
          !options.virtualList || typeof options.virtualList.create !== 'function') return false;
      active = true;
      suspended = false;
      origin = doc.activeElement;
      root.classList.remove('hidden');
      initList();
      if (controller) {
        root.focus();
        connect();
      } else load({}, true);
      return true;
    }
    function connect() {
      var token = ++operation, called = false, focusOwner = doc.activeElement;
      message('Testansicht: verbindet.');
      try {
        controller.connect(function (result) {
          if (called) return;
          called = true;
          if (!active || token !== operation) return;
          if (!result || (result.status !== 'complete' && result.status !== 'partial')) {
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
      var token = ++operation, called = false;
      playRevision += 1;
      refreshing = true;
      revision += 1;
      message('Testansicht: aktualisiert.');
      try {
        controller.refresh(viewType, function (error, result) {
          if (called) return;
          called = true;
          if (!active || token !== operation) return;
          refreshing = false;
          if (error || !result || result.status !== 'complete') {
            message('Testansicht: Aktualisierung fehlgeschlagen; bisherige Daten bleiben.');
            return;
          }
          load(page ? { groupId: page.groupId, groupAfter: page.groupAfter, after: page.after } : {}, false);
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
          message(result && result.loggedOut ? 'Testansicht: abgemeldet.' : 'Testansicht: Abmeldung fehlgeschlagen.');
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
      revision += 1;
      playRevision += 1;
      operation += 1;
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
      if (!currentPage() || !page.groups.some(function (item) { return item.id === id; })) return false;
      load({ groupId: id, groupAfter: page.groupAfter }, true);
      return true;
    }
    function next() {
      if (!currentPage() || page.done) return false;
      load({ groupId: page.groupId, groupAfter: page.groupAfter, after: page.nextAfter }, true);
      return true;
    }
    function previous() {
      if (!currentPage() || page.previousDone) return false;
      load({ groupId: page.groupId, groupAfter: page.groupAfter, backward: true, before: page.previousAnchor }, true);
      return true;
    }
    function groupsNext() {
      if (!currentPage() || page.groupsDone) return false;
      load({ groupId: page.groupId, groupAfter: page.nextGroupAfter, after: page.after }, false);
      return true;
    }
    function groupsPrevious() {
      if (!currentPage() || page.groupsPreviousDone) return false;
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
      if (!active || suspended || ['live', 'movies'].indexOf(type) < 0 || type === viewType) return false;
      viewType = type;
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
      if (options.heading) options.heading.textContent = type === 'movies' ? 'Xtream Filme – Hosttest' : 'Xtream Live – Hosttest';
      if (groupsRoot) groupsRoot.setAttribute('aria-label', type === 'movies' ? 'Synthetische Filmkategorien' : 'Synthetische Gruppen');
      if (listRoot) listRoot.setAttribute('aria-label', type === 'movies' ? 'Synthetische Filme' : 'Synthetische Sender');
      load({}, false);
      return true;
    }
    function suspendForPlayback() {
      if (!active || suspended || viewType !== 'movies') return false;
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
      if (key === 'Back') return exit();
      var focused = doc.activeElement;
      var groups = groupsRoot ? groupsRoot.querySelectorAll('button') : [];
      var groupIndex = -1, i;
      if (focused === root) {
        if (key === 'ArrowUp' && closeButton) closeButton.focus();
        else if (key === 'ArrowDown' && controller && cancelButton) cancelButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        return true;
      }
      if (focused === closeButton) {
        if (key === 'ArrowDown' && controller && refreshButton) refreshButton.focus();
        else if (key === 'ArrowDown' && groups.length) groups[0].focus();
        return true;
      }
      if (focused === liveButton || focused === moviesButton) {
        if (key === 'ArrowLeft' && focused === moviesButton) liveButton.focus();
        else if (key === 'ArrowRight' && focused === liveButton) moviesButton.focus();
        else if (key === 'ArrowDown' && groupsRoot && groupsRoot.querySelectorAll('button').length) groupsRoot.querySelector('button').focus();
        else if (key === 'ArrowUp' && closeButton) closeButton.focus();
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
    if (closeButton) closeButton.addEventListener('click', exit);
    if (liveButton) liveButton.addEventListener('click', function () { selectType('live'); });
    if (moviesButton) moviesButton.addEventListener('click', function () { selectType('movies'); });
    if (controller && refreshButton && cancelButton && logoutButton) {
      refreshButton.parentNode.classList.remove('hidden');
      refreshButton.addEventListener('click', refresh);
      cancelButton.addEventListener('click', cancel);
      logoutButton.addEventListener('click', logout);
    }
    return {
      enter: enter, back: exit, disable: function () { enabled = false; return exit(); },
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
