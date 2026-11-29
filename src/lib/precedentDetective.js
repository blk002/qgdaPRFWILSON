// #17 — "Detetive de Precedentes" (100% Local, Sem IA)
// Quando o usuário erra ou revisa uma questão no FSRS, varre caveiraQuestions
// procurando outra questão do mesmo artigo/lei/subtópico que ele JÁ ACERTOU.

import {
  extractLegalSignatures,
  extractSemanticTokens,
  extractLeafTopicNorm,
} from './errorClusters.js';

export function findHitPrecedentsForQuestion(targetQuestion, allQuestions = [], options = {}) {
  if (!targetQuestion || typeof targetQuestion !== 'object') return [];
  const limit = options.limit || 3;
  const minScore = options.minScore || 28;
  const list = Array.isArray(allQuestions) ? allQuestions : [];

  const targetId = String(targetQuestion.id || '').toUpperCase();
  const targetSubj = targetQuestion.canonicalSubject || targetQuestion.subject || '';
  const targetLeaf = extractLeafTopicNorm(targetQuestion);
  const targetSig = extractLegalSignatures(targetQuestion);
  const targetDevKeys = new Set(targetSig.specificDevices.map((d) => d.key));
  const targetLawKeys = new Set(targetSig.laws.map((l) => l.key));
  const targetTokens = extractSemanticTokens(
    `${targetQuestion.topic || ''} ${targetQuestion.content || ''} ${targetQuestion.teacherComment || ''}`
  );
  const targetTokenSet = new Set(targetTokens);

  const seenIds = new Set();
  const candidates = [];

  for (const q of list) {
    if (!q || !q.hit || !q.id) continue;
    const candId = String(q.id).toUpperCase();
    if (candId === targetId || seenIds.has(candId)) continue;
    seenIds.add(candId);

    const candSubj = q.canonicalSubject || q.subject || '';
    const sameSubject = Boolean(targetSubj && candSubj && targetSubj === candSubj);
    const candSig = extractLegalSignatures(q);

    const sharedDevices = candSig.specificDevices.filter((d) => targetDevKeys.has(d.key));
    const sharedLaws = candSig.laws.filter((l) => targetLawKeys.has(l.key));

    // Exige mesma disciplina OU dispositivo legal específico idêntico
    if (!sameSubject && sharedDevices.length === 0) continue;

    const candLeaf = extractLeafTopicNorm(q);
    const sameLeaf = Boolean(sameSubject && targetLeaf && candLeaf && targetLeaf === candLeaf);

    const candTokens = extractSemanticTokens(`${q.topic || ''} ${q.content || ''} ${q.teacherComment || ''}`);
    const sharedTokens = [];
    for (const tok of candTokens) {
      if (targetTokenSet.has(tok)) sharedTokens.push(tok);
    }

    const unionSize = targetTokenSet.size + candTokens.length - sharedTokens.length;
    const jaccard = unionSize > 0 ? sharedTokens.length / unionSize : 0;

    let score = 0;
    const reasons = [];

    if (sharedDevices.length > 0) {
      score += sharedDevices.length * 60;
      reasons.push(`Mesmo ${sharedDevices[0].label.split(' · ')[0]}`);
    }
    if (sameLeaf) {
      score += 28;
      reasons.push('Mesmo subtópico');
    }
    if (sameSubject && sharedLaws.length > 0) {
      score += 12;
      if (reasons.length === 0) reasons.push(sharedLaws[0].label);
    }
    if (sharedTokens.length >= 2) {
      score += Math.round(jaccard * 42) + sharedTokens.length * 4;
      if (reasons.length === 0) {
        reasons.push(`Regra semelhante (${sharedTokens.slice(0, 3).join(', ')})`);
      }
    }

    if (score < minScore) continue;

    // Bônus de utilidade: questões com bizu salvo e domínio real aparecem primeiro
    if (q.userNote && String(q.userNote).trim()) score += 10;
    if (q.confidence === 'sabia') score += 6;

    candidates.push({
      id: q.id,
      content: q.content || '',
      subject: candSubj,
      topic: q.topic || '',
      banca: q.banca || '',
      ano: q.ano || '',
      correctChoice: q.correctChoice || 'C',
      userChoice: q.userChoice || 'C',
      confidence: q.confidence || 'sabia',
      userNote: q.userNote || '',
      teacherComment: q.teacherComment || '',
      score,
      matchReason: reasons.slice(0, 2).join(' · ') || 'Precedente na disciplina',
      sharedDevices: sharedDevices.map((d) => d.label),
      sharedKeywords: sharedTokens.slice(0, 4),
    });
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
