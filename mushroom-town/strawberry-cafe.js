// 蘑菇小镇 · 糖糖的草莓餐厅 (0.2.50, 2027-01-02)
//
//   来源: room-mcp-kit/local-assets/房屋素材/糖糖的草莓餐厅-完整包.zip 的 scene.js (84 个 part 的程序化网格)
//     → 离线量化成 mushroom-town/models/strawberry-cafe.bin (7.72MB, 10 块) + 本文件的 CHUNKS 表;
//     不引 GLTFLoader / 不用 glb; 原查看器 (viewer.js) 的 整栋/一楼/二楼/复位 按钮、拖拽/滚轮视角、灯池 shader 一个都不接。
//   用户原话: 「把这个放到棉花糖树屋街对面的空草地上, 按钮交互不要, 内部空间要打通, 我和AI的小人, 宠物要能进的去」。
//
//   模型: 右手系, Y 朝上, 本地 +z = 店门方向 (跟 town.js buildPlace 的「本地 +z 朝路」同一套), 单位米;
//     草地岛 r 5.57 (顶 0.24) / 一楼地板 0.49 / 二楼地板 3.54 / 弧形楼梯 16 级 (a 1.15→2.50 rad, r 2.31..3.29, 升 3.05);
//     二楼在 a∈[1.51, 2.50] & r∈[2.31, 3.66] 是楼梯洞口 (扇形); 外墙内表面 r≈3.40, 正面门洞 |a|<0.298 (本地 x ±1.0).
//   材质: MeshStandardMaterial + 顶点色 (跟 home-extras / cotton 同一套: 昼夜 / 天气 / 雾 / 影子全走镇上同一套灯光);
//     分 7 桶: inner 一楼室内/家具/地板/楼梯/草地(不动) · shell 外墙+屋顶(有人进屋 → 渐隐成 0.18 透视) ·
//              upper 二楼整层 (楼板/楼梯口/扶栏/家具/二楼吊灯: 人进一楼 → 渐隐成 0.14, 人在二楼 → 不隐, 隐外墙就能俯看二楼) ·
//              upglow 二楼灯泡 (跟 upper 一起渐隐, 入夜自发光) · glass 橱窗玻璃/甜点柜玻璃 · door 一楼弧顶玻璃门(靠近自动推开) · glow 一楼灯泡+花园小灯(入夜自发光).
//   走路 (owner / companion / pet 通用, 由 town.js 接进 groundYAt / sweepOutOfObstacles / pushOutOfObstacles / routeVia):
//     · 高度 groundY(wx, wz, hint): 本地 (lx,lz) 有 2~4 个候选面 (草地 0.24 / 一楼 0.49 / 楼梯坡道 / 二楼 3.54) → 取离 hint(当前脚底高) 最近的那个;
//       → 同一个 (x,z) 上一楼 / 二楼不会串 (hint 决定你在哪层), 楼梯坡道单值;
//     · 碰撞 allowedWorld: 本地判断 (墙带只留门洞走廊 |x|≤0.92; 草地层 栅栏/花坛/小黑板/灯柱; 一楼 & 二楼各自家具圆/矩形; 楼梯只准走梯级带 r 2.42..3.28);
//     · slide / clamp: 单轴滑行 + 最近可走点 (跟 cotton 一个套路, 由 town 的 sweepOutOfObstacles / pushOutOfObstacles 调);
//     · via(from, to): 本地 0.12m 网格 A* (格子 × 低/高两层, 高度差 ≤ STEP_UP 才算连通) + 直线抽稀 → 世界路点 (含进门 / 上楼 / 下楼);
//       起点终点都在餐厅范围外 → [] (镇上的路照旧由 town 的贪心 + 滑行管).
import * as THREE from './vendor/three.module.min.js?v=1';

export const CAFE_REV = '0.2.50';
const CAFE_BIN_URL = './models/strawberry-cafe.bin?v=' + CAFE_REV;

// 12 块量化网格: b=桶  nv=顶点数  ni=索引数  ext=半尺寸  off=中心 (模型本地米)
// 布局: 每块 [位置 Int16×3nv][法线 Int8×3nv][颜色 Uint8×3nv(线性)][索引 Uint16×ni] 尾部 pad 到 4 字节
const CHUNKS = [
  { b: 'inner', nv: 60000, ni: 245670, ext: [5.656, 0.74737, 5.656], off: [0, 0.48737, 0] },
  { b: 'inner', nv: 60000, ni: 215532, ext: [3.76, 1.73854, 4.374], off: [0, 1.65159, 0.614] },
  { b: 'inner', nv: 9898, ni: 31278, ext: [2.25768, 1.1625, 1.4017], off: [-1.08115, 1.6525, -1.6903] },
  { b: 'shell', nv: 60000, ni: 293976, ext: [3.69039, 2.979, 3.6765], off: [0, 3.441, 0.0285] },
  { b: 'shell', nv: 60000, ni: 285966, ext: [4.35374, 2.79384, 4.31613], off: [0.00959, 5.85616, 0.04788] },
  { b: 'shell', nv: 60000, ni: 302016, ext: [3.72176, 1.03449, 3.70032], off: [0.06027, 8.89456, -0.03106] },
  { b: 'shell', nv: 33859, ni: 166854, ext: [2.14487, 1.4311, 2.34059], off: [-0.67565, 9.83109, -0.14689] },
  { b: 'upper', nv: 44781, ni: 153210, ext: [3.716, 2.01206, 3.716], off: [0, 4.40794, 0] },
  { b: 'glass', nv: 378, ni: 1068, ext: [3.55097, 2.675, 1.946], off: [0, 3.415, 1.544] },
  { b: 'door', nv: 58, ni: 168, ext: [0.82, 1.275, 1], off: [0, 1.765, 3.49] },
  { b: 'glow', nv: 1003, ni: 5184, ext: [3.05371, 0.584, 2.49675], off: [0, 2.004, 1.30275] },
  { b: 'upglow', nv: 561, ni: 2880, ext: [1.724, 0.122, 1.419], off: [-0.12, 5.516, 0.225] },
];

