import Dexie from 'dexie';
import MiniSearch from 'minisearch';

const db = new Dexie('QGPrfCaveiraDB');

db.version(1).stores({
  questions: '&id, ownerUserId, subject, canonicalSubject, bloco, hit, updatedAt, timestamp',
  outbox: '++seq, entityType, entityId, userId, createdAt, status',
  dynamicTreeNodes: '&key, subjectId, nodeId, updatedAt',
  meta: '&key',
});

db.version(2).stores({
  questions: '&id, apiId, ownerUserId, subject, canonicalSubject, subjectId, subtopicId, banca, ano, bloco, hit, updatedAt, timestamp',
  outbox: '++seq, entityType, entityId, userId, createdAt, status',
  dynamicTreeNodes: '&key, subjectId, nodeId, updatedAt',
  meta: '&key',
});

db.version(3).stores({
  questions: '&id, apiId, ownerUserId, subject, canonicalSubject, subjectId, subtopicId, banca, ano, bloco, hit, updatedAt, timestamp',
  questionsByOwner: '&storageKey, id, ownerUserId, apiId, subject, canonicalSubject, subjectId, subtopicId, banca, ano, bloco, hit, updatedAt, timestamp',
  outbox: '++seq, entityType, entityId, userId, createdAt, status',
  dynamicTreeNodes: '&key, subjectId, nodeId, updatedAt',
  meta: '&key',
}).upgrade(async (tx) => {
  const legacyRows = await tx.table('questions').toArray();
  if (!Array.isArray(legacyRows) || legacyRows.length === 0) return;
  const migrated = legacyRows
    .filter((q) => q && q.id)
    .map((q) => ({
      ...q,
      storageKey: `${q.ownerUserId || '__anon__'}::${String(q.id)}`,
    }));
  if (migrated.length > 0) {
    await tx.table('questionsByOwner').bulkPut(migrated);
  }
});

function makeQuestionStorageKey(ownerUserId, id) {
  return `${ownerUserId || '__anon__'}::${String(id)}`;
}

function stripStorageKey(row) {
  if (!row || typeof row !== 'object') return row;
  if (!('storageKey' in row)) return row;
  const { storageKey: _ignored, ...rest } = row;
  return rest;
}

let miniIndex = null;
let indexedUserId = null;

export function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function createMiniIndex() {
  return new MiniSearch({
    fields: ['id', 'subject', 'canonicalSubject', 'topic', 'content', 'supportingContent', 'userNote', 'teacherComment'],
    storeFields: ['id', 'subject', 'canonicalSubject', 'topic', 'hit', 'userChoice', 'correctChoice', 'userNote', 'content', 'timestamp'],
    processTerm: (term) => normalizeSearchText(term),
    searchOptions: {
      prefix: true,
      fuzzy: 0.2,
      boost: { id: 4, userNote: 3, topic: 2.5, canonicalSubject: 2, content: 1.5, supportingContent: 1.2 },
    },
  });
}

function toIndexDoc(q) {
  return {
    id: String(q.id || ''),
    subject: String(q.subject || ''),
    canonicalSubject: String(q.canonicalSubject || ''),
    topic: String(q.topic || ''),
    content: String(q.content || ''),
    supportingContent: String(q.supportingContent || ''),
    userNote: String(q.userNote || ''),
    teacherComment: String(q.teacherComment || ''),
    hit: Boolean(q.hit),
    userChoice: String(q.userChoice || ''),
    correctChoice: String(q.correctChoice || ''),
    timestamp: q.timestamp || q.updatedAt || '',
  };
}

