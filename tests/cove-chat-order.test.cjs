// ============================================================
// tests/cove-chat-order.test.cjs
// 「旅行社写回主聊天时, 每组对话都是反着的」的回归测试 (2026-12-09)
//
// 跑法: node tests/cove-chat-order.test.cjs
//
// 【用户原话】
//   「在旅行社沙盒里聊天的内容在写入主聊天框的时候, 会把用户先发的信息
//     放在 AI 后回答信息的后面, 每一组对话都是反着的」
//
// 【根因】(不是沙盒发反了 —— 沙盒是 user 先 post、assistant 后 post)
//   ① 沙盒 await 完 AI 回答后【一口气 post 两条】, 两条 timestamp 都是
//      Date.now() → 几乎必然落在同一个毫秒。
//   ② 主聊天历史存在 Dexie messages 表, 复合索引 [chatId+timestamp]。
//      同一毫秒的两条记录在索引里没有先后, IndexedDB 拿【主键 id】兜底:
//        id = `${chatId}::${timestamp}::${role}::${type}::${index}`
//      'assistant' 字典序【小于】'user' → 索引里 AI 排在前面。
//      退出沙盒进主聊天走 renderChatInterface → loadRecentMessages
//      (就是按那个索引读的) → 每组对话都被读成【AI 在前、我在后】。
//   ③ 两条原本还是【并发】写库的 → 内存窗口 / 界面上的顺序也飘。
//
// 【本测试守什么】
//   ① 两条【同毫秒】的沙盒消息写回主聊天后, 按索引顺序读回来仍是「我在前」
//   ② 界面 append 的顺序也必须是「我在前」
//   ③ 沙盒两侧 (街景 / 景点单图) 都是 user 先 post、assistant 后 post
//   ④ 版本号: cove-walk-host.js 的 ?v= 与 sw.js 的 CACHE_VERSION 都 bump 了
//     (漏 bump → 手机上还是旧代码, 等于没改)
// ============================================================

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const P = (...p) => path.join(ROOT, ...p);
const read = (rel) => fs.readFileSync(P(...rel.split('/')), 'utf8');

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

// ============================================================
// 一个能跑 cove-walk-host.js 的最小宿主
//
// messageStore.addMessageToChat 照抄真库的 id 规则:
//   id = `${chatId}::${timestamp}::${role}::${type}::${index}`
// 读回顺序照抄 IndexedDB 复合索引 [chatId+timestamp] 的规则:
//   先按 timestamp, 同一毫秒再按【主键 id】排 —— 这就是 bug 的现场。
// ============================================================
function makeHost() {
  const listeners = {};
  const rows = [];          // 相当于 Dexie messages 表
  const appended = [];      // 相当于界面上的气泡顺序
  const chat = {
    id: 'c1',
    name: '小雅',
    settings: { myNickname: '阿乐' },
    history: [],
    lastMessageTimestamp: 0
  };

  const frameWin = { postMessage: () => {} };
  const iframeEl = {
    contentWindow: frameWin,
    style: {},
    setAttribute() {},
    addEventListener() {},
    remove() {}
  };

  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, Date, Math, JSON, Number, String, Object, Array, Boolean,
    document: {
      body: {
        classList: { add() {}, remove() {} },
        appendChild() {},
        removeChild() {}
      },
      createElement: (tag) => (tag === 'iframe' ? iframeEl : {
        style: { cssText: '' },
        setAttribute() {},
        addEventListener() {},
        appendChild() {},
        parentNode: null
      }),
      // 主聊天屏开着 (沙盒是全屏 iframe, 盖在聊天屏上面) → 宿主会顺手 appendMessage
      getElementById: (id) => (id === 'chat-interface-screen'
        ? { classList: { contains: (c) => c === 'active' } }
        : null),
      addEventListener() {}
    },
    getComputedStyle: () => ({ getPropertyValue: () => '0px' }),
    state: {
      activeChatId: 'c1',
      chats: { c1: chat },
      qzoneSettings: { nickname: '阿乐' },
      globalSettings: {}
    },
    messageStore: {
      addMessageToChat: async (c, msg) => {
        // 照抄 message-store.js 的 createMessageId / normalizeMessage
        const role = msg.role || 'unknown';
        const type = msg.type || 'text';
        const id = msg.id || `${c.id}::${Number(msg.timestamp) || Date.now()}::${role}::${type}::0`;
        const normalized = Object.assign({}, msg, { id, chatId: c.id });
        rows.push(normalized);
        if (c && Array.isArray(c.history)) c.history.push(normalized);
        if (c) c.lastMessageTimestamp = normalized.timestamp;
        return normalized;
      }
    },
    appendMessage: async (msg) => { appended.push(msg); },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('modules/cove-walk-host.js'), sandbox, { filename: 'cove-walk-host.js' });

  // 开沙盒 → 宿主里才有 frame, 才收得到沙盒的 postMessage
  sandbox.openCoveWalk();

  /** 模拟沙盒 postMessage 过来一条 cove:chatMessage */
  function deliver(message) {
    const ev = { source: frameWin, data: { type: 'cove:chatMessage', message } };
    (listeners['message'] || []).forEach((fn) => fn(ev));
  }

  /** 按 IndexedDB 复合索引 [chatId+timestamp] 的规则读回来 */
  function readBack() {
    return rows.slice().sort((a, b) => {
      const at = Number(a.timestamp) || 0;
      const bt = Number(b.timestamp) || 0;
      if (at !== bt) return at - bt;
      return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
    });
  }

  return { sandbox, deliver, readBack, rows, appended, chat, iframeEl };
}

