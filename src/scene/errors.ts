export type SceneErrorCode = 'no-webgl' | 'context-lost';

/** Failures of the 3D engine. The UI translates `code`, never `message`. */
export class SceneError extends Error {
  constructor(
    readonly code: SceneErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'SceneError';
  }
}
