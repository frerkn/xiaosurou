/* ============================================================================
 * room-fridge.js — 花园小屋 · 冰箱面板 (2026-12-18)
 * ============================================================================
 *
 * 【干什么】
 *   客厅里的冰箱 (home-fridge-1, 种子 initial-state.json 里写了 openPanel:"fridge")
 *   点一下 → 弹这个面板:
 *     · 库存清单: 收上来的菜 / 摘的花 / 钓的鱼, 按类别分区, 带数量
 *     · 现在能做的菜: 拿库存对着菜谱逐条比, 打勾 / 标缺料 (只显示, 不能做 —— 做饭是下一步)
 *
 * 【数据在哪】
 *   库存库 GardenDB 是【330 宿主】的独立 Dexie 库 (modules/garden-store.js)。
 *   小屋跟 330 同源 (room-host.js 里 iframe 的 src 是相对路径, 没有 sandbox 属性),
 *   所以这里直接调 parent.GardenStore —— 不用另存一份, 也不会出现两份不同步。
 *   ⚠️ 小屋单独跑 (room-mcp-kit 独立版, 没有 parent) 时读不到库存,
 *      面板会明说「库存库在 330 里」, 而不是假装是空的。
 *
 * 【为什么纯 DOM】
 *   跟衣柜弹窗一模一样: 房间画面是 Phaser 画布, 面板要滚动 / 点击 → DOM 浮层最省事。
 *   样式在下面的 CSS 字符串里 (注入一个 <style>), 不占 room.css 的缓存版本。
 * ========================================================================== */

