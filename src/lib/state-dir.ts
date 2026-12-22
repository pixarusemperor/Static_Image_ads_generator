import fs from 'fs';
import path from 'path';

/** Single root for durable local state (override in Docker via SUPERADS_STATE_DIR). */
export function getStateDir(): string {
  return (process.env.SUPERADS_STATE_DIR || '').trim() || path.join(process.cwd(), 'data');
}

export function getDesignsDir(): string {
  return path.join(getStateDir(), 'designs');
}

export function getFontsDir(): string {
  return path.join(getStateDir(), 'fonts');
}

export function getAssetsDir(): string {
  return path.join(getStateDir(), 'assets');
}

export function getUploadsDir(): string {
  return path.join(getStateDir(), 'uploads');
}

export function getTasteFile(): string {
  return path.join(getStateDir(), 'taste.jsonl');
}

export function ensureStateSubdir(dir: string): string {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}
