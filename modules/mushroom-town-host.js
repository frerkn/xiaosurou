/**
 * 蘑菇小镇 · 宿主桥接 (2026-12-27)
 * ------------------------------------------------------------------
 * 小镇本体在 iframe 沙盒 (mushroom-town/index.html) 里, 宿主这一侧只干三件事:
 *   1. 开 / 关沙盒 (花园花拱门点进来 → room-host 收到 room:open-target 'mushroomTown')
 *   2. 沙盒里点门 → 开【已有的】沙盒 (占卜屋 / 旅行社), 不重建
 *   3. 沙盒里点「回花园」→ 关掉
 *
 * 【为什么不自己开占卜屋 / 旅行社】
 *   那两个沙盒的聊天数据 / AI 调用 / 设置全在宿主手里 (见 modules/tarot-room.js、
 *   modules/cove-walk-host.js), 小镇自己开只能开一个空壳。
 *
 * 【层级】z-index 跟小屋 / 影院一样顶满, 靠 DOM 顺序叠: 小镇比小屋晚插 → 盖在小屋上;
 *   占卜屋 / 旅行社比小镇晚插 → 盖在小镇上。退出它们就回到小镇。
 *
 * 【没开张的】冒险馆 / 游乐场: 沙盒自己提示, 宿主不发任何东西。
 */
(function (global) {
  'use strict';

  var SANDBOX_URL = 'mushroom-town/index.html?v=0.1.0';

  var frame = null;
  var ready = false;

  function postToFrame(msg) {
    if (!frame) return;
    try { frame.contentWindow.postMessage(msg, '*'); } catch (e) { /* noop */ }
  }

  function closeMushroomTown() {
    if (frame) {
      try { frame.remove(); } catch (e) { /* noop */ }
      frame = null;
    }
    ready = false;
  }

  function openMushroomTown() {
    if (frame) { closeMushroomTown(); return; }   // 再点一次 = 退出
    frame = document.createElement('iframe');
    frame.id = 'mushroom-town-frame';
    frame.src = SANDBOX_URL;
    frame.title = '蘑菇小镇';
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
    frame.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:2147483647;' +
      'background:#bfe9ff;';
    document.body.appendChild(frame);
  }

  global.addEventListener('message', function (e) {
    if (!frame) return;
    if (e.source !== frame.contentWindow) return;
    var d = e.data || {};
    if (d.type === 'mushroom:ready') {
      ready = true;
    } else if (d.type === 'mushroom:closed') {
      closeMushroomTown();
    } else if (d.type === 'mushroom:open') {
      var target = String(d.target || '');
      if (target === 'tarot' && typeof global.openTarotRoom === 'function') {
        global.openTarotRoom();
      } else if (target === 'cove' && typeof global.openCoveWalk === 'function') {
        global.openCoveWalk();
      }
      // 'adventure' / 'playground' 还没开张 —— 沙盒那边已经提示过了, 宿主什么都不做。
    }
  });

  global.openMushroomTown = openMushroomTown;
  global.closeMushroomTown = closeMushroomTown;
  global.MushroomTownHost = {
    open: openMushroomTown,
    close: closeMushroomTown,
    isOpen: function () { return !!frame; },
    isReady: function () { return ready; },
    postToFrame: postToFrame,
  };
})(window);
