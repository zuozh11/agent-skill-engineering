import fs from "node:fs";
import path from "node:path";
import { parse, markdown } from "./parser.mjs";

const template = (name) => fs.readFileSync(new URL("../templates/" + name, import.meta.url), "utf8");
const escape = (value) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const base64 = (text) => Buffer.from(text).toString("base64");
const fill = (html, values) => html.replace(/\{\{([\w\u4e00-\u9fff]+)\}\}/g, (_, key) => values[key]);
const fail = (node, message) => {
  throw Error(`第${node.position.start.line}行：${message}`);
};

// Only accept static components. Never evaluate MDX expressions or imports.
function checkMarkdown(node) {
  if (node.type.startsWith("mdx")) fail(node, "仅支持独立成块的组件，代码或花括号请用反引号包裹");
  if (node.url && !/^(https?:\/\/|mailto:|#)/i.test(node.url))
    fail(node, "链接仅支持 https、http、mailto 和页内锚点");
  if (node.type === "image" || node.type === "imageReference") fail(node, "离线方案不加载外部图片");
  node.children?.forEach(checkMarkdown);
}

const fields = {
  Role: "name scope",
  Scenario: "title role action benefit feature",
  Feature: "name",
  Check: "feature result",
  Technical: "",
  Interfaces: "",
  Frontend: "",
  Flow: "",
  Details: "title code",
  Api: "title change method path caller",
};

function attributes(node) {
  const { name, attributes, children } = node;
  if (name === "Step" || name === "Chapter") fail(node, `旧版 ${name} 请移出正文，按操作场景重写引导.json`);
  if (!Object.hasOwn(fields, name)) fail(node, `未知组件 ${name}`);
  const required = new Set(fields[name].split(" ").filter(Boolean));
  const props = {};
  for (const attr of attributes) {
    if (!required.delete(attr.name) || typeof attr.value !== "string" || !attr.value.trim())
      fail(node, `${name} 属性错误或重复：${attr.name}，请用非空字符串`);
    props[attr.name] = attr.value.trim();
  }
  if (required.size) fail(node, `${name} 缺少 ${[...required].join(", ")}`);
  if (["Details", "Api", "Flow"].includes(name) !== Boolean(children.length))
    fail(node, `检查 ${name} 的正文或闭合方式`);
  children.forEach(checkMarkdown);
  return props;
}

function flow(node) {
  const [steps, branches, extra] = node.children;
  if (steps.type !== "list" || !steps.ordered || steps.children.length < 2 || extra ||
      (branches && (branches.type !== "list" || branches.ordered)))
    fail(node, "Flow 需要至少两步有序列表，末尾可附无序列表表示分支");
  return `<figure class="flow" aria-label="调用流程">${markdown(node.children)}</figure>`;
}

function compile(source, date, mode) {
  const [heading, ...nodes] = parse(source).children;
  if (
    heading?.type !== "heading" ||
    heading.depth !== 1 ||
    heading.children.length !== 1 ||
    heading.children[0].type !== "text"
  )
    throw Error("第一行应为 # 需求名称（纯文本）");
  const title = heading.children[0].value;
  const ids = { Role: new Map(), Feature: new Map() };
  for (const n of nodes) {
    if (n.type !== "mdxJsxFlowElement") {
      checkMarkdown(n);
      continue;
    }
    n.props = attributes(n);
    if (Object.hasOwn(ids, n.name)) {
      const map = ids[n.name];
      if (map.has(n.props.name)) fail(n, "名称重复：" + n.props.name);
      map.set(n.props.name, n.name.toLowerCase() + "-" + (map.size + 1));
    }
  }

  // Older drafts kept the list of roles and the following scenarios in separate sections.
  const stories = nodes.filter(n => n.name === "Scenario");
  const mergedHeadings = new Set();
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].name !== "Role" || nodes[i-1]?.type !== "heading" || nodes[i-1].depth !== 2) continue;
    let j = i;
    while (nodes[j]?.name === "Role") j++;
    const next = nodes[j];
    if (next?.type === "heading" && next.depth === 2 && nodes[j+1]?.name === "Scenario"
        && /^(使用|业务)场景$/.test(next.children[0]?.value)) {
      mergedHeadings.add(next);
      nodes[i-1].children = [{ type: "text", value: "角色与使用场景" }];
    }
  }

  const business = [],
    technical = [],
    interfaces = [],
    frontend = [],
    overview = [],
    checklist = [],
    databaseNotes = [],
    frontendNotes = [];
  const endpoints = new Set();
  let page = business,
    frontendStart,
    hasFrontendBody = false,
    hasInterfaces = false,
    section = 0;
  const sections = { Technical: technical, Interfaces: interfaces, Frontend: frontend };
  const raw = (n) => source.slice(n.position.start.offset, n.position.end.offset);
  const body = (n) =>
    source.slice(n.children[0].position.start.offset, n.children.at(-1).position.end.offset);
  const link = (n, type, label) => {
    const id = ids[type].get(label);
    if (!id) fail(n, "未定义的角色或功能：" + label);
    return `href="#${id}"`;
  };
  for (const n of nodes) {
    if (mergedHeadings.has(n)) continue;
    if (!n.props) {
      if (page === interfaces) checklist.push(raw(n));
      if (page === technical) databaseNotes.push(raw(n));
      if (page === frontend) {
        frontendNotes.push(raw(n));
        if (n.type !== "heading") hasFrontendBody = true;
      }
      if (n.type === "heading" && n.depth === 2) {
        if (page.length) page.push("</section>");
        page.push(`<section id="s${++section}">`);
      } else if (page === frontend && !page.length) page.push("<section>");
      else if (!page.length) fail(n, "正文请以二级标题开始");
      page.push(markdown([n]));
      continue;
    }
    const p = n.props;
    const a = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, escape(v)]));
    if (Object.hasOwn(sections, n.name)) {
      const order = Object.values(sections);
      if (order.indexOf(page) >= order.indexOf(sections[n.name])) fail(n, "分区标记重复或顺序错误");
      if (n.name === "Frontend") frontendStart = n.position.start.offset;
      if (n.name === "Interfaces") hasInterfaces = true;
      page = sections[n.name];
      continue;
    }
    if (page === interfaces && n.name !== "Api") fail(n, "接口区只允许 Markdown 和 Api");
    if (page === frontend && n.name !== "Flow") fail(n, "联调区只允许 Markdown 和 Flow");
    if (n.name === "Flow" && page !== frontend) fail(n, "Flow 前需要 <Frontend />");
    if (n.name !== "Api" && !page.length) fail(n, "组件前缺少二级标题");
    if (page === technical && !["Details", "Api"].includes(n.name)) fail(n, "业务组件应放在技术区之前");
    switch (n.name) {
      case "Flow":
        page.push(flow(n));
        frontendNotes.push(body(n));
        hasFrontendBody = true;
        break;
      case "Role": {
        const rows = stories.filter(story => story.props.role === p.name).map(story => {
          const { title, action, benefit, feature } = story.props;
          return `<tr><th scope="row"><a ${link(story, "Feature", feature)} title="${escape(feature)}">${escape(title)} ↗</a></th>
            <td>${escape(action)}</td><td>${escape(benefit)}</td></tr>`;
        });
        const id = ids.Role.get(p.name);
        page.push(`<div class="role"><h3 id="${id}">${a.name}</h3><p>${a.scope}</p>`);
        if (rows.length) page.push(`<table class="stories" aria-labelledby="${id}">
          <thead><tr><th>场景</th><th>操作</th><th>结果</th></tr></thead><tbody>${rows.join("\n")}</tbody></table>`);
        page.push("</div>");
        break;
      }
      case "Feature":
        page.push(`<h3 id="${ids.Feature.get(p.name)}">${a.name}</h3>`);
        break;
      case "Scenario":
        if (!ids.Role.has(p.role)) fail(n, "未定义的角色：" + p.role);
        break;
      case "Check":
        page.push(
          `<dl><div><dt><a ${link(n, "Feature", p.feature)}>${a.feature} ↗</a></dt><dd>${a.result}</dd></div></dl>`,
        );
        break;
      case "Details":
        if (page === technical) databaseNotes.push("### " + p.title + " · `" + p.code + "`", body(n));
        page.push(
          `<details><summary><b>${a.title}</b><code>${a.code}</code></summary>${markdown(n.children)}</details>`,
        );
        break;
      case "Api": {
        if (page !== interfaces) fail(n, "Api 前需要 <Interfaces />");
        const endpoint = p.method + " " + p.path;
        if (endpoints.has(endpoint)) fail(n, "接口重复：" + endpoint);
        endpoints.add(endpoint);
        const number = String(endpoints.size).padStart(2, "0");
        if (number === "01") {
          if (page.length) page.push("</section>");
          page.push("<section><h2>接口设计</h2>");
        }
        const label = number + "　" + a.title;
        const code = "`" + endpoint + "`";
        overview.push(
          "| " +
            [number, a.change, code, a.caller, a.title].map((s) => s.replaceAll("|", "\\|")).join(" | ") +
            " |",
        );
        checklist.push("## " + label, "**" + code + "**　" + a.change + " · " + a.caller, body(n));
        page.push(
          `<details><summary><b>${label} · ${a.change}</b><code>${escape(endpoint)}</code></summary><p>调用方　${a.caller}</p>${markdown(n.children)}</details>`,
        );
        break;
      }
    }
  }
  if (["--prototype", "--text-only"].includes(mode) && !business.length) throw Error("缺少需求正文");
  if ((frontendStart !== undefined || mode === "--frontend-only") && !hasFrontendBody)
    throw Error("前端联调说明需要 <Frontend /> 和联调正文");
  if ((hasInterfaces || mode === "--api-only") && !overview.length) throw Error("接口区缺少 Api");
  const api = overview.length
    ? [
        "# " + title + " · API 清单",
        "出稿日期　" + date,
        "## 接口总览",
        [
          "| 编号 | 变化 | 方法与路径 | 调用方 | 业务用途 |",
          "| --- | --- | --- | --- | --- |",
          ...overview,
        ].join("\n"),
        ...checklist,
      ].join("\n\n") + "\n"
    : "";
  const close = (parts) => (parts.length ? parts.join("\n") + "</section>" : "");
  if (mode === "--prototype-only") return { title, source: raw(heading) + "\n" };
  const notes = (name, parts) => ["# " + title + " · " + name, "出稿日期　" + date, ...parts].join("\n\n") + "\n";
  const frontendMd = notes("前端联调说明", frontendNotes);
  if (mode === "--frontend-only")
    return { title, frontendMd, frontend: close(frontend), source: raw(heading) + "\n\n" + source.slice(frontendStart) };
  return { title, api, frontendMd, databaseMd: notes("数据库设计", databaseNotes), technical: close(technical), interfaces: close(interfaces),
    frontend: close(frontend), business: close(business), source };
}

