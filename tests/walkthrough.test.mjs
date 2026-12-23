import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const skill = fileURLToPath(new URL("../plugins/agent-skill-engineering/skills/walkthrough/", import.meta.url));
const example = fs.readFileSync(path.join(skill, "templates/方案.mdx"), "utf8");
function download(page, suffix) {
  const files = [...page.matchAll(/download="([^"]+)" href="data:text\/markdown;charset=utf-8;base64,([^"]+)"/g)];
  const file = files.find(([, name]) => name.endsWith(suffix));
  assert.ok(file, suffix);
  return Buffer.from(file[2], "base64").toString();
}

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walkthrough "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [path.join(skill, "scripts/render.mjs"), ...args], {
      cwd: dir,
      encoding: "utf8",
    });
  return {
    dir,
    run,
    render(source, ...args) {
      fs.writeFileSync(path.join(dir, "input.mdx"), source);
      const result = run("input.mdx", dir, ...args);
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim().split("\n");
    },
  };
}

test("离线方案与下载清单同源，提取后重出不覆盖原稿", (t) => {
  const { run, render } = workspace(t);
  const extra = example.slice(example.indexOf("<Api "), example.indexOf("<Frontend />"));
  const source = example.replace("<Frontend />", extra.replace("POST", "GET") + "<Frontend />");
  const [html, api] = render(source, "--text-only");
  const page = fs.readFileSync(html, "utf8");
  const list = fs.readFileSync(api, "utf8");
  assert.ok(page.includes('download="' + path.basename(api) + '"'));
  assert.equal(download(page, "API清单.md"), list);
  const database = download(page, "数据库设计.md");
  const frontend = download(page, "前端联调说明.md");
  assert.match(database, /owner_id/);
  assert.doesNotMatch(database, /<Details|<Technical|POST |<Frontend/);
  assert.match(frontend, /POST \/reservations/);
  assert.doesNotMatch(frontend, /owner_id|<Frontend|<Flow|接口总览/);
  assert.match(page, /02　提交预约/);
  assert.match(list, /## 02　提交预约/);
  assert.match(page, /href="#feature-1"/);
  assert.match(page, /<h2>角色与使用场景<\/h2>/);
  assert.equal(page.match(/<th scope="row">/g).length, 4);
  assert.doesNotMatch(page, /AS A|I WANT|SO THAT/);
  const legacy = source.replace("角色与使用场景", "参与角色").replace("<Scenario ", "## 使用场景\n\n<Scenario ");
  const [old] = render(legacy.replace("# 会议室预约", "# 旧稿"), "--text-only");
  const merged = fs.readFileSync(old, "utf8");
  assert.match(merged, /<h2>角色与使用场景<\/h2>/);
  assert.doesNotMatch(merged, /<h2>使用场景<\/h2>/);
  assert.doesNotMatch(page, /undefined|\{\{/);
  const recovered = run("--extract", html).stdout;
  assert.equal(recovered, source);
  const [next] = render(recovered.replace("查空闲", "查看空闲"), "--text-only");
  assert.match(next, /-2-方案.html$/);
  assert.equal(fs.readFileSync(html, "utf8"), page);
});

test("按需只出需求或清单，拒绝悬空引用和可执行表达式", (t) => {
  const { render } = workspace(t);
  const [business, tech] = example.split("<Technical />");
  assert.throws(() => render(business), /原型.html.*--init/);
  const files = render(business, "--text-only");
  assert.equal(files.length, 1);
  assert.doesNotMatch(fs.readFileSync(files[0], "utf8"), /id="tech"|download=|id="technical"|<video/);
  const api = render("# 接口\n\n" + tech.slice(tech.indexOf("<Interfaces />")), "--api-only");
  assert.equal(api.length, 1);
  assert.match(api[0], /API清单.md$/);
  assert.throws(() => render(business.replace('role="员工"', 'role="未知"'), "--text-only"), /未定义/);
  assert.throws(() => render(business + "\n{1+1}\n", "--text-only"), /反引号/);
});

test("脚手架按场景生成离线原型，单独预览与整份方案均能取回可编辑源稿", (t) => {
  const { dir, run } = workspace(t);
  const project = path.join(dir, "方案 初稿");
  const read = (name, folder = project) => fs.readFileSync(path.join(folder, name), "utf8");
  const mdx = path.join(project, "方案.mdx");
  assert.equal(run("--init", project).status, 0);
  assert.equal(read("方案.mdx"), example);
  const guide = JSON.parse(read("引导.json"));
  assert.deepEqual(guide.map(s => s.title), ["查空闲", "预约", "查预约", "取消预约"]);
  guide[0].steps[0].notes[0][1] = '提示</script><script>unexpected()</script>';
  fs.writeFileSync(path.join(project, "引导.json"), JSON.stringify(guide));
  fs.appendFileSync(path.join(project, "原型.html"), '<div>{{stage}} & $& <!--guide--></div>');
  assert.match(run("--init", project).stderr, /未覆盖/);
  const result = run(mdx, dir);
  assert.equal(result.status, 0, result.stderr);
  const [html, api] = result.stdout.trim().split("\n");
  const page = fs.readFileSync(html, "utf8");
  assert.match(page, /<iframe [^>]*sandbox="allow-scripts allow-forms"/);
  assert.ok(page.indexOf("<iframe ") < page.indexOf("<article>"));
  assert.match(page, /default-src 'none'.*form-action 'none'/);
  assert.match(page, /data.file instanceof File[^]*navigator.userActivation.isActive/);
  assert.doesNotMatch(page, /<video|<script>unexpected|allow-same-origin|<div>\{\{stage\}\}/);
  assert.doesNotMatch(fs.readFileSync(api, "utf8"), /引导原型|base64/);
  const copy = path.join(dir, "改稿");
  assert.equal(run("--unpack", html, copy).status, 0);
  for (const file of ["方案.mdx", "原型.html", "引导.json"]) assert.equal(read(file, copy), read(file));
  assert.match(run("--unpack", html, copy).stderr, /未覆盖/);
  const preview = run(path.join(copy, "方案.mdx"), dir, "--prototype-only");
  assert.equal(preview.status, 0, preview.stderr);
  const name = preview.stdout.trim();
  assert.match(name, /引导原型\.html$/);
  const standalone = fs.readFileSync(name, "utf8");
  assert.match(standalone, /<iframe /);
  for (const output of [page, standalone]) {
    assert.doesNotMatch(output, /\.prototype\s*\{[^}]*max-height|Math.min\(4000/);
    assert.match(output, /frame.style.height = Math.ceil\(data.height\)/);
  }
  assert.doesNotMatch(standalone, /<article>|<header>|数据设计|API 清单|<video/);
  assert.equal(run("--extract", name).stdout, "# 会议室预约\n");
  assert.equal(run("--unpack", name, path.join(dir,"预览")).status, 0);
  assert.equal(read("引导.json", path.join(dir,"预览")), read("引导.json"));
  for (const [bad, message] of [
    [[], /至少需要一个/],
    [[guide[0],guide[0]], /不重复/],
    [[{ title:"操作", steps:[{ notes:[["#x"]] }] }], /第 1 步.*notes/],
    [[{ title:"操作", steps:[guide[0].steps[0],guide[0].steps[0]] }], /第 2 步.*when/],
  ]) {
    fs.writeFileSync(path.join(project, "引导.json"), JSON.stringify(bad));
    assert.match(run(mdx, dir).stderr, message);
  }
  assert.equal(run(mdx, dir, "--text-only").status, 0);
});

test("前端联调与 API 可独立选择，单发联调时连内嵌源稿也隔离", (t) => {
  const { run, render } = workspace(t);
  const [plan, notes] = example.split("<Frontend />");
  const front = "<Frontend />" + notes;
  const requirements = plan.split("<Technical />")[0];
  const [combined, list] = render(example, "--text-only");
  assert.doesNotMatch(fs.readFileSync(list, "utf8"), /Flow|Frontend|无需解析/);
  assert.match(fs.readFileSync(combined, "utf8"), /id="integration"/);
  const [apiPlan] = render(plan, "--text-only");
  assert.doesNotMatch(fs.readFileSync(apiPlan, "utf8"), /id="integration"/);
  const files = render(requirements + front, "--text-only");
  assert.equal(files.length, 1);
  assert.doesNotMatch(fs.readFileSync(files[0], "utf8"), /id="api"|API清单.md|数据库设计.md|id="tech"/);
  const [only] = render(example, "--frontend-only");
  const html = fs.readFileSync(only, "utf8");
  assert.match(only, /前端联调说明.html$/);
  assert.doesNotMatch(html, /<figure class="flow"/);
  assert.equal(download(html, "前端联调说明.md"), download(fs.readFileSync(combined, "utf8"), "前端联调说明.md"));
  const simple = "# 列表改动\n\n<Frontend />\n\n年度列表新增评价结论列，展示 `rows[].evaConclusion`。";
  const [small] = render(simple, "--frontend-only");
  assert.match(download(fs.readFileSync(small, "utf8"), "前端联调说明.md"), /evaConclusion/);
  const flow = simple + "\n\n<Flow>\n\n1. 查询\n2. 展示\n\n- **失败** 重试\n\n</Flow>";
  const [withFlow] = render(flow, "--frontend-only");
  const diagram = fs.readFileSync(withFlow, "utf8");
  assert.match(diagram, /<figure class="flow"[^>]*><ol>[^]*<ul>/);
  assert.match(download(diagram, "前端联调说明.md"), /1\. 查询\n2\. 展示/);
  assert.doesNotMatch(download(diagram, "前端联调说明.md"), /<Flow/);
  assert.doesNotMatch(html, /<video|数据模型|id="read"|API 清单|undefined|\{\{/);
  const recovered = run("--extract", only).stdout;
  assert.equal(recovered, "# 会议室预约\n\n" + front);
  assert.equal(render(recovered, "--frontend-only").length, 1);
  assert.throws(() => render(plan, "--frontend-only"), /Frontend/);
  assert.throws(() => render(flow.replace("1. 查询", "查询"), "--frontend-only"), /Flow/);
});
