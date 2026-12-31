// ============================================================
// modules/room-pet-proactive.js
// 花园小屋 · 宠物「渺渺」自主巡视 (2026-12-12)
// ============================================================
//
// 【用户原话】
//   「渺渺在聊天框本来就有后台活动API在指挥，现在需要它向男娃角色一样自己乱走，
//     但是吧，因为都调的是后台活动API，压力有点大，要不把渺渺在主聊天框的巡视停掉，
//     主聊天框就只在喂食，摸摸，陪玩的时候说话，然后给它加上小屋巡视，
//     那个心里话不用灰色播报，直接还是用它那个宠物名的气泡渲染，
//     跟以前在主聊天框巡视一样的造型，意思就是把渺渺的巡视从主聊天框搬进小屋体系」
//
// 【这一版做了什么】
//   ① 主聊天框那边【不巡视了】—— modules/pet-nest.js 不再开那个定时器,
//      也不再「打开 App 立刻说一句」。聊天框只在喂食/摸摸/陪玩这些事件里说话。
//   ② 巡视搬到本模块: 跟小屋里那个 AI 自主生活共用一个开关 (「AI 自主生活」),
//      共用「用户在小屋里看着没有」这个判断。
//   ③ 心里话【不进聊天框】(noChat) —— 不再是那条灰色播报,
//      而是屋里猫头顶的【宠物名气泡】(跟以前主聊天框桌宠气泡一个造型)。
//   ④ 猫自己在屋里动: 优先去一件「猫能坐/能趴」的家具 (趴宠物区圆床 / 坐卧室地毯 /
//      睡粉色大床 / 坐影院沙发), 这间房没有猫能用的家具就自己溜达一格。
//
// 【API 压力: 没变大, 反而省了】
//   · 心里话还是同一套后台活动槽位 (pet-speech.js 的 callModel),
//     频率也还是 petSpeechIntervalMin (默认 10 分钟) —— 跟以前一模一样, 只是换了地方。
//   · 省掉两处:
//       - 小屋没开 / 用户没在看 → 这一轮直接不调 API (以前照样调, 说完落在聊天框里)
//       - 猫自己关了「允许说话」 → 不调
//
// 【为什么猫的「乱走」不调 AI】
//   AI 那句心里话是在宿主这边问好的 (一次后台 API)。挪窝这件事是【纯前端】的 ——
//   屋里自己挑一件能趴的家具, 或者自己走一格。不再额外烧 API。
//
// 【2026-12-12 追加: 全屋巡视 + 单独对话】
//   用户原话: 「巡视每个房间都可以去嘛，包括大花园，它最喜欢去花园，巡视按男娃标准，
//     给它全部房间家具信息，和其他人坐标」
//     「先做让渺渺能单独对话…渺渺回话就在头上出一个淡黄白相间的气泡」
//   → 移动: 用 gardenRoomHouseMap (全部房间的家具) + state.characters (所有人坐标)
//     挑下一站。五间房【等概率】—— 用户 2026-12-12: 「它想去哪间就去哪间，
//     也别给房间加权重」。所以它常常不在你这间房, 那是正常的。
//   → 对话: replyToUser() 走宠物自己的提示词 (pet-speech), 不进主聊天那条链路,
//     回复由沙盒画成【淡黄白气泡】(小人同款, 只换颜色)。
//
// 【2026-12-13 用户把整套巡视重定了 (这一版的规矩)】
//   用户原话 (试了两天之后):
//     「宠物巡视之后应该给主聊天框发一条巡视播报加宠物发言, 结果没有」
//     「宠物是自己15分钟一次」
//     「宠物巡视是瞬移, 眨眼就不见了, 根本看不到走路动画」
//     「不是说了要让宠物也和 AI男娃一样, 所愿房间家具和用户的位置都知道,
//       都能由宠物API调动吗」
//     「在小屋里问宠物能不能去哪间屋, 能不能去和家具交互, 都是不会」
//     「要求是它自己决定它去哪, 跟用户不要绑定, 自己每15分钟巡视一次,
//       自己选择去哪, 或者用户在的时候让它去哪它通过命令去」
//   → 这一版按这七条改:
//     ① 巡视【不再】被「用户没在看小屋」挡住 → 播报真的能进主聊天框
//     ② 巡视心里话【进聊天框】(noChat 去掉) + 另加一条「巡视播报」(它去哪了)
//     ③ 巡视前先【动】再【说】 → 播报说的是它刚做了什么
//     ④ 换房先【走到门口】(沙盒那边 travelPet 改了) → 看得到走路, 不是瞬移
//     ⑤ 提示词给【全屋家具 + 所有人坐标 + 自己会做什么】→ 问它能答
//     ⑥ 用户在屋里可以【命令它去哪】(规则认指令 → 走宠物 API)
//     ⑦ 宠物【不跟用户绑定】(沙盒那边 ownerEnterDoor 不再带它)
//
// 【跟主聊天框那段的关系】
//   pet-speech.js 的 patrolTick 还在, 只是没人从聊天框那边调它了 ——
//   本模块调它 (带 petId + promptExtras)。
//   「每只各自独立计时」(petSpeechLastAt:<petId>) 也还是同一套, 搬家不影响节奏。
// ============================================================

