(function () {
  'use strict';
  var output = document.getElementById('result');
  var api = window.Phase6C2FencedIDB;
  var checks = 0;

  function assert(value, message) {
    checks += 1;
    if (!value) throw new Error(message);
  }
  function call(owner, method, args) {
    return new Promise(function (resolve, reject) {
      owner[method].apply(owner, (args || []).concat(function (error, value) {
        if (error) reject(error); else resolve(value);
      }));
    });
  }
  function cancel(owner) {
    return new Promise(function (resolve, reject) {
      owner.cancel(function (error, summary) {
        if (error) reject(error); else resolve(summary);
      });
    });
  }

  var pendingOpen = new api.Owner();
  var openCallback = false;
  pendingOpen.open(function () { openCallback = true; });
  var openCancellation = cancel(pendingOpen);
  openCancellation.then(function (summary) {
    assert(summary.settled, 'open request must settle before cancellation returns');
    assert(!openCallback, 'late open callback is invalidated');
    pendingOpen.close();

    var first = new api.Owner();
    return call(first, 'create').then(function () {
      var second = new api.Owner();
      return call(second, 'open').then(function () {
        var firstCallback = false;
        first.snapshot(function () { firstCallback = true; });
        var secondRead = call(second, 'snapshot');
        return cancel(first).then(function (firstSummary) {
          return secondRead.then(function (secondToken) {
            assert(firstSummary.settled && firstSummary.aborted,
              'owner cancellation waits for its own native readonly transaction abort');
            assert(!firstCallback, 'aborted owner callback is invalidated');
            assert(secondToken.active === 'A', 'another owner transaction remains usable');
            first.close();
            second.close();
          });
        });
      });
    });
  }).then(function () {
    var writer = new api.Owner();
    return call(writer, 'open').then(function () {
      return call(writer, 'snapshot').then(function (snapshot) {
        return call(writer, 'reserveWrite',
          [snapshot, 'cancel-boundary', snapshot.active === 'A' ? 'B' : 'A']);
      }).then(function (reservation) {
        return call(writer, 'writeBatch', [reservation, [
          api.fixtureRecord(1), api.fixtureRecord(2)
        ]]);
      }).then(function (written) {
        return call(writer, 'verifyCandidate', [written]);
      }).then(function (verified) {
        var publicationCallback = false;
        writer.switchPointer(verified, function () { publicationCallback = true; });
        return cancel(writer).then(function (summary) {
          assert(summary.settled && summary.aborted && !summary.publicationCommitted,
            'cancel at publication boundary confirms atomic abort, not commit');
          assert(!publicationCallback, 'publication callback does not arrive after cancellation');
          writer.close();
          var probe = new api.Owner();
          return call(probe, 'open').then(function () {
            return call(probe, 'snapshot').then(function (state) {
              assert(state.active === verified.active && state.phase === 'verified',
                'aborted publication leaves previous active pointer intact');
              probe.close();
            });
          });
        });
      });
    });
  }).then(function () {
    var publisher = new api.Owner();
    return call(publisher, 'open').then(function () {
      return call(publisher, 'snapshot').then(function (snapshot) {
        return call(publisher, 'switchPointer', [snapshot]);
      });
    }).then(function (published) {
      assert(published.active === 'B', 'publication returns a committed token');
      return call(publisher, 'snapshot').then(function (current) {
        assert(current.active === published.active && current.phase === 'idle',
          'commit is visible to a fresh transaction after publication callback');
        publisher.close();
      });
    });
  }).then(function () {
    output.textContent = 'PASS ' + checks +
      ' native IDB settlement checks: pending open, own-only abort, concurrent owner, pre-commit publication abort, committed publication visibility.';
  }).catch(function (error) {
    output.textContent = 'FAIL ' + (error && (error.code || error.message) || 'UNKNOWN');
  });
}());
