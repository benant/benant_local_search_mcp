import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const release = path.join(root, 'release');

function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} }
function mkdirp(p) { fs.mkdirSync(p, { recursive: true }); }
function copy(src, dst) { mkdirp(path.dirname(dst)); fs.copyFileSync(src, dst); }

console.log('Building bundle with tsup...');
execSync('npx tsup', { cwd: root, stdio: 'inherit' });

// copy dashboard next to bundle
const dashSrc = path.join(root, 'src', 'ui', 'dashboard.html');
const dashDist = path.join(root, 'dist', 'dashboard.html');
if (fs.existsSync(dashSrc)) copy(dashSrc, dashDist);

// jsdom runtime worker file
const workerSrc = path.join(root, 'node_modules', 'jsdom', 'lib', 'jsdom', 'living', 'xhr', 'xhr-sync-worker.js');
const workerDist = path.join(root, 'dist', 'xhr-sync-worker.js');
if (fs.existsSync(workerSrc)) copy(workerSrc, workerDist);

rmrf(release);
mkdirp(release);

const winDir = path.join(release, 'windows', 'local-browser-search-mcp-win');
const linuxDir = path.join(release, 'ubuntu', 'local-browser-search-mcp-linux');
mkdirp(winDir); mkdirp(linuxDir);

const appCjs = path.join(root, 'dist', 'app.cjs');
const pwSrc = path.join(root, 'node_modules', 'playwright-core');
for (const d of [winDir, linuxDir]) {
  copy(appCjs, path.join(d, 'app.cjs'));
  if (fs.existsSync(dashDist)) copy(dashDist, path.join(d, 'dashboard.html'));
  const skillSrc = path.join(root, 'SKILL.md');
  if (fs.existsSync(skillSrc)) copy(skillSrc, path.join(d, 'SKILL.md'));
  // playwright-core is externalized; ship it alongside the bundle
  if (fs.existsSync(pwSrc)) {
    const pwDst = path.join(d, 'node_modules', 'playwright-core');
    function copyDir(src, dst) {
      mkdirp(dst);
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const t = path.join(dst, entry.name);
        if (entry.isDirectory()) copyDir(s, t);
        else copy(s, t);
      }
    }
    copyDir(pwSrc, pwDst);
  }
  // jsdom runtime worker file needed by the bundled bundle
  const workerSrc = path.join(root, 'node_modules', 'jsdom', 'lib', 'jsdom', 'living', 'xhr', 'xhr-sync-worker.js');
  if (fs.existsSync(workerSrc)) copy(workerSrc, path.join(d, 'xhr-sync-worker.js'));
}

// Windows launchers
fs.writeFileSync(path.join(winDir, 'start-search-mcp.bat'), `@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed. Please install Node.js v20+ from https://nodejs.org/
  pause
  exit /b 1
)
node app.cjs %*
pause
`);
fs.writeFileSync(path.join(winDir, 'install-background.bat'), `@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed.
  pause
  exit /b 1
)
echo Set WshShell = CreateObject("WScript.Shell") > "%TEMP%\\run-search-mcp.vbs"
echo WshShell.Run "cmd /c cd /d \\"%~dp0\\" && node app.cjs", 0, False >> "%TEMP%\\run-search-mcp.vbs"
wscript "%TEMP%\\run-search-mcp.vbs"
echo Background launcher created. Add the VBS to Startup folder for auto-start.
pause
`);
fs.writeFileSync(path.join(winDir, '사용법_WINDOWS.txt'), `local-browser-search-mcp (Windows)

1. Node.js v20+ 설치: https://nodejs.org/
2. start-search-mcp.bat 더블클릭 실행.
3. 브라우저가 자동으로 열리며 대시보드가 표시됩니다.
4. 포트 기본 3847 (충돌 시 자동 증가).

CLI 옵션:
  --port 3848     포트 지정
  --no-open       브라우저 자동 열기 비활성
  --stdio         stdio 브리지 모드
`);

// Ubuntu launchers
const sh = `#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Please install Node.js v20+."
  exit 1
fi
node app.cjs "$@"
`;
fs.writeFileSync(path.join(linuxDir, 'start-search-mcp.sh'), sh);
try { fs.chmodSync(path.join(linuxDir, 'start-search-mcp.sh'), 0o755); } catch {}

const systemd = `#!/usr/bin/env bash
set -e
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE_DIR="$HOME/.config/systemd/user"
mkdir -p "$SERVICE_DIR"
cat > "$SERVICE_DIR/local-browser-search-mcp.service" <<EOF
[Unit]
Description=local-browser-search-mcp
After=network.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/env node $APP_DIR/app.cjs
Restart=on-failure

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable local-browser-search-mcp.service
echo "Installed. Start with: systemctl --user start local-browser-search-mcp.service"
`;
fs.writeFileSync(path.join(linuxDir, 'install-systemd.sh'), systemd);
try { fs.chmodSync(path.join(linuxDir, 'install-systemd.sh'), 0o755); } catch {}

fs.writeFileSync(path.join(linuxDir, '사용법_UBUNTU.txt'), `local-browser-search-mcp (Ubuntu)

1. Node.js v20+ 설치: sudo apt install nodejs npm
2. chmod +x start-search-mcp.sh && ./start-search-mcp.sh
3. 브라우저가 자동으로 열립니다 (headless 서버면 URL 수동 접속).

systemd 등록: ./install-systemd.sh

CLI 옵션:
  --port 3848
  --no-open
  --stdio
`);

// archives (best effort)
try {
  execSync(`cd "${path.join(release, 'windows')}" && zip -r ../local-browser-search-mcp-windows.zip local-browser-search-mcp-win`, { stdio: 'ignore' });
} catch {
  try {
    execSync(`powershell -Command "Compress-Archive -Path '${path.join(release, 'windows', 'local-browser-search-mcp-win')}' -DestinationPath '${path.join(release, 'local-browser-search-mcp-windows.zip')}' -Force"`, { stdio: 'ignore' });
  } catch {}
}
try {
  execSync(`cd "${path.join(release, 'ubuntu')}" && tar -czf ../local-browser-search-mcp-ubuntu.tar.gz local-browser-search-mcp-linux`, { stdio: 'ignore' });
} catch {}

console.log('Release build complete.');
console.log('Output:', release);