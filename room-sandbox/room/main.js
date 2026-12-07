import { RoomScene } from "./scenes/RoomScene.js?v=pose56";
import { RoomServiceClient } from "./RoomServiceClient.js?v=store1";

const Phaser = globalThis.Phaser;
const loading = document.getElementById("room-loading");
const status = document.getElementById("room-status");
const actions = document.getElementById("room-actions");
const buildToggle = document.getElementById("room-build-toggle");
const buildRefresh = document.getElementById("room-build-refresh");
const buildHint = document.getElementById("room-build-hint");
const poseToggle = document.getElementById("room-pose-toggle");
const posePanel = document.getElementById("room-pose-panel");
const poseSlotList = document.getElementById("room-pose-slots");
const poseScaleOut = document.getElementById("room-pose-scale");
const poseSave = document.getElementById("room-pose-save");
const cameraSlider = document.getElementById("room-camera-slider");
const cameraZoom = document.getElementById("room-camera-zoom");
const characterCards = document.getElementById("room-character-cards");
let engineSummary = "Phaser 4.2.1";
let latestCharacters = [];
let latestAuthorityState = null;
let noticeTimer = null;
let buildMode = false;
let poseMode = false;
let poseRows = [];
let poseSelectedKey = null;
let poseRoomId = null;
let serviceConnected = false;
let roomViewportSize = { width: 1280, height: 720 };
const roomService = new RoomServiceClient();
const RUNTIME_CONFIG_URLS = {
  // 2026-10-16: 新增影院电视贴图 v2-cinema-tv-back。贴图在 preload() 里从
  // manifest.textures 批量 load, manifest 本身不带 ?v 必须显式 bump, 否则刷新也拿不到新 key。
  // 2026-10-16 晚: 客厅新增 v2-kitchen-cabinet-back / v2-coffee-bar-back -> v=furniture4
  // 2026-10-29: 咖啡台换成用户新画的 L 形吧台 + 新增 v2-stool-back (三张吧凳) -> v=furniture5
  // 2026-10-30: 新增 v2-pet-zone-back (用户新画的「宠物区」整组: 帷幔圆床+花架+地毯) -> v=furniture6
  // 2026-10-30 晚: 宠物区原图抠干净黑点后重出贴图 (路径加 ?v=2) -> v=furniture7
  // 2026-10-31: 吧凳换成用户新画的「两张高背吧椅」(同路径换内容, stool 贴图加 ?v=1) -> v=furniture8
  furnitureManifest: "room/assets/room-v2/config/furniture-manifest.json?v=furniture8",
  // 角色帧表缓存 ?v= 要跟 main.js 的 pose 号同步。改 character-pack.json (换动作贴图)
  // 时只 bump 这个号就够了, 不必再靠 Ctrl+Shift+R —— 否则改完看着"没反应"很难查。
  // 2026-10-13: 站姿/走路体型 ×0.85 (owner 360x570→306x485, companion 351x555→298x472) → v=pose17
  // 2026-10-27: 走路帧裁到每方向 3 帧 (两角色共 24 张), pack 里不再有 12 帧 → v=pose29
  characterPack: "room/assets/room-v2/config/character-pack.json?v=pose30",
  // 2026-10-13: 沙发双人图 transform.y。⚠️ 方向坑: position.y + transform.y, 负数=往上飞。
  // -35 → -40 → -50 → -110 全是越改越高(错), 现在 -20。往下要往 0 / 正数走。
  // 2026-10-15: 双人睡觉图 scale 1 -> 1.15, transform.y 16 -> 71 (下移 55)。-> v=pose27
  // 2026-10-16: 新增 cinema-sofa 双人坐条目 (书房影院沙发, 沙发画在背景图里, 用全透明贴图顶交互)。-> v=pose28
  actionPack: "room/assets/room-v2/config/action-pack.json?v=pose28",
  roomBundle: "room/data/bundle.json",
};
const ACTIVITY_LABELS = {
  idle: "空闲",
  moving: "走动中",
  sleep: "睡觉",
  rest: "休息中",
  sit: "坐着",
  work: "工作中",
  read: "看书",
  watch_tv: "看电视",
  sleep_together: "一起睡觉中",
  rest_together: "一起休息中",
  sit_together: "一起坐着",
  work_together: "一起工作中",
  read_together: "一起看书",
};
const FURNITURE_LABELS = {
  bed: "床",
  sofa: "沙发",
  workstation: "双人工位",
  computer: "双人工位",
  television: "电视机",
  rug: "地毯",
  "coffee-table": "茶几",
  dresser: "斗柜",
  wardrobe: "衣柜",
  bookcase: "书架",
  "lounge-area": "休闲区",
};
const INTERACTION_LABELS = {
  sleep: "睡觉",
  rest: "休息",
  sit: "坐下",
  sit_bar: "坐下",
  work: "工作",
  read: "看书",
  toggle_tv: "开关电视",
};
window.addEventListener("pointerdown", (pointerEvent) => {
  const actionButton = pointerEvent.target instanceof Element
    ? pointerEvent.target.closest(".room-action-button")
    : null;
  if (!actionButton || !actions?.contains(actionButton)) return;

  pointerEvent.preventDefault();
  pointerEvent.stopImmediatePropagation();
  const { furnitureId, interaction } = actionButton.dataset;
  if (!furnitureId || !interaction) return;

  //
  // 原因: 这条路径直接调 roomService.useFurniture() 走 REST, 【不经过】
  //   RoomScene.performInteraction(); 而收菜单的 closeFurnitureActions() 只在
  //   performInteraction 里调过。于是云端模式下菜单永远留着。
  // 这里点完先自己收掉(本地模式走 else 分支, performInteraction 也会收一次, 重复收无害)。
  actions.hidden = true;
  actions.replaceChildren();

  if (roomService.connected) {
    roomService.useFurniture(furnitureId, interaction).catch((error) => {
      window.dispatchEvent(new CustomEvent("room:notice", {
        detail: { message: error.message || "家具暂时不能使用" },
      }));
    });
  } else {
    window.dispatchEvent(new CustomEvent("room:interact", {
      detail: { furnitureId, interaction, actorId: "owner" },
    }));
  }
}, { capture: true });

