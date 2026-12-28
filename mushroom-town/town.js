/**
 * 蘑菇小镇 v0.2.0 (2026-12-27 大改)
 * ------------------------------------------------------------------
 * 花园花拱门点出去的一个【真 3D】小镇。旧的 2D 房间一行没动 —— 另开的入口, 随时能回退。
 *
 * 【这一版改了什么】(用户看图后提的)
 *   ① 空旷 → 路边成排的草莓 / 纸杯蛋糕 / 拐杖糖 / 花 / 草丛 / 金珠, 地面换成带草叶的贴图
 *   ② 喷泉加了【流动的巧克力】(帘子贴图往下滚 + 往下掉的水滴 + 池面漩涡)
 *   ③ 三间房不再一个样:
 *        占卜屋 = 红橙蘑菇顶带白点 + 侧面粉色尖顶小塔
 *        旅行社 = 奶油塔楼 + 粉色圆锥尖顶 + 金球
 *        冒险馆 = 巧克力淋面【蛋糕房】+ 奶油滴边 + 顶上一颗大草莓
 *   ④ 游乐场大门 → 参考图那种【粉色蘑菇城堡】(主堡 + 四角尖顶小塔 + 垛口矮墙 + 拱门)
 *   ⑤ 房子不再等距排排站: 沿路错落 (占卜屋贴着广场 / 旅行社在右后 / 冒险馆在左后 / 城堡在北街尽头)
 *   ⑥ 拱门出来的路补长 (一直铺到镇子边上)
 *   ⑦ 男娃 / 猫【不再跟班】—— 跟 2D 小屋一个规矩: 谁动由 AI 说了算
 *      (宿主把 move / say / stop / petWander / petCome 转发进来, 见 modules/mushroom-town-host.js)
 *   ⑧ 招牌不再是门头一块板: 雕花牌 (扇贝边 + 卷草纹 + 金钉), 每间房放的地方都不一样
 *      (立牌 / 挂墙侧 / 两根拐杖糖杆之间 / 城堡角塔上)
 *   ⑨ (0.2.1) 草莓改成旋转体+绿萼 (原圆锥看着像红碗); 冒险馆/纸杯蛋糕房顶那颗大草莓
 *      原来 scene.add 跑到了世界原点 (悬在喷泉上空) → 改回挂房子自身 (noBake)
 *   ⑩ (0.2.2) 烘焙坊横幅牌: 文字改对 (原来写着「冒险馆」) + 朝向改朝路 (原来背对道路,
 *      从路上看到一块空奶油板); 奶油路压进广场 0.8 米, 补掉路和广场之间那条绿草缝
 *   ⑪ (0.2.3) 镜头 (用户: 「人物太小」「镜头太远拉不近」「点房子看近景」「旅行社门脸看不到」):
 *      默认 16→11 米 / 俯角 0.4→0.36; 缩放 7~30 → 4.5~26; 滚轮/双指都改「当前视角」;
 *      点房子 → enterLook 近景推近看门脸 (焦点在门口、相机站路边那侧); 点地面 / AI 叫走 → exitLook;
 *      视角全部加了平滑 (view 追目标); 喷泉障碍 3.2→2.95 (贴着池沿, 能走到旁边)
 *   ⑫ (0.2.4) 游乐场大门两边各加一道米色城墙 (直墙 + 垛口 + 尽头小墩粉球) ——
 *      用户「不太像大型游乐场的大门」; 墙伸到城堡圆形障碍圈外 → buildPlace 沿墙补小圆障碍 (别穿墙)
 *   ⑬ (0.2.5) 人物贴图放大: CHAR_HEIGHT 1.9→2.4 米 (用户「人物贴图再放大一点」; 用户选的档位)。
 *      sprite 尺寸 / 气泡高度都跟着 CHAR_HEIGHT 走, 只改这一个常量
 *   ⑭ (0.2.6) 城墙加高加长 (用户「城墙再画高一点, 长一点」→ 选的档位): 墙高 2.6 米、每边伸 18 米;
 *      垛口数量跟着墙长走; 沿墙小圆障碍同步加长到 |x| 22.1 (局部)
 *   ⑮ (0.2.7) 小镇里也能聊天 (用户:「在小镇里可以像在2D房里一样, 用户和AI聊天吗?
 *      聊天的内容能写回主聊天框吗」): 底下那条窄输入条 → mushroom:chat → 宿主 handleRoomChat
 *      → 写进主聊天框同一个会话 + 女娃头顶冒泡; AI 回的话从男娃头顶冒 (say 早就在转发白名单里)。
 *      顺手补两条命令给宿主: capture (抓一帧给主 API 看图) / toast (宿主借小镇的提示条说话)
 *   ⑯ (0.2.8) 降负 (用户 2026-12-28: 「把之前说的降负的方案做了吧」):
 *      ② 阴影只烘一次: renderer.shadowMap.autoUpdate=false + needsUpdate=true 一次
 *         (投影者全是静态布景 —— 房子/城堡/喷泉/花草; 角色是 Sprite, 不投影)
 *         → 每帧省掉一整趟约 22 万面的深度图 pass, 画面一模一样
 *      ③ 手机上像素比上限 2 → 1.5 (触屏设备走 1.5; 桌面显示器保留 2)
 *         → 手机 dpr3 时画布 780×1688 → 585×1266, 像素量少约 44%
 *      (① 「小镇开着时把 2D 小屋的渲染循环睡掉」在宿主 modules/room-host.js, 不在这儿)
 *   ⑰ (0.2.9) 房门点击热点 (用户 2026-12-28: 「给旅行社小屋房门加点击热点, 点就跳转旅行社沙盒;
 *      占卜屋房门也加点击跳转占卜屋沙盒」):
 *      · 占卜屋 / 旅行社 各自的门扇上多一块「门热点」(盒子, 门大小, 跟着房子走)
 *      · 点门 = 直接跳 (jumpIntoPlace: 立刻 mushroom:open, 不再等女娃走到门口);
 *        点房子其它地方 = 老规矩 (镜头近景 + 走过去 + 到门口才开)
 *      · 门热点在房子的圆柱热区【里面】→ 射线先打中的是圆柱 → 按 placeId 相同的 door 命中优先
 *        (还得挨得近, 从房子背面穿过去的那扇门不算)
 *      · 只有开了张的店才有门热点 (PLACES 里写了 doorZ 的那两间)
 *   ⑱ (0.2.9) 被沙盒盖住就停渲染 (用户 2026-12-28: 「从蘑菇镇点门跳到占卜屋和旅行社沙盒之后,
 *      会停掉蘑菇屋吗? 我觉得应该停了, 不然手机遭不住, 返回再渲染」):
 *      · 占卜屋 / 旅行社是【再盖一层】全屏 iframe, 盖上来以后小镇原来还在满速跑 rAF + 22 万面
 *        → 现在每 500ms 看一眼「屏幕中心是不是被别的 iframe 盖住了」, 盖住就 suspend()
 *          (停 rAF, 画面冻结在最后一帧, 状态全保留), 露出来自动 resume() (clock.start 重置 delta)
 *      · 判断靠同源读 window.frameElement + parent.document.elementFromPoint
 *        → 单独打开 / 跨域读不到时一律当作「我在最上层」, 绝不误停
 *      · 顺带: 底下那个 2D 小屋早就在宿主侧睡掉了 (room-host.js), 现在整条链上只有
 *        用户正在看的那个场景在烧 GPU
 *
 * 【性能】所有静态布景 (房子 / 城堡 / 喷泉) 烘焙成 3 个带顶点色的网格;
 *   草莓 / 蛋糕 / 拐杖糖 / 花 / 草 全用 InstancedMesh。整场 draw call 20 个上下。
 */
import * as THREE from './vendor/three.module.min.js?v=1';

const VERSION = '0.2.10';
const PACK_URL = '../room-sandbox/room/assets/room-v2/config/character-pack.json';
const ROOM_BASE = '../room-sandbox/';

// ---------------------------------------------------------------- 常量

const TOWN_RADIUS = 32;      // 小镇可走半径 (2026-12-28 收小: 一圈房子就够, 不用大公园)
const WALK_SPEED = 5.0;      // 米/秒
const CHAR_HEIGHT = 2.4;     // 角色牌子的世界高度 (画布 192x304) —— 0.2.5: 1.9→2.4 (用户「人物贴图再放大一点」)
const CANVAS_W = 192, CANVAS_H = 304, ANCHOR_X = 96, ANCHOR_Y = 296;
/**
 * 出生点【就在奶油路正中】(用户 2026-12-28: 「一点开人物就要站在参考图的路面上, 不是绿地」)。
 * 路从 z=38 一直铺到广场, 所以镜头低头看到的是奶油路 + 奶油花边, 不是草。
 */
const SPAWN = { x: 0, z: 25 };
const PLAZA_R = 6.2;
const ROAD_W = 3.4;

/** 三个角色进镇子时站哪儿: 女娃站路正中, 男娃站前面一点的路面, 猫在路边 (都不跟班) */
const ACTOR_STARTS = [
  { role: 'owner', x: SPAWN.x, z: SPAWN.z },
  { role: 'companion', x: 1.1, z: 21 },
  { role: 'pet', x: -1.15, z: 22.4 },
];

/**
 * 沿路一条街: 5 间小房子左右错落, 路尽头是粉色蘑菇城堡 (游乐场)。
 *   · 房子【不用写死朝向】—— 门一律朝路 (x 方向), 再按 p.rot 歪一点点, 所以不像列队
 *   · x 不全是同一个数 (6.6 / 7.0 / 7.4 / 7.2 / 8.0), z 也不等距 → 错落
 *   · style: mushroom 红橙蘑菇顶 / cake 巧克力淋面蛋糕房 / tower 奶油尖顶塔 /
 *            cupcake 纸杯蛋糕房 / candy 粉蘑菇糖果屋
 *   · scale: 房子整体缩放 (小房子才像参考图里那种; 也决定障碍圈 / 门口位置)
 *   · ready=false 的只走到门口给提示, 不跳
 *
 * ⚠️ 手机竖屏水平视野约 38° (fov 74): 从出生点镜头 (0, ~41.6) 看, 这 5 间 + 城堡的方位角
 *    都在 ±17° 内、互不遮挡 (2026-12-28 算过; 再往两边挪就被切出画面了)。
 */
const PLACES = [
  // doorZ (2026-12-28): 门在房子本地坐标里的 z (跟 buildMushroomHouse/buildTowerHouse 里 addDoor 的 z 一致)
  //   —— 写了 doorZ 的才有「房门点击热点」(点门直接跳沙盒), 目前只有开了张的占卜屋 / 旅行社。
  { id: 'tarot', kind: 'house', style: 'mushroom', name: '占卜屋',
    x: -6.6, z: 12.6, rot: 0.10, scale: 0.84, target: 'tarot', ready: true, doorZ: 2.55 },
  { id: 'bakery', kind: 'house', style: 'cake', name: '烘焙坊',
    x: 7.1, z: 9.4, rot: -0.12, scale: 0.82, target: 'bakery', ready: false,
    closedText: '烘焙坊还没开张 —— 以后再来买蛋糕' },
  { id: 'travel', kind: 'house', style: 'tower', name: '旅行社',
    x: -7.6, z: 5.4, rot: -0.08, scale: 0.78, target: 'cove', ready: true, doorZ: 2.35 },
  { id: 'adventure', kind: 'house', style: 'cupcake', name: '冒险馆',
    x: 7.4, z: 1.4, rot: 0.12, scale: 0.84, target: 'adventure', ready: false,
    closedText: '冒险馆还没开张 —— 以后这里会开剧本杀 / 视觉小说' },
  { id: 'candy', kind: 'house', style: 'candy', name: '糖果屋',
    x: -8.0, z: -3.8, rot: 0.06, scale: 0.78, target: 'candy', ready: false,
    closedText: '糖果屋还在布置 —— 以后再来' },
  { id: 'playground', kind: 'castle', name: '游乐场',
    x: 0, z: -17.5, rot: 0, scale: 0.95, target: 'playground', ready: false,
    closedText: '游乐场还在建 —— 城堡先立在这儿' },
];

/** 奶油路 (折线)。第一段: 拱门 → 广场, 一直铺到 z=46 (镜头跟着人往回退也在路上) */
const ROADS = [
  // ⚠️ 第一段别停在 6.6: 广场圆只到 6.2, 中间会露一条绿草缝 (截图能看到) → 往广场里压 0.8 米
  [[0, 46], [0, 5.4]],
  [[0, -6.2], [0, -8.8]],
];

// ---------------------------------------------------------------- 小工具

let seed = 20261227;
function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }

const matCache = new Map();
function mat(color, opts = {}) {
  const rough = opts.roughness ?? 0.78, metal = opts.metalness ?? 0;
  const key = color + '|' + rough + '|' + metal;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  }
  return matCache.get(key);
}

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

const GOLD = () => mat(0xf2c14e, { metalness: 0.6, roughness: 0.3 });

/** 门朝哪儿: 房子一律朝路 (x 方向), 城堡门朝南 (对着路和入口) */
function faceDir(p) {
  if (p.kind === 'castle') return { x: 0, z: 1 };
  return { x: p.x < 0 ? 1 : -1, z: 0 };
}

// ---------------------------------------------------------------- 烘焙 (合并网格)

/** 所有静态布景先挂这儿, 最后合并成 3 个带顶点色的网格 (哑光 / 亮面 / 金属) */
const bakeRoot = new THREE.Group();
scene_addLater();

function scene_addLater() { /* 占位: scene 在下面创建, bakeRoot 在创建后挂上 */ }

function bucketOf(material) {
  if (material.metalness > 0.3) return 'gold';
  if (material.roughness < 0.5) return 'gloss';
  return 'matte';
}

function collectItems(root) {
  root.updateMatrixWorld(true);
  const items = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noBake) return;
    items.push({
      geo: o.geometry, color: o.material.color, matrix: o.matrixWorld.clone(),
      bucket: bucketOf(o.material),
    });
  });
  return items;
}

