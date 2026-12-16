import assert from "node:assert/strict";
import { execSync } from "node:child_process";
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
const expected = ["blast-radius", "code-review", "design", "impl", "setup-agent-skills", "setup-verification", "sharpen", "teach", "why"];

const manual = new Set(["setup-agent-skills", "setup-verification"]);

test("Codex 只在新建、清空或压缩会话时提示七个日常技能", () => {
  const manifest = json(`${plugin}/.codex-plugin/plugin.json`);
  const { hooks } = json(path.join(plugin, manifest.hooks));
  assert.deepEqual(Object.keys(hooks), ["SessionStart"]);
  assert.equal(hooks.SessionStart.length, 1);
  const [group] = hooks.SessionStart;
  const matches = new RegExp(group.matcher);
  const sources = ["startup", "resume", "clear", "compact", "fork"];
  assert.deepEqual(sources.filter(source => matches.test(source)), ["startup", "clear", "compact"]);
  assert.equal(group.hooks.length, 1);
  const [handler] = group.hooks;
  assert.equal(handler.type, "command");
  const output = execSync(handler.command, {
    cwd: root,
    env: { ...process.env, PLUGIN_ROOT: path.resolve(root, plugin) },
    encoding: "utf8",
  });
  const lines = expected.filter(name => !manual.has(name)).map(name => {
    const file = fs.readFileSync(path.join(skills, name, "SKILL.md"), "utf8");
    return name + ": " + file.match(/^description: (.+)$/m)[1];
  });
  assert.equal(output, lines.join("\n") + "\n");
});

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
  const { shortDescription, longDescription } = manifests[0].interface;
  assert.equal(shortDescription, `${expected.length - manual.size} 个日常技能 + ${manual.size} 个项目工具`);
  assert.equal(longDescription, manifests[0].description);
  assert.ok(fs.readFileSync(path.join(root, "README.md"), "utf8").includes(shortDescription));
  assert.ok(!fs.existsSync(path.join(root, "skills")), "仓库只维护一份技能");
});

test("发行包与 README 只提供七个日常技能和两个项目工具", () => {
  const entries = fs.readdirSync(path.join(root, plugin), { recursive: true })
    .filter(file => path.basename(file) === "SKILL.md").sort();
  assert.deepEqual(entries, expected.map(name => path.join("skills", name, "SKILL.md")));
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const published = Array.from(readme.matchAll(/\]\(plugins\/agent-skill-engineering\/skills\/([^/]+)\/SKILL\.md\)/g), m => m[1]);
  assert.deepEqual(published.sort(), expected);
  const cases = json("evals/skill-behavior/cases.json");
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length, "样例 ID 不可重复");
  assert.deepEqual([...new Set(cases.map(c => c.skill).filter(s => s !== "project-knowledge"))].sort(), expected);
});

test("所有入口、资源与内部链接都能从独立插件访问", () => {
  for (const name of expected) {
    const text = fs.readFileSync(path.join(skills, name, "SKILL.md"), "utf8");
    assert.equal(text.match(/^name: (.+)$/m)?.[1], name);
    assert.match(text, /^description: \S.+$/m);
    const ui = fs.readFileSync(path.join(skills, name, "agents/openai.yaml"), "utf8");
    const prompt = ui.match(/^  default_prompt: (.+)$/m)?.[1];
    if (prompt) assert.ok(prompt.includes(`$${name}`), name);
    assert.equal(/allow_implicit_invocation:\s*false/.test(ui), manual.has(name), name);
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

test("设计技能随安装包提供两份模板，其他技能仍只分发文档与宿主说明", () => {
  const design = path.join(skills, "design");
  const guide = fs.readFileSync(path.join(design, "SKILL.md"), "utf8");
  for (const name of ["方案.html", "API清单.md"]) {
    assert.ok(guide.includes(`(./templates/${name})`));
    assert.ok(fs.statSync(path.join(design, "templates", name)).size > 0);
  }
  for (const file of fs.readdirSync(skills, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    if (path.join(file.parentPath ?? file.path, file.name) === path.join(design, "templates", "方案.html")) continue;
    assert.ok(file.name.endsWith(".md") || ["openai.yaml", "LICENSE"].includes(file.name), file.name);
  }
});

test("项目指令可直接使用", () => {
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
