import { expect, it } from 'vitest';
import { applyAudioTags, readAudioTagPrefix } from './audioTags';
import type { Track } from '@/data/music/types';

it('reads title frames beyond a large embedded picture', async () => {
  const pictureSize = 1_100_000;
  const title = new TextEncoder().encode('After picture');
  const size = 10 + pictureSize + 10 + 1 + title.length;
  const bytes = new Uint8Array(10 + size);
  bytes.set([73, 68, 51, 3, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127]);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('APIC'), 10);
  view.setUint32(14, pictureSize);
  const at = 20 + pictureSize;
  bytes.set(new TextEncoder().encode('TIT2'), at);
  view.setUint32(at + 4, title.length + 1);
  bytes[at + 10] = 3;
  bytes.set(title, at + 11);
  const prefix = await readAudioTagPrefix(new Blob([bytes]));
  const track = { title: 'Filename', artists: [], album: null } as unknown as Track;
  expect(applyAudioTags(track, prefix).title).toBe('After picture');
});
