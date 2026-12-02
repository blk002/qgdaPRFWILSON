import { getSafeExternalUrl } from './safeUrl.js';

export const DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID = '197';
export const DEFAULT_PORTUGUES_CAVEIRA_URL = 'https://app.caveira.com/courses/197';
export const DEFAULT_PORTUGUES_CAVEIRA_COURSE_NAME = 'Português do Zero';
export const LEGACY_PORTUGUES_INICIANTES_COURSE_IDS = new Set(['93']);
export const DEFAULT_PRF_COURSE_12_ID = '12';
export const DEFAULT_PRF_COURSE_12_MODULE_IDS = {
  rlm: '26',
  informatica: '27',
  fisica: '28',
  transito: '32',
  administrativo: '33',
  legislacao_especial: '37',
  redacao: '367',
};

export function isLegacyPortuguesIniciantesCourse({ courseId = '', url = '', courseName = '' } = {}) {
  const cid = String(extractCourseIdFromUrl(url) || courseId || '').trim();
  if (cid === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID) return false;
  if (cid && LEGACY_PORTUGUES_INICIANTES_COURSE_IDS.has(cid)) return true;
  const cNameNorm = normalizeLessonTitleKey(courseName);
  return Boolean(cNameNorm && /portugues\s+do\s+zero\s+para\s+iniciantes/.test(cNameNorm));
}

export function sanitizeCaveiraCourseIndexMapForPortugues(indexMap) {
  if (!indexMap || typeof indexMap !== 'object') return indexMap;
  let changed = false;
  const next = {};
  for (const [k, entry] of Object.entries(indexMap)) {
    if (
      entry &&
      typeof entry === 'object' &&
      isLegacyPortuguesIniciantesCourse({
        courseId: entry.courseId,
        url: entry.url,
        courseName: entry.courseName,
      })
    ) {
      changed = true;
      continue;
    }
    next[k] = entry;
  }
  return changed ? next : indexMap;
}

export function extractCourseIdFromUrl(url) {
  const match = String(url || '').match(/\/courses\/(\d+)/i);
  return match ? match[1] : '';
}

export function extractModuleIdFromUrl(url) {
  const match = String(url || '').match(/\/modules\/(\d+)/i);
  return match ? match[1] : '';
}

export function isCourseRootUrl(url) {
  const clean = String(url || '').trim().split('#')[0].split('?')[0];
  return /^https?:\/\/[^/]+\/courses\/\d+\/?$/i.test(clean);
}

export function extractVideoIdFromUrl(url) {
  const match = String(url || '').match(/[?&]course_video_id=(\d+)/i);
  return match ? match[1] : '';
}

export function normalizeLessonTitleKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function stripLessonLeadingPrefix(txt) {
  return normalizeLessonTitleKey(
    String(txt || '')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      .replace(/\bconclu[íi]d[oa]s?\b/gi, ' ')
      .replace(/^\s*(?:aula|bloco|parte|cap[ií]tulo|m[oó]dulo)\s*\d+\s*[-–—:|.]*\s*/i, '')
      .replace(/^\s*\d{1,3}\s*[-–—:|.]+\s*/, '')
      .trim()
  );
}

const ROMAN_PART_MAP = {
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
};

/**
 * Extracts the explicit "Parte N" / trailing part number from a lesson title.
 * Never confuses "Aula 02 - ..." with "Parte 2".
 */
export function extractLessonPartTag(txt) {
  const clean = normalizeLessonTitleKey(
    String(txt || '')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      .replace(/\bconclu[íi]d[oa]s?\b/gi, ' ')
  );
  if (!clean) return '';

  const mPartNum = clean.match(/\b(?:parte|pt)\s*0*(\d{1,2})\b/);
  if (mPartNum) return String(Number(mPartNum[1]));

  const mPartRom = clean.match(/\b(?:parte|pt)\s*(viii|vii|vi|iv|v|iii|ii|i)\b/);
  if (mPartRom && ROMAN_PART_MAP[mPartRom[1]]) {
    return ROMAN_PART_MAP[mPartRom[1]];
  }

  const stripped = stripLessonLeadingPrefix(txt);
  if (!stripped) return '';

  if (!/\b(?:art|artigo|lei|decreto|aula|bloco|modulo)\s+\d{1,2}$/.test(stripped)) {
    const mEndNum = stripped.match(/\b0*(\d{1,2})$/);
    if (mEndNum) return String(Number(mEndNum[1]));
  }

  const mEndRom = stripped.match(/\b(viii|vii|vi|iv|v|iii|ii|i)$/);
  if (mEndRom && ROMAN_PART_MAP[mEndRom[1]]) {
    return ROMAN_PART_MAP[mEndRom[1]];
  }

  return '';
}

