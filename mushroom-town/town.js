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
 *
 * 【性能】所有静态布景 (房子 / 城堡 / 喷泉) 烘焙成 3 个带顶点色的网格;
 *   草莓 / 蛋糕 / 拐杖糖 / 花 / 草 全用 InstancedMesh。整场 draw call 20 个上下。
 */
import * as THREE from './vendor/three.module.min.js?v=1';

const VERSION = '0.2.0';
const PACK_URL = '../room-sandbox/room/assets/room-v2/config/character-pack.json';
const ROOM_BASE = '../room-sandbox/';

// ---------------------------------------------------------------- 常量

const TOWN_RADIUS = 56;      // 小镇可走半径
const WALK_SPEED = 5.0;      // 米/秒
const CHAR_HEIGHT = 1.9;     // 角色牌子的世界高度 (画布 192x304)
const CANVAS_W = 192, CANVAS_H = 304, ANCHOR_X = 96, ANCHOR_Y = 296;
const SPAWN = { x: 0, z: 40 };   // 站远一点: 四栋建筑一进门就都在画面里 (手机竖屏)
const PLAZA_R = 8;
const ROAD_W = 3.0;

/** 三个角色进镇子时站哪儿 (男娃 / 猫【不跟班】, 自己站在路边) */
const ACTOR_STARTS = [
  { role: 'owner', x: SPAWN.x, z: SPAWN.z },
  { role: 'companion', x: 2.4, z: 27 },
  { role: 'pet', x: -3.2, z: 30.5 },
];

/**
 * 三间房 + 游乐场城堡。ready=false 的只走到门口, 不跳。
 * face = 门朝哪儿 (世界坐标的一个点); 房子按它转, 所以「错落」不是摆整齐的一排。
 *
 * ⚠️ 手机竖屏水平视野只有 36° 出头: 从出生点 (0,40) 的镜头 (0,55.6) 看过去,
 *    这四栋的方位角是 -12.8° / +9.4° / -6.1° / +1.3°, 互相不挡 (2026-12-27 算过)。
 */
const PLACES = [
  { id: 'tarot', kind: 'house', style: 'mushroom', name: '占卜屋',
    x: -11.5, z: 5, face: [-1, 2], target: 'tarot', ready: true },
  { id: 'travel', kind: 'house', style: 'tower', name: '旅行社',
    x: 10.5, z: -8, face: [0, -6], target: 'cove', ready: true },
  { id: 'adventure', kind: 'house', style: 'cake', name: '冒险馆',
    x: -8, z: -19, face: [0, -17], target: 'adventure', ready: false,
    closedText: '冒险馆还没开张 —— 以后这里会开剧本杀 / 视觉小说' },
  { id: 'playground', kind: 'castle', name: '游乐场',
    x: 2, z: -36, face: [2, -20], target: 'playground', ready: false,
    closedText: '游乐场还在建 —— 城堡先立在这儿' },
];

