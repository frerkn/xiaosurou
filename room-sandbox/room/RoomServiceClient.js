/**
 * 花园小屋 —— 本地状态仓库 (纯前端化, 2026-12-06)
 * ============================================================================
 *
 * ⚠️ 这个文件以前是「后端 REST / SSE 客户端」。现在**不再发任何网络请求**。
 *    文件名和类名保持不变是刻意的: RoomScene.js 和 main.js 依赖它的
 *    11 个方法名 + 8 个 `room:*` 事件契约, 契约不变才能让下游几乎不用改。
 *    等前端化彻底完工 (切片 D) 再考虑改名, 现在改名纯属无谓的 diff。
 *
 * ── 现在它管三件事 ──────────────────────────────────────────────────────
 *
 * 1) 角色状态 (owner / companion): 位置、所在房间、当前动作、坐着哪件家具。
 *    以前这些只存在后端 SQLite 的 `characters` 表里, 刷新就没了 (或者要
 *    停服才能存)。现在存在浏览器本地:
 *        localStorage["room-mcp-kit:characters:v1"]
 *    结构:
 *        {
 *          version: 1,
 *          characters: [{
 *            id, display_name,
 *            room,                        // 这个角色现在在哪间房
 *            positions: { <roomId>: {x,y} },   // 每间房各记一个落点
 *            direction, activity,
 *            active_furniture_id, interaction, slot_id,
 *            mood,
 *          }]
 *        }
 *
 *    ⚠️ 为什么位置要**按房间分开记**: 角色从客厅走进卧室, 卧室的落点和
 *    客厅的落点是两个不同的坐标。记成一份的话, 切房时会把上一个房间的
 *    坐标搬过来, 小人就站在新房间的墙里。
 *
 * 2) 家具: **不归这里管**。
 *    纯前端化之后家具的唯一权威是
 *        「各房 initial-state.json 种子 + 浏览器本地的布局/槽位/实例」
 *    RoomScene.loadRoomData() 加载房间时就已经全量套好了
 *    (createFurniture → applyLocalInstances → applySavedLayout → applyLocalSlots),
 *    所以这里**不需要**再下发一份家具快照覆盖回去 ——
 *    以前后端那份快照覆盖回来, 正是「用户刚拖完家具, 画面自己跳回去」的
 *    根源 (RoomScene.applyAuthorityState 里的 locallyOwned 保护就是在挡这个)。
 *
 * 3) 对外提供 330 可以直接调的 JS 接口 (companion 的移动 / 坐下 / 进房),
 *    代替以前那 5 个 MCP 工具 (room_get_state / room_move / room_use_furniture
 *    / room_stop / room_enter_door)。见本文件底部「companion 控制层」。
 *
 * ── 事件契约 (不变) ─────────────────────────────────────────────────────
 *    room:authority-state  本地权威快照 (替代后端 SSE 推送)
 *    room:service          服务状态 (纯前端下恒为 connected=true)
 *    room:state            场景实时状态 (由 RoomScene.publishState 派发)
 *    room:interact / room:notice / room:pose-state / room:layout-snapshot ...
 *                          这些本来就由 RoomScene / main.js 派发, 不变。
 * ============================================================================
 */

const CHARACTERS_STORAGE_KEY = "room-mcp-kit:characters:v1";
const CHARACTERS_STORAGE_VERSION = 1;
const SAVE_DEBOUNCE_MS = 250;
const WALK_TIMEOUT_MS = 15000;
const WALK_POLL_MS = 60;

/**
 * 蘑菇小镇的「房间 id」—— 2026-12-29。
 *
 * 【为什么 2D 小屋要认识一个不在屋里的房间】
 *   用户 2026-12-29:「男娃和宠物在整个世界只能有一个坐标」。
 *   以前 2D 小屋和 3D 小镇各存各的角色状态 → 同一时间真有两个男娃。
 *   现在整个世界只有一份「谁在哪」, 2D 这边用一个普通的 room id 来表示
 *   「他不在屋里, 他在镇上」:
 *
 *     record.room = 'mushroomTown'
 *
 *   然后 2D 侧【一行 Phaser 代码都不用改】就能把他从每间屋的画面里抹掉 ——
 *   RoomScene.applyAuthorityState 本来就有这条规则:
 *     roleRoom !== currentRoomId → destroyActorIfPresent(那个角色)
 *   ('mushroomTown' 永远不等于任何一间屋的 id → 每间屋都不显示他)
 *
 *   🌍 于是「一个世界一个坐标」就成立了:
 *     屋里那间房的 record.room  = 'garden'  → 他在花园, 屋里显示他
 *     镇上那间房的 record.room  = 'mushroomTown' → 他在镇上, 屋里不显示他
 *   两边共用同一个 characterRecords (同一份 localStorage), 不再是两份状态。
 */
const TOWN_ROOM_ID = "mushroomTown";

/**
 * 场景动作 -> 对外活动名。
 *
 * 以前活动名是后端发的 ("sit" / "sleep" / "moving"), 界面上按这套词翻译
 * (main.js 的 ACTIVITY_LABELS)。现在活动名由前端自己定, 必须在场景动作
 * ("sitting" / "sleeping" / "walking") 和界面词表之间做一次翻译,
 * 否则角色卡上会直接显示英文 "sitting"。
 */
const ACTIVITY_BY_ACTION = {
  idle: "idle",
  walking: "moving",
  sitting: "sit",
  sleeping: "sleep",
  resting: "rest",
  working: "work",
  reading: "read",
  watching_tv: "watch_tv",
  scrubbing: "scrub",
  cooking: "cook",
  // 2026-12-19 (S2b): 菜畦农活 —— 走到菜畦旁边干完就结束 (不配动作贴图),
  //   这里照样给个活动名, 否则角色卡上会显示英文 "watering"。
  watering: "water",
  fertilizing: "fertilize",
  harvesting: "harvest",
};

/** 菜畦的家具 id (跟 garden/initial-state.json 对上) */
const VEG_PLOT_ID = "garden-veg-plot-1";
/** 2026-12-21 S4: 三个花箱 (2 横 1 竖), 各自独立 */
// 3 横 + 1 竖 (2026-12-22 用户要三个横的)
const FLOWER_BOX_IDS = ["garden-flower-box-h1", "garden-flower-box-h2", "garden-flower-box-h3", "garden-flower-box-v1"];
/** 花箱 id -> 人话名字 (跟花箱面板的标题一致) */
const FLOWER_BOX_LABELS = {
  "garden-flower-box-h1": "花箱·横一",
  "garden-flower-box-h2": "花箱·横二",
  "garden-flower-box-h3": "花箱·横三",
  "garden-flower-box-v1": "花箱·竖",
};
// 2026-12-22 S5: 客厅茶几上的花瓶 (种子里 openPanel:"vase")
const VASE_ID = "home-vase-1";

/**
 * 读菜畦现状 (S2b) —— 给 AI 看的「该不该去干活」。
 *
 * 【为什么在这里读】houseMap() 要把状态带给宿主, 而菜畦模块 (room-vegplot.js)
 *   只在花园这间房被装进场景时才挂上 entry。可 houseMap 是【全屋】清单 ——
 *   用户在客厅时花园根本没加载, 那菜畦模块里什么都没挂。
 *   → 所以这里自己读一次宿主 GardenDB + 品种库算 (跟沙盒是不是在花园无关)。
 *
 * ⚠️ 读不到就返回 null —— 宿主那边会显示「菜畦状态读不到」, 而不是假装「不用管」。
 */
async function readVegPlotStatus() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
    } catch (e) { /* 跨域就用自己的 */ }
    const store = host.GardenStore;
    const catalog = host.GardenCatalog;
    if (!store || !catalog || typeof catalog.plotStatus !== "function") return null;
    const [plot, crops, inv] = await Promise.all([
      store.getPlot(VEG_PLOT_ID),
      store.listCrops(VEG_PLOT_ID),
      store.listInventory(),
    ]);
    const ferts = {};
    (inv || []).forEach((it) => {
      if (it && String(it.cat) === "fert") ferts[it.itemKey] = Number(it.qty) || 0;
    });
    const status = catalog.plotStatus(
      crops || [],
      plot ? plot.state : "idle",
      Date.now(),
      ferts,
    );
    status.plotId = VEG_PLOT_ID;
    return status;
  } catch (e) {
    console.warn("[小屋] 菜畦现状读不到", e);
    return null;
  }
}

/**
 * 冰箱库存 + 现在能做的菜 (2026-12-20 S3 做菜)
 *
 * 【为什么必须带上】以前 AI 的提示词里【完全没有库存】——
 *   它不知道冰箱里有番茄, 就永远不会说「我做个番茄炒蛋」。
 *   现在库存 / 能做的菜 / 怎么报菜名 全挂到 houseMap 上带给宿主。
 */
async function readCookStatus() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
    } catch (e) { /* 跨域就用自己的 */ }
    const store = host.GardenStore;
    if (!store || typeof store.inventoryBrief !== "function") return null;
    const [items, dishes] = await Promise.all([
      store.inventoryBrief(),
      (typeof store.cookable === "function") ? store.cookable() : Promise.resolve([]),
    ]);
    return {
      items: items || [],
      cookable: (dishes || []).filter((d) => d.ok),
      total: (items || []).length,
    };
  } catch (e) {
    console.warn("[小屋] 库存读不到", e);
    return null;
  }
}

/**
 * 花箱现状 (2026-12-21 S4) —— 三个箱子各自的「该浇水 / 能收 / 不用管」。
 *   每个箱子单独一份 status, AI 才知道该去哪个箱子。
 */
async function readFlowerBoxStatus() {
  const w = (typeof window !== "undefined") ? window : globalThis;
  let host = w;
  try {
    if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
  } catch (e) { /* ignore */ }
  const store = host.GardenStore;
  const catalog = host.GardenCatalog;
  if (!store || !catalog || typeof catalog.plotStatus !== "function") return null;
  // ⚠️ 三个箱子【并行】读 —— 串行会让 houseMap 超过宿主的 8s 超时,
  //    表现是整张 houseMap 拿不到 (菜畦也跟着看不见)。
  const pairs = await Promise.all(FLOWER_BOX_IDS.map(async (id) => {
    const [plot, crops] = await Promise.all([store.getPlot(id), store.listCrops(id)]);
    return [id, plot, crops || []];
  }));
  const out = {};
  pairs.forEach(([id, plot, crops]) => {
    // 🔴 2026-12-28: 补上第 5 个参数 (plotLabel) —— 以前没传, plotStatus 默认
    //   自称「菜畦」, 于是 AI 的提示词里写着「菜畦里的玫瑰渴了」(花箱里种的是花)。
    //   AI 看到「菜畦」会去菜畦那儿浇水, 花箱一直没人管。
    const st = catalog.plotStatus(crops, plot ? plot.state : "idle", Date.now(), 0, "花箱");
    st.plotId = id;
    out[id] = st;
  });
  return out;
}

