import { expect, it } from 'vitest';
import { localFormatDetails } from './localFormat';

it('does not invent sample rate, bit depth or channel count for local files', () => {
  for (const codec of ['FLAC', 'ALAC', 'MP3', 'PCM']) {
    expect(localFormatDetails(codec)).toMatchObject({ codec, sampleRateHz: null, bitDepth: null, channels: null });
  }
});
