/**
 * 占卜屋 → 330 的宿主桥接 (2026-12-24)
 * ============================================================================
 *
 * 首页第 1 页「占卜屋」图标 → 点开进屋 → 摊主给你占卜。
 *
 * 【分工】
 *   沙盒 (tarot-sandbox/) 负责: 抽牌 / 5 个牌阵 CSS 3D / 翻牌动画 / 解读呈现
 *   宿主 (本文件)       负责: 人设、AI 调用、写主聊天框、TTS、给主聊天挂 tarotContext
 *
 * 【为什么 AI 调用放宿主】
 *   沙盒里没有 ai-response.js / utils.js —— 没有 toGeminiRequestData、
 *   getGeminiResponseText、resolveApiSlotConfig。谷歌原生地址要 Gemini 格式
 *   (contents / inline_data / x-goog-api-key)，沙盒自己拼必然 404。
 *   → 沙盒只发 {type:'tarot:request'}，宿主打完把文本回传。
 *
 * 【重要】占卜内容【全部写进主聊天框】，不另起一套历史 (用户 2026-12-24 拍板)。
 *
 * 【摊主是谁】(2026-12-25 用户拍板: 「摊主不能是主聊天AI，只能是神秘陌生人」)
 *   摊主 = 占卜屋里那位【固定的塔罗师】, 一个独立的人, 不是你聊天的那个角色。
 *   为什么: 之前是「同一副形象两副声音」—— 专业解读用塔罗师人设, 转述又借聊天
 *   角色的人设, 一个身体两个性格。而且以后占卜屋要是接进花园小屋、要带上主聊天
 *   AI, 摊主再当主聊天AI 就彻底乱了。
 *   ⇒ 现在只有一副声音: 塔罗师本人。他的解读就是他本人的话。
 *   ⇒ 主聊天 AI 仍然【知道】这次占卜 (见 TarotRoomState.buildPromptSection),
 *      但它不是摊主 —— 它只是知情者, 用户追问时能答得上来。
 * ============================================================================
 */
