export const MAX_CLOUD_DATA_URI_CHARS = 12000;

export function isHeavyInlineBase64Image(value) {
  if (typeof value !== 'string') return false;
  return (
    value.startsWith('data:image/') &&
    value.includes(';base64,') &&
    value.length > MAX_CLOUD_DATA_URI_CHARS
  );
}

export function stripHeavyBase64FromImageList(list) {
  if (!Array.isArray(list)) return list;
  return list.filter((item) => !isHeavyInlineBase64Image(item));
}

export function slimQuestionForCloud(question) {
  if (!question || typeof question !== 'object') return question;

  let changed = false;
  const next = { ...question };

  for (const field of ['supportingImages', 'contentImages', 'teacherCommentImages']) {
    if (Array.isArray(question[field])) {
      const filtered = stripHeavyBase64FromImageList(question[field]);
      if (filtered.length !== question[field].length) {
        next[field] = filtered;
        changed = true;
      }
    }
  }

  return changed ? next : question;
}

export function slimReviewForCloud(review) {
  if (!review || typeof review !== 'object') return review;
  if (!review.questionData || typeof review.questionData !== 'object') return review;

  const slimmedData = slimQuestionForCloud(review.questionData);
  if (slimmedData === review.questionData) return review;

  return {
    ...review,
    questionData: slimmedData,
  };
}

export function slimCloudPayloadForSupabase(payload) {
  if (!payload || typeof payload !== 'object') return payload;

  const next = { ...payload };
  if (Array.isArray(payload.caveiraQuestions)) {
    next.caveiraQuestions = payload.caveiraQuestions.map(slimQuestionForCloud);
  }
  if (Array.isArray(payload.reviews)) {
    next.reviews = payload.reviews.map(slimReviewForCloud);
  }
  return next;
}
