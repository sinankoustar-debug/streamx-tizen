'use strict';

const sizes = [2000, 10000, 50000, 76080];
const actions = [
  'get_live_categories', 'get_live_streams',
  'get_vod_categories', 'get_vod_streams',
  'get_series_categories', 'get_series'
];
const categoriesPerType = 50;
const responseBudgetCodeUnits = 2097152;

function titleCount(total, typeIndex) {
  return Math.floor(total / 3) + (typeIndex < total % 3 ? 1 : 0);
}

function categoryRecords(type, profile) {
  return Array.from({ length: categoriesPerType }, (_, index) => {
    const category = {
      category_id: String(index),
      category_name: type + ' – Gruppe ' + index + ' / Acción'
    };
    if (profile !== 'minimum') category.parent_id = 0;
    return category;
  });
}

function titleRecords(type, count, generation, profile) {
  return Array.from({ length: count }, (_, index) => {
    const shared = {
      name: generation + ' ' + type + ' Titel ' + index + ' – Acción / 日本語',
      category_id: String(index % categoriesPerType)
    };
    if (profile === 'minimum') {
      shared[type === 'series' ? 'series_id' : 'stream_id'] = String(index);
      return shared;
    }
    if (type === 'live') return Object.assign(shared, {
      stream_id: String(index),
      stream_type: 'live',
      added: '1700000000',
      is_adult: '0',
      epg_channel_id: 'synthetic.' + index + '.invalid',
      tv_archive: 0,
      tv_archive_duration: 0,
      custom_sid: '',
      direct_source: ''
    });
    if (type === 'movies') return Object.assign(shared, {
      stream_id: String(index),
      container_extension: 'mkv',
      stream_type: 'movie',
      added: '1700000000',
      is_adult: '0',
      rating: '7.4',
      rating_5based: '3.7',
      year: '2024',
      genre: 'Acción, Drama',
      plot: 'A synthetic representative plot with multilingual text for response-size analysis.',
      director: 'Synthetic Director',
      cast: 'Synthetic Cast A, Synthetic Cast B',
      custom_sid: '',
      direct_source: ''
    });
    return Object.assign(shared, {
      series_id: String(index),
      last_modified: '1700000000',
      rating: '7.2',
      year: '2023',
      genre: 'Drama, Acción',
      plot: 'A synthetic representative series description with stable metadata length.',
      cast: 'Synthetic Cast A, Synthetic Cast B',
      director: 'Synthetic Director'
    });
  });
}

function payloadFor(action, total, generation, profile) {
  if (action === 'auth') return { user_info: { auth: 1, status: 'Active' } };
  if (action === 'get_series_info') {
    return { episodes: { '1': Array.from({ length: 51 }, (_, index) => ({
      id: String(index),
      title: 'Synthetic Episode ' + index + ' – Acción',
      container_extension: 'mkv',
      info: { movie_image: '', plot: 'Synthetic episode description.', rating: '7.0' },
      season: 1
    })) } };
  }
  const type = action.indexOf('get_live_') === 0 ? 'live' :
    (action.indexOf('get_vod_') === 0 ? 'movies' : 'series');
  if (action.indexOf('_categories') >= 0) return categoryRecords(type, profile);
  const typeIndex = type === 'live' ? 0 : (type === 'movies' ? 1 : 2);
  return titleRecords(type, titleCount(total, typeIndex), generation, profile);
}

function normalizedGeneration(total, generation) {
  const result = { categories: [], titles: [] };
  ['live', 'movies', 'series'].forEach((type, typeIndex) => {
    const groups = categoryRecords(type);
    const groupNames = Object.create(null);
    groups.forEach(item => {
      groupNames['$' + item.category_id] = item.category_name;
      result.categories.push({
        id: 'synthetic:' + type + ':category:' + item.category_id,
        type,
        name: item.category_name,
        providerId: item.category_id
      });
    });
    titleRecords(type, titleCount(total, typeIndex), generation).forEach(item => {
      const providerId = String(type === 'series' ? item.series_id : item.stream_id);
      result.titles.push({
        id: 'synthetic:' + type + ':' + providerId,
        sourceId: 'synthetic',
        type,
        name: item.name,
        group: groupNames['$' + item.category_id],
        groupId: 'synthetic:' + type + ':category:' + item.category_id,
        providerId,
        format: type === 'movies' ? item.container_extension : undefined
      });
    });
  });
  return result;
}

