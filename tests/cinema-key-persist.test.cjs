// ============================================================
// tests/cinema-key-persist.test.cjs
// 影院「Gemini Live API Key 存不住」的回归测试 (2026-12-09)
//
// 跑法: node tests/cinema-key-persist.test.cjs
//
// 【背景】(朋友反馈)
//   影院设置里填了 Gemini Live API Key, 点「保存」, 退出影院又没了。
//   用户自己没这问题 (原因见下面「为什么用户自己没事」)。
//
// 【真凶】
//   影院跑在 iframe 沙盒 (cinema-sandbox/index.html) 里。沙盒那个假的
//   cdb.chats.put 只写自己的 localStorage, 从来不告诉宿主:
//     → 用户保存 key → key 只落在沙盒的本地副本里
//     → 退出影院, 宿主真库里的 key 还是空的
//     → 下次进影院, 宿主 cinema:init 发下来的是【空 key】, 盖掉本地那份 → 没了。
//
//   宿主那边其实早就写好了接收口 (modules/cinema-room.js 的 'cinema:keyChanged'
//   分支), 但从 2026-10-09 建成那天起就【没人发过这条消息】—— 整条回传链路
//   是死代码。这条测试守的就是它别再死回去。
//
// 【为什么用户自己没事】
//   他这把 key 是沙盒架构上线【之前】存的 —— 那时候房间装在宿主页面里,
//   setGeminiKey() 写的是宿主真库的 chats 表, 一直活到今天。
//   宿主每次 cinema:init 都把这份真 key 发下去, 所以他那把 key 每次都在。
//   朋友是架构切换【之后】才填的 → 只落在沙盒里 → 退出就没。
//
// 【本测试守什么】
//   ① 沙盒: key 变了要 post cinema:keyChanged 给宿主 (真跑抠出来的代码)
//   ② 宿主: 收到回传要写进真库, 而且认 chatId (别写错聊天)
//   ③ 端到端: 沙盒存 → 宿主存 → 下次 init 的 payload 里带着 key
//   ④ 版本号 (?v= / CACHE_VERSION) 跟着 bump
//
// 【反向验证】(证明这测试真的能抓到这个 bug)
//   把旧版文件还原出来, 用环境变量指过去再跑一遍:
//     git show HEAD:cinema-sandbox/index.html > old-sandbox.html
//     git show HEAD:modules/cinema-room.js    > old-room.js
//     $env:CINEMA_SANDBOX_PATH='old-sandbox.html'
//     $env:CINEMA_ROOM_PATH='old-room.js'
//     node tests/cinema-key-persist.test.cjs
//   → 旧代码必须【报红】(不是崩掉), 新代码必须全绿。
// ============================================================

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
// 允许用环境变量指向别的副本 (反向验证时用临时还原出来的 bug 版本跑)
const ROOM_PATH = process.env.CINEMA_ROOM_PATH || path.join(ROOT, 'modules', 'cinema-room.js');
const SANDBOX_PATH = process.env.CINEMA_SANDBOX_PATH || path.join(ROOT, 'cinema-sandbox', 'index.html');
const INDEX_PATH = process.env.INDEX_PATH || path.join(ROOT, 'index.html');
const SW_PATH = process.env.SW_PATH || path.join(ROOT, 'sw.js');

let passed = 0;
let failed = 0;
function ok(name, detail) {
  passed++;
  console.log('  [PASS] ' + name + (detail ? '  ' + detail : ''));
}
function fail(name, detail) {
  failed++;
  console.log('  [FAIL] ' + name + (detail ? '  ' + detail : ''));
}
function check(name, cond, detail) {
  if (cond) ok(name, detail);
  else fail(name, detail);
}
function section(title) {
  console.log('\n== ' + title + ' ==');
}
function read(p) {
  return fs.readFileSync(p, 'utf8');
}

// ============================================================
// 抠代码的工具
// ============================================================

/**
 * 从 openIdx (指向 '{') 开始, 按大括号配对抠出一整块。
 * 会跳过字符串和注释 —— 免得注释里一个大括号把计数带跑偏。
 */
