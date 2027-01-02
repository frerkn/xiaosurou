/**
 * 蘑菇小镇 · 宿主桥接 (2026-12-27, 2026-12-28 加命令通道)
 * ------------------------------------------------------------------
 * 小镇本体在 iframe 沙盒 (mushroom-town/index.html) 里, 宿主这一侧干四件事:
 *   1. 开 / 关沙盒 (花园花拱门点进来 → room-host 收到 room:open-target 'mushroomTown')
 *   2. 沙盒里点门 → 开【已有的】沙盒 (占卜屋 / 旅行社), 不重建
 *   3. 沙盒里点「回花园」→ 关掉
 *   3.5 (2026-12-31 → 0.2.44 已删) 旧「选一版」Astra 游乐园覆盖层 —— 游乐场现在融在沙盒场景里 (cloudtop-park), 不再弹面板 / 开 iframe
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

  var SANDBOX_URL = 'mushroom-town/index.html?v=0.2.12';

  var frame = null;
  var ready = false;
  var cmdSeq = 0;
  var pending = new Map();
  /**
   * 小镇【是不是正面对着用户】(2026-12-29)。
   *
   * ⚠️ 跟「小镇开着」是两件事 —— 小镇改成隐藏不销毁以后:
   *   · frame 存在 (开着)      → 场景活着, AI 可以在镇上继续生活
   *   · userFacing (对着用户)  → 用户此刻人在这镇上, 看得见
   *   用户不在镇上但小镇在后台活着的时候, 命令【不能】投给小镇
   *   (用户原话:「我在客厅喊, 会投到小镇上?」)。
   */
  var userFacing = false;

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
  function announce(type, detail) {
    try {
      global.dispatchEvent(new CustomEvent(type, { detail: detail }));
    } catch (e) {
      try { global.dispatchEvent(new Event(type)); } catch (e2) { /* noop */ }
    }
  }

  /**
   * 隐藏小镇 —— 用户离开了, 但小镇【继续活着】(2026-12-29)。
   *
   * 【为什么不是销毁】用户 2026-12-29:
   *   「其实也可以我离开镇上, 就把小镇像小屋一样挪到屏幕外啊?
   *     之前必然关是因为我离开小镇了, 但点主聊天框的悬浮球或其他什么都会回到小镇,
   *     其实这个问题的修法应该是把小镇挪到屏幕外防误点, 而不是必然关掉?」
   *
   *   —— 他说得对。上一版用「销毁」盖住了「盖住」这个真根因:
   *     小镇 iframe 是 position:fixed + 全屏 + z-index 顶满 → 它【盖住】了宿主界面,
   *     所以「退出小屋后点悬浮球又进了小镇」。
   *   正确修法 = 把小镇挪到屏幕外 (透明 + 垫底 + 不吃点击), 它就不挡任何东西了,
   *   而场景还在 → AI 可以在镇上继续生活/巡视。
   *
   * 【怎么挪】照 2D 小屋 applyFrameVisibility 的老规矩:
   *   尺寸位置都留在视口内, 只靠 opacity 藏 + z-index 垫底 + pointer-events:none。
   *   ⚠️ 千万别用 display:none 或 left:-9999px ——
   *     浏览器会节流/停掉不可见 iframe 的 rAF, 3D 渲染循环一停, 场景就冻在那儿。
   *   另外这里【不】调 town 的 suspend() —— 那会把渲染循环整个停掉,
   *   小镇就变成一具「活着但不动的尸体」。用户要的是「AI 还能在镇上走动」。
   *
   * @param {boolean} keepAlive true = 场景留着 (AI 还能用); false = 真的关掉
   */
  function hideMushroomTown(keepAlive) {
    if (!frame) return false;
    if (keepAlive === false) {
      // 真的要关 (比如页面卸载) —— 走销毁那条路
      try { frame.remove(); } catch (e) { /* noop */ }
      frame = null;
      ready = false;
      userFacing = false;
      settleAll('town_closed');
      announce('mushroom-town:closed');
      return true;
    }
    // 挪到屏幕外: 留在视口内 (保 rAF), 透明 + 垫底 + 不吃点击
    frame.style.opacity = '0';
    frame.style.pointerEvents = 'none';
    frame.style.zIndex = '-1';
    userFacing = false;
    // 2026-12-29: 告诉小镇「我被收起来了, 别停渲染」——
    //   它自己有个「被沙盒盖住就 suspend」的省电机制, 但那种是临时的;
    //   收起来是用户主动离开, AI 还得在镇上继续生活, 停了它就冻住了。
    postToFrame({ type: 'mushroom:hostHidden' });
    announce('mushroom-town:hidden');
    return true;
  }

  /** 把小镇重新摆到用户面前 (用户又回来了)。 */
  function showMushroomTown() {
    if (!frame) return false;
    frame.style.opacity = '1';
    frame.style.pointerEvents = 'auto';
    frame.style.zIndex = '2147483647';
    userFacing = true;
    postToFrame({ type: 'mushroom:hostShown' });
    announce('mushroom-town:shown');
    return true;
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
    userFacing = false;
    settleAll('town_closed');
    announce('mushroom-town:closed');
  }

  function openMushroomTown() {
    // 兜底: DOM 里还留着上一次的 iframe (frame 变量指不到它) → 先清掉, 别开两个叠着;
    //   也别把「有僵尸」误判成「已经开着」—— 那一下会走成「退出」, 用户点一次像没反应。
    var stale = document.getElementById('mushroom-town-frame');
    if (stale && stale !== frame) { try { stale.remove(); } catch (e) { /* noop */ } }
    if (frame && frame.isConnected) {
      // 2026-12-29: 小镇已经活着, 只是被挪到屏幕外了 → 这次是【摆回用户面前】,
      //   不是「再点一次 = 退出」。
      //   ⚠️ 老行为 (再点一次 = 退出) 会让用户「从花拱门点进来 → 再点一次就消失」,
      //      在新模型下不对: 小镇现在是常驻的, 用户离开只是把它藏起来。
      if (userFacing) { hideMushroomTown(true); return; }   // 正面对着 → 这一下是「收起来」
      showMushroomTown();
      return;
    }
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
    userFacing = true;
  }

  /**
   * 后台预加载小镇 —— 【不把画面摆到用户面前】(2026-12-29)。
   *
   * 【为什么需要】用户 2026-12-29:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?」
   *   小镇 iframe 是懒加载的 —— 用户没点过花拱门时它【还不存在】。
   *   这时候把 AI / 猫跨区搬进镇: 2D 那边 record.room='mushroomTown' 会把屋里那个人抹掉,
   *   小镇那边又没加载、接不住他 → 人凭空消失。
   *   → 先在这里把小镇加载起来 (藏在后台), 再搬人。
   *
   * ⚠️ 跟 openMushroomTown 的区别: 那个是「摆到用户面前」, 这个是「在后台等着」。
   *   用户此刻在屋里看 2D 小屋, 不能被 3D 盖住。
   *
   * @returns {boolean} 已经在了 / 刚建好 → true
   */
  function preloadMushroomTown() {
    var stale = document.getElementById('mushroom-town-frame');
    if (stale && stale !== frame) { try { stale.remove(); } catch (e) { /* noop */ } }
    if (frame && frame.isConnected) {
      // 已经在了: 正对着用户就别动它; 否则确保它是「藏在后台」的样子
      if (!userFacing) {
        frame.style.opacity = '0';
        frame.style.pointerEvents = 'none';
        frame.style.zIndex = '-1';
      }
      return true;
    }
    frame = document.createElement('iframe');
    frame.id = 'mushroom-town-frame';
    frame.src = SANDBOX_URL;
    frame.title = '蘑菇小镇';
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
    frame.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:2147483647;' +
      'background:#bfe9ff;';
    document.body.appendChild(frame);
    // 建好立刻收成「藏在后台」—— 用户还在屋里, 不能被 3D 盖住
    hideMushroomTown(true);
    return true;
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
      // 2026-12-29: 后台预加载 (preloadMushroomTown) 时, 那条 hostHidden 发在它启动之前
      //   → 它没收到 → 会白渲染。这里补发一次, 让它知道「自己被收着, 只跑逻辑别画」。
      if (!userFacing) {
        try { postToFrame({ type: 'mushroom:hostHidden' }); } catch (e) { /* noop */ }
      }
      announce('mushroom-town:ready');
    } else if (d.type === 'mushroom:closed') {
      // 2026-12-29: 小镇里的「回花园」按钮 → 【收起来】, 不是销毁。
      //   小镇现在是常驻的 (用户不在时它也在后台活着, AI 能在镇上继续巡视),
      //   销毁等于把整个镇子连同 AI 的位置一起抹掉 —— 跟「一个世界一个坐标」直接冲突。
      //   ⚠️ 真正的销毁只在页面卸载那种情况才做。
      hideMushroomTown(true);
    } else if (d.type === 'mushroom:actorPos') {
      // 2026-12-31: 镇上角色走到 / 停下 → 宿主写回 2D 权威坐标 (整个世界的唯一坐标)
      announce('mushroom-town:actor-pos', { id: String(d.id || ''), x: Number(d.x), z: Number(d.z) });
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
      // 0.2.44: 游乐场 (playground) 已融进小镇同一场景 (cloudtop-park) —— 不再有「选一版」/ 全屏覆盖层。
      // 'adventure' / 'bakery' / 'candy' 还没开张 —— 沙盒那边已经提示过了。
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

  // 0.2.44 (2027-01-02): 旧游乐场「选一版」全屏覆盖层 (astra-1 / astra-2) 整块删掉 ——
  //   游乐场已换成 cloudtop-park 融进小镇同一场景 (mushroom-town/parks/cloudtop-park.js), 点门头只是穿门洞走路。

  global.openMushroomTown = openMushroomTown;
  global.closeMushroomTown = closeMushroomTown;
  /** 2026-12-29: 收起来但不销毁 (场景留着, AI 还能在镇上生活)。 */
  global.hideMushroomTown = hideMushroomTown;
  global.showMushroomTown = showMushroomTown;
  /**
   * 2026-12-29: 后台预加载 (不摆到用户面前) —— AI / 猫要走进小镇、但用户还没点过花拱门时用。
   *   先加载好再接人, 不然人在 2D 那边被抹掉、小镇那边又没加载 → 凭空消失。
   */
  global.preloadMushroomTown = preloadMushroomTown;
  global.mushroomTownRequest = townRequest;
  global.mushroomTownCommand = townCommand;
  global.mushroomTownNotice = townNotice;
  global.mushroomTownChatState = townChatState;
  global.mushroomTownCapture = townCapture;
  global.MushroomTownHost = {
    open: openMushroomTown,
    close: closeMushroomTown,
    hide: hideMushroomTown,
    show: showMushroomTown,
    isOpen: function () { return !!frame; },
    isReady: function () { return ready; },
    preload: preloadMushroomTown,
    /**
     * 2026-12-29: 用户此刻是不是【正面对着小镇】(人在这镇上)。
     *   「小镇开着」(isOpen) ≠ 「用户在镇上」—— 小镇现在常驻后台, 两者必须分开。
     *   命令转发就靠这个判断 (不然用户在客厅喊人, 命令会全被投到后台小镇去)。
     */
    isUserFacing: function () { return userFacing; },
    postToFrame: postToFrame,
    request: townRequest,
    command: townCommand,
    notice: townNotice,
    chatState: townChatState,
    capture: townCapture,
  };
})(window);
