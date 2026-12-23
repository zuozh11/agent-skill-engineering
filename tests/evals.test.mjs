import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const prepare = fileURLToPath(new URL("../evals/skill-behavior/prepare.mjs", import.meta.url));
const read = file => fs.readFileSync(file, "utf8");
const git = (run, ...args) => execFileSync("git", args, { cwd: run.workspace, encoding: "utf8" });

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ase-test-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [prepare, ...args], {
    env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp },
    stdio: "pipe",
  }));
  return { tmp, run };
}

test("点名执行保留独立技能路径、项目知识和初始化迁移输入", t => {
  const { run } = fixture(t);
  const named = run("repair-complete");
  assert.ok(read(named.taskFile).includes(path.join(named.skills, "deliver", "SKILL.md")));
  assert.match(read(named.taskFile), /\$deliver/);
  const knowledge = run("rule-covered");
  assert.match(read(path.join(knowledge.workspace, "AGENTS.md")), /docs\/rules\//);
  assert.doesNotMatch(read(knowledge.taskFile), /SKILL\.md/);
  const setup = run("setup-repeat");
  assert.doesNotMatch(read(path.join(setup.workspace, "AGENTS.md")), /docs\/rules\//);
  assert.ok(fs.existsSync(path.join(setup.workspace, ".codex/hooks.json")));
});

test("方案重出样例保留历史文档并携带 MDX 源稿与离线编译器", t => {
  const { run } = fixture(t);
  const operations = read(run("walkthrough-operations", "--natural").taskFile);
  assert.match(operations, /确认入库/);
  assert.doesNotMatch(operations, /\$walkthrough|SKILL\.md/);
  const sample = run("walkthrough-reissue", "--natural");
  assert.match(read(sample.taskFile), /重新出一版/);
  assert.doesNotMatch(read(sample.taskFile), /\$walkthrough/);
  assert.match(read(path.join(sample.workspace, "docs/scratch/01-结算金额/2025-01-01-结算金额-方案.html")), /原价结算/);
  assert.ok(fs.existsSync(path.join(sample.skills, "walkthrough", "SOFTWARE.md")));
  for (const file of ["PROTOTYPE.md", "templates/原型.html", "templates/引导.html", "templates/引导.json", "templates/方案.mdx", "scripts/render.mjs", "scripts/parser.mjs"]) {
    assert.ok(fs.existsSync(path.join(sample.skills, "walkthrough", file)));
  }
  assert.equal(git(sample, "status", "--porcelain"), "");
});

test("自然语言请求保留溯源范围，隐藏技能入口与评分信息", t => {
  const { run } = fixture(t);
  const history = run("why-history", "--natural");
  assert.match(read(history.taskFile), /200 行/);
  assert.doesNotMatch(read(history.taskFile), /\$|SKILL\.md|网关限制|技能入口/);
  assert.ok(fs.existsSync(path.join(history.workspace, ".agents/skills/why/SKILL.md")));
  assert.equal(git(history, "status", "--porcelain"), "");
  assert.doesNotMatch(git(history, "log", "--format=%an %ae %s"), /eval|fixture|candidate|baseline/i);
  for (const id of ["setup-repeat", "rule-proposal"]) {
    assert.throws(() => run(id, "--natural"), /仅适用于日常技能/);
  }
});

test("三组对照隔离技能版本，复制相同的提交、暂存和工作区差异", t => {
  const { tmp, run } = fixture(t);
  const old = path.join(tmp, "baseline");
  assert.throws(() => run("teach-flow", "--compare", old), /缺少待测技能/);
  fs.mkdirSync(path.join(old, "teach"), { recursive: true });
  fs.writeFileSync(path.join(old, "teach/SKILL.md"), "old");
  const groups = run("teach-flow", "--compare", old);
  const { native, baseline, candidate } = groups;
  assert.equal(native.skills, null);
  assert.ok(!fs.existsSync(path.join(native.workspace, ".agents/skills")));
  assert.equal(read(path.join(baseline.skills, "teach/SKILL.md")), "old");
  assert.match(read(path.join(candidate.skills, "teach/SKILL.md")), /name: teach/);
  const prompt = group => read(group.taskFile).split("\n").slice(1).join("\n");
  assert.match(prompt(native), /1250/);
  assert.doesNotMatch(prompt(native), /teach|SKILL\.md|技能入口/);
  assert.equal(new Set(Object.values(groups).map(g => g.workspace)).size, 3);
  for (const group of Object.values(groups)) {
    assert.equal(prompt(group), prompt(native));
    assert.doesNotMatch(read(path.join(group.workspace, "AGENTS.md")), /project-knowledge/);
    assert.equal(git(group, "status", "--porcelain"), " M src/list.mjs\nM  src/quote.mjs\n");
    for (const args of [["rev-parse", "HEAD"], ["diff", "--cached"], ["diff"]]) {
      assert.equal(git(group, ...args), git(native, ...args));
    }
  }
  fs.writeFileSync(path.join(candidate.workspace, "src/list.mjs"), "changed");
  assert.equal(git(baseline, "diff"), git(native, "diff"));
});

test("读书会五种问法共用一份材料，无需代码或 Git", t => {
  const { run } = fixture(t);
  let source;
  for (const skill of ["sharpen", "walkthrough", "teach", "why", "deliver"]) {
    const sample = run("club-" + skill, "--natural");
    assert.deepEqual(fs.readdirSync(sample.workspace).sort(), [".agents", "AGENTS.md", "读书会.md"]);
    const record = read(path.join(sample.workspace, "读书会.md"));
    source ??= record;
    assert.equal(record, source);
    assert.doesNotMatch(read(sample.taskFile), /\$|SKILL\.md|技能入口/);
  }
});
