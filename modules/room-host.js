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

  // 2026-12-25: bump 到 0.1.15 —— 小屋侧 room-garden-night.js 加了「夜里窗户/落地门变黑」,
  //   沙盒壳要重新拉一次才会带上新的脚本版本号。
  // 2026-12-28: bump 到 0.1.24 —— 小屋侧按房间加载贴图 (room-textures.json) + 大图动作帧按需 +
  //   相机外跳过计算。沙盒壳要重新拉一次, 否则手机上还是旧的 main.js/RoomScene.js。
  // 2026-12-31: bump 到 0.1.25 —— RoomServiceClient 跨区默认落点按角色区分 + 小镇坐标回报。
  var SANDBOX_URL = 'room-sandbox/index.html?v=0.1.25';
  var frame = null;
  var ready = false;
  var visible = false;
  /** 用户开过一次花园小屋 —— 之后才允许 AI 在后台自主生活。 */
  var everOpened = false;

  // ---------------------------------------------------------------- 世界坐标权威 (2026-12-29)
  //
  // 【为什么要有这一份】用户 2026-12-29:
  //   「为什么同一个世界要有两个男娃? 我在客厅喊, 会投到小镇上? 小镇和花园同时有两个男娃?
  //     男娃和宠物在整个世界只能有一个坐标」
  //
  //   根因: 2D 小屋 (room-sandbox) 和 3D 小镇 (mushroom-town) 各存各的角色状态:
  //   · 2D:  RoomServiceClient.characterRecords —— room (哪间房) + positions[roomId] (像素格)
  //   · 镇:  town.js 的 actors 数组 —— pos {x,z} (米), 纯内存
  //   两边【从不通信】→ 同一时间真的存在两份「男娃」, 各有各的坐标。
  //
  // 【这一份是什么】世界只有一份「谁在哪」的权威, 放在宿主这里 (两边 iframe 的中间人):
  //   {
  //     owner:     { zone: 'house'|'town', room: 'garden', x, y, z },
  //     companion: { ... },
  //     pet:       { ... },
  //   }
  //   · zone='house' → 他在 2D 小屋的某间房 (room 有效, x/y 是像素格)
  //   · zone='town'  → 他在 3D 小镇上 (x/z 是米)
  //   2D 和小镇都只是【渲染端】: 谁不在自己这边, 就不画他。
  //   这样「一个世界一个坐标」才真的成立 —— 不是两份状态互相同步, 是只有一份。
  //
  // ⚠️ 2D 那边的 current_room 过滤机制 (RoomScene.applyAuthorityState:
  //    roleRoom !== currentRoomId → 销毁该角色的 actor) 正好就是我们要的「不在我这就不画」。
  //    所以 2D 侧只要知道「他在镇上」就够了 —— 那边把 current_room 设成 'mushroomTown'
  //    就会自动把他从每一间屋的画面里抹掉, 一行 Phaser 代码都不用改。
  var worldPlacement = {
    owner: { zone: 'house', room: 'home', x: 0, y: 0, z: 0 },
    companion: { zone: 'house', room: 'home', x: 0, y: 0, z: 0 },
    pet: { zone: 'house', room: 'home', x: 0, y: 0, z: 0 },
  };

  /** 某个角色现在在哪个区 ('house' | 'town')。 */
  function zoneOf(characterId) {
    var p = worldPlacement[characterId];
    return (p && p.zone) || 'house';
  }

  /**
   * 把世界坐标同步给两边 (2026-12-29)。
   *
   * 【谁在哪】唯一权威 = 2D 小屋的 characterRecords (record.room):
   *   'mushroomTown' → 他在镇上;  别的房间 id → 他在屋里那间房。
   *   (2D 那边本来就持久化在 localStorage, 刷新页面也不丢 —— 比宿主内存可靠。)
   *
   * 【同步两件事】
   *   ① → 小镇: presence 命令, 告诉它「谁在镇上 + 站哪儿」
   *      不在镇上的 → 小镇不画他 (这就是「两个男娃」变「一个」的机制)
   *   ② → 2D:   角色在镇上时, 2D 侧 record.room = 'mushroomTown'
   *      → 2D 那边的 current_room 过滤规则自动把他从每间屋抹掉
   *
   * @param {object} [opts] { silent: true } 只读不写 (探针用)
   */
  async function syncWorldPlacement(opts) {
    var o = opts || {};
    // 1. 从 2D 读权威 (谁在哪间房 / 在不在镇上)
    var state = null;
    try {
      var s = await requestCommand({ kind: 'state' }, 6000);
      if (s && s.ok && s.state) state = s.state;
    } catch (e) { /* ignore */ }
    if (!state || !Array.isArray(state.characters)) return false;

    var changed = false;
    var townActors = [];
    for (var i = 0; i < state.characters.length; i++) {
      var ch = state.characters[i];
      if (!ch || !ch.id) continue;
      var inTown = String(ch.current_room || '') === 'mushroomTown';
      var p = worldPlacement[ch.id];
      if (!p) {
        p = worldPlacement[ch.id] = { zone: 'house', room: String(ch.current_room || ''), x: 0, y: 0, z: 0 };
      }
      var newZone = inTown ? 'town' : 'house';
      if (p.zone !== newZone) { p.zone = newZone; changed = true; }
      if (!inTown) p.room = String(ch.current_room || '');
      // 坐标: 2D 那边统一放在 character.position 里。
      //   在镇上时 position = {x, z} (米制); 在屋里时 position = {x, y} (像素格)。
      var pos = ch.position || null;
      var px = pos && Number.isFinite(Number(pos.x)) ? Number(pos.x) : p.x;
      var pz = pos && Number.isFinite(Number(pos.z)) ? Number(pos.z) : p.z;
      if (inTown) {
        if (Number.isFinite(px)) p.x = px;
        if (Number.isFinite(pz)) p.z = pz;
      }
      townActors.push({
        id: ch.id,
        present: inTown,
        x: Number.isFinite(px) ? px : (p.x || 0),
        z: Number.isFinite(pz) ? pz : (p.z || 0),
      });
    }

    // owner (用户化身) 的在场不看 record.room, 看【用户此刻是不是正面对着小镇】——
    //   用户走进镇上时他在镇上; 用户回屋了他就回屋。
    //   (owner 在 2D 那边的 current_room 恒等于用户视野, 不反映他是不是在看镇上。)
    //   ⚠️ 他的坐标【不】带过去: 2D 那边 owner 的 position 是像素格 (x=32,y=70),
    //     当米制塞进 3D 镇 → owner 跑到几十米外 → 镜头跟着他 → 整个镇子都在画面外。
    //     他在镇上的位置由用户自己在 3D 里走动决定。
    for (var oi = 0; oi < townActors.length; oi++) {
      if (townActors[oi].id === 'owner') {
        townActors[oi].present = userInTown();
        townActors[oi].x = undefined;
        townActors[oi].z = undefined;
        break;
      }
    }

    // 2. 把「谁在镇上」推给小镇 (它只画在场的)
    if (townReady()) {
      try {
        await global.mushroomTownRequest({ kind: 'presence', actors: townActors }, 6000);
      } catch (e) { /* ignore */ }
      // 2026-12-31: 【不再回写】—— 以前这里把小镇当前状态 (常常还是出生点) 写回 2D 权威,
      //   会把角色上次记下的位置冲掉。现在改成: 小镇走到 / 停下时主动报 mushroom:actorPos
      //   (见下面的 mushroom-town:actor-pos 监听), 宿主再写回 2D 权威。
    }
    void changed;
    void o;
    return true;
  }

  /**
   * 用户此刻【人】在哪 —— 小镇开着不等于人在镇上。
   *
   * ⚠️ 2026-12-29 这个区分是必须的: 小镇改成「隐藏不销毁」以后,
   *   「小镇开着」和「用户在镇上」彻底解耦了 —— 小镇可以在后台一直活着,
   *   而用户人在 2D 小屋里。这时候把命令投给小镇就是投错了地方
   *   (用户在客厅喊人, 人却往小镇跑 —— 用户原话「我在客厅喊, 会投到小镇上?」)。
   *
   * 判定: 宿主这边「小镇 iframe 是不是盖在最上面」。
   *   · 小镇可见 (用户在看它) → 用户在镇上
   *   · 小镇隐藏 (挪到屏幕外) → 用户在屋里
   */
  function userInTown() {
    try {
      return !!(global.MushroomTownHost && typeof global.MushroomTownHost.isUserFacing === 'function'
        && global.MushroomTownHost.isUserFacing());
    } catch (e) { return false; }
  }

  // 命令序号: 同一个 id 用来把 room:commandResult 对回发起的那条命令。
  var commandSeq = 0;
  var pending = new Map();

  /** 提示词上下文缓存 (跟宠物屋 getCachedContext 一个套路)。 */
  var cachedContext = '';
  var cachedContextAt = 0;
  /** 只有小屋开着时才把「行动指令」那段给 AI —— 没住进屋就别教它发号施令。 */
  var cachedRulesEnabled = false;
  /**
   * 上下文缓存多久算过期 (毫秒)。
   *
   * 🔴 2026-12-11: 以前这个缓存【只在 room:ready 和动作执行后刷新】——
   *   小屋一直开着的时候, AI 换了房间 / 用户换了位置, 主聊天喂给模型的
   *   还是几十分钟前的旧数据 → 模型「不知道自己住哪」, 还会说「你没收到房间信息吗?」
   *   (用户 2026-12-11 实测截图)。
   *   → 现在改成【过期就重拉】, 主聊天取上下文时顺手刷一下。
   */
  var CONTEXT_TTL_MS = 20000;
  /** 拉上下文时的并发锁 (别同时发一堆 describe/state 过去)。 */
  var contextRefreshing = null;
  /** 场景签名 (画面变了没) —— refreshContext 时一起算好。 */
  var cachedSceneSignature = '';
  /** 屋里那只宠物的名字 (2026-12-12: @渺渺 路由用, 缓存一次) */
  var cachedPetName = '';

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

  /**
   * 角色活动名 -> 中文。
   *
   * 🔴 2026-12-11 用户原话: 「还有再给AI一个用户娃在做什么的提示, 比如睡觉, 比如休息什么的」
   *   词表跟沙盒 main.js 的 ACTIVITY_LABELS 对齐 (源: RoomServiceClient 的 ACTIVITY_BY_ACTION:
   *   idle / moving / sit / sleep / rest / work / read / watch_tv)。
   *   以前这些词沙盒早就报上来了, 只是没喂给模型。
   */
  var ACTIVITY_LABELS = {
    idle: '闲着',
    moving: '走动',
    sit: '坐着',
    sleep: '睡觉',
    rest: '休息',
    work: '干活',
    read: '看书',
    watch_tv: '看电视',
    scrubbing: '搓泡泡',
    cook: '做饭',
    scrub: '搓泡泡',
    // 2026-12-19 (S2b): 菜畦农活
    water: '浇水',
    fertilize: '施肥',
    harvest: '收菜',
    sleep_together: '一起睡觉',
    rest_together: '一起休息',
    sit_together: '一起坐着',
    work_together: '一起干活',
    read_together: '一起看书'
  };

  /** 交互动作 -> 中文 (跟沙盒 main.js 的 INTERACTION_LABELS 同一套词)。 */
  var INTERACTION_LABELS = {
    sleep: '睡觉',
    rest: '休息',
    sit: '坐下',
    sit_bar: '坐下',
    work: '工作',
    read: '看书',
    toggle_tv: '开关电视',
    bathe: '泡澡',
    scrub: '搓泡泡',
    cook: '做饭',
    // 2026-12-19 (S2b): 菜畦农活 —— AI 男娃能去浇水/施肥/收菜
    water: '浇水',
    fertilize: '施肥',
    harvest: '收菜',
    // 2026-12-23: 堆肥小屋 (AI 也能参与投料/取肥)
    compost_add: '投料',
    compost_collect: '取肥',
  };

  /**
   * 菜畦现状 -> 给 AI 看的一段话 (2026-12-19 S2b)。
   *
   * 【为什么要有】光告诉 AI「菜畦可以浇水」不够 —— 它不知道【现在】该不该去。
   *   状态由沙盒的 RoomServiceClient.houseMap() 算好挂在家具的 status 字段上。
   * @returns {string} 空串 = 没状态 / 不用管
   */
  function formatFarmStatus(houseMap) {
    if (!Array.isArray(houseMap) || !houseMap.length) return '';
    // 🔴 2026-12-28 用户实测:「花需要浇水不会去浇, 就算让他浇, 他也只能按着
    //    一个箱子浇水, 不知道哪些箱子需要浇」。
    //    根因: 这个函数【遇到第一件带 status 的家具就 return】——
    //      第一个箱子「不用管」时就直接返回了, 后面三个箱子渴了/熟了 AI 根本看不见;
    //      就算第一个箱子渴了, 也只报它一个 → 表现就是「只会盯一个箱子浇」。
    //    修法: 把【所有】带 status 的家具都列出来 (先列需要干活的, 再列不用管的),
    //      并且明确告诉它「每个箱子要单独发一次指令」。
    var needLines = [];
    var idleLines = [];
    for (var i = 0; i < houseMap.length; i++) {
      var room = houseMap[i];
      if (!room) continue;
      var list = room.furniture || [];
      for (var j = 0; j < list.length; j++) {
        var f = list[j];
        if (!f || !f.status || !f.status.hasCrop) continue;
        var status = f.status;
        var roomName = ROOM_LABELS[room.roomId] || room.roomId || '';
        var base = roomName + '的' + (f.label || '菜畦');
        if (!status.urgentAction) {
          idleLines.push('- ' + base + '：' + (status.message || '不用管') + '。');
          continue;
        }
        var verb = INTERACTION_LABELS[status.urgentAction] || status.urgentAction;
        needLines.push('- **' + base + '**：' + (status.message || '需要干活')
          + '。需要的话可以用 ' + status.urgentAction + '（' + verb + '）。');
      }
    }
    var lines = needLines.concat(idleLines);
    if (needLines.length > 1) {
      lines.push('- ⚠️ 上面这些是【不同】的箱子，每个都要单独走一次、单独发一次指令，'
        + '一次只能管一个箱子。');
    }
    return lines.join('\n');
  }

  /** 小时数说成人话 (品种单里用): 90 -> "3.8 天", 18 -> "18 小时" */
  function fmtHours(h) {
    var n = Number(h) || 0;
    if (n < 24) return n + ' 小时';
    return (n / 24).toFixed(1) + ' 天';
  }

  /**
   * 花箱 / 菜畦 / 碗莲能种什么 + 花箱现在什么状态 → 给 AI 看的一段
   *
   * 【用户原话 2026-12-23】「今天种花发现 AI 不知道有哪些品种的花种可以种,
   *   想询问他的意见种什么也不行」
   *   → 以前提示词里只在花箱【有作物】时才提一句现状, 花箱空着的时候 AI 完全不知道
   *     能种玫瑰/洋桔梗/飞燕草…… 现在把品种库整份列出来, 空的箱子也照常列。
   *
   * 【用户原话 2026-12-25】「AI 现在只知道有哪些花可以种, 不知道有哪些菜和碗莲可以种,
   *   这两个的清单也给它一个啊, 不然我想问他种什么他都不知道」
   *   → 补上菜畦（veg + fruit）和鱼池碗莲（LOTUS）两份清单。
   */
  function formatFlowerCatalog(flower) {
    if (!flower) return '';
    var lines = [];
    var varieties = Array.isArray(flower.varieties) ? flower.varieties : [];
    var vegetables = Array.isArray(flower.vegetables) ? flower.vegetables : [];
    var lotus = Array.isArray(flower.lotus) ? flower.lotus : [];

    if (varieties.length) {
      lines.push('# 花园的花箱（能种这些花）');
      lines.push('- 可种品种（' + varieties.length + ' 种，括号里是种到开花要多久 / 每坑几朵 / 能收几次）：');
      lines.push('  ' + varieties.map(function (v) {
        return (v.name || v.key) + '（' + v.key + '，约 ' + fmtHours(v.growHours) + ' / 每坑 ' + (Number(v.yield) || 1)
          + ' 朵 / 可收 ' + (Number(v.regrow) || 1) + ' 次）';
      }).join('、'));
      var boxes = Array.isArray(flower.boxes) ? flower.boxes : [];
      if (boxes.length) {
        var STATE_CN = { idle: '还没翻土', tilled: '翻好土了、空着', sown: '已经种上了' };
        lines.push('- 四个花箱现在：' + boxes.map(function (b) {
          return (b.label || b.id) + ' ' + (STATE_CN[b.state] || b.state);
        }).join('；') + '。');
      }
      lines.push('- 种花是用户自己点花箱面板选的，你不用种；你能去浇水（water）、施肥（fertilize）、收花（harvest）。');
      lines.push('- 施肥（2026-12-23 起）：一份肥施一个坑，缩短那个坑【当前阶段】的时间，不增加产量。');
      lines.push('  肥料 4 种：普通肥（-15%）/ 高速肥（-35%）/ 极速肥（-60%）/ 有机肥（当前阶段直接结束）。');
      lines.push('  每种肥在每个坑的每个阶段只能用 1 次（有机肥不限次数）。');
      lines.push('  施肥时带上 fertilizer 参数，例如 {"interaction":"fertilize","fertilizer":"fert_fast"}；不写就用普通肥。');
    }

    if (vegetables.length) {
      if (lines.length) lines.push('');
      lines.push('# 菜畦（能种这些菜 / 水果）');
      lines.push('- 可种品种（' + vegetables.length + ' 种，括号里是种到成熟要多久 / 每坑收几个 / 能收几次）：');
      lines.push('  ' + vegetables.map(function (v) {
        return (v.name || v.key) + '（' + v.key + '，' + (v.cat === 'fruit' ? '水果' : '蔬菜')
          + '，约 ' + fmtHours(v.growHours) + ' / 每坑 ' + (Number(v.yield) || 1)
          + ' 个 / 可收 ' + (Number(v.regrow) || 1) + ' 次）';
      }).join('、'));
      lines.push('- 种菜是用户自己点菜畦面板选的，你不用种；你能去浇水（water）、施肥（fertilize）、收获（harvest）。');
      lines.push('- 用户问「种点什么好」时，菜畦也照上面这份品种单给建议（可以按成熟快慢、能不能连收几次来推荐）。');
    }

    if (lotus.length) {
      if (lines.length) lines.push('');
      lines.push('# 鱼池碗莲（能种这些）');
      lines.push('- 品种（' + lotus.length + ' 种，鱼池最多同时 ' + (Number(flower.lotusMax) || 5) + ' 朵）：'
        + lotus.map(function (l) { return (l.name || l.key) + '（' + l.key + '）'; }).join('、'));
      lines.push('- 碗莲是用户自己点鱼池面板种的，你不用种；你能去收（harvest）。');
    }

    if (!lines.length) return '';
    lines.push('- 用户问「种点什么好」时，就照上面这几份品种单给建议。');
    return lines.join('\n');
  }

  /**
   * 冰箱库存 + 现在能做的菜 → 给 AI 看的一段 (2026-12-20 S3 做菜)
   *
   * 【用户原话】「进了库存以后 AI 能不能知道用冰箱里的物资做菜?」
   *   → 以前提示词里【完全没有库存】, AI 不可能知道该做什么菜。
   */
  function formatCookStatus(cook) {
    if (!cook || !Array.isArray(cook.items) || !cook.items.length) {
      return '- 冰箱现在是空的 —— 去花园种点菜, 熟了收下来就进冰箱了。';
    }
    var lines = ['# 冰箱里的东西（做菜的原料从这里出）'];
    cook.items.forEach(function (it) {
      lines.push('- ' + (it.name || it.key) + '（' + it.key + '）× ' + (Number(it.qty) || 0));
    });
    var okList = Array.isArray(cook.cookable) ? cook.cookable : [];
    if (okList.length) {
      lines.push('');
      lines.push('照着菜谱现在能做的：' + okList.map(function (d) { return d.name; }).join('、'));
    }
    lines.push('');
    lines.push('做菜（橱柜 home-kitchen-cabinet-1 的 cook）有两种报法：');
    lines.push('· 照菜谱：{"type":"room_action","action":"use","furniture_id":"home-kitchen-cabinet-1","interaction":"cook","recipe":"菜谱key"}');
    lines.push('· 自己配菜：「菜谱不用固定，你看着冰箱里有什么就做什么」——');
    lines.push('  {"type":"room_action","action":"use","furniture_id":"home-kitchen-cabinet-1","interaction":"cook","dish":"番茄炒蛋","ingredients":["veg_tomato","pantry_egg"]}');
    lines.push('⚠️ 自己配菜时 ingredients 里至少写一样冰箱里真有的当主料；没写的配料（油盐酱醋糖蛋姜葱奶米）默认家里有，不用写。');
    lines.push('⚠️ 做完会扣掉写的那些料，冰箱数量会减少。');
    // 2026-12-27 用户:「收了的菜必须一顿全部做完, 这不合理…不能选择一个菜品只做一个菜」
    lines.push('⚠️ 一次只做【一道】菜：做完这道就停，别把冰箱里能做的菜一次全做完。');
    return lines.join('\n');
  }

  /**
   * 花瓶 + 现在能插的花 → 给 AI 看的一段 (2026-12-22 S5 插花)
   *
   * 【用户原话】「花应该收进那个准备插花的花瓶？点那个花瓶看可用于插花的花」
   *            +「AI 和我决定做插花的时候，由生图接口现生成一束花」
   *   → AI 得知道客厅茶几上有个花瓶、现在有哪些花能插，才会主动去插。
   */
  function formatVaseStatus(vase) {
    if (!vase || !Array.isArray(vase.flowers)) return '';
    var lines = ['# 花瓶（客厅茶几上，home-vase-1）'];
    if (!vase.flowers.length) {
      lines.push('- 现在没有能插的花 —— 去花园的花箱里种几盆，开了收了才有花材。');
      return lines.join('\n');
    }
    lines.push('- 能拿来插花的花（每种 1 朵）：');
    vase.flowers.forEach(function (f) {
      lines.push('  · ' + (f.name || f.itemKey) + '（' + f.itemKey + '）× ' + (Number(f.qty) || 0));
    });
    if (vase.current && vase.current.name) {
      lines.push('- 花瓶里现在插着：' + vase.current.name
        + (vase.current.by === 'ai' ? '（' + 'AI 插的' + '）' : '（你插的）'));
    }
    lines.push('');
    // 🔴 2026-12-29 用户:「既然AI不选花就插不了，那改一下提示词强制让他选花啊，
    //    把可以插的花都告诉他」。
    //    以前这里【写死了 flower_rose_gold / flower_gypsophila】当示例 ——
    //    库存里没有这两个品种时, AI 照抄示例必然失败（「这些花不够」）。
    //    现在: 示例里的品种【从上面那份清单里现取】, 并且明确写成必填。
    var sampleKeys = vase.flowers.slice(0, 2).map(function (f) { return f.itemKey; });
    lines.push('插花（AI 主动插，插完会弹一张卡片送给用户）：');
    lines.push('{"type":"room_action","action":"use","furniture_id":"home-vase-1","interaction":"arrange","flowers":'
      + JSON.stringify(sampleKeys) + '}');
    lines.push('⚠️ **flowers 是必填的** —— 不写这一项就插不了，命令会直接失败。');
    lines.push('⚠️ 只能从上面【能拿来插花的花】那份清单里挑 1~3 种，品种 key 要一模一样'
      + '（上面每个品种后面括号里那个就是 key）；每种算 1 朵，插完会扣库存。');
    lines.push('⚠️ 花束是现画的一束，花瓶里始终只有一束（新的换掉旧的），不是越插越多。');
    lines.push('⚠️ 没被要求时别为了「应景」乱插 —— 用户在场时插完会弹卡片，太频繁会烦。');
    return lines.join('\n');
  }

  /**
   * 鱼塘 → 给 AI 看的一段 (2026-12-23)
   *   AI 要能自己决定「现在该不该去钓鱼」，以及知不知道现在能钓到什么。
   */
  function formatFishPondStatus(fp) {
    if (!fp) return '';
    var lines = ['# 鱼塘（花园里，garden-fish-pond-1）'];
    var hour = Number(fp.hour);
    var h = (Number.isFinite(hour) ? hour : new Date().getHours());
    var period = (h >= 5 && h < 9) ? '清晨' : (h >= 9 && h < 11) ? '上午'
      : (h >= 11 && h < 15) ? '中午' : (h >= 15 && h < 18) ? '下午' : '夜里';
    lines.push('- 现在是' + period + '（' + h + ' 点）。这个时段能钓到：'
      + ((fp.liveFish && fp.liveFish.length) ? fp.liveFish.join('、') : '（这个时段没有鱼）'));
    if (fp.shadow) {
      lines.push('- 水面上现在有个' + (fp.shadow.typeName || '鱼影')
        + '（' + (fp.shadow.fishKey || '') + '）。');
    } else if (fp.phase === 'waiting') {
      lines.push('- 你抛的那一竿还在等咬钩（约 ' + Math.ceil((fp.biteInMs || 0) / 1000) + ' 秒）。');
    } else if (fp.phase === 'biting') {
      lines.push('- 咬钩了！只剩 ' + Math.ceil((fp.windowLeftMs || 0) / 1000) + ' 秒，快用 fish 收竿。');
    } else {
      lines.push('- 水面暂时没有鱼影，过几秒再看。');
    }
    // 2026-12-28 用户实测:「他早上钓到鱼也不知道，又成了不知道自己钓到鱼了」——
    //   这条说明以前【只有水面上有没有鱼影】, 没有 AI 自己那一竿的状态和结果,
    //   所以它以为还在等鱼, 就一直坐在鱼塘边不起来。
    //   (巡视那条路 room-proactive 早就写进去了, 聊天这条漏了, 现在补成一样。)
    if (fp.aiSession) {
      var aiLeft = Math.max(0, Math.ceil(((Number(fp.aiSession.biteAt) || 0) - Date.now()) / 1000));
      lines.push('- 【你正在钓鱼】这一竿还没收，大约还要 ' + aiLeft
        + ' 秒咬钩，收竿是自动的，你不用动手。');
    } else if (fp.lastAiResult) {
      var lr = fp.lastAiResult;
      var lrAgo = Math.max(0, Math.round((Date.now() - (Number(lr.at) || 0)) / 1000));
      var when = (lrAgo <= 90) ? '刚刚' : (lrAgo + ' 秒前');
      if (lr.hit) {
        lines.push('- 【你上一竿的结果】' + when + '你钓到一条 ' + (lr.size || '?') + 'cm 的'
          + (lr.name || '鱼') + '，已经放进冰箱了。这一竿已经结束，你可以起身去做别的事。');
      } else {
        lines.push('- 【你上一竿的结果】' + when + '你那一竿鱼跑了，什么都没钓到。'
          + '这一竿已经结束，你可以起身去做别的事，也可以过一会儿再钓。');
      }
    }
    lines.push('- 鱼影越大越稀有也越难：小影=鲫鱼，中影=鲤鱼/鲶鱼，大影=鲈鱼/鲷鱼，特大影=金枪鱼。');
    lines.push('- 鲶鱼和金枪鱼只在夜里出，鲈鱼清晨/傍晚，鲷鱼中午。');
    lines.push('- 抛竿后等 30 秒~1 分钟咬钩；用户收竿后还要按鱼影档位掷成功率（小影 70%、中影 60%、大影 50%、特大影 20%），不中就是脱钩。');
    if (fp.biggest) {
      lines.push('- 本塘最大纪录：' + (fp.biggest.size || '?') + 'cm（' + (fp.biggest.by === 'ai' ? '你钓的' : '用户钓的') + '），一共 ' + (fp.total || 0) + ' 条。');
    }
    lines.push('- 钓鱼用 interaction "fish"；AI 不看卡时机，按鱼影稀有度掷成功率（小影 50%，特大影只有 10%），每个塘 5 分钟一竿。');
    return lines.join('\n');
  }

  /**
   * 堆肥箱 → 给 AI 看的一段 (2026-12-22 S6, 2026-12-23 重做)
   *   AI 得知道「有几份厨余、能不能取肥」，不然它做了一堆菜也不知道能换肥。
   *   2026-12-23: 加了暴击 / 保底 / 概率表, 而且 AI 自己也能去投料取肥。
   */
  function formatCompostStatus(cp) {
    if (!cp) return '';
    var lines = ['# 堆肥小屋（花园里，garden-compost-hut-1）'];
    lines.push('- 攒了 ' + (Number(cp.scrap) || 0) + ' 份厨余（上限 ' + (cp.cap || 9) + ' 份，每做一道菜 +1）');
    if (cp.startedAt && cp.ready) {
      lines.push('- 有一轮发酵好了 —— 提醒用户去点【取肥】，或你自己用 compost_collect 取。');
    } else if (cp.startedAt) {
      lines.push('- 正在发酵，还要 ' + Math.ceil(Number(cp.remainHours) || 0) + ' 小时。');
    } else if ((Number(cp.scrap) || 0) >= (cp.scrapPerFert || 3)) {
      lines.push('- 厨余够投一次料了（' + (cp.scrapPerFert || 3) + ' 份），可以提醒用户去投，'
        + '或你自己用 compost_add 投料。');
    } else {
      lines.push('- 还没攒够，再差 ' + ((cp.scrapPerFert || 3) - (Number(cp.scrap) || 0)) + ' 份厨余。');
    }
    var table = Array.isArray(cp.table) ? cp.table : [];
    if (table.length) {
      lines.push('- 投 3 份厨余 → 12 小时后随机出 1 份肥：'
        + table.map(function (t) {
          var nm = (t.key === 'fert_normal') ? '普通肥' : (t.key === 'fert_fast') ? '高速肥'
            : (t.key === 'fert_rapid') ? '极速肥' : (t.key === 'fert_organic') ? '有机肥' : t.key;
          return nm + ' ' + (Number(t.w) || 0) + '%';
        }).join(' / '));
      lines.push('- 另有 ' + Math.round((Number(cp.doubleChance) || 0) * 100)
        + '% 概率双份暴击；连续 ' + (Number(cp.pityLimit) || 10)
        + ' 次没出极速/有机，下一炉必出极速（现在已 ' + (Number(cp.pityCount) || 0) + ' 次）。');
    }
    lines.push('- 肥料【按坑按阶段】：一份肥施一个坑，缩短那个坑【当前阶段】的时间（不再加产量）。');
    return lines.join('\n');
  }

  /**
   * 家具 id -> {label, roomId}。
   *
   * 用来把 characters[].active_furniture_id 翻成「粉色欧式大床」这种中文 ——
   * 不然模型只看到 home-bed-1 这种 id, 不知道那是床还是柜子。
   * 当前这间的家具 (describe) 优先于全屋清单 (houseMap)。
   */
  function furnitureIndex(describe, houseMap) {
    var index = {};
    var add = function (list, roomId) {
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        var f = list[i];
        if (f && f.id && !index[f.id]) {
          index[f.id] = { label: f.label || f.id, roomId: roomId, interactions: f.interactions || [] };
        }
      }
    };
    if (describe) add(describe.furniture, describe.room);
    if (houseMap && houseMap.length) {
      for (var r = 0; r < houseMap.length; r++) {
        if (houseMap[r]) add(houseMap[r].furniture, houseMap[r].roomId);
      }
    }
    return index;
  }

  /**
   * 用户那个小人现在在干什么 -> 给模型看的一句中文。
   *
   * 2026-12-11 用户: 「再给AI一个用户娃在做什么的提示, 比如睡觉, 比如休息什么的」
   * @returns {string} 空 = 没在做什么 (闲着)
   */
  function describeOwnerDoing(owner, furnIndex) {
    if (!owner) return '';
    var activity = String(owner.activity || '');
    if (!activity || activity === 'idle') return '';
    var label = ACTIVITY_LABELS[activity] || '';
    if (!label) label = INTERACTION_LABELS[String(owner.interaction || '')] || '';
    if (!label) return '';
    var furnId = String(owner.active_furniture_id || '');
    var furn = furnId && furnIndex ? furnIndex[furnId] : null;
    var text = '**' + label + '**';
    if (furn) text += '（在「' + furn.label + '」上）';
    return text;
  }

  /** 全屋地图缓存 (每间房 + 能交互的家具) —— 自主生活提示词要靠它。 */
  var cachedHouseMap = null;
  var cachedHouseMapAt = 0;
  /** 2026-12-20 S3: 冰箱库存 + 能做的菜 (houseMap 顶层带回来的) */
  var cachedCookStatus = null;
  var cachedVaseStatus = null;
  var cachedCompostStatus = null;
  /** 2026-12-23: 鱼塘现状 (houseMap 顶层带回来的) */
  var cachedFishPondStatus = null;
  /** 2026-12-23: 花箱可种的花品种清单 (houseMap 顶层带回来的) */
  var cachedFlowerCatalog = null;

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
   *
   * 🔴 2026-12-29 用户实测:「今天看见还是失败, 只是有播报了, 想收菜, 还是没走成」。
   *    上一版把 iframe 挪到 `left:-9999px` —— 那是【视口外】。Chrome 对移出视口的
   *    iframe 一样会节流 rAF（不只是 display:none 才停），于是 Phaser 该停还是停,
   *    `switchRoom` / 走路全都不推进 → gardenRoomTravel 20 秒超时 → travel_failed。
   *    → 尺寸和位置都保持【在视口内】, 只靠 opacity 藏起来 + z-index 垫到最底。
   *      这样浏览器认为它「可见」, rAF 照跑, AI 的换房/走路才真的能推进。
   *    ⚠️ 代价: 离屏仍在以 100% 尺寸渲染（有 GPU 开销）。要 AI 真的自己过日子,
   *       它那间屋子就必须真的还在跑 —— 这个代价值。
   */
  function applyFrameVisibility(show) {
    if (!frame) return;
    if (show) {
      frame.style.width = '100%';
      frame.style.height = '100%';
      frame.style.left = '0';
      frame.style.top = '0';
      frame.style.opacity = '1';
      frame.style.visibility = 'visible';
      frame.style.pointerEvents = 'auto';
      frame.style.zIndex = '2147483647';
    } else {
      // 隐藏: 留在视口内 (保 rAF), 透明 + 垫底 + 不挡点击
      // ⚠️ 2026-12-29 晚: 再加一道 visibility:hidden。
      //   用户实测「退出小屋了还是很容易点到书房那个书桌, 被跳转去图书馆」——
      //   opacity:0 + pointer-events:none + z-index:-1 在探针里是挡得住的
      //   (elementFromPoint 命中不到 iframe), 但真机上仍可能点到, 所以叠一层
      //   visibility:hidden 当保险。它跟 display:none 不同: 元素仍在渲染树里,
      //   iframe 内部文档的 rAF 不会被停 (这一点用探针验过: 帧数照涨)。
      frame.style.width = '100%';
      frame.style.height = '100%';
      frame.style.left = '0';
      frame.style.top = '0';
      frame.style.opacity = '0';
      frame.style.visibility = 'hidden';
      frame.style.pointerEvents = 'none';
      frame.style.zIndex = '-1';
    }
    visible = !!show;
  }

  /**
   * 小镇开着时把 2D 小屋的渲染循环睡掉 (2026-12-28 降负 ①)。
   *
   * 【为什么】用户: 「小镇开着时暂停/静默 2D 小屋的渲染」。
   *   小镇是盖在小屋上面的全屏 iframe —— 底下那间 Phaser 屋子以前还在 60fps 满速画,
   *   两个 WebGL 上下文叠着跑 (= 2026-11-05 影院真机发烫那一类)。
   *   小屋隐藏时不能用 display:none (浏览器会停掉 rAF → 逐帧动作永远走不完, 见
   *   applyFrameVisibility 的注释), 所以不靠 CSS: 直接让 Phaser 的 TimeStep 睡觉
   *   (raf.stop()) —— 一帧都不画, JS 也停。
   *
   * 【顺序别反】
   *   · 睡: loop.pause() (记下暂停时刻) → loop.sleep() (停 RAF)
   *   · 醒: loop.resume() (resetDelta: lastTime=now + 清 delta 历史) → loop.wake()
   *     resume 里那步必须在 wake 之前 —— 不然醒来第一帧 delta = 睡了好几分钟那么大。
   *
   * 【睡了不影响什么】state / describe / houseMap 都是直接读 RoomServiceClient 的数据
   *   (不靠循环) → 小镇开着时照旧能拉到 2D 屋子的状态喂给 AI。
   *   同源 iframe 直接读属性; 拿不到 (还没加载好 / 版本不对) 就静默跳过。
   */
  function sleepRoomLoop() {
    try {
      var g = frame && frame.contentWindow && frame.contentWindow.__roomGame;
      if (!g || !g.loop || !g.loop.running || typeof g.loop.sleep !== 'function') return false;
      if (typeof g.loop.pause === 'function') g.loop.pause();
      g.loop.sleep();
      return true;
    } catch (e) { return false; }
  }

  function wakeRoomLoop() {
    try {
      var g = frame && frame.contentWindow && frame.contentWindow.__roomGame;
      if (!g || !g.loop || g.loop.running || typeof g.loop.wake !== 'function') return false;
      if (typeof g.loop.resume === 'function') g.loop.resume();
      g.loop.wake();
      return true;
    } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- 开 / 关

  function createFrame() {
    // 2026-12-28 兜底: 有个「僵尸」小镇 iframe 盖着 (frame 变量指不到它) → 先清掉,
    //   不然新小屋建好了用户也看不见 (只会以为「又进了小镇」)。
    try {
      var staleTown = document.getElementById('mushroom-town-frame');
      if (staleTown && !(global.MushroomTownHost
        && typeof global.MushroomTownHost.isOpen === 'function'
        && global.MushroomTownHost.isOpen())) {
        staleTown.remove();
      }
    } catch (e) { /* ignore */ }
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
    // 2026-12-29 修正: 退出小屋 = 把【小镇也收起来】, 不是销毁它。
    //
    //   老代码 (2026-12-28 加的) 是直接 closeMushroomTown() —— 当时为了修
    //   「退出小屋后点悬浮球又进了小镇」那个 bug。但那个 bug 的真根因是
    //   小镇 iframe 盖在最上层 (position:fixed + 全屏 + z-index 顶满),
    //   正确修法是把小镇【挪到屏幕外】(透明 + 垫底 + 不吃点击), 不是销毁。
    //   销毁的代价: 整个镇子连同 AI 在镇上的位置一起没了 ——
    //   「一个世界一个坐标」直接不成立 (用户原话: 「男娃和宠物在整个世界只能有一个坐标」)。
    //
    //   现在: 小镇收起来 (场景留着, AI 还能在镇上巡视), 2D 小屋也收起来。
    //   用户回到 330 主界面, 点悬浮球不会再误进小镇 (它已经垫底不吃点击了)。
    try {
      if (global.MushroomTownHost && typeof global.MushroomTownHost.isOpen === 'function'
        && global.MushroomTownHost.isOpen()
        && typeof global.hideMushroomTown === 'function') {
        global.hideMushroomTown(true);
      }
    } catch (e) { /* ignore */ }
  }

  /** 重新显示小屋 (之前隐藏过)。 */
  function showGardenRoom() {
    if (!frame) return false;
    // 2026-12-28 兜底: DOM 里有个「僵尸」小镇 iframe (frame 变量指不到它, 但盖在最上层)
    //   → 先清掉。不然小屋显示了用户也看不见, 只会以为「又进了小镇」。
    try {
      var staleTown = document.getElementById('mushroom-town-frame');
      if (staleTown && !(global.MushroomTownHost
        && typeof global.MushroomTownHost.isOpen === 'function'
        && global.MushroomTownHost.isOpen())) {
        staleTown.remove();
      }
    } catch (e) { /* ignore */ }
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
    // 2026-12-16: 开小屋之前先修「被切碎的动图格」(老数据) ——
    //   小屋一启动就把 IndexedDB 里的图读进角色包, 修晚了它会读到还没修的坏数据,
    //   播起来就是九块碎片乱闪 (用户原话「随便传什么图上去都显示的乱七八糟的」)。
    var repair = (global.RoomCharacterUI && typeof global.RoomCharacterUI.repairSheetFrames === 'function')
      ? global.RoomCharacterUI.repairSheetFrames()
      : Promise.resolve(0);
    Promise.resolve(repair).catch(function () { /* ignore */ }).then(function () {
      createFrame();
    });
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

  // ---------------------------------------------------------------- 影院沙盒

  /**
   * 开影院沙盒 —— 小屋里点那台大电视过来的 (2026-12-12)。
   *
   * 【为什么不自己建 iframe】
   *   影院沙盒那个 iframe 是 cinema-room.js 建的, 它还管着三件事:
   *   iOS 键盘的视口转发、聊天数据下发、退出时的回收兜底。
   *   在这儿重建一份必然漏掉其中几件 → 直接复现「退出影院后外面点不动」那个老事故。
   *   所以复用宿主现成的入口: 那个「影院」按钮的 click 走的是同一条路。
   */
  function openCinemaSandbox() {
    var btn = document.getElementById('open-cinema-sandbox-btn');
    if (!btn) return false;
    try {
      btn.click();
    } catch (e) {
      return false;
    }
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
  function openRoomCharacterSettings(opts) {
    characterSettingsFromRoom = true;
    characterSettingsReturnScreen = currentScreenId();
    if (frame) closeGardenRoom();
    // 2026-12-16: 衣柜弹窗里的「管理素材 →」会带 { role, outfit } 过来 ——
    //   先把「我的人物」页预选到那个角色的那套装扮, 再切页。
    var o = opts || {};
    if (o.role && global.RoomCharacterUI && typeof global.RoomCharacterUI.preselect === 'function') {
      try { global.RoomCharacterUI.preselect(o.role, o.outfit || ''); } catch (e) { /* ignore */ }
    }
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
      if (frame) {
        // 2026-12-16: 在「我的人物」里上传的图 / 新建的装扮 → 小屋得重新读一遍才生效。
        //   iframe 一直是活的 (只是藏成 1×1, 见 applyFrameVisibility) —— 角色包只在启动时
        //   读一次 IndexedDB, 不重载的话回到小屋看到的还是老贴图 (换装/新素材都不生效)。
        try {
          ready = false;
          frame.src = SANDBOX_URL;
        } catch (e) { /* ignore */ }
      }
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
   * 小屋里三个角色头顶显示的名字 = PWA 上的角色名。
   *
   * 「我」    → 这个会话里你用的昵称
   * 「AI 角色」→ 当前会话的角色名 (chat.name)
   * 「宠物」  → 角色包里 roles.pet.displayName (渺渺)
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
    // 2026-12-13: 宠物也有名字 —— 权威在「我的人物」设置页 (IndexedDB),
    //   那边没存过就空着 (resolveIdentity 会用角色包里的默认名补上)。
    return { owner: { name: ownerName }, companion: { name: companionName }, pet: { name: '' } };
  }

  /** 角色包里宠物那一行的默认名 (渺渺)。 */
  async function defaultPetName() {
    try {
      if (global.RoomCharacterSpec && typeof global.RoomCharacterSpec.loadPack === 'function') {
        var pk = await global.RoomCharacterSpec.loadPack();
        var role = pk && pk.roles && pk.roles.pet;
        if (role && role.displayName) return String(role.displayName);
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  async function resolveIdentity() {
    var identity = currentIdentity();
    try {
      if (global.RoomCharacterStore && typeof global.RoomCharacterStore.getIdentity === 'function') {
        var saved = await global.RoomCharacterStore.getIdentity();
        if (saved && saved.ownerName) identity.owner.name = saved.ownerName;
        if (saved && saved.companionName) identity.companion.name = saved.companionName;
        // 2026-12-13: 宠物名字独立 (以前没有这一项, 宠物蹭的是 AI 角色的名字)
        if (saved && saved.petName) identity.pet.name = saved.petName;
      }
    } catch (e) { /* ignore */ }
    // 2026-12-13: 宠物名字还没存过 → 用角色包里的默认名 (渺渺)。
    //   ⚠️ 别让它空着发出去 —— 沙盒那边 applyNames 会把 displayName 覆盖成空/默认值,
    //   宠物头顶就会显示成 "宠物" 而不是 "渺渺"。
    if (!identity.pet.name) {
      var fallback = await defaultPetName();
      if (fallback) identity.pet.name = fallback;
    }
    return identity;
  }

  function pushIdentity() {
    if (!frame) return;
    // 2026-12-13: 名字可能刚被改过 (宠物改名 / AI 角色改名)
    //   → 把缓存的宠物名扔掉, 下次 roomPetName() 重新问沙盒, 别拿旧的。
    cachedPetName = '';
    resolveIdentity().then(function (identity) {
      postToFrame({
        type: 'room:command', id: 'room-identity',
        cmd: {
          kind: 'identity',
          owner: identity.owner,
          companion: identity.companion,
          pet: identity.pet,
        },
      });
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
  /**
   * 蘑菇小镇开着时, 这几种「让人 / 猫动起来」的命令改投到小镇 (2026-12-28)。
   *   · move / say / stop       —— AI 回复里 room_action 走的那条路
   *   · petWander / petCome     —— 宿主巡视 / 「到我这儿」走的那条路
   * 只转发白名单里的: state / describe / houseMap / use 照旧发给 2D 小屋
   * (提示词上下文、做菜、家具状态都靠它们, 不能断)。
   */
  var TOWN_FORWARD_KINDS = { move: 1, say: 1, stop: 1, petWander: 1, petCome: 1,
    // 2026-12-28: 抓一帧画面给主 API 看图 —— 人在小镇里时得抓小镇那一帧,
    //   不然 AI 看的是底下那间 2D 小屋 (它以为自己在花园, 图里却是镇子 → 说梦话)。
    capture: 1 };

  /**
   * 2026-12-31: 这条命令该不该投给小镇 —— 看【被命令的角色】在哪个区。
   *   · say: who 指谁就看谁 (petChat → pet; 不写 → companion)
   *   · move / stop: 看 who (不写 → companion)
   *   · petWander / petCome: 看 pet
   *   · capture: 照旧看用户是不是正面对小镇 (抓的是用户眼前那一帧)
   */
  function townForwardAllowed(cmd) {
    if (!cmd || !TOWN_FORWARD_KINDS[cmd.kind]) return false;
    if (cmd.kind === 'capture') return userInTown();
    var who = '';
    if (cmd.kind === 'say' || cmd.kind === 'move' || cmd.kind === 'stop') {
      who = String(cmd.who || 'companion');
      if (who === 'petChat') who = 'pet';
    } else if (cmd.kind === 'petWander' || cmd.kind === 'petCome') {
      who = 'pet';
    }
    if (!who) return false;
    if (who === 'owner') return userInTown();
    return zoneOf(who) === 'town';
  }

  function requestCommand(cmd, timeoutMs) {
    // 🔴 2026-12-29 (第三轮): 【总闸】用户在镇上, 而被命令的人还在屋里 →
    //   任何路径发来的 move 都【先把他搬进镇】, 再投给小镇。
    //
    //   用户原话:「你要把宠物一起修哦, 我刚才在镇上隔空喊AI男娃, 男娃进来了, 宠物进不来」
    //   +「关键不止要隔空, 还要他们自己能自主进去」
    //
    //   【为什么放在这里】以前每条路各判一次跨区 (规则层 / 猫的巡视 / AI 自己写的
    //   room_action) —— 漏一条就是「他一动不动」, 而且【静默失败】, 用户只会觉得
    //   「他没理我」。放在这个唯一入口上, 三条路一起通, 以后加新路也不用再补。
    //
    //   ⚠️ 不会递归: bringToTown → travelCharacterAcrossZones 发的是 travelAcrossZones,
    //      不是 move。
    // 2026-12-31: 只有「去小镇某地点」(kind:'place') 才顺手把他搬进镇;
    //   2D 的格子 / 屋里角色目标不强行搬 (那是屋里的指令, 搬进镇反而动不了)。
    var isTownPlaceMove = !!(cmd && cmd.kind === 'move' && cmd.target && cmd.target.kind === 'place');
    if (cmd && cmd.kind === 'move' && !cmd._crossedToTown && isTownPlaceMove) {
      var whoId = cmd.who === 'pet' ? 'pet' : 'companion';
      if (userInTown() && townReady() && zoneOf(whoId) !== 'town') {
        return (async function () {
          var brought = await bringToTown(whoId);
          if (!brought || !brought.ok) {
            return { ok: false, error: (brought && brought.error) || 'cross_to_town_failed' };
          }
          // ⚠️ 打标记再递归: 万一搬完状态没立刻更新 (zoneOf 还是 'house'),
          //   不加这个标记就会【自己套自己】—— 无限递归。
          var again = {};
          for (var k in cmd) { if (Object.prototype.hasOwnProperty.call(cmd, k)) again[k] = cmd[k]; }
          again._crossedToTown = true;
          return requestCommand(again, timeoutMs);
        })();
      }
    }
    // 🔴 2026-12-29 修正: 转发的前提是【用户当前正面对着小镇】, 不是【小镇开着】。
    //
    //   老代码只判 MushroomTownHost.isReady() (小镇活着且桥通了) —— 而注释里
    //   写的却是「用户当前在小镇里」。注释和代码不一致, 以前被「离开小镇必关」
    //   这个巧合掩盖了 (小镇开着 ⟺ 用户在镇上)。
    //   现在小镇改成常驻后台 (用户不在时它也活着, AI 还能在镇上巡视), 这个巧合没了
    //   → 老代码立刻变成真 bug: 用户在 2D 客厅喊人, 命令全被投到后台小镇,
    //   2D 里的男娃一条都收不到 (用户原话「我在客厅喊, 会投到小镇上?」)。
    //
    //   现在按 isUserFacing() 判断 —— 只有用户正看着小镇, 命令才投给小镇。
    //   (⚠️ 跟「谁在哪」也有关: 见 worldPlacement —— 命令最终该投给哪边,
    //    要按【被命令的人】在哪来定, 不只按用户在哪。)
    // 2026-12-31: 按【被命令的角色现在在哪】路由, 不再看用户在不在镇上。
    //   男娃在镇上 → 他的 move/say/stop 一律给小镇 (哪怕用户人在屋里);
    //   他在屋里 → 一律给 2D 小屋。宠物同理。
    if (townForwardAllowed(cmd) && townReady()) {
      return global.mushroomTownRequest(cmd, timeoutMs);
    }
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
      // 降负 ① (2026-12-28): 小镇已经开着的时候新起的 2D 循环立刻睡掉
      //   (比如人在小镇里, 猫的巡视 ensureGardenRoom 把隐藏小屋拉了起来 → room:ready 才到)
      //   🔴 2026-12-29: 判据改成「用户正面对着小镇」—— 小镇常驻后台以后,
      //   「开着」不再代表用户在看它 (用户可能在 2D 屋里, 小镇在后台藏着)。
      if (userInTown()) sleepRoomLoop();
      // 告诉小屋「屋里的人是谁」—— 聊天面板顶上那一行
      resolveIdentity().then(function (identity) {
        postToFrame({ type: 'room:chat', session: identity.companion.name || '屋里的人' });
      });
    } else if (d.type === 'room:closed') {
      closeGardenRoom();
    } else if (d.type === 'room:open-character-settings') {
      // 小屋里点右上角的齿轮 / 衣柜弹窗「管理素材」→ 打开宿主的「我的人物」页
      openRoomCharacterSettings({ role: d.role, outfit: d.outfit });
    } else if (d.type === 'room:open-target') {
      // 小屋里点了「跳转类」家具 → 开对应的沙盒
      //   'cinema'       → 家庭影院沙盒 (书房墙上那台大电视)
      //   'library'      → 图书馆沙盒 (书房沙发前面的书桌)
      //   'mushroomTown' → 蘑菇小镇 (花园那个花拱门, 2026-12-27)
      var openTarget = String(d.target || '');
      if (openTarget === 'library') openReadingSandbox();
      else if (openTarget === 'mushroomTown' && typeof global.openMushroomTown === 'function') global.openMushroomTown();
      else openCinemaSandbox();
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

  /**
   * 影院关掉之后, 如果花园小屋还开着 → 把宿主后台任务重新停掉。
   *
   * 【为什么要补这一刀】
   *   影院那边退出时会无条件 resumeHostTimers() (它只知道「影院关了, 恢复」),
   *   但这时小屋可能正开着 —— 小屋开着的时候宿主后台任务本来就该是停着的
   *   (不然 AI 会在你盯着屋子的时候另外去找主聊天 API 说话)。
   */
  global.addEventListener('message', function (e) {
    var d = e.data || {};
    if (!d || d.type !== 'cinema:closed') return;
    if (frame && visible) pauseHostTimers();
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
   * 「给 AI 看画面」的策略 —— 主 API 能不能真的看到屋里的画面。
   *
   * 🔴 2026-12-11 用户原话:
   *   「主聊天那套通过别的模型识图的方式也不会好, 主API还是只能看到文字描述,
   *     我其实是想让他自己看到图」
   *   「目前主聊谷歌API, 倒是按次计算, 发图不发图都是一样的价,
   *     但怕其他API句句都发图贵」
   *
   * → 所以规则是【省着发】, 不是每句都发:
   *   ① 只在【小屋那轮】发 (普通 330 聊天不发 —— 那是另一回事)
   *   ② 画面没变就不发 (变没变看场景签名)
   *   ③ 兜底: 每 ROOM_FRAME_EVERY_TURN 轮发一张 (免得他太久没"看")
   *   ④ 开关 gardenRoomVisionEnabled 关掉 = 一张都不发
   */
  var ROOM_FRAME_EVERY_TURN = 6;
  var ROOM_FRAME_MAX_SIZE = 512;
  var ROOM_FRAME_QUALITY = 0.55;

  /** 「给 AI 看画面」开关开着没 (全局设置, 默认开)。 */
  function visionEnabled() {
    var gs = (global.state && global.state.globalSettings) || {};
    return gs.gardenRoomVisionEnabled !== false;
  }

  /**
   * 「AI 自主生活」开关开着没。
   *
   * 【用户 2026-12-11 原话】
   *   「设置里不是有个开关吗, 开关没关他就住在小屋里, 关了就没这回事」
   *   → 开关 = 「他是不是住在这间屋子里」的总开关。
   *   → 关了 = 小屋对他不存在 (提示词里一个字都不提)。
   *   → 开了 = 他就住在这儿, 哪怕小屋这会儿没开着。
   *
   * 【为什么不能只看「小屋开没开」】
   *   小屋没开 ≠ 他不住这儿 —— 他只是这会儿不在家 (后台巡视照样在屋里生活)。
   *   以前用「小屋开着没」当条件 → 他没打开小屋时, 主聊天里小屋那段整个是空的
   *   → 模型压根不知道自己有家。
   */
  function autonomyEnabled() {
    var gs = (global.state && global.state.globalSettings) || {};
    return gs.gardenRoomAutonomyEnabled !== false;
  }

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
  // ---------------------------------------------------------------- 蘑菇小镇 (2026-12-28)

  /**
   * 蘑菇小镇开着时的现状 (地点清单 + 三个人的站位)。
   *
   * 【为什么要单独一份】(用户 2026-12-28:
   *   「把这两件事补了, 让AI男娃和宠物都知道这些地点, 后台巡视也加入这些地点」)
   *   小镇本体在 iframe 沙盒里, 它的 state() 就带 6 个地点 (id / 名字 / 开没开张 / 坐标)。
   *   以前 room-host 的 requestCommand 只把【动作】转发给小镇 (TOWN_FORWARD_KINDS),
   *   state / describe / houseMap 照旧发 2D 小屋 (提示词、做菜、家具状态都靠它们, 不能断)
   *   → 结果就是: 小镇开着的时候, AI 的提示词里写的还是「你现在在花园」,
   *     脑子里一个小镇地点都没有, 也没法自己写对 place_id。
   *   → 现在单独拉一份小镇 state 缓存下来, 拼进提示词 (男娃 + 猫各一份)。
   *
   * ⚠️ 这份数据【只用来拼提示词】—— 小屋那边的 state / describe / houseMap 一个字不动。
   */
  var cachedTownState = null;

  /** 小镇开着并且桥通了没。 */
  function townReady() {
    return !!(global.MushroomTownHost && global.MushroomTownHost.isReady()
      && typeof global.mushroomTownRequest === 'function');
  }

  /**
   * 小镇地点的【静态兜底表】(2026-12-29)。
   *
   * 【为什么需要】用户 2026-12-29 原话:
   *   「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?
   *     告诉他们让他们腿儿着去吧, 他们说提示词里没有坐标, 不知道怎么能进蘑菇小镇」
   *
   *   真根因: 小镇 iframe 是【懒加载】的 —— 用户没点过花拱门 → iframe 还不存在
   *   → townReady() = false → cachedTownState = null → 「小镇那一段提示词」整个不出现
   *   → AI 脑子里【根本没有这个地方】, 只能回「提示词里没有坐标」。
   *   而且 recognizeCompanionCommand 也用 townReady() 当门 → 用户说「去小镇玩」也不认。
   *
   * 【怎么用】小镇活着的时候【一律用小镇自己报的那份】(带 ready / 坐标, 权威);
   *   这份只在小镇还没加载时兜底 —— 让它「知道有这个地方、知道有哪些地点、知道怎么去」。
   *
   * ⚠️ 这份表【必须跟 mushroom-town/town.js 的 PLACES 对得上】(id + 中文名)。
   *   改了 town.js 的 PLACES 忘了这里 → 提示词里会少一个地点。
   *   探针 _reports/probe_town_bring.mjs 拿两边的 id 对账, 漂了会红。
   */
  var TOWN_PLACES_STATIC = [
    { id: 'tarot', name: '占卜屋' },
    { id: 'bakery', name: '烘焙坊' },
    { id: 'travel', name: '旅行社' },
    { id: 'adventure', name: '冒险馆' },
    // 0.2.49 (2027-01-02): town.js 的 candy 换成 cotton-cottage 的「棉花糖小屋」(id 不变)
    { id: 'candy', name: '棉花糖小屋' },
    { id: 'candytree', name: '糖果树屋' },
    // 0.2.50 (2027-01-02): town.js 0.2.50 新加「草莓餐厅」(糖果屋街对面, 能走进去)
    { id: 'cafe', name: '草莓餐厅' },
    { id: 'playground', name: '游乐场' },
    // 0.2.44 (2027-01-02): 游乐场换成 cloudtop-park (落到地上, 不要云岛) —— 园里 9 件设施 (id + 名字跟 town.js PLACES 对齐)
    { id: 'wheel', name: '星愿摩天轮' },
    { id: 'carousel', name: '玫瑰旋转木马' },
    { id: 'coaster', name: '穿云过山车' },
    { id: 'cups', name: '午后旋转茶杯' },
    { id: 'chairs', name: '彩虹飞椅' },
    { id: 'ship', name: '天鹅海盗船' },
    { id: 'tower', name: '星星跳楼机' },
    { id: 'lake', name: '天鹅湖' },
    { id: 'castle', name: '云顶城堡' }
  ];

  /**
   * 小镇地点表 —— 【小镇报的优先, 静态表兜底】。
   *
   * 提示词 / 认地名 / 播报地名 三处都走这里, 这样「小镇还没加载」和「小镇开着」
   * 两种情况对 AI 来说是同一套说法, 不会出现「开着就认得、没开就不认得」。
   */
  function townPlaces() {
    var live = (cachedTownState && cachedTownState.places) || [];
    if (live.length) return live;
    return TOWN_PLACES_STATIC;
  }

  /** 从小镇拉一次 state。拉不到就清空 (小镇关了就别留旧数据)。 */
  async function refreshTownState() {
    if (!townReady()) {
      cachedTownState = null;
      return null;
    }
    try {
      var r = await global.mushroomTownRequest({ kind: 'state' }, 6000);
      var st = (r && r.ok) ? r.state : null;
      cachedTownState = (st && Array.isArray(st.places) && st.places.length) ? st : null;
    } catch (e) {
      cachedTownState = null;
    }
    return cachedTownState;
  }

  /** 镇上离 (x,z) 最近的地点。 */
  function nearestTownPlace(townState, x, z) {
    var best = null;
    var list = (townState && townState.places) || [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || typeof p.x !== 'number' || typeof p.z !== 'number') continue;
      var d = Math.hypot(p.x - x, p.z - z);
      if (!best || d < best.d) best = { place: p, d: d };
    }
    return best;
  }

  /** 某个人在镇上待在哪儿 —— 「在占卜屋门口」/「在镇上 (离占卜屋还有 9 米)」。 */
  function whereInTown(townState, ch) {
    var p = nearestTownPlace(townState, ch.x, ch.z);
    if (!p) return '在镇上走着';
    if (p.d <= 5) return '在' + p.place.name + '门口';
    return '在镇上 (离' + p.place.name + '还有 ' + Math.round(p.d) + ' 米)';
  }

  /** 这个人是谁 (给提示词里那一行用)。 */
  function townActorLabel(ch, who) {
    if (who === 'pet' && ch.id === 'pet') return '你';
    if (who !== 'pet' && ch.id === 'companion') return '你';
    if (ch.display_name) return ch.display_name;
    if (ch.id === 'companion') return '男娃';
    if (ch.id === 'pet') return '小猫';
    return '家里人';
  }

  /**
   * 小镇那一段提示词。
   *
   * @param {object|null} townState refreshTownState() 的缓存
   * @param {string} who 'companion' (男娃) | 'pet' (猫) —— 措辞略有不同
   * @param {boolean} [selfInTown] 【我 (AI 自己) 现在在不在镇上】—— 2026-12-29
   * @returns {string} 小镇关着 / 拉不到 → 空串 (那这一段就整个不出现)
   */
  function formatTownStatus(townState, who, selfInTown) {
    // 2026-12-29: 小镇【还没加载过】时也要有这一段 (用静态兜底表) ——
    //   否则 AI 完全不知道小镇存在 (用户原话「他们说提示词里没有坐标」)。
    var places = ((townState && townState.places) || []).length
      ? townState.places : TOWN_PLACES_STATIC;
    if (!places.length) return '';
    var inTown = selfInTown === undefined ? true : !!selfInTown;
    var lines = [];
    lines.push('');
    lines.push('## 蘑菇小镇 (从花园的花拱门走出去的那个露天小镇)');
    if (inTown) {
      lines.push('- 你**人现在在蘑菇小镇**, 不在屋子里 —— 上面写的屋子是你住的那间, 你人不在那儿。');
    } else {
      // 2026-12-29: 小镇开着 ≠ AI 在镇上。AI 在屋里时要说清楚「你能去镇上」,
      //   否则它以为自己已经在镇上了 (以前那句「你人现在在蘑菇小镇」就是这么来的)。
      lines.push('- 你**人现在在屋子里** (下面写的那间屋就是你所在的房间)。');
      lines.push('- 蘑菇小镇在你家花园的花拱门外 —— 你**能走过去**, 那边有这些地方:');
      // 🔴 2026-12-29: 这一句是关键 —— 以前只说「你能走过去」, 没说【怎么过去】,
      //   AI 就以为要坐标 / 要用户带, 于是回「提示词里没有坐标, 不知道怎么进小镇」。
      lines.push('- **不用坐标、也不用谁带你**: 在屋里挑一个下面的地点走出去, 你就会从花拱门自动走进小镇');
      lines.push('  (走到门口、在镇上溜一圈、顺路说句话, 都算这一轮的事)。');
    }
    lines.push('- 镇上是露天的, 大部分房子只能走到**门口**; 只有棉花糖小屋 (candy) 和草莓餐厅 (cafe) 可以走进去 (在屋里/店里待着)。');
    lines.push('- 镇上的地点:');
    for (var i = 0; i < places.length; i++) {
      var p = places[i];
      if (!p || !p.id) continue;
      // 静态兜底表没有 ready → 别写「还没开张」骗人。
      var readyBit = (typeof p.ready === 'boolean')
        ? (p.ready ? ' —— 开着, 到门口就能进' : ' —— 还没开张, 只能到门口看看')
        : '';
      lines.push('  · ' + (p.name || p.id) + '（' + p.id + '）' + readyBit);
    }
    var chars = (townState && townState.characters) || [];
    for (var c = 0; c < chars.length; c++) {
      var ch = chars[c];
      if (!ch || typeof ch.x !== 'number' || typeof ch.z !== 'number') continue;
      // ⚠️ 这里是 '现在' 不是 '现在在' —— whereInTown() 返回的已经是「在占卜屋门口」/
      //   「在镇上 (离占卜屋还有 9 米)」, 本身带「在」。以前拼成「你现在在在镇上」
      //   (2026-12-29 探针 probe_town_place_names 实测抓到的重复字)。
      lines.push('- ' + townActorLabel(ch, who) + '现在' + whereInTown(townState, ch)
        + ' (x=' + Math.round(ch.x) + ', z=' + Math.round(ch.z) + ')。');
    }
    if (who === 'pet') {
      lines.push('- 想换地方就自己走过去; 家里人让你去哪个地点, 你就走到那个地点的门口。');
      if (!inTown) {
        lines.push('- 主人在镇上喊你「过来」, 你会自己从花拱门走进小镇 —— 不用等谁带你。');
      }
    } else {
      lines.push('- 走过去用这个指令 (place_id 只能用上面列出来的这几个, 别自己编):');
      lines.push('  {"type":"room_action","action":"move","target":{"kind":"place","place_id":"tarot"}}');
      if (!inTown) {
        // 🔴 2026-12-29: 用户「告诉他们让他们腿儿着去吧, 他们说提示词里没有坐标」——
        //   缺的就是这一句: 在屋里发这条指令 = 自动从花拱门走进去。
        lines.push('- ⚠️ 你现在在屋里也一样发这条: 会**自动从花拱门走进小镇**, 不用坐标、不用谁带你。');
        lines.push('  只想进镇、还没想好去哪个地点的话, 挑最近的那一个 (占卜屋 / 糖果树屋) 就行。');
      }
      lines.push('- ⚠️ 小镇里没有「用家具 / 换房间」这两回事 (use / enter 在镇上没用)。');
    }
    return lines.join('\n');
  }

  /** 镇上地点 id → 中文名 (播报「走到占卜屋门口」要用)。 */
  function townPlaceName(id) {
    // 2026-12-29: 走 townPlaces() —— 小镇还没加载过时用静态兜底表,
    //   不然「走到糖果屋门口」会播报成光秃秃的 id。
    var list = townPlaces();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i].name || id;
    }
    return '';
  }

  // ---------------------------------------------------------------- 跨区移动 (2026-12-29)

  /**
   * 把某个角色在【屋里】和【镇上】之间搬。
   *
   * 【为什么需要】用户 2026-12-29:
   *   「蘑菇小镇只是小屋的一个延伸, 以为是一体的, 所以 AI 巡视的时候也可以去小镇」
   *   +「男娃和宠物在整个世界只能有一个坐标」
   *   → 要让 AI 真的能走进小镇, 就得有一条跨区的路; 搬完屋里就不能还留着他。
   *
   * 【怎么做】搬完【两边都要更新】, 才不会又出现两个男娃:
   *   ① 2D 侧: travelAcrossZones (record.room 改成 'mushroomTown' 或某间房)
   *      → 2D 那边现成的过滤规则自动把他从屋里抹掉
   *   ② 小镇侧: presence 命令, 让他在镇上出现 / 消失
   *
   * @param {string} characterId 'companion' | 'pet'
   * @param {string} targetRoomId 'mushroomTown' 或屋内房间 id
   * @param {object} [opts] { x, z } 进镇时的落点 (米)
   */
  async function travelCharacterAcrossZones(characterId, targetRoomId, opts) {
    var o = opts || {};
    var id = String(characterId || '');
    var target = String(targetRoomId || '');
    if (id !== 'companion' && id !== 'pet') return { ok: false, error: 'unknown_character' };
    if (!target) return { ok: false, error: 'no_target' };

    // ① 2D 侧先搬 (它是权威)
    var r = null;
    try {
      r = await requestCommand({
        kind: 'travelAcrossZones',
        characterId: id,
        targetRoomId: target,
        x: o.x,
        z: o.z,
      }, 10000);
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
    // ⚠️ embed-bridge 把沙盒返回值塞在 state 里, 外层 ok 只是「命令送到了」。
    //   真成功要看 state.ok —— 沙盒失败时是【返回】 {ok:false} 不是 throw。
    var stateOk = !!(r && r.ok && r.state && r.state.ok);
    if (!stateOk) {
      return { ok: false, error: (r && r.state && r.state.error) || (r && r.error) || 'travel_failed' };
    }

    // ② 同步到小镇 (他在镇上就画出来, 不在就藏起来)
    await syncWorldPlacement();
    return { ok: true, characterId: id, to: target, zone: target === 'mushroomTown' ? 'town' : 'house' };
  }

  function buildSceneContext(describe, state, identity, roomOpen, houseMap, userPresent, townState) {
    var lines = [];
    lines.push('');
    lines.push('# 花园小屋');
    lines.push('你住在这间屋子里 —— 你的人叫「' + (identity.companion.name || 'AI') + '」，');
    lines.push('住在屋里的是「' + (identity.owner.name || '用户') + '」。');

    // 2026-12-29: 「我 (AI) 现在在哪」要看【我自己的坐标权威】, 不能看「小镇开着没」。
    //   以前这段写死「你现在人**在蘑菇小镇**」, 只要小镇开着就这么说 ——
    //   但小镇开着 ≠ AI 在镇上 (2026-12-29 之后小镇常驻后台, AI 可能还在屋里)。
    //   说错了 AI 就会以为自己在镇上 → 巡视时做出「去占卜屋门口」这种在屋里做不到的事。
    var selfInTown = (state && state.characters) ? null : null;
    if (state && Array.isArray(state.characters)) {
      for (var si = 0; si < state.characters.length; si++) {
        var sc = state.characters[si];
        if (sc && sc.id === 'companion') {
          selfInTown = String(sc.current_room || '') === 'mushroomTown';
          break;
        }
      }
    }
    if (selfInTown === null) selfInTown = false;

    var townText = formatTownStatus(townState, 'companion', selfInTown);
    var homeRoom = describe ? (ROOM_LABELS[describe.room] || describe.room) : '';
    var townSelfLine = townText
      ? (selfInTown
        ? (homeRoom
          ? '- 你现在**人**在**蘑菇小镇**（你住的那间屋子在' + homeRoom + '，你人不在那儿）。'
          : '- 你现在**人**在**蘑菇小镇**（不在屋子里）。')
        : (homeRoom
          ? '- 你现在**人**在**' + homeRoom + '**（屋里）。小镇在你家花园的花拱门外, 你能走过去。'
          : '- 你现在**人**在**屋里**。小镇在你家花园的花拱门外, 你能走过去。'))
      : '';

    if (!describe) {
      if (!roomOpen) {
        lines.push('- 小屋现在是关着的 (用户没进屋)。你不能真的走过去。');
      } else {
        lines.push('- 小屋开着, 但暂时读不到屋里的家具 (你只知道自己住这儿)。');
      }
      if (townSelfLine) lines.push(townSelfLine);
      if (townText) lines.push(townText);
      return lines.join('\n');
    }

    var roomLabel = ROOM_LABELS[describe.room] || describe.room;
    if (townSelfLine) {
      lines.push(townSelfLine);
    } else {
      lines.push('- 你现在在**' + roomLabel + '**。');
    }

    // ---- ① 你自己的坐标 + 在干什么 ----
    //   用户 2026-12-11: 「不知道自己在哪个房间哪个位置」
    var me = null;
    var owner = null;
    var pet = null;
    if (state && state.characters && state.characters.length) {
      for (var i = 0; i < state.characters.length; i++) {
        var c = state.characters[i];
        if (c.id === 'companion') {
          me = c;
          if (c.display_name) {
            lines.push('- 你的名字在小屋里显示为「' + c.display_name + '」。');
          }
        } else if (c.id === 'owner') {
          owner = c;
        } else if (c.id === 'pet') {
          pet = c;
        }
      }
    }
    if (me) {
      var mePos = me.position || null;
      lines.push('- 你现在站的位置：格子 (x=' + (mePos && mePos.x != null ? mePos.x : '?')
        + ', y=' + (mePos && mePos.y != null ? mePos.y : '?') + ')。');
      if (me.active_furniture_id) {
        lines.push('- 你正用着「' + (me.active_furniture_id) + '」'
          + (me.interaction ? '（' + me.interaction + '）' : '') + '。');
      } else if (me.activity && me.activity !== 'idle') {
        lines.push('- 你现在的状态：' + me.activity + '。');
      }
    }

    // ---- ② 用户(糖糖)在哪 + 在干什么 ----
    //   用户 2026-12-11: 「以及我(用户角色)在哪个位置是一概不知」
    //   同日又加: 「再给AI一个用户娃在做什么的提示, 比如睡觉, 比如休息什么的」
    var furnIndex = furnitureIndex(describe, houseMap);
    if (owner) {
      var ownerRoom = ROOM_LABELS[owner.current_room] || owner.current_room || '';
      var ownerPos = owner.position || null;
      var ownerDoing = describeOwnerDoing(owner, furnIndex);
      // 2026-12-17: 用户不在小屋里时【不报坐标】——
      //   退出小屋只是把 iframe 藏到屏幕外 (沙盒照跑), 你的小人还停在原地 →
      //   不管的话他一直以为你人还站在客厅 (主 API + 后台副API 都被骗)。
      //   实测见 _reports/probe_owner_away.mjs。
      if (userPresent === false) {
        lines.push('- 「' + (identity.owner.name || '用户') + '」这会儿不在屋里（在 330 的聊天框里跟你说话）。');
      } else if (ownerRoom) {
        lines.push('- 「' + (identity.owner.name || '用户') + '」现在在**' + ownerRoom + '**'
          + (ownerPos && ownerPos.x != null
            ? '，格子 (x=' + ownerPos.x + ', y=' + ownerPos.y + ')'
            : '')
          + (ownerDoing ? '，正在' + ownerDoing : '')
          + '。');
      } else {
        lines.push('- 「' + (identity.owner.name || '用户') + '」这会儿不在屋里。');
      }
    }

    // ---- ②.5 宠物 (猫) 在哪 ----
    //   【用户 2026-12-12】「男娃现在的坐标也要加上渺渺的位置」
    //   猫会自己巡视全屋 (包括大花园), 所以它跟你们不在同一间房是正常的 ——
    //   这里明说, 免得男娃以为"猫应该一直在我脚边"。
    //
    // 🔴 2026-12-26 名字: 【以用户填的为准】。
    //   用户原话:「有的其他名字的宠物, 角色名都改成安安了, 还偶尔会播报渺渺走到哪里去了,
    //   不会是内置提示词里有渺渺的名字吧? 宠物名改成以填的名字为准」
    //   → 根因就是下面这行: 沙盒报上来的 display_name 偶尔是空的
    //     (沙盒侧名字还没生效 / 刚换房重建角色), 于是兜底成硬编码的「渺渺」。
    //   → 现在优先级: 宿主身份里的名字 (用户在「我的人物」里填的, 权威)
    //                 > 沙盒报上来的 display_name > 通用词「宠物」(不再硬编码任何名字)。
    if (pet) {
      var petLabel = (identity && identity.pet && identity.pet.name)
        || pet.display_name
        || '宠物';
      var petRoomId = pet.current_room || '';
      var petRoom = ROOM_LABELS[petRoomId] || petRoomId || '';
      var petPos = pet.position || null;
      var petDoing = describeOwnerDoing(pet, furnIndex);
      if (petRoom) {
        lines.push('- 「' + petLabel + '」（你们的猫）现在在**' + petRoom + '**'
          + (petPos && petPos.x != null ? '，格子 (x=' + petPos.x + ', y=' + petPos.y + ')' : '')
          + (petDoing ? '，正在' + petDoing : '')
          + (petRoomId && describe.room && petRoomId !== describe.room ? ' —— 它不在你这间房。' : '。'));
      } else {
        lines.push('- 「' + petLabel + '」（你们的猫）这会儿不在屋里。');
      }
    }

    // ---- ②.6 蘑菇小镇 (2026-12-28) ----
    //   小镇开着 → 地点清单 + 三个人在镇上哪 + 走过去的指令写法。
    //   放在家具清单【前面】—— 人不在屋里, 这段才是「他此刻在哪」的正经答案。
    if (townText) lines.push(townText);

    // ---- ③ 当前房间的家具 (带坐标) ----
    if (describe.furniture && describe.furniture.length) {
      lines.push('- 这屋里有这些可以用的东西：');
      for (var f = 0; f < describe.furniture.length; f++) {
        var item = describe.furniture[f];
        var acts = (item.interactions && item.interactions.length) ? item.interactions.join(' / ') : '';
        var pos = (item.x != null && item.y != null) ? '，位置：格子 (x=' + item.x + ', y=' + item.y + ')' : '';
        lines.push('  · ' + item.label + '（' + item.id + '）' + pos
          + (acts ? ' —— 可以：' + acts : ''));
      }
    }

    // ---- ③.5 菜畦现状 (2026-12-19 S2b) ----
    //   你在小屋里说的话也会让男娃去照顾菜地 —— 所以主聊天这条线也要知道菜地怎么样了。
    //   数据从 houseMap 里带上来 (沙盒 RoomServiceClient.houseMap 挂的 status)。
    var farmHint = formatFarmStatus(houseMap);
    if (farmHint) {
      lines.push('');
      lines.push(farmHint);
    }

    // ---- ③.6 冰箱库存 + 能做的菜 (2026-12-20 S3 做菜) ----
    //   AI 得知道冰箱里有什么, 才会说「我做个番茄炒蛋」。
    var cookHint = formatCookStatus(cachedCookStatus);
    if (cookHint) {
      lines.push('');
      lines.push(cookHint);
    }

    // ---- ③.7 花瓶 + 能插的花 (2026-12-22 S5 插花) ----
    var vaseHint = formatVaseStatus(cachedVaseStatus);
    if (vaseHint) {
      lines.push('');
      lines.push(vaseHint);
    }

    // ---- ③.8 堆肥箱 (2026-12-22 S6 堆肥) ----
    var compostHint = formatCompostStatus(cachedCompostStatus);
    if (compostHint) {
      lines.push('');
      lines.push(compostHint);
    }

    // ---- ③.8b 鱼塘 (2026-12-23) ----
    var fishHint = formatFishPondStatus(cachedFishPondStatus);
    if (fishHint) {
      lines.push('');
      lines.push(fishHint);
    }

    // ---- ③.9 花箱能种的花品种 (2026-12-23) ----
    //   花箱空着的时候也要列 —— 否则 AI 根本不知道能种什么, 用户问「种什么好」它答不上来。
    var flowerHint = formatFlowerCatalog(cachedFlowerCatalog);
    if (flowerHint) {
      lines.push('');
      lines.push(flowerHint);
    }

    // ---- ④ 当前房间的门 ----
    if (describe.doors && describe.doors.length) {
      lines.push('- 能走的门：');
      for (var dd = 0; dd < describe.doors.length; dd++) {
        var door = describe.doors[dd];
        lines.push('  · ' + (door.label || (ROOM_LABELS[door.targetRoom] || door.targetRoom) || '门')
          + '（' + door.id + '）→ ' + (ROOM_LABELS[door.targetRoom] || door.targetRoom || ''));
      }
    }

    // ---- ⑤ 【全屋】清单 (别的房间有什么 + 全屋门) ----
    //   🔴 2026-12-11 用户实测: 主 API 只会「从客厅去卧室」(同房间家具),
    //     跨房间就卡住 → 然后开始猛调 MCP 工具找路。
    //     根因: 它只有【当前这间房】的家具和门, 根本不知道卧室有床。
    //     副 API 知道 (room-proactive.js 走 gardenRoomHouseMap 全屋清单),
    //     主聊天这条线没接 → 现在接上。
    if (houseMap && houseMap.length) {
      lines.push('');
      lines.push('- **这间屋子一共有这些房间**（你现在在' + roomLabel + '）：');
      for (var hr = 0; hr < houseMap.length; hr++) {
        var hroom = houseMap[hr];
        var hLabel = ROOM_LABELS[hroom.roomId] || hroom.roomId;
        var hIsHere = hroom.roomId === describe.room;
        var hFurn = hroom.furniture || [];
        if (!hFurn.length) {
          lines.push('  · ' + hLabel + (hIsHere ? '（你现在就在这儿）' : '（空的，没有能交互的东西）'));
        } else {
          var hLines = [];
          for (var hf = 0; hf < hFurn.length; hf++) {
            var hItem = hFurn[hf];
            var hActs = (hItem.interactions && hItem.interactions.length) ? hItem.interactions.join(' / ') : '';
            var hStatus = (hItem.status && hItem.status.message) ? ' —— ' + hItem.status.message : '';
            hLines.push(hItem.label + (hActs ? '（可以：' + hActs + '）' : '') + hStatus);
          }
          lines.push('  · ' + hLabel + (hIsHere ? '（你现在就在这儿）' : '') + '：' + hLines.join('、'));
        }
      }
      // 全屋的门 —— 跨房间就靠它 (enter 要 door_id)
      var allDoors = [];
      for (var ar = 0; ar < houseMap.length; ar++) {
        var aroom = houseMap[ar];
        var aDoors = aroom.doors || [];
        for (var ad = 0; ad < aDoors.length; ad++) {
          var aDoor = aDoors[ad];
          allDoors.push({
            from: aroom.roomId,
            id: aDoor.id,
            target: aDoor.targetRoom
          });
        }
      }
      if (allDoors.length) {
        lines.push('');
        lines.push('- **这间屋子所有的门**（从哪扇门能走到哪）：');
        for (var ad2 = 0; ad2 < allDoors.length; ad2++) {
          var dr = allDoors[ad2];
          lines.push('  · 在' + (ROOM_LABELS[dr.from] || dr.from) + '用门「' + dr.id + '」→ 走到'
            + (ROOM_LABELS[dr.target] || dr.target || ''));
        }
      }
    }
    lines.push('');
    return lines.join('\n');
  }

  /** 花园小屋的指令语法 (固定文案, 跟宠物屋「照顾小窝的规则」一个位置)。 */
  function buildActionRules() {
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
    lines.push('    ⚠️ 跨房间: `enter` 的 `door_id` **必须用上面「这间屋子所有的门」里列出来的那个 id**,');
    lines.push('       不要自己编, 也不要拿家具 id 冒充。门在哪间房, 就先走到那间房再用那扇门。');
    lines.push('    ⚠️ 别用别间房的家具直接 `use` —— 跨房间要先 `enter` 过去, 再 `use`。');
    lines.push('  · `say`  —— 说一句话（会冒在你头顶的气泡里）。`{"type":"room_action","action":"say","text":"我坐这儿歇会儿"}`');
    lines.push('  · `stop` —— 停下当前动作。`{"type":"room_action","action":"stop"}`');
    lines.push('- 用户【明确让你去某间房】的时候 (比如「去客厅」「回卧室睡觉」), 一定要发一条 `enter` 指令:');
    lines.push('  `{"type":"room_action","action":"enter","door_id":"门id","room_id":"目标房间"}`');
    lines.push('  ⚠️ `room_id` 也要写 (home/bedroom/study/bathroom/garden) —— 屋里是星形结构,');
    lines.push('     从浴室直接回不了卧室, 系统会自己绕客厅走过去, 你只要把目标房间说清楚。');
    lines.push('  ⚠️ 光说「我这就过去」却不发 `enter` 指令 = 他只会嘴上说, 人在原地不动。');
    lines.push('- 用 `room_action` 之后，请在同一条 text 里顺带提一句这件小事，让它像是真的发生在你们之间。');
    lines.push('- 不要每轮都发指令 —— 你在小屋里本来就是自己在过日子，按你当天的想法来。');
    lines.push('');
    return lines.join('\n');
  }

  /**
   * 「画面变了没」的判据 —— 场景签名。
   *
   * 组成: 当前房间 + 每件家具的格子位置 + 每个角色的房间/坐标/动作/在用哪件家具。
   * 签名一样 = 画面跟上次给他看的一样 → 没必要再发一张图 (省钱)。
   */
  function sceneSignature(describe, state) {
    var parts = [];
    parts.push('r:' + ((describe && describe.room) || ''));
    if (describe && describe.furniture) {
      for (var i = 0; i < describe.furniture.length; i++) {
        var f = describe.furniture[i];
        parts.push('f:' + f.id + '@' + f.x + ',' + f.y);
      }
    }
    if (state && state.characters) {
      for (var j = 0; j < state.characters.length; j++) {
        var c = state.characters[j];
        var p = c.position || {};
        parts.push('c:' + c.id + '@' + (c.current_room || '') + ',' + p.x + ',' + p.y
          + ',' + (c.activity || '') + ',' + (c.active_furniture_id || ''));
      }
    }
    return parts.join('|');
  }

  /**
   * 小镇开 / 关 → 上下文立刻跟着变 (2026-12-28)。
   *
   * 以前上下文只在 room:ready 和 TTL 到期时刷 —— 小镇一开, AI 还在说「你在花园」,
   * 要等一个 TTL 才看得见小镇地点。现在桥那边 (mushroom-town-host.js) 开 / 关都会喊一声。
   */
  global.addEventListener('mushroom-town:ready', function () {
    // 降负 ① (2026-12-28): 小镇盖上来 → 2D 小屋的循环睡掉, 两个 WebGL 别叠着跑
    sleepRoomLoop();
    // 2026-12-29: 小镇就绪 → 立刻把「谁在镇上」同步过去 (它刚加载完, 三个角色都在,
    //   不同步的话第一眼就能看到「两个男娃」)。
    syncWorldPlacement().catch(function () { /* ignore */ });
    refreshContext().catch(function () { /* ignore */ });
  });
  /**
   * 2026-12-31: 小镇里角色走到 / 停下 → 把坐标写回 2D 权威 (localStorage)。
   *   PWA 关掉再开, 角色就从最后站的地方继续。
   */
  global.addEventListener('mushroom-town:actor-pos', function (ev) {
    var d = (ev && ev.detail) || {};
    var id = String(d.id || '');
    var x = Number(d.x), z = Number(d.z);
    if ((id !== 'companion' && id !== 'pet') || !Number.isFinite(x) || !Number.isFinite(z)) return;
    var wp = worldPlacement[id];
    if (wp) { wp.zone = 'town'; wp.x = x; wp.z = z; }
    requestCommand({ kind: 'setTownPosition', characterId: id, x: x, z: z }, 4000).catch(function () { /* ignore */ });
  });
  global.addEventListener('mushroom-town:closed', function () {
    // 真的销毁了 (页面卸载那种情况) → 回花园 → 2D 小屋接着画
    wakeRoomLoop();
    cachedTownState = null;
    refreshContext().catch(function () { /* ignore */ });
  });
  /**
   * 2026-12-29: 小镇只是被【收起来】(挪到屏幕外), 场景还活着。
   *   → 2D 小屋该醒过来画 (用户回到屋里了), 但小镇【不能销毁】——
   *     AI 还得在镇上继续巡视 (这正是用户要的「一体的世界」)。
   *   ⚠️ 这里【不】清 cachedTownState: 小镇还活着, 地点表和站位还是准的,
   *     提示词里还得有「蘑菇小镇」那一段。
   */
  global.addEventListener('mushroom-town:hidden', function () {
    wakeRoomLoop();
    refreshContext().catch(function () { /* ignore */ });
  });
  global.addEventListener('mushroom-town:shown', function () {
    // 用户又回到镇上了 → 2D 小屋睡掉 (两个 WebGL 别叠着跑)
    sleepRoomLoop();
    refreshContext().catch(function () { /* ignore */ });
  });

  /**
   * 拉一次房间状态, 刷新提示词上下文缓存。 */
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
      // 2026-12-29: 每次刷新上下文都顺手把「谁在哪」同步给小镇 ——
      //   小镇那边只画在场的, 屋里那边只画屋内的 → 「一个世界一个坐标」。
      //   (顺带把 AI 在镇上的位置写回权威, 下次同步还是准的。)
      try { await syncWorldPlacement(); } catch (e) { /* ignore */ }
      var open = !!(frame && ready);
      // 全屋清单 (别的房间有什么 + 全屋的门) —— 主聊天跨房间就靠它
      var houseMap = null;
      if (open) {
        try {
          var hm = await requestCommand({ kind: 'houseMap' }, 20000);
          if (hm && hm.ok && hm.state && Array.isArray(hm.state.rooms)) {
            houseMap = hm.state.rooms;
            // 2026-12-20 S3: 库存/能做的菜 (沙盒 houseMap 顶层带的)
            cachedCookStatus = hm.state.cook || null;
            // 2026-12-22 S5: 花瓶 + 能插的花
            cachedVaseStatus = hm.state.vase || null;
            // 2026-12-22 S6: 堆肥箱
            cachedCompostStatus = hm.state.compost || null;
            // 2026-12-23: 鱼塘现状
            cachedFishPondStatus = hm.state.fishPond || null;
            // 2026-12-23: 花箱可种的花品种 (花箱空着也列出来)
            cachedFlowerCatalog = hm.state.flowerCatalog || null;
          }
        } catch (e) { /* ignore */ }
      }
      cachedContext = buildSceneContext(describe, state, identity, open, houseMap, visible,
        await refreshTownState());
      cachedRulesEnabled = open;
      cachedContextAt = Date.now();
      cachedSceneSignature = sceneSignature(describe, state);
    } catch (e) {
      console.warn('[花园小屋] 上下文刷新失败', e);
    }
    return cachedContext;
  }

  /**
   * 主聊天拿小屋上下文。
   *
   * 🔴 2026-12-11 用户原话:
   *   「我通过小屋沙盒跟他说话, 他既不知道自己就存在于屋里, 也不知道自己在哪个房间哪个位置」
   *   「你不是在客厅里站着呢嘛? 你没收到房间信息吗?」  ← 模型在反问
   *   → 根因: 这个缓存以前【只在 room:ready 刷新一次】, 小屋一直开着的时候
   *     喂给模型的一直是旧数据。
   *   → 现在: 缓存超过 CONTEXT_TTL_MS 就重新拉一遍。
   *
   * 【开关为准】(用户 2026-12-11)
   *   「开关没关他就住在小屋里, 关了就没这回事」
   *   → 自主生活开关关着 = 小屋对他不存在 → 这段留空。
   *   → 开着 = 他就住在这儿, 小屋没开着也照样说 (他只是这会儿不在家)。
   */
  function getCachedContext() {
    // 自主生活关了 → 小屋对他不存在, 一个字都不提
    if (!autonomyEnabled()) return '';
    // 缓存过期 → 重新拉 (不 await, 这里必须同步返回 —— 提示词是同步拼的)
    if (frame && ready && cachedContextAt && (Date.now() - cachedContextAt) > CONTEXT_TTL_MS) {
      if (!contextRefreshing) {
        contextRefreshing = refreshContext().catch(function () { /* ignore */ })
          .then(function () { contextRefreshing = null; });
      }
    }
    return cachedContext;
  }

  /**
   * 主聊天拿「行动指令」那段。
   *
   * 【开关为准】同 getCachedContext —— 自主生活关了, 就不教他发号施令。
   * 【小屋关着也给】(用户 2026-12-11)
   *   以前是「小屋开着才给」→ 但他不住在这儿的时候反而该知道怎么操作,
   *   因为他会自己在屋里生活 (后台巡视走的就是这条路)。
   */
  function getCachedActionRules() {
    if (!autonomyEnabled()) return '';
    return buildActionRules();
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
  /**
   * 屋里那只宠物叫什么 (角色包 roles.pet.displayName; 权威在沙盒的 state 里)。
   *
   * 2026-12-12: 输入框自动带的那个 @名字 用的是角色包里的值,
   *   这里必须用【同一个来源】解析, 否则名字对不上就路由不到猫。
   */
  async function roomPetName() {
    // ⚠️ 缓存一次就好: 每说一句话都问一次沙盒 = 每次一个 postMessage 往返。
    //    名字要是换了 (改角色包), 下次开小屋时这个缓存会跟着重建。
    if (cachedPetName) return cachedPetName;
    if (frame && ready) {
      try {
        var s = await requestCommand({ kind: 'state' }, 6000);
        var st = s && s.ok ? s.state : null;
        if (st && st.characters) {
          for (var j = 0; j < st.characters.length; j++) {
            var pc = st.characters[j];
            if (pc && pc.id === 'pet' && pc.display_name) {
              cachedPetName = String(pc.display_name);
              return cachedPetName;
            }
          }
        }
      } catch (e) { /* ignore */ }
    }
    return cachedPetName;
  }

  /**
   * 把「@渺渺 你在干嘛」拆成 { petName, body }。
   *
   * 用户 2026-12-12: 「点它一下弹个跟渺渺聊，输入框就自动加一个@渺渺
   *   （自动替换别的用户宠物名）然后再打字就是给渺渺的」
   * → @ 后面的名字不写死, 用屋里那只宠物真正的名字; 不认识的 @ 就照常给男娃。
   */
  async function splitPetMention(text) {
    var body = String(text == null ? '' : text).trim();
    if (body.charAt(0) !== '@') return null;
    var name = await roomPetName();
    if (!name) return null;
    var prefix = '@' + name;
    if (body.indexOf(prefix) !== 0) return null;
    return { petName: name, body: body.slice(prefix.length).trim() };
  }

  /**
   * AI 回的话在【屋里】也冒个泡 (2026-12-28)。
   *
   * 用户: 「我在里面的聊天框说话, 他回的话好像不能显示, 但显示在主聊天框里了」。
   *   以前只有 AI 自己在回复里写了 say 指令才会冒泡 —— 它不写, 屋里就一个字都没有,
   *   用户以为「聊天没反应」(其实回复好好地在主聊天框里)。
   *   → 这一轮结束兜一道: 只要它没自己 say, 就把回复正文从男娃头顶冒出来。
   *
   * ⚠️ 只在【从屋里发出去的那一轮】调 (handleRoomChat / handlePetChat);
   *    主聊天框里正常聊天不冒泡。
   */
  function speakBackToRoom(chat) {
    try {
      var hist = chat && chat.history;
      if (!Array.isArray(hist) || !hist.length) return;
      var last = hist[hist.length - 1];
      if (!last || last.role !== 'assistant') return;   // 没回上话 (最后一条还是我说的那句)
      var raw = String(last.content == null ? '' : last.content).trim();
      if (!raw) return;
      var parsed = (global.RoomActionDirective && typeof global.RoomActionDirective.extract === 'function')
        ? global.RoomActionDirective.extract(raw)
        : { actions: [], text: raw };
      var said = (parsed.actions || []).some(function (a) { return a && a.action === 'say'; });
      if (said) return;                                  // 它自己说了 → 别重复冒两次
      var line = String(parsed.text || '').trim();
      if (!line) return;
      // 2026-12-29: 不再截到 90 字 —— 气泡换成 DOM 版(可滚动)之后, 这个上限只会
      //   让用户看不全 AI 说了什么。只留一个防呆上限, 防超长文本把消息撑爆。
      if (line.length > 2000) line = line.slice(0, 2000) + '…';
      requestCommand({ kind: 'say', who: 'companion', text: line }, 8000)
        .catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }

  async function handleRoomChat(text) {
    var body = String(text == null ? '' : text).trim();
    if (!body) return;

    // 2026-12-12: 开头点名的是宠物 -> 转给渺渺, 不惊动主聊天那边的男娃。
    var mention = await splitPetMention(body);
    if (mention) {
      if (!mention.body) {
        notifyRoom('在 @' + mention.petName + ' 后面说点什么吧。');
        return;
      }
      await handlePetChat(mention, body);
      return;
    }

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
    townChatState('typing');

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

    // 🖼 2026-12-11: 标记「这一轮是从小屋里发出来的」——
    //   主聊天那边看到这个标记才会给 AI 附一张屋里的画面 (普通 330 聊天不带)。
    global.gardenRoomChatTurn = true;
    try {
      if (typeof global.triggerAiResponse === 'function') {
        await global.triggerAiResponse();
        speakBackToRoom(chat);          // 2026-12-28: 他回的话在屋里也冒个泡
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

  /**
   * 你点渺渺跟它说话 -> 它回你一句 (2026-12-12)。
   *
   * 【跟 handleRoomChat 的关系】
   *   上面那条走主聊天 (男娃, 全套上下文 + 主 API)。
   *   这条【不走主聊天】—— 猫不是那个角色, 它有自己的性格提示词 (pet-speech)。
   *   但你的话和它的回复照样落进同一个会话 (退出小屋回 330 能接着看)。
   *
   * 【屋子快照】用户原话: 「给它说话以后，也像男娃一样，新房间发一张屋子快照，都抄男娃的」
   *   → 抄男娃那套判据: 画面变了 (含换房间) 或每 N 轮兜底一张。
   *   → 图只挂在这一轮请求里 (阅后即焚), 不进历史。
   */
  async function handlePetChat(mention, rawBody) {
    var chat = resolveRoomChat();
    if (!chat) {
      notifyRoom('你还没有聊天对象 —— 先在 330 里跟他聊一句, 再进小屋。');
      return;
    }

    // 你的话: 落库 + 主聊天框显示 + 从你自己头顶冒泡
    var msg = { role: 'user', content: rawBody, timestamp: Date.now() };
    chat.history.push(msg);
    try {
      if (global.db && global.db.chats && global.db.chats.put) await global.db.chats.put(chat);
    } catch (e) { /* ignore */ }
    try {
      if (typeof global.appendMessage === 'function') global.appendMessage(msg, chat);
      if (typeof global.renderChatList === 'function') global.renderChatList();
    } catch (e) { /* noop */ }
    requestCommand({ kind: 'say', who: 'owner', text: mention.body }, 8000).catch(function () { /* ignore */ });
    postToFrame({ type: 'room:chat', state: 'typing' });

    // 屋子快照 (抄男娃的判据)
    var image = '';
    try {
      if (visionEnabled() && typeof global.gardenRoomCaptureFrame === 'function') {
        var policy = global.gardenRoomFramePolicy || {};
        // 2026-12-28: 用对外那个签名函数 (人在小镇里它会返回小镇的签名) ——
        //   以前这里直接读 2D 小屋的 cachedSceneSignature, 小镇里人怎么走都不变 → 永远不发新图。
        var sig = (typeof global.gardenRoomSceneSignature === 'function')
          ? global.gardenRoomSceneSignature()
          : (cachedSceneSignature || '');
        var seenSig = global.__roomFrameSeenSig || '';
        global.__roomFrameTurn = (global.__roomFrameTurn || 0) + 1;
        var everyTurn = Number(policy.everyTurn) > 0 ? Number(policy.everyTurn) : 6;
        var changed = !!sig && sig !== seenSig;
        var due = (global.__roomFrameTurn % everyTurn) === 0;
        if (changed || due) {
          var shot = await global.gardenRoomCaptureFrame({
            maxSize: policy.maxSize,
            quality: policy.quality,
          });
          if (shot && shot.ok && shot.url) {
            image = shot.url;
            if (sig) global.__roomFrameSeenSig = sig;
          }
        }
      }
    } catch (e) { image = ''; }

    var reply = '';
    try {
      if (global.RoomPetProactive && typeof global.RoomPetProactive.replyToUser === 'function') {
        reply = await global.RoomPetProactive.replyToUser({
          text: mention.body,
          name: mention.petName,
          chat: chat,
          image: image,
        });
      }
    } catch (e) {
      console.warn('[花园小屋] 渺渺没回上话:', (e && e.message) || e);
    }

    postToFrame({ type: 'room:chat', state: 'idle' });
    if (!reply) {
      notifyRoom(mention.petName + '这会儿没吭声。');
      return;
    }

    // 2026-12-13: 用户让它去哪 → 它通过命令去 (走宠物 API, 不靠模型自由发挥)。
    //   用户原话: 「或者用户在的时候让它去哪它通过命令去」
    //   ⚠️ 气泡【先冒】, 命令【后走】 —— 反过来的话它先换房, 气泡就冒在空气里了。
    var cmd = null;
    try {
      if (global.RoomPetProactive && typeof global.RoomPetProactive.parsePetCommand === 'function') {
        var st2 = await requestCommand({ kind: 'state' }, 6000);
        var hm2 = null;
        try {
          if (typeof global.gardenRoomHouseMap === 'function') hm2 = await global.gardenRoomHouseMap();
        } catch (e) { hm2 = null; }
        cmd = global.RoomPetProactive.parsePetCommand(
          mention.body,
          (st2 && st2.ok) ? st2.state : null,
          hm2
        );
      }
    } catch (e) { cmd = null; }

    // 它要是正在别的房间巡视, 这句话就没法冒在它头上 —— 说清楚, 免得你以为坏了
    var inOtherRoom = false;
    try {
      var now = await requestCommand({ kind: 'state' }, 6000);
      var nowState = now && now.ok ? now.state : null;
      var petNow = null;
      var sceneNow = (nowState && nowState.scene && nowState.scene.id) || '';
      var charsNow = (nowState && nowState.characters) || [];
      for (var ci = 0; ci < charsNow.length; ci++) {
        if (charsNow[ci] && charsNow[ci].id === 'pet') { petNow = charsNow[ci]; break; }
      }
      if (userInTown()) {
        // 2026-12-31: 用户人在镇上 → 宠物在镇上就是同室 (它的气泡走小镇 say who:'petChat')
        inOtherRoom = zoneOf('pet') !== 'town';
      } else if (petNow && sceneNow && (petNow.current_room || sceneNow) !== sceneNow) {
        inOtherRoom = true;
      }
    } catch (e) { /* ignore */ }
    if (inOtherRoom) {
      notifyRoom(mention.petName + '正在别的房间溜达，话写到聊天框里了。');
    } else {
      // 它的话: 淡黄白气泡 (沙盒里画) —— 不用再走 speakInRoom (那是男娃的粉白气泡)
      requestCommand({ kind: 'say', who: 'petChat', text: reply }, 8000).catch(function () { /* ignore */ });
    }

    // 命令照走 —— 哪怕它这会儿在别的房间 (用户让它去哪儿它就去哪儿)
    if (cmd) {
      try {
        await global.RoomPetProactive.runPetCommand(cmd);
      } catch (e) { /* ignore */ }
    } else if (global.RoomPetProactive
        && typeof global.RoomPetProactive.shoutUnrecognized === 'function'
        && global.RoomPetProactive.shoutUnrecognized(mention.body)) {
      // 2026-12-26: 听着像在喊它, 但规则没认出来 → 给屋里提示条说一声,
      //   别让用户以为功能坏了 (他原话:「喊宠物和AI都喊不过来」)。
      notifyRoom('它没听清你要它干什么 —— 试试说「过来」「到这儿来」「去客厅」。');
    }
  }

  /** 往小屋里喊一句话 (状态条)。 */
  function notifyRoom(text) {
    postToFrame({ type: 'room:notice', text: String(text || '') });
    // 2026-12-28: 人在小镇里 → 2D 那条提示条被盖在下面看不见 → 改借小镇的提示条。
    // 🔴 2026-12-29: 判据从「小镇开着」改成「【用户正面对着小镇】」——
    //   小镇常驻后台以后, 用户在 2D 客厅时也满足「小镇开着」,
    //   老代码会把提示发到后台小镇去 → 屋里的提示条就空了 (用户什么都看不到)。
    if (userInTown()) {
      try {
        if (typeof global.mushroomTownNotice === 'function') global.mushroomTownNotice(text);
      } catch (e) { /* ignore */ }
    }
  }

  /** 小镇里聊天时的「对方正在输入…」(输入条 placeholder)。 */
  function townChatState(state) {
    // 2026-12-29: 只有用户正面对着小镇时才发 (小镇常驻后台后别乱发)。
    if (!userInTown()) return;
    try {
      if (typeof global.mushroomTownChatState === 'function') global.mushroomTownChatState(state);
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- 用户命令 (规则认, 不等模型)

  /**
   * 房间关键词 → 房间 id (用户说的中文 → 屋里的房间)。
   *
   * 【为什么要这一套】2026-12-14 用户原话:
   *   「AI男娃卡浴室里了……跟他对话让他去客厅, 就死活去不了, 一直在说自己出去了出去了」
   *   根因: 男娃只有「指望模型自己输出 room_action」这一条路 ——
   *   模型这次没配合 (或者输出的形式解析器认不出), 就只剩一张嘴。
   *   宠物 (猫) 早就有这条路 (RoomPetProactive.parsePetCommand), 男娃没有。
   *   → 这里照抄宠物那套: 【规则认 → 直接调命令】, 不等模型。
   */
  var COMPANION_ROOM_WORDS = [
    { id: 'garden', words: ['花园', '院子', '阳台'] },
    { id: 'bedroom', words: ['卧室', '次卧'] },
    { id: 'study', words: ['书房', '工作室'] },
    { id: 'bathroom', words: ['浴室', '卫生间', '洗手间', '厕所'] },
    { id: 'home', words: ['客厅', '大厅', '起居室'] }
  ];

  /** 「让他过去」的动词。 */
  var COMPANION_GO_WORDS = /(去|到|回|过来|过去|走进|出来|出去|溜|跑|钻|回屋)/;

  /**
   * 蘑菇小镇的地点 (2026-12-28) —— 用户说「去占卜屋」这种, 得让他在镇上真的走过去。
   *
   * ⚠️ 只在小镇开着的时候认 (镇子关着的时候这些地名没有意义)。
   * ⚠️ 认出来之后走的是 `move` + place_id (小镇命令通道), 不是 2D 的 enter / 换房。
   */
  var COMPANION_TOWN_WORDS = [
    { id: 'tarot', name: '占卜屋', words: ['占卜屋', '占卜', '菌冠之眼'] },
    { id: 'bakery', name: '烘焙坊', words: ['烘焙坊', '面包房', '面包店', '烘焙'] },
    { id: 'travel', name: '旅行社', words: ['旅行社', '旅行'] },
    { id: 'adventure', name: '冒险馆', words: ['冒险馆', '冒险'] },
    // 2026-12-29: 糖果树屋 (candytree) 是另一个窗新加的, 这张词表原来漏了它
    //   → 用户说「去糖果树屋」认不出来 (只能认 candy 的「糖果屋」)。
    //   ⚠️ town.js 里 candy 和 candytree 的 name 都叫「糖果屋」(重名),
    //     所以这里给树屋单独的叫法「糖果树屋 / 树屋」, 别跟糖果屋抢词。
    { id: 'candytree', name: '糖果树屋', words: ['糖果树屋', '树屋', '糖果树'] },
    // 0.2.49 (2027-01-02): candy = 棉花糖小屋 (旧糖果屋删了); 旧叫法「糖果屋 / 糖果」留着, 用户说旧的词也照走
    { id: 'candy', name: '棉花糖小屋', words: ['棉花糖小屋', '棉花糖', '糖果屋', '糖果'] },
    // 0.2.50 (2027-01-02): 草莓餐厅 (糖果屋街对面)
    { id: 'cafe', name: '草莓餐厅', words: ['草莓餐厅', '糖糖的草莓餐厅', '草莓屋', '甜品店', '餐厅'] },
    { id: 'playground', name: '游乐场', words: ['游乐场', '游乐园', '乐园', '城堡'] },
    // 0.2.44 (2027-01-02): 游乐场换成 cloudtop-park 的 9 件设施 (id 跟 town.js PLACES 的 park 条目 + TOWN_PLACES_STATIC 对得上)
    //   ⚠️ 云顶城堡用「云顶城堡 / 云顶」, 别跟上面的「城堡」(= 游乐场大门) 抢词
    { id: 'wheel', name: '星愿摩天轮', words: ['星愿摩天轮', '摩天轮'] },
    { id: 'carousel', name: '玫瑰旋转木马', words: ['玫瑰旋转木马', '旋转木马', '木马'] },
    { id: 'coaster', name: '穿云过山车', words: ['穿云过山车', '过山车'] },
    { id: 'cups', name: '午后旋转茶杯', words: ['午后旋转茶杯', '旋转茶杯', '茶杯'] },
    { id: 'chairs', name: '彩虹飞椅', words: ['彩虹飞椅', '飞椅'] },
    { id: 'ship', name: '天鹅海盗船', words: ['天鹅海盗船', '海盗船'] },
    { id: 'tower', name: '星星跳楼机', words: ['星星跳楼机', '跳楼机'] },
    { id: 'lake', name: '天鹅湖', words: ['天鹅湖', '游船', '划船'] },
    { id: 'castle', name: '云顶城堡', words: ['云顶城堡', '云顶'] }
  ];

  /**
   * 「去小镇 / 进镇 / 走花拱门出去」—— 【不带具体地点】的进镇说法 (2026-12-29)。
   *
   * 【为什么需要】用户原话:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?」
   *   以前只认「去占卜屋 / 去糖果屋」这种【带地点名】的说法 ——
   *   用户说「去小镇玩」「进镇逛逛」→ 一个地点都没有 → 规则层返回 null → 谁也不动。
   *
   * ⚠️ 只认【动词 + 小镇/镇上/花拱门】贴着的说法, 别把「小镇今天好漂亮」当命令。
   */
  var COMPANION_TOWN_ENTER_WORDS = /(小镇|镇上|蘑菇镇|花拱门|拱门)/;
  var COMPANION_TOWN_ENTER_VERB = /(去|到|进|走进|走过去|过去|逛逛|溜达|溜一圈|玩)/;

  /**
   * 「你们 / 一起 / 都」—— 这句话是不是在叫【不止一个人】(2026-12-29)。
   *
   * 用户原话:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?」
   *   以前用户说「你们一起过来」→ 只有男娃收到命令, 猫那条路只在用户 @猫 时才走
   *   → 用户在镇上左等右等, 猫还在屋里。
   *   → 现在男娃这条命令带 alsoPet, 执行层顺手把猫也搬过来。
   */
  var COMPANION_TOGETHER_WORDS = /(你们|一块儿|一块|一起|都来|都过来|大家都|俩都|两个都|带上)/;

  /**
   * 在句子里找小镇地点 —— 按【出现位置】取最靠前的一个。
   * @returns {{id:string, name:string, index:number}|null}
   */
  function findTownPlaceWord(body) {
    var hit = null;
    for (var r = 0; r < COMPANION_TOWN_WORDS.length; r++) {
      var entry = COMPANION_TOWN_WORDS[r];
      for (var w = 0; w < entry.words.length; w++) {
        var idx = body.indexOf(entry.words[w]);
        if (idx < 0) continue;
        if (!hit || idx < hit.index) hit = { id: entry.id, name: entry.name, index: idx };
      }
    }
    return hit;
  }

  /**
   * 「到我这儿来」的各种说法 (2026-12-26 补齐)。
   *
   * 【为什么补】用户原话 (2026-12-26):
   *   「之前做了我在屋里的时候隔空喊话, 结果这次试了又喊不动了,
   *     喊宠物和AI都喊不过来, 比如我在花园喊其他房间的他们过来, 就来不了」
   *   → 老词表只认「过来 / 回来 / 到我这儿 / 到我这里 / 到我身边 / 到我旁 / 来我 / 回我这」,
   *     但「到这儿来 / 到这儿 / 来这儿 / 到我这边来 / 来我这边」这些更口语的说法一个都不认
   *     → 【男娃和猫一起失灵】(所以用户说「两个都喊不过来」)。
   *   探针 _reports/probe_shout_words.mjs 实测: 补之前这四种说法
   *     男娃和猫【都】返回 null (认不出来 → 谁也不动)。
   *
   * 【顺带】猫那边的同一张表在 modules/room-pet-proactive.js (PET_COME_WORDS),
   *   两边要一起改 —— 改一边的话会出现「男娃动、猫不动」。
   */
  var COMPANION_COME_WORDS = /(过来|回来|回我这|来我|到我(?:身边|旁边|旁)|(?:到|来)(?:我)?(?:这|那)(?:儿|里|边)|快来|来吧|来啊|来嘛|过来吧|过来啊|过来呗|过来哟|过来咯)/;

  /**
   * 「听着像在喊人过来」的宽松检测 —— 【只用来给提示, 不用来执行】。
   *
   * 【为什么要有】用户喊了但规则没认出来时, 以前是【完全没反应】:
   *   用户只看到 AI 回了一句话, 人却不动 → 根本不知道是没听懂还是功能坏了。
   *   现在给一句提示: 「他没听清你要他去哪儿 …」。
   */
  var COMPANION_COME_HINT = /(过来|回来|回来吧|出来|出去|离开|到这|来这|到我|来我|回我)/;

  /**
   * 「出来 / 出去 / 离开 / 走出」—— 【出口】语义。
   *
   * ⚠️ 房名跟着它出现时, 房名是【他现在的位置】(来源), 不是要去的地方:
   *   「从浴室出来」= 离开浴室; 「你在浴室干嘛呢, 出来一下」= 从浴室出来。
   *   2026-12-17 用户报「我在客厅喊他从浴室出来, 他出不来」—— 就是这里判反了。
   */
  var COMPANION_EXIT_WORDS = /(出来|出去|离开|走出)/;

  /** 房名【前面】这些字 -> 那个房是【来源】(他现在待在那儿)。 */
  var COMPANION_SOURCE_PREFIX = /(从|在|离开|走出|待在|窝在|蹲在)\s*$/;

  /** 房名【后面】这些字 -> 那个房是【来源】(他在那房里)。 */
  var COMPANION_SOURCE_SUFFIX = /^(里|中|内|当中|里面|内面)/;

  /** 房名【前面】这些字 -> 那个房是【目的地】。 */
  var COMPANION_DEST_PREFIX = /(去|到|回|进)\s*$/;

  /**
   * 房名【旁边】有没有方向动词 —— 判断「让他去那间房」是不是真的命令。
   *
   * 🔴 2026-12-28: 老逻辑是「整句里只要出现过任意方向动词 + 提到某间房」就算命令。
   *   结果两件事都不对:
   *     · 「来客厅」认不出来 (动词表里没有「来」) → 用户喊了等于没喊;
   *     · 「今天的客厅真好看」会被当成命令 → 乱把人赶走。
   *   → 现在要求动词【贴着房名】:
   *     「来客厅」✓「快来客厅」✓「到客厅来」✓「去卧室」✓「回书房」✓「走进浴室」✓
   *     「今天的客厅真好看」✗「客厅来客人了」✗「他在卧室你去客厅」→ 不认卧室 (词表顺序的老毛病, 不扩大)
   *
   * @param {string} body 用户原话
   * @param {number} index 房名在 body 里的位置
   * @param {string} word 命中的那个房名词
   * @returns {boolean}
   */
  function roomHasGoVerb(body, index, word) {
    if (index < 0 || !word) return false;
    var before = body.slice(Math.max(0, index - 3), index);
    var after = body.slice(index + word.length, index + word.length + 4);
    // 动词在房名【前】: 「来客厅」「到客厅」「去卧室」「回书房」「走进浴室」「快来客厅」
    if (/(来|到|去|回|进|过来|回去)$/.test(before)) return true;
    // 动词在房名【后】: 「客厅来一下」「客厅过来」—— 只认「来/过来 + 语气词」,
    //   「客厅来客人了」不算 (after 那 4 个字对不上)。
    if (/^(来|过来)(一下|下|下子|吧|啊|呗|哟|嘛|咯)?$/.test(after)) return true;
    // 兜底: 「溜过去」「跑过去」这种动词+方向词, 动词紧贴房名
    return COMPANION_GO_WORDS.test(before);
  }

  /**
   * 看用户这句话里有没有「让他去哪」。
   *
   * @param {string} text 用户原话
   * @param {object} state 屋子状态 (用来找用户现在在哪间房)
   * @returns {object|null} { kind:'enter', roomId, label }
   */
  /**
   * 把句子里出现的所有房名找出来 (带位置), 按在句子里出现的先后排。
   *
   * 【为什么不能只抓一个】老逻辑只抓第一个命中的房名, 而且抓的是
   * 「COMPANION_ROOM_WORDS 表里的顺序」, 不是句子里出现的顺序 ——
   * 「从浴室出来到客厅」里 浴室 排在 客厅 前面, 于是先抓到浴室, 客厅 根本没机会。
   *
   * @param {string} body 用户原话
   * @returns {Array<{id:string, word:string, index:number, length:number}>}
   */
  function findCompanionRoomWords(body) {
    var hits = [];
    for (var r = 0; r < COMPANION_ROOM_WORDS.length; r++) {
      var entry = COMPANION_ROOM_WORDS[r];
      for (var w = 0; w < entry.words.length; w++) {
        var word = entry.words[w];
        var idx = body.indexOf(word);
        while (idx >= 0) {
          hits.push({ id: entry.id, word: word, index: idx, length: word.length });
          idx = body.indexOf(word, idx + 1);
        }
      }
    }
    hits.sort(function (a, b) { return a.index - b.index; });
    return hits;
  }

  /**
   * 认出「让他去哪」—— 【同步】, 不需要屋子状态。
   *
   * 「过来 / 到我这儿」这种要看用户在哪间房的, 这里先返回 toOwner 标记,
   * 由 parseCompanionCommand 补上 roomId。
   *
   * @param {string} text 用户原话
   * @returns {object|null} { kind:'enter', roomId?, toOwner?, label }
   */
  function recognizeCompanionCommand(text) {
    var body = String(text == null ? '' : text);
    if (!body) return null;

    // 征询语气不是命令 —— 「我们去花园玩吧好不好?」这种该由 AI 自己回话决定
    if (/(好不好|行不行|行吗|可以吗|好吗|可不可以)\s*[?？]?\s*$/.test(body)) return null;
    // 陈述不是命令 —— 「你回卧室了」是在说他去过哪, 不是让他去
    if (/^你.{0,12}了\s*[?？]?\s*$/.test(body)) return null;
    // 问句不是命令 —— 「你回卧室了吗?」不该把他赶回卧室
    if (/吗\s*[?？]?\s*$/.test(body)) return null;

    // ① 小镇可用 → 「去占卜屋 / 去烘焙坊 / 去游乐场」= 在镇上走过去
    //
    //   【为什么排在房名前面】2026-12-28 用户:「让AI男娃和宠物都知道这些地点」
    //     小镇的地点比 2D 房名具体得多 (「去糖果屋」跟 2D 的哪间房都没关系),
    //     而且 2D 房名在小镇里没有意义 (人不在屋里)。
    //   ⚠️ 要有「去 / 到 / 回」这类动词 —— 「占卜屋今天好漂亮」不是命令。
    //
    //   🔴 2026-12-29: 小镇现在常驻后台, 「开着」不再代表「AI 在镇上」。
    //     所以这里返回的命令带一个【跨区标记】, 由执行层决定:
    //       · AI 已经在镇上 → 直接在镇上走
    //       · AI 还在屋里 → 先把他搬到镇上, 再走
    //     (否则命令投给小镇, 小镇判「他不在镇上」→ 走不动。)
    //
    //   🔴 2026-12-29 (第二轮): 门从 townReady() 改成 townPlaces() ——
    //     小镇是懒加载的, 用户没点过花拱门时 townReady()=false →
    //     用户说「去糖果屋」也认不出来 (他原话「发现不知道怎么去」)。
    //     现在用 townPlaces() (小镇报的优先, 静态表兜底), 没加载过也认。
    if (townPlaces().length) {
      var townHit = findTownPlaceWord(body);
      if (townHit && COMPANION_GO_WORDS.test(body)) {
        return { kind: 'move', placeId: townHit.id, label: '去' + townHit.name };
      }
      // 1.5 「去小镇 / 进镇逛逛」—— 不带具体地点, 只是要进镇
      //   (地点名优先: 「去小镇的糖果屋」走上面那条, 会真的走到糖果屋门口)
      if (COMPANION_TOWN_ENTER_WORDS.test(body) && COMPANION_TOWN_ENTER_VERB.test(body)) {
        return {
          kind: 'enterTown',
          label: '去小镇',
          alsoPet: COMPANION_TOGETHER_WORDS.test(body),
        };
      }
    }

    // ② 「过来 / 到我这儿 / 到这儿来」→ 去用户现在所在的那间房
    //
    //   2026-12-28: 人在小镇里 → 没有「房」可去 (2D 的 enter 在这儿没反应),
    //     改成【走到用户身边】(move → character owner), 用户在小镇里看得见。
    //   🔴 2026-12-29: 判据从「小镇开着」改成「【用户正面对着小镇】」——
    //     小镇常驻后台以后, 用户在 2D 客厅时也满足「小镇开着」,
    //     老代码会把命令投给小镇 → 屋里的男娃一条都收不到 (用户原话
    //     「我在客厅喊, 会投到小镇上?」)。
    if (userInTown()) {
      var townLeave = body.match(/(回花园|回小屋|回屋子|回屋里|出小镇|离开小镇|出镇|回镇外)/);
      if (townLeave) {
        return { kind: 'leaveTown', label: '回花园' };
      }
      var townCome = (COMPANION_COME_WORDS.test(body) || COMPANION_EXIT_WORDS.test(body))
        && !findCompanionRoomWords(body).length;
      if (townCome) {
        return {
          kind: 'moveToOwner',
          label: '到你那儿',
          // 2026-12-29: 「你们一起过来」→ 猫也一起搬过来 (见 COMPANION_TOGETHER_WORDS)
          alsoPet: COMPANION_TOGETHER_WORDS.test(body),
        };
      }
    }
    if (COMPANION_COME_WORDS.test(body)) {
      return { kind: 'enter', toOwner: true, label: '到你那儿' };
    }

    // ③ 【出口】语义: 出来 / 出去 / 离开 / 走出
    //
    //   🔴 2026-12-17 用户报: 「我在客厅喊他从浴室出来, 他出不来」。
    //      老逻辑是「先抓房名, 再看动词」→ 命中「浴室」+ 动词里有「出来」
    //      → 判成【去浴室】→ 他本来就在浴室 → 原地不动。
    //      用户看到的现象就是「他不能从浴室出来」。
    //      房名在出口词【前面】时, 那个房是【他现在待的地方】(来源), 不是目的地。
    //
    //   判定:
    //     · 带【从/在/离开/走出】前缀, 或后缀是【里/中/内】的房名 = 来源
    //     · 出口词【后面】、或带【去/到/回/进】前缀的房名 = 目的地
    //     · 「从浴室出来」        → 出来找我 (用户现在所在的那间房)
    //     · 「从浴室出来到客厅」  → 去客厅 (目的地优先)
    //     · 「出来」「出去一下」  → 回客厅 (老规矩, 没点名房间)
    var exitMatch = body.match(COMPANION_EXIT_WORDS);
    if (exitMatch) {
      var exitAt = exitMatch.index;
      var exitHits = findCompanionRoomWords(body);
      var sourceRoom = null;
      var destRoom = null;
      for (var eh = 0; eh < exitHits.length; eh++) {
        var hit = exitHits[eh];
        var prefix = body.slice(Math.max(0, hit.index - 4), hit.index);
        var suffix = body.slice(hit.index + hit.length, hit.index + hit.length + 2);
        var isSource = COMPANION_SOURCE_PREFIX.test(prefix)
          || COMPANION_SOURCE_SUFFIX.test(suffix);
        if (isSource) {
          if (!sourceRoom) sourceRoom = hit;
          continue;
        }
        if (!destRoom && (COMPANION_DEST_PREFIX.test(prefix) || hit.index > exitAt)) {
          destRoom = hit;
        }
      }
      // 出口词【后面】又点了另一间房 → 「从浴室出来到客厅」= 去客厅
      if (destRoom) {
        return {
          kind: 'enter',
          roomId: destRoom.id,
          label: '去' + (ROOM_LABELS[destRoom.id] || destRoom.id)
        };
      }
      // 「从浴室出来」→ 出来找我 (用户现在所在的那间房; 不知道在哪就回客厅)
      if (sourceRoom) {
        return { kind: 'enter', toOwner: true, fallbackRoomId: 'home', label: '出来找你' };
      }
      // 句子里没点名房间 → 老规矩: 「出来 / 出去」= 回客厅
      return { kind: 'enter', roomId: 'home', label: '回客厅' };
    }

    // ④ 有没有点名某间房
    var hitEntry = null;
    var hitIndex = -1;
    var hitWord = '';
    for (var r = 0; r < COMPANION_ROOM_WORDS.length; r++) {
      var entry = COMPANION_ROOM_WORDS[r];
      for (var w = 0; w < entry.words.length; w++) {
        var idx = body.indexOf(entry.words[w]);
        if (idx >= 0) { hitEntry = entry; hitIndex = idx; hitWord = entry.words[w]; break; }
      }
      if (hitEntry) break;
    }

    // ⑤ 「回屋 / 回主屋」→ 回客厅 (反向房的主出口都是客厅)
    if (!hitEntry && /(回屋|回主屋)/.test(body)) {
      return { kind: 'enter', roomId: 'home', label: '回客厅' };
    }

    // ⑥ 「去花园 / 回卧室 / 到书房 / 【来客厅】」→ 去那间房
    //
    //   🔴 2026-12-28 用户原话:「我站客厅叫其他房间的AI过来, 还是没修好」
    //     方向动词表 COMPANION_GO_WORDS 里【没有「来」】——
    //     → 用户最自然的说法「来客厅」「快来客厅」整条命令被丢掉,
    //       屋里只会看到 AI 回一句「来了来了」, 人纹丝不动。
    //   → 现在改成: 方向动词必须【贴着房名】才算命令。
    //     「来客厅」✓ 「快来客厅」✓ 「到客厅来」✓ 「去卧室」✓
    //     「今天的客厅真好看」✗ (不是命令) 「客厅来客人了」✗ (不是命令)
    if (hitEntry && roomHasGoVerb(body, hitIndex, hitWord)) {
      return {
        kind: 'enter',
        roomId: hitEntry.id,
        label: '去' + (ROOM_LABELS[hitEntry.id] || hitEntry.id)
      };
    }
    return null;
  }

  /**
   * 用户这句话【听着像在喊人过来】, 但规则没认出来 → 该给屋里的提示条说一声。
   *
   * 【为什么要这个】2026-12-26 用户原话: 「喊宠物和AI都喊不过来 … 就来不了」
   *   → 以前是完全没反应: 用户只看到 AI 回了一句话, 人却不动,
   *     根本分不清是【功能坏了】还是【我这句没说对】。
   *   → 现在给一句提示, 用户自己就知道该换个说法。
   *
   * @param {string} text 用户原话
   * @returns {boolean} 像是在喊人, 但没认出来
   */
  function shoutUnrecognized(text) {
    var body = String(text == null ? '' : text);
    if (!body) return false;
    // 征询/问句是【商量】不是命令 → 不该提示「没听清」(跟 recognizeCompanionCommand 同一套判据)
    if (/(好不好|行不行|行吗|可以吗|好吗|可不可以)\s*[?？]?\s*$/.test(body)) return false;
    if (/吗\s*[?？]?\s*$/.test(body)) return false;
    if (recognizeCompanionCommand(body)) return false;   // 认出来了 → 不用提示
    return COMPANION_COME_HINT.test(body);
  }

  /**
   * 认出「让他去哪」并补上目标房间 (要屋子状态时用)。
   * @param {string} text 用户原话
   * @param {object} state 屋子状态
   * @returns {object|null} { kind:'enter', roomId, label }
   */
  function parseCompanionCommand(text, state) {
    var cmd = recognizeCompanionCommand(text);
    if (!cmd) return null;
    if (!cmd.toOwner) return cmd;
    // 🔴 2026-12-28 「到你那儿」= 去【用户当前视野的那间房】(state.scene.id),
    //   不是 owner 的权威记录 (characters[owner].current_room)。
    //
    //   【为什么改】owner.current_room 是【后端权威位置】, 它只在【点门换房】时
    //     才更新 (见 room-sandbox/room/main.js 的注释) —— 用户在屋里走动、
    //     或者换房后权威记录还没跟上时, 它会【落后于用户视野】。
    //     → 落后时男娃被送到隔壁房间, 用户站在原地看: 「我喊他过来, 他怎么去了那边?」
    //       = 用户说的「还是没修好」。
    //   scene.id 是沙盒【当前加载的房间】= 用户眼睛看到的那间, 才是「到我这儿来」。
    var sceneRoom = (state && state.scene && state.scene.id) ? String(state.scene.id) : '';
    if (sceneRoom) {
      return { kind: 'enter', roomId: sceneRoom, label: cmd.label };
    }
    var chars = (state && state.characters) || [];
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] && chars[i].id === 'owner' && chars[i].current_room) {
        return { kind: 'enter', roomId: chars[i].current_room, label: cmd.label };
      }
    }
    // 不知道用户在哪间房 → 退到兜底房间, 别把整条命令丢掉。
    //   2026-12-17: 「从浴室出来」在【用户不在小屋、只在小屋里喊过】时也得能动 ——
    //     不知道他在哪间房, 但「出来」总有地方可去 (客厅是所有房间的出口)。
    var fallbackRoom = cmd.fallbackRoomId || '';
    if (fallbackRoom) {
      return { kind: 'enter', roomId: fallbackRoom, label: cmd.label };
    }
    return null;   // 不知道用户在哪间房 → 不乱动
  }

  /**
   * 房间寻路 (BFS) —— 从 from 走到 to 要依次经过哪几间房。
   *
   * 【为什么要寻路】2026-12-14 用户原话:
   *   「晚上我们在浴室泡了澡, 说要回卧室睡觉了…… 他一定回不了卧室,
   *     他只能先去客厅, 下一句话再发指令去卧室, 这种跨两个房间的,
   *     就不能一气呵成直接让他自己去客厅再去卧室吗」
   *   → 屋子是【星形拓扑】: 所有门都挂在客厅, 浴室跟卧室之间没有直达的门。
   *   → 所以必须算路径, 一条指令走到底 (浴室 → 客厅 → 卧室), 中间不停。
   *
   * @returns {Array<string>|null} 要依次经过的房间 id (不含起点); null = 走不到
   */
  function findRoomPath(houseMap, from, to) {
    if (!from || !to || from === to) return [];
    var adj = {};
    function link(a, b) {
      if (!a || !b) return;
      if (!adj[a]) adj[a] = [];
      if (adj[a].indexOf(b) < 0) adj[a].push(b);
      if (!adj[b]) adj[b] = [];
      if (adj[b].indexOf(a) < 0) adj[b].push(a);
    }
    var list = houseMap || [];
    for (var i = 0; i < list.length; i++) {
      var room = list[i];
      if (!room || !room.roomId) continue;
      var doors = room.doors || [];
      for (var d = 0; d < doors.length; d++) {
        var door = doors[d];
        if (!door) continue;
        link(room.roomId, door.targetRoom || door.to || '');
      }
    }
    if (!adj[from] || !adj[to]) return null;
    var prev = {};
    var seen = {};
    var queue = [from];
    seen[from] = true;
    while (queue.length) {
      var cur = queue.shift();
      if (cur === to) break;
      var nexts = adj[cur] || [];
      for (var n = 0; n < nexts.length; n++) {
        if (seen[nexts[n]]) continue;
        seen[nexts[n]] = true;
        prev[nexts[n]] = cur;
        queue.push(nexts[n]);
      }
    }
    if (!seen[to]) return null;
    var path = [];
    var cursor = to;
    var guard = 0;
    while (cursor !== from && guard < 50) {
      guard++;
      path.unshift(cursor);
      cursor = prev[cursor];
      if (!cursor) return null;
    }
    return cursor === from ? path : null;
  }

  /**
   * 让 companion 走到另一间房 —— 【支持多跳】。
   *
   * @param {string} targetRoomId 目标房间 id (home/bedroom/study/bathroom/garden)
   * @param {{doorId?:string, label?:string}} opts
   * @returns {Promise<object>} { ok, from, to, path, steps }
   */
  async function travelCompanionTo(targetRoomId, opts) {
    var o = opts || {};
    var target = String(targetRoomId || '').trim();
    if (!frame || !ready) return { ok: false, error: 'room_not_open' };

    // 当前房间 —— 【读 companion 自己的 current_room, 不是场景房间】
    //   场景房间 = 用户正在看哪间房; companion 可能不在那儿 (他在浴室, 用户在客厅看)。
    //   2026-12-14 用户实测「卡在浴室里出不来」—— 这里读错就找不到出路。
    var curRoom = '';
    var sceneRoom = '';
    try {
      var s = await requestCommand({ kind: 'state' }, 6000);
      if (s && s.ok && s.state) {
        if (s.state.scene) sceneRoom = String(s.state.scene.id || '');
        var cs = s.state.characters || [];
        for (var ci = 0; ci < cs.length; ci++) {
          if (cs[ci] && cs[ci].id === 'companion') {
            curRoom = String(cs[ci].current_room || cs[ci].room || '');
            break;
          }
        }
      }
    } catch (e) { /* ignore */ }
    if (!curRoom) curRoom = sceneRoom;

    // 🔴 2026-12-29: 他此刻在 3D 小镇上, 而用户要他在屋里动 → 先把他【跨空间拉回来】。
    //
    //   「一个世界一个坐标」以后, 屋里的换房命令 (travelCompanion / enterDoor) 对在镇上的人
    //   是【无效】的 —— 2D 那边会拒 (actor_in_town), 否则他就被拽回屋里 → 两个男娃。
    //   → 所以: 用户在屋里喊他 → 先 travelCharacterAcrossZones 把他搬回屋里, 再走屋里的路。
    //   (用户在镇上喊他 → 命令本来就投给小镇, 走的是 town's move, 不进这里。)
    if (curRoom === 'mushroomTown') {
      var backRoom = sceneRoom || target || 'home';
      var crossedBack = await travelCharacterAcrossZones('companion', backRoom);
      if (!crossedBack || !crossedBack.ok) {
        console.warn('[花园小屋] 他从镇上回不来:', JSON.stringify(crossedBack));
        return { ok: false, error: (crossedBack && crossedBack.error) || 'cross_to_house_failed',
          from: curRoom, to: target, steps: [] };
      }
      console.log('[花园小屋] 他从蘑菇小镇回到了' + backRoom + ', 继续走');
      curRoom = backRoom;
      sceneRoom = backRoom;
    }

    // 全屋地图 (算路径用)
    var houseMap = null;
    try {
      if (typeof global.gardenRoomHouseMap === 'function') houseMap = await global.gardenRoomHouseMap();
    } catch (e) { houseMap = null; }

    // 只有门 id 没有房间名 → 从全屋地图反查它通往哪
    if (!target && o.doorId && houseMap) {
      for (var hi = 0; hi < houseMap.length && !target; hi++) {
        var hdoors = houseMap[hi].doors || [];
        for (var hj = 0; hj < hdoors.length; hj++) {
          if (hdoors[hj] && hdoors[hj].id === o.doorId) {
            target = String(hdoors[hj].targetRoom || hdoors[hj].to || '');
            break;
          }
        }
      }
    }
    if (!target) return { ok: false, error: 'unknown_target' };
    if (curRoom && target === curRoom) {
      // 🔴 2026-12-28 「到我这儿来」= 他要【走到我身边】, 不是「他在那间房就算到了」。
      //
      //   以前这里直接 return { moved:false } → 他跟用户在同一间房时【一动不动】,
      //   用户喊「过来」看到的就是「他还是没过来」
      //   (用户原话:「我站客厅叫其他房间的AI过来, 还是没修好」)。
      //   → 现在真的走过来, 站到用户旁边一格 (有走路动画, 用户看得见)。
      if (target === sceneRoom) {
        var come = null;
        try {
          come = await requestCommand({ kind: 'companionCome' }, 20000);
        } catch (ce) {
          come = { ok: false, error: String((ce && ce.message) || ce) };
        }
        // ⚠️ embed-bridge 把沙盒方法的返回值塞在 state 里, 外层 ok 永远是 true
        //   (那是「命令有没有送到」的层面)。沙盒里 comeToOwnerCompanion() 失败时
        //   是【返回】{ok:false} 而不是 throw → 不看 state.ok 就永远以为成功了
        //   → 兜底提示永远不触发 (探针 C7 抓到的就是这个)。
        var comeInner = (come && come.state) ? come.state : null;
        var cameOk = !!(come && come.ok) && !(comeInner && comeInner.ok === false);
        if (!cameOk) {
          console.warn('[花园小屋] 他没能走到你身边:', JSON.stringify(come));
        }
        return {
          ok: true, moved: cameOk, came: cameOk, from: curRoom, to: target,
          steps: [{ to: target, ok: cameOk, came: cameOk, error: (come && come.error) || null }]
        };
      }
      return { ok: true, moved: false, from: curRoom, to: target, steps: [] };
    }

    // companion 不在用户正在看的这间房 → 沙盒一次只装一间房, 他不在画面里,
    //   走不到门口 (用户也看不见动画) → 直接改记录瞬移过去 (跟宠物 travelPet 一个路子)。
    if (curRoom && sceneRoom && curRoom !== sceneRoom) {
      var inst = null;
      try {
        inst = await requestCommand({ kind: 'companionTravel', roomId: target }, 15000);
      } catch (e) {
        inst = { ok: false, error: String((e && e.message) || e) };
      }
      if (!inst || !inst.ok) {
        return { ok: false, error: (inst && inst.error) || 'travel_failed', from: curRoom, to: target, steps: [] };
      }
      // 到了用户这间房 → 再【走到用户身边】。
      //   瞬移只把人换到这间房的种子位置, 那不等于「到你这儿来了」(可能还在画面外)。
      var came = false;
      if (target === sceneRoom) {
        // 先说一声, 再让他走 —— 从别的房间走过来要好几秒 (角色速度 0.5),
        // 用户看不见动画就以为「喊不动」 (用户:「他嘴上说来了来了, 人就一直在花园」)。
        notifyRoom('他过来了。');
        try {
          var come2 = await requestCommand({ kind: 'companionCome' }, 20000);
          // ⚠️ 同上: 沙盒方法的真实结果在 state.ok 里, 外层 ok 只代表「命令送到了」。
          var come2Inner = (come2 && come2.state) ? come2.state : null;
          came = !!(come2 && come2.ok) && !(come2Inner && come2Inner.ok === false);
          if (!came) console.warn('[花园小屋] 瞬移到了, 但没走到你身边:', JSON.stringify(come2));
        } catch (ce2) { came = false; }
      }
      return {
        ok: true, moved: true, instant: true, came: came, from: curRoom, to: target, path: [],
        steps: [{ to: target, ok: true, instant: true, came: came }]
      };
    }

    var startRoom = curRoom;   // 起点 (循环里 curRoom 会被更新成终点)
    // 算路径 —— 走不到就试一步 (houseMap 还没好的时候也不至于直接放弃)
    var path = findRoomPath(houseMap, curRoom, target);
    if (!path || !path.length) path = [target];

    var steps = [];
    for (var pi = 0; pi < path.length; pi++) {
      var next = path[pi];
      var r = null;
      try {
        // 🔴 2026-12-14: 他不在用户正在看的这间房 → 沙盒一次只装一间房,
        //   画面里没有他的 actor, 走不到门口 → 只能瞬移 (用户也看不见动画)。
        //   同场景时走正常流程: 走到门口 → 跨房 (用户看得见他走出去)。
        var sameScene = !sceneRoom || curRoom === sceneRoom;
        if (sameScene) {
          r = await requestCommand({ kind: 'enterDoor', doorId: '', roomId: next }, 25000);
        } else {
          r = await requestCommand({ kind: 'companionTravel', roomId: next }, 15000);
        }
      } catch (e) {
        r = { ok: false, error: String((e && e.message) || e) };
      }
      var stepOk = !!(r && r.ok);
      // ⚠️ embed-bridge 的回包是 { ok:true, state:<命令返回值> } ——
      //   walked / teleported 藏在 state 里, 直接读 r.walked 永远是 undefined。
      var st = r && (r.state || r);
      steps.push({
        to: next,
        ok: stepOk,
        walked: !!(st && st.walked),
        teleported: !!(st && st.teleported),
        error: (r && r.error) || (st && st.error) || null
      });
      curRoom = next;   // 下一跳的起点 (他现在已经在这间房了)
      if (!stepOk) {
        return {
          ok: false, error: (r && r.error) || 'travel_failed',
          from: startRoom, to: target, steps: steps
        };
      }
    }
    return { ok: true, moved: true, from: startRoom, to: target, path: path, steps: steps };
  }

  /**
   * 把某个角色弄到小镇上 —— 【还在屋里就先跨区搬过去】(2026-12-29)。
   *
   * 【为什么要有】用户原话:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?」
   *   「过来 / 一起过来 / 去小镇」这些话, 人都还在屋里 —— 直接发小镇命令,
   *   小镇判「这个角色不在镇上」→ fail('actor_not_in_town') → 一动不动,
   *   而且是【静默失败】(用户看到的只是「他没理我」)。
   *
   *   ⚠️ 搬完屋里就不留他了 (record.room = 'mushroomTown' → 2D 自动不画他)
   *      —— 这就是「一个世界一个坐标」: 他只有一份位置。
   *
   * @param {string} characterId 'companion' | 'pet'
   * @returns {Promise<{ok:boolean, crossed?:boolean, error?:string}>}
   */
  async function bringToTown(characterId) {
    var zone = 'house';
    try { zone = zoneOf(characterId); } catch (e) { zone = 'house'; }
    if (zone === 'town') return { ok: true, crossed: false };

    // 🔴 2026-12-29: 搬之前先确保小镇【已经加载好】——
    //   用户从没点过花拱门时 iframe 还不存在, 这时候搬过去:
    //   2D 那边 record.room='mushroomTown' 会把屋里的人抹掉, 小镇那边又接不住
    //   → 人凭空消失。所以先后台预加载 (不摆到用户面前), 等它 ready。
    if (!townReady()) {
      try {
        if (typeof global.preloadMushroomTown === 'function') global.preloadMushroomTown();
      } catch (e) { /* ignore */ }
      var waited = 0;
      while (!townReady() && waited < 12000) {
        await new Promise(function (r) { setTimeout(r, 250); });
        waited += 250;
      }
      if (!townReady()) {
        return { ok: false, crossed: false, error: 'town_not_ready' };
      }
    }

    var crossed = null;
    try {
      crossed = await travelCharacterAcrossZones(characterId, 'mushroomTown');
    } catch (e) {
      return { ok: false, crossed: false, error: String((e && e.message) || e) };
    }
    if (!crossed || !crossed.ok) {
      return { ok: false, crossed: false, error: (crossed && crossed.error) || 'cross_to_town_failed' };
    }
    return { ok: true, crossed: true };
  }

  /**
   * 执行一条用户直接下的命令 (规则认出来的)。
   *   · { kind:'enter', roomId, label }              —— 2D 小屋换房 (老规矩)
   *   · { kind:'move', placeId, label }              —— 小镇里走到某个地点 (2026-12-28)
   *   · { kind:'moveToOwner', label, alsoPet }        —— 小镇里走到用户身边 (2026-12-28)
   *   · { kind:'enterTown', label, alsoPet }          —— 进小镇 (不带具体地点, 2026-12-29)
   *   · { kind:'leaveTown', label }                  —— 回花园 (关掉小镇)
   */
  async function runCompanionCommand(cmd) {
    // ---- 小镇: 走到用户身边 ----
    if (cmd && cmd.kind === 'moveToOwner') {
      try {
        // 🔴 2026-12-29 (第二轮): 用户在镇上喊「过来」, 人还在屋里 →
        //   先跨区搬进镇, 再让他走到用户身边。
        //   不搬的话: 命令投给小镇, 小镇判「他不在镇上」→ 人一动不动 (还是静默的)。
        if (!userInTown()) {
          // 用户其实在屋里 → 走 2D 那条「过来」(他可能在别的房间)
          return await runCompanionCommand({ kind: 'enter', toOwner: true, label: cmd.label || '到你那儿' });
        }
        var cameOk = await bringToTown('companion');
        if (!cameOk.ok) {
          console.warn('[花园小屋] 他没能走进小镇:', JSON.stringify(cameOk));
          notifyRoom('他没能走进小镇 —— 现在在' + (ROOM_LABELS[worldPlacement.companion.room] || '屋里') + '。');
          return cameOk;
        }
        if (cameOk.crossed) console.log('[花园小屋] 他从屋里走进小镇了 (用户喊他过来)');

        var or = await requestCommand({
          kind: 'move',
          who: 'companion',
          target: { kind: 'character', character_id: 'owner' }
        }, 25000);
        if (!(or && or.ok)) {
          console.warn('[花园小屋] 没能走到用户身边:', JSON.stringify(or));
          notifyRoom('他没能走到你身边。');
        }
        // 2026-12-29: 「你们一起过来」→ 猫也一起 (它那条路只在用户 @猫 时才走)
        if (cmd.alsoPet) {
          var petCame = await bringToTown('pet');
          if (petCame.ok && petCame.crossed) {
            console.log('[花园小屋] 猫也跟着走进小镇了');
            await requestCommand({
              kind: 'move', who: 'pet',
              target: { kind: 'character', character_id: 'owner' }
            }, 25000).catch(function () { /* ignore */ });
          } else if (!petCame.ok) {
            console.warn('[花园小屋] 猫没能走进小镇:', JSON.stringify(petCame));
          }
        }
        refreshContext();
        return or;
      } catch (e) {
        console.warn('[花园小屋] 走到用户身边出错:', (e && e.message) || e);
        return null;
      }
    }
    // ---- 小镇: 回花园 ----
    //
    //   🔴 2026-12-29: 「回花园」= 把小镇【收起来】, 不是销毁它。
    //   小镇现在是常驻的 (用户不在时它也活着, AI 还能在镇上巡视),
    //   销毁等于把整个镇子连同 AI 的位置一起抹掉 —— 跟「一个世界一个坐标」冲突。
    //   收起来之后: 2D 小屋接着显示 (用户回到屋里), 小镇在后台留着。
    if (cmd && cmd.kind === 'leaveTown') {
      try {
        if (typeof global.hideMushroomTown === 'function') global.hideMushroomTown(true);
        // 2D 小屋: 小镇盖着的时候它是睡着的 → 收起来小镇后要把它叫醒
        try { wakeRoomLoop(); } catch (e2) { /* ignore */ }
        console.log('[花园小屋] 用户让他回花园 → 小镇收起来了 (场景留着, AI 还能在镇上)');
        refreshContext();
        return { ok: true };
      } catch (e) {
        console.warn('[花园小屋] 回花园失败:', (e && e.message) || e);
        return null;
      }
    }
    // ---- 小镇: 进镇 (不带具体地点, 2026-12-29) ----
    //
    //   用户原话:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?」
    //   以前只认「去占卜屋」这种带地点名的说法 → 「去小镇玩」谁也不动。
    //   现在: 搬进镇就行 (不用挑地点), 顺带可以带上猫。
    if (cmd && cmd.kind === 'enterTown') {
      try {
        var entered = await bringToTown('companion');
        if (!entered.ok) {
          console.warn('[花园小屋] 他没能走进小镇:', JSON.stringify(entered));
          notifyRoom('他没能走进小镇。');
          return entered;
        }
        console.log('[花园小屋] 他走进小镇了', entered.crossed ? '(从屋里)' : '(本来就在镇上)');
        if (cmd.alsoPet) {
          var petIn = await bringToTown('pet');
          if (petIn.ok) {
            console.log('[花园小屋] 猫也一起进镇了', petIn.crossed ? '(从屋里)' : '(本来就在镇上)');
          } else {
            console.warn('[花园小屋] 猫没能进镇:', JSON.stringify(petIn));
          }
        }
        refreshContext();
        return { ok: true, crossed: entered.crossed };
      } catch (e) {
        console.warn('[花园小屋] 进小镇出错:', (e && e.message) || e);
        notifyRoom('进小镇这条路这会儿走不通。');
        return null;
      }
    }
    // ---- 小镇: 走到某个地点门口 (走的是小镇命令通道的 move) ----
    //
    //   🔴 2026-12-29: AI 还在屋里时, 得先把他【搬到镇上】再走。
    //   不搬的话: 命令投给小镇, 小镇判「这个角色不在镇上」→ 走不动 → 用户看到「没反应」。
    //   搬完屋里就不留他了 (record.room = 'mushroomTown' → 2D 自动不画他)
    //   —— 这就是「一个世界一个坐标」: 他只有一份位置。
    if (cmd && cmd.kind === 'move' && cmd.placeId) {
      try {
        // ① 他在不在镇上? (统一走 bringToTown —— 跟「过来」/「进镇」同一条路)
        var crossed = await bringToTown('companion');
        if (!crossed.ok) {
          console.warn('[花园小屋] 他没能走进小镇:', JSON.stringify(crossed));
          notifyRoom('他没能走进小镇。');
          return crossed;
        }
        if (crossed.crossed) {
          console.log('[花园小屋] 他从屋里走到了镇上, 现在去' + (cmd.label || '那儿'));
        }
        // ② 在镇上走过去
        var mr = await requestCommand({
          kind: 'move',
          who: 'companion',
          target: { kind: 'place', place_id: cmd.placeId }
        }, 25000);
        if (mr && mr.ok) {
          console.log('[花园小屋] 用户让他' + (cmd.label || '去镇上') + ':', JSON.stringify({ ok: true }));
          refreshContext();
        } else {
          console.warn('[花园小屋] 小镇里没走过去:', JSON.stringify(mr));
          notifyRoom('他没能走到' + (cmd.label || '那儿') + '。');
        }
        return mr;
      } catch (e) {
        console.warn('[花园小屋] 小镇里走路出错:', (e && e.message) || e);
        notifyRoom('他这会儿走不过去。');
        return null;
      }
    }
    if (!cmd || cmd.kind !== 'enter' || !cmd.roomId) return null;
    try {
      var r = await travelCompanionTo(cmd.roomId, { label: cmd.label });
      if (r && r.ok) {
        console.log('[花园小屋] 用户让他' + (cmd.label || '去别处') + ':', JSON.stringify(r));
        // ⚠️ 2026-12-28: ok=true 【不等于他真走到你身边了】——
        //   他可能压根没动 (moved:false), 也可能到了那间房但没走到你面前
        //   (came:false)。用户看到的是「他嘴上说来了来了, 人就一直在花园」,
        //   屋里却一点提示都没有 → 分不清是功能坏了, 还是他卡在别的房间。
        //   → 没到位就把「他现在在哪 / 差在哪」说出来。
        if (!r.moved) {
          var where = (r.from && r.from !== r.to) ? (ROOM_LABELS[r.from] || r.from) : '';
          notifyRoom(where
            ? ('他还在' + where + '，我没能把他叫到你这儿。')
            : '我没能把他叫到你身边。');
        } else if (r.came === false) {
          notifyRoom('他到了' + (ROOM_LABELS[r.to] || r.to) + '，但没走到你身边。');
        }
      } else {
        console.warn('[花园小屋] 命令没执行成:', JSON.stringify(r));
        notifyRoom('他没能走到' + (cmd.label || '那间房') + '。');
      }
      return r;
    } catch (e) {
      console.warn('[花园小屋] 命令出错:', (e && e.message) || e);
      notifyRoom('他这会儿走不过去。');
      return null;
    }
  }

  /** 当前会话里用户最后说的那句话 (同步取, 给规则层用)。 */
  function lastUserText() {
    try {
      // 🔴 2026-12-28 用户原话:「我站客厅叫其他房间的AI过来, 还是没修好,
      //    他嘴上说来了来了, 人就一直在花园」
      //
      //   真根因: 小屋里聊天用的是 resolveRoomChat() —— 它在 state.activeChatId
      //   为空时会退回「最近聊过的那条」会话 (注释里明写「桌面进小屋时
      //   activeChatId 是空的」)。可规则层以前【只认 state.activeChatId】→
      //   两者不是同一个会话时, 用户在小屋输入条喊「过来」, 规则层读到的是
      //   【别的会话的最后一句】或者空 → 命令认不出来 → 他纹丝不动,
      //   而 AI 用的是同一个会话, 回话好好地出来了 = 「嘴上说来了来了」。
      //   → 现在规则层跟小屋聊天用【同一个会话】。
      var chat = resolveRoomChat();
      if (!chat || !Array.isArray(chat.history)) return '';
      for (var i = chat.history.length - 1; i >= 0; i--) {
        var m = chat.history[i];
        if (m && m.role === 'user' && typeof m.content === 'string' && m.content.trim()) {
          return m.content;
        }
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  /**
   * 规则层入口: 读用户最后那句话 → 认出「让他去哪」→ 直接执行。
   *
   * ⚠️ 不等模型 —— 模型只负责回话, 走路这件事规则说了算。
   */
  async function runCompanionRule() {
    var text = lastUserText();
    if (!text) return null;
    var cmd = null;
    try {
      var st = await requestCommand({ kind: 'state' }, 6000);
      cmd = parseCompanionCommand(text, (st && st.ok) ? st.state : null);
    } catch (e) { cmd = null; }
    if (!cmd) return null;
    return runCompanionCommand(cmd);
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
      case 'use': return {
        kind: 'use',
        furnitureId: action.furnitureId,
        interaction: action.interaction || undefined,
        // 2026-12-20 S3 做菜: 做哪道 / 用什么料
        recipe: action.recipe || undefined,
        dish: action.dish || undefined,
        ingredients: action.ingredients || undefined,
        // 2026-12-28 插花: 插哪几种花
        //
        // 🔴 断点就在这一行: room-action-directive.js 已经把 flowers 解析出来了
        //   (out.flowers), ai-response.js 也收集到了 —— 但这里【没往下带】,
        //   embed-bridge 收到的 cmd.flowers 是 undefined →
        //   RoomServiceClient 那边 `Array.isArray(extra?.flowers) ? extra.flowers : []`
        //   → 插花拿到的是空数组 → 花瓶里什么都不插 (用户看到「没插花」)。
        //   → 必须原样透传。
        flowers: action.flowers || undefined
      };
      case 'say': return { kind: 'say', text: action.text };
      case 'enter': return { kind: 'enterDoor', doorId: action.doorId || '', roomId: action.roomId || '' };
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
    // 🔴 2026-12-27 用户实测:「我做菜的时候发现, 收了的菜必须一顿全部做完,
    //    这不合理啊, 不管是 AI 还是我选面板, 都是一起做, 不能选择一个菜品只做一个菜」
    //    根因: AI 一次回复里报了几道菜的 cook 动作, runActions 就一道不落地全做了
    //    (面板那条路本来就是点一道做一道, 实测过)。
    //    → 一批动作里【最多做一道菜】, 其余的跳过并说明原因。
    var cookDone = false;
    for (var i = 0; i < actions.length; i++) {
      var action = actions[i];
      var r;
      // 🔴 2026-12-14: enter 走【多跳】—— 浴室 → 客厅 → 卧室, 一条指令走到底。
      if (action && action.action === 'enter') {
        try {
          r = await travelCompanionTo(action.roomId || '', { doorId: action.doorId || '' });
        } catch (e) {
          r = { ok: false, error: String((e && e.message) || e) };
        }
        results.push(r);
        if (!r || !r.ok) console.warn('[花园小屋] 换房没成:', JSON.stringify(r));
        refreshContext();
        continue;
      }
      var cmd = actionToCommand(action);
      if (!cmd) { results.push({ ok: false, error: 'unknown_action' }); continue; }
      // 一轮只做一道菜 (见上面 cookDone 的注释)
      if (action && action.action === 'use' && action.interaction === 'cook') {
        if (cookDone) {
          results.push({ ok: false, skipped: 'cook_once_per_turn' });
          continue;
        }
        cookDone = true;
      }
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
    townChatState('');
    // 头顶气泡: 不再截到 80 字 —— 气泡已改成 DOM 版(字号固定 / 能上下滑 / 不截断),
    //   用户原话:「不要缩小字体, 不要截断」。只留防呆上限。
    var brief = body.length > 2000 ? body.slice(0, 2000) + '…' : body;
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

  /**
   * 执行一条【规则认出来的】命令 (moveToOwner / enterTown / move+placeId / enter)。
   *
   * ⚠️ 跟上面的 gardenRoomCommand 【不是一回事】:
   *   gardenRoomCommand = 把原始 cmd 塞进 2D 沙盒 (火而忘, 不认跨区);
   *   这个 = 走 runCompanionCommand (会先跨区搬人 / 带猫 / 播报失败)。
   *   2026-12-29 加导出: 探针要能验「过来 / 去小镇」真的把人搬进镇了。
   */
  global.gardenRoomRunCompanionCommand = function (cmd) {
    return runCompanionCommand(cmd);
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
   * 规则层入口 (给 ai-response.js 调): 认用户最后那句话里的「让他去哪」并执行。
   *
   * ⚠️ 调用时机必须在【气泡冒完之后】—— 气泡先冒, 命令后走 (跟宠物那条一样)。
   */
  global.gardenRoomRunCompanionRule = function () {
    return runCompanionRule();
  };
  /** 当前会话里用户最后说的那句话 (同步)。 */
  global.gardenRoomLastUserText = function () {
    return lastUserText();
  };
  /**
   * 这句话像是在喊人过来, 但规则没认出来 (2026-12-26) —— 给 ai-response.js 决定要不要提示。
   */
  global.gardenRoomShoutUnrecognized = function (text) {
    try { return shoutUnrecognized(text); } catch (e) { return false; }
  };
  /** 往小屋里喊一句话 (状态条) —— 给 ai-response.js 用。 */
  global.gardenRoomNotice = function (text) {
    notifyRoom(text);
  };
  /** 同步认出「让他去哪」(不需要屋子状态) —— 给 ai-response.js 判断「要不要让模型那条 enter 靠边」。 */
  global.gardenRoomRecognizeCompanionCommand = function (text) {
    return recognizeCompanionCommand(text);
  };
  /** 只认不执行 (给测试/调试用)。 */
  global.gardenRoomParseCompanionCommand = function (text, state) {
    return parseCompanionCommand(text, state);
  };
  /** 房间寻路 (给测试用)。 */
  global.gardenRoomFindRoomPath = function (houseMap, from, to) {
    return findRoomPath(houseMap, from, to);
  };

  /**
   * 抓一帧屋里的画面 (给主 API 真的看到)。
   *
   * 🔴 2026-12-11: 走的是沙盒里的 Phaser canvas (同源 iframe, 直接拿得到),
   *   沙盒那边已经缩到 512px 的 jpeg —— 主 API 按 token 收费, 不能再大。
   *
   * @param {{maxSize?:number, quality?:number}} options
   * @returns {Promise<{ok:boolean, url?:string, width?:number, height?:number, error?:string}>}
   */
  global.gardenRoomCaptureFrame = async function (options) {
    var opts = options || {};
    // 🔴 2026-12-28: 人在小镇里 → 抓【小镇】那一帧。
    //   用户:「在 3D 小屋里也要像在 2D 小屋里一样给 AI 和宠物看画面」。
    //   以前这里只抓 2D 小屋的 frame —— 人在镇上时抓出来的是底下那间【被盖住】的屋子,
    //   AI 看了会以为自己在屋里 (它提示词里明明写着「你人现在在蘑菇小镇」→ 自相矛盾)。
    // 🔴 2026-12-29: 判据从「小镇开着」改成「【用户正面对着小镇】」。
    //   小镇常驻后台以后, 用户在 2D 客厅时也满足「小镇开着」——
    //   老代码会抓后台小镇那一帧 → 主 API 看到的图跟屋里对不上 (AI 说梦话)。
    if (userInTown() && typeof global.mushroomTownCapture === 'function') {
      try {
        var townShot = await global.mushroomTownCapture({
          maxSize: opts.maxSize || ROOM_FRAME_MAX_SIZE,
          quality: typeof opts.quality === 'number' ? opts.quality : ROOM_FRAME_QUALITY,
        });
        if (townShot && townShot.ok && townShot.state && townShot.state.url) return townShot.state;
      } catch (e) { /* 抓不到就退回 2D 小屋, 至少给张图 */ }
    }
    if (!frame || !ready) return { ok: false, error: 'room_not_ready' };
    var r = await requestCommand({
      kind: 'capture',
      maxSize: opts.maxSize || ROOM_FRAME_MAX_SIZE,
      quality: typeof opts.quality === 'number' ? opts.quality : ROOM_FRAME_QUALITY
    }, 8000);
    if (r && r.ok && r.state) return r.state;
    return { ok: false, error: (r && r.error) || 'capture_failed' };
  };

  /** 场景签名 (画面变了没) —— 给主聊天判断要不要再发一张图。 */
  global.gardenRoomSceneSignature = function () {
    // 2026-12-28: 人在小镇里 → 用小镇的签名 (人站哪儿 + 镜头朝向 + 在看哪间房)。
    //   以前这里只有 2D 小屋的签名, 小镇里人怎么走签名都不变 → 永远不发新图。
    //   🔴 2026-12-29: 判据改成「用户正面对着小镇」(小镇常驻后台后「开着」不够)。
    if (userInTown()) {
      var ts = cachedTownState;
      if (!ts) return 'town|?';
      // 小镇的 state 里是 characters[] (人站哪儿), 没有 owner/cam —— 用它拼签名,
      // 人走了签名才变 (变了才发新图)。
      var chars = ts.characters || [];
      var parts = [];
      for (var ci = 0; ci < chars.length; ci++) {
        var ch = chars[ci] || {};
        parts.push((ch.id || '?') + '@' + Math.round(ch.x || 0) + ',' + Math.round(ch.z || 0));
      }
      return 'town|' + parts.join('|');
    }
    return cachedSceneSignature;
  };
  /**
   * 等小屋就绪 (2026-12-14: 「在屋里调」得先把小屋拉出来)。
   */
  function waitRoomReady(timeoutMs) {
    if (ready) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var timer = setTimeout(function () { cleanup(); resolve(false); }, timeoutMs || 25000);
      function onMessage(event) {
        if (d_isForeign(event, frame)) return;
        if ((event.data || {}).type !== 'room:ready') return;
        cleanup();
        resolve(true);
      }
      function cleanup() {
        clearTimeout(timer);
        global.removeEventListener('message', onMessage);
      }
      global.addEventListener('message', onMessage);
    });
  }

  /**
   * 「在屋里调」(2026-12-14)。
   *
   * 【为什么走这里】
   *   用户原话: 「在设置里缩放, 完了又看不到效果, 还要返回小屋去让AI坐沙发上去看看,
   *              不对又去设置里盲猜, 好难啊, 能做成家庭影院里的那种吗?」
   *   → 把小屋拉出来, 让用户在里面【实际画面】上直接拖动/捏合角色, 调完点【完成】。
   *
   * 【等很久是正常的】
   *   用户可能要拖半天才点完成 —— 所以超时给得很长 (30 分钟)。
   *
   * @param {{role:string, path:string, pose?:string|null, label?:string}} req
   * @returns {Promise<{ok:boolean, error?:string, layout?:object}>}
   */
  global.gardenRoomCharAdjust = async function (req) {
    // 2026-12-15: 记下进来之前小屋是开着还是藏着的 ——
    //   从齿轮进来的 (我的人物) 小屋是藏着的 → 调完要藏回去, 回到「我的人物」页;
    //   以前调完把用户留在屋里 (设置页被 iframe 盖着), 看着就是「保存后图没了」。
    var wasVisible = visible;
    if (!frame) {
      everOpened = true;
      createFrame();
    }
    var ok = await waitRoomReady(30000);
    if (!ok) {
      if (!wasVisible) closeGardenRoom();
      return { ok: false, error: 'room_not_ready' };
    }
    showGardenRoom();
    // 2026-12-15: showGardenRoom 同步改完样式, 布局要下一帧才更新 → 立刻发命令时
    //   小屋里的 start() 会撞上 canvas 高度 0 的窗口 (返回 no_canvas)。
    //   这里先等两帧 (rAF 不跑也有 160ms 兜底); 小屋那边 start() 自己也会等 (双保险)。
    await new Promise(function (resolve) {
      var done = false;
      function fin() { if (done) return; done = true; resolve(); }
      try {
        global.requestAnimationFrame(function () {
          global.requestAnimationFrame(fin);
        });
      } catch (e) { /* ignore */ }
      setTimeout(fin, 160);
    });
    var r;
    try {
      r = await requestCommand({
        kind: 'charAdjust',
        role: req && req.role,
        path: req && req.path,
        pose: (req && req.pose) || null,
        label: (req && req.label) || '',
      }, 30 * 60 * 1000);
    } finally {
      // 调完 (完成 / 取消 / 失败) 都回到用户进来前的样子
      if (!wasVisible) closeGardenRoom();
    }
    // ⚠️ requestCommand 外面那层是 { ok, state }, 真正结果在 state 里
    //   (embed-bridge 的 runCommand 统一包了一层)。这里拆开, 调用方只看一层。
    if (r && r.ok && r.state && typeof r.state === 'object') r = r.state;
    if (!r || !r.ok || !r.layout) return r || { ok: false, error: 'char_adjust_failed' };
    // 调好的结果直接落库 (调用方不用记得存) —— 下次进小屋自动套上。
    try {
      var store = global.RoomCharacterStore;
      if (store && typeof store.setSlotLayout === 'function') {
        await store.setSlotLayout(req && req.path, r.layout);
      }
    } catch (error) {
      console.warn('[room-host] 存调整结果失败', error);
    }
    return r;
  };

  /**
   * 图书馆沙盒 (读书屋)。
   *
   * 【为什么不能直接调 openReadingRoomFromHome 就完事】
   *   那个函数是桌面「图书馆」图标用的 —— 它是个【开关】: 开着再点一次会【退出】。
   *   小屋里点书桌是「跳过去」, 不是「切换」, 所以先看开着没, 开着了就别动它。
   *
   * 【为什么用 openReadingRoomFromHome 而不是 openReadingRoom】
   *   open() 要求有【当前会话】; 没有就用最近聊过的那条顶上 —— 那套兜底在
   *   openFromHome 里。小屋这边没有当前会话是常事 → 走 openFromHome 那条路更稳。
   */
  function openReadingSandbox() {
    try {
      var rr = global.ReadingRoom;
      if (rr && typeof rr.isOpen === 'function' && rr.isOpen()) return true;
    } catch (e) { /* ignore */ }
    var fn = global.openReadingRoomFromHome || global.openReadingRoom;
    if (typeof fn !== 'function') return false;
    try { fn(); } catch (e) { return false; }
    return true;
  }

  /** 「给 AI 看画面」开关 + 帧策略 (给主聊天那边读)。 */
  global.gardenRoomVisionEnabled = visionEnabled;
  global.gardenRoomFramePolicy = {
    everyTurn: ROOM_FRAME_EVERY_TURN,
    maxSize: ROOM_FRAME_MAX_SIZE,
    quality: ROOM_FRAME_QUALITY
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
    var r = await requestCommand({ kind: 'houseMap' }, 20000);
    if (r && r.ok && r.state && Array.isArray(r.state.rooms)) {
      cachedHouseMap = r.state.rooms;
      cachedHouseMapAt = Date.now();
      // 2026-12-20 S3: 库存/能做的菜 (沙盒 houseMap 顶层带的)
      cachedCookStatus = r.state.cook || null;
      // 2026-12-22 S5: 花瓶 + 能插的花
      cachedVaseStatus = r.state.vase || null;
      // 2026-12-22 S6: 堆肥箱
      cachedCompostStatus = r.state.compost || null;
      // 2026-12-23: 鱼塘现状
      cachedFishPondStatus = r.state.fishPond || null;
      // 2026-12-23: 花箱可种的花品种
      cachedFlowerCatalog = r.state.flowerCatalog || null;
    }
    return cachedHouseMap;
  };

  /** 冰箱库存 + 现在能做的菜 (2026-12-20 S3 做菜) */
  global.gardenRoomCookStatus = function () {
    return cachedCookStatus;
  };

  /** 花瓶 + 现在能插的花 (2026-12-22 S5 插花) */
  global.gardenRoomVaseStatus = function () {
    return cachedVaseStatus;
  };

  /** 堆肥箱 (2026-12-22 S6 堆肥) */
  global.gardenRoomCompostStatus = function () {
    return cachedCompostStatus;
  };

  /** 花箱可种的花品种 (2026-12-23) —— 自主生活那条线用 */
  global.gardenRoomFlowerCatalog = function () {
    return cachedFlowerCatalog;
  };

  /** 鱼塘现状 (2026-12-23) */
  global.gardenRoomFishPondStatus = function () {
    return cachedFishPondStatus;
  };

  /**
   * 把 AI (companion) 送到某间房, **并把画面切到那间房**。
   *
   * ⚠️ 只有「用户不在小屋里」时才可以调 —— 画面一切, 用户正在看的房间就变了,
   *    糖糖也会跟着瞬移过去 (owner 的房间恒等于用户视野)。
   *    调用方 (room-proactive.js) 负责判断用户在不在这屋里。
   */
  global.gardenRoomTravel = async function (roomId) {
    // 🔴 2026-12-29 用户实测:「想收菜, 还是没走成」。
    //    以前这里第一句是 `if (!frame || !ready) return {ok:false, error:'room_not_ready'}` ——
    //    AI 巡视的时候小屋可能刚好被回收/还没 ready（用户退回主聊天框后它会被隐藏,
    //    某些情况下 frame 会被清掉重建）, 于是**一次都不试**就直接失败,
    //    用户看到的就是「它想干活却不动」。
    //    现在: 没 frame 就自己拉起来, 没 ready 就等最多 8 秒, 还不行才报失败。
    if (!frame) {
      try { ensureGardenRoom(); } catch (e) { /* ignore */ }
    }
    if (!frame) return { ok: false, error: 'room_not_ready:frame_missing' };
    if (!ready) {
      var waited = 0;
      while (!ready && waited < 8000) {
        await new Promise(function (r) { setTimeout(r, 200); });
        waited += 200;
      }
      if (!ready) return { ok: false, error: 'room_not_ready:timeout_' + waited + 'ms' };
    }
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
  /** 屋里那只宠物叫什么 (2026-12-12: @渺渺 路由要用)。 */
  global.gardenRoomPetName = roomPetName;
  /**
   * 从小屋 / 小镇里发一句话 (2026-12-28)。
   * 2D 小屋走 room:chat 消息; 小镇走 mushroom:chat → 这里。两条路进同一个函数
   * → 写进主聊天框同一个会话 + 女娃头顶冒泡 + 调 triggerAiResponse()。
   */
  global.gardenRoomSendChat = function (text) {
    return handleRoomChat(text);
  };
  global.hasUsedGardenRoom = function () { return everOpened; };
  global.gardenRoomRefreshContext = refreshContext;
  global.gardenRoomContext = getCachedContext;
  global.gardenRoomActionRules = getCachedActionRules;
  /**
   * 蘑菇小镇开着时的现状 (地点 + 三个人的站位), 关着就是 null。
   * room-proactive.js (男娃巡视) / room-pet-proactive.js (猫) 都读这一份。
   */
  global.gardenRoomTownStatus = function () { return cachedTownState; };
  /**
   * 小镇地点表 (2026-12-29) —— 小镇报的优先, 静态表兜底。
   *   猫的 townPlaceList() 用同一份 (两边不能各写一套, 否则「男娃认得、猫不认得」)。
   */
  global.gardenRoomTownPlaces = function () { return townPlaces(); };
  /**
   * 小镇那一段提示词 (who: 'companion' | 'pet') —— 猫那份用 'pet'。
   * 2026-12-29: 第三个参数传「AI 自己现在在不在镇上」——
   *   小镇开着 ≠ AI 在镇上 (小镇常驻后台以后这两件事彻底分开了)。
   */
  global.gardenRoomTownText = function (who, selfInTown) {
    return formatTownStatus(cachedTownState, who || 'companion', selfInTown);
  };
  /**
   * 在句子找小镇地点 → {id, name, index} | null (镇子关着时一律 null)。
   * 猫的 parsePetCommand 用同一个词表 (两边的叫法不能各写一套)。
   */
  global.gardenRoomMatchTownPlace = function (text) {
    if (!townReady()) return null;
    return findTownPlaceWord(String(text == null ? '' : text));
  };
  /**
   * 「房名旁边有没有方向动词」—— 给猫那边共用一份 (2026-12-28)。
   *   两边的叫法不能各写一套: 改一边会出现「男娃动、猫不动」。
   */
  global.gardenRoomRoomHasGoVerb = roomHasGoVerb;
  /** 镇上地点 id → 中文名 (播报用)。 */
  global.gardenRoomTownPlaceName = townPlaceName;
  /**
   * 2026-12-29: 「谁在哪」的唯一权威查询。
   *   · zoneOf(id) → 'house' | 'town'
   *   · syncWorldPlacement() → 把权威同步给 2D 和小镇两边
   *   · travelCharacterAcrossZones(id, roomId) → 把他在屋里/镇上之间搬
   *
   *   这几个是「一个世界一个坐标」对外的门 (room-proactive / room-pet-proactive 用)。
   */
  global.gardenRoomZoneOf = zoneOf;
  global.gardenRoomSyncWorldPlacement = syncWorldPlacement;
  global.gardenRoomTravelAcrossZones = travelCharacterAcrossZones;
  /**
   * 2026-12-29: 把某个角色【弄到小镇上】—— 还在屋里就先跨区搬, 并且会先确保小镇已加载。
   *   AI 自主巡视 / 用户喊人 都走这一个门 (别各自再写一套跨区)。
   */
  global.gardenRoomBringToTown = bringToTown;
  /** 用户此刻是不是正面对着小镇 (人在这镇上) —— 「小镇开着」不等于这个。 */
  global.gardenRoomUserInTown = userInTown;
  /** 提示词拼装本体 (探针用 —— 真机上 describe 来自 2D 沙盒, 探针里得自己喂一份)。 */
  global.gardenRoomBuildSceneContext = buildSceneContext;
  // 2026-12-11: 「AI 自主生活」开关开着没 —— 主聊天和小屋都以它为准
  global.gardenRoomAutonomyEnabled = autonomyEnabled;
})(window);
