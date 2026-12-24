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
 * 【为什么背景能直接换】
 *   院子背景是两层贴图: ground (depth 0) + wall (depth 0.5)。
 *   这两层【完全不参与寻路】—— 地图是 room-map.json 那套, 跟贴图无关。
 *   所以换纹理不影响走路、不影响家具站位, 纯粹是换张皮。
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

  // ---------------------------------------------------------------- 状态

  var state = {
    night: false,        // 当前是不是夜景 (用来判断要不要切)
    checkAcc: 0,         // 距离上次查时间过了多少毫秒
    glows: [],           // 两盏灯的光晕 sprite
    glowTextureReady: false,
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

  /** 预载两张夜景贴图 (RoomScene.js 的 preload 钩子调)。 */
  function preload(scene) {
    if (!scene || !scene.load) return;
    scene.load.image(GROUND_NIGHT_KEY, GROUND_NIGHT_PATH);
    scene.load.image(WALL_NIGHT_KEY, WALL_NIGHT_PATH);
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
   * 干两件事: 按当前时间换纹理 + 点/灭路灯。
   */
  function applyBackground(scene) {
    if (!scene) return;
    if (scene.currentRoomId !== 'garden') {
      // 离开院子 → 收掉光晕 (纹理不用管, 下次进来会重建 backgroundImage)。
      destroyGlows(scene);
      state.night = false;
      return;
    }
    var night = isNight(new Date());
    state.night = night;
    swapTextures(scene, night);
    if (night) createGlows(scene); else destroyGlows(scene);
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
    if (scene.currentRoomId !== 'garden') return;
    var night = isNight(new Date());
    if (night === state.night) return;
    state.night = night;
    swapTextures(scene, night);
    if (night) createGlows(scene); else destroyGlows(scene);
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
    LAMPS: LAMPS,
    NIGHT_START_HOUR: NIGHT_START_HOUR,
    NIGHT_END_HOUR: NIGHT_END_HOUR,
    // 探针用 (2026-12-24): 只读, 不改变任何状态。
    _debug: {
      state: function () {
        return {
          night: state.night,
          glowCount: state.glows.length,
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
