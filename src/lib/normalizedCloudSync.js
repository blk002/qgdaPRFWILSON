import { slimReviewForCloud } from './cloudPayloadSlimmer.js';

let detectionCache = {
  checked: false,
  reviewsTable: false,
  simuladosTable: false,
  studyDaysTable: false,
};

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

async function probeTable(supabase, tableName, selectCol) {
  try {
    const { error } = await supabase.from(tableName).select(selectCol).limit(1);
    if (!error) return true;
    if (isMissingTableError(error)) return false;
    return false;
  } catch {
    return false;
  }
}

export function resetNormalizedTablesDetectionCache() {
  detectionCache = {
    checked: false,
    reviewsTable: false,
    simuladosTable: false,
    studyDaysTable: false,
  };
}

export async function detectNormalizedTables(supabase, { force = false } = {}) {
  if (!supabase) return getNormalizedSyncStatus();
  if (detectionCache.checked && !force) return getNormalizedSyncStatus();

  const [reviewsTable, simuladosTable, studyDaysTable] = await Promise.all([
    probeTable(supabase, 'fsrs_review_records', 'review_id'),
    probeTable(supabase, 'simulado_records', 'simulado_id'),
    probeTable(supabase, 'study_activity_days', 'study_date'),
  ]);

  detectionCache = {
    checked: true,
    reviewsTable,
    simuladosTable,
    studyDaysTable,
  };

  return getNormalizedSyncStatus();
}

export function getNormalizedSyncStatus() {
  const { checked, reviewsTable, simuladosTable, studyDaysTable } = detectionCache;
  let mode = 'json-fallback';
  if (reviewsTable && simuladosTable && studyDaysTable) {
    mode = 'normalized';
  } else if (reviewsTable || simuladosTable || studyDaysTable) {
    mode = 'partial';
  }
  return {
    checked,
    reviewsTable,
    simuladosTable,
    studyDaysTable,
    mode,
  };
}

