// ============================================================================
// room-character-spec.js — 花园小屋 · 人物素材规格表 (2026-12-07)
// ============================================================================
//
// 【这个文件干什么】
//   把「用户到底要上传哪几张图」变成一张**看得见的清单**, 并且这张清单是
//   【从房间自己的角色包里推导出来的】, 不是手写死的 —— 房间改一次, 清单自动跟着变。
//
// 【为什么不能让用户自己打包 + 自己起文件名】
//   房间的贴图不是随便什么图都能塞进去:
//     · 站立/走路  → 统一画布 192×304, 脚底锚点 (96,296)
//     · 坐/坐地    → 统一画布 192×280, 臀锚点 (96,152)
//     · 躺/睡      → 统一画布 224×336, 枕锚点 (112,62)
//     · 坐吧台     → 原图尺寸直接画 (引擎 free 模式)
//   画布尺寸和锚点是引擎算站位的依据, 比例不一致角色就会变形/陷进地板。
//   → 所以上传时【自动缩放到规定画布】, 用户只需要挑对是哪一张, 不用管尺寸、命名、打包。
//
// 【清单从哪来】
//   room-sandbox/room/assets/room-v2/config/character-pack.json
//     · roles.<role>.outfits.default.frames.idle.<dir>      → 站立 4 张
//     · roles.<role>.outfits.default.frames.walk.<dir>.<帧> → 走路 4 方向 × 3 帧 = 12 张
//     · roles.<role>.outfits.default.frames.actions.<动作>  → 坐/坐地/歇/睡/坐吧台 = 5 张
//   canvases.<name>.size → 那张图该缩到多大
//   actionCanvases.<动作> → 这个动作用哪块画布 ("free" = 原图尺寸)
//
// 【为什么跳过 read / work】
//   角色包里 actions.read 和 actions.work 指向的就是 actions.sit 那张图 (占位用的)。
//   我们按【贴图路径】存用户上传的图, 所以用户换了「坐」, 看书/工作会跟着一起换 ——
//   清单里就不必再列一遍, 免得让人以为要传两次同一张。
// ============================================================================