const stemPtToken = (w) => {
  if (!w || w.length < 5) return w;
  if (/(?:oes|aes|aos)$/.test(w)) return `${w.slice(0, -3)}ao`;
  if (w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
};

export function canonicalizeLessonPhrase(txt) {
  const stripped = stripLessonLeadingPrefix(txt)
    .replace(/\b0+(\d+)\b/g, '$1')
    .trim();
  if (!stripped) return '';
  return stripped
    .split(' ')
    .filter(Boolean)
    .map(stemPtToken)
    .join(' ');
}

const tokenizeLessonTitle = (txt) =>
  String(txt || '')
    .split(' ')
    .map((w) => (/^\d+$/.test(w) ? String(Number(w)) : stemPtToken(w)))
    .filter((w) => w.length >= 3 || /^\d+$/.test(w));

function hasMeaningfulSubstringMatch(a = '', b = '') {
  if (!a || !b) return false;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length < 6 || !longer.includes(shorter)) return false;
  const lenRatio = shorter.length / longer.length;
  if (lenRatio >= 0.65) return true;
  const shorterTokens = shorter.split(' ').filter((w) => w.length >= 3 || /^\d+$/.test(w));
  return shorterTokens.length >= 2 && lenRatio >= 0.55;
}

export function scoreLessonTitleMatch(existingName, incomingTitle) {
  const en = normalizeLessonTitleKey(existingName || '');
  const normTitle = normalizeLessonTitleKey(incomingTitle || '');
  if (!en || !normTitle) return 0;

  const partA = extractLessonPartTag(existingName);
  const partB = extractLessonPartTag(incomingTitle);
  if (partA !== partB) return 0;

  if (en === normTitle) return 100;

  const es = canonicalizeLessonPhrase(existingName);
  const strippedTitle = canonicalizeLessonPhrase(incomingTitle);
  if (strippedTitle && es && es === strippedTitle) return 95;

  const subMatch =
    hasMeaningfulSubstringMatch(es, strippedTitle) ||
    hasMeaningfulSubstringMatch(en, normTitle);
  if (subMatch) return 80;

  const lesTokens = tokenizeLessonTitle(strippedTitle || normTitle);
  const exTokensList = tokenizeLessonTitle(es || en);
  if (lesTokens.length >= 2 && exTokensList.length >= 2) {
    const exSet = new Set(exTokensList);
    const overlap = lesTokens.filter((t) => exSet.has(t)).length;
    const ratio = overlap / Math.max(lesTokens.length, exTokensList.length);
    if (ratio >= 0.65) return Math.round(ratio * 75);
  }

  return 0;
}

export function inferSubjectFamilyKey(rawStr = '') {
  const s = normalizeLessonTitleKey(rawStr);
  if (!s) return '';
  if (/\b(?:transito|ctb|contran|9503)\b/.test(s)) return 'transito';
  if (/\b(?:processo penal|processual penal|cpp|inquerito policial|prisao)\b/.test(s)) return 'processual_penal';
  if (/\b(?:direito penal|codigo penal|teoria do crime|crimes contra)\b/.test(s)) return 'penal';
  if (/\b(?:constitucional|constituicao federal)\b/.test(s)) return 'constitucional';
  if (/\b(?:administrativo|administracao publica|improbidade|licitac|poderes administrativos|atos administrativos)\b/.test(s)) {
    return 'administrativo';
  }
  if (/\b(?:direitos humanos|pacto de san jose|dudh)\b/.test(s)) return 'direitos_humanos';
  if (/\b(?:legislacao especial|legislacao extravagante|leis especiais|eca|desarmamento|drogas|abuso de autoridade|maria da penha|tortura)\b/.test(s)) {
    return 'legislacao_especial';
  }
  if (/\b(?:portugues|lingua portuguesa|gramatica|sintaxe|morfologia|interpretacao de texto|redacao oficial|crase|regencia|concordancia)\b/.test(s)) {
    return 'portugues';
  }
  if (/\b(?:informatica|computador|redes|seguranca da informacao|linux|windows|malware|nuvem|internet)\b/.test(s)) {
    return 'informatica';
  }
  if (/\b(?:raciocinio logico|rlm|matematica|logica|probabilidade|combinatoria)\b/.test(s)) return 'rlm';
  if (/\b(?:fisica|cinematica|dinamica|energia mecanica|colisoes)\b/.test(s)) return 'fisica';
  if (/\b(?:etica|1171|cidadania)\b/.test(s)) return 'etica';
  if (/\b(?:geopolitica|geografia)\b/.test(s)) return 'geopolitica';
  if (/\b(?:redacao|discursiva)\b/.test(s)) return 'redacao';
  return '';
}

