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
const expected = ["ask-me", "code-review", "impl", "setup-agent-skills", "to-api", "to-prd"];

test("三个宿主指向同一个可独立安装的插件", () => {
  assert.equal(claude.source, plugin);
  assert.equal(claude.name, codex.name);
  const manifests = ["codex", "claude", "grok"].map(host => json(`${plugin}/.${host}-plugin/plugin.json`));
  for (const manifest of manifests) {
    assert.equal(manifest.name, codex.name);
    assert.equal(manifest.description, claude.description);
    assert.ok(manifest.version);
    assert.equal(manifest.version, manifests[0].version);
    assert.equal(manifest.skills ?? "./skills/", "./skills/");
  }
  assert.ok(!fs.existsSync(path.join(root, "skills")), "仓库只维护一份技能");
});

test("发行包与 README 只提供五个日常技能和一个初始化入口", () => {
  const entries = fs.readdirSync(path.join(root, plugin), { recursive: true })
    .filter(file => path.basename(file) === "SKILL.md").sort();
  assert.deepEqual(entries, expected.map(name => path.join("skills", name, "SKILL.md")));
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const published = Array.from(readme.matchAll(/\]\(plugins\/agent-skill-engineering\/skills\/([^/]+)\/SKILL\.md\)/g), m => m[1]);
  assert.deepEqual(published.sort(), expected);
  const cases = json("evals/skill-behavior/cases.json");
  assert.deepEqual([...new Set(cases.map(c => c.skill).filter(s => s !== "project-knowledge"))].sort(), expected);
});

test("所有入口、资源与内部链接都能从独立插件访问", () => {
  for (const name of expected) {
    const text = fs.readFileSync(path.join(skills, name, "SKILL.md"), "utf8");
    assert.equal(text.match(/^name: (.+)$/m)?.[1], name);
    assert.match(text, /^description: \S.+$/m);
    const ui = fs.readFileSync(path.join(skills, name, "agents/openai.yaml"), "utf8");
    assert.equal(/allow_implicit_invocation:\s*false/.test(ui), name === "setup-agent-skills", name);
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

test("技能只分发 Markdown、授权文件和宿主说明，项目指令可直接使用", () => {
  for (const file of fs.readdirSync(skills, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    assert.ok(file.name.endsWith(".md") || ["openai.yaml", "LICENSE"].includes(file.name), file.name);
  }
  const setup = fs.readFileSync(path.join(skills, "setup-agent-skills/SKILL.md"), "utf8");
  const blocks = setup.match(/<!-- project-knowledge:start -->[\s\S]*?<!-- project-knowledge:end -->/g);
  assert.equal(blocks?.length, 1);
  const [instructions] = blocks;
  for (const entry of ["docs/CONTEXT.md", "docs/CONTEXT-MAP.md", "docs/rules/"]) {
    assert.ok(instructions.includes(entry), entry);
  }
  assert.doesNotMatch(instructions, /<protocol|docs\/agents\/|\.mjs\b|\bnode\s/i);
  assert.match(instructions, /用户明确同意.*具体条款.*写入 RULE/);
  assert.match(instructions, /继续.*不算授权/);
});
