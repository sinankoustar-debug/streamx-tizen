'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var lab = require('./model');

['production', 'compact', 'hybrid'].forEach(function (kind) {
  test(kind + ': equivalent rows, searches and hierarchy', function () {
    var rows = lab.fixture(1003), model = lab.create(kind), result;
    model.stage('a');
    model.append('a', rows.slice(0, 501));
    model.append('a', rows.slice(501));
    model.seal('a', rows.length);
    model.publish('a', 'source-a');
    result = model.read(model.startup().id);
    assert.deepEqual(result, rows);
    ['group', 'search', 'series'].forEach(function (query, i) {
      var value = ['Group 0', 'title 12', 'Show 2'][i];
      assert.deepEqual(lab.query(result, query, value), lab.query(rows, query, value));
    });
    assert.ok(model.size('a').total > model.size('a').indexKeys);
  });
  test(kind + ': interruption, quota, publication and recovery preserve old pair', function () {
    var model = lab.create(kind), old = lab.fixture(15), next = lab.fixture(15, 100);
    model.stage('old'); model.append('old', old); model.seal('old', old.length);
    model.publish('old', 'source-old');
    model.stage('interrupted'); model.append('interrupted', next.slice(0, 5));
    model = lab.create(kind, model.state);
    assert.deepEqual(model.startup(), { id: 'old', source: 'source-old' });
    assert.throws(function () { model.publish('interrupted', 'source-new'); }, /unsealed/);
    model.cleanup('interrupted');
    model.stage('quota', 1);
    assert.throws(function () { model.append('quota', next); }, /quota/);
    assert.deepEqual(model.read(model.startup().id), old);
    model.cleanup('quota');
    model.stage('new'); model.append('new', next); model.seal('new', next.length);
    assert.throws(function () { model.publish('new', 'source-new', true); }, /aborted/);
    assert.deepEqual(model.startup(), { id: 'old', source: 'source-old' });
    model.publish('new', 'source-new');
    model = lab.create(kind, model.state);
    assert.deepEqual(model.startup(), { id: 'new', source: 'source-new' });
    assert.deepEqual(model.read('old'), old);
    model.publish('old', 'source-old');
    assert.deepEqual(model.read(model.startup().id), old);
    assert.throws(function () { model.cleanup('old'); }, /active/);
    model.cleanup('new');
  });
  test(kind + ': reject incomplete, duplicate and corrupt records', function () {
    var model = lab.create(kind), rows = lab.fixture(4).map(function (row) { return Object.assign({}, row); });
    model.stage('incomplete'); model.append('incomplete', rows.slice(0, 3));
    assert.throws(function () { model.seal('incomplete', 4); }, /count/);
    model.stage('duplicate');
    rows[1].stableId = rows[0].stableId;
    model.append('duplicate', rows);
    assert.throws(function () { model.seal('duplicate', 4); }, /corrupt/);
    model.stage('bad'); rows = lab.fixture(4).map(function (row) { return Object.assign({}, row); }); rows[2].name = null;
    model.append('bad', rows);
    assert.throws(function () { model.seal('bad', 4); }, /corrupt|CATALOG_FIELDS_INVALID/);
  });
  test(kind + ': dictionary references distinguish adversarial identities', function () {
    var rows = lab.fixture(4).map(function (row) { return Object.assign({}, row); }), model = lab.create(kind);
    rows[0].stableId = '__proto__'; rows[1].stableId = 'constructor';
    rows[2].stableId = 'toString'; rows[3].stableId = '__proto__:0';
    model.stage('a'); model.append('a', rows); model.seal('a', rows.length);
    assert.deepEqual(model.read('a'), rows);
  });
});
