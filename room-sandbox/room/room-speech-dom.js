// ============================================================
// room-speech-dom.js —— 小屋头顶气泡的【DOM 版】
//
// 为什么不用 Phaser 画 (2026-12-29):
//   用户原话:「我的AI每次回复都比较多…在小屋里一个框显示, 不但字小, 还会截断,
//             基本上看不清说了什么, 要退出去主聊天框看」
//   三个原因叠在一起:
//   ① Phaser 的气泡是【世界坐标里的方块】, 字按字数自动降档 (26 → 23 → 21 → 18),
//      回复一长就缩成 18px, 再被相机缩小 → 又小又糊;
//   ② 框宽只有 300 (男娃 230), 长回复挤成一长条;
//   ③ 宿主那边还会把文本截到 80 字。
//
//   这个模块改成 DOM 渲染: 字号【固定】、框【更大】、字多了【自己上下滑】、
//   一个字都不截。代价是气泡不再是"场景里的方块", 但可读性完全不是一个量级。
//
// 行为:
//   · show(characterId, text, {tone}) —— 冒一个气泡 (同一个角色再说 = 换内容重计时)
//   · hide(characterId)              —— 收掉
//   · tick(scene)                    —— 每帧把气泡挪到角色头顶 (角色会走动)
//
// 三种配色: pink(默认) / blue(男娃) / yellow(渺渺)
// ============================================================