function mergeGeos(items) {
  let vCount = 0, iCount = 0;
  for (const it of items) {
    vCount += it.geo.attributes.position.count;
    iCount += it.geo.index ? it.geo.index.count : it.geo.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let vo = 0, io = 0;
  for (const it of items) {
    const g = it.geo, p = g.attributes.position, n = g.attributes.normal;
    nm.getNormalMatrix(it.matrix);
    c.set(it.color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(it.matrix);
      pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
      col[(vo + i) * 3] = c.r; col[(vo + i) * 3 + 1] = c.g; col[(vo + i) * 3 + 2] = c.b;
    }
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      io += src.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
      io += p.count;
    }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const bakedMats = {
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
  gold: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.65 }),
};
/** 烘出来的静态布景 (房子 / 城堡 / 喷泉) —— 门热点判遮挡用 (findDoorHit) */
const bakedMeshes = [];

function bakeAll() {
  const items = collectItems(bakeRoot);
  const keep = [];
  bakeRoot.traverse((o) => { if (o.isMesh && o.userData.noBake) keep.push(o); });
  for (const key of ['matte', 'gloss', 'gold']) {
    const list = items.filter((it) => it.bucket === key);
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeos(list), bakedMats[key]);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    bakedMeshes.push(m);
  }
  for (const o of keep) scene.attach(o);     // 招牌面 (带贴图) 保持原来的世界位置
  scene.remove(bakeRoot);
}

/** 小道具模板: 建一个 group → 合成一个带顶点色的几何体 (之后用 InstancedMesh 摆) */
const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
function templateGeo(build) {
  const g = new THREE.Group();
  build(g);
  return mergeGeos(collectItems(g));
}

const propBatches = new Map();
function addProp(geo, x, z, s = 1, rot = 0, y = 0) {
  if (!propBatches.has(geo)) propBatches.set(geo, []);
  propBatches.get(geo).push({ x, y, z, s, rot });
}
function flushProps() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [geo, list] of propBatches) {
    const im = new THREE.InstancedMesh(geo, propMat, list.length);
    list.forEach((p, i) => {
      e.set(0, p.rot, 0); q.setFromEuler(e);
      v.set(p.x, p.y, p.z); sc.set(p.s, p.s, p.s);
      m4.compose(v, q, sc);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
  }
}

// ---------------------------------------------------------------- 贴图 (全部现画, 不需要素材文件)

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return t;
}

/** 在可平铺的画布上画东西: 靠近边界的会绕回去画一遍, 接缝就看不见了 */
function wrapDraw(g, W, H, x, y, r, fn) {
  for (const ox of [-W, 0, W]) {
    for (const oy of [-H, 0, H]) {
      const px = x + ox, py = y + oy;
      if (px < -r || px > W + r || py < -r || py > H + r) continue;
      fn(px, py);
    }
  }
}

function makeGrassTexture() {
  return canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = '#7ccb63';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 60;
      const dark = rnd() < 0.5;
      wrapDraw(g, W, H, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, dark ? 'rgba(86,170,70,0.30)' : 'rgba(160,230,120,0.28)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
    const greens = ['#63b34e', '#8fdc78', '#55a844', '#a6e88c', '#74c45c'];
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * W, y = rnd() * H, len = 5 + rnd() * 9;
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.3;
      g.strokeStyle = greens[Math.floor(rnd() * greens.length)];
      g.globalAlpha = 0.35 + rnd() * 0.4;
      g.lineWidth = 1.2 + rnd() * 1.4;
      wrapDraw(g, W, H, x, y, 14, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
    const dots = ['#ffffff', '#fff3a8', '#ffc2d6'];
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W, y = rnd() * H, r = 1.6 + rnd() * 1.6;
      g.fillStyle = dots[i % dots.length];
      wrapDraw(g, W, H, x, y, 6, (px, py) => {
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
  }, { repeat: [30, 30] });
}

function makeCreamTexture() {
  // ⚠️ 2026-12-28 两轮: 第一版深斑块 → 像泥地; 第二版浅斑块 + 抹痕 → 截图还是看到
  //   一块块发灰的云。奶油路就别画大斑块了 —— 底色干净, 只留很淡的细抹痕。
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#fcefd9';
    g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = rnd() * H, len = 20 + rnd() * 34;
      g.strokeStyle = i % 2 ? 'rgba(255,255,255,0.40)' : 'rgba(246,228,198,0.38)';
      g.lineWidth = 1.5 + rnd() * 2;
      wrapDraw(g, W, H, x, y, 64, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.quadraticCurveTo(px + len * 0.5, py + (rnd() - 0.5) * 9, px + len, py + (rnd() - 0.5) * 6);
        g.stroke();
      });
    }
  }, { repeat: [1, 1] });
}

/** 巧克力帘子上往下淌的条纹 (offset.y 每帧加一点 = 往下流) */
function makeFlowTexture() {
  return canvasTex(64, 256, (g, W, H) => {
    g.fillStyle = '#6b3a22';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W, w = 2 + rnd() * 6;
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,220,180,0.34)' : 'rgba(40,18,8,0.38)';
      wrapDraw(g, W, H, x, H / 2, H, (px) => { g.fillRect(px, 0, w, H); });
    }
  }, { repeat: [3, 1] });
}

function makeSwirlTexture() {
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#5f3320';
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    for (let i = 0; i < 7; i++) {
      g.rotate((Math.PI * 2) / 7);
      g.strokeStyle = i % 2 ? 'rgba(255,214,170,0.36)' : 'rgba(30,12,5,0.32)';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(18, 0, 40 + i * 11, 0, Math.PI * 1.2);
      g.stroke();
    }
    g.restore();
  });
}

/** 扇贝边的牌子轮廓 (3D 牌身和贴图用同一套点, 所以完全对得上) */
function scallopPoints(a, b, n = 120, waves = 16, amp = 0.08) {
  const raw = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    raw.push([
      a * Math.sign(c) * Math.pow(Math.abs(c), 0.5),
      b * Math.sign(s) * Math.pow(Math.abs(s), 0.5),
      amp * Math.abs(Math.sin(waves * t * 0.5)),
    ]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = raw[i], q = raw[(i + 1) % n], o = raw[(i - 1 + n) % n];
    const tx = q[0] - o[0], ty = q[1] - o[1];
    const l = Math.hypot(tx, ty) || 1;
    out.push([p[0] + (ty / l) * p[2], p[1] - (tx / l) * p[2]]);
  }
  return out;
}

const PLAQUE_STYLES = {
  pink: { bg: '#fff6e6', bg2: '#ffe3ec', border: '#ff8fb1', accent: '#e8a23c', ink: '#7a3550', body: 0xffe3ec },
  caramel: { bg: '#fff6e6', bg2: '#fbe3bd', border: '#d98a3c', accent: '#b9692a', ink: '#5a2e1a', body: 0xfbe3bd },
  choco: { bg: '#fff6e6', bg2: '#f3dcc6', border: '#5a2e1a', accent: '#c9563c', ink: '#5a2e1a', body: 0xf3dcc6 },
  rose: { bg: '#fff6e6', bg2: '#ffe9f1', border: '#e0607f', accent: '#f2c14e', ink: '#8a2f4a', body: 0xffe9f1 },
};

function curl(g, x, y, s, dir, color) {
  g.save();
  g.translate(x, y);
  g.scale(dir * s, s);
  g.strokeStyle = color; g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(14, -22, 40, -20, 40, -2);
  g.bezierCurveTo(40, 10, 26, 12, 24, 2);
  g.stroke();
  g.beginPath(); g.arc(19, 0, 3.4, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  g.restore();
}

function diamond(g, x, y, r, color) {
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r * 0.7, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.7, y);
  g.closePath();
  g.fillStyle = color; g.fill();
}

/** 雕花牌面: 扇贝边 + 双层描边 + 左右卷草 + 上下菱形 + 四角金钉 */
function makePlaqueTexture(text, style, w, h) {
  const W = 512, H = Math.round((512 * h) / w);
  const amp = 0.035 * W;
  return canvasTex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    const trace = (pts) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(W / 2 + x, H / 2 - y) : g.moveTo(W / 2 + x, H / 2 - y)));
      g.closePath();
    };
    const outer = scallopPoints(W / 2, H / 2, 120, 16, amp);
    trace(outer);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, style.bg); gr.addColorStop(1, style.bg2);
    g.fillStyle = gr; g.fill();
    g.lineWidth = 9; g.strokeStyle = style.border; g.stroke();
    const inner = scallopPoints(W / 2 - 26, H / 2 - 26, 120, 16, amp * 0.55);
    trace(inner);
    g.lineWidth = 3.5; g.strokeStyle = style.accent; g.stroke();
    // 雕花
    const cy = H / 2;
    curl(g, 62, cy + 4, 1.25, 1, style.accent);
    curl(g, W - 62, cy + 4, 1.25, -1, style.accent);
    curl(g, 96, cy + 34, 0.8, 1, style.border);
    curl(g, W - 96, cy + 34, 0.8, -1, style.border);
    for (const dx of [-58, 0, 58]) {
      diamond(g, W / 2 + dx, 46, 9, style.accent);
      diamond(g, W / 2 + dx, H - 46, 9, style.accent);
    }
    // 文字
    let font = 92;
    g.font = `bold ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
    const tw = g.measureText(text).width;
    if (tw > W - 210) { font = Math.floor((font * (W - 210)) / tw); g.font = `bold ${font}px "PingFang SC","Microsoft YaHei",sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText(text, W / 2 + 2, cy + 5);
    g.fillStyle = style.ink;
    g.fillText(text, W / 2, cy + 2);
  });
}

/** 一块雕花牌 (牌身是挤出来的扇贝形, 正面贴雕花贴图, 四角钉金珠) */
function addPlaque(parent, text, styleName, w = 2.5, h = 1.25) {
  const style = PLAQUE_STYLES[styleName] || PLAQUE_STYLES.pink;
  const g = new THREE.Group();
  const pts = scallopPoints(w / 2, h / 2, 120, 16, w * 0.035);
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const body = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false }), mat(style.body, { roughness: 0.7 }));
  body.position.z = -0.14;
  g.add(body);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: makePlaqueTexture(text, style, w, h), transparent: true, alphaTest: 0.5 }));
  face.position.z = 0.02;
  face.userData.noBake = true;
  g.add(face);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      g.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), GOLD(), sx * (w / 2 - 0.26), sy * (h / 2 - 0.24), 0.05));
    }
  }
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------- 场景

const canvas = document.getElementById('town');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const toastEl = document.getElementById('toast');
const hintEl = document.getElementById('hint');
const backBtn = document.getElementById('back');
const bubblesEl = document.getElementById('bubbles');
const chatForm = document.getElementById('chat');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const CHAT_PLACEHOLDER = '跟他说点什么…';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// 2026-12-28 降负 ③ (用户: 「手机上像素比上限 2 → 1.5 (省约 44% 像素)」):
//   手机 dpr 3 → 上限 2 时画布 780×1688; 上限 1.5 时 585×1266 → 像素量约少 44%。
//   桌面显示器 dpr 一般 ≤2, 卡到 1.5 会明显发糊 → 桌面保留 2。
//   判据: 主指针是「粗的」(触屏) 或者有触点; 无头探针是鼠标 → 走桌面那支 (2)。
const TOUCH_ONLY = (() => {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch (e) { /* noop */ }
  return (navigator.maxTouchPoints || 0) > 0;
})();
const PIXEL_RATIO_CAP = TOUCH_ONLY ? 1.5 : 2;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_CAP));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8ecff);
scene.fog = new THREE.Fog(0xc8ecff, 58, 135);
scene.add(bakeRoot);

const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 420);

scene.add(new THREE.HemisphereLight(0xfff8ee, 0xa8dc8c, 1.55));
const sun = new THREE.DirectionalLight(0xffe9c4, 2.3);
sun.position.set(22, 40, 26);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 130;
sun.shadow.bias = -0.0006;
scene.add(sun);

/** 障碍圆 (x, z, r) —— 走路时不能穿进去 */
const obstacles = [];
/** 路的中线 [ax, az, bx, bz] —— 摆花 / 摆草时避开, 不然长到路中间 */
const pathSegs = [];
function distToPaths(x, z) {
  let best = Infinity;
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
/** 可点的门 / 房子 (射线检测用) */
const clickables = [];
const places = [];
/** 房门点击热点 (2026-12-28, 0.2.9): placeId → { x, y, z, yaw } (门热点世界坐标 + 门朝外的偏航角) */
const doorSpots = {};
/** 猫能去待着的地方 (草莓丛 / 纸杯蛋糕) —— 对应 2D 小屋里「猫能趴的家具」 */
const petSpots = [];

function buildGround() {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(TOWN_RADIUS + 18, 96),
    new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 远山 (实例化: 1 个 draw call)。
  // ⚠️ 2026-12-28 踩过: 之前摆半径 54、球半径 17~25 → 南边那座**钻到镜头前面**,
  //    把近处那段路整个盖住 (截图看到路面只剩一半, 还以为是贴图脏)。现在推到 80。
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12), mat(0x7cc46a, { roughness: 0.95 }), 12);
  const hm = new THREE.Matrix4(), hq = new THREE.Quaternion(), hv = new THREE.Vector3(), hs = new THREE.Vector3();
  const hc = new THREE.Color();
  const hillColors = [0x7cc46a, 0x6fb85f, 0x86cf78];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3;
    const r = 22 + rnd() * 9;
    hv.set(Math.cos(a) * 80, -6, Math.sin(a) * 80);
    hs.set(r, r * 0.55, r);
    hm.compose(hv, hq, hs);
    hills.setMatrixAt(i, hm);
    hills.setColorAt(i, hc.setHex(hillColors[i % 3]));
  }
  hills.instanceMatrix.needsUpdate = true;
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  scene.add(hills);

  // 云 (实例化)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25,
  });
  const puffsPerCloud = 4, cloudCount = 9;
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), cloudMat, puffsPerCloud * cloudCount);
  const cm = new THREE.Matrix4(), cv = new THREE.Vector3(), cs = new THREE.Vector3();
  let ci = 0;
  for (let i = 0; i < cloudCount; i++) {
    const a = rnd() * Math.PI * 2;
    const cx = Math.cos(a) * (36 + rnd() * 26), cy = 22 + rnd() * 10, cz = Math.sin(a) * (36 + rnd() * 26);
    for (let k = 0; k < puffsPerCloud; k++) {
      const s = 1.7 + rnd() * 1.5;
      cv.set(cx + (k - puffsPerCloud / 2) * 2.3, cy + rnd() * 0.9, cz + rnd() * 1.3);
      cs.set(s, s * 0.78, s);
      cm.compose(cv, hq, cs);
      clouds.setMatrixAt(ci++, cm);
    }
  }
  clouds.instanceMatrix.needsUpdate = true;
  scene.add(clouds);
}

