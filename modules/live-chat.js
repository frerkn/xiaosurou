// ============================================================
// live-chat.js — 主聊天的「Live 实时通道」(v1.0.0)
//
// 🎯 用户原话 (2026-12-29):
//   「免费层级的用户，一天都挤不上谷歌那些模型…但之前做影院发现 live 模型几乎没人用，
//     我想着看看能不能加个 live，弄到主聊天去聊天，不是换掉原来的，是新增一个」
//   「但这个 live 只是一个尝试，你千万不要碰原来主API那一套，另外单独整个开关，
//     打开才走 live，关掉就走老路」
//
// 🔒 硬性约束 (本文件必须一直守住):
//   ① 旧链路【一行不改】—— 本模块只被 ai-response.js 用一个 if 分支调用;
//      任何一步失败 (没 Key / 连不上 / 超时 / 空回复) 都必须【抛错】,
//      让调用方自动落回原来的 REST 流程。绝不自己吞掉错误装成功。
//   ② 默认【关】。关掉时 isReady() 直接返回 false, 调用方根本不会进来。
//   ③ 不碰影院那条路。影院用的是它自己的 cinema-live.js + 它自己填的 Key,
//      本模块一个字都不读、一个字都不写。
//
// ⚠️ 已知硬限制 (决定行为, 不是 bug):
//   · 同一把 Key 同时只能有一条 Live 连接 —— 所以影院连着的时候这边会连不上,
//     连不上就自动回退老路 (不会报错弹给用户, 只会记一条日志)。
//   · Live 会话连接上限约 10 分钟 (断前 60 秒 goAway) → 靠 session resumption 续;
//     续不上就重放最近历史重建会话。
//   · 空闲 5 分钟自动断开, 把连接位让给影院。
// ============================================================

