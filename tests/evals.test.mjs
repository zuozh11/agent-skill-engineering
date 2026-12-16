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
  assert.ok(read(named.taskFile).includes(path.join(named.skills, "impl", "SKILL.md")));
  assert.match(read(named.taskFile), /\$impl/);
  const knowledge = run("rule-covered");
  assert.match(read(path.join(knowledge.workspace, "AGENTS.md")), /docs\/rules\//);
  assert.doesNotMatch(read(knowledge.taskFile), /SKILL\.md/);
  const setup = run("setup-repeat");
  assert.doesNotMatch(read(path.join(setup.workspace, "AGENTS.md")), /docs\/rules\//);
  assert.ok(fs.existsSync(path.join(setup.workspace, ".codex/hooks.json")));
});

test("方案重出样例保留历史文档并携带两份设计模板", t => {
  const { run } = fixture(t);
  const sample = run("design-reissue", "--natural");
  assert.match(read(sample.taskFile), /重新出一版/);
  assert.doesNotMatch(read(sample.taskFile), /\$design/);
  assert.match(read(path.join(sample.workspace, "docs/scratch/01-结算金额/2025-01-01-结算金额-方案.html")), /原价结算/);
  for (const file of ["方案.html", "API清单.md"]) {
    assert.match(read(path.join(sample.skills, "design", "templates", file)), /出稿日期/);
  }
  assert.equal(git(sample, "status", "--porcelain"), "");
});

test("自然语言请求保留评审范围，隐藏技能入口与评分信息", t => {
  const { run } = fixture(t);
  const review = run("spec-only", "--natural");
  assert.match(read(review.taskFile), /docs\/PRD\.md/);
  assert.doesNotMatch(read(review.taskFile), /\$|--spec|SKILL\.md|会员折扣|技能入口/);
  assert.ok(fs.existsSync(path.join(review.workspace, ".agents/skills/code-review/SKILL.md")));
  assert.equal(git(review, "status", "--porcelain"), "");
  assert.doesNotMatch(git(review, "log", "--format=%an %ae %s"), /eval|fixture|candidate|baseline/i);
  for (const id of ["setup-repeat", "rule-proposal", "verify-create"]) {
    assert.throws(() => run(id, "--natural"), /仅适用于日常技能/);
  }
});

test("三组对照隔离技能版本，复制相同的提交、暂存和工作区差异", t => {
  const { tmp, run } = fixture(t);
  const old = path.join(tmp, "baseline");
  assert.throws(() => run("blast-export", "--compare", old), /缺少待测技能/);
  fs.mkdirSync(path.join(old, "blast-radius"), { recursive: true });
  fs.writeFileSync(path.join(old, "blast-radius/SKILL.md"), "old");
  const groups = run("blast-export", "--compare", old);
  const { native, baseline, candidate } = groups;
  assert.equal(native.skills, null);
  assert.ok(!fs.existsSync(path.join(native.workspace, ".agents/skills")));
  assert.equal(read(path.join(baseline.skills, "blast-radius/SKILL.md")), "old");
  assert.match(read(path.join(candidate.skills, "blast-radius/SKILL.md")), /name: blast-radius/);
  const prompt = group => read(group.taskFile).split("\n").slice(1).join("\n");
  assert.match(prompt(native), /1250/);
  assert.doesNotMatch(prompt(native), /blast-radius|SKILL\.md|技能入口/);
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
