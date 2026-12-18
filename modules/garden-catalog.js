// ============================================================
// modules/garden-catalog.js
// 花园小屋二期 · 品种库（单一真相源）  v0.0.1 · 2026-12-18
// ============================================================
//
// 【为什么要有这个文件】
//   库存 / 作物 / 菜谱 / 插花 / 钓鱼记录 / AI 提示词 全部引用同一批 itemKey。
//   如果这些 key 分散在好几个文件里, 迟早对不上（沙盒那份和宿主那份不同步 = 最典型的坑）。
//   → 所以: 全部品种只在这里定义一次, 沙盒要的子集由宿主下发（不另存一份 JSON）。
//
// 【key 规范】<类别>_<英文小写>, 全小写下划线, 不含中文。
//   veg_ / fruit_ / flower_ / fish_ / dish_ / arr_ / seed_ / pantry_
//   ⚠️ key 一旦定下不能改 —— 改了 = 全库数据作废（库存/作物/菜谱都引用它）。
//
// 【加一个品种要做什么】
//   ① 在下面加一条配置 ② 加它的贴图 ③ 完成。
//   **代码一行不用改** —— 这就是「库规划一次到位」的意义。
//
// ============================================================

(function () {
  'use strict';

  // ============================================================
  // 1. 库存物品（作物 / 花卉 / 鱼 / 成品 / 常备）
  // ============================================================

  /**
   * 蔬菜 / 水果 / 花卉 —— 统称「作物」
   * growHours  : 从播种到成熟的真实小时数（页面关了也照长）
   * regrow     : **总共能收几次**（1 = 一次性, 收完这块地就空了; 2 = 收完回到幼苗还能再收一次）
   * yield      : 每次收获产出几个
   * stages     : 阶段贴图状态名（seed 种子 / sprout 幼苗 / ripe 成熟）
   * regrowRatio: 重复收获一轮需要原时间的比例（0.5 = 一半时间）
   */
  const CROPS = [
    { key: 'veg_lettuce',    name: '生菜',   cat: 'veg',   growHours: 2,  regrow: 2, yield: 1, regrowRatio: 0.5, desc: '最快的一茬，两小时就能收' },
    { key: 'fruit_strawberry', name: '草莓', cat: 'fruit', growHours: 3,  regrow: 3, yield: 2, regrowRatio: 0.5, desc: '一株能连着摘三回，每次两个' },
    { key: 'flower_daisy',   name: '雏菊',   cat: 'flower', growHours: 4,  regrow: 2, yield: 1, regrowRatio: 0.5, desc: '插花最省事的花' },
    { key: 'veg_tomato',     name: '番茄',   cat: 'veg',   growHours: 5,  regrow: 3, yield: 2, regrowRatio: 0.5, desc: '菜谱主力食材' },
    { key: 'flower_tulip',   name: '郁金香', cat: 'flower', growHours: 5,  regrow: 1, yield: 1, regrowRatio: 0.5, desc: '单枝也好看' },
    { key: 'veg_chili',      name: '辣椒',   cat: 'veg',   growHours: 6,  regrow: 2, yield: 2, regrowRatio: 0.5, desc: '做辣椒酱' },
    { key: 'flower_rose',    name: '玫瑰',   cat: 'flower', growHours: 7,  regrow: 2, yield: 1, regrowRatio: 0.5, desc: '插花最贵的一支' },
    { key: 'veg_carrot',     name: '胡萝卜', cat: 'veg',   growHours: 8,  regrow: 1, yield: 1, regrowRatio: 0.5, desc: '一次性，凉拌/配菜' },
    { key: 'flower_lavender', name: '薰衣草', cat: 'flower', growHours: 9,  regrow: 2, yield: 1, regrowRatio: 0.5, desc: '紫调，做香包' },
    { key: 'veg_corn',       name: '玉米',   cat: 'veg',   growHours: 10, regrow: 1, yield: 2, regrowRatio: 0.5, desc: '一次性但给两个' },
    { key: 'flower_sunflower', name: '向日葵', cat: 'flower', growHours: 12, regrow: 1, yield: 1, regrowRatio: 0.5, desc: '最大的一支' },
    { key: 'veg_pumpkin',    name: '南瓜',   cat: 'veg',   growHours: 12, regrow: 1, yield: 1, regrowRatio: 0.5, desc: '最慢，压轴作物' },
  ];

  /**
   * 鱼种
   * shadow : 鱼影档（small / mid / big / huge）—— 看影子猜鱼种, 影子越大越难钓
   * time   : 出没时段（day 全天 / morning 早 / noon 中 / evening 晚 / night 夜）
   * aiRate : AI 钓的基础成功率（0~1）
   * size   : 尺寸范围 cm（记进钓鱼记录, 用来算「最大的一条」）
   */
  const FISH = [
    { key: 'fish_crucian',  name: '鲫鱼',   cat: 'fish', shadow: 'small', time: 'day',     aiRate: 0.85, sizeMin: 10, sizeMax: 18, desc: '小影子的入门鱼' },
    { key: 'fish_carp',     name: '鲤鱼',   cat: 'fish', shadow: 'mid',   time: 'day',     aiRate: 0.70, sizeMin: 20, sizeMax: 45, desc: '中影子，什么时段都在' },
    { key: 'fish_catfish',  name: '鲶鱼',   cat: 'fish', shadow: 'mid',   time: 'night',   aiRate: 0.60, sizeMin: 30, sizeMax: 60, desc: '晚上才出来' },
    { key: 'fish_bass',     name: '鲈鱼',   cat: 'fish', shadow: 'big',   time: 'morning', aiRate: 0.50, sizeMin: 25, sizeMax: 40, desc: '大影子，早晚出没' },
    { key: 'fish_snapper',  name: '鲷鱼',   cat: 'fish', shadow: 'big',   time: 'noon',    aiRate: 0.45, sizeMin: 20, sizeMax: 35, desc: '大影子，中午出没' },
    { key: 'fish_tuna',     name: '金枪鱼', cat: 'fish', shadow: 'huge',  time: 'night',   aiRate: 0.30, sizeMin: 60, sizeMax: 120, desc: '特大影子，夜里才有' },
  ];

  /**
   * 厨房常备 —— **不占库存、不扣数量**，只是菜谱里可以写的东西。
   * 没有这一层, 菜谱只能是「水果拼盘」那种不像菜的组合（没油没盐没蛋做不了番茄炒蛋）。
   * 校验规则: AI 发明菜谱时, pantry_* 跳过「库存里必须有」的检查。
   */
  const PANTRY = [
    { key: 'pantry_oil',     name: '食用油' },
    { key: 'pantry_salt',    name: '食盐' },
    { key: 'pantry_sugar',   name: '白糖' },
    { key: 'pantry_soy',     name: '酱油' },
    { key: 'pantry_vinegar', name: '醋' },
    { key: 'pantry_rice',    name: '米饭' },
    { key: 'pantry_egg',     name: '鸡蛋' },
    { key: 'pantry_ginger',  name: '姜' },
    { key: 'pantry_scallion', name: '葱' },
    { key: 'pantry_milk',    name: '牛奶' },
  ];

  // ============================================================
  // 2. 初始菜谱（AI 发明的新菜也进同一张表）
  // ============================================================

  const RECIPES = [
    { key: 'dish_lettuce_salad', name: '生菜沙拉',
      ingredients: [{ itemKey: 'veg_lettuce', qty: 2 }, { itemKey: 'veg_tomato', qty: 1 },
                    { itemKey: 'pantry_oil', qty: 1 }, { itemKey: 'pantry_salt', qty: 1 },
                    { itemKey: 'pantry_vinegar', qty: 1 }],
      steps: '生菜洗净撕块，番茄切块，一起拌，淋油加盐和醋。' },
    { key: 'dish_tomato_egg', name: '番茄炒蛋',
      ingredients: [{ itemKey: 'veg_tomato', qty: 2 }, { itemKey: 'pantry_egg', qty: 1 },
                    { itemKey: 'pantry_oil', qty: 1 }, { itemKey: 'pantry_salt', qty: 1 }],
      steps: '鸡蛋打散炒熟盛出，番茄下锅炒出汁，回锅翻炒加盐。' },
    { key: 'dish_tomato_soup', name: '番茄蛋汤',
      ingredients: [{ itemKey: 'veg_tomato', qty: 1 }, { itemKey: 'pantry_egg', qty: 1 },
                    { itemKey: 'pantry_salt', qty: 1 }, { itemKey: 'pantry_scallion', qty: 1 }],
      steps: '番茄切块煮软，淋入蛋液成蛋花，撒葱花加盐。' },
    { key: 'dish_fruit_salad', name: '水果拼盘',
      ingredients: [{ itemKey: 'fruit_strawberry', qty: 2 }, { itemKey: 'veg_lettuce', qty: 1 }],
      steps: '草莓洗净对半切，生菜垫底，摆好即可。' },
    { key: 'dish_strawberry_jam', name: '草莓酱',
      ingredients: [{ itemKey: 'fruit_strawberry', qty: 3 }, { itemKey: 'pantry_sugar', qty: 1 }],
      steps: '草莓切碎加糖，小火熬到浓稠放凉。' },
    { key: 'dish_cold_carrot', name: '凉拌胡萝卜',
      ingredients: [{ itemKey: 'veg_carrot', qty: 2 }, { itemKey: 'pantry_vinegar', qty: 1 },
                    { itemKey: 'pantry_salt', qty: 1 }, { itemKey: 'pantry_oil', qty: 1 }],
      steps: '胡萝卜擦丝，加盐腌一会儿挤掉水，拌醋和油。' },
    { key: 'dish_corn_soup', name: '玉米浓汤',
      ingredients: [{ itemKey: 'veg_corn', qty: 2 }, { itemKey: 'pantry_milk', qty: 1 },
                    { itemKey: 'pantry_salt', qty: 1 }],
      steps: '玉米粒加少量水煮烂打碎，倒牛奶再煮开，加盐调味。' },
    { key: 'dish_chili_sauce', name: '辣椒酱',
      ingredients: [{ itemKey: 'veg_chili', qty: 3 }, { itemKey: 'pantry_oil', qty: 1 },
                    { itemKey: 'pantry_soy', qty: 1 }, { itemKey: 'pantry_sugar', qty: 1 }],
      steps: '辣椒切碎，小火炒出红油，加酱油和糖熬稠。' },
    { key: 'dish_pumpkin_congee', name: '南瓜粥',
      ingredients: [{ itemKey: 'veg_pumpkin', qty: 1 }, { itemKey: 'pantry_rice', qty: 1 },
                    { itemKey: 'pantry_sugar', qty: 1 }],
      steps: '南瓜切块和米一起熬成粥，出锅前加糖。' },
    { key: 'dish_grilled_corn', name: '烤玉米',
      ingredients: [{ itemKey: 'veg_corn', qty: 2 }, { itemKey: 'pantry_oil', qty: 1 },
                    { itemKey: 'pantry_salt', qty: 1 }],
      steps: '玉米刷油撒盐，烤到焦香。' },
    { key: 'dish_steamed_fish', name: '清蒸鱼',
      ingredients: [{ itemKey: 'ANY_FISH', qty: 1 }, { itemKey: 'pantry_ginger', qty: 1 },
                    { itemKey: 'pantry_scallion', qty: 1 }, { itemKey: 'pantry_soy', qty: 1 }],
      steps: '鱼身划刀铺姜片，水开上锅蒸，淋酱油。',
      anyFish: true },
    { key: 'dish_fish_soup', name: '鱼汤',
      ingredients: [{ itemKey: 'ANY_FISH', qty: 1 }, { itemKey: 'pantry_ginger', qty: 1 },
                    { itemKey: 'pantry_salt', qty: 1 }],
      steps: '鱼煎一下，加姜片和热水煮成奶白汤，加盐。',
      anyFish: true },
    { key: 'dish_sweet_sour_fish', name: '糖醋鱼',
      ingredients: [{ itemKey: 'fish_carp', qty: 1 }, { itemKey: 'pantry_vinegar', qty: 1 },
                    { itemKey: 'pantry_sugar', qty: 1 }, { itemKey: 'pantry_soy', qty: 1 }],
      steps: '鱼煎至两面金黄，倒糖醋酱油汁，收汁出锅。' },
  ];

  // ============================================================
  // 3. 花束（插花成品）
  // ============================================================

  const BOUQUETS = [
    { key: 'arr_daisy_bouquet',    name: '小雏菊束',   flowers: [{ itemKey: 'flower_daisy', qty: 3 }] },
    { key: 'arr_tulip_bouquet',    name: '郁金香束',   flowers: [{ itemKey: 'flower_tulip', qty: 3 }] },
    { key: 'arr_rose_bouquet',     name: '玫瑰花束',   flowers: [{ itemKey: 'flower_rose', qty: 1 }, { itemKey: 'flower_daisy', qty: 2 }] },
    { key: 'arr_lavender_bouquet', name: '薰衣草束',   flowers: [{ itemKey: 'flower_lavender', qty: 3 }] },
    { key: 'arr_sunflower_bouquet', name: '向日葵束',   flowers: [{ itemKey: 'flower_sunflower', qty: 1 }, { itemKey: 'flower_daisy', qty: 2 }] },
    { key: 'arr_mixed_bouquet',    name: '混搭花束',   flowers: [], anyFlowers: 3 },
  ];

  // ============================================================
  // 4. 派生索引
  // ============================================================

  const ITEMS = Object.create(null);
  CROPS.forEach(c => { ITEMS[c.key] = c; });
  FISH.forEach(f => { ITEMS[f.key] = f; });
  PANTRY.forEach(p => { ITEMS[p.key] = Object.assign({ cat: 'pantry' }, p); });
  RECIPES.forEach(r => { ITEMS[r.key] = Object.assign({ cat: 'dish' }, r); });
  BOUQUETS.forEach(b => { ITEMS[b.key] = Object.assign({ cat: 'arr' }, b); });

  const CAT_NAME = {
    veg: '蔬菜', fruit: '水果', flower: '花卉', fish: '鱼',
    dish: '成品菜', arr: '插花', pantry: '常备', seed: '种子',
  };

  // ============================================================
  // 5. 对外 API
  // ============================================================

  const api = {
    CROPS, FISH, PANTRY, RECIPES, BOUQUETS, ITEMS, CAT_NAME,

    /** 取物品定义（没有就返回 null） */
    getItem(key) { return ITEMS[key] || null; },

    /** 取中文名（未知 key 原样返回 —— AI 造的菜 key 是 dish_xxx 这类动态的） */
    name(key) { return (ITEMS[key] && ITEMS[key].name) || key; },

    /** 是不是厨房常备（不占库存） */
    isPantry(key) { return !!(ITEMS[key] && ITEMS[key].cat === 'pantry'); },

    /** 某个类别的全部物品 */
    byCat(cat) {
      return Object.keys(ITEMS).map(k => ITEMS[k]).filter(it => it.cat === cat);
    },

    /** 能种的东西（菜果 + 花） */
    plantable() { return CROPS.slice(); },

    /** 地块 id（跟 garden/initial-state.json 里的家具 id 对上） */
    PLOTS: {
      veg: 'garden-veg-plot-1',
      flower: 'garden-flower-plot-1',
    },

    /**
     * 给沙盒的子集 —— 沙盒要画作物贴图、显示中文名、算剩余生长时间。
     * ⚠️ 只发沙盒真正用得上的字段, 别把菜谱/花束整包发过去（沙盒用不上）。
     */
    catalogForSandbox() {
      return {
        crops: CROPS.map(c => ({
          key: c.key, name: c.name, cat: c.cat,
          growHours: c.growHours, regrow: c.regrow, yield: c.yield,
          regrowRatio: c.regrowRatio, stages: ['seed', 'sprout', 'ripe'],
        })),
      };
    },

    /**
     * 算一株作物现在处于哪个阶段 + 还剩多少小时。
     * ⚠️ 纯函数, 不依赖页面开着 —— 生长按时间戳算, 关掉页面照长。
     *
     * @param {object} cropRow  crops 表的一行:
     *        {itemKey, plantedAt, lastHarvestAt, wateredAt, harvestCount}
     * @param {number} now     当前时间戳(ms)
     */
    stageOf(cropRow, now) {
      const def = cropRow && ITEMS[cropRow.itemKey];
      if (!def || typeof def.growHours !== 'number') {
        return { stage: 'seed', remainHours: 0, elapsedHours: 0, done: false, def: null };
      }

      // ── 本轮从什么时候开始 ──
      //   第 1 轮: 从播种算。
      //   第 2 轮及以后 (可重复收获): 从【上次收获】算, 而且只按原时间的 regrowRatio 算。
      //   ⚠️ 这里必须用 lastHarvestAt —— 用 plantedAt 的话, 收完之后 elapsed 会一直 >= base,
      //      作物会永远停在「成熟」, 永远不会回到幼苗继续长第二轮。
      const done = cropRow.harvestCount || 0;
      // regrow = 总共能收几次 (1 = 一次性, 收完这块地就空了)
      // 已经收满 -> 这一株结束了, 地块视为空
      if (def.regrow >= 1 && done >= def.regrow) {
        return {
          stage: 'gone', def,
          remainHours: 0, elapsedHours: 0, cycleHours: 0,
          done: true, regrowCycle: false, harvestsLeft: 0,
        };
      }
      // 第 2 轮及以后 (可重复收获): 从【上次收获】算, 而且只按原时间的 regrowRatio 算
      const isRegrow = done > 0;
      const cycleStart = isRegrow ? (cropRow.lastHarvestAt || cropRow.plantedAt || now)
                                 : (cropRow.plantedAt || now);
      const cycleHours = isRegrow ? def.growHours * (def.regrowRatio || 0.5) : def.growHours;

      // ── 浇水: 浇水那一刻的【剩余时间】×0.7 ──
      //   ⚠️ 别写成「进度 ×0.7」—— 那是两回事, 会越浇越慢 (实测: 浇完反而剩得更久)。
      //   正确算法: 先把剩余时间走到浇水那一刻, 把剩余打七折, 再走完剩下的时间。
      //   同一格 6 小时内只能浇一次, 所以浇水记录是一个时间戳数组。
      const WATER_COOLDOWN_H = 6;
      const WATER_FACTOR = 0.7;
      let remainH = cycleHours;
      let cursor = cycleStart;
      const waters = Array.isArray(cropRow.waterings) ? cropRow.waterings.slice().sort((a, b) => a - b) : [];
      for (const w of waters) {
        if (w <= cursor) continue;      // 早于本轮开始的浇水(上一轮浇的) 不算
        if (w > now) break;             // 未来的浇水不算 (w == now 的算, 刚浇的)
        remainH = Math.max(0, remainH - (w - cursor) / 3600000);
        remainH *= WATER_FACTOR;        // ← 剩余时间打七折
        cursor = w;
      }
      remainH = Math.max(0, remainH - (now - cursor) / 3600000);
      const elapsedH = cycleHours - remainH;

      const SPROUT_AT = 0.35; // 35% 之前是种子, 之后是幼苗
      let stage;
      if (elapsedH >= cycleHours) stage = 'ripe';
      // ⚠️ 重复收获轮最低只到「幼苗」—— 收完回到幼苗, 不会退回种子。
      else if (isRegrow || elapsedH >= cycleHours * SPROUT_AT) stage = 'sprout';
      else stage = 'seed';

      return {
        stage, def,
        remainHours: Math.max(0, remainH),
        elapsedHours: elapsedH,
        cycleHours,
        done: elapsedH >= cycleHours,
        // 这一轮是不是「重复收获轮」(收完还能再长)
        regrowCycle: isRegrow,
        // 还能再收几次
        harvestsLeft: Math.max(0, (def.regrow || 1) - done),
        // 能不能浇水 (同一格 6 小时冷却)
        canWater: waters.length === 0
          || (now - waters[waters.length - 1]) / 3600000 >= WATER_COOLDOWN_H,
      };
    },
  };

  window.GardenCatalog = api;
  // 给别的模块用（模块之间不共享作用域, 但 window 是共享的）
  if (typeof globalThis !== 'undefined') globalThis.GardenCatalog = api;
})();
