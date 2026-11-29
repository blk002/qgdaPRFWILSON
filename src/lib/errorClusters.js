// #10 — Agrupador de "Mesmo Erro Disfarçado" (Clusters Semânticos + Dispositivos Legais)
// Identifica questões diferentes (anos/bancas distintos) onde o usuário errou a mesma regra,
// artigo de lei, súmula ou fórmula física/gramatical.

const KNOWN_LAWS = [
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?9\.?503(?:\s*\/\s*\d{2,4})?|c[óo]digo\s+de\s+tr[âa]nsito|\bctb\b)\b/i, key: 'LEI_9503', label: 'Lei 9.503/97 (CTB)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?11\.?343(?:\s*\/\s*\d{2,4})?|lei\s+de\s+drogas)\b/i, key: 'LEI_11343', label: 'Lei 11.343/06 (Drogas)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?10\.?826(?:\s*\/\s*\d{2,4})?|estatuto\s+do\s+desarmamento)\b/i, key: 'LEI_10826', label: 'Lei 10.826/03 (Desarmamento)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?13\.?869(?:\s*\/\s*\d{2,4})?|abuso\s+de\s+autoridade)\b/i, key: 'LEI_13869', label: 'Lei 13.869/19 (Abuso de Autoridade)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?8\.?112(?:\s*\/\s*\d{2,4})?)\b/i, key: 'LEI_8112', label: 'Lei 8.112/90' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?8\.?429(?:\s*\/\s*\d{2,4})?|improbidade\s+administrativa)\b/i, key: 'LEI_8429', label: 'Lei 8.429/92 (Improbidade)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?14\.?133(?:\s*\/\s*\d{2,4})?|lei\s*(?:n[º°.]?\s*)?8\.?666(?:\s*\/\s*\d{2,4})?)\b/i, key: 'LEI_LICITACOES', label: 'Licitações (14.133 / 8.666)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?9\.?784(?:\s*\/\s*\d{2,4})?)\b/i, key: 'LEI_9784', label: 'Lei 9.784/99' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?12\.?850(?:\s*\/\s*\d{2,4})?|organiza[çc][õo]es\s+criminosas)\b/i, key: 'LEI_12850', label: 'Lei 12.850/13 (ORCRIM)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?9\.?455(?:\s*\/\s*\d{2,4})?|crime[s]?\s+de\s+tortura)\b/i, key: 'LEI_9455', label: 'Lei 9.455/97 (Tortura)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?8\.?072(?:\s*\/\s*\d{2,4})?|crimes?\s+hediondos?)\b/i, key: 'LEI_8072', label: 'Lei 8.072/90 (Hediondos)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?11\.?340(?:\s*\/\s*\d{2,4})?|maria\s+da\s+penha)\b/i, key: 'LEI_11340', label: 'Lei 11.340/06 (Maria da Penha)' },
  { regex: /\b(?:lei\s*(?:n[º°.]?\s*)?8\.?069(?:\s*\/\s*\d{2,4})?|\beca\b)\b/i, key: 'LEI_8069', label: 'Lei 8.069/90 (ECA)' },
  { regex: /\b(?:decreto\s*(?:n[º°.]?\s*)?1\.?171(?:\s*\/\s*\d{2,4})?)\b/i, key: 'DEC_1171', label: 'Decreto 1.171/94 (Ética)' },
];

const PT_STOP_WORDS = new Set([
  'para', 'pela', 'pelo', 'pelas', 'pelos', 'sobre', 'entre', 'apos', 'antes',
  'com', 'sem', 'como', 'mais', 'menos', 'muito', 'muita', 'muitos', 'muitas',
  'todo', 'toda', 'todos', 'todas', 'cada', 'outro', 'outra', 'outros', 'outras',
  'mesmo', 'mesma', 'mesmos', 'mesmas', 'esse', 'essa', 'esses', 'essas',
  'este', 'esta', 'estes', 'estas', 'aquele', 'aquela', 'aquilo', 'isso', 'isto',
  'quando', 'onde', 'quem', 'qual', 'quais', 'cujo', 'cuja', 'cujos', 'cujas',
  'porque', 'pois', 'portanto', 'contudo', 'todavia', 'entretanto', 'embora',
  'ainda', 'apenas', 'somente', 'exclusivamente', 'sempre', 'nunca', 'jamais',
  'pode', 'podem', 'poder', 'deve', 'devem', 'dever', 'sera', 'serao', 'seja',
  'foram', 'fosse', 'sendo', 'sido', 'esta', 'estao', 'esteja', 'ter', 'tem',
  'tinha', 'tiver', 'haver', 'havia', 'houver', 'fazer', 'feito', 'feita',
  'julgue', 'item', 'itens', 'seguinte', 'seguintes', 'acerca', 'certo', 'errado',
  'conforme', 'segundo', 'acordo', 'disposto', 'disposicoes', 'previsto', 'prevista',
  'codigo', 'artigo', 'paragrafo', 'inciso', 'alinea', 'caput', 'norma', 'regra',
  'caso', 'casos', 'forma', 'meio', 'parte', 'fato', 'fatos', 'situacao',
  'hipotese', 'hipoteses', 'considerando', 'luz', 'termos', 'relacao', 'respeito',
  'brasil', 'brasileiro', 'brasileira', 'nacional', 'federal', 'publico', 'publica',
  'agente', 'autoridade', 'pessoa', 'pessoas', 'sujeito', 'crime', 'crimes'
]);

