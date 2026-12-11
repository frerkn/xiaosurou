// ============================================================================
// room-character-ui.js — 「我的人物」设置页 (2026-12-07)
// ============================================================================
//
// 【这一页干什么】
//   让别的玩家 (以及你自己) 上传自己的人物图, 不用打包、不用起文件名:
//     · 清单是现成的 —— 21 个格子, 每个格子写清楚「这是哪张、要多大」
//     · 点一个格子 → 选图 → 自动缩放到规定画布 + 压缩 → 立刻看到缩略图
//     · 不想一张张点 → 「批量填充空位」: 一次多选, 按选中的顺序填进还没上传的格子
//     · 角色名填在这里, 小屋里头顶显示的就是它 (AI 端称呼同步走这条)
//
// 【存哪】
//   独立 IndexedDB RoomCharacterDB (见 room-character-store.js)。
//   小屋跟宿主同源, 所以小屋能直接读到这些图 —— 不用传 blob、不用传 URL。
//
// 【角色名从哪来】
//   默认值取 330 现有的东西:
//     · 「我」    → 这个会话里你用的昵称 (chat.settings.myNickname)
//     · 「AI 角色」→ 当前会话的角色名 (chat.name)
//   所以你在设置页改完名字, 小屋里头顶显示的、还有 AI 那边叫你的, 是同一个名字。
// ============================================================================

