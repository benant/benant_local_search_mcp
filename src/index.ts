import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './server';
import { runStdioBridge } from './mcp/stdio-bridge';
import { logger } from './storage/logger';
import { RUNTIME_FILE } from './search/browser-manager';

function parseArgs(argv: string[]) {
  const opts: { serve: boolean; stdio: boolean; stop: boolean; help: boolean; version: boolean; port?: number; noOpen: boolean; pass: string[] } = {
    serve: false, stdio: false, stop: false, help: false, version: false, noOpen: false, pass: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serve') opts.serve = true;
    else if (a === '--stdio') opts.stdio = true;
    else if (a === 'stop') opts.stop = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-v') opts.version = true;
    else if (a === '--no-open') { opts.noOpen = true; opts.pass.push(a); }
    else if (a === '--port') {
      const v = argv[++i];
      if (v) { opts.port = Number(v); opts.pass.push('--port', v); }
    } else if (a.startsWith('--port=')) {
      opts.port = Number(a.split('=')[1]);
      opts.pass.push(a);
    } else {
      opts.pass.push(a);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`benant_local_search_mcp - local browser-based web search MCP server

Usage:
  benant_local_search_mcp                 Start server in background (daemon)
  benant_local_search_mcp stop             Stop the running server
  benant_local_search_mcp --version       Show version
  benant_local_search_mcp --help          Show this help
  benant_local_search_mcp --stdio         Run as stdio MCP bridge (foreground)
  benant_local_search_mcp --serve         Run server in foreground (internal)
  benant_local_search_mcp --port <n>      Bind port (default 3847)
  benant_local_search_mcp --no-open       Do not open browser automatically

Examples:
  benant_local_search_mcp
  benant_local_search_mcp --no-open
  benant_local_search_mcp stop
`);
}

function getVersion(): string {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      return pkg.version;
    }
  } catch {}
  return '1.1.1';
}

function readRuntime(): { port: number; pid: number } | null {
  try {
    if (!fs.existsSync(RUNTIME_FILE)) return null;
    const obj = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
    if (typeof obj.port === 'number' && typeof obj.pid === 'number') return obj;
  } catch {}
  return null;
}

function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function stopServer(): Promise<void> {
  const rt = readRuntime();
  if (!rt) {
    console.log('No running server found.');
    return;
  }
  if (isAlive(rt.pid)) {
    try { process.kill(rt.pid); } catch {}
    // wait briefly
    for (let i = 0; i < 20; i++) {
      if (!isAlive(rt.pid)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    console.log(`Stopped server (pid ${rt.pid}, port ${rt.port}).`);
  } else {
    console.log(`Server process ${rt.pid} not running; cleaning up.`);
  }
  try { fs.unlinkSync(RUNTIME_FILE); } catch {}
}

async function startDaemon(opts: ReturnType<typeof parseArgs>): Promise<void> {
  const existing = readRuntime();
  if (existing && isAlive(existing.pid)) {
    // verify
    try {
      const res = await fetch(`http://127.0.0.1:${existing.port}/api/status`);
      if (res.ok) {
        console.log(`Server already running at http://127.0.0.1:${existing.port}/ (pid ${existing.pid})`);
        return;
      }
    } catch {}
  }
  const script = process.argv[1];
  const childArgs = [script, '--serve', ...opts.pass];
  const child = spawn(process.execPath, childArgs, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  // wait for runtime.json update
  const start = Date.now();
  let port: number | null = null;
  while (Date.now() - start < 15000) {
    const rt = readRuntime();
    if (rt && rt.pid === child.pid) { port = rt.port; break; }
    // also accept any alive runtime created recently
    if (rt && isAlive(rt.pid)) {
      // if pid changed from existing
      port = rt.port; break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (port) {
    console.log(`Server started at http://127.0.0.1:${port}/ (pid ${child.pid})`);
    console.log(`Dashboard: http://127.0.0.1:${port}/   MCP: http://127.0.0.1:${port}/mcp`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/status`);
      const d: any = await res.json();
      if (!d?.browser?.detected) {
        console.log('WARNING: No system browser (Chrome/Edge) detected. Install one for search to work: https://www.google.com/chrome/');
      }
    } catch {}
  } else {
    console.log(`Server starting in background (pid ${child.pid}). Check status with: benant_local_search_mcp (or curl http://127.0.0.1:3847/api/status)`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { printHelp(); return; }
  if (opts.version) { console.log(getVersion()); return; }
  if (opts.stop) { await stopServer(); return; }
  if (opts.stdio) { await runStdioBridge(); return; }
  if (opts.serve) {
    const { port } = await startServer({ port: opts.port, noOpen: opts.noOpen });
    logger.info(`Server ready at http://127.0.0.1:${port}`);
    // keep alive
    await new Promise(() => {});
    return;
  }
  await startDaemon(opts);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});