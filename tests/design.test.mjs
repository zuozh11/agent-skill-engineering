import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const skill = fileURLToPath(new URL("../plugins/agent-skill-engineering/skills/design/", import.meta.url));
const example = fs.readFileSync(path.join(skill, "templates/方案.mdx"), "utf8");
function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "design "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [path.join(skill, "scripts/render.mjs"), ...args], {
      cwd: dir,
      encoding: "utf8",
    });
  return {
    run,
    render(source, ...args) {
      fs.writeFileSync(path.join(dir, "input.mdx"), source);
      const result = run("input.mdx", dir, ...args);
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim().split("\n");
    },
  };
}

test("离线方案与下载清单同源，提取后重出不覆盖原稿", (t) => {
  const { run, render } = workspace(t);
  const source = example + "\n" + example.slice(example.indexOf("<Api ")).replace("PATCH", "GET");
  const [html, api] = render(source);
  const page = fs.readFileSync(html, "utf8");
  const list = fs.readFileSync(api, "utf8");
  assert.ok(page.includes('download="' + path.basename(api) + '"'));
  assert.equal(Buffer.from(page.match(/;base64,([^"]+)/)[1], "base64").toString(), list);
  assert.match(page, /02　保存偏好/);
  assert.match(list, /## 02　保存偏好/);
  assert.match(page, /href="#feature-1"/);
  assert.doesNotMatch(page, /undefined|\{\{/);
  const recovered = run("--extract", html).stdout;
  assert.equal(recovered, source);
  const [next] = render(recovered.replace("关闭开关", "切换开关"));
  assert.match(next, /-2-方案.html$/);
  assert.equal(fs.readFileSync(html, "utf8"), page);
});

test("按需只出需求或清单，拒绝悬空引用和可执行表达式", (t) => {
  const { render } = workspace(t);
  const [business, tech] = example.split("<Technical />");
  const files = render(business);
  assert.equal(files.length, 1);
  assert.doesNotMatch(fs.readFileSync(files[0], "utf8"), /id="tech"|download=|id="technical"/);
  const api = render("# 接口\n\n" + tech.slice(tech.indexOf("<Interfaces />")), "--api-only");
  assert.equal(api.length, 1);
  assert.match(api[0], /API清单.md$/);
  assert.throws(() => render(business.replace('role="用户"', 'role="未知"')), /未定义/);
  assert.throws(() => render(business + "\n{1+1}\n"), /反引号/);
});
