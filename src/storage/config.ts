import fs from 'node:fs';
import path from 'node:path';
import { APP_DATA_DIR } from './logger';

export const CONFIG_FILE = path.join(APP_DATA_DIR, 'config.json');

export const CACHE_MIN_ENTRIES = 10;
export const CACHE_MAX_ENTRIES = 100000;
export const CACHE_DEFAULT_ENTRIES = 500;

export interface AppConfig {
  cache: { maxEntries: number };
}

export function clampMaxEntries(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return CACHE_DEFAULT_ENTRIES;
  return Math.min(CACHE_MAX_ENTRIES, Math.max(CACHE_MIN_ENTRIES, v));
}

export function loadConfig(): AppConfig {
  const cfg: AppConfig = { cache: { maxEntries: CACHE_DEFAULT_ENTRIES } };
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (raw && typeof raw === 'object' && 'cache' in raw) {
      const c = raw.cache; // unknown after `in` narrowing
      if (c && typeof c === 'object' && 'maxEntries' in c) {
        cfg.cache.maxEntries = clampMaxEntries(c.maxEntries);
      }
    }
  } catch {}
  return cfg;
}

export function saveConfig(cfg: AppConfig): void {
  fs.mkdirSync(APP_DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}
