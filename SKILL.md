---
name: benant-local-search-mcp
version: 1.6.0
description: >
  Local, API-key-free web search MCP server using the system Chrome/Edge browser.
  Provides web_search and fetch_page tools via Streamable HTTP (/mcp) or stdio.
  Use when you need web search or page content extraction without paid search APIs.
  If MCP tools do not respond or the server is not running, follow the
  troubleshooting steps in this skill: start the server with `benant_local_search_mcp`,
  or install it if the command is missing.
---

# benant-local-search-mcp

로컬 브라우저(Chrome/Edge)를 재사용해 **API 키 없이** 웹 검색과 본문 추출을 제공하는 MCP 서버입니다.

## 문제 해결 — MCP 응답이 없거나 서버가 실행되지 않을 때 (자동 복구)

MCP 도구(`web_search`, `fetch_page`) 호출이 실패하거나 응답이 없으면 아래 순서로 **에이전트가 직접** 복구를 시도하세요:

1. 서버 상태 확인: `GET http://127.0.0.1:3847/api/status` (설정에서 포트를 변경했다면 해당 포트)
2. 응답이 없으면 서버를 시작:
   ```sh
   benant_local_search_mcp            # 백그라운드 데몬으로 기동, 이미 실행 중이면 재사용
   ```
   - 별칭 `benant-local-search-mcp`도 동일하게 동작합니다.
   - 브라우저 자동 오픈을 원치 않으면 `benant_local_search_mcp --no-open`
3. `command not found` 등 명령어가 없으면 → 프로그램이 미설치이므로 아래 **"프로그램 미설치 시 설치 안내"** 를 사용자에게 보여주거나 직접 설치를 진행하세요.
4. 기동 후 몇 초 대기한 뒤 `/api/status`로 재확인 → 정상이면 MCP 도구 호출을 재시도하세요.
5. 그래도 실패하면 사용자에게 대시보드 `http://127.0.0.1:<port>/`의 로그 뷰어 확인을 안내하세요.

### 서버 제어 명령어
- `benant_local_search_mcp` — 서버 시작(백그라운드, 이미 실행 중이면 상태만 출력)
- `benant_local_search_mcp stop` — 실행 중인 서버 중지
- `benant_local_search_mcp update` — git 저장소 설치를 최신으로 갱신(pull + build + 서버 재시작). `update --check`는 확인만 수행
- `benant_local_search_mcp cache` — 캐시 상태 표시. `cache 1000`으로 최대 캐시 항목 수 설정(기본 500), `cache --ttl 1d`로 캐시 기간 설정(기본 10분, m/h/d/w 단위, 대시보드에서도 설정 가능), `cache --clear`로 비움
- `benant_local_search_mcp --port 3848` — 포트 지정(이 경우 MCP 설정의 URL 포트도 함께 변경)
- `benant_local_search_mcp --stdio` — stdio 모드(전경 실행)
- `benant_local_search_mcp --version` / `-v` — 버전 확인
- `benant_local_search_mcp --help` — 도움말

주의: Chrome 또는 Edge가 시스템에 설치되어 있어야 검색이 동작합니다. 서버는 떠 있지만 검색이 실패하면 브라우저 설치 여부를 확인하세요.

## 프로그램 미설치 시 설치 안내

`benant_local_search_mcp` 명령이 존재하지 않으면 아래 방법을 안내/실행하세요:

1. 요구사항: Node.js v20+, 시스템에 Chrome 또는 Edge 설치
2. 소스에서 설치(권장):
   ```sh
   git clone https://github.com/benant/benant_local_search_mcp.git
   cd benant_local_search_mcp
   npm install && npm run build
   npm link            # 또는: npm install -g .
   ```
   이후 어디서든 `benant_local_search_mcp` 실행 가능. 저장소 안에서만 쓸 경우 `npm start`로도 실행할 수 있습니다.
3. 빌드 없이 사용: GitHub Releases에서 배포본을 받아 Windows는 `start-search-mcp.bat`, Ubuntu는 `./start-search-mcp.sh` 실행

## MCP 연결

- OpenCode (`opencode.json`):
  ```jsonc
  {
    "$schema": "https://opencode.ai/config.json",
    "mcp": {
      "servers": {
        "benant-local-search": {
          "type": "remote",
          "url": "http://127.0.0.1:3847/mcp",
          "oauth": false,
          "disabled": false
        }
      }
    }
  }
  ```
- Cursor/Claude Desktop (`mcp.json`): `{ "mcpServers": { "benant-local-search": { "url": "http://127.0.0.1:3847/mcp" } } }`
- Stdio: `{ "mcpServers": { "benant-local-search": { "command": "benant_local_search_mcp", "args": ["--stdio"] } } }`

## 도구

- `web_search`: query (필수), limit (1-10, 기본 5), engine (auto|duckduckgo|bing|google), fetchContent (boolean)
  - DuckDuckGo → Bing → Google 폴백 체인. fetchContent=true 시 상위 3개 본문 병렬 추출.
- `fetch_page`: url (필수), maxLength (기본 8000). 광고/메뉴 제거 후 Markdown 반환.

## 사용 팁

- 서버가 실행 중인지 확인: `GET http://127.0.0.1:<port>/api/status`
- 대시보드: `http://127.0.0.1:<port>/` (연결 설정 복사, 라이브 검색 테스트, 로그 뷰어)
- Google 검색은 15~60초 랜덤 간격으로 제한되어 차단을 방지합니다.
- 캐시 TTL 5~10분.