/**
 * 花箱可种的花品种 (2026-12-23) —— 给 AI 看的「有哪些花可以种」。
 *
 * 【为什么要有】用户实测:「今天种花发现 AI 不知道有哪些品种的花种可以种,
 *   想询问他的意见种什么也不行」。以前提示词里只有「花箱能浇水/施肥/收」,
 *   花箱空着的时候连提都不提 → AI 完全不知道能种玫瑰、洋桔梗、飞燕草……
 *   → 这里从品种库 (GardenCatalog.CROPS) 把花卉品种捞出来挂到 houseMap 顶层。
 *   跟 gardenRoomCookStatus / gardenRoomVaseStatus 一个路子。
 */
async function readFlowerCatalog() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenCatalog) host = w.parent;
    } catch (e) { /* ignore */ }
    const catalog = host.GardenCatalog;
    if (!catalog || !Array.isArray(catalog.CROPS)) return null;
    const varieties = catalog.CROPS
      .filter((c) => c && c.cat === "flower")
      .map((c) => ({
        key: c.key,
        name: c.name,
        growHours: Number(c.growHours) || 0,
        yield: Number(c.yield) || 1,
        regrow: Number(c.regrow) || 1,
      }));
    // 2026-12-25: 菜 / 水果 / 碗莲的清单 ——
    //   用户原话「AI 现在只知道有哪些花可以种, 不知道有哪些菜和碗莲可以种,
    //   这两个的清单也给它一个啊, 不然我想问他种什么他都不知道」
    //   以前这里只过滤 cat === "flower" → AI 完全不知道菜畦能种什么。
    const vegetables = catalog.CROPS
      .filter((c) => c && (c.cat === "veg" || c.cat === "fruit"))
      .map((c) => ({
        key: c.key,
        name: c.name,
        cat: c.cat,
        growHours: Number(c.growHours) || 0,
        yield: Number(c.yield) || 1,
        regrow: Number(c.regrow) || 1,
      }));
    const lotus = Array.isArray(catalog.LOTUS)
      ? catalog.LOTUS.map((l) => ({ key: l.key, name: l.name }))
      : [];
    if (!varieties.length && !vegetables.length && !lotus.length) return null;
    // 四个箱子各自现在什么状态 (未翻土 / 已翻土 / 已种) —— AI 才知道该种哪个
    const store = host.GardenStore;
    const boxes = [];
    if (store && typeof store.getPlot === "function") {
      for (const id of FLOWER_BOX_IDS) {
        try {
          const [plot, crops] = await Promise.all([store.getPlot(id), store.listCrops(id)]);
          boxes.push({
            id,
            label: FLOWER_BOX_LABELS[id] || id,
            state: (plot && plot.state) || "idle",
            hasCrop: !!(crops && crops.length),
          });
        } catch (e) { /* 单个箱子读不到就跳过 */ }
      }
    }
    return { varieties, vegetables, lotus, lotusMax: Number(catalog.LOTUS_MAX) || 5, boxes, slotsPerBox: 2 };
  } catch (e) {
    console.warn("[小屋] 花种清单读不到", e);
    return null;
  }
}

/**
 * 花瓶现状 (2026-12-22 S5 插花)
 *   AI 要知道「客厅茶几上有个花瓶」「现在能拿哪些花去插」，
 *   不然它永远不会主动插花。
 */
async function readVaseStatus() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
    } catch (e) { /* 跨域就用自己的 */ }
    const store = host.GardenStore;
    if (!store || typeof store.inventoryBrief !== "function") return null;
    const items = (await store.inventoryBrief()) || [];
    // ⚠️ inventoryBrief() 返回的是 {key, name, cat, qty}（不是 itemKey）—— 两个都兼容
    const flowers = items
      .filter((it) => it.cat === "flower" && (Number(it.qty) || 0) > 0)
      .map((it) => ({ itemKey: it.itemKey || it.key, name: it.name, qty: Number(it.qty) || 0 }));
    let current = null;
    if (typeof store.latestArrangement === "function") {
      const arr = await store.latestArrangement();
      if (arr) {
        current = {
          name: arr.name || "",
          by: arr.by || "",
          createdAt: arr.createdAt || 0,
          flowers: (arr.flowers || []).map((f) => f.itemKey || f.key),
        };
      }
    }
    return { id: VASE_ID, flowers, current };
  } catch (e) {
    console.warn("[小屋] 花瓶读不到", e);
    return null;
  }
}

/**
 * 鱼塘现状 (2026-12-23)
 *   AI 要知道「现在什么时段 / 水面有没有鱼影 / 能不能钓」。
 */
async function readFishPondStatus() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
    } catch (e) { /* 跨域就用自己的 */ }
    const store = host.GardenStore;
    if (!store || typeof store.getPond !== "function") return null;
    const st = await store.getPond("garden-fish-pond-1");
    const catalog = host.GardenCatalog || w.GardenCatalog;
    const hour = new Date().getHours();
    const live = (catalog && Array.isArray(catalog.FISH))
      ? catalog.FISH.filter((f) => catalog.fishTimeOk(f.time, hour)).map((f) => f.name)
      : [];
    return {
      shadow: st.shadow ? { type: st.shadow.type, typeName: st.shadow.typeName, fishKey: st.shadow.fishKey } : null,
      phase: st.phase,
      biteInMs: st.biteInMs,
      windowLeftMs: st.windowLeftMs,
      total: st.total,
      biggest: st.biggest,
      hour: hour,
      liveFish: live
    };
  } catch (e) {
    console.warn("[小屋] 鱼塘读不到", e);
    return null;
  }
}

/**
 * 堆肥箱现状 (2026-12-22 S6)
 *   AI 要知道「有几份厨余 / 能不能投料 / 能不能取肥」，
 *   不然它做了一堆菜也不知道能换肥。
 */
async function readCompostStatus() {
  try {
    const w = (typeof window !== "undefined") ? window : globalThis;
    let host = w;
    try {
      if (w.parent && w.parent !== w && w.parent.GardenStore) host = w.parent;
    } catch (e) { /* 跨域就用自己的 */ }
    const store = host.GardenStore;
    if (!store || typeof store.getCompost !== "function") return null;
    const st = await store.getCompost();
    return {
      scrap: Number(st.scrap) || 0,
      cap: Number(st.cap) || 9,
      scrapPerFert: Number(st.scrapPerFert) || 3,
      hours: Number(st.hours) || 12,
      startedAt: st.startedAt || null,
      ready: !!st.ready,
      remainHours: Number(st.remainHours) || 0,
      // 2026-12-23: 概率表 / 暴击 / 保底
      table: Array.isArray(st.table) ? st.table : [],
      doubleChance: Number(st.doubleChance) || 0,
      pityLimit: Number(st.pityLimit) || 10,
      pityCount: Number(st.pityCount) || 0
    };
  } catch (e) {
    console.warn("[小屋] 堆肥箱读不到", e);
    return null;
  }
}

export class RoomServiceClient {
  constructor() {
    // 纯前端: 没有后端可连, 永远是「已连接」的本地模式。
    this.connected = true;
    this._currentRoomId = null;
    this.revision = 0;
    this.eventCursor = 0;
    this.refreshTimer = null;
    this.saveTimer = null;
    this.characterRecords = new Map();
    this.lastSceneState = null;
    this.closed = false;
    // ⚠️ 关键: 连上场景之前**不许**采集位置。
    // 场景建好角色时用的是 initial-state 里的**种子位置**, 那一次 publishState
    // 如果被采下来, 就会把浏览器本地记着的「上次站的位置」覆盖掉 ——
    // 于是「刷新后回到上次的位置」永远不成立 (刷新->种子->写回种子->死循环)。
    // connect() 里先把种子位置还原成上次的位置, 然后才打开采集。
    this.capturing = false;

    // 把单例挂到 globalThis, 让 RoomScene 能拿到同一个 client 实例。
    globalThis.__roomServiceClient = this;

    // 场景状态 -> 本地仓库 (角色位置/动作的来源)。
    this.roomStateHandler = (event) => this.captureSceneState(event.detail);
    window.addEventListener("room:state", this.roomStateHandler);

    this.loadCharacters();
  }

  /**
   * 当前视野房间。
   *
   * 优先问场景: 切房是场景干的 (RoomScene.loadRoomData 设 currentRoomId),
   * 仓库自己记一份反而会跟场景走散。场景还没建好时退回仓库记的值。
   */
  get currentRoomId() {
    return globalThis.__roomScene?.currentRoomId ?? this._currentRoomId ?? null;
  }

  set currentRoomId(value) {
    this._currentRoomId = value ?? null;
  }

  // ==========================================================================
  // 持久化
  // ==========================================================================

  loadCharacters() {
    try {
      const raw = localStorage.getItem(CHARACTERS_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || saved.version !== CHARACTERS_STORAGE_VERSION) return;
      for (const record of saved.characters ?? []) {
        if (!record?.id) continue;
        this.characterRecords.set(record.id, {
          id: record.id,
          display_name: record.display_name ?? record.id,
          room: record.room ?? null,
          positions: { ...(record.positions ?? {}) },
          direction: record.direction ?? "up",
          activity: record.activity ?? "idle",
          active_furniture_id: record.active_furniture_id ?? null,
          interaction: record.interaction ?? null,
          slot_id: record.slot_id ?? null,
          mood: record.mood ?? null,
        });
      }
    } catch (_error) {
      // 本地数据坏了就当没有, 别让房间整个起不来。
    }
  }

  saveCharacters() {
    if (this.closed) return false;
    try {
      localStorage.setItem(CHARACTERS_STORAGE_KEY, JSON.stringify({
        version: CHARACTERS_STORAGE_VERSION,
        characters: Array.from(this.characterRecords.values()),
      }));
      return true;
    } catch (_error) {
      return false;
    }
  }