function buildRoads() {
  const roadMat = new THREE.MeshStandardMaterial({
    map: makeCreamTexture(), roughness: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  pathSegs.length = 0;
  let k = 0;
  for (const poly of ROADS) {
    for (let i = 0; i < poly.length - 1; i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[i + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      pathSegs.push([ax, az, bx, bz]);
      const geo = new THREE.PlaneGeometry(ROAD_W, len + 0.6);
      const uv = geo.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) * (len + 0.6)) / ROAD_W);
      geo.rotateX(-Math.PI / 2);
      const road = new THREE.Mesh(geo, roadMat);
      road.position.set((ax + bx) / 2, 0.05 + k * 0.004, (az + bz) / 2);
      road.rotation.y = Math.atan2(dx, dz);
      road.receiveShadow = true;
      scene.add(road);
      k++;
    }
  }

  // 广场
  const plazaGeo = new THREE.CircleGeometry(PLAZA_R, 56);
  const puv = plazaGeo.attributes.uv;
  for (let j = 0; j < puv.count; j++) puv.setXY(j, puv.getX(j) * 5, puv.getY(j) * 5);
  plazaGeo.rotateX(-Math.PI / 2);
  const plaza = new THREE.Mesh(plazaGeo, roadMat);
  plaza.position.y = 0.09;
  plaza.receiveShadow = true;
  scene.add(plaza);

  // 路两侧的奶油花边 (参考图那种挤出来的一条奶油花) —— 挨得密一点, 大小交替像挤花
  const puffSpots = [];
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    const steps = Math.max(2, Math.round(len / 0.62));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = ax + dx * t, cz = az + dz * t;
      if (Math.hypot(cx, cz) < PLAZA_R - 0.2) continue;
      for (const side of [-1, 1]) {
        const s = 0.82 + (i % 2) * 0.26 + rnd() * 0.1;
        puffSpots.push([cx + nx * (ROAD_W / 2 + 0.13) * side, 0.21, cz + nz * (ROAD_W / 2 + 0.13) * side, s]);
      }
    }
  }
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    const x = Math.cos(a) * (PLAZA_R + 0.13), z = Math.sin(a) * (PLAZA_R + 0.13);
    if (distToPaths(x, z) < ROAD_W / 2 + 0.4) continue;
    puffSpots.push([x, 0.23, z, 0.86 + (i % 2) * 0.24 + rnd() * 0.1]);
  }
  const puffs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.34, 10, 8), mat(0xfffdf8, { roughness: 0.85 }), puffSpots.length);
  const m4 = new THREE.Matrix4();
  puffSpots.forEach(([x, y, z, s], i) => {
    m4.makeScale(s, s * 0.8, s);
    m4.setPosition(x, y, z);
    puffs.setMatrixAt(i, m4);
  });
  puffs.instanceMatrix.needsUpdate = true;
  puffs.receiveShadow = true;
  scene.add(puffs);
}

// ---------------------------------------------------------------- 房子零件

function addDoor(g, z, opts = {}) {
  const w = opts.w ?? 1.75, h = opts.h ?? 2.45;
  const frameMat = mat(opts.frame ?? 0xf0dcc0);
  const leafMat = mat(opts.leaf ?? 0x7a4a2a, { roughness: 0.6 });
  g.add(mesh(new THREE.BoxGeometry(w, h, 0.5), frameMat, 0, h / 2, z - 0.12));
  const ft = mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.5, 20), frameMat, 0, h, z - 0.12);
  ft.rotation.x = Math.PI / 2;
  g.add(ft);
  g.add(mesh(new THREE.BoxGeometry(w - 0.5, h - 0.3, 0.3), leafMat, 0, (h - 0.3) / 2, z + 0.12));
  const dt = mesh(new THREE.CylinderGeometry((w - 0.5) / 2, (w - 0.5) / 2, 0.3, 20), leafMat, 0, h - 0.3, z + 0.12);
  dt.rotation.x = Math.PI / 2;
  g.add(dt);
  g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), GOLD(), (w - 0.5) / 2 - 0.22, 1.15, z + 0.3));
}

function addWindow(g, angle, y, wallR, r = 0.52) {
  const wg = new THREE.Group();
  const pane = mesh(new THREE.CylinderGeometry(r, r, 0.14, 20), mat(0xbfe6ff, { roughness: 0.2 }));
  pane.rotation.x = Math.PI / 2;
  wg.add(pane);
  wg.add(mesh(new THREE.TorusGeometry(r + 0.03, 0.08, 8, 24), mat(0xf0dcc0)));
  wg.position.set(Math.sin(angle) * wallR, y, Math.cos(angle) * wallR);
  wg.rotation.y = angle;
  g.add(wg);
}

function addDots(g, color, r, baseY, scaleY, count, dotR = 0.4) {
  const dotMat = mat(color, { roughness: 0.6 });
  const dotGeo = new THREE.SphereGeometry(dotR, 10, 8);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
    const el = 0.3 + (((i * 7) % 5) / 5) * 0.8;
    const d = mesh(dotGeo, dotMat,
      Math.cos(a) * Math.cos(el) * (r - 0.06), baseY + Math.sin(el) * (r - 0.06) * scaleY,
      Math.sin(a) * Math.cos(el) * (r - 0.06));
    g.add(d);
  }
}

/** 占卜屋: 红橙蘑菇顶 + 白点 + 侧面粉色尖顶小塔 */
function buildMushroomHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.75, 3.2, 32), cream, 0, 1.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.95, 3.05, 0.32, 32), mat(0xf1dfc4), 0, 0.16, 0));

  const cap = mesh(new THREE.SphereGeometry(3.8, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0xe8623a, { roughness: 0.5 }), 0, 3.15, 0);
  cap.scale.y = 0.82;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(3.75, 0.3, 10, 40), mat(0xf7e6cf), 0, 3.15, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 3.8, 3.15, 0.82, 16);

  // 侧面的小塔 (从蘑菇顶里钻出来)
  const tx = 2.7, tz = -0.5;
  g.add(mesh(new THREE.CylinderGeometry(0.85, 0.95, 4.6, 20), cream, tx, 2.3, tz));
  g.add(mesh(new THREE.ConeGeometry(1.28, 2.2, 20), mat(0xff9ebb, { roughness: 0.5 }), tx, 5.7, tz));
  g.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), GOLD(), tx, 6.9, tz));
  addWindow(g, 0.6, 2.4, 1.0, 0.32);

  addDoor(g, 2.55);
  addWindow(g, -0.98, 1.95, 2.48);
  addWindow(g, 0.98, 1.95, 2.48);

  // 烟囱
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.1, 14), cream, -1.7, 5.0, -0.9));
  g.add(mesh(new THREE.SphereGeometry(0.34, 12, 10), mat(0xf7e6cf), -1.7, 5.6, -0.9));

  // 招牌: 立在门左边的【立牌】(不在门头上)
  const post = new THREE.Group();
  post.add(mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.3, 12), mat(0xfffaf2), 0, 1.15, 0));
  post.add(mesh(new THREE.SphereGeometry(0.22, 12, 10), GOLD(), 0, 2.45, 0));
  const pl = addPlaque(post, '占卜屋', 'pink', 2.3, 1.12);
  pl.position.set(0, 1.5, 0.1);
  post.position.set(-2.9, 0, 3.5);
  post.rotation.y = 0.28;
  g.add(post);
}

/** 旅行社: 奶油塔楼 + 粉色圆锥尖顶 + 金球 */
function buildTowerHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(1.95, 2.45, 5.2, 32), cream, 0, 2.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.55, 2.65, 0.34, 32), mat(0xf1dfc4), 0, 0.17, 0));
  const belt = mesh(new THREE.TorusGeometry(2.2, 0.12, 8, 36), mat(0xf7e6cf), 0, 3.0, 0);
  belt.rotation.x = Math.PI / 2;
  g.add(belt);

  const roofRim = mesh(new THREE.TorusGeometry(2.55, 0.22, 10, 36), mat(0xf7e6cf), 0, 5.2, 0);
  roofRim.rotation.x = Math.PI / 2;
  g.add(roofRim);
  g.add(mesh(new THREE.ConeGeometry(2.75, 3.4, 32), mat(0xff9ebb, { roughness: 0.5 }), 0, 6.9, 0));
  g.add(mesh(new THREE.SphereGeometry(0.3, 14, 10), GOLD(), 0, 8.75, 0));

  // 侧边小塔
  const tx = -2.35, tz = -0.3;
  g.add(mesh(new THREE.CylinderGeometry(0.8, 0.9, 3.6, 20), cream, tx, 1.8, tz));
  g.add(mesh(new THREE.ConeGeometry(1.15, 1.9, 20), mat(0xff9ebb, { roughness: 0.5 }), tx, 4.55, tz));
  g.add(mesh(new THREE.SphereGeometry(0.17, 12, 10), GOLD(), tx, 5.6, tz));

  addDoor(g, 2.35);
  addWindow(g, -0.95, 2.0, 2.27, 0.48);
  addWindow(g, 0.95, 2.0, 2.27, 0.48);
  addWindow(g, -0.7, 4.0, 2.08, 0.42);
  addWindow(g, 0.7, 4.0, 2.08, 0.42);

  // 招牌: 挂在门【右边】的墙上 (跟着墙的弧度斜出去)
  const holder = new THREE.Group();
  holder.position.set(Math.sin(0.86) * 2.3, 2.35, Math.cos(0.86) * 2.3);
  holder.rotation.y = 0.86;
  const pl = addPlaque(holder, '旅行社', 'caramel', 2.1, 1.05);
  pl.position.set(0, 0, 0.12);
  g.add(holder);
}

/** 烘焙坊: 巧克力淋面【蛋糕房】(两层蛋糕胚 + 巧克力圆顶 + 奶油滴边 + 顶上一颗大草莓) */
function buildCakeHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const choco = mat(0x5a2e1a, { roughness: 0.35 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(2.85, 3.0, 1.5, 36), mat(0xf6d9a8), 0, 0.75, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.6, 2.72, 1.6, 36), cream, 0, 2.3, 0));
  const dome = mesh(new THREE.SphereGeometry(3.05, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), choco, 0, 3.05, 0);
  dome.scale.y = 0.85;
  g.add(dome);

  // 奶油滴边: 一圈往下淌的奶油
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const len = 0.45 + (((i * 7) % 5) / 5) * 0.75;
    const drip = mesh(new THREE.SphereGeometry(0.42, 12, 10), whip,
      Math.sin(a) * 3.0, 3.02 - len * 0.45, Math.cos(a) * 3.0);
    drip.scale.set(1, len * 1.5, 1);
    g.add(drip);
  }
  const rim = mesh(new THREE.TorusGeometry(3.0, 0.26, 10, 40), whip, 0, 3.08, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);

  // 顶上一圈奶油花 + 大草莓
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(mesh(new THREE.SphereGeometry(0.42, 12, 10), whip, Math.sin(a) * 1.5, 5.32, Math.cos(a) * 1.5));
  }
  // ⚠️ 必须挂在房子 g 上 (局部坐标) 并 noBake: 挂 scene 会跑到世界原点 (0,5.5,0) 悬在喷泉上空;
  //    而烘焙只认材质单色, 会把草莓的顶点色抹掉
  const top = new THREE.Mesh(strawberryGeo, propMat);
  top.position.set(0, 5.5, 0);
  top.scale.setScalar(2.4);
  top.userData.noBake = true;
  g.add(top);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    g.add(mesh(new THREE.SphereGeometry(0.11, 8, 6), GOLD(), Math.sin(a) * 2.3, 4.72, Math.cos(a) * 2.3));
  }

  addDoor(g, 2.78);
  addWindow(g, -0.95, 2.0, 2.62, 0.5);
  addWindow(g, 0.95, 2.0, 2.62, 0.5);

  // 招牌: 两根拐杖糖杆中间拉着的横幅牌 (在门右边, 斜着朝路)
  //   ⚠️ 房子改朝路 (本地 +z 朝路) 之后, 这里原来是 -0.5 → 正面被转到西北、背对道路,
  //      从路上只能看到一块空白的奶油色背板。+0.65 才是朝西南、对着走上路的人。
  const banner = new THREE.Group();
  for (const sx of [-1, 1]) {
    banner.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.5, 12), mat(0xfffaf2), sx * 1.42, 1.25, 0));
    for (let i = 0; i < 4; i++) {
      banner.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.22, 12), mat(0xe8383f, { roughness: 0.45 }), sx * 1.42, 0.35 + i * 0.55, 0));
    }
    banner.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), GOLD(), sx * 1.42, 2.6, 0));
  }
  const pl = addPlaque(banner, '烘焙坊', 'choco', 2.4, 1.15);
  pl.position.set(0, 1.62, 0.14);
  banner.position.set(3.3, 0, 3.2);
  banner.rotation.y = 0.65;
  g.add(banner);
}

