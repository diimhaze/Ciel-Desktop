import { expect, it } from 'vitest';
import { applyAudioTags, readAudioTagPrefix } from './audioTags';
import type { Track } from '@/data/music/types';

function atom(name: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  const bytes = new Uint8Array(size);
  new DataView(bytes.buffer).setUint32(0, size);
  bytes.set([...name].map((c) => c.charCodeAt(0)), 4);
  let offset = 8;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

it('keeps embedded ID3 cover art with the imported track', () => {
  const picture = new Uint8Array([0, ...new TextEncoder().encode('image/jpeg'), 0, 3, 0, 255, 216, 255, 217]);
  const frame = new Uint8Array(10 + picture.length);
  frame.set(new TextEncoder().encode('APIC'));
  new DataView(frame.buffer).setUint32(4, picture.length);
  frame.set(picture, 10);
  const bytes = new Uint8Array(10 + frame.length);
  bytes.set([73, 68, 51, 3, 0, 0, 0, 0, (frame.length >> 7) & 127, frame.length & 127]);
  bytes.set(frame, 10);
  const track = { title: 'Song', artists: [], album: null, thumbnail: null } as unknown as Track;
  expect(applyAudioTags(track, bytes).thumbnail).toBe('data:image/jpeg;base64,/9j/2Q==');
});

it('reads M4A metadata when the movie atom follows audio data', async () => {
  const data = (text: string) => atom('data', new Uint8Array(8), new TextEncoder().encode(text));
  const meta = atom('meta', new Uint8Array(4), atom('ilst',
    atom('©nam', data('M4A title')), atom('©ART', data('Artist')), atom('©alb', data('Album'))));
  const file = new Blob([atom('ftyp', new Uint8Array(8)), atom('mdat', new Uint8Array(1_100_000)), atom('moov', atom('udta', meta))]);
  const track = { title: 'Filename', artists: [], album: null } as unknown as Track;
  const result = applyAudioTags(track, await readAudioTagPrefix(file));
  expect(result).toMatchObject({ title: 'M4A title', artists: [{ name: 'Artist' }], album: { name: 'Album' } });
});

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
