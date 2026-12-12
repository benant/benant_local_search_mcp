// HTTP-only search tier for engines whose SERP HTML is fetchable without a
// browser (DuckDuckGo html endpoint, Bing organic results). Callers fall back
// to the headless-browser path when these throw or return nothing.
import { logger } from '../storage/logger';

export interface HttpSearchItem {
  title: string;
  url: string;
  snippet: string;
}

const HTTP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function stripTags(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&#x0?27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function httpGetHtml(url: string): Promise<string> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': HTTP_UA,
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9,ko;q=0.8',
      },
      redirect: 'follow',
      signal: ac.signal,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export function decodeDdgUrl(href: string): string {
  try {
    if (href.includes('uddg=')) {
      const u = new URL(href, 'https://duckduckgo.com');
      const uddg = u.searchParams.get('uddg');
      if (uddg) return decodeURIComponent(uddg);
    }
  } catch {}
  if (href.startsWith('//')) return 'https:' + href;
  return href;
}

// Each organic result starts at an outer div with class "result results_links
// ... web-result"; ad cards carry "result--ad" on the same element.
export function parseDdgHtml(html: string, limit: number): HttpSearchItem[] {
  const out: HttpSearchItem[] = [];
  for (const block of html.split('class="result results_links').slice(1)) {
    if (out.length >= limit) break;
    if (block.includes('result--ad')) continue;
    const m = block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!m) continue;
    const title = stripTags(m[2]);
    if (!title) continue;
    const sn = block.match(/<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/);
    out.push({ title, url: decodeDdgUrl(m[1].replace(/&amp;/gi, '&')), snippet: sn ? stripTags(sn[1]) : '' });
  }
  return out;
}

export async function httpSearchDuckDuckGo(query: string, limit: number): Promise<HttpSearchItem[]> {
  const html = await httpGetHtml('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query));
  const items = parseDdgHtml(html, limit);
  if (items.length === 0) throw new Error('no results parsed (challenge or layout change)');
  logger.debug('HTTP search served results', { engine: 'duckduckgo', count: items.length });
  return items;
}

// Bing is intentionally browser-only: from plain HTTP it serves bot-detection
// variants that look like valid organic results (10 well-formed cards of
// unrelated content), which cannot be distinguished from real SERPs.
