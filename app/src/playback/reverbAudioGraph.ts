import type { AudioLabSettings } from '@/state/audioLab';
import { createRoomRenderer } from './roomRenderer';
export { roomResponse } from './roomResponse';


export function createReverbAudioGraph(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const dry = new GainNode(ctx, { gain: 1 });
  const mono = new GainNode(ctx, { gain: 1, channelCount: 1, channelCountMode: 'explicit' });
  const delay = new DelayNode(ctx, { maxDelayTime: .15, delayTime: .012 });
  const lowCut = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 180, Q: .707 });
  const room = new ConvolverNode(ctx, { disableNormalization: true });
  const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
  const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const same = [new GainNode(ctx), new GainNode(ctx)];
  const cross = [new GainNode(ctx), new GainNode(ctx)];
  const wet = new GainNode(ctx, { gain: 0 });
  input.connect(dry); dry.connect(output);
  input.connect(mono); mono.connect(delay); delay.connect(lowCut); lowCut.connect(room); room.connect(split);
  for (const channel of [0, 1]) {
    split.connect(same[channel]!, channel); same[channel]!.connect(merge, 0, channel);
    split.connect(cross[channel]!, channel); cross[channel]!.connect(merge, 0, 1 - channel);
  }
  merge.connect(wet); wet.connect(output);
  let responseKey = '', pendingKey = '', timer: ReturnType<typeof setTimeout> | undefined;
  const renderer = createRoomRenderer((channels) => {
    const buffer = ctx.createBuffer(2, channels[0].length, ctx.sampleRate);
    channels.forEach((data, i) => buffer.getChannelData(i).set(data));
    room.buffer = buffer;
    responseKey = pendingKey;
  });
  function apply(settings: AudioLabSettings) {
    const smooth = (param: AudioParam, value: number) => param.setTargetAtTime(value, ctx.currentTime, .025);
    const mix = settings.reverb ? settings.reverbMix : 0;
    smooth(dry.gain, 1 - mix + mix * settings.reverbDry);
    smooth(wet.gain, mix * settings.reverbWet * 3);
    smooth(delay.delayTime, settings.reverbPreDelay / 1000);
    smooth(lowCut.frequency, settings.reverbLowCut);
    for (const gain of same) smooth(gain.gain, (1 + settings.reverbWidth) / 2);
    for (const gain of cross) smooth(gain.gain, (1 - settings.reverbWidth) / 2);
    const key = settings.reverbRoomSize + ':' + settings.reverbDamping;
    if (!settings.reverb || key === responseKey) {
      if (timer) clearTimeout(timer);
      timer = undefined;
      renderer.cancel();
      return;
    }
    if (timer) clearTimeout(timer);
    const render = () => {
      pendingKey = key;
      renderer.request(ctx.sampleRate, settings.reverbRoomSize, settings.reverbDamping);
      timer = undefined;
    };
    // Start the first render immediately and coalesce continuous slider changes.
    if (!responseKey) render();
    else timer = setTimeout(render, 120);
  }
  function dispose() {
    renderer.dispose();
    if (timer) clearTimeout(timer);
    input.disconnect(dry); input.disconnect(mono);
    for (const node of [dry, mono, delay, lowCut, room, split, merge, ...same, ...cross, wet]) node.disconnect();
  }
  return { apply, dispose };
}
