// ============================================================
// room-sandbox/room/room-chat.js
// 小屋里的聊天面板 (2026-12-08)
//
// 【为什么有这个】
//   用户反馈:「进去完全不知道从何聊起」—— 光有头顶气泡不够, 得有地方打字。
//
// 【消息往哪走】
//   小屋 → parent.postMessage({type:'room:chat', role:'user', text})
//        → 330 宿主 (modules/room-host.js) 收到后【写进主聊天框的同一个会话】
//        → 调 triggerAiResponse() (主聊天框那条完整链路)
//        → 人设 / 预置提示词 / 记忆 / 世界书 / 历史 全都在里面, 跟主聊天框一模一样
//        → AI 的回复回到宿主 → 宿主发 room:chat 给小屋 → 这里渲染到聊天记录
//        → 同时宿主让小屋冒一个头顶气泡 (kind:'say')
//
//   ⚠️ 独立跑这个小屋 (room-mcp-kit/web) 时没有宿主 → 打字会提示"要接在 330 里才能聊"。
//      样式 (room.css 里的 .room-chat-*) 早就写好了, 这次把 UI 和逻辑补上。
// ============================================================

(function () {
  'use strict';

  var els = {
    toggle: null,
    panel: null,
    close: null,
    log: null,
    empty: null,
    state: null,
    input: null,
    send: null,
    session: null
  };

  /** 聊天记录 (只在小屋里存一份, 真正的历史在 330 那边) */
  var messages = [];

  /** 第一次进小屋自动开一次面板 —— 解决"不知道从哪聊起" */
  var SEEN_KEY = 'room-mcp-kit:chat-seen:v1';

  function isEmbedded() {
    try { return window.parent && window.parent !== window; } catch (e) { return false; }
  }

  function postToHost(payload) {
    if (!isEmbedded()) return false;
    try {
      window.parent.postMessage(payload, '*');
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- 渲染

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function render() {
    if (!els.log) return;
    els.log.textContent = '';
    if (!messages.length) {
      if (els.empty) {
        els.empty.style.display = '';
        els.log.appendChild(els.empty);
      }
      return;
    }
    if (els.empty) els.empty.style.display = 'none';

    for (var i = 0; i < messages.length; i++) {
      var msg = messages[i];
      var row = document.createElement('div');
      row.className = 'room-chat-row ' + (msg.role === 'human' ? 'human' : 'ai');

      var bubble = document.createElement('div');
      bubble.className = 'room-chat-bubble';
      bubble.textContent = msg.text;
      row.appendChild(bubble);

      var time = document.createElement('span');
      time.className = 'room-chat-time';
      time.textContent = formatTime(msg.time);
      row.appendChild(time);

      els.log.appendChild(row);
    }
    els.log.scrollTop = els.log.scrollHeight;
  }

  function setState(text) {
    if (els.state) els.state.textContent = text || '';
  }

  function setSession(text) {
    if (els.session) els.session.textContent = text || '屋里没人';
  }

  // ---------------------------------------------------------------- 面板开合

  function openPanel() {
    if (!els.panel) return;
    els.panel.hidden = false;
    if (els.toggle) els.toggle.setAttribute('aria-expanded', 'true');
    try { if (els.input) els.input.focus(); } catch (e) { /* noop */ }
  }

  function closePanel() {
    if (!els.panel) return;
    els.panel.hidden = true;
    if (els.toggle) els.toggle.setAttribute('aria-expanded', 'false');
  }

  function togglePanel() {
    if (!els.panel) return;
    if (els.panel.hidden) openPanel(); else closePanel();
  }

  // ---------------------------------------------------------------- 发送

  function autoGrow() {
    if (!els.input) return;
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 100) + 'px';
  }

  function send() {
    if (!els.input) return;
    var text = els.input.value.trim();
    if (!text) return;

    if (!isEmbedded()) {
      setState('这个小屋要接在 330 里才能聊天。');
      return;
    }

    if (!postToHost({ type: 'room:chat', role: 'user', text: text })) {
      setState('消息没送出去, 再试一次。');
      return;
    }

    messages.push({ role: 'human', text: text, time: Date.now() });
    els.input.value = '';
    autoGrow();
    if (els.send) els.send.disabled = true;
    setState('对方正在输入…');
    render();
  }

  // ---------------------------------------------------------------- 宿主来的消息

  function onHostMessage(event) {
    var data = event.data || {};
    if (data.type === 'room:notice') {
      // 宿主回的话 (出错提示之类) —— 显示在状态行, 顺便把"正在输入"收掉
      if (isEmbedded() && event.source !== window.parent) return;
      setState(String(data.text || ''));
      if (els.send) els.send.disabled = !(els.input && els.input.value.trim());
      return;
    }
    if (data.type !== 'room:chat') return;
    if (isEmbedded() && event.source !== window.parent) return;

    if (data.state) {
      setState(data.state === 'typing' ? '对方正在输入…' : '');
      return;
    }

    if (data.role === 'ai' && typeof data.text === 'string' && data.text.trim()) {
      messages.push({ role: 'ai', text: data.text.trim(), time: Date.now() });
      setState('');
      if (els.send) els.send.disabled = false;
      render();
      return;
    }

    if (data.role === 'user' && typeof data.text === 'string' && data.text.trim()) {
      // 宿主回声 (比如它自己写的用户消息) —— 别重复显示
      return;
    }

    if (typeof data.session === 'string' && data.session) {
      setSession(data.session);
    }
  }

  // ---------------------------------------------------------------- 初始化

  function bind() {
    if (els.toggle && els.toggle.dataset.chatBound === '1') return;
    if (els.toggle) els.toggle.dataset.chatBound = '1';

    if (els.toggle) els.toggle.addEventListener('click', togglePanel);
    if (els.close) els.close.addEventListener('click', closePanel);

    if (els.input) {
      els.input.addEventListener('input', function () {
        autoGrow();
        if (els.send) els.send.disabled = !els.input.value.trim();
      });
      els.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          send();
        }
      });
    }

    if (els.send) els.send.addEventListener('click', send);

    window.addEventListener('message', onHostMessage);
  }

  function init() {
    els.toggle = document.getElementById('room-chat-toggle');
    els.panel = document.getElementById('room-chat-panel');
    els.close = document.getElementById('room-chat-close');
    els.log = document.getElementById('room-chat-log');
    els.empty = document.getElementById('room-chat-empty');
    els.state = document.getElementById('room-chat-state');
    els.input = document.getElementById('room-chat-input');
    els.send = document.getElementById('room-chat-send');
    els.session = document.getElementById('room-chat-session');

    bind();
    render();

    // 第一次进小屋自动开一次 —— 他说过"进去完全不知道从何聊起"
    var seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { seen = false; }
    if (!seen && isEmbedded()) {
      openPanel();
      try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* noop */ }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 给宿主/调试用
  window.RoomChat = {
    open: openPanel,
    close: closePanel,
    send: send,
    getMessages: function () { return messages.slice(); },
  };
})();