export function normalizePlainText(raw = '') {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function extractSemanticTokens(raw = '') {
  const clean = normalizePlainText(raw)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 4 && !/^\d+$/.test(tok) && !PT_STOP_WORDS.has(tok));
  return Array.from(new Set(clean));
}

export function extractLeafTopicNorm(question = {}) {
  const raw = String(question.subtopicPath || question.topic || '').trim();
  if (!raw) return '';
  const parts = raw.split(/->|➔|›|>/).map((s) => s.trim()).filter(Boolean);
  const leaf = parts.length > 0 ? parts[parts.length - 1] : raw;
  return normalizePlainText(leaf).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractLegalSignatures(question = {}) {
  const subj = question.canonicalSubject || question.subject || 'Geral';
  const subjKey = normalizePlainText(subj).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fullText = `${question.subject || ''} ${question.topic || ''} ${question.content || ''} ${question.teacherComment || ''} ${question.userNote || ''}`;

  const specificMap = new Map();
  const lawMap = new Map();

  for (const law of KNOWN_LAWS) {
    if (law.regex.test(fullText)) {
      lawMap.set(law.key, { key: law.key, label: law.label });
    }
  }

  const artMatches = fullText.matchAll(/\bart(?:igo)?\.?\s*(\d{1,4})(?:\s*[º°]|(-[a-zA-Z]))?/gi);
  for (const m of artMatches) {
    const num = `${m[1]}${(m[2] || '').toUpperCase()}`;
    const key = `ART_${num}_${subjKey}`;
    specificMap.set(key, { key, label: `Art. ${num} · ${subj}` });
  }

  const resMatches = fullText.matchAll(/\bresolu[çc][ãa]o(?:\s+do)?(?:\s+contran)?\s*(?:n[º°.]?\s*)?(\d{2,4}(?:\s*\/\s*\d{2,4})?)/gi);
  for (const m of resMatches) {
    const resNum = m[1].replace(/\s+/g, '');
    const key = `RES_CONTRAN_${resNum}`;
    specificMap.set(key, { key, label: `Res. CONTRAN ${resNum}` });
  }

  const sumMatches = fullText.matchAll(/\bs[úu]mula\s*(vinculante)?\s*(?:n[º°.]?\s*)?(\d{1,4})/gi);
  for (const m of sumMatches) {
    const isVinc = Boolean(m[1]);
    const sumNum = m[2];
    const key = isVinc ? `SUM_VINC_${sumNum}` : `SUM_${sumNum}_${subjKey}`;
    const label = isVinc ? `Súmula Vinculante ${sumNum}` : `Súmula ${sumNum} · ${subj}`;
    specificMap.set(key, { key, label });
  }

  return {
    specificDevices: Array.from(specificMap.values()),
    laws: Array.from(lawMap.values()),
  };
}

function getYearsSpan(list) {
  const years = list
    .map((q) => {
      const m = String(q.ano || '').match(/\b(19\d{2}|20\d{2})\b/);
      return m ? Number(m[1]) : null;
    })
    .filter((y) => y !== null);
  if (years.length === 0) return '';
  const minY = Math.min(...years);
  const maxY = Math.max(...years);
  return minY === maxY ? String(minY) : `${minY}–${maxY}`;
}

function computeSharedKeywords(entries) {
  const freq = new Map();
  for (const e of entries) {
    for (const tok of e.tokens) {
      freq.set(tok, (freq.get(tok) || 0) + 1);
    }
  }
  return Array.from(freq.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 5)
    .map(([tok]) => tok);
}

function buildClusterObject(id, title, subject, bloco, matchType, matchLabel, entries) {
  const sortedEntries = [...entries].sort((a, b) => String(b.q.ano || '').localeCompare(String(a.q.ano || '')));
  const sharedKeywords = computeSharedKeywords(sortedEntries);
  return {
    id,
    title,
    subject,
    bloco,
    matchType,
    matchLabel,
    sharedKeywords,
    errorCount: sortedEntries.length,
    questionIds: sortedEntries.map((e) => e.q.id),
    yearsSpan: getYearsSpan(sortedEntries.map((e) => e.q)),
    questions: sortedEntries.map((e) => ({
      id: e.q.id,
      ano: e.q.ano || '',
      banca: e.q.banca || '',
      topic: e.q.topic || '',
      snippet: String(e.q.content || '').slice(0, 180),
      userNote: e.q.userNote || '',
    })),
  };
}

export function buildDisguisedErrorClusters(questions = [], options = {}) {
  const minSize = options.minSize || 2;
  const list = Array.isArray(questions) ? questions : [];
  const seenIds = new Set();
  const errorEntries = [];

  for (const q of list) {
    if (!q || q.hit || !q.id) continue;
    const idKey = String(q.id).toUpperCase();
    if (seenIds.has(idKey)) continue;
    seenIds.add(idKey);

    const subj = q.canonicalSubject || q.subject || 'Outras Disciplinas';
    const sig = extractLegalSignatures(q);
    const leafTopic = extractLeafTopicNorm(q);
    const tokens = extractSemanticTokens(`${q.topic || ''} ${q.content || ''} ${q.teacherComment || ''}`);

    errorEntries.push({
      q,
      idKey,
      subj,
      bloco: q.bloco || 'Bloco I',
      sig,
      leafTopic,
      tokens,
      tokenSet: new Set(tokens),
    });
  }

  const clusters = [];
  const clusteredQuestionIds = new Set();

  // Passo 1: Agrupamento por dispositivo legal específico (Artigo, Súmula, Resolução CONTRAN)
  const byDevice = new Map();
  for (const entry of errorEntries) {
    for (const dev of entry.sig.specificDevices) {
      if (!byDevice.has(dev.key)) {
        byDevice.set(dev.key, { dev, entries: [] });
      }
      byDevice.get(dev.key).entries.push(entry);
    }
  }

  const sortedDevices = Array.from(byDevice.values())
    .filter((g) => g.entries.length >= minSize)
    .sort((a, b) => b.entries.length - a.entries.length);

  for (const group of sortedDevices) {
    const freshEntries = group.entries.filter((e) => !clusteredQuestionIds.has(e.idKey));
    if (freshEntries.length < minSize) continue;
    freshEntries.forEach((e) => clusteredQuestionIds.add(e.idKey));
    const first = freshEntries[0];
    clusters.push(
      buildClusterObject(
        `cluster_${group.dev.key}`,
        group.dev.label,
        first.subj,
        first.bloco,
        'artigo',
        'Mesmo artigo/súmula',
        freshEntries
      )
    );
  }

  // Passo 2: Agrupamento semântico / subtópico para erros restantes (mesma disciplina)
  const remaining = errorEntries.filter((e) => !clusteredQuestionIds.has(e.idKey));
  const bySubject = new Map();
  for (const entry of remaining) {
    if (!bySubject.has(entry.subj)) bySubject.set(entry.subj, []);
    bySubject.get(entry.subj).push(entry);
  }

  let semanticSeq = 1;
  for (const [subj, items] of bySubject.entries()) {
    if (items.length < minSize) continue;
    const parent = items.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const union = (a, b) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        let sharedCount = 0;
        for (const tok of a.tokenSet) {
          if (b.tokenSet.has(tok)) sharedCount += 1;
        }
        const unionSize = a.tokenSet.size + b.tokenSet.size - sharedCount;
        const jaccard = unionSize > 0 ? sharedCount / unionSize : 0;
        const sameLeaf = Boolean(a.leafTopic && b.leafTopic && a.leafTopic === b.leafTopic);

        if ((sameLeaf && (jaccard >= 0.16 || sharedCount >= 2)) || sharedCount >= 4 || jaccard >= 0.28) {
          union(i, j);
        }
      }
    }

    const groups = new Map();
    items.forEach((item, idx) => {
      const root = find(idx);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(item);
    });

    for (const grp of groups.values()) {
      if (grp.length < minSize) continue;
      const first = grp[0];
      const sameLeafAll = grp.every((e) => e.leafTopic && e.leafTopic === first.leafTopic);
      const rawTopicTitle = String(first.q.topic || '').split(/->|➔|›|>/).pop()?.trim();
      const kws = computeSharedKeywords(grp);
      const title = sameLeafAll && rawTopicTitle
        ? `${rawTopicTitle} · ${subj}`
        : kws.length >= 2
          ? `${subj}: ${kws.slice(0, 3).join(' + ')}`
          : `Regra recorrente em ${subj}`;

      clusters.push(
        buildClusterObject(
          `cluster_sem_${semanticSeq++}`,
          title,
          subj,
          first.bloco,
          sameLeafAll ? 'subtopico' : 'semantica',
          sameLeafAll ? 'Mesmo subtópico' : 'Mesma regra disfarçada',
          grp
        )
      );
    }
  }

  return clusters.sort((a, b) => {
    if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
    const rank = { artigo: 0, subtopico: 1, semantica: 2 };
    return (rank[a.matchType] ?? 2) - (rank[b.matchType] ?? 2);
  });
}
