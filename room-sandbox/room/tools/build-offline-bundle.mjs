/**
 * 构建小屋的「离线包」—— 让 room-sandbox 在 file:// 下也能跑。
 *
 * 为什么需要 (2026-12-07):
 *   本地文件版 (双击 index.html) 用的是 file:// 协议, 浏览器有三条硬限制:
 *     ① <script type="module"> → CORS 拦截 (origin 是 null), 根本不执行
 *     ② XHR / fetch 读本地文件 → NetworkError / Failed to fetch
 *     ③ 宿主页读 iframe 内部 → SecurityError (跨源)
 *   ①③ 靠改加载方式解决; ② 的解法是【把 JSON 内联成 blob: URL】——
 *      实测 file:// 下 XHR/fetch 读 data: URI 和 blob: URL 都返回 200。
 *
 * 这个脚本做两件事:
 *   1. room/room-bundle.js —— 把 main.js / RoomServiceClient.js / scenes/RoomScene.js
 *      三个 ES module 拼成一个 classic script (IIFE)。
 *      为什么能拼: 这三个文件只有 2 个 import + 2 个 export class,
 *      没有 top-level await、没有 import.meta、没有 export default。
 *   2. room/room-data.js —— 把所有运行时要用 fetch/XHR 读的 JSON 内联成
 *      window.__ROOM_DATA__ = { "<原始 URL>": "<JSON 文本>" }。
 *
 * ⚠️ RoomScene.js / main.js / RoomServiceClient.js 本身【一个字节都不改】——
 *    离线能力全靠 room-offline-patch.js 在运行时接管 Phaser loader + fetch。
 *
 * 用法: node room/tools/build-offline-bundle.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOM = path.resolve(HERE, "..");          // room-sandbox/room
const SANDBOX = path.resolve(ROOM, "..");       // room-sandbox

// ---------------------------------------------------------------- 1. 拼 classic bundle
function stripExports(src, label) {
  const before = src;
  // export class X  ->  class X
  src = src.replace(/^export\s+(class\s+)/gm, "$1");
  // export function / export const / export let  ->  去掉 export
  src = src.replace(/^export\s+(function|const|let|var)\s+/gm, "$1 ");
  if (src === before) console.log(`  (${label} 没有 export 语句)`);
  return src;
}

function stripImports(src, label) {
  const lines = src.split("\n");
  const kept = lines.filter((line) => {
    const t = line.trim();
    if (/^import\s+.*from\s+["'].*["'];?$/.test(t)) return false;
    if (/^import\s+["'].*["'];?$/.test(t)) return false;
    return true;
  });
  console.log(`  (${label} 去掉 ${lines.length - kept.length} 行 import)`);
  return kept.join("\n");
}

// module 模式下每个文件有独立作用域, RoomScene.js 和 main.js 各自都写了
// `const Phaser = globalThis.Phaser;` —— 拼进同一个 IIFE 就撞名了。
// 保留第一处 (RoomScene.js 的), 后面的去掉; 值本来就是同一个 globalThis.Phaser。
const seen = { phaser: false };
function dedupePhaser(src, label) {
  if (!seen.phaser) {
    if (/^\s*const\s+Phaser\s*=/m.test(src)) {
      seen.phaser = true;
      return src;
    }
    return src;
  }
  const out = src.replace(/^\s*const\s+Phaser\s*=\s*globalThis\.Phaser;\s*$/m, "");
  if (out !== src) console.log(`  (${label} 去掉重复的 Phaser 声明)`);
  return out;
}

console.log("=== 1. 拼 classic bundle ===");
const sceneSrc = dedupePhaser(stripExports(
  fs.readFileSync(path.join(ROOM, "scenes", "RoomScene.js"), "utf8"), "RoomScene.js"), "RoomScene.js");
const clientSrc = dedupePhaser(stripExports(
  fs.readFileSync(path.join(ROOM, "RoomServiceClient.js"), "utf8"), "RoomServiceClient.js"), "RoomServiceClient.js");
const mainSrc = dedupePhaser(stripImports(
  fs.readFileSync(path.join(ROOM, "main.js"), "utf8"), "main.js"), "main.js");

const bundle = [
  "/**",
  " * 花园小屋 —— classic bundle (自动生成, 别手改!)",
  " *",
  " * 由 room/tools/build-offline-bundle.mjs 生成。",
  " * 源文件: room/scenes/RoomScene.js + room/RoomServiceClient.js + room/main.js",
  " *",
  " * 为什么拼成一个 IIFE: file:// 下 <script type=\"module\"> 会被 CORS 拦死",
  " * (origin 是 null), 三个 module 必须降级成 classic script 才能在本地文件版跑。",
  " *",
  " * 改完源文件后重新跑: node room/tools/build-offline-bundle.mjs",
  " */",
  "(function () {",
  "'use strict';",
  "",
  "/* ==================== room/scenes/RoomScene.js ==================== */",
  sceneSrc,
  "",
  "/* ==================== room/RoomServiceClient.js ==================== */",
  clientSrc,
  "",
  "/* ==================== room/main.js ==================== */",
  mainSrc,
  "",
  "})();",
  "",
].join("\n");

