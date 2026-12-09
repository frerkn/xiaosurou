// ============================================================
// tests/couple-album-store.test.cjs
// 情侣空间相册「图片压缩 + 落库」(modules/couple-album-store.js) 的回归测试
//
// 跑法: node tests/couple-album-store.test.cjs
//
// 【本测试守什么】
//   ① approxBytes / isDataUrl —— base64 体积估算不能算错(它是"要不要压"的判据)
//   ② compress() 的缩放逻辑 —— 长边必须压到 maxSide(1024),
//      否则一张 1024x1792 的图压完还是 3MB, 白压
//   ③ webp 不支持时必须退回 jpeg —— 少了这一步, 老 Safari 存出一堆 png
//      (2026-12-09 自测真抓到过: slice(0,11) 比 14 字符的 'data:image/webp')
//   ④ 解码失败 / 不是 data URL → 原样返回, 绝不能把相册写崩
//   ⑤ slimPhotos() —— 只压"还很大"的, 而且不能动别的字段
//   ⑥ saveAlbumPhotosToStorage() —— 【本次 bug 的正主】:
//      配额不够时必须降级最早一张图再重试, 且【刚加进来的新图不许被降级】;
//      非配额错误不许乱降级。
//
// 【为什么用 vm 而不是 jsdom】
//   项目里没有 jsdom 依赖(见 pet-image.test.cjs 的说明)。
//   本模块是个纯 IIFE, 只往 window.CoupleAlbumStore 上挂东西,
//   塞进一个假 window 的 vm 沙箱就能拿到全部入口。
// ============================================================

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const P = (...p) => path.join(ROOT, ...p);
const read = (rel) => fs.readFileSync(P(...rel.split('/')), 'utf8');

let passed = 0;
let failed = 0;
const failedNames = [];
function ok(name, detail) {
  passed++;
  console.log('  [PASS] ' + name + (detail ? '  ' + detail : ''));
}
function fail(name, detail) {
  failed++;
  failedNames.push(name);
  console.log('  [FAIL] ' + name + (detail ? '  ' + detail : ''));
}
function check(name, cond, detail) {
  if (cond) ok(name, detail);
  else fail(name, detail);
}
function section(title) {
  console.log('\n== ' + title + ' ==');
}

// ============================================================
// 假 DOM: Image / canvas
//   canvas.toDataURL 的体积按 像素数 × 系数 / 画质 估算 ——
//   只用来验证【算法】(缩放/降画质/降尺寸这条链), 真实编码由浏览器探针验。
// ============================================================
function makeSandbox(opts) {
  const o = opts || {};
  const supportWebp = o.supportWebp !== false;
  const images = o.images || {};      // src → {w,h} ; 不在里面就是解码失败
  const created = [];                // 记录建过的 canvas

  function fakeImage() {
    const img = {
      _src: '',
      naturalWidth: 0,
      naturalHeight: 0,
      onload: null,
      onerror: null,
      get src() { return this._src; },
      set src(v) {
        this._src = v;
        const rec = images[v];
        setTimeout(() => {
          if (!rec) {
            if (img.onerror) img.onerror(new Error('图片解码失败'));
            return;
          }
          img.naturalWidth = rec.w;
          img.naturalHeight = rec.h;
          if (img.onload) img.onload();
        }, 0);
      }
    };
    return img;
  }

  function makeCanvas() {
    const c = {
      width: 0,
      height: 0,
      _drawn: null,
      getContext() {
        const self = this;
        return {
          fillStyle: '',
          fillRect() {},
          drawImage(img, x, y, w, h) { self._drawn = { w, h }; }
        };
      },
      toDataURL(mime, quality) {
        const w = this.width, h = this.height;
        const q = typeof quality === 'number' ? quality : 0.92;
        const bytes = Math.round(w * h * (mime === 'image/png' ? 0.9 : 0.16) * (0.35 + q));
        const b64 = 'A'.repeat(Math.max(4, Math.ceil(bytes / 3) * 4));
        const outMime = (mime === 'image/webp' && !supportWebp) ? 'image/png' : mime;
        return 'data:' + outMime + ';base64,' + b64;
      }
    };
    created.push(c);
    return c;
  }

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    document: {
      readyState: 'loading',
      addEventListener() {},
      getElementById: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { width: 0, height: 0, getContext: () => null })
    },
    Image: fakeImage,
    window: null
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const src = read('modules/couple-album-store.js');
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'couple-album-store.js' });
  if (!sandbox.window.CoupleAlbumStore) throw new Error('couple-album-store.js 没暴露 window.CoupleAlbumStore');
  return { api: sandbox.window.CoupleAlbumStore, created, images };
}