/** 奶油小路 (折线)。第一段是拱门出来的路 —— 一直铺到镇子边上。 */
const ROADS = [
  [[0, 57], [0, 7.4]],
  [[0, -7.4], [-1.2, -13], [0.6, -20], [2, -26.6]],
  [[5.1, -6.2], [5.9, -7.1]],
  [[-0.3, -16.4], [-3.4, -17.9]],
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

function faceDir(p) {
  const dx = p.face[0] - p.x, dz = p.face[1] - p.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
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
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#fff1d2';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = rnd() * H, r = 26 + rnd() * 40;
      const dark = rnd() < 0.45;
      wrapDraw(g, W, H, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, dark ? 'rgba(240,205,150,0.35)' : 'rgba(255,255,255,0.5)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
    g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = rnd() * H, len = 20 + rnd() * 40;
      g.strokeStyle = 'rgba(244,214,168,0.5)';
      g.lineWidth = 2 + rnd() * 3;
      wrapDraw(g, W, H, x, y, 60, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.quadraticCurveTo(px + len * 0.5, py + (rnd() - 0.5) * 14, px + len, py + (rnd() - 0.5) * 8);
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8ecff);
scene.fog = new THREE.Fog(0xc8ecff, 95, 200);
scene.add(bakeRoot);

const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 420);

scene.add(new THREE.HemisphereLight(0xfff8ee, 0xa8dc8c, 1.55));
const sun = new THREE.DirectionalLight(0xffe9c4, 2.3);
sun.position.set(22, 40, 26);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -52; sun.shadow.camera.right = 52;
sun.shadow.camera.top = 52; sun.shadow.camera.bottom = -52;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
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
/** 猫能去待着的地方 (草莓丛 / 纸杯蛋糕) —— 对应 2D 小屋里「猫能趴的家具」 */
const petSpots = [];

function buildGround() {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(TOWN_RADIUS + 30, 96),
    new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const hillColors = [0x7cc46a, 0x6fb85f, 0x86cf78];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const hill = mesh(new THREE.SphereGeometry(24 + rnd() * 10, 20, 12),
      mat(hillColors[i % 3], { roughness: 0.95 }), Math.cos(a) * 104, -6, Math.sin(a) * 104);
    hill.scale.y = 0.55;
    scene.add(hill);
  }

  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const n = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      g.add(mesh(new THREE.SphereGeometry(1.6 + rnd() * 1.4, 14, 10), cloudMat, (k - n / 2) * 2.2, rnd() * 0.8, rnd() * 1.2));
    }
    const a = rnd() * Math.PI * 2;
    g.position.set(Math.cos(a) * (50 + rnd() * 50), 24 + rnd() * 12, Math.sin(a) * (50 + rnd() * 50));
    scene.add(g);
  }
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

  // 路两侧的奶油边 (参考图那种挤出来的奶油花边)
  const puffSpots = [];
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    const steps = Math.max(2, Math.round(len / 0.85));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = ax + dx * t, cz = az + dz * t;
      if (Math.hypot(cx, cz) < PLAZA_R - 0.2) continue;
      for (const side of [-1, 1]) {
        puffSpots.push([cx + nx * (ROAD_W / 2 + 0.15) * side, 0.22, cz + nz * (ROAD_W / 2 + 0.15) * side, 0.85 + rnd() * 0.4]);
      }
    }
  }
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * Math.PI * 2;
    const x = Math.cos(a) * (PLAZA_R + 0.15), z = Math.sin(a) * (PLAZA_R + 0.15);
    if (distToPaths(x, z) < ROAD_W / 2 + 0.4) continue;
    puffSpots.push([x, 0.24, z, 0.95 + rnd() * 0.35]);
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

/** 冒险馆: 巧克力淋面【蛋糕房】(两层蛋糕胚 + 巧克力圆顶 + 奶油滴边 + 顶上一颗大草莓) */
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
  const top = new THREE.Mesh(strawberryGeo, propMat);
  top.position.set(0, 5.5, 0);
  top.scale.setScalar(2.4);
  scene.add(top);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    g.add(mesh(new THREE.SphereGeometry(0.11, 8, 6), GOLD(), Math.sin(a) * 2.3, 4.72, Math.cos(a) * 2.3));
  }

  addDoor(g, 2.78);
  addWindow(g, -0.95, 2.0, 2.62, 0.5);
  addWindow(g, 0.95, 2.0, 2.62, 0.5);

  // 招牌: 两根拐杖糖杆中间拉着的横幅牌 (在门右边, 斜着朝广场)
  const banner = new THREE.Group();
  for (const sx of [-1, 1]) {
    banner.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.5, 12), mat(0xfffaf2), sx * 1.42, 1.25, 0));
    for (let i = 0; i < 4; i++) {
      banner.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.22, 12), mat(0xe8383f, { roughness: 0.45 }), sx * 1.42, 0.35 + i * 0.55, 0));
    }
    banner.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), GOLD(), sx * 1.42, 2.6, 0));
  }
  const pl = addPlaque(banner, '冒险馆', 'choco', 2.4, 1.15);
  pl.position.set(0, 1.62, 0.14);
  banner.position.set(3.3, 0, 3.2);
  banner.rotation.y = -0.5;
  g.add(banner);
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

  // 气球
  const balloonColors = [0xff8fb1, 0x8fd3ff, 0xffe08a];
  balloonColors.forEach((c, i) => {
    const bx = -2.4 + i * 2.4, by = 9.2 + (i % 2) * 0.9;
    g.add(mesh(new THREE.SphereGeometry(0.6, 14, 12), mat(c, { roughness: 0.35 }), bx, by, R - 0.3));
    const str = mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6), mat(0xffffff), bx, by - 1.6, R - 0.3);
    g.add(str);
  });

  // 招牌: 挂在正面右边的角塔上 (不压拱门)
  const holder = new THREE.Group();
  holder.position.set(5.62, 2.6, 5.62);
  holder.rotation.y = Math.PI / 4;
  const pl = addPlaque(holder, '游乐场', 'rose', 2.6, 1.25);
  pl.position.set(0, 0, 0.14);
  g.add(holder);
}

