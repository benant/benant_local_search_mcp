import { startServer } from './server';
import { runStdioBridge } from './mcp/stdio-bridge';
import { logger } from './storage/logger';

function parseArgs(argv: string[]) {
  const opts: { stdio: boolean; port?: number; noOpen: boolean } = { stdio: false, noOpen: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--stdio') opts.stdio = true;
    else if (a === '--no-open') opts.noOpen = true;
    else if (a === '--port') {
      const v = argv[++i];
      if (v) opts.port = Number(v);
    } else if (a.startsWith('--port=')) {
      opts.port = Number(a.split('=')[1]);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.stdio) {
    await runStdioBridge();
    return;
  }
  const { port, url } = await startServer({ port: opts.port, noOpen: opts.noOpen });
  logger.info(`Server ready at ${url} (port ${port})`);
  // keep process alive
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});