// Detector de "Acerto por Sorte" (#21): identifica o eixo real do erro em itens Cebraspe (gabarito Errado)

export const ERROR_AXES = {
  prazo_numero: {
    id: 'prazo_numero',
    label: 'Prazo / Número / Cálculo',
    shortLabel: 'Prazo / Número',
    icon: '⏱️',
  },
  competencia_sujeito: {
    id: 'competencia_sujeito',
    label: 'Competência / Sujeito / Órgão',
    shortLabel: 'Competência / Sujeito',
    icon: '👤',
  },
  excecao_restricao: {
    id: 'excecao_restricao',
    label: 'Exceção / Vedação / Absoluto',
    shortLabel: 'Exceção / Vedação',
    icon: '🚫',
  },
  conceito_regra: {
    id: 'conceito_regra',
    label: 'Conceito / Regra / Classificação',
    shortLabel: 'Conceito / Regra',
    icon: '📘',
  },
};

const AXIS_PATTERNS = {
  prazo_numero: [
    /\b\d+\s*(?:dias?|mes(?:es)?|anos?|horas?|minutos?|segundos?|km\/h|m\/s|metros?|pontos?|%|por\s+cento)\b/gi,
    /\bprazos?\b|\bdecadencial\b|\bprescri[çc][aã]o\b|\bquinquenal\b|\bbienal\b|\bdi[aá]ri[oa]s?\b|\bmetade\b|\bdobro\b|\btriplo\b|\bpercentual\b|\bm[ií]nim[oa]\b|\bm[aá]xim[oa]\b|\bsuspens[aã]o\s+de\s+\d+/gi,
    /\bvelocidade\b|\bacelera[çc][aã]o\b|\bdist[aâ]ncia\b|\bdeslocamento\b|\b[aá]rea\s+sob\b|\bgr[aá]fico\b|\bm\/s²\b/gi,
  ],
  competencia_sujeito: [
    /\b(?:compet[eê]ncia|atribui[çc][aã]o|privativ[oa]|exclusiv[oa]\s+d[oa]|indevid[oa]\s+ao|cabe\s+a[o]?|incumbe)\b/gi,
    /\b(?:uni[aã]o|estado|munic[ií]pio|distrito\s+federal|contran|denatran|senatran|detran|cetran|prf|pol[ií]cia\s+(?:rodovi[aá]ria|federal|civil|militar)|delegado|juiz|minist[eé]rio\s+p[uú]blico|presidente|congresso|senado|c[aâ]mara)\b/gi,
    /\b(?:sujeito\s+(?:ativo|passivo)|agente\s+(?:p[uú]blico|de\s+tr[aâ]nsito)|autoridade|servidor|condutor|propriet[aá]rio)\b/gi,
  ],
  excecao_restricao: [
    /\b(?:exce[çc][aã]o|excepcionalmente|ressalvad[oa]s?|salvo|exceto|vedad[oa]s?|veda[rm]?|proibid[oa]s?|pro[ií]b[ei]m?|imped[ei]m?|inadmiss[ií]vel|imprescind[ií]vel|dispens[aá]vel|indispens[aá]vel)\b/gi,
    /\b(?:sempre|nunca|jamais|em\s+qualquer\s+hip[oó]tese|independentemente|exclusivamente|unicamente|somente|apenas|t[aã]o\s+somente|em\s+regra|permitid[oa])\b/gi,
    /\b(?:n[aã]o\s+(?:se\s+aplica|cabe|admite|depende|exige|constitui|configura|admite|permite)|ao\s+contr[aá]rio|inverteu)\b/gi,
  ],
  conceito_regra: [
    /\b(?:conceito|defini[çc][aã]o|natureza\s+jur[ií]dica|esp[eé]cie|modalidade|classifica[çc][aã]o|princ[ií]pio|requisito|elemento|tipicidade|culpabilidade|ilicitude|excludente)\b/gi,
    /\b(?:crime|contraven[çc][aã]o|infra[çc][aã]o\s+(?:grav[ií]ssima|grave|m[eé]dia|leve)|penalidade|medida\s+administrativa|progressiv[oa]|retr[oó]grad[oa]|acelerad[oa]|retardad[oa])\b/gi,
    /\b(?:trata-se\s+de|configura|caracteriza|equivale|distingue-se|confunde-se|n[aã]o\s+[eé]\s+sin[oô]nimo)\b/gi,
  ],
};

function scoreTextByAxis(text = '') {
  const scores = {
    prazo_numero: 0,
    competencia_sujeito: 0,
    excecao_restricao: 0,
    conceito_regra: 0,
  };
  const matchedCues = {
    prazo_numero: [],
    competencia_sujeito: [],
    excecao_restricao: [],
    conceito_regra: [],
  };
  if (!text || typeof text !== 'string') return { scores, matchedCues };

  Object.entries(AXIS_PATTERNS).forEach(([axisId, patterns]) => {
    patterns.forEach((rx) => {
      rx.lastIndex = 0;
      const matches = text.match(rx);
      if (matches && matches.length > 0) {
        scores[axisId] += Math.min(4, matches.length);
        matches.slice(0, 3).forEach((m) => {
          const clean = String(m || '').trim();
          if (clean && !matchedCues[axisId].includes(clean)) {
            matchedCues[axisId].push(clean);
          }
        });
      }
    });
  });

  return { scores, matchedCues };
}