export async function loadStrawberryCafeData(url = CAFE_BIN_URL) {
  const u = new URL(url, import.meta.url).href;
  const res = await fetch(u);
  if (!res.ok) throw new Error('strawberry-cafe.bin HTTP ' + res.status);
  return res.arrayBuffer();
}

// ============================================================ 本地碰撞 / 高度 (模型本地米)

const CAFE = {
  lawnR: 5.57, wallOut: 3.76, lawnY: 0.24, floorY: 0.49, upY: 3.54, rise: 3.05,
  // 弧形楼梯: 16 级, a 1.15→2.50
  stairR0: 2.31, stairR1: 3.29, stairIn: 2.42, stairOut: 3.28, stairA0: 1.15, stairA1: 2.50,
  // 二楼楼梯洞口 (扇形)
  openA0: 1.51, openA1: 2.50,
  wallIn: 3.40,            // 墙带内沿 (门洞走廊从这里开始算)
  doorX: 0.92, doorZ0: 3.0,// 门洞走廊: |lx| ≤ 0.92 且 lz > 3.0
  fenceR: 5.24, fenceHalf: 0.66, fenceEnd: 2.78, fenceBand: 0.17,
  step: 0.6,               // 世界米: 一步能跨的最大高差 (跟 town.js STEP_UP 一致)
  // 碰撞圆 [x, z, r] / 矩形 [x0, x1, z0, z1] (全部取自原包各 part 的包围盒, 椅子略微收一点留过道)
  lawnCircles: [
    [-1.2803, 4.6261, 0.42], [-1.9267, 4.3963, 0.42], [-2.5332, 4.0771, 0.42],   // 3 个圆花坛
    [1.4551, 4.4059, 0.55],                                                       // 今日甜点小黑板
    [2.8441, 3.5899, 0.24], [-2.8441, 3.5899, 0.24],                              // 两盏灯柱
  ],
  f1Circles: [
    [-1.72, 1.14, 0.66], [-2.635, 1.325, 0.38], [-0.805, 0.95, 0.38],             // 草莓蛋糕圆桌 + 2 软椅
    [1.49, 1.62, 0.66], [0.90, 2.34, 0.40], [2.42, 1.575, 0.34],                  // 花瓶圆桌 + 2 软椅
    [-2.825, -0.90, 0.55],                                                        // 盆栽
  ],
  f1Rects: [
    [-1.88, 0.82, -1.25, -0.35],                                                  // 薄荷绿甜点柜
    [-1.37, 1.37, -3.33, -2.39],                                                  // 咖啡吧与杯架
  ],
  f2Circles: [
    [-1.70, 1.27, 0.66], [-2.54, 1.68, 0.36], [-0.88, 0.83, 0.36], [-2.105, 0.435, 0.36],  // 花瓶圆桌 + 3 软椅
    [1.46, 1.54, 0.66], [0.87, 2.26, 0.34], [2.39, 1.495, 0.34],                  // 草莓蛋糕圆桌 + 2 软椅
    [-1.145, 2.685, 0.50],                                                        // 盆栽
  ],
  f2Rects: [
    [-3.52, -1.51, -2.77, -0.07],                                                 // 下午茶餐边柜
    [-0.97, 1.46, -2.74, -1.80],                                                  // 莓果双人沙发
    [-0.50, 0.98, -1.35, -0.60],                                                  // 蛋糕茶几
  ],
};

const stairY = (a) => CAFE.floorY + CAFE.rise * Math.max(0, Math.min(1, (a - CAFE.stairA0) / (CAFE.stairA1 - CAFE.stairA0)));

/** 本地 (lx,lz) 的候选脚底高度里, 离 hint (本地米) 最近的那个; 花园外 = 0 */
function pickH(lx, lz, hl) {
  const r = Math.hypot(lx, lz), a = Math.atan2(lx, lz);
  let best = null, bd = Infinity;
  const add = (y) => { const d = Math.abs(y - hl); if (d < bd) { bd = d; best = y; } };
  const inStair = r >= CAFE.stairR0 && r <= CAFE.stairR1 && a >= CAFE.stairA0 && a <= CAFE.stairA1;
  if (inStair) add(stairY(a));
  else if (r <= CAFE.wallOut || (Math.abs(lx) <= 0.96 && lz > 2.4 && lz < 4.3)) add(CAFE.floorY);
  if (r <= 3.66 && !(r > CAFE.stairR0 && a > CAFE.openA0 && a < CAFE.openA1)) add(CAFE.upY);
  if (r > CAFE.wallOut && r <= CAFE.lawnR) add(CAFE.lawnY);
  return best === null ? 0 : best;
}

