import { app, net, utilityProcess, type UtilityProcess } from 'electron';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Bit-Perfect is Windows-only (WASAPI Exclusive); macOS and Linux keep the shared Chromium output. */
export type ExclusiveBackend = 'wasapi' | 'none';

export interface ExclusiveCapabilities {
  platform: NodeJS.Platform;
  osName: string;
  backend: ExclusiveBackend;
  backendLabel: string;
  decoderLabel: string;
  supported: boolean;
  reason?: string;
}

export interface ExclusiveOutputDevice {
  id: string;
  name: string;
  kind: string;
  enumerator: string;
  isDefault: boolean;
  isExternal: boolean;
  isBluetooth?: boolean;
  defaultSampleRateHz: number;
  defaultChannels: number;
  defaultBitDepth: number;
}

export interface ExclusiveState {
  active: boolean;
  paused: boolean;
  ended: boolean;
  deviceLost: boolean;
  clockFlowing?: boolean;
  deviceId: string;
  deviceName: string;
  currentTimeSec: number;
  durationSec: number;
  sourceSampleRateHz: number;
  sourceBitDepth: number;
  sourceChannels: number;
  outputSampleRateHz: number;
  outputBitDepth: number;
  outputContainerBits: number;
  bufferFrames: number;
  latencyMs: number;
  error: string;
}

export interface ExclusiveStartOptions {
  path?: string;
  url?: string;
  bytes?: Uint8Array;
  deviceId?: string | null;
  autoExternalOnly?: boolean;
  startSec?: number;
  paused?: boolean;
}

export interface ExclusiveStartResult {
  ok: boolean;
  error: string;
  fallbackReason?: string;
  state: ExclusiveState;
}

export const EMPTY_EXCLUSIVE_STATE: ExclusiveState = {
  active: false,
  paused: false,
  ended: false,
  deviceLost: false,
  clockFlowing: false,
  deviceId: '',
  deviceName: '',
  currentTimeSec: 0,
  durationSec: 0,
  sourceSampleRateHz: 0,
  sourceBitDepth: 0,
  sourceChannels: 0,
  outputSampleRateHz: 0,
  outputBitDepth: 0,
  outputContainerBits: 0,
  bufferFrames: 0,
  latencyMs: 0,
  error: '',
};

let audioHost: UtilityProcess | null = null;
let hostFailed = false;
let requestId = 0;
let lastState: ExclusiveState = { ...EMPTY_EXCLUSIVE_STATE };
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
let capabilitiesCache: ExclusiveCapabilities | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let stateListener: ((state: ExclusiveState) => void) | null = null;
type StreamProxy = { url: string; close: () => void };
let activeStreamProxy: StreamProxy | null = null;
let opSeq = 0;

function nativeFilenameForPlatform(platform: NodeJS.Platform): string | null {
  return platform === 'win32' ? 'wasapi_exclusive.node' : null;
}

function nativeAddonPath(): string | null {
  const addonFile = nativeFilenameForPlatform(process.platform);
  if (!addonFile || hostFailed) return null;
  const candidates = [join(__dirname, addonFile), join(__dirname, '..', 'out', addonFile)].map((p) =>
    p.includes('app.asar') ? p.replace('app.asar', 'app.asar.unpacked') : p,
  );

  return candidates.find((p) => existsSync(p)) ?? null;
}

function failHost(host: UtilityProcess): void {
  if (audioHost !== host) return;
  audioHost = null;
  hostFailed = true;
  capabilitiesCache = null;
  const error = new Error('The exclusive audio engine stopped. Shared output is available.');
  for (const request of pending.values()) {
    clearTimeout(request.timer);
    request.reject(error);
  }
  pending.clear();
  stopPolling();
  closeStreamProxy();
  if (lastState.active) {
    lastState = { ...lastState, active: false, deviceLost: true, error: error.message };
    stateListener?.(lastState);
  }
}

