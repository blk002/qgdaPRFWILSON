import assert from 'node:assert/strict';
import { arePlainValuesEqual } from '../plainEqual.js';
import { sanitizeCaveiraBanca, sanitizeCaveiraQuestionRecord } from '../caveiraQuestionSanitizer.js';
import { detectOutdatedLawRisk } from '../outdatedLawRadar.js';
import { getSubjectDotColorClass } from '../subjectColors.js';
import { findCourseVideoMatch } from '../../utils/caveiraAnalytics.js';
import { saveLocalRestorePoint, computeBackupFingerprint } from '../backupManager.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('arePlainValuesEqual ignores object key order', () => {
  assert.equal(arePlainValuesEqual({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }), true);
  assert.equal(arePlainValuesEqual({ a: 1, b: [1, 2] }, { b: [1, 3], a: 1 }), false);
});

test('sanitizeCaveiraBanca strips scraped Nível/Instituição garbage and A definir', () => {
  assert.equal(sanitizeCaveiraBanca('A definirNível:  A definirInstituição:  Instituição do teste'), '');
  assert.equal(sanitizeCaveiraBanca('CEBRASPE Nível: Médio'), 'CEBRASPE');
  assert.equal(sanitizeCaveiraBanca('CAVEIRA (Inéditas)'), 'CAVEIRA (Inéditas)');
});

test('sanitizeCaveiraQuestionRecord removes legacy phantom attempts without wiping real attempts', () => {
  const cleaned = sanitizeCaveiraQuestionRecord({
    id: 'Q98007',
    banca: 'CEBRASPE',
    userChoice: 'C',
    hit: true,
    attempts: [
      { hit: true, timestamp: '2026-11-30T17:14:14.125Z', userChoice: 'C', durationSeconds: 331 },
      { hit: false, timestamp: '2026-11-30T17:14:14.398Z', userChoice: '', durationSeconds: 0 },
    ],
  });
  assert.equal(cleaned.attempts.length, 1);
  assert.equal(cleaned.attempts[0].userChoice, 'C');
  assert.equal(cleaned.attempts[0].hit, true);

  // Single legitimate FPS timeout attempt must NOT be stripped
  const fpsTimeout = sanitizeCaveiraQuestionRecord({
    id: 'fps-1',
    userChoice: '-',
    hit: false,
    attempts: [{ hit: false, timestamp: '2026-11-27T16:19:00.882Z', userChoice: '-', durationSeconds: 24 }],
  });
  assert.equal(fpsTimeout.attempts.length, 1);
});

test('findCourseVideoMatch does NOT link LGPD Q113740 to Proporção e Regra de Três', () => {
  const q113740 = {
    id: 'Q113740',
    subject: 'Legislação Penal e Processual Penal Especial',
    topic: 'Lei nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais).',
    content:
      'Por disciplinar a proteção de dados no ambiente virtual, a LGPD aplica-se exclusivamente ao tratamento de dados pessoais realizado em meios digitais, não alcançando os dados mantidos em suporte físico, como fichas e prontuários em papel.',
  };
  const courseMap = {
    '194::top 3 proporcao e regra de tres': {
      url: 'https://app.caveira.com/courses/194/modules/1540/playground',
      title: 'TOP 3 - Proporção e Regra de Três - Teoria - Parte 01',
      subject: '',
      moduleName: '',
      topics: [
        {
          label: 'Aplicação: calcular homens e mulheres a partir do total (festa com 64 pessoas)',
          mmss: '00:29:01',
          seconds: 1741,
        },
      ],
    },
    '81::informatica internet': {
      url: 'https://app.caveira.com/courses/81/modules/100/playground',
      title: 'Internet e Intranet - Parte 01',
      subject: 'Informática',
      moduleName: 'Redes',
      topics: [{ label: 'Intranet x Extranet x Internet', mmss: '00:05:10', seconds: 310 }],
    },
  };

  assert.equal(findCourseVideoMatch(q113740, courseMap, {}), null);

  const infoMatch = findCourseVideoMatch(
    {
      id: 'Q112956',
      subject: 'Informática',
      topic: 'Internet ➔ Intranet x Extranet x Internet',
      content: 'A intranet é uma rede privada que utiliza os mesmos protocolos da Internet.',
    },
    courseMap,
    {}
  );
  assert.ok(infoMatch && infoMatch.url.includes('/courses/81/modules/100/playground'));
});

test('detectOutdatedLawRisk skips unchanged CTB Disposições Preliminares and flags real CNH/8.666 risks', () => {
  const basicCtb2009 = {
    id: 'Q98007',
    ano: '2009',
    subject: 'Código de Trânsito Brasileiro - CTB (Lei nº. 9.503/97)',
    topic: 'DISPOSIÇÕES PRELIMINARES',
    content: 'Considere que um motorista conduza o seu veículo por uma rodovia federal...',
  };
  assert.equal(detectOutdatedLawRisk(basicCtb2009), null);

  const cnh2019 = {
    id: 'Q12345',
    ano: '2019',
    subject: 'Trânsito (CTB)',
    topic: 'Habilitação',
    content: 'A validade da CNH será de cinco anos para condutores com menos de sessenta e cinco anos.',
  };
  const cnhRisk = detectOutdatedLawRisk(cnh2019);
  assert.ok(cnhRisk && cnhRisk.milestoneId === 'ctb_14071_2020');

  const licitacao8666 = {
    id: 'Q54321',
    ano: '2022',
    subject: 'Direito Administrativo',
    topic: 'Licitações',
    content: 'Nos termos da Lei 8.666/1993, a modalidade tomada de preços exige cadastro prévio.',
  };
  assert.ok(detectOutdatedLawRisk(licitacao8666)?.milestoneId === 'licitacoes_14133_2021');
});

test('getSubjectDotColorClass returns compiled solid bg-* classes even for legacy colors', () => {
  assert.equal(getSubjectDotColorClass('bg-cyan-700 text-white'), 'bg-cyan-500 dark:bg-cyan-400');
  assert.equal(getSubjectDotColorClass('bg-emerald-200 text-emerald-900'), 'bg-emerald-500 dark:bg-emerald-400');
  assert.equal(getSubjectDotColorClass('bg-slate-200 text-slate-900'), 'bg-slate-400 dark:bg-slate-500');
});

test('saveLocalRestorePoint suppresses consecutive identical cloud_sync backups', () => {
  const mem = {};
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
    setItem: (k, v) => {
      mem[k] = String(v);
    },
    removeItem: (k) => {
      delete mem[k];
    },
  };

  const sampleData = {
    subjects: { s1: { id: 's1', name: 'FÍSICA', topics: [{ total: 10, completed: 2 }] } },
    reviews: [{ id: 'r1' }],
    userStats: { xp: 1445 },
    coins: 330,
  };

  const first = saveLocalRestorePoint(sampleData, { reason: 'cloud_sync', userId: 'u1' });
  assert.ok(first);
  // Simulate > 5 minutes elapsed on stored entry, same fingerprint
  const stored = JSON.parse(mem.prf_qg_backups);
  stored[0].timestamp = Date.now() - 10 * 60 * 1000;
  mem.prf_qg_backups = JSON.stringify(stored);

  assert.equal(computeBackupFingerprint(sampleData), computeBackupFingerprint(stored[0].data));
  saveLocalRestorePoint(sampleData, { reason: 'cloud_sync', userId: 'u1' });
  const after = JSON.parse(mem.prf_qg_backups);
  assert.equal(after.length, 1);
});

if (process.exitCode) {
  process.exit(process.exitCode);
}
console.log(`All ${passed} audit fix tests passed.`);
