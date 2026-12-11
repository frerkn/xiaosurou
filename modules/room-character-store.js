// ============================================================================
// room-character-store.js — 花园小屋 · 人物素材存储 + 自动压缩 (2026-12-07)
// ============================================================================
//
// 【存在哪】独立 IndexedDB (RoomCharacterDB), 不碰宿主的 GeminiChatDB。
//   理由跟 CoveWalkDB 一个: 沙盒跟宿主同源, 让两边去抢同一个 Dexie 库的版本号
//   是这个项目踩过的坑 (cinema-sandbox 那次)。自己开一个库, 版本只有自己说了算。
//   表:
//     frames  { path: 角色包里那张图的路径, blob: 压缩后的图, updatedAt }
//     meta    { id:'identity', ownerName, companionName }
//
//   为什么用【角色包里的路径】当主键, 而不是我自己编的槽位号:
//     路径是引擎唯一认的东西。小屋那边只要遍历角色包, 看到哪个路径有用户上传的图,
//     就换成用户那张 —— 不用两边约定一套编号, 也不会对不上。
//     (actions.read / actions.work 指向的就是 actions.sit 那个路径,
//      所以用户换了「坐」, 看书和工作会跟着一起换, 不用传两遍。)
//
// 【压缩成什么样】
//   站立/走路 → 192×304    坐/坐地 → 192×280    躺/睡 → 224×336
//   坐吧台    → 原图比例, 长边最多 768 (引擎用 free 模式按原图像素画)
//   做法: 等比缩放 + 居中放进目标画布 + 保留透明 → WebP (支持 alpha, 比 PNG 小 5~8 倍)
//   绝不做的事: 拉伸变形 (角色会变胖变瘦) / 裁掉多余部分 (会切掉手脚)
//
// 【为什么不用 JPEG】
//   JPEG 没有 alpha, 透明背景会变成一块黑/白方块贴在地板上。WebP 支持 alpha。
//   极老的浏览器不认 WebP → 退回 PNG (保住透明), 绝不退 JPEG。
// ============================================================================

