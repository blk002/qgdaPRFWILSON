import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolveCuratedLessonScope } from '../content/curatedLessonProfiles.js';
import {
  sanitizeCaveiraHtml,
  normalizeApiQuestion,
  selectCuratedBatch,
  deduplicateQuestionCandidates,
} from '../content/curatedQuestionSelector.js';
import {
  extractFormattedCaveiraHtml,
  stripLeadingLetterFromFormattedHtml,
} from '../content/caveiraHtmlSanitizer.js';
import { evaluateQuestionScopeContamination } from '../content/questionScopeGuard.js';

const require = createRequire(import.meta.url);
const { loadExtensionResolver } = require('./loadResolver.js');
const { R, treeJson } = loadExtensionResolver();
const tree = R.loadTree(treeJson);

const PORTUGUES_DO_ZERO_38_LESSONS = [
  'Gramática para iniciantes',
  'Fonética e Fonologia',
  'Artigo e Adjetivo - Parte 01',
  'Artigo e Adjetivo - Parte 02',
  'Artigo e Adjetivo - Parte 03',
  'Advérbio e Conjunção - Parte 01',
  'Advérbio e Conjunção- Parte 02',
  'Interjeição, Numeral e Preposição',
  'Pronomes - Parte 01',
  'Pronomes - Parte 02',
  'Pronomes - Parte 03',
  'Substantivo',
  'Verbos - Parte 01',
  'Verbos - Parte 02',
  'Verbos - Parte 03',
  'Sintaxe',
  'Sujeito',
  'Predicado e Complementos',
  'Complemento Nominal',
  'Termos Acessórios da Oração',
  'Sintaxe do Período Composto',
  'Período Composto - Parte 01',
  'Período Composto - Parte 02',
  'Sintaxe - Orações Adjetivas',
  'Sintaxe - Orações Adverbiais',
  'Concordância Verbal',
  'Concordância Nominal',
  'Regência Verbal e Nominal',
  'Crase',
  'Colocação Pronominal',
  'Acentuação Gráfica',
  'Pontuação - Parte 01',
  'Pontuação - Parte 02',
  'Níveis de Leitura',
  'Tipologia Textual',
  'Gêneros Textuais',
  'Funções da Linguagem',
  'Figuras De Linguagem',
];

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`✔ ${name}`);
}

test('Todas as 38 aulas de Português do Zero resolvem sem vazamento de pastas genéricas (5074 / 5358)', () => {
  for (const lesson of PORTUGUES_DO_ZERO_38_LESSONS) {
    const scope = resolveCuratedLessonScope({
      subjectName: 'Língua Portuguesa',
      topicName: 'Português do Zero',
      lessonNames: [lesson],
      tree,
      resolver: R,
    });
    assert.equal(scope.subjectId, 4899, `${lesson}: subjectId deve ser 4899`);
    assert.ok(scope.subtopicIds.length >= 1, `${lesson}: deve ter pelo menos 1 subtópico`);
    assert.ok(!scope.subtopicIds.includes(5074), `${lesson}: não pode vazar pasta genérica 5074 (Morfologia)`);
    assert.ok(!scope.subtopicIds.includes(5358), `${lesson}: não pode vazar pasta genérica 5358 (Sintaxe)`);
  }
});

test('Aulas compostas e exclusões cirúrgicas em Português', () => {
  const artAdj = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Artigo e Adjetivo - Parte 01'],
    tree,
    resolver: R,
  });
  assert.deepEqual(artAdj.subtopicIds.sort((a, b) => a - b), [20729, 21010]);

  const advConj = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Advérbio e Conjunção- Parte 02'],
    tree,
    resolver: R,
  });
  assert.deepEqual(advConj.subtopicIds.sort((a, b) => a - b), [21255, 21348]);
  assert.ok(advConj.subtopicWeights[21348] > advConj.subtopicWeights[21255], 'Conjunções devem pesar mais que Advérbio');

  const pron = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Pronomes - Parte 01'],
    tree,
    resolver: R,
  });
  assert.ok(pron.excludeSubtopicIds.includes(20261), 'Pronomes exclui Colocação Pronominal');

  const verb = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Verbos - Parte 01'],
    tree,
    resolver: R,
  });
  assert.ok(verb.excludeSubtopicIds.includes(20359), 'Verbos exclui Concordância Verbal');

  const pred = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Predicado e Complementos'],
    tree,
    resolver: R,
  });
  assert.ok(pred.excludeSubtopicIds.includes(5408) && pred.excludeSubtopicIds.includes(5409), 'Predicado exclui Complemento Nominal');
});

