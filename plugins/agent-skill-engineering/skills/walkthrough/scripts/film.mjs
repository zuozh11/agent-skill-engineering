// Copy next to an authored scene.mjs and run in the temporary production directory.
import { createCanvas } from "@napi-rs/canvas";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { draw, duration } from "./scene.mjs";

const fps = 60;
const canvas = createCanvas(1920, 1080);
const ctx = canvas.getContext("2d");
ctx.scale(1.2, 1.2);
if (!(Number.isFinite(duration) && duration > 0)) throw Error("duration 应为正数，单位为秒");

function frame(time) {
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 1600, 900);
  draw(ctx, time);
  ctx.restore();
}

async function render() {
  const ffmpeg = spawn("ffmpeg", [
    "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", "1920x1080",
    "-framerate", String(fps), "-i", "pipe:0", "-an", "-vf",
    "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
    "-c:v", "libx264", "-preset", "fast", "-crf", "17", "-g", String(fps * 2),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-movflags", "+faststart", "movie.mp4",
  ], { stdio: ["pipe", "inherit", "inherit"] });
  function* frames() {
    for (let i = 0; i < Math.ceil(duration * fps); i++) {
      frame(i / fps);
      yield Buffer.from(canvas.data());
    }
  }
  const [[code]] = await Promise.all([once(ffmpeg, "close"), pipeline(frames(), ffmpeg.stdin)]);
  if (code !== 0) throw Error("FFmpeg 编码失败");
  console.log("movie.mp4");
}

const [mode, seconds] = process.argv.slice(2);
if (!mode) await render();
else if (mode === "--frame" && Number(seconds) >= 0 && Number(seconds) < duration) {
  frame(Number(seconds));
  fs.writeFileSync(`frame-${seconds}.png`, canvas.toBuffer("image/png"));
} else throw Error("用法：node film.mjs [--frame 秒数]");
