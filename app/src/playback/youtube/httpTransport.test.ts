import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  parse: vi.fn(),
  registerScheme: vi.fn(),
}));

vi.mock('shaka-player/dist/shaka-player.compiled', () => {
  class ShakaError extends Error {
    static Code = { BAD_HTTP_STATUS: 1001 };
    readonly data: unknown[];
    constructor(_severity: number, _category: number, readonly code: number, ...data: unknown[]) {
      super('Shaka error');
      this.data = data;
    }
  }
  class AbortableOperation {
    constructor(readonly promise: Promise<unknown>, readonly abort: () => Promise<void>) {}
  }
  return { default: {
    net: {
      HttpFetchPlugin: { isSupported: () => true, parse: mocks.parse },
      NetworkingEngine: { registerScheme: mocks.registerScheme, PluginPriority: { PREFERRED: 2 } },
    },
    util: { Error: ShakaError, AbortableOperation },
  } };
});

import shaka from 'shaka-player/dist/shaka-player.compiled';
import { bindDirectSegment, installHttpTransport } from './httpTransport';

afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe('direct HTTP transport', () => {
  it('retries a refused segment on its own deck while leaving other requests alone', async () => {
    vi.useFakeTimers();
    const refused = new shaka.util.Error(2, 1, 1001, 'https://example.test', 403);
    mocks.parse
      .mockReturnValueOnce({ promise: Promise.reject(refused), abort: vi.fn() })
      .mockReturnValueOnce({ promise: Promise.resolve('audio'), abort: vi.fn() })
      .mockReturnValueOnce({ promise: Promise.resolve('other'), abort: vi.fn() });
    installHttpTransport();
    const route = mocks.registerScheme.mock.calls[0]![1] as (...args: unknown[]) => { promise: Promise<unknown> };
    const request = { uris: ['https://example.test/audio'] };
    bindDirectSegment(request as never);
    const result = route(request.uris[0], request);
    await vi.runAllTimersAsync();
    await expect(result.promise).resolves.toBe('audio');
    await expect(route('https://example.test/other', {}).promise).resolves.toBe('other');
    expect(mocks.parse).toHaveBeenCalledTimes(3);
  });
});
