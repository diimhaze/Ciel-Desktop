import { roomResponse } from './roomResponse';

type Channels = [Float32Array, Float32Array];
type Request = { id: number; rate: number; size: number; damping: number };

export function createRoomRenderer(
  apply: (channels: Channels) => void,
  makeWorker: () => Worker = () => new Worker(new URL('./roomWorker.ts', import.meta.url), { type: 'module' }),
) {
  let worker: Worker | null = null;
  let generation = 0;
  let latest: Request | null = null;
  let fallback: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const renderFallback = () => {
    if (!latest || disposed) return;
    const request = latest;
    clearTimeout(fallback);
    fallback = setTimeout(() => {
      if (request.id === generation && !disposed) apply(roomResponse(request.rate, request.size, request.damping));
    }, 0);
  };
  function request(rate: number, size: number, damping: number) {
    if (disposed) return;
    latest = { id: ++generation, rate, size, damping };
    if (!worker) {
      try {
        worker = makeWorker();
        worker.onmessage = (event: MessageEvent<{ id: number; channels: Channels }>) => {
          if (!disposed && event.data.id === generation) apply(event.data.channels);
        };
        worker.onerror = () => { worker?.terminate(); worker = null; renderFallback(); };
      } catch { renderFallback(); return; }
    }
    try { worker.postMessage(latest); }
    catch { worker.terminate(); worker = null; renderFallback(); }
  }
  function cancel() { generation++; latest = null; clearTimeout(fallback); }
  function dispose() { disposed = true; cancel(); worker?.terminate(); worker = null; }
  return { request, cancel, dispose };
}