(function (global) {
  'use strict';

  var Spec = global.RoomCharacterSpec;
  var Store = global.RoomCharacterStore;

  var S = {
    pack: null,
    slots: null,          // { roles: [...] }
    role: 'owner',
    custom: new Set(),    // 用户换过的贴图路径
    pendingPath: '',      // 单张上传: 当前要填的格子
    thumbs: [],           // 缩略图 objectURL, 换页时统一 revoke
    identity: { ownerName: '', companionName: '' },  // IndexedDB 里存着的两个名字
  };

  // ---------------------------------------------------------------- 宿主取名

  function hostState() {
    try { return global.state || null; } catch (e) { return null; }
  }

  function activeChat() {
    var st = hostState();
    if (!st || !st.chats) return null;
    return st.chats[st.activeChatId] || null;
  }

  function defaultOwnerName() {
    var chat = activeChat();
    if (chat && chat.settings && chat.settings.myNickname) return String(chat.settings.myNickname);
    var st = hostState();
    if (st && st.qzoneSettings && st.qzoneSettings.nickname) return String(st.qzoneSettings.nickname);
    return '我';
  }

  function defaultCompanionName() {
    var chat = activeChat();
    if (chat && chat.name) return String(chat.name);
    return 'AI';
  }

  // ---------------------------------------------------------------- 小工具

  function el(id) { return document.getElementById(id); }

  function revokeThumbs() {
    S.thumbs.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* ignore */ } });
    S.thumbs = [];
  }

  function toast(text, isError) {
    var box = el('room-char-toast');
    if (!box) return;
    box.textContent = text;
    box.className = 'room-char-toast visible' + (isError ? ' error' : '');
    clearTimeout(box._timer);
    box._timer = setTimeout(function () { box.className = 'room-char-toast'; }, 2600);
  }

  function roleOf(id) {
    var roles = (S.slots && S.slots.roles) || [];
    for (var i = 0; i < roles.length; i++) {
      if (roles[i].id === id) return roles[i];
    }
    return null;
  }

  // ---------------------------------------------------------------- 渲染

  function renderTabs() {
    var roles = (S.slots && S.slots.roles) || [];
    var wrap = el('room-char-tabs');
    if (!wrap) return;
    wrap.innerHTML = '';
    roles.forEach(function (role) {
      var btn = document.createElement('button');
      btn.className = 'settings-mini-btn room-char-tab' + (role.id === S.role ? ' active' : '');
      btn.textContent = role.label;
      btn.setAttribute('data-role', role.id);
      btn.addEventListener('click', function () {
        if (S.role === role.id) return;
        S.role = role.id;
        render();
      });
      wrap.appendChild(btn);
    });
  }

  /** 已存的那个角色的名字 (IndexedDB 里那份)。 */
  function savedName() {
    var identity = S.identity || {};
    return S.role === 'owner' ? (identity.ownerName || '') : (identity.companionName || '');
  }

  function renderName() {
    var role = roleOf(S.role);
    var input = el('room-char-name-input');
    if (!role || !input) return;
    // 「双人」页签没有名字可填 —— 整块 (label + 输入框 + 保存) 藏起来
    var block = input.closest ? input.closest('.settings-item') : null;
    if (block) block.style.display = S.role === 'duo' ? 'none' : '';
    if (S.role === 'duo') return;
    if (document.activeElement !== input) {
      // ⚠️ 填的是【存过的名字】, 不是角色包里的种子名。
      //    以前这里填 role.displayName —— 那是角色包的种子值 ("Companion" / "糖糖")。
      //    用户改完名字切到另一个页签, 输入框又被种子值盖回去, 看着就像"存不住"。
      input.value = savedName();
      input.placeholder = S.role === 'owner' ? defaultOwnerName() : defaultCompanionName();
    }
  }

  function renderGrid() {
    var role = roleOf(S.role);
    var grid = el('room-char-grid');
    if (!role || !grid) return;
    grid.innerHTML = '';

    role.slots.forEach(function (slot) {
      var cell = document.createElement('button');
      cell.className = 'room-char-cell' + (S.custom.has(slot.path) ? ' custom' : '');
      cell.setAttribute('type', 'button');

      var thumb = document.createElement('div');
      thumb.className = 'room-char-thumb';
      var img = document.createElement('img');
      img.alt = slot.label;
      if (S.custom.has(slot.path)) {
        // 自定义图: 从本地库拿 blob → objectURL
        Store.getFrame(slot.path).then(function (rec) {
          if (!rec || !rec.blob) return;
          var url = URL.createObjectURL(rec.blob);
          S.thumbs.push(url);
          img.src = url;
          img.dataset.custom = '1';
        });
      } else {
        // 内置那张图: 角色包里的路径是相对沙盒根的, 宿主页要补上 room-sandbox/ 这一层
        img.src = (Spec.SANDBOX_ROOT || 'room-sandbox/') + slot.path;
        img.loading = 'lazy';
      }
      thumb.appendChild(img);

      var name = document.createElement('div');
      name.className = 'room-char-name';
      name.textContent = slot.label;

      var meta = document.createElement('div');
      meta.className = 'room-char-meta';
      meta.textContent = slot.target ? (slot.target[0] + '×' + slot.target[1]) : '原图';
      if (slot.raw) {
        // 双人图: 要跟内置那张【一样大】, 读一次内置图的真实尺寸写在这儿
        meta.textContent = '量尺寸…';
        ensureDuoSize(slot).then(function (size) {
          if (!size) { meta.textContent = '尺寸读不到'; return; }
          meta.textContent = size.width + '×' + size.height
            + (slot.sprite ? (' · ' + slot.sprite.frameCount + ' 帧, 每帧 '
              + slot.sprite.frameWidth + '×' + slot.sprite.frameHeight) : '');
        });
      }

      cell.appendChild(thumb);
      cell.appendChild(name);
      cell.appendChild(meta);
      cell.addEventListener('click', function () {
        S.pendingPath = slot.path;
        el('room-char-file-input').click();
      });
      grid.appendChild(cell);
    });
  }

  function renderSummary() {
    var role = roleOf(S.role);
    var hint = el('room-char-hint');
    if (!role || !hint) return;
    var total = role.slots.length;
    var done = role.slots.filter(function (s) { return S.custom.has(s.path); }).length;
    if (S.role === 'duo') {
      hint.textContent = '共 ' + total + ' 张双人图, 已替换 ' + done + ' 张。'
        + '两个人同时用一件家具时换的就是这几张。'
        + '⚠️ 不缩放不压缩 —— 必须和内置那张【一样大】, 自己压缩好再传; 要透明底 PNG / WebP。';
      return;
    }
    hint.textContent = '共 ' + total + ' 张, 已替换 ' + done + ' 张。没上传的用内置那套。'
      + '走路是每个方向 3 帧, 共 4 个方向。';
  }

  // ---------------------------------------------------------------- AI 自主生活开关 (2026-12-10)

  /**
   * 小屋「AI 自主生活」开关。
   * 【用户 2026-12-10】「这个花园小屋的后台巡视最好在设置里加个开关,
   *   万一有的时候或者有的用户不想玩这个, 得允许把自动巡视关掉」
   * 存的是全局设置 gardenRoomAutonomyEnabled —— room-proactive.js 每轮巡视都先查它。
   * 没存过 = 开 (跟 getConfig() 里 `!== false` 一致)。
   */
  function renderAutonomyToggle() {
    var box = el('garden-room-autonomy-toggle');
    if (!box) return;
    var st = hostState();
    var settings = (st && st.globalSettings) || {};
    box.checked = settings.gardenRoomAutonomyEnabled !== false;
  }

  async function handleAutonomyToggle(event) {
    var on = !!event.target.checked;
    try {
      var st = hostState();
      if (!st) throw new Error('宿主状态还没加载');
      if (!st.globalSettings) st.globalSettings = {};
      st.globalSettings.gardenRoomAutonomyEnabled = on;
      if (global.db && global.db.globalSettings) {
        await global.db.globalSettings.put(st.globalSettings);
      }
      // 立刻生效: 关掉就把定时器停掉;
      // 打开要重新 start() —— App 启动时如果是关的, room-proactive.js 压根没起定时器,
      // 光改设置的话得等下次打开 App 才会动。
      var RP = global.RoomProactive;
      if (RP) {
        if (on) { if (typeof RP.start === 'function') RP.start(); }
        else if (typeof RP.stop === 'function') RP.stop();
      }
      toast(on ? 'AI 自主生活已打开' : 'AI 自主生活已关闭');
    } catch (error) {
      console.error('[room-char] 存自主生活开关失败', error);
      toast('保存失败: ' + (error.message || error), true);
      renderAutonomyToggle();   // 存失败就把开关拨回去, 别让它看着像成功了
    }
  }

  // ---------------------------------------------------------------- 「给 AI 看画面」开关 (2026-12-11)

  /**
   * 小屋「给 AI 看画面」开关。
   * 【用户 2026-12-11】「我其实是想让他自己看到图…但怕其他API句句都发图贵」
   * 存的是全局设置 gardenRoomVisionEnabled —— room-host.js 的 visionEnabled() 读它,
   * ai-response.js 发图前先问一句。没存过 = 开。
   */
  function renderVisionToggle() {
    var box = el('garden-room-vision-toggle');
    if (!box) return;
    var st = hostState();
    var settings = (st && st.globalSettings) || {};
    box.checked = settings.gardenRoomVisionEnabled !== false;
  }

  async function handleVisionToggle(event) {
    var on = !!event.target.checked;
    try {
      var st = hostState();
      if (!st) throw new Error('宿主状态还没加载');
      if (!st.globalSettings) st.globalSettings = {};
      st.globalSettings.gardenRoomVisionEnabled = on;
      if (global.db && global.db.globalSettings) {
        await global.db.globalSettings.put(st.globalSettings);
      }
      toast(on ? 'AI 能看到屋里的画面了' : 'AI 看不到屋里的画面了');
    } catch (error) {
      console.error('[room-char] 存画面开关失败', error);
      toast('保存失败: ' + (error.message || error), true);
      renderVisionToggle();
    }
  }

  function render() {
    revokeThumbs();
    renderTabs();
    renderName();
    renderGrid();
    renderSummary();
    renderAutonomyToggle();
    renderVisionToggle();
  }

  /**
   * 双人图要跟内置那张【同尺寸】—— 读一次内置图的真实尺寸, 缓存进 slot。
   * (action-pack.json 的 transform.scale / 帧尺寸都是按内置图像素算的, 尺寸一变全错)
   */
  function ensureDuoSize(slot) {
    if (slot.builtinSize) return Promise.resolve(slot.builtinSize);
    if (slot._sizePromise) return slot._sizePromise;
    slot._sizePromise = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        slot.builtinSize = { width: img.naturalWidth, height: img.naturalHeight };
        resolve(slot.builtinSize);
      };
      img.onerror = function () { resolve(null); };
      img.src = (Spec.SANDBOX_ROOT || 'room-sandbox/') + slot.path;
    });
    return slot._sizePromise;
  }

  /**
   * 双人图: 【原样存】, 不缩放不压缩。尺寸必须跟内置那张一模一样, 不对就拒收。
   * 用户原话 (2026-12-11): 「上传的时候压缩不行吗? 那就要求用户自己压缩」。
   */
  async function saveDuoFrame(slot, file) {
    var need = await ensureDuoSize(slot);
    var got = await Store.readImageSize(file);
    if (need && (got.width !== need.width || got.height !== need.height)) {
      throw new Error('双人图必须和内置那张一样大: 要 ' + need.width + '×' + need.height
        + ', 你这张是 ' + got.width + '×' + got.height + ' —— 自己压缩好再传');
    }
    await Store.saveFrame(slot.path, file, { width: got.width, height: got.height, raw: true });
    return got;
  }

  // ---------------------------------------------------------------- 动作

  async function handleSingleFile(event) {
    var file = event.target.files && event.target.files[0];
    var path = S.pendingPath;
    event.target.value = null;
    if (!file || !path) return;
    try {
      var slot = findSlot(path);
      if (slot && slot.raw) {
        var got = await saveDuoFrame(slot, file);
        S.custom = await Store.listFramePaths();
        render();
        toast('已替换「' + slot.label + '」· ' + got.width + '×' + got.height + '（原样存, 没压缩）');
        return;
      }
      var result = await Store.compress(file, slot ? slot.target : null);
      await Store.saveFrame(path, result.blob, { width: result.width, height: result.height });
      S.custom = await Store.listFramePaths();
      render();
      toast('已替换「' + (slot ? slot.label : '这张') + '」· 压到 '
        + result.width + '×' + result.height + ', 省了 ' + result.savedKB + 'KB');
    } catch (error) {
      console.error('[room-char] 上传失败', error);
      toast(error.message || '上传失败', true);
    }
  }

  function findSlot(path) {
    var roles = (S.slots && S.slots.roles) || [];
    for (var i = 0; i < roles.length; i++) {
      var list = roles[i].slots;
      for (var j = 0; j < list.length; j++) {
        if (list[j].path === path) return list[j];
      }
    }
    return null;
  }

  async function handleBatchFiles(event) {
    var files = Array.prototype.slice.call(event.target.files || []);
    event.target.value = null;
    if (!files.length) return;
    var role = roleOf(S.role);
    if (!role) return;
    // 只填还没上传过的格子, 按清单顺序
    var empties = role.slots.filter(function (s) { return !S.custom.has(s.path); });
    var count = Math.min(empties.length, files.length);
    if (!count) { toast('这个角色的格子都满了', true); return; }
    try {
      for (var i = 0; i < count; i++) {
        var slot = empties[i];
        if (slot.raw) { await saveDuoFrame(slot, files[i]); continue; }
        var result = await Store.compress(files[i], slot.target);
        await Store.saveFrame(slot.path, result.blob, { width: result.width, height: result.height });
      }
      S.custom = await Store.listFramePaths();
      render();
      toast('已填 ' + count + ' 张'
        + (files.length > count ? '（还有 ' + (files.length - count) + ' 张没地方放）' : ''));
    } catch (error) {
      console.error('[room-char] 批量上传失败', error);
      toast(error.message || '批量上传失败', true);
    }
  }

  async function handleReset() {
    var role = roleOf(S.role);
    if (!role) return;
    var paths = role.slots.map(function (s) { return s.path; });
    try {
      await Store.deleteFrames(paths);
      S.custom = await Store.listFramePaths();
      render();
      toast('「' + role.label + '」已恢复内置素材');
    } catch (error) {
      console.error('[room-char] 恢复失败', error);
      toast(error.message || '恢复失败', true);
    }
  }

  /**
   * 存名字: 写进 IndexedDB, 再推给开着的小屋 (头顶名立刻变)。
   *
   * @param {HTMLInputElement} input 输入框
   * @param {boolean} notify 是否弹提示 (点【保存】才弹, 失焦自动存不打扰)
   */
  async function saveName(input, notify) {
    if (!input) return;
    var value = String(input.value || '').trim();
    var identity = await Store.getIdentity();
    if (S.role === 'owner') identity.ownerName = value;
    else identity.companionName = value;
    await Store.setIdentity(identity);
    S.identity = identity;
    // 立刻同步到小屋 (如果开着)
    if (global.gardenRoomCommand) {
      try {
        global.gardenRoomCommand({
          kind: 'identity',
          owner: { name: identity.ownerName },
          companion: { name: identity.companionName },
        });
      } catch (e) { /* 小屋没开就算了 */ }
    }
    if (notify) toast('名字已保存');
  }

  /** 失焦自动存一份 (不弹提示, 免得每切一次页签都吵一下)。 */
  async function handleNameChange(event) {
    try {
      await saveName(event.target, false);
    } catch (error) {
      console.error('[room-char] 存名字失败', error);
    }
  }

  /** 点【保存】按钮 → 存 + 明确告诉用户存好了。 */
  async function handleNameSave() {
    var input = el('room-char-name-input');
    try {
      await saveName(input, true);
    } catch (error) {
      console.error('[room-char] 存名字失败', error);
      toast('存名字失败: ' + (error.message || error), true);
    }
  }

  // ---------------------------------------------------------------- 入口

  async function open() {
    try {
      if (!S.pack) {
        S.pack = await Spec.loadPack();
        var actionPack = null;
        try {
          actionPack = Spec.loadActionPack ? await Spec.loadActionPack() : null;
        } catch (e) {
          // 双人图清单读不到不该让整页崩 —— 只是这一页不显示「双人」页签
          console.warn('[room-char] 双人图清单读取失败', e);
          toast('双人图清单读取失败: ' + (e.message || e), true);
        }
        S.actionPack = actionPack;
        S.slots = Spec.buildSlots(S.pack, actionPack);
      }
      S.custom = await Store.listFramePaths();
      var identity = await Store.getIdentity();
      // 首次进来: 用宿主的名字把默认值填上 (只在还没自定义过的情况下)
      if (!identity.ownerName) identity.ownerName = defaultOwnerName();
      if (!identity.companionName) identity.companionName = defaultCompanionName();
      await Store.setIdentity(identity);
      S.identity = identity;
      render();
    } catch (error) {
      console.error('[room-char] 打开失败', error);
      toast('读取角色包失败: ' + (error.message || error), true);
    }
  }

  /**
   * 包一层 showScreen: 谁把界面切到「我的人物」这一页, 就顺手把清单拉出来渲染。
   * (不然只能靠入口按钮的 onclick 触发, 以后从别的入口进来就空了。)
   */
  function wrapShowScreen() {
    var orig = global.showScreen;
    if (typeof orig !== 'function' || orig._roomCharWrapped) return;
    var wrapped = function (id) {
      var result = orig.apply(this, arguments);
      if (id === 'room-character-screen') {
        try { open(); } catch (e) { console.error('[room-char] 渲染失败', e); }
      }
      return result;
    };
    wrapped._roomCharWrapped = true;
    global.showScreen = wrapped;
  }

  function bind() {
    wrapShowScreen();
    var single = el('room-char-file-input');
    if (single && !single._bound) {
      single._bound = true;
      single.addEventListener('change', handleSingleFile);
    }    var batch = el('room-char-batch-input');
    if (batch && !batch._bound) {
      batch._bound = true;
      batch.addEventListener('change', handleBatchFiles);
    }
    var batchBtn = el('room-char-batch-btn');
    if (batchBtn && !batchBtn._bound) {
      batchBtn._bound = true;
      batchBtn.addEventListener('click', function () { el('room-char-batch-input').click(); });
    }
    var resetBtn = el('room-char-reset-btn');
    if (resetBtn && !resetBtn._bound) {
      resetBtn._bound = true;
      resetBtn.addEventListener('click', handleReset);
    }
    var nameInput = el('room-char-name-input');
    if (nameInput && !nameInput._bound) {
      nameInput._bound = true;
      nameInput.addEventListener('change', handleNameChange);
    }
    // 【保存】按钮 (2026-12-09): 用户原话「我人物图片上传页连个保存都没有」。
    var nameSaveBtn = el('room-char-name-save-btn');
    if (nameSaveBtn && !nameSaveBtn._bound) {
      nameSaveBtn._bound = true;
      nameSaveBtn.addEventListener('click', handleNameSave);
    }
    // AI 自主生活开关 (2026-12-10)
    var autonomyToggle = el('garden-room-autonomy-toggle');
    if (autonomyToggle && !autonomyToggle._bound) {
      autonomyToggle._bound = true;
      autonomyToggle.addEventListener('change', handleAutonomyToggle);
    }
    // 「给 AI 看画面」开关 (2026-12-11)
    var visionToggle = el('garden-room-vision-toggle');
    if (visionToggle && !visionToggle._bound) {
      visionToggle._bound = true;
      visionToggle.addEventListener('change', handleVisionToggle);
    }
    // 先回显一次: 这一页还没打开过也要显示对 (默认是开的, 别让它看着像关的)
    renderAutonomyToggle();
    renderVisionToggle();
  }

  function ensureBound() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bind);
    } else {
      bind();
    }
  }

  global.RoomCharacterUI = {
    open: open,
    bind: ensureBound,
  };

  // 自初始化: 包一层 showScreen, 谁切到「我的人物」这一页就自动把清单渲染出来。
  // (不这么做的话, 只有手点那个入口按钮才会渲染 —— 从别处进来就是空白页。)
  ensureBound();
})(window);
