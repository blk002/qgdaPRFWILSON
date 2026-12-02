// Motor de sanitização HTML (inclusive lixo do MS Word) e seleção curada de questões
// Prioridade: foco CEBRASPE + acerto > 85% (aceitando Caveira Inéditas/Adaptadas para manter >85%)
// Suporta 2, 4 ou 5 alternativas.

const NAMED_HTML_ENTITIES = {
  aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã', auml: 'ä', Auml: 'Ä',
  eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë',
  iacute: 'í', Iacute: 'Í', igrave: 'ì', Igrave: 'Ì', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï',
  oacute: 'ó', Oacute: 'Ó', ograve: 'ò', Ograve: 'Ò', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', ouml: 'ö', Ouml: 'Ö',
  uacute: 'ú', Uacute: 'Ú', ugrave: 'ù', Ugrave: 'Ù', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü',
  ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ',
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'",
  ordm: 'º', ordf: 'ª', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', sect: '§', para: '¶',
  copy: '©', reg: '®', trade: '™', euro: '€', cent: '¢', pound: '£',
  deg: '°', sup1: '¹', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾',
  times: '×', divide: '÷', plusmn: '±', minus: '−', micro: 'µ',
  rarr: '→', larr: '←', harr: '↔',
};

const SAFE_RASTER_DATA_IMAGE_RX = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const MAX_SAFE_DATA_IMAGE_LEN = 1500000;