function inCircles(list, lx, lz) {
  for (let i = 0; i < list.length; i++) {
    const c = list[i], dx = lx - c[0], dz = lz - c[1];
    if (dx * dx + dz * dz < c[2] * c[2]) return true;
  }
  return false;
}
function inRects(list, lx, lz) {
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (lx > q[0] && lx < q[1] && lz > q[2] && lz < q[3]) return true;
  }
  return false;
}

/** 本地 (lx,lz) 在高度 hl (本地米) 下能不能站人 */
function allowedL(lx, lz, hl) {
  const r = Math.hypot(lx, lz), a = Math.atan2(lx, lz);
  if (r > CAFE.lawnR) return true;                       // 花园外 → 镇上草地
  const y = pickH(lx, lz, hl);
  // 草地层: 矮栅栏 (正面 |a|<0.66 / 背面 |a|>2.78 是开口) + 花坛 / 小黑板 / 灯柱
  if (y < 0.3) {
    if (r > CAFE.fenceR - CAFE.fenceBand && r < CAFE.fenceR + CAFE.fenceBand
      && Math.abs(a) > CAFE.fenceHalf - 0.06 && Math.abs(a) < CAFE.fenceEnd + 0.03) return false;
    return !inCircles(CAFE.lawnCircles, lx, lz);
  }
  // 墙带一圈 (内 3.40 ~ 外 3.76): 只有正面门洞走廊 |lx|≤0.92 且 lz>3.0 能过
  if (r >= CAFE.wallIn && r <= CAFE.wallOut) {
    if (!(Math.abs(lx) <= CAFE.doorX && lz > CAFE.doorZ0)) return false;
  }
  // 一楼家具 (脚底 < 3.2)
  if (y < 3.2) {
    if (inCircles(CAFE.f1Circles, lx, lz) || inRects(CAFE.f1Rects, lx, lz)) return false;
  }
  // 二楼家具 (脚底 > 3.2)
  if (y > 3.2) {
    if (inCircles(CAFE.f2Circles, lx, lz) || inRects(CAFE.f2Rects, lx, lz)) return false;
  }
  // 楼梯梯级带: 站在坡道上 (没到二楼面高度) 只准 r 2.42..3.28 (让开内扶手 2.35 / 外沿 3.29)
  const inStair = r >= CAFE.stairR0 && r <= CAFE.stairR1 && a >= CAFE.stairA0 && a <= CAFE.stairA1;
  if (inStair && y > CAFE.floorY + 0.05 && y < CAFE.upY - 0.03) {
    if (r < CAFE.stairIn - 0.001 || r > CAFE.stairOut + 0.001) return false;
  }
  return true;
}

// ---- 本地导航网格 (0.12m × 97×97 × 高低两层) + A*
const NAV_D = 0.12, NAV_C = 48;                  // ix ∈ [-48, 48] → 本地 ±5.76
let NAV = null;
function getNav(stepMax) {
  if (NAV && NAV.step === stepMax) return NAV;
  const n = NAV_C * 2 + 1, N = n * n;
  const H = [new Float32Array(N), new Float32Array(N)];
  const V = [new Uint8Array(N), new Uint8Array(N)];
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const lx = (ix - NAV_C) * NAV_D, lz = (iz - NAV_C) * NAV_D;
      const i = iz * n + ix;
      for (let l = 0; l < 2; l++) {
        const hl = l ? 99 : -1;
        H[l][i] = pickH(lx, lz, hl);
        V[l][i] = allowedL(lx, lz, hl) ? 1 : 0;
      }
    }
  }
  NAV = { step: stepMax, n, N, H, V };
  return NAV;
}
function findNode(nav, lx, lz, level, maxR = 6) {
  const n = nav.n;
  const cx = Math.round(lx / NAV_D) + NAV_C, cz = Math.round(lz / NAV_D) + NAV_C;
  let best = -1, bd = Infinity;
  for (let dz = -maxR; dz <= maxR; dz++) for (let dx = -maxR; dx <= maxR; dx++) {
    const ix = cx + dx, iz = cz + dz;
    if (ix < 0 || iz < 0 || ix >= n || iz >= n) continue;
    const i = iz * n + ix;
    if (!nav.V[level][i]) continue;
    const px = (ix - NAV_C) * NAV_D, pz = (iz - NAV_C) * NAV_D;
    const d = Math.hypot(px - lx, pz - lz);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const segOk = (ax, az, ah, bx, bz, bh) => {
  const L = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(L / 0.05));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, h = ah + (bh - ah) * t;
    const y = pickH(x, z, h);
    if (Math.abs(y - h) > 0.15) return false;
    if (!allowedL(x, z, h)) return false;
  }
  return true;
};

