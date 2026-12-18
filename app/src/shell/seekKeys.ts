export function seekKeyTarget(key: string, current: number, duration: number): number | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const targets: Record<string, number> = {
    ArrowRight: current + 5,
    ArrowUp: current + 5,
    ArrowLeft: current - 5,
    ArrowDown: current - 5,
    PageUp: current + 30,
    PageDown: current - 30,
    Home: 0,
    End: duration,
  };
  const target = Object.hasOwn(targets, key) ? targets[key] : undefined;
  return target === undefined ? null : Math.max(0, Math.min(duration, target));
}