test('Caminho universal funciona para todas as outras disciplinas (CTB, Física, Informática, Adm)', () => {
  const cases = [
    { subjectName: 'CTB', lessonNames: ['Sinalização de trânsito'], expectedSubId: 8199 },
    { subjectName: 'Física', topicName: 'Dinâmica', lessonNames: ['DINÂMICA - AULA 04 - FORÇA DE ATRITO'], expectedSubId: 15926 },
    { subjectName: 'Informática', lessonNames: ['Computação em nuvem'], subtopics: ['Tipos de nuvem'], expectedSubId: 3989 },
    { subjectName: 'Direito Administrativo', lessonNames: ['Responsabilidade civil do Estado'], expectedSubId: 1 },
  ];
  for (const c of cases) {
    const scope = resolveCuratedLessonScope({
      subjectName: c.subjectName,
      topicName: c.topicName || '',
      lessonNames: c.lessonNames,
      subtopics: c.subtopics || [],
      tree,
      resolver: R,
    });
    assert.equal(scope.subjectId, c.expectedSubId);
    assert.ok(scope.subtopicIds.length >= 1, `${c.subjectName} deve resolver subtópicos`);
  }
});

test('sanitizeCaveiraHtml remove lixo do MS Word e base64 gigante', () => {
  const dirty = `
    <style>/* Font Definitions */ @font-face {font-family:Calibri;}</style>
    <!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]-->
    <p>ERRADO.&nbsp;A conjun&ccedil;&atilde;o <b>mas</b> indica oposi&ccedil;&atilde;o.</p>
    <img src="https://cdn.caveira.com/img1.png" />
    <img src="data:image/png;base64,${'A'.repeat(1600000)}" />
  `;
  const clean = sanitizeCaveiraHtml(dirty);
  assert.ok(!clean.text.includes('Font Definitions'));
  assert.ok(!clean.text.includes('WordDocument'));
  assert.equal(clean.text, 'ERRADO. A conjunção mas indica oposição.');
  assert.deepEqual(clean.images, ['https://cdn.caveira.com/img1.png']);
});

test('selectCuratedBatch prioriza CEBRASPE >85%, aceita Caveira >85% e múltipla escolha, e exclui <85% quando há pool', () => {
  const makeQ = (id, bancaId, bancaName, pct, votes, numAlts = 2, subId = 21348, outdated = false) => {
    const alts = numAlts === 2
      ? [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }]
      : Array.from({ length: numAlts }, (_, idx) => ({
          answer: String.fromCharCode(65 + idx),
          content: `Alternativa ${idx + 1}`,
        }));
    return normalizeApiQuestion(
      {
        id,
        content: `<p>Enunciado da questão ${id}</p>`,
        supporting_content: '<p>Texto curto.</p>',
        alternatives: alts,
        subject: { id: 4899, name: 'Língua Portuguesa' },
        subtopic: { id: subId, name: 'Conjunções' },
        examining_board: { id: bancaId, name: bancaName },
        year: 2024,
        has_comment: 1,
        outdated,
      },
      {
        stats: { correct: Math.round((pct / 100) * votes), incorrect: votes - Math.round((pct / 100) * votes) },
        correct_answer: alts[0].answer,
      }
    );
  };

  const pool = [
    makeQ(1, 5, 'CEBRASPE', 80.6, 1000, 2), // deve ficar de fora (<=85%)
    makeQ(2, 5, 'CEBRASPE', 94.9, 1700, 2), // gold cebraspe
    makeQ(3, 12, 'Caveira Adaptadas', 91.2, 400, 4), // silver caveira múltipla escolha
    makeQ(4, 2, 'Caveira Inéditas', 88.5, 300, 5), // silver caveira 5 alts
    makeQ(5, 5, 'CEBRASPE', 96.0, 500, 2, 21348, true), // outdated -> descartada
    makeQ(6, 5, 'CEBRASPE', 92.0, 200, 2, 20261), // subtopic excluído -> descartada
  ];

  const res = selectCuratedBatch(pool, {
    targetCount: 3,
    minAccuracyPct: 85,
    beginnerMode: true,
    subtopicWeights: { 21348: 1.65 },
    excludeSubtopicIds: [20261],
    excludeQuestionIds: [],
  });

  assert.equal(res.questions.length, 3);
  assert.deepEqual(res.questions.map((q) => q.apiId), [2, 3, 4]);
  assert.equal(res.meta.over85Count, 3);
  assert.equal(res.meta.fallbackBelow85Count, 0);
  assert.equal(res.meta.multipleChoiceCount, 2);
  assert.equal(res.meta.trueFalseCount, 1);
});

