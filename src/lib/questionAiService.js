// Serviço unificado de IA (Gemini) + Fallbacks Locais Determinísticos para FSRS
// Cobre: #1 Mutador de Questão, #7 Raio-X da Palavra Errada + Frase Corrigida em 1 Linha,
// #8 Caça ao Erro (segmentação e validação), #9 Advogado do Diabo, #14 Aplicar em Ocorrência na BR.

import { detectTrapTermsInText } from './cebraspeTraps.js';
import { extractLegalSignatures, normalizePlainText } from './errorClusters.js';

export const GEMINI_API_KEY_LS = 'qg_vision_api_key';
export const AI_CACHE_LS = 'prf_caveira_ai_cache_v3';
const MAX_CACHE_ENTRIES = 150;

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
];

export function getStoredGeminiApiKey() {
  try {
    if (typeof localStorage === 'undefined') return '';
    return String(localStorage.getItem(GEMINI_API_KEY_LS) || '').trim();
  } catch {
    return '';
  }
}

export function saveStoredGeminiApiKey(key) {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = String(key || '').trim();
    if (clean) localStorage.setItem(GEMINI_API_KEY_LS, clean);
    else localStorage.removeItem(GEMINI_API_KEY_LS);
  } catch {
    // ignore storage restrictions
  }
}

export function hasStoredGeminiApiKey() {
  return getStoredGeminiApiKey().length >= 10;
}

function readAiCacheMap() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(AI_CACHE_LS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeAiCacheMap(map) {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = Object.entries(map || {})
      .sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0))
      .slice(0, MAX_CACHE_ENTRIES);
    localStorage.setItem(AI_CACHE_LS, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore quota errors
  }
}

export function getCachedAiResult(questionId, featureType) {
  if (!questionId || !featureType) return null;
  const cache = readAiCacheMap();
  const key = `${String(questionId).toUpperCase()}::${featureType}`;
  return cache[key]?.data || null;
}

export function setCachedAiResult(questionId, featureType, data) {
  if (!questionId || !featureType || !data) return;
  const cache = readAiCacheMap();
  const key = `${String(questionId).toUpperCase()}::${featureType}`;
  cache[key] = { ts: Date.now(), data };
  writeAiCacheMap(cache);
}

export function clearCachedAiResult(questionId, featureType = null) {
  const cache = readAiCacheMap();
  const prefix = `${String(questionId || '').toUpperCase()}::`;
  for (const k of Object.keys(cache)) {
    if (featureType ? k === `${prefix}${featureType}` : k.startsWith(prefix)) {
      delete cache[k];
    }
  }
  writeAiCacheMap(cache);
}

async function callGeminiJson(promptText, apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) throw new Error('NO_API_KEY');

  const body = {
    contents: [{ parts: [{ text: promptText }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.4,
    },
  };

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cleanKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}').trim();
        const cleaned = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, '')
          .trim();
        return JSON.parse(cleaned);
      }

      const errData = await res.json().catch(() => ({}));
      const errMsg = errData?.error?.message || `HTTP ${res.status}`;
      lastError = new Error(errMsg);
      if (/api key not valid|api_key_invalid/i.test(errMsg)) {
        throw lastError;
      }
    } catch (err) {
      lastError = err;
      if (/api key not valid|api_key_invalid/i.test(String(err?.message || ''))) {
        throw err;
      }
    }
  }

  throw lastError || new Error('Falha ao consultar Gemini API.');
}

