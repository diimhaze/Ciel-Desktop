import { app } from 'electron';
import { accessSync, constants, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Dev builds (launched with --dev) get their own folder, so they never clobber a release install's data. */
export const DEV = process.argv.includes('--dev');

/** The app's own folder in the user's Music directory. */
function musicRoot(): string {
  return join(app.getPath('music'), DEV ? 'Ciel-Dev' : 'Ciel');
}

function fallbackRoot(): string {
  return join(app.getPath('userData'), DEV ? 'CielLibrary-Dev' : 'CielLibrary');
}

let selectedRoot: string | null = null;
export function appRoot(): string {
  return selectedRoot ?? (existsSync(fallbackRoot()) ? fallbackRoot() : musicRoot());
}

export function usingFallbackAppFolder(): boolean {
  return appRoot() === fallbackRoot();
}

/** The subfolders created inside it on first run. */
export const APP_SUBFOLDERS = ['cache', 'config', 'thumbnails', 'songs', 'lyrics'] as const;

/** Creates the app folder and its subfolders. Returns the root path. */
export function ensureAppFolders(): string {
  const create = (root: string) => {
    mkdirSync(root, { recursive: true });
    accessSync(root, constants.W_OK);
    for (const name of APP_SUBFOLDERS) mkdirSync(join(root, name), { recursive: true });
    selectedRoot = root;
    return root;
  };
  if (usingFallbackAppFolder()) return create(fallbackRoot());
  try { return create(musicRoot()); }
  catch { return create(fallbackRoot()); }
}
