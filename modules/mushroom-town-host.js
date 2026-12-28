/**
 * 蘑菇小镇 · 宿主桥接 (2026-12-27, 2026-12-28 加命令通道)
 * ------------------------------------------------------------------
 * 小镇本体在 iframe 沙盒 (mushroom-town/index.html) 里, 宿主这一侧干四件事:
 *   1. 开 / 关沙盒 (花园花拱门点进来 → room-host 收到 room:open-target 'mushroomTown')
 *   2. 沙盒里点门 → 开【已有的】沙盒 (占卜屋 / 旅行社), 不重建
 *   3. 沙盒里点「回花园」→ 关掉
 *   4. 【AI 命令通道】把 330 的家务指令 (move / say / stop / petWander / petCome) 转发进小镇
 *
 * 【为什么要有第 4 件】(用户 2026-12-27:「男娃不是跟班, 是AI控制的, 宠物也是, 你读一下原2D小屋的交互逻辑」)
 *   2D 小屋里男娃 / 猫本来就不跟着人走 ——
 *     · 男娃: AI 回复里发 room_action → room-host 的 runActions() → requestCommand()
 *     · 猫  : 宿主巡视 (room-pet-proactive) 调 gardenRoomRequest({kind:'petWander' / 'petCome'})
 *   用户人在小镇里时, 2D 小屋被盖在下面 —— 这些命令得改投到小镇, 人才看得见反应。
 *   所以在 room-host 的 requestCommand 入口有一道守卫: 小镇开着 + 命令在白名单里 → 走这里。
 *   ⚠️ state / describe / houseMap / use 不转发 (提示词上下文和做菜那些照旧走 2D 小屋)。
 *
 * 【消息形状】(跟 2D 小屋的 room:command / room:commandResult 一个套路)
 *   宿主 → 小镇: { type:'mushroom:command', id, cmd }
 *   小镇 → 宿主: { type:'mushroom:commandResult', id, ok, state?, error?, ... }
 *
 * 【为什么不自己开占卜屋 / 旅行社】
 *   那两个沙盒的聊天数据 / AI 调用 / 设置全在宿主手里 (见 modules/tarot-room.js、
 *   modules/cove-walk-host.js), 小镇自己开只能开一个空壳。
 *
 * 【层级】z-index 跟小屋 / 影院一样顶满, 靠 DOM 顺序叠: 小镇比小屋晚插 → 盖在小屋上;
 *   占卜屋 / 旅行社比小镇晚插 → 盖在小镇上。退出它们就回到小镇。
 */
