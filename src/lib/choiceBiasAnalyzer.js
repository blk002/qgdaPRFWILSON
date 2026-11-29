// #2 — Detector de Viés Certo vs. Errado (Raio-X da Intuição)
// Analisa se o usuário marca Certo demais (otimista) ou Errado demais (paranoico),
// tanto no geral quanto em situações de dúvida/chute, por disciplina e globalmente.

const MULTI_CHOICE_BANCAS = [
  'FGV', 'FCC', 'VUNESP', 'CESGRANRIO', 'IBFC', 'AOCP',
  'IDECAN', 'QUADRIX', 'CONSULPLAN', 'OBJETIVA', 'FUNDATEC'
];

function normalizeChoiceCE(raw) {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'C' || clean === 'CERTO') return 'C';
  if (clean === 'E' || clean === 'ERRADO') return 'E';
  return '';
}

function isBinaryCebraspeQuestion(q) {
  if (!q || typeof q !== 'object') return false;
  const userChoice = normalizeChoiceCE(q.userChoice);
  const correctChoice = normalizeChoiceCE(q.correctChoice);
  if (!userChoice || !correctChoice) {
    return false;
  }
  if (Array.isArray(q.alternatives) && q.alternatives.length > 2) return false;
  const bancaUpper = String(q.banca || '').toUpperCase();
  if (MULTI_CHOICE_BANCAS.some((b) => bancaUpper.includes(b))) return false;
  return true;
}

function initBucket(label) {
  return {
    subject: label,
    total: 0,
    markedC: 0,
    markedE: 0,
    errorsWhenC: 0,
    errorsWhenE: 0,
    doubtTotal: 0,
    doubtMarkedC: 0,
    doubtErrorsC: 0,
    doubtMarkedE: 0,
    doubtErrorsE: 0,
  };
}

function finalizeBucket(b) {
  const pctC = b.total > 0 ? Math.round((b.markedC / b.total) * 100) : 0;
  const pctE = b.total > 0 ? 100 - pctC : 0;
  const errorRateWhenC = b.markedC > 0 ? Math.round((b.errorsWhenC / b.markedC) * 100) : null;
  const errorRateWhenE = b.markedE > 0 ? Math.round((b.errorsWhenE / b.markedE) * 100) : null;
  const doubtErrorRateC = b.doubtMarkedC > 0 ? Math.round((b.doubtErrorsC / b.doubtMarkedC) * 100) : null;
  const doubtErrorRateE = b.doubtMarkedE > 0 ? Math.round((b.doubtErrorsE / b.doubtMarkedE) * 100) : null;

  const rateDiffCE =
    errorRateWhenC !== null && errorRateWhenE !== null ? errorRateWhenC - errorRateWhenE : 0;

  let biasDirection = 'equilibrado';
  if (
    (b.markedC >= 2 && (pctC >= 65 || rateDiffCE >= 12)) ||
    (b.doubtMarkedC >= 2 && (doubtErrorRateC || 0) >= 65 && (doubtErrorRateC || 0) > (doubtErrorRateE || 0))
  ) {
    biasDirection = 'otimista';
  } else if (
    (b.markedE >= 2 && (pctE >= 65 || rateDiffCE <= -12)) ||
    (b.doubtMarkedE >= 2 && (doubtErrorRateE || 0) >= 65 && (doubtErrorRateE || 0) > (doubtErrorRateC || 0))
  ) {
    biasDirection = 'paranoico';
  }

  let severity = 'neutro';
  let headline = b.total < 2
    ? 'Amostra inicial (1q) — resolva mais questões C/E nesta disciplina para calibrar o viés.'
    : `Distribuição equilibrada entre Certo (${pctC}%) e Errado (${pctE}%).`;

  if (b.doubtMarkedE >= 2 && doubtErrorRateE >= 65 && (doubtErrorRateC === null || doubtErrorRateE >= doubtErrorRateC + 10)) {
    severity = doubtErrorRateE >= 75 || b.doubtErrorsE >= 3 ? 'critico' : 'alerta';
    headline = `Em ${b.subject}, quando você marca ERRADO em dúvida, erra ${doubtErrorRateE}% (${b.doubtErrorsE}/${b.doubtMarkedE}).`;
  } else if (b.doubtMarkedC >= 2 && doubtErrorRateC >= 65 && (doubtErrorRateE === null || doubtErrorRateC >= doubtErrorRateE + 10)) {
    severity = doubtErrorRateC >= 75 || b.doubtErrorsC >= 3 ? 'critico' : 'alerta';
    headline = `Em ${b.subject}, quando você marca CERTO em dúvida, erra ${doubtErrorRateC}% (${b.doubtErrorsC}/${b.doubtMarkedC}).`;
  } else if (biasDirection === 'paranoico') {
    severity = pctE >= 72 || (errorRateWhenE !== null && errorRateWhenE >= 60) ? 'critico' : 'alerta';
    headline = `Em ${b.subject}, tendência a marcar ERRADO (${pctE}%)${
      errorRateWhenE !== null ? ` com ${errorRateWhenE}% de erro ao marcar E` : ''
    }.`;
  } else if (biasDirection === 'otimista') {
    severity = pctC >= 72 || (errorRateWhenC !== null && errorRateWhenC >= 60) ? 'critico' : 'alerta';
    headline = `Em ${b.subject}, tendência a marcar CERTO (${pctC}%)${
      errorRateWhenC !== null ? ` com ${errorRateWhenC}% de erro ao marcar C` : ''
    }.`;
  }

  return {
    ...b,
    pctC,
    pctE,
    errorRateWhenC,
    errorRateWhenE,
    doubtErrorRateC,
    doubtErrorRateE,
    biasDirection,
    severity,
    headline,
  };
}

export function analyzeChoiceBias(questions = []) {
  const list = Array.isArray(questions) ? questions : [];
  const globalBucket = initBucket('Geral');
  const disciplineMap = new Map();

  for (const q of list) {
    if (!isBinaryCebraspeQuestion(q)) continue;
    const userChoice = normalizeChoiceCE(q.userChoice);
    const isError = !q.hit;
    const isDoubt = q.confidence === 'duvida' || q.confidence === 'chute';
    const subj = q.canonicalSubject || q.subject || 'Outras Disciplinas';

    let dBucket = disciplineMap.get(subj);
    if (!dBucket) {
      dBucket = initBucket(subj);
      disciplineMap.set(subj, dBucket);
    }

    for (const target of [globalBucket, dBucket]) {
      target.total += 1;
      if (userChoice === 'C') {
        target.markedC += 1;
        if (isError) target.errorsWhenC += 1;
        if (isDoubt) {
          target.doubtTotal += 1;
          target.doubtMarkedC += 1;
          if (isError) target.doubtErrorsC += 1;
        }
      } else {
        target.markedE += 1;
        if (isError) target.errorsWhenE += 1;
        if (isDoubt) {
          target.doubtTotal += 1;
          target.doubtMarkedE += 1;
          if (isError) target.doubtErrorsE += 1;
        }
      }
    }
  }

  const global = finalizeBucket(globalBucket);
  const severityRank = { critico: 0, alerta: 1, neutro: 2 };

  const disciplines = Array.from(disciplineMap.values())
    .map(finalizeBucket)
    .sort((a, b) => {
      if (severityRank[a.severity] !== severityRank[b.severity]) {
        return severityRank[a.severity] - severityRank[b.severity];
      }
      return b.total - a.total;
    });

  const worstInsights = disciplines.filter((d) => d.severity !== 'neutro').slice(0, 4);

  return {
    totalAnalyzed: global.total,
    global,
    disciplines,
    worstInsights,
  };
}
