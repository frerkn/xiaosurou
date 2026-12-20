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
  var DB_VERSION = 2;   // 2026-12-20: 新增 deleteCropSlots() —— 表结构没变, 不用升版本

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
    arrangements: '++id, key, createdAt'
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
      return d;
    })();
    // ⚠️ 失败时把缓存清掉 —— 否则这个库一辈子开不起来 (room-character-store 踩过)
    dbPromise = p.catch(function (e) {
      dbPromise = null;
      throw e;
    });
    return dbPromise;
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
      name: def ? def.name : row.itemKey,
      cat: def ? def.cat : 'other',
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
  async function addItem(itemKey, qty) {
    if (!itemKey) return 0;
    var delta = Number(qty) || 0;
    if (!delta) return countOf(itemKey);
    return withDb(async function (d) {
      var row = await d.inventory.where('itemKey').equals(itemKey).first();
      var next = Math.max(0, (row ? (Number(row.qty) || 0) : 0) + delta);
      var rec = { itemKey: itemKey, qty: next, updatedAt: Date.now() };
      if (row) rec.id = row.id;
      await d.inventory.put(rec);
      return next;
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
   * ⚠️ 必须用 meta 表记住「送过了」: 否则用户把 3 份用完再进游戏, 又会被补 3 份,
   *    肥料就永远用不完 (踩过的坑: 一次性奖励要么给要么不给, 不能每次都给)。
   * @returns {Promise<boolean>} true = 这次真的送了
   */
  async function ensureSeeded() {
    var c = catalog();
    var gift = (c && typeof c.FERT_INITIAL_GIFT === 'number') ? c.FERT_INITIAL_GIFT : 0;
    if (gift <= 0) return false;
    var already = await getMeta('fertGiftGiven');
    if (already) return false;
    var fertKey = (c && c.FERT && c.FERT[0] && c.FERT[0].key) || 'fert_general';
    await addItem(fertKey, gift);
    await setMeta('fertGiftGiven', Date.now());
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
