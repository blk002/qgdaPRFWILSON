import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectNormalizedTables,
  getNormalizedSyncStatus,
  resetNormalizedTablesDetectionCache,
  syncChangedNormalizedCollections,
} from '../normalizedCloudSync.js';
import {
  CAVEIRA_LS_KEY,
  writeSlimCaveiraMirrorToLocalStorage,
} from '../localWebDb.js';
import { MAX_CLOUD_DATA_URI_CHARS } from '../cloudPayloadSlimmer.js';

function makeMockSupabase({ missingTables = new Set() } = {}) {
  const upserts = [];
  return {
    upserts,
    from(table) {
      return {
        select() {
          return {
            limit() {
              if (missingTables.has(table)) {
                return Promise.resolve({
                  data: null,
                  error: { code: 'PGRST205', message: `Could not find the table public.${table}` },
                });
              }
              return Promise.resolve({ data: [], error: null });
            },
          };
        },
        upsert(rows, opts) {
          upserts.push({ table, rows, opts });
          return Promise.resolve({ error: null });
        },
      };
    },
  };
}

test('detectNormalizedTables falls back gracefully on PGRST205 missing tables', async () => {
  resetNormalizedTablesDetectionCache();
  const sbMissing = makeMockSupabase({
    missingTables: new Set(['fsrs_review_records', 'simulado_records', 'study_activity_days']),
  });
  const statusMissing = await detectNormalizedTables(sbMissing, { force: true });
  assert.equal(statusMissing.mode, 'json-fallback');
  assert.equal(statusMissing.reviewsTable, false);

  const sbReady = makeMockSupabase();
  const statusReady = await detectNormalizedTables(sbReady, { force: true });
  assert.equal(statusReady.mode, 'normalized');
  assert.equal(getNormalizedSyncStatus().studyDaysTable, true);
});

test('syncChangedNormalizedCollections only upserts changed rows across reviews, simulados, and studyDays', async () => {
  resetNormalizedTablesDetectionCache();
  const sb = makeMockSupabase();

  const prev = {
    reviews: [
      { id: 'rev_1', interval: 1, nextDateStr: '2026-12-05' },
      { id: 'rev_2', interval: 3, nextDateStr: '2026-12-07' },
    ],
    simulados: [{ id: 'sim_1', score: 80 }],
    studyHistory: { '2026-12-04': 40 },
    dailyReviewStats: { '2026-12-04': { total: 5, correct: 4 } },
  };

  const next = {
    reviews: [
      { id: 'rev_1', interval: 1, nextDateStr: '2026-12-05' }, // unchanged
      { id: 'rev_2', interval: 6, nextDateStr: '2026-12-11' }, // changed
    ],
    simulados: [{ id: 'sim_1', score: 80 }], // unchanged
    studyHistory: { '2026-12-04': 40, '2026-12-05': 25 }, // 12-05 added
    dailyReviewStats: { '2026-12-04': { total: 5, correct: 4 }, '2026-12-05': { total: 2, correct: 2 } },
  };

  const res = await syncChangedNormalizedCollections(sb, 'user-1', prev, next);
  assert.equal(res.synced, 2);
  assert.equal(sb.upserts.length, 2);
  assert.equal(sb.upserts[0].table, 'fsrs_review_records');
  assert.equal(sb.upserts[0].rows.length, 1);
  assert.equal(sb.upserts[0].rows[0].review_id, 'rev_2');
  assert.equal(sb.upserts[1].table, 'study_activity_days');
  assert.equal(sb.upserts[1].rows[0].study_date, '2026-12-05');
});

test('writeSlimCaveiraMirrorToLocalStorage strips heavy base64 and limits items', () => {
  const storageMap = new Map();
  globalThis.localStorage = {
    setItem: (k, v) => storageMap.set(k, v),
    getItem: (k) => storageMap.get(k) ?? null,
    removeItem: (k) => storageMap.delete(k),
  };

  try {
    const heavyImg = `data:image/png;base64,${'X'.repeat(MAX_CLOUD_DATA_URI_CHARS + 100)}`;
    const questions = [
      { id: 'Q1', timestamp: '2026-12-01T10:00:00Z', supportingImages: [heavyImg, 'https://cdn.test/a.png'] },
      { id: 'Q2', timestamp: '2026-12-02T10:00:00Z', supportingImages: [] },
      { id: 'Q3', timestamp: '2026-12-03T10:00:00Z', supportingImages: [] },
    ];

    const ok = writeSlimCaveiraMirrorToLocalStorage(questions, 2);
    assert.equal(ok, true);
    const saved = JSON.parse(storageMap.get(CAVEIRA_LS_KEY));
    assert.equal(saved.length, 2);
    assert.deepEqual(saved.map((q) => q.id), ['Q3', 'Q2']);

    // Check base64 stripping when within maxItems
    writeSlimCaveiraMirrorToLocalStorage(questions, 5);
    const savedAll = JSON.parse(storageMap.get(CAVEIRA_LS_KEY));
    const q1 = savedAll.find((q) => q.id === 'Q1');
    assert.deepEqual(q1.supportingImages, ['https://cdn.test/a.png']);
  } finally {
    delete globalThis.localStorage;
  }
});
