/* ============================================================================
 * room-vegplot.js — 花园小屋 · 菜畦 (2026-12-19, S2a + S2b)
 * ============================================================================
 *
 * 【干什么】
 *   花园里的菜畦 (garden-veg-plot-1) 点一下 → 弹一个面板:
 *     · 翻土 → 播种(6 个坑种同一种) → 浇水 → 收获 → 收完回未翻土
 *   地块上会实时长出作物 (发芽苗 / 中苗 / 成熟图), 需要浇水或能收获时,
 *   箱子头顶会冒一个小提醒浮标。
 *
 * 【S2b: AI 男娃也能照顾菜地】(2026-12-19)
 *   AI 干的是【浇水 / 施肥 / 收获】三件事 (翻土、播种归用户管 —— 种什么由玩家定)。
 *   本文件多干两件事:
 *     ① describeStatus()  —— 把菜畦现状算出来 (「该浇水啦 / 可以收啦」),
 *        宿主拿它拼进 AI 的提示词, AI 才知道该不该去。
 *     ② onFurnitureAction() —— 人已经走到菜畦旁边了, 这里【真的干活】。
 *   ⚠️ 动作表现先不做 (等用户画「浇水 / 翻土」素材) → 不配 ACTION_POSES,
 *      人就只是【走到菜畦旁边站住】, 然后活儿干完。
 *
 * 【数据在哪】
 *   全部在【330 宿主】的 GardenDB (modules/garden-store.js):
 *     · plots 表 —— 地块状态 (idle / tilled / sown)
 *     · crops 表 —— 6 个坑各自的阶段与时间
 *     · inventory 表 —— 收获进来的菜 + 肥料
 *   小屋跟 330 同源 (room-host.js 里 iframe 用相对路径, 没有 sandbox 属性),
 *   所以这里直接调 parent.GardenStore —— 不另存一份, 也不会两份不同步。
 *   ⚠️ 小屋单独跑 (room-mcp-kit 独立版, 没有 parent) 时读不到库存,
 *      面板会明说「库存库在 330 里」, 而不是假装是空的。
 *
 * 【时间模型: 门闸式】
 *   每进入一个新阶段, 作物就是干的 → 时间【完全不走】, 卡在那一段。
 *   浇一次水, 这段才开始跑。→ 浇水是【开关】, 不是加速器。
 *   播种自带一次浇水 (种子入土带水)。
 *   阶段推进 / 剩余时间全部在 modules/garden-catalog.js 的纯函数里算,
 *   本文件只负责【读出来 → 画出来】。
 *
 * 【为什么单独一个文件】
 *   RoomScene.js 已经 5700 行, 菜畦这摊事 (贴图 + 提醒 + 面板 + 存档)
 *   挤进去只会更难维护 → 单独一个模块, RoomScene.js 只留 3 个钩子。
 * ========================================================================== */