(function () {
  'use strict';

  var CONFIG_KEY = 'live-chat-config:v1';
  var DEFAULT_MODEL = 'gemini-4-live';   // 2026-12 官方 ID (没有 "4.0" 这种写法)
  // 2026-12-30: 可选模型白名单 (跟 live-client.js 的 LIVE_MODELS 保持一致); 非法值回退默认
  var LIVE_MODELS = ['gemini-4-live', 'gemini-3.8-live'];
  function normalizeModel(m) {
    m = String(m == null ? '' : m).trim();
    return LIVE_MODELS.indexOf(m) >= 0 ? m : DEFAULT_MODEL;
  }
  var IDLE_CLOSE_MS = 5 * 60 * 1000;     // 空闲 5 分钟 → 断开让位
  var READY_TIMEOUT_MS = 20 * 1000;      // 等 setupComplete 上限
  // 🔴 2026-12-30: Live 的 turnComplete 只是【音频回合】的边界, 不是"这段文字说完了"的保证 ——
  //   一个完整回复经常横跨好几个 turn。影院那边早就改成"静默几秒没新字才算说完",
  //   主聊天以前一收到第一个 turnComplete 就 return → 只回第一句 (用户实测「主 API 只回一句话」)。
  //   现在同样处理: 每来一段新字就重置静默计时, 连续 REPLY_SETTLE_MS 没新字才收尾。
  var REPLY_SETTLE_MS = 2000;
  // 2026-12-30: 150s 太长 —— Live 真挂掉时用户要干等 2 分半才等到回退。
  //   现在: 60s 还没说完 → 回退; 30s 还没出第一个字 → 立刻回退（见 FIRST_BYTE_TIMEOUT_MS）。
  var TURN_TIMEOUT_MS = 60 * 1000;       // 等一个回合说完上限
  var FIRST_BYTE_TIMEOUT_MS = 30 * 1000; // 等第一个字上限（Live 卡住时别让用户干等）
  var MAX_REPLAY_TURNS = 16;             // 新会话重放最近几轮 (太多会撞 12.8 万上下文)
  // 🔴 2026-12-31: 用户拍板先【不推 contextUpdate】。
  //   主聊天 systemPrompt 里的时间/记忆档案/状态块每轮都变 → 第 2 轮起几乎每轮都推整份设定,
  //   推完这一轮就挂 (见下面 sendTurn 里的处理) → 表现为「聊几句就断」。
  //   关掉后靠重连时 setup 里的最新 systemInstruction 刷新 (连接约 10 分钟一换, 空闲 5 分钟也会断)。
  //   改回 true 就恢复老行为 (推 contextUpdate)。
  var PUSH_CONTEXT_UPDATE = false;

  // ---------- 配置 ----------

  function loadConfig() {
    try {
      var raw = localStorage.getItem(CONFIG_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          return {
            enabled: !!o.enabled,
            model: normalizeModel(o.model),
            apiKey: typeof o.apiKey === 'string' ? o.apiKey : ''
          };
        }
      }
    } catch (e) { /* 坏了就当默认 */ }
    return { enabled: false, model: DEFAULT_MODEL, apiKey: '' };
  }

  var config = loadConfig();

  function saveConfig() {
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch (e) { /* noop */ }
  }

  function isEnabled() {
    // 依赖检查: 协议层没加载 = 这条路根本不存在, 静默回退
    return !!config.enabled && typeof window.LiveClient === 'function';
  }

  function setEnabled(on) {
    config.enabled = !!on;
    saveConfig();
    if (!config.enabled) closeSession('开关关掉了');
    try { syncUI(); } catch (e) { /* noop */ }
  }

  /** 换 Live 模型 (gemini-4-live / gemini-3.8-live): 存起来, 断开旧会话, 下条消息用新模型重连 */
  function setModel(model) {
    var next = normalizeModel(model);
    var changed = next !== config.model;
    config.model = next;
    saveConfig();
    if (changed && S.client) {
      log('模型改成 ' + next + ', 断开旧连接 (下条消息用新模型重连)');
      closeSession('换了模型');
    }
    try { syncUI(); } catch (e) { /* noop */ }
  }

  // ---------- 日志 (绝不打印 key) ----------

  function log(msg, extra) {
    var line = '[LiveChat] ' + msg;
    if (extra !== undefined) {
      try { line += ' ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)); } catch (e) { /* noop */ }
    }
    console.log(line);
  }
  function logWarn(msg, extra) {
    var line = '[LiveChat] ⚠️ ' + msg;
    if (extra !== undefined) {
      try { line += ' ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)); } catch (e) { /* noop */ }
    }
    console.warn(line);
  }

  // ---------- Key 从哪来 ----------

  /**
   * 取一个【谷歌直连】的 Key。
   * 顺序: ① 设置里「Live 专用 Key」 → ② 调用方传的（主 API 是谷歌原生时它才是谷歌 Key）
   *       → ③ Key 池里的（池开着才有，池是关的就返回空）
   * ⚠️ 主 API 是中转站时那个 Key 是站的，拿去连谷歌必失败 → 所以排在专用 Key 后面。
   */
  function collectKeys(preferred) {
    var out = [];
    var seen = {};
    function add(k) {
      k = String(k || '').trim();
      if (!k || seen[k]) return;
      // 🔴 2026-12-30: Live 是浏览器【直连谷歌】, 只有谷歌自己的 Key (AIza… / AQ.Ab…) 能用。
      //   中转站 Key (sk-…)、别的站 Key 拿去连谷歌只会白等一次超时 → 直接不收。
      if (!/^(AIza|AQ\.)/.test(k)) return;
      seen[k] = true;
      out.push(k);
    }
    add(config.apiKey);      // ① 用户专门给 Live 填的那把
    add(preferred);          // ② 主 API 那把
    try {
      if (window.GeminiKeyPool && typeof window.GeminiKeyPool.getPoolKeys === 'function') {
        var list = window.GeminiKeyPool.getPoolKeys();
        if (Array.isArray(list)) list.forEach(add);
      }
    } catch (e) { /* 池读不到就算了 */ }
    return out.slice(0, 3);   // 最多试 3 个, 别把一轮拖死
  }

  // ---------- 会话 ----------

  var S = {
    client: null,
    key: '',
    chatId: '',
    promptSig: '',
    needCtxUpdate: false,
    // 推过 contextUpdate 之后这一轮就失败 → 这个页面里不再推它 (重连的 setup 里已经带最新设定)
    ctxUpdateBroken: false,
    goAwayAt: 0,
    goAwayLeft: null,
    lastResult: null,
    // 【断了接着聊】服务端给的存档点。断了重连时带上去, 续上了就不用只重放 16 轮。
    resumeHandle: '',
    resumeForChatId: '',
    acc: '',
    lastChunk: '',
    turnResolve: null,
    turnReject: null,
    turnTimer: null,
    settleTimer: null,
    idleTimer: null,
    createdPrompt: '',
    // 🔴 2026-12-30: 影院 (iframe) 正占着 Live 连接位?
    //   影院跑在 cinema-sandbox iframe 里, 跟宿主不是同一个 window ——
    //   宿主这边的 window.CinemaLive 是另一份实例 (主聊天页面自己也加载了
    //   cinema-live.js), 读它永远读不到 iframe 那边的状态。
    //   → 影院连上/断开时 postMessage 告诉宿主, 这里记下来。
    cinemaLiveBusy: false
  };

  // ---------- 跟影院 iframe 对话 (Live 连接位) ----------
  // 影院连 Live 之前会发 cinema:needLiveSlot → 宿主把主聊天这条关掉, 把名额让出来。
  // 影院连上/断开会发 cinema:liveBusy → 宿主知道该不该让路。
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('message', function (e) {
      var d = (e && e.data) || {};
      if (!d || typeof d.type !== 'string') return;
      if (d.type === 'cinema:liveBusy') {
        S.cinemaLiveBusy = !!d.busy;
        log('影院' + (d.busy ? '正占着' : '不占着') + ' Live 连接位');
        return;
      }
      if (d.type === 'cinema:needLiveSlot') {
        if (S.client && S.client.isReady && S.client.isReady()) {
          log('影院要连接位 → 把主聊天这条 Live 关掉');
          closeSession('影院要连接位');
        }
        try {
          if (e.source && e.source.postMessage) {
            e.source.postMessage({ type: 'cinema:liveSlotFreed' }, '*');
          }
        } catch (err) { /* 回不回无所谓 */ }
      }
    });
  }

  function promptSignature(prompt) {
    var s = String(prompt || '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    }
    return s.length + ':' + h;
  }

  /**
   * 一个 name='AbortError' 的错 —— 跟原生 fetch 被取消时一模一样。
   * 调用方 (ai-response.js) 靠 name 判断「用户按了停止」, 这时【不能】落回老路,
   * 否则用户按停止反而又发起一次请求。
   */
  function abortError() {
    var e = new Error('已取消');
    e.name = 'AbortError';
    return e;
  }

  function touchIdle() {
    if (S.idleTimer) clearTimeout(S.idleTimer);
    S.idleTimer = setTimeout(function () {
      log('空闲 5 分钟, 断开让位给影院');
      closeSession('空闲');
    }, IDLE_CLOSE_MS);
  }

  function closeSession(reason) {
    if (S.turnTimer) { clearTimeout(S.turnTimer); S.turnTimer = null; }
    if (S.firstByteTimer) { clearTimeout(S.firstByteTimer); S.firstByteTimer = null; }
    if (S.settleTimer) { clearTimeout(S.settleTimer); S.settleTimer = null; }
    if (S.idleTimer) { clearTimeout(S.idleTimer); S.idleTimer = null; }
    if (S.turnReject) {
      var rej = S.turnReject;
      S.turnResolve = null; S.turnReject = null;
      rej(new Error('Live 会话已断开' + (reason ? ' (' + reason + ')' : '')));
    }
    var c = S.client;
    S.client = null;
    S.key = '';
    S.chatId = '';
    S.promptSig = '';
    S.needCtxUpdate = false;
    S.acc = '';
    S.lastChunk = '';
    if (c) {
      try { c.close(reason || '切换'); } catch (e) { /* noop */ }
    }
  }

  function wireClient(client) {
    // 服务端说"我要断了" (goAway, 断前约 60 秒) —— 以前这里没接, 于是连接被服务端
    // 掐掉时我们毫无准备, 下一轮直接失败。现在记下来, 让下一轮重建会话。
    client.onGoAway = function (timeLeft) {
      S.goAwayAt = Date.now();
      S.goAwayLeft = timeLeft;
      logWarn('收到 goAway (服务端即将断开, 剩 ' + (timeLeft == null ? '?' : timeLeft) + ') —— 下一轮会重建');
    };

    // 服务端给的"存档点" —— 存下来, 断了重连时带上去就能接着聊
    client.onSessionResumption = function (info) {
      if (info && info.handle) {
        S.resumeHandle = info.handle;
        S.resumeForChatId = S.chatId || '';
        log('拿到存档点 (handle 长度 ' + String(info.handle).length +
          ', resumable=' + (info.resumable !== false) + ')');
      }
    };

    client.onModelText = function (text, isFinal) {
      var t = String(text == null ? '' : text);
      if (!t) return;
      // 🔴 2026-12-30 (用户实测「Live 一点都连不上」的真凶之二):
      //   第一个字到了 → 记下时间, 并把「首字超时」那个计时器撤掉。
      //   以前 S._firstAt 从来没被赋值过 → 30 秒到了必定 reject,
      //   哪怕模型已经一个字一个字在吐了 (慢一点的模型必中)。
      //   → 表现就是"每一轮都在 30 秒处被掐掉", 用户看着像连不上。
      if (!S._firstAt) {
        S._firstAt = Date.now();
        if (S.firstByteTimer) { clearTimeout(S.firstByteTimer); S.firstByteTimer = null; }
      }
      // Live 的 outputTranscription 有时给增量, 有时给"到目前为止的全文"。
      // 判据: 新文本以上一次为准的前缀且更长 = 全文 → 替换; 否则 = 增量 → 追加。
      if (S.lastChunk && t.length >= S.lastChunk.length && t.slice(0, S.lastChunk.length) === S.lastChunk) {
        S.acc += t.slice(S.lastChunk.length);
        S.lastChunk = t;
      } else if (S.acc && t.length < S.acc.length && S.acc.slice(0, t.length) === t) {
        // 服务端把整段又重抛一次 (turnComplete 时那种) → 忽略
        return;
      } else {
        S.acc += t;
        S.lastChunk = t;
      }
      if (typeof S.onDelta === 'function' && S.acc) S.onDelta(S.acc);
      // 每来一段新字就重新计时: 还在吐字 = 还没说完
      armSettle();
    };

    client.onTurnComplete = function () {
      // ⚠️ 不再一收到 turnComplete 就 resolve —— 那只是音频回合的分段边界, 后面往往还有下一段。
      //   有字 → 交给静默计时器收尾; 一个字都没有 → 立刻按"没吐字"结束 (不干等 2 秒)。
      if (!S.acc) { finishTurn(); return; }
      armSettle();
    };

    client.onError = function (err) {
      if (S.settleTimer) { clearTimeout(S.settleTimer); S.settleTimer = null; }
      var reject = S.turnReject;
      S.turnResolve = null;
      S.turnReject = null;
      if (S.turnTimer) { clearTimeout(S.turnTimer); S.turnTimer = null; }
      if (reject) reject(err || new Error('Live 错误'));
    };
  }

  /** 这一轮到此为止: 把累计的全文交给 waitForTurn */
  function finishTurn() {
    if (S.settleTimer) { clearTimeout(S.settleTimer); S.settleTimer = null; }
    var resolve = S.turnResolve;
    S.turnResolve = null;
    S.turnReject = null;
    if (S.turnTimer) { clearTimeout(S.turnTimer); S.turnTimer = null; }
    if (resolve) resolve(S.acc);
  }

  /** 静默计时: 连续 REPLY_SETTLE_MS 没新字才判定"说完了" (每来一段新字重置) */
  function armSettle() {
    if (!S.turnResolve) return;
    if (S.settleTimer) clearTimeout(S.settleTimer);
    S.settleTimer = setTimeout(function () {
      S.settleTimer = null;
      log('静默 ' + (REPLY_SETTLE_MS / 1000) + 's 没新字 → 判定这一轮说完 (' + S.acc.length + ' 字)');
      finishTurn();
    }, REPLY_SETTLE_MS);
  }

  function waitForReady(client, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var started = Date.now();
      var timer = setInterval(function () {
        if (client.isReady && client.isReady()) {
          clearInterval(timer);
          resolve();
          return;
        }
        if (Date.now() - started > timeoutMs) {
          clearInterval(timer);
          reject(new Error('等 setupComplete 超时 (' + Math.round(timeoutMs / 1000) + 's)'));
          return;
        }
        if (client.state === 'error' || client.state === 'closed') {
          clearInterval(timer);
          reject(new Error('连接已断 (state=' + client.state + ')'));
        }
      }, 100);
    });
  }

  /**
   * 中途把新的系统提示词推给模型（不重连）。
   *
   * 协议（官方 gemini-3.8/4 Live 都支持, 字段名照抄官方示例）:
   *   { "contextUpdate": { "systemInstruction": { "parts": [{ "text": "..." }] } } }
   *
   * ⚠️ 官方提醒: 只有【字段真的变了】才发 —— 每次发都会让服务端的前缀缓存失效。
   *    主聊天每轮的记忆块都会变, 所以这轮会真发; 没变就一个字都不发。
   *
   * 为什么需要它: 连接一活就是 ~10 分钟, systemInstruction 只在 setup 送一次,
   * 不推的话人设/记忆就一直停在第一次连上时那份。推了 = 每轮都是最新的。
   */
  function sendContextUpdate(client, systemPrompt) {
    try {
      var ok = client._send({
        contextUpdate: {
          systemInstruction: {
            parts: [{ text: String(systemPrompt || '') }]
          }
        }
      });
      if (ok) {
        log('已推送新设定 (contextUpdate, 不重连) · ' + String(systemPrompt || '').length + ' 字');
      } else {
        logWarn('contextUpdate 没发出去 (连接不可写), 这一轮先用旧设定');
      }
      return !!ok;
    } catch (e) {
      logWarn('contextUpdate 发送失败:', e && e.message);
      return false;
    }
  }

  /**
   * 中途把一张图推给模型 (不重连)。
   *
   * 协议: realtimeInput.image, 官方规格是「图片/视频 = JPEG, <= 1 FPS」。
   * 用法: 主聊天那边在【小屋那一轮】会抓一张当前画面 (gardenRoomCaptureFrame),
   *       原来这条只给 REST 用; 现在 Live 也能收到了。
   *
   * ⚠️ 只在调用方【真的给了图】的那一轮发 —— 每轮都发会把会话上下文撑爆。
   */
  function sendImage(client, dataUrl) {
    try {
      var m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(String(dataUrl || '').trim());
      if (!m) {
        logWarn('图片不是 data:image/...;base64 形式, 跳过');
        return false;
      }
      var ok = client._send({
        realtimeInput: {
          image: { mimeType: m[1], data: m[2] }
        }
      });
      if (ok) log('已推送画面 (realtimeInput.image, ' + Math.round(m[2].length * 0.75 / 1024) + 'KB)');
      return !!ok;
    } catch (e) {
      logWarn('推图失败:', e && e.message);
      return false;
    }
  }

  async function ensureSession(chatId, systemPrompt, keys, signal) {
    // 影院正连着 Live 就别去抢 —— 同一把 Key 同时只能一条连接, 抢了是两边都连不上。
    // (① 宿主自己这份 window.CinemaLive —— 主聊天页面也加载了 cinema-live.js)
    // (② 影院 iframe 那边 postMessage 报过来的状态 —— 真正连着的是 iframe 那份)
    var cinemaBusy = !!S.cinemaLiveBusy;
    try {
      if (window.CinemaLive && typeof window.CinemaLive.isReady === 'function') {
        cinemaBusy = cinemaBusy || !!window.CinemaLive.isReady();
      }
    } catch (e) { /* 读不到就当没占用 */ }
    if (cinemaBusy) throw new Error('影院正连着 Live (同一把 Key 只能挂一条连接)');

    var sig = promptSignature(systemPrompt);

    // 同一个聊天 + 连接还活着 → 【复用】, 不重连。
    // 2026-12-31: 提示词变了【不再】推 contextUpdate (PUSH_CONTEXT_UPDATE=false)。
    //   人设/记忆等本轮不更新, 等这条连接断了重连时 setup 自动带上最新的。
    //   要恢复老行为把 PUSH_CONTEXT_UPDATE 改回 true。
    if (S.client && S.chatId === (chatId || '') && S.client.isReady && S.client.isReady()) {
      if (PUSH_CONTEXT_UPDATE && S.promptSig !== sig) {
        S.needCtxUpdate = true;
        S.promptSig = sig;
      }
      return S.client;
    }

    // 换了聊天 / 连接死了 → 重建。
    // 【断了接着聊】服务端给的存档点 (sessionResumption) 还作数的话, 先带上去试一次:
    //   续上了 = 整段聊天记录都还在, 不用只重放最近 16 轮。
    //   续不上 = 立刻退回"重放历史"的老路, 用户不会看到失败。
    var wantHandle = (S.resumeHandle && S.resumeForChatId === (chatId || '')) ? S.resumeHandle : '';
    // 换了聊天 → 旧存档点作废 (那是上一个聊天的上下文)
    if (S.resumeForChatId && S.resumeForChatId !== (chatId || '')) {
      S.resumeHandle = '';
      S.resumeForChatId = '';
    }
    var modes = wantHandle ? ['resume', 'fresh'] : ['fresh'];
    closeSession('重建会话');
    // ⚠️ 先把 chatId 写进去再连: 服务端可能在 setupComplete 前后就发来存档点,
    //    那时候 onSessionResumption 要靠 S.chatId 才知道这个 handle 是哪个聊天的。
    S.chatId = chatId || '';

    var lastErr = null;
    for (var mi = 0; mi < modes.length; mi++) {
      var mode = modes[mi];
      for (var i = 0; i < keys.length; i++) {
        if (signal && signal.aborted) throw abortError();
        var key = keys[i];
        var client = new window.LiveClient({
          apiKey: key,
          systemPrompt: systemPrompt,
          model: config.model
        });
        wireClient(client);
        if (mode === 'resume') client.setResumeHandle(wantHandle);
        try {
          await client.connect();
          await waitForReady(client, READY_TIMEOUT_MS);
          S.client = client;
          S.key = key;
          S.chatId = chatId || '';
          S.promptSig = sig;
          S.createdPrompt = systemPrompt;
          S._fresh = (mode !== 'resume');   // 续上了就不用重放历史
          // 续接回来时, 服务端手里还是【旧】设定 → 需要推一次新的
          S.needCtxUpdate = (mode === 'resume');
          if (mode === 'resume') {
            log('✅ 存档点续接成功 —— 聊天记录全在, 不用重放');
          } else {
            log('会话已就绪 (key 尾号 ' + key.slice(-4) + ')');
          }
          return client;
        } catch (e) {
          lastErr = e;
          if (mode === 'resume') {
            logWarn('存档点续不上 (' + (e && e.message) + ') → 改重放最近 ' + MAX_REPLAY_TURNS + ' 轮');
            wantHandle = '';
            S.resumeHandle = '';
            break;   // 别再拿同一个废 handle 试别的 Key, 直接进 fresh
          }
          logWarn('这条 Key 没连上:', e && e.message);
          try { client.close('换 Key'); } catch (e2) { /* noop */ }
          S.client = null;
          S.key = '';
        }
      }
    }
    // 全部 Key 都试过了: 给一句人话, 别只丢个 "WebSocket 连接错误"
    if (lastErr) {
      var anyGoogleKey = keys.some(function (k) { return /^(AIza|AQ\.)/.test(k); });
      if (!anyGoogleKey) {
        throw new Error('这几把 Key 都不是谷歌 Key（AIza… / AQ.Ab…）—— 在设置里「实时聊天」那一栏填一把');
      }
      throw lastErr;
    }
    throw new Error('没有任何一条 Key 能连上 Live');
  }

  // ---------- 消息 → Live turns ----------

  function textOf(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      var parts = [];
      for (var i = 0; i < content.length; i++) {
        var p = content[i];
        if (p && typeof p.text === 'string') parts.push(p.text);
        // 图片 / 文件部分: Live 文字回合里丢掉 (换 Key 也能收图, 但那条路不在这次尝试范围)
      }
      return parts.join('\n');
    }
    if (content && typeof content.text === 'string') return content.text;
    return '';
  }

  /**
   * 把 OpenAI 格式的 messages 转成 Live 的 clientContent.turns。
   * 只取文字; role 映射 user→user, assistant→model, system→跳过(它已经进 systemInstruction)。
   */
  function toTurns(messages) {
    var turns = [];
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i] || {};
      if (m.role === 'system') continue;
      var t = textOf(m.content);
      if (!t) continue;
      turns.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: t }] });
    }
    return turns;
  }

  /**
   * 一键自检：连上 → 发一句"你好" → 等第一个字。
   * 用来回答「为什么一直超时不回」——把卡在哪一步直接显示给用户看。
   * @returns {Promise<{ok:boolean, error?:string, ms?:number, connectMs?:number, firstMs?:number, text?:string}>}
   */
  async function testConnection() {
    var keys = collectKeys('');
    if (!keys.length) {
      return { ok: false, error: '没有可用的谷歌 Key（先在上面的输入框填一把 AIza… 或 AQ.Ab… 开头的）', ms: 0 };
    }
    var prompt = '你是一个连通性测试助手。只回复两个字：通了。';
    var t0 = Date.now();
    try {
      closeSession('测试连接');
      var client = await ensureSession('__live_test__', prompt, keys, null);
      var tReady = Date.now();
      S.acc = '';
      S.lastChunk = '';
      S._firstAt = 0;
      S._tSend = Date.now();
      var text = await waitForTurn(client, function () {
        return [{ role: 'user', parts: [{ text: '你好' }] }];
      }, null);
      return {
        ok: true,
        connectMs: tReady - t0,
        firstMs: (S._firstAt || Date.now()) - t0,
        totalMs: Date.now() - t0,
        text: String(text || '').slice(0, 20)
      };
    } catch (e) {
      return { ok: false, error: (e && e.message) || '未知错误', ms: Date.now() - t0 };
    } finally {
      // 测试完立刻关掉，别一直占着连接位
      try { closeSession('测试结束'); } catch (e) { /* noop */ }
    }
  }

  // ---------- 对外主入口 ----------
  /**
   * 跑一个回合。成功 → 返回完整回复文字; 失败 → 抛错 (调用方据此回退老路)。
   *
   * @param {object} p
   *   chatId         string        当前是哪个聊天 (换了就重建会话)
   *   systemPrompt string        人物设定 + 全部提示词 (跟主 API 那份一样)
   *   messages     Array         跟主 API 发出去的那份 messages 一模一样
   *   apiKey       string        调用方手上那把 Key (中转站的 Key 连不上会自己换下一把)
   *   image        string        可选, data:image/jpeg;base64,.... (小屋那一轮的当前画面)
   *   signal       AbortSignal   用户的「停止」
   *   onDelta      function      每收到一段字就调 (已经累计好的全文)
   * @returns {Promise<string>}
   */
  /**
   * 记一次结果 (成功/失败), 并刷新设置页那行「当前状态」。
   * 以前这个记账散在 streamTurn 的两行里, 其中一行用了没定义的 t0 (见下面注释)。
   */
  function recordResult(okFlag, err, t0, text) {
    S.lastResult = okFlag
      ? { ok: true, ms: Math.max(0, Date.now() - t0), chars: String(text || '').length }
      : { ok: false, error: (err && err.message) || '未知错误', ms: Math.max(0, Date.now() - t0) };
    try { syncUI(); } catch (e) { /* noop */ }
  }

  async function streamTurn(p) {
    p = p || {};
    var chatId = String(p.chatId || '');
    var systemPrompt = String(p.systemPrompt || '');
    var messages = Array.isArray(p.messages) ? p.messages : [];
    var signal = p.signal || null;
    var imageDataUrl = String(p.image || '');   // data:image/jpeg;base64,.... (小屋那一轮才有)
    // 🔴 2026-12-30 (用户实测「Live 一点都连不上」的真凶之一):
    //   这个 t0 以前【只】在 testConnection() 里有声明, streamTurn() 里根本没定义 ——
    //   而本文件是 'use strict' → 读到未声明的 t0 直接抛 ReferenceError。
    //   于是【每一轮】跑到最后记账那行都会炸:
    //     · 成功的那轮 → ReferenceError 冒到 ai-response.js → 被当成失败 → 回退老路
    //       → 用户看着像"Live 一次都没成功过"(其实连上了、也回话了, 只是最后被扔了)
    //     · 失败的那轮 → 真原因被 "t0 is not defined" 吃掉, 设置页也显示不出原因
    var t0 = Date.now();
    S.onDelta = typeof p.onDelta === 'function' ? p.onDelta : null;

    if (!isEnabled()) throw new Error('Live 开关没开');
    if (!messages.length) throw new Error('没有可发的消息');
    if (signal && signal.aborted) throw abortError();

    var keys = collectKeys(p.apiKey);
    if (!keys.length) {
      throw new Error('没有可直连谷歌的 Key —— 在设置里「实时聊天」那一栏填一把 AIza… 或 AQ.Ab… 开头的谷歌 Key');
    }

    // 顺序很重要 (官方保证按序处理): 画面 → 新设定 → 本轮发言
    var last = messages[messages.length - 1] || {};
    var lastText = textOf(last.content);

    var attempt = 0;
    var usedCtx = false;

    function buildTurns() {
      if (S._fresh) {
        // 新会话: 把之前的历史重放进去, 再发这一句 (否则模型不知道你们聊过什么)
        var replay = toTurns(messages.slice(0, messages.length - 1));
        if (replay.length > MAX_REPLAY_TURNS) replay = replay.slice(-MAX_REPLAY_TURNS);
        S._fresh = false;
        log('新会话: 重放', replay.length, '轮 + 本轮');
        return replay.concat([{ role: 'user', parts: [{ text: lastText || '(继续)' }] }]);
      }
      return [{ role: 'user', parts: [{ text: lastText || '(继续)' }] }];
    }

    function sendTurn(c) {
      S.acc = '';
      S.lastChunk = '';
      S._firstAt = 0;
      S._tSend = Date.now();

      // ⚠️ 顺序很关键: 先把"等回复"的回调登记好, 再去发图/推设定/发本轮。
      //    否则 contextUpdate 如果让服务端立刻掐连接, 那个错误会抢在登记之前到,
      //    没人接 → 这一轮就干等到 60 秒超时。
      return waitForTurn(c, function () {
        if (imageDataUrl) sendImage(c, imageDataUrl);
        usedCtx = false;
        // 2026-12-31: 默认不推 contextUpdate —— 聊几句就断的头号嫌疑 (用户拍板先不推)。
        if (PUSH_CONTEXT_UPDATE && S.needCtxUpdate && !S.ctxUpdateBroken) {
          sendContextUpdate(c, systemPrompt);
          S.needCtxUpdate = false;
          usedCtx = true;
        }
        return buildTurns();
      }, signal);
    }

    try {
      var client = await ensureSession(chatId, systemPrompt, keys, signal);

      var text = await sendTurn(client).catch(function (err) {
        // 🔴 推完 contextUpdate 紧接着这一轮就挂 —— 高度怀疑是 contextUpdate 把连接弄断了。
        //    处理: 这个页面里不再推它(重连时 setup 里就带着最新设定, 不需要推), 重连重试这一轮。
        if (usedCtx && attempt === 0) {
          attempt = 1;
          S.ctxUpdateBroken = true;
          logWarn('推了 contextUpdate 之后这轮失败 (' + (err && err.message) + ') → 停用它, 重连重试');
          try { closeSession('contextUpdate 失败'); } catch (e) { /* noop */ }
          return ensureSession(chatId, systemPrompt, keys, signal).then(function (c2) {
            return sendTurn(c2);
          });
        }
        throw err;
      });

      touchIdle();
      recordResult(true, null, t0, text);
      return text;
    } catch (err) {
      // 🔴 2026-12-30 (用户实测「影院播放也连不上了」的真凶):
      //   以前只有错误文案命中 /断开|超时|连接|setup|goAway/ 才关会话,
      //   像"这一轮一个字都没吐"这种不命中 → 会话一直挂着,
      //   【占着这把 Key 的并发名额】→ 影院那边就再也连不上 (两边抢同一个位置)。
      //   现在: 任何失败都关掉。存档点 (resumeHandle) 留着, 下一轮重连还能接着聊。
      recordResult(false, err, t0);
      try { closeSession('这一轮失败'); } catch (e) { /* noop */ }
      throw err;
    }
  }

  /**
   * 登记"等回复", 然后才发本轮内容。
   * @param {Function} prepare 返回本轮 turns; 可以在里面发图/推设定 (此时回调已登记好)
   */
  function waitForTurn(client, prepare, signal) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function done(fn, val) {
        if (settled) return;
        settled = true;
        if (S.turnTimer) { clearTimeout(S.turnTimer); S.turnTimer = null; }
        if (S.firstByteTimer) { clearTimeout(S.firstByteTimer); S.firstByteTimer = null; }
        if (S.settleTimer) { clearTimeout(S.settleTimer); S.settleTimer = null; }
        if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
        fn(val);
      }
      function onAbort() {
        done(reject, abortError());
      }

      S.turnResolve = function (fullText) {
        if (!fullText || !String(fullText).trim()) {
          done(reject, new Error('Live 这一轮一个字都没吐 (可能是并发占位 / 被服务端掐了)'));
          return;
        }
        done(resolve, String(fullText));
      };
      S.turnReject = function (err) { done(reject, err || new Error('Live 出错')); };

      S.turnTimer = setTimeout(function () {
        done(reject, new Error('Live 这轮超时 (' + Math.round(TURN_TIMEOUT_MS / 1000) + 's)'));
      }, TURN_TIMEOUT_MS);

      // 2026-12-30: 首字超时 —— Live 卡住时 30 秒就回退，别让用户干等。
      //   第一个字到了会由 wireClient.onModelText 记下时间并把这个计时器撤掉
      //   (以前 S._firstAt 从来没被赋值 → 这个计时器必定在 30 秒处 reject,
      //    哪怕模型已经在慢慢吐字 → 每一轮都被误判成"卡住")。
      S.firstByteTimer = setTimeout(function () {
        if (!S._firstAt) {
          done(reject, new Error('Live ' + Math.round(FIRST_BYTE_TIMEOUT_MS / 1000) + ' 秒没出第一个字'));
        }
      }, FIRST_BYTE_TIMEOUT_MS);

      if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort, { once: true });

      try {
        var turns = prepare();
        var sent = client._send({
          clientContent: { turns: turns, turnComplete: true }
        });
        if (sent === false) throw new Error('发送失败 (连接已断)');
      } catch (e) {
        done(reject, new Error('Live 发送失败: ' + (e && e.message)));
      }
    });
  }

  // ---------- 设置页 UI ----------

  function syncUI() {
    var cb = document.getElementById('live-chat-enabled');
    if (cb) cb.checked = !!config.enabled;

    var modelSel = document.getElementById('live-chat-model');
    if (modelSel) modelSel.value = config.model;

    var keyInput = document.getElementById('live-chat-key');
    if (keyInput && document.activeElement !== keyInput) keyInput.value = config.apiKey || '';
    var keyState = document.getElementById('live-chat-key-state');
    if (keyState) {
      var k = String(config.apiKey || '').trim();
      if (!k) {
        keyState.textContent = '当前: 没填。会去用主 API / 谷歌直连池里的 Key（池关着就用不了）。';
      } else if (!/^(AIza|AQ\.)/.test(k)) {
        keyState.textContent = '⚠️ 这个看着不像谷歌 Key（谷歌的是 AIza… 或 AQ.Ab… 开头），大概率连不上。';
      } else {
        keyState.textContent = '已存这把：' + k.slice(0, 6) + '…' + k.slice(-4) + '（谷歌 Key）';
      }
    }

    var desc = document.getElementById('live-chat-state');
    if (desc) {
      var hasKey = !!String(config.apiKey || '').trim();
      if (!config.enabled) desc.textContent = '当前: 关着，主聊天走原来的路。';
      else if (!hasKey) desc.textContent = '当前: 开着，但没填 Live 专用 Key —— 只能用主 API / 谷歌池里的；你的主 API 是中转站、池也关着的话会一直回老路。';
      else if (S.cinemaLiveBusy) desc.textContent = '当前: 开着，但影院正占着 Live 连接位（同一把 Key 一次只能挂一条）—— 主聊天这会儿会直接回老路。';
      else desc.textContent = '当前: 开着，用你填的那把谷歌 Key 连 Live。';

      // 最近一次真实对话的结果（成功/失败都记），方便直接看卡在哪
      var r = S.lastResult;
      if (config.enabled && r) {
        desc.textContent += r.ok
          ? '　最近一轮: ✅ ' + (r.ms / 1000).toFixed(1) + 's，' + r.chars + ' 字'
          : '　最近一轮: ❌ ' + Math.round((r.ms || 0) / 1000) + 's —— ' + r.error;
      }
    }
  }

  function setKey(value) {
    var next = String(value || '').trim();
    var changed = next !== String(config.apiKey || '').trim();
    config.apiKey = next;
    saveConfig();
    // 换了 Key 而连接还活着 → 断掉, 下次发消息用新 Key 重连
    if (changed && S.client) {
      log('Key 改了, 断开旧连接 (下次发消息重连)');
      closeSession('换了 Key');
    }
    syncUI();
  }

  function initUI() {
    var cb = document.getElementById('live-chat-enabled');
    if (cb) {
      cb.checked = !!config.enabled;
      cb.addEventListener('change', function () { setEnabled(cb.checked); });
    }
    var modelSel = document.getElementById('live-chat-model');
    if (modelSel) {
      modelSel.value = config.model;
      modelSel.addEventListener('change', function () { setModel(modelSel.value); });
    }
    var keyInput = document.getElementById('live-chat-key');
    if (keyInput) {
      keyInput.value = config.apiKey || '';
      // 用 change (失焦/回车) 而不是 input: 边打字边存会让中途的半个 Key 被当成有效值
      keyInput.addEventListener('change', function () { setKey(keyInput.value); });
      keyInput.addEventListener('blur', function () { setKey(keyInput.value); });
    }

    var testBtn = document.getElementById('live-chat-test-btn');
    if (testBtn) {
      testBtn.addEventListener('click', async function () {
        var out = document.getElementById('live-chat-test-result');
        if (out) out.textContent = '测试中…（最多等 60 秒）';
        testBtn.disabled = true;
        var r = await testConnection();
        testBtn.disabled = false;
        if (!out) return;
        if (r.ok) {
          out.textContent = '✅ 通了 —— 连接 ' + (r.connectMs / 1000).toFixed(1) +
            's，首字 ' + (r.firstMs / 1000).toFixed(1) + 's，模型回了「' + r.text + '」';
        } else {
          out.textContent = '❌ 失败（' + Math.round((r.ms || 0) / 1000) + 's）：' + r.error;
        }
      });
    }
    syncUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }

  // ---------- 对外 ----------

  window.LiveChat = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    setModel: setModel,
    getConfig: function () {
      return { enabled: config.enabled, model: config.model, hasKey: !!String(config.apiKey || '').trim() };
    },
    streamTurn: streamTurn,
    testConnection: testConnection,
    isConnected: function () {
      return !!(S.client && S.client.isReady && S.client.isReady());
    },
    /** 让别人 (比如影院) 要连接位时调 */
    closeSession: closeSession
  };

  log('live-chat.js 已加载 (默认关; 模型 ' + config.model + ')');
})();
