// ============================================================ 蘑菇小镇 × cloudtop-park 游乐场 (0.2.47: 整抬原版环境)
//
//   来源: https://github.com/xiuchao0829/cloudtop-park (作者 xiuchao0829, MIT)
//   用户原话 (2027-01-02):
//     「把 cloudtop-park 融入蘑菇小镇, 只要他的游乐场, 那些引导页, 操作按钮那些不要, 需要我的小人能走得进去, 相机像外面一样跟随我的小人」
//     「我看了一下演示链接, 发现他有的设施在云朵上放在高处, 所以有梯子, 那个水池还有波纹, 这些效果你都要照搬哦,
//        只是不要把整个游乐场弄到空中」
//     「东西抬别人的, 只是他整个环境在一个云端岛上, 你把他放地上就行了, 把我小人接进去」
//
//   0.2.47 的做法 (用户: 「东西抬别人的」): 原版的东西【整份抬】, 只做两件适配:
//     ① 换 import 路径 (three → 小镇 vendor; 同目录模块带 ?v=1): park.js / landings.js / lamps.js / land.js / garden.js / lake.js / coaster.js
//        都是原版 src 原样 (coaster.js 只加了一行 posts 收集 —— 落地支撑柱的本地坐标, 给小镇当障碍圆);
//     ② 缩放 / 平移 (root: 本地 × 0.73 + 平移 (−1.54, −53.08)) + 岛底云团补到地面。
//
//   抬了什么 (全是原版):
//     · 7 座云岛 (islands): 岛 0 = 草地广场 y 0, 岛 1/2/6 = y 3.6, 岛 3/5 = y 8, 岛 4 = y 9.4
//       → 9 件设施照原版落在各自岛的顶面高度 (不再是「全部 y=0」):
//         摩天轮 岛3 / 旋转木马 岛1 / 穿云过山车 岛6(绝对坐标) / 旋转茶杯 岛0 / 飞椅 岛0 / 海盗船 岛2 /
//         跳楼机 岛5 / 天鹅湖 岛0 / 云顶城堡 岛4;
//     · 10 座云梯桥 (bridges): 原版 land.js 的台阶 (每级三级踏步 + 两侧扶手 + 桥头灯柱) —— 小人可以从广场一路走上高岛;
//     · 岛面地形 (meadow): 草地起伏 + 粉色地砖小路 + 奶油路缘 + 桥口开口 (stairOpenings / cutLanding 原样);
//     · 花圃 (原版 garden.js): 花境 / 野花 / 蝴蝶 / 落英;  白围栏 / 蝴蝶结花边 / 路灯 + 玻璃灯罩 + 光晕 / 湖边鹅卵石 (原版 land.js);
//     · 天鹅湖 (原版 lake.js): 湖面波纹 / 焦散 / 彩虹 / 灯光倒影 + 城堡前彩虹瀑布 (原版 L366 那行) + 湖岸出水口那条瀑布也照原版留着 (伸出岛沿落到地面以下, 被小镇草地挡住看不见);
//     · 云: 天上那圈云 (far) + 云岛底云团 (body, 原版 sky.js) + 0.2.47 给高岛补的「落地云柱」(高岛下面是云团堆到草地, 不是悬空);
//     · 烟花 (原版 fireworks.js + effects.js 三连发)。
//   没搬的: sky dome / 星星 / 浮尘 (小镇有自己的天色) / 第一人称漫游与操作 UI (walk.js, main.js, page.html) / 音频。
//
//   摆放: 世界 = 本地 × S + (OX, OZ), S = 0.73
//     园门 (世界 (−3, −27.5)) ↔ 原版入口 (本地 (−2, 34.8)) → OX = −1.54, OZ = −53.08
//     外接范围 (本地 x −41.4..37.5, z −39.77..35.44) → 世界 x −31.76..25.84, z −82.11..−27.22 (长城围墙内沿 −39.94..39.94 / −84.94..−27.75)
//     ⚠️ 岛沿最南 (本地 34.7) 落在世界 z −27.75 = 围墙南墙内沿; 个别岛沿花坛 (z 34.7..35.44) 会压到墙脚 0.5m —— 那是花坛, 不是路。
//
//   走路 (0.2.47 新增, 给 town.js 用):
//     · groundYWorld(x, z): 世界坐标处的「脚底下有多高」—— 岛椭圆内 = 岛顶高度, 桥带内 = 坡道高度 (取大者), 其余 = 0;
//       town.js 的小人 / 镜头 / 0.5m 网格 A* 都按它走高度 (上云梯 / 下云梯 / 掉下岛沿会被高度差挡下);
//     · pickSurfaces: 岛顶 (land.grounds) + 10 条桥带 (隐形条带) —— 点岛顶 / 云台 = 走到那儿 (射线落点);
//     · obstacles: 本地障碍圆表 (跟 0.2.46 同一张, 版本来坐标) + 过山车落地柱 → 世界坐标, 并进小镇的 obstacles。
//
//   动画: update(t, dt, dayK, viewHeight, camera) —— 由 town.js 的 frame() 每帧调 (跟小镇同一个 elapsed)。
import * as THREE from '../vendor/three.module.min.js?v=1';
import { islands, bridges, collision, floorAt, V, PI, TAU, sin, cos, clamp } from './cloudtop/park.js?v=1';
import { makeLand } from './cloudtop/land.js?v=1';
import { buildCastle } from './cloudtop/castle.js?v=1';
import { buildCarousel, buildChairs, buildCups } from './cloudtop/roundrides.js?v=1';
import { buildWheel, buildTower, buildShip } from './cloudtop/thrillrides.js?v=1';
import { buildCoaster } from './cloudtop/coaster.js?v=1';
import { buildLake } from './cloudtop/lake.js?v=1';
import { tuneLights } from './cloudtop/halos.js?v=1';
import { buildClouds } from './cloudtop/clouds.js?v=1';
import { createFireworks } from './cloudtop/fireworks.js?v=1';