function extractBlock(src, openIdx) {
  let depth = 0;
  let i = openIdx;
  let state = 'code';
  for (; i < src.length; i++) {
    const ch = src[i];
    const nx = src[i + 1];
    if (state === 'code') {
      if (ch === '/' && nx === '/') { state = 'line'; i++; continue; }
      if (ch === '/' && nx === '*') { state = 'block'; i++; continue; }
      if (ch === "'") { state = 'sq'; continue; }
      if (ch === '"') { state = 'dq'; continue; }
      if (ch === '`') { state = 'tpl'; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return src.slice(openIdx, i + 1);
      }
    } else if (state === 'line') {
      if (ch === '\n') state = 'code';
    } else if (state === 'block') {
      if (ch === '*' && nx === '/') { state = 'code'; i++; }
    } else {
      if (ch === '\\') { i++; continue; }
      if ((state === 'sq' && ch === "'") || (state === 'dq' && ch === '"') || (state === 'tpl' && ch === '`')) {
        state = 'code';
      }
    }
  }
  return null;
}

/** 抠出一个顶层函数声明 (按大括号配对, 到函数结束) */
function extractFn(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) return null;
  const open = src.indexOf('{', start + marker.length - 1);
  if (open < 0) return null;
  const block = extractBlock(src, open);
  if (!block) return null;
  return src.slice(start, open) + block;
}

/** 抠出 `xxx = { ... };` 这种赋值块 */
function extractAssign(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) return null;
  const open = src.indexOf('{', start + marker.length - 1);
  if (open < 0) return null;
  const block = extractBlock(src, open);
  if (!block) return null;
  return src.slice(start, open) + block + ';';
}

// ============================================================
// 沙盒侧: 把 key 同步那几段抠出来真跑
// ============================================================
function makeSandbox(sbSrc) {
  const messages = [];
  const sandbox = {
    console: console,
    Promise: Promise,
    Date: Date,
    JSON: JSON,
    IN_IFRAME: true,
    LS_CHAT: '__test_ls_chat__',
    cdb: {},
    currentChat: null,
    // 沙盒里 post() 是往宿主发消息, 这里换成收集器
    post: function (msg) { messages.push(msg); },
    localStorage: {
      setItem: function () { /* noop */ },
      getItem: function () { return null; }
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);

  const varDecl = /var\s+lastHostKey\s*=\s*null\s*;/.exec(sbSrc);
  const fKeyOf = extractFn(sbSrc, 'function chatKeyOf(');
  const fSync = extractFn(sbSrc, 'function syncKeyToHost(');
  const chatsBlock = extractAssign(sbSrc, 'cdb.chats = {');
  if (!varDecl || !fKeyOf || !fSync || !chatsBlock) {
    return { sandbox: null, messages: messages, missing: true };
  }

  const code = [varDecl[0], fKeyOf, fSync, chatsBlock].join('\n\n');
  vm.runInContext(code, sandbox, { filename: 'cinema-sandbox-extracted.js' });
  return { sandbox: sandbox, messages: messages, missing: false };
}

/**
 * 沙盒的 cinema:init 分支 (抠出来真跑)
 * 守的是"宿主没存着 key, 但这台机器上存着 → 把本地的接上并推给宿主"。
 */
function makeInit(sbSrc, localChatObj) {
  const marker = "d.type === 'cinema:init' && d.chat";
  const idx = sbSrc.indexOf(marker);
  if (idx < 0) return { init: null, messages: [], missing: true };
  const open = sbSrc.indexOf('{', idx);
  const block = extractBlock(sbSrc, open);
  if (!block) return { init: null, messages: [], missing: true };
  const varDecl = /var\s+lastHostKey\s*=\s*null\s*;/.exec(sbSrc);
  const fKeyOf = extractFn(sbSrc, 'function chatKeyOf(');
  if (!varDecl || !fKeyOf) return { init: null, messages: [], missing: true };

  const code = [
    varDecl[0],
    fKeyOf,
    'function __init(d) {\n  if (' + marker + ') ' + block + '\n}'
  ].join('\n\n');

  const messages = [];
  const ctx = {
    console: console,
    Promise: Promise,
    Date: Date,
    JSON: JSON,
    post: function (m) { messages.push(m); },
    fallbackChat: function () { return localChatObj; },
    applyApiConfig: function () { /* noop */ },
    boot: function () { /* noop */ }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'cinema-sandbox-init.js' });
  return { init: ctx.__init, messages: messages, missing: false };
}

