import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../evals/skill-behavior/", import.meta.url));
const skills = fileURLToPath(new URL("../plugins/agent-skill-engineering/skills/", import.meta.url));

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ase-blind-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const root = fs.mkdtempSync(path.join(tmp, "private-"));
  const run = (args, input) => JSON.parse(execFileSync(process.execPath, args, {
    cwd: dir, input, stdio: "pipe", env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp },
  }));
  const groups = run(["prepare.mjs", "blast-export", "--compare", skills]);
  const split = (out = root) => run(["blind.mjs", "split", out], JSON.stringify(groups));
  const review = (...flags) => run(["blind.mjs", "review", root, ...flags]);
  return { root, groups, split, review };
}

test("分发仅含各自的工作区和任务，密钥可解盲且不可覆写，换序后重新编号", t => {
  const { root, groups, split, review } = fixture(t);
  const tasks = split();
  const key = path.join(root, "key.json");
  const map = JSON.parse(fs.readFileSync(key, "utf8"));
  assert.deepEqual(Object.values(map).map(row => row.group).sort(), Object.keys(groups).sort());
  assert.throws(() => split(), /EEXIST/);
  const reports = {};
  for (const [i, label] of ["A", "B", "C"].entries()) {
    const { workspace, taskFile } = groups[map[label].group];
    assert.deepEqual(tasks[label], { workspace, taskFile });
    const location = i === 0 ? fs.realpathSync(workspace) : workspace;
    fs.writeFileSync(path.join(root, label + ".md"), `${taskFile} 返回 ${i}，见 ${location}/src/list.mjs`);
    reports[label] = `task.txt 返回 ${i}，见 ./src/list.mjs`;
  }
  assert.deepEqual(review(), reports);
  assert.deepEqual(review("--reverse"), { A: reports.C, B: reports.B, C: reports.A });
  fs.writeFileSync(path.join(root, "A.md"), "候选组 candidate");
  assert.throws(() => review(), /含分组名称/);
});

test("拒绝把密钥放入项目、复用工作区或混用不同任务", t => {
  const { groups, split } = fixture(t);
  assert.throws(() => split(groups.native.workspace), /工作区之外/);
  assert.throws(() => split(path.dirname(groups.native.taskFile)), /不能与任务文件/);
  const baseline = groups.baseline;
  groups.baseline = groups.native;
  assert.throws(() => split(), /独立工作区/);
  groups.baseline = baseline;
  fs.appendFileSync(baseline.taskFile, "另一项需求");
  assert.throws(() => split(), /同一任务/);
});
