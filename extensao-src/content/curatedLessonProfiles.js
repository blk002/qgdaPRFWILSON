// Perfis cirúrgicos de subtópicos e pesos de incidência CEBRASPE por aula.
// Cobre todas as 38 aulas de Português do Zero (subjectId 4899) com IDs reais
// da caveira_arvore.json e mantém caminho universal via QGCaveiraResolver para
// todas as demais disciplinas do QG.

const PORTUGUES_SUBJECT_ID = 4899;

export function normalizeCuratedLessonText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLessonPartSuffix(raw = '') {
  return normalizeCuratedLessonText(raw)
    .replace(/^(?:aula|parte|pt|bloco|modulo)\s*0*\d+\s*[-–—|:]\s*/i, '')
    .replace(/(?:\s*[-–—:|]\s*|\s+)(?:parte|pt|bloco|modulo)\s*0*\d+\b.*$/i, '')
    .replace(/\s*[-–—|:]\s*(?:exercicios?|teoria|revisao|resolucao)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PORTUGUES_PROFILES = [
  {
    key: 'gramatica para iniciantes',
    match: (t) => t === 'gramatica para iniciantes' || /^gramatica\s+para\s+iniciantes\b/.test(t),
    subtopicIds: [20735, 20665, 20731, 20729, 21010],
    excludeSubtopicIds: [],
    subtopicWeights: { 20665: 1.4, 20731: 1.3, 20729: 1.3, 21010: 1.15, 20735: 1.0 },
    focusLabel: 'Base gramatical e formação de palavras',
  },
  {
    key: 'fonetica e fonologia',
    match: (t) => /\bfonetica\b/.test(t) || /\bfonologia\b/.test(t),
    subtopicIds: [21009],
    excludeSubtopicIds: [],
    subtopicWeights: { 21009: 1.0 },
    focusLabel: 'Fonética e Fonologia',
  },
  {
    key: 'artigo e adjetivo',
    match: (t) => /\bartigo\b/.test(t) && /\badjetivo\b/.test(t),
    subtopicIds: [20729, 21010],
    excludeSubtopicIds: [],
    subtopicWeights: { 20729: 1.35, 21010: 1.1 },
    focusLabel: 'Valor semântico de adjetivos e artigos',
  },
  {
    key: 'adverbio e conjuncao',
    match: (t) => /\badverbio\b/.test(t) && /\bconjuncao\b/.test(t),
    subtopicIds: [21348, 21255],
    excludeSubtopicIds: [],
    subtopicWeights: { 21348: 1.65, 21255: 1.05 },
    focusLabel: 'Foco Cebraspe: Conjunções e valor semântico',
  },
  {
    key: 'interjeicao, numeral e preposicao',
    match: (t) => (/\binterjeicao\b/.test(t) || /\bnumeral\b/.test(t)) && /\bpreposicao\b/.test(t),
    subtopicIds: [21254, 20730],
    excludeSubtopicIds: [],
    subtopicWeights: { 21254: 1.6, 20730: 0.9 },
    focusLabel: 'Foco Cebraspe: Valor semântico das preposições',
  },
  {
    key: 'pronomes',
    match: (t) => /^pronomes\b/.test(t) && !/colocacao/.test(t),
    subtopicIds: [20254, 20260, 20351],
    excludeSubtopicIds: [20261],
    subtopicWeights: { 20351: 1.55, 20260: 1.4, 20254: 1.2 },
    focusLabel: 'Foco Cebraspe: Pronomes relativos e coesão',
  },
  {
    key: 'substantivo',
    match: (t) => /^substantivo\b/.test(t),
    subtopicIds: [20731, 20734, 20253],
    excludeSubtopicIds: [],
    subtopicWeights: { 20731: 1.4, 20734: 0.95, 20253: 0.85 },
    focusLabel: 'Substantivo e flexões',
  },
  {
    key: 'verbos',
    match: (t) => /^verbos\b/.test(t),
    subtopicIds: [20247, 20252, 20248, 20264],
    excludeSubtopicIds: [20359],
    subtopicWeights: { 20264: 1.5, 20252: 1.45, 20248: 1.4, 20247: 1.15 },
    focusLabel: 'Foco Cebraspe: Tempos, modos, vozes e transitividade',
  },
  {
    key: 'sintaxe - oracoes adjetivas',
    match: (t) => /oracoes\s+adjetivas/.test(t),
    subtopicIds: [5456, 5457, 5458, 20351],
    excludeSubtopicIds: [],
    subtopicWeights: { 5458: 1.65, 5457: 1.65, 5456: 1.5, 20351: 1.25 },
    focusLabel: 'Foco Cebraspe: Restritivas x Explicativas e sentido',
  },
  {
    key: 'sintaxe - oracoes adverbiais',
    match: (t) => /oracoes\s+adverbiais/.test(t),
    subtopicIds: [5459, 5461, 5462, 5468, 5460, 5465, 5464, 5466, 5467],
    excludeSubtopicIds: [],
    subtopicWeights: { 5468: 1.7, 5461: 1.6, 5460: 1.55, 5465: 1.45, 5464: 1.35, 5467: 1.25 },
    focusLabel: 'Foco Cebraspe: Concessivas, causais e condicionais',
  },
  {
    key: 'sintaxe do periodo composto',
    match: (t) => /\bperiodo\s+composto\b/.test(t),
    subtopicIds: [5439, 5441, 5442, 5449, 5450, 5451, 5453, 5454, 5483, 5431],
    excludeSubtopicIds: [],
    subtopicWeights: { 5483: 1.5, 5442: 1.5, 5449: 1.45, 5450: 1.4, 5451: 1.35 },
    focusLabel: 'Coordenação e orações subordinadas substantivas',
  },
  {
    key: 'sintaxe',
    match: (t) => t === 'sintaxe' || t === 'sintaxe - introducao',
    subtopicIds: [5548, 5359, 5361, 5365, 5367, 5368],
    excludeSubtopicIds: [5430, 5485, 5511, 5541, 5501],
    subtopicWeights: { 5359: 1.4, 5368: 1.35, 5548: 1.3, 5365: 1.2, 5361: 1.1, 5367: 1.1 },
    focusLabel: 'Fundamentos de análise sintática e ordem dos termos',
  },
  {
    key: 'sujeito',
    match: (t) => /^sujeito\b/.test(t),
    subtopicIds: [5372, 5373, 5374, 5375, 5376, 5377, 5378, 5379, 5381],
    excludeSubtopicIds: [],
    subtopicWeights: { 5378: 1.6, 5377: 1.55, 5379: 1.5, 5381: 1.5, 5372: 1.3 },
    focusLabel: 'Foco Cebraspe: Sujeito indeterminado, inexistente e oracional',
  },
  {
    key: 'predicado e complementos',
    match: (t) => /\bpredicado\b/.test(t) && /\bcomplementos\b/.test(t),
    subtopicIds: [5382, 5387, 5395, 5399, 5400, 5401, 5404, 5406],
    excludeSubtopicIds: [5408, 5409],
    subtopicWeights: { 5387: 1.5, 5401: 1.45, 5404: 1.45, 5395: 1.35, 5406: 1.35, 5382: 1.25 },
    focusLabel: 'Transitividade verbal e objetos',
  },
  {
    key: 'complemento nominal',
    match: (t) => /\bcomplemento\s+nominal\b/.test(t),
    subtopicIds: [5408, 5409, 5407],
    excludeSubtopicIds: [],
    subtopicWeights: { 5409: 1.6, 5408: 1.5, 5407: 1.1 },
    focusLabel: 'Foco Cebraspe: Complemento nominal x Objeto indireto',
  },
  {
    key: 'termos acessorios da oracao',
    match: (t) => /\btermos\s+acessorios\b/.test(t),
    subtopicIds: [5410, 5411, 5412, 5414, 5416, 5422, 5428, 5429],
    excludeSubtopicIds: [],
    subtopicWeights: { 5414: 1.6, 5416: 1.5, 5422: 1.45, 5412: 1.35, 5429: 1.2 },
    focusLabel: 'Foco Cebraspe: Aposto, adjunto adnominal e adverbial',
  },
  {
    key: 'concordancia verbal',
    match: (t) => /\bconcordancia\s+verbal\b/.test(t),
    subtopicIds: [5520, 20359, 5521, 5524, 5529, 5530, 5531, 5532, 5536, 5538, 5539, 5540],
    excludeSubtopicIds: [],
    subtopicWeights: { 5536: 1.65, 5538: 1.65, 5531: 1.6, 5539: 1.5, 5540: 1.45, 5520: 1.35 },
    focusLabel: 'Foco Cebraspe: Partícula SE, verbo haver e concordância',
  },
  {
    key: 'concordancia nominal',
    match: (t) => /\bconcordancia\s+nominal\b/.test(t),
    subtopicIds: [5512, 5513, 5514, 5516],
    excludeSubtopicIds: [],
    subtopicWeights: { 5514: 1.45, 5512: 1.35, 5513: 1.25 },
    focusLabel: 'Concordância nominal',
  },
  {
    key: 'regencia verbal e nominal',
    match: (t) => /\bregencia\b/.test(t),
    subtopicIds: [5541, 5542, 5543, 5544, 5545, 5546, 20248],
    excludeSubtopicIds: [],
    subtopicWeights: { 5545: 1.6, 5542: 1.5, 5543: 1.45, 5546: 1.3, 20248: 1.3 },
    focusLabel: 'Foco Cebraspe: Regência verbal e mudança de sentido',
  },
  {
    key: 'crase',
    match: (t) => /\bcrase\b/.test(t),
    subtopicIds: [21251],
    excludeSubtopicIds: [],
    subtopicWeights: { 21251: 1.6 },
    focusLabel: 'Foco Cebraspe: Emprego do sinal indicativo de crase',
  },
  {
    key: 'colocacao pronominal',
    match: (t) => /\bcolocacao\s+pronominal\b/.test(t),
    subtopicIds: [20261],
    excludeSubtopicIds: [],
    subtopicWeights: { 20261: 1.55 },
    focusLabel: 'Foco Cebraspe: Próclise, ênclise e fatores de atração',
  },
  {
    key: 'acentuacao grafica',
    match: (t) => /\bacentuacao\b/.test(t),
    subtopicIds: [21253],
    excludeSubtopicIds: [],
    subtopicWeights: { 21253: 1.4 },
    focusLabel: 'Regras de acentuação gráfica',
  },
  {
    key: 'pontuacao',
    match: (t) => /\bpontuacao\b/.test(t),
    subtopicIds: [5485, 5486, 5488, 5489, 5490, 5491, 5492, 5497, 5499],
    excludeSubtopicIds: [],
    subtopicWeights: { 5489: 1.65, 5490: 1.65, 5488: 1.6, 5499: 1.35, 5492: 1.3, 5491: 1.25 },
    focusLabel: 'Foco Cebraspe: Vírgula, travessão e deslocamentos',
  },
  {
    key: 'niveis de leitura',
    match: (t) => /\bniveis\s+de\s+leitura\b/.test(t),
    subtopicIds: [5607, 20662, 20666, 20728, 20663],
    excludeSubtopicIds: [],
    subtopicWeights: { 5607: 1.55, 20666: 1.5, 20728: 1.45, 20662: 1.3, 20663: 1.2 },
    focusLabel: 'Foco Cebraspe: Compreensão, inferência e coesão',
  },
  {
    key: 'tipologia textual',
    match: (t) => /\btipologia\s+textual\b/.test(t),
    subtopicIds: [5609, 20241],
    excludeSubtopicIds: [],
    subtopicWeights: { 5609: 1.6, 20241: 1.1 },
    focusLabel: 'Tipologia textual',
  },
  {
    key: 'generos textuais',
    match: (t) => /\bgeneros?\s+textua(?:l|is)\b/.test(t),
    subtopicIds: [20727],
    excludeSubtopicIds: [],
    subtopicWeights: { 20727: 1.3 },
    focusLabel: 'Gêneros textuais',
  },
  {
    key: 'funcoes da linguagem',
    match: (t) => /\bfuncoes?\s+d[ae]\s+linguagem\b/.test(t),
    subtopicIds: [20245],
    excludeSubtopicIds: [],
    subtopicWeights: { 20245: 1.25 },
    focusLabel: 'Funções da linguagem',
  },
  {
    key: 'figuras de linguagem',
    match: (t) => /\bfiguras?\s+de\s+linguagem\b/.test(t),
    subtopicIds: [20263, 20732],
    excludeSubtopicIds: [],
    subtopicWeights: { 20263: 1.5, 20732: 1.2 },
    focusLabel: 'Figuras de linguagem',
  },
];

function isPortuguesSubject({ subjectName = '', resolvedSubjectId = null } = {}) {
  if (Number(resolvedSubjectId) === PORTUGUES_SUBJECT_ID) return true;
  const normSub = normalizeCuratedLessonText(subjectName);
  return /\b(?:portugues|lingua portuguesa|gramatica)\b/.test(normSub);
}

function findMatchingPortuguesProfile(lessonNames = [], topicName = '') {
  const candidates = [
    ...(Array.isArray(lessonNames) ? lessonNames : []),
    topicName,
  ]
    .map(stripLessonPartSuffix)
    .filter(Boolean);

  for (const cand of candidates) {
    for (const profile of PORTUGUES_PROFILES) {
      if (profile.match(cand)) return profile;
    }
  }
  return null;
}

function buildLabelsFromTree(treeSubject, ids = []) {
  if (!treeSubject || !treeSubject.byId) return [];
  return ids
    .map((id) => treeSubject.byId.get(Number(id))?.name || null)
    .filter(Boolean);
}

export function resolveCuratedLessonScope({
  subjectName = '',
  topicName = '',
  lessonNames = [],
  subtopics = [],
  rawIndexText = '',
  tree = null,
  resolver = null,
} = {}) {
  const cleanLessons = Array.isArray(lessonNames) ? lessonNames.filter(Boolean) : [];
  const cleanSubtopics = Array.isArray(subtopics) ? subtopics.filter(Boolean) : [];

  let resolved = null;
  if (resolver && typeof resolver.resolveLesson === 'function' && tree) {
    try {
      resolved = resolver.resolveLesson(tree, {
        subjectName,
        topic: topicName,
        lessons: cleanLessons,
        subtopics: cleanSubtopics,
        rawIndexText,
      });
    } catch (_) {
      resolved = null;
    }
  }

  const resolvedSubjectId = resolved?.subject?.id ? Number(resolved.subject.id) : null;
  const resolvedSubjectName = resolved?.subject?.name || subjectName || '';
  const ptSubjectTree = tree?.subjects?.get?.(PORTUGUES_SUBJECT_ID) || null;

  if (isPortuguesSubject({ subjectName, resolvedSubjectId })) {
    const profile = findMatchingPortuguesProfile(cleanLessons, topicName);
    if (profile) {
      const validIds = ptSubjectTree?.byId
        ? profile.subtopicIds.filter((id) => ptSubjectTree.byId.has(Number(id)))
        : [...profile.subtopicIds];
      const finalIds = validIds.length > 0 ? validIds : [...profile.subtopicIds];
      const labels = buildLabelsFromTree(ptSubjectTree, finalIds);
      return {
        subjectId: PORTUGUES_SUBJECT_ID,
        subjectName: ptSubjectTree?.name || resolvedSubjectName || 'Língua Portuguesa (Português)',
        subtopicIds: finalIds,
        subtopicLabels: labels,
        excludeSubtopicIds: [...(profile.excludeSubtopicIds || [])],
        subtopicWeights: { ...(profile.subtopicWeights || {}) },
        focusLabel: profile.focusLabel,
        confidence: 'alta',
        source: 'curated_profile',
        profileKey: profile.key,
      };
    }
  }

  // Caminho universal para todas as demais disciplinas e aulas
  const genericIds = Array.isArray(resolved?.ids)
    ? Array.from(new Set(resolved.ids.map(Number).filter(Number.isFinite)))
    : [];
  const subjTree = resolvedSubjectId && tree?.subjects?.get ? tree.subjects.get(resolvedSubjectId) : null;
  const subtopicWeights = {};
  genericIds.forEach((id) => {
    const node = subjTree?.byId?.get?.(id);
    if (node) {
      subtopicWeights[id] = node.depth >= 2 || node.isLeaf ? 1.25 : 1.05;
    } else {
      subtopicWeights[id] = 1.1;
    }
  });

  const subtopicLabels = Array.isArray(resolved?.picks) && resolved.picks.length > 0
    ? resolved.picks.map((p) => p?.name).filter(Boolean)
    : buildLabelsFromTree(subjTree, genericIds);

  return {
    subjectId: resolvedSubjectId,
    subjectName: resolvedSubjectName || subjectName || '',
    subtopicIds: genericIds,
    subtopicLabels,
    excludeSubtopicIds: [],
    subtopicWeights,
    focusLabel: subtopicLabels.length > 0
      ? `Foco Cebraspe: ${subtopicLabels.slice(0, 2).join(' · ')}`
      : (cleanLessons[0] || topicName || resolvedSubjectName || 'Foco Cebraspe'),
    confidence: resolved?.confidence || (genericIds.length > 0 ? 'media' : 'nenhuma'),
    source: 'resolver',
    profileKey: null,
  };
}