// ============================================================
// 宿主侧: 把 'cinema:keyChanged' 那个分支抠出来真跑
// ============================================================
function makeHost(roomSrc, stateObj, dbObj) {
  const marker = "d.type === 'cinema:keyChanged'";
  const idx = roomSrc.indexOf(marker);
  if (idx < 0) return { handler: null, missing: true };
  const open = roomSrc.indexOf('{', idx);
  const block = extractBlock(roomSrc, open);
  if (!block) return { handler: null, missing: true };
  // 'else if (...) {…}' → 'if (...) {…}' 再包成函数
  const code = 'function __handle(d) {\n  if (' + marker + ') ' + block + '\n}';
  const ctx = {
    console: console,
    Promise: Promise,
    Date: Date,
    state: stateObj,
    db: dbObj
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'cinema-room-keychanged.js' });
  return { handler: ctx.__handle, missing: false };
}

/** 宿主 payload: 下次进影院时发给沙盒的那份 (里面带 geminiApiKey) */
function makePayload(roomSrc, stateObj) {
  const fn = extractFn(roomSrc, 'function currentChatPayload(');
  if (!fn) return { payload: null, missing: true };
  const ctx = {
    console: console,
    Promise: Promise,
    Date: Date,
    state: stateObj,
    _mainApiCfg: null,
    // 跟 key 无关的一环, 这里直接打桩
    pickGlobalSettings: function () { return {}; }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fn, ctx, { filename: 'cinema-room-payload.js' });
  return { payload: ctx.currentChatPayload, missing: false };
}

// ============================================================
function verAtLeast(actual, min) {
  if (!actual) return false;
  const a = String(actual).split('.').map(Number);
  const b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return true;
}

