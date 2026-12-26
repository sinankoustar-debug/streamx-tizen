try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.enter("catalog-browser"); } catch (streamxTraceIgnored) {}
/* Bounded catalog view preparation, ES5; no DOM, network or retained full catalog. */
(function (root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXCatalogBrowser = factory();
}(this,function () {
  'use strict';
  function load(source,request,callback) {
    function current(){return !request.current||request.current();}
    function read(method,options,cb){if(!current()){finish({code:'REPO_STALE_PAGE'});return;}var measured=request.metrics&&method!=='getById',h=measured&&request.metrics.begin(method==='query'||options.kind==='entries'?'senders.query':'groups.query');source[method](options,function(e,p){if(measured)request.metrics.end(h,e?'error':'ok',{records:p&&p.scanned!==undefined?p.scanned:p&&p.items?p.items.length:p?1:0});if(!current()){finish({code:'REPO_STALE_PAGE'});return;}cb(e,p);});}
    var group = null, selected = null, focused = null;
    var catalogId = source.metadata ? source.metadata.catalogId : request.catalogId;
    var after = request.after === undefined ? -1 : request.after;
    var groupAfter = request.groupAfter === undefined ? -1 : request.groupAfter;
    function finish(e,value) { if (callback) { var cb = callback; callback = null; cb(e,value); } }
    function resolve() {
      if (!request.groupId) {
        if (!request.preferFirst) { identities(); return; }
        read('getGroups',{ type: request.type, catalogId: catalogId, limit: 1 },function (e,p) { if (e) finish(e); else { group = p.items[0] || null; identities(); } });
        return;
      }
      read('getGroup',{ type: request.type, groupId: request.groupId, catalogId: catalogId },function (e,g) {
        if (e) { finish(e); return; }
        if (g) { group = g; identities(); return; }
        read('getGroups',{ type: request.type, catalogId: catalogId, limit: 1 },function (bad,page) {
          if (bad) { finish(bad); return; }
          group = page.items[0] || null; after = -1; identities();
        });
      });
    }
    function identities() {
      if (!request.reconcile || !request.selectedId) { focus(); return; }
      read('getById',{ stableId: request.selectedId, catalogId: catalogId },function (e,v) { if (e) finish(e); else { selected = v; focus(); } });
    }
    function focus() {
      if (!request.reconcile || !request.focusId) { groups(); return; }
      if (request.focusId === request.selectedId) { focused = selected; groups(); return; }
      read('getById',{ stableId: request.focusId, catalogId: catalogId },function (e,v) { if (e) finish(e); else { focused = v; groups(); } });
    }
    function groups() {
      if (request.ensureGroup && group) groupAfter = group.firstSequence - 1;
      if (!source.ordered && focused && focused.type === request.type && (request.search&&request.searchAll || !group || focused.groupId === group.id)) after = focused.sequence - 1;
      if(request.groupsBackward){read('readWindow',{kind:'groups',catalogId:catalogId,type:request.type,direction:'prev',anchorSequence:request.groupsBefore,limit:50},function(e,p){if(e){finish(e);return;}
       if(!p.items.length&&p.done){groupAfter=request.groupsBefore-1;read('getGroups',{type:request.type,catalogId:catalogId,afterSequence:groupAfter,limit:50},function(bad,page){if(bad){finish(bad);return;}page.previousDone=true;rows(page,false);});return;}
       groupAfter=p.items.length?p.items[0].firstSequence-1:-1;rows({items:p.items,afterSequence:p.items.length?p.items[p.items.length-1].firstSequence:request.groupsBefore,done:false,previousDone:p.done},false);});return;}
      read('getGroups',{ type: request.type, catalogId: catalogId, afterSequence: groupAfter, limit: 50 },function (e,g) {
        if (e) { finish(e); return; }
        rows(g,false);
      });
    }
    function rows(g,retried) {
      if(!group){finish(null,{rows:[],groups:g.items,group:null,groupId:null,after:-1,nextAfter:-1,done:true,previousDone:true,groupsPreviousDone:groupAfter===-1,scanned:0,groupAfter:groupAfter,nextGroupAfter:g.afterSequence,groupsDone:g.done,selectedMatch:selected,catalogId:catalogId});return;}
      var query={ type: request.type, catalogId: catalogId, groupId: request.search&&request.searchAll?null:group.id, search: request.search || '',afterSequence:after,limit:request.search?50:100,scanLimit:1000};
      if(request.backward){query.kind='entries';query.direction='prev';query.anchorSequence=request.before;query.globalSearch=!!(request.search&&request.searchAll);}
      function complete(p){finish(null,{ rows: p.items, groups: g.items, group: group, groupId: group && group.id,
          after: after, nextAfter: p.afterSequence, done: p.done, provisional: !!p.provisional, scanned: p.scanned,previousDone:p.previousDone===undefined?after===-1:p.previousDone,previousAnchor:p.previousAnchor,
          groupAfter: groupAfter, nextGroupAfter: g.afterSequence, groupsDone: g.done,groupsPreviousDone:g.previousDone===undefined?groupAfter===-1:g.previousDone,
          selectedMatch: selected, catalogId: p.catalogId });}
      if(query.search){
        var matches=[],scanned=0,anchor=request.backward?request.before:after,back=!!request.backward,forcedPrevious=false;
        function searchWindow(){
          var options={type:query.type,catalogId:catalogId,groupId:query.groupId,search:query.search,
            limit:matches.length<query.limit?query.limit-matches.length:1,scanLimit:query.scanLimit};
          if(back){options.kind='entries';options.direction='prev';options.anchorSequence=anchor;options.globalSearch=query.globalSearch;}
          else options.afterSequence=anchor;
          read(back?'readWindow':'query',options,function(e,p){
            if(e){finish(e);return;}
            if(!p||p.catalogId!==catalogId){finish({code:'REPO_STALE_PAGE'});return;}
            if(p.viewOrdered){after=p.viewStart;complete(p);return;}
            scanned+=p.scanned;
            if(matches.length===query.limit&&p.items.length){deliver(false);return;}
            matches=back?p.items.concat(matches):matches.concat(p.items);
            if(p.done){deliver(true);return;}
            var next=back?p.nextAnchor:p.afterSequence;
            if(typeof next!=='number'||(back?next>=anchor:next<=anchor)){finish({code:'REPO_STALE_PAGE'});return;}
            anchor=next;
            setTimeout(searchWindow,0);
          });
        }
        function deliver(exhausted){
          var first=matches.length?matches[0].sequence:null,last=matches.length?matches[matches.length-1].sequence:null;
          if(!matches.length&&exhausted&&back){back=false;forcedPrevious=true;after=request.before-1;anchor=after;setTimeout(searchWindow,0);return;}
          if(!matches.length&&exhausted&&!back&&after!==-1&&request.reconcile&&!retried){after=-1;rows(g,true);return;}
          if(back){after=first===null?request.before-1:first-1;complete({items:matches,catalogId:catalogId,scanned:scanned,
            afterSequence:last===null?after:last,done:false,previousDone:exhausted,previousAnchor:first===null?request.before:first});}
          else complete({items:matches,catalogId:catalogId,scanned:scanned,afterSequence:last===null?anchor:last,done:exhausted,previousDone:forcedPrevious||after===-1});
        }
        searchWindow();return;
      }
      read(request.backward?'readWindow':'query',query,function (e,p) {
        if (e) { finish(e); return; }
        if(request.backward&&!p.items.length&&p.done){after=request.before-1;read('query',{type:request.type,catalogId:catalogId,groupId:query.groupId,search:query.search,afterSequence:after,limit:query.limit,scanLimit:1000},function(bad,page){if(bad){finish(bad);return;}page.previousDone=true;complete(page);});return;}
        if(p.viewOrdered)after=p.viewStart;
        else if(request.backward){p.previousDone=p.done;p.previousAnchor=p.nextAnchor;p.afterSequence=p.items.length?p.items[p.items.length-1].sequence:p.scanned?p.nextAnchor:request.before-1;p.done=false;after=p.items.length?p.items[0].sequence-1:p.afterSequence;}
        if (!p.items.length && p.done && after !== -1 && request.reconcile && !retried) { after = -1; rows(g,true); return; }
        complete(p);
      });
    }
    try { resolve(); } catch (ignore) { finish({ code: 'REPO_PREPARE_FAILED' }); }
  }
  return { load: load };
}));

try { if (typeof window !== "undefined" && window.StreamXBoot) window.StreamXBoot.leave("catalog-browser"); } catch (streamxTraceIgnored) {}
