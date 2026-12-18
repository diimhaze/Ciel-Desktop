import { roomResponse } from './roomResponse';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<{ id: number; rate: number; size: number; damping: number }>) => void;
  postMessage: (message: unknown, transfer: Transferable[]) => void;
};
scope.onmessage = ({ data }) => {
  const channels = roomResponse(data.rate, data.size, data.damping);
  scope.postMessage({ id: data.id, channels }, channels.map((c) => c.buffer as ArrayBuffer));
};