(function (global) {
  'use strict';

  var STYLE_ID = 'room-fridge-style';
  var els = null;            // { root, panel, body }
  var loading = false;
  var lastItems = null;      // 最近一次读到的库存 (render 时用)
  // 2026-12-27: 用户选中的那道菜 (菜谱 key)。
  //   用户原话:「用户面板的菜谱, 菜品多的时候可以有很多菜可以选做, 但用户没办法
  //   选一个然后做菜, 因为一是没有点一下就确定哪道菜的按钮, 二是没有做菜按钮,
  //   那些打勾的是自动打勾的, 用户不能选择不能取消」
  //   → 菜谱行改成【点一下选中】(可切换/取消), 再按下面的「做菜」按钮做这一道。
  var selectedDish = null;

  // 类别顺序 + 各自的小图标
  // 2026-12-19 S2a: 加了「肥料」(cat: 'fert')
  // ⚠️ 2026-12-22 S5: 花卉从冰箱里拿掉了 —— 花是【插花材料】, 归客厅茶几上的花瓶管
  //    (room-vase.js)。库存表里还是同一份 (cat:'flower'), 只是不在冰箱这一栏显示。
  var CAT_ORDER = ['veg', 'fruit', 'fish', 'dish', 'arr', 'fert'];
  var CAT_TITLE = {
    veg: '蔬菜', fruit: '水果',
    fish: '鱼', dish: '成品菜', arr: '插花', fert: '肥料',
  };

  // ---------------------------------------------------------------- 小工具

  /** 宿主的库存库 (330 那边的 window.GardenStore) */
  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) {
        w = global.parent;
      }
    } catch (e) { /* 跨域时会抛, 当没有 */ }
    var store = w.GardenStore;
    return (store && typeof store.listInventory === 'function') ? store : null;
  }

  /** 宿主的品种库 (算「能做哪些菜」要用) */
  function hostCatalog() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) {
        w = global.parent;
      }
    } catch (e) { /* ignore */ }
    return w.GardenCatalog || null;
  }

  function svgIcon(kind) {
    if (kind === 'sparkle') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/></svg>';
    }
    if (kind === 'close') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    if (kind === 'veg') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21c-4.6 0-7.5-2.8-7.5-6.5 0-2.3 1.4-4 3.3-4.8.6-2.7 2.3-4.7 4.2-4.7s3.6 2 4.2 4.7c1.9.8 3.3 2.5 3.3 4.8C19.5 18.2 16.6 21 12 21z"/></svg>';
    }
    if (kind === 'fruit') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8c-3.3 0-6 2.6-6 6s2.7 6 6 6 6-2.6 6-6-2.7-6-6-6zm0-7c1.4 0 2.5 1 2.5 2.3S13.4 5.6 12 5.6 9.5 4.6 9.5 3.3 10.6 1 12 1z"/></svg>';
    }
    if (kind === 'flower') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm0-8.5c1.6 0 2.9 1.6 2.9 3.6 0 .7-.2 1.3-.5 1.9l-2.4-.6-2.4.6c-.3-.6-.5-1.2-.5-1.9C9.1 2.6 10.4 1 12 1zm0 22c-1.6 0-2.9-1.6-2.9-3.6 0-.7.2-1.3.5-1.9l2.4.6 2.4-.6c.3.6.5 1.2.5 1.9 0 2-1.3 3.6-2.9 3.6zM1 12c0-1.6 1.6-2.9 3.6-2.9.7 0 1.3.2 1.9.5l-.6 2.4.6 2.4c-.6.3-1.2.5-1.9.5C2.6 14.9 1 13.6 1 12zm22 0c0 1.6-1.6 2.9-3.6 2.9-.7 0-1.3-.2-1.9-.5l.6-2.4-.6-2.4c.6-.3 1.2-.5 1.9-.5 2 0 3.6 1.3 3.6 2.9z"/></svg>';
    }
    if (kind === 'fish') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12c-2.8-3.3-6.1-5-9.5-5-3.1 0-6 1.4-8.5 4.3L1 9.4v5.2l2 1.9c2.5 2.9 5.4 4.3 8.5 4.3 3.4 0 6.7-1.7 9.5-5l-1.7-1.6L21 12zM15.5 13a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6z"/></svg>';
    }
    if (kind === 'dish') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11h18a9 9 0 0 1-18 0zm2 2a7 7 0 0 0 14 0H5zm7 6.5a2.4 2.4 0 0 0 2.3 3H9.7a2.4 2.4 0 0 0 2.3-3z"/></svg>';
    }
    if (kind === 'arr') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.8 3 2.2 4.6 4.2 5.4-1.2 2.4-2.6 4-4.2 5-1.6-1-3-2.6-4.2-5C9.8 6.6 11.2 5 12 2zm-7 8c2.3.2 4.2 1 5.6 2.6-1 2.9-2.3 5.2-4 7-.6-2.7-1.6-5-3-7l1.4-2.6zm14 0l1.4 2.6c-1.4 2-2.4 4.3-3 7-1.7-1.8-3-4.1-4-7 1.4-1.6 3.3-2.4 5.6-2.6zM12 15c1.4 0 2.6.5 3.6 1.5-1 2.9-2.2 5.1-3.6 6.5-1.4-1.4-2.6-3.6-3.6-6.5C9.4 15.5 10.6 15 12 15z"/></svg>';
    }
    if (kind === 'fert') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16v2H4zM7 18c0-5 2-9 5-12 3 3 5 7 5 12H7z"/></svg>';
    }
    return '';
  }

  // ---------------------------------------------------------------- 样式 (跟衣柜同一套粉黄风, 冰箱点缀一点薄荷绿)

  var CSS = [
    '#room-fridge{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-fridge[hidden]{display:none;}',
    '#room-fridge .fr-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 18% 8%,rgba(196,240,226,.55),transparent 52%),radial-gradient(circle at 86% 92%,rgba(255,226,160,.55),transparent 52%),rgba(86,74,72,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    // 2026-12-25: 面板最大高度收到 76% 屏高 (用户:「还有那个冰箱面板也是高了」)。
    //   冰箱有 12 个菜谱 + 肥料 + 说明, 内容撑到 765px / 844px = 90% 屏高, 视觉上"铺满"。
    //   收到 76% (iPhone 14 上约 641px) 之后, 面板上下都留出呼吸空间, 多出来的内容滚动看。
    //   ⚠️ 写三遍是为了兼容: 老 WebView 不认 min()/dvh, 会逐行回退到上一句。
    '#room-fridge .fr-panel{position:relative;width:min(100%,440px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#fffdf7 0%,#eefaf4 46%,#ffe7c4 100%);box-shadow:0 20px 50px rgba(96,104,88,.42),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(150,222,196,.5);overflow:hidden;}',
    '#room-fridge .fr-panel.fr-anim{animation:frPop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes frPop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-fridge .fr-panel::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.45;background-image:radial-gradient(circle at 13px 13px,rgba(158,214,196,.5) 2.4px,transparent 3px),radial-gradient(circle at 36px 36px,rgba(255,200,110,.65) 2.4px,transparent 3px),radial-gradient(circle at 36px 13px,rgba(255,255,255,.95) 1.3px,transparent 2px),radial-gradient(circle at 13px 36px,rgba(255,255,255,.95) 1.3px,transparent 2px);background-size:49px 49px;}',
    '#room-fridge .fr-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#b7e6d6 0%,#ffe1a6 78%,#ffe9cc 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-fridge .fr-head::after{content:"";position:absolute;left:0;right:0;bottom:-8px;height:9px;pointer-events:none;background:radial-gradient(circle at 9px 0,#ffe3b4 6.5px,transparent 7.5px) repeat-x;background-size:19px 9px;opacity:.95;}',
    '#room-fridge .fr-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(70,130,110,.45));}',
    '#room-fridge .fr-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-fridge .fr-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#3f9b86 0%,#e2775a 62%,#d99a3c 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-fridge .fr-title small{font-size:10.5px;font-weight:700;letter-spacing:.14em;margin-left:6px;color:#6fa696;-webkit-text-fill-color:#6fa696;}',
    '#room-fridge .fr-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#8fd9c3,#4fb394);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(60,140,116,.4);cursor:pointer;}',
    '#room-fridge .fr-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-fridge .fr-close:active{transform:scale(.92);}',
    '#room-fridge .fr-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-fridge .fr-sec{margin-bottom:12px;}',
    '#room-fridge .fr-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-fridge .fr-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#e4f7ef);box-shadow:inset 0 0 0 1.5px #b6e6d6,0 1px 3px rgba(80,140,120,.2);}',
    '#room-fridge .fr-ico svg{width:13px;height:13px;fill:#4fae93;}',
    '#room-fridge .fr-sec-name{font-size:13.5px;font-weight:800;color:#4c8b7a;letter-spacing:.04em;}',
    '#room-fridge .fr-sec-count{margin-left:auto;font-size:10.5px;color:#83a79c;}',
    '#room-fridge .fr-list{display:flex;flex-direction:column;gap:6px;}',
    '#room-fridge .fr-row{display:flex;align-items:center;gap:9px;padding:8px 11px;border-radius:14px;background:linear-gradient(180deg,#ffffff 0%,#f3fbf7 100%);box-shadow:0 3px 8px rgba(110,150,136,.16),inset 0 0 0 1.5px #d6efe4;}',
    '#room-fridge .fr-row-name{flex:1 1 auto;min-width:0;font-size:13px;font-weight:700;color:#4a6b60;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-fridge .fr-row-qty{flex:0 0 auto;min-width:38px;text-align:right;font-size:12.5px;font-weight:800;color:#e08a3c;letter-spacing:.02em;}',
    // 2026-12-25 吃菜: 成品菜每行一个「吃」按钮 —— 以前菜只能做不能吃,
    //   一直堆在冰箱里 (用户原话「菜有了, 没法吃啊? 一直躺冰箱里, 迟早撑爆冰箱吧?」)
    '#room-fridge .fr-eat{flex:0 0 auto;margin-left:6px;padding:5px 12px;border:0;border-radius:9px;background:linear-gradient(90deg,#8fd08a,#ffc27a);color:#fff;font-size:11.5px;font-weight:800;font-family:inherit;cursor:pointer;box-shadow:0 2px 6px rgba(200,170,110,.32);}',
    '#room-fridge .fr-eat:active{transform:scale(.94);}',
    '#room-fridge .fr-empty{padding:16px 14px;border-radius:16px;border:2px dashed #bfe6d6;background:linear-gradient(160deg,rgba(255,255,255,.82),rgba(236,251,245,.86));text-align:center;color:#6f9b8d;font-size:12.5px;line-height:1.7;}',
    '#room-fridge .fr-dish{display:flex;align-items:center;gap:9px;padding:7px 11px;border-radius:13px;background:linear-gradient(180deg,#ffffff 0%,#fff8ec 100%);box-shadow:0 3px 8px rgba(180,150,110,.14),inset 0 0 0 1.5px #ffe3c2;}',
    // 2026-12-27: 能做的菜谱行 = 可以点选 (点一下选中, 再按「做菜」)
    '#room-fridge .fr-dish-can{cursor:pointer;font-family:inherit;text-align:left;width:100%;}',
    '#room-fridge .fr-dish-can:active{transform:scale(.985);}',
    '#room-fridge .fr-dish.fr-picked{background:linear-gradient(180deg,#fffdf3 0%,#ffe6b0 100%);box-shadow:0 3px 12px rgba(224,138,60,.3),inset 0 0 0 2.5px #e08a3c;}',
    // 选中圈: 空心 = 没选, 实心 = 选中 (用户要「能选择也能取消」)
    '#room-fridge .fr-pick{flex:0 0 auto;width:16px;height:16px;border-radius:50%;border:2px solid #e2b27a;background:#fff;box-sizing:border-box;}',
    '#room-fridge .fr-dish.fr-picked .fr-pick{border-color:#e08a3c;background:radial-gradient(circle at 50% 50%,#e08a3c 0 46%,#fff 52%);}',
    // 2026-12-27: 「做菜」按钮 —— 用户要「没有做菜按钮」
    '#room-fridge .fr-cook-btn{display:block;width:100%;margin-top:8px;padding:10px;border:0;border-radius:999px;background:linear-gradient(90deg,#7ed0b3,#ffc27a);color:#fff;font-size:13px;font-weight:800;letter-spacing:.06em;font-family:inherit;box-shadow:0 3px 10px rgba(120,180,150,.4),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;}',
    '#room-fridge .fr-cook-btn:active{transform:scale(.97);}',
    '#room-fridge .fr-cook-btn[disabled]{opacity:.42;box-shadow:none;cursor:default;}',
    '#room-fridge .fr-dish-ok{flex:0 0 auto;font-size:12.5px;font-weight:800;color:#3f9b86;}',
    '#room-fridge .fr-dish-no{flex:0 0 auto;font-size:12.5px;font-weight:800;color:#c89a86;}',
    '#room-fridge .fr-dish-name{flex:1 1 auto;min-width:0;font-size:12.5px;font-weight:700;color:#8a6448;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-fridge .fr-dish-no .fr-dish-name{color:#b49c90;font-weight:600;}',
    '#room-fridge .fr-tip{margin:0 4px 10px;font-size:11px;color:#8fb0a6;line-height:1.6;}',
    '#room-fridge .fr-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(150,214,192,.42);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(240,252,246,.86));}',
    '#room-fridge .fr-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#7ba396;}',
    '#room-fridge .fr-foot-ok{flex:0 0 auto;padding:7px 13px;border-radius:999px;border:0;background:linear-gradient(90deg,#7ed0b3,#ffc27a);color:#fff;font-size:12px;font-weight:800;letter-spacing:.03em;box-shadow:0 3px 9px rgba(120,180,150,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-fridge .fr-foot-ok:active{transform:scale(.95);}',
    '@media (max-height:640px){#room-fridge .fr-head{padding-top:11px;padding-bottom:10px;}#room-fridge .fr-body{padding-top:10px;}}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // ---------------------------------------------------------------- DOM

  function ensureDom() {
    if (els) return els;
    ensureStyle();
    var root = document.createElement('div');
    root.id = 'room-fridge';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '冰箱');

    var backdrop = document.createElement('div');
    backdrop.className = 'fr-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'fr-panel';

    var head = document.createElement('div');
    head.className = 'fr-head';
    head.innerHTML =
      '<span class="fr-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="fr-title">小冰箱<small>FRIDGE</small></span>'
      + '<span class="fr-spark" style="width:12px;height:12px;opacity:.8;">' + svgIcon('sparkle') + '</span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fr-close';
    closeBtn.id = 'fr-close-btn';
    closeBtn.setAttribute('aria-label', '关闭冰箱');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'fr-body';

    var foot = document.createElement('div');
    foot.className = 'fr-foot';
    var hint = document.createElement('div');
    hint.className = 'fr-hint';
    hint.textContent = '花园里收上来的菜、钓的鱼都在这儿（花放在客厅茶几的花瓶里）';
    var refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'fr-foot-ok';
    refresh.id = 'fr-refresh-btn';
    refresh.textContent = '刷新';
    refresh.addEventListener('click', function () { load(); });
    foot.appendChild(hint);
    foot.appendChild(refresh);

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    document.body.appendChild(root);
    els = { root: root, panel: panel, body: body };
    return els;
  }

  // ---------------------------------------------------------------- 渲染

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** 按类别分区 */
  function groupItems(items) {
    var map = {};
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      var cat = it.cat || 'other';
      if (!map[cat]) map[cat] = [];
      map[cat].push(it);
    }
    return map;
  }

  /** 库存里有没有这个 key (常备调料 pantry_* 不占库存, 直接算有) */
  function hasItem(items, key) {
    var cat = hostCatalog();
    if (cat && typeof cat.isPantry === 'function' && cat.isPantry(key)) return true;
    for (var i = 0; i < items.length; i += 1) {
      if (items[i].itemKey === key) return (Number(items[i].qty) || 0) > 0;
    }
    return false;
  }

  /**
   * 这道菜现在能不能做。
   * ANY_FISH = 任意一种鱼都行; pantry_* 不查库存。
   */
  function dishStatus(recipe, items) {
    var list = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
    var missing = [];
    for (var i = 0; i < list.length; i += 1) {
      var ing = list[i] || {};
      var key = String(ing.itemKey || '');
      var need = Number(ing.qty) || 0;
      if (key === 'ANY_FISH') {
        var anyFish = items.some(function (it) {
          return String(it.cat || '') === 'fish' && (Number(it.qty) || 0) > 0;
        });
        if (!anyFish) missing.push('鱼');
        continue;
      }
      if (need > 0 && !hasItem(items, key)) {
        var cat = hostCatalog();
        missing.push(cat ? cat.name(key) : key);
      }
    }
    return { ok: missing.length === 0, missing: missing };
  }

  function render(items) {
    ensureDom();
    var body = els.body;
    body.innerHTML = '';
    lastItems = items || [];

    if (!items) {
      body.innerHTML = '<div class="fr-empty">'
        + '库存库没连上。<br>这个冰箱的货记在 330 的库存库 (GardenDB) 里,'
        + '<br>回 330 主界面再打开小屋就能看到了。'
        + '</div>';
      return;
    }
    if (!items.length) {
      body.innerHTML = '<div class="fr-empty">'
        + '冰箱还是空的 🌱<br>去花园种点东西, 熟了收下来就进这里了。'
        + '</div>';
      return;
    }

    // ---- 库存分区 ----
    var groups = groupItems(items);
    CAT_ORDER.forEach(function (cat) {
      var list = groups[cat];
      if (!list || !list.length) return;
      var total = 0;
      list.forEach(function (it) { total += (Number(it.qty) || 0); });

      var sec = document.createElement('div');
      sec.className = 'fr-sec';
      sec.setAttribute('data-cat', cat);

      var head = document.createElement('div');
      head.className = 'fr-sec-head';
      head.innerHTML = '<span class="fr-ico">' + svgIcon(cat) + '</span>'
        + '<span class="fr-sec-name">' + (CAT_TITLE[cat] || cat) + '</span>'
        + '<span class="fr-sec-count">共 ' + total + ' 个</span>';
      sec.appendChild(head);

      var rows = document.createElement('div');
      rows.className = 'fr-list';
      list.forEach(function (it) {
        var row = document.createElement('div');
        row.className = 'fr-row';
        row.setAttribute('data-item', it.itemKey || '');
        var name = document.createElement('span');
        name.className = 'fr-row-name';
        name.textContent = it.name || it.itemKey || '';
        var qty = document.createElement('span');
        qty.className = 'fr-row-qty';
        qty.textContent = '×' + (Number(it.qty) || 0);
        row.appendChild(name);
        row.appendChild(qty);
        // 2026-12-25 吃菜: 成品菜每行一个「吃」按钮。
        //   用户原话「菜有了, 没法吃啊? 一直躺冰箱里, 迟早撑爆冰箱吧?」
        if (cat === 'dish') {
          var eat = document.createElement('button');
          eat.type = 'button';
          eat.className = 'fr-eat';
          eat.textContent = '吃';
          eat.addEventListener('click', function () {
            eatDish(it.itemKey, it.name);
          });
          row.appendChild(eat);
        }
        rows.appendChild(row);
      });
      sec.appendChild(rows);
      body.appendChild(sec);
    });

    // ---- 现在能做的菜 (2026-12-20 S3: 点一下就真做) ----
    var cat = hostCatalog();
    var recipes = (cat && Array.isArray(cat.RECIPES)) ? cat.RECIPES : [];
    if (recipes.length) {
      var sec2 = document.createElement('div');
      sec2.className = 'fr-sec';
      sec2.setAttribute('data-cat', 'dish');

      var head2 = document.createElement('div');
      head2.className = 'fr-sec-head';
      head2.innerHTML = '<span class="fr-ico">' + svgIcon('dish') + '</span>'
        + '<span class="fr-sec-name">现在能做的</span>';
      sec2.appendChild(head2);

      var tip = document.createElement('p');
      tip.className = 'fr-tip';
      tip.textContent = '点一下选一道菜（再点一下取消），然后按下面的「做菜」—— 一次只做这一道，做完想再做再点。';
      sec2.appendChild(tip);

      var rows2 = document.createElement('div');
      rows2.className = 'fr-list';
      recipes.forEach(function (recipe) {
        var st = dishStatus(recipe, items);
        var row = document.createElement('button');
        row.type = 'button';
        row.className = 'fr-dish' + (st.ok ? ' fr-dish-can' : ' fr-dish-cant');
        if (selectedDish === recipe.key) row.className += ' fr-picked';
        row.setAttribute('data-dish', recipe.key);
        // 选中圈 (空心 / 实心) —— 用户要能看见「我选中的是哪道」
        if (st.ok) {
          var pick = document.createElement('span');
          pick.className = 'fr-pick';
          row.appendChild(pick);
        }
        var mark = document.createElement('span');
        mark.className = st.ok ? 'fr-dish-ok' : 'fr-dish-no';
        mark.textContent = st.ok ? '能做' : '缺';
        var name = document.createElement('span');
        name.className = 'fr-dish-name';
        name.textContent = st.ok
          ? (recipe.name || recipe.key)
          : (recipe.name || recipe.key) + '（缺 ' + st.missing.join('、') + '）';
        row.appendChild(mark);
        row.appendChild(name);
        if (st.ok) {
          // 2026-12-27: 点一下 = 选中 / 取消选中, 【不再直接做掉】。
          //   用户原话:「没有点一下就确定哪道菜的按钮, 没有做菜按钮,
          //   那些打勾的是自动打勾的, 用户不能选择不能取消」
          row.addEventListener('click', function () {
            selectedDish = (selectedDish === recipe.key) ? null : recipe.key;
            render(lastItems || []);
          });
        } else {
          row.disabled = true;
        }
        rows2.appendChild(row);
      });
      sec2.appendChild(rows2);

      // 「做菜」按钮 —— 只做选中的那一道
      var cookBtn = document.createElement('button');
      cookBtn.type = 'button';
      cookBtn.className = 'fr-cook-btn';
      var pickedRecipe = recipes.filter(function (r) { return r.key === selectedDish; })[0];
      if (pickedRecipe) {
        cookBtn.textContent = '做菜（' + (pickedRecipe.name || pickedRecipe.key) + '）';
        cookBtn.disabled = false;
        cookBtn.addEventListener('click', function () {
          cookBtn.disabled = true;
          cookDish(selectedDish).then(function (okDone) {
            if (okDone) selectedDish = null;   // 做完清掉选择, 免得连点多做几道
            render(lastItems || []);
          });
        });
      } else {
        cookBtn.textContent = '做菜（先点一道菜）';
        cookBtn.disabled = true;
      }
      sec2.appendChild(cookBtn);
      body.appendChild(sec2);
    }
  }

  /** 做一份菜 → 扣料 + 产出 + 刷新面板 */
  function cookDish(recipeKey) {
    var store = hostStore();
    if (!store || typeof store.cook !== 'function') {
      return Promise.resolve(false);
    }
    return Promise.resolve(store.cook(recipeKey)).then(function (r) {
      if (r && r.ok) {
        showToast('做好了：' + ((r.name) || r.dish));
      } else if (r && r.missing && r.missing.length) {
        showToast('缺 ' + r.missing.join('、') + '，做不了');
      } else if (r && r.reason === 'no_planted') {
        showToast('这道菜得用上自己种的菜');
      } else {
        showToast('没做成');
      }
      return !!(r && r.ok);
    }).catch(function (err) {
      showToast('没做成：' + ((err && err.message) || err));
      return false;
    });
  }

  /**
   * 吃掉一份成品菜 (2026-12-25)。
   *
   * ⚠️ 用户原话:「菜有了, 没法吃啊? 一直躺冰箱里, 迟早撑爆冰箱吧?」
   *   以前冰箱只有「做菜」没有「吃」—— 做出来的菜只进不出, 越堆越多。
   *
   * 注意: GardenStore.addItem(key, -1) 只把数量减到 0, **不删行**
   *   (它是给「扣料」用的, 0 行留着不影响判断)。但冰箱面板会把 0 行也列出来,
   *   吃掉最后一份时必须整行删掉, 否则冰箱里堆一排「清蒸鱼 ×0」。
   */
  function eatDish(itemKey, name) {
    var store = hostStore();
    if (!store || typeof store.addItem !== 'function') {
      showToast('吃不了');
      return;
    }
    Promise.resolve(store.addItem(itemKey, -1)).then(function (left) {
      if ((Number(left) || 0) <= 0 && typeof store.removeItem === 'function') {
        return Promise.resolve(store.removeItem(itemKey));
      }
      return null;
    }).then(function () {
      showToast('吃掉了：' + (name || itemKey));
      if (typeof store.listInventory === 'function') {
        return Promise.resolve(store.listInventory());
      }
      return null;
    }).then(function (items) {
      if (items) render(items);
      else render(lastItems || []);
    }).catch(function (err) {
      showToast('吃不了：' + ((err && err.message) || err));
    });
  }

  var toastTimer = null;
  function showToast(text) {
    ensureDom();
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2200);
  }

  // ---------------------------------------------------------------- 数据

  function load() {
    if (loading) return Promise.resolve();
    loading = true;
    ensureDom();
    els.body.innerHTML = '<div class="fr-empty">正在翻冰箱…</div>';

    var store = hostStore();
    if (!store) {
      loading = false;
      render(null);
      return Promise.resolve();
    }
    return Promise.resolve(store.listInventory()).then(function (list) {
      loading = false;
      render(Array.isArray(list) ? list : []);
    }).catch(function (err) {
      loading = false;
      ensureDom();
      els.body.innerHTML = '<div class="fr-empty">冰箱打不开…<br>'
        + escapeHtml((err && err.message) || err) + '</div>';
    });
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    selectedDish = null;   // 每次打开都从「没选」开始 (上次选的菜可能已经做不了/被吃掉了)
    els.root.hidden = false;
    els.panel.classList.remove('fr-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('fr-anim');
    load();
  }

  function close() {
    if (!els) return;
    els.root.hidden = true;
  }

  function isOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  // ---------------------------------------------------------------- 事件

  global.addEventListener('room:open-panel', function (event) {
    var panel = event && event.detail && event.detail.panel;
    if (panel === 'fridge') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen()) close();
  });

  global.RoomFridge = {
    open: open,
    close: close,
    isOpen: isOpen,
    reload: load,
    render: render,
  };
})(window);
