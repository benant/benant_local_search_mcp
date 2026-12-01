---
name: local-browser-search-mcp
version: 1.0.0
description: >
  Local, API-key-free web search MCP server using the system Chrome/Edge browser.
  Provides web_search and fetch_page tools via Streamable HTTP (/mcp) or stdio.
  Use when you need web search or page content extraction without paid search APIs.
---

# local-browser-search-mcp

로컬 브라우저(Chrome/Edge)를 재사용해 **API 키 없이** 웹 검색과 본문 추출을 제공하는 MCP 서버입니다.

## 설치/실행

1. Node.js v20+ 설치
2. 프로젝트 루트에서:
   ```sh
   npm install
   npm run build
   npm start          # 기본 포트 3847, 브라우저 자동 오픈
   ```
   또는 배포본: `release/windows/.../start-search-mcp.bat`, `release/ubuntu/.../start-search-mcp.sh`

CLI 옵션: `--port <n>`, `--no-open`, `--stdio`

## MCP 연결

- OpenCode (`opencode.json`):
  ```json
  {
    "$schema": "https://opencode.ai/config.json",
    "mcp": {
      "local-browser-search": {
        "type": "remote",
        "url": "http://127.0.0.1:3847/mcp",
        "enabled": true
      }
    }
  }
  ```
- Cursor/Claude Desktop (`mcp.json`): `{ "mcpServers": { "local-browser-search": { "url": "http://127.0.0.1:3847/mcp" } } }`
- Stdio: `{ "mcpServers": { "local-browser-search": { "command": "node", "args": ["dist/app.cjs", "--stdio"] } } }`

## 도구

- `web_search`: query (필수), limit (1-10, 기본 5), engine (auto|duckduckgo|bing|google), fetchContent (boolean)
  - DuckDuckGo → Bing → Google 폴백 체인. fetchContent=true 시 상위 3개 본문 병렬 추출.
- `fetch_page`: url (필수), maxLength (기본 8000). 광고/메뉴 제거 후 Markdown 반환.

## 사용 팁

- 서버가 실행 중인지 확인: `GET http://127.0.0.1:<port>/api/status`
- 대시보드: `http://127.0.0.1:<port>/` (연결 설정 복사, 라이브 검색 테스트, 로그 뷰어)
- Google 검색은 15~60초 랜덤 간격으로 제한되어 차단을 방지합니다.
- 캐시 TTL 5~10분.
EOF