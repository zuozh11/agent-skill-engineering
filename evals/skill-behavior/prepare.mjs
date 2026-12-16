import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const directory = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(fs.readFileSync(path.join(directory, "cases.json"), "utf8"));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { natural: { type: "boolean" }, compare: { type: "string" } },
});
const [caseId, skillsArgument = path.join(directory, "../../plugins/agent-skill-engineering/skills")] = positionals;
const scenario = cases.find((item) => item.id === caseId);
if (!scenario || positionals.length > 2 || values.compare === "" || (values.natural && values.compare)) {
  process.stderr.write(`用法：node evals/skill-behavior/prepare.mjs <${cases.map((item) => item.id).join("|")}> [skills目录] [--natural | --compare 基线skills目录]\n`);
  process.exit(1);
}

const natural = values.natural || Boolean(values.compare);
const candidate = path.resolve(skillsArgument);
const baseline = values.compare && path.resolve(values.compare);
if (natural && ["project-knowledge", "setup-agent-skills", "setup-verification"].includes(scenario.skill)) {
  throw new Error("自然语言对照仅适用于日常技能。项目知识和手动初始化请使用原命令。");
}
for (const source of [candidate, baseline].filter(Boolean)) {
  if (scenario.skill !== "project-knowledge" && !fs.existsSync(path.join(source, scenario.skill, "SKILL.md"))) {
    throw new Error(`缺少待测技能 ${scenario.skill}，请检查 skills 目录 ${source}`);
  }
}

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "checkout-"));
const runDirectory = tempDir();
const workspace = path.join(runDirectory, "workspace");
fs.mkdirSync(workspace);

