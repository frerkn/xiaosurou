/* ============================================================
 * room-fishpond.js — 花园小屋 · 鱼塘 (2026-12-24, v0.5.7)
 * ------------------------------------------------------------
 * 【玩法】(用户 2026-12-23 定, 学动物森友会)
 *   ① 水面冒一个鱼影 → 点水面抛竿 → 等咬钩 → 咬钩后 1 秒内点水面收竿
 *   ② 影子大小 = 鱼种池 + 收准后的成功率
 *        小影(鲫鱼) / 中影(鲤鱼·鲶鱼) / 大影(鲈鱼·鲷鱼) / 特大影(金枪鱼)
 *        咬钩等待 30~60 秒 (四档一样 —— 用户: 盯久了没提示会没耐心)
 *        一条鱼在池里游 3 分钟 → 游走 → 隔 20~40 秒再来一条
 *        收准后成功率: 小影 70% / 中影 60% / 大影 50% / 特大影 20%
 *        (概率只在代码里, 面板上不写 —— 用户 2026-12-23: 「面板里面脱钩概率就不要写了」)
 *
 * 【2026-12-23 晚上用户提的几处改动, 这版都做了】
 *   A. 收竿按钮就写「收竿」—— 不写「(会吓跑)」
 *   B. 「这钓鱼是盯着面板玩吗？不是盯着鱼池玩吗？」
 *      → 主战场搬到【鱼池本体】: 鱼影画在花园里那个鱼池的水面上 (Phaser 图层),
 *        点水面抛竿, 咬钩时池子上方冒「咬钩了! 快收竿!」, 1 秒内点水面 = 收竿。
 *        面板退居辅助: 只报数值 + 本塘纪录 + 最近渔获。
 *   C. 「三秒太长了, 整个一秒收竿就行了, 这样才有概率钓不到鱼」
 *      → FISHING.biteWindowMs 3000 → 1000 (modules/garden-catalog.js)
 *   D. 「那个鱼影看着太扯淡了, 能不能搞真实一点, 那种淡淡的黑影」
 *      → 鱼影改成水面上一团淡黑的鱼形影子 (椭圆身 + 摆动的尾), 不再用蓝灰渐变。
 *   E. 「点岸边的石头（左边那个大石头也会抛竿）而不是出面板,
 *      你把抛竿的点击范围缩小一点, 稍微比石头范围小一圈, 不然老是误点」
 *      → 之前用【水面椭圆】判点击 —— 但那个椭圆是按水面【外接矩形】算的,
 *        边上把岸边的石头 (尤其左边那块大石头) 也圈进去了 → 点石头也抛竿。
 *      → 改成【运行时把贴图像素读出来, 按颜色挑出真正的水】做一张掩膜:
 *        石头 / 草 / 泥土都不在掩膜里 → 点它们自然弹面板, 不会误抛竿;
 *        掩膜再【内缩一圈】(MASK_INSET), 贴着水边那一圈模糊像素也不算。
 *      → 掩膜建不起来 (图片读不出来) 时, 退回「缩小一圈的椭圆」, 不至于整个点不了。
 *   F. 「鱼也经常游到石头上还在游」
 *      → 鱼影游动的范围还是老椭圆 (比真水面宽) → 鱼游到岸边的石头上。
 *      → 用同一张掩膜算【离岸距离】(倒角距离变换):
 *        鱼身中心必须离岸 >= 1.05 倍身长 (身子 + 外圈淡影 + 尾巴都得在水里),
 *        撞岸就退回来 + 掉头; 出生点落在石头上就拉到水里。
 *        (实测: 池子最深处 76 掩膜像素, 四档鱼都放得下 —— 特大影也有 3000 多个格子可游)
 *
 * 【鱼影画在哪 —— 别写死坐标】
 *   鱼池贴图 back.png (900x1323) 里水面是个椭圆, 实测 (python 量像素, 见
 *   _reports/pond_water_region.py): 中心 (0.5233, 0.5026), 半径 (0.3856, 0.4331)
 *   —— 都是【贴图比例】。
 *   世界坐标 = sprite.x + (u - originX) * texW * scaleX (Phaser 的 origin 也是比例)。
 *   所以鱼池挪了 / 缩放了, 鱼影每帧从 sprite 重算, 不会跑偏。
 *   ⚠️ 这组椭圆现在只用来算【鱼影游动的范围】; 点哪儿算「水面」走【水面掩膜】(见 E)。
 *
 * 数据: GardenDB.ponds 表 (modules/garden-store.js)
 * 家具: garden-fish-pond-1 (花园里, 种子里 openPanel:"fishpond")
 * ============================================================ */
