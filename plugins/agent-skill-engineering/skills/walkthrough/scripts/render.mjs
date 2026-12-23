import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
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
  Chapter: "at title",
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
  if (name === "Step") fail(node, "旧版 Step 请改编成视频镜头，按需用 Chapter 标记时间");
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

  const business = [],
    technical = [],
    interfaces = [],
    frontend = [],
    chapters = [],
    overview = [],
    checklist = [];
  const endpoints = new Set();
  let page = business,
    frontendStart,
    hasFlow = false,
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
    if (!n.props) {
      if (page === interfaces) checklist.push(raw(n));
      if (n.type === "heading" && n.depth === 2) {
        if (page.length) page.push("</section>");
        page.push(`<section id="s${++section}">`);
      } else if (!page.length) fail(n, "正文请以二级标题开始");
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
    if (n.name === "Chapter") {
      if (page !== business || page.length) fail(n, "Chapter 放在需求名称下、正文前");
      const at = Number(p.at);
      if (!Number.isFinite(at) || at < 0 || at <= chapters.at(-1)?.at)
        fail(n, "章节起点应为递增的非负秒数");
      chapters.push({ at, title: a.title });
      continue;
    }
    if (n.name !== "Api" && !page.length) fail(n, "组件前缺少二级标题");
    if (page === technical && !["Details", "Api"].includes(n.name)) fail(n, "业务组件应放在技术区之前");
    switch (n.name) {
      case "Flow":
        page.push(flow(n));
        hasFlow = true;
        break;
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
  if (["--video", "--text-only"].includes(mode) && !business.length) throw Error("缺少需求正文");
  if ((frontendStart !== undefined || mode === "--frontend-only") && !hasFlow)
    throw Error("前端联调说明需要 <Frontend /> 和调用图 Flow");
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
  if (mode === "--frontend-only")
    return { title, frontend: close(frontend), source: raw(heading) + "\n\n" + source.slice(frontendStart) };
  return { title, api, technical: close(technical), interfaces: close(interfaces),
    frontend: close(frontend), business: close(business), chapters, source };
}

// Only the explicit CLI argument may select a local media file. MDX stays static.
function embedVideo(filename, chapters) {
  const file = path.resolve(filename);
  const { streams, format } = JSON.parse(execFileSync("ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_type,codec_name:format=format_name,duration", "-of", "json", file,
  ]));
  if (streams.some((s) => s.codec_type === "audio")) throw Error("请用 ffmpeg -an 去除音轨后再嵌入");
  const duration = Number(format.duration);
  if (!format.format_name.split(",").includes("mp4") || streams.find((s) => s.codec_type === "video")?.codec_name !== "h264" || !(duration > 0))
    throw Error("请提供可播放的 H.264 MP4");
  if (chapters.at(-1)?.at >= duration) throw Error("章节起点超出视频时长");
  const poster = execFileSync("ffmpeg", [
    "-v", "error", "-nostdin", "-i", file, "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", "-f", "mjpeg", "pipe:1",
  ], { maxBuffer: 8 * 1024 * 1024 });
  const two = (value) => String(Math.floor(value)).padStart(2, "0");
  return {
    video: fs.readFileSync(file, "base64"),
    poster: poster.toString("base64"),
    chapters: chapters.map(({ at, title }) =>
      `<button data-time="${at}"><span>${two(at / 60)}:${two(at % 60)}</span>${title}</button>`
    ).join("\n      "),
  };
}

function main(input, directory, ...args) {
  if (directory && !args.length && ["--extract", "--extract-video"].includes(input)) {
    const pattern = input === "--extract"
      ? /<meta name="design-mdx" content="([^"]+)">/
      : /<video\s[^>]*?src="data:video\/mp4;base64,([^"]+)"/;
    const match = fs.readFileSync(directory, "utf8").match(pattern);
    if (!match) throw Error(input === "--extract" ? "找不到内嵌 MDX" : "找不到内嵌 MP4");
    return process.stdout.write(Buffer.from(match[1], "base64"));
  }
  const [mode, video] = args;
  const valid = mode === "--video" ? args.length === 2 && video : args.length === 1 && ["--text-only", "--api-only", "--frontend-only"].includes(mode);
  if (!input || !directory || !valid)
    throw Error("node render.mjs 源文件.mdx 输出目录 --video 讲解.mp4 | --text-only | --api-only | --frontend-only，或 --extract / --extract-video 方案.html");
  const source = fs.readFileSync(input, "utf8");
  const date = new Date().toLocaleDateString("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" });
  const doc = compile(source, date, mode);
  if (mode === "--video") Object.assign(doc, embedVideo(video, doc.chapters));
  const name = date + "-" + doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-");
  fs.mkdirSync(directory, { recursive: true });
  let prefix = name;
  const file = (ext) => path.join(directory, prefix + "-" + ext);
  for (let i = 2; ["方案.html", "API清单.md", "前端联调说明.html"].some((ext) => fs.existsSync(file(ext))); i++)
    prefix = name + "-" + i;
  const files = new Map();
  if (mode !== "--api-only") {
    const pages = [
      ["business", "read", "需求方案"], ["technical", "tech", "数据设计"],
      ["interfaces", "api", "API 清单"], ["frontend", "integration", "前端联调说明"],
    ].filter(([key]) => doc[key]);
    const tabs = pages.map(([key, id, label], i) =>
      `<button role="tab" id="${key}" aria-controls="${id}" aria-selected="${i === 0}">${label}</button>`
    ).join("\n");
    const sections = (html) => html.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g,
      (_, key, body) => doc[key] ? sections(body) : "");
    const shell = sections(template("方案.html"));
    files.set(
      file(doc.business ? "方案.html" : "前端联调说明.html"),
      fill(shell, {
        ...doc,
        tabs,
        frontendHidden: doc.business ? "hidden" : "",
        需求名称: escape(doc.title),
        业务模块: escape(doc.title),
        文件名前缀: escape(prefix),
        出稿日期: date,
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
