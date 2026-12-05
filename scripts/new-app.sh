#!/usr/bin/env bash
# 使い方: scripts/new-app.sh <id> "<タイトル>"
set -euo pipefail
id="$1"; title="$2"
dir="apps/$id"
mkdir -p "$dir/src"
cat > "$dir/package.json" <<JSON
{
  "name": "@harmonia/$id",
  "private": true,
  "type": "module",
  "scripts": { "dev": "vite", "build": "vite build", "typecheck": "tsc -p ." },
  "dependencies": {
    "@harmonia/theory": "workspace:*",
    "@harmonia/audio": "workspace:*",
    "@harmonia/ui": "workspace:*"
  }
}
JSON
cat > "$dir/tsconfig.json" <<JSON
{ "extends": "../../tsconfig.base.json", "compilerOptions": { "types": ["vite/client"] }, "include": ["src", "vite.config.ts"] }
JSON
cat > "$dir/vite.config.ts" <<TS
import { defineConfig } from "vite";
export default defineConfig({ base: "./", build: { target: "es2022" } });
TS
cat > "$dir/index.html" <<HTML
<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>$title — harmonia-lab</title>
</head>
<body>
<script type="module" src="./src/main.ts"></script>
</body>
</html>
HTML
[ -f "$dir/src/main.ts" ] || echo 'export {};' > "$dir/src/main.ts"
echo "created $dir"