const sources = ["方案.mdx", "原型.html", "引导.json"];
const usage = `node render.mjs --init 工作目录 | --unpack 方案.html 工作目录 | --extract 方案.html
node render.mjs 方案.mdx 输出目录 [--prototype | --prototype-only | --text-only | --api-only | --frontend-only]`;

function writeSources(directory, contents) {
  if (contents.some(value => typeof value !== "string")) throw Error("内嵌源稿不完整");
  const paths = sources.map((name) => path.join(directory, name));
  const existing = paths.find((file) => fs.existsSync(file));
  if (existing) throw Error("已有文件，未覆盖：" + existing);
  fs.mkdirSync(directory, { recursive: true });
  paths.forEach((file, i) => {
    fs.writeFileSync(file, contents[i], { flag: "wx" });
    console.log(file);
  });
}

function readPrototype(directory) {
  const [html, guide] = sources.slice(1).map((name) => {
    const file = path.join(directory, name);
    if (!fs.existsSync(file)) throw Error(`缺少 ${file}，用 --init 新建引导原型。仅需正文用 --text-only`);
    return fs.readFileSync(file, "utf8");
  });
  if (!html.trim()) throw Error("原型.html 不能为空");
  let scenes;
  try { scenes = JSON.parse(guide); }
  catch (error) { throw Error("引导.json 格式错误：" + error.message); }
  const list = (v) => Array.isArray(v) && v.length;
  const text = (v) => typeof v === "string" && v.trim();
  if (!list(scenes)) throw Error("引导.json 至少需要一个操作场景");
  const titles = new Set();
  for (const scene of scenes) {
    if (!text(scene?.title) || titles.has(scene.title) || !list(scene.steps))
      throw Error("引导.json 每个场景需要不重复的 title 和非空 steps");
    titles.add(scene.title);
    scene.steps.forEach((step, index) => {
      const at = `引导.json「${scene.title}」第 ${index + 1} 步`;
      if (!list(step?.notes) || !step.notes.every((n) => Array.isArray(n) && n.length === 2 && n.every(text)))
        throw Error(at + " 的 notes 需要一组或多组 [选择器, 说明]");
      if (index ? !text(step.when) : step.when !== undefined)
        throw Error(at + " 的 when 只在首步省略，其余步骤填写状态选择器");
      if (step.action !== undefined && !["click", "sample", "wait", "look"].includes(step.action))
        throw Error(at + " 的 action 只能是 click、sample、wait 或 look");
      if (step.value !== undefined && (typeof step.value !== "string" || step.action !== undefined))
        throw Error(at + " 的 value 需为字符串，不能同时指定 action");
      if (step.ms !== undefined && (!Number.isFinite(step.ms) || step.ms < 500))
        throw Error(at + " 的 ms 应为不少于 500 的毫秒数");
    });
  }
  return { html, guide };
}

