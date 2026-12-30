#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
PORT=8080
URL="http://localhost:${PORT}/index.html"
echo "Starting XAT 2027 Mock Portal at ${URL} (Press Ctrl+C to stop)..."
if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "$URL") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "$URL") &
fi
exec python3 -m http.server "$PORT" --bind 127.0.0.1
