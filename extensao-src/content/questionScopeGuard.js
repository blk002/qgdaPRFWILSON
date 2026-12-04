// Guarda determinística local anti-contaminação de escopo de aula (Camada 1 — 0 ms, offline).
// Compartilhada entre a extensão Chrome (curatedQuestionSelector / background) e o Web App (curatedScopeAudit).

export function normalizeScopeGuardText(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

const TITLE_PREFIX_NOISE_RE = /^(?:revisao|revisao final|aula\s*\d+|bloco\s*\d+|modulo\s*\d+|parte\s*\d+|foco\s*cebraspe|exercicios?|fixacao)\s*[:\-–—]?\s*/i;

const GENERIC_LESSON_PHRASES = new Set([
  'revisao',
  'simulado',
  'exercicios',
  'exercicio',
  'questoes',
  'introducao',
  'conceitos iniciais',
  'nocoes gerais',
  'teoria geral',
  'aspectos gerais',
  'parte 1',
  'parte 2',
  'parte 3',
]);

const UNAMBIGUOUS_SINGLE_WORD_TOPICS = new Set([
  'crase',
  'proclise',
  'enclise',
  'mesoclise',
  'torricelli',
  'termodinamica',
  'eletrostatica',
  'eletrodinamica',
  'eletromagnetismo',
  'magnetismo',
  'optica',
  'ondulatoria',
  'acustica',
  'hidrostatica',
  'hidrodinamica',
  'gravitacao',
  'calorimetria',
  'estatica',
  'logaritmo',
  'logaritmos',
  'trigonometria',
  'matrizes',
  'determinantes',
  'combinatoria',
  'probabilidade',
]);

const IDEALIZATION_EXCLUSION_PATTERNS = [
  /\bdesprezando(?:-se)?\s+(?:qualquer\s+tipo\s+de\s+|todo(?:s)?\s+(?:os?\s+)?|os?\s+|as?\s+|a\s+|o\s+)?(?:atritos?|forca(?:s)?\s+de\s+atrito|resistencia\s+do\s+ar|forcas?\s+dissipativas?|efeitos?\s+(?:do\s+ar|dissipativos?))\b/g,
  /\bdespreze(?:-se)?\s+(?:qualquer\s+tipo\s+de\s+|o\s+|a\s+|os\s+|as\s+)?(?:atritos?|forca(?:s)?\s+de\s+atrito|resistencia\s+do\s+ar|forcas?\s+dissipativas?)\b/g,
  /\bsem\s+(?:qualquer\s+(?:tipo\s+de\s+)?)?(?:atritos?|resistencia\s+do\s+ar|forcas?\s+dissipativas?)\b/g,
  /\b(?:atritos?|resistencia\s+do\s+ar|forcas?\s+dissipativas?)\s+(?:e\s+|seja\s+|considerad[ao]s?\s+|sao\s+|for\s+)?despreziv(?:el|eis)\b/g,
  /\bna\s+ausencia\s+de\s+(?:atritos?|resistencia\s+do\s+ar|forcas?\s+dissipativas?)\b/g,
];

export function stripIdealizationNegations(normText = '') {
  let out = String(normText || '');
  for (const re of IDEALIZATION_EXCLUSION_PATTERNS) {
    out = out.replace(re, ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Extrai frases de tópicos futuros da mesma disciplina que o aluno ainda NÃO estudou.
 * @param {string[]} futureLessonTitles
 * @param {string} currentLessonTitle
 * @returns {string[]}
 */
export function extractFutureLessonPhrases(futureLessonTitles = [], currentLessonTitle = '') {
  const currentNorm = normalizeScopeGuardText(currentLessonTitle).replace(TITLE_PREFIX_NOISE_RE, '').trim();
  const phrases = new Set();

  for (const rawTitle of Array.isArray(futureLessonTitles) ? futureLessonTitles : []) {
    const clean = normalizeScopeGuardText(rawTitle)
      .replace(TITLE_PREFIX_NOISE_RE, '')
      .replace(/\(\s*(?:parte|aula|bloco)?\s*\d+\s*\)/g, '')
      .trim();
    if (!clean) continue;

    const segments = [
      clean,
      ...clean.split(/[:\-–—/|;,]+/).map((s) => s.trim()),
    ];

    for (const seg of segments) {
      const normalized = seg.replace(TITLE_PREFIX_NOISE_RE, '').trim();
      if (!normalized || GENERIC_LESSON_PHRASES.has(normalized)) continue;
      const meaningfulWords = normalized.split(/\s+/).filter((w) => w.length >= 3);
      if (meaningfulWords.length <= 1) {
        if (!UNAMBIGUOUS_SINGLE_WORD_TOPICS.has(normalized)) continue;
      } else if (normalized.length < 8) {
        continue;
      }
      if (currentNorm && (currentNorm === normalized || currentNorm.includes(normalized))) continue;
      phrases.add(normalized);
    }
  }

  return Array.from(phrases);
}

/**
 * Regras de contaminação específicas por tema/aula.
 * Cada regra só ativa quando `matchesLesson(scopeNorm)` é verdadeiro e `allowIfLessonMentions` NÃO está no escopo atual.
 */
const DOMAIN_CONTAMINATION_RULES = [
  // ======================== FÍSICA — CINEMÁTICA ========================
  {
    id: 'fisica_queda_livre_vs_lancamentos',
    matchesLesson: (s) => /\bqueda livre\b/.test(s),
    allowIfLessonMentions: (s) =>
      /\blancamento\b|\bmovimento vertical\b|\btiro\b|\bobliquo\b|\bhorizontal\b|\bprojetil\b/.test(s),
    forbiddenPatterns: [
      {
        re: /\b(?:lancad[ao]s?|atirad[ao]s?|disparad[ao]s?|arremessad[ao]s?|chutad[ao]s?|jogad[ao]s?|rebolad[ao]s?)\s+(?:verticalmente\s+)?para\s+cima\b/,
        reason: 'Cobra Lançamento Vertical para Cima (tema posterior à Queda Livre)',
      },
      {
        re: /\blancamento\s+vertical\s+para\s+cima\b|\bsubida\s+vertical\b|\btempo\s+de\s+subida\b|\baltura\s+maxima\b/,
        reason: 'Cobra Lançamento Vertical para Cima (tema posterior à Queda Livre)',
      },
      {
        re: /\b(?:lancad[ao]s?|atirad[ao]s?|arremessad[ao]s?|disparad[ao]s?|jogad[ao]s?|rebolad[ao]s?)\s+horizontalmente\b/,
        reason: 'Cobra Lançamento Horizontal (tema posterior à Queda Livre)',
      },
      {
        re: /\blancamento\s+horizontal\b|\balcance\s+horizontal\b|\bdistancia\s+horizontal\b|\bvelocidade\s+horizontal\b|\bcomponente\s+horizontal\b/,
        reason: 'Cobra Lançamento Horizontal (tema posterior à Queda Livre)',
      },
      {
        re: /\blancamento\s+obliquo\b|\bmovimento\s+parabolico\b|\btrajetoria\s+parabolica\b|\bangulo\s+de\s+lancamento\b|\bangulo\b[^.]{0,40}\bcom\s+a\s+(?:horizontal|vertical|superficie|solo)\b|\b(?:forma|fazendo|sob|com)\s+(?:um\s+)?angulo\b[^.]{0,30}(?:°|&deg;|graus|rad)\b|\belevacao\s+de\s+\d+\s*(?:graus|°|&deg;)?\b|\b(?:sen|cos|tg)\s*(?:\(|de\s+)?\d+/,
        reason: 'Cobra Lançamento Oblíquo / decomposição vetorial',
      },
      {
        re: /\bforca\s+de\s+atrasto\b|\bresistencia\s+do\s+ar\s+nao\s+(?:e|seja)\s+desprezivel\b|\bvelocidade\s+terminal\b/,
        reason: 'Cobra resistência do ar / velocidade terminal (fora de queda livre ideal)',
      },
    ],
  },
  {
    id: 'fisica_lancamento_vertical_vs_2d',
    matchesLesson: (s) => /\blancamento vertical\b|\bmovimento vertical\b/.test(s) && !/\bqueda livre\b/.test(s),
    allowIfLessonMentions: (s) => /\bhorizontal\b|\bobliquo\b|\bparabol/.test(s),
    forbiddenPatterns: [
      {
        re: /\b(?:lancad[ao]s?|atirad[ao]s?)\s+horizontalmente\b|\blancamento\s+horizontal\b|\balcance\s+horizontal\b/,
        reason: 'Cobra Lançamento Horizontal (2D)',
      },
      {
        re: /\blancamento\s+obliquo\b|\bmovimento\s+parabolico\b|\bangulo\s+de\s+lancamento\b/,
        reason: 'Cobra Lançamento Oblíquo (2D)',
      },
    ],
  },
  {
    id: 'fisica_lancamento_horizontal_vs_obliquo',
    matchesLesson: (s) => /\blancamento horizontal\b/.test(s),
    allowIfLessonMentions: (s) => /\bobliquo\b|\bparabol/.test(s),
    forbiddenPatterns: [
      {
        re: /\blancamento\s+obliquo\b|\bmovimento\s+parabolico\b|\btrajetoria\s+parabolica\b|\bangulo\s+de\s+lancamento\b|\bangulo\b[^.]{0,40}\bcom\s+a\s+(?:horizontal|vertical|superficie|solo)\b|\b(?:sen|cos|tg)\s*(?:\(|de\s+)?\d+|\baltura\s+maxima\s+atingida\s+no\s+lancamento\s+obliquo\b/,
        reason: 'Cobra Lançamento Oblíquo (tema posterior ao Lançamento Horizontal)',
      },
    ],
  },
  {
    id: 'fisica_mru_vs_mruv_dinamica',
    matchesLesson: (s) =>
      /\bmru\b|\bmovimento retilineo uniforme\b|\bmovimento uniforme\b/.test(s) &&
      !/\bmruv\b|\bvariado\b|\bacelerad/.test(s),
    allowIfLessonMentions: (s) => /\bmruv\b|\bvariado\b|\baceleracao\b|\btorricelli\b|\bnewton\b|\benergia\b/.test(s),
    forbiddenPatterns: [
      {
        re: /\bmovimento\s+(?:retilineo\s+)?uniformemente\s+variado\b|\bmruv\b|\bequacao\s+de\s+torricelli\b/,
        reason: 'Cobra MRUV / Torricelli (tema posterior ao MRU)',
      },
      {
        re: /\b(?:segunda\s+lei\s+de\s+newton|forca\s+resultante|forca\s+de\s+atrito|energia\s+cinetica|energia\s+potencial|quantidade\s+de\s+movimento|impulso)\b/,
        reason: 'Cobra Dinâmica / Energia / Impulso (tema posterior à Cinemática básica)',
      },
    ],
  },
  {
    id: 'fisica_mruv_vs_dinamica_circular',
    matchesLesson: (s) => /\bmruv\b|\buniformemente variado\b/.test(s),
    allowIfLessonMentions: (s) => /\bnewton\b|\bdinamica\b|\benergia\b|\bcircular\b|\bmcu\b/.test(s),
    forbiddenPatterns: [
      {
        re: /\bmovimento\s+circular\b|\bvelocidade\s+angular\b|\baceleracao\s+centripeta\b|\bforca\s+centripeta\b/,
        reason: 'Cobra Movimento Circular / Força Centrípeta',
      },
      {
        re: /\blei\s+de\s+newton\b|\bforca\s+de\s+atrito\b|\benergia\s+cinetica\b|\benergia\s+mecanica\b|\btrabalho\s+da\s+forca\b/,
        reason: 'Cobra Dinâmica / Trabalho e Energia',
      },
    ],
  },

  // ======================== PORTUGUÊS — SINTAXE & MORFOLOGIA ========================
  {
    id: 'port_sujeito_vs_outros_termos',
    matchesLesson: (s) => /\bsujeito\b/.test(s) && !/\bpredicado\b|\bcomplemento\b|\bcrase\b|\bconcordancia\b|\bregencia\b/.test(s),
    allowIfLessonMentions: (s) => /\bvoz\b|\bapassivador|\bconcordancia\b|\btransitividade\b/.test(s),
    forbiddenPatterns: [
      {
        re: /\b(?:regencia\s+verbal|regencia\s+nominal|uso\s+da\s+crase|acento\s+indicativo\s+de\s+crase|colocacao\s+pronominal|proclise|enclise|mesoclise)\b/,
        reason: 'Cobra Regência / Crase / Colocação Pronominal (tema posterior)',
      },
      {
        re: /\b(?:oracao\s+subordinada\s+adverbial|oracao\s+subordinada\s+adjetiva|periodo\s+composto\s+por\s+coordenacao)\b/,
        reason: 'Cobra Período Composto (tema posterior à análise de Sujeito)',
      },
    ],
  },
  {
    id: 'port_predicado_complementos_vs_avancados',
    matchesLesson: (s) => /\bpredicado\b|\bcomplemento|\btransitividade\b/.test(s) && !/\bcrase\b|\bregencia\b/.test(s),
    allowIfLessonMentions: (s) => /\bcrase\b|\bregencia\b|\bcolocacao\b|\bsubordinad/.test(s),
    forbiddenPatterns: [
      {
        re: /\b(?:acento\s+indicativo\s+de\s+crase|proclise|enclise|mesoclise|oracoes\s+reduzidas)\b/,
        reason: 'Cobra Crase / Colocação Pronominal / Orações Reduzidas',
      },
    ],
  },
  {
    id: 'port_pronomes_vs_colocacao_crase',
    matchesLesson: (s) => /\bpronomes?\b/.test(s) && !/\bcolocacao\b|\bproclise\b|\benclise\b|\bmesoclise\b/.test(s),
    allowIfLessonMentions: (s) => /\bcolocacao\b|\bproclise\b|\benclise\b|\bmesoclise\b|\bcoesao\b/.test(s),
    forbiddenPatterns: [
      {
        re: /\b(?:colocacao\s+pronominal|proclise|enclise|mesoclise)\b/,
        reason: 'Cobra Colocação Pronominal (tema específico posterior)',
      },
    ],
  },
];

function buildQuestionSearchableText(q = {}) {
  const parts = [
    q.supportingContent,
    q.supporting_content,
    q.supportingText,
    q.supporting_text,
    q.content,
    q.text,
    q.enunciado,
    q.statement,
  ];
  if (Array.isArray(q.alternatives)) {
    for (const alt of q.alternatives) {
      if (typeof alt === 'string') parts.push(alt);
      else if (alt && typeof alt.text === 'string') parts.push(alt.text);
    }
  }
  return normalizeScopeGuardText(parts.filter(Boolean).join(' '));
}

function buildScopeText(scopeContext = {}) {
  const parts = [
    scopeContext.topicName,
    scopeContext.title,
    ...(Array.isArray(scopeContext.lessonNames) ? scopeContext.lessonNames : []),
    scopeContext.rawIndexText,
    ...(Array.isArray(scopeContext.subtopics)
      ? scopeContext.subtopics.map((s) => (typeof s === 'string' ? s : s?.name || ''))
      : []),
  ];
  return normalizeScopeGuardText(parts.filter(Boolean).join(' '));
}

/**
 * Avalia se uma questão está contaminada por temas que extrapolam o escopo da aula atual
 * (seja por regras de domínio curadas ou por títulos de aulas futuras não estudadas).
 *
 * @param {object} question
 * @param {object} scopeContext
 * @returns {{ contaminated: boolean, reason: string, ruleId: string | null }}
 */
export function evaluateQuestionScopeContamination(question, scopeContext = {}) {
  if (!question || typeof question !== 'object') {
    return { contaminated: false, reason: '', ruleId: null };
  }

  const qIdUpper = String(question.id || '').trim().toUpperCase();
  if (
    qIdUpper &&
    Array.isArray(scopeContext.allowQuestionIds) &&
    scopeContext.allowQuestionIds.some((id) => String(id || '').trim().toUpperCase() === qIdUpper)
  ) {
    return { contaminated: false, reason: '', ruleId: null };
  }

  const scopeNorm = buildScopeText(scopeContext);
  if (!scopeNorm) {
    return { contaminated: false, reason: '', ruleId: null };
  }

  const qText = buildQuestionSearchableText(question);
  if (!qText) {
    return { contaminated: false, reason: '', ruleId: null };
  }
  const qTextEffective = stripIdealizationNegations(qText);

  // 1) Regras determinísticas de domínio
  for (const rule of DOMAIN_CONTAMINATION_RULES) {
    if (!rule.matchesLesson(scopeNorm)) continue;
    if (rule.allowIfLessonMentions && rule.allowIfLessonMentions(scopeNorm)) continue;

    for (const pattern of rule.forbiddenPatterns) {
      const targetText = /resistencia\\s\+do\\s\+ar\\s\+nao/.test(pattern.re.source) ? qText : qTextEffective;
      if (pattern.re.test(targetText)) {
        return {
          contaminated: true,
          reason: pattern.reason,
          ruleId: rule.id,
        };
      }
    }
  }

  // 2) Bloqueio dinâmico por aulas futuras da mesma disciplina
  const futurePhrases = Array.isArray(scopeContext.futureLessonPhrases)
    ? scopeContext.futureLessonPhrases
    : extractFutureLessonPhrases(scopeContext.futureLessonTitles || [], scopeContext.topicName || scopeContext.title || '');

  for (const rawPhrase of futurePhrases) {
    const phrase = normalizeScopeGuardText(rawPhrase);
    if (!phrase || phrase.length < 5) continue;
    if (scopeNorm.includes(phrase)) continue;

    // Exige match por fronteira de palavra para evitar falsos positivos em substrings
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const phraseRe = new RegExp(`(?:^|\\s|[.,;:(])${escaped}(?:$|\\s|[.,;:)])`, 'i');
    if (phraseRe.test(qTextEffective)) {
      return {
        contaminated: true,
        reason: `Menciona tema de aula futura ainda não estudada: "${rawPhrase}"`,
        ruleId: 'dynamic_future_lesson',
      };
    }
  }

  return { contaminated: false, reason: '', ruleId: null };
}

/**
 * Gera uma palavra-chave segura para fallback via `raw_text` na API do Caveira
 * quando o subtópico vier contaminado/escasso.
 */
export function extractRawTextFallbackQuery(scopeContext = {}) {
  const candidates = [
    scopeContext.topicName,
    ...(Array.isArray(scopeContext.lessonNames) ? scopeContext.lessonNames : []),
    scopeContext.title,
  ];
  for (const raw of candidates) {
    const clean = normalizeScopeGuardText(raw)
      .replace(/\([^)]*\)/g, ' ')
      .replace(TITLE_PREFIX_NOISE_RE, '')
      .replace(/\b(?:cebraspe|cespe|fgv|fcc|vunesp|foco|aula|bloco|modulo|parte)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (clean.length >= 4 && clean.length <= 45) {
      return clean;
    }
  }
  return '';
}
