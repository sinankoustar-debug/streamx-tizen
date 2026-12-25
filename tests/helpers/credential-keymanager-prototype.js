'use strict';

/* Host-only KeyManager-shaped provider for injected mocks; not a platform adapter. */
function create(mock) {
  var alias = { name: 'streamx-host-experiment' };
  function fail(callback) { callback(true); }
  return {
    probe: function (callback) {
      try {
        mock.getDataAliasList();
        callback(null, 'available');
      } catch (ignore) { fail(callback); }
    },
    write: function (value, callback) {
      try {
        mock.saveData(alias.name, JSON.stringify(value), null,
          function () { callback(null); }, function () { fail(callback); });
      } catch (ignore) { fail(callback); }
    },
    read: function (callback) {
      try {
        var stored = mock.getData(alias, null);
        if (typeof stored !== 'string') { fail(callback); return; }
        callback(null, JSON.parse(stored));
      } catch (ignore) { fail(callback); }
    },
    remove: function (callback) {
      try {
        mock.removeData(alias);
        callback(null);
      } catch (error) {
        var missing = false;
        try { missing = !!error && error.name === 'NotFoundError'; } catch (ignore) {}
        if (missing) callback(null);
        else fail(callback);
      }
    }
  };
}

module.exports = { create: create };
