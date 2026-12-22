import type { LidarErrorCode, ServiceErrorCode, SourceId } from './types';

/** Any failure talking to an official service. The UI translates `code`, never `message`. */
export class ServiceError extends Error {
  constructor(
    readonly code: ServiceErrorCode,
    readonly source: SourceId,
    message?: string,
  ) {
    super(message ?? `${source}: ${code}`);
    this.name = 'ServiceError';
  }
}

export class LidarError extends Error {
  constructor(
    readonly code: LidarErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'LidarError';
  }
}
