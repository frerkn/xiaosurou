/**
 * 蘑菇小镇 · 宿主桥接 (2026-12-27, 2026-12-28 加命令通道)
 * ------------------------------------------------------------------
 * 小镇本体在 iframe 沙盒 (mushroom-town/index.html) 里, 宿主这一侧干四件事:
 *   1. 开 / 关沙盒 (花园花拱门点进来 → room-host 收到 room:open-target 'mushroomTown')
 *   2. 沙盒里点门 → 开【已有的】沙盒 (占卜屋 / 旅行社), 不重建
 *   3. 沙盒里点「回花园」→ 关掉
 *   3.5 (2026-12-31) 沙盒里点游乐场拱门 → 弹「选一版」→ 开两个 Astra 游乐园之一 (全屏覆盖层 iframe)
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
      } else if (target === 'playground') {
        // 2026-12-31: 游乐场 —— 先弹「选一版」面板 (Lumière Park / LUNA PARK), 选了再开全屏覆盖层。
        openParkPicker();
      }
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

  /* ================================================================
   * 游乐场 (2026-12-31): 两个 Astra 版本的游乐园 —— 全屏 iframe 覆盖层
   * ------------------------------------------------------------------
   * 源文件: mushroom-town/parks/astra-1.html (Lumière Park) / astra-2.html (LUNA PARK)
   *        来自 satsuki-c6s/ai-3d-amusement-park (MIT), 说明见 mushroom-town/parks/README.md。
   *
   * 【链路】
   *   小镇里点城堡拱门 (或点城堡等女娃走到门口) → 小镇发 mushroom:open target 'playground'
   *   → openParkPicker(): 弹「选一版」面板 (两张缩略图)
   *   → 点哪一版 → openPark('astra1' | 'astra2'): 全屏覆盖层 iframe 盖在小镇上面
   *   → 游乐园页面右上角「← 回蘑菇小镇」「换 … 看看」→ postMessage (park:back / park:swap) 回来这里
   *
   * 【小镇会自己让路】覆盖层和小镇同 z-index、DOM 顺序更晚 → 盖在上面;
   *   小镇每 500ms 一次的 coveredByOtherFrame 巡检发现屏幕中心是别的 iframe 就 suspend(),
   *   覆盖层一删就 resume()。所以这里【不】去动小镇的 frame / 渲染。
   * 【独立场景】游乐园里的设施 / 小人 / 昼夜都是它自己的, 小镇的女娃 / 男娃 / 猫进不去,
   *   也坐不了里面的游乐设施 (要那样得把设施拆进小镇场景并另写角色控制)。
   * ================================================================ */
  var PARK_PAGES = {
    astra1: {
      url: 'mushroom-town/parks/astra-1.html?v=1', name: 'Lumière Park',
      tag: '薄荷青绿 · 珊瑚红', note: '蛋糕底座 + 薄荷色摩天轮', thumb: 'mushroom-town/parks/thumb-1.png',
    },
    astra2: {
      url: 'mushroom-town/parks/astra-2.html?v=1', name: 'LUNA PARK',
      tag: '粉嫩梦幻 · 粉白条纹', note: '粉色摩天轮 + 路上散步的小人', thumb: 'mushroom-town/parks/thumb-2.png',
    },
  };
  var PARK_ORDER = ['astra1', 'astra2'];
  var parkPick = null;      // 「选一版」面板 (div#park-picker)
  var parkWrap = null;      // 游乐园覆盖层 (div#park-overlay, 里面一个 iframe)
  var parkFrame = null;
  var parkCurrent = null;   // 'astra1' | 'astra2' | null

  function ensureParkStyle() {
    if (document.getElementById('park-picker-style')) return;
    var st = document.createElement('style');
    st.id = 'park-picker-style';
    st.textContent =
      '#park-picker{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;' +
        'padding:18px;background:rgba(35,72,77,.42);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);' +
        'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}' +
      '#park-picker .pp-card{width:min(660px,100%);max-height:100%;overflow:auto;background:#fff8ec;border-radius:26px;' +
        'padding:22px 22px 18px;box-shadow:0 24px 60px rgba(20,50,55,.35);color:#3a2b22;text-align:center;box-sizing:border-box;}' +
      '#park-picker .pp-card *{box-sizing:border-box;}' +
      '#park-picker h3{margin:0 0 6px;font-size:20px;font-weight:800;letter-spacing:.5px;}' +
      '#park-picker .pp-sub{margin:0 0 16px;font-size:13px;line-height:1.6;color:#7a6252;}' +
      '#park-picker .pp-grid{display:flex;gap:14px;}' +
      '#park-picker .pp-item{flex:1 1 0;min-width:0;margin:0;border:2px solid #f0d9c2;background:#fff;border-radius:18px;padding:0 0 13px;' +
        'overflow:hidden;cursor:pointer;text-align:center;font:inherit;color:inherit;transition:border-color .2s,transform .2s,box-shadow .2s;}' +
      '#park-picker .pp-item:hover,#park-picker .pp-item:focus-visible{border-color:#f2a65a;transform:translateY(-2px);' +
        'box-shadow:0 10px 24px rgba(160,100,50,.18);outline:none;}' +
      '#park-picker .pp-item img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;background:#cbdedb;}' +
      '#park-picker .pp-name{font-size:17px;font-weight:800;margin-top:11px;line-height:1.2;}' +
      '#park-picker .pp-tag{font-size:12px;font-weight:700;color:#c06a3a;margin-top:5px;}' +
      '#park-picker .pp-note{font-size:11px;color:#9a8270;margin-top:3px;line-height:1.4;}' +
      '#park-picker .pp-go{display:inline-block;margin-top:10px;padding:6px 16px;border-radius:999px;background:#f2a65a;' +
        'color:#fff;font-size:12px;font-weight:800;letter-spacing:.5px;}' +
      '#park-picker .pp-close{margin-top:15px;border:0;background:#f1e2cf;color:#6b5240;border-radius:999px;padding:9px 24px;' +
        'font-size:13px;font-weight:700;cursor:pointer;}' +
      '#park-picker .pp-close:hover{background:#e8d3b8;}' +
      '@media(max-width:540px){#park-picker{padding:12px;}#park-picker .pp-card{padding:18px 14px 14px;border-radius:22px;}' +
        '#park-picker .pp-grid{flex-direction:column;gap:10px;}#park-picker .pp-item{display:flex;align-items:center;text-align:left;padding:0 10px 0 0;}' +
        '#park-picker .pp-item img{width:42%;flex:0 0 42%;aspect-ratio:16/11;border-radius:0 12px 12px 0;}' +
        '#park-picker .pp-item .pp-text{flex:1 1 auto;min-width:0;padding-left:11px;}' +
        '#park-picker .pp-name{margin-top:0;font-size:15px;}#park-picker .pp-go{margin-top:7px;padding:4px 13px;}}';
    document.head.appendChild(st);
  }

  function closeParkPicker() {
    if (parkPick) { try { parkPick.remove(); } catch (e) { /* noop */ } }
    parkPick = null;
  }

  /**
   * 弹「选一版」面板。两张卡片 = astra-1 / astra-2; 点卡片直接进, 点遮罩 / 「先不进去」回小镇。
   * 卡片用 DOM API 拼 (名称 / 说明走 textContent), 不把字符串拼进 innerHTML。
   */
  function openParkPicker() {
    closeParkPicker();
    ensureParkStyle();
    var el = document.createElement('div');
    el.id = 'park-picker';
    var card = document.createElement('div');
    card.className = 'pp-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', '游乐场 · 选一个版本进去逛逛');
    var h3 = document.createElement('h3');
    h3.textContent = '游乐场 · 选一版进去逛逛';
    var sub = document.createElement('p');
    sub.className = 'pp-sub';
    sub.textContent = '两个版本都是完整的 3D 游乐园：拖动旋转视角、滚轮缩放，右上角能切白天 / 夜晚。进去后右上角有「回蘑菇小镇」和「换一版」。';
    var grid = document.createElement('div');
    grid.className = 'pp-grid';
    PARK_ORDER.forEach(function (id) {
      var p = PARK_PAGES[id];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pp-item';
      btn.setAttribute('data-park', id);
      var img = document.createElement('img');
      img.src = p.thumb; img.alt = p.name + ' 预览'; img.loading = 'lazy';
      var text = document.createElement('div');
      text.className = 'pp-text';
      var nm = document.createElement('div'); nm.className = 'pp-name'; nm.textContent = p.name;
      var tg = document.createElement('div'); tg.className = 'pp-tag'; tg.textContent = p.tag;
      var nt = document.createElement('div'); nt.className = 'pp-note'; nt.textContent = p.note;
      var go = document.createElement('span'); go.className = 'pp-go'; go.textContent = '进去看看 →';
      text.appendChild(nm); text.appendChild(tg); text.appendChild(nt); text.appendChild(go);
      btn.appendChild(img); btn.appendChild(text);
      btn.addEventListener('click', function () { openPark(id); });
      grid.appendChild(btn);
    });
    var close = document.createElement('button');
    close.type = 'button'; close.className = 'pp-close'; close.textContent = '先不进去，回小镇';
    close.addEventListener('click', closeParkPicker);
    card.appendChild(h3); card.appendChild(sub); card.appendChild(grid); card.appendChild(close);
    el.appendChild(card);
    el.addEventListener('click', function (ev) { if (ev.target === el) closeParkPicker(); });
    document.body.appendChild(el);
    parkPick = el;
  }

  /** 关掉游乐园覆盖层 (回小镇)。「换一版」也先走这里再开新的。 */
  function closePark() {
    if (parkWrap) { try { parkWrap.remove(); } catch (e) { /* noop */ } }
    var stale = document.getElementById('park-overlay');     // 兜底: DOM 里还留着上一份
    if (stale) { try { stale.remove(); } catch (e2) { /* noop */ } }
    parkWrap = null;
    parkFrame = null;
    parkCurrent = null;
  }

  /**
   * 打开某一版游乐园 (全屏覆盖层)。
   * @param {string} id 'astra1' | 'astra2' (不认识的按 astra1 处理)
   * ⚠️ 小镇 iframe 不动它 (不销毁不隐藏): 它自己的 coveredByOtherFrame 巡检发现被盖住 → suspend(),
   *    覆盖层一删 → resume(); 期间 AI 命令照发, 只是画面冻在最后一帧。
   */
  function openPark(id) {
    var key = PARK_PAGES[id] ? id : 'astra1';
    var p = PARK_PAGES[key];
    closeParkPicker();
    closePark();
    var wrap = document.createElement('div');
    wrap.id = 'park-overlay';
    wrap.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483647;background:#cbdedb;';
    var f = document.createElement('iframe');
    f.src = p.url;
    f.title = '蘑菇小镇 · 游乐场 · ' + p.name;
    f.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
    f.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;border:0;display:block;';
    wrap.appendChild(f);
    document.body.appendChild(wrap);
    parkWrap = wrap;
    parkFrame = f;
    parkCurrent = key;
  }

  // 游乐园页面里「← 回蘑菇小镇」「换 … 看看」→ postMessage 过来 (见 parks/astra-*.html 顶部那段脚本)
  global.addEventListener('message', function (e) {
    if (!parkFrame || e.source !== parkFrame.contentWindow) return;
    var d = e.data || {};
    if (d.type === 'park:back') {
      closePark();
    } else if (d.type === 'park:swap') {
      var i = PARK_ORDER.indexOf(parkCurrent);
      openPark(PARK_ORDER[(i + 1) % PARK_ORDER.length]);
    }
  });

  global.openPark = openPark;
  global.closePark = closePark;
  global.openParkPicker = openParkPicker;
  global.closeParkPicker = closeParkPicker;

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
    /** 2026-12-31: 游乐场 (两个 Astra 版本的全屏覆盖层) */
    park: {
      open: openPark,
      close: closePark,
      pick: openParkPicker,
      closePicker: closeParkPicker,
      current: function () { return parkCurrent; },
      pages: PARK_PAGES,
    },
    postToFrame: postToFrame,
    request: townRequest,
    command: townCommand,
    notice: townNotice,
    chatState: townChatState,
    capture: townCapture,
  };
})(window);
