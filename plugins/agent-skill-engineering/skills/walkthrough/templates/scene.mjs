import { Path2D } from "@napi-rs/canvas";

// 每帧从时间直接求位置，单独预览任意时刻也能得到同一画面。
export const duration = 21;
const navy = "#142044", cream = "#fff9ec", yellow = "#ffdb78", red = "#ff957b", mint = "#75edce";
function progress(t, start, end) {
  const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

export function draw(ctx, t) {
  function label(text, x, y, size, color = cream) {
    ctx.font = `bold ${size}px "Hiragino Sans GB", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  function box(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function shape(path, color) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  function at(x, y, scale, paint) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    paint();
    ctx.restore();
  }

  const sky = ctx.createLinearGradient(0, 0, 0, 900);
  [navy, "#355598", "#6986c7", "#202856", "#0f1536"].forEach((color, i) => sky.addColorStop(i / 4, color));
  box(0, 0, 1600, 900, 0, sky);
  for (let i = 1; i < 96; i++) {
    const r = i % 4 + 1;
    box((i * 479) % 1600, (i * i * 131) % 730, r, r, r / 2, "#ffffff70");
  }
  shape("M0 626 Q342 491 840 665 T1600 535 V900 H0Z", "#17204c70");
  shape("M0 589 Q325 749 878 654 T1600 653 V900 H0Z", "#131b437a");

  function envelope(x, y, scale) {
    at(x, y, scale, () => {
      ctx.rotate(-0.13);
      box(-87, -59, 174, 118, 12, "#ffa742");
      shape("M-85 54 L0 -9 L85 54Z", "#ffca62");
      shape("M-85 -57 H85 L0 11Z", "#ffecb4");
      box(-15, -8, 30, 30, 15, "#f36a49");
      for (let i = 0; i < 3; i++) box(-151 - i * 15, -25 + 25 * i, 48 + i * 13, 6, 3, yellow);
    });
  }
  function mailbox(received) {
    box(1171, 480, 68, 185, 10, "#a15846");
    box(1182, 480, 15, 185, 7, "#e98853");
    box(1061, 646, 287, 20, 10, "#15245188");
    box(1002, 322, 390, 247, [102, 100, 20, 20], "#abcaff");
    box(1130, 353, 262, 216, [0, 77, 20, 20], "#5486ed");
    box(994, 322, 245, 247, [120, 120, 21, 21], "#e4ecff");
    box(1033, 411, 166, 33, 15, navy);
    box(1053, 473, 126, 56, 10, "#c3d8fb");
    label("收件箱", 1116, 503, 29, navy);
    at(1308, 443, 1, () => {
      ctx.rotate(Math.PI * (1 - received) / 2);
      box(-9, -172, 18, 181, 9, "#ff613c");
      box(-9, -172, 78, 55, 9, "#ff7650");
    });
    box(1287, 422, 42, 42, 21, "#eeeaff");
    if (received > 0) at(1430, 328, received, () => {
      box(-49, -49, 98, 98, 49, "#fb4f42");
      label("1", 0, 4, 54);
    });
  }
  function scene(off, saved, failed, flight) {
    box(163, 254, 500, 384, 30, "#0e143e50");
    box(163, 240, 500, 384, 30, cream);
    label("通知设置", 413, 299, 35, navy);
    box(193, 348, 440, 2, 1, "#cecbd3");
    label("邮件提醒", 319, 417, 42, navy);
    box(467, 381, 143, 72, 36, off > 0.5 ? "#a4abc1" : "#2567ff");
    box(544 - 71 * off, 387, 60, 60, 30, "#ffffff");
    const message = failed ? "保存失败，请重试" : saved ? "已保存" : "保存";
    box(211, 497, 404, 88, 19, failed ? "#ffdcd0" : saved ? "#b0f6df" : "#285cde");
    label(message, 413, 542, 35, failed ? "#ac3314" : saved ? navy : cream);
    mailbox(saved ? 0 : progress(flight, .78, 1));
    const value = saved ? "已关闭" : "仍开启";
    box(1000, 193, 390, 78, 39, navy);
    label("发信设置 · " + value, 1195, 235, 36, saved ? mint : yellow);
    if (flight > 0) {
      const x = 747 + (saved ? 83 : 367) * flight;
      const scale = saved ? 1 - progress(flight, .74, 1) : 1 - progress(flight, .6, 1);
      envelope(x, 430 - 58 * Math.sin(Math.PI * flight), scale);
      if (saved) {
        box(920, 361, 14, 148, 7, mint);
        if (flight > .9) label("不发送", 809, 468, 40, mint);
      }
    }
  }

  if (t < 3) {
    label("开关都关了，怎么还收到邮件？", 800, 97, 66);
    scene(1, false, true, progress(t, .36, 1.78));
    label("看右边，发信设置还开着", 800, 774, 46, yellow);
  } else if (t < 16) {
    const retry = t >= 10, time = retry ? t - 10 : t - 3;
    const click = retry ? 1 : 2.2;
    const result = time > click + .55;
    const off = retry ? 1 : progress(time, .64, 1.06);
    label(retry ? "再保存一次，这回成功了" : "关掉开关，再点保存", 800, 97, 66);
    scene(off, retry && result, !retry && result, progress(time, click + 1.43, click + 2.95));
    if (time < click + .5) {
      const down = retry ? 1 : progress(time, 1.08, 1.96);
      at(549 - down * 98, 421 + down * 124, 1 - .2 * Math.max(0, 1 - Math.abs(time - click) * 6), () => {
        const path = new Path2D("M0 0 L4 68 L21 51 L36 81 L51 74 L35 45 L60 43Z");
        ctx.strokeStyle = "white";
        ctx.lineWidth = 7;
        ctx.stroke(path);
        ctx.fillStyle = navy;
        ctx.fill(path);
      });
    }
    const note = retry ? "这次关成功了，下一封就不发了" : "保存失败，下一封仍按原设置发送";
    label(result ? note : "发信时，看的是上次保存的设置", 800, 774, 45, result && retry ? mint : yellow);
  } else {
    label("同一个开关，差在有没有保存成功", 800, 107, 64);
    const flight = progress(t, 16.4, 18.65);
    for (const [x, saved] of [[402, false], [1198, true]]) {
      at(x - 435, 190, .55, () => scene(1, saved, !saved, flight));
      label(saved ? "保存成功" : "保存失败", x, 229, 40, saved ? mint : red);
      if (flight === 1) label(saved ? "新邮件不再发送" : "新邮件照常送达", x, 667, 51);
    }
  }
}