(function (global) {
  'use strict';

  var SANDBOX_URL = 'mushroom-town/index.html?v=0.2.7';

  var frame = null;
  var ready = false;
  var cmdSeq = 0;
  var pending = new Map();

  function postToFrame(msg) {
    if (!frame) return false;
    try { frame.contentWindow.postMessage(msg, '*'); return true; } catch (e) { return false; }
  }

  function settleAll(error) {
    pending.forEach(function (p) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error: error });
    });
    pending.clear();
  }

  /**
   * 开 / 关的时候在 window 上喊一嗓子 (2026-12-28)。
   *
   * 【为什么要喊】小镇一开, 人其实就「不在屋子里」了 ——
   *   宿主的提示词上下文 (room-host 的 gardenRoomContext) 得立刻知道这件事,
   *   不然 AI 会一直以为自己在客厅/花园里 (上下文的刷新是靠 room:ready + TTL 的,
   *   开小镇这个动作它原来完全不知道)。
   *   · room-host 收到 mushroom-town:ready → 重新拉一次上下文 (带上小镇地点)
   *   · 收到 mushroom-town:closed → 把小镇那段从上下文里撤掉
   */
  function announce(type) {
    try {
      global.dispatchEvent(new CustomEvent(type));
    } catch (e) {
      try { global.dispatchEvent(new Event(type)); } catch (e2) { /* noop */ }
    }
  }

  function closeMushroomTown() {
    if (frame) {
      try { frame.remove(); } catch (e) { /* noop */ }
      frame = null;
    }
    // 2026-12-28 兜底: 万一 frame 变量丢了 / remove 没成, DOM 里还可能留着一个全屏 iframe。
    //   那样用户看到的就是「退出了但小镇还在」, 而且它盖在最上层 —— 点哪都像「又进了小镇」。
    var leftover = document.getElementById('mushroom-town-frame');
    if (leftover) { try { leftover.remove(); } catch (e2) { /* noop */ } }
    ready = false;
    settleAll('town_closed');
    announce('mushroom-town:closed');
  }

  function openMushroomTown() {
    // 兜底: DOM 里还留着上一次的 iframe (frame 变量指不到它) → 先清掉, 别开两个叠着;
    //   也别把「有僵尸」误判成「已经开着」—— 那一下会走成「退出」, 用户点一次像没反应。
    var stale = document.getElementById('mushroom-town-frame');
    if (stale && stale !== frame) { try { stale.remove(); } catch (e) { /* noop */ } }
    if (frame && frame.isConnected) { closeMushroomTown(); return; }   // 再点一次 = 退出
    frame = null;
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

  /** 发一条命令给小镇, 等它回包 (形状跟 room-host 的 requestCommand 一样) */
  function townRequest(cmd, timeoutMs) {
    if (!frame || !ready) return Promise.resolve({ ok: false, error: 'town_not_open' });
    var id = 'town-cmd-' + (++cmdSeq);
    var limit = Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        pending.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, limit);
      pending.set(id, { resolve: resolve, timer: timer });
      var sent = postToFrame({ type: 'mushroom:command', id: id, cmd: cmd || {} });
      if (!sent) {
        clearTimeout(timer);
        pending.delete(id);
        resolve({ ok: false, error: 'post_failed' });
      }
    });
  }

  /** 不等回包 (只要送进去) */
  function townCommand(cmd) {
    if (!frame || !ready) return { ok: false, error: 'town_not_open' };
    var sent = postToFrame({ type: 'mushroom:command', id: 'town-cmd-' + (++cmdSeq), cmd: cmd || {} });
    return sent ? { ok: true } : { ok: false, error: 'post_failed' };
  }

  /**
   * 借小镇的提示条说一句话 (2026-12-28)。
   *   ⚠️ room-host 的 notifyRoom 以前只往 2D 小屋发 room:notice ——
   *     人在小镇里时那条提示条被盖在下面, 用户看不到 → 看起来就是「没反应」。
   */
  function townNotice(text) {
    postToFrame({ type: 'mushroom:notice', text: String(text == null ? '' : text) });
  }

  /** 聊天状态: 'typing' → 输入条上写「对方正在输入…」; 空串 → 恢复正常。 */
  function townChatState(state) {
    postToFrame({ type: 'mushroom:chat', state: state || '' });
  }

  /** 抓一帧小镇画面 (主 API 要真的看到图) —— 形状跟 2D 小屋的 capture 一样。 */
  function townCapture(options) {
    if (!frame || !ready) return Promise.resolve({ ok: false, error: 'town_not_open' });
    var opts = options || {};
    return townRequest({
      kind: 'capture',
      maxSize: opts.maxSize,
      quality: opts.quality,
    }, 8000);
  }

  global.addEventListener('message', function (e) {
    if (!frame) return;
    if (e.source !== frame.contentWindow) return;
    var d = e.data || {};
    if (d.type === 'mushroom:ready') {
      ready = true;
      announce('mushroom-town:ready');
    } else if (d.type === 'mushroom:closed') {
      closeMushroomTown();
    } else if (d.type === 'mushroom:commandResult') {
      var p = pending.get(d.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(d.id);
      p.resolve({
        ok: !!d.ok, state: d.state, error: d.error,
        action: d.action, spot: d.spot, moved: d.moved,
      });
    } else if (d.type === 'mushroom:open') {
      var target = String(d.target || '');
      if (target === 'tarot' && typeof global.openTarotRoom === 'function') {
        global.openTarotRoom();
      } else if (target === 'cove' && typeof global.openCoveWalk === 'function') {
        global.openCoveWalk();
      }
      // 'adventure' / 'playground' / 'bakery' / 'candy' 还没开张 —— 沙盒那边已经提示过了。
    } else if (d.type === 'mushroom:chat') {
      // 小镇里打的字 (2026-12-28): 跟 2D 小屋的 room:chat 走同一条路 ——
      //   写进主聊天框同一个会话 → 调 triggerAiResponse() → AI 回的话从男娃头顶冒。
      //   没回包也没关系 (发出去就算), 出错由 room-host 的 notifyRoom 兜。
      if (typeof global.gardenRoomSendChat === 'function') {
        global.gardenRoomSendChat(d.text);
      } else {
        townNotice('聊天功能没加载好, 回 330 聊天试试。');
      }
    }
  });

  global.openMushroomTown = openMushroomTown;
  global.closeMushroomTown = closeMushroomTown;
  global.mushroomTownRequest = townRequest;
  global.mushroomTownCommand = townCommand;
  global.mushroomTownNotice = townNotice;
  global.mushroomTownChatState = townChatState;
  global.mushroomTownCapture = townCapture;
  global.MushroomTownHost = {
    open: openMushroomTown,
    close: closeMushroomTown,
    isOpen: function () { return !!frame; },
    isReady: function () { return ready; },
    postToFrame: postToFrame,
    request: townRequest,
    command: townCommand,
    notice: townNotice,
    chatState: townChatState,
    capture: townCapture,
  };
})(window);
