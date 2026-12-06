type FullscreenTarget = {
  requestFullscreen?: () => Promise<void>;
};

export function requestAssessmentFullscreen(
  target: FullscreenTarget,
  alreadyFullscreen: boolean
): Promise<void> {
  if (alreadyFullscreen) {
    return Promise.resolve();
  }

  if (!target.requestFullscreen) {
    return Promise.reject(new Error('Fullscreen is not supported.'));
  }

  return target.requestFullscreen();
}