/** 摆放: 世界 = 本地 × S + (OX, OZ) (见文件头) */
export const CLOUDTOP_LAYOUT = { S: 0.73, OX: -1.54, OZ: -53.08 };
const lx2w = (lx) => lx * CLOUDTOP_LAYOUT.S + CLOUDTOP_LAYOUT.OX;
const lz2w = (lz) => lz * CLOUDTOP_LAYOUT.S + CLOUDTOP_LAYOUT.OZ;

/**
 * 本地 (cloudtop 原版坐标) 的障碍圆 [x, z, r] —— 世界 = (lx*S+OX, lz*S+OZ), 半径 × S。
 *   · 原版 collision() 的遮挡范围 + 设施自己的底座 / 甩开范围;
 *   · 过山车西侧落地支撑柱在 buildCloudtopPark() 里按实际柱子位置动态补。
 */
const LOCAL_OBSTACLES = [
  [-22, -22, 6.2],      // 星愿摩天轮 (岛 3)
  [-16, -2.5, 6.55],    // 玫瑰旋转木马 (岛 1)
  [-12.7, 20.2, 6.3],   // 午后旋转茶杯 (岛 0)
  [4, 12.9, 5.6],       // 彩虹飞椅 (岛 0)
  [21, -0.4, 6.3],      // 天鹅海盗船 (岛 2)
  [27, -17.8, 4.0],     // 星星跳楼机 (岛 5)
  // 云顶城堡 (岛 4): 20 × 12.4 方块 → 6 列 × 3 行小圆 (本地中心 (4, −23))
  ...[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].flatMap((dx) => [-3.6, 0, 3.6].map((dz) => [4 + dx, -23 + dz, 2.7])),
  // 天鹅湖 (岛 0): 椭圆 7.43 × 5.27 (中心 (11.8, 23.5)) → 5 颗圆盖住
  [11.8 - 3.2, 23.5, 4.6], [11.8, 23.5, 4.7], [11.8 + 3.2, 23.5, 4.6],
  [11.8, 23.5 + 2.1, 3.4], [11.8, 23.5 - 2.1, 3.4],
  // 过山车 (岛 6) 站台 4 根腿 (本地 (−4.66 / −2.34, −5.25 / 0.23))
  [-4.66, -5.25, 0.42], [-4.66, 0.23, 0.42], [-2.34, -5.25, 0.42], [-2.34, 0.23, 0.42],
];

