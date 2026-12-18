import { expect, it, vi } from 'vitest';
import { YouTubeEngine } from './engine';

it('cancels first-audio waits when playback is stopped', async () => {
  const engine = new YouTubeEngine(document.createElement('audio'));
  const internals = engine as unknown as { firstAudio: (generation: number) => Promise<void>; generation: number };
  const waiting = internals.firstAudio(internals.generation);
  const rejected = expect(waiting).rejects.toMatchObject({ name: 'SupersededError' });
  await engine.stop();
  await rejected;
});

it('does not unload a newer generation after a delayed stop', async () => {
  const audio = { muted: true } as HTMLAudioElement;
  const engine = new YouTubeEngine(audio);
  const internals = engine as unknown as { generation: number; player: { unload: () => Promise<void> } };
  const unload = vi.fn(async () => {});
  internals.player = { unload };
  let resolve!: () => void;
  vi.spyOn(engine, 'clearExclusiveSessionAsync').mockReturnValueOnce(new Promise<void>((r) => { resolve = r; }));
  const stopping = engine.stop();
  internals.generation++;
  resolve();
  await stopping;
  expect(unload).not.toHaveBeenCalled();
  expect(audio.muted).toBe(true);
});
// @vitest-environment happy-dom
