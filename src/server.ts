import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer, getVersion } from './mcp/tools';
import { searchWeb } from './search/engines';
import { fetchPage } from './search/page-extractor';
import { browserManager, RUNTIME_FILE } from './search/browser-manager';
import { cache } from './storage/cache';
import { saveConfig } from './storage/config';
import { logger, getLogs } from './storage/logger';

export interface ServerOptions {
  port?: number;
  noOpen?: boolean;
}

function loadSkillMd(): string {
  const candidates = [
    path.join(process.cwd(), 'SKILL.md'),
    path.join(__dirname, '..', 'SKILL.md'),
    path.join(__dirname, 'SKILL.md'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return fs.readFileSync(c, 'utf8');
    } catch {}
  }
  // embedded fallback
  return `---
name: benant-local-search-mcp
version: 1.8.0
description: Local, API-key-free web search MCP server.
---

# benant-local-search-mcp

Run: npm start (default port 3847). MCP endpoint: http://127.0.0.1:3847/mcp
Tools: web_search, fetch_page.
`;
}

function loadDashboardHtml(): string {
  // Single Executable Application (SEA) 환경에서는 내장 에셋을 우선 사용
  try {
    const sea: any = require('node:sea');
    if (sea && typeof sea.isSea === 'function' && sea.isSea()) {
      const asset = sea.getAsset('dashboard.html', 'utf8');
      if (asset) return asset;
    }
  } catch {}
  const candidates = [
    path.join(process.cwd(), 'src', 'ui', 'dashboard.html'),
    path.join(__dirname, '..', 'src', 'ui', 'dashboard.html'),
    path.join(__dirname, 'dashboard.html'),
    path.join(__dirname, '..', 'dashboard.html'),
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return fs.readFileSync(c, 'utf8');
    } catch {}
  }
  return '<!doctype html><html><body><h1>Dashboard not found</h1></body></html>';
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function readRuntime(): Promise<{ port: number; pid: number } | null> {
  try {
    if (!fs.existsSync(RUNTIME_FILE)) return null;
    const raw = fs.readFileSync(RUNTIME_FILE, 'utf8');
    const obj = JSON.parse(raw);
    if (typeof obj.port === 'number' && typeof obj.pid === 'number') return obj;
  } catch {}
  return null;
}

async function findFreePort(start: number): Promise<number> {
  let port = start;
  while (port < start + 50) {
    const ok = await new Promise<boolean>((resolve) => {
      const srv = http.createServer();
      srv.once('error', () => resolve(false));
      srv.listen(port, '127.0.0.1', () => {
        srv.close(() => resolve(true));
      });
    });
    if (ok) return port;
    port++;
  }
  throw new Error('No free port found');
}

