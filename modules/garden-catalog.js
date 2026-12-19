// ============================================================
// modules/garden-catalog.js
// 花园小屋二期 · 品种库（单一真相源）  v0.0.5 · 2026-12-19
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
// 【v0.0.2 生长节奏重做 (2026-12-18)】
//   用户反馈: 「你这两小时就熟了, 一天不得收多少菜? 你去看看 QQ 农场是怎么个长法」。
//   → 按 QQ 农场的真实机制重做, 三个改动:
//     ① 阶段从 3 段 (种子/幼苗/成熟) 改成 5 段:
//        发芽 → 小叶 → 大叶 → 开花 → 成熟
//        (QQ 农场就是 5 段, 每段都要单独等几小时)
//     ② 时间从「2~12 小时」拉到 QQ 农场的量级:
//        普通菜 10~22 小时, 花 17~61 小时。
//        参照值: 白萝卜10 胡萝卜13 玉米14 番茄17 辣椒20 南瓜22
//                草莓24 苹果21 小雏菊17 粉玫瑰28 郁金香52 薰衣草61
//     ③ 浇水从「剩余 ×0.7」改成「每阶段限浇一次, 每次该阶段剩余 ×0.9」
//        (原设计太猛: 一浇就省掉三成时间, 10 小时的菜直接变 7 小时, 节奏全乱)
//
// 【每个品种要做什么】
//   ① 在下面加一条配置 ② 加它的贴图 ③ 完成。
//   **代码一行不用改** —— 这就是「库规划一次到位」的意义。
//
// ============================================================