function buildPlace(p) {
  const g = new THREE.Group();
  let approachDist = 4.7, obstacleR = 3.6, clickR = 4.1, clickH = 6.4;
  if (p.kind === 'castle') {
    buildCastle(g);
    approachDist = 9.5; obstacleR = 7.4; clickR = 7.2; clickH = 11;
  } else if (p.style === 'mushroom') {
    buildMushroomHouse(g);
    clickH = 6.6;
  } else if (p.style === 'tower') {
    buildTowerHouse(g);
    clickH = 9.4;
  } else {
    buildCakeHouse(g);
    clickH = 7.6;
  }
  const d = faceDir(p);
  g.position.set(p.x, 0, p.z);
  g.rotation.y = Math.atan2(d.x, d.z);      // 本地 +z (门) 朝 face
  bakeRoot.add(g);

  obstacles.push({ x: p.x, z: p.z, r: obstacleR });
  const zone = new THREE.Mesh(
    new THREE.CylinderGeometry(clickR, clickR, clickH, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(p.x, clickH / 2, p.z);
  zone.userData.placeId = p.id;
  scene.add(zone);
  clickables.push(zone);
  return new THREE.Vector3(p.x + d.x * approachDist, 0, p.z + d.z * approachDist);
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
  obstacles.push({ x: 0, z: 0, r: 3.2 });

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

let strawberryGeo = null, cupcakeGeo = null, caneGeo = null, lollipopGeo = null;

function buildStrawberryTpl(g) {
  const body = mesh(new THREE.ConeGeometry(0.36, 0.62, 14), mat(0xe8383f, { roughness: 0.5 }), 0, 0.31, 0);
  body.rotation.x = Math.PI;      // 尖朝下
  g.add(body);
  g.add(mesh(new THREE.ConeGeometry(0.26, 0.16, 8), mat(0x4caf50), 0, 0.64, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.03, 5, 4), mat(0xffe08a), Math.cos(a) * 0.24, 0.38, Math.sin(a) * 0.24));
  }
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

function buildProps() {
  strawberryGeo = templateGeo(buildStrawberryTpl);
  cupcakeGeo = templateGeo(buildCupcakeTpl);
  caneGeo = templateGeo(buildCaneTpl);
  lollipopGeo = templateGeo(buildLollipopTpl);

  const occupied = [];
  for (const s of ACTOR_STARTS) occupied.push({ x: s.x, z: s.z, r: 1.3 });
  const free = (x, z, r) => {
    if (Math.hypot(x, z) > TOWN_RADIUS - 1.5) return false;
    if (Math.hypot(x, z) < PLAZA_R + 0.5) return false;
    if (distToPaths(x, z) < ROAD_W / 2 + r * 0.6 + 0.3) return false;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    for (const p of places) if (Math.hypot(x - p.approach.x, z - p.approach.z) < 2.2 + r) return false;
    for (const o of occupied) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    return true;
  };
  const put = (x, z, r) => occupied.push({ x, z, r });
  const flowerColors = [0xff8fb1, 0xffffff, 0xffe08a, 0xb99cff, 0xffb3c7];

  const drop = (x, z) => {
    const k = rnd();
    if (k < 0.30) {
      const s = 1.3 + rnd() * 0.9;
      if (!free(x, z, 0.45 * s)) return;
      addProp(strawberryGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.4 * s);
      petSpots.push({ x, z, kind: '草莓丛' });
    } else if (k < 0.44) {
      const s = 1.0 + rnd() * 0.45;
      if (!free(x, z, 0.6 * s)) return;
      addProp(cupcakeGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.55 * s);
      petSpots.push({ x, z, kind: '纸杯蛋糕' });
    } else if (k < 0.54) {
      if (!free(x, z, 0.4)) return;
      addProp(caneGeo, x, z, 1.1 + rnd() * 0.5, rnd() * 6.28);
      put(x, z, 0.35);
    } else if (k < 0.63) {
      if (!free(x, z, 0.25)) return;
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        pearlList.push({ x: x + (rnd() - 0.5) * 0.9, y: 0.1, z: z + (rnd() - 0.5) * 0.9, s: 0.8 + rnd() * 0.7 });
      }
      put(x, z, 0.2);
    } else if (k < 0.82) {
      if (!free(x, z, 0.3)) return;
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        flowerList.push({
          x: x + (rnd() - 0.5) * 1.1, z: z + (rnd() - 0.5) * 1.1,
          s: 1.1 + rnd() * 0.9, c: Math.floor(rnd() * flowerColors.length), rot: rnd() * 6.28,
        });
      }
      put(x, z, 0.3);
    } else {
      if (!free(x, z, 0.25)) return;
      for (let i = 0; i < 3; i++) {
        tuftList.push({ x: x + (rnd() - 0.5) * 0.8, z: z + (rnd() - 0.5) * 0.8, s: 0.8 + rnd() * 0.8 });
      }
      put(x, z, 0.25);
    }
  };

  // 路边: 沿着每段路两侧成排摆
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
    for (let d = 0.9; d < len; d += 1.05) {
      for (const side of [-1, 1]) {
        const off = ROAD_W / 2 + 0.9 + rnd() * 1.5;
        drop(ax + ux * d + nx * off * side, az + uz * d + nz * off * side);
      }
    }
  }
  // 广场一圈
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + 0.2;
    const r = PLAZA_R + 1.5 + rnd() * 1.2;
    drop(Math.cos(a) * r, Math.sin(a) * r);
  }
  // 路上的金珠 (参考图里路上也有)
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    for (let d = 2; d < len - 1; d += 3.2 + rnd() * 3) {
      const t = d / len;
      pearlList.push({
        x: ax + dx * t + (rnd() - 0.5) * (ROAD_W - 0.8), y: 0.16,
        z: az + dz * t + (rnd() - 0.5) * (ROAD_W - 0.8), s: 0.7 + rnd() * 0.5,
      });
    }
  }

  // 草地里的花 / 草丛
  let n = 0, guard = 0;
  while (n < 300 && guard++ < 4000) {
    const a = rnd() * Math.PI * 2, r = 9 + rnd() * (TOWN_RADIUS - 11);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.3)) continue;
    flowerList.push({ x, z, s: 0.8 + rnd() * 0.9, c: n % flowerColors.length, rot: rnd() * 6.28 });
    n++;
  }
  n = 0; guard = 0;
  while (n < 620 && guard++ < 5000) {
    const a = rnd() * Math.PI * 2, r = 9 + rnd() * (TOWN_RADIUS - 10);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.2)) continue;
    tuftList.push({ x, z, s: 0.7 + rnd() * 0.9 });
    n++;
  }

  // 棒棒糖树 (远处当背景, 不挡路)
  const candy = [0xff8fb1, 0x8fd3ff, 0xffe08a, 0xb99cff, 0x9be7a8];
  const lollies = [];
  n = 0; guard = 0;
  while (n < 14 && guard++ < 600) {
    const a = rnd() * Math.PI * 2, r = 18 + rnd() * 34;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 1.4)) continue;
    addProp(lollipopGeo, x, z, 0.9 + rnd() * 0.6, rnd() * 6.28);
    lollies.push({ x, z, c: candy[n % candy.length] });
    obstacles.push({ x, z, r: 0.7 });
    put(x, z, 1.0);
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
  const t = new THREE.Vector3(x, 0, z);
  pushOutOfObstacles(t);
  owner.target = t;
  owner.stopDist = 0.12;
  owner.pendingPlace = null;
  owner.onArrive = [];
}