export async function startServer(options: ServerOptions = {}): Promise<{ port: number; url: string }> {
  // duplicate instance check
  const existing = await readRuntime();
  if (existing && isPidAlive(existing.pid) && existing.pid !== process.pid) {
    // verify port responds
    try {
      const res = await fetch(`http://127.0.0.1:${existing.port}/api/status`);
      if (res.ok) {
        logger.info('Existing server detected', { port: existing.port, pid: existing.pid });
        if (!options.noOpen) {
          await openBrowser(`http://127.0.0.1:${existing.port}/`);
        }
        process.exit(0);
      }
    } catch {}
  }

  const basePort = options.port || 3847;
  const port = await findFreePort(basePort);

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // MCP transport — stateless: fresh server+transport per request, no session tracking
  app.all('/mcp', async (req, res) => {
    try {
      if (req.method === 'DELETE') {
        res.status(200).json({});
        return;
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      const mcpServer = createMcpServer();
      res.on('close', () => {
        transport.close();
      });
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      logger.error('MCP request error', { error: String(e) });
      if (!res.headersSent) res.status(500).json({ error: String(e) });
    }
  });

  // REST
  app.get('/api/status', (_req, res) => {
    const browserPath = browserManager.getExecutablePath();
    res.json({
      status: 'online',
      version: getVersion(),
      port,
      pid: process.pid,
      uptime: process.uptime(),
      browser: {
        path: browserPath,
        detected: browserManager.isAvailable(),
        displayName: browserPath ? (browserPath.toLowerCase().includes('edge') ? 'Microsoft Edge' : browserPath.toLowerCase().includes('chromium') ? 'Chromium' : 'Google Chrome') : 'none',
      },
      cache: {
        hits: cache.stats().hits,
        misses: cache.stats().misses,
        size: cache.stats().size,
        hitRate: cache.hitRate(),
        maxEntries: cache.getMaxEntries(),
        ttlMinutes: cache.getTtlMinutes(),
        diskBytes: cache.diskUsage(),
      },
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ cache: { maxEntries: cache.getMaxEntries(), ttlMinutes: cache.getTtlMinutes() } });
  });

  app.post('/api/config', (req, res) => {
    const body: unknown = req.body || {};
    if (body && typeof body === 'object' && 'cache' in body) {
      const c = body.cache; // unknown after `in` narrowing
      if (!c || typeof c !== 'object' || (!('maxEntries' in c) && !('ttlMinutes' in c))) {
        res.status(400).json({ error: 'cache.maxEntries or cache.ttlMinutes (number) is required' });
        return;
      }
      if ('maxEntries' in c) {
        const v = c.maxEntries; // unknown after `in` narrowing
        if (typeof v !== 'number') {
          res.status(400).json({ error: 'cache.maxEntries must be a number' });
          return;
        }
        cache.setMaxEntries(v);
      }
      if ('ttlMinutes' in c) {
        const t = c.ttlMinutes; // unknown after `in` narrowing
        if (typeof t !== 'number') {
          res.status(400).json({ error: 'cache.ttlMinutes must be a number' });
          return;
        }
        cache.setTtlMinutes(t);
      }
    }
    saveConfig({ cache: { maxEntries: cache.getMaxEntries(), ttlMinutes: cache.getTtlMinutes() } });
    res.json({ cache: { maxEntries: cache.getMaxEntries(), ttlMinutes: cache.getTtlMinutes() } });
  });

  app.post('/api/cache/clear', (_req, res) => {
    cache.clear();
    res.json({ ok: true, size: cache.stats().size });
  });

  app.post('/api/search', async (req, res) => {
    const { query, limit, engine, fetchContent } = req.body || {};
    if (!query || typeof query !== 'string') {
      res.status(400).json({ error: 'query required' });
      return;
    }
    try {
      const lim = Number(limit) || 5;
      const eng = (engine as any) || 'auto';
      const cacheKey = `search:${eng}:${lim}:${query.trim().toLowerCase()}`;
      let results = cache.get<any[]>(cacheKey);
      const cacheHit = !!results;
      if (!results) {
        results = await searchWeb(query, lim, eng);
        cache.set(cacheKey, results);
      }
      let enriched: any = results;
      if (fetchContent) {
        const top = results.slice(0, 3);
        const fetched = await Promise.allSettled(top.map((r) => fetchPage(r.url, 4000)));
        enriched = results.map((r, i) => {
          if (i < top.length) {
            const f = fetched[i];
            if (f.status === 'fulfilled') return { ...r, content: f.value.markdown.slice(0, 2000) };
            return { ...r, content: null };
          }
          return r;
        });
      }
      res.json({ query, engine: eng, results: enriched, cached: cacheHit });
    } catch (e) {
      logger.error('api/search error', { error: String(e) });
      res.status(500).json({ error: String(e) });
    }
  });

  app.post('/api/fetch', async (req, res) => {
    const { url, maxLength } = req.body || {};
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'url required' });
      return;
    }
    try {
      const ml = Number(maxLength) || 8000;
      const cacheKey = `fetch:${url}:${ml}`;
      let page = cache.get<any>(cacheKey);
      const cacheHit = !!page;
      if (!page) {
        page = await fetchPage(url, ml);
        cache.set(cacheKey, page);
      }
      res.json({ ...page, cached: cacheHit });
    } catch (e) {
      logger.error('api/fetch error', { error: String(e) });
      res.status(500).json({ error: String(e) });
    }
  });

  app.get('/api/logs', (req, res) => {
    const limit = Number(req.query.limit) || 100;
    const since = typeof req.query.since === 'string' ? req.query.since : undefined;
    res.json({ logs: getLogs(limit, since) });
  });

  app.get('/', (_req, res) => {
    res.type('html').send(loadDashboardHtml());
  });

  app.get('/SKILL.md', (_req, res) => {
    res.type('text/markdown').send(loadSkillMd());
  });

  if (!browserManager.isAvailable()) {
    console.warn('WARNING: No system browser (Chrome/Edge) detected. Search will not work until you install one: https://www.google.com/chrome/');
  }
  const httpServer = app.listen(port, '127.0.0.1', () => {
    logger.info('Server listening', { port, url: `http://127.0.0.1:${port}` });
    try {
      fs.mkdirSync(path.dirname(RUNTIME_FILE), { recursive: true });
      fs.writeFileSync(RUNTIME_FILE, JSON.stringify({ port, pid: process.pid }, null, 2));
    } catch {}
  });

  // graceful shutdown
  const shutdown = async () => {
    try { httpServer.close(); } catch {}
    try { await browserManager.close(); } catch {}
    try { fs.unlinkSync(RUNTIME_FILE); } catch {}
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  const noOpen = options.noOpen || (process.platform === 'linux' && !process.env.DISPLAY);
  if (!noOpen) {
    // delay open slightly
    setTimeout(() => {
      openBrowser(`http://127.0.0.1:${port}/`).catch(() => {});
    }, 800);
  }

  return { port, url: `http://127.0.0.1:${port}` };
}

async function openBrowser(url: string): Promise<void> {
  try {
    const mod: any = await import('open');
    const openFn = mod.default || mod;
    await openFn(url);
  } catch {
    // fallback
    const { exec } = await import('node:child_process');
    const platform = process.platform;
    const cmd = platform === 'win32' ? `start "" "${url}"` : platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
}