function renderCharacterStatus() {
  if (!status) return;
  status.textContent = `${engineSummary} · ${serviceConnected ? "云端状态已连接" : "本地模式"}`;
}

function localActivity(character) {
  return {
    idle: "idle",
    walking: "moving",
    sleeping: "sleep",
    resting: "rest",
    sitting: "sit",
    working: "work",
    reading: "read",
    watching_tv: "watch_tv",
  }[character.action] || character.action;
}

function renderCharacterCards(characters) {
  if (!characterCards) return;
  const byId = new Map((characters || []).map((character) => [character.id, character]));
  for (const characterId of ["owner", "companion"]) {
    const card = characterCards.querySelector(`[data-character-card="${characterId}"]`);
    const character = byId.get(characterId);
    if (!card || !character) continue;
    const displayName = character.display_name
      || character.displayName
      || globalThis.ROOM_MCP_KIT_RUNTIME?.characterPack?.roles?.[characterId]?.displayName
      || characterId;
    const activity = character.activity || localActivity(character);
    const mood = character.mood;
    const activeFurniture = character.active_furniture_id;
    // 纯前端化 (2026-12-06): 本地权威快照里的 position 可能是 null
    // (这间房还没记过落点, 场景用种子位置) —— 直接读 .x 会让整个面板崩掉。
    const position = character.position ?? {};
    const location = activeFurniture
      ? FURNITURE_LABELS[activeFurniture] || activeFurniture
      : `位置 ${position.x ?? "?"}, ${position.y ?? "?"}`;
    card.querySelector("[data-character-activity]").textContent = ACTIVITY_LABELS[activity] || activity;
    card.querySelector("[data-character-location]").textContent = location;
    card.querySelector("[data-character-mood]").textContent = mood?.label
      ? `心情：${mood.label}`
      : "心情：未设置";
    card.querySelector("strong").textContent = displayName;
  }
}

function showReady(detail) {
  loading?.classList.add("is-ready");
  status?.classList.add("is-ready");
  engineSummary = `Phaser 4.2.1 · ${detail.renderer}`;
  roomViewportSize = { width: detail.width, height: detail.height };
  renderCharacterStatus();
}

function setBuildMode(enabled) {
  buildMode = enabled;
  buildToggle?.setAttribute("aria-pressed", String(enabled));
  buildToggle?.classList.toggle("is-active", enabled);
  const label = buildToggle?.querySelector(".room-build-toggle-label");
  if (label) label.textContent = enabled ? "完成摆放" : "建造模式";
  if (buildRefresh) buildRefresh.hidden = !enabled;
  if (buildHint) buildHint.hidden = !enabled;
  if (enabled && actions) {
    actions.replaceChildren();
    actions.hidden = true;
  }
  window.dispatchEvent(new CustomEvent("room:build-mode", { detail: { enabled } }));
}

