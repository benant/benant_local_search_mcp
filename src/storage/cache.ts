import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { APP_DATA_DIR } from './logger';
import { clampMaxEntries, clampTtlMinutes, CACHE_DEFAULT_ENTRIES, CACHE_DEFAULT_TTL_MIN, loadConfig } from './config';

export const CACHE_DIR = path.join(APP_DATA_DIR, 'cache');

export interface CacheStats {
  hits: number;
  misses: number;
  size: number;
}

let hits = 0;
let misses = 0;

function ensureDir() {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function keyFile(key: string): string {
  const h = crypto.createHash('sha256').update(key).digest('hex');
  return path.join(CACHE_DIR, h + '.json');
}

export class FileCache {
  constructor(
    private defaultTtlMs = CACHE_DEFAULT_TTL_MIN * 60 * 1000,
    private maxEntries = CACHE_DEFAULT_ENTRIES
  ) {}

  getMaxEntries(): number {
    return this.maxEntries;
  }

  setMaxEntries(n: number): void {
    this.maxEntries = clampMaxEntries(n);
    this.enforceLimit();
  }

  getTtlMinutes(): number {
    return this.defaultTtlMs / 60000;
  }

  /** Change the default TTL and re-stamp existing entries so they keep the new lifetime. */
  setTtlMinutes(n: number): void {
    this.defaultTtlMs = clampTtlMinutes(n) * 60000;
    let files: string[];
    try {
      files = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json'));
    } catch {
      return;
    }
    for (const f of files) {
      const p = path.join(CACHE_DIR, f);
      try {
        const obj = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (obj && typeof obj === 'object' && typeof obj.value !== 'undefined') {
          obj.expiresAt = Date.now() + this.defaultTtlMs;
          fs.writeFileSync(p, JSON.stringify(obj), 'utf8');
        }
      } catch {}
    }
  }

  /** Evict oldest entries (by file mtime) while over the configured limit. */
  private enforceLimit(): void {
    let files: string[];
    try {
      files = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json'));
    } catch {
      return;
    }
    const over = files.length - this.maxEntries;
    if (over <= 0) return;
    const withMtime = files
      .map((f) => {
        try {
          return { f, m: fs.statSync(path.join(CACHE_DIR, f)).mtimeMs };
        } catch {
          return { f, m: 0 };
        }
      })
      .sort((a, b) => a.m - b.m);
    for (let i = 0; i < over; i++) {
      try { fs.unlinkSync(path.join(CACHE_DIR, withMtime[i].f)); } catch {}
    }
  }

  get<T = any>(key: string): T | null {
    ensureDir();
    const f = keyFile(key);
    if (!fs.existsSync(f)) {
      misses++;
      return null;
    }
    try {
      const raw = fs.readFileSync(f, 'utf8');
      const obj = JSON.parse(raw);
      if (!obj || typeof obj.expiresAt !== 'number') {
        misses++;
        return null;
      }
      if (Date.now() > obj.expiresAt) {
        try { fs.unlinkSync(f); } catch {}
        misses++;
        return null;
      }
      hits++;
      return obj.value as T;
    } catch {
      misses++;
      return null;
    }
  }

  set(key: string, value: any, ttlMs?: number): void {
    ensureDir();
    const ttl = ttlMs ?? this.defaultTtlMs;
    const obj = { value, expiresAt: Date.now() + ttl, createdAt: Date.now() };
    const f = keyFile(key);
    try {
      fs.writeFileSync(f, JSON.stringify(obj), 'utf8');
    } catch {}
    this.enforceLimit();
  }

  delete(key: string): void {
    const f = keyFile(key);
    try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
  }

  clear(): void {
    ensureDir();
    try {
      for (const f of fs.readdirSync(CACHE_DIR)) {
        if (f.endsWith('.json')) {
          try { fs.unlinkSync(path.join(CACHE_DIR, f)); } catch {}
        }
      }
    } catch {}
    hits = 0;
    misses = 0;
  }

  size(): number {
    ensureDir();
    try {
      return fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json')).length;
    } catch {
      return 0;
    }
  }

  /** Total size in bytes of the cached files on disk. */
  diskUsage(): number {
    let total = 0;
    let files: string[];
    try {
      files = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.json'));
    } catch {
      return 0;
    }
    for (const f of files) {
      try {
        total += fs.statSync(path.join(CACHE_DIR, f)).size;
      } catch {}
    }
    return total;
  }

  stats(): CacheStats {
    return { hits, misses, size: this.size() };
  }

  hitRate(): number {
    const total = hits + misses;
    if (total === 0) return 0;
    return hits / total;
  }
}

export const cache = new FileCache(
  clampTtlMinutes(loadConfig().cache.ttlMinutes) * 60000,
  clampMaxEntries(loadConfig().cache.maxEntries)
);
export function resetCacheStats(): void {
  hits = 0;
  misses = 0;
}