(function (global) {
  'use strict';

  var STYLE_ID = 'room-fishpond-style';
  var POND_ID = 'garden-fish-pond-1';

  // ---- 面板 ----
  var els = null;
  var busy = false;
  var toastTimer = null;
  var sceneToastTimer = null;
  var pollTimer = null;
  var lastPhase = '';

  // ---- 场景覆盖层 (鱼池本体上的鱼影 / 浮漂) ----
  var scene = null;
  var overlay = null;        // { container, g }
  var pondState = null;      // 最近一次读到的鱼塘状态
  var bobber = null;         // 浮漂落点 { u, v } (水面椭圆归一化坐标)
  var lastPlayerPhase = '';  // 玩家这一竿上次算到的阶段 (用来判「刚咬钩」)
  // 2026-12-24: AI 那一竿的浮漂 —— 跟玩家的【分开画】, 因为两边各钓各的
  //   (用户选「不占，可以同时钓」)。
  var aiBobber = null;
  var aiActorId = '';        // 谁在钓 (收完要让他起身, 还要让他说话)
  var aiBiteAnnounced = false;   // 这一竿的「咬钩了」播过了没 (只播一次)
  // 2026-12-24: 池子正上方的播报条。
  //   用户原话:「鱼没钓到没有失败播报, 钓到了…AI 完全不知道他钓到鱼了,
  //             给人的感觉就是一直坐那没动静没反馈」+「干脆水池上方弄个播报」。
  //   以前只有 room:notice (底部状态栏 1.4 秒小字), 站在旁边根本看不见。
  var pondBanner = null;     // { container, g, text, kind, hideAt }
  var bannerTimer = null;
  var pollAcc = 0;
  var respawnNotBefore = 0;   // 没鱼影时, 到这个时刻才补下一条 (让一条鱼游久一点)
  var hadShadow = false;      // 上一帧水面有没有鱼影 (用来判断「上一条刚走」)

  // ---- 碗莲 (2026-12-23 用户画了 5 个品种) ----
  var lotusList = [];         // 当前池子里的碗莲 (含阶段), 从库里读
  var lotusSprites = null;    // lotusId -> Phaser image
  var lotusLayer = null;      // Phaser container (碗莲画在鱼影上面 —— 它浮在水面)
  var lotusMode = false;      // 是否在「种碗莲」模式 (点水面 = 种, 不是抛竿)
  var lotusPick = '';         // 种植模式下选中的品种 key
  var lotusDirty = true;      // 碗莲有变化 → 下一帧重画

  /** 水面几何 (back.png 实测, 贴图比例) */
  var WATER = { cx: 0.5233, cy: 0.5026, rx: 0.3856, ry: 0.4331 };
  /**
   * 【可抛竿区域】= 贴图里真正的水 (掩膜), 不是那个外接椭圆。
   *   椭圆边上把岸边的石头也圈进去了 (用户 2026-12-23 报「点大石头也会抛竿」),
   *   所以改成运行时读贴图像素、按颜色挑出青蓝色的水:
   *   石头/草/泥土都不在内 → 点它们走 RoomScene 的老路 (弹面板)。
   */
  var MASK_STEP = 4;        // 掩膜降采样倍率 (贴图 4px 取 1px) —— 掩膜越小越快
  var MASK_INSET = 2;       // 内缩圈数 (掩膜像素) —— 「比石头范围小一圈」
  var MASK_CLOSE = 2;       // 闭运算半径 (补水面高光打出来的洞)
  var MASK_DIST_INF = 4096; // 距离变换的「无穷大」(×16 定点 → 256 掩膜像素, 够用了)
  var MASK_FALLBACK = 0.85; // 掩膜没建起来时, 椭圆缩到 0.85 当可抛竿范围
  /** 鱼池贴图 (掩膜建不起来时的兜底路径, 和 furniture-manifest.json 里那条一致) */
  var POND_TEXTURE_URL = 'room/assets/room-v2/game/furniture/fish-pond/back.png?v=pond2';
  var waterMask = null;     // { w, h, data, cast, key }
  var maskBuilding = false;
  var maskTried = {};       // 试过但没建成的 key → 不再重试 (免得每帧重试)
  /** 鱼影长度 (相对水面【整宽】) */
  var SHADOW_LEN = { small: 0.095, mid: 0.14, big: 0.20, huge: 0.30 };
  /** 场景轮询节奏: 没在钓时慢一点, 在钓时快一点 */
  var POLL_IDLE_MS = 1200;
  var POLL_BUSY_MS = 400;

  // ---------------------------------------------------------------- 宿主

  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) w = global.parent;
    } catch (e) { /* 跨域 */ }
    var store = w.GardenStore;
    return (store && typeof store.getPond === 'function') ? store : null;
  }

  function hostCatalog() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) w = global.parent;
    } catch (e) { /* 跨域 */ }
    return w.GardenCatalog || null;
  }

  function hostScene() {
    return global.__roomScene || null;
  }

  /** 咬钩窗口 (毫秒) —— 2026-12-23 用户改: 3 秒 → 1 秒 */
  function windowMs() {
    var cat = hostCatalog();
    return (cat && cat.FISHING && cat.FISHING.biteWindowMs) || 1000;
  }

  // ---------------------------------------------------------------- 样式

  var CSS = [
    '#room-fishpond{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-fishpond[hidden]{display:none;}',
    '#room-fishpond .fp2-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 20% 10%,rgba(170,224,236,.55),transparent 55%),radial-gradient(circle at 86% 92%,rgba(196,232,196,.5),transparent 55%),rgba(58,72,80,.46);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-fishpond .fp2-panel{position:relative;width:min(100%,460px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#f4fdff 0%,#eaf6ff 44%,#eef7e6 100%);box-shadow:0 20px 50px rgba(60,96,110,.38),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(150,206,224,.45);overflow:hidden;}',
    '#room-fishpond .fp2-panel.fp2-anim{animation:fp2Pop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes fp2Pop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-fishpond .fp2-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#bfe6f2 0%,#d9f0e2 62%,#e8f6d8 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-fishpond .fp2-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(70,120,140,.45));}',
    '#room-fishpond .fp2-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-fishpond .fp2-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#2f7f9e 0%,#4f9e8a 55%,#7fa85a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-fishpond .fp2-badge{margin-left:8px;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.75);color:#3f7f92;box-shadow:inset 0 0 0 1.5px rgba(160,212,228,.9);}',
    '#room-fishpond .fp2-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#8fc9dd,#4f8fa8);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(70,130,150,.4);cursor:pointer;}',
    '#room-fishpond .fp2-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-fishpond .fp2-close:active{transform:scale(.92);}',
    '#room-fishpond .fp2-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-fishpond .fp2-sec{margin-bottom:12px;}',
    '#room-fishpond .fp2-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-fishpond .fp2-sec-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#eaf7fb);box-shadow:inset 0 0 0 1.5px #bfe0ea,0 1px 3px rgba(90,140,160,.2);}',
    '#room-fishpond .fp2-sec-ico svg{width:13px;height:13px;fill:#4f8fa8;}',
    '#room-fishpond .fp2-sec-name{font-size:13.5px;font-weight:800;color:#3f7f92;letter-spacing:.04em;}',
    '#room-fishpond .fp2-sec-count{margin-left:auto;font-size:10.5px;color:#8fb0bc;}',

    // —— 状态条 ——
    '#room-fishpond .fp2-status{padding:12px 14px;border-radius:18px;background:linear-gradient(180deg,#fff 0%,#f2fbff 100%);box-shadow:0 3px 10px rgba(90,140,160,.16),inset 0 0 0 1.5px #cfe6ee;}',
    '#room-fishpond .fp2-status-title{font-size:13px;font-weight:800;color:#2f6f86;margin-bottom:3px;}',
    '#room-fishpond .fp2-status-sub{font-size:11.5px;color:#7c9aa8;line-height:1.6;}',
    // ⚠️ 2026-12-23: 原来这里有 .fp2-bar / .fp2-bar i / .fp2-bar.bite i 三条进度条样式,
    //   用户说「这个钓鱼面板里就不要用进度条告诉用户还有多长时间了,
    //   钓鱼本来就是图一个惊喜」→ 整个进度条删掉, 连"还要等 X 秒"的文字也一起删。
    '#room-fishpond .fp2-tip{margin:0 4px 10px;font-size:11px;color:#7c9aa8;line-height:1.65;}',
    '#room-fishpond .fp2-action{display:block;width:100%;padding:11px;margin:0 0 7px;border-radius:999px;border:0;background:linear-gradient(90deg,#6fb9cf,#4f9e8a);color:#fff;font-size:13.5px;font-weight:800;letter-spacing:.05em;box-shadow:0 3px 9px rgba(70,140,150,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-fishpond .fp2-action[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    '#room-fishpond .fp2-action.bite{background:linear-gradient(90deg,#ffb877,#f0713f);animation:fp2Pulse .5s ease-in-out infinite alternate;}',
    '@keyframes fp2Pulse{from{transform:scale(1);}to{transform:scale(1.03);}}',
    '#room-fishpond .fp2-rec{padding:10px 12px;border-radius:16px;background:linear-gradient(180deg,#fffdf4,#fff6e2);box-shadow:inset 0 0 0 1.5px #ffe2a8;font-size:11.5px;color:#8a6a34;line-height:1.7;}',
    '#room-fishpond .fp2-rec b{color:#c9863f;}',
    '#room-fishpond .fp2-log{display:flex;flex-direction:column;gap:4px;}',
    '#room-fishpond .fp2-log-row{display:flex;align-items:center;gap:7px;font-size:11px;color:#7c9aa8;padding:3px 2px;}',
    '#room-fishpond .fp2-log-name{font-weight:800;color:#4f7f8e;}',
    '#room-fishpond .fp2-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(168,206,214,.45);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(246,252,246,.9));}',
    '#room-fishpond .fp2-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#8fb0bc;}',
    '#room-fishpond .fp2-toast{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);max-width:86%;padding:7px 13px;border-radius:999px;background:rgba(40,64,76,.88);color:#fff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .18s;}',
    '#room-fishpond .fp2-toast.fp2-show{opacity:1;}',
    // 钓到大鱼的卡片
    '#room-fishpond .fp2-card{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(30,50,60,.5);z-index:5;}',
    '#room-fishpond .fp2-card-box{width:78%;padding:18px 16px;border-radius:22px;background:linear-gradient(160deg,#fffdf4,#ffeec8);text-align:center;box-shadow:0 16px 40px rgba(120,90,30,.4),inset 0 0 0 3px #fff;animation:fp2Pop .3s cubic-bezier(.2,.9,.3,1.2);}',
    '#room-fishpond .fp2-card-title{font-size:12px;color:#a07a3c;letter-spacing:.16em;margin-bottom:6px;}',
    '#room-fishpond .fp2-card-name{font-size:22px;font-weight:900;color:#8a5a1e;margin-bottom:4px;}',
    '#room-fishpond .fp2-card-size{font-size:13px;color:#a07a3c;margin-bottom:12px;}',

    // —— 场景里的提示条 (不开面板也能看见) ——
    '#room-fishpond-scene-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:80;max-width:72%;padding:9px 17px;border-radius:999px;background:rgba(26,50,60,.9);color:#fff;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .2s;box-shadow:0 8px 20px rgba(16,44,54,.4);font-family:ui-sans-serif,system-ui,"PingFang SC","Microsoft YaHei",sans-serif;}',
    '#room-fishpond-scene-toast.fp2-show{opacity:1;}',

    // —— 碗莲 (2026-12-23) ——
    '#room-fishpond .fp2-lotus-btn{display:block;width:100%;padding:10px;margin:0 0 8px;border-radius:999px;border:2px solid #bfe0c8;background:linear-gradient(180deg,#f4fff4,#e2f5e2);color:#3f7f5a;font-size:13px;font-weight:800;letter-spacing:.05em;box-shadow:0 2px 7px rgba(90,150,110,.2);cursor:pointer;font-family:inherit;}',
    '#room-fishpond .fp2-lotus-btn.on{background:linear-gradient(90deg,#ffb877,#f0713f);border-color:#ffd0a8;color:#fff;box-shadow:0 3px 9px rgba(220,120,60,.34);}',
    '#room-fishpond .fp2-lotus-btn[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    // —— 场景里的「种碗中」条 (不开面板也能退出种植) ——
    '#room-fishpond-lotus-bar{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:20;display:none;align-items:center;gap:10px;padding:7px 8px 7px 16px;border-radius:999px;background:rgba(26,50,60,.92);color:#fff;font-size:12.5px;font-weight:700;white-space:nowrap;box-shadow:0 8px 22px rgba(16,44,54,.45);font-family:ui-sans-serif,system-ui,"PingFang SC","Microsoft YaHei",sans-serif;}',
    '#room-fishpond-lotus-bar.on{display:flex;}',
    '#room-fishpond-lotus-bar button{padding:5px 14px;border-radius:999px;border:0;background:linear-gradient(90deg,#ffb877,#f0713f);color:#fff;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;box-shadow:0 2px 6px rgba(220,120,60,.4);}',
    '#room-fishpond .fp2-picks{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px;}',
    '#room-fishpond .fp2-pick{flex:1 1 46%;padding:8px 6px;border-radius:13px;border:2px solid #cfe6ee;background:linear-gradient(180deg,#fff,#f2fbff);color:#3f7f92;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;line-height:1.35;}',
    '#room-fishpond .fp2-pick small{display:block;font-size:9.5px;font-weight:400;color:#8fb0bc;margin-top:2px;}',
    '#room-fishpond .fp2-pick.on{border-color:#6fb9cf;background:linear-gradient(180deg,#e8f8ff,#cdeefb);box-shadow:0 0 0 2px rgba(111,185,207,.3);}',
    '#room-fishpond .fp2-lotus-row{display:flex;align-items:center;gap:7px;padding:6px 2px;border-bottom:1px dashed rgba(180,214,222,.5);}',
    '#room-fishpond .fp2-lotus-row:last-child{border-bottom:0;}',
    '#room-fishpond .fp2-lotus-name{flex:1 1 auto;min-width:0;font-size:11.5px;font-weight:800;color:#4f7f8e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-fishpond .fp2-lotus-state{font-size:10px;color:#8fb0bc;white-space:nowrap;}',
    '#room-fishpond .fp2-lotus-state.ripe{color:#c9863f;font-weight:800;}',
    '#room-fishpond .fp2-lotus-pick{padding:4px 9px;border-radius:999px;border:1.5px solid #e2b8b0;background:linear-gradient(180deg,#fff,#fdf0ee);color:#b06a5e;font-size:10px;font-weight:800;cursor:pointer;font-family:inherit;white-space:nowrap;}',
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function svgIcon(kind) {
    if (kind === 'sparkle') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/></svg>';
    if (kind === 'close') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    if (kind === 'fish') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12c3-4 7-6 11-6 3 0 5 2 7 6-2 4-4 6-7 6-4 0-8-2-11-6zm2 0c2 2.6 5 4 8 4 2 0 3.5-1 4.5-2.4L19 12l-1.5-1.6C16.5 11.8 15 11 13 11c-3 0-6 1.4-8 4z"/></svg>';
    if (kind === 'flower') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1.6 0 2.7 1.2 2.7 2.6 1.4-.4 2.9.4 3.3 1.8.4 1.4-.4 2.9-1.8 3.3 1.4.4 2.2 1.9 1.8 3.3-.4 1.4-1.9 2.2-3.3 1.8 0 1.4-1.1 2.6-2.7 2.6s-2.7-1.2-2.7-2.6c-1.4.4-2.9-.4-3.3-1.8-.4-1.4.4-2.9 1.8-3.3-1.4-.4-2.2-1.9-1.8-3.3.4-1.4 1.9-2.2 3.3-1.8C9.3 4.2 10.4 3 12 3zm0 5.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6z"/></svg>';
    return '';
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ⚠️ 2026-12-23: 原来这里有个 fmtMs() (把毫秒转成「X 秒 / X 分 X 秒」),
  //   只被进度条和「还要等 X 秒」用 —— 用户说不要告诉还有多长时间, 一起删了。

  // ---------------------------------------------------------------- DOM

  function ensureDom() {
    if (els) return els;
    ensureStyle();

    var root = document.createElement('div');
    root.id = 'room-fishpond';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '鱼塘');

    var backdrop = document.createElement('div');
    backdrop.className = 'fp2-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'fp2-panel';

    var head = document.createElement('div');
    head.className = 'fp2-head';
    head.innerHTML = '<span class="fp2-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="fp2-title">鱼塘</span>'
      + '<span class="fp2-badge" id="fp2-badge">看看水面</span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fp2-close';
    closeBtn.setAttribute('aria-label', '关闭鱼塘');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'fp2-body';

    var foot = document.createElement('div');
    foot.className = 'fp2-foot';
    var hint = document.createElement('div');
    hint.className = 'fp2-hint';
    hint.textContent = '在池边点水面钓鱼 · 面板看纪录';
    foot.appendChild(hint);

    var toast = document.createElement('div');
    toast.className = 'fp2-toast';

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    root.appendChild(toast);
    document.body.appendChild(root);

    // 场景提示条 (面板关着也要看得见 —— 钓鱼主要在鱼池本体上做)
    var sceneToast = document.createElement('div');
    sceneToast.id = 'room-fishpond-scene-toast';
    document.body.appendChild(sceneToast);

    // 「种碗中」条 (2026-12-23 用户试玩报: 「万一用户不想种满 5 棵呢?
    //   就不能安排一个手动退出?」) —— 不开面板也能退出种植模式。
    var lotusBar = document.createElement('div');
    lotusBar.id = 'room-fishpond-lotus-bar';
    var lotusBarTxt = document.createElement('span');
    lotusBarTxt.textContent = '种碗中 · 点水面种';
    var lotusDone = document.createElement('button');
    lotusDone.type = 'button';
    lotusDone.textContent = '完成';
    lotusDone.addEventListener('click', function () { setLotusMode(false); });
    lotusBar.appendChild(lotusBarTxt);
    lotusBar.appendChild(lotusDone);
    // 挂在 #room-game (画布容器, position:relative) 里, 贴【画面内】底部。
    //   ⚠️ 别 fixed 到 body 底部 —— 那会压住底下的相机滑块 / 建造模式 / 聊天输入框
    //   (用户 2026-12-23 提的效果问题: 退出条挡住聊天框就没法打字了)。
    var barHost = document.getElementById('room-game') || document.body;
    barHost.appendChild(lotusBar);

    els = {
      root: root, panel: panel, body: body,
      badge: head.querySelector('#fp2-badge'),
      toast: toast, sceneToast: sceneToast, lotusBar: lotusBar
    };
    return els;
  }

  /** 「种碗中」条的显示/隐藏 (种植模式 + 面板关着的时候才显示) */
  function syncLotusBar() {
    if (!els || !els.lotusBar) return;
    if (lotusMode && !isOpen()) els.lotusBar.classList.add('on');
    else els.lotusBar.classList.remove('on');
  }

  function notice(text) {
    ensureDom();
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('fp2-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (els && els.toast) els.toast.classList.remove('fp2-show'); }, 2600);
  }

  /** 场景提示条 —— 不开面板也能看见 (钓鱼在鱼池本体上做, 面板多半是关着的) */
  function sceneNotice(text) {
    ensureDom();
    if (!els.sceneToast) return;
    els.sceneToast.textContent = text;
    els.sceneToast.classList.add('fp2-show');
    if (sceneToastTimer) clearTimeout(sceneToastTimer);
    sceneToastTimer = setTimeout(function () {
      if (els && els.sceneToast) els.sceneToast.classList.remove('fp2-show');
    }, 2400);
  }

  // ---------------------------------------------------------------- 场景覆盖层

  function pondDepth(entry) {
    if (scene && typeof scene.furnitureSortY === 'function') {
      try { return scene.furnitureSortY(entry) + 2; } catch (e) { /* ignore */ }
    }
    var fp = (entry && entry.state && entry.state.footprint) || { y: 0, height: 0 };
    return (fp.y + fp.height) * 16 + 2;
  }

  // ---------------------------------------------------------------- 水面掩膜

  /**
   * 这个像素是不是水 (青蓝色)。
   *   判据和 python 量水面用的同一套 (见 _reports/pond_mask.py):
   *   色相 150~205 (青蓝) + 饱和度不太低 + 明度够 → 水; 石头(灰)/草(绿)/土(褐) 都不是。
   */
  function isWaterPixel(r, g, b, a) {
    if (a < 200) return false;
    var mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    var mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    var d = mx - mn;
    if (d <= 0) return false;
    if (d / mx < 0.12) return false;     // 太灰 → 石头
    if (mx < 72) return false;           // 太暗 → 阴影/缝
    var hue;
    if (mx === r) hue = 60 * (((g - b) / d) % 6);
    else if (mx === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
    if (hue < 0) hue += 360;
    return hue >= 150 && hue <= 205;
  }

  /** 涨 (方形半径 r) */
  function dilateMask(src, w, h, r) {
    var out = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (!src[y * w + x]) continue;
        var x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        var y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
        for (var yy = y0; yy <= y1; yy++) {
          for (var xx = x0; xx <= x1; xx++) out[yy * w + xx] = 1;
        }
      }
    }
    return out;
  }

  /** 缩 (方形半径 r) —— 周围一圈都是 1 才留 1 */
  function erodeMask(src, w, h, r) {
    var out = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (!src[y * w + x]) continue;
        var x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        var y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
        var ok = 1;
        for (var yy = y0; yy <= y1 && ok; yy++) {
          for (var xx = x0; xx <= x1; xx++) {
            if (!src[yy * w + xx]) { ok = 0; break; }
          }
        }
        out[y * w + x] = ok;
      }
    }
    return out;
  }

  /** 闭运算 (先涨后缩) —— 把水面高光打出来的洞补上 */
  function closeMask(src, w, h, r) {
    return erodeMask(dilateMask(src, w, h, r), w, h, r);
  }

  /** 贴图像素 → 掩膜 (降采样 + 闭运算 + 离岸距离) */
  function buildMaskData(pixels, w, h) {
    var mw = Math.max(1, Math.ceil(w / MASK_STEP));
    var mh = Math.max(1, Math.ceil(h / MASK_STEP));
    var raw = new Uint8Array(mw * mh);
    for (var my = 0; my < mh; my++) {
      var y0 = my * MASK_STEP;
      var y1 = Math.min(h, y0 + MASK_STEP);
      for (var mx = 0; mx < mw; mx++) {
        var x0 = mx * MASK_STEP;
        var x1 = Math.min(w, x0 + MASK_STEP);
        var hit = 0;
        for (var y = y0; y < y1 && !hit; y++) {
          for (var x = x0; x < x1; x++) {
            var i = (y * w + x) * 4;
            if (isWaterPixel(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3])) {
              hit = 1;
              break;
            }
          }
        }
        raw[my * mw + mx] = hit;
      }
    }
    var data = closeMask(raw, mw, mh, MASK_CLOSE);
    // 可抛竿区域 = 水面再内缩一圈
    var cast = erodeMask(data, mw, mh, MASK_INSET);
    // 离岸距离 (鱼影靠它保证整条鱼待在水里)
    var dist = maskDistance(data, mw, mh);
    var best = { x: 0.5, y: 0.5, d: 0 };
    for (var k = 0; k < dist.length; k++) {
      if (dist[k] > best.d && dist[k] < MASK_DIST_INF) {
        best.d = dist[k];
        best.x = ((k % mw) + 0.5) / mw;
        best.y = (Math.floor(k / mw) + 0.5) / mh;
      }
    }
    return { w: mw, h: mh, data: data, cast: cast, dist: dist, best: best, texW: w, texH: h };
  }

  /**
   * 倒角距离变换: 每个水面像素【离岸多远】(×16 定点, 单位=掩膜像素)。
   *   石头/草那一侧算 0, 往水里每进一格加 1 (斜着加 1.414)。
   *   鱼影要整条待在水里 → 就靠这个数当「安全半径」。
   */
  function maskDistance(data, w, h) {
    var INF = MASK_DIST_INF;
    var A = 16;      // 1.0
    var B = 23;      // 1.4142
    var d = new Uint16Array(w * h);
    for (var i = 0; i < d.length; i++) d[i] = data[i] ? INF : 0;
    // 正向: 上/左
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var v = d[y * w + x];
        if (!v) continue;
        if (x > 0) v = Math.min(v, d[y * w + x - 1] + A);
        if (y > 0) {
          v = Math.min(v, d[(y - 1) * w + x] + A);
          if (x > 0) v = Math.min(v, d[(y - 1) * w + x - 1] + B);
          if (x < w - 1) v = Math.min(v, d[(y - 1) * w + x + 1] + B);
        }
        d[y * w + x] = v;
      }
    }
    // 反向: 下/右
    for (var y2 = h - 1; y2 >= 0; y2--) {
      for (var x2 = w - 1; x2 >= 0; x2--) {
        var v2 = d[y2 * w + x2];
        if (!v2) continue;
        if (x2 < w - 1) v2 = Math.min(v2, d[y2 * w + x2 + 1] + A);
        if (y2 < h - 1) {
          v2 = Math.min(v2, d[(y2 + 1) * w + x2] + A);
          if (x2 < w - 1) v2 = Math.min(v2, d[(y2 + 1) * w + x2 + 1] + B);
          if (x2 > 0) v2 = Math.min(v2, d[(y2 + 1) * w + x2 - 1] + B);
        }
        d[y2 * w + x2] = v2;
      }
    }
    return d;
  }

  /** 掩膜取样 (u/v 是贴图比例 0~1) */
  function maskHit(data, w, h, u, v) {
    var x = Math.floor(u * w);
    var y = Math.floor(v * h);
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return data[y * w + x] === 1;
  }

  /**
   * 建水面掩膜 (一次性的)。
   *   优先用 Phaser 已经加载好的那张图 (不用再发一次请求);
   *   拿不到就自己 load 一遍; 都不行就退回椭圆 (maskTried 记住, 不再每帧重试)。
   *
   *   ⚠️ Phaser 4 (项目用的是 4.2.1) 的 texture.source 是【数组】,
   *      真正的图在 source[0].image (HTMLImageElement);
   *      Phaser 3 才是单个对象。两种都兼容一下。
   */
  function ensureWaterMask(entry) {
    var sprite = entry && entry.sprite;
    if (!sprite || !sprite.texture) return;
    var frame = sprite.frame;
    if (!frame || !frame.width || !frame.height) return;

    var raw = sprite.texture.source;
    var list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    var src = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      if (s.width === frame.width && s.height === frame.height) { src = s; break; }
      if (!src) src = s;
    }
    if (!src) return;

    var key = (sprite.texture.key || '') + ':' + (frame.name || '') + ':' + frame.width + 'x' + frame.height;
    if (waterMask && waterMask.key === key) return;
    if (maskBuilding || maskTried[key]) return;

    function build(drawable) {
      maskBuilding = false;
      try {
        var fw = frame.width, fh = frame.height;
        var cv = document.createElement('canvas');
        cv.width = fw; cv.height = fh;
        var ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(drawable, frame.x, frame.y, fw, fh, 0, 0, fw, fh);
        var px = ctx.getImageData(0, 0, fw, fh).data;
        var m = buildMaskData(px, fw, fh);
        m.key = key;
        waterMask = m;
      } catch (e) {
        console.warn('[鱼塘] 水面掩膜建不起来, 退回椭圆判定', e);
        waterMask = null;
        maskTried[key] = true;
      }
    }

    // ① Phaser 已经加载好的那张图
    var candidates = [];
    if (src.canvas && src.canvas.width && src.canvas.height) candidates.push(src.canvas);
    if (src.image && src.image.width && src.image.height) candidates.push(src.image);
    for (var c = 0; c < candidates.length; c++) {
      var cv0 = candidates[c];
      if (!cv0) continue;
      // 图得比这一帧还大, 否则 drawImage 取不到东西
      if (cv0.width < frame.width || cv0.height < frame.height) continue;
      maskBuilding = true;
      build(cv0);
      return;
    }

    // ② 自己 load 一遍 (Phaser 4 的 source.src 是空的 → 走这里)
    var url = src.src || POND_TEXTURE_URL;
    if (!url) { maskTried[key] = true; return; }
    maskBuilding = true;
    var img = new Image();
    img.onload = function () { build(img); };
    img.onerror = function () { maskBuilding = false; maskTried[key] = true; };
    img.src = url;
  }

  /**
   * 鱼池的水面在世界里长什么样 (每帧从 sprite 重算, 鱼池挪了/缩放了也不跑偏)。
   */
  function pondGeometry(entry) {
    var sprite = entry && entry.sprite;
    if (!sprite) return null;
    // 掩膜没建好就建 (正常只建一次; 换了贴图会自动重建)
    try { ensureWaterMask(entry); } catch (e) { /* ignore */ }
    var texW = (sprite.frame && sprite.frame.width) || 0;
    var texH = (sprite.frame && sprite.frame.height) || 0;
    if (!texW || !texH) return null;
    var sx = sprite.scaleX || 1;
    var sy = sprite.scaleY || 1;
    var ox = sprite.originX;
    var oy = sprite.originY;

    function toWorld(u, v) {
      return {
        x: sprite.x + (u - ox) * texW * sx,
        y: sprite.y + (v - oy) * texH * sy
      };
    }
    var c = toWorld(WATER.cx, WATER.cy);
    var rw = WATER.rx * texW * sx;   // 水平半径 (带符号, 镜像时也判得对)
    var rh = WATER.ry * texH * sy;
    var spanX = texW * sx;
    var spanY = texH * sy;

    /** 世界坐标 → 贴图比例 (u/v) */
    function toUV(wx, wy) {
      return {
        u: ox + (spanX ? (wx - sprite.x) / spanX : 0),
        v: oy + (spanY ? (wy - sprite.y) / spanY : 0)
      };
    }
    /** 椭圆兜底 (掩膜没建起来时用) */
    function ellipseHit(wx, wy, k) {
      var dx = (wx - c.x) / rw;
      var dy = (wy - c.y) / rh;
      return (dx * dx + dy * dy) <= k * k;
    }

    return {
      toWorld: toWorld,
      toUV: toUV,
      center: c,
      waterWidth: Math.abs(rw) * 2,
      top: sprite.y - Math.abs(texH * sy),
      // 水面半轴 (世界像素, 绝对值) —— 鱼影在池里游动时按这个算
      rx: Math.abs(rw),
      ry: Math.abs(rh),
      /**
       * 是不是【水】—— 按掩膜判 (石头/草/泥土都不算)。
       * 掩膜还没建起来时退回椭圆。
       */
      isWater: function (wx, wy) {
        if (waterMask) {
          var uv = toUV(wx, wy);
          return maskHit(waterMask.data, waterMask.w, waterMask.h, uv.u, uv.v);
        }
        return ellipseHit(wx, wy, 1);
      },
      /**
       * 能不能【抛竿】—— 水面再内缩一圈 (比石头范围小一圈)。
       * 点岸边石头时这里是 false → handleTap 返回 false → RoomScene 照旧弹面板。
       */
      isCastArea: function (wx, wy) {
        if (waterMask) {
          var uv = toUV(wx, wy);
          return maskHit(waterMask.cast, waterMask.w, waterMask.h, uv.u, uv.v);
        }
        return ellipseHit(wx, wy, MASK_FALLBACK);
      }
    };
  }

  /**
   * 水面椭圆内的【归一化坐标】(圆心 = 原点, 半径 1) → 世界坐标。
   *   u 向右, v 向下。|uv| <= 1 就在水里。
   */
  function uvToWorld(geo, uv) {
    return {
      x: geo.center.x + (Number(uv && uv.u) || 0) * geo.rx,
      y: geo.center.y + (Number(uv && uv.v) || 0) * geo.ry
    };
  }

  /** 库里存的鱼影位置 (贴图比例) → 椭圆归一化坐标, 并夹到水面里 */
  function shadowUV0(sh) {
    var u = ((Number(sh && sh.x) || 0.5) - WATER.cx) / WATER.rx;
    var v = ((Number(sh && sh.y) || WATER.cy) - WATER.cy) / WATER.ry;
    var r = Math.sqrt(u * u + v * v);
    if (r > 0.86) { u *= 0.86 / r; v *= 0.86 / r; }
    return { u: u, v: v };
  }

  // ---------------------------------------------------------------- 鱼影游动

  /**
   * 鱼影在池里【慢慢移动, 偶尔随机转向】
   * (用户 2026-12-23: 「我这个鱼池黑影是静止的吗，不能游动的吗」
   *  「不是旋转，是在池里移动」
   *  「一直头朝着一个方向移动，可以偶尔让它随机转向移动吗」)
   *
   * 做法: 鱼影带着一个【朝向 + 速度】, 每帧沿朝向走;
   *   · 每 3.5~9 秒随机换一个朝向 (所以不会一直往一个方向游);
   *   · 撞到水面边缘就夹回来 + 转向 (会「回头」, 不会卡在池边);
   *   · 身体不旋转 (用户说不要旋转), 只有尾巴在摆。
   * 状态只在内存里 (不进库) —— 换房/刷新后从库里的基准点重新开始。
   */
  var SWIM_MIN_SPEED = 0.085;      // 归一化单位/秒 (水面半径 = 1)
  var SWIM_MAX_SPEED = 0.150;
  var SWIM_EDGE = 0.92;            // 最远能游到哪 (没掩膜时的兜底)
  var SWIM_MARGIN_MAX = 39;        // 离岸余量上限 (掩膜像素) —— 池子就那么大, 别把鱼关死
  var TURN_MIN_MS = 3500;
  var TURN_MAX_MS = 9000;

  var swim = null;                 // { key, u, v, dir, speed, turnAt }

  function swimKeyOf(sh) {
    return [sh && sh.spawnAt, sh && sh.type, sh && sh.x, sh && sh.y].join('|');
  }

  /**
   * 这条鱼要离岸多远 (掩膜像素) —— 身子 + 外圈淡影 + 尾巴都得在水里。
   *   鱼画出来: 中心往前 0.5*len (身子), 往后 0.9*len (尾巴), 外圈淡影 0.775*len。
   *   → 原则上取 0.9*len, 但池子就那么大 —— 特大影整条塞进去只剩一条细缝,
   *     它会一直撞岸、老改方向 (看着像原地打转) → 给个上限, 让它还能游得开。
   */
  function swimMargin(sh) {
    if (!waterMask) return 0;
    var lenTex = 2 * WATER.rx * waterMask.texW * (SHADOW_LEN[sh && sh.type] || 0.1);
    var m = (lenTex * 0.9) / MASK_STEP + 2;
    return Math.min(m, SWIM_MARGIN_MAX);
  }

  /** 这个位置 (椭圆归一化坐标) 离岸够不够远 */
  function swimSpotOK(u, v, margin) {
    if (!waterMask) return true;
    var tx = WATER.cx + u * WATER.rx;
    var ty = WATER.cy + v * WATER.ry;
    var mx = Math.floor(tx * waterMask.w);
    var my = Math.floor(ty * waterMask.h);
    if (mx < 0 || my < 0 || mx >= waterMask.w || my >= waterMask.h) return false;
    return waterMask.dist[my * waterMask.w + mx] >= margin * 16;
  }

  /** 照这个方向走一步, 会不会踩到岸 */
  function dirStepOK(s, dir, dt, margin) {
    var du = Math.cos(dir) * s.speed * dt;
    var dv = Math.sin(dir) * s.speed * dt * 0.85;
    return swimSpotOK(s.u + du, s.v + dv, margin);
  }

  /**
   * 撞岸了 → 换个方向 (像鱼碰到岸边掉头)。
   *   先【顺着原来的方向偏一点】(贴着岸滑过去), 再试掉头, 最后才随机。
   *   (一撞就完全随机 → 鱼会原地打转, 看着像一根横线在抖)
   */
  function pickFreeDir(s, dt, margin) {
    var tries = [
      s.dir + 0.6, s.dir - 0.6, s.dir + 1.2, s.dir - 1.2,
      s.dir + Math.PI + (Math.random() - 0.5) * 1.2
    ];
    for (var i = 0; i < 6; i += 1) tries.push(Math.random() * Math.PI * 2);
    for (var j = 0; j < tries.length; j += 1) {
      if (dirStepOK(s, tries[j], dt, margin)) return tries[j];
    }
    return s.dir;        // 都走不通 → 先原地不动
  }

  /**
   * 把位置拉到水里 —— 往「最深的水点」方向找最近的一个合法点。
   *   (库里那个位置可能是老坐标, 落在岸边的石头上)
   */
  function snapToWater(u, v, margin) {
    if (!waterMask) return { u: u, v: v };
    if (swimSpotOK(u, v, margin)) return { u: u, v: v };
    var b = waterMask.best;
    var bu = (b.x - WATER.cx) / WATER.rx;
    var bv = (b.y - WATER.cy) / WATER.ry;
    for (var t = 0; t <= 1.0001; t += 0.04) {
      var tu = u + (bu - u) * t;
      var tv = v + (bv - v) * t;
      if (swimSpotOK(tu, tv, margin)) return { u: tu, v: tv };
    }
    return { u: bu, v: bv };
  }

  function swimStateFor(sh) {
    var key = swimKeyOf(sh);
    if (swim && swim.key === key) return swim;
    var base = shadowUV0(sh);
    // 库里那个位置可能是老坐标 (落在石头上) → 先拉到水里
    if (waterMask) base = snapToWater(base.u, base.v, swimMargin(sh));
    swim = {
      key: key,
      u: base.u,
      v: base.v,
      dir: Math.random() * Math.PI * 2,
      speed: SWIM_MIN_SPEED + Math.random() * (SWIM_MAX_SPEED - SWIM_MIN_SPEED),
      turnAt: 0
    };
    return swim;
  }

  /** 推进一步 (dt 单位: 秒)。nowMs 用来判断「该转向了」 */
  function swimStep(sh, nowMs, dtSec) {
    var s = swimStateFor(sh);
    var dt = Math.max(0, Math.min(0.08, Number(dtSec) || 0));
    // 游动状态是「上一次推进到哪个时刻」, 不是每次拿真实 now 比 ——
    // 否则探针里传同一个 now 就永远不转向 (真机 tick 每帧 now 递增, 没这个问题)。
    s.lastNow = Number(s.lastNow) || nowMs;
    if (nowMs < s.lastNow) s.lastNow = nowMs;   // 时间往回拨 (换房/重载) → 重置基准
    if (s.lastNow >= s.turnAt) {
      s.dir = Math.random() * Math.PI * 2;
      s.turnAt = s.lastNow + TURN_MIN_MS + Math.random() * (TURN_MAX_MS - TURN_MIN_MS);
    }
    s.lastNow = nowMs;
    var du = Math.cos(s.dir) * s.speed * dt;
    var dv = Math.sin(s.dir) * s.speed * dt * 0.85;
    var nu = s.u + du;
    var nv = s.v + dv;
    if (waterMask) {
      // 整条鱼都得在水里 → 撞岸就退回来 + 掉头 (用户: 「鱼也经常游到石头上还在游」)
      var m = swimMargin(sh);
      if (!swimSpotOK(s.u, s.v, m)) {
        // 当前位置本身就不合法 (掩膜比鱼影晚建好时会有) → 先拉回来
        var snapped = snapToWater(s.u, s.v, m);
        s.u = snapped.u; s.v = snapped.v;
      }
      if (swimSpotOK(nu, nv, m)) {
        s.u = nu; s.v = nv;
      } else {
        // 二分: 这一步最远能走到哪 (贴着石头也别踩上去)
        var lo = 0, hi = 1, bestT = 0;
        for (var i = 0; i < 12; i += 1) {
          var mid = (lo + hi) / 2;
          if (swimSpotOK(s.u + du * mid, s.v + dv * mid, m)) { bestT = mid; lo = mid; }
          else hi = mid;
        }
        s.u += du * bestT;
        s.v += dv * bestT;
        // 撞岸 → 换个方向 (别只是原路掉头, 那看着像一根横线在平移)
        s.dir = pickFreeDir(s, dt, m);
        s.turnAt = nowMs + TURN_MIN_MS + Math.random() * 3000;
      }
      return s;
    }
    // 没掩膜 → 老规矩: 椭圆边缘夹回来 + 掉头
    var r = Math.sqrt(nu * nu + nv * nv);
    if (r > SWIM_EDGE) {
      var k = SWIM_EDGE / r;
      nu *= k; nv *= k;
      s.dir = s.dir + Math.PI + (Math.random() - 0.5) * 0.9;
      s.turnAt = nowMs + TURN_MIN_MS + Math.random() * 3000;
    }
    s.u = nu; s.v = nv;
    return s;
  }

  function rotPoint(px, py, ang, ox, oy) {
    var c = Math.cos(ang), s = Math.sin(ang);
    var dx = px - ox, dy = py - oy;
    return { x: ox + dx * c - dy * s, y: oy + dx * s + dy * c };
  }

  /** 局部坐标 (原点在鱼中心) 绕原点转 ang */
  function localRot(lx, ly, ang) {
    var c = Math.cos(ang), s = Math.sin(ang);
    return { x: lx * c - ly * s, y: lx * s + ly * c };
  }

  /** 旋转椭圆 (fillEllipse 不能转, 只能自己拼多边形) */
  function fillRotEllipse(g, cx, cy, rx, ry, ang, color, alpha) {
    var N = 20;
    g.fillStyle(color, alpha);
    g.beginPath();
    for (var i = 0; i <= N; i += 1) {
      var a = (i / N) * Math.PI * 2;
      var q = rotPoint(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, ang, cx, cy);
      if (i === 0) g.moveTo(q.x, q.y);
      else g.lineTo(q.x, q.y);
    }
    g.closePath();
    g.fillPath();
  }

  /**
   * 鱼影 —— 水面上淡淡的一团黑影 (用户: 「那种淡淡的黑影」)。
   * 椭圆身 + 分叉尾, 不画眼睛/花纹 (水下看鱼影本来也看不清)。
   *
   * 【2026-12-23 晚】「鱼影的轨迹是在改变了，但头没转向啊，让它时不时的转头行吗？
   *   现在是一直横着的」
   *   → 整条鱼按【游动方向】转 (face), 再叠一个缓慢的左右摆头
   *     (±0.26 弧度, 约 2 秒一个来回) —— 看着像在找食, 不是一根横线在平移。
   *   ⚠️ face 必须用【世界坐标】算: 水面是竖椭圆, uv 的 u/v 尺度不同,
   *     直接拿 dir 当角度会让鱼头往斜上方偏。
   */
  function drawFishShadow(g, cx, cy, len, t, face) {
    var h = len * 0.38;
    var ang = (Number(face) || 0) + Math.sin(t / 2050) * 0.26;

    // 外圈更淡更宽 → 边缘化开, 不像贴纸
    fillRotEllipse(g, cx, cy, len * 0.775, h * 1.05, ang, 0x08202a, 0.12);
    // 鱼身
    fillRotEllipse(g, cx, cy, len * 0.5, h * 0.5, ang, 0x08202a, 0.34);

    // 尾巴 (左右摆) —— 分叉的尾, 像真鱼的尾鳍。
    // 局部坐标: 鱼中心 = (0,0), 鱼头朝 +x
    var baseX = -len * 0.44;
    var tailLen = len * 0.46;
    var tailH = h * 1.05;
    var tipX = baseX - tailLen;
    var notchX = tipX + tailLen * 0.38;
    var wag = Math.sin(t / 240) * 0.34;
    var base = localRot(baseX, 0, ang);

    function tailPt(lx, ly) {
      var p = localRot(lx - baseX, ly, wag);        // 先绕尾根摆
      var q = localRot(p.x + baseX, p.y, ang);      // 再跟着鱼转
      return { x: cx + q.x, y: cy + q.y };
    }
    var a1 = tailPt(tipX, -tailH);
    var a2 = tailPt(notchX, -tailH * 0.22);
    var b1 = tailPt(notchX, tailH * 0.22);
    var b2 = tailPt(tipX, tailH);
    g.fillStyle(0x08202a, 0.30);
    g.fillTriangle(cx + base.x, cy + base.y, a1.x, a1.y, a2.x, a2.y);
    g.fillTriangle(cx + base.x, cy + base.y, b1.x, b1.y, b2.x, b2.y);
  }

  /** 浮漂 (抛竿后落在鱼影那儿)。
   *
   * 【用户 2026-12-23 晚】「把提示去掉，让浮漂动得明显一点」
   *   咬钩时: 猛地沉下去 + 高频上下抖 + 一圈圈水花。
   *   等待时: 只轻轻上下浮一下 (别让人误以为咬钩)。
   *   没有文字提示之后, 浮漂就是唯一的信号 —— 所以动幅必须够大。
   */
  function drawBobber(g, x, y, biting, nowMs) {
    var dy;
    if (biting) {
      // 沉 18px, 再以 ~3.5Hz 抖 8px —— 一眼能看出来
      var ph = (nowMs % 720) / 720;
      dy = 18 + Math.sin(ph * Math.PI * 7) * 8;
    } else {
      dy = Math.sin(nowMs / 420) * 2.2;
    }
    var by = y + dy;

    if (biting) {
      for (var i = 0; i < 2; i += 1) {
        var t = ((nowMs + i * 260) % 760) / 760;
        var rr = 16 + 42 * t;
        g.lineStyle(2.4, 0xffffff, 0.75 * (1 - t));
        g.strokeEllipse(x, by + 6, rr, rr * 0.34);
      }
    } else {
      var t2 = (nowMs % 1500) / 1500;
      var r2 = 12 + 20 * t2;
      g.lineStyle(1.6, 0xffffff, 0.35 * (1 - t2));
      g.strokeEllipse(x, by, r2, r2 * 0.36);
    }

    var size = biting ? 17 : 13;
    g.fillStyle(0x08202a, 0.18);
    g.fillEllipse(x + 2, by + 5, size * 1.15, size * 0.5);
    g.fillStyle(0xffffff, 0.98);
    g.fillEllipse(x, by, size, size);
    g.fillStyle(0xd2472c, 0.98);
    g.fillEllipse(x, by - size * 0.26, size, size * 0.55);
  }

  // ---------------------------------------------------------------- 池上播报条
  // 2026-12-24: 用户原话「干脆水池上方弄个播报」—— 站在池子旁边就能看到
  //   抛竿 / 咬钩 / 钓到 / 鱼跑了, 不用盯底部那行 1.4 秒的小字。
  //   画在 Phaser 场景里 (不画 DOM): 相机移动/缩放时它自己跟着走, 不用算屏幕坐标。

  var BANNER_STYLE = {
    cast:    { fill: 0xffffff, stroke: 0x6fc7e8, text: '#0d3d52', big: false },
    bite:    { fill: 0xffe08a, stroke: 0xc98a2b, text: '#5a3a08', big: false },
    catch:   { fill: 0xffd24d, stroke: 0xb8761a, text: '#4a2c00', big: true },
    showoff: { fill: 0xffb347, stroke: 0xd2472c, text: '#5a1a00', big: true },
    miss:    { fill: 0xe8eef0, stroke: 0x8fa6ad, text: '#3c4f56', big: false },
  };

  /** 播报条摆哪: 水面【上沿】那一条 (压在池子上沿, 不挡水面中间) */
  function pondBannerPos() {
    var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
    var geo = entry ? pondGeometry(entry) : null;
    if (!geo) return null;
    var x = geo.center.x;
    var y = geo.center.y - geo.ry + 8;
    // 池子太靠上/太靠右时会被画面边切掉 → 夹到可见范围内
    try {
      var view = scene.cameras.main.worldView;
      if (view && Number.isFinite(Number(view.y))) {
        y = Math.max(y, Number(view.y) + 46);
        // 夹取要用【整条】宽度 (带鱼图鉴时比文字宽很多)
        var halfW = ((pondBanner && pondBanner.boxW) || 260) / 2 + 24;
        var left = Number(view.x) + halfW;
        var right = Number(view.x) + Number(view.width) - halfW;
        if (right > left) x = Math.min(Math.max(x, left), right);
      }
    } catch (e) { /* ignore */ }
    return { x: x, y: y };
  }

  function ensurePondBanner() {
    if (pondBanner || !scene) return pondBanner;
    // ⚠️ depth 给到【顶】: 池边那棵棕榈 / 栅栏的 sortY 都比鱼池大, 用 pondDepth()
    //    当深度会被它们盖住 (用户实测: 播报条中间被棕榈挡掉, 只剩「Co … 等着」)。
    //    播报是「系统提示」, 本来就该压在所有人/家具上面。
    var holder = scene.add.container(0, 0).setDepth(999999).setVisible(false);
    var g = scene.add.graphics();
    // 2026-12-24: 大鱼炫耀时左边放鱼图鉴 (用户画的 3 张: 鲈鱼/鲷鱼/金枪鱼)
    var img = scene.add.image(0, 0, '__DEFAULT').setVisible(false).setOrigin(0.5, 0.5);
    var text = scene.add.text(0, 0, '', {
      fontFamily: 'ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
      fontSize: '28px',
      fontStyle: 'bold',
      color: '#0d3d52',
    }).setOrigin(0.5, 0.5);
    holder.add([g, img, text]);
    pondBanner = { container: holder, g: g, image: img, text: text, kind: null, hideAt: 0 };
    return pondBanner;
  }

  function destroyPondBanner() {
    if (!pondBanner) return;
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
    if (pondBanner.container && pondBanner.container.active) pondBanner.container.destroy();
    pondBanner = null;
  }

  /**
   * 在池子上方播一条。
   * @param {string} text
   * @param {string} kind cast / bite / catch / showoff / miss
   * @param {number} ms 停留时长
   * @param {string} [fishArt] 鱼图鉴短名 (tuna / bass / snapper) —— 大鱼炫耀时左边放图
   */
  function pondSay(text, kind, ms, fishArt) {
    if (!scene) return;
    var b = ensurePondBanner();
    if (!b) return;
    var style = BANNER_STYLE[kind] || BANNER_STYLE.cast;
    var dur = Number(ms) || 2600;
    b.text.setText(String(text || '')).setColor(style.text);
    b.text.setFontSize(style.big ? '28px' : '24px');
    // ---- 鱼图鉴 (2026-12-24 用户画了 3 张: 鲈鱼/鲷鱼/金枪鱼) ----
    //   贴图 key 来自 furniture-manifest: v2-fish-tuna / -bass / -snapper
    var texKey = fishArt ? ('furniture-v2-fish-' + fishArt) : '';
    var hasArt = !!(texKey && scene.textures.exists(texKey));
    var artW = 0;
    var artH = 0;
    if (hasArt) {
      if (b.image.texture.key !== texKey) b.image.setTexture(texKey);
      artH = 108;
      artW = artH * (b.image.width / (b.image.height || 1));
      b.image.setDisplaySize(artW, artH).setVisible(true);
    } else if (b.image) {
      b.image.setVisible(false);
    }
    var pad = 22;
    var gap = 18;
    var textW = b.text.width;
    var w = pad * 2 + textW + (hasArt ? artW + gap : 0);
    var h = hasArt ? Math.max(116, artH + 16) : (style.big ? 54 : 48);
    var left = -w / 2;
    if (hasArt) {
      b.image.setPosition(left + pad + artW / 2, 0);
      b.text.setPosition(left + pad + artW + gap + textW / 2, 0);
    } else {
      b.text.setPosition(0, 0);
    }
    var g = b.g;
    g.clear();
    // 影子
    g.fillStyle(0x000000, 0.16);
    g.fillRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 22);
    // 底 + 描边
    g.fillStyle(style.fill, 0.97);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.lineStyle(3, style.stroke, 1);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 22);
    // 小尾巴 (指向水面)
    g.fillStyle(style.fill, 0.97);
    g.beginPath();
    g.moveTo(-14, h / 2 - 2);
    g.lineTo(0, h / 2 + 18);
    g.lineTo(14, h / 2 - 2);
    g.closePath();
    g.fillPath();
    var pos = pondBannerPos();
    if (pos) b.container.setPosition(pos.x, pos.y);
    b.container.setVisible(true);
    b.kind = kind;
    b.boxW = w;
    b.hideAt = Date.now() + dur;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () {
      if (pondBanner && pondBanner.container.active) pondBanner.container.setVisible(false);
      bannerTimer = null;
    }, dur);
  }

  /**
   * AI 的浮漂落点 —— **必须落在真水里**。
   *   ⚠️ 老写法是写死 {u:0.34,v:0.56~0.66} —— 那个位置正好是池子【最下沿】,
   *      一半压在岸边的石头上, 加上浮漂只有 13px, 用户站在旁边根本看不见。
   *   现在: 拿鱼影当前位置当基准 (那肯定在水里), 往旁边偏一点, 再用
   *   snapToWater 兜一遍底 (掩膜不在时手工夹回椭圆内)。
   */
  function pickAiBobber() {
    var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
    var geo = entry ? pondGeometry(entry) : null;
    // 落点选在水面【中上】那一片 (v 取负 = 往上) —— 池子下沿全是石头,
    // 以前写死 v=0.56~0.66 正好压在下沿, 一半在岸上, 加上只有 13px, 看不见。
    var cand = {
      u: 0.02 + (Math.random() - 0.5) * 0.42,
      v: -0.26 + Math.random() * 0.34
    };
    var out = snapToWater(cand.u, cand.v, 16);
    if (!geo || !waterMask) {
      var r = Math.sqrt(out.u * out.u + out.v * out.v);
      if (r > 0.84) { out.u *= 0.84 / r; out.v *= 0.84 / r; }
    }
    return out;
  }

  /**
 * 碗莲贴图缩放。
 *   贴图处理时已经按【植物主体宽度】归一化 (幼叶 120 / 中叶 160 / 开花 200 像素)
 *   —— 贴图宽度里大部分是透明的 (幼叶只有 31% 是植物), 按贴图宽度缩放会太小。
 *   → 统一 scale 就有 幼叶 < 中叶 < 开花 的视觉大小 (约 52 / 69 / 86 世界像素)。
 */
