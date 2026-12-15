import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [action, directory, ...flags] = process.argv.slice(2);
const reverse = flags.length === 1 && flags[0] === "--reverse";
if (!directory || !["split", "review"].includes(action) || (flags.length && !(action === "review" && reverse))) {
  throw new Error("用法：blind.mjs split <私有目录> 或 blind.mjs review <私有目录> [--reverse]");
}

const root = fs.realpathSync(directory);
const key = path.join(root, "key.json");
const labels = ["A", "B", "C"];
const read = file => fs.readFileSync(file, "utf8");
const emit = data => process.stdout.write(JSON.stringify(data, null, 2) + "\n");

if (action === "split") {
  const groups = JSON.parse(read(0));
  const order = ["native", "baseline", "candidate"];
  for (let i = order.length - 1; i > 0; --i) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }

  const mapping = {};
  const tasks = {};
  const projects = new Set();
  const prompts = new Set();
  const cases = new Set();
  for (const [i, group] of order.entries()) {
    const { workspace, taskFile, caseId } = groups[group] ?? {};
    if (!workspace || !taskFile || !caseId) throw new Error("需要 prepare.mjs --compare 的三组输出");
    const project = fs.realpathSync(workspace);
    const taskRoot = path.dirname(fs.realpathSync(taskFile));
    if ([project, taskRoot].some(dir => root === dir || root.startsWith(dir + path.sep))) {
      throw new Error("私有目录须在三个工作区之外，不能与任务文件放在一起");
    }
    const [header, ...lines] = read(taskFile).split("\n");
    if (header !== `工作区：${workspace}` || !lines.join("").trim()) throw new Error("任务文件与工作区不匹配");
    projects.add(project);
    prompts.add(lines.join("\n"));
    cases.add(caseId);
    mapping[labels[i]] = { group, workspace, taskFile, project, taskRoot };
    tasks[labels[i]] = { workspace, taskFile };
  }
  if (projects.size !== 3 || cases.size !== 1 || prompts.size !== 1) {
    throw new Error("三组必须使用独立工作区和同一任务");
  }
  fs.writeFileSync(key, JSON.stringify(mapping, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  emit(tasks);
} else {
  const mapping = JSON.parse(read(key));
  const responses = labels.map(label => {
    let body = read(path.join(root, label + ".md"));
    if (!body.trim()) throw new Error(`${label}.md 没有交付内容`);
    for (const { workspace, taskFile, project, taskRoot } of Object.values(mapping)) {
      if (project) body = body.replaceAll(project, ".").replaceAll(path.join(taskRoot, "task.txt"), "task.txt");
      body = body.replaceAll(workspace, ".").replaceAll(taskFile, "task.txt");
    }
    // 交付内容可能包含业务术语，避免直接改写原文造成误判。
    if (/\b(native|baseline|candidate)\b/i.test(body)) throw new Error(`${label}.md 含分组名称，请先匿名化`);
    return body;
  });
  if (reverse) responses.reverse();
  emit(Object.fromEntries(labels.map((label, i) => [label, responses[i]])));
}
