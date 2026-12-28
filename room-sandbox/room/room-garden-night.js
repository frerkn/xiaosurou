/* ============================================================================
 * room-garden-night.js — 花园小屋 · 院子夜间模式 (2026-12-24)
 * ============================================================================
 *
 * 【干什么】
 *   到了夜里 (18:00 ~ 次日 06:00), 院子自动换成夜景:
 *     · 地面 → ground-night.png (A 档夜色 tint)
 *     · 墙   → wall-night.png   (用户 2026-12-24 亲手画的那张, 月亮星星都在里面)
 *     · 两盏路灯点起暖光晕 (光晕是代码画的, 图上没有 —— 图里的灯本身已经画好了)
 *   到点自动切, 不用手点开关。白天 (06:00 ~ 18:00) 切回原来的地面/墙。
 *
 *   同一套时间里, 房子里的【窗户 / 落地门】也一起变暗 (2026-12-25 加的):
 *     · 卧室窗户   → 换成调暗版背景 background-night.png
 *     · 客厅落地门 → 换成调暗版背景 wall-3door-night.png
 *   这两处白天是大天白亮的 (玻璃里透出蓝天/绿树), 夜里不处理就太假了。
 *
 * 【🔴 2026-12-26 改法: 叠遮罩 → 换贴图】
 *   上一版是【在背景上面叠一层不透明的深色遮罩】, 用户原话:
 *     「这个黑色涂得也太难看了啊? 像一个黑条胶布, 关键还是边缘锯齿的,
 *       你别直接涂黑, 只是给白天那个门光线调暗点?」
 *   → 遮罩是"盖"上去的, 玻璃原有的反光/树影全没了, 边缘还是硬的多边形 → 像贴胶布。
 *   → 现在改成: 在【原图自己的像素】上把玻璃那块调暗 (乘暗 + 一点夜色冷调),
 *     玻璃原有的反光/层次全留着, 边缘做羽化 → 是"光线暗了", 不是"贴了块黑"。
 *   → 遮罩贴图 (night-glass.png / wall-3door-night-glass.png) 已删, 不用了。
 *   → 附带好处: 背景贴图不是可交互对象, 客厅落地门的点击热点一点不受影响。
 *
 * 【为什么窗户/落地门要换整张背景】
 *   窗户和落地门都【烤在背景贴图里】, 不是独立的家具/贴图:
 *     · 卧室窗户   → room/assets/rooms/bedroom/background.png (原图 1184×880)
 *     · 客厅落地门 → room/assets/room-v2/game/background/wall-3door.png (原图 1606×941)
 *   所以给每张背景配一张【同尺寸的夜间版】: 只有玻璃那块被调暗, 其余一个像素没动。
 *   运行时把 backgroundImage 的纹理换掉 —— 位置/尺寸/原点全不变,
 *   背景被 cover 裁切还是被缩放, 玻璃都还是严丝合缝的。
 *   窗框/窗棂/纱帘在夜间版里是原样 → 保持原样 (纱帘还是亮白的, 玻璃才是暗的)。
 *
 * 【为什么背景能直接换】
 *   院子背景是两层贴图: ground (depth 0) + wall (depth 0.5)。
 *   这两层【完全不参与寻路】—— 地图是 room-map.json 那套, 跟贴图无关。
 *   所以换纹理不影响走路、不影响家具站位, 纯粹是换张皮。
 *
 * 【遮罩贴图也不影响寻路】
 *   遮罩是纯贴图 (不参与寻路/不响应点击), 深度就压在背景上面一点点:
 *   客厅墙 depth 0.5 → 遮罩 0.55; 卧室背景 depth 0 → 遮罩 0.05。
 *   家具/人物深度都是几百几千 → 不会被遮罩挡住。
 *
 * 【为什么单独一个文件】
 *   RoomScene.js 已经 6000 行, 夜间这摊事 (纹理切换 + 光晕 + 时间判定)
 *   挤进去只会更难维护 → 单独一个模块, RoomScene.js 只留 3 个钩子:
 *     ① preload()        → 预载两张夜景贴图
 *     ② loadRoomData()  → 切纹理 + 点灯
 *     ③ update()         → 到点自动切
 *
 * 【路灯坐标怎么来的】
 *   用户画的夜景墙图 2000×880, 墙在场景里是 setDisplaySize(2000, 880) 1:1 显示
 *   → 贴图像素坐标 == 世界坐标, 可以直接拿来放光晕。
 *   灯芯点用 _reports/measure_lamp.mjs + mark_lamps.py 量出来 (暖色高亮簇的最亮点),
 *   标记图 _reports/shots/wall-night-lampmarks.png 里 #1 / #5 两个红圈正好套住两盏灯:
 *     左灯 (793, 387) / 右灯 (1601, 407)
 *
 * 【月亮星星为什么不在这儿画】
 *   用户画的墙图里月亮、星星、云都已经有了 (2026-12-24 原话:
 *   「月亮星星图上已经画了, 你只做个夜色光线, 路灯光晕就行」)
 *   → 这里只负责换图 + 点路灯, 不重复画月亮。
 * ========================================================================== */