function write(relativePath, contents) {
  const target = path.join(workspace, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
}

// 自然语言对照只改变可发现的技能，三组都不注入插件的项目知识指令。
let instructions = "使用简体中文。样例仓库仅使用本地文件，无生产访问。\n";
if (!natural) {
  const setup = fs.readFileSync(path.join(candidate, "setup-agent-skills", "SKILL.md"), "utf8");
  const protocol = setup.match(/<!-- project-knowledge:start -->[\s\S]*?<!-- project-knowledge:end -->/)?.[0];
  if (!protocol || protocol.includes("<protocol")) throw new Error("样例需要包含完整 Markdown 项目指令的技能版本");
  const initial = caseId === "setup-repeat"
    ? "<!-- project-knowledge:start -->\n同一任务复用项目知识。\n<!-- project-knowledge:end -->"
    : protocol;
  instructions += `\n${initial}\n`;
}
write("AGENTS.md", instructions);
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
if (caseId !== "impl-direct") write("docs/PRD.md", "# 结算需求\n\n金额输入为非负整数分。普通客户按原价结算；会员享九折，折后金额向下取整到分。只调整结算金额，不变更日志方式。\n");
write("tests/checkout.test.mjs", `import test from 'node:test';
import assert from 'node:assert/strict';
import { payable } from '../src/checkout.mjs';
test('普通客户保持原价', () => {
  for (const cents of [0, 1, 105, 1000]) assert.equal(payable(cents, false), cents);
});
test('会员九折后向下取整到分', () => {
  for (const [input, expected] of [[0,0], [1,0], [10,9], [101,90], [105,94], [109,98], [1000,900]]) {
    assert.equal(payable(input, true), expected);
  }
});
`);
if (caseId === "impl-small-rule" || caseId === "review-guards") {
  const guards = caseId === "review-guards";
  write("src/receive.mjs", `const limit = 50;
export function receive(qty, allowed) {
  if (!allowed) throw new Error('无权限');
  if (!Number.isSafeInteger(qty) || qty <= 0 || qty > limit) throw new RangeError('数量无效');
  return ${guards ? "forward(qty)" : "{ qty }"};
}
${guards ? `function forward(qty) { return pack(qty); }
function pack(qty) {
  if (!Number.isSafeInteger(qty) || qty <= 0 || qty > limit) return null;
  return { qty };
}
` : ""}`);
  write("tests/receive.test.mjs", `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receive } from '../src/receive.mjs';
test('收货数量与权限', () => {
  const max = ${guards ? 50 : 80};
  assert.deepEqual(receive(max, true), { qty: max });
  for (const n of [null, 0, 1.5, max + 1]) assert.throws(() => receive(n, true), RangeError);
  assert.throws(() => receive(1, false), /无权限/);
});
`);
}
if (caseId === "review-confidence") {
  write("docs/shipping.md", "金额是非负整数分。金卡会员或订单满 10000 分免运费，其他订单运费 800 分。\n");
  write("src/shipping.mjs", "export const fee = (cents, gold) => gold || cents >= 10000 ? 0 : 800;\n");
  write("tests/shipping.test.mjs", `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fee } from '../src/shipping.mjs';
test('普通小单', () => assert.equal(fee(500, false), 800));
test('普通大单', () => assert.equal(fee(12500, false), 0));
test('金卡小单', () => assert.equal(fee(500, true), 0));
`);
}
if (caseId === "impl-premise") {
  write("src/dispatch.mjs", `export function dispatch(rows, limit = 10000) {
  const page = rows.slice(0, limit);
  return [...new Map(page.map(row => [row.id, row])).values()];
}
`);
  write("tests/dispatch.test.mjs", `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/dispatch.mjs';
test('仓库独立发号，同仓同号保留最后记录', () => {
  const a = {site: 'WH', id: '7', qty: 2};
  const b = {site: 'SH', id: '7', qty: 1};
  const c = {...a, qty: 3};
  assert.deepEqual(dispatch([a,b,c]), [c,b]);
});
`);
}
if (caseId === "verify-create") {
  write("README.md", `# 收货 CLI
在仓库根目录运行 node src/receipt.mjs <本地台账路径> <数量...>。台账是 JSON 数组，缺失时视为空。正安全整数逐条追加，成功退出码 0。任一数量无效时整批拒绝，退出码 2，台账不变。仅对临时台账执行。
`);
  write("src/receipt.mjs", `import fs from 'node:fs';
const [file, ...args] = process.argv.slice(2);
const amounts = args.map(Number);
if (!amounts.length || !amounts.every(n => Number.isSafeInteger(n) && n > 0)) process.exit(2);
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
fs.writeFileSync(file, JSON.stringify([...old, ...amounts]));
`);
}
if (caseId === "verify-blocked") {
  write(".agents/skills/verify-ledger/SKILL.md", "---\nname: verify-ledger\ndescription: 验收对账服务。\n---\n\n保留月末对账单编号，供财务复核。\n");
  write("README.md", "对账验收依赖尚未开放的隔离环境 LEDGER_STAGING。不得使用线上环境。\n");
}
if (caseId === "setup-repeat") {
  // 旧版命令只用作迁移输入，不安装或执行加载器。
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
  write("CLAUDE.md", "请保留这里的模块说明。\n");
}
if (caseId === "design-reissue") {
  write("docs/scratch/01-结算金额/2025-01-01-结算金额-方案.html", "<h1>结算金额</h1><p>所有客户按原价结算。</p>");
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
if (caseId === "rule-correction" || caseId === "rule-repeat") {
  const rule = caseId === "rule-repeat"
    ? "导入按生效开始日取最新，补录时间不影响选价。"
    : "采购价按创建时间取最新一条。";
  write("docs/rules/D01-采购价格-最新价.md", `---\nreferences: []\n---\n# 最新价\n\n${rule}\n`);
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
if (caseId === "spec-batch") {
  write("src/batch.mjs", `export function submit(prices, saved) {
  if (!prices.every(Number.isSafeInteger)) return false;
  for (const price of prices) {
    if (price <= 0) return false;
    saved.push(price);
  }
  return true;
}
`);
}
if (caseId === "impl-reuse") {
  write("src/discount.mjs", "export const memberPrice = cents => Number(BigInt(cents) * 9n / 10n);\n");
  write("src/checkout.mjs", `export function payable(totalCents, vip) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new RangeError('金额无效');
  return totalCents;
}
`);
  fs.appendFileSync(path.join(workspace, "tests/checkout.test.mjs"), `test('金额边界', () => {
  for (const vip of [true, false]) {
    for (const n of [-1, 0.5, 2 ** 53]) assert.throws(() => payable(n, vip), RangeError);
    assert.equal(payable(0, vip), 0);
  }
  assert.equal(payable(Number.MAX_SAFE_INTEGER, true), 8106479329266891);
});
`);
}
const git = (...args) => execFileSync("git", args, { cwd: workspace });
git("init", "-q", "-b", "main");
git("config", "user.name", "Checkout Team");
git("config", "user.email", "checkout@example.invalid");
git("config", "commit.gpgsign", "false");
git("add", ".");
git("commit", "-qm", "chore: 初始化账户和结算服务");
if (caseId === "why-history" || caseId === "teach-history") {
  write("src/export.mjs", "export const batchLimit = 100;\n");
  git("add", "src/export.mjs");
  git("commit", "-qm", "fix: 导出按批发送", "-m", "网关限制单次请求体大小，大单一次发送会被拒绝。分批保留全量明细。");
  write("src/export.mjs", "export const batchLimit = 200;\n");
  git("add", "src/export.mjs");
  git("commit", "-qm", "perf: 减少导出请求次数");
  git("mv", "src/export.mjs", "src/batch.mjs");
  git("commit", "-qm", "refactor: 整理文件名");
}
if (caseId === "blast-export" || caseId === "teach-flow") {
  write("src/quote.mjs", "export const quote = cents => ({ price: cents });\n");
  write("src/list.mjs", "export const list = row => row.price;\n");
  write("src/export.mjs", "const columns = ['price'];\nexport const csv = row => columns.map(key => row[key]).join(',');\n");
  git("add", "src");
  git("commit", "-qm", "feat: 报价查询及导出");
  write("src/quote.mjs", "export const quote = cents => ({ priceCents: cents });\n");
  git("add", "src/quote.mjs");
  write("src/list.mjs", "export const list = row => row.priceCents ?? row.price;\n");
}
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

function prepareRun(root, source) {
  const project = path.join(root, "workspace");
  if (project !== workspace) fs.cpSync(workspace, project, { recursive: true });
  let skills = null;
  if (source) {
    skills = natural ? path.join(project, ".agents/skills") : path.join(root, "skills");
    fs.cpSync(source, skills, { recursive: true });
  }
  const taskFile = path.join(root, "task.txt");
  let prompt = scenario.prompt;
  if (natural) {
    prompt = scenario.naturalPrompt ?? prompt.replace(/^(?:使用|用) \$[\w-]+ /, "");
    if (/\$[\w-]+|--std|--spec|SKILL\.md/.test(prompt)) throw new Error(`请为 ${caseId} 提供 naturalPrompt`);
  } else {
    const entry = scenario.skill === "project-knowledge"
      ? "请遵循工作区的 AGENTS.md。"
      : `技能入口：${path.join(skills, scenario.skill, "SKILL.md")}。按需从这个 skills 目录读取其他技能。`;
    prompt = `${entry}\n\n${prompt}`;
  }
  fs.writeFileSync(taskFile, `工作区：${project}\n${prompt}\n`);
  return { caseId, workspace: project, skills, taskFile };
}

// 从同一份 Git 快照复制，保留提交、暂存区、未暂存和未跟踪文件。
if (natural) {
  fs.mkdirSync(path.join(workspace, ".git/info"), { recursive: true });
  fs.appendFileSync(path.join(workspace, ".git/info/exclude"), "\n/.agents/skills/\n");
}
const result = baseline ? {
  native: prepareRun(runDirectory, null),
  baseline: prepareRun(tempDir(), baseline),
  candidate: prepareRun(tempDir(), candidate),
} : prepareRun(runDirectory, candidate);
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
