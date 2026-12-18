import { expect, it, vi } from 'vitest';
import { createRoomRenderer } from './roomRenderer';

it('only applies the most recent room impulse returned by the worker', () => {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null as ((event: MessageEvent) => void) | null };
  const apply = vi.fn();
  const renderer = createRoomRenderer(apply, () => worker as unknown as Worker);
  renderer.request(44100, .3, .4);
  renderer.request(44100, .7, .4);
  const first = worker.postMessage.mock.calls[0]![0] as { id: number };
  const second = worker.postMessage.mock.calls[1]![0] as { id: number };
  const channels = [new Float32Array(2), new Float32Array(2)];
  worker.onmessage!({ data: { id: first.id, channels } } as MessageEvent);
  expect(apply).not.toHaveBeenCalled();
  worker.onmessage!({ data: { id: second.id, channels } } as MessageEvent);
  expect(apply).toHaveBeenCalledWith(channels);
  renderer.dispose();
  expect(worker.terminate).toHaveBeenCalled();
});
