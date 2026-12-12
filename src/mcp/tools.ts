import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { searchWeb, type EngineName } from '../search/engines';
import { fetchPage } from '../search/page-extractor';
import { cache } from '../storage/cache';
import { logger } from '../storage/logger';

function getVersion(): string {
  try {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    if (pkg && typeof pkg === 'object' && 'version' in pkg) {
      const v = pkg.version; // unknown after `in` narrowing
      if (typeof v === 'string') return v;
    }
  } catch {}
  return '1.3.0';
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'benant-local-search-mcp',
    version: getVersion(),
  });

  server.tool(
    'web_search',
    '로컬 브라우저를 이용해 웹을 검색하고 제목, URL, 스니펫(선택 시 본문 요약 포함)을 반환합니다.',
    {
      query: z.string().min(1).describe('검색할 키워드 또는 자연어 질의'),
      limit: z.number().int().min(1).max(10).default(5).describe('반환할 검색 결과 개수'),
      engine: z.enum(['auto', 'duckduckgo', 'bing', 'google']).default('auto').describe('검색 엔진 선택'),
      fetchContent: z.boolean().default(false).describe('상위 결과의 본문 내용을 함께 크롤링할지 여부'),
    },
    async ({ query, limit, engine, fetchContent }) => {
      const t0 = Date.now();
      const cacheKey = `search:${engine}:${limit}:${query.trim().toLowerCase()}`;
      let results = cache.get<any[]>(cacheKey);
      let cacheHit = !!results;
      if (!results) {
        results = await searchWeb(query, limit, engine as EngineName);
        cache.set(cacheKey, results, 10 * 60 * 1000);
      }
      let enriched: any = results;
      if (fetchContent && Array.isArray(results)) {
        const top = results.slice(0, 3);
        const fetched = await Promise.allSettled(top.map((r) => fetchPage(r.url, 4000)));
        enriched = results.map((r, i) => {
          if (i < top.length) {
            const f = fetched[i];
            if (f.status === 'fulfilled') {
              return { ...r, content: f.value.markdown.slice(0, 2000) };
            }
            return { ...r, content: null };
          }
          return r;
        });
      }
      const elapsed = Date.now() - t0;
      logger.info('web_search', { query, engine, limit, fetchContent, results: results.length, cacheHit, elapsed });
      const payload = { query, engine, cacheHit, elapsedMs: elapsed, results: enriched };
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      };
    }
  );

  server.tool(
    'fetch_page',
    '특정 웹 페이지 URL에 접속해 광고/메뉴를 제거하고 핵심 본문을 깔끔한 Markdown 형식으로 추출합니다.',
    {
      url: z.string().url().describe('내용을 읽어올 웹 페이지 URL'),
      maxLength: z.number().int().min(500).max(50000).default(8000).describe('반환할 최대 문자 수'),
    },
    async ({ url, maxLength }) => {
      const t0 = Date.now();
      const cacheKey = `fetch:${url}:${maxLength}`;
      let page = cache.get<any>(cacheKey);
      let cacheHit = !!page;
      if (!page) {
        page = await fetchPage(url, maxLength);
        cache.set(cacheKey, page, 30 * 60 * 1000);
      }
      const elapsed = Date.now() - t0;
      logger.info('fetch_page', { url, maxLength, cacheHit, elapsed });
      const text = `# ${page.title}\n\nURL: ${page.url}\n\n${page.markdown}`;
      return {
        content: [{ type: 'text', text }],
      };
    }
  );

  return server;
}