test('deduplicateQuestionCandidates elimina cópias reais do Caveira (Q4387/Q77109, Q77110/Q8557, Q15907/Q98007)', () => {
  const mkRealCtb = (id, content, pct = 92, votes = 1000, alts = null) =>
    normalizeApiQuestion(
      {
        id,
        content,
        supporting_content: '',
        alternatives: alts || [
          { answer: 'C', content: 'Certo' },
          { answer: 'E', content: 'Errado' },
        ],
        subject: { id: 8199, name: 'CTB' },
        subtopic: { id: 8200, name: 'Disposições Preliminares' },
        examining_board: { id: 5, name: 'CEBRASPE' },
        year: 2020,
        has_comment: 1,
      },
      {
        stats: { correct: Math.round((pct / 100) * votes), incorrect: votes - Math.round((pct / 100) * votes) },
        correct_answer: 'C',
      }
    );

  const dupPool = [
    mkRealCtb(
      4387,
      'Quanto às definições adotadas pela Lei n.º 9.503/1997, pelo Código de Trânsito Brasileiro (CTB), Julgue o item a seguir.\n\r\n\n\r\nA operação de carga e descarga feita por pessoas em via pública é considerada trânsito.',
      91,
      900
    ),
    mkRealCtb(77109, 'A operação de carga e descarga feita por pessoas em via pública é considerada trânsito.', 95, 1500),
    mkRealCtb(77110, 'O conceito de trânsito estabelecido pelo CTB não engloba a utilização das vias por animais não conduzidos.', 94, 1400),
    mkRealCtb(8557, 'O conceito de trânsito estabelecido pelo CTB não engloba a utilização das vias por animais não conduzidos.', 89, 800),
    mkRealCtb(
      15907,
      'Considere que um motorista conduza o seu veículo por uma rodovia federal e sofra grave acidente: o seu carro capote por três vezes após passar por um buraco na pista causado pela má conservação e falta de sinalização. Nessa situação, a responsabilidade das entidades que compõem o Sistema Nacional de Trânsito (SNT) será objetiva.',
      90,
      1100
    ),
    mkRealCtb(
      98007,
      'Considere que um motorista conduza o seu veículo por uma rodovia federal e sofra grave acidente: o seu carro capote por três vezes após passar por um buraco na pista causado pela má conservação e falta de sinalização. Nessa situação, a responsabilidade das entidades que compõem o Sistema Nacional de Trânsito (SNT) será objetiva.',
      88,
      700
    ),
  ];

  const batch = selectCuratedBatch(dupPool, {
    targetCount: 10,
    minAccuracyPct: 85,
    beginnerMode: true,
  });

  assert.equal(batch.questions.length, 3, '6 cópias (3 pares) devem reduzir para 3 questões únicas');
  assert.equal(batch.meta.dedupedCount, 3);

  // Exclusão entre sessões por fingerprint mesmo com outro ID
  const crossSession = selectCuratedBatch(
    [dupPool[5]], // Q98007
    {
      targetCount: 5,
      excludeQuestionIds: ['Q15907'],
      excludeFingerprints: [{ content: dupPool[4].content, alternatives: dupPool[4].alternatives }],
    }
  );
  assert.equal(crossSession.questions.length, 0, 'Q98007 deve ser bloqueada quando Q15907 já foi respondida');
});

