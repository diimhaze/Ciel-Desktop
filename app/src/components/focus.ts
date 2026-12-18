/** Whether a control can receive keyboard focus in the current document. */
export function isVisibleFocusable(element: HTMLElement): boolean {
  if (!element.isConnected || element.matches(':disabled') || element.tabIndex < 0) return false;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    if (node.hidden || node.hasAttribute('inert') || node.getAttribute('aria-hidden') === 'true') return false;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  }
  return true;
}
