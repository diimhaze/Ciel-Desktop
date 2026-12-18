import type { Track } from '@/data/music/types';

const MAX_TAG_BYTES = 16 * 1024 * 1024;
const DEFAULT_PREFIX_BYTES = 1024 * 1024;

export async function readAudioTagPrefix(file: Blob): Promise<Uint8Array> {
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  let length = DEFAULT_PREFIX_BYTES;
  if (header.length >= 10 && header[0] === 73 && header[1] === 68 && header[2] === 51 &&
      [6, 7, 8, 9].every((i) => (header[i]! & 128) === 0)) {
    const declared = (header[6]! << 21) | (header[7]! << 14) | (header[8]! << 7) | header[9]!;
    length = Math.min(MAX_TAG_BYTES, Math.max(length, declared + 20));
  }
  return new Uint8Array(await file.slice(0, length).arrayBuffer());
}

/** Read common ID3v2 and FLAC text tags from a bounded file prefix. */
export function applyAudioTags(track: Track, bytes: Uint8Array): Track {
  const tags: Record<string, string> = {};
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const sync = (at: number) => ((bytes[at]! & 127) << 21) | ((bytes[at + 1]! & 127) << 14) |
    ((bytes[at + 2]! & 127) << 7) | (bytes[at + 3]! & 127);
  try {
    if (ascii(0, 3) === 'ID3' && (bytes[3] === 3 || bytes[3] === 4)) {
      const limit = Math.min(bytes.length, 10 + sync(6));
      let at = 10;
      if (bytes[5]! & 0x40) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        at += bytes[3] === 4 ? sync(at) : 4 + view.getUint32(at);
      }
      while (at + 10 <= limit) {
        const key = ascii(at, at + 4);
        if (!/^[A-Z0-9]{4}$/.test(key)) break;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const size = bytes[3] === 4 ? sync(at + 4) : view.getUint32(at + 4);
        if (!size || at + 10 + size > limit) break;
        if (['TIT2', 'TPE1', 'TALB'].includes(key)) {
          const encoding = bytes[at + 10];
          let data = bytes.subarray(at + 11, at + 10 + size);
          const label = encoding === 0 ? 'windows-1252' : encoding === 2 ? 'utf-16be' : encoding === 3 ? 'utf-8' : 'utf-16le';
          if (encoding === 1 && data[0] === 0xfe && data[1] === 0xff) data = data.subarray(2);
          const decoder = new TextDecoder(encoding === 1 && bytes[at + 11] === 0xfe ? 'utf-16be' : label);
          tags[key] = decoder.decode(data).replace(/^\uFEFF/, '').split('\0')[0]?.trim() ?? '';
        }
        at += 10 + size;
      }
    } else if (ascii(0, 4) === 'fLaC') {
      let at = 4;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      while (at + 4 <= bytes.length) {
        const type = bytes[at]! & 127;
        const last = Boolean(bytes[at]! & 128);
        const length = (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
        const end = at + 4 + length;
        if (end > bytes.length) break;
        if (type === 4 && length >= 8) {
          let pos = at + 4;
          const vendor = view.getUint32(pos, true); pos += 4 + vendor;
          if (pos + 4 > end) break;
          const count = view.getUint32(pos, true); pos += 4;
          for (let i = 0; i < count && pos + 4 <= end; i++) {
            const n = view.getUint32(pos, true); pos += 4;
            if (pos + n > end) break;
            const text = new TextDecoder().decode(bytes.subarray(pos, pos + n)); pos += n;
            const eq = text.indexOf('=');
            const key = text.slice(0, eq).toUpperCase();
            if (eq > 0 && ['TITLE', 'ARTIST', 'ALBUM'].includes(key)) tags[key] = text.slice(eq + 1).trim();
          }
        }
        if (last) break;
        at = end;
      }
    }
  } catch { /* Keep the filename fallback for malformed tags. */ }
  const title = tags.TIT2 || tags.TITLE;
  const artist = tags.TPE1 || tags.ARTIST;
  const album = tags.TALB || tags.ALBUM;
  return { ...track, title: title || track.title,
    artists: artist ? [{ id: null, name: artist }] : track.artists,
    album: album ? { id: null, name: album } : track.album };
}
