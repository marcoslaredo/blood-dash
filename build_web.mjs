#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const APP_VERSION = "2.4.0";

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

const versionFull = `v${APP_VERSION} - ${getGitHash()}`;
const buildDate = getUtcBuildDate();

const entryPath = fileURLToPath(new URL("./src/engine/index.ts", import.meta.url));
const tmplPath = new URL("./web/template.html", import.meta.url);
const webOutPath = new URL("./web/index.html", import.meta.url);
const rootOutPath = new URL("./index.html", import.meta.url);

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
  .replaceAll("__BUILD_DATE__", buildDate);

if (/AIzaSy/.test(html)) {
  throw new Error("Security check failed: AIzaSy API key detected in built HTML");
}

writeFileSync(webOutPath, html, "utf8");
writeFileSync(rootOutPath, html, "utf8");
console.log(
  `Built index.html & web/index.html (${html.length} bytes, ${versionFull}, published ${buildDate} UTC, TS engine bundle: ${engineJs.length} bytes, zero embedded API keys)`
);
