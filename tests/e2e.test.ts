import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, ChildProcess } from 'node:child_process';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = path.resolve(__dirname, '..');
const PORT = 13847;
let proc: ChildProcess | null = null;

async function waitForServer(timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/status`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not start');
}

beforeAll(async () => {
  proc = spawn('node', ['dist/app.cjs', '--port', String(PORT), '--no-open'], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  await waitForServer();
}, 60000);

afterAll(async () => {
  if (proc) {
    try { proc.kill(); } catch {}
  }
  // cleanup runtime maybe
});

describe('HTTP server', () => {
  it('GET / returns 200 with UI elements', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('local-browser-search-mcp');
    expect(html).toContain('opencode.json');
    expect(html).toContain('검색 테스트');
    expect(html).toContain('실시간');
  });

  it('GET /api/status schema', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/status`);
    expect(res.status).toBe(200);
    const d: any = await res.json();
    expect(d.status).toBe('online');
    expect(typeof d.port).toBe('number');
    expect(d.browser).toBeTruthy();
    expect(typeof d.cache.hitRate).toBe('number');
  });

  it('POST /api/search returns results', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Model Context Protocol specification', limit: 5, engine: 'auto' }),
    });
    expect(res.status).toBe(200);
    const d: any = await res.json();
    expect(Array.isArray(d.results)).toBe(true);
    expect(d.results.length).toBeGreaterThan(0);
    const item = d.results[0];
    expect(item.title).toBeTruthy();
    expect(item.url).toBeTruthy();
    expect(item.snippet).toBeDefined();
  }, 60000);

  it('POST /api/fetch extracts content', async () => {
    // first get a url
    const sres = await fetch(`http://127.0.0.1:${PORT}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Model Context Protocol specification', limit: 3, engine: 'auto' }),
    });
    const sd: any = await sres.json();
    const url = sd.results[0].url;
    const res = await fetch(`http://127.0.0.1:${PORT}/api/fetch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, maxLength: 4000 }),
    });
    expect(res.status).toBe(200);
    const d: any = await res.json();
    expect(d.title).toBeTruthy();
    expect(typeof d.markdown).toBe('string');
    expect(d.markdown.length).toBeGreaterThan(50);
  }, 60000);
});

describe('MCP HTTP', () => {
  it('listTools and callTool web_search', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`));
    const client = new Client({ name: 'test', version: '1.0.0' }, { capabilities: {} });
    await client.connect(transport);
    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name);
    expect(names).toContain('web_search');
    expect(names).toContain('fetch_page');
    const res = await client.callTool({ name: 'web_search', arguments: { query: 'typescript', limit: 3 } });
    expect(res.content).toBeTruthy();
    await client.close();
  }, 60000);
});

describe('MCP stdio', () => {
  it('listTools via stdio bridge', async () => {
    const transport = new StdioClientTransport({
      command: 'node',
      args: ['dist/app.cjs', '--stdio'],
      cwd: ROOT,
    });
    const client = new Client({ name: 'test-stdio', version: '1.0.0' }, { capabilities: {} });
    await client.connect(transport);
    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name);
    expect(names).toContain('web_search');
    await client.close();
  }, 60000);
});