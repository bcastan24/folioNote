import fs from "node:fs";
import path from "node:path";

const src = path.resolve("crates/ink-engine/target/wasm32-unknown-unknown/release/ink_engine.wasm");
const destDir = path.resolve("public/wasm");
const dest = path.join(destDir, "ink_engine.wasm");

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log(`Copied ${src} -> ${dest} (${fs.statSync(dest).size} bytes)`);