// Preserve the three authoring files. Neither MDX nor the host page evaluates prototype code.
const json = (value) => JSON.stringify(value).replaceAll("<", "\\u003c");

function main(input, directory, ...args) {
  if (input === "--init" && directory && !args.length) return writeSources(directory, sources.map(template));
  if (["--extract", "--unpack"].includes(input)) {
    if (!directory || args.length !== Number(input === "--unpack")) throw Error(usage);
    const page = fs.readFileSync(directory, "utf8");
    const mdx = page.match(/<meta name="design-mdx" content="([^"]+)">/);
    if (!mdx) throw Error("找不到内嵌 MDX");
    const source = Buffer.from(mdx[1], "base64").toString("utf8");
    if (input === "--extract") return process.stdout.write(source);
    const match = page.match(/<script type="application\/json" id="design-prototype">(.+?)<\/script>/s);
    if (!match) throw Error("找不到内嵌原型，仅提取 MDX 请用 --extract");
    const { html, guide } = JSON.parse(match[1]);
    return writeSources(args[0], [source, html, guide]);
  }
  const [mode = "--prototype"] = args;
  if (!input || !directory || args.length > 1 ||
      !["--prototype", "--prototype-only", "--text-only", "--api-only", "--frontend-only"].includes(mode))
    throw Error(usage);
  const source = fs.readFileSync(input, "utf8");
  const date = new Date().toLocaleDateString("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
  const doc = compile(source, date, mode);
  doc.standalone = mode === "--prototype-only";
  doc.plan = !doc.standalone;
  if (mode === "--prototype" || doc.standalone) {
    doc.prototype = json(readPrototype(path.dirname(input)));
    doc.frame = json(template("引导.html"));
    doc.stage = `<iframe class="prototype" title="${escape(doc.title)} · 交互原型" sandbox="allow-scripts allow-forms"></iframe>`;
  }
  const name = date + "-" + doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-");
  fs.mkdirSync(directory, { recursive: true });
  let prefix = name;
  const file = (ext) => path.join(directory, prefix + "-" + ext);
  for (let i = 2; ["方案.html", "API清单.md", "前端联调说明.html", "引导原型.html"].some((ext) => fs.existsSync(file(ext))); i++)
    prefix = name + "-" + i;
  const files = new Map();
  if (mode !== "--api-only") {
    const pages = [
      ["business", "read", "需求方案"], ["technical", "tech", "数据库设计"],
      ["interfaces", "api", "API 清单"], ["frontend", "integration", "前端联调说明"],
    ].filter(([key]) => doc[key]);
    const tabs = pages.map(([key, id, label], i) =>
      `<button role="tab" id="${key}" aria-controls="${id}" aria-selected="${i === 0}">${label}</button>`
    ).join("\n");
    const sections = (html) => html.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g,
      (_, key, body) => doc[key] ? sections(body) : "");
    const shell = sections(template("方案.html"));
    files.set(
      file(doc.standalone ? "引导原型.html" : doc.business ? "方案.html" : "前端联调说明.html"),
      fill(shell, {
        ...doc,
        tabs,
        frontendHidden: doc.business ? "hidden" : "",
        需求名称: escape(doc.title),
        业务模块: escape(doc.title),
        文件名前缀: escape(prefix),
        出稿日期: date,
        数据库Base64: base64(doc.databaseMd || ""),
        联调Base64: base64(doc.frontendMd || ""),
        清单Base64: base64(doc.api || ""),
        source: base64(doc.source),
      }),
    );
  }
  if (doc.api) files.set(file("API清单.md"), doc.api);
  for (const [dest, content] of files) {
    fs.writeFileSync(dest, content, { flag: "wx" });
    console.log(dest);
  }
}

try {
  main(...process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
