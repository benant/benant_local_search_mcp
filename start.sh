#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -f dist/app.cjs ]; then
  npm run build
fi
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Please install Node.js v20+."
  exit 1
fi
node dist/app.cjs "$@"
