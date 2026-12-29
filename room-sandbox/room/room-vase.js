/* ============================================================
 * room-vase.js — 花园小屋 · 花瓶 / 插花 (2026-12-22)
 * ------------------------------------------------------------
 * 用户原话:
 *   「花应该收进那个准备插花的花瓶？点那个花瓶看可用于插花的花」
 *   「勾选有库存的品种，再点插花」
 *   「每次由生图接口现生成一束花，包装好了的那种，直接抠图或者
 *     生成透明背景图，插到花瓶里」
 *   「AI 插了花，还可以弹出一个卡片弹窗给用户，上面写某某（AI名）
 *     送你一束他自己插的花」
 *
 * 数据:
 *   · 花材库存 = GardenDB.inventory 里 cat === 'flower' 的那些（收获的花本来就进这儿）
 *   · 插花成品 = GardenDB.arrangements（表早就在，这次正式启用），blob 直接进库
 *   · 花瓶本体 = home-vase-1（客厅茶几上，种子里 openPanel:"vase"）
 *
 * 渲染:
 *   · 花束是生图接口现生成的，磁盘上没有文件 → 不能进 furniture-manifest，
 *     由 RoomScene.setVaseBouquetImage() 用 createCanvas 造纹理换到 bouquet 层。
 *   · 花瓶被拖动时花束跟着走（同一个家具的图层）。
 *
 * 面板:
 *   · 样式照冰箱（room-fridge.js）那一套粉黄/薄荷渐变，换成花香色。
 *   · 生图走 parent.PetImage.generateSingle（跟宠物换装同一条通道）。
 * ============================================================ */