(function () {
  'use strict';

  /**
   * 「到我这儿来」的各种说法 (2026-12-26 补齐) —— 跟 modules/room-host.js 的
   * COMPANION_COME_WORDS 是同一张表 (两边要一起改, 改一边就会出现「男娃动、猫不动」)。
   *
   * 【为什么补】用户原话 (2026-12-26):
   *   「之前做了我在屋里的时候隔空喊话, 结果这次试了又喊不动了,
   *     喊宠物和AI都喊不过来, 比如我在花园喊其他房间的他们过来, 就来不了」
   *   → 老词表只认「过来 / 到我这儿 / 到我这里 / 到我身边 / 到我旁 / 回我这 / 来我」,
   *     「到这儿来 / 到这儿 / 来这儿 / 到我这边来」这些更口语的说法一个都不认
   *     → 猫【和男娃一起】失灵 (所以用户说「两个都喊不过来」)。
   *   探针 _reports/probe_shout_words.mjs 实测: 补之前这些说法两边都返回 null。
   *
   * 【顺带】把「出来 / 出去 / 离开」也认上 —— 猫以前只认「过来」,
   *   用户说「安安出来」它不动, 而男娃那边是认的 (两边不一致)。
   */
  var PET_COME_WORDS = /(过来|回来|出来|出去|离开|回我这|来我|到我(?:身边|旁边|旁)|(?:到|来)(?:我)?(?:这|那)(?:儿|里|边)|快来|来吧|来啊|来嘛|过来吧|过来啊|过来呗|过来哟|过来咯)/;

  /**
   * 「听着像在喊猫过来」的宽松检测 —— 只用来给提示, 不用来执行。
   */
  var PET_COME_HINT = /(过来|回来|出来|出去|离开|到这|来这|到我|来我|回我)/;

  // 跟 pet-speech.js 的默认值一致 (那边是 10 分钟)。
  var DEFAULT_INTERVAL_MIN = 10;

  var intervalId = null;
  var activationTimer = null;
  var running = false;
  var lastResult = null;
  /** 屋里那只宠物的名字 (角色包 roles.pet.displayName) */
  var cachedPetName = '';

  // ---------------------------------------------------------------- 配置

  function settings() {
    try {
      var st = window.state;
      return (st && st.globalSettings) || {};
    } catch (e) { return {}; }
  }

  /** 跟小屋里那个 AI 自主生活【共用一个开关】(用户 2026-12-12: 搬进小屋体系)。 */
  function enabled() {
    if (typeof window.gardenRoomAutonomyEnabled === 'function') {
      try { return !!window.gardenRoomAutonomyEnabled(); } catch (e) { /* ignore */ }
    }
    return settings().gardenRoomAutonomyEnabled !== false;
  }

  /** 猫自己的说话频率 —— 跟以前主聊天框巡视一样 (petSpeechIntervalMin)。 */
  function intervalMin() {
    var v = settings().petSpeechIntervalMin;
    return (typeof v === 'number' && v > 0) ? v : DEFAULT_INTERVAL_MIN;
  }

  /**
   * 用户在小屋里看着没有。
   *
   * ⚠️ 2026-12-13: 这个判断【不再】用来挡掉整轮巡视。
   *   以前: 用户没在看小屋 → 这一轮直接不跑 → 主聊天框永远没有猫的播报
   *   (用户原话: 「从来没看见宠物的巡视播报」) —— 根因就在这里。
   *   现在: 巡视照跑, 播报照发进主聊天框; 只有「屋里冒气泡」这一步才看它
   *   (用户不在屋里 → 冒了也没人看见 → 不冒, 话不丢, 已经进聊天框了)。
   */
  function roomVisible() {
    try {
      if (typeof window.isGardenRoomVisible === 'function') return !!window.isGardenRoomVisible();
      if (typeof window.isGardenRoomReady === 'function') return !!window.isGardenRoomReady();
    } catch (e) { /* ignore */ }
    return false;
  }

  // ---------------------------------------------------------------- 宠物身份

  /**
   * 屋里那只宠物的名字。
   *
   * 权威 = 「我的人物」设置页存的那个 (IndexedDB identity.petName);
   * 没存过才退回角色包里的 roles.pet.displayName (渺渺)。
   *
   * ⚠️ 2026-12-13: 以前只读角色包 —— 用户在上传页给宠物改了名字, 这里还叫旧名
   *   → @名字对不上 → 小屋里说的话路由不到猫。
   */
  function petName() {
    if (cachedPetName) return Promise.resolve(cachedPetName);
    return new Promise(function (resolve) {
      try {
        if (window.RoomCharacterStore && typeof window.RoomCharacterStore.getIdentity === 'function') {
          window.RoomCharacterStore.getIdentity().then(function (saved) {
            if (saved && saved.petName) {
              cachedPetName = String(saved.petName);
              resolve(cachedPetName);
              return;
            }
            loadPackPetName().then(resolve);
          }).catch(function () { loadPackPetName().then(resolve); });
          return;
        }
        loadPackPetName().then(resolve);
      } catch (e) { resolve(''); }
    });
  }

  /** 角色包里的宠物名 (渺渺) —— 兜底。 */
  function loadPackPetName() {
    return new Promise(function (resolve) {
      try {
        if (typeof window.RoomCharacterSpec !== 'object'
          || typeof window.RoomCharacterSpec.loadPack !== 'function') {
          resolve('');
          return;
        }
        window.RoomCharacterSpec.loadPack().then(function (pack) {
          var role = pack && pack.roles && pack.roles.pet;
          cachedPetName = String((role && role.displayName) || '宠物');
          resolve(cachedPetName);
        }).catch(function () { resolve(''); });
      } catch (e) { resolve(''); }
    });
  }

  /**
   * 这行还是不是「真的还是颗蛋」(蛋类 + 第 0 阶段) —— 蛋不会说话。
   * 权威判据在 pet-speech.js (rules.isEggPet), 这里借它一下。
   */
  function isEggRow(r) {
    if (!r) return true;
    try {
      if (window.PetSpeech && window.PetSpeech.rules && typeof window.PetSpeech.rules.isEggPet === 'function') {
        return !!window.PetSpeech.rules.isEggPet(r);
      }
    } catch (e) { /* ignore */ }
    return Number(r.stage || 0) <= 0 && (r.kind === 'egg' || r.kind === 'parrot');
  }

  /**
   * 屋里那只猫的「兜底身份」。
   *
   * 🔴 2026-12-14 用户原话:「我都聊了几十分钟了, 没看见一条宠物巡视和说话播报」
   *   真因之一: 宠物屋里【一只宠物都没有】(用户从没领养过) → 每一轮巡视都在
   *   「宠物屋里没有可用的宠物, 跳过」里结束 → 一条播报都没有, 而且只有一行含糊日志。
   *   ⚠️ 屋里的渺渺本来就是【角色包里的一个角色】(character-pack.json roles.pet),
   *     不依赖宠物屋 —— 所以没有宠物屋记录也该能自己溜达 + 冒个泡。
   *   → 这里合成一行最小身份顶上 (只在本机没有可用宠物时用, 不影响领养过的人)。
   */
  function fallbackPetRow(names) {
    var name = (names && names[0]) || '宠物';
    return {
      id: 'room-pet',
      name: name,
      kind: 'cat',
      stage: 2,
      satiety: 70,
      canSpeak: true,
      canChatInsert: true,
      isRoomFallback: true,      // 标记: 这不是宠物屋里的真记录
      traits: { attachment: 80, energy: 40, curiosity: 60, sociability: 70, calm: 50, sensitivity: 55 },
      appearance: { beastSpecies: '猫' },
    };
  }

  /**
   * 找到「屋里的那只猫」在宠物屋里的那行记录。
   *
   * 优先按名字对 (屋里的角色包写的是「渺渺」); 对不上 (用户改过名字) 就用桌宠那只;
   * 都没有就取第一只。
   *
   * ⚠️ 2026-12-14: 还是颗蛋的不算 (蛋不会说话) —— 宠物屋里一只都没有时,
   *   合成一行兜底身份 (fallbackPetRow) 顶上: 屋里的渺渺本来就是角色包里的一个角色,
   *   不该因为宠物屋里没领养过就整轮跳过 (用户原话:「没看见一条宠物巡视和说话播报」)。
   */
  function resolvePetRow() {
    return new Promise(function (resolve) {
      try {
        if (!window.PetNest || typeof window.PetNest.listPets !== 'function') {
          resolve(null);
          return;
        }
        Promise.all([window.PetNest.listPets(), petName(), loadPackPetName()]).then(function (out) {
          var rows = out[0] || [];
          // 🔴 2026-12-13: 用户在上传页给宠物改了名字 → 屋里显示的是新名,
          //   但宠物屋那条记录的名字还是旧的 —— 两个名字都拿来对, 别对不上就乱认。
          var names = [out[1] || '', out[2] || ''].filter(Boolean);
          var byName = null;
          for (var i = 0; i < rows.length; i++) {
            var rowName = String((rows[i] && rows[i].name) || '');
            if (rowName && names.indexOf(rowName) >= 0 && !isEggRow(rows[i])) { byName = rows[i]; break; }
          }
          if (byName) { resolve(byName); return; }
          try {
            if (typeof window.PetNest.isDesktopPet === 'function') {
              for (var j = 0; j < rows.length; j++) {
                if (window.PetNest.isDesktopPet(rows[j].id) && !isEggRow(rows[j])) { resolve(rows[j]); return; }
              }
            }
          } catch (e) { /* ignore */ }
          // 2026-12-14: 只认「能说话」的那只 (还是颗蛋的不算)。
          //   屋里那只猫本来就是角色, 不该因为宠物屋里没领养过就整轮跳过。
          var usable = rows.filter(function (r) { return !isEggRow(r); });
          if (usable.length) { resolve(usable[0]); return; }
          console.log('[花园小屋·猫] 宠物屋里没有能用的宠物 → 这一轮用屋里那只('
            + (names[0] || '宠物') + ')顶上');
          resolve(fallbackPetRow(names));
        }).catch(function () { resolve(null); });
      } catch (e) { resolve(null); }
    });
  }

  // ---------------------------------------------------------------- 全屋信息

  /**
   * 猫会做的动作 —— 只列它【真有贴图】的那几个。
   *
   * 2026-12-12 用户指正: 「渺渺是抬手打招呼，笑，吃饭，睡觉，趴地上」
   *   旧版这里写着 read / work —— 那是我按六格图猜的标签, 全猜错了。
   *   逐张看图之后的真实对应: sit.png=抬手打招呼 / sit_floor.png=笑 /
   *   rest.png=趴地上 / sleep.png=睡觉 / read.png=吃饭 / work-0.png=打招呼变体 /
   *   work-1.png=笑变体。
   *   猫不会看书工作, 所以 read / work 这两个【动作名】从会做的清单里删掉了
   *   (角色包里也删了)。它现在只会: 坐(笑) / 坐地(笑) / 趴地上 / 睡觉。
   */
  var PET_POSES = { sit: 1, sit_floor: 1, rest: 1, sleep: 1 };
  /**
   * 猫不做的动作。
   *
   * 🔴 2026-12-14 用户原话:「反正它很小一坨, 宠物什么动作都正常」
   *   → 以前这里挡了 6 个动作 (搓泡泡/泡澡/坐吧台/看书/工作/开关电视),
   *     现在猫都能上 (姿势不够就用它自己的动作图顶上, 见 RoomScene 的 fallbackActionDefinition)。
   *   → 只剩吧凳 —— 用户原话「好像只有吧凳放不下它, 吧凳就算了」。
   */
  var PET_NO_POSES = { sit_bar: 1 };

  /** 巡视会去的房间 (用户 2026-12-12: 「它想去哪间就去哪间，也别给房间加权重」)。 */
  var ROOMS = ['home', 'bedroom', 'study', 'bathroom', 'garden'];

  function currentSceneId(state) {
    return (state && state.scene && state.scene.id) || '';
  }

  /** 从全屋清单里挑「猫能待的地方」—— 用【全部房间的家具】。 */
  function petSpots(houseMap) {
    var spots = [];
    (houseMap || []).forEach(function (room) {
      var roomId = room && room.roomId;
      if (!roomId) return;
      (room.furniture || []).forEach(function (f) {
        // 2026-12-14: 宠物能待的交互 = 它自己的槽位 (petInteractions);
        //   没写就退回家具自己的交互。宠物现在【每件家具】都能待。
        // ⚠ 不能写 `f.petInteractions || f.interactions` —— 空数组是 truthy!
        //   那样「猫没有槽位」的家具 (吧凳) 会拿到 [], 而「有槽位但这次没报上来」的
        //   老家具 (宠物角/卧室地毯/影院沙发) 也拿不到回退 → 猫巡视不到它们。
        //   正确: petInteractions 是数组就以它为准 (空 = 猫不待这儿),
        //   不是数组 (老数据没这个字段) 才回退到家具自己的交互。
        var acts = Array.isArray(f && f.petInteractions)
          ? f.petInteractions
          : ((f && f.interactions) || []);
        for (var i = 0; i < acts.length; i++) {
          var act = acts[i];
          if (PET_NO_POSES[act]) continue;
          spots.push({ roomId: roomId, furnitureId: f.id, interaction: act, label: f.label || f.id });
          break;   // 一件家具挑一个猫能做的动作就够
        }
      });
    });
    return spots;
  }

  /**
   * 挑下一站。
   *
   * 规则 (2026-12-12 用户): 「它想去哪间就去哪间，也别给房间加权重」
   *   → 五间房【等概率】, 没有偏好、没有"留在你这间"的偏置。
   *   → 挑中哪间就去哪间; 到了之后由 wanderPet() 在【那间房】里找猫能待的家具
   *     (槽位是不是给猫的, 只有那间房加载出来才知道, 这里不猜)。
   *
   * ⚠️ 这么做的直接后果: 它在你这间房的概率就是 1/5 —— 你会经常看不见它。
   *   这是用户明确要的 (它自己想去哪就去哪), 不是 bug。
   */
  function pickNextStop(state, houseMap) {
    var rooms = ROOMS.slice();
    // 有全屋清单就按真实房间来 (万一以后加/减房间)
    if (houseMap && houseMap.length) {
      var live = [];
      for (var i = 0; i < houseMap.length; i += 1) {
        if (houseMap[i] && houseMap[i].roomId) live.push(houseMap[i].roomId);
      }
      if (live.length) rooms = live;
    }
    if (!rooms.length) return null;
    var roomId = rooms[Math.floor(Math.random() * rooms.length)];
    return { roomId: roomId, furnitureId: '', interaction: '' };
  }

  /** 从状态里挑出宠物那条。 */
  function pickPet(state) {
    var chars = (state && state.characters) || [];
    for (var i = 0; i < chars.length; i += 1) {
      if (chars[i] && chars[i].id === 'pet') return chars[i];
    }
    return null;
  }

  /**
   * 蘑菇小镇的地点清单 (读 room-host 那一份)。
   *
   * 2026-12-29: 改读 `gardenRoomTownPlaces()` —— 它【小镇报的优先、静态表兜底】。
   *   以前读 gardenRoomTownStatus() (小镇缓存的 state), 小镇没被打开过时它是 null
   *   → 猫完全不认得镇上的地点 (用户原话「发现不知道怎么去」)。
   *   跟男娃共用同一份表, 两边不能各写一套。
   */
  function townPlaceList() {
    try {
      if (typeof window.gardenRoomTownPlaces === 'function') {
        var list = window.gardenRoomTownPlaces();
        return Array.isArray(list) ? list.filter(function (p) { return p && p.id; }) : [];
      }
      if (typeof window.gardenRoomTownStatus !== 'function') return [];
      var st = window.gardenRoomTownStatus();
      return (st && Array.isArray(st.places)) ? st.places.filter(function (p) {
        return p && p.id;
      }) : [];
    } catch (e) { return []; }
  }

  /**
   * 给猫的提示词用的一段「屋里现在什么样」。
   *
   * 【用户 2026-12-13 原话】
   *   「不是说了要让宠物也和 AI男娃一样, 所愿房间家具和用户的位置都知道, 都能由宠物API调动吗」
   *   「在小屋里问宠物能不能去哪间屋, 能不能去和家具交互, 都是不会, 呆呆的站在客厅里一动不能动」
   * → 以前这里只给两行 (它在哪间房 / 在干什么) → 猫根本不知道还有别的房间、
   *   不知道有家具、也不知道你在哪 → 问什么都答不上来, 只能呆呆站着。
   * → 现在给全量, 跟男娃那份 (room-host.js 的 buildSceneContext) 一个级别:
   *   自己 + 所有人坐标 + 全屋房间和每间房能用的东西 + 自己会做的动作 + 听指令。
   *
   * @param {object} state    屋里状态 (state.characters = 所有人坐标)
   * @param {Array}  houseMap 全屋清单 (每间房 + 那间房能交互的家具)
   */
  function petRoomContext(state, houseMap) {
    var lines = [];
    var pet = pickPet(state);
    var sceneRoom = currentSceneId(state);
    var myRoom = (pet && pet.current_room) || sceneRoom || '';
    // 2026-12-29: 猫自己在不在镇上, 要看【它自己的 current_room】, 不能看「小镇开着没」。
    //   (跟男娃那边同一个道理 —— 两边不能各写一套, 见 memory 的老规矩。)
    var selfInTown = !!(pet && pet.current_room === 'mushroomTown');
    if (!selfInTown) {
      try {
        if (typeof window.gardenRoomZoneOf === 'function') {
          selfInTown = window.gardenRoomZoneOf('pet') === 'town';
        }
      } catch (e) { /* ignore */ }
    }
    var townText = '';
    try {
      if (typeof window.gardenRoomTownText === 'function') {
        townText = window.gardenRoomTownText('pet', selfInTown) || '';
      }
    } catch (e) { townText = ''; }

    // ① 自己
    if (selfInTown) {
      lines.push('- 你现在人**在蘑菇小镇**（从花园的花拱门出去的那个露天小镇），不在屋子里。');
    } else {
      lines.push('- 你现在在**' + (ROOM_LABEL[myRoom] || myRoom || '屋里') + '**。');
    }
    if (pet && pet.active_furniture_id) {
      lines.push('- 你正待在「' + pet.active_furniture_id + '」上'
        + (pet.interaction ? '（' + pet.interaction + '）' : '') + '。');
    } else if (pet && pet.activity && pet.activity !== 'idle') {
      lines.push('- 你现在在' + (pet.activity || '') + '。');
    } else {
      lines.push('- 你现在没在做什么，就在屋里待着。');
    }

    // ①.5 蘑菇小镇 (2026-12-28) —— 地点清单 + 谁在镇上哪 + 「家里人让你去哪个地点你就过去」
    //   放在②前面: 人不在屋里, 这段才是「此刻在哪」的正经答案。
    if (townText) lines.push(townText);

    // ② 屋里还有谁 + 在哪 (用户要「用户的位置都知道」)
    //   2026-12-17: 用户不在小屋里时【不报他的坐标】——
    //     退出小屋只是把 iframe 藏起来, 沙盒里的小人还停在原地 →
    //     不管的话猫会一直以为主人在客厅, 跑去找他 (跟男娃那份同一个毛病)。
    var userInRoom = roomVisible();
    var chars = (state && state.characters) || [];
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!c || !c.id || c.id === 'pet') continue;
      var who = c.display_name || (c.id === 'owner' ? '家里人' : '屋里的另一个人');
      if (c.id === 'owner' && !userInRoom) {
        lines.push('- 「' + who + '」这会儿不在屋里（在 330 的聊天框里跟你们说话）。');
        continue;
      }
      var room = ROOM_LABEL[c.current_room] || c.current_room || '不知道在哪';
      var pos = c.position;
      lines.push('- 「' + who + '」现在在**' + room + '**'
        + (pos && pos.x != null ? '，格子 (x=' + pos.x + ', y=' + pos.y + ')' : '') + '。');
    }

    // ③ 全屋房间 + 每间房能用的东西
    if (houseMap && houseMap.length) {
      lines.push('');
      lines.push('- 这间屋子一共有这些房间（哪间你都能去）:');
      for (var r = 0; r < houseMap.length; r++) {
        var rm = houseMap[r];
        var items = rm.furniture || [];
        var names = [];
        for (var f = 0; f < items.length; f++) {
          var it = items[f];
          var acts = (it.interactions && it.interactions.length) ? it.interactions.join(' / ') : '';
          names.push(it.label + (acts ? '（可以：' + acts + '）' : ''));
        }
        lines.push('  · ' + (ROOM_LABEL[rm.roomId] || rm.roomId)
          + (rm.roomId === myRoom ? '（你现在就在这儿）' : '')
          + '：' + (names.length ? names.join('、') : '空的，没有能用的东西'));
      }
    }

    // ④ 你会做的事 (别让它说自己会干、实际不会干的事)
    lines.push('');
    lines.push('- 你会做的事就这么几样: '
      + Object.keys(PET_POSES).map(function (k) { return PET_POSE_LABELS[k] || k; }).join('、')
      + '。别的 (看书 / 工作 / 泡澡 / 搓泡泡 / 坐吧台) 你都不会。');

    // ⑤ 听指令 (用户要「用户在的时候让它去哪它通过命令去」)
    lines.push('- 家里人跟你说话的时候, 让你去哪儿你就去哪儿 —— 你能自己走过去, 也能趴到东西上。');

    // ⚠️ 2026-12-23 删掉了原来这句:
    //      「- 回话的时候说清楚: 你现在在哪、能去哪儿、能跟什么东西互动。」
    //    用户原话:「它明明刚转移到一个地方, 必然要问一句我能去,,,(别的地点)吗?
    //             让它换地方是换地方, 但说什么别规定, 想说什么说什么」
    //    → 那是一句【每轮都在的硬命令】, 模型每轮都被要求汇报"能去哪儿",
    //      加上上面 ③ 已经把全屋房间列给它了 → 必然产出"我能去书房吗/我也想去看"。
    //    → 现在只保留「信息在它脑子里」(②③④ 全都在), 不再命令它说出来。
    //      家里人真问它, 它照样答得出。

    return lines.join('\n');
  }

  /** 猫会做的动作 → 人话 (给提示词用)。 */
  var PET_POSE_LABELS = {
    sit: '坐着（抬手打招呼）', sit_floor: '坐在地上笑', rest: '趴着', sleep: '睡觉',
  };

  var ROOM_LABEL = {
    home: '客厅', bedroom: '卧室', study: '书房', bathroom: '浴室', garden: '花园',
  };

  // ---------------------------------------------------------------- 用户命令

  /** 房间关键词 → 房间 id (用户说的中文 → 屋里的房间)。 */
  var ROOM_WORDS = [
    { id: 'garden', words: ['花园', '院子', '外面'] },
    { id: 'bedroom', words: ['卧室'] },
    { id: 'study', words: ['书房'] },
    { id: 'bathroom', words: ['浴室', '卫生间', '厕所'] },
    { id: 'home', words: ['客厅', '大厅'] },
  ];

  /** 「让它过去」的动词。 */
  var GO_WORDS = /(去|到|回|过来|过去|走进|溜|跑|钻|待在|窝在|上)/;
  /** 「跟东西互动」的动词。 */
  // 🔴 2026-12-14 用户原话:「让它上眼前的沙发，浴缸，它进不去」
  //   → 以前这张表里【没有「上」】→「上浴缸」「上沙发」压根不被当成互动指令 →
  //     parsePetCommand 直接返回 null → 猫压根没收到命令 (看着就像「它进不去」)。
  var ACT_WORDS = /(坐|趴|躺|睡|窝|蹭|玩|待|歇|上|爬|攀|钻|跳|靠|缩|到|去|回|搓|擦|刷|冲|洗|泡泡|澡)/;

  /**
   * 口语动作 → 猫能做的那个交互 (interaction)。
   *
   * 🔴 2026-12-14 用户原话:「我不是说上浴缸, 我是对它说让它去浴缸里泡泡,
   *   或者叫它去洗澡澡这样的」
   *   → 「去洗澡澡」这种嘴里【一个家具名都没有】, 光按家具名匹配永远认不出来。
   *   → 所以加一层「按意思认」: 洗澡 = 泡澡(bathe) / 搓 = 搓泡泡(scrub) /
   *     睡觉 = sleep / 歇躺 = rest / 坐靠 = sit, 再去全屋家具里找能做这动作的那件。
   *   ⚠ 顺序: 意图表【不能】盖过家具名 —— 「去浴缸里泡泡」认的是【浴缸】, 不是「随便一个能泡澡的」。
   */
  var INTENT_ACTIONS = [
    // ⚠ 顺序有讲究: 「搓搓泡泡」该去【浴室地垫】(scrub), 不是浴缸 (bathe);
    //   所以带「搓/擦」的排前面, 「泡泡/洗澡」这种排后面。
    { act: 'scrub', re: /(搓|搓搓|擦擦|刷刷|洗刷刷)/ },
    { act: 'bathe', re: /(泡泡|泡个?澡|洗澡|洗个?澡|冲个?澡|沐浴|洗香香)/ },
    { act: 'sleep', re: /(睡|睡觉|睡一觉|睡会|呼呼|困了)/ },
    { act: 'rest', re: /(歇|歇会|歇一歇|躺躺|躺平|趴会儿|趴着)/ },
    { act: 'sit', re: /(坐坐|坐下|靠靠|靠着)/ },
  ];

  /**
   * 看用户这句话里有没有「让它去哪 / 跟什么互动」。
   *
   * 【用户 2026-12-13 原话】
   *   「或者用户在的时候让它去哪它通过命令去」
   *   「在小屋里问宠物能不能去哪间屋, 能不能去和家具交互, 都是不会」
   * → 不靠模型自由发挥 (猫的提示词里写死了「只说你自己的一句话」, 指望它输出
   *   结构化指令是不行的) —— 这里用规则直接认, 认出来了就走宠物 API 调它。
   *
   * @returns {object|null} { kind:'travel'|'wander', roomId?, furnitureId?, interaction?, label }
   */

  /**
   * 这句话像是在喊猫过来, 但规则没认出来 (2026-12-26) —— 给宿主决定要不要提示。
   *
   * 【为什么要这个】以前是完全没反应: 用户喊了, 猫不动, 也没任何提示
   *   → 分不清是【功能坏了】还是【我这句没说对】。
   */
  function shoutUnrecognized(text) {
    var body = String(text == null ? '' : text);
    if (!body) return false;
    if (PET_COME_WORDS.test(body)) return false;   // 认出来了 → 不用提示
    return PET_COME_HINT.test(body);
  }

  function parsePetCommand(text, state, houseMap) {
    var body = String(text == null ? '' : text);
    if (!body) return null;

    // ⓪ 「去占卜屋 / 去糖果屋」→ 在小镇里走过去 (2026-12-28)
    //
    //   用户原话:「让AI男娃和宠物都知道这些地点」—— 猫也得认得镇上的地名。
    //   词表跟男娃共用一份 (room-host 的 gardenRoomMatchTownPlace), 两边的叫法不能各写一套;
    //   镇子关着时它回 null, 这里就自然落到下面老逻辑。
    try {
      if (typeof window.gardenRoomMatchTownPlace === 'function') {
        var townHit = window.gardenRoomMatchTownPlace(body);
        if (townHit && /(去|到|回|过来|过去|走进|出来|出去|溜|跑|钻)/.test(body)) {
          return { kind: 'movePlace', placeId: townHit.id, name: townHit.name, label: '去' + townHit.name };
        }
      }
    } catch (e) { /* 认不出就当没有, 走老逻辑 */ }

    // ⓪.5 「过来 / 到这儿来」→ 走到用户身边 (2026-12-28)
    //   2D 那条 petTravel(主人的房间) 在镇上没反应 (小镇回 single_space),
    //   所以镇上直接发 move(character owner) —— 用户看得见它走过来。
    //
    //   🔴 2026-12-29: 判定条件从「小镇开着」改成「【猫自己在镇上】」——
    //   小镇现在是常驻后台的, 「开着」不等于「猫在那儿」。
    //   老条件下: 用户在客厅喊猫, 猫明明在客厅, 命令却被派到镇上 → 猫不动
    //   (用户原话「我在客厅喊, 会投到小镇上?」)。
    //
    //   🔴 2026-12-29 (第二轮): 还要认【用户在镇上、猫在屋里】这种情况 ——
    //   用户原话「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?
    //     我自己一个人点蘑菇小镇, 他们也不在」
    //   老条件下这里落到下面 ① → 发出 petTravel(state.scene.id = 花园)
    //   → 猫被送到 2D 花园, 可用户正看着小镇 → 等于没来。
    //   → 现在只要【用户正面对着小镇】, 「过来」就走 moveOwner,
    //     由 runPetCommand 先跨区把猫搬进镇 (跟男娃同一条路)。
    try {
      var petInTown = !!(state && state.characters
        && state.characters.some(function (c) { return c && c.id === 'pet' && c.current_room === 'mushroomTown'; }));
      if (!petInTown && typeof window.gardenRoomZoneOf === 'function') {
        petInTown = window.gardenRoomZoneOf('pet') === 'town';
      }
      var userFacingTown = false;
      try {
        if (typeof window.gardenRoomUserInTown === 'function') {
          userFacingTown = !!window.gardenRoomUserInTown();
        }
      } catch (e2) { userFacingTown = false; }
      if ((petInTown || userFacingTown) && PET_COME_WORDS.test(body)) {
        return { kind: 'moveOwner', label: '到你那儿' };
      }
    } catch (e) { /* 认不出就当没有 */ }

    // ① 「到我这儿 / 过来」→ 走到用户身边
    //
    // 🔴 2026-12-14 用户原话:「让它到我这里来, 就不行它就没动」
    //   → 以前这里一律发 petTravel(主人的房间) —— 宠物跟主人在【同一间房】时,
    //     travelPet 直接 return {moved:false} → 它压根不动 (用户看到的就是「没动」)。
    //   → 现在分两种: 同一间房 → 走过来 (come); 不同间房 → 先过去, 再走过来。
    if (PET_COME_WORDS.test(body)) {
      var owner = null;
      var petNow = null;
      var chars = (state && state.characters) || [];
      for (var i = 0; i < chars.length; i++) {
        if (!chars[i]) continue;
        if (chars[i].id === 'owner') owner = chars[i];
        if (chars[i].id === 'pet') petNow = chars[i];
      }
      // 目标房间 = 【用户当前视野的那间房】(state.scene.id) 优先 ——
      //   owner.current_room 是权威记录, 它只在 applyState 时才更新,
      //   会短暂落后于用户视野 (captureLivePositions 只在 applyState 里跑) →
      //   落后时猫会被送到隔壁房间, 用户看着就是「喊它过来它不来」。
      //   (跟男娃那边同一个改法, 2026-12-28)
      var ownerRoom = '';
      try {
        ownerRoom = (state && state.scene && state.scene.id) ? String(state.scene.id) : '';
      } catch (e) { ownerRoom = ''; }
      if (!ownerRoom && owner) ownerRoom = owner.current_room || '';
      if (ownerRoom) {
        var petRoom = (petNow && petNow.current_room) || '';
        var sameRoom = !petRoom || petRoom === ownerRoom;
        return {
          kind: sameRoom ? 'come' : 'travel',
          roomId: ownerRoom,
          label: '到你那儿',
        };
      }
    }

    // ② 「上浴缸 / 趴到床上 / 去沙发上」→ 跟那件家具互动
    //
    // 🔴 2026-12-14 用户原话:「让我它上眼前的沙发，浴缸，它进不去」
    //   → 根因: 这段以前排在【去房间】后面, 而且只认「坐/趴/躺/睡」那几个动词
    //     (没有「上」) → 「上浴缸」返回 null → 猫压根没收到命令。
    //
    // 【为什么排在房间前面】
    //   「去浴室的浴缸上」应该理解成「上浴缸」, 不是「去浴室」——
    //   家具名比房间名具体, 认到了家具就按家具算。
    //   「去浴室」认不到任何家具名 → 自然落到下面的房间分支。
    //
    // 【为什么按最长 label 挑】
    //   书房的「影院沙发」里也含「沙发」—— 只按出现顺序找的话,
    //   「上影院沙发」会先撞上客厅的「沙发」。
    if (ACT_WORDS.test(body)) {
      var rooms = houseMap || [];
      var best = null;
      for (var rm = 0; rm < rooms.length; rm++) {
        var list = rooms[rm].furniture || [];
        for (var f = 0; f < list.length; f++) {
          var item = list[f];
          if (!item || !item.label) continue;
          if (body.indexOf(item.label) < 0) continue;
          if (!best || item.label.length > best.label.length) {
            best = { item: item, roomId: rooms[rm].roomId, label: item.label };
          }
        }
      }
      if (best) {
        // 2026-12-14: 用【宠物自己的】交互 (petInteractions) —— 家具自己的交互列表
        //   里有些是猫做不了的 (泡澡/搓泡泡), 现在猫有自己那份。
        // ⚠ 同 petSpots: 空数组是 truthy, 不能用 `||` 回退。
        var acts = Array.isArray(best.item.petInteractions)
          ? best.item.petInteractions
          : (best.item.interactions || []);
        var petAct = '';
        for (var a = 0; a < acts.length; a++) {
          if (!PET_NO_POSES[acts[a]]) { petAct = acts[a]; break; }
        }
        // 猫在这件家具上没有能做的动作 (吧凳) → 不认这件, 落到房间分支
        if (petAct) {
          return {
            kind: 'wander',
            furnitureId: best.item.id,
            interaction: petAct,
            roomId: best.roomId,
            label: '在' + best.label + '上',
          };
        }
      }

      // 【按意思认】—— 嘴里没有家具名的时候走这条 (用户 2026-12-14:
      //   「叫它去洗澡澡」)。先看这句话想让它干嘛, 再去全屋找能做这动作的那件家具。
      var intent = null;
      for (var ii = 0; ii < INTENT_ACTIONS.length; ii++) {
        if (INTENT_ACTIONS[ii].re.test(body)) { intent = INTENT_ACTIONS[ii]; break; }
      }
      if (intent) {
        var picks = [];
        for (var rm2 = 0; rm2 < rooms.length; rm2++) {
          var list2 = rooms[rm2].furniture || [];
          for (var f2 = 0; f2 < list2.length; f2++) {
            var it2 = list2[f2];
            if (!it2 || !it2.label) continue;
            var acts2 = Array.isArray(it2.petInteractions)
              ? it2.petInteractions
              : (it2.interactions || []);
            if (acts2.indexOf(intent.act) < 0) continue;
            picks.push({ item: it2, roomId: rooms[rm2].roomId, label: it2.label, interaction: intent.act });
          }
        }
        if (picks.length) {
          // 用户正待的那间房优先 (「让它坐下」→ 就近的那张沙发, 别跨屋)
          var pick2 = picks[0];
          var sceneRoom = '';
          try {
            var cs0 = (state && state.characters) || [];
            for (var c0 = 0; c0 < cs0.length; c0++) {
              if (cs0[c0] && cs0[c0].id === 'owner') { sceneRoom = cs0[c0].current_room || ''; break; }
            }
          } catch (e) { sceneRoom = ''; }
          if (sceneRoom) {
            for (var pk = 0; pk < picks.length; pk++) {
              if (picks[pk].roomId === sceneRoom) { pick2 = picks[pk]; break; }
            }
          }
          return {
            kind: 'wander',
            furnitureId: pick2.item.id,
            interaction: pick2.interaction,
            roomId: pick2.roomId,
            label: '在' + pick2.label + '上',
          };
        }
      }
    }

    // ③ 「去花园 / 到书房 / 【来客厅】」→ 去那间房
    //
    //   🔴 2026-12-28 跟男娃那边同步: 方向动词必须【贴着房名】才算命令 ——
    //     老逻辑是「整句里只要有任意方向动词 + 提到某间房」:
    //       · 「来客厅」认不出来 (动词表里没有「来」) → 用户喊了等于没喊;
    //       · 「它在客厅待着」会被当成「去客厅」→ 乱把它赶走。
    //     roomHasGoVerb 跟男娃那边共用一份 (room-host 暴露出来的), 两边不能各写一套。
    for (var r = 0; r < ROOM_WORDS.length; r++) {
      var entry = ROOM_WORDS[r];
      var hitWord = '';
      var hitIndex = -1;
      for (var w = 0; w < entry.words.length; w++) {
        var wi = body.indexOf(entry.words[w]);
        if (wi >= 0) { hitWord = entry.words[w]; hitIndex = wi; break; }
      }
      if (!hitWord) continue;
      var hasGo = false;
      try {
        hasGo = (typeof window.gardenRoomRoomHasGoVerb === 'function')
          ? !!window.gardenRoomRoomHasGoVerb(body, hitIndex, hitWord)
          : GO_WORDS.test(body);
      } catch (e) { hasGo = GO_WORDS.test(body); }
      if (hasGo) {
        return {
          kind: 'travel',
          roomId: entry.id,
          label: '去' + (ROOM_LABEL[entry.id] || entry.id),
        };
      }
    }


    return null;
  }

  /**
   * 执行用户给猫的命令 (走宠物 API —— 跟男娃那套 room_action 是两条路)。
   *
   * @param {object} cmd parsePetCommand 的结果
   * @returns {Promise<object|null>} 执行结果
   */
  /** 2026-12-31: 猫在镇上、命令是屋里的 (过来 / 去某间房 / 去玩) → 先跨区带回目标房间。 */
  async function bringPetBackToHouse(targetRoomId) {
    var z = '';
    try {
      if (typeof window.gardenRoomZoneOf === 'function') z = window.gardenRoomZoneOf('pet');
    } catch (e) { z = ''; }
    if (z !== 'town') return true;
    if (!targetRoomId || typeof window.gardenRoomTravelAcrossZones !== 'function') return false;
    try {
      var r = await window.gardenRoomTravelAcrossZones('pet', targetRoomId);
      if (!r || !r.ok) {
        console.warn('[花园小屋·猫] 没能从镇上回屋:', JSON.stringify(r));
        return false;
      }
      await new Promise(function (res) { setTimeout(res, 800); });
      return true;
    } catch (e) { return false; }
  }

  async function runPetCommand(cmd) {
    if (!cmd) return null;
    try {
      // ---- 小镇: 走到用户身边 (2026-12-28) ----
      //
      //   🔴 2026-12-29 (第二轮): 猫还在屋里时【先跨区搬进镇】再走。
      //   不搬的话: 命令投给小镇, 小镇判「这个角色不在镇上」→ 猫一动不动 (还是静默的)。
      //   用户原话:「我自己一个人点蘑菇小镇, 他们也不在」
      if (cmd.kind === 'moveOwner') {
        var petZone = '';
        try {
          if (typeof window.gardenRoomZoneOf === 'function') petZone = window.gardenRoomZoneOf('pet');
        } catch (e0) { petZone = ''; }
        // 2026-12-31: 猫在镇上、用户人在屋里喊「过来」→ 先带回屋里 (用户当前这间房), 再走到主人身边
        var userInTownNow = false;
        try {
          if (typeof window.gardenRoomUserInTown === 'function') userInTownNow = !!window.gardenRoomUserInTown();
        } catch (eU) { userInTownNow = false; }
        if (petZone === 'town' && !userInTownNow && typeof window.gardenRoomTravelAcrossZones === 'function') {
          var curRoom0 = '';
          try {
            var stU = await fetchState();
            curRoom0 = (stU && stU.scene && stU.scene.id) || '';
          } catch (eS) { curRoom0 = ''; }
          if (curRoom0) {
            var backT = await window.gardenRoomTravelAcrossZones('pet', curRoom0);
            if (backT && backT.ok) {
              await new Promise(function (r) { setTimeout(r, 800); });
              var cBack = await window.gardenRoomRequest({ kind: 'petCome' }, 25000);
              console.log('[花园小屋·猫] 把它从镇上带回屋里:', JSON.stringify(backT), '→', JSON.stringify(cBack));
              return cBack;
            }
          }
        }
        if (petZone && petZone !== 'town' && typeof window.gardenRoomTravelAcrossZones === 'function') {
          var petCrossed = await window.gardenRoomTravelAcrossZones('pet', 'mushroomTown');
          console.log('[花园小屋·猫] 它从屋里走进小镇:', JSON.stringify(petCrossed));
          if (!petCrossed || !petCrossed.ok) {
            console.warn('[花园小屋·猫] 它没能走进小镇:', JSON.stringify(petCrossed));
            return petCrossed || { ok: false, error: 'cross_to_town_failed' };
          }
        }
        var mo = await window.gardenRoomRequest({
          kind: 'move',
          who: 'pet',
          target: { kind: 'character', character_id: 'owner' },
        }, 25000);
        console.log('[花园小屋·猫] 用户让它到你那儿:', JSON.stringify(mo));
        return mo;
      }
      // ---- 小镇: 走到某个地点门口 (2026-12-28) ----
      //   move 在白名单里 → room-host 会转给小镇; who:'pet' 让它走猫那只小人。
      if (cmd.kind === 'movePlace' && cmd.placeId) {
        // 同样: 还在屋里就先搬进镇 (跟男娃那条 move+placeId 一个道理)
        var mpZone = '';
        try {
          if (typeof window.gardenRoomZoneOf === 'function') mpZone = window.gardenRoomZoneOf('pet');
        } catch (e3) { mpZone = ''; }
        if (mpZone && mpZone !== 'town' && typeof window.gardenRoomTravelAcrossZones === 'function') {
          var mpCrossed = await window.gardenRoomTravelAcrossZones('pet', 'mushroomTown');
          if (!mpCrossed || !mpCrossed.ok) {
            console.warn('[花园小屋·猫] 它没能走进小镇:', JSON.stringify(mpCrossed));
            return mpCrossed || { ok: false, error: 'cross_to_town_failed' };
          }
        }
        var mp = await window.gardenRoomRequest({
          kind: 'move',
          who: 'pet',
          target: { kind: 'place', place_id: cmd.placeId },
        }, 25000);
        console.log('[花园小屋·猫] 用户让它' + (cmd.label || '去镇上') + ':', JSON.stringify(mp));
        return mp;
      }
      if (cmd.kind === 'come') {
        var comeRoom = cmd.roomId || '';
        if (!comeRoom) {
          try {
            var stC = await fetchState();
            comeRoom = (stC && stC.scene && stC.scene.id) || '';
          } catch (eC) { comeRoom = ''; }
        }
        if (!(await bringPetBackToHouse(comeRoom)) && comeRoom) return { ok: false, error: 'cross_to_house_failed' };
        // 先确保跟主人在同一间房 (不在就先过去), 再真的走到主人身边
        var t0 = await window.gardenRoomRequest({ kind: 'petTravel', roomId: cmd.roomId }, 25000);
        await new Promise(function (r) { setTimeout(r, 800); });
        var c0 = await window.gardenRoomRequest({ kind: 'petCome' }, 25000);
        console.log('[花园小屋·猫] 用户让它' + (cmd.label || '到你那儿') + ':',
          JSON.stringify(t0), '→', JSON.stringify(c0));
        return c0;
      }
      if (cmd.kind === 'travel' && cmd.roomId) {
        if (!(await bringPetBackToHouse(cmd.roomId))) return { ok: false, error: 'cross_to_house_failed' };
        var r = await window.gardenRoomRequest({ kind: 'petTravel', roomId: cmd.roomId }, 25000);
        console.log('[花园小屋·猫] 用户让它' + (cmd.label || '去别处') + ':', JSON.stringify(r));
        return r;
      }
      if (cmd.kind === 'wander' && cmd.furnitureId) {
        // 猫得【就在那间房】才上得了家具 (小屋一次只装一间房)。
        //   不同房 → 先把它送过去, 再由它自己在那边安顿
        //   (用户 2026-12-14:「它要不在我眼皮子底下, 我管它上不上家具」
        //    → 同房才是要保证的; 不同房也别一声不吭)。
        var petRoomNow = '';
        try {
          var stNow = await window.gardenRoomRequest({ kind: 'state' }, 8000);
          var csNow = (stNow && stNow.ok && stNow.state.characters) || [];
          for (var ci = 0; ci < csNow.length; ci++) {
            if (csNow[ci] && csNow[ci].id === 'pet') {
              petRoomNow = csNow[ci].current_room || '';
              break;
            }
          }
        } catch (e) { petRoomNow = ''; }
        if (cmd.roomId && petRoomNow && petRoomNow !== cmd.roomId) {
          var tv = null;
          if (petRoomNow === 'mushroomTown' && typeof window.gardenRoomTravelAcrossZones === 'function') {
            // 2026-12-31: 它在镇上 → 跨区回屋, 别发 2D 的 petTravel (会静默失败)
            tv = await window.gardenRoomTravelAcrossZones('pet', cmd.roomId);
            if (!tv || !tv.ok) return { ok: false, error: 'cross_to_house_failed' };
            await new Promise(function (res) { setTimeout(res, 800); });
          } else {
            tv = await window.gardenRoomRequest({ kind: 'petTravel', roomId: cmd.roomId }, 25000);
          }
          console.log('[花园小屋·猫] 用户让它' + (cmd.label || '去玩') + ': 它先去' + (cmd.roomId || '') + ', ' + JSON.stringify(tv));
          return { ok: true, action: 'travel', roomId: cmd.roomId, furnitureId: cmd.furnitureId };
        }
        var w = await window.gardenRoomRequest({
          kind: 'petWander',
          furnitureId: cmd.furnitureId,
          interaction: cmd.interaction || '',
        }, 25000);
        console.log('[花园小屋·猫] 用户让它' + (cmd.label || '去玩') + ':', JSON.stringify(w));
        return w;
      }
    } catch (e) {
      console.warn('[花园小屋·猫] 命令没执行成:', (e && e.message) || e);
    }
    return null;
  }

  // ---------------------------------------------------------------- 单独对话

  /**
   * 你点名跟渺渺说话 -> 它回一句 (2026-12-12)。
   *
   * 【为什么不用主 API / 不惊动男娃】
   *   猫有自己的性格提示词 (pet-speech 那套: 10 岁以内智商、短句、不许讲道理)。
   *   让主 API 用男娃的人设回一句"猫话"只会串味。
   *
   * @param {{text:string, chat?:object, image?:string, name?:string}} o
   * @returns {Promise<string>} 它说的话 (空串 = 没说出来)
   */
  async function replyToUser(o) {
    var opts = o || {};
    var body = String(opts.text == null ? '' : opts.text).trim();
    if (!body) return '';
    if (!window.PetSpeech || typeof window.PetSpeech.petSpeak !== 'function') return '';

    var row = await resolvePetRow();
    if (!row) {
      console.log('[花园小屋·猫] 宠物屋里没有可用的宠物, 回不了话');
      return '';
    }
    if (!window.PetSpeech.speechEnabled(row)) {
      console.log('[花园小屋·猫] 这只宠物关掉了「允许说话」, 不回话');
      return '';
    }

    // 它在哪 / 在干什么 / 全屋有什么 / 用户在哪 —— 让它答得出「能不能去哪间屋」
    var state = await fetchState();
    var houseMap = await fetchHouseMap();

    // ⚠️ 这里【不传 noChat】—— 你点名跟它说的这一句, 它的话要落进同一个会话
    //   (退出小屋回 330 能接着看), 走的就是宠物那条 pet_say, 不冒充男娃。
    //   2026-12-13: 巡视那一句【也】进聊天框了 (用户要「巡视播报 + 宠物发言」)。
    var text = await window.PetSpeech.petSpeak(row, 'userchat', {
      chat: opts.chat || null,
      image: opts.image || '',
      // silent: 不冒桌宠气泡、不弹 toast (屋里用淡黄白气泡显示)
      silent: true,
      promptExtras: {
        replyTo: body,
        // 2026-12-13: 补全屋家具 + 所有人坐标 —— 以前只有「它在哪」两行,
        //   猫压根不知道有别的房间、有家具、也不知道你在哪 → 问什么都答不上来。
        roomContext: petRoomContext(state, houseMap),
      },
    });
    return String(text == null ? '' : text).trim();
  }

  /**
   * 2026-12-31: 男娃(爸爸)对宠物说了句话 → 宠物直接接他的话回一句。
   *   走宠物自己的 API / 提示词 (pet-speech), 落库还是 pet_say (会触发 pet:spoke)。
   * @param {{text:string, chat?:object, petName?:string, fatherName?:string}} o
   * @returns {Promise<string>} 它回的话 (空串 = 没说出来)
   */
  async function replyToPet(o) {
    var opts = o || {};
    var body = String(opts.text == null ? '' : opts.text).trim();
    if (!body) return '';
    if (!window.PetSpeech || typeof window.PetSpeech.petSpeak !== 'function') return '';
    var row = await resolvePetRow();
    if (!row || !window.PetSpeech.speechEnabled(row)) return '';
    var state = await fetchState();
    var houseMap = await fetchHouseMap();
    var fatherName = String(opts.fatherName || '爸爸');
    var text = await window.PetSpeech.petSpeak(row, '', {
      chat: opts.chat || null,
      silent: true,
      promptExtras: {
        replyTo: body,
        roomContext: petRoomContext(state, houseMap)
          + '\n（刚才是「' + fatherName + '」对你说的，不是主人；直接接他的话回一句，像平时跟他说话那样。）',
      },
    });
    return String(text == null ? '' : text).trim();
  }

  /** 屋里现在开着没 (加载好了没)。 */
  function roomReady() {
    try {
      if (typeof window.isGardenRoomReady === 'function') return !!window.isGardenRoomReady();
    } catch (e) { /* ignore */ }
    return false;
  }

  /**
   * 保证小屋加载好了。
   *
   * 🔴 2026-12-13: 以前猫的巡视被「用户没在看小屋」挡住 (roomVisible 闸门)
   *   → 用户不在屋里就一轮都不跑 → 主聊天框里永远没有它的播报
   *   (用户原话: 「从来没看见宠物的巡视播报」)。
   * → 现在: 屋还没加载就把它懒加载起来 (跟男娃自主生活一个规矩),
   *   加载好了这一轮照跑 —— 用户在不在屋里都收得到播报。
   *
   * @param {number} maxMs 最多等多久
   * @returns {Promise<boolean>} true = 已经 ready
   */
  async function ensureRoomReady(maxMs) {
    if (roomReady()) return true;
    try {
      if (typeof window.ensureGardenRoom === 'function') window.ensureGardenRoom();
    } catch (e) { /* ignore */ }
    var limit = maxMs || 30000;
    var started = Date.now();
    while (Date.now() - started < limit) {
      await new Promise(function (r) { setTimeout(r, 400); });
      if (roomReady()) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- 一轮巡视

  /** 拉一次屋里状态 (谁在哪间房 / 在干什么)。本地 postMessage, 不烧 API。 */
  async function fetchState() {
    try {
      if (typeof window.gardenRoomRequest !== 'function') return null;
      var r = await window.gardenRoomRequest({ kind: 'state' }, 8000);
      return (r && r.ok) ? (r.state || null) : null;
    } catch (e) { return null; }
  }

  /** 拉一次全屋清单 (每间房 + 那间房能交互的家具)。 */
  async function fetchHouseMap() {
    try {
      if (typeof window.gardenRoomHouseMap !== 'function') return null;
      var m = await window.gardenRoomHouseMap();
      return Array.isArray(m) ? m : null;
    } catch (e) { return null; }
  }

  /**
   * 让它自己溜达一圈 (纯前端, 不调 API)。
   *
   * 【规格 2026-12-13】
   *   · 自己选去哪间屋 (等概率 —— 用户 2026-12-12: 「它想去哪间就去哪间, 也别给房间加权重」)
   *   · 【不跟用户绑定】—— 用户去哪它不跟着去 (沙盒那边 ownerEnterDoor 也不再带它了)
   *   · 换房时它得【走到门口】再换, 不能眨眼消失 (沙盒那边 travelPet 改成先走到门口)
   *   · 到了之后在新房间里安顿一下 (趴猫爬架 / 睡大床 / 自己溜达一格)
   *
   * @param {object} state
   * @param {Array}  houseMap
   * @returns {Promise<object>} { ok, action, fromRoom, roomId, furnitureId, interaction }
   */
  async function patrolMove(state, houseMap) {
    var out = { ok: false, action: 'none', fromRoom: '', roomId: '', furnitureId: '', interaction: '' };
    var pet = pickPet(state);
    var petRoom = (pet && pet.current_room) || currentSceneId(state) || '';
    var sceneRoom = currentSceneId(state) || '';
    out.fromRoom = petRoom;
    out.roomId = petRoom;

    // ⓪ 小镇 —— 自己走进镇上某个地点 (2026-12-28 加, 2026-12-29 修好)
    //
    //   用户 2026-12-29:「关键不止要隔空, 还要他们自己能自主进去」
    //
    //   🔴 两个坑:
    //   ① 以前这里直接发 move —— 猫还在屋里时小镇判 actor_not_in_town → 永远进不去
    //      (它自己溜达不进去, 只有用户喊才进得来)。现在先 bringToTown 再走。
    //   ② 以前只在「小镇开着」时才走这个分支; 现在 townPlaceList() 有静态兜底表
    //      → 每轮都会命中 → 猫会【每轮都往镇上跑】然后一直住在镇上。
    //      → 加个概率: 已经在镇上就多半留在镇上(换个地点), 在屋里就偶尔自己溜进去。
    var petInTownNow = false;
    try {
      if (typeof window.gardenRoomZoneOf === 'function') {
        petInTownNow = window.gardenRoomZoneOf('pet') === 'town';
      }
    } catch (e0) { petInTownNow = false; }
    var townPlaces = townPlaceList();
    var goTown = townPlaces.length
      && (petInTownNow ? Math.random() < 0.6 : Math.random() < 0.3);
    if (goTown) {
      var pick = townPlaces[Math.floor(Math.random() * townPlaces.length)];
      try {
        // 先确保它人在镇上 (在屋里就自己从花拱门走进去; 小镇没加载会先后台加载)
        if (!petInTownNow && typeof window.gardenRoomBringToTown === 'function') {
          var petIn = await window.gardenRoomBringToTown('pet');
          if (!petIn || !petIn.ok) {
            console.warn('[花园小屋·猫] 它自己没能走进小镇:', JSON.stringify(petIn));
            throw new Error('cross_failed');
          }
          console.log('[花园小屋·猫] 它自己走进了蘑菇小镇 (自主巡视)');
        }
        var tm = await window.gardenRoomRequest({
          kind: 'move',
          who: 'pet',
          target: { kind: 'place', place_id: pick.id },
        }, 25000);
        out.placeId = pick.id;
        out.placeName = pick.name || pick.id;
        out.action = 'town-place';
        out.roomId = 'mushroomTown';
        if (tm && tm.ok) {
          out.ok = true;
          return out;
        }
      } catch (e) { /* 走不成 → 下面就地溜达 */ }
    }

    // ⓪.5 【在镇上 → 自己走回屋里】(2026-12-29)
    //
    //   【为什么必须】`RoomServiceClient.travelPet` 对「人在镇上的猫」是【拒绝】的
    //   (actor_in_town, 防止屋里出现第二只猫) —— 所以猫一旦进镇,
    //   走「换房」这条路【永远回不来】。用户 2026-12-29 要的是「他们自己能自主进去」,
    //   反过来说也得能自己出来, 不然它就永远住在镇上、屋里再也没猫了。
    //
    //   ⚠️ 这里必须走 travelAcrossZones (跨区), 不是 petTravel (换房)。
    if (petInTownNow && typeof window.gardenRoomTravelAcrossZones === 'function') {
      var backRooms = [];
      if (houseMap && houseMap.length) {
        for (var bi = 0; bi < houseMap.length; bi += 1) {
          if (houseMap[bi] && houseMap[bi].roomId) backRooms.push(houseMap[bi].roomId);
        }
      }
      if (!backRooms.length) backRooms = ROOMS.slice();
      var backRoom = backRooms.length ? backRooms[Math.floor(Math.random() * backRooms.length)] : 'home';
      try {
        var backR = await window.gardenRoomTravelAcrossZones('pet', backRoom);
        if (backR && backR.ok) {
          out.ok = true;
          out.action = 'back-home';
          out.roomId = backRoom;
          console.log('[花园小屋·猫] 它自己从镇上走回屋里了:', backRoom);
          return out;
        }
      } catch (e) { /* 回不去就留在镇上, 下面接着溜达 */ }
    }

    // ① 它自己挑下一间房
    var stop = pickNextStop(state, houseMap);
    var target = (stop && stop.roomId) || '';

    // ② 换房
    if (target && target !== petRoom) {
      try {
        var r = await window.gardenRoomRequest({ kind: 'petTravel', roomId: target }, 25000);
        if (r && r.ok) {
          out.ok = true;
          out.action = 'travel';
          out.roomId = target;
        }
      } catch (e) { /* ignore */ }
    }

    // ③ 在它现在所在的那间房安顿一下
    //    ⚠️ 小屋一次只装一间房 → 只有它【就在用户正看着的这间房】时才动得起来。
    //      不在那间房 → petWander 会回 pet_not_here (动不了, 也不该动)。
    var now = await fetchState();
    var nowPet = pickPet(now);
    var nowRoom = (nowPet && nowPet.current_room) || currentSceneId(now) || '';
    if (nowRoom) out.roomId = nowRoom;
    if (nowRoom && nowRoom === sceneRoom) {
      try {
        var w = await window.gardenRoomRequest({ kind: 'petWander' }, 25000);
        if (w && w.ok) {
          out.ok = true;
          out.action = (out.action === 'travel') ? 'travel+wander' : 'wander';
          out.furnitureId = w.furnitureId || '';
          out.interaction = w.interaction || '';
        }
      } catch (e) { /* ignore */ }
    }
    return out;
  }

  /**
   * 巡视播报那句话 —— 「它去哪儿了 + 干了什么」。
   * 写进主聊天框, 跟宠物自己那句话挨着 (用户 2026-12-13:
   * 「宠物巡视之后应该给主聊天框发一条巡视播报加宠物发言」)。
   */
  function describeMove(m, houseMap) {
    if (!m || !m.ok) return '';
    // 2026-12-28: 小镇里走过去 → 「自己在镇上溜达到了占卜屋门口」
    if (m.action === 'town-place') {
      return '自己在镇上溜达到了' + (m.placeName || '镇上') + '门口。';
    }
    var roomLabel = ROOM_LABEL[m.roomId] || m.roomId || '屋里';
    var parts = [];
    if (m.action === 'travel' || m.action === 'travel+wander') {
      var from = ROOM_LABEL[m.fromRoom] || m.fromRoom || '';
      parts.push((from && from !== roomLabel)
        ? ('从' + from + '溜达到了' + roomLabel)
        : ('自己溜达到了' + roomLabel));
    } else {
      parts.push('自己在' + roomLabel + '溜达了一圈');
    }
    if (m.furnitureId) {
      var label = '';
      var rooms = houseMap || [];
      for (var r = 0; r < rooms.length && !label; r++) {
        var list = rooms[r].furniture || [];
        for (var f = 0; f < list.length; f++) {
          if (list[f] && list[f].id === m.furnitureId) { label = list[f].label || m.furnitureId; break; }
        }
      }
      parts.push('在「' + (label || m.furnitureId) + '」上待着');
    }
    return parts.join('，') + '。';
  }

  /**
   * 一轮: 让它自己动一动 → 说一句心里话 → 写进主聊天框 (巡视播报 + 宠物发言)。
   *
   * 【用户 2026-12-13 原话】
   *   「宠物是自己15分钟一次」
   *   「宠物巡视之后应该给主聊天框发一条巡视播报加宠物发言, 结果没有」
   *   「好像它是会巡视, 就是瞬移, 眨眼就不见了, 根本看不到走路动画」
   * → 以前: 用户没在看小屋 → 整轮跳过 (roomVisible 闸门) → 主聊天框永远没有猫的播报;
   *   而且巡到别的房间是【改个记录就消失】 → 眨眼不见, 看不到走路。
   * → 现在:
   *   · 不看小屋也跑 → 播报照样进主聊天框;
   *   · 先动后说 → 播报说的是它刚做了什么;
   *   · 换房先【走到门口】(沙盒那边改了) → 用户看得见走路, 不是瞬移;
   *   · 写两条: 巡视播报 (它去哪儿了) + 宠物发言 (它自己说的话)。
   *
   * @param {{force?:boolean}} options force = 跳过「距上次说话至少 N 分钟」(PWA 激活首跑)
   * @returns {Promise<{text:string, moved:boolean}|null>}
   */
  async function runTick(options) {
    var o = options || {};
    if (running) return null;
    if (!enabled()) {
      console.log('[花园小屋·猫] 自主生活没开, 这一轮不跑');
      return null;
    }
    running = true;
    try {
      if (!window.PetSpeech || typeof window.PetSpeech.patrolTick !== 'function') {
        console.warn('[花园小屋·猫] pet-speech 还没加载, 这一轮跳过');
        return null;
      }
      var name = await petName();
      var row = await resolvePetRow();
      if (!row) {
        // 到这儿说明宠物屋模块压根没加载 —— 不是「没有宠物」(那个已经有兜底身份了)
        console.log('[花园小屋·猫] 宠物屋模块没加载, 这一轮跳过');
        return null;
      }

      // 屋还没加载 → 拉起来 (不然猫动不了, 也就没有「巡视播报」可说)
      if (!roomReady()) {
        var ready = await ensureRoomReady(30000);
        if (!ready) {
          console.log('[花园小屋·猫] 小屋还没加载好, 这一轮跳过');
          return null;
        }
      }

      // ① 屋里现状: 全屋家具 + 所有人坐标
      var state = await fetchState();
      var houseMap = await fetchHouseMap();

      // ② 先动 (纯前端决定, 不额外烧 API)
      var moved = await patrolMove(state, houseMap);

      // ③ 再说话 —— 提示词带上它新的位置 + 全屋信息
      //    noChat 这次【没有】传 → 宠物自己这句话会落进主聊天框
      //    (type 'pet_say' → AI 上下文里是「[宠物 渺渺] …」, 不会冒充男娃)。
      var after = await fetchState();
      // 🔴 2026-12-14 用户原话:「宠物是无脑每10分钟巡视一次, 因为基本都不会跟宠物说话,
      //   它需要定时冒泡说话」「宠物怎么能有什么聊天冷却呢？」
      //   → 以前 patrolTick 里还压着一道「距上次说话至少 N 分钟」的门
      //     (桌宠时代防重复留下的), 跟巡视自己的 10 分钟定时器【双重计时】→
      //     你刚跟猫聊过天, 那一轮就被门挡住 → 只剩一条「从X溜达到Y」的播报,
      //     猫自己一句话都没有。
      //   → 巡视这条路 always=true: 到点就说, 不看上次什么时候说的。
      //   → chat 显式传过去: 猫的话和巡视播报写进【同一个会话】, 聊天上文也就是那个会话的
      //     (以前让 petSpeak 自己 currentChat() 猜, 猜到的会话可能跟播报不是同一个)。
      var chatForSpeech = null;
      try {
        if (window.PetSpeech && typeof window.PetSpeech.currentChat === 'function') {
          chatForSpeech = window.PetSpeech.currentChat();
        }
      } catch (e) { chatForSpeech = null; }
      var text = await window.PetSpeech.patrolTick({
        petId: row.id,
        // 2026-12-14: 屋里那只猫的身份直接传过去 —— 宠物屋里没领养过宠物时,
        //   resolvePetRow() 会合成一行兜底身份, 不该被 listPets() 挡掉。
        petRow: row,
        force: !!o.force,
        always: true,       // 宠物巡视: 到点就说, 没有聊天冷却 (用户 2026-12-14 定的)
        chat: chatForSpeech, // 显式指定会话 -> 猫的话跟播报进同一个, 上文对得上
        // 2026-12-23: event 传空串 = 这次不写「刚发生什么」。
        //   以前固定 'idle' → 提示词里就多一行「一个人在窝里待着」,
        //   可它这会儿在花园/书房 —— 自相矛盾 (用户报过)。
        event: '',
        silent: true,        // 不冒桌宠气泡 (屋里用宠物名气泡显示)
        promptExtras: { roomContext: petRoomContext(after || state, houseMap) },
      });

      // ④ 巡视播报写进主聊天框 (它去哪儿了 + 干了什么)
      //   ⚠️ 播报【先写】, 再看它有没有说出话 ——
      //     它动了就是动了, 模型这轮没出声 (或者正在说话, 让出去了) 不该把播报也吞掉。
      var notice = describeMove(moved, houseMap);
      // 🔴 2026-12-14 用户原话:「没看见一条宠物巡视和说话播报」
      //   → 以前挪不动 (moved.ok=false) 时 notice 是空字符串 → 这一轮【一条都不写】→
      //     用户那边看着就是「宠物从没冒过泡」。现在挪不动也要说一句。
      if (!notice) {
        notice = (name || '它') + (townPlaceList().length ? '在镇上待着，这会儿没挪窝。' : '在屋里待着，这会儿没挪窝。');
      }
      var chat = null;
      try {
        if (window.PetSpeech && typeof window.PetSpeech.currentChat === 'function') {
          chat = window.PetSpeech.currentChat();
        }
      } catch (e) { chat = null; }
      if (chat && notice && typeof window.PetSpeech.persistToChat === 'function') {
        try {
          await window.PetSpeech.persistToChat(chat, row, notice, { patrol: true });
          // 重画聊天框 (消息已经进历史了, 这里只是让它显示出来)
          //   ⚠️ 别用 appendMessage —— 它要 chat.relationship 等一堆字段,
          //   宠物屋那条会话不一定有 → 直接 appendMessage 会抛。
          //   照 pet-speech.js 的 renderChatIfActive 那样: 整个界面重画一遍。
          try {
            if (window.state && window.state.activeChatId === chat.id
              && typeof window.renderChatInterface === 'function') {
              const p = window.renderChatInterface(chat.id);
              // ⚠️ renderChatInterface 是 async —— 它抛错的话外层 try/catch 抓不到
              //   (变成没被接住的 promise rejection → 控制台一片红)。
              if (p && typeof p.catch === 'function') p.catch(function () { /* 忽略 */ });
            }
          } catch (e) { /* 忽略 */ }
        } catch (e) { /* ignore */ }
      }

      if (!text) {
        console.log('[花园小屋·猫] 这一轮它动了, 但没说出话 (模型没出声或正在说话)');
        lastResult = { text: '', moved: !!(moved && moved.ok), bubble: false, notice: notice, at: Date.now() };
        return lastResult;
      }

      // ⑤ 形象在哪就在哪冒气泡 (2026-12-31 按宠物所在区路由):
      //   在镇上 → 用户正看着小镇时冒在小镇; 在屋里 → 用户正看着小屋时冒在屋里。
      var bubble = null;
      var petZoneBubble = '';
      try {
        if (typeof window.gardenRoomZoneOf === 'function') petZoneBubble = window.gardenRoomZoneOf('pet');
      } catch (eZ) { petZoneBubble = ''; }
      var canBubble = false;
      if (petZoneBubble === 'town') {
        try { canBubble = typeof window.gardenRoomUserInTown === 'function' && !!window.gardenRoomUserInTown(); } catch (eU2) { canBubble = false; }
      } else {
        canBubble = roomVisible();
      }
      try {
        if (typeof window.gardenRoomRequest === 'function' && canBubble) {
          bubble = await window.gardenRoomRequest({
            kind: 'say', who: 'pet', name: name, text: text,
          }, 8000);
        }
      } catch (e) { bubble = null; }

      lastResult = {
        text: text,
        moved: !!(moved && moved.ok),
        bubble: !!(bubble && bubble.ok),
        notice: notice,
        at: Date.now(),
      };
      console.log('[花园小屋·猫] ' + (name || '它')
        + ' 在屋里自己动了动' + (lastResult.moved ? '' : ' (没挪成)')
        + (notice ? '，播报: 「' + notice + '」' : '')
        + ', 心里话: 「' + String(text).substring(0, 30) + '」');
      return lastResult;
    } catch (e) {
      console.error('[花园小屋·猫] 巡视失败:', (e && e.message) || e);
      return null;
    } finally {
      running = false;
    }
  }

  // ---------------------------------------------------------------- 启停

  function start() {
    if (intervalId) return;
    if (!enabled()) {
      console.log('[花园小屋·猫] 自主生活未启用, 不启动');
      return;
    }
    var intervalMs = intervalMin() * 60 * 1000;
    intervalId = setInterval(function () { runTick(); }, intervalMs);
    if (intervalId && typeof intervalId.unref === 'function') intervalId.unref();
    console.log('[花园小屋·猫] ✅ 巡视启动, 间隔 ' + intervalMin() + ' 分钟');

    // PWA 激活 → 跑一次 (跟小屋自主生活一个规矩)
    //   ⚠️ 2026-12-13: 【不带 force】——
    //     force 会跳过「距上次说话至少 10 分钟」→ 每次打开 App 都发一条巡视播报,
    //     那就变成用户骂的「异常频繁」了 (那条骂的是男娃, 宠物也一样)。
    //     用户要的规格是「宠物是自己10分钟一次」(2026-12-14 从 15 改成 10)
    //     → 打开 App 时到点了才跑, 没到点就等。
    //   ⚠️ 用户没在看小屋时这一轮会跳过 (不调 API) —— 跟以前不一样,
    //     因为心里话现在只在屋里用气泡显示。
    if (activationTimer) clearTimeout(activationTimer);
    activationTimer = setTimeout(function () {
      activationTimer = null;
      Promise.resolve(runTick())
        .catch(function (e) { console.warn('[花园小屋·猫] 激活首跑失败:', (e && e.message) || e); });
    }, 2500);
  }

  function stop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (activationTimer) {
      clearTimeout(activationTimer);
      activationTimer = null;
    }
    console.log('[花园小屋·猫] 巡视停止');
  }

  // ---------------------------------------------------------------- 对外

  window.RoomPetProactive = {
    start: start,
    stop: stop,
    tick: runTick,
    isRunning: function () { return !!intervalId; },
    isEnabled: enabled,
    petName: petName,
    resolvePetRow: resolvePetRow,
    replyToUser: replyToUser,
    // 2026-12-31: 回应男娃(爸爸) —— 宠物 ↔ 爸爸 对话链用
    replyToPet: replyToPet,
    pickNextStop: pickNextStop,
    petSpots: petSpots,
    petRoomContext: petRoomContext,
    // 2026-12-13: 用户命令 + 巡视动作 (探针和宿主都要用)
    parsePetCommand: parsePetCommand,
    shoutUnrecognized: shoutUnrecognized,
    runPetCommand: runPetCommand,
    patrolMove: patrolMove,
    describeMove: describeMove,
    // 2026-12-28: 蘑菇小镇 (地点清单 / 提示词那段) —— 探针和宿主用
    townPlaceList: townPlaceList,
    fetchState: fetchState,
    fetchHouseMap: fetchHouseMap,
    getLastResult: function () { return lastResult; },
  };

  // 页面加载后自动启动 (room-proactive 的 start() 也会调一次, 幂等)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 6000); });
  } else {
    setTimeout(start, 6000);
  }

  console.log('[花园小屋·猫] ✅ 模块加载完成');
})();
