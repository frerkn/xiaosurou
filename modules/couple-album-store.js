/* ============================================================
 * 情侣空间相册 · 图片压缩 + 落库
 * ------------------------------------------------------------
 * 【为什么必须有这个文件】
 * 相册的图片一直【原样 base64 塞进 localStorage】(coupleAlbum_<charId>)。
 * 浏览器给 localStorage 的总上限约 5MB, 而一张 AI 竖图 (1024x1792)
 * 转 base64 就有 3~5MB —— 写进去必抛 QuotaExceededError。
 * 旧代码把这个异常 catch 掉只打一行 console, 于是:
 *   生图站已经出图 (钱花了) → PWA 里连配文卡片都没有 → 用户全程不知情。
 * (用户实测: 生图站有 2 条生成记录, PWA 里相册/朋友圈/聊天哪哪都看不见图。)
 *
 * 【这里做什么】
 * ① compress() / slimPhotos(): 缩到长边上限 + 压成 webp/jpeg, 压到目标体积以内。
 *    连老照片一起瘦身 —— 老的不腾地方, 新的照样写不进去。
 * ② saveAlbumPhotosToStorage(): 写 localStorage 的【唯一一份实现】,
 *    配额满了会把最早一张带图的降级成纯文字 (配文/标签都留着) 再重试,
 *    实在不行就明确报错 —— 不再静默。
 *
 * 【兼容 / 兜底】
 * · 浏览器不支持 webp 时 toDataURL 会退回 png → 这里检测后改走 jpeg(铺白底)。
 * · 解码失败 / 不是 data URL → 原样返回, 绝不阻断主流程。
 * · 父页面(couple-space.js)和相册子页(330--main/index.html)共用这一份。
 * ============================================================ */