/** 冒险馆: 纸杯蛋糕房 (巧克力蛋糕杯 + 奶油墙 + 顶上三层奶油挤花 + 大草莓) */
function buildCupcakeHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const cup = mat(0x7a4a2a, { roughness: 0.55 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(2.5, 1.95, 1.7, 36), cup, 0, 0.85, 0));
  const lip = mesh(new THREE.TorusGeometry(2.48, 0.2, 10, 40), mat(0x5a2e1a, { roughness: 0.35 }), 0, 1.72, 0);
  lip.rotation.x = Math.PI / 2;
  g.add(lip);
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.42, 1.35, 36), cream, 0, 2.4, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), whip, Math.sin(a) * 2.1, 3.15, Math.cos(a) * 2.1));
  }
  const r1 = mesh(new THREE.SphereGeometry(2.35, 28, 16), whip, 0, 3.35, 0); r1.scale.y = 0.55; g.add(r1);
  const r2 = mesh(new THREE.SphereGeometry(1.8, 24, 14), whip, 0, 4.0, 0); r2.scale.y = 0.62; g.add(r2);
  const r3 = mesh(new THREE.SphereGeometry(1.25, 22, 12), whip, 0, 4.55, 0); r3.scale.y = 0.7; g.add(r3);
  const r4 = mesh(new THREE.SphereGeometry(0.72, 18, 12), whip, 0, 5.0, 0); r4.scale.y = 0.8; g.add(r4);
  const top = new THREE.Mesh(strawberryGeo, propMat);
  top.position.set(0, 5.2, 0);
  top.scale.setScalar(2.1);
  top.userData.noBake = true;
  g.add(top);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), GOLD(), Math.sin(a) * 2.47, 0.55, Math.cos(a) * 2.47));
  }
  addDoor(g, 2.42);
  addWindow(g, -0.95, 2.45, 2.33, 0.46);
  addWindow(g, 0.95, 2.45, 2.33, 0.46);

  // 招牌: 斜靠在门口右边地上 (没有杆子 —— 跟别的几间都不一样)
  const pl = addPlaque(g, '冒险馆', 'choco', 2.3, 1.1);
  pl.position.set(2.6, 0.66, 3.0);
  pl.rotation.set(-0.24, -0.5, 0.05);
}

/** 糖果屋: 粉蘑菇顶 + 门口两根拐杖糖柱子 + 顶上金球 (像颗樱桃) */
function buildCandyHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.75, 3.2, 32), cream, 0, 1.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.95, 3.05, 0.32, 32), mat(0xf1dfc4), 0, 0.16, 0));
  const cap = mesh(new THREE.SphereGeometry(3.8, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0xff9ebb, { roughness: 0.5 }), 0, 3.15, 0);
  cap.scale.y = 0.82;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(3.75, 0.3, 10, 40), mat(0xfffaf2), 0, 3.15, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 3.8, 3.15, 0.82, 14, 0.4);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), mat(0x4caf50), 0, 6.15, 0));
  g.add(mesh(new THREE.SphereGeometry(0.42, 14, 12), GOLD(), 0, 6.45, 0));

  addDoor(g, 2.55);
  addWindow(g, -0.98, 1.95, 2.48);
  addWindow(g, 0.98, 1.95, 2.48);

  // 门口两根拐杖糖柱子
  for (const sx of [-1, 1]) {
    const cx = sx * 1.38, cz = 2.9;
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 12), mat(0xfffaf2), cx, 1.25, cz));
    for (let i = 0; i < 4; i++) {
      g.add(mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.24, 12), mat(0xe8383f, { roughness: 0.45 }), cx, 0.4 + i * 0.55, cz));
    }
    g.add(mesh(new THREE.TorusGeometry(0.34, 0.13, 10, 18, Math.PI), mat(0xe8383f, { roughness: 0.45 }), cx + 0.34, 2.5, cz));
  }

  // 招牌: 挂在门左边的一根金横杆上 (吊牌)
  const armRod = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 8), GOLD(), -2.7, 2.85, 2.62);
  armRod.rotation.z = Math.PI / 2;
  g.add(armRod);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 6), GOLD(), -3.25, 2.68, 2.62));
  const pl = addPlaque(g, '糖果屋', 'pink', 1.9, 0.98);
  pl.position.set(-3.2, 1.96, 2.62);
  pl.rotation.z = 0.05;
}

/** 游乐场: 粉色蘑菇城堡 (主堡 + 四角尖顶小塔 + 垛口矮墙 + 拱门) */
function buildCastle(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const pink = mat(0xff9ebb, { roughness: 0.5 });

  g.add(mesh(new THREE.CylinderGeometry(3.3, 3.6, 6.2, 36), cream, 0, 3.1, 0));
  const cap = mesh(new THREE.SphereGeometry(4.9, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), pink, 0, 6.0, 0);
  cap.scale.y = 0.85;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(4.85, 0.32, 10, 44), mat(0xf7e6cf), 0, 6.0, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 4.9, 6.0, 0.85, 22, 0.46);

  // 四角小塔
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const x = sx * 4.7, z = sz * 4.7;
    g.add(mesh(new THREE.CylinderGeometry(1.05, 1.2, 5.4, 24), cream, x, 2.7, z));
    g.add(mesh(new THREE.ConeGeometry(1.6, 2.6, 24), pink, x, 6.7, z));
    g.add(mesh(new THREE.SphereGeometry(0.24, 12, 10), GOLD(), x, 8.1, z));
    addWindow(g, Math.atan2(x, z), 3.4, 1.22, 0.36);
  }

  // 垛口矮墙 (正面留门)
  const R = 6.5, N = 30;
  const segW = (Math.PI * 2 * R) / N + 0.05;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const front = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(front) < 0.3) continue;
    const seg = mesh(new THREE.BoxGeometry(segW, 1.7, 0.5), cream, Math.sin(a) * R, 0.85, Math.cos(a) * R);
    seg.rotation.y = a;
    g.add(seg);
    const merlon = mesh(new THREE.BoxGeometry(segW * 0.5, 0.5, 0.5), cream, Math.sin(a) * R, 1.95, Math.cos(a) * R);
    merlon.rotation.y = a;
    g.add(merlon);
  }

  // 拱门
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.36, 0.4, 3.4, 16), cream, sx * 1.85, 1.7, R));
    g.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), pink, sx * 1.85, 3.6, R));
  }
  g.add(mesh(new THREE.TorusGeometry(1.85, 0.3, 12, 32, Math.PI), pink, 0, 3.4, R));

  // 两侧米色城墙 (2026-12-28 用户: 「给游乐场再两边加点米色城墙, 现在不太像大型游乐场的大门」)
  //   从拱门柱外侧往左右伸出去的直墙 + 垛口, 尽头一个小墩 + 粉球 —— 把「门」撑成游乐场入口的轮廓
  //   ⚠️ 伸出去这段在城堡的圆形障碍圈 (obstacleR 7.0) 外面 → buildPlace 里沿墙补了小圆障碍, 别让人穿墙
  //   0.2.6: 用户「城墙再画高一点, 长一点」→ 墙高 世界 2.6 米 (= 局部 2.74), 每边伸 18 米 (局部到 x=21.25)
  for (const sx of [-1, 1]) {
    const x0 = 2.3, x1 = 21.25, wallH = 2.74, wallT = 0.55;
    const len = x1 - x0;
    g.add(mesh(new THREE.BoxGeometry(len, wallH, wallT), cream, sx * ((x0 + x1) / 2), wallH / 2, R));
    const n = Math.round(len / 0.82);          // 垛口跟着墙长走 (以前写死 8)
    for (let i = 0; i < n; i++) {
      const mx = x0 + (i + 0.5) * (len / n);
      g.add(mesh(new THREE.BoxGeometry(0.46, 0.46, wallT), cream, sx * mx, wallH + 0.23, R));
    }
    // 尽头墩子 + 粉球
    const px = x1 + 0.35;
    g.add(mesh(new THREE.BoxGeometry(0.95, wallH + 0.95, 0.95), cream, sx * px, (wallH + 0.95) / 2, R));
    g.add(mesh(new THREE.SphereGeometry(0.38, 16, 12), pink, sx * px, wallH + 0.95 + 0.34, R));
  }

  // 气球 (系在拱门两根柱子旁边 —— ⚠️ 别挂到蘑菇顶前面: 会被看成「帽子上多了几个彩球」)
  const balloonColors = [0xff8fb1, 0x8fd3ff, 0xffe08a];
  balloonColors.forEach((c, i) => {
    const bx = -3.0 + i * 3.0, by = 5.0 + (i % 2) * 0.7;
    g.add(mesh(new THREE.SphereGeometry(0.55, 14, 12), mat(c, { roughness: 0.35 }), bx, by, R + 0.7));
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), mat(0xffffff), bx, by - 1.5, R + 0.7));
  });

  // 招牌: 挂在正面右边的角塔上 (不压拱门)
  const holder = new THREE.Group();
  holder.position.set(5.62, 2.6, 5.62);
  holder.rotation.y = Math.PI / 4;
  const pl = addPlaque(holder, '游乐场', 'rose', 2.6, 1.25);
  pl.position.set(0, 0, 0.14);
  g.add(holder);
}

let padMat = null;
/** 门口那块小奶油垫 (让「路 → 门」看着是连上的) */
function doorPad(approach, scale) {
  if (!padMat) {
    padMat = new THREE.MeshStandardMaterial({
      map: makeCreamTexture(), roughness: 0.9,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
  }
  const geo = new THREE.CircleGeometry(1.45 * scale, 24);
  const uv = geo.attributes.uv;
  for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 1.6, uv.getY(j) * 1.6);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, padMat);
  m.position.set(approach.x, 0.075, approach.z);
  m.receiveShadow = true;
  scene.add(m);
}

