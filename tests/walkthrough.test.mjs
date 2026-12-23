import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const skill = fileURLToPath(new URL("../plugins/agent-skill-engineering/skills/walkthrough/", import.meta.url));
const example = fs.readFileSync(path.join(skill, "templates/方案.mdx"), "utf8");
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
  const source = example.replace("<Frontend />", extra.replace("PATCH", "GET") + "<Frontend />");
  const [html, api] = render(source, "--text-only");
  const page = fs.readFileSync(html, "utf8");
  const list = fs.readFileSync(api, "utf8");
  assert.ok(page.includes('download="' + path.basename(api) + '"'));
  assert.equal(Buffer.from(page.match(/;base64,([^"]+)/)[1], "base64").toString(), list);
  assert.match(page, /02　保存偏好/);
  assert.match(list, /## 02　保存偏好/);
  assert.match(page, /href="#feature-1"/);
  assert.doesNotMatch(page, /undefined|\{\{/);
  const recovered = run("--extract", html).stdout;
  assert.equal(recovered, source);
  const [next] = render(recovered.replace("关闭提醒", "停用提醒"), "--text-only");
  assert.match(next, /-2-方案.html$/);
  assert.equal(fs.readFileSync(html, "utf8"), page);
});

test("按需只出需求或清单，拒绝悬空引用和可执行表达式", (t) => {
  const { render } = workspace(t);
  const [business, tech] = example.split("<Technical />");
  assert.throws(() => render(business), /--video/);
  const files = render(business, "--text-only");
  assert.equal(files.length, 1);
  assert.doesNotMatch(fs.readFileSync(files[0], "utf8"), /id="tech"|download=|id="technical"|<video/);
  const api = render("# 接口\n\n" + tech.slice(tech.indexOf("<Interfaces />")), "--api-only");
  assert.equal(api.length, 1);
  assert.match(api[0], /API清单.md$/);
  assert.throws(() => render(business.replace('role="用户"', 'role="未知"'), "--text-only"), /未定义/);
  assert.throws(() => render(business + "\n{1+1}\n", "--text-only"), /反引号/);
});

test("真实无声 MP4 可离线取回，章节指向成片，拒绝音轨和越界时间", (t) => {
  if (["ffmpeg", "ffprobe"].some((tool) => spawnSync(tool, ["-version"]).error?.code === "ENOENT"))
    return t.skip("视频编译需要 FFmpeg 和 ffprobe");
  const { dir, render } = workspace(t);
  const encode = (...args) => {
    const result = spawnSync("ffmpeg", ["-v", "error", "-nostdin", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  const file = "讲解 视频.mp4";
  encode("-f", "lavfi", "-i", "testsrc2=size=96x54:rate=2:duration=18", "-an", "-c:v", "libx264", file);
  const [html, api] = render(example, "--video", file);
  const page = fs.readFileSync(html, "utf8");
  const mp4 = fs.readFileSync(path.join(dir, file));
  assert.match(page, /<video [^>]*controls[^>]*poster="data:image\/jpeg;base64,/);
  assert.ok(page.indexOf("<video ") < page.indexOf("<article>"));
  assert.deepEqual(Buffer.from(page.match(/src="data:video\/mp4;base64,([^"]+)"/)[1], "base64"), mp4);
  assert.deepEqual([...page.matchAll(/<button data-time="([\d.]+)"/g)].map((m) => Number(m[1])), [0, 3, 10, 16]);
  assert.doesNotMatch(fs.readFileSync(api, "utf8"), /<Chapter|base64/);
  const extracted = spawnSync(process.execPath, [path.join(skill, "scripts/render.mjs"), "--extract-video", html]);
  assert.deepEqual(extracted.stdout, mp4);
  assert.throws(() => render(example.replace('at="16"', 'at="18"'), "--video", file), /超出/);
  assert.throws(() => render(example.replace('at="16"', 'at="9"'), "--video", file), /递增/);
  encode("-i", file, "-f", "lavfi", "-i", "anullsrc", "-t", "18", "-c:v", "copy", "-c:a", "aac", "sound.mp4");
  assert.throws(() => render(example, "--video", "sound.mp4"), /音轨/);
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
  assert.doesNotMatch(fs.readFileSync(files[0], "utf8"), /id="api"|download=|id="tech"/);
  const [only] = render(example, "--frontend-only");
  const html = fs.readFileSync(only, "utf8");
  assert.match(only, /前端联调说明.html$/);
  assert.match(html, /<figure class="flow"[^>]*><ol>[^]*<ul>/);
  assert.doesNotMatch(html, /<video|数据模型|id="read"|API 清单|undefined|\{\{/);
  const recovered = run("--extract", only).stdout;
  assert.equal(recovered, "# 修改通知偏好\n\n" + front);
  assert.equal(render(recovered, "--frontend-only").length, 1);
  assert.throws(() => render(plan, "--frontend-only"), /Flow/);
  assert.throws(() => render(example.replace("1. 关闭邮件提醒", "关闭邮件提醒"), "--text-only"), /Flow/);
});
