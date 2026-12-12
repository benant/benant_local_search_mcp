import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './server';
import { runStdioBridge } from './mcp/stdio-bridge';
import { stopServer, startDaemon } from './daemon';
import { runUpdate } from './update';
import { runCache } from './cache-cli';
import { logger } from './storage/logger';

function parseArgs(argv: string[]) {
  const opts: { serve: boolean; stdio: boolean; stop: boolean; update: boolean; check: boolean; help: boolean; version: boolean; port?: number; noOpen: boolean; pass: string[] } = {
    serve: false, stdio: false, stop: false, update: false, check: false, help: false, version: false, noOpen: false, pass: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--serve') opts.serve = true;
    else if (a === '--stdio') opts.stdio = true;
    else if (a === 'stop') opts.stop = true;
    else if (a === 'update') opts.update = true;
    else if (a === '--check') opts.check = true;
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
  benant_local_search_mcp update           Update from git, rebuild, restart server
  benant_local_search_mcp update --check   Check for updates without applying
  benant_local_search_mcp cache            Show cache status
  benant_local_search_mcp cache <n>        Set max cache entries
  benant_local_search_mcp cache --ttl <d>  Set cache lifetime (90m, 12h, 1d, 1w)
  benant_local_search_mcp cache --clear    Clear the cache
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
  benant_local_search_mcp update --check
  benant_local_search_mcp cache 500
`);
}

function getVersion(): string {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg: unknown = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg === 'object' && 'version' in pkg) {
        const v = pkg.version; // unknown after `in` narrowing
        if (typeof v === 'string') return v;
      }
    }
  } catch {}
  return '1.7.2';
}

async function main() {
  if (process.argv[2] === 'cache') {
    await runCache(process.argv.slice(3));
    return;
  }
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { printHelp(); return; }
  if (opts.version) { console.log(getVersion()); return; }
  if (opts.stop) { await stopServer(); return; }
  if (opts.update) { await runUpdate(opts.check); return; }
  if (opts.stdio) { await runStdioBridge(); return; }
  if (opts.serve) {
    const { port } = await startServer({ port: opts.port, noOpen: opts.noOpen });
    logger.info(`Server ready at http://127.0.0.1:${port}`);
    // keep alive
    await new Promise(() => {});
    return;
  }
  await startDaemon(opts.pass);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