function heapSample(label) {
  if (global.gc) global.gc();
  return { label, heapUsedBytes: process.memoryUsage().heapUsed };
}

function heapUsedBytes() {
  if (global.gc) global.gc();
  return process.memoryUsage().heapUsed;
}

function retainedProjection(action, payload) {
  if (action === 'auth') return null;
  if (action === 'get_series_info') {
    const episodes = payload.episodes['1'];
    const seriesId = 'synthetic:series:0';
    const seasonId = 'synthetic:season:0:1';
    return {
      seasons: [{ id: seasonId, seriesId, name: 'Staffel 1' }],
      items: episodes.map(item => ({
        id: 'synthetic:episode:0:1:' + item.id,
        sourceId: 'synthetic',
        type: 'episode',
        seriesId,
        seasonId,
        name: item.title,
        group: 'Staffel 1'
      }))
    };
  }
  const type = action.indexOf('get_live_') === 0 ? 'live' :
    (action.indexOf('get_vod_') === 0 ? 'movies' : 'series');
  if (action.indexOf('_categories') >= 0) {
    return payload.map(item => ({
      id: 'synthetic:' + type + ':category:' + item.category_id,
      type,
      name: item.category_name,
      providerId: item.category_id
    }));
  }
  const groups = categoryRecords(type);
  const names = Object.create(null);
  groups.forEach(item => { names['$' + item.category_id] = item.category_name; });
  return payload.map(item => {
    const providerId = String(type === 'series' ? item.series_id : item.stream_id);
    return {
      id: 'synthetic:' + type + ':' + providerId,
      sourceId: 'synthetic',
      type,
      name: item.name,
      group: names['$' + item.category_id],
      groupId: 'synthetic:' + type + ':category:' + item.category_id,
      providerId,
      format: type === 'movies' ? item.container_extension : undefined
    };
  });
}

function endpointMeasurement(action, total, profile = 'representative') {
  const baselineHeapUsedBytes = heapUsedBytes();
  let payload = payloadFor(action, total, 'Current', profile);
  const text = JSON.stringify(payload);
  const recordCount = Array.isArray(payload) ? payload.length :
    (payload && payload.episodes ? payload.episodes['1'].length : 0);
  payload = null;
  const afterBodyTextHeapUsedBytes = heapUsedBytes();
  const parsed = JSON.parse(text);
  const afterParseHeapUsedBytes = heapUsedBytes();
  const retained = retainedProjection(action, parsed);
  const retainedText = retained === null ? null : JSON.stringify(retained);
  const afterRetainedHeapUsedBytes = heapUsedBytes();
  const utf8Bytes = Buffer.byteLength(text, 'utf8');
  return {
    action,
    profile,
    records: recordCount,
    jsonCodeUnits: text.length,
    utf8Bytes,
    utf16CodeUnits: text.length,
    utf16Bytes: text.length * 2,
    wouldExceedCodeUnitBudget: text.length > responseBudgetCodeUnits,
    utf8BytesWouldExceedSameNumericBudget: utf8Bytes > responseBudgetCodeUnits,
    retainedRecords: retained === null ? 0 :
      (Array.isArray(retained) ? retained.length : retained.items.length + retained.seasons.length),
    retainedJsonCodeUnits: retainedText === null ? 0 : retainedText.length,
    retainedUtf8Bytes: retainedText === null ? 0 : Buffer.byteLength(retainedText, 'utf8'),
    retainedUtf16Bytes: retainedText === null ? 0 : retainedText.length * 2,
    utf8ToUtf16Ratio: +(utf8Bytes / (text.length * 2)).toFixed(4),
    sampledNodeHeapUsedBytes: {
      beforeEndpoint: baselineHeapUsedBytes,
      withResponseText: afterBodyTextHeapUsedBytes,
      withParsedPayload: afterParseHeapUsedBytes,
      withNormalizedProjection: afterRetainedHeapUsedBytes
    }
  };
}