test('deduplicateQuestionCandidates NÃO colapsa múltipla escolha com enunciado curto e alternativas diferentes', () => {
  const mcA = {
    id: 'Q1001',
    content: 'Assinale a alternativa correta:',
    alternatives: [
      { letter: 'A', text: 'Crase facultativa antes de pronome possessivo.' },
      { letter: 'B', text: 'Uso proibido diante de verbo.' },
      { letter: 'C', text: 'Obrigatória antes de masculino.' },
      { letter: 'D', text: 'Indevida em locuções adverbiais femininas.' },
    ],
  };
  const mcB = {
    id: 'Q1002',
    content: 'Assinale a alternativa correta:',
    alternatives: [
      { letter: 'A', text: 'O sujeito é indeterminado na terceira pessoa do plural.' },
      { letter: 'B', text: 'O verbo haver no sentido de existir é impessoal.' },
      { letter: 'C', text: 'O predicado nominal exige verbo transitivo direto.' },
      { letter: 'D', text: 'Aposto explicativo dispensa pontuação.' },
    ],
  };
  const { unique } = deduplicateQuestionCandidates([mcA, mcB]);
  assert.equal(unique.length, 2, 'Múltipla escolha diferentes não podem ser consideradas duplicatas');
});

test('normalizeApiQuestion resolve payload REAL da API Caveira (strings escalares, exclusão e desambiguação)', () => {
  const ptTreeSubject = tree.subjects.get(4899);

  // 1. Formato real da API: strings escalares para subtopic, subtopic_path, examining_board, difficulty_ids=2
  const realColocacao = normalizeApiQuestion(
    {
      id: 112932,
      content: '<p>Assinale a opção em que a colocação pronominal está correta.</p>',
      supporting_content: '',
      subject: 'Língua Portuguesa (Português)',
      subtopic: 'Colocação pronominal',
      subtopic_path: 'Língua Portuguesa (Português) -> Morfologia - Classes de Palavras -> Pronomes -> Colocação pronominal',
      year: 2026,
      examining_board: 'CAVEIRA (Inéditas)',
      difficulty_ids: 2,
      difficulty: 'Muito fácil',
      situation: 0,
      outdated: 0,
      has_comment: 1,
      alternatives: [
        { answer: 'A', content: 'Não me diga isso.' },
        { answer: 'B', content: 'Me diga isso.' },
        { answer: 'C', content: 'Diga-me não.' },
        { answer: 'D', content: 'Que diga-me.' },
      ],
    },
    { stats: { correct: 950, incorrect: 50 }, correct_answer: 'A' },
    { treeSubject: ptTreeSubject }
  );

  assert.equal(realColocacao.subtopic, 'Colocação pronominal');
  assert.equal(realColocacao.subtopicId, 20261);
  assert.equal(realColocacao.bancaId, 2);
  assert.equal(realColocacao.difficultyId, 2);

  const realPronDem = normalizeApiQuestion(
    {
      id: 103773,
      content: '<p>O pronome demonstrativo "este" retoma termo ainda não mencionado.</p>',
      supporting_content: '',
      subject: 'Língua Portuguesa (Português)',
      subtopic: 'Pronomes demonstrativos',
      subtopic_path: 'Língua Portuguesa (Português) -> Morfologia - Classes de Palavras -> Pronomes -> Pronomes demonstrativos',
      year: 2025,
      examining_board: 'CEBRASPE',
      difficulty_ids: 2,
      situation: 0,
      outdated: 0,
      has_comment: 1,
      alternatives: [
        { answer: 'C', content: 'Certo' },
        { answer: 'E', content: 'Errado' },
      ],
    },
    { stats: { correct: 900, incorrect: 100 }, correct_answer: 'C' },
    { treeSubject: ptTreeSubject }
  );

  assert.equal(realPronDem.subtopicId, 20260);
  assert.equal(realPronDem.bancaId, 5);

  // Em aula de Pronomes (excludeSubtopicIds: [20261]), Colocação pronominal deve ser 100% bloqueada
  const pronScope = resolveCuratedLessonScope({
    subjectName: 'Português',
    lessonNames: ['Pronomes - Parte 01'],
    tree,
    resolver: R,
  });
  const pronBatch = selectCuratedBatch([realColocacao, realPronDem], {
    targetCount: 5,
    excludeSubtopicIds: pronScope.excludeSubtopicIds,
    subtopicWeights: pronScope.subtopicWeights,
  });
  assert.deepEqual(pronBatch.questions.map((q) => q.apiId), [103773]);

  // 2. Desambiguação de "Concordância verbal": 20359 (sob Verbos) vs 5520 (sob Sintaxe de concordância)
  const verbConcord = normalizeApiQuestion(
    {
      id: 50001,
      content: '<p>Questão de concordância ligada a verbos.</p>',
      subject: 'Língua Portuguesa (Português)',
      subtopic: 'Concordância verbal',
      subtopic_path: 'Língua Portuguesa (Português) -> Morfologia - Classes de Palavras -> Verbos -> Concordância verbal',
      examining_board: 'CEBRASPE',
      difficulty_ids: 2,
      situation: 0,
      outdated: 0,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 92, incorrect: 8 }, correct_answer: 'C' },
    { treeSubject: ptTreeSubject }
  );
  const sintConcord = normalizeApiQuestion(
    {
      id: 50002,
      content: '<p>Questão de concordância verbal na sintaxe.</p>',
      subject: 'Língua Portuguesa (Português)',
      subtopic: 'Concordância verbal',
      subtopic_path: 'Língua Portuguesa (Português) -> Sintaxe -> Sintaxe de concordância -> Concordância verbal',
      examining_board: 'CEBRASPE',
      difficulty_ids: 2,
      situation: 0,
      outdated: 0,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 93, incorrect: 7 }, correct_answer: 'C' },
    { treeSubject: ptTreeSubject }
  );
  assert.equal(verbConcord.subtopicId, 20359);
  assert.equal(sintConcord.subtopicId, 5520);

  // 3. Questões anuladas (situation: 1) ou desatualizadas (outdated: 1) devem ser descartadas
  const canceledQ = normalizeApiQuestion(
    {
      id: 50003,
      content: '<p>Questão anulada.</p>',
      examining_board: 'CEBRASPE',
      situation: 1,
      outdated: 0,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 95, incorrect: 5 }, correct_answer: 'C' },
    { treeSubject: ptTreeSubject }
  );
  assert.equal(canceledQ.situationCanceled, true);
  const cleanRes = selectCuratedBatch([canceledQ], { targetCount: 5 });
  assert.equal(cleanRes.questions.length, 0);
});

