// ============================================================
// tests/cinema-chat-frame.test.cjs
// 「影院陪聊发消息时, 把此刻那一帧一起给聊天 AI」的回归测试 (2026-12-09)
//
// 跑法: node tests/cinema-chat-frame.test.cjs
//
// 【用户原话】
//   「现在家庭影院里聊天用的是主API，但看剧的是单独的live模型，但是有时候剧情
//     看到精彩处又想立即跟对面吐槽一句，可那时候一集没播完，视频AI还没总结剧情，
//     对面聊天AI一点都不知道剧情画面，我想搞成用户发送信息的时候立刻把当时暂停的
//     画面帧一起发送给聊天AI，其实聊天AI也是多模态的，看一张把你张图还是可以的，
//     阅后即焚就好了」
//
// 【原来为什么不行】
//   影院里两条独立的路: 看剧走【Live 模型】(一直在看画面 + 写剧情总结),
//   陪聊走【主 API】(人设/记忆/历史都跟外面一致)。互不相通。
//   而陪聊以前只附【一段剧情结束时】抓的那张图 (2026-10-29 那套):
//   一集还没播完 → 那张图根本不存在 → 陪聊 AI 对着屏幕一无所知。
//
// 【修法】
//   ① cinema-live.js 新增 captureCurrentFrame(): 抓【此刻】屏幕上那一帧。
//      关键是它【允许暂停】—— grabFrameBase64 默认暂停就不抽 (给 Live 推帧用的,
//      暂停时画面不动, 抽了白抽); 而用户恰恰是停在精彩处才发消息的。
//   ② cinema-chat.js 的 send(): 第一件事就是抓这一帧, 附进这一次请求。
//      抓不到才退回"剧情段落结束那张"; 都没有就纯文字 (绝不因为抓不到图就发不出话)。
//   ③ 阅后即焚: 这一帧只是局部变量, 不落库/不进聊天记录/不进备份导出。
//      只有"段落结束那张"才烧 (烧了它模型就白看了)。
//
// 【本测试守什么】
//   ① ★ 真跑 cinema-live.js: 暂停中的视频【照样能抓帧】(这条守的就是 allowPaused)
//   ② 抓不到时老实说抓不到 (不假装有图)
//   ③ 陪聊侧: 优先用"此刻那一帧", 抓不到才退回"段落结束那张", 再抓不到就纯文字
//   ④ 提示词里的说明跟【实际附上的那张图】对得上 (此刻 vs 剧情结束)
//   ⑤ 阅后即焚: 图不进聊天记录; 只有段落那张才烧
//   ⑥ 版本号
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
// ① 真跑 cinema-live.js 的抓帧
//
// 假 DOM 照抄 tests/_harness/cinema-live-harness.cjs 那套 (同一个形状):
//   假 video (cinema-video) + 假 canvas (createElement('canvas') → 它)
// ============================================================
function makeFakeElement(id) {
  return {
    id: id || '',
    style: {},
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    innerHTML: '', textContent: '', value: '', dataset: {}, children: [], parentNode: null,
    appendChild(c) { this.children.push(c); if (c) c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    setAttribute() {}, getAttribute: () => null,
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    focus() {}, blur() {}, click() {},
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 100, height: 20, right: 100, bottom: 20 })
  };
}

