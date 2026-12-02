// Parser puro de assuntos e subassuntos de Simulados do Projeto Caveira (ES Module)
// Compatível com Background Service Worker da extensão e testes em Node.

function normalizeText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function toArrayValues(val) {
  if (Array.isArray(val)) return val;
  if (val && typeof val === 'object') return Object.values(val);
  return [];
}

export function inferSimuladoBloco(subjectName = '') {
  const norm = normalizeText(subjectName);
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

export function pickPrimaryVariation(questionSubjectsArr, preferredVariationName = 'Inglês', examMeta = null) {
  const list = toArrayValues(questionSubjectsArr).filter((v) => v && typeof v === 'object');
  if (list.length === 0) return null;

  const variations = Array.isArray(examMeta?.variations) ? examMeta.variations : [];
  if (variations.length > 0 && preferredVariationName) {
    const prefNorm = normalizeText(preferredVariationName);
    const prefIdx = variations.findIndex((v) => normalizeText(v).includes(prefNorm));
    if (prefIdx >= 0) {
      const byVarId = list.find((v) => Number(v.variation_id) === prefIdx);
      if (byVarId) return byVarId;
      if (list[prefIdx]) return list[prefIdx];
    }
  }

  const zeroVar = list.find((v) => Number(v.variation_id) === 0);
  return zeroVar || list[0];
}

export function extractTopicsFromQuestionSubjects(examMeta, examDetailJson) {
  const qsRoot = examDetailJson?.question_subjects ?? examMeta?.question_subjects ?? [];
  const primary = pickPrimaryVariation(qsRoot, 'Inglês', examMeta || examDetailJson?.practice_exam);
  if (!primary) return [];

  const subjectNodes = toArrayValues(primary.question_subjects ?? primary.subjects ?? primary);
  const byKey = new Map();

  subjectNodes.forEach((subj) => {
    if (!subj || typeof subj !== 'object') return;
    const subjectId = Number(subj.id) || 0;
    const subjectName = String(subj.name || subj.title || '').trim();
    if (!subjectName) return;
    const bloco = inferSimuladoBloco(subjectName);
    const topicNodes = toArrayValues(subj.topics);

    if (topicNodes.length === 0) {
      const qCount = Number(subj.quantity ?? subj.count ?? subj.total) || 0;
      if (qCount <= 0) return;
      const fallbackTopicId = subjectId || 0;
      const key = `${subjectId}:${fallbackTopicId}:${normalizeText(subjectName)}`;
      const prev = byKey.get(key);
      if (prev) {
        prev.total += qCount;
      } else {
        byKey.set(key, {
          topicId: fallbackTopicId,
          subjectId,
          subjectName,
          bloco,
          name: subjectName,
          total: qCount,
        });
      }
      return;
    }

    topicNodes.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      const topicName = String(t.name || t.title || '').trim();
      const qCount = Number(t.quantity ?? t.count ?? t.total) || 0;
      if (!topicName || qCount <= 0) return;
      const topicId = Number(t.id) || 0;
      const key = topicId > 0 ? `${subjectId}:${topicId}` : `${subjectId}:${normalizeText(topicName)}`;
      const prev = byKey.get(key);
      if (prev) {
        prev.total += qCount;
      } else {
        byKey.set(key, {
          topicId,
          subjectId,
          subjectName,
          bloco,
          name: topicName,
          total: qCount,
        });
      }
    });
  });

  return Array.from(byKey.values());
}

function emptyAssurance() {
  return { rH: 0, rE: 0, dH: 0, dE: 0, kH: 0, kE: 0, b: 0 };
}

function addQuestionToAssurance(acc, q) {
  if (!q || typeof q !== 'object') return;
  if (Number(q.canceled) === 1 || q.canceled === true) return;

  const statusRaw = String(q.status ?? q.last_status ?? '').trim().toUpperCase();
  const assuranceRaw = String(q.assurance ?? q.user_assurance ?? '').trim().toLowerCase();

  if (statusRaw === 'B' || statusRaw === 'BLANK') {
    acc.b += 1;
    return;
  }

  const isHit = statusRaw === 'R' || statusRaw === 'RIGHT' || statusRaw === 'CORRECT';
  const isErr = statusRaw === 'W' || statusRaw === 'WRONG' || statusRaw === 'INCORRECT';
  if (!isHit && !isErr) {
    if (!q.answer && !q.user_answer) acc.b += 1;
    return;
  }

  if (assuranceRaw === 'doubt' || assuranceRaw === 'duvida') {
    if (isHit) acc.dH += 1;
    else acc.dE += 1;
  } else if (assuranceRaw === 'kick' || assuranceRaw === 'chute') {
    if (isHit) acc.kH += 1;
    else acc.kE += 1;
  } else {
    // 'right' (Certeza) ou não informado em questão respondida
    if (isHit) acc.rH += 1;
    else acc.rE += 1;
  }
}

