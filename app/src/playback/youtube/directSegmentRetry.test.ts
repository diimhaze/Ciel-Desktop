import { afterEach, describe, expect, it, vi } from 'vitest';
import { retryRefusedSegment } from './directSegmentRetry';

afterEach(() => vi.useRealTimers());

describe('direct segment recovery', () => {
  it('retries a single refused prefetch before abandoning the playing stream', async () => {
    vi.useFakeTimers();
    const refused = new Error('403');
    const start = vi.fn()
      .mockReturnValueOnce({ promise: Promise.reject(refused), abort: vi.fn() })
      .mockReturnValueOnce({ promise: Promise.resolve('audio'), abort: vi.fn() });
    const operation = retryRefusedSegment(start, (error) => error === refused);
    await vi.runAllTimersAsync();
    await expect(operation.promise).resolves.toBe('audio');
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('does not retry permanent failures indefinitely or retry unrelated errors', async () => {
    vi.useFakeTimers();
    const refused = new Error('403');
    const start = vi.fn(() => ({ promise: Promise.reject(refused), abort: vi.fn() }));
    const operation = retryRefusedSegment(start, () => true);
    const result = expect(operation.promise).rejects.toBe(refused);
    await vi.runAllTimersAsync();
    await result;
    expect(start).toHaveBeenCalledTimes(2);
    const other = retryRefusedSegment(start, () => false);
    await expect(other.promise).rejects.toBe(refused);
    expect(start).toHaveBeenCalledTimes(3);
  });

  it('does not start another request after cancellation during the retry delay', async () => {
    vi.useFakeTimers();
    const refused = new Error('403');
    const start = vi.fn(() => ({ promise: Promise.reject(refused), abort: vi.fn() }));
    const operation = retryRefusedSegment(start, () => true);
    const result = expect(operation.promise).rejects.toBe(refused);
    await Promise.resolve();
    await operation.abort();
    await vi.runAllTimersAsync();
    await result;
    expect(start).toHaveBeenCalledTimes(1);
  });
});
