// ============================================================
// modules/garden-catalog.js
// 花园小屋二期 · 品种库（单一真相源）  v0.6.3 · 2026-12-24
// ============================================================
//
// 【为什么要有这个文件】
//   库存 / 作物 / 菜谱 / 插花 / 钓鱼记录 / AI 提示词 全部引用同一批 itemKey。
//   如果这些 key 分散在好几个文件里, 迟早对不上（沙盒那份和宿主那份不同步 = 最典型的坑）。
//   → 所以: 全部品种只在这里定义一次, 沙盒要的子集由宿主下发（不另存一份 JSON）。
//
// 【key 规范】<类别>_<英文小写>, 全小写下划线, 不含中文。
//   veg_ / fruit_ / flower_ / fish_ / dish_ / arr_ / seed_ / pantry_ / fert_
//   ⚠️ key 一旦定下不能改 —— 改了 = 全库数据作废（库存/作物/菜谱都引用它）。
//
// 【v0.1.0 (2026-12-19) S2a 菜地开工 —— 三处大改】
//   ① 阶段从「全局一套」改成「每个品种自带」(stageKeys)
//      蔬菜 3 段 (发芽→长成→成熟) —— 素材就 3 档作物图, 一段换一张;
//      花卉 5 段 (发芽→小叶→大叶→开花→成熟) —— 原来那套, 不动。
//   ② 浇水从「加速器」改成「开关」(门闸式)
//      老规矩: 每阶段限浇一次, 浇完该阶段剩余时间 ×0.9。
//      新规矩: 每段一开始是【干的】→ 时间【完全不走】; 浇一次水这段才跑。
//      → WATER_FACTOR 整个删掉了。
//   ③ 时长整体 ×3 (用户: 「十几个小时就熟了, 那不是等于天天有菜收? 吃的完吗?」)
//      生菜 30 / 胡萝卜 39 / 玉米 42 / 番茄 51 / 南瓜 66 小时。
//
// 【v0.3.0 (2026-12-20) 六格各自种】产量按坑算 + 收获只收熟的 + 状态支持混合品种
// 【v0.2.0 (2026-12-19) S2b —— AI 男娃能照顾菜地】
//   新增 plotStatus() —— 菜畦【现状】(纯函数)。
//   之前 AI 只知道「菜畦可以浇水/施肥/收获」(那是家具的 interactions),
//   不知道【现在该不该去】—— 提示词里没有状态, AI 就只能瞎挑或者干脆不挑。
//   → plotStatus 把「长到哪了 / 要不要浇水 / 能不能收」算成一句话 + 一个动作名,
//     宿主把它拼进提示词, AI 自己就能决定去不去干活、干什么。
//
// 【每个品种要做什么】
//   ① 在下面加一条配置 ② 加它的贴图 ③ 完成。
//   **代码一行不用改** —— 这就是「库规划一次到位」的意义。
//
// ============================================================