const bundlePath = path.join(ROOM, "room-bundle.js");
fs.writeFileSync(bundlePath, bundle, "utf8");
console.log(`  写出 room-bundle.js  ${(bundle.length / 1024).toFixed(0)} KB`);

// ---------------------------------------------------------------- 2. 内联 JSON 数据
// key 必须和代码里 load/fetch 的 URL 对得上 (patch 层先精确匹配, 再按 path 匹配)
const ROOM_IDS = ["home", "bedroom", "study", "bathroom", "garden"];
const DATA_ENTRIES = [
  ["room/data/bundle.json", "room/data/bundle.json?v=1"],
  ["room/assets/room-v2/config/furniture-manifest.json", null],
  // 2026-12-19 S2a: 菜畦配置 (6 个坑的坐标 + 贴图映射) —— room-vegplot.js 会 fetch 它
  ["room/assets/room-v2/config/veg-plot-config.json", null],
  ["room/assets/room-v2/config/character-pack.json", "room/assets/room-v2/config/character-pack.json?v=pose30"],
  ["room/assets/room-v2/config/action-pack.json", "room/assets/room-v2/config/action-pack.json?v=pose28"],
];
for (const id of ROOM_IDS) {
  DATA_ENTRIES.push([
    `room/data/rooms/${id}/initial-state.json`,
    `room/data/rooms/${id}/initial-state.json?v=9`,
  ]);
  DATA_ENTRIES.push([
    `room/data/rooms/${id}/room-map.json`,
    `room/data/rooms/${id}/room-map.json?v=3`,
  ]);
}

console.log("\n=== 2. 内联 JSON 数据 ===");
const dataObj = {};
let missing = 0;
for (const [rel, urlAlias] of DATA_ENTRIES) {
  const abs = path.join(SANDBOX, rel);
  if (!fs.existsSync(abs)) { console.error("  !! 缺文件:", rel); missing += 1; continue; }
  const raw = fs.readFileSync(abs, "utf8");
  // 压缩 JSON (去掉换行/缩进) —— Tiled 解析不受影响, 但内联进 JS 后体积能降到 1/4 左右
  // (room-map.json 是带缩进的扁平数组, 不压的话 1.7MB 的 room-data.js 里有 1.4MB 是空白)
  let packed;
  try {
    packed = JSON.stringify(JSON.parse(raw));
  } catch (e) {
    console.error("  !! JSON 解析失败, 原样内联:", rel, e.message);
    packed = raw;
  }
  dataObj[urlAlias || rel] = packed;
  // 同一文件的带 query 别名也要有 (RoomScene 用的是带 ?v= 的那个)
  if (urlAlias) dataObj[rel] = packed;
  console.log(`  ${rel}  ${(raw.length / 1024).toFixed(1)} KB -> ${(packed.length / 1024).toFixed(1)} KB`);
}
if (missing) { console.error(`\n有 ${missing} 个数据文件缺失, 中止`); process.exit(1); }

const dataFile = [
  "/**",
  " * 花园小屋 —— 内联数据 (自动生成, 别手改!)",
  " *",
  " * 由 room/tools/build-offline-bundle.mjs 生成。",
  " *",
  " * 为什么需要: file:// 下 XHR/fetch 读本地文件必失败 (NetworkError / Failed to fetch),",
  " * 所以把所有运行时要读的 JSON 直接内联进来, 由 room-offline-patch.js 变成 blob: URL",
  " * 再喂给 Phaser 的 loader。",
  " *",
  " * 改完种子 / 配置后重新跑: node room/tools/build-offline-bundle.mjs",
  " */",
  "window.__ROOM_DATA__ = " + JSON.stringify(dataObj) + ";",
  "",
].join("\n");

const dataPath = path.join(ROOM, "room-data.js");
fs.writeFileSync(dataPath, dataFile, "utf8");
console.log(`\n  写出 room-data.js  ${(dataFile.length / 1024).toFixed(0)} KB  (${Object.keys(dataObj).length} 个 key)`);

// ---------------------------------------------------------------- 3. 自检
console.log("\n=== 3. 自检 ===");
const checks = [
  ["room-bundle.js 没有残留 import", !/^\s*import\s/m.test(bundle)],
  ["room-bundle.js 没有残留 export", !/^\s*export\s/m.test(bundle)],
  ["room-bundle.js 里 class RoomScene 在", bundle.includes("class RoomScene extends Phaser.Scene")],
  ["room-bundle.js 里 class RoomServiceClient 在", bundle.includes("class RoomServiceClient")],
  ["room-data.js 是合法 JS (window.__ROOM_DATA__ 赋值)", dataFile.includes("window.__ROOM_DATA__ = {")],
];
let bad = 0;
for (const [name, ok] of checks) {
  console.log(`  ${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) bad += 1;
}
if (bad) process.exit(1);
console.log("\n完成。下一步: 确认 room-sandbox/index.html 引用了 room-data.js / room-offline-patch.js / room-bundle.js");