function mergeAttempts(prev = null, incoming = {}) {
  const list = [];
  const pushUnique = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    const ts = entry.timestamp || new Date().toISOString();
    const tsMs = new Date(ts).getTime() || 0;
    const hit = Boolean(entry.hit);
    const userChoice = String(entry.userChoice || '');
    const durationSeconds = Number(entry.durationSeconds) || 0;
    const dup = list.some((ex) => {
      const exMs = new Date(ex.timestamp || 0).getTime() || 0;
      return Math.abs(exMs - tsMs) <= 5000 && Boolean(ex.hit) === hit && String(ex.userChoice || '') === userChoice;
    });
    if (!dup) list.push({ timestamp: ts, hit, userChoice, durationSeconds });
  };

  if (prev) {
    if (Array.isArray(prev.attempts) && prev.attempts.length > 0) {
      prev.attempts.forEach(pushUnique);
    } else if (prev.timestamp || prev.updatedAt || prev.userChoice) {
      pushUnique({
        timestamp: prev.timestamp || prev.updatedAt,
        hit: prev.hit,
        userChoice: prev.userChoice,
        durationSeconds: prev.durationSeconds,
      });
    }
  }

  if (Array.isArray(incoming.attempts) && incoming.attempts.length > 0) {
    incoming.attempts.forEach(pushUnique);
  } else if (incoming.timestamp || incoming.userChoice !== undefined || incoming.hit !== undefined) {
    const incomingTs = incoming.timestamp || incoming.updatedAt || new Date().toISOString();
    const incomingMs = new Date(incomingTs).getTime() || 0;
    const latest = list.length > 0 ? list[list.length - 1] : null;
    const latestMs = latest ? (new Date(latest.timestamp || 0).getTime() || 0) : 0;
    const changed = latest && (Boolean(latest.hit) !== Boolean(incoming.hit) || String(latest.userChoice || '') !== String(incoming.userChoice || ''));
    if (!latest || Math.abs(incomingMs - latestMs) > 5000 || (changed && incomingMs >= latestMs)) {
      pushUnique({
        timestamp: incomingTs,
        hit: incoming.hit,
        userChoice: incoming.userChoice,
        durationSeconds: incoming.durationSeconds,
      });
    }
  }

  return list.sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
}

