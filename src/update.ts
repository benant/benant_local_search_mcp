import { exec } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { readRuntime, isAlive, stopServer, startDaemon } from './daemon';

const execp = promisify(exec);

function versionOf(pkg: unknown): string | null {
  if (pkg && typeof pkg === 'object' && 'version' in pkg) {
    const v = pkg.version; // unknown after `in` narrowing
    if (typeof v === 'string') return v;
  }
  return null;
}

function readVersion(root: string): string | null {
  try {
    return versionOf(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')));
  } catch {}
  return null;
}

async function git(root: string, argline: string): Promise<string> {
  const { stdout } = await execp(`git ${argline}`, { cwd: root, windowsHide: true });
  return stdout.trim();
}

async function shell(root: string, cmd: string): Promise<void> {
  await execp(cmd, { cwd: root, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
}

function manualGuidance(root: string): void {
  if (root.split(path.sep).includes('node_modules')) {
    console.log('This is a copied npm install (no git metadata), so it cannot self-update.');
    console.log('Update from the source repository:');
    console.log('  git clone https://github.com/benant/benant_local_search_mcp.git');
    console.log('  cd benant_local_search_mcp && npm install && npm run build');
    console.log('  npm install -g .');
  } else {
    console.log('This is a release bundle (no git metadata), so it cannot self-update.');
    console.log('Download the latest archive and replace this directory:');
    console.log('  https://github.com/benant/benant_local_search_mcp/releases');
  }
}

export async function runUpdate(check: boolean): Promise<void> {
  const root = path.join(__dirname, '..');
  const isRepo = fs.existsSync(path.join(root, '.git')) && fs.existsSync(path.join(root, 'package.json'));
  if (!isRepo) {
    console.log(`Install directory: ${root}`);
    manualGuidance(root);
    return;
  }

  const current = readVersion(root);
  console.log(`Current version: ${current ?? 'unknown'} (${root})`);

  let upstream: string;
  try {
    const branch = await git(root, 'rev-parse --abbrev-ref HEAD');
    if (branch === 'HEAD') throw new Error('detached HEAD');
    upstream = await git(root, 'rev-parse --abbrev-ref @{upstream}');
  } catch {
    console.error('Not on a tracked branch; cannot update automatically.');
    return;
  }
  try {
    await git(root, 'fetch --quiet origin');
  } catch (e) {
    console.error(`Could not reach origin (offline?): ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  const behind = Number(await git(root, `rev-list --count HEAD..${upstream}`)) || 0;
  let latest: string | null = null;
  try {
    latest = versionOf(JSON.parse(await git(root, `show ${upstream}:package.json`)));
  } catch {}

  if (check) {
    console.log(`Latest version:  ${latest ?? 'unknown'} (${upstream})`);
    console.log(behind === 0 ? 'Up to date.' : `${behind} commit(s) behind. Run 'benant_local_search_mcp update' to apply.`);
    return;
  }

  if (behind === 0) {
    console.log('Already up to date.');
    return;
  }

  const dirty = await git(root, 'status --porcelain');
  if (dirty) {
    console.error('Local uncommitted changes would conflict with the update. Commit or stash them first:');
    console.error(dirty);
    return;
  }

  const rt = readRuntime();
  const wasRunning = !!(rt && isAlive(rt.pid));
  const port = rt?.port;
  if (wasRunning) {
    console.log(`Stopping running server (port ${port})...`);
    await stopServer();
  }

  console.log(`Updating from ${upstream} (${behind} commit(s))...`);
  try {
    await git(root, 'pull --ff-only');
  } catch (e) {
    console.error(`Update failed: ${e instanceof Error ? e.message : String(e)}`);
    if (wasRunning) console.log('Restart the server with: benant_local_search_mcp');
    return;
  }

  if (lockChanged(root)) {
    console.log('Dependencies changed; running npm install...');
    try {
      await shell(root, 'npm install --no-audit --no-fund');
    } catch (e) {
      console.error(`npm install failed: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
  }

  console.log('Building...');
  try {
    await shell(root, 'npm run build');
  } catch (e) {
    console.error(`Build failed: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }

  console.log(`Updated ${current ?? '?'} -> ${readVersion(root) ?? '?'}.`);
  if (wasRunning) {
    console.log('Restarting server...');
    await startDaemon(port ? ['--no-open', '--port', String(port)] : ['--no-open']);
  } else {
    console.log('Start the updated server with: benant_local_search_mcp');
  }
}

function lockChanged(root: string): boolean {
  // Heuristic: the pull just rewrote package-lock.json if its mtime is seconds old.
  try {
    const stat = fs.statSync(path.join(root, 'package-lock.json'));
    return Date.now() - stat.mtimeMs < 60000;
  } catch {
    return false;
  }
}
