/* ============================================================
 * room-compost.js — 花园小屋 · 堆肥小屋 (2026-12-22)
 * ------------------------------------------------------------
 * 用户定:
 *   「想要肥还是得干点活……堆肥，正好用做饭剩下的厨余来堆」
 *   「自动累积 + 手动投料」「面板还是做成冰箱那种风格」
 *   「按一道菜 1 份厨余」
 *
 * 规则 (garden-catalog.js 里的常量):
 *   · 每做一道菜 +1 份厨余 (cook / cookFree 里自动加, 不分谁做的)
 *   · 3 份厨余 → 投料 → 12 小时后 → 随机 1 份肥 (概率产出, 2026-12-23 重做)
 *       普通肥 70% / 高速肥 20% / 极速肥 8% / 有机肥 2%
 *       12% 双份暴击; 连续 10 次没出极速/有机 → 下一炉必出极速
 *   · 堆肥箱最多攒 9 份
 *
 * 数据: GardenDB.compost 表 (一条记录, id='bin')
 * 家具: garden-compost-hut-1 (花园里, 种子里 openPanel:"compost")
 * ============================================================ */
(function (global) {
  'use strict';

  var STYLE_ID = 'room-compost-style';
  var COMPOST_ID = 'garden-compost-hut-1';
  var els = null;
  var busy = false;
  var toastTimer = null;
  var lastState = null;
  var lastResult = '';   // 上一炉取到了什么 (面板上留个记录)

  // ---------------------------------------------------------------- 宿主

  function hostStore() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenStore) w = global.parent;
    } catch (e) { /* 跨域 */ }
    var store = w.GardenStore;
    return (store && typeof store.getCompost === 'function') ? store : null;
  }

  // ---------------------------------------------------------------- 样式

  var CSS = [
    '#room-compost{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:46px 12px 14px;padding:max(46px,calc(12px + env(safe-area-inset-top))) max(12px,env(safe-area-inset-right)) max(14px,calc(10px + env(safe-area-inset-bottom))) max(12px,env(safe-area-inset-left));box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent;}',
    '#room-compost[hidden]{display:none;}',
    '#room-compost .cp-backdrop{position:absolute;inset:0;background:radial-gradient(circle at 16% 6%,rgba(206,236,200,.6),transparent 52%),radial-gradient(circle at 88% 94%,rgba(255,226,160,.5),transparent 52%),rgba(72,74,60,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);}',
    '#room-compost .cp-panel{position:relative;width:min(100%,420px);max-height:100%;max-height:min(100%,76vh);max-height:min(100%,76dvh);display:flex;flex-direction:column;border-radius:26px 26px 22px 22px;background:linear-gradient(168deg,#fffdf6 0%,#f0f8e8 46%,#ffe9c8 100%);box-shadow:0 20px 50px rgba(90,104,74,.4),inset 0 0 0 2px rgba(255,255,255,.9),0 0 0 3px rgba(168,206,140,.5);overflow:hidden;}',
    '#room-compost .cp-panel.cp-anim{animation:cpPop .24s cubic-bezier(.2,.9,.3,1.15);}',
    '@keyframes cpPop{from{opacity:0;transform:translateY(16px) scale(.96);}to{opacity:1;transform:translateY(0) scale(1);}}',
    '#room-compost .cp-head{position:relative;display:flex;align-items:center;gap:8px;padding:14px 14px 13px 18px;background:linear-gradient(90deg,#c9e6b2 0%,#ffe1a6 78%,#ffe9cc 100%);border-bottom:2px dashed rgba(255,255,255,.9);}',
    '#room-compost .cp-spark{display:inline-flex;width:17px;height:17px;color:#fff;filter:drop-shadow(0 1px 1px rgba(90,120,60,.45));}',
    '#room-compost .cp-spark svg{width:100%;height:100%;fill:currentColor;}',
    '#room-compost .cp-title{font-size:17px;font-weight:800;letter-spacing:.08em;background:linear-gradient(90deg,#5f9440 0%,#c9863f 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 1px 0 rgba(255,255,255,.85));}',
    '#room-compost .cp-close{margin-left:auto;width:30px;height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:linear-gradient(180deg,#a8cf86,#6fa04a);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(90,140,70,.4);cursor:pointer;}',
    '#room-compost .cp-close svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.6;stroke-linecap:round;}',
    '#room-compost .cp-close:active{transform:scale(.92);}',
    '#room-compost .cp-body{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 12px 6px;overscroll-behavior:contain;}',
    '#room-compost .cp-sec{margin-bottom:12px;}',
    '#room-compost .cp-sec-head{display:flex;align-items:center;gap:7px;margin:2px 4px 8px;}',
    '#room-compost .cp-ico{width:22px;height:22px;flex:0 0 auto;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#fff,#eef8e2);box-shadow:inset 0 0 0 1.5px #c4e3a8,0 1px 3px rgba(90,130,70,.2);}',
    '#room-compost .cp-ico svg{width:13px;height:13px;fill:#6fa04a;}',
    '#room-compost .cp-sec-name{font-size:13.5px;font-weight:800;color:#5f8f44;letter-spacing:.04em;}',
    '#room-compost .cp-sec-count{margin-left:auto;font-size:10.5px;color:#8fa37c;}',
    '#room-compost .cp-scrap{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:18px;background:linear-gradient(180deg,#fff 0%,#f4fbf0 100%);box-shadow:0 3px 10px rgba(110,150,90,.16),inset 0 0 0 1.5px #d5ecd0;}',
    '#room-compost .cp-scrap-num{font-size:30px;font-weight:900;color:#6fa04a;line-height:1;letter-spacing:-.02em;}',
    '#room-compost .cp-scrap-unit{font-size:12px;color:#8fa37c;margin-left:2px;align-self:flex-end;margin-bottom:3px;}',
    '#room-compost .cp-scrap-txt{flex:1 1 auto;min-width:0;font-size:11.5px;color:#7c8f6a;line-height:1.6;}',
    '#room-compost .cp-pips{display:flex;gap:5px;margin-top:8px;}',
    '#room-compost .cp-pip{width:22px;height:8px;border-radius:999px;background:#e2efda;box-shadow:inset 0 0 0 1px #cfe4c4;}',
    '#room-compost .cp-pip.on{background:linear-gradient(90deg,#8fc36a,#6fa04a);}',
    '#room-compost .cp-job{padding:12px 14px;border-radius:18px;background:linear-gradient(180deg,#fff 0%,#fff8ec 100%);box-shadow:0 3px 10px rgba(170,150,100,.16),inset 0 0 0 1.5px #ffe3c2;}',
    '#room-compost .cp-job-title{font-size:12.5px;font-weight:800;color:#9a6b34;margin-bottom:4px;}',
    '#room-compost .cp-job-sub{font-size:11px;color:#a99070;line-height:1.6;}',
    '#room-compost .cp-bar{height:10px;border-radius:999px;background:rgba(220,200,160,.4);overflow:hidden;margin-top:9px;box-shadow:inset 0 1px 2px rgba(150,130,90,.2);}',
    '#room-compost .cp-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#a8cf86,#ffc27a);}',
    '#room-compost .cp-empty{padding:16px 14px;border-radius:16px;border:2px dashed #c4e3a8;background:linear-gradient(160deg,rgba(255,255,255,.85),rgba(240,250,232,.9));text-align:center;color:#7c8f6a;font-size:12.5px;line-height:1.7;}',
    '#room-compost .cp-odds{padding:10px 12px;border-radius:16px;background:linear-gradient(180deg,#fff 0%,#f4fbf0 100%);box-shadow:inset 0 0 0 1.5px #d5ecd0;}',
    '#room-compost .cp-odd{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:11.5px;color:#7c8f6a;}',
    '#room-compost .cp-odd-name{flex:0 0 62px;font-weight:800;color:#5f8f44;}',
    '#room-compost .cp-odd-bar{flex:1 1 auto;height:7px;border-radius:999px;background:#e6f1de;overflow:hidden;}',
    '#room-compost .cp-odd-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#a8cf86,#6fa04a);}',
    '#room-compost .cp-odd-pct{flex:0 0 38px;text-align:right;font-weight:800;color:#5f8f44;}',
    '#room-compost .cp-odd-extra{margin-top:6px;font-size:10.5px;color:#93a583;line-height:1.6;}',
    '#room-compost .cp-got{margin:8px 0 2px;padding:9px 12px;border-radius:14px;background:linear-gradient(180deg,#fffdf2,#fff4d8);box-shadow:inset 0 0 0 1.5px #ffe2a8;font-size:11.5px;color:#9a6b34;line-height:1.6;}',
    '#room-compost .cp-tip{margin:0 4px 10px;font-size:11px;color:#8fa37c;line-height:1.6;}',
    '#room-compost .cp-action{display:block;width:100%;padding:10px;margin:0 0 7px;border-radius:999px;border:0;background:linear-gradient(90deg,#8fc36a,#ffc27a);color:#fff;font-size:13px;font-weight:800;letter-spacing:.05em;box-shadow:0 3px 9px rgba(120,170,90,.36),inset 0 0 0 1.5px rgba(255,255,255,.45);cursor:pointer;font-family:inherit;}',
    '#room-compost .cp-action[disabled]{opacity:.45;box-shadow:none;cursor:default;}',
    '#room-compost .cp-foot{position:relative;display:flex;align-items:center;gap:8px;padding:8px 12px 11px;border-top:2px dashed rgba(168,206,140,.45);background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(246,252,240,.9));}',
    '#room-compost .cp-hint{flex:1 1 auto;min-width:0;font-size:10.5px;line-height:1.4;color:#8fa37c;}',
    '#room-compost .cp-toast{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);max-width:86%;padding:7px 13px;border-radius:999px;background:rgba(60,64,40,.86);color:#fff;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .18s;}',
    '#room-compost .cp-toast.cp-show{opacity:1;}',
    '@media (max-height:640px){#room-compost .cp-head{padding-top:11px;padding-bottom:10px;}}'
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
    if (kind === 'leaf') return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4C11 4 4 8 4 15c0 2 .6 3.6 1.5 5L4 21.5 5.5 23l1.5-1.5C8.4 22.4 10 23 12 23c7 0 8-8 8-19zM12 21c-1.4 0-2.7-.4-3.8-1l9-9a1 1 0 1 0-1.4-1.4l-9 9C6.4 17.5 6 16.3 6 15c0-5.2 4.4-9 12-9-1.6 4.6-4 8.4-6 9z"/></svg>';
    return '';
  }

  function fmtHours(h) {
    var n = Number(h) || 0;
    if (n < 1) return Math.max(1, Math.round(n * 60)) + ' 分钟';
    return n.toFixed(n < 10 ? 1 : 0) + ' 小时';
  }

  /** 肥料定义表 (拿名字用) */
  function catalogFert() {
    var w = global;
    try {
      if (global.parent && global.parent !== global && global.parent.GardenCatalog) w = global.parent;
    } catch (e) { /* 跨域 */ }
    var c = w.GardenCatalog;
    return (c && Array.isArray(c.FERT)) ? c.FERT : [];
  }

  function fertName(key) {
    var list = catalogFert();
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].key === key) return list[i].name;
    }
    return key;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureDom() {
    if (els) return els;
    ensureStyle();

    var root = document.createElement('div');
    root.id = 'room-compost';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '堆肥小屋');

    var backdrop = document.createElement('div');
    backdrop.className = 'cp-backdrop';
    backdrop.addEventListener('click', close);

    var panel = document.createElement('div');
    panel.className = 'cp-panel';

    var head = document.createElement('div');
    head.className = 'cp-head';
    head.innerHTML = '<span class="cp-spark">' + svgIcon('sparkle') + '</span>'
      + '<span class="cp-title">堆肥小屋<small style="font-size:10.5px;font-weight:700;letter-spacing:.14em;margin-left:6px;color:#7c8f6a;-webkit-text-fill-color:#7c8f6a;">COMPOST</small></span>';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cp-close';
    closeBtn.setAttribute('aria-label', '关闭堆肥小屋');
    closeBtn.innerHTML = svgIcon('close');
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'cp-body';

    var foot = document.createElement('div');
    foot.className = 'cp-foot';
    var hint = document.createElement('div');
    hint.className = 'cp-hint';
    hint.textContent = '做菜攒厨余 · 凑够就投料 · 发酵好记得取';
    foot.appendChild(hint);

    var toast = document.createElement('div');
    toast.className = 'cp-toast';

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    root.appendChild(backdrop);
    root.appendChild(panel);
    root.appendChild(toast);
    document.body.appendChild(root);

    els = { root: root, panel: panel, body: body, toast: toast };
    return els;
  }

  function notice(text) {
    ensureDom();
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.classList.add('cp-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('cp-show'); }, 2300);
  }

  // ---------------------------------------------------------------- 渲染

  function render(st) {
    ensureDom();
    lastState = st;
    var body = els.body;
    body.innerHTML = '';

    if (!st) {
      body.innerHTML = '<div class="cp-empty">堆肥箱没连上。<br>回 330 主界面再打开小屋就能用了。</div>';
      return;
    }

    var need = st.scrapPerFert || 3;
    var pct = st.startedAt ? (st.ready ? 1 : Math.max(0, Math.min(1, 1 - (st.remainHours || 0) / (st.hours || 12)))) : 0;

    // ① 厨余存量
    var sec1 = document.createElement('div');
    sec1.className = 'cp-sec';
    sec1.innerHTML = '<div class="cp-sec-head"><span class="cp-ico">' + svgIcon('leaf') + '</span>'
      + '<span class="cp-sec-name">厨余</span>'
      + '<span class="cp-sec-count">上限 ' + (st.cap || 9) + ' 份</span></div>';

    var scrap = document.createElement('div');
    scrap.className = 'cp-scrap';
    scrap.innerHTML = '<div><span class="cp-scrap-num">' + (Number(st.scrap) || 0) + '</span><span class="cp-scrap-unit">份</span></div>'
      + '<div class="cp-scrap-txt">每做一道菜攒 1 份<br>' + (st.scrap >= need ? '够投一次料了' : '还差 ' + (need - st.scrap) + ' 份就能投料') + '</div>';
    sec1.appendChild(scrap);

    var pips = document.createElement('div');
    pips.className = 'cp-pips';
    for (var i = 0; i < need; i += 1) {
      var pip = document.createElement('span');
      pip.className = 'cp-pip' + (i < (Number(st.scrap) || 0) % need || ((Number(st.scrap) || 0) >= need && i < need) ? ' on' : '');
      pips.appendChild(pip);
    }
    sec1.appendChild(pips);
    body.appendChild(sec1);

    // ② 当前发酵
    var sec2 = document.createElement('div');
    sec2.className = 'cp-sec';
    sec2.innerHTML = '<div class="cp-sec-head"><span class="cp-ico">' + svgIcon('leaf') + '</span>'
      + '<span class="cp-sec-name">正在发酵</span></div>';

    var job = document.createElement('div');
    job.className = 'cp-job';
    if (st.startedAt && !st.ready) {
      job.innerHTML = '<div class="cp-job-title">还得等 ' + fmtHours(st.remainHours) + '</div>'
        + '<div class="cp-job-sub">3 份厨余 → 1 份肥（已投料，结果已经定了）</div>';
    } else if (st.ready) {
      job.innerHTML = '<div class="cp-job-title">发酵好了，可以取了</div>'
        + '<div class="cp-job-sub">取一次 → 普通/高速/极速/有机 随机，12% 概率双份</div>';
    } else {
      job.innerHTML = '<div class="cp-job-title">没在发酵</div>'
        + '<div class="cp-job-sub">投 ' + need + ' 份厨余就能开始，' + (st.hours || 12) + ' 小时后随机出 1 份肥</div>';
    }
    var bar = document.createElement('div');
    bar.className = 'cp-bar';
    bar.innerHTML = '<i style="width:' + (pct * 100).toFixed(1) + '%"></i>';
    job.appendChild(bar);
    sec2.appendChild(job);

    // ②.5 概率表 (用户要「投料时就得告知」—— 否则根本不知道有暴击和保底)
    if (st.table && st.table.length) {
      var odds = document.createElement('div');
      odds.className = 'cp-odds';
      var totalW = st.table.reduce(function (a, b) { return a + (Number(b.w) || 0); }, 0) || 1;
      st.table.forEach(function (t) {
        var def = (catalogFert() || []).filter(function (f) { return f.key === t.key; })[0] || { name: t.key, desc: '' };
        var pctW = Math.round((Number(t.w) || 0) / totalW * 100);
        var row = document.createElement('div');
        row.className = 'cp-odd';
        row.innerHTML = '<span class="cp-odd-name">' + escapeHtml(def.name) + '</span>'
          + '<span class="cp-odd-bar"><i style="width:' + pctW + '%"></i></span>'
          + '<span class="cp-odd-pct">' + pctW + '%</span>';
        odds.appendChild(row);
      });
      var extra = document.createElement('div');
      extra.className = 'cp-odd-extra';
      extra.textContent = '🎲 ' + Math.round((Number(st.doubleChance) || 0) * 100)
        + '% 概率双份暴击 · 🔒 连续 ' + (Number(st.pityLimit) || 10)
        + ' 次没出极速/有机，下一炉必出极速（现在已 ' + (Number(st.pityCount) || 0) + ' 次）';
      odds.appendChild(extra);
      sec2.appendChild(odds);
    }
    body.appendChild(sec2);

    // ④ 说明
    var tip = document.createElement('p');
    tip.className = 'cp-tip';
    tip.textContent = '厨余是做饭剩下的 —— 你和 AI 做的菜都算，一道菜一份，自动进这里。';
    body.appendChild(tip);
    if (st.ready && lastResult) {
      var got = document.createElement('div');
      got.className = 'cp-got';
      got.textContent = '上一炉取到：' + lastResult;
      body.appendChild(got);
    }

    // ④ 按钮
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-action';
    if (st.ready) {
      btn.textContent = '取 肥（随机，12% 双份）';
      btn.disabled = busy;
      btn.addEventListener('click', function () {
        busy = true;
        btn.disabled = true;
        Promise.resolve(hostStore().collectCompost()).then(function (r) {
          busy = false;
          if (r && r.ok) {
            var names = (r.items || []).map(fertName).join(' + ');
            lastResult = names + ((r.items && r.items.length > 1) ? '（暴击双份！）' : '');
            notice('取到 ' + lastResult);
          } else notice('还没好');
          return load();
        });
      });
    } else if (st.startedAt) {
      btn.textContent = '发酵中…';
      btn.disabled = true;
    } else if (st.scrap >= need) {
      btn.textContent = '投 料（' + need + ' 份厨余 · 12% 双份暴击）';
      btn.disabled = busy;
      btn.addEventListener('click', function () {
        busy = true;
        btn.disabled = true;
        Promise.resolve(hostStore().startCompost()).then(function (r) {
          busy = false;
          if (r && r.ok) notice('投料了，' + (st.hours || 12) + ' 小时后能取');
          else if (r && r.reason === 'not_enough') notice('厨余不够');
          else notice('投不了');
          return load();
        });
      });
    } else {
      btn.textContent = '厨余不够（还差 ' + (need - st.scrap) + ' 份）';
      btn.disabled = true;
    }
    body.appendChild(btn);
  }

  // ---------------------------------------------------------------- 数据

  function load() {
    ensureDom();
    els.body.innerHTML = '<div class="cp-empty">正在看堆肥箱…</div>';
    var store = hostStore();
    if (!store) {
      render(null);
      return Promise.resolve();
    }
    return Promise.resolve(store.getCompost()).then(function (st) {
      render(st);
    }).catch(function (err) {
      ensureDom();
      els.body.innerHTML = '<div class="cp-empty">堆肥箱打不开…<br>' + String((err && err.message) || err) + '</div>';
    });
  }

  // ---------------------------------------------------------------- 开 / 关

  function open() {
    ensureDom();
    els.root.hidden = false;
    els.panel.classList.remove('cp-anim');
    try { void els.panel.offsetWidth; } catch (e) { /* ignore */ }
    els.panel.classList.add('cp-anim');
    load();
  }

  function close() {
    if (!els) return;
    els.root.hidden = true;
  }

  function isOpen() {
    return !!(els && els.root && !els.root.hidden);
  }

  global.addEventListener('room:open-panel', function (event) {
    var d = event && event.detail;
    if (d && d.panel === 'compost') open();
  });
  global.addEventListener('room:close-panel', function () { close(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && isOpen()) close();
  });

  // ---------------------------------------------------------------- AI 农活 (2026-12-23)
  //
  // 用户:「堆肥这个事既然加上了暴击和保底玩法, 就可以也让 AI 参与进来」
  //   → 堆肥小屋的家具 interactions 里挂 compost_add / compost_collect,
  //     RoomScene 走到旁边会调 onFurnitureAction。

  function onFurnitureAction(detail) {
    if (!detail || detail.furnitureId !== COMPOST_ID) return;
    var action = String(detail.interaction || '');
    var store = hostStore();
    if (!store) return;
    var p = null;
    if (action === 'compost_add') p = store.startCompost();
    else if (action === 'compost_collect') p = store.collectCompost();
    else return;
    Promise.resolve(p).then(function (r) {
      if (detail.scene && typeof detail.scene.publishNotice === 'function') {
        var who = (detail.actor && detail.actor.state && detail.actor.state.displayName) || '他';
        var msg = '没干成';
        if (r && r.ok) {
          if (action === 'compost_add') msg = '投料了，' + ((r.state && r.state.hours) || 12) + ' 小时后能取';
          else {
            var names = ((r && r.items) || []).map(fertName).join(' + ');
            msg = '取到 ' + names + ((r.items && r.items.length > 1) ? '，暴击双份' : '');
          }
        } else if (r && r.reason === 'not_enough') msg = '厨余不够，投不了料';
        else if (r && r.reason === 'not_ready') msg = '还在发酵，取不了';
        else if (r && r.reason === 'already_fermenting') msg = '正在发酵，不用重复投';
        detail.scene.publishNotice(who + msg);
      }
      if (detail.actor && detail.scene && typeof detail.scene.restoreActorFootAnchor === 'function') {
        detail.scene.restoreActorFootAnchor(detail.actor);
      }
    }).catch(function (err) { console.warn('[堆肥] AI 操作失败', err); });
  }

  global.RoomCompost = {
    open: open,
    close: close,
    isOpen: isOpen,
    reload: load,
    render: render,
    onFurnitureAction: onFurnitureAction,
    /** 给提示词/AI 用的现状 */
    status: function () {
      var store = hostStore();
      if (!store) return Promise.resolve(null);
      return Promise.resolve(store.getCompost());
    }
  };
})(typeof window !== 'undefined' ? window : this);