export function mergeQuestionRecords(prev = null, incoming = {}) {
  const nowIso = new Date().toISOString();
  const base = prev ? { ...prev, ...incoming } : { ...incoming };
  const attempts = mergeAttempts(prev, incoming);

  const hasRawEntities = (s) => /&(?:[a-zA-Z][a-zA-Z0-9]{1,20}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/.test(String(s || ''));
  const pickRicherText = (prevText, incText) => {
    const p = String(prevText || '');
    const i = String(incText || '');
    if (!i) return p;
    if (!p) return i;
    if (hasRawEntities(p) && !hasRawEntities(i)) return i;
    if (!hasRawEntities(p) && hasRawEntities(i)) return p;
    return p.length > i.length + 25 ? p : i;
  };

  const pickRicherHtml = (prevHtml, incHtml) => {
    const p = typeof prevHtml === 'string' ? prevHtml.trim() : '';
    const i = typeof incHtml === 'string' ? incHtml.trim() : '';
    if (!i) return p;
    if (!p) return i;
    return p.length > i.length + 25 ? p : i;
  };

  const content = pickRicherText(prev?.content, incoming.content);
  const contentHtml = pickRicherHtml(prev?.contentHtml, incoming.contentHtml);
  const supportingContent = pickRicherText(prev?.supportingContent, incoming.supportingContent);
  const supportingHtml = pickRicherHtml(prev?.supportingHtml, incoming.supportingHtml);
  const safeRasterDataRx = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
  const mergeImgUrls = (a, b, max = 8) => {
    const out = [];
    const seen = new Set();
    [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])].forEach((u) => {
      if (typeof u !== 'string') return;
      const trimmed = u.trim();
      const isHttp = /^https?:\/\//i.test(trimmed);
      const isSafeData = safeRasterDataRx.test(trimmed) && trimmed.length <= 1500000;
      if ((!isHttp && !isSafeData) || seen.has(trimmed) || out.length >= max) return;
      seen.add(trimmed);
      out.push(isSafeData ? trimmed.replace(/\s+/g, '') : trimmed);
    });
    return out;
  };
  const supportingImages = mergeImgUrls(prev?.supportingImages, incoming.supportingImages);
  const contentImages = mergeImgUrls(prev?.contentImages, incoming.contentImages);
  const teacherComment = pickRicherText(prev?.teacherComment, incoming.teacherComment);
  const teacherCommentHtml = pickRicherHtml(prev?.teacherCommentHtml, incoming.teacherCommentHtml);
  const teacherCommentImages = mergeImgUrls(prev?.teacherCommentImages, incoming.teacherCommentImages);
  const userNote = (incoming.userNote !== undefined && incoming.userNote !== '')
    ? incoming.userNote
    : (prev?.userNote || '');
  const mergeAlts = (prevAlts, incAlts) => {
    const pArr = Array.isArray(prevAlts) ? prevAlts : [];
    const iArr = Array.isArray(incAlts) ? incAlts : [];
    const base = iArr.length > 0 && iArr.length >= pArr.length ? iArr : pArr;
    if (base.length === 0) return null;
    const other = base === iArr ? pArr : iArr;
    return base.map((alt) => {
      if (!alt || alt.html) return alt;
      const letter = String(alt.letter || alt.answer || '').trim().toUpperCase();
      const match = other.find((o) => String(o?.letter || o?.answer || '').trim().toUpperCase() === letter);
      return match?.html ? { ...alt, html: match.html } : alt;
    });
  };
  const alternatives = mergeAlts(prev?.alternatives, incoming.alternatives);

  const communityCorrectPct = incoming.communityCorrectPct !== undefined && incoming.communityCorrectPct !== null
    ? Number(incoming.communityCorrectPct)
    : (prev?.communityCorrectPct !== undefined && prev?.communityCorrectPct !== null ? Number(prev.communityCorrectPct) : undefined);
  const communityErrorPct = incoming.communityErrorPct !== undefined && incoming.communityErrorPct !== null
    ? Number(incoming.communityErrorPct)
    : (communityCorrectPct !== undefined ? Math.max(0, Math.min(100, Math.round(100 - communityCorrectPct))) : prev?.communityErrorPct);

  const hitVal = Boolean(base.hit);
  const resolvedApiId = incoming.apiId !== undefined && incoming.apiId !== null
    ? Number(incoming.apiId)
    : (prev?.apiId !== undefined && prev?.apiId !== null ? Number(prev.apiId) : undefined);
  const resolvedSubjectId = incoming.subjectId !== undefined && incoming.subjectId !== null
    ? Number(incoming.subjectId)
    : (prev?.subjectId !== undefined && prev?.subjectId !== null ? Number(prev.subjectId) : undefined);
  const resolvedSubtopicId = incoming.subtopicId !== undefined && incoming.subtopicId !== null
    ? Number(incoming.subtopicId)
    : (prev?.subtopicId !== undefined && prev?.subtopicId !== null ? Number(prev.subtopicId) : undefined);

  return {
    ...base,
    ...(Number.isFinite(resolvedApiId) && resolvedApiId > 0 ? { apiId: resolvedApiId } : {}),
    ...(Number.isFinite(resolvedSubjectId) && resolvedSubjectId > 0 ? { subjectId: resolvedSubjectId } : {}),
    ...(Number.isFinite(resolvedSubtopicId) && resolvedSubtopicId > 0 ? { subtopicId: resolvedSubtopicId } : {}),
    ...(base.banca || prev?.banca ? { banca: incoming.banca || prev?.banca || base.banca } : {}),
    ...(base.ano || prev?.ano ? { ano: incoming.ano || prev?.ano || base.ano } : {}),
    ...(base.data || prev?.data ? { data: incoming.data || prev?.data || base.data } : {}),
    acertou: incoming.acertou !== undefined ? Boolean(incoming.acertou) : (incoming.hit !== undefined ? Boolean(incoming.hit) : (prev?.acertou !== undefined ? Boolean(prev.acertou) : hitVal)),
    ...(content ? { content } : {}),
    ...(contentHtml ? { contentHtml } : {}),
    ...(supportingContent ? { supportingContent } : {}),
    ...(supportingHtml ? { supportingHtml } : {}),
    ...(supportingImages.length > 0 ? { supportingImages } : {}),
    ...(contentImages.length > 0 ? { contentImages } : {}),
    attempts,
    teacherComment,
    ...(teacherCommentHtml ? { teacherCommentHtml } : {}),
    ...(teacherCommentImages.length > 0 ? { teacherCommentImages } : {}),
    commentSource: incoming.commentSource || prev?.commentSource || (teacherComment ? 'professor' : ''),
    userNote,
    alternatives,
    ...(communityCorrectPct !== undefined ? { communityCorrectPct } : {}),
    ...(communityErrorPct !== undefined ? { communityErrorPct } : {}),
    isPegadinha: communityErrorPct !== undefined ? communityErrorPct >= 65 : Boolean(base.isPegadinha),
    isAvoidableError: communityCorrectPct !== undefined ? (!hitVal && communityCorrectPct >= 65) : Boolean(base.isAvoidableError),
    timestamp: base.timestamp || prev?.timestamp || nowIso,
    updatedAt: incoming.updatedAt || nowIso,
  };
}

export async function enqueueOutboxEvent(entityType, entityId, userId, payload) {
  if (!entityId) return null;
  return db.outbox.add({
    entityType,
    entityId: String(entityId),
    userId: userId || null,
    payload: payload || {},
    createdAt: new Date().toISOString(),
    status: 'pending',
  });
}

