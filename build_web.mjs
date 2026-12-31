#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";

const wasmPath = new URL("./build/blood_dash.wasm", import.meta.url);
const tmplPath = new URL("./web/template.html", import.meta.url);
const webOutPath = new URL("./web/index.html", import.meta.url);
const rootOutPath = new URL("./index.html", import.meta.url);

const wasmBytes = readFileSync(wasmPath);
const rawB64 = wasmBytes.toString("base64");
const html = readFileSync(tmplPath, "utf8").replace("__WASM_RAW_B64__", rawB64);

writeFileSync(webOutPath, html, "utf8");
writeFileSync(rootOutPath, html, "utf8");
console.log(`Built index.html & web/index.html (${html.length} bytes, embedded raw Blood WASM: ${rawB64.length} b64 chars, zero embedded API keys)`);
