# 蘑菇小镇 · 游乐场（cloudtop-park 整抬原版）

`0.2.44`（2027-01-02）起，小镇北边长城围墙里的游乐场换成
**xiuchao0829/cloudtop-park**（https://github.com/xiuchao0829/cloudtop-park）的 9 件设施；
`0.2.47`（同一天，用户:「东西抬别人的，只是他整个环境在一个云端岛上，你把他放地上就行了，把我小人接进去」
+「有的设施在云朵上放在高处，所以有梯子，那个水池还有波纹，这些效果你都要照搬哦，只是不要把整个游乐场弄到空中」）
起，**原版 src 的环境整份抬回来**（只换 import 路径 + 整体缩放/平移 + 高岛底补落地云柱）：
7 座云岛（岛顶 y = 0 / 3.6 / 8 / 9.4）、10 座云梯台阶、岛面地形（粉色地砖小路 + 桥口开口）、
花圃 / 白围栏 / 蝴蝶结花边 / 路灯 / 湖边鹅卵石、天鹅湖（波纹 + 焦散 + 彩虹 + 两条瀑布）、云（天上 + 云岛底）、烟花。
旧版 Lumière 游乐园（satsuki-c6s/ai-3d-amusement-park 的 Astra 两版）`0.2.44` 已删掉，
只保留大门（四座小尖顶塔 + 绿色灯带拱门 + 「游 乐 园」圆体立体字）和长城围墙 —— 这两样建在
`town.js` 的 `buildCastle()` 里。

> 原仓库没有附带 LICENSE 文件；这里只保留了被小镇用到的渲染代码，并在文件头注明了来源。

## 文件

| 文件 | 作用 |
| --- | --- |
| `cloudtop-park.js` | 入口：摆放（`CLOUDTOP_LAYOUT`: 本地 × 0.73 + (−1.54, −53.08)，园门 ↔ 原版入口）、9 件设施（落各自岛顶高度）、障碍圆表、`groundYWorld(x, z)`（脚底高度）、`pickSurfaces`（岛顶 + 云台，给点地面走路）、`update(t, dt, dayK, viewHeight, camera)` |
| `cloudtop/park.js` | **原版** 公共工具 + `islands` / `rides` / `bridges` / `collision()` / `floorAt()` |
| `cloudtop/land.js` | **原版** 岛面地形（草地起伏 + 粉色小路 + 桥口裁切）+ 云梯台阶 + 花坛 / 白围栏 / 花边 / 路灯 / 鹅卵石 / 灯罩玻璃 / 光晕 |
| `cloudtop/landings.js`、`cloudtop/lamps.js` | **原版** 桥口开口（`stairOpenings` / `cutLanding`）/ 灯光池（`lightPaths`） |
| `cloudtop/garden.js`、`cloudtop/breeze.js` | **原版** 花圃（花境 / 野花 / 蝴蝶 / 落英）/ 风（`breeze`） |
| `cloudtop/roundrides.js` | 玫瑰旋转木马 / 彩虹飞椅 / 午后旋转茶杯 |
| `cloudtop/thrillrides.js` | 星愿摩天轮 / 星星跳楼机 / 天鹅海盗船 |
| `cloudtop/coaster.js` | **原版** 穿云过山车（只多收一行 `posts`：西侧落地柱的本地坐标，给小镇当障碍圆） |
| `cloudtop/castle.js` | 云顶城堡 |
| `cloudtop/lake.js` | **原版** 天鹅湖（湖面波纹 + 城堡前彩虹瀑布 + 湖岸出水口瀑布，游船巡游） |
| `cloudtop/clouds.js` | 云：天上那圈（原版 sky.js far）+ 云岛底云团（原版 sky.js body，高岛另补落地云柱垫到草地）；`volume.webp` 体积贴图 |
| `cloudtop/fireworks.js` | 烟花（原版 fireworks.js + effects.js 三连发） |
| `cloudtop/finishes.js`、`cloudtop/halos.js` | 材质收尾 + 灯泡光晕（`tuneLights(night, viewHeight)`） |
| `cloudtop/addons/` | `RoundedBoxGeometry.js`、`BufferGeometryUtils.js`（three@0.170.0 examples/jsm，MIT） |

## 和小镇的接线（`town.js`）

- `buildPark()`：`buildCloudtopPark()` → 挂进 `scene`；`park.obstacles`（已经是世界坐标）推进
  `town.js` 的 `obstacles`（走路推挤 / 寻路 / nav 网格共用）。
- 动画：`frame()` 里 `park.update(elapsed, dt, env.dayK, renderer.domElement.height, camera)` —— 设施自动转
  （没人坐也转），夜间灯泡光晕 / 城堡窗 / 湖面颜色跟 `env.dayK` 走。
- 地点：`town.js` 的 `PLACES` 里 9 条 `park: true`（`wheel / carousel / coaster / cups / chairs /
  ship / tower / lake / castle`），`x/z` = 设施中心，`ax/az` = 原版 `main.js moveToEntry` 的站位（在各自岛顶，障碍圈外）；
  和 `modules/room-host.js` 的 `TOWN_PLACES_STATIC` / `COMPANION_TOWN_WORDS` 对齐。
- 走路：园里 / 进园 / 出园仍走 `routeVia()`（0.5m 网格 A* + segClear 抽稀），0.2.47 起**按高度**：
  网格每格带脚底高度（`groundYAt` = `park.groundYWorld`），相邻格高差 > 0.6m（岛沿陡坎）不连通 → 只能走云梯；
  小人每步、镜头 `camFocus.y`、`sprite.position.y` 都跟 `pos.y` 走。点地面：`pickAt` 先射 `park.pickSurfaces`
  （7 座岛顶 + 10 条云台隐形条带），点岛顶 / 云台 = 走到那儿；点门头 = `passParkGate()` 穿门洞。
- 乘坐不要了：cloudtop 原版的乘坐相机 / 操作按钮 / 第一人称都不接，旧 Lumière 的 `ridePick` /
  `mountActor` 一套也删了。