test('normalizeApiQuestion preserva imagem base64 >80KB do texto de apoio (caso real Q73434), bloqueia SVG/JS e suporta texto longo', () => {
  const largeBase64Png = `data:image/png;base64,${'A'.repeat(90000)}`;
  const q73434 = normalizeApiQuestion(
    {
      id: 73434,
      content: '<p>O sujeito da forma verbal &ldquo;parou&rdquo; (segundo par&aacute;grafo) &eacute; &ldquo;f&aacute;brica&rdquo;.</p>',
      supporting_content: `<p><img src="${largeBase64Png}"><br>Com rela&ccedil;&atilde;o &agrave;s ideias, aos sentidos e &agrave; constru&ccedil;&atilde;o lingu&iacute;stica do texto CG1A1, julgue os pr&oacute;ximos itens</p>`,
      examining_board: 'CEBRASPE',
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 94, incorrect: 6 }, correct_answer: 'C' }
  );

  assert.equal(q73434.supportingImages.length, 1);
  assert.equal(q73434.supportingImages[0], largeBase64Png);
  assert.match(q73434.supportingContent, /texto CG1A1/);

  // Bloqueia data:image/svg+xml e javascript:, mas resolve data-src e caminhos relativos
  const sanitized = sanitizeCaveiraHtml(
    '<p><img src="data:image/svg+xml;base64,PHN2Zz4="><img src="javascript:alert(1)"><img data-src="/storage/texto.png"><img src="//cdn.caveira.com/img.jpg"></p>',
    { maxChars: 12000, maxImages: 8 }
  );
  assert.deepEqual(sanitized.images, [
    'https://app.caveira.com/storage/texto.png',
    'https://cdn.caveira.com/img.jpg',
  ]);

  // Texto de apoio longo (>4000 chars) não é truncado em 3500
  const longText = 'Texto base longo. '.repeat(260); // ~4680 chars
  const qLong = normalizeApiQuestion(
    {
      id: 73435,
      content: '<p>Enunciado</p>',
      supporting_content: `<p>${longText}</p>`,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 90, incorrect: 10 }, correct_answer: 'C' }
  );
  assert.ok(qLong.supportingContent.length > 4000);
});

