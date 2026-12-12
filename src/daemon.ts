import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { RUNTIME_FILE } from './search/browser-manager';

export interface RuntimeInfo { port: number; pid: number }

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function readRuntime(): RuntimeInfo | null {
  try {
    if (!fs.existsSync(RUNTIME_FILE)) return null;
    const obj: unknown = JSON.parse(fs.readFileSync(RUNTIME_FILE, 'utf8'));
    if (!isObject(obj)) return null;
    const { port, pid } = obj;
    if (typeof port === 'number' && typeof pid === 'number') return { port, pid };
  } catch {}
  return null;
}

export function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

export async function stopServer(): Promise<void> {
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
      await sleep(250);
    }
    console.log(`Stopped server (pid ${rt.pid}, port ${rt.port}).`);
  } else {
    console.log(`Server process ${rt.pid} not running; cleaning up.`);
  }
  try { fs.unlinkSync(RUNTIME_FILE); } catch {}
}

export async function startDaemon(pass: string[] = []): Promise<void> {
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
  const childArgs = [script, '--serve', ...pass];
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
    await sleep(300);
  }
  if (port) {
    console.log(`Server started at http://127.0.0.1:${port}/ (pid ${child.pid})`);
    console.log(`Dashboard: http://127.0.0.1:${port}/   MCP: http://127.0.0.1:${port}/mcp`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/status`);
      const status: unknown = await res.json();
      const browser = isObject(status) && isObject(status.browser) ? status.browser : undefined;
      if (browser?.detected === false) {
        console.log('WARNING: No system browser (Chrome/Edge) detected. Install one for search to work: https://www.google.com/chrome/');
      }
    } catch {}
  } else {
    console.log(`Server starting in background (pid ${child.pid}). Check status with: benant_local_search_mcp (or curl http://127.0.0.1:3847/api/status)`);
  }
}