export function decodeBasicHtmlEntities(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  if (!raw.includes('&')) return raw;
  let current = raw;
  const entityRx = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g;
  for (let pass = 0; pass < 2; pass += 1) {
    if (!current.includes('&')) break;
    const next = current.replace(entityRx, (full) => {
      const inner = full.slice(1, -1);
      if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, inner)) {
        return NAMED_HTML_ENTITIES[inner];
      }
      if (inner.startsWith('#x') || inner.startsWith('#X')) {
        const cp = parseInt(inner.slice(2), 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (inner.startsWith('#')) {
        const cp = parseInt(inner.slice(1), 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      return full;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function isSafeExtractedImageUrl(rawUrl = '') {
  const trimmed = decodeBasicHtmlEntities(String(rawUrl || '')).trim();
  if (!trimmed || /^javascript:/i.test(trimmed)) return '';
  if (SAFE_RASTER_DATA_IMAGE_RX.test(trimmed)) {
    const compact = trimmed.replace(/\s+/g, '');
    return compact.length <= MAX_SAFE_DATA_IMAGE_LEN ? compact : '';
  }
  if (/^data:/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `https://app.caveira.com${trimmed}`;
  return '';
}

function extractRawHtmlValue(val, depth = 0) {
  if (!val || depth > 4) return '';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val.map((v) => extractRawHtmlValue(v, depth + 1)).filter(Boolean).join('\n');
  }
  if (typeof val === 'object') {
    return [
      val.title,
      val.content || val.text || val.html || val.body || val.description,
    ]
      .map((v) => extractRawHtmlValue(v, depth + 1))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

export function sanitizeCaveiraHtml(rawHtml = '', { maxChars = 3500, maxImages = 8 } = {}) {
  const rawString = extractRawHtmlValue(rawHtml);
  if (!rawString) {
    return { text: '', images: [] };
  }

  // 1. Remove blocos de estilo/script/xml e comentários condicionais do MS Word antes de extrair texto
  let cleaned = rawString
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<xml[\s\S]*?<\/xml>/gi, ' ')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  if (!/<img\b/i.test(cleaned) && /&lt;img\b/i.test(cleaned)) {
    cleaned = decodeBasicHtmlEntities(cleaned);
  }

  // 2. Extrai imagens seguras (https, caminhos relativos ou raster data:image base64 até 1.5 MB)
  const images = [];
  const imgTagRx = /<img\b[^>]*>/gi;
  let m;
  while ((m = imgTagRx.exec(cleaned)) !== null && images.length < maxImages) {
    const tag = m[0];
    const srcMatch =
      tag.match(/\b(?:data-src|src)\s*=\s*"([^"]*)"/i) ||
      tag.match(/\b(?:data-src|src)\s*=\s*'([^']*)'/i) ||
      tag.match(/\b(?:data-src|src)\s*=\s*([^\s>]+)/i);
    const rawSrc = srcMatch ? srcMatch[1] : '';
    const safeSrc = isSafeExtractedImageUrl(rawSrc);
    if (safeSrc && !images.includes(safeSrc)) {
      images.push(safeSrc);
    }
  }

  // 3. Converte quebras semânticas e remove tags restantes
  const withBreaks = cleaned
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ');

  let text = decodeBasicHtmlEntities(withBreaks)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (maxChars > 0 && text.length > maxChars) {
    text = `${text.slice(0, Math.max(20, maxChars - 1)).trim()}…`;
  }

  return { text, images };
}

function cleanAlternativeOptionText(rawText = '', letter = '') {
  const { text } = sanitizeCaveiraHtml(String(rawText || ''), { maxChars: 1200, maxImages: 0 });
  if (!text) return '';
  const safeLetter = letter && /^[A-E]$/i.test(String(letter).trim()) ? String(letter).trim() : '[A-E]';
  const stripped = text.replace(new RegExp(`^\\(?\\s*${safeLetter}\\s*[\\).\\-–—:]\\s+`, 'i'), '').trim();
  return stripped || text;
}

function normalizeTreeLookupName(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferBancaIdFromName(name = '') {
  const s = String(name || '').trim();
  if (!s) return null;
  if (/\b(?:cebraspe|cespe)\b/i.test(s)) return 5;
  if (/\bcaveira\b.*\badaptad/i.test(s)) return 12;
  if (/\bcaveira\b/i.test(s)) return 2;
  return null;
}

export function inferDifficultyId(raw = {}) {
  const direct = Number(
    raw.difficulty?.id ??
      (Array.isArray(raw.difficulty_ids) ? raw.difficulty_ids[0] : raw.difficulty_ids) ??
      raw.difficulty_id
  );
  if (Number.isFinite(direct) && direct >= 1 && direct <= 6) return direct;
  const label = normalizeTreeLookupName(typeof raw.difficulty === 'string' ? raw.difficulty : raw.difficulty?.name || '');
  if (!label) return null;
  if (/muito\s+facil/.test(label)) return 2;
  if (/facil/.test(label)) return 3;
  if (/medio/.test(label)) return 4;
  if (/muito\s+dificil/.test(label)) return 6;
  if (/dificil/.test(label)) return 5;
  if (/definicao/.test(label)) return 1;
  return null;
}

export function resolveSubtopicFromTree(rawSubtopic, rawSubtopicPath, treeSubject = null, rawSubtopicId = null) {
  const subtopicName = String(
    typeof rawSubtopic === 'string' ? rawSubtopic : (rawSubtopic?.name || '')
  ).trim();

  let subtopicPath = [];
  let pathSegments = [];
  if (Array.isArray(rawSubtopicPath)) {
    subtopicPath = rawSubtopicPath
      .map((n) => ({ id: Number(n?.id), name: String(n?.name || '').trim() }))
      .filter((n) => n.name);
    pathSegments = subtopicPath.map((n) => n.name);
  } else if (typeof rawSubtopicPath === 'string' && rawSubtopicPath.trim()) {
    pathSegments = rawSubtopicPath
      .split(/\s*(?:->|➔)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (pathSegments.length > 1 && treeSubject?.name) {
      const firstNorm = normalizeTreeLookupName(pathSegments[0]);
      const subjNorm = normalizeTreeLookupName(treeSubject.name);
      if (firstNorm === subjNorm || firstNorm.includes(subjNorm) || subjNorm.includes(firstNorm)) {
        pathSegments = pathSegments.slice(1);
      }
    }
  }

  const rawIdCand = rawSubtopic?.id ?? rawSubtopicId;
  let resolvedId = rawIdCand != null && rawIdCand !== '' ? Number(rawIdCand) : NaN;
  if (!(Number.isFinite(resolvedId) && resolvedId > 0) && subtopicPath.length > 0 && Number.isFinite(subtopicPath[subtopicPath.length - 1].id) && subtopicPath[subtopicPath.length - 1].id > 0) {
    resolvedId = subtopicPath[subtopicPath.length - 1].id;
  }

  if (treeSubject && Array.isArray(treeSubject.nodes) && treeSubject.byId) {
    const findNodeByName = (nameStr, parentNameStr = '') => {
      const targetNorm = normalizeTreeLookupName(nameStr);
      if (!targetNorm) return null;
      const matches = treeSubject.nodes.filter((n) => normalizeTreeLookupName(n.name) === targetNorm);
      if (matches.length === 0) return null;
      if (matches.length === 1 || !parentNameStr) return matches[0];
      const parentNorm = normalizeTreeLookupName(parentNameStr);
      const exactParent = matches.find((n) => {
        const p = treeSubject.byId.get(n.parentId);
        return p && normalizeTreeLookupName(p.name) === parentNorm;
      });
      return exactParent || matches[0];
    };

    if (!(Number.isFinite(resolvedId) && resolvedId > 0)) {
      const targetName = subtopicName || pathSegments[pathSegments.length - 1] || '';
      const parentName = pathSegments.length >= 2 ? pathSegments[pathSegments.length - 2] : '';
      const matched = findNodeByName(targetName, parentName);
      if (matched) resolvedId = Number(matched.id);
    }

    if (Number.isFinite(resolvedId) && resolvedId > 0 && treeSubject.byId.has(resolvedId)) {
      const node = treeSubject.byId.get(resolvedId);
      const chain = [];
      let cur = node;
      while (cur) {
        chain.unshift({ id: Number(cur.id), name: String(cur.name || '').trim() });
        cur = cur.parentId != null ? treeSubject.byId.get(cur.parentId) : null;
      }
      if (chain.length > 0) subtopicPath = chain;
    } else if (pathSegments.length > 0 && subtopicPath.length === 0) {
      subtopicPath = pathSegments.map((seg, idx) => {
        const prevSeg = idx > 0 ? pathSegments[idx - 1] : '';
        const n = findNodeByName(seg, prevSeg);
        return { id: n ? Number(n.id) : NaN, name: seg };
      }).filter((x) => Number.isFinite(x.id));
    }
  }

  const finalName = subtopicName || subtopicPath[subtopicPath.length - 1]?.name || pathSegments[pathSegments.length - 1] || '';
  return {
    subtopicId: Number.isFinite(resolvedId) ? resolvedId : null,
    subtopic: finalName,
    subtopicPath,
  };
}

export function normalizeApiQuestion(raw = {}, stats = null, { treeSubject = null } = {}) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const apiId = Number(raw.id);
  if (!Number.isFinite(apiId)) return null;

  const contentClean = sanitizeCaveiraHtml(raw.content || raw.enunciado || '', { maxChars: 6000, maxImages: 8 });
  const supportingClean = sanitizeCaveiraHtml(
    raw.supporting_content ||
      raw.supportingContent ||
      raw.supporting_text ||
      raw.supportingText ||
      raw.associated_text ||
      raw.associatedText ||
      raw.support_content ||
      raw.context ||
      raw.preamble ||
      '',
    { maxChars: 12000, maxImages: 8 }
  );

  const rawAlts = Array.isArray(raw.alternatives) ? raw.alternatives : [];
  const alternatives = rawAlts
    .map((alt, idx) => {
      const letter = String(alt?.answer || alt?.letter || String.fromCharCode(65 + idx)).trim().toUpperCase();
      const text = cleanAlternativeOptionText(alt?.content || alt?.text || alt?.label || '', letter);
      return letter && text ? { letter, text } : null;
    })
    .filter(Boolean);

  const subRes = resolveSubtopicFromTree(
    raw.subtopic,
    raw.subtopic_path,
    treeSubject,
    raw.subtopic_id
  );

  const bancaName = String(
    typeof raw.examining_board === 'string'
      ? raw.examining_board
      : (raw.examining_board?.name || '')
  ).trim();
  const rawBancaCand = raw.examining_board?.id ?? raw.examining_board_id;
  const rawBancaId = rawBancaCand != null && rawBancaCand !== '' ? Number(rawBancaCand) : NaN;
  const bancaId = Number.isFinite(rawBancaId) && rawBancaId > 0 ? rawBancaId : inferBancaIdFromName(bancaName);
  const difficultyId = inferDifficultyId(raw);

  const statsObj = stats?.stats || stats || null;
  const correctCount = Number(statsObj?.correct);
  const incorrectCount = Number(statsObj?.incorrect);
  const hasCounts = Number.isFinite(correctCount) && Number.isFinite(incorrectCount) && (correctCount + incorrectCount) > 0;
  const totalVotes = hasCounts ? correctCount + incorrectCount : 0;
  const communityCorrectPct = hasCounts ? Number(((correctCount / totalVotes) * 100).toFixed(1)) : null;
  const correctChoice = String(stats?.correct_answer || raw.correct_answer || '').trim().toUpperCase();

  const subjectStr = String(
    typeof raw.subject === 'string' ? raw.subject : (raw.subject?.name || '')
  ).trim();
  const institutionStr = String(
    typeof raw.institution === 'string' ? raw.institution : (raw.institution?.name || '')
  ).trim();
  const occupationStr = String(
    typeof raw.occupation === 'string' ? raw.occupation : (raw.occupation?.name || '')
  ).trim();

  const rawSitNum = Number(raw.situation);
  const situationStr = typeof raw.situation === 'string' ? raw.situation.trim() : '';
  const situationCanceled =
    (Number.isFinite(rawSitNum) && rawSitNum > 0) ||
    Boolean(raw.situation_reason) ||
    /\b(?:anulad[ao]|desatualizad[ao])\b/i.test(situationStr);
  const isOutdated = Boolean(Number(raw.outdated)) || Boolean(raw.outdated_reason);

  return {
    apiId,
    id: `Q${apiId}`,
    content: contentClean.text,
    contentImages: contentClean.images,
    supportingContent: supportingClean.text,
    supportingImages: supportingClean.images,
    alternatives,
    numAlternatives: alternatives.length || Number(raw.number_alternatives) || 0,
    subjectId: Number(raw.subject?.id ?? raw.subject_id) || (treeSubject?.id ? Number(treeSubject.id) : null),
    subject: subjectStr,
    subtopicId: subRes.subtopicId,
    subtopic: subRes.subtopic,
    subtopicPath: subRes.subtopicPath,
    bancaId: Number.isFinite(bancaId) ? bancaId : null,
    banca: bancaName,
    ano: raw.year ? String(raw.year) : '',
    institution: institutionStr,
    occupation: occupationStr,
    difficultyId,
    hasComment: Boolean(raw.has_comment),
    outdated: isOutdated,
    situation: situationStr,
    situationCanceled,
    importance: Number(raw.importance) || 0,
    correctCount: hasCounts ? correctCount : 0,
    incorrectCount: hasCounts ? incorrectCount : 0,
    totalVotes,
    communityCorrectPct,
    correctChoice,
  };
}

function getSubtopicWeightForQuestion(q, subtopicWeights = {}) {
  if (!subtopicWeights || typeof subtopicWeights !== 'object') return 1.0;
  if (q.subtopicId && Number.isFinite(Number(subtopicWeights[q.subtopicId]))) {
    return Number(subtopicWeights[q.subtopicId]);
  }
  if (Array.isArray(q.subtopicPath)) {
    for (let i = q.subtopicPath.length - 1; i >= 0; i -= 1) {
      const pid = q.subtopicPath[i]?.id;
      if (pid && Number.isFinite(Number(subtopicWeights[pid]))) {
        return Number(subtopicWeights[pid]);
      }
    }
  }
  return 1.0;
}

export function isCebraspeQuestion(q) {
  return Number(q?.bancaId) === 5 || /\b(?:cebraspe|cespe)\b/i.test(String(q?.banca || ''));
}

export function isCaveiraCustomQuestion(q) {
  const bid = Number(q?.bancaId);
  return bid === 2 || bid === 12 || /\bcaveira\b/i.test(String(q?.banca || ''));
}

export function scoreCuratedCandidate(q, { subtopicWeights = {}, beginnerMode = true } = {}) {
  if (!q) return -9999;
  let score = 0;

  // 1. Incidência / peso do subtópico
  const weight = getSubtopicWeightForQuestion(q, subtopicWeights);
  score += weight * 35;

  // 2. Prioridade de banca: CEBRASPE real > Caveira Adaptada > Caveira Inédita > outras
  if (isCebraspeQuestion(q)) {
    score += 28;
  } else if (Number(q.bancaId) === 12 || /adaptada/i.test(String(q.banca || ''))) {
    score += 18;
  } else if (Number(q.bancaId) === 2 || /inedita/i.test(String(q.banca || ''))) {
    score += 14;
  } else {
    score += 4;
  }

  // 3. Formato: C/E ganha pequeno bônus (estilo PRF), múltipla escolha aceita com ótimo peso
  if (q.numAlternatives === 2) {
    score += 8;
  } else if (q.numAlternatives === 4 || q.numAlternatives === 5) {
    score += 5;
  }

  // 4. Comentário do professor ajuda muito o iniciante
  if (q.hasComment) score += 10;

  // 5. Atualidade
  const yr = Number(q.ano) || 0;
  if (yr >= 2022) score += 8;
  else if (yr >= 2019) score += 5;
  else if (yr >= 2015) score += 2;

  // 6. Legibilidade para iniciante (evita textos quilométricos quando há opções diretas)
  if (beginnerMode) {
    const totalChars = (q.content?.length || 0) + (q.supportingContent?.length || 0);
    if (totalChars <= 550) score += 10;
    else if (totalChars <= 1300) score += 5;
    else if (totalChars > 3200) score -= 20;
    else if (totalChars > 2200) score -= 12;
  }

  // 7. Confiabilidade da amostra de votos + bônus suave acima de 85%
  score += Math.min(8, Math.log10((q.totalVotes || 0) + 1) * 3);
  if (typeof q.communityCorrectPct === 'number' && q.communityCorrectPct > 85) {
    score += Math.min(8, (q.communityCorrectPct - 85) * 0.5);
  }

  return Number(score.toFixed(2));
}

const FINGERPRINT_STOPWORDS = new Set([
  'que', 'para', 'com', 'por', 'uma', 'uns', 'umas', 'dos', 'das', 'nos', 'nas',
  'pelo', 'pela', 'pelos', 'pelas', 'sobre', 'entre', 'apos', 'ante', 'ate',
  'como', 'mais', 'menos', 'muito', 'muita', 'sem', 'sob', 'nao', 'sim',
  'seu', 'sua', 'seus', 'suas', 'esse', 'essa', 'este', 'esta', 'isso', 'isto',
  'aquele', 'aquela', 'qual', 'quais', 'quem', 'onde', 'quando', 'porque',
  'julgue', 'item', 'itens', 'seguir', 'subsequentes', 'subsecutivos', 'certo', 'errado',
  'acerca', 'quanto', 'relacao', 'respeito', 'assinale', 'alternativa', 'correta',
]);

function normalizeFingerprintText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\r\n?/g, '\n')
    .toLowerCase();
}

function stripLeadingExamCommand(text = '') {
  let s = normalizeFingerprintText(text).trim();
  if (!s) return '';

  // Remove parágrafo inicial típico de comando ("Quanto às definições... Julgue o item a seguir.\n\n...")
  const lines = s.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const first = lines[0];
    const rest = lines.slice(1).join(' ');
    if (
      rest.length >= 25 &&
      /\b(?:julgue\s+(?:o|os)\s+it(?:em|ens)|assinale\s+a\s+alternativa|considerando\s+(?:o\s+disposto|as\s+disposicoes|que\s+disp[oõ]e))\b/i.test(first)
    ) {
      s = rest;
    }
  }

  // Remove comando inline ("...julgue o item a seguir: <assertiva>" ou "Julgue o item a seguir à luz da Lei... . <assertiva>")
  const inlineMatch = s.match(/^[\s\S]{0,220}?\bjulgue\s+(?:o|os)\s+it(?:em|ens)\s+(?:a\s+seguir|subsequentes?|subsecutivos?)(?:\s+(?:a\s+seguir|a\s+luz|com\s+base|segundo|de\s+acordo)[^.:]{0,90})?\s*[:.\-–—]+\s*([\s\S]+)$/i);
  if (inlineMatch && inlineMatch[1] && inlineMatch[1].trim().length >= 25) {
    s = inlineMatch[1].trim();
  }

  return s;
}

export function buildQuestionContentFingerprint(qOrText) {
  const isObj = qOrText && typeof qOrText === 'object';
  const rawContent = isObj ? (qOrText.content || '') : String(qOrText || '');
  const alts = isObj && Array.isArray(qOrText.alternatives) ? qOrText.alternatives : [];

  const stripped = stripLeadingExamCommand(rawContent);
  let coreNorm = stripped
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Proteção para múltipla escolha com enunciado genérico curto (ex.: "Assinale a alternativa correta.")
  if (coreNorm.length < 70 && alts.length >= 3) {
    const altsNorm = alts
      .map((a) => normalizeFingerprintText(a?.text || a?.content || '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' | ');
    if (altsNorm) {
      coreNorm = `${coreNorm} || ${altsNorm}`.trim();
    }
  }

  const tokenList = coreNorm
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !FINGERPRINT_STOPWORDS.has(t));
  const tokenSet = new Set(tokenList);

  return {
    coreNorm,
    tokenSet,
    fingerprintKey: coreNorm.slice(0, 280),
  };
}

export function areQuestionsNearDuplicate(fpA, fpB) {
  if (!fpA || !fpB || !fpA.coreNorm || !fpB.coreNorm) return false;
  if (fpA.coreNorm === fpB.coreNorm) return true;

  const minLen = Math.min(fpA.coreNorm.length, fpB.coreNorm.length);
  const maxLen = Math.max(fpA.coreNorm.length, fpB.coreNorm.length);
  if (minLen < 24) return false;

  const shorter = fpA.coreNorm.length <= fpB.coreNorm.length ? fpA.coreNorm : fpB.coreNorm;
  const longer = fpA.coreNorm.length <= fpB.coreNorm.length ? fpB.coreNorm : fpA.coreNorm;
  if (minLen >= 40 && longer.includes(shorter)) {
    return true;
  }

  if (fpA.tokenSet.size >= 6 && fpB.tokenSet.size >= 6) {
    let intersection = 0;
    const smallerSet = fpA.tokenSet.size <= fpB.tokenSet.size ? fpA.tokenSet : fpB.tokenSet;
    const largerSet = fpA.tokenSet.size <= fpB.tokenSet.size ? fpB.tokenSet : fpA.tokenSet;
    for (const tok of smallerSet) {
      if (largerSet.has(tok)) intersection += 1;
    }
    const union = fpA.tokenSet.size + fpB.tokenSet.size - intersection;
    const jaccard = union > 0 ? intersection / union : 0;
    if (jaccard >= 0.8) return true;

    const containment = smallerSet.size > 0 ? intersection / smallerSet.size : 0;
    if (smallerSet.size >= 7 && containment >= 0.88 && (minLen / maxLen) >= 0.55) {
      return true;
    }
  }

  return false;
}

export function deduplicateQuestionCandidates(candidates = [], { excludeFingerprints = [] } = {}) {
  const excludedFps = (Array.isArray(excludeFingerprints) ? excludeFingerprints : [])
    .map((item) => buildQuestionContentFingerprint(item))
    .filter((fp) => fp.coreNorm.length >= 16);

  const accepted = [];
  const acceptedFps = [];
  let removedCount = 0;

  for (const cand of Array.isArray(candidates) ? candidates : []) {
    if (!cand) continue;
    const fp = buildQuestionContentFingerprint(cand);
    const matchesExcluded = fp.coreNorm.length >= 16 && excludedFps.some((ex) => areQuestionsNearDuplicate(fp, ex));
    if (matchesExcluded) {
      removedCount += 1;
      continue;
    }
    const matchesAccepted = fp.coreNorm.length >= 16 && acceptedFps.some((acc) => areQuestionsNearDuplicate(fp, acc));
    if (matchesAccepted) {
      removedCount += 1;
      continue;
    }
    accepted.push(cand);
    acceptedFps.push(fp);
  }

  return { unique: accepted, removedCount };
}

function isQuestionValidForSelection(q, excludeSubtopicSet, excludeQuestionSet) {
  if (!q || !q.id) return false;
  if (q.outdated || q.situationCanceled) return false;
  if (/\b(?:anulad[ao]|desatualizad[ao])\b/i.test(String(q.situation || ''))) return false;
  if (!q.content || !Array.isArray(q.alternatives) || q.alternatives.length < 2) return false;
  if (!q.correctChoice) return false;
  if (excludeQuestionSet.has(String(q.id).toUpperCase()) || excludeQuestionSet.has(String(q.apiId))) return false;
  if (q.subtopicId && excludeSubtopicSet.has(Number(q.subtopicId))) return false;
  if (Array.isArray(q.subtopicPath) && q.subtopicPath.some((n) => excludeSubtopicSet.has(Number(n.id)))) {
    return false;
  }
  return true;
}

function pickBalancedFromPool(sortedPool, needed, maxPerSubtopic) {
  const picked = [];
  const usedIds = new Set();
  const subCount = new Map();

  // 1ª passada respeitando teto por subtópico para equilibrar múltiplos tópicos da aula
  for (const item of sortedPool) {
    if (picked.length >= needed) break;
    const sid = item.subtopicId || 'other';
    const cur = subCount.get(sid) || 0;
    if (cur >= maxPerSubtopic) continue;
    picked.push(item);
    usedIds.add(item.id);
    subCount.set(sid, cur + 1);
  }

  // 2ª passada completa se ainda faltar
  if (picked.length < needed) {
    for (const item of sortedPool) {
      if (picked.length >= needed) break;
      if (usedIds.has(item.id)) continue;
      picked.push(item);
      usedIds.add(item.id);
    }
  }

  return picked;
}

export function selectCuratedBatch(
  candidates = [],
  {
    targetCount = 10,
    minAccuracyPct = 85,
    beginnerMode = true,
    subtopicWeights = {},
    excludeSubtopicIds = [],
    excludeQuestionIds = [],
    excludeFingerprints = [],
  } = {}
) {
  const safeTarget = Math.max(1, Number(targetCount) || 10);
  const excludeSubtopicSet = new Set((excludeSubtopicIds || []).map(Number).filter(Number.isFinite));
  const excludeQuestionSet = new Set((excludeQuestionIds || []).map((id) => String(id).trim().toUpperCase()));

  const valid = (Array.isArray(candidates) ? candidates : [])
    .filter((q) => isQuestionValidForSelection(q, excludeSubtopicSet, excludeQuestionSet))
    .map((q) => ({
      ...q,
      curatedScore: scoreCuratedCandidate(q, { subtopicWeights, beginnerMode }),
    }));

  const uniqueSubtopicsCount = new Set(valid.map((q) => q.subtopicId).filter(Boolean)).size;
  const maxPerSubtopic = uniqueSubtopicsCount >= 2 ? Math.max(2, Math.ceil((safeTarget * 0.65))) : safeTarget;

  let selected = [];
  let relaxedFallbackUsed = false;
  let dedupedCount = 0;

  if (beginnerMode) {
    const tier1GoldCebraspe = valid
      .filter((q) => typeof q.communityCorrectPct === 'number' && q.communityCorrectPct > minAccuracyPct && q.totalVotes >= 15 && isCebraspeQuestion(q))
      .sort((a, b) => b.curatedScore - a.curatedScore);

    const tier2SilverCaveira = valid
      .filter((q) => typeof q.communityCorrectPct === 'number' && q.communityCorrectPct > minAccuracyPct && q.totalVotes >= 10 && isCaveiraCustomQuestion(q))
      .sort((a, b) => b.curatedScore - a.curatedScore);

    const tier3BronzeSample = valid
      .filter((q) =>
        typeof q.communityCorrectPct === 'number' &&
        q.communityCorrectPct > minAccuracyPct &&
        q.totalVotes >= 3 &&
        !(q.totalVotes >= 15 && isCebraspeQuestion(q)) &&
        !(q.totalVotes >= 10 && isCaveiraCustomQuestion(q))
      )
      .sort((a, b) => b.curatedScore - a.curatedScore);

    const rawOver85Pool = [...tier1GoldCebraspe, ...tier2SilverCaveira, ...tier3BronzeSample];
    const dedupOver85 = deduplicateQuestionCandidates(rawOver85Pool, { excludeFingerprints });
    dedupedCount += dedupOver85.removedCount;

    selected = pickBalancedFromPool(dedupOver85.unique, safeTarget, maxPerSubtopic).map((q) => ({
      ...q,
      selectionTier: isCebraspeQuestion(q) ? 'gold_cebraspe_85' : (isCaveiraCustomQuestion(q) ? 'silver_caveira_85' : 'bronze_85'),
      belowTargetAccuracy: false,
    }));

    if (selected.length < safeTarget) {
      const selectedIds = new Set(selected.map((q) => q.id));
      const rawOver85Ids = new Set(rawOver85Pool.map((q) => q.id));
      const rawFallbackPool = valid
        .filter((q) => !selectedIds.has(q.id) && !rawOver85Ids.has(q.id))
        .sort((a, b) => {
          const pctA = typeof a.communityCorrectPct === 'number' ? a.communityCorrectPct : -1;
          const pctB = typeof b.communityCorrectPct === 'number' ? b.communityCorrectPct : -1;
          if (Math.abs(pctB - pctA) >= 2) return pctB - pctA;
          return b.curatedScore - a.curatedScore;
        });
      const dedupFallback = deduplicateQuestionCandidates(rawFallbackPool, {
        excludeFingerprints: [...excludeFingerprints, ...selected],
      });
      dedupedCount += dedupFallback.removedCount;
      const extra = dedupFallback.unique.slice(0, safeTarget - selected.length).map((q) => ({
        ...q,
        selectionTier: 'fallback_below_85',
        belowTargetAccuracy: !(typeof q.communityCorrectPct === 'number' && q.communityCorrectPct > minAccuracyPct),
      }));
      if (extra.some((q) => q.belowTargetAccuracy)) relaxedFallbackUsed = true;
      selected = [...selected, ...extra];
    }
  } else {
    const sorted = [...valid].sort((a, b) => b.curatedScore - a.curatedScore);
    const dedupStd = deduplicateQuestionCandidates(sorted, { excludeFingerprints });
    dedupedCount += dedupStd.removedCount;
    selected = pickBalancedFromPool(dedupStd.unique, safeTarget, maxPerSubtopic).map((q) => ({
      ...q,
      selectionTier: isCebraspeQuestion(q) ? 'cebraspe_priority' : 'curated_standard',
      belowTargetAccuracy: false,
    }));
  }

  const over85Count = selected.filter((q) => typeof q.communityCorrectPct === 'number' && q.communityCorrectPct > minAccuracyPct).length;
  const cebraspeCount = selected.filter((q) => isCebraspeQuestion(q)).length;
  const caveiraCount = selected.filter((q) => isCaveiraCustomQuestion(q)).length;
  const fallbackBelow85Count = selected.filter((q) => q.belowTargetAccuracy).length;
  const multipleChoiceCount = selected.filter((q) => q.numAlternatives >= 4).length;
  const trueFalseCount = selected.filter((q) => q.numAlternatives === 2).length;

  return {
    questions: selected,
    meta: {
      totalCandidates: Array.isArray(candidates) ? candidates.length : 0,
      validCandidates: valid.length,
      selectedCount: selected.length,
      over85Count,
      cebraspeCount,
      caveiraCount,
      fallbackBelow85Count,
      multipleChoiceCount,
      trueFalseCount,
      minAccuracyPct,
      relaxedFallbackUsed,
      dedupedCount,
    },
  };
}
