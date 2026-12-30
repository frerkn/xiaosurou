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
   * 世界坐标 → 视口像素。
   *
   * 2026-12-30 第二次修: 上次只做了「世界视野矩形 ↔ 画布矩形」的比例映射,
   *   漏了【相机视口自己的偏移 cam.x / cam.y】—— 相机不是从画布 (0,0) 开始铺的,
   *   所以整体往下偏了 ~77px, 气泡正好压在角色腰上（用户截图）。
   *   现在: 先算出在【相机视口】里的位置 (cam.x + 比例), 再换算成 CSS 像素。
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

  function tick(scene) {
    if (!scene || !scene.cameras || !scene.actors) return;
    items.forEach(function (it, id) {
      var actor = scene.actors.get(id);
      if (!actor || !actor.sprite) return;

      var headY = (typeof scene.bubbleHeadY === 'function')
        ? scene.bubbleHeadY(actor, null)
        : (actor.sprite.y - actor.sprite.displayHeight - 4);

      var p = project(scene, actor.sprite.x, headY);
      var pad = 10;
      var gap = 12;                        // 气泡底边离头顶的距离

      // 🔴 2026-12-30: 气泡高度要按【头顶上方还剩多少空间】现算。
      //   用户:「气泡还在挡脸…还是限制高度，字滚动显示算了」。
      //   以前写死 42vh, 角色站得靠上时 top 会算成负数 → 被夹回 8px → 反而盖住脸。
      //   现在: 上方空间够就正常显示; 不够就把气泡压扁(内部自己滚), 永远不盖住人。
      var spaceAbove = p.y - gap - pad;
      var maxH = Math.min(window.innerHeight * 0.34, Math.max(96, spaceAbove));
      it.el.style.maxHeight = Math.round(maxH) + 'px';

      var w = it.el.offsetWidth || 300;
      var h = it.el.offsetHeight || 80;

      var left = Math.min(Math.max(p.x, w / 2 + pad), window.innerWidth - w / 2 - pad);
      var top = p.y - h - gap;
      // 保险: 就算上面算出来的坐标有偏差, 也绝不让气泡压到人身上
      //   （拿脚的位置当参照 —— 头脚用的是同一个投影, 常数偏差会抵消掉）。
      var feet = project(scene, actor.sprite.x, actor.sprite.y);
      var maxBottom = Math.min(p.y, feet.y) - 6;
      if (top + h > maxBottom) top = maxBottom - h;
      if (top < pad) top = pad;

      it.el.style.left = Math.round(left) + 'px';
      it.el.style.top = Math.round(top) + 'px';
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
