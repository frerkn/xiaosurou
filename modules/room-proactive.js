// ============================================================
// modules/room-proactive.js
// 花园小屋 · AI 自主生活巡视 (2026-12-07)
//
// 【用户原话】
//   「我希望PWA活着的时候AI能自己在里面生活,所以想做一个轮询,
//    330反正有轮询现成的,用户不在小屋里的时候,AI每10分钟轮询一次,
//    自主决定在屋里做什么」
//
// 【跟现有巡视的关系】
//   骨架照 modules/in-app-proactive-patrol.js (应用内主动消息巡视):
//     setInterval → 问 LLM 要干什么 → 执行
//   区别: 它决定的是「要不要发消息」, 这里决定的是「在屋里做什么」。
//
// 【两种场景】
//   ① 用户在小屋里  → AI 自主行动, 说的话冒在头顶气泡里 (用户直接看见)
//   ② 用户不在小屋里 → AI 自主行动, 说的话写进 330 聊天历史
//      (用户下次回 330 能看见「你不在的时候我去阳台站了会儿」)
//
// 【前提】
//   - 用户得先开过一次花园小屋 (hasUsedGardenRoom), 否则不懒加载一个
//     白跑的 Phaser 耗电。
//   - PWA 被 iOS 强杀 → setInterval 就停 → AI 停止生活。
//     这跟现有巡视是同一个命 (in-app-proactive-patrol.js 注释里也写了)。
// ============================================================