  scheduleSave() {
    if (this.closed) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveCharacters(), SAVE_DEBOUNCE_MS);
  }

  // ==========================================================================
  // 角色记录
  // ==========================================================================

  characterRecord(id) {
    return this.characterRecords.get(id) ?? null;
  }

  ensureCharacterRecord(id, seed = null) {
    let record = this.characterRecords.get(id);
    if (!record) {
      record = {
        id,
        display_name: seed?.displayName ?? seed?.display_name ?? id,
        room: null,
        positions: {},
        direction: seed?.direction ?? "up",
        activity: "idle",
        active_furniture_id: null,
        interaction: null,
        slot_id: null,
        mood: null,
      };
      this.characterRecords.set(id, record);
    }
    return record;
  }

  ownerRecord() {
    return this.characterRecord("owner");
  }

  /** 刷新页面后从哪间房开始 —— owner 在哪间就从哪间开始。 */
  get startRoomId() {
    return this.ownerRecord()?.room ?? null;
  }

  // ==========================================================================
  // 场景 -> 仓库 (RoomScene.publishState 的监听)
  // ==========================================================================

  captureSceneState(detail) {
    if (!detail) return;
    this.lastSceneState = detail;
    const roomId = this.currentRoomId;
    let changed = false;

    for (const character of detail.characters ?? []) {
      if (!character?.id) continue;
      const record = this.ensureCharacterRecord(character.id, character);
      if (character.displayName && record.display_name !== character.displayName) {
        record.display_name = character.displayName;
        changed = true;
      }
      if (roomId && this.capturing) {
        // 🔴 2026-12-29: 【不要把在镇上的角色拽回屋里】。
        //   record.room === 'mushroomTown' 意味着他此刻在 3D 小镇上,
        //   屋里那间房的画面里【本来就不该有他】(current_room 过滤会把他销毁)。
        //   但这里原来无条件写 record.room = roomId → 他立刻被改回屋里
        //   → 屋里又画出一个他, 镇上那一个还在 → 「同一个世界两个男娃」回来了。
        //   → 在镇上的角色整个跳过采集 (他的坐标由 setTownPosition 那条路写回)。
        if (record.room === TOWN_ROOM_ID) continue;
        if (record.room !== roomId) {
          record.room = roomId;
          changed = true;
        }
        const position = character.position;
        if (position
          && Number.isFinite(Number(position.x))
          && Number.isFinite(Number(position.y))) {
          const x = Number(position.x);
          const y = Number(position.y);
          const previous = record.positions[roomId];
          if (!previous || previous.x !== x || previous.y !== y) {
            record.positions[roomId] = { x, y };
            changed = true;
          }
        }
      }
      if (character.direction && record.direction !== character.direction) {
        record.direction = character.direction;
        changed = true;
      }
      // ⚠️ 2026-12-17: 【动作 + 正坐在哪件家具上】也必须等 capturing 打开才采 ——
      //   场景刚建好时角色站在种子位置、动作是 idle, 那一次 publishState 如果被采下来,
      //   就会把本地记着的「正在睡觉 / 坐着」覆盖成 idle ——
      //   → 后面 connect() 拿 authority 快照时已经没有「坐哪件家具」可还原了,
      //     表现就是用户说的「明明之前是睡床上的, 刷新进来就呆站着了」。
      //   位置那层本来就有这个保护 (上面的 if (roomId && this.capturing)), 动作这层以前漏了。
      //   巡视 AI 下命令改状态走正常路径 (capturing 早就开着) → 行为一个字没变。
      if (this.capturing) {
        const activity = ACTIVITY_BY_ACTION[character.action] ?? character.action ?? "idle";
        if (record.activity !== activity) {
          record.activity = activity;
          changed = true;
        }
        // 角色正坐在哪件家具上 (RoomScene.executeFurnitureAction 写进 actor.state)。
        // 刷新后要靠它把「坐着」这个动作还原出来。
        const furnitureId = character.active_furniture_id ?? null;
        const interaction = character.interaction ?? null;
        const slotId = character.slot_id ?? null;
        if (furnitureId !== record.active_furniture_id
          || interaction !== record.interaction
          || slotId !== record.slot_id) {
          record.active_furniture_id = furnitureId;
          record.interaction = interaction;
          record.slot_id = slotId;
          changed = true;
        }
      }
    }

    if (changed) this.scheduleSave();
  }

  /**
   * 直接从场景里读**活着的**角色位置, 写回本地。
   *
   * 为什么不能只靠 captureSceneState: 场景刚建好时角色站在种子位置,
   * 那次 publishState 会把「上次站的位置」覆盖掉。正确的顺序是
   *   1) connect() 把种子位置还原成本地记着的上次位置 (applyAuthorityCharacter)
   *   2) 再把还原后的真实位置采集下来 (就是这个方法)
   */
  captureLivePositions() {
    if (!this.capturing) return;
    const scene = this.scene();
    const roomId = this.currentRoomId;
    if (!scene?.actors || !roomId) return;
    let changed = false;
    for (const actor of scene.actors.values()) {
      const id = actor.state?.id;
      const position = actor.state?.position;
      if (!id || !position) continue;
      const record = this.ensureCharacterRecord(id, actor.state);
      // 🔴 2026-12-29: 同 captureSceneState —— 在镇上的角色不许被拽回屋里。
      //   (他在镇上时屋里不该有这个 actor; 万一场景里还残留一个, 也不能拿它当权威)
      if (record.room === TOWN_ROOM_ID) continue;
      if (record.room !== roomId) {
        record.room = roomId;
        changed = true;
      }
      const x = Number(position.x);
      const y = Number(position.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const previous = record.positions[roomId];
      if (!previous || previous.x !== x || previous.y !== y) {
        record.positions[roomId] = { x, y };
        changed = true;
      }
    }
    if (changed) this.scheduleSave();
  }

  // ==========================================================================
  // 仓库 -> 场景 (权威快照)
  // ==========================================================================

  /**
   * 拼一份「后端形状」的快照。
   *
   * furniture 故意是空数组: 家具的权威是「种子 + 本地布局」, RoomScene
   * 加载房间时已经全量套好, 这里再下发一份只会把用户刚拖的位置盖回去。
   */
  buildSnapshot() {
    const roomId = this.currentRoomId;
    const characters = [];

    for (const record of this.characterRecords.values()) {
      const position = record.room ? (record.positions[record.room] ?? null) : null;
      characters.push({
        id: record.id,
        display_name: record.display_name,
        current_room: record.room,
        // null = 这间房还没记过落点 -> RoomScene.applyAuthorityCharacter 会
        // 直接 return, 保留种子里的初始位置 (不强行摆到别处)。
        position: position ? { ...position } : null,
        direction: record.direction,
        activity: record.activity,
        active_furniture_id: record.active_furniture_id,
        interaction: record.interaction,
        slot_id: record.slot_id,
        mood: record.mood,
        // 步速以前由后端下发 (owner 1.0 / companion 0.5), 现在前端自己定。
        speed: record.id === "companion" ? 0.5 : 1,
      });
    }

    this.revision += 1;
    return {
      scene: { id: roomId },
      characters,
      furniture: [],
      revision: this.revision,
      event_cursor: this.eventCursor,
      local: true,
    };
  }

  /** 派发权威快照 (替代后端 SSE 推送)。 */
  applyState(snapshot, options = {}) {
    window.dispatchEvent(new CustomEvent("room:authority-state", { detail: snapshot }));
    // 快照应用完, 场景里的角色位置可能已经被还原/改过 -> 采集一次。
    // capture=false 用于「切房前的那一次下发」: 那时候场景还没切房,
    // 采到的是旧房间的坐标, 写进去会污染旧房间的落点。
    if (options.capture !== false) this.captureLivePositions();
  }

  async connect() {
    // 打开采集 —— 从这一刻起, 场景里的一切位置变化都会被记下来。
    // 顺序很关键: 先 capturing=true, 再下发快照 (快照会把种子位置还原成
    // 上次的位置), 快照应用完立刻采集, 于是本地记的就是「还原后的位置」。
    this.capturing = true;
    const snapshot = this.buildSnapshot();
    this.applyState(snapshot);
    window.dispatchEvent(new CustomEvent("room:service", {
      detail: { connected: true, local: true },
    }));
    return snapshot;
  }

  async refresh() {
    if (!this.connected) return null;
    const snapshot = this.buildSnapshot();
    this.applyState(snapshot);
    return snapshot;
  }

  // ==========================================================================
  // owner 操作
  // ==========================================================================

  /**
   * owner 走到某个格子。
   * 以前是 POST /characters/owner/move, 后端 BFS 算完路径再回快照,
   * 前端把后端的路径插值播放。现在寻路在前端 (RoomScene.findPath),
   * 这里直接调它 —— 少一次往返, 也不会出现「后端先走完、前端瞬移」。
   */
  async moveOwner(target) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const tile = this.resolveTileTarget(target);
    if (!tile) throw new Error("invalid_move_target");
    const moved = scene.moveCharacter("owner", tile, { showTarget: true });
    if (!moved) throw new Error("这里暂时走不过去");
    return this.buildSnapshot();
  }

  /** 使用家具 (坐下 / 睡觉 / 开关电视 / 泡澡 ...)。 */
  //
  // 🔴 2026-12-10: actorId 不再写死 owner ——
  //   家具的 interactionSlots 可以给不同角色配不同槽位 (例: 浴缸的「泡澡」
  //   owner=糖糖 一个、companion=沈清越 一个, 两张贴图不一样)。
  //   写死 owner 的话, 给别的角色留的槽位永远用不上。
  //   默认值仍是 owner, 老交互 (坐/睡/开关电视) 行为不变。
  async useFurniture(furnitureId, interaction, actorId = "owner", extra) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const opts = { furnitureId, interaction, actorId };
    // 2026-12-20 S3: 做菜要带「做哪道 / 用什么料」
    if (extra) {
      if (extra.recipe) opts.recipe = extra.recipe;
      if (extra.dish) opts.dish = extra.dish;
      if (extra.ingredients) opts.ingredients = extra.ingredients;
    }
    const ok = scene.performInteraction(opts);
    if (!ok) throw new Error("家具暂时不能使用");
    return this.buildSnapshot();
  }

  async stopOwner() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    scene.stopActor?.("owner");
    return this.buildSnapshot();
  }

  /**
   * 摆位面板保存。
   * 布局/槽位早就写进浏览器本地了 (RoomScene.saveFurnitureSlots /
   * saveFurnitureLayout), 这里只是**契约占位**: main.js 旧代码会调它,
   * 纯前端下不需要任何后端往返。
   */
  async updateFurnitureSlots(room, furnitureId, slots) {
    const scene = this.scene();
    if (scene?.saveFurnitureSlots) {
      scene.saveFurnitureSlots(furnitureId, { interactionSlots: slots });
    }
    return this.buildSnapshot();
  }

  /** 布局保存 —— 同样已经在本地做完了, 这里只回一个快照。 */
  async saveLayout(positions) {
    return this.buildSnapshot();
  }

  /**
   * 新增家具实例。
   * RoomScene.addFurniture() 自己就完成了「分配 id + 存本地 + 建出来」,
   * 所以这里只做转发, 不重复实现 (重复实现就会出现两份实例)。
   */
  async addFurniture(room, furniture, position) {
    const scene = this.scene();
    if (!scene?.addFurniture) throw new Error("room_scene_not_ready");
    return scene.addFurniture(furniture, room, position);
  }

  /**
   * owner 点门进房。
   *
   * 以前是 POST /owner_enter_door: 后端瞬移 owner, 更新 owner.current_room
   * 和 runtime_current_scene, 前端再据此切房。
   * 现在没有后端, 由本仓库改 owner 的房间, RoomScene.enterDoorAsOwner
   * 照旧负责「切房」那一步 (顺序很重要: 先改房间, 再切, 否则新房间读不到
   * owner, 表现为「糖糖不见了」)。
   */
  async ownerEnterDoor(doorId, roomId = "") {
    const scene = this.scene();
    const door = this.findDoor(doorId);
    if (!door) throw new Error(`door_not_found: ${doorId}`);
    const targetRoom = door.targetRoom ?? door.to ?? null;
    if (!targetRoom) throw new Error(`door_missing_target: ${doorId}`);

    const record = this.ensureCharacterRecord("owner");
    record.room = targetRoom;
    // 门定义里的 spawn = 目标房间里 owner 该出现的位置。
    if (door.spawn) {
      record.positions[targetRoom] = {
        x: Number(door.spawn.x),
        y: Number(door.spawn.y),
      };
    } else {
      delete record.positions[targetRoom];
    }
    // 出门 = 离开家具, 别把「正坐在沙发上」带到新房间去。
    record.active_furniture_id = null;
    record.interaction = null;
    record.slot_id = null;
    this.scheduleSave();

    // 🔴 2026-12-13: 宠物【不再跟着用户走】。
    //   用户原话: 「3是只要用户女娃和宠物同时出现在同一间房以后, 就绑定了,
    //     用户去哪宠物就会出现在那间房, 要求是它自己决定它去哪, 跟用户不要绑定」
    //   → 以前用户进门就把猫的记录改成那间房 —— 猫就永远跟着用户跑,
    //     它自己想去花园/书房的巡视也就没意义了。
    //   → 现在: 猫有自己唯一的房间 (current_room), 用户去哪它都不动。
    //     它换房只有两条路: ① 自己巡视 (travelPet) ② 用户命令它去 (travelPet)。

    const snapshot = this.buildSnapshot();
    // capture=false: 现在场景还站在**旧房间**里, 采到的是旧坐标,
    // 写进旧房间的落点会污染它。等场景切完房, replayLatestAuthority
    // 还原完位置, 场景那边会再 publishState 一次 (RoomScene.enterDoorAsOwner)。
    this.applyState(snapshot, { capture: false });
    return {
      ok: true,
      actor: "owner",
      door_id: doorId,
      from_room: roomId || scene?.currentRoomId || null,
      to_room: targetRoom,
      spawn: door.spawn ?? null,
      revision: snapshot.revision,
    };
  }

  // ==========================================================================
  // companion 控制层 (替代 5 个 MCP 工具)
  // --------------------------------------------------------------------------
  // 以前这些能力全靠 MCP: room_get_state / room_move / room_use_furniture
  // / room_stop / room_enter_door。纯前端化后 MCP 整套删掉, 改成前端 JS
  // 接口, 由 330 那一侧直接调 (globalThis.__roomServiceClient)。
  // ==========================================================================

  /** room_get_state 的替代: 拿当前角色的紧凑状态。 */
  getState() {
    const characters = [];
    for (const record of this.characterRecords.values()) {
      const position = record.room ? (record.positions[record.room] ?? null) : null;
      characters.push({
        id: record.id,
        display_name: record.display_name,
        current_room: record.room,
        position: position ? { ...position } : null,
        direction: record.direction,
        activity: record.activity,
        active_furniture_id: record.active_furniture_id,
        interaction: record.interaction,
        slot_id: record.slot_id,
        mood: record.mood,
      });
    }
    return {
      scene: { id: this.currentRoomId },
      characters,
      revision: this.revision,
      local: true,
    };
  }

  /**
   * room_move 的替代。
   * target 形状沿用以前的 MCP 约定:
   *   { kind: "tile",      x, y }
   *   { kind: "furniture", furniture_id, interaction? }
   *   { kind: "character", character_id }
   */
  async moveCompanion(target) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const kind = target?.kind ?? "tile";

    if (kind === "furniture") {
      const furnitureId = target.furniture_id;
      const interaction = target.interaction ?? null;
      return this.useCompanionFurniture(furnitureId, interaction);
    }

    if (kind === "character") {
      const other = scene.actors?.get(target.character_id);
      const position = other?.state?.position;
      if (!position) throw new Error("character_not_found");
      return this.walkCompanionTo({ x: position.x, y: position.y });
    }

    const tile = this.resolveTileTarget(target);
    if (!tile) throw new Error("invalid_move_target");
    return this.walkCompanionTo(tile);
  }

  /** room_use_furniture 的替代。 */
  async useCompanionFurniture(furnitureId, interaction, extra) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    // 2026-12-22 S5 插花: 花瓶不是「走过去做动作」的家具 —— 它只是生图 + 换贴图。
    //   所以在这里直接走 RoomVase.arrange()，不进 performInteraction（那边没有 arrange 这套动作/槽位）。
    if (interaction === "arrange") {
      const Vase = globalThis.RoomVase;
      if (!Vase || typeof Vase.arrange !== "function") throw new Error("vase_not_ready");
      const result = await Vase.arrange({
        flowers: Array.isArray(extra?.flowers) ? extra.flowers : [],
        by: "ai"
      });
      // 🔴 2026-12-29 用户实测:「AI 在客厅里还是插不了花, 昨天也修过, 也没修好」。
      //    以前这里失败只抛一个光秃秃的 "arrange_failed" —— 用户完全不知道是
      //    「没选花 / 花不够 / 生图通道没加载 / 生图接口报错」哪一种,
      //    而 arrange 内部的 showToast 只在【花瓶面板】里, AI 那条路根本没人看。
      //    现在: ① 把具体原因抛出来 ② 场景里也播报一条。
      if (!result || !result.ok) {
        const why = (result && (result.reason || (result.error && result.error.message))) || "unknown";
        if (scene && typeof scene.publishNotice === "function") {
          try { scene.publishNotice("插花没成：" + why); } catch (e) { /* ignore */ }
        }
        throw new Error("arrange_failed: " + why);
      }
      return this.buildSnapshot();
    }
    const entry = scene.furniture?.get(furnitureId);
    if (!entry) throw new Error(`furniture_not_found: ${furnitureId}`);
    const actions = entry.state.interactions ?? [];
    const action = interaction ?? (actions.length === 1 ? actions[0] : null);
    if (!action) throw new Error("interaction_not_supported");
    if (!actions.includes(action)) throw new Error("interaction_not_supported");

    // 2026-12-20 S3: 做菜要带「做哪道 / 用什么料」
    const opts = {
      furnitureId,
      interaction: action,
      actorId: "companion",
    };
    if (extra) {
      if (extra.recipe) opts.recipe = extra.recipe;
      if (extra.dish) opts.dish = extra.dish;
      if (extra.ingredients) opts.ingredients = extra.ingredients;
    }
    const ok = scene.performInteraction(opts);
    if (!ok) throw new Error("furniture_no_available_slot");
    return this.buildSnapshot();
  }

  /**
   * 从 preload 缓存里取某间房某角色的【种子位置】。
   *
   * 【为什么必须有】2026-12-14: 换房/瞬移时如果不写落点, record.positions[target]
   *   就是空的 → actor 落在 (0,0) (那儿不可走) → findPath 从不可走的起点出发
   *   必然失败 → 他就永远走不到门口, 只能瞬移 (用户要走路动画)。
   *
   * @param {string} roomId
   * @param {string} characterId
   * @returns {{x:number,y:number}|null}
   */
  seedPositionFor(roomId, characterId) {
    try {
      const scene = this.scene();
      const initial = scene?.cache?.json?.get(`room-${roomId}-initial`);
      const chars = initial?.characters ?? [];
      for (const c of chars) {
        if (c && c.id === characterId && c.position) {
          return { x: Number(c.position.x), y: Number(c.position.y) };
        }
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  /** room_stop 的替代: 取消移动/动作, 释放槽位, 回到 idle。 */
  async stopCompanion() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    scene.stopActor?.("companion");
    return this.buildSnapshot();
  }

  /**
   * 全屋地图: 每个房间 + 那间房里【能交互】的家具。
   *
   * 【为什么必须有这个】
   *   宿主拿到的 gardenRoomContext() 只有**当前这间房**的家具 (RoomScene
   *   一次只装一间房, describeRoom 只报当前房)。AI 看不到别的房间有什么,
   *   「你自己挑一个房间做点什么」就无从谈起。
   *   这里把 preload 已经缓存好的 5 间房 initial-state 全扫一遍,
   *   只留带 interactions 的家具 (= 真能用的), 交给宿主拼进提示词。
   *
   * 【数据来源】
   *   preload 阶段就把 home/bedroom/study/bathroom/garden 的 initial-state
   *   全部 load.json 进了 cache (键 `room-<roomId>-initial`), 所以这里
   *   只是读缓存, 不发网络请求。
   *
   * 【2026-12-19 (S2b) 菜畦带状态】
   *   光说「菜畦可以浇水」没用 —— AI 得知道【现在】该不该去。
   *   所以这里额外把菜畦的现状 (该浇水 / 能收 / 不用管) 挂上去。
   *   状态从 room-vegplot.js 要 (它读的是宿主 GardenDB, 跟这间房是不是花园无关)。
   *   ⚠️ 这让 houseMap() 变成 async —— 调用方只有 embed-bridge.js 一处,
   *      它是 Promise.resolve(client.houseMap()), 异步没问题。
   */
  async houseMap() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const bundleRooms = scene.roomBundle?.rooms ?? [];
    const rooms = [];
    const vegStatus = await readVegPlotStatus();
    const flowerStatus = await readFlowerBoxStatus();
    const flowerCatalog = await readFlowerCatalog();
    const cookStatus = await readCookStatus();
    const vaseStatus = await readVaseStatus();
    const compostStatus = await readCompostStatus();
    const fishPondStatus = await readFishPondStatus();
    for (const bundleRoom of bundleRooms) {
      const roomId = bundleRoom.roomId;
      const initial = scene.cache?.json?.get(`room-${roomId}-initial`);
      if (!initial) continue;
      const furniture = [];
      for (const item of (initial.furniture ?? [])) {
        const interactions = Array.isArray(item.interactions)
          ? item.interactions.filter(Boolean)
          : [];
        // 2026-12-14: 宠物能待的交互 = 【宠物自己的槽位】(petSlots)
        //   + 【老 interactionSlots 里 actorIds 写了 pet 的那些】。
        //   ⚠ 只看 petSlots 会漏掉一半: 宠物角 / 卧室地毯 / 影院沙发 / 大床的宠物位
        //     一直写在 interactionSlots 里 → 宿主拿到 petInteractions=[] → 猫巡视不到它们。
        const petInteractions = [];
        for (const source of [item.petSlots || {}, item.interactionSlots || {}]) {
          for (const key of Object.keys(source)) {
            const list = source[key];
            if (!Array.isArray(list)) continue;
            if (!list.some((slot) => Array.isArray(slot.actorIds) && slot.actorIds.includes("pet"))) continue;
            if (!petInteractions.includes(key)) petInteractions.push(key);
          }
        }
        // 只报「能交互」的 —— 茶几、地毯这种摆着好看的家具对 AI 没意义
        //   (2026-12-14: 没有人类交互的家具, 宠物也不要 —— 用户原话「没有人类交互的家具就算了」)
        //   ⚠️ 2026-12-22 花瓶例外: 它靠 openPanel 弹面板, interactions 是空的,
        //      但对 AI 有意义 (interaction:'arrange' 插花) → 单独放行。
        const isVase = item.id === VASE_ID;
        if (!interactions.length && !isVase) continue;
        furniture.push({
          id: item.id,
          label: typeof scene.furnitureLabel === "function" ? scene.furnitureLabel(item) : item.id,
          interactions: isVase ? ["arrange"] : interactions.slice(),
          petInteractions,
          // 2026-12-19: 菜畦是【有状态的】家具 —— 只有它带 status
          // 2026-12-21 S4: 花箱也是 (三个独立箱子, 每个 2 个坑)
          // 🔴 2026-12-28 用户实测:「花需要浇水不会去浇, 就算让他浇, 他也只能按着
          //    一个箱子浇水, 不知道哪些箱子需要浇」。
          //    真根因: readFlowerBoxStatus() 返回的是【id -> status 的字典】
          //    ({ 'garden-flower-box-h1': {...}, ... }), 而这里把【整个字典】
          //    塞给了每一件花箱的 status 字段 —— 于是 f.status.hasCrop /
          //    f.status.urgentAction / f.status.message 全是 undefined,
          //    宿主那边 if (!f.status.hasCrop) continue; 直接把四个箱子全跳过
          //    → AI 的提示词里【一个字都没有花箱】→ 永远不会去浇水。
          //    修法: 取这个箱子自己那一份 (flowerStatus[item.id])。
          status: item.id === VEG_PLOT_ID
            ? vegStatus
            : (FLOWER_BOX_IDS.indexOf(item.id) >= 0
              ? ((flowerStatus && flowerStatus[item.id]) || null)
              : null),
        });
      }
      const doors = (initial.doors ?? []).map((door) => ({
        id: door.id,
        targetRoom: door.targetRoom ?? door.to ?? null,
      }));
      rooms.push({ roomId, furniture, doors });
    }
    // 2026-12-20 S3: 库存挂在 houseMap 顶层, 宿主拼提示词时用
    // 2026-12-22 S5: 花瓶 + 现在能插的花 + 花瓶里现在插着什么
    // 2026-12-23: 花种清单 (有哪些花可以种) —— 花箱空着的时候 AI 也得知道
    return { rooms, cook: cookStatus, vase: vaseStatus, compost: compostStatus, flowerCatalog, fishPond: fishPondStatus };
  }

  /**
   * 把 companion 送到另一间房, **并且把画面切到那间房**。
   *
   * 【为什么必须切画面】
   *   小屋是「一次只装一间房」的单场景 (cleanupRoom + loadRoomData),
   *   家具表 scene.furniture 只有当前这间房的。
   *   所以 AI 想用别间房的家具, 必须先把画面切过去 ——
   *   否则 use 一定报 furniture_not_found: <id>。
   *
   * 【为什么 owner(糖糖) 也要跟着走】
   *   owner 的房间恒等于「用户当前视野」(RoomScene.applyAuthorityState 的
   *   不对称规则: owner 不参与 current_room 过滤)。画面切到卧室而 owner
   *   还记着客厅坐标的话, 糖糖就会出现在卧室的客厅坐标上 (人站在墙里)。
   *   所以 owner 跟着切 —— 用户人不在屋里时没人看见; 用户在屋里的时候
   *   宿主根本不会调这条命令 (见 modules/room-proactive.js)。
   *
   * 【顺序不能反】
   *   ① 先下发快照 → RoomScene.authorityCharacterRooms 更新 → 两个角色
   *      都被算作「属于 target 房」;
   *   ② 再 switchRoom → loadRoomData 才会把他们建在新房间里
   *      (companion 在别处时 loadRoomData 会直接跳过不建它);
   *   ③ 最后再补一次快照 → 把新房间里实际站的位置记回本地。
   */
  /**
   * 让 companion 【真的走进】另一间房 —— 会切画面 (cleanupRoom + loadRoomData)。
   *
   * 【什么时候用】**后台巡视**。巡视一定是在用户停聊 5 分钟之后才开始的
   *   (room-proactive 的 chatPauseMin 门禁), 那时用户本来就不在屋里 ——
   *   所以切画面不影响任何人。
   *   用户正在看着别的房间时, 调用方 (room-proactive.runAutonomyActions) 会先判掉,
   *   根本不会走到这里。
   *
   * ⚠️ 2026-12-20 修: 这个函数以前跟下面那个「只改记录」的同名函数撞名,
   *   被覆盖了 → 后台巡视跨房间永远只改记录、画面不切 → 他够不到别间房的家具,
   *   每轮白干。现在「只改记录」那份改名 travelCompanionInstant, 两个各管各的。
   */
  async travelCompanion(roomId) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const target = String(roomId || "");
    if (!scene.roomBundle?.rooms.some((room) => room.roomId === target)) {
      throw new Error(`unknown_room: ${target}`);
    }
    const from = scene.currentRoomId;
    if (from === target) {
      return { ok: true, moved: false, from, to: target };
    }

    // 2026-12-12: 只带 owner + companion —— 渺渺会自己巡视全屋 (travelPet),
    //   不再跟着用户穿门, 否则它永远不可能出现在别的房间。
    //
    // 🔴 2026-12-29: 【在镇上的角色不许被换房拽回屋里】。
    //   「换房」是屋内的概念 —— 但 companion 可能此刻在 3D 小镇上
    //   (record.room === 'mushroomTown')。以前这里无条件 record.room = target
    //   → 他被从镇上拖回屋里 → 屋里又画出一个他, 镇上那一个还在
    //   → 「同一个世界两个男娃」回来了 (用户原话:「男娃和宠物在整个世界只能有一个坐标」)。
    //   现在: 在镇上的角色这一轮【不参与屋内换房】——
    //   他要回屋, 走的是 travelAcrossZones 那条跨区的路 (宿主统一调度)。
    for (const actorId of ["owner", "companion"]) {
      const record = this.ensureCharacterRecord(actorId);
      if (record.room === TOWN_ROOM_ID) continue;   // 在镇上 → 不动
      record.room = target;
      // 这间房没记过落点 → 留空, 让场景用 initial-state 的种子位置建人
      delete record.positions[target];
      if (actorId === "companion") {
        // 换房 = 离开原来那件家具 (别把「正坐在沙发上」带进新房间)
        record.active_furniture_id = null;
        record.interaction = null;
        record.slot_id = null;
      }
    }
    this.scheduleSave();

    // ① 让权威状态先知道「两个角色现在都属于 target」
    this.applyState(this.buildSnapshot(), { capture: false });
    // ② 切画面 (cleanupRoom + loadRoomData, 按种子位置重建两个角色)
    scene.switchRoom(target);
    // ③ 把新房间里实际站的位置记回本地
    this.applyState(this.buildSnapshot());

    return { ok: true, moved: true, from, to: target };
  }

  /**
   * 让 companion 说一句话 (头顶冒气泡)。
   * 2026-12-07: 330 的 AI 在小屋里说话走这条路 —— 气泡由 RoomScene.sayAs 画。
   */
  async sayCompanion(text, options = {}) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const body = String(text == null ? "" : text).trim();
    if (!body) throw new Error("empty_text");
    if (typeof scene.sayAs !== "function") throw new Error("speech_unsupported");
    const ok = scene.sayAs("companion", body, options);
    if (!ok) throw new Error("speech_failed");
    return { ok: true, actor: "companion", text: body };
  }

  /**
   * 让 owner (用户自己) 说一句话 (头顶冒气泡)。
   * 2026-12-08: 用户在小屋输入框里打的字 → 从【自己头顶】冒泡, 不是 AI 头顶。
   */
  async sayOwner(text, options = {}) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const body = String(text == null ? "" : text).trim();
    if (!body) throw new Error("empty_text");
    if (typeof scene.sayAs !== "function") throw new Error("speech_unsupported");
    const ok = scene.sayAs("owner", body, options);
    if (!ok) throw new Error("speech_failed");
    return { ok: true, actor: "owner", text: body };
  }

  /**
   * 把宠物 (渺渺) 送到另一间房 —— 【不动用户视野】(2026-12-12)。
   *
   * 跟 travelCompanion 的区别:
   *   travelCompanion 会 switchRoom (画面跟着换), 那是给"用户不在屋里"用的。
   *   petTravel 只改宠物自己记的房间: 用户正看着客厅, 猫自己溜去花园了 ——
   *   画面必须留在客厅, 只是猫不在了。
   *
   * 🔴 2026-12-13: 换房之前先【走到门口】。
   *   用户原话: 「好像它是会巡视, 就是瞬移, 眨眼就不见了, 根本看不到走路动画」
   *   → 以前只改一个记录字段, 猫在用户眼前直接蒸发。
   *   → 现在: 它先走到通向目标房间的那扇门 (走路动画), 再换房 ——
   *     看着就像它自己走出去了。
   */
  async travelPet(roomId) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const target = String(roomId || "");
    if (!scene.roomBundle?.rooms.some((room) => room.roomId === target)) {
      throw new Error(`unknown_room: ${target}`);
    }
    const record = this.ensureCharacterRecord("pet");
    const from = record.room;
    if (from === target) return { ok: true, moved: false, from, to: target, walked: false };
    // 🔴 2026-12-29: 猫此刻在 3D 小镇上 → 屋内巡视跟它没关系, 别把它拽回屋里
    //   (屋里出现它 = 「同一个世界两个猫」)。回屋要走 travelAcrossZones。
    if (from === TOWN_ROOM_ID) {
      return { ok: false, moved: false, from, to: target, walked: false, error: "actor_in_town" };
    }

    // 🔴 2026-12-16 第二版: 按房间图【逐跳】走。
    //   用户原话: 「卧室到书房让它先去客厅再去书房不就完了」
    //   房间图是【客厅做枢纽】: 卧室只有回客厅的门 → 卧室到书房 = 卧室 → 客厅 → 书房。
    //   每一跳:
    //     ① 猫就在用户正看的这间房 → 先走到那扇门 (看得见走路);
    //     ② record.room 改成这一跳的房间 → applyState (中途真的经过客厅)。
    //   客厅出发: hops = [target] → 一跳, 行为跟以前一样。
    const hops = this.petRoomPath(from, target);
    let walked = false;
    for (const next of hops) {
      // 只有猫就在眼前这间房时才演走路 (别的房间没有 actor, 演不了)
      if (record.room === this.currentRoomId) {
        if (await this.walkPetToDoor(next)) walked = true;
      }
      record.room = next;
      // 这间房没记过落点 -> 用【种子位置】, 别删成空。
      // (2026-12-14: 删成空的话 position 会变 null -> 宿主拿不到猫的坐标 ->
      //  巡视/提示词里「猫在哪」就缺了。同 travelCompanion 那天修过的同一个坑。)
      const seed = this.seedPositionFor(next, "pet");
      if (seed) record.positions[next] = seed;
      else delete record.positions[next];
      record.active_furniture_id = null;
      record.interaction = null;
      record.slot_id = null;
      this.scheduleSave();
      // 只改宠物自己的房间, 不动用户视野 / 不动画面
      this.applyState(this.buildSnapshot());
    }
    return { ok: true, moved: true, from, to: target, walked, hops };
  }

  /**
   * 房间图最短路 (按每间房 initial-state.doors): 从 from 到 to 要经过哪几间房 (不含 from)。
   *
   * 例: petRoomPath('bedroom', 'study') → ['home', 'study']
   *     (卧室只有回客厅的门, 所以必须先到客厅)
   * 找不到路 / 缓存缺失 → 退化成 [to]。
   */
  petRoomPath(from, to) {
    const scene = this.scene();
    const cache = scene?.cache?.json;
    const rooms = scene?.roomBundle?.rooms || [];
    if (!cache || !rooms.length) return [to];
    const adj = new Map();
    for (const r of rooms) {
      const init = cache.get(`room-${r.roomId}-initial`);
      const doors = (init && Array.isArray(init.doors)) ? init.doors : [];
      const out = [];
      for (const d of doors) {
        const t = d && (d.targetRoom ?? d.to);
        if (t) out.push(String(t));
      }
      adj.set(String(r.roomId), out);
    }
    const start = String(from || "");
    const goal = String(to || "");
    if (!adj.has(start) || !adj.has(goal)) return [goal];
    const prev = new Map([[start, null]]);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === goal) break;
      for (const nb of adj.get(cur) || []) {
        if (prev.has(nb)) continue;
        prev.set(nb, cur);
        queue.push(nb);
      }
    }
    if (!prev.has(goal)) return [goal];
    const path = [];
    for (let at = goal; at && at !== start; at = prev.get(at)) path.unshift(at);
    return path.length ? path : [goal];
  }

  /**
   * 让宠物走到通向某个房间的门边 (走路动画)。
   *
   * 它不在这间房 → 用户看不见 → 直接跳过 (false)。
   * 找不到门 / 走不过去 → 跳过 (false) —— 换房照旧, 不能因为演动画就卡住。
   *
   * @param {string} targetRoom 要去的那间房
   * @returns {Promise<boolean>} true = 走到了门口
   */
  async walkPetToDoor(targetRoom) {
    const scene = this.scene();
    const actor = scene?.actors?.get("pet");
    if (!actor) return false;
    const doors = scene.currentDoors || [];
    const goesTo = (d, room) => (d?.targetRoom ?? d?.to ?? null) === room;
    let door = null;
    for (const d of doors) {
      if (goesTo(d, targetRoom)) { door = d; break; }
    }
    // 🔴 2026-12-16: 房间图是【客厅做枢纽】—— 客厅有 4 扇门直达各侧房;
    //   侧房 (卧室/浴室/书房/花园) 只有【一扇回客厅】的门, 没有直达另一间侧房的门。
    //   用户原话: 「跟宠物说让它去哪间房, 它还是瞬移的, 一秒就不见了,
    //             至少在用户眼前走两步嘛」
    //   → 以前找不到直达门就 return false = 1 毫秒瞬移
    //     (探针实测: 卧室→书房 walked:false / 耗时 1ms)
    //   → 现在退一步走【回客厅那扇门】: 它先在用户眼前走到门口, 再换房。
    //   客厅出发仍然是直达门, 这条不变。
    if (!door && scene.currentRoomId !== "home") {
      door = doors.find((d) => goesTo(d, "home")) ?? null;
    }
    if (!door || !door.approach) return false;
    const x = Number(door.approach.x);
    const y = Number(door.approach.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    let moved = false;
    try {
      moved = !!scene.moveCharacter("pet", { x, y }, {});
    } catch (_e) {
      moved = false;
    }
    if (!moved) return false;
    await this.waitForCharacterIdle("pet");
    return true;
  }

  /**
   * 让宠物 (渺渺) 在屋里自己动一动 (2026-12-12)。
   *
   * 【为什么这一步不调 AI】
   *   AI 那句心里话是在宿主那边问好的 (一次后台 API)。挪窝是【纯前端】的事 ——
   *   屋里自己挑一件猫能趴的家具, 或者自己走一格。不额外烧 API。
   *
   * 【规则】
   *   ① 优先去一件「猫能坐/能趴」的家具 (interactionSlots 里 actorIds 写了 pet 的那种):
   *      趴宠物区圆床 / 坐卧室地毯 / 睡粉色大床 / 坐影院沙发;
   *   ② 这间房没有猫能用的家具 → 自己溜达一格 (不能让它站着不动)。
   */
  async wanderPet(options) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const opts = options || {};
    const actor = scene.actors?.get("pet");
    if (!actor) return { ok: false, error: "pet_not_here" };

    // ① 猫能用的家具
    const candidates = [];
    for (const entry of scene.furniture.values()) {
      // 2026-12-14: 宠物的槽位单独放在 petSlots 里 (人类那边一个字没动) —— 两边一起找。
      const humanSlots = entry.state.interactionSlots || {};
      const petSlots = entry.state.petSlots || {};
      const interactions = new Set([...Object.keys(humanSlots), ...Object.keys(petSlots)]);
      for (const interaction of interactions) {
        const list = [
          ...(Array.isArray(humanSlots[interaction]) ? humanSlots[interaction] : []),
          ...(Array.isArray(petSlots[interaction]) ? petSlots[interaction] : []),
        ];
        const usable = list.some((slot) => Array.isArray(slot.actorIds) && slot.actorIds.includes("pet"));
        if (!usable) continue;
        // 猫没画的姿势 (坐吧台/泡澡/搓泡泡) 直接跳过
        if (typeof scene.actorSupportsInteraction === "function"
          && !scene.actorSupportsInteraction(actor, entry, interaction)) continue;
        // 巡视挑好了具体的家具 -> 只干那一件
        if (opts.furnitureId && entry.state.id !== opts.furnitureId) continue;
        if (opts.interaction && interaction !== opts.interaction) continue;
        candidates.push({ furnitureId: entry.state.id, interaction });
      }
    }
    if (candidates.length) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const ok = scene.performInteraction({
        furnitureId: pick.furnitureId,
        interaction: pick.interaction,
        actorId: "pet",
      });
      if (ok) {
        await this.waitForCharacterIdle("pet");
        return {
          ok: true,
          action: "furniture",
          furnitureId: pick.furnitureId,
          interaction: pick.interaction,
        };
      }
    }

    // ② 自己溜达一格
    const tile = this.randomWalkableTileNear(actor);
    if (!tile) return { ok: false, error: "nowhere_to_go" };
    const moved = scene.moveCharacter("pet", tile, {});
    if (!moved) return { ok: false, error: "move_failed" };
    await this.waitForCharacterIdle("pet");
    return { ok: true, action: "walk", tile };
  }

  /** 猫现在站的那格附近, 随便找一格能走的 (不走太远, 免得跑出画面)。 */
  randomWalkableTileNear(actor) {
    const scene = this.scene();
    if (!scene || typeof scene.isWalkable !== "function") return null;
    const cur = actor.state?.position || {};
    const cx = Number(cur.x);
    const cy = Number(cur.y);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
    for (let i = 0; i < 24; i += 1) {
      const dx = Math.round((Math.random() - 0.5) * 12);
      const dy = Math.round((Math.random() - 0.5) * 8);
      const x = cx + dx;
      const y = cy + dy;
      if (x === cx && y === cy) continue;
      if (scene.isWalkable(x, y)) return { x, y };
    }
    return null;
  }

  /**
   * 让宠物走到用户 (owner) 身边。
   *
   * 🔴 2026-12-14 用户原话:「刚才我让宠物去别的房间, 它都能去, 但让它到我这里来, 就不行它就没动」
   *   → 以前「到我这儿」一律走 petTravel(主人的房间): 宠物跟主人在同一间房时,
   *     travelPet 直接 return {moved:false} → 它压根不动 (用户看到的就是「没动」)。
   *   → 现在同房间就真的走过来。
   *
   * @returns {Promise<{ok:boolean, moved?:boolean, tile?:object, error?:string}>}
   */
  async comeToOwner() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const pet = scene.actors?.get("pet");
    if (!pet) return { ok: false, error: "pet_not_here" };
    const owner = scene.actors?.get("owner");
    if (!owner) return { ok: false, error: "owner_not_here" };
    // 它正趴在哪件家具上 → 先把它放回地面 (家具槽位上的位置走不了)
    try { scene.restoreActorFootAnchor?.(pet); } catch (_e) { /* ignore */ }
    const tile = this.tileNearOwner(pet);
    if (!tile) return { ok: false, error: "no_free_tile" };
    const moved = scene.moveCharacter("pet", tile, {});
    if (!moved) return { ok: false, error: "move_failed" };
    await this.waitForCharacterIdle("pet");
    return { ok: true, moved: true, tile };
  }

  /** 用户身边一格能走的地方 (猫要站到那儿去) */
  tileNearOwner(pet) {
    const scene = this.scene();
    if (!scene || typeof scene.isWalkable !== "function") return null;
    const owner = scene.actors?.get("owner");
    const cur = owner?.state?.position || {};
    const cx = Number(cur.x);
    const cy = Number(cur.y);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
    const petPos = pet?.state?.position || {};
    const px = Number(petPos.x);
    const py = Number(petPos.y);
    // 2026-12-14: 半径从 [1,2,3] 放到 [1..8]。
    //   实测: owner 的种子位置 (32,70) 正好压在【厨房橱柜 + 吧凳】的 footprint 上,
    //   3 格内合法可走格 = 0 → 猫在 3 格里找不到落脚点 → no_free_tile → 猫压根不动。
    for (const r of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (!scene.isWalkable(x, y)) continue;
          if (Number.isFinite(px) && Number.isFinite(py) && x === px && y === py) continue;
          return { x, y };
        }
      }
    }
    // 兜底: 用户脚下就在家具里 → 退到全图离他最近的那格可走地 (实测能拿到 (32,66))
    if (typeof scene.nearestWalkableTile === "function") {
      const nearest = scene.nearestWalkableTile({ x: cx, y: cy });
      if (nearest && !(nearest.x === px && nearest.y === py)) return nearest;
    }
    return null;
  }

  /**
   * 让 companion (男娃) 走到用户 (owner) 身边 —— 「到我这儿来」。
   *
   * 🔴 2026-12-28 用户原话:「我站客厅叫其他房间的AI过来, 还是没修好」
   *
   *   【为什么以前不行】猫有 comeToOwner() (走到用户身边一格), 男娃【没有对等的命令】——
   *     男娃只有 travelCompanionInstant (只改记录, 落到那间房的【种子位置】)。
   *     于是:
   *       · 他在别的房间 → 瞬移到房间的种子位置, 不是用户身边 (可能还在画面外)
   *       · 他跟用户在同一间房 → 宿主那边 curRoom === target 直接 return, 【他一动不动】
   *     用户喊「过来」看到的就是「他还是没过来」= 说的「还是没修好」。
   *
   *   【现在】男娃也走到用户身边一格 —— 有走路动画, 用户看得见他真的走过来。
   *
   * @returns {Promise<{ok:boolean, moved?:boolean, tile?:object, error?:string}>}
   */
  async comeToOwnerCompanion() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const companion = scene.actors?.get("companion");
    if (!companion) return { ok: false, error: "companion_not_here" };
    const owner = scene.actors?.get("owner");
    if (!owner) return { ok: false, error: "owner_not_here" };
    // 他正坐在家具上 → 先把他放回地面 (家具槽位上的位置走不了)
    try { scene.restoreActorFootAnchor?.(companion); } catch (_e) { /* ignore */ }
    const tile = this.tileNearOwner(companion);
    if (!tile) return { ok: false, error: "no_free_tile" };
    const moved = scene.moveCharacter("companion", tile, {});
    if (!moved) return { ok: false, error: "move_failed" };
    await this.waitForCharacterIdle("companion");
    // ⚠️ 落位置: 不采集的话, 权威记录里他还是【旧的落点】,
    //   下一次 applyState 就会把他摆回原地 (看起来像「他没走过来」)。
    //   顺序: 先采集 → 再建快照 → 再下发 (buildSnapshot 读的是采集后的落点)。
    try {
      this.captureLivePositions();
      this.applyState(this.buildSnapshot());
    } catch (_e) { /* ignore */ }
    return { ok: true, moved: true, tile };
  }

  // ==========================================================================
  // 跨区移动 (2D 小屋 <-> 3D 蘑菇小镇) —— 2026-12-29
  // ==========================================================================

  /**
   * 某个角色现在在哪个区。
   *   'house' → 在屋里某间房 (record.room 是屋内房间 id)
   *   'town'  → 在蘑菇小镇 (record.room === 'mushroomTown')
   */
  zoneOf(characterId) {
    const record = this.characterRecord(characterId);
    return record?.room === TOWN_ROOM_ID ? "town" : "house";
  }

  /**
   * 把某个角色【搬到镇上】/【搬回屋里某间房】。
   *
   * 【为什么需要它】用户 2026-12-29:
   *   「蘑菇小镇只是小屋的一个延伸, 以为是一体的, 所以 AI 巡视的时候也可以去小镇」
   *   +「男娃和宠物在整个世界只能有一个坐标」
   *   → 要让 AI 真的能【从屋里走进小镇】, 就得有一条跨区的路。
   *   而且搬完以后, 屋里那间房的画面里【不能还留着一个他】——
   *   这靠 record.room = 'mushroomTown' 自动实现 (见 TOWN_ROOM_ID 的注释)。
   *
   * 【位置怎么记】
   *   · 屋里 → 镇上: 记录一条 【镇上坐标】 (米制 x/z), 存 record.positions[TOWN_ROOM_ID]。
   *     2D 的 positions 是像素格 x/y, 这里同一张表里存米制 x/z —— 反正按 room 分开存,
   *     两套坐标不会打架。
   *   · 镇上 → 屋里: 落点用那间房的【种子位置】(跟他以前进这间房一样)。
   *
   * @param {string} characterId 'companion' | 'pet'
   * @param {string} targetRoomId 'mushroomTown' 或屋内房间 id
   * @param {object} opts { x, z } 镇上落点 (米)
   */
  async travelAcrossZones(characterId, targetRoomId, opts = {}) {
    const id = String(characterId || "");
    const target = String(targetRoomId || "");
    if (id !== "companion" && id !== "pet") {
      return { ok: false, error: "unknown_character:" + id };
    }
    const record = this.ensureCharacterRecord(id);
    const from = record.room;
    if (from === target) return { ok: true, moved: false, from, to: target };

    record.room = target;
    record.active_furniture_id = null;
    record.interaction = null;
    record.slot_id = null;

    if (target === TOWN_ROOM_ID) {
      // 进镇落点 (米制):
      //   ① 宿主明确给了坐标 → 用它 (他刚从屋里被指定送到某个点)
      //   ② 否则 → 用【上次在镇上的站位】(别把老位置冲掉!)
      //      ⚠️ 2026-12-29 修: 以前这里无条件用默认值 (0, 21) → 每次回屋再进镇,
      //        权威里保存的站位就被默认值冲掉了 (「往返不丢位置」的要求)。
      //        现在权威只有一份, 权威说他在哪他就在哪 → 位置也得跟着权威走。
      //   ③ 两者都没有 (他从没去过镇上) → 才用镇中心的默认值。
      const saved = record.positions[TOWN_ROOM_ID];
      const hasOptX = opts.x !== undefined && opts.x !== null && Number.isFinite(Number(opts.x));
      const hasOptZ = opts.z !== undefined && opts.z !== null && Number.isFinite(Number(opts.z));
      const hasSavedX = saved && Number.isFinite(Number(saved.x));
      const hasSavedZ = saved && Number.isFinite(Number(saved.z));
      // 2026-12-31: 从没去过镇上时, 落点按角色区分 (跟 town.js 的 ACTOR_STARTS 一致),
      //   免得男娃和宠物叠在同一个点上。
      const dft = id === "pet" ? { x: -1.15, z: 22.4 } : { x: 1.1, z: 21 };
      const x = hasOptX ? Number(opts.x) : (hasSavedX ? Number(saved.x) : dft.x);
      const z = hasOptZ ? Number(opts.z) : (hasSavedZ ? Number(saved.z) : dft.z);
      record.positions[TOWN_ROOM_ID] = { x, z };
    } else {
      // 回屋: 用那间房的种子位置 (跟以前跨房间进屋一样)
      const seed = this.seedPositionFor(target, id);
      if (seed) record.positions[target] = seed;
      else delete record.positions[target];
    }
    this.scheduleSave();
    // 下发快照 → 屋里的画面立刻把他抹掉 (record.room 变了 → 过滤规则生效)
    this.applyState(this.buildSnapshot());
    return { ok: true, moved: true, from, to: target, zone: this.zoneOf(id) };
  }

  /**
   * 把【镇上坐标】写回权威 —— 2026-12-29。
   *
   *   AI 在镇上走动时坐标会变 (小镇那边是米制 x/z)。
   *   宿主每次同步时把新坐标发过来 → 存进 record.positions['mushroomTown']。
   *   这样他离开小镇再回来, 站的位置还是上次那个 (而不是每次都被重置到出生点)。
   */
  async setTownPosition(characterId, x, z) {
    const id = String(characterId || "");
    if (id !== "companion" && id !== "pet") {
      return { ok: false, error: "unknown_character:" + id };
    }
    const record = this.ensureCharacterRecord(id);
    const nx = Number(x);
    const nz = Number(z);
    if (!Number.isFinite(nx) || !Number.isFinite(nz)) {
      return { ok: false, error: "bad_position" };
    }
    const prev = record.positions[TOWN_ROOM_ID];
    if (!prev || prev.x !== nx || prev.z !== nz) {
      record.positions[TOWN_ROOM_ID] = { x: nx, z: nz };
      this.scheduleSave();
    }
    return { ok: true, id, x: nx, z: nz };
  }

  /**
   * 宠物的【对话】回复 —— 淡黄白相间气泡 (2026-12-12)。
   * 跟 sayPet (心里话那个奶油白药丸) 不是同一套: 这个是"小人同款, 只换颜色"。
   */
  async sayPetChat(text, options = {}) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const body = String(text == null ? "" : text).trim();
    if (!body) throw new Error("empty_text");
    if (typeof scene.sayPetChatBubble === "function") {
      const ok = scene.sayPetChatBubble("pet", body, options);
      if (!ok) throw new Error("speech_failed");
      return { ok: true, actor: "pet", text: body };
    }
    throw new Error("speech_unsupported");
  }

  /**
   * 让宠物 (渺渺) 说一句话 —— 用【宠物名气泡】渲染。
   *
   * 2026-12-12: 心里话从主聊天框搬进小屋以后, 造型跟以前主聊天框那只桌宠气泡一样
   *   (奶油白药丸 + 棕边 + 宠物名在前), 不是男娃那种粉白相间的大气泡。
   */
  async sayPet(text, options = {}) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const body = String(text == null ? "" : text).trim();
    if (!body) throw new Error("empty_text");
    const name = String(options.name || "").trim();
    if (typeof scene.sayPetBubble === "function") {
      const ok = scene.sayPetBubble("pet", name, body, options);
      if (!ok) throw new Error("speech_failed");
      return { ok: true, actor: "pet", name, text: body };
    }
    if (typeof scene.sayAs !== "function") throw new Error("speech_unsupported");
    const ok = scene.sayAs("pet", body, options);
    if (!ok) throw new Error("speech_failed");
    return { ok: true, actor: "pet", name, text: body };
  }

  /**
   * 描述当前房间 (家具 / 门 / 角色)。
   * 2026-12-07: 330 的 AI 要靠它才知道「这屋里有啥」→ 才下得出有效指令。
   */
  async describeRoom() {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    if (typeof scene.describeRoom !== "function") throw new Error("describe_unsupported");
    return scene.describeRoom();
  }

  /**
   * room_enter_door 的替代。
   *
   * 语义跟以前一致: companion 自己走到门边, 到了才跨房; **不带走用户视野**
   * (用户在客厅看着, companion 进了卧室, 画面必须留在客厅)。
   *
   * 🔴 2026-12-14 参数语义变了:
   *   doorId   —— 门 id。**可以为空** (为空时按 roomId 在当前房间里反查那扇门)。
   *   roomId   —— 【目标房间】(比如 "home" / "bedroom")。不是"当前房间"了!
   *   fromRoom —— 回报用的"从哪间房来", 不传就用场景当前房间。
   */
  /**
   * 让 companion 【瞬移】到另一间房 —— 不走路动画, **不切画面**, 只改权威状态。
   *
   * 【什么时候用】用户正在屋里看着别的房间时。沙盒一次只装一间房, 他不在画面里,
   *   走不到门口 (用户也看不见动画) —— 这时只改记录, 绝不动用户的视野。
   *   跟 travelPet (宠物) 一个路子。
   *
   * ⚠️ 2026-12-20 改名: 原来这个函数也叫 `travelCompanion`, 跟下面那个
   *   【会切画面】的同名函数撞了 —— 类里后定义的会覆盖先定义的, 于是
   *   「后台巡视跨房间」一直只改记录、画面不切 → 他够不到别间房的家具,
   *   每轮白干, 播报也发不出来 (用户 2026-12-20:「看播报说去哪了, 要我进了房间
   *   他才开始走」)。现在两个名字分开, 各管各的。
   */
  async travelCompanionInstant(roomId) {
    const scene = this.scene();
    const target = String(roomId || "");
    const record = this.ensureCharacterRecord("companion");
    const from = record.room;
    if (from === target) return { ok: true, moved: false, from, to: target, instant: true };
    // 🔴 2026-12-29: 他在 3D 小镇上 → 屋里换房跟他没关系, 别把他拽回屋里
    //   (他在屋里出现 = 「同一个世界两个男娃」)。回屋要走 travelAcrossZones。
    if (from === TOWN_ROOM_ID) {
      return { ok: false, moved: false, from, to: target, error: "actor_in_town" };
    }

    record.room = target;
    // 落点写成【那间房的种子位置】—— 删成空的话 actor 会落在 (0,0) (不可走),
    // 之后 findPath 找不到路 → 他走不了任何地方 (2026-12-14 踩过)。
    const seed = this.seedPositionFor(target, "companion");
    if (seed) record.positions[target] = seed;
    else delete record.positions[target];
    record.active_furniture_id = null;
    record.interaction = null;
    record.slot_id = null;
    this.scheduleSave();
    this.applyState(this.buildSnapshot());
    return { ok: true, moved: true, instant: true, from, to: target, revision: this.lastRevision ?? null };
  }

  async enterDoor(doorId, roomId = "", fromRoom = "") {
    const scene = this.scene();
    // 🔴 2026-12-14: 宿主可能只知道【目标房间】, 不知道门 id。
    //   根因: 用户说「去客厅 / 回卧室」时, 规则层拿到的就是房间名, 不是门 id;
    //   而老代码只认门 id → 找不到门 → 整条指令失败 → AI 只会嘴上说「我出去了」。
    //   → 现在: 门 id 为空时, 在【当前房间】的门里找那扇通往目标房间的。
    let door = doorId ? this.findDoor(doorId) : null;
    if (!door && roomId) {
      const doors = scene?.currentDoors ?? [];
      door = doors.find((d) => (d?.targetRoom ?? d?.to ?? null) === roomId) ?? null;
    }
    if (!door) throw new Error(`door_not_found: ${doorId || roomId}`);
    const targetRoom = door.targetRoom ?? door.to ?? null;
    if (!targetRoom) throw new Error(`door_missing_target: ${doorId || roomId}`);

    // 🔴 2026-12-29: 他此刻在 3D 小镇上 → 屋里穿门跟他没关系, 别把他拽回屋里
    //   (屋里出现他 = 「同一个世界两个男娃」)。回屋要走 travelAcrossZones。
    const compRecNow = this.ensureCharacterRecord("companion");
    if (compRecNow.room === TOWN_ROOM_ID) {
      return { ok: false, moved: false, to: targetRoom, error: "actor_in_town" };
    }

    // 走到门口。⚠️ 顺序很重要 (2026-12-14 踩过):
    //   ① 先【照常走】—— 不动他的状态。正常站着时这样能走到, 用户看得见他走出去。
    //   ② 走不通 → 说明他卡在家具槽位上 (泡澡/坐着, 那个位置不可走)
    //      → 先退出当前状态, 再把位置还原回【退出之前】的地方, 然后再走一次。
    //   ③ 还是走不通 → 把他【挪到门口】再跨房。宁可瞬移, 也不能卡住不动。
    //      (跟 travelPet 一个哲学, 见本文件 walkPetToDoor)
    let walked = false;
    let teleported = false;
    let stopped = false;
    if (door.approach) {
      const approach = { x: door.approach.x, y: door.approach.y };
      try {
        await this.walkCompanionTo(approach);
        walked = true;
      } catch (_e) {
        // 走不通 —— 多半是泡澡/坐着, 人卡在那个不可走的槽位上。
        //   用户原话: 「晚上我们在浴室泡了澡, 说要回卧室睡觉了」
        try {
          const actor0 = scene?.actors?.get("companion");
          const beforePos = (actor0 && actor0.state && actor0.state.position)
            ? { x: actor0.state.position.x, y: actor0.state.position.y }
            : null;
          if (typeof scene.stopActor === "function") { scene.stopActor("companion"); stopped = true; }
          // stopActor 会把位置归到「两格中间的半格」→ 还原回【stop 之前】的位置。
          if (beforePos) this.teleportCompanionTo(beforePos.x, beforePos.y);
          await this.walkCompanionTo(approach);
          walked = true;
        } catch (_e2) {
          walked = false;
          teleported = this.teleportCompanionTo(door.approach.x, door.approach.y);
        }
      }
    }

    const record = this.ensureCharacterRecord("companion");
    record.room = targetRoom;
    if (door.spawn) {
      record.positions[targetRoom] = {
        x: Number(door.spawn.x),
        y: Number(door.spawn.y),
      };
    } else {
      // 同 travelCompanion: 没有 spawn 就用那间房的种子位置, 别删成空
      const seed2 = this.seedPositionFor(targetRoom, "companion");
      if (seed2) record.positions[targetRoom] = seed2;
      else delete record.positions[targetRoom];
    }
    record.active_furniture_id = null;
    record.interaction = null;
    record.slot_id = null;
    this.scheduleSave();

    // 只改 companion 自己的房间, 不动用户视野。
    const snapshot = this.buildSnapshot();
    this.applyState(snapshot);
    return {
      ok: true,
      actor: "companion",
      door_id: door.id,
      walked,
      teleported,
      stopped,
      from_room: fromRoom || scene?.currentRoomId || null,
      to_room: targetRoom,
      spawn: door.spawn ?? null,
      revision: snapshot.revision,
    };
  }

  // ==========================================================================
  // 内部工具
  // ==========================================================================

  scene() {
    return globalThis.__roomScene ?? null;
  }

  findDoor(doorId) {
    const scene = this.scene();
    const doors = scene?.currentDoors ?? [];
    return doors.find((door) => door.id === doorId) ?? null;
  }

  /** 把 {kind:"tile",x,y} 之类的目标规整成 {x,y} 格子坐标。 */
  resolveTileTarget(target) {
    if (!target) return null;
    const x = Math.round(Number(target.x));
    const y = Math.round(Number(target.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }

  /** 让 companion 走到目标格, 并等它真的走到 (前端的路径是逐帧跑的)。 */
  /**
   * 把 companion 直接挪到某个格子 (不走寻路) —— 走不过去时的兜底。
   *
   * 【为什么需要】2026-12-14: 用户原话「晚上我们在浴室泡了澡, 说要回卧室睡觉了」
   *   → 泡澡时人的位置在浴缸槽位上 (不可走), findPath 找不到路 → 永远出不去。
   *
   * @returns {boolean} 挪成功没
   */
  teleportCompanionTo(x, y) {
    const scene = this.scene();
    const actor = scene?.actors?.get("companion");
    if (!actor) return false;
    const tile = { x: Number(x), y: Number(y) };
    if (!Number.isFinite(tile.x) || !Number.isFinite(tile.y)) return false;
    try {
      const center = typeof scene.tileCenter === "function" ? scene.tileCenter(tile) : null;
      if (center && actor.sprite) actor.sprite.setPosition(center.x, center.y);
      actor.state.position = { x: tile.x, y: tile.y };
      if (Array.isArray(actor.path)) actor.path.length = 0;
      actor.state.action = "idle";
      return true;
    } catch (_e) {
      return false;
    }
  }

  async walkCompanionTo(tile) {
    const scene = this.scene();
    if (!scene) throw new Error("room_scene_not_ready");
    const moved = scene.moveCharacter("companion", tile, {});
    if (!moved) throw new Error("这里暂时走不过去");
    await this.waitForCharacterIdle("companion");
    return this.buildSnapshot();
  }

  /** 等角色走完 (path 空 + 动作不是 walking)。 */
  waitForCharacterIdle(characterId, timeoutMs = WALK_TIMEOUT_MS) {
    const scene = this.scene();
    if (!scene) return Promise.resolve(false);
    const startedAt = Date.now();
    return new Promise((resolve) => {
      const tick = () => {
        const actor = scene.actors?.get(characterId);
        if (!actor) {
          resolve(false);
          return;
        }
        const walking = (actor.path?.length ?? 0) > 0
          || actor.state?.action === "walking";
        if (!walking) {
          resolve(true);
          return;
        }
        if (Date.now() - startedAt > timeoutMs) {
          resolve(false);
          return;
        }
        setTimeout(tick, WALK_POLL_MS);
      };
      tick();
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.refreshTimer);
    clearTimeout(this.saveTimer);
    window.removeEventListener("room:state", this.roomStateHandler);
    this.saveCharacters();
  }
}
