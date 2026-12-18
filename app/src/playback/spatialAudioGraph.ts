import type { AudioLabSettings } from '@/state/audioLab';

/** Stereo matrices and filters for Ciel's three spatial modes. */
function spatialBranch(ctx: AudioContext, input: AudioNode, output: AudioNode, settings: AudioLabSettings) {
  const nodes: AudioNode[] = [];
  const keep = <T extends AudioNode>(node: T): T => { nodes.push(node); return node; };
  const entry = keep(new GainNode(ctx));
  input.connect(entry);
  const split = keep(new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }));
  const merge = keep(new ChannelMergerNode(ctx, { numberOfInputs: 2 }));
  entry.connect(split);
  merge.connect(output);
  const route = (source: number, dest: number, gain: number, filters: AudioNode[] = []) => {
    let previous: AudioNode = split;
    let channel = source;
    for (const filter of filters) {
      previous.connect(keep(filter), channel);
      previous = filter;
      channel = 0;
    }
    const level = keep(new GainNode(ctx, { gain }));
    previous.connect(level, channel);
    level.connect(merge, 0, dest);
  };
  const iir = (b: number[], a: number[]) => new IIRFilterNode(ctx, { feedforward: b, feedback: a });
  const delay = (seconds: number) => new DelayNode(ctx, { maxDelayTime: 0.1, delayTime: seconds });

  if (settings.spatialMode === 'Widen') {
    const direct = 1.75 * .82;
    const cross = -.75 * .82;
    route(0, 0, direct); route(1, 1, direct);
    route(0, 1, cross); route(1, 0, cross);
    for (const [src, dst] of [[0, 1], [1, 0]] as const) {
      route(src, dst, .2 * .82, [delay(.015), iir([.3], [1, -.7])]);
    }
  } else if (settings.spatialMode === 'Crossfeed') {
    const fc = settings.crossfeedCutoff;
    const feed = settings.crossfeedFeed;
    const loDb = feed * -5 / 6 - 3;
    const hiDb = feed / 6 - 3;
    const lo = Math.pow(10, loDb / 20);
    const hi = 1 - Math.pow(10, hiDb / 20);
    const hiFc = fc * Math.pow(2, (loDb - 20 * Math.log10(hi)) / 12);
    const loPole = Math.exp(-2 * Math.PI * fc / ctx.sampleRate);
    const hiPole = Math.exp(-2 * Math.PI * hiFc / ctx.sampleRate);
    const gain = 1 / (1 - hi + lo);
    for (const src of [0, 1]) {
      route(src, src, gain, [iir([1 - hi * (1 - hiPole), -hiPole], [1, -hiPole])]);
      route(src, 1 - src, gain, [iir([lo * (1 - loPole)], [1, -loPole])]);
    }
  } else {
    const radius = .0875, speed = 343, w0 = speed / radius, k = 2 * ctx.sampleRate;
    const paths: Array<{ src: number; dest: number; b0: number; b1: number; a1: number; time: number }> = [];
    for (const src of [0, 1]) for (const dest of [0, 1]) {
      const az = (src === 0 ? -1 : 1) * settings.speakerAngle;
      const theta = Math.abs(az - (dest === 0 ? -90 : 90)) * Math.PI / 180;
      const alpha = 1.05 + .95 * Math.cos(theta / (150 * Math.PI / 180) * Math.PI);
      const norm = 2 * w0 + k;
      paths.push({ src, dest, b0: (2 * w0 + alpha * k) / norm, b1: (2 * w0 - alpha * k) / norm,
        a1: (2 * w0 - k) / norm,
        time: theta < Math.PI / 2 ? -radius / speed * Math.cos(theta) : radius / speed * (theta - Math.PI / 2) });
    }
    const earliest = Math.min(...paths.map((p) => p.time));
    for (const p of paths) route(p.src, p.dest, .6, [delay(p.time - earliest), iir([p.b0, p.b1], [1, p.a1])]);
  }
  return () => { try { input.disconnect(entry); } catch { /* Already disconnected. */ } nodes.forEach((n) => n.disconnect()); };
}

export function createSpatialAudioGraph(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const dry = new GainNode(ctx, { gain: 1 });
  const wet = new GainNode(ctx, { gain: 0 });
  input.connect(dry); dry.connect(output); wet.connect(output);
  let key = '';
  let mode = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposeBranch: (() => void) | undefined;
  function apply(settings: AudioLabSettings) {
    const next = settings.spatialMode === 'Crossfeed'
      ? ['Crossfeed', settings.crossfeedCutoff, settings.crossfeedFeed].join(':')
      : settings.spatialMode === 'Speakers' ? ['Speakers', settings.speakerAngle].join(':') : 'Widen';
    clearTimeout(timer);
    timer = undefined;
    const rebuild = () => {
      disposeBranch?.();
      disposeBranch = spatialBranch(ctx, input, wet, settings);
      key = next;
      mode = settings.spatialMode;
    };
    if (settings.spatial && next !== key) {
      if (!key || mode !== settings.spatialMode) rebuild();
      else timer = setTimeout(rebuild, 120);
    }
    const amount = settings.spatial ? settings.spatialAmount : 0;
    dry.gain.setTargetAtTime(1 - amount, ctx.currentTime, .02);
    wet.gain.setTargetAtTime(amount, ctx.currentTime, .02);
  }
  return { apply, dispose: () => { clearTimeout(timer); disposeBranch?.(); input.disconnect(dry); dry.disconnect(); wet.disconnect(); } };
}