(function (global) {
  'use strict';

  // ⚠️ 必须带 ?v= : sw.js 对 '/room-sandbox/' 的规则是「带 ?v= 才 network-first」,
  //    不带的话走 cache-first, 改了配置手机上第一次还是旧的。
  var CONFIG_URL = 'room/assets/room-v2/config/veg-plot-config.json?v=plot3';
  var PLOT_ID = 'garden-veg-plot-1';
  // 肥料的 key (跟品种库 FERT[0].key 一致, 一经定下不能改)
  var FERT_KEY = 'fert_normal';
  var TICK_MS = 5000;          // 每 5 秒查一次库 (阶段推进 + 刷新画面)
  var SPRITE_KEY_PREFIX = 'furniture-';

  // ---------------------------------------------------------------- 状态

  var config = null;           // 坑位坐标 + 贴图映射 (来自 veg-plot-config.json)
  var configPromise = null;
  var scene = null;            // 当前 Phaser 场景
  var entry = null;            // 菜畦家具 entry
  var cropSprites = [];        // 6 个作物 sprite
  var bubble = null;           // 提醒浮标
  var els = null;              // 面板 DOM
  var selectedItemKey = 'veg_tomato';   // 面板里选中的品种
  var selectedFertKey = 'fert_normal'; // 面板里选中的肥料 (2026-12-23: 4 种肥)
  var busy = false;            // 防重入 (读写库时)
  var tickAcc = 0;             // 距离上次查库过了多少毫秒
  var lastNotice = 0;          // 上次弹提示的时间 (防刷屏)
  var renderSeq = 0;           // 面板渲染序号 (异步渲染用, 防止两次渲染交叠)
  var lastStatus = null;       // 最近一次算出来的菜畦现状 (给 AI 看的那份)

  // 地块三态 —— 跟 garden-catalog / 方案的约定一致
  var PLOT_IDLE = 'idle';
  var PLOT_TILLED = 'tilled';
  var PLOT_SOWN = 'sown';

  // S2b: AI 能干的农活。跟 initial-state.json 里菜畦的 interactions 一致。
  //   ⚠️ 翻土 / 播种【不在】里面 —— 种什么由玩家决定 (用户 2026-12-19 拍板)。
  var FARM_ACTIONS = {
    water: 'water',
    fertilize: 'fertilize',
    harvest: 'harvest',
  };

  /** 干完活说什么 (贴在屋里的状态条上) */
  var FARM_NOTICE = {
    water: ' 浇好了水, 菜接着长',
    fertilize: ' 施了肥, 这一轮能多收一点',
    harvest: ' 把菜收了, 放进冰箱',
  };

  /** 没干成说什么 */
  var FARM_FAIL = {
    water: ' 不用浇水 (地是湿的)',
    fertilize: ' 没法施肥 (没肥料了)',
    harvest: ' 还不能收 (没熟)',
  };

  // ---------------------------------------------------------------- 小工具

  /** 宿主的库存库 (330 那边的 window.GardenStore) */
  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) {
        w = global.parent;
      }
    } catch (e) { /* 跨域时会抛, 当没有 */ }
    var store = w.GardenStore;
    return (store && typeof store.listInventory === 'function') ? store : null;
  }

  /** 宿主的品种库 (阶段/产量/推进算法都在里面) */
  function hostCatalog() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) {
        w = global.parent;
      }
    } catch (e) { /* ignore */ }
    return w.GardenCatalog || null;
  }

  function fmtHours(h) {
    var v = Number(h) || 0;
    if (v <= 0) return '好了';
    if (v < 1) return Math.round(v * 60) + ' 分钟';
    if (v < 10) return (Math.round(v * 10) / 10) + ' 小时';
    if (v < 24) return Math.round(v) + ' 小时';
    var d = Math.floor(v / 24);
    var rest = Math.round(v - d * 24);
    return d + ' 天' + (rest > 0 ? ' ' + rest + ' 小时' : '');
  }

  function svgIcon(kind) {
    if (kind === 'close') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    if (kind === 'seed') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c3 3.5 4.5 7 4.5 10.5C16.5 17.6 14.6 21 12 21S7.5 17.6 7.5 12.5C7.5 9 9 5.5 12 2z"/></svg>';
    }
    if (kind === 'water') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5s6.5 7.2 6.5 11.4A6.5 6.5 0 0 1 5.5 13.9C5.5 9.7 12 2.5 12 2.5z"/></svg>';
    }
    if (kind === 'fert') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16v2H4zM7 18c0-5 2-9 5-12 3 3 5 7 5 12H7z"/></svg>';
    }
    if (kind === 'basket') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18l-2 11H5L3 9zm4 0a5 5 0 0 1 10 0"/></svg>';
    }
    if (kind === 'shovel') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3l7 7-2 2-2-2-6 6 1 4-2 2-4-4 2-2 4 1 6-6-2-2 2-2z"/></svg>';
    }
    return '';
  }

  // ---------------------------------------------------------------- 配置

  function loadConfig() {
    if (config) return Promise.resolve(config);
    if (configPromise) return configPromise;
    configPromise = fetch(CONFIG_URL, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        config = data;
        return config;
      })
      .catch(function (err) {
        console.warn('[菜畦] 配置读不到', err);
        configPromise = null;
        return null;
      });
    return configPromise;
  }

  // ---------------------------------------------------------------- 场景挂接

  /** RoomScene 加载完一个房间后调它 */
  function onRoomReady(sceneRef) {
    detach();
    if (!sceneRef || sceneRef.currentRoomId !== 'garden') return;
    scene = sceneRef;
    loadConfig().then(function () {
      if (scene !== sceneRef) return;   // 期间又切房了
      attach();
    });
  }

  /** RoomScene 清理房间 (切走) 时调它 */
  function onRoomCleanup() {
    detach();
  }

  function detach() {
    for (var i = 0; i < cropSprites.length; i += 1) {
      if (cropSprites[i] && cropSprites[i].active) cropSprites[i].destroy();
    }
    cropSprites = [];
    destroyBubble();
    entry = null;
    scene = null;
    tickAcc = 0;
  }

  function attach() {
    if (!scene || !config) return;
    entry = scene.furniture ? scene.furniture.get(PLOT_ID) : null;
    if (!entry) return;                 // 花园里没有这件家具 (老存档?) → 不管
    ensureFarmInteractions();
    createCropSprites();
    createBubble();
    // 首次进菜地时白送几份肥料 (只送一次, 由库里的 meta 记住)
    var store = hostStore();
    if (store && typeof store.ensureSeeded === 'function') {
      store.ensureSeeded().catch(function () { /* 送不到就算了 */ });
    }
    refresh();
  }

  /**
   * 菜畦的 interactions 里必须有这三个农活动作 —— 否则 RoomScene.performInteraction
   * 第一步就 return false, AI 走过去也干不了活。
   *
   * 【为什么还要在这里补一遍】种子里写了不算完 ——
   *   存档快照里那份 furniture 会把 entry.state.interactions 覆盖回去
   *   (RoomScene 同步后端状态那段), 老存档里存的是 `[]` → 光改种子不顶用。
   *   所以运行时再保证一次。
   */
  function ensureFarmInteractions() {
    if (!entry || !entry.state) return;
    var list = Array.isArray(entry.state.interactions) ? entry.state.interactions : [];
    var changed = false;
    for (var key in FARM_ACTIONS) {
      if (!Object.prototype.hasOwnProperty.call(FARM_ACTIONS, key)) continue;
      if (list.indexOf(key) < 0) { list.push(key); changed = true; }
    }
    if (changed) entry.state.interactions = list;
  }

  // ---------------------------------------------------------------- 作物层

  function createCropSprites() {
    for (var i = 0; i < config.slots; i += 1) {
      var sprite = scene.add
        .image(0, 0, SPRITE_KEY_PREFIX + config.sproutKey)
        .setOrigin(0.5, 1)
        .setScale(plotScale())      // 跟箱子同一个缩放 (贴图空间 → 世界像素)
        .setVisible(false);
      sprite.setDepth(plotDepth());
      cropSprites.push(sprite);
    }
  }

  /** 作物层要压在箱子上面, 但别压过人物 */
  function plotDepth() {
    if (!entry || !entry.state) return 3;
    var fp = entry.state.footprint || { y: 0, height: 0 };
    return (fp.y + fp.height) * 16 - 1;
  }

  /**
   * 箱子贴图的缩放比例 —— 作物贴图【必须】跟它一样。
   * 贴图是按 1618x768 的贴图空间烘焙的, 箱子在游戏里只显示 853x405 (scale 0.527),
   * 作物要是还按原尺寸摆, 372px 宽的菜会塞进 284px 宽的坑里, 6 棵的叶子连成一片。
   */
  function plotScale() {
    if (!entry || !entry.state) return 1;
    var layer = (entry.state.layers && entry.state.layers[0]) || {};
    var scale = Number((layer.transform || {}).scale) || 1;
    return scale;
  }

  /** 坑的世界坐标 (贴图归一化 → 世界像素) */
  function holeWorldPos(hole) {
    var sprite = entry.sprite;
    var scale = plotScale();
    var texW = config.targetSize[0];
    var texH = config.targetSize[1];
    var dispW = texW * scale;
    var dispH = texH * scale;
    // 箱子 sprite 的 origin 是 (0.5, 1) → 底边中心
    return {
      x: sprite.x + (hole.u - 0.5) * dispW,
      y: sprite.y - (1 - hole.v) * dispH,
    };
  }

  /** 这个阶段该用哪张贴图 */
  function textureForCrop(row, stageKey) {
    // 2026-12-20: 「播种」段不画苗 —— 画面上只有种子 (底图), 发芽后才出嫩芽
    if (stageKey === 'seed') return null;
    if (stageKey === 'sprout') return SPRITE_KEY_PREFIX + config.sproutKey;
    var art = config.cropArt ? config.cropArt[row.itemKey] : null;
    if (!art) return null;
    var key = stageKey === 'ripe' ? art.ripe : art.grow;
    return key ? SPRITE_KEY_PREFIX + key : null;
  }

  // ---------------------------------------------------------------- 提醒浮标

  var BUBBLE_STYLE = {
    water: { fill: 0x6fc7e8, stroke: 0x2f7f9e, text: '#0d3d52', label: '该浇水啦' },
    ready: { fill: 0xffcf6b, stroke: 0xc98a2b, text: '#5a3a08', label: '可以收啦' },
    fert: { fill: 0xb8dc86, stroke: 0x6f9b3d, text: '#2f4718', label: '可以施肥' },
  };

  function createBubble() {
    if (!scene) return;
    // 【两层】holder 管位置 (setBubble 里算好的), inner 只管上下浮动。
    // ⚠️ 别把 tween 直接挂在 holder 上 —— Phaser 的 tween 每帧都【写】目标的 y,
    //    会把算好的位置覆盖回 0, 浮标就飞到世界原点去了 (这个坑踩过)。
    var holder = scene.add.container(0, 0).setDepth(plotDepth() + 1).setVisible(false);
    var inner = scene.add.container(0, 0);
    var graphics = scene.add.graphics();
    var text = scene.add.text(0, 0, '', {
      fontFamily: 'ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif',
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#0d3d52',
    }).setOrigin(0.5, 0.5);
    inner.add([graphics, text]);
    holder.add(inner);
    bubble = { container: holder, inner: inner, graphics: graphics, text: text, style: null };
    // 轻轻上下浮动, 吸引注意 (只动 inner)
    scene.tweens.add({
      targets: inner,
      y: { from: 0, to: -8 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  function destroyBubble() {
    if (!bubble) return;
    if (bubble.container && bubble.container.active) bubble.container.destroy();
    bubble = null;
  }

  /** 重画提醒浮标 (kind = water / ready / fert, null = 不显示) */
  function setBubble(kind) {
    if (!bubble) return;
    if (!kind) {
      bubble.container.setVisible(false);
      bubble.style = null;
      return;
    }
    var style = BUBBLE_STYLE[kind];
    if (!style) return;
    if (bubble.style !== kind) {
      bubble.style = kind;
      bubble.text.setText(style.label).setColor(style.text);
      var w = bubble.text.width + 44;
      var h = 52;
      var g = bubble.graphics;
      g.clear();
      // 影子
      g.fillStyle(0x000000, 0.14);
      g.fillRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 20);
      // 底 + 描边
      g.fillStyle(style.fill, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 20);
      g.lineStyle(3, style.stroke, 1);
      g.strokeRoundedRect(-w / 2, -h / 2, w, h, 20);
      // 小尾巴 (指向箱子)
      g.fillStyle(style.fill, 1);
      g.beginPath();
      g.moveTo(-13, h / 2 - 2);
      g.lineTo(0, h / 2 + 17);
      g.lineTo(13, h / 2 - 2);
      g.closePath();
      g.fillPath();
    }
    // 位置: 放在【最高的那株作物】上面。
    // (原来固定放在箱体顶边 - 34, 可成熟菜的高度比箱顶还高 200 多 px,
    //  浮标就埋进菜叶里, 等于看不见。)
    var sprite = entry.sprite;
    var dispH = config.targetSize[1] * plotScale();
    var topY = sprite.y - dispH;
    for (var i = 0; i < cropSprites.length; i += 1) {
      var cs = cropSprites[i];
      if (!cs || !cs.visible) continue;
      var h = Number(cs.displayHeight) || ((Number(cs.height) || 0) * (Number(cs.scaleY) || 1));
      if (h && cs.y - h < topY) topY = cs.y - h;
    }
    bubble.container.setPosition(sprite.x, topY - 34);
    bubble.container.setVisible(true);
  }

  // ---------------------------------------------------------------- 读库 / 写库

  /** 读一次库, 把画面刷成库里的样子 */
  function refresh() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) {
      applyView(PLOT_IDLE, []);
      return Promise.resolve();
    }
    return Promise.all([
      store.getPlot(PLOT_ID),
      store.listCrops(PLOT_ID),
    ]).then(function (res) {
      var plot = res[0];
      var crops = res[1] || [];
      applyView(plot ? plot.state : PLOT_IDLE, crops);
      if (panelOpen()) renderPanel();
    }).catch(function (err) {
      console.warn('[菜畦] 读库失败', err);
    });
  }

  /** 把「地块状态 + 6 个坑」画出来 */
  function applyView(plotState, crops) {
    if (!entry) return;
    var catalog = hostCatalog();

    // 先扫一遍坑: 算出「是不是所有坑都还停在播种段」
    //   2026-12-20: 播种段用用户画的「已播种种植箱」底图 (土上画着种子);
    //   只要有一个坑发芽了, 就切回垄 (不然种子会跟嫩芽叠在一起)。
    var bySlot = {};
    for (var i = 0; i < crops.length; i += 1) {
      bySlot[crops[i].slotIndex] = crops[i];
    }
    var hasCrop = crops.length > 0;
    var allSeeding = hasCrop;
    for (var ci = 0; ci < crops.length; ci += 1) {
      var cst = catalog ? catalog.plotSlotState(crops[ci], Date.now()) : null;
      if (!cst || cst.stageKey !== 'seed') { allSeeding = false; break; }
    }

    // ① 底图
    var bottomAlias = config.bottoms[plotState] || config.bottoms.idle;
    if (allSeeding && config.bottoms.seeding) bottomAlias = config.bottoms.seeding;
    var bottomKey = SPRITE_KEY_PREFIX + bottomAlias;
    var layerId = (entry.state.layers && entry.state.layers[0] && entry.state.layers[0].id) || 'back';
    var bottomSprite = entry.layerSprites ? entry.layerSprites.get(layerId) : null;
    if (bottomSprite && scene.textures.exists(bottomKey)) {
      if (bottomSprite.texture.key !== bottomKey) bottomSprite.setTexture(bottomKey);
    }

    // ② 作物层
    var needWater = false;
    var ripeCount = 0;
    for (var s = 0; s < config.slots; s += 1) {
      var sprite = cropSprites[s];
      if (!sprite) continue;
      var row = bySlot[s];
      if (!row || !catalog) {
        sprite.setVisible(false);
        continue;
      }
      var st = catalog.plotSlotState(row, Date.now());
      // ⚠️ 2026-12-25 修 bug: 「熟没熟 / 渴不渴」必须在这里判, 不能放到贴图判定之后。
      //   播种段 (stageKey === 'seed') 没有作物贴图 —— textureForCrop 返回 null,
      //   老代码在这里 `continue` 就把 mature 判断整个跳过了, 而 allRipe 的初值是 true
      //   → 6 个坑全是刚播的种子 → allRipe 一直是 true → 一播完种就弹「可以收啦」(用户报的 bug)。
      if (st.mature) ripeCount += 1;
      if (st.needsWater) needWater = true;
      var tex = textureForCrop(row, st.stageKey);
      // 播种段没有作物贴图 → 这个坑先不画苗 (种子在底图上)
      if (!tex) { sprite.setVisible(false); continue; }
      if (scene.textures.exists(tex) && sprite.texture.key !== tex) {
        sprite.setTexture(tex);
      }
      var pos = holeWorldPos(config.holes[s]);
      sprite.setPosition(pos.x, pos.y);
      sprite.setScale(plotScale());   // 箱子被改过大小的话, 这里跟上
      sprite.setVisible(true);
    }

    // ③ 提醒
    //   判据从「所有坑都熟」改成「有坑熟了就提」—— 跟 describeStatus() 里
    //   `canHarvest = ripeCount > 0` 对齐: AI 那边认为能收了, 画面上也得有提示,
    //   不然会出现「AI 说可以收, 箱子上却没动静」。
    if (ripeCount > 0) setBubble('ready');
    else if (needWater) setBubble('water');
    else setBubble(null);
  }

  /** 查库 → 推进阶段 → 写回 → 刷新画面 */
  function advanceStages() {
    if (busy) return Promise.resolve();
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve();
    busy = true;
    var now = Date.now();
    return store.listCrops(PLOT_ID)
      .then(function (crops) {
        if (!crops || !crops.length) return null;
        var changed = [];
        for (var i = 0; i < crops.length; i += 1) {
          var next = catalog.plotAdvance(crops[i], now);
          if (next) changed.push(next);
        }
        if (!changed.length) return null;
        return store.saveCrops(changed);
      })
      .then(function () { return refresh(); })
      .catch(function (err) { console.warn('[菜畦] 推进失败', err); })
      .then(function () { busy = false; });
  }

  // ---------------------------------------------------------------- 操作

  /** 翻土 */
  function till() {
    var store = hostStore();
    if (!store) return Promise.resolve(false);
    busy = true;
    return store.setPlot(PLOT_ID, PLOT_TILLED)
      .then(function () { return refresh(); })
      .then(function () { busy = false; return true; })
      .catch(function (err) {
        console.warn('[菜畦] 翻土失败', err);
        busy = false;
        return false;
      });
  }

  /**
   * 播种: 只种【一个】坑 (2026-12-20: 六格各自种)。
   * @param {string} itemKey 品种 key
   * @param {number} slotIndex 坑位 0..5
   */
  function sow(itemKey, slotIndex) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var slot = Number(slotIndex);
    if (!Number.isInteger(slot) || slot < 0 || slot >= config.slots) return Promise.resolve(false);
    busy = true;
    var now = Date.now();
    var row = catalog.plotSow(itemKey, PLOT_ID, slot, now);
    if (!row) { busy = false; return Promise.resolve(false); }
    return store.saveCrops([row])
      .then(function () { return store.setPlot(PLOT_ID, PLOT_SOWN); })
      .then(function () { return refresh(); })
      .then(function () {
        busy = false;
        notice('第 ' + (slot + 1) + ' 个坑种下了');
        return true;
      })
      .catch(function (err) {
        console.warn('[菜畦] 播种失败', err);
        busy = false;
        return false;
      });
  }

  /** 浇水: 整块地 6 个坑一起放行 */
  function water() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    busy = true;
    var now = Date.now();
    return store.listCrops(PLOT_ID)
      .then(function (crops) {
        var changed = [];
        for (var i = 0; i < (crops || []).length; i += 1) {
          var next = catalog.plotWater(crops[i], now);
          if (next) changed.push(next);
        }
        if (!changed.length) return 0;
        return store.saveCrops(changed);
      })
      .then(function () { return refresh(); })
      .then(function () {
        busy = false;
        notice('浇好水啦，接着长');
        return true;
      })
      .catch(function (err) {
        console.warn('[菜畦] 浇水失败', err);
        busy = false;
        return false;
      });
  }

  /**
   * 施肥 —— 2026-12-23: 一份肥施一个坑, 缩短【当前阶段】时间 (不再增产)。
   *   @param {string} [fertKey] 肥料 key; 不传 = 普通肥
   *   @param {number} [onlySlot] 只施这一个坑 (面板点坑用); 不传 = 把所有能施的坑都施一遍
   */
  function fertilize(fertKey, onlySlot) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var key = fertKey || FERT_KEY;
    var def = catalog.FERT_BY_KEY ? catalog.FERT_BY_KEY[key] : null;
    if (!def) { notice('没有这种肥'); return Promise.resolve(false); }
    busy = true;
    var applied = 0;
    var limitSlot = (onlySlot === undefined || onlySlot === null) ? null : Number(onlySlot);
    return store.countOf(key)
      .then(function (have) {
        if (!have || have < 1) {
          notice('没有' + def.name + '了');
          return null;
        }
        return store.listCrops(PLOT_ID).then(function (crops) {
          var targets = [];
          for (var i = 0; i < (crops || []).length; i += 1) {
            if (limitSlot !== null && Number(crops[i].slotIndex) !== limitSlot) continue;
            if (targets.length >= have) break;
            var next = catalog.plotFertilize(crops[i], key);
            if (next) targets.push(next);
          }
          if (!targets.length) {
            notice(limitSlot !== null ? '这个坑这个阶段用过了' : '能施的坑都施过了');
            return null;
          }
          // 先扣肥料, 扣成功再写效果 (反了会白拿)
          return store.addItem(key, -targets.length).then(function () {
            return store.saveCrops(targets).then(function () {
              applied = targets.length;
              var cutH = 0;
              for (var t = 0; t < targets.length; t += 1) cutH += (targets[t].stageTimeCut || 0);
              notice(def.name + '施了 ' + targets.length + ' 个坑 (用了 ' + targets.length + ' 份)');
            });
          });
        });
      })
      .then(function () {
        if (!applied) { busy = false; return false; }
        return refresh();
      })
      .then(function (ok) {
        busy = false;
        if (ok === false) return false;
        return true;
      })
      .catch(function (err) {
        console.warn('[菜畦] 施肥失败', err);
        busy = false;
        return false;
      });
  }

  /**
   * 收获: 【只收熟的那些坑】(2026-12-20: 六格各自种, 不再要求全熟)。
   *   不同品种分别进库存; 收完的坑按各自品种决定「还有一轮」还是「这块坑空了」。
   */
  function harvest() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    busy = true;
    var now = Date.now();
    return store.listCrops(PLOT_ID)
      .then(function (crops) {
        if (!crops || !crops.length) return null;
        // 只挑熟的
        var ripe = [];
        for (var i = 0; i < crops.length; i += 1) {
          var st = catalog.plotSlotState(crops[i], now);
          if (st.mature) ripe.push(crops[i]);
        }
        if (!ripe.length) return null;

        // 按品种汇总产量 (每坑各算各的: 基础 yield + 自己的施肥加成)
        var plan = [];
        var byKey = {};
        for (var r = 0; r < ripe.length; r += 1) {
          var row = ripe[r];
          var qty = catalog.plotRowYield(row);
          if (!qty) continue;
          if (!byKey[row.itemKey]) {
            byKey[row.itemKey] = { key: row.itemKey, name: catalog.name(row.itemKey), qty: 0, slots: [] };
            plan.push(byKey[row.itemKey]);
          }
          byKey[row.itemKey].qty += qty;
          byKey[row.itemKey].slots.push(row.slotIndex);
        }
        if (!plan.length) return null;

        // 逐品种入库
        var chain = Promise.resolve();
        plan.forEach(function (p) {
          chain = chain.then(function () { return store.addItem(p.key, p.qty); });
        });
        return chain.then(function () {
          // 每个熟坑各自结算: 还有下一轮 → 退回发芽; 收完了 → 这个坑清空
          var keep = [];
          var removeSlots = [];
          ripe.forEach(function (row) {
            var after = catalog.plotAfterHarvest(row);
            if (after.done) removeSlots.push(row.slotIndex);
            else if (after.row) keep.push(after.row);
          });
          var p2 = keep.length ? store.saveCrops(keep) : Promise.resolve(0);
          return p2.then(function () {
            var p3 = removeSlots.length ? store.deleteCropSlots(PLOT_ID, removeSlots) : Promise.resolve(0);
            return p3.then(function () {
              // 全部坑都空了 → 地块回「未翻土」
              return store.listCrops(PLOT_ID).then(function (left) {
                if (left && left.length) return store.setPlot(PLOT_ID, PLOT_SOWN);
                return store.setPlot(PLOT_ID, PLOT_IDLE);
              });
            });
          }).then(function () {
            var summary = plan.map(function (p) { return p.qty + ' 个' + p.name; }).join('、');
            return { summary: summary, count: plan.length };
          });
        });
      })
      .then(function (result) {
        return refresh().then(function () {
          busy = false;
          if (result) notice('收下 ' + result.summary);
          return !!result;
        });
      })
      .catch(function (err) {
        console.warn('[菜畦] 收获失败', err);
        busy = false;
        return false;
      });
  }

  // ---------------------------------------------------------------- AI 视角 (S2b)

  /**
   * 菜畦现状 —— 给 AI 看的。
   *
   * 【为什么不能直接看画面】AI 是靠文字提示词行动的, 它看不见 Phaser 画面。
   *   那个「该浇水啦」的浮标是人眼看的, AI 一点都收不到。
   *   → 这里把现状算成文字 + 一个动作名, 宿主拼进提示词。
   *
   * 【算法在哪】modules/garden-catalog.js 的 plotStatus() —— 纯函数,
   *   沙盒通过 parent.GardenCatalog 调它, 全项目只有一份实现。
   *
   * @returns {Promise<object|null>} 现状快照; 读不到库就 null
   */
  function describeStatus() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog || typeof catalog.plotStatus !== 'function') {
      return Promise.resolve(null);
    }
    return Promise.all([
      store.getPlot(PLOT_ID),
      store.listCrops(PLOT_ID),
      store.listInventory(),
    ]).then(function (res) {
      var plot = res[0];
      var crops = res[1] || [];
      // 2026-12-23: 4 种肥各自的库存 → plotStatus 才知道哪种还能施
      var ferts = {};
      (res[2] || []).forEach(function (it) {
        if (it && String(it.cat) === 'fert') ferts[it.itemKey] = Number(it.qty) || 0;
      });
      var status = catalog.plotStatus(
        crops,
        plot ? plot.state : PLOT_IDLE,
        Date.now(),
        ferts
      );
      status.plotId = PLOT_ID;
      lastStatus = status;
      return status;
    }).catch(function (err) {
      console.warn('[菜畦] 读现状失败', err);
      return null;
    });
  }

  /**
   * 干一桩农活 —— 先看状态对不对得上, 再动手。
   * @param {string} action  water / fertilize / harvest
   * @param {string} [opts.fertilizer] 施肥用哪种肥 (2026-12-23); 不传 = 普通肥
   * @returns {Promise<object>} {ok, action, reason?, status?}
   */
  function runFarmAction(action, opts) {
    var want = FARM_ACTIONS[action];
    if (!want) return Promise.resolve({ ok: false, reason: 'unknown_action' });
    var fertKey = (opts && opts.fertilizer) || FERT_KEY;
    return describeStatus().then(function (status) {
      if (!status) return { ok: false, reason: 'no_status' };
      // 状态对不上就不干 —— AI 挑错了, 或者情况刚变 (免得白跑一趟还把地搞乱)
      var allowed = {
        water: status.needsWater,
        harvest: status.canHarvest,
        fertilize: status.canFertilize,
      };
      if (!allowed[want]) {
        return { ok: false, reason: 'not_needed', action: want, status: status };
      }
      var p = want === 'water' ? water()
        : (want === 'fertilize' ? fertilize(fertKey) : harvest());
      return p.then(function (done) {
        return { ok: !!done, action: want, fertilizer: fertKey, status: status };
      });
    });
  }

  /**
   * RoomScene 的钩子 —— 「人已经走到菜畦旁边了, 现在【真的干活】」。
   *
   * 【为什么干活不在 RoomScene 里】RoomScene 只管画面和走位,
   *   它不知道菜长到哪、库存里还有几份肥料 —— 那些都在库和品种库里。
   *   → 它只负责把人带过来, 活儿交给这里 (这里才有库的访问权)。
   *
   * 【动作表现先不做】不配 ACTION_POSES → 人只是走到菜畦旁边站住,
   *   干完活再站回原样 (等用户画好「浇水」素材再加姿势)。
   */
  function onFurnitureAction(detail) {
    if (!detail) return;
    if (detail.furnitureId !== PLOT_ID) return;
    var action = String(detail.interaction || '');
    if (!FARM_ACTIONS[action]) return;
    var actor = detail.actor || null;
    var sceneRef = detail.scene || scene;
    runFarmAction(action, { fertilizer: detail.fertilizer }).then(function (result) {
      if (sceneRef && typeof sceneRef.publishNotice === 'function') {
        var who = (actor && actor.state && actor.state.displayName) || '他';
        sceneRef.publishNotice(who + (result.ok
          ? (FARM_NOTICE[action] || ' 干完活了')
          : (FARM_FAIL[action] || ' 没干成')));
      }
      // 干完活人就回到站着 —— 别一直卡在「浇水」这个动作上。
      // ⚠️ 2026-12-24: 要【延迟一会儿】再还原。
      //   runFarmAction 是本地 IndexedDB 操作, 几毫秒就回来 → 动作刚摆出来就被
      //   restoreActorFootAnchor 抹掉, 用户只看见"闪一下" (实测 immediate=watering,
      //   700ms 后已经 idle 了)。留 1.4 秒让人看清她在浇水。
      var restore = function () {
        if (actor && sceneRef && typeof sceneRef.restoreActorFootAnchor === 'function') {
          sceneRef.restoreActorFootAnchor(actor);
        }
      };
      setTimeout(restore, 1400);
    });
  }

  // ---------------------------------------------------------------- 面板

  var CSS = [
    '#room-vegplot{position:fixed;inset:0;z-index:62;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-vegplot[hidden]{display:none;}',
    '#room-vegplot .vp-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 16% 10%,rgba(198,240,190,.55),transparent 52%),radial-gradient(circle at 88% 90%,rgba(255,226,170,.5),transparent 52%),rgba(74,66,58,.44);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-vegplot .vp-panel{position:relative;width:min(100%,460px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#fffdf6 0%,#f0f7e8 46%,#f6e6c8 100%);box-shadow:0 20px 50px rgba(84,92,70,.42),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(150,206,140,.5);overflow:hidden;}',
    '#room-vegplot .vp-panel.vp-anim{animation:vpPop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes vpPop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-vegplot .vp-panel::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.4;background-image:radial-gradient(circle at 13px 13px,rgba(160,206,140,.5) 2.4px,transparent 3px),radial-gradient(circle at 36px 36px,rgba(222,176,110,.55) 2.4px,transparent 3px),radial-gradient(circle at 36px 13px,rgba(255,255,255,.95) 1.3px,transparent 2px),radial-gradient(circle at 13px 36px,rgba(255,255,255,.95) 1.3px,transparent 2px);background-size:49px 49px;}',
    '#room-vegplot .vp-head{position:relative;display:flex;align-items:center;gap:8px;padding:13px 14px 12px 18px;background:linear-gradient(90deg,#a8dfa2 0%,#ffe1a6 76%,#ffe9cc 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-vegplot .vp-head::after{content:"";position:absolute;left:0;right:0;bottom:-8px;height:9px;pointer-events:none;background:radial-gradient(circle at 9px 0,#ffe3b4 6.5px,transparent 7.5px) repeat-x;background-size:19px 9px;opacity:.95;}',
    '#room-vegplot .vp-ico{width:19px;height:19px;flex:0 0 auto;color:#fff;filter:drop-shadow(0 1px 1px rgba(70,120,60,.45));}',
    '#room-vegplot .vp-ico svg{width:100%;height:100%;fill:currentColor;}',
    '#room-vegplot .vp-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#4d9a4a 0%,#b07b2e 62%,#c98a3c 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-vegplot .vp-title small{font-size:10.5px;font-weight:700;letter-spacing:.14em;margin-left:6px;color:#6f9a6a;-webkit-text-fill-color:#6f9a6a;}',
    '#room-vegplot .vp-badge{flex:0 0 auto;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.04em;color:#fff;background:linear-gradient(180deg,#9bbf7e,#6f9a52);box-shadow:0 2px 5px rgba(90,120,70,.3),inset 0 0 0 1.5px rgba(255,255,255,.55);}',
    '#room-vegplot .vp-badge.vp-busy{background:linear-gradient(180deg,#ffc98a,#e08f3c);}',
    '#room-vegplot .vp-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#8fd9a3,#4fb394);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(60,120,90,.4);cursor:pointer;}',
    '#room-vegplot .vp-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-vegplot .vp-close:active{transform:scale(.92);}',
    '#room-vegplot .vp-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:13px 13px 6px;overscroll-behavior:contain;}',
    '#room-vegplot .vp-sec{margin-bottom:13px;}',
    '#room-vegplot .vp-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-vegplot .vp-sec-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#e6f5e2);box-shadow:inset 0 0 0 1.5px #bfe3b4,0 1px 3px rgba(90,130,80,.2);}',
    '#room-vegplot .vp-sec-ico svg{width:13px;height:13px;fill:#63a857;}',
    '#room-vegplot .vp-sec-name{font-size:13.5px;font-weight:800;color:#4f8a4c;letter-spacing:.04em;}',
    '#room-vegplot .vp-sec-count{margin-left:auto;font-size:10.5px;color:#86a886;}',
    '#room-vegplot .vp-empty{padding:17px 14px;border-radius:16px;border:2px dashed #c3e3b8;background:linear-gradient(160deg,rgba(255,255,255,.84),rgba(238,248,232,.88));text-align:center;color:#6f9a6a;font-size:12.5px;line-height:1.8;}',
    '#room-vegplot .vp-empty b{display:block;font-size:14px;color:#4f8a4c;margin-bottom:4px;}',
    '#room-vegplot .vp-seeds{display:flex;flex-direction:column;gap:7px;}',
    '#room-vegplot .vp-seed{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:15px;background:linear-gradient(180deg,#ffffff 0%,#f2f9ec 100%);box-shadow:0 3px 8px rgba(110,140,96,.16),inset 0 0 0 1.5px #d3eac9;cursor:pointer;text-align:left;font-family:inherit;width:100%;}',
    '#room-vegplot .vp-seed.vp-picked{background:linear-gradient(180deg,#fffbee 0%,#ffeec6 100%);box-shadow:0 4px 12px rgba(190,150,70,.28),inset 0 0 0 2px #f0b95c;}',
    '#room-vegplot .vp-seed-ico{width:30px;height:30px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#e8f7e2);box-shadow:inset 0 0 0 1.5px #bfe3b4;}',
    '#room-vegplot .vp-seed-ico svg{width:16px;height:16px;fill:#5fa353;}',
    // 2026-12-25: 品种名 / 说明文字改成【上下两行】。
    //   以前两个 span 都是行内元素 → 「生菜90 小时 · 每坑 1 个 · 可收 2 次」全挤在一行,
    //   中间连空格都没有 (CSS 里给 .vp-seed-meta 写的 margin-top:2px 在行内元素上无效,
    //   说明作者本意就是上下两行)。
    //   顺带: .vp-seed-name 上的 white-space:nowrap + overflow:hidden + text-overflow:ellipsis
    //   也只有在块级元素上才生效, 改完长名字会被正确省略而不是撑破卡片。
    '#room-vegplot .vp-seed-main{flex:1 1 auto;min-width:0;}',
    '#room-vegplot .vp-seed-name{display:block;font-size:13.5px;font-weight:800;color:#456b41;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-vegplot .vp-seed-meta{display:block;margin-top:2px;font-size:10.5px;color:#8aa585;}',
    '#room-vegplot .vp-seed-pick{flex:0 0 auto;width:16px;height:16px;border-radius:50%;border:2px solid #c6dcc0;background:#fff;}',
    '#room-vegplot .vp-seed.vp-picked .vp-seed-pick{border-color:#e0a23f;background:radial-gradient(circle,#f0b95c 55%,#fff 60%);}',
    '#room-vegplot .vp-slots{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;}',
    '#room-vegplot .vp-slot{padding:8px 6px 7px;border-radius:13px;text-align:center;background:linear-gradient(180deg,#ffffff 0%,#f4f8ef 100%);box-shadow:0 2px 6px rgba(110,140,96,.14),inset 0 0 0 1.5px #dcecD2;}',
    '#room-vegplot .vp-slot.vp-slot-dry{background:linear-gradient(180deg,#eaf6fd 0%,#d4ecf7 100%);box-shadow:0 2px 6px rgba(90,140,170,.18),inset 0 0 0 1.5px #a8d8ee;}',
    '#room-vegplot .vp-slot.vp-slot-ripe{background:linear-gradient(180deg,#fff8e2 0%,#ffe6ac 100%);box-shadow:0 3px 9px rgba(190,150,60,.26),inset 0 0 0 1.5px #f3c878;}',
    '#room-vegplot .vp-slot-stage{font-size:12px;font-weight:800;color:#4e7f49;}',
    '#room-vegplot .vp-slot.vp-slot-dry .vp-slot-stage{color:#2f7f9e;}',
    '#room-vegplot .vp-slot.vp-slot-ripe .vp-slot-stage{color:#a8701a;}',
    // 2026-12-20: 每格显示自己的品种名 (六格可以种不同的菜)
    '#room-vegplot .vp-slot-name{font-size:11.5px;font-weight:800;color:#3f6b3a;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-vegplot .vp-slot-empty{border:2px dashed #c3e3b8;background:linear-gradient(160deg,rgba(255,255,255,.72),rgba(240,248,234,.78));cursor:pointer;}',
    '#room-vegplot .vp-slot-empty:active{transform:scale(.97);}',
    '#room-vegplot .vp-slot-time{margin-top:2px;font-size:10.5px;color:#93a88e;}',
    '#room-vegplot .vp-slot.vp-slot-dry .vp-slot-time{color:#5d95b0;}',
    '#room-vegplot .vp-slot.vp-slot-ripe .vp-slot-time{color:#b5822c;}',
    // 2026-12-22: 哪个坑施过肥 —— 坑格右上角一个小叶子
    '#room-vegplot .vp-slot.vp-slot-fert{position:relative;}',
    '#room-vegplot .vp-slot.vp-slot-fert::after{content:"🌱";position:absolute;top:2px;right:4px;font-size:10px;line-height:1;filter:drop-shadow(0 1px 0 rgba(255,255,255,.9));}',
    '#room-vegplot .vp-slot .vp-slot-fert-tag{font-size:9.5px;color:#6fa04a;font-weight:800;margin-top:1px;}',
    '#room-vegplot .vp-bar{position:relative;height:10px;border-radius:999px;background:rgba(150,180,130,.28);overflow:hidden;margin:9px 4px 0;}',
    '#room-vegplot .vp-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:linear-gradient(90deg,#8fd08a,#d9c05a);}',
    '#room-vegplot .vp-tip{margin:0 4px 10px;font-size:11px;color:#8fae88;line-height:1.65;}',
    '#room-vegplot .vp-foot{position:relative;display:flex;align-items:center;gap:8px;padding:9px 12px 12px;border-top:2px dashed rgba(150,206,140,.42);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(240,250,232,.88));}',
    '#room-vegplot .vp-fert{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;font-size:11px;color:#7d9c78;}',
    '#room-vegplot .vp-fert svg{width:15px;height:15px;fill:#7fae5f;flex:0 0 auto;}',
    '#room-vegplot .vp-fert b{color:#5d8a44;font-weight:800;}',
    '#room-vegplot .vp-action{flex:0 0 auto;padding:9px 16px;border:0;border-radius:999px;background:linear-gradient(90deg,#8fd08a,#ffc27a);color:#fff;font-size:12.5px;font-weight:800;letter-spacing:.04em;box-shadow:0 4px 10px rgba(120,170,100,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-vegplot .vp-action:active{transform:scale(.95);}',
    '#room-vegplot .vp-action[disabled]{opacity:.5;cursor:default;box-shadow:none;}',
    '#room-vegplot .vp-toast{position:absolute;left:50%;bottom:74px;transform:translateX(-50%);padding:8px 15px;border-radius:999px;background:rgba(58,74,50,.92);color:#fff;font-size:12px;font-weight:700;box-shadow:0 6px 16px rgba(50,60,40,.34);opacity:0;transition:opacity .2s ease,transform .2s ease;pointer-events:none;white-space:nowrap;}',
    '#room-vegplot .vp-toast.vp-show{opacity:1;transform:translateX(-50%) translateY(-6px);}',
    '@media (max-height:640px){#room-vegplot .vp-head{padding-top:11px;padding-bottom:10px;}#room-vegplot .vp-body{padding-top:10px;}}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById('room-vegplot-style')) return;
    var style = document.createElement('style');
    style.id = 'room-vegplot-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (els) return els;
    ensureStyle();
    var root = document.createElement('div');
    root.id = 'room-vegplot';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '菜畦');

    var backdrop = document.createElement('div');
    backdrop.className = 'vp-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'vp-panel';

    var head = document.createElement('div');
    head.className = 'vp-head';
    head.innerHTML =
      '<span class="vp-ico">' + svgIcon('seed') + '</span>'
      + '<span class="vp-title">菜畦<small>VEG PLOT</small></span>';
    var badge = document.createElement('span');
    badge.className = 'vp-badge';
    badge.id = 'vp-badge';
    badge.textContent = '未翻土';
    head.appendChild(badge);
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'vp-close';
    closeBtn.setAttribute('aria-label', '关闭菜畦');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'vp-body';
    body.id = 'vp-body';

    var toast = document.createElement('div');
    toast.className = 'vp-toast';
    toast.id = 'vp-toast';

    var foot = document.createElement('div');
    foot.className = 'vp-foot';
    var fert = document.createElement('div');
    fert.className = 'vp-fert';
    fert.id = 'vp-fert';
    var action = document.createElement('button');
    action.type = 'button';
    action.className = 'vp-action';
    action.id = 'vp-action';
    foot.appendChild(fert);
    foot.appendChild(action);

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(toast);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    document.body.appendChild(root);
    els = { root: root, panel: panel, body: body, badge: badge, fert: fert, action: action, toast: toast };
    return els;
  }

  function panelOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  function notice(text) {
    if (!els || !els.toast) return;
    var now = Date.now();
    if (now - lastNotice < 400) return;    // 连点别刷屏
    lastNotice = now;
    els.toast.textContent = text;
    els.toast.classList.add('vp-show');
    clearTimeout(notice._timer);
    notice._timer = setTimeout(function () {
      if (els && els.toast) els.toast.classList.remove('vp-show');
    }, 2200);
  }

  /** 面板内容 */
  function renderPanel() {
    if (!panelOpen()) return;
    var store = hostStore();
    var catalog = hostCatalog();
    var body = els.body;
    var badge = els.badge;
    var fertBox = els.fert;
    var actionBtn = els.action;
    // 渲染序号: 后发起的这次说了算, 早先那次的异步结果作废。
    // (面板是异步渲染的 —— 先清空, 读完库再画; 两次渲染交叠会叠出重复内容)
    var seq = ++renderSeq;

    if (!store || !catalog) {
      badge.textContent = '未连接';
      badge.classList.add('vp-busy');
      body.innerHTML = '<div class="vp-empty"><b>库存库没连上</b>'
        + '菜畦的收成记在 330 的库存库 (GardenDB) 里，<br>回 330 主界面再打开小屋就能用了。</div>';
      fertBox.innerHTML = '';
      actionBtn.textContent = '知道了';
      actionBtn.onclick = close;
      return;
    }

    Promise.all([
      store.getPlot(PLOT_ID),
      store.listCrops(PLOT_ID),
      store.listInventory(),
    ]).then(function (res) {
      if (seq !== renderSeq) return;   // 已经有更新的那次渲染了, 这次作废
      var plot = res[0];
      var crops = res[1] || [];
      // 2026-12-23: 肥料有 4 种, 各存各的
      var ferts = {};
      (res[2] || []).forEach(function (it) {
        if (it && String(it.cat) === 'fert') ferts[it.itemKey] = Number(it.qty) || 0;
      });
      var plotState = plot ? plot.state : PLOT_IDLE;
      drawPanel(plotState, crops, ferts, catalog);
    }).catch(function (err) {
      console.warn('[菜畦] 面板读库失败', err);
    });
  }

  /** 点空坑 → 把当前选中的品种种进去; 点已种的坑 → 用当前选中的肥 */
  function plantInto(slotIndex) {
    if (busy) return;
    var store = hostStore();
    if (!store) return;
    // 已种的坑 = 施肥 (2026-12-23)
    store.listCrops(PLOT_ID).then(function (crops) {
      var row = null;
      for (var i = 0; i < (crops || []).length; i += 1) {
        if (Number(crops[i].slotIndex) === Number(slotIndex)) { row = crops[i]; break; }
      }
      if (row) {
        fertilize(selectedFertKey, slotIndex).then(function () { renderPanel(); });
      } else {
        sow(selectedItemKey, slotIndex).then(function () { renderPanel(); });
      }
    }).catch(function () { /* ignore */ });
  }

  function drawPanel(plotState, crops, ferts, catalog) {
    var body = els.body;
    var badge = els.badge;
    var fertBox = els.fert;
    var actionBtn = els.action;
    var now = Date.now();
    var fertMap = ferts || {};
    var fertCount = 0;
    if (catalog && catalog.FERT) {
      for (var fi = 0; fi < catalog.FERT.length; fi += 1) {
        fertCount += (Number(fertMap[catalog.FERT[fi].key]) || 0);
      }
    }

    // 【自己清一次】renderPanel 是异步的, 两次渲染交叠时, 后一次会把内容【追加】
    // 到前一次上面 → 6 个坑格变 12 个。谁来画谁先清。
    body.innerHTML = '';
    badge.classList.remove('vp-busy');

    // 【2026-12-20 修】以前这里的条件是 `plotState === PLOT_IDLE || !crops.length`,
    //   可「刚翻完土」正好就是【没有作物】的状态 → 被当成「未翻土」,
    //   面板永远停在「翻 土」, 下面那个「选种 + 播种」的分支永远走不到
    //   (用户 2026-12-20 实测:「我要浇水翻土这些操作有没有按钮可以点?」→ 翻完土就卡住了)。
    //   现在按【地块状态】分, 不按「有没有作物」分。
    var noCrops = !crops.length;
    if (noCrops && plotState !== PLOT_TILLED) {
      badge.textContent = '未翻土';
      body.innerHTML = '<div class="vp-empty"><b>这块地还没翻土</b>'
        + '翻好了土才能播种。<br>翻一次土能种一茬，收完再翻一次。</div>';
      fertBox.innerHTML = fertHtml(fertCount, 0);
      actionBtn.textContent = '翻 土';
      actionBtn.disabled = false;
      actionBtn.onclick = function () { till().then(function () { renderPanel(); }); };
      return;
    }

    // footer 的「肥料 N 份」标签 (2026-12-25): 施肥段搬去 body 之后,
    // footer 只剩这个标签 + 主按钮。以前只有「未翻土」分支设过它,
    // 翻土后就是空的 —— 顺手补上。
    fertBox.innerHTML = fertHtml(fertCount, 0);

    // ---- 2026-12-20: 六个坑各自一份 (可以种不同的菜) ----
    var bySlot = {};
    for (var i = 0; i < crops.length; i += 1) bySlot[crops[i].slotIndex] = crops[i];

    var emptySlots = [];
    for (var s = 0; s < config.slots; s += 1) if (!bySlot[s]) emptySlots.push(s);

    var states = {};
    var ripeCount = 0;
    var dryCount = 0;
    var fertUsed = 0;
    var fertPending = 0;
    var names = [];
    for (var k = 0; k < crops.length; k += 1) {
      var row = crops[k];
      var st = catalog.plotSlotState(row, now);
      states[row.slotIndex] = st;
      if (st.mature) ripeCount += 1;
      if (st.needsWater) dryCount += 1;
      fertUsed = Math.max(fertUsed, st.fertCount || 0);
      // 混合种植: 只要还有坑的【当前阶段】还能施就算能施
      var usedList = (st.fertUsed && st.fertUsed[st.stageKey]) || [];
      var usableTypes = 0;
      if (catalog.FERT) {
        for (var ft = 0; ft < catalog.FERT.length; ft += 1) {
          var fd = catalog.FERT[ft];
          if ((Number(fertMap[fd.key]) || 0) <= 0) continue;
          if (fd.unlimited || usedList.indexOf(fd.key) < 0) usableTypes += 1;
        }
      }
      if (usableTypes > 0) fertPending += 1;
      if (st.def && names.indexOf(st.def.name) < 0) names.push(st.def.name);
    }

    badge.textContent = noCrops ? '已翻土' : '已播种';

    // ---- ① 六个坑 (每格写自己的品种 + 状态) ----
    var sec = document.createElement('div');
    sec.className = 'vp-sec';
    var nameLine = names.length > 1 ? (names.length + ' 样') : (names[0] || '');
    sec.innerHTML = '<div class="vp-sec-head"><span class="vp-sec-ico">' + svgIcon('seed') + '</span>'
      + '<span class="vp-sec-name">这块地</span>'
      + '<span class="vp-sec-count">' + crops.length + ' / ' + config.slots + ' 个坑种了'
      + (nameLine ? ' · ' + escapeHtml(nameLine) : '') + '</span></div>';

    var grid = document.createElement('div');
    grid.className = 'vp-slots';
    for (var si = 0; si < config.slots; si += 1) {
      var cell = document.createElement('div');
      var st2 = states[si];
      if (!st2) {
        cell.className = 'vp-slot vp-slot-empty';
        cell.innerHTML = '<div class="vp-slot-stage">空坑</div><div class="vp-slot-time">点这里种</div>';
        cell.addEventListener('click', plantInto.bind(null, si));
        grid.appendChild(cell);
        continue;
      }
      var cls = 'vp-slot';
      if (st2.mature) cls += ' vp-slot-ripe';
      else if (st2.needsWater) cls += ' vp-slot-dry';
      // 2026-12-23: 这个阶段施过肥的坑标出来 (以前是「施过肥」一个总数, 看不出阶段)
      var usedHere = (st2.fertUsed && st2.fertUsed[st2.stageKey]) || [];
      if (usedHere.length) cls += ' vp-slot-fert';
      cell.className = cls;
      var stageText = st2.mature ? '成熟' : st2.stageName;
      var timeText = st2.mature ? '可以收' : (st2.needsWater ? '需浇水' : '还有 ' + fmtHours(st2.remainHours));
      var fertTag = '';
      if (usedHere.length) {
        var tags = usedHere.map(function (fk) {
          var fd = catalog.FERT_BY_KEY ? catalog.FERT_BY_KEY[fk] : null;
          return fd ? fd.short : fk;
        });
        fertTag = '<div class="vp-slot-fert-tag">已施 ' + escapeHtml(tags.join('/')) + '</div>';
      }
      cell.innerHTML = '<div class="vp-slot-name">' + escapeHtml(st2.def ? st2.def.name : '作物') + '</div>'
        + '<div class="vp-slot-stage">' + stageText + '</div>'
        + fertTag
        + '<div class="vp-slot-time">' + timeText + '</div>';
      // 点已种的坑 = 用当前选中的肥施这个坑
      if (!st2.mature) cell.addEventListener('click', plantInto.bind(null, si));
      grid.appendChild(cell);
    }
    sec.appendChild(grid);

    // 本轮进度条 (按整块地平均)
    var totalH = 0;
    var doneH = 0;
    for (var pi = 0; pi < crops.length; pi += 1) {
      var ps = states[crops[pi].slotIndex];
      if (!ps) continue;
      // 2026-12-23: 用 effStageHours (扣过肥的有效时长) 当分母, 施肥后进度才对得上
      var effH = (ps.effStageHours !== undefined) ? ps.effStageHours : (ps.stageHours || 0);
      totalH += effH;
      doneH += ps.mature ? effH : Math.min(ps.elapsedHours || 0, effH);
    }
    var pct = totalH > 0 ? Math.max(0, Math.min(1, doneH / totalH)) : 0;
    var bar = document.createElement('div');
    bar.className = 'vp-bar';
    bar.innerHTML = '<i style="width:' + (pct * 100).toFixed(1) + '%"></i>';
    sec.appendChild(bar);
    body.appendChild(sec);

    // ---- ② 选种 (还有空坑时才出现) ----
    if (emptySlots.length) {
      var secSeed = document.createElement('div');
      secSeed.className = 'vp-sec';
      secSeed.innerHTML = '<div class="vp-sec-head"><span class="vp-sec-ico">' + svgIcon('seed') + '</span>'
        + '<span class="vp-sec-name">种点什么</span>'
        + '<span class="vp-sec-count">还剩 ' + emptySlots.length + ' 个空坑</span></div>';
      var list = document.createElement('div');
      list.className = 'vp-seeds';
      var vegCrops = catalog.CROPS.filter(function (c) { return c.cat === 'veg'; });
      vegCrops.forEach(function (c) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vp-seed' + (c.key === selectedItemKey ? ' vp-picked' : '');
        btn.setAttribute('data-key', c.key);
        btn.innerHTML = '<span class="vp-seed-ico">' + svgIcon('seed') + '</span>'
          + '<span class="vp-seed-main"><span class="vp-seed-name">' + escapeHtml(c.name) + '</span>'
          + '<span class="vp-seed-meta">' + c.growHours + ' 小时 · 每坑 ' + c.yield + ' 个 · 可收 '
          + c.regrow + ' 次</span></span>'
          + '<span class="vp-seed-pick"></span>';
        btn.addEventListener('click', function () {
          selectedItemKey = c.key;
          renderPanel();
        });
        list.appendChild(btn);
      });
      secSeed.appendChild(list);
      var tip0 = document.createElement('p');
      tip0.className = 'vp-tip';
      tip0.textContent = '选好品种，再点上面的空坑 —— 每个坑可以种不一样的。';
      secSeed.appendChild(tip0);
      body.appendChild(secSeed);
    }

    // ---- ③ 提示 ----
    var tip = document.createElement('p');
    tip.className = 'vp-tip';
    if (ripeCount) tip.textContent = '有 ' + ripeCount + ' 个坑熟了 —— 点「收获」只收熟的那些。';
    else if (dryCount) tip.textContent = '有 ' + dryCount + ' 个坑渴了，时间停在原地。浇一次就接着长。';
    else if (crops.length) tip.textContent = '正在长，阶段走完会自动停下等你浇水。';
    else tip.textContent = '选好品种，点空坑种下去。';
    body.appendChild(tip);

    // ---- ④ 肥料: 4 种各一份库存, 点一种选中, 再点坑施 ----
    // ⚠️ 2026-12-25 修: 这里以前用的是 els.fert —— 那是【footer 里「肥料 N 份」那个小标签】
    //   (CSS: .vp-fert{display:flex;flex:1 1 auto;min-width:0;font-size:11px}), 宽度只有 footer 的一小半。
    //   施肥段 (标题 + 4 张肥料卡) 全塞进去 → 「施肥」被压成竖排、肥料卡挤成窄列,
    //   还跟旁边「正在长…」按钮叠在一起 (窄屏 390px 下尤其明显)。
    //   现在改成跟「这块地」「种点什么」一样, 建一个独立的 .vp-sec 放进 body。
    if (catalog.FERT && catalog.FERT.length) {
      var secFert = document.createElement('div');
      secFert.className = 'vp-sec';
      var head = document.createElement('div');
      head.className = 'vp-sec-head';
      head.innerHTML = '<span class="vp-sec-ico">' + svgIcon('seed') + '</span>'
        + '<span class="vp-sec-name">施肥</span>'
        + '<span class="vp-sec-count">选一种，再点坑</span>';
      secFert.appendChild(head);
      var frow = document.createElement('div');
      frow.className = 'vp-seeds';
      catalog.FERT.forEach(function (f) {
        var qty = Number(fertMap[f.key]) || 0;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'vp-seed' + (f.key === selectedFertKey ? ' vp-picked' : '');
        b.innerHTML = '<span class="vp-seed-main"><span class="vp-seed-name">' + escapeHtml(f.name)
          + ' × ' + qty + '</span>'
          + '<span class="vp-seed-meta">' + escapeHtml(f.desc || '') + ' · ' + (f.unlimited ? '不限次' : '每阶段 1 次') + '</span></span>'
          + '<span class="vp-seed-pick"></span>';
        b.disabled = qty <= 0;
        if (!qty) b.style.opacity = '.45';
        b.addEventListener('click', function () {
          selectedFertKey = f.key;
          renderPanel();
        });
        frow.appendChild(b);
      });
      secFert.appendChild(frow);
      body.appendChild(secFert);
    }

    // ---- ⑤ 主按钮: 有熟的→收获 / 有渴的→浇水 / 否则正在长 ----
    if (ripeCount) {
      actionBtn.textContent = '收 获 (' + ripeCount + ')';
      actionBtn.disabled = false;
      actionBtn.onclick = function () {
        actionBtn.disabled = true;
        harvest().then(function () { renderPanel(); });
      };
    } else if (dryCount) {
      actionBtn.textContent = '浇 水';
      actionBtn.disabled = false;
      actionBtn.onclick = function () {
        actionBtn.disabled = true;
        water().then(function () { renderPanel(); });
      };
    } else {
      actionBtn.textContent = '正在长…';
      actionBtn.disabled = true;
      actionBtn.onclick = null;
    }

    // 施肥: 施给所有能施的坑 (面板上的坑格也能单独点)
    var fertBtn = document.createElement('button');
    fertBtn.type = 'button';
    fertBtn.className = 'vp-action';
    fertBtn.style.cssText = 'display:block;margin:0 auto 6px;background:linear-gradient(90deg,#9ed08a,#d9c05a);';
    var canFert = fertCount > 0 && fertPending > 0 && crops.length > 0;
    if (fertPending === 0) fertBtn.textContent = '能施的坑都施过了';
    else if (fertCount <= 0) fertBtn.textContent = '没有肥料了';
    else fertBtn.textContent = '全 部 施 肥（' + (fertCount) + ' 份可用）';
    fertBtn.disabled = !canFert;
    fertBtn.addEventListener('click', function () {
      fertBtn.disabled = true;
      fertilize(selectedFertKey).then(function () { renderPanel(); });
    });
    body.appendChild(fertBtn);
  }

  function fertHtml(count, bonus) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16v2H4zM7 18c0-5 2-9 5-12 3 3 5 7 5 12H7z"/></svg>'
      + '<span>肥料 <b>' + count + '</b> 份' + (bonus > 0 ? ' · 每坑 +' + bonus : '') + '</span>';
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    els.root.hidden = false;
    els.panel.classList.remove('vp-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('vp-anim');
    // 白送肥料只送一次 (库里的 meta 记住送过了)。这里也调一次,
    // 保证不管从哪条路进菜畦都能拿到 —— 之前只有 onRoomReady 调, 别的入口拿不到。
    var seedStore = hostStore();
    if (seedStore && typeof seedStore.ensureSeeded === 'function') {
      seedStore.ensureSeeded().then(function () {
        if (panelOpen()) renderPanel();
      }).catch(function () { /* 送不到就算了 */ });
    }
    renderPanel();
    refresh();
  }

  function close() {
    if (!els) return;
    els.root.hidden = true;
  }

  function isOpen() {
    return panelOpen();
  }

  // ---------------------------------------------------------------- 事件

  global.addEventListener('room:open-panel', function (event) {
    var panel = event && event.detail && event.detail.panel;
    if (panel === 'vegplot') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen()) close();
  });

  global.RoomVegPlot = {
    open: open,
    close: close,
    isOpen: isOpen,
    onRoomReady: onRoomReady,
    onRoomCleanup: onRoomCleanup,
    // S2b: 给 RoomScene / RoomServiceClient 用的三个接口
    describeStatus: describeStatus,
    runFarmAction: runFarmAction,
    onFurnitureAction: onFurnitureAction,
    tick: function (sceneRef, delta) {
      if (!scene || sceneRef !== scene) return;
      tickAcc += Number(delta) || 0;
      if (tickAcc < TICK_MS) return;
      tickAcc = 0;
      // 🔴 2026-12-28 「动画在相机外就跳过」: 菜畦不在画面里就别去读库了。
      //   阶段推进是【按时间戳算】的 (store.plotAdvance(crop, now)), 晚几秒不影响结果。
      //   ⚠️ scene.spriteInCameraView 是 RoomScene.js 加的, 没有就照常跑。
      if (typeof scene.spriteInCameraView === 'function' && entry && entry.sprite) {
        if (!scene.spriteInCameraView(entry.sprite, 80)) return;
      }
      advanceStages();
    },
    // 给探针/调试用
    _debug: {
      till: till, sow: sow, water: water, fertilize: fertilize, harvest: harvest,
      refresh: refresh, advanceStages: advanceStages,
      state: function () {
        return {
          config: config,
          entry: !!entry,
          lastStatus: lastStatus,
          interactions: entry && entry.state ? entry.state.interactions : null,
          sprites: cropSprites.map(function (s) {
            return {
              visible: !!s.visible,
              texture: s.texture ? s.texture.key : null,
              x: Math.round(s.x),
              y: Math.round(s.y),
            };
          }),
          boxTop: entry ? Math.round(entry.sprite.y - config.targetSize[1] * plotScale()) : null,
          bubble: bubble
            ? {
                visible: !!bubble.container.visible,
                style: bubble.style,
                x: Math.round(bubble.container.x),
                y: Math.round(bubble.container.y),
              }
            : null,
        };
      },
    },
  };
})(window);
