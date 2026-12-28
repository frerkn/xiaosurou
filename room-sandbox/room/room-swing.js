/* ============================================================
 * room-swing.js — 花园双人木质秋千 (2026-12-22)
 * ------------------------------------------------------------
 * 素材 (用户在 花园素材/花园秋千.png 里画了两个独立部件, 左右分开):
 *   · swing_frame.png —— 固定木架 (左右立柱 + 顶部横梁), 始终静止
 *   · swing_seat.png  —— 悬挂组件 (两条链条 + 双人座椅 + 坐垫靠枕), 整体摆动
 *
 * 拆分元数据在 swing-parts.json (裁切偏移 + 悬挂轴心)。
 *
 * 【摆动】
 *   悬挂组件以【两条链条顶端的中间】为轴心旋转 (origin 0.485, 0.122),
 *   不是座椅中心。sin 曲线, 周期 3.6s, 幅度 10°。
 *   乘坐时幅度略大一点, 停止时用缓动衰减回 0。
 *
 * 【乘坐】
 *   · 单人: 复用现有沙发坐姿贴图 (owner -> actions/sit.png, companion -> shen-sit.png)
 *   · 双人: 复用现有双人贴图 duo/sofa-sit.png (action-pack 里 furniture:"swing" 那条)
 *   · 人物跟着座椅一起绕同一轴心旋转 (不是固定在原地)
 *
 * 交互沿用现有家具机制: interactions:["sit"] + interactionSlots,
 * 人物先走到秋千旁边, 再由 RoomScene 摆成坐姿 —— 本模块只负责「跟着摆」。
 * ============================================================ */