/** 把真的 cinema-live.js 装进 vm, 配套假 video / 假 canvas */
function bootLive(opts) {
  opts = opts || {};
  const video = {
    id: 'cinema-video',
    paused: !!opts.paused,
    ended: !!opts.ended,
    videoWidth: opts.width === undefined ? 1920 : opts.width,
    videoHeight: opts.height === undefined ? 1080 : opts.height,
    currentTime: 0, duration: 0, play() {}, pause() {},
    addEventListener() {}, removeEventListener() {}
  };
  const els = {};
  function getEl(id) {
    if (id === 'cinema-video') return (opts.noVideo ? null : video);
    if (!els[id]) els[id] = makeFakeElement(id);
    return els[id];
  }
  const fakeCanvas = {
    width: 0, height: 0,
    getContext() {
      const c = fakeCanvas;
      return { fillStyle: '', fillRect() {}, drawImage() {}, canvas: c };
    },
    toDataURL() { return 'data:image/jpeg;base64,' + 'B'.repeat(64); }
  };
  const document = {
    getElementById: getEl,
    createElement(tag) {
      if (String(tag).toLowerCase() === 'canvas') return fakeCanvas;
      return makeFakeElement(tag);
    },
    createTextNode: (t) => ({ textContent: t }),
    body: makeFakeElement('body'),
    documentElement: makeFakeElement('html'),
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => []
  };

  const store = {};
  const sandbox = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    Date, performance: { now: () => Date.now() },
    TextEncoder, TextDecoder, Blob, btoa, atob,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    crypto: { randomUUID: () => 'probe-uuid' },
    navigator: { userAgent: 'probe' },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document,
    WebSocket: function () { },
    state: {
      activeChatId: 'probe',
      chats: {
        probe: {
          id: 'probe', name: '探针',
          settings: { aiPersona: '你是一个安静的观众。' },
          watchTogetherSettings: { geminiApiKey: 'AIza-probe-key' }
        }
      }
    },
    db: { chats: { put: async () => {}, get: async () => null } },
    CinemaStorage: {
      saveEpMemory: async () => {}, listEpMemories: async () => [],
      saveSeriesRecap: async () => {}, getSeriesRecap: async () => null,
      deleteSeriesRecap: async () => {}
    },
    showToast() {}, showCustomAlert: async () => true, showCustomConfirm: async () => true,
    confirm: () => true, alert: () => {},
    requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 16),
    cancelAnimationFrame: () => {},
    addEventListener() {}, removeEventListener() {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.parent = sandbox;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('modules/live-client.js'), ctx, { filename: 'live-client.js' });
  vm.runInContext(read('modules/cinema-live.js'), ctx, { filename: 'cinema-live.js' });
  return { ctx, video };
}

// ============================================================
// ② 陪聊侧: cinema-chat.js 装进 vm
// ============================================================
function bootChat(cinemaLiveStub) {
  const chat = {
    id: 'chat-1', name: '角色名', originalName: '原名',
    settings: { aiPersona: '人设正文', myPersona: '', myNickname: '小北', maxMemory: 20 }
  };
  const win = {
    console: console,
    state: { chats: { 'chat-1': chat }, globalSettings: {}, activeChatId: 'chat-1' },
    CinemaLive: cinemaLiveStub,
    getActiveChatPrompt: function () { return '# 设定\n\n你是角色名。'; },
    getMemoryContextForPrompt: function () { return '普通记忆正文'; },
    addEventListener() {}, removeEventListener() {}
  };
  win.window = win;
  const sandbox = { console: console, window: win, setTimeout, clearTimeout, setInterval, clearInterval };
  sandbox.state = win.state;
  vm.createContext(sandbox);
  vm.runInContext(read('modules/cinema-chat.js'), sandbox, { filename: 'cinema-chat.js' });
  return { sandbox, win, api: win.CinemaChat, chat };
}

