import { expect, it, vi } from 'vitest';
vi.mock('./rules', () => ({ installDiscordFetchRule: async () => {} }));
import { buildPresence, Gateway, refreshDiscordState } from './discord';

const track = { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', album: null, artworkUrl: null,
  positionMs: 0, durationMs: 1000, playbackRate: 1 };
const options = { activityType: 'listening' as const, status: 'online' as const, useDetails: true,
  activityName: '', button1Text: '', button1Visible: true, button2Text: '', button2Visible: true };

it('bounds Discord artwork requests and falls back to the original URL', async () => {
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => { throw new Error('offline'); });
  vi.stubGlobal('fetch', fetcher);
  try {
    const presence = await buildPresence('token', { ...track, artworkUrl: 'https://example.test/art.jpg' }, options);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(presence.activities[0]).toMatchObject({ assets: { large_image: 'https://example.test/art.jpg' } });
  } finally { vi.unstubAllGlobals(); }
});

it('handles a failed Discord state refresh', async () => {
  const publish = vi.fn();
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await expect(refreshDiscordState(publish, async () => { throw new Error('Storage unavailable'); })).resolves.toBeUndefined();
    expect(publish).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalled();
  } finally { warning.mockRestore(); }
});

it('drops a gateway that opens without sending HELLO', () => {
  vi.useFakeTimers();
  let socket!: Socket;
  class Socket {
    static OPEN = 1;
    readyState = 1;
    onopen?: () => void;
    onclose?: (event: { code: number }) => void;
    close = vi.fn(() => { this.readyState = 3; this.onclose?.({ code: 1000 }); });
    constructor() { socket = this; }
  }
  vi.stubGlobal('WebSocket', Socket);
  const gateway = new Gateway('token', () => {});
  try {
    gateway.connect();
    socket.onopen?.();
    vi.advanceTimersByTime(10_001);
    expect(socket.close).toHaveBeenCalled();
  } finally { gateway.close(); vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('replays only the newest presence when a session becomes ready', async () => {
  const send = vi.fn();
  class Socket {
    static OPEN = 1;
    readyState = 1;
    send = send;
    close() {}
  }
  vi.stubGlobal('WebSocket', Socket);
  const gateway = new Gateway('token', () => {});
  try {
    const old = gateway.sendActivity({ activities: ['old'], afk: true, since: 0, status: 'online' });
    const latest = gateway.sendActivity({ activities: ['new'], afk: true, since: 0, status: 'online' });
    (gateway as unknown as { sessionReady: () => void }).sessionReady();
    await Promise.all([old, latest]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(send.mock.calls[0]![0] as string).d.activities).toEqual(['new']);
  } finally { gateway.close(); vi.unstubAllGlobals(); }
});

it('links the Ciel button to its project when enabled', async () => {
  const presence = await buildPresence('', track, options);
  expect(presence.activities[0]).toMatchObject({
    buttons: ['Listen on YouTube Music', 'Visit Ciel'],
    metadata: { button_urls: ['https://music.youtube.com/watch?v=abcdefghijk', 'https://github.com/diimhaze/Ciel'] },
  });
  const hidden = await buildPresence('', track, { ...options, button1Visible: false, button2Visible: false });
  expect(hidden.activities[0]).not.toHaveProperty('buttons');
});
