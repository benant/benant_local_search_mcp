import fs from 'node:fs';
import path from 'node:path';
import { APP_DATA_DIR } from './logger';

export const CONFIG_FILE = path.join(APP_DATA_DIR, 'config.json');

export const CACHE_MIN_ENTRIES = 10;
export const CACHE_MAX_ENTRIES = 100000;
export const CACHE_DEFAULT_ENTRIES = 500;

export const CACHE_MIN_TTL_MIN = 1;
export const CACHE_MAX_TTL_MIN = 43200; // 30 days
export const CACHE_DEFAULT_TTL_MIN = 10;

export interface AppConfig {
  cache: { maxEntries: number; ttlMinutes: number };
}

export function clampMaxEntries(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return CACHE_DEFAULT_ENTRIES;
  return Math.min(CACHE_MAX_ENTRIES, Math.max(CACHE_MIN_ENTRIES, v));
}

export function clampTtlMinutes(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return CACHE_DEFAULT_TTL_MIN;
  return Math.min(CACHE_MAX_TTL_MIN, Math.max(CACHE_MIN_TTL_MIN, v));
}

/** "90", "90m", "12h", "1d", "1w" -> minutes. Returns null on invalid input. */
export function parseTtlMinutes(s: string): number | null {
  const m = /^(\d+)\s*(m|h|d|w)?$/i.exec(s.trim());
  if (!m) return null;
  const unit = (m[2] ?? 'm').toLowerCase();
  const mult = unit === 'h' ? 60 : unit === 'd' ? 1440 : unit === 'w' ? 10080 : 1;
  return Number(m[1]) * mult;
}

export function loadConfig(): AppConfig {
  const cfg: AppConfig = {
    cache: { maxEntries: CACHE_DEFAULT_ENTRIES, ttlMinutes: CACHE_DEFAULT_TTL_MIN },
  };
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (raw && typeof raw === 'object' && 'cache' in raw) {
      const c = raw.cache; // unknown after `in` narrowing
      if (c && typeof c === 'object') {
        if ('maxEntries' in c) cfg.cache.maxEntries = clampMaxEntries(c.maxEntries);
        if ('ttlMinutes' in c) cfg.cache.ttlMinutes = clampTtlMinutes(c.ttlMinutes);
      }
    }
  } catch {}
  return cfg;
}

export function saveConfig(cfg: AppConfig): void {
  fs.mkdirSync(APP_DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}