async function main() {
  const sbSrc = read(SANDBOX_PATH);
  const roomSrc = read(ROOM_PATH);

  // ------------------------------------------------------------
  section('① 沙盒: key 变了要回传宿主');
  {
    const sb = makeSandbox(sbSrc);
    if (sb.missing) {
      fail('沙盒里有 syncKeyToHost', '抠不到 (旧代码? 这一版根本没有回传逻辑)');
    } else {
      ok('沙盒里有 syncKeyToHost', '');

      // (a) 宿主给了 key, 用户改成新的 → 要发
      sb.sandbox.lastHostKey = 'AIza-old';
      sb.sandbox.cdb.chats.put({
        id: 'chat-A',
        watchTogetherSettings: { geminiApiKey: 'AIza-new' }
      });
      const m1 = sb.messages.filter(function (m) { return m.type === 'cinema:keyChanged'; });
      check('key 变了会 post cinema:keyChanged', m1.length === 1, JSON.stringify(m1));
      check('消息里带着新 key', m1.length === 1 && m1[0].key === 'AIza-new',
        m1.length ? m1[0].key : '没发');
      check('消息里带着 chatId', m1.length === 1 && m1[0].chatId === 'chat-A',
        m1.length ? String(m1[0].chatId) : '没发');

      // (b) key 没变 → 不要重复骚扰宿主
      const before = sb.messages.length;
      sb.sandbox.cdb.chats.put({
        id: 'chat-A',
        watchTogetherSettings: { geminiApiKey: 'AIza-new' }
      });
      check('key 没变就不重复发', sb.messages.length === before,
        '发了 ' + (sb.messages.length - before) + ' 条');

      // (c) 还没跟宿主对过账 + 用户没填 key → 不能去清宿主那份
      const sb2 = makeSandbox(sbSrc);
      sb2.sandbox.cdb.chats.put({ id: 'chat-A', watchTogetherSettings: { geminiApiKey: '' } });
      check('没对过账时不会把宿主那份 key 清空',
        sb2.messages.filter(function (m) { return m.type === 'cinema:keyChanged'; }).length === 0,
        JSON.stringify(sb2.messages));
    }
  }

  // ------------------------------------------------------------
  section('①b 沙盒进房: 宿主没 key 时把本机那份捡回来');
  {
    // (a) 宿主有 key → 用宿主的, 不发回传
    const a = makeInit(sbSrc, { id: 'chat-A', watchTogetherSettings: { geminiApiKey: 'AIza-local' } });
    if (a.missing) {
      fail('沙盒认 cinema:init', '抠不到 init 分支');
    } else {
      ok('沙盒认 cinema:init', '');
      const chatA = { id: 'chat-A', watchTogetherSettings: { geminiApiKey: 'AIza-host' } };
      a.init({ type: 'cinema:init', chat: chatA });
      check('宿主有 key 时不乱发回传', a.messages.length === 0, JSON.stringify(a.messages));
      check('宿主有 key 时用宿主那份',
        chatA.watchTogetherSettings.geminiApiKey === 'AIza-host',
        chatA.watchTogetherSettings.geminiApiKey);
    }

    // (b) 宿主没 key + 本机同一个聊天存着 → 接上并推给宿主
    const b = makeInit(sbSrc, { id: 'chat-A', watchTogetherSettings: { geminiApiKey: 'AIza-local' } });
    if (!b.missing) {
      const chatB = { id: 'chat-A', watchTogetherSettings: {} };
      b.init({ type: 'cinema:init', chat: chatB });
      check('本机存着的 key 被接上了',
        chatB.watchTogetherSettings.geminiApiKey === 'AIza-local',
        chatB.watchTogetherSettings.geminiApiKey);
      const pushed = b.messages.filter(function (m) { return m.type === 'cinema:keyChanged'; });
      check('接上的同时推给宿主 (宿主真库从此有这把 key)', pushed.length === 1, JSON.stringify(b.messages));
      check('推的时候带上了 key 和 chatId',
        pushed.length === 1 && pushed[0].key === 'AIza-local' && pushed[0].chatId === 'chat-A',
        pushed.length ? JSON.stringify(pushed[0]) : '没发');
    }

    // (c) 宿主没 key + 本机是【别的聊天】存着 → 不能带过来
    const c = makeInit(sbSrc, { id: 'chat-B', watchTogetherSettings: { geminiApiKey: 'AIza-other' } });
    if (!c.missing) {
      const chatC = { id: 'chat-A', watchTogetherSettings: {} };
      c.init({ type: 'cinema:init', chat: chatC });
      check('别的聊天的 key 不会被带过来',
        !chatC.watchTogetherSettings.geminiApiKey,
        JSON.stringify(chatC.watchTogetherSettings));
      check('别的聊天的 key 也不会推给宿主',
        c.messages.filter(function (m) { return m.type === 'cinema:keyChanged'; }).length === 0,
        JSON.stringify(c.messages));
    }
  }

  // ------------------------------------------------------------
  section('② 宿主: 收到回传要写进真库');
  {
    // (a) 认 chatId: 影院开着时 activeChatId 可能被 proactive-wake 改掉
    const state = {
      activeChatId: 'chat-B',
      chats: {
        'chat-A': { id: 'chat-A', name: 'A' },
        'chat-B': { id: 'chat-B', name: 'B' }
      }
    };
    const puts = [];
    const host = makeHost(roomSrc, state, {
      chats: { put: function (c) { puts.push(c); return Promise.resolve(); } }
    });
    if (host.missing) {
      fail('宿主认 cinema:keyChanged', '抠不到那个分支');
    } else {
      ok('宿主认 cinema:keyChanged', '');
      host.handler({ type: 'cinema:keyChanged', key: 'AIza-abc', chatId: 'chat-A' });
      check('key 写进了 chatId 指的那条聊天',
        state.chats['chat-A'].watchTogetherSettings &&
        state.chats['chat-A'].watchTogetherSettings.geminiApiKey === 'AIza-abc',
        JSON.stringify(state.chats['chat-A'].watchTogetherSettings));
      check('没有写错到 activeChatId 那条',
        !state.chats['chat-B'].watchTogetherSettings,
        JSON.stringify(state.chats['chat-B'].watchTogetherSettings));
      check('写进了真库 (db.chats.put)', puts.length === 1 && puts[0] === state.chats['chat-A'],
        'put 了 ' + puts.length + ' 次');
    }

    // (b) 没有 chatId → 退回 activeChatId (老消息也得能收)
    const state2 = { activeChatId: 'chat-B', chats: { 'chat-B': { id: 'chat-B' } } };
    const puts2 = [];
    const host2 = makeHost(roomSrc, state2, {
      chats: { put: function (c) { puts2.push(c); return Promise.resolve(); } }
    });
    if (!host2.missing) {
      host2.handler({ type: 'cinema:keyChanged', key: 'AIza-legacy' });
      check('没带 chatId 时退回 activeChatId',
        state2.chats['chat-B'].watchTogetherSettings &&
        state2.chats['chat-B'].watchTogetherSettings.geminiApiKey === 'AIza-legacy',
        JSON.stringify(state2.chats['chat-B'].watchTogetherSettings));
      check('老消息也写进了真库', puts2.length === 1, 'put 了 ' + puts2.length + ' 次');
    }
  }

  // ------------------------------------------------------------
  section('③ 端到端: 沙盒存 → 宿主存 → 下次进影院 payload 带着 key');
  {
    const sb = makeSandbox(sbSrc);
    const state = { activeChatId: 'chat-A', chats: { 'chat-A': { id: 'chat-A', name: 'A' } } };
    const puts = [];
    const host = makeHost(roomSrc, state, {
      chats: { put: function (c) { puts.push(c); return Promise.resolve(); } }
    });
    const pl = makePayload(roomSrc, state);
    if (sb.missing || host.missing || pl.missing) {
      fail('端到端跑得通', '抠不到代码 (旧代码?)');
    } else {
      sb.sandbox.lastHostKey = '';
      sb.sandbox.cdb.chats.put({
        id: 'chat-A',
        watchTogetherSettings: { geminiApiKey: 'AIza-e2e' }
      });
      const msg = sb.messages.filter(function (m) { return m.type === 'cinema:keyChanged'; })[0];
      check('沙盒发出了回传', !!msg, JSON.stringify(sb.messages));
      if (msg) {
        host.handler(msg);
        check('宿主真库里存下来了',
          state.chats['chat-A'].watchTogetherSettings &&
          state.chats['chat-A'].watchTogetherSettings.geminiApiKey === 'AIza-e2e',
          JSON.stringify(state.chats['chat-A'].watchTogetherSettings));
        check('确实落库了', puts.length === 1, 'put 了 ' + puts.length + ' 次');
        const payload = pl.payload();
        check('下次进影院发给沙盒的 payload 带着 key',
          !!payload && payload.watchTogetherSettings &&
          payload.watchTogetherSettings.geminiApiKey === 'AIza-e2e',
          payload ? JSON.stringify(payload.watchTogetherSettings) : 'payload 是空的');
      }
    }
  }

  // ------------------------------------------------------------
  section('④ 沙盒 init: 记下宿主的 key, 必要时把本地的接上去');
  {
    check('init 时记下宿主给的 key',
      /lastHostKey\s*=\s*hostKey/.test(sbSrc));
    check('宿主没 key 时会把本机的接上并推给宿主',
      /localKey/.test(sbSrc) && /cinema:keyChanged/.test(sbSrc));
    check('沙盒的 cdb.chats.put 调了 syncKeyToHost',
      /cdb\.chats\s*=\s*\{[\s\S]{0,600}?syncKeyToHost\(c\)/.test(sbSrc));
    check('宿主 payload 一直带着 watchTogetherSettings.geminiApiKey',
      /watchTogetherSettings:\s*\{[\s\S]{0,200}?geminiApiKey/.test(roomSrc));
  }

  // ------------------------------------------------------------
  section('⑤ 版本号');
  {
    const idx = read(INDEX_PATH);
    const sbx = read(SANDBOX_PATH);
    const sw = read(SW_PATH);

    const hostVer = /modules\/cinema-room\.js\?v=([0-9.]+)/.exec(idx);
    check('index.html 的 cinema-room.js ?v= 不低于 0.35.7',
      !!hostVer && verAtLeast(hostVer[1], '0.35.7'),
      hostVer ? hostVer[1] : '没找到');

    const sbVer = /modules\/cinema-room\.js\?v=([0-9.]+)/.exec(sbx);
    check('cinema-sandbox 的 cinema-room.js ?v= 不低于 0.35.7',
      !!sbVer && verAtLeast(sbVer[1], '0.35.7'),
      sbVer ? sbVer[1] : '没找到');

    const cv = /const CACHE_VERSION\s*=\s*'v([0-9.]+)'/.exec(sw);
    check('sw.js 的 CACHE_VERSION 不低于 v0.2.187.0',
      !!cv && verAtLeast(cv[1], '0.2.187.0'),
      cv ? 'v' + cv[1] : '没找到');
  }

  console.log('\n========================================');
  console.log('  通过 ' + passed + ' / 失败 ' + failed);
  console.log('========================================');
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error('\n测试崩了:', e);
  process.exit(1);
});
