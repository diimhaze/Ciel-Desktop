import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { appRoot } from './appPaths';

let cache: Record<string, unknown> = {};
let loaded = false;
let writing: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 1000;

function configFile(): string {
  return join(appRoot(), 'config', 'settings.json');
}

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configFile(), 'utf8'));
    cache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    cache = {};
  }
}

/** A snapshot of everything saved so far. */
export function configGet(): Record<string, unknown> {
  load();
  return structuredClone(cache);
}

/** Merges [patch] into the saved config and schedules a debounced write. */
export function configSet(patch: Record<string, unknown>): void {
  load();
  for (const [key, value] of Object.entries(patch)) {
    cache[key] = structuredClone(value);
  }
  scheduleFlush();
}

/** Writes immediately, for quitting. */
export function configFlush(): void {
  if (writing) {
    clearTimeout(writing);
    writing = undefined;
  }
  try {
    const file = configFile();
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(cache, null, 2));
    renameSync(temp, file);
    retryDelay = 1000;
  } catch (error) {
    console.error('Ciel: could not save settings', error);
    writing = setTimeout(configFlush, retryDelay);
    writing.unref?.();
    retryDelay = Math.min(retryDelay * 2, 30_000);
  }
}

function scheduleFlush(): void {
  if (writing) clearTimeout(writing);
  writing = setTimeout(() => {
    writing = undefined;
    configFlush();
  }, 250);
}