export async function upsertQuestionFull(question, { enqueueOutbox = true } = {}) {
  if (!question || !question.id) return null;
  const storageKey = makeQuestionStorageKey(question.ownerUserId, question.id);
  const prev = await db.questionsByOwner.get(storageKey);
  const merged = mergeQuestionRecords(prev ? stripStorageKey(prev) : null, question);
  await db.questionsByOwner.put({ ...merged, storageKey });

  if (miniIndex && indexedUserId && merged.ownerUserId === indexedUserId) {
    try {
      const doc = toIndexDoc(merged);
      if (miniIndex.has(doc.id)) miniIndex.replace(doc);
      else miniIndex.add(doc);
    } catch (_) {
      miniIndex = null;
    }
  }

  if (enqueueOutbox && merged.ownerUserId) {
    await enqueueOutboxEvent('question_upsert', merged.id, merged.ownerUserId, merged);
  }
  return merged;
}

export async function bulkUpsertQuestionsFull(questions = [], { enqueueOutbox = false } = {}) {
  if (!Array.isArray(questions) || questions.length === 0) return [];
  const valid = questions.filter((q) => q && q.id);
  if (valid.length === 0) return [];

  const keys = valid.map((q) => makeQuestionStorageKey(q.ownerUserId, q.id));
  const existing = await db.questionsByOwner.bulkGet(keys);
  const mergedList = valid.map((q, idx) => mergeQuestionRecords(existing[idx] ? stripStorageKey(existing[idx]) : null, q));
  await db.questionsByOwner.bulkPut(
    mergedList.map((m, idx) => ({ ...m, storageKey: keys[idx] }))
  );
  miniIndex = null;

  if (enqueueOutbox) {
    const outboxRows = mergedList
      .filter((m) => Boolean(m.ownerUserId))
      .map((m) => ({
        entityType: 'question_upsert',
        entityId: String(m.id),
        userId: m.ownerUserId,
        payload: m,
        createdAt: new Date().toISOString(),
        status: 'pending',
      }));
    if (outboxRows.length > 0) {
      await db.outbox.bulkAdd(outboxRows);
    }
  }
  return mergedList;
}

export async function deleteQuestionFull(id, userId = null, { enqueueOutbox = true } = {}) {
  if (!id) return false;
  const qIdStr = String(id);
  const storageKey = makeQuestionStorageKey(userId, qIdStr);
  const prev = await db.questionsByOwner.get(storageKey);
  await db.questionsByOwner.delete(storageKey);
  if (miniIndex && (!userId || indexedUserId === userId)) {
    try {
      if (miniIndex.has(qIdStr)) miniIndex.discard(qIdStr);
    } catch (_) {
      miniIndex = null;
    }
  }
  const resolvedOwner = userId || prev?.ownerUserId || null;
  try {
    const outRows = await db.outbox.toArray();
    const staleUpsertSeqs = outRows
      .filter((o) => o && o.entityType === 'question_upsert' && String(o.entityId) === qIdStr && (!resolvedOwner || o.userId === resolvedOwner))
      .map((o) => o.seq);
    if (staleUpsertSeqs.length > 0) {
      await db.outbox.bulkDelete(staleUpsertSeqs);
    }
  } catch (_) {}
  if (enqueueOutbox && resolvedOwner) {
    await enqueueOutboxEvent('question_delete', qIdStr, resolvedOwner, { id: qIdStr });
  }
  return true;
}

export async function clearUserQuestions(userId = null) {
  await db.transaction('rw', db.questionsByOwner, db.outbox, async () => {
    if (userId) {
      const owned = await db.questionsByOwner.where('ownerUserId').equals(userId).toArray();
      const keys = owned.map((q) => q.storageKey).filter(Boolean);
      if (keys.length > 0) await db.questionsByOwner.bulkDelete(keys);
      const out = await db.outbox.toArray();
      const outSeqs = out
        .filter((o) => o && (o.entityType === 'question_upsert' || o.entityType === 'question_delete') && o.userId === userId)
        .map((o) => o.seq);
      if (outSeqs.length > 0) await db.outbox.bulkDelete(outSeqs);
    } else {
      const all = await db.questionsByOwner.toArray();
      const anonKeys = all.filter((q) => q && !q.ownerUserId).map((q) => q.storageKey).filter(Boolean);
      if (anonKeys.length > 0) await db.questionsByOwner.bulkDelete(anonKeys);
      const out = await db.outbox.toArray();
      const outSeqs = out
        .filter((o) => o && (o.entityType === 'question_upsert' || o.entityType === 'question_delete') && !o.userId)
        .map((o) => o.seq);
      if (outSeqs.length > 0) await db.outbox.bulkDelete(outSeqs);
    }
  });
  miniIndex = null;
  indexedUserId = null;
  return true;
}

