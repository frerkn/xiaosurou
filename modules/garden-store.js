// ============================================================
// modules/garden-store.js
// 花园小屋二期 · 独立库存库 GardenDB  v0.0.1 · 2026-12-18
// ============================================================
//
// 【为什么是独立库】
//   主库 GeminiChatDB 冻结在 v72 —— 当年 v73 加表直接导致全站白屏。
//   二期数据一律进独立库, 跟 PetNestDB / ReadingCoversDB 一个套路。
//   ⚠️ 主库里那张 inventory 表是【空表】(只有 name/type/acquiredTime, 没人读写),
//      跟这里的 inventory 完全脱钩, 不要混用。
//
// 【三个必须照抄的坑】
//   ① 表【一次声明齐】, 不做「运行时补表」。
//      先例: cinema-sandbox 因为库只声明到 v65, 靠 ensure*Table() 现场补建,
//      那条补建里有一句 db.close() —— Dexie 的 close 默认 disableAutoOpen:true,
//      会把这个库的「自动重开」永久关掉 → iOS Safari 息屏后整页存不进去。
//   ② 失败时要把 dbPromise 置 null, 让下次能重试。
//      先例: modules/room-character-store.js 缺这一步 —— 一旦 open 被拒,
//      失败结果被永久缓存, 之后所有读写永远失败, 只能刷新页面。
//   ③ close() 一律带 { disableAutoOpen: false }。
//
// 【物品 key 规范】见 modules/garden-catalog.js (veg_/fruit_/flower_/fish_/
//   dish_/arr_/seed_/pantry_ 前缀, 全小写)。库存表只存 key, 中文名从品种库查。
//
// ============================================================