(function (global) {
  'use strict';

  var VASE_ID = 'home-vase-1';
  var STYLE_ID = 'room-vase-style';
  var els = null;
  var selected = {};          // itemKey -> true
  var busy = false;
  var restored = false;
  var restoreTries = 0;      // 读了几次「没有花束」—— 刷新后 IndexedDB 还没开好时会先返回空
  var restoreTimer = null;
  var toastTimer = null;
  var lastItems = [];
  var lastArrangement = null;

  // 花材英文名（写进生图提示词，模型认英文名更准）
  var EN = {
    flower_daisy: 'daisy',
    flower_rose_gold: 'golden celebration rose',
    flower_freesia: 'freesia',
    flower_rose_juliet: 'Juliet rose',
    flower_lisianthus: 'lisianthus',
    flower_ranunculus: 'ranunculus',
    flower_rose_crimson: 'red dragon sand gem rose',
    flower_gerbera: 'gerbera daisy',
    flower_sunflower: 'sunflower',
    flower_delphinium: 'delphinium',
    flower_rose_juicy: 'juicy balcony rose',
    flower_rose_blue: 'blue storm rose',
    flower_dusty_miller: 'dusty miller (silvery foliage)',
    flower_hydrangea: 'hydrangea',
    flower_eucalyptus: 'eucalyptus leaves',
    flower_rose_elpaso: 'El Paso rose',
    flower_tulip: 'tulip',
    flower_lavender: 'lavender',
    flower_gypsophila: 'gypsophila (baby breath)',
    flower_peony: 'peony',
    // 碗莲 (2026-12-23 鱼池可以种了, 摘下来的花能插花)
    flower_lotus_jiangyun: 'deep pink double lotus',
    flower_lotus_jinfeng: 'pale yellow lotus',
    flower_lotus_qinhuai: 'pink and white bicolor lotus',
    flower_lotus_shuimo: 'white lotus with pink edges',
    flower_lotus_renmian: 'pink and white single lotus',
    flower_lotus_guyuan: 'bright pink double lotus'
  };

  // ---------------------------------------------------------------- 宿主

  /** 库存库（330 那边的 window.GardenStore；沙盒独立跑时用自己页面上的那份） */
  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) w = global.parent;
    } catch (e) { /* 跨域 */ }
    var store = w.GardenStore;
    return (store && typeof store.listInventory === 'function') ? store : null;
  }

  function hostCatalog() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) w = global.parent;
    } catch (e) { /* ignore */ }
    return w.GardenCatalog || null;
  }

  function hostPetImage() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.PetImage) w = global.parent;
    } catch (e) { /* ignore */ }
    return w.PetImage || null;
  }

  function hostScene() {
    return global.__roomScene || (global.parent && global.parent.__roomScene) || null;
  }

  /** 花瓶旁边站着的那位（AI）叫什么 —— 卡片上要用 */
  function companionName() {
    try {
      var scene = hostScene();
      var actor = scene && scene.actors && scene.actors.get('companion');
      var name = actor && actor.state && actor.state.displayName;
      if (name && name !== 'Companion') return name;
      var st = scene && scene.state && scene.state.characters;
      var list = (st && st.slice) ? st : [];
      for (var i = 0; i < list.length; i += 1) {
        if (list[i].id === 'companion' && list[i].displayName && list[i].displayName !== 'Companion') {
          return list[i].displayName;
        }
      }
    } catch (e) { /* ignore */ }
    return '他';
  }

  // ---------------------------------------------------------------- 图标

  function svgIcon(kind) {
    if (kind === 'sparkle') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/></svg>';
    }
    if (kind === 'close') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    if (kind === 'flower') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm0-8.5c1.6 0 2.9 1.6 2.9 3.6 0 .7-.2 1.3-.5 1.9l-2.4-.6-2.4.6c-.3-.6-.5-1.2-.5-1.9C9.1 2.6 10.4 1 12 1zm0 22c-1.6 0-2.9-1.6-2.9-3.6 0-.7.2-1.3.5-1.9l2.4.6 2.4-.6c.3.6.5 1.2.5 1.9 0 2-1.3 3.6-2.9 3.6zM1 12c0-1.6 1.6-2.9 3.6-2.9.7 0 1.3.2 1.9.5l-.6 2.4.6 2.4c-.6.3-1.2.5-1.9.5C2.6 14.9 1 13.6 1 12zm22 0c0 1.6-1.6 2.9-3.6 2.9-.7 0-1.3-.2-1.9-.5l.6-2.4-.6-2.4c.6-.3 1.2-.5 1.9-.5 2 0 3.6 1.3 3.6 2.9z"/></svg>';
    }
    if (kind === 'vase') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v3l2 4c1.2 2.4 1 5-.5 7.2C15.4 18.1 13.8 19 12 19s-3.4-.9-4.5-2.8C6 14 5.8 11.4 7 9l2-4V2zm1 2v2.2L8.4 9.7c-.8 1.6-.6 3.4.5 4.8.7.9 1.7 1.4 3.1 1.4s2.4-.5 3.1-1.4c1.1-1.4 1.3-3.2.5-4.8L14 6.2V4h-4z"/></svg>';
    }
    return '';
  }

  // ---------------------------------------------------------------- 样式

  var CSS = [
    '#room-vase{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-vase[hidden]{display:none;}',
    '#room-vase .vs-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 16% 6%,rgba(255,214,226,.6),transparent 52%),radial-gradient(circle at 88% 94%,rgba(226,206,255,.55),transparent 52%),rgba(86,72,78,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-vase .vs-panel{position:relative;width:min(100%,440px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#fffdfb 0%,#fff1f4 46%,#ffe9d6 100%);box-shadow:0 20px 50px rgba(120,90,104,.36),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(240,170,196,.45);overflow:hidden;}',
    '#room-vase .vs-panel.vs-anim{animation:vsPop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes vsPop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-vase .vs-panel::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.4;background-image:radial-gradient(circle at 13px 13px,rgba(246,186,206,.5) 2.4px,transparent 3px),radial-gradient(circle at 36px 36px,rgba(255,206,150,.6) 2.4px,transparent 3px),radial-gradient(circle at 36px 13px,rgba(255,255,255,.95) 1.3px,transparent 2px),radial-gradient(circle at 13px 36px,rgba(255,255,255,.95) 1.3px,transparent 2px);background-size:49px 49px;}',
    '#room-vase .vs-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#ffd3e0 0%,#ffe4c0 78%,#ffeadd 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-vase .vs-head::after{content:"";position:absolute;left:0;right:0;bottom:-8px;height:9px;pointer-events:none;background:radial-gradient(circle at 9px 0,#ffe0d8 6.5px,transparent 7.5px) repeat-x;background-size:19px 9px;opacity:.95;}',
    '#room-vase .vs-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(150,80,110,.45));}',
    '#room-vase .vs-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-vase .vs-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#d1517f 0%,#e2775a 62%,#d99a3c 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-vase .vs-title small{font-size:10.5px;font-weight:700;letter-spacing:.14em;margin-left:6px;color:#b98a9c;-webkit-text-fill-color:#b98a9c;}',
    '#room-vase .vs-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#f3a9c2,#d9679a);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(180,90,124,.4);cursor:pointer;}',
    '#room-vase .vs-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-vase .vs-close:active{transform:scale(.92);}',
    '#room-vase .vs-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-vase .vs-sec{margin-bottom:12px;}',
    '#room-vase .vs-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-vase .vs-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#ffeef4);box-shadow:inset 0 0 0 1.5px #f4c6d6,0 1px 3px rgba(170,110,130,.2);}',
    '#room-vase .vs-ico svg{width:13px;height:13px;fill:#d9679a;}',
    '#room-vase .vs-sec-name{font-size:13.5px;font-weight:800;color:#c05d84;letter-spacing:.04em;}',
    '#room-vase .vs-sec-count{margin-left:auto;font-size:10.5px;color:#b793a0;}',
    '#room-vase .vs-list{display:flex;flex-direction:column;gap:6px;}',
    '#room-vase .vs-row{display:flex;align-items:center;gap:9px;padding:8px 11px;border-radius:14px;background:linear-gradient(180deg,#ffffff 0%,#fff5f8 100%);box-shadow:0 3px 8px rgba(160,110,130,.14),inset 0 0 0 1.5px #f6dbe4;cursor:pointer;}',
    '#room-vase .vs-row.vs-on{background:linear-gradient(180deg,#fff 0%,#ffe6ef 100%);box-shadow:0 3px 10px rgba(214,90,140,.22),inset 0 0 0 2px #f08cb4;}',
    '#room-vase .vs-check{flex:0 0 auto;width:18px;height:18px;border-radius:6px;border:2px solid #f0b7cb;background:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;color:#fff;line-height:1;}',
    '#room-vase .vs-row.vs-on .vs-check{background:linear-gradient(180deg,#f3a9c2,#d9679a);border-color:#d9679a;}',
    '#room-vase .vs-row-name{flex:1 1 auto;min-width:0;font-size:13px;font-weight:700;color:#7a4a5c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '#room-vase .vs-row-qty{flex:0 0 auto;min-width:38px;text-align:right;font-size:12.5px;font-weight:800;color:#d9679a;letter-spacing:.02em;}',
    '#room-vase .vs-empty{padding:16px 14px;border-radius:16px;border:2px dashed #f4c6d6;background:linear-gradient(160deg,rgba(255,255,255,.85),rgba(255,240,245,.9));text-align:center;color:#b7879a;font-size:12.5px;line-height:1.7;}',
    '#room-vase .vs-tip{margin:0 4px 10px;font-size:11px;color:#b793a0;line-height:1.6;}',
    '#room-vase .vs-cur{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:16px;background:linear-gradient(180deg,#fff 0%,#fff7f2 100%);box-shadow:0 3px 8px rgba(180,150,120,.14),inset 0 0 0 1.5px #ffe2cf;}',
    '#room-vase .vs-cur-img{width:54px;height:54px;flex:0 0 auto;border-radius:12px;background:repeating-conic-gradient(#f6eef2 0 25%,#fff 0 50%) 50%/10px 10px;display:flex;align-items:center;justify-content:center;overflow:hidden;}',
    '#room-vase .vs-cur-img img{width:100%;height:100%;object-fit:contain;display:block;}',
    '#room-vase .vs-cur-txt{flex:1 1 auto;min-width:0;}',
    '#room-vase .vs-cur-title{font-size:12.5px;font-weight:800;color:#8a5a6a;margin-bottom:3px;}',
    '#room-vase .vs-cur-sub{font-size:10.5px;color:#b793a0;line-height:1.5;}',
    '#room-vase .vs-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(240,170,196,.45);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,244,248,.9));}',
    '#room-vase .vs-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#b793a0;}',
    '#room-vase .vs-go{flex:0 0 auto;padding:8px 16px;border-radius:999px;border:0;background:linear-gradient(90deg,#f3a9c2,#ffb877);color:#fff;font-size:12.5px;font-weight:800;letter-spacing:.03em;box-shadow:0 3px 9px rgba(200,120,150,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-vase .vs-go:active{transform:scale(.95);}',
    '#room-vase .vs-go[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    '#room-vase .vs-toast{position:absolute;left:50%;bottom:70px;transform:translateX(-50%);max-width:86%;padding:7px 13px;border-radius:999px;background:rgba(70,40,52,.86);color:#fff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;}',
    '#room-vase .vs-toast[hidden]{display:none;}',
    // ---- 送花卡片 ----
    '#room-vase-card{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:46px 14px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(14px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(14px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;}',
    '#room-vase-card[hidden]{display:none;}',
    '#room-vase-card .vc-backdrop{position:absolute;inset:0;background:rgba(60,36,48,.5);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);}',
    '#room-vase-card .vc-card{position:relative;width:min(100%,320px);border-radius:24px;background:linear-gradient(170deg,#fffdf8 0%,#fff0f4 55%,#ffe9dd 100%);box-shadow:0 22px 60px rgba(90,50,70,.45),inset 0 0 0 2px #fff,0 0 0 3px rgba(240,170,196,.5);padding:18px 18px 16px;text-align:center;animation:vcPop .3s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes vcPop{from{opacity:0;transform:translateY(18px) scale(.94);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-vase-card .vc-img{width:100%;height:190px;display:flex;align-items:center;justify-content:center;border-radius:18px;background:repeating-conic-gradient(#f8eef2 0 25%,#fff 0 50%) 50%/12px 12px;overflow:hidden;margin-bottom:12px;}',
    '#room-vase-card .vc-img img{max-width:100%;max-height:100%;object-fit:contain;display:block;}',
    '#room-vase-card .vc-text{font-size:14px;font-weight:800;color:#8a5a6a;line-height:1.6;margin:0 0 4px;}',
    '#room-vase-card .vc-sub{font-size:11px;color:#b793a0;line-height:1.6;margin:0 0 14px;}',
    '#room-vase-card .vc-ok{width:100%;padding:9px;border-radius:999px;border:0;background:linear-gradient(90deg,#f3a9c2,#ffb877);color:#fff;font-size:13px;font-weight:800;letter-spacing:.04em;cursor:pointer;font-family:inherit;}',
    '@media (max-height:640px){#room-vase .vs-head{padding-top:11px;padding-bottom:10px;}#room-vase .vs-body{padding-top:10px;}}'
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
    root.id = 'room-vase';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '花瓶');

    var backdrop = document.createElement('div');
    backdrop.className = 'vs-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'vs-panel';

    var head = document.createElement('div');
    head.className = 'vs-head';
    head.innerHTML =
      '<span class="vs-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="vs-title">花瓶<small>VASE</small></span>'
      + '<span class="vs-spark" style="width:12px;height:12px;opacity:.8;">' + svgIcon('sparkle') + '</span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'vs-close';
    closeBtn.setAttribute('aria-label', '关闭花瓶');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'vs-body';

    var foot = document.createElement('div');
    foot.className = 'vs-foot';
    var hint = document.createElement('div');
    hint.className = 'vs-hint';
    hint.textContent = '勾选要用的花，再点「插花」—— 花会现画一束插进去';
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'vs-go';
    go.id = 'vs-arrange-btn';
    go.textContent = '插 花';
    go.addEventListener('click', function () { arrange({ by: 'user' }); });
    foot.appendChild(hint);
    foot.appendChild(go);

    var toast = document.createElement('div');
    toast.className = 'vs-toast';
    toast.hidden = true;

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    root.appendChild(toast);
    document.body.appendChild(root);

    els = { root: root, panel: panel, body: body, go: go, toast: toast };
    return els;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function flowerName(key) {
    var cat = hostCatalog();
    var n = cat && typeof cat.name === 'function' ? cat.name(key) : '';
    if (n) return n;
    var en = EN[key];
    return en || key;
  }

  function showToast(text) {
    ensureDom();
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2400);
  }

  // ---------------------------------------------------------------- 渲染

  function render(items, arrangement) {
    ensureDom();
    var body = els.body;
    body.innerHTML = '';
    lastItems = items || [];
    lastArrangement = arrangement || null;

    // ---- 花瓶里现在插着什么 ----
    if (arrangement) {
      var cur = document.createElement('div');
      cur.className = 'vs-cur';
      var box = document.createElement('div');
      box.className = 'vs-cur-img';
      var img = document.createElement('img');
      if (arrangement.blob && typeof URL !== 'undefined' && URL.createObjectURL) {
        img.src = URL.createObjectURL(arrangement.blob);
        img.alt = '花瓶里的花束';
        box.appendChild(img);
      } else {
        box.textContent = '🌷';
      }
      var txt = document.createElement('div');
      txt.className = 'vs-cur-txt';
      var title = document.createElement('div');
      title.className = 'vs-cur-title';
      title.textContent = arrangement.name || '一束花';
      var sub = document.createElement('div');
      sub.className = 'vs-cur-sub';
      var who = arrangement.by === 'ai' ? companionName() + ' 插的' : '你插的';
      var when = arrangement.createdAt ? new Date(arrangement.createdAt).toLocaleString('zh-CN', {
        month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }) : '';
      var names = (arrangement.flowers || []).map(function (f) {
        return flowerName(f.itemKey || f.key);
      }).join('、');
      sub.textContent = who + (when ? ' · ' + when : '') + (names ? ' · ' + names : '');
      txt.appendChild(title);
      txt.appendChild(sub);
      cur.appendChild(box);
      cur.appendChild(txt);

      var secCur = document.createElement('div');
      secCur.className = 'vs-sec';
      var headCur = document.createElement('div');
      headCur.className = 'vs-sec-head';
      headCur.innerHTML = '<span class="vs-ico">' + svgIcon('vase') + '</span>'
        + '<span class="vs-sec-name">花瓶里现在插着</span>';
      secCur.appendChild(headCur);
      secCur.appendChild(cur);
      body.appendChild(secCur);
    }

    // ---- 可以拿来插花的花 ----
    var flowers = (items || []).filter(function (it) {
      return it.cat === 'flower' && (Number(it.qty) || 0) > 0;
    });

    var sec = document.createElement('div');
    sec.className = 'vs-sec';
    var head = document.createElement('div');
    head.className = 'vs-sec-head';
    head.innerHTML = '<span class="vs-ico">' + svgIcon('flower') + '</span>'
      + '<span class="vs-sec-name">能拿来插花的花</span>'
      + '<span class="vs-sec-count">' + flowers.length + ' 种</span>';
    sec.appendChild(head);

    if (!flowers.length) {
      var empty = document.createElement('div');
      empty.className = 'vs-empty';
      empty.innerHTML = '还没有能插的花 🌱<br>去花园的花箱里种几盆，开了收了就进这儿了。';
      sec.appendChild(empty);
      body.appendChild(sec);
      updateGo();
      return;
    }

    var tip = document.createElement('p');
    tip.className = 'vs-tip';
    tip.textContent = '每勾选一种，插花时就用掉 1 朵。可以多选，花束会按你选的画。';
    sec.appendChild(tip);

    var rows = document.createElement('div');
    rows.className = 'vs-list';
    flowers.forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'vs-row' + (selected[it.itemKey] ? ' vs-on' : '');
      row.setAttribute('data-item', it.itemKey || '');
      var check = document.createElement('span');
      check.className = 'vs-check';
      check.textContent = selected[it.itemKey] ? '✓' : '';
      var name = document.createElement('span');
      name.className = 'vs-row-name';
      name.textContent = it.name || it.itemKey || '';
      var qty = document.createElement('span');
      qty.className = 'vs-row-qty';
      qty.textContent = '×' + (Number(it.qty) || 0);
      row.appendChild(check);
      row.appendChild(name);
      row.appendChild(qty);
      row.addEventListener('click', function () { toggle(it.itemKey); });
      rows.appendChild(row);
    });
    sec.appendChild(rows);
    body.appendChild(sec);

    updateGo();
  }

  function updateGo() {
    if (!els || !els.go) return;
    var n = Object.keys(selected).length;
    els.go.disabled = busy || n === 0;
    els.go.textContent = busy ? '画花中…' : (n ? '插 花（' + n + '）' : '插 花');
  }

  function toggle(key) {
    if (!key || busy) return;
    if (selected[key]) delete selected[key];
    else selected[key] = true;
    render(lastItems, lastArrangement);
  }

  // ---------------------------------------------------------------- 生图提示词

  function buildPrompt(keys) {
    var lines = keys.map(function (k) {
      var cn = flowerName(k);
      var en = EN[k] || '';
      return en ? (cn + '（' + en + '）') : cn;
    });
    return [
      'A hand-tied bouquet of cut flowers, front view, centered, isolated on a fully transparent background.',
      'Flowers in the bouquet: ' + lines.join(', ') + '.',
      'The bouquet is wrapped and tied, stems gathered at the bottom, blooms spread naturally on top.',
      'Art style: soft pixel-art game item, clean readable silhouette, soft shading, no outlines thicker than one pixel.',
      'No vase, no hands, no table, no room, no background, no shadow, no text, no watermark.',
      'The whole bouquet fits inside the image with a small margin on every side.'
    ].join('\n');
  }

  // ---------------------------------------------------------------- 插花

  /**
   * 插花。用户点按钮 / AI 主动插都走这里。
   * @param {{flowers?:string[], by?:'user'|'ai', byName?:string}} opts
   * @returns {Promise<{ok:boolean, rec?:object, error?:any}>}
   */
  /**
   * AI 那条路: 场景层把 arrange 递过来 (RoomScene.runFurnitureSideEffect)。
   *
   *   🔴 2026-12-28 用户实测:「在房间里让他去插花也插不了了, 说了几次都没生成
   *      新的花, 也不知道是他没发插花命令, 还是生图失败」。
   *      真根因: 这个函数【以前根本不存在】—— 命令没人接, 所以 AI 发一百遍
   *      也只会摆个「插花」的姿势, 一张新花束都生成不出来。
   *
   *   detail.flowers = AI 报的品种清单 (["flower_rose_gold", ...]);
   *     没带就退回「面板里勾选的那几种」。
   *
   *   ⚠️ 失败一定要【留个看得见的话】: 以前失败只弹面板里的 toast, 用户人不在
   *      花瓶面板前就完全不知道发生了什么 (「也不知道是没发命令还是生图失败」)。
   *      现在场景里也发一条 publishNotice。
   */
  function onFurnitureAction(detail) {
    if (!detail) return;
    if (detail.furnitureId !== VASE_ID) return;
    if (String(detail.interaction || '') !== 'arrange') return;
    var sceneRef = detail.scene || hostScene();
    var actor = detail.actor || null;
    var who = (actor && actor.state && actor.state.displayName) || companionName() || '他';
    var flowers = (Array.isArray(detail.flowers) && detail.flowers.length) ? detail.flowers : null;
    arrange({ by: 'ai', flowers: flowers, byName: who }).then(function (r) {
      if (r && r.ok) return;
      var msg = '';
      if (r && r.reason === 'empty') msg = '没有选花';
      else if (r && r.reason === 'busy') msg = '正在插另一束';
      else if (r && r.reason === 'no_store') msg = '库存库没连上';
      else if (r && r.reason === 'no_image') msg = '生图通道没加载（刷新一下页面）';
      else msg = (r && r.error && r.error.message) ? r.error.message : '生图失败';
      if (sceneRef && typeof sceneRef.publishNotice === 'function') {
        sceneRef.publishNotice(who + ' 插花没成：' + msg);
      }
      // 顺手写进控制台, 方便对照
      console.warn('[花瓶] AI 插花失败:', msg);
    });
  }

  function arrange(opts) {
    var o = opts || {};
    var keys = (Array.isArray(o.flowers) && o.flowers.length) ? o.flowers : Object.keys(selected);
    // 🔴 2026-12-29 用户实测:「AI 在客厅里还是插不了花, 昨天也修过, 也没修好」。
    //    根因: 以前这里 `if (!keys.length) return {reason:'empty'}` ——
    //    AI 那条路【经常不写 flowers】(提示词里教了, 但模型不一定照做),
    //    而 AI 也不会去面板勾选 → keys 一定是空 → 直接判「没选花」退出,
    //    一根花都插不成。用户看到的就是「说了要插花, 什么都没发生」。
    //    修法: AI 那条路【自己从库存里挑】有货的花 (最多 3 种); 一种都没有才报
    //    「没有能插的花」这种说得清原因的话。用户手动点面板时行为不变。
    var autoPick = false;
    if (!keys.length && o.by === 'ai') autoPick = true;
    if (!keys.length && !autoPick) { showToast('先勾选要用的花'); return Promise.resolve({ ok: false, reason: 'empty' }); }
    if (busy) return Promise.resolve({ ok: false, reason: 'busy' });

    var store = hostStore();
    if (!store) { showToast('库存库没连上'); return Promise.resolve({ ok: false, reason: 'no_store' }); }
    var PetImage = hostPetImage();
    if (!PetImage || typeof PetImage.generateSingle !== 'function') {
      showToast('生图通道没加载（刷新一下页面）');
      return Promise.resolve({ ok: false, reason: 'no_image' });
    }

    busy = true;
    updateGo();
    // 🔴 2026-12-28 用户实测:「让他去插花也插不了了, 说了几次都没生成新的花」。
    //    真根因: 这里以前写的是 if (els.body) —— AI 那条路【根本不会打开花瓶面板】,
    //    els 是 null → 读 null.body 直接抛 TypeError。
    //    而 busy 在上一行已经置 true 了, 这个异常又不在 Promise 链里 → 永远没人还原,
    //    于是【之后每一次插花都被判成「正在插另一束」】, 一次都插不成。
    //    修法: ① 判 els 本身 ② 这段包 try/catch, 保证 busy 一定被还原。
    try {
      if (els && els.body) {
        var mask = document.createElement('div');
        mask.className = 'vs-empty';
        mask.id = 'vs-busy';
        mask.textContent = '正在画花…（大概十几秒）';
        els.body.appendChild(mask);
      }
    } catch (e) {
      busy = false;
      updateGo();
      console.warn('[花瓶] 画「正在画花」占位失败, 插花中止:', e);
      return Promise.resolve({ ok: false, error: e });
    }

    // 1) 先看库存够不够（不够就一个都不动）
    return Promise.resolve(store.listInventory()).then(function (items) {
      var map = {};
      (items || []).forEach(function (it) { map[it.itemKey] = Number(it.qty) || 0; });
      // AI 没指定品种 → 从库存里挑有货的花 (最多 3 种, 插出来像一束)
      if (autoPick && !keys.length) {
        keys = (items || [])
          .filter(function (it) { return it && it.cat === 'flower' && (Number(it.qty) || 0) > 0; })
          .map(function (it) { return it.itemKey; })
          .slice(0, 3);
        if (!keys.length) {
          throw new Error('冰箱里没有能插的花（先去花箱种点，开了收了才有花材）');
        }
      }
      var missing = keys.filter(function (k) { return (map[k] || 0) < 1; });
      if (missing.length) {
        throw new Error('这些花不够：' + missing.map(flowerName).join('、'));
      }
      // 2) 现画一束
      return Promise.resolve(PetImage.generateSingle(buildPrompt(keys), {
        size: '1024x1024',
        width: 600,
        height: 600
      }));
    }).then(function (res) {
      // 3) 扣花
      return Promise.resolve(store.consume(keys.map(function (k) { return { itemKey: k, qty: 1 }; })))
        .then(function (r) {
          if (!r || !r.ok) throw new Error('花不够：' + ((r && r.missing) || []).map(flowerName).join('、'));
          // 4) 存库 + 上墙
          var names = keys.map(flowerName).join('、');
          return Promise.resolve(store.saveArrangement({
            key: keys.join(','),
            name: names + '束',
            flowers: keys.map(function (k) { return { itemKey: k, qty: 1 }; }),
            by: o.by === 'ai' ? 'ai' : 'user',
            blob: res.blob
          })).then(function (rec) {
            renderBouquetToRoom(res.blob);
            busy = false;
            var mask = document.getElementById('vs-busy');
            if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
            selected = {};
            showToast(o.by === 'ai' ? '插好了' : '插好了，花瓶换了新花');
            if (o.by === 'ai') showCard(rec, res.blob, o.byName);
            return load().then(function () { return { ok: true, rec: rec, blob: res.blob }; });
          });
        });
    }).catch(function (err) {
      busy = false;
      var mask = document.getElementById('vs-busy');
      if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
      var msg = (err && err.message) || String(err || '');
      showToast('插花没成：' + msg);
      // 2026-12-28 用户:「生图失败能不能留个报错在那啊」——
      //   toast 只在面板里, 人不在面板前就看不见。AI 那条路【同时在场景里播报一条】。
      if (o.by === 'ai') {
        var sc = hostScene();
        if (sc && typeof sc.publishNotice === 'function') {
          sc.publishNotice((o.byName || '他') + ' 插花没成：' + msg);
        }
        console.warn('[花瓶] AI 插花失败:', msg);
      }
      updateGo();
      return { ok: false, error: err };
    });
  }

  /** 把生成的图贴到房间里的花瓶上。@returns {Promise<boolean>} 贴成功没有 */
  function renderBouquetToRoom(blob) {
    var scene = hostScene();
    if (!scene || typeof scene.setVaseBouquetImage !== 'function') return Promise.resolve(false);
    var url = (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(blob) : '';
    if (!url) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var ok = false;
        try { ok = !!scene.setVaseBouquetImage(img); } catch (e) { ok = false; }
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        resolve(ok);
      };
      img.onerror = function () {
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        resolve(false);
      };
      img.src = url;
    });
  }

  // ---------------------------------------------------------------- 送花卡片

  function showCard(arrangement, blob, byName) {
    ensureStyle();
    var old = document.getElementById('room-vase-card');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var root = document.createElement('div');
    root.id = 'room-vase-card';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '送你一束花');

    var backdrop = document.createElement('div');
    backdrop.className = 'vc-backdrop';
    backdrop.addEventListener('click', function () { removeCard(root); });

    var card = document.createElement('div');
    card.className = 'vc-card';

    var imgBox = document.createElement('div');
    imgBox.className = 'vc-img';
    if (blob && typeof URL !== 'undefined' && URL.createObjectURL) {
      var img = document.createElement('img');
      img.src = URL.createObjectURL(blob);
      img.alt = '花束';
      imgBox.appendChild(img);
    }

    var text = document.createElement('p');
    text.className = 'vc-text';
    var who = byName || companionName();
    text.textContent = who + ' 送你一束他自己插的花';

    var sub = document.createElement('p');
    sub.className = 'vc-sub';
    sub.textContent = (arrangement && arrangement.name) ? arrangement.name : '花束';

    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'vc-ok';
    ok.textContent = '收 下';
    ok.addEventListener('click', function () { removeCard(root); });

    card.appendChild(imgBox);
    card.appendChild(text);
    card.appendChild(sub);
    card.appendChild(ok);
    root.appendChild(backdrop);
    root.appendChild(card);
    document.body.appendChild(root);
  }

  function removeCard(root) {
    if (root && root.parentNode) root.parentNode.removeChild(root);
  }

  // ---------------------------------------------------------------- 数据

  function load() {
    ensureDom();
    if (els.body) els.body.innerHTML = '<div class="vs-empty">正在看花瓶…</div>';
    var store = hostStore();
    if (!store) {
      render(null, null);
      return Promise.resolve();
    }
    return Promise.all([
      Promise.resolve(store.listInventory()),
      (typeof store.latestArrangement === 'function')
        ? Promise.resolve(store.latestArrangement())
        : Promise.resolve(null)
    ]).then(function (res) {
      render(Array.isArray(res[0]) ? res[0] : [], res[1] || null);
    }).catch(function (err) {
      ensureDom();
      els.body.innerHTML = '<div class="vs-empty">花瓶打不开…<br>' + escapeHtml((err && err.message) || err) + '</div>';
    });
  }

  // ---------------------------------------------------------------- 恢复花束（进房间时）

  /**
   * RoomScene 每次【建完一个房间】都会调它 (跟菜畦/花箱/鱼塘/秋千一个路子)。
   *
   * ⚠️ 2026-12-27 用户实测:「刚插上去的时候花的位置高了, 但更离谱的是我转头回来一看,
   *    花没了, 不再显示」——
   *   根因: 恢复花束靠下面那个 `restored` 一次性开关, 而**切房会把花瓶这件家具整个重建**
   *   (bouquet 图层回到种子里的 1x1 透明占位图)。开关还是 true → 再也不会恢复 →
   *   花就"没了"。
   *   修法: 进房间时把开关复位, 再恢复一次。
   */
  function onRoomReady(sceneRef) {
    restored = false;
    restoreTries = 0;
    if (restoreTimer) { clearInterval(restoreTimer); restoreTimer = null; }
    // 房间刚建好, 家具可能还没挂上 → 让 restore() 自己轮询几轮
    startRestoreWatch();
    restore();
  }

  function restore() {
    if (restored) return;
    var scene = hostScene();
    var store = hostStore();
    if (!scene || typeof scene.setVaseBouquetImage !== 'function' || !store) return;
    var entry = scene.furniture && scene.furniture.get && scene.furniture.get(VASE_ID);
    if (!entry) return;                     // 房间还没建好，等下一轮
    if (typeof store.latestArrangement !== 'function') { restored = true; return; }

    // ⚠️ 2026-12-27: 以前这里是【先置 restored = true 再异步贴花】。
    //   结果花瓶刚建好时贴图高度还是 0 → 花束被缩成 0 (等于没画), 而开关已经置位,
    //   轮询也不再试 —— 表现出来就是「花没了, 不再显示」(用户实测的第二件事)。
    //   现在改成【贴成功了才置位】, 没成就让轮询下一轮接着试。
    Promise.resolve(store.latestArrangement()).then(function (arr) {
      if (!arr || !arr.blob) {
        // 🔴 2026-12-27 用户实测:「生成了插花花束图, 我刷新一下页面就不显示了」。
        //   根因: 刷新后 IndexedDB 是异步打开的, 头几次 latestArrangement() 会返回 null
        //   —— 以前这里【立刻】把 restored 置 true (等于宣布「你没插过花」),
        //   于是这一轮刷新之后花永远不会再显示。
        //   现在: 先多试几轮 (1.2s × 20 ≈ 24 秒), 确实没有才放弃。
        restoreTries += 1;
        if (restoreTries >= 20) restored = true;
        return null;
      }
      return renderBouquetToRoom(arr.blob).then(function (ok) {
        if (ok) {
          restored = true;
          if (restoreTimer) { clearInterval(restoreTimer); restoreTimer = null; }
        }
      });
    }).catch(function () { /* ignore */ });
  }

  function startRestoreWatch() {
    if (restoreTimer) return;
    restoreTimer = setInterval(restore, 1200);
    setTimeout(function () {
      if (restoreTimer) { clearInterval(restoreTimer); restoreTimer = null; }
    }, 30000);
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    els.root.hidden = false;
    els.panel.classList.remove('vs-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('vs-anim');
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
    if (panel === 'vase') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      if (isOpen()) close();
      var card = document.getElementById('room-vase-card');
      if (card) removeCard(card);
    }
  });

  startRestoreWatch();

  global.RoomVase = {
    open: open,
    close: close,
    isOpen: isOpen,
    reload: load,
    arrange: arrange,
    onFurnitureAction: onFurnitureAction,
    restore: restore,
    onRoomReady: onRoomReady,
    flowerName: flowerName,
    /** 给 AI / 提示词用：现在能插的花（有库存的） */
    available: function () {
      var store = hostStore();
      if (!store) return Promise.resolve([]);
      return Promise.resolve(store.listInventory()).then(function (items) {
        return (items || [])
          .filter(function (it) { return it.cat === 'flower' && (Number(it.qty) || 0) > 0; })
          .map(function (it) { return { itemKey: it.itemKey, name: it.name || it.itemKey, qty: Number(it.qty) || 0 }; });
      });
    }
  };
})(typeof window !== 'undefined' ? window : this);