// ============================================================
(async function () {

  section('① ★ cinema-live.js: 暂停中的视频也照样能抓帧');
  {
    const { ctx, video } = bootLive({ paused: true });
    check('导出了 captureCurrentFrame', typeof ctx.CinemaLive.captureCurrentFrame === 'function');
    const cap = ctx.CinemaLive.captureCurrentFrame();
    check('★ 视频暂停着 → 照样抓到了这一帧', cap && cap.ok === true, JSON.stringify(cap).slice(0, 80));
    check('抓到的确实是一张图 (base64)', !!(cap && cap.image && cap.image.length > 10));

    // 正在播的时候当然也要能抓
    const live2 = bootLive({ paused: false });
    const cap2 = live2.ctx.CinemaLive.captureCurrentFrame();
    check('正在播的时候也能抓', cap2 && cap2.ok === true, JSON.stringify(cap2).slice(0, 80));
  }

  section('② 抓不到的时候老实说抓不到 (不假装有图)');
  {
    const notReady = bootLive({ width: 0, height: 0 });
    const cap = notReady.ctx.CinemaLive.captureCurrentFrame();
    check('视频还没就绪 → ok:false', cap && cap.ok === false, JSON.stringify(cap));

    const noVideo = bootLive({ noVideo: true });
    const cap2 = noVideo.ctx.CinemaLive.captureCurrentFrame();
    check('压根没有视频元素 → ok:false', cap2 && cap2.ok === false, JSON.stringify(cap2));
  }

  section('③ Live 推帧那条路【仍然】暂停就不抽 (别白费 JPEG 编码)');
  {
    const src = read('modules/cinema-live.js');
    check('推帧循环调 grabFrameBase64 时没开 allowPaused',
      /var b64 = grabFrameBase64\(video\);/.test(src) &&
      /grabFrameBase64\(video,\s*\{\s*allowPaused:\s*true\s*\}\)/.test(src));
    check('抽帧函数认 allowPaused 这个开关',
      /allowPaused/.test(src) && /opts\.allowPaused/.test(src));
  }

  section('④ 陪聊侧: 优先用「此刻那一帧」');
  {
    const stub = {
      captureCurrentFrame: () => ({ ok: true, image: 'NOW_FRAME', at: Date.now() }),
      getCinemaContext: () => ({
        kind: 'series', title: '某剧', lastEp: 1, recap: '', recapText: '', anchor: '',
        episodes: [], segments: [],
        liveNow: { text: '第 1 段剧情结束时的画面', at: Date.now(), image: 'OLD_FRAME' }
      })
    };
    const { api } = bootChat(stub);
    check('导出了 captureShotNow', typeof api.captureShotNow === 'function');
    const shot = api.captureShotNow(stub.getCinemaContext());
    check('拿到的是「此刻」那一帧', shot && shot.kind === 'now', JSON.stringify(shot).slice(0, 90));
    check('用的是新抓的那张, 不是段落结束那张', shot && shot.image === 'NOW_FRAME');
    check('说明文字说的是「此刻」', shot && /此刻|发这条消息/.test(shot.caption), shot ? shot.caption : '');
  }

  section('⑤ 抓不到就退回「剧情段落结束那张」, 再抓不到就纯文字');
  {
    const failStub = {
      captureCurrentFrame: () => ({ ok: false, image: '', reason: 'grab_failed' }),
      getCinemaContext: () => ({
        kind: 'series', title: '某剧', lastEp: 1, recap: '', recapText: '', anchor: '',
        episodes: [], segments: [],
        liveNow: { text: '第 1 段剧情结束时的画面', at: Date.now(), image: 'OLD_FRAME' }
      })
    };
    const { api } = bootChat(failStub);
    const shot = api.captureShotNow(failStub.getCinemaContext());
    check('退回段落结束那张', shot && shot.kind === 'segment' && shot.image === 'OLD_FRAME',
      JSON.stringify(shot).slice(0, 90));

    const emptyStub = {
      captureCurrentFrame: () => ({ ok: false, image: '', reason: 'not_ready' }),
      getCinemaContext: () => ({
        kind: 'series', title: '某剧', lastEp: 1, recap: '', recapText: '', anchor: '',
        episodes: [], segments: [], liveNow: { text: '', at: 0, image: '' }
      })
    };
    const { api: api2 } = bootChat(emptyStub);
    const shot2 = api2.captureShotNow(emptyStub.getCinemaContext());
    check('都没有 → 纯文字 (绝不能因为抓不到图就发不出话)',
      shot2 && !shot2.image && !shot2.kind, JSON.stringify(shot2));
  }

  section('⑥ 提示词里的说明跟实际附上的那张图对得上');
  {
    const { api } = bootChat({ captureCurrentFrame: () => ({ ok: false, image: '' }) });
    const ctx = {
      kind: 'series', title: '某剧', lastEp: 1, recap: '', recapText: '', anchor: '',
      episodes: [], segments: [],
      liveNow: { text: '第 1 段剧情结束时的画面', at: Date.now(), image: 'OLD_FRAME' }
    };

    const nowBlock = api.buildCinemaPlotBlock(ctx, { image: 'NOW', kind: 'now', caption: 'x' });
    check('附的是「此刻」那张 → 提示词说「你此刻看到的画面」',
      nowBlock.indexOf('## 你此刻看到的画面') >= 0, JSON.stringify(nowBlock.slice(-90)));
    check('此时不该再说「最近一段的画面」', nowBlock.indexOf('## 最近一段的画面') < 0);

    const segBlock = api.buildCinemaPlotBlock(ctx, { image: 'OLD', kind: 'segment', caption: 'x' });
    check('附的是段落那张 → 提示词说「最近一段的画面」',
      segBlock.indexOf('## 最近一段的画面') >= 0);

    const plainBlock = api.buildCinemaPlotBlock(ctx);
    check('不传 shot 时行为跟以前一样 (老路径不能被改坏)',
      plainBlock.indexOf('## 最近一段的画面') >= 0 &&
      plainBlock.indexOf('## 你此刻看到的画面') < 0);
  }

  section('⑦ 阅后即焚: 图不进聊天记录; 只有段落那张才烧');
  {
    const src = read('modules/cinema-chat.js');
    // 附图的说明文字用 shotInfo.caption (跟提示词里那张图对得上)
    check('附图时用的是 shotInfo.caption', /text:\s*shotInfo\.caption/.test(src));
    check('附的是 image_url (多模态那套)', /image_url:\s*\{\s*url:\s*'data:image\/jpeg;base64,'\s*\+\s*shot/.test(src));
    // 落进主聊天历史的只有文字, 没有图
    check('落进主聊天历史的是纯文字 (图不进聊天记录)',
      /persistToMainChat\(chat,\s*\{\s*role:\s*'user',\s*content:\s*msg/.test(src) &&
      !/persistToMainChat\([^)]*image_url/.test(src));
    // 烧图只针对「段落结束那张」
    check('只有段落那张才烧 (附的是此刻那张时不能烧)',
      /withShot\s*&&\s*shotInfo\.kind\s*===\s*'segment'/.test(src) &&
      /burnLiveNowImage\(\)/.test(src));
    // 「此刻那一帧」是局部变量, 请求完就没了 —— 不用烧, 也没地方存
    check('此刻那一帧只是局部变量 (不进任何存储)',
      /var shotInfo = captureShotNow\(cinemaCtx\)/.test(src));
  }

  section('⑧ 版本号 (漏 bump → 手机上还是旧代码)');
  {
    const home = read('index.html');
    const sandboxPage = read('cinema-sandbox/index.html');
    const sw = read('sw.js');
    const atLeast = (v, min) => {
      for (let i = 0; i < min.length; i++) {
        const x = Number.isFinite(v[i]) ? v[i] : 0;
        const y = Number.isFinite(min[i]) ? min[i] : 0;
        if (x > y) return true;
        if (x < y) return false;
      }
      return true;
    };
    const verOf = (src, file) => {
      const m = src.match(new RegExp(file.replace(/\./g, '\\.') + '\\?v=(\\d+(?:\\.\\d+)*)'));
      return m ? m[1].split('.').map(Number) : [];
    };
    check('index.html 的 cinema-live.js ?v= ≥ 2.5.3',
      atLeast(verOf(home, 'cinema-live.js'), [2, 5, 3]), String(verOf(home, 'cinema-live.js')));
    check('index.html 的 cinema-chat.js ?v= ≥ 0.2.10',
      atLeast(verOf(home, 'cinema-chat.js'), [0, 2, 10]), String(verOf(home, 'cinema-chat.js')));
    check('沙盒页的 cinema-live.js ?v= ≥ 2.5.3',
      atLeast(verOf(sandboxPage, 'cinema-live.js'), [2, 5, 3]), String(verOf(sandboxPage, 'cinema-live.js')));
    check('沙盒页的 cinema-chat.js ?v= ≥ 0.2.10',
      atLeast(verOf(sandboxPage, 'cinema-chat.js'), [0, 2, 10]), String(verOf(sandboxPage, 'cinema-chat.js')));

    const cv = (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1] || '';
    const cvParts = cv.replace(/^v/, '').split('.').map(Number);
    check('sw.js 的 CACHE_VERSION ≥ v0.2.184.0', atLeast(cvParts, [0, 2, 184, 0]), cv);
    check('SW 里有这次的变更记录', /影院/.test(sw) && /画面/.test(sw));
  }

  console.log('\n----------------------------------------');
  console.log('通过 ' + passed + ' / ' + (passed + failed));
  if (failed) {
    console.log('❌ 有 ' + failed + ' 条没过');
    console.log(JSON.stringify(failedNames));
    process.exit(1);
  } else {
    console.log('✅ 全过');
  }
})().catch((e) => { console.error(e); process.exit(1); });
