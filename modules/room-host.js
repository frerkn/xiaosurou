/**
 * 花园小屋 → 330 的宿主桥接 (2026-12-07)
 * ============================================================================
 *
 * ⚠️ 这个文件**只存在于 room-sandbox/** 之外的 330 主线里,
 *    room-mcp-kit 仓库本体不带它。
 *    这样小屋既能独立跑 (room-mcp-kit/web/), 又能被 330 用 iframe 挂进去。
 *
 * 干四件事:
 *
 *   1. 全屏 iframe 打开房间 (再点一次图标 = 退出)
 *   2. 沙盒里点左上角 ⌂ HOME → 通知宿主关掉 iframe
 *   3. 把「让 companion 去哪 / 说什么话」的命令转给沙盒, 沙盒直接调它自己的
 *      __roomServiceClient 前端接口 —— 这就是取代以前那套 MCP 工具的路子。
 *   4. 【2026-12-07】退出小屋**不再销毁 iframe**, 只是隐藏。
 *      AI 要能在"用户不在小屋里"的时候继续自己生活 (用户原话:
 *      「我希望PWA活着的时候AI能自己在里面生活」) —— iframe 一销毁,
 *      小屋就没了, AI 无处可去, 所以改成隐藏。
 *
 * 参照 modules/cove-walk-host.js 的写法。
 */
