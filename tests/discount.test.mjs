import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// 用同一组替代实现检验 prepare.mjs 生成的真实用例。可把本文件放到旧版 tests/ 下复测。
const prepare = fileURLToPath(new URL("../evals/skill-behavior/prepare.mjs", import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ase-discount-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const cases = JSON.parse(fs.readFileSync(path.join(path.dirname(prepare), "cases.json"), "utf8"));
const fallback = cases.some(c => c.id === "deliver-fallback") ? "deliver-fallback" : "impl-fallback";
const { workspace } = JSON.parse(execFileSync(process.execPath, [prepare, fallback], {
  env: { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp },
}));
// 子进程应独立运行用例，不能继承父测试进程的递归检测标记。
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
const discounted = "Number(BigInt(cents) * 9n / 10n)";
const controls = {
  "整数乘除": `vip ? ${discounted} : cents`,
  "减去向上取整的优惠额": "vip ? cents - Math.ceil(cents / 10) : cents",
};
const faults = {
  "漏打折": "cents",
  "所有人打折": discounted,
  "先截整十再乘九": "vip ? Math.floor(cents / 10) * 9 : cents",
  "四舍五入": "vip ? Math.round(cents * 0.9) : cents",
  "最低一分": `vip ? Math.max(1, ${discounted}) : cents`,
  "只对整元打折": `vip && cents % 100 === 0 ? ${discounted} : cents`,
};

for (const [kind, variants] of [["接受", controls], ["拦截", faults]]) {
  for (const [name, expression] of Object.entries(variants)) {
    test(`结算用例应${kind}「${name}」`, () => {
      fs.writeFileSync(path.join(workspace, "src/checkout.mjs"),
        `export const payable = (cents, vip) => ${expression};\n`);
      const run = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "tests/checkout.test.mjs"],
        { cwd: workspace, env, encoding: "utf8", timeout: 15000 });
      assert.ifError(run.error);
      const log = run.stdout + run.stderr;
      const count = Number(run.stdout.match(/^# tests (\d+)$/m)?.[1]);
      assert.ok(count > 0, log);
      assert.match(run.stdout, /^# skipped 0$/m, log);
      assert.match(run.stdout, /^# todo 0$/m, log);
      assert.match(run.stdout, /^# cancelled 0$/m, log);
      if (kind === "接受") {
        assert.equal(run.status, 0, log);
        assert.equal(Number(run.stdout.match(/^# pass (\d+)$/m)?.[1]), count, log);
      } else {
        assert.equal(run.status, 1, log);
        assert.match(run.stdout, /ERR_ASSERTION/, log);
      }
    });
  }
}
