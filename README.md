# benant-local-search-mcp

> **Notice:** This tool is intended for **personal, low-volume use only**.
> It scrapes public search engines (DuckDuckGo, Bing, Google) without their official APIs,
> which may conflict with their Terms of Service. Do not use it for bulk data collection,
> commercial redistribution, or any purpose that violates applicable laws or site policies.
> Respect robots.txt and each provider's terms. Use responsibly.

A local, API-key-free web search MCP (Model Context Protocol) server that reuses the system browser (Chrome/Edge).

- Streamable HTTP MCP (`/mcp`) + stdio bridge
- DuckDuckGo → Bing → Google fallback chain
- Clean Markdown extraction via Readability + Turndown
- Local dashboard UI (copy-ready agent configs, live search test, real-time logs)
- Windows / Ubuntu / headless server support

## Requirements

- Node.js v20 or later
- Google Chrome or Microsoft Edge installed on the system (headless-capable; no bundled browser binaries)

## Installation

### From source (recommended)

```sh
git clone https://github.com/benant/benant_local_search_mcp.git
cd benant_local_search_mcp
npm install
npm run build
```

### Optional: global CLI command

```sh
# Development (symlink, reflects source changes)
npm link

# Or install a copy globally
npm install -g .
```

After that you can run `benant_local_search_mcp` from anywhere.

## Troubleshooting

If the MCP tools do not respond or the server is not running:

1. Check server status: `GET http://127.0.0.1:3847/api/status`
2. Start the server (daemon):
   ```sh
   benant_local_search_mcp            # or benant-local-search-mcp
   ```
   If you get `command not found`, see the **Installation** section.
3. If the server is running but search fails, ensure **Google Chrome** or **Microsoft Edge** is installed.

### From release bundle (no build needed)

Download the release archive from the GitHub Releases page, then:

- Windows: run `start-search-mcp.bat`
- Ubuntu: `chmod +x start-search-mcp.sh && ./start-search-mcp.sh`

## Usage

```sh
benant_local_search_mcp            # default port 3847, opens browser
benant_local_search_mcp --no-open  # no browser (headless/server)
benant_local_search_mcp --port 3848
benant_local_search_mcp --stdio    # stdio MCP bridge
benant_local_search_mcp stop       # stop running server
benant_local_search_mcp update            # git pull + rebuild + restart (git installs)
benant_local_search_mcp update --check    # check only, no changes
benant_local_search_mcp cache             # cache status (size, hit rate, lifetime)
benant_local_search_mcp cache 1000        # set max cache entries (default 500)
benant_local_search_mcp cache --ttl 1d    # set cache lifetime (10m/1h/1d/1w presets in dashboard)
benant_local_search_mcp cache --clear     # clear the cache
benant_local_search_mcp --version  # show version
benant_local_search_mcp --help
```

Dashboard: `http://127.0.0.1:<port>/`  
MCP endpoint: `http://127.0.0.1:<port>/mcp`

## MCP client configuration

OpenCode (`opencode.json`):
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
Cursor / Claude Desktop (`mcp.json`):
```json
{
  "mcpServers": {
    "benant-local-search": {
      "url": "http://127.0.0.1:3847/mcp"
    }
  }
}
```
Stdio:
```json
{
  "mcpServers": {
    "benant-local-search": {
      "command": "benant_local_search_mcp",
      "args": ["--stdio"]
    }
  }
}
```

## MCP tools

- `web_search`: `query` (required), `limit` (1-10, default 5), `engine` (auto|duckduckgo|bing|google), `fetchContent` (boolean)
- `fetch_page`: `url` (required), `maxLength` (default 8000)

## Development

```sh
npm run build          # tsup -> dist/app.cjs
npm run build:release  # Windows/Ubuntu release bundles (release/)
npm test               # unit + e2e tests
npm run typecheck      # tsc --noEmit
```

## License

MIT
EOF