(function (global) {
  'use strict';

  var SANDBOX_URL = 'room-sandbox/index.html?v=0.1.0';
  var frame = null;
  var ready = false;
  var visible = false;
  /** 用户开过一次花园小屋 —— 之后才允许 AI 在后台自主生活。 */
  var everOpened = false;

  // 命令序号: 同一个 id 用来把 room:commandResult 对回发起的那条命令。
  var commandSeq = 0;
  var pending = new Map();

  /** 提示词上下文缓存 (跟宠物屋 getCachedContext 一个套路)。 */
  var cachedContext = '';
  var cachedContextAt = 0;
  /** 只有小屋开着时才把「行动指令」那段给 AI —— 没住进屋就别教它发号施令。 */
  var cachedRulesEnabled = false;

  /**
   * 房间 id -> 中文名。
   *
   * ⚠️ 房间清单的权威是沙盒里的 initial-state.json (5 间房),
   *    这里只负责「id 翻译成中文名」—— 名字给 AI 看, 免得它只看到英文 id
   *    不知道「bedroom」是卧室。
   */
  var ROOM_LABELS = {
    home: '客厅',
    bedroom: '卧室',
    study: '书房',
    bathroom: '卫生间',
    garden: '花园'
  };

  /** 全屋地图缓存 (每间房 + 能交互的家具) —— 自主生活提示词要靠它。 */
  var cachedHouseMap = null;
  var cachedHouseMapAt = 0;

  // ---------------------------------------------------------------- 宿主静默

  function pauseHostTimers() {
    try {
      if (typeof global.pauseHostBackgroundTasks === 'function') global.pauseHostBackgroundTasks();
    } catch (e) { /* noop */ }
    try {
      var pn = global.PetNest;
      if (pn && typeof pn.pauseDesktopPet === 'function') pn.pauseDesktopPet();
    } catch (e) { /* noop */ }
  }

  function resumeHostTimers() {
    try {
      if (typeof global.resumeHostBackgroundTasks === 'function') global.resumeHostBackgroundTasks();
    } catch (e) { /* noop */ }
    try {
      var pn = global.PetNest;
      if (pn && typeof pn.resumeDesktopPet === 'function') pn.resumeDesktopPet();
    } catch (e) { /* noop */ }
  }

  // ---------------------------------------------------------------- 可见性

  /**
   * 显示 / 隐藏 iframe。
   *
   * ⚠️ 隐藏【不能用 display:none】: 不可见的 iframe 会被浏览器停掉 rAF,
   *    Phaser 的 update 循环一停, "走过去"这种逐帧动作永远走不完 → 命令卡死。
   *    所以缩到 1×1 挪到屏幕外: 浏览器仍认为它可见, 循环照跑, 用户看不见。
   */
  function applyFrameVisibility(show) {
    if (!frame) return;
    if (show) {
      frame.style.width = '100%';
      frame.style.height = '100%';
      frame.style.left = '0';
      frame.style.top = '0';
      frame.style.opacity = '1';
      frame.style.pointerEvents = 'auto';
    } else {
      frame.style.width = '1px';
      frame.style.height = '1px';
      frame.style.left = '-9999px';
      frame.style.top = '0';
      frame.style.opacity = '0';
      frame.style.pointerEvents = 'none';
    }
    visible = !!show;
  }

  // ---------------------------------------------------------------- 开 / 关

  function createFrame() {
    if (document.body) document.body.classList.add('garden-room-active');
    pauseHostTimers();

    frame = document.createElement('iframe');
    frame.id = 'garden-room-frame';
    frame.src = SANDBOX_URL;
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; microphone');
    frame.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:2147483647;' +
      'background:#eadfce;';
    document.body.appendChild(frame);
    applyFrameVisibility(true);
  }

  /** 退出小屋 = 隐藏 (不销毁)。AI 继续在里面生活。 */
  function closeGardenRoom() {
    if (!frame) return;
    everOpened = true;
    applyFrameVisibility(false);
    if (document.body) document.body.classList.remove('garden-room-active');
    resumeHostTimers();
  }

  /** 重新显示小屋 (之前隐藏过)。 */
  function showGardenRoom() {
    if (!frame) return false;
    applyFrameVisibility(true);
    if (document.body) document.body.classList.add('garden-room-active');
    pauseHostTimers();
    return true;
  }

  function openGardenRoom() {
    if (frame) {
      if (visible) { closeGardenRoom(); return; }   // 再点一次 = 退出
      showGardenRoom();
      return;
    }
    everOpened = true;
    createFrame();
  }

  /**
   * 懒加载一个小屋 (隐藏状态), 供 AI 在后台自主生活用。
   * 用户从没开过花园小屋时不调用 —— 免得白跑一个 Phaser 耗电。
   */
  function ensureGardenRoom() {
    if (frame) {
      if (!ready) return false;
      return true;
    }
    everOpened = true;
    createFrame();
    applyFrameVisibility(false);
    return true;
  }

  // ---------------------------------------------------------------- 我的人物

  /** 「我的人物」页是不是从小屋的齿轮进来的 —— 是的话返回键回小屋, 不是回外观设置。 */
  var characterSettingsFromRoom = false;
  /** 从小屋进来之前宿主停在哪一页 (返回时原样回去, 别把人丢在设置页里)。 */
  var characterSettingsReturnScreen = '';

  function currentScreenId() {
    try {
      var active = document.querySelector('.screen.active');
      return active ? active.id : '';
    } catch (e) { return ''; }
  }

  /**
   * 小屋里点右上角那个齿轮 → 打开宿主的「我的人物」设置页 (2026-12-09)。
   *
   * 【为什么要先藏小屋】
   *   小屋是盖住整屏的 iframe (z-index 顶满), 不先把它藏起来, 设置页根本看不见。
   *   藏的方式还是老规矩: 缩到 1×1 挪到屏幕外, iframe 不销毁 —— AI 继续在屋里过日子。
   *
   * 【为什么入口挪到画面上】
   *   原来这个入口在宿主的「外观设置」页里, 谁都找不到 (用户原话:
   *   「这个保存页弄到外观设置页里谁找得到」)。
   */
  function openRoomCharacterSettings() {
    characterSettingsFromRoom = true;
    characterSettingsReturnScreen = currentScreenId();
    if (frame) closeGardenRoom();
    if (typeof global.showScreen === 'function') global.showScreen('room-character-screen');
  }

  /**
   * 「我的人物」页的返回键。
   *   从小屋的齿轮进来的 → 回小屋 (iframe 重新盖回整屏)
   *   别的来路            → 回外观设置 (老行为)
   */
  function backFromRoomCharacterSettings() {
    var backToRoom = characterSettingsFromRoom;
    characterSettingsFromRoom = false;
    if (backToRoom) {
      var previous = characterSettingsReturnScreen;
      characterSettingsReturnScreen = '';
      // 先把宿主页面切回去, 再让小屋盖上来 (顺序反了会闪一下空屏)
      if (previous && typeof global.showScreen === 'function') global.showScreen(previous);
      if (showGardenRoom()) return true;
    }
    if (typeof global.showScreen === 'function') global.showScreen('wallpaper-screen');
    return true;
  }

  function postToFrame(payload) {
    if (!frame || !frame.contentWindow) return false;
    try { frame.contentWindow.postMessage(payload, '*'); return true; } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- 会话兜底

  /**
   * 找一个能说话的对象。
   *
   * 【为什么需要这一段】
   *   小屋是【从桌面图标】进的, 而桌面那一屏是"聊天列表"。
   *   点聊天框的"返回列表" (init-event-bindingsA.js 的 forceGlobalCleanup)
   *   会把 state.activeChatId 置空 —— 所以从桌面进小屋时, 十有八九
   *   【没有当前会话】。以前这里直接报「屋里现在没有聊天对象。」,
   *   用户在小屋里一句话也说不出去, 跟 AI 彻底交流不起来。
   *
   * 【跟读书屋一个路子】
   *   modules/reading-room.js 的 pickLatestChat(): 没当前会话就拿
   *   "最近聊过的那条"顶上。小屋沿用同一套, 两边行为一致。
   */
  function pickLatestChat(chats) {
    var map = chats || (global.state && global.state.chats);
    if (!map) return null;
    var best = null;
    var bestTs = -1;
    Object.keys(map).forEach(function (k) {
      var c = map[k];
      if (!c || !c.id) return;
      var ts = Number(c.lastMessageTimestamp || c.updatedAt || 0) || 0;
      if (ts > bestTs) { bestTs = ts; best = c; }
    });
    if (!best) {
      // 一条都没有时间戳 (老数据) → 至少给一条, 别因为字段缺失就开不了口
      Object.keys(map).forEach(function (k) {
        if (!best && map[k] && map[k].id) best = map[k];
      });
    }
    return best;
  }

  /**
   * 小屋这次该跟谁说话。
   *   ① 有当前会话 → 用当前会话 (用户在 330 里正跟谁聊, 屋里就跟谁聊)
   *   ② 没有 → 用最近聊过的那条
   *   ③ 一条会话都没有 → null (真的没人)
   */
  function resolveRoomChat() {
    var st = null;
    try { st = global.state || null; } catch (e) { st = null; }
    if (!st || !st.chats) return null;
    var active = st.activeChatId ? st.chats[st.activeChatId] : null;
    if (active) return active;
    return pickLatestChat(st.chats);
  }

  // ---------------------------------------------------------------- 身份

  /**
   * 小屋里两个角色头顶显示的名字 = PWA 上的角色名。
   *
   * 「我」    → 这个会话里你用的昵称
   * 「AI 角色」→ 当前会话的角色名 (chat.name)
   *
   * 但用户在「我的人物」设置页里改过名字的话, 以那边存的为准 (权威在 IndexedDB)。
   */
  function currentIdentity() {
    var st = null;
    try { st = global.state || null; } catch (e) { st = null; }
    // ⚠️ 用 resolveRoomChat() 而不是只认 state.activeChatId ——
    //    桌面进小屋时 activeChatId 是空的, 只认它 → 屋里两个角色都没名字。
    var chat = resolveRoomChat();
    var ownerName = '';
    var companionName = '';
    if (chat && chat.settings && chat.settings.myNickname) ownerName = String(chat.settings.myNickname);
    else if (st && st.qzoneSettings && st.qzoneSettings.nickname) {
      // ⚠️ qzoneSettings.nickname 的【默认值】就是 '{{user}}' 这个模板占位符
      //    (用户没设过昵称时它不会被替换)。直接拿去当名字 → 小屋头顶显示 "{{user}}"。
      //    ai-group.js 里也有同一道防护。
      var nick = String(st.qzoneSettings.nickname);
      ownerName = (nick && nick !== '{{user}}') ? nick : '用户';
    }
    if (chat && chat.name) companionName = String(chat.name);
    return { owner: { name: ownerName }, companion: { name: companionName } };
  }

  async function resolveIdentity() {
    var identity = currentIdentity();
    try {
      if (global.RoomCharacterStore && typeof global.RoomCharacterStore.getIdentity === 'function') {
        var saved = await global.RoomCharacterStore.getIdentity();
        if (saved && saved.ownerName) identity.owner.name = saved.ownerName;
        if (saved && saved.companionName) identity.companion.name = saved.companionName;
      }
    } catch (e) { /* ignore */ }
    return identity;
  }

  function pushIdentity() {
    if (!frame) return;
    resolveIdentity().then(function (identity) {
      postToFrame({ type: 'room:command', id: 'room-identity', cmd: { kind: 'identity', owner: identity.owner, companion: identity.companion } });
    }).catch(function () { /* ignore */ });
  }

  // ---------------------------------------------------------------- 命令

  /**
   * 发一条命令给小屋, 等它的回包。
   *
   * @param {object} cmd
   * @param {number} timeoutMs
   * @returns {Promise<{ok:boolean, state?:any, error?:string}>}
   */
  function requestCommand(cmd, timeoutMs) {
    if (!frame || !frame.contentWindow) {
      return Promise.resolve({ ok: false, error: 'room_not_open' });
    }
    var id = 'room-cmd-' + (++commandSeq);
    var limit = Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        pending.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, limit);
      pending.set(id, { resolve: resolve, timer: timer });
      var sent = postToFrame({ type: 'room:command', id: id, cmd: cmd || {} });
      if (!sent) {
        clearTimeout(timer);
        pending.delete(id);
        resolve({ ok: false, error: 'post_failed' });
      }
    });
  }

  // ---------------------------------------------------------------- 消息

  global.addEventListener('message', function (e) {
    if (d_isForeign(e, frame)) return;
    var d = e.data || {};
    if (d.type === 'room:ready') {
      ready = true;
      pushIdentity();          // 名字同步: 房间一就绪就把最新的角色名推过去
      refreshContext();        // 顺手拉一次房间状态, 提示词里就能说清"屋里有啥"
      // 告诉小屋「屋里的人是谁」—— 聊天面板顶上那一行
      resolveIdentity().then(function (identity) {
        postToFrame({ type: 'room:chat', session: identity.companion.name || '屋里的人' });
      });
    } else if (d.type === 'room:closed') {
      closeGardenRoom();
    } else if (d.type === 'room:open-character-settings') {
      // 小屋里点右上角的齿轮 → 打开宿主的「我的人物」页
      openRoomCharacterSettings();
    } else if (d.type === 'room:commandResult') {
      var entry = pending.get(d.id);
      if (entry) {
        clearTimeout(entry.timer);
        pending.delete(d.id);
        entry.resolve(d.result || { ok: false, error: 'no_result' });
      }
    } else if (d.type === 'room:chat') {
      // 小屋里用户说的话 → 写进主聊天框的同一个会话
      handleRoomChat(d.text);
    } else if (d.type === 'room:notice') {
      // 小屋问宿主要东西 (目前只有状态条)
      // noop: 预留
    }
  });

  function d_isForeign(e, target) {
    if (!target) return true;
    return e.source !== target.contentWindow;
  }

  // 沙盒整页被换掉 / 刷新 → 宿主这边只剩一个盖住整屏的 iframe, 外面点不动
  global.addEventListener('pagehide', function () {
    if (frame) closeGardenRoom();
  });

  // ---------------------------------------------------------------- 提示词上下文

  /**
   * 拼一段给 AI 看的「花园小屋现状」。
   *
   * 跟宠物屋的 getCachedContext 一个套路: 聊天拼提示词时是同步取值的,
   * 不能 await → 所以缓存一份, 轮询时刷新。
   *
   * 拆成两段:
   *   gardenRoomContext     → 情景 (Part 2): 我住哪、屋里有啥
   *   gardenRoomActionRules → 能力 (Part 3): 我能下什么指令、怎么写
   */
  function buildSceneContext(describe, state, identity, roomOpen) {
    var lines = [];
    lines.push('');
    lines.push('# 花园小屋');
    lines.push('你住在这间屋子里 —— 你的人叫「' + (identity.companion.name || 'AI') + '」，');
    lines.push('住在屋里的是「' + (identity.owner.name || '用户') + '」。');

    if (!describe) {
      if (!roomOpen) {
        lines.push('- 小屋现在是关着的 (用户没进屋)。你不能真的走过去。');
      } else {
        lines.push('- 小屋开着, 但暂时读不到屋里的家具 (你只知道自己住在这儿)。');
      }
      return lines.join('\n');
    }

    var roomLabel = ROOM_LABELS[describe.room] || describe.room;
    lines.push('- 你现在在**' + roomLabel + '**。');

    if (state && state.characters && state.characters.length) {
      for (var i = 0; i < state.characters.length; i++) {
        var c = state.characters[i];
        if (c.id === 'companion' && c.display_name) {
          lines.push('- 你的名字在小屋里显示为「' + c.display_name + '」。');
        }
      }
    }

    if (describe.furniture && describe.furniture.length) {
      lines.push('- 这屋里有这些可以用的东西：');
      for (var f = 0; f < describe.furniture.length; f++) {
        var item = describe.furniture[f];
        var acts = (item.interactions && item.interactions.length) ? item.interactions.join(' / ') : '';
        lines.push('  · ' + item.label + '（' + item.id + '）' + (acts ? ' —— 可以：' + acts : ''));
      }
    }

    if (describe.doors && describe.doors.length) {
      lines.push('- 能走的门：');
      for (var dd = 0; dd < describe.doors.length; dd++) {
        var door = describe.doors[dd];
        lines.push('  · ' + door.label + '（' + door.id + '）→ ' + (door.targetRoom || ''));
      }
    }
    lines.push('');
    return lines.join('\n');
  }

  /** 花园小屋的指令语法 (固定文案, 跟宠物屋「照顾小窝的规则」一个位置)。 */
  function buildActionRules() {
    if (!cachedRulesEnabled) return '';
    var lines = [];
    lines.push('');
    lines.push('## 花园小屋的行动指令');
    lines.push('- 你要控制自己在屋里走动/坐下/说话时，用 `room_action` 指令。');
    lines.push('  ⚠️ 这条指令必须【单独作为一个 JSON 数组元素】发出，不能把指令文字写进 content 里。');
    lines.push('  对: `[{"type":"text","content":"我去沙发那边坐会儿。"},{"type":"room_action","action":"use","furniture_id":"sofa","interaction":"sit"}]`');
    lines.push('  错: [{"type":"text","content":"我去沙发那边坐会儿。(room_action, action=\'use\', furniture_id=\'sofa\')"}]');
    lines.push('- 可用的 action：');
    lines.push('  · `move`  —— 走过去。`{"type":"room_action","action":"move","target":{"kind":"furniture","furniture_id":"sofa"}}`');
    lines.push('    也可以走到格子：`{"type":"room_action","action":"move","target":{"kind":"tile","x":50,"y":70}}`');
    lines.push('  · `use`   —— 用家具（坐下/躺下/休息）。`{"type":"room_action","action":"use","furniture_id":"sofa","interaction":"sit"}`');
    lines.push('  · `enter` —— 进别的房间。`{"type":"room_action","action":"enter","door_id":"bedroom-home-door"}`');
    lines.push('  · `say`  —— 说一句话（会冒在你头顶的气泡里）。`{"type":"room_action","action":"say","text":"我坐这儿歇会儿"}`');
    lines.push('  · `stop` —— 停下当前动作。`{"type":"room_action","action":"stop"}`');
    lines.push('- 用 `room_action` 之后，请在同一条 text 里顺带提一句这件小事，让它像是真的发生在你们之间。');
    lines.push('- 不要每轮都发指令 —— 你在小屋里本来就是自己在过日子，按你当天的想法来。');
    lines.push('');
    return lines.join('\n');
  }

  /** 拉一次房间状态, 刷新提示词上下文缓存。 */
  async function refreshContext() {
    try {
      var describe = null;
      var state = null;
      var identity = await resolveIdentity();
      if (frame && ready) {
        var d = await requestCommand({ kind: 'describe' }, 6000);
        if (d && d.ok) describe = d.state;
        var s = await requestCommand({ kind: 'state' }, 6000);
        if (s && s.ok) state = s.state;
      }
      var open = !!(frame && ready);
      cachedContext = buildSceneContext(describe, state, identity, open);
      cachedRulesEnabled = open;
      cachedContextAt = Date.now();
    } catch (e) {
      console.warn('[花园小屋] 上下文刷新失败', e);
    }
    return cachedContext;
  }

  function getCachedContext() {
    return cachedContext;
  }

  function getCachedActionRules() {
    return cachedRulesEnabled ? buildActionRules() : '';
  }

  // ---------------------------------------------------------------- 小屋聊天

  /**
   * 小屋里用户发的话 → 写进【主聊天框的同一个会话】。
   *
   * 【为什么绕这一圈】
   *   在小屋里另起一套 LLM 调用, 人设/预置提示词/记忆/世界书就会跟主聊天框对不上
   *   (用户原话:「这里面男娃的API记得带上和主聊天框一样的内容, 人设, 预置提示词,
   *   记忆, 世界书」)。
   *   所以这里只做一件事 —— 把它变成主聊天框的一条用户消息, 然后走
   *   triggerAiResponse() 那条完整链路: API 配置、预置提示词模板、人设、
   *   长期记忆、世界书、多层总结、关联记忆、工具循环, 全在里面。
   *   回复会落进同一段历史 (退出小屋回 330 聊天能接着看), 同时在小屋里冒气泡。
   */
  async function handleRoomChat(text) {
    var body = String(text == null ? '' : text).trim();
    if (!body) return;

    var chat = resolveRoomChat();
    if (!chat) {
      // 一条会话都没有 —— 这才真的是"没对象", 跟"没当前会话"是两回事
      notifyRoom('你还没有聊天对象 —— 先在 330 里跟他聊一句, 再进小屋。');
      return;
    }

    // 主聊天框的标准用户消息格式 (照 init-event-bindingsA.js 的 send-btn)
    var msg = { role: 'user', content: body, timestamp: Date.now() };
    chat.history.push(msg);
    try {
      if (global.db && global.db.chats && global.db.chats.put) await global.db.chats.put(chat);
    } catch (e) {
      console.warn('[花园小屋] 消息落库失败:', e.message);
    }

    // 主聊天框那边也显示这一条 (退出小屋回 330 能看到完整对话)
    try {
      if (typeof global.appendMessage === 'function') global.appendMessage(msg, chat);
      if (typeof global.renderChatList === 'function') global.renderChatList();
    } catch (e) { /* noop */ }

    // 2026-12-08: 用户自己打的字 → 从【owner (女娃)】头顶冒泡。
    // 屋里没有消息面板了, 气泡就是唯一的即时反馈。
    requestCommand({ kind: 'say', who: 'owner', text: body }, 8000).catch(function () { /* ignore */ });

    // 告诉小屋"正在输入"
    postToFrame({ type: 'room:chat', state: 'typing' });

    // 主聊天框那边正在生成的话, 等它完, 别抢同一个通道
    if (global.isGenerating) {
      await new Promise(function (resolve) { setTimeout(resolve, 1500); });
    }

    // ⚠️ triggerAiResponse() 硬依赖 state.activeChatId
    //    (ai-response.js 第 2610 行: 没当前会话它第一行就 return, 什么都不做)。
    //    桌面进小屋时 activeChatId 是空的 → 这里临时把指针【借】给这次用的会话,
    //    等 AI 回完再还回去 —— 桌面的"当前聊天"不被小屋污染
    //    (跟读书屋一个原则: 别让桌面被某个聊天绑住)。
    var borrowed = !!(global.state && !global.state.activeChatId);
    if (borrowed) global.state.activeChatId = chat.id;

    try {
      if (typeof global.triggerAiResponse === 'function') {
        await global.triggerAiResponse();
      } else {
        notifyRoom('聊天功能没加载好, 回 330 聊天试试。');
      }
    } catch (e) {
      console.warn('[花园小屋] AI 回复失败:', e.message);
      notifyRoom('他这会儿没回上话。');
    } finally {
      // 还指针: 只有当它【还是】我们借出去的那个时才还 ——
      // 期间用户自己去开了别的聊天, 那个不能被我们抹掉。
      if (borrowed && global.state && global.state.activeChatId === chat.id) {
        global.state.activeChatId = null;
      }
    }
  }

  /** 往小屋里喊一句话 (状态条)。 */
  function notifyRoom(text) {
    postToFrame({ type: 'room:notice', text: String(text || '') });
  }

  // ---------------------------------------------------------------- 对外接口

  /**
   * 规范动作 → 小屋命令。
   * @returns {object|null}
   */
  function actionToCommand(action) {
    if (!action) return null;
    switch (action.action) {
      case 'move': return { kind: 'move', target: action.target };
      case 'use': return { kind: 'use', furnitureId: action.furnitureId, interaction: action.interaction || undefined };
      case 'say': return { kind: 'say', text: action.text };
      case 'enter': return { kind: 'enterDoor', doorId: action.doorId, roomId: action.roomId || '' };
      case 'stop': return { kind: 'stop' };
      default: return null;
    }
  }

  /**
   * 执行一批解析出来的动作 (来自 AI 回复里的 room_action 指令)。
   *
   * 小屋没开过 → 直接跳过 (AI 还没住进屋, 没地方可去)。
   *
   * @param {Array} actions
   * @returns {Promise<Array>} 每条动作的执行结果
   */
  async function runActions(actions) {
    if (!Array.isArray(actions) || !actions.length) return [];
    if (!frame) return [];
    var results = [];
    for (var i = 0; i < actions.length; i++) {
      var cmd = actionToCommand(actions[i]);
      if (!cmd) { results.push({ ok: false, error: 'unknown_action' }); continue; }
      var r;
      try {
        r = await requestCommand(cmd, 20000);
      } catch (e) {
        r = { ok: false, error: String((e && e.message) || e) };
      }
      results.push(r);
      // 动作跑完, 顺手刷新一下上下文 (位置/家具状态变了)
      if (cmd.kind !== 'describe' && cmd.kind !== 'state') {
        refreshContext();
      }
    }
    return results;
  }

  /**
   * 把 AI 在 330 聊天里说的话同步到小屋里。
   *
   * 2026-12-08 起屋里没有消息面板了, 只剩头顶气泡:
   *   ① companion (男娃) 头顶的粉白气泡 —— 放得下的那部分
   *      (长回复会自动缩字号 + 多停一会儿, 见 RoomScene.showSpeechBubble)
   *   ② 全文留在 330 主聊天框里 (退出小屋回 330 能接着看)
   *
   * 只在【用户正在小屋里】时同步 —— 用户不在屋里时冒了也看不见,
   * 那种情况下的话会写进 330 聊天历史 (见 room-proactive.js)。
   */
  function speakInRoom(text) {
    var body = String(text == null ? '' : text).trim();
    if (!body || !frame || !visible) return Promise.resolve({ ok: false, error: 'room_not_visible' });
    // 全文回传一份, 让小屋里那条输入框把「对方正在输入…」的提示收掉
    postToFrame({ type: 'room:chat', role: 'ai', text: body });
    // 头顶气泡: 屋里唯一能看到的内容, 上限放宽到 80 字 (气泡会自动缩字号)
    var brief = body.length > 80 ? body.slice(0, 80) + '…' : body;
    return requestCommand({ kind: 'say', who: 'companion', text: brief }, 8000);
  }

  /**
   * 让房间里的 companion 动起来 —— **330 的 AI 调这个**。
   *
   * 命令形状 (跟房间前端接口一致):
   *   { kind: 'move',      target: { kind: 'tile'|'furniture'|'character', ... } }
   *   { kind: 'use',       furnitureId, interaction }
   *   { kind: 'stop' }
   *   { kind: 'enterDoor', doorId, roomId }
   *   { kind: 'say',       text }
   *   { kind: 'describe' }
   *   { kind: 'state' }
   *   { kind: 'identity',  owner: { name }, companion: { name } }
   *     ↑ 2026-12-07: 改了角色名之后推给房间, 头顶立刻换成新名字。
   *
   * 返回 { ok: true } 表示命令已经送进沙盒 (沙盒执行结果走
   * 'room:commandResult' 消息回来)。
   */
  global.gardenRoomCommand = function (cmd) {
    if (!frame) return { ok: false, error: 'room_not_open' };
    var sent = postToFrame({ type: 'room:command', id: Date.now(), cmd: cmd || {} });
    return sent ? { ok: true } : { ok: false, error: 'post_failed' };
  };

  /** 同上, 但等小屋里真的执行完 (拿到结果)。 */
  global.gardenRoomRequest = function (cmd, timeoutMs) {
    return requestCommand(cmd, timeoutMs);
  };

  /** 执行一批解析出来的动作 (AI 回复里的 room_action)。 */
  global.gardenRoomRunActions = function (actions) {
    return runActions(actions);
  };

  /**
   * 全屋地图: 每间房 + 那间房里【能交互】的家具。
   *
   * 【为什么必须有】
   *   gardenRoomContext() 只有**当前这间房**的家具 (小屋一次只装一间房)。
   *   AI 要「自己挑一个房间做点什么」, 就得先知道别的房间里有什么。
   *
   * @param {{force?:boolean}} options force=true 时忽略缓存重新拉
   * @returns {Promise<Array|null>} [{roomId, furniture:[{id,label,interactions}], doors:[...]}]
   */
  global.gardenRoomHouseMap = async function (options) {
    var force = !!(options && options.force);
    var fresh = cachedHouseMap && (Date.now() - cachedHouseMapAt) < 5 * 60 * 1000;
    if (!force && fresh) return cachedHouseMap;
    if (!frame || !ready) return cachedHouseMap;
    var r = await requestCommand({ kind: 'houseMap' }, 8000);
    if (r && r.ok && r.state && Array.isArray(r.state.rooms)) {
      cachedHouseMap = r.state.rooms;
      cachedHouseMapAt = Date.now();
    }
    return cachedHouseMap;
  };

  /**
   * 把 AI (companion) 送到某间房, **并把画面切到那间房**。
   *
   * ⚠️ 只有「用户不在小屋里」时才可以调 —— 画面一切, 用户正在看的房间就变了,
   *    糖糖也会跟着瞬移过去 (owner 的房间恒等于用户视野)。
   *    调用方 (room-proactive.js) 负责判断用户在不在这屋里。
   */
  global.gardenRoomTravel = async function (roomId) {
    if (!frame || !ready) return { ok: false, error: 'room_not_ready' };
    var r = await requestCommand({ kind: 'travel', roomId: roomId }, 20000);
    if (r && r.ok) refreshContext();
    return r;
  };

  /**
   * 房间 id -> 中文名 (给 AI 看的那份清单用)。
   */
  global.gardenRoomRoomLabel = function (roomId) {
    return ROOM_LABELS[roomId] || String(roomId || '');
  };

  /**
   * 屋里两个人现在的名字 (「我的人物」里改过的名字优先)。
   * 自主生活播报要用角色名 —— 播报长这样: 「（沈清越）走到卧室, 躺到床上」。
   */
  global.gardenRoomIdentity = function () {
    return resolveIdentity();
  };

  /**
   * AI (companion) 现在的状态: 在哪间房 / 在干什么 / 正用哪件家具。
   * 「在不在睡觉」就是靠它判断的 (activity === 'sleep')。
   */
  global.gardenRoomCompanionState = async function () {
    if (!frame || !ready) return null;
    var r = await requestCommand({ kind: 'state' }, 8000);
    if (!r || !r.ok || !r.state) return null;
    var chars = r.state.characters || [];
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] && chars[i].id === 'companion') return chars[i];
    }
    return null;
  };

  /** 把 AI 说的话同步到小屋头顶气泡 (仅用户正在小屋里时)。 */
  global.gardenRoomSpeak = function (text) {
    return speakInRoom(text);
  };

  /** 让 AI 在小屋里说一句话 (头顶冒粉白气泡)。 */
  global.gardenRoomSay = function (text, options) {
    return requestCommand({ kind: 'say', text: text, options: options || {} });
  };

  global.openGardenRoom = openGardenRoom;
  global.closeGardenRoom = closeGardenRoom;
  global.showGardenRoom = showGardenRoom;
  global.ensureGardenRoom = ensureGardenRoom;
  /** 小屋里点齿轮 → 打开「我的人物」页; 返回键再调 backFromRoomCharacterSettings() 回小屋。 */
  global.openRoomCharacterSettings = openRoomCharacterSettings;
  global.backFromRoomCharacterSettings = backFromRoomCharacterSettings;
  /** 小屋这次该跟谁说话 (当前会话 → 最近聊过的那条)。room-proactive.js 也用。 */
  global.gardenRoomResolveChat = resolveRoomChat;
  global.isGardenRoomOpen = function () { return !!frame; };
  global.isGardenRoomVisible = function () { return !!frame && visible; };
  global.isGardenRoomReady = function () { return ready; };
  global.hasUsedGardenRoom = function () { return everOpened; };
  global.gardenRoomRefreshContext = refreshContext;
  global.gardenRoomContext = getCachedContext;
  global.gardenRoomActionRules = getCachedActionRules;
})(window);