(function () {
  'use strict';

  // ============================================================
  // 0. 生长阶段
  // ============================================================

  /**
   * 阶段 key —— 【每个品种自带一套】, 不再是全局唯一的一套。
   *
   * 【为什么改】(2026-12-19, S2a 菜地开工)
   *   蔬菜的美术只有 3 档 (通用发芽苗 / 品种中苗 / 品种成熟图),
   *   硬套 5 段会出现「两段用同一张图」→ 用户根本看不出区别。
   *   → 蔬菜 3 段: 发芽 → 长成 → 成熟 (一段换一张图, 视觉零歧义)
   *   → 花卉 5 段: 发芽 → 小叶 → 大叶 → 开花 → 成熟 (QQ 农场那套, S2b 再调细节)
   * 改了某个品种的段数, 不影响别的品种。
   */
  // 2026-12-20: 蔬菜拆成 4 段 —— 播种(只有种子) / 发芽 / 长成 / 成熟。
  //   以前播种完立刻就是「发芽」贴图, 用户实测:「我刚种上番茄, 图上就是发芽的嫩芽,
  //   不应该先是播种照吗?」→ 现在第一段叫「播种」, 画面上是种子(底图), 不是苗。
  const STAGE_KEYS_VEG = ['seed', 'sprout', 'grow', 'ripe'];
  const STAGE_KEYS_FLOWER = ['sprout', 'leaf', 'bigleaf', 'bloom', 'ripe'];
  const STAGE_KEYS = STAGE_KEYS_FLOWER;      // 兼容旧引用 (= 花那套)

  /** 阶段中文名（UI 直接用） */
  const STAGE_NAMES = {
    seed: '播种',
    sprout: '发芽',
    leaf: '小叶',
    bigleaf: '大叶',
    bloom: '开花',
    grow: '长成',
    ripe: '成熟',
  };

  /**
   * 3 段 (蔬菜) 的时长比例: 发芽 / 长成 / 成熟。
   * 慢的品种前面短一点、后面长一点:
   *   生菜 30h → 9/11/10 ≈ 0.30/0.37/0.33
   *   番茄 51h → 15/19/17 ≈ 0.29/0.37/0.33
   */
  const STAGE_RATIO_VEG = [0.30, 0.36, 0.34];

  /**
   * 5 段 (花卉) 的时长比例 —— 拿 QQ 农场的真实数据反推的:
   *   南瓜 3/4/5/5/5 = 22h  →  0.136 / 0.182 / 0.227 / 0.227 / 0.227
   *   青葫芦 6/6/6/7/7 = 32h →  0.188 / 0.188 / 0.188 / 0.219 / 0.219
   *   花儿朵朵 15×5 = 75h   →  五段一样长
   * 取中间值 → 早段短一点, 后段长一点。
   */
  const STAGE_RATIO_FLOWER = [0.16, 0.19, 0.22, 0.215, 0.215];

  /** 兼容旧引用 (= 蔬菜那套, 新代码一律写 STAGE_RATIO_VEG / _FLOWER) */
  const STAGE_RATIO = STAGE_RATIO_VEG;

  /** 按段数取默认比例 */
  function ratioFor(stageCount) {
    return stageCount === 3 ? STAGE_RATIO_VEG : STAGE_RATIO_FLOWER;
  }

  /**
   * 把总时长按权重拆成整小时数（最大余数法, 保证加起来 == 总时长）。
   * 纯函数, 不依赖页面。
   * @param {number} total 总小时数
   * @param {number[]} [weights] 权重 (默认 3 段比例); 传 5 个数就是花那套
   */
  function splitStages(total, weights) {
    const t = Math.max(0, Number(total) || 0);
    const w = (Array.isArray(weights) && weights.length) ? weights : STAGE_RATIO_VEG;
    if (t <= 0) return w.map(() => 0);
    const raw = w.map((r) => r * t);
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

  /**
   * 【重复收获轮】各阶段多少小时。
   * ⚠️ 重复轮**不是**把上一轮每段乘 0.44 —— 那样加起来不等于「再熟时间」那个整数。
   *   而是用【本品种各段的相对比例】重新拆一遍, 保证 sum == round(总时长 × 0.44)。
   * 例: 生菜 30h (9/11/10) → 重复轮 13h → 相对比例 0.300/0.367/0.333 → 4/5/4 (加起来正好 13)。
   */
  function regrowStageHours(def) {
    const base = Array.isArray(def.stageHours) ? def.stageHours : [];
    if (!base.length) return [];
    const sum = base.reduce((a, b) => a + b, 0);
    if (!sum) return base.slice();
    const total = Math.max(1, Math.round(sum * (def.regrowRatio || REGROW_RATIO)));
    return splitStages(total, base.map((h) => h / sum));
  }

  // ============================================================
  // 1. 库存物品（作物 / 花卉 / 鱼 / 成品 / 常备 / 肥料）
  // ============================================================

  /**
   * 蔬菜 / 水果 / 花卉 —— 统称「作物」
   * stageKeys  : 这个品种自己的阶段序列 (3 段或 5 段)
   * stageHours : 各阶段多少小时 (不填就按比例自动拆)
   * growHours  : 从播种到成熟的真实小时数（页面关了也照长）
   * regrow     : **总共能收几次**（1 = 一次性, 收完这块地就空了; 2 = 收完回到幼苗还能再收一次）
   * yield      : 每个坑一次收获产出几个
   * regrowRatio: 重复收获一轮需要原时间的比例（默认 0.44）
   */
  const CROPS = [
    // —— S2a 菜地的 5 种菜。2026-12-19 用户拍板: 整体 ×3 拉长 (「十几个小时就熟了,
    //    那不是等于天天有菜收? 吃的完吗?」), 3 段对应 3 档作物图 ——
    { key: 'veg_lettuce',    name: '生菜',   cat: 'veg',   stageKeys: STAGE_KEYS_VEG, growHours: 90, stageHours: [9, 18, 33, 30],  regrow: 2, yield: 1, desc: '最快的一茬，90 小时能收' },
    { key: 'veg_carrot',     name: '胡萝卜', cat: 'veg',   stageKeys: STAGE_KEYS_VEG, growHours: 117, stageHours: [12, 24, 42, 39], regrow: 1, yield: 1, desc: '一次性，凉拌/配菜' },
    { key: 'veg_corn',       name: '玉米',   cat: 'veg',   stageKeys: STAGE_KEYS_VEG, growHours: 126, stageHours: [12, 27, 45, 42], regrow: 1, yield: 2, desc: '一次性但给两个' },
    { key: 'veg_tomato',     name: '番茄',   cat: 'veg',   stageKeys: STAGE_KEYS_VEG, growHours: 153, stageHours: [15, 30, 57, 51], regrow: 3, yield: 2, desc: '菜谱主力食材，能连摘三回' },
    { key: 'veg_pumpkin',    name: '南瓜',   cat: 'veg',   stageKeys: STAGE_KEYS_VEG, growHours: 198, stageHours: [18, 42, 72, 66], regrow: 1, yield: 1, desc: '压轴作物，198 小时' },
    { key: 'fruit_strawberry', name: '草莓', cat: 'fruit', growHours: 72, regrow: 2, yield: 2, desc: '一株能连着摘两回，每次两个' },
    // —— 花卉 20 种（2026-12-21 用户画了 13 张开花的图，真宙没画 → 撤掉；
    //    2026-12-22 用户又画了 7 种: 洋桔梗 / 毛茛 / 非洲菊 / 飞燕草 / 小苍兰 / 银叶菊 / 尤加利叶。
    //    月季 7 个品种按用户 2026-12-19 点名的名单定）——
    { key: 'flower_daisy',   name: '雏菊',   cat: 'flower', growHours: 51, regrow: 1, yield: 1, desc: '插花最省事的花，一次性的' },
    { key: 'flower_rose_gold', name: '黄金庆典', cat: 'flower', growHours: 63, regrow: 3, yield: 2, desc: '金黄大花，没药+柠檬浓香，耐寒多季' },
    { key: 'flower_freesia', name: '小苍兰', cat: 'flower', growHours: 72, regrow: 1, yield: 1, desc: '小串香花，插瓶最提味' },
    { key: 'flower_rose_juliet', name: '朱丽叶', cat: 'flower', growHours: 75, regrow: 2, yield: 1, desc: '杏色杯状，90+ 瓣，高端婚礼手捧花首选' },
    { key: 'flower_lisianthus', name: '洋桔梗', cat: 'flower', growHours: 81, regrow: 2, yield: 2, desc: '花瓣像裙摆，插瓶能开好几周' },
    { key: 'flower_ranunculus', name: '毛茛', cat: 'flower', growHours: 93, regrow: 3, yield: 2, desc: '层层叠叠的小圆花，伊朗国花' },
    { key: 'flower_rose_crimson', name: '红龙', cat: 'flower', growHours: 96, regrow: 3, yield: 2, desc: '红色龙沙宝石，100+ 瓣，多季重复开' },
    { key: 'flower_gerbera', name: '非洲菊', cat: 'flower', growHours: 102, regrow: 4, yield: 3, desc: '大盘子花，一茬接一茬地开' },
    { key: 'flower_sunflower', name: '向日葵', cat: 'flower', growHours: 105, regrow: 1, yield: 1, desc: '最大的一支' },
    { key: 'flower_delphinium', name: '飞燕草', cat: 'flower', growHours: 117, regrow: 2, yield: 1, desc: '一支一串蓝紫，插花的高度担当' },
    { key: 'flower_rose_juicy', name: '果汁阳台', cat: 'flower', growHours: 114, regrow: 3, yield: 3, desc: '橙黄渐粉，微月，一盆能开爆' },
    { key: 'flower_rose_blue', name: '蓝色风暴', cat: 'flower', growHours: 126, regrow: 3, yield: 2, desc: '青紫转粉紫，抗病最强的蓝系，勤花' },
    { key: 'flower_dusty_miller', name: '银叶菊', cat: 'flower', growHours: 132, regrow: 4, yield: 4, desc: '银灰色叶材，插花压边用' },
    { key: 'flower_hydrangea', name: '无尽夏', cat: 'flower', growHours: 138, regrow: 3, yield: 2, desc: '绣球，粉蓝随土壤酸碱变色' },
    { key: 'flower_eucalyptus', name: '尤加利叶', cat: 'flower', growHours: 144, regrow: 5, yield: 5, desc: '灰绿圆叶，自带香味，插瓶最百搭' },
    { key: 'flower_rose_elpaso', name: '艾帕索', cat: 'flower', growHours: 150, regrow: 3, yield: 2, desc: '橙黄渐变粉，波浪边大花微月，四季开花' },
    { key: 'flower_tulip',   name: '郁金香', cat: 'flower', growHours: 162, regrow: 3, yield: 1, desc: '能连开三季的大花' },
    { key: 'flower_lavender', name: '薰衣草', cat: 'flower', growHours: 183, regrow: 3, yield: 1, desc: '紫调，做香包，最慢' },
    { key: 'flower_gypsophila', name: '满天星', cat: 'flower', growHours: 192, regrow: 3, yield: 3, desc: '细碎小白花，插花打底用，一盆能开爆' },
    { key: 'flower_peony', name: '芍药', cat: 'flower', growHours: 201, regrow: 2, yield: 2, desc: '大朵重瓣，花苞硬的时候剪下来也能开' },
  ];

  // 阶段时长: 没写 stageHours 的按自己段数对应的比例自动拆
  CROPS.forEach((c) => {
    if (!Array.isArray(c.stageKeys) || !c.stageKeys.length) {
      c.stageKeys = STAGE_KEYS_FLOWER.slice();
    }
    if (!Array.isArray(c.stageHours) || c.stageHours.length !== c.stageKeys.length) {
      c.stageHours = splitStages(c.growHours, ratioFor(c.stageKeys.length));
    }
    if (typeof c.regrowRatio !== 'number') c.regrowRatio = REGROW_RATIO;
  });

  // ============================================================
  // 碗莲 (2026-12-23 用户画了 5 个品种 + 幼叶/中叶两张共用图)
  // ------------------------------------------------------------
  //   跟花箱不一样: 碗莲只有 3 段 (幼叶 → 中叶 → 开花),
  //   而且【幼叶和中叶所有品种共用】, 只有开花图按品种分 ——
  //   所以用户只要画 2 张共用图 + 每个品种 1 张开图。
  //   最多 5 朵 (用户 2026-12-23: 「那个池子放五朵的坑位没问题」)。
  // ============================================================
  const LOTUS = [
    { key: 'lotus_jiangyun', name: '绛云映日', flowerKey: 'flower_lotus_jiangyun', bloom: 'v2-lotus-bloom-jiangyun', desc: '深粉重瓣，花开得最满' },
    { key: 'lotus_jinfeng',  name: '金凤秀色', flowerKey: 'flower_lotus_jinfeng',  bloom: 'v2-lotus-bloom-jinfeng',  desc: '淡黄色，清清爽爽' },
    { key: 'lotus_qinhuai',  name: '秦淮彩灯', flowerKey: 'flower_lotus_qinhuai',  bloom: 'v2-lotus-bloom-qinhuai',  desc: '粉白复色，像彩灯' },
    { key: 'lotus_shuimo',   name: '水墨丹青', flowerKey: 'flower_lotus_shuimo',   bloom: 'v2-lotus-bloom-shuimo',   desc: '白瓣粉边，水墨味' },
    { key: 'lotus_renmian',  name: '人面桃花', flowerKey: 'flower_lotus_renmian',  bloom: 'v2-lotus-bloom-renmian',  desc: '粉白单瓣，清雅' },
    // 2026-12-23 用户补的第六个品种 —— 他自己亲手刨土烫土种出来过、后来被人偷走、
    //   现在连品种都没有了的那个「故园旧梦」(红灯笼花色)。
    { key: 'lotus_guyuan',   name: '故园旧梦', flowerKey: 'flower_lotus_guyuan',   bloom: 'v2-lotus-bloom-guyuan',   desc: '红灯笼花色，亮粉红重瓣' },
  ];

  /**
   * 摘下来的碗莲花 —— 进库存当【花材】, 能拿去插花 (用户 2026-12-23:
   *   「这个碗莲也可以收获吧？也进插花系统」)。
   *   ⚠️ 不进 CROPS —— 花箱里种不了碗莲, 它只在鱼池里长。
   */
  const LOTUS_FLOWERS = LOTUS.map(function (l) {
    return {
      key: l.flowerKey, name: l.name, cat: 'flower',
      growHours: 0, regrow: 1, yield: 1,
      desc: l.desc, lotus: true,
    };
  });

  /** 池子里最多几朵 */
  const LOTUS_MAX = 5;
  /** 三段: 幼叶 → 中叶 → 开花 */
  const LOTUS_STAGES = ['sprout', 'mid', 'bloom'];
  /** 每段多少小时 (总共 72 小时 = 3 天, 跟草莓一个节奏) */
  const LOTUS_STAGE_HOURS = [24, 24, 24];
  /** 前两段所有品种共用这两张贴图 */
  const LOTUS_SHARED_TEXTURE = { sprout: 'v2-lotus-sprout', mid: 'v2-lotus-mid' };

  const LOTUS_BY_KEY = {};
  LOTUS.forEach((l) => { LOTUS_BY_KEY[l.key] = l; });

  /**
   * 一朵碗莲现在什么阶段。
   *   纯函数, 不读库 —— 关页面照长 (靠 plantedAt 算)。
   *   stageKey : sprout / mid / bloom
   *   bloom    : 是否已经开花 (第三段)
   *   remainHours : 还要多久开花 (已经开了就是 0)
   */
  function lotusStageOf(row, now) {
    const planted = Number(row && row.plantedAt) || Number(now) || 0;
    const elapsedH = Math.max(0, ((Number(now) || 0) - planted) / HOUR_MS);
    let acc = 0;
    for (let i = 0; i < LOTUS_STAGE_HOURS.length; i += 1) {
      const h = LOTUS_STAGE_HOURS[i];
      if (elapsedH < acc + h) {
        return {
          stageKey: LOTUS_STAGES[i],
          stageIndex: i,
          progress: Math.max(0, Math.min(1, (elapsedH - acc) / h)),
          bloom: i === LOTUS_STAGES.length - 1,
          elapsedHours: elapsedH,
          remainHours: Math.max(0, acc + h - elapsedH),
        };
      }
      acc += h;
    }
    return {
      stageKey: 'bloom', stageIndex: LOTUS_STAGES.length - 1,
      progress: 1, bloom: true, elapsedHours: elapsedH, remainHours: 0,
    };
  }

  /**
   * 这个阶段该用哪张贴图。
   *   幼叶/中叶 → 共用图; 开花 → 按品种。
   */
  function lotusTextureOf(itemKey, stageKey) {
    if (stageKey === 'sprout' || stageKey === 'mid') return LOTUS_SHARED_TEXTURE[stageKey];
    const def = LOTUS_BY_KEY[itemKey];
    return def ? def.bloom : LOTUS[0].bloom;
  }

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

  // ============================================================
  // 2.5 钓鱼 (2026-12-23)
  // ============================================================
  //
  // 【用户拍板】
  //   「人类用户就看影子下杆，AI 直接等够时间看概率？那这个钓到鱼的概率不能太大了，
  //     普通鱼也只能有 50 概率才行」+「人类钓直接看收杆技巧，收得准就有，收不准就没有」
  //   → 人类：卡咬钩窗口收准了必中（不看概率）。
  //   → AI：同样的等待时间，按影子的稀有度掷成功率（普通鱼也只有 50%）。
  //   +「三秒时间太长了，对于人类来说只要盯着的就不会空竿，整个一秒收竿就行了，
  //     这样才有概率钓不到鱼」（用户 2026-12-23 晚）
  //   → 咬钩窗口 3 秒 → **1 秒**（biteWindowMs）。窗口从 3 秒缩到 1 秒，
  //     盯着的人也得反应够快才钓得到 —— 难度就是这么来的。
  //   +「把提示去掉，让浮漂动得明显一点，然后加一点钓上来的概率算了，
  //     这个钓鱼本来就是耐心游戏」（用户 2026-12-23 晚, 同一轮）
  //   → ① 场景里那行「咬钩了! 快收竿!」删掉 —— 只看浮漂动才知道咬钩;
  //       ② 浮漂咬钩时大幅下沉 + 高频抖 + 水花圈, 比原来明显得多;
  //       ③ 收准了也**不是 100%** —— 按影子档位掷 humanRate, 越大越容易脱钩。
  //          「耐心游戏」嘛: 大部分能上来, 偶尔脱钩, 大鱼尤其看运气。
  //   +「那个 5-10 秒的等待时间也太短了，至少 20 秒起」
  //   → 全部等待区间整体拉长：小影 20~40 秒，特大影 3~6 分钟。
  //
  // 【玩法】(学动物森友会: 看鱼影 → 抛竿 → 等咬钩 → 立刻收竿)
  //   ① 水面每 5~10 秒冒一个鱼影, 同时最多 2 个
  //   ② 影子大小决定鱼种池 (不再决定等待时长, 见下)
  //   ③ 咬钩后 1 秒内点收竿 → 再掷 humanRate; 早了/晚了 → 鱼跑
  //   ④ 稀有鱼/大鱼 → 弹卡片 + 房间播报 + 记「本塘纪录」(用户要「满城炫耀」)
  //
  //   +「概率改一下，小影 70%、中影 60%、大影 50%、特大影 20%」(用户 2026-12-23 晚)
  //   +「既然有了概率，我觉得让人类一动不动的盯屏幕时间太长了不太好，
  //     那就改成 30 秒到一分钟之间，盯久了没提示会没耐心的」(同一轮)
  //   → 等待区间【四档统一】成 30~60 秒 —— 原来大影要 1.5~3 分钟、特大影要 3~6 分钟,
  //     没提示干瞪眼等那么久太熬人。现在档位只影响「鱼种池 + 成功率」,
  //     不再影响「要等多久」(要等多久对四档都一样)。
  const FISHING = {
    /** 鱼影四档: 刷新权重 / 咬钩等待区间(毫秒) / AI 成功率 / 人类收准后的成功率 */
    shadows: [
      { key: 'small', name: '小影',   weight: 45, wait: [30000, 60000], aiRate: 0.50, humanRate: 0.70 },
      { key: 'mid',   name: '中影',   weight: 32, wait: [30000, 60000], aiRate: 0.35, humanRate: 0.60 },
      { key: 'big',   name: '大影',   weight: 17, wait: [30000, 60000], aiRate: 0.22, humanRate: 0.50 },
      { key: 'huge',  name: '特大影', weight: 6,  wait: [30000, 60000], aiRate: 0.10, humanRate: 0.20 }
    ],
    /** 咬钩后多久内必须收竿 (人类靠这个, 不是概率) —— 2026-12-23 用户改: 3 秒 → 1 秒 */
    biteWindowMs: 1000,
    /** 一条鱼在池子里游多久才走 —— 用户 2026-12-23 晚拍板: 3 分钟
   *   到点【游走消失】, 然后隔 respawnMs(20~40 秒) 再出现一条新的(重新随机品种)。
   *   用户原话:
   *     「我说的不是鱼出现的间隔，是一条鱼，比如现在游的小鱼，
   *       会在池子里游多长时间才会变成别的鱼」
   *     「鱼游完时间也可以间隔 20-40 秒再出现别的鱼」
   *   原来是 30 秒就走, 太短 —— 刚看清是什么鱼就没了。 */
    shadowLifeMs: 3 * 60000,
    /** 水面同时最多几个鱼影 —— 用户 2026-12-23 晚拍板: 就 1 条
    *   (场景里 fishpond 的补影逻辑本来就只补「完全没有影」的情况,
    *    这个值只当上限用, 别再调大) */
    maxShadows: 1,
    /** 上一条游走后, 隔多久出现下一条 —— 用户 2026-12-23 晚: 20~40 秒
    *   (一条鱼游 3 分钟, 走了之后空 20~40 秒, 再来一条新的)
    *   注意: 真正生效的是 room-fishpond.js 里场景侧的 respawnNotBefore
    *        (store.ensureShadow 是「没影就补」, 不自己计时)。 */
    respawnMs: [20000, 40000],
    /** AI 每个池塘多久能钓一竿 (防止它无限刷) */
    aiCooldownMs: 5 * 60000
  };

  /** 某个小时的鱼种是否出没 */
  function fishTimeOk(time, hour) {
    var h = Number(hour);
    if (Number.isNaN(h)) h = new Date().getHours();
    switch (time) {
      case 'morning': return h >= 5 && h < 9;
      case 'noon': return h >= 11 && h < 15;
      case 'night': return h >= 18 || h < 5;
      case 'day':
      default: return h >= 9 && h < 18;
    }
  }

  /** 按影子档位 + 当前时段挑一条鱼 (返回 FISH 里的一条) */
  function pickFishByShadow(shadowKey, hour) {
    var pool = FISH.filter(function (f) { return f.shadow === shadowKey; });
    if (!pool.length) return null;
    var live = pool.filter(function (f) { return fishTimeOk(f.time, hour); });
    var list = live.length ? live : pool;     // 这个时段没有 → 用同档的保底
    // 权重用 aiRate (越大越常见)
    var total = list.reduce(function (a, f) { return a + (Number(f.aiRate) || 0.5); }, 0) || 1;
    var r = Math.random() * total;
    for (var i = 0; i < list.length; i += 1) {
      r -= (Number(list[i].aiRate) || 0.5);
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  /** 掷一个鱼影 (档位 + 鱼种 + 位置) */
  function rollShadow(now) {
    var total = FISHING.shadows.reduce(function (a, s) { return a + s.weight; }, 0) || 1;
    var r = Math.random() * total;
    var pick = FISHING.shadows[FISHING.shadows.length - 1];
    for (var i = 0; i < FISHING.shadows.length; i += 1) {
      r -= FISHING.shadows[i].weight;
      if (r <= 0) { pick = FISHING.shadows[i]; break; }
    }
    var fish = pickFishByShadow(pick.key);
    if (!fish) return null;
    var t = now || Date.now();
    return {
      type: pick.key,
      typeName: pick.name,
      fishKey: fish.key,
      // 水面位置用百分比 (面板按容器大小换算)
      x: 0.18 + Math.random() * 0.64,
      y: 0.28 + Math.random() * 0.42,
      spawnAt: t
    };
  }

  /** 这一档鱼影要等多少毫秒才咬钩 */
  function biteDelayMs(shadowKey) {
    var s = FISHING.shadows.filter(function (x) { return x.key === shadowKey; })[0];
    var range = (s && s.wait) || [20000, 40000];
    return Math.round(range[0] + Math.random() * (range[1] - range[0]));
  }

  /** 这条鱼能长多大 (cm) —— 偏向中小个体, 大的是少数 */
  function rollFishSize(fishKey) {
    var f = ITEMS[fishKey];
    if (!f) return 0;
    var lo = Number(f.sizeMin) || 1;
    var hi = Number(f.sizeMax) || lo;
    var biased = Math.pow(Math.random(), 1.8);
    return Math.round((lo + (hi - lo) * biased) * 10) / 10;
  }

  /** 这条鱼算不算「值得炫耀」(大影/特大影) */
  function isShowOffFish(fishKey) {
    var f = ITEMS[fishKey];
    return !!(f && (f.shadow === 'big' || f.shadow === 'huge'));
  }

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
  // 2. 肥料 (2026-12-23 重做: 学 QQ 农场「按阶段催熟」)
  // ============================================================
  //
  // ⚠️ key 一旦定下不能改 —— 改了 = 全库数据作废 (库存/作物都引用它)。
  //   老的 fert_general 已由 garden-store 迁移成 fert_normal (1:1)。
  //
  // 【用户 2026-12-23 拍板】
  //   「一个阶段用一次普通肥……一个阶段，比如幼苗期可以用一次，中苗期用一次这样吧」
  //   → 每种肥在【每个坑的每个阶段】各只能用 1 次 (有机肥不限次数)。
  //   → 施肥【不再增加产量】, 只缩短当前阶段的时间 (QQ 农场就是这么干的)。
  //
  // 【QQ 农场对照】普通 -1h / 高速 -2.5h / 极速 -5.5h / 有机无限催熟。
  //   我们一段是 15~72 小时, 减 1 小时没感觉 → 改成按比例 (用户在问卷里选的思路)。
  const FERT = [
    { key: 'fert_normal',  name: '普通肥', short: '普通', cutPct: 0.15, rarity: '常见',
      desc: '当前阶段时间 -15%' },
    { key: 'fert_fast',    name: '高速肥', short: '高速', cutPct: 0.35, rarity: '少见',
      desc: '当前阶段时间 -35%' },
    { key: 'fert_rapid',   name: '极速肥', short: '极速', cutPct: 0.60, rarity: '稀有',
      desc: '当前阶段时间 -60%' },
    { key: 'fert_organic', name: '有机肥', short: '有机', cutPct: 1.00, rarity: '极稀有',
      desc: '当前阶段直接结束', unlimited: true },
  ];

  /** 肥料 key -> 定义 */
  const FERT_BY_KEY = FERT.reduce(function (m, f) { m[f.key] = f; return m; }, {});

  /** 一次施肥给每个坑加多少产量 —— 已废弃: 施肥不再增产 (保留常量只为兼容旧引用) */
  const FERT_BONUS = 0;

  /** 同一轮最多能施几次肥 —— 已废弃: 现在是「每阶段每种肥各 1 次」 */
  const FERT_MAX_PER_ROUND = 1;

  /** 每种肥在【每个阶段】最多用几次 (有机肥不限) */
  const FERT_MAX_PER_STAGE = 1;

  /**
   * 开局白送几份肥料 (商店是 S4, 先白送让玩法跑起来)。
   * 2026-12-23 用户拍板: 14 份【普通肥】—— 花箱 8 坑 + 菜畦 6 坑 = 14 坑,
   *   每个坑施一次普通肥刚好。稀有肥只能靠堆肥抽。
   */
  const FERT_INITIAL_GIFT = 14;
  /** 开局送的是哪种肥 */
  const FERT_GIFT_KEY = 'fert_normal';
  /** 一块地有几个坑 (3 列 × 2 行) —— 产量按这个乘 */
  const PLOT_SLOTS = 6;

  // ============================================================
  // 1.5 堆肥 (2026-12-22 用户定: 用厨余堆肥, 想要肥得干点活)
  // ============================================================
  /**
   * 每做一道菜产生几份厨余。
   *   用户 2026-12-22 拍板: 【一道菜 1 份】(不按用料数 —— AI 爱报几个料不可控)。
   */
  const SCRAP_PER_DISH = 1;

  /** 几份厨余能堆一次肥 (一次投料刚好出一份) */
  const SCRAP_PER_FERT = 3;

  /** 堆肥要多久 (小时) —— 作物 3~8 天, 半天不卡也不快 */
  const COMPOST_HOURS = 12;

  /** 堆肥箱最多能攒几份厨余 (满了得先投料, 防止无限囤) */
  const COMPOST_SCRAP_CAP = 9;

  /** 堆肥箱 id (和种子里的家具 id 一致) */
  const COMPOST_BIN_ID = 'garden-compost-hut-1';

  /**
   * 堆肥产出表 (2026-12-23 用户定: 概率产出, 越稀有越难出)。
   *   用户原话:「在堆肥屋搞个概率产出, 什么普通肥, 什么高速化肥, 什么极速肥, 有机肥,
   *             越稀有效果越好的产出的概率越低」+「概率用 B」+「有机肥不能那么容易出, 必须稀有」
   */
  const COMPOST_TABLE = [
    { key: 'fert_normal',  w: 70 },
    { key: 'fert_fast',    w: 20 },
    { key: 'fert_rapid',   w: 8 },
    { key: 'fert_organic', w: 2 },
  ];

  /** 双份暴击概率 (投料时就要告知用户) */
  const COMPOST_DOUBLE_CHANCE = 0.12;

  /** 保底: 连续几次没出【极速/有机】→ 下一次必出极速 */
  const COMPOST_PITY_LIMIT = 10;

  // ============================================================
  // 2. 初始菜谱（AI 发明的新菜也进同一张表）
  // ============================================================

  /** 厨房常备 (油盐酱醋糖蛋姜葱奶米) —— 默认是买的, 不占库存。 */
  function isPantryKey(key) {
    const def = ITEMS[key];
    return !!(def && def.cat === 'pantry');
  }

  /** 自己种的作物 (蔬菜 / 水果)。 */
  function isPlantedKey(key) {
    const def = ITEMS[key];
    return !!(def && (def.cat === 'veg' || def.cat === 'fruit'));
  }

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
    { key: 'arr_rose_crimson_bouquet', name: '红龙束',   flowers: [{ itemKey: 'flower_rose_crimson', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_rose_juicy_bouquet', name: '果汁阳台束', flowers: [{ itemKey: 'flower_rose_juicy', qty: 3 }] },
    { key: 'arr_rose_blue_bouquet', name: '蓝风暴束',  flowers: [{ itemKey: 'flower_rose_blue', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_hydrangea_bouquet', name: '无尽夏束',  flowers: [{ itemKey: 'flower_hydrangea', qty: 2 }, { itemKey: 'flower_rose_juicy', qty: 1 }] },
    { key: 'arr_rose_elpaso_bouquet', name: '艾帕索束', flowers: [{ itemKey: 'flower_rose_elpaso', qty: 2 }, { itemKey: 'flower_daisy', qty: 1 }] },
    { key: 'arr_lavender_bouquet', name: '薰衣草束',   flowers: [{ itemKey: 'flower_lavender', qty: 3 }] },
    { key: 'arr_sunflower_bouquet', name: '向日葵束',   flowers: [{ itemKey: 'flower_sunflower', qty: 1 }, { itemKey: 'flower_daisy', qty: 2 }] },
    { key: 'arr_gypsophila_bouquet', name: '满天星束',   flowers: [{ itemKey: 'flower_gypsophila', qty: 3 }] },
    { key: 'arr_peony_bouquet', name: '芍药束',   flowers: [{ itemKey: 'flower_peony', qty: 2 }, { itemKey: 'flower_gypsophila', qty: 1 }] },
    // 2026-12-22 新增 7 种花的固定花束（插花面板是自由勾选，这几条是给品种库/备份用的固定搭配）
    { key: 'arr_lisianthus_bouquet', name: '洋桔梗束', flowers: [{ itemKey: 'flower_lisianthus', qty: 2 }, { itemKey: 'flower_gypsophila', qty: 1 }] },
    { key: 'arr_ranunculus_bouquet', name: '毛茛束',   flowers: [{ itemKey: 'flower_ranunculus', qty: 3 }] },
    { key: 'arr_gerbera_bouquet', name: '非洲菊束', flowers: [{ itemKey: 'flower_gerbera', qty: 2 }, { itemKey: 'flower_eucalyptus', qty: 1 }] },
    { key: 'arr_delphinium_bouquet', name: '飞燕草束', flowers: [{ itemKey: 'flower_delphinium', qty: 1 }, { itemKey: 'flower_daisy', qty: 2 }] },
    { key: 'arr_freesia_bouquet', name: '小苍兰束', flowers: [{ itemKey: 'flower_freesia', qty: 3 }] },
    { key: 'arr_dusty_miller_bouquet', name: '银叶菊束', flowers: [{ itemKey: 'flower_dusty_miller', qty: 3 }, { itemKey: 'flower_gypsophila', qty: 1 }] },
    { key: 'arr_eucalyptus_bouquet', name: '尤加利叶束', flowers: [{ itemKey: 'flower_eucalyptus', qty: 3 }] },
    { key: 'arr_mixed_bouquet',    name: '混搭花束',   flowers: [], anyFlowers: 3 },
  ];

  // ============================================================
  // 4. 派生索引
  // ============================================================

  const ITEMS = Object.create(null);
  CROPS.forEach(c => { ITEMS[c.key] = c; });
  FISH.forEach(f => { ITEMS[f.key] = f; });
  PANTRY.forEach(p => { ITEMS[p.key] = Object.assign({ cat: 'pantry' }, p); });
  FERT.forEach(f => { ITEMS[f.key] = Object.assign({ cat: 'fert' }, f); });
  RECIPES.forEach(r => { ITEMS[r.key] = Object.assign({ cat: 'dish' }, r); });
  BOUQUETS.forEach(b => { ITEMS[b.key] = Object.assign({ cat: 'arr' }, b); });
  // 摘下来的碗莲花 → 花材 (能进插花系统)
  LOTUS_FLOWERS.forEach(f => { ITEMS[f.key] = f; });

  const CAT_NAME = {
    veg: '蔬菜', fruit: '水果', flower: '花卉', fish: '鱼',
    dish: '成品菜', arr: '插花', pantry: '常备', seed: '种子', fert: '肥料',
  };

  // ============================================================
  // 5. 菜地逻辑 (S2a) —— 【门闸式】时间模型
  // ============================================================
  //
  //   每进入一个新阶段, 作物就是【干的】→ 时间【完全不走】, 卡在那一段。
  //   浇一次水, 这段才开始跑; 跑满自动进下一段, 又是干的, 等下一次浇水。
  //   → 浇水不是加速器, 是【开关】。
  //   → 播种自带一次浇水 (种子入土带水), 播完直接开始发芽。
  //
  //   状态存 crops 表, 一行 = 一个坑:
  //     { id, plotId, slotIndex, itemKey, plantedAt,
  //       stageKey, stageStartedAt, harvestsDone, fertCount }
  //   stageStartedAt = null → 干的 (卡住); 有值 → 本段从这一刻开始跑。
  //
  //   ⚠️ 下面全是纯函数 —— 不写库、不看页面。关页面照长 (靠时间戳算)。
  // ============================================================

  const HOUR_MS = 3600000;

  /** 一个品种在某轮 (第 1 轮 / 重复轮) 各阶段多少小时 */
  function stageHoursFor(def, round) {
    if (!def) return [];
    if (!round || round <= 1) return (def.stageHours || []).slice();
    const full = regrowStageHours(def);
    const keys = def.stageKeys || STAGE_KEYS_FLOWER;
    // 2026-12-20: 加了「播种」段之后, 重复轮【不能】再从种子开始 ——
    //   上一轮收完植株还在, 是从「发芽」接着长。
    //   所以: 播种段时长置 0, 总时长重新摊到 发芽→成熟 这几段上。
    const from = Math.max(0, keys.indexOf('sprout'));
    if (from === 0) return full;
    const total = full.reduce(function (a, b) { return a + b; }, 0);
    const tail = full.slice(from);
    const tailSum = tail.reduce(function (a, b) { return a + b; }, 0) || 1;
    const out = keys.map(function () { return 0; });
    const sub = splitStages(total, tail.map(function (h) { return h / tailSum; }));
    for (let i = 0; i < sub.length; i += 1) out[from + i] = sub[i];
    return out;
  }

  /** 算一个坑现在什么状态 */
  function plotSlotState(row, now) {
    const def = row && ITEMS[row.itemKey];
    const stageKeys = def ? (def.stageKeys || STAGE_KEYS_FLOWER) : STAGE_KEYS_FLOWER;
    const round = (Number(row && row.harvestsDone) || 0) + 1;
    if (!def) {
      return {
        ok: false, def: null, stageKeys,
        stageKey: stageKeys[0], stageIndex: 0, stageName: STAGE_NAMES[stageKeys[0]],
        stageHours: 0, hours: [], round: 1,
        dry: true, mature: false, elapsedHours: 0, remainHours: 0,
        harvestsLeft: 0, fertCount: 0, canWater: false, needsWater: true,
        stageTimeCut: 0, effStageHours: 0, fertUsed: {},
      };
    }
    const hours = stageHoursFor(def, round);
    let idx = stageKeys.indexOf(row.stageKey);
    if (idx < 0) idx = 0;
    const stageHours = hours[idx] || 0;
    // 2026-12-23: 施肥扣掉的时间记在 row.stageTimeCut (小时) —— 段时长不变, 只把「有效时长」缩短。
    //   ⚠️ 不能改 stageStartedAt: 那样页面一刷新就还原了, 而且看不出扣了多少。
    const stageTimeCut = Math.max(0, Number(row.stageTimeCut) || 0);
    const effStageHours = Math.max(0, stageHours - stageTimeCut);
    const startedAt = row.stageStartedAt == null ? null : Number(row.stageStartedAt);
    const dry = startedAt == null;
    const elapsedH = dry ? 0 : Math.max(0, (now - startedAt) / HOUR_MS);
    const stageDone = !dry && elapsedH >= effStageHours;
    const isLast = idx >= stageKeys.length - 1;
    const mature = isLast && stageDone;
    return {
      ok: true, def, stageKeys,
      stageKey: stageKeys[idx],
      stageIndex: idx,
      stageName: STAGE_NAMES[stageKeys[idx]] || stageKeys[idx],
      stageHours, hours, round,
      dry, mature,
      elapsedHours: elapsedH,
      remainHours: dry ? effStageHours : Math.max(0, effStageHours - elapsedH),
      harvestsLeft: Math.max(0, (def.regrow || 1) - (Number(row.harvestsDone) || 0)),
      fertCount: Number(row.fertCount) || 0,
      canWater: dry && !mature,
      needsWater: dry && !mature,
      stageTimeCut,
      effStageHours,
      fertUsed: row.fertUsed || {},
    };
  }

  /**
   * 阶段推进 —— 跑完一段就进下一段 (新的一段是干的, 要再浇一次)。
   * @returns {object|null} 需要改的 row; null = 不用改。
   */
  function plotAdvance(row, now) {
    const st = plotSlotState(row, now);
    if (!st.ok || st.dry || st.mature) return null;
    if (st.elapsedHours < st.effStageHours) return null;   // 这段还没跑完 (扣过时)
    const nextIdx = st.stageIndex + 1;
    if (nextIdx >= st.stageKeys.length) return null;    // 已是最后一段 = 成熟, 等收获
    return Object.assign({}, row, {
      stageKey: st.stageKeys[nextIdx],
      stageStartedAt: null,      // 新的一段是干的 —— 卡住, 等浇水
      stageTimeCut: 0,           // 新的一段没有扣时
    });
  }

  /**
   * 浇水 —— 把「干的」那一段放行。
   * @returns {object|null} 改后的 row; null = 不用浇 (不是干的 / 已成熟)。
   */
  function plotWater(row, now) {
    const st = plotSlotState(row, now);
    if (!st.ok || !st.dry || st.mature) return null;
    return Object.assign({}, row, { stageStartedAt: now });
  }

  /**
   * 播种 —— 新行。播种自带一次浇水 (种子入土带水), 所以第一段直接开跑。
   */
  function plotSow(itemKey, plotId, slotIndex, now) {
    const def = ITEMS[itemKey];
    if (!def) return null;
    return {
      plotId, slotIndex, itemKey,
      plantedAt: now,
      stageKey: (def.stageKeys || STAGE_KEYS_FLOWER)[0],
      stageStartedAt: now,     // ← 播种即浇过第一遍
      harvestsDone: 0,
      fertCount: 0,
      stageTimeCut: 0,         // 2026-12-23: 施肥扣掉的小时数 (当前阶段)
      fertUsed: {},            // { 阶段: [肥料key, ...] } —— 每种肥每阶段只能用 1 次
    };
  }

  /**
   * 单个坑的产量 (2026-12-23: 施肥不再增产, 只减时间)。
   *
   * ⚠️ 2026-12-20 改成【按坑算】—— 以前整块地 6 个坑只能种同一种,
   *    所以乘 PLOT_SLOTS 一起算; 现在每坑可以种不同的菜, 产量必须逐坑算。
   */
  function plotRowYield(row) {
    const def = row && ITEMS[row.itemKey];
    if (!def) return 0;
    return Number(def.yield) || 0;
  }

  /**
   * 收获之后这一轮变成什么样。
   * @returns {{done:boolean, row:object|null}} done=true = 这一茬种完了, 地要回「未翻土」
   */
  function plotAfterHarvest(row) {
    const def = row && ITEMS[row.itemKey];
    if (!def) return { done: true, row: null };
    const done = (Number(row.harvestsDone) || 0) + 1;
    const total = Number(def.regrow) || 1;
    if (done >= total) return { done: true, row: null };
    // 2026-12-20: 新一轮从「发芽」接着长, 不回「播种」(植株还在)
    const keys = def.stageKeys || STAGE_KEYS_FLOWER;
    const startIdx = Math.max(0, keys.indexOf('sprout'));
    // 还有下一轮 → 退回发芽, 【干的】(新一轮第一段要重新浇一次水)
    return {
      done: false,
      row: Object.assign({}, row, {
        harvestsDone: done,
        stageKey: keys[startIdx],
        stageStartedAt: null,
        fertCount: 0,
        stageTimeCut: 0,     // 新一轮重新算
        fertUsed: {},        // 新一轮每种肥又能各用一次
      }),
    };
  }

  /**
   * 施肥 —— 2026-12-23 重做: 缩短【当前阶段】时间, 不再增产。
   *   每种肥在每个坑的每个阶段只能用 1 次 (有机肥不限次数)。
   * @param {object} row      坑记录
   * @param {string} [fertKey] 肥料 key; 不传 = 普通肥 (兼容旧调用)
   * @returns {object|null} 改后的 row; null = 这个坑这个阶段不能施这种肥了
   */
  function plotFertilize(row, fertKey) {
    const key = fertKey || 'fert_normal';
    const def = FERT_BY_KEY[key];
    if (!def) return null;
    const st = plotSlotState(row, Date.now());
    if (!st.ok || st.mature) return null;
    const stage = st.stageKey;
    const used = Object.assign({}, row.fertUsed || {});
    const list = used[stage] || [];
    // 有机肥不限次数, 其它每种每阶段 1 次
    if (!def.unlimited) {
      if (list.indexOf(key) >= 0) return null;
      if (list.length >= 3) return null;   // 普通/高速/极速 各 1 次 = 最多 3 条
    }
    // 扣多少: 有机肥 = 这个阶段直接结束; 其它 = 有效时长的百分比
    const eff = st.effStageHours;
    if (eff <= 0) return null;             // 这段已经被催熟了
    const base = Number(row.stageTimeCut) || 0;
    // ⚠️ 有机肥要写成 base + eff (= 这个阶段原本的总时长), 不是 eff 本身 ——
    //    eff 已经是「扣完之后还剩多少」, 拿它当总时长会把已扣的部分退回去。
    const nextCut = def.unlimited ? (base + eff) : base + Math.min(st.remainHours, eff * def.cutPct);
    if (nextCut - base <= 0.001) return null;
    used[stage] = list.concat([key]);
    return Object.assign({}, row, {
      stageTimeCut: nextCut,
      fertUsed: used,
      fertCount: (Number(row.fertCount) || 0) + 1,
    });
  }

  /** 施肥能加多少产量 —— 已废弃 (2026-12-23 起施肥不增产) */
  function plotFertBonus() { return 0; }

  /**
   * 菜畦现状 —— 【给 AI 看的】(决定他去不去干活、去干什么)。
   *
   * 【为什么必须有】(2026-12-19, S2b)
   *   家具的 interactions 只能告诉 AI「菜畦【可以】浇水/施肥/收获」,
   *   告诉不了他「【现在】该不该去」。少了这一层, AI 面对菜畦只有两个选择:
   *   瞎挑一个 (大概率白跑一趟), 或者干脆不理它。
   *   → 这里算出一句话 (message) + 一个该做的动作 (urgentAction), 宿主拼进提示词即可。
   *
   * 【纯函数】不读库不写库 —— 沙盒那边通过 parent.GardenCatalog 调同一个实现,
   *   全项目只有这一份算法 (跟 plotWater / plotRowYield 一样)。
   *
   * 【优先级】熟了先收 > 该浇水 > 施肥
   *   · 熟了不收 → 这一轮白种了 (浪费)
   *   · 干了 → 时间【完全不走】, 菜根本不长 (最急)
   *   · 施肥 → 只加产量, 不影响生长 → 最后再说
   *
   * @param {Array}  crops      这一块地的 6 个坑 (store.listCrops 的结果)
   * @param {string} plotState  地块状态 (idle / tilled / sown)
   * @param {number|object} now 当前时间戳
   * @param {number|object} fertHave 库存里还剩几份肥料
   *        —— 2026-12-23 起可以是 {fert_normal:3, fert_fast:1, ...};
   *           传数字则当成「普通肥 N 份」(兼容老调用)。
   * @returns {object} 现状快照 (见下面的字段)
   */
  function plotStatus(crops, plotState, now, fertHave, plotLabel) {
    // 2026-12-22: 花箱也复用这套判定 → 播报里的「菜畦」要能换词,
    //   否则 AI 会说「菜畦里的玫瑰渴了」。默认还是「菜畦」, 菜畦那边一个字不用改。
    const label = String(plotLabel || '菜畦');
    const list = Array.isArray(crops) ? crops : [];
    const fertMap = (typeof fertHave === 'number') ? { fert_normal: fertHave } : (fertHave || {});
    const fertTotal = FERT.reduce(function (a, f) {
      return a + Math.max(0, Number(fertMap[f.key]) || 0);
    }, 0);
    const status = {
      plotState: plotState || 'idle',
      hasCrop: list.length > 0,
      cropName: null,
      stageName: null,
      needsWater: false,
      canHarvest: false,
      canFertilize: false,
      fertHave: fertTotal,
      ferts: fertMap,           // 每种肥各剩几份 (2026-12-23)
      fertUsed: 0,
      // 2026-12-20: 每坑可以种不同的菜 —— 多带几个统计字段给 UI/AI 用
      ripeCount: 0,
      dryCount: 0,
      emptySlots: Math.max(0, PLOT_SLOTS - list.length),
      cropNames: [],          // 地里现在有哪几样 (去重)
      urgentAction: null,     // 'harvest' / 'water' / 'fertilize' / null
      message: '',            // 给 AI 看的一句话
    };

    // 地里没东西 —— 种什么归用户管, AI 不用去
    if (!status.hasCrop) {
      status.message = status.plotState === 'tilled'
        ? label + '已经翻好土, 还没播种 (种什么归用户管)'
        : label + '是空的, 什么都没种';
      return status;
    }

    const names = [];
    let stageName = null;
    let fertUsed = 0;
    let fertPending = 0;          // 还能施的坑数 (该坑当前阶段还有可用的肥)
    let fertMsg = '';             // 能施什么肥 (给 AI 看)
    let dryCount = 0;
    let ripeCount = 0;
    for (const row of list) {
      const st = plotSlotState(row, now);
      if (!st.ok) continue;
      if (names.indexOf(st.def.name) < 0) names.push(st.def.name);
      if (!stageName) stageName = st.stageName;
      if (st.needsWater) dryCount += 1;
      if (st.mature) ripeCount += 1;
      fertUsed = Math.max(fertUsed, st.fertCount || 0);
      // ⚠️ 2026-12-23: 能不能施 = 这个坑的【当前阶段】还有库存里的某种肥没用过
      const usedList = (st.fertUsed && st.fertUsed[st.stageKey]) || [];
      const usable = FERT.filter(function (f) {
        if ((Number(fertMap[f.key]) || 0) <= 0) return false;
        if (f.unlimited) return true;
        return usedList.indexOf(f.key) < 0;
      });
      if (usable.length) {
        fertPending += 1;
        usable.forEach(function (f) {
          if (fertMsg.indexOf(f.name) < 0) fertMsg += (fertMsg ? '、' : '') + f.name;
        });
      }
    }

    // 一样 → 直接报名字; 多样 → 「3 样菜 (番茄/黄瓜/玉米)」
    const name = names.length <= 1
      ? (names[0] || '菜')
      : (names.length + ' 样菜（' + names.join('/') + '）');
    status.cropName = names.length <= 1 ? (names[0] || null) : name;
    status.cropNames = names;
    status.stageName = stageName;
    status.ripeCount = ripeCount;
    status.dryCount = dryCount;
    status.needsWater = dryCount > 0;
    status.canHarvest = ripeCount > 0;      // 有熟的就能收 (不再要求全熟)
    status.fertUsed = fertUsed;
    status.canFertilize = status.fertHave > 0 && fertPending > 0;
    status.fertPending = fertPending;
    status.fertUsable = fertMsg;

    if (ripeCount > 0) {
      status.urgentAction = 'harvest';
      status.message = ripeCount >= list.length
        ? label + '里的' + name + '熟了, 可以收了'
        : label + '里有 ' + ripeCount + '/' + list.length + ' 个坑熟了 (' + name + '), 可以收';
    } else if (dryCount > 0) {
      status.urgentAction = 'water';
      status.message = dryCount >= list.length
        ? label + '里的' + name + '渴了 (时间停在原地没长), 该浇水'
        : label + '里有 ' + dryCount + ' 个坑渴了 (时间停在原地), 该浇水';
    } else if (status.canFertilize) {
      status.urgentAction = 'fertilize';
      status.message = label + '里的' + name + '正在长, 可以施肥缩短这个阶段的时间 (还有 '
        + (status.fertUsable || '肥') + ')';
    } else {
      status.message = label + '里的' + name + '正在长, 不用管';
    }
    return status;
  }

  // ============================================================
  // 6. 对外 API
  // ============================================================

  const api = {
    CROPS, FISH, PANTRY, FERT, FERT_BY_KEY, RECIPES, BOUQUETS, ITEMS, CAT_NAME,
    LOTUS_FLOWERS,
    FISHING, fishTimeOk, pickFishByShadow, rollShadow, biteDelayMs, rollFishSize, isShowOffFish,
    STAGE_KEYS, STAGE_KEYS_VEG, STAGE_KEYS_FLOWER, STAGE_NAMES,
    REGROW_RATIO, FERT_BONUS, FERT_MAX_PER_ROUND, FERT_MAX_PER_STAGE, FERT_INITIAL_GIFT,
    FERT_GIFT_KEY, PLOT_SLOTS,
    SCRAP_PER_DISH, SCRAP_PER_FERT, COMPOST_HOURS, COMPOST_SCRAP_CAP, COMPOST_BIN_ID,
    COMPOST_TABLE, COMPOST_DOUBLE_CHANCE, COMPOST_PITY_LIMIT,

    /** 拆阶段（纯函数, 外部也能调, 方便以后加品种时预览） */
    splitStages,
    /** 重复收获轮各阶段多少小时（纯函数） */
    regrowStageHours,

    /** 取物品定义（没有就返回 null） */
    getItem(key) { return ITEMS[key] || null; },

    /** 取中文名（未知 key 原样返回 —— AI 造的菜 key 是 dish_xxx 这类动态的） */
    name(key) { return (ITEMS[key] && ITEMS[key].name) || key; },

    /** 是不是厨房常备（不占库存） */
    isPantry(key) { return !!(ITEMS[key] && ITEMS[key].cat === 'pantry'); },

    /**
     * 是不是【自己种的】作物（蔬菜 / 水果）。
     *
     * 【为什么单拎出来】(S3 做菜, 用户 2026-12-20)
     *   「菜谱不严格按照有的蔬菜, 只要用上种的蔬菜就行」——
     *   做菜必须至少用上一样自己种的, 不然就变成「拿买的菜做买的菜」了。
     */
    isPlantedCrop(key) {
      const def = ITEMS[key];
      return !!(def && (def.cat === 'veg' || def.cat === 'fruit'));
    },

    /**
     * 这道菜现在能不能做 —— S3 做菜的判定规则 (用户 2026-12-20)。
     *
     *   ① 菜谱里【至少一样】是自己种的 (veg_* / fruit_*) 且在库存里
     *      → 「只要用上种的蔬菜就行」
     *   ② pantry_* (油盐酱醋糖蛋姜葱奶米) 默认是买的 → 不占库存、不算缺料
     *   ③ 其它料 (鱼等) 要有库存
     *   ④ 数量要够 (库存 qty >= 菜谱 qty)
     *
     * @param {object} recipe   RECIPES 里的一条
     * @param {Array}  items    listInventory() 的结果 [{itemKey, qty, cat}]
     * @returns {{ok:boolean, missing:string[], planted:string[], consume:Array}}
     *          consume = 真正要从库存扣掉的 [{itemKey, qty}] (不含 pantry)
     */
    recipeStatus(recipe, items) {
      const out = { ok: false, missing: [], planted: [], consume: [] };
      if (!recipe || !Array.isArray(recipe.ingredients)) return out;
      const list = Array.isArray(items) ? items : [];
      const qtyOf = {};
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && list[i].itemKey) {
          qtyOf[list[i].itemKey] = (qtyOf[list[i].itemKey] || 0) + (Number(list[i].qty) || 0);
        }
      }
      const catName = (key) => (ITEMS[key] && ITEMS[key].name) || key;

      const needMap = {};
      const plantedUsed = [];
      const fishKeys = [];
      for (let i = 0; i < recipe.ingredients.length; i += 1) {
        const ing = recipe.ingredients[i] || {};
        const key = String(ing.itemKey || '');
        const qty = Math.max(0, Number(ing.qty) || 0);
        if (!key || qty <= 0) continue;

        // ANY_FISH → 任意一种鱼都行 (2026-12-24 鱼实装了, 钓鱼钓上来就是 fish_* 库存)
        //   ⚠️ 2026-12-24: 原来这里【只做存在性检查就 continue】→ 鱼压根没进 needMap,
        //     于是 consume 不扣鱼 → 白吃一条鱼 (实测: 做完成蒸鱼库存里鲫鱼还是 1 条)。
        //     现在按【实际库存】挑具体的鱼进 needMap, 数量不够就跨品种接着扣。
        if (key === 'ANY_FISH') {
          const fishList = list.filter((it) => String(it.cat || '') === 'fish' && (Number(it.qty) || 0) > 0);
          if (!fishList.length) { out.missing.push('鱼'); continue; }
          plantedUsed.push('ANY_FISH');   // 鱼也算「主料」(见下面 out.ok 的说明)
          let remain = qty;
          for (let fi = 0; fi < fishList.length && remain > 0; fi += 1) {
            const take = Math.min(remain, Number(fishList[fi].qty) || 0);
            if (take <= 0) continue;
            const fk = fishList[fi].itemKey;
            needMap[fk] = (needMap[fk] || 0) + take;
            remain -= take;
          }
          if (remain > 0) out.missing.push('鱼');   // 库存里的鱼不够菜谱要的数量
          continue;
        }
        if (isPantryKey(key)) continue;              // ② 调料免费
        if (isPlantedKey(key)) plantedUsed.push(key); // ① 自己种的

        needMap[key] = (needMap[key] || 0) + qty;
      }

      const keys = Object.keys(needMap);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if ((qtyOf[k] || 0) < needMap[k]) out.missing.push(catName(k));
      }
      // ③ 鱼那类「非种植」的料, 也要有库存 (没有就缺)
      for (let i = 0; i < keys.length; i += 1) {
        if (!isPlantedKey(keys[i])) fishKeys.push(keys[i]);
      }
      out.planted = plantedUsed;
      out.consume = keys.map((k) => ({ itemKey: k, qty: needMap[k] }));
      // ⚠️ 2026-12-24 用户拍板「鱼算主料, 直接能做」——
      //   原来这里要求 plantedUsed.length > 0 (菜谱里至少一样【自己种的】veg_/fruit_),
      //   结果三道鱼菜 (清蒸鱼/鱼汤/糖醋鱼) 永远差这一条 → reason:'no_planted',
      //   鱼能进冰箱但一道也做不出来。现在 ANY_FISH 命中时也会进 plantedUsed。
      //   注意: 只放宽不收紧 —— 其它菜本来就有 veg_/fruit_, 判定不变。
      out.ok = out.missing.length === 0 && plantedUsed.length > 0;
      if (!plantedUsed.length) {
        out.reason = 'no_planted';
      }
      return out;
    },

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
          // ⚠️ 每个品种自己的阶段序列 (菜 3 段 / 花 5 段), 别再发全局 STAGE_KEYS
          stages: (c.stageKeys || STAGE_KEYS_FLOWER).slice(),
        })),
        fert: FERT.map(f => ({ key: f.key, name: f.name, bonus: FERT_BONUS })),
        plotSlots: PLOT_SLOTS,
        fertMaxPerRound: FERT_MAX_PER_ROUND,
      };
    },

    // ── 菜地逻辑 (S2a) —— 全部是纯函数, 详见第 5 节 ──
    stageHoursFor,
    plotSlotState,
    plotAdvance,
    plotWater,
    plotSow,
    plotRowYield,
    plotAfterHarvest,
    plotFertilize,
    plotFertBonus,
    plotStatus,

    // ── 碗莲 (2026-12-23) ──
    LOTUS,
    LOTUS_MAX,
    LOTUS_STAGES,
    LOTUS_STAGE_HOURS,
    lotusStageOf,
    lotusTextureOf,
  };

  window.GardenCatalog = api;
  // 给别的模块用（模块之间不共享作用域, 但 window 是共享的）
  if (typeof globalThis !== 'undefined') globalThis.GardenCatalog = api;
})();
