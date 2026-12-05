import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CLOUD_DATA_URI_CHARS,
  isHeavyInlineBase64Image,
  stripHeavyBase64FromImageList,
  slimQuestionForCloud,
  slimReviewForCloud,
  slimCloudPayloadForSupabase,
} from '../cloudPayloadSlimmer.js';

const TINY_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const HEAVY_DATA_URI = `data:image/png;base64,${'A'.repeat(MAX_CLOUD_DATA_URI_CHARS + 50)}`;
const REMOTE_HTTPS_URL = 'https://cdn.projetocaveira.com.br/questoes/img1.png';

test('isHeavyInlineBase64Image detects only large inline base64 images', () => {
  assert.equal(isHeavyInlineBase64Image(HEAVY_DATA_URI), true);
  assert.equal(isHeavyInlineBase64Image(TINY_DATA_URI), false);
  assert.equal(isHeavyInlineBase64Image(REMOTE_HTTPS_URL), false);
  assert.equal(isHeavyInlineBase64Image(null), false);
});

test('stripHeavyBase64FromImageList keeps https and tiny data URIs while removing heavy base64', () => {
  const input = [REMOTE_HTTPS_URL, HEAVY_DATA_URI, TINY_DATA_URI];
  const out = stripHeavyBase64FromImageList(input);
  assert.deepEqual(out, [REMOTE_HTTPS_URL, TINY_DATA_URI]);
});

test('slimQuestionForCloud strips heavy base64 from image arrays without mutating original object', () => {
  const original = {
    id: 'Q123',
    statement: 'Teste',
    supportingImages: [REMOTE_HTTPS_URL, HEAVY_DATA_URI],
    contentImages: [HEAVY_DATA_URI],
    teacherCommentImages: [TINY_DATA_URI],
  };

  const slimmed = slimQuestionForCloud(original);
  assert.notEqual(slimmed, original);
  assert.deepEqual(slimmed.supportingImages, [REMOTE_HTTPS_URL]);
  assert.deepEqual(slimmed.contentImages, []);
  assert.deepEqual(slimmed.teacherCommentImages, [TINY_DATA_URI]);
  assert.equal(original.supportingImages.length, 2);
});

test('slimReviewForCloud strips heavy base64 inside review.questionData', () => {
  const review = {
    id: 'rev-1',
    questionData: {
      id: 'Q99',
      supportingImages: [HEAVY_DATA_URI, REMOTE_HTTPS_URL],
    },
  };

  const slimmed = slimReviewForCloud(review);
  assert.deepEqual(slimmed.questionData.supportingImages, [REMOTE_HTTPS_URL]);
  assert.equal(review.questionData.supportingImages.length, 2);
});

test('slimCloudPayloadForSupabase slims caveiraQuestions and reviews while preserving other keys', () => {
  const payload = {
    subjects: { fisica: { name: 'Física' } },
    caveiraQuestions: [
      { id: 'Q1', supportingImages: [HEAVY_DATA_URI, REMOTE_HTTPS_URL] },
    ],
    reviews: [
      { id: 'R1', questionData: { id: 'Q1', contentImages: [HEAVY_DATA_URI] } },
    ],
  };

  const slimmed = slimCloudPayloadForSupabase(payload);
  assert.deepEqual(slimmed.subjects, payload.subjects);
  assert.deepEqual(slimmed.caveiraQuestions[0].supportingImages, [REMOTE_HTTPS_URL]);
  assert.deepEqual(slimmed.reviews[0].questionData.contentImages, []);
});