buildToggle?.addEventListener("click", () => setBuildMode(!buildMode));

// ============================================================================
// 摆位工具 (2026-10-30)
//
// 用途: 把「角色做动作时落在哪、画多大、在哪一层」交给用户自己调。
// 这是以后搬进 330 后「用户上传人物素材 → 拖动缩放定位 → 保存」的同一套界面,
// 只是那时贴图来源从仓库文件换成用户上传的原图 (走 ACTION_POSES.*.free 那条路)。
//
// 三种调整手段:
//   位置 —— 直接在画面里拖「家具·槽位」标签 (RoomScene 的 pose 手柄)
//   大小 —— 下面的 放大 / 缩小
//   层次 —— 下面的 前移 / 后移 (相对家具图层, 决定角色被家具挡住还是挡住家具)
// 保存 —— 写回 interactionSlots (后端有 PUT /furniture/slots)。
// ============================================================================

function setPoseMode(enabled) {
  poseMode = Boolean(enabled);
  poseToggle?.setAttribute("aria-pressed", String(poseMode));
  poseToggle?.classList.toggle("is-active", poseMode);
  const label = poseToggle?.querySelector(".room-pose-toggle-label");
  if (label) label.textContent = poseMode ? "完成摆位" : "摆位模式";
  if (posePanel) posePanel.hidden = !poseMode;
  if (!poseMode) {
    poseRows = [];
    poseSelectedKey = null;
    renderPoseSlots();
  }
  if (poseMode && buildMode) setBuildMode(false);
  window.dispatchEvent(new CustomEvent("room:pose-tune", { detail: { enabled: poseMode } }));
}

function selectedPoseRow() {
  return poseRows.find((row) => poseHandleKeyOf(row) === poseSelectedKey) ?? null;
}

function poseHandleKeyOf(row) {
  return `${row.furnitureId}::${row.interaction}::${row.slotId}`;
}

function renderPoseSlots() {
  if (!poseSlotList) return;
  poseSlotList.replaceChildren();
  if (!poseMode) return;
  if (poseRows.length === 0) {
    const empty = document.createElement("li");
    empty.className = "room-pose-empty";
    empty.textContent = "这个房间还没有可摆位的交互槽";
    poseSlotList.append(empty);
    return;
  }
  for (const row of poseRows) {
    const key = poseHandleKeyOf(row);
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "room-pose-slot";
    button.classList.toggle("is-selected", key === poseSelectedKey);
    button.textContent = row.label || `${row.furnitureId}·${row.slotId}`;
    button.addEventListener("click", () => {
      poseSelectedKey = key;
      window.dispatchEvent(new CustomEvent("room:pose-select", {
        detail: {
          furnitureId: row.furnitureId,
          interaction: row.interaction,
          slotId: row.slotId,
        },
      }));
      renderPoseSlots();
    });
    item.append(button);
    poseSlotList.append(item);
  }
  const selected = selectedPoseRow();
  if (poseScaleOut) {
    poseScaleOut.textContent = selected
      ? `${Math.round((Number(selected.scale) || 1) * 100)}%`
      : "—";
  }
  if (poseSave) poseSave.disabled = !selected;
}

function patchSelectedPose(patch) {
  const row = selectedPoseRow();
  if (!row) return;
  window.dispatchEvent(new CustomEvent("room:pose-slot", {
    detail: {
      furnitureId: row.furnitureId,
      interaction: row.interaction,
      slotId: row.slotId,
      ...patch,
    },
  }));
}

poseToggle?.addEventListener("click", () => setPoseMode(!poseMode));

posePanel?.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const action = target.closest("button")?.dataset.poseAction;
  if (!action) return;
  event.preventDefault();
  if (action === "bigger" || action === "smaller") {
    const row = selectedPoseRow();
    if (!row) return;
    const current = Number(row.scale) || 1;
    const step = action === "bigger" ? 0.05 : -0.05;
    const next = Math.min(4, Math.max(0.05, Math.round((current + step) * 100) / 100));
    patchSelectedPose({ scale: next });
    return;
  }
  if (action === "front" || action === "back") {
    const row = selectedPoseRow();
    if (!row) return;
    const current = row.depthOffset === null || row.depthOffset === undefined
      ? 0
      : Number(row.depthOffset);
    const next = current + (action === "front" ? 1 : -1);
    patchSelectedPose({ depthOffset: next });
    return;
  }
  if (action === "reset-depth") {
    patchSelectedPose({ depthOffset: null });
  }
});

