(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamLiveTestView = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var enabled = options.enabled === true, active = false, revision = 0;
    var bridge = options.bridge, source = options.source, doc = options.document;
    var root = options.root, list = null, page = null, origin = null;
    var status = options.status;

    function message(text) { if (status) status.textContent = text; }
    function available(node) {
      if (!node || !doc.body.contains(node)) return false;
      while (node && node !== doc.body) {
        if (node.disabled || node.hidden || node.getAttribute && node.getAttribute('aria-hidden') === 'true' ||
            node.classList && node.classList.contains('hidden')) return false;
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
      if (owned) root.focus();
    }
    function initList() {
      root.setAttribute('tabindex', '-1');
      list = options.virtualList.create({
        root: root, document: doc, rowHeight: 52, maxRows: 40,
        key: function (row) { return row.stableId; },
        create: function () {
          var button = doc.createElement('button');
          button.addEventListener('click', function () {
            if (active) message(page && !page.scopeComplete ?
              'Testansicht: unvollständige Daten; Wiedergabe gesperrt.' :
              'Testansicht: Wiedergabe gesperrt.');
          });
          return button;
        },
        bind: function (button, row) {
          button.textContent = row.name;
          button.setAttribute('aria-label', row.name + ' – Wiedergabe gesperrt');
        }
      });
    }
    function load(request, focus) {
      var token = ++revision, expected = scope(), focused = doc.activeElement, called = false;
      request.type = 'live';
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
          if (error || !value || !sameScope(expected, value) || value.type !== 'live' ||
              !Array.isArray(value.rows) || value.rows.length > 50 ||
              !Array.isArray(value.groups) || value.groups.length > 50 ||
              (value.status !== 'complete' && value.status !== 'partial')) {
            message('Testansicht: Daten nicht verfügbar.');
            return;
          }
          page = value;
          var owned = inView(doc.activeElement);
          list.setWindow(value.rows);
          message(value.status === 'partial' || !value.scopeComplete ?
            'Testansicht: unvollständige Daten; Wiedergabe gesperrt.' :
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
      origin = doc.activeElement;
      initList();
      load({}, true);
      return true;
    }
    function exit() {
      if (!active) return false;
      active = false;
      revision += 1;
      var owned = inView(doc.activeElement);
      list.destroy();
      list = null;
      page = null;
      message('');
      if (owned && available(origin)) origin.focus();
      else if (owned && available(options.fallback)) options.fallback.focus();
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
    return {
      enter: enter, back: exit, disable: function () { enabled = false; return exit(); },
      selectGroup: group, next: next, previous: previous,
      groupsNext: groupsNext, groupsPrevious: groupsPrevious,
      snapshot: function () { return currentPage() ? page : null; }
    };
  }
  return { create: create };
}));