(function () {
  'use strict';

  const CFG = {
    maxSide: 1024,            // 长边上限 (像素)
    quality: 0.78,            // 初始画质
    targetBytes: 140 * 1024,  // 单张目标上限 (约 140KB)
    skipBytes: 60 * 1024,     // 小于这个体积就【不再折腾】
    minQuality: 0.45,
    minSide: 480              // 再压也不能小于这个长边
  };

  function isDataUrl(v) {
    return typeof v === 'string' && v.slice(0, 11) === 'data:image/';
  }

  // base64 字符数 → 约略字节数
  function approxBytes(dataUrl) {
    if (!isDataUrl(dataUrl)) return 0;
    const i = dataUrl.indexOf(',');
    if (i < 0) return 0;
    const b64 = dataUrl.slice(i + 1);
    const pad = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
    return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
  }

  // 是不是"存储空间不够"
  function isQuotaError(e) {
    if (!e) return false;
    return e.name === 'QuotaExceededError'
      || e.name === 'NS_ERROR_DOM_QUOTA_REACHED'
      || e.code === 22
      || e.code === 1014;
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片解码失败')); };
      img.src = src;
    });
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function encode(canvas, mime, quality, needOpaqueBg) {
    if (mime === 'image/jpeg' && needOpaqueBg) {
      // jpeg 不支持透明 → 先铺一层白底, 否则透明区域会变黑
      const c2 = makeCanvas(canvas.width, canvas.height);
      const x2 = c2.getContext('2d');
      x2.fillStyle = '#ffffff';
      x2.fillRect(0, 0, c2.width, c2.height);
      x2.drawImage(canvas, 0, 0);
      return c2.toDataURL('image/jpeg', quality);
    }
    return canvas.toDataURL(mime, quality);
  }

  /**
   * 压一张图 (data URL → data URL)
   * @param {string} dataUrl
   * @param {object} [opts] 覆盖 CFG
   * @returns {Promise<string>} 压完的 data URL (压不了就原样返回)
   */
  async function compress(dataUrl, opts) {
    const o = Object.assign({}, CFG, opts || {});
    if (!isDataUrl(dataUrl)) return dataUrl;

    const before = approxBytes(dataUrl);
    if (before && before <= o.skipBytes) return dataUrl;

    let img;
    try {
      img = await loadImage(dataUrl);
    } catch (e) {
      console.warn('[相册压缩] 解码失败, 原样保留:', (e && e.message) || e);
      return dataUrl;
    }

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return dataUrl;

    const scale = Math.min(1, o.maxSide / Math.max(w, h));
    let cw = Math.max(1, Math.round(w * scale));
    let ch = Math.max(1, Math.round(h * scale));

    let canvas = makeCanvas(cw, ch);
    canvas.getContext('2d').drawImage(img, 0, 0, cw, ch);

    // 先试 webp (支持透明); 浏览器不支持时 toDataURL 会退回 png → 改走 jpeg
    // ⚠️ 判定必须用 startsWith: 'data:image/webp' 是 14 个字符,
    //    用 slice(0, 11) 去比永远不相等 ⇒ 每次都白退回 jpeg (2026-12-09 自测抓到)
    let mime = 'image/webp';
    let out = encode(canvas, mime, o.quality, false);
    if (!out || !out.startsWith('data:image/webp')) {
      mime = 'image/jpeg';
      out = encode(canvas, mime, o.quality, true);
    }

    // 还是太大 → 先降画质, 画质到底了再降尺寸
    let quality = o.quality;
    let guard = 0;
    while (approxBytes(out) > o.targetBytes && guard < 5) {
      guard++;
      if (quality > o.minQuality) {
        quality = Math.max(o.minQuality, quality - 0.12);
      } else if (Math.max(cw, ch) > o.minSide) {
        const s = Math.max(o.minSide / Math.max(cw, ch), 0.35);
        cw = Math.max(1, Math.round(cw * s));
        ch = Math.max(1, Math.round(ch * s));
        canvas = makeCanvas(cw, ch);
        canvas.getContext('2d').drawImage(img, 0, 0, cw, ch);
      } else {
        break;
      }
      out = encode(canvas, mime, quality, mime === 'image/jpeg');
    }

    const after = approxBytes(out);
    if (before && after && after >= before) {
      // 压完反而更大 (极少见) → 用原图, 别把画质白白损失掉
      return dataUrl;
    }
    return out;
  }

  /**
   * 压一张照片对象里的图 (返回新对象, 不改原对象)
   * @returns {Promise<object>}
   */
  async function compressPhoto(photo, opts) {
    if (!photo || !isDataUrl(photo.imageData)) return photo;
    try {
      const small = await compress(photo.imageData, opts);
      if (small === photo.imageData) return photo;
      return Object.assign({}, photo, { imageData: small });
    } catch (e) {
      console.warn('[相册压缩] 单张压缩失败, 原样保留:', (e && e.message) || e);
      return photo;
    }
  }

  /**
   * 把一批照片里【还很大】的图都压小 (老照片 + 新照片一起)
   * @returns {Promise<Array>} 新数组
   */
  async function slimPhotos(photos, opts) {
    if (!Array.isArray(photos) || !photos.length) return photos;
    const out = [];
    for (const p of photos) {
      out.push(await compressPhoto(p, opts));
    }
    return out;
  }

  /**
   * 把相册照片数组写进 localStorage —— 【唯一一份实现】(父页面/相册子页共用)
   *
   * 流程: 压图(新图+老照片一起瘦身) → 写 → 写不下就把最早一张带图的
   *       降级成纯文字(配文/标签都留着)再写一次 → 还是不行就明确报错。
   *
   * @param {string} key   localStorage 键 (coupleAlbum_<charId>)
   * @param {Array}  list  照片数组
   * @param {object} [opts]
   *   storage       自定义 storage (测试用; 默认 localStorage)
   *   slim          是否压图 (默认 true)
   *   degradeOldest 配额满了要不要降级最早一张 (默认 true)
   *   protectId     不许降级的那张 (一般是刚加进来的新照片)
   * @returns {Promise<{ok:boolean, degraded:boolean, error:Error|null}>}
   */
  async function saveAlbumPhotosToStorage(key, list, opts) {
    const o = Object.assign({ slim: true, degradeOldest: true }, opts || {});
    const storage = o.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!storage) return { ok: false, degraded: false, error: new Error('没有可用的 localStorage') };

    let items = Array.isArray(list) ? list : [];
    if (o.slim) {
      try {
        items = await slimPhotos(items);
      } catch (e) {
        console.warn('[相册] 压缩失败, 按原样存:', (e && e.message) || e);
      }
    }

    const write = (arr) => storage.setItem(key, JSON.stringify(arr));

    try {
      write(items);
      return { ok: true, degraded: false, error: null };
    } catch (e) {
      if (!isQuotaError(e)) return { ok: false, degraded: false, error: e };
      if (!o.degradeOldest) return { ok: false, degraded: false, error: e };

      // 空间不够 → 找最早一张【不是新照片】的带图记录降级成纯文字, 再试一次
      const victim = items.findIndex(function (p) {
        if (!p || typeof p.imageData !== 'string') return false;
        if (p.imageData.indexOf('data:') !== 0) return false;
        if (o.protectId && p.id === o.protectId) return false;
        return true;
      });
      if (victim < 0) return { ok: false, degraded: false, error: e };

      const retry = items.slice();
      retry[victim] = Object.assign({}, retry[victim], { imageData: null, type: 'text' });
      try {
        write(retry);
        return { ok: true, degraded: true, error: e };
      } catch (e2) {
        return { ok: false, degraded: true, error: e2 };
      }
    }
  }

  const api = {
    CFG,
    compress,
    compressPhoto,
    slimPhotos,
    saveAlbumPhotosToStorage,
    approxBytes,
    isDataUrl,
    isQuotaError
  };
  window.CoupleAlbumStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