/** 9 件设施的名字 / 原版本地中心 (x,z) —— PLACES / 探针 / 播报用 (跟原版 rides 表一致) */
export const CLOUDTOP_RIDES = [
  { id: 'wheel', name: '星愿摩天轮', lx: -22, lz: -22 },
  { id: 'carousel', name: '玫瑰旋转木马', lx: -16, lz: -2.5 },
  { id: 'coaster', name: '穿云过山车', lx: -3.5, lz: -2.5 },
  { id: 'cups', name: '午后旋转茶杯', lx: -12.7, lz: 20.2 },
  { id: 'chairs', name: '彩虹飞椅', lx: 4, lz: 12.9 },
  { id: 'ship', name: '天鹅海盗船', lx: 21, lz: -0.4 },
  { id: 'tower', name: '星星跳楼机', lx: 27, lz: -17.8 },
  { id: 'lake', name: '天鹅湖', lx: 11.8, lz: 23.5 },
  { id: 'castle', name: '云顶城堡', lx: 4, lz: -23 },
];

/** 9 件设施的「站定点」(原版本地坐标): 原版 main.js moveToEntry 的 r.x + dx / r.z + dz (站台 / 设施旁边, 障碍圈外) */
export const CLOUDTOP_ENTRIES = {
  wheel: [-20.2, -14.72], carousel: [-11.84, 4.24], coaster: [-1.37, 0.54], cups: [-6.44, 24.98], chairs: [-1.1, 17.71],
  ship: [16.26, 5.24], tower: [25.88, -13.03], lake: [3.4, 24.02], castle: [4, -14.43],
};

/** 本地 (x,z) → 世界 (x,z) */
export function cloudtopToWorld(lx, lz) {
  return { x: lx2w(lx), z: lz2w(lz) };
}

// ---------------------------------------------------------------- 脚下高度 (0.2.47)
//   桥带预采样成小段 (每座 32 段), 求「到桥中线的距离 + 该处的坡道高度」
const BRIDGE_SEGS = bridges.map((b) => {
  const pts = b.path.getPoints(32);
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1];
    const dx = c.x - a.x, dz = c.z - a.z;
    segs.push({ ax: a.x, ay: a.y, az: a.z, dx, dy: c.y - a.y, dz, inv: 1 / (dx * dx + dz * dz || 1) });
  }
  return { w: b.w - 0.02, segs };
});

/** 本地坐标下的脚底高度: 岛椭圆内 = 岛顶高; 桥带内 = 坡道高; 取大者; 都不是 = 0 */
export function groundLocal(lx, lz) {
  let y = 0;
  for (let i = 0; i < islands.length; i++) {
    const [cx, iy, cz, rx, rz] = islands[i];
    if (iy <= y) continue;
    const qx = (lx - cx) / rx, qz = (lz - cz) / rz;
    if (qx * qx + qz * qz < 1) y = iy;
  }
  for (let i = 0; i < BRIDGE_SEGS.length; i++) {
    const b = BRIDGE_SEGS[i], r2 = b.w * b.w;
    for (let k = 0; k < b.segs.length; k++) {
      const s = b.segs[k];
      const u = lx - s.ax, v = lz - s.az;
      let t = (u * s.dx + v * s.dz) * s.inv;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const ex = u - t * s.dx, ez = v - t * s.dz;
      if (ex * ex + ez * ez < r2) {
        const hy = s.ay + s.dy * t;
        if (hy > y) y = hy;
      }
    }
  }
  return y;
}

const _fwDir = new THREE.Vector3();
const _tmp = new THREE.Vector3();

/**
 * 建整座游乐场 (不碰灯光 / 天空 / 相机 —— 都用小镇的)。
 *   @param {THREE.Scene} scene  小镇场景 (云朵 / 烟花直接挂 scene: 着色器用世界坐标)
 */
