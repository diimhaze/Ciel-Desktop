/** Retry a failed initial renderer load until the user declines or the window closes. */
export async function loadWithRecovery(
  load: () => Promise<unknown>, recover: (error: unknown) => Promise<boolean>, closed: () => boolean,
): Promise<boolean> {
  while (!closed()) {
    try { await load(); return true; }
    catch (error) {
      if (closed() || !(await recover(error))) return false;
    }
  }
  return false;
}