function goPlace(place) {
  if (!owner) return;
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
    case 'use': case 'enterDoor': case 'travel': case 'companionTravel': case 'houseMap':
      return fail('not_supported_in_town');
    default:
      return fail('unknown_command');
  }
}

// ---------------------------------------------------------------- 镜头

const camFocus = new THREE.Vector3(SPAWN.x, 1.4, SPAWN.z);
let camYaw = 0;            // 0 = 镜头在角色南边 (朝北看)
let camPitch = 0.4;        // 俯角: 太大就只看得到草地, 看不到房子和天
let camDist = 17;

function updateCamera(dt) {
  if (!owner) return;
  const k = Math.min(1, dt * 6);
  camFocus.x += (owner.pos.x - camFocus.x) * k;
  camFocus.z += (owner.pos.z - camFocus.z) * k;
  camFocus.y = 1.4;
  camera.position.set(
    camFocus.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
    camFocus.y + Math.sin(camPitch) * camDist,
    camFocus.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist);
  camera.lookAt(camFocus);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 竖屏手机: 视野放宽一点, 不然只能看到一条缝 (70°: 水平视野约 36°)
  camera.fov = w < h ? 70 : 48;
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

function onTap(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(clickables, false);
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
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y) - camDist;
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
      camYaw -= dx * 0.006;
      camPitch = Math.min(1.15, Math.max(0.25, camPitch + dy * 0.004));
    }
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    camDist = Math.min(30, Math.max(7, Math.hypot(a.x - b.x, a.y - b.y) - pinchStart));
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
  camDist = Math.min(30, Math.max(7, camDist + e.deltaY * 0.01));
}, { passive: true });

