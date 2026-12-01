import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { browserManager } from './browser-manager';

export interface ExtractedPage {
  title: string;
  url: string;
  markdown: string;
  text: string;
  length: number;
}

export function extractFromHtml(html: string, url: string): ExtractedPage {
  const dom = new JSDOM(html, { url });
  const reader = new Readability(dom.window.document);
  const article = reader.parse();
  const title = article?.title || dom.window.document.title || url;
  const contentHtml = article?.content || dom.window.document.body?.innerHTML || '';
  const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  let markdown = '';
  try {
    markdown = turndown.turndown(contentHtml);
  } catch {
    markdown = contentHtml.replace(/<[^>]+>/g, ' ');
  }
  // cleanup excessive blank lines
  markdown = markdown.replace(/\n{3,}/g, '\n\n').trim();
  const text = (article?.textContent || '').replace(/\s+/g, ' ').trim();
  return { title, url, markdown, text, length: markdown.length };
}

export async function fetchPage(url: string, maxLength = 8000): Promise<ExtractedPage> {
  let html = '';
  try {
    const { page } = await browserManager.newPage({ headless: true });
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      // wait a bit for dynamic content
      await new Promise((r) => setTimeout(r, 1000));
      html = await page.content();
    } finally {
      await page.close();
    }
  } catch (e) {
    // fallback fetch
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      html = await res.text();
    } catch (err) {
      throw new Error(`Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const extracted = extractFromHtml(html, url);
  if (extracted.markdown.length > maxLength) {
    extracted.markdown = extracted.markdown.slice(0, maxLength) + '\n\n...[truncated]';
  }
  return extracted;
}
