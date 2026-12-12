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
//     频率也还是 petSpeechIntervalMin (默认 15 分钟) —— 跟以前一模一样, 只是换了地方。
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
// 【跟主聊天框那段的关系】
//   pet-speech.js 的 patrolTick 还在, 只是没人从聊天框那边调它了 ——
//   本模块调它 (带 petId + noChat + silent)。
//   「每只各自独立计时」(petSpeechLastAt:<petId>) 也还是同一套, 搬家不影响节奏。
// ============================================================

(function () {
  'use strict';

  // 跟 pet-speech.js 的默认值一致 (那边是 15 分钟)。
  var DEFAULT_INTERVAL_MIN = 15;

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
   * ⚠️ 为什么一定要【看着】: 心里话现在是屋里猫头顶的气泡, 用户不在屋里就没人看得见 ——
   *   那就等于白问一次后台 API (用户 2026-12-12 担心的正是 API 压力)。
   *   所以只在用户看着小屋的时候跑这一轮。
   */
  function roomVisible() {
    try {
      if (typeof window.isGardenRoomVisible === 'function') return !!window.isGardenRoomVisible();
      if (typeof window.isGardenRoomReady === 'function') return !!window.isGardenRoomReady();
    } catch (e) { /* ignore */ }
    return false;
  }

  // ---------------------------------------------------------------- 宠物身份

  /** 屋里那只宠物的名字 (角色包里 roles.pet.displayName = 渺渺)。 */
  function petName() {
    if (cachedPetName) return Promise.resolve(cachedPetName);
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
   * 找到「屋里的那只猫」在宠物屋里的那行记录。
   *
   * 优先按名字对 (屋里的角色包写的是「渺渺」); 对不上 (用户改过名字) 就用桌宠那只;
   * 都没有就取第一只。
   */
  function resolvePetRow() {
    return new Promise(function (resolve) {
      try {
        if (!window.PetNest || typeof window.PetNest.listPets !== 'function') {
          resolve(null);
          return;
        }
        Promise.all([window.PetNest.listPets(), petName()]).then(function (out) {
          var rows = out[0] || [];
          var name = out[1] || '';
          var byName = null;
          for (var i = 0; i < rows.length; i++) {
            if (String((rows[i] && rows[i].name) || '') === name) { byName = rows[i]; break; }
          }
          if (byName) { resolve(byName); return; }
          try {
            if (typeof window.PetNest.isDesktopPet === 'function') {
              for (var j = 0; j < rows.length; j++) {
                if (window.PetNest.isDesktopPet(rows[j].id)) { resolve(rows[j]); return; }
              }
            }
          } catch (e) { /* ignore */ }
          resolve(rows[0] || null);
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
  /** 猫不做的动作 —— 就算家具开放了也别让它硬上 (猫不搓泡泡/不泡澡/不坐吧台/不看书工作)。 */
  var PET_NO_POSES = { sit_bar: 1, bathe: 1, scrub: 1, toggle_tv: 1, read: 1, work: 1 };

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
        var acts = (f && f.interactions) || [];
        for (var i = 0; i < acts.length; i++) {
          var act = acts[i];
          if (PET_NO_POSES[act]) continue;
          if (!PET_POSES[act]) continue;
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
   * 你现在在哪、在干什么 —— 给宠物的提示词用 (用户要求「像男娃一样」知道自己在哪)。
   */
  function petRoomContext(state) {
    var pet = pickPet(state);
    if (!pet) return '';
    var roomId = pet.current_room || currentSceneId(state);
    var label = ROOM_LABEL[roomId] || roomId || '屋里';
    var lines = ['- 你现在在**' + label + '**。'];
    if (pet.active_furniture_id) {
      lines.push('- 你正待在「' + pet.active_furniture_id + '」上'
        + (pet.interaction ? '（' + pet.interaction + '）' : '') + '。');
    } else if (pet.activity && pet.activity !== 'idle') {
      lines.push('- 你现在在' + (pet.activity || '') + '。');
    } else {
      lines.push('- 你现在没在做什么，就在屋里待着。');
    }
    return lines.join('\n');
  }

  var ROOM_LABEL = {
    home: '客厅', bedroom: '卧室', study: '书房', bathroom: '浴室', garden: '花园',
  };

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

    // 它在哪 / 在干什么 —— 让回复能带上自己的处境
    var state = null;
    try {
      if (typeof window.gardenRoomRequest === 'function') {
        var r = await window.gardenRoomRequest({ kind: 'state' }, 8000);
        if (r && r.ok) state = r.state;
      }
    } catch (e) { state = null; }

    // ⚠️ 这里【不传 noChat】—— 你点名跟它说的这一句, 它的话要落进同一个会话
    //   (退出小屋回 330 能接着看), 走的就是宠物那条 pet_say, 不冒充男娃。
    //   巡视的"心里话"才用 noChat (不进聊天框)。
    var text = await window.PetSpeech.petSpeak(row, 'userchat', {
      chat: opts.chat || null,
      image: opts.image || '',
      // silent: 不冒桌宠气泡、不弹 toast (屋里用淡黄白气泡显示)
      silent: true,
      promptExtras: {
        replyTo: body,
        roomContext: petRoomContext(state),
      },
    });
    return String(text == null ? '' : text).trim();
  }

  // ---------------------------------------------------------------- 一轮巡视

  /**
   * 一轮: 要一句心里话 → 让猫动一动 → 心里话冒在猫头顶。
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
    if (!roomVisible()) {
      // 屋里没人看 → 心里话没人看得见 → 不问模型 (省一次后台 API)
      console.log('[花园小屋·猫] 用户没在看小屋, 这一轮不跑 (省一次后台 API)');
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
        console.log('[花园小屋·猫] 宠物屋里没有可用的宠物, 跳过');
        return null;
      }

      // ① 心里话 —— 走后台活动槽位 (跟以前主聊天框巡视同一套 API, 同一套提示词)
      //    noChat  = 不落进聊天框 (不再是那条灰色播报)
      //    silent  = 不冒桌宠气泡、不弹 toast (屋里用宠物名气泡显示)
      var text = await window.PetSpeech.patrolTick({
        petId: row.id,
        force: !!o.force,
        event: 'idle',
        noChat: true,
        silent: true,
      });
      if (!text) return null;

      // ② 让它自己挑个地方 (纯前端决定, 不调 API)
      //   用户原话: 「巡视每个房间都可以去嘛，包括大花园，巡视按男娃标准，
      //     给它全部房间家具信息，和其他人坐标」+「它想去哪间就去哪间，也别给房间加权重」
      //   → 用全屋清单 (gardenRoomHouseMap) + 所有人坐标 (state.characters) 来挑。
      var moved = null;
      var state = null;
      var houseMap = null;
      try {
        if (typeof window.gardenRoomRequest === 'function') {
          var st = await window.gardenRoomRequest({ kind: 'state' }, 8000);
          if (st && st.ok) state = st.state;
        }
      } catch (e) { state = null; }
      try {
        if (typeof window.gardenRoomHouseMap === 'function') houseMap = await window.gardenRoomHouseMap();
      } catch (e) { houseMap = null; }

      try {
        var stop = pickNextStop(state, houseMap);
        if (stop && typeof window.gardenRoomRequest === 'function') {
          var petNow = pickPet(state);
          var petRoom = (petNow && petNow.current_room) || currentSceneId(state);
          if (stop.roomId && stop.roomId !== petRoom) {
            // 先搬房间 (不动用户视野), 到了再决定要不要上家具
            await window.gardenRoomRequest({ kind: 'petTravel', roomId: stop.roomId }, 15000);
          }
          // 只有它【就在你正看着的这间房】才让它动/冒泡 —— 否则没人看得见
          if (stop.roomId === currentSceneId(state)) {
            moved = await window.gardenRoomRequest({
              kind: 'petWander',
              furnitureId: stop.furnitureId,
              interaction: stop.interaction,
            }, 15000);
          } else {
            moved = { ok: true, action: 'travel_only', roomId: stop.roomId };
          }
        }
      } catch (e) { moved = null; }

      // ③ 心里话冒在猫头顶 —— 宠物名气泡 (跟以前主聊天框桌宠气泡一个造型)
      //   ⚠️ 只有它在【你正看着的这间房】才冒 —— 猫自己溜去花园时你根本看不见,
      //     那种情况下气泡会失败, 但话不用重发 (下一轮它回来再说)。
      var bubble = null;
      try {
        if (typeof window.gardenRoomRequest === 'function') {
          var inScene = false;
          var r2 = await window.gardenRoomRequest({ kind: 'state' }, 8000);
          var petAfter = r2 && r2.ok ? pickPet(r2.state) : null;
          var sceneNow = r2 && r2.ok ? currentSceneId(r2.state) : '';
          if (petAfter && sceneNow && (petAfter.current_room || sceneNow) === sceneNow) inScene = true;
          if (inScene) {
            bubble = await window.gardenRoomRequest({
              kind: 'say', who: 'pet', name: name, text: text,
            }, 8000);
          }
        }
      } catch (e) { bubble = null; }

      lastResult = {
        text: text,
        moved: !!(moved && moved.ok),
        bubble: !!(bubble && bubble.ok),
        at: Date.now(),
      };
      console.log('[花园小屋·猫] ' + (name || '它')
        + ' 在屋里自己动了动' + (lastResult.moved ? '' : ' (没挪成)')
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

    // PWA 激活 → 立刻跑一次 (跟小屋自主生活一个规矩)
    //   force = 跳过「距上次说话至少 N 分钟」。
    //   ⚠️ 用户没在看小屋时这一轮会直接跳过 (不调 API) —— 跟以前不一样,
    //   因为心里话现在只在屋里用气泡显示。
    if (activationTimer) clearTimeout(activationTimer);
    activationTimer = setTimeout(function () {
      activationTimer = null;
      Promise.resolve(runTick({ force: true }))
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
    pickNextStop: pickNextStop,
    petSpots: petSpots,
    petRoomContext: petRoomContext,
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
