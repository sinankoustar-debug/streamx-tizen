'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../scripts/benchmark-xtream-cache.js');

test('fixture is deterministic, separates titles and episodes, and contains no URLs or credentials', () => {
 const first = model.fixture(2000, 0), second = model.fixture(2000, 0);
 assert.deepEqual(first, second);
 assert.deepEqual(first.titles.map(items => items.length), [667, 667, 666]);
 const serialized = JSON.stringify(first);
 assert.doesNotMatch(serialized, /https?:|password|username|credential/i);
 assert.equal(serialized.includes('episodes'), false);
});

test('three models agree on complete search and bounded pages; hybrid cache remains partial', () => {
 const results = [];
 for (const variant of ['objects', 'compact', 'hybrid']) {
  const instance = model.makeModel(variant, 2000, () => {});
  const initial = instance.refresh(0), first = instance.firstPage(), cached = instance.cachedSearch();
  assert.equal(first.length, model.PAGE_LIMIT);
  assert.equal(initial.count, variant === 'hybrid' ? model.CACHE_LIMIT : 2000);
  assert.equal(cached.complete, variant !== 'hybrid');
  const result = instance.search();
  assert.equal(result.complete, true);
  assert.equal(result.matches, 3);
  assert.deepEqual(result.first.map(item => item.id), ['live:1', 'movies:998', 'series:1995']);
  assert.equal(instance.episodes(), 12);
  assert.equal(instance.stats().requests, variant === 'hybrid' ? 13 : 7);
  assert.equal(instance.stats().maxInflight, 6);
  results.push(result.first);
 }
 assert.deepEqual(results[0], results[1]);
 assert.deepEqual(results[0], results[2]);
});

test('refresh replaces retained cache with the new revision without exceeding limits', () => {
 for (const variant of ['objects', 'compact', 'hybrid']) {
  const instance = model.makeModel(variant, 2000, () => {});
  instance.refresh(0);
  assert.match(instance.firstPage()[0].description, /metadata 0/);
  instance.refresh(1);
  assert.match(instance.firstPage()[0].description, /metadata 1/);
  assert.equal(instance.stats().requests, 12);
  assert.equal(instance.stats().retainedRecords, variant === 'hybrid' ? model.CACHE_LIMIT : 2000);
  assert.match(instance.search().first[0].description, /metadata 1/);
 }
});

test('missing provider scope never turns a partial cache or search into complete', () => {
 for (const variant of ['objects', 'compact', 'hybrid']) {
  const instance = model.makeModel(variant, 2000, () => {}, {incomplete:true});
  assert.equal(instance.refresh(0).complete, false);
  assert.equal(instance.cachedSearch().complete, false);
  const result = instance.search();
  assert.equal(result.complete, false);
  assert.equal(result.matches, 2);
 }
});