(function (global) {
  'use strict';

  var SWING_ID = 'garden-swing-1';
  var ASSET = 'swing';

  // 摆动参数 (用户建议: 8~12°, 3~4 秒, 正弦)
  var AMP_IDLE = 4.5;        // 空闲时轻微摆
  var AMP_OCCUPIED = 10;     // 有人坐时
  var PERIOD_MS = 3600;      // 完整往返 3.6 秒

  var scene = null;
  var angle = 0;             // 当前角度 (度)
  var phase = 0;             // 相位 (0..1)
  var ampCurrent = 0;        // 当前幅度 (用于平滑过渡)
  var ampTarget = AMP_IDLE;
  var lastTs = 0;
  var seenRiders = [];       // 上一帧谁在坐 (用来兜底复位 rotation)

  // ---------------------------------------------------------------- 宿主

  function hostScene() {
    return global.__roomScene || null;
  }

  function entry() {
    var s = scene || hostScene();
    return s && s.furniture ? s.furniture.get(SWING_ID) : null;
  }

  function layerSprite(id) {
    var e = entry();
    return e && e.layerSprites ? e.layerSprites.get(id) : null;
  }

  // ---------------------------------------------------------------- 乘坐状态

  /** 现在谁在坐: 'idle' | 'owner' | 'companion' | 'both' */
  function riders() {
    var s = scene || hostScene();
    if (!s || !s.actors) return [];
    var out = [];
    s.actors.forEach(function (actor) {
      var act = actor.activeFurnitureAction;
      if (act && act.furnitureId === SWING_ID) out.push(actor.state.id);
    });
    return out;
  }

  function stateName() {
    var r = riders();
    if (!r.length) return 'idle';
    if (r.indexOf('owner') >= 0 && r.indexOf('companion') >= 0) return 'occupied_both';
    if (r.indexOf('owner') >= 0) return 'occupied_user';
    return 'occupied_ai';
  }

  // ---------------------------------------------------------------- 摆动

  /**
   * 秋千现在在相机视野里吗?
   * ⚠️ scene.spriteInCameraView 是 RoomScene.js (2026-12-28) 加的。
   *    万一没有这个方法 → 返回 true (照常摆), 宁可多算也不出错。
   */
  function swingInView(s) {
    if (!s || typeof s.spriteInCameraView !== 'function') return true;
    var seat = layerSprite('seat');
    if (!seat) return true;
    return s.spriteInCameraView(seat, 24);
  }

  function update(dt) {
    var s = scene || hostScene();
    if (!s) return;
    if (!entry()) return;

    var ts = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (!lastTs) lastTs = ts;
    var delta = Math.min(80, ts - lastTs);
    lastTs = ts;

    var r = riders();
    ampTarget = r.length ? AMP_OCCUPIED : AMP_IDLE;

    // 幅度平滑过渡 (坐下/离开时不突变)
    ampCurrent += (ampTarget - ampCurrent) * Math.min(1, delta / 380);

    phase = (phase + delta / PERIOD_MS) % 1;
    // 正弦: 两端慢、中间快
    angle = ampCurrent * Math.sin(phase * Math.PI * 2);

    // ① 悬挂组件绕轴心转
    var seat = layerSprite('seat');
    if (seat) seat.setRotation(Phaser.Math.DegToRad(angle));

    // ② 坐着的人跟着一起转 (同一轴心、同一角度)
    // 🔴 2026-12-28 「动画在相机外就跳过」:
    //   秋千滑到画面外时, 坐着的人那套「每帧重算落点 + 转位置 + 转角度 + 重设缩放」
    //   是白算的 (还要调 actionPlacementFor / textureLayoutFor)。
    //   → 画面外只做【兜底复位】(谁下来了要转正), 不算落点。
    //   ⚠️ 相位照常推进 —— 回到画面里时角度是对的, 不会突然跳一下。
    applyRidersRotation(s, r, swingInView(s));
  }

  /**
   * 双人图【未旋转】时应该在哪 —— 跟 RoomScene.placeDuoAtFurnitureAction 同一套算法。
   * 每帧都从「家具位置 + 动作包 transform + 摆位微调」重算, 不依赖上一帧的结果。
   */
  function duoBasePosition(s, e) {
    var actors = [];
    s.actors.forEach(function (a) {
      if (a.activeFurnitureAction && a.activeFurnitureAction.furnitureId === SWING_ID) actors.push(a);
    });
    var def = (typeof s.duoActionDefinition === 'function') ? s.duoActionDefinition(e, actors) : null;
    var t = (def && def.transform) || {};
    var layout = (def && typeof s.duoLayoutFor === 'function') ? s.duoLayoutFor(def) : { dx: 0, dy: 0, scale: 1 };
    // ⚠️ 2026-12-22: 缩放也必须每帧重设 —— 原来只在坐下那一刻设一次,
    //    运行时改 action-pack 的 scale 不生效 (用户实测「大小滑条不管用」)。
    var scale = (Number(t.scale) || 1) * (Number(layout.scale) || 1);
    return {
      x: e.state.position.x + (Number(t.x) || 0) + (Number(layout.dx) || 0),
      y: e.state.position.y + (Number(t.y) || 0) + (Number(layout.dy) || 0),
      scale: scale
    };
  }

  /**
   * 把坐着的人按同一轴心旋转。
   * 人物的「未旋转落点」由 RoomScene.actionPlacementFor 给出 (跟沙发同一套规则),
   * 这里只把这个点绕轴心转一个角度, 再给贴图设同样的 rotation。
   *
   * ⚠️ 2026-12-22 用户实测 bug: 女娃坐完秋千下来, 人一直斜着站。
   *    原因: 坐下时给贴图设了 rotation, 离开时没有任何地方转回来。
   *    修法: RoomScene.restoreActorFootAnchor / clearActorActionVisual 里复位;
   *    这里再兜一道 —— 曾经坐过、现在不在椅子上的人, 一律把 rotation 归零。
   */
  function applyRidersRotation(s, riderIds, inView) {
    // 兜底: 上几帧还坐着、这帧已经下来的 → 转正 + 归位
    seenRiders.forEach(function (id) {
      if (riderIds.indexOf(id) >= 0) return;
      var actor = s.actors && s.actors.get(id);
      if (!actor || !actor.sprite) return;
      if (Math.abs(actor.sprite.rotation) > 0.0001) actor.sprite.setRotation(0);
    });

    seenRiders = riderIds.slice();
    if (!riderIds.length) return;
    // 🔴 2026-12-28 相机外跳过 (见 update 里的注释)。
    //   只跳【重算落点/旋转】这部分; 兜底复位已经做完了。
    if (inView === false) return;
    var e = entry();
    if (!e || !e.state) return;

    var seat = e.layerSprites.get('seat');
    if (!seat) return;
    // 轴心 = 悬挂组件的 origin 点在世界里的位置
    var pivot = { x: seat.x, y: seat.y };

    var rad = Phaser.Math.DegToRad(angle);
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);

    riderIds.forEach(function (id) {
      var actor = s.actors.get(id);
      if (!actor || !actor.sprite) return;
      var active = actor.activeFurnitureAction;
      if (!active) return;
      var place = s.actionPlacementFor(actor, e, active);
      if (!place) return;

      // ⚠️ 2026-12-25: 缩放也必须每帧重设 —— 以前这里只设 position + rotation,
      //    scale 只在【坐下那一刻】由 placeActorAtFurnitureAction 设一次。
      //    结果运行时改槽位 scale (调试页的「大小」滑条) 时:
      //      · position 会变 (actionPlacementFor 里 y 乘了 scale)
      //      · 贴图大小不变 (没人重设 scale)
      //    → 用户实测「大小滑动条不对，调的是上下位置」。
      var layoutScale = (typeof s.textureLayoutFor === 'function')
        ? s.textureLayoutFor(place.textureKey).scale : 1;
      actor.sprite.setScale((Number(place.scale) || 1) * (Number(layoutScale) || 1));

      // 未旋转的落点
      var dx = place.x - pivot.x;
      var dy = place.y - pivot.y;
      var rx = pivot.x + dx * cos - dy * sin;
      var ry = pivot.y + dx * sin + dy * cos;

      actor.sprite.setPosition(rx, ry);
      actor.sprite.setRotation(rad);
      // 双人贴图是 entry.actionSprite, 也要跟着转
      if (e.actionSprite && e.actionSprite.visible) {
        // ⚠️ 必须拿【未旋转的基准位置】再转, 不能拿当前 x/y —— 当前值每帧已经被转过了,
        //    拿它当基准会一帧一帧累加, 表现就是双人图绕着秋千疯转 (2026-12-22 用户实测)。
        var base = duoBasePosition(s, e);
        var ddx = base.x - pivot.x;
        var ddy = base.y - pivot.y;
        e.actionSprite.setScale(base.scale);
        e.actionSprite.setPosition(pivot.x + ddx * cos - ddy * sin, pivot.y + ddx * sin + ddy * cos);
        e.actionSprite.setRotation(rad);
      }
    });
  }

  // ---------------------------------------------------------------- 钩子

  function onRoomReady(sceneRef) {
    scene = sceneRef || null;
    lastTs = 0;
    phase = 0;
    ampCurrent = AMP_IDLE;
    maybeAutoDemo();
  }

  /**
   * 调试钩子 (2026-12-22): 打开
   *   room-sandbox/index.html?room=garden&swingdemo=companion
   * 就自动让哥哥去坐秋千 (swingdemo=owner 则让女娃坐)。
   *
   * 为什么要有: 秋千是「AI 自己走过去坐」的家具, 菜单点的是女娃,
   *   想亲眼看男娃坐上去只能走 AI 那条路 —— 手动点不出来。
   * 只在 URL 带参数时生效, 平时完全不跑。
   */
  function maybeAutoDemo() {
    if (!scene) return;
    var q = '';
    try { q = String((global.location && global.location.search) || ''); } catch (e) { q = ''; }
    var m = /[?&]swingdemo=(companion|owner|both)/.exec(q);
    if (!m) return;
    var actorId = m[1];

    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (tries > 40) { clearInterval(timer); return; }
      var s = scene;
      if (!s || !s.actors || !s.furniture) return;
      var swing = s.furniture.get(SWING_ID);
      if (!swing) return;
      var actor = s.actors.get(actorId);
      if (!actor) {
        // 独立沙盒里 authority 可能认为他人在别的房间 → 按种子补建 (只影响调试)
        var seed = s.actorSeedById && s.actorSeedById.get(actorId);
        if (seed && typeof s.createActor === 'function') {
          try { s.createActor(JSON.parse(JSON.stringify(seed))); } catch (e) { /* ignore */ }
        }
        actor = s.actors.get(actorId);
        if (!actor) return;
      }
      var ids = actorId === 'both' ? ['companion', 'owner'] : [actorId];
      var allOk = true;
      ids.forEach(function (id) {
        var a = s.actors.get(id);
        if (!a) { allOk = false; return; }
        var already = a.activeFurnitureAction && a.activeFurnitureAction.furnitureId === SWING_ID;
        if (already) return;
        if (!s.performInteraction({ furnitureId: SWING_ID, interaction: 'sit', actorId: id })) allOk = false;
      });
      if (allOk) clearInterval(timer);
    }, 800);
  }

  function onRoomCleanup() {
    scene = null;
    lastTs = 0;
  }

  /** 给 RoomScene.update 调 (每帧) */
  function tick(sceneRef, delta) {
    if (!sceneRef || sceneRef !== scene) return;
    update(delta);
  }

  /** 给调试/探针用 */
  function debug() {
    var s = scene || hostScene();
    var e = s && s.furniture ? s.furniture.get(SWING_ID) : null;
    var seat = e && e.layerSprites ? e.layerSprites.get('seat') : null;
    return {
      room: s ? s.currentRoomId : null,
      state: stateName(),
      riders: riders(),
      angle: angle,
      amp: ampCurrent,
      seatRotationDeg: seat ? Phaser.Math.RadToDeg(seat.rotation) : null,
      seatPivot: seat ? { x: seat.x, y: seat.y, originX: seat.originX, originY: seat.originY } : null,
      hasFrame: !!(e && e.layerSprites.get('frame')),
      hasSeat: !!seat
    };
  }

  global.RoomSwing = {
    onRoomReady: onRoomReady,
    onRoomCleanup: onRoomCleanup,
    tick: tick,
    debug: debug,
    state: stateName
  };
})(typeof window !== 'undefined' ? window : globalThis);
