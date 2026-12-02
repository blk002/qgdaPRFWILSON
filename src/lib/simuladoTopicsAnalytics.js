import { normalizeCourseLookupKey } from './courseIndexParser.js';

export function normalizeSimuladoSubjectLabel(rawName = '') {
  const s = String(rawName || '').trim();
  if (!s) return 'Geral';
  const norm = normalizeCourseLookupKey(s);
  if (/(?:codigo de transito brasileiro|\bctb\b|9\.?503)/.test(norm)) {
    return 'Código de Trânsito Brasileiro (CTB)';
  }
  if (/resoluc(?:ao|oes).*contran/.test(norm)) {
    return 'Resoluções do CONTRAN';
  }
  if (/lingua portuguesa/.test(norm)) {
    return 'Língua Portuguesa';
  }
  if (/lingua inglesa/.test(norm)) {
    return 'Língua Inglesa';
  }
  if (/lingua espanhola/.test(norm)) {
    return 'Língua Espanhola';
  }
  if (/legislacao penal e processual penal especial|legislacao extravagante|leis especiais/.test(norm)) {
    return 'Legislação Extravagante';
  }
  if (/etica/.test(norm)) {
    return 'Ética e Conduta Profissional';
  }
  if (/geografia|geopolitica/.test(norm)) {
    return 'Geopolítica e Geografia';
  }
  return s.replace(/\s+/g, ' ').trim();
}

export function inferSimuladoBloco(subjectName = '') {
  const norm = normalizeCourseLookupKey(subjectName);
  if (!norm) return 'Bloco I';
  if (/(?:transito|ctb|contran|9503)/.test(norm)) return 'Bloco II';
  if (
    /(?:penal|processual|administrativo|constitucional|direitos humanos|extravagante|leis especiais|legislacao especial|institucional)/.test(
      norm
    )
  ) {
    return 'Bloco III';
  }
  return 'Bloco I';
}

function inferSubjectFamily(rawStr = '') {
  const s = normalizeCourseLookupKey(rawStr);
  if (!s) return '';
  if (/(?:transito|ctb|contran|9503)/.test(s)) return 'transito';
  if (/legislacao institucional/.test(s)) return 'legislacao_institucional';
  if (/(?:legislacao penal e processual penal especial|legislacao especial|legislacao extravagante|leis especiais)/.test(s)) {
    return 'legislacao_especial';
  }
  if (/(?:processo penal|processual penal)/.test(s)) return 'processual_penal';
  if (/direito penal/.test(s)) return 'penal';
  if (/constitucional/.test(s)) return 'constitucional';
  if (/administrativo/.test(s)) return 'administrativo';
  if (/direitos humanos/.test(s)) return 'direitos_humanos';
  if (/(?:portugues|redacao oficial)/.test(s)) return 'portugues';
  if (/(?:informatica|tecnologia da informacao)/.test(s)) return 'informatica';
  if (/(?:raciocinio logico|matematica|estatistica|rlm)/.test(s)) return 'rlm';
  if (/fisica/.test(s)) return 'fisica';
  if (/etica/.test(s)) return 'etica';
  if (/(?:geografia|geopolitica)/.test(s)) return 'geopolitica';
  if (/ingles/.test(s)) return 'ingles';
  if (/espanhol/.test(s)) return 'espanhol';
  return s;
}

function emptyAssurance() {
  return { rH: 0, rE: 0, dH: 0, dE: 0, kH: 0, kE: 0, b: 0 };
}

function mergeAssurance(target, src) {
  if (!src || typeof src !== 'object') return;
  target.rH += Number(src.rH) || 0;
  target.rE += Number(src.rE) || 0;
  target.dH += Number(src.dH) || 0;
  target.dE += Number(src.dE) || 0;
  target.kH += Number(src.kH) || 0;
  target.kE += Number(src.kE) || 0;
  target.b += Number(src.b) || 0;
}

export function isFullSimuladoRecord(ex) {
  if (!ex || typeof ex !== 'object') return false;
  if (ex.examType === 'mini') return false;
  if (/\bmini\b/i.test(String(ex.title || ''))) return false;
  const qCount = Number(ex.numberQuestions);
  if (Number.isFinite(qCount) && qCount > 0 && qCount <= 60) return false;
  return true;
}

export function getExamListFromIntel(
  intel,
  { teamIds = [], examType = 'all', resolvedFilter = 'all' } = {}
) {
  const examsObj = intel?.exams && typeof intel.exams === 'object' ? intel.exams : {};
  const teamSet =
    Array.isArray(teamIds) && teamIds.length > 0
      ? new Set(teamIds.map(Number).filter(Number.isFinite))
      : null;

  return Object.values(examsObj)
    .filter((ex) => {
      if (!isFullSimuladoRecord(ex)) return false;
      if (teamSet && !teamSet.has(Number(ex.teamId))) return false;
      if (examType === 'mini') return false;
      if (resolvedFilter === 'resolved' && !ex.resolved) return false;
      if (resolvedFilter === 'unresolved' && ex.resolved) return false;
      return true;
    })
    .sort((a, b) => {
      if (Boolean(a.resolved) !== Boolean(b.resolved)) return a.resolved ? -1 : 1;
      const dA = String(a.resolvedAt || a.releasedAt || '');
      const dB = String(b.resolvedAt || b.releasedAt || '');
      return dB.localeCompare(dA) || Number(b.examId || 0) - Number(a.examId || 0);
    });
}