(function (global) {
  'use strict';

  var SANDBOX_URL = 'tarot-sandbox/index.html?v=0.9.9';

  // 摊主的固定名号。要换名字改这一处就行 (房间右上角 / 解读抽屉 / 气泡都用它)。
  // 2026-12-25: 用户给人设时定名叫「伊尔维斯」。
  var READER_NAME = '伊尔维斯';

  var frame = null;
  var ready = false;
  var visible = false;

  // ---------------------------------------------------------------- 状态
  /**
   * 当前这次占卜 —— 主聊天 prompt 读它 (见 ai-response.js 的 tarotContext)。
   * 占卜结束【不清空】: 用户追问"刚才那几张牌是什么意思"时 AI 答得出来。
   */
  var TarotRoomState = {
    chatId: null,
    question: '',
    spread: null,
    cards: [],
    reading: '',
    updatedAt: 0,

    /** 主聊天 prompt 用: 这一节挂在 system prompt 末尾 */
    buildPromptSection: function (chat) {
      if (!chat || !this.question) return '';
      if (chat.id !== this.chatId) return '';
      var lines = [];
      lines.push('# 当前占卜');
      lines.push('- **用户的问题**: 「' + this.question + '」');
      if (this.spread) {
        lines.push('- **牌阵**: ' + this.spread.zh + '（' + this.spread.count + ' 张）');
      }
      if (this.cards && this.cards.length) {
        lines.push('- **抽到的牌**:');
        this.cards.forEach(function (c) {
          lines.push('  - ' + (c.slot ? c.slot.label : '牌') + ' · ' + c.zh +
            (c.reversed ? '（逆位）' : '（正位）'));
        });
      }
      lines.push('- **解读状态**: ' + (this.reading ? (READER_NAME + '已经给出解读') : '进行中'));
      if (this.reading) {
        lines.push('- **' + READER_NAME + '的解读**:');
        lines.push(indentBlock(this.reading, '  '));
      }
      lines.push('- **注意**: 牌义来自韦特塔罗传统（RWS + 黄金黎明对应表），是既定文本，不要改写牌义本身；');
      lines.push('  用户追问时按上面这份解读回答，可以补充你自己的理解，但不要推翻结论。');
      lines.push('- **占卜屋的「' + READER_NAME + '」是另一个人**（占卜屋里的塔罗师），不是你。');
      lines.push('  用户问「摊主是谁 / 那个人是不是你」时如实回答，不要把他当成自己。');
      return lines.join('\n');
    },

    reset: function () {
      this.chatId = null;
      this.question = '';
      this.spread = null;
      this.cards = [];
      this.reading = '';
      this.updatedAt = 0;
    }
  };

  function indentBlock(text, pad) {
    return String(text || '').split('\n').map(function (l) {
      return l.trim() ? pad + l : l;
    }).join('\n');
  }

  global.TarotRoomState = TarotRoomState;

  // ---------------------------------------------------------------- iframe
  /**
   * 隐藏【不能用 display:none】 —— 不可见的 iframe 会被浏览器停掉 rAF，
   * CSS 3D 牌桌的过渡动画会卡在半路 (跟 room-host.js 一个坑)。
   * 所以缩到 1×1 挪到屏幕外: 浏览器仍认为它可见，动画照跑，用户看不见。
   */
  function applyFrameVisibility(show) {
    if (!frame) return;
    if (show) {
      frame.style.width = '100%';
      frame.style.height = '100%';
      frame.style.left = '0';
      frame.style.top = '0';
      frame.style.opacity = '1';
      frame.style.visibility = 'visible';
      frame.style.transform = 'none';
    } else {
      frame.style.width = '1px';
      frame.style.height = '1px';
      frame.style.left = '-9999px';
      frame.style.top = '0';
      frame.style.opacity = '0';
      frame.style.visibility = 'hidden';
    }
  }

  function createFrame() {
    frame = document.createElement('iframe');
    frame.id = 'tarot-room-frame';
    frame.src = SANDBOX_URL;
    frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen; microphone');
    frame.title = '占卜屋';
    frame.style.cssText =
      'position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:2147483647;' +
      'background:#0d0a16;transition:opacity .25s ease;';
    document.body.appendChild(frame);
    applyFrameVisibility(true);
  }

  function closeTarotRoom() {
    if (!frame) return;
    applyFrameVisibility(false);
    visible = false;
    if (document.body) document.body.classList.remove('tarot-room-active');
  }

  function showTarotRoom() {
    if (!frame) return false;
    applyFrameVisibility(true);
    visible = true;
    if (document.body) document.body.classList.add('tarot-room-active');
    pushContext();
    // 每次进屋都从干净状态开始 (上次摊的牌不收着, 下次进来会看见旧牌阵)
    postToFrame({ type: 'tarot:reset' });
    return true;
  }

  /**
   * 首页图标 onclick 调这个。
   * 再点一次 = 退出 (跟花园小屋一个习惯)。
   */
  function openTarotRoom() {
    // 用户点首页图标 = 真手势 → 顺手把摊主的音频元素解锁。
    // iOS 不允许自动播放, 不解锁的话后面 speakText 全是静默失败 (用户 2026-12-26 报的)。
    unlockReaderAudio();
    if (frame) {
      if (visible) { closeTarotRoom(); return; }
      showTarotRoom();
      return;
    }
    createFrame();
    visible = true;
    if (document.body) document.body.classList.add('tarot-room-active');
  }

  function postToFrame(payload) {
    if (!frame || !frame.contentWindow) return false;
    try { frame.contentWindow.postMessage(payload, '*'); return true; } catch (e) { return false; }
  }

  // ---------------------------------------------------------------- 上下文
  function activeChat() {
    var st = global.state;
    if (!st || !st.chats) return null;
    var id = st.activeChatId;
    if (id && st.chats[id]) return st.chats[id];
    // 没选中聊天 (用户从首页图标直接进来) → 借用最近聊过的那个角色当【宿主对话】,
    //   否则一进屋就"没有选中聊天角色", 占卜屋直接不能用。
    //   ⚠️ 这只是借来"用哪个 chatId 写解读进主聊天框", 跟摊主本人无关 ——
    //   摊主是占卜屋那位固定的塔罗师, 不借任何聊天角色的人设/头像/名字。
    var best = null;
    Object.keys(st.chats).forEach(function (k) {
      var c = st.chats[k];
      if (!c || c.isGroup) return;
      var ts = c.lastMessageTimestamp || 0;
      if (!best || ts > (best.lastMessageTimestamp || 0)) best = c;
    });
    return best;
  }

  function pushContext() {
    var chat = activeChat();
    if (!chat) return;
    TarotRoomState.chatId = chat.id;
    postToFrame({
      type: 'tarot:context',
      chatId: chat.id,
      // 摊主是占卜屋里那位陌生人 —— 名字固定, 不是聊天角色。
      readerName: READER_NAME,
      // 同伴的名字 —— 沙盒要用它认 @ 谁
      companionName: chat.name || chat.originalName || '',
      userName: (chat.settings && chat.settings.myNickname) || '我',
      enableTts: !(chat.settings && chat.settings.enableTts === false)
    });
  }

  // ---------------------------------------------------------------- 写主聊天
  function plainFromMarkdown(src) {
    return String(src || '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
      .replace(/^\s*[-*]\s+/gm, '· ')
      .replace(/^\s*\d+[.、]\s+/gm, function (m) { return m.trim() + ' '; })
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function writeChatMessage(chat, role, content, extra) {
    if (!chat || !content) return null;
    var msg = Object.assign({
      role: role,
      type: 'text',
      content: content,
      timestamp: Date.now()
    }, extra || {});
    try {
      if (global.messageStore && typeof global.messageStore.addMessageToChat === 'function') {
        await global.messageStore.addMessageToChat(chat, msg);
      } else if (chat.history) {
        chat.history.push(msg);
      }
    } catch (e) {
      console.warn('[占卜屋] 写主聊天失败:', e);
    }
    try {
      if (typeof global.appendMessage === 'function') {
        await global.appendMessage(msg, chat);
      }
    } catch (e) {
      console.warn('[占卜屋] 渲染主聊天失败:', e);
    }
    return msg;
  }

  /**
   * 占卜屋里「第三方说的话」写进主聊天。
   *
   * ⚠️ 为什么不能直接 writeChatMessage(chat, 'assistant', ...)：
   *    role='assistant' 在主聊天里就是【聊天角色自己说的话】——
   *      ① UI 上看着像聊天角色说的（1v1 聊天没有名字标识）
   *      ② AI 上下文里也会被当成"我刚才说的"，于是它以为占卜是自己做的
   *
   *    照宠物说话那套（modules/pet-speech.js 的 pet_say）走：
   *      role='system' + type='tarot_say' + senderName=谁说的
   *    → UI 加名字前缀，AI 上下文里转成「[摊主 伊尔维斯] …」/「[同伴 渺渺] …」。
   *
   * @param {object} chat
   * @param {string} content
   * @param {string} who  READER_NAME 或同伴名
   */
  async function writeTarotSay(chat, content, who) {
    return writeChatMessage(chat, 'system', content, {
      type: 'tarot_say',
      senderName: who,
      tarotWho: who,
      via: 'tarot'
    });
  }

  // ---------------------------------------------------------------- TTS
  //
  // 机制跟「角色聊天设置」一样: 音色 ID 每个角色各填各的, 语音地址 / API Key
  // 还是走设置里那套全局的 (TTSService 自己会读)。这里只管音色。
  //
  // ⚠️ 摊主不是 chat 对象, 所以音色不存 chat.settings, 改存 localStorage。
  //    沙盒 iframe 跟宿主同源 → 两边读的是同一份 localStorage, 不用 postMessage。
  var VOICE_KEYS = {
    enabled: 'tarotReaderTtsEnabled',   // '1' | '0'（默认开）
    zh: 'tarotReaderVoiceId',
    ja: 'tarotReaderVoiceIdJa',
    en: 'tarotReaderVoiceIdEn'
  };

  // ⚠️ 走 global.localStorage 而不是裸 localStorage —— 模块被别的宿主环境加载时
  //    (测试里是 new Function('window','document',src)) 裸变量解析不到注入的 window。
  function lsGetKey(k) {
    try {
      var ls = global.localStorage;
      return (ls && typeof ls.getItem === 'function' && ls.getItem(k)) || '';
    } catch (e) { return ''; }
  }

  function readReaderVoiceConfig() {
    var en = lsGetKey(VOICE_KEYS.enabled);
    return {
      // 默认【开】: 用户只填音色 ID 就应该能听见声音,
      //   让开关默认关会变成"填了 ID 还是没声", 得再去翻开关。
      enabled: en !== '0',
      zh: lsGetKey(VOICE_KEYS.zh),
      ja: lsGetKey(VOICE_KEYS.ja),
      en: lsGetKey(VOICE_KEYS.en)
    };
  }

  // 念多长: 解读念的是「第一段总述」(见 readingOpening)。
  // 闲聊回复可能几百字, 全念完手机上听得烦 → 只念开头, 按句号收, 最多 max 字。
  function voiceSnippet(src, max) {
    var limit = max || 120;
    var s = plainFromMarkdown(src).replace(/\s+/g, ' ').trim();
    if (!s) return '';
    if (s.length <= limit) return s;
    var head = s.slice(0, limit);
    // 往回找最近的句末, 别念到一半断掉
    var cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('！'), head.lastIndexOf('？'), head.lastIndexOf('!'), head.lastIndexOf('?'));
    if (cut >= 12) return head.slice(0, cut + 1);
    return head + '…';
  }

  // ---------------------------------------------------------------- 语音播放
  // ⚠️ 2026-12-26 用户实测: 「我都在设置里填了语音 ID，怎么摊主从头到尾没说过一句语音？」
  //
  // 根因 (用户自己点出来的): 苹果浏览器不允许自动播放。
  //   主聊天能出声, 是因为它走常驻的 #tts-audio-player, 那个元素是用户【点语音气泡】时解锁的;
  //   视频通话是预挂一段彩铃, 用户点一下才放行。
  //   而摊主这里以前每次 `new Audio(url)` —— 每次都是全新元素, iOS 从没给它手势授权过,
  //   play() 直接被拒, 偏偏后面挂着 .catch(function () {}) 把错误吞了 → 一声不响。
  //
  // 做法 (预授权为主 + 点击播放兜底):
  //   1. 摊主用【自己的常驻 <audio>】(不复用 #tts-audio-player, 免得把角色的话打断)
  //   2. 进屋那一下 (用户点首页图标 = 真手势) 播一段静音 → 元素解锁, 之后自动念
  //   3. 播放仍被拒 (比如在屋里刷新过页面) → 这条话暂存, 房间里出「🔊 点一下听」, 点了才播
  //   4. 所有失败都【说出来】(房间 toast), 不再静默
  var readerAudio = null;
  var readerPendingBlob = null;   // 被浏览器拦下的那条
  var readerUnlocked = false;
  var voiceWarned = {};

  function ensureReaderAudio() {
    if (readerAudio) return readerAudio;
    try {
      readerAudio = document.createElement('audio');
      readerAudio.id = 'tarot-reader-audio';
      readerAudio.style.display = 'none';
      readerAudio.preload = 'auto';
      (document.body || document.documentElement).appendChild(readerAudio);
    } catch (e) { readerAudio = null; }
    return readerAudio;
  }

  /** 一小段静音 WAV（运行时生成，不引外部文件 —— 断网也能解锁） */
  var SILENT_WAV = null;
  function silentWav() {
    if (SILENT_WAV) return SILENT_WAV;
    var n = 400, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    function w(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE');
    w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
    v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    w(36, 'data'); v.setUint32(40, n, true);
    for (var i = 0; i < n; i++) v.setUint8(44 + i, 128);   // 8-bit 无符号静音 = 128
    var u8 = new Uint8Array(buf), bin = '';
    for (var j = 0; j < u8.length; j++) bin += String.fromCharCode(u8[j]);
    SILENT_WAV = 'data:audio/wav;base64,' + btoa(bin);
    return SILENT_WAV;
  }

  /**
   * 用一次【真手势】把摊主的音频元素解锁。
   * iOS 只对"在手势回调里成功 play 过"的那个元素放行。
   * 进屋图标点击、房间里第一次点按都会调它; 已经解锁过就直接返回。
   */
  function unlockReaderAudio() {
    var a = ensureReaderAudio();
    if (!a || readerUnlocked) return;
    try {
      a.src = silentWav();
      var p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          readerUnlocked = true;
          try { a.pause(); a.currentTime = 0; } catch (e) {}
        }).catch(function () { /* 还是被拦 → 等兜底按钮 */ });
      } else {
        readerUnlocked = true;
      }
    } catch (e) { /* 解锁失败就算了, 后面还有兜底 */ }
  }

  /** 把失败【说出来】—— 同一条只说一次, 免得刷屏 */
  function reportVoiceProblem(msg) {
    if (!msg || voiceWarned[msg]) return;
    voiceWarned[msg] = true;
    console.warn('[占卜屋] 语音: ' + msg);
    postToFrame({ type: 'tarot:voiceProblem', message: msg });
  }

  /** 播一段音频；被浏览器拦下就暂存 + 让房间出「点一下听」 */
  function playReaderBlob(blob) {
    var a = ensureReaderAudio();
    if (!a) return false;
    var url;
    try { url = URL.createObjectURL(blob); } catch (e) { return false; }
    var revoke = function () { try { URL.revokeObjectURL(url); } catch (e) {} };
    a.onended = revoke;
    a.onerror = revoke;
    try { a.src = url; } catch (e) { revoke(); return false; }

    var p = a.play();
    if (p && typeof p.then === 'function') {
      p.then(function () { readerUnlocked = true; }).catch(function (err) {
        console.warn('[占卜屋] 语音被浏览器拦了（需要一次点击授权）:', err);
        revoke();
        readerPendingBlob = blob;
        postToFrame({ type: 'tarot:voicePending', pending: true });
      });
    } else {
      readerUnlocked = true;
    }
    return true;
  }

  /** 房间那颗「🔊 点一下听」被点了 —— 这一下是真手势, 一定能播 */
  function playPendingReaderVoice() {
    if (!readerPendingBlob) return false;
    var blob = readerPendingBlob;
    readerPendingBlob = null;
    postToFrame({ type: 'tarot:voicePending', pending: false });
    // 这里【不再】先解锁一次: 这一次 play() 本身就落在手势里, 直接播真的那条就行,
    // 插一段静音只会把真音频的 src 顶掉。
    return playReaderBlob(blob);
  }

  /**
   * 把一段文本念出来。
   * @param {string} text
   * @param {object} chat  仅用来兜底判断全局 TTS 开关, 音色不再从它取
   */
  async function speakText(text, chat) {
    var body = String(text || '').trim();
    if (!body) return false;

    var vc = readReaderVoiceConfig();
    // 开关关了 → 不念
    if (!vc.enabled) return false;
    // ⚠️ 没填中文音色 ID → 不念。
    //   （以前这里读的是 chat.settings.minimaxVoiceId, 等于借了聊天角色的声音,
    //     一人两角; 而且用户没填过也可能念出来, 没法关。）
    //   这条不弹提示: 设置面板里本来就写着「没填音色 ID —— 现在不会念」。
    if (!vc.zh) return false;

    if (!global.TTSService || typeof global.TTSService.synthesize !== 'function') {
      reportVoiceProblem('这个浏览器没加载语音服务，没法念');
      return false;
    }
    if (typeof global.TTSService.isEnabled === 'function' && !global.TTSService.isEnabled()) {
      // 全局「语音」总开关没开 —— 以前这里也是静默返回, 用户根本不知道为什么没声
      reportVoiceProblem('设置里的「语音」总开关没开，所以不念');
      return false;
    }

    try {
      // 三种语言各填了就用对应的 (跟角色设置一个口径);
      // resolveVoiceId 是 TTS 服务自己暴露的纯函数, 不在就退回中文。
      var voice = vc.zh;
      if (typeof global.TTSService.resolveVoiceId === 'function') {
        try {
          voice = global.TTSService.resolveVoiceId(body, { zh: vc.zh, ja: vc.ja, en: vc.en }) || vc.zh;
        } catch (e) { voice = vc.zh; }
      }
      var res = await global.TTSService.synthesize({ text: body, voice: voice });
      if (!res || !res.blob) {
        reportVoiceProblem('语音合成没返回音频（检查 API Key / Group ID）');
        return false;
      }
      return playReaderBlob(res.blob);
    } catch (e) {
      console.warn('[占卜屋] 语音合成失败:', e);
      reportVoiceProblem('语音合成失败：' + ((e && e.message) || e));
      return false;
    }
  }

  // ---------------------------------------------------------------- AI 调用
  function getState() { return global.state || {}; }

  async function getApiConfig() {
    var st = getState();
    var cfg = null;
    if (typeof global.resolveApiSlotConfig === 'function') {
      try { cfg = await global.resolveApiSlotConfig('main'); } catch (e) { /* noop */ }
    }
    if (!cfg) cfg = st.apiConfig || null;
    var proxyUrl = String((cfg && cfg.proxyUrl) || '').trim();
    var apiKey = String((cfg && cfg.apiKey) || '').trim();
    var model = String((cfg && cfg.model) || '').trim();
    if (!proxyUrl || !apiKey || !model) {
      throw new Error('主 API 没配好（地址 / API Key / 模型缺一个）');
    }
    var isGemini = !!(cfg && cfg.isGeminiNative);
    if (!isGemini && typeof global.isGeminiNativeUrl === 'function') {
      try { isGemini = !!global.isGeminiNativeUrl(proxyUrl); } catch (e) { /* noop */ }
    }
    return { proxyUrl: proxyUrl, apiKey: apiKey, model: model, isGemini: isGemini };
  }

  async function callChat(messages) {
    var cfg = await getApiConfig();
    var gs = getState().globalSettings || {};

    if (cfg.isGemini) {
      if (typeof global.toGeminiRequestData !== 'function') {
        throw new Error('谷歌原生地址需要 toGeminiRequestData，但这个环境里没有');
      }
      var systemText = (messages[0] && messages[0].role === 'system') ? messages[0].content : '';
      var rest = systemText ? messages.slice(1) : messages;
      var g = global.toGeminiRequestData(cfg.model, cfg.apiKey, systemText, rest);
      var gr = await fetch(g.url, g.data);
      if (!gr.ok) throw new Error('谷歌接口 ' + gr.status);
      var gd = await gr.json();
      return (typeof global.getGeminiResponseText === 'function')
        ? global.getGeminiResponseText(gd)
        : '';
    }

    var r = await fetch(cfg.proxyUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.apiKey
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: messages,
        temperature: gs.apiTemperature || 0.9,
        top_p: gs.apiTopP !== undefined ? gs.apiTopP : 1.0,
        presence_penalty: gs.apiPresencePenalty !== undefined ? gs.apiPresencePenalty : 0.0,
        frequency_penalty: gs.apiFrequencyPenalty !== undefined ? gs.apiFrequencyPenalty : 0.0
      })
    });
    if (!r.ok) {
      var detail = '';
      try { var j = await r.json(); detail = (j.error && j.error.message) || ''; } catch (e) {}
      throw new Error('AI 接口 ' + r.status + (detail ? '：' + detail : ''));
    }
    var d = await r.json();
    return ((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
  }

  // ---------------------------------------------------------------- 解读
  /**
   * 【重要】宿主页面【没有】加载 tarot-sandbox/data/*.js —— 那些脚本只在沙盒 iframe 里。
   *   沙盒是同源 iframe, 宿主可以直接读它的 window:
   *     frame.contentWindow.TarotReading  (READER_SYSTEM / buildReadingMessages / 校验器)
   *     frame.contentWindow.TarotDeck      (78 张牌库, 校验器查编牌要用)
   *   ⇒ 之前宿主拿不到这些, 走的是下面那个【残废兜底】: 只有 8 个字的人设、
   *     只喂牌名和关键词 —— 8 条铁律、完整牌义、牌面意象全都没发出去。
   *     (2026-12-25 修: 真实 app 里解读其实一直是"纯靠模型自由发挥")
   */
  var _readingApi = null;
  var _deckApi = null;

  function readingApi() {
    if (_readingApi) return _readingApi;
    if (global.TarotReading && global.TarotReading.READER_SYSTEM) {
      _readingApi = global.TarotReading; return _readingApi;
    }
    try {
      if (frame && frame.contentWindow && frame.contentWindow.TarotReading) {
        _readingApi = frame.contentWindow.TarotReading; return _readingApi;
      }
    } catch (e) { /* 不是同源就放弃了 */ }
    return null;
  }

  function deckApi() {
    if (_deckApi) return _deckApi;
    if (global.TarotDeck && global.TarotDeck.DECK) { _deckApi = global.TarotDeck; return _deckApi; }
    try {
      if (frame && frame.contentWindow && frame.contentWindow.TarotDeck) {
        _deckApi = frame.contentWindow.TarotDeck; return _deckApi;
      }
    } catch (e) { /* 同上 */ }
    return null;
  }

  /**
   * 兜底用的完整铁律 —— 必须和 tarot-sandbox/js/reading.js 里的 READER_SYSTEM 一字不差。
   *   (测试 test_tarot_host.cjs 里有断言盯着这两份不许漂)
   */
  var READER_SYSTEM_FALLBACK = `你是一位深谙韦特塔罗（Rider-Waite-Smith）传统的资深塔罗师，主持一次正式占卜。
你将收到：求问者的问题、所选牌阵及每个牌位的传统语义、以及已抽出的每张牌的正/逆位与传统牌义。

解读铁律：
- 一切解读必须严格建立在所提供给你的传统牌义与牌位语义之上，不得虚构牌义、牌位或牌面内容。
- 将传统牌义与问题语境结合，给出具体、诚实、有洞察的解读；牌面所示之挑战应直言，不迎合、不空泛。
- 多张牌之间要彼此呼应：找出主题、冲突、时间线与转折。
- 涉及健康、法律、财务等议题时，明确说明塔罗是心灵层面的参照，不能替代专业意见。
- 结尾给出具体可执行的建议。
- 全程使用简体中文；不得使用任何 emoji；语气沉静、专业、有仪式感。

输出结构（markdown）：
### 牌阵总览
（两三句：整体氛围、主导元素与核心张力）
### 逐位解读
（按牌位顺序，每张牌以「**牌位名 · 牌名（正位/逆位）**」起头，先述牌义如何落于牌位，再连回问题）
### 综合信息
（牌与牌之间的呼应与冲突、整体脉络与关键转折）
### 建议
（不超过三条，具体可行动，每条一行）`;

  function readerSystem() {
    var api = readingApi();
    return (api && api.READER_SYSTEM) ? api.READER_SYSTEM : READER_SYSTEM_FALLBACK;
  }

  function buildReadingMessages(payload) {
    var R = readingApi();
    if (R && typeof R.buildReadingMessages === 'function') {
      return R.buildReadingMessages(payload);
    }
    // 兜底 (连 iframe 都读不到时) —— 内容必须和沙盒 reading.js 那份等价
    var lines = [];
    lines.push('【求问者的问题】' + (payload.question || '（未言明，求问者愿牌语直指当下最需要看见之事）'));
    lines.push('【牌阵】' + (payload.spread ? payload.spread.zh : '') + '（' +
      (payload.spread ? payload.spread.en : '') + '）共 ' + (payload.placed ? payload.placed.length : 0) + ' 张');
    lines.push('【牌位语义】' + (payload.spread ? payload.spread.desc : ''));
    lines.push('【抽牌结果】');
    (payload.placed || []).forEach(function (p, i) {
      var c = p.card || {};
      lines.push((i + 1) + '. 牌位「' + p.slot.label + '」（' + p.slot.hint + '）：' + c.zh + ' / ' + c.en +
        (p.reversed ? '【逆位】' : '【正位】'));
      lines.push('   传统牌义：正位关键词 ' + c.k_up + '；逆位关键词 ' + c.k_rev);
      lines.push('   正位：' + c.up);
      lines.push('   逆位：' + c.rev);
      lines.push('   牌面意象（韦特图像志）：' + (c.sym || '—') + '；对应：' + (c.astro || '—'));
    });
    lines.push('请依上述铁律，给出完整的正式解读。');
    return [
      { role: 'system', content: readerSystem() },
      { role: 'user', content: lines.join('\n') }
    ];
  }

  /**
   * 从解读里取「摊主当众说出口的那一句」= 第一段 (总述)。
   *
   * 【为什么只取一段】房间里的气泡位置小, 塞不下一整篇正式解读; 而解读全文
   * 已经写进主聊天框和解读抽屉。气泡 + 语音念的是【同一副声音】的开场总述,
   * 不是另一个人的转述 —— 免得又变成"一个形象两副嗓子"。
   */
  function readingOpening(text) {
    var lines = String(text || '').split(/\n+/);
    for (var i = 0; i < lines.length; i++) {
      var t = String(lines[i] || '').trim();
      if (!t) continue;
      if (/^#{1,6}\s/.test(t)) continue;               // 标题行跳过
      t = t.replace(/^[*_\-#\s]+/, '').replace(/[*_`]/g, '');
      if (!t) continue;
      if (t.length > 120) {
        var cut = t.slice(0, 120);
        var p = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
        if (p > 20) cut = cut.slice(0, p + 1);
        t = cut;
      }
      return t;
    }
    return '';
  }

  /**
   * 调 AI 拿解读, 再按铁律校验一遍; 不过就让模型自己改一遍。
   *
   * 【为什么要有这层】READER_SYSTEM 里的铁律只是"请求", 模型不一定照办 ——
   *   笨模型会编牌义、会讲反正逆位、会漏掉某张牌。校验器把铁律变成可查的,
   *   查出来就把违规清单喂回去让它重写 (最多一次)。
   *
   * @returns {{text:string, check:object|null, repaired:boolean}}
   */
  async function getReading(messages, payload) {
    var text = await callChat(messages);
    var api = readingApi();
    if (!api || typeof api.validateReading !== 'function') return { text: text, check: null, repaired: false };

    var deck = deckApi();
    var opts = { deck: (deck && deck.DECK) || null };
    var check = api.validateReading(text, payload, opts);
    if (!check || check.ok) return { text: text, check: check, repaired: false };

    // 没过 → 让模型自己改一遍
    var fixed = '';
    try {
      var fixMsgs = api.buildFixMessages(text, payload, check.issues);
      fixed = await callChat(fixMsgs);
    } catch (e) {
      console.warn('[占卜屋] 解读返修失败, 用原版:', e);
      fixed = '';
    }
    if (!fixed || !fixed.trim()) return { text: text, check: check, repaired: false };

    var check2 = api.validateReading(fixed, payload, opts);
    if (check2 && check2.ok) return { text: fixed, check: check2, repaired: true };

    // 两版都不干净 → 取错少的那版
    var better = (check2 && check2.errors < check.errors);
    return {
      text: better ? fixed : text,
      check: better ? check2 : check,
      repaired: better
    };
  }

  // ================================================================
  // 聊天室 (2026-12-25)
  //
  // 【交互】用户在沙盒输入框打字:
  //   默认发给塔罗师;
  //   开头写 @同伴名 → 发给主聊天那个角色 (它用自己的全套人设/记忆/世界书)。
  //
  // 【上文】只取占卜屋里说的话 (最近 50 条), 标记是 via:'tarot'。
  //   不把主聊天平时的内容混进来 —— 占卜屋是独立场景。
  // ================================================================

  var TAROT_API_KEY = 'tarotRoomApiConfig';   // localStorage: { presetId, model }
  var TAROT_HISTORY_LIMIT = 50;

  function readTarotApiConfig() {
    try {
      var raw = (global.localStorage && global.localStorage.getItem(TAROT_API_KEY)) || '';
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeTarotApiConfig(cfg) {
    try {
      if (!global.localStorage) return;
      if (cfg && cfg.presetId) global.localStorage.setItem(TAROT_API_KEY, JSON.stringify(cfg));
      else global.localStorage.removeItem(TAROT_API_KEY);
    } catch (e) { /* 存不下也不能影响占卜 */ }
  }

  /** 给沙盒的下拉拉预设库 (只给 id/name/默认模型, 不给 key) */
  async function listApiPresets() {
    try {
      if (!global.db || !global.db.apiPresets) return [];
      var rows = await global.db.apiPresets.toArray();
      return (rows || []).map(function (r) {
        return {
          id: r.id,
          name: r.name || ('站点_' + r.id),
          model: r.defaultModel || r.model || ''
        };
      });
    } catch (e) { return []; }
  }

  /**
   * 塔罗师的 API 配置。
   *   设了预设就用它; 没设 (或预设失效) → 继承主槽位。
   */
  async function getReaderApiConfig() {
    var saved = readTarotApiConfig();
    if (saved && saved.presetId) {
      try {
        var preset = await global.db.apiPresets.get(saved.presetId);
        var url = String((preset && preset.proxyUrl) || '').trim();
        var key = String((preset && preset.apiKey) || '').trim();
        if (url && key) {
          var model = String(saved.model || '').trim() ||
            String((preset && (preset.defaultModel || preset.model)) || '').trim();
          if (model) {
            return {
              proxyUrl: url, apiKey: key, model: model,
              isGemini: !!(preset && preset.isGeminiNative)
            };
          }
        }
      } catch (e) { /* 预设没了就走主槽位 */ }
    }
    return getApiConfig();
  }

  /** 占卜屋里的对话 (最近 50 条) —— 筛 via:'tarot' 的
   * ⚠️ 必须走 messageStore.getWindowMessages: 主聊天现在把消息存在独立的
   *    messageWindows 里, chat.history 常常是空的 (2026-12-25 踩过)。 */
  async function buildTarotHistory(chat) {
    var list = [];
    try {
      if (global.messageStore && typeof global.messageStore.getWindowMessages === 'function') {
        list = global.messageStore.getWindowMessages(chat.id) || [];
      }
    } catch (e) { /* 读不到就用 history 兜底 */ }
    if (!list || !list.length) list = (chat && chat.history) || [];

    var out = [];
    for (var i = list.length - 1; i >= 0 && out.length < TAROT_HISTORY_LIMIT; i--) {
      var m = list[i];
      if (!m || m.via !== 'tarot') continue;
      // ⚠️ tarot_say 是 role='system'（照宠物 pet_say 那套, 为了让 AI 知道不是自己说的）,
      //    这里必须单独放行 —— 否则摊主/同伴说过的话会被整条过滤掉, AI 就看不到上文了。
      if (m.role !== 'user' && m.role !== 'assistant' && m.type !== 'tarot_say') continue;
      if (!m.content) continue;
      out.unshift({ role: m.role, senderName: m.senderName || '', content: m.content });
    }
    return out;
  }

  /** 把历史摊成带署名的对话记录 —— 多人场景模型必须知道谁在说 */
  function buildTranscript(history, tail) {
    var lines = history.map(function (m) {
      var who = m.senderName || (m.role === 'user' ? '我' : '');
      return who ? (who + '：' + m.content) : m.content;
    });
    if (tail) lines.push(tail);
    return lines.join('\n');
  }

  // ---------------------------------------------------------------- 流式调用
  async function streamChat(url, apiKey, payload, onDelta) {
    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + apiKey },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      var errText = await res.text().catch(function () { return ''; });
      throw new Error('接口 ' + res.status + ' ' + String(errText).slice(0, 180));
    }
    if (!res.body || !res.body.getReader) {
      var all = await res.text();
      if (all) onDelta(all);
      return all;
    }
    var reader = res.body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buf = '';
    var full = '';
    while (true) {
      var r = await reader.read();
      if (r.done) break;
      buf += decoder.decode(r.value, { stream: true });
      var parts = buf.split('\n');
      buf = parts.pop();
      for (var i = 0; i < parts.length; i++) {
        var line = String(parts[i]).trim();
        if (!line || line.indexOf('data:') !== 0) continue;
        var data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        var delta = '';
        try {
          var obj = JSON.parse(data);
          var ch = obj.choices && obj.choices[0];
          delta = (ch && ch.delta && ch.delta.content) || '';
        } catch (e) { continue; }
        if (delta) { full += delta; onDelta(delta); }
      }
    }
    return full;
  }

  /** 一次 AI 回复 (流式), 把 delta 推给沙盒; 返回完整文本 */
  async function streamReply(cfg, systemPrompt, transcript, reqId, target) {
    var gs = getState().globalSettings || {};
    var url = cfg.proxyUrl.replace(/\/+$/, '') + '/chat/completions';
    var base = {
      model: cfg.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: transcript }
      ],
      temperature: gs.apiTemperature || 0.9,
      top_p: gs.apiTopP !== undefined ? gs.apiTopP : 1.0,
      presence_penalty: gs.apiPresencePenalty !== undefined ? gs.apiPresencePenalty : 0.0,
      frequency_penalty: gs.apiFrequencyPenalty !== undefined ? gs.apiFrequencyPenalty : 0.0
    };

    // 谷歌原生地址不吃 OpenAI 的 stream 格式 —— 走整段
    if (cfg.isGemini) {
      var g = await callChat([{ role: 'system', content: systemPrompt }, { role: 'user', content: transcript }]);
      if (g) postToFrame({ type: 'tarot:chatDelta', requestId: reqId, delta: g });
      return g;
    }

    return streamChat(url, cfg.apiKey, Object.assign({ stream: true }, base), function (delta) {
      postToFrame({ type: 'tarot:chatDelta', requestId: reqId, delta: delta });
    });
  }

  // ---------------------------------------------------------------- 主AI 的完整上下文
  /**
   * 主聊天角色的 system prompt —— 全套: 人设 + 长期记忆 + 世界书 + 说话方式。
   * 复用主聊天的构建件 (CinemaChat / StyleSelfCheck), 不另写一套。
   */
  async function buildCompanionSystem(chat) {
    var out = '';
    var myNick = (chat.settings && chat.settings.myNickname) || '我';

    // ① 人设 (提示词模板 + 变量替换)
    try {
      var CC = global.CinemaChat;
      var mem = (typeof global.getMemoryContextForPrompt === 'function')
        ? global.getMemoryContextForPrompt(chat) : '';
      if (CC && typeof CC.renderPromptText === 'function') {
        var raw = String(await CC.renderPromptText(chat, mem) || '');
        if (raw.trim()) {
          out = (CC && typeof CC.stripInstructionSystem === 'function')
            ? CC.stripInstructionSystem(raw) : raw;
        }
      }
    } catch (e) { console.warn('[占卜屋] 渲染人设失败:', e); }

    if (!out.trim()) {
      var s = (chat && chat.settings) || {};
      out = ['# 你是谁', '', '你就是「' + ((chat && (chat.name || chat.originalName)) || '同伴') + '」。']
        .concat(s.aiPersona ? ['', s.aiPersona] : []).join('\n');
    }

    // ② 长期记忆
    try {
      if (typeof global.getMemoryContextForPrompt === 'function') {
        var memText = global.getMemoryContextForPrompt(chat);
        if (memText) out += '\n\n# 长期记忆\n' + memText;
      }
    } catch (e) { /* 记忆拿不到不影响聊天 */ }

    // ③ 世界书 (跟 ai-response.js 同一套口径)
    try {
      var wbText = buildWorldBookText(chat);
      if (wbText) out += '\n\n' + wbText;
    } catch (e) { /* 同上 */ }

    // ④ 场景: 现在在占卜屋, 同伴在旁边
    out += '\n\n' + [
      '# 现在的场景',
      '',
      '你和「' + myNick + '」一起来到了小镇上的「菌冠之眼」占卜小屋。',
      '桌前坐着占卜师「' + READER_NAME + '」。你们是来占卜的客人。',
      '这是【占卜屋里的现场】, 不是平时的聊天 —— 说话要带点现场的停顿和距离感。',
      '对方问你话就答, 不用每次都搭话; 该你说的才说。',
      '',
      '不要输出思考过程、推理步骤, 也不要用 markdown 标题或列表符号开头。'
    ].join('\n');

    // ⑤ 说话方式规训 (跟读书屋同一个位置: 放最后, 权重最高)
    try {
      var SSC = global.StyleSelfCheck;
      if (SSC && typeof SSC.buildSandboxStyleBlock === 'function') {
        var styleBlock = SSC.buildSandboxStyleBlock(chat);
        if (styleBlock) out += styleBlock;
      }
    } catch (e) { /* 风格块失败不能影响聊天 */ }

    return out;
  }

  /** 世界书文本 —— 口径跟 ai-response.js:2406 一致 */
  function buildWorldBookText(chat) {
    var st = getState();
    var books = st.worldBooks;
    if (!Array.isArray(books) || !books.length) return '';
    var s = (chat && chat.settings) || {};
    var ids = [].concat(s.linkedWorldBookIds || []);
    books.forEach(function (wb) {
      if (wb && wb.isGlobal && ids.indexOf(wb.id) < 0) ids.push(wb.id);
    });
    if (!ids.length) return '';

    var linked = ids.map(function (bookId) {
      var wb = null;
      for (var i = 0; i < books.length; i++) { if (books[i].id === bookId) { wb = books[i]; break; } }
      if (!wb || !Array.isArray(wb.content)) return '';
      var formatted = wb.content
        .filter(function (e) { return e && e.enabled !== false; })
        .map(function (e) {
          return '\n### 条目: ' + (e.comment || '无备注') + '\n**内容:**\n' + e.content;
        }).join('');
      return formatted ? ('\n\n## 世界书: ' + (wb.name || '') + formatted) : '';
    }).filter(Boolean).join('');

    if (!linked) return '';
    return '# --- 世界书 (World Book) ---\n'
      + '# 【最高优先级指令：绝对真理】\n'
      + '# 以下内容是你所在世界的"物理法则"和"基础常识"。\n'
      + '# 无论对方是否提及，你都【必须】时刻主动应用这些设定来指导你的思考和描写。\n'
      + linked
      + '\n# --- 世界书设定结束 ---\n';
  }

  // ---------------------------------------------------------------- 处理聊天
  function personaApi() {
    try {
      if (frame && frame.contentWindow && frame.contentWindow.TarotPersona) {
        return frame.contentWindow.TarotPersona;
      }
    } catch (e) { /* 非同源 */ }
    return null;
  }

  /**
   * 摊主能铺的牌阵清单 —— 从沙盒的 data/spreads.js 现读, 读不到用兜底。
   *
   * ⚠️ 必须给: 不告诉摊主有什么牌阵, 客人问「推荐一个」他就会现编
   *    (月相三问阵 / 命运之轮七宫…), 编出来的名字界面上根本点不到。
   *    清单只有 5 个, 跟 tarot-sandbox/data/spreads.js 保持一致。
   */
  var SPREAD_CATALOG_FALLBACK = [
    { zh: '每日一牌', count: 1, bestFor: '日常指引、简明问题、聚焦单一事项' },
    { zh: '时间之流', count: 3, bestFor: '事情走向、时间线问题、简洁的整体脉络' },
    { zh: '双子连桥', count: 5, bestFor: '感情、亲密关系、合作与重要的人际连结' },
    { zh: '马蹄铁阵', count: 7, bestFor: '事业、财务、学业等现实议题的全面透视' },
    { zh: '凯尔特十字', count: 10, bestFor: '重大抉择、复杂处境、值得郑重对待的问题' }
  ];

  function spreadCatalog() {
    try {
      var sp = frame && frame.contentWindow && frame.contentWindow.TarotSpreads;
      var list = sp && sp.SPREADS;
      if (Array.isArray(list) && list.length) {
        return list.map(function (s) {
          return { zh: s.zh, count: s.count, bestFor: s.bestFor };
        });
      }
    } catch (e) { /* 非同源 / 还没加载完 */ }
    return SPREAD_CATALOG_FALLBACK;
  }

  async function handleChat(d) {
    var reqId = d.requestId;
    var target = (d.target === 'companion') ? 'companion' : 'reader';
    var text = String(d.text || '').trim();
    if (!reqId) return;

    var chat = activeChat();
    if (!chat) {
      postToFrame({ type: 'tarot:chatError', requestId: reqId, error: '没有选中聊天角色' });
      return;
    }
    if (!text) {
      postToFrame({ type: 'tarot:chatError', requestId: reqId, error: '没听清你说什么' });
      return;
    }

    var myNick = (chat.settings && chat.settings.myNickname) || '我';
    var companionName = chat.name || chat.originalName || '同伴';

    // 你说的话 → 主聊天 (带 via 标记, 下次能从 50 条上文里捞回来)
    await writeChatMessage(chat, 'user', text, {
      senderName: myNick,
      via: 'tarot'
    });

    var history = await buildTarotHistory(chat);

    try {
      var replyText = '';
      if (target === 'reader') {
        // ---- 塔罗师: 自己的人设 + 自己的 API ----
        var PA = personaApi();
        var sys = (PA && typeof PA.buildChatSystem === 'function')
          ? PA.buildChatSystem({
              readerName: READER_NAME,
              companionName: companionName,
              userName: myNick,
              spreads: spreadCatalog(),
              readingState: {
                question: TarotRoomState.question,
                spreadZh: TarotRoomState.spread ? TarotRoomState.spread.zh : '',
                cardCount: TarotRoomState.cards.length,
                hasReading: !!TarotRoomState.reading
              }
            })
          : ('你是「' + READER_NAME + '」，占卜屋的摊主。像人一样聊天。\n' +
             '你桌上能铺的牌阵只有这几个：' + spreadCatalog().map(function (s) {
               return s.zh + '（' + s.count + ' 张）';
             }).join('、') + '。\n' +
             '客人请你推荐牌阵时只能从这几个里挑，报出跟上面一字不差的名字，别自己造；' +
             '他要是听不懂，就直接给名字，别卖关子。');

        var cfg = await getReaderApiConfig();
        replyText = await streamReply(cfg, sys, buildTranscript(history, '现在轮到「' + READER_NAME + '」说话。'), reqId, 'reader');

        await writeTarotSay(chat, replyText, READER_NAME);
        // Ilvis 自己说话 → 也用他自己的音色念 (只念开头, 全文太长手机上听着闹)
        var readerLine = voiceSnippet(replyText, 120);
        if (readerLine) speakText(readerLine, chat);

      } else {
        // ---- 同伴: 主聊天全套上下文 + 占卜屋 50 条 ----
        var sys2 = await buildCompanionSystem(chat);
        var cfg2 = await getApiConfig();
        replyText = await streamReply(cfg2, sys2, buildTranscript(history, '现在轮到你（' + companionName + '）说话。'), reqId, 'companion');

        await writeTarotSay(chat, replyText, companionName);
      }

      if (!replyText || !replyText.trim()) {
        throw new Error('对方没回上话');
      }
      postToFrame({
        type: 'tarot:chatDone', requestId: reqId,
        target: target, text: replyText
      });
    } catch (e) {
      console.warn('[占卜屋] 聊天失败:', e);
      postToFrame({
        type: 'tarot:chatError', requestId: reqId,
        error: (e && e.message) || String(e)
      });
    }
  }

  // ---------------------------------------------------------------- 消息处理
  async function handleAsk(d) {
    var chat = activeChat();
    if (!chat) return;

    TarotRoomState.chatId = chat.id;
    TarotRoomState.question = String(d.question || '');
    TarotRoomState.spread = d.spread || null;
    TarotRoomState.cards = Array.isArray(d.cards) ? d.cards : [];
    TarotRoomState.reading = '';
    TarotRoomState.updatedAt = Date.now();

    // 用户的问题 → 主聊天框 (占卜内容全部落主聊天, 不另起历史)
    // senderName 必须给: 群聊 prompt 用 getDisplayNameInGroup(chat, senderName) 拼历史,
    //   不给就会退回 chat.name —— 看起来像是聊天角色问的。
    await writeChatMessage(chat, 'user', TarotRoomState.question, {
      senderName: (chat.settings && chat.settings.myNickname) || '我'
    });
  }

  async function handleRequest(d) {
    var chat = activeChat();
    if (!chat) {
      postToFrame({ type: 'tarot:result', id: d.id, error: '没有选中聊天角色' });
      return;
    }
    var payload = d.payload || {};

    if (d.kind === 'reading') {
      try {
        var messages = buildReadingMessages(payload);
        var got = await getReading(messages, payload);
        var text = got.text;
        if (!text) throw new Error('模型没有返回内容');
        TarotRoomState.reading = text;
        TarotRoomState.updatedAt = Date.now();

        // 摊主本人的解读 → 主聊天框 (摊主是占卜屋的塔罗师, 不是聊天角色)
        // ⚠️ 走 writeTarotSay → role='system' + type='tarot_say' + 名字前缀,
        //    否则这条在主聊天里看着就是"聊天角色说的", AI 上下文里也会被当成
        //    它自己说的话 (于是它以为占卜是自己做的)。
        await writeTarotSay(chat, plainFromMarkdown(text), READER_NAME);

        // 语音: 念【同一副声音】的开场总述 (不是全文 —— 全文太长, 手机上听着闹)
        var opening = readingOpening(text);
        if (opening) speakText(opening, chat);

        postToFrame({
          type: 'tarot:result', id: d.id, kind: 'reading', text: text,
          check: got.check || null, repaired: !!got.repaired
        });
      } catch (e) {
        console.warn('[占卜屋] 解读失败:', e);
        postToFrame({ type: 'tarot:result', id: d.id, error: (e && e.message) || String(e) });
      }
      return;
    }

    postToFrame({ type: 'tarot:result', id: d.id, error: '未知的请求类型：' + d.kind });
  }

  // ---------------------------------------------------------------- 事件
  global.addEventListener('message', function (e) {
    if (!frame || !frame.contentWindow) return;
    if (e.source !== frame.contentWindow) return;
    var d = e.data || {};

    if (d.type === 'tarot:ready') {
      ready = true;
      pushContext();
    } else if (d.type === 'tarot:close') {
      closeTarotRoom();
    } else if (d.type === 'tarot:ask') {
      handleAsk(d);
    } else if (d.type === 'tarot:request') {
      handleRequest(d);
    } else if (d.type === 'tarot:chat') {
      handleChat(d);
    } else if (d.type === 'tarot:unlockAudio') {
      // 房间里第一次点按 (真手势) → 补一次解锁
      unlockReaderAudio();
    } else if (d.type === 'tarot:voicePlay') {
      // 「🔊 点一下听」被点了 → 播那条被拦下的话
      playPendingReaderVoice();
    } else if (d.type === 'tarot:apiPresets') {
      // 沙盒要预设列表 —— 只给 id/name/模型, 不给 key
      (async function () {
        var presets = await listApiPresets();
        postToFrame({
          type: 'tarot:apiConfig',
          presets: presets,
          saved: readTarotApiConfig() || { presetId: '', model: '' }
        });
      })();
    } else if (d.type === 'tarot:apiSave') {
      // 保存 / 清掉占卜师自己的接口
      writeTarotApiConfig(d.presetId ? { presetId: d.presetId, model: d.model || '' } : null);
      postToFrame({
        type: 'tarot:apiSaved',
        presetId: d.presetId || '',
        model: d.model || ''
      });
    }
  });

  // 首页图标 / 聊天快捷键的 inline onclick 直接调这两个名字
  global.openTarotRoom = openTarotRoom;
  global.closeTarotRoom = closeTarotRoom;

  // 切换聊天角色时，把新角色的名字/头像推给沙盒 (用户没关窗时切角色)
  global.TarotRoomHost = {
    open: openTarotRoom,
    close: closeTarotRoom,
    postToFrame: postToFrame,
    isReady: function () { return ready; },
    refreshContext: pushContext,
    state: TarotRoomState,
    // 语音这两个单独暴露: 一是给测试用 (苹果浏览器的播放限制只能靠跑一遍验),
    // 二是沙盒要在【手势回调里同步】调它们 —— 走 postMessage 的话 play() 会落在
    // 另一个任务里, 已经不算手势了, iOS 照样拒。
    speak: speakText,
    unlockAudio: unlockReaderAudio,
    playPendingVoice: playPendingReaderVoice
  };
})(window);