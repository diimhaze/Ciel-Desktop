// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { line } from './model';
import { forgetLyrics, lookupLyrics, setPeerLyrics, sharedResult } from './repository';
import { useLyricsSettings } from './settings';

vi.mock('./http', () => ({ lyricsGet: async () => null }));
vi.mock('./providers', () => ({
  lrclib: async () => ({ lines: [line(1000, 'line timed')], ttml: '<tt/>' }),
  // QQ's stand-in for an instrumental: "this song has no lyrics, please enjoy".
  betterLyricsPortato: async () => ({
    lines: [line(0, '此歌曲为没有填词的纯音乐，请您欣赏', { words: [{ startMs: 0, endMs: 5000, text: '此歌曲为没有填词的纯音乐，请您欣赏', syllables: [] }] })],
    ttml: '<tt/>',
  }),
  lyricsPlus: async () => ({
    lines: [line(1000, 'word', { words: [{ startMs: 1000, endMs: 1500, text: 'word', syllables: [] }] })],
    ttml: '<tt/>',
  }),
}));

describe('lookupLyrics', () => {
  it('does not cache an answer that was invalidated while pending', async () => {
    forgetLyrics();
    let resolve!: (value: null) => void;
    const peer = vi.fn().mockReturnValueOnce(new Promise<null>((r) => { resolve = r; })).mockResolvedValue(null);
    setPeerLyrics(peer);
    const track = { videoId: 'invalidate1', title: 'Song', artist: 'Artist', durationMs: 1000, album: null };
    try {
      const old = lookupLyrics(track);
      await Promise.resolve();
      forgetLyrics();
      resolve(null);
      await old;
      await lookupLyrics(track);
      expect(peer).toHaveBeenCalledTimes(2);
    } finally { setPeerLyrics(null); forgetLyrics(); }
  });
  it('evicts old lyrics results when the cache reaches its limit', async () => {
    forgetLyrics();
    const peer = vi.fn(async () => null);
    setPeerLyrics(peer);
    const track = { videoId: 'cache000000', title: 'Song', artist: 'Artist', durationMs: 1000, album: null };
    try {
      for (let i = 0; i <= 100; i++) await lookupLyrics({ ...track, videoId: String(i).padStart(11, '0') });
      await lookupLyrics({ ...track, videoId: '00000000000' });
      expect(peer).toHaveBeenCalledTimes(102);
    } finally { setPeerLyrics(null); forgetLyrics(); }
  });
  it('separates recordings with different albums', async () => {
    forgetLyrics();
    setPeerLyrics(async (track) => sharedResult('lrclib', 'Phone', [line(1000, track.album ?? 'Unknown')]));
    const track = { videoId: 'albumtest01', title: 'Song', artist: 'Artist', durationMs: 180_000, album: 'First' };
    try {
      expect((await lookupLyrics(track))?.lines[0]?.text).toBe('First');
      expect((await lookupLyrics({ ...track, album: 'Second' }))?.lines[0]?.text).toBe('Second');
    } finally { setPeerLyrics(null); forgetLyrics(); }
  });
  it('asks again when "prefer syllable timing" changes', async () => {
    useLyricsSettings.setState({ order: ['lrclib', 'lyrics-plus'], disabled: [], preferSyllables: false });
    const track = { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', durationMs: 180_000, album: null };

    expect((await lookupLyrics(track))?.source).toBe('lrclib');
    useLyricsSettings.setState({ preferSyllables: true });
    expect((await lookupLyrics(track))?.source).toBe('lyrics-plus');
  });

  it("passes over a source that answers an instrumental with QQ's no-lyrics notice", async () => {
    useLyricsSettings.setState({ order: ['better-lyrics-portato', 'lrclib'], disabled: [], preferSyllables: false });
    const track = { videoId: 'instrumenta', title: 'Instrumental', artist: 'Artist', durationMs: 180_000, album: null };

    expect((await lookupLyrics(track))?.source).toBe('lrclib');
  });
});