(function (global) {
  'use strict';

  // 角色包在 330 里的位置 (?v=2 → 走 network-first, 改了立刻生效; 断网回落到预缓存那份)
  var PACK_URL = 'room-sandbox/room/assets/room-v2/config/character-pack.json?v=2';

  // 双人效果图清单 (2026-12-11)。?v= 必须跟 room-sandbox/room/main.js 的 actionPack 一致。
  var ACTION_PACK_URL = 'room-sandbox/room/assets/room-v2/config/action-pack.json?v=pose33';

  // 角色包里的贴图路径是【相对沙盒根】的 (room/assets/...), 宿主页要用它当缩略图地址
  // 就得先补上沙盒这一层 —— 否则 404, 格子里全是裂图。
  var SANDBOX_ROOT = 'room-sandbox/';

  var ROLE_LABELS = { owner: '我', companion: 'AI 角色' };
  var GROUP_LABELS = { idle: '站立', walk: '走路', action: '动作' };
  var DIR_LABELS = { down: '正面', up: '背面', left: '左', right: '右' };
  var ACTION_LABELS = {
    sit: '坐',
    sit_floor: '坐地上',
    rest: '歇着',
    sleep: '睡觉',
    sit_bar: '坐吧台',
    read: '看书',
    work: '工作',
    scrub: '搓泡泡',
  };

  // 动作 → 画布。跟引擎 RoomScene.js 的 ACTION_POSES 一一对应。
  // 这里是【兜底】, 权威在 character-pack.json 的 actionCanvases (新加的字段)。
  var FALLBACK_ACTION_CANVASES = {
    sit: 'seated',
    sit_floor: 'seated',
    read: 'seated',
    work: 'seated',
    rest: 'lying',
    sleep: 'lying',
    sit_bar: 'free',
  };

  // 这些动作在角色包里是【别名】(指向 sit 那张图), 清单里跳过
  var ALIAS_ACTIONS = { read: true, work: true };

  // ---- 双人效果图 (2026-12-11) ----
  // 两个人同时用一件家具时换的那张图, 数据在 action-pack.json 的 duoActions 里,
  // 不在角色包里 —— 所以以前这份清单里根本没有它们。
  var DUO_FURNITURE_LABELS = {
    carpet: '地毯',
    'pink-european-bed': '床',
    sofa: '沙发',
    'cinema-sofa': '影院沙发',
    bathtub: '浴缸',
  };
  var DUO_INTERACTION_LABELS = { sit: '坐', sleep: '睡觉', bathe: '泡澡', rest: '歇着' };

  function stripQuery(p) {
    return String(p || '').split('?')[0];
  }

  /**
   * 双人效果图清单。按【物理文件】去重 —— 客厅沙发和书房影院沙发用的就是同一张
   * sofa-sit.png (只是 ?v= 不同), 列两遍会让人以为要传两次同一张。
   * target 恒为 null: 双人图【不缩放】, 尺寸必须跟内置那张一模一样
   * (action-pack.json 里的 transform.scale / 帧尺寸都是按内置图像素算的)。
   */
  function buildDuoSlots(actionPack) {
    var list = (actionPack && actionPack.duoActions) || [];
    var byPath = {};
    var order = [];
    list.forEach(function (item) {
      if (!item || !item.path) return;
      var phys = stripQuery(item.path);
      var furn = DUO_FURNITURE_LABELS[item.furniture] || item.furniture;
      var act = DUO_INTERACTION_LABELS[item.id] || item.id;
      var name = furn + ' · ' + act;
      var existing = byPath[phys];
      if (existing) {
        if (existing.usedBy.indexOf(name) < 0) existing.usedBy.push(name);
        return;
      }
      var slot = {
        role: 'duo',
        group: 'duo',
        dir: '',
        frame: 0,
        path: phys,
        target: null,
        raw: true,
        label: name,
        usedBy: [name],
        sprite: item.sprite || null,
      };
      byPath[phys] = slot;
      order.push(slot);
    });
    return order;
  }

  function canvasSize(canvases, name) {
    if (!name || name === 'free') return null;
    var c = canvases && canvases[name];
    if (!c || !Array.isArray(c.size)) return null;
    return [c.size[0], c.size[1]];
  }

  function slotOf(roleId, group, dir, frameIndex, path, target, label) {
    return {
      role: roleId,
      group: group,
      dir: dir || '',
      frame: frameIndex || 0,
      path: path,
      target: target,               // [w,h] 或 null (free = 原图尺寸)
      label: label,
    };
  }

  /**
   * 从角色包推出每个角色的上传清单。
   * @returns {{roles: Array<{id,label,displayName,slots:Array}>}}
   */
  function buildSlots(pack, actionPack) {
    var roles = [];
    if (!pack || !pack.roles) return { roles: roles };
    var canvases = pack.canvases || {};
    var actionCanvases = pack.actionCanvases || FALLBACK_ACTION_CANVASES;

    Object.keys(pack.roles).forEach(function (roleId) {
      var role = pack.roles[roleId];
      var outfitName = role.defaultOutfit || 'default';
      var outfit = (role.outfits || {})[outfitName] || {};
      var frames = outfit.frames || {};
      var slots = [];

      // ---- 站立: 4 个方向
      Object.keys(frames.idle || {}).forEach(function (dir) {
        slots.push(slotOf(
          roleId, 'idle', dir, 0, frames.idle[dir],
          canvasSize(canvases, 'locomotion'),
          '站立 · ' + (DIR_LABELS[dir] || dir),
        ));
      });

      // ---- 走路: 4 个方向 × 3 帧 (帧号按数字排, 展示成「第1/2/3帧」)
      Object.keys(frames.walk || {}).forEach(function (dir) {
        var byFrame = frames.walk[dir] || {};
        var keys = Object.keys(byFrame).sort(function (a, b) {
          var na = parseInt(a, 10);
          var nb = parseInt(b, 10);
          if (isNaN(na) && isNaN(nb)) return String(a).localeCompare(String(b));
          if (isNaN(na)) return 1;
          if (isNaN(nb)) return -1;
          return na - nb;
        });
        keys.forEach(function (key, index) {
          slots.push(slotOf(
            roleId, 'walk', dir, index + 1, byFrame[key],
            canvasSize(canvases, 'locomotion'),
            '走路 · ' + (DIR_LABELS[dir] || dir) + ' 第' + (index + 1) + '帧',
          ));
        });
      });

      // ---- 动作: 坐 / 坐地 / 歇 / 睡 / 坐吧台 (read、work 是别名, 跳过)
      Object.keys(frames.actions || {}).forEach(function (action) {
        if (ALIAS_ACTIONS[action]) return;
        var value = frames.actions[action];
        if (typeof value !== 'string') return;   // work 是 {0:path,1:path}, 已跳过
        var canvasName = actionCanvases[action];
        slots.push(slotOf(
          roleId, 'action', action, 0, value,
          canvasName === 'free' ? null : canvasSize(canvases, canvasName),
          ACTION_LABELS[action] || action,
        ));
      });

      roles.push({
        id: roleId,
        label: ROLE_LABELS[roleId] || roleId,
        displayName: role.displayName || roleId,
        slots: slots,
      });
    });

    // ---- 双人效果图: 单独一个页签 (它不属于任何一个角色) ----
    var duoSlots = buildDuoSlots(actionPack);
    if (duoSlots.length) {
      roles.push({
        id: 'duo',
        label: '双人',
        displayName: '双人效果图',
        slots: duoSlots,
      });
    }

    return { roles: roles };
  }

  /** 拉角色包 (带 ?v= → network-first, 断网自动回落预缓存那份)。 */
  async function loadPack() {
    var response = await fetch(PACK_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error('角色包读取失败: ' + response.status);
    return await response.json();
  }

  /** 拉双人效果图清单 (action-pack.json, ?v= 跟沙盒 main.js 里那个保持一致)。 */
  async function loadActionPack() {
    var response = await fetch(ACTION_PACK_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error('双人图清单读取失败: ' + response.status);
    return await response.json();
  }

  global.RoomCharacterSpec = {
    PACK_URL: PACK_URL,
    SANDBOX_ROOT: SANDBOX_ROOT,
    ROLE_LABELS: ROLE_LABELS,
    GROUP_LABELS: GROUP_LABELS,
    DIR_LABELS: DIR_LABELS,
    ACTION_LABELS: ACTION_LABELS,
    buildSlots: buildSlots,
    buildDuoSlots: buildDuoSlots,
    loadPack: loadPack,
    loadActionPack: loadActionPack,
    ACTION_PACK_URL: ACTION_PACK_URL,
  };
})(window);
