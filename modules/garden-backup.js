// ============================================================
// modules/garden-backup.js
// 花园小屋二期 · 库存/作物/菜谱/钓鱼/插花 数据进备份  v0.0.1 · 2026-12-18
// ============================================================
//
// 【这一侧干什么】
//   备份/恢复模块 (modules/backup-import-export.js) 只扫主库 GeminiChatDB 的表,
//   扫不到独立库 GardenDB —— 二期的库存/作物/菜谱/钓鱼记录/插花成品全在 GardenDB 里。
//   本模块负责把 GardenDB 的 5 张表打包/还原。
//
// 【为什么不塞进 garden-store.js】
//   跟 modules/room-backup.js 一个道理: 备份这条线跟存储那条线拆开更好维护。
//   本文件【不进 URLS_TO_CACHE】, 跟 room-backup.js / chat-file-*.js 一样走网络
//   (带 ?v= → network-first, 改了立刻生效)。
//
// 【还原语义 = 合并, 不是覆盖】
//   备份是某一时刻的快照; 用户在这之后新收的菜不该被一次还原抹掉。
//   跟小屋 (room-backup.js) 的做法一致 —— 只覆盖备份里有的, 备份里没有的一个都不动。
//   具体每张表怎么合, 见 modules/garden-store.js 的 restoreTables()。
//
// ============================================================

(function (global) {
  'use strict';

  function store() {
    return global.GardenStore || null;
  }

  /**
   * 打包二期数据 (给备份用)。
   * @returns {Promise<Object>} { version, exportedAt, tables: {表名: 行数组} }
   */
  async function exportBackupData() {
    var s = store();
    if (!s || typeof s.dumpTables !== 'function') {
      console.warn('[花园库备份] 库存模块没加载, 二期数据这次没带上');
      return null;
    }
    try {
      var tables = await s.dumpTables();
      if (!tables) return null;
      var counts = {};
      Object.keys(tables).forEach(function (k) {
        counts[k] = Array.isArray(tables[k]) ? tables[k].length : 0;
      });
      console.log('[花园库备份] 已打包: 库存 ' + counts.inventory + ' 项, 作物 ' + counts.crops +
        ' 株, 菜谱 ' + counts.recipes + ' 道, 钓鱼 ' + counts.fishLog + ' 条, 插花 ' + counts.arrangements + ' 件');
      return {
        version: 1,
        exportedAt: Date.now(),
        tables: tables,
        counts: counts
      };
    } catch (e) {
      console.warn('[花园库备份] 二期数据导出失败（不影响其它数据）', e);
      return null;
    }
  }

  /**
   * 还原二期数据 (给导入用)。
   * 备份里没这一节 = 老备份, 跳过。
   * @param {Object} section 备份里的 garden 那一节
   * @returns {Promise<Object>} { ok, restored:{表名:条数} }
   */
  async function importBackupData(section) {
    if (!section || typeof section !== 'object') {
      console.log('[花园库备份] 备份里没有二期数据（可能是旧版备份），已跳过');
      return { ok: false, restored: null };
    }
    var s = store();
    if (!s || typeof s.restoreTables !== 'function') {
      console.warn('[花园库备份] 库存模块没加载，二期数据这次没能还原');
      return { ok: false, restored: null };
    }
    try {
      var r = await s.restoreTables(section.tables || section);
      console.log('[花园库备份] 二期数据已还原:', r && r.restored);
      return { ok: true, restored: (r && r.restored) || null };
    } catch (e) {
      console.warn('[花园库备份] 二期数据还原失败', e);
      return { ok: false, restored: null };
    }
  }

  global.GardenBackup = {
    exportBackupData: exportBackupData,
    importBackupData: importBackupData
  };
})(typeof window !== 'undefined' ? window : globalThis);