backBtn.addEventListener('click', () => postHost({ type: 'mushroom:closed' }));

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

function frame() {
  if (!running) return;
  // ⚠️ dt 上限放到 0.2: 之前卡 0.05, 慢机器 (软件渲染/老手机) 上小人直接变慢动作。
  const dt = Math.min(0.2, clock.getDelta());
  elapsed += dt;
  for (const a of actors) stepActor(a, dt);
  for (const a of actors) animateActor(a, dt);
  updateFlow(dt, elapsed);
  updateCamera(dt);
  updateBubbles();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

async function start() {
  resize();
  buildGround();
  buildRoads();
  for (const p of PLACES) {
    const approach = buildPlace(p);
    places.push({ ...p, approach });
  }
  buildFountain();
  buildProps();
  bakeAll();

  await loadCharacters();
  for (const a of actors) animateActor(a, 0);
  updateCamera(0.016);
  updateFlow(0.016, 0);
  renderer.render(scene, camera);

  running = true;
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
  /** 探针 / 调试: 走一遍命令通道 (跟宿主转发进来的是同一条路) */
  command: (cmd) => handleCommand(cmd),
  /** 探针用: 直接摆镜头 (截图看近景) */
  setCam(o = {}) {
    if (typeof o.yaw === 'number') camYaw = o.yaw;
    if (typeof o.pitch === 'number') camPitch = o.pitch;
    if (typeof o.dist === 'number') camDist = o.dist;
  },
  state() {
    return {
      running,
      owner: owner ? { x: owner.pos.x, z: owner.pos.z, moving: owner.moving, dir: owner.dir } : null,
      actors: actors.map((a) => ({ role: a.role, x: a.pos.x, z: a.pos.z, moving: a.moving, dir: a.dir })),
      places: places.map((p) => ({ id: p.id, name: p.name, ready: p.ready, kind: p.kind, ax: p.approach.x, az: p.approach.z })),
      names: identityNames,
      outfits: outfitActive,
      overrides: overrideUrls.size,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      petSpots: petSpots.length,
      flowers: flowerList.length,
      tufts: tuftList.length,
      pearls: pearlList.length,
      props: [...propBatches.values()].reduce((n, l) => n + l.length, 0),
    };
  },
  /** 探针用: 这一下点在屏幕上会命中什么 (门热区 / 地面 / 什么都没有) —— 不改状态 */
  hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickables, false);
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