function buildPlace(p) {
  const g = new THREE.Group();
  const scale = p.scale || 1;
  let approachDist = 4.7, obstacleR = 2.9, clickR = 4.1, clickH = 6.4;
  if (p.kind === 'castle') {
    buildCastle(g);
    approachDist = 9.5; obstacleR = 7.0; clickR = 7.2; clickH = 11;
  } else if (p.style === 'mushroom') {
    buildMushroomHouse(g);
    clickH = 6.6;
  } else if (p.style === 'tower') {
    buildTowerHouse(g);
    clickH = 9.4;
  } else if (p.style === 'cupcake') {
    buildCupcakeHouse(g);
    clickH = 7.4;
  } else if (p.style === 'candy') {
    buildCandyHouse(g);
    clickH = 6.6;
  } else {
    buildCakeHouse(g);
    clickH = 7.6;
  }
  const d = faceDir(p);
  g.position.set(p.x, 0, p.z);
  g.rotation.y = Math.atan2(d.x, d.z) + (p.rot || 0);   // 本地 +z (门) 朝路, 再歪一点点
  g.scale.setScalar(scale);
  bakeRoot.add(g);

  obstacles.push({ x: p.x, z: p.z, r: obstacleR * scale });
  // 城堡两侧新加的米色城墙伸到了圆形障碍圈 (obstacleR 7.0) 外面 → 沿墙补小圆障碍, 别让人穿墙
  //   局部: 墙在 z=R(6.5)、|x| 2.3~21.6 (含尽头墩子); 世界 = p.x ± wx*scale, p.z + 6.5*scale
  if (p.kind === 'castle') {
    const wz = p.z + 6.5 * scale;
    for (const sx of [-1, 1]) {
      for (let wx = 2.6; wx <= 22.1; wx += 1.0) {
        obstacles.push({ x: p.x + sx * wx * scale, z: wz, r: 0.62 });
      }
    }
  }
  const zone = new THREE.Mesh(
    new THREE.CylinderGeometry(clickR * scale, clickR * scale, clickH * scale, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(p.x, (clickH * scale) / 2, p.z);
  zone.userData.placeId = p.id;
  scene.add(zone);
  clickables.push(zone);
  // 房门点击热点 (2026-12-28, 0.2.9): 只有开了张、且在 PLACES 里写了 doorZ 的店才有。
  //   · 不能挂在房子 g 上 (g 之后会被 bakeAll 合并掉) → 单独 scene.add, 位置按房子变换算到世界坐标
  //   · 门热点在房子的圆柱热区【里面】→ 射线会先打中圆柱, 所以 onTap / hitTest 里门命中优先 (findDoorHit)
  if (p.ready && typeof p.doorZ === 'number') {
    g.updateMatrixWorld(true);
    const doorW = g.localToWorld(new THREE.Vector3(0, 1.2, p.doorZ + 0.16));   // 门扇中心 (局部 z 就是 addDoor 那 z)
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 2.85, 0.6),                                   // 比门扇 (1.75×2.45) 放大一点, 手机上好点
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    door.position.copy(doorW);
    door.rotation.y = g.rotation.y;
    door.scale.setScalar(scale);
    door.userData.placeId = p.id;
    door.userData.door = true;
    scene.add(door);
    clickables.push(door);
    doorSpots[p.id] = { x: doorW.x, y: doorW.y, z: doorW.z, yaw: g.rotation.y };
  }
  const approach = new THREE.Vector3(p.x + d.x * approachDist * scale, 0, p.z + d.z * approachDist * scale);
  doorPad(approach, scale);
  // 近景机位 (点这间房 → 镜头推近看门脸): 焦点在门脸前一点, 相机站路边那一侧
  //   房子宽 ~2.3r*scale, 竖屏水平视野 38° → dist ≈ 8.4*scale 刚好把门脸框满
  const look = p.kind === 'castle'
    ? { x: p.x + d.x * 0.9 * scale, y: 2.2, z: p.z + d.z * 0.9 * scale,
        yaw: Math.atan2(d.x, d.z), pitch: 0.16, dist: 14 }
    : { x: p.x + d.x * 0.9 * scale, y: 2.0, z: p.z + d.z * 0.9 * scale,
        yaw: Math.atan2(d.x, d.z), pitch: 0.2, dist: Math.max(6.2, 8.4 * scale) };
  return { approach, look };
}

// ---------------------------------------------------------------- 喷泉 (带流动的巧克力)

const flow = { sheets: [], drops: null, dropData: [], m4: new THREE.Matrix4(), tex: null, swirl: null };

function buildFountain() {
  const g = new THREE.Group();
  bakeRoot.add(g);
  const choco = mat(0x5a2e1a, { roughness: 0.32 });
  g.add(mesh(new THREE.CylinderGeometry(2.7, 2.9, 0.6, 36), mat(0xfff3e0), 0, 0.3, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.25, 1.55, 0.85, 24), choco, 0, 1.05, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.1, 28), choco, 0, 1.47, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.85, 20), choco, 0, 1.9, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 24), choco, 0, 2.32, 0));
  g.add(mesh(new THREE.SphereGeometry(0.5, 16, 12), choco, 0, 2.78, 0));
  // 盘沿往下淌的巧克力
  for (const [r, y, n] of [[1.0, 2.26, 12], [1.6, 1.42, 16]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      const drip = mesh(new THREE.SphereGeometry(0.12, 8, 6), choco, Math.sin(a) * r, y, Math.cos(a) * r);
      drip.scale.set(1, 1.9, 1);
      g.add(drip);
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    g.add(mesh(new THREE.SphereGeometry(0.13, 10, 8), GOLD(), Math.cos(a) * 1.4, 1.56, Math.sin(a) * 1.4));
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    addProp(strawberryGeo, Math.cos(a) * 1.95, Math.sin(a) * 1.95, 0.9, a, 0.7);
  }
  // 障碍圈贴着池沿 (池底 r=2.9): 原来 3.2 太远, 走到旁边看着像隔了一截 —— 用户 2026-12-28「喷泉靠不近」
  obstacles.push({ x: 0, z: 0, r: 2.95 });

  // 巧克力帘子: 贴图往下滚
  flow.tex = makeFlowTexture();
  const flowMat = new THREE.MeshStandardMaterial({
    map: flow.tex, transparent: true, opacity: 0.94, side: THREE.DoubleSide, roughness: 0.28,
  });
  const sheets = [
    { r0: 0.42, y0: 2.74, r1: 0.74, y1: 2.36 },
    { r0: 1.0, y0: 2.3, r1: 1.2, y1: 1.52 },
    { r0: 1.6, y0: 1.45, r1: 1.9, y1: 0.66 },
  ];
  for (const s of sheets) {
    const h = s.y0 - s.y1;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r0, s.r1, h, 32, 1, true), flowMat);
    m.position.set(0, s.y1 + h / 2, 0);
    scene.add(m);
    flow.sheets.push(s);
  }

  // 往下掉的水滴
  const N = 96;
  flow.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), mat(0x8a4f2c, { roughness: 0.25 }), N);
  for (let i = 0; i < N; i++) {
    flow.dropData.push({
      sheet: i % 3, phase: rnd(), a: rnd() * Math.PI * 2,
      j: (rnd() - 0.5) * 0.08, speed: 0.75 + rnd() * 0.5,
    });
  }
  scene.add(flow.drops);

  // 池面漩涡
  flow.swirl = makeSwirlTexture();
  flow.swirl.center.set(0.5, 0.5);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.42, 40),
    new THREE.MeshStandardMaterial({ map: flow.swirl, roughness: 0.3 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.64;
  scene.add(pool);
}

function updateFlow(dt, t) {
  if (flow.tex) flow.tex.offset.y += dt * 0.9;
  if (flow.swirl) flow.swirl.rotation += dt * 0.25;
  if (!flow.drops) return;
  const m4 = flow.m4;
  for (let i = 0; i < flow.dropData.length; i++) {
    const d = flow.dropData[i], s = flow.sheets[d.sheet];
    const u = (d.phase + t * d.speed) % 1;
    const r = s.r0 + (s.r1 - s.r0) * u + d.j + 0.03;
    const y = s.y0 - (s.y0 - s.y1) * u * u;      // 越掉越快
    const sc = 0.7 + 0.5 * u;
    m4.makeScale(sc, sc * 1.4, sc);
    m4.setPosition(Math.cos(d.a) * r, y, Math.sin(d.a) * r);
    flow.drops.setMatrixAt(i, m4);
  }
  flow.drops.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- 小道具模板

let strawberryGeo = null, cakeGeo = null, cupcakeGeo = null, caneGeo = null, lollipopGeo = null;

/** 草莓蛋糕 (参考图路边种着的那种: 巧克力蛋糕 + 奶油夹层 + 顶上一颗草莓) */
function buildCakeTpl(g) {
  const choco = mat(0x5a2e1a, { roughness: 0.45 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 20), choco, 0, 0.17, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.12, 20), whip, 0, 0.4, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.37, 0.39, 0.3, 20), choco, 0, 0.61, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 20), whip, 0, 0.81, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const d = mesh(new THREE.SphereGeometry(0.085, 8, 6), whip, Math.cos(a) * 0.35, 0.75, Math.sin(a) * 0.35);
    d.scale.set(1, 1.8, 1);
    g.add(d);
  }
  const sb = new THREE.Group();
  buildStrawberryTpl(sb);
  sb.position.set(0, 0.86, 0);
  sb.scale.setScalar(0.62);
  g.add(sb);
}

/**
 * 草莓: 旋转体 (尖底圆肩, 见 prof 轮廓) + 5 圈黄籽 + 6 片摊开的绿萼 + 小蒂。
 * ⚠️ 旧版是个圆锥 + 顶上一顶绿尖帽, 从上面看像「红碗里嵌个绿五边形」——别再用圆锥拼。
 */
function buildStrawberryTpl(g) {
  const prof = [
    [0.02, 0.0], [0.11, 0.08], [0.20, 0.18], [0.275, 0.30], [0.32, 0.42],
    [0.33, 0.52], [0.30, 0.60], [0.23, 0.67], [0.13, 0.71], [0.0, 0.73],
  ];
  g.add(mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18),
    mat(0xe8383f, { roughness: 0.5 })));
  const rAt = (y) => {
    for (let i = 1; i < prof.length; i++) {
      if (y <= prof[i][1]) {
        const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
        return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
      }
    }
    return 0;
  };
  // 籽: 贴着轮廓撒 5 圈, 稍微浮出来一点
  const seedMat = mat(0xffe08a, { roughness: 0.6 });
  [0.15, 0.26, 0.37, 0.48, 0.58].forEach((y, row) => {
    const n = 6 + (row % 2);
    const r = rAt(y) + 0.006;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + row * 0.55;
      g.add(mesh(new THREE.SphereGeometry(0.024, 5, 4), seedMat, Math.cos(a) * r, y, Math.sin(a) * r));
    }
  });
  // 绿萼: 6 片薄叶从顶端往外摊开、尖头微垂
  const leafMat = mat(0x4caf50, { roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const lg = new THREE.Group();
    lg.rotation.y = -(i / 6) * Math.PI * 2;
    const lf = mesh(new THREE.SphereGeometry(0.1, 6, 4), leafMat, 0.16, 0.70, 0);
    lf.scale.set(1.6, 0.22, 0.62);
    lf.rotation.z = -0.32;
    lg.add(lf);
    g.add(lg);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 6), leafMat, 0, 0.76, 0));
}

function buildCupcakeTpl(g) {
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.36, 0.55, 16), mat(0x8a5a3b), 0, 0.28, 0));
  const cm = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), cm, 0, 0.66, 0));
  g.add(mesh(new THREE.SphereGeometry(0.36, 14, 10), cm, 0, 0.95, 0));
  g.add(mesh(new THREE.SphereGeometry(0.22, 12, 8), cm, 0, 1.18, 0));
  const sb = new THREE.Group();
  buildStrawberryTpl(sb);
  sb.position.set(0, 1.28, 0);
  sb.scale.setScalar(0.6);
  g.add(sb);
}

function buildCaneTpl(g) {
  const white = mat(0xfffaf2), red = mat(0xe8383f, { roughness: 0.45 });
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.9, 12), white, 0, 0.95, 0));
  for (let i = 0; i < 3; i++) {
    g.add(mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.22, 12), red, 0, 0.4 + i * 0.55, 0));
  }
  g.add(mesh(new THREE.TorusGeometry(0.36, 0.13, 10, 20, Math.PI), red, 0.36, 1.9, 0));
}

function buildLollipopTpl(g) {
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 10), mat(0xfffaf2), 0, 1.4, 0));
  g.add(mesh(new THREE.SphereGeometry(0.95, 18, 14), mat(0xffffff, { roughness: 0.35 }), 0, 3.2, 0));
}

// ---------------------------------------------------------------- 布景: 路边那圈东西 + 花草

const flowerList = [];      // { x, z, s, c, rot }
const tuftList = [];        // { x, z, s }
const pearlList = [];       // { x, y, z, s }

/** 小道具模板先建好 (喷泉里的草莓也要用) */
function initPropTemplates() {
  strawberryGeo = templateGeo(buildStrawberryTpl);
  cakeGeo = templateGeo(buildCakeTpl);
  cupcakeGeo = templateGeo(buildCupcakeTpl);
  caneGeo = templateGeo(buildCaneTpl);
  lollipopGeo = templateGeo(buildLollipopTpl);
}

function buildProps() {
  const occupied = [];
  for (const s of ACTOR_STARTS) occupied.push({ x: s.x, z: s.z, r: 1.2 });
  const free = (x, z, r) => {
    if (Math.hypot(x, z) > TOWN_RADIUS - 1.5) return false;
    if (Math.hypot(x, z) < PLAZA_R + 0.5) return false;
    if (distToPaths(x, z) < ROAD_W / 2 + r * 0.6 + 0.25) return false;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    for (const p of places) if (Math.hypot(x - p.approach.x, z - p.approach.z) < 2.0 + r) return false;
    for (const o of occupied) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    return true;
  };
  const put = (x, z, r) => occupied.push({ x, z, r });
  const flowerColors = [0xff8fb1, 0xffffff, 0xffe08a, 0xb99cff, 0xffb3c7];

  /** 路边一份: 草莓 / 草莓蛋糕 / 纸杯蛋糕 / 拐杖糖 / 金珠 / 花 / 草丛 */
  const drop = (x, z) => {
    const k = rnd();
    if (k < 0.26) {
      const s = 0.9 + rnd() * 0.5;
      if (!free(x, z, 0.42 * s)) return;
      addProp(strawberryGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.38 * s);
      petSpots.push({ x, z, kind: '草莓' });
    } else if (k < 0.44) {
      const s = 0.78 + rnd() * 0.32;
      if (!free(x, z, 0.5 * s)) return;
      addProp(cakeGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.46 * s);
      petSpots.push({ x, z, kind: '草莓蛋糕' });
    } else if (k < 0.52) {
      const s = 0.55 + rnd() * 0.25;
      if (!free(x, z, 0.5 * s)) return;
      addProp(cupcakeGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.45 * s);
      petSpots.push({ x, z, kind: '纸杯蛋糕' });
    } else if (k < 0.56) {
      if (!free(x, z, 0.35)) return;
      addProp(caneGeo, x, z, 0.62 + rnd() * 0.3, rnd() * 6.28);
      put(x, z, 0.32);
    } else if (k < 0.68) {
      if (!free(x, z, 0.25)) return;
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        pearlList.push({ x: x + (rnd() - 0.5) * 0.8, y: 0.09, z: z + (rnd() - 0.5) * 0.8, s: 0.7 + rnd() * 0.6 });
      }
      put(x, z, 0.2);
    } else if (k < 0.86) {
      if (!free(x, z, 0.3)) return;
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        flowerList.push({
          x: x + (rnd() - 0.5) * 1.0, z: z + (rnd() - 0.5) * 1.0,
          s: 0.9 + rnd() * 0.7, c: Math.floor(rnd() * flowerColors.length), rot: rnd() * 6.28,
        });
      }
      put(x, z, 0.3);
    } else {
      if (!free(x, z, 0.25)) return;
      for (let i = 0; i < 3; i++) {
        tuftList.push({ x: x + (rnd() - 0.5) * 0.8, z: z + (rnd() - 0.5) * 0.8, s: 0.7 + rnd() * 0.7 });
      }
      put(x, z, 0.25);
    }
  };

  // 路边: 沿着每段路两侧成排摆 (参考图那样挨着奶油花边)
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
    for (let d = 0.7; d < len; d += 0.92) {
      for (const side of [-1, 1]) {
        const off = ROAD_W / 2 + 0.72 + rnd() * 1.5;
        drop(ax + ux * d + nx * off * side, az + uz * d + nz * off * side);
      }
    }
  }
  // 广场一圈
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.2;
    const r = PLAZA_R + 1.4 + rnd() * 1.1;
    drop(Math.cos(a) * r, Math.sin(a) * r);
  }
  // 路上的金珠 (参考图里路上也有)
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    for (let d = 2; d < len - 1; d += 2.8 + rnd() * 2.6) {
      const t = d / len;
      pearlList.push({
        x: ax + dx * t + (rnd() - 0.5) * (ROAD_W - 0.9), y: 0.16,
        z: az + dz * t + (rnd() - 0.5) * (ROAD_W - 0.9), s: 0.7 + rnd() * 0.4,
      });
    }
  }

  // 草地里的花 / 草丛 (场景小了, 数量也少)
  let n = 0, guard = 0;
  while (n < 170 && guard++ < 4000) {
    const a = rnd() * Math.PI * 2, r = 5 + rnd() * (TOWN_RADIUS - 7);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.3)) continue;
    flowerList.push({ x, z, s: 0.75 + rnd() * 0.7, c: n % flowerColors.length, rot: rnd() * 6.28 });
    n++;
  }
  n = 0; guard = 0;
  while (n < 380 && guard++ < 5000) {
    const a = rnd() * Math.PI * 2, r = 5 + rnd() * (TOWN_RADIUS - 6);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.2)) continue;
    tuftList.push({ x, z, s: 0.65 + rnd() * 0.7 });
    n++;
  }

  // 棒棒糖树 (远处当背景, 不挡路)
  const candy = [0xff8fb1, 0x8fd3ff, 0xffe08a, 0xb99cff, 0x9be7a8];
  const lollies = [];
  n = 0; guard = 0;
  while (n < 9 && guard++ < 600) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * 18;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 1.3)) continue;
    addProp(lollipopGeo, x, z, 0.75 + rnd() * 0.5, rnd() * 6.28);
    lollies.push({ x, z, c: candy[n % candy.length] });
    obstacles.push({ x, z, r: 0.6 });
    put(x, z, 0.9);
    n++;
  }

  flushProps();

  // 花: 4 片花瓣 + 花心
  const petalGeo = new THREE.SphereGeometry(0.17, 6, 4);
  petalGeo.scale(1, 0.35, 0.62);
  const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), flowerList.length * 4);
  const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 4),
    new THREE.MeshStandardMaterial({ color: 0xffd84a, roughness: 0.6 }), flowerList.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  flowerList.forEach((f, i) => {
    for (let k = 0; k < 4; k++) {
      const a = f.rot + (k * Math.PI) / 2;
      e.set(0, -a, 0); q.setFromEuler(e);
      v.set(f.x + Math.cos(a) * 0.15 * f.s, 0.16 * f.s, f.z + Math.sin(a) * 0.15 * f.s);
      sc.set(f.s, f.s, f.s);
      m4.compose(v, q, sc);
      petals.setMatrixAt(i * 4 + k, m4);
      petals.setColorAt(i * 4 + k, col.setHex(flowerColors[f.c]));
    }
    v.set(f.x, 0.2 * f.s, f.z);
    sc.set(f.s, f.s, f.s);
    m4.compose(v, q.identity(), sc);
    centers.setMatrixAt(i, m4);
  });
  petals.instanceMatrix.needsUpdate = true;
  centers.instanceMatrix.needsUpdate = true;
  if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
  petals.receiveShadow = true;
  scene.add(petals, centers);

  // 草丛
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.55, 5),
    new THREE.MeshStandardMaterial({ color: 0x5fb04a, roughness: 0.9 }), tuftList.length);
  tuftList.forEach((t, i) => {
    m4.makeScale(t.s, t.s, t.s);
    m4.setPosition(t.x, 0.27 * t.s, t.z);
    tufts.setMatrixAt(i, m4);
  });
  tufts.instanceMatrix.needsUpdate = true;
  tufts.receiveShadow = true;
  scene.add(tufts);

  // 金珠
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), GOLD(), pearlList.length);
  pearlList.forEach((p, i) => {
    m4.makeScale(p.s, p.s, p.s);
    m4.setPosition(p.x, p.y, p.z);
    pearls.setMatrixAt(i, m4);
  });
  pearls.instanceMatrix.needsUpdate = true;
  scene.add(pearls);

  // 棒棒糖树按颜色染一下 (instanceColor 乘在顶点色上)
  const lolliMesh = scene.children.find((o) => o.isInstancedMesh && o.geometry === lollipopGeo);
  if (lolliMesh) {
    lollies.forEach((l, i) => lolliMesh.setColorAt(i, col.setHex(l.c)));
    if (lolliMesh.instanceColor) lolliMesh.instanceColor.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- 角色

const overrideUrls = new Map();     // 贴图 path -> blob URL (用户换过的图)
const outfitActive = {};           // role -> 当前装扮 id
let identityNames = { ownerName: '', companionName: '', petName: '' };

function openCharDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
    const req = window.indexedDB.open('RoomCharacterDB', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('frames')) db.createObjectStore('frames', { keyPath: 'path' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('db'));
  });
}