var LOTUS_SCALE = 0.43;
/** 鱼池在种子里的缩放 (碗莲按这个当基准, 鱼池缩放了碗莲跟着缩) */
var POND_BASE_SCALE = 0.56;

  /**
   * 画碗莲 (浮在水面, 盖在鱼影上面 —— 鱼在水下游)。
   *   位置用【水面椭圆归一化坐标】存库, 每帧从 sprite 重算世界坐标
   *   —— 鱼池挪了/缩放了不会跑偏 (跟鱼影同一套做法)。
   */
  function drawLotusLayer() {
    if (!lotusLayer || !lotusSprites || !scene) return;
    var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
    if (!entry) { lotusLayer.setVisible(false); return; }
    var geo = pondGeometry(entry);
    if (!geo) { lotusLayer.setVisible(false); return; }

    var k = Math.abs(entry.sprite.scaleX || POND_BASE_SCALE) / POND_BASE_SCALE;
    var alive = {};
    for (var i = 0; i < lotusList.length; i++) {
      var row = lotusList[i];
      var id = String(row.id);
      alive[id] = true;

      var texKey = row.texture ? ('furniture-' + row.texture) : '';
      if (!texKey || !scene.textures.exists(texKey)) continue;

      var sp = lotusSprites.get(id);
      if (!sp) {
        sp = scene.add.image(0, 0, texKey);
        sp.setOrigin(0.5, 0.5);
        lotusLayer.add(sp);
        lotusSprites.set(id, sp);
      } else if (!sp.texture || sp.texture.key !== texKey) {
        sp.setTexture(texKey);
      }

      var p = uvToWorld(geo, { u: row.u, v: row.v });
      sp.setPosition(p.x, p.y);
      sp.setScale(LOTUS_SCALE * k);
    }

    // 清掉已经摘走的
    lotusSprites.forEach(function (sp, id) {
      if (alive[id]) return;
      try { sp.destroy(); } catch (e) { /* ignore */ }
      lotusSprites.delete(id);
    });

    lotusLayer.setVisible(lotusList.length > 0);
  }

  /**
   * 鱼池 (含鱼影/浮漂/碗莲) 现在在相机视野里吗?
   * ⚠️ scene.rectInCameraView 是 RoomScene.js (2026-12-28) 加的, 没有就返回 true。
   */
  function pondInView(geo) {
    if (!scene || !geo) return true;
    if (typeof scene.rectInCameraView !== 'function') return true;
    // 留 240px 余量: 浮漂/播报条会飘到池子外面一点, 别一进边就整层消失。
    return scene.rectInCameraView(geo.center.x, geo.center.y, geo.rx + 60, geo.ry + 60, 240);
  }

  /** 每帧重画覆盖层 */
  function drawOverlay(nowMs, dtSec) {
    if (!overlay || !scene) return;
    var g = overlay.g;
    var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
    if (!entry) { overlay.container.setVisible(false); return; }
    var geo = pondGeometry(entry);
    if (!geo) { overlay.container.setVisible(false); return; }

    // 🔴 2026-12-28 「动画在相机外就跳过」:
    //   鱼池在画面外时, 这一整段 (每帧 g.clear() + 重画鱼影/浮漂/碗莲,
    //   Graphics 的 clear + 逐点三角化是纯 CPU 活) 全是白干的。
    //   → 直接整层隐藏并返回。鱼的状态存在宿主库里, 不受影响;
    //     回到画面里时下一帧自然重画。
    if (!pondInView(geo)) {
      overlay.container.setVisible(false);
      if (lotusLayer) lotusLayer.setVisible(false);
      return;
    }

    g.clear();
    var st = pondState;
    var show = false;

    // ① 鱼影 (水面上一团淡黑的鱼, 在池里慢慢游, 偶尔随机转向)
    if (st && st.shadow && !st.session) {
      var s = swimStep(st.shadow, nowMs, dtSec);
      var p = uvToWorld(geo, s);
      var len = geo.waterWidth * (SHADOW_LEN[st.shadow.type] || 0.1);
      // 朝向要用【世界坐标】算 —— 水面是竖椭圆, u/v 尺度不同,
      // 直接拿 dir 当角度会让鱼头往斜上方偏。
      var face = Math.atan2(Math.sin(s.dir) * 0.85 * geo.ry, Math.cos(s.dir) * geo.rx);
      drawFishShadow(g, p.x, p.y, len, nowMs, face);
      show = true;
    }

    // ② 浮漂 (抛竿后落在当时鱼影游到的位置)
    if (st && st.session) {
      var bp = uvToWorld(geo, bobber || { u: 0, v: 0 });
      drawBobber(g, bp.x, bp.y, st.phase === 'biting', nowMs);
      show = true;
    }

    // ②b AI 那一竿的浮漂 —— 用户原话「也不知道什么时候该收竿, 我站旁边看也看不出」,
    //     所以它【一样要抖】: 咬钩前 1.4 秒开始沉+抖, 到点自动收。
    //     (浮漂落点缺失时现场补一个 —— 刷新页面后也能看见, 不会「坐那没浮漂」)
    if (st && st.aiSession) {
      var aiBiteAt = Number(st.aiSession.biteAt) || 0;
      var aiBiting = aiBiteAt > 0 && nowMs >= aiBiteAt - 1400;
      if (!aiBobber) aiBobber = pickAiBobber();
      if (aiBobber) {
        var abp = uvToWorld(geo, aiBobber);
        drawBobber(g, abp.x, abp.y, aiBiting, nowMs);
        show = true;
      }
    }

    // ④ 池上播报条跟着池子走 (相机移动/缩放/家具挪位置都不会跑偏)
    if (pondBanner && pondBanner.container.visible) {
      var bpos = pondBannerPos();
      if (bpos) pondBanner.container.setPosition(bpos.x, bpos.y);
    }

    // ③ 咬钩不再弹文字提示 (用户: 「把提示去掉」) —— 只看浮漂动。
    //    「鱼跑了」这类结果提示走 toast, 不是这里的提示条。

    overlay.container.setVisible(show);
    drawLotusLayer();
  }

  // ---------------------------------------------------------------- 场景挂接

  function onRoomReady(sceneRef) {
    detach();
    if (!sceneRef || sceneRef.currentRoomId !== 'garden') return;
    scene = sceneRef;
    attach();
    // 2026-12-26: 进花园就把池子里的碗莲读出来画到水面上。
    //   以前只有点开「种植」面板时 load() → loadLotus() 才读库, 所以不进面板
    //   水面上一直是空的 (用户: 「每次进花园看水池, 都没有莲花, 要点一下种植面板
    //   水面才出现莲花」)。detach() 会把 lotusList 清空, 所以每次进花园都得重读一次。
    loadLotus();
  }

  function onRoomCleanup() {
    detach();
  }

  function detach() {
    if (overlay) {
      try {
        if (overlay.container && overlay.container.active) overlay.container.destroy();
      } catch (e) { /* ignore */ }
      overlay = null;
    }
    if (lotusLayer) {
      try {
        if (lotusLayer.active) lotusLayer.destroy();
      } catch (e) { /* ignore */ }
      lotusLayer = null;
    }
    if (lotusSprites) {
      lotusSprites.clear();
      lotusSprites = null;
    }
    lotusList = [];
    lotusMode = false;
    lotusPick = '';
    if (els && els.lotusBar) els.lotusBar.classList.remove('on');
    destroyPondBanner();
    scene = null;
    pondState = null;
    bobber = null;
    lastPlayerPhase = '';
    aiBobber = null;
    aiActorId = '';
    aiBiteAnnounced = false;
    pollAcc = 0;
    respawnNotBefore = 0;
    hadShadow = false;
    swim = null;            // 游动状态也归零 (换房后从库里的基准点重新开始)
  }

  function attach() {
    if (!scene) return;
    var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
    if (!entry) return;               // 花园里没这件家具 (老存档?) → 不管
    // 建水面掩膜 (点哪儿算「水面」全靠它) —— 读贴图像素, 只做一次
    try { ensureWaterMask(entry); } catch (e) { console.warn('[鱼塘] 水面掩膜起不来', e); }
    try {
      var holder = scene.add.container(0, 0).setDepth(pondDepth(entry)).setVisible(false);
      var g = scene.add.graphics();
      // 不再有「咬钩了!」文字提示 (用户 2026-12-23: 「把提示去掉」),
      // 只画鱼影 + 浮漂 —— 咬钩看浮漂动。
      holder.add([g]);
      overlay = { container: holder, g: g };
    } catch (e) {
      console.warn('[鱼塘] 场景覆盖层建不起来', e);
      overlay = null;
    }
    // 碗莲图层 (比鱼影高一层 —— 它浮在水面, 鱼在水下)
    try {
      lotusLayer = scene.add.container(0, 0).setDepth(pondDepth(entry) + 1).setVisible(false);
      lotusSprites = new Map();
      lotusDirty = true;
    } catch (e) {
      console.warn('[鱼塘] 碗莲图层建不起来', e);
      lotusLayer = null;
      lotusSprites = null;
    }
    // 点鱼池 → 先问我们: 钓鱼在鱼池本体上做, 我们不接才让 RoomScene 弹面板
    scene.onFurnitureTap = function (furnitureId, worldPoint) {
      return handleTap(furnitureId, worldPoint);
    };
  }

  /**
   * 点鱼池 —— 2026-12-24 改成「跟其他家具一个道理」: 点鱼池 → 出操作菜单
   *   (「挥杆」/「看鱼塘」), 不再是「点水面就直接抛竿」。
   *
   * 为什么改: 用户原话「最后给鱼池做个交互, 跟其他家具交互一个道理,
   *   点鱼池出挥杆字样, 用户点击在鱼池旁用女娃钓鱼图, AI钓鱼出AI男娃图」
   *   —— 要有个人物在岸边钓鱼的样子, 而那条路只能走家具操作菜单
   *   (菜单按钮 → performInteraction → 角色走过去 + 摆姿势贴图)。
   *
   * 所以这里【只在「已经在钓」的时候】接点击:
   *   · 咬钩了 → 点水面收竿 (玩法核心, 保留)
   *   · 还在等 → 点水面只提示, 别乱点
   *   · 点石头/岸边 → 不接, 让 RoomScene 弹菜单
   * 其余情况一律 return false → 弹菜单。
   *
   * 种植模式仍然优先 (点水面 = 种碗莲), 那是上一轮用户要的。
   */
  function handleTap(furnitureId, worldPoint) {
    if (furnitureId !== POND_ID) return false;
    if (!scene || !pondState || !worldPoint) return false;
    var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
    if (!entry) return false;
    var geo = pondGeometry(entry);
    if (!geo) return false;
    var st = liveView(pondState);
    if (st.session) {
      // 已经在钓 → 点水面就收竿 (点石头 → 让菜单出来)
      if (!geo.isWater(worldPoint.x, worldPoint.y)) return false;
      if (st.phase === 'biting') { doReel(); return true; }
      if (st.phase === 'waiting') {
        // 还没咬钩 → 别乱点水面, 只提示 (点坏了鱼, 太冤)
        sceneNotice('还没咬钩, 等浮漂动');
        return true;
      }
      // 窗口已经过了 → 鱼本来就跑了
      doReel();
      return true;
    }
    // 没在钓 → 种植模式优先 (点水面 = 种, 不是抛竿)
    //   ⚠️ 种植模式下【点岸边/石头 → 不接】, 让菜单出来。
    //      用户 2026-12-23 试玩报: 「再点石头想看看面板, 居然提示我要种在水里,
    //      岸边种不上, 关键是我都种完了, 这是不打算让我再开面板了吗? 鱼也莫法钓了」
    //      —— 种植模式不能把面板和钓鱼挡死。
    if (lotusMode && geo.isCastArea(worldPoint.x, worldPoint.y)) {
      doPlantAt(worldPoint);
      return true;
    }
    // 没在钓、也没在种 → 一律交给 RoomScene 弹操作菜单 (挥杆 / 看鱼塘)。
    return false;
  }

  /**
   * 在这个位置种一朵碗莲。
   *   位置存【水面椭圆归一化坐标】(-1..1), 换房/缩放都不会跑偏。
   */
  function doPlantAt(worldPoint) {
    var store = hostStore();
    var cat = hostCatalog();
    if (!store || !cat) return;
    if (!lotusPick) { sceneNotice('先选个品种'); return; }
    if (lotusList.length >= (cat.LOTUS_MAX || 5)) {
      sceneNotice('池子满了, 先摘掉一朵');
      return;
    }
    var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
    var geo = entry ? pondGeometry(entry) : null;
    if (!geo) return;
    // 防御: 调用方可能绕过 UI 直接调 (探针 / 别的模块) —— 岸边一律不许种
    if (!geo.isCastArea(worldPoint.x, worldPoint.y)) {
      sceneNotice('要种在水里, 岸边种不上');
      return;
    }
    var uv = geo.toUV(worldPoint.x, worldPoint.y);
    var u = (uv.u - WATER.cx) / WATER.rx;
    var v = (uv.v - WATER.cy) / WATER.ry;
    // 别跟已有的挤在一起 (重叠了不好看)
    for (var i = 0; i < lotusList.length; i++) {
      var dx = lotusList[i].u - u;
      var dy = lotusList[i].v - v;
      if (Math.sqrt(dx * dx + dy * dy) < 0.42) {
        sceneNotice('跟旁边那朵太近了');
        return;
      }
    }
    busy = true;
    Promise.resolve(store.plantLotus(POND_ID, { itemKey: lotusPick, u: u, v: v }))
      .then(function (r) {
        busy = false;
        if (!r || !r.ok) {
          sceneNotice(r && r.reason === 'full' ? '池子满了, 先摘掉一朵' : '种不上');
          return;
        }
        lotusList = r.state || [];
        lotusDirty = true;
        var max = (cat.LOTUS_MAX || 5);
        if (lotusList.length >= max) {
          // 种满了 → 自动退出种植模式。
          //   用户 2026-12-23 试玩报: 「种了五颗以后...鱼也莫法钓了,
          //   应该有个结束种花状态的区分吧」—— 满了还停在种植模式会把钓鱼挡死。
          setLotusMode(false);
          sceneNotice(max + ' 朵都种上了, 退出种植');
        } else {
          sceneNotice('种下了, 还能种 ' + (max - lotusList.length) + ' 朵');
        }
        refresh();
      })
      .catch(function (err) {
        busy = false;
        console.warn('[鱼塘] 种碗莲失败', err);
        sceneNotice('种不上');
      });
  }

  /** 摘走一朵 (开花了叫「摘花」, 没开叫「拔掉」) */
  function doRemoveLotus(lotusId) {
    var store = hostStore();
    var cat = hostCatalog();
    if (!store) return;
    busy = true;
    Promise.resolve(store.removeLotus(POND_ID, lotusId))
      .then(function (r) {
        busy = false;
        if (!r || !r.ok) { notice('没摘掉'); return; }
        lotusList = r.state || [];
        lotusDirty = true;
        var def = (cat && cat.LOTUS)
          ? cat.LOTUS.filter(function (l) { return l.key === (r.removed && r.removed.itemKey); })[0]
          : null;
        var nm = def ? def.name : '碗莲';
        notice(r.harvested ? ('摘到 1 朵' + nm + ', 能插花了') : '拔掉了');
        refresh();
      })
      .catch(function (err) {
        busy = false;
        console.warn('[鱼塘] 摘碗莲失败', err);
        notice('没摘掉');
      });
  }

  /** RoomScene 每帧调一次 */
  function tick(sceneRef, delta) {
    if (!scene || sceneRef !== scene) return;
    var dtSec = Math.min(0.08, (Number(delta) || 0) / 1000);
    var nowMs = Date.now();
    pollAcc += Number(delta) || 0;
    var gap = (pondState && (pondState.session || pondState.aiSession)) ? POLL_BUSY_MS : POLL_IDLE_MS;
    if (pollAcc >= gap) {
      pollAcc = 0;
      pollSceneState();
    }
    // AI 那一竿到点了就替它收 (2026-12-24 改成完整流程)
    aiTick();
    // 玩家咬钩 → 池上播报 (以前只有浮漂抖, 用户要「播报」)
    var pv = pondState ? liveView(pondState) : null;
    var phase = pv ? pv.phase : '';
    if (phase === 'biting' && lastPlayerPhase !== 'biting') {
      pondSay('咬钩了！快收竿', 'bite', 1300);
    }
    lastPlayerPhase = phase;
    drawOverlay(nowMs, dtSec);
  }

  /** 场景侧读库: 有鱼影就画出来, 没鱼影就补一个 */
  function pollSceneState() {
    var store = hostStore();
    if (!store) return;
    Promise.resolve(store.getPond(POND_ID)).then(function (st) {
      if (scene !== (hostScene() || scene)) return;
      pondState = st;
      if (!st) return;
      // 在钓的时候不动 hadShadow —— 鱼被钓走/吓跑后 shadow 会消失,
      // 得让「上一条刚走」这个状态保留到下一帧, 才会启动间隔计时。
      // ⚠️ 2026-12-24: AI 那一竿【不清 shadow】(两边各钓各的), 所以只看玩家的 session。
      if (st.session) return;
      if (st.shadow) { hadShadow = true; respawnNotBefore = 0; return; }
      if (hadShadow) {
        // 上一条刚走 (被钓走/跑掉/超时游走) → 让这条游久一点再换品种
        hadShadow = false;
        respawnNotBefore = Date.now() + nextShadowGapMs();
        return;
      }
      if (Date.now() < (respawnNotBefore || 0)) return;   // 还在间隔里
      if (typeof store.ensureShadow !== 'function') return;
      // 先占住重试节流, 再补 (补失败也别每秒重试)
      respawnNotBefore = Date.now() + 1500;
      Promise.resolve(store.ensureShadow(POND_ID)).then(function (st2) {
        if (st2 && st2.shadow) {
          pondState = st2;
          hadShadow = true;
          respawnNotBefore = 0;
        }
      }).catch(function () { /* ignore */ });
    }).catch(function () { /* ignore */ });
  }

  /** 上一条游走后, 隔多久出现下一条 (20~40 秒 —— 用户 2026-12-23 晚) */
  function nextShadowGapMs() {
    var cat = hostCatalog();
    var r = (cat && cat.FISHING && cat.FISHING.respawnMs) || [20000, 40000];
    var lo = Number(r[0]) || 20000;
    var hi = Number(r[1]) || 40000;
    return Math.round(lo + Math.random() * (hi - lo));
  }

  /**
   * 当前这一刻的鱼塘状态 —— **别直接用存库的 phase**。
   *
   * ⚠️ 咬钩窗口只有 1 秒 (用户 2026-12-23 定的), 而轮询是 400ms 一次 ——
   *    存库的 phase 最多过期 400ms。拿它判「咬钩了没」会要命:
   *    玩家明明在窗口里点了收竿, 模块却还以为是「还在等」→ 判成收早了, 鱼白跑。
   *    所以按 biteAt (绝对时间戳) 现场算, 不依赖轮询快慢。
   */
  function liveView(st) {
    var v = {
      phase: 'idle',
      biteInMs: 0,
      windowLeftMs: 0,
      shadow: (st && st.shadow) || null,
      session: (st && st.session) || null,
      biggest: (st && st.biggest) || null,
      total: Number(st && st.total) || 0
    };
    if (!v.session) return v;
    var biteAt = Number(v.session.biteAt) || 0;
    var now = Date.now();
    if (now < biteAt) {
      v.phase = 'waiting';
      v.biteInMs = biteAt - now;
    } else if (now <= biteAt + windowMs()) {
      v.phase = 'biting';
      v.windowLeftMs = (biteAt + windowMs()) - now;
    } else {
      v.phase = 'missed';
    }
    return v;
  }

  // ---------------------------------------------------------------- 渲染 (面板)

  function render(st) {
    ensureDom();
    var body = els.body;
    body.innerHTML = '';
    var cat = hostCatalog();
    var store = hostStore();
    if (!st || !cat) {
      els.badge.textContent = '没连上';
      body.innerHTML = '<div class="fp2-tip"><b>鱼塘没连上</b><br>回 330 主界面再打开小屋就能用了。</div>';
      return;
    }
    st = liveView(st);

    // ① 状态 (面板只报数值 —— 钓鱼在鱼池本体上做)
    //   ⚠️ 2026-12-23: 这里原来有一条【进度条】+「还要等 X 秒」,
    //     用户原话:「这个钓鱼面板里就不要用进度条告诉用户还有多长时间了,
    //     钓鱼本来就是图一个惊喜」→ 进度条和秒数全删。
    var sec = document.createElement('div');
    sec.className = 'fp2-sec';
    var status = document.createElement('div');
    status.className = 'fp2-status';
    var title = document.createElement('div');
    title.className = 'fp2-status-title';
    var sub = document.createElement('div');
    sub.className = 'fp2-status-sub';

    if (st.phase === 'waiting') {
      var cfg = (cat.FISHING.shadows || []).filter(function (s) { return s.key === st.session.shadowType; })[0] || {};
      title.textContent = '浮漂立住了, 别急';
      sub.textContent = '鱼影是' + (cfg.name || '鱼')
        + '。咬钩时浮漂会猛地沉下去, 那时点水面收竿。';
      els.badge.textContent = '等咬钩';
    } else if (st.phase === 'biting') {
      title.textContent = '咬钩了! 快收竿';
      sub.textContent = '现在点水面收竿!';
      els.badge.textContent = '咬钩了!';
    } else if (st.phase === 'missed') {
      title.textContent = '鱼跑了…';
      sub.textContent = '收竿晚了。再等等下一条。';
      els.badge.textContent = '鱼跑了';
    } else if (st.shadow) {
      title.textContent = '水面有动静';
      sub.textContent = '池子里有个鱼影 —— 到池边点水面抛竿。影子越大, 鱼越值钱。';
      els.badge.textContent = '有鱼影';
    } else {
      title.textContent = '水面很平静';
      sub.textContent = '鱼影还没冒出来, 稍等几秒。';
      els.badge.textContent = '看看水面';
    }
    status.appendChild(title);
    status.appendChild(sub);
    sec.appendChild(status);
    body.appendChild(sec);

    // ② 主按钮 (备用通道: 面板上也能抛/收, 但主战场是鱼池本体)
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fp2-action';
    if (st.phase === 'biting') {
      btn.textContent = '收竿!';
      btn.classList.add('bite');
      btn.disabled = busy;
      btn.addEventListener('click', function () { doReel(); });
    } else if (st.phase === 'waiting') {
      btn.textContent = '收竿';
      btn.disabled = busy;
      btn.addEventListener('click', function () { doReel(); });
    } else if (st.shadow) {
      btn.textContent = '抛 竿';
      btn.disabled = busy;
      btn.addEventListener('click', function () { doCast(); });
    } else {
      btn.textContent = '等鱼影…';
      btn.disabled = true;
    }
    body.appendChild(btn);

    // ②b 碗莲 (2026-12-23 用户画了 5 个品种 + 幼叶/中叶两张共用图)
    var lotusSec = document.createElement('div');
    lotusSec.className = 'fp2-sec';
    var lhead = document.createElement('div');
    lhead.className = 'fp2-sec-head';
    lhead.innerHTML = '<span class="fp2-sec-ico">' + svgIcon('flower') + '</span>'
      + '<span class="fp2-sec-name">碗莲</span>'
      + '<span class="fp2-sec-count">' + lotusList.length + ' / ' + (cat.LOTUS_MAX || 5) + '</span>';
    lotusSec.appendChild(lhead);

    var lbtn = document.createElement('button');
    lbtn.type = 'button';
    lbtn.className = 'fp2-lotus-btn' + (lotusMode ? ' on' : '');
    if (lotusMode) {
      lbtn.textContent = '完成种植';
    } else if (lotusList.length >= (cat.LOTUS_MAX || 5)) {
      lbtn.textContent = '池子满了';
      lbtn.disabled = true;
    } else {
      lbtn.textContent = '种碗莲';
    }
    lbtn.addEventListener('click', function () {
      if (lotusMode) { setLotusMode(false); return; }
      if (!lotusPick) lotusPick = (cat.LOTUS[0] || {}).key || '';
      setLotusMode(true);
    });
    lotusSec.appendChild(lbtn);

    if (lotusMode) {
      var picks = document.createElement('div');
      picks.className = 'fp2-picks';
      (cat.LOTUS || []).forEach(function (l) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'fp2-pick' + (lotusPick === l.key ? ' on' : '');
        b.innerHTML = escapeHtml(l.name) + '<small>' + escapeHtml(l.desc || '') + '</small>';
        b.addEventListener('click', function () {
          lotusPick = l.key;
          render(liveView(pondState));
        });
        picks.appendChild(b);
      });
      lotusSec.appendChild(picks);
      var pickHint = document.createElement('p');
      pickHint.className = 'fp2-tip';
      pickHint.innerHTML = '选好品种 → <b>点水面种下</b> (岸边种不上)';
      lotusSec.appendChild(pickHint);
    }

    if (lotusList.length) {
      lotusList.forEach(function (row) {
        var r = document.createElement('div');
        r.className = 'fp2-lotus-row';
        var nm = document.createElement('span');
        nm.className = 'fp2-lotus-name';
        nm.textContent = row.name;
        var st = document.createElement('span');
        st.className = 'fp2-lotus-state' + (row.bloom ? ' ripe' : '');
        st.textContent = row.bloom ? '开花了'
          : (row.stageKey === 'sprout' ? '幼叶 · ' : '长叶 · ') + Math.ceil(row.remainHours) + ' 小时';
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'fp2-lotus-pick';
        del.textContent = row.bloom ? '摘花' : '拔掉';
        del.disabled = busy;
        del.addEventListener('click', function () { doRemoveLotus(row.id); });
        r.appendChild(nm);
        r.appendChild(st);
        r.appendChild(del);
        lotusSec.appendChild(r);
      });
    } else if (!lotusMode) {
      var empty = document.createElement('p');
      empty.className = 'fp2-tip';
      empty.textContent = '池子里还没种碗莲。';
      lotusSec.appendChild(empty);
    }
    body.appendChild(lotusSec);

    // ③ 玩法说明 (用户要求: 不给说明会懵逼)
    var tip = document.createElement('p');
    tip.className = 'fp2-tip';
    tip.innerHTML = '<b>怎么玩</b><br>'
      + '· 去<b>鱼池</b>边点水面抛竿 (这个面板只看数值和纪录)<br>'
      + '· <b>没有提示</b> —— 咬钩时<b>浮漂会猛地沉下去、上下抖</b>, 盯住它<br>'
      + '· 咬钩后只有 <b>1 秒</b>, 慢了鱼就跑了<br>'
      + '· 一条鱼在池里游 <b>3 分钟</b>, 走了之后隔 <b>20~40 秒</b>再来一条<br>'
      + '· 等咬钩大约 <b>30 秒~1 分钟</b><br>'
      + '· 夜里才出鲶鱼和金枪鱼, 中午才出鲷鱼';
    body.appendChild(tip);

    // ④ 本塘纪录
    var rec = document.createElement('div');
    rec.className = 'fp2-rec';
    var big = st.biggest;
    rec.innerHTML = '🏆 本塘纪录:'
      + (big ? '<b>' + escapeHtml(fishName(big.itemKey)) + '</b> ' + big.size + 'cm'
        + '（' + (big.by === 'ai' ? 'AI 钓的' : '你钓的') + '）'
        + '<br>一共钓到 <b>' + st.total + '</b> 条'
        : '还没有, 去钓一条吧');
    body.appendChild(rec);

    // ⑤ 最近渔获
    if (store && typeof store.listFishLog === 'function') {
      store.listFishLog(POND_ID, 5).then(function (rows) {
        if (!els || els.root.hidden) return;
        if (!rows || !rows.length) return;
        var sec2 = document.createElement('div');
        sec2.className = 'fp2-sec';
        sec2.innerHTML = '<div class="fp2-sec-head"><span class="fp2-sec-ico">' + svgIcon('fish') + '</span>'
          + '<span class="fp2-sec-name">最近钓到</span></div>';
        var log = document.createElement('div');
        log.className = 'fp2-log';
        rows.forEach(function (r) {
          var row = document.createElement('div');
          row.className = 'fp2-log-row';
          row.innerHTML = '<span class="fp2-log-name">' + escapeHtml(fishName(r.itemKey)) + '</span>'
            + '<span>' + (r.size ? r.size + 'cm' : '') + '</span>'
            + '<span style="margin-left:auto">' + fmtWhen(r.caughtAt) + (r.by === 'ai' ? ' · AI' : '') + '</span>';
          log.appendChild(row);
        });
        sec2.appendChild(log);
        body.appendChild(sec2);
      }).catch(function () { /* ignore */ });
    }
  }

  function fishName(key) {
    var cat = hostCatalog();
    var def = cat && cat.ITEMS ? cat.ITEMS[key] : null;
    return def ? def.name : key;
  }

  function fmtWhen(ts) {
    var d = new Date(Number(ts) || 0);
    if (!d.getTime()) return '';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  // ---------------------------------------------------------------- 动作

  function doCast() {
    var store = hostStore();
    if (!store || busy) return false;
    busy = true;
    // 记住鱼影【此刻游到】的位置 → 浮漂落在那儿 (鱼在动, 不能拿库里的基准点)
    if (pondState && pondState.shadow) {
      bobber = { u: swim.u, v: swim.v };
    }
    Promise.resolve(store.castLine(POND_ID)).then(function (r) {
      busy = false;
      if (r && r.ok) {
        sceneNotice('抛竿了, 盯着浮漂');
        pondSay('抛竿了，盯着浮漂', 'cast', 1800);
        if (isOpen()) notice('抛竿了, 盯着浮漂');
        return refresh();
      }
      var why = r && r.reason === 'already_casting' ? '已经抛竿了' : '抛不了竿';
      sceneNotice(why);
      if (isOpen()) notice(why);
      return refresh();
    }).catch(function (err) {
      busy = false;
      console.warn('[鱼塘] 抛竿失败', err);
      sceneNotice('抛竿失败');
    });
    return true;
  }

  function doReel() {
    var store = hostStore();
    if (!store || busy) return false;
    busy = true;
    Promise.resolve(store.reelIn(POND_ID, 'user')).then(function (r) {
      busy = false;
      bobber = null;
      if (r && r.ok) {
        var f = r.fish || {};
        var msg = '钓到 ' + (f.name || '鱼') + (f.size ? ' ' + f.size + 'cm' : '');
        sceneNotice(msg);
        pondSay(msg, f.showOff ? 'showoff' : 'catch', f.showOff ? 4200 : 2600, fishArtKey(f.itemKey));
        if (isOpen()) notice(msg);
        if (f.showOff) showCard(f);
        return refresh();
      }
      var why = {
        too_early: '收早了, 鱼吓跑了',
        too_late: '收晚了, 鱼跑了',
        slipped: '脱钩了…',
        not_casting: '还没抛竿'
      }[r && r.reason] || '没钓到';
      sceneNotice(why);
      pondSay(why, 'miss', 2400);
      if (isOpen()) notice(why);
      return refresh();
    }).catch(function (err) {
      busy = false;
      console.warn('[鱼塘] 收竿失败', err);
      sceneNotice('收竿失败');
    });
    return true;
  }

  /** 钓到大鱼 → 弹卡片 (用户要「满城炫耀」) */
  function showCard(f) {
    // ⚠️ 面板可能从来没打开过 (玩家直接在场景里钓) → els 是 null, 卡片就弹不出来。
    ensureDom();
    if (!els) return;
    var art = fishArtKey(f.itemKey);
    // 2026-12-24: 有图鉴的鱼把图也放上去 (用户画的 3 张)
    var imgHtml = art
      ? '<img src="room/assets/room-v2/game/furniture/fish/' + art + '.png"'
        + ' style="display:block;width:220px;height:auto;margin:2px auto 6px;'
        + 'filter:drop-shadow(0 6px 10px rgba(0,0,0,.28));">'
      : '';
    var card = document.createElement('div');
    card.className = 'fp2-card';
    card.innerHTML = '<div class="fp2-card-box">'
      + '<div class="fp2-card-title">大 鱼</div>'
      + imgHtml
      + '<div class="fp2-card-name">' + escapeHtml(f.name || '鱼') + '</div>'
      + '<div class="fp2-card-size">' + (f.size || '?') + ' cm</div>'
      + '<div style="font-size:12px;color:#a07a3c">已放进冰箱</div>'
      + '</div>';
    els.panel.appendChild(card);
    setTimeout(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 3400);
    // 房间播报
    try {
      var scene = global.__roomScene;
      if (scene && typeof scene.publishNotice === 'function') {
        scene.publishNotice('钓到一条 ' + (f.size || '') + 'cm 的' + (f.name || '鱼') + '!');
      }
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- 数据

  /** 读碗莲列表 (场景要画, 面板要显示状态) */
  function loadLotus() {
    var store = hostStore();
    if (!store || typeof store.listLotus !== 'function') return Promise.resolve();
    return Promise.resolve(store.listLotus(POND_ID)).then(function (rows) {
      lotusList = rows || [];
      lotusDirty = true;
    }).catch(function (err) {
      console.warn('[鱼塘] 读不到碗莲', err);
    });
  }

  /** 开 / 关「种碗莲」模式 */
  function setLotusMode(on) {
    lotusMode = !!on;
    if (els) {
      var hint = els.root.querySelector('.fp2-hint');
      if (hint) hint.textContent = lotusMode ? '点水面种碗莲 · 再点按钮完成' : '在池边点水面钓鱼 · 面板看纪录';
    }
    syncLotusBar();
    if (isOpen()) render(liveView(pondState));
  }

  function refresh() {
    var store = hostStore();
    if (!store) return Promise.resolve(null);
    return Promise.resolve(store.getPond(POND_ID)).then(function (st) {
      pondState = st;
      return loadLotus().then(function () { return st; });
    }).then(function (st) {
      if (isOpen()) render(st);
      return st;
    }).catch(function (err) {
      console.warn('[鱼塘] 读不到', err);
      return null;
    });
  }

  function load() {
    ensureDom();
    var store = hostStore();
    if (!store) { render(null); return Promise.resolve(); }
    return Promise.resolve(store.ensureShadow(POND_ID)).then(function (st) {
      pondState = st;
      return loadLotus();
    }).then(function () {
      render(pondState);
      lastPhase = liveView(pondState).phase;
    }).catch(function (err) {
      console.warn('[鱼塘] 读不到', err);
      render(null);
    });
  }

  /** 轮询: 咬钩窗口是实时的, 得一直刷新 */
  function startPoll() {
    if (pollTimer) return;
    var lotusTick = 0;
    pollTimer = setInterval(function () {
      if (!isOpen()) return;
      var store = hostStore();
      if (!store) return;
      // 碗莲低频刷新 (每 ~30 秒一次) —— 面板开着的时候阶段也要跟着变
      lotusTick += 1;
      if (lotusTick % 75 === 0) {
        loadLotus().then(function () {
          if (isOpen()) render(liveView(pondState));
        });
      }
      Promise.resolve(store.getPond(POND_ID)).then(function (st) {
        if (!st || !els || els.root.hidden) return;
        pondState = st;
        var view = liveView(st);
        // 阶段变了 → 重画 (等待中不再更新任何东西 —— 没有进度条了)
        if (view.phase !== lastPhase) {
          lastPhase = view.phase;
          render(view);
          if (view.phase === 'biting') {
            notice('咬钩了! 快收竿');
            sceneNotice('咬钩了! 快收竿');
          }
        }
      }).catch(function () { /* ignore */ });
    }, 400);
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    els.root.hidden = false;
    els.panel.classList.remove('fp2-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('fp2-anim');
    syncLotusBar();
    load();
    startPoll();
  }

  function close() {
    if (!els) return;
    els.root.hidden = true;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    syncLotusBar();
  }

  function isOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  global.addEventListener('room:open-panel', function (event) {
    var d = event && event.detail;
    if (d && d.panel === 'fishpond') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen()) close();
  });

  // ---------------------------------------------------------------- AI 农活

  function onFurnitureAction(detail) {
    if (!detail || detail.furnitureId !== POND_ID) return;
    if (String(detail.interaction || '') !== 'fish') return;
    var actorId = (detail.actor && detail.actor.state && detail.actor.state.id) || '';
    // 2026-12-24: 用户自己点「钓鱼」→ 抛竿, 然后【等鱼咬钩】(主玩法, 有惊喜)。
    if (actorId === 'owner') {
      var st = pondState ? liveView(pondState) : null;
      if (st && st.session) {
        sceneNotice('已经在钓了, 盯住浮漂');
        return;
      }
      doCast();
      return;
    }
    // ── AI 那条路 (2026-12-24 改成完整流程) ──
    //   用户原话:「那AI钓一次鱼不是秒钓？」→ 选「改成完整流程（抛竿等咬钩）」
    //   「不占，可以同时钓」→ AI 用【独立 session】(aiSession), 跟玩家的 st.session 分开。
    //   所以这里只【抛竿】, 收竿在 tick() 里到点自动做 (见 aiTick)。
    var store = hostStore();
    if (!store || typeof store.aiCast !== 'function') return;
    Promise.resolve(store.aiCast(POND_ID)).then(function (r) {
      if (!r || !r.ok) {
        if (detail.scene && typeof detail.scene.publishNotice === 'function' && r && r.reason === 'cooldown') {
          detail.scene.publishNotice(((detail.actor && detail.actor.state && detail.actor.state.displayName) || '他') + '刚钓过, 等一会儿');
        }
        return;
      }
      // 记下 AI 的浮漂落点 (水面上的另一个位置) —— 每帧要画
      aiBobber = pickAiBobber();
      aiActorId = (detail.actor && detail.actor.state && detail.actor.state.id) || '';
      aiBiteAnnounced = false;
      // 名字: 角色包里配置的显示名优先, 没有再退回 id
      var who = actorNameOf(detail.actor) || '他';
      pondSay(who + ' 抛了一竿，等着', 'cast', 2400);
      if (detail.scene && typeof detail.scene.publishNotice === 'function') {
        detail.scene.publishNotice(who + '抛了一竿, 等着');
      }
      if (isOpen()) load();
      else refresh();
    }).catch(function (err) { console.warn('[鱼塘] AI 抛竿失败', err); });
  }

  /** 角色显示名 (角色包里配置的优先 —— 有的存档 displayName 直接就是 id) */
  /** 角色显示名 (角色包里配置的优先 —— 有的存档 displayName 直接就是 id) */
  function actorNameOf(actor) {
    var id = (actor && actor.state && actor.state.id) || '';
    var name = (actor && actor.state && actor.state.displayName) || '';
    if (name && name !== id && name !== 'Companion') return name;
    try {
      var pack = scene && scene.characterPack && scene.characterPack.roles;
      var style = pack && pack[id];
      if (style && style.displayName) return style.displayName;
    } catch (e) { /* ignore */ }
    return name || id || '';
  }

  /**
   * 鱼图鉴短名 —— 只有用户画了图的那 3 种有 (2026-12-24):
   *   鲈鱼 / 鲷鱼 / 金枪鱼 (正好就是「大影 / 特大影」那三种会触发炫耀的)。
   *   其它鱼没有图 → 返回 '' → 播报条只显示文字。
   */
  function fishArtKey(itemKey) {
    var k = String(itemKey || '').replace(/^fish_/, '');
    return (k === 'tuna' || k === 'bass' || k === 'snapper') ? k : '';
  }

  /**
   * AI 那一竿的自动收竿 (2026-12-24)。
   *   由 tick() 每帧顺带检查 —— 到 biteAt 就替它收, 按影子档位掷概率。
   *   ⚠️ 定时器放场景层, 不放 store (store 只管数据)。
   *
   * 【2026-12-24 补的三件事】用户原话「鱼没钓到没有失败播报, 钓到了…AI 完全不知道
   *   他钓到鱼了, 还一直坐那钓」:
   *   ① 咬钩前 1.4 秒池上播报「咬钩了!」(旁观的也能看见)
   *   ② 收完立刻播报结果 (钓到 / 鱼跑了) —— 以前只有底部状态栏 1.4 秒小字
   *   ③ 收完【让他起身】—— 以前没有任何地方调 restoreActorFootAnchor,
   *      所以 AI 永久坐在那儿, 用户看着就是「一直坐那钓」
   *   顺带: 让他自己说一句 (sayAs), 这样「AI 知道它钓到了」这件事是看得见的。
   */
  function aiTick() {
    var st = pondState;
    if (!st || !st.aiSession) return;
    var biteAt = Number(st.aiSession.biteAt) || 0;
    var now = Date.now();
    // 咬钩预告 (只播一次)
    if (!aiBiteAnnounced && biteAt > 0 && now >= biteAt - 1400) {
      aiBiteAnnounced = true;
      pondSay('咬钩了！', 'bite', 1400);
    }
    if (now < biteAt) return;
    var store = hostStore();
    if (!store || typeof store.aiReel !== 'function') return;
    // 先清掉本地引用, 免得这一帧重复调
    st.aiSession = null;
    var who = aiActorId || 'companion';
    // 2026-12-28: 把 biteAt 一起传过去 —— 万一 store 那边已经兜底结算过了,
    //   aiReel 会把那次结果原样返回, 场景照常播报, 不会播成「什么也没钓到」。
    Promise.resolve(store.aiReel(POND_ID, biteAt)).then(function (r) {
      aiBobber = null;
      var f = r && r.fish ? r.fish : null;
      var name = actorNameOf({ state: { id: who } }) || '他';
      if (r && r.ok && f) {
        var big = !!f.showOff;
        var line = name + ' 钓到 ' + (f.size || '') + 'cm ' + (f.name || '鱼');
        pondSay(big ? ('大鱼！' + (f.size || '') + 'cm ' + (f.name || '鱼')) : line,
          big ? 'showoff' : 'catch', big ? 4200 : 2600, fishArtKey(f.itemKey));
        // AI 自己说一句 —— 「它知道它钓到了」
        if (scene && typeof scene.sayAs === 'function') {
          scene.sayAs(who, big ? '哇！这条好大！' : '钓到一条' + (f.name || '鱼') + '。');
        }
      } else if (r && r.ok) {
        pondSay(name + ' 那竿，鱼跑了…', 'miss', 2600);
        if (scene && typeof scene.sayAs === 'function') {
          scene.sayAs(who, '唉，跑了。');
        }
      } else {
        pondSay(name + ' 收竿了，什么也没钓到', 'miss', 2200);
      }
      if (r && r.ok && scene && typeof scene.publishNotice === 'function') {
        if (r.hit && f) scene.publishNotice('他钓到一条 ' + f.size + 'cm 的' + f.name);
        else if (r.ok) scene.publishNotice('他抛了一竿, 鱼跑了');
      }
      // ⚠️ 2026-12-24 用户明确说「起身不用管」——
      //   以前这里硬塞了一个 1.2 秒后 restoreActorFootAnchor 的定时器,
      //   但根因不是「没写起身」, 而是【AI 自己不知道钓到没】(它的上下文里
      //   没有这一竿的结果)。现在 lastAiResult 已经写进它的 prompt,
      //   它知道这一竿结束了, 自然会发下一条指令 → performInteraction
      //   开头本来就会 restoreActorFootAnchor, 人自己就起来了。
      //   所以这里【不再】硬掰姿势。
      if (isOpen()) load();
      else refresh();
    }).catch(function (err) { console.warn('[鱼塘] AI 收竿失败', err); });
  }

  global.RoomFishPond = {
    open: open,
    close: close,
    isOpen: isOpen,
    reload: load,
    onRoomReady: onRoomReady,
    onRoomCleanup: onRoomCleanup,
    onFurnitureAction: onFurnitureAction,
    tick: tick,
    status: function () {
      var store = hostStore();
      if (!store) return Promise.resolve(null);
      return Promise.resolve(store.getPond(POND_ID));
    },
    /** 给探针 / 调试用 */
    _debug: {
      tap: handleTap,
      cast: doCast,
      reel: doReel,
      /** 探针用: 直接播一条池上播报 (看鱼图鉴/配色用) */
      say: function (text, kind, ms, art) { pondSay(text, kind, ms, art); },
      /** 探针用: 直接弹「大鱼」卡片 (看鱼图鉴用) */
      card: function (f) { showCard(f || {}); },
      state: function () {
        return {
          room: scene ? scene.currentRoomId : null,
          overlay: !!overlay,
          visible: !!(overlay && overlay.container.visible),
          windowMs: windowMs(),
          // 咬钩没有文字提示了 → 给探针一个「浮漂是否在动」的判据
          bobberBiting: !!(pondState && pondState.session && liveView(pondState).phase === 'biting'),
          // 2026-12-24: AI 那一竿 (探针核对「浮漂有没有画 / 到点有没有收」)
          aiActorId: aiActorId,
          aiBobber: aiBobber ? { u: aiBobber.u, v: aiBobber.v } : null,
          aiSession: (pondState && pondState.aiSession)
            ? { biteAt: Number(pondState.aiSession.biteAt) || 0, shadowType: pondState.aiSession.shadowType || null }
            : null,
          // 2026-12-24: 池上播报条 (探针核对「播报真的显示了吗 / 文案对不对」)
          banner: pondBanner ? {
            visible: !!pondBanner.container.visible,
            kind: pondBanner.kind || null,
            text: pondBanner.text ? pondBanner.text.text : '',
            boxW: pondBanner.boxW || 0,
            x: pondBanner.container.x,
            y: pondBanner.container.y,
            depth: pondBanner.container.depth,
          } : null,
          state: pondState ? {
            phase: pondState.phase,
            shadow: pondState.shadow ? pondState.shadow.type : null,
            hasSession: !!pondState.session,
            biteInMs: pondState.biteInMs,
            windowLeftMs: pondState.windowLeftMs
          } : null
        };
      },
      /** 鱼池水面的世界坐标 (探针核对鱼影落点用) */
      geometry: function () {
        if (!scene) return null;
        var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        return { center: geo.center, waterWidth: geo.waterWidth, rx: geo.rx, ry: geo.ry, top: geo.top };
      },
      /** 贴图比例 (u/v) → 世界坐标 (探针点某个贴图像素用) */
      toWorld: function (u, v) {
        var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        return geo.toWorld(u, v);
      },
      /** 水面椭圆归一化坐标 → 世界坐标 (浮漂 / 鱼影用的那一套) */
      ellipseToWorld: function (u, v) {
        var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        return uvToWorld(geo, { u: u, v: v });
      },
      /** 某个世界坐标是不是水 / 能不能抛竿 (探针用) */
      hitTest: function (wx, wy) {
        var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        return {
          water: geo.isWater(wx, wy),
          cast: geo.isCastArea(wx, wy),
          maskReady: !!waterMask
        };
      },
      /** 水面掩膜状态 (探针用) */
      maskInfo: function () {
        if (!waterMask) return { ready: false };
        return { ready: true, w: waterMask.w, h: waterMask.h, key: waterMask.key };
      },
      /** 掩膜像素统计 (水多少 / 可抛竿多少) */
      maskStats: function () {
        if (!waterMask) return { ready: false };
        var wp = 0, cp = 0;
        for (var i = 0; i < waterMask.data.length; i++) {
          if (waterMask.data[i]) wp++;
          if (waterMask.cast[i]) cp++;
        }
        return { ready: true, waterPx: wp, castPx: cp, w: waterMask.w, h: waterMask.h };
      },
      /** 碗莲: 场景里画出来的 (id → 世界坐标 + 阶段 + 贴图) */
      lotusScene: function () {
        if (!lotusList.length) return [];
        var entry = scene && scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return [];
        return lotusList.map(function (row) {
          var p = uvToWorld(geo, { u: row.u, v: row.v });
          var sp = lotusSprites ? lotusSprites.get(String(row.id)) : null;
          return {
            id: row.id, itemKey: row.itemKey, name: row.name,
            u: row.u, v: row.v, stageKey: row.stageKey, bloom: row.bloom,
            x: p.x, y: p.y,
            drawn: !!(sp && sp.active && sp.visible && sp.scaleX > 0),
            scaleX: sp ? sp.scaleX : 0,
            displayWidth: sp ? sp.displayWidth : 0,
            frameWidth: (sp && sp.frame) ? sp.frame.width : 0,
            texKey: sp && sp.texture ? sp.texture.key : null
          };
        });
      },
      /** 碗莲: 面板状态 */
      lotusPanel: function () {
        return { mode: lotusMode, pick: lotusPick, count: lotusList.length };
      },
      /** 碗莲: 图层内部状态 (诊断用) */
      lotusLayerInfo: function () {
        var first = null;
        if (lotusSprites && lotusSprites.size) {
          var sp = lotusSprites.values().next().value;
          var m = null;
          try { m = sp.getWorldTransformMatrix(); } catch (e) { /* ignore */ }
          first = {
            scaleX: sp.scaleX, scaleY: sp.scaleY,
            displayWidth: sp.displayWidth, frameWidth: sp.frame ? sp.frame.width : null,
            worldA: m ? m.a : null, worldD: m ? m.d : null,
            x: sp.x, y: sp.y
          };
        }
        return {
          hasLayer: !!lotusLayer,
          layerActive: lotusLayer ? !!lotusLayer.active : null,
          layerVisible: lotusLayer ? !!lotusLayer.visible : null,
          layerDepth: lotusLayer ? lotusLayer.depth : null,
          layerScale: lotusLayer ? [lotusLayer.scaleX, lotusLayer.scaleY] : null,
          layerChildren: (lotusLayer && lotusLayer.list) ? lotusLayer.list.length : 0,
          spriteCount: lotusSprites ? lotusSprites.size : 0,
          lotusCount: lotusList.length,
          firstSprite: first,
          inScene: !!(lotusLayer && scene && scene.children && scene.children.list
            && scene.children.list.indexOf(lotusLayer) >= 0)
        };
      },
      /** 探针用: 重新读一遍碗莲 (库被外部改了之后) */
      refreshLotus: function () { return loadLotus(); },
      /** 探针用: 直接切种植模式 / 选品种 */
      setLotusMode: function (on, itemKey) {
        if (itemKey) lotusPick = itemKey;
        setLotusMode(on);
        return { mode: lotusMode, pick: lotusPick };
      },
      /** 探针用: 在这个世界坐标种一朵 (不经过点击) */
      plantAt: function (wx, wy) { doPlantAt({ x: wx, y: wy }); },
      /** 探针用: 摘一朵 */
      removeLotus: function (id) { doRemoveLotus(id); },
      /** 鱼影此刻游到哪了 (世界坐标) —— 探针验「影子真的会动」用 */
      shadowPos: function () {
        if (!scene || !pondState || !pondState.shadow) return null;
        var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        var s = swimStateFor(pondState.shadow);
        var p = uvToWorld(geo, s);
        return { x: p.x, y: p.y, u: s.u, v: s.v, dir: s.dir };
      },
      /**
       * 鱼影此刻的位置 +【身子/头/尾/淡影外圈】分别在不在水里。
       *   探针验「鱼不会游到石头上」用 (用户 2026-12-23: 「鱼也经常游到石头上还在游」)
       */
      fishPos: function () {
        if (!scene || !pondState || !pondState.shadow) return null;
        var entry = scene.furniture ? scene.furniture.get(POND_ID) : null;
        var geo = entry ? pondGeometry(entry) : null;
        if (!geo) return null;
        var sh = pondState.shadow;
        var s = swimStateFor(sh);
        var p = uvToWorld(geo, s);
        var len = geo.waterWidth * (SHADOW_LEN[sh.type] || 0.1);
        // 世界方向 (水面是竖椭圆, u/v 尺度不同, 不能直接拿 dir 当角度)
        var wdx = Math.cos(s.dir) * geo.rx;
        var wdy = Math.sin(s.dir) * geo.ry;
        var wl = Math.sqrt(wdx * wdx + wdy * wdy) || 1;
        wdx /= wl; wdy /= wl;
        function at(k) {
          return { x: p.x + wdx * len * k, y: p.y + wdy * len * k };
        }
        var head = at(0.5);        // 身子前缘
        var halo = at(0.775);      // 外圈淡影
        var tail = at(-0.9);       // 尾巴尖
        return {
          x: p.x, y: p.y, u: s.u, v: s.v, dir: s.dir,
          len: len, margin: swimMargin(sh),
          bodyWater: geo.isWater(p.x, p.y),
          headWater: geo.isWater(head.x, head.y),
          haloWater: geo.isWater(halo.x, halo.y),
          tailWater: geo.isWater(tail.x, tail.y)
        };
      },
      /**
       * 探针用: 手动推进游动 n 秒 (不依赖帧率, 免得 headless 下 rAF 太慢)。
       * 返回推进后的位置 + 期间转向了几次。
       *
       * ⚠️ 转向时刻是「绝对时间戳」(s.turnAt)。探针里如果每次都传同一个 now,
       *    就永远不会触发转向 —— 所以这里用一个【假时间轴】从当前真实时刻开始
       *    一步一步往前走, 跟真机上每帧 nowMs 递增是一回事。
       */
      swimStep: function (sec) {
        if (!pondState || !pondState.shadow) return null;
        var s = swimStateFor(pondState.shadow);
        var dir0 = s.dir;
        var total = Math.max(0, Number(sec) || 0);
        var step = 0.05;
        var n = Math.ceil(total / step);
        var now = Date.now();
        var turns = 0;
        for (var i = 0; i < n; i += 1) {
          var before = s.dir;
          swimStep(pondState.shadow, now + i * step * 1000, step);
          if (Math.abs(s.dir - before) > 1e-6) turns += 1;
        }
        return { u: s.u, v: s.v, dir: s.dir, dirChanged: Math.abs(s.dir - dir0) > 1e-6, turns: turns };
      },
      /** 当前朝向 (弧度) —— 探针验「会随机转向」 */
      swimDir: function () { return swim ? swim.dir : null; }
    }
  };
})(typeof window !== 'undefined' ? window : this);
