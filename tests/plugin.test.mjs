import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const json = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const [codex] = json(".agents/plugins/marketplace.json").plugins;
const [claude] = json(".claude-plugin/marketplace.json").plugins;
const plugin = codex.source.path;
const skills = path.join(root, plugin, "skills");

test("三个宿主指向同一个可独立安装的插件", () => {
  assert.equal(claude.source, plugin);
  assert.equal(claude.name, codex.name);
  const manifests = ["codex", "claude", "grok"].map(host => json(`${plugin}/.${host}-plugin/plugin.json`));
  for (const manifest of manifests) {
    assert.equal(manifest.name, codex.name);
    assert.ok(manifest.version);
    assert.equal(manifest.version, manifests[0].version);
    assert.equal(manifest.skills ?? "./skills/", "./skills/");
  }
  assert.ok(!fs.existsSync(path.join(root, "skills")), "仓库只维护一份技能");
});

test("所有入口、资源与内部链接都能从独立插件访问", () => {
  const names = fs.readdirSync(skills, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort();
  assert.deepEqual(names, [
    "ask-me", "atomic-commit", "code-review", "codebase-design", "diagnosing-bugs", "impl",
    "improve-codebase-architecture", "setup-agent-skills", "to-api", "to-prd", "to-task", "wayfinder",
  ]);
  for (const name of names) {
    const text = fs.readFileSync(path.join(skills, name, "SKILL.md"), "utf8");
    assert.equal(text.match(/^name: (.+)$/m)?.[1], name);
    assert.match(text, /^description: \S.+$/m);
    assert.ok(fs.existsSync(path.join(skills, name, "agents/openai.yaml")), name);
  }
  for (const file of fs.readdirSync(skills, { recursive: true })) {
    const full = path.join(skills, file);
    assert.ok(!fs.lstatSync(full).isSymbolicLink(), file);
    if (!file.endsWith(".md")) continue;
    const content = fs.readFileSync(full, "utf8").replace(/^```[^]*?^```/gm, "");
    for (const [, ref] of content.matchAll(/\]\((\.\.?\/[^)#]+)\)/g)) {
      const dest = path.resolve(path.dirname(full), ref);
      assert.ok(dest.startsWith(skills + path.sep) && fs.existsSync(dest), `${file} → ${ref}`);
    }
  }
});
