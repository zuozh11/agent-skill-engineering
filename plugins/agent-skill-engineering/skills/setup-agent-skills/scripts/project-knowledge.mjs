#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const agents = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const root = path.resolve(agents, "../..");
const cli = "node docs/agents/project-knowledge.mjs";
const compare = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
const exists = file => !!fs.lstatSync(path.join(root, file), { throwIfNoEntry: false });

function fail(message) {
  throw new Error(message);
}

// Paths in maps and references are relative to the declaring document.
// Use one canonical key for boundary checks, deduplication and output.
function resolveFile(file, label = file) {
  const absolute = path.resolve(root, file);
  function check(target) {
    const relative = path.relative(root, target);
    if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep)) {
      fail(`${label}：路径逃出项目根目录`);
    }
    return relative.split(path.sep).join("/");
  }
  check(absolute);
  let real;
  try {
    real = fs.realpathSync(absolute);
  } catch (error) {
    fail(`${label}：${error.code === "ENOENT" ? "文件不存在" : error.message}`);
  }
  return check(real);
}

function read(file) {
  const full = path.join(root, file);
  if (!fs.statSync(full).isFile()) fail(`${file}：不是普通文件`);
  const raw = fs.readFileSync(full, "utf8");
  const text = raw.replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (text.startsWith("---\n") && !match) fail(`${file}：Frontmatter 缺少结束分隔符`);
  const body = match ? text.slice(match[0].length) : text;
  const title = body.match(/^#[ \t]+(.+)$/m)?.[1].trim();
  const content = body.replace(/^#[ \t]+.+$/m, "").replace(/^\n+|\n+$/g, "");
  return { file, raw, meta: match?.[1] ?? null, title, content };
}

function readContext(file) {
  const doc = read(file);
  const description = /^description:[ \t]*([^\n]+)$/.exec(doc.meta)?.[1].trim();
  if (!description || /^[\[\]{|}>&*!"']/.test(description) || description.includes(" #")) {
    fail(`${file}：description 必须是非空单行普通文本`);
  }
  return { ...doc, description };
}

function markdownPath(value) {
  return value.endsWith(".md") && !/^(?:[a-z]+:|\/)|[\\?#*\0]/i.test(value);
}

function readLayout() {
  const single = "docs/CONTEXT.md";
  const map = "docs/CONTEXT-MAP.md";
  if (!exists(map)) {
    if (!exists(single)) return null;
    return { mode: "single", fixed: readContext(resolveFile(single)), contexts: [] };
  }
  if (exists(single)) fail(`${single} 与 ${map} 不能同时存在`);

  const fixed = read(resolveFile(map));
  const lines = fixed.content.split("\n");
  const start = lines.indexOf("## Contexts");
  if (start < 0 || lines.lastIndexOf("## Contexts") !== start) {
    fail(`${map}：必须且只能包含一个“## Contexts”`);
  }
  const names = new Set();
  const contexts = [];
  let end = start + 1;
  for (; end < lines.length && !lines[end].startsWith("## "); end++) {
    const line = lines[end];
    if (!line) continue;
    const link = /^- \[([^\]]+)\]\(([^)]+)\)$/.exec(line);
    if (!link || !markdownPath(link[2]) || path.basename(link[2]) !== "CONTEXT.md") {
      fail(`${map}：Contexts 只接受指向 CONTEXT.md 的相对链接：${line}`);
    }
    const [, name, target] = link;
    const file = resolveFile(path.join(path.dirname(fixed.file), target), `${map}：${target}`);
    if (names.has(name) || contexts.some(doc => doc.file === file)) {
      fail(`${map}：Context 名称或路径重复：${line}`);
    }
    names.add(name);
    contexts.push(readContext(file));
  }
  lines.splice(start, end - start);
  fixed.content = lines.join("\n").replace(/^\n+|\n+$/g, "");
  return { mode: "multiple", fixed, contexts };
}

function references(doc) {
  if (doc.meta === null && !doc.ruleId) return [];
  if (doc.meta === null) fail(`${doc.file}：RULE 必须提供 references Frontmatter`);
  if (doc.meta === "references: []") return [];
  const [key, ...lines] = doc.meta.split("\n");
  if (key !== "references:" || !lines.length) fail(`${doc.file}：需要 references 列表或 references: []`);
  const targets = new Set();
  let previous;
  for (const line of lines) {
    const ref = /^  - (.+)$/.exec(line)?.[1];
    const label = `${doc.file}：references 目标 ${ref ?? line}`;
    if (!ref || !markdownPath(ref)) fail(`${label} 必须使用相对 Markdown 路径`);
    const file = resolveFile(path.join(path.dirname(doc.file), ref), label);
    if (targets.has(file)) fail(`${label} 重复`);
    if (previous && compare(previous, ref) > 0) fail(`${label} 未按相对路径字节序排列`);
    previous = ref;
    targets.add(file);
  }
  return [...targets];
}

// Older projects used one flat sequence (01-主题.md). Keep their IDs and
// group them only in the index. New scene codes are always uppercase.
const legacyScene = "legacy";

function ruleInfo(name, label) {
  const named = /^(([A-Z]+)\d{2})-([^-]+)-(.+)\.md$/.exec(name);
  if (named) {
    const [, ruleId, sceneId, sceneName, ruleName] = named;
    return { ruleId, sceneId, sceneName, ruleName };
  }
  const flat = /^(?!00)(\d{2})-(.+)\.md$/.exec(name);
  if (flat) return { ruleId: flat[1], sceneId: legacyScene, sceneName: "旧版规则", ruleName: flat[2] };
  fail(`${label}：文件名不符合“ruleId-sceneName-ruleName.md”`);
}

function readRules() {
  const scenes = new Map();
  const documents = new Map();
  const cycles = [];
  const dir = "docs/rules";
  if (exists(dir)) {
    const folder = resolveFile(dir);
    for (const name of fs.readdirSync(path.join(root, folder)).sort(compare)) {
      if (!name.endsWith(".md")) continue;
      const label = `${dir}/${name}`;
      const { ruleId, sceneId, sceneName, ruleName } = ruleInfo(name, label);
      if (!scenes.has(sceneId)) {
        if ([...scenes.values()].some(s => s.sceneName === sceneName)) {
          fail(`${label}：sceneName ${sceneName} 对应了多个 sceneId`);
        }
        scenes.set(sceneId, { sceneId, sceneName, rules: [] });
      }
      const scene = scenes.get(sceneId);
      if (scene.sceneName !== sceneName) fail(`${label}：sceneId ${sceneId} 对应了多个 sceneName`);
      if (scene.rules.some(r => r.ruleId === ruleId)) fail(`${label}：ruleId ${ruleId} 重复`);
      const file = resolveFile(label);
      if (documents.has(file)) fail(`${label}：RULE 规范路径重复`);
      const doc = read(file);
      if (sceneId === legacyScene) {
        if (doc.meta === null) doc.refs = [];
      } else if (/^#{1,6}[ \t]+\S/m.test(doc.content)) {
        fail(`${label}：RULE 只允许一个一级标题，不得包含多章节`);
      }
      if (!doc.content.trim()) fail(`${label}：RULE 正文不能为空`);
      const rule = { ...doc, ruleId, ruleName, sceneId, title: doc.title || ruleName };
      documents.set(file, rule);
      scene.rules.push(rule);
    }
  }
  for (const { sceneId, rules } of scenes.values()) {
    if (sceneId === legacyScene) continue;
    const numbers = rules.map(r => r.ruleId.slice(-2));
    if (numbers.some((n, i) => Number(n) !== i + 1)) {
      fail(`RULE sceneId ${sceneId} 的 ruleId 编号必须从 01 连续，当前为 ${numbers.join("、")}`);
    }
  }

  // Register every RULE before following links so a forward reference keeps its identity.
  const stack = new Set();
  function visit(file) {
    if (stack.has(file)) {
      const trail = [...stack];
      cycles.push([...trail.slice(trail.indexOf(file)), file].join(" -> "));
      return;
    }
    if (!documents.has(file)) documents.set(file, read(file));
    const doc = documents.get(file);
    if (doc.refs) return;
    stack.add(file);
    doc.refs = references(doc);
    for (const ref of doc.refs) visit(ref);
    stack.delete(file);
  }
  for (const file of documents.keys()) visit(file);
  return { scenes, documents, cycles };
}

function scope(layout, scenes) {
  const result = { context_mode: layout.mode };
  if (layout.mode === "multiple") {
    result.context_options = layout.contexts.map(({ file, description }) => ({ path: file, description }));
  }
  result.rule_scene_options = [...scenes.values()]
    .sort((a, b) => compare(a.sceneId, b.sceneId))
    .map(({ sceneId, sceneName, rules }) => ({
      sceneId, sceneName, rules: rules.map(({ ruleId, ruleName }) => ({ ruleId, ruleName })),
    }));
  return result;
}

function load(layout, { scenes, documents }, { contexts, rules, debug }) {
  const { mode, fixed } = layout;
  if (mode === "single" && contexts.size) fail("load：单 Context 项目不能传入 --context");
  if (mode === "multiple" && !contexts.size && !rules.size) {
    fail("load：多 Context 项目至少选择一个 --context 或 --rule");
  }
  for (const file of contexts) {
    if (!layout.contexts.some(doc => doc.file === file)) fail(`load：未知 Context ${file}`);
  }

  const selected = new Set();
  for (const id of rules) {
    const scene = scenes.get(id);
    if (scene) {
      for (const rule of scene.rules) selected.add(rule.file);
    } else {
      const rule = scenes.get(id.slice(0, -2) || legacyScene)?.rules.find(r => r.ruleId === id);
      if (!rule) fail(`load：未知 sceneId 或 ruleId ${id}`);
      selected.add(rule.file);
    }
  }
  for (const file of selected) {
    for (const ref of documents.get(file).refs) selected.add(ref);
  }

  const output = new Map();
  function append(doc, heading, body = doc.content) {
    if (output.has(doc.file)) return;
    const text = debug ? `===== ${doc.file} =====\n${doc.raw}` : `## ${heading}\n\n${body}`;
    output.set(doc.file, text.replace(/[\r\n]+$/u, ""));
  }
  append(fixed, mode === "single" ? `CONTEXT ${fixed.description}` : `CONTEXT-MAP ${fixed.file}`);
  for (const doc of layout.contexts) {
    if (contexts.has(doc.file)) append(doc, `CONTEXT ${doc.description}`);
  }
  for (const file of [...selected].sort(compare)) {
    const doc = documents.get(file);
    if (doc.ruleId) append(doc, `RULE ${doc.ruleId} · ${doc.title}`);
    else append(doc, `REFERENCE ${file}`, doc.raw);
  }
  return [...output.values()].join("\n\n") + "\n";
}

const approval = "用户明确同意把具体条款写入 RULE 后，才改对应文件。确认业务方案、允许改代码或让你继续，都不算同意写规则。";

const protocol = `需要项目知识时，在项目根运行 ${cli} scope，按需选择后运行 ${cli} load [--rule <场景或规则编号>]... [--context <路径>]...。单 Context 自动带入。复用已有内容，加载失败说明缺口并继续可做的部分。

交付前想一遍，下次做同类任务，漏掉什么还会做错？从用户纠正、例外、长期取舍和查证过的隐含约束中主动提炼 RULE，对照相关旧条款。跳过一次性要求、仅凭代码猜测的做法和已有规则覆盖的内容。
先完成原任务。有新增或冲突才在答复末尾列出编号候选，写清依据、适用范围和拟写原文，点明与旧规则的差异，问用户要把哪几条写入 RULE。候选只在对话里提一次，未答或拒绝就搁置。
${approval}维护术语或已确认的规则时运行 ${cli} maintain。`;

const help = `项目知识命令（在项目根运行 ${cli} <命令>）

  scope             列出 Context 和场景 sceneId/sceneName/rules，规则含 ruleId/ruleName
  scope --compact   与 scope 相同
  scope --pretty    仅供人类在终端手动查看，Agent 项目知识加载禁止使用
  load [--debug] [--context <path>]... [--rule <sceneId|ruleId>]...
  load               输出紧凑语义标题，单 Context 自动带入
  load --debug       输出带文件边界的完整原文
  --context          多 Context 项目可选且可重复，使用 scope 列出的路径
  --rule             sceneId 加载整个场景，ruleId 加载单条原子 RULE，递归合并引用
  validate-context  检查术语表和地图
  validate-rules    检查规则及引用
  maintain          输出确认流程和当前布局格式
  protocol          输出 AGENTS.md / CLAUDE.md 标记块内协议正文

示例：${cli} load --rule A --rule B01
`;

function maintain() {
  const files = ["context-format.md", "rules-format.md"].map(name => {
    const file = `docs/agents/${name}`;
    if (!exists(file)) fail(`缺少 ${file}`);
    return fs.readFileSync(path.join(root, resolveFile(file)), "utf8").trimEnd();
  });
  return `维护前核对现有 CONTEXT、地图和相关 RULE。只读任务只提建议。
${approval}用户已明确要求写入具体条款就直接执行。新增、改写、删除和关联调整均限于确认范围。内容或影响范围有变化时，先重新确认。
修改后按需运行 ${cli} validate-context 或 ${cli} validate-rules，用 load 读回核对。

${files.join("\n\n")}\n`;
}

function options(command, args) {
  const selection = { rules: new Set(), contexts: new Set() };
  const allowed = command === "scope" ? ["--pretty", "--compact"] : ["--context", "--rule", "--compact", "--debug"];
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (!allowed.includes(option)) usageError(`${command}：未知参数 ${option}`);
    if (option === "--context" || option === "--rule") {
      const value = args[++i];
      if (!value || value.startsWith("--")) usageError(`${command}：${option} 缺少值`);
      (option === "--rule" ? selection.rules : selection.contexts).add(value);
    } else {
      const key = option.slice(2);
      if (selection[key]) usageError(`${command}：${option} 不能重复`);
      selection[key] = true;
    }
  }
  if (selection.debug && selection.compact) usageError("load：--compact 不能与 --debug 同时使用");
  return selection;
}

function usageError(message) {
  fail(`${message}。运行 ${cli} -h 查看用法`);
}

function main([command, ...args]) {
  if (!command) usageError("缺少子命令");
  if (!["scope", "load"].includes(command) && args.length) usageError(`${command} 不接受参数`);
  switch (command) {
    case "-h":
    case "--help":
      return help;
    case "protocol":
      return `${protocol}\n`;
    case "validate-context": {
      const layout = readLayout();
      if (!layout) return "项目未采用 Context 布局\n";
      const count = layout.mode === "single" ? "单 Context" : `${layout.contexts.length} 个 Context`;
      return `Context 校验通过（${count}）\n`;
    }
    case "validate-rules":
    case "maintain":
    case "scope":
    case "load":
      break;
    default:
      usageError(`未知子命令：${command}`);
  }

  const selection = options(command, args);
  const layout = command === "validate-rules" ? null : readLayout();
  if (!layout && command !== "validate-rules") return "";
  const rules = readRules();
  for (const cycle of rules.cycles.sort(compare)) console.error(`warning: references 引用环：${cycle}`);
  if (command === "validate-rules") {
    const count = [...rules.scenes.values()].reduce((n, scene) => n + scene.rules.length, 0);
    return `RULE 校验通过（${count} 条）\n`;
  }
  if (command === "maintain") return maintain();
  if (command === "scope") return JSON.stringify(scope(layout, rules.scenes), null, selection.pretty ? 2 : 0) + "\n";
  return load(layout, rules, selection);
}

try {
  process.stdout.write(main(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