// ============================================================================
// #8 — Segmentador de Cláusulas para "Caça ao Erro"
// ============================================================================
export function splitStatementIntoClauses(rawContent = '') {
  const text = String(rawContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];

  // Divide preservando separadores naturais: ponto final, ponto e vírgula, travessão ou vírgula antes de conectivos
  const rawParts = text
    .split(/(?<=[.;])\s+|\s+[—–]\s+|,\s+(?=(?:mas|por[ée]m|contudo|todavia|entretanto|salvo|exceto|ressalvad[oa]|ainda\s+que|mesmo\s+que|desde\s+que|vedad[oa]|proibid[oa]|independentemente|sendo|devendo|podendo|nao\s+se|n[ãa]o\s+se|o\s+que|a\s+qual|o\s+qual|cuj[oa]|que\s+|para\s+|quando\s+))/i)
    .map((p) => p.trim())
    .filter(Boolean);

  // Se ficou em apenas 1 bloco grande, tenta dividir por vírgulas intermediárias
  let parts = rawParts;
  if (parts.length <= 1 && text.length > 70) {
    parts = text.split(/,\s+/).map((p) => p.trim()).filter(Boolean);
  }

  // Mescla fragmentos muito curtos (< 22 chars) com o vizinho para evitar chips minúsculos
  const merged = [];
  for (const part of parts) {
    if (merged.length > 0 && (part.length < 22 || merged[merged.length - 1].length < 22)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${merged[merged.length - 1].endsWith('.') ? ' ' : ', '}${part}`;
    } else {
      merged.push(part);
    }
  }

  // Limita a no máximo 6 trechos clicáveis
  while (merged.length > 6) {
    let minIdx = 0;
    let minLen = Infinity;
    for (let i = 0; i < merged.length - 1; i += 1) {
      const sum = merged[i].length + merged[i + 1].length;
      if (sum < minLen) {
        minLen = sum;
        minIdx = i;
      }
    }
    merged.splice(minIdx, 2, `${merged[minIdx]} ${merged[minIdx + 1]}`);
  }

  let cursor = 0;
  return merged.map((seg, index) => {
    const foundAt = text.indexOf(seg, cursor);
    const start = foundAt >= 0 ? foundAt : cursor;
    const end = start + seg.length;
    cursor = end;
    return { index, text: seg, start, end };
  });
}

// ============================================================================
// #7 — Raio-X da Palavra Errada + Frase Corrigida em 1 Linha
// ============================================================================
const TRAP_INVERSIONS = [
  [/\bexclusivamente\b/i, 'também / não exclusivamente'],
  [/\bsomente\b/i, 'não apenas / também em outros casos'],
  [/\bapenas\b/i, 'não apenas'],
  [/\bunicamente\b/i, 'não unicamente'],
  [/\bsempre\b/i, 'em regra (há exceções)'],
  [/\bnunca\b/i, 'em regra não (admite exceção)'],
  [/\bjamais\b/i, 'admite exceção prevista em lei'],
  [/\bvedad([oa]s?)\b/i, 'permitid$1 / admitid$1'],
  [/\bproibid([oa]s?)\b/i, 'permitid$1'],
  [/\bobrigat[óo]ri([oa]s?)\b/i, 'facultativ$1'],
  [/\bfacultativ([oa]s?)\b/i, 'obrigat$1rio'],
  [/\bprescind[íi]vel\b/i, 'imprescindível'],
  [/\bimprescind[íi]vel\b/i, 'prescindível'],
  [/\bindepende\b/i, 'depende'],
  [/\bindependentemente\b/i, 'mediante / dependendo'],
  [/\bdispensa\b/i, 'exige'],
];

function findQuotedSpanInContent(content, comment) {
  if (!content || !comment) return '';
  const contentNorm = normalizePlainText(content);
  const quoteMatches = comment.matchAll(/[""«']([^""»']{4,65})[""»']/g);
  for (const m of quoteMatches) {
    const candidate = m[1].trim();
    const idx = contentNorm.indexOf(normalizePlainText(candidate));
    if (idx >= 0) {
      return content.slice(idx, idx + candidate.length);
    }
  }
  return '';
}

function truncateAtWordBoundary(str, maxLen) {
  const clean = String(str || '').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return `${lastSpace > 20 ? slice.slice(0, lastSpace) : slice}...`;
}

function isHeadingOrIntroLine(line) {
  const clean = String(line || '').trim();
  if (!clean) return true;
  // Linha terminada em dois-pontos usada para abrir revisão ("Para respondermos a essa questão, vamos à revisão...:")
  if (clean.endsWith(':') && clean.length <= 160) return true;
  // Linha curta inteira em CAIXA ALTA (título de tópico do professor, ex: "CONCORDÂNCIA COM EXPRESSÕES PARTITIVAS")
  const lettersOnly = clean.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
  if (lettersOnly.length >= 4 && lettersOnly === lettersOnly.toUpperCase() && clean.length <= 120 && !/[.!?]$/.test(clean)) {
    return true;
  }
  return false;
}

function extractFirstGoodSentence(text) {
  if (!text) return '';
  const ABBR_TOKEN = '__DOT_ABBR__';
  const rawLines = String(text)
    .split(/\r?\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const substantiveLines = rawLines.filter((l) => !isHeadingOrIntroLine(l));
  const targetLines = substantiveLines.length > 0 ? substantiveLines : rawLines;

  const sentences = [];
  for (const line of targetLines) {
    const cleanLine = line
      .replace(/^(?:(?:gabarito\s*:\s*)?(?:errado|certo)\s*[.!:-]\s*)/i, '')
      .trim();
    if (!cleanLine) continue;

    const protectedText = cleanLine.replace(
      /\b(arts?|inc|par|al|n[º°o]?|dr|dra|prof|obs|ex|dec|res|rel|min|des|stf|stj|cf|ctb)\./gi,
      `$1${ABBR_TOKEN}`
    );

    const parts = protectedText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.replaceAll(ABBR_TOKEN, '.').trim())
      .filter((s) => s.length >= 20);

    if (parts.length > 0) {
      sentences.push(...parts);
    } else if (cleanLine.length >= 20) {
      sentences.push(cleanLine);
    }
  }

  if (sentences.length === 0) {
    const fallback = rawLines.join(' ').replace(/\s+/g, ' ').trim();
    return truncateAtWordBoundary(fallback, 450);
  }

  const nonIntroSentences = sentences.filter(
    (s) => !/^(?:para\s+respondermos|vamos\s+(?:analisar|revisar|ver)|ol[áa],?\s+pessoal|nessa\s+quest[ãa]o,?\s+vamos)\b/i.test(s)
  );
  const pool = nonIntroSentences.length > 0 ? nonIntroSentences : sentences;

  // Prioriza frase explicativa/conclusiva completa (sem cortar no meio!)
  let best = pool[0];
  let bestScore = -1;
  pool.slice(0, 8).forEach((s, idx) => {
    let score = idx === 0 ? 2 : 0;
    if (/\b(?:erro|errad[oa]|incorret[oa]|corret[oa]|portanto|logo|assim|na\s+verdade|regra|segundo|conforme|facultativ|obrigat|vedad|exige|admite|pode\s+ficar|concord[âa]ncia|art\.)\b/i.test(s)) {
      score += 4;
    }
    if (s.length >= 45 && s.length <= 360) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  });

  return truncateAtWordBoundary(best, 450);
}

export function buildLocalWrongSpanXray(question = {}) {
  const content = String(question.content || '').trim();
  const comment = String(question.teacherComment || '').trim();
  const userNote = String(question.userNote || '').trim();
  const correctChoice = String(question.correctChoice || 'C').toUpperCase();

  const traps = detectTrapTermsInText(content);
  let highlightSpan = findQuotedSpanInContent(content, comment);

  if (!highlightSpan && traps.length > 0) {
    // Escolhe a janela curta ao redor do termo-pegadinha no próprio enunciado
    const firstMatch = traps[0].matches[0];
    if (firstMatch) {
      const before = content.slice(Math.max(0, firstMatch.start - 18), firstMatch.start);
      const after = content.slice(firstMatch.end, Math.min(content.length, firstMatch.end + 26));
      const trimmedBefore = before.includes(' ') ? before.slice(before.indexOf(' ') + 1) : before;
      const lastSpace = after.lastIndexOf(' ');
      const trimmedAfter = lastSpace > 0 ? after.slice(0, lastSpace) : after;
      highlightSpan = `${trimmedBefore}${firstMatch.text}${trimmedAfter}`.trim();
      if (!content.includes(highlightSpan)) {
        highlightSpan = firstMatch.text;
      }
    }
  }

  if (!highlightSpan && content) {
    const negMatch = content.match(/\b(?:n[ãa]o\s+\w+(?:\s+\w+)?|sem\s+\w+(?:\s+\w+)?|\d+(?:[.,]\d+)?\s*(?:anos?|dias?|meses?|horas?|pontos?|%|km\/h))\b/i);
    if (negMatch) {
      highlightSpan = negMatch[0];
    } else {
      const clauses = splitStatementIntoClauses(content);
      highlightSpan = clauses.length > 0 ? clauses[clauses.length - 1].text : content.slice(0, 60);
    }
  }

  let correctedSentence = '';
  if (userNote && userNote.length >= 15) {
    correctedSentence = userNote;
  } else if (comment && comment.length >= 20) {
    correctedSentence = extractFirstGoodSentence(comment);
  } else if (correctChoice === 'E' && content) {
    let fixed = content;
    for (const [rx, rep] of TRAP_INVERSIONS) {
      if (rx.test(fixed)) {
        fixed = fixed.replace(rx, rep);
        break;
      }
    }
    correctedSentence = fixed === content
      ? `Corrija o trecho "${highlightSpan}" conforme o texto legal vigente.`
      : truncateAtWordBoundary(fixed, 450);
  } else {
    correctedSentence = truncateAtWordBoundary(content, 450);
  }

  const sig = extractLegalSignatures(question);
  const legalTag = sig.specificDevices[0]?.label || sig.laws[0]?.label || (question.canonicalSubject || question.subject || 'Regra da questão');

  return {
    highlightSpan,
    highlightKind: correctChoice === 'E' ? 'erro' : 'acerto',
    correctedSentence,
    oneLineRule: truncateAtWordBoundary(`${legalTag}: ${correctedSentence}`, 450),
    explanation: comment
      ? extractFirstGoodSentence(comment)
      : correctChoice === 'E'
        ? `O núcleo crítico da assertiva está em "${highlightSpan}", que contraria o padrão da norma.`
        : `Assertiva correta centrada em "${highlightSpan}".`,
    source: 'local',
  };
}

export async function generateWrongSpanXray(question, { forceRefresh = false, mode = 'auto' } = {}) {
  const qId = question?.id;
  if (!forceRefresh && qId) {
    const cached = getCachedAiResult(qId, 'xray');
    if (cached && (mode !== 'gemini' || cached.source === 'gemini')) return cached;
  }

  const apiKey = getStoredGeminiApiKey();
  if (mode === 'local' || !apiKey) {
    const localRes = buildLocalWrongSpanXray(question);
    if (qId) setCachedAiResult(qId, 'xray', localRes);
    return localRes;
  }

  const prompt = `Você é professor especialista em provas Cebraspe para a Polícia Rodoviária Federal (PRF).
Analise a questão abaixo e identifique:
1. "highlightSpan": cópia EXATA (mesma grafia) de um trecho curto (2 a 10 palavras) dentro do ENUNCIADO que contém o erro (se gabarito E) ou o núcleo decisivo (se gabarito C).
2. "correctedSentence": uma única frase direta em português com a regra correta em 1 linha (se gabarito E, corrigindo o erro; se C, resumindo a regra).
3. "explanation": explicação objetiva em 1-2 frases.

Disciplina: ${question.canonicalSubject || question.subject || ''}
Gabarito Oficial: ${question.correctChoice || ''}
Enunciado: ${question.content || ''}
Comentário do Professor (se houver): ${question.teacherComment || 'Não informado'}

Retorne APENAS JSON válido:
{
  "highlightSpan": "trecho exato copiado do enunciado",
  "correctedSentence": "frase corrigida em 1 linha",
  "explanation": "explicação curta"
}`;

  try {
    const parsed = await callGeminiJson(prompt, apiKey);
    const content = String(question.content || '');
    const rawSpan = String(parsed.highlightSpan || '').trim();
    const validSpan = rawSpan && content.toLowerCase().includes(rawSpan.toLowerCase())
      ? content.slice(content.toLowerCase().indexOf(rawSpan.toLowerCase()), content.toLowerCase().indexOf(rawSpan.toLowerCase()) + rawSpan.length)
      : buildLocalWrongSpanXray(question).highlightSpan;

    const result = {
      highlightSpan: validSpan,
      highlightKind: String(question.correctChoice || '').toUpperCase() === 'E' ? 'erro' : 'acerto',
      correctedSentence: String(parsed.correctedSentence || '').trim() || buildLocalWrongSpanXray(question).correctedSentence,
      oneLineRule: String(parsed.correctedSentence || '').trim(),
      explanation: String(parsed.explanation || '').trim(),
      source: 'gemini',
    };
    if (qId) setCachedAiResult(qId, 'xray', result);
    return result;
  } catch (err) {
    const fallback = buildLocalWrongSpanXray(question);
    fallback.fallbackError = err?.message || 'Erro Gemini';
    return fallback;
  }
}

export function evaluateErrorHuntSelection(question, clauses = [], clickedIndex, xrayData = null) {
  if (clickedIndex === null || clickedIndex === undefined || !Array.isArray(clauses) || clauses.length === 0) {
    return null;
  }
  const xray = xrayData || buildLocalWrongSpanXray(question);
  const spanNorm = normalizePlainText(xray.highlightSpan || '');

  let targetIndex = -1;
  if (spanNorm) {
    targetIndex = clauses.findIndex((c) => normalizePlainText(c.text).includes(spanNorm));
  }
  if (targetIndex < 0) {
    // Fallback por maior presença de termos-pegadinha
    let bestScore = -1;
    clauses.forEach((c, idx) => {
      const traps = detectTrapTermsInText(c.text).length;
      const hasNeg = /\b(?:n[ãa]o|vedad|proibid|sem|dispensa|independe)\b/i.test(c.text) ? 1 : 0;
      const sc = traps * 3 + hasNeg;
      if (sc > bestScore) {
        bestScore = sc;
        targetIndex = idx;
      }
    });
  }
  if (targetIndex < 0) targetIndex = clauses.length - 1;

  const isCorrectItem = String(question?.correctChoice || '').toUpperCase() === 'C';
  const hit = !isCorrectItem && Number(clickedIndex) === targetIndex;

  return {
    hit,
    isCorrectItem,
    clickedIndex: Number(clickedIndex),
    targetIndex,
    targetClauseText: clauses[targetIndex]?.text || '',
    highlightSpan: xray.highlightSpan,
    correctedSentence: xray.correctedSentence,
    explanation: xray.explanation,
  };
}

// ============================================================================
// #1 — Mutador de Questão (2 variações inéditas interativas)
// ============================================================================
export function buildLocalMutationFallback(question = {}) {
  const content = String(question.content || '').trim();
  const correct = String(question.correctChoice || 'C').toUpperCase();
  const flipped = correct === 'C' ? 'E' : 'C';
  const xray = buildLocalWrongSpanXray(question);

  let var1Statement = content;
  for (const [rx, rep] of TRAP_INVERSIONS) {
    if (rx.test(var1Statement)) {
      var1Statement = var1Statement.replace(rx, rep);
      break;
    }
  }
  if (var1Statement === content) {
    var1Statement = correct === 'E'
      ? `Considerando a regra vigente: ${xray.correctedSentence}`
      : `Em qualquer hipótese e sem exceções legais, ${content.charAt(0).toLowerCase()}${content.slice(1)}`;
  }

  const var2Statement = `Em regra, a norma aplicável a este tema admite exceção expressa quando não houver vedação legal específica (${xray.highlightSpan || 'regra central'}).`;

  return {
    source: 'local',
    variations: [
      {
        id: 'mut_1',
        type: 'inversao',
        badge: 'Mutação 1 · Inversão de Gabarito',
        statement: var1Statement,
        correctChoice: flipped,
        explanation: `Ao inverter o termo-chave ("${xray.highlightSpan}"), o gabarito passa para ${flipped === 'C' ? 'Certo' : 'Errado'}. Regra: ${xray.correctedSentence}`,
      },
      {
        id: 'mut_2',
        type: 'excecao',
        badge: 'Mutação 2 · Teste de Exceção',
        statement: var2Statement,
        correctChoice: 'C',
        explanation: `Variação gerada no Modo Local para checar se você domina a regra sem decorar o enunciado original. Configure sua chave Gemini (gratuita) para gerar variações jurídicas 100% inéditas.`,
      },
    ],
  };
}

export async function generateQuestionMutation(question, { forceRefresh = false, mode = 'auto' } = {}) {
  const qId = question?.id;
  if (!forceRefresh && qId) {
    const cached = getCachedAiResult(qId, 'mutator');
    if (cached && (mode !== 'gemini' || cached.source === 'gemini')) return cached;
  }

  const apiKey = getStoredGeminiApiKey();
  if (mode === 'local' || !apiKey) {
    const localRes = buildLocalMutationFallback(question);
    if (qId) setCachedAiResult(qId, 'mutator', localRes);
    return localRes;
  }

  const prompt = `Você é elaborador da banca Cebraspe para concurso da PRF.
A partir da questão original abaixo, crie EXATAMENTE 2 variações inéditas no formato Certo/Errado:
- Variação 1 ("inversao"): altere a pegadinha, prazo, condição ou número (em Física/RLM) para INVERTER o gabarito original.
- Variação 2 ("excecao"): cobre uma exceção real ou desdobramento prático da mesma regra/artigo.

Disciplina: ${question.canonicalSubject || question.subject || ''}
Assunto: ${question.topic || ''}
Gabarito original: ${question.correctChoice || ''}
Enunciado original: ${question.content || ''}
Comentário do Professor: ${question.teacherComment || 'Não informado'}

Retorne APENAS JSON válido:
{
  "variations": [
    {
      "type": "inversao",
      "badge": "Inversão da Pegadinha",
      "statement": "novo enunciado completo estilo Cebraspe",
      "correctChoice": "C",
      "explanation": "por que o gabarito é C ou E"
    },
    {
      "type": "excecao",
      "badge": "Exceção da Regra",
      "statement": "segundo enunciado inédito estilo Cebraspe",
      "correctChoice": "E",
      "explanation": "fundamentação objetiva"
    }
  ]
}`;

  try {
    const parsed = await callGeminiJson(prompt, apiKey);
    const list = Array.isArray(parsed?.variations) ? parsed.variations.slice(0, 2) : [];
    if (list.length === 0) throw new Error('Resposta vazia do Mutador');

    const result = {
      source: 'gemini',
      variations: list.map((v, idx) => ({
        id: `mut_${idx + 1}`,
        type: v.type || (idx === 0 ? 'inversao' : 'excecao'),
        badge: v.badge || (idx === 0 ? 'Mutação 1 · Inversão' : 'Mutação 2 · Exceção'),
        statement: String(v.statement || '').trim(),
        correctChoice: String(v.correctChoice || 'C').toUpperCase().startsWith('E') ? 'E' : 'C',
        explanation: String(v.explanation || '').trim(),
      })),
    };
    if (qId) setCachedAiResult(qId, 'mutator', result);
    return result;
  } catch (err) {
    const fallback = buildLocalMutationFallback(question);
    fallback.fallbackError = err?.message || 'Erro Gemini';
    return fallback;
  }
}

// ============================================================================
// #9 — "Advogado do Diabo" (Contra-argumentação rápida)
// ============================================================================
export function buildLocalDevilsAdvocateFallback(question = {}) {
  const xray = buildLocalWrongSpanXray(question);
  const correct = String(question.correctChoice || 'C').toUpperCase();
  const subj = question.canonicalSubject || question.subject || 'esta disciplina';

  return {
    source: 'local',
    challenge: `Advogado do Diabo (${subj}): "Mas se aplicarmos a interpretação extensiva ignorando o trecho '${xray.highlightSpan}', o gabarito não deveria ser ${correct === 'C' ? 'ERRADO' : 'CERTO'}?"`,
    options: [
      {
        id: 'manter',
        label: `Não! O gabarito permanece ${correct === 'C' ? 'CERTO' : 'ERRADO'}: ${truncateAtWordBoundary(xray.correctedSentence, 105)}`,
        isCorrect: true,
      },
      {
        id: 'ceder',
        label: `Faz sentido, na dúvida a interpretação extensiva mudaria o gabarito.`,
        isCorrect: false,
      },
    ],
    verdict: `Firmeza mantida! Em ${subj}, a banca Cebraspe cobra a literalidade/jurisprudência consolidada sem ampliações indevidas.`,
    takeaway: xray.correctedSentence,
  };
}

export async function generateDevilsAdvocate(question, { forceRefresh = false, mode = 'auto' } = {}) {
  const qId = question?.id;
  if (!forceRefresh && qId) {
    const cached = getCachedAiResult(qId, 'devil');
    if (cached && (mode !== 'gemini' || cached.source === 'gemini')) return cached;
  }

  const apiKey = getStoredGeminiApiKey();
  if (mode === 'local' || !apiKey) {
    const localRes = buildLocalDevilsAdvocateFallback(question);
    if (qId) setCachedAiResult(qId, 'devil', localRes);
    return localRes;
  }

  const prompt = `Você é um examinador rigoroso ("Advogado do Diabo") testando se o candidato da PRF realmente domina a questão ou só chutou.
Lance 1 contra-argumento plausível e capcioso tentando fazer o aluno duvidar do gabarito oficial, com EXATAMENTE 2 opções de resposta (1 correta mantendo o fundamento real, 1 errada caindo na armadilha).

Disciplina: ${question.canonicalSubject || question.subject || ''}
Gabarito Oficial: ${question.correctChoice || ''}
Enunciado: ${question.content || ''}
Comentário do Professor: ${question.teacherComment || 'Não informado'}

Retorne APENAS JSON válido:
{
  "challenge": "pergunta curta e provocadora do advogado do diabo",
  "options": [
    { "id": "opt_1", "label": "resposta curta", "isCorrect": true },
    { "id": "opt_2", "label": "armadilha plausível", "isCorrect": false }
  ],
  "verdict": "explicação de por que a opção correta vence o contra-argumento",
  "takeaway": "regra de ouro em 1 linha"
}`;

  try {
    const parsed = await callGeminiJson(prompt, apiKey);
    const opts = Array.isArray(parsed?.options) ? parsed.options.slice(0, 2) : [];
    if (!parsed?.challenge || opts.length < 2) throw new Error('Resposta incompleta');

    const result = {
      source: 'gemini',
      challenge: String(parsed.challenge).trim(),
      options: opts.map((o, idx) => ({
        id: String(o.id || `opt_${idx + 1}`),
        label: String(o.label || '').trim(),
        isCorrect: Boolean(o.isCorrect),
      })),
      verdict: String(parsed.verdict || '').trim(),
      takeaway: String(parsed.takeaway || '').trim(),
    };
    if (qId) setCachedAiResult(qId, 'devil', result);
    return result;
  } catch (err) {
    const fallback = buildLocalDevilsAdvocateFallback(question);
    fallback.fallbackError = err?.message || 'Erro Gemini';
    return fallback;
  }
}

// ============================================================================
// #14 — "Aplicar em Ocorrência" (Lei Seca -> Caso Prático Policial na BR)
// ============================================================================
export function isOccurrenceRecommended(question = {}) {
  const hay = normalizePlainText(`${question.bloco || ''} ${question.canonicalSubject || ''} ${question.subject || ''}`);
  return /\b(?:bloco ii|bloco iii|transito|ctb|contran|penal|processual|constitucional|administrativo|direitos humanos|legislacao|etica)\b/.test(hay);
}

export function buildLocalOccurrenceFallback(question = {}) {
  const sig = extractLegalSignatures(question);
  const legalTag = sig.specificDevices[0]?.label || sig.laws[0]?.label || (question.canonicalSubject || question.subject || 'Legislação PRF');
  const xray = buildLocalWrongSpanXray(question);
  const isCTB = /transito|ctb|contran|9503/i.test(normalizePlainText(`${question.canonicalSubject || ''} ${question.subject || ''}`));

  return {
    source: 'local',
    highway: isCTB ? 'BR-101 · Posto PRF' : 'BR-116 · Comando de Abordagem',
    scenario: `Durante fiscalização de rotina na rodovia, a equipe PRF depara-se com ocorrência envolvendo diretamente o tema "${legalTag}".`,
    assertion: `Nessa abordagem, a equipe deve aplicar exatamente a regra: "${xray.correctedSentence}"`,
    correctChoice: 'C',
    legalBasis: legalTag,
    explanation: `Aplicação prática da regra central (${legalTag}). Configure sua chave Gemini para gerar ocorrências policiais inéditas com narrativa detalhada para cada questão.`,
  };
}

export async function generateBrOccurrenceCase(question, { forceRefresh = false, mode = 'auto' } = {}) {
  const qId = question?.id;
  if (!forceRefresh && qId) {
    const cached = getCachedAiResult(qId, 'occurrence');
    if (cached && (mode !== 'gemini' || cached.source === 'gemini')) return cached;
  }

  const apiKey = getStoredGeminiApiKey();
  if (mode === 'local' || !apiKey) {
    const localRes = buildLocalOccurrenceFallback(question);
    if (qId) setCachedAiResult(qId, 'occurrence', localRes);
    return localRes;
  }

  const prompt = `Você é instrutor operacional da Polícia Rodoviária Federal (PRF).
Transforme a regra jurídica/técnica da questão abaixo em uma OCORRÊNCIA POLICIAL HIPOTÉTICA realista em uma rodovia federal (BR-101, BR-116, BR-040, etc.), finalizando com uma assertiva estilo Certo/Errado para o aluno julgar a conduta da equipe PRF.

Disciplina: ${question.canonicalSubject || question.subject || ''}
Assunto: ${question.topic || ''}
Gabarito da questão-base: ${question.correctChoice || ''}
Enunciado original: ${question.content || ''}
Comentário do Professor: ${question.teacherComment || 'Não informado'}

Retorne APENAS JSON válido:
{
  "highway": "BR-101 · Trecho/Posto",
  "scenario": "narrativa curta e realista da abordagem PRF (2-3 linhas)",
  "assertion": "assertiva estilo Cebraspe julgando a conduta/medida da equipe",
  "correctChoice": "C",
  "legalBasis": "artigo / lei / súmula aplicável",
  "explanation": "explicação prática do gabarito"
}`;

  try {
    const parsed = await callGeminiJson(prompt, apiKey);
    if (!parsed?.scenario || !parsed?.assertion) throw new Error('Resposta incompleta');

    const result = {
      source: 'gemini',
      highway: String(parsed.highway || 'BR-101 · Operação PRF').trim(),
      scenario: String(parsed.scenario).trim(),
      assertion: String(parsed.assertion).trim(),
      correctChoice: String(parsed.correctChoice || 'C').toUpperCase().startsWith('E') ? 'E' : 'C',
      legalBasis: String(parsed.legalBasis || question.canonicalSubject || 'Legislação PRF').trim(),
      explanation: String(parsed.explanation || '').trim(),
    };
    if (qId) setCachedAiResult(qId, 'occurrence', result);
    return result;
  } catch (err) {
    const fallback = buildLocalOccurrenceFallback(question);
    fallback.fallbackError = err?.message || 'Erro Gemini';
    return fallback;
  }
}