function readAll(db, store) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

function readOne(db, store, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

/** 读用户在「我的人物」里换过的图 / 装扮 / 名字 (跟小屋同一个库) */
async function loadOverrides() {
  try {
    const db = await openCharDb();
    const rows = await readAll(db, 'frames');
    for (const r of rows) {
      if (r && r.path && r.blob) {
        const url = URL.createObjectURL(r.blob);
        overrideUrls.set(r.path, url);
        overrideUrls.set(String(r.path).split('?')[0], url);
      }
    }
    const outfits = await readOne(db, 'meta', 'outfits');
    const roles = (outfits && outfits.roles) || {};
    for (const role of Object.keys(roles)) {
      if (roles[role] && roles[role].active) outfitActive[role] = String(roles[role].active);
    }
    const ident = await readOne(db, 'meta', 'identity');
    if (ident) {
      identityNames = {
        ownerName: ident.ownerName || '', companionName: ident.companionName || '', petName: ident.petName || '',
      };
    }
    try { db.close(); } catch (e) { /* noop */ }
  } catch (e) {
    console.warn('[蘑菇小镇] 读人物库失败, 用默认帧', e);
  }
}

function resolveFrameUrl(role, path) {
  const active = outfitActive[role];
  const bare = String(path).split('?')[0];
  if (active && active !== 'default') {
    const synth = `outfit-slot/${role}/${active}/${path}`;
    if (overrideUrls.has(synth)) return overrideUrls.get(synth);
    const synthBare = `outfit-slot/${role}/${active}/${bare}`;
    if (overrideUrls.has(synthBare)) return overrideUrls.get(synthBare);
  }
  if (overrideUrls.has(path)) return overrideUrls.get(path);
  if (overrideUrls.has(bare)) return overrideUrls.get(bare);
  return ROOM_BASE + path;
}

const texLoader = new THREE.TextureLoader();
async function loadTex(url) {
  const t = await texLoader.loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const actors = [];
const actorsById = {};
let owner = null;

function actorById(id) { return actorsById[String(id)] || null; }
function nameOf(role) {
  if (role === 'owner') return identityNames.ownerName || '我';
  if (role === 'companion') return identityNames.companionName || '他';
  return identityNames.petName || '宠物';
}

async function loadCharacters() {
  const resp = await fetch(PACK_URL, { cache: 'no-cache' });
  if (!resp.ok) throw new Error('角色包读不到: ' + resp.status);
  const pack = await resp.json();
  await loadOverrides();

  for (const s of ACTOR_STARTS) {
    const r = pack.roles && pack.roles[s.role];
    if (!r) continue;
    const defId = r.defaultOutfit || 'default';
    const frames = (r.outfits && r.outfits[defId] && r.outfits[defId].frames) || {};
    const tex = { idle: {}, walk: {} };
    for (const dir of ['down', 'left', 'right', 'up']) {
      const idlePath = frames.idle && frames.idle[dir];
      if (idlePath) {
        try { tex.idle[dir] = await loadTex(resolveFrameUrl(s.role, idlePath)); } catch (e) { /* 缺图就空着 */ }
      }
      const walkMap = (frames.walk && frames.walk[dir]) || {};
      const keys = Object.keys(walkMap).sort((a, b) => Number(a) - Number(b));
      tex.walk[dir] = [];
      for (const k of keys) {
        try { tex.walk[dir].push(await loadTex(resolveFrameUrl(s.role, walkMap[k]))); } catch (e) { /* skip */ }
      }
    }

    const material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.35 });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set((CHAR_HEIGHT * CANVAS_W) / CANVAS_H, CHAR_HEIGHT, 1);
    sprite.center.set(ANCHOR_X / CANVAS_W, 1 - ANCHOR_Y / CANVAS_H);   // 脚踩地面
    scene.add(sprite);

    const actor = {
      role: s.role, sprite, tex,
      pos: new THREE.Vector3(s.x, 0, s.z),
      target: null, stopDist: 0.12, moving: false,
      dir: s.role === 'owner' ? 'up' : 'down', walkT: 0, vel: { x: 0, z: 0 },
      pendingPlace: null,
      onArrive: [],
    };
    actors.push(actor);
    actorsById[s.role] = actor;
    if (s.role === 'owner') owner = actor;
  }
  if (!owner) throw new Error('角色包里没有 owner');
}

// ---------------------------------------------------------------- 走路

function pushOutOfObstacles(v) {
  for (const o of obstacles) {
    const dx = v.x - o.x, dz = v.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d < o.r) {
      if (d < 1e-4) { v.x = o.x + o.r; continue; }
      v.x = o.x + (dx / d) * o.r;
      v.z = o.z + (dz / d) * o.r;
    }
  }
  const d = Math.hypot(v.x, v.z);
  if (d > TOWN_RADIUS) { v.x *= TOWN_RADIUS / d; v.z *= TOWN_RADIUS / d; }
}

function walkTo(x, z) {
  if (!owner) return;
  exitLook();                       // 点地面 → 回到「跟着人」的视角
  const t = new THREE.Vector3(x, 0, z);
  pushOutOfObstacles(t);
  owner.target = t;
  owner.stopDist = 0.12;
  owner.pendingPlace = null;
  owner.onArrive = [];
}

function goPlace(place) {
  if (!owner) return;
  enterLook(place);                 // 点房子 → 镜头推近看门脸 (人同时往门口走)
  owner.target = place.approach.clone();
  owner.stopDist = 0.15;
  owner.pendingPlace = place;
  owner.onArrive = [];
  toast(place.ready ? `去${place.name}…` : `去${place.name}门口看看…`);
}

/** 走到哪儿算哪儿 (AI 命令用): 走到了 resolve(true), 超时 / 被叫停 resolve(false) */
function walkActorAndWait(a, dest, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok, why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      a.onArrive = a.onArrive.filter((w) => w !== waiter);
      resolve({ ok, why });
    };
    const waiter = () => finish(true);
    const timer = setTimeout(() => finish(false, 'timeout'), timeoutMs);
    a.onArrive.push(waiter);
    a.target = dest;
    a.stopDist = 0.15;
    if (Math.hypot(dest.x - a.pos.x, dest.z - a.pos.z) <= 0.25) {
      a.target = null;
      finish(true);
    }
  });
}

function stopActor(a, why = 'stopped') {
  if (!a) return;
  a.target = null;
  a.moving = false;
  const waiters = a.onArrive;
  a.onArrive = [];
  for (const w of waiters) w(false, why);
}

function stepActor(a, dt) {
  if (!a.target) { a.moving = false; return; }
  const dx = a.target.x - a.pos.x, dz = a.target.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= a.stopDist) {
    a.pos.x = a.target.x; a.pos.z = a.target.z;
    a.target = null; a.moving = false;
    const waiters = a.onArrive;
    a.onArrive = [];
    for (const w of waiters) w(true);
    if (a === owner && a.pendingPlace) {
      const place = a.pendingPlace;
      a.pendingPlace = null;
      arriveAtPlace(place);
    }
    return;
  }
  const step = Math.min(dist, WALK_SPEED * dt);
  a.vel.x = dx / dist; a.vel.z = dz / dist;
  a.pos.x += a.vel.x * step;
  a.pos.z += a.vel.z * step;
  pushOutOfObstacles(a.pos);
  a.moving = true;
}

function arriveAtPlace(place) {
  if (!place.ready) { toast(place.closedText || `${place.name}还没开张`); return; }
  toast(`正在打开${place.name}…`);
  postHost({ type: 'mushroom:open', target: place.target, place: place.id });
}

/**
 * 点门 = 直接跳沙盒 (2026-12-28, 0.2.9): 不等女娃走到门口, 立刻发 mushroom:open。
 *   ⚠️ 必须把她「正走去某间店」的 pendingPlace 清掉 —— 不清的话等她走到门口会再发一次 open,
 *   宿主那边 openTarotRoom() / openCoveWalk() 的语义是「再点一次 = 退出」, 刚开的沙盒会被自己关掉。
 */
function jumpIntoPlace(place) {
  if (!place || !place.ready) return;
  if (owner) {
    owner.pendingPlace = null;
    owner.target = null;
    owner.moving = false;
  }
  toast(`正在打开${place.name}…`);
  postHost({ type: 'mushroom:open', target: place.target, place: place.id });
}

function pickDirection(vx, vz) {
  // 相对镜头: 往前(远离镜头)=up, 朝镜头=down, 其余左右
  const fx = camFocus.x - camera.position.x, fz = camFocus.z - camera.position.z;
  const fl = Math.hypot(fx, fz) || 1;
  const fX = fx / fl, fZ = fz / fl;
  const rX = -fZ, rZ = fX;
  const vF = vx * fX + vz * fZ;
  const vR = vx * rX + vz * rZ;
  if (Math.abs(vF) >= Math.abs(vR)) return vF > 0 ? 'up' : 'down';
  return vR > 0 ? 'right' : 'left';
}

function animateActor(a, dt) {
  if (a.moving) {
    a.dir = pickDirection(a.vel.x, a.vel.z);
    a.walkT += dt;
    const frames = a.tex.walk[a.dir] || [];
    if (frames.length) {
      const t = frames[Math.floor(a.walkT * 8) % frames.length];
      if (t && a.sprite.material.map !== t) { a.sprite.material.map = t; a.sprite.material.needsUpdate = true; }
    }
  } else {
    const t = a.tex.idle[a.dir] || a.tex.idle.down;
    if (t && a.sprite.material.map !== t) { a.sprite.material.map = t; a.sprite.material.needsUpdate = true; }
  }
  a.sprite.position.set(a.pos.x, 0, a.pos.z);
}

// ---------------------------------------------------------------- 头顶气泡 (DOM, 字清楚)

const bubbles = new Map();     // role -> { el, visible, timer, actor }

function showBubble(who, text) {
  const role = who === 'petChat' ? 'pet' : String(who || 'companion');
  const a = actorById(role);
  if (!a) return false;
  const body = String(text == null ? '' : text).trim();
  if (!body) return false;
  let b = bubbles.get(role);
  if (!b) {
    const el = document.createElement('div');
    el.className = 'bubble';
    if (bubblesEl) bubblesEl.appendChild(el);
    b = { el, visible: false, timer: null, actor: a };
    bubbles.set(role, b);
  }
  b.el.textContent = body.length > 80 ? body.slice(0, 80) + '…' : body;
  b.el.className = 'bubble show ' + role;
  b.visible = true;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { b.visible = false; b.el.classList.remove('show'); }, 3200 + body.length * 60);
  return true;
}

