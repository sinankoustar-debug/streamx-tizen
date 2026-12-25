(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.enter('xtream-source-controller'); } catch (streamxTraceIgnored) {} }());
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StreamXXtreamSourceController = factory();
}(this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    var Adapter = options.Adapter, Bridge = options.Bridge, Resolver = options.Resolver;
    var Lifecycle = options.TransportLifecycle, credentials = options.credentials;
    var injectedTransport = options.transport || null, playbackDisabled = options.disablePlayback === true;
    if (!Adapter || typeof Adapter.create !== 'function' ||
        !Bridge || typeof Bridge.create !== 'function' ||
        !Resolver || typeof Resolver.create !== 'function' ||
        !Lifecycle || typeof Lifecycle.create !== 'function' || !credentials) return null;
    var transport = injectedTransport || Lifecycle.create({
      createRequest: options.createRequest,
      setTimeout: options.setTimeout,
      clearTimeout: options.clearTimeout,
      timeoutMs: options.timeoutMs,
      maxRequests: options.maxRequests
    });
    if (!transport || typeof transport.request !== 'function') return null;
    var source = Adapter.create({
      credentials: credentials,
      transport: transport,
      sourceId: options.sourceId,
      pageSize: options.pageSize,
      maxRecords: options.maxRecords,
      maxLogicalBytes: options.maxLogicalBytes
    });
    var bridge = Bridge.create(source, options.bridgeOptions);
    var resolver = Resolver.create({
      source: source,
      credentials: credentials,
      lookup: { get: function (ref, callback) { source.lookupPlay(ref, callback); } }
    });

    function connect(callback) {
      resolver.cancel();
      bridge.clear();
      source.connect(callback);
    }
    function load(request, callback) { bridge.load(request, callback); }
    function listEpisodes(seriesId, callback) { source.listEpisodes(seriesId, callback); }
    function refresh(type, callback) {
      resolver.cancel();
      bridge.refresh(type, callback);
    }
    function setSource(sourceId) {
      var changed = source.setSource(sourceId);
      if (changed) {
        resolver.cancel();
        bridge.clear();
      }
      return changed;
    }
    function cancel() {
      resolver.cancel();
      bridge.clear();
      source.cancel();
    }
    function logout(callback) {
      resolver.cancel();
      bridge.clear();
      source.logout(callback);
    }
    function resolvePlay(ref, callback) {
      if (playbackDisabled) {
        try { callback({ code: 'XTREAM_PLAYBACK_DISABLED' }); } catch (ignore) {}
        return;
      }
      resolver.resolvePlay(ref, callback);
    }
    return {
      connect: connect,
      load: load,
      listEpisodes: listEpisodes,
      refresh: refresh,
      setSource: setSource,
      cancel: cancel,
      logout: logout,
      resolvePlay: resolvePlay,
      snapshot: source.snapshot,
      activeTransportRequests: function () {
        try { return typeof transport.activeCount === 'function' ? transport.activeCount() : 0; }
        catch (ignore) { return 0; }
      }
    };
  }
  return { create: create };
}));
(function () { try { if (typeof window !== 'undefined' && window.StreamXBoot) window.StreamXBoot.leave('xtream-source-controller'); } catch (streamxTraceIgnored) {} }());
