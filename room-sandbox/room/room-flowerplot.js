// ============================================================
// room-sandbox/room/room-flowerplot.js
// 花箱 (S4 · 2026-12-21)
//
// 【用户定】
//   「我做的是两格一个的花箱, 我想横着放的花箱放两个, 竖着放的花箱一个」
//   「要单独放, 因为横着的打算放花园上方栅栏边, 竖的放左边」
//   「流程是: 未翻土花箱 → 翻土花箱 → 翻完土直接种幼苗 → 小叶 → 大叶
//     (这三个阶段的花苗全部品种通用), 然后开花各开各的」
//
// 【跟菜畦的区别】
//   · 三个【独立家具】, 各 2 个坑, 可以单独拖走 / 单独翻土 / 单独收
//   · 没有「播种」段 —— 花是买幼苗直接栽的 (用户原话「很多是幼苗直接种的」)
//   · 花苗三段 (幼苗/小叶/大叶) 全部品种通用, 只有「开花」各画各的
//
// 【库存】
//   花收下来进同一个 GardenStore 库存库, 给 S5 插花用。
// ============================================================

(function (global) {
  'use strict';

  var CONFIG_URL = 'room/assets/room-v2/config/flower-plot-config.json?v=fp1';
  var SPRITE_PREFIX = 'furniture-';
  var TICK_MS = 5000;
  var PLOT_TILLED = 'tilled';
  var PLOT_IDLE = 'idle';

  // 3 横 + 1 竖 (2026-12-22 用户要三个横的)
  var BOX_IDS = ['garden-flower-box-h1', 'garden-flower-box-h2', 'garden-flower-box-h3', 'garden-flower-box-v1'];

  var config = null;
  var configPromise = null;
  var scene = null;
  var boxes = [];          // [{id, orient, entry, sprites:[...], state}]
  var busy = false;
  var tickAcc = 0;
  var lastStatus = null;
  var panelOpen = false;
  var selectedFlower = 'flower_daisy';
  var selectedFertKey = 'fert_normal';   // 2026-12-23: 4 种肥, 面板里选中的那种
  // 2026-12-26: 拔花要两段确认 —— 记着「正等着确认拔哪个坑」
  var pullSlot = null;
  var pullTimer = null;

  // ---------------------------------------------------------------- 宿主

  function hostStore() {
    var w = (typeof window !== 'undefined') ? window : global;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) return w.parent.GardenStore;
    } catch (e) { /* ignore */ }
    return w.GardenStore || null;
  }

  function hostCatalog() {
    var w = (typeof window !== 'undefined') ? window : global;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenCatalog) return w.parent.GardenCatalog;
    } catch (e) { /* ignore */ }
    return w.GardenCatalog || null;
  }

  // ---------------------------------------------------------------- 配置

  function loadConfig() {
    if (config) return Promise.resolve(config);
    if (configPromise) return configPromise;
    configPromise = fetch(CONFIG_URL, { cache: 'no-cache' })
      .then(function (res) { return res.json(); })
      .then(function (data) { config = data; return data; })
      .catch(function (err) {
        console.warn('[花箱] 配置读不到', err);
        configPromise = null;
        return null;
      });
    return configPromise;
  }

  /** 这个箱子是横向还是竖向 */
  function orientOf(id) {
    return id.indexOf('-v') >= 0 ? 'v' : 'h';
  }

  function holesFor(orient) {
    return orient === 'v' ? (config.holesV || []) : (config.holesH || []);
  }

  function targetSizeFor(orient) {
    return orient === 'v' ? (config.targetSizeV || [600, 900]) : (config.targetSizeH || [1200, 600]);
  }

  /**
   * 底图: 只有【没翻过土】才用 idle, 其它状态一律用 tilled (土色深、翻过的)。
   * ⚠️ 以前写的是 `state === PLOT_TILLED ? 'tilled' : 'idle'`, 而种上苗之后地块状态是
   *    'sown' —— 于是幼苗被画在【未翻土】的浅色底图上, 看着像种在干土里 (用户 2026-12-23 实测)。
   */
  function bottomAlias(box, state) {
    var orient = box.orient;
    var map = (config.bottoms || {})[orient] || {};
    return (state === PLOT_IDLE || !state ? map.idle : map.tilled) || map.idle;
  }

  function plotScale(box) {
    var layer = (box.entry.state.layers && box.entry.state.layers[0]) || {};
    return Number((layer.transform || {}).scale) || 1;
  }

  function holeWorldPos(box, hole) {
    var sprite = box.entry.sprite;
    var scale = plotScale(box);
    var ts = targetSizeFor(box.orient);
    var dispW = ts[0] * scale;
    var dispH = ts[1] * scale;
    return {
      x: sprite.x + (hole.u - 0.5) * dispW,
      y: sprite.y - (1 - hole.v) * dispH,
    };
  }

  // ---------------------------------------------------------------- 挂接

  function onRoomReady(sceneRef) {
    detach();
    if (!sceneRef || sceneRef.currentRoomId !== 'garden') return;
    scene = sceneRef;
    loadConfig().then(function () {
      if (scene !== sceneRef) return;
      attach();
    });
  }

  function onRoomCleanup() { detach(); }

  function detach() {
    boxes.forEach(function (b) {
      destroyBoxBubble(b);
      (b.sprites || []).forEach(function (s) { if (s && s.active) s.destroy(); });
    });
    boxes = [];
    scene = null;
    tickAcc = 0;
    panelOpen = false;
  }

  function attach() {
    if (!scene || !config) return;
    boxes = [];
    BOX_IDS.forEach(function (id) {
      var entry = scene.furniture ? scene.furniture.get(id) : null;
      if (!entry) return;
      var orient = orientOf(id);
      var holes = holesFor(orient);
      var sprites = [];
      for (var i = 0; i < holes.length; i += 1) {
        var sp = scene.add.image(0, 0, SPRITE_PREFIX + 'v2-veg-sprout')
          .setOrigin(0.5, 1)
          .setScale(plotScale({ entry: entry, orient: orient }))
          .setVisible(false);
        sp.setDepth((entry.state.footprint.y + entry.state.footprint.height) * 16 - 1);
        sprites.push(sp);
      }
      var box = { id: id, orient: orient, entry: entry, sprites: sprites };
      boxes.push(box);
      createBoxBubble(box);
      ensureInteractions(entry);
      applyBottom({ entry: entry, orient: orient }, entry.state.textureState || 'idle');
    });
    if (!boxes.length) return;
    refresh();
  }

  /** 花箱的 interactions 里必须有这四个农活 */
  function ensureInteractions(entry) {
    var list = Array.isArray(entry.state.interactions) ? entry.state.interactions : [];
    ['till', 'water', 'fertilize', 'harvest'].forEach(function (k) {
      if (list.indexOf(k) < 0) list.push(k);
    });
    entry.state.interactions = list;
  }

  function applyBottom(box, state) {
    var alias = bottomAlias(box, state);
    var key = SPRITE_PREFIX + alias;
    var layerId = (box.entry.state.layers && box.entry.state.layers[0] && box.entry.state.layers[0].id) || 'back';
    var sprite = box.entry.layerSprites ? box.entry.layerSprites.get(layerId) : null;
    if (sprite && scene.textures.exists(key) && sprite.texture.key !== key) sprite.setTexture(key);
  }

  // ---------------------------------------------------------------- 读库 / 画

  function refresh() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog || !boxes.length) return Promise.resolve();
    return Promise.all(boxes.map(function (b) {
      return Promise.all([store.getPlot(b.id), store.listCrops(b.id)]);
    })).then(function (all) {
      all.forEach(function (res, i) {
        var b = boxes[i];
        var plot = res[0];
        var crops = res[1] || [];
        var st = plot ? plot.state : PLOT_IDLE;
        b.state = st;
        b.crops = crops;
        applyBottom(b, st);
        drawCrops(b, crops, catalog);
        updateBoxBubble(b, crops, catalog);
      });
      if (panelOpen && !panelTouched) renderPanel();
    }).catch(function (err) { console.warn('[花箱] 读库失败', err); });
  }

  function drawCrops(box, crops, catalog) {
    var bySlot = {};
    crops.forEach(function (c) { bySlot[c.slotIndex] = c; });
    var holes = holesFor(box.orient);
    for (var s = 0; s < holes.length; s += 1) {
      var sprite = box.sprites[s];
      if (!sprite) continue;
      var row = bySlot[s];
      if (!row) { sprite.setVisible(false); continue; }
      var st = catalog.plotSlotState(row, Date.now());
      var tex = textureForCrop(row, st.stageKey);
      if (!tex || !scene.textures.exists(tex)) { sprite.setVisible(false); continue; }
      if (sprite.texture.key !== tex) sprite.setTexture(tex);
      var pos = holeWorldPos(box, holes[s]);
      sprite.setPosition(pos.x, pos.y);
      // 2026-12-24 用户:「横向花箱里的花, 成熟植株也很小, 那个花开了就做大一点」
      //   贴图本身开花只比幼苗大 280/220 = 1.27 倍, 同一个 scale 画出来几乎一样大。
      //   所以按【阶段】给倍率: 幼苗 1 / 小叶 1.05 / 大叶 1.12 / 开花 1.9。
      //   原点 (0.5, 1) = 土面, 放大是往上长, 不会扎进土里。
      sprite.setScale(plotScale(box) * stageScaleOf(st.stageKey));
      sprite.setVisible(true);
    }
  }

  /** 各阶段的显示倍率 (用户 2026-12-24 要「花开做大一点」)
   *   贴图本身开花只比幼苗大 280/220 = 1.27 倍, 同一个 scale 画出来几乎一样大。
   *   2.2 = 用户亲手挑的档 (对比图里最大那副, 原话「我就喜欢第三副图的大小,
   *         最大那副, 就用那个吧, 花看得清楚」)。播报条本来取「最高那棵花」,
   *         花变大后它自动跟着升高, 不会被挡。 */
  var STAGE_SCALE = { sprout: 1, leaf: 1.05, bigleaf: 1.12, bloom: 2.2, ripe: 2.2 };
  function stageScaleOf(stageKey) {
    return STAGE_SCALE[stageKey] || 1;
  }

  /** 这个阶段用哪张图 (花苗三段通用, 开花各画各的) */
  function textureForCrop(row, stageKey) {
    if (stageKey === 'sprout') return SPRITE_PREFIX + 'v2-flower-seedling';
    if (stageKey === 'leaf') return SPRITE_PREFIX + 'v2-flower-small-leaf';
    if (stageKey === 'bigleaf') return SPRITE_PREFIX + 'v2-flower-big-leaf';
    // 开花 / 成熟都用同一张「开花」图 (花开到最盛就是能收的时候)
    if (stageKey === 'bloom' || stageKey === 'ripe') {
      var key = String(row.itemKey || '').replace(/^flower_/, '');
      return SPRITE_PREFIX + 'v2-flower-bloom-' + key;
    }
    return null;
  }

  // ---------------------------------------------------------------- 提醒浮标
  // 2026-12-24: 菜畦早就有「该浇水啦 / 可以收啦」的场景浮标, 花箱一直没有 ——
  //   用户实测: 「菜箱子的菜渴了有提示, 花箱子的花渴了一概没有提示」。
  //   花箱是 4 个【独立家具】, 所以每个箱子各挂一个浮标 (不能 4 个箱子共用一个)。

  var BUBBLE_STYLE = {
    water: { fill: 0x6fc7e8, stroke: 0x2f7f9e, text: '#0d3d52', label: '该浇水啦' },
    ready: { fill: 0xffcf6b, stroke: 0xc98a2b, text: '#5a3a08', label: '可以收啦' },
  };

  /** 箱子底图那一层的深度 (跟菜畦 plotDepth 同一套算法) */
  function boxDepth(box) {
    var fp = (box.entry && box.entry.state && box.entry.state.footprint) || { y: 0, height: 0 };
    return (fp.y + fp.height) * 16 - 1;
  }

  /**
   * 两层容器: holder 管位置, inner 只管上下浮动。
   * ⚠️ tween 别挂在 holder 上 —— Phaser 的 tween 每帧【写】目标的 y,
   *    会把 setBoxBubble 算好的位置覆盖成 0, 浮标飞到世界原点。
   */
  function createBoxBubble(box) {
    if (!scene) return;
    var holder = scene.add.container(0, 0).setDepth(boxDepth(box) + 1).setVisible(false);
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
    var tween = scene.tweens.add({
      targets: inner,
      y: { from: 0, to: -8 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    box.bubble = { container: holder, inner: inner, graphics: graphics, text: text, style: null, tween: tween };
  }

  function destroyBoxBubble(box) {
    if (!box || !box.bubble) return;
    var b = box.bubble;
    box.bubble = null;
    if (b.tween && b.tween.stop) b.tween.stop();
    if (b.container && b.container.active) b.container.destroy();
  }

  /** 重画提醒浮标 (kind = water / ready, null = 不显示) */
  function setBoxBubble(box, kind) {
    var b = box && box.bubble;
    if (!b) return;
    if (!kind) {
      b.container.setVisible(false);
      b.style = null;
      return;
    }
    var style = BUBBLE_STYLE[kind];
    if (!style) return;
    if (b.style !== kind) {
      b.style = kind;
      b.text.setText(style.label).setColor(style.text);
      var w = b.text.width + 44;
      var h = 52;
      var g = b.graphics;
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
    // 位置: 箱子中心正上方, 再让过【最高的那棵花】
    // (横箱只有 600*scale 高, 但开花后花会高出箱顶一大截, 不放过高就埋进花里了)
    var sprite = box.entry.sprite;
    var dispH = targetSizeFor(box.orient)[1] * plotScale(box);
    var topY = sprite.y - dispH;
    var list = box.sprites || [];
    for (var i = 0; i < list.length; i += 1) {
      var cs = list[i];
      if (!cs || !cs.visible) continue;
      var hh = Number(cs.displayHeight) || ((Number(cs.height) || 0) * (Number(cs.scaleY) || 1));
      if (hh && cs.y - hh < topY) topY = cs.y - hh;
    }
    b.container.setPosition(sprite.x, topY - 34);
    b.container.setVisible(true);
  }

  /**
   * 按这个箱子的坑位状态决定浮标: 有花才提, 全熟 → 可以收啦, 有渴的 → 该浇水啦。
   * 优先级跟菜畦一致: 能收了比渴了更值得先说 (菜畦就是 allRipe 先判)。
   */
  function updateBoxBubble(box, crops, catalog) {
    if (!box.bubble) return;
    if (!catalog || !crops || !crops.length) { setBoxBubble(box, null); return; }
    var now = Date.now();
    var hasCrop = false;
    var anyRipe = false;
    var needWater = false;
    for (var i = 0; i < crops.length; i += 1) {
      var cs = catalog.plotSlotState(crops[i], now);
      if (!cs) continue;
      hasCrop = true;
      if (cs.mature) anyRipe = true;
      if (cs.needsWater) needWater = true;
    }
    // 🔴 2026-12-28 用户实测:「有的花成熟了也没有收获提示」。
    //    根因: 以前要求【全部坑都熟】(allRipe) 才提示「可以收啦」——
    //    4 个坑里只要有一棵还在长, 那几棵已经开好的花就一直挂着「可以收」却
    //    没有任何提示。现在只要【有一棵熟】就提示 (跟菜畦的 canHarvest 一个判据:
    //    「有熟的就能收」)。
    if (anyRipe && hasCrop) setBoxBubble(box, 'ready');
    else if (needWater) setBoxBubble(box, 'water');
    else setBoxBubble(box, null);
  }

  // ---------------------------------------------------------------- 操作

  function tillBox(box) {
    var store = hostStore();
    if (!store) return Promise.resolve(false);
    return store.setPlot(box.id, PLOT_TILLED)
      .then(function () { return refresh(); })
      .then(function () { return true; })
      .catch(function (err) { console.warn('[花箱] 翻土失败', err); return false; });
  }

  /** 栽一棵苗 (花是幼苗直接种, 播种即浇水) */
  function plantBox(box, itemKey, slotIndex) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var slot = Number(slotIndex);
    if (!Number.isInteger(slot) || slot < 0 || slot >= config.slotsPerBox) return Promise.resolve(false);
    var now = Date.now();
    // 2026-12-26: 只有【空坑】能种。
    //   saveCrops 是按 (plotId, slotIndex) upsert —— 往已占的坑里种 = 直接覆盖,
    //   正在开花的那棵就没了 (用户 2026-12-26 实测: 点了无尽夏的坑, 立刻被换成雏菊)。
    //   规矩: 想换花先点「拔掉」。
    return store.listCrops(box.id).then(function (crops) {
      var occupied = (crops || []).some(function (c) { return Number(c.slotIndex) === slot; });
      if (occupied) return false;
      var row = catalog.plotSow(itemKey, box.id, slot, now);
      if (!row) return false;
      return store.saveCrops([row])
        .then(function () { return store.setPlot(box.id, 'sown'); })
        .then(function () { return refresh(); })
        .then(function () { return true; });
    })
      .catch(function (err) { console.warn('[花箱] 栽苗失败', err); return false; });
  }

  function waterBox(box) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var now = Date.now();
    return store.listCrops(box.id).then(function (crops) {
      var changed = [];
      (crops || []).forEach(function (c) {
        var next = catalog.plotWater(c, now);
        if (next) changed.push(next);
      });
      if (!changed.length) return 0;
      return store.saveCrops(changed);
    }).then(function () { return refresh(); }).then(function () { return true; })
      .catch(function (err) { console.warn('[花箱] 浇水失败', err); return false; });
  }

  /**
   * 施肥 —— 2026-12-23: 一份肥施一个坑, 缩短【当前阶段】时间 (不再增产)。
   *   @param {string} [fertKey] 肥料 key; 不传 = 普通肥
   *   @param {string} [boxId]   只施这个箱子; 不传 = 四个箱子都能施
   *   @param {number} [onlySlot] 只施这个坑 (面板点坑用)
   */
  function fertilizeBox(box, fertKey, onlySlot) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var key = fertKey || 'fert_normal';
    var def = catalog.FERT_BY_KEY ? catalog.FERT_BY_KEY[key] : null;
    if (!def) { notice('没有这种肥'); return Promise.resolve(false); }
    var limitSlot = (onlySlot === undefined || onlySlot === null) ? null : Number(onlySlot);
    return store.countOf(key).then(function (have) {
      if (!have || have < 1) { notice('没有' + def.name + '了'); return null; }
      var boxesToDo = box ? [box] : boxes;
      var applied = 0;
      var chain = Promise.resolve();
      boxesToDo.forEach(function (b) {
        chain = chain.then(function () {
          return store.listCrops(b.id).then(function (crops) {
            var targets = [];
            (crops || []).forEach(function (c) {
              if (limitSlot !== null && Number(c.slotIndex) !== limitSlot) return;
              if (targets.length >= have - applied) return;
              var next = catalog.plotFertilize(c, key);
              if (next) targets.push(next);
            });
            if (!targets.length) return 0;
            applied += targets.length;
            return store.addItem(key, -targets.length).then(function () {
              return store.saveCrops(targets);
            }).then(function () { return targets.length; });
          });
        });
      });
      return chain.then(function () {
        if (!applied) { notice(limitSlot !== null ? '这个坑这个阶段用过了' : '能施的坑都施过了'); return null; }
        notice(def.name + '施了 ' + applied + ' 个坑');
        return applied;
      });
    }).then(function (r) { return refresh().then(function () { return !!r; }); })
      .catch(function (err) { console.warn('[花箱] 施肥失败', err); return false; });
  }

  /**
   * 这个坑现在还能不能施 (2026-12-26)。
   *   规则跟上面「能施的坑」那套一样: 成熟了没得施; 每个阶段每种肥只能用 1 次;
   *   有机肥不限次数。库存里一份都没有 = 也不能施。
   */
  function canFertSlot(st, catalog, fertMap) {
    if (!st || st.mature) return false;
    var used = (st.fertUsed && st.fertUsed[st.stageKey]) || [];
    var list = (catalog && catalog.FERT) || [];
    for (var i = 0; i < list.length; i += 1) {
      var fd = list[i];
      if ((Number(fertMap[fd.key]) || 0) <= 0) continue;
      if (fd.unlimited || used.indexOf(fd.key) < 0) return true;
    }
    return false;
  }

  /**
   * 拔掉一个坑里的花 (2026-12-26)。
   *   用户原话: 「应该改成空坑才能种吧? 想换花也得拔了老的再种?」
   *   → 没有拔的功能, 那「只有空坑能种」这条规矩就等于把坑锁死了。
   *   拔掉 = 这一棵没了, 不给产出 (想留就等它开完花再收)。
   */
  function pullCrop(box, slotIndex) {
    var store = hostStore();
    if (!store) return Promise.resolve(false);
    var slot = Number(slotIndex);
    return store.deleteCropSlots(box.id, [slot]).then(function (n) {
      if (!n) { notice('这个坑里没东西'); return false; }
      notice('拔掉了');
      return refresh().then(function () { return true; });
    }).catch(function (err) { console.warn('[花箱] 拔花失败', err); return false; });
  }

  /** 收: 只收熟的那些坑 */
  function harvestBox(box) {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog) return Promise.resolve(false);
    var now = Date.now();
    return store.listCrops(box.id).then(function (crops) {
      var ripe = (crops || []).filter(function (c) {
        return catalog.plotSlotState(c, now).mature;
      });
      if (!ripe.length) return null;
      var plan = [];
      var byKey = {};
      ripe.forEach(function (row) {
        var qty = catalog.plotRowYield(row);
        if (!qty) return;
        if (!byKey[row.itemKey]) {
          byKey[row.itemKey] = { key: row.itemKey, name: catalog.name(row.itemKey), qty: 0 };
          plan.push(byKey[row.itemKey]);
        }
        byKey[row.itemKey].qty += qty;
      });
      if (!plan.length) return null;
      var chain = Promise.resolve();
      plan.forEach(function (p) {
        chain = chain.then(function () { return store.addItem(p.key, p.qty); });
      });
      return chain.then(function () {
        var keep = [];
        var removeSlots = [];
        ripe.forEach(function (row) {
          var after = catalog.plotAfterHarvest(row);
          if (after.done) removeSlots.push(row.slotIndex);
          else if (after.row) keep.push(after.row);
        });
        var p2 = keep.length ? store.saveCrops(keep) : Promise.resolve(0);
        return p2.then(function () {
          var p3 = removeSlots.length ? store.deleteCropSlots(box.id, removeSlots) : Promise.resolve(0);
          return p3.then(function () {
            return store.listCrops(box.id).then(function (left) {
              return store.setPlot(box.id, (left && left.length) ? 'sown' : PLOT_IDLE);
            });
          });
        });
      }).then(function () {
        return plan.map(function (p) { return p.qty + ' 个' + p.name; }).join('、');
      });
    }).then(function (summary) {
      return refresh().then(function () { return summary || null; });
    }).catch(function (err) { console.warn('[花箱] 收获失败', err); return null; });
  }

  // ---------------------------------------------------------------- AI 视角

  /** 三个箱子的汇总现状 (给 AI 看) */
  function describeStatus() {
    var store = hostStore();
    var catalog = hostCatalog();
    if (!store || !catalog || !boxes.length) return Promise.resolve(null);
    return Promise.all([store.listInventory()]).then(function (invRes) {
      // 2026-12-23: 4 种肥各自的库存 → plotStatus 才知道哪种还能施
      var ferts = {};
      ((invRes[0]) || []).forEach(function (it) {
        if (it && String(it.cat) === 'fert') ferts[it.itemKey] = Number(it.qty) || 0;
      });
      return Promise.all(boxes.map(function (b) {
        return Promise.all([store.getPlot(b.id), store.listCrops(b.id)]);
      })).then(function (all) {
        var parts = [];
        var urgent = null;
        all.forEach(function (res, i) {
          var b = boxes[i];
          // 2026-12-22: 花箱也是同一套农活 → 传「花箱」当称呼 + 真实肥料数,
          //   否则 AI 会说「菜畦里的玫瑰渴了」、也永远不知道能施肥。
          var st = catalog.plotStatus(res[1] || [], res[0] ? res[0].state : PLOT_IDLE, Date.now(), ferts, '花箱');
          if (st.urgentAction) urgent = urgent || st.urgentAction;
          parts.push((b.id.indexOf('-h1') >= 0 ? '横一' : (b.id.indexOf('-h2') >= 0 ? '横二' : (b.id.indexOf('-h3') >= 0 ? '横三' : '竖')))
            + '：' + (st.message || '不用管'));
        });
        var status = {
          plotId: 'flower-boxes',
          hasCrop: all.some(function (r) { return (r[1] || []).length > 0; }),
          needsWater: parts.some(function (p) { return p.indexOf('浇水') >= 0; }),
          canHarvest: parts.some(function (p) { return p.indexOf('收') >= 0; }),
          canFertilize: all.some(function (r) {
            var st = catalog.plotStatus(r[1] || [], r[0] ? r[0].state : PLOT_IDLE, Date.now(), ferts, '花箱');
            return !!st.canFertilize;
          }),
          ferts: ferts,
          urgentAction: urgent,
          message: parts.join('；'),
        };
        lastStatus = status;
        return status;
      });
    }).catch(function (err) {
      console.warn('[花箱] 读现状失败', err);
      return null;
    });
  }

  /**
   * 干一桩农活。
   * @param {string} action water / fertilize / harvest
   * @param {{fertilizer?:string}} [opts] 施肥用哪种肥 (2026-12-23); 不传 = 普通肥
   */
  function runFarmAction(action, opts) {
    var fertKey = (opts && opts.fertilizer) || 'fert_normal';
    var want = { water: waterBox, fertilize: fertilizeBox, harvest: harvestBox }[action];
    if (!want) return Promise.resolve({ ok: false, reason: 'unknown_action' });
    return describeStatus().then(function (status) {
      if (!status) return { ok: false, reason: 'no_status' };
      // 2026-12-22: 施肥以前写死 false → AI 永远施不了肥。
      //   现在跟浇水/收获一样, 看当前状态说不说得通。
      var allowed = {
        water: status.needsWater,
        harvest: status.canHarvest,
        fertilize: status.canFertilize
      };
      if (!allowed[action]) return { ok: false, reason: 'not_needed', action: action };
      // 三个箱子一起干 (哪个需要就干哪个)
      return Promise.all(boxes.map(function (b) {
        return want(b, fertKey);
      })).then(function (rs) {
        return { ok: rs.some(Boolean), action: action, fertilizer: fertKey, status: status };
      });
    });
  }

  function onFurnitureAction(detail) {
    if (!detail) return;
    if (BOX_IDS.indexOf(detail.furnitureId) < 0) return;
    var box = boxes.filter(function (b) { return b.id === detail.furnitureId; })[0];
    if (!box) return;
    var action = String(detail.interaction || '');
    var p;
    if (action === 'till') p = tillBox(box);
    else if (action === 'water') p = waterBox(box);
    else if (action === 'fertilize') p = fertilizeBox(box, detail.fertilizer);
    else if (action === 'harvest') p = harvestBox(box);
    else return;
    Promise.resolve(p).then(function (r) {
      if (detail.scene && typeof detail.scene.publishNotice === 'function') {
        var who = (detail.actor && detail.actor.state && detail.actor.state.displayName) || '他';
        var msg = { till: '翻好土了', water: '浇好水了', fertilize: '施好肥了', harvest: '收了' }[action] || '干完活了';
        detail.scene.publishNotice(who + msg);
      }
      // ⚠️ 2026-12-24: 延迟一会儿再还原 —— 本地 IndexedDB 几毫秒就回来,
      //   立刻还原的话动作刚摆出来就被抹掉, 用户只看见"闪一下"。留 1.4 秒。
      var restore = function () {
        if (detail.actor && detail.scene && typeof detail.scene.restoreActorFootAnchor === 'function') {
          detail.scene.restoreActorFootAnchor(detail.actor);
        }
      };
      setTimeout(restore, 1400);
    });
  }

  // ---------------------------------------------------------------- 面板 (2026-12-22)

  var STYLE_ID = 'room-flowerplot-style';
  var els = null;              // {root, panel, body, badge, fert, action, toast}
  var panelBoxId = null;
  var renderSeq = 0;
  var lastNotice = 0;
  var panelTouched = false;    // 手指/鼠标正按在面板上：先别自动刷新，否则会把正在拖的列表打断

  var CSS = [
    '#room-flowerplot{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-flowerplot[hidden]{display:none;}',
    '#room-flowerplot .fp-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 16% 6%,rgba(255,214,226,.6),transparent 52%),radial-gradient(circle at 88% 94%,rgba(214,236,206,.55),transparent 52%),rgba(78,72,64,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-flowerplot .fp-panel{position:relative;width:min(100%,440px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#fffdf8 0%,#fff2f5 46%,#eef7e2 100%);box-shadow:0 20px 50px rgba(110,96,80,.36),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(240,190,200,.45);overflow:hidden;}',
    '#room-flowerplot .fp-panel.fp-anim{animation:fpPop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes fpPop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-flowerplot .fp-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#ffd3e0 0%,#ffe4c0 62%,#dff0d0 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-flowerplot .fp-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(150,110,90,.45));}',
    '#room-flowerplot .fp-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-flowerplot .fp-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#d1517f 0%,#e2775a 55%,#7fa85a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-flowerplot .fp-badge{margin-left:8px;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.75);color:#a8637f;box-shadow:inset 0 0 0 1.5px rgba(240,190,200,.9);}',
    '#room-flowerplot .fp-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#f3a9c2,#d9679a);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(180,90,124,.4);cursor:pointer;}',
    '#room-flowerplot .fp-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-flowerplot .fp-close:active{transform:scale(.92);}',
    '#room-flowerplot .fp-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-flowerplot .fp-sec{margin-bottom:12px;}',
    '#room-flowerplot .fp-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-flowerplot .fp-sec-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#ffeef4);box-shadow:inset 0 0 0 1.5px #f4c6d6,0 1px 3px rgba(170,110,130,.2);}',
    '#room-flowerplot .fp-sec-ico svg{width:13px;height:13px;fill:#d9679a;}',
    '#room-flowerplot .fp-sec-name{font-size:13.5px;font-weight:800;color:#c05d84;letter-spacing:.04em;}',
    '#room-flowerplot .fp-sec-count{margin-left:auto;font-size:10.5px;color:#b793a0;}',
    '#room-flowerplot .fp-slots{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}',
    '#room-flowerplot .fp-slot{padding:10px 8px;border-radius:16px;background:linear-gradient(180deg,#fff 0%,#fff6f9 100%);box-shadow:0 3px 8px rgba(160,110,130,.14),inset 0 0 0 1.5px #f6dbe4;text-align:center;}',
    '#room-flowerplot .fp-slot.fp-empty{border:2px dashed #f0b7cb;background:rgba(255,255,255,.6);cursor:pointer;color:#c98aa3;font-size:11.5px;}',
    '#room-flowerplot .fp-slot.fp-ripe{box-shadow:0 3px 12px rgba(220,140,60,.28),inset 0 0 0 2px #ffcf8a;background:linear-gradient(180deg,#fff 0%,#fff4dd 100%);}',
    '#room-flowerplot .fp-slot.fp-dry{box-shadow:0 3px 12px rgba(90,150,200,.24),inset 0 0 0 2px #a9d4f0;background:linear-gradient(180deg,#fff 0%,#eef7ff 100%);}',
    // 2026-12-22: 哪个坑施过肥 —— 右上角一个小叶子
    '#room-flowerplot .fp-slot.fp-fert{position:relative;}',
    '#room-flowerplot .fp-slot.fp-fert::after{content:"🌱";position:absolute;top:2px;right:4px;font-size:10px;line-height:1;filter:drop-shadow(0 1px 0 rgba(255,255,255,.9));}',
    '#room-flowerplot .fp-slot .fp-slot-fert-tag{font-size:9.5px;color:#6fa04a;font-weight:800;margin-top:1px;}',
    // 2026-12-26: 坑卡片里的一对小按钮 (施肥 / 拔掉) —— 以前整张卡可点, 点一下就把这棵覆盖了
    '#room-flowerplot .fp-slot-acts{display:flex;gap:5px;justify-content:center;margin-top:7px;}',
    '#room-flowerplot .fp-slot-act{flex:1 1 0;min-width:0;padding:5px 2px;border-radius:999px;border:0;font-family:inherit;font-size:10.5px;font-weight:800;letter-spacing:.02em;cursor:pointer;box-shadow:0 2px 5px rgba(160,110,130,.2),inset 0 0 0 1.5px rgba(255,255,255,.75);}',
    '#room-flowerplot .fp-act-fert{background:linear-gradient(180deg,#e2f2c6,#aed585);color:#4e6b2c;}',
    '#room-flowerplot .fp-act-pull{background:linear-gradient(180deg,#fff1e6,#f3c6a4);color:#a2603a;}',
    '#room-flowerplot .fp-act-pull.fp-ask{background:linear-gradient(180deg,#ffd9c2,#f3a06b);color:#8c3f1c;}',
    '#room-flowerplot .fp-slot-act[disabled]{opacity:.42;box-shadow:none;cursor:default;}',
    '#room-flowerplot .fp-slot-name{font-size:12.5px;font-weight:800;color:#7a4a5c;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-flowerplot .fp-slot-stage{font-size:11px;color:#b793a0;}',
    '#room-flowerplot .fp-slot-time{font-size:10.5px;color:#d9679a;font-weight:700;margin-top:2px;}',
    '#room-flowerplot .fp-bar{height:8px;border-radius:999px;background:rgba(240,190,200,.35);overflow:hidden;margin-top:9px;box-shadow:inset 0 1px 2px rgba(160,110,130,.2);}',
    '#room-flowerplot .fp-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#f3a9c2,#ffb877);}',
    '#room-flowerplot .fp-seeds{display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;}',
    '#room-flowerplot .fp-seed{display:flex;align-items:center;gap:9px;padding:7px 11px;border-radius:13px;border:0;background:linear-gradient(180deg,#fff 0%,#fff6f9 100%);box-shadow:0 3px 8px rgba(160,110,130,.12),inset 0 0 0 1.5px #f6dbe4;cursor:pointer;font-family:inherit;text-align:left;}',
    '#room-flowerplot .fp-seed.fp-picked{background:linear-gradient(180deg,#fff 0%,#ffe6ef 100%);box-shadow:0 3px 10px rgba(214,90,140,.2),inset 0 0 0 2px #f08cb4;}',
    '#room-flowerplot .fp-seed-main{flex:1 1 auto;min-width:0;}',
    '#room-flowerplot .fp-seed-name{display:block;font-size:12.5px;font-weight:800;color:#7a4a5c;}',
    '#room-flowerplot .fp-seed-meta{display:block;font-size:10px;color:#b793a0;margin-top:1px;}',
    '#room-flowerplot .fp-seed-pick{flex:0 0 auto;width:16px;height:16px;border-radius:50%;border:2px solid #f0b7cb;background:#fff;}',
    '#room-flowerplot .fp-seed.fp-picked .fp-seed-pick{background:linear-gradient(180deg,#f3a9c2,#d9679a);border-color:#d9679a;}',
    '#room-flowerplot .fp-tip{margin:0 4px 10px;font-size:11px;color:#b793a0;line-height:1.6;}',
    '#room-flowerplot .fp-fert{display:flex;align-items:center;gap:7px;margin:0 4px 8px;font-size:11px;color:#9a8b7a;}',
    '#room-flowerplot .fp-fert svg{width:14px;height:14px;fill:#c8a35a;}',
    '#room-flowerplot .fp-fert b{color:#d99a3c;}',
    '#room-flowerplot .fp-action{display:block;width:100%;padding:9px;margin:0 0 7px;border-radius:999px;border:0;background:linear-gradient(90deg,#f3a9c2,#ffb877);color:#fff;font-size:13px;font-weight:800;letter-spacing:.05em;box-shadow:0 3px 9px rgba(200,120,150,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-flowerplot .fp-action.fp-green{background:linear-gradient(90deg,#9ed08a,#d9c05a);}',
    '#room-flowerplot .fp-action[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    '#room-flowerplot .fp-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(240,190,200,.45);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,248,250,.9));}',
    '#room-flowerplot .fp-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#b793a0;}',
    '#room-flowerplot .fp-toast{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);max-width:86%;padding:7px 13px;border-radius:999px;background:rgba(70,40,52,.86);color:#fff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .18s;}',
    '#room-flowerplot .fp-toast.fp-show{opacity:1;}',
    '@media (max-height:640px){#room-flowerplot .fp-head{padding-top:11px;padding-bottom:10px;}#room-flowerplot .fp-body{padding-top:10px;}}'
  ].join('\n');

  function svgIcon(kind) {
    if (kind === 'sparkle') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/></svg>';
    if (kind === 'close') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    if (kind === 'seed') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c4 0 7 3.6 7 8.5S15.5 19 12 19s-7-3.9-7-8.5S8 2 12 2zm0 18.5c1 0 1.8.8 1.8 1.8h-3.6c0-1 .8-1.8 1.8-1.8z"/></svg>';
    if (kind === 'fert') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16v2H4zM7 18c0-5 2-9 5-12 3 3 5 7 5 12H7z"/></svg>';
    return '';
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function ensureDom() {
    if (els) return els;
    ensureStyle();
    var root = document.createElement('div');
    root.id = 'room-flowerplot';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '花箱');

    var backdrop = document.createElement('div');
    backdrop.className = 'fp-backdrop';
    backdrop.addEventListener('click', closePanel);

    var panel = document.createElement('div');
    panel.className = 'fp-panel';

    var head = document.createElement('div');
    head.className = 'fp-head';
    head.innerHTML = '<span class="fp-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="fp-title">花箱</span>'
      + '<span class="fp-badge" id="fp-badge">未翻土</span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fp-close';
    closeBtn.setAttribute('aria-label', '关闭花箱');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', closePanel);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'fp-body';

    var foot = document.createElement('div');
    foot.className = 'fp-foot';
    var hint = document.createElement('div');
    hint.className = 'fp-hint';
    hint.textContent = '翻土 → 选花 → 点空坑栽下去；渴了要浇水，施肥能多收';
    foot.appendChild(hint);

    var toast = document.createElement('div');
    toast.className = 'fp-toast';

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    root.appendChild(toast);
    document.body.appendChild(root);

    els = { root: root, panel: panel, body: body, badge: head.querySelector('#fp-badge'), toast: toast };

    // 按住面板期间不自动刷新：5 秒一次的 tick 若正好重建 DOM，列表会被打断（表现为「拉不到底」）
    panel.addEventListener('pointerdown', function () { panelTouched = true; });
    global.addEventListener('pointerup', function () { panelTouched = false; });
    global.addEventListener('pointercancel', function () { panelTouched = false; });
    return els;
  }

  function boxLabel(id) {
    if (id.indexOf('-h1') >= 0) return '花箱 · 横一';
    if (id.indexOf('-h2') >= 0) return '花箱 · 横二';
    if (id.indexOf('-h3') >= 0) return '花箱 · 横三';
    return '花箱 · 竖';
  }

  function notice(text) {
    ensureDom();
    if (!els.toast) return;
    var now = Date.now();
    if (now - lastNotice < 400) return;
    lastNotice = now;
    els.toast.textContent = text;
    els.toast.classList.add('fp-show');
    clearTimeout(notice._timer);
    notice._timer = setTimeout(function () {
      if (els && els.toast) els.toast.classList.remove('fp-show');
    }, 2200);
  }

  function fmtHours(h) {
    var n = Number(h) || 0;
    if (n < 1) return Math.max(1, Math.round(n * 60)) + ' 分钟';
    if (n < 24) return n.toFixed(n < 10 ? 1 : 0) + ' 小时';
    return (n / 24).toFixed(1) + ' 天';
  }

  function openPanel(boxId) {
    if (BOX_IDS.indexOf(boxId) < 0) return;
    ensureDom();
    panelBoxId = boxId;
    panelOpen = true;
    els.root.hidden = false;
    els.panel.classList.remove('fp-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('fp-anim');
    var seedStore = hostStore();
    if (seedStore && typeof seedStore.ensureSeeded === 'function') {
      seedStore.ensureSeeded().catch(function () { /* 送不到就算了 */ });
    }
    renderPanel();
  }

  function closePanel() {
    panelOpen = false;
    panelBoxId = null;
    if (els) els.root.hidden = true;
  }

  function panelIsOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  /**
   * 记住面板的滚动位置 (整块 body + 花卉下拉列表)。
   * 面板每隔 TICK_MS 会自动刷新一次，刷新要重建 DOM，不记位置就会被弹回顶部
   * —— 用户拉到底部想选后面的花，一松手就跳回最上面。
   */
  function captureScroll() {
    var out = { body: 0, seeds: 0 };
    if (!els || !els.body) return out;
    out.body = els.body.scrollTop || 0;
    // ⚠️ 2026-12-26: 面板里有两个 .fp-seeds (肥料表 + 花列表)。
    //   肥料区挪到最上面以后, 第一个 .fp-seeds 变成了肥料表 ——
    //   以前只存第一个的话, 花列表的滚动位置就丢了
    //   (回归: 面板每 5 秒自动刷新 → 重建 DOM → 列表弹回顶部)。
    //   所以按 data-list 标记一个一个存, 还原时对号入座。
    out.seeds = {};
    var lists = els.body.querySelectorAll('.fp-seeds');
    for (var i = 0; i < lists.length; i += 1) {
      out.seeds[listKey(lists[i], i)] = lists[i].scrollTop || 0;
    }
    return out;
  }

  function listKey(el, idx) {
    return (el && el.getAttribute && el.getAttribute('data-list')) || String(idx);
  }

  function restoreScroll(pos) {
    if (!pos || !els || !els.body) return;
    if (pos.body) els.body.scrollTop = pos.body;
    var saved = pos.seeds || {};
    var lists = els.body.querySelectorAll('.fp-seeds');
    for (var i = 0; i < lists.length; i += 1) {
      var v = saved[listKey(lists[i], i)];
      if (v) lists[i].scrollTop = v;
    }
  }

  function renderPanel() {
    if (!panelIsOpen() || !panelBoxId) return;
    var store = hostStore();
    var catalog = hostCatalog();
    var body = els.body;
    var seq = ++renderSeq;
    var scrollPos = captureScroll();

    if (!store || !catalog) {
      els.badge.textContent = '未连接';
      body.innerHTML = '<div class="fp-tip"><b>库存库没连上</b><br>花箱的数据记在 330 的库存库 (GardenDB) 里，回 330 主界面再打开小屋就能用了。</div>';
      return;
    }

    body.innerHTML = '<div class="fp-tip">正在看花箱…</div>';
    Promise.all([
      store.getPlot(panelBoxId),
      store.listCrops(panelBoxId),
      store.listInventory()
    ]).then(function (res) {
      if (seq !== renderSeq) return;
      // 2026-12-23: 肥料 4 种, 各存各的
      var ferts = {};
      (res[2] || []).forEach(function (it) {
        if (it && String(it.cat) === 'fert') ferts[it.itemKey] = Number(it.qty) || 0;
      });
      drawPanel(panelBoxId, res[0] ? res[0].state : PLOT_IDLE, res[1] || [], ferts, catalog, scrollPos);
    }).catch(function (err) {
      console.warn('[花箱] 面板读库失败', err);
    });
  }

  function drawPanel(boxId, plotState, crops, ferts, catalog, scrollPos) {
    var body = els.body;
    var now = Date.now();
    var box = boxes.filter(function (x) { return x.id === boxId; })[0];
    if (!box) return;
    var fertMap = ferts || {};
    var fertCount = 0;
    if (catalog && catalog.FERT) {
      for (var fci = 0; fci < catalog.FERT.length; fci += 1) {
        fertCount += (Number(fertMap[catalog.FERT[fci].key]) || 0);
      }
    }
    body.innerHTML = '';

    var titleEl = els.root.querySelector('.fp-title');
    if (titleEl) titleEl.textContent = boxLabel(boxId);

    var noCrops = !crops.length;

    // ---- 未翻土 ----
    if (noCrops && plotState !== PLOT_TILLED) {
      els.badge.textContent = '未翻土';
      body.innerHTML = '<div class="fp-tip"><b>这个花箱还没翻土</b><br>翻好了土才能栽苗。</div>';
      var btnTill = document.createElement('button');
      btnTill.type = 'button';
      btnTill.className = 'fp-action';
      btnTill.textContent = '翻 土';
      btnTill.addEventListener('click', function () {
        btnTill.disabled = true;
        tillBox(box).then(function () { renderPanel(); });
      });
      body.appendChild(btnTill);
      return;
    }

    // ---- 坑位状态 ----
    var bySlot = {};
    for (var i = 0; i < crops.length; i += 1) bySlot[crops[i].slotIndex] = crops[i];

    var states = {};
    var ripeCount = 0;
    var dryCount = 0;
    var fertPending = 0;
    var names = [];
    for (var k = 0; k < crops.length; k += 1) {
      var row = crops[k];
      var st = catalog.plotSlotState(row, now);
      states[row.slotIndex] = st;
      if (st.mature) ripeCount += 1;
      if (st.needsWater) dryCount += 1;
      // 2026-12-23: 能不能施 = 这个坑的【当前阶段】还有库存里的某种肥没用过
      var usedList = (st.fertUsed && st.fertUsed[st.stageKey]) || [];
      var usable = 0;
      if (catalog.FERT) {
        for (var fu = 0; fu < catalog.FERT.length; fu += 1) {
          var fd0 = catalog.FERT[fu];
          if ((Number(fertMap[fd0.key]) || 0) <= 0) continue;
          if (fd0.unlimited || usedList.indexOf(fd0.key) < 0) usable += 1;
        }
      }
      if (usable > 0) fertPending += 1;
      if (st.def && names.indexOf(st.def.name) < 0) names.push(st.def.name);
    }

    els.badge.textContent = noCrops ? '已翻土' : '已种植';

    var slotsTotal = config ? config.slotsPerBox : 2;

    // ① 肥料 (2026-12-26 挪到最上面)
    //   以前这个区在面板最底下, 用户「拉到最下面才看见有个施肥按钮」。
    //   现在肥料区在最上面: 选好肥 → 往下点坑里的「施肥」, 不用来回滚。
    var secFert = document.createElement('div');
    secFert.className = 'fp-sec';
    secFert.innerHTML = '<div class="fp-sec-head"><span class="fp-sec-ico">' + svgIcon('fert') + '</span>'
      + '<span class="fp-sec-name">肥料</span>'
      + '<span class="fp-sec-count">' + fertCount + ' 份 · 选一种</span></div>';
    if (catalog.FERT && catalog.FERT.length) {
      var frow = document.createElement('div');
      frow.className = 'fp-seeds';
      frow.setAttribute('data-list', 'fert');
      frow.style.marginBottom = '6px';
      catalog.FERT.forEach(function (f) {
        var qty = Number(fertMap[f.key]) || 0;
        var fb = document.createElement('button');
        fb.type = 'button';
        fb.className = 'fp-seed' + (f.key === selectedFertKey ? ' fp-picked' : '');
        fb.innerHTML = '<span class="fp-seed-main"><span class="fp-seed-name">' + escapeHtml(f.name)
          + ' × ' + qty + '</span>'
          + '<span class="fp-seed-meta">' + escapeHtml(f.desc || '') + ' · ' + (f.unlimited ? '不限次' : '每阶段 1 次') + '</span></span>'
          + '<span class="fp-seed-pick"></span>';
        fb.disabled = qty <= 0;
        if (!qty) fb.style.opacity = '.45';
        fb.addEventListener('click', function () {
          selectedFertKey = f.key;
          renderPanel();
        });
        frow.appendChild(fb);
      });
      secFert.appendChild(frow);
    }
    // 本箱全部施肥 —— 紧跟肥料区 (以前在最底下, 找不到)
    var fertBtn = document.createElement('button');
    fertBtn.type = 'button';
    fertBtn.className = 'fp-action fp-green';
    var canFert = fertCount > 0 && fertPending > 0 && crops.length > 0;
    if (fertPending === 0) fertBtn.textContent = '能施的坑都施过了';
    else if (fertCount <= 0) fertBtn.textContent = '没有肥料了';
    else fertBtn.textContent = '本箱全部施肥（' + fertCount + ' 份可用）';
    fertBtn.disabled = !canFert;
    fertBtn.addEventListener('click', function () {
      fertBtn.disabled = true;
      fertilizeBox(box, selectedFertKey).then(function () { renderPanel(); });
    });
    secFert.appendChild(fertBtn);
    var fertTip = document.createElement('p');
    fertTip.className = 'fp-tip';
    fertTip.textContent = '坑里的「施肥」只给那一个坑施；这个按钮是整箱一起施。';
    secFert.appendChild(fertTip);
    body.appendChild(secFert);

    // ② 两个坑
    var sec = document.createElement('div');
    sec.className = 'fp-sec';
    sec.innerHTML = '<div class="fp-sec-head"><span class="fp-sec-ico">' + svgIcon('seed') + '</span>'
      + '<span class="fp-sec-name">这两个坑</span>'
      + '<span class="fp-sec-count">' + crops.length + ' / ' + slotsTotal + ' 栽了'
      + (names.length ? ' · ' + escapeHtml(names.join('/')) : '') + '</span></div>';

    var grid = document.createElement('div');
    grid.className = 'fp-slots';
    for (var si = 0; si < slotsTotal; si += 1) {
      var cell = document.createElement('div');
      var st2 = states[si];
      if (!st2) {
        cell.className = 'fp-slot fp-empty';
        cell.innerHTML = '<div class="fp-slot-name">空坑</div><div class="fp-slot-time">点这里栽</div>';
        cell.addEventListener('click', plantInto.bind(null, si));
        grid.appendChild(cell);
        continue;
      }
      var cls = 'fp-slot';
      if (st2.mature) cls += ' fp-ripe';
      else if (st2.needsWater) cls += ' fp-dry';
      var usedHere = (st2.fertUsed && st2.fertUsed[st2.stageKey]) || [];
      if (usedHere.length) cls += ' fp-fert';
      cell.className = cls;
      var stageText = st2.mature ? '成熟' : st2.stageName;
      var timeText = st2.mature ? '可以收' : (st2.needsWater ? '需浇水' : '还有 ' + fmtHours(st2.remainHours));
      var fertTag = '';
      if (usedHere.length) {
        var tags = usedHere.map(function (fk) {
          var fd = catalog.FERT_BY_KEY ? catalog.FERT_BY_KEY[fk] : null;
          return fd ? fd.short : fk;
        });
        fertTag = '<div class="fp-slot-fert-tag">已施 ' + escapeHtml(tags.join('/')) + '</div>';
      }
      cell.innerHTML = '<div class="fp-slot-name">' + escapeHtml(st2.def ? st2.def.name : '花') + '</div>'
        + '<div class="fp-slot-stage">' + stageText + '</div>'
        + fertTag
        + '<div class="fp-slot-time">' + timeText + '</div>';
      // 2026-12-26: 已种的坑【不再整卡可点】。
      //   以前这里绑的是 plantInto → 往已占的坑里种 = 直接覆盖那棵
      //   (用户实测: 点了无尽夏的坑, 立刻被换成雏菊)。
      //   现在这棵只能靠两个明确的小按钮动: 施肥 (只施这个坑) / 拔掉 (想换花先拔)。
      //   ⚠️ 坑号必须用 bind 锁住 —— 这个文件是纯 ES5, var 是函数级的,
      //      直接在循环里闭包引用 si, 每个按钮都会记成【最后一个坑】(实测踩过)。
      var acts = document.createElement('div');
      acts.className = 'fp-slot-acts';
      if (!st2.mature) {
        var btnFert = document.createElement('button');
        btnFert.type = 'button';
        btnFert.className = 'fp-slot-act fp-act-fert';
        btnFert.textContent = '施肥';
        btnFert.disabled = !canFertSlot(st2, catalog, fertMap);
        btnFert.addEventListener('click', function (slotIdx, ev) {
          ev.stopPropagation();
          if (busy) return;
          busy = true;
          btnFert.disabled = true;
          fertilizeBox(box, selectedFertKey, slotIdx).then(function () { busy = false; renderPanel(); });
        }.bind(null, si));
        acts.appendChild(btnFert);
      }
      var btnPull = document.createElement('button');
      btnPull.type = 'button';
      var asking = (pullSlot === si);
      btnPull.className = 'fp-slot-act fp-act-pull' + (asking ? ' fp-ask' : '');
      btnPull.textContent = asking ? '确认拔掉' : '拔掉';
      btnPull.addEventListener('click', function (slotIdx, ev) {
        ev.stopPropagation();
        if (busy) return;
        if (pullSlot === slotIdx) {
          // 第二下 = 真的拔
          clearTimeout(pullTimer); pullTimer = null; pullSlot = null;
          busy = true;
          pullCrop(box, slotIdx).then(function () { busy = false; renderPanel(); });
        } else {
          // 第一下 = 问一句 (5 秒内再点一下才真拔, 防手滑)
          pullSlot = slotIdx;
          clearTimeout(pullTimer);
          pullTimer = setTimeout(function () {
            pullSlot = null; pullTimer = null;
            if (panelIsOpen()) renderPanel();
          }, 5000);
          renderPanel();
        }
      }.bind(null, si));
      acts.appendChild(btnPull);
      cell.appendChild(acts);
      grid.appendChild(cell);
    }
    sec.appendChild(grid);

    var totalH = 0;
    var doneH = 0;
    for (var pi = 0; pi < crops.length; pi += 1) {
      var ps = states[crops[pi].slotIndex];
      if (!ps) continue;
      // 2026-12-23: 用 effStageHours (扣过肥的有效时长) 当分母 —— 用原始时长的话,
      //   施过肥的坑进度会一直差一截 (施肥后本该更快走完)。
      var effH = (ps.effStageHours !== undefined) ? ps.effStageHours : (ps.stageHours || 0);
      totalH += effH;
      doneH += ps.mature ? effH : Math.min(ps.elapsedHours || 0, effH);
    }
    var pct = totalH > 0 ? Math.max(0, Math.min(1, doneH / totalH)) : 0;
    var bar = document.createElement('div');
    bar.className = 'fp-bar';
    bar.innerHTML = '<i style="width:' + (pct * 100).toFixed(1) + '%"></i>';
    // 两个坑各自也标一下进度 (光看总数不知道是哪个坑拖后腿)
    var barTxt = document.createElement('div');
    barTxt.className = 'fp-tip';
    barTxt.style.cssText = 'margin:5px 2px 0;font-size:10px;color:#b793a0;';
    barTxt.textContent = '整箱进度 ' + Math.round(pct * 100) + '%'
      + (crops.length ? '（' + crops.map(function (c) {
        var s = states[c.slotIndex];
        if (!s) return '';
        var e = (s.effStageHours !== undefined) ? s.effStageHours : (s.stageHours || 0);
        var d = s.mature ? e : Math.min(s.elapsedHours || 0, e);
        return (s.def ? s.def.name : '花') + ' ' + Math.round(e > 0 ? (d / e * 100) : 0) + '%';
      }).filter(Boolean).join(' · ') + '）' : '');
    sec.appendChild(bar);
    sec.appendChild(barTxt);
    body.appendChild(sec);

    // ③ 选花
    if (bySlot[0] || bySlot[1] || noCrops) {
      var secSeed = document.createElement('div');
      secSeed.className = 'fp-sec';
      secSeed.innerHTML = '<div class="fp-sec-head"><span class="fp-sec-ico">' + svgIcon('seed') + '</span>'
        + '<span class="fp-sec-name">栽点什么</span>'
        + '<span class="fp-sec-count">选好再点空坑</span></div>';
      var list = document.createElement('div');
      list.className = 'fp-seeds';
      list.setAttribute('data-list', 'flower');
      var flowers = (catalog.CROPS || []).filter(function (c) { return c.cat === 'flower'; });
      flowers.forEach(function (c) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fp-seed' + (c.key === selectedFlower ? ' fp-picked' : '');
        btn.innerHTML = '<span class="fp-seed-main"><span class="fp-seed-name">' + escapeHtml(c.name) + '</span>'
          + '<span class="fp-seed-meta">' + fmtHours(c.growHours) + ' · 每坑 ' + c.yield + ' 朵 · 可收 ' + c.regrow + ' 次</span></span>'
          + '<span class="fp-seed-pick"></span>';
        btn.addEventListener('click', function () {
          selectedFlower = c.key;
          renderPanel();
        });
        list.appendChild(btn);
      });
      secSeed.appendChild(list);
      var tip0 = document.createElement('p');
      tip0.className = 'fp-tip';
      tip0.textContent = '选好品种，再点上面的空坑 —— 两个坑可以栽不一样的花。';
      secSeed.appendChild(tip0);
      body.appendChild(secSeed);
    }

    // ④ 提示
    var tip = document.createElement('p');
    tip.className = 'fp-tip';
    if (ripeCount) tip.textContent = '有 ' + ripeCount + ' 个坑熟了 —— 点「收获」只收熟的那些。';
    else if (dryCount) tip.textContent = '有 ' + dryCount + ' 个坑渴了，时间停在原地。浇一次就接着长。';
    else if (crops.length) tip.textContent = '正在长，阶段走完会自动停下等你浇水。';
    else tip.textContent = '选好品种，点空坑栽下去。';
    body.appendChild(tip);
    if (crops.length) {
      var tip2 = document.createElement('p');
      tip2.className = 'fp-tip';
      tip2.textContent = '想换花 → 点坑里的「拔掉」，拔完那个坑才能重种。';
      body.appendChild(tip2);
    }

    // ⑤ 主按钮
    var actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'fp-action';
    if (ripeCount) {
      actionBtn.textContent = '收 获 (' + ripeCount + ')';
      actionBtn.addEventListener('click', function () {
        actionBtn.disabled = true;
        harvestBox(box).then(function () { renderPanel(); });
      });
    } else if (dryCount) {
      actionBtn.textContent = '浇 水';
      actionBtn.addEventListener('click', function () {
        actionBtn.disabled = true;
        waterBox(box).then(function () { renderPanel(); });
      });
    } else {
      actionBtn.textContent = noCrops ? '选好了就点空坑' : '正在长…';
      actionBtn.disabled = true;
    }
    body.appendChild(actionBtn);

    // 重建完把滚动位置放回去 (不还原 = 每 5 秒自动刷新都会把列表弹回顶部)
    restoreScroll(scrollPos);
  }

  /** 点空坑 → 把当前选中的花栽进去 */
  function plantInto(slotIndex) {
    if (busy) return;
    var b = boxes.filter(function (x) { return x.id === panelBoxId; })[0];
    if (!b) return;
    var slot = Number(slotIndex);
    // 2026-12-26: 坑里已经有花了 → 不许覆盖 (想换花先点「拔掉」)
    var occupied = (b.crops || []).filter(function (c) { return Number(c.slotIndex) === slot; })[0];
    if (occupied) {
      notice('这个坑已经有花了 —— 要换花先点「拔掉」');
      return;
    }
    plantBox(b, selectedFlower, slotIndex).then(function (ok) {
      if (!ok) notice('栽不下去');
      renderPanel();
    });
  }

  global.addEventListener('room:open-panel', function (event) {
    var d = event && event.detail;
    if (!d || d.panel !== 'flowerplot') return;
    openPanel(d.furnitureId);
  });
  global.addEventListener('room:close-panel', function () { closePanel(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && panelIsOpen()) closePanel();
  });

  // ---------------------------------------------------------------- 导出

  global.RoomFlowerPlot = {
    onRoomReady: onRoomReady,
    onRoomCleanup: onRoomCleanup,
    onFurnitureAction: onFurnitureAction,
    describeStatus: describeStatus,
    runFarmAction: runFarmAction,
    openPanel: openPanel,
    closePanel: closePanel,
    isOpen: panelIsOpen,
    renderPanel: renderPanel,
    refresh: refresh,
    tick: function (sceneRef, delta) {
      if (!scene || sceneRef !== scene) return;
      tickAcc += Number(delta) || 0;
      if (tickAcc < TICK_MS) return;
      tickAcc = 0;
      // 🔴 2026-12-28 「动画在相机外就跳过」: 三个花箱都不在画面里就别去读库了。
      //   生长是【按时间戳算】的 (catalog.plotAdvance), 晚几秒不影响结果。
      //   ⚠️ scene.spriteInCameraView 是 RoomScene.js 加的, 没有就照常跑。
      if (typeof scene.spriteInCameraView === 'function') {
        var anyVisible = false;
        for (var bi = 0; bi < boxes.length; bi++) {
          var be = boxes[bi].entry;
          if (!be || !be.sprite) continue;
          if (scene.spriteInCameraView(be.sprite, 80)) { anyVisible = true; break; }
        }
        if (!anyVisible) return;
      }
      if (busy) return;
      busy = true;
      var store = hostStore();
      var catalog = hostCatalog();
      if (!store || !catalog) { busy = false; return; }
      Promise.all(boxes.map(function (b) { return store.listCrops(b.id); })).then(function (all) {
        var now = Date.now();
        var chain = Promise.resolve();
        all.forEach(function (crops, i) {
          var changed = [];
          (crops || []).forEach(function (c) {
            var next = catalog.plotAdvance(c, now);
            if (next) changed.push(next);
          });
          if (changed.length) chain = chain.then(function () { return store.saveCrops(changed); });
        });
        return chain;
      }).then(function () { return refresh(); })
        .catch(function (err) { console.warn('[花箱] 推进失败', err); })
        .then(function () { busy = false; });
    },
    // 给探针/调试用 (跟菜畦 _debug 一个路子)
    _debug: {
      refresh: refresh,
      /** 探针用: 改某个阶段的显示倍率 (调「花开多大」用) */
      setStageScale: function (stageKey, v) {
        STAGE_SCALE[stageKey] = Number(v) || 1;
        return refresh();
      },
      stageScales: function () { return Object.assign({}, STAGE_SCALE); },
      boxes: function () {
        return boxes.map(function (b) {
          return {
            id: b.id,
            orient: b.orient,
            state: b.state || null,
            crops: (b.crops || []).map(function (c) { return { slot: c.slotIndex, item: c.itemKey }; }),
            bubble: b.bubble ? {
              visible: !!b.bubble.container.visible,
              kind: b.bubble.style || null,
              x: b.bubble.container.x,
              y: b.bubble.container.y,
              depth: b.bubble.container.depth,
            } : null,
          };
        });
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