export function buildCloudtopPark(scene) {
  const S = CLOUDTOP_LAYOUT.S;
  const root = new THREE.Group();
  root.name = 'cloudtopPark';
  root.position.set(CLOUDTOP_LAYOUT.OX, 0, CLOUDTOP_LAYOUT.OZ);
  root.scale.setScalar(S);

  // ---- 9 件设施: 照原版落在各自云岛的顶面高度 (原版 rides 表的 isle / dx / dz) ----
  const rides = {
    wheel: buildWheel(root, -22, 8, -22),            // 岛 3 (y 8)
    carousel: buildCarousel(root, -16, 3.6, -2.5),   // 岛 1 (y 3.6)
    coaster: buildCoaster(root),                     // 岛 6 (原版绝对坐标: 轨道 / 站台 / 支撑柱)
    cups: buildCups(root, -12.7, 0, 20.2),           // 岛 0
    chairs: buildChairs(root, 4, 0, 12.9),           // 岛 0
    ship: buildShip(root, 21, 3.6, -0.4),            // 岛 2
    tower: buildTower(root, 27, 8, -17.8),           // 岛 5
    lake: buildLake(root),                           // 岛 0 绝对坐标 (湖心 11.8, 23.5) + 城堡前彩虹瀑布
    castle: buildCastle(root, 4, 9.4, -23),          // 岛 4 (y 9.4)
  };

  // ---- 原版 land.js makeLand(): 7 座岛面地形 + 10 座云梯 + 花圃 + 围栏 / 花边 / 路灯 / 鹅卵石 (一整块抬过来) ----
  //   ⚠️ makeLand(scene) 内部用 scene.add / scene.children —— 传一个普通 Group 当「场景」即可 (同一个本地坐标系)。
  const landGroup = new THREE.Group();
  landGroup.name = 'cloudtopLand';
  root.add(landGroup);
  const land = makeLand(landGroup);
  // 0.2.47: 岛 0 顶面 y=0 的【平坦区】(小路 / 湖边 / 平台) 跟小镇草地共面 → z-fighting (截图上一片花斑绿)。
  //   岛 0 是唯一跟小镇地面同高的岛 (其余 6 座在 2.63~6.86m 高处, 不重叠) → 只把这一块抬 3cm (世界单位)。
  land.grounds[0].position.y = 0.03 / S;

  // ---- 桥带 (隐形): 给 town.js 点岛顶 / 云台用 (射线落点 → 走上去) ----
  const stripMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false });
  const pickSurfaces = [];
  for (const { path, w } of bridges) {
    const verts = [], idx = [];
    for (let i = 0; i <= 32; i++) {
      const p = path.getPoint(i / 32), d = path.getTangent(i / 32);
      const nx = -d.z, nz = d.x, nl = Math.hypot(nx, nz) || 1;
      for (const dir of [-1, 1]) verts.push(p.x + nx / nl * w * dir, p.y, p.z + nz / nl * w * dir);
      const j = i * 2;
      if (i) idx.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, stripMat);
    m.name = '云台';
    m.visible = false;            // 只给射线打 (Raycaster 不看 visible); 不画
    m.frustumCulled = false;
    landGroup.add(m);
    pickSurfaces.push(m);
  }
  for (const g of land.grounds) pickSurfaces.push(g);       // 7 座岛顶 (被 cutLanding 裁过桥口的岛面)
  landGroup.updateMatrixWorld(true);
  root.updateMatrixWorld(true);

  // ---- 云 (天上 far + 云岛底 body) / 烟花: 挂 scene (世界坐标) ----
  const clouds = buildClouds(scene, CLOUDTOP_LAYOUT);
  const fireworks = createFireworks(scene);
  let launches = 0;
  let blooms = 0;                     // 0.2.47: 点花丛放蝴蝶的次数 (探针/自测用)

  // ---- 点云顶城堡的热区 (原版 19.4 × 15 × 11 的盒子, 岛 4 顶面 y 9.4 → 本地中心 (4, 17, −23)) ----
  const castlePick = new THREE.Mesh(new THREE.BoxGeometry(19.4, 15, 11),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  castlePick.position.set(4, 9.4 + 7.6, -23);
  castlePick.name = '云顶城堡点击区';
  castlePick.userData.parkPlace = 'castle';
  root.add(castlePick);

  // ---- 障碍圆 → 世界坐标 ----
  const obstacles = LOCAL_OBSTACLES.map(([lx, lz, r]) => ({ x: lx2w(lx), z: lz2w(lz), r: r * S }));
  const posts = rides.coaster.posts || [];
  for (const [lx, lz] of posts) obstacles.push({ x: lx2w(lx), z: lz2w(lz), r: 0.4 * S });

  // 全园内容的外接矩形 (本地 x −41.4..37.5 / z −39.77..35.44 → 世界)
  const bounds = { x0: lx2w(-41.4), x1: lx2w(37.5), z0: lz2w(-39.77), z1: lz2w(35.44) };

  /** 世界坐标 (x,z) 处的脚底高度 (世界米) —— 岛顶 / 云梯坡道 / 草地 0 */
  function groundYWorld(x, z) {
    return groundLocal((x - CLOUDTOP_LAYOUT.OX) / S, (z - CLOUDTOP_LAYOUT.OZ) / S) * S;
  }

  /** 点云顶城堡 = 放一轮烟花 (原版 main.js: 在城堡上点屏幕 → FX.fireworks(camera.position, 视线方向); 方向抬离地面) */
  function launchFireworks(camera) {
    if (!camera) return 0;
    camera.getWorldDirection(_fwDir);
    _fwDir.y = Math.max(0.28, Math.min(0.42, _fwDir.y));
    _fwDir.normalize();
    _tmp.copy(camera.position);
    launches++;
    return fireworks.volley(_tmp.clone(), _fwDir);
  }

  /** 点花丛 → 蝴蝶从这丛花里飞出来 + 落英 (原版 garden.js bloom) */
  function bloomFlower(mesh) {
    if (!mesh || !mesh.position) return false;
    land.garden.bloom(mesh.position.x, mesh.position.y, mesh.position.z);
    blooms++;
    return true;
  }

  /**
   * 每帧 (town.js frame() 里, 在 envUpdate 之后 / render 之前) —— 跟原版 scene.js 的 update 同一套权重:
   *   dayK=1 白天 → 0 全黑; 黄昏 (dayK 0.5) 时灯也亮一点 (n += .37 * sunset, 原版同款)
   */
  function update(t, dt, dayK, viewHeight, camera) {
    const dk = Math.max(0, Math.min(1, dayK == null ? 1 : dayK));
    const d = Math.max(0, 2 * dk - 1), nSky = Math.max(0, 1 - 2 * dk), u = 1 - d - nSky;
    const night = Math.min(1, nSky + 0.37 * u);
    tuneLights(night, viewHeight || 900);
    rides.wheel.update(t, dt, false, false);
    rides.carousel.update(t, dt, false, false);
    rides.coaster.update(t, dt, false, false);
    rides.cups.update(t, dt, false, false);
    rides.chairs.update(t, dt, false, false);
    rides.ship.update(t, dt, false, false);
    rides.tower.update(t, dt, false, false);
    rides.lake.update(t, dt, false, false, night, u);
    rides.castle.update(t, dt, false, false, night);
    land.update(t, night, false, u);        // 灯光池 / 傍晚草地色 / 风 (breeze clock) / 花圃蝴蝶落英 / 路灯光晕
    clouds.update(t, nSky);                 // 云: 天上 + 云岛底 (原版 sky.update 拿的是没加 sunset 的 night)
    fireworks.update(t);
  }

  return {
    root, rides, obstacles, update, bounds, posts: posts.length,
    land, garden: land.garden, clouds, fireworks,
    flowerTargets: land.garden.flowerTargets,
    pickables: [castlePick],
    pickSurfaces,
    groundYWorld,
    beds: land.beds, rails: land.rails, lampCount: land.lamps, landings: land.landings,
    islandTops: islands.map(([, y]) => +(y * S).toFixed(2)), bridgeCount: bridges.length,
    launchFireworks, bloomFlower,
    get launches() { return launches; },
    get blooms() { return blooms; },
  };
}