const _bv = new THREE.Vector3();
function updateBubbles() {
  if (!bubblesEl) return;
  const rect = canvas.getBoundingClientRect();
  for (const b of bubbles.values()) {
    if (!b.visible) continue;
    _bv.set(b.actor.pos.x, CHAR_HEIGHT + 0.25, b.actor.pos.z).project(camera);
    const sx = rect.left + (_bv.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-_bv.y * 0.5 + 0.5) * rect.height;
    b.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
    b.el.style.visibility = _bv.z < 1 ? 'visible' : 'hidden';
  }
}

// ---------------------------------------------------------------- AI 命令通道 (跟 2D 小屋一套规矩)

let revision = 0;
function snapshot() {
  return {
    place: 'mushroomTown',
    version: VERSION,
    characters: actors.map((a) => ({
      id: a.role, display_name: nameOf(a.role), current_room: 'mushroomTown',
      x: +a.pos.x.toFixed(2), z: +a.pos.z.toFixed(2), moving: !!a.moving, dir: a.dir,
    })),
    places: places.map((p) => ({ id: p.id, name: p.name, ready: p.ready, x: p.x, z: p.z })),
    revision: ++revision,
  };
}

function describeTown() {
  const st = snapshot();
  return {
    text: '蘑菇小镇 (真 3D): 广场中间是巧克力喷泉; 占卜屋 / 旅行社 / 冒险馆(没开张) / 游乐场城堡(没开张)。'
      + '你 (companion) 和宠物 (pet) 都在镇子里, 听 AI 的命令行动。',
    characters: st.characters,
    places: st.places,
  };
}

function spotNear(pos, dist) {
  // 目标身边一圈随便找个能站的地方
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const v = new THREE.Vector3(pos.x + Math.cos(a) * dist, 0, pos.z + Math.sin(a) * dist);
    const before = v.clone();
    pushOutOfObstacles(v);
    if (before.distanceTo(v) < 0.05) return v;
  }
  const v = new THREE.Vector3(pos.x + dist, 0, pos.z);
  pushOutOfObstacles(v);
  return v;
}

const fail = (error) => ({ ok: false, error });

async function handleCommand(cmd) {
  const c = cmd || {};
  const kind = String(c.kind || '');
  switch (kind) {
    case 'state': return { ok: true, state: snapshot() };
    case 'describe': return { ok: true, state: describeTown() };
    case 'identity':
      if (c.owner && c.owner.name) identityNames.ownerName = c.owner.name;
      if (c.companion && c.companion.name) identityNames.companionName = c.companion.name;
      if (c.pet && c.pet.name) identityNames.petName = c.pet.name;
      return { ok: true, state: snapshot() };
    case 'say':
      return showBubble(c.who || 'companion', c.text) ? { ok: true, state: snapshot() } : fail('nothing_to_say');
    case 'stop': {
      const a = actorById(c.who || 'companion');
      if (!a) return fail('no_such_actor');
      stopActor(a);
      return { ok: true, state: snapshot() };
    }
    case 'move': {
      const a = actorById(c.who || 'companion');
      if (!a) return fail('no_such_actor');
      if (a === owner) exitLook();   // AI 把女娃叫走 → 别还怼着房子拍
      const t = c.target || {};
      const tk = String(t.kind || 'tile');
      let dest = null;
      if (tk === 'character') {
        const other = actorById(t.character_id || 'owner');
        if (!other) return fail('character_not_found');
        dest = spotNear(other.pos, 1.5);
      } else if (tk === 'furniture' || tk === 'place') {
        const place = places.find((p) => p.id === (t.furniture_id || t.place_id));
        if (!place) return fail('no_such_furniture_in_town');
        dest = place.approach.clone();
      } else if (tk === 'point') {
        dest = new THREE.Vector3(Number(t.x) || 0, 0, Number(t.z) || 0);
        pushOutOfObstacles(dest);
      } else {
        return fail('unsupported_target_in_town');   // 小镇没有「格子」, 2D 的 tile 坐标在这儿没意义
      }
      const r = await walkActorAndWait(a, dest, 20000);
      return r.ok ? { ok: true, state: snapshot() } : fail(r.why || 'walk_failed');
    }
    case 'petWander': {
      // 跟 2D 小屋 wanderPet 一个路子: ① 优先去「猫能待的地方」(镇里 = 草莓丛 / 纸杯蛋糕)
      //   ② 附近没有 → 自己溜达一格 (不走太远, 免得跑出画面)
      const pet = actorById('pet');
      if (!pet) return fail('pet_not_here');
      const near = petSpots
        .map((s) => ({ s, d: Math.hypot(s.x - pet.pos.x, s.z - pet.pos.z) }))
        .filter((o) => o.d > 0.6 && o.d < 16)
        .sort((a, b) => a.d - b.d)
        .slice(0, 5);
      let dest = null, action = 'walk', spotKind = '';
      if (near.length && rnd() < 0.75) {
        const pick = near[Math.floor(rnd() * near.length)].s;
        dest = new THREE.Vector3(pick.x + 0.9, 0, pick.z + 0.6);
        action = 'spot'; spotKind = pick.kind;
      } else {
        dest = spotNear(pet.pos, 2 + rnd() * 5);
      }
      pushOutOfObstacles(dest);
      const r = await walkActorAndWait(pet, dest, 25000);
      if (!r.ok) return fail(r.why || 'walk_failed');
      return { ok: true, action, spot: spotKind, x: +dest.x.toFixed(2), z: +dest.z.toFixed(2), state: snapshot() };
    }
    case 'petCome': {
      const pet = actorById('pet');
      if (!pet || !owner) return fail('pet_not_here');
      const dest = spotNear(owner.pos, 1.4);
      const r = await walkActorAndWait(pet, dest, 25000);
      return r.ok ? { ok: true, moved: true, state: snapshot() } : fail(r.why || 'walk_failed');
    }
    case 'petTravel':
      return fail('single_space');           // 小镇就一个空间, 没有「换房」
    case 'toast':
      // 宿主借小镇的提示条说话 (2026-12-28): 「你还没有聊天对象」这类出错提示。
      if (c.text) toast(String(c.text));
      return { ok: true, state: snapshot() };
    case 'capture': {
      // 抓一帧给主 API 看图 (跟 2D 小屋的 capture 一个形状)。
      // ⚠️ WebGL canvas 默认不保留绘制缓冲 → 必须先 render 再立刻画到 2D canvas 上,
      //   不然 toDataURL 出来是空的 (用户会看到 AI 说「我看不到画面」)。
      try {
        renderer.render(scene, camera);
        const src = renderer.domElement;
        const maxSize = Number(c.maxSize) > 0 ? Number(c.maxSize) : 512;
        const quality = typeof c.quality === 'number' ? c.quality : 0.55;
        const scale = Math.min(1, maxSize / Math.max(src.width, src.height));
        const w = Math.max(1, Math.round(src.width * scale));
        const h = Math.max(1, Math.round(src.height * scale));
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const ctx = out.getContext('2d');
        ctx.drawImage(src, 0, 0, w, h);
        return { ok: true, state: { ok: true, url: out.toDataURL('image/jpeg', quality), width: w, height: h } };
      } catch (err) {
        return fail('capture_failed');
      }
    }
    case 'use': case 'enterDoor': case 'travel': case 'companionTravel': case 'houseMap':
      return fail('not_supported_in_town');
    default:
      return fail('unknown_command');
  }
}

// ---------------------------------------------------------------- 镜头

/**
 * 2026-12-28 (用户: 「人物太小了」「镜头太远拉不近」「点房子能不能看近景」「旅行社门脸看不到」):
 *   · 默认镜头拉近: 16 米 → 11 米, 俯角 0.4 → 0.36
 *   · 能真拉近: 缩放下限 7 → 4.5, 上限 30 → 26 (滚轮 / 双指都改「当前正在用的那个视角」)
 *   · 点房子 → enterLook(place): 镜头平滑推到门口、正对门脸 (近景); 点地面 / 点别处 → exitLook()
 *   · 视角加了平滑 (view 追目标), 不会一跳一跳
 */
const camFocus = new THREE.Vector3(SPAWN.x, 1.4, SPAWN.z);
const CAM_NEAR = 4.5, CAM_FAR = 26;
const camFollow = { yaw: 0, pitch: 0.36, dist: 11 };      // 跟着人走的视角 (用户拖出来的)
const view = { yaw: 0, pitch: 0.36, dist: 11 };           // 平滑后的实际视角
let look = null;      // 近景: { placeId, yaw, pitch, dist, x, y, z } | null

function activeView() { return look || camFollow; }

/** 点房子 → 镜头推近看门脸 */
function enterLook(place) {
  const lk = place && place.look;
  if (!lk) return;
  look = { placeId: place.id, yaw: lk.yaw, pitch: lk.pitch, dist: lk.dist, x: lk.x, y: lk.y, z: lk.z };
}
function exitLook() { if (look) look = null; }

function updateCamera(dt) {
  if (!owner) return;
  const k = Math.min(1, dt * 6);
  const tx = look ? look.x : owner.pos.x;
  const ty = look ? look.y : 1.4;
  const tz = look ? look.z : owner.pos.z;
  camFocus.x += (tx - camFocus.x) * k;
  camFocus.y += (ty - camFocus.y) * k;
  camFocus.z += (tz - camFocus.z) * k;
  const tv = activeView();
  view.pitch += (tv.pitch - view.pitch) * k;
  view.dist += (tv.dist - view.dist) * k;
  let dy = tv.yaw - view.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));            // 走最近的那边, 别绕 2π
  view.yaw += dy * k;
  camera.position.set(
    camFocus.x + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist,
    camFocus.y + Math.sin(view.pitch) * view.dist,
    camFocus.z + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
  camera.lookAt(camFocus);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 竖屏手机: 视野放宽一点, 不然路两边的房子都被切出画面 (74°: 水平视野约 38°)
  camera.fov = w < h ? 74 : 50;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

// ---------------------------------------------------------------- 输入

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pointers = new Map();
let dragMoved = 0, downAt = 0, pinchStart = 0;

/**
 * 在射线命中列表里找「正面的门热点」(2026-12-28, 0.2.9)。
 *   · 门热点在圆柱热区【里面】→ intersectObjects 按距离排序时圆柱排前面, 不能只看 hits[0],
 *     要把整串扫一遍: 有门命中就优先。
 *   · 「正面」= (镜头 − 门) · 门朝外的法线 > 0 —— 从房子背面穿过去打中的那扇门不算 (退回老规矩 goPlace)。
 *   · 门前隔着【别的房子】的圆柱热区时 (圆柱比房子本身胖, 边界会搭到隔壁那间) 不能直接跳 ——
 *     那一下看着点的到底是前面那栋楼还是后面那扇门? 拿烘好的真布景 (房子/城堡/喷泉) 沿同一条射线
 *     再射一遍: 有东西比门热点正面还近 = 门被挡住了 → 不算 (退回老规矩 goPlace)。
 *     门热点正面比它自己那扇门扇/门框都靠前 ≥0.15 米 → 自己家的门不会被误判成"挡住"。
 *     这趟真布景射线只有「隔着别的房子」才会跑 (普通点门/点房子不走这儿)。
 */
function findDoorHit(hits) {
  let firstZonePlace = null;
  for (const h of hits) {
    const ud = h.object.userData;
    if (!ud.door) { if (firstZonePlace === null) firstZonePlace = ud.placeId; continue; }
    const spot = doorSpots[ud.placeId];
    if (!spot) continue;
    const facing = (camera.position.x - spot.x) * Math.sin(spot.yaw)
      + (camera.position.z - spot.z) * Math.cos(spot.yaw);
    if (facing <= 0) continue;
    if (bakedMeshes.length && firstZonePlace !== null && firstZonePlace !== ud.placeId) {
      const occ = raycaster.intersectObjects(bakedMeshes, false);
      if (occ.length && occ[0].distance < h.distance - 0.05) continue;   // 真被前面的房子挡住了
    }
    const place = places.find((p) => p.id === ud.placeId);
    if (place) return { place, spot };
  }
  return null;
}

function onTap(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(clickables, false);
  // 点猫优先: 点它 = 想跟它说话, 不是「走到它那儿去」(2026-12-28)
  if (hits.length && hits[0].object.userData.pet) { focusPetChat(); return; }
  const door = findDoorHit(hits);
  if (door) { jumpIntoPlace(door.place); return; }      // 点门 = 直接跳沙盒
  if (hits.length) {
    const place = places.find((p) => p.id === hits[0].object.userData.placeId);
    if (place) { goPlace(place); return; }
  }
  const pt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, pt)) walkTo(pt.x, pt.z);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { dragMoved = 0; downAt = performance.now(); }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y) - activeView().dist;
  }
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) {
    dragMoved += Math.abs(dx) + Math.abs(dy);
    if (dragMoved > 10) {
      const v = activeView();
      v.yaw -= dx * 0.006;
      v.pitch = Math.min(1.15, Math.max(0.25, v.pitch + dy * 0.004));
    }
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const v = activeView();
    v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, Math.hypot(a.x - b.x, a.y - b.y) - pinchStart));
    dragMoved = 99;
  }
});

function onPointerEnd(e) {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (!p) return;
  if (pointers.size === 0 && dragMoved <= 10 && performance.now() - downAt < 600) {
    onTap(e.clientX, e.clientY);
    hintEl.classList.add('hide');
  }
}
canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); });

canvas.addEventListener('wheel', (e) => {
  const v = activeView();
  v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, v.dist + e.deltaY * 0.015));
}, { passive: true });

backBtn.addEventListener('click', () => postHost({ type: 'mushroom:closed' }));

