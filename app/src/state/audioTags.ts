import type { Track } from '@/data/music/types';

const MAX_TAG_BYTES = 16 * 1024 * 1024;
const DEFAULT_PREFIX_BYTES = 1024 * 1024;
const MAX_COVER_BYTES = 512 * 1024;

function coverData(bytes: Uint8Array, mime: string): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime) || !bytes.length || bytes.length > MAX_COVER_BYTES) return null;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x4000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  return `data:${mime};base64,${btoa(binary)}`;
}

function id3Cover(data: Uint8Array): string | null {
  const encoding = data[0];
  const mimeEnd = data.indexOf(0, 1);
  if (mimeEnd < 0 || mimeEnd + 2 >= data.length) return null;
  const mime = String.fromCharCode(...data.subarray(1, mimeEnd)).toLowerCase();
  let at = mimeEnd + 2;
  if (encoding === 1 || encoding === 2) {
    while (at + 1 < data.length && (data[at] !== 0 || data[at + 1] !== 0)) at += 2;
    at += 2;
  } else {
    const end = data.indexOf(0, at);
    if (end < 0) return null;
    at = end + 1;
  }
  return coverData(data.subarray(at), mime === 'image/jpg' ? 'image/jpeg' : mime);
}

function flacCover(data: Uint8Array): string | null {
  if (data.length < 32) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const mimeLength = view.getUint32(4);
  if (8 + mimeLength + 4 > data.length) return null;
  const mime = new TextDecoder().decode(data.subarray(8, 8 + mimeLength)).toLowerCase();
  let at = 8 + mimeLength;
  const description = view.getUint32(at);
  at += 4 + description + 16;
  if (at + 4 > data.length) return null;
  const size = view.getUint32(at);
  if (at + 4 + size > data.length) return null;
  return coverData(data.subarray(at + 4, at + 4 + size), mime);
}

export async function readAudioTagPrefix(file: Blob): Promise<Uint8Array> {
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (String.fromCharCode(...header.subarray(4, 8)) === 'ftyp') {
    // Movie metadata can follow a large mdat atom. Skip media payloads by size.
    let offset = 0;
    for (let count = 0; count < 256 && offset + 8 <= file.size; count++) {
      const head = new Uint8Array(await file.slice(offset, offset + 16).arrayBuffer());
      if (head.length < 8) break;
      const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
      const type = String.fromCharCode(...head.subarray(4, 8));
      let size = view.getUint32(0);
      if (size === 1 && head.length >= 16) size = Number(view.getBigUint64(8));
      if (size === 0) size = file.size - offset;
      if (!Number.isSafeInteger(size) || size < 8 || offset + size > file.size) break;
      if (type === 'moov') {
        if (size > MAX_TAG_BYTES) break;
        return new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
      }
      offset += size;
    }
  }
  let length = DEFAULT_PREFIX_BYTES;
  if (header.length >= 10 && header[0] === 73 && header[1] === 68 && header[2] === 51 &&
      [6, 7, 8, 9].every((i) => (header[i]! & 128) === 0)) {
    const declared = (header[6]! << 21) | (header[7]! << 14) | (header[8]! << 7) | header[9]!;
    length = Math.min(MAX_TAG_BYTES, Math.max(length, declared + 20));
  }
  return new Uint8Array(await file.slice(0, length).arrayBuffer());
}

function mp4Tags(bytes: Uint8Array, tags: Record<string, string>) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = (at: number) => String.fromCharCode(...bytes.subarray(at + 4, at + 8));
  const keys: Record<string, string> = { '©nam': 'TITLE', '©ART': 'ARTIST', aART: 'ARTIST', '©alb': 'ALBUM' };
  function walk(start: number, end: number, depth: number, item?: string) {
    if (depth > 6) return;
    for (let at = start; at + 8 <= end;) {
      const size = view.getUint32(at);
      if (size < 8 || at + size > end) break;
      const type = name(at);
      if (item && type === 'data' && size >= 16) {
        const key = keys[item];
        if (key && !tags[key]) tags[key] = new TextDecoder().decode(bytes.subarray(at + 16, at + size)).replace(/\0+$/, '').trim();
        if (item === 'covr' && !tags.COVER) {
          const kind = view.getUint32(at + 8) & 0xffffff;
          const cover = coverData(bytes.subarray(at + 16, at + size), kind === 13 ? 'image/jpeg' : kind === 14 ? 'image/png' : '');
          if (cover) tags.COVER = cover;
        }
      } else if (type === 'ilst') {
        walk(at + 8, at + size, depth + 1, 'ilst');
      } else if (item === 'ilst' && (keys[type] || type === 'covr')) {
        walk(at + 8, at + size, depth + 1, type);
      } else if (['moov', 'udta', 'meta'].includes(type)) {
        walk(at + 8 + (type === 'meta' ? 4 : 0), at + size, depth + 1);
      }
      at += size;
    }
  }
  walk(0, bytes.length, 0);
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
        if (key === 'APIC' && !tags.COVER) {
          const cover = id3Cover(bytes.subarray(at + 10, at + 10 + size));
          if (cover) tags.COVER = cover;
        }
        at += 10 + size;
      }
    } else if (ascii(4, 8) === 'moov' || ascii(4, 8) === 'ftyp') {
      mp4Tags(bytes, tags);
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
        if (type === 6 && !tags.COVER) {
          const cover = flacCover(bytes.subarray(at + 4, end));
          if (cover) tags.COVER = cover;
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
    album: album ? { id: null, name: album } : track.album,
    // Small embedded covers are self-contained and require no object URL lifecycle.
    thumbnail: tags.COVER || track.thumbnail };
}
