import shaka from 'shaka-player/dist/shaka-player.compiled';
import { retryRefusedSegment } from './directSegmentRetry';
import { createRequestRouter } from './requestRouter';

type SchemeArgs = Parameters<shaka.extern.SchemePlugin>;
type SchemeResult = ReturnType<shaka.extern.SchemePlugin>;

// Shaka registers schemes globally. Route each request to its own deck.
export const transport = createRequestRouter<shaka.extern.Request, SchemeArgs, SchemeResult>(
  (...args) => shaka.net.HttpFetchPlugin.parse(...args),
  (_uri, request) => request,
);

export function installHttpTransport(): void {
  const engine = shaka.net.NetworkingEngine;
  if (!shaka.net.HttpFetchPlugin.isSupported()) return;
  for (const scheme of ['http', 'https']) {
    engine.registerScheme(scheme, transport.route, engine.PluginPriority.PREFERRED, true);
  }
}

export function bindDirectSegment(request: shaka.extern.Request): void {
  transport.bind(request, (...args) => {
    const operation = retryRefusedSegment(
      () => shaka.net.HttpFetchPlugin.parse(...args),
      (error) => error instanceof shaka.util.Error &&
        error.code === shaka.util.Error.Code.BAD_HTTP_STATUS &&
        (error.data?.[1] === 401 || error.data?.[1] === 403),
    );
    return new shaka.util.AbortableOperation(operation.promise, operation.abort);
  });
}
