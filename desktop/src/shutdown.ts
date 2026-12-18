/** Finish independent shutdown work even when one store cannot be flushed. */
export function runShutdownTasks(
  tasks: readonly (readonly [string, () => void])[],
  report: (name: string, error: unknown) => void,
): void {
  for (const [name, task] of tasks) {
    try { task(); } catch (error) { report(name, error); }
  }
}
