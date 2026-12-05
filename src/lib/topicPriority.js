// Helpers puros para escolher e priorizar o assunto inicial de uma disciplina.

export function getTopicIdentityKey(topic, idx = 0) {
  if (topic && topic.id !== undefined && topic.id !== null && String(topic.id) !== '') {
    return String(topic.id);
  }
  if (topic && topic.name) {
    return String(topic.name);
  }
  return String(idx);
}

export function getIncompleteTopics(subject) {
  const topics = Array.isArray(subject?.topics) ? subject.topics : [];
  const result = [];
  topics.forEach((t, idx) => {
    if (!t) return;
    const total = Number(t.total) || 0;
    const completed = Number(t.completed) || 0;
    if (completed < total) {
      result.push({
        key: getTopicIdentityKey(t, idx),
        id: t.id,
        name: t.name || `Assunto ${idx + 1}`,
        completed,
        total,
        remaining: total - completed,
        index: idx,
      });
    }
  });
  return result;
}

/**
 * Move o assunto escolhido (`targetTopicKey`) para a posição do primeiro assunto incompleto
 * da disciplina, mantendo assuntos já concluídos intactos no topo e os demais incompletos logo em seguida.
 */
export function reorderTopicsWithPriority(topics = [], targetTopicKey) {
  if (!Array.isArray(topics) || topics.length < 2 || targetTopicKey === undefined || targetTopicKey === null || targetTopicKey === '') {
    return topics;
  }

  const targetStr = String(targetTopicKey);
  const targetIdx = topics.findIndex(
    (t, idx) => getTopicIdentityKey(t, idx) === targetStr || String(t?.name || '') === targetStr
  );
  if (targetIdx === -1) return topics;

  const targetTopic = topics[targetIdx];
  const targetTotal = Number(targetTopic?.total) || 0;
  const targetCompleted = Number(targetTopic?.completed) || 0;
  if (targetCompleted >= targetTotal) return topics;

  const firstIncompleteIdx = topics.findIndex((t) => (Number(t?.completed) || 0) < (Number(t?.total) || 0));
  if (firstIncompleteIdx === -1 || targetIdx === firstIncompleteIdx) return topics;

  const next = [...topics];
  const [moved] = next.splice(targetIdx, 1);
  const insertAt = targetIdx < firstIncompleteIdx ? firstIncompleteIdx - 1 : firstIncompleteIdx;
  next.splice(insertAt, 0, moved);
  return next;
}