(function (global) {
  'use strict';

  var DB_NAME = 'GardenDB';
  var DB_VERSION = 5;   // 2026-12-23: 新增 lotus 表 (鱼池碗莲) —— 必须升版本才会建表

  // 表结构: 一次声明齐 (改动走 version(N).stores({...全部...}), 不能只写增量)
  var TABLES = {
    // 库存: 一个 itemKey 一行, qty 是数量
    inventory: '++id, &itemKey, updatedAt',
    // 地块上的作物: plotId + slotIndex 定位到某一格
    // ⚠️ 2026-12-19 S2a 加了 4 个字段 (门闸式时间模型):
    //    stageKey       当前阶段 (sprout / grow / ripe ...)
    //    stageStartedAt 本段开始跑的时刻; null = 干的(卡住, 时间完全不走)
    //    harvestsDone   已经收了几次 (当前是第几轮 = harvestsDone + 1)
    //    fertCount      这一轮施了几次肥
    crops: '++id, plotId, slotIndex, itemKey, plantedAt, stageKey, stageStartedAt, harvestsDone, fertCount',
    // 地块本身的状态: idle 未翻土 / tilled 已翻土 / sown 已播种
    plots: '++id, &plotId, state, updatedAt',
    // 杂项标记 (比如「开局已经送过肥料了」这种一次性标记)
    meta: '&key, value',
    // 菜谱: 初始 13 道 + AI 发明的
    recipes: '++id, name, creator, createdAt',
    // 钓鱼记录
    fishLog: '++id, itemKey, caughtAt, by',
    // 插花成品
    arrangements: '++id, key, createdAt',
    // 堆肥箱 (2026-12-22): 一条记录, 记住攒了几份厨余 / 哪次投料在发酵
    compost: '&id, updatedAt',
    // 鱼塘 (2026-12-23): 一条记录一个塘, 记住鱼影 / 正在钓的那一竿 / 本塘纪录
    ponds: '&id, updatedAt',
    // 鱼池碗莲 (2026-12-23): 一行 = 一朵, u/v 是水面椭圆归一化坐标 (-1..1)
    //   stageKey 不存 —— 靠 plantedAt + LOTUS_STAGE_HOURS 现场算 (关页面照长)
    lotus: '++id, pondId, itemKey, plantedAt'
  };

  var CAT_ORDER = ['veg', 'fruit', 'flower', 'fish', 'dish', 'arr'];

  var dbPromise = null;

  // ---------------------------------------------------------------- 建库

  function openDb() {
    if (dbPromise) return dbPromise;
    var DexieCtor = global.Dexie;
    if (typeof DexieCtor !== 'function') {
      // Dexie 是 CDN 加载的 (index.html:111) —— 断网且 SW 没缓存上时就没有。
      // 这种情况让花园功能安静失效, 绝不能把整个页面搞挂。
      console.warn('[花园库] Dexie 没加载, 库存功能不可用');
      return Promise.resolve(null);
    }
    var p = (async function () {
      var d = new DexieCtor(DB_NAME);
      d.version(DB_VERSION).stores(TABLES);
      // 别的标签页要升级这个库 -> 本页主动让路, 但【必须】带 disableAutoOpen:false
      d.on('versionchange', function () {
        console.warn('[花园库] 别的页面要升级数据库, 本页主动让路(关库)');
        try { d.close({ disableAutoOpen: false }); } catch (e) { /* ignore */ }
      });
      await d.open();
      await migrateLegacyFert(d);
      return d;
    })();
    // ⚠️ 失败时把缓存清掉 —— 否则这个库一辈子开不起来 (room-character-store 踩过)
    dbPromise = p.catch(function (e) {
      dbPromise = null;
      throw e;
    });
    return dbPromise;
  }

  /**
   * 2026-12-23: 老库存里的「通用肥」(fert_general) 1:1 改成「普通肥」(fert_normal)。
   *   ⚠️ 品种库的 key 一改, 老数据不迁移就等于凭空消失 —— 用户现有肥料必须接上。
   *   只在开库时跑一次 (找不到 old 就立刻返回)。
   */
  async function migrateLegacyFert(d) {
    try {
      var oldRow = await d.inventory.where('itemKey').equals('fert_general').first();
      if (!oldRow) return;
      var qty = Number(oldRow.qty) || 0;
      var newRow = await d.inventory.where('itemKey').equals('fert_normal').first();
      if (newRow) {
        newRow.qty = (Number(newRow.qty) || 0) + qty;
        await d.inventory.put(newRow);
      } else {
        await d.inventory.put({ itemKey: 'fert_normal', qty: qty, updatedAt: Date.now() });
      }
      await d.inventory.delete(oldRow.id);
      console.warn('[花园库] 通用肥已迁移成普通肥 x' + qty);
    } catch (e) {
      console.warn('[花园库] 肥料 key 迁移失败 (不影响使用)', e);
    }
  }

  /** 手动跑一次老 key 迁移 (开库时已自动跑; 这个给探针/手动修复用) */
  function migrateLegacyFertNow() {
    return withDb(function (d) { return migrateLegacyFert(d); });
  }

  /** 库被关掉 / 连接被回收 (iOS Safari 息屏) 时的错误 */
  function isClosedError(e) {
    if (!e) return false;
    var name = String(e.name || '');
    var msg = String(e.message || '');
    return name === 'DatabaseClosedError' || /Database has been closed|closed/i.test(msg);
  }

  /** 所有读写的统一入口: 遇到「库被关掉」就重开一次再试 */
  async function withDb(fn) {
    var d = await openDb();
    if (!d) return null;
    try {
      return await fn(d);
    } catch (e) {
      if (isClosedError(e)) {
        dbPromise = null;
        var d2 = await openDb();
        if (!d2) return null;
        return await fn(d2);
      }
      throw e;
    }
  }

  // ---------------------------------------------------------------- 品种库

  function catalog() {
    return global.GardenCatalog || null;
  }

  /** 给某个 itemKey 补上中文名/类别 (库存表只存 key) */
  function decorate(row) {
    var c = catalog();
    var def = c ? c.getItem(row.itemKey) : null;
    return {
      itemKey: row.itemKey,
      // 2026-12-20 S3: AI 自由做的菜没有固定物品定义, 名字存在行上
      name: (row.name && String(row.name)) || (def ? def.name : row.itemKey),
      cat: def ? def.cat : (row.name ? 'dish' : 'other'),
      desc: def ? (def.desc || '') : '',
      qty: Number(row.qty) || 0,
      updatedAt: row.updatedAt || 0
    };
  }

  // ---------------------------------------------------------------- 库存读写

  /** 全部库存 (按 类别 -> 名称 排序) */
  async function listInventory() {
    var rows = await withDb(function (d) { return d.inventory.toArray(); });
    if (!rows) return [];
    var list = rows.map(decorate);
    var c = catalog();
    list.sort(function (a, b) {
      var ai = CAT_ORDER.indexOf(a.cat), bi = CAT_ORDER.indexOf(b.cat);
      if (ai !== bi) return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
    return list;
  }

  /** 某个物品现在有多少 (没有就是 0) */
  async function countOf(itemKey) {
    var row = await withDb(function (d) { return d.inventory.where('itemKey').equals(itemKey).first(); });
    return row ? (Number(row.qty) || 0) : 0;
  }

  /** 加数量 (收获/钓鱼用)。qty 可以是负数 (扣), 但不会扣成负数 */
  /**
   * 加库存。
   * @param {string} itemKey
   * @param {number} qty 正数加 / 负数减
   * @param {string} [name] 自定义名字 (AI 自由做的菜用 —— 它没有固定物品定义)
   */
  async function addItem(itemKey, qty, name) {
    if (!itemKey) return 0;
    var delta = Number(qty) || 0;
    if (!delta) return countOf(itemKey);
    return withDb(async function (d) {
      var row = await d.inventory.where('itemKey').equals(itemKey).first();
      var next = Math.max(0, (row ? (Number(row.qty) || 0) : 0) + delta);
      var rec = { itemKey: itemKey, qty: next, updatedAt: Date.now() };
      if (row) {
        rec.id = row.id;
        // ⚠️ 2026-12-25: 必须保留原 name —— put 是整行覆盖, 不带上就会把名字冲掉。
        //   AI 自由做的菜 (dish_custom_xxx) 名字只存在行上, 一旦冲掉:
        //     decorate() 里 `row.name ? 'dish' : 'other'` → cat 变成 'other'
        //     → 不在 CAT_ORDER 里 → 冰箱面板整行消失 (用户实测: 吃一份菜后菜不见了)。
        if (row.name) rec.name = row.name;
      }
      if (name) rec.name = String(name);
      await d.inventory.put(rec);
      return next;
    });
  }

  /**
   * 做菜 (S3, 2026-12-20 用户定)
   *
   *   ① 菜谱里至少一样是自己种的 (veg_* / fruit_*) 且在库存里
   *   ② pantry_* 默认是买的 → 不扣、不算缺
   *   ③ 其它料要有库存, 数量要够
   *   ④ 成功 → 扣料 + 菜 +1
   *
   * ⚠️ 顺序: 先算能不能做 → 先扣料 → 扣成功才产出。
   *   反了会「料扣了菜没出」或者「菜出了料没扣」。
   *
   * @returns {Promise<{ok:boolean, reason?:string, missing?:string[], dish?:string, name?:string}>}
   */
  async function cook(recipeKey) {
    var c = catalog();
    if (!c) return { ok: false, reason: 'catalog_unavailable' };
    var recipes = Array.isArray(c.RECIPES) ? c.RECIPES : [];
    var recipe = recipes.filter(function (r) { return r.key === recipeKey; })[0];
    if (!recipe) return { ok: false, reason: 'recipe_not_found' };

    var items = await listInventory();
    var st = c.recipeStatus(recipe, items);
    if (!st.ok) {
      return {
        ok: false,
        reason: st.reason || 'missing',
        missing: st.missing,
        planted: st.planted
      };
    }

    var consumed = await consume(st.consume);
    if (!consumed.ok) {
      return { ok: false, reason: 'missing', missing: consumed.missing };
    }
    await addItem(recipe.key, 1);
    // 2026-12-22: 一道菜一份厨余 (AI 做的 / 用户做的都走这里, 不用区分)
    await addScrap((c && c.SCRAP_PER_DISH) || 1);
    return { ok: true, dish: recipe.key, name: recipe.name };
  }

  /** 现在能做的菜 (给 UI / AI 看) */
  async function cookable() {
    var c = catalog();
    if (!c) return [];
    var items = await listInventory();
    return (c.RECIPES || []).map(function (r) {
      var st = c.recipeStatus(r, items);
      return {
        key: r.key, name: r.name, ok: st.ok,
        missing: st.missing, planted: st.planted,
        reason: st.reason || ''
      };
    });
  }

  /**
   * 【自由做菜】AI 自己报菜名和用料 (2026-12-20 用户定)
   *
   * 用户原话:「菜谱不要固定…让 AI 也可以自己决定菜谱,
   *   反正用冰箱里的主料就行, 别的配料默认有」
   *
   * 规则:
   *   ① ingredients 里【至少一样】是库存里真有的 (主料)
   *   ② 只扣报上来的这些料; 没报的一律当「家里有」(pantry / 别的配料)
   *   ③ 产出 = 一份同名菜 (itemKey 用 dish_custom_<时间戳>, 名字存在行上)
   *
   * @param {string} name        菜名 (AI 起的)
   * @param {Array|object} ingredients  [{itemKey, qty}] 或 {itemKey: qty} 或 ['veg_tomato']
   * @returns {Promise<{ok:boolean, reason?:string, dish?:string, name?:string, used?:Array}>}
   */
  async function cookFree(name, ingredients) {
    var c = catalog();
    if (!c) return { ok: false, reason: 'catalog_unavailable' };
    var dishName = String(name || '').trim().slice(0, 24);
    if (!dishName) return { ok: false, reason: 'no_name' };

    // 归一成 [{itemKey, qty}]
    var list = [];
    if (Array.isArray(ingredients)) {
      ingredients.forEach(function (x) {
        if (!x) return;
        if (typeof x === 'string') list.push({ itemKey: x, qty: 1 });
        else if (x.itemKey) list.push({ itemKey: String(x.itemKey), qty: Math.max(1, Number(x.qty) || 1) });
      });
    } else if (ingredients && typeof ingredients === 'object') {
      Object.keys(ingredients).forEach(function (k) {
        var q = Math.max(1, Number(ingredients[k]) || 1);
        list.push({ itemKey: k, qty: q });
      });
    }
    if (!list.length) return { ok: false, reason: 'no_ingredients' };

    // 合并同名料
    var need = {};
    list.forEach(function (x) { need[x.itemKey] = (need[x.itemKey] || 0) + x.qty; });

    var items = await listInventory();
    var have = {};
    items.forEach(function (it) { have[it.itemKey] = Number(it.qty) || 0; });

    // ---------------------------------------------------------------
    // 2026-12-24: 把 AI 报上来的「料」解析成库存 itemKey
    //
    //   用户实测:「AI 说去炖鱼, 炖了三次, 鱼还躺在冰箱里, 厨余也没产生」。
    //   根因: AI 报的是【中文名】(鲫鱼) 或【泛称】(fish), 不是 itemKey (fish_crucian)。
    //     老逻辑只按 itemKey 查库存 → 查不到就当「买的」不扣 →
    //       · 全是这种料时 usable 为空 → no_stock (什么都没发生, 鱼还在, 没厨余)
    //       · 混进一样真有的料时 → 菜做出来了, 但鱼一分没扣 (白做菜)
    // ---------------------------------------------------------------
    var byKey = {}, byName = {}, byCat = {};
    items.forEach(function (it) {
      byKey[it.itemKey] = it;
      var nm = String(it.name || '').trim();
      if (nm && !byName[nm]) byName[nm] = it;
      var ct = String(it.cat || '');
      if (ct) {
        if (!byCat[ct]) byCat[ct] = [];
        byCat[ct].push(it);
      }
    });
    // 类别别名 (AI 爱写英文泛称 / 中文泛称)
    var CAT_ALIAS = {
      fish: 'fish', '鱼': 'fish', '一条鱼': 'fish',
      veg: 'veg', '菜': 'veg', '蔬菜': 'veg',
      fruit: 'fruit', '水果': 'fruit',
      flower: 'flower', '花': 'flower'
    };
    /** 报的料 → 库存里的那一行; 解析不出来返回 null */
    function resolveOne(rawKey) {
      var k = String(rawKey || '').trim();
      if (!k) return null;
      // ① 精确 itemKey: fish_crucian
      if (byKey[k]) return byKey[k];
      // ② 精确中文名: 鲫鱼
      if (byName[k]) return byName[k];
      // ③ 去掉品类前缀再试 (fish_crucian ↔ 鲫鱼 / veg_tomato ↔ 番茄)
      var shortK = k.replace(/^(veg|fruit|flower|fish)_/, '');
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i];
        if (String(it.itemKey || '').replace(/^(veg|fruit|flower|fish)_/, '') === shortK) return it;
      }
      // ④ 【宽松匹配】用户 2026-12-24 原话:「库存名校验能不能宽松一点啊, 有那个字就算?」
      //    AI 爱写「一条鲫鱼」「新鲜的鱼」「鲫鱼一条」这种带修饰的, 或者只写「鱼」。
      //    规则: 物品名【包含在】报的字符串里, 或报的字符串【包含在】物品名里
      //    (后者要求物品名 >= 2 字, 免得单字乱配)。
      //    多个命中时: 优先【有库存】的, 再优先【名字最长】的 (最具体)。
      var best = null;
      var bestScore = 0;
      for (var m = 0; m < items.length; m += 1) {
        var itm = items[m];
        var nm2 = String(itm.name || '').trim();
        if (!nm2) continue;
        var hit = false;
        if (k.indexOf(nm2) >= 0) hit = true;                          // 「一条鲫鱼」含「鲫鱼」
        else if (nm2.length >= 2 && nm2.indexOf(k) >= 0) hit = true;  // 「鱼」含在「鲫鱼」里
        if (!hit) continue;
        var score = nm2.length * 10 + ((have[itm.itemKey] || 0) > 0 ? 5 : 0);
        if (score > bestScore) { best = itm; bestScore = score; }
      }
      if (best) return best;
      // ⑤ 【核心字】用户原话「有那个字就算」—— AI 写「新鲜的鱼」「炖的鱼」这种
      //    带修饰、又不包含完整物品名的, 只要出现品类核心字就按那个品类认。
      var CORE_CHAR = { '鱼': 'fish', '菜': 'veg', '果': 'fruit', '花': 'flower' };
      for (var cc = 0; cc < k.length; cc += 1) {
        var cat2 = CORE_CHAR[k.charAt(cc)];
        if (!cat2 || !byCat[cat2]) continue;
        for (var cj = 0; cj < byCat[cat2].length; cj += 1) {
          if ((have[byCat[cat2][cj].itemKey] || 0) > 0) return byCat[cat2][cj];
        }
      }
      // ⑥ 类别泛称 (fish / 鱼 / 菜 …) → 挑一样【有库存】的
      var cat = CAT_ALIAS[k] || (byCat[k] ? k : null);
      if (cat && byCat[cat]) {
        for (var j = 0; j < byCat[cat].length; j += 1) {
          if ((have[byCat[cat][j].itemKey] || 0) > 0) return byCat[cat][j];
        }
      }
      return null;
    }
    /** 这个料在图鉴里【存在】吗 (存在但没库存 = 缺料, 不能当「买的」) */
    function knownItem(k) {
      var items0 = (c && c.ITEMS) || {};
      return !!items0[k];
    }

    // 只保留库存里真有的。
    // ⚠️ 2026-12-24 收紧一条: 【图鉴里有、但冰箱里没有】的料 = 缺料, 不再当「买的」。
    //    不然 AI 报「鱼」而冰箱没鱼时, 会拿番茄做出一盘「炖鱼」(凭空产菜)。
    //    只有图鉴里【根本没有】的字符串 (油盐酱醋糖蛋姜葱奶米, 或模型瞎写的) 才当买的。
    var usable = [];
    var usedNames = [];
    var shortKeys = [];
    Object.keys(need).forEach(function (k) {
      if (isPantryKeyLocal(k)) return;              // 调料不扣
      var item = resolveOne(k);
      if (!item) {
        if (knownItem(k)) shortKeys.push(k);        // 图鉴有但没库存 → 缺料
        return;                                     // 图鉴没有 → 当买的, 不扣
      }
      var ik = item.itemKey;
      if ((have[ik] || 0) < need[k]) { shortKeys.push(item.name || ik); return; }
      usable.push({ itemKey: ik, qty: need[k] });
      usedNames.push(item.name || ik);
    });
    if (shortKeys.length) {
      return { ok: false, reason: 'short', missing: shortKeys };
    }
    if (!usable.length) {
      return { ok: false, reason: 'no_stock', missing: Object.keys(need) };
    }

    var consumed = await consume(usable);
    if (!consumed.ok) return { ok: false, reason: 'missing', missing: consumed.missing };

    var dishKey = 'dish_custom_' + Date.now().toString(36);
    await addItem(dishKey, 1, dishName);
    // 2026-12-22: 自由做菜也算一道菜 → 一份厨余
    await addScrap((c && c.SCRAP_PER_DISH) || 1);
    return { ok: true, dish: dishKey, name: dishName, used: usedNames };
  }

  /** 本地判断 pantry (catalog 可能没加载) */
  function isPantryKeyLocal(key) {
    return String(key || '').indexOf('pantry_') === 0;
  }

  /** 库存快照 (给 AI 看的精简版) */
  async function inventoryBrief() {
    var items = await listInventory();
    return items.map(function (it) {
      return { key: it.itemKey, name: it.name, cat: it.cat, qty: it.qty };
    });
  }

  /** 直接设数量 (用户在面板上手动改) */
  async function setQty(itemKey, qty) {
    if (!itemKey) return 0;
    var next = Math.max(0, Number(qty) || 0);
    return withDb(async function (d) {
      var row = await d.inventory.where('itemKey').equals(itemKey).first();
      if (next <= 0) {
        if (row) await d.inventory.delete(row.id);
        return 0;
      }
      var rec = { itemKey: itemKey, qty: next, updatedAt: Date.now() };
      if (row) rec.id = row.id;
      await d.inventory.put(rec);
      return next;
    });
  }

  /** 直接扔掉一个物品 (清空数量) */
  async function removeItem(itemKey) {
    return withDb(async function (d) {
      var row = await d.inventory.where('itemKey').equals(itemKey).first();
      if (row) await d.inventory.delete(row.id);
      return true;
    });
  }

  /**
   * 扣一批东西 (做饭/插花用)。
   * ⚠️ 先全查一遍, 够了才扣 —— 不够就一个都不动 (半扣了就账乱了)。
   * @returns {Promise<{ok:boolean, missing?:string[], qty?:number}>}
   */
  async function consume(items) {
    var list = Array.isArray(items) ? items : [];
    if (!list.length) return { ok: true, qty: 0 };
    var need = {};
    list.forEach(function (it) {
      if (!it || !it.itemKey) return;
      need[it.itemKey] = (need[it.itemKey] || 0) + (Number(it.qty) || 0);
    });
    var keys = Object.keys(need);
    return withDb(async function (d) {
      var rows = await d.inventory.where('itemKey').anyOf(keys).toArray();
      var have = {};
      rows.forEach(function (r) { have[r.itemKey] = Number(r.qty) || 0; });
      var missing = [];
      keys.forEach(function (k) {
        if ((have[k] || 0) < need[k]) missing.push(k);
      });
      if (missing.length) return { ok: false, missing: missing };
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var row = rows.filter(function (r) { return r.itemKey === k; })[0];
        var next = (have[k] || 0) - need[k];
        if (next <= 0) await d.inventory.delete(row.id);
        else await d.inventory.put({ id: row.id, itemKey: k, qty: next, updatedAt: Date.now() });
      }
      return { ok: true, qty: keys.length };
    });
  }

  // ---------------------------------------------------------------- 插花成品 (2026-12-22)

  /**
   * 存一束插花成品。blob 直接进库（跟宠物贴图一样，不转 base64）。
   * arrangements 表老早就建好了，只是一直没人写 —— 这次正式启用。
   * @param {{key?:string, flowers?:Array, by?:string, blob?:Blob, name?:string}} record
   */
  async function saveArrangement(record) {
    var rec = record || {};
    return withDb(async function (d) {
      var row = {
        key: String(rec.key || ''),
        name: String(rec.name || ''),
        flowers: Array.isArray(rec.flowers) ? rec.flowers : [],
        by: String(rec.by || ''),
        createdAt: Date.now(),
        blob: rec.blob || null,
        mime: (rec.blob && rec.blob.type) || '',
      };
      var id = await d.arrangements.add(row);
      return Object.assign({ id: id }, row);
    });
  }

  /** 最近一束（没有就 null） */
  async function latestArrangement() {
    return withDb(async function (d) {
      var rows = await d.arrangements.orderBy('id').reverse().limit(1).toArray();
      return rows[0] || null;
    });
  }

  /** 所有插花成品（新的在前） */
  async function listArrangements() {
    return withDb(async function (d) {
      var rows = await d.arrangements.orderBy('id').reverse().toArray();
      return rows;
    });
  }

  // ---------------------------------------------------------------- 堆肥 (2026-12-22)

  /**
   * 堆肥箱现状。
   *   { id, scrap: 攒了几份厨余, startedAt: 投料时刻(空=没在发酵), ready: 能不能取了,
   *     remainHours: 还要几小时, pityCount: 连续几次没出稀有肥, table/doubleChance: 概率表 }
   */
  async function getCompost() {
    var c = catalog();
    var cfg = {
      scrapPerFert: (c && c.SCRAP_PER_FERT) || 3,
      hours: (c && c.COMPOST_HOURS) || 12,
      cap: (c && c.COMPOST_SCRAP_CAP) || 9,
      table: (c && c.COMPOST_TABLE) || [],
      doubleChance: (c && typeof c.COMPOST_DOUBLE_CHANCE === 'number') ? c.COMPOST_DOUBLE_CHANCE : 0.12,
      pityLimit: (c && c.COMPOST_PITY_LIMIT) || 10
    };
    var row = await withDb(function (d) { return d.compost.get('bin'); });
    var rec = row || { id: 'bin', scrap: 0, startedAt: null, updatedAt: 0 };
    var now = Date.now();
    var startedAt = rec.startedAt || null;
    var readyAt = startedAt ? startedAt + cfg.hours * 3600000 : 0;
    return {
      id: 'bin',
      scrap: Number(rec.scrap) || 0,
      startedAt: startedAt,
      readyAt: readyAt,
      ready: !!(startedAt && now >= readyAt),
      remainHours: startedAt ? Math.max(0, (readyAt - now) / 3600000) : 0,
      cap: cfg.cap,
      scrapPerFert: cfg.scrapPerFert,
      hours: cfg.hours,
      table: cfg.table,
      doubleChance: cfg.doubleChance,
      pityLimit: cfg.pityLimit,
      pityCount: Number(rec.pityCount) || 0,
      updatedAt: rec.updatedAt || 0
    };
  }

  /** 掷一次堆肥结果 (普通/高速/极速/有机, 按权重)。pity=true 时必出极速。 */
  function rollOneFert(c, forceRare) {
    var table = (c && c.COMPOST_TABLE) || [
      { key: 'fert_normal', w: 70 }, { key: 'fert_fast', w: 20 },
      { key: 'fert_rapid', w: 8 }, { key: 'fert_organic', w: 2 }
    ];
    if (forceRare) return 'fert_rapid';
    var total = table.reduce(function (a, b) { return a + (Number(b.w) || 0); }, 0) || 1;
    var r = Math.random() * total;
    for (var i = 0; i < table.length; i += 1) {
      r -= (Number(table[i].w) || 0);
      if (r <= 0) return table[i].key;
    }
    return table[table.length - 1].key;
  }

  /**
   * 投料时就把这一炉的结果掷好存进记录 —— 取肥只是领取, 不存在「取的时候再随机」
   * 那种可以刷的行为。
   * 保底: 连续 pityLimit 次没出极速/有机 → 这一炉必出极速。
   */
  function rollCompostBatch(c, pityCount) {
    var limit = (c && c.COMPOST_PITY_LIMIT) || 10;
    var forceRare = (Number(pityCount) || 0) >= limit;
    var first = rollOneFert(c, forceRare);
    var chance = (c && typeof c.COMPOST_DOUBLE_CHANCE === 'number') ? c.COMPOST_DOUBLE_CHANCE : 0.12;
    var doubleHit = Math.random() < chance;
    var items = [first];
    if (doubleHit) items.push(rollOneFert(c, false));
    return { items: items, double: doubleHit, forced: forceRare };
  }

  /** 加厨余 (做菜时调)。满了就丢掉, 不报错。 */
  async function addScrap(n) {
    var qty = Math.max(0, Number(n) || 0);
    if (!qty) return getCompost();
    var c = catalog();
    var cap = (c && c.COMPOST_SCRAP_CAP) || 9;
    await withDb(async function (d) {
      var row = await d.compost.get('bin');
      var rec = row || { id: 'bin', scrap: 0, startedAt: null };
      rec.scrap = Math.min(cap, (Number(rec.scrap) || 0) + qty);
      rec.updatedAt = Date.now();
      await d.compost.put(rec);
    });
    return getCompost();
  }

  /**
   * 记下「上一道菜的结果」(2026-12-24) —— 给 AI 自己的上下文用。
   *
   *   用户实测:「AI 说去炖鱼, 炖了三次, 鱼还躺在冰箱里, 厨余也没产生」。
   *   它不知道前几次全失败了 → 一直重复同一句话。跟钓鱼的 lastAiResult 一个路子。
   *   存在 meta 表里 (key = 'lastCook')。
   */
  async function recordLastCook(res) {
    try {
      await withDb(async function (d) {
        await d.meta.put({
          key: 'lastCook',
          value: {
            at: Date.now(),
            ok: !!(res && res.ok),
            name: (res && (res.name || res.dish)) || '',
            reason: (res && res.reason) || '',
            missing: (res && res.missing) || [],
            used: (res && res.used) || []
          }
        });
      });
    } catch (e) { /* ignore */ }
    return res;
  }

  /** 读「上一道菜的结果」 */
  async function getLastCook() {
    try {
      var row = await withDb(function (d) { return d.meta.where('key').equals('lastCook').first(); });
      return (row && row.value) || null;
    } catch (e) { return null; }
  }

  /**
   * 投料 —— 攒够 SCRAP_PER_FERT 份才能投, 投了就扣掉、开始计时, 同时掷好这一炉的肥。
   * @returns {Promise<{ok:boolean, reason?:string, state?:object, roll?:object}>}
   */
  async function startCompost() {
    var c = catalog();
    var need = (c && c.SCRAP_PER_FERT) || 3;
    var st = await getCompost();
    if (st.startedAt) return { ok: false, reason: 'already_fermenting', state: st };
    if (st.scrap < need) return { ok: false, reason: 'not_enough', need: need, state: st };
    var roll = rollCompostBatch(c, st.pityCount);
    await withDb(async function (d) {
      var row = await d.compost.get('bin');
      var rec = row || { id: 'bin', scrap: 0, startedAt: null };
      rec.scrap = (Number(rec.scrap) || 0) - need;
      rec.startedAt = Date.now();
      rec.updatedAt = rec.startedAt;
      rec.pending = { items: roll.items, double: roll.double, forced: roll.forced, rolledAt: rec.startedAt };
      await d.compost.put(rec);
    });
    return { ok: true, state: await getCompost(), roll: { double: roll.double } };
  }

  /**
   * 取肥 —— 发酵好了才能取, 按投料时掷好的结果发 (1 份或暴击 2 份)。
   * @returns {Promise<{ok:boolean, reason?:string, state?:object, items?:Array}>}
   */
  async function collectCompost() {
    var c = catalog();
    var st = await getCompost();
    if (!st.startedAt) return { ok: false, reason: 'not_started', state: st };
    if (!st.ready) return { ok: false, reason: 'not_ready', state: st };
    var granted = [];
    await withDb(async function (d) {
      var row = await d.compost.get('bin');
      var rec = row || { id: 'bin', scrap: 0, startedAt: null };
      var pending = rec.pending || { items: [(c && c.FERT_GIFT_KEY) || 'fert_normal'], double: false };
      var items = Array.isArray(pending.items) && pending.items.length
        ? pending.items
        : [(c && c.FERT_GIFT_KEY) || 'fert_normal'];
      for (var i = 0; i < items.length; i += 1) {
        await addItem(items[i], 1);
        granted.push(items[i]);
      }
      // 保底计数: 这一炉出了极速/有机就清零, 否则累加
      var gotRare = items.some(function (k) { return k === 'fert_rapid' || k === 'fert_organic'; });
      rec.pityCount = gotRare ? 0 : ((Number(rec.pityCount) || 0) + items.length);
      rec.startedAt = null;
      rec.pending = null;
      rec.updatedAt = Date.now();
      await d.compost.put(rec);
    });
    return { ok: true, state: await getCompost(), items: granted };
  }

  // ---------------------------------------------------------------- 鱼塘 (2026-12-23)

  /**
   * 鱼塘现状。
   *
   * 记录形状 (ponds 表, 一条一个塘):
   *   { id, updatedAt,
   *     shadow: { type, typeName, fishKey, x, y, spawnAt } | null,   // 水面上的鱼影
   *     session: { fishKey, shadowType, castAt, biteAt, phase } | null, // 正在钓的那一竿
   *     lastAiAt: 0,                                                 // AI 上次钓的时刻
   *     biggest: { itemKey, size, at, by } | null,                    // 本塘最大的一条
   *     total: 0 }                                                    // 一共钓到几条
   */
  async function getPond(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var row = await withDb(function (d) { return d.ponds.get(id); });
    var rec = row || { id: id, updatedAt: 0 };
    var now = Date.now();
    var cat = catalog();
    var fishing = (cat && cat.FISHING) || { shadowLifeMs: 3 * 60000, maxShadows: 1, respawnMs: [20000, 40000] };

    // ① 鱼影过期 → 游走
    var shadow = rec.shadow || null;
    if (shadow && now - (Number(shadow.spawnAt) || 0) > fishing.shadowLifeMs) shadow = null;

    // ② 正在钓的那一竿: 判断现在处于「等咬钩 / 咬钩窗口 / 已经错过」
    var session = rec.session || null;
    var phase = 'idle';
    var biteInMs = 0;
    var windowLeftMs = 0;
    if (session) {
      var biteAt = Number(session.biteAt) || 0;
      if (now < biteAt) {
        phase = 'waiting';
        biteInMs = biteAt - now;
      } else if (now <= biteAt + (fishing.biteWindowMs || 1000)) {
        phase = 'biting';
        windowLeftMs = (biteAt + (fishing.biteWindowMs || 1000)) - now;
      } else {
        phase = 'missed';
      }
    }

    // ③ 🔴 2026-12-28 用户实测:「AI 钓上来一条鱼以后就再也没有鱼影了,
    //    AI 也不起来, 在鱼塘边傻坐了一上午」。
    //    根因: 玩家抛了竿但【没有收】(castLine 会把 shadow 清掉、只留 session),
    //    比如关掉页面 / 那次点击没命中 / 咬钩时人不在。这条 session 会【永远】挂着:
    //      · getPond 只把 phase 标成 'missed', 但 session 不清
    //      · ensureShadow 第一句就是 `if (st.session) return` → 鱼影再也不生成
    //      · aiCast 找不到鱼影 → AI 也抛不了竿 → 只能一直坐那儿
    //    修法: 错过咬钩窗口超过 1 分钟还没人收竿 → 这一竿自动作废 (自愈)。
    //    ⚠️ 别把「咬钩窗口内」误清 —— 那时玩家可能正在点。
    if (session && phase === 'missed') {
      var missedAt = (Number(session.biteAt) || 0) + (fishing.biteWindowMs || 1000);
      if (now - missedAt > 60000) {
        var staleBiteAt = Number(session.biteAt) || 0;
        session = null;
        phase = 'idle';
        biteInMs = 0;
        windowLeftMs = 0;
        try {
          await withDb(function (d) {
            return d.ponds.get(id).then(function (row) {
              if (!row || !row.session) return null;
              // 再确认一次: 这期间可能已经被 reelIn 收掉了
              if ((Number(row.session.biteAt) || 0) !== staleBiteAt) return null;
              row.session = null;
              row.updatedAt = Date.now();
              return d.ponds.put(row);
            });
          });
        } catch (e) { /* 清不掉也不影响这一次判定 */ }
      }
    }

    // ④ 🔴 2026-12-28 用户原话:「他抛了竿没收竿，所以卡住了？
    //    他到时间了不是自动收竿的吗？」
    //    真相: 自动收竿【是有的】, 但它挂在【场景 tick】上 ——
    //    room-fishpond.js 的 tick() → aiTick() → store.aiReel(),
    //    而 tick() 第一行是 `if (!scene || sceneRef !== scene) return;`
    //    鱼塘模块只在【花园场景】挂着时才跑。玩家一进屋 / 页面切走 /
    //    场景重建, 那一竿就永远停在 biteAt, 没人收它:
    //      · aiSession 永久挂着
    //      · aiCast() 见到 aiSession 还在就直接 `already_casting` 拒绝
    //        → AI 从此【再也抛不了竿】, 只能坐在塘边 (用户说的「傻坐一上午」)
    //      · AI 的上下文一直说「你正在钓鱼, 这一竿还没收」
    //    修法: 过了咬钩时间 + 宽限期还没结算 → 【store 兜底结算】这一竿。
    //    场景正常跑的时候它总是先收 (biteAt 那一刻), 不会跟兜底打架
    //    (settleAiCast 认领: 只有同一竿才结算, 不会把一条鱼算两次)。
    var aiSession = rec.aiSession || null;
    if (aiSession && now - (Number(aiSession.biteAt) || 0) > AI_CAST_STALE_MS) {
      try {
        var settled = await settleAiCast(id, aiSession, now);
        if (settled) {
          rec = (await withDb(function (d) { return d.ponds.get(id); })) || rec;
          aiSession = rec.aiSession || null;
        }
      } catch (e) { /* 结算失败也别影响这一次读 */ }
    }

    return {
      id: id,
      shadow: shadow,
      session: session,
      phase: phase,
      biteInMs: biteInMs,
      windowLeftMs: windowLeftMs,
      lastAiAt: Number(rec.lastAiAt) || 0,
      // 2026-12-24: AI 自己的那一竿 (跟玩家的 rec.session 分开 ——
      //   用户选的「不占塘, 可以同时钓」)。
      aiSession: aiSession,
      // 2026-12-24: AI 上一竿的结果 (给 AI 自己的上下文用 —— 它得知道自己钓到没)
      lastAiResult: rec.lastAiResult || null,
      biggest: rec.biggest || null,
      total: Number(rec.total) || 0,
      updatedAt: Number(rec.updatedAt) || 0
    };
  }

  /** 补一个鱼影 (水面最多 maxShadows 个; 没有就掷一个) */
  async function ensureShadow(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var fishing = (cat && cat.FISHING) || { maxShadows: 1, respawnMs: [20000, 40000] };
    var st = await getPond(id);
    if (st.shadow) return st;
    // 2026-12-23: 正在钓的时候别再冒新影 —— 否则水面上两条鱼影, 玩家懵
    if (st.session) return st;
    var now = Date.now();
    var sh = (cat && cat.rollShadow) ? cat.rollShadow(now) : null;
    if (!sh) return st;
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      rec.shadow = sh;
      rec.updatedAt = now;
      await d.ponds.put(rec);
    });
    return getPond(id);
  }

  /**
   * 抛竿 —— 把鱼影变成「正在钓的那一竿」。
   * @returns {Promise<{ok:boolean, reason?:string, state?:object}>}
   */
  async function castLine(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var st = await getPond(id);
    if (st.session) return { ok: false, reason: 'already_casting', state: st };
    if (!st.shadow) return { ok: false, reason: 'no_shadow', state: st };
    var now = Date.now();
    var delay = (cat && cat.biteDelayMs) ? cat.biteDelayMs(st.shadow.type) : 20000;
    var session = {
      fishKey: st.shadow.fishKey,
      shadowType: st.shadow.type,
      castAt: now,
      biteAt: now + delay,
      phase: 'waiting'
    };
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      rec.session = session;
      rec.shadow = null;          // 抛竿后鱼影消失 (鱼被钩住了)
      rec.updatedAt = now;
      await d.ponds.put(rec);
    });
    return { ok: true, state: await getPond(id) };
  }

  /**
   * 收竿 —— 【人类靠这个】: 咬钩后 1 秒内收, 再按鱼影档位掷 humanRate。
   *   @returns {Promise<{ok:boolean, reason?:string, fish?:object, state?:object}>}
   *   reason: too_early(收早了) / too_late(收晚了) / slipped(脱钩了) / not_casting(没抛竿)
   */
  async function reelIn(pondId, by) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var st = await getPond(id);
    if (!st.session) return { ok: false, reason: 'not_casting', state: st };
    if (st.phase === 'waiting') {
      // 收早了 → 吓跑
      await withDb(async function (d) {
        var row = await d.ponds.get(id);
        var rec = row || { id: id };
        rec.session = null;
        rec.updatedAt = Date.now();
        await d.ponds.put(rec);
      });
      return { ok: false, reason: 'too_early', state: await getPond(id) };
    }
    if (st.phase === 'missed') {
      await withDb(async function (d) {
        var row = await d.ponds.get(id);
        var rec = row || { id: id };
        rec.session = null;
        rec.updatedAt = Date.now();
        await d.ponds.put(rec);
      });
      return { ok: false, reason: 'too_late', state: await getPond(id) };
    }
    // 咬钩窗口内 → 收准了还要掷一次「收上来」的概率
    //   【用户 2026-12-23 晚】「加一点钓上来的概率算了，这个钓鱼本来就是耐心游戏」
    //   → 小影 92% / 中影 82% / 大影 68% / 特大影 45%。
    //     不是「收准了就必中」, 但大部分能上来 —— 偶尔脱钩才像真的在钓鱼。
    var cfg = ((cat && cat.FISHING && cat.FISHING.shadows) || [])
      .filter(function (s) { return s.key === st.session.shadowType; })[0];
    var rate = (cfg && typeof cfg.humanRate === 'number') ? cfg.humanRate : 0.85;
    if (Math.random() >= rate) {
      await withDb(async function (d) {
        var row = await d.ponds.get(id);
        var rec = row || { id: id };
        rec.session = null;
        rec.updatedAt = Date.now();
        await d.ponds.put(rec);
      });
      return { ok: false, reason: 'slipped', state: await getPond(id) };
    }
    // 咬钩窗口内 + 掷中 → 中鱼
    var fish = (cat && cat.ITEMS) ? cat.ITEMS[st.session.fishKey] : null;
    var size = (cat && cat.rollFishSize) ? cat.rollFishSize(st.session.fishKey) : 0;
    var who = by || 'user';
    var now = Date.now();
    var showOff = (cat && cat.isShowOffFish) ? cat.isShowOffFish(st.session.fishKey) : false;
    var record = null;
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      var total = (Number(rec.total) || 0) + 1;
      var biggest = rec.biggest || null;
      if (!biggest || size > (Number(biggest.size) || 0)) {
        biggest = { itemKey: st.session.fishKey, size: size, at: now, by: who };
        record = biggest;
      }
      rec.session = null;
      rec.total = total;
      rec.biggest = biggest;
      rec.updatedAt = now;
      await d.ponds.put(rec);
    });
    await addItem(st.session.fishKey, 1);
    // 记一条钓鱼日志
    await withDb(async function (d) {
      await d.fishLog.put({ itemKey: st.session.fishKey, size: size, caughtAt: now, by: who });
    });
    return {
      ok: true,
      fish: { itemKey: st.session.fishKey, name: fish ? fish.name : st.session.fishKey,
        size: size, showOff: showOff },
      record: record,
      state: await getPond(id)
    };
  }

  /**
   * AI 那一竿的兜底结算宽限期 (毫秒) —— 2026-12-28
   *
   *   【用户原话】「他抛了竿没收竿，所以卡住了？他到时间了不是自动收竿的吗？」
   *   → 自动收竿【有】, 但它挂在【场景 tick】上, 场景不跑就没人收。
   *   → 宽限期过了还没结算, 就由 store 兜底结算 (跟 aiReel 同一套逻辑)。
   *     场景正常跑的时候它总是先收 (biteAt 那一刻), 30 秒宽限绰绰有余。
   */
  var AI_CAST_STALE_MS = 30000;

  /**
   * 结算 AI 的那一竿 (2026-12-28) —— 【store 内部共用的一套】。
   *
   *   · 场景 tick 正常跑 → room-fishpond.js 的 aiTick() 调 aiReel() → 走这里
   *   · 场景没跑 (玩家进屋 / 页面切走) → getPond() 兜底调这里
   *   两边结果一样: 掷一次 aiRate → 中了进冰箱 + 记 biggest + 写 lastAiResult。
   *
   *   ⚠️ 认领 (claim): 只有「这一竿还在、而且是同一竿」才结算,
   *      免得 store 兜底和场景 tick 同时收 → 同一条鱼被算两次。
   *
   * @returns {Promise<object|null>} {hit, fish, size, showOff} / null = 没结算成
   */
  async function settleAiCast(pondId, ses, now) {
    var id = pondId || 'garden-fish-pond-1';
    if (!ses) return null;
    var cat = catalog();
    var fishing = (cat && cat.FISHING) || {};
    var cfg = (fishing.shadows || []).filter(function (s) { return s.key === ses.shadowType; })[0];
    var rate = (cfg && typeof cfg.aiRate === 'number') ? cfg.aiRate : 0.5;
    var hit = Math.random() < rate;
    var fish = (cat && cat.ITEMS) ? cat.ITEMS[ses.fishKey] : null;
    var size = (cat && cat.rollFishSize) ? cat.rollFishSize(ses.fishKey) : 0;
    var showOff = (cat && cat.isShowOffFish) ? cat.isShowOffFish(ses.fishKey) : false;
    var claimed = false;
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      // 认领: 这一竿还在、而且是同一竿 (别把别人先结算掉的那一竿又算一次)
      if (!rec.aiSession) return;
      if ((Number(rec.aiSession.biteAt) || 0) !== (Number(ses.biteAt) || 0)) return;
      rec.aiSession = null;
      rec.lastAiAt = now;              // 冷却从这里算
      rec.updatedAt = now;
      // 2026-12-24: 记下「AI 上一竿的结果」——
      //   用户原话:「他一直不起来是他以为一直没钓到鱼, 如果知道, 自己就可以走了」。
      rec.lastAiResult = {
        at: now,
        hit: hit,
        fishKey: ses.fishKey,
        name: fish ? fish.name : ses.fishKey,
        size: size,
        showOff: showOff,
        biteAt: Number(ses.biteAt) || 0    // ← 记下是哪一竿 (别跟上一竿串味)
      };
      if (hit) {
        rec.total = (Number(rec.total) || 0) + 1;
        if (!rec.biggest || size > (Number(rec.biggest.size) || 0)) {
          rec.biggest = { itemKey: ses.fishKey, size: size, at: now, by: 'ai' };
        }
      }
      claimed = true;
      await d.ponds.put(rec);
    });
    if (!claimed) return null;
    if (hit) {
      await addItem(ses.fishKey, 1);
      await withDb(async function (d) {
        await d.fishLog.put({ itemKey: ses.fishKey, size: size, caughtAt: now, by: 'ai' });
      });
    }
    return {
      hit: hit,
      size: size,
      showOff: showOff,
      fish: hit
        ? { itemKey: ses.fishKey, name: fish ? fish.name : ses.fishKey, size: size, showOff: showOff }
        : null
    };
  }

  /**
   * AI 抛竿 (2026-12-24) —— 跟玩家【同一套节奏】: 抛竿 → 等咬钩 → 自动收竿。
   *
   * 用户原话:「那AI钓一次鱼不是秒钓？」+ 选了「改成完整流程（抛竿等咬钩）」
   *   「不占，可以同时钓」
   * → 以前 aiFish() 是【一次掷骰立刻出结果】(它不看画面, 不卡咬钩窗口),
   *   用户看着男娃坐下、一秒钟鱼就到手, 没有过程。
   * → 现在 AI 也走完整流程, 但用【独立字段 aiSession】,
   *   跟玩家的 rec.session 分开 —— 两边各钓各的, 互不阻塞。
   *
   * ⚠️ 跟 castLine 的区别: 【不清 shadow】。玩家的鱼影要留着,
   *   不然 AI 一抛竿用户就钓不成了。
   *
   * @returns {Promise<{ok:boolean, reason?:string, session?:object, state?:object}>}
   */
  async function aiCast(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var fishing = (cat && cat.FISHING) || {};
    var st = await getPond(id);
    var now = Date.now();
    if (st.aiSession) return { ok: false, reason: 'already_casting', state: st };
    if (now - (Number(st.lastAiAt) || 0) < (fishing.aiCooldownMs || 0)) {
      return { ok: false, reason: 'cooldown', state: st };
    }
    var sh = st.shadow;
    if (!sh) {
      // 没有鱼影 → 先补一个 (AI 自己找鱼影)
      st = await ensureShadow(id);
      sh = st.shadow;
    }
    if (!sh) return { ok: false, reason: 'no_shadow', state: st };
    var delay = (cat && cat.biteDelayMs) ? cat.biteDelayMs(sh.type) : 20000;
    var aiSession = {
      fishKey: sh.fishKey,
      shadowType: sh.type,
      castAt: now,
      biteAt: now + delay,
      phase: 'waiting'
    };
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      rec.aiSession = aiSession;
      // ⚠️ 刻意【不清 rec.shadow】—— 玩家那边还要钓。
      rec.updatedAt = now;
      await d.ponds.put(rec);
    });
    return { ok: true, session: aiSession, state: await getPond(id) };
  }

  /**
   * AI 收竿 (2026-12-24) —— 到点了掷一次 (按【影子档位】的 aiRate)。
   *
   * 什么时候调: 场景层 tick() 里发现 aiSession 到 biteAt 了就调它
   *   (定时器不放 store —— store 只管数据)。
   *
   * @returns {Promise<{ok:boolean, reason?:string, hit?:boolean, fish?:object, state?:object}>}
   */
  async function aiReel(pondId, expectedBiteAt) {
    var id = pondId || 'garden-fish-pond-1';
    var st = await getPond(id);
    var ses = st.aiSession;
    if (!ses) {
      // 2026-12-28: 已经被 store 兜底结算掉了 → 把那次结果【原样返回】,
      //   场景照常播报「钓到 / 鱼跑了」, 别播成「什么也没钓到」。
      var last = st.lastAiResult;
      if (last && expectedBiteAt && (Number(last.biteAt) || 0) === (Number(expectedBiteAt) || 0)) {
        return {
          ok: true,
          hit: !!last.hit,
          auto: true,
          fish: last.hit
            ? { itemKey: last.fishKey, name: last.name, size: last.size, showOff: !!last.showOff }
            : null,
          state: st
        };
      }
      return { ok: false, reason: 'not_casting', state: st };
    }
    var now = Date.now();
    if (now < (Number(ses.biteAt) || 0)) return { ok: false, reason: 'too_early', state: st };

    var r = await settleAiCast(id, ses, now);
    if (!r) {
      // 有人先结算了 → 同上, 把那次结果原样返回
      var st2 = await getPond(id);
      var last2 = st2.lastAiResult;
      if (last2 && (Number(last2.biteAt) || 0) === (Number(ses.biteAt) || 0)) {
        return {
          ok: true,
          hit: !!last2.hit,
          auto: true,
          fish: last2.hit
            ? { itemKey: last2.fishKey, name: last2.name, size: last2.size, showOff: !!last2.showOff }
            : null,
          state: st2
        };
      }
      return { ok: false, reason: 'not_casting', state: st2 };
    }
    return {
      ok: true,
      hit: r.hit,
      fish: r.fish,
      state: await getPond(id)
    };
  }

  /**
   * AI 钓鱼 (旧版, 一次掷骰立刻出结果) —— 保留给不需要「过程」的调用方。
   *   ⚠️ 小屋那条路现在走 aiCast + aiReel (见 room-fishpond.js), 不走这个。
   *   【用户 2026-12-23】「普通鱼也只能有 50 概率才行」→ 小影 50%, 越大越难。
   *   每个塘有冷却, 防止它无限刷。
   */
  async function aiFish(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var fishing = (cat && cat.FISHING) || { aiCooldownMs: 5 * 60000 };
    var st = await getPond(id);
    var now = Date.now();
    if (st.session) return { ok: false, reason: 'already_casting', state: st };
    if (now - (Number(st.lastAiAt) || 0) < (fishing.aiCooldownMs || 0)) {
      return { ok: false, reason: 'cooldown', state: st };
    }
    var sh = st.shadow;
    if (!sh) {
      // 没有鱼影 → 先补一个再钓 (AI 自己找鱼影)
      st = await ensureShadow(id);
      sh = st.shadow;
    }
    if (!sh) return { ok: false, reason: 'no_shadow', state: st };
    var cfg = (fishing.shadows || []).filter(function (s) { return s.key === sh.type; })[0];
    var rate = (cfg && typeof cfg.aiRate === 'number') ? cfg.aiRate : 0.5;
    var hit = Math.random() < rate;
    var fish = (cat && cat.ITEMS) ? cat.ITEMS[sh.fishKey] : null;
    var size = (cat && cat.rollFishSize) ? cat.rollFishSize(sh.fishKey) : 0;
    var showOff = (cat && cat.isShowOffFish) ? cat.isShowOffFish(sh.fishKey) : false;
    await withDb(async function (d) {
      var row = await d.ponds.get(id);
      var rec = row || { id: id };
      rec.shadow = null;
      rec.lastAiAt = now;
      rec.updatedAt = now;
      if (hit) {
        rec.total = (Number(rec.total) || 0) + 1;
        if (!rec.biggest || size > (Number(rec.biggest.size) || 0)) {
          rec.biggest = { itemKey: sh.fishKey, size: size, at: now, by: 'ai' };
        }
      }
      await d.ponds.put(rec);
    });
    if (hit) {
      await addItem(sh.fishKey, 1);
      await withDb(async function (d) {
        await d.fishLog.put({ itemKey: sh.fishKey, size: size, caughtAt: now, by: 'ai' });
      });
    }
    return {
      ok: true,
      hit: hit,
      fish: hit ? { itemKey: sh.fishKey, name: fish ? fish.name : sh.fishKey, size: size, showOff: showOff } : null,
      state: await getPond(id)
    };
  }

  /**
   * 最近的钓鱼记录 (面板「最近钓到」用)。
   */
  async function listFishLog(limit) {
    var n = Math.max(1, Number(limit) || 5);
    var rows = await withDb(function (d) { return d.fishLog.toArray(); });
    if (!rows || !rows.length) return [];
    rows.sort(function (a, b) { return (Number(b.caughtAt) || 0) - (Number(a.caughtAt) || 0); });
    return rows.slice(0, n);
  }

  // ---------------------------------------------------------------- 碗莲 (鱼池)

  /**
   * 列出鱼池里的碗莲 (含现在长到哪一段)。
   *   按种下的时间排 (先种的在前)。
   *   ⚠️ 阶段不存库 —— 靠 plantedAt + LOTUS_STAGE_HOURS 现场算, 关页面照长。
   */
  async function listLotus(pondId) {
    var id = pondId || 'garden-fish-pond-1';
    var cat = catalog();
    var rows = await withDb(function (d) {
      return d.lotus.where('pondId').equals(id).toArray();
    });
    if (!rows || !rows.length) return [];
    var now = Date.now();
    rows.sort(function (a, b) { return (Number(a.plantedAt) || 0) - (Number(b.plantedAt) || 0); });
    return rows.map(function (r) {
      var st = (cat && typeof cat.lotusStageOf === 'function')
        ? cat.lotusStageOf(r, now)
        : { stageKey: 'bloom', stageIndex: 2, bloom: true, progress: 1, remainHours: 0 };
      var def = (cat && cat.LOTUS) ? cat.LOTUS.filter(function (l) { return l.key === r.itemKey; })[0] : null;
      return {
        id: r.id,
        itemKey: r.itemKey,
        name: def ? def.name : r.itemKey,
        u: Number(r.u) || 0,
        v: Number(r.v) || 0,
        plantedAt: Number(r.plantedAt) || 0,
        stageKey: st.stageKey,
        stageIndex: st.stageIndex,
        progress: st.progress,
        bloom: !!st.bloom,
        remainHours: st.remainHours,
        texture: (cat && typeof cat.lotusTextureOf === 'function')
          ? cat.lotusTextureOf(r.itemKey, st.stageKey) : null,
      };
    });
  }

  /**
   * 种一朵碗莲。
   *   u/v = 水面椭圆归一化坐标 (圆心 = 原点, 半径 1; |uv| <= 1 才算在水里)。
   *   最多 LOTUS_MAX 朵 (用户 2026-12-23: 「那个池子放五朵的坑位没问题」)。
   */
  async function plantLotus(pondId, opts) {
    var id = pondId || 'garden-fish-pond-1';
    var o = opts || {};
    var cat = catalog();
    if (!cat || !cat.LOTUS) return { ok: false, reason: 'no_catalog' };
    var def = cat.LOTUS.filter(function (l) { return l.key === o.itemKey; })[0];
    if (!def) return { ok: false, reason: 'bad_item' };
    var rows = await listLotus(id);
    if (rows.length >= (cat.LOTUS_MAX || 5)) return { ok: false, reason: 'full', state: rows };
    var u = Number(o.u);
    var v = Number(o.v);
    if (!isFinite(u) || !isFinite(v)) return { ok: false, reason: 'bad_pos' };
    var now = Date.now();
    var rec = {
      pondId: id,
      itemKey: def.key,
      u: u,
      v: v,
      plantedAt: now,
      createdAt: now,
    };
    var newId = await withDb(function (d) { return d.lotus.add(rec); });
    rec.id = newId;
    return { ok: true, lotus: rec, state: await listLotus(id) };
  }

  /**
   * 摘走一朵 (用户: 「开花后可以摘」)。
   *   开花了 → 摘下来的花进库存当【花材】, 能拿去插花 (用户 2026-12-23:
   *     「这个碗莲也可以收获吧？也进插花系统」)。
   *   没开花的也能拔 (种错位置了得能改), 但不给花材。
   */
  async function removeLotus(pondId, lotusId) {
    var id = Number(lotusId);
    if (!isFinite(id)) return { ok: false, reason: 'bad_id' };
    var row = await withDb(function (d) { return d.lotus.get(id); });
    if (!row) return { ok: false, reason: 'not_found' };
    if (String(row.pondId) !== String(pondId || 'garden-fish-pond-1')) {
      return { ok: false, reason: 'not_this_pond' };
    }
    var cat = catalog();
    var st = (cat && typeof cat.lotusStageOf === 'function')
      ? cat.lotusStageOf(row, Date.now()) : null;
    var harvested = !!(st && st.bloom);
    var def = (cat && cat.LOTUS)
      ? cat.LOTUS.filter(function (l) { return l.key === row.itemKey; })[0] : null;
    var flowerKey = def ? def.flowerKey : null;
    await withDb(function (d) { return d.lotus.delete(id); });
    if (harvested && flowerKey) await addItem(flowerKey, 1);
    return {
      ok: true, removed: row, harvested: harvested, itemKey: flowerKey,
      state: await listLotus(pondId)
    };
  }

  // ---------------------------------------------------------------- 作物 / 地块 / meta

  /**
   * 某一块地上的所有作物行 (按 slotIndex 排)。
   * 一行 = 一个坑, 状态字段见 TABLES.crops 的注释。
   */
  async function listCrops(plotId) {
    if (!plotId) return [];
    var rows = await withDb(function (d) { return d.crops.where('plotId').equals(plotId).toArray(); });
    if (!rows) return [];
    rows.sort(function (a, b) { return (a.slotIndex || 0) - (b.slotIndex || 0); });
    return rows;
  }

  /** 写一批作物行 (按 plotId + slotIndex upsert —— 同一坑不会重复) */
  async function saveCrops(rows) {
    var list = Array.isArray(rows) ? rows : [];
    if (!list.length) return 0;
    var n = 0;
    await withDb(async function (d) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || !r.plotId) continue;
        var old = await d.crops.where('plotId').equals(r.plotId)
          .and(function (x) { return x.slotIndex === r.slotIndex; }).first();
        var rec = Object.assign({}, r);
        if (old) rec.id = old.id;
        await d.crops.put(rec);
        n++;
      }
    });
    return n;
  }

  /** 删掉某块地上的全部作物行 (收获完了 / 重新翻土时用) */
  async function clearCrops(plotId) {
    if (!plotId) return 0;
    var n = 0;
    await withDb(async function (d) {
      var rows = await d.crops.where('plotId').equals(plotId).toArray();
      for (var i = 0; i < rows.length; i++) {
        await d.crops.delete(rows[i].id);
        n++;
      }
    });
    return n;
  }

  /**
   * 删掉某块地上的【指定坑位】(2026-12-20: 每坑可以种不同的菜)。
   *
   * 【为什么需要】以前整块地只能种同一种, 收完一起清; 现在只收熟的那些坑,
   *   收完的那几个坑要单独清掉, 没熟的坑必须留着继续长。
   *
   * @param {string} plotId
   * @param {Array<number>} slotIndexes 要删的坑位号
   * @returns {Promise<number>} 删了几行
   */
  async function deleteCropSlots(plotId, slotIndexes) {
    if (!plotId) return 0;
    var want = (Array.isArray(slotIndexes) ? slotIndexes : []).map(function (x) { return Number(x); });
    if (!want.length) return 0;
    var n = 0;
    await withDb(async function (d) {
      var rows = await d.crops.where('plotId').equals(plotId).toArray();
      for (var i = 0; i < rows.length; i++) {
        if (want.indexOf(Number(rows[i].slotIndex)) < 0) continue;
        await d.crops.delete(rows[i].id);
        n++;
      }
    });
    return n;
  }

  /**
   * 读地块状态。
   * @returns {Promise<{plotId:string,state:string,updatedAt:number}|null>}
   *          没有记录 = 还没翻过土 (idle)。
   */
  async function getPlot(plotId) {
    if (!plotId) return null;
    var row = await withDb(function (d) { return d.plots.where('plotId').equals(plotId).first(); });
    if (!row) return null;
    return { plotId: row.plotId, state: row.state || 'idle', updatedAt: row.updatedAt || 0 };
  }

  /** 写地块状态 (idle / tilled / sown) */
  async function setPlot(plotId, state) {
    if (!plotId) return null;
    return withDb(async function (d) {
      var old = await d.plots.where('plotId').equals(plotId).first();
      var rec = { plotId: plotId, state: state || 'idle', updatedAt: Date.now() };
      if (old) rec.id = old.id;
      await d.plots.put(rec);
      return rec;
    });
  }

  // ---------------------------------------------------------------- meta (一次性标记)

  /** 读一个标记 (没有就是 undefined) */
  async function getMeta(key) {
    if (!key) return undefined;
    var row = await withDb(function (d) { return d.meta.where('key').equals(key).first(); });
    return row ? row.value : undefined;
  }

  /** 写一个标记 */
  async function setMeta(key, value) {
    if (!key) return undefined;
    return withDb(async function (d) {
      await d.meta.put({ key: key, value: value });
      return value;
    });
  }

  /**
   * 开局白送几份肥料 —— 【只送一次】。
   * ⚠️ 必须用 meta 表记住「送过了」: 否则用户把肥用完再进游戏, 又会被补一份,
   *    肥料就永远用不完 (踩过的坑: 一次性奖励要么给要么不给, 不能每次都给)。
   *
   * 2026-12-23: 白送数 3 -> 8 (花箱 8 个坑刚好施满一次)。老存档已经领过 3 份,
   *   直接改常量对它【不生效】→ 这里补一次差额 (8 - 3 = 5), 并且只补这一次。
   *   靠 meta.fertGiftAmount 记住「上次实际发了多少」, 以后常量再涨也照这个差额补。
   * @returns {Promise<boolean>} true = 这次真的送了
   */
  async function ensureSeeded() {
    var c = catalog();
    var gift = (c && typeof c.FERT_INITIAL_GIFT === 'number') ? c.FERT_INITIAL_GIFT : 0;
    if (gift <= 0) return false;
    var fertKey = (c && c.FERT_GIFT_KEY) || ((c && c.FERT && c.FERT[0] && c.FERT[0].key)) || 'fert_normal';
    var already = await getMeta('fertGiftGiven');
    if (!already) {
      await addItem(fertKey, gift);
      await setMeta('fertGiftGiven', Date.now());
      await setMeta('fertGiftAmount', gift);
      return true;
    }
    // 老存档: 领过但没记金额 → 按老常量 3 算, 补到当前数
    var given = await getMeta('fertGiftAmount');
    var got = (typeof given === 'number' && given > 0) ? given : 3;
    if (got >= gift) return false;
    await addItem(fertKey, gift - got);
    await setMeta('fertGiftAmount', gift);
    return true;
  }

  // ---------------------------------------------------------------- 备份接口

  /** 把 5 张表全 dump 出来 (给 garden-backup.js 用) */
  async function dumpTables() {
    var out = {};
    var names = Object.keys(TABLES);
    await withDb(async function (d) {
      for (var i = 0; i < names.length; i++) {
        out[names[i]] = await d[names[i]].toArray();
      }
    });
    return out;
  }

  /**
   * 还原 5 张表 —— 【合并】语义。
   * 为什么要合并而不是整库覆盖:
   *   备份是某一时刻的快照, 用户在这之后新收的菜/新钓的鱼不该被一次还原抹掉。
   *   跟小屋 (modules/room-backup.js) 的做法一致: 只覆盖备份里有的, 备份里没有的一个都不动。
   *   · inventory : 同 itemKey 数量【相加】
   *   · recipes   : 同 name 覆盖 (AI 菜谱可能被改进过)
   *   · 其余三张 : 按主键 upsert
   */
  async function restoreTables(tables) {
    if (!tables || typeof tables !== 'object') return { ok: false, reason: 'no_data' };
    var result = { inventory: 0, crops: 0, recipes: 0, fishLog: 0, arrangements: 0 };
    await withDb(async function (d) {
      var inv = Array.isArray(tables.inventory) ? tables.inventory : [];
      for (var i = 0; i < inv.length; i++) {
        var r = inv[i];
        if (!r || !r.itemKey) continue;
        var old = await d.inventory.where('itemKey').equals(r.itemKey).first();
        var add = Math.max(0, Number(r.qty) || 0);
        var rec = {
          itemKey: r.itemKey,
          qty: (old ? (Number(old.qty) || 0) : 0) + add,
          updatedAt: Date.now()
        };
        if (old) rec.id = old.id;
        await d.inventory.put(rec);
        result.inventory++;
      }
      var recipes = Array.isArray(tables.recipes) ? tables.recipes : [];
      for (var j = 0; j < recipes.length; j++) {
        var rc = recipes[j];
        if (!rc || !rc.name) continue;
        var oldR = await d.recipes.where('name').equals(rc.name).first();
        var recR = Object.assign({}, rc);
        if (oldR) recR.id = oldR.id;
        await d.recipes.put(recR);
        result.recipes++;
      }
      var crops = Array.isArray(tables.crops) ? tables.crops : [];
      for (var k = 0; k < crops.length; k++) {
        if (!crops[k]) continue;
        await d.crops.put(crops[k]);
        result.crops++;
      }
      var fish = Array.isArray(tables.fishLog) ? tables.fishLog : [];
      for (var m = 0; m < fish.length; m++) {
        if (!fish[m]) continue;
        await d.fishLog.put(fish[m]);
        result.fishLog++;
      }
      var arrs = Array.isArray(tables.arrangements) ? tables.arrangements : [];
      for (var n = 0; n < arrs.length; n++) {
        if (!arrs[n]) continue;
        await d.arrangements.put(arrs[n]);
        result.arrangements++;
      }
      // 2026-12-19 S2a: 新增的 plots / meta 也走同一套 upsert, 不用再单独写一遍
      var extra = ['plots', 'meta'];
      for (var e = 0; e < extra.length; e++) {
        var name = extra[e];
        var rows = Array.isArray(tables[name]) ? tables[name] : [];
        var count = 0;
        for (var p = 0; p < rows.length; p++) {
          var r = rows[p];
          if (!r) continue;
          if (name === 'plots') {
            // plotId 是唯一索引 —— 必须按 plotId 找旧行, 不能直接塞备份里的 id
            if (!r.plotId) continue;
            var oldP = await d.plots.where('plotId').equals(r.plotId).first();
            var recP = Object.assign({}, r);
            if (oldP) recP.id = oldP.id;
            await d.plots.put(recP);
          } else {
            // meta: key 是主键
            if (!r.key) continue;
            await d.meta.put({ key: r.key, value: r.value });
          }
          count++;
        }
        result[name] = count;
      }
    });
    return { ok: true, restored: result };
  }

  /** 清空库存 (调试/测试用) */
  async function clearAll() {
    return withDb(async function (d) {
      for (var name in TABLES) {
        await d[name].clear();
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- 对外

  var api = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    TABLES: TABLES,
    open: openDb,
    listInventory: listInventory,
    countOf: countOf,
    addItem: addItem,
    setQty: setQty,
    removeItem: removeItem,
    consume: consume,
    saveArrangement: saveArrangement,
    latestArrangement: latestArrangement,
    listArrangements: listArrangements,
    // 2026-12-22 堆肥
    getCompost: getCompost,
    addScrap: addScrap,
    startCompost: startCompost,
    collectCompost: collectCompost,
    migrateLegacyFert: migrateLegacyFertNow,
    // 2026-12-23 鱼塘
    getPond: getPond,
    ensureShadow: ensureShadow,
    castLine: castLine,
    reelIn: reelIn,
    aiFish: aiFish,
    // 2026-12-24: AI 的完整钓鱼流程 (抛竿 → 等咬钩 → 收竿), 跟玩家同一套节奏
    aiCast: aiCast,
    aiReel: aiReel,
    listFishLog: listFishLog,
    listLotus: listLotus,
    plantLotus: plantLotus,
    removeLotus: removeLotus,
    /** 探针用: 直接改鱼塘记录 (造鱼影 / 快进咬钩时间) */
    /** 探针用: 把某朵碗莲的种植时间往前拨几小时 (快进生长) */
    _debugSetLotusPlantedAt: function (lotusId, hoursAgo) {
      return withDb(async function (d) {
        var row = await d.lotus.get(Number(lotusId));
        if (!row) return null;
        row.plantedAt = Date.now() - (Number(hoursAgo) || 0) * 3600000;
        await d.lotus.put(row);
        return row;
      });
    },
    /** 探针用: 清掉某个塘的全部碗莲 */
    _debugClearLotus: function (pondId) {
      return withDb(async function (d) {
        var rows = await d.lotus.where('pondId').equals(pondId || 'garden-fish-pond-1').toArray();
        await Promise.all(rows.map(function (r) { return d.lotus.delete(r.id); }));
        return rows.length;
      });
    },
    _debugSetPond: function (id, patch) {
      return withDb(async function (d) {
        var row = await d.ponds.get(id);
        var rec = row || { id: id };
        Object.keys(patch || {}).forEach(function (k) { rec[k] = patch[k]; });
        rec.updatedAt = Date.now();
        await d.ponds.put(rec);
        return rec;
      });
    },
    /** 探针用: 把当前这一竿的咬钩时间往前/往后拨几秒 */
    _debugAdvanceBite: function (id, seconds) {
      return withDb(async function (d) {
        var row = await d.ponds.get(id);
        if (!row || !row.session) return null;
        row.session.biteAt = Date.now() + (Number(seconds) || 0) * 1000;
        row.updatedAt = Date.now();
        await d.ponds.put(row);
        return row.session.biteAt;
      });
    },
    /** 调试钩子: 把【AI 那一竿】的咬钩时间拨到 seconds 秒后 (探针用) */
    _debugAdvanceAiBite: function (id, seconds) {
      return withDb(async function (d) {
        var row = await d.ponds.get(id);
        if (!row || !row.aiSession) return null;
        row.aiSession.biteAt = Date.now() + (Number(seconds) || 0) * 1000;
        row.updatedAt = Date.now();
        await d.ponds.put(row);
        return row.aiSession.biteAt;
      });
    },
    /**
     * 调试钩子 (探针用, 不参与正式逻辑)。
     *   hours: 把当前这炉的 startedAt 往前拨几小时 —— 免得等 12 小时才能验「取肥」。
     *   pity:  设置保底计数。
     *   两者只改库里的记录, 不动别的。
     */
    _debugSetCompostStarted: function (hours) {
      return withDb(async function (d) {
        var row = await d.compost.get('bin');
        if (!row) return false;
        row.startedAt = Date.now() - Math.max(0, Number(hours) || 0) * 3600000;
        row.updatedAt = Date.now();
        await d.compost.put(row);
        return true;
      });
    },
    _debugSetPity: function (n) {
      return withDb(async function (d) {
        var row = await d.compost.get('bin');
        var rec = row || { id: 'bin', scrap: 0, startedAt: null };
        rec.pityCount = Math.max(0, Number(n) || 0);
        rec.updatedAt = Date.now();
        await d.compost.put(rec);
        return rec.pityCount;
      });
    },
    _debugResetFertForTest: function () {
      return withDb(async function (d) {
        await d.compost.delete('bin');
        var rows = await d.inventory.toArray();
        for (var i = 0; i < rows.length; i += 1) {
          if (rows[i] && String(rows[i].itemKey || '').indexOf('fert_') === 0) {
            await d.inventory.delete(rows[i].id);
          }
        }
        return true;
      });
    },
    // 2026-12-20 S3 做菜
    cook: cook,
    cookFree: cookFree,
    // 2026-12-24: 上一道菜的结果 (给 AI 的上下文 —— 它得知道自己做没做成)
    recordLastCook: recordLastCook,
    getLastCook: getLastCook,
    cookable: cookable,
    inventoryBrief: inventoryBrief,
    listCrops: listCrops,
    saveCrops: saveCrops,
    clearCrops: clearCrops,
    deleteCropSlots: deleteCropSlots,
    getPlot: getPlot,
    setPlot: setPlot,
    getMeta: getMeta,
    setMeta: setMeta,
    ensureSeeded: ensureSeeded,
    dumpTables: dumpTables,
    restoreTables: restoreTables,
    clearAll: clearAll
  };

  global.GardenStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
