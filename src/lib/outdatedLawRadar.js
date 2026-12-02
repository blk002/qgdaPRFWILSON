// #11 — Radar de Questão Desatualizada no FSRS e Caderno
// Cruza ano da questão e texto com marcos legislativos e jurisprudenciais críticos da PRF.

export const LEGISLATIVE_MILESTONES = [
  {
    id: 'ctb_14071_2020',
    lawLabel: 'Lei 14.071/2020 (Nova Lei de Trânsito)',
    cutoffYear: 2020,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:tr[âa]nsito|\bctb\b|9\.?503|contran|cnh|habilita[çc][ãa]o|infra[çc][ãa]o|penalidade|pontua[çc][ãa]o)\b/i,
    highRiskRegex: /\b(?:cnh|validade|20\s*pontos|40\s*pontos|pontua[çc][ãa]o|suspens[ãa]o|cadeirinha|reten[çc][ãa]o|farol\s+baixo|luz\s+baixa|toxicol[óo]gico|recall|advert[êe]ncia\s+por\s+escrito|art\.?\s*(?:147|148|261|267|312-?b)|substitui[çc][ãa]o\s+por\s+pena\s+restritiva)\b/i,
    summary: 'Alterou validade da CNH (10/5/3 anos), pontuação escalonada (20/30/40 pts), farol em rodovia simples, cadeirinha, advertência obrigatória e vedação do art. 312-B.',
    verifyHint: 'Confira se o gabarito reflete o CTB atual (pós-abril/2021).',
  },
  {
    id: 'ctb_14599_2023',
    lawLabel: 'Leis 14.440/2022 e 14.599/2023 (CTB)',
    cutoffYear: 2022,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:tr[âa]nsito|\bctb\b|9\.?503|contran)\b/i,
    highRiskRegex: /\b(?:toxicol[óo]gico|165-?[bd]|art\.?\s*24\b|compet[êe]ncia\s+(?:dos?\s+)?[óo]rg[ãa]os?|ciclomotor|autopropelido|patinete|bicicleta\s+el[ée]trica)\b/i,
    summary: 'Reestruturou competências do art. 24 do CTB, exame toxicológico periódico (arts. 165-B/165-D) e regras de ciclomotores/autopropelidos.',
    verifyHint: 'Valide competência de autuação e prazos atuais do exame toxicológico.',
  },
  {
    id: 'contran_consolidacao_2022',
    lawLabel: 'Consolidação CONTRAN (2022–2023)',
    cutoffYear: 2021,
    domainRegex: /\b(?:contran|resolu[çc][ãa]o)\b/i,
    highRiskRegex: /\b(?:resolu[çc][ãa]o\s*(?:n[º°.]?\s*)?(?:210|211|254|277|360|432|453|552|619|723|789)\b)\b/i,
    summary: 'Diversas resoluções clássicas do CONTRAN (ex.: 210, 277, 432, 619, 789) foram revogadas e consolidadas (ex.: 882, 918, 969, 996).',
    verifyHint: 'Verifique a numeração e redação vigente da resolução consolidada.',
  },
  {
    id: 'improbidade_14230_2021',
    lawLabel: 'Lei 14.230/2021 (Nova Improbidade)',
    cutoffYear: 2021,
    domainRegex: /\b(?:improbidade\s+administrativa|8\.?429|ato[s]?\s+de\s+improbidade)\b/i,
    highRiskRegex: /\b(?:culpos[oa]|culpa|rol\s+exemplificativo|prescri[çc][ãa]o|art\.?\s*11|indisponibilidade|dolo)\b/i,
    summary: 'Extinguiu a improbidade culposa (exige dolo específico), tornou taxativo o rol do art. 11 e unificou a prescrição para 8 anos.',
    verifyHint: 'Atenção redobrada: questões pré-2021 cobravam improbidade culposa no art. 10!',
  },
  {
    id: 'licitacoes_14133_2021',
    lawLabel: 'Lei 14.133/2021 (Nova Lei de Licitações)',
    cutoffYear: 2021,
    alwaysFlagRegex: /\b(?:8\.?666|10\.?520|tomada\s+de\s+pre[çc]os|modalidade\s+convite|\bconvite\b.{0,30}licita[çc])\b/i,
    domainRegex: /\b(?:licita[çc][ãa]o|licita[çc][õo]es|contrato[s]?\s+administrativo[s]?|preg[ãa]o|dispensa\s+de\s+licita[çc]|inexigibilidade)\b/i,
    highRiskRegex: /\b(?:modalidade|dispensa|inexigibilidade|di[áa]logo\s+competitivo|8\.?666|10\.?520)\b/i,
    summary: 'As Leis 8.666/93 e 10.520/02 foram revogadas; modalidades como Convite e Tomada de Preços deixaram de existir na Lei 14.133/21.',
    verifyHint: 'Confira se a questão não está cobrando regra revogada da antiga Lei 8.666/93.',
  },
  {
    id: 'pacote_anticrime_13964_2019',
    lawLabel: 'Lei 13.964/2019 (Pacote Anticrime)',
    cutoffYear: 2019,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:penal|processo\s+penal|processual\s+penal|c[óo]digo\s+penal|\bcpp\b|execu[çc][ãa]o\s+penal|hediondos|8\.?072)\b/i,
    highRiskRegex: /\b(?:leg[íi]tima\s+defesa|estelionato|representa[çc][ãa]o|roubo|pris[ãa]o\s+preventiva|de\s+of[íi]cio|acordo\s+de\s+n[ãa]o\s+persecu[çc][ãa]o|anpp|cadeia\s+de\s+cust[óo]dia|juiz\s+das\s+garantias|progress[ãa]o\s+de\s+regime|30\s+anos|40\s+anos|hediondo)\b/i,
    summary: 'Alterou estelionato (regra ação condicionada), progressão de regime, limite de pena para 40 anos, cadeia de custódia, ANPP e vedação à preventiva de ofício.',
    verifyHint: 'Verifique se o item não segue entendimento anterior ao Pacote Anticrime.',
  },
  {
    id: 'abuso_13869_2019',
    lawLabel: 'Lei 13.869/2019 (Abuso de Autoridade)',
    cutoffYear: 2019,
    alwaysFlagRegex: /\b(?:4\.?898|lei\s*4\.?898)\b/i,
    domainRegex: /\b(?:abuso\s+de\s+autoridade)\b/i,
    highRiskRegex: /\b(?:algema|condu[çc][ãa]o\s+coercitiva|diverg[êe]ncia\s+interpretativa|dolo\s+espec[íi]fico|4\.?898)\b/i,
    summary: 'A Lei 4.898/65 foi integralmente revogada pela Lei 13.869/19, que exige finalidade específica de prejudicar/beneficiar ou mero capricho.',
    verifyHint: 'Questões anteriores a 2020 podem citar a revogada Lei 4.898/65.',
  },
  {
    id: 'stf_drogas_2024',
    lawLabel: 'STF Tema 506 / RE 635.659 (2024)',
    cutoffYear: 2023,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:11\.?343|lei\s+de\s+drogas|entorpecente|maconha)\b/i,
    highRiskRegex: /\b(?:art\.?\s*28\b|consumo\s+pessoal|usu[áa]rio|porte\s+para\s+consumo|descriminaliza[çc]|40\s*g|seis\s+plantas)\b/i,
    summary: 'O STF (Tema 506, 2024) afastou natureza penal do porte de maconha para uso pessoal (até 40g / 6 plantas fêmeas), mantendo ilícito administrativo.',
    verifyHint: 'Confira a jurisprudência atualizada do STF sobre o art. 28 da Lei 11.343/06.',
  },
  {
    id: 'ec104_policia_penal_2019',
    lawLabel: 'EC 104/2019 (Polícia Penal no Art. 144 CF)',
    cutoffYear: 2019,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:constitucional|constitui[çc][ãa]o|art\.?\s*144|seguran[çc]a\s+p[úu]blica)\b/i,
    highRiskRegex: /\b(?:art\.?\s*144|rol\s+(?:dos\s+)?[óo]rg[ãa]os|seguran[çc]a\s+p[úu]blica|pol[íi]cia\s+penal|agente\s+penitenci[áa]rio)\b/i,
    summary: 'A EC 104/2019 incluiu as Polícias Penais Federal, Estaduais e Distrital no rol do art. 144 da Constituição.',
    verifyHint: 'Questões pré-2020 consideravam o rol do art. 144 sem a Polícia Penal.',
  },
  {
    id: 'maria_penha_feminicidio_2024',
    lawLabel: 'Leis 14.550/2023 e 14.994/2024 (Maria da Penha / Feminicídio)',
    cutoffYear: 2023,
    requireHighRiskMatch: true,
    domainRegex: /\b(?:maria\s+da\s+penha|11\.?340|feminic[íi]dio|viol[êe]ncia\s+dom[ée]stica)\b/i,
    highRiskRegex: /\b(?:feminic[íi]dio|medida\s+protetiva|qualificadora|crime\s+aut[ôo]nomo|art\.?\s*121-?a)\b/i,
    summary: 'A Lei 14.994/2024 tornou o feminicídio crime autônomo (art. 121-A do CP, pena 20–40 anos) e a Lei 14.550/23 reforçou as medidas protetivas.',
    verifyHint: 'Verifique se o item não trata o feminicídio apenas como qualificadora do art. 121.',
  },
];

