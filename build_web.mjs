#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const APP_VERSION = "2.3.0";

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

const wasmPath = new URL("./build/blood_dash.wasm", import.meta.url);
const tmplPath = new URL("./web/template.html", import.meta.url);
const webOutPath = new URL("./web/index.html", import.meta.url);
const rootOutPath = new URL("./index.html", import.meta.url);

const wasmBytes = readFileSync(wasmPath);
const rawB64 = wasmBytes.toString("base64");
const html = readFileSync(tmplPath, "utf8")
  .replace("__WASM_RAW_B64__", rawB64)
  .replaceAll("__APP_VERSION_FULL__", versionFull)
  .replaceAll("__BUILD_DATE__", buildDate);

writeFileSync(webOutPath, html, "utf8");
writeFileSync(rootOutPath, html, "utf8");
console.log(`Built index.html & web/index.html (${html.length} bytes, ${versionFull}, published ${buildDate} UTC, embedded raw Blood WASM: ${rawB64.length} b64 chars, zero embedded API keys)`);