/** 本地 A*: 起点 (fx,fz,lf) → 终点 (tx,tz,lt), 返回本地路点数组 [{x,z,h}] (含首尾; 失败 null) */
function navPath(fx, fz, lf, tx, tz, lt, stepMax) {
  const nav = getNav(stepMax);
  const { n, N, H, V } = nav;
  const sn = findNode(nav, fx, fz, lf), gn = findNode(nav, tx, tz, lt);
  if (sn < 0 || gn < 0) return null;
  const s = lf * N + sn, g = lt * N + gn;
  const gX = gn % n, gZ = (gn / n) | 0;
  const gScore = new Float32Array(N * 2).fill(Infinity);
  const came = new Int32Array(N * 2).fill(-1);
  const closed = new Uint8Array(N * 2);
  const heapF = [], heapS = [];
  const push = (f, st) => {
    let c = heapF.length; heapF.push(f); heapS.push(st);
    while (c > 0) { const p = (c - 1) >> 1; if (heapF[p] <= heapF[c]) break; [heapF[p], heapF[c]] = [heapF[c], heapF[p]]; [heapS[p], heapS[c]] = [heapS[c], heapS[p]]; c = p; }
  };
  const pop = () => {
    const st = heapS[0], lastF = heapF.pop(), lastS = heapS.pop();
    if (heapF.length) {
      heapF[0] = lastF; heapS[0] = lastS;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1; let m = c;
        if (l < heapF.length && heapF[l] < heapF[m]) m = l;
        if (r < heapF.length && heapF[r] < heapF[m]) m = r;
        if (m === c) break;
        [heapF[m], heapF[c]] = [heapF[c], heapF[m]]; [heapS[m], heapS[c]] = [heapS[c], heapS[m]]; c = m;
      }
    }
    return st;
  };
  const hOf = (i) => { const x = i % n, z = (i / n) | 0, dx = Math.abs(x - gX), dz = Math.abs(z - gZ); return (dx > dz ? dx - dz + dz * 1.4142 : dz - dx + dx * 1.4142) * NAV_D; };
  gScore[s] = 0; push(hOf(sn), s);
  let found = false;
  while (heapF.length) {
    const u = pop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === g) { found = true; break; }
    const uL = (u / N) | 0, ui = u % N, ux = ui % n, uz = (ui / n) | 0, hu = H[uL][ui];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const vx = ux + dx, vz = uz + dz;
      if (vx < 0 || vz < 0 || vx >= n || vz >= n) continue;
      const vi = vz * n + vx;
      for (let l2 = 0; l2 < 2; l2++) {
        if (!V[l2][vi]) continue;
        const hv = H[l2][vi];
        if (Math.abs(hv - hu) > stepMax) continue;
        if (dx && dz) {
          const o1 = uz * n + (ux + dx), o2 = (uz + dz) * n + ux;
          const passO = (o) => (V[uL][o] && Math.abs(H[uL][o] - hu) <= stepMax)
            || (V[l2][o] && Math.abs(H[l2][o] - hv) <= stepMax);
          if (!passO(o1) || !passO(o2)) continue;
        }
        const v = l2 * N + vi;
        if (closed[v]) continue;
        const ng = gScore[u] + (dx && dz ? 1.4142 : 1) * NAV_D;
        if (ng < gScore[v]) { gScore[v] = ng; came[v] = u; push(ng + hOf(vi), v); }
      }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let c = g; c >= 0; c = came[c]) cells.unshift(c);
  const pts = [];
  pts.push({ x: fx, z: fz, h: pickH(fx, fz, lf ? 99 : -1) });
  for (const st of cells) {
    const l = (st / N) | 0, i = st % N;
    pts.push({ x: (i % n - NAV_C) * NAV_D, z: (((i / n) | 0) - NAV_C) * NAV_D, h: H[l][i] });
  }
  pts.push({ x: tx, z: tz, h: pickH(tx, tz, lt ? 99 : -1) });
  // 去掉挨在一起的重复点
  const uniq = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], q = uniq[uniq.length - 1];
    if (Math.hypot(p.x - q.x, p.z - q.z) < 0.03 && Math.abs(p.h - q.h) < 0.1) continue;
    uniq.push(p);
  }
  // 直线抽稀
  const keep = [uniq[0]];
  let i0 = 0;
  while (i0 < uniq.length - 1) {
    let j = uniq.length - 1;
    while (j > i0 + 1 && !segOk(uniq[i0].x, uniq[i0].z, uniq[i0].h, uniq[j].x, uniq[j].z, uniq[j].h)) j--;
    if (j > i0 + 1 && segOk(uniq[i0].x, uniq[i0].z, uniq[i0].h, uniq[j].x, uniq[j].z, uniq[j].h)) {
      keep.push(uniq[j]); i0 = j;
    } else {
      // 相邻点 (抽稀失败): 保留离散点 (可能高度突变处, 逐格走)
      let stepJ = i0 + 1;
      keep.push(uniq[stepJ]); i0 = stepJ;
    }
  }
  return keep;
}

// ============================================================ 网格解码 → Mesh