test('extractFormattedCaveiraHtml e normalizeApiQuestion preservam destaque inline (Q50773, Q82422), ignoram mso-bidi e bloqueiam XSS', () => {
  // 1. Q50773 com span + strong + em
  const q50773 = normalizeApiQuestion(
    {
      id: 50773,
      content: '<p>O termo destacado em &ldquo;Esse novo cen&aacute;rio levou <span style="text-decoration: underline;"><strong><em>os cr&iacute;ticos</em></strong></span> da decis&atilde;o do STF [...]&rdquo; &eacute; complemento direto.</p>',
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 90, incorrect: 10 }, correct_answer: 'C' }
  );
  assert.equal(
    q50773.content,
    'O termo destacado em “Esse novo cenário levou os críticos da decisão do STF [...]” é complemento direto.'
  );
  assert.equal(
    q50773.contentHtml,
    'O termo destacado em “Esse novo cenário levou <u><strong><em>os críticos</em></strong></u> da decisão do STF [...]” é complemento direto.'
  );

  // 2. Estilo inline combinado (font-weight + font-style + text-decoration)
  const inlineCombo = extractFormattedCaveiraHtml(
    '<p>Trecho <span style="font-weight: bold; font-style: italic; text-decoration: underline;">destacado</span> aqui.</p>'
  );
  assert.equal(inlineCombo.html, 'Trecho <strong><em><u>destacado</u></em></strong> aqui.');

  // 3. Q82422 com sublinhado nas alternativas e remoção segura do prefixo "A) "
  const q82422 = normalizeApiQuestion(
    {
      id: 82422,
      content: '<p>Assinale a op&ccedil;&atilde;o que indica a frase cuja estrutura n&atilde;o permite identificar o autor da a&ccedil;&atilde;o sublinhada:</p>',
      alternatives: [
        { answer: 'A', content: '<p>A) <u>Foi decidido</u> pelos deputados que a sess&atilde;o iria terminar.</p>' },
        { answer: 'B', content: '<p>B) Os novos projetos <span style="text-decoration: underline;">ser&atilde;o avaliados</span> pela C&acirc;mara.</p>' },
      ],
    },
    { stats: { correct: 81, incorrect: 19 }, correct_answer: 'C' }
  );
  assert.equal(q82422.alternatives[0].text, 'Foi decidido pelos deputados que a sessão iria terminar.');
  assert.equal(q82422.alternatives[0].html, '<u>Foi decidido</u> pelos deputados que a sessão iria terminar.');
  assert.equal(q82422.alternatives[1].html, 'Os novos projetos <u>serão avaliados</u> pela Câmara.');

  // Teste direto de stripLeadingLetterFromFormattedHtml com tag envolvendo prefixo
  assert.equal(
    stripLeadingLetterFromFormattedHtml('<strong>A) <u>Foi decidido</u></strong> pelos deputados', 'A'),
    '<strong><u>Foi decidido</u></strong> pelos deputados'
  );

  // 4. Spans aninhados, mso-bidi-font-weight não deve virar bold, cor cromática vs cinza, mark, sup/sub
  const nestedAndWord = extractFormattedCaveiraHtml(
    '<p><span style="mso-bidi-font-weight: bold; color: #333333;">Normal</span> <span style="color: #dc2626;"><span>Alerta</span></span> <span style="background-color: yellow;">Grifado</span> x<sup>2</sup> H<sub>2</sub>O</p>'
  );
  assert.equal(
    nestedAndWord.html,
    'Normal <strong>Alerta</strong> <mark>Grifado</mark> x<sup>2</sup> H<sub>2</sub>O'
  );

  // 5. Texto sem formatação retorna html vazio
  const plain = extractFormattedCaveiraHtml('<p>Apenas texto simples sem destaque.</p>');
  assert.equal(plain.text, 'Apenas texto simples sem destaque.');
  assert.equal(plain.html, '');

  // 6. Truncamento balanceado em maxChars
  const trunc = extractFormattedCaveiraHtml('<p>Inicio <strong>muito longo que vai cortar aqui</strong> fim</p>', { maxChars: 18 });
  assert.ok(trunc.html.endsWith('</strong>…'));

  // 7. XSS removido por completo
  const xss = extractFormattedCaveiraHtml(
    '<p>Seguro <script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)" onclick="alert(2)"><u>clicável</u></a></p>'
  );
  assert.equal(xss.html, 'Seguro <u>clicável</u>');
  assert.ok(!/script|onerror|onclick|javascript:/i.test(xss.html));
});

