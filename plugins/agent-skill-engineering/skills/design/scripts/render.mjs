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
  if (node.type.startsWith("mdx")) fail(node, "仅支持独立成块的 Design 组件，代码或花括号请用反引号包裹");
  if (node.url && !/^(https?:\/\/|mailto:|#)/i.test(node.url))
    fail(node, "链接仅支持 https、http、mailto 和页内锚点");
  if (node.type === "image" || node.type === "imageReference") fail(node, "离线方案不加载外部图片");
  node.children?.forEach(checkMarkdown);
}

const fields = {
  Step: "phase title text from before to after",
  Role: "name scope",
  Scenario: "title role action benefit feature",
  Feature: "name",
  Check: "feature result",
  Technical: "",
  Interfaces: "",
  Details: "title code",
  Api: "title change method path caller",
};

function attributes(node) {
  const { name, attributes, children } = node;
  if (!Object.hasOwn(fields, name)) fail(node, `未知组件 ${name}`);
  const required = new Set(fields[name].split(" ").filter(Boolean));
  if (name === "Step") {
    if (attributes.some((a) => ["otherwise", "fallback"].includes(a.name))) {
      required.add("otherwise").add("fallback");
    } else required.add("action");
  }
  const props = {};
  for (const attr of attributes) {
    if (!required.delete(attr.name) || typeof attr.value !== "string" || !attr.value.trim())
      fail(node, `${name} 属性错误或重复：${attr.name}，请用非空字符串`);
    props[attr.name] = attr.value.trim();
  }
  if (required.size) fail(node, `${name} 缺少 ${[...required].join(", ")}`);
  if (["Details", "Api"].includes(name) !== Boolean(children.length))
    fail(node, `检查 ${name} 的正文或闭合方式`);
  children.forEach(checkMarkdown);
  return props;
}

function compile(source, date, apiOnly) {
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

  const business = [],
    technical = [],
    steps = [],
    overview = [],
    checklist = [];
  const endpoints = new Set();
  let page = business,
    interfaces = false,
    section = 0;
  const raw = (n) => source.slice(n.position.start.offset, n.position.end.offset);
  const body = (n) =>
    source.slice(n.children[0].position.start.offset, n.children.at(-1).position.end.offset);
  const link = (n, type, label) => {
    const id = ids[type].get(label);
    if (!id) fail(n, "未定义的角色或功能：" + label);
    return `href="#${id}"`;
  };
  for (const n of nodes) {
    if (!n.props) {
      if (interfaces) checklist.push(raw(n));
      if (n.type === "heading" && n.depth === 2) {
        if (page.length) page.push("</section>");
        page.push(`<section id="s${++section}">`);
      } else if (!page.length) fail(n, "正文请以二级标题开始");
      page.push(markdown([n]));
      continue;
    }
    const p = n.props;
    const a = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, escape(v)]));
    if (n.name === "Technical" || n.name === "Interfaces") {
      if (interfaces || (n.name === "Technical" && page === technical)) fail(n, "分区标记重复或顺序错误");
      page = technical;
      interfaces = n.name === "Interfaces";
      continue;
    }
    if (interfaces && n.name !== "Api") fail(n, "接口区只允许 Markdown 和 Api");
    if (n.name === "Step" && page === business) {
      const svg = fill(template(a.otherwise ? "branch.svg" : "flow.svg"), a);
      steps.push(
        `<template class="step"><div class="copy"><div class="label">${a.phase}</div><h2>${a.title}</h2><p>${a.text}</p></div>${svg}</template>`,
      );
      continue;
    }
    if (n.name !== "Api" && !page.length) fail(n, "组件前缺少二级标题");
    if (page === technical && !["Details", "Api"].includes(n.name)) fail(n, "业务组件应放在技术区之前");
    switch (n.name) {
      case "Role":
        page.push(`<dl><div><dt id="${ids.Role.get(p.name)}">${a.name}</dt><dd>${a.scope}</dd></div></dl>`);
        break;
      case "Feature":
        page.push(`<h3 id="${ids.Feature.get(p.name)}">${a.name}</h3>`);
        break;
      case "Scenario":
        page.push(`<div class="case"><div class="row"><b>${a.title}</b><a ${link(n, "Feature", p.feature)}>功能说明 ↗</a></div>
          <dl><div><dt>AS A</dt><dd><a ${link(n, "Role", p.role)}>${a.role}</a></dd></div>
          <div><dt>I WANT</dt><dd>${a.action}</dd></div><div><dt>SO THAT</dt><dd>${a.benefit}</dd></div></dl></div>`);
        break;
      case "Check":
        page.push(
          `<dl><div><dt><a ${link(n, "Feature", p.feature)}>${a.feature} ↗</a></dt><dd>${a.result}</dd></div></dl>`,
        );
        break;
      case "Details":
        page.push(
          `<details><summary><b>${a.title}</b><code>${a.code}</code></summary>${markdown(n.children)}</details>`,
        );
        break;
      case "Api": {
        if (!interfaces) fail(n, "Api 前需要 <Interfaces />");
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
  if (!apiOnly && !business.length) throw Error("缺少需求正文");
  if ((interfaces || apiOnly) && !overview.length) throw Error("接口区缺少 Api");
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
  return { title, api, technical: close(technical), business: close(business), steps: steps.join("\n") };
}

function main(input, directory, mode) {
  if (!input || !directory || ![undefined, "--api-only"].includes(mode))
    throw Error("node render.mjs 源文件.mdx 输出目录 [--api-only] 或 node render.mjs --extract 方案.html");
  if (input === "--extract") {
    const match = fs.readFileSync(directory, "utf8").match(/<meta name="design-mdx" content="([^"]+)">/);
    if (!match) throw Error("找不到内嵌 MDX");
    return process.stdout.write(Buffer.from(match[1], "base64"));
  }
  const source = fs.readFileSync(input, "utf8");
  const date = new Date().toLocaleDateString("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
  const doc = compile(source, date, mode === "--api-only");
  const name = date + "-" + doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-");
  fs.mkdirSync(directory, { recursive: true });
  let prefix = name;
  const file = (ext) => path.join(directory, prefix + "-" + ext);
  for (let i = 2; ["方案.html", "API清单.md"].some((ext) => fs.existsSync(file(ext))); i++)
    prefix = name + "-" + i;
  const files = new Map();
  if (!mode) {
    const shell = template("方案.html").replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, key, html) =>
      doc[key] ? html : "",
    );
    files.set(
      file("方案.html"),
      fill(shell, {
        ...doc,
        需求名称: escape(doc.title),
        业务模块: escape(doc.title),
        文件名前缀: escape(prefix),
        出稿日期: date,
        清单Base64: base64(doc.api),
        source: base64(source),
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
