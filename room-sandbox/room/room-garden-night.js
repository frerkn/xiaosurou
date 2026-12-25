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
 *   同一套时间里, 房子里的【窗户 / 落地门】也一起变黑 (2026-12-25 加的):
 *     · 卧室窗户   → 叠一张 night-glass.png (夜色遮罩)
 *     · 客厅落地门 → 叠一张 wall-3door-night-glass.png
 *   这两处白天是大天白亮的 (玻璃里透出蓝天/绿树), 夜里不处理就太假了。
 *
 * 【为什么窗户/落地门要用「遮罩贴图」而不是换背景】
 *   窗户和落地门都【烤在背景贴图里】, 不是独立的家具/贴图:
 *     · 卧室窗户   → room/assets/rooms/bedroom/background.png (原图 1184×880)
 *     · 客厅落地门 → room/assets/room-v2/game/background/wall-3door.png (原图 1606×941)
 *   所以给每张背景配一张【同尺寸】的遮罩贴图: 只有玻璃区域有像素 (深蓝夜色),
 *   其余全透明。运行时把这张遮罩按【和背景一模一样的变换】叠上去 ——
 *   不管背景被 cover 裁切还是被缩放, 玻璃都严丝合缝地对上。
 *   窗框/窗棂/纱帘在遮罩里是透明的 → 保持原样 (纱帘还是亮白的, 玻璃才是黑的)。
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
  // 卧室窗户 / 客厅落地门 —— 都烤在背景贴图里, 各配一张同尺寸的「夜色遮罩」。
  // 遮罩跟背景原图一样大 (1184×880 / 1606×941), 玻璃区域是深色, 其余透明。
  //
  // ⚠️ 必须带 ?v= : sw.js 对 '/room-sandbox/' 的规则是「带 ?v= 才 network-first」,
  //    不带的话走 cache-first, 手机上改了还是旧的。
  var GLASS_NIGHT = {
    bedroom: {
      key: 'bg-bedroom-night-glass',
      path: 'room/assets/rooms/bedroom/night-glass.png?v=1',
    },
    home: {
      key: 'bg-home-night-glass',
      path: 'room/assets/room-v2/game/background/wall-3door-night-glass.png?v=1',
    },
  };
  // 遮罩压在背景上面的一点点 (背景 depth + 0.05) —— 不会盖住家具/人物。
  var GLASS_DEPTH_OFFSET = 0.05;

  // ---------------------------------------------------------------- 状态

  var state = {
    night: false,        // 当前是不是夜景 (用来判断要不要切)
    checkAcc: 0,         // 距离上次查时间过了多少毫秒
    glows: [],           // 两盏灯的光晕 sprite
    glowTextureReady: false,
  };

  // 房子里的玻璃遮罩 (只可能有一张: 一次只在一个房间里)
  var glassState = {
    overlay: null,       // 当前叠在背景上的遮罩 sprite
    roomId: null,        // 它属于哪个房间 (换房时要重建)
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

  /** 预载两张夜景贴图 + 房子里的两张玻璃遮罩 (RoomScene.js 的 preload 钩子调)。 */
  function preload(scene) {
    if (!scene || !scene.load) return;
    scene.load.image(GROUND_NIGHT_KEY, GROUND_NIGHT_PATH);
    scene.load.image(WALL_NIGHT_KEY, WALL_NIGHT_PATH);
    for (var id in GLASS_NIGHT) {
      if (!Object.prototype.hasOwnProperty.call(GLASS_NIGHT, id)) continue;
      var g = GLASS_NIGHT[id];
      scene.load.image(g.key, g.path);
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

  // ---------------------------------------------------------------- 玻璃遮罩

  /** 收掉当前叠着的玻璃遮罩 (换房 / 天亮了 / 进了没窗户的房间)。 */
  function destroyGlass(scene) {
    if (glassState.overlay) {
      try { if (glassState.overlay.destroy) glassState.overlay.destroy(); } catch (e) { /* ignore */ }
    }
    glassState.overlay = null;
    glassState.roomId = null;
  }

  /**
   * 把夜色遮罩叠到当前房间的背景上。
   *
   * 关键: 遮罩用的是【和背景完全一样的变换】(位置/尺寸/原点),
   * 所以背景被 cover 裁切、缩放, 玻璃都还是严丝合缝的。
   */
  function applyGlass(scene, night) {
    if (!scene) return;
    var cfg = GLASS_NIGHT[scene.currentRoomId];
    // 不是有窗户的房间, 或者白天 → 不叠。
    if (!cfg || !night) { destroyGlass(scene); return; }
    // 已经叠好了 (同一个房间) → 什么都不用做。
    if (glassState.overlay && glassState.roomId === scene.currentRoomId) return;
    destroyGlass(scene);
    try {
      if (!scene.textures || !scene.textures.exists(cfg.key)) return;
      var base = scene.backgroundImage;
      if (!base) return;
      var img = scene.add.image(base.x, base.y, cfg.key)
        .setOrigin(base.originX ?? 0, base.originY ?? 0)
        .setDisplaySize(base.displayWidth, base.displayHeight)
        .setDepth((base.depth ?? 0) + GLASS_DEPTH_OFFSET);
      glassState.overlay = img;
      glassState.roomId = scene.currentRoomId;
    } catch (e) {
      destroyGlass(scene);
    }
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
   * 干三件事: 按当前时间换院子的纹理 + 点/灭路灯 + 给房子里的窗户/落地门叠夜色遮罩。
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
    applyGlass(scene, night);
  }

  /**
   * 每帧调 (RoomScene.js 的 update 钩子调) —— 到点了自动切。
   * 内部每 20 秒才真的看一眼时间, 所以每帧调也不会有开销。
   */
  function tick(scene, delta) {
    if (!scene) return;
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
    applyGlass(scene, night);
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
    applyGlass: applyGlass,
    destroyGlass: destroyGlass,
    LAMPS: LAMPS,
    GLASS_NIGHT: GLASS_NIGHT,
    NIGHT_START_HOUR: NIGHT_START_HOUR,
    NIGHT_END_HOUR: NIGHT_END_HOUR,
    // 探针用 (2026-12-24): 只读, 不改变任何状态。
    _debug: {
      state: function () {
        return {
          night: state.night,
          glowCount: state.glows.length,
          glassRoomId: glassState.roomId,
          glassOverlay: glassState.overlay ? {
            x: glassState.overlay.x,
            y: glassState.overlay.y,
            depth: glassState.overlay.depth,
            visible: glassState.overlay.visible,
            texture: glassState.overlay.texture && glassState.overlay.texture.key,
            displayWidth: glassState.overlay.displayWidth,
            displayHeight: glassState.overlay.displayHeight,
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
