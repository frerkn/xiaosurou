// ============================================================
// room-sandbox/room/room-cook.js
// 厨房做菜 (S3 · 2026-12-20)
//
// 【用户原话】
//   「作物收获以后能不能进冰箱库存, 进了库存以后 AI 能不能知道用冰箱里的
//     物资做菜? 他会根据物资搭配菜谱吗? 当然, 菜谱不严格按照有的蔬菜,
//     只要用上种的蔬菜就行, 使用了其他的没种调料其他的可以不去计较默认是买的,
//     菜用掉以后库存会减少吗?」
//
//    「菜谱不要固定…让 AI 也可以自己决定菜谱, 反正用冰箱里的主料就行,
//      别的配料默认有」
//
// 【职责】
//   ① describeStatus()   —— 库存 + 现在能做什么菜 (给 AI 看)
//   ② onFurnitureAction()—— 人已经走到橱柜旁边了, 这里【真的做菜】
//   ③ cookFree()         —— AI 自己报菜名和用料 (菜谱不固定)
//
// ⚠️ 库存读写全在宿主的 GardenStore (modules/garden-store.js),
//    这里只做「沙盒这一侧」的衔接, 不另存一份。
// ============================================================

(function (global) {
  'use strict';

  var PLOT_ID = 'garden-veg-plot-1';
  var CABINET_ID = 'home-kitchen-cabinet-1';

  // ---------------------------------------------------------------- 宿主接口

  /** 宿主的库存库 (330 那边的 window.GardenStore) */
  function hostStore() {
    var w = (typeof window !== 'undefined') ? window : global;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) return w.parent.GardenStore;
    } catch (e) { /* 跨域就用自己的 */ }
    return w.GardenStore || null;
  }

  function hostCatalog() {
    var w = (typeof window !== 'undefined') ? window : global;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenCatalog) return w.parent.GardenCatalog;
    } catch (e) { /* ignore */ }
    return w.GardenCatalog || null;
  }

  // ---------------------------------------------------------------- AI 视角

  /**
   * 库存 + 能做哪些菜 —— 给 AI 看的文字。
   *
   * 【为什么必须有】以前提示词里【完全没有库存】——
   *   AI 不知道冰箱里有番茄, 就永远不会说「我做个番茄炒蛋」。
   *
   * @returns {Promise<string>} 空串 = 读不到库
   */
  function describeStatus() {
    var store = hostStore();
    var cat = hostCatalog();
    if (!store || typeof store.inventoryBrief !== 'function') return Promise.resolve('');

    return Promise.all([
      store.inventoryBrief(),
      (typeof store.cookable === 'function') ? store.cookable() : Promise.resolve([]),
      (typeof store.getLastCook === 'function') ? store.getLastCook() : Promise.resolve(null),
    ]).then(function (res) {
      var items = res[0] || [];
      var dishes = res[1] || [];
      var lastCook = res[2] || null;
      if (!items.length) {
        return '【冰箱里的东西】\n- 冰箱现在是空的 —— 去花园种点菜, 熟了收下来就进冰箱了。\n'
          + '（没有菜的时候做不了饭。）';
      }

      var lines = ['【冰箱里的东西】(做菜的原料从这里出)'];
      items.forEach(function (it) {
        lines.push('- ' + (it.name || it.key) + '（' + it.key + '）× ' + (Number(it.qty) || 0));
      });

      var okList = dishes.filter(function (d) { return d.ok; });
      if (okList.length) {
        lines.push('');
        lines.push('【照着菜谱现在能做的】(也可以不用菜谱, 自己报菜名和用料)');
        okList.forEach(function (d) {
          lines.push('- ' + d.name + '（' + d.key + '）');
        });
      }

      lines.push('');
      lines.push('【做菜怎么报】');
      lines.push('  · 照菜谱做: {"type":"room_action","action":"use","furniture_id":"'
        + CABINET_ID + '","interaction":"cook","recipe":"菜谱key"}');
      lines.push('  · 自己配菜: {"type":"room_action","action":"use","furniture_id":"'
        + CABINET_ID + '","interaction":"cook","dish":"番茄炒蛋","ingredients":["veg_tomato","pantry_egg"]}');
      lines.push('  ⚠️ 自己配菜时 ingredients 里【至少写一样冰箱里真有的】当主料;');
      lines.push('     没写的配料（油盐酱醋糖蛋姜葱奶米这些）默认家里有, 不用写。');
      lines.push('  ⚠️ 用料写上面括号里的 itemKey 最稳; 写中文名（鲫鱼）也行,');
      lines.push('     写「鱼」「新鲜的鱼」这种泛称也认（会按冰箱里有的那一种扣）。');
      lines.push('  ⚠️ 做完会从冰箱里扣掉写的那些料, 冰箱数量会减少。');
      // 2026-12-24: 把「上一道菜的结果」写给 AI —— 用户实测它做失败了三次还在重复同一句。
      if (lastCook) {
        var ago = Math.max(0, Math.round((Date.now() - (Number(lastCook.at) || 0)) / 1000));
        var when = (ago <= 90) ? '刚刚' : (ago + ' 秒前');
        if (lastCook.ok) {
          lines.push('【你上一道菜】' + when + '做好了「' + (lastCook.name || '菜')
            + '」, 用料 ' + ((lastCook.used && lastCook.used.length) ? lastCook.used.join('、') : '（没扣料）')
            + ' 已经从冰箱扣掉了, 厨余 +1。');
        } else if (lastCook.reason === 'short') {
          lines.push('【你上一道菜】' + when + '【没做成】—— 缺 ' + ((lastCook.missing || []).join('、') || '主料')
            + '。冰箱里现在没有这些, 换一样真有的料, 或者先别做。');
        } else if (lastCook.reason === 'no_stock') {
          lines.push('【你上一道菜】' + when + '【没做成】—— 报的用料（' + ((lastCook.missing || []).join('、') || '未知')
            + '）在冰箱里一样都没有。');
        } else if (lastCook.reason === 'no_ingredients') {
          lines.push('【你上一道菜】' + when + '【没做成】—— 你只报了菜名, 没报 ingredients。'
            + '必须带上 ingredients（至少一样冰箱里真有的, 用上面括号里的 itemKey）。');
        } else {
          lines.push('【你上一道菜】' + when + '【没做成】（' + (lastCook.reason || '未知原因') + '）。');
        }
        lines.push('  → 上一道菜已经结束了, 别再重复同一句; 要么换料重做, 要么做别的。');
      }
      return lines.join('\n');
    }).catch(function () {
      return '';
    });
  }

  // ---------------------------------------------------------------- 做菜

  /** 自由做菜 (AI 报菜名 + 用料) */
  function cookFree(dishName, ingredients) {
    var store = hostStore();
    if (!store || typeof store.cookFree !== 'function') {
      return Promise.resolve({ ok: false, reason: 'store_unavailable' });
    }
    return Promise.resolve(store.cookFree(dishName, ingredients));
  }

  /** 照固定菜谱做 */
  function cookRecipe(recipeKey) {
    var store = hostStore();
    if (!store || typeof store.cook !== 'function') {
      return Promise.resolve({ ok: false, reason: 'store_unavailable' });
    }
    return Promise.resolve(store.cook(recipeKey));
  }

  /**
   * 橱柜的「做饭」。
   *
   * detail 形状:
   *   { interaction:'cook', recipe?:'dish_tomato_egg' }
   *   { interaction:'cook', dish:'番茄炒蛋', ingredients:['veg_tomato', ...] }
   *   { interaction:'cook' }                        → 弹面板让用户自己选
   *
   * ⚠️ 2026-12-24 改了【没指定菜谱】时的行为:
   *   用户原话:「那个自动做第一道菜我不喜欢, 要自己决定做什么菜」
   *   +「把橱柜『做饭』改成弹冰箱那个面板（库存+菜谱+做一份）, 选完直接出菜不走动」
   *   → 以前是 cookable().filter(ok)[0] 挑第一道直接做掉, 用户根本没参与决策。
   *   → 现在改成弹面板, 让用户自己点「做一份」。
   *
   * AI 那条路不受影响: 它会带 recipe 或 dish+ingredients 过来
   *   (见 room-proactive 的 formatCookStatus), 那种情况照样直接做 ——
   *   AI 本来就该自己决定做什么。
   */
  function onFurnitureAction(detail) {
    if (!detail) return Promise.resolve({ ok: false, reason: 'no_detail' });
    if (detail.furnitureId !== CABINET_ID) return Promise.resolve({ ok: false, reason: 'not_cabinet' });
    if (String(detail.interaction || '') !== 'cook') return Promise.resolve({ ok: false, reason: 'not_cook' });

    // ── 用户点了「做饭」但没说要做什么 → 弹面板让他自己选 ──
    // ⚠️ 2026-12-24: 只有【用户自己点】才弹面板。AI 那条路如果只报了菜名没报用料,
    //    以前也会去弹面板 —— 可面板是给用户点的, AI 根本看不到, 于是它「做」了三次
    //    什么都发生 (用户实测: 鱼还在冰箱里, 厨余也没产生)。
    //    现在 AI 这条路直接判失败 + 说清原因, 它才知道要补 ingredients。
    if (!detail.recipe && !(detail.dish && detail.ingredients)) {
      var actorId0 = (detail.actor && detail.actor.state && detail.actor.state.id) || '';
      var isUser = !actorId0 || actorId0 === 'owner';
      if (isUser) {
        var scene0 = detail.scene;
        if (scene0 && typeof scene0.openFurniturePanel === 'function') {
          // 复用冰箱那个面板 (库存分区 + 菜谱列表 + 「做一份」)。
          // ⚠️ panel 名传 'fridge' —— 面板自己按 furnitureId 读库存, 跟点冰箱一样。
          scene0.openFurniturePanel(detail.furnitureId, 'fridge');
          return Promise.resolve({ ok: true, reason: 'opened_panel' });
        }
        return Promise.resolve({ ok: false, reason: 'panel_unavailable' });
      }
      var whoName = (detail.actor && detail.actor.state && detail.actor.state.displayName) || '他';
      if (detail.scene && typeof detail.scene.publishNotice === 'function') {
        detail.scene.publishNotice(whoName + '想做饭，但没说要放什么料');
      }
      return Promise.resolve({ ok: false, reason: 'no_ingredients' });
    }

    var run;
    if (detail.recipe) {
      run = cookRecipe(detail.recipe);
    } else {
      run = cookFree(detail.dish, detail.ingredients);
    }
    var store = hostStore();

    return Promise.resolve(run).then(function (r) {
      // 2026-12-24: 记下结果 —— AI 得知道自己上一道菜成没成 (不然它一直重复同一句)
      if (store && typeof store.recordLastCook === 'function') {
        try { store.recordLastCook(r); } catch (e) { /* ignore */ }
      }
      var scene = detail.scene;
      if (scene && typeof scene.publishNotice === 'function') {
        var who = (detail.actor && detail.actor.state && detail.actor.state.displayName) || '他';
        if (r && r.ok) {
          scene.publishNotice(who + '做好了「' + (r.name || r.dish) + '」');
        } else if (r && r.reason === 'no_stock') {
          scene.publishNotice(who + '想做饭，但冰箱里没有能用的料');
        } else if (r && r.missing && r.missing.length) {
          scene.publishNotice(who + '想做饭，但缺 ' + r.missing.join('、'));
        } else {
          scene.publishNotice(who + '没做成饭');
        }
      }
      return r;
    }).catch(function (err) {
      return { ok: false, reason: String((err && err.message) || err) };
    });
  }

  global.RoomCook = {
    describeStatus: describeStatus,
    onFurnitureAction: onFurnitureAction,
    cookFree: cookFree,
    cookRecipe: cookRecipe,
    CABINET_ID: CABINET_ID
  };
})(typeof window !== 'undefined' ? window : globalThis);
