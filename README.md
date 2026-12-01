# local-browser-search-mcp

로컬 브라우저(Chrome/Edge)를 재사용해 **API 키 없이** 웹 검색과 본문 추출을 제공하는 MCP(Model Context Protocol) 서버입니다.

- Streamable HTTP MCP (`/mcp`) + stdio 브리지 동시 지원
- DuckDuckGo → Bing → Google 폴백 체인
- Readability + Turndown으로 깔끔한 Markdown 본문 추출
- 로컬 대시보드 UI (연결 설정 복사, 라이브 검색 테스트, 실시간 로그)
- Windows / Ubuntu 지원

## 요구사항

- Node.js v20 이상
- 시스템에 Chrome 또는 Edge 설치 (headless 실행 가능, 브라우저 바이너리 내장하지 않음)

## 설치

```sh
npm install -g benant_local_search_mcp
```

또는 소스에서:

```sh
git clone https://github.com/benant/benant_local_search_mcp.git
cd benant_local_search_mcp
npm install
npm run build
```

## 실행

```sh
benant_local_search_mcp            # 기본 포트 3847, 브라우저 자동 오픈
benant_local_search_mcp --no-open  # 브라우저 오픈 없이 (headless/서버)
benant_local_search_mcp --port 3848
benant_local_search_mcp --stdio     # stdio MCP 브리지
benant_local_search_mcp stop       # 실행 중인 서버 중지
benant_local_search_mcp --help
```

대시보드: `http://127.0.0.1:<port>/`  
MCP 엔드포인트: `http://127.0.0.1:<port>/mcp`

## MCP 클라이언트 연결

OpenCode (`opencode.json`):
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

Cursor / Claude Desktop (`mcp.json`):
```json
{
  "mcpServers": {
    "local-browser-search": {
      "url": "http://127.0.0.1:3847/mcp"
    }
  }
}
```

Stdio:
```json
{
  "mcpServers": {
    "local-browser-search": {
      "command": "benant_local_search_mcp",
      "args": ["--stdio"]
    }
  }
}
```

## MCP 도구

- `web_search`: `query` (필수), `limit` (1-10, 기본 5), `engine` (auto|duckduckgo|bing|google), `fetchContent` (boolean)
- `fetch_page`: `url` (필수), `maxLength` (기본 8000)

## 개발

```sh
npm run build          # tsup -> dist/app.cjs
npm run build:release  # Windows/Ubuntu 배포본 생성 (release/)
npm test               # 단위 + E2E 테스트
npm run typecheck      # tsc --noEmit
```

## 라이선스

ISC
EOF