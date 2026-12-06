// スモークテスト：site/ を配信し、各ページを開いて ▶ を押し、
//  - ページエラー（未捕捉例外）が無いこと
//  - WASM が同梱されていれば、合成バックエンドが wasm になること
// を確認する。使い方: node scripts/smoke.mjs [chrome のパス]
import { createServer } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";

const root = new URL("../site/", import.meta.url).pathname;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  let file = join(root, p);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

async function hasWasm() {
  for (const d of await readdir(root, { recursive: true })) if (String(d).endsWith(".wasm")) return true;
  return false;
}
const expectWasm = await hasWasm();
console.log(`WASM in site: ${expectWasm}`);

const browser = await chromium.launch({
  executablePath: process.argv[2] || process.env.CHROME_PATH || "/usr/bin/google-chrome",
  args: ["--autoplay-policy=no-user-gesture-required", "--enable-unsafe-webgpu", "--use-angle=swiftshader"],
});
const pages = ["", "learn/", "spectrum/", "lissajous/", "chroma-clock/", "tonnetz/", "progression/", "pure-harmony/", "dj/"];
let failed = false;
for (const path of pages) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  const logs = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => logs.push(m.text()));
  await page.goto(`http://localhost:${port}/${path}`);
  await page.waitForTimeout(500);
  const play = page.locator(".hl-play");
  if (await play.count()) {
    await play.first().click();
    await page.waitForTimeout(2500);
  }
  const backend = logs.find((l) => l.startsWith("harmonia synth backend") || l.startsWith("WASM"));
  let ok = errors.length === 0;
  if (path && expectWasm && !(backend ?? "").includes("wasm")) ok = false;
  console.log(`${ok ? "OK  " : "FAIL"} /${path}  ${backend ?? ""} ${errors.join(" | ")}`);
  if (!ok) {
    failed = true;
    console.log(logs.slice(-10).join("\n"));
  }
  await page.close();
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
