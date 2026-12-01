import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, Browser, BrowserContext, Page } from 'playwright-core';
import { APP_DATA_DIR as LOG_APP_DATA_DIR } from '../storage/logger';

export const APP_DATA_DIR = path.join(os.homedir(), '.local-browser-search-mcp');
export const STATE_FILE = path.join(APP_DATA_DIR, 'browser-state.json');
export const RUNTIME_FILE = path.join(APP_DATA_DIR, 'runtime.json');

export function detectSystemBrowser(): string | null {
  const platform = process.platform;
  const candidates: string[] = [];
  if (platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/usr/bin/microsoft-edge'
    );
  }
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  // PATH 기반 탐색 (헤드리스 서버 등 비표준 설치 경로 대응)
  const pathEnv = process.env.PATH || '';
  const names = process.platform === 'win32'
    ? ['chrome.exe', 'msedge.exe', 'chromium.exe']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
  for (const dir of pathEnv.split(path.delimiter)) {
    for (const name of names) {
      const full = path.join(dir, name);
      try { if (fs.existsSync(full)) return full; } catch {}
    }
  }
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  return null;
}

export function browserNameFromPath(p: string | null): string {
  if (!p) return 'none';
  const lower = p.toLowerCase();
  if (lower.includes('edge') || lower.includes('msedge')) return 'Microsoft Edge';
  if (lower.includes('chromium')) return 'Chromium';
  if (lower.includes('chrome')) return 'Google Chrome';
  return path.basename(p);
}

export interface BrowserLaunchOptions {
  headless?: boolean;
}

class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private executablePath: string | null = null;
  private headless = true;

  constructor() {
    this.executablePath = detectSystemBrowser();
    try {
      if (!fs.existsSync(APP_DATA_DIR)) fs.mkdirSync(APP_DATA_DIR, { recursive: true });
    } catch {}
  }

  getExecutablePath(): string | null {
    return this.executablePath;
  }

  isAvailable(): boolean {
    return !!this.executablePath;
  }

  async getContext(opts: BrowserLaunchOptions = {}): Promise<BrowserContext> {
    const wantHeadless = opts.headless ?? true;
    if (this.context && this.headless === wantHeadless && this.browser?.isConnected()) {
      return this.context;
    }
    await this.close();
    if (!this.executablePath) {
      throw new Error('No system browser detected. Please install Chrome or Edge.');
    }
    this.headless = wantHeadless;
    this.browser = await chromium.launch({
      executablePath: this.executablePath,
      headless: wantHeadless,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
    const storageState = fs.existsSync(STATE_FILE) ? STATE_FILE : undefined;
    this.context = await this.browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      storageState,
      viewport: { width: 1366, height: 768 },
      locale: 'ko-KR',
    });
    return this.context;
  }

  async newPage(opts?: BrowserLaunchOptions): Promise<{ context: BrowserContext; page: Page }> {
    const context = await this.getContext(opts);
    const page = await context.newPage();
    return { context, page };
  }

  async saveState(): Promise<void> {
    if (this.context) {
      try {
        await this.context.storageState({ path: STATE_FILE });
      } catch {}
    }
  }

  async close(): Promise<void> {
    try { await this.context?.close(); } catch {}
    try { await this.browser?.close(); } catch {}
    this.context = null;
    this.browser = null;
  }

  async detectCaptcha(page: Page): Promise<boolean> {
    try {
      const url = page.url();
      if (/sorry\/index|captcha|challenge/i.test(url)) return true;
      const text = await page.content();
      const lower = text.toLowerCase();
      const signals = ['unusual traffic', 'captcha', 'verify you are human', 'are you a robot', 'automated queries'];
      return signals.some((s) => lower.includes(s));
    } catch {
      return false;
    }
  }

  async solveCaptchaIfNeeded(page: Page): Promise<void> {
    const isCaptcha = await this.detectCaptcha(page);
    if (!isCaptcha) return;
    // reopen headed
    await this.close();
    const { page: headedPage } = await this.newPage({ headless: false });
    // navigate same url
    try {
      await headedPage.goto(page.url(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    } catch {}
    // wait up to 120s for captcha resolution (url change / content)
    const start = Date.now();
    while (Date.now() - start < 120000) {
      const still = await this.detectCaptcha(headedPage);
      if (!still) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    await this.saveState();
    await this.close();
  }
}

export const browserManager = new BrowserManager();
export default browserManager;
// re-export for tests
export { detectSystemBrowser as detectSystemBrowserFn };