function extractEvidenceSnippet(sourceText = '', cues = []) {
  const cleanText = String(sourceText || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) return '';
  const sentences = cleanText.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
  for (const cue of cues) {
    const lowCue = cue.toLowerCase();
    const found = sentences.find((s) => s.toLowerCase().includes(lowCue));
    if (found) {
      return found.length > 140 ? `${found.slice(0, 137)}...` : found;
    }
  }
  const first = sentences[0] || cleanText;
  return first.length > 140 ? `${first.slice(0, 137)}...` : first;
}

function stableHash(str = '') {
  let h = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function analyzeQuestionErrorFocus(qData = {}) {
  const teacherComment = String(qData?.teacherComment || '');
  const userNote = String(qData?.userNote || '');
  const content = String(qData?.content || '');

  const commentRes = scoreTextByAxis(teacherComment);
  const noteRes = scoreTextByAxis(userNote);
  const contentRes = scoreTextByAxis(content);

  const axisIds = Object.keys(ERROR_AXES);
  const totalScores = {};
  axisIds.forEach((id) => {
    totalScores[id] =
      commentRes.scores[id] * 2.5 +
      noteRes.scores[id] * 2.2 +
      contentRes.scores[id] * 1.0;
  });

  const ranked = axisIds
    .slice()
    .sort((a, b) => totalScores[b] - totalScores[a] || a.localeCompare(b));

  const topId = totalScores[ranked[0]] > 0 ? ranked[0] : 'conceito_regra';
  const topScore = totalScores[topId] || 0;

  const acceptedAxisIds = [topId];
  ranked.slice(1).forEach((id) => {
    if (topScore > 0 && totalScores[id] >= topScore * 0.7) {
      acceptedAxisIds.push(id);
    }
  });

  const hasCommentOrNoteSignal = axisIds.some(
    (id) => commentRes.scores[id] > 0 || noteRes.scores[id] > 0
  );
  const hasDiagnosticSignal = Boolean(hasCommentOrNoteSignal || topScore >= 2);

  const topCues = [
    ...commentRes.matchedCues[topId],
    ...noteRes.matchedCues[topId],
    ...contentRes.matchedCues[topId],
  ];
  const evidenceSource = commentRes.scores[topId] > 0
    ? teacherComment
    : (noteRes.scores[topId] > 0 ? userNote : '');
  const evidenceSnippet = extractEvidenceSnippet(evidenceSource, topCues);

  // Seleciona 3 chips (eixo esperado + 2 melhores distratores), em ordem determinística por ID
  const distractorPool = ranked.filter((id) => id !== topId).slice(0, 2);
  const selectedIds = [topId, ...distractorPool];
  const seed = stableHash(qData?.id || content);
  const orderedIds = selectedIds.slice().sort((a, b) => {
    const ha = (stableHash(a) ^ seed) % 97;
    const hb = (stableHash(b) ^ seed) % 97;
    return ha - hb;
  });

  return {
    expectedAxisId: topId,
    acceptedAxisIds,
    hasDiagnosticSignal,
    evidenceSnippet,
    chips: orderedIds.map((id) => ERROR_AXES[id]),
  };
}

export function evaluateLuckyHitAudit(analysis, pickedAxisId) {
  if (!pickedAxisId) return null;

  if (pickedAxisId === 'unsure') {
    return {
      isLuckyHit: true,
      confirmed: false,
      expectedAxis: ERROR_AXES[analysis?.expectedAxisId || 'conceito_regra'],
      pickedAxis: null,
      evidenceSnippet: analysis?.evidenceSnippet || '',
      reason: 'Você sinalizou que não lembrava o motivo exato do erro — mantendo intervalo curto para fixação real.',
    };
  }

  const pickedAxis = ERROR_AXES[pickedAxisId] || null;

  if (!analysis?.hasDiagnosticSignal) {
    return {
      isLuckyHit: false,
      confirmed: true,
      expectedAxis: pickedAxis || ERROR_AXES.conceito_regra,
      pickedAxis,
      evidenceSnippet: '',
      reason: 'Motivo registrado para sua revisão.',
    };
  }

  if (Array.isArray(analysis.acceptedAxisIds) && analysis.acceptedAxisIds.includes(pickedAxisId)) {
    return {
      isLuckyHit: false,
      confirmed: true,
      expectedAxis: ERROR_AXES[analysis.expectedAxisId],
      pickedAxis,
      evidenceSnippet: analysis.evidenceSnippet || '',
      reason: 'Motivo confirmado com o gabarito comentado!',
    };
  }

  const expectedAxis = ERROR_AXES[analysis.expectedAxisId] || ERROR_AXES.conceito_regra;
  return {
    isLuckyHit: true,
    confirmed: false,
    expectedAxis,
    pickedAxis,
    evidenceSnippet: analysis.evidenceSnippet || '',
    reason: `Possível acerto por sorte: você marcou "${pickedAxis?.shortLabel || pickedAxisId}", mas o erro aponta para "${expectedAxis.shortLabel}".`,
  };
}
