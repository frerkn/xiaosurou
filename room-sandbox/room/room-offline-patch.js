/**
 * 花园小屋 —— file:// 离线补丁 (2026-12-07)
 *
 * 背景: 本地文件版 (双击 index.html) 是 file:// 协议, 浏览器有三条硬限制:
 *   ① <script type="module"> → CORS 拦截 (origin=null), 根本不执行
 *   ② XHR / fetch 读本地文件 → NetworkError / Failed to fetch
 *   ③ 宿主页读 iframe 内部 → SecurityError (跨源)
 *
 *   ① 由 room/tools/build-offline-bundle.mjs 把三个 module 拼成 classic bundle 解决。
 *   ② 由本文件解决, 分两路:
 *      · 图片 → Phaser 4 的 ImageFile【没有覆盖 load()】, 于是走了基类的 load() → XHR → 挂。
 *        但它自带的 loadImage() 其实是【用 <img> 标签加载】的 —— 改走它, file:// 下就能加载。
 *        (所以 246 张图 / 70.8MB 一张都不用内联)
 *      · JSON / Tiled 地图 → 发 XHR 前把 url 换成 blob: URL。
 *        实测 file:// 下 XHR/fetch 读 data: URI 和 blob: URL 都返回 200。
 *   ③ 不影响本文件 —— 宿主↔沙盒之间只走 postMessage, 跨源也能用。
 *
 * RoomScene.js / main.js / RoomServiceClient.js 一个字节都没改。
 *
 * ⚠️ 只在 file:// 下生效 —— http(s) 下原样走网络, 线上行为完全不变。
 */
(function (global) {
  'use strict';

  var DATA = global.__ROOM_DATA__;
  if (!DATA) {
    console.warn('[room-offline] 没找到 window.__ROOM_DATA__, 跳过离线补丁');
    return;
  }
  if (location.protocol !== 'file:') return;

  var Ph = global.Phaser;
  if (!Ph || !Ph.Loader) {
    console.warn('[room-offline] 没找到 Phaser.Loader, 只接管 fetch');
  }

  // ---------------------------------------------------------------- URL → 内联数据
  var byPath = {};
  Object.keys(DATA).forEach(function (key) {
    var p = String(key).split('?')[0];
    if (byPath[p] === undefined) byPath[p] = DATA[key];
  });

  function lookup(url) {
    if (typeof url !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(DATA, url)) return DATA[url];
    var p = url.split('?')[0];
    return Object.prototype.hasOwnProperty.call(byPath, p) ? byPath[p] : null;
  }

  var blobCache = {};
  function toBlobUrl(raw) {
    if (!blobCache[raw]) {
      blobCache[raw] = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    }
    return blobCache[raw];
  }

  // ---------------------------------------------------------------- 1. fetch
  // RoomScene 的「刷新房间」会 fetch(种子?refresh=时间戳), main.js 读配置包也走 fetch。
  var origFetch = global.fetch;
  global.fetch = function (input) {
    var url = typeof input === 'string' ? input : (input && input.url);
    var raw = lookup(url);
    if (raw !== null) {
      return Promise.resolve(new Response(raw, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));
    }
    return origFetch.apply(this, arguments);
  };

  if (!Ph || !Ph.Loader) return;

  var L = Ph.Loader;
  var FILE_LOADED = L.FILE_LOADED;
  var FILE_LOADING = L.FILE_LOADING;
  var FILE_POPULATED = L.FILE_POPULATED;

  // ---------------------------------------------------------------- 2. 图片: 改走 <img>
  // Phaser 4 的 ImageFile 自带 loadImage() (new Image + src), 不用 XHR。
  // 但它没覆盖 load(), 于是基类 load() 走了 XHR → file:// 下被 CORS 拦死。
  // 这里把 load() 指向 loadImage(), 并把 onProcess() 指向 onProcessImage()
  // (onProcessImage 就是「data 已就绪 → 直接完成」那条分支)。
  var ImageFile = L.FileTypes && L.FileTypes.ImageFile;
  if (ImageFile) {
    var imgProto = ImageFile.prototype;
    imgProto.load = function () {
      if (this.state === FILE_POPULATED) {
        this.loader.nextFile(this, true);
        return;
      }
      this.state = FILE_LOADING;
      // GetURL 会把相对路径拼上 loader.baseURL, 对 file: 下的相对路径是对的
      this.src = (L.GetURL && L.GetURL(this, this.loader.baseURL)) || this.url;
      this.data = new Image();
      this.data.crossOrigin = this.crossOrigin;
      var self = this;
      this.data.onload = function () {
        self.state = FILE_LOADED;
        self.loader.nextFile(self, true);
      };
      this.data.onerror = function () {
        self.loader.nextFile(self, false);
      };
      this.data.src = this.src;
    };
    imgProto.onProcess = function () {
      this.onProcessImage();
    };
    console.log('[room-offline] 图片改走 <img> 加载');
  }

  // ---------------------------------------------------------------- 3. JSON / Tiled: url 换 blob
  // 基类 load() 会用 this.src 发 XHR。发之前把 this.url 换成 blob: URL,
  // Phaser 自己的 GetURL 对 blob: 是原样保留的, 于是 XHR 读 blob → 通。
  var FileBase = L.File && L.File.prototype;
  var MultiFile = L.MultiFile;
  if (FileBase) {
    var origLoad = FileBase.load;
    FileBase.load = function () {
      var raw = lookup(this.url);
      if (raw !== null) {
        // MultiFile(TilemapJSONFile 继承它) 自己管子文件, 别插手
        if (MultiFile && this instanceof MultiFile) return origLoad.call(this);
        this.url = toBlobUrl(raw);
      }
      return origLoad.call(this);
    };
    console.log('[room-offline] JSON/Tiled 改走 blob URL');
  }

  console.log('[room-offline] file:// 模式已就绪 ('
    + Object.keys(DATA).length + ' 份内联数据)');
})(window);
