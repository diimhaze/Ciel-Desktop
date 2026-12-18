interface SegmentOperation<T> {
  promise: Promise<T>;
  abort: () => Promise<void>;
}

/** A single transient refusal of a prefetched segment must not unload the playing stream. */
export function retryRefusedSegment<T>(
  start: () => SegmentOperation<T>,
  isRefused: (error: unknown) => boolean,
): SegmentOperation<T> {
  let current = start();
  let canceled = false;
  let cancelDelay: (() => void) | undefined;
  const promise = (async () => {
    try {
      return await current.promise;
    } catch (error) {
      if (canceled || !isRefused(error)) throw error;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 150);
        cancelDelay = () => { clearTimeout(timer); resolve(); };
      });
      cancelDelay = undefined;
      if (canceled) throw error;
      current = start();
      return await current.promise;
    }
  })();
  return {
    promise,
    abort: async () => {
      canceled = true;
      cancelDelay?.();
      await current.abort();
    },
  };
}
