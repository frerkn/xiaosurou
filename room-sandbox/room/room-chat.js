// ============================================================
// room-sandbox/room/room-chat.js
// 小屋里的聊天输入条 (2026-12-08)
//
// 【用户原话】
//   「那个聊天你只需要给我一个窄窄的输入框就行了啊？
//     打好发出的字从女娃的头顶冒出来，昨天不是让你把头顶气泡都做好了吗。
//     男娃的话也从男娃头顶显示，不要那个多余的面板」
//
// 【现在是什么样】
//   - 那个浮层面板删了, 只留一条窄窄的输入条。
//   - 说的话不再显示成消息列表 —— 直接冒成【头顶气泡】:
//       · 你打的字 → 从【你自己】(owner) 头顶冒
//       · AI 的话  → 从【AI】(companion) 头顶冒
//     (气泡是 Phaser 里画的, 昨天就做好的那套: 粉白相间 + 尾巴 + 深灰字)
//
// 【消息往哪走】
//   小屋 → parent.postMessage({type:'room:chat', role:'user', text})
//        → 330 宿主 (modules/room-host.js) 收到后:
//            ① 从 owner 头顶冒一个气泡 (你自己说的话)
//            ② 写进【330 主聊天框的同一个会话】→ 调 triggerAiResponse()
//               (主聊天框那条完整链路: 人设/预置提示词/记忆/世界书/历史 一个不缺)
//            ③ AI 的回复 → 从 companion 头顶冒气泡
//
//   ⚠️ 独立跑这个小屋 (room-mcp-kit/web) 时没有宿主 → 打字会提示"要接在 330 里才能聊"。
// ============================================================

(function () {
  'use strict';

  var els = {
    form: null,
    input: null,
    send: null
  };

  var DEFAULT_PLACEHOLDER = '跟他说点什么…';
  var TYPING_PLACEHOLDER = '对方正在输入…';

  function isEmbedded() {
    try { return window.parent && window.parent !== window; } catch (e) { return false; }
  }

  /** 宠物的名字 (角色包 roles.pet.displayName) —— @ 后面要写的就是它。 */
  function petName() {
    try {
      var runtime = window.ROOM_MCP_KIT_RUNTIME;
      var role = runtime && runtime.characterPack && runtime.characterPack.roles
        && runtime.characterPack.roles.pet;
      var name = role && role.displayName;
      if (name) return String(name);
    } catch (e) { /* ignore */ }
    return '宠物';
  }

  /**
   * 把输入框填好并聚焦 (点宠物时用)。
   *
   * 2026-12-12 用户原话: 「点它一下弹个跟渺渺聊，输入框就自动加一个@渺渺
   *   （自动替换别的用户宠物名）然后再打字就是给渺渺的」
   * → 名字不写死, 取角色包里宠物那个 displayName。
   * → 光标放在 @名字 后面, 用户直接接着打。
   */
  function prefill(text) {
    if (!els.input) return;
    els.input.value = String(text || '');
    els.input.dispatchEvent(new Event('input', { bubbles: true }));
    try {
      els.input.focus();
      var end = els.input.value.length;
      els.input.setSelectionRange(end, end);
    } catch (e) { /* ignore */ }
    syncSendState();
  }

  /** 点渺渺 → 输入框自动带 @渺渺。 */
  function prefillPetMention() {
    prefill('@' + petName() + ' ');
    setPlaceholder('跟' + petName() + '说点什么…');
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

  // ---------------------------------------------------------------- 输入条

  function setPlaceholder(text) {
    if (els.input) els.input.placeholder = text || DEFAULT_PLACEHOLDER;
  }

  function syncSendState() {
    if (!els.send) return;
    els.send.disabled = !(els.input && els.input.value.trim());
  }

  function send() {
    if (!els.input) return;
    var text = els.input.value.trim();
    if (!text) return;

    if (!isEmbedded()) {
      setPlaceholder('这个小屋要接在 330 里才能聊天。');
      return;
    }

    if (!postToHost({ type: 'room:chat', role: 'user', text: text })) {
      setPlaceholder('消息没送出去, 再试一次。');
      return;
    }

    // 清空输入条 —— 话已经冒成气泡了 (宿主那边会替你画)。
    els.input.value = '';
    syncSendState();
    setPlaceholder(TYPING_PLACEHOLDER);
  }

  // ---------------------------------------------------------------- 宿主来的消息

  function onHostMessage(event) {
    var data = event.data || {};
    if (isEmbedded() && event.source !== window.parent) return;

    if (data.type === 'room:notice') {
      // 宿主回的话 (出错提示之类) —— 借输入框的 placeholder 顶一下, 不加别的 UI
      setPlaceholder(String(data.text || ''));
      return;
    }
    if (data.type !== 'room:chat') return;

    if (data.state) {
      setPlaceholder(data.state === 'typing' ? TYPING_PLACEHOLDER : DEFAULT_PLACEHOLDER);
      return;
    }
    if (data.role === 'ai' && typeof data.text === 'string' && data.text.trim()) {
      // AI 的话已经冒成 companion 头顶的气泡了, 这里不用再显示一遍
      setPlaceholder(DEFAULT_PLACEHOLDER);
    }
  }

  // ---------------------------------------------------------------- 初始化

  function bind() {
    if (els.form && els.form.dataset.chatBound === '1') return;
    if (els.form) els.form.dataset.chatBound = '1';

    if (els.form) {
      els.form.addEventListener('submit', function (e) {
        e.preventDefault();
        send();
      });
    }

    if (els.input) {
      els.input.addEventListener('input', function () {
        syncSendState();
      });
      els.input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          send();
        }
      });
    }

    window.addEventListener('message', onHostMessage);
    // 2026-12-12: 点渺渺 -> 输入框自动带 @渺渺
    window.addEventListener('room:pet-tap', prefillPetMention);
  }

  function init() {
    els.form = document.getElementById('room-chat-form');
    els.input = document.getElementById('room-chat-input');
    els.send = document.getElementById('room-chat-send');

    bind();
    syncSendState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 给宿主/调试用
  window.RoomChat = {
    send: send,
    prefill: prefill,
    prefillPetMention: prefillPetMention,
    petName: petName,
    focus: function () { try { if (els.input) els.input.focus(); } catch (e) { /* noop */ } }
  };
})();
