#!/usr/bin/env node
import { execSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const APP_VERSION = pkg.version || "2.4.0";

function getGitHash() {
  try {
    const h = execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return h || "dev";
  } catch {
    return "dev";
  }
}

function getUtcBuildDate() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} - ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

const gitCommit = getGitHash();
const versionFull = `v${APP_VERSION} - ${gitCommit}`;
const buildDate = getUtcBuildDate();
const builtAt = new Date().toISOString();
const versionJson = JSON.stringify({ version: APP_VERSION, commit: gitCommit, builtAt }, null, 2) + "\n";

const entryPath = fileURLToPath(new URL("./src/engine/index.ts", import.meta.url));
const tmplPath = new URL("./web/template.html", import.meta.url);
const webOutPath = new URL("./web/index.html", import.meta.url);
const rootOutPath = new URL("./index.html", import.meta.url);
const webVersionPath = new URL("./web/version.json", import.meta.url);
const rootVersionPath = new URL("./version.json", import.meta.url);

const bundled = await build({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "RuneDashEngine",
  target: "es2022",
  minify: true,
});

const engineJs = bundled.outputFiles[0].text.trim();
const tmpl = readFileSync(tmplPath, "utf8");
if (!tmpl.includes("/* __TS_ENGINE_BUNDLE__ */")) {
  throw new Error("Missing /* __TS_ENGINE_BUNDLE__ */ placeholder in web/template.html");
}

const html = tmpl
  .replace("/* __TS_ENGINE_BUNDLE__ */", () => engineJs)
  .replaceAll("__APP_VERSION_FULL__", versionFull)
  .replaceAll("__APP_SEMVER__", APP_VERSION)
  .replaceAll("__APP_COMMIT__", gitCommit)
  .replaceAll("__BUILD_DATE__", buildDate);

if (/AIzaSy/.test(html)) {
  throw new Error("Security check failed: AIzaSy API key detected in built HTML");
}

writeFileSync(webOutPath, html, "utf8");
writeFileSync(rootOutPath, html, "utf8");
writeFileSync(webVersionPath, versionJson, "utf8");
writeFileSync(rootVersionPath, versionJson, "utf8");
const publicSkinsSrc = fileURLToPath(new URL("./public/skins", import.meta.url));
const webSkinsDst = fileURLToPath(new URL("./web/public/skins", import.meta.url));
if (existsSync(publicSkinsSrc)) {
  cpSync(publicSkinsSrc, webSkinsDst, { recursive: true, force: true, filter: (p) => !p.endsWith(".jpeg") });
}
console.log(
  `Built index.html, web/index.html & version.json (${html.length} bytes, ${versionFull}, published ${buildDate} UTC, TS engine bundle: ${engineJs.length} bytes, zero embedded API keys)`
);