export function buildCompactAssurance(questionsList = []) {
  const acc = emptyAssurance();
  toArrayValues(questionsList).forEach((q) => addQuestionToAssurance(acc, q));
  return acc;
}

function splitPathParts(pathStr = '') {
  return String(pathStr || '')
    .split(/\s*->\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function extractRevisionQuestions(revisionJson) {
  if (!revisionJson || typeof revisionJson !== 'object') return [];
  if (Array.isArray(revisionJson.questions)) return revisionJson.questions;
  if (Array.isArray(revisionJson.questions?.data)) return revisionJson.questions.data;
  if (Array.isArray(revisionJson.data)) return revisionJson.data;
  return [];
}

function resolveExamDateIso(rawDate) {
  const s = String(rawDate || '').trim();
  const iso = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const br = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

function resolveExamType(examMeta, numberQuestions) {
  const typeRaw = String(examMeta?.type || '').toLowerCase();
  if (typeRaw === 'mini') return 'mini';
  if (Number(numberQuestions) > 0 && Number(numberQuestions) <= 45) return 'mini';
  return 'full';
}

export function isFullSimuladoExam(examMeta, numberQuestions = null) {
  if (!examMeta || typeof examMeta !== 'object') return false;
  const typeRaw = String(examMeta.type || '').trim().toLowerCase();
  if (typeRaw === 'mini') return false;
  const title = String(examMeta.title || examMeta.name || '').trim();
  if (/\bmini\b/i.test(title)) return false;
  const qCount = Number(
    numberQuestions ?? examMeta.number_questions ?? examMeta.total_questions ?? examMeta.data?.number_questions
  );
  if (Number.isFinite(qCount) && qCount > 0 && qCount <= 60) return false;
  return true;
}

export function extractResolvedExamPayload({
  teamId,
  teamName = '',
  examMeta = null,
  resolvedEntry = null,
  examDetailJson = null,
  enjoymentJson = null,
  revisionJson = null,
} = {}) {
  const pe = examMeta || resolvedEntry?.practice_exam || examDetailJson?.practice_exam || {};
  const examId = Number(pe?.id || resolvedEntry?.practice_exam_id) || 0;
  const title = String(pe?.title || pe?.name || `Simulado ${examId}`).trim();
  const numberQuestions =
    Number(pe?.number_questions || resolvedEntry?.data?.number_questions || pe?.total_questions) || 0;
  const examType = resolveExamType(pe, numberQuestions);
  const releasedAt = resolveExamDateIso(pe?.date_release_download || pe?.date_release_performance || pe?.created_at);
  const resolvedAt = String(resolvedEntry?.resolved_at || resolvedEntry?.data?.resolved_at || '').trim() || null;
  const resolvedDate = resolveExamDateIso(resolvedAt) || releasedAt;

  const resolvedData = resolvedEntry?.data && typeof resolvedEntry.data === 'object' ? resolvedEntry.data : {};
  const dataQuestions = toArrayValues(resolvedData.questions);
  const enjoyQuestions = toArrayValues(enjoymentJson?.questions);
  const baseQuestions = dataQuestions.length > 0 ? dataQuestions : enjoyQuestions;

  const rawTopics = toArrayValues(resolvedData.topics);
  const enjoyTopics = toArrayValues(enjoymentJson?.topics);
  const rawSubjects = toArrayValues(resolvedData.subjects);
  const enjoySubjects = toArrayValues(enjoymentJson?.subjects);
  const subjectsArr = enjoySubjects.length > 0 ? enjoySubjects : rawSubjects;

  const subjectNameById = new Map();
  subjectsArr.forEach((s) => {
    if (s && s.id && s.name) subjectNameById.set(Number(s.id), String(s.name).trim());
  });
  const qsTopicsFallback = extractTopicsFromQuestionSubjects(pe, examDetailJson);
  qsTopicsFallback.forEach((t) => {
    if (t.subjectId && t.subjectName && !subjectNameById.has(Number(t.subjectId))) {
      subjectNameById.set(Number(t.subjectId), t.subjectName);
    }
  });

  const othersTopicsMap =
    enjoymentJson?.statisticOthers?.topics && typeof enjoymentJson.statisticOthers.topics === 'object'
      ? enjoymentJson.statisticOthers.topics
      : {};
  const othersSubjectsMap =
    enjoymentJson?.statisticOthers?.subjects && typeof enjoymentJson.statisticOthers.subjects === 'object'
      ? enjoymentJson.statisticOthers.subjects
      : {};

  // Indexar questões base por ID e order para cruzar com revision e assurance
  const baseQById = new Map();
  const baseQByOrder = new Map();
  const questionsByTopicId = new Map();
  baseQuestions.forEach((q) => {
    if (!q || typeof q !== 'object') return;
    if (q.id) baseQById.set(Number(q.id), q);
    if (q.order !== undefined) baseQByOrder.set(Number(q.order), q);
    const tid = Number(q.topic_id) || 0;
    if (tid > 0) {
      if (!questionsByTopicId.has(tid)) questionsByTopicId.set(tid, []);
      questionsByTopicId.get(tid).push(q);
    }
  });

  const revQuestions = extractRevisionQuestions(revisionJson);

  // Construir tópicos macro (reconstruindo se vier colapsado em 1 item ou no nível da disciplina, ex.: exam 1037)
  const hasCollapsedSubjectTopics = rawTopics.some(
    (t) => t && (Number(t.id) === Number(t.subject_id) || splitPathParts(t.path).length < 2)
  );
  const shouldUseMiniFallback = (rawTopics.length <= 1 || hasCollapsedSubjectTopics) && revQuestions.length > 0;
  let topics = [];

  if (!shouldUseMiniFallback) {
    const sourceTopics = rawTopics.length > 0 ? rawTopics : enjoyTopics;
    topics = sourceTopics
      .map((t) => {
        if (!t || typeof t !== 'object') return null;
        const topicId = Number(t.id) || 0;
        const pathParts = splitPathParts(t.path);
        const subjectId = Number(t.subject_id) || 0;
        const subjectName =
          subjectNameById.get(subjectId) ||
          (pathParts.length >= 2 ? pathParts[0] : '') ||
          String(t.subject_name || '').trim() ||
          'Geral';
        const name = String(t.name || pathParts[1] || pathParts[0] || '').trim();
        if (!name) return null;

        const hits = Number(t.right ?? t.hits) || 0;
        const errors = Number(t.wrong ?? t.errors) || 0;
        const blank = Number(t.blank) || 0;
        const canceled = Number(t.canceled) || 0;
        const total = Number(t.count ?? t.total) || hits + errors + blank + canceled;
        const liquida = hits - errors;
        const pct = t.enjoyment !== undefined ? Math.round(Number(t.enjoyment)) : total > 0 ? Math.round((hits / total) * 100) : 0;

        const othersRaw = othersTopicsMap[String(topicId)] ?? t.others;
        const othersPct =
          othersRaw !== undefined && othersRaw !== null && Number.isFinite(Number(othersRaw))
            ? Math.round(Number(othersRaw) * 100) / 100
            : null;

        const qList = questionsByTopicId.get(topicId) || [];
        const assurance = buildCompactAssurance(qList);

        return {
          topicId,
          subjectId,
          subjectName,
          bloco: inferSimuladoBloco(subjectName),
          name,
          hits,
          errors,
          blank,
          ...(canceled > 0 ? { canceled } : {}),
          total,
          liquida,
          pct,
          ...(othersPct !== null ? { othersPct } : {}),
          assurance,
        };
      })
      .filter(Boolean);
  } else {
    // Fallback para minis antigos onde data.topics veio colapsado em 1 item
    const qsTopicByKey = new Map();
    qsTopicsFallback.forEach((qt) => {
      qsTopicByKey.set(`${qt.subjectId}:${normalizeText(qt.name)}`, qt);
    });

    const macroMap = new Map();
    revQuestions.forEach((rq) => {
      if (!rq || typeof rq !== 'object') return;
      const baseQ = baseQById.get(Number(rq.id)) || baseQByOrder.get(Number(rq.order)) || null;
      const pathParts = splitPathParts(rq.subtopic?.path);
      const subjectId = Number(baseQ?.subject_id) || 0;
      const subjectName =
        subjectNameById.get(subjectId) ||
        (pathParts.length >= 1 ? pathParts[0] : '') ||
        'Geral';
      const macroName =
        (pathParts.length >= 2 ? pathParts[1] : '') ||
        String(rq.subtopic?.name || '').trim() ||
        subjectName;
      const qsMatch = qsTopicByKey.get(`${subjectId}:${normalizeText(macroName)}`);
      const topicId = Number(baseQ?.topic_id || qsMatch?.topicId || rq.subtopic?.id) || 0;
      const key = topicId > 0 ? `${subjectId}:${topicId}` : `${subjectId}:${normalizeText(macroName)}`;

      if (!macroMap.has(key)) {
        macroMap.set(key, {
          topicId,
          subjectId,
          subjectName,
          bloco: inferSimuladoBloco(subjectName),
          name: macroName,
          hits: 0,
          errors: 0,
          blank: 0,
          canceled: 0,
          total: 0,
          assurance: emptyAssurance(),
        });
      }
      const entry = macroMap.get(key);
      const canceled = Number(rq.canceled ?? baseQ?.canceled) === 1;
      const statusRaw = String(baseQ?.status ?? rq.last_status ?? '').trim().toUpperCase();
      entry.total += 1;
      if (canceled) entry.canceled += 1;
      else if (statusRaw === 'R' || statusRaw === 'RIGHT') entry.hits += 1;
      else if (statusRaw === 'W' || statusRaw === 'WRONG') entry.errors += 1;
      else entry.blank += 1;

      addQuestionToAssurance(entry.assurance, {
        status: statusRaw,
        assurance: baseQ?.assurance ?? rq.user_assurance,
        canceled,
        answer: baseQ?.answer ?? rq.user_answer,
      });
    });

    topics = Array.from(macroMap.values()).map((t) => {
      const liquida = t.hits - t.errors;
      const pct = t.total > 0 ? Math.round((t.hits / t.total) * 100) : 0;
      const othersRaw = othersTopicsMap[String(t.topicId)];
      const othersPct =
        othersRaw !== undefined && othersRaw !== null && Number.isFinite(Number(othersRaw))
          ? Math.round(Number(othersRaw) * 100) / 100
          : null;
      return {
        ...t,
        liquida,
        pct,
        ...(othersPct !== null ? { othersPct } : {}),
      };
    });
  }

  // Fallback final se nem topics nem revision existirem, usa question_subjects sem placar
  if (topics.length === 0 && qsTopicsFallback.length > 0) {
    topics = qsTopicsFallback.map((qt) => ({
      ...qt,
      hits: 0,
      errors: 0,
      blank: 0,
      liquida: 0,
      pct: 0,
      assurance: emptyAssurance(),
    }));
  }

  // Construir subassuntos folha a partir de questions/revision
  const topicLookupByName = new Map();
  topics.forEach((t) => {
    topicLookupByName.set(`${t.subjectId}:${normalizeText(t.name)}`, t.topicId);
    topicLookupByName.set(normalizeText(t.name), t.topicId);
  });

  const subtopicMap = new Map();
  revQuestions.forEach((rq) => {
    if (!rq || !rq.subtopic || !rq.subtopic.name) return;
    const baseQ = baseQById.get(Number(rq.id)) || baseQByOrder.get(Number(rq.order)) || null;
    const pathStr = String(rq.subtopic.path || '').trim();
    const pathParts = splitPathParts(pathStr);
    const subjectId = Number(baseQ?.subject_id) || 0;
    const subjectName = subjectNameById.get(subjectId) || pathParts[0] || 'Geral';
    const macroName = pathParts[1] || rq.subtopic.name;
    const parentTopicId =
      Number(baseQ?.topic_id) ||
      topicLookupByName.get(`${subjectId}:${normalizeText(macroName)}`) ||
      topicLookupByName.get(normalizeText(macroName)) ||
      0;
    const subtopicId = Number(rq.subtopic.id) || 0;
    const subName = String(rq.subtopic.name).trim();
    const fullPath = pathStr || `${subjectName} -> ${macroName} -> ${subName}`;
    const key = subtopicId > 0 ? `id:${subtopicId}` : `path:${normalizeText(fullPath)}`;

    if (!subtopicMap.has(key)) {
      subtopicMap.set(key, {
        subtopicId,
        parentTopicId,
        parentTopicName: macroName,
        subjectId,
        subjectName,
        bloco: inferSimuladoBloco(subjectName),
        name: subName,
        path: fullPath,
        hits: 0,
        errors: 0,
        blank: 0,
        canceled: 0,
        total: 0,
        assurance: emptyAssurance(),
      });
    }
    const subEntry = subtopicMap.get(key);
    const canceled = Number(rq.canceled ?? baseQ?.canceled) === 1;
    const statusRaw = String(baseQ?.status ?? rq.last_status ?? '').trim().toUpperCase();
    subEntry.total += 1;
    if (canceled) subEntry.canceled += 1;
    else if (statusRaw === 'R' || statusRaw === 'RIGHT') subEntry.hits += 1;
    else if (statusRaw === 'W' || statusRaw === 'WRONG') subEntry.errors += 1;
    else subEntry.blank += 1;

    addQuestionToAssurance(subEntry.assurance, {
      status: statusRaw,
      assurance: baseQ?.assurance ?? rq.user_assurance,
      canceled,
      answer: baseQ?.answer ?? rq.user_answer,
    });
  });

  const subtopics = Array.from(subtopicMap.values()).map((st) => ({
    ...st,
    liquida: st.hits - st.errors,
    pct: st.total > 0 ? Math.round((st.hits / st.total) * 100) : 0,
  }));

  const assuranceSummary = buildCompactAssurance(baseQuestions);

  // Totais e blocos para compatibilidade direta com importCaveiraSimulados
  const countByStatus = resolvedData.count_by_status || enjoymentJson?.count_by_status || {};
  const hits = Number(countByStatus.right ?? resolvedData.points_by_status?.right) ||
    topics.reduce((acc, t) => acc + t.hits, 0);
  const errors = Number(countByStatus.wrong ?? resolvedData.points_by_status?.wrong) ||
    topics.reduce((acc, t) => acc + t.errors, 0);
  const blank = Number(countByStatus.blank ?? resolvedData.points_by_status?.blank) ||
    topics.reduce((acc, t) => acc + t.blank, 0);
  const canceled = Number(countByStatus.canceled ?? resolvedData.points_by_status?.canceled) || 0;
  const total = numberQuestions || hits + errors + blank + canceled;
  const scoreRaw =
    resolvedEntry?.score !== undefined && resolvedEntry?.score !== null
      ? Number(resolvedEntry.score)
      : Number(resolvedData.score ?? enjoymentJson?.score);
  const liquida = Number.isFinite(scoreRaw) ? scoreRaw : hits - errors;
  const pct =
    resolvedEntry?.enjoyment !== undefined
      ? Math.round(Number(resolvedEntry.enjoyment))
      : total > 0
        ? Math.round((hits / total) * 100)
        : 0;

  const rawBlocks = toArrayValues(resolvedData.blocks || enjoymentJson?.blocks);
  const blockFields = {};
  rawBlocks.forEach((b) => {
    const bName = normalizeText(b?.name);
    let keyPrefix = '';
    if (/(?:bloco\s*i\b|bloco\s*1\b)/.test(bName)) keyPrefix = 'b1';
    else if (/(?:bloco\s*ii\b|bloco\s*2\b)/.test(bName)) keyPrefix = 'b2';
    else if (/(?:bloco\s*iii\b|bloco\s*3\b)/.test(bName)) keyPrefix = 'b3';
    if (!keyPrefix) return;
    const bH = Number(b?.right ?? b?.hits) || 0;
    const bE = Number(b?.wrong ?? b?.errors) || 0;
    const bScore = b?.score !== undefined ? Number(b.score) : bH - bE;
    blockFields[`${keyPrefix}C`] = bH;
    blockFields[`${keyPrefix}E`] = bE;
    blockFields[`${keyPrefix}Liquida`] = bScore;
  });

  const subjectScores = subjectsArr
    .map((s) => {
      if (!s || !s.name) return null;
      const sId = Number(s.id) || 0;
      const sH = Number(s.right ?? s.hits) || 0;
      const sE = Number(s.wrong ?? s.errors) || 0;
      const sB = Number(s.blank) || 0;
      const sCanc = Number(s.canceled) || 0;
      const sTot = Number(s.count ?? s.total) || sH + sE + sB + sCanc;
      const sLiq = s.score !== undefined ? Number(s.score) : sH - sE;
      const sPct = s.enjoyment !== undefined ? Math.round(Number(s.enjoyment)) : sTot > 0 ? Math.round((sH / sTot) * 100) : 0;
      const sOthersRaw = othersSubjectsMap[String(sId)] ?? s.others;
      const sOthers =
        sOthersRaw !== undefined && sOthersRaw !== null && Number.isFinite(Number(sOthersRaw))
          ? Math.round(Number(sOthersRaw) * 100) / 100
          : undefined;
      return {
        ...(sId > 0 ? { subjectId: sId } : {}),
        name: String(s.name).trim(),
        hits: sH,
        errors: sE,
        blank: sB,
        ...(sCanc > 0 ? { canceled: sCanc } : {}),
        total: sTot,
        liquida: sLiq,
        pct: sPct,
        ...(sOthers !== undefined ? { othersPct: sOthers } : {}),
        bloco: inferSimuladoBloco(s.name),
      };
    })
    .filter(Boolean);

  const examRecord = {
    examId,
    teamId: Number(teamId) || 0,
    teamName: String(teamName || '').trim(),
    title,
    examType,
    numberQuestions: total,
    releasedAt,
    resolved: true,
    resolvedAt,
    score: liquida,
    pct,
    topics,
    subtopics,
    assuranceSummary,
  };

  const simuladoImportItem = {
    caveiraId: `sim_${examId}`,
    title,
    data: resolvedDate,
    dateSource: resolvedAt ? 'attempt' : 'release',
    dataSource: 'api',
    teamId: Number(teamId) || 0,
    teamName: String(teamName || '').trim(),
    examType,
    total,
    hits,
    errors,
    blank,
    ...(canceled > 0 ? { canceled } : {}),
    pct,
    liquida,
    ...blockFields,
    subjectScores,
    topicScores: topics,
    subtopicScores: subtopics,
    assuranceSummary,
    url: teamId && examId ? `https://app.caveira.com/teams/${teamId}/practice-exams/${examId}` : undefined,
  };

  return { examRecord, simuladoImportItem };
}

export function extractUnresolvedExamRecord({ teamId, teamName = '', examMeta = null, examDetailJson = null } = {}) {
  const pe = examMeta || examDetailJson?.practice_exam || {};
  const examId = Number(pe?.id) || 0;
  const title = String(pe?.title || pe?.name || `Simulado ${examId}`).trim();
  const numberQuestions = Number(pe?.number_questions || pe?.total_questions) || 0;
  const examType = resolveExamType(pe, numberQuestions);
  const releasedAt = resolveExamDateIso(pe?.date_release_download || pe?.date_release_performance || pe?.created_at);
  const topics = extractTopicsFromQuestionSubjects(pe, examDetailJson);

  return {
    examId,
    teamId: Number(teamId) || 0,
    teamName: String(teamName || '').trim(),
    title,
    examType,
    numberQuestions,
    releasedAt,
    resolved: false,
    resolvedAt: null,
    score: null,
    pct: null,
    topics,
    subtopics: [],
    assuranceSummary: null,
  };
}

export function extractUnresolvedExamFromQuestions({
  teamId,
  teamName = '',
  examMeta = null,
  questionsJson = null,
  fallbackDetailJson = null,
} = {}) {
  const pe = examMeta || fallbackDetailJson?.practice_exam || {};
  const examId = Number(pe?.id) || 0;
  const title = String(pe?.title || pe?.name || `Simulado ${examId}`).trim();
  const rawQuestions = toArrayValues(questionsJson?.questions ?? questionsJson?.data);
  const validQuestions = rawQuestions.filter(
    (q) => q && typeof q === 'object' && Number(q.canceled) !== 1 && q.canceled !== true && q.subtopic?.name
  );

  if (validQuestions.length === 0) {
    return extractUnresolvedExamRecord({
      teamId,
      teamName,
      examMeta: pe,
      examDetailJson: fallbackDetailJson,
    });
  }

  const numberQuestions = Number(pe?.number_questions || pe?.total_questions) || validQuestions.length;
  const examType = resolveExamType(pe, numberQuestions);
  const releasedAt = resolveExamDateIso(pe?.date_release_download || pe?.date_release_performance || pe?.created_at);

  const macroMap = new Map();
  const subtopicMap = new Map();

  validQuestions.forEach((q) => {
    const pathStr = String(q.subtopic?.path || '').trim();
    const pathParts = splitPathParts(pathStr);
    const subjectName = pathParts[0] || 'Geral';
    const macroName = pathParts[1] || q.subtopic.name || subjectName;
    const bloco = inferSimuladoBloco(subjectName);

    const macroKey = `${normalizeText(subjectName)}::${normalizeText(macroName)}`;
    if (!macroMap.has(macroKey)) {
      macroMap.set(macroKey, {
        topicId: 0,
        subjectId: 0,
        subjectName,
        bloco,
        name: macroName,
        total: 0,
      });
    }
    macroMap.get(macroKey).total += 1;

    const subtopicId = Number(q.subtopic?.id) || 0;
    const subName = String(q.subtopic?.name || '').trim();
    const fullPath = pathStr || `${subjectName} -> ${macroName} -> ${subName}`;
    const subKey = subtopicId > 0 ? `id:${subtopicId}` : `path:${normalizeText(fullPath)}`;
    if (!subtopicMap.has(subKey)) {
      subtopicMap.set(subKey, {
        subtopicId,
        parentTopicId: 0,
        parentTopicName: macroName,
        subjectId: 0,
        subjectName,
        bloco,
        name: subName,
        path: fullPath,
        hits: 0,
        errors: 0,
        blank: 0,
        total: 0,
        liquida: 0,
        pct: null,
      });
    }
    subtopicMap.get(subKey).total += 1;
  });

  return {
    examId,
    teamId: Number(teamId) || 0,
    teamName: String(teamName || '').trim(),
    title,
    examType,
    numberQuestions,
    releasedAt,
    resolved: false,
    resolvedAt: null,
    score: null,
    pct: null,
    topics: Array.from(macroMap.values()),
    subtopics: Array.from(subtopicMap.values()),
    assuranceSummary: null,
  };
}

export function compactExamsWithSubtopicCatalog(examsMap = {}, existingCatalog = {}) {
  const subtopicCatalog =
    existingCatalog && typeof existingCatalog === 'object' ? { ...existingCatalog } : {};
  const exams = {};

  Object.entries(examsMap || {}).forEach(([eid, ex]) => {
    if (!ex || typeof ex !== 'object') return;
    if (Array.isArray(ex.subtopicTuples) && (!Array.isArray(ex.subtopics) || ex.subtopics.length === 0)) {
      const rest = { ...ex };
      delete rest.subtopics;
      exams[String(eid)] = rest;
      return;
    }

    const subList = Array.isArray(ex.subtopics) ? ex.subtopics : [];
    const tuples = [];

    subList.forEach((st) => {
      if (!st || !st.name) return;
      const fullPath = String(st.path || `${st.subjectName || ''} -> ${st.parentTopicName || ''} -> ${st.name}`).trim();
      const subId = Number(st.subtopicId) || 0;
      const subKey = subId > 0 ? String(subId) : `p_${normalizeText(fullPath)}`;

      if (!subtopicCatalog[subKey]) {
        subtopicCatalog[subKey] = [
          String(st.subjectName || '').trim(),
          String(st.parentTopicName || '').trim(),
          String(st.name || '').trim(),
          fullPath,
        ];
      }

      if (ex.resolved) {
        const a = st.assurance || {};
        tuples.push([
          subKey,
          Number(st.total) || 0,
          Number(st.hits) || 0,
          Number(st.errors) || 0,
          Number(st.blank) || 0,
          Number(a.rH) || 0,
          Number(a.rE) || 0,
          Number(a.dH) || 0,
          Number(a.dE) || 0,
          Number(a.kH) || 0,
          Number(a.kE) || 0,
        ]);
      } else {
        tuples.push([subKey, Number(st.total) || 0]);
      }
    });

    const compactExam = { ...ex, subtopicTuples: tuples };
    delete compactExam.subtopics;
    exams[String(eid)] = compactExam;
  });

  return { subtopicCatalog, exams };
}