test('extractFormattedCaveiraHtml e sanitizeCaveiraHtml não truncam em "<" literal, separam células de tabela e preservam imagens de comentário', () => {
  const unclosedLt = extractFormattedCaveiraHtml(
    '<p>Resposta: &ldquo;Ningu&eacute;m&rdquo; (sujeito < simples) e continua o texto completo aqui.</p>'
  );
  assert.equal(
    unclosedLt.text,
    'Resposta: “Ninguém” (sujeito < simples) e continua o texto completo aqui.'
  );

  const literalLtRaw = extractFormattedCaveiraHtml(
    '<p>Resposta: “Ninguém” (sujeito <- simples) e continua <strong>normalmente</strong>.</p>'
  );
  assert.equal(
    literalLtRaw.text,
    'Resposta: “Ninguém” (sujeito <- simples) e continua normalmente.'
  );
  assert.equal(
    literalLtRaw.html,
    'Resposta: “Ninguém” (sujeito &lt;- simples) e continua <strong>normalmente</strong>.'
  );

  const mathInequality = extractFormattedCaveiraHtml('<p>Se x < 5 e y > 2, então <b>vale</b>.</p>');
  assert.equal(mathInequality.text, 'Se x < 5 e y > 2, então vale.');
  assert.equal(mathInequality.html, 'Se x &lt; 5 e y &gt; 2, então <strong>vale</strong>.');

  const tableHtml = sanitizeCaveiraHtml(
    '<p>Veja s&oacute;:</p><table><tr><td>TRECHO ORIGINAL</td><td>Ningu&eacute;m ignora</td></tr></table><p><img src="https://cdn.caveira.com/comentario.png"></p><p>Conclus&atilde;o final.</p>',
    { maxChars: 12000, maxImages: 8 }
  );
  assert.match(tableHtml.text, /TRECHO ORIGINAL Ninguém ignora/);
  assert.match(tableHtml.text, /Conclusão final\./);
  assert.deepEqual(tableHtml.images, ['https://cdn.caveira.com/comentario.png']);
});

test('caveiraHtmlSanitizer decodifica entidades gregas e matemáticas de Física (&alpha;, &theta;, &Delta;, &le;)', () => {
  const res = extractFormattedCaveiraHtml(
    '<p>Considere &alpha; = 30&deg;, &theta; = 45&deg;, &Delta;S = v<sub>0</sub>t e t &le; 5 s.</p>'
  );
  assert.equal(res.text, 'Considere α = 30°, θ = 45°, ΔS = v0t e t ≤ 5 s.');
});

test('questionScopeGuard e selectCuratedBatch bloqueiam Q13917, Q64769, Q32857 e aulas futuras em Queda Livre', () => {
  const scopeContext = {
    topicName: 'Queda Livre',
    lessonNames: ['Foco Cebraspe: Queda Livre'],
    futureLessonTitles: ['Lançamento Horizontal', 'Lançamento Oblíquo', 'Leis de Newton'],
  };

  const mkPhysQ = (idNum, supporting_content, content, bancaId = 2, bancaName = 'CAVEIRA (Inéditas)', pct = 90) =>
    normalizeApiQuestion(
      {
        id: idNum,
        content,
        supporting_content,
        subject: { id: 1, name: 'Física' },
        subtopic: { id: 123, name: 'Queda Livre' },
        examining_board: { id: bancaId, name: bancaName },
        year: 2024,
        has_comment: 1,
        alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
      },
      { stats: { correct: pct, incorrect: 100 - pct }, correct_answer: 'C' }
    );

  const q13917 = mkPhysQ(
    13917,
    'Sobre movimento vertical no vácuo, analise as assertivas 39 e 40.',
    'Um objeto de 10 g é atirado verticalmente para cima com velocidade de 12 m/s.'
  );
  const q64769 = mkPhysQ(
    64769,
    'Considere uma pedra sendo lançada horizontalmente do alto de um edifício de 125,0 m de altura.',
    'Pode-se afirmar, corretamente, que a velocidade com que a pedra foi lançada é de 2 m/s.'
  );
  const q32857 = mkPhysQ(
    32857,
    'Um coco foi rebolado do alto de um prédio de 15m de altura com uma velocidade V0 = 10 m/s numa direção que forma um ângulo &alpha; = 30° com a horizontal. Se a gravidade local vale g = 10 m/s2 e a resistência do ar é desprezível, julgue os itens a seguir:',
    'O módulo da velocidade do coco ao atingir o solo possui o mesmo módulo da velocidade no lançamento.'
  );
  const qClean = mkPhysQ(
    77777,
    '',
    'Um objeto é abandonado do repouso a 80 m de altura em queda livre, desprezando-se a resistência do ar e adotando g = 10 m/s².',
    5,
    'CEBRASPE',
    92
  );
  const qFutureDyn = mkPhysQ(
    55555,
    '',
    'Com base nas Leis de Newton, calcule a força resultante sobre o bloco em queda.'
  );

  assert.match(q32857.supportingContent, /ângulo α = 30°/);
  assert.equal(evaluateQuestionScopeContamination(q13917, scopeContext).contaminated, true);
  assert.equal(evaluateQuestionScopeContamination(q64769, scopeContext).contaminated, true);
  assert.equal(evaluateQuestionScopeContamination(q32857, scopeContext).contaminated, true);
  assert.equal(evaluateQuestionScopeContamination(qFutureDyn, scopeContext).contaminated, true);
  assert.equal(evaluateQuestionScopeContamination(qClean, scopeContext).contaminated, false);

  const batch = selectCuratedBatch([q13917, q64769, q32857, qFutureDyn, qClean], {
    targetCount: 10,
    minAccuracyPct: 85,
    beginnerMode: true,
    scopeContext,
  });
  assert.deepEqual(batch.questions.map((q) => q.id), ['Q77777']);
  assert.equal(batch.meta.contaminatedCount, 4);
});

