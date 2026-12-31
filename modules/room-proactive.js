// ============================================================
// modules/room-proactive.js
// 花园小屋 · AI 自主生活巡视 (2026-12-07)
//
// 【用户原话】
//   「我希望PWA活着的时候AI能自己在里面生活,所以想做一个轮询,
//    330反正有轮询现成的,用户不在小屋里的时候,AI每10分钟轮询一次,
//    自主决定在屋里做什么」
//
// 【跟现有巡视的关系】
//   骨架照 modules/in-app-proactive-patrol.js (应用内主动消息巡视):
//     setInterval → 问 LLM 要干什么 → 执行
//   区别: 它决定的是「要不要发消息」, 这里决定的是「在屋里做什么」。
//
// 【两种场景】
//   ① 用户在小屋里  → AI 自主行动, 说的话冒在头顶气泡里 (用户直接看见)
//   ② 用户不在小屋里 → AI 自主行动, 说的话写进 330 聊天历史
//      (用户下次回 330 能看见「你不在的时候我去阳台站了会儿」)
//
// 【前提】
//   - 用户得先开过一次花园小屋 (hasUsedGardenRoom), 否则不懒加载一个
//     白跑的 Phaser 耗电。
//   - PWA 被 iOS 强杀 → setInterval 就停 → AI 停止生活。
//     这跟现有巡视是同一个命 (in-app-proactive-patrol.js 注释里也写了)。
//
// 【2026-12-08 调整: API 走【后台活动槽位】, 不是主 API】
//   用户原话:「每十分钟一次巡视, 每次都调主API遭不住,
//    先只给和用户聊天的时候调主API, 后台自主巡视的时候调后台活动API算了」
//   → 本模块只管「后台自主巡视」, 一律 resolveApiSlotConfig('background'),
//     不再碰主 API。写法照 modules/pet-speech.js (宠物屋说话也是走这个槽位)。
//   → ⚠️ 只换【API】, 上下文一个字没少 (用户补充:
//     「巡视也给全套, 我只是换API, 不是要精简内容」)
//     —— 还是 buildProactiveContext 那套完整的:
//     人设 / 预置提示词 / 记忆 / 世界书 / 多层总结 / 关联记忆 / 亲属卡 / 表情包 / 历史。
//   → 用户在小屋里打字聊天走的是 330 主聊天框那条链路 (triggerAiResponse) → 主 API,
//     那边的上下文也一样一个字没少。
// ============================================================

