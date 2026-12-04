import { getStoredGeminiApiKey } from './questionAiService.js';
import { extractLessonSeriesInfo } from './lessonMastery.js';
import {
  evaluateQuestionScopeContamination,
  extractFutureLessonPhrases,
  normalizeScopeGuardText,
} from '../../extensao-src/content/questionScopeGuard.js';

const OFF_TOPIC_BLOCKLIST_LS = 'qg_off_topic_scope_blocklist_v1';
const SCOPE_AUDIT_CACHE_LS = 'qg_scope_audit_cache_v1';
const AUDIT_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
const MAX_CACHE_ENTRIES = 600;

function readJsonStorage(key, fallback) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function buildLessonScopeKey(subjectName = '', topicName = '') {
  const s = normalizeScopeGuardText(subjectName);
  const t = normalizeScopeGuardText(topicName);
  return `${s || 'geral'}::${t || 'aula'}`;
}

/**
 * Lê do store (`state.subjects`) o que o aluno JÁ estudou e o que AINDA NÃO estudou (aulas/tópicos futuros) dentro da mesma disciplina.
 * @param {object} mission
 * @param {object|Array} subjectsMap
 * @returns {{ studiedLessonTitles: string[], futureLessonTitles: string[], futureLessonPhrases: string[] }}
 */
export function extractSubjectLessonProgress(mission = {}, subjectsMap = {}) {
  const subjectId = mission?.subjectId || '';
  const subjectName = mission?.subjectName || '';
  const currentTopic = mission?.topicName || mission?.title || '';
  if (!subjectId && !subjectName) {
    return { studiedLessonTitles: [], futureLessonTitles: [], futureLessonPhrases: [] };
  }

  const subjectNorm = normalizeScopeGuardText(subjectName);
  const currentNormSet = new Set(
    [
      currentTopic,
      mission?.title,
      ...(Array.isArray(mission?.lessonNames) ? mission.lessonNames : []),
    ]
      .map((t) => normalizeScopeGuardText(t))
      .filter(Boolean)
  );

  const matchesCurrentMission = (titleNorm) => {
    if (!titleNorm) return false;
    for (const cur of currentNormSet) {
      if (cur === titleNorm || (cur.length >= 6 && titleNorm.includes(cur)) || (titleNorm.length >= 6 && cur.includes(titleNorm))) {
        return true;
      }
    }
    return false;
  };

  let targetSubject = null;
  if (subjectsMap && !Array.isArray(subjectsMap) && typeof subjectsMap === 'object') {
    targetSubject =
      (subjectId && subjectsMap[subjectId]) ||
      Object.values(subjectsMap).find(
        (sub) => sub && normalizeScopeGuardText(sub.name || '') === subjectNorm
      ) ||
      null;
  }

  const studiedLessonTitles = [];
  const futureLessonTitles = [];

  if (targetSubject && Array.isArray(targetSubject.topics)) {
    const currentSeries = extractLessonSeriesInfo(currentTopic);
    for (const topic of targetSubject.topics) {
      if (!topic) continue;
      if (Array.isArray(topic.lessons) && topic.lessons.length > 0) {
        const topicCompletedCount = Number(topic.completed || 0);
        topic.lessons.forEach((les, idx) => {
          const title = String(les?.name || les?.title || '').trim();
          if (!title) return;
          const titleNorm = normalizeScopeGuardText(title);
          if (matchesCurrentMission(titleNorm)) return;

          const itemSeries = extractLessonSeriesInfo(title);
          const sameSeries = Boolean(
            currentSeries?.seriesBaseKey &&
            itemSeries?.seriesBaseKey &&
            currentSeries.seriesBaseKey === itemSeries.seriesBaseKey
          );

          if (sameSeries && itemSeries.partNum !== null && currentSeries.partNum !== null) {
            if (itemSeries.partNum <= currentSeries.partNum) {
              if (!studiedLessonTitles.includes(title)) studiedLessonTitles.push(title);
            } else {
              futureLessonTitles.push(title);
            }
            return;
          }

          if (Boolean(les?.completed) || idx < topicCompletedCount) {
            if (!studiedLessonTitles.includes(title)) studiedLessonTitles.push(title);
          } else {
            futureLessonTitles.push(title);
          }
        });
      } else {
        const title = String(topic.name || '').trim();
        if (!title) continue;
        const titleNorm = normalizeScopeGuardText(title);
        if (matchesCurrentMission(titleNorm)) continue;
        const done = Number(topic.completed || 0) >= Math.max(1, Number(topic.total || 1));
        if (done) {
          if (!studiedLessonTitles.includes(title)) studiedLessonTitles.push(title);
        } else {
          futureLessonTitles.push(title);
        }
      }
    }
  } else if (Array.isArray(subjectsMap)) {
    // Fallback compatível caso algum chamador passe lista direta de itens
    for (const item of subjectsMap) {
      if (!item) continue;
      const itemSubject = normalizeScopeGuardText(item.subject || item.subjectName || '');
      if (itemSubject && itemSubject !== subjectNorm) continue;
      const itemTitle = String(item.title || item.topic || item.name || '').trim();
      if (!itemTitle || matchesCurrentMission(normalizeScopeGuardText(itemTitle))) continue;
      const isCompleted = Boolean(item.completed) || Boolean(item.done) || Number(item.progress) >= 100;
      if (isCompleted) {
        if (!studiedLessonTitles.includes(itemTitle)) studiedLessonTitles.push(itemTitle);
      } else {
        futureLessonTitles.push(itemTitle);
      }
    }
  }

  const futureLessonPhrases = extractFutureLessonPhrases(futureLessonTitles, currentTopic);
  return {
    studiedLessonTitles: studiedLessonTitles.slice(0, 30),
    futureLessonTitles: futureLessonTitles.slice(0, 30),
    futureLessonPhrases,
  };
}