export async function replaceUserQuestions(userId = null, questions = []) {
  if (!userId) return 0;
  const valid = (Array.isArray(questions) ? questions : []).filter((q) => q && q.id);
  await db.transaction('rw', db.questionsByOwner, async () => {
    const owned = await db.questionsByOwner.where('ownerUserId').equals(userId).toArray();
    const keys = owned.map((q) => q.storageKey).filter(Boolean);
    if (keys.length > 0) await db.questionsByOwner.bulkDelete(keys);
    if (valid.length > 0) {
      const normalized = valid.map((q) => {
        const merged = mergeQuestionRecords(null, { ...q, ownerUserId: userId });
        return { ...merged, storageKey: makeQuestionStorageKey(userId, merged.id) };
      });
      await db.questionsByOwner.bulkPut(normalized);
    }
  });
  miniIndex = null;
  indexedUserId = null;
  return valid.length;
}

export async function getAllQuestionsFull(userId = null) {
  if (!userId) return [];
  const scoped = await db.questionsByOwner.where('ownerUserId').equals(userId).toArray();
  return scoped
    .map(stripStorageKey)
    .sort((a, b) => new Date(b.timestamp || b.updatedAt || 0) - new Date(a.timestamp || a.updatedAt || 0));
}

async function ensureSearchIndex(userId = null) {
  if (miniIndex && indexedUserId === userId) return miniIndex;
  const idx = createMiniIndex();
  const list = await getAllQuestionsFull(userId);
  idx.addAll(list.map(toIndexDoc));
  miniIndex = idx;
  indexedUserId = userId;
  return miniIndex;
}

export async function searchQuestionsOffline(query, userId = null, limit = 25) {
  const clean = normalizeSearchText(query);
  if (!clean) {
    const recent = await getAllQuestionsFull(userId);
    return recent.slice(0, limit);
  }
  const idx = await ensureSearchIndex(userId);
  const hits = idx.search(clean);
  if (hits.length > 0) {
    return hits.slice(0, limit);
  }
  // Fallback substring simples para códigos parciais (ex: "1143" ou art.)
  const list = await getAllQuestionsFull(userId);
  return list
    .filter((q) => {
      const hay = normalizeSearchText(`${q.id} ${q.subject} ${q.canonicalSubject} ${q.topic} ${q.content} ${q.supportingContent || ''} ${q.userNote} ${q.teacherComment}`);
      return hay.includes(clean);
    })
    .slice(0, limit)
    .map((q) => ({ ...toIndexDoc(q), score: 1 }));
}

export async function getPendingOutbox(userId = null) {
  if (!userId) return [];
  const rows = await db.outbox.orderBy('seq').toArray();
  return rows.filter((r) => r && r.userId === userId);
}

export async function clearOutboxSeqs(seqs = []) {
  if (!Array.isArray(seqs) || seqs.length === 0) return;
  await db.outbox.bulkDelete(seqs);
}

export async function mergeDynamicTreeNodes(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  const now = Date.now();
  const normalized = [];
  for (const e of entries) {
    if (!e || !e.subjectId || !e.nodeId || !e.name) continue;
    normalized.push({
      key: `${e.subjectId}:${e.nodeId}`,
      subjectId: Number(e.subjectId),
      subjectName: String(e.subjectName || ''),
      nodeId: Number(e.nodeId),
      parentId: Number(e.parentId || e.subjectId),
      depth: Number(e.depth) || 1,
      name: String(e.name).trim(),
      path: Array.isArray(e.path) ? e.path.map(Number) : [Number(e.subjectId), Number(e.nodeId)],
      updatedAt: now,
    });
  }
  if (normalized.length === 0) return 0;
  await db.dynamicTreeNodes.bulkPut(normalized);
  return normalized.length;
}

export async function getAllDynamicTreeNodes() {
  return db.dynamicTreeNodes.toArray();
}

export async function getMeta(key) {
  const row = await db.meta.get(key);
  return row ? row.value : undefined;
}

export async function setMeta(key, value) {
  await db.meta.put({ key, value, updatedAt: Date.now() });
}