test('questionScopeGuard NÃO gera falso positivo na Q99733 (Lançamento Horizontal com "desprezando qualquer tipo de atrito"), bloqueia oblíquo e respeita allowQuestionIds', () => {
  const lhScope = {
    topicName: 'Lançamento Horizontal',
    lessonNames: ['Lançamento Horizontal'],
    futureLessonTitles: ['Atrito', 'Força de Atrito', 'Lançamento Oblíquo', 'Energia Cinética', 'Gravitação'],
  };

  const q99733 = normalizeApiQuestion(
    {
      id: 99733,
      supporting_content:
        'Situação hipotética: Uma granada é lançada horizontalmente do alto de uma torre com velocidade de 15 m/s e leva 2 s para atingir o solo. Adotando g = 10 m/s² e desprezando qualquer tipo de atrito, analise e julgue as assertivas a seguir:',
      content: 'Assertiva: A distância horizontal percorrida é superior a 32 m.',
      subject: { id: 1, name: 'Física' },
      subtopic: { id: 456, name: 'Cálculo do alcance horizontal' },
      subtopic_path: 'Física -> Mecânica -> Cinemática -> Movimentos Verticais e Horizontais no Vácuo -> Lançamento horizontal no vácuo -> Cálculo do alcance horizontal',
      examining_board: { id: 2, name: 'CAVEIRA (Inéditas)' },
      year: 2026,
      has_comment: 1,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 90, incorrect: 10 }, correct_answer: 'E' }
  );

  const q32857 = normalizeApiQuestion(
    {
      id: 32857,
      supporting_content:
        'Um coco foi rebolado do alto de um prédio de 15m de altura com uma velocidade V0 = 10 m/s numa direção que forma um ângulo &alpha; = 30° com a horizontal.',
      content: 'O módulo da velocidade do coco ao atingir o solo possui o mesmo módulo da velocidade no lançamento.',
      subject: { id: 1, name: 'Física' },
      subtopic: { id: 456, name: 'Lançamento horizontal no vácuo' },
      examining_board: { id: 2, name: 'CAVEIRA (Inéditas)' },
      year: 2020,
      has_comment: 1,
      alternatives: [{ answer: 'C', content: 'Certo' }, { answer: 'E', content: 'Errado' }],
    },
    { stats: { correct: 74, incorrect: 26 }, correct_answer: 'E' }
  );

  assert.equal(evaluateQuestionScopeContamination(q99733, lhScope).contaminated, false);
  assert.equal(evaluateQuestionScopeContamination(q32857, lhScope).contaminated, true);
  assert.equal(
    evaluateQuestionScopeContamination(q32857, { ...lhScope, allowQuestionIds: ['Q32857'] }).contaminated,
    false
  );
});

console.log(`\n🎉 ${passed} suítes de curadoria passaram 100%!`);