(function () {
  'use strict';

  // 2026-12-31: 恢复 10 分钟节奏 (用户: 巡视每 10 分钟一次, 5 分钟一次太费额度)
  const DEFAULT_INTERVAL_MIN = 10;
  const DEFAULT_MIN_IDLE_MIN = 3;
  // 2026-12-31: 用户 10 分钟不说话才开始巡视
  const DEFAULT_CHAT_PAUSE_MIN = 10;
  const DEFAULT_SLEEP_START_HOUR = 23;
  const DEFAULT_SLEEP_END_HOUR = 8;

  let intervalId = null;
  let running = false;
  let lastActionAt = 0;
  /** 启动后延迟跑一次的定时器 (PWA 激活即跑一次) */
  let activationTimer = null;
  /** 停聊补跑的一次性定时器 (最后一条真实对话 + chatPauseMin 到点就跑) */
  let chatResumeTimer = null;
  /** 上一轮巡视实际用的 API (给日志看) */
  let lastApiInfo = null;

  /**
   * 2026-12-30: 防重复 + 上一轮结果 —— 治「巡视每轮原样重复同一句话 / 原地打转」。
   *   · recentOwnTexts: 他自己最近说过的心里话 (messageStore 读不到时的兜底 + 跨轮记忆), 最多 8 条
   *   · lastTickInfo:   上一轮真正做成了什么 / 没做成什么 (喂给下一轮, 让它换件事做)
   */
  const MAX_RECENT_OWN = 8;
  let recentOwnTexts = [];
  let lastTickInfo = null;

  // ---------------------------------------------------------------- 配置

  function getConfig() {
    const settings = (window.state && window.state.globalSettings) || {};
    return {
      enabled: settings.gardenRoomAutonomyEnabled !== false,
      intervalMin: (typeof settings.gardenRoomAutonomyIntervalMin === 'number' && settings.gardenRoomAutonomyIntervalMin > 0)
        ? settings.gardenRoomAutonomyIntervalMin
        : DEFAULT_INTERVAL_MIN,
      minIdleMin: (typeof settings.gardenRoomAutonomyMinIdleMin === 'number' && settings.gardenRoomAutonomyMinIdleMin >= 0)
        ? settings.gardenRoomAutonomyMinIdleMin
        : DEFAULT_MIN_IDLE_MIN,
      // 聊天暂停窗口 (分钟): 主聊天有活动就停巡视, 停够这么久才恢复
      chatPauseMin: (typeof settings.gardenRoomAutonomyChatPauseMin === 'number' && settings.gardenRoomAutonomyChatPauseMin >= 0)
        ? settings.gardenRoomAutonomyChatPauseMin
        : DEFAULT_CHAT_PAUSE_MIN,
    };
  }

  // ---------------------------------------------------------------- 提示词素材

  /** 交互名 -> 中文 (AI 看中文更容易挑, 但输出的还是英文原名)。 */
  const INTERACTION_LABELS = {
    sit: '坐下',
    sit_bar: '坐到吧台上',
    sleep: '睡觉',
    rest: '躺下休息',
    work: '工作',
    read: '看书',
    toggle_tv: '看电视',
    bathe: '泡澡',
    scrub: '搓泡泡',
    cook: '做饭',
    // 2026-12-19 (S2b): 菜畦农活
    water: '浇水',
    fertilize: '施肥',
    harvest: '收菜',
    // 2026-12-23: 堆肥小屋 (AI 也能参与投料/取肥)
    compost_add: '投料',
    compost_collect: '取肥'
  };

  /**
   * 交互 -> 播报用的短语。
   *
   * 【用户原话】(2026-12-10)
   *   「播报格式就是（角色名字）走到客厅/书房/浴室，坐到沙发上/躺到床上/浴缸泡澡，这样的」
   *   → 家具名从 houseMap 拿 (那边已经是中文名了), 这里只拼动词。
   */
  const ACTION_PHRASES = {
    sit: (f) => '坐到' + f + '上',
    sit_bar: (f) => '坐到' + f + '上',
    sleep: (f) => '躺到' + f + '上',
    rest: (f) => '躺到' + f + '上休息',
    bathe: (f) => '在' + f + '里泡澡',
    scrub: (f) => '在' + f + '上搓泡泡',
    cook: (f) => '在' + f + '前做饭',
    work: (f) => '在' + f + '上忙活',
    read: (f) => '在' + f + '上看书',
    toggle_tv: (f) => '看' + f,
    // 2026-12-19 (S2b): 菜畦农活的播报 —— 第一人称, 跟别的动作一个句式
    water: (f) => '给' + f + '浇水',
    fertilize: (f) => '给' + f + '施肥',
    harvest: (f) => '把' + f + '的菜收了',
    // 🔴 2026-12-26: 钓鱼 —— 以前这里【没有 fish】→ 一路兜底成
    //   「在鱼池旁边待着」(用户原话:「去钓鱼应该是走到水池边吧?」)。
    fish: (f) => '在' + f + '边钓鱼',
    // 2026-12-25: 吧台吃饭
    eat: (f) => '在' + f + '前吃饭',
    // 2026-12-22: 花瓶插花
    arrange: (f) => '在' + f + '前插花'
  };

  // ---------------------------------------------------------------- 宠物照顾
  //
  // 【用户原话】(2026-12-20)
  //   「现在如果我没去, 而 PWA 活着, 那个宠物安安经常饿得哇哇叫,
  //     AI 男娃后台巡视又没办法喂它 —— 你看看能不能给后台巡视的 AI
  //     加一个喂宠物的功能, 那个宠物饿了就可以喂一喂」
  //
  // 【为什么不在小屋里做】
  //   宠物 (安安) 是宠物屋 PetNestDB 里的**虚拟宠物**, 不在沙盒的房间场景里
  //   (屋里那只「渺渺」是另一套 —— 角色包里的猫)。所以喂食不走
  //   room_action/use, 而是走宿主直连的 pet_action → PetNest.handlePetAction。
  //
  // 【为什么不重复造喂食逻辑】
  //   pet-nest.js 的 care() 已经管了: 饱腹上限 / 粮食够不够 / 成长 / 事件流 /
  //   宠物自己说话。这里只负责「把 AI 的话变成一次 care(feed)」, 不另写一套。
  //
  // 【阈值】跟 pet-nest.js 的 FULL_THRESHOLD 一致 (60):
  //   饱腹 > 60 时喂 = 「已经吃饱了」, care() 直接判 full, 不扣粮。
  const PET_FEED_THRESHOLD = 60;

  /** 角色活动状态 -> 中文 (RoomServiceClient.ACTIVITY_BY_ACTION 那套名字)。 */
  const ACTIVITY_LABELS = {
    idle: '闲着',
    moving: '在走动',
    sit: '坐着',
    sleep: '在睡觉',
    rest: '躺着休息',
    work: '在工作',
    read: '在看书',
    watch_tv: '在看电视',
    bathing: '在泡澡',
    scrubbing: '在搓泡泡',
    scrub: '在搓泡泡',
    cook: '在做饭',
    // 2026-12-19 (S2b): 菜畦农活
    water: '在浇水',
    fertilize: '在施肥',
    harvest: '在收菜'
  };

  function roomLabel(roomId) {
    if (typeof window.gardenRoomRoomLabel === 'function') {
      try { return window.gardenRoomRoomLabel(roomId); } catch (e) { /* 兜底 */ }
    }
    return String(roomId || '');
  }

  /** 「正在睡觉」= activity 是 sleep, 或者正用床的 sleep 交互。 */
  function isSleepingState(companion) {
    if (!companion) return false;
    if (String(companion.activity || '') === 'sleep') return true;
    return String(companion.interaction || '') === 'sleep';
  }

  /**
   * 蘑菇小镇的现状 (地点 + 站位)。
   *
   * 2026-12-29 (第二轮): 改读 `gardenRoomTownPlaces()` (小镇报的优先、静态表兜底)。
   *   以前读 gardenRoomTownStatus() (小镇缓存的 state) —— 小镇是懒加载的,
   *   用户没点过花拱门时它是 null → 「去镇上」这一整段提示词不出现
   *   → AI 完全不知道有这个地方 (用户原话「他们说提示词里没有坐标,
   *     不知道怎么能进蘑菇小镇」)。
   *
   * ⚠️ 返回值形状跟以前兼容: { places: [...] }。
   *   静态兜底表里没有坐标/开没开张 → 提示词里就不写那两项 (不编)。
   */
  function townStatus() {
    try {
      if (typeof window.gardenRoomTownPlaces === 'function') {
        var list = window.gardenRoomTownPlaces();
        if (Array.isArray(list) && list.length) return { places: list };
      }
      if (typeof window.gardenRoomTownStatus !== 'function') return null;
      return window.gardenRoomTownStatus() || null;
    } catch (e) { return null; }
  }

  /**
   * 【AI 自己】现在在不在镇上 —— 2026-12-29。
   *
   * ⚠️ 跟「小镇开着」完全是两件事:
   *   小镇开着 (用户去逛了) ≠ AI 在镇上 (他可能还在屋里睡觉)。
   *   以前 room-proactive 一律按「小镇开着」就告诉 AI「你现在人在蘑菇小镇」——
   *   那是错的, 会让 AI 以为自己已经站在镇上了 (然后做出「去占卜屋门口」这种指令)。
   *   现在一律按【他自己的 current_room】判: 'mushroomTown' 才算在镇上。
   */
  function selfInTown(companion) {
    if (companion && companion.current_room === 'mushroomTown') return true;
    try {
      if (typeof window.gardenRoomZoneOf === 'function') {
        return window.gardenRoomZoneOf('companion') === 'town';
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  /** 镇上地点 id → 中文名 (播报「走到占卜屋门口」用)。 */
  function townPlaceName(id) {
    try {
      if (typeof window.gardenRoomTownPlaceName === 'function') {
        return window.gardenRoomTownPlaceName(id) || '';
      }
      const list = (townStatus() && townStatus().places) || [];
      for (const p of list) if (p && p.id === id) return p.name || '';
    } catch (e) { /* ignore */ }
    return '';
  }

  /**
   * 全屋清单: 每间房 + 那间房里能交互的家具。
   *
   * 【为什么必须有】
   *   gardenRoomContext() 只有**当前这间房**的家具 (小屋一次只装一间房),
   *   AI 看不见别的房间有什么 —— 「你自己挑一个房间做点什么」就无从谈起。
   */
  function formatHouseMap(houseMap, onlyRoomId) {
    const lines = [];
    const farmLines = [];
    const scope = String(onlyRoomId || '');
    // 2026-12-30 (第二轮): 用户正好在这间屋里看着时, 只列【这间房】的家具。
    //   ⚠️ 这是兜底, 不是主因: 巡视要停聊满 5 分钟才跑, 正常时用户早已退出小屋
    //   (visible=false → 照旧给全屋清单)。只有用户一直待在小屋里没走、又刚好
    //   停聊 5 分钟 (或激活首跑) 才走这里 —— 那时跨房会被 user_watching 跳过,
    //   把清单缩到这间房, 免得它每轮挑别屋的东西白挑。
    if (!Array.isArray(houseMap) || !houseMap.length) {
      lines.push('# 这屋都有啥 (所有房间 · 能用的东西)');
      lines.push('（暂时读不到屋里的家具清单 —— 这一轮就在原地待着。）');
      return lines.join('\n');
    }
    // 认不出这间房 (房间 id 对不上 / 空着) → 退回全屋清单, 别把清单列空
    const only = scope ? houseMap.filter(r => r && r.roomId === scope) : [];
    const scoped = only.length > 0;
    const rooms = scoped ? only : houseMap;
    lines.push(scoped ? '# 这屋都有啥 (你现在这间房里能用的东西)' : '# 这屋都有啥 (所有房间 · 能用的东西)');
    lines.push(scoped
      ? '（用户正看着这间屋 —— 这一轮只能在这间屋里做, 所以只列这间房的东西；别的房间这轮去不了。）'
      : '下面是每一间房, 以及那间房里**能交互**的东西 (括号里是它能做的事)。');
    for (const room of rooms) {
      lines.push('- ' + roomLabel(room.roomId) + '（' + room.roomId + '）');
      const items = room.furniture || [];
      if (!items.length) {
        lines.push('  · （这间是空的, 没有能交互的东西）');
        continue;
      }
      for (const item of items) {
        const acts = (item.interactions || []).map((name) => {
          const label = INTERACTION_LABELS[name];
          return label ? name + '（' + label + '）' : name;
        });
        // 2026-12-19 (S2b): 菜畦是【有状态的】家具 —— 现在该浇水 / 能收 / 不用管。
        //   ⚠️ 光写「可以浇水」不够: AI 不知道现在该不该去, 只能瞎挑 → 白跑一趟。
        //   状态是宿主 (沙盒 RoomServiceClient.houseMap) 算好带上来的。
        const statusLine = formatFurnitureStatus(item, room.roomId);
        if (statusLine) farmLines.push(statusLine);
        lines.push('  · ' + item.label + '（' + item.id + '）—— 可以：' + acts.join(' / ')
          + (statusLine ? ' —— ' + statusLine : ''));
      }
    }
    if (scoped && !rooms.some(r => r && (r.furniture || []).length)) {
      lines.push('（你现在这间房里没有能交互的东西。）');
    }
    // 单独拎一段放到最前面: 状态信息要够显眼, 不然 AI 会埋在家具清单里看不见。
    // ⚠️ 只是【告诉他现状】—— 浇不浇、收不收由他你自己定, 这里不给他下指标
    //    (用户 2026-12-19:「他爱浇就浇, 不爱浇就不浇」)。
    if (farmLines.length) {
      const out = [];
      out.push('【屋里现在的状态】(仅供参考, 做不做你自己定)');
      for (const l of farmLines) out.push(l);
      out.push('');
      out.push(lines.join('\n'));
      return out.join('\n');
    }
    return lines.join('\n');
  }

  /**
   * 一件家具的【现状】—— 只处理带 status 的家具 (目前只有菜畦)。
   *
   * @returns {string} 给 AI 看的那句提示; 没状态 / 不用管 → 空串
   */
  function formatFurnitureStatus(item, roomId) {
    const status = item && item.status;
    if (!status) return '';
    const label = roomLabel(roomId) + '的' + (item.label || '菜畦');
    if (!status.hasCrop) return label + '：' + (status.message || '现在是空的');
    const action = status.urgentAction;
    if (!action) return label + '：' + (status.message || '不用管');
    const verb = INTERACTION_LABELS[action] || action;
    return label + '：' + (status.message || '需要干活')
      + ' —— 想管的话可以用 ' + action + '（' + verb + '）';
  }

  /**
   * 宠物现状 —— 给 AI 看的「谁饿了 / 谁不饿 / 粮仓还剩多少」。
   *
   * 【为什么必须有】
   *   以前巡视提示词里【完全没有宠物】—— 安安饿到哇哇叫, 男娃也看不见,
   *   更没法喂。现在把饱腹摆到它眼前, 它才知道该不该去喂。
   *
   * ⚠️ 只写【现状 + 能不能喂】, 不写「你必须喂」——
   *    跟菜地那条一样: 做不做它自己定 (用户 2026-12-19 定的规矩)。
   *
   * @param {{pets?:Array, grains?:number}|null} petInfo PetNest.getState() 的返回值
   * @returns {string} 空串 = 没宠物 / 读不到 (那这一段就整个不出现)
   */
  function formatPetNestStatus(petInfo) {
    const pets = (petInfo && Array.isArray(petInfo.pets)) ? petInfo.pets : [];
    const lines = [];
    for (const pet of pets) {
      if (!pet || pet.status !== 'ready') continue;
      const satiety = Number(pet.satiety);
      if (!Number.isFinite(satiety)) continue;
      const hungry = satiety <= PET_FEED_THRESHOLD;
      let line = '- 「' + (pet.name || '宝宝') + '」：饱腹 ' + Math.round(satiety) + '/100';
      if (hungry) {
        line += ' —— 它饿了，可以喂';
        const days = Number(pet.hungryDays);
        if (Number.isFinite(days) && days > 0) {
          line += '（已经饿了 ' + days.toFixed(1) + ' 天）';
        }
      } else {
        line += ' —— 不饿，喂了也不会吃';
      }
      lines.push(line);
    }
    if (!lines.length) return '';

    const out = ['【你的宠物】'].concat(lines);
    if (Number.isFinite(Number(petInfo.grains))) {
      out.push('- 粮仓还剩 ' + Math.round(Number(petInfo.grains)) + ' 粒（喂一顿要粮，粮仓空了喂不动）');
    }
    out.push('');
    out.push('宠物饿的时候可以喂它：[{"type":"pet_action","action":"feed","pet":"宠物名"}]');
    out.push('⚠️ 只有写着「它饿了」的才喂 —— 不饿的时候喂它不会吃，还白费粮食。');
    return out.join('\n');
  }

  /** 从 PetNest 读一次宠物现状。读不到返回 null (绝不因为宠物出问题让巡视挂掉)。 */
  async function fetchPetNestStatus() {
    try {
      if (!window.PetNest || typeof window.PetNest.getState !== 'function') return null;
      const s = await window.PetNest.getState();
      if (!s || !Array.isArray(s.pets) || !s.pets.length) return null;
      return s;
    } catch (e) {
      console.warn('[花园小屋] 读宠物状态失败:', e && e.message);
      return null;
    }
  }

  /**
   * 冰箱库存 → 给 AI 看的一段 (2026-12-20 S3 做菜)
   *
   * 【用户原话】「进了库存以后 AI 能不能知道用冰箱里的物资做菜?
   *   他会根据物资搭配菜谱吗? …菜谱不要固定」
   *
   * ⚠️ 2026-12-24 又强调了一次:「不太想让他按固定菜谱做菜, 像让他自己想菜谱」
   *   → 以前这里把「照着菜谱能做的」和 recipe 调用格式也列出来了,
   *     模型当然挑省事的走固定菜谱 (等于照抄)。
   *   → 现在【只给冰箱里有什么】, 只做「自己配菜」这一种调用。
   *     固定菜谱那条路代码里还留着 (用户点面板时用), 但不主动喂给模型。
   */
  function formatCookStatus(cook) {
    if (!cook || !Array.isArray(cook.items) || !cook.items.length) {
      return '【冰箱】\n- 冰箱现在是空的 —— 去花园种点菜, 熟了收下来就能做菜了。';
    }
    const lines = ['【冰箱里的东西】(做菜就用这些，自己决定做什么菜)'];
    cook.items.forEach(function (it) {
      lines.push('- ' + (it.name || it.key) + '（' + it.key + '）× ' + (Number(it.qty) || 0));
    });
    lines.push('');
    lines.push('做菜（厨房橱柜 home-kitchen-cabinet-1 的 cook）：');
    lines.push('· 菜谱不用固定 —— 你自己想一道菜，报菜名 + 用料：');
    lines.push('  {"type":"room_action","action":"use","furniture_id":"home-kitchen-cabinet-1","interaction":"cook","dish":"番茄炒蛋","ingredients":["veg_tomato","pantry_egg"]}');
    lines.push('· 主料要挑冰箱里【真有】的（上面列的那些）；油盐酱醋糖蛋姜葱这类调料默认家里有，不用写。');
    lines.push('· 别老做同一道，看冰箱里有什么就做什么。');
    // 2026-12-27 用户:「收了的菜必须一顿全部做完, 这不合理…不能选择一个菜品只做一个菜」
    lines.push('· ⚠️ 一次只做【一道】菜：做完这道就停，别把冰箱里能做的菜一次全做完。');
    return lines.join('\n');
  }

  /**
   * 花瓶 + 现在能插的花 → 给 AI 看的一段 (2026-12-22 S5 插花)
   *   【用户原话】「AI 和我决定做插花的时候……插到花瓶里」
   *   +「AI 插了花，还可以弹出一个卡片弹窗给用户」
   */
  function formatVaseStatus(vase) {
    if (!vase || !Array.isArray(vase.flowers)) return '';
    const lines = ['【花瓶】(客厅茶几上 home-vase-1)'];
    if (!vase.flowers.length) {
      lines.push('- 现在没有能插的花 —— 去花园的花箱里种几盆, 开了收了才有花材。');
      return lines.join('\n');
    }
    lines.push('- 现在能拿来插花的花（每种算 1 朵）：');
    vase.flowers.forEach(function (f) {
      lines.push('- ' + (f.name || f.itemKey) + '（' + f.itemKey + '）× ' + (Number(f.qty) || 0));
    });
    if (vase.current && vase.current.name) {
      lines.push('- 花瓶里现在插着：' + vase.current.name + (vase.current.by === 'ai' ? '（你插的）' : '（用户插的）'));
    }
    lines.push('');
    // 🔴 2026-12-29 用户:「既然AI不选花就插不了，那改一下提示词强制让他选花啊，
    //    把可以插的花都告诉他」。
    //    以前示例里写死 flower_rose_gold / flower_gypsophila —— 库存没有这两个品种时
    //    AI 照抄必然失败。现在示例里的品种从上面那份清单现取，并且明确写成必填。
    const sampleKeys = vase.flowers.slice(0, 2).map(function (f) { return f.itemKey; });
    lines.push('插花（interaction 用 arrange，插完会弹卡片送给用户）：');
    lines.push('{"type":"room_action","action":"use","furniture_id":"home-vase-1","interaction":"arrange","flowers":'
      + JSON.stringify(sampleKeys) + '}');
    lines.push('⚠️ **flowers 是必填的** —— 不写这一项就插不了，命令会直接失败。');
    lines.push('⚠️ 只能从上面【现在能拿来插花的花】那份清单里挑 1~3 种，品种 key 要一模一样'
      + '（每个品种后面括号里那个就是 key）；每种算 1 朵，插完会扣库存。');
    lines.push('⚠️ 花束是现画的一束, 花瓶里始终只有一束。');
    lines.push('⚠️ 用户在屋里时别频繁插 —— 每次都会弹卡片。');
    return lines.join('\n');
  }

  /**
   * 花箱 / 菜畦 / 碗莲能种什么 → 给 AI 看的一段
   *   【用户原话 2026-12-23】「今天种花发现 AI 不知道有哪些品种的花种可以种,
   *     想询问他的意见种什么也不行」
   *     花箱空着的时候以前一个字都不提 → AI 完全不知道能种什么。
   *   【用户原话 2026-12-25】「AI 现在只知道有哪些花可以种, 不知道有哪些菜和碗莲可以种,
   *     这两个的清单也给它一个啊, 不然我想问他种什么他都不知道」
   *     → 补上菜畦（veg + fruit）和鱼池碗莲（LOTUS）两份清单。
   */
  function formatFlowerCatalog(flower) {
    if (!flower) return '';
    const lines = [];
    const varieties = Array.isArray(flower.varieties) ? flower.varieties : [];
    const vegetables = Array.isArray(flower.vegetables) ? flower.vegetables : [];
    const lotus = Array.isArray(flower.lotus) ? flower.lotus : [];
    const hours = (h) => {
      const n = Number(h) || 0;
      return n < 24 ? (n + ' 小时') : ((n / 24).toFixed(1) + ' 天');
    };

    if (varieties.length) {
      lines.push('【花园的花箱】能种这些花');
      lines.push('- 可种品种（' + varieties.length + ' 种，括号里是开花要多久 / 每坑几朵 / 能收几次）：');
      lines.push(varieties.map(function (v) {
        return (v.name || v.key) + '（' + v.key + '，约 ' + hours(v.growHours) + ' / 每坑 ' + (Number(v.yield) || 1)
          + ' 朵 / 可收 ' + (Number(v.regrow) || 1) + ' 次）';
      }).join('、'));
      const boxes = Array.isArray(flower.boxes) ? flower.boxes : [];
      if (boxes.length) {
        const STATE_CN = { idle: '还没翻土', tilled: '翻好土了、空着', sown: '已经种上了' };
        lines.push('- 四个花箱现在：' + boxes.map(function (b) {
          return (b.label || b.id) + ' ' + (STATE_CN[b.state] || b.state);
        }).join('；') + '。');
      }
      lines.push('- 种花是用户自己点花箱面板选的，你不用种；你能去浇水/施肥/收花。');
      lines.push('- 施肥：一份肥施一个坑，缩短那个坑【当前阶段】的时间，不增产。肥料有普通(-15%)/高速(-35%)/'
        + '极速(-60%)/有机(阶段直接结束)，每种肥每个阶段限 1 次（有机不限）。');
    }

    if (vegetables.length) {
      if (lines.length) lines.push('');
      lines.push('【菜畦】能种这些菜 / 水果');
      lines.push('- 可种品种（' + vegetables.length + ' 种，括号里是成熟要多久 / 每坑收几个 / 能收几次）：');
      lines.push(vegetables.map(function (v) {
        return (v.name || v.key) + '（' + v.key + '，' + (v.cat === 'fruit' ? '水果' : '蔬菜')
          + '，约 ' + hours(v.growHours) + ' / 每坑 ' + (Number(v.yield) || 1)
          + ' 个 / 可收 ' + (Number(v.regrow) || 1) + ' 次）';
      }).join('、'));
      lines.push('- 种菜是用户自己点菜畦面板选的，你不用种；你能去浇水/施肥/收获。');
    }

    if (lotus.length) {
      if (lines.length) lines.push('');
      lines.push('【鱼池碗莲】能种这些');
      lines.push('- 品种（' + lotus.length + ' 种，鱼池最多同时 ' + (Number(flower.lotusMax) || 5) + ' 朵）：'
        + lotus.map(function (l) { return (l.name || l.key) + '（' + l.key + '）'; }).join('、'));
      lines.push('- 碗莲是用户自己点鱼池面板种的，你不用种；你能去收。');
    }

    if (!lines.length) return '';
    lines.push('- 用户问「种点什么好」时，就照上面这几份品种单给建议。');
    return lines.join('\n');
  }

  /** 鱼塘 → 给 AI 看的一段 (2026-12-23) */
  function formatFishPondStatus(fp) {
    if (!fp) return '';
    const lines = ['【鱼塘】(花园里 garden-fish-pond-1)'];
    const h = Number.isFinite(Number(fp.hour)) ? Number(fp.hour) : new Date().getHours();
    const period = (h >= 5 && h < 9) ? '清晨' : (h >= 9 && h < 11) ? '上午'
      : (h >= 11 && h < 15) ? '中午' : (h >= 15 && h < 18) ? '下午' : '夜里';
    lines.push('- 现在是' + period + '（' + h + ' 点），这个时段能钓：'
      + ((fp.liveFish && fp.liveFish.length) ? fp.liveFish.join('、') : '（没有鱼）'));
    if (fp.shadow) lines.push('- 水面上有个' + (fp.shadow.typeName || '鱼影') + '，可以抛竿。');
    else if (fp.phase === 'waiting') lines.push('- 你抛的那竿还在等咬钩（约 ' + Math.ceil((fp.biteInMs || 0) / 1000) + ' 秒）。');
    else if (fp.phase === 'biting') lines.push('- 咬钩了！只剩 ' + Math.ceil((fp.windowLeftMs || 0) / 1000) + ' 秒，快用 fish 收竿。');
    else lines.push('- 水面暂时没有鱼影。');
    lines.push('- 鱼影越大越稀有：小影鲫鱼 / 中影鲤鱼·鲶鱼 / 大影鲈鱼·鲷鱼 / 特大影金枪鱼。');
    lines.push('- 抛竿后等 30 秒~1 分钟咬钩；用户收竿后按影子档位掷成功率（小影 70%、中影 60%、大影 50%、特大影 20%），不中就是脱钩。');
    lines.push('- 你（AI）抛竿后【也等咬钩】，到点自动收竿，按影子档位掷成功率（小影 50%、中影 35%、大影 22%、特大影 10%），每个塘 5 分钟一竿。你和用户各钓各的，互不占塘。');
    // 2026-12-24: 用户原话「他一直不起来是他以为一直没钓到鱼，如果知道，自己就可以走了」
    //   → 把 AI 自己那一竿的【实时状态】和【上一竿结果】明确写给它看。
    //     以前这两条完全不在上下文里, 所以它一直以为还在等鱼, 就一直坐着不走。
    if (fp.aiSession) {
      const left = Math.max(0, Math.ceil(((Number(fp.aiSession.biteAt) || 0) - Date.now()) / 1000));
      lines.push('- 【你正在钓鱼】这一竿还没收，大约还要 ' + left + ' 秒咬钩，收竿是自动的，你不用动手。'
        + '等这一竿结束（看到下面的「上一竿结果」更新）再决定下一步。');
    } else if (fp.lastAiResult) {
      const r = fp.lastAiResult;
      const ago = Math.max(0, Math.round((Date.now() - (Number(r.at) || 0)) / 1000));
      if (r.hit) {
        lines.push('- 【你上一竿的结果】' + (ago <= 90 ? '刚刚' : ago + ' 秒前')
          + '你钓到一条 ' + (r.size || '?') + 'cm 的' + (r.name || '鱼')
          + '，已经放进冰箱了。' + (r.showOff ? '这条挺大，可以说一句炫耀的话。' : '')
          + '这一竿已经结束，你现在可以起身去做别的事。');
      } else {
        lines.push('- 【你上一竿的结果】' + (ago <= 90 ? '刚刚' : ago + ' 秒前')
          + '你那一竿鱼跑了，什么都没钓到。这一竿已经结束，你可以起身去做别的事，也可以过一会儿再钓。');
      }
    } else {
      lines.push('- 【你上一竿的结果】还没有钓过。');
    }
    return lines.join('\n');
  }

  /** 堆肥箱 → 给 AI 看的一段 (2026-12-22 S6 堆肥) */
  function formatCompostStatus(cp) {
    if (!cp) return '';
    const lines = ['【堆肥小屋】(花园里 garden-compost-hut-1)'];
    lines.push('- 攒了 ' + (Number(cp.scrap) || 0) + ' 份厨余（上限 ' + (cp.cap || 9) + ' 份，每做一道菜 +1）');
    if (cp.startedAt && cp.ready) {
      lines.push('- 发酵好了：提醒用户去【取肥】，或你自己用 compost_collect 取。');
    } else if (cp.startedAt) {
      lines.push('- 正在发酵，还要 ' + Math.ceil(Number(cp.remainHours) || 0) + ' 小时。');
    } else if ((Number(cp.scrap) || 0) >= (cp.scrapPerFert || 3)) {
      lines.push('- 厨余够投一次料了（' + (cp.scrapPerFert || 3) + ' 份），可提醒用户，或你自己用 compost_add 投料。');
    } else {
      lines.push('- 还差 ' + ((cp.scrapPerFert || 3) - (Number(cp.scrap) || 0)) + ' 份厨余才够投料。');
    }
    const table = Array.isArray(cp.table) ? cp.table : [];
    if (table.length) {
      const nm = (k) => ({ fert_normal: '普通肥', fert_fast: '高速肥', fert_rapid: '极速肥', fert_organic: '有机肥' })[k] || k;
      lines.push('- 出肥概率：' + table.map((t) => nm(t.key) + ' ' + (Number(t.w) || 0) + '%').join(' / ')
        + '；' + Math.round((Number(cp.doubleChance) || 0) * 100) + '% 双份暴击；'
        + '连续 ' + (Number(cp.pityLimit) || 10) + ' 次没出极速/有机就必出极速（现在已 '
        + (Number(cp.pityCount) || 0) + ' 次）。');
    }
    lines.push('- 施肥不再加产量，只缩短那个坑【当前阶段】的时间（一份肥 = 一个坑）。');
    return lines.join('\n');
  }

  /** 历史消息的时间戳 -> 「2026-12-20 15:26」(跟主聊天一个口径)。 */  function formatHistoryTs(ts) {
    if (ts === undefined || ts === null || ts === '') return '';
    const d = new Date(Number(ts));
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
      + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /**
   * 把主聊天的历史转成能发给 API 的 messages。
   *
   * 【为什么必须转 —— 2026-12-20 用户问「宠物嚷饿不是写进上文了吗」】
   *   实测: 巡视拿到的历史里【确实有】宠物那句话, 但原来是原样透传:
   *     [system] 爸爸妈妈…我有点饿了…
   *   两个问题:
   *     ① 主聊天那边 (ai-response.js) 是把 system 转成 user 行的,
   *        宠物的话写成「[宠物 安安] …」; 巡视这边不转 → 同一条消息两套形态,
   *        模型还可能把 system 行当成【给自己下的指令】而不是「宠物在说话」。
   *     ② 有些 API 不接受「对话中间夹 system」, 整轮可能直接失败。
   *
   *   现在跟主聊天对齐:
   *     pet_say       → user: (时间) [宠物 安安] …
   *     room_autonomy → user: (时间) 你走到卧室… (第一人称, 别说是系统干的)
   *     其它 system   → user: 原文
   *     isHidden      → 丢掉 (跟主聊天一致)
   */
  function historyToMessages(history) {
    const out = [];
    const list = Array.isArray(history) ? history : [];
    for (const msg of list) {
      if (!msg || msg.isHidden) continue;
      const content = String(msg.content == null ? '' : msg.content);
      if (!content) continue;
      const ts = formatHistoryTs(msg.timestamp);
      const pre = ts ? '(' + ts + ') ' : '';
      if (msg.role === 'system') {
        if (msg.type === 'room_autonomy') {
          out.push({ role: 'user', content: pre + '你' + content });
        } else if (msg.type === 'room_say') {
          // 2026-12-30: 跟主聊天 (ai-response.js) 对齐 —— 他自己说过的心里话是「你心里嘀咕：…」。
          //   以前没处理 → 落进通用分支变成裸的 user 消息「…」, 像用户说的话被回灌, 助长复读。
          // 2026-12-31: direct=true = 直接对宠物说的话 (不是心里话)
          out.push({ role: 'user', content: pre + (msg.direct ? '你对宠物说：' : '你心里嘀咕：') + content });
        } else if (msg.type === 'pet_say') {
          const who = msg.petName || msg.senderName || '宠物';
          out.push({ role: 'user', content: pre + '[宠物 ' + who + '] ' + content });
        } else {
          out.push({ role: 'user', content: content });
        }
        continue;
      }
      out.push({ role: msg.role === 'assistant' ? 'assistant' : 'user', content: content });
    }
    return out;
  }

  /**
   * 「宠物在哪」—— 男娃得知道猫在不在自己身边 (用户 2026-12-12)。
   *
   * 🔴 2026-12-26 名字: 【以用户填的为准】。
   *   用户原话:「有的其他名字的宠物, 角色名都改成安安了, 还偶尔会播报渺渺走到哪里去了,
   *   不会是内置提示词里有渺渺的名字吧? 宠物名改成以填的名字为准」
   *   → 根因: 这里原来写的是 `c.display_name || '渺渺'` —— 沙盒报上来的
   *     display_name 偶尔是空的 (刚换房重建角色 / 名字还没同步), 就兜底成硬编码的「渺渺」。
   *   → 现在由调用方 (askLLM) 先 await 宿主身份, 把用户填的名字传进来。
   */
  function formatPetState(state, petName) {
    var chars = (state && state.characters) || [];
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c || c.id !== 'pet') continue;
      var name = petName || c.display_name || '宠物';
      var room = roomLabel(c.current_room) || c.current_room || '';
      var pos = c.position || {};
      var where = room
        ? '在' + room + '(格子 x=' + (pos.x != null ? pos.x : '?') + ', y=' + (pos.y != null ? pos.y : '?') + ')'
        : '不在屋里';
      return '- 「' + name + '」(你们的猫) 现在' + where + '。'
        + (room && c.current_room && c.current_room !== (state && state.scene && state.scene.id)
          ? '它自己在巡视, 不在你这间房是正常的。' : '');
    }
    return '';
  }

  /**
   * 「宠物刚说了什么」—— 2026-12-26 新增; 2026-12-30 改成只取上一轮之后的新话 (见下面新实现)。
   *
   * 【用户原话】
   *   「都在巡视的时候, 宠物能看见AI男娃的行动和语言, 在那爸爸爸爸的喊个不停,
   *     但AI从来不回应它, 难道是AI男娃看不到宠物的巡视内容和语言?」
   *   → 用户猜对了: 宠物说的话【确实进了主聊天的上下文】(ai-response.js 会把它转成
   *     「[宠物 安安] …」), 但【巡视】走的是另一条路 —— buildAutonomyPrompt 里
   *     只有宠物的【状态】(饿不饿、在哪), 没有它【说过的话】。
   *     男娃巡视时压根不知道猫刚喊了它 → 当然不回应。
   *   → 现在把最近几条 pet_say 捞出来塞进巡视提示词。
   *
   * ⚠️ 消息真源是 messageStore (chat.history 已经被拆表了, 只剩个窗口缓存)。
   */
  // ---------------------------------------------------------------- 防重复 (2026-12-30)
  //
  // 【用户原话】「巡视的时候从不播报行动、每一轮原样重复同一句话、不怎么回应宠物或者只是复述宠物的话」。
  //   → 巡视以前【完全没有内容去重】: 没有废稿清单、没有相似度判断、没有重掷;
  //     formatRecentPetSpeech 还无条件把最近 6 条 pet_say 原样塞进提示词 (不管是不是
  //     AI 上一轮之后的新话) → 每轮输入几乎一样 → 输出必然雷同, 还会照抄宠物的话。
  //   对照宠物那条线 (pet-speech.js 的 recentPetLines + 「# 别说过的废话」) 补齐:
  //     ① 把「自己前几轮说过的话」当废稿清单写进提示词
  //     ② 只把【上一轮之后】宠物新说的话给它, 并明令用自己的话回、别复述
  //     ③ 模型还是重复 → 带重试说明再问一次, 还重复就把那句重复的台词丢掉不播

  /** 去掉空白和标点、转小写 —— 只留「说了什么内容」用来比对。 */
  function normalizeSayText(text) {
    return String(text == null ? '' : text)
      .replace(/[“”‘’「」『』（）()【】\[\]《》<>]/g, '')
      .replace(/[\s\u3000，。、！？!?,.;；:：…~～\-—－_'"|]/g, '')
      .toLowerCase();
  }

  /**
   * 两句话算不算「重复」:
   *   · 去掉标点空白后一模一样 → 重复
   *   · 一句包含另一句, 且短的那句 ≥ 6 个字 → 重复 (「换个说法说同一句」也拦掉)
   */
  function isTooSimilar(a, b) {
    const x = normalizeSayText(a);
    const y = normalizeSayText(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const shorter = x.length <= y.length ? x : y;
    const longer = x.length <= y.length ? y : x;
    return shorter.length >= 6 && longer.indexOf(shorter) >= 0;
  }

  /** 把新说的这句话记进模块级记忆 (messageStore 不可用时也能防重复)。 */
  function rememberOwnText(text) {
    const t = cleanThought(text);
    if (!t) return;
    recentOwnTexts = recentOwnTexts.filter(x => !isTooSimilar(x, t));
    recentOwnTexts.push(t);
    if (recentOwnTexts.length > MAX_RECENT_OWN) recentOwnTexts = recentOwnTexts.slice(-MAX_RECENT_OWN);
  }

  /** 合并「聊天记录里自己的心里话」+「本次会话内存里的」→ 去重、最多 8 条 (旧→新)。 */
  function mergeOwnTexts(fromChat) {
    const merged = [];
    const all = (Array.isArray(fromChat) ? fromChat : []).concat(recentOwnTexts);
    for (const raw of all) {
      const t = cleanThought(raw);
      if (!t) continue;
      if (merged.some(x => isTooSimilar(x, t))) continue;
      merged.push(t);
    }
    return merged.slice(-MAX_RECENT_OWN);
  }

  /** 读最近 N 条聊天消息 (messageStore 优先, 读不到/为空时兜底 chat.history)。 */
  async function readRecentChatMessages(chat, limit) {
    const n = Math.max(1, Number(limit) || 200);
    let rows = [];
    try {
      if (chat && window.messageStore && typeof window.messageStore.getRecentMessages === 'function') {
        rows = await window.messageStore.getRecentMessages(chat.id, n) || [];
      }
    } catch (e) { rows = []; }
    if (!Array.isArray(rows) || !rows.length) {
      rows = (chat && Array.isArray(chat.history)) ? chat.history.slice(-n) : [];
    }
    return Array.isArray(rows) ? rows : [];
  }

  /**
   * 巡视要用的「最近记录」:
   *   · own      —— 他自己最近说过的心里话 (room_say), 最多 8 条 (旧→新), 当废稿清单
   *   · petLines —— 只取【他上一轮巡视/说话之后】宠物新说的话 (pet_say), 最多 6 条
   *   · lastAiTs —— 他上一条 room_say / room_autonomy 的时间戳
   *
   * ⚠️ 以前不分新旧, 每轮都把最近 6 条 pet_say 原样塞进提示词 → 宠物那几句每轮都在,
   *    模型当然只会复述它的话。
   */
  async function loadRecentPatrol(chat, limit) {
    const out = { own: [], petLines: [], lastAiTs: 0 };
    if (!chat) { out.own = mergeOwnTexts([]); return out; }
    const rows = await readRecentChatMessages(chat, limit || 200);
    let lastAiTs = 0;
    for (const m of rows) {
      if (!m || m.isHidden) continue;
      if (m.type !== 'room_say' && m.type !== 'room_autonomy') continue;
      const ts = Number(m.timestamp) || 0;
      if (ts > lastAiTs) lastAiTs = ts;
    }
    const own = [];
    const petLines = [];
    for (const m of rows) {
      if (!m || m.isHidden) continue;
      const ts = Number(m.timestamp) || 0;
      if (m.type === 'room_say') {
        const t = cleanThought(m.content);
        if (t) own.push(t);
      } else if (m.type === 'pet_say') {
        // fresh = 在他上一轮之后说的 (还没有上一轮 → 全算)
        if (ts > lastAiTs) {
          const t = String(m.content || '').trim();
          if (t) petLines.push({ who: m.petName || m.senderName || '宠物', text: t, patrol: !!m.patrol });
        }
      }
    }
    out.own = mergeOwnTexts(own);
    out.petLines = petLines.slice(-6);
    out.lastAiTs = lastAiTs;
    return out;
  }

  /**
   * 这句话是不是在重复 (跟自己以前说过的太像 / 只是在复述宠物刚说的话)。
   * @returns {string} 撞上的那句原文; 没撞上返回 ''
   */
  function findEcho(text, patrol) {
    const t = cleanThought(text);
    if (!t) return '';
    const own = (patrol && Array.isArray(patrol.own)) ? patrol.own : [];
    for (const prev of own) {
      if (isTooSimilar(t, prev)) return prev;
    }
    const pets = (patrol && Array.isArray(patrol.petLines)) ? patrol.petLines : [];
    for (const q of pets) {
      if (q && q.text && isTooSimilar(t, q.text)) return q.text;
    }
    return '';
  }

  /** 上一轮巡视的结果 → 给下一轮看的一段 (让它知道什么做成了、什么没做成, 别原样重来)。 */
  function formatLastTickBlock(t) {
    if (!t) return '';
    const lines = ['【你上一轮做了什么 —— 这一轮别重来一遍, 也别原样重复那句话】'];
    const acts = Array.isArray(t.actions) ? t.actions : [];
    if (!acts.length) {
      lines.push('- 上一轮你只说了话, 没做任何动作。');
    } else {
      for (const a of acts) {
        if (a && a.ok) {
          lines.push('- 做成了：' + (a.label || '做了件事'));
        } else if (a && a.skipped === 'user_watching') {
          lines.push('- 没做成：' + (a.intent || a.label || '那件事') + '（用户正看着这间屋，这轮不能换房间）');
        } else {
          lines.push('- 没做成：' + ((a && (a.intent || a.label)) || '那件事')
            + '（' + ((a && (a.error || a.reason || a.skipped)) || '没成功') + '）'
            + (a && a.fid ? ' —— 这件做不成, 别再挑它 (' + a.fid + (a.inter ? ' / ' + a.inter : '') + ')' : ''));
        }
      }
    }
    if (t.text) lines.push('- 上一轮你说过：「' + t.text + '」');
    lines.push('→ 这一轮换一件【能做成】的事做（上一轮没做成的、或刚做成的那件，别再原样挑一遍），说的话也要跟上一轮不一样。');
    return lines.join('\n');
  }

  /**
   * 「宠物刚说了什么」—— 只取他上一轮之后的新话 (2026-12-30)。
   *
   * ⚠️ 消息真源是 messageStore (chat.history 已经被拆表了, 只剩个窗口缓存)。
   *
   * @param {object} chat
   * @param {number} [limit] 最多几条 (默认 6)
   * @param {{patrol?:object}} [options] 已经 loadRecentPatrol 过就传进来, 不重复读库
   */
  async function formatRecentPetSpeech(chat, limit, options) {
    if (!chat) return '';
    const o = options || {};
    const patrol = o.patrol || await loadRecentPatrol(chat);
    const lines = [];
    for (const m of (patrol.petLines || [])) {
      // patrol:true = 它巡视时播报的"我走到哪了"; 否则是它主动跟人说话
      lines.push('- 「' + m.who + '」' + (m.patrol ? '播报：' : '说：') + '「' + m.text + '」');
    }
    if (!lines.length) return '';
    const n = Math.max(1, Number(limit) || 6);
    return '【宠物刚说的话】(就在你上一轮之后说的)\n' + lines.slice(-n).join('\n')
      + '\n（它就在这屋里。它跟你说话的时候, 你可以应一声 —— 但要用【你自己的话】, 别复述、别照抄它的话, 也别只喊它的名字。）';
  }

  function formatSelfState(state, companion, petName) {
    const roomId = (state && state.scene && state.scene.id)
      || (companion && companion.current_room) || '';
    const lines = [];
    lines.push('# 你现在的状态');
    // 2026-12-29: 「我在哪」按【我自己的坐标】说, 不按「小镇开着没」。
    //   (小镇常驻后台以后, 「开着」和「我在镇上」彻底分开了。)
    //   ⚠️ 不报屋子的坐标 —— 2D 沙盒里那个小人还停在原地, 报了会骗自己。
    if (selfInTown(companion)) {
      lines.push('- 你现在人**在蘑菇小镇**（从花园的花拱门出去的那个露天小镇），不在屋子里。');
    } else {
      lines.push('- 你在**' + (roomLabel(roomId) || '屋里') + '**（' + (roomId || '?') + '）。');
    }
    if (isSleepingState(companion)) {
      lines.push('- 你正躺在床上睡着 (状态: 正在睡觉)。');
    } else {
      const act = (companion && companion.activity) || 'idle';
      lines.push('- 你现在' + (ACTIVITY_LABELS[act] || act) + ', 没在做别的事。');
    }
    const petLine = formatPetState(state, petName);
    if (petLine) lines.push(petLine);
    return lines.join('\n');
  }

  /** 现在的钟点 + 白天黑夜 —— AI 得知道夜里该去睡。 */
  function formatClock() {
    const now = new Date();
    const h = now.getHours();
    const clock = String(h).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    let period = '深夜';
    if (h >= 5 && h < 11) period = '早上';
    else if (h >= 11 && h < 14) period = '中午';
    else if (h >= 14 && h < 18) period = '下午';
    else if (h >= 18 && h < 23) period = '晚上';
    return '- 现在是 ' + period + ' ' + clock + (isSleepTime() ? ' (该睡了)' : '');
  }

  function isSleepTime() {
    const settings = (window.state && window.state.globalSettings) || {};
    if (settings.inAppProactiveSleepEnabled === false) return false;
    const start = (typeof settings.inAppProactiveSleepStartHour === 'number'
      && settings.inAppProactiveSleepStartHour >= 0 && settings.inAppProactiveSleepStartHour <= 23)
      ? settings.inAppProactiveSleepStartHour : DEFAULT_SLEEP_START_HOUR;
    const end = (typeof settings.inAppProactiveSleepEndHour === 'number'
      && settings.inAppProactiveSleepEndHour >= 0 && settings.inAppProactiveSleepEndHour <= 23)
      ? settings.inAppProactiveSleepEndHour : DEFAULT_SLEEP_END_HOUR;
    const hour = new Date().getHours();
    if (start === end) return false;
    if (start < end) return hour >= start && hour < end;
    return hour >= start || hour < end;
  }

  function currentChat() {
    // ⚠️ 同一个坑 (2026-12-09): 后台自主生活也是从桌面这条路过来的,
    //    state.activeChatId 经常是空的 → 以前这里直接 return null,
    //    "AI 在用户不在时继续自己生活"这件事就整个停摆
    //    (控制台只写一行「没有当前会话, 跳过」, 表面看什么都没发生)。
    //    现在统一走 room-host.js 的 resolveRoomChat(): 当前会话 → 最近聊过的那条。
    if (typeof window.gardenRoomResolveChat === 'function') {
      try { return window.gardenRoomResolveChat(); } catch (e) { /* 落到下面兜底 */ }
    }
    const state = window.state;
    if (!state || !state.chats || !state.activeChatId) return null;
    return state.chats[state.activeChatId] || null;
  }

  /**
   * 主聊天现在是不是在聊?
   *
   * 【用户原话】(2026-12-10)
   *   「主聊天在聊的时候停止巡视」「停止聊天五分钟就巡视」
   *
   * 判据 (两条都算「在聊」):
   *   ① AI 正在生成回复 —— window.isGenerating 那组全局标志 (ai-response.js:426 setGlobalAiGenerationFlags)
   *   ② 最后一条【真实对话】消息 (role = user / assistant) 距现在不到 chatPauseMin 分钟
   *
   * ⚠️ 播报消息 role='system' → 不算聊天活动。
   *    否则「AI 自己播报」会把巡视一直往后推 —— 自己把自己锁死。
   * @param {object} chat 当前会话
   * @param {object} config getConfig() 的结果
   * @returns {boolean} true = 正在聊, 这一轮别巡视
   */
  /** 最后一条【真实对话】消息的时间戳 (播报 system 不算); 没有就返回 0。 */
  function lastRealMessageAt(chat) {
    if (!chat) return 0;
    const role = chat.lastMessageRole || '';
    if (role !== 'user' && role !== 'assistant') return 0;
    const ts = Number(chat.lastMessageTimestamp || 0);
    return ts > 0 ? ts : 0;
  }

  /**
   * 2026-12-31: 最后一条【用户】消息的时间 —— 巡视节奏按「用户多久没说话」算,
   *   不按 AI 刚回了一句来算 (以前 AI 一回复, 计时又被重置)。
   */
  async function lastUserMessageAt(chat) {
    if (!chat) return 0;
    let rows = [];
    try { rows = await readRecentChatMessages(chat, 40); } catch (e) { rows = []; }
    for (let i = rows.length - 1; i >= 0; i--) {
      const m = rows[i];
      if (!m || m.isHidden) continue;
      if (m.role !== 'user') continue;
      return Number(m.timestamp) || 0;
    }
    return 0;
  }

  async function isMainChatBusy(chat, config) {
    // ① AI 正在回话
    if (window.isGenerating || window.inFlight || window.streaming || window.generating) return true;
    // ② 用户最后一条消息距今不到 chatPauseMin 分钟 (默认 10) → 算还在聊
    const ts = await lastUserMessageAt(chat);
    if (!ts) return false;
    const pauseMin = (config && typeof config.chatPauseMin === 'number')
      ? config.chatPauseMin : DEFAULT_CHAT_PAUSE_MIN;
    const min = (Date.now() - ts) / 60000;
    return min < pauseMin;
  }

  function clearChatResume() {
    if (chatResumeTimer) {
      clearTimeout(chatResumeTimer);
      chatResumeTimer = null;
    }
  }

  /** 激活首跑等小屋 ready 的上限 / 轮询间隔 */
  const ROOM_READY_WAIT_MS = 60000;
  const ROOM_READY_POLL_MS = 400;

  /**
   * 等小屋 ready (激活首跑用)。
   * 【用户 2026-12-10 问卷选「全放开」】打开就把小屋懒加载起来, 等它 ready 再跑一次。
   * @param {number} maxMs 最多等多久
   * @returns {Promise<boolean>} true = 已经 ready; false = 等超时
   */
  function waitForRoomReady(maxMs = ROOM_READY_WAIT_MS) {
    if (window.isGardenRoomReady && window.isGardenRoomReady()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        if (window.isGardenRoomReady && window.isGardenRoomReady()) {
          clearInterval(timer);
          resolve(true);
          return;
        }
        if (Date.now() - startedAt >= maxMs) {
          clearInterval(timer);
          resolve(false);
        }
      }, ROOM_READY_POLL_MS);
    });
  }

  /**
   * 停聊补跑: 算准「最后一条真实对话 + chatPauseMin」那一刻, 单独定一个一次性定时器。
   *
   * 【用户 2026-12-10】「后续最好做到最后一条消息之后5分钟就跑，PWA活着的时间真不长」
   *   以前只有 5 分钟的 setInterval 敲钟时才查门禁 —— 停聊之后实际要等 5~10 分钟,
   *   PWA 可能中途就被系统杀了。现在被门禁拦下时就把这一轮排到准点。
   *
   * ⚠️ 定时器到点时照常走 runTick() 的全套检查 (门禁 / 小屋就绪 / 夜里睡着) ——
   *    用户要是又聊上了, 到点那次照样会被拦下来并重新排。
   */
  async function scheduleChatResume(chat, config) {
    clearChatResume();
    const pauseMin = (config && typeof config.chatPauseMin === 'number')
      ? config.chatPauseMin : DEFAULT_CHAT_PAUSE_MIN;
    const ts = await lastUserMessageAt(chat);
    let delayMs;
    if (ts) {
      // +0.5 秒, 免得正好踩在边界上又被判成「还在聊」
      delayMs = (ts + pauseMin * 60000) - Date.now() + 500;
      if (delayMs < 1000) delayMs = 1000;
    } else {
      // AI 正在生成中, 还没有「最后一条消息」→ 20 秒后再看一眼
      delayMs = 20000;
    }
    chatResumeTimer = setTimeout(() => {
      chatResumeTimer = null;
      Promise.resolve(runTick())
        .catch(e => console.warn('[花园小屋] 停聊补跑失败:', (e && e.message) || e));
    }, delayMs);
    console.log(`[花园小屋] 已排停聊补跑: ${Math.round(delayMs / 1000)} 秒后 (停聊满 ${pauseMin} 分钟就跑)`);
  }

  // ---------------------------------------------------------------- 解析

  /**
   * 把 LLM 的输出拆成「一句话」+「几个动作」。
   *
   * 期待它输出 330 那种数组:
   *   [{"type":"text","content":"我坐这儿歇会儿。"},
   *    {"type":"room_action","action":"use","furniture_id":"sofa","interaction":"sit"}]
   * 退化时按纯文本抠 (容错跟宠物屋一个思路)。
   */
  function parseAutonomy(raw) {
    // 2026-12-30 (第三轮): dropped = 写了 room_action 但认不出的原样片段 (补问时点给模型看)
    const out = { text: '', actions: [], dropped: [] };
    let cleaned = String(raw == null ? '' : raw).trim();
    if (!cleaned) return out;

    cleaned = cleaned
      .replace(/^\s*```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .trim();

    let arr = null;
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) arr = parsed;
    } catch (e) { /* 下面再兜 */ }
    if (!arr) {
      const m = cleaned.match(/\[[\s\S]*\]/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          if (Array.isArray(parsed)) arr = parsed;
        } catch (e) { /* noop */ }
      }
    }

    const directive = window.RoomActionDirective;
    if (arr) {
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        if (item.type === 'text' || item.type === 'voice_message') {
          out.text += (out.text ? '\n' : '') + String(item.content || '');
        } else if (item.type === 'pet_action') {
          // 2026-12-20: 宠物喂食 —— 跟 room_action 是两套,
          //   不能丢给 RoomActionDirective (它只认 move/use/say/enter/stop)。
          const one = normalizePetAction(item);
          if (one) out.actions.push(one);
        } else if (item.type === 'room_action' || item.action) {
          let one = null;
          if (directive && typeof directive.parseFragment === 'function') {
            try { one = directive.parseFragment(JSON.stringify(item)); } catch (e) { one = null; }
          }
          // 2026-12-30 (第三轮): 标准解析认不出 → 兜底救一下 (「action 写了动词 / 少了 action 字段」这类)
          if (!one) one = rescueAction(item, directive);
          if (one && one.action === 'say') {
            // 巡视里的「行动」只有 use / pet_action / move(镇上) / enter。
            // 模型写成 action:"say" → 播报行动时没词可播, 用户看到的就是「只有话没有动作」。
            // 所以把 say 当台词 (没 text 时), 不算动作 → 后面会补问一个真正的动作。
            if (!out.text && one.text) out.text = one.text;
            one = null;   // 下面 else 里照常记进 dropped
          }
          if (one) out.actions.push(one);
          else {
            // 认不出的动作别静默丢掉 —— 记下来, 补问时原样点给模型看
            try { out.dropped.push(JSON.stringify(item).slice(0, 140)); } catch (e) { /* ignore */ }
          }
        }
      }
    }

    if (!arr) {
      // 纯文本 → 抠指令 (模型偶尔不按 JSON 写)
      if (directive && typeof directive.extract === 'function') {
        const r = directive.extract(cleaned);
        out.actions = r.actions || [];
        out.text = r.text || '';
        if (!out.actions.length && /room_action/i.test(cleaned)) {
          out.dropped.push(String(cleaned).slice(0, 140));
        }
      } else {
        out.text = cleaned;
      }
    }

    // 模型偶尔把 pet_action 写成 Python 元组塞进 text 里
    //   「…我抱它起来玩会儿。(pet_action, action='play', pet='张玄楼（安安）')」
    //   → 复用宠物屋那套括号扫描解析器 (modules/pet-action-directive.js),
    //     顺手把指令文字从台词里剥掉, 不然会原样露给用户看。
    if (out.text && window.PetActionDirective && typeof window.PetActionDirective.extract === 'function') {
      try {
        const pr = window.PetActionDirective.extract(out.text);
        if (pr && Array.isArray(pr.actions) && pr.actions.length) {
          for (const a of pr.actions) {
            const one = normalizePetAction(a);
            if (one) out.actions.push(one);
          }
          out.text = pr.text || '';
        }
      } catch (e) { /* 解析失败不影响这一轮 */ }
    }

    out.text = String(out.text || '').trim();
    return out;
  }

  /**
   * 兜底认一下「模型写了动作、但写法不在 RoomActionDirective 那套里」的条目。
   *
   * 2026-12-30 (第三轮): 用户说「完全没有行动小字」—— 说明模型给的动作
   * (或者它以为给了) 在解析这一步被静默丢了。RoomActionDirective.parseFragment
   * 只认 move/use/say/enter/stop, 模型若写成 action:"sit" / "water" / "go"
   * 或者干脆没写 action 只写了 furniture_id+interaction → 整条 null 丢掉。
   * 这里按字段反推回标准动作; 认不出返回 null (调用方记进 dropped)。
   */
  const USE_VERBS = {
    sit: 'sit', sit_down: 'sit', sleep: 'sleep', lie: 'sleep', lie_down: 'sleep',
    bathe: 'bathing', bath: 'bathing', shower: 'bathing',
    cook: 'cook', water: 'water', fertilize: 'fertilize', harvest: 'harvest', pick: 'harvest',
    watch_tv: 'watch_tv', tv: 'watch_tv', read: 'read', arrange: 'arrange', flower: 'arrange',
    fish: 'fish', fishing: 'fish', wash: 'wash', clean: 'clean'
  };

  function rescueAction(item, directive) {
    if (!item || typeof item !== 'object') return null;
    const act = String(item.action || item.act || '').trim().toLowerCase();
    const fid = String(item.furniture_id || item.furnitureId || item.furniture || '').trim();
    const inter = String(item.interaction || item.interact || '').trim();
    // ① 干脆没写 action, 只写了家具 + 交互 → 就是一次 use
    if (fid && inter) return { action: 'use', furnitureId: fid, interaction: inter };
    // ② action 写成了具体交互动词 (sit / water / go …) + 家具 id
    if (fid && USE_VERBS[act]) return { action: 'use', furnitureId: fid, interaction: USE_VERBS[act] };
    // ③ 去镇上 / 走过去: target 对象
    if (item.target && typeof item.target === 'object') {
      const t = Object.assign({}, item.target);
      if (t.placeId && !t.place_id) t.place_id = t.placeId;
      if (t.kind === 'place' && t.place_id) return { action: 'move', target: t };
      if (t.kind === 'furniture') {
        const tf = t.furniture_id || t.furnitureId || fid;
        if (tf) return { action: 'move', target: { kind: 'furniture', furniture_id: tf } };
      }
    }
    // ④ 换房间 / 回屋: 给了房间名 (含中文) 或门 id
    const rawRoom = String(item.room_id || item.roomId || item.room || '').trim();
    const roomId = rawRoom && directive && typeof directive.roomIdFromText === 'function'
      ? directive.roomIdFromText(rawRoom) : '';
    const doorId = String(item.door_id || item.doorId || '').trim();
    if (roomId) return { action: 'enter', doorId: doorId, roomId: roomId };
    if (fid) return { action: 'use', furnitureId: fid, interaction: inter };
    return null;
  }

  /**
   * 把 AI 写的 pet_action 归一成内部动作。
   *
   * ⚠️ 巡逻这边【只允许 feed】(用户 2026-12-20 要的是「饿了可以喂一喂」)。
   *    陪玩/摸摸在聊天里本来就有 pet_action, 不在这里扩范围。
   *
   * @returns {{action:'pet_action', petAction:'feed', pet:string}|null}
   */
  function normalizePetAction(item) {
    if (!item || typeof item !== 'object') return null;
    const act = String(item.action || item.petAction || '').trim().toLowerCase();
    if (act !== 'feed') return null;
    return {
      action: 'pet_action',
      petAction: act,
      pet: String(item.pet || item.pet_name || item.petName || '').trim()
    };
  }

  // ---------------------------------------------------------------- 后台活动 API

  /**
   * 后台活动槽位解析出来的配置, 是不是其实就是主 API (没单独配过)。
   * 用来给用户一句准话 —— 不然他以为在省主 API, 其实一直在烧。
   */
  async function isEffectivelyMainApi(resolved) {
    try {
      if (typeof window.resolveApiSlotConfig !== 'function') return false;
      // applyPool:false —— 比对的时候别去动主槽位的 Key 池轮询游标
      const main = await window.resolveApiSlotConfig('main', { applyPool: false });
      if (!main || !resolved) return false;
      return main.proxyUrl === resolved.proxyUrl
        && main.apiKey === resolved.apiKey
        && main.model === resolved.model;
    } catch (e) {
      return false;
    }
  }

  /**
   * 取「后台活动」槽位的 API 配置。
   *
   * 【用户原话】(2026-12-08)
   *   「每十分钟一次巡视, 每次都调主API遭不住,
   *    先只给和用户聊天的时候调主API, 后台自主巡视的时候调后台活动API算了」
   *
   * 写法照 modules/pet-speech.js 的 resolveApiConfig() ——
   *   宠物屋每 15 分钟自己嘟囔也是走后台活动槽位, 不是主 API。
   *
   * 链: 后台活动槽位 → 老字段 background* → 主 API (兜底)
   */
  async function resolveBackgroundApi() {
    const cfg = (window.state && window.state.apiConfig) || {};
    let resolved = null;
    try {
      if (typeof window.resolveApiSlotConfig === 'function') {
        resolved = await window.resolveApiSlotConfig('background');
      }
    } catch (e) {
      console.warn('[花园小屋] 解析后台活动 API 槽位失败:', (e && e.message) || e);
    }

    if (resolved && resolved.proxyUrl && resolved.apiKey && resolved.model) {
      const sameAsMain = await isEffectivelyMainApi(resolved);
      if (sameAsMain) {
        console.warn('[花园小屋] ⚠️「后台活动」API 还没单独配过, 这一轮其实还是主 API。'
          + ' 去 API 设置 → 后台活动 槽位 单独挑一个便宜的预设, 才真省钱。');
      }
      return {
        proxyUrl: resolved.proxyUrl,
        apiKey: resolved.apiKey,
        model: resolved.model,
        sameAsMain: sameAsMain
      };
    }

    if (cfg.backgroundProxyUrl && cfg.backgroundApiKey && cfg.backgroundModel) {
      return {
        proxyUrl: cfg.backgroundProxyUrl,
        apiKey: cfg.backgroundApiKey,
        model: cfg.backgroundModel,
        sameAsMain: false
      };
    }

    return {
      proxyUrl: cfg.proxyUrl,
      apiKey: cfg.apiKey,
      model: cfg.model,
      sameAsMain: true
    };
  }

  /**
   * 夜里要不要跳过这一轮。
   *
   * 【2026-12-10 改】以前一到夜里 (23:00~08:00) 就整轮 return ——
   *   AI 一到夜里就冻住, 既没法自己上床, 也没法「选择继续睡」。
   *   现在只有一种情况跳过: 【它已经在睡】——
   *   睡着时别叫醒它 (也省一次后台 API), 它就这么接着睡;
   *   醒着的时候照常问它要干什么 (提示词里会告诉它夜深了, 该上床了)。
   */
  function shouldSkipNightTick(companion) {
    return isSleepTime() && isSleepingState(companion);
  }

  // ---------------------------------------------------------------- 调 LLM

  /**
   * 自主生活这一轮的提示词。
   *
   * 【用户原话】(2026-12-10)
   *   「你给AI写个提示词, 告诉它现在是你在花园小屋里独自生活, user现在不在,
   *    你应该自己决定现在做什么事, 但每次必须选择一个房间和交互,
   *    当然如果在睡觉, 还可以继续选择睡觉继续睡」
   *
   * 三件事必须都在提示词里:
   *   ① 身份: 你在自己住的小屋里过日子, 用户不在, 没人等你回话
   *   ② 规矩: 每轮必须挑「一个房间 + 那间房里一件东西的交互」, 只能挑一个
   *   ③ 分支: 正在睡觉时, 「继续睡」是合法选项 (还是那张床的 sleep)
   *
   * 2026-12-20 加了第四条: 宠物饿了可以喂 (pet_action) —— 用户原话
   *   「那个宠物饿了就可以喂一喂」。宠物状态由 petText 带进来。
   *
   * @param {{scene:string, visible:boolean, houseMapText:string, selfState:string, clock:string, petText?:string, cookText?:string}} p
   * @returns {string}
   */
  function buildAutonomyPrompt(p) {
    const visible = !!(p && p.visible);
    // ---- 2026-12-30: 防重复 / 上一轮结果 / 重试说明 (见上方「防重复」注释) ----
    const retryNote = (p && p.retryNote)
      ? ('\n【重说一遍】你上一版说「' + p.retryNote + '」—— 这句话之前已经说过（或者只是在照抄宠物的话）, 不能再原样说。'
        + '这一轮换一句话, 换一个角度说此刻心里想的事, 最好顺手换件事做。\n')
      : '';
    // 2026-12-30: 模型只给了动作、没写 text → 补问一次 (每一轮都必须有一句心里话)
    const missingTextNote = (p && p.missingText)
      ? ('\n【还差一句心里话】你上一版只交了动作, 忘了写 text —— 每一轮都必须有一句心里话, 不能只做动作不说话。'
        + '这一轮记得把 text 补上: 一句简短的心里话, 跟以前说过的、宠物说过的都不一样。\n')
      : '';
    // 2026-12-30 (第二轮): 模型只给了心里话、没给动作 → 补问一次 (一次巡视 = 一句话 + 一个行动)
    const badAction = (p && p.badAction) ? String(p.badAction).slice(0, 140) : '';
    const noActionNote = (p && p.noAction)
      ? ('\n【你上一版只说了话, 没给出动作】'
        + (badAction ? ('（你写的动作「' + badAction + '」格式不对 —— 没认出来, 等于没做。）') : '')
        + '—— 一次巡视 = 一句话 + 一个行动, 光说话不算。'
        + '这一轮必须给出【一个】动作 (room_action 或 pet_action), 而且要从上面「这屋都有啥」里挑一件【现在就能做】的。'
        + '动作必须照这个格式原样写: {"type":"room_action","action":"use","furniture_id":"家具id","interaction":"交互名"}'
        + ' (去镇上用 move + target.place_id, 喂宠物用 pet_action)。\n')
      : '';
    // 2026-12-31: 宠物刚对你说过话 → 这一轮开口就直接回它 (不是心里话)
    const petReplyTo = (p && p.petReplyTo && p.petReplyTo.text)
      ? ('\n【宠物「' + (p.petReplyTo.petName || '宠物') + '」刚对你说了话 —— 这一轮你的 text 就直接回它】\n'
        + '- 它刚才对你说：「' + String(p.petReplyTo.text) + '」\n'
        + '- 这一轮你写的 text 就是【直接对它说的话】(不是心里嘀咕, 也不是对用户说): 像平时跟它说话那样接一句, 1~2 句, 口语; 别复述它的话, 别只喊它名字, 别写成汇报。\n'
        + '- 动作照常也要挑一个 (照下面的规矩)。\n')
      : '';
    const recentList = (p && Array.isArray(p.recentTexts)) ? p.recentTexts.filter(Boolean) : [];
    const recentBlock = recentList.length
      ? ('【你前几轮说过的话 —— 这一轮别再说一样的】\n'
        + recentList.map(function (t) { return '- 「' + t + '」'; }).join('\n')
        + '\n（上面都是你自己之前说过的。这一轮的话要跟它们不一样 —— 别原样重复, 也别换个说法说同一句; 换一件事、换一个念头说。）\n\n')
      : '';
    const lastTickText = formatLastTickBlock(p && p.lastTick);
    return `【花园小屋 · 你自己过日子】

现在不是「等用户来找你说话」—— 是**你自己住在这间小屋里**, 屋里只有你一个人。
用户${visible ? '就站在你旁边看着你' : '这会儿不在家, 屋里就你一个'}。
没有人在等你回话, 你自己决定接下来做什么。
${visible ? '（用户就在旁边 —— 这一轮就留在现在这间屋里做, 别换房间。）' : '（你自己说了算, 想在哪间屋过日子就在哪间屋。）'}
${retryNote}${missingTextNote}${noActionNote}${petReplyTo}

${(p && p.scene) || ''}

${(p && p.selfState) || ''}

${(p && p.clock) || ''}

${(p && p.houseMapText) || ''}

${(p && p.petText) || ''}

${(p && p.petSayText) || ''}

${(p && p.cookText) || ''}

${(p && p.vaseText) || ''}

${(p && p.compostText) || ''}

${(p && p.flowerText) || ''}

${(p && p.fishText) || ''}

${(p && p.townOpen) ? `【蘑菇小镇 —— 你现在${(p && p.selfInTown) ? '人就在镇上' : '人在屋里, 小镇在你家花园的花拱门外, 你能走过去'}】
- 上面「蘑菇小镇」那张表里列了镇上的地点, 你可以挑一个走过去
  (move + place_id, 只能从那张表里挑, 别自己编 id)。
- 走过去【不算换房间】—— 用户看着你也不会切画面, 所以旁边有人也能走。
- 走到门口看看、在镇上溜一圈、顺路说句话, 都算这一轮的事。
- ⚠️ 镇上没有「用家具 / 换房间」(use / enter 在镇上没用), 想干活还是回屋里。
- 去镇上【不用谁叫你】—— 你自己想去就可以去, 这是你自己的生活; 待够了想干活, 再自己走回花拱门回屋。
${(p && p.selfInTown) ? '- ⚠️ 你现在人就在镇上, 镇上的 move 只能在镇上走。**想回屋干活**, 先发一个 enter 指令走回花园:\n  [{"type":"text","content":"回屋去。"},{"type":"room_action","action":"enter","room_id":"garden"}]\n  回到花园之后, 下一轮再进别的房间; 人在镇上时直接 use 屋里的家具是做不成的。' : '- ⚠️ 你现在还在屋里 —— 你去镇上, 就是走出花拱门; 屋里那个「你」就不在了 (你只有一个人, 不能同时在两个地方)。'}
` : ''}
${lastTickText ? lastTickText + '\n\n' : ''}${recentBlock}【这一轮你要做什么 —— 你自己定, 但有几条死规矩】
1. **必须挑一件事做, 只能挑一个**: 要么挑一个房间 + 那间房里一件东西的交互,
   要么（宠物饿了的时候）去喂宠物${(p && p.townOpen) ? ', 要么去镇上某个地点走一趟' : ''}。
   屋里的东西只能从上面「这屋都有啥」那张表里挑 —— 别自己编家具名。
2. 别站着发呆: 走过去、坐下、躺下、泡个澡, 像个真住在屋里的人那样过日子。
3. **必须写一句你此刻的【心里话】** —— 为什么想做这件事 / 你心里在想什么。
   最多一句, 要短, 像心里嘀咕一句; 别写成对用户说的话, 也别写汇报。
   **每一轮说的话都要不一样** —— 不许跟上面「你前几轮说过的话」重复, 也别换个说法说同一句。
   ⚠️ **text 是必写的, 不能只做动作不说话** —— 每一轮都要有一句心里话。
4. **宠物饿了就去喂它** —— 上面「你的宠物」里写着「它饿了」的那只,
   这一轮可以喂它。没写「饿了」的别喂 (喂了它不吃, 白费粮食)。
5. **宠物跟你说话 → 你要用你自己的话应它一声** ——
   上面「宠物刚说的话」里的话, 还有上面聊天历史里那些以「[宠物 名字]」开头的消息,
   都是宠物在跟你说的话 (不是用户说的)。它跟你说话的时候, 心里话里要用【你自己的话】接一句
   (它说想玩, 你就应它; 它说饿了, 你就去看看它; 它说想去哪, 你也可以过去)。
   ⚠️ 不许照抄、复述它的话, 也别只喊它的名字 —— 那不算回应, 只是学舌。它没说话就别硬接;
   同一句它只说了一遍, 也别每轮都重复应。
6. **说话和做事都要换新的** —— 上面「你上一轮做了什么」里已经做成的事, 别再原样做一遍;
   上一轮没做成的那件, 这一轮换一件【能做成】的事 (别对着做不成的事一遍遍重试)。

【如果你正在睡觉】
- 你现在躺在床上睡着的话, 这一轮可以选「继续睡」——
  还是那张床的 sleep, 只是接着睡, 不用起来。
- 睡够了就换件事做 (换个房间、坐坐、泡个澡都算)。

只输出严格 JSON 数组, 格式跟平时回复一样:
[{"type":"text","content":"你此刻心里的一句嘀咕"},{"type":"room_action","action":"use","furniture_id":"表里的家具id","interaction":"表里的交互名"}]

喂宠物时用这个 (动作只发一个, 二选一):
[{"type":"text","content":"我去看看它。"},{"type":"pet_action","action":"feed","pet":"宠物名"}]

${(p && p.townOpen) ? `去镇上某个地点时用这个 (place_id 用上面表里写的那个):
[{"type":"text","content":"我去镇上转一圈。"},{"type":"room_action","action":"move","target":{"kind":"place","place_id":"表里的地点id"}}]

` : ''}要求:
- 动作只发一个: 要么用 use 干屋里的活, 要么用 pet_action 喂宠物${(p && p.townOpen) ? ', 要么用 move 去镇上某个地点' : ''}。
- furniture_id 和 interaction 必须跟上面表里**原样一样** (英文原名, 不要翻译, 不要自己编)。
- pet 填上面「你的宠物」里写的那个名字。
- 一次巡视 = **一句话 + 一个行动**: 不许空数组, 不许只说不做, 也不许只做动作不给 text —— **心里话每轮必写一句**, 动作也必须有一个。
- 说的话每一轮都要不一样; 宠物说过的话 (上面「宠物刚说的话」和历史里 [宠物 名字] 的消息) 要用你自己的话应, 不许复述。`;
  }

  /**
   * 问一次后台活动 API: 让 AI 决定这会儿在屋里干什么。
   *
   * ⚠️ 走【后台活动槽位】不是主 API (用户 2026-12-08 拍板:
   *    「先只给和用户聊天的时候调主API, 后台自主巡视的时候调后台活动API」)
   *
   * ⚠️ 但【上下文一个字没少】(用户 2026-12-08 补充:
   *    「巡视也给全套, 我只是换API, 不是要精简内容」)
   *   → 还是用 buildProactiveContext 那套完整的:
   *     人设 / 预置提示词 / 记忆 / 世界书 / 多层总结 / 关联记忆 / 亲属卡 / 表情包 / 历史
   *   → 只把【发请求的地址/密钥/模型】换成后台活动槽位。
   *
   * 【2026-12-10 提示词重写】用户原话:
   *   「你给AI写个提示词, 告诉它现在是你在花园小屋里独自生活, user现在不在,
   *    你应该自己决定现在做什么事, 但每次必须选择一个房间和交互,
   *    当然如果在睡觉, 还可以继续选择睡觉继续睡」
   *   → 提示词里加了三样东西:
   *     ① 「你自己过日子」的身份 (不是等用户搭话的助手)
   *     ② 全屋清单 (每间房 + 能交互的家具) —— 以前只给当前这间房, AI 选不了别的房间
   *     ③ 「正在睡觉 → 这一轮可以选继续睡」这条明确的分支
   *
   * @param {object} chat 当前会话
   * @param {{state?:object, companion?:object, houseMap?:Array}} info 小屋现状
   * @param {{patrol?:object, retryNote?:string, missingText?:boolean, noAction?:boolean}} [extra] 2026-12-30: 防重复素材 (最近记录 / 重试说明 / 心里话补问 / 动作补问)
   */
  async function askLLM(chat, info, extra) {
    if (typeof window.buildProactiveContext !== 'function') {
      throw new Error('buildProactiveContext 不可用 (ai-group.js 可能没加载)');
    }

    // 先刷新一次小屋现状, 让 AI 知道现在屋里有啥、自己站在哪
    let scene = '';
    try {
      if (typeof window.gardenRoomRefreshContext === 'function') {
        await window.gardenRoomRefreshContext();
      }
      if (typeof window.gardenRoomContext === 'function') {
        scene = window.gardenRoomContext() || '';
      }
    } catch (e) { /* ignore */ }

    // 上下文: 主聊天框那套完整的 (人设/记忆/世界书/多层总结/关联记忆/亲属卡/表情包)
    // 🔴 2026-12-30: purpose:'room-autonomy' —— 上下文一个字不少, 但 systemPrompt 换成
    //   「你自己在花园小屋里过日子 + 只输出 JSON 数组」那一份。
    //   以前复用主动消息的 systemPrompt (要求只输出 text/sing_song 的 JSON 对象 +
    //   「给用户发一条消息」) → 跟这里的 JSON 数组 + room_action 打架 → 常常只说话不动作。
    const ctx = await window.buildProactiveContext(chat, { queryText: '花园小屋自主生活', purpose: 'room-autonomy' });

    const visible = !!(window.isGardenRoomVisible && window.isGardenRoomVisible());
    // 2026-12-26: 宠物的名字【以用户填的为准】—— 先 await 宿主身份拿一次。
    //   (沙盒报上来的 display_name 偶尔是空的 → 以前会兜底成硬编码的「渺渺」。)
    let petName = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const identity = await window.gardenRoomIdentity();
        petName = (identity && identity.pet && identity.pet.name) || '';
      }
    } catch (e) { /* ignore */ }
    // 2026-12-20: 宠物现状 (谁饿了) —— 读不到就这一段不出现, 不影响巡视
    const petInfo = await fetchPetNestStatus();
    // 2026-12-30: 防重复素材 —— 自己前几轮说过的话 / 只取上一轮之后宠物的新话 / 上一轮结果
    const ex = extra || {};
    const patrol = ex.patrol || await loadRecentPatrol(chat);
    // 2026-12-30 (第二轮): 用户正看着这间屋时, 家具清单【只列这间房】——
    //   兜底而已 (别把 user_watching 当成死循环的根因): 正常巡视时用户已退出小屋,
    //   visible=false → 这里传空串 → 照旧给全屋清单, 跨房动作照常换房再干。
    const inTown = selfInTown(info && info.companion);
    const curRoomId = (info && info.state && info.state.scene && info.state.scene.id)
      || (info && info.companion && info.companion.current_room) || '';
    const prompt = buildAutonomyPrompt({
      scene: scene,
      visible: visible,
      houseMapText: formatHouseMap(info && info.houseMap, (visible && !inTown) ? curRoomId : ''),
      selfState: formatSelfState(info && info.state, info && info.companion, petName),
      clock: formatClock(),
      petText: formatPetNestStatus(petInfo),
      petSayText: await formatRecentPetSpeech(chat, 6, { patrol: patrol }),
      recentTexts: patrol.own,
      lastTick: lastTickInfo,
      retryNote: ex.retryNote || '',
      // 2026-12-30: 上一版只给了动作没写心里话 → 补问时让提示词点名要 text
      missingText: !!ex.missingText,
      // 2026-12-30 (第二轮): 上一版只说了话没给动作 → 补问时点名要一个动作
      noAction: !!ex.noAction,
      // 2026-12-30 (第三轮): 上一版写了动作但认不出 → 补问时把原样贴给模型看
      badAction: ex.badAction || '',
      // 2026-12-31: 宠物刚说过话 → 这一轮开口直接回它
      petReplyTo: ex.petReplyTo || null,
      cookText: formatCookStatus(window.gardenRoomCookStatus ? window.gardenRoomCookStatus() : null),
      vaseText: formatVaseStatus(window.gardenRoomVaseStatus ? window.gardenRoomVaseStatus() : null),
      compostText: formatCompostStatus(window.gardenRoomCompostStatus ? window.gardenRoomCompostStatus() : null),
      flowerText: formatFlowerCatalog(window.gardenRoomFlowerCatalog ? window.gardenRoomFlowerCatalog() : null),
      fishText: formatFishPondStatus(window.gardenRoomFishPondStatus ? window.gardenRoomFishPondStatus() : null),
      // 2026-12-29: 小镇【可用】(不是「开着」) → 提示词里允许「去镇上某个地点」作为这一轮的事
      //   ⚠️ 语义变了: 小镇现在是常驻后台的, 「开着」不再代表 AI 在镇上。
      //   townOpen = 「小镇可去」(地点表拿得到); selfInTown = 「我自己已经在镇上」。
      //   (地点清单本身在 scene 里, 由 room-host 的 gardenRoomContext 带进来)
      townOpen: !!townStatus(),
      // ⚠️ 2026-12-29 bugfix: 这里【没有】名为 companion 的变量 —— askLLM 的入参是 info,
      //   屋里那个人的记录在 info.companion 里。
      //   之前误写成 selfInTown(companion) → 每轮自主巡视都抛 ReferenceError
      //   「companion is not defined」→ 整轮直接中断 (AI 自主生活全废, 而且只在控制台报错)。
      selfInTown: inTown
    });

    const messages = [
      { role: 'system', content: ctx.systemPrompt },
      ...historyToMessages(ctx.history),
      { role: 'user', content: prompt }
    ];

    // 2026-12-30: 0.9 → 0.95 (跟宠物说话那条线一样, 稍微放开一点, 减少措辞趋同)
    return callBackgroundLLM(ctx, messages, 0.95);
  }

  /**
   * 2026-12-31: 用「后台活动」槽位发一次对话 (巡视 / 男娃直接回应宠物共用)。
   * @param {object} ctx buildProactiveContext 的返回值 (systemPrompt / proxyUrl / apiKey / model)
   * @param {Array} messages 完整 messages
   * @param {number} temperature
   * @returns {Promise<string>} 模型原始文本
   */
  async function callBackgroundLLM(ctx, messages, temperature) {
    const api = await resolveBackgroundApi();
    if (!api.proxyUrl || !api.apiKey || !api.model) {
      throw new Error('后台活动 API 没配置');
    }
    lastApiInfo = {
      model: api.model,
      sameAsMain: !!api.sameAsMain,
      host: String(api.proxyUrl).replace(/\/+$/, '').replace(/^https?:\/\//, '').split('/')[0]
    };

    const isGemini = String(api.proxyUrl || '').includes('generativelanguage.googleapis.com');
    const useMainApiProxy = !isGemini
      && typeof window.fetchViaOpenAICompatibleProxy === 'function'
      && typeof window.isMainApiProxyEnabled === 'function'
      && window.isMainApiProxyEnabled();
    const chatCompletionsUrl = `${String(api.proxyUrl).replace(/\/+$/, '')}/chat/completions`;

    const payload = { model: api.model, messages, temperature: (typeof temperature === 'number' ? temperature : 0.95) };

    let response;
    if (isGemini) {
      const toGeminiFn = window.toGeminiRequestData;
      if (typeof toGeminiFn === 'function') {
        const geminiConfig = toGeminiFn(api.model, api.apiKey, ctx.systemPrompt, messages.slice(1));
        response = await fetch(geminiConfig.url, geminiConfig.data);
      } else {
        response = await fetch(`${api.proxyUrl.replace(/\/+$/, '')}/v1beta/models/${api.model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: messages.slice(1) })
        });
      }
    } else if (useMainApiProxy) {
      response = await window.fetchViaOpenAICompatibleProxy({
        baseUrl: api.proxyUrl,
        targetPath: '/chat/completions',
        apiKey: api.apiKey,
        payload,
        method: 'POST'
      });
    } else {
      response = await fetch(chatCompletionsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${api.apiKey}` },
        body: JSON.stringify(payload)
      });
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`LLM 调用失败: ${response.status} ${errText.substring(0, 200)}`);
    }

    const data = await response.json();
    let rawContent;
    if (isGemini) {
      const parts = data?.candidates?.[0]?.content?.parts || [];
      rawContent = parts
        .filter(part => !part.thought)
        .map(part => part.text || '')
        .join('');
    } else {
      rawContent = data.choices?.[0]?.message?.content;
    }
    return String(rawContent || '');
  }

  // ---------------------------------------------------------------- 落历史

  /**
   * 往 330 聊天里写一条消息。
   *
   * ⚠️【必须走 messageStore】—— 聊天框的界面真相来源是 messageStore
   *    (renderChatInterface 读的是 messageStore.loadRecentMessages),
   *    只往 chat.history 里塞的话【界面上根本不显示】。
   *    (老代码 persistAutonomyMessage 就是这么写的 —— 白写, 界面上看不到。)
   *
   * 写法照 modules/proactive-wake.js (主动消息那条路)。
   */
  async function pushChatMessage(chat, msg) {
    if (!chat || !msg) return false;
    try {
      if (window.messageStore && typeof window.messageStore.addMessageToChat === 'function') {
        await window.messageStore.addMessageToChat(chat, msg);
      } else {
        if (!Array.isArray(chat.history)) chat.history = [];
        chat.history.push(msg);
        try {
          if (window.db && window.db.chats && window.db.chats.put) {
            // v0.2.60+ 已经拆表了 —— 写 chats 时不带 history
            const { history, ...cleanChat } = chat;
            await window.db.chats.put(cleanChat);
          }
        } catch (e) { /* ignore */ }
      }
    } catch (e) {
      console.warn('[花园小屋] 写聊天消息失败:', (e && e.message) || e);
      return false;
    }
    try {
      if (window.state && window.state.activeChatId === chat.id
        && typeof window.renderChatInterface === 'function') {
        window.renderChatInterface(chat.id);
      }
    } catch (e) { /* noop */ }
    return true;
  }

  /**
   * 把「他做了什么」拼成一句播报 —— 【第一人称, 自己的口吻】。
   *
   * 🔴 2026-12-11 用户原话 (实测截图):
   *   主聊天框里看见后台巡视做了什么, 主 API 不认为那是自己干的,
   *   会说「那是系统巡视按他上去的」, 太出戏。
   *   → 根因: 播报是 role:'system' + type:'narration',
   *     进 AI 历史时被转成「(ts) [旁白] （沈清越）走到卧室」——
   *     【旁白】= 第三方视角 = 「有人替我做了这件事」。
   *   → 改法: 播报正文改成【他自己讲自己做的事】(第一人称 + 心里话),
   *     并且用独立的 type (room_autonomy) —— ai-response.js 那边
   *     转成「(ts) 你走到卧室，躺到床上 —— 想睡一会儿」,
   *     一读就懂是自己干的, 不是旁白。
   *
   * 例: 「走到卧室，躺到粉色欧式大床上」
   *
   * @param {object} action 已解析的动作 {action:'use', furnitureId, interaction}
   * @param {Array} houseMap 全屋清单 (拿家具中文名 + 家具在哪间房)
   * @param {string} fallbackRoomId 家具不在清单里时用当前房间
   */
  function describeAutonomyAction(action, houseMap, fallbackRoomId, fromRoomId) {
    if (!action) return '';
    // 2026-12-30 (第四轮): 换房了就把出发地也写上 —— 用户要「从哪里到哪里的行动播报」
    //   (像猫那样「从卧室溜达到了客厅」)。同屋 / 没传出发地时保持原样。
    const fromLabel = (function () {
      const f = String(fromRoomId || '');
      return f && f !== 'mushroomTown' ? roomLabel(f) : '';
    })();
    const fromTown = String(fromRoomId || '') === 'mushroomTown';
    if (action.action === 'use' && action.furnitureId) {
      const found = furnitureOf(houseMap, action.furnitureId);
      const furn = found && found.item ? found.item.label : action.furnitureId;
      const targetId = (found && found.roomId) || fallbackRoomId || '';
      const room = roomLabel(targetId);
      const maker = ACTION_PHRASES[action.interaction];
      const phrase = maker ? maker(furn) : '在' + furn + '旁边待着';
      // 第一人称: 「走到卧室，躺到粉色欧式大床上」/「从客厅走到卧室，躺到…」
      let go = '走到' + (room || '屋里');
      if (fromTown) go = '从蘑菇小镇回到' + (room || '屋里');
      else if (fromLabel && targetId && String(fromRoomId) !== String(targetId)) go = '从' + fromLabel + '走到' + (room || '屋里');
      return go + '，' + phrase;
    }
    if (action.action === 'stop') return '停下现在做的事';
    // 2026-12-30: enter 以前返回 '' → 从镇上回屋 / 换房间成功了也不播报。
    if (action.action === 'enter') {
      const rid = String(action.roomId || '');
      if (rid === 'mushroomTown' || rid === 'town') return '走进了蘑菇小镇';
      if (!rid) return '换了个地方';
      if (fromTown) return '从蘑菇小镇回到了' + roomLabel(rid);
      if (fromLabel && String(fromRoomId) !== rid) return '从' + fromLabel + '走到了' + roomLabel(rid);
      return '走到了' + roomLabel(rid);
    }
    if (action.action === 'move') {
      // 2026-12-28: 小镇里走过去 → 「走到占卜屋门口」(以前一律「在屋里走了走」)
      const pid = (action.target && (action.target.place_id || action.target.furniture_id)) || '';
      const placeName = pid ? townPlaceName(pid) : '';
      return placeName ? ('走到' + placeName + '门口') : '在屋里走了走';
    }
    // 2026-12-20: 宠物照顾 —— 「给安安喂了食」(不吹走到哪, 喂食本来就在宿主侧发生)
    if (action.action === 'pet_action') {
      const petName = String(action.pet || '').trim() || '宠物';
      const verb = { feed: '喂了食', play: '陪它玩了一会儿', comfort: '摸了摸' }[action.petAction] || '照顾了它';
      return '给「' + petName + '」' + verb;
    }
    return '';
  }

  /** 从全屋清单里找这件家具 —— 返回 {item, roomId}。 */
  function furnitureOf(houseMap, furnitureId) {
    if (!Array.isArray(houseMap)) return null;
    for (const room of houseMap) {
      for (const item of (room.furniture || [])) {
        if (item.id === furnitureId) return { item, roomId: room.roomId };
      }
    }
    return null;
  }

  /**
   * 心理活动洗一遍: 去空白/换行, 截长 (别让一条播报变成一大段)。
   */
  function cleanThought(text) {
    if (!text) return '';
    return String(text).replace(/\s+/g, ' ').trim().substring(0, 40);
  }

  /**
   * 往 330 主聊天框发一条【动作播报】—— 只说"走到哪、干了什么"。
   *
   * 【用户原话】(2026-12-10)
   *   「每次后台活动API自主做了什么，都发一跳通知消息去宿主主聊天框,
   *    播报格式就是（角色名字）走到客厅/书房/浴室，坐到沙发上/躺到床上/浴缸泡澡，
   *    这样的，让用户没进小屋也知道他在干什么」
   *
   * 🔴【2026-12-26 拆成两半】用户原话:
   *   「一排单用小字播报走到哪里做什么去了, 一排把说的语言不放小字里了,
   *     像宠物一样单开一个气泡 … 只把行动播报保留小字,
   *     AI 的行动播报样式改成和原来的宠物那个虚线框一样」
   *   → 这里只发【行动】(小字 + 虚线框); 心里话走 broadcastAutonomySpeech()。
   *
   * 消息形态: role:'system' + type:'room_autonomy'
   *   · 界面上是居中一条小字虚线框 (跟宠物巡视播报一个造型, 换成蓝白)
   *   · 进 API 历史时 ai-response.js 会把它转成「你走到卧室…」的第一人称 user 行
   */
  async function broadcastAutonomyAction(chat, action, houseMap, roomId, fromRoomId) {
    if (!chat) return null;
    const body = describeAutonomyAction(action, houseMap, roomId, fromRoomId);
    if (!body) return null;
    let name = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const identity = await window.gardenRoomIdentity();
        name = (identity && identity.companion && identity.companion.name) || '';
      }
    } catch (e) { /* ignore */ }
    if (!name) name = chat.name || 'AI';
    // 🔴 2026-12-11 用户原话: 「在主聊天框里看见后台巡视的后台API做了什么举动,
    //   主API不会认为那是自己干的, 会说那是系统巡视按他上去的, 太出戏了」
    //   → 原来是「（沈清越）走到卧室」+ type:'narration' → 进历史变成「[旁白] …」
    //     【旁白】= 第三方视角 → 主 AI 觉得是「别人/系统」干的。
    //   → 现在改成【他自己的口吻】: 正文去掉「（名字）」前缀, 变成第一人称;
    //     type 换成独立的 'room_autonomy' —— ai-response.js 那边转成
    //     「(ts) 你走到卧室，躺到床上」→ 一读就懂是自己干的。
    //   → 角色名还是要留着 (给用户看的界面用), 所以放 displayName 字段。
    const msg = {
      role: 'system',
      type: 'room_autonomy',
      content: body,
      displayName: name,
      timestamp: Date.now(),
      proactive: true,
      source: 'room-autonomy-notice'
      // ✅ 这条播报【要进 AI 的上下文】
      //   【用户 2026-12-10 改口】「如果是聊天时不巡视的话, 那个播报就要进入聊天上下文哦」
      //   → 聊天时 AI 本来就不巡视了 (isMainChatBusy), 不会再有「一边聊一边他在那边活动」;
      //     反过来 AI 得知道自己在小屋里干过什么 —— 你问「你刚才干嘛去了」它才答得上来。
      //   → ai-response.js 会把 role:'system' 的消息转成 user 行, 不会变成非法 role。
    };
    const ok = await pushChatMessage(chat, msg);
    if (ok) console.log('[花园小屋] 📢 播报: ' + body);
    return body;
  }

  /**
   * 动作没做成时的说明 (2026-12-26)。
   *
   * 【为什么要有】用户原话: 「我在主聊天看见AI男娃说他要去收菜 … 我进屋以后发现菜还没被收」
   *   → AI 的【心里话】(说要收菜) 跟他【真正做成的事】是两回事:
   *      心里话照发 (那是他想的), 但动作没做成时必须说清楚为什么,
   *      否则用户只看到一句「要去收菜」, 进屋发现啥也没变 → 以为功能坏了。
   *
   * 两种常见情况:
   *   · user_watching —— 用户正站在小屋里看着 (不能切他的视野) → 这一轮只在当前这间屋做
   *   · 别的 error   —— 换房失败 / 家具不在 / 指令认不出
   */
  async function broadcastAutonomySkip(chat, action, houseMap, roomId, reason) {
    if (!chat) return null;
    const intent = describeAutonomyIntent(action, houseMap, roomId);
    if (!intent) return null;
    const watching = reason === 'user_watching';
    const body = intent + (watching
      ? '，但你正看着这间屋，这轮没动'
      : '，没走成');
    let name = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const identity = await window.gardenRoomIdentity();
        name = (identity && identity.companion && identity.companion.name) || '';
      }
    } catch (e) { /* ignore */ }
    if (!name) name = chat.name || 'AI';
    const msg = {
      role: 'system',
      type: 'room_autonomy',
      content: body,
      displayName: name,
      timestamp: Date.now(),
      proactive: true,
      source: 'room-autonomy-notice'
    };
    const ok = await pushChatMessage(chat, msg);
    if (ok) console.log('[花园小屋] 📢 没做成: ' + body);
    return body;
  }

  /** 动作【想做】什么 (第一人称短语) —— 用来拼「没做成」的说明。 */
  function describeAutonomyIntent(action, houseMap, roomId) {
    if (!action) return '';
    if (action.action === 'pet_action') {
      const petName = String(action.pet || '').trim() || '宠物';
      return '想去照顾「' + petName + '」';
    }
    // 2026-12-28: 小镇里走过去
    if (action.action === 'move') {
      const pid = (action.target && (action.target.place_id || action.target.furniture_id)) || '';
      const placeName = pid ? townPlaceName(pid) : '';
      return placeName ? ('想去' + placeName + '门口看看') : '想去屋里走走';
    }
    if (action.action === 'enter') {
      const rid = String(action.roomId || '');
      if (rid === 'mushroomTown' || rid === 'town') return '想走进蘑菇小镇';
      return rid ? ('想走到' + roomLabel(rid)) : '想换个地方';
    }
    if (action.action !== 'use') return '';
    const found = furnitureOf(houseMap, action.furnitureId);
    const furn = (found && found.item && found.item.label) || action.furnitureId || '那件东西';
    const maker = ACTION_PHRASES[action.interaction];
    const phrase = maker ? maker(furn) : '在' + furn + '旁边待着';
    return '想' + phrase;
  }

  /**
   * 往 330 主聊天框发一条【他自己说的话】(气泡)。
   *
   * 【用户原话】(2026-12-26)
   *   「一排把说的语言不放小字里了, 像宠物一样单开一个气泡,
   *     气泡样式改成和小屋里一样, 男娃用蓝白, 宠物用黄白」
   *   → 以前心里话是跟在行动播报后面用「—— 」接在同一行小字里
   *     (「走到花园，在鱼池边钓鱼 —— 安安睡着了，我去鱼塘边坐坐」),
   *     又长又看不清。现在拆出来单独一条气泡。
   *
   * 用【独立 type 'room_say'】而不是复用 pet_say:
   *   · 界面上男娃是蓝白气泡、宠物是黄白气泡 → 一眼分清谁说的
   *   · 进 AI 历史时转成「你(心里)…」—— 是他自己想的, 不是别人说的
   */
  async function broadcastAutonomySpeech(chat, thought) {
    if (!chat) return null;
    const text = cleanThought(thought);
    if (!text) return null;
    let name = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const identity = await window.gardenRoomIdentity();
        name = (identity && identity.companion && identity.companion.name) || '';
      }
    } catch (e) { /* ignore */ }
    if (!name) name = chat.name || 'AI';
    const msg = {
      role: 'system',
      type: 'room_say',
      content: text,
      displayName: name,
      timestamp: Date.now(),
      proactive: true,
      source: 'room-autonomy-speech'
    };
    const ok = await pushChatMessage(chat, msg);
    if (ok) {
      // 2026-12-30: 记进「自己说过的话」(废稿清单), messageStore 读不到时也能防重复
      rememberOwnText(text);
      console.log('[花园小屋] 💬 他说: ' + text);
    }
    return text;
  }

  // ---------------------------------------------------------------- 宠物 ↔ 爸爸 对话链 (2026-12-31)

  /** 把男娃「直接对宠物说的话」落进聊天框 (蓝白气泡, direct:true 跟心里话区分)。 */
  async function broadcastPetReply(chat, text, petName) {
    if (!chat) return null;
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!raw) return null;
    const spoken = raw.length > 120 ? raw.slice(0, 120) : raw;
    let name = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const identity = await window.gardenRoomIdentity();
        name = (identity && identity.companion && identity.companion.name) || '';
      }
    } catch (e) { /* ignore */ }
    if (!name) name = chat.name || 'AI';
    const msg = {
      role: 'system',
      type: 'room_say',
      content: spoken,
      displayName: name,
      timestamp: Date.now(),
      proactive: true,
      direct: true,
      replyToPet: true,
      petName: petName || '宠物',
      source: 'room-pet-reply'
    };
    const ok = await pushChatMessage(chat, msg);
    if (ok) {
      // 2026-12-31: 记进「自己说过的话」(废稿清单), 防下一轮巡视原样重复
      rememberOwnText(spoken);
      console.log('[花园小屋] 💬 他回应宠物: ' + spoken);
    }
    return spoken;
  }

  /**
   * 宠物对爸爸说话 → 男娃用后台槽位直接回应它一句 (纯文本, 一句口语)。
   * @param {{petName?:string, text:string, chat?:object}} opts
   * @returns {Promise<string>} 男娃说出口的话 (空串 = 没说出来)
   */
  async function replyToPet(opts) {
    const o = opts || {};
    const petLine = String(o.text == null ? '' : o.text).trim();
    if (!petLine) return '';
    const chat = o.chat || currentChat();
    if (!chat) return '';
    if (typeof window.buildProactiveContext !== 'function') return '';
    const petName = String(o.petName || '宠物').trim() || '宠物';
    let scene = '';
    try {
      if (typeof window.gardenRoomRefreshContext === 'function') await window.gardenRoomRefreshContext();
      if (typeof window.gardenRoomContext === 'function') scene = window.gardenRoomContext() || '';
    } catch (e) { /* ignore */ }
    let ctx;
    try {
      ctx = await window.buildProactiveContext(chat, { queryText: '回应宠物', purpose: 'room-pet-reply', petName: petName });
    } catch (e) {
      console.warn('[花园小屋] 回应宠物: 拼上下文失败:', (e && e.message) || e);
      return '';
    }
    const prompt = [
      '（这不是用户发来的话 —— 是宠物「' + petName + '」刚对你说的。用你自己的话直接回应它一句，只输出你对它说的话。）',
      (scene ? '【你此刻的处境】\n' + String(scene).trim() : ''),
      '【' + petName + ' 对你说】' + petLine
    ].filter(Boolean).join('\n');
    const messages = [
      { role: 'system', content: ctx.systemPrompt },
      ...historyToMessages(ctx.history),
      { role: 'user', content: prompt }
    ];
    let raw = '';
    try {
      raw = await callBackgroundLLM(ctx, messages, 0.9);
    } catch (e) {
      console.warn('[花园小屋] 回应宠物: 后台 API 调用失败:', (e && e.message) || e);
      return '';
    }
    let text = String(raw || '').trim();
    // 模型偶尔会加代码块 / 引号 / 「名字：」前缀 → 清掉
    text = text.replace(/^```[a-zA-Z]*\s*/, '').replace(/```$/, '').trim();
    text = text.replace(/^["“「『']+/, '').replace(/["”」』']+$/, '').trim();
    let myName = '';
    try {
      if (typeof window.gardenRoomIdentity === 'function') {
        const idt = await window.gardenRoomIdentity();
        myName = (idt && idt.companion && idt.companion.name) || '';
      }
    } catch (e) { /* ignore */ }
    if (myName && (text.indexOf(myName + '：') === 0)) text = text.slice(myName.length + 1).trim();
    if (myName && (text.indexOf(myName + ':') === 0)) text = text.slice(myName.length + 1).trim();
    // 多行只取第一句有效话 (防止它写旁白)
    text = text.replace(/\s+/g, ' ').trim();
    return text;
  }

  /**
   * 宠物 → 男娃「下次巡视再回它」(2026-12-31 改):
   *   宠物说话后【不立刻回】—— 先把最近一条没回过的宠物发言记下来 (pet:spoke),
   *   等男娃下一次巡视开口说话时, 那一句就直接接它 (产出 direct 的「直接对宠物说」)。
   *   真回过了就清掉; 超过 2 小时的旧话不算。
   */
  let pendingPetSpeech = null; // { chatId, petName, text, ts }
  let petSpokeHooked = false;

  function ensurePetSpokeHook() {
    if (petSpokeHooked) return;
    petSpokeHooked = true;
    try {
      window.addEventListener('pet:spoke', function (ev) {
        const d = (ev && ev.detail) || {};
        const chat = currentChat();
        if (!chat) return;
        if (d.chatId && chat.id && String(d.chatId) !== String(chat.id)) return;
        const text = String(d.text || '').trim();
        if (!text) return;
        pendingPetSpeech = {
          chatId: chat.id || '',
          petName: String(d.petName || '宠物').trim() || '宠物',
          text: text,
          ts: Date.now()
        };
      });
    } catch (e) { /* ignore */ }
  }

  /** 取「还没回过的宠物发言」(只认当前会话; 超过 2 小时的旧话不算)。 */
  function takePendingPetSpeech(chat) {
    if (!pendingPetSpeech || !chat) return null;
    if (pendingPetSpeech.chatId && chat.id && String(pendingPetSpeech.chatId) !== String(chat.id)) return null;
    if (Date.now() - pendingPetSpeech.ts > 2 * 60 * 60 * 1000) return null;
    return pendingPetSpeech;
  }

  async function persistAutonomyMessage(chat, message) {
    if (!chat) return;
    // ⚠️ 走 pushChatMessage (messageStore) —— 只往 chat.history 塞的话界面上不显示
    await pushChatMessage(chat, {
      role: 'assistant',
      content: message,
      timestamp: Date.now(),
      proactive: true,
      source: 'room-proactive'
    });
  }

  // ---------------------------------------------------------------- 小屋现状

  /** 拉一次小屋状态 (谁在哪间房 / 在干什么)。本地 postMessage, 不烧 API。 */
  async function fetchRoomState() {
    try {
      if (typeof window.gardenRoomRequest !== 'function') return null;
      const r = await window.gardenRoomRequest({ kind: 'state' }, 8000);
      if (r && r.ok) return r.state || null;
    } catch (e) { /* ignore */ }
    return null;
  }

  /** 从状态里挑出 AI 自己 (companion) 那条。 */
  function pickCompanion(state) {
    const chars = (state && state.characters) || [];
    for (const c of chars) {
      if (c && c.id === 'companion') return c;
    }
    return null;
  }

  /** 全屋清单 (每间房 + 能交互的家具)。 */
  async function fetchHouseMap() {
    try {
      if (typeof window.gardenRoomHouseMap !== 'function') return null;
      return await window.gardenRoomHouseMap();
    } catch (e) { return null; }
  }

  /** 这件家具在哪间房 (从全屋清单里查)。查不到就回空串。 */
  function roomOfFurniture(houseMap, furnitureId) {
    if (!Array.isArray(houseMap)) return '';
    for (const room of houseMap) {
      for (const item of (room.furniture || [])) {
        if (item.id === furnitureId) return room.roomId;
      }
    }
    return '';
  }

  // 2026-12-30 (第四轮): 代码兜底挑一件「稳当」的事做。
  //
  // 【为什么要有】用户原话:「宠物也是同样渠道同样的模型, 宠物能稳定输出行动?」
  //   —— 宠物的行动是前端代码决定的 (RoomPetProactive.patrolMove 先动后说, 模型只写那句心里话);
  //   男娃这边是让模型同时决定「说什么 + 做什么」, 模型一偷懒只给心里话 → 就没有行动小字。
  //   → 模型两轮都没给动作时, 代码自己像猫那样挑一件现在就能做的事, 保证「一轮 = 一句话 + 一个行动」。
  //
  // 只挑【无状态、不花钱、不带副作用】的交互 (坐/躺/泡澡/搓泡泡/看书/忙活/开电视/钓鱼);
  // 做菜 / 农活 / 插花 / 堆肥不碰 (要食材、有状态、还可能一轮做不完)。
  const FALLBACK_INTERACTIONS = ['sit', 'sit_bar', 'sleep', 'rest', 'bathe', 'scrub', 'read', 'work', 'toggle_tv', 'fish'];

  /**
   * @param {Array} houseMap 全屋清单
   * @param {string} curRoomId 他现在在哪间房 (companion 的 current_room)
   * @param {{inTown?:boolean, visible?:boolean, lastTick?:object}} [opts]
   * @returns {{action:string, furnitureId:string, interaction:string}|{action:string, doorId:string, roomId:string}|null}
   */
  function pickFallbackAction(houseMap, curRoomId, opts) {
    const o = opts || {};
    // 人在镇上 → 先回屋 (这本身就是一次「从蘑菇小镇回到花园」的行动)
    if (o.inTown) return { action: 'enter', doorId: '', roomId: 'garden' };
    const from = String(curRoomId || '');
    // 上一轮没做成的家具别再挑 —— 免得兜底也原地反复撞同一件
    const failedFids = {};
    const lastActions = (o.lastTick && Array.isArray(o.lastTick.actions)) ? o.lastTick.actions : [];
    for (const a of lastActions) {
      if (a && a.ok === false && a.fid) failedFids[a.fid] = true;
    }
    const sameRoom = [];
    const otherRoom = [];
    for (const room of (Array.isArray(houseMap) ? houseMap : [])) {
      if (!room || !room.roomId) continue;
      for (const item of (room.furniture || [])) {
        if (!item || !item.id || failedFids[item.id]) continue;
        const acts = Array.isArray(item.interactions) ? item.interactions : [];
        let inter = '';
        for (const x of FALLBACK_INTERACTIONS) {
          if (acts.indexOf(x) >= 0) { inter = x; break; }
        }
        if (!inter) continue;
        const cand = { action: 'use', furnitureId: item.id, interaction: inter };
        if (from && room.roomId !== from) otherRoom.push(cand);
        else sameRoom.push(cand);
      }
    }
    // 用户正看着这间屋 → 只能挑这间房的 (挑别屋的会被 user_watching 跳过 → 又没行动);
    // 否则优先挑别的房间的 (顺带就有「从X走到Y」的行动播报), 没有就挑当前这间的。
    const pool = (o.visible || !otherRoom.length) ? sameRoom : otherRoom;
    if (!pool.length) return null;
    return Object.assign({}, pool[Math.floor(Math.random() * pool.length)]);
  }

  /**
   * 执行 AI 选的动作 —— 但先解决「它选的东西在别的房间」这件事。
   *
   * 【为什么必须有这一层】
   *   小屋一次只装一间房 (RoomScene.cleanupRoom + loadRoomData),
   *   家具表 scene.furniture 只有当前这间房的。
   *   AI 挑了卧室的床而它人在客厅 → 直接 use 一定报 furniture_not_found, 指令白跑。
   *   所以: 先把 AI 送到那间房 (顺便把画面切过去), 再用。
   *
   * 【什么时候不送】
   *   用户正在小屋里看着 → 不切画面 (切了用户的视野就变了, 糖糖也会瞬移过去)。
   *   这时候就只在当前这间屋里做, 别的房间下一轮再说。
   *   ⚠️ 2026-12-19 用户明确否掉了「农活急事可以穿这条门禁」的例外:
   *      「哪有用户看着看着房间被切的道理」—— 没有例外, 一律不切。
   *
   * 2026-12-20: 加了 pet_action (喂宠物) —— 它**不经过小屋**,
   *   直接走宿主 PetNest.handlePetAction (宠物是虚拟宠物, 不在房间场景里)。
   *   所以宠物动作放在「小屋能不能跑」那道判断【前面】, 小屋没起来也照样能喂。
   *
   * @param {object} chat 当前会话 (喂宠物要记「是谁喂的」)
   */
  async function runAutonomyActions(actions, houseMap, currentRoomId, chat) {
    if (!Array.isArray(actions) || !actions.length) return [];

    const visible = !!(window.isGardenRoomVisible && window.isGardenRoomVisible());
    const results = [];
    // 🔴 2026-12-27 用户实测:「我做菜的时候发现, 收了的菜必须一顿全部做完,
    //    这不合理啊, 不管是 AI 还是我选面板, 都是一起做, 不能选择一个菜品只做一个菜」
    //    → 一轮巡视里【最多做一道菜】, 其余的 cook 动作跳过。
    let cookDone = false;
    for (const action of actions) {
      // 2026-12-30 (第四轮): 记住出发的房间 → 播报写成「从X走到Y」
      //   人还在镇上时出发地是蘑菇小镇 (不然会写成「从客厅走到卧室」)
      let originRoomId = currentRoomId;
      try {
        if (typeof window.gardenRoomZoneOf === 'function' && window.gardenRoomZoneOf('companion') === 'town') {
          originRoomId = 'mushroomTown';
        }
      } catch (e) { /* ignore */ }
      // ---- 宠物照顾: 不碰小屋, 直接走 PetNest ----
      if (action && action.action === 'pet_action') {
        results.push(await runPetAction(action, chat));
        continue;
      }
      if (typeof window.gardenRoomRunActions !== 'function') {
        // 2026-12-30: 以前直接 continue (静默) → 宿主模块没加载时这一轮什么都不发生也不播报
        results.push({ action: action, ok: false, roomId: currentRoomId, error: 'room_host_unavailable' });
        continue;
      }
      // 一轮只做一道菜 (见上面 cookDone 的注释)
      if (action && action.action === 'use' && action.interaction === 'cook') {
        if (cookDone) {
          results.push({ action: action, ok: false, roomId: currentRoomId, skipped: 'cook_once_per_turn' });
          continue;
        }
        cookDone = true;
      }

      let roomId = currentRoomId;

      // ---- 2026-12-29: 去镇上 (move + place_id) ----
      //   AI 在屋里时选了「去占卜屋门口」→ 先把他【搬到镇上】, 再在镇上走过去。
      //   不搬的话: 命令会投到小镇, 但那边判定「这个角色不在镇上」→ 走不动。
      //   ⚠️ 搬完屋里就不留他了 (record.room = 'mushroomTown' → 2D 那边自动不画他)
      //      —— 这就是「一个世界一个坐标」: 他只有一份位置。
      if (action && action.action === 'move'
          && action.target && action.target.kind === 'place') {
        const placeId = String(action.target.place_id || '');
        // 2026-12-29: 走 room-host 的 bringToTown —— 它【会先确保小镇已加载】再搬人。
        //   (以前直接调 travelAcrossZones: 用户没点过花拱门时小镇还没加载,
        //    人被搬过去没人接 → 从屋里消失。)
        if (placeId && typeof window.gardenRoomBringToTown === 'function') {
          let zone = '';
          try {
            zone = window.gardenRoomZoneOf ? window.gardenRoomZoneOf('companion') : 'house';
          } catch (e) { zone = 'house'; }
          if (zone !== 'town') {
            // 他还在屋里 → 先出镇 (从花拱门走出去)
            const crossed = await window.gardenRoomBringToTown('companion');
            if (!crossed || !crossed.ok) {
              console.warn('[花园小屋] 他没能走进小镇:', (crossed && crossed.error) || 'unknown');
              results.push({
                action, ok: false, roomId: currentRoomId,
                error: 'cross_to_town_failed:' + ((crossed && crossed.error) || 'unknown'),
              });
              continue;
            }
            console.log('[花园小屋] 他从屋里走到了蘑菇小镇');
          }
        }
      }

      // ---- 2026-12-30: 人还在镇上, 却挑了屋里的活 ----
      //   以前: gardenRoomTravel → travelCompanion 对镇上的角色直接跳过 (record.room 不动),
      //   随后 use 在沙盒里找不到 actor → 失败, 结果又没带 error/skipped → 静默、无播报;
      //   状态不变 → 下一轮同样的提示词 → 同一句台词, 无限循环 (「原地打转」)。
      //   现在: 先用 cross-zone 把他从镇上拉回目标房, 再按需换房、干活;
      //   拉不回来就把原因冒泡给播报 (不再静默)。用户正看着这间屋时不拉人、不切房。
      if (action && action.action === 'use' && action.furnitureId) {
        const useRoom = roomOfFurniture(houseMap, action.furnitureId);
        if (useRoom && currentRoomId && useRoom !== currentRoomId && visible) {
          console.log('[花园小屋] 用户正在屋里看着, 不换房间 —— 这一轮只在'
            + roomLabel(currentRoomId) + '里做');
          results.push({ action: action, ok: false, roomId: currentRoomId, skipped: 'user_watching' });
          continue;
        }
        if (typeof window.gardenRoomZoneOf === 'function'
            && typeof window.gardenRoomTravelAcrossZones === 'function') {
          let zoneNow = '';
          try { zoneNow = window.gardenRoomZoneOf('companion'); } catch (e) { zoneNow = ''; }
          if (zoneNow === 'town') {
            const backRoom = useRoom || currentRoomId || 'home';
            const back = await window.gardenRoomTravelAcrossZones('companion', backRoom);
            if (!back || !back.ok) {
              console.warn('[花园小屋] 他在镇上, 没能拉回屋里:', (back && back.error) || 'unknown');
              results.push({
                action: action, ok: false, roomId: currentRoomId,
                error: 'back_from_town_failed:' + ((back && back.error) || 'unknown'),
              });
              continue;
            }
            console.log('[花园小屋] 他原本在镇上 —— 已先回屋 (' + roomLabel(backRoom) + ') 再干活');
          }
        }
      }

      if (action && action.action === 'use' && action.furnitureId) {
        const targetRoom = roomOfFurniture(houseMap, action.furnitureId);
        if (targetRoom && currentRoomId && targetRoom !== currentRoomId) {
          if (visible) {
            console.log('[花园小屋] 用户正在屋里看着, 不换房间 —— 这一轮只在'
              + roomLabel(currentRoomId) + '里做');
            results.push({ action: action, ok: false, roomId: currentRoomId, skipped: 'user_watching' });
            continue;
          }
          const moved = await window.gardenRoomTravel(targetRoom);
          if (!moved || !moved.ok) {
            console.warn('[花园小屋] 换房失败:', (moved && moved.error) || 'unknown');
            // 🔴 2026-12-28 用户实测:「我退出花园小屋在主聊天框，他不会自己去交互。
            //    除了浇花，做菜、去床上躺着、泡澡，好像都没能真正执行」。
            //    真根因: 这些活儿全在【别的房间】(厨房/卧室/浴室)，用户不在时 AI 得先
            //    gardenRoomTravel 换过去再干活。而隐藏的小屋 iframe 以前被缩成 1×1 px
            //    (room-host.applyFrameVisibility)，Phaser 跟着 resize 到 1×1，
            //    换房 + 走路全废 → 动作静默跳过 → 用户看到的只有「说了一句话」。
            //    配套已修: applyFrameVisibility 隐藏时保持 100% 尺寸。
            //    这里再补一条: 换房失败【不能静默】—— 在屋里留一句话，用户至少知道
            //    「它想干这件事但没走成」，而不是以为 AI 在发呆。
            if (typeof window.gardenRoomNotice === 'function') {
              try {
                // 2026-12-29: 把【具体失败原因】也带上 —— 只说「没走成」用户没法判断
                // 是「没开小屋 / 场景没就绪 / 切房超时 / 房间 id 不对」哪一种。
                var why = (moved && moved.error) ? String(moved.error) : 'unknown';
                window.gardenRoomNotice('他想去做'
                  + (action && action.interaction ? action.interaction : '点什么事')
                  + '，但没能走到' + roomLabel(targetRoom)
                  + '（' + why + '）');
              } catch (e) { /* ignore */ }
            }
            results.push({ action: action, ok: false, roomId: currentRoomId, error: 'travel_failed:' + targetRoom });
            continue;
          }
          currentRoomId = targetRoom;
          roomId = targetRoom;
        }
      }
      const one = await window.gardenRoomRunActions([action]);
      const first = (one || [])[0];
      const res = { action: action, ok: !!(first && first.ok), roomId: roomId, fromRoomId: originRoomId, raw: first || null };
      // 2026-12-30: 把沙盒 / 宿主的失败原因冒泡上去 —— 以前 raw 里的 error/skipped 丢了,
      //   runTick 的 `else if (item.skipped || item.error)` 不成立 → 失败完全静默、无播报。
      if (first && !first.ok) {
        if (first.error) res.error = String(first.error);
        if (first.skipped) res.skipped = first.skipped;
        if (!res.error && !res.skipped) res.error = 'action_failed';
      } else if (!first) {
        res.error = 'no_result';
      }
      results.push(res);
    }
    return results;
  }

  /**
   * 执行一次宠物喂食 (巡逻这边只会是 feed)。
   *
   * 复用宠物屋的 PetNest.handlePetAction —— 它已经管了:
   *   按名字找宠物 (兼容「张玄楼（安安）」这种带括号的显示名) /
   *   饱腹上限 (吃太饱 → status:'full', 不扣粮) / 粮食够不够 /
   *   成长值 / 事件流 / 宠物自己说一句。
   *
   * ⚠️ 这里【不做】任何「强制喂」的逻辑 —— AI 说喂就喂一次,
   *    喂不喂得进去由宠物屋按状态决定, 两边不打架。
   *
   * @returns {{action:object, ok:boolean, roomId:string, raw?:object, error?:string, reason?:string}}
   */
  async function runPetAction(action, chat) {
    if (!window.PetNest || typeof window.PetNest.handlePetAction !== 'function') {
      console.warn('[花园小屋] PetNest 不可用, 宠物动作没执行');
      return { action: action, ok: false, roomId: '', error: 'pet_nest_unavailable' };
    }
    try {
      const r = await window.PetNest.handlePetAction(
        { action: action.petAction, pet: action.pet },
        chat,
      );
      // ⚠️ handlePetAction 对「吃饱了 / 没粮了 / 还没破壳」也回 ok:true
      //   (它只是「指令执行了」, 不是「喂进去了」)。
      //   这三种不能算成功 —— 不然播报会说「给安安喂了食」, 其实一口没吃。
      const status = r && r.status;
      const done = r && r.ok && ['fed', 'played', 'comforted'].indexOf(status) >= 0;
      if (!done) {
        console.log('[花园小屋] 宠物没喂成:', status || 'unknown', (r && r.petName) || action.pet || '');
        return { action: action, ok: false, roomId: '', raw: r || null, reason: status || 'failed' };
      }
      console.log('[花园小屋] 🐾 宠物动作:', action.petAction, r.petName || action.pet, status);
      return { action: action, ok: true, roomId: '', raw: r };
    } catch (e) {
      console.warn('[花园小屋] 宠物动作异常:', e && e.message);
      return { action: action, ok: false, roomId: '', error: String((e && e.message) || e) };
    }
  }

  /**
   * 这个动作是不是「菜畦此刻正需要干的那件事」。
   * ⚠️ 只用于判断「这次做的动作跟当前状态对不对得上」(比如能不能算作有效行动),
   *    【不】用来开「用户看着也切房间」的例外 —— 用户 2026-12-19 明确不允许切房间。
   * @returns {boolean}
   */
  function isUrgentFarmAction(houseMap, action) {
    if (!action || action.action !== 'use' || !action.interaction) return false;
    const found = furnitureOf(houseMap, action.furnitureId);
    if (!found || !found.item || !found.item.status) return false;
    return found.item.status.urgentAction === action.interaction;
  }

  // ---------------------------------------------------------------- 单次巡视

  /**
   * 跑一次自主生活。
   * @param {{force?:boolean}} options force=true 时跳过 idle 检查 (手动触发/启动首跑)
   */
  async function runTick(options = {}) {
    if (running) return null;
    running = true;
    try {
      const config = getConfig();
      if (!config.enabled) {
        console.log('[花园小屋] 自主生活已关闭, 跳过');
        return null;
      }
      if (!options.force) {
        const idleMin = (Date.now() - lastActionAt) / 60000;
        if (lastActionAt && idleMin < config.minIdleMin) {
          console.log(`[花园小屋] 距上次自主行动 ${idleMin.toFixed(1)} 分钟 < ${config.minIdleMin}, 跳过`);
          return null;
        }
      }

      // ① 门禁【先查】: 主聊天在聊 → 这一轮不巡视 (force 也不绕)
      //   【用户 2026-12-10】「主聊天在聊的时候停止巡视」「停止聊天五分钟就巡视」
      //   → 人跟 AI 聊得正热闹的时候, 别在背后自己活动 (割裂感)。
      //   → 聊完停够 chatPauseMin 分钟 (默认 5) 才恢复。
      //
      // 🔴 2026-12-13 用户原话 (这条把 12-10 那句「首跑不受聊天限制」推翻了):
      //   「本来应该是, 男娃在主聊天停聊五分钟之后开始巡视, 之后每五分钟一次」
      //   「倒是聊天还正在聊着聊着就来一条AI男娃的巡视播报」
      //   → 以前 force (激活首跑) 【完全无视】门禁 → 每次 App 回到前台都硬播一条,
      //     哪怕你正跟他聊着 → 这就是「聊着聊着就来一条」的根因。
      //   → 现在 force 也不绕门禁: 聊着就跳过, 并且把「停聊满 5 分钟」那一刻排好,
      //     到点自动补跑 (scheduleChatResume) —— 正好就是用户要的那条规格。
      //
      // ⚠️ 为什么放在「等小屋 ready」【前面】:
      //   等 ready 最多要 60 秒 (waitForRoomReady)。聊天正聊着的时候干等 60 秒
      //   纯属白等 (这一轮反正不会跑) —— 先把门禁判掉, 立刻返回。
      // ⚠️ 但 force 分支还是要把小屋【拉起来】(ensureGardenRoom 顺手把 everOpened
      //   置 true) —— 不然用户这次聊天期间 everOpened 一直是 false,
      //   后面那些非 force 的巡视图「用户还没开过小屋」直接跳过 → 男娃就永远不巡视了。
      const chat = currentChat();
      if (!chat) {
        console.log('[花园小屋] 没有当前会话, 跳过');
        return null;
      }
      if (await isMainChatBusy(chat, config)) {
        console.log('[花园小屋] 用户还在说话 / AI 在回话, 这一轮不巡视 (停聊 ' + config.chatPauseMin + ' 分钟后再巡)');
        if (!options.force && typeof window.ensureGardenRoom === 'function') {
          try { window.ensureGardenRoom(); } catch (e) { /* ignore */ }
        }
        await scheduleChatResume(chat, config);
        return null;
      }

      // ② 小屋就绪检查
      // 【用户 2026-12-10 问卷选「全放开」】「打开就把小屋懒加载起来，等它 ready 再跑一次」
      //   everOpened / ready 都是内存里的标志 (room-host.js), PWA 被杀重开就归零 ——
      //   冷启动时「这次还没开过小屋」→ 以前首跑在 hasUsedGardenRoom 那关直接 return;
      //   就算懒加载了, 7.5 秒时多半还没 ready → 第二关又拦。
      //   现在 force (激活首跑 / 手动触发):
      //     · 不管这次开没开过小屋, 直接把隐藏小屋拉起来 (ensureGardenRoom 顺手把 everOpened 置 true);
      //     · 还没 ready 就等它 ready (最多 60 秒), 然后照常跑这一轮。
      //   平时 (非 force) 保持原样: 没开过小屋就不懒加载 (省电); 有小屋但没 ready 就跳过等下一轮。
      if (options.force) {
        if (!window.ensureGardenRoom) {
          console.log('[花园小屋] room-host.js 没加载, 跳过');
          return null;
        }
        window.ensureGardenRoom();
        const roomReady = await waitForRoomReady();
        if (!roomReady) {
          console.log('[花园小屋] 等小屋 ready 超时, 这次首跑放弃');
          return null;
        }
      } else {
        // 2026-12-31: 不再要求「用户这次先开过小屋」—— 只要启用、用户 10 分钟没说话,
        //   就把小屋在后台拉起来 (懒加载) 再巡视。
        if (!window.ensureGardenRoom) {
          console.log('[花园小屋] room-host.js 没加载, 跳过');
          return null;
        }
        if (!window.isGardenRoomReady || !window.isGardenRoomReady()) {
          try { window.ensureGardenRoom(); } catch (e) { /* ignore */ }
          const readyNow = await waitForRoomReady();
          if (!readyNow) {
            console.log('[花园小屋] 等小屋 ready 超时, 这一轮跳过');
            return null;
          }
        }
      }

      // 真的开始跑了 → 之前排的停聊补跑作废 (免得跑完又补一次)
      clearChatResume();

      // 小屋现状: 它在哪间房 / 在干什么 + 全屋清单 (给 AI 挑房间用)
      const state = await fetchRoomState();
      const companion = pickCompanion(state);
      const houseMap = await fetchHouseMap();

      // 夜间不再整轮跳过 (2026-12-10):
      //   用户要求「独自生活」+「在睡觉可以继续睡」——
      //   以前一到夜里 (23:00~08:00) 就整轮 return, AI 直接冻住,
      //   既没法自己上床, 也没法「选择继续睡」。
      //   现在只做一件事: 【它已经在睡就别打扰】——
      //   睡着时这一轮不调 LLM (省一次后台 API), 它就这么接着睡;
      //   醒着的时候照常问它要干什么 (提示词里会告诉它夜深了)。
      if (shouldSkipNightTick(companion)) {
        console.log('[花园小屋] 夜里它在睡觉, 这一轮不打扰 (它会接着睡)');
        return null;
      }

      // 2026-12-30: 防重复素材 (自己前几轮说过的话 / 上一轮之后宠物的新话)
      //   ⚠️ 只跑一次 loadRecentPatrol, 首轮 / 重试 / 提示词都用这一份。
      const patrol = await loadRecentPatrol(chat);
      // 2026-12-31: 宠物说过话 (还没回过的) → 这一轮开口直接回它
      const petReplyTo = takePendingPetSpeech(chat);
      const info = { state, companion, houseMap };
      const raw = await askLLM(chat, info, { patrol: patrol, petReplyTo: petReplyTo });
      let parsed = parseAutonomy(raw);
      // 2026-12-30: 首轮模型到底给没给心里话 (没给 → 后面补问一次)
      const firstHadText = !!parsed.text;

      // 🔴 2026-12-30: 模型还是说了重复的话 (跟以前说过的一样 / 在复述宠物的话)
      //   → 带重试说明再问一次。第二次有内容且不重复就采用;
      //     还重复就保留第一轮的动作, 把重复的那句台词置空不播 (宁可不说话, 也不原样刷屏)。
      const echo = findEcho(parsed.text, patrol);
      if (echo) {
        console.log('[花园小屋] 这句跟之前/宠物的话重复了, 让它重说一次:', echo);
        let retryParsed = { text: '', actions: [] };
        try {
          const retryRaw = await askLLM(chat, info, { patrol: patrol, petReplyTo: petReplyTo, retryNote: echo });
          retryParsed = parseAutonomy(retryRaw);
        } catch (e) {
          console.warn('[花园小屋] 重说那一轮失败:', (e && e.message) || e);
        }
        const retryEcho = findEcho(retryParsed.text, patrol);
        if (!retryEcho && (retryParsed.text || retryParsed.actions.length)) {
          parsed = retryParsed;
        } else {
          parsed = {
            text: (retryParsed.text && !retryEcho) ? retryParsed.text : '',
            actions: parsed.actions.length ? parsed.actions : retryParsed.actions
          };
        }
      }

      // 🔴 2026-12-30: 用户原话「他应该还是得说一句心里话吧?」
      //   首轮模型只交了动作、没写 text → 带点名再问一次, 把心里话补上。
      //   (只在「首轮压根没给 text」时补问; 复述被丢掉的不再追问第三次, 免得白花钱。)
      if (!parsed.text && !firstHadText && parsed.actions.length) {
        console.log('[花园小屋] 这一轮只给了动作没写心里话, 让它补一句');
        try {
          const fixRaw = await askLLM(chat, info, { patrol: patrol, petReplyTo: petReplyTo, missingText: true });
          const fixParsed = parseAutonomy(fixRaw);
          const fixEcho = findEcho(fixParsed.text, patrol);
          if (fixParsed.text && !fixEcho) {
            parsed = {
              text: fixParsed.text,
              actions: fixParsed.actions.length ? fixParsed.actions : parsed.actions
            };
          } else {
            console.log('[花园小屋] 补问还是没给出新的心里话, 这一轮就先只做动作');
          }
        } catch (e) {
          console.warn('[花园小屋] 补问心里话失败:', (e && e.message) || e);
        }
      }

      // 🔴 2026-12-30 (第二轮): 用户原话「一次巡视做一个行动, 一句话。现在是重复说话没有动作,
      //   感觉是动作被卡住了就无限循环」→ 正常巡视时用户已经退出小屋 (visible=false),
      //   这段才是治那个死循环的地方: 模型只给了心里话、没给动作 (或者动作被解析丢了)
      //   → 带点名再问一次, 要它从清单里挑一件现在就能做的。
      //   还是拿不到动作 → 这一轮【当没发生】(不播那句只有话没有事的台词, 免得刷屏、原地打转)。
      if (!parsed.actions.length && parsed.text) {
        const badAction = (parsed.dropped && parsed.dropped[0]) || '';
        console.log('[花园小屋] 这一轮只说了话没给动作, 让它重挑一件事做'
          + (badAction ? (' (认不出的动作: ' + badAction + ')') : ''));
        try {
          const actRaw = await askLLM(chat, info, { patrol: patrol, petReplyTo: petReplyTo, noAction: true, badAction: badAction });
          const actParsed = parseAutonomy(actRaw);
          const actEcho = findEcho(actParsed.text, patrol);
          if (actParsed.actions.length) {
            parsed = {
              text: (actParsed.text && !actEcho) ? actParsed.text : parsed.text,
              actions: actParsed.actions
            };
          } else if (actParsed.dropped && actParsed.dropped.length) {
            console.warn('[花园小屋] 补问的动作还是认不出, 原样:', actParsed.dropped[0]);
          }
        } catch (e) {
          console.warn('[花园小屋] 补动作那一轮失败:', (e && e.message) || e);
        }
        if (!parsed.actions.length) {
          // 2026-12-30 (第四轮): 模型两轮都不给动作 → 代码兜底挑一件稳当的事做
          //   (像猫那样: 动作由前端决定, 模型只负责那句心里话)。
          //   不然这一轮只剩「只有话没有事」, 用户看到的就是「完全没有行动小字、每轮重复说话」。
          const roomNow = (companion && companion.current_room && companion.current_room !== 'mushroomTown')
            ? companion.current_room
            : ((state && state.scene && state.scene.id) || '');
          const fb = pickFallbackAction(houseMap, roomNow, {
            inTown: selfInTown(companion),
            visible: !!(window.isGardenRoomVisible && window.isGardenRoomVisible()),
            lastTick: lastTickInfo
          });
          if (fb) {
            console.log('[花园小屋] 模型两轮都没给出动作 → 代码兜底挑了一件事: ' + JSON.stringify(fb)
              + ' / 模型原样: ' + String(raw).slice(0, 200));
            parsed = { text: parsed.text, actions: [fb], fallback: true };
          } else {
            console.log('[花园小屋] 还是没有动作, 也没东西可兜底 —— 这一轮跳过 (不播只有话没有事的台词)'
              + ' / 模型原样: ' + String(raw).slice(0, 200));
            lastTickInfo = { at: Date.now(), text: parsed.text || '', actions: [] };
            return null;
          }
        }
      }

      if (!parsed.actions.length && !parsed.text) {
        console.log('[花园小屋] AI 这一轮什么都没说也没做');
        lastTickInfo = { at: Date.now(), actions: [], text: '' };
        return null;
      }

      // 执行动作 (跨房间的先换房, 指令由宿主转给小屋)
      const currentRoomId = (state && state.scene && state.scene.id) || '';
      const results = await runAutonomyActions(parsed.actions, houseMap, currentRoomId, chat);

      // 播报【行动】: 「走到卧室, 躺到床上」——
      //   用户没进小屋也知道他在干什么 (用户 2026-12-10 要求)。
      //   只播报真正执行成功的动作 (跳过/失败的不播)。
      //   ⚠️ 2026-12-26: 没做成的那几条改成【也播一条说明】——
      //   用户原话「他说要去收菜, 我进屋发现菜没被收」→ 光有心里话没有交代,
      //   用户会以为功能坏了。现在说清楚是「你在看着这间屋」还是「没走成」。
      for (const item of results) {
        if (!item) continue;
        if (item.ok) {
          await broadcastAutonomyAction(chat, item.action, houseMap, item.roomId, item.fromRoomId);
        } else if (item.skipped || item.error) {
          await broadcastAutonomySkip(
            chat, item.action, houseMap, item.roomId, item.skipped || item.error,
          );
        }
      }

      // 播报【他说的话】: 单独一条气泡 (2026-12-26 用户要求, 见 broadcastAutonomySpeech)。
      //   以前是跟在行动播报后面用「—— 」接在同一行小字里 → 又长又看不清。
      //   ⚠️ 不管有没有动作执行成功都发 —— 心里话是"他说的话", 不该因为动作失败就丢掉。
      const visible = !!(window.isGardenRoomVisible && window.isGardenRoomVisible());
      if (parsed.text) {
        // 用户在小屋里 → 顺带头顶也冒个气泡 (applyEmbeddedRoomActions 没参与, 这里自己来)
        // 2026-12-31: 不管用户在看哪边都发 —— 路由会按「他现在在哪」送到 2D 小屋或小镇,
        //   形象在哪就在哪显示、在哪说话。
        if (typeof window.gardenRoomSay === 'function') {
          try { await window.gardenRoomSay(parsed.text); } catch (e) { /* ignore */ }
        }
        if (petReplyTo) {
          // 2026-12-31: 这一轮是回宠物 → 蓝白实心描边的「直接对宠物说」, 回完把那条记号清掉
          await broadcastPetReply(chat, parsed.text, petReplyTo.petName);
          if (pendingPetSpeech && pendingPetSpeech.ts === petReplyTo.ts) pendingPetSpeech = null;
        } else {
          await broadcastAutonomySpeech(chat, parsed.text);
        }
      }

      lastActionAt = Date.now();
      // 2026-12-30: 记下这一轮的结果 → 下一轮提示词的「你上一轮做了什么」+ 换件事做
      lastTickInfo = {
        at: Date.now(),
        text: parsed.text || '',
        actions: results.map(function (r) {
          if (!r) return null;
          return {
            ok: !!r.ok,
            label: r.ok ? describeAutonomyAction(r.action, houseMap, r.roomId, r.fromRoomId) : '',
            intent: r.ok ? '' : describeAutonomyIntent(r.action, houseMap, r.roomId),
            skipped: r.skipped || '',
            error: r.error || '',
            reason: r.reason || '',
            // 2026-12-30 (第二轮): 没做成的是哪件家具 / 哪个交互 —— 下一轮提示词点名别再挑
            fid: (r.action && r.action.furnitureId) || '',
            inter: (r.action && r.action.interaction) || ''
          };
        }).filter(Boolean)
      };
      // ⚠️ 动作被跳过时别打 ✅ —— 用户在屋里 + 选了别的房间的家具 = 指令没执行。
      const actionNames = parsed.actions.map(a => a.action).join(',') || '(只是说话)';
      const okCount = results.filter(r => r && r.ok).length;
      const executed = parsed.actions.length ? okCount > 0 : true;
      console.log(`[花园小屋] ${executed ? '✅' : '⚠️'} 自主行动: ${actionNames}`
        + (parsed.actions.length && !executed ? ' (没执行成 —— 原因见上一条跳过播报)' : '')
        + ` / 台词: ${parsed.text ? '「' + parsed.text.substring(0, 30) + '」' : '(无)'}`
        + ` / 用户${visible ? '在小屋里' : '不在小屋里'}`
        + ` / API: ${lastApiInfo ? (lastApiInfo.sameAsMain ? '⚠️主API(后台槽位没单独配)' : '后台活动槽位')
          + ' ' + lastApiInfo.model + ' @' + lastApiInfo.host : '未知'}`);
      return { actions: parsed.actions, text: parsed.text, results: results, visible: visible };
    } catch (e) {
      console.error('[花园小屋] 自主生活失败:', e.message);
      return null;
    } finally {
      running = false;
    }
  }

  // ---------------------------------------------------------------- 启停

  function start() {
    if (intervalId) return;
    // 2026-12-31: 挂上「宠物说话 → 先记下来, 等下次巡视开口时回它」的监听 (幂等)
    ensurePetSpokeHook();
    const config = getConfig();
    if (!config.enabled) {
      console.log('[花园小屋] 自主生活未启用, 不启动');
      return;
    }
    const intervalMs = config.intervalMin * 60 * 1000;
    intervalId = setInterval(() => { runTick(); }, intervalMs);
    console.log(`[花园小屋] ✅ 自主生活启动, 间隔 ${config.intervalMin} 分钟`);
    console.log('[花园小屋] 注: PWA 被系统杀掉 setInterval 就停 —— 跟现有主动消息巡视同一个命');

    // PWA 激活 → 立刻跑一次
    //   【用户 2026-12-10】「像宠物一样, PWA首次激活的时候跑一次」
    //   写法照宠物屋 modules/pet-nest.js:4897-4903 (startPatrol 之后延迟 2.5 秒 speakOnWake)。
    //   force=true = 跳过「距上次行动至少 N 分钟」, 也【跳过聊天门禁】——
    //   【用户 2026-12-10】「PWA打开首跑不要受聊天限制，打开必须跑一次」。
    if (activationTimer) clearTimeout(activationTimer);
    activationTimer = setTimeout(() => {
      activationTimer = null;
      // 2026-12-31: 激活首跑不再 force —— 一样要等用户 10 分钟没说话 (不每次打开都烧一次额度)
      Promise.resolve(runTick())
        .catch(e => console.warn('[花园小屋] 激活首跑失败:', (e && e.message) || e));
    }, 2500);

    // 2026-12-12: 猫 (渺渺) 的巡视也归这套开关管 —— 它的巡视刚从主聊天框搬进小屋体系。
    //   跟男娃共用一个「AI 自主生活」开关: 关了, 屋里的人和猫都不自己动。
    try {
      if (window.RoomPetProactive && typeof window.RoomPetProactive.start === 'function') {
        window.RoomPetProactive.start();
      }
    } catch (e) { /* 忽略 */ }
  }

  function stop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    clearChatResume();
    // 2026-12-12: 猫的巡视一起停 (同一套开关)
    try {
      if (window.RoomPetProactive && typeof window.RoomPetProactive.stop === 'function') {
        window.RoomPetProactive.stop();
      }
    } catch (e) { /* 忽略 */ }
    console.log('[花园小屋] 自主生活停止');
  }

  // ---------------------------------------------------------------- 对外接口

  window.RoomProactive = {
    start: start,
    stop: stop,
    tick: runTick,
    isRunning: () => !!intervalId,
    parseAutonomy: parseAutonomy,
    // 2026-12-31: 男娃直接回应宠物 (宠物对话链用)
    replyToPet: replyToPet,
    // 2026-12-08: 给探针/调试用 —— 确认后台巡视真的走后台活动槽位
    resolveBackgroundApi: resolveBackgroundApi,
    getLastApiInfo: () => lastApiInfo,
    // 2026-12-10: 给探针/调试用 —— 提示词素材 + 跨房间执行
    formatHouseMap: formatHouseMap,
    formatSelfState: formatSelfState,
    formatClock: formatClock,
    formatPetState: formatPetState,
    // 2026-12-26: 巡视时把「宠物最近说了什么」带进提示词 (男娃才应得了它)
    formatRecentPetSpeech: formatRecentPetSpeech,
    // 2026-12-20: 宠物照顾 (喂宠物)
    formatPetNestStatus: formatPetNestStatus,
    fetchPetNestStatus: fetchPetNestStatus,
    historyToMessages: historyToMessages,
    normalizePetAction: normalizePetAction,
    runPetAction: runPetAction,
    buildAutonomyPrompt: buildAutonomyPrompt,
    shouldSkipNightTick: shouldSkipNightTick,
    isSleepingState: isSleepingState,
    roomOfFurniture: roomOfFurniture,
    furnitureOf: furnitureOf,
    isUrgentFarmAction: isUrgentFarmAction,
    // 2026-12-20 S3: 库存 / 做菜
    formatCookStatus: formatCookStatus,
    // 2026-12-22 S5: 花瓶 / 插花
    formatVaseStatus: formatVaseStatus,
    formatCompostStatus: formatCompostStatus,
    describeAutonomyAction: describeAutonomyAction,
    pickFallbackAction: pickFallbackAction,
    describeAutonomyIntent: describeAutonomyIntent,
    broadcastAutonomyAction: broadcastAutonomyAction,
    broadcastAutonomySkip: broadcastAutonomySkip,
    broadcastAutonomySpeech: broadcastAutonomySpeech,
    isMainChatBusy: isMainChatBusy,
    cleanThought: cleanThought,
    getConfig: getConfig,
    pushChatMessage: pushChatMessage,
    runAutonomyActions: runAutonomyActions,
    // 2026-12-30: 防重复 / 上一轮结果 (探针 & 回归测试用)
    isTooSimilar: isTooSimilar,
    normalizeSayText: normalizeSayText,
    loadRecentPatrol: loadRecentPatrol,
    findEcho: findEcho,
    formatLastTickBlock: formatLastTickBlock,
    rememberOwnText: rememberOwnText,
    getLastTickInfo: () => lastTickInfo,
    getRecentOwnTexts: () => recentOwnTexts.slice(),
    // 2026-12-28: 蘑菇小镇 (地点 + 站位) —— 探针 / 调试用
    townStatus: townStatus,
    townPlaceName: townPlaceName,
    fetchHouseMap: fetchHouseMap,
    fetchRoomState: fetchRoomState
  };

  // 页面加载后自动启动
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(start, 5000); });
  } else {
    setTimeout(start, 5000);
  }

  console.log('[花园小屋] ✅ 模块加载完成');
})();