poseSave?.addEventListener("click", async () => {
  const room = poseRoomId;
  if (!room) return;
  // 纯前端化 (2026-11): 只写浏览器本地, 不问后端 ——
  // 以前这条是 PUT /furniture/slots 写 SQLite, 于是「调一次大小」必须停服 → 写库 → 起服。
  //
  // ⚠️ 内容必须取**场景里的完整槽位**, 不能从面板行重新拼:
  //    面板行是显示用的视图, 重建会丢字段 (scale / scaleSet),
  //    存回去等于把槽位改残 —— 实测主人坐姿贴图直接坏掉。
  const scene = globalThis.__roomScene;
  if (!scene?.saveFurnitureSlots || !scene?.furnitureSlotsSnapshot) {
    window.dispatchEvent(new CustomEvent("room:notice", {
      detail: { message: "场景还没准备好, 稍后再试" },
    }));
    return;
  }
  poseSave.disabled = true;
  poseSave.textContent = "保存中…";
  try {
    const affected = [...new Set(poseRows.map((row) => row.furnitureId))];
    for (const furnitureId of affected) {
      const slots = scene.furnitureSlotsSnapshot(furnitureId);
      if (!slots) continue;
      scene.saveFurnitureSlots(furnitureId, { interactionSlots: slots });
    }
    window.dispatchEvent(new CustomEvent("room:notice", {
      detail: { message: "位置和大小已保存(存在本地)" },
    }));
  } catch (error) {
    window.dispatchEvent(new CustomEvent("room:notice", {
      detail: { message: error.message || "保存失败" },
    }));
  } finally {
    poseSave.textContent = "保存";
    poseSave.disabled = false;
  }
});

window.addEventListener("room:pose-state", (event) => {
  const detail = event.detail ?? {};
  poseRows = Array.isArray(detail.rows) ? detail.rows : [];
  poseRoomId = detail.roomId ?? poseRoomId;
  if (detail.selected && detail.selected !== poseSelectedKey) {
    poseSelectedKey = detail.selected;
  }
  renderPoseSlots();
});

cameraSlider?.addEventListener("input", () => {
  window.dispatchEvent(new CustomEvent("room:camera-x", {
    detail: { ratio: Number(cameraSlider.value) / 1000 },
  }));
});
buildRefresh?.addEventListener("click", () => {
  buildRefresh.disabled = true;
  buildRefresh.textContent = "刷新中…";
  window.dispatchEvent(new CustomEvent("room:refresh-layout"));
});
window.addEventListener("room:layout-refreshed", () => {
  if (!buildRefresh) return;
  buildRefresh.disabled = false;
  buildRefresh.textContent = "刷新房间";
});

