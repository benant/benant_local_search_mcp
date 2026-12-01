import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const APP_DATA_DIR = path.join(os.homedir(), '.local-browser-search-mcp');
export const LOG_DIR = path.join(APP_DATA_DIR, 'log');
export const LOG_FILE = path.join(LOG_DIR, 'app.log');

export interface LogEntry {
  ts: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  meta?: any;
}

const MAX_BUFFER = 500;
const buffer: LogEntry[] = [];

function ensureDir() {
  try {
    if (!fs.existsSync(APP_DATA_DIR)) fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
  } catch {}
}

export function log(level: LogEntry['level'], message: string, meta?: any): void {
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    message,
    meta,
  };
  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER);
  ensureDir();
  try {
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch {}
  // console
  const prefix = `[${entry.ts}] [${level.toUpperCase()}]`;
  if (level === 'error') console.error(prefix, message, meta ?? '');
  else if (level === 'warn') console.warn(prefix, message, meta ?? '');
  else console.log(prefix, message, meta ?? '');
}

export const logger = {
  info: (m: string, meta?: any) => log('info', m, meta),
  warn: (m: string, meta?: any) => log('warn', m, meta),
  error: (m: string, meta?: any) => log('error', m, meta),
  debug: (m: string, meta?: any) => log('debug', m, meta),
};

export function getLogs(limit = 100, since?: string): LogEntry[] {
  let out = buffer.slice();
  if (since) {
    out = out.filter((e) => e.ts > since);
  }
  if (limit > 0 && out.length > limit) out = out.slice(out.length - limit);
  return out;
}

export function clearLogs(): void {
  buffer.length = 0;
}