export function getBlockedOffTopicIdsForScope(scopeKey) {
  if (!scopeKey) return [];
  const data = readJsonStorage(OFF_TOPIC_BLOCKLIST_LS, {});
  const list = data?.[scopeKey];
  return Array.isArray(list) ? list : [];
}

export function blockOffTopicQuestionForScope(scopeKey, questionId) {
  if (!scopeKey || !questionId) return [];
  const normalizedId = String(questionId).trim().toUpperCase();
  if (!normalizedId) return [];
  const data = readJsonStorage(OFF_TOPIC_BLOCKLIST_LS, {});
  const prev = Array.isArray(data[scopeKey]) ? data[scopeKey] : [];
  const next = prev.includes(normalizedId) ? prev : [...prev, normalizedId];
  data[scopeKey] = next.slice(-200);
  writeJsonStorage(OFF_TOPIC_BLOCKLIST_LS, data);
  return data[scopeKey];
}

/**
 * Filtra localmente um lote de questões com a Camada 1 + blocklist manual do usuário.
 */
export function filterQuestionsLocallyByScope(questions = [], scopeContext = {}, blockedIds = []) {
  const blockedSet = new Set((blockedIds || []).map((id) => String(id).trim().toUpperCase()));
  const kept = [];
  const rejected = [];

  for (const q of Array.isArray(questions) ? questions : []) {
    if (!q) continue;
    const qId = String(q.id || '').trim().toUpperCase();
    if (qId && blockedSet.has(qId)) {
      rejected.push({ id: qId, reason: 'Marcada anteriormente pelo usuário como fora do tema', source: 'user_blocklist' });
      continue;
    }
    const guard = evaluateQuestionScopeContamination(q, scopeContext);
    if (guard.contaminated) {
      rejected.push({ id: qId || '?', reason: guard.reason, source: 'local_guard', ruleId: guard.ruleId });
      continue;
    }
    kept.push(q);
  }

  return { kept, rejected };
}

function getAuditCacheEntry(scopeKey, questionId) {
  const cache = readJsonStorage(SCOPE_AUDIT_CACHE_LS, {});
  return cache?.[`${scopeKey}::${String(questionId || '').toUpperCase()}`] || null;
}

function saveAuditCacheEntries(scopeKey, entries = []) {
  if (!scopeKey || !entries.length) return;
  const cache = readJsonStorage(SCOPE_AUDIT_CACHE_LS, {});
  const now = Date.now();
  for (const e of entries) {
    if (!e?.id) continue;
    cache[`${scopeKey}::${String(e.id).toUpperCase()}`] = {
      inScope: Boolean(e.inScope),
      reason: String(e.reason || ''),
      ts: now,
    };
  }
  // Evita crescimento infinito no localStorage
  const keys = Object.keys(cache);
  if (keys.length > MAX_CACHE_ENTRIES) {
    keys
      .sort((a, b) => (cache[a]?.ts || 0) - (cache[b]?.ts || 0))
      .slice(0, keys.length - MAX_CACHE_ENTRIES)
      .forEach((k) => delete cache[k]);
  }
  writeJsonStorage(SCOPE_AUDIT_CACHE_LS, cache);
}

