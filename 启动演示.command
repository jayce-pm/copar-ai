#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null || ! node -e "process.exit(Number(process.versions.node.split('.')[0])<22?1:0)"; then
 echo "请先安装 Node.js 22 或更新版本"
 exit 1
fi
export PORT=4317
if ! curl -fsS --max-time 2 http://127.0.0.1:4317/api/info 2>/dev/null | grep -q '"demo":true'; then
 node demo.mjs &
 DEMO_PID=$!
 trap 'kill "$DEMO_PID" 2>/dev/null || true' EXIT
 sleep 1
 kill -0 "$DEMO_PID"
 open http://127.0.0.1:4317
 wait "$DEMO_PID"
else
 open http://127.0.0.1:4317
fi
