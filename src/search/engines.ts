import { browserManager } from './browser-manager';
import { httpSearchDuckDuckGo, decodeDdgUrl } from './http-engines';
import { logger } from '../storage/logger';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  engine: 'duckduckgo' | 'bing' | 'google';
}

export type EngineName = 'auto' | 'duckduckgo' | 'bing' | 'google';

async function searchDuckDuckGo(query: string, limit: number): Promise<SearchResultItem[]> {
  // Fast path: SERP over plain HTTP, no browser. Falls back below on failure.
  try {
    const items = await httpSearchDuckDuckGo(query, limit);
    return items.map((it) => ({ ...it, engine: 'duckduckgo' as const }));
  } catch (e) {
    logger.debug('HTTP DDG search failed, falling back to browser', { error: e instanceof Error ? e.message : String(e) });
  }
  const { page } = await browserManager.newPage({ headless: true });
  try {
    const url = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3000));
    const items = await page.evaluate((lim) => {
      const out: { title: string; url: string; snippet: string }[] = [];
      const results = Array.from(document.querySelectorAll('.result'));
      for (const r of results) {
        const a = r.querySelector('a.result__a') as HTMLAnchorElement | null;
        if (!a) continue;
        const title = (a.textContent || '').trim();
        const href = a.getAttribute('href') || '';
        const sn = r.querySelector('.result__snippet');
        const snippet = (sn?.textContent || '').trim();
        if (title && href) out.push({ title, url: href, snippet });
        if (out.length >= lim) break;
      }
      return out;
    }, limit);
    await page.close();
    // captcha check
    return items.map((it) => ({
      title: it.title,
      url: decodeDdgUrl(it.url),
      snippet: it.snippet,
      engine: 'duckduckgo' as const,
    }));
  } catch (e) {
    try { await page.close(); } catch {}
    throw e;
  }
}

async function searchBing(query: string, limit: number): Promise<SearchResultItem[]> {
  const { page } = await browserManager.newPage({ headless: true });
  try {
    const url = 'https://www.bing.com/search?q=' + encodeURIComponent(query);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3000));
    const captcha = await browserManager.detectCaptcha(page);
    if (captcha) {
      throw new Error('Bing CAPTCHA or unusual traffic detected');
    }
    const items = await page.evaluate((lim) => {
      const out: { title: string; url: string; snippet: string }[] = [];
      const results = Array.from(document.querySelectorAll('li.b_algo'));
      for (const r of results) {
        const a = r.querySelector('h2 a') as HTMLAnchorElement | null;
        if (!a) continue;
        const title = (a.textContent || '').trim();
        const href = a.getAttribute('href') || '';
        const snEl = r.querySelector('.b_caption p, .b_snippet, p');
        const snippet = (snEl?.textContent || '').trim();
        if (title && href) out.push({ title, url: href, snippet });
        if (out.length >= lim) break;
      }
      return out;
    }, limit);
    await page.close();
    return items.map((it) => ({ ...it, engine: 'bing' as const }));
  } catch (e) {
    try { await page.close(); } catch {}
    throw e;
  }
}

let nextGoogleAllowed = 0;

async function waitForGoogleSlot(): Promise<void> {
  const now = Date.now();
  if (now < nextGoogleAllowed) {
    const waitMs = nextGoogleAllowed - now;
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

function scheduleNextGoogleSlot(): void {
  const delay = 15000 + Math.floor(Math.random() * 45001); // 15s~60s
  nextGoogleAllowed = Date.now() + delay;
}

async function searchGoogle(query: string, limit: number): Promise<SearchResultItem[]> {
  await waitForGoogleSlot();
  const { page } = await browserManager.newPage({ headless: true });
  try {
    const url = 'https://www.google.com/search?q=' + encodeURIComponent(query) + '&hl=ko';
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 3000));
    const captcha = await browserManager.detectCaptcha(page);
    if (captcha) {
      // Google가 CAPTCHA/이상 트래픽을 반환한 경우 headed 해결을 시도하지 않고
      // 빠르게 실패 처리하여 전체 체인이 멈추지 않도록 한다.
      throw new Error('Google CAPTCHA or unusual traffic detected');
    }
    const items = await page.evaluate((lim) => {
      const out: { title: string; url: string; snippet: string }[] = [];
      const results = Array.from(document.querySelectorAll('div.g, div.tF2Cxc'));
      for (const r of results) {
        const a = r.querySelector('a') as HTMLAnchorElement | null;
        const h3 = r.querySelector('h3');
        if (!a || !h3) continue;
        const title = (h3.textContent || '').trim();
        const href = a.getAttribute('href') || '';
        const snEl = r.querySelector('.VwiC3b, .IsZvec, span');
        const snippet = (snEl?.textContent || '').trim();
        if (title && href && href.startsWith('http')) out.push({ title, url: href, snippet });
        if (out.length >= lim) break;
      }
      return out;
    }, limit);
    await page.close();
    // dedup by url
    const seen = new Set<string>();
    const unique = items.filter((it) => {
      if (seen.has(it.url)) return false;
      seen.add(it.url);
      return true;
    });
    return unique.map((it) => ({ ...it, engine: 'google' as const }));
  } catch (e) {
    try { await page.close(); } catch {}
    throw e;
  } finally {
    scheduleNextGoogleSlot();
  }
}

export async function searchWeb(
  query: string,
  limit = 5,
  engine: EngineName = 'auto'
): Promise<SearchResultItem[]> {
  const lim = Math.min(Math.max(1, limit), 10);
  // Track URLs already returned to avoid duplicates across the fallback chain.
  const seen = new Set<string>();
  if (engine && engine !== 'auto') {
    if (engine === 'duckduckgo') return searchDuckDuckGo(query, lim);
    if (engine === 'bing') return searchBing(query, lim);
    if (engine === 'google') return searchGoogle(query, lim);
  }
  // auto fallback chain: DDG -> Bing -> Google, skipping duplicate URLs
  const errors: string[] = [];
  for (const fn of [searchDuckDuckGo, searchBing, searchGoogle]) {
    try {
      const res = await fn(query, lim);
      // Filter out results whose URL has already been seen.
      const filtered = res.filter((it) => {
        if (seen.has(it.url)) return false;
        seen.add(it.url);
        return true;
      });
      if (filtered && filtered.length > 0) return filtered;
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  throw new Error('All search engines failed: ' + errors.join(' | '));
}