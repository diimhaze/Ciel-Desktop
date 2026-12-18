import { expect, it } from 'vitest';
import { buildPresence } from './discord';

const track = { videoId: 'abcdefghijk', title: 'Song', artist: 'Artist', album: null, artworkUrl: null,
  positionMs: 0, durationMs: 1000, playbackRate: 1 };
const options = { activityType: 'listening' as const, status: 'online' as const, useDetails: true,
  activityName: '', button1Text: '', button1Visible: true, button2Text: '', button2Visible: true };

it('links the Ciel button to its project when enabled', async () => {
  const presence = await buildPresence('', track, options);
  expect(presence.activities[0]).toMatchObject({
    buttons: ['Listen on YouTube Music', 'Visit Ciel'],
    metadata: { button_urls: ['https://music.youtube.com/watch?v=abcdefghijk', 'https://github.com/diimhaze/Ciel'] },
  });
  const hidden = await buildPresence('', track, { ...options, button1Visible: false, button2Visible: false });
  expect(hidden.activities[0]).not.toHaveProperty('buttons');
});