window.addEventListener("room:ready", (event) => {
  showReady(event.detail);
}, { once: true });
window.addEventListener("room:state", (event) => {
  latestCharacters = event.detail.characters;
  clearTimeout(noticeTimer);
  renderCharacterStatus();
  if (!latestAuthorityState) renderCharacterCards(latestCharacters);
});
window.addEventListener("room:authority-state", (event) => {
  latestAuthorityState = event.detail;
  renderCharacterCards(event.detail.characters);
});
window.addEventListener("room:service", (event) => {
  serviceConnected = Boolean(event.detail.connected);
  window.dispatchEvent(new CustomEvent("room:remote-mode", {
    detail: { enabled: serviceConnected },
  }));
  renderCharacterStatus();
});
window.addEventListener("room:layout-snapshot", (event) => {
  // 纯前端化 (2026-11): 布局已经写进浏览器本地 (RoomScene.saveFurnitureLayout),
  // **不再**回传后端 —— 以前这一下是 PUT /layout, 写的是 SQLite。
  // 纯前端化 (2026-12-06): 后端整个没了, 这里连「留着备用」都不用留。
});
window.addEventListener("room:move-request", (event) => {
  if (!roomService.connected) return;
  roomService.moveOwner({ kind: "tile", ...event.detail.target }).catch((error) => {
    window.dispatchEvent(new CustomEvent("room:notice", {
      detail: { message: error.message || "这里暂时走不过去" },
    }));
  });
});
window.addEventListener("room:notice", (event) => {
  if (!status) return;
  clearTimeout(noticeTimer);
  status.textContent = event.detail.message;
  noticeTimer = setTimeout(renderCharacterStatus, 1400);
});
window.addEventListener("room:camera", (event) => {
  if (event.detail.viewportWidth && event.detail.viewportHeight) {
    roomViewportSize = {
      width: event.detail.viewportWidth,
      height: event.detail.viewportHeight,
    };
  }
  if (cameraSlider && document.activeElement !== cameraSlider) {
    cameraSlider.value = String(Math.round(event.detail.ratio * 1000));
  }
  if (cameraZoom) {
    cameraZoom.textContent = `${Math.round((event.detail.zoomRatio ?? event.detail.zoom) * 100)}%`;
  }
});
window.addEventListener("room:interaction", (event) => {
  if (!actions) return;
  const furniture = event.detail.furniture;
  const anchor = event.detail.anchor;
  const viewport = event.detail.viewport ?? roomViewportSize;
  actions.replaceChildren();

  if (buildMode || !furniture) {
    actions.hidden = true;
    return;
  }

  for (const interaction of furniture.interactions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "room-action-button";
    button.dataset.furnitureId = furniture.id;
    button.dataset.interaction = interaction;
    button.textContent = interaction === "toggle_tv"
      ? (furniture.textureState === "on" ? "关电视" : "开电视")
      : (INTERACTION_LABELS[interaction] ?? interaction);
    button.addEventListener("click", (clickEvent) => {
      clickEvent.preventDefault();
      clickEvent.stopPropagation();
    });
    actions.append(button);

  }

  if (anchor) {
    actions.style.left = `${anchor.x / viewport.width * 100}%`;
    actions.style.top = `${anchor.y / viewport.height * 100}%`;
  }
  actions.hidden = false;
});

if (!Phaser) {
  if (status) status.textContent = "Phaser 未能加载";
  if (loading) loading.textContent = "房间启动失败";
  throw new Error("Phaser 4.2.1 was not loaded before Room main.js");
}