function decodeChunk(buf, c, off, name) {
  const nv = c.nv, ni = c.ni;
  const p16 = new Int16Array(buf, off, nv * 3);
  const n8 = new Int8Array(buf, off + nv * 6, nv * 3);
  const c8 = new Uint8Array(buf, off + nv * 9, nv * 3);
  const i16 = new Uint16Array(buf, off + nv * 12, ni);
  const pos = new Float32Array(nv * 3);
  const ex = c.ext, of = c.off;
  for (let i = 0; i < nv; i++) {
    pos[i * 3] = (p16[i * 3] / 32767) * ex[0] + of[0];
    pos[i * 3 + 1] = (p16[i * 3 + 1] / 32767) * ex[1] + of[1];
    pos[i * 3 + 2] = (p16[i * 3 + 2] / 32767) * ex[2] + of[2];
  }
  const g = new THREE.BufferGeometry();
  g.name = name;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(c8, 3, true));
  g.setIndex(new THREE.BufferAttribute(i16, 1));
  g.boundingBox = new THREE.Box3(
    new THREE.Vector3(of[0] - ex[0], of[1] - ex[1], of[2] - ex[2]),
    new THREE.Vector3(of[0] + ex[0], of[1] + ex[1], of[2] + ex[2]));
  const ctr = new THREE.Vector3(of[0], of[1], of[2]);
  g.boundingSphere = new THREE.Sphere(ctr, Math.hypot(ex[0], ex[1], ex[2]));
  return g;
}

// ============================================================ 建造

/**
 * 把草莓餐厅建到 parent (scene) 里。
 *   opts: { x, y=0, z, yaw, scale }
 *   data: loadStrawberryCafeData() 拿到的 ArrayBuffer (null → 只建碰撞逻辑, 不建网格; 单测用)
 */