// ---------------------------------------------------------------- 聊天 (2026-12-28)
//
// 跟 2D 小屋里那条窄输入条一个用法 (room-sandbox/room/room-chat.js):
//   你打的字 → postHost mushroom:chat → 宿主 handleRoomChat
//              → 写进 330 主聊天框同一个会话 + 从女娃头顶冒气泡
//   AI 的话   → 宿主发 say (已在转发白名单) → 从男娃头顶冒气泡
//   ⚠️ 只做一条窄窄的输入条, 不要消息面板 (用户 2026-12-08 定的规矩)。

function syncChatState() {
  if (chatSend) chatSend.disabled = !(chatInput && chatInput.value.trim());
}

/**
 * 点猫 = 想跟它说话 (2026-12-28, 用户:「还有点宠物能像以前一样单独跟宠物说话吗」)。
 *   跟 2D 小屋 room-chat.js 的 room:pet-tap 一个行为: 输入框自动带 @名字 + 换 placeholder。
 *   ⚠️ 猫热点要排在 clickables 里最靠外 (每帧跟着猫走), 命中了就不走路。
 */
function focusPetChat() {
  const petName = nameOf('pet');
  if (chatInput) {
    chatInput.value = '@' + petName + ' ';
    syncChatState();
    setChatPlaceholder('跟' + petName + '说点什么…');
    try {
      chatInput.focus();
      const end = chatInput.value.length;
      chatInput.setSelectionRange(end, end);
    } catch (e) { /* noop */ }
  }
  toast('跟' + petName + '说话');
}

/** 猫的点击热点 (跟着它走, 每帧更新位置) */
let petZone = null;
function buildPetZone() {
  if (petZone || !actorsById.pet) return;
  petZone = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 2.5, 0.7),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  petZone.userData.pet = true;
  scene.add(petZone);
  clickables.push(petZone);
  updatePetZone();
}
function updatePetZone() {
  const pet = actorsById.pet;
  if (!petZone || !pet) return;
  petZone.position.set(pet.pos.x, 1.15, pet.pos.z);
}

function setChatPlaceholder(text) {
  if (chatInput) chatInput.placeholder = text || CHAT_PLACEHOLDER;
}

function sendChat() {
  if (!chatInput) return;
  const text = chatInput.value.trim();
  if (!text) return;
  postHost({ type: 'mushroom:chat', role: 'user', text });
  chatInput.value = '';
  syncChatState();
  setChatPlaceholder('对方正在输入…');
  // 打完字别让 canvas 抢焦点 (手机上会一直弹键盘)
  try { chatInput.blur(); } catch (e) { /* noop */ }
}

if (chatForm) {
  chatForm.addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
}
if (chatInput) {
  chatInput.addEventListener('input', syncChatState);
  // 输入条上的点击/触摸别穿到 canvas 上 (否则会被当成「点地面走路」)
  chatInput.addEventListener('pointerdown', (e) => e.stopPropagation());
  chatInput.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
  });
}
syncChatState();

// ---------------------------------------------------------------- 提示条 / 宿主桥

let toastTimer = null;
function toast(text, ms = 2600) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function postHost(msg) {
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
  } catch (e) { /* noop */ }
}

window.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'mushroom:init' && d.names) {
    identityNames = { ...identityNames, ...d.names };
  } else if (d.type === 'mushroom:notice') {
    // 宿主借小镇的提示条说话 (出错 / 没听清 之类) —— 复用输入框上面的 toast
    if (d.text) toast(String(d.text));
  } else if (d.type === 'mushroom:chat' && d.state) {
    // 宿主说「对方正在输入 / 说完了」→ 改输入框的 placeholder (不加别的 UI)
    setChatPlaceholder(d.state === 'typing' ? '对方正在输入…' : CHAT_PLACEHOLDER);
  } else if (d.type === 'mushroom:command' && d.id) {
    Promise.resolve(handleCommand(d.cmd || {})).then((r) => {
      postHost({
        type: 'mushroom:commandResult', id: d.id,
        ok: !!(r && r.ok), state: r && r.state, error: r && r.error,
        action: r && r.action, spot: r && r.spot, moved: r && r.moved,
      });
    }).catch((err) => {
      postHost({ type: 'mushroom:commandResult', id: d.id, ok: false, error: String((err && err.message) || err) });
    });
  }
});

// ---------------------------------------------------------------- 启动

const clock = new THREE.Clock();
let running = false;
let elapsed = 0;
let frameCount = 0;

/**
 * 「被别的沙盒盖住就停渲染」(2026-12-28, 用户: 「从蘑菇镇点门跳到占卜屋/旅行社之后,
 *   会停掉蘑菇屋吗? 不然手机遭不住, 返回再渲染」)。
 *
 * 为什么需要: 小镇是 iframe, 占卜屋 / 旅行社沙盒是【再盖一层】全屏 iframe ——
 *   沙盒盖上来以后小镇还在跑 rAF + 每帧 22 万面, 手机等于两个场景一起烧。
 *   (底下那个 2D 小屋早就在宿主侧睡掉了, 剩下这个 3D 小镇是最后一个还在转的。)
 *
 * 怎么判断"我被盖住了": 跟宿主同源 → 能读 `window.frameElement` (我自己那个 iframe)
 *   和 `parent.document.elementFromPoint(屏幕中心)`。
 *   · 中心点命中的还是我自己那个 iframe → 我在最上层, 照常渲染
 *   · 命中的是【别的 iframe】(沙盒) → 被盖住了, 停
 *   · 命中的是我自己的 DOM (canvas / 输入条) → 我在最上层
 *   · 单独打开 (没有父页面) / 跨域读不到 → 当作在最上层 (绝不误停)
 *   ⚠️ 轮询 500ms 就够 (用户从沙盒点返回, 半秒内画面恢复, 感知不到延迟),
 *      而且【不能只在 frame() 里查】—— 停了之后就没有帧了, 得靠定时器才能醒来。
 */
let suspended = false;

function coveredByOtherFrame() {
  try {
    const parentWin = window.parent;
    if (!parentWin || parentWin === window) return false;      // 单独打开 (探针直开 / 新标签)
    const me = window.frameElement;
    if (!me) return false;                                     // 拿不到自己 → 不当被盖住
    const doc = parentWin.document;
    const el = doc.elementFromPoint(
      Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2));
    if (!el) return false;
    if (el.tagName !== 'IFRAME') return false;                  // 命中的是我自己的 DOM → 我在最上层
    return el !== me;                                          // 命中别的 iframe → 被盖住了
  } catch (e) {
    return false;                                              // 跨域 / 读不到 → 照常渲染
  }
}

/** 停掉渲染循环 (画面冻结在最后一帧, 状态都还在) */
function suspend() {
  if (suspended || !running) return false;
  suspended = true;
  running = false;                    // frame() 下一帧就停, 不再排 rAF
  return true;
}

/** 恢复渲染 (用户从沙盒返回) */
function resume() {
  if (!suspended) return false;
  suspended = false;
  running = true;
  clock.start();                      // 重置 delta —— 不然醒来第一帧 delta = 睡了多久那么大
  requestAnimationFrame(frame);
  return true;
}

// 500ms 一次看一眼「我是不是被盖住了」。停着的时候也照查 (要靠它醒来)。
setInterval(() => {
  if (coveredByOtherFrame()) suspend();
  else resume();
}, 500);

function frame() {
  if (!running) return;
  frameCount++;
  // ⚠️ dt 上限放到 0.2: 之前卡 0.05, 慢机器 (软件渲染/老手机) 上小人直接变慢动作。
  const dt = Math.min(0.2, clock.getDelta());
  elapsed += dt;
  for (const a of actors) stepActor(a, dt);
  for (const a of actors) animateActor(a, dt);
  updateFlow(dt, elapsed);
  updateCamera(dt);
  updateBubbles();
  updatePetZone();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

async function start() {
  resize();
  initPropTemplates();
  buildGround();
  buildRoads();
  for (const p of PLACES) {
    const { approach, look } = buildPlace(p);
    places.push({ ...p, approach, look });
  }
  buildFountain();
  buildProps();
  bakeAll();

  await loadCharacters();
  buildPetZone();                 // 点猫 = 跟它说话 (2026-12-28)
  for (const a of actors) animateActor(a, 0);
  updateCamera(0.016);
  updateFlow(0.016, 0);
  // 2026-12-28 降负 ②: 阴影只烘一次 —— 投影者全是静态的 (房子/城堡/喷泉/花草,
  //   角色是 Sprite 不投影; 喷泉流动只改贴图偏移, 不动几何) → 以前 shadowMap.autoUpdate
  //   默认 true, 每帧白跑一趟 ~22 万面的深度图。这里关掉自动 + needsUpdate 一次:
  //   下一帧 render 时烘一遍 (three 烘完自己把 needsUpdate 置回 false), 之后一帧都不重算。
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  running = true;
  suspended = false;
  clock.start();
  requestAnimationFrame(frame);
  loadingEl.classList.add('done');
  postHost({ type: 'mushroom:ready', version: VERSION });
}

// 探针用 (自测脚本靠它读状态 / 触发点击)
window.__town = {
  version: VERSION,
  scene, camera, renderer, actors, places, obstacles, petSpots, flow,
  walkTo, goPlace, toast, showBubble,
  /** 探针用: 点猫那个动作 (输入框预填 @名字) */
  focusPetChat,
  /** 探针用: 手动停 / 恢复渲染循环 (跟「被沙盒盖住」走的是同一对函数) */
  suspend, resume,
  /** 探针用: 现在算不算被别的 iframe 盖住 */
  coveredByOtherFrame,
  /** 探针 / 调试: 走一遍命令通道 (跟宿主转发进来的是同一条路) */
  command: (cmd) => handleCommand(cmd),
  /** 探针用: 直接摆镜头 (截图看近景) —— 会退出近景模式, 改的是「跟着人」那套视角 */
  setCam(o = {}) {
    look = null;
    if (typeof o.yaw === 'number') camFollow.yaw = o.yaw;
    if (typeof o.pitch === 'number') camFollow.pitch = o.pitch;
    if (typeof o.dist === 'number') camFollow.dist = o.dist;
  },
  /** 探针用: 模拟滚轮 / 双指缩放 (改当前视角的 dist, 夹在 [CAM_NEAR, CAM_FAR]) */
  zoom(delta) {
    const v = activeView();
    v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, v.dist + delta));
    return v.dist;
  },
  state() {
    return {
      running,
      /** 被别的沙盒盖住 → 渲染循环停了 (画面冻结, 状态都还在; 露出来会自动恢复) */
      suspended,
      /** 现在是不是「近景看某间房」(点房子 → 门脸近景), 没在近景就是 null */
      lookingAt: look ? look.placeId : null,
      cam: { yaw: +view.yaw.toFixed(3), pitch: +view.pitch.toFixed(3), dist: +view.dist.toFixed(2) },
      owner: owner ? { x: owner.pos.x, z: owner.pos.z, moving: owner.moving, dir: owner.dir } : null,
      /** 女娃脚底下是不是奶油路 (不是草地) —— 用户 2026-12-28: 「一点开就要站在路面上」 */
      ownerOnRoad: owner ? (Math.hypot(owner.pos.x, owner.pos.z) <= PLAZA_R
        || distToPaths(owner.pos.x, owner.pos.z) <= ROAD_W / 2) : false,
      actors: actors.map((a) => ({ role: a.role, x: a.pos.x, z: a.pos.z, moving: a.moving, dir: a.dir })),
      places: places.map((p) => ({ id: p.id, name: p.name, ready: p.ready, kind: p.kind, ax: p.approach.x, az: p.approach.z })),
      /** 房门热点 (2026-12-28, 0.2.9): 只有开了张的店有; x/y/z = 门热点世界中心, nx/nz = 门朝外的方向 */
      doors: Object.entries(doorSpots).map(([id, s]) => ({
        id, x: s.x, y: s.y, z: s.z, nx: Math.sin(s.yaw), nz: Math.cos(s.yaw),
      })),
      names: identityNames,
      outfits: outfitActive,
      overrides: overrideUrls.size,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      /** 渲染了多少帧 (探针用: 停了就冻结) */
      frames: frameCount,
      /** 猫在哪儿 + 点猫热点的位置 (探针用) */
      pet: petZone ? { x: petZone.position.x, y: petZone.position.y, z: petZone.position.z } : null,
      petSpots: petSpots.length,
      flowers: flowerList.length,
      tufts: tuftList.length,
      pearls: pearlList.length,
      props: [...propBatches.values()].reduce((n, l) => n + l.length, 0),
    };
  },
  /** 探针用: 这一下点在屏幕上会命中什么 (房门热点 / 房子圆柱热区 / 地面 / 什么都没有) —— 不改状态 */
  hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickables, false);
    if (hits.length && hits[0].object.userData.pet) return { kind: 'pet', n: hits.length };
    const door = findDoorHit(hits);
    if (door) return { kind: 'door', placeId: door.place.id, n: hits.length };
    if (hits.length) return { kind: 'place', placeId: hits[0].object.userData.placeId, n: hits.length };
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, pt)) return { kind: 'ground', x: pt.x, z: pt.z };
    return { kind: 'none' };
  },
  /** 把世界坐标投到屏幕, 探针用它算「点哪儿」 */
  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  },
  /** 这个点在镜头【前面】且落在画面里吗 (探针用它判断「现在点不点得到」) */
  visible(x, y, z) {
    const v = new THREE.Vector3(x, y, z);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const front = v.clone().sub(camera.position).dot(dir) > 0;
    v.project(camera);
    const rect = canvas.getBoundingClientRect();
    const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
    return {
      front, x: sx, y: sy,
      inView: front && sx > 20 && sx < rect.width - 20 && sy > 90 && sy < rect.height - 90,
    };
  },
};

start().catch((err) => {
  console.error('[蘑菇小镇] 起不来', err);
  loadingText.textContent = '小镇起不来：' + (err && err.message ? err.message : err);
});