// 造一个 data URL, 长度按字节数算
function makeDataUrl(bytes) {
  return 'data:image/png;base64,' + 'A'.repeat(Math.ceil(bytes / 3) * 4);
}

// 造一个【有配额】的假 localStorage —— 超过 limitBytes 就抛 QuotaExceededError
// (按 UTF-16 算字节, 跟浏览器一个口径)
function makeQuotaStorage(limitBytes) {
  const store = {};
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      const bytes = String(v).length * 2;
      if (bytes > limitBytes) {
        const e = new Error('The quota has been exceeded.');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      store[k] = String(v);
    },
    removeItem: (k) => { delete store[k]; },
    _bytes: () => Object.keys(store).reduce((n, k) => n + store[k].length * 2, 0),
    _raw: store
  };
}

// ============================================================
// 汇总
// ============================================================
(async function main() {

  // ============================================================
  section('① approxBytes / isDataUrl');
  // ============================================================
  {
    const { api } = makeSandbox({});
    check('isDataUrl 认得 data:image/', api.isDataUrl('data:image/png;base64,AAAA') === true);
    check('isDataUrl 不认 http 链接', api.isDataUrl('https://x.com/a.png') === false);
    check('isDataUrl 不认非字符串', api.isDataUrl(null) === false);

    check('approxBytes: 4 字符 → 3 字节', api.approxBytes('data:image/png;base64,AAAA') === 3,
      'got ' + api.approxBytes('data:image/png;base64,AAAA'));
    check('approxBytes: 8 字符 → 6 字节', api.approxBytes('data:image/png;base64,AAAAAAAA') === 6);
    check('approxBytes: 末尾 == 要扣 padding', api.approxBytes('data:image/png;base64,AAA=') === 2);
    check('approxBytes: 非 data URL → 0', api.approxBytes('https://x.com/a.png') === 0);
    check('approxBytes: 空串 → 0', api.approxBytes('') === 0);
  }

  // ============================================================
  section('② compress() 缩放: 长边压到 maxSide');
  // ============================================================
  {
    const big = makeDataUrl(4 * 1024 * 1024);   // 4MB 的"原图"
    const { api, images, created } = makeSandbox({ images: { [big]: { w: 1024, h: 1792 } } });

    const out = await api.compress(big);
    check('压完还是 data URL', typeof out === 'string' && out.startsWith('data:image/'), out.slice(0, 24));

    const c = created[created.length - 1];
    check('长边被压到 1024', c.height === 1024, 'canvas = ' + c.width + 'x' + c.height);
    check('短边按比例缩 (585)', c.width === 585, 'canvas = ' + c.width + 'x' + c.height);

    check('压完比原图小', api.approxBytes(out) < api.approxBytes(big),
      api.approxBytes(big) + ' → ' + api.approxBytes(out));
    check('压到目标体积以内', api.approxBytes(out) <= api.CFG.targetBytes,
      api.approxBytes(out) + ' <= ' + api.CFG.targetBytes);
  }

  // ============================================================
  section('③ 浏览器不支持 webp → 退回 jpeg');
  // ============================================================
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ supportWebp: false, images: { [big]: { w: 1024, h: 1792 } } });
    const out = await api.compress(big);
    check('退回 jpeg', out.startsWith('data:image/jpeg;base64,'), out.slice(0, 22));
  }
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ supportWebp: true, images: { [big]: { w: 1024, h: 1792 } } });
    const out = await api.compress(big);
    check('支持时用 webp', out.startsWith('data:image/webp;base64,'), out.slice(0, 22));
  }

  // ============================================================
  section('④ 兜底: 解码失败 / 不是 data URL / 已经够小');
  // ============================================================
  {
    const { api } = makeSandbox({ images: {} });
    const broken = makeDataUrl(3 * 1024 * 1024);
    const out = await api.compress(broken);
    check('解码失败 → 原样返回', out === broken);

    const link = 'https://example.com/a.png';
    check('不是 data URL → 原样返回', await api.compress(link) === link);
    check('空值 → 原样返回', await api.compress(null) === null);
  }
  {
    const small = makeDataUrl(20 * 1024);   // 20KB < skipBytes(60KB)
    const { api, images, created } = makeSandbox({ images: { [small]: { w: 400, h: 300 } } });
    const out = await api.compress(small);
    check('已经够小 → 不折腾(不建 canvas)', out === small && created.length === 0,
      'created canvas = ' + created.length);
  }

  // ============================================================
  section('⑤ slimPhotos(): 只压大的, 不动别的字段');
  // ============================================================
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const small = makeDataUrl(10 * 1024);
    const { api, images } = makeSandbox({
      images: { [big]: { w: 1024, h: 1792 }, [small]: { w: 400, h: 300 } }
    });

    const photos = [
      { id: 'p1', description: '第一张', imageData: big, type: 'ai_gen', tags: ['a'] },
      { id: 'p2', description: '第二张', imageData: small, type: 'local', tags: [] },
      { id: 'p3', description: '纯文字', imageData: null, type: 'text', tags: ['b'] }
    ];
    const out = await api.slimPhotos(photos);

    check('条数不变', out.length === 3, 'len = ' + out.length);
    check('顺序不变', out[0].id === 'p1' && out[1].id === 'p2' && out[2].id === 'p3');
    check('大图被压小', out[0].imageData !== big, api.approxBytes(big) + ' → ' + api.approxBytes(out[0].imageData));
    check('大图压到目标体积内', api.approxBytes(out[0].imageData) <= api.CFG.targetBytes);
    check('小图原样保留', out[1].imageData === small);
    check('纯文字那条不受影响', out[2].imageData === null && out[2].type === 'text');
    check('别的字段没丢', out[0].description === '第一张' && out[0].tags[0] === 'a' && out[0].type === 'ai_gen');
  }
  {
    const { api } = makeSandbox({});
    check('空数组 → 空数组', (await api.slimPhotos([])).length === 0);
    check('非数组 → 原样返回', await api.slimPhotos(null) === null);
  }

  // ============================================================
  section('⑥ compressPhoto(): 单张照片对象');
  // ============================================================
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ images: { [big]: { w: 1024, h: 1792 } } });
    const photo = { id: 'x', imageData: big, description: 'd' };
    const out = await api.compressPhoto(photo);
    check('imageData 被换掉', out.imageData !== big);
    check('原对象不被改(纯函数)', photo.imageData === big);
    check('其它字段保留', out.id === 'x' && out.description === 'd');
  }

  // ============================================================
  section('⑦ saveAlbumPhotosToStorage(): 配额兜底 (本次 bug 的正主)');
  // ============================================================
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ images: { [big]: { w: 1024, h: 1792 } } });

    // ① 压完能装下 → 正常写成功
    const storage = makeQuotaStorage(400 * 1024);
    const photo = { id: 'new1', description: '新照片', imageData: big, type: 'ai_gen', tags: [] };
    const r1 = await api.saveAlbumPhotosToStorage('coupleAlbum_c1', [photo], { storage });
    check('压小后写得进去', r1.ok === true && r1.degraded === false, JSON.stringify({ ok: r1.ok, degraded: r1.degraded }));
    const saved = JSON.parse(storage.getItem('coupleAlbum_c1'));
    check('存进去的是压小后的图', api.approxBytes(saved[0].imageData) <= api.CFG.targetBytes,
      api.approxBytes(saved[0].imageData) + ' <= ' + api.CFG.targetBytes);
    check('描述/标签都还在', saved[0].description === '新照片' && saved[0].id === 'new1');
  }
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ images: { [big]: { w: 1024, h: 1792 } } });

    // ② 两张都压不小 → 写不下 → 降级最早一张 → 再写成功
    const storage = makeQuotaStorage(400 * 1024);
    const old = { id: 'old1', description: '老照片', imageData: big, type: 'ai_gen', tags: ['t'] };
    const neu = { id: 'new1', description: '新照片', imageData: big, type: 'ai_gen', tags: [] };
    const r2 = await api.saveAlbumPhotosToStorage('coupleAlbum_c1', [old, neu], { storage, protectId: 'new1' });
    check('写不下时降级兜底成功', r2.ok === true && r2.degraded === true,
      JSON.stringify({ ok: r2.ok, degraded: r2.degraded }));
    const saved2 = JSON.parse(storage.getItem('coupleAlbum_c1'));
    check('新图没被降级(图还在)', !!saved2[1].imageData && saved2[1].imageData.startsWith('data:image/'));
    check('被降级的是最早那张', saved2[0].imageData === null && saved2[0].type === 'text');
    check('降级那张的配文/标签留着', saved2[0].description === '老照片' && saved2[0].tags[0] === 't');
    check('条数没少', saved2.length === 2);
  }
  {
    const big = makeDataUrl(4 * 1024 * 1024);
    const { api, images } = makeSandbox({ images: { [big]: { w: 1024, h: 1792 } } });

    // ③ 只有新图带图 + 配额小到连压缩后都装不下 → 不许降级新图 → 明确失败
    const storage = makeQuotaStorage(10 * 1024);
    const neu = { id: 'new1', description: '新照片', imageData: big, type: 'ai_gen', tags: [] };
    const r3 = await api.saveAlbumPhotosToStorage('coupleAlbum_c1', [neu], { storage, protectId: 'new1' });
    check('装不下且没有可降级的 → 明确失败', r3.ok === false, JSON.stringify({ ok: r3.ok, degraded: r3.degraded }));
    check('失败原因是配额', api.isQuotaError(r3.error) === true, String(r3.error && r3.error.name));
    check('失败时什么都没写进去', storage.getItem('coupleAlbum_c1') === null);
  }
  {
    const { api } = makeSandbox({});
    // ④ 非配额错误 → 不许乱降级, 错误原样抛回
    const storage = {
      getItem: () => null,
      setItem: () => { throw new Error('磁盘炸了'); },
      removeItem: () => {}
    };
    const r4 = await api.saveAlbumPhotosToStorage('coupleAlbum_c1', [{ id: 'x', imageData: null }], { storage });
    check('非配额错误 → 直接失败', r4.ok === false);
    check('错误原样带回', r4.error && r4.error.message === '磁盘炸了', String(r4.error && r4.error.message));
    check('非配额错误不触发降级', r4.degraded === false);
  }
  {
    const { api } = makeSandbox({});
    check('isQuotaError 认得 QuotaExceededError', api.isQuotaError({ name: 'QuotaExceededError' }) === true);
    check('isQuotaError 认得 code 22', api.isQuotaError({ code: 22 }) === true);
    check('isQuotaError 不认普通错误', api.isQuotaError(new Error('x')) === false);
  }

  // ============================================================
  console.log('\n========================================');
  console.log('通过 ' + passed + ' / 失败 ' + failed);
  if (failedNames.length) console.log('失败项: ' + failedNames.join(', '));
  console.log('========================================');
  process.exit(failed ? 1 : 0);
})();
