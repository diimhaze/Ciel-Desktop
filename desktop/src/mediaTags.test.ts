import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readEmbeddedCover, readMediaTags } from './mediaTags';

it('reads ID3 text, artwork and duration from an MP3', async () => {
  const frame = (id: string, payload: Buffer) => {
    const header = Buffer.alloc(10);
    header.write(id);
    header.writeUInt32BE(payload.length, 4);
    return Buffer.concat([header, payload]);
  };
  const frames = Buffer.concat([
    frame('TIT2', Buffer.from([3, ...Buffer.from('Song')])),
    frame('TPE1', Buffer.from([3, ...Buffer.from('Artist')])),
    frame('TALB', Buffer.from([3, ...Buffer.from('Album')])),
    frame('APIC', Buffer.concat([Buffer.from([3]), Buffer.from('image/png\0'), Buffer.from([3, 0, 1, 2, 3])])),
  ]);
  const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, (frames.length >> 7) & 127, frames.length & 127]);
  const audio = Buffer.alloc(16000);
  audio.set([0xff, 0xfb, 0x90, 0]);
  const dir = mkdtempSync(join(tmpdir(), 'ciel-id3-'));
  try {
    const file = join(dir, 'song.mp3');
    writeFileSync(file, Buffer.concat([header, frames, audio]));
    expect(await readMediaTags(file)).toMatchObject({ title: 'Song', artist: 'Artist', album: 'Album', durationSec: 1, hasCover: true });
    expect(await readEmbeddedCover(file)).toEqual({ mime: 'image/png', bytes: Buffer.from([1, 2, 3]) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('ignores oversized or truncated ID3 tags', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciel-id3-'));
  try {
    const file = join(dir, 'bad.mp3');
    writeFileSync(file, Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 127, 127, 127, 127]));
    expect(await readMediaTags(file)).toMatchObject({ title: null, hasCover: false, durationSec: 0 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
