import { expect, it, vi } from 'vitest';
import { loadWithRecovery } from './rendererLoad';

it('retries a failed renderer load when recovery is requested', async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
  const recover = vi.fn().mockResolvedValue(true);
  expect(await loadWithRecovery(load, recover, () => false)).toBe(true);
  expect(load).toHaveBeenCalledTimes(2);
  expect(recover).toHaveBeenCalledOnce();
});

it('stops when recovery is declined', async () => {
  const load = vi.fn().mockRejectedValue(new Error('offline'));
  expect(await loadWithRecovery(load, async () => false, () => false)).toBe(false);
  expect(load).toHaveBeenCalledOnce();
});
