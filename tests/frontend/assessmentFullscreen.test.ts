import assert from 'node:assert/strict';
import test from 'node:test';
import { requestAssessmentFullscreen } from '../../src/utils/assessmentFullscreen';

test('requests fullscreen synchronously before returning to asynchronous startup work', async () => {
  let requestCount = 0;
  const fullscreenRequest = requestAssessmentFullscreen({
    requestFullscreen: () => {
      requestCount += 1;
      return Promise.resolve();
    },
  }, false);

  assert.equal(requestCount, 1);
  await fullscreenRequest;
});

test('does not request fullscreen when the document is already fullscreen', async () => {
  let requestCount = 0;
  await requestAssessmentFullscreen({
    requestFullscreen: () => {
      requestCount += 1;
      return Promise.resolve();
    },
  }, true);

  assert.equal(requestCount, 0);
});

test('propagates fullscreen failures for the caller to handle', async () => {
  await assert.rejects(
    requestAssessmentFullscreen({
      requestFullscreen: () => Promise.reject(new Error('Permission denied')),
    }, false),
    /Permission denied/
  );
});
