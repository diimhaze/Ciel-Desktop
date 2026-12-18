import type { FileHandle } from 'node:fs/promises';
import type { EmbeddedCover, MediaFileTags } from './mediaTags';

const MAX_TAG = 8 * 1024 * 1024;
const syncSafe = (buf: Buffer, offset: number) =>
  (buf[offset]! << 21) | (buf[offset + 1]! << 14) | (buf[offset + 2]! << 7) | buf[offset + 3]!;

async function read(handle: FileHandle, offset: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buf, 0, length, offset);
  return buf.subarray(0, bytesRead);
}

function textValue(data: Buffer): string | null {
  if (!data.length) return null;
  const encoding = data[0];
  let value = data.subarray(1);
  let text: string;
  if (encoding === 1 || encoding === 2) {
    const bigEndian = encoding === 2 || (value[0] === 0xfe && value[1] === 0xff);
    if ((value[0] === 0xff && value[1] === 0xfe) || (value[0] === 0xfe && value[1] === 0xff)) value = value.subarray(2);
    value = Buffer.from(value.subarray(0, value.length - value.length % 2));
    if (bigEndian) value.swap16();
    text = value.toString('utf16le');
  } else if (encoding === 0 || encoding === 3) text = value.toString(encoding === 0 ? 'latin1' : 'utf8');
  else return null;
  return text.split('\0')[0]?.trim() || null;
}

function picture(data: Buffer): EmbeddedCover | null {
  if (data.length < 5) return null;
  const endMime = data.indexOf(0, 1);
  if (endMime < 0 || endMime + 2 >= data.length) return null;
  const mime = data.toString('latin1', 1, endMime).toLowerCase();
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') return null;
  const start = endMime + 2;
  let pos = start;
  if (data[0] === 1 || data[0] === 2) {
    while (pos + 1 < data.length && (data[pos] !== 0 || data[pos + 1] !== 0)) pos += 2;
    pos += 2;
  } else {
    const end = data.indexOf(0, pos);
    if (end < 0) return null;
    pos = end + 1;
  }
  return pos < data.length ? { mime, bytes: Buffer.from(data.subarray(pos)) } : null;
}

function mp3Duration(data: Buffer, audioBytes: number): number {
  const rates = [44100, 48000, 32000];
  const mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  for (let i = 0; i + 4 <= data.length; i++) {
    if (data[i] !== 0xff || (data[i + 1]! & 0xe0) !== 0xe0) continue;
    const version = (data[i + 1]! >> 3) & 3;
    const layer = (data[i + 1]! >> 1) & 3;
    const bitrate = (version === 3 ? mpeg1 : mpeg2)[data[i + 2]! >> 4];
    const rate = rates[(data[i + 2]! >> 2) & 3];
    if (version === 1 || layer !== 1 || !bitrate || !rate) continue;
    const sampleRate = rate / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const mono = (data[i + 3]! >> 6) === 3;
    const crc = (data[i + 1]! & 1) ? 0 : 2;
    const xing = i + 4 + crc + (version === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if (xing + 12 <= data.length && ['Xing', 'Info'].includes(data.toString('ascii', xing, xing + 4)) &&
        (data.readUInt32BE(xing + 4) & 1)) {
      return Math.round(data.readUInt32BE(xing + 8) * (version === 3 ? 1152 : 576) / sampleRate);
    }
    return Math.round(audioBytes * 8 / (bitrate * 1000));
  }
  return 0;
}

export async function readMp3(handle: FileHandle, size: number, wantCover: boolean) {
  const tags: MediaFileTags = { title: null, artist: null, album: null, durationSec: 0, hasCover: false };
  let cover: EmbeddedCover | null = null;
  let offset = 0;
  const header = await read(handle, 0, 10);
  if (header.length === 10 && header.toString('ascii', 0, 3) === 'ID3') {
    const version = header[3]!;
    if (![3, 4].includes(version) || [...header.subarray(6, 10)].some((v) => v > 127)) return { tags, cover };
    const length = syncSafe(header, 6);
    offset = 10 + length + (version === 4 && (header[5]! & 0x10) ? 10 : 0);
    if (length > MAX_TAG || offset > size) return { tags, cover };
    let frames = await read(handle, 10, length);
    if (version === 3 && (header[5]! & 0x80)) {
      const decoded = Buffer.allocUnsafe(frames.length);
      let count = 0;
      for (let i = 0; i < frames.length; i++) {
        if (frames[i] === 0 && i > 0 && frames[i - 1] === 0xff) continue;
        decoded[count++] = frames[i]!;
      }
      frames = decoded.subarray(0, count);
    }
    let pos = 0;
    if (header[5]! & 0x40) {
      if (frames.length < 4) return { tags, cover };
      pos = version === 4 ? syncSafe(frames, 0) : 4 + frames.readUInt32BE(0);
    }
    while (pos + 10 <= frames.length) {
      const id = frames.toString('ascii', pos, pos + 4);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const length = version === 4 ? syncSafe(frames, pos + 4) : frames.readUInt32BE(pos + 4);
      const flags = frames[pos + 9]!;
      if (!length || pos + 10 + length > frames.length) break;
      const data = frames.subarray(pos + 10, pos + 10 + length);
      if (!(flags & (version === 4 ? 0x4f : 0xe0))) {
        if (id === 'TIT2') tags.title = textValue(data);
        if (id === 'TPE1') tags.artist = textValue(data);
        if (id === 'TALB') tags.album = textValue(data);
        if (id === 'APIC') {
          const image = picture(data);
          if (image) { tags.hasCover = true; if (wantCover && !cover) cover = image; }
        }
      }
      pos += 10 + length;
    }
  }
  const tail = size >= 128 ? await read(handle, size - 128, 128) : Buffer.alloc(0);
  const id3v1 = tail.toString('ascii', 0, 3) === 'TAG';
  if (id3v1) {
    const field = (start: number) => tail.toString('latin1', start, start + 30).replace(/\0.*$/, '').trim() || null;
    tags.title ??= field(3); tags.artist ??= field(33); tags.album ??= field(63);
  }
  tags.durationSec = mp3Duration(await read(handle, offset, Math.min(4096, size - offset)), Math.max(0, size - offset - (id3v1 ? 128 : 0)));
  return { tags, cover };
}