function getAudioHost(): UtilityProcess {
  if (audioHost) return audioHost;
  const addon = nativeAddonPath();
  if (!addon) throw new Error('Exclusive audio is unavailable');
  const host = utilityProcess.fork(join(__dirname, 'wasapiHost.cjs'), [addon], { serviceName: 'Ciel Exclusive Audio' });
  audioHost = host;
  host.on('message', (message: { id: number; result?: unknown; error?: string }) => {
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error));
    else request.resolve(message.result);
  });
  host.on('exit', () => failHost(host));
  host.on('error', () => { failHost(host); host.kill(); });
  return host;
}

function audioRequest<T>(command: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let host: UtilityProcess;
    try { host = getAudioHost(); } catch (error) { reject(error); return; }
    const id = ++requestId;
    const timer = setTimeout(() => {
      failHost(host);
      host.kill();
    }, 45_000);
    pending.set(id, { resolve: (value) => resolve(value as T), reject, timer });
    try { host.postMessage({ id, command, args }); }
    catch (error) {
      clearTimeout(timer);
      pending.delete(id);
      reject(error);
    }
  });
}

export function detectExclusiveCapabilities(
  platform: NodeJS.Platform = process.platform,
  nativeAvailable = platform === process.platform ? nativeAddonPath() !== null : false,
): ExclusiveCapabilities {
  switch (platform) {
    case 'win32':
      return {
        platform,
        osName: 'Windows',
        backend: 'wasapi',
        backendLabel: 'WASAPI Exclusive',
        decoderLabel: 'Windows Media Foundation (Native)',
        supported: nativeAvailable,
        ...(nativeAvailable ? {} : { reason: hostFailed
          ? 'Exclusive audio stopped. Restart Ciel to try it again.'
          : 'Native WASAPI Exclusive module (wasapi_exclusive.node) is not built' }),
      };
    default:
      return {
        platform,
        osName: platform,
        backend: 'none',
        backendLabel: 'Unsupported OS',
        decoderLabel: 'Unavailable',
        supported: false,
        reason: 'Bit-Perfect output is only available on Windows (WASAPI Exclusive)',
      };
  }
}

/** Auto-detects the OS native bit-perfect backend once and caches it in main-process memory. */
export function getExclusiveCapabilities(): ExclusiveCapabilities {
  if (!capabilitiesCache) {
    capabilitiesCache = detectExclusiveCapabilities(process.platform, nativeAddonPath() !== null);
  }
  return capabilitiesCache;
}

export function isExclusiveSupported(): boolean {
  return getExclusiveCapabilities().supported;
}

export async function listExclusiveDevices(): Promise<ExclusiveOutputDevice[]> {
  if (!nativeAddonPath()) return [];
  try {
    return await audioRequest<ExclusiveOutputDevice[]>('devices');
  } catch (error) {
    console.warn('Ciel: listExclusiveDevices failed:', error);
    return [];
  }
}

export function isBluetoothAudioDevice(
  device: Pick<ExclusiveOutputDevice, 'name' | 'enumerator' | 'isBluetooth'>,
): boolean {
  if (device.isBluetooth) return true;
  const enumerator = device.enumerator ?? '';
  const name = device.name ?? '';
  return /^bth/i.test(enumerator) || /bluetooth/i.test(enumerator) || /\bbluetooth\b/i.test(name) || /hands-free ag/i.test(name);
}

export function isBitPerfectEligibleDevice(
  device: Pick<ExclusiveOutputDevice, 'name' | 'enumerator' | 'isExternal' | 'isBluetooth'>,
): boolean {
  return Boolean(device.isExternal) && !isBluetoothAudioDevice(device);
}

/**
 * Chooses the best active external audio output (USB DAC, SPDIF, line out, external headphones).
 * Excludes built-in/laptop speakers and Bluetooth endpoints.
 * Prefers the active default device if it is external, otherwise selects the first external DAC/USB device.
 */
export function pickAutoExternalDevice(devices: ExclusiveOutputDevice[]): ExclusiveOutputDevice | null {
  const eligible = devices.filter(isBitPerfectEligibleDevice);
  const defaultExt = eligible.find((d) => d.isDefault);
  if (defaultExt) return defaultExt;
  const usbExt = eligible.find((d) => /usb/i.test(d.enumerator));
  if (usbExt) return usbExt;
  return eligible[0] ?? null;
}