function responseText(action, total, profile = 'representative') {
  const payload = payloadFor(action, total, 'Current', profile);
  const text = JSON.stringify(payload);
  return {
    action,
    text,
    jsonCodeUnits: text.length,
    utf8Bytes: Buffer.byteLength(text, 'utf8'),
    utf16Bytes: text.length * 2
  };
}

function runSize(total) {
  const heap = [heapSample('baseline')];
  const minimumRows = actions.map(action => endpointMeasurement(action, total, 'minimum'));
  const rows = actions.map(action => endpointMeasurement(action, total, 'representative'));
  const refreshRows = ['get_live_categories', 'get_live_streams']
    .map(action => endpointMeasurement(action, total, 'representative'));
  const auth = endpointMeasurement('auth', total);
  const seriesInfo = endpointMeasurement('get_series_info', total, 'representative');
  const oldGeneration = normalizedGeneration(total, 'Previous');
  heap.push(heapSample('old normalized catalog retained'));

  const refreshActions = ['get_live_categories', 'get_live_streams'];
  const refreshBodies = refreshActions.map(action => responseText(action, total));
  const heldRefreshBodies = refreshBodies.map(item => item.text);
  const refreshBodyBytes = refreshBodies.reduce((sum, item) => sum + item.utf8Bytes, 0);
  const refreshBodyUtf16Bytes = refreshBodies.reduce((sum, item) => sum + item.utf16Bytes, 0);
  heap.push(heapSample('old catalog plus two new Live response text bodies'));

  const parsedRefresh = heldRefreshBodies.map(text => JSON.parse(text));
  heap.push(heapSample('old catalog plus response text and parsed Live payloads'));
  const newLive = {
    categories: categoryRecords('live').map(item => ({
      id: 'synthetic:live:category:' + item.category_id,
      type: 'live',
      name: item.category_name,
      providerId: item.category_id
    })),
    titles: titleRecords('live', titleCount(total, 0), 'Updated').map(item => ({
      id: 'synthetic:live:' + item.stream_id,
      sourceId: 'synthetic',
      type: 'live',
      name: item.name,
      group: 'live – Gruppe ' + item.category_id + ' / Acción',
      groupId: 'synthetic:live:category:' + item.category_id,
      providerId: item.stream_id
    }))
  };
  heap.push(heapSample('old catalog plus parsed refresh and new normalized Live scope'));

  const loginBodies = actions.map(action => responseText(action, total));
  const loginTexts = loginBodies.map(item => item.text);
  const loginBodyBytes = loginBodies.reduce((sum, item) => sum + item.utf8Bytes, 0);
  const loginBodyUtf16Bytes = loginBodies.reduce((sum, item) => sum + item.utf16Bytes, 0);
  heap.push(heapSample('old catalog plus six new login response text bodies'));
  const parsedLogin = loginTexts.map(text => JSON.parse(text));
  heap.push(heapSample('old catalog plus response text and six parsed login payloads'));

  const oldRetainedText = JSON.stringify(oldGeneration);
  const newRefreshRetainedText = JSON.stringify(newLive);
  const newLoginRetained = normalizedGeneration(total, 'Updated');
  const newLoginRetainedText = JSON.stringify(newLoginRetained);
  heap.push(heapSample('old catalog plus parsed login responses and new normalized catalog'));

  const result = {
    totalTitles: total,
    titlesByType: {
      live: titleCount(total, 0),
      movies: titleCount(total, 1),
      series: titleCount(total, 2)
    },
    categoriesPerType: categoriesPerType,
    perEndpoint: {
      auth: auth,
      minimumNormalizedFields: minimumRows,
      representativeMetadata: rows,
      onDemandSeriesInfo: seriesInfo
    },
    refreshLiveOnly: {
      endpoints: refreshRows,
      responseTextCopies: refreshRows.length,
      responseUtf8Bytes: refreshBodyBytes,
      responseUtf16Bytes: refreshBodyUtf16Bytes,
      oldNormalizedCatalogUtf8Bytes: Buffer.byteLength(oldRetainedText, 'utf8'),
      oldNormalizedCatalogUtf16Bytes: oldRetainedText.length * 2,
      newNormalizedLiveScopeUtf8Bytes: Buffer.byteLength(newRefreshRetainedText, 'utf8'),
      newNormalizedLiveScopeUtf16Bytes: newRefreshRetainedText.length * 2,
      textBodiesAndOldPlusNewNormalizedUtf8Bytes: refreshBodyBytes +
        Buffer.byteLength(oldRetainedText, 'utf8') + Buffer.byteLength(newRefreshRetainedText, 'utf8')
    },
    initialSixEndpointBatch: {
      responseTextCopies: loginBodies.length,
      responseUtf8Bytes: loginBodyBytes,
      responseUtf16Bytes: loginBodyUtf16Bytes,
      parsedPayloadObjects: loginBodies.length,
      oldNormalizedCatalogUtf8Bytes: Buffer.byteLength(oldRetainedText, 'utf8'),
      newNormalizedCatalogUtf8Bytes: Buffer.byteLength(newLoginRetainedText, 'utf8'),
      textBodiesAndOldPlusNewNormalizedUtf8Bytes: loginBodyBytes +
        Buffer.byteLength(oldRetainedText, 'utf8') + Buffer.byteLength(newLoginRetainedText, 'utf8')
    },
    sampledNodeHeapUsedBytes: heap
  };

  oldGeneration.titles.length = 0;
  oldGeneration.categories.length = 0;
  parsedRefresh.length = 0;
  parsedLogin.length = 0;
  heldRefreshBodies.length = 0;
  loginTexts.length = 0;
  return result;
}

