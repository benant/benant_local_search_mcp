import { cache } from './storage/cache';
import { clampMaxEntries, clampTtlMinutes, loadConfig, parseTtlMinutes, saveConfig } from './storage/config';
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
  benant_local_search_mcp cache                # show cache status
  benant_local_search_mcp cache <n>            # set max cache entries (min 10)
  benant_local_search_mcp cache --ttl <dur>    # set cache lifetime: 90m, 12h, 1d, 1w
  benant_local_search_mcp cache 500 --ttl 1d   # set both at once
  benant_local_search_mcp cache --clear        # clear the cache`);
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

  const entriesArg = args.find((a) => /^\d+$/.test(a));
  const ttlIdx = args.indexOf('--ttl');
  const ttlArg = ttlIdx >= 0 ? args[ttlIdx + 1] : undefined;
  if (ttlIdx >= 0 && ttlArg === undefined) {
    console.error('--ttl requires a duration: 90m, 12h, 1d, 1w (or plain minutes)');
    return;
  }
  if (entriesArg !== undefined || ttlArg !== undefined) {
    const body: { cache: { maxEntries?: number; ttlMinutes?: number } } = { cache: {} };
    const parts: string[] = [];
    if (entriesArg !== undefined) {
      body.cache.maxEntries = clampMaxEntries(entriesArg);
      parts.push(`max entries ${body.cache.maxEntries}`);
    }
    if (ttlArg !== undefined) {
      const mins = parseTtlMinutes(ttlArg);
      if (mins === null) {
        console.error(`Invalid duration '${ttlArg}'. Use e.g. 90m, 12h, 1d, 1w (or plain minutes).`);
        return;
      }
      body.cache.ttlMinutes = clampTtlMinutes(mins);
      parts.push(`ttl ${body.cache.ttlMinutes} min`);
    }
    // A running server reads this config file at startup and is also updated live.
    const applied = await withRunningServer(async (port) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`server returned ${res.status}`);
      return true;
    });
    if (!applied) {
      const cfg = loadConfig();
      if (body.cache.maxEntries !== undefined) cfg.cache.maxEntries = body.cache.maxEntries;
      if (body.cache.ttlMinutes !== undefined) cfg.cache.ttlMinutes = body.cache.ttlMinutes;
      saveConfig(cfg);
      console.log(`Cache set: ${parts.join(', ')} (applies when the server starts).`);
    } else {
      console.log(`Cache set: ${parts.join(', ')} (applied to the running server and saved).`);
    }
    return;
  }

  // show status
  const status = await withRunningServer(async (port) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/status`);
    if (!res.ok) throw new Error(`server returned ${res.status}`);
    return (await res.json()) as {
      cache: { hits: number; misses: number; size: number; hitRate: number; maxEntries: number; ttlMinutes: number; diskBytes: number };
    };
  });
  const fmtTtl = (m: number) => (m % 1440 === 0 && m >= 1440 ? `${m / 1440}d` : m % 60 === 0 && m >= 60 ? `${m / 60}h` : `${m}m`);
  const fmtBytes = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
  if (status) {
    const c = status.cache;
    console.log(`Cache: ${c.size} entries (max ${c.maxEntries}), lifetime ${fmtTtl(c.ttlMinutes)}, disk ${fmtBytes(c.diskBytes)}`);
    console.log(`Hit rate: ${(c.hitRate * 100).toFixed(1)}% (${c.hits} hits / ${c.misses} misses)`);
    console.log(`Server is running; changes via 'cache <n>' / 'cache --ttl <dur>' apply live.`);
  } else {
    const cfg = loadConfig();
    const size = cache.stats().size;
    console.log(`Cache: ${size} entries (max ${cfg.cache.maxEntries}), lifetime ${fmtTtl(cfg.cache.ttlMinutes)}, disk ${fmtBytes(cache.diskUsage())}, server not running.`);
  }
}