const tick = (ms) => new Promise((r) => setTimeout(r, ms || 30));

// ============================================================
(async function () {

  section('① 同毫秒的两条消息, 读回来还是「我在前」');
  {
    const H = makeHost();
    const SAME_TS = 1765000000000;   // 沙盒一口气 post 两条 → 同一毫秒

    H.deliver({ role: 'user', content: '这儿的云真好看', timestamp: SAME_TS, senderName: '我' });
    H.deliver({ role: 'assistant', content: '要拍张照吗', timestamp: SAME_TS, senderName: '小雅' });
    await tick();

    check('两条都写进库了', H.rows.length === 2, '写库 ' + H.rows.length + ' 条');
    const back = H.readBack();
    const roles = back.map((m) => m.role);
    check('按索引顺序读回来是 user → assistant',
      roles.length === 2 && roles[0] === 'user' && roles[1] === 'assistant',
      roles.join(' → '));
    check('两条的时间戳严格递增 (不是同一毫秒)',
      Number(back[1].timestamp) > Number(back[0].timestamp),
      back.map((m) => m.timestamp).join(' / '));
  }

  section('② 界面上的气泡顺序也是「我在前」');
  {
    const H = makeHost();
    const SAME_TS = 1765000000001;
    H.deliver({ role: 'user', content: '那边是什么', timestamp: SAME_TS, senderName: '我' });
    H.deliver({ role: 'assistant', content: '是码头', timestamp: SAME_TS, senderName: '小雅' });
    await tick();

    const roles = H.appended.map((m) => m.role);
    check('appendMessage 的顺序是 user → assistant',
      roles.length === 2 && roles[0] === 'user' && roles[1] === 'assistant',
      roles.join(' → '));
  }

  section('③ 连着好几轮, 每一轮都得是「我在前」');
  {
    const H = makeHost();
    for (let i = 0; i < 3; i++) {
      const ts = 1765000001000 + i * 10;   // 每轮两条同一毫秒
      H.deliver({ role: 'user', content: '问题' + i, timestamp: ts, senderName: '我' });
      H.deliver({ role: 'assistant', content: '回答' + i, timestamp: ts, senderName: '小雅' });
    }
    await tick();

    const roles = H.readBack().map((m) => m.role);
    const expect = ['user', 'assistant', 'user', 'assistant', 'user', 'assistant'];
    check('六条消息的角色顺序完全正确',
      roles.length === 6 && roles.every((r, i) => r === expect[i]),
      roles.join(' → '));
  }

  section('④ 沙盒两边都是「先发用户、后发 AI」');
  {
    const walk = read('modules/cove-sandbox.js');
    const wi = walk.indexOf("role: 'user'");
    const wa = walk.indexOf("role: 'assistant'");
    check('街景页 (cove-sandbox.js) user 在 assistant 前面',
      wi > 0 && wa > wi, 'user@' + wi + ' assistant@' + wa);

    const sight = read('modules/cove-sight.js');
    const si = sight.indexOf("role: 'user'");
    const sa = sight.indexOf("role: 'assistant'");
    check('景点单图页 (cove-sight.js) user 在 assistant 前面',
      si > 0 && sa > si, 'user@' + si + ' assistant@' + sa);
  }

  section('⑤ 宿主这一侧: 排队写 + 时间戳严格递增');
  {
    const src = read('modules/cove-walk-host.js');
    check('有按会话排队的写回队列', /coveWriteQueue/.test(src));
    check('有时间戳递增的处理', /nextCoveTimestamp/.test(src) && /coveLastTs/.test(src));
    check('写回走队列, 不是各自并发', /coveWriteQueue\[chatId\] = next/.test(src));
  }

  section('⑥ 版本号 (漏 bump → 手机上还是旧代码)');
  {
    const home = read('index.html');
    const sw = read('sw.js');
    const m = home.match(/cove-walk-host\.js\?v=(\d+(?:\.\d+)*)/);
    const ver = m ? m[1] : '';
    const parts = ver.split('.').map(Number);
    const atLeast = (v, min) => {
      for (let i = 0; i < min.length; i++) {
        const x = Number.isFinite(v[i]) ? v[i] : 0;
        const y = Number.isFinite(min[i]) ? min[i] : 0;
        if (x > y) return true;
        if (x < y) return false;
      }
      return true;
    };
    check('index.html 的 cove-walk-host.js ?v= ≥ 0.1.13', atLeast(parts, [0, 1, 13]), ver);

    const cv = (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1] || '';
    const cvParts = cv.replace(/^v/, '').split('.').map(Number);
    check('sw.js 的 CACHE_VERSION ≥ v0.2.182.0', atLeast(cvParts, [0, 2, 182, 0]), cv);
    check('SW 里有这次的变更记录', /旅行社/.test(sw) && /反着/.test(sw));
  }

  printSummary();
})().catch((e) => { console.error(e); process.exit(1); });

function printSummary() {
  console.log('\n================================');
  console.log('通过 ' + passed + ' / 失败 ' + failed);
  console.log('================================');
  if (failed > 0) process.exit(1);
}