function stripHtmlShort(htmlOrText = '', maxLen = 420) {
  const clean = String(htmlOrText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}...` : clean;
}

/**
 * Camada 3: Auditoria semântica em 1 chamada batch via Gemini Flash.
 * Se não houver API key ou a chamada falhar, faz fallback gracioso mantendo as questões aprovadas pela Camada 1.
 */
export async function auditCuratedBatchWithGemini(
  questions = [],
  {
    scopeKey = '',
    subjectName = '',
    topicName = '',
    lessonNames = [],
    studiedLessonTitles = [],
    futureLessonTitles = [],
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    apiKeyOverride = null,
  } = {}
) {
  const list = Array.isArray(questions) ? questions : [];
  if (list.length === 0) {
    return { kept: [], rejected: [], auditedByAi: false, cacheHits: 0, fallbackReason: 'empty' };
  }

  const resolvedScopeKey = scopeKey || buildLessonScopeKey(subjectName, topicName);
  const cachedKept = [];
  const cachedRejected = [];
  const toAudit = [];
  let cacheHits = 0;

  for (const q of list) {
    const qId = String(q.id || '').trim().toUpperCase();
    const cached = qId ? getAuditCacheEntry(resolvedScopeKey, qId) : null;
    if (cached) {
      cacheHits += 1;
      if (cached.inScope) cachedKept.push(q);
      else cachedRejected.push({ id: qId, reason: cached.reason || 'Fora do tema (cache IA)', source: 'ai_cache' });
    } else {
      toAudit.push(q);
    }
  }

  if (toAudit.length === 0) {
    return { kept: cachedKept, rejected: cachedRejected, auditedByAi: true, cacheHits };
  }

  const apiKey = apiKeyOverride !== null ? apiKeyOverride : getStoredGeminiApiKey();
  if (!apiKey || !fetchImpl) {
    return {
      kept: [...cachedKept, ...toAudit],
      rejected: cachedRejected,
      auditedByAi: false,
      cacheHits,
      fallbackReason: !apiKey ? 'no_api_key' : 'no_fetch',
    };
  }

  const compactQuestions = toAudit.map((q) => ({
    id: String(q.id || '').toUpperCase(),
    subtopic: q.subtopic || '',
    supportingText: stripHtmlShort(q.supportingContent || q.supportingText || '', 260),
    statement: stripHtmlShort(q.content || q.text || '', 420),
  }));

  const prompt = [
    'Você é um curador pedagógico rigoroso de questões de concurso (PRF).',
    'Sua tarefa é impedir que questões de TEMAS FUTUROS NÃO ESTUDADOS contaminem a aula atual do aluno.',
    '',
    `DISCIPLINA: ${subjectName || 'Não informada'}`,
    `AULA / TEMA ATUAL: ${topicName || lessonNames.join(', ') || 'Não informado'}`,
    studiedLessonTitles.length ? `AULAS JÁ ESTUDADAS PELO ALUNO: ${studiedLessonTitles.slice(0, 15).join(' | ')}` : '',
    futureLessonTitles.length ? `AULAS FUTURAS AINDA NÃO ESTUDADAS (PROIBIDAS): ${futureLessonTitles.slice(0, 15).join(' | ')}` : '',
    '',
    'REGRAS DE JULGAMENTO:',
    '- Só aprove (inScope: true) se a questão puder ser resolvida exclusivamente com o tema da AULA ATUAL (e eventuais aulas já estudadas).',
    '- Reprove (inScope: false) se o enunciado ou texto de apoio exigir tópico posterior ou distinto — por exemplo: em Queda Livre, reprove Lançamento Vertical para Cima, Lançamento Horizontal, Lançamento Oblíquo ou resistência do ar; em MRU, reprove MRUV/Torricelli/Dinâmica; em Sujeito, reprove Crase/Regência/Período Composto.',
    '- Em caso de dúvida clara de contaminação, prefira reprovar para proteger o aluno iniciante.',
    '',
    'QUESTÕES A AUDITAR (JSON):',
    JSON.stringify(compactQuestions),
    '',
    'Responda ESTRITAMENTE em JSON válido com o formato:',
    '{ "results": [ { "id": "Q123", "inScope": true, "reason": "motivo curto em pt-BR" } ] }',
  ].filter(Boolean).join('\n');

  let parsed = null;
  let lastError = null;

  for (const model of AUDIT_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) {
        lastError = `HTTP ${resp.status}`;
        continue;
      }
      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) {
        lastError = 'empty_response';
        continue;
      }
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : rawText);
      if (parsed && Array.isArray(parsed.results)) break;
    } catch (err) {
      lastError = err?.message || 'fetch_error';
    }
  }

  if (!parsed || !Array.isArray(parsed.results)) {
    return {
      kept: [...cachedKept, ...toAudit],
      rejected: cachedRejected,
      auditedByAi: false,
      cacheHits,
      fallbackReason: lastError || 'audit_failed',
    };
  }

  const verdictMap = new Map();
  for (const r of parsed.results) {
    if (!r || !r.id) continue;
    verdictMap.set(String(r.id).trim().toUpperCase(), {
      inScope: r.inScope !== false,
      reason: String(r.reason || ''),
    });
  }

  const cacheToSave = [];
  const aiKept = [];
  const aiRejected = [];

  for (const q of toAudit) {
    const qId = String(q.id || '').trim().toUpperCase();
    const verdict = verdictMap.get(qId);
    if (!verdict) {
      aiKept.push(q);
      continue;
    }
    cacheToSave.push({ id: qId, inScope: verdict.inScope, reason: verdict.reason });
    if (verdict.inScope) {
      aiKept.push(q);
    } else {
      aiRejected.push({ id: qId, reason: verdict.reason || 'Fora do escopo da aula (IA)', source: 'ai' });
    }
  }

  saveAuditCacheEntries(resolvedScopeKey, cacheToSave);

  return {
    kept: [...cachedKept, ...aiKept],
    rejected: [...cachedRejected, ...aiRejected],
    auditedByAi: true,
    cacheHits,
  };
}