(function (global) {
  'use strict';

  // ---------------------------------------------------------------- 常量

  // 夜间时间窗: 18:00 起进夜色, 次日 06:00 退出 (含 18 点, 不含 6 点)。
  var NIGHT_START_HOUR = 18;
  var NIGHT_END_HOUR = 6;

  // 纹理 key。白天那两个是 RoomScene.js 里 ROOM_BACKGROUND_IMAGES.garden 定的, 这里复用。
  var GROUND_DAY_KEY = 'bg-garden-ground';
  var WALL_DAY_KEY = 'bg-garden-wall';
  var GROUND_NIGHT_KEY = 'bg-garden-ground-night';
  var WALL_NIGHT_KEY = 'bg-garden-wall-night';

  // ⚠️ 必须带 ?v= : sw.js 对 '/room-sandbox/' 的规则是「带 ?v= 才 network-first」,
  //    不带的话走 cache-first, 手机上改了还是旧的。
  var GROUND_NIGHT_PATH = 'room/assets/rooms/garden/ground-night.png?v=1';
  var WALL_NIGHT_PATH = 'room/assets/rooms/garden/wall-night.png?v=1';

  // 两盏路灯 (灯芯 = 灯罩正中心)。
  // radius 是暖光晕的半径 (世界 px) —— 光晕从灯罩往外铺, 盖过墙底照到地面。
  var LAMPS = [
    { x: 793, y: 387, radius: 180 },
    { x: 1601, y: 407, radius: 180 },
  ];

  var GLOW_TEXTURE_KEY = 'garden-lamp-glow';
  // 深度: 墙是 0.5, 地面是 0, 家具/人物是几百几千 → 0.8 正好夹在墙和家具中间,
  // 光晕会盖住地面 (地面被路灯照亮), 但不会盖住走过去的人。
  var GLOW_DEPTH = 0.8;
  var GLOW_TEXTURE_SIZE = 512;
  var GLOW_BASE_ALPHA = 0.55;
  // 每 20 秒查一次时间就够了 —— 切的是小时级别的事, 不用每帧算 new Date()。
  var CHECK_INTERVAL_MS = 20000;

  // ---------------------------------------------------------------- 房子里的玻璃
  //
  // 卧室窗户 / 客厅落地门 —— 都烤在背景贴图里, 夜里换成【调暗版】的同一张背景。
  //
  // dayKey  = 白天那张 (RoomScene.js / furniture-manifest.json 里定的)
  // nightKey= 夜间版 (玻璃那块在原图上被调暗+羽化, 其余像素一个没动)
  //
  // ⚠️ 必须带 ?v= : sw.js 对 '/room-sandbox/' 的规则是「带 ?v= 才 network-first」,
  //    不带的话走 cache-first, 手机上改了还是旧的。
  var GLASS_NIGHT = {
    bedroom: {
      dayKey: 'bg-bedroom',
      nightKey: 'bg-bedroom-night',
      path: 'room/assets/rooms/bedroom/background-night.png?v=8',
    },
    home: {
      dayKey: 'wall-3door',
      nightKey: 'wall-3door-night',
      path: 'room/assets/room-v2/game/background/wall-3door-night.png?v=2',
    },
  };

  // ---------------------------------------------------------------- 卧室窗外的月亮
  //
  // 用户原话 (2026-12-26):
  //   「卧室窗外虽然黑了, 但窗帘上映着的光还是白色的, 能不能给窗外加点类似于路灯的暖光,
  //     然后让窗帘上映的光线换成偏暖黄的」
  //   → 窗帘的暖黄 + 窗外那个光源, 现在全部【烘进夜间版背景贴图】了
  //     (见 _reports/_make_night_backgrounds.py)。
  //
  //   中间又来回改了两轮:
  //   「外面那个灯能不能亮一点, 有点形状, 最好像院子里的那种灯的轮廓?」
  //     → 先画了一盏复古路灯 (照院子那两盏的轮廓)。
  //   「怎么那个灯看着有点渗人呢, 要不不要灯, 弄个月亮影子? 位置放高一点」
  //     → 灯整个删掉, 换成一轮月亮, 放在窗户【横窗棂正上方】那格 (原图 y 385)。
  //
  // ⚠️ 月亮的高度是被【默认视角】逼出来的 (量自 _reports/probe_bed_visible.mjs):
  //    桌面默认视角下相机只露出背景的第 364..789 行, 而窗户在源图 163..548
  //    → 窗户上半截默认根本看不见, 月亮一开始画在 210, 结果整轮月亮在画面外。
  //
  // ⚠️ 运行时那套"圆形光晕 sprite" (WINDOW_LAMP / createWindowGlow) 早就删了:
  //    它的位置换算回原图跟贴图里画的东西对不上, 场上会出现两团光。
  //    光源是画在贴图里的 → 运行时什么都不用管。

  // ---------------------------------------------------------------- 状态

  var state = {
    night: false,        // 当前是不是夜景 (用来判断要不要切)
    checkAcc: 0,         // 距离上次查时间过了多少毫秒
    glows: [],           // 两盏灯的光晕 sprite
    glowTextureReady: false,
  };

  // 房子里的玻璃 (只可能有一张: 一次只在一个房间里)
  var glassState = {
    roomId: null,        // 当前用的是哪间房的夜间版
    key: null,           // 当前 backgroundImage 的纹理 key
  };

  // ---------------------------------------------------------------- 纯函数

  /**
   * 现在是不是夜景。
   * @param {Date} [now] 传入时间方便测试
   * @returns {boolean}
   */
  function isNight(now) {
    var d = now instanceof Date ? now : new Date();
    var h = d.getHours();
    return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
  }

  // ---------------------------------------------------------------- 贴图

  /** 预载两张夜景贴图 + 房子里的两张夜间版背景 (RoomScene.js 的 preload 钩子调)。 */
  function preload(scene) {
    if (!scene || !scene.load) return;
    scene.load.image(GROUND_NIGHT_KEY, GROUND_NIGHT_PATH);
    scene.load.image(WALL_NIGHT_KEY, WALL_NIGHT_PATH);
    for (var id in GLASS_NIGHT) {
      if (!Object.prototype.hasOwnProperty.call(GLASS_NIGHT, id)) continue;
      var g = GLASS_NIGHT[id];
      scene.load.image(g.nightKey, g.path);
    }
  }

  /** 造一张暖光晕的径向渐变纹理 (两盏灯共用一张, 只换位置/大小)。 */
  function ensureGlowTexture(scene) {
    if (state.glowTextureReady) return true;
    if (!scene.textures) return false;
    if (scene.textures.exists(GLOW_TEXTURE_KEY)) {
      state.glowTextureReady = true;
      return true;
    }
    var size = GLOW_TEXTURE_SIZE;
    var canvas = scene.textures.createCanvas(GLOW_TEXTURE_KEY, size, size);
    if (!canvas) return false;
    var ctx = canvas.context ?? canvas.getContext();
    if (!ctx) return false;
    var r = size / 2;
    var g = ctx.createRadialGradient(r, r, 0, r, r, r);
    // 由内到外: 灯芯最亮 → 中间一片暖黄 → 边缘化掉。
    g.addColorStop(0.00, 'rgba(255, 246, 214, 0.95)');
    g.addColorStop(0.10, 'rgba(255, 226, 158, 0.70)');
    g.addColorStop(0.26, 'rgba(255, 196, 108, 0.32)');
    g.addColorStop(0.52, 'rgba(255, 170, 80, 0.11)');
    g.addColorStop(1.00, 'rgba(255, 150, 60, 0)');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    canvas.refresh();
    state.glowTextureReady = true;
    return true;
  }

  // ---------------------------------------------------------------- 光晕

  function destroyGlows(scene) {
    for (var i = 0; i < state.glows.length; i++) {
      var g = state.glows[i];
      try {
        if (scene?.tweens?.killTweensOf) scene.tweens.killTweensOf(g);
      } catch (e) { /* ignore */ }
      try { if (g?.destroy) g.destroy(); } catch (e) { /* ignore */ }
    }
    state.glows = [];
  }

  /** 两盏路灯点亮。 */
  function createGlows(scene) {
    destroyGlows(scene);
    if (!ensureGlowTexture(scene)) return;
    var Phaser = global.Phaser;
    // ADD 混合才是「发光」而不是「蒙一层黄」; Phaser 万一没有这个模式就退回普通混合,
    // 不能因为想发光就把整个院子搞黑。
    var addMode = Phaser && Phaser.BlendModes ? Phaser.BlendModes.ADD : null;
    for (var i = 0; i < LAMPS.length; i++) {
      var lamp = LAMPS[i];
      var img = scene.add.image(lamp.x, lamp.y, GLOW_TEXTURE_KEY)
        .setOrigin(0.5)
        .setDepth(GLOW_DEPTH)
        .setDisplaySize(lamp.radius * 2, lamp.radius * 2)
        .setAlpha(GLOW_BASE_ALPHA);
      if (addMode !== null && typeof img.setBlendMode === 'function') {
        try { img.setBlendMode(addMode); } catch (e) { /* 退回普通混合 */ }
      }
      state.glows.push(img);
    }
    // 轻微的明暗起伏 —— 火焰那种感觉。幅度很小 (±0.06), 别做成迪厅灯球。
    if (scene.tweens && typeof scene.tweens.add === 'function') {
      for (var j = 0; j < state.glows.length; j++) {
        try {
          scene.tweens.add({
            targets: state.glows[j],
            alpha: { from: GLOW_BASE_ALPHA - 0.05, to: GLOW_BASE_ALPHA + 0.06 },
            duration: 1500 + j * 450,
            yoyo: true,
            repeat: -1,
          });
        } catch (e) { /* ignore */ }
      }
    }
  }

  // ---------------------------------------------------------------- 玻璃 (换贴图)

  /**
   * 房子里的窗户/落地门: 夜里用【夜间版背景】, 白天换回原来那张。
   *
   * 关键: 换的是 backgroundImage 的**纹理**, 位置/尺寸/原点一个都不动
   * → 背景被 cover 裁切、缩放, 玻璃都还是严丝合缝的。
   *
   * 换成"整张背景"而不是"叠一层东西":
   *   ① 叠遮罩 = 盖, 玻璃原有的反光/树影全没了, 边缘还有硬边 → 像贴胶布;
   *   ② 贴图不是可交互对象 → 客厅落地门的点击热点一点不受影响。
   */
  function swapGlass(scene, night) {
    if (!scene) return;
    var cfg = GLASS_NIGHT[scene.currentRoomId];
    // 不是有窗户的房间 → 什么都不用做 (院子/书房/浴室的 backgroundImage 不归这儿管)。
    if (!cfg) return;
    var target = night ? cfg.nightKey : cfg.dayKey;
    try {
      if (!scene.textures || !scene.textures.exists(target)) return;
      var bg = scene.backgroundImage;
      if (!bg) return;
      if (bg.texture && bg.texture.key === target) return;   // 已经是这张了
      bg.setTexture(target);
      glassState.roomId = scene.currentRoomId;
      glassState.key = target;
    } catch (e) { /* ignore */ }
  }

  /** 收掉夜间版 (换房 / 天亮时用)。 */
  function destroyGlass(scene) {
    if (!scene) return;
    swapGlass(scene, false);
    glassState.roomId = null;
    glassState.key = null;
  }

  // ---------------------------------------------------------------- 切换

  /** 换地面/墙的纹理 (白天图 ↔ 夜景图)。 */
  function swapTextures(scene, night) {
    if (!scene) return;
    var groundKey = night ? GROUND_NIGHT_KEY : GROUND_DAY_KEY;
    var wallKey = night ? WALL_NIGHT_KEY : WALL_DAY_KEY;
    // ⚠️ 只在院子换 —— 别的房间 floorImage/backgroundImage 是客厅的墙,
    //    换个纹理会把客厅变成花园夜景。
    if (scene.currentRoomId !== 'garden') return;
    try {
      if (scene.floorImage && scene.textures.exists(groundKey)) {
        scene.floorImage.setTexture(groundKey);
      }
      if (scene.backgroundImage && scene.textures.exists(wallKey)) {
        scene.backgroundImage.setTexture(wallKey);
      }
    } catch (e) { /* ignore */ }
  }

  /**
   * 背景建好之后调一次 (RoomScene.js 的 loadRoomData 钩子调)。
   * 干三件事: 按当前时间换院子的纹理 + 点/灭路灯 + 换房子里窗户/落地门的背景贴图。
   */
  function applyBackground(scene) {
    if (!scene) return;
    var night = isNight(new Date());
    state.night = night;
    if (scene.currentRoomId === 'garden') {
      swapTextures(scene, night);
      if (night) createGlows(scene); else destroyGlows(scene);
    } else {
      // 离开院子 → 收掉光晕 (纹理不用管, 下次进来会重建 backgroundImage)。
      destroyGlows(scene);
    }
    // 卧室窗外那盏路灯 (暖光晕 + 灯体) 已经烘在夜间版背景贴图里了, 运行时不用管。
    swapGlass(scene, night);
  }

  /**
   * 路灯光晕在画面外就把它们藏起来。
   *
   * 🔴 2026-12-28 「动画在相机外就跳过」。
   *   两盏灯各是一张 360px 的 ADD 混合图, 虽然只有 2 个 sprite,
   *   但 ADD 混合在大屏上是实打实的填充率 (手机上是 GPU 最贵的部分之一),
   *   而院子里相机一移, 两盏灯经常同时不在画面里。
   *   → 不在视野里就 visible=false, 回来再打开。
   *
   *   ⚠️ tween 不用管 —— 它只是改 alpha 数字, 一个 sprite 的可见性判断比
   *      整块 ADD 填充便宜得多。
   */
  function updateGlowVisibility(scene) {
    if (!state.glows.length || !scene) return;
    for (var i = 0; i < state.glows.length; i++) {
      var g = state.glows[i];
      if (!g || !g.active) continue;
      var lamp = LAMPS[i];
      var inView = true;
      if (typeof scene.rectInCameraView === 'function' && lamp) {
        // 光晕半径 180 → 半个直径 180, 再留 40 余量, 别一进边就整个灯灭。
        inView = scene.rectInCameraView(lamp.x, lamp.y, lamp.radius, lamp.radius, 40);
      }
      if (g.visible !== inView) g.setVisible(inView);
    }
  }

  /**
   * 每帧调 (RoomScene.js 的 update 钩子调) —— 到点了自动切。
   * 内部每 20 秒才真的看一眼时间, 所以每帧调也不会有开销。
   */
  function tick(scene, delta) {
    if (!scene) return;
    // 光晕的「画面外就藏」每帧都要判 (相机随时在动)。
    updateGlowVisibility(scene);
    state.checkAcc += delta || 0;
    if (state.checkAcc < CHECK_INTERVAL_MS) return;
    state.checkAcc = 0;
    var night = isNight(new Date());
    if (night === state.night) return;
    state.night = night;
    if (scene.currentRoomId === 'garden') {
      swapTextures(scene, night);
      if (night) createGlows(scene); else destroyGlows(scene);
    } else {
      destroyGlows(scene);
    }
    // 卧室窗外那盏路灯 (暖光晕 + 灯体) 已经烘在夜间版背景贴图里了, 运行时不用管。
    swapGlass(scene, night);
  }

  // ---------------------------------------------------------------- 导出

  global.RoomGardenNight = {
    isNight: isNight,
    preload: preload,
    applyBackground: applyBackground,
    tick: tick,
    createGlows: createGlows,
    destroyGlows: destroyGlows,
    swapTextures: swapTextures,
    swapGlass: swapGlass,
    destroyGlass: destroyGlass,
    LAMPS: LAMPS,
    GLASS_NIGHT: GLASS_NIGHT,
    NIGHT_START_HOUR: NIGHT_START_HOUR,
    NIGHT_END_HOUR: NIGHT_END_HOUR,
    // 探针用 (2026-12-24): 只读, 不改变任何状态。
    _debug: {
      state: function (scene) {
        var bg = scene && scene.backgroundImage;
        return {
          night: state.night,
          glowCount: state.glows.length,
          glassRoomId: glassState.roomId,
          glassKey: glassState.key,
          background: bg ? {
            texture: bg.texture && bg.texture.key,
            x: bg.x,
            y: bg.y,
            displayWidth: bg.displayWidth,
            displayHeight: bg.displayHeight,
            depth: bg.depth,
          } : null,
          glows: state.glows.map(function (g) {
            return {
              x: g.x,
              y: g.y,
              depth: g.depth,
              alpha: g.alpha,
              visible: g.visible,
              texture: g.texture && g.texture.key,
              displayWidth: g.displayWidth,
              displayHeight: g.displayHeight,
              blendMode: g.blendMode,
            };
          }),
        };
      },
    },
  };
})(globalThis);
