/* Bounded catalog view preparation, ES5; no DOM, network or retained full catalog. */
(function (root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXCatalogBrowser = factory();
}(this,function () {
  'use strict';
  function load(source,request,callback) {
    var group = null, selected = null, focused = null;
    var catalogId = source.metadata ? source.metadata.catalogId : request.catalogId;
    var after = request.after === undefined ? -1 : request.after;
    var groupAfter = request.groupAfter === undefined ? -1 : request.groupAfter;
    function finish(e,value) { if (callback) { var cb = callback; callback = null; cb(e,value); } }
    function resolve() {
      if (!request.groupId) {
        if (!request.preferFirst) { identities(); return; }
        source.getGroups({ type: request.type, catalogId: catalogId, limit: 1 },function (e,p) { if (e) finish(e); else { group = p.items[0] || null; identities(); } });
        return;
      }
      source.getGroup({ type: request.type, groupId: request.groupId, catalogId: catalogId },function (e,g) {
        if (e) { finish(e); return; }
        if (g) { group = g; identities(); return; }
        source.getGroups({ type: request.type, catalogId: catalogId, limit: 1 },function (bad,page) {
          if (bad) { finish(bad); return; }
          group = page.items[0] || null; after = -1; identities();
        });
      });
    }
    function identities() {
      if (!request.reconcile || !request.selectedId) { focus(); return; }
      source.getById({ stableId: request.selectedId, catalogId: catalogId },function (e,v) { if (e) finish(e); else { selected = v; focus(); } });
    }
    function focus() {
      if (!request.reconcile || !request.focusId) { groups(); return; }
      if (request.focusId === request.selectedId) { focused = selected; groups(); return; }
      source.getById({ stableId: request.focusId, catalogId: catalogId },function (e,v) { if (e) finish(e); else { focused = v; groups(); } });
    }
    function groups() {
      if (request.ensureGroup && group) groupAfter = group.firstSequence - 1;
      if (focused && focused.type === request.type && (!group || focused.groupId === group.id)) after = focused.sequence - 1;
      source.getGroups({ type: request.type, catalogId: catalogId, afterSequence: groupAfter, limit: 50 },function (e,g) {
        if (e) { finish(e); return; }
        rows(g,false);
      });
    }
    function rows(g,retried) {
      source.query({ type: request.type, catalogId: catalogId, groupId: group && group.id, search: request.search || '',
        afterSequence: after, limit: 100, scanLimit: 1000 },function (e,p) {
        if (e) { finish(e); return; }
        if (!p.items.length && p.done && after !== -1 && request.reconcile && !retried) { after = -1; rows(g,true); return; }
        finish(null,{ rows: p.items, groups: g.items, group: group, groupId: group && group.id,
          after: after, nextAfter: p.afterSequence, done: p.done, scanned: p.scanned,
          groupAfter: groupAfter, nextGroupAfter: g.afterSequence, groupsDone: g.done,
          selectedMatch: selected, catalogId: p.catalogId });
      });
    }
    try { resolve(); } catch (ignore) { finish({ code: 'REPO_PREPARE_FAILED' }); }
  }
  return { load: load };
}));
