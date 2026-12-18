const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASSES = [556, 441, 341, 225];

/** Render the room's stereo impulse using damped combs and all-pass filters. */
export function roomResponse(rate: number, size: number, damping: number): [Float32Array, Float32Array] {
  const length = Math.ceil(rate * (1.2 + 5.8 * size));
  const feedback = .7 + .28 * size;
  const damp = .4 * damping;
  const render = (spread: number) => {
    const result = new Float32Array(length);
    for (const tuning of COMBS) {
      const line = new Float32Array(Math.max(1, Math.round((tuning + spread) * rate / 44100)));
      let index = 0, store = 0;
      for (let i = 0; i < length; i++) {
        const value = line[index]!;
        store = value * (1 - damp) + store * damp;
        line[index] = (i === 0 ? .03 : 0) + store * feedback;
        result[i] = result[i]! + value;
        if (++index === line.length) index = 0;
      }
    }
    for (const tuning of ALLPASSES) {
      const line = new Float32Array(Math.max(1, Math.round((tuning + spread) * rate / 44100)));
      let index = 0;
      for (let i = 0; i < length; i++) {
        const input = result[i]!, buffered = line[index]!;
        line[index] = input + buffered * .5;
        result[i] = buffered - input;
        if (++index === line.length) index = 0;
      }
    }
    return result;
  };
  return [render(0), render(23)];
}
