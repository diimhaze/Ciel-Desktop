interface FullscreenWindow {
  isFullScreen(): boolean;
  isDestroyed(): boolean;
  setFullScreen(on: boolean): void;
  on(event: string, listener: () => void): unknown;
  removeListener(event: string, listener: () => void): unknown;
}

/** Wait for the window manager to finish its asynchronous fullscreen transition. */
export function setWindowFullscreen(win: FullscreenWindow, on: boolean, timeoutMs = 3000): Promise<boolean> {
  if (win.isDestroyed()) return Promise.resolve(false);
  if (win.isFullScreen() === on) return Promise.resolve(on);
  return new Promise((resolve, reject) => {
    const event = on ? 'enter-full-screen' : 'leave-full-screen';
    const cleanup = () => {
      clearTimeout(timer);
      win.removeListener(event, complete);
      win.removeListener('closed', closed);
    };
    const complete = () => { cleanup(); resolve(win.isDestroyed() ? false : win.isFullScreen()); };
    const closed = () => { cleanup(); resolve(false); };
    const timer = setTimeout(complete, timeoutMs);
    win.on(event, complete);
    win.on('closed', closed);
    try { win.setFullScreen(on); } catch (error) { cleanup(); reject(error); }
  });
}
