/**
 * Pure sanitizers for Caveira question records (legacy phantom attempts & scraped banca metadata).
 */

export function sanitizeCaveiraBanca(rawBanca) {
  const cleaned = String(rawBanca || '')
    .replace(/\s*(?:N[ií]vel|Institui[cç][aã]o|[OÓ]rg[aã]o|Ano|Cargo|Prova)\s*:[\s\S]*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || /^a\s+definir$/i.test(cleaned) || cleaned === '-' || cleaned === '—') {
    return '';
  }
  return cleaned;
}

export function isLegacyPhantomAttempt(attempt) {
  if (!attempt || typeof attempt !== 'object') return false;
  const choice = String(attempt.userChoice || '').trim();
  const dur = Number(attempt.durationSeconds || 0);
  return !choice && attempt.hit === false && dur === 0;
}

export function sanitizeCaveiraQuestionRecord(question) {
  if (!question || typeof question !== 'object') return question;

  let changed = false;
  let next = question;

  if (question.banca !== undefined) {
    const cleanBanca = sanitizeCaveiraBanca(question.banca);
    if (cleanBanca !== question.banca) {
      next = { ...next, banca: cleanBanca };
      changed = true;
    }
  }

  if (Array.isArray(question.attempts) && question.attempts.length > 1) {
    const validAttempts = question.attempts.filter((a) => a && !isLegacyPhantomAttempt(a));
    if (validAttempts.length > 0 && validAttempts.length < question.attempts.length) {
      const latest = validAttempts[validAttempts.length - 1];
      const nextChoice = String(next.userChoice || '').trim() || String(latest.userChoice || '').trim();
      const nextHit = !String(next.userChoice || '').trim() ? Boolean(latest.hit) : Boolean(next.hit);
      next = {
        ...next,
        attempts: validAttempts,
        userChoice: nextChoice,
        hit: nextHit,
      };
      changed = true;
    }
  }

  return changed ? next : question;
}