(function (global) {
  'use strict';

  var DB_NAME = 'RoomCharacterDB';
  var DB_VERSION = 1;
  var STORE_FRAMES = 'frames';
  var STORE_META = 'meta';
  var META_ID = 'identity';

  var WEBP_QUALITY = 0.86;
  var FREE_MAX_EDGE = 768;   // free 模式 (坐吧台) 的长边上限

  // ---------------------------------------------------------------- IndexedDB

  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error('这个浏览器不支持 IndexedDB')); return; }
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_FRAMES)) {
          db.createObjectStore(STORE_FRAMES, { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('打不开本地库')); };
      req.onblocked = function () { reject(new Error('本地库被别的标签页占着，关掉其它页面再试')); };
    });
    return dbPromise;
  }

  function tx(store, mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(store, mode);
        var os = t.objectStore(store);
        var out;
        try { out = fn(os); } catch (e) { reject(e); return; }
        t.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { reject(t.error || new Error('本地库写入失败')); };
        t.onabort = function () { reject(t.error || new Error('本地库写入被中断')); };
      });
    });
  }

  // ---------------------------------------------------------------- 图片处理

  /**
   * 解码成 HTMLImageElement。
   * ⚠️ 判图不能只看 file.type / 扩展名 —— iOS 上 file.type 经常是空串,
   *    file.name 也可能没有扩展名, 那样会把正常图片全拒掉。只能真解码。
   */
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片解不开（可能格式浏览器不支持）'));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (b) {
          if (b) resolve(b); else reject(new Error('toBlob 返回空'));
        }, type, quality);
      } catch (e) { reject(e); }
    });
  }

  /**
   * 把一张用户选的图压成【规定画布】。
   *
   * @param {File|Blob} file
   * @param {number[]|null} target [宽,高]; null = free 模式 (原图比例, 长边 ≤ 768)
   * @returns {Promise<{blob, width, height, srcW, srcH, format, savedKB}>}
   */
  async function compress(file, target) {
    var img = await loadImage(file);
    var srcW = img.naturalWidth || img.width;
    var srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) throw new Error('图片尺寸读不出来');

    var canvas = document.createElement('canvas');
    var ctx;
    var drawW, drawH, dx, dy;

    if (target && target[0] > 0 && target[1] > 0) {
      // 固定画布: 等比缩放到能放下的最大尺寸, 居中。绝不拉伸, 绝不裁切。
      var scale = Math.min(target[0] / srcW, target[1] / srcH);
      drawW = Math.max(1, Math.round(srcW * scale));
      drawH = Math.max(1, Math.round(srcH * scale));
      canvas.width = target[0];
      canvas.height = target[1];
      dx = Math.round((target[0] - drawW) / 2);
      dy = Math.round((target[1] - drawH) / 2);
    } else {
      // free 模式: 保持原图比例, 只压到长边上限 (引擎按原图像素画)
      var s2 = Math.min(1, FREE_MAX_EDGE / Math.max(srcW, srcH));
      drawW = Math.max(1, Math.round(srcW * s2));
      drawH = Math.max(1, Math.round(srcH * s2));
      canvas.width = drawW;
      canvas.height = drawH;
      dx = 0;
      dy = 0;
    }

    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, canvas.width, canvas.height);   // 透明底
    ctx.drawImage(img, dx, dy, drawW, drawH);

    var out = null;
    var format = 'image/webp';
    try { out = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY); } catch (e) { out = null; }
    if (!out || out.type.indexOf('webp') === -1) {
      out = await canvasToBlob(canvas, 'image/png');
      format = 'image/png';
    }

    return {
      blob: out,
      width: canvas.width,
      height: canvas.height,
      srcW: srcW,
      srcH: srcH,
      format: format,
      savedKB: Math.max(0, Math.round((file.size - out.size) / 1024)),
    };
  }

  /**
   * 只读尺寸, 【不改图】—— 双人图用: 必须跟内置那张同尺寸, 不缩放不重编码。
   * (用户 2026-12-11: 「上传的时候压缩不行吗? 那就要求用户自己压缩」)
   */
  async function readImageSize(file) {
    var img = await loadImage(file);
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('图片尺寸读不出来');
    return { width: w, height: h };
  }

  // ---------------------------------------------------------------- 读写

  function saveFrame(path, blob, extra) {
    var record = {
      path: path,
      blob: blob,
      updatedAt: Date.now(),
    };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) record[k] = extra[k];
      }
    }
    return tx(STORE_FRAMES, 'readwrite', function (os) { os.put(record); })
      .then(function () { return record; });
  }

  function deleteFrame(path) {
    return tx(STORE_FRAMES, 'readwrite', function (os) { os.delete(path); })
      .then(function () { return true; });
  }

  function deleteFrames(paths) {
    var list = Array.prototype.slice.call(paths || []);
    if (!list.length) return Promise.resolve(0);
    return tx(STORE_FRAMES, 'readwrite', function (os) {
      list.forEach(function (p) { os.delete(p); });
      return list.length;
    });
  }

  /** 已经被用户换掉图的路径集合。 */
  function listFramePaths() {
    return tx(STORE_FRAMES, 'readonly', function (os) { return os.getAllKeys(); })
      .then(function (keys) { return new Set(keys || []); })
      .catch(function () { return new Set(); });
  }

  function getFrame(path) {
    return tx(STORE_FRAMES, 'readonly', function (os) { return os.get(path); })
      .then(function (rec) { return rec || null; })
      .catch(function () { return null; });
  }

  function getIdentity() {
    return tx(STORE_META, 'readonly', function (os) { return os.get(META_ID); })
      .then(function (rec) {
        return {
          ownerName: (rec && rec.ownerName) || '',
          companionName: (rec && rec.companionName) || '',
        };
      })
      .catch(function () { return { ownerName: '', companionName: '' }; });
  }

  function setIdentity(identity) {
    var record = {
      id: META_ID,
      ownerName: (identity && identity.ownerName) || '',
      companionName: (identity && identity.companionName) || '',
      updatedAt: Date.now(),
    };
    return tx(STORE_META, 'readwrite', function (os) { os.put(record); })
      .then(function () { return record; });
  }

  global.RoomCharacterStore = {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    STORE_FRAMES: STORE_FRAMES,
    STORE_META: STORE_META,
    META_ID: META_ID,
    FREE_MAX_EDGE: FREE_MAX_EDGE,
    WEBP_QUALITY: WEBP_QUALITY,
    compress: compress,
    readImageSize: readImageSize,
    saveFrame: saveFrame,
    deleteFrame: deleteFrame,
    deleteFrames: deleteFrames,
    listFramePaths: listFramePaths,
    getFrame: getFrame,
    getIdentity: getIdentity,
    setIdentity: setIdentity,
  };
})(window);
