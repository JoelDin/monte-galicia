import { describe, expect, it } from 'vitest';
import { systemOf } from '../../src/app/install';

describe('system of the visitor', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140.0', 0, 'windows'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140.0', 10, 'windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 0, 'macos'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5, 'ios'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'ios'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5, 'android'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Firefox/140.0', 0, 'linux'],
    ['something else', 0, null],
  ])('%s with %i touch points: %s', (agent, points, system) => {
    expect(systemOf(agent, points)).toBe(system);
  });
});
