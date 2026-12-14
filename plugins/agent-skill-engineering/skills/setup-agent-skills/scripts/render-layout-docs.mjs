#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [layout, dest, ...extra] = process.argv.slice(2);
if (!["single", "multiple"].includes(layout) || !dest || extra.length) {
  console.error("用法：node render-layout-docs.mjs <single|multiple> <候选目录>");
  process.exit(1);
}

const source = fileURLToPath(new URL("../", import.meta.url));
const template = fs.readFileSync(path.join(source, "context-format.md"), "utf8");
const section = /<!-- layout:(single|multiple):start -->\n([\s\S]*?)<!-- layout:\1:end -->\n/g;
const text = template.replaceAll("\r\n", "\n").replace(section, (_, mode, body) => mode === layout ? body : "");
if (text.includes("<!-- layout:")) throw new Error("context-format.md 布局标记不完整");

fs.mkdirSync(dest, { recursive: true });
fs.writeFileSync(path.join(dest, "context-format.md"), text);
for (const file of ["rules-format.md", "scripts/project-knowledge.mjs"]) {
  fs.copyFileSync(path.join(source, file), path.join(dest, path.basename(file)));
}
