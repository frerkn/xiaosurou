# 蘑菇小镇 · 游乐场（两个 Astra 版本）

这里的 `astra-1.html`（Lumière Park）和 `astra-2.html`（LUNA PARK）来自开源仓库
**satsuki-c6s/ai-3d-amusement-park**（MIT 许可，见同目录 `LICENSE`，Copyright (c) 2026 satsuki-c6s）。
原仓库是「同一个提示词交给 6 个 AI 模型各写一个单文件 Three.js 游乐园」的对比项目，这里只取了 GPT-6 Astra 的两版。

## 怎么进

蘑菇小镇里点 **游乐场城堡的拱门**（或点城堡任意位置，女娃走到门口）→ 弹出「选一版」面板 →
选 Lumière Park 或 LUNA PARK 进入全屏覆盖层。页面右上角的「← 回蘑菇小镇」「换 … 看看」由宿主
`modules/mushroom-town-host.js` 接管（页面里 postMessage `park:back` / `park:swap`）。

## 相对原仓库改了什么

1. `<script type="importmap">` 由 jsDelivr CDN 改指本地 vendor：
   - `./vendor/three.module.min.js` —— three@0.169.0 r169（取自 jsDelivr，MIT，文件头保留许可声明）
   - `./vendor/controls/OrbitControls.js` —— three@0.169.0 examples/jsm/controls（MIT）
2. 右上角加了「← 回蘑菇小镇」「换 … 看看」两个按钮 + 一小段脚本：只在被 iframe（小镇覆盖层）打开时显示，
   点击时 `parent.postMessage({ type: 'park:back' | 'park:swap' }, '*')`；单独打开时自动隐藏，页面行为和原版一致。
3. 其余场景、动画、文案（含日文标题）均为原仓库原样，没有改动。

## 注意

- 这是**独立场景**，不是蘑菇小镇场景的一部分：小镇里的女娃 / 男娃 / 猫**不会**走进来，也不能坐这里的设施。
  场景里能看到的小人是把 Astra 页面自带的装饰（astra-2 有散步的小人）。
- `thumb-1.png` / `thumb-2.png` 是「选一版」面板用的缩略图（用 Edge headless 对本目录页面实拍）。
- 离线也能用：这几个文件都进了 `sw.js` 的预缓存清单；页面带 `?v=1` → 联网时走 network-first。