export async function upsertFsrsReviewRow(supabase, userId, review) {
  if (!supabase || !userId || !review?.id) return false;
  const status = await detectNormalizedTables(supabase);
  if (!status.reviewsTable) return false;

  try {
    const { error } = await supabase
      .from('fsrs_review_records')
      .upsert(
        {
          user_id: userId,
          review_id: String(review.id),
          payload: slimReviewForCloud(review),
          deleted: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,review_id' }
      );
    return !error;
  } catch {
    return false;
  }
}

export async function upsertSimuladoRow(supabase, userId, simulado) {
  if (!supabase || !userId || !simulado?.id) return false;
  const status = await detectNormalizedTables(supabase);
  if (!status.simuladosTable) return false;

  try {
    const { error } = await supabase
      .from('simulado_records')
      .upsert(
        {
          user_id: userId,
          simulado_id: String(simulado.id),
          payload: simulado,
          deleted: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,simulado_id' }
      );
    return !error;
  } catch {
    return false;
  }
}

export async function upsertStudyActivityDay(
  supabase,
  userId,
  dateStr,
  { minutes = 0, reviewTotal = 0, reviewCorrect = 0 } = {}
) {
  if (!supabase || !userId || !dateStr) return false;
  const status = await detectNormalizedTables(supabase);
  if (!status.studyDaysTable) return false;

  try {
    const { error } = await supabase
      .from('study_activity_days')
      .upsert(
        {
          user_id: userId,
          study_date: String(dateStr),
          minutes: Math.max(0, Math.round(Number(minutes) || 0)),
          review_total: Math.max(0, Math.round(Number(reviewTotal) || 0)),
          review_correct: Math.max(0, Math.round(Number(reviewCorrect) || 0)),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,study_date' }
      );
    return !error;
  } catch {
    return false;
  }
}

function stableSig(val) {
  try {
    return JSON.stringify(val);
  } catch {
    return '';
  }
}

export async function syncChangedNormalizedCollections(
  supabase,
  userId,
  prevSnapshot = {},
  nextPayload = {}
) {
  if (!supabase || !userId || !nextPayload) return { synced: 0 };
  const status = await detectNormalizedTables(supabase);
  if (status.mode === 'json-fallback') return { synced: 0 };

  let synced = 0;
  const nowIso = new Date().toISOString();

  if (status.reviewsTable && Array.isArray(nextPayload.reviews)) {
    const prevMap = new Map(
      (Array.isArray(prevSnapshot?.reviews) ? prevSnapshot.reviews : [])
        .filter((r) => r && r.id)
        .map((r) => [String(r.id), stableSig(slimReviewForCloud(r))])
    );
    const changedReviews = nextPayload.reviews
      .filter((r) => r && r.id)
      .map((r) => slimReviewForCloud(r))
      .filter((r) => prevMap.get(String(r.id)) !== stableSig(r));

    if (changedReviews.length > 0) {
      const rows = changedReviews.map((r) => ({
        user_id: userId,
        review_id: String(r.id),
        payload: r,
        deleted: false,
        updated_at: nowIso,
      }));
      const { error } = await supabase
        .from('fsrs_review_records')
        .upsert(rows, { onConflict: 'user_id,review_id' });
      if (!error) synced += rows.length;
    }
  }

  if (status.simuladosTable && Array.isArray(nextPayload.simulados)) {
    const prevMap = new Map(
      (Array.isArray(prevSnapshot?.simulados) ? prevSnapshot.simulados : [])
        .filter((s) => s && s.id)
        .map((s) => [String(s.id), stableSig(s)])
    );
    const changedSims = nextPayload.simulados.filter(
      (s) => s && s.id && prevMap.get(String(s.id)) !== stableSig(s)
    );

    if (changedSims.length > 0) {
      const rows = changedSims.map((s) => ({
        user_id: userId,
        simulado_id: String(s.id),
        payload: s,
        deleted: false,
        updated_at: nowIso,
      }));
      const { error } = await supabase
        .from('simulado_records')
        .upsert(rows, { onConflict: 'user_id,simulado_id' });
      if (!error) synced += rows.length;
    }
  }

  if (status.studyDaysTable) {
    const prevHistory = prevSnapshot?.studyHistory || {};
    const nextHistory = nextPayload?.studyHistory || {};
    const prevDaily = prevSnapshot?.dailyReviewStats || {};
    const nextDaily = nextPayload?.dailyReviewStats || {};
    const allDates = new Set([
      ...Object.keys(nextHistory),
      ...Object.keys(nextDaily),
    ]);
    const changedDayRows = [];
    allDates.forEach((dateStr) => {
      const mins = Math.max(0, Math.round(Number(nextHistory[dateStr]) || 0));
      const revTotal = Math.max(0, Math.round(Number(nextDaily[dateStr]?.total) || 0));
      const revCorrect = Math.max(0, Math.round(Number(nextDaily[dateStr]?.correct) || 0));
      const pMins = Math.max(0, Math.round(Number(prevHistory[dateStr]) || 0));
      const pTotal = Math.max(0, Math.round(Number(prevDaily[dateStr]?.total) || 0));
      const pCorrect = Math.max(0, Math.round(Number(prevDaily[dateStr]?.correct) || 0));
      if (mins !== pMins || revTotal !== pTotal || revCorrect !== pCorrect) {
        changedDayRows.push({
          user_id: userId,
          study_date: dateStr,
          minutes: mins,
          review_total: revTotal,
          review_correct: revCorrect,
          updated_at: nowIso,
        });
      }
    });

    if (changedDayRows.length > 0) {
      const { error } = await supabase
        .from('study_activity_days')
        .upsert(changedDayRows, { onConflict: 'user_id,study_date' });
      if (!error) synced += changedDayRows.length;
    }
  }

  return { synced };
}

export async function pullNormalizedDeltas(supabase, userId) {
  if (!supabase || !userId) {
    return { reviews: [], deletedReviewIds: [], simulados: [], deletedSimuladoIds: [], studyDays: [] };
  }
  const status = await detectNormalizedTables(supabase);
  if (status.mode === 'json-fallback') {
    return { reviews: [], deletedReviewIds: [], simulados: [], deletedSimuladoIds: [], studyDays: [] };
  }

  const [revRes, simRes, dayRes] = await Promise.all([
    status.reviewsTable
      ? supabase
          .from('fsrs_review_records')
          .select('review_id, payload, deleted, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: true })
          .limit(2000)
      : Promise.resolve({ data: null }),
    status.simuladosTable
      ? supabase
          .from('simulado_records')
          .select('simulado_id, payload, deleted, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: true })
          .limit(500)
      : Promise.resolve({ data: null }),
    status.studyDaysTable
      ? supabase
          .from('study_activity_days')
          .select('study_date, minutes, review_total, review_correct')
          .eq('user_id', userId)
          .limit(1000)
      : Promise.resolve({ data: null }),
  ]);

  const reviews = [];
  const deletedReviewIds = [];
  if (Array.isArray(revRes?.data)) {
    revRes.data.forEach((row) => {
      if (row.deleted) deletedReviewIds.push(row.review_id);
      else if (row.payload?.id) reviews.push(row.payload);
    });
  }

  const simulados = [];
  const deletedSimuladoIds = [];
  if (Array.isArray(simRes?.data)) {
    simRes.data.forEach((row) => {
      if (row.deleted) deletedSimuladoIds.push(row.simulado_id);
      else if (row.payload?.id) simulados.push(row.payload);
    });
  }

  const studyDays = Array.isArray(dayRes?.data) ? dayRes.data : [];
  return { reviews, deletedReviewIds, simulados, deletedSimuladoIds, studyDays };
}
