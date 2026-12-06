#!/usr/bin/env node
// アプリを 1 ファイルの HTML にまとめる（Claude のアーティファクトとして公開するため）。
//
//   node scripts/build-artifact.mjs <app-id>        例: node scripts/build-artifact.mjs dj
//   → artifacts/dist/<app-id>.html
//
// - JS は 1 つのモジュールにまとめて <script type="module"> に埋め込む
// - CSS は <style> に埋め込む
// - AudioWorklet（*.worklet）と WASM などの資産は data: URL にして埋め込む
//   （packages/audio の engine.ts が data: URL を Blob URL / バイト列に変換して読む）
// - WASM は scripts/build-wasm.sh で packages/audio/src/wasm/ に置いてあれば含まれる。無ければ JS 合成で動く
import { build } from "vite";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const app = process.argv[2];
if (!app) {
  console.error("usage: node scripts/build-artifact.mjs <app-id>");
  process.exit(1);
}
const root = new URL("..", import.meta.url).pathname;
const appDir = join(root, "apps", app);
const tmp = join(root, "artifacts", ".build", app);
rmSync(tmp, { recursive: true, force: true });

await build({
  root: appDir,
  configFile: false,
  base: "./",
  logLevel: "warn",
  build: {
    outDir: tmp,
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});

const MIME = { ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const assetsDir = join(tmp, "assets");
const files = readdirSync(assetsDir);
let html = readFileSync(join(tmp, "index.html"), "utf8");

// エントリ以外の資産（worklet・wasm など）→ data: URL
const entryMatch = /<script type="module"[^>]*src="\.\/assets\/([^"]+)"[^>]*><\/script>/.exec(html);
if (!entryMatch) throw new Error("entry script not found");
const entry = entryMatch[1];
let js = readFileSync(join(assetsDir, entry), "utf8");
for (const f of files) {
  if (f === entry || f.endsWith(".css")) continue;
  const data = readFileSync(join(assetsDir, f)).toString("base64");
  const url = `data:${MIME[extname(f)] ?? "application/octet-stream"};base64,${data}`;
  // 参照のされ方（"./assets/x" / "/assets/x" / "x" + import.meta.url）をすべて置き換える
  const before = js.length;
  for (const q of ['"', "'", "`"]) {
    for (const p of ["./assets/", "/assets/", "assets/", ""]) js = js.split(`${q}${p}${f}${q}`).join(JSON.stringify(url));
  }
  console.log(`inlined ${f} (${(data.length / 1024).toFixed(0)} KB base64)${js.length === before ? "  ※参照が見つかりません" : ""}`);
}
const safeJs = js.replace(/<\/script/gi, "<\\/script");
html = html.replace(entryMatch[0], () => `<script type="module">\n${safeJs}\n</script>`);
// CSS
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/([^"]+)"[^>]*>/g, (_m, f) => `<style>\n${readFileSync(join(assetsDir, f), "utf8")}\n</style>`);
if (/src="\.\/assets\/|href="\.\/assets\//.test(html)) throw new Error("外部ファイルへの参照が残っています");

const outDir = join(root, "artifacts", "dist");
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `${app}.html`);
writeFileSync(out, html);
rmSync(join(root, "artifacts", ".build"), { recursive: true, force: true });
console.log(`→ ${out}  (${(html.length / 1024).toFixed(0)} KB)`);
