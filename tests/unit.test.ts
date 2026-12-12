import { describe, it, expect, beforeEach } from 'vitest';
import { clampMaxEntries } from '../src/storage/config';
import { FileCache } from '../src/storage/cache';
import { detectSystemBrowser } from '../src/search/browser-manager';
import { extractFromHtml } from '../src/search/page-extractor';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('FileCache', () => {
  const tmp = path.join(os.tmpdir(), 'lbsm-cache-test');
  let cache: FileCache;
  beforeEach(() => {
    // reset module cache dir by constructing with default (uses homedir). Use methods.
    cache = new FileCache(1000);
    cache.clear();
  });
  it('stores and retrieves', () => {
    cache.set('k1', { a: 1 });
    const v = cache.get<{ a: number }>('k1');
    expect(v).toEqual({ a: 1 });
  });
  it('returns null for missing', () => {
    expect(cache.get('nope')).toBeNull();
  });
  it('expires after ttl', async () => {
    cache.set('k2', 'val', 10);
    await new Promise((r) => setTimeout(r, 30));
    expect(cache.get('k2')).toBeNull();
  });
  it('tracks stats', () => {
    cache.clear();
    cache.set('x', 1);
    cache.get('x');
    cache.get('missing');
    const s = cache.stats();
    expect(s.hits).toBeGreaterThanOrEqual(1);
    expect(s.misses).toBeGreaterThanOrEqual(1);
  });
  it('evicts oldest entries when over maxEntries', async () => {
    cache.clear();
    const c = new FileCache(60000, 2);
    c.set('old', 1);
    await new Promise((r) => setTimeout(r, 20));
    c.set('mid', 2);
    await new Promise((r) => setTimeout(r, 20));
    c.set('new', 3);
    expect(c.stats().size).toBe(2);
    expect(c.get('old')).toBeNull();
    expect(c.get('new')).toBe(3);
  });
  it('shrinks immediately when maxEntries is lowered', () => {
    cache.clear();
    const c = new FileCache(60000, 50); // min clamp is 10, so write 12 and lower to 10
    for (let i = 0; i < 12; i++) c.set(`k${i}`, i);
    expect(c.stats().size).toBe(12);
    c.setMaxEntries(10);
    expect(c.stats().size).toBe(10);
    expect(c.get('k11')).not.toBeNull(); // newest always survives
  });
});

describe('clampMaxEntries', () => {
  it('clamps to bounds and defaults on invalid input', () => {
    expect(clampMaxEntries(5)).toBe(10);
    expect(clampMaxEntries(999999)).toBe(100000);
    expect(clampMaxEntries('abc')).toBe(500);
    expect(clampMaxEntries(1234)).toBe(1234);
  });
});

describe('detectSystemBrowser', () => {
  it('returns a path or null', () => {
    const p = detectSystemBrowser();
    if (p) {
      expect(fs.existsSync(p)).toBe(true);
    } else {
      expect(p).toBeNull();
    }
  });
});

describe('page-extractor', () => {
  it('extracts readable markdown', () => {
    const html = `<!doctype html><html><head><title>Test Page</title></head><body>
      <header>nav menu</header>
      <article><h1>Hello World</h1><p>This is a paragraph with <a href="https://example.com">link</a>.</p>
      <p>Second paragraph.</p></article>
      <footer>copyright</footer>
    </body></html>`;
    const r = extractFromHtml(html, 'https://example.com/page');
    expect(r.title).toContain('Test');
    expect(r.markdown).toContain('Hello World');
    expect(r.markdown).toContain('paragraph');
    expect(r.text.length).toBeGreaterThan(10);
  });
});