/** File extensions alone do not establish the decoded audio format. */
export function localFormatDetails(codec: string | null) {
  return { codec, sampleRateHz: null, bitDepth: null, channels: null };
}