const CONTEXT_STOP_WORDS = new Set([
  'para', 'como', 'sobre', 'entre', 'com', 'sem', 'das', 'dos', 'nas', 'nos',
  'aula', 'aulas', 'parte', 'modulo', 'curso', 'nocoes', 'direito', 'geral',
  'lingua', 'portuguesa', 'portugues', 'iniciante', 'basico',
]);

function extractDistinctContextTokens(text, subjectName = '') {
  const subTokens = new Set(normalizeLessonTitleKey(subjectName).split(' ').filter((w) => w.length >= 3));
  return Array.from(
    new Set(
      normalizeLessonTitleKey(text)
        .split(' ')
        .filter((w) => w.length >= 4 && !CONTEXT_STOP_WORDS.has(w) && !subTokens.has(w))
    )
  );
}

export function findRecoveredModuleUrlForSubject({
  boundCourseId = '',
  subFamily = '',
  topic = null,
  subject = null,
  caveiraCourseIndexMap = {},
} = {}) {
  const cid = String(boundCourseId || '').trim();
  if (!cid || cid === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID) return '';

  const buildModuleUrl = (modId) =>
    modId ? `https://app.caveira.com/courses/${cid}/modules/${modId}/playground` : '';

  const inspectUrl = (rawUrl) => {
    const uCid = extractCourseIdFromUrl(rawUrl);
    const uMod = extractModuleIdFromUrl(rawUrl);
    if (uCid === cid && uMod) return buildModuleUrl(uMod);
    return '';
  };

  if (topic) {
    const fromTopic = inspectUrl(topic.caveiraModuleUrl);
    if (fromTopic) return fromTopic;
    for (const l of topic.lessons || []) {
      const fromL = inspectUrl(l?.caveiraUrl || l?.url);
      if (fromL) return fromL;
    }
  }

  if (subject) {
    const fromSub = inspectUrl(subject.caveiraModuleUrl);
    if (fromSub) return fromSub;
    for (const t of subject.topics || []) {
      const fromT = inspectUrl(t?.caveiraModuleUrl);
      if (fromT) return fromT;
      for (const l of t?.lessons || []) {
        const fromL = inspectUrl(l?.caveiraUrl || l?.url);
        if (fromL) return fromL;
      }
    }
  }

  if (subFamily && caveiraCourseIndexMap && typeof caveiraCourseIndexMap === 'object') {
    for (const entry of Object.values(caveiraCourseIndexMap)) {
      if (!entry || !entry.url) continue;
      const eCid = String(extractCourseIdFromUrl(entry.url) || entry.courseId || '');
      if (eCid !== cid) continue;
      const eMod = extractModuleIdFromUrl(entry.url);
      if (!eMod) continue;
      const eFamily = inferSubjectFamilyKey(`${entry.subject || ''} ${entry.moduleName || ''} ${entry.title || entry.lessonTitle || ''}`);
      if (eFamily && eFamily === subFamily) {
        return buildModuleUrl(eMod);
      }
    }
  }

  if (cid === DEFAULT_PRF_COURSE_12_ID && subFamily && DEFAULT_PRF_COURSE_12_MODULE_IDS[subFamily]) {
    return buildModuleUrl(DEFAULT_PRF_COURSE_12_MODULE_IDS[subFamily]);
  }

  return '';
}

/**
 * Resolves the exact Caveira URL for a lesson without ever falling back to
 * an unrelated course (e.g., PRF course) when the lesson belongs to an isolated course.
 */