(function () {
  'use strict';

  // ============================================================
  // 0. 生长阶段（5 段）
  // ============================================================

  /** 阶段 key, 顺序 = 时间顺序 */
  const STAGE_KEYS = ['sprout', 'leaf', 'bigleaf', 'bloom', 'ripe'];

  /** 阶段中文名（UI 直接用） */
  const STAGE_NAMES = {
    sprout: '发芽',
    leaf: '小叶',
    bigleaf: '大叶',
    bloom: '开花',
    ripe: '成熟',
  };

  /**
   * 五个阶段的时长比例。
   * ⚠️ 不是拍脑袋 —— 是拿 QQ 农场的真实数据反推的:
   *   南瓜 3/4/5/5/5 = 22h  →  0.136 / 0.182 / 0.227 / 0.227 / 0.227
   *   青葫芦 6/6/6/7/7 = 32h →  0.188 / 0.188 / 0.188 / 0.219 / 0.219
   *   花儿朵朵 15×5 = 75h   →  五段一样长
   * 取中间值 → 早段短一点, 后段长一点。
   * 用 splitStages(22) 能算出 3/4/5/5/5, 和 QQ 农场的南瓜一模一样。
   */
  const STAGE_RATIO = [0.16, 0.19, 0.22, 0.215, 0.215];

  /**
   * 把总时长拆成 5 个阶段的整小时数（最大余数法, 保证加起来 == 总时长）。
   * 纯函数, 不依赖页面。
   */
  function splitStages(total) {
    const t = Math.max(0, Number(total) || 0);
    if (t <= 0) return [0, 0, 0, 0, 0];
    const raw = STAGE_RATIO.map((r) => r * t);
    const base = raw.map((x) => Math.floor(x));
    let rest = t - base.reduce((a, b) => a + b, 0);
    const order = raw
      .map((x, i) => ({ frac: x - base[i], idx: i }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < order.length && rest > 0; i += 1) {
      base[order[i].idx] += 1;
      rest -= 1;
    }
    return base;
  }

  /** 重复收获轮的时间比例（QQ 农场「再熟时间」≈ 初熟 × 0.42~0.46, 取 0.44） */
  const REGROW_RATIO = 0.44;

  /** 浇水折扣: 每次浇完, 该阶段剩余时间 ×0.9（每阶段限浇一次） */
  const WATER_FACTOR = 0.9;

  // ============================================================
  // 1. 库存物品（作物 / 花卉 / 鱼 / 成品 / 常备）
  // ============================================================

  /**
   * 蔬菜 / 水果 / 花卉 —— 统称「作物」
   * growHours  : 从播种到成熟的真实小时数（页面关了也照长）
   * stageHours : 五个阶段各多少小时（不填就按 STAGE_RATIO 自动拆）
   * regrow     : **总共能收几次**（1 = 一次性, 收完这块地就空了; 2 = 收完回到幼苗还能再收一次）
   * yield      : 每次收获产出几个
   * regrowRatio: 重复收获一轮需要原时间的比例（默认 0.44）
   */
  const CROPS = [
    { key: 'veg_lettuce',    name: '生菜',   cat: 'veg',   growHours: 10, regrow: 2, yield: 1, desc: '最快的一茬，10 小时能收' },
    { key: 'veg_carrot',     name: '胡萝卜', cat: 'veg',   growHours: 13, regrow: 1, yield: 1, desc: '一次性，凉拌/配菜' },
    { key: 'veg_corn',       name: '玉米',   cat: 'veg',   growHours: 14, regrow: 1, yield: 2, desc: '一次性但给两个' },
    { key: 'veg_tomato',     name: '番茄',   cat: 'veg',   growHours: 17, regrow: 3, yield: 2, desc: '菜谱主力食材，能连摘三回' },
    { key: 'veg_chili',      name: '辣椒',   cat: 'veg',   growHours: 20, regrow: 2, yield: 2, desc: '做辣椒酱' },
    { key: 'veg_pumpkin',    name: '南瓜',   cat: 'veg',   growHours: 22, regrow: 1, yield: 1, desc: '压轴作物，22 小时' },
    { key: 'fruit_strawberry', name: '草莓', cat: 'fruit', growHours: 24, regrow: 2, yield: 2, desc: '一株能连着摘两回，每次两个' },
    // —— 花卉 12 种。月季 7 个品种按用户 2026-12-19 点名的名单定 ——
    { key: 'flower_daisy',   name: '雏菊',   cat: 'flower', growHours: 17, regrow: 1, yield: 1, desc: '插花最省事的花，一次性的' },
    { key: 'flower_rose_gold', name: '黄金庆典', cat: 'flower', growHours: 21, regrow: 3, yield: 2, desc: '金黄大花，没药+柠檬浓香，耐寒多季' },
    { key: 'flower_rose_juliet', name: '朱丽叶', cat: 'flower', growHours: 25, regrow: 2, yield: 1, desc: '杏色杯状，90+ 瓣，高端婚礼手捧花首选' },
    { key: 'flower_rose_masora', name: '真宙', cat: 'flower', growHours: 29, regrow: 3, yield: 2, desc: '杏粉荔枝香，耐热抗病，南方也能开好' },
    { key: 'flower_rose_crimson', name: '红龙', cat: 'flower', growHours: 32, regrow: 3, yield: 2, desc: '红色龙沙宝石，100+ 瓣，多季重复开' },
    { key: 'flower_sunflower', name: '向日葵', cat: 'flower', growHours: 35, regrow: 1, yield: 1, desc: '最大的一支' },
    { key: 'flower_rose_juicy', name: '果汁阳台', cat: 'flower', growHours: 38, regrow: 3, yield: 3, desc: '橙黄渐粉，微月，一盆能开爆' },
    { key: 'flower_rose_blue', name: '蓝色风暴', cat: 'flower', growHours: 42, regrow: 3, yield: 2, desc: '青紫转粉紫，抗病最强的蓝系，勤花' },
    { key: 'flower_hydrangea', name: '无尽夏', cat: 'flower', growHours: 46, regrow: 3, yield: 2, desc: '绣球，粉蓝随土壤酸碱变色' },
    { key: 'flower_rose_elpaso', name: '艾帕索', cat: 'flower', growHours: 50, regrow: 3, yield: 2, desc: '橙黄渐变粉，波浪边大花微月，四季开花' },
    { key: 'flower_tulip',   name: '郁金香', cat: 'flower', growHours: 54, regrow: 3, yield: 1, desc: '能连开三季的大花' },
    { key: 'flower_lavender', name: '薰衣草', cat: 'flower', growHours: 61, regrow: 3, yield: 1, desc: '紫调，做香包，最慢' },
  ];

  // 阶段时长: 没写 stageHours 的按比例自动拆
  CROPS.forEach((c) => {
    if (!Array.isArray(c.stageHours) || c.stageHours.length !== STAGE_KEYS.length) {
      c.stageHours = splitStages(c.growHours);
    }
    if (typeof c.regrowRatio !== 'number') c.regrowRatio = REGROW_RATIO;
  });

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
    { key: 'arr_rose_gold_bouquet', name: '黄金庆典束', flowers: [{ itemKey: 'flower_rose_gold', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_rose_juliet_bouquet', name: '朱丽叶束', flowers: [{ itemKey: 'flower_rose_juliet', qty: 1 }, { itemKey: 'flower_daisy', qty: 2 }] },
    { key: 'arr_rose_masora_bouquet', name: '真宙束',   flowers: [{ itemKey: 'flower_rose_masora', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_rose_crimson_bouquet', name: '红龙束',   flowers: [{ itemKey: 'flower_rose_crimson', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_rose_juicy_bouquet', name: '果汁阳台束', flowers: [{ itemKey: 'flower_rose_juicy', qty: 3 }] },
    { key: 'arr_rose_blue_bouquet', name: '蓝风暴束',  flowers: [{ itemKey: 'flower_rose_blue', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_hydrangea_bouquet', name: '无尽夏束',  flowers: [{ itemKey: 'flower_hydrangea', qty: 2 }, { itemKey: 'flower_rose_juicy', qty: 1 }] },
    { key: 'arr_rose_elpaso_bouquet', name: '艾帕索束', flowers: [{ itemKey: 'flower_rose_elpaso', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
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
    STAGE_KEYS, STAGE_NAMES, REGROW_RATIO, WATER_FACTOR,

    /** 拆阶段（纯函数, 外部也能调, 方便以后加品种时预览） */
    splitStages,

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
          growHours: c.growHours, stageHours: c.stageHours.slice(),
          regrow: c.regrow, yield: c.yield, regrowRatio: c.regrowRatio,
          stages: STAGE_KEYS.slice(),
        })),
      };
    },

    /**
     * 算一株作物现在处于哪个阶段 + 还剩多少小时。
     * ⚠️ 纯函数, 不依赖页面开着 —— 生长按时间戳算, 关掉页面照长。
     *
     * @param {object} cropRow  crops 表的一行:
     *        {itemKey, plantedAt, lastHarvestAt, waterings, harvestCount}
     * @param {number} now     当前时间戳(ms)
     */
    stageOf(cropRow, now) {
      const def = cropRow && ITEMS[cropRow.itemKey];
      if (!def || typeof def.growHours !== 'number') {
        return {
          stage: 'sprout', stageIndex: 0, stageName: STAGE_NAMES.sprout,
          remainHours: 0, elapsedHours: 0, done: false, def: null,
          regrowCycle: false, harvestsLeft: 0, canWater: false, wateredStages: [],
        };
      }

      const H = 3600000;
      const done = cropRow.harvestCount || 0;

      // regrow = 总共能收几次 (1 = 一次性, 收完这块地就空了)
      if (def.regrow >= 1 && done >= def.regrow) {
        return {
          stage: 'gone', stageIndex: -1, stageName: '已收完', def,
          remainHours: 0, elapsedHours: 0, cycleHours: 0,
          done: true, regrowCycle: false, harvestsLeft: 0,
          canWater: false, wateredStages: [],
        };
      }

      // ── 本轮从什么时候开始 ──
      //   第 1 轮: 从播种算。
      //   第 2 轮及以后 (可重复收获): 从【上次收获】算, 而且只按原时间的 regrowRatio 算。
      //   ⚠️ 这里必须用 lastHarvestAt —— 用 plantedAt 的话, 收完之后 elapsed 会一直 >= base,
      //      作物会永远停在「成熟」, 永远不会回到幼苗继续长第二轮。
      const isRegrow = done > 0;
      const cycleStart = isRegrow
        ? (cropRow.lastHarvestAt || cropRow.plantedAt || now)
        : (cropRow.plantedAt || now);
      const factor = isRegrow ? (def.regrowRatio || REGROW_RATIO) : 1;

      // 本轮五个阶段各多少小时（重复轮整体按 factor 缩）
      const stageHours = def.stageHours.map((h) => h * factor);
      const cycleHours = stageHours.reduce((a, b) => a + b, 0);

      // 名义时间轴: bounds[i] = 第 i 阶段结束的时刻
      const bounds = [];
      let acc = 0;
      for (let i = 0; i < stageHours.length; i += 1) {
        acc += stageHours[i];
        bounds.push(cycleStart + acc * H);
      }

      // ── 浇水: 每阶段限浇一次, 每次该阶段剩余时间 ×0.9 ──
      //   「这一浇算在哪个阶段」用【名义时间轴】判断 —— 名义时间轴不随浇水漂移,
      //   所以阶段归属是确定的, 不会因为浇了水就换阶段导致重复计次。
      const waters = Array.isArray(cropRow.waterings)
        ? cropRow.waterings.slice().sort((a, b) => a - b)
        : [];
      const wateredStages = new Set();
      const counted = [];
      for (const w of waters) {
        if (w < cycleStart) continue;   // 上一轮浇的不算
        if (w > now) break;              // 未来的浇水不算
        let idx = 0;
        while (idx < bounds.length && w >= bounds[idx]) idx += 1;
        if (wateredStages.has(idx)) continue;  // 同一阶段只认第一次
        wateredStages.add(idx);
        counted.push(w);
      }

      let remainH = cycleHours;
      let cursor = cycleStart;
      for (const w of counted) {
        remainH = Math.max(0, remainH - (w - cursor) / H);
        remainH *= WATER_FACTOR;        // ← 该阶段剩余时间打九折
        cursor = w;
      }
      remainH = Math.max(0, remainH - (now - cursor) / H);
      const elapsedH = cycleHours - remainH;

      // 当前阶段（同样按名义时间轴）
      let stageIndex = 0;
      while (stageIndex < bounds.length && now >= bounds[stageIndex]) stageIndex += 1;
      const finished = remainH <= 0;
      const idx = finished ? STAGE_KEYS.length - 1 : Math.min(stageIndex, STAGE_KEYS.length - 1);
      const stage = STAGE_KEYS[idx];

      return {
        stage, stageIndex: idx, stageName: STAGE_NAMES[stage], def,
        remainHours: Math.max(0, remainH),
        elapsedHours: elapsedH,
        cycleHours,
        done: finished,
        // 这一轮是不是「重复收获轮」(收完还能再长)
        regrowCycle: isRegrow,
        // 还能再收几次
        harvestsLeft: Math.max(0, (def.regrow || 1) - done),
        // 能不能浇水: 当前阶段还没浇过, 且还没成熟
        canWater: !finished && stageIndex < bounds.length && !wateredStages.has(stageIndex),
        // 已经浇过的阶段下标（UI 可以标成「浇过了」）
        wateredStages: Array.from(wateredStages),
      };
    },
  };

  window.GardenCatalog = api;
  // 给别的模块用（模块之间不共享作用域, 但 window 是共享的）
  if (typeof globalThis !== 'undefined') globalThis.GardenCatalog = api;
})();
