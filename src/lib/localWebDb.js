import Dexie from 'dexie';
import { slimQuestionForCloud } from './cloudPayloadSlimmer.js';

export const WEB_DB_NAME = 'qg_prf_web_db';
export const CAVEIRA_LS_KEY = 'prf_caveira_questions';
export const DEFAULT_SLIM_MIRROR_LIMIT = 250;

let webDbInstance = null;

export function getWebDb() {
  if (typeof indexedDB === 'undefined') return null;
  if (!webDbInstance) {
    const db = new Dexie(WEB_DB_NAME);
    db.version(1).stores({
      caveiraQuestions: 'id, ownerUserId, timestamp',
      kvStore: 'key',
    });
    webDbInstance = db;
  }
  return webDbInstance;
}

export function writeSlimCaveiraMirrorToLocalStorage(
  questions = [],
  maxItems = DEFAULT_SLIM_MIRROR_LIMIT
) {
  if (typeof localStorage === 'undefined') return false;
  try {
    const safeList = Array.isArray(questions) ? questions : [];
    const sorted = [...safeList]
      .filter((q) => q && q.id)
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0))
      .slice(0, Math.max(0, Number(maxItems) || DEFAULT_SLIM_MIRROR_LIMIT))
      .map(slimQuestionForCloud);
    localStorage.setItem(CAVEIRA_LS_KEY, JSON.stringify(sorted));
    return true;
  } catch {
    return false;
  }
}

export async function saveCaveiraQuestionsToIdb(questions = [], ownerUserId = null) {
  const db = getWebDb();
  if (!db) return false;
  try {
    const clean = (Array.isArray(questions) ? questions : [])
      .filter((q) => q && q.id)
      .map((q) => ({
        ...q,
        ownerUserId: q.ownerUserId || ownerUserId || '__anon__',
      }));

    await db.transaction('rw', db.caveiraQuestions, async () => {
      if (ownerUserId) {
        await db.caveiraQuestions.where('ownerUserId').equals(ownerUserId).delete();
      } else {
        await db.caveiraQuestions.clear();
      }
      if (clean.length > 0) {
        await db.caveiraQuestions.bulkPut(clean);
      }
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadCaveiraQuestionsFromIdb(ownerUserId = null) {
  const db = getWebDb();
  let idbRows = [];

  if (db) {
    try {
      idbRows = ownerUserId
        ? await db.caveiraQuestions.where('ownerUserId').equals(ownerUserId).toArray()
        : await db.caveiraQuestions.toArray();
      if (idbRows.length === 0 && ownerUserId) {
        const anonRows = await db.caveiraQuestions.where('ownerUserId').equals('__anon__').toArray();
        if (anonRows.length > 0) {
          idbRows = anonRows.map((q) => ({ ...q, ownerUserId }));
          await saveCaveiraQuestionsToIdb(idbRows, ownerUserId);
        }
      }
    } catch {
      idbRows = [];
    }
  }

  if (idbRows.length > 0) {
    return idbRows;
  }

  // Migração transparente a partir do localStorage legado
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(CAVEIRA_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          await saveCaveiraQuestionsToIdb(parsed, ownerUserId);
          writeSlimCaveiraMirrorToLocalStorage(parsed);
          return parsed;
        }
      }
    } catch {
      // ignore parse errors
    }
  }

  return [];
}

export async function clearCaveiraQuestionsFromIdb(ownerUserId = null) {
  const db = getWebDb();
  if (!db) return false;
  try {
    if (ownerUserId) {
      await db.caveiraQuestions.where('ownerUserId').equals(ownerUserId).delete();
    } else {
      await db.caveiraQuestions.clear();
    }
    return true;
  } catch {
    return false;
  }
}

export function persistLocalCaveiraQuestions(questions = [], ownerUserId = null) {
  writeSlimCaveiraMirrorToLocalStorage(questions);
  void saveCaveiraQuestionsToIdb(questions, ownerUserId);
}

export function clearLocalCaveiraQuestions(ownerUserId = null) {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(CAVEIRA_LS_KEY);
    } catch {
      // ignore
    }
  }
  void clearCaveiraQuestionsFromIdb(ownerUserId);
}

export async function getLocalStorageBudgetStats() {
  let idbQuestionCount = 0;
  const db = getWebDb();
  if (db) {
    try {
      idbQuestionCount = await db.caveiraQuestions.count();
    } catch {
      idbQuestionCount = 0;
    }
  }

  let localStorageBytes = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        const v = k ? localStorage.getItem(k) : '';
        localStorageBytes += ((k?.length || 0) + (v?.length || 0)) * 2;
      }
    } catch {
      localStorageBytes = 0;
    }
  }

  const fiveMbBytes = 5 * 1024 * 1024;
  return {
    engine: db ? 'IndexedDB (Dexie)' : 'localStorage',
    idbQuestionCount,
    localStorageBytes,
    localStoragePctOf5MB: Math.min(100, Math.round((localStorageBytes / fiveMbBytes) * 1000) / 10),
  };
}
