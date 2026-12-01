import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { APP_DATA_DIR } from './logger';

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
  constructor(private defaultTtlMs = 10 * 60 * 1000) {}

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

  stats(): CacheStats {
    return { hits, misses, size: this.size() };
  }

  hitRate(): number {
    const total = hits + misses;
    if (total === 0) return 0;
    return hits / total;
  }
}

export const cache = new FileCache();
export function resetCacheStats(): void {
  hits = 0;
  misses = 0;
}
