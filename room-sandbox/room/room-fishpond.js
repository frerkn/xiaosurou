/* ============================================================
 * room-fishpond.js — 花园小屋 · 鱼塘 (2026-12-23)
 * ------------------------------------------------------------
 * 【玩法】(用户 2026-12-23 定, 学动物森友会)
 *   ① 水面每 5~10 秒冒一个鱼影, 同时最多 2 个
 *   ② 影子大小 = 鱼种池 + 咬钩等待时长
 *        小影 20~40 秒(鲫鱼) / 中影 40~90 秒(鲤鱼·鲶鱼)
 *        大影 90~180 秒(鲈鱼·鲷鱼) / 特大影 3~6 分钟(金枪鱼)
 *   ③ 点鱼影抛竿 → 等咬钩 → 咬钩后 3 秒内点「收竿」
 *        收早了/收晚了 → 鱼跑
 *   ④ 钓到大影/特大影 → 弹卡片 + 房间播报 (用户要「满城炫耀」)
 *
 * 【鱼影怎么画】
 *   不用美术素材 —— 面板里用 DOM 画: 半透明椭圆(鱼身) + 三角(尾巴) +
 *   轻微左右摆动的 CSS 动画。四种影子只有大小和透明度不同, 一眼能分辨。
 *   这样以后想换风格只改 CSS, 不用重新出图。
 *
 * 数据: GardenDB.ponds 表 (modules/garden-store.js)
 * 家具: garden-fish-pond-1 (花园里, 种子里 openPanel:"fishpond")
 * ============================================================ */