async function loadRuntimeConfig() {
  const entries = await Promise.all(
    Object.entries(RUNTIME_CONFIG_URLS).map(async ([key, url]) => {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error(`${url} returned ${response.status}`);
      return [key, await response.json()];
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * 阶段 5: 创建一个绝对定位的 HTML 浮动按钮,固定在 .room-game-frame 左上角。
 * 用 HTML 而非 Phaser 渲染,因为:
 *   - setScrollFactor(0) 在 Phaser 4 不能真钉屏
 *   - cameras.main.ignore() 又会让 game object 完全不渲染
 *   - HTML 按钮用 CSS 定位,坐标直接对 canvas 容器,跟 camera / zoom 完全无关
 * 点击调 globalThis.__roomScene.switchRoom("home") — RoomScene.create() 暴露 scene 引用。
 * 显示/隐藏由 RoomScene.cleanupRoom (切回 home) / createExitHotspots (进非 home) 控制。 */
function createRoomExitButton() {
  if (document.getElementById("room-exit-btn")) return;
  const frame = document.querySelector(".room-game-frame");
  if (!frame) return;

  // .room-game-frame 必须 relative 定位,这里强行确认一下(index.html 默认就是 relative)
  const computed = window.getComputedStyle(frame);
  if (computed.position === "static") {
    frame.style.position = "relative";
  }

  const btn = document.createElement("button");
  btn.id = "room-exit-btn";
  btn.type = "button";
  btn.className = "room-exit-btn";
  btn.setAttribute("aria-label", "返回 home");
  btn.innerHTML = `
    <svg class="room-exit-btn-icon" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M11 3 L4 10 L4 19 L18 19 L18 10 Z"
            fill="rgba(255,250,235,0.92)"
            stroke="rgba(80,60,40,0.88)" stroke-width="1"
            stroke-linejoin="round"/>
      <rect x="9" y="13" width="4" height="6" fill="rgba(80,60,40,0.88)"/>
    </svg>
    <span class="room-exit-btn-label">返回</span>
  `;
  btn.style.cssText = `
    position: absolute;
    top: 14px;
    left: 14px;
    z-index: 10;
    display: none;
    align-items: center;
    gap: 8px;
    padding: 8px 16px 8px 10px;
    border: 1px solid rgba(180,170,150,0.55);
    border-radius: 22px;
    background: rgba(255,250,235,0.88);
    color: rgba(80,60,40,0.92);
    font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0,0,0,0.18);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    transition: background 0.15s ease, transform 0.12s ease;
  `;
  btn.addEventListener("mouseenter", () => {
    btn.style.background = "rgba(255,250,235,1.0)";
    btn.style.transform = "scale(1.05)";
  });
  btn.addEventListener("mouseleave", () => {
    btn.style.background = "rgba(255,250,235,0.88)";
    btn.style.transform = "scale(1.0)";
  });
  btn.addEventListener("mousedown", () => {
    btn.style.transform = "scale(0.96)";
  });
  btn.addEventListener("mouseup", () => {
    btn.style.transform = "scale(1.05)";
  });
  btn.addEventListener("click", () => {
    // 返回客厅 = 糖糖本人回到 home, 必须先让 backend 更新 owner.current_room,
    // 否则新房间读不到 owner 就会显示成「糖糖不见了」。
    // 具体 owner 状态迁移逻辑在 RoomScene.returnOwnerToHome() 里,
    // 这里只做转发, 不重复实现。
    const scene = globalThis.__roomScene;
    if (scene && typeof scene.returnOwnerToHome === "function") {
      try {
        scene.returnOwnerToHome();
      } catch (error) {
        console.error("Failed to exit to home", error);
      }
      return;
    }
    // 兼容: scene 还没就绪时退回旧的纯切房行为
    if (scene && typeof scene.switchRoom === "function") {
      try {
        scene.switchRoom("home");
      } catch (error) {
        console.error("Failed to exit to home", error);
      }
    }
  });

  // 内嵌 SVG 样式
  const style = document.createElement("style");
  style.textContent = `
    .room-exit-btn-icon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }
    .room-exit-btn-label {
      line-height: 1;
    }
  `;
  document.head.appendChild(style);

  frame.appendChild(btn);
}

async function startRoom() {
  createRoomExitButton();
  globalThis.ROOM_MCP_KIT_RUNTIME = await loadRuntimeConfig();
  // 2026-12-07: 用户自己上传的人物素材。
  // 宿主 (330) 的「我的人物」设置页把图压缩好存进 IndexedDB (RoomCharacterDB),
  // 小屋跟宿主同源 → 直接读。在建场景【之前】套到角色包上:
  // 凡是用户换过的贴图 → 换成 blob: URL, 角色名也换成用户设的。
  // RoomScene 一个字都不用改 —— 它只是 this.load.image(key, path), path 换成 blob: 照常加载。
  if (globalThis.RoomCharacterStore && typeof globalThis.RoomCharacterStore.apply === 'function') {
    try {
      await globalThis.RoomCharacterStore.apply(globalThis.ROOM_MCP_KIT_RUNTIME);
      // 建角色之前把名字塞进 state (角色名来自共用的种子文件, 只能在这儿改)
      globalThis.RoomCharacterStore.installNameHook(RoomScene);
    } catch (error) {
      console.warn('[room-char] 套用用户人物素材失败, 这次用内置的', error);
    }
  }
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "room-game",
    width: 1280,
    height: 720,
    backgroundColor: "#edc59f",
    // 2026-10-12: 像素风全关。原来 pixelArt/antialias:false/roundPixels:true
    // 把全局默认贴图过滤设成最近邻并强制整数像素, 手绘的家具图缩放时细节被大量丢弃。
    // 备份见 main.js.bak_nopixel, 想恢复把那 6 行改回去即可。
    pixelArt: false,
    antialias: true,
    roundPixels: false,
    render: {
      antialias: true,
      pixelArt: false,
      roundPixels: false,
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
    },
    input: {
      activePointers: 3,
    },
    physics: {
      default: "arcade",
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scene: [RoomScene],
  });
}

startRoom().catch((error) => {
  if (status) status.textContent = "房间配置加载失败";
  if (loading) loading.textContent = "房间启动失败";
  console.error(error);
});

window.addEventListener("room:ready", async () => {
  // 纯前端化 (2026-12-06): 连的是**本地状态仓库**, 没有后端要同步。
  // 以前这里是「revision===0 时把本地布局回传后端」的一次性补齐,
  // 现在布局本来就只存在浏览器本地 (RoomScene.saveFurnitureLayout),
  // 回传是多余的。
  await roomService.connect();
}, { once: true });
window.addEventListener("pagehide", () => roomService.close(), { once: true });