(function () {
  'use strict';

  var LAYER_ID = 'room-speech-layer';
  var items = new Map();   // characterId -> { el, timer }

  function layer() {
    var el = document.getElementById(LAYER_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = LAYER_ID;
    el.className = 'room-speech-layer';
    el.setAttribute('aria-live', 'polite');
    (document.body || document.documentElement).appendChild(el);
    return el;
  }

  /**
   * 世界坐标 → 【窗口】像素 (getBoundingClientRect 坐标系, 含 canvas 在页面里的偏移)。
   *
   * 注意: 这里只负责投影。气泡的 left/top 并不是相对窗口的 (气泡层被 .room-card 的
   * backdrop-filter 变成了 fixed 包含块) —— 原点换算在 tick() 里用气泡层自己的
   * getBoundingClientRect() 做, 见 tick() 上面的说明。
   */
  function project(scene, wx, wy) {
    var cam = scene.cameras.main;
    var view = cam.worldView;
    var canvas = scene.game && scene.game.canvas;
    var rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: 1, height: 1 };
    var vw = (view.right - view.left) || 1;
    var vh = (view.bottom - view.top) || 1;
    var gameW = scene.scale.width || rect.width || 1;
    var gameH = scene.scale.height || rect.height || 1;
    var kx = rect.width / gameW;
    var ky = rect.height / gameH;
    var gx = (cam.x || 0) + (wx - view.left) / vw * (cam.width || gameW);
    var gy = (cam.y || 0) + (wy - view.top) / vh * (cam.height || gameH);
    return { x: rect.left + gx * kx, y: rect.top + gy * ky };
  }

  function show(characterId, text, options) {
    options = options || {};
    var body = String(text == null ? '' : text).trim();
    if (!body) return false;

    hide(characterId);

    var el = document.createElement('div');
    el.className = 'room-speech room-speech--' + (options.tone || 'pink');
    el.textContent = body;                 // textContent: 不解析 HTML, 原样显示
    layer().appendChild(el);

    // 停留时长: 长回复多给时间 (2026-12-30 用户:「停留的时间长一丢丢，有时候内容看不完」)
    var life = Math.min(60000, Math.max(12000, 8000 + body.length * 90));
    var timer = setTimeout(function () { hide(characterId); }, life);

    items.set(characterId, { el: el, timer: timer });
    return true;
  }

  function hide(characterId) {
    var it = items.get(characterId);
    if (!it) return false;
    if (it.timer) clearTimeout(it.timer);
    if (it.el && it.el.parentNode) it.el.parentNode.removeChild(it.el);
    items.delete(characterId);
    return true;
  }

  /**
   * 每帧把气泡摆到角色头顶。
   *
   * 🔴 2026-12-30 第三次修 —— 这次是真因:
   *   气泡层 .room-speech-layer 挂在 .room-game-frame 里, 而外层 .room-card 有
   *   backdrop-filter: blur(20px)。按 CSS 规范, 带 filter / backdrop-filter 的元素
   *   会成为【所有 position:fixed 后代的包含块】—— 所以气泡的 left/top 是相对
   *   【.room-card 的左上角】算的, 不是相对窗口! 之前三次都在改"世界坐标 → 窗口像素"
   *   的投影 (那部分本身没算错), 但气泡是被 CSS 往下挪了 ~51px、往右挪了 ~11px,
   *   正好落在角色头上 → 用户看到的「精准挡脸」。
   *
   *   修法: 不再假设 left/top 的原点是窗口左上角 —— 每次 tick 量一次气泡层自己的
   *   屏幕矩形 (layer().getBoundingClientRect()), 把投影结果换算成【相对气泡层】的
   *   坐标再写 left/top; 边界也按气泡层的大小夹, 不按 window.innerWidth。
   *   这样不管哪一层祖先带了 transform / filter / backdrop-filter, 原点永远对得上。
   *   配套 (room.css): 气泡层和气泡改成 position:absolute (相对 .room-game-frame),
   *   气泡只会出现在画面框里, 不会飘到卡片标题 / 输入条上面。
   *
   *   另外: 头顶上方真的放不下时 (角色贴着画面上沿), 气泡躲到角色【旁边】,
   *   横向不压住角色贴图 —— 保证任何机位都不盖脸。
   */
  function tick(scene) {
    if (!scene || !scene.cameras || !scene.actors) return;
    var lay = layer();
    var box = lay.getBoundingClientRect();      // 气泡层自己的屏幕矩形 = left/top 的定位基准
    if (!box.width || !box.height) return;
    var pad = 8;
    var gap = 12;                               // 气泡底边 (尾巴根) 离头顶的距离; 尾巴本身 11px
    var layerW = box.width;
    var layerH = box.height;
    var MIN_ABOVE = 72;                         // 上方至少留这么高才放头顶; 不够就挪到旁边

    items.forEach(function (it, id) {
      var actor = scene.actors.get(id);
      if (!actor || !actor.sprite) return;
      var sprite = actor.sprite;
      var el = it.el;

      var headY = (typeof scene.bubbleHeadY === 'function')
        ? scene.bubbleHeadY(actor, null)
        : (sprite.y - sprite.displayHeight - 4);

      // 世界坐标 → 视口像素 → 相对气泡层的坐标
      var p = project(scene, sprite.x, headY);
      var hx = p.x - box.left;
      var hy = p.y - box.top;
      // 头顶上方在【层内】还剩多少空间 (空间不够时气泡自己变矮、里面滚, 见 CSS max-height/overflow)
      var spaceAbove = hy - gap - pad;

      if (spaceAbove >= MIN_ABOVE) {
        // ── 正常: 气泡在头顶正上方, 底边离头顶 gap ──
        el.style.maxWidth = '';
        el.style.maxHeight = Math.round(Math.min(layerH * 0.42, spaceAbove)) + 'px';
        var w = el.offsetWidth || 240;
        if (w > layerW - pad * 2) {             // 比层还宽就再压一下 (短回复不受影响)
          el.style.maxWidth = Math.round(layerW - pad * 2) + 'px';
          w = el.offsetWidth || w;
        }
        var h = el.offsetHeight || 60;
        var left = Math.min(Math.max(hx, w / 2 + pad), layerW - w / 2 - pad);
        var top = Math.max(pad, hy - h - gap);  // maxHeight 已按 spaceAbove 封顶, 这里只会等于 pad 或更高
        el.style.left = Math.round(left) + 'px';
        el.style.top = Math.round(top) + 'px';
        return;
      }

      // ── 角色贴着画面上沿: 上方放不下 → 躲到角色旁边 ──
      // 角色贴图在层里占的横向范围 (取世界宽 → 层坐标)
      var halfW = (sprite.displayWidth || 0) / 2;
      var pl = project(scene, sprite.x - halfW, headY).x - box.left;
      var pr = project(scene, sprite.x + halfW, headY).x - box.left;
      var sideGap = 6;
      var rightRoom = layerW - pad - (pr + sideGap);
      var leftRoom = (pl - sideGap) - pad;
      var room = Math.max(leftRoom, rightRoom);
      if (room >= 84) {
        var toRight = rightRoom >= leftRoom;
        el.style.maxWidth = Math.round(Math.min(layerW - pad * 2, room)) + 'px';
        el.style.maxHeight = Math.round(layerH * 0.42) + 'px';
        var sw = el.offsetWidth || 120;
        var sh = el.offsetHeight || 60;
        // 高矮对齐在头部那一带 (层内夹紧)
        var sTop = Math.min(Math.max(hy, pad), Math.max(pad, layerH - sh - pad));
        var sLeft = toRight
          ? (pr + sideGap + sw / 2)
          : (pl - sideGap - sw / 2);
        sLeft = Math.min(Math.max(sLeft, sw / 2 + pad), Math.max(sw / 2 + pad, layerW - sw / 2 - pad));
        el.style.left = Math.round(sLeft) + 'px';
        el.style.top = Math.round(sTop) + 'px';
        return;
      }

      // ── 两侧也没地方 (极窄屏 + 角色贴边): 只能贴层顶, 尽量压扁 ──
      el.style.maxWidth = '';
      el.style.maxHeight = Math.round(Math.max(44, Math.min(layerH * 0.42, spaceAbove))) + 'px';
      var fw = el.offsetWidth || 240;
      var fh = el.offsetHeight || 44;
      var fLeft = Math.min(Math.max(hx, fw / 2 + pad), Math.max(fw / 2 + pad, layerW - fw / 2 - pad));
      var fTop = Math.max(pad, Math.min(hy - fh - gap, layerH - fh - pad));
      el.style.left = Math.round(fLeft) + 'px';
      el.style.top = Math.round(fTop) + 'px';
    });
  }

  window.RoomSpeechDom = {
    show: show,
    hide: hide,
    tick: tick,
    has: function (id) { return items.has(id); },
    count: function () { return items.size; },
    _project: project     // 给探针用（世界坐标 → 视口像素）
  };
})();