export async function getDbStats(userId = null) {
  const [questions, pending, treeNodes] = await Promise.all([
    getAllQuestionsFull(userId),
    getPendingOutbox(userId),
    db.dynamicTreeNodes.count(),
  ]);
  return {
    totalQuestions: questions.length,
    pendingOutbox: pending.length,
    dynamicNodesCount: treeNodes,
  };
}

export async function migrateLegacyChromeStorageToDexie(rawQuestions = []) {
  const migratedVersion = await getMeta('legacyMigratedSchemaVersion');
  if (migratedVersion === '3.1.0') return 0;
  let imported = 0;
  if (Array.isArray(rawQuestions) && rawQuestions.length > 0) {
    const valid = rawQuestions.filter((q) => q && (q.id || q.apiId));
    if (valid.length > 0) {
      const normalized = valid.map((q) => ({
        ...q,
        id: q.id || `api_${q.apiId}`,
      }));
      await bulkUpsertQuestionsFull(normalized, { enqueueOutbox: false });
      imported = normalized.length;
    }
  }
  await setMeta('legacyMigratedV3', true);
  await setMeta('legacyMigratedSchemaVersion', '3.1.0');
  return imported;
}

export async function exportAllDataForBackup(userId = null) {
  const [questions, dynamicNodes, storeData] = await Promise.all([
    getAllQuestionsFull(userId),
    getAllDynamicTreeNodes(),
    chrome.storage.local.get([
      'qg_caveira_filter_id_memory_v1',
      'qg_caveira_filter_memory',
      'qg_caveira_daily_goal',
      'qg_caveira_default_prefs',
      'qg_tree_meta',
    ]),
  ]);

  return {
    schema: 'qg_prf_backup_v3.1.0',
    exportedAt: new Date().toISOString(),
    userId: userId || null,
    questions,
    dynamicTreeNodes: dynamicNodes,
    filterIdMemory: storeData?.qg_caveira_filter_id_memory_v1 || {},
    filterLegacyMemory: storeData?.qg_caveira_filter_memory || {},
    dailyGoal: storeData?.qg_caveira_daily_goal || 50,
    defaultPrefs: storeData?.qg_caveira_default_prefs || null,
    treeMeta: storeData?.qg_tree_meta || null,
  };
}

export async function importBackupData(backupObj, userId = null) {
  if (!backupObj || typeof backupObj !== 'object') {
    throw new Error('Formato de backup inválido.');
  }
  const questions = Array.isArray(backupObj.questions) ? backupObj.questions : [];
  const validQuestions = questions
    .filter((q) => q && (q.id || q.apiId))
    .map((q) => ({
      ...q,
      id: q.id || `api_${q.apiId}`,
      ...(userId ? { ownerUserId: userId } : {}),
    }));

  let importedQuestions = 0;
  if (validQuestions.length > 0) {
    const merged = await bulkUpsertQuestionsFull(validQuestions, { enqueueOutbox: false });
    importedQuestions = merged.length;
  }

  let importedNodes = 0;
  if (Array.isArray(backupObj.dynamicTreeNodes) && backupObj.dynamicTreeNodes.length > 0) {
    importedNodes = await mergeDynamicTreeNodes(backupObj.dynamicTreeNodes);
  }

  const localStore = await chrome.storage.local.get([
    'qg_caveira_filter_id_memory_v1',
    'qg_caveira_filter_memory',
  ]);
  const nextIdMem = {
    ...(localStore?.qg_caveira_filter_id_memory_v1 || {}),
    ...(backupObj.filterIdMemory && typeof backupObj.filterIdMemory === 'object' ? backupObj.filterIdMemory : {}),
  };
  const nextLegacyMem = {
    ...(localStore?.qg_caveira_filter_memory || {}),
    ...(backupObj.filterLegacyMemory && typeof backupObj.filterLegacyMemory === 'object' ? backupObj.filterLegacyMemory : {}),
  };

  await chrome.storage.local.set({
    qg_caveira_filter_id_memory_v1: nextIdMem,
    qg_caveira_filter_memory: nextLegacyMem,
    ...(backupObj.dailyGoal ? { qg_caveira_daily_goal: Number(backupObj.dailyGoal) || 50 } : {}),
    ...(backupObj.defaultPrefs ? { qg_caveira_default_prefs: backupObj.defaultPrefs } : {}),
  });

  return {
    importedQuestions,
    importedNodes,
    filterMemoryCount: Object.keys(nextIdMem).length,
  };
}

export { db };
