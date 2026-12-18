import { expect, it, vi } from 'vitest';
import { runShutdownTasks } from './shutdown';

it('runs remaining shutdown tasks after a failure', () => {
  const next = vi.fn();
  const report = vi.fn();
  runShutdownTasks([
    ['playback', () => { throw new Error('disk full'); }],
    ['settings', next],
  ], report);
  expect(next).toHaveBeenCalledOnce();
  expect(report).toHaveBeenCalledWith('playback', expect.any(Error));
});