export function resolveCaveiraLessonHref({
  lessonEntry = null,
  lessonName = '',
  topic = null,
  subject = null,
  caveiraCourseIndexMap = {},
} = {}) {
  const topicCourseId = String(extractCourseIdFromUrl(topic?.caveiraModuleUrl) || topic?.caveiraCourseId || '');
  const subjectCourseId = String(extractCourseIdFromUrl(subject?.caveiraModuleUrl) || subject?.caveiraCourseId || '');
  const isPortuguesRootSubject = Boolean(
    inferSubjectFamilyKey(subject?.name || '') === 'portugues' &&
    subjectCourseId === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID
  );
  const topicLooksLikeStandaloneCourse = Boolean(
    !isPortuguesRootSubject &&
    topic?.name &&
    /\b(?:iniciantes?|nivelamento|curso\s+isolado|isolado|extensivo|intensivo|combo)\b/i.test(
      normalizeLessonTitleKey(topic.name)
    ) &&
    !normalizeLessonTitleKey(subject?.caveiraCourseName || '').includes(
      normalizeLessonTitleKey(topic.name).match(/\b(?:iniciantes?|nivelamento|curso\s+isolado|isolado|extensivo|intensivo|combo)\b/i)?.[0] || ''
    )
  );
  const boundCourseId = topicCourseId || (topicLooksLikeStandaloneCourse ? '' : subjectCourseId);
  const courseHintName = String(topic?.caveiraCourseName || subject?.caveiraCourseName || '').trim();

  // 1. Direct URL stored on the lesson itself (reject if bound to another course or generic /modules/X without video id when Português 197 root is preferred)
  const directEntryUrl = String(lessonEntry?.caveiraUrl || lessonEntry?.url || '').trim();
  const topicOrSubjectRootBound = Boolean(
    boundCourseId === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID &&
    (isCourseRootUrl(topic?.caveiraModuleUrl) ||
      (!topic?.caveiraModuleUrl && isCourseRootUrl(subject?.caveiraModuleUrl)))
  );
  let chosenUrl = '';
  if (directEntryUrl) {
    const directCourseId = extractCourseIdFromUrl(directEntryUrl);
    const matchesBoundCourse = !boundCourseId || !directCourseId || directCourseId === boundCourseId;
    const isGenericModuleLink = Boolean(extractModuleIdFromUrl(directEntryUrl) && !extractVideoIdFromUrl(directEntryUrl));
    if (matchesBoundCourse && !(isGenericModuleLink && topicOrSubjectRootBound)) {
      chosenUrl = directEntryUrl;
    }
  }

  // 2. Contextual lookup in caveiraCourseIndexMap
  if (!chosenUrl && lessonName) {
    const subFamily = inferSubjectFamilyKey(subject?.name || '');
    const contextText = `${topic?.name || ''} ${courseHintName}`.trim();
    const distinctCtxTokens = extractDistinctContextTokens(contextText, subject?.name || '');

    let bestEntry = null;
    let bestRank = 0;

    Object.values(caveiraCourseIndexMap || {}).forEach((entry) => {
      if (!entry || !entry.url) return;
      const entryTitle = entry.title || entry.lessonTitle || '';
      const titleScore = scoreLessonTitleMatch(lessonName, entryTitle);
      if (titleScore < 80) return;

      const entryCourseId = String(extractCourseIdFromUrl(entry.url) || entry.courseId || '');
      if (boundCourseId && entryCourseId && entryCourseId !== boundCourseId) return;

      if (
        subFamily === 'portugues' &&
        isLegacyPortuguesIniciantesCourse({
          courseId: entryCourseId,
          url: entry.url,
          courseName: entry.courseName,
        })
      ) {
        return;
      }

      const entryIsGenericModuleLink = Boolean(
        extractModuleIdFromUrl(entry.url) && !extractVideoIdFromUrl(entry.url)
      );
      if (entryIsGenericModuleLink && topicOrSubjectRootBound) return;

      const entryHeader = `${entry.subject || ''} ${entry.moduleName || ''} ${entry.courseName || ''}`;
      const entryFamily = inferSubjectFamilyKey(entryHeader);
      if (subFamily && entryFamily && subFamily !== entryFamily) return;

      const entryHeaderNorm = normalizeLessonTitleKey(entryHeader);
      const sameBoundCourse = Boolean(boundCourseId && entryCourseId && entryCourseId === boundCourseId);
      let contextBonus = 0;
      if (distinctCtxTokens.length > 0) {
        const matchedCtx = distinctCtxTokens.filter((tok) => entryHeaderNorm.includes(tok)).length;
        if (matchedCtx > 0) {
          contextBonus = 50 + matchedCtx * 10;
        } else if (entryHeaderNorm && (!sameBoundCourse || topicLooksLikeStandaloneCourse)) {
          // Entry explicitly belongs to another course/module (e.g. PRF instead of "Iniciantes")
          contextBonus = -45;
        }
      }

      const finalScore = titleScore + contextBonus;
      if (finalScore < 80) return;

      const hasVideo = extractVideoIdFromUrl(entry.url) ? 1000 : 0;
      const rank = finalScore * 10000 + hasVideo + Math.min(999, Math.floor((Number(entry.updatedAt) || 0) / 1e10));
      if (rank > bestRank) {
        bestRank = rank;
        bestEntry = entry;
      }
    });

    if (bestEntry?.url) {
      chosenUrl = bestEntry.url;
    }
  }

  // 3. Topic-level Caveira binding
  if (!chosenUrl) {
    if (topic?.caveiraModuleUrl) {
      chosenUrl = topic.caveiraModuleUrl;
    } else if (topic?.caveiraCourseId) {
      chosenUrl = `https://app.caveira.com/courses/${topic.caveiraCourseId}`;
    }
  }

  // 4. Subject-level Caveira binding (skip if topic explicitly names a standalone track/course like "Iniciantes")
  if (!chosenUrl && !topicLooksLikeStandaloneCourse) {
    if (subject?.caveiraModuleUrl) {
      chosenUrl = subject.caveiraModuleUrl;
    } else if (subject?.caveiraCourseId) {
      chosenUrl = `https://app.caveira.com/courses/${subject.caveiraCourseId}`;
    }
  }

  // 4B. Upgrade generic course root (e.g. /courses/12) to recovered module URL (/courses/12/modules/27/playground) for multi-subject courses
  if (chosenUrl && isCourseRootUrl(chosenUrl) && !topicLooksLikeStandaloneCourse) {
    const chosenCid = extractCourseIdFromUrl(chosenUrl);
    if (chosenCid && chosenCid !== DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID) {
      const recovered = findRecoveredModuleUrlForSubject({
        boundCourseId: chosenCid,
        subFamily: inferSubjectFamilyKey(subject?.name || ''),
        topic,
        subject,
        caveiraCourseIndexMap,
      });
      if (recovered) {
        chosenUrl = recovered;
      }
    }
  }

  // 5. Neutral fallback (never cross-contaminate with another subject's courseId)
  if (!chosenUrl) {
    chosenUrl = 'https://app.caveira.com/courses';
  }

  const safeBaseUrl = getSafeExternalUrl(chosenUrl, 'https://app.caveira.com/courses');
  const cleanBase = safeBaseUrl.split('#')[0];

  if (!lessonName) {
    return cleanBase;
  }

  const params = [`qg_lesson=${encodeURIComponent(lessonName)}`];
  if (subject?.name) params.push(`qg_subject=${encodeURIComponent(subject.name)}`);
  if (topic?.name) params.push(`qg_topic=${encodeURIComponent(topic.name)}`);
  if (courseHintName) params.push(`qg_course=${encodeURIComponent(courseHintName)}`);
  const clampedSpeed = Math.min(4, Math.max(0.5, Number(subject?.speed) || 1));
  params.push(`qg_speed=${encodeURIComponent(String(clampedSpeed))}`);

  return `${cleanBase}#${params.join('&')}`;
}