(function () {
  'use strict';

  const DEFAULT_INTERVAL_MIN = 10;   // 用户要的「每 10 分钟」
  const DEFAULT_MIN_IDLE_MIN = 3;
  const DEFAULT_SLEEP_START_HOUR = 23;
  const DEFAULT_SLEEP_END_HOUR = 8;

  let intervalId = null;
  let running = false;
  let lastActionAt = 0;

  // ---------------------------------------------------------------- 配置

  function getConfig() {
    const settings = (window.state && window.state.globalSettings) || {};
    return {
      enabled: settings.gardenRoomAutonomyEnabled !== false,
      intervalMin: (typeof settings.gardenRoomAutonomyIntervalMin === 'number' && settings.gardenRoomAutonomyIntervalMin > 0)
        ? settings.gardenRoomAutonomyIntervalMin
        : DEFAULT_INTERVAL_MIN,
      minIdleMin: (typeof settings.gardenRoomAutonomyMinIdleMin === 'number' && settings.gardenRoomAutonomyMinIdleMin >= 0)
        ? settings.gardenRoomAutonomyMinIdleMin
        : DEFAULT_MIN_IDLE_MIN,
    };
  }

  function isSleepTime() {
    const settings = (window.state && window.state.globalSettings) || {};
    if (settings.inAppProactiveSleepEnabled === false) return false;
    const start = (typeof settings.inAppProactiveSleepStartHour === 'number'
      && settings.inAppProactiveSleepStartHour >= 0 && settings.inAppProactiveSleepStartHour <= 23)
      ? settings.inAppProactiveSleepStartHour : DEFAULT_SLEEP_START_HOUR;
    const end = (typeof settings.inAppProactiveSleepEndHour === 'number'
      && settings.inAppProactiveSleepEndHour >= 0 && settings.inAppProactiveSleepEndHour <= 23)
      ? settings.inAppProactiveSleepEndHour : DEFAULT_SLEEP_END_HOUR;
    const hour = new Date().getHours();
    if (start === end) return false;
    if (start < end) return hour >= start && hour < end;
    return hour >= start || hour < end;
  }

  function currentChat() {
    const state = window.state;
    if (!state || !state.chats || !state.activeChatId) return null;
    return state.chats[state.activeChatId] || null;
  }

  // ---------------------------------------------------------------- 解析

  /**
   * 把 LLM 的输出拆成「一句话」+「几个动作」。
   *
   * 期待它输出 330 那种数组:
   *   [{"type":"text","content":"我坐这儿歇会儿。"},
   *    {"type":"room_action","action":"use","furniture_id":"sofa","interaction":"sit"}]
   * 退化时按纯文本抠 (容错跟宠物屋一个思路)。
   */
  function parseAutonomy(raw) {
    const out = { text: '', actions: [] };
    let cleaned = String(raw == null ? '' : raw).trim();
    if (!cleaned) return out;

    cleaned = cleaned
      .replace(/^\s*```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .trim();

    let arr = null;
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) arr = parsed;
    } catch (e) { /* 下面再兜 */ }
    if (!arr) {
      const m = cleaned.match(/\[[\s\S]*\]/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          if (Array.isArray(parsed)) arr = parsed;
        } catch (e) { /* noop */ }
      }
    }

    const directive = window.RoomActionDirective;
    if (arr) {
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        if (item.type === 'text' || item.type === 'voice_message') {
          out.text += (out.text ? '\n' : '') + String(item.content || '');
        } else if (item.type === 'room_action' || item.action) {
          let one = null;
          if (directive && typeof directive.parseFragment === 'function') {
            try { one = directive.parseFragment(JSON.stringify(item)); } catch (e) { one = null; }
          }
          if (one) out.actions.push(one);
        }
      }
    }

    if (!arr) {
      // 纯文本 → 抠指令 (模型偶尔不按 JSON 写)
      if (directive && typeof directive.extract === 'function') {
        const r = directive.extract(cleaned);
        out.actions = r.actions || [];
        out.text = r.text || '';
      } else {
        out.text = cleaned;
      }
    }

    out.text = String(out.text || '').trim();
    return out;
  }

  // ---------------------------------------------------------------- 调 LLM

  async function askLLM(chat) {
    if (typeof window.buildProactiveContext !== 'function') {
      throw new Error('buildProactiveContext 不可用 (ai-group.js 可能没加载)');
    }

    // 先刷新一次小屋现状, 让 AI 知道现在屋里有啥、自己站在哪
    let scene = '';
    try {
      if (typeof window.gardenRoomRefreshContext === 'function') {
        await window.gardenRoomRefreshContext();
      }
      if (typeof window.gardenRoomContext === 'function') {
        scene = window.gardenRoomContext() || '';
      }
    } catch (e) { /* ignore */ }

    const ctx = await window.buildProactiveContext(chat, { queryText: '花园小屋自主生活' });

    const prompt = `【系统提示：花园小屋自主生活】

你现在不在跟用户说话 —— 你在自己住的小屋里过日子。
用户${window.isGardenRoomVisible && window.isGardenRoomVisible() ? '就在你旁边看着' : '这会儿不在家'}。

${scene}

请决定你接下来【一个】动作, 并且想一句你会说的话 (可以不说)。

只输出严格 JSON 数组, 格式跟平时回复一样:
[{"type":"text","content":"你这一刻会说的那句话"},{"type":"room_action","action":"move|use|enter|say|stop", ...}]

要求:
- 动作只能有一个, 别贪心。
- \`use\` 的 furniture_id / interaction 必须是上面「这屋里有这些可以用的东西」里列出来的。
- 台词要短, 像自言自语, 别写汇报。
- 你只是在自己过日子, 所以有可能这一轮就只是走两步或坐下, 什么都不说也行。`;

    const messages = [
      { role: 'system', content: ctx.systemPrompt },
      ...(ctx.history || []).map(m => ({ role: m.role, content: String(m.content) })),
      { role: 'user', content: prompt }
    ];

    const isGemini = String(ctx.proxyUrl || '').includes('generativelanguage.googleapis.com');
    const useMainApiProxy = !isGemini
      && typeof window.fetchViaOpenAICompatibleProxy === 'function'
      && typeof window.isMainApiProxyEnabled === 'function'
      && window.isMainApiProxyEnabled();
    const chatCompletionsUrl = `${String(ctx.proxyUrl).replace(/\/+$/, '')}/chat/completions`;

    const payload = { model: ctx.model, messages, temperature: 0.9 };

    let response;
    if (isGemini) {
      const toGeminiFn = window.toGeminiRequestData;
      if (typeof toGeminiFn === 'function') {
        const geminiConfig = toGeminiFn(ctx.model, ctx.apiKey, ctx.systemPrompt, messages.slice(1));
        response = await fetch(geminiConfig.url, geminiConfig.data);
      } else {
        response = await fetch(`${ctx.proxyUrl.replace(/\/+$/, '')}/v1beta/models/${ctx.model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: messages.slice(1) })
        });
      }
    } else if (useMainApiProxy) {
      response = await window.fetchViaOpenAICompatibleProxy({
        baseUrl: ctx.proxyUrl,
        targetPath: '/chat/completions',
        apiKey: ctx.apiKey,
        payload,
        method: 'POST'
      });
    } else {
      response = await fetch(chatCompletionsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${ctx.apiKey}` },
        body: JSON.stringify(payload)
      });
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`LLM 调用失败: ${response.status} ${errText.substring(0, 200)}`);
    }

    const data = await response.json();
    let rawContent;
    if (isGemini) {
      const parts = data?.candidates?.[0]?.content?.parts || [];
      rawContent = parts
        .filter(part => !part.thought)
        .map(part => part.text || '')
        .join('');
    } else {
      rawContent = data.choices?.[0]?.message?.content;
    }
    return String(rawContent || '');
  }

  // ---------------------------------------------------------------- 落历史

  async function persistAutonomyMessage(chat, message) {
    if (!chat) return;
    if (!chat.history) chat.history = [];
    chat.history.push({
      role: 'assistant',
      content: message,
      timestamp: Date.now(),
      proactive: true,
      source: 'room-proactive'
    });
    try {
      if (window.db && window.db.chats && window.db.chats.put) await window.db.chats.put(chat);
    } catch (e) {
      console.warn('[花园小屋] 自主消息持久化失败:', e.message);
    }
    try {
      if (window.state && window.state.activeChatId === chat.id
        && typeof window.renderChatInterface === 'function') {
        window.renderChatInterface(chat.id);
      }
    } catch (e) { /* noop */ }
  }

  // ---------------------------------------------------------------- 单次巡视

  /**
   * 跑一次自主生活。
   * @param {{force?:boolean}} options force=true 时跳过 idle 检查 (手动触发/启动首跑)
   */
  async function runTick(options = {}) {
    if (running) return null;
    running = true;
    try {
      const config = getConfig();
      if (!config.enabled) {
        console.log('[花园小屋] 自主生活已关闭, 跳过');
        return null;
      }
      if (isSleepTime()) {
        console.log('[花园小屋] 睡眠时间, 跳过');
        return null;
      }
      if (!options.force) {
        const idleMin = (Date.now() - lastActionAt) / 60000;
        if (lastActionAt && idleMin < config.minIdleMin) {
          console.log(`[花园小屋] 距上次自主行动 ${idleMin.toFixed(1)} 分钟 < ${config.minIdleMin}, 跳过`);
          return null;
        }
      }

      // 小屋从没被打开过 → 不懒加载一个白跑的 Phaser
      if (!window.hasUsedGardenRoom || !window.hasUsedGardenRoom()) {
        console.log('[花园小屋] 用户还没开过小屋, 不做自主生活');
        return null;
      }
      if (!window.ensureGardenRoom || !window.ensureGardenRoom()) {
        console.log('[花园小屋] 小屋还没就绪, 跳过');
        return null;
      }
      if (!window.isGardenRoomReady || !window.isGardenRoomReady()) {
        console.log('[花园小屋] 小屋还没 ready, 跳过');
        return null;
      }

      const chat = currentChat();
      if (!chat) {
        console.log('[花园小屋] 没有当前会话, 跳过');
        return null;
      }

      const raw = await askLLM(chat);
      const parsed = parseAutonomy(raw);
      if (!parsed.actions.length && !parsed.text) {
        console.log('[花园小屋] AI 这一轮什么都没说也没做');
        return null;
      }

      // 执行动作 (指令由宿主转给小屋)
      let results = [];
      if (parsed.actions.length && typeof window.gardenRoomRunActions === 'function') {
        results = await window.gardenRoomRunActions(parsed.actions);
      }

      // 用户在小屋里 → 台词冒气泡 (applyEmbeddedRoomActions 没参与, 这里自己来)
      const visible = !!(window.isGardenRoomVisible && window.isGardenRoomVisible());
      if (parsed.text) {
        if (visible && typeof window.gardenRoomSay === 'function') {
          await window.gardenRoomSay(parsed.text);
        } else {
          await persistAutonomyMessage(chat, parsed.text);
        }
      }

      lastActionAt = Date.now();
      console.log(`[花园小屋] ✅ 自主行动: ${parsed.actions.map(a => a.action).join(',') || '(只是说话)'}`
        + ` / 台词: ${parsed.text ? '「' + parsed.text.substring(0, 30) + '」' : '(无)'}`
        + ` / 用户${visible ? '在小屋里' : '不在小屋里'}`);
      return { actions: parsed.actions, text: parsed.text, results: results, visible: visible };
    } catch (e) {
      console.error('[花园小屋] 自主生活失败:', e.message);
      return null;
    } finally {
      running = false;
    }
  }

  // ---------------------------------------------------------------- 启停

  function start() {
    if (intervalId) return;
    const config = getConfig();
    if (!config.enabled) {
      console.log('[花园小屋] 自主生活未启用, 不启动');
      return;
    }
    const intervalMs = config.intervalMin * 60 * 1000;
    intervalId = setInterval(() => { runTick(); }, intervalMs);
    console.log(`[花园小屋] ✅ 自主生活启动, 间隔 ${config.intervalMin} 分钟`);
    console.log('[花园小屋] 注: PWA 被系统杀掉 setInterval 就停 —— 跟现有主动消息巡视同一个命');
  }

  function stop() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    console.log('[花园小屋] 自主生活停止');
  }

  // ---------------------------------------------------------------- 对外接口

  window.RoomProactive = {
    start: start,
    stop: stop,
    tick: runTick,
    isRunning: () => !!intervalId,
    parseAutonomy: parseAutonomy,
  };

  // 页面加载后自动启动
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(start, 5000); });
  } else {
    setTimeout(start, 5000);
  }

  console.log('[花园小屋] ✅ 模块加载完成');
})();