(function (global) {
  'use strict';

  var STYLE_ID = 'room-fishpond-style';
  var POND_ID = 'garden-fish-pond-1';
  var els = null;
  var busy = false;
  var toastTimer = null;
  var pollTimer = null;
  var lastPhase = '';

  // ---------------------------------------------------------------- 宿主

  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) w = global.parent;
    } catch (e) { /* 跨域 */ }
    var store = w.GardenStore;
    return (store && typeof store.getPond === 'function') ? store : null;
  }

  function hostCatalog() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) w = global.parent;
    } catch (e) { /* 跨域 */ }
    return w.GardenCatalog || null;
  }

  // ---------------------------------------------------------------- 样式

  var CSS = [
    '#room-fishpond{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:10px;box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-fishpond[hidden]{display:none;}',
    '#room-fishpond .fp2-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 20% 10%,rgba(170,224,236,.55),transparent 55%),radial-gradient(circle at 86% 92%,rgba(196,232,196,.5),transparent 55%),rgba(58,72,80,.46);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-fishpond .fp2-panel{position:relative;width:min(100%,460px);max-height:100%;display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#f4fdff 0%,#eaf6ff 44%,#eef7e6 100%);box-shadow:0 20px 50px rgba(60,96,110,.38),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(150,206,224,.45);overflow:hidden;}',
    '#room-fishpond .fp2-panel.fp2-anim{animation:fp2Pop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes fp2Pop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-fishpond .fp2-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#bfe6f2 0%,#d9f0e2 62%,#e8f6d8 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-fishpond .fp2-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(70,120,140,.45));}',
    '#room-fishpond .fp2-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-fishpond .fp2-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#2f7f9e 0%,#4f9e8a 55%,#7fa85a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-fishpond .fp2-badge{margin-left:8px;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(255,255,255,.75);color:#3f7f92;box-shadow:inset 0 0 0 1.5px rgba(160,212,228,.9);}',
    '#room-fishpond .fp2-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#8fc9dd,#4f8fa8);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(70,130,150,.4);cursor:pointer;}',
    '#room-fishpond .fp2-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-fishpond .fp2-close:active{transform:scale(.92);}',
    '#room-fishpond .fp2-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-fishpond .fp2-sec{margin-bottom:12px;}',
    '#room-fishpond .fp2-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-fishpond .fp2-sec-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#eaf7fb);box-shadow:inset 0 0 0 1.5px #bfe0ea,0 1px 3px rgba(90,140,160,.2);}',
    '#room-fishpond .fp2-sec-ico svg{width:13px;height:13px;fill:#4f8fa8;}',
    '#room-fishpond .fp2-sec-name{font-size:13.5px;font-weight:800;color:#3f7f92;letter-spacing:.04em;}',
    '#room-fishpond .fp2-sec-count{margin-left:auto;font-size:10.5px;color:#8fb0bc;}',

    // —— 水面 ——
    '#room-fishpond .fp2-water{position:relative;height:186px;border-radius:20px;overflow:hidden;cursor:pointer;',
    '  background:linear-gradient(180deg,#a8dcea 0%,#8ecfe0 38%,#6fb9cf 72%,#5aa6bd 100%);',
    '  box-shadow:inset 0 0 0 3px rgba(255,255,255,.55),inset 0 -18px 30px rgba(30,80,100,.28),0 6px 16px rgba(60,120,140,.22);}',
    '#room-fishpond .fp2-water::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(115deg,rgba(255,255,255,.10) 0 2px,transparent 2px 26px);opacity:.5;pointer-events:none;}',
    '#room-fishpond .fp2-water.fp2-casting{cursor:default;}',
    '#room-fishpond .fp2-ripple{position:absolute;left:50%;top:50%;width:40px;height:14px;margin:-7px 0 0 -20px;border-radius:50%;border:2px solid rgba(255,255,255,.5);opacity:0;pointer-events:none;}',
    '#room-fishpond .fp2-ripple.go{animation:fp2Ripple 1.1s ease-out;}',
    '@keyframes fp2Ripple{0%{opacity:.9;transform:scale(.4);}100%{opacity:0;transform:scale(2.6);}}',

    // —— 鱼影 (纯 DOM 画, 不用素材) ——
    '#room-fishpond .fp2-shadow{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;',
    '  animation:fp2Swim 3.6s ease-in-out infinite;transition:opacity .2s;}',
    '#room-fishpond .fp2-shadow:active{transform:translate(-50%,-50%) scale(1.12);}',
    '#room-fishpond .fp2-shadow .fp2-body{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;',
    '  background:radial-gradient(ellipse at 40% 35%,rgba(255,255,255,.55) 0%,rgba(20,60,80,.42) 62%,rgba(10,40,55,.5) 100%);}',
    '#room-fishpond .fp2-shadow .fp2-tail{position:absolute;left:50%;top:50%;width:0;height:0;',
    '  border-top:solid transparent;border-bottom:solid transparent;border-right:solid rgba(12,44,60,.42);transform-origin:0 50%;}',
    '#room-fishpond .fp2-shadow.s-small{animation-duration:2.8s;}',
    '#room-fishpond .fp2-shadow.s-mid{animation-duration:3.4s;}',
    '#room-fishpond .fp2-shadow.s-big{animation-duration:4.2s;}',
    '#room-fishpond .fp2-shadow.s-huge{animation-duration:5.2s;}',
    '@keyframes fp2Swim{0%,100%{margin-left:-6px;}50%{margin-left:6px;}}',
    '#room-fishpond .fp2-shadow-tip{position:absolute;left:50%;bottom:-15px;transform:translateX(-50%);font-size:9.5px;color:#0d3d52;',
    '  background:rgba(255,255,255,.72);padding:1px 6px;border-radius:999px;white-space:nowrap;font-weight:700;}',

    // —— 状态条 ——
    '#room-fishpond .fp2-status{padding:12px 14px;border-radius:18px;background:linear-gradient(180deg,#fff 0%,#f2fbff 100%);box-shadow:0 3px 10px rgba(90,140,160,.16),inset 0 0 0 1.5px #cfe6ee;}',
    '#room-fishpond .fp2-status-title{font-size:13px;font-weight:800;color:#2f6f86;margin-bottom:3px;}',
    '#room-fishpond .fp2-status-sub{font-size:11.5px;color:#7c9aa8;line-height:1.6;}',
    '#room-fishpond .fp2-bar{height:10px;border-radius:999px;background:rgba(170,215,228,.45);overflow:hidden;margin-top:9px;box-shadow:inset 0 1px 2px rgba(60,110,130,.2);}',
    '#room-fishpond .fp2-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#8fc9dd,#4f9e8a);transition:width .2s linear;}',
    '#room-fishpond .fp2-bar.bite i{background:linear-gradient(90deg,#ffb877,#f0713f);}',
    '#room-fishpond .fp2-tip{margin:0 4px 10px;font-size:11px;color:#7c9aa8;line-height:1.65;}',
    '#room-fishpond .fp2-action{display:block;width:100%;padding:11px;margin:0 0 7px;border-radius:999px;border:0;background:linear-gradient(90deg,#6fb9cf,#4f9e8a);color:#fff;font-size:13.5px;font-weight:800;letter-spacing:.05em;box-shadow:0 3px 9px rgba(70,140,150,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-fishpond .fp2-action[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    '#room-fishpond .fp2-action.bite{background:linear-gradient(90deg,#ffb877,#f0713f);animation:fp2Pulse .5s ease-in-out infinite alternate;}',
    '@keyframes fp2Pulse{from{transform:scale(1);}to{transform:scale(1.03);}}',
    '#room-fishpond .fp2-rec{padding:10px 12px;border-radius:16px;background:linear-gradient(180deg,#fffdf4,#fff6e2);box-shadow:inset 0 0 0 1.5px #ffe2a8;font-size:11.5px;color:#8a6a34;line-height:1.7;}',
    '#room-fishpond .fp2-rec b{color:#c9863f;}',
    '#room-fishpond .fp2-log{display:flex;flex-direction:column;gap:4px;}',
    '#room-fishpond .fp2-log-row{display:flex;align-items:center;gap:7px;font-size:11px;color:#7c9aa8;padding:3px 2px;}',
    '#room-fishpond .fp2-log-name{font-weight:800;color:#4f7f8e;}',
    '#room-fishpond .fp2-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(168,206,214,.45);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(246,252,246,.9));}',
    '#room-fishpond .fp2-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#8fb0bc;}',
    '#room-fishpond .fp2-toast{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);max-width:86%;padding:7px 13px;border-radius:999px;background:rgba(40,64,76,.88);color:#fff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .18s;}',
    '#room-fishpond .fp2-toast.fp2-show{opacity:1;}',
    // 钓到大鱼的卡片
    '#room-fishpond .fp2-card{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(30,50,60,.5);z-index:5;}',
    '#room-fishpond .fp2-card-box{width:78%;padding:18px 16px;border-radius:22px;background:linear-gradient(160deg,#fffdf4,#ffeec8);text-align:center;box-shadow:0 16px 40px rgba(120,90,30,.4),inset 0 0 0 3px #fff;animation:fp2Pop .3s cubic-bezier(.2,.9,.3,1.2);}',
    '#room-fishpond .fp2-card-title{font-size:12px;color:#a07a3c;letter-spacing:.16em;margin-bottom:6px;}',
    '#room-fishpond .fp2-card-name{font-size:22px;font-weight:900;color:#8a5a1e;margin-bottom:4px;}',
    '#room-fishpond .fp2-card-size{font-size:13px;color:#a07a3c;margin-bottom:12px;}',
    '@media (max-height:640px){#room-fishpond .fp2-water{height:146px;}}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function svgIcon(kind) {
    if (kind === 'sparkle') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/></svg>';
    if (kind === 'close') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    if (kind === 'fish') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12c3-4 7-6 11-6 3 0 5 2 7 6-2 4-4 6-7 6-4 0-8-2-11-6zm2 0c2 2.6 5 4 8 4 2 0 3.5-1 4.5-2.4L19 12l-1.5-1.6C16.5 11.8 15 11 13 11c-3 0-6 1.4-8 4z"/></svg>';
    return '';
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMs(ms) {
    var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    if (s < 60) return s + ' 秒';
    var m = Math.floor(s / 60), r = s % 60;
    return m + ' 分' + (r ? ' ' + r + ' 秒' : '');
  }

  function ensureDom() {
    if (els) return els;
    ensureStyle();

    var root = document.createElement('div');
    root.id = 'room-fishpond';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '鱼塘');

    var backdrop = document.createElement('div');
    backdrop.className = 'fp2-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'fp2-panel';

    var head = document.createElement('div');
    head.className = 'fp2-head';
    head.innerHTML = '<span class="fp2-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="fp2-title">鱼塘</span>'
      + '<span class="fp2-badge" id="fp2-badge">看看水面</span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fp2-close';
    closeBtn.setAttribute('aria-label', '关闭鱼塘');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'fp2-body';

    var foot = document.createElement('div');
    foot.className = 'fp2-foot';
    var hint = document.createElement('div');
    hint.className = 'fp2-hint';
    hint.textContent = '看影子 → 点鱼影抛竿 → 咬钩 3 秒内点收竿';
    foot.appendChild(hint);

    var toast = document.createElement('div');
    toast.className = 'fp2-toast';

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    root.appendChild(toast);
    document.body.appendChild(root);

    els = { root: root, panel: panel, body: body, badge: head.querySelector('#fp2-badge'), toast: toast };
    return els;
  }

  function notice(text) {
    ensureDom();
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('fp2-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (els && els.toast) els.toast.classList.remove('fp2-show'); }, 2600);
  }

  // ---------------------------------------------------------------- 鱼影绘制

  /**
   * 画一个鱼影 —— 纯 DOM, 不用素材。
   * 大小按档位给: 小/中/大/特大 依次放大, 尾巴也一起放大。
   */
  var SHADOW_SIZE = { small: 26, mid: 40, big: 58, huge: 84 };
  var SHADOW_TAIL = { small: 9, mid: 13, big: 18, huge: 26 };

  function makeShadowEl(sh) {
    var el = document.createElement('div');
    el.className = 'fp2-shadow s-' + sh.type;
    el.style.left = (Number(sh.x) * 100).toFixed(2) + '%';
    el.style.top = (Number(sh.y) * 100).toFixed(2) + '%';
    var w = SHADOW_SIZE[sh.type] || 26;
    var h = Math.round(w * 0.46);
    var tw = SHADOW_TAIL[sh.type] || 9;

    var body = document.createElement('div');
    body.className = 'fp2-body';
    body.style.width = w + 'px';
    body.style.height = h + 'px';

    var tail = document.createElement('div');
    tail.className = 'fp2-tail';
    tail.style.borderTopWidth = Math.round(h * 0.55) + 'px';
    tail.style.borderBottomWidth = Math.round(h * 0.55) + 'px';
    tail.style.borderRightWidth = tw + 'px';
    // 尾巴在鱼身左边 (鱼朝右)
    tail.style.left = '50%';
    tail.style.top = '50%';
    tail.style.marginLeft = '-' + (tw + Math.round(w / 2) - 1) + 'px';
    tail.style.marginTop = '-' + Math.round(h * 0.55) + 'px';

    el.appendChild(body);
    el.appendChild(tail);

    // 稀有度提示 (只在鼠标/手指按下时显示, 不挡水面)
    if (sh.type === 'big' || sh.type === 'huge') {
      var tip = document.createElement('div');
      tip.className = 'fp2-shadow-tip';
      tip.textContent = sh.typeName;
      el.appendChild(tip);
    }
    el.addEventListener('click', function (ev) {
      ev.stopPropagation();
      doCast();
    });
    return el;
  }

  // ---------------------------------------------------------------- 渲染

  function render(st) {
    ensureDom();
    var body = els.body;
    body.innerHTML = '';
    var cat = hostCatalog();
    var store = hostStore();
    if (!st || !cat) {
      els.badge.textContent = '没连上';
      body.innerHTML = '<div class="fp2-tip"><b>鱼塘没连上</b><br>回 330 主界面再打开小屋就能用了。</div>';
      return;
    }

    // ① 水面
    var water = document.createElement('div');
    water.className = 'fp2-water' + (st.session ? ' fp2-casting' : '');
    if (st.shadow && !st.session) {
      water.appendChild(makeShadowEl(st.shadow));
      els.badge.textContent = '有鱼影';
    } else if (st.session) {
      els.badge.textContent = st.phase === 'biting' ? '咬钩了！' : (st.phase === 'missed' ? '鱼跑了' : '等咬钩');
    } else {
      els.badge.textContent = '看看水面';
    }
    body.appendChild(water);

    // ② 状态 / 进度
    var sec = document.createElement('div');
    sec.className = 'fp2-sec';
    var status = document.createElement('div');
    status.className = 'fp2-status';
    var title = document.createElement('div');
    title.className = 'fp2-status-title';
    var sub = document.createElement('div');
    sub.className = 'fp2-status-sub';
    var bar = document.createElement('div');
    bar.className = 'fp2-bar';

    if (st.phase === 'waiting') {
      var cfg = (cat.FISHING.shadows || []).filter(function (s) { return s.key === st.session.shadowType; })[0] || {};
      title.textContent = '浮漂立住了，别急';
      sub.textContent = '鱼影是' + (cfg.name || '鱼') + '，还要等 ' + fmtMs(st.biteInMs) + '。'
        + '咬钩会有提示，那时候再收竿。';
      bar.innerHTML = '<i style="width:' + progressPct(st) + '%"></i>';
    } else if (st.phase === 'biting') {
      title.textContent = '咬钩了！快收竿';
      sub.textContent = '只剩 ' + Math.ceil(st.windowLeftMs / 1000) + ' 秒 —— 现在点收竿！';
      bar.className = 'fp2-bar bite';
      bar.innerHTML = '<i style="width:' + Math.max(0, Math.min(100, (st.windowLeftMs / (cat.FISHING.biteWindowMs || 3000)) * 100)).toFixed(0) + '%"></i>';
    } else if (st.phase === 'missed') {
      title.textContent = '鱼跑了…';
      sub.textContent = '收竿晚了。再等等下一条。';
      bar.innerHTML = '<i style="width:0%"></i>';
    } else if (st.shadow) {
      title.textContent = '水面有动静';
      sub.textContent = '看见那个影子了吗？点它抛竿。影子越大，鱼越值钱，但要等越久。';
      bar.innerHTML = '<i style="width:0%"></i>';
    } else {
      title.textContent = '水面很平静';
      sub.textContent = '鱼影还没冒出来，稍等几秒。';
      bar.innerHTML = '<i style="width:0%"></i>';
    }
    status.appendChild(title);
    status.appendChild(sub);
    status.appendChild(bar);
    sec.appendChild(status);
    body.appendChild(sec);

    // ③ 主按钮
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fp2-action';
    if (st.phase === 'biting') {
      btn.textContent = '收 竿！';
      btn.classList.add('bite');
      btn.disabled = busy;
      btn.addEventListener('click', function () { doReel(); });
    } else if (st.phase === 'waiting') {
      btn.textContent = '收竿（会吓跑）';
      btn.disabled = busy;
      btn.addEventListener('click', function () { doReel(); });
    } else if (st.shadow) {
      btn.textContent = '抛 竿';
      btn.disabled = busy;
      btn.addEventListener('click', function () { doCast(); });
    } else {
      btn.textContent = '等鱼影…';
      btn.disabled = true;
    }
    body.appendChild(btn);

    // ④ 玩法说明 (用户要求: 不给说明会懵逼)
    var tip = document.createElement('p');
    tip.className = 'fp2-tip';
    tip.innerHTML = '<b>怎么玩</b><br>'
      + '· 水面会冒出鱼影，<b>点鱼影</b>抛竿<br>'
      + '· 等浮漂有动静 —— 那时按「<b>收竿</b>」<br>'
      + '· 咬钩后只有 <b>3 秒</b>，早了晚了鱼都跑<br>'
      + '· 影子越大鱼越大：小影 20~40 秒，特大影要 3~6 分钟<br>'
      + '· 夜里才出鲶鱼和金枪鱼，中午才出鲷鱼';
    body.appendChild(tip);

    // ⑤ 本塘纪录
    var rec = document.createElement('div');
    rec.className = 'fp2-rec';
    var big = st.biggest;
    rec.innerHTML = '🏆 本塘纪录：'
      + (big ? '<b>' + escapeHtml(fishName(big.itemKey)) + '</b> ' + big.size + 'cm'
        + '（' + (big.by === 'ai' ? 'AI 钓的' : '你钓的') + '）'
        + '<br>一共钓到 <b>' + st.total + '</b> 条'
        : '还没有，去钓一条吧');
    body.appendChild(rec);

    // ⑥ 最近渔获
    if (store && typeof store.listFishLog === 'function') {
      store.listFishLog(POND_ID, 5).then(function (rows) {
        if (!els || els.root.hidden) return;
        if (!rows || !rows.length) return;
        var sec2 = document.createElement('div');
        sec2.className = 'fp2-sec';
        sec2.innerHTML = '<div class="fp2-sec-head"><span class="fp2-sec-ico">' + svgIcon('fish') + '</span>'
          + '<span class="fp2-sec-name">最近钓到</span></div>';
        var log = document.createElement('div');
        log.className = 'fp2-log';
        rows.forEach(function (r) {
          var row = document.createElement('div');
          row.className = 'fp2-log-row';
          row.innerHTML = '<span class="fp2-log-name">' + escapeHtml(fishName(r.itemKey)) + '</span>'
            + '<span>' + (r.size ? r.size + 'cm' : '') + '</span>'
            + '<span style="margin-left:auto">' + fmtWhen(r.caughtAt) + (r.by === 'ai' ? ' · AI' : '') + '</span>';
          log.appendChild(row);
        });
        sec2.appendChild(log);
        body.appendChild(sec2);
      }).catch(function () { /* ignore */ });
    }
  }

  function fishName(key) {
    var cat = hostCatalog();
    var def = cat && cat.ITEMS ? cat.ITEMS[key] : null;
    return def ? def.name : key;
  }

  function fmtWhen(ts) {
    var d = new Date(Number(ts) || 0);
    if (!d.getTime()) return '';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /** 等待进度 (粗算: 按档位最大等待时间) */
  function progressPct(st) {
    var cat = hostCatalog();
    if (!cat || !cat.FISHING || !st.session) return 0;
    var cfg = (cat.FISHING.shadows || []).filter(function (s) { return s.key === st.session.shadowType; })[0];
    var max = cfg ? cfg.wait[1] : 40000;
    var left = st.biteInMs || 0;
    return Math.max(0, Math.min(100, (1 - left / max) * 100));
  }

  // ---------------------------------------------------------------- 动作

  function doCast() {
    var store = hostStore();
    if (!store || busy) return;
    busy = true;
    Promise.resolve(store.castLine(POND_ID)).then(function (r) {
      busy = false;
      if (r && r.ok) {
        notice('抛竿了，盯住浮漂');
        ripple();
        return load();
      }
      notice(r && r.reason === 'already_casting' ? '已经抛竿了' : '抛不了竿');
      return load();
    }).catch(function (err) {
      busy = false;
      console.warn('[鱼塘] 抛竿失败', err);
      notice('抛竿失败');
    });
  }

  function doReel() {
    var store = hostStore();
    if (!store || busy) return;
    busy = true;
    Promise.resolve(store.reelIn(POND_ID, 'user')).then(function (r) {
      busy = false;
      if (r && r.ok) {
        var f = r.fish || {};
        notice('钓到 ' + (f.name || '鱼') + (f.size ? ' ' + f.size + 'cm' : ''));
        if (f.showOff) showCard(f);
        return load();
      }
      var why = { too_early: '收早了，鱼吓跑了', too_late: '收晚了，鱼跑了', not_casting: '还没抛竿' }[r && r.reason] || '没钓到';
      notice(why);
      return load();
    }).catch(function (err) {
      busy = false;
      console.warn('[鱼塘] 收竿失败', err);
      notice('收竿失败');
    });
  }

  function ripple() {
    if (!els) return;
    var water = els.body.querySelector('.fp2-water');
    if (!water) return;
    var r = document.createElement('div');
    r.className = 'fp2-ripple go';
    water.appendChild(r);
    setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 1200);
  }

  /** 钓到大鱼 → 弹卡片 (用户要「满城炫耀」) */
  function showCard(f) {
    if (!els) return;
    var card = document.createElement('div');
    card.className = 'fp2-card';
    card.innerHTML = '<div class="fp2-card-box">'
      + '<div class="fp2-card-title">大 鱼</div>'
      + '<div class="fp2-card-name">' + escapeHtml(f.name || '鱼') + '</div>'
      + '<div class="fp2-card-size">' + (f.size || '?') + ' cm</div>'
      + '<div style="font-size:12px;color:#a07a3c">已放进冰箱</div>'
      + '</div>';
    els.panel.appendChild(card);
    setTimeout(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 2800);
    // 房间播报
    try {
      var scene = global.__roomScene;
      if (scene && typeof scene.publishNotice === 'function') {
        scene.publishNotice('钓到一条 ' + (f.size || '') + 'cm 的' + (f.name || '鱼') + '！');
      }
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- 数据

  function load() {
    ensureDom();
    var store = hostStore();
    if (!store) { render(null); return Promise.resolve(); }
    return Promise.resolve(store.ensureShadow(POND_ID)).then(function (st) {
      render(st);
      lastPhase = st ? st.phase : '';
    }).catch(function (err) {
      console.warn('[鱼塘] 读不到', err);
      render(null);
    });
  }

  /** 轮询: 咬钩窗口是实时的, 得一直刷新 */
  function startPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      if (!isOpen()) return;
      var store = hostStore();
      if (!store) return;
      Promise.resolve(store.getPond(POND_ID)).then(function (st) {
        if (!st || !els || els.root.hidden) return;
        // 阶段变了 → 重画; 等待中只更新进度条
        if (st.phase !== lastPhase) {
          lastPhase = st.phase;
          render(st);
          if (st.phase === 'biting') notice('咬钩了！快收竿');
        } else {
          updateProgress(st);
        }
      }).catch(function () { /* ignore */ });
    }, 500);
  }

  function updateProgress(st) {
    if (!els) return;
    var bar = els.body.querySelector('.fp2-bar');
    if (!bar) return;
    if (st.phase === 'waiting') {
      var i = bar.querySelector('i');
      if (i) i.style.width = progressPct(st).toFixed(1) + '%';
      var sub = els.body.querySelector('.fp2-status-sub');
      if (sub) sub.textContent = '还要等 ' + fmtMs(st.biteInMs) + '。咬钩会有提示，那时候再收竿。';
    } else if (st.phase === 'biting') {
      var i2 = bar.querySelector('i');
      var cat = hostCatalog();
      var win = (cat && cat.FISHING && cat.FISHING.biteWindowMs) || 3000;
      if (i2) i2.style.width = Math.max(0, Math.min(100, (st.windowLeftMs / win) * 100)).toFixed(0) + '%';
      var sub2 = els.body.querySelector('.fp2-status-sub');
      if (sub2) sub2.textContent = '只剩 ' + Math.ceil(st.windowLeftMs / 1000) + ' 秒 —— 现在点收竿！';
    }
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    els.root.hidden = false;
    els.panel.classList.remove('fp2-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('fp2-anim');
    load();
    startPoll();
  }

  function close() {
    if (!els) return;
    els.root.hidden = true;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function isOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  global.addEventListener('room:open-panel', function (event) {
    var d = event && event.detail;
    if (d && d.panel === 'fishpond') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen()) close();
  });

  // ---------------------------------------------------------------- AI 农活

  function onFurnitureAction(detail) {
    if (!detail || detail.furnitureId !== POND_ID) return;
    if (String(detail.interaction || '') !== 'fish') return;
    var store = hostStore();
    if (!store) return;
    Promise.resolve(store.aiFish(POND_ID)).then(function (r) {
      if (detail.scene && typeof detail.scene.publishNotice === 'function') {
        var who = (detail.actor && detail.actor.state && detail.actor.state.displayName) || '他';
        var msg;
        if (r && r.ok && r.hit && r.fish) msg = '钓到一条 ' + r.fish.size + 'cm 的' + r.fish.name;
        else if (r && r.ok && !r.hit) msg = '抛了一竿，鱼跑了';
        else if (r && r.reason === 'cooldown') msg = '刚钓过，等一会儿';
        else msg = '没钓成';
        detail.scene.publishNotice(who + msg);
      }
      if (detail.actor && detail.scene && typeof detail.scene.restoreActorFootAnchor === 'function') {
        detail.scene.restoreActorFootAnchor(detail.actor);
      }
      if (isOpen()) load();
    }).catch(function (err) { console.warn('[鱼塘] AI 钓鱼失败', err); });
  }

  global.RoomFishPond = {
    open: open,
    close: close,
    isOpen: isOpen,
    reload: load,
    onFurnitureAction: onFurnitureAction,
    status: function () {
      var store = hostStore();
      if (!store) return Promise.resolve(null);
      return Promise.resolve(store.getPond(POND_ID));
    }
  };
})(typeof window !== 'undefined' ? window : this);