if (require.main === module) {
const report = {
  kind: 'streamx-synthetic-xtream-fetch-budget-analysis',
  evidence: 'Host Node only; synthetic data; sampled heap is not peak memory or Tizen/TV evidence.',
  date: new Date().toISOString(),
  lifecycle: {
    configuredMaxResponseChars: responseBudgetCodeUnits,
    comparisonUnit: 'JavaScript string length (UTF-16 code units)',
    checkTime: 'after response.text() resolves, before JSON.parse()',
    contentLengthCaveat: 'Numeric Content-Length bytes are compared to the same character limit.',
    bodyStreaming: 'Not used by current lifecycle; response.text() resolves the complete body.'
  },
  metadataProfiles: {
    minimum: 'Only IDs, names, category IDs, and category names needed for normalization; movie extension and optional metadata omitted.',
    representative: 'Synthetic live/VOD/series fields commonly present in Xtream-shaped responses; descriptive text and Unicode included; no URLs or credentials.',
    representativeFields: {
      live: ['stream_type', 'added', 'is_adult', 'epg_channel_id', 'tv_archive', 'tv_archive_duration', 'custom_sid', 'direct_source'],
      movies: ['container_extension', 'stream_type', 'added', 'is_adult', 'rating', 'rating_5based', 'year', 'genre', 'plot', 'director', 'cast', 'custom_sid', 'direct_source'],
      series: ['last_modified', 'rating', 'year', 'genre', 'plot', 'cast', 'director']
    },
    omissions: 'No playback URLs, host URLs, credentials, logos or EPG payloads.'
  },
  results: sizes.map(runSize)
};

process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

module.exports = { payloadFor, normalizedGeneration };