/**
 * Normalizes Português subjects to default to "Português do Zero" (course 197 root)
 * instead of stale sub-module links like /courses/197/modules/1597/playground.
 */
export function normalizePortuguesCaveiraBinding(subjects, caveiraCourseIndexMap = {}) {
  if (!subjects || typeof subjects !== 'object') return subjects;
  let changed = false;
  const nextSubjects = {};

  for (const [subId, sub] of Object.entries(subjects)) {
    if (!sub || typeof sub !== 'object') {
      nextSubjects[subId] = sub;
      continue;
    }
    const family = inferSubjectFamilyKey(sub.name || '');
    const urlCid = extractCourseIdFromUrl(sub.caveiraModuleUrl);
    const subCid = String(urlCid || sub.caveiraCourseId || '');
    const isLegacyPortuguesSub = isLegacyPortuguesIniciantesCourse({
      courseId: subCid,
      url: sub.caveiraModuleUrl,
      courseName: sub.caveiraCourseName,
    });
    const isPortuguesRootEligible =
      family === 'portugues' &&
      (!subCid || subCid === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID || isLegacyPortuguesSub);

    if (!isPortuguesRootEligible) {
      let nextSub = sub;
      if (urlCid && sub.caveiraCourseId !== urlCid) {
        changed = true;
        nextSub = { ...nextSub, caveiraCourseId: urlCid };
      }
      if (
        subCid &&
        subCid !== DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID &&
        (!nextSub.caveiraModuleUrl || isCourseRootUrl(nextSub.caveiraModuleUrl))
      ) {
        const recoveredModUrl = findRecoveredModuleUrlForSubject({
          boundCourseId: subCid,
          subFamily: family,
          subject: nextSub,
          caveiraCourseIndexMap,
        });
        if (recoveredModUrl && recoveredModUrl !== nextSub.caveiraModuleUrl) {
          changed = true;
          nextSub = { ...nextSub, caveiraModuleUrl: recoveredModUrl };
        }
      }
      nextSubjects[subId] = nextSub;
      continue;
    }

    const needsSubUpdate =
      sub.caveiraCourseId !== DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID ||
      sub.caveiraModuleUrl !== DEFAULT_PORTUGUES_CAVEIRA_URL ||
      sub.caveiraCourseName !== DEFAULT_PORTUGUES_CAVEIRA_COURSE_NAME;

    let topicsChanged = false;
    const nextTopics = Array.isArray(sub.topics)
      ? sub.topics.map((t) => {
          if (!t || typeof t !== 'object') return t;
          const tCid = String(extractCourseIdFromUrl(t.caveiraModuleUrl) || t.caveiraCourseId || '');
          const tIsLegacyPortugues = isLegacyPortuguesIniciantesCourse({
            courseId: tCid,
            url: t.caveiraModuleUrl,
            courseName: t.caveiraCourseName,
          });
          const tHasStaleModuleUrl = Boolean(
            tIsLegacyPortugues ||
            (t.caveiraModuleUrl &&
              tCid === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID &&
              extractModuleIdFromUrl(t.caveiraModuleUrl))
          );

          let lessonsChanged = false;
          const nextLessons = Array.isArray(t.lessons)
            ? t.lessons.map((l) => {
                if (!l || typeof l !== 'object') return l;
                const lUrl = String(l.caveiraUrl || l.url || '').trim();
                const lCid = String(extractCourseIdFromUrl(lUrl) || l.caveiraCourseId || '');
                const lIsLegacyPortugues = isLegacyPortuguesIniciantesCourse({
                  courseId: lCid,
                  url: lUrl,
                  courseName: l.caveiraCourseName,
                });
                const isGeneric197ModuleLink = Boolean(
                  lUrl &&
                  lCid === DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID &&
                  extractModuleIdFromUrl(lUrl) &&
                  !extractVideoIdFromUrl(lUrl)
                );
                if (!isGeneric197ModuleLink && !lIsLegacyPortugues) return l;
                lessonsChanged = true;
                const nextL = { ...l };
                delete nextL.caveiraUrl;
                delete nextL.url;
                if (lIsLegacyPortugues) {
                  delete nextL.caveiraCourseId;
                  delete nextL.caveiraCourseName;
                }
                return nextL;
              })
            : t.lessons;

          if (!tHasStaleModuleUrl && !lessonsChanged) return t;
          topicsChanged = true;
          return {
            ...t,
            ...(tHasStaleModuleUrl
              ? {
                  caveiraCourseId: DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID,
                  caveiraCourseName: DEFAULT_PORTUGUES_CAVEIRA_COURSE_NAME,
                  caveiraModuleUrl: DEFAULT_PORTUGUES_CAVEIRA_URL,
                }
              : {}),
            ...(lessonsChanged ? { lessons: nextLessons } : {}),
          };
        })
      : sub.topics;

    if (!needsSubUpdate && !topicsChanged) {
      nextSubjects[subId] = sub;
      continue;
    }

    changed = true;
    nextSubjects[subId] = {
      ...sub,
      caveiraCourseId: DEFAULT_PORTUGUES_CAVEIRA_COURSE_ID,
      caveiraCourseName: DEFAULT_PORTUGUES_CAVEIRA_COURSE_NAME,
      caveiraModuleUrl: DEFAULT_PORTUGUES_CAVEIRA_URL,
      ...(topicsChanged ? { topics: nextTopics } : {}),
    };
  }

  return changed ? nextSubjects : subjects;
}