function normalizeMacroTopicKey(subjectName, topicName) {
  const fam = inferSubjectFamily(subjectName) || normalizeCourseLookupKey(subjectName);
  const tNorm = normalizeCourseLookupKey(topicName)
    .replace(/\(\s*lei\s*n[°ºo.]*\s*[\d./-]+\s*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${fam}::${tNorm}`;
}

const TOKEN_STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'para', 'com', 'sem', 'sobre', 'entre',
  'que', 'uma', 'nao', 'por', 'pela', 'pelo', 'nos', 'nas', 'aos', 'como',
  'capitulo', 'secao', 'titulo', 'disposicoes', 'lei', 'decreto', 'resolucao',
  'contran', 'codigo', 'direito', 'nocoes', 'geral', 'gerais', 'aspectos',
]);

function extractTopicTokens(str = '') {
  return normalizeCourseLookupKey(str)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !TOKEN_STOPWORDS.has(w));
}

function buildQgCrossRefIndexes(caveiraQuestions = [], subjects = {}) {
  const questionsByFamily = new Map();
  (Array.isArray(caveiraQuestions) ? caveiraQuestions : []).forEach((q) => {
    if (!q || typeof q !== 'object') return;
    const fam = inferSubjectFamily(q.canonicalSubject || q.subject || '');
    if (!fam) return;
    if (!questionsByFamily.has(fam)) questionsByFamily.set(fam, []);
    questionsByFamily.get(fam).push({
      hit: Boolean(q.hit),
      topicNorm: normalizeCourseLookupKey(q.topic || ''),
      tokens: new Set(extractTopicTokens(q.topic || '')),
    });
  });

  const editalByFamily = new Map();
  Object.values(subjects || {}).forEach((sub) => {
    if (!sub || typeof sub !== 'object') return;
    const fam = inferSubjectFamily(sub.name || '');
    if (!fam) return;
    if (!editalByFamily.has(fam)) editalByFamily.set(fam, []);
    (Array.isArray(sub.topics) ? sub.topics : []).forEach((t) => {
      if (!t || !t.name) return;
      const tot = Number(t.total) || 0;
      const comp = Math.min(tot, Number(t.completed) || 0);
      editalByFamily.get(fam).push({
        name: String(t.name).trim(),
        completed: comp,
        total: tot,
        pct: tot > 0 ? Math.round((comp / tot) * 100) : 0,
        topicNorm: normalizeCourseLookupKey(t.name),
        tokens: new Set(extractTopicTokens(t.name)),
      });
    });
  });

  return { questionsByFamily, editalByFamily };
}

function findQgBankStats(subjectName, topicName, subtopicNames, indexes) {
  const fam = inferSubjectFamily(subjectName);
  const candidates = indexes.questionsByFamily.get(fam) || [];
  if (candidates.length === 0) return null;

  const macroNorm = normalizeCourseLookupKey(topicName);
  const queryTokens = new Set(extractTopicTokens(topicName));
  (subtopicNames || []).forEach((sn) => {
    extractTopicTokens(sn).forEach((tk) => queryTokens.add(tk));
  });
  if (queryTokens.size === 0 && !macroNorm) return null;

  let total = 0;
  let hits = 0;
  candidates.forEach((q) => {
    const direct =
      macroNorm &&
      q.topicNorm &&
      (q.topicNorm.includes(macroNorm) || macroNorm.includes(q.topicNorm));
    let tokenOverlap = 0;
    if (!direct && q.tokens.size > 0) {
      queryTokens.forEach((tk) => {
        if (q.tokens.has(tk)) tokenOverlap += 1;
      });
    }
    const minNeeded = queryTokens.size >= 3 ? 2 : 1;
    if (direct || tokenOverlap >= minNeeded) {
      total += 1;
      if (q.hit) hits += 1;
    }
  });

  if (total === 0) return null;
  const errors = total - hits;
  return {
    total,
    hits,
    errors,
    pct: Math.round((hits / total) * 100),
  };
}

function findEditalProgress(subjectName, topicName, indexes) {
  const fam = inferSubjectFamily(subjectName);
  const candidates = indexes.editalByFamily.get(fam) || [];
  if (candidates.length === 0) return null;

  const macroNorm = normalizeCourseLookupKey(topicName);
  const queryTokens = new Set(extractTopicTokens(topicName));
  let best = null;
  let bestScore = 0;

  candidates.forEach((ed) => {
    if (macroNorm && ed.topicNorm && (ed.topicNorm.includes(macroNorm) || macroNorm.includes(ed.topicNorm))) {
      const sc = 100;
      if (sc > bestScore) {
        bestScore = sc;
        best = ed;
      }
      return;
    }
    let overlap = 0;
    queryTokens.forEach((tk) => {
      if (ed.tokens.has(tk)) overlap += 1;
    });
    const minNeeded = queryTokens.size >= 3 ? 2 : 1;
    if (overlap >= minNeeded && overlap > bestScore) {
      bestScore = overlap;
      best = ed;
    }
  });

  if (!best) return null;
  return {
    matchedTopicName: best.name,
    completed: best.completed,
    total: best.total,
    pct: best.pct,
  };
}

function classifyTacticalStatus({ resolvedQuestions, pct, liquida, blindSpotErrors, fragileHits, hits }) {
  if (resolvedQuestions <= 0) return 'nao_testado';
  if (blindSpotErrors >= 2 || (blindSpotErrors >= 1 && pct < 75)) return 'ponto_cego';
  if (pct < 60 || liquida <= 0) return 'critico';
  if (pct < 80 || (hits > 0 && fragileHits >= Math.ceil(hits * 0.5))) return 'fragil';
  return 'dominado';
}

const GENERIC_LEAF_NAMES = new Set([
  'conceito',
  'conceitos',
  'definicao',
  'nocoes gerais',
  'graficos',
  'introducao',
  'classificacao',
  'exemplos',
  'regras gerais',
  'disposicoes gerais',
  'caracteristicas',
  'especies',
  'aplicacao',
  'principios gerais',
  'aspectos gerais',
]);

const BROAD_CONTAINER_SEGMENTS = new Set([
  'cinematica',
  'dinamica',
  'estatica',
  'impulso, quantidade de movimento e colisoes',
  'trabalho mecanico, potencia e energias',
  'periodo',
  'oracao',
  'termos da oracao',
  'sintaxe do periodo',
  'tipos de forcas e aplicacoes nas leis de newton',
  'movimentos verticais e horizontais no vacuo',
]);

function splitPathParts(pathStr = '') {
  return String(pathStr || '')
    .split(/\s*->\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function formatSubtopicDisplayName(pathStr = '', leafName = '') {
  const cleanLeaf = String(leafName || '').trim();
  const normLeaf = normalizeCourseLookupKey(cleanLeaf);
  if (!GENERIC_LEAF_NAMES.has(normLeaf)) return cleanLeaf;
  const parts = splitPathParts(pathStr);
  if (parts.length >= 2) {
    const parent = parts[parts.length - 2];
    if (parent && normalizeCourseLookupKey(parent) !== normLeaf) {
      return `${parent} — ${cleanLeaf}`;
    }
  }
  return cleanLeaf;
}

function resolveSubtopicGroupName(pathStr = '', macroName = '', leafName = '') {
  const parts = splitPathParts(pathStr);
  const afterMacro = parts.slice(2);
  if (afterMacro.length === 0) return String(macroName || leafName || '').trim();
  if (afterMacro.length === 1) return afterMacro[0];
  const firstNorm = normalizeCourseLookupKey(afterMacro[0]);
  const secondNorm = normalizeCourseLookupKey(afterMacro[1]);
  if (BROAD_CONTAINER_SEGMENTS.has(firstNorm) && !GENERIC_LEAF_NAMES.has(secondNorm)) {
    return afterMacro[1];
  }
  return afterMacro[0];
}

function decodeExamSubtopics(ex, subtopicCatalog = {}) {
  if (!ex || typeof ex !== 'object') return [];
  if (Array.isArray(ex.subtopicTuples) && ex.subtopicTuples.length > 0) {
    return ex.subtopicTuples
      .map((tp) => {
        if (!Array.isArray(tp) || tp.length < 2) return null;
        const subKey = String(tp[0]);
        const meta = Array.isArray(subtopicCatalog?.[subKey]) ? subtopicCatalog[subKey] : null;
        if (!meta || !meta[2]) return null;
        const total = Number(tp[1]) || 0;
        const hits = Number(tp[2]) || 0;
        const errors = Number(tp[3]) || 0;
        const blank = Number(tp[4]) || 0;
        const assurance = {
          rH: Number(tp[5]) || 0,
          rE: Number(tp[6]) || 0,
          dH: Number(tp[7]) || 0,
          dE: Number(tp[8]) || 0,
          kH: Number(tp[9]) || 0,
          kE: Number(tp[10]) || 0,
          b: blank,
        };
        const subNumId = /^\d+$/.test(subKey) ? Number(subKey) : 0;
        return {
          subtopicId: subNumId,
          parentTopicId: 0,
          subjectName: String(meta[0] || '').trim(),
          parentTopicName: String(meta[1] || '').trim(),
          name: String(meta[2] || '').trim(),
          path: String(meta[3] || '').trim(),
          total,
          hits,
          errors,
          blank,
          canceled: 0,
          assurance,
        };
      })
      .filter(Boolean);
  }
  if (Array.isArray(ex.subtopics)) return ex.subtopics;
  return [];
}

export function aggregateSimuladoTopics(
  intel,
  {
    teamIds = [],
    examType = 'all',
    resolvedFilter = 'all',
    blockFilter = 'all',
    subjectFilter = 'all',
    search = '',
    caveiraQuestions = [],
    subjects = {},
  } = {}
) {
  const allExamsInScope = getExamListFromIntel(intel, { teamIds, examType, resolvedFilter });
  const totalExamsInScope = allExamsInScope.length;
  const resolvedExamsList = allExamsInScope.filter((e) => e.resolved);
  const unresolvedExamsList = allExamsInScope.filter((e) => !e.resolved);
  const subtopicCatalog = intel?.subtopicCatalog && typeof intel.subtopicCatalog === 'object' ? intel.subtopicCatalog : {};

  const macroMap = new Map();
  const subjectsMap = new Map();
  const globalAssuranceRaw = emptyAssurance();
  let totalQuestionsIndexed = 0;

  allExamsInScope.forEach((ex) => {
    if (ex.resolved && ex.assuranceSummary) {
      mergeAssurance(globalAssuranceRaw, ex.assuranceSummary);
    }

    const examSubtopics = decodeExamSubtopics(ex, subtopicCatalog);
    const hasExamSubtopics = examSubtopics.length > 0;
    const subtopicsByParent = new Map();
    if (hasExamSubtopics) {
      examSubtopics.forEach((st) => {
        if (!st || !st.name) return;
        const pKey = Number(st.parentTopicId) > 0
          ? `id:${st.parentTopicId}`
          : `nm:${normalizeCourseLookupKey(st.parentTopicName || '')}`;
        if (!subtopicsByParent.has(pKey)) subtopicsByParent.set(pKey, []);
        subtopicsByParent.get(pKey).push(st);
      });
    }

    (Array.isArray(ex.topics) ? ex.topics : []).forEach((t) => {
      if (!t || !t.name) return;
      const subjectLabel = normalizeSimuladoSubjectLabel(t.subjectName);
      const bloco = t.bloco || inferSimuladoBloco(subjectLabel);
      const macroKey = normalizeMacroTopicKey(subjectLabel, t.name);

      subjectsMap.set(subjectLabel, { name: subjectLabel, bloco });

      if (!macroMap.has(macroKey)) {
        macroMap.set(macroKey, {
          key: macroKey,
          name: String(t.name).trim(),
          subjectName: subjectLabel,
          bloco,
          examIds: new Set(),
          resolvedExamIds: new Set(),
          unresolvedExamIds: new Set(),
          examsMissingSubtopics: 0,
          totalQuestionsAll: 0,
          resolvedQuestions: 0,
          hits: 0,
          errors: 0,
          blank: 0,
          canceled: 0,
          othersWeightedSum: 0,
          othersWeightTotal: 0,
          assurance: emptyAssurance(),
          examAppearances: [],
          subtopicMap: new Map(),
        });
      }

      const acc = macroMap.get(macroKey);
      const qTotal = Number(t.total) || 0;
      totalQuestionsIndexed += qTotal;
      acc.examIds.add(ex.examId);
      acc.totalQuestionsAll += qTotal;
      if (!hasExamSubtopics) {
        acc.examsMissingSubtopics += 1;
      }

      if (ex.resolved) {
        acc.resolvedExamIds.add(ex.examId);
        acc.resolvedQuestions += qTotal;
        acc.hits += Number(t.hits) || 0;
        acc.errors += Number(t.errors) || 0;
        acc.blank += Number(t.blank) || 0;
        acc.canceled += Number(t.canceled) || 0;
        if (t.othersPct !== undefined && t.othersPct !== null && Number.isFinite(Number(t.othersPct)) && qTotal > 0) {
          acc.othersWeightedSum += Number(t.othersPct) * qTotal;
          acc.othersWeightTotal += qTotal;
        }
        mergeAssurance(acc.assurance, t.assurance);
      } else {
        acc.unresolvedExamIds.add(ex.examId);
      }

      acc.examAppearances.push({
        examId: ex.examId,
        teamId: ex.teamId,
        teamName: ex.teamName,
        title: ex.title,
        examType: ex.examType,
        resolved: Boolean(ex.resolved),
        resolvedAt: ex.resolvedAt,
        releasedAt: ex.releasedAt,
        total: qTotal,
        hits: ex.resolved ? Number(t.hits) || 0 : null,
        errors: ex.resolved ? Number(t.errors) || 0 : null,
        blank: ex.resolved ? Number(t.blank) || 0 : null,
        liquida: ex.resolved ? (t.liquida !== undefined ? Number(t.liquida) : (Number(t.hits) || 0) - (Number(t.errors) || 0)) : null,
        pct: ex.resolved ? Number(t.pct) || 0 : null,
      });

      if (hasExamSubtopics) {
        const matchedSubs = [
          ...(Number(t.topicId) > 0 ? subtopicsByParent.get(`id:${t.topicId}`) || [] : []),
          ...(subtopicsByParent.get(`nm:${normalizeCourseLookupKey(t.name)}`) || []),
        ];
        const seenSubObj = new Set();
        matchedSubs.forEach((st) => {
          if (seenSubObj.has(st)) return;
          seenSubObj.add(st);
          const fullPath = String(st.path || `${subjectLabel} -> ${t.name} -> ${st.name}`).trim();
          const sKey = normalizeCourseLookupKey(fullPath);
          if (!acc.subtopicMap.has(sKey)) {
            acc.subtopicMap.set(sKey, {
              key: sKey,
              subtopicId: Number(st.subtopicId) || 0,
              name: st.name,
              displayName: formatSubtopicDisplayName(fullPath, st.name),
              path: fullPath,
              examIds: new Set(),
              total: 0,
              resolvedTotal: 0,
              hits: 0,
              errors: 0,
              blank: 0,
              canceled: 0,
              assurance: emptyAssurance(),
            });
          }
          const subAcc = acc.subtopicMap.get(sKey);
          const subTotal = Number(st.total) || 0;
          subAcc.examIds.add(ex.examId);
          subAcc.total += subTotal;
          if (ex.resolved) {
            subAcc.resolvedTotal += subTotal;
            subAcc.hits += Number(st.hits) || 0;
            subAcc.errors += Number(st.errors) || 0;
            subAcc.blank += Number(st.blank) || 0;
            subAcc.canceled += Number(st.canceled) || 0;
            mergeAssurance(subAcc.assurance, st.assurance);
          }
        });
      }
    });
  });

  const qgIndexes = buildQgCrossRefIndexes(caveiraQuestions, subjects);

  const allTopics = Array.from(macroMap.values()).map((acc) => {
    const examsCount = acc.examIds.size;
    const resolvedExamsCount = acc.resolvedExamIds.size;
    const unresolvedExamsCount = acc.unresolvedExamIds.size;
    const incidencePct = totalExamsInScope > 0 ? Math.round((examsCount / totalExamsInScope) * 100) : 0;
    const avgQuestionsWhenPresent = examsCount > 0 ? Math.round((acc.totalQuestionsAll / examsCount) * 10) / 10 : 0;

    const liquida = acc.hits - acc.errors;
    const pct = acc.resolvedQuestions > 0 ? Math.round((acc.hits / acc.resolvedQuestions) * 100) : null;
    const netLostPoints = acc.resolvedQuestions > 0 ? Math.max(0, acc.resolvedQuestions - liquida) : 0;
    const othersAvgPct =
      acc.othersWeightTotal > 0 ? Math.round((acc.othersWeightedSum / acc.othersWeightTotal) * 10) / 10 : null;
    const deltaVsOthers =
      pct !== null && othersAvgPct !== null ? Math.round((pct - othersAvgPct) * 10) / 10 : null;

    const a = acc.assurance;
    const certaintyTotal = a.rH + a.rE;
    const doubtTotal = a.dH + a.dE;
    const kickTotal = a.kH + a.kE;
    const blindSpotErrors = a.rE;
    const fragileHits = a.kH + a.dH;

    const subtopics = Array.from(acc.subtopicMap.values())
      .map((st) => ({
        key: st.key,
        subtopicId: st.subtopicId,
        name: st.name,
        displayName: st.displayName,
        path: st.path,
        examsCount: st.examIds.size,
        total: st.total,
        resolvedTotal: st.resolvedTotal,
        hits: st.hits,
        errors: st.errors,
        blank: st.blank,
        canceled: st.canceled,
        assurance: st.assurance,
        liquida: st.hits - st.errors,
        pct: st.resolvedTotal > 0 ? Math.round((st.hits / st.resolvedTotal) * 100) : null,
        blindSpotErrors: st.assurance.rE,
        fragileHits: st.assurance.kH + st.assurance.dH,
      }))
      .sort((x, y) => y.total - x.total || y.errors - x.errors || x.liquida - y.liquida || x.name.localeCompare(y.name));

    const groupedMap = new Map();
    subtopics.forEach((st) => {
      const groupName = resolveSubtopicGroupName(st.path, acc.name, st.name);
      const gKey = normalizeCourseLookupKey(groupName);
      if (!groupedMap.has(gKey)) {
        groupedMap.set(gKey, {
          key: gKey,
          name: groupName,
          displayName: groupName,
          total: 0,
          resolvedTotal: 0,
          hits: 0,
          errors: 0,
          blank: 0,
          canceled: 0,
          assurance: emptyAssurance(),
          children: [],
        });
      }
      const gAcc = groupedMap.get(gKey);
      gAcc.total += st.total;
      gAcc.resolvedTotal += st.resolvedTotal;
      gAcc.hits += st.hits;
      gAcc.errors += st.errors;
      gAcc.blank += st.blank;
      gAcc.canceled += st.canceled;
      mergeAssurance(gAcc.assurance, st.assurance);
      gAcc.children.push({
        key: st.key,
        name: st.name,
        displayName: st.displayName,
        total: st.total,
        resolvedTotal: st.resolvedTotal,
        hits: st.hits,
        errors: st.errors,
        pct: st.pct,
      });
    });

    const groupedSubtopics = Array.from(groupedMap.values())
      .map((g) => {
        const sortedChildren = [...g.children].sort((x, y) => y.total - x.total || y.errors - x.errors);
        return {
          ...g,
          liquida: g.hits - g.errors,
          pct: g.resolvedTotal > 0 ? Math.round((g.hits / g.resolvedTotal) * 100) : null,
          blindSpotErrors: g.assurance.rE,
          fragileHits: g.assurance.kH + g.assurance.dH,
          children: sortedChildren,
        };
      })
      .sort((x, y) => y.total - x.total || y.errors - x.errors || x.name.localeCompare(y.name));

    const subtopicsCoveredQuestions = subtopics.reduce((sum, s) => sum + s.total, 0);
    const subtopicNames = subtopics.map((s) => s.name);
    const qgBankStats = findQgBankStats(acc.subjectName, acc.name, subtopicNames, qgIndexes);
    const editalProgress = findEditalProgress(acc.subjectName, acc.name, qgIndexes);

    const tacticalStatus = classifyTacticalStatus({
      resolvedQuestions: acc.resolvedQuestions,
      pct,
      liquida,
      blindSpotErrors,
      fragileHits,
      hits: acc.hits,
    });

    // Peso de urgência combinando incidência nos simulados com vulnerabilidade real
    const vulnerability =
      acc.resolvedQuestions > 0
        ? Math.max(0.15, (100 - (pct ?? 0)) / 100 + blindSpotErrors * 0.25 + fragileHits * 0.08)
        : 0.45;
    const priorityScore = Math.round(acc.totalQuestionsAll * (1 + incidencePct / 100) * vulnerability * 10) / 10;

    return {
      key: acc.key,
      name: acc.name,
      subjectName: acc.subjectName,
      bloco: acc.bloco,
      examsCount,
      totalExamsInScope,
      incidencePct,
      totalQuestionsAll: acc.totalQuestionsAll,
      avgQuestionsWhenPresent,
      resolvedExamsCount,
      unresolvedExamsCount,
      examsMissingSubtopics: acc.examsMissingSubtopics,
      subtopicsCoveredQuestions,
      resolvedQuestions: acc.resolvedQuestions,
      hits: acc.hits,
      errors: acc.errors,
      blank: acc.blank,
      canceled: acc.canceled,
      liquida,
      pct,
      netLostPoints,
      othersAvgPct,
      deltaVsOthers,
      assurance: acc.assurance,
      certaintyTotal,
      certaintyPct: certaintyTotal > 0 ? Math.round((a.rH / certaintyTotal) * 100) : null,
      doubtTotal,
      doubtPct: doubtTotal > 0 ? Math.round((a.dH / doubtTotal) * 100) : null,
      kickTotal,
      kickPct: kickTotal > 0 ? Math.round((a.kH / kickTotal) * 100) : null,
      blindSpotErrors,
      fragileHits,
      subtopics,
      groupedSubtopics,
      examAppearances: acc.examAppearances,
      qgBankStats,
      editalProgress,
      tacticalStatus,
      priorityScore,
    };
  });

  // Ranking por incidência (global do escopo antes dos filtros de matéria/busca)
  const byIncidenceAll = [...allTopics].sort(
    (a, b) => b.totalQuestionsAll - a.totalQuestionsAll || b.examsCount - a.examsCount || a.name.localeCompare(b.name)
  );
  byIncidenceAll.forEach((t, idx) => {
    t.incidenceRank = idx + 1;
  });

  // Resumo dos assuntos mais cobrados (top 30 ou >= 2 aparições, o que for mais significativo)
  const topSlice = byIncidenceAll.filter((t, i) => i < 30 || t.examsCount >= 2).slice(0, 40);
  const topTested = topSlice.filter((t) => t.resolvedQuestions > 0);
  const topUntested = topSlice.filter((t) => t.resolvedQuestions === 0);
  const topResolvedQ = topTested.reduce((acc, t) => acc + t.resolvedQuestions, 0);
  const topHits = topTested.reduce((acc, t) => acc + t.hits, 0);
  const topErrors = topTested.reduce((acc, t) => acc + t.errors, 0);
  const topOthersSum = topTested.reduce((acc, t) => acc + (t.othersAvgPct !== null ? t.othersAvgPct * t.resolvedQuestions : 0), 0);
  const topOthersWeight = topTested.reduce((acc, t) => acc + (t.othersAvgPct !== null ? t.resolvedQuestions : 0), 0);
  const topAvgPct = topResolvedQ > 0 ? Math.round((topHits / topResolvedQ) * 100) : null;
  const topOthersAvgPct = topOthersWeight > 0 ? Math.round((topOthersSum / topOthersWeight) * 10) / 10 : null;

  const topTopicsSummary = {
    totalTracked: topSlice.length,
    testedCount: topTested.length,
    untestedCount: topUntested.length,
    resolvedQuestions: topResolvedQ,
    hits: topHits,
    errors: topErrors,
    liquida: topHits - topErrors,
    avgPct: topAvgPct,
    othersAvgPct: topOthersAvgPct,
    deltaVsOthers: topAvgPct !== null && topOthersAvgPct !== null ? Math.round((topAvgPct - topOthersAvgPct) * 10) / 10 : null,
    blindSpotErrors: topSlice.reduce((acc, t) => acc + t.blindSpotErrors, 0),
    blindSpotTopicsCount: topSlice.filter((t) => t.blindSpotErrors > 0).length,
    fragileHits: topSlice.reduce((acc, t) => acc + t.fragileHits, 0),
    netLostPoints: topTested.reduce((acc, t) => acc + t.netLostPoints, 0),
  };

  // Aplicar filtros de exibição (bloco, disciplina, busca)
  const searchNorm = normalizeCourseLookupKey(search);
  const topics = byIncidenceAll.filter((t) => {
    if (blockFilter !== 'all' && t.bloco !== blockFilter) return false;
    if (subjectFilter !== 'all' && t.subjectName !== subjectFilter) return false;
    if (searchNorm) {
      const hay = normalizeCourseLookupKey(
        `${t.name} ${t.subjectName} ${t.subtopics.map((s) => s.name).join(' ')}`
      );
      if (!hay.includes(searchNorm)) return false;
    }
    return true;
  });

  const rTot = globalAssuranceRaw.rH + globalAssuranceRaw.rE;
  const dTot = globalAssuranceRaw.dH + globalAssuranceRaw.dE;
  const kTot = globalAssuranceRaw.kH + globalAssuranceRaw.kE;

  const globalAssurance = {
    right: { total: rTot, hits: globalAssuranceRaw.rH, errors: globalAssuranceRaw.rE, pct: rTot > 0 ? Math.round((globalAssuranceRaw.rH / rTot) * 100) : null },
    doubt: { total: dTot, hits: globalAssuranceRaw.dH, errors: globalAssuranceRaw.dE, pct: dTot > 0 ? Math.round((globalAssuranceRaw.dH / dTot) * 100) : null },
    kick: { total: kTot, hits: globalAssuranceRaw.kH, errors: globalAssuranceRaw.kE, pct: kTot > 0 ? Math.round((globalAssuranceRaw.kH / kTot) * 100) : null },
    blank: globalAssuranceRaw.b,
  };

  const blocoRank = { 'Bloco I': 1, 'Bloco II': 2, 'Bloco III': 3 };
  const availableSubjects = Array.from(subjectsMap.values()).sort(
    (a, b) => (blocoRank[a.bloco] || 9) - (blocoRank[b.bloco] || 9) || a.name.localeCompare(b.name)
  );

  const availableTeams = Array.isArray(intel?.teams) ? intel.teams : [];

  return {
    topics,
    summary: {
      totalExams: totalExamsInScope,
      resolvedExams: resolvedExamsList.length,
      unresolvedExams: unresolvedExamsList.length,
      uniqueMacroTopics: byIncidenceAll.length,
      totalQuestionsIndexed,
      globalAssurance,
      topTopicsSummary,
      availableSubjects,
      availableTeams,
    },
  };
}

export function groupSimuladoTopicsBySubject(topics = []) {
  if (!Array.isArray(topics) || topics.length === 0) return [];
  const bySubject = new Map();

  for (const t of topics) {
    if (!t || !t.subjectName) continue;
    const subKey = String(t.subjectName).trim();
    if (!bySubject.has(subKey)) {
      bySubject.set(subKey, {
        subjectName: subKey,
        bloco: t.bloco || inferSimuladoBloco(subKey),
        topics: [],
        examIds: new Set(),
        totalExamsInScope: Number(t.totalExamsInScope) || 0,
        totalQuestionsAll: 0,
        resolvedQuestions: 0,
        hits: 0,
        errors: 0,
        blank: 0,
        subtopicsCoveredQuestions: 0,
        examsMissingSubtopics: 0,
        exactSubtopicsMap: new Map(),
        groupedSubtopics: [],
      });
    }

    const acc = bySubject.get(subKey);
    acc.topics.push(t);
    acc.totalExamsInScope = Math.max(acc.totalExamsInScope, Number(t.totalExamsInScope) || 0);
    acc.totalQuestionsAll += Number(t.totalQuestionsAll) || 0;
    acc.resolvedQuestions += Number(t.resolvedQuestions) || 0;
    acc.hits += Number(t.hits) || 0;
    acc.errors += Number(t.errors) || 0;
    acc.blank += Number(t.blank) || 0;
    acc.subtopicsCoveredQuestions += Number(t.subtopicsCoveredQuestions) || 0;
    acc.examsMissingSubtopics = Math.max(acc.examsMissingSubtopics, Number(t.examsMissingSubtopics) || 0);

    (Array.isArray(t.examAppearances) ? t.examAppearances : []).forEach((app) => {
      if (app && app.examId !== undefined && app.examId !== null) {
        acc.examIds.add(app.examId);
      }
    });

    (Array.isArray(t.subtopics) ? t.subtopics : []).forEach((st) => {
      if (!st || !st.name) return;
      const stKey = st.key || `${t.key}::${normalizeCourseLookupKey(st.path || st.name)}`;
      if (!acc.exactSubtopicsMap.has(stKey)) {
        acc.exactSubtopicsMap.set(stKey, {
          ...st,
          key: stKey,
          parentTopicName: t.name,
          total: Number(st.total) || 0,
          resolvedTotal: Number(st.resolvedTotal) || 0,
          hits: Number(st.hits) || 0,
          errors: Number(st.errors) || 0,
          blank: Number(st.blank) || 0,
        });
      } else {
        const prevSt = acc.exactSubtopicsMap.get(stKey);
        prevSt.total += Number(st.total) || 0;
        prevSt.resolvedTotal += Number(st.resolvedTotal) || 0;
        prevSt.hits += Number(st.hits) || 0;
        prevSt.errors += Number(st.errors) || 0;
        prevSt.blank += Number(st.blank) || 0;
        prevSt.liquida = prevSt.hits - prevSt.errors;
        prevSt.pct = prevSt.resolvedTotal > 0 ? Math.round((prevSt.hits / prevSt.resolvedTotal) * 100) : null;
      }
    });

    (Array.isArray(t.groupedSubtopics) ? t.groupedSubtopics : []).forEach((g) => {
      if (!g || !g.name) return;
      acc.groupedSubtopics.push({
        ...g,
        key: `${t.key}::${g.key || normalizeCourseLookupKey(g.name)}`,
        parentTopicName: t.name,
      });
    });
  }

  const list = Array.from(bySubject.values()).map((acc) => {
    const sortedTopics = [...acc.topics].sort(
      (a, b) =>
        b.totalQuestionsAll - a.totalQuestionsAll ||
        b.examsCount - a.examsCount ||
        a.name.localeCompare(b.name)
    );
    const exactSubtopics = Array.from(acc.exactSubtopicsMap.values()).sort(
      (a, b) => b.total - a.total || b.errors - a.errors || a.name.localeCompare(b.name)
    );
    const groupedSubtopics = [...acc.groupedSubtopics].sort(
      (a, b) => b.total - a.total || b.errors - a.errors || a.name.localeCompare(b.name)
    );
    const examsCount = acc.examIds.size;
    const incidencePct =
      acc.totalExamsInScope > 0 ? Math.round((examsCount / acc.totalExamsInScope) * 100) : 0;
    const liquida = acc.hits - acc.errors;
    const pct =
      acc.resolvedQuestions > 0 ? Math.round((acc.hits / acc.resolvedQuestions) * 100) : null;

    return {
      subjectName: acc.subjectName,
      bloco: acc.bloco,
      topics: sortedTopics,
      topicsCount: sortedTopics.length,
      examsCount,
      totalExamsInScope: acc.totalExamsInScope,
      incidencePct,
      totalQuestionsAll: acc.totalQuestionsAll,
      resolvedQuestions: acc.resolvedQuestions,
      hits: acc.hits,
      errors: acc.errors,
      blank: acc.blank,
      liquida,
      pct,
      subtopicsCoveredQuestions: acc.subtopicsCoveredQuestions,
      examsMissingSubtopics: acc.examsMissingSubtopics,
      exactSubtopics,
      groupedSubtopics,
      subtopicsCount: exactSubtopics.length,
      groupedSubtopicsCount: groupedSubtopics.length,
    };
  });

  list.sort(
    (a, b) =>
      b.totalQuestionsAll - a.totalQuestionsAll ||
      b.topicsCount - a.topicsCount ||
      a.subjectName.localeCompare(b.subjectName)
  );
  list.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return list;
}
