// 各アプリの dist を site/ にまとめる（GitHub Pages 用）
// apps/home は site/ 直下、その他は site/<app>/ に配置する。
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const site = join(root, "site");
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

for (const app of readdirSync(join(root, "apps"))) {
  const dist = join(root, "apps", app, "dist");
  if (!existsSync(dist)) continue;
  const dest = app === "home" ? site : join(site, app);
  cpSync(dist, dest, { recursive: true });
  console.log(`assembled ${app} -> ${dest}`);
}
writeFileSync(join(site, ".nojekyll"), "");