/** Resolve the selected endpoint, or the Windows default in automatic mode. */
export function resolveExclusiveTargetDevice(
  devices: ExclusiveOutputDevice[],
  requestedId: string | null | undefined,
  autoExternalOnly: boolean,
): { device: ExclusiveOutputDevice | null; reason?: string } {
  if (devices.length === 0) return { device: null, reason: 'No active Windows audio output devices found' };
  const cleanId = typeof requestedId === 'string' && requestedId.trim() ? requestedId.trim() : null;
  if (cleanId) {
    const exact = devices.find((d) => d.id === cleanId);
    if (!exact) return { device: null, reason: 'Selected audio device is disconnected' };
    return { device: exact };
  }
  const defaultDev = devices.find((d) => d.isDefault);
  if (autoExternalOnly) {
    const ext = pickAutoExternalDevice(devices);
    if (!ext) {
      return {
        device: null,
        reason: defaultDev && isBluetoothAudioDevice(defaultDev)
          ? 'Bit-Perfect output is not available on Bluetooth devices'
          : 'No external speaker or USB DAC connected',
      };
    }
    return { device: ext };
  }
  return { device: defaultDev ?? devices[0] ?? null };
}

let pollGeneration = 0;
function stopPolling(): void {
  pollGeneration++;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function closeStreamProxy(): void {
  if (!activeStreamProxy) return;
  const proxy = activeStreamProxy;
  activeStreamProxy = null;
  proxy.close();
}

function closeProxyServer(server: Server): void {
  try {
    server.closeAllConnections?.();
    server.close();
  } catch {
    // Ignore close errors.
  }
}

export async function openLoopbackHttpProxy(remoteUrl: string): Promise<StreamProxy> {
  const userAgent = `Ciel/v${app.getVersion()} (desktop; ${process.platform})`;
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      const headers: Record<string, string> = { 'User-Agent': userAgent };
      if (typeof req.headers.range === 'string') headers.Range = req.headers.range;
      const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
      const upstream = await net.fetch(remoteUrl, {
        method,
        headers,
        credentials: 'omit',
        signal: abort.signal,
        bypassCustomProtocolHandlers: true,
      });
      const outHeaders: Record<string, string> = {};
      for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const v = upstream.headers.get(name);
        if (v) outHeaders[name] = v;
      }
      res.writeHead(upstream.status, outHeaders);
      if (method === 'HEAD' || !upstream.body) {
        res.end();
        return;
      }
      await pipeline(Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]), res);
    } catch {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else { res.writeHead(502); res.end(); }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    closeProxyServer(server);
    throw new Error('Failed starting local exclusive media proxy');
  }
  return { url: `http://127.0.0.1:${addr.port}/audio`, close: () => closeProxyServer(server) };
}

let polling = false;
function startPolling(): void {
  stopPolling();
  const generation = pollGeneration;
  pollTimer = setInterval(async () => {
    if (polling || !audioHost) return;
    polling = true;
    try {
      const state = await audioRequest<ExclusiveState>('state');
      if (generation !== pollGeneration) return;
      lastState = state;
      stateListener?.(state);
      if (!state.active || state.ended || state.deviceLost) {
        if (state.ended || state.deviceLost) {
          await audioRequest('stop');
          closeStreamProxy();
        }
        stopPolling();
      }
    } catch {
      stopPolling();
    } finally {
      polling = false;
    }
  }, 50);
}

export function onExclusiveState(listener: (state: ExclusiveState) => void): void {
  stateListener = listener;
}

export async function startExclusivePlayback(options: ExclusiveStartOptions): Promise<ExclusiveStartResult> {
  const seq = opSeq + 1;
  try { return await startPlayback(options); }
  catch (error) {
    if (seq === opSeq) {
      closeStreamProxy();
      stopPolling();
    }
    const message = error instanceof Error ? error.message : 'Exclusive audio failed';
    return { ok: false, error: message, fallbackReason: message, state: { ...EMPTY_EXCLUSIVE_STATE } };
  }
}