export function extractQuestionYear(question = {}) {
  const candidates = [question.ano, question.banca, question.id];
  for (const val of candidates) {
    const m = String(val || '').match(/\b(199\d|200\d|201\d|202\d)\b/);
    if (m) return Number(m[1]);
  }
  return null;
}

export function detectOutdatedLawRisk(question, options = {}) {
  if (!question || typeof question !== 'object') return null;
  if (question.lawStatusConfirmed && !options.includeConfirmed) return null;

  const year = extractQuestionYear(question);
  const text = `${question.canonicalSubject || ''} ${question.subject || ''} ${question.topic || ''} ${question.content || ''} ${question.teacherComment || ''}`;
  if (!text.trim()) return null;

  const matches = [];

  for (const m of LEGISLATIVE_MILESTONES) {
    const alwaysMatched = m.alwaysFlagRegex ? m.alwaysFlagRegex.test(text) : false;
    const yearTriggers = year !== null && year <= m.cutoffYear && m.domainRegex.test(text);

    if (!alwaysMatched && !yearTriggers) continue;

    const isHighRisk = alwaysMatched || (m.highRiskRegex ? m.highRiskRegex.test(text) : false);
    if (m.requireHighRiskMatch && !isHighRisk) continue;
    matches.push({
      milestoneId: m.id,
      lawLabel: m.lawLabel,
      riskLevel: isHighRisk ? 'alto' : 'medio',
      summary: m.summary,
      verifyHint: m.verifyHint,
      alwaysMatched,
    });
  }

  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if (a.riskLevel !== b.riskLevel) return a.riskLevel === 'alto' ? -1 : 1;
    return (b.alwaysMatched ? 1 : 0) - (a.alwaysMatched ? 1 : 0);
  });

  const primary = matches[0];
  return {
    riskLevel: primary.riskLevel,
    year,
    milestoneId: primary.milestoneId,
    lawLabel: primary.lawLabel,
    summary: primary.summary,
    verifyHint: primary.verifyHint,
    confirmed: Boolean(question.lawStatusConfirmed),
    allMatches: matches,
  };
}

export function countOutdatedRiskQuestions(questions = []) {
  const list = Array.isArray(questions) ? questions : [];
  let count = 0;
  for (const q of list) {
    if (detectOutdatedLawRisk(q)) count += 1;
  }
  return count;
}
