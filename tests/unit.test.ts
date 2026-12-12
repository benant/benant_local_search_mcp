import { describe, it, expect, beforeEach } from 'vitest';
import { clampMaxEntries, clampTtlMinutes, parseTtlMinutes } from '../src/storage/config';
import { FileCache } from '../src/storage/cache';
import { detectSystemBrowser } from '../src/search/browser-manager';
import { extractFromHtml } from '../src/search/page-extractor';
import { decodeDdgUrl, parseDdgHtml } from '../src/search/http-engines';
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

describe('TTL config', () => {
  it('parses duration suffixes', () => {
    expect(parseTtlMinutes('90')).toBe(90);
    expect(parseTtlMinutes('90m')).toBe(90);
    expect(parseTtlMinutes('12h')).toBe(720);
    expect(parseTtlMinutes('1d')).toBe(1440);
    expect(parseTtlMinutes('1w')).toBe(10080);
    expect(parseTtlMinutes('abc')).toBeNull();
    expect(parseTtlMinutes('1x')).toBeNull();
  });
  it('clamps ttl to bounds', () => {
    expect(clampTtlMinutes(0)).toBe(1);
    expect(clampTtlMinutes(999999)).toBe(43200);
    expect(clampTtlMinutes('abc')).toBe(10);
    expect(clampTtlMinutes(1440)).toBe(1440);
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

describe('http-engines parsers', () => {
  it('parses DDG html blocks, decodes uddg URLs and skips ad cards', () => {
    const html = `
      <div class="result results_links results_links_deep web-result">
        <div class="links_main links_deep result__body">
          <h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa&amp;rut=x">Example &amp; Title</a></h2>
          <a class="result__snippet" href="...">First snippet</a>
        </div>
      </div>
      <div class="result results_links results_links_deep web-result result--ad">
        <div class="links_main links_deep result__body">
          <h2 class="result__title"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fads.example.com">Ad card</a></h2>
          <a class="result__snippet" href="...">Ad snippet</a>
        </div>
      </div>
      <div class="result results_links results_links_deep web-result">
        <div class="links_main links_deep result__body">
          <h2 class="result__title"><a class="result__a" href="https://example.com/b">Second</a></h2>
        </div>
      </div>`;
    const items = parseDdgHtml(html, 10);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe('Example & Title');
    expect(items[0].url).toBe('https://example.com/a');
    expect(items[0].snippet).toBe('First snippet');
    expect(items[1].snippet).toBe('');
  });

  it('respects the limit when parsing DDG html', () => {
    const one = '<div class="result results_links"><h2><a class="result__a" href="https://example.com/x">T</a></h2></div>';
    expect(parseDdgHtml(one.repeat(5), 3)).toHaveLength(3);
  });

  it('returns no items from challenge/empty pages', () => {
    expect(parseDdgHtml('<html><body>anomaly detected</body></html>', 5)).toEqual([]);
  });

  it('decodes DDG redirect URLs', () => {
    expect(decodeDdgUrl('//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fp%3Fx%3D1&rut=abc')).toBe('https://example.com/p?x=1');
    expect(decodeDdgUrl('https://example.com/direct')).toBe('https://example.com/direct');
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