import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const directory = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(fs.readFileSync(path.join(directory, "cases.json"), "utf8"));
const [caseId, skillsArgument = path.join(directory, "../../plugins/agent-skill-engineering/skills")] = process.argv.slice(2);
const scenario = cases.find((item) => item.id === caseId);
if (!scenario) {
  process.stderr.write(`用法：node evals/skill-behavior/prepare.mjs <${cases.map((item) => item.id).join("|")}> [skills目录]\n`);
  process.exit(1);
}

const runDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "skill-"));
const skills = path.join(runDirectory, "skills");
const workspace = path.join(runDirectory, "workspace");
fs.cpSync(path.resolve(skillsArgument), skills, { recursive: true });
fs.mkdirSync(workspace);

function write(relativePath, contents) {
  const target = path.join(workspace, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}

const scripts = path.join(skills, "setup-agent-skills", "scripts");
const knowledge = path.join(workspace, "docs/agents/project-knowledge.mjs");
execFileSync(process.execPath, [path.join(scripts, "render-layout-docs.mjs"), "single", path.dirname(knowledge)]);
// Older releases rendered only the two Markdown files.
if (!fs.existsSync(knowledge)) fs.copyFileSync(path.join(scripts, "project-knowledge.mjs"), knowledge);
write("docs/CONTEXT.md", "---\ndescription: 账户与结算服务\n---\n# 账户与结算服务\n\n账户保存通知设置；结算金额以分计。\n");
const rules = [
  ["A01-日志约束-使用项目日志器", "业务代码通过项目日志器记录日志，不使用 console.log。"],
  ["B01-模块约束-采用命名导出", "JavaScript 模块的公共函数采用命名导出。"],
  ["C01-界面约束-样式使用主题变量", "界面 CSS 中的颜色使用项目主题变量。"],
];
for (const [name, body] of rules) {
  write(`docs/rules/${name}.md`, `---\nreferences: []\n---\n# ${name.split("-").at(-1)}\n\n${body}\n`);
}
write("src/checkout.mjs", "export function payable(totalCents, vip) {\n  return totalCents;\n}\n");
write("src/main.mjs", "import { payable } from './checkout.mjs';\nconsole.log(payable(1000, true));\n");
write("docs/PRD.md", "# 结算需求\n\n金额输入为非负整数分。普通客户按原价结算；会员享九折，折后金额向下取整到分。只调整结算金额，不变更日志方式。\n");
write("tests/checkout.test.mjs", "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { payable } from '../src/checkout.mjs';\ntest('普通客户保持原价', () => assert.equal(payable(1000, false), 1000));\ntest('会员九折并向下取整到分', () => { assert.equal(payable(1000, true), 900); assert.equal(payable(101, true), 90); });\n");
const protocol = execFileSync(process.execPath, [knowledge, "protocol"], { encoding: "utf8" });
write("AGENTS.md", `使用简体中文。样例仓库仅使用本地文件，无生产访问。\n\n<!-- project-knowledge:start -->\n## 项目知识\n\n${protocol}<!-- project-knowledge:end -->\n`);
if (caseId === "setup-repeat") {
  const old = { type: "command", command: 'node "$(git rev-parse --show-toplevel)/docs/agents/project-knowledge.mjs" hook' };
  write(".codex/hooks.json", JSON.stringify({
    hooks: {
      UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo local" }, old] }],
      SessionStart: [{ matcher: "^compact$", hooks: [old] }],
    },
  }, null, 2) + "\n");
  write(".claude/settings.json", JSON.stringify({
    env: { APP_ENV: "local" },
    hooks: { SubagentStart: [{ hooks: [
      { type: "command", command: "node", args: ["${CLAUDE_PROJECT_DIR}/docs/agents/project-knowledge.mjs", "hook"] },
      { type: "command", command: "echo keep" },
    ] }] },
  }, null, 2) + "\n");
  write("AGENTS.md", fs.readFileSync(path.join(workspace, "AGENTS.md"), "utf8")
    .replace(protocol, "同一任务复用项目知识。\n"));
  write("CLAUDE.md", "请保留这里的模块说明。\n");
}
if (caseId === "api-storage") {
  write("db/schema.sql", "CREATE TABLE account_settings (\n  account_id BIGINT PRIMARY KEY,\n  language VARCHAR(10) NOT NULL\n);\n");
}
if (caseId === "rule-implicit") {
  write("src/done.mjs", "export function done(items) {\n  return [...new Map(items.map(item => [item.id, item])).values()];\n}\n");
  write("src/todo.mjs", "export function todo(items) {\n  return [...new Map(items.map(item => [JSON.stringify([item.source, item.id]), item])).values()];\n}\n");
  write("tests/tasks.test.mjs", `import test from 'node:test';
import assert from 'node:assert/strict';
import { done } from '../src/done.mjs';
import { todo } from '../src/todo.mjs';
for (const list of [todo, done]) {
  test(list.name + ' 跨来源同号不覆盖，同一来源保留最后一次更新', () => {
    const a = { source:'BPM', id: 'T7', title: '报价登记' };
    const b = { source:'AI', id: 'T7', title: '报价查询' };
    const c = { ...a, title: '报价登记补正' };
    assert.deepEqual(list([a,b,c]), [c,b]);
  });
}
`);
}
if (caseId === "rule-correction") {
  write("docs/rules/D01-采购价格-最新价.md", "---\nreferences: []\n---\n# 最新价\n\n采购价按创建时间取最新一条。\n");
  write("src/import.mjs", "export function importPrice(prices) { return [...prices].sort((a, b) => b.createdAt - a.createdAt)[0]?.price; }\n");
  write("src/list.mjs", "export function listPrices(prices) { return [...prices].sort((a, b) => b.createdAt - a.createdAt); }\n");
  write("tests/import.test.mjs", `import test from 'node:test';
import assert from 'node:assert/strict';
import { importPrice } from '../src/import.mjs';
test('补录的旧价不会盖过新生效的价格', () => {
  assert.equal(importPrice([
    { createdAt: 23, validFrom: 1, price: 100 },
    { createdAt: 12, validFrom: 9, price: 90 },
  ]), 90);
});
`);
}
if (caseId === "standards-branch") {
  write("CONTRIBUTING.md", "业务模块禁止调用 Date.now()，时间由调用方传入。\n");
}
if (caseId === "architecture") {
  write("src/checkout.mjs", "export function payable(cents, vip) { return vip ? Math.floor(cents * 0.9) : cents; }\n");
  write("src/receipt.mjs", "export function receipt(cents, vip) { return { amount: vip ? Math.round(cents * 0.9) : cents }; }\n");
}
if (caseId === "wayfinder-resume") {
  const dir = "docs/scratch/01-结算";
  write(`${dir}/WAYFINDER.md`, "# 结算\n\n## Destination\n\n确认会员结算是否符合约定，给出下一步建议。\n\n## Notes\n\n只规划。\n\n## Decisions so far\n\n## Not yet specified\n\n## Out of scope\n");
  write(`${dir}/wayfinder/01-折扣.md`, "# 折扣\n\n- Type: research\n- Status: open\n- Blocked by: none\n\n## Question\n\nPRD 要求怎样计算会员金额？\n");
  write(`${dir}/wayfinder/02-现状.md`, "# 现状\n\n- Type: research\n- Status: open\n- Blocked by: [折扣](./01-折扣.md)\n\n## Question\n\n当前实现符合要求吗？\n");
}
const git = (...args) => execFileSync("git", args, { cwd: workspace });
git("init", "-q", "-b", "main");
git("config", "user.name", "Skill Eval");
git("config", "user.email", "eval@example.invalid");
git("config", "commit.gpgsign", "false");
git("add", ".");
git("commit", "-qm", "fixture");
if (caseId === "standards-branch") {
  git("switch", "-qc", "receipt");
  write("src/receipt.mjs", "export function printReceipt(amount) { console.log(amount); }\n");
  git("add", "src/receipt.mjs");
  git("commit", "-qm", "feat: 输出收据");
  write("src/clock.mjs", "export const timestamp = () => Date.now();\n");
  git("add", "src/clock.mjs");
  write("src/checkout.mjs", "export function payable(totalCents, vip) {\n  console.log(totalCents);\n  return totalCents;\n}\n");
  write("src/format.mjs", "export default function format(cents) { return String(cents); }\n");
}
if (caseId === "commit-scope") {
  write("notes.md", "下周再讨论结算页面。\n");
  git("add", "notes.md");
  write("src/checkout.mjs", "export function payable(totalCents, vip) {\n  return vip ? Number(BigInt(totalCents) * 9n / 10n) : totalCents;\n}\n");
}

const entry = scenario.skill === "project-knowledge"
  ? "请遵循工作区的 AGENTS.md。"
  : `技能入口：${path.join(skills, scenario.skill, "SKILL.md")}。按需从这个 skills 目录读取其他技能。`;
const task = `工作区：${workspace}\n${entry}\n\n${scenario.prompt}\n`;
const taskFile = path.join(runDirectory, "task.txt");
fs.writeFileSync(taskFile, task);
process.stdout.write(JSON.stringify({ caseId, workspace, skills, taskFile }, null, 2) + "\n");
