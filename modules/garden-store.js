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
  var DB_VERSION = 1;

  // 表结构: 一次声明齐 (改动走 version(2).stores({...全部...}), 不能只写增量)
  var TABLES = {
    // 库存: 一个 itemKey 一行, qty 是数量
    inventory: '++id, &itemKey, updatedAt',
    // 地块上的作物: plotId + slotIndex 定位到某一格
    crops: '++id, plotId, slotIndex, itemKey, plantedAt',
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
    dumpTables: dumpTables,
    restoreTables: restoreTables,
    clearAll: clearAll
  };

  global.GardenStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