async function startPlayback(options: ExclusiveStartOptions): Promise<ExclusiveStartResult> {
  const mySeq = ++opSeq;
  const caps = getExclusiveCapabilities();
  if (!caps.supported) {
    return {
      ok: false,
      error: caps.reason ?? `Bit-Perfect output is unavailable on ${caps.osName}`,
      state: { ...EMPTY_EXCLUSIVE_STATE },
    };
  }

  const devices = await listExclusiveDevices();
  if (mySeq !== opSeq) return { ok: false, error: 'Cancelled by newer playback request', state: { ...EMPTY_EXCLUSIVE_STATE } };
  const target = resolveExclusiveTargetDevice(devices, options.deviceId, options.autoExternalOnly === true);
  if (!target.device) {
    if (audioHost) await audioRequest('stop').catch(() => {});
    closeStreamProxy();
    stopPolling();
    const empty = { ...EMPTY_EXCLUSIVE_STATE };
    stateListener?.(empty);
    return {
      ok: false,
      error: target.reason ?? 'Target audio output unavailable',
      fallbackReason: target.reason,
      state: empty,
    };
  }

  let bytes: Uint8Array | undefined;
  if (options.bytes instanceof Uint8Array) bytes = options.bytes;
  else if (ArrayBuffer.isView(options.bytes)) {
    const view = options.bytes as ArrayBufferView;
    bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }

  if (audioHost) await audioRequest('stop');
  closeStreamProxy();
  if (mySeq !== opSeq) {
    return { ok: false, error: 'Cancelled by newer playback request', state: { ...EMPTY_EXCLUSIVE_STATE } };
  }

  let sourcePath = typeof options.path === 'string' ? options.path : undefined;
  if (!sourcePath && !bytes && typeof options.url === 'string' && /^https?:\/\//i.test(options.url)) {
    const proxy = await openLoopbackHttpProxy(options.url);
    if (mySeq !== opSeq) {
      proxy.close();
      return { ok: false, error: 'Cancelled by newer playback request', state: { ...EMPTY_EXCLUSIVE_STATE } };
    }
    activeStreamProxy = proxy;
    sourcePath = proxy.url;
  }

  const res = await audioRequest<ExclusiveStartResult>('start', {
    path: sourcePath,
    bytes,
    deviceId: target.device.id,
    startSec: typeof options.startSec === 'number' && Number.isFinite(options.startSec) ? options.startSec : 0,
    paused: Boolean(options.paused),
  });

  if (mySeq !== opSeq) {
    return { ok: false, error: 'Cancelled by newer playback request', state: { ...EMPTY_EXCLUSIVE_STATE } };
  }

  if (!res.ok) closeStreamProxy();
  lastState = res.state;
  stateListener?.(res.state);
  if (res.ok) startPolling();
  else stopPolling();
  return res;
}

export function pauseExclusivePlayback(): void {
  if (audioHost) void audioRequest('pause').catch(() => {});
}

export function resumeExclusivePlayback(): void {
  if (audioHost) void audioRequest('resume').catch(() => {});
}

export function seekExclusivePlayback(sec: number): void {
  if (audioHost) void audioRequest('seek', Number.isFinite(sec) ? Math.max(0, sec) : 0).catch(() => {});
}

export async function stopExclusivePlayback(): Promise<void> {
  const seq = ++opSeq;
  stopPolling();
  if (audioHost) await audioRequest('stop').catch(() => {});
  if (seq !== opSeq) return;
  closeStreamProxy();
  lastState = { ...EMPTY_EXCLUSIVE_STATE };
  stateListener?.(lastState);
}

export function disposeExclusiveSync(): void {
  opSeq++;
  stopPolling();
  const host = audioHost;
  audioHost = null;
  if (host) host.kill();
  for (const request of pending.values()) {
    clearTimeout(request.timer);
    request.reject(new Error('Ciel is closing'));
  }
  pending.clear();
  closeStreamProxy();
}

export function getExclusivePlaybackState(): ExclusiveState {
  return lastState;
}