export function buildStrawberryCafe(parent, opts = {}, data = null) {
  const x0 = Number(opts.x) || 0, z0 = Number(opts.z) || 0;
  const y0 = opts.y == null ? 0 : Number(opts.y);
  const yaw = Number(opts.yaw) || 0;
  const s = opts.scale || 1;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);

  const root = new THREE.Group();
  root.name = 'strawberry-cafe';
  root.position.set(x0, y0, z0);
  root.rotation.y = yaw;
  root.scale.setScalar(s);
  parent.add(root);

  // ---- 材质 (跟 home-extras 同一套受光顶点色)
  const innerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, side: THREE.DoubleSide });
  const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, side: THREE.DoubleSide });
  const upperMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const doorMat = glassMat.clone();
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, emissive: new THREE.Color(0xffd684), emissiveIntensity: 0.3, side: THREE.DoubleSide });
  const upglowMat = glowMat.clone();
  const matsByBucket = { inner: innerMat, shell: shellMat, upper: upperMat, glass: glassMat, door: doorMat, glow: glowMat, upglow: upglowMat };

  const meshes = { inner: [], shell: [], upper: [], glass: [], door: null, glow: [], upglow: [] };
  let verts = 0, tris = 0;
  if (data) {
    let off = 0;
    for (let k = 0; k < CHUNKS.length; k++) {
      const c = CHUNKS[k];
      const isDoor = c.b === 'door';
      const g = decodeChunk(data, c, off, 'cafe-' + c.b + '-' + k);
      const m = new THREE.Mesh(g, matsByBucket[c.b]);
      m.name = 'cafe-' + c.b + '-' + k;
      m.castShadow = (c.b === 'inner' || c.b === 'shell' || c.b === 'upper');
      m.receiveShadow = (c.b === 'inner' || c.b === 'shell' || c.b === 'upper');
      if (isDoor) {
        // 一楼弧顶玻璃门: 几何挪到合页 (本地 -0.82, 0.49, 3.49), 靠近自动推开 (向店内转)
        g.translate(0.82, -0.49, -3.49);
        g.computeBoundingBox(); g.computeBoundingSphere();
        m.position.set(-0.82, 0.49, 3.49);
        meshes.door = m;
      }
      root.add(m);
      // ⚠️ 块偏移要在 continue 之前推进: 门 (door) 后面还有 glow / upglow 两块,
      //   漏推就会拿错位置解出乱码顶点 (0.2.50 修)
      const raw = c.nv * 12 + c.ni * 2;
      off += raw + ((4 - (raw % 4)) % 4);
      if (isDoor) continue;
      meshes[c.b].push(m);
      verts += c.nv; tris += c.ni / 3;
    }
  }

  // ---- 坐标换算
  const toWorld = (lx, lz) => ({ x: x0 + s * (lx * cs + lz * sn), z: z0 + s * (-lx * sn + lz * cs) });
  const toLocal = (wx, wz) => {
    const dx = wx - x0, dz = wz - z0;
    return [(dx * cs - dz * sn) / s, (dx * sn + dz * cs) / s];
  };
  const stepMax = CAFE.step / s;

  // ---- 对外: 高度 / 碰撞
  /** 脚底高度 (世界 y; 花园外 = 0): hint = 当前脚底高度 (世界米, 决定你在哪一层) */
  const groundY = (wx, wz, hint) => {
    const [lx, lz] = toLocal(wx, wz);
    if (Math.hypot(lx, lz) > CAFE.lawnR) return 0;
    const hl = (hint === undefined ? 0 : hint - y0) / s;
    return y0 + pickH(lx, lz, hl) * s;
  };
  const allowedWorld = (wx, wz, hint) => {
    const [lx, lz] = toLocal(wx, wz);
    return allowedL(lx, lz, ((hint === undefined ? 0 : hint - y0) / s));
  };
  const blocked = (wx, wz, hint) => !allowedWorld(wx, wz, hint);
  const zone = (wx, wz, hint) => {
    const [lx, lz] = toLocal(wx, wz);
    const r = Math.hypot(lx, lz), a = Math.atan2(lx, lz);
    if (r > 3.78) return 'out';
    const y = pickH(lx, lz, ((hint === undefined ? 0 : hint - y0) / s));
    if (y > 3.0) return 'up';
    const inStair = r >= CAFE.stairR0 && r <= CAFE.stairR1 && a >= CAFE.stairA0 && a <= CAFE.stairA1;
    if (inStair && y > CAFE.floorY + 0.02) return 'stair';
    return y > 0.35 ? 'f1' : 'out';
  };
  /** 走一步被挡 → 世界 X/Z 单轴滑行; 都不行退回原位 / clamp */
  const slide = (px, pz, nx, nz, hint) => {
    const hl = (hint === undefined ? 0 : hint - y0) / s;
    const ok = (wx, wz) => { const l = toLocal(wx, wz); return allowedL(l[0], l[1], hl); };
    if (ok(nx, nz)) return { x: nx, z: nz, hit: false };
    let bx = 0, bz = 0, bd = Infinity, any = false;
    if (ok(nx, pz)) { bx = nx; bz = pz; bd = Math.abs(nz - pz); any = true; }
    if (ok(px, nz)) { const d = Math.abs(nx - px); if (d < bd) { bx = px; bz = nz; any = true; } }
    if (any) return { x: bx, z: bz, hit: true };
    if (ok(px, pz)) return { x: px, z: pz, hit: true };
    const cl = clamp(px, pz, hint);
    return cl ? { x: cl.x, z: cl.z, hit: true } : { x: px, z: pz, hit: true };
  };
  /** 不在可走点 → 本地 24 方向 × 0.06m 步进找最近可走点 (已经在可走点 → null) */
  const clamp = (wx, wz, hint) => {
    const hl = (hint === undefined ? 0 : hint - y0) / s;
    const [lx, lz] = toLocal(wx, wz);
    if (allowedL(lx, lz, hl)) return null;
    for (let r = 0.06; r <= 2.2; r += 0.06) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = lx + Math.sin(a) * r, z = lz + Math.cos(a) * r;
        if (allowedL(x, z, hl)) return toWorld(x, z);
      }
    }
    return null;
  };

  const GATE = [0, 4.85];
  /**
   * 咖啡厅段的绕行路点 (THREE.Vector3[], 世界坐标, 不含终点本身):
   *   · 起终点都在餐厅一圈外 (本地 r > 5.76) → [] (镇上自己贪心走);
   *   · 否则本地 0.12m 网格 A*: 进门 / 上楼梯 / 进二楼 / 出门 全在这一段里.
   */
  const via = (fromX, fromZ, toX, toZ, fromY, toY) => {
    const fl = toLocal(fromX, fromZ), tl = toLocal(toX, toZ);
    const inF = Math.hypot(fl[0], fl[1]) <= 5.76, inT = Math.hypot(tl[0], tl[1]) <= 5.76;
    if (!inF && !inT) return [];
    const lf = ((fromY || 0) - y0) / s > 2.9 ? 1 : 0;
    const lt = ((toY || 0) - y0) / s > 2.9 ? 1 : 0;
    const a = inF ? [fl[0], fl[1], lf] : [GATE[0], GATE[1], 0];
    const b = inT ? [tl[0], tl[1], lt] : [GATE[0], GATE[1], 0];
    const path = navPath(a[0], a[1], a[2], b[0], b[1], b[2], stepMax);
    const pts = [];
    if (!inF) pts.push({ x: GATE[0], z: GATE[1] });
    if (path) {
      for (let i = inF ? 1 : 0; i < path.length; i++) pts.push(path[i]);
    } else if (inT && Math.hypot(tl[0], tl[1]) < 3.4) {
      // 兜底: 从门口直进
      if (!inF) pts.push({ x: 0, z: 3.95 });
      pts.push({ x: 0, z: 3.05 });
    } else if (inF && Math.hypot(fl[0], fl[1]) < 3.4) {
      pts.push({ x: 0, z: 3.05 }, { x: 0, z: 3.95 });
      if (!inT) pts.push({ x: GATE[0], z: GATE[1] });
    }
    const out = [];
    for (const p of pts) {
      const h = p.h !== undefined ? p.h : pickH(p.x, p.z, -1);
      const w = toWorld(p.x, p.z);
      const prev = out.length ? out[out.length - 1] : null;
      // 0.2.50: 去重点距 0.2 → 0.05 世界米 —— 楼梯网格点只隔 0.12 本地米 (×0.78 = 0.094), 0.2 会把整段坡道点吞掉,
      //   人就会拿一楼/二楼的高度直接抄近道 (站着一楼被「到了」二楼)
      if (prev && Math.hypot(prev.x - w.x, prev.z - w.z) < 0.05) continue;
      out.push(new THREE.Vector3(w.x, y0 + h * s, w.z));
    }
    return out;
  };

  /** 点 (wx,wz) 在不在餐厅占地里 (本地 r ≤ 5.68+margin) —— buildProps 别往这儿撒随机花草 */
  const inSite = (wx, wz, margin = 0) => {
    const [lx, lz] = toLocal(wx, wz);
    return Math.hypot(lx, lz) <= 5.68 + margin;
  };
  /**
   * 0.2.50: 点的人现在在哪一层 —— 0 = 不在屋里 (店外 / 花园草地), 1 = 屋里一楼 (含楼梯下段), 2 = 屋里二楼 (含楼梯上段)
   *   · 用来决定点地面时认哪一层的地板 (见 pickGround), 也决定渐隐哪几桶:
   *     一楼有人 → 外墙 + 二楼整层都渐隐; 二楼有人 → 只隐外墙 (俯看二楼)
   */
  const level = (wx, wz, wy) => {
    const [lx, lz] = toLocal(wx, wz);
    if (Math.hypot(lx, lz) >= 3.85) return 0;
    const hy = (wy === undefined ? 0 : wy - y0) / s;
    return hy > 2.1 ? 2 : 1;
  };
  /** 有没有人在屋里 (r < 3.85 且按 wy 判一楼/二楼 → 1/2; 不在屋里 0) */
  const insideLevel = (wx, wz, wy) => level(wx, wz, wy);
  /** 有人靠近店门 (本地 |x|<1.5, z>1.7, r<4.4) → 玻璃门自动推开 (门槛往里一点就还算门口: 人刚站定在门内, 门别关上) */
  const nearDoor = (wx, wz) => {
    const [lx, lz] = toLocal(wx, wz);
    return Math.abs(lx) < 1.5 && lz > 1.7 && Math.hypot(lx, lz) < 4.4;
  };

  /**
   * 0.2.50: 点地面时, 这束射线打在餐厅的哪个「面」上 (花园草地 / 弧形楼梯 / 一层地板 / 二层地板)。
   *   lvl = 点的人现在在哪一层 (level() 的 0/1/2):
   *     · 0 (在外面): 只认草地 —— 点到屋身算「点中这处地方」(走进去), 由 town.js 的 pickAt 处理;
   *     · 1 (一楼): 草地 + 楼梯 + 一层地板 (不认二层: 二楼已经渐隐, 认了就会隔着半透明楼板点到楼上);
   *     · 2 (二楼): 草地 + 楼梯 + 二层地板 + 一层地板 (点楼梯口 / 洞口 → 走下楼)。
   *   返回 { x, z, y, kind } (世界坐标; y = 那一层的脚底高) 或 null (没打在餐厅的面 → 镇上自己按地面算)。
   */
  const pickGround = (ray, lvl = 0) => {
    const o = ray.origin, d = ray.direction;
    const cands = [];
    // ① 花园草地 (抬高 0.24×scale)
    if (Math.abs(d.y) > 1e-6) {
      const py = y0 + CAFE.lawnY * s;
      const t = (py - o.y) / d.y;
      if (t > 0) {
        const px = o.x + d.x * t, pz = o.z + d.z * t;
        const [lx, lz] = toLocal(px, pz);
        const r = Math.hypot(lx, lz);
        if (r > CAFE.wallOut + 0.04 && r <= CAFE.lawnR - 0.02 && allowedL(lx, lz, CAFE.lawnY)) {
          cands.push({ t, x: px, z: pz, y: py, kind: 'lawn' });
        }
      }
    }
    if (lvl > 0) {
      // ② 弧形楼梯: 射线打在梯级带中线 (本地 r=2.86) 的竖圆柱上, 且角度在梯段范围、高度在坡道附近 → 点的是楼梯
      {
        const R = 2.86 * s, ox = o.x - x0, oz = o.z - z0;
        const A = d.x * d.x + d.z * d.z;
        if (A > 1e-9) {
          const B = 2 * (ox * d.x + oz * d.z), C = ox * ox + oz * oz - R * R;
          const disc = B * B - 4 * A * C;
          if (disc >= 0) {
            const sq = Math.sqrt(disc);
            for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) {
              if (t <= 0) continue;
              const py = o.y + d.y * t;
              const l = toLocal(o.x + d.x * t, o.z + d.z * t);
              const a = Math.atan2(l[0], l[1]);
              if (a < CAFE.stairA0 + 0.04 || a > CAFE.stairA1 - 0.04) continue;
              const sy = y0 + stairY(a) * s;
              if (py < sy - 0.55 * s || py > sy + 1.3 * s) continue;
              const w = toWorld(2.86 * Math.sin(a), 2.86 * Math.cos(a));
              cands.push({ t, x: w.x, z: w.z, y: sy, kind: 'stair' });
              break;
            }
          }
        }
      }
      // ③ 地板平面 (只认该层: 一楼只用 floorY; 二楼 upY + floorY)
      const planes = lvl >= 2 ? [[CAFE.upY, 'up'], [CAFE.floorY, 'f1']] : [[CAFE.floorY, 'f1']];
      for (const [hL, kind] of planes) {
        if (Math.abs(d.y) < 1e-6) continue;
        const py = y0 + hL * s;
        const t = (py - o.y) / d.y;
        if (t <= 0) continue;
        const px = o.x + d.x * t, pz = o.z + d.z * t;
        const [lx, lz] = toLocal(px, pz);
        const r = Math.hypot(lx, lz), a = Math.atan2(lx, lz);
        if (kind === 'up') {
          if (r > 3.36) continue;
          if (r > CAFE.stairR0 && a > CAFE.openA0 && a < CAFE.openA1) continue;   // 二楼楼梯洞口 (扇形)
          if (!allowedL(lx, lz, CAFE.upY)) continue;
          cands.push({ t, x: px, z: pz, y: py, kind });
        } else {
          const inRoom = r <= CAFE.wallIn - 0.02;
          const inDoorway = Math.abs(lx) <= CAFE.doorX - 0.02 && lz > CAFE.doorZ0 && r <= CAFE.wallOut;
          if (!inRoom && !inDoorway) continue;
          if (!allowedL(lx, lz, CAFE.floorY)) continue;
          cands.push({ t, x: px, z: pz, y: py, kind });
        }
      }
    }
    if (!cands.length) return null;
    cands.sort((p, q) => p.t - q.t);
    return cands[0];
  };

  // ---- 渐隐 / 门 / 灯
  let fadeNow = 0, fadeTarget = 0, upperNow = 0, upperTarget = 0, openNow = 0, prevT = 0, first = true;
  const setTrans = (m, on) => { if (m.transparent !== on) { m.transparent = on; m.needsUpdate = true; } };
  const applyFade = (f, uf) => {
    const trans = f > 0.01;
    setTrans(shellMat, trans);
    shellMat.opacity = trans ? (1 - 0.82 * f) : 1;
    const dw = !(trans && f > 0.35);
    if (shellMat.depthWrite !== dw) shellMat.depthWrite = dw;
    // 二楼整层 (upper + 二楼灯泡): 一楼有人 → 渐隐到 0.14 (从上方看得到 1F 室内); 人在二楼 → 不隐
    const ut = uf > 0.01;
    for (const m of [upperMat, upglowMat]) {
      setTrans(m, ut);
      m.opacity = ut ? (1 - 0.86 * uf) : 1;
      const udw = !(ut && uf > 0.35);
      if (m.depthWrite !== udw) m.depthWrite = udw;
    }
  };
  /**
   * 每帧调 (town.js frame()): t=elapsed 秒, night = 0..1 (1 - env.dayK), lit 灯亮度 0..1,
   *   fade 0..1 = 外墙 + 屋顶渐隐 (有人进屋), open 门是否要开 (有人靠近店门),
   *   upperFade 0..1 = 二楼整层渐隐 (有人在一楼时传 1; 人在二楼 / 没人在屋里传 0)
   */
  const update = (t, night = 0, lit = 1, fade = 0, open = false, upperFade = 0) => {
    const dt = Math.min(0.1, Math.max(0, t - prevT));
    prevT = t;
    fadeTarget = Math.max(0, Math.min(1, fade || 0));
    upperTarget = Math.max(0, Math.min(1, upperFade || 0));
    const ot = open ? 1 : 0;
    if (first) { first = false; fadeNow = fadeTarget; upperNow = upperTarget; openNow = ot; }
    else if (dt > 0) {
      const k = 1 - Math.exp(-(fadeTarget > fadeNow ? 7 : 4.5) * dt);
      fadeNow += (fadeTarget - fadeNow) * k;
      if (Math.abs(fadeNow - fadeTarget) < 0.004) fadeNow = fadeTarget;
      const ku = 1 - Math.exp(-(upperTarget > upperNow ? 7 : 4.5) * dt);
      upperNow += (upperTarget - upperNow) * ku;
      if (Math.abs(upperNow - upperTarget) < 0.004) upperNow = upperTarget;
      openNow += (ot - openNow) * (1 - Math.exp(-9 * dt));
      if (Math.abs(openNow - ot) < 0.002) openNow = ot;
    }
    applyFade(fadeNow, upperNow);
    if (meshes.door) meshes.door.rotation.y = openNow * 1.3;
    const eg = 0.3 + 1.55 * night * (lit || 1);
    if (Math.abs(glowMat.emissiveIntensity - eg) > 0.005) { glowMat.emissiveIntensity = eg; upglowMat.emissiveIntensity = eg; }
  };

  return {
    rev: CAFE_REV,
    x: x0, y: y0, z: z0, yaw, scale: s,
    floorY: y0 + CAFE.floorY * s, upY: y0 + CAFE.upY * s, lawnY: y0 + CAFE.lawnY * s,
    root, meshes,
    materials: { inner: innerMat, shell: shellMat, upper: upperMat, glass: glassMat, door: doorMat, glow: glowMat, upglow: upglowMat },
    stats: { chunks: CHUNKS.length, verts, tris, meshes: meshes.inner.length + meshes.shell.length + meshes.upper.length + meshes.glass.length + meshes.glow.length + meshes.upglow.length + (meshes.door ? 1 : 0) },
    toWorld, toLocal, allowedWorld, blocked, zone, groundY, slide, clamp, via, inSite, level, insideLevel, nearDoor, pickGround, update,
    localHeight: (lx, lz, h = 0) => pickH(lx, lz, h),
    get fade() { return +fadeNow.toFixed(3); },
    get upperFade() { return +upperNow.toFixed(3); },
    get doorOpen() { return +openNow.toFixed(3); },
  };
}
