import { cache } from './storage/cache';
import { clampMaxEntries, loadConfig, saveConfig } from './storage/config';
import { readRuntime, isAlive } from './daemon';

async function withRunningServer<T>(fn: (port: number) => Promise<T>): Promise<T | null> {
  const rt = readRuntime();
  if (!rt || !isAlive(rt.pid)) return null;
  try {
    return await fn(rt.port);
  } catch {
    return null;
  }
}

export function printCacheUsage(): void {
  console.log(`Usage:
  benant_local_search_mcp cache            # show cache status
  benant_local_search_mcp cache <n>        # set max cache entries (min 10)
  benant_local_search_mcp cache --clear    # clear the cache`);
}

export async function runCache(args: string[]): Promise<void> {
  if (args[0] === '--help' || args[0] === '-h') {
    printCacheUsage();
    return;
  }

  if (args[0] === '--clear' || args[0] === 'clear') {
    cache.clear();
    console.log('Cache cleared.');
    return;
  }

  if (args[0] !== undefined) {
    const n = clampMaxEntries(args[0]);
    // A running server reads this config file at startup and is also updated live.
    const applied = await withRunningServer(async (port) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cache: { maxEntries: n } }),
      });
      if (!res.ok) throw new Error(`server returned ${res.status}`);
      return true;
    });
    if (!applied) {
      const cfg = loadConfig();
      cfg.cache.maxEntries = n;
      saveConfig(cfg);
      console.log(`Cache size set to ${n} (applies when the server starts).`);
    } else {
      console.log(`Cache size set to ${n} (applied to the running server and saved).`);
    }
    return;
  }

  // show status
  const status = await withRunningServer(async (port) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/status`);
    if (!res.ok) throw new Error(`server returned ${res.status}`);
    return (await res.json()) as { cache: { hits: number; misses: number; size: number; hitRate: number; maxEntries: number } };
  });
  if (status) {
    const c = status.cache;
    console.log(`Cache: ${c.size} entries (max ${c.maxEntries}), hit rate ${(c.hitRate * 100).toFixed(1)}% (${c.hits} hits / ${c.misses} misses)`);
    console.log(`Server is running; changes via 'cache <n>' apply live.`);
  } else {
    const cfg = loadConfig();
    const size = cache.stats().size;
    console.log(`Cache: ${size} entries (max ${cfg.cache.maxEntries}), server not running.`);
  }
}
