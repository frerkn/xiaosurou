/**
 * 蘑菇小镇 v0.2.0 (2026-12-27 大改)
 * ------------------------------------------------------------------
 * 花园花拱门点出去的一个【真 3D】小镇。旧的 2D 房间一行没动 —— 另开的入口, 随时能回退。
 *
 * 【这一版改了什么】(用户看图后提的)
 *   ① 空旷 → 路边成排的草莓 / 纸杯蛋糕 / 拐杖糖 / 花 / 草丛 / 金珠, 地面换成带草叶的贴图
 *   ② 喷泉加了【流动的巧克力】(帘子贴图往下滚 + 往下掉的水滴 + 池面漩涡)
 *   ③ 三间房不再一个样:
 *        占卜屋 = 红橙蘑菇顶带白点 + 侧面粉色尖顶小塔
 *        旅行社 = 奶油塔楼 + 粉色圆锥尖顶 + 金球
 *        冒险馆 = 巧克力淋面【蛋糕房】+ 奶油滴边 + 顶上一颗大草莓
 *   ④ 游乐场大门 → 参考图那种【粉色蘑菇城堡】(主堡 + 四角尖顶小塔 + 垛口矮墙 + 拱门)
 *   ⑤ 房子不再等距排排站: 沿路错落 (占卜屋贴着广场 / 旅行社在右后 / 冒险馆在左后 / 城堡在北街尽头)
 *   ⑥ 拱门出来的路补长 (一直铺到镇子边上)
 *   ⑦ 男娃 / 猫【不再跟班】—— 跟 2D 小屋一个规矩: 谁动由 AI 说了算
 *      (宿主把 move / say / stop / petWander / petCome 转发进来, 见 modules/mushroom-town-host.js)
 *   ⑧ 招牌不再是门头一块板: 雕花牌 (扇贝边 + 卷草纹 + 金钉), 每间房放的地方都不一样
 *      (立牌 / 挂墙侧 / 两根拐杖糖杆之间 / 城堡角塔上)
 *   ⑨ (0.2.1) 草莓改成旋转体+绿萼 (原圆锥看着像红碗); 冒险馆/纸杯蛋糕房顶那颗大草莓
 *      原来 scene.add 跑到了世界原点 (悬在喷泉上空) → 改回挂房子自身 (noBake)
 *   ⑩ (0.2.2) 烘焙坊横幅牌: 文字改对 (原来写着「冒险馆」) + 朝向改朝路 (原来背对道路,
 *      从路上看到一块空奶油板); 奶油路压进广场 0.8 米, 补掉路和广场之间那条绿草缝
 *   ⑪ (0.2.3) 镜头 (用户: 「人物太小」「镜头太远拉不近」「点房子看近景」「旅行社门脸看不到」):
 *      默认 16→11 米 / 俯角 0.4→0.36; 缩放 7~30 → 4.5~26; 滚轮/双指都改「当前视角」;
 *      点房子 → enterLook 近景推近看门脸 (焦点在门口、相机站路边那侧); 点地面 / AI 叫走 → exitLook;
 *      视角全部加了平滑 (view 追目标); 喷泉障碍 3.2→2.95 (贴着池沿, 能走到旁边)
 *   ⑫ (0.2.4) 游乐场大门两边各加一道米色城墙 (直墙 + 垛口 + 尽头小墩粉球) ——
 *      用户「不太像大型游乐场的大门」; 墙伸到城堡圆形障碍圈外 → buildPlace 沿墙补小圆障碍 (别穿墙)
 *   ⑬ (0.2.5) 人物贴图放大: CHAR_HEIGHT 1.9→2.4 米 (用户「人物贴图再放大一点」; 用户选的档位)。
 *      sprite 尺寸 / 气泡高度都跟着 CHAR_HEIGHT 走, 只改这一个常量
 *   ⑭ (0.2.6) 城墙加高加长 (用户「城墙再画高一点, 长一点」→ 选的档位): 墙高 2.6 米、每边伸 18 米;
 *      垛口数量跟着墙长走; 沿墙小圆障碍同步加长到 |x| 22.1 (局部)
 *   ⑮ (0.2.7) 小镇里也能聊天 (用户:「在小镇里可以像在2D房里一样, 用户和AI聊天吗?
 *      聊天的内容能写回主聊天框吗」): 底下那条窄输入条 → mushroom:chat → 宿主 handleRoomChat
 *      → 写进主聊天框同一个会话 + 女娃头顶冒泡; AI 回的话从男娃头顶冒 (say 早就在转发白名单里)。
 *      顺手补两条命令给宿主: capture (抓一帧给主 API 看图) / toast (宿主借小镇的提示条说话)
 *   ⑯ (0.2.8) 降负 (用户 2026-12-28: 「把之前说的降负的方案做了吧」):
 *      ② 阴影只烘一次: renderer.shadowMap.autoUpdate=false + needsUpdate=true 一次
 *         (投影者全是静态布景 —— 房子/城堡/喷泉/花草; 角色是 Sprite, 不投影)
 *         → 每帧省掉一整趟约 22 万面的深度图 pass, 画面一模一样
 *      ③ 手机上像素比上限 2 → 1.5 (触屏设备走 1.5; 桌面显示器保留 2)
 *         → 手机 dpr3 时画布 780×1688 → 585×1266, 像素量少约 44%
 *      (① 「小镇开着时把 2D 小屋的渲染循环睡掉」在宿主 modules/room-host.js, 不在这儿)
 *   ⑰ (0.2.9) 房门点击热点 (用户 2026-12-28: 「给旅行社小屋房门加点击热点, 点就跳转旅行社沙盒;
 *      占卜屋房门也加点击跳转占卜屋沙盒」):
 *      · 占卜屋 / 旅行社 各自的门扇上多一块「门热点」(盒子, 门大小, 跟着房子走)
 *      · 点门 = 直接跳 (jumpIntoPlace: 立刻 mushroom:open, 不再等女娃走到门口);
 *        点房子其它地方 = 老规矩 (镜头近景 + 走过去 + 到门口才开)
 *      · 门热点在房子的圆柱热区【里面】→ 射线先打中的是圆柱 → 按 placeId 相同的 door 命中优先
 *        (还得挨得近, 从房子背面穿过去的那扇门不算)
 *      · 只有开了张的店才有门热点 (PLACES 里写了 doorZ 的那两间)
 *   ⑱ (0.2.9) 被沙盒盖住就停渲染 (用户 2026-12-28: 「从蘑菇镇点门跳到占卜屋和旅行社沙盒之后,
 *      会停掉蘑菇屋吗? 我觉得应该停了, 不然手机遭不住, 返回再渲染」):
 *      · 占卜屋 / 旅行社是【再盖一层】全屏 iframe, 盖上来以后小镇原来还在满速跑 rAF + 22 万面
 *        → 现在每 500ms 看一眼「屏幕中心是不是被别的 iframe 盖住了」, 盖住就 suspend()
 *          (停 rAF, 画面冻结在最后一帧, 状态全保留), 露出来自动 resume() (clock.start 重置 delta)
 *      · 判断靠同源读 window.frameElement + parent.document.elementFromPoint
 *        → 单独打开 / 跨域读不到时一律当作「我在最上层」, 绝不误停
 *      · 顺带: 底下那个 2D 小屋早就在宿主侧睡掉了 (room-host.js), 现在整条链上只有
 *        用户正在看的那个场景在烧 GPU
 *
 *   ⑲ (0.2.18) 昼夜 + 天气 (用户 2026-12-30: 「这个蘑菇小镇能做一下昼夜变化吗? 时间跟随花园小屋那边的时间,
 *      有可能的话, 再做点晴天, 雨天, 雪天随机变化的效果可以吗? 特殊天气占比小, 大部分是晴天」):
 *      · 时间跟花园小屋同一套 (room-sandbox/room/room-garden-night.js): 本地时钟 new Date(),
 *        18:00 ~ 次日 06:00 是夜 / 06:00 ~ 18:00 是昼; 17→18 点慢慢暗、5→6 点慢慢亮 (跟 18:00 / 06:00 对齐)。
 *      ·  sky / 雾 / 半球光 / 太阳光 (夜=月光) / 云 / 招牌 / 人物一起变色变暗; 夜里出月亮 + 星星,
 *        窗面 (glow 桶) 亮起暖光, 天空里的太阳换成月亮, 白天反过来。原则: 白天晴天 = 跟原来一模一样。
 *      · 天气: 按日期+段号做整数哈希排班 (刷新不变)。每段 3 分钟, 每天 21:00 起排 144 段 (到次日 04:12):
 *        大多数日子是晴 + 2~4 段雨 (每段 3~6 分钟); 雪只在真实世界的冬天 (12~2 月) 下, 一场雪连下 2~4 天,
 *        雪天只下雪 (每天 4~7 段 × 6~12 分钟)。雨雪 ~8 秒淡入淡出; 粒子 (Points, 各 1 draw call) 只在雨/雪时显示。
 *      · 下雪: 六角雪花贴图; 地面慢慢铺白 (积雪层透明叠加 + 草地/远山/花边/路一起往雪色靠, 约 25 秒铺满),
 *        雪停后约 70 秒慢慢化掉。夜里也照下。
 *      · 0.2.19 追加 (用户: 「雨看着好像还粗」「雪没有能力画成经典雪花图案吗」「下雪天地上可以铺上雪吗」
 *        「下雪安排在真实世界时间的冬天，一旦下雪可以管几天」): 雨丝贴图 64×256 / 线宽 7% / 更淡;
 *        雪花换成六角雪花; 雪只排冬天 + 连下 2~4 天; 积雪层。
 *      · 小件仍走静态烘焙; 阴影仍只烘一次 (autoUpdate=false 不动), 像素比 / 小屋暂停都不动。
 *      · 探针/调试: __town.setEnv({ hour, weather, instant }) 可临时固定时间或天气, setEnv({}) 恢复自动。
 *   ⑳ (0.2.42, 用户 2027-01-02) 新的天色时间表 + 白天分晴天 / 多云 / 阴天 / 雨天 / 雪天:
 *      · 用户原话: 「早上 6 点到 8 点定为晨曦, 世界光线白暗白暗的, 弄点雾气; 8 点到下午 5 点定为白天,
 *        分晴天 (最亮, 有影子), 阴天 (不那么亮, 没影子), 雨天 (下雨 + 阴天的光线, 没影子), 雪天 (下雪 + 阴天光线,
 *        没影子); 只有晴和多云才最亮有影子; 晚上 5 点到 7 点叫黄昏, 按现在的来, 7 点以后彻底天黑」。
 *      · 时间 (envDaylightOf / envDawnOf): 19:00~05:30 全夜 → 05:30~06:00 天刚泛白 (微光) →
 *        06:00~08:00 晨曦 (dayK 0.3→1, 薄雾 dawnK=1) → 08:00~17:00 白天 (dayK=1) →
 *        17:00~19:00 黄昏 (dayK 1→0, 18:00 最橙, 19:00 整全黑, 跟原来的黄昏同一套色)。
 *      · 晨曦: 在原来的调色板上再按 dawnK 往「雾色」洗 (发白、发灰蓝) + 雾拉近 (near 58→28, far 135→~89) +
 *        两盏灯压暗约 26%; 太阳 06:00 东升 / 19:00 西落, 月亮 19:00 东升 / 06:00 西落; 晨曦里星星、月亮淡出。
 *      · 天气 (5 种): sunny 晴 / cloudy 多云 / overcast 阴 / rain 雨 / snow 雪。
 *        多云 = 跟晴天一样亮、有影子 (天色略浅、太阳略淡、影子略软); 阴 = 用雨天那套灰光 (不亮、无影子, 不下雨);
 *        雨 = 阴的光线 + 雨丝; 雪 = 阴的光线 + 雪花 + 积雪 (用雪色那套)。
 *      · 影子: 不再只有「有/无」—— 用 three r170 的 sun.shadow.intensity 淡入淡出
 *        (= 白天权重 d × (1-阴云) × (1-晨曦) × (多云 0.84)); 阴影贴图照旧只烘一次, 切天气只改一个 uniform。
 *      · 真实天气: 高德文字 / WMO 码多认两档 —— 多云/少云 → cloudy, 阴/雾/霾/沙尘 → overcast;
 *        兜底哈希排班也加 2~4 段多云 + 1~2 段阴 (仍然晴天占大头)。
 *      · 探针/调试: __town.setEnv({ hour, weather: 'sunny'|'cloudy'|'overcast'|'rain'|'snow', instant });
 *        __town.env() 多了 phase ('night'|'dawn'|'day'|'dusk') / dawn / over / cloudy / shadow。
 *   ㉑ (0.2.42, 用户 2027-01-02) 影子方向跟着太阳走 (太阳平行光之前是写死的, 不跟太阳贴图):
 *      · 用户原话: 「晴天有个 bug, 房屋树木的影子本来应该在太阳位置相反的方向, 结果现在影子在照得到太阳的方向……
 *        我想改成影子方位和太阳位置挂钩, 保持在太阳的相对方向上」。
 *      · 原因: 太阳平行光 sun 的 position 建好就固定在 (22,40,26) 再没动过; 动的只有天上的太阳贴图 (envPlaceSky)。
 *        太阳东升西落, 影子却永远朝同一个方向, 看着就像影子长在太阳那一侧。
 *      · 改法 (envPlaceSunLight): 每帧把 sun.position 挪到「镇中心 → 太阳贴图」的水平方位上 —— 早上太阳在右(东)
 *        影子偏左, 正午影子朝镜头(南), 傍晚太阳在左(西)影子偏右。高度角保持原来那盏灯的 ~50°
 *        (atan2(40, hypot(22,26)) = 49.6°) → 影子长短 / 亮度都不变, 只有方向跟着太阳转。
 *      · 阴影贴图仍然不每帧烘: 太阳方位一小时才挪 ~3°, 每挪够 0.6° 才 needsUpdate 重烘一次 (约 10 分钟一次);
 *        影子淡出到 0 的时候 (夜里 / 晨曦 / 阴天) 不烘, 等影子重新亮起来那一帧再烘。
 *   ㉒ (0.2.42, 用户 2027-01-02 选 B) 太阳日弧拉高: 之前 y 只有 0.76→0.90 (600 高画布上全天只升 42px, 看着一直很低);
 *      现在 yBase 0.76→0.64 (早晚贴地平线)、yPeak 0.90→0.97 (12:30 正午顶到画面最上沿, 离顶 9px);
 *      竖屏 0.78/0.92 → 0.44/0.95; 月亮跟太阳共用同一条弧线。
 *   ㉓ (0.2.43, 用户 2027-01-02; 0.2.46 已撤回, 见 ㉔) 新家换模型 —— 「糖糖的蜂蜜华夫小屋」(薄荷绿墙 + 饼干/华夫屋顶的两层小屋 + 自带整座院子):
 *      · 用户原话: 「先把旧的『新家房子 + 旁边的秋千』暂时隐藏但不删除, 再把蜂蜜华夫小屋放到原来的小屋位置;
 *        要融入蘑菇小镇, 角色能自行走进去, 不要它原自带的操作按钮」。
 *      · 模型: room-mcp-kit/.../糖糖的蜂蜜华夫小屋-完整包.zip 里的 honey-house.glb → mushroom-town/models/honey-house.glb (16MB);
 *        honey-house.js 自己拆 glb (不引 GLTFLoader): 66 个网格并成 2 个几何体 (不透明 + 窗格) = 2 个 draw call;
 *        窗格 = 导出时跟墙混在一起、顶点色为浅金黄 (fff6a5 / ffcf68) 的 2496 个三角面, 解析时单独拆出来套自发光材质 (白天金黄, 入夜亮暖灯),
 *        节点上的 extras (查看器的坐下/躺下交互点) 全丢掉 —— 原查看器的按钮 / 交互一个都不接, 只要模型本身。
 *      · 旧华夫洋楼 (buildHomeHouse) + 院落秋千 (buildHomeSwing) + 阳台月季 (buildBalconyRoses) 隐藏不删:
 *        HOME_OLD = true 恢复旧版 (整块旧代码 / 旧障碍 / 旧机位都在); 新模型加载失败也自动回退到旧的。
 *      · 新模型不进烘焙 (444k 三角, bakeAll 之后单独挂 scene; castShadow/receiveShadow 照旧, 阴影贴图启动时一起烘);
 *        受光材质 (MeshStandardMaterial + 顶点色) → 昼夜 / 天气 / 雾 / 影子都跟镇上同一套; 窗格入夜亮暖灯 (envApply 按 bakedMats.glow 驱动)。
 *      · 摆放: 组原点 = HOME.x - bodyZ×缩放 (-27.92, 16.3), yaw = π/2 (院门 / 正面朝主路 +x), 缩放 0.8 →
 *        房体中心正好在旧房子那块 (HOME.x, 16.3), 院子世界范围 x[-39.3,-16.5] z[7.0,25.6]。
 *      · 院子围栏 / 花境 / 院内大件 → HONEY_OBSTACLES (本地坐标, 按组变换转世界); 中间留直路 (院门 |本地 x|<1.0 →
 *        前院直路 → 门廊台阶前): 门口站位 approach 在本地 z=3.25 (世界 x = -25.32) —— 点新家 → 近景推近 + 女娃沿石板路
 *        从院门走进去到门口站住。镇上石板路 (HOME.path) 缩短到院门口; 新家预留地 HOME.yard / 门前通道 HOME.walk 按新院子改。
 *      · 点房子: 444k 三角不进 solidExtras 射线 → 另放一个 12 面隐形代理盒当「看得见的房子」(pickPlace='home')。
 *      · 走进院门 (0.2.43 探针抓到后修的三个走路问题):
 *        ① 低帧率穿墙/穿围栏: 一步最 1.0 米 (WALK_SPEED 5 × dt 夹 0.2), 径向推挤落脚越过圆心会被推到对面 → stepActor 改按 0.2 米细分小步扫
 *           (sweepOutOfObstacles; 60fps 一步 0.08 米还是 1 步); 贴墙滑行的探针同样细分。
 *        ② 贴墙滑行在「目标正对圆心」的切点来回换向原地抖 → 加方向惯性 (上一帧滑行方向轻微加分)。
 *        ③ goPlace 去新家: 不在「院门↔门口」直线上的先到院门正前方主路 (-14.4,16.3), 人在院子西/北/南侧再先绕外侧南北通道 (z 4.2 / 27.8) → 直走穿院门。
 *        围栏障碍同步收紧: 前围栏门洞两侧各 11 颗 (间距 0.9 半径 0.8, 重叠 0.56 世界米)。
 *   ㉔ (0.2.46, 用户 2027-01-02) 【撤回】蜂蜜华夫小屋, 恢复旧华夫洋楼 + 旧秋千 + 旧家具 + 阳台月季, 并把旧房子放大到原来蜂蜜院子那么大:
 *      · 用户原话: 「这个家也有点丑陋, 鱼池, 秋千花都很难看, 算了, 要不先删了, 恢复我原来的房子和家具, 就把他的外面那个餐桌和烧烤架,
 *        门口那个彩色石板路留下, 加入我原来那个院子」「是恢复原来那个房子和秋千, 并且把原来的房子放大, 放到这个这么大的面积, 我发现原来那个有点小」。
 *      · 蜂蜜小屋整套撤掉: 不再加载 models/honey-house.glb; 删掉 honey-house.js / models/honey-house.glb / 0.2.43 的 HONEY / HONEY_OBSTACLES /
 *        buildHoneyHome / 院门绕行路点 / 窗格夜灯; 0.2.43 修的两个通用走路问题 (sweepOutOfObstacles 细分小步 + 滑行方向惯性) 保留。
 *      · 旧房放大: HOME.scale 1.0 → 1.4 (房体面宽 9.4→13.2, 进深 5.0→7.0, 披檐世界 z 11.05~25.05, 山墙尖 9.74→13.64),
 *        门前台阶前缘世界 x -25.66 → -24.55; 房子障碍圆半径跟着 ×scale (以前没乘, 放大会变太细); 阳台月季组跟着 ×scale;
 *        近景机位 y 4.9→6.0 / dist 20→26.5 / pitch 0.09; 点击热区 6.8×10.6 ×1.4 → zoneR 9.52。
 *      · 旧秋千回房侧面 (x=-32 侧墙中线), 房大了 → 往南让 1 米 (SWING.z 27.8 → 28.8), 秋千本身不放大。
 *      · 蜂蜜院子只留三件放进旧院子 (数据见 home-extras.js, 摆放见 HOME_YARD / buildHomeYard / buildHomeSlabs):
 *        ① 六人长桌 + 格纹桌旗 + 6 把原木软垫餐椅 → (-21.6, 9.4), 缩放 0.8, 长边沿世界 z (放房侧北边院地);
 *        ② 翻盖炭烤炉 → (-24.4, 6.7), 缩放 0.8; ① ② 都在 bakeAll 之后单独挂 scene (3 个 draw call, 顶点色受光材质), 并补障碍圆;
 *        ③ 门口彩色石板路 16 块扁方砖 (蜂蜜 garden 层同参数: 宽 1.471 / 进深 0.576 / 间距 0.633, z 方向 ±0.152 摆 + yaw ±0.06 随 sin(i·0.44)) →
 *          从旧房台阶前 (-24.2) 铺到 -14.7, 颜色交替 f2d6aa / e8bc92; 跟旧石板路一起在 buildHomeEntrance 进烘焙 (0 draw call)。
 *      · 石板路 + 主路: 旧石板路 HOME.path 路尾 -16.9 → -14.7 (接上彩色石板); 新家预留地 HOME.yard = { x -39.8~-15.8, z 5.6~32.0 } (罩住放大后的房 + 餐桌 + 秋千)。
 *      · 文件: 新增 home-extras.js (216KB, 量化网格); 删除 honey-house.js + models/honey-house.glb (16.4MB, 源包 / temp 生成器可重建)。
 *      · ?v= bump: town.js 0.2.45→0.2.46, 壳 index.html 的 town.js?v= 跟着 bump; sw.js CACHE_VERSION v0.2.458.0 → v0.2.459.0。
 *   ㉕ (0.2.49, 用户 2027-01-02) 棉花糖小屋 (cotton-cottage) 接进蘑菇小镇 —— 替掉游乐场门口那间粉色蘑菇糖果屋:
 *      · 用户原话: 「把这个 https://github.com/xiuchao0829/cotton-cottage 一个棉花糖小屋接进蘑菇小镇, 把游乐场门口那个粉色蘑菇糖果屋先删了,
 *        把这个放那里, 这个原版也是在一个云端岛上, 我们不需要在天上, 所以你只搬草地和花草和上面的房屋, 那个彩虹湖和瀑布不要了,
 *        也是改一下逻辑, 让我和AI, 宠物的小人能走进房子里就行」。
 *      · 新模块 mushroom-town/cotton-cottage.js (84KB): cotton-cottage 的 land.js (草地岛 + 石头小路) + garden.js (花草 / 花丛 / 蝴蝶) + cottage.js
 *        (双圆塔屋: 门厅 / 琴房 / 三角琴 / 灯 / 软影) + three@0.170.0 的 RoundedBoxGeometry 内联; sky.js (云海 volume.webp) / river.js (彩虹湖 · 瀑布) 不要;
 *      · PLACES 的 candy 条目: style 'candy' → 'cotton', name 「糖果屋」→「棉花糖小屋」, id 仍 'candy' (宿主词表按 id 对账); 坐标 (-8.4, -6.0) / rot 0.06 / scale 0.78 不动;
 *      · buildPlace 开头 style==='cotton' → buildCottonPlace(): 小屋直接挂 scene (不进 bakeRoot 烘焙; 阴影照常进启动时那一次烘焙),
 *        隐形圆柱热区盖住整屋 (clickR 6.0 × 11 → zoneR 3.1), 两个圆塔的隐形代理圆柱进 solidExtras (pickPlace='candy', 点墙 / 屋顶算点中这间房);
 *        approach = 门厅 (本地 -1.86, 0.22 → 世界 -8.14, -4.56): 点房子 / AI 叫「去棉花糖小屋」= 走进屋里站定; 不 push 大障碍圆 (碰撞走模块);
 *      · 走进屋 (owner / companion / pet 通用): cotton-cottage.js 的 allowedWorld (照 journey.js allowed: 墙环 / 门洞走廊 / 过道 / 钢琴 · 沙发 · 书架)
 *        → sweepOutOfObstacles 每小步 cotton.slide (单轴滑行), pushOutOfObstacles 末尾 cotton.clamp; groundYAt 叠 cotton.groundY
 *        (岛面 0.02 / 屋内地板 0.207 / 门洞平滑坡); routeVia 拼 cotton.via (门外 → 门里 → 门厅 → 过道 → 琴房, 背面经外圈 16 点环绕);
 *      · 透视: frame() 里任一场上角色进屋 → 墙体 (shell / gilt) 渐隐到 0.24, 出来恢复; 有人靠近门 → 门扇自动开; 入夜灯 / 玻璃 / 蝴蝶照原版走;
 *      · ?v= bump: index.html town.js?v=0.2.47→0.2.49; sw.js CACHE_VERSION v0.2.470.0→v0.2.490.0 + URLS_TO_CACHE 加 './mushroom-town/cotton-cottage.js';
 *        room-host.js 两处 candy 名字 / 叫法改成「棉花糖小屋」(0.2.48 = 另一窗口点云顶城堡放烟花的修复, 本窗口没碰)。
 *   ㉖ (0.2.50, 用户 2027-01-02) 糖糖的草莓餐厅 (room-mcp-kit/local-assets/房屋素材/糖糖的草莓餐厅-完整包.zip) 放到糖果屋 (棉花糖树屋) 街对面:
 *      · 用户原话: 「完了的话把这个放到棉花糖树屋街对面的空草地上, 按钮交互不要, 内部空间要打通, 我和AI的小人, 宠物要能进的去」。
 *      · 新模块 mushroom-town/strawberry-cafe.js + models/strawberry-cafe.bin (7.72MB, 12 块: inner/shell/upper/glass/door/glow/upglow; 离线量化自原包 scene.js 84 个 part);
 *        原包 viewer.js 的 整栋/一楼/二楼/复位 按钮、拖拽/滚轮视角、灯池 shader 一个都不接 (按钮交互不要);
 *      · PLACES 新条目 cafe: (9.6, 25.0) rot 0.06 scale 0.78 —— 小镇主路 (x=0) 东侧, 正对西边糖果屋 (-9.4, 25.0); style 'cafe' → buildCafePlace():
 *        模型直接挂 scene (不进烘焙), 隐形圆柱热区盖住整座花园 (clickR 5.6 × 11.4, zoneR 3.6×scale) + 屋身/屋顶 3 个隐形代理进 solidExtras (pickPlace='cafe', 点墙/屋顶算点中餐厅);
 *        approach = 一楼门内 (本地 0, 2.3) = 点餐厅 / AI 叫「去草莓餐厅」→ 走进店里站定; 门口没热点 (不跳沙盒 / 不弹面板);
 *      · 内部打通 (owner / companion / pet 通用): cafe.groundY(x,z,hint) 按脚底高选面 (草地 0.24 / 一楼 0.49 / 楼梯坡道 / 二楼 3.54, ×scale)
 *        → groundYAt(x,z,hint) 带 hint (stepActor 每步传当前脚底高); sweepOutOfObstacles / pushOutOfObstacles 同理带 hint 调 cafe.slide / cafe.clamp;
 *        routeVia 拼 cafe.via (本地 0.12m 网格 A* × 两层; 进门 / 上楼 / 下楼都在这一段; 世界路点带真实 y);
 *        stepActor 弹路点加了高度条件 (w.y=0 的旧路点照旧只看水平距离 —— 公园 / 棉花糖小屋不受影响);
 *      · 点地面: pickAt 里 cafe.pickGround(ray, 层) —— 店外只认抬高的花园草地 (0.24×scale, 免得 y=0 平面把落点算进屋里);
 *        人在一楼 → 草地 / 楼梯 / 一楼地板 (不认二楼); 人在二楼 → 再加二楼地板 + 一楼地板 (点楼梯口/洞口 = 下楼);
 *        人在屋里时点餐厅不再算「点中这处地方」→ 点哪走哪 (A* 自己出门 / 上楼);
 *      · 渐隐: frame() 里谁在屋里 (cafe.level: 0 外面 / 1 一楼 / 2 二楼) → 一楼有人: 外墙+屋顶 (shell) + 二楼整层 (upper/upglow) 都渐隐;
 *        二楼有人: 只隐 shell (俯看二楼); 有人靠近店门 (cafe.nearDoor) → 一楼弧顶玻璃门自动推开 (绕合页转); 入夜灯泡 glow / upglow 自发光;
 *      · buildProps 的 free() 加 cafe.inSite(x, z, 0.6) → 花园一圈不撒随机花草 / 棒棒糖树; arriveAtPlace 加 style==='cafe' → toast「走进…啦」;
 *      · ?v= bump: town.js 0.2.49→0.2.50, index.html town.js?v=0.2.49→0.2.50, sw.js CACHE_VERSION v0.2.490.0→v0.2.500.0 + URLS_TO_CACHE 加 './mushroom-town/strawberry-cafe.js'
 *        (bin 带 ?v=0.2.50 走 network-first 缓存, 不进预缓存); room-host.js TOWN_PLACES_STATIC / COMPANION_TOWN_WORDS 加 cafe (草莓餐厅)。
 *
 * 【性能】所有静态布景 (房子 / 城堡 / 喷泉) 烘焙成 3 个带顶点色的网格 (0.2.18 起多 1 个「窗面」发光桶);
 *   草莓 / 蛋糕 / 拐杖糖 / 花 / 草 全用 InstancedMesh。整场 draw call 20 个上下。
 */
import * as THREE from './vendor/three.module.min.js?v=1';
// 0.2.44 (2027-01-02): 游乐场换成 cloudtop-park; 0.2.47: 原版云岛 / 云梯 / 花圃 / 湖波整份抬回来 (岛顶高矮不同, 小人按高度走路) ——
//   模块只负责「建造 + 动画 + 脚底高度 groundYWorld / 可点的岛顶与云台 pickSurfaces」, 接线在下面的「cloudtop 游乐场融合层」
import { buildCloudtopPark, CLOUDTOP_RIDES, cloudtopToWorld } from './parks/cloudtop-park.js?v=1';
// 0.2.46: 新家院子留下的三件蜂蜜小屋物件 (六人餐桌 + 6 把椅子 + 炭烤炉, 离线量化好的网格; 彩色石板路直接在 town.js 里摆)
import { buildHomeYardPieces, HOME_YARD_PIECES } from './home-extras.js?v=1';
// 0.2.49: 棉花糖小屋 (cotton-cottage 的草地岛 + 花草 + 双圆塔屋 + 屋顶粉云; 不带云海 / 彩虹湖 / 瀑布) —— 替掉游乐场门口那间粉色蘑菇糖果屋
// 0.2.49b (用户 2027-01-02 指出「房顶是空的, 云朵呢」): 屋顶棉花糖云朵 + 烟囱蒸汽在模块里补搬 (原 sky.js 的 roof(); 贴图 cotton-clouds.webp); import ?v=1→2
import { buildCottonCottage } from './cotton-cottage.js?v=2';
// 0.2.50: 糖糖的草莓餐厅 (原包 scene.js 离线量化成 models/strawberry-cafe.bin; 不接原查看器的按钮 / 拖拽 / 灯池)
import { buildStrawberryCafe, loadStrawberryCafeData } from './strawberry-cafe.js?v=1';

const VERSION = '0.2.50';
const PACK_URL = '../room-sandbox/room/assets/room-v2/config/character-pack.json';
const ROOM_BASE = '../room-sandbox/';

// ---------------------------------------------------------------- 常量

const TOWN_RADIUS = 32;      // 布景散布半径 (2026-12-28 收小: 一圈房子就够, 不用大公园) —— 0.2.25 起只管花草 / 棒棒糖撒在哪, 不再管走路
const WALK_RADIUS = 96;      // 0.2.25: 走路能到的半径 50 → 0.2.38: 96 (放开到整片绿草坪 + 北边融进来的游乐场: 公园占 z −85..−25, 最远角半径 ~94; 草地圆铺到 104)
/**
 * 0.2.44 (2027-01-02): 游乐场 (cloudtop-park 融入, 位置 / 缩放见 parks/cloudtop-park.js 的 CLOUDTOP_LAYOUT) ——
 *   9 件设施整体落在小镇北边长城围墙里 (世界 x −32.5..25.2, z −83.6..−28.7), 全部贴地 y=0 (云岛不要了), 不旋转不改坐标;
 *   PARK_RECT = 园区占的世界矩形 (跟长城围墙内沿一致): 小镇随机花草 / 远山要让开, 走路路由也靠它判「在不在园里」。
 */
const PARK_RECT = { x0: -40.2, x1: 40.2, z0: -85.2, z1: -25.2 };
function inParkRect(x, z) { return x > PARK_RECT.x0 && x < PARK_RECT.x1 && z > PARK_RECT.z0 && z < PARK_RECT.z1; }
/** 公园模块实例 (buildCloudtopPark() 的返回); start() 里 buildPark() 之后才有 */
let park = null;
/** 0.2.49: 棉花糖小屋模块实例 (buildPlace 里 style==='cotton' 时建; 建好之前 null) */
let cotton = null;
/** 0.2.50: 草莓餐厅模块实例 (buildPlace 里 style==='cafe' 时建; 建好之前 null) + start() 里先拉下来的量化网格 ArrayBuffer */
let cafe = null;
let cafeData = null;
const WALK_SPEED = 5.0;      // 米/秒
const CHAR_HEIGHT = 2.4;     // 角色牌子的世界高度 (画布 192x304) —— 0.2.5: 1.9→2.4 (用户「人物贴图再放大一点」)
const CANVAS_W = 192, CANVAS_H = 304, ANCHOR_X = 96, ANCHOR_Y = 296;
/**
 * 出生点【就在奶油路正中】(用户 2026-12-28: 「一点开人物就要站在参考图的路面上, 不是绿地」)。
 * 路从 z=38 一直铺到广场, 所以镜头低头看到的是奶油路 + 奶油花边, 不是草。
 */
const SPAWN = { x: 0, z: 25 };
const PLAZA_R = 6.2;
const ROAD_W = 3.4;

/** 三个角色进镇子时站哪儿: 女娃站路正中, 男娃站前面一点的路面, 猫在路边 (都不跟班) */
const ACTOR_STARTS = [
  { role: 'owner', x: SPAWN.x, z: SPAWN.z },
  { role: 'companion', x: 1.1, z: 21 },
  { role: 'pet', x: -1.15, z: 22.4 },
];

/**
 * 沿路一条街: 5 间小房子左右错落, 路尽头是粉色蘑菇城堡 (游乐场)。
 *   · 房子【不用写死朝向】—— 门一律朝路 (x 方向), 再按 p.rot 歪一点点, 所以不像列队
 *   · x 不全是同一个数 (6.6 / 7.0 / 7.4 / 7.2 / 8.0), z 也不等距 → 错落
 *   · style: mushroom 红橙蘑菇顶 / cake 巧克力淋面蛋糕房 / tower 奶油尖顶塔 /
 *            cupcake 纸杯蛋糕房 / candy 粉蘑菇糖果屋 / candytree 糖果树屋(双色螺旋拐杖糖树干+满树冠棉花糖/糖球+滑梯)
 *   · scale: 房子整体缩放 (小房子才像参考图里那种; 也决定障碍圈 / 门口位置)
 *   · ready=false 的只走到门口给提示, 不跳
 *
 * ⚠️ 手机竖屏水平视野约 38° (fov 74): 从出生点镜头 (0, ~41.6) 看, 这 5 间 + 城堡的方位角
 *    都在 ±17° 内、互不遮挡 (2026-12-28 算过; 再往两边挪就被切出画面了)。
 */
const PLACES = [
  // doorZ (2026-12-28): 门在房子本地坐标里的 z (跟 buildMushroomHouse/buildTowerHouse 里 addDoor 的 z 一致)
  //   —— 写了 doorZ 的才有「房门点击热点」(点门直接跳沙盒), 目前只有开了张的占卜屋 / 旅行社。
  // 0.2.28 用户「每次走到烘焙坊、旅行社和前面糖果屋那一坨就卡住…明明点的是地面, 总被算成点烘焙坊 / 旁边那间房;
  //   把这些房子退后一点, 占卜屋和旅行社一起往游乐场那个方向挪一点, 给家的出门小路留点开阔空间, 房屋之间都留一点距离」:
  //   · 5 间店铺统一从路边【后退】0.4~1.4 米 (|x| 变大); 门口奶油垫 / 近景机位 / 障碍圈 / 热区都按 p.x/z 自动跟随, 不用另改;
  //   · 占卜屋 (-6.6, 12.6) → (-7.7, 10.4): 往游乐场 (北, −z) 2.2 米 + 后退 1.1 米 —— 蘑菇顶从「压到石板路北沿 0.35 米」
  //     变成离路边留 1.85 米草地, 门口立牌也退到路外 2.3 米;
  //   · 旅行社 (-7.6, 5.4) → (-9.0, 2.2): 往游乐场方向 3.2 米 + 后退 1.4 米, 广场西侧让出来 (塔顶离广场圆边 0.23 米);
  //   · 糖果屋 (-8.0, -3.8) → (-8.4, -6.0): 后退 0.4 + 往北 2.2 米 (离城堡围墙还有 1.5 米), 跟旅行社之间空出 2.2 米草地 (原来 0.5 米);
  //   · 烘焙坊 (7.1, 9.4) → (7.9, 9.4)、冒险馆 (7.4, 1.4) → (8.4, 1.4): 各后退 0.8 / 1.0 米。
  //   · 屋顶之间: 占卜屋↔旅行社 2.1 米, 旅行社↔糖果屋 2.2 米, 烘焙坊↔冒险馆 3.4 米 (原来 1.0 / 0.5 / 3.3);
  { id: 'tarot', kind: 'house', style: 'mushroom', name: '占卜屋',
    x: -7.7, z: 10.4, rot: 0.10, scale: 0.84, target: 'tarot', ready: true, doorZ: 2.55 },
  { id: 'bakery', kind: 'house', style: 'cake', name: '烘焙坊',
    x: 7.9, z: 9.4, rot: -0.12, scale: 0.82, target: 'bakery', ready: false,
    closedText: '烘焙坊还没开张 —— 以后再来买蛋糕' },
  { id: 'travel', kind: 'house', style: 'tower', name: '旅行社',
    x: -9.0, z: 2.2, rot: -0.08, scale: 0.78, target: 'cove', ready: true, doorZ: 2.35 },
  { id: 'adventure', kind: 'house', style: 'cupcake', name: '冒险馆',
    x: 8.4, z: 1.4, rot: 0.12, scale: 0.84, target: 'adventure', ready: false,
    closedText: '冒险馆还没开张 —— 以后这里会开剧本杀 / 视觉小说' },
  // 0.2.49 (用户 2027-01-02): 游乐场门口这间粉色蘑菇糖果屋 (buildCandyHouse) 删了, 换成 cotton-cottage 的「棉花糖小屋」
  //   (草地岛 + 花草 + 双圆塔屋; 原版的彩虹湖 / 瀑布 / 天上云海不要)。id 仍是 'candy' (宿主 room-host.js 的地点表 / 词表按 id 对账),
  //   style 'cotton' → buildPlace 走 buildCottonPlace (见下); 坐标 / 朝向 / 缩放不动; ready:true = 可以走进去 (没有门热点, 不会弹面板)。
  { id: 'candy', kind: 'house', style: 'cotton', name: '棉花糖小屋',
    x: -8.4, z: -6.0, rot: 0.06, scale: 0.78, target: 'candy', ready: true },
  // 糖果树屋 (2026-12-29, 用户给的参考图): 小路左边、占卜屋(第一间蘑菇房)前面那块草地后面。
  //   rot 不是「歪一点点」而是 -0.62: 门朝小路和花园出口(Spawn)那一侧, 从花园出来第一眼就能看到门脸和滑梯。
  //   0.2.14 用户「离旁边的蘑菇小屋再拉开一点距离」: (-8.6, 19.0) → (-8.8, 21.4) —— 离占卜屋 (-6.6, 12.6) 中心 6.7 → 9.1 米。
  //   0.2.27 用户「新家门口直通主路的小路很难顺利走出来, 路口挤着树屋和占卜屋; 把树屋往远离游乐场那个方向挪开一点」:
  //     (-8.8, 21.4) → (-9.4, 25.0) (南移 3.6m, 远离游乐场 / 北边那排店) —— 树冠 (CAN_R 3.9 × 0.78 ≈ 3.1) 离石板路边约 1.2 → 4.8 米,
  //     点击热区 (clickR 5.2 × 0.78) 离石板路边约 0.2 → 3.8 米, 离占卜屋 9.1 → 12.7 米; 离 Spawn (0, 25) 仍约 6.7 米。
  //     滑梯 / 邮箱障碍 (CANDYTREE_OBSTACLES) 是本地坐标, 跟着房子自动走, 不用改。
  { id: 'candytree', kind: 'house', style: 'candytree', name: '糖果屋',
    x: -9.4, z: 25.0, rot: -0.62, scale: 0.78, target: 'candytree', ready: false,
    closedText: '糖果屋还在布置 —— 以后再来' },
  // 0.2.50 (用户 2027-01-02): 糖糖的草莓餐厅 —— 放到糖果屋 (棉花糖树屋, candytree -9.4, 25.0) 街对面的空草地上 (主路东侧 +x):
  //   (9.6, 25.0) 跟糖果屋隔路正对; style 'cafe' → buildPlace 走 buildCafePlace (不弹面板 / 不跳沙盒, ready:true = 能走进去, 没有门热点);
  //   模型花园半径 5.57×0.78≈4.34 → 靠路一侧草坪边在 x≈5.26, 离路沿 (x=1.7) 还有 3.5 米草地。
  { id: 'cafe', kind: 'house', style: 'cafe', name: '草莓餐厅',
    x: 9.6, z: 25.0, rot: 0.06, scale: 0.78, target: 'cafe', ready: true },
  // 0.2.37 (2026-12-31): 游乐场开张 —— 点拱门 (或点城堡, 女娃走到门口) → 宿主弹「选一版」→ 进 Astra 游乐园。
  //   (0.2.44: 游乐园已融进小镇同一场景, 不再弹面板 —— 点拱门/城堡门头只是穿门洞走过去, 见 passParkGate)
  //   · ready: true → 才有拱门点击热点 + 到门口会发 mushroom:open;
  //   · 城堡没有 addDoor (不写 doorZ), 改由 gate: [本地 x, y, z] + gateSize: [宽, 高, 厚] 摆同一个门热点:
  //     0.2.39 拱门加宽: 柱 x=±5.263 / z=R=6.5 / 拱顶 y≈8.1 → 热点中心 (0, 4.0, 6.5), 宽 9.9 × 高 7.8 (整扇大门都能点)。
  //     0.2.41: 门头挪到园门线 —— 世界 (x -3, z -33.675), 局部 R=6.5 × 0.95 正好压在公园南围栏线 z=-27.5 上 (一进拱门就踩公园草皮)。
  { id: 'playground', kind: 'castle', name: '游乐场',
    x: -3, z: -33.675, rot: 0, scale: 0.95, target: 'playground', ready: true,
    gate: [0, 4.0, 6.5], gateSize: [9.9, 7.8, 1.0] },
  // 0.2.44 (2027-01-02): cloudtop-park 游乐场 (设施落到地上, 不要云岛) 融进小镇同一场景 —— 园里的 9 件设施各登记成一个「地方」。
  //   · 它们不是房子 (没有墙 / 门 / 近景机位): start() 的 PLACES 循环看到 park:true 就只登记成「地方」, 不调 buildPlace;
  //   · x/z = 设施中心的世界坐标 (cloudtopToWorld: 本地 × 0.8 + (0.6, -51.8)); ax/az = 设施旁边站定的落脚点 (世界坐标, 障碍圈外) ——
  //     猫 / 男娃被叫来「去某设施」就走到这儿;
  //   · id 必须跟 room-host.js 的 TOWN_PLACES_STATIC / COMPANION_TOWN_WORDS 对得上 (probe_town_bring P4 会按 id 对账)。
  // 0.2.47: 云岛回来了 —— x/z = 设施中心的世界坐标, ax/az = 原版 main.js moveToEntry 的「设施旁边站定点」(在各自岛顶, 世界坐标);
  //   站高不一样 (岛 0 = 0 / 岛 1,2,6 = 2.63 / 岛 3,5 = 5.84 / 岛 4 = 6.86), 小人沿云梯自己走上去 (高度见 cloudtop-park.js groundYWorld)。
  { id: 'wheel', kind: 'ride', name: '星愿摩天轮', x: -17.6, z: -69.14, ready: true, target: 'wheel', park: true, ax: -16.29, az: -63.83 },
  { id: 'carousel', kind: 'ride', name: '玫瑰旋转木马', x: -13.22, z: -54.91, ready: true, target: 'carousel', park: true, ax: -10.18, az: -49.98 },
  { id: 'coaster', kind: 'ride', name: '穿云过山车', x: -4.09, z: -54.91, ready: true, target: 'coaster', park: true, ax: -2.54, az: -52.69 },
  { id: 'cups', kind: 'ride', name: '午后旋转茶杯', x: -10.81, z: -38.33, ready: true, target: 'cups', park: true, ax: -6.24, az: -34.84 },
  { id: 'chairs', kind: 'ride', name: '彩虹飞椅', x: 1.38, z: -43.66, ready: true, target: 'chairs', park: true, ax: -2.34, az: -40.15 },
  { id: 'ship', kind: 'ride', name: '天鹅海盗船', x: 13.79, z: -53.37, ready: true, target: 'ship', park: true, ax: 10.33, az: -49.25 },
  { id: 'tower', kind: 'ride', name: '星星跳楼机', x: 18.17, z: -66.07, ready: true, target: 'tower', park: true, ax: 17.35, az: -62.59 },
  { id: 'lake', kind: 'ride', name: '天鹅湖', x: 7.07, z: -35.92, ready: true, target: 'lake', park: true, ax: 0.94, az: -35.55 },
  { id: 'castle', kind: 'ride', name: '云顶城堡', x: 1.38, z: -69.87, ready: true, target: 'castle', park: true, ax: 1.38, az: -63.61 },
];

/** 奶油路 (折线)。第一段: 拱门 → 广场, 一直铺到 z=46 (镜头跟着人往回退也在路上) */
const ROADS = [
  // ⚠️ 第一段别停在 6.6: 广场圆只到 6.2, 中间会露一条绿草缝 (截图能看到) → 往广场里压 0.8 米
  [[0, 46], [0, 5.4]],
  [[0, -6.2], [0, -8.8]],
];

// ---------------------------------------------------------------- 小工具

let seed = 20261227;
function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }

const matCache = new Map();
function mat(color, opts = {}) {
  const rough = opts.roughness ?? 0.78, metal = opts.metalness ?? 0;
  // 0.2.18: glow = 夜里会亮灯的窗面 (进 bakedMats.glow 那个桶); 写进 key, 免得跟同色不亮的材质混用
  const key = color + '|' + rough + '|' + metal + (opts.glow ? '|glow' : '');
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    if (opts.glow) m.userData.glow = true;
    matCache.set(key, m);
  }
  return matCache.get(key);
}

function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

const GOLD = () => mat(0xf2c14e, { metalness: 0.6, roughness: 0.3 });

/** 门朝哪儿: 房子一律朝路 (x 方向), 城堡门朝南 (对着路和入口) */
function faceDir(p) {
  if (p.kind === 'castle') return { x: 0, z: 1 };
  return { x: p.x < 0 ? 1 : -1, z: 0 };
}

// ---------------------------------------------------------------- 烘焙 (合并网格)

/** 所有静态布景先挂这儿, 最后合并成 3 个带顶点色的网格 (哑光 / 亮面 / 金属) */
const bakeRoot = new THREE.Group();
scene_addLater();

function scene_addLater() { /* 占位: scene 在下面创建, bakeRoot 在创建后挂上 */ }

function bucketOf(material) {
  if (material.userData && material.userData.glow) return 'glow';   // 0.2.18: 窗面
  if (material.metalness > 0.3) return 'gold';
  if (material.roughness < 0.5) return 'gloss';
  return 'matte';
}

/** 0.2.28: 往上找所属房子 (buildPlace 给每间房的 group 打了 userData.placeId) */
function ancestorPlaceId(o) {
  for (let q = o; q; q = q.parent) if (q.userData && q.userData.placeId) return q.userData.placeId;
  return null;
}

function collectItems(root) {
  root.updateMatrixWorld(true);
  const items = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.noBake) return;
    items.push({
      geo: o.geometry, color: o.material.color, matrix: o.matrixWorld.clone(),
      bucket: bucketOf(o.material), placeId: ancestorPlaceId(o),     // 0.2.28: 这块面属于哪间房 (点房子按真几何命中用)
    });
  });
  return items;
}

function mergeGeos(items) {
  let vCount = 0, iCount = 0;
  for (const it of items) {
    vCount += it.geo.attributes.position.count;
    iCount += it.geo.index ? it.geo.index.count : it.geo.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let vo = 0, io = 0;
  const placeRanges = [];      // 0.2.28: [顶点起, 顶点止, placeId] —— 顶点按 items 顺序连续排, 天然有序, 命中时二分
  for (const it of items) {
    const vStart = vo;
    const g = it.geo, p = g.attributes.position, n = g.attributes.normal;
    nm.getNormalMatrix(it.matrix);
    c.set(it.color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(it.matrix);
      pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
      col[(vo + i) * 3] = c.r; col[(vo + i) * 3 + 1] = c.g; col[(vo + i) * 3 + 2] = c.b;
    }
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      io += src.length;
    } else {
      for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
      io += p.count;
    }
    vo += p.count;
    if (it.placeId) placeRanges.push([vStart, vo, it.placeId]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.userData.placeRanges = placeRanges;
  return out;
}

const bakedMats = {
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
  gold: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.65 }),
  // 0.2.18: 「窗面」桶 —— 房子 / 糖果树屋 / 小阁楼的玻璃都在这里。白天 emissiveIntensity≈0, 入夜拉到 1 左右 → 窗户亮灯
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, emissive: 0xffc45c, emissiveIntensity: 0 }),
};
/** 烘出来的静态布景 (房子 / 城堡 / 喷泉) —— 门热点判遮挡用 (findDoorHit) */
const bakedMeshes = [];
/** 0.2.28: 不烘焙的实物网格 (招牌字面 / 新家贴图墙 …) —— 点选时跟 bakedMeshes 一起算「看得见的东西」 */
const solidExtras = [];

function bakeAll() {
  const items = collectItems(bakeRoot);
  const keep = [];
  bakeRoot.traverse((o) => { if (o.isMesh && o.userData.noBake) keep.push(o); });
  for (const key of ['matte', 'gloss', 'gold', 'glow']) {
    const list = items.filter((it) => it.bucket === key);
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeos(list), bakedMats[key]);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    bakedMeshes.push(m);
  }
  // 0.2.28: 不烘焙的实物 (招牌字面 / 新家贴图墙 / 糖果树屋贴图件) 也记下所属房子 → 点中它们同样算点房子
  for (const o of keep) {
    const pid = ancestorPlaceId(o);
    if (pid) { o.userData.pickPlace = pid; solidExtras.push(o); }
    scene.attach(o);                         // 招牌面 (带贴图) 保持原来的世界位置
  }
  scene.remove(bakeRoot);
}

/** 小道具模板: 建一个 group → 合成一个带顶点色的几何体 (之后用 InstancedMesh 摆) */
const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
function templateGeo(build) {
  const g = new THREE.Group();
  build(g);
  return mergeGeos(collectItems(g));
}

const propBatches = new Map();
function addProp(geo, x, z, s = 1, rot = 0, y = 0) {
  if (!propBatches.has(geo)) propBatches.set(geo, []);
  propBatches.get(geo).push({ x, y, z, s, rot });
}
function flushProps() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [geo, list] of propBatches) {
    const im = new THREE.InstancedMesh(geo, propMat, list.length);
    list.forEach((p, i) => {
      e.set(0, p.rot, 0); q.setFromEuler(e);
      v.set(p.x, p.y, p.z); sc.set(p.s, p.s, p.s);
      m4.compose(v, q, sc);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
  }
}

// ---------------------------------------------------------------- 贴图 (全部现画, 不需要素材文件)

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return t;
}

/** 在可平铺的画布上画东西: 靠近边界的会绕回去画一遍, 接缝就看不见了 */
function wrapDraw(g, W, H, x, y, r, fn) {
  for (const ox of [-W, 0, W]) {
    for (const oy of [-H, 0, H]) {
      const px = x + ox, py = y + oy;
      if (px < -r || px > W + r || py < -r || py > H + r) continue;
      fn(px, py);
    }
  }
}

function makeGrassTexture() {
  return canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = '#7ccb63';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 60;
      const dark = rnd() < 0.5;
      wrapDraw(g, W, H, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, dark ? 'rgba(86,170,70,0.30)' : 'rgba(160,230,120,0.28)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
    const greens = ['#63b34e', '#8fdc78', '#55a844', '#a6e88c', '#74c45c'];
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * W, y = rnd() * H, len = 5 + rnd() * 9;
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.3;
      g.strokeStyle = greens[Math.floor(rnd() * greens.length)];
      g.globalAlpha = 0.35 + rnd() * 0.4;
      g.lineWidth = 1.2 + rnd() * 1.4;
      wrapDraw(g, W, H, x, y, 14, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
    const dots = ['#ffffff', '#fff3a8', '#ffc2d6'];
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W, y = rnd() * H, r = 1.6 + rnd() * 1.6;
      g.fillStyle = dots[i % dots.length];
      wrapDraw(g, W, H, x, y, 6, (px, py) => {
        g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
      });
    }
  }, { repeat: [35, 35] });      // 0.2.25: 草地圆 100 → 116 米, repeat 30 → 35 (草纹大小不变)
}

function makeCreamTexture() {
  // ⚠️ 2026-12-28 两轮: 第一版深斑块 → 像泥地; 第二版浅斑块 + 抹痕 → 截图还是看到
  //   一块块发灰的云。奶油路就别画大斑块了 —— 底色干净, 只留很淡的细抹痕。
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#fcefd9';
    g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = rnd() * H, len = 20 + rnd() * 34;
      g.strokeStyle = i % 2 ? 'rgba(255,255,255,0.40)' : 'rgba(246,228,198,0.38)';
      g.lineWidth = 1.5 + rnd() * 2;
      wrapDraw(g, W, H, x, y, 64, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.quadraticCurveTo(px + len * 0.5, py + (rnd() - 0.5) * 9, px + len, py + (rnd() - 0.5) * 6);
        g.stroke();
      });
    }
  }, { repeat: [1, 1] });
}

/** 巧克力帘子上往下淌的条纹 (offset.y 每帧加一点 = 往下流) */
function makeFlowTexture() {
  return canvasTex(64, 256, (g, W, H) => {
    g.fillStyle = '#6b3a22';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W, w = 2 + rnd() * 6;
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,220,180,0.34)' : 'rgba(40,18,8,0.38)';
      wrapDraw(g, W, H, x, H / 2, H, (px) => { g.fillRect(px, 0, w, H); });
    }
  }, { repeat: [3, 1] });
}

function makeSwirlTexture() {
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = '#5f3320';
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2, H / 2);
    for (let i = 0; i < 7; i++) {
      g.rotate((Math.PI * 2) / 7);
      g.strokeStyle = i % 2 ? 'rgba(255,214,170,0.36)' : 'rgba(30,12,5,0.32)';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(18, 0, 40 + i * 11, 0, Math.PI * 1.2);
      g.stroke();
    }
    g.restore();
  });
}

/** 扇贝边的牌子轮廓 (3D 牌身和贴图用同一套点, 所以完全对得上) */
function scallopPoints(a, b, n = 120, waves = 16, amp = 0.08) {
  const raw = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    raw.push([
      a * Math.sign(c) * Math.pow(Math.abs(c), 0.5),
      b * Math.sign(s) * Math.pow(Math.abs(s), 0.5),
      amp * Math.abs(Math.sin(waves * t * 0.5)),
    ]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = raw[i], q = raw[(i + 1) % n], o = raw[(i - 1 + n) % n];
    const tx = q[0] - o[0], ty = q[1] - o[1];
    const l = Math.hypot(tx, ty) || 1;
    out.push([p[0] + (ty / l) * p[2], p[1] - (tx / l) * p[2]]);
  }
  return out;
}

const PLAQUE_STYLES = {
  pink: { bg: '#fff6e6', bg2: '#ffe3ec', border: '#ff8fb1', accent: '#e8a23c', ink: '#7a3550', body: 0xffe3ec },
  caramel: { bg: '#fff6e6', bg2: '#fbe3bd', border: '#d98a3c', accent: '#b9692a', ink: '#5a2e1a', body: 0xfbe3bd },
  choco: { bg: '#fff6e6', bg2: '#f3dcc6', border: '#5a2e1a', accent: '#c9563c', ink: '#5a2e1a', body: 0xf3dcc6 },
  rose: { bg: '#fff6e6', bg2: '#ffe9f1', border: '#e0607f', accent: '#f2c14e', ink: '#8a2f4a', body: 0xffe9f1 },
};

function curl(g, x, y, s, dir, color) {
  g.save();
  g.translate(x, y);
  g.scale(dir * s, s);
  g.strokeStyle = color; g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(14, -22, 40, -20, 40, -2);
  g.bezierCurveTo(40, 10, 26, 12, 24, 2);
  g.stroke();
  g.beginPath(); g.arc(19, 0, 3.4, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  g.restore();
}

function diamond(g, x, y, r, color) {
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r * 0.7, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.7, y);
  g.closePath();
  g.fillStyle = color; g.fill();
}

/** 雕花牌面: 扇贝边 + 双层描边 + 左右卷草 + 上下菱形 + 四角金钉 */
function makePlaqueTexture(text, style, w, h) {
  const W = 512, H = Math.round((512 * h) / w);
  const amp = 0.035 * W;
  return canvasTex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    const trace = (pts) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(W / 2 + x, H / 2 - y) : g.moveTo(W / 2 + x, H / 2 - y)));
      g.closePath();
    };
    const outer = scallopPoints(W / 2, H / 2, 120, 16, amp);
    trace(outer);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, style.bg); gr.addColorStop(1, style.bg2);
    g.fillStyle = gr; g.fill();
    g.lineWidth = 9; g.strokeStyle = style.border; g.stroke();
    const inner = scallopPoints(W / 2 - 26, H / 2 - 26, 120, 16, amp * 0.55);
    trace(inner);
    g.lineWidth = 3.5; g.strokeStyle = style.accent; g.stroke();
    // 雕花
    const cy = H / 2;
    curl(g, 62, cy + 4, 1.25, 1, style.accent);
    curl(g, W - 62, cy + 4, 1.25, -1, style.accent);
    curl(g, 96, cy + 34, 0.8, 1, style.border);
    curl(g, W - 96, cy + 34, 0.8, -1, style.border);
    for (const dx of [-58, 0, 58]) {
      diamond(g, W / 2 + dx, 46, 9, style.accent);
      diamond(g, W / 2 + dx, H - 46, 9, style.accent);
    }
    // 文字
    let font = 92;
    g.font = `bold ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
    const tw = g.measureText(text).width;
    if (tw > W - 210) { font = Math.floor((font * (W - 210)) / tw); g.font = `bold ${font}px "PingFang SC","Microsoft YaHei",sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText(text, W / 2 + 2, cy + 5);
    g.fillStyle = style.ink;
    g.fillText(text, W / 2, cy + 2);
  });
}

/** 0.2.18: 雕花牌的正面是 MeshBasicMaterial (不吃灯光), 入夜统一压暗一点, 不然像自己发光 */
const plaqueFaceMats = [];

/** 一块雕花牌 (牌身是挤出来的扇贝形, 正面贴雕花贴图, 四角钉金珠) */
function addPlaque(parent, text, styleName, w = 2.5, h = 1.25) {
  const style = PLAQUE_STYLES[styleName] || PLAQUE_STYLES.pink;
  const g = new THREE.Group();
  const pts = scallopPoints(w / 2, h / 2, 120, 16, w * 0.035);
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const body = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false }), mat(style.body, { roughness: 0.7 }));
  body.position.z = -0.14;
  g.add(body);
  const faceMat = new THREE.MeshBasicMaterial({ map: makePlaqueTexture(text, style, w, h), transparent: true, alphaTest: 0.5 });
  plaqueFaceMats.push(faceMat);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
  face.position.z = 0.02;
  face.userData.noBake = true;
  g.add(face);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      g.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), GOLD(), sx * (w / 2 - 0.26), sy * (h / 2 - 0.24), 0.05));
    }
  }
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------- 场景

const canvas = document.getElementById('town');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const toastEl = document.getElementById('toast');
const hintEl = document.getElementById('hint');
const backBtn = document.getElementById('back');
const bubblesEl = document.getElementById('bubbles');
const chatForm = document.getElementById('chat');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const CHAT_PLACEHOLDER = '跟他说点什么…';

// 2026-12-28 降负 ③ (用户: 「手机上像素比上限 2 → 1.5 (省约 44% 像素)」):
//   手机 dpr 3 → 上限 2 时画布 780×1688; 上限 1.5 时 585×1266 → 像素量约少 44%。
//   桌面显示器 dpr 一般 ≤2, 卡到 1.5 会明显发糊 → 桌面保留 2。
//   判据: 主指针是「粗的」(触屏) 或者有触点; 无头探针是鼠标 → 走桌面那支 (2)。
// 0.2.29 (用户 2026-12-31 iPhone 11「频繁缩放旋转看小屋就闪退, 不频繁就只是卡顿」): 判据挪到 renderer 之前,
//   因为 MSAA 要在 new WebGLRenderer 的时候就定 (创建后再改没用)。
const TOUCH_ONLY = (() => {
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch (e) { /* noop */ }
  return (navigator.maxTouchPoints || 0) > 0;
})();
// 0.2.29: 手机关 MSAA。dpr 2.625 的物理像素下锯齿本来就不明显, 而 4x MSAA 在白屏/大面积填充上
//   要多占一整套多重采样缓冲 (带宽 + 显存), 是「缩放旋转时整屏重绘」最容易顶不住的一项。
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !TOUCH_ONLY, powerPreference: 'high-performance' });
const PIXEL_RATIO_CAP = TOUCH_ONLY ? 1.5 : 2;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_CAP));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc8ecff);
scene.fog = new THREE.Fog(0xc8ecff, 58, 135);
scene.add(bakeRoot);

const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 420);

const hemi = new THREE.HemisphereLight(0xfff8ee, 0xa8dc8c, 1.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe9c4, 2.3);
sun.position.set(22, 40, 26);
sun.castShadow = true;
// 0.2.25: 房子退到 x = -32、走路半径放到 50 → 阴影相机 ±32 → ±48 (不放大就会把新家切在阴影图外面, 影子没了);
//   mapSize 1024 → 2048: 原来 16 像素/米 → 现在 21 像素/米, 范围变大反而更细
// 0.2.29: 手机【只降贴图分辨率, 不缩范围】(相机 ±48 必须保留, 不然新家掉出阴影图);
//   2048² 深度图 + PCFSoft(9 次采样) 在手机上是每帧每像素的固定开销 → 手机降到 1024²
//   (10.7 像素/米, 隔着几米看阴影边缘略软, 白天几乎看不出来), 桌面仍 2048²。
sun.shadow.mapSize.set(TOUCH_ONLY ? 1024 : 2048, TOUCH_ONLY ? 1024 : 2048);
sun.shadow.camera.left = -48; sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48; sun.shadow.camera.bottom = -48;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 130;
sun.shadow.bias = -0.0006;
scene.add(sun);

/** 障碍圆 (x, z, r) —— 走路时不能穿进去 */
const obstacles = [];
/** 路的中线 [ax, az, bx, bz] —— 摆花 / 摆草时避开, 不然长到路中间 */
const pathSegs = [];
function distToPaths(x, z) {
  let best = Infinity;
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
/** 可点的门 / 房子 (射线检测用) */
const clickables = [];
const places = [];
/** 房门点击热点 (2026-12-28, 0.2.9): placeId → { x, y, z, yaw } (门热点世界坐标 + 门朝外的偏航角) */
const doorSpots = {};
/** 猫能去待着的地方 (草莓丛 / 纸杯蛋糕) —— 对应 2D 小屋里「猫能趴的家具」 */
const petSpots = [];

/**
 * 0.2.18: 昼夜 / 天气要调的几块材质 (buildGround / buildRoads 里填进来) —— 不新增几何, 只改颜色/亮度:
 *   ground 草地 / hills 远山 / clouds 云 / puffs 路边奶油花边
 *   (房子 / 喷泉 / 花 / 草全靠上面那两盏灯变色变暗, 不用逐块动)
 */
const skyRefs = { groundMat: null, hillMat: null, cloudsMat: null, puffsMat: null, roadMat: null, snowMat: null, snowCap: null };

function buildGround() {
  const groundMat = new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 0.95 });
  skyRefs.groundMat = groundMat;
  // 0.2.25: 草地圆跟着走路半径铺到 58 (50 + 8 米余量; 远山脚下在 51~61, 草地要盖进山脚里)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(WALK_RADIUS + 8, 96), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 远山 (实例化: 1 个 draw call)。
  // ⚠️ 2026-12-28 踩过: 之前摆半径 54、球半径 17~25 → 南边那座**钻到镜头前面**,
  //    把近处那段路整个盖住 (截图看到路面只剩一半, 还以为是贴图脏)。现在推到 80。
  const hills = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 12), mat(0x7cc46a, { roughness: 0.95 }), 12);
  const hm = new THREE.Matrix4(), hq = new THREE.Quaternion(), hv = new THREE.Vector3(), hs = new THREE.Vector3();
  const hc = new THREE.Color();
  const hillColors = [0x7cc46a, 0x6fb85f, 0x86cf78];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3;
    const r = 22 + rnd() * 9;
    hv.set(Math.cos(a) * 80, -6, Math.sin(a) * 80);
    hs.set(r, r * 0.55, r);
    // 0.2.38: 北边的远山原先落在公园里面 → 沿各自方向往外推, 直到山脚 (半径 r, 再留 2m) 让开公园矩形
    for (let push = 0; push < 40
      && hv.x + r + 2 > PARK_RECT.x0 && hv.x - r - 2 < PARK_RECT.x1
      && hv.z + r + 2 > PARK_RECT.z0 && hv.z - r - 2 < PARK_RECT.z1; push++) {
      hv.x *= 1.05; hv.z *= 1.05;
    }
    hm.compose(hv, hq, hs);
    hills.setMatrixAt(i, hm);
    hills.setColorAt(i, hc.setHex(hillColors[i % 3]));
  }
  hills.instanceMatrix.needsUpdate = true;
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  scene.add(hills);
  skyRefs.hillMat = hills.material;

  // 云 (实例化)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25,
  });
  skyRefs.cloudsMat = cloudMat;
  const puffsPerCloud = 4, cloudCount = 9;
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), cloudMat, puffsPerCloud * cloudCount);
  const cm = new THREE.Matrix4(), cv = new THREE.Vector3(), cs = new THREE.Vector3();
  let ci = 0;
  for (let i = 0; i < cloudCount; i++) {
    const a = rnd() * Math.PI * 2;
    const cx = Math.cos(a) * (36 + rnd() * 26), cy = 22 + rnd() * 10, cz = Math.sin(a) * (36 + rnd() * 26);
    for (let k = 0; k < puffsPerCloud; k++) {
      const s = 1.7 + rnd() * 1.5;
      cv.set(cx + (k - puffsPerCloud / 2) * 2.3, cy + rnd() * 0.9, cz + rnd() * 1.3);
      cs.set(s, s * 0.78, s);
      cm.compose(cv, hq, cs);
      clouds.setMatrixAt(ci++, cm);
    }
  }
  clouds.instanceMatrix.needsUpdate = true;
  scene.add(clouds);

  // 0.2.18: 积雪层 —— 盖在草地上的一层雪 (透明叠上去, 雪下大了 opacity→0.93 把草地铺白; 雪停后慢慢化掉)。
  //   高度 0.02: 在草地 (0) 之上、路 (0.05+) 之下 → 路 / 广场 / 奶油花边 / 草莓 都还在雪上面, 不会整个被盖没。
  const snowMat = new THREE.MeshStandardMaterial({
    map: makeSnowTexture(), roughness: 1, transparent: true, opacity: 0, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const snowCap = new THREE.Mesh(new THREE.CircleGeometry(WALK_RADIUS + 6, 96), snowMat);
  snowCap.rotation.x = -Math.PI / 2;
  snowCap.position.y = 0.02;
  snowCap.receiveShadow = true;
  snowCap.visible = false;
  scene.add(snowCap);
  skyRefs.snowMat = snowMat;
  skyRefs.snowCap = snowCap;

  // 雪地贴图: 跟草地同一套「画斑块」的思路, 换成白雪 + 淡蓝阴影 + 亮白高光
  function makeSnowTexture() {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#eef3fb'; g.fillRect(0, 0, S, S);
    let seed = 20261230;
    const r = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let i = 0; i < 260; i++) {           // 淡蓝阴影斑 (雪面的起伏)
      const x = r() * S, y = r() * S, rad = 8 + r() * 26;
      g.fillStyle = 'rgba(176,198,232,' + (0.10 + r() * 0.16).toFixed(3) + ')';
      g.beginPath(); g.ellipse(x, y, rad, rad * (0.4 + r() * 0.4), r() * 3.14, 0, 6.283); g.fill();
    }
    for (let i = 0; i < 420; i++) {           // 亮白高光点
      const x = r() * S, y = r() * S, rad = 1.5 + r() * 5;
      g.fillStyle = 'rgba(255,255,255,' + (0.35 + r() * 0.45).toFixed(3) + ')';
      g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
}

function buildRoads() {
  const roadMat = new THREE.MeshStandardMaterial({
    map: makeCreamTexture(), roughness: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  skyRefs.roadMat = roadMat;      // 0.2.18: 下雪时路也往雪色靠一点 (路还是在雪上面, 不会整个消失)
  pathSegs.length = 0;
  let k = 0;
  for (const poly of ROADS) {
    for (let i = 0; i < poly.length - 1; i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[i + 1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      pathSegs.push([ax, az, bx, bz]);
      const geo = new THREE.PlaneGeometry(ROAD_W, len + 0.6);
      const uv = geo.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setY(j, (uv.getY(j) * (len + 0.6)) / ROAD_W);
      geo.rotateX(-Math.PI / 2);
      const road = new THREE.Mesh(geo, roadMat);
      road.position.set((ax + bx) / 2, 0.05 + k * 0.004, (az + bz) / 2);
      road.rotation.y = Math.atan2(dx, dz);
      road.receiveShadow = true;
      scene.add(road);
      k++;
    }
  }

  // 广场
  const plazaGeo = new THREE.CircleGeometry(PLAZA_R, 56);
  const puv = plazaGeo.attributes.uv;
  for (let j = 0; j < puv.count; j++) puv.setXY(j, puv.getX(j) * 5, puv.getY(j) * 5);
  plazaGeo.rotateX(-Math.PI / 2);
  const plaza = new THREE.Mesh(plazaGeo, roadMat);
  plaza.position.y = 0.09;
  plaza.receiveShadow = true;
  scene.add(plaza);

  // 路两侧的奶油花边 (参考图那种挤出来的一条奶油花) —— 挨得密一点, 大小交替像挤花
  const puffSpots = [];
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    const steps = Math.max(2, Math.round(len / 0.62));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = ax + dx * t, cz = az + dz * t;
      if (Math.hypot(cx, cz) < PLAZA_R - 0.2) continue;
      for (const side of [-1, 1]) {
        const s = 0.82 + (i % 2) * 0.26 + rnd() * 0.1;
        const px = cx + nx * (ROAD_W / 2 + 0.13) * side, pz = cz + nz * (ROAD_W / 2 + 0.13) * side;
        if (!inHomeClear(px, pz)) puffSpots.push([px, 0.21, pz, s]);      // 0.2.20: 新家入口那段不让奶油花边挡石板路
      }
    }
  }
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    const x = Math.cos(a) * (PLAZA_R + 0.13), z = Math.sin(a) * (PLAZA_R + 0.13);
    if (distToPaths(x, z) < ROAD_W / 2 + 0.4) continue;
    puffSpots.push([x, 0.23, z, 0.86 + (i % 2) * 0.24 + rnd() * 0.1]);
  }
  const puffs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.34, 10, 8), mat(0xfffdf8, { roughness: 0.85 }), puffSpots.length);
  const m4 = new THREE.Matrix4();
  puffSpots.forEach(([x, y, z, s], i) => {
    m4.makeScale(s, s * 0.8, s);
    m4.setPosition(x, y, z);
    puffs.setMatrixAt(i, m4);
  });
  puffs.instanceMatrix.needsUpdate = true;
  puffs.receiveShadow = true;
  scene.add(puffs);
  skyRefs.puffsMat = puffs.material;
}

// ---------------------------------------------------------------- 房子零件

function addDoor(g, z, opts = {}) {
  const w = opts.w ?? 1.75, h = opts.h ?? 2.45;
  const frameMat = mat(opts.frame ?? 0xf0dcc0);
  const leafMat = mat(opts.leaf ?? 0x7a4a2a, { roughness: 0.6 });
  g.add(mesh(new THREE.BoxGeometry(w, h, 0.5), frameMat, 0, h / 2, z - 0.12));
  const ft = mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.5, 20), frameMat, 0, h, z - 0.12);
  ft.rotation.x = Math.PI / 2;
  g.add(ft);
  g.add(mesh(new THREE.BoxGeometry(w - 0.5, h - 0.3, 0.3), leafMat, 0, (h - 0.3) / 2, z + 0.12));
  const dt = mesh(new THREE.CylinderGeometry((w - 0.5) / 2, (w - 0.5) / 2, 0.3, 20), leafMat, 0, h - 0.3, z + 0.12);
  dt.rotation.x = Math.PI / 2;
  g.add(dt);
  g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), GOLD(), (w - 0.5) / 2 - 0.22, 1.15, z + 0.3));
}

function addWindow(g, angle, y, wallR, r = 0.52) {
  const wg = new THREE.Group();
  const pane = mesh(new THREE.CylinderGeometry(r, r, 0.14, 20), mat(0xbfe6ff, { roughness: 0.2, glow: true }));
  pane.rotation.x = Math.PI / 2;
  wg.add(pane);
  wg.add(mesh(new THREE.TorusGeometry(r + 0.03, 0.08, 8, 24), mat(0xf0dcc0)));
  wg.position.set(Math.sin(angle) * wallR, y, Math.cos(angle) * wallR);
  wg.rotation.y = angle;
  g.add(wg);
}

function addDots(g, color, r, baseY, scaleY, count, dotR = 0.4) {
  const dotMat = mat(color, { roughness: 0.6 });
  const dotGeo = new THREE.SphereGeometry(dotR, 10, 8);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
    const el = 0.3 + (((i * 7) % 5) / 5) * 0.8;
    const d = mesh(dotGeo, dotMat,
      Math.cos(a) * Math.cos(el) * (r - 0.06), baseY + Math.sin(el) * (r - 0.06) * scaleY,
      Math.sin(a) * Math.cos(el) * (r - 0.06));
    g.add(d);
  }
}

/** 占卜屋: 红橙蘑菇顶 + 白点 + 侧面粉色尖顶小塔 */
function buildMushroomHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.75, 3.2, 32), cream, 0, 1.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.95, 3.05, 0.32, 32), mat(0xf1dfc4), 0, 0.16, 0));

  const cap = mesh(new THREE.SphereGeometry(3.8, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0xe8623a, { roughness: 0.5 }), 0, 3.15, 0);
  cap.scale.y = 0.82;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(3.75, 0.3, 10, 40), mat(0xf7e6cf), 0, 3.15, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 3.8, 3.15, 0.82, 16);

  // 侧面的小塔 (从蘑菇顶里钻出来)
  const tx = 2.7, tz = -0.5;
  g.add(mesh(new THREE.CylinderGeometry(0.85, 0.95, 4.6, 20), cream, tx, 2.3, tz));
  g.add(mesh(new THREE.ConeGeometry(1.28, 2.2, 20), mat(0xff9ebb, { roughness: 0.5 }), tx, 5.7, tz));
  g.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), GOLD(), tx, 6.9, tz));
  addWindow(g, 0.6, 2.4, 1.0, 0.32);

  addDoor(g, 2.55);
  addWindow(g, -0.98, 1.95, 2.48);
  addWindow(g, 0.98, 1.95, 2.48);

  // 烟囱
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 1.1, 14), cream, -1.7, 5.0, -0.9));
  g.add(mesh(new THREE.SphereGeometry(0.34, 12, 10), mat(0xf7e6cf), -1.7, 5.6, -0.9));

  // 招牌: 立在门左边的【立牌】(不在门头上)
  const post = new THREE.Group();
  post.add(mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.3, 12), mat(0xfffaf2), 0, 1.15, 0));
  post.add(mesh(new THREE.SphereGeometry(0.22, 12, 10), GOLD(), 0, 2.45, 0));
  const pl = addPlaque(post, '占卜屋', 'pink', 2.3, 1.12);
  pl.position.set(0, 1.5, 0.1);
  post.position.set(-2.9, 0, 3.5);
  post.rotation.y = 0.28;
  g.add(post);
}

/** 旅行社: 奶油塔楼 + 粉色圆锥尖顶 + 金球 */
function buildTowerHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(1.95, 2.45, 5.2, 32), cream, 0, 2.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.55, 2.65, 0.34, 32), mat(0xf1dfc4), 0, 0.17, 0));
  const belt = mesh(new THREE.TorusGeometry(2.2, 0.12, 8, 36), mat(0xf7e6cf), 0, 3.0, 0);
  belt.rotation.x = Math.PI / 2;
  g.add(belt);

  const roofRim = mesh(new THREE.TorusGeometry(2.55, 0.22, 10, 36), mat(0xf7e6cf), 0, 5.2, 0);
  roofRim.rotation.x = Math.PI / 2;
  g.add(roofRim);
  g.add(mesh(new THREE.ConeGeometry(2.75, 3.4, 32), mat(0xff9ebb, { roughness: 0.5 }), 0, 6.9, 0));
  g.add(mesh(new THREE.SphereGeometry(0.3, 14, 10), GOLD(), 0, 8.75, 0));

  // 侧边小塔
  const tx = -2.35, tz = -0.3;
  g.add(mesh(new THREE.CylinderGeometry(0.8, 0.9, 3.6, 20), cream, tx, 1.8, tz));
  g.add(mesh(new THREE.ConeGeometry(1.15, 1.9, 20), mat(0xff9ebb, { roughness: 0.5 }), tx, 4.55, tz));
  g.add(mesh(new THREE.SphereGeometry(0.17, 12, 10), GOLD(), tx, 5.6, tz));

  addDoor(g, 2.35);
  addWindow(g, -0.95, 2.0, 2.27, 0.48);
  addWindow(g, 0.95, 2.0, 2.27, 0.48);
  addWindow(g, -0.7, 4.0, 2.08, 0.42);
  addWindow(g, 0.7, 4.0, 2.08, 0.42);

  // 招牌: 挂在门【右边】的墙上 (跟着墙的弧度斜出去)
  const holder = new THREE.Group();
  holder.position.set(Math.sin(0.86) * 2.3, 2.35, Math.cos(0.86) * 2.3);
  holder.rotation.y = 0.86;
  const pl = addPlaque(holder, '旅行社', 'caramel', 2.1, 1.05);
  pl.position.set(0, 0, 0.12);
  g.add(holder);
}

/** 烘焙坊: 巧克力淋面【蛋糕房】(两层蛋糕胚 + 巧克力圆顶 + 奶油滴边 + 顶上一颗大草莓) */
function buildCakeHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const choco = mat(0x5a2e1a, { roughness: 0.35 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(2.85, 3.0, 1.5, 36), mat(0xf6d9a8), 0, 0.75, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.6, 2.72, 1.6, 36), cream, 0, 2.3, 0));
  const dome = mesh(new THREE.SphereGeometry(3.05, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), choco, 0, 3.05, 0);
  dome.scale.y = 0.85;
  g.add(dome);

  // 奶油滴边: 一圈往下淌的奶油
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const len = 0.45 + (((i * 7) % 5) / 5) * 0.75;
    const drip = mesh(new THREE.SphereGeometry(0.42, 12, 10), whip,
      Math.sin(a) * 3.0, 3.02 - len * 0.45, Math.cos(a) * 3.0);
    drip.scale.set(1, len * 1.5, 1);
    g.add(drip);
  }
  const rim = mesh(new THREE.TorusGeometry(3.0, 0.26, 10, 40), whip, 0, 3.08, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);

  // 顶上一圈奶油花 + 大草莓
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(mesh(new THREE.SphereGeometry(0.42, 12, 10), whip, Math.sin(a) * 1.5, 5.32, Math.cos(a) * 1.5));
  }
  // ⚠️ 必须挂在房子 g 上 (局部坐标) 并 noBake: 挂 scene 会跑到世界原点 (0,5.5,0) 悬在喷泉上空;
  //    而烘焙只认材质单色, 会把草莓的顶点色抹掉
  const top = new THREE.Mesh(strawberryGeo, propMat);
  top.position.set(0, 5.5, 0);
  top.scale.setScalar(2.4);
  top.userData.noBake = true;
  g.add(top);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    g.add(mesh(new THREE.SphereGeometry(0.11, 8, 6), GOLD(), Math.sin(a) * 2.3, 4.72, Math.cos(a) * 2.3));
  }

  addDoor(g, 2.78);
  addWindow(g, -0.95, 2.0, 2.62, 0.5);
  addWindow(g, 0.95, 2.0, 2.62, 0.5);

  // 招牌: 两根拐杖糖杆中间拉着的横幅牌 (在门右边, 斜着朝路)
  //   ⚠️ 房子改朝路 (本地 +z 朝路) 之后, 这里原来是 -0.5 → 正面被转到西北、背对道路,
  //      从路上只能看到一块空白的奶油色背板。+0.65 才是朝西南、对着走上路的人。
  const banner = new THREE.Group();
  for (const sx of [-1, 1]) {
    banner.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.5, 12), mat(0xfffaf2), sx * 1.42, 1.25, 0));
    for (let i = 0; i < 4; i++) {
      banner.add(mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.22, 12), mat(0xe8383f, { roughness: 0.45 }), sx * 1.42, 0.35 + i * 0.55, 0));
    }
    banner.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), GOLD(), sx * 1.42, 2.6, 0));
  }
  const pl = addPlaque(banner, '烘焙坊', 'choco', 2.4, 1.15);
  pl.position.set(0, 1.62, 0.14);
  banner.position.set(3.3, 0, 3.2);
  banner.rotation.y = 0.65;
  g.add(banner);
}

/** 冒险馆: 纸杯蛋糕房 (巧克力蛋糕杯 + 奶油墙 + 顶上三层奶油挤花 + 大草莓) */
function buildCupcakeHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const cup = mat(0x7a4a2a, { roughness: 0.55 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(2.5, 1.95, 1.7, 36), cup, 0, 0.85, 0));
  const lip = mesh(new THREE.TorusGeometry(2.48, 0.2, 10, 40), mat(0x5a2e1a, { roughness: 0.35 }), 0, 1.72, 0);
  lip.rotation.x = Math.PI / 2;
  g.add(lip);
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.42, 1.35, 36), cream, 0, 2.4, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), whip, Math.sin(a) * 2.1, 3.15, Math.cos(a) * 2.1));
  }
  const r1 = mesh(new THREE.SphereGeometry(2.35, 28, 16), whip, 0, 3.35, 0); r1.scale.y = 0.55; g.add(r1);
  const r2 = mesh(new THREE.SphereGeometry(1.8, 24, 14), whip, 0, 4.0, 0); r2.scale.y = 0.62; g.add(r2);
  const r3 = mesh(new THREE.SphereGeometry(1.25, 22, 12), whip, 0, 4.55, 0); r3.scale.y = 0.7; g.add(r3);
  const r4 = mesh(new THREE.SphereGeometry(0.72, 18, 12), whip, 0, 5.0, 0); r4.scale.y = 0.8; g.add(r4);
  const top = new THREE.Mesh(strawberryGeo, propMat);
  top.position.set(0, 5.2, 0);
  top.scale.setScalar(2.1);
  top.userData.noBake = true;
  g.add(top);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), GOLD(), Math.sin(a) * 2.47, 0.55, Math.cos(a) * 2.47));
  }
  addDoor(g, 2.42);
  addWindow(g, -0.95, 2.45, 2.33, 0.46);
  addWindow(g, 0.95, 2.45, 2.33, 0.46);

  // 招牌: 斜靠在门口右边地上 (没有杆子 —— 跟别的几间都不一样)
  const pl = addPlaque(g, '冒险馆', 'choco', 2.3, 1.1);
  pl.position.set(2.6, 0.66, 3.0);
  pl.rotation.set(-0.24, -0.5, 0.05);
}

/** 糖果屋: 粉蘑菇顶 + 门口两根拐杖糖柱子 + 顶上金球 (像颗樱桃) */
function buildCandyHouse(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(2.3, 2.75, 3.2, 32), cream, 0, 1.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.95, 3.05, 0.32, 32), mat(0xf1dfc4), 0, 0.16, 0));
  const cap = mesh(new THREE.SphereGeometry(3.8, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0xff9ebb, { roughness: 0.5 }), 0, 3.15, 0);
  cap.scale.y = 0.82;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(3.75, 0.3, 10, 40), mat(0xfffaf2), 0, 3.15, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 3.8, 3.15, 0.82, 14, 0.4);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), mat(0x4caf50), 0, 6.15, 0));
  g.add(mesh(new THREE.SphereGeometry(0.42, 14, 12), GOLD(), 0, 6.45, 0));

  addDoor(g, 2.55);
  addWindow(g, -0.98, 1.95, 2.48);
  addWindow(g, 0.98, 1.95, 2.48);

  // 门口两根拐杖糖柱子
  for (const sx of [-1, 1]) {
    const cx = sx * 1.38, cz = 2.9;
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 12), mat(0xfffaf2), cx, 1.25, cz));
    for (let i = 0; i < 4; i++) {
      g.add(mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.24, 12), mat(0xe8383f, { roughness: 0.45 }), cx, 0.4 + i * 0.55, cz));
    }
    g.add(mesh(new THREE.TorusGeometry(0.34, 0.13, 10, 18, Math.PI), mat(0xe8383f, { roughness: 0.45 }), cx + 0.34, 2.5, cz));
  }

  // 招牌: 挂在门左边的一根金横杆上 (吊牌)
  const armRod = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 8), GOLD(), -2.7, 2.85, 2.62);
  armRod.rotation.z = Math.PI / 2;
  g.add(armRod);
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 6), GOLD(), -3.25, 2.68, 2.62));
  const pl = addPlaque(g, '糖果屋', 'pink', 1.9, 0.98);
  pl.position.set(-3.2, 1.96, 2.62);
  pl.rotation.z = 0.05;
}

/** 两点之间架一根圆木条 (斜撑 / 滑梯支柱用) */
function bar(parent, a, b, r, material) {
  const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = vb.clone().sub(va), len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(r, r, len, 6), material,              // 0.2.14 顺手降分段: 8→6 边 (只给糖果树屋用)
    (va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
  return m;
}

/** 暖光格子窗 (糖果树屋用): 木框 + 发黄光的窗面 + 井字窗棂 (2×2 根), 贴在圆形墙面上 */
function glowWindow(parent, angle, y, wallR, w = 1.05, h = 1.15) {
  const wg = new THREE.Group();
  const frameM = mat(0x875831, { roughness: 0.75 });
  const glowM = mat(0xffe066, { roughness: 0.35, glow: true });     // 窗面桶 (0.2.18): 白天带一点高光, 入夜发光
  wg.add(mesh(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.18), frameM, 0, 0, 0));
  wg.add(mesh(new THREE.BoxGeometry(w, h, 0.14), glowM, 0, 0, 0.06));
  for (const fx of [-0.17, 0.17]) wg.add(mesh(new THREE.BoxGeometry(0.07, h, 0.07), frameM, fx * w, 0, 0.15));
  for (const fy of [-0.17, 0.17]) wg.add(mesh(new THREE.BoxGeometry(w, 0.07, 0.07), frameM, 0, fy * h, 0.15));
  wg.position.set(Math.sin(angle) * wallR, y, Math.cos(angle) * wallR);
  wg.rotation.y = angle;
  parent.add(wg);
  return wg;
}

/** 滑梯: 沿一条 3D 折线铺一根【分段换色的圆管】—— 每段一种颜色, 看着就是红白糖果条纹 */
function stripeTube(parent, pts, radius, segs, segsPer, colA, colB, endCap = 'ball') {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const N = segs * segsPer;
  const frames = curve.computeFrenetFrames(N, false);
  const P = [], ring = [];
  for (let i = 0; i <= N; i++) {
    P.push(curve.getPointAt(i / N));
    const n = frames.normals[i], b = frames.binormals[i], c = P[i], rr = [];
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      rr.push([c.x + radius * (ca * n.x + sa * b.x), c.y + radius * (ca * n.y + sa * b.y), c.z + radius * (ca * n.z + sa * b.z), c]);
    }
    ring.push(rr);
  }
  const mA = mat(colA, { roughness: 0.45 }), mB = mat(colB, { roughness: 0.45 });
  for (let s = 0; s < segs; s++) {
    const pos = [], nor = [], idx = [];
    for (let i = s * segsPer; i <= (s + 1) * segsPer; i++) {
      const c = P[i];
      for (const v of ring[i]) {
        pos.push(v[0], v[1], v[2]);
        const tx = v[0] - c.x, ty = v[1] - c.y, tz = v[2] - c.z, l = Math.hypot(tx, ty, tz) || 1;
        nor.push(tx / l, ty / l, tz / l);
      }
    }
    for (let i = 0; i < segsPer; i++) {
      for (let j = 0; j < 8; j++) {
        const a = i * 8 + j, b = i * 8 + ((j + 1) % 8), c = (i + 1) * 8 + j, d = (i + 1) * 8 + ((j + 1) % 8);
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    parent.add(new THREE.Mesh(geo, s % 2 ? mB : mA));
  }
  // 起点塞一个圆球当封头 (在阳台里面, 看不到洞); 出口默认也塞圆球, endCap='open' 时由调用方自己放「洞口」
  parent.add(mesh(new THREE.SphereGeometry(radius, 10, 7), mA, P[0].x, P[0].y, P[0].z));
  if (endCap !== 'open') parent.add(mesh(new THREE.SphereGeometry(radius, 10, 7), mB, P[N].x, P[N].y, P[N].z));
}

/** 糖果树屋多出来的障碍圆 [本地 x, 本地 z, 世界半径]: 滑梯 (中段柱子 / 出口) + 邮箱 */
const CANDYTREE_OBSTACLES = [
  [2.95, 1.0, 0.62],
  [3.45, 2.55, 0.85],
  [-2.75, 3.6, 0.42],
];

/**
 * 糖果树屋 (2026-12-29, 照用户给的参考图捏的): 双色螺旋拐杖糖树干 (深棕树干 + 奶油色软糖绳) + 带栏杆的圆阳台
 *   + 两扇暖光格子窗 + 满树冠的棉花糖 / 彩球糖 / 小花 (挂着滴状糖) + 粉白条纹雨棚的小阁楼
 *   + 红白条纹旋转滑梯 (从阳台右侧盘下来) + 薄荷绿挂铃 + 小邮箱 / 矮栅栏 / 踏脚石 / 马卡龙。
 * 减负 (0.2.14, 用户: 「为了在手机上跑, 蘑菇小镇做了减负开销的, 你按那个其他的写」—— 随后澄清是指小镇现有的三件套:
 *   ① 小镇开着时暂停 / 静默 2D 小屋渲染, ② 阴影只烘一次, ③ 手机像素比上限 2→1.5):
 *   ① 在 modules/room-host.js, ②③ 在 town.js 的 renderer 初始化, 都跟这间树屋无关、没动; 树屋本身全走 mesh()/mat()
 *   静态烘焙, 只并进原来 3 个顶点色网格 (不多 draw call、不多每帧开销), 阴影也搭「只烘一次」那趟车。
 *   另顺手把本函数的球 / 圆柱 / 管分段压低 (不是三件套的一部分): 44 颗「棉花糖」大糖球 (40 螺旋 + 4 正面补位,
 *   10×8 段球 ≈140 面/颗) / 22 个叶团 / 20 朵小花; 另在树冠下沿 (站树底下看得见的那一圈) 补 18 颗糖球 (8×6) + 8 朵小花
 *   + 12 个叶团 - 另把「棉花糖」做成蓬松团 (1 主球 + 5 鼓包, 三角色共用 3 份几何), 下沿三层 54 颗 + 叶团 12 + 小花 16
 *   + 檐下 8 串软棉花糖 —— 颜色全走 mat() 缓存, 烘焙后仍只并进 3 个网格。
 * 本地 +z 是门脸方向; 整体在 buildPlace 里按 p.x/z/rot/scale 摆好再烘焙。
 * 随机量全走本地种子 —— 不动全局 rnd() 的序列 (否则满镇的花草糖果都会跟着换位置)。
 */
function buildCandyTreeHouse(g) {
  let s = 20261229;
  const r = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;

  const wood = mat(0xb07a45, { roughness: 0.8 });
  const woodDk = mat(0x875831, { roughness: 0.75 });
  const woodLt = mat(0xd09a5e, { roughness: 0.8 });
  const cream = mat(0xfff0d8, { roughness: 0.7 });
  const white = mat(0xfffaf2, { roughness: 0.6 });
  const pink = mat(0xff8fb1, { roughness: 0.55 });
  const red = mat(0xe8484a, { roughness: 0.5 });
  const glow = mat(0xffe066, { roughness: 0.35, glow: true });
  const leafA = mat(0x6fb84a, { roughness: 0.85 });
  const leafB = mat(0x8ccb58, { roughness: 0.85 });
  const leafC = mat(0x57a53f, { roughness: 0.85 });
  const mint = mat(0x9fe3b0, { roughness: 0.25 });
  const mintDk = mat(0x7cc994, { roughness: 0.3 });
  const stone = mat(0xdcb98a, { roughness: 0.9 });
  const candyCols = [0xe8473f, 0xff9a3d, 0xffd23f, 0x9bd94a, 0xff7fa8, 0xb07ad9, 0x6fd3c7];

  // ---- 树根 + 拐杖糖纹树干
  const TRUNK_H = 4.5, R0 = 1.55, R1 = 1.12;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.35;
    const root = mesh(new THREE.SphereGeometry(0.58, 8, 6), mat(0xa9663a, { roughness: 0.75 }),
      Math.sin(a) * 1.3, 0.16, Math.cos(a) * 1.3);
    root.scale.set(1.25, 0.62, 0.85);
    root.rotation.y = a;
    g.add(root);
  }
  g.add(mesh(new THREE.CylinderGeometry(R1, R0, TRUNK_H, 18), mat(0x9c5e36, { roughness: 0.75 }), 0, TRUNK_H / 2, 0));
  // 3 股奶油色的「软糖绳」拧着往上绕 1.35 圈 → 跟深棕树干拼成【双色】拐杖糖螺旋条纹
  //   0.2.12: 4 股×0.4 挤成一圈白桶 → 3 股×0.3, 股间露树干
  //   0.2.14 用户「树干也是两个颜色的」: 再减到 3 股×0.22、绕 1.35 圈 → 奶油约 44% / 深棕约 56%, 两色分明;
  //   绳最外半径 ~1.55 (不再顶穿门框); 顺手降分段: 36→24 个采样点 / 管 64→40 段 / 径向 8→6 边
  const radAt = (y) => R0 + (R1 - R0) * (y / TRUNK_H);
  for (let k = 0; k < 3; k++) {
    const pts = [], phase = (k / 3) * Math.PI * 2 + 0.3;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, y = 0.25 + t * (TRUNK_H - 0.4);
      const a = phase + t * Math.PI * 2 * 1.35;
      const rr = radAt(y) - 0.02;
      pts.push(new THREE.Vector3(Math.sin(a) * rr, y, Math.cos(a) * rr));
    }
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.22, 6, false), cream));
  }

  // ---- 圆拱木门 (门框挡在螺旋树干前面, 门扇上嵌一扇发光圆窗)
  //   0.2.12 截图修: 门原来在 z=1.55, 螺旋绳鼓出来会从门框里穿出来 (门上一块块奶油色三角);
  //   往外挪到 1.78 让门框盖住绳子。圆窗原来把「窗面」摆在「圆盘窗框」后面 → 根本看不见, 现在按 框→窗面→窗棂 往外叠
  addDoor(g, 1.78, { w: 1.72, h: 2.5, frame: 0xe2bf8d, leaf: 0xa86a3c });
  const WIN_Y = 1.78;
  const ring = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 14), woodDk, 0, WIN_Y, 2.06); ring.rotation.x = Math.PI / 2; g.add(ring);
  const pane = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 12), glow, 0, WIN_Y, 2.14); pane.rotation.x = Math.PI / 2; g.add(pane);
  g.add(mesh(new THREE.BoxGeometry(0.07, 0.56, 0.05), woodDk, 0, WIN_Y, 2.19));
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.07, 0.05), woodDk, 0, WIN_Y, 2.19));

  // ---- 门两边的小灯笼 (暖光; 挂在树干绳子外面, 不然会被螺旋绳埋进去)
  for (const sx of [-1, 1]) {
    const lx = sx * 1.2, lz = 2.0, ly = 1.92;
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.36, 6), glow, lx, ly, lz));
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 6), woodDk, lx, ly - 0.21, lz));
    g.add(mesh(new THREE.ConeGeometry(0.25, 0.22, 6), woodDk, lx, ly + 0.3, lz));
    g.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.62), woodDk, lx, ly + 0.48, lz - 0.22));
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 6), woodDk, lx, ly + 0.42, lz));
  }

  // ---- 门楣上的薄荷绿挂铃 (吊在阳台底下)
  const bellZ = 2.3, bellY = 3.52;
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 6), woodDk, 0, 4.0, bellZ));
  const bellBody = mesh(new THREE.SphereGeometry(0.4, 14, 10), mint, 0, bellY, bellZ); bellBody.scale.set(1, 1.12, 1); g.add(bellBody);
  const bellLip = mesh(new THREE.SphereGeometry(0.48, 14, 8), mintDk, 0, bellY - 0.26, bellZ); bellLip.scale.set(1, 0.26, 1); g.add(bellLip);
  g.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), mint, 0, bellY + 0.46, bellZ));
  g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(0xd9f7e0, { roughness: 0.3 }), 0, bellY - 0.36, bellZ));

  // ---- 圆阳台: 木平台 + 斜撑 + 一圈栏杆 (细立柱 + 扶手 + 8 根带粉色球头的粗柱)
  const BAL_Y = 4.3, BAL_R = 2.7;
  g.add(mesh(new THREE.CylinderGeometry(BAL_R, BAL_R, 0.26, 24), wood, 0, BAL_Y, 0));
  g.add(mesh(new THREE.CylinderGeometry(BAL_R + 0.09, BAL_R + 0.09, 0.1, 24), woodDk, 0, BAL_Y - 0.15, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    bar(g, [Math.sin(a) * 1.28, 2.55, Math.cos(a) * 1.28], [Math.sin(a) * 2.35, BAL_Y - 0.16, Math.cos(a) * 2.35], 0.09, woodDk);
  }
  const SLIDE_A = 1.43;                              // 滑梯从阳台出去的方位角 (下面滑梯那段从这儿出发)
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * Math.PI * 2;
    // 滑梯出口那几根细栏杆不立 (不然从滑梯管子里穿出来)
    if (Math.abs(Math.atan2(Math.sin(a - SLIDE_A), Math.cos(a - SLIDE_A))) < 0.3) continue;
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5, 1, true), woodLt, Math.sin(a) * 2.58, BAL_Y + 0.52, Math.cos(a) * 2.58));
  }
  const rail = mesh(new THREE.TorusGeometry(2.58, 0.08, 6, 32), wood, 0, BAL_Y + 0.86, 0); rail.rotation.x = Math.PI / 2; g.add(rail);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.98, 6), woodDk, Math.sin(a) * 2.58, BAL_Y + 0.6, Math.cos(a) * 2.58));
    g.add(mesh(new THREE.SphereGeometry(0.17, 8, 6), pink, Math.sin(a) * 2.58, BAL_Y + 1.18, Math.cos(a) * 2.58));
  }

  // ---- 阳台上的小屋 (树干接着往上) + 两扇暖光格子窗
  g.add(mesh(new THREE.CylinderGeometry(1.62, 1.82, 2.3, 18), woodLt, 0, BAL_Y + 1.28, 0));
  glowWindow(g, -0.58, 5.6, 1.6, 1.05, 1.12);
  glowWindow(g, 0.58, 5.6, 1.6, 1.05, 1.12);

  // ---- 树冠: 大绿半球 + 一圈鼓出来的叶团 + 很多裹糖霜的「棉花糖」大糖球 + 成簇小花 + 挂下来的滴状糖
  //   0.2.14 看到参考图后重做: 树冠不是光溜溜的绿球 —— 红/橙/黄/绿/粉/紫/蓝的大糖球和小花铺满整片叶子 (参考图里
  //   每个糖球都圆滚滚、裹着糖霜, 比叶子还抢眼)。之前按文字猜的「小枕头棉花糖」删掉。
  const CAN_Y = 6.75, CAN_R = 3.9, CAN_SY = 0.8;
  const canopy = mesh(new THREE.SphereGeometry(CAN_R, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), leafA, 0, CAN_Y, 0);
  canopy.scale.y = CAN_SY;
  g.add(canopy);
  const onDome = (theta, phi, lift = 0) => {
    const sh = Math.sin(theta) * (CAN_R + lift), ch = Math.cos(theta) * (CAN_R + lift) * CAN_SY;
    return [Math.sin(phi) * sh, CAN_Y + ch, Math.cos(phi) * sh];
  };
  // 「蓬松」棉花糖团: 用户「棉花糖太光滑了, 能不能做得蓬松点」→ 一颗棉花糖不再是一个光滑圆球, 而是 1 个主球 (8×6 段)
  //   + 5 个鼓出来的小包 (5×4 段) 合成的一团, 轮廓凹凸、像一团棉花 (一团 ≈230 面, 3 种排列轮着用, 共用几何实例)。
  //   只用 THREE 自带几何 + 自己的种子, 不碰 r() 也不改全局 rnd(); 颜色仍走 mat() 缓存、烘焙后仍只并进 3 个网格。
  const puffGeos = [7, 23, 41].map((sd) => {
    let ps = sd;
    const pr = () => (ps = (ps * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const parts = [[new THREE.SphereGeometry(1, 8, 6), 0, 0, 0, 1]];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + pr() * 0.7, b = 0.5 + pr() * 0.85;      // 绕一圈鼓包, 顶上也有一个
      const d = 0.62 + pr() * 0.16, br = 0.46 + pr() * 0.16;
      parts.push([new THREE.SphereGeometry(1, 5, 4), Math.sin(b) * Math.cos(a) * d, Math.cos(b) * d, Math.sin(b) * Math.sin(a) * d, br]);
    }
    let vc = 0, ic = 0;
    for (const [pg] of parts) { vc += pg.attributes.position.count; ic += pg.index.count; }
    const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), idx = new Uint16Array(ic);
    let vo = 0, io = 0;
    for (const [pg, px, py, pz, sc] of parts) {
      const pa = pg.attributes.position, na = pg.attributes.normal, src = pg.index.array;
      for (let i = 0; i < pa.count; i++) {
        pos[(vo + i) * 3] = pa.getX(i) * sc + px; pos[(vo + i) * 3 + 1] = pa.getY(i) * sc + py; pos[(vo + i) * 3 + 2] = pa.getZ(i) * sc + pz;
        nor[(vo + i) * 3] = na.getX(i); nor[(vo + i) * 3 + 1] = na.getY(i); nor[(vo + i) * 3 + 2] = na.getZ(i);
      }
      for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
      vo += pa.count; io += src.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  });
  // 叶团 22 个 (0.68~0.92 大, 8×6 段): 沿黄金角铺满树冠做凹凸轮廓, 糖球 / 小花再从叶团之间鼓出来
  //   (0.2.12 的 14 个大叶团 0.82~1.04 把树冠糊成一个光滑绿球, 糖球全被埋在里 / 包在边上)
  for (let i = 0; i < 22; i++) {
    const th = 0.2 + (i / 22) * 1.18 + (r() - 0.5) * 0.08, ph = i * 2.399963 + 0.8 + (r() - 0.5) * 0.3;
    const p = onDome(th, ph, 0.1);
    const blob = mesh(new THREE.SphereGeometry(0.68 + r() * 0.24, 8, 6), [leafB, leafC, leafA][i % 3], p[0], p[1], p[2]);
    blob.scale.set(1, 0.8, 1);
    // 0.2.16 用户: 「有一个绿球把二楼窗户那个雨棚挡住了, 把那个绿球取消, 恢复雨棚, 旁边放朵花吧」
    //   第 18 个叶团正好长在阁楼雨棚左半边的正前方, 把雨棚左段粉白条和窗框左上角都盖住了 → 不放进场景。
    //   ⚠️ 几何和 r() 照旧生成、照旧消耗随机数 (只是不 g.add), 后面所有糖球 / 花 / 滴状糖的位置一个都不动。
    if (i === 18) continue;
    g.add(blob);
  }
  // 原第 18 个叶团的位置旁边 (雨棚左外侧、窗框左上角外面, 本地 x≈-1.0 y≈7.4 z≈4.2) 改放一朵粉瓣黄心的小花
  {
    const fp = onDome(1.38, -0.24, 0.55);
    const fg = new THREE.Group();
    const pm = mat(0xff9ec2, { roughness: 0.75 });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const pt = mesh(new THREE.SphereGeometry(0.26, 6, 4), pm, Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0);
      pt.scale.set(1, 1, 0.5);
      fg.add(pt);
    }
    fg.add(mesh(new THREE.SphereGeometry(0.16, 6, 4), mat(0xffd84a, { roughness: 0.75 }), 0, 0, 0.08));
    fg.position.set(fp[0], fp[1], fp[2]);
    fg.lookAt(fp[0] * 2, fp[1] + 1.4, fp[2] * 2);
    g.add(fg);
  }
  // 棉花糖 / 糖球 (参考图里裹糖霜的彩色大球): 40 颗沿黄金角螺旋铺满整个树冠 (theta 0.16~1.52, 360° 都有),
  //   再手工补 4 颗在门脸正面最显眼的空档 (上左 / 阁楼正上方 / 阁楼左下 / 阁楼右下) —— 一共 44 颗, 整圈没有光秃秃的绿块。
  //   球 10×8 段 (140 面), 颜色走 mat() 缓存 (粗糙度 0.82 → 进哑光桶, 像裹了一层糖霜);
  //   位置抬到叶团顶上 (0.55 + 半径×0.45), 下半颗嵌进叶子里、上半颗鼓出来。
  //   ⚠️ 颜色别用 i%8 / (i*3)%8: 黄金角螺旋里每隔 8 颗就转回正面同一列, 会变成一竖排同色球 → 每 8 颗换一次色序。
  const marshCols = [0xf24b4b, 0xff8f3a, 0xffcf3a, 0x8ed94b, 0x46c777, 0xff6fa5, 0xb27be0, 0x63c8ff];
  const marshMats = marshCols.map((c) => mat(c, { roughness: 0.82 }));
  const MARSH_N = 40;
  for (let i = 0; i < MARSH_N; i++) {
    const th = 0.16 + (i / MARSH_N) * 1.36 + (r() - 0.5) * 0.06;
    let ph = i * 2.399963 + 0.4 + (r() - 0.5) * 0.2;
    const rad = 0.36 + r() * 0.22;
    // 小阁楼那一块 (本地 +z 中段, theta 0.95~1.45) 留给格子窗 / 雨棚 → 落到这一带的球往左右两边拨开
    //   (没拨之前有一颗紫球正堵在窗顶上, 一颗堵在阁楼右半边; 拨完正好补上正面左边那块空绿)
    const fx = Math.sin(ph) * Math.sin(th);
    if (th > 0.95 && th < 1.2 && fx > -0.1 && fx < 0.5) ph -= 0.62;
    else if (th >= 1.2 && fx > -0.08 && fx < 0.62) ph += 0.9;
    const p = onDome(th, ph, 0.55 + rad * 0.45);
    const pf = mesh(puffGeos[i % puffGeos.length], marshMats[(i * 3 + Math.floor(i / 8) * 5) % marshMats.length], p[0], p[1], p[2]);
    pf.scale.setScalar(rad);
    g.add(pf);
  }
  // 正面补的 4 颗 [theta, phi, 半径, 颜色, 第几种蓬松团]: 上左 / 阁楼正上 / 阁楼左下 / 阁楼右下
  for (const [th, ph, rad, col, vi] of [[0.6, -0.35, 0.44, 0xff8f3a, 1], [0.86, 0.18, 0.46, 0xf24b4b, 2], [1.2, -0.25, 0.48, 0xffcf3a, 0], [1.3, 0.68, 0.44, 0x46c777, 1]]) {
    const p = onDome(th, ph, 0.55 + rad * 0.45);
    const pf = mesh(puffGeos[vi], mat(col, { roughness: 0.82 }), p[0], p[1], p[2]);
    pf.scale.setScalar(rad);
    g.add(pf);
  }
  // 粉白小花 20 朵: 也沿黄金角撒在糖球之间、抬到最上层 (0.2.12 时只有 9 朵、埋在叶子里, 截图只看得见两三朵)
  for (let i = 0; i < 20; i++) {
    const th = 0.2 + (i / 20) * 0.95 + (r() - 0.5) * 0.1, ph = i * 2.399963 + 1.0 + (r() - 0.5) * 0.4;
    const p = onDome(th, ph, 0.82 + r() * 0.12);
    const fg = new THREE.Group();
    const pm = mat(i % 2 ? 0xfff4f0 : 0xff9ec2, { roughness: 0.75 });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const pt = mesh(new THREE.SphereGeometry(0.22, 6, 4), pm, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0);
      pt.scale.set(1, 1, 0.5);
      fg.add(pt);
    }
    fg.add(mesh(new THREE.SphereGeometry(0.14, 6, 4), mat(0xffd84a, { roughness: 0.75 }), 0, 0, 0.07));
    fg.position.set(p[0], p[1], p[2]);
    fg.lookAt(p[0] * 2, p[1] + 1.2, p[2] * 2);
    g.add(fg);
  }
  // 滴状糖: 一根细线 + 一颗水滴 (球拉长 + 尖头), 挂在树冠下沿 (theta≈1.4~1.6, 在阳台栏杆外面那一圈)
  //   0.2.12: 原来挂在 theta≈1.0 (树冠半腰) 被叶团和糖球挡住 → 挪到下沿才看得见
  for (let i = 0; i < 14; i++) {
    const ph = (i / 14) * Math.PI * 2 + 0.22 + r() * 0.14;
    const top = onDome(1.4 + r() * 0.2, ph, 0.02);
    const drop = 0.8 + r() * 0.5, col = candyCols[(i * 2 + 1) % candyCols.length];
    g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, drop, 4), woodDk, top[0], top[1] - drop / 2, top[2]));
    const dy = top[1] - drop - 0.2;
    const dm = mat(col, { roughness: 0.25 });
    const body = mesh(new THREE.SphereGeometry(0.2, 8, 6), dm, top[0], dy, top[2]); body.scale.set(1, 1.3, 1); g.add(body);
    g.add(mesh(new THREE.ConeGeometry(0.13, 0.26, 6), dm, top[0], dy + 0.33, top[2]));
  }

  // 0.2.14 (用户: 「怎么你的图片看着下面还是光秃秃的绿壳壳, 你把下面也贴满棉花糖和花花嘛」):
  //   叶团 / 糖球 / 花集中在 theta ≤ 1.52 的上半面, 树冠下沿 (theta 1.44~1.93, 从栏杆外到檐口那一大圈) 还露着大片绿壳。
  //   把下沿彻底铺满 —— 叶团垫底 + 三层错开的蓬松棉花糖团 + 小花插缝 + 檐下挂软棉花糖串, 肉眼看不到光壳:
  //   · 叶团 12 个 (先放, 垫在糖球缝里, 缝里看到的是叶团不是光壳)
  //   · 棉花糖团三层: 上圈 20 颗 (theta≈1.44) / 中圈 18 颗 (≈1.66) / 檐口 16 颗 (≈1.86), 相邻两圈错开半个身位, 共 54 颗
  //   · 小花 16 朵 (抬到糖球面上) + 檐下 8 串软棉花糖 (每串 2~3 颗, 也是蓬松团)
  //   · 小阁楼那一扇 (phi 0.33 左右) 的叶团 / 上中圈糖球往下压到檐口 / 串串不挂, 不挡格子窗和雨棚
  //   ⚠️ 这几段必须写在原来的花和滴状糖【之后】: 它们要用 r(), 插在前面会把已有 20 朵花 / 14 颗滴状糖的位置全挤歪。
  const dormD = (ph) => Math.abs(Math.atan2(Math.sin(ph - 0.33), Math.cos(ph - 0.33)));
  for (let j = 0; j < 12; j++) {
    let ph = (j / 12) * Math.PI * 2 + 0.15 + (r() - 0.5) * 0.25;
    let th = 1.5 + (j % 3) * 0.15 + (r() - 0.5) * 0.08;
    if (dormD(ph) < 0.6) { ph += 0.95; th = 1.82 + (r() - 0.5) * 0.06; }
    const p = onDome(th, ph, 0.04);
    const blob = mesh(new THREE.SphereGeometry(0.56 + r() * 0.16, 8, 6), [leafB, leafC, leafA][j % 3], p[0], p[1], p[2]);
    blob.scale.set(1, 0.8, 1);
    g.add(blob);
  }
  const skirt = [
    { n: 20, th: 1.44, jit: 0.08, r0: 0.40, rv: 0.15, off: 0.25, push: 0.34, base: 0.26 },
    { n: 18, th: 1.66, jit: 0.07, r0: 0.38, rv: 0.14, off: 0.25 + Math.PI / 18, push: 0.2, base: 0.24 },
    { n: 16, th: 1.86, jit: 0.05, r0: 0.34, rv: 0.13, off: 0.1, push: 0, base: 0.22 },
  ];
  let ci = 0;
  for (const ring of skirt) {
    for (let i = 0; i < ring.n; i++) {
      const ph = (i / ring.n) * Math.PI * 2 + ring.off + (r() - 0.5) * 0.1;
      const rad = ring.r0 + r() * ring.rv;
      let th = ring.th + (r() - 0.5) * ring.jit * 2;
      if (ring.push && dormD(ph) < 0.7) th = Math.min(1.9, th + ring.push);
      const p = onDome(th, ph, ring.base + rad * 0.3);
      const pf = mesh(puffGeos[ci % puffGeos.length], marshMats[(ci * 3 + Math.floor(ci / 7) * 5 + 2) % marshMats.length], p[0], p[1], p[2]);
      pf.scale.setScalar(rad);
      g.add(pf);
      ci++;
    }
  }
  for (let i = 0; i < 16; i++) {
    let ph = (i / 16) * Math.PI * 2 + 0.42 + (r() - 0.5) * 0.22;
    const th = 1.5 + (r() - 0.5) * 0.28;
    if (dormD(ph) < 0.72) ph += 0.9;
    const p = onDome(th, ph, 0.86 + r() * 0.1);
    const fg = new THREE.Group();
    const pm = mat(i % 2 ? 0xfff4f0 : 0xff9ec2, { roughness: 0.75 });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const pt = mesh(new THREE.SphereGeometry(0.24, 6, 4), pm, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0);
      pt.scale.set(1, 1, 0.5);
      fg.add(pt);
    }
    fg.add(mesh(new THREE.SphereGeometry(0.15, 6, 4), mat(0xffd84a, { roughness: 0.75 }), 0, 0, 0.08));
    fg.position.set(p[0], p[1], p[2]);
    fg.lookAt(p[0] * 2, p[1] + 1.2, p[2] * 2);
    g.add(fg);
  }
  const mallowMats = [0xfffaf2, 0xffc2d8, 0xfff0c4, 0xc8f2d4, 0xbfe6ff].map((c) => mat(c, { roughness: 0.86 }));
  for (let i = 0; i < 8; i++) {
    const ph = (i / 8) * Math.PI * 2 + 0.75 + (r() - 0.5) * 0.25;
    if (dormD(ph) < 0.78) continue;
    const sx = Math.sin(ph) * 3.62, sz = Math.cos(ph) * 3.62;
    const topY = 7.0 + r() * 0.2, cnt = 2 + (r() < 0.55 ? 1 : 0), br = 0.24 + r() * 0.04, gap = br * 1.6;
    const len = 0.22 + r() * 0.2 + (cnt - 2) * gap;
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 4), woodDk, sx, topY - len / 2, sz));
    for (let k = 0; k < cnt; k++) {
      const mb = mesh(puffGeos[(i + k) % puffGeos.length], mallowMats[(i + k) % mallowMats.length], sx, topY - len - br * 0.85 - k * gap, sz);
      mb.scale.set(br, br * 0.86, br);
      g.add(mb);
    }
  }

  // ---- 树冠前上方的小阁楼: 奶白墙 + 暖光格子窗 + 粉白条纹人字雨棚
  //   0.2.12 截图修: 原来雨棚是 5 片半圆锥台, 整个埋在树冠里面 (截图里只有窗没有棚) → 改成 8 条
  //   粉白相间的斜板拼成人字顶, 阁楼整体再往前挪一点 (z 2.95→3.12) 让窗和雨棚从树冠表面探出来
  const dorm = new THREE.Group();
  dorm.add(mesh(new THREE.BoxGeometry(1.55, 1.3, 1.5), cream, 0, 0.45, 0));
  const dormWin = glowWindow(dorm, 0, 0.62, 0, 0.72, 0.66);
  dormWin.position.set(0, 0.62, 0.77);
  dormWin.rotation.y = 0;
  const ROOF_N = 10, ROOF_SPAN = 2.6, RIDGE_Y = 1.62, EAVE_Y = 0.96, ROOF_D = 1.9, ROOF_T = 0.16;
  for (let i = 0; i < ROOF_N; i++) {
    const sx = ((i + 0.5) / ROOF_N - 0.5) * ROOF_SPAN;        // 这一条的 x 中心 (-1.3 .. 1.3)
    const stripe = mesh(new THREE.BoxGeometry(ROOF_SPAN / ROOF_N + 0.02, ROOF_T, ROOF_D),
      i % 2 ? pink : white, sx, RIDGE_Y - Math.abs(sx) * ((RIDGE_Y - EAVE_Y) / (ROOF_SPAN / 2)), 0.04);
    stripe.rotation.z = -Math.sign(sx) * Math.atan2(RIDGE_Y - EAVE_Y, ROOF_SPAN / 2);
    dorm.add(stripe);
  }
  dorm.add(mesh(new THREE.SphereGeometry(0.13, 8, 6), pink, 0, RIDGE_Y + 0.1, ROOF_D / 2 + 0.04));
  dorm.position.set(0.85, 6.72, 3.12);
  dorm.rotation.y = 0.2;
  g.add(dorm);

  // ---- 红白条纹旋转滑梯: 从阳台右侧 (本地 +x) 探出去, 绕着树右侧盘下来, 出口朝前右
  //   0.2.12 截图修: 柱子原来是按角度/半径瞎摆的, 跟管子对不上 (像几根插在旁边的棍子) → 改成从滑梯曲线
  //   上取点, 每根柱顶正好顶在管子底下; 出口封头前面再嵌一块深色圆片, 看着像个「洞」
  const SLIDE_R = 0.54;
  const slidePts = [
    [2.05, 4.5, 0.3], [3.0, 4.62, 0.95], [3.72, 4.3, 1.55], [3.86, 3.42, 2.1],
    [3.52, 2.42, 2.42], [3.18, 1.52, 2.26], [3.12, 0.86, 2.02], [3.42, 0.62, 2.42], [3.78, 0.6, 3.12],
  ];
  const slideCurve = new THREE.CatmullRomCurve3(slidePts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  for (const t of [0.2, 0.36, 0.5, 0.63]) {        // 4 根木柱子: 柱顶顶在管子底下 (t = 沿管子走了多少)
    const c = slideCurve.getPointAt(t);
    bar(g, [c.x, 0, c.z], [c.x, c.y - SLIDE_R * 0.55, c.z], 0.085, woodDk);
  }
  stripeTube(g, slidePts, SLIDE_R, 12, 3, 0xe8484a, 0xfffaf2, 'open');     // 0.2.14 顺手降分段: 16→12 段/圈
  // 出口: 不再用白球封头 (截图里像个白蛋), 改成 深色「洞」圆片 + 一圈白边 —— 看着像真的滑梯口
  const slideEnd = slideCurve.getPointAt(1), slideTan = slideCurve.getTangentAt(1).normalize();
  const slideQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), slideTan);
  const mouth = mesh(new THREE.CircleGeometry(SLIDE_R * 0.95, 14), mat(0x4f2a1e, { roughness: 0.9 }),
    slideEnd.x - slideTan.x * 0.06, slideEnd.y - slideTan.y * 0.06, slideEnd.z - slideTan.z * 0.06);
  mouth.quaternion.copy(slideQ);
  g.add(mouth);
  const slideRim = mesh(new THREE.TorusGeometry(SLIDE_R, 0.075, 6, 18), white, slideEnd.x, slideEnd.y, slideEnd.z);
  slideRim.quaternion.copy(slideQ);
  g.add(slideRim);

  // ---- 门口踏脚石 (从门口一路铺到栅栏口)
  for (let i = 0; i < 4; i++) {
    const z = 2.15 + i * 0.68, x = (i % 2 ? 0.14 : -0.1);
    const st = mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 10), stone, x, 0.05, z);
    st.scale.x = 1.25;
    g.add(st);
  }

  // ---- 门前矮木栅栏 (中间留 3.6 宽的豁口对着踏脚石) + 豁口两侧的粗桩
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) g.add(mesh(new THREE.SphereGeometry(0.1, 6, 4), woodDk, sx * (1.82 + i * 0.42), 0.62, 3.98));
    for (const ry of [0.34, 0.52]) g.add(mesh(new THREE.BoxGeometry(1.34, 0.08, 0.08), wood, sx * 2.45, ry, 3.98));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6), woodLt, sx * 2.45, 0.68, 3.98));
    // 两侧往后拐一点
    for (let i = 1; i <= 2; i++) g.add(mesh(new THREE.SphereGeometry(0.09, 6, 4), woodDk, sx * 3.12, 0.58 - i * 0.03, 3.98 - i * 0.44));
    g.add(mesh(new THREE.BoxGeometry(0.08, 0.07, 0.94), wood, sx * 3.12, 0.42, 3.54));
  }

  // ---- 小邮箱 (左前方): 木柱 + 粉红箱身 + 奶油色箱顶 + 小红旗
  //   0.2.12 截图修: 箱顶圆柱把粉红箱身盖得只剩一条边 (看着是个白箱子) → 箱身抬高、箱顶改成扣在上面的半圆拱
  const mb = new THREE.Group();
  mb.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.2, 6), woodDk, 0, 0.6, 0));
  mb.add(mesh(new THREE.BoxGeometry(0.58, 0.46, 0.76), mat(0xff8fa8, { roughness: 0.5 }), 0, 1.41, 0));
  const mbTop = mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.8, 10, 1, false, Math.PI / 2, Math.PI), white, 0, 1.64, 0);
  mbTop.rotation.x = Math.PI / 2;
  mb.add(mbTop);
  mb.add(mesh(new THREE.BoxGeometry(0.38, 0.09, 0.04), woodDk, 0, 1.48, 0.39));      // 投信口
  mb.add(mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), woodDk, -0.33, 1.78, 0.1));   // 旗杆
  mb.add(mesh(new THREE.BoxGeometry(0.03, 0.18, 0.26), red, -0.33, 1.93, 0.22));    // 小红旗
  mb.position.set(-2.75, 0, 3.6);
  mb.rotation.y = 0.5;
  g.add(mb);

  // ---- 草地上的马卡龙 (前排左右各一, 跟参考图前景一样)
  const mac = (x, z, col, sc) => {
    const mg = new THREE.Group();                  // 上壳 + 奶油夹心 + 下壳, 都是压扁的半球/球
    const mm = mat(col, { roughness: 0.55 });
    const top = mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mm, 0, 0.2, 0); top.scale.y = 0.5; mg.add(top);
    mg.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 10), white, 0, 0.19, 0));
    const bot = mesh(new THREE.SphereGeometry(0.34, 10, 6), mm, 0, 0.14, 0); bot.scale.set(1, 0.22, 1); mg.add(bot);
    mg.position.set(x, 0.03, z);
    mg.scale.setScalar(sc);
    g.add(mg);
  };
  mac(-3.6, 4.9, 0xff8fb1, 0.95);
  mac(-2.75, 5.1, 0xffb3a0, 0.6);
  mac(3.9, 4.6, 0xffc0d6, 0.8);

  // ---- 招牌: 挂在栅栏左段前面 (立牌, 对着走过来的路)
  const post = new THREE.Group();
  post.add(mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 6), woodDk, 0, 0.75, 0));
  post.add(mesh(new THREE.SphereGeometry(0.15, 8, 6), pink, 0, 1.55, 0));
  const pl = addPlaque(post, '糖果屋', 'pink', 1.9, 0.98);
  pl.position.set(0, 1.05, 0.1);
  post.position.set(-2.5, 0, 4.42);
  post.rotation.y = 0.12;
  g.add(post);
}

/** 游乐场: 粉色蘑菇城堡 (主堡 + 四角尖顶小塔 + 垛口矮墙 + 拱门) */
/**
 * 0.2.39 (2027-01-01, 用户: 「小尖顶蘑菇不挪走要做门头, 大圆蘑菇挪走」):
 *   · buildCastle(g, p) 只建【门头】: 门口四座小尖顶塔 + 绿色灯带拱门 (公园模块自带, 当正门) 上方的圆体立体字 + 环绕全园的长城围墙 + 气球 + 招牌;
 *     0.2.41 起圆弧矮墙 / 粉色拱门都拆了, 长城围墙南墙就压在园门线上 (世界 z = -27.5), 一进拱门就踩在公园草皮上;
 *   · buildCastleMushroom(g) 建原来那颗【大圆蘑菇】(奶油圆筒 + 粉色大圆顶 + 檐圈 + 白点) —— 不再堵在拱门后面,
 *     由 buildPlace 的 castle 分支摆到 CASTLE_MUSH 位置 (独立的「大圆蘑菇屋」)。
 */
const CASTLE_MUSH = { x: 14.6, z: -18.4, yaw: -0.35 };     // 0.2.41: 大圆蘑菇留在正门东南侧草地上 (新围墙外、主路东边 ~14m, 当门边地标; 离墙 9m 不挡路)
function buildCastleMushroom(g) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const pink = mat(0xff9ebb, { roughness: 0.5 });
  g.add(mesh(new THREE.CylinderGeometry(3.3, 3.6, 6.2, 36), cream, 0, 3.1, 0));
  const cap = mesh(new THREE.SphereGeometry(4.9, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), pink, 0, 6.0, 0);
  cap.scale.y = 0.85;
  g.add(cap);
  const rim = mesh(new THREE.TorusGeometry(4.85, 0.32, 10, 44), mat(0xf7e6cf), 0, 6.0, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  addDots(g, 0xfffaf2, 4.9, 6.0, 0.85, 22, 0.46);
}

// ================================================================ 0.2.41 门头 (原游乐场城堡 → 挪到游乐园正门)
//   0.2.41 用户: 「门内两个圆弧低围墙删了, 把它们连接的两个尖顶塔挪到门口摆放, 里面原模型的绿色灯带拱门弄到外面来替换现在那个粉色的,
//     整个围墙向后推进, 一进门就踩在原游乐场的绿色地皮上」
//   · 门头不再和园门隔一段院子: 弧墙拆掉, 绿色灯带拱门直接当正门 (世界中心 (-3, 2.43, -27.9), 半径 5, 管 0.24);
//     0.2.44: 旧公园模块 astra1-park.js 删了 → 绿色拱门 (两柱 + 半圆管 + 28 颗灯泡 + 两根旗杆旗子) 在 buildCastle 里自己重建, 几何/颜色/位置照旧;
//   · 门头的摆放 (PLACES playground): p = (-3, -33.675), scale 0.95 → 局部 R = 6.5 正好是世界 z = -27.5 (园门线 / 公园南围栏线)。
//   · 立体字 / 城墙全用「世界目标 → 局部 = (世界 - p) / 0.95」换算, 见下面各常量。
const PARK_GREEN_ARCH = { x: -3, y: 2.43, z: -27.9, r: 5, tube: 0.24 };   // 绿色灯带拱门世界坐标 (原 astra 公园本地 (-3, 2.7, 27.1) + 偏移 (-0.27 / -55))
/** 门洞半宽 (局部): 绿色拱门两柱世界 x = -8 / +2 → 柱距 10m / 2 / 0.95 = 5.263; 南墙从柱心起, 墙端藏在柱子里 */
const CASTLE_GATE = { half: 5.263 };
/** 门口四座小尖顶塔 (局部, 全在南墙线 z = R = 6.5 上): 内侧一对 (±9.0 → 世界 x -11.55 / 5.55), 外侧一对 (±12.9 → 世界 x -15.26 / 9.26);
 *  内侧塔离绿色拱门顶旗 (世界 x 2.0..3.2, y 4.8..5.46) 留 0.8m 空隙, 不挡旗 */
const CASTLE_TOWERS = [[-9.0, 6.5], [9.0, 6.5], [-12.9, 6.5], [12.9, 6.5]];
/**
 * 0.2.40 / 0.2.41: 「游 乐 园」三个圆体立体字 —— 用户选定的【方案 B 马卡龙三色】: face = 字面、side = 厚度侧面 + 包边, 同色系深浅 (淡粉 / 蜜杏 / 天蓝)。
 *   dx = 世界 x 偏移 (相对绿色拱门中心 x = -3), 沿拱圈排开; 中间「乐」在拱顶正中。
 */
const CASTLE_LETTERS = [
  { ch: '游', face: 0xffa3bd, side: 0xff7fa2, dx: -2.9 },
  { ch: '乐', face: 0xffd792, side: 0xffb85a, dx: 0 },
  { ch: '园', face: 0x8fd9f2, side: 0x5cc0e6, dx: 2.9 },
];
/**
 * 0.2.40 / 0.2.41 长城式围墙 —— 用户: 「用正门的长城围墙把后面的游乐园全部包围起来」「整个围墙向后推进, 一进门就踩在原游乐场的绿色地皮上」。
 *   把整个游乐园 (世界 x ±40.2, z -85.2..-27.5) 包在墙里, 南墙就压在园门线上 (一进绿色拱门就踩到草皮)。
 */
//   0.2.41: 围墙整体北推到园门线 —— 南墙世界 z = -27.5 (压在公园南围栏线上), 东西墙世界 x = ±40.2, 北墙世界 z = -85.2;
//   门心在世界 x = -3 (公园入口偏西) → 东西两侧离门心不等距 (局部不对称): 西墙 xW = (-40.2 + 3)/0.95 = -39.16, 东墙 xE = (40.2 + 3)/0.95 = 45.47, 北墙 zN = (-85.2 + 33.675)/0.95 = -54.24。
//   墙塔 (局部): 四角 + 东 / 西侧中点 + 北墙两座 (世界 x = ±20) —— 跟门头小尖顶塔同款 (奶油圆筒 + 粉尖顶 + 金球)。
const CASTLE_WALL = { xW: -39.16, xE: 45.47, zN: -54.24, zMid: -23.87, R: 6.5, h: 2.74, t: 0.55 };
const CASTLE_WALL_TOWERS = [
  [-39.16, 6.5], [45.47, 6.5], [-39.16, -54.24], [45.47, -54.24],
  [-39.16, -23.87], [45.47, -23.87], [-17.89, -54.24], [24.21, -54.24],
];

// ---- 0.2.39: 立体字生成 —— canvas 画系统黑体 → marching squares 取字形轮廓 (含内孔) → ExtrudeGeometry 挤出真 3D 字
//   (工程里没有 three 的字体 json; 只建一次, 每个字 1 个网格)
function glyphLoopsPx(ch, N, fontPx) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const x = cv.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff';
  x.strokeStyle = '#fff';
  x.lineJoin = 'round';
  x.lineCap = 'round';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  // 0.2.40 (用户: 「游乐园三个字能做成圆体吗?」): 先用系统里的圆体 (iOS / macOS「Yuanti SC 圆体-简」, Windows「YouYuan 幼圆」),
  //   再用圆头圆角的描边 + 填充把字加粗、把折角磨圆 → 胖圆体 / 糖霜字的感觉; 没有圆体的设备退回黑体 + 圆描边也有一点圆润。
  x.font = `900 ${fontPx}px "Yuanti SC","Yuanti TC","YouYuan","幼圆","Hiragino Maru Gothic ProN","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`;
  x.lineWidth = fontPx * 0.085;
  const ty = N / 2 + fontPx * 0.015;
  x.strokeText(ch, N / 2, ty);
  x.fillText(ch, N / 2, ty);
  const d = x.getImageData(0, 0, N, N).data;
  const A = (ix, iy) => (ix < 0 || iy < 0 || ix >= N || iy >= N ? 0 : d[(iy * N + ix) * 4 + 3] / 255);
  const cross = (x0, y0, v0, x1, y1, v1) => { const t = (0.5 - v0) / (v1 - v0); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
  const segs = [];
  for (let iy = -1; iy < N; iy++) for (let ix = -1; ix < N; ix++) {
    const a = A(ix, iy), b = A(ix + 1, iy), c = A(ix + 1, iy + 1), e = A(ix, iy + 1);
    const ia = a >= 0.5, ib = b >= 0.5, ic = c >= 0.5, ie = e >= 0.5;
    if (ia === ib && ib === ic && ic === ie) continue;
    const X0 = ix + 0.5, Y0 = iy + 0.5;
    const top = ia !== ib ? cross(X0, Y0, a, X0 + 1, Y0, b) : null;
    const right = ib !== ic ? cross(X0 + 1, Y0, b, X0 + 1, Y0 + 1, c) : null;
    const bottom = ie !== ic ? cross(X0, Y0 + 1, e, X0 + 1, Y0 + 1, c) : null;
    const left = ia !== ie ? cross(X0, Y0, a, X0, Y0 + 1, e) : null;
    const pts = [top, right, bottom, left].filter(Boolean);
    if (pts.length === 2) segs.push([pts[0], pts[1]]);
    else if (pts.length === 4) {          // 鞍点: 按对角两角拆成两段
      if (ia === ic) { if (ia) segs.push([top, left], [right, bottom]); else segs.push([top, right], [bottom, left]); }
      else if (ib) segs.push([top, right], [bottom, left]);
      else segs.push([top, left], [right, bottom]);
    }
  }
  const key = (p) => Math.round(p[0] * 64) + ',' + Math.round(p[1] * 64);
  const ends = new Map();
  segs.forEach((s, i) => { for (const p of s) { const k = key(p); let a = ends.get(k); if (!a) ends.set(k, a = []); a.push(i); } });
  const used = new Uint8Array(segs.length);
  const raw = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const loop = [segs[i][0], segs[i][1]];
    const start = key(segs[i][0]);
    let cur = segs[i][1];
    for (let guard = 0; guard < segs.length + 4; guard++) {
      if (key(cur) === start) break;
      const cand = (ends.get(key(cur)) || []).find((j) => !used[j]);
      if (cand === undefined) break;
      used[cand] = 1;
      const s = segs[cand];
      cur = key(s[0]) === key(cur) ? s[1] : s[0];
      loop.push(cur);
    }
    if (loop.length >= 4) raw.push(loop);
  }
  // 闭合折线 RDP 抽稀 (eps 像素) —— 去掉 marching squares 的锯齿碎点
  const rdp = (pts, eps) => {
    const n = pts.length;
    if (n < 3) return pts;
    // ⚠️ 闭合折线首尾是同一点 → 直接用首尾当基线长度是 0, 距离全算成 0, 点全被扔掉 (0.2.39 首版 0 个字的病根)
    //   → 先找离起点最远的点, 把环劈成两段开口折线再抽稀
    if (Math.hypot(pts[n - 1][0] - pts[0][0], pts[n - 1][1] - pts[0][1]) < 1e-6) {
      let k = 1, md = -1;
      for (let i = 1; i < n - 1; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > md) { md = d; k = i; } }
      const a = rdp(pts.slice(0, k + 1), eps), b = rdp(pts.slice(k), eps);
      return a.concat(b.slice(1));
    }
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [i0, i1] = stack.pop();
      const x0 = pts[i0][0], y0 = pts[i0][1], dx = pts[i1][0] - x0, dy = pts[i1][1] - y0, L = Math.hypot(dx, dy) || 1e-6;
      let md = 0, mi = -1;
      for (let i = i0 + 1; i < i1; i++) {
        const dd = Math.abs((pts[i][0] - x0) * dy - (pts[i][1] - y0) * dx) / L;
        if (dd > md) { md = dd; mi = i; }
      }
      if (md > eps && mi > 0) { keep[mi] = 1; stack.push([i0, mi], [mi, i1]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  const loops = [];
  for (const lp of raw) {
    const closed = rdp(lp.concat([lp[0]]), 0.45);
    closed.pop();
    if (closed.length >= 3) loops.push(closed);
  }
  return loops;
}
function extrudeGlyph(ch, size, depth, N = 232, fontPx = 176) {
  const loops = glyphLoopsPx(ch, N, fontPx);
  const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const inPoly = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0])) c = !c;
    }
    return c;
  };
  const items = loops.map((p) => ({ p, a: Math.abs(area(p)) })).filter((o) => o.a > 10);
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const o of items) for (const q of o.p) { if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0]; if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1]; }
  const sc = size / Math.max(1, maxY - minY), cx0 = (minX + maxX) / 2, cy0 = (minY + maxY) / 2;
  const toPts = (p) => p.map(([px, py]) => new THREE.Vector2((px - cx0) * sc, (cy0 - py) * sc));
  // 嵌套判定: 被奇数个更大的环套住 = 孔洞; 父环 = 套住它的最小那个环
  const outers = [];
  const holesOf = new Map();
  items.forEach((o, i) => {
    let depth = 0, parent = -1, pa = Infinity;
    items.forEach((q, j) => {
      if (i === j || q.a <= o.a) return;
      if (inPoly(o.p[0], q.p)) { depth++; if (q.a < pa) { pa = q.a; parent = j; } }
    });
    o.depth = depth; o.parent = parent;
    if (depth % 2 === 0) { const sh = new THREE.Shape(toPts(o.p)); outers.push(sh); holesOf.set(i, sh); }
  });
  items.forEach((o, i) => {
    if (o.depth % 2 === 0) return;
    const sh = holesOf.get(o.parent);
    if (sh) sh.holes.push(new THREE.Path(toPts(o.p)));
  });
  const geo = new THREE.ExtrudeGeometry(outers, {
    depth, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.035, bevelSegments: 1, curveSegments: 1, steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildCastle(g, p) {
  const cream = mat(0xfff3e0, { roughness: 0.85 });
  const pink = mat(0xff9ebb, { roughness: 0.5 });
  const R = 6.5, scale = p.scale || 1;

  // 0.2.41: 门口四座小尖顶塔 (全在南墙线上, 见 CASTLE_TOWERS); 原圆弧矮墙 / 粉色拱门已拆, 正门直接用公园的绿色灯带拱门
  for (const [x, z] of CASTLE_TOWERS) {
    g.add(mesh(new THREE.CylinderGeometry(1.05, 1.2, 5.4, 24), cream, x, 2.7, z));
    g.add(mesh(new THREE.ConeGeometry(1.6, 2.6, 24), pink, x, 6.7, z));
    g.add(mesh(new THREE.SphereGeometry(0.24, 12, 10), GOLD(), x, 8.1, z));
    addWindow(g, Math.atan2(x, z), 3.4, 1.22, 0.36);
  }

  // 0.2.40 / 0.2.41: 长城式围墙 (用户: 「用正门的长城围墙把后面的游乐园全部包围起来」「整个围墙向后推进」)
  //   南墙压在园门线上 (世界 z = -27.5) —— 从绿色拱门两柱柱心 (局部 ±G.half, 墙端藏在柱子里) 往左右伸到西 / 东角 (xW / xE, 门心在 x = -3 → 局部不对称)
  //   → 沿两侧向北到北墙 (zN) → 北墙合拢; 墙身 + 垛口: 高 2.74 局部 = 世界 2.6m, 厚 0.55; 拐角 / 中途 / 北墙加小尖顶墙塔 (CASTLE_WALL_TOWERS)。
  //   ⚠️ 沿墙小圆障碍 + 墙塔障碍在 buildPlace 的 castle 分支里, 别让人穿墙。
  const G = CASTLE_GATE;
  const WL = CASTLE_WALL, wallH = WL.h, wallT = WL.t;
  // 一条直墙: (x0,z0) → (x1,z1), 墙身 + 一串垛口
  const wallRun = (x0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    const rotY = Math.atan2(-dz, dx), ux = dx / len, uz = dz / len;
    const body = mesh(new THREE.BoxGeometry(len, wallH, wallT), cream, (x0 + x1) / 2, wallH / 2, (z0 + z1) / 2);
    body.rotation.y = rotY;
    g.add(body);
    const n = Math.round(len / 0.82);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * (len / n);
      const mm = mesh(new THREE.BoxGeometry(0.46, 0.46, wallT), cream, x0 + ux * t, wallH + 0.23, z0 + uz * t);
      mm.rotation.y = rotY;
      g.add(mm);
    }
  };
  wallRun(-G.half, R, WL.xW, R);          // 南墙西段: 拱门西柱心 → 西角
  wallRun(G.half, R, WL.xE, R);           // 南墙东段: 拱门东柱心 → 东角
  wallRun(WL.xW, R, WL.xW, WL.zN);        // 西墙: 从南到北
  wallRun(WL.xE, R, WL.xE, WL.zN);        // 东墙: 从南到北
  wallRun(WL.xW, WL.zN, WL.xE, WL.zN);    // 北墙: 合拢
  // 墙塔 (四角 + 东西侧中点 + 北墙两座): 奶油圆筒 + 粉尖顶 + 金球, 比门头那四座小尖顶塔略粗高一点
  for (const [tx, tz] of CASTLE_WALL_TOWERS) {
    g.add(mesh(new THREE.CylinderGeometry(1.25, 1.5, 6.2, 20), cream, tx, 3.1, tz));
    g.add(mesh(new THREE.ConeGeometry(2.0, 2.9, 20), pink, tx, 6.2 + 1.45, tz));
    g.add(mesh(new THREE.SphereGeometry(0.3, 12, 10), GOLD(), tx, 6.2 + 2.9 + 0.12, tz));
  }

  // 0.2.44: 绿色灯带拱门 —— 旧公园 astra1-park.js 删了, 从里面挪回来自己建 (世界位置 / 尺寸 / 颜色跟原来一模一样):
  //   世界中心 = PARK_GREEN_ARCH (-3, 2.43, -27.9) → 局部 = (世界 − p) / scale → 拱心 (0, 2.43/scale, 6.079), 拱圈半径 5/scale, 管 0.24/scale;
  //   两柱在局部 x = ±(5/scale) = 门洞半宽 CASTLE_GATE.half (±5.263 → 世界 −8 / +2), 柱高 2.7 世界米;
  //   28+1 颗灯泡沿半圆排在拱圈正面 (glow 桶 → 入夜随窗面一起亮), 两根金旗杆 + 左珊瑚 / 右黄两面旗。
  //   (原版 astra1-park.js 里 y 是「公园草面 0.27」那套: 世界 y = 本地 y − 0.27; 这里直接写世界 y / scale。)
  const A = PARK_GREEN_ARCH, AR = A.r / scale, archY = A.y / scale, archZ = (A.z - p.z) / scale, archTube = A.tube / scale;
  // 0.2.45 (2027-01-02 用户:「门口那个绿色拱门有点不协调, 帮我换成粉色」): 拱圈 + 两柱从青色 0x287c80 换成粉 0xff9ebb (跟门头四座小塔同款粉)
  const archPink = mat(0xff9ebb, { roughness: 0.62 });
  const archCream = mat(0xfff0cc, { roughness: 0.72 });
  const archGold = mat(0xd7a64a, { metalness: 0.45, roughness: 0.35 });
  const archBulb = mat(0xfff1c5, { roughness: 0.5, glow: true });
  g.add(mesh(new THREE.TorusGeometry(AR, archTube, 8, 64, Math.PI), archPink, 0, archY, archZ));
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.34 / scale, 0.34 / scale, 2.7 / scale, 14), archPink, sx * AR, 1.28 / scale, archZ));
    g.add(mesh(new THREE.CylinderGeometry(0.55 / scale, 0.55 / scale, 0.35 / scale, 16), archCream, sx * AR, 0.13 / scale, archZ));
    g.add(mesh(new THREE.SphereGeometry(0.4 / scale, 14, 12), archGold, sx * AR, 2.61 / scale, archZ));
    g.add(mesh(new THREE.CylinderGeometry(0.045 / scale, 0.045 / scale, 2.7 / scale, 8), archGold, sx * AR, 4.18 / scale, archZ));
    g.add(mesh(new THREE.BoxGeometry(1.2 / scale, 0.65 / scale, 0.03 / scale),
      mat(sx < 0 ? 0xea7969 : 0xeeb951, { roughness: 0.72 }), sx * AR + 0.6 / scale, 5.13 / scale, archZ));
  }
  const bulbGeo = new THREE.SphereGeometry(1, 8, 6);
  for (let i = 0; i <= 28; i++) {
    const a = (i * Math.PI) / 28;
    const bulb = mesh(bulbGeo, archBulb, AR * Math.cos(a), archY + AR * Math.sin(a), archZ + 0.27 / scale);
    bulb.scale.setScalar(0.095 / scale);
    g.add(bulb);
  }

  // 0.2.39 / 0.2.40 (用户: 「游乐园三字能做成成立体字吗? 一个一个地放到外面的拱门上面去」「能做成圆体吗? 配色有点土」):
  //   三个【圆体立体字】沿拱圈顶一个一个排开 (中间「乐」在拱顶正中最高, 两边「游」「园」顺着弧线低一点), 字脚嵌进拱圈里, 面朝 +z (镇广场方向)。
  //   每个字单独一个网格 (ExtrudeGeometry 厚 0.4 局部 ≈ 0.38m), 双色材质 [正面奶油白, 侧面+包边彩色] (ExtrudeGeometry 的材质组: 0 = 前后盖, 1 = 侧壁),
  //   夜里靠 emissive 微微发亮; castShadow false (手机上不占阴影贴图), noBake 留实物。
  // 0.2.41: 拱圈换成了绿色灯带拱门 (PARK_GREEN_ARCH, 世界坐标) → 三个字按它的圆环重新排:
  //   局部 = (世界 − p) / scale; 该横向位置上的拱圈顶 = 拱心高 + √(半径² − 偏移²) + 管半径
  const LET = 1.62;                     // 字高 (局部) → 世界 ≈ 1.54m
  for (const { ch, face, side, dx } of CASTLE_LETTERS) {
    const lx = dx / scale;
    const ringTop = archY + Math.sqrt(Math.max(0, AR * AR - lx * lx)) + archTube;
    const faceMat = new THREE.MeshStandardMaterial({ color: face, roughness: 0.5, emissive: face, emissiveIntensity: 0.2 });
    const sideMat = new THREE.MeshStandardMaterial({ color: side, roughness: 0.42, emissive: side, emissiveIntensity: 0.34 });
    const m = new THREE.Mesh(extrudeGlyph(ch, LET, 0.4), [faceMat, sideMat]);
    m.position.set(lx, ringTop + LET / 2 - 0.1, archZ + 0.16);
    m.castShadow = false; m.receiveShadow = false;
    m.userData.noBake = true;
    g.add(m);
  }

  // 气球 (系在拱门两根柱子外侧 —— ⚠️ 别挂到拱门洞里 / 蘑菇顶前面): 0.2.39 拱门加宽后挪到两根柱子外面 (前塔 +z 一侧)
  const balloonColors = [0xff8fb1, 0x8fd3ff, 0xffe08a];
  const balloons = [[-9.0, 5.1, 2.2], [9.0, 5.1, 2.2], [-9.0, 6.65, 1.2]];      // 0.2.41: 门塔挪到 ±9.0 → 气球跟着挂到新门塔前
  balloons.forEach(([bx, by, sl], i) => {
    g.add(mesh(new THREE.SphereGeometry(0.55, 14, 12), mat(balloonColors[i], { roughness: 0.35 }), bx, by, R + 1.55));
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, sl, 6), mat(0xffffff), bx, by - 0.55 - sl / 2, R + 1.55));
  });

  // 小木牌「游乐场」: 挂在正面右边那座门塔上 (正对 +z; 0.2.39 门塔挪到 (6.85, 6.5) 后跟着挪)
  const holder = new THREE.Group();
  holder.position.set(9.0, 3.3, 6.5);        // 0.2.41: 右门塔挪到 (9.0, 6.5) → 牌子跟着挪
  const pl = addPlaque(holder, '游乐场', 'rose', 2.0, 0.96);
  pl.position.set(0, 0, 1.24);
  g.add(holder);
}

// ================================================================ 新家 (0.2.25): 薄荷绿华夫瓦洋楼 + 门前小院入口
//   · 造型按效果图量过 (正面: 主体面宽 446px ↔ 9.4m, 山墙尖 462px ↔ 9.74m, 1px ≈ 2.1cm):
//     十字山墙 (脊朝门, 罩住露台和门廊) + 两层左翼 + 主屋脊 + 门廊两根奶油石柱托檐 + 二楼露台
//     + 腰线披檐一圈 + 前 / 后坡老虎窗 + 石砌烟囱冒烟 + 贴着露台栏杆 / 门廊柱长的藤蔓。
//   · 贴图在 mushroom-town/tex/*.webp (1024 方图, 无缝平铺): 表面细节靠贴图 + 现算法线图 (512px Sobel, 环绕),
//     粗糙度按材质分: 华夫瓦 0.75 (哑光微糙, 夜里不再塑料反光), 木头 0.84, 石头 0.88。
//   · 贴图网格不能走烘焙 (collectItems 只认材质单色, 会把贴图抹掉) → userData.noBake, 按材质合并。
//   · 位置 (0.2.25): 退到主路西边后方绿地 (x = -32, 台阶前留约 15m 深的院坝), 门正对主路 (world +x), 朝向摆正。
//     房子本地 +z = 正面/门, 本地 -x = 站在门口看过去的左手边 (两层左翼), 本地 +x = 右手边。
//     ⚠️ 门 / 前山墙中线在本地 x = 0 (不是房子几何中心): 主体面宽 9.4 → XL = -5.95, XR = 3.45。
//   · 不包园: 院子四周敞开, 只做门前石板路 + 入口两侧各 3 块饼干围栏 + 2 根奶油顶灯柱。
//     院子预留地 + 门前通道里不摆镇上的随机花草 / 棒棒糖 (见 buildHomeSite)。
// 0.2.46: 老华夫洋楼回归, 并放大到原来蜂蜜华夫小屋院子的占地 (用户: 「把原来的房子放大, 放到这个这么大的面积, 我发现原来那个有点小」)
const HOME = {
  // 0.2.46: scale 1.0 → 1.4 (房体面宽 9.4→13.2, 进深 5.0→7.0, 山墙尖 9.74→13.64; 房体世界 z 11.47~24.63, 披檐 11.05~25.05)。
  //   approachDist 跟着 ×scale: 门口站位 = HOME.x + 6.4×1.4 = -23.04 (台阶前缘 -24.55 外 1.5m)。
  x: -32, z: 16.3, rot: 0, scale: 1.4, approachDist: 6.4,
  bodyCx: -1.25,                                               // 主体中心在本地 x (门 / 前山墙中线 = 0; 主体面宽 9.4 → XL = -5.95, XR = 3.45) —— 近景机位按它居中
  // 0.2.46: 新家预留地 = 放大后的旧洋楼 + 房侧六人餐桌 / 炭烤炉 (z 5.6~11) + 房侧秋千 (z 26.2~31.4) → 随机花草 / 棒棒糖 / 奶油花边让开
  yard: { x0: -39.8, x1: -15.8, z0: 5.6, z1: 32.2 },
  walk: { x0: -18.0, x1: -1.5, z0: 14.35, z1: 18.25 },       // 门前通道: 石板路 + 入口围栏 + 灯柱 (主路西沿 → 彩色石板路那头); 也让路边的奶油花边让开
  // 石板路中线 (世界坐标): 主路西沿 → 彩色石板路第一块 (0.2.46 路尾 -16.9 → -14.7, 压进最后一块彩砖下面接上)
  path: [[-1.7, 16.55], [-4.3, 16.48], [-8.0, 16.38], [-12.5, 16.3], [-14.7, 16.3]],
  pathW: 1.5,
  // 入口围栏 (世界坐标线段 [x1, z1, x2, z2]): 石板路两侧各 3 块板 (每块 0.78m 宽 = 1 格围栏贴图)。
  //   以后想延长 / 围成整圈: 往这里加线段就行, 板块自动按长度平分。
  fences: [
    [-5.08, 15.04, -2.74, 15.04],
    [-5.08, 17.56, -2.74, 17.56],
  ],
  lampPosts: [[-2.44, 15.04], [-2.44, 17.56]],             // 入口两根奶油顶灯柱 (围栏靠路那一端)
};
/** 新家预留地 / 门前通道: 随机花草、棒棒糖、路边奶油花边要让开 */
function inHomeClear(x, z) {
  const a = HOME.yard, b = HOME.walk;
  return (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) || (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
}
/** 新家障碍圆: [本地 x, 本地 z, 世界半径] —— 主体 (9.4×5.0, 中心在本地 x = -1.25) 用网格铺满, 门廊 / 台阶另补 */
const HOME_OBSTACLES = [];
for (let lx = -5.0; lx <= 3.01; lx += 1.6) for (const lz of [-1.45, 0, 1.45]) HOME_OBSTACLES.push([lx, lz, 1.6]);
for (const lx of [-1.9, -0.65, 0.65, 1.9]) HOME_OBSTACLES.push([lx, 3.55, 1.1]);     // 门廊平台 (x ±2.9, z 2.5~4.4)。试过 3.4 / 1.3 想把平台堵死, 实测反而把「目标点设在房子肚子里」时的落点从墙外 0.12m 推进墙里 0.39m → 退回原值
for (const lx of [-1.3, 0, 1.3]) HOME_OBSTACLES.push([lx, 4.8, 0.72]);

// ------------------------------------------------------------ 0.2.46 新家院子: 蜂蜜小屋留下的三件 (餐桌 + 炭烤炉 + 彩色石板路)
/**
 * 0.2.43 曾把「糖糖的蜂蜜华夫小屋」整栋接进新家; 0.2.46 用户撤回 (嫌小屋丑, 要恢复原来的房子和家具), 只留下院子里的三件搬进旧洋楼的院子:
 *   ① 六人长桌 + 格纹桌旗 + 6 把原木软垫餐椅   ② 翻盖炭烤炉   ③ 门口彩色石板路 16 块
 *   · ① ② 的几何数据在 home-extras.js (离线从素材包生成器 house.js 抽出, 按顶点色量化); 摆放 / 缩放 / 障碍在这里 + buildHomeYard()。
 *   · ③ 是 16 块扁方砖, 参数跟模型 garden 层一样 (本地米 × 0.8): 进深 0.72→0.576, 间距 0.791→0.6328; 直接 BoxGeometry 摆, 走 buildHomeEntrance 进烘焙。
 *   · 位置: 旧房放大后 (HOME.scale 1.4) 房体在 z 11.47~24.63, 台阶前缘 x -24.55:
 *       - z < 11 那一侧是房侧院地 → 餐桌 (-21.6, 9.4) + 烤炉 (-24.4, 6.7) (缩放 0.8, 朝向 yaw π/2: 本地 x → 世界 -z, 世界 x = 组.x + lz×0.8, 世界 z = 组.z − lx×0.8);
 *       - z > 26 那一侧是旧秋千 (SWING, x = -32, z = 28.8);
 *       - 门口: 彩色石板路从台阶前 (-24.2) 一路铺到 -14.7, 接上镇上的旧石板路 (HOME.path 路尾 -14.7)。
 */
const HOME_YARD = {
  scale: 0.8,
  dining: { x: -21.6, z: 9.4, yaw: Math.PI / 2 },       // 六人长桌 + 6 把椅子 整体中心 (世界占地 x -22.89~-20.31, z 8.04~10.76)
  grill: { x: -24.4, z: 6.7, yaw: Math.PI / 2 },        // 炭烤炉 (世界占地 x -25.14~-23.66, z 6.07~7.34)
  // 彩色石板路 (16 块): 第 i 块中心 x = x0 + i×dx, z = z0 − wobbleZ×sin(i×phase); yaw = π/2 + wobbleYaw×sin(i×phase); 颜色 i 偶 / 奇交替
  //   w = 横向 (本地 x → 世界 z, 跨着路摆) / d = 行进方向 (本地 z → 世界 x); 顶面 y ≈ 0.076, 比旧石板路 (0.06) 略高
  slabs: { x0: -24.2, z0: 16.3, dx: 0.6328, wobbleZ: 0.152, wobbleYaw: 0.06, phase: 0.44, n: 16,
           w: 1.4712, h: 0.0608, d: 0.576, y: 0.0456, colors: [0xf2d6aa, 0xe8bc92] },
};
let homeYardGroup = null, homeYardInfo = null;     // ① ② 的组 (bakeAll 之后挂 scene) / 信息 (探针用)

// ---- 贴图 / 材质 (贴图只加载一次; 法线图等贴图到了再挂上)
/** 由贴图亮度现算法线图 (Sobel, 环绕采样, three.js 约定 R = -dh/du, G = -dh/dv): 瓦楞 / 石缝 / 木纹的凹凸都从这儿来 */
function homeNormalFromImage(img, S = 512) {
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const cg = c.getContext('2d');
  cg.drawImage(img, 0, 0, S, S);
  const src = cg.getImageData(0, 0, S, S).data;
  let h = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) h[i] = (0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2]) / 255;
  for (let pass = 0; pass < 2; pass++) {                 // 3×3 盒式模糊 ×2: 抹掉贴图自带的高光噪点, 只留大起伏
    const o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += h[((y + dy + S) % S) * S + ((x + dx + S) % S)];
      o[y * S + x] = s / 9;
    }
    h = o;
  }
  const out = cg.createImageData(S, S), p = out.data, K = 10;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * 0.5;
    const dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * 0.5;      // 画布 y 朝下 → v 朝上
    let nx = -dx * K, ny = dy * K, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4;
    p[i] = (nx * 0.5 + 0.5) * 255; p[i + 1] = (ny * 0.5 + 0.5) * 255; p[i + 2] = (nz * 0.5 + 0.5) * 255; p[i + 3] = 255;
  }
  cg.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** 0.2.29: 手机上把贴图缩到 max 像素 (换掉 t.image → GPU 按新尺寸上传, 显存按 4 倍省) */
function shrinkTexImage(t, max) {
  const img = t.image;
  if (!img || !img.width || img.width <= max) return false;
  const w = max, h = Math.max(1, Math.round(img.height * max / img.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  t.image = c;
  t.needsUpdate = true;
  return true;
}
const homeTexCache = {};
function homeTex(name) {
  let e = homeTexCache[name];
  if (e) return e;
  e = homeTexCache[name] = { tex: null, nrm: null, users: [], ready: false };
  e.tex = new THREE.TextureLoader().load('./tex/' + name + '.webp', (t) => {
    try {
      /**
       * 0.2.29 手机降负 (用户 2026-12-31 iPhone 11:「频繁缩放旋转看小屋就闪退, 不频繁就只是卡顿」)
       *   这 9 张 webp 全是 1024²(有一张 1536×1024), 在 412pt 宽的手机屏上一张要铺 6.3 米墙 →
       *   每米 162 像素, 而屏幕实际只需要约 25 像素/米, 多出 6 倍纯属白烧显存。
       *   9 张合计 10 MP ≈ 51 MB, 降到 512² 后 ≈ 13 MB。iPhone 11 (4GB) 上这就是「缩放旋转 = 整屏重绘
       *   → 显存不够 → 被系统杀掉」的根源, 而桌面保留原图 (大屏近看确实能看出差别)。
       */
      if (TOUCH_ONLY) shrinkTexImage(t, 512);
      e.nrm = homeNormalFromImage(t.image, TOUCH_ONLY ? 256 : 512);
    } catch (err) { e.nrm = null; }
    e.ready = true;
    for (const m of e.users) {
      if (e.nrm) { m.normalMap = e.nrm; m.needsUpdate = true; }
    }
  });
  e.tex.wrapS = e.tex.wrapT = THREE.RepeatWrapping;
  e.tex.colorSpace = THREE.SRGBColorSpace;
  e.tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return e;
}

const homeMatCache = {};
/** 贴图材质: color 乘在贴图上 (门压深 / 台阶调亮); normal = 法线强度 (传 0 = 不要法线图, 花用) */
function homeMat(name, opts = {}) {
  const key = name + '|' + [opts.color ?? '', opts.rough ?? '', opts.metal ?? '', opts.normal ?? '', opts.side ?? '', opts.alphaTest ?? ''].join('|');
  if (homeMatCache[key]) return homeMatCache[key];
  const e = homeTex(name);
  const m = new THREE.MeshStandardMaterial({
    map: e.tex, color: opts.color ?? 0xffffff,
    roughness: opts.rough ?? 0.78, metalness: opts.metal ?? 0,
    side: opts.side ?? THREE.FrontSide,
    transparent: false, alphaTest: opts.alphaTest ?? 0,
  });
  if (opts.alphaTest) { m.transparent = true; m.depthWrite = true; }
  const ns = opts.normal ?? 0.6;
  if (ns > 0) {
    m.normalScale.set(ns, ns);
    if (e.ready && e.nrm) m.normalMap = e.nrm;
    else e.users.push(m);
  }
  homeMatCache[key] = m;
  return m;
}

// ---- 贴图网格合并: parent → material → 几何体数组 (每个材质最后并成 1 个 noBake 网格)
const homeBatches = new Map();
const _hm = new THREE.Matrix4(), _hq = new THREE.Quaternion(), _he = new THREE.Euler(), _hv = new THREE.Vector3(), _hs = new THREE.Vector3();
function homeAdd(parent, material, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (x || y || z || rx || ry || rz || sx !== 1 || sy !== 1 || sz !== 1) {
    _hm.compose(_hv.set(x, y, z), _hq.setFromEuler(_he.set(rx, ry, rz)), _hs.set(sx, sy, sz));
    geo.applyMatrix4(_hm);
  }
  let per = homeBatches.get(parent);
  if (!per) { per = new Map(); homeBatches.set(parent, per); }
  if (!per.has(material)) per.set(material, []);
  per.get(material).push(geo);
  return geo;
}
function mergeTexGeos(list) {
  let vCount = 0, iCount = 0;
  for (const g of list) {
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, vo * 3); nor.set(n.array, vo * 3);
    if (u) uv.set(u.array, vo * 2);
    if (g.index) { const s = g.index.array; for (let i = 0; i < s.length; i++) idx[io + i] = s[i] + vo; io += s.length; }
    else { for (let i = 0; i < p.count; i++) idx[io + i] = vo + i; io += p.count; }
    vo += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
/** 把 parent 攒下的贴图几何按材质并成网格挂上去 (花 = 透明贴图: 只收阴影不投阴影, 免得打出方块影子) */
function homeFlush(parent, cast = true) {
  const per = homeBatches.get(parent);
  if (!per) return;
  for (const [material, geos] of per) {
    const m = new THREE.Mesh(mergeTexGeos(geos), material);
    m.castShadow = cast && !(material.alphaTest > 0);
    m.receiveShadow = true;
    m.userData.noBake = true;
    parent.add(m);
  }
  homeBatches.delete(parent);
}

// ---- 带 UV 的几何体工具: u / v 一格 = uM / vM 米
function texBoxGeo(w, h, d, uM = 1, vM = 1, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];      // 面顺序: +x -x +y -y +z -z
  const u0 = opts.u0 ?? 0, v0 = opts.v0 ?? 0;
  for (let f = 0; f < 6; f++) {
    const du = dims[f][0], dv = dims[f][1];
    const swap = opts.swap && opts.swap.indexOf(f) >= 0;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
      if (swap) uv.setXY(i, (v * dv) / uM + u0, (u * du) / vM + v0);
      else uv.setXY(i, (u * du) / uM + u0, (v * dv) / vM + v0);
    }
  }
  return geo;
}
function texCylGeo(rTop, rBot, len, uRep = 1, vRep = 1, seg = 16, open = false) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, open);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRep, uv.getY(i) * vRep);
  return geo;
}
/** 山墙三角棱柱: 底 yBase, 尖 apexY, 半宽 halfW, 厚 depth (沿 z 居中), 贴图按 tile 米一格 */
function gableGeo(halfW, yBase, apexY, depth, tile = 1) {
  const h = depth / 2, pos = [], nor = [], uv = [], idx = [];
  const v = (x, y, z, nx, ny, nz, u, w) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, w); return pos.length / 3 - 1; };
  for (const s of [1, -1]) {          // 前 (+z) / 后 (-z) 两个三角面
    const z = s * h;
    const a = v(-halfW, yBase, z, 0, 0, s, 0, 0), b = v(halfW, yBase, z, 0, 0, s, (halfW * 2) / tile, 0),
      c = v(0, apexY, z, 0, 0, s, halfW / tile, (apexY - yBase) / tile);
    if (s > 0) idx.push(a, b, c); else idx.push(a, c, b);
  }
  const sl = Math.hypot(halfW, apexY - yBase);
  for (const s of [1, -1]) {          // 两个斜面 (压在屋顶板下面)
    const nx = s * (apexY - yBase) / sl, ny = halfW / sl;
    const a = v(0, apexY, s * h, nx, ny, 0, 0.5, 1), b = v(s * halfW, yBase, h, nx, ny, 0, 0, 0),
      c = v(s * halfW, yBase, -h, nx, ny, 0, depth / tile, 0), d = v(0, apexY, -s * h, nx, ny, 0, 0.5 + depth / tile, 1);
    if (s > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/**
 * 屋面板: 任意平面多边形 pts ([x,y,z], 凸) 沿法线反方向加厚 t。
 * UV: u 沿 uDir (水平, 顺着檐口), v 沿 vDir (上坡方向), 原点 o, 一格 = uvM 米
 *   → 贴图里的滴糖顺着坡往下淌 (v 越大越靠屋脊), 瓦片一格一格对齐。
 */
function roofSlabGeo(pts, t, uvM, uDir, vDir, o) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
  let P = pts;
  if (ny < 0) { P = pts.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }      // 统一成从上面看逆时针
  const pos = [], nor = [], uv = [], idx = [];
  const vert = (x, y, z, ax, ay, az, u, v) => { pos.push(x, y, z); nor.push(ax, ay, az); uv.push(u, v); return pos.length / 3 - 1; };
  const U = (p) => ((p[0] - o[0]) * uDir[0] + (p[1] - o[1]) * uDir[1] + (p[2] - o[2]) * uDir[2]) / uvM;
  const V = (p) => ((p[0] - o[0]) * vDir[0] + (p[1] - o[1]) * vDir[1] + (p[2] - o[2]) * vDir[2]) / uvM;
  const top = P.map((p) => vert(p[0], p[1], p[2], nx, ny, nz, U(p), V(p)));
  for (let i = 1; i < top.length - 1; i++) idx.push(top[0], top[i], top[i + 1]);
  const bot = P.map((p) => vert(p[0] - nx * t, p[1] - ny * t, p[2] - nz * t, -nx, -ny, -nz, U(p), V(p)));
  for (let i = 1; i < bot.length - 1; i++) idx.push(bot[0], bot[i + 1], bot[i]);
  let run = 0;
  for (let i = 0; i < P.length; i++) {                                           // 侧边 (瓦厚)
    const a = P[i], b = P[(i + 1) % P.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], el = Math.hypot(ex, ey, ez);
    if (el < 1e-4) continue;
    const ox = (ey * nz - ez * ny) / el, oy = (ez * nx - ex * nz) / el, oz = (ex * ny - ey * nx) / el;
    const u1 = run / uvM, u2 = (run + el) / uvM, vt = t / uvM;
    const q = [
      vert(a[0], a[1], a[2], ox, oy, oz, u1, 0),
      vert(a[0] - nx * t, a[1] - ny * t, a[2] - nz * t, ox, oy, oz, u1, vt),
      vert(b[0] - nx * t, b[1] - ny * t, b[2] - nz * t, ox, oy, oz, u2, vt),
      vert(b[0], b[1], b[2], ox, oy, oz, u2, 0),
    ];
    idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    run += el;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** 石板路: 沿折线 (世界坐标) 生成平滑带状网格, UV = 真实米数 / tile */
function homePathGeo(points, width, y, tile = 1.15) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal', 0.5);
  const N = 26, pts = curve.getSpacedPoints(N);
  const pos = [], nor = [], uv = [], idx = [];
  let len = 0;
  for (let i = 0; i <= N; i++) {
    const p = pts[i], t = curve.getTangentAt(i / N);
    const nx = -t.z, nz = t.x;      // 左法线
    if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
    for (const s of [-1, 1]) {
      pos.push(p.x + nx * s * width / 2, y, p.z + nz * s * width / 2);
      nor.push(0, 1, 0);
      uv.push(len / tile, (s * width / 2) / tile + 0.5);
    }
    // ⚠️ 0.2.25: 原来 (a, a+2, a+1, a+1, a+2, a+3) 的三角形是【朝下】的 → 整条石板路被背面剔除, 从来没画出来过
    //   (只在地上留了一条 1.5 米宽的影子)。反过来才是朝上。
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** 多边形棱柱 (XY 轮廓点 [[x,y],...], 沿 z 居中, 厚 depth; 贴图按 tile 米一格): 正面异形墙 / 山墙端用 */
function homePrismGeo(pts, depth, tile = 2.2) {
  const shape = new THREE.Shape();
  pts.forEach(([x, y], i) => { if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -depth / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  return geo;
}
// ---- 拱形发光窗 (正面 / 侧面 / 老虎窗通用): (x, y, z) 是窗底中心, ry 绕 Y 转 (0 = 朝 +z)
//   窗面 / 窗棂走烘焙 (glow 桶 → 夜里亮暖灯), 奶油色窗套 + 窗台 + 拱券 + 扇形窗棂
function addArchWindow(parent, x, y, z, ry, o = {}) {
  const w = o.w ?? 1.1, hr = o.hr ?? 0.95, r = w / 2;
  const fr = o.frame ?? mat(0xfff1dc, { roughness: 0.72 });        // 窗套 (奶油)
  const fr2 = o.frame2 ?? mat(0xe9c896, { roughness: 0.66 });      // 外圈线脚 (深一点的奶油)
  const glow = mat(0xffdf96, { roughness: 0.3, glow: true });      // 窗面: 白天暖黄, 入夜亮起来
  const wg = new THREE.Group();
  wg.position.set(x, y, z); wg.rotation.y = ry;
  // 窗套底板 (比窗洞大一圈): 下方矩形 + 上方半圆
  wg.add(mesh(new THREE.BoxGeometry(w + 0.2, hr + 0.02, 0.05), fr2, 0, hr / 2, 0.012));
  wg.add(mesh(new THREE.CircleGeometry(r + 0.1, 22), fr2, 0, hr, 0.012));
  // 窗面 (矩形 + 半圆拱) —— ⚠️ 0.2.25: 原来在 z = 0.034, 被窗套底板 (盒厚 0.05, 正面在 0.037) 挡在里面 →
  //   矩形那半边从来没亮过 (夜里只有半圆拱发光, 白天是底板的深奶油色)。挪到 0.042 才在底板前面。
  wg.add(mesh(new THREE.PlaneGeometry(w, hr), glow, 0, hr / 2, 0.042));
  wg.add(mesh(new THREE.CircleGeometry(r, 22, 0, Math.PI), glow, 0, hr, 0.042));
  // 窗棂: 中挺 + 横档 + 拱内两根斜棂
  wg.add(mesh(new THREE.BoxGeometry(0.07, hr + r * 0.96, 0.07), fr, 0, (hr + r * 0.96) / 2, 0.07));
  wg.add(mesh(new THREE.BoxGeometry(w, 0.065, 0.07), fr, 0, hr * 0.56, 0.07));
  if (!o.noBars) {
    for (const a of [Math.PI / 4, Math.PI * 3 / 4]) {
      bar(wg, [0, hr, 0.07], [Math.cos(a) * r * 0.99, hr + Math.sin(a) * r * 0.99, 0.07], 0.032, fr);
    }
    if (w > 1.05) {                                 // 大窗再加两根竖棂, 像参考图的大花窗
      for (const sx of [-1, 1]) wg.add(mesh(new THREE.BoxGeometry(0.055, hr, 0.065), fr, sx * w * 0.27, hr / 2, 0.07));
    }
  }
  // 两边边框 + 拱券 + 窗台 + 拱顶小楔石
  for (const sx of [-1, 1]) wg.add(mesh(new THREE.BoxGeometry(0.085, hr + 0.04, 0.12), fr, sx * (r + 0.035), (hr - 0.02) / 2, 0.075));
  const ring = mesh(new THREE.TorusGeometry(r + 0.04, 0.06, 8, 26, Math.PI), fr, 0, hr, 0.075);
  wg.add(ring);
  if (!o.noSill) wg.add(mesh(new THREE.BoxGeometry(w + 0.42, 0.1, 0.22), fr2, 0, -0.045, 0.1));
  wg.add(mesh(new THREE.BoxGeometry(0.15, 0.16, 0.1), fr2, 0, hr + r + 0.06, 0.085));
  parent.add(wg);
  return wg;
}

/** 花丛 sprite: 交叉的透明贴图 (无尽夏 / 朱丽叶 整丛) — 按材质并进同一个网格; size = 高度 (米), 底边中点在 (x, y, z) */
const HOME_FLOWER_ASP = { 'roses-juliet': 1536 / 1024, 'hydrangea': 1024 / 1064, 'juliet': 1024 / 1064 };
function homeFlower(parent, matName, x, y, z, size, n = 2, rot = 0) {
  const m = homeMat(matName, { rough: 0.82, normal: 0, alphaTest: 0.42, side: THREE.DoubleSide });
  const asp = HOME_FLOWER_ASP[matName] || 1;
  for (let i = 0; i < n; i++) {
    const geo = new THREE.PlaneGeometry(size * asp, size);
    geo.translate(0, size / 2, 0);                                   // 轴心挪到底边
    homeAdd(parent, m, geo, x, y, z, 0, rot + (i * Math.PI) / n, 0);
  }
}

// ---- 藤蔓: 沿折线长一根茎 + 双面小菱形叶 + 零星小花球
//   ⚠️ 用本地种子随机数, 不动全局 rnd() —— 动了全镇花草 / 棒棒糖的位置会全部重排
let vineSeed = 20261230;
const vr = () => (vineSeed = (vineSeed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const homeLeafGeo = (() => {                       // 一片叶子 = 两片三角拼的菱形, 正反两面各一份 (烘焙材质是单面的)
  const P = [[-0.5, 0, 0], [0, 0.5, 0.1], [0.5, 0, 0], [0, -0.5, 0]], pos = [], nor = [], idx = [];
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (const p of P) { pos.push(p[0], p[1], p[2] * s); nor.push(0, 0, s); }
    if (s > 0) idx.push(o, o + 2, o + 1, o, o + 3, o + 2); else idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
})();
const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vC = new THREE.Vector3(), _vD = new THREE.Vector3(), _vE = new THREE.Vector3();
/**
 * 藤蔓: pts = 折线控制点 (本地坐标); vm = { stem, leaf, leaf2, flowers[] } 材质;
 *   out = 叶子大致朝外的方向 [x,y,z] 或 (pt) => [x,y,z]; leafStep = 每隔多远长一节; flowerRate = 开小花的概率
 */
function homeVine(g, pts, vm, o = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const L = curve.getLength();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(6, Math.round(L / 0.14)), o.r ?? 0.026, 5, false), vm.stem));
  const n = Math.max(3, Math.round(L / (o.leafStep ?? 0.17)));
  const pt = _vA, tan = _vB, out = _vC, tip = _vD, nrm = _vE;
  const m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), bx = new THREE.Vector3();
  const outOf = typeof o.out === 'function' ? o.out : () => o.out || [0, 0, 1];
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, (i + 0.2 + vr() * 0.7) / n);
    curve.getPointAt(t, pt); curve.getTangentAt(t, tan);
    const ov = outOf(pt); out.set(ov[0], ov[1], ov[2]);
    for (let k = 0; k < 2; k++) {                                   // 每节 2 片叶: 叶尖顺着茎往外倒, 叶面大致朝外
      tip.set(vr() - 0.5, vr() - 0.5, vr() - 0.5).addScaledVector(tan, 0.55).addScaledVector(out, 0.3).normalize();
      nrm.set(vr() - 0.5, vr() - 0.5, vr() - 0.5).multiplyScalar(1.1).add(out).normalize();
      nrm.addScaledVector(tip, -nrm.dot(tip)).normalize();
      bx.crossVectors(tip, nrm);
      const len = (o.leafSize ?? 0.2) * (0.7 + vr() * 0.7), wid = len * (0.55 + vr() * 0.25);
      m4.makeBasis(bx, tip, nrm).scale(sc.set(wid, len, 1)).setPosition(pt.x + tip.x * len * 0.42 + nrm.x * 0.03, pt.y + tip.y * len * 0.42 + nrm.y * 0.03, pt.z + tip.z * len * 0.42 + nrm.z * 0.03);
      const m = new THREE.Mesh(homeLeafGeo, (i + k) % 3 ? vm.leaf : vm.leaf2);
      m.applyMatrix4(m4);
      g.add(m);
    }
    if (vm.flowers && vr() < (o.flowerRate ?? 0.34)) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.055 + vr() * 0.035, 7, 5), vm.flowers[Math.floor(vr() * vm.flowers.length)]);
      f.position.copy(pt).addScaledVector(out, 0.07);
      f.scale.set(1, 1, 0.8);
      g.add(f);
    }
  }
}

/**
 * 新家: 薄荷绿华夫瓦洋楼 (贴图模型) —— 0.2.25 按效果图重做 (面宽 6.9 → 9.4, 细长竹筒楼 → 宽舒洋楼)
 *   前十字山墙 (脊朝门, 罩住露台和门廊) + 两层左翼 + 主屋脊 + 门廊 (两根奶油石柱托檐) + 二楼露台
 *   + 腰线披檐一圈 + 前 / 后坡老虎窗 + 石砌烟囱 + 藤蔓。
 *   本地坐标: x = 0 是门和前山墙的中线, +z 朝路 (正面), -x 是左翼, +x 到右墙 (右条只有 0.98m 宽)。
 *   设计尺寸 (米): 面宽 9.4, 进深 5.0, 石基 0.68, 墙顶 6.49, 主屋脊 8.85, 山墙尖 9.74, 烟囱顶 9.5 + 烟。
 */
function buildHomeHouse(g) {
  // ---- 材质: 贴图材质 (墙 / 瓦 / 石材 / 木作 / 门) 走 homeAdd 合并; 小件照旧用 mat() 走烘焙, glow 桶入夜亮
  const mint = homeMat('wall-mint', { rough: 0.84, normal: 0.35 });
  const stone = homeMat('stone-masonry', { rough: 0.88, normal: 0.9 });
  const stoneL = homeMat('stone-masonry', { rough: 0.82, normal: 0.8, color: 0xfff7ec });
  const roof = homeMat('roof-caramel', { rough: 0.75, normal: 1.5 });              // 0.2.25: 0.34 → 0.75 哑光微糙, 夜里不再塑料反光
  const roofD = homeMat('roof-caramel', { rough: 0.75, normal: 1.5, color: 0xf0dcc8 });
  const wood = homeMat('wood-plank', { rough: 0.84, normal: 0.5 });
  const woodL = homeMat('wood-plank', { rough: 0.8, normal: 0.5, color: 0xfff2e0 });
  const doorD = homeMat('wood-plank', { rough: 0.68, normal: 0.5, color: 0xcaa07c });
  const honey = mat(0xdfa046, { roughness: 0.42 });          // 淋面焦糖 / 蜂蜜色圆饰条
  const honeyD = mat(0xc9862f, { roughness: 0.46 });
  const cream = mat(0xfff1dc, { roughness: 0.72 });          // 奶油白
  const creamD = mat(0xf1d6ae, { roughness: 0.7 });
  const railM = mat(0xe8c595, { roughness: 0.74 }), railTop = mat(0xc99659, { roughness: 0.6 });
  const winGlow = mat(0xffd98a, { roughness: 0.3, glow: true });
  const leaf = mat(0x4a8f3e, { roughness: 0.85 }), leafD = mat(0x3c7a38, { roughness: 0.85 });
  const roseA = mat(0xff9dbb, { roughness: 0.7 }), roseB = mat(0xc79cf0, { roughness: 0.7 }), roseC = mat(0xfff0f6, { roughness: 0.7 });
  const smokeM = mat(0xffffff, { roughness: 1 });
  const vm = { stem: leafD, leaf, leaf2: leafD, flowers: [roseA, roseB, roseC] };
  const S = (geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = mesh(geo, material, x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  const UP = new THREE.Vector3(0, 1, 0), DV = new THREE.Vector3();

  // ---- 尺寸 (米)
  const XL = -5.95, XR = 3.45, HD = 2.5, HB = -2.5, W = XR - XL, D = HD - HB, XC = (XL + XR) / 2;
  const FL = 0.68, WT = 0.24;
  const EY = 6.49, MR = 8.85, KM = (MR - EY) / HD;                     // 主屋面 y = MR - KM·|z| (43.4°)
  const OV = 0.45, EZ = HD + OV, EY2 = MR - KM * EZ;                  // 檐口 z = 2.95 / y = 6.06
  const OVG = 0.3, MX0 = XL - OVG, MX1 = XR + OVG;                    // 山墙端出挑
  const GW = 2.47, AY = 9.74, KG = 1.168;                             // 前十字山墙: 半宽 / 尖 / 坡度 (49.4°)
  const GWX = 3.16, GEY = AY - KG * GWX;                              // 山墙檐口半宽 3.16 / 檐口高 6.05
  const GZ1 = HD + 1.45, GT = 0.26, RT = 0.28;                        // 山墙屋顶前缘 z = 3.95 / 山墙瓦厚 / 主瓦厚
  const DX = (AY - MR) / KG;                                          // 山墙屋面与主屋脊交点 |dx| = 0.76
  const ZV = (KG * GWX - (AY - MR)) / KM, YV = MR - KM * ZV;          // 谷线落到檐口处 z = 2.96 / y = 6.05
  const BELT0 = 4.2, BELT1 = 4.52;                                    // 奶油腰线
  const PR_T = 4.2, PR_S = 0.40, PR_Z = HD + 1.9, PR_X = 3.04, PR_Y = PR_T - PR_S * 1.9;      // 门廊雨棚: 墙边 4.20 → 前缘 z = 4.4 / y = 3.44
  const PT_OV = 0.95, PT_S = 0.78, PT_Y = PR_T - PT_S * PT_OV;        // 腰线披檐: 出挑 0.95 → 檐口 3.46
  const BAL = 4.64, BAL_Z = HD + 1.25, BAL_X = 2.69;                  // 露台: 楼板顶 / 前缘 / 半宽
  const UVM = 1.5;                                                    // 屋面贴图一格 1.5m (= 3 块华夫瓦, 每块 0.5m; 旧版 2.4 → 每块 0.8m 太大)

  /** 檐口: 蜂蜜圆条 (a→b 是檐口线; 蜂蜜滴已按用户要求全部删除, 只留圆条) */
  const eaveRun = (a, b, o = {}) => {
    const r = o.r ?? 0.12, len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const c = mesh(new THREE.CylinderGeometry(r, r, len, 10), honey, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    c.quaternion.setFromUnitVectors(UP, DV.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize());
    g.add(c);
    void o;
  };
  /** 壁灯: 灯架装在朝 +z 的墙面上 (墙面 z = wz), (x, y) 是灯罩中心; ry 把整盏灯转到侧墙 / 后墙 */
  const wallLamp = (x, y, wz, s = 1, ry = 0) => {
    const L = new THREE.Group();
    L.position.set(x, y, wz); L.rotation.y = ry; L.scale.setScalar(s);
    L.add(mesh(new THREE.BoxGeometry(0.14, 0.26, 0.05), honeyD, 0, 0.16, 0.025));
    L.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.26), honeyD, 0, 0.26, 0.13));
    const capO = mesh(new THREE.SphereGeometry(0.19, 10, 8), honeyD, 0, 0.2, 0.24); capO.scale.set(1, 0.55, 1); L.add(capO);
    const cone = mesh(new THREE.ConeGeometry(0.2, 0.16, 4), honeyD, 0, 0.1, 0.24); cone.rotation.y = Math.PI / 4; L.add(cone);
    L.add(mesh(new THREE.BoxGeometry(0.21, 0.3, 0.21), winGlow, 0, -0.12, 0.24));
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) L.add(mesh(new THREE.BoxGeometry(0.03, 0.32, 0.03), honeyD, cx * 0.11, -0.12, 0.24 + cz * 0.11));
    L.add(mesh(new THREE.BoxGeometry(0.25, 0.04, 0.25), honeyD, 0, -0.29, 0.24));
    L.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), honey, 0, 0.21, 0.24));
    g.add(L);
  };
  /** 吊灯: 从 (x, yTop, z) 用一根细链垂下 drop 米, 灯罩在下面 (夜里亮) */
  const hangLamp = (x, yTop, z, drop = 0.45, s = 1) => {
    const L = new THREE.Group();
    L.position.set(x, yTop, z); L.scale.setScalar(s);
    const y0 = -drop / s;
    L.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, -y0, 5), honeyD, 0, y0 / 2, 0));
    L.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), honeyD, 0, y0, 0));
    const capO = mesh(new THREE.SphereGeometry(0.19, 10, 8), honeyD, 0, y0 - 0.1, 0); capO.scale.set(1, 0.55, 1); L.add(capO);
    const cone = mesh(new THREE.ConeGeometry(0.2, 0.16, 4), honeyD, 0, y0 - 0.2, 0); cone.rotation.y = Math.PI / 4; L.add(cone);
    L.add(mesh(new THREE.BoxGeometry(0.21, 0.3, 0.21), winGlow, 0, y0 - 0.42, 0));
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) L.add(mesh(new THREE.BoxGeometry(0.03, 0.32, 0.03), honeyD, cx * 0.11, y0 - 0.42, cz * 0.11));
    L.add(mesh(new THREE.BoxGeometry(0.25, 0.04, 0.25), honeyD, 0, y0 - 0.59, 0));
    L.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), honey, 0, y0 - 0.09, 0));
    g.add(L);
  };
  /** 花箱: 木箱 + 不规则的几丛花 (大小 / 朝向 / 间距都随机, 不再等距排一排); ry = 箱子贴的那面墙朝哪儿 */
  const flowerBox = (x, y, z, w, ry = 0, o = {}) => {
    const h = o.h ?? 0.22, d = o.d ?? 0.26, c = Math.cos(ry), s = Math.sin(ry);
    homeAdd(g, woodL, texBoxGeo(w, h, d, 1, 0.6), x, y, z, 0, ry, 0);
    for (const sx of [-1, 1]) S(new THREE.BoxGeometry(0.07, h + 0.06, d + 0.04), honeyD, x + sx * (w / 2) * c, y, z - sx * (w / 2) * s, 0, ry, 0);
    const kinds = o.kinds ?? ['hydrangea', 'juliet'], cnt = o.n ?? Math.max(2, Math.round(w / 0.55));
    for (let i = 0; i < cnt; i++) {
      const t = cnt > 1 ? i / (cnt - 1) : 0.5, off = (t - 0.5) * (w - 0.34) + (vr() - 0.5) * 0.2;
      const size = (o.size ?? 0.5) * (0.7 + vr() * 0.65), push = (vr() - 0.3) * 0.08;
      homeFlower(g, kinds[(i + (o.k0 ?? 0)) % kinds.length], x + off * c + push * s, y + h * 0.2, z - off * s + push * c, size, 2, ry + (vr() - 0.5) * 1.5);
    }
  };
  /** 奶油隅石: (cx, cz) 墙角, (dx, dz) 往两面墙里走的方向 (各 ±1) */
  const quoin = (cx, cz, dx, dz, y0, y1) => {
    for (let i = 0, y = y0 + 0.2; y + 0.14 < y1; i++, y += 0.42) {
      const w = i % 2 ? 0.56 : 0.42, wb = w + 0.045;                 // wb: 往墙角外多包 4.5cm, 两排石头在转角处咬上
      if (dz) S(new THREE.BoxGeometry(wb, 0.27, 0.09), creamD, cx + dx * (w / 2 - 0.0525), y, cz - dz * 0.03);
      if (dx) S(new THREE.BoxGeometry(0.09, 0.27, wb), creamD, cx - dx * 0.03, y, cz + dz * (w / 2 - 0.0525));
    }
  };

  // ================= 1. 石砌房基 + 门廊平台 + 两级台阶
  homeAdd(g, stone, texBoxGeo(W + 0.6, FL, D + 0.6, 1.5, 1.5), XC, FL / 2, 0);
  homeAdd(g, stoneL, texBoxGeo(W + 0.74, 0.1, D + 0.74, 1.5, 1.5), XC, FL - 0.03, 0);
  homeAdd(g, stone, texBoxGeo(5.8, FL, 1.9, 1.5, 1.5), 0, FL / 2, HD + 0.95);
  homeAdd(g, stoneL, texBoxGeo(5.92, 0.1, 1.96, 1.5, 1.5), 0, FL - 0.03, HD + 0.98);
  homeAdd(g, stone, texBoxGeo(4.1, 0.34, 0.46, 1.5, 1.5), 0, 0.17, PR_Z + 0.23);
  homeAdd(g, stoneL, texBoxGeo(4.22, 0.06, 0.5, 1.5, 1.5), 0, 0.36, PR_Z + 0.23);
  homeAdd(g, stone, texBoxGeo(4.1, 0.17, 0.46, 1.5, 1.5), 0, 0.085, PR_Z + 0.69);
  homeAdd(g, stoneL, texBoxGeo(4.22, 0.06, 0.5, 1.5, 1.5), 0, 0.19, PR_Z + 0.69);

  // ================= 2. 薄荷绿墙体 (正 / 后 / 左右山墙端各自带贴图棱柱) + 奶油隅石 + 奶油石腰线
  const AYp = AY - GT / Math.cos(Math.atan(KG)) - 0.03;               // 山墙墙尖 (收在瓦厚里)
  homeAdd(g, mint, texBoxGeo(W - 0.08, EY - FL - 0.02, D - 0.12, 2.2, 2.2), XC, (EY + FL) / 2 - 0.01, 0);
  homeAdd(g, mint, homePrismGeo([[XL, FL], [XR, FL], [XR, EY], [GW, EY], [0, AYp], [-GW, EY], [XL, EY]], WT, 2.2), 0, 0, HD - WT / 2);
  homeAdd(g, mint, homePrismGeo([[XL, FL], [XR, FL], [XR, EY], [XL, EY]], WT, 2.2), 0, 0, HB + WT / 2);
  for (const sx of [-1, 1]) {
    homeAdd(g, mint, homePrismGeo([[-HD, FL], [HD, FL], [HD, EY], [0, MR - 0.12], [-HD, EY]], WT, 2.2),   // 山尖顶到屋脊下方 (斜边刚好藏在瓦面里), 侧面看不漏缝
      sx > 0 ? XR - WT / 2 : XL + WT / 2, 0, 0, 0, sx * Math.PI / 2, 0);
  }
  homeAdd(g, mint, homePrismGeo([[-DX, MR - 0.05], [DX, MR - 0.05], [0, AY - 0.3]], 0.2, 2.2), 0, 0, -0.1);   // 十字山墙高出主屋脊的那一小块背面
  quoin(XL, HD, 1, -1, FL, EY); quoin(XR, HD, -1, -1, FL, EY); quoin(XL, HB, 1, 1, FL, EY); quoin(XR, HB, -1, 1, FL, EY);
  const belt = (x0, x1, z0, z1) => homeAdd(g, stoneL, texBoxGeo(x1 - x0, BELT1 - BELT0, z1 - z0, 1.2, 1.2), (x0 + x1) / 2, (BELT0 + BELT1) / 2, (z0 + z1) / 2);
  belt(XL - 0.08, -GW, HD - 0.02, HD + 0.1); belt(-GW, GW, HD - 0.02, HD + 0.1); belt(GW, XR + 0.08, HD - 0.02, HD + 0.1);
  belt(XL - 0.1, XL + 0.02, HB - 0.08, HD + 0.08); belt(XR - 0.02, XR + 0.1, HB - 0.08, HD + 0.08); belt(XL - 0.08, XR + 0.08, HB - 0.1, HB + 0.02);
  for (const sx of [-1, 1]) {                                         // 山墙两角的奶油壁柱 (一层到腰线)
    homeAdd(g, stoneL, texBoxGeo(0.52, BELT0 - FL, 0.14, 1.5, 1.5), sx * GW, (BELT0 + FL) / 2, HD + 0.07);
    // 二楼阳台墙面左右两根石纹壁柱已删除: 那里就是干净的薄荷绿墙面, 不贴石头 (用户 2026-12-31)
  }

  // ================= 3. 主屋顶 (脊沿 x, 前后两坡 43.4°) + 屋脊圆瓦 + 檐口糖边 / 滴糖 + 脊端金球
  const cM = 1 / Math.hypot(1, KM), vF = [0, KM * cM, -cM], vB = [0, KM * cM, cM];     // 前坡 / 后坡的上坡方向
  homeAdd(g, roof, roofSlabGeo([[MX0, MR, 0], [MX1, MR, 0], [MX1, EY2, -EZ], [MX0, EY2, -EZ]], RT, UVM, [1, 0, 0], vB, [0, EY2, -EZ]));      // 后坡整块
  // 前坡: 被十字山墙的谷线切成左右两块 (谷线: (∓DX, MR, 0) → (∓GWX, YV, ZV))
  homeAdd(g, roof, roofSlabGeo([[MX0, MR, 0], [MX0, EY2, EZ], [-GWX, YV, ZV], [-DX, MR, 0]], RT, UVM, [1, 0, 0], vF, [0, EY2, EZ]));
  homeAdd(g, roof, roofSlabGeo([[DX, MR, 0], [GWX, YV, ZV], [MX1, EY2, EZ], [MX1, MR, 0]], RT, UVM, [1, 0, 0], vF, [0, EY2, EZ]));
  homeAdd(g, roof, texCylGeo(0.3, 0.3, MX1 - MX0 + 0.1, 1, Math.round((MX1 - MX0) / UVM), 16), (MX0 + MX1) / 2, MR + 0.03, 0, 0, 0, Math.PI / 2, 0.85, 1, 1);     // 屋脊圆瓦
  for (const ex of [MX0 - 0.02, MX1 + 0.02]) S(new THREE.SphereGeometry(0.21, 12, 9), GOLD(), ex, MR + 0.1, 0);
  eaveRun([MX0, EY2 - 0.04, EZ + 0.02], [-GWX - 0.12, YV - 0.04, ZV + 0.02], { out: [0, 1] });           // 前檐 (左段)
  eaveRun([GWX + 0.12, YV - 0.04, ZV + 0.02], [MX1, EY2 - 0.04, EZ + 0.02], { out: [0, 1] });            // 前檐 (右段)
  eaveRun([MX1, EY2 - 0.04, -EZ - 0.02], [MX0, EY2 - 0.04, -EZ - 0.02], { out: [0, -1] });               // 后檐
  for (const ex of [MX0, MX1]) {                                         // 两端山墙的博风圆条 + 滴糖
    eaveRun([ex, MR + 0.02, 0], [ex, EY2, EZ], { r: 0.13, out: [Math.sign(ex - XC), 0] });
    eaveRun([ex, MR + 0.02, 0], [ex, EY2, -EZ], { r: 0.13, out: [Math.sign(ex - XC), 0] });
  }

  // ================= 4. 前十字山墙屋顶 (脊沿 z 在 x = 0, 罩住露台和门廊) + 脊瓦 + 脊端金球 + 糖边滴糖
  const cG = 1 / Math.hypot(1, KG), angG = Math.atan(KG), GL = Math.hypot(GWX, AY - GEY);
  for (const s of [-1, 1]) {
    const vG = [-s * KG * cG, cG, 0];                                    // 上坡方向 (朝屋脊)
    homeAdd(g, roof, roofSlabGeo([[0, AY, 0], [0, AY, GZ1], [s * GWX, GEY, GZ1], [s * GWX, GEY, ZV], [s * DX, MR, 0]], GT, UVM, [0, 0, 1], vG, [s * GWX, GEY, 0]));
    eaveRun([s * (GWX + 0.02), GEY - 0.05, ZV + 0.08], [s * (GWX + 0.02), GEY - 0.05, GZ1], { out: [s, 0] });                       // 侧檐口 (短)
    eaveRun([0, AY + 0.05, GZ1 + 0.02], [s * (GWX + 0.05), GEY + 0.03, GZ1 + 0.02], { r: 0.16, drips: false });                       // 正面瓦头圆条
    S(new THREE.BoxGeometry(GL - 0.1, 0.3, 0.1), cream, s * (GWX / 2 - Math.sin(angG) * 0.24), (AY + GEY) / 2 - Math.cos(angG) * 0.24, GZ1 - 0.07, 0, 0, -s * angG);   // 奶油博风板
  }
  homeAdd(g, roof, texCylGeo(0.2, 0.2, GZ1 + 0.1, 1, Math.round(GZ1 / UVM), 12), 0, AY + 0.05, GZ1 / 2, Math.PI / 2, 0, 0, 1, 1, 0.9);
  S(new THREE.SphereGeometry(0.22, 12, 9), GOLD(), 0, AY + 0.16, GZ1 + 0.08);
  S(new THREE.TorusGeometry(0.16, 0.05, 8, 14), honeyD, 0, AY + 0.04, GZ1 + 0.04, Math.PI / 2, 0, 0);
  // 山尖下的糖滴已删除 (蜂蜜滴全部去掉, 用户 2026-12-31)

  // ================= 5. 石砌烟囱 (屋脊左后, 正面看露在老虎窗后面) + 淋面帽 + 烟
  {
    const CX = -4.17, CZ = -0.45, cTop = 9.5, cBot = MR - KM * 1.0 - 0.5;
    homeAdd(g, stone, texBoxGeo(1.0, cTop - cBot, 1.0, 1.5, 1.5), CX, (cTop + cBot) / 2, CZ);
    homeAdd(g, stoneL, texBoxGeo(1.2, 0.16, 1.2, 1.5, 1.5), CX, cTop + 0.08, CZ);
    homeAdd(g, roofD, texBoxGeo(1.12, 0.14, 1.12, 1.5, 1.5), CX, cTop + 0.23, CZ);
    S(new THREE.ConeGeometry(0.8, 0.34, 4), honey, CX, cTop + 0.47, CZ, 0, Math.PI / 4, 0);
    S(new THREE.SphereGeometry(0.1, 10, 8), honey, CX, cTop + 0.68, CZ);
    // 烟囱檐口的挂滴已删除
    for (const [dx, dy, dz, r] of [[0.04, 1.0, 0, 0.26], [0.2, 1.45, 0.05, 0.34], [0.06, 1.98, -0.05, 0.3], [0.3, 2.4, 0.1, 0.22]]) S(new THREE.SphereGeometry(r, 10, 8), smokeM, CX + dx, cTop + dy, CZ + dz);
  }

  // ================= 6. 山墙正面二层: 落地大拱窗 + 两侧窄拱窗 + 山尖吊灯
  addArchWindow(g, 0, BAL + 0.02, HD + 0.045, 0, { w: 1.9, hr: 2.1, frame: cream, frame2: creamD, noSill: true });
  for (const sx of [-1, 1]) addArchWindow(g, sx * 1.6, 5.5, HD + 0.045, 0, { w: 0.5, hr: 1.0, frame: cream, frame2: creamD });
  hangLamp(0, AYp - 0.05, HD + 0.5, 0.75, 1.0);

  // ================= 7. 左翼正面: 二层两个小拱窗 + 一层两个大拱窗 (都由三个改两个, 房子尺寸不变, 间距拉开居中)
  for (const wx of [-4.55, -3.75]) addArchWindow(g, wx, 4.68, HD + 0.045, 0, { w: 0.62, hr: 0.78, frame: cream, frame2: creamD });
  for (const wx of [-4.55, -3.75]) addArchWindow(g, wx, 1.5, HD + 0.045, 0, { w: 0.66, hr: 1.02, frame: cream, frame2: creamD });

  // ================= 8. 门廊: 两根奶油石柱 (托住雨棚前檐, 不再是悬空横梁) + 焦糖瓦雨棚 + 拱门 / 花环 + 吊灯 + 陶盆
  const colZ = PR_Z - 0.35, colTop = PR_T - PR_S * (colZ - HD) - 0.16;      // 柱顶 = 雨棚底面
  for (const sx of [-1, 1]) {
    const cx = sx * GW;
    homeAdd(g, stone, texBoxGeo(0.66, 0.52, 0.66, 1.5, 1.5), cx, FL + 0.26, colZ);
    homeAdd(g, stoneL, texBoxGeo(0.74, 0.09, 0.74, 1.5, 1.5), cx, FL + 0.55, colZ);
    homeAdd(g, stoneL, texBoxGeo(0.5, colTop - FL - 0.74, 0.5, 1.5, 1.5), cx, (colTop + FL + 0.6) / 2, colZ);
    S(new THREE.BoxGeometry(0.62, 0.12, 0.62), creamD, cx, colTop - 0.17, colZ);
    S(new THREE.BoxGeometry(0.72, 0.11, 0.72), cream, cx, colTop - 0.055, colZ);
  }
  {
    const cP = 1 / Math.hypot(1, PR_S);
    homeAdd(g, roof, roofSlabGeo([[-PR_X, PR_T, HD], [PR_X, PR_T, HD], [PR_X, PR_Y, PR_Z], [-PR_X, PR_Y, PR_Z]], 0.15, UVM, [1, 0, 0], [0, PR_S * cP, -cP], [0, PR_Y, PR_Z]));
    eaveRun([-PR_X - 0.04, PR_Y - 0.03, PR_Z + 0.03], [PR_X + 0.04, PR_Y - 0.03, PR_Z + 0.03], { out: [0, 1] });
    for (const sx of [-1, 1]) eaveRun([sx * PR_X, PR_T - 0.03, HD + 0.1], [sx * PR_X, PR_Y - 0.03, PR_Z], { r: 0.1, drips: false });      // 两侧封边
  }
  { // 拱形木门 + 花环 + 把手
    const dz = HD + 0.045, dw = 1.5, dhr = 1.85, dr = dw / 2, dy0 = FL + 0.03;
    for (const sx of [-1, 1]) S(new THREE.BoxGeometry(0.18, dhr + 0.06, 0.18), creamD, sx * (dr + 0.09), dy0 + (dhr + 0.06) / 2, dz + 0.05);
    S(new THREE.TorusGeometry(dr + 0.09, 0.09, 8, 28, Math.PI), creamD, 0, dy0 + dhr, dz + 0.06);
    S(new THREE.BoxGeometry(0.19, 0.2, 0.16), creamD, 0, dy0 + dhr + dr + 0.09, dz + 0.07);
    homeAdd(g, stoneL, texBoxGeo(1.9, 0.09, 0.4, 1.5, 1.5), 0, FL + 0.02, dz + 0.15);
    homeAdd(g, doorD, texBoxGeo(dw, dhr, 0.08, 1, 1), 0, dy0 + dhr / 2, dz + 0.03);
    homeAdd(g, doorD, texCylGeo(dr, dr, 0.08, 0.5, 0.2, 20), 0, dy0 + dhr, dz + 0.03, Math.PI / 2, 0, 0);
    for (const sx of [-1, 1]) S(new THREE.BoxGeometry(0.06, dhr - 0.1, 0.03), honeyD, sx * 0.5, dy0 + dhr / 2, dz + 0.08);
    for (const fy of [0.42, 1.3]) S(new THREE.BoxGeometry(1.44, 0.065, 0.03), honeyD, 0, dy0 + fy, dz + 0.08);
    for (const fy of [0.46, 1.34]) S(new THREE.BoxGeometry(0.3, 0.05, 0.035), honeyD, -0.52, dy0 + fy, dz + 0.085);
    S(new THREE.SphereGeometry(0.065, 10, 8), GOLD(), 0.56, dy0 + 0.9, dz + 0.115);
    S(new THREE.BoxGeometry(0.04, 0.15, 0.04), GOLD(), 0.56, dy0 + 0.9, dz + 0.095);
    const wy = dy0 + 1.2, wz = dz + 0.15;                     // 花环: 绿叶圈 + 月季 / 绣球花头 + 粉蝴蝶结
    S(new THREE.TorusGeometry(0.27, 0.085, 8, 22), leaf, 0, wy, wz);
    S(new THREE.TorusGeometry(0.27, 0.055, 8, 22), leafD, 0, wy, wz + 0.04);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.3;
      const f = S(new THREE.SphereGeometry(0.062 + (i % 3) * 0.009, 8, 6), i % 3 === 1 ? roseA : (i % 3 === 2 ? roseB : cream), Math.cos(a) * 0.27, wy + Math.sin(a) * 0.27, wz + 0.07);
      f.scale.set(1, 1, 0.7);
    }
    for (const sx of [-1, 1]) {
      const bow = S(new THREE.SphereGeometry(0.07, 8, 6), roseA, sx * 0.09, wy - 0.29, wz + 0.075);
      bow.scale.set(1.25, 0.75, 0.6);
      S(new THREE.BoxGeometry(0.024, 0.2, 0.02), roseA, sx * 0.055, wy - 0.41, wz + 0.07, 0, 0, sx * 0.28);
    }
    S(new THREE.BoxGeometry(0.022, 0.36, 0.022), honeyD, 0, wy + 0.36, dz + 0.09);
  }
  for (const sx of [-1, 1]) {                                            // 门两侧吊灯 (挂在雨棚底下) + 雨棚前角的吊灯 + 陶盆
    hangLamp(sx * 1.73, PR_T - PR_S * 1.0 - 0.16, HD + 1.0, 0.42, 1.25);
    hangLamp(sx * (PR_X - 0.32), PR_Y - 0.08, PR_Z - 0.06, 0.34, 0.95);
    void sx;
  }

  // ================= 9. 二楼露台 (木楼板 + 奶油封檐 + 栏杆) —— 坐在门廊雨棚上面, 整个罩在山墙屋顶底下
  homeAdd(g, wood, texBoxGeo(BAL_X * 2, 0.14, 1.25, 1, 1), 0, BAL - 0.07, HD + 0.625);
  S(new THREE.BoxGeometry(BAL_X * 2 + 0.16, 0.44, 0.12), creamD, 0, BAL - 0.22, BAL_Z - 0.02);
  for (const sx of [-1, 1]) S(new THREE.BoxGeometry(0.12, 0.44, 1.3), creamD, sx * (BAL_X + 0.02), BAL - 0.22, HD + 0.63);
  const railZ = BAL_Z - 0.1, railTopY = BAL + 0.72, railBotY = BAL + 0.12;
  for (const sx of [-1, 1]) {                                            // 正面两端角柱 + 侧面扶手 / 小栏杆
    S(new THREE.BoxGeometry(0.16, 0.98, 0.16), railTop, sx * BAL_X, BAL + 0.47, railZ);
    S(new THREE.SphereGeometry(0.11, 10, 8), honey, sx * BAL_X, BAL + 1.04, railZ);
    S(new THREE.BoxGeometry(0.16, 0.1, 1.2), railTop, sx * BAL_X, railTopY, HD + 0.6);
    S(new THREE.BoxGeometry(0.1, 0.08, 1.2), railTop, sx * BAL_X, railBotY, HD + 0.6);
    for (let i = 0; i < 5; i++) S(new THREE.BoxGeometry(0.055, railTopY - railBotY - 0.08, 0.06), railM, sx * BAL_X, (railTopY + railBotY) / 2, HD + 0.18 + i * 0.24);
  }
  for (const px of [-0.9, 0.9]) {                                        // 正面中柱
    S(new THREE.BoxGeometry(0.13, 0.88, 0.13), railTop, px, BAL + 0.44, railZ);
    S(new THREE.SphereGeometry(0.085, 10, 8), honey, px, BAL + 0.94, railZ);
  }
  S(new THREE.BoxGeometry(BAL_X * 2 + 0.2, 0.1, 0.18), railTop, 0, railTopY, railZ);
  S(new THREE.BoxGeometry(BAL_X * 2 - 0.1, 0.08, 0.11), railTop, 0, railBotY, railZ);
  for (let i = 0; i <= 36; i++) {
    const bx = -BAL_X + 0.14 + i * ((BAL_X * 2 - 0.28) / 36);
    if (Math.abs(Math.abs(bx) - 0.9) < 0.09 || Math.abs(Math.abs(bx) - BAL_X) < 0.12) continue;
    S(new THREE.BoxGeometry(0.05, railTopY - railBotY - 0.08, 0.055), railM, bx, (railTopY + railBotY) / 2, railZ);
  }


  // ================= 10. 腰线披檐 (左翼正面 / 两侧 / 背面 / 山墙右檐以外那一小段) + 斜脊
  const cT = 1 / Math.hypot(1, PT_S), zF = HD + PT_OV, xL = XL - PT_OV, xR = XR + PT_OV, zB = HB - PT_OV;
  homeAdd(g, roof, roofSlabGeo([[XL, PR_T, HD], [-PR_X, PR_T, HD], [-PR_X, PT_Y, zF], [xL, PT_Y, zF]], 0.16, UVM, [1, 0, 0], [0, PT_S * cT, -cT], [0, PT_Y, zF]));
  homeAdd(g, roof, roofSlabGeo([[PR_X, PR_T, HD], [XR, PR_T, HD], [xR, PT_Y, zF], [PR_X, PT_Y, zF]], 0.16, UVM, [1, 0, 0], [0, PT_S * cT, -cT], [0, PT_Y, zF]));
  homeAdd(g, roof, roofSlabGeo([[XL, PR_T, HD], [xL, PT_Y, zF], [xL, PT_Y, zB], [XL, PR_T, HB]], 0.16, UVM, [0, 0, -1], [cT, PT_S * cT, 0], [xL, PT_Y, 0]));
  homeAdd(g, roof, roofSlabGeo([[XR, PR_T, HB], [xR, PT_Y, zB], [xR, PT_Y, zF], [XR, PR_T, HD]], 0.16, UVM, [0, 0, 1], [-cT, PT_S * cT, 0], [xR, PT_Y, 0]));
  homeAdd(g, roof, roofSlabGeo([[XL, PR_T, HB], [XR, PR_T, HB], [xR, PT_Y, zB], [xL, PT_Y, zB]], 0.16, UVM, [1, 0, 0], [0, PT_S * cT, cT], [0, PT_Y, zB]));
  eaveRun([xL, PT_Y - 0.03, zF + 0.03], [-PR_X, PT_Y - 0.03, zF + 0.03], { r: 0.11, out: [0, 1] });
  eaveRun([PR_X, PT_Y - 0.03, zF + 0.03], [xR, PT_Y - 0.03, zF + 0.03], { r: 0.11, out: [0, 1] });
  eaveRun([xL - 0.03, PT_Y - 0.03, zF], [xL - 0.03, PT_Y - 0.03, zB], { r: 0.11, out: [-1, 0] });
  eaveRun([xR + 0.03, PT_Y - 0.03, zB], [xR + 0.03, PT_Y - 0.03, zF], { r: 0.11, out: [1, 0] });
  eaveRun([xR, PT_Y - 0.03, zB - 0.03], [xL, PT_Y - 0.03, zB - 0.03], { r: 0.11, out: [0, -1] });
  for (const [ax, az, bx, bz] of [[XL, HD, xL, zF], [XR, HD, xR, zF], [XL, HB, xL, zB], [XR, HB, xR, zB]]) eaveRun([ax, PR_T, az], [bx, PT_Y, bz], { r: 0.1, drips: false });

  // ================= 11. 左右侧面 + 背面: 各层的拱窗 / 花箱 / 壁灯
  { // 左侧 (-x): 阁楼小窗 + 二楼三窗 + 一层三窗 (按效果图侧立面)
    addArchWindow(g, XL - 0.045, 6.2, 0, -Math.PI / 2, { w: 0.95, hr: 0.8, frame: cream, frame2: creamD });
    for (const wz of [-1.25, 0, 1.25]) addArchWindow(g, XL - 0.045, 4.85, wz, -Math.PI / 2, { w: 0.68, hr: 0.95, frame: cream, frame2: creamD });
    for (const wz of [-1.25, 0, 1.25]) addArchWindow(g, XL - 0.045, 1.5, wz, -Math.PI / 2, { w: 0.68, hr: 1.02, frame: cream, frame2: creamD });
    wallLamp(XL, 2.5, -2.0, 0.9, -Math.PI / 2);
  }
  { // 右侧 (+x): 阁楼小窗 + 二楼三窗 + 一层三窗
    addArchWindow(g, XR + 0.045, 6.2, 0, Math.PI / 2, { w: 0.95, hr: 0.8, frame: cream, frame2: creamD });
    for (const wz of [-1.25, 0, 1.25]) addArchWindow(g, XR + 0.045, 4.85, wz, Math.PI / 2, { w: 0.68, hr: 0.95, frame: cream, frame2: creamD });
    for (const wz of [-1.25, 0, 1.25]) addArchWindow(g, XR + 0.045, 1.5, wz, Math.PI / 2, { w: 0.68, hr: 1.02, frame: cream, frame2: creamD });
    wallLamp(XR, 2.5, -2.0, 0.9, Math.PI / 2);
  }
  { // 背面 (-z): 一层三窗 + 壁灯
    for (const sx of [-2.6, 0, 2.6]) addArchWindow(g, sx, 1.6, HB - 0.045, Math.PI, { w: 0.85, hr: 1.0, frame: cream, frame2: creamD });
    wallLamp(0, 2.5, HB, 0.9, Math.PI);
  }

  // ================= 12. 老虎窗: 前坡一扇 (山墙左边) + 后坡一扇
  const dormer = (dx, w, zf, face, o = {}) => {
    const f = face, yF = MR - KM * zf, yG = yF + (o.up ?? 0.72), rise = o.rise ?? 0.72, hw = w / 2, ew = hw + 0.2;
    const yA = yG + rise + 0.06, yE = yG - 0.03, ra = Math.atan2(yA - yE, ew);
    const zA = f * ((MR - yA) / KM - 0.1), zB = f * (zf + 0.3);                 // 屋脊往里伸到主屋面里
    homeAdd(g, mint, texBoxGeo(w, yG + 0.02 - (yF - 0.4), 1.1, 2.2, 2.2), dx, (yG + 0.02 + yF - 0.4) / 2, f * (zf - 0.55));
    homeAdd(g, mint, gableGeo(hw, yG, yG + rise, 0.18, 2.2), dx, 0, f * (zf + 0.02), 0, f > 0 ? 0 : Math.PI, 0);
    for (const s of [-1, 1]) {
      homeAdd(g, roof, roofSlabGeo([[dx, yA, zA], [dx, yA, zB], [dx + s * ew, yE, zB], [dx + s * ew, yE, zA]], 0.13, UVM, [0, 0, 1], [-s * Math.sin(ra), Math.cos(ra), 0], [dx + s * ew, yE, 0]));
      eaveRun([dx + s * ew, yE - 0.02, zA], [dx + s * ew, yE - 0.02, zB], { r: 0.08, step: 0.28, out: [s, 0] });
    }
    S(new THREE.CylinderGeometry(0.09, 0.09, Math.abs(zB - zA) + 0.04, 10), honey, dx, yA + 0.03, (zA + zB) / 2, Math.PI / 2, 0, 0);
    addArchWindow(g, dx, yF + 0.08, f * (zf + 0.04), f > 0 ? 0 : Math.PI, { w: Math.min(0.62, w - 0.5), hr: 0.5, noBars: true, frame: cream, frame2: creamD });
  };
  dormer(-3.79, 1.3, 1.6, 1);
  dormer(-0.7, 1.9, 1.9, -1, { rise: 0.85 });

  // 藤蔓与墙脚花丛已按要求删除；整栋房子不再自动堆每个窗户前都放两盆异色花的配置。

  // ================= 15. 铜色落水管 (效果图正面 / 背面四角各一根: 檐角 → 贴着斜脊下面折回墙角 → 顺墙角往下 → 斜着让开石基 → 落地拐弯排出去)
  {
    const copper = mat(0xb8743a, { roughness: 0.46 });
    const pipe = (a, b, r = 0.07) => {
      const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]), dir = vb.clone().sub(va), len = dir.length();
      const m = S(new THREE.CylinderGeometry(r, r, len, 12), copper, (va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
      m.quaternion.setFromUnitVectors(UP, dir.normalize());
    };
    for (const [cx0, cz0, dx, dz] of [[XL, HD, -1, 1], [XR, HD, 1, 1], [XL, HB, -1, -1], [XR, HB, 1, -1]]) {
      const a = [cx0 + dx * 0.11, 0, cz0 + dz * 0.11];                        // 贴墙角 (隅石外面)
      const b = [cx0 + dx * 0.45, 0, cz0 + dz * 0.45];                        // 让开石基 (石基 + 压顶出挑 0.37)
      pipe([a[0], 3.85, a[2]], [a[0], 1.15, a[2]]);                           // 顺墙角往下
      pipe([a[0], 1.15, a[2]], [b[0], 0.72, b[2]]);                           // 斜着让开石基
      pipe([b[0], 0.72, b[2]], [b[0], 0.16, b[2]]);                           // 石基外面落地
      pipe([b[0], 0.16, b[2]], [b[0] + dx * 0.2, 0.07, b[2] + dz * 0.2]);     // 底下拐弯排出去
      pipe([a[0], 3.85, a[2]], [cx0 + dx * (PT_OV + 0.05), PT_Y - 0.26, cz0 + dz * (PT_OV + 0.05)]);   // 折回檐角 (躲在斜脊 / 屋面板下面, 正面看不到)
      for (const [p, y] of [[a, 3.85], [a, 1.15], [b, 0.72], [b, 0.16]]) S(new THREE.SphereGeometry(0.088, 10, 8), copper, p[0], y, p[2]);
      for (const y of [1.6, 2.9]) S(new THREE.CylinderGeometry(0.088, 0.088, 0.05, 12), copper, a[0], y, a[2]);   // 两道管箍
    }
  }

  homeFlush(g);        // 墙 / 屋顶 / 石材 / 木作 / 门 / 花 → 各合并成 1 个贴图网格
}
// ---- 入口: 门前石板路 + 饼干围栏 + 奶油顶灯柱 (全部世界坐标, 直接挂在 site 组下)
/** 一段饼干围栏 (世界坐标线段): 按长度平分 panels 块板, 每块板 = 1 格 fence-cookie 贴图 (0.77m × 0.86m) */
function homeFenceLine(parent, x1, z1, x2, z2, fenceM, postM, capM, ballM, panels = 3) {
  const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
  const ry = Math.atan2(-uz, ux);                    // 板子本地 +x 顺着围栏方向
  const seg = L / panels, pw = seg - 0.05;
  const addS = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.scale.set(sx, sy, sz); parent.add(me); return me;
  };
  for (let i = 0; i < panels; i++) {
    const t = (i + 0.5) / panels, cx = x1 + dx * t, cz = z1 + dz * t;
    // 板面: 离地 0.12 ~ 顶 0.98 (厚 5cm); 上下各压一条蜜色木条, 让板子看着有厚度、不像一张纸
    homeAdd(parent, fenceM, texBoxGeo(pw, 0.86, 0.05, pw, 0.86), cx, 0.55, cz, 0, ry, 0);
    homeAdd(parent, postM, texBoxGeo(pw + 0.02, 0.07, 0.095, 0.5, 0.2), cx, 0.985, cz, 0, ry, 0);
    homeAdd(parent, postM, texBoxGeo(pw + 0.02, 0.07, 0.095, 0.5, 0.2), cx, 0.115, cz, 0, ry, 0);
  }
  for (let i = 0; i <= panels; i++) {                // 立柱: 两端粗一点高一点, 中间细一点; 顶上蜂蜜色圆顶 + 奶油球
    const t = i / panels, cx = x1 + dx * t, cz = z1 + dz * t;
    const end = i === 0 || i === panels, w = end ? 0.17 : 0.13, h = end ? 1.04 : 0.96;
    homeAdd(parent, postM, texBoxGeo(w, h, w, 0.45, 1), cx, h / 2, cz, 0, ry, 0);
    addS(new THREE.SphereGeometry(0.1, 10, 8), capM, cx, h + 0.005, cz, 1, 0.62, 1);
    addS(new THREE.SphereGeometry(end ? 0.062 : 0.05, 10, 8), ballM, cx, h + (end ? 0.085 : 0.07), cz);
  }
}

/** 奶油顶灯柱: 石基座 + 木柱 + 发光灯罩 (glow 桶, 入夜亮) + 四棱锥帽 + 奶油球 (总高约 2.25m) */
function homeLampPost(parent, x, z, postM, capM, ballM, stoneM, stoneLM, glowM) {
  const addS = (geo, m, px, py, pz, sx = 1, sy = 1, sz = 1) => {
    const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); me.scale.set(sx, sy, sz); parent.add(me); return me;
  };
  homeAdd(parent, stoneM, texBoxGeo(0.46, 0.34, 0.46, 1, 1), x, 0.17, z);
  homeAdd(parent, stoneLM, texBoxGeo(0.54, 0.08, 0.54, 1, 1), x, 0.38, z);
  homeAdd(parent, postM, texBoxGeo(0.15, 1.12, 0.15, 0.4, 1), x, 0.42 + 0.56, z);
  homeAdd(parent, postM, texBoxGeo(0.25, 0.07, 0.25, 0.5, 0.3), x, 1.585, z);
  homeAdd(parent, postM, texBoxGeo(0.25, 0.045, 0.25, 0.5, 0.2), x, 1.615, z);
  addS(new THREE.BoxGeometry(0.22, 0.3, 0.22), glowM, x, 1.78, z);
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) addS(new THREE.BoxGeometry(0.032, 0.32, 0.032), capM, x + cx * 0.115, 1.78, z + cz * 0.115);
  addS(new THREE.BoxGeometry(0.3, 0.05, 0.3), capM, x, 1.955, z);
  const cone = addS(new THREE.ConeGeometry(0.27, 0.2, 4), capM, x, 2.08, z); cone.rotation.y = Math.PI / 4;
  addS(new THREE.SphereGeometry(0.05, 10, 8), ballM, x, 2.22, z);
}

function buildHomeEntrance(site) {
  // 0.2.28 用户「不是有石板纹理吗? 家门口的小路用上没呢」: 用的就是 房屋素材/石板纹理.png (转成 ./tex/path-flagstone.webp);
  //   以前 1.15 米铺满整张 1024 贴图 → 一块石板只有 0.3 米, 看着发白像细砖; 改成 2.0 米一格 (石板约 0.5 米) + 底色微暖, 石板缝更清楚
  const flagM = homeMat('path-flagstone', { rough: 0.88, normal: 0.55, color: 0xf3e7d5 });
  const fenceM = homeMat('fence-cookie', { rough: 0.62, normal: 0.65 });
  const postM = homeMat('wood-plank', { rough: 0.84, normal: 0.3, color: 0xf8e6cf });
  const stoneM = homeMat('stone-masonry', { rough: 0.88, normal: 0.55 });
  const stoneLM = homeMat('stone-masonry', { rough: 0.82, normal: 0.5, color: 0xfff7ec });
  const capM = mat(0xdfa046, { roughness: 0.32 });                 // 蜂蜜色圆顶 / 灯架
  const ballM = mat(0xfff1dc, { roughness: 0.72 });                // 奶油球
  const glowM = mat(0xffd98a, { roughness: 0.3, glow: true });     // 灯罩 → 夜里亮
  // 门前石板路: 主路西沿 → 彩色石板路那头 (带状网格, UV 按真实米数平铺)
  homeAdd(site, flagM, homePathGeo(HOME.path, HOME.pathW, 0.06, 2.0));
  // 0.2.46: 蜂蜜小屋的门口彩色石板路 (16 块扁方砖) → 单独挂在 bakeRoot 下 (不带 placeId → 点它只算点地面), 进烘焙
  const slabs = new THREE.Group();
  bakeRoot.add(slabs);
  buildHomeSlabs(slabs);
  for (const [x1, z1, x2, z2] of HOME.fences) homeFenceLine(site, x1, z1, x2, z2, fenceM, postM, capM, ballM, 3);
  for (const [lx, lz] of HOME.lampPosts) homeLampPost(site, lx, lz, postM, capM, ballM, stoneM, stoneLM, glowM);
  // 0.2.27: 删掉石板路两侧等间距的两排花丛 (用户: 「小路两边整整齐齐的那一排等间距摆放的花也太扯淡了先删掉,
  //   我以后做院子再想怎么安排花草」)。门前通道 / 院子预留地里镇上的随机花草本来就被 inHomeClear 挡掉 → 路两边现在是纯草地;
  //   以后做院子时在这里重新摆: homeFlower(site, 'hydrangea' | 'juliet', x, 0, z, 高度, 2, 朝向弧度)。
  //   ⚠️ 墙脚花丛 / 花箱 / 藤蔓在家里 (buildHomeHouse) 那边, 跟这排无关, 没动。
}

const HOME_PLACE = {
  id: 'home', kind: 'house', style: 'home', name: '新家', x: HOME.x, z: HOME.z, rot: HOME.rot, scale: HOME.scale,
  target: 'home', ready: false, closedText: '新家还在收拾 —— 以后这里就是你的小家',
};

/**
 * 建新家 (0.2.20): buildProps 末尾、flushProps 之前调用。
 *   ① 先把「院子预留地 + 门前通道」里镇上的随机布置撤掉 (花草 / 草丛 / 金珠 / 草莓蛋糕等小道具 / 棒棒糖树 / 对应障碍圆);
 *      过滤只删元素、不重新随机 → 其他地方的花草位置一点不变。
 *   ② 入口 (石板路 / 饼干围栏 / 灯柱 / 花丛) 按世界坐标直接挂在 bakeRoot 下, 跟镇上布景一起烘。
 *   ③ 房子本体复用 buildPlace → 障碍圆 / 点击热区 / 门口站位 / 近景机位一并算好, 注册进 places。
 */
function buildHomeSite(lollies) {
  const keep = (arr) => {
    let j = 0;
    for (let i = 0; i < arr.length; i++) if (!inHomeClear(arr[i].x, arr[i].z)) arr[j++] = arr[i];
    arr.length = j;
  };
  keep(flowerList); keep(tuftList); keep(pearlList); keep(petSpots); keep(lollies); keep(obstacles);
  for (const list of propBatches.values()) keep(list);   // 草莓 / 蛋糕 / 拐杖糖 / 棒棒糖树: 预留地里的一律撤掉
  const site = new THREE.Group();
  site.userData.placeId = 'home';            // 0.2.28: 新家 (贴图网格) 整个算 home 的实物
  bakeRoot.add(site);
  buildHomeEntrance(site);
  homeFlush(site);
  const hp = { ...HOME_PLACE };
  const { approach, look, zoneR } = buildPlace(hp);
  places.push({ ...hp, approach, look, zoneR });
}
let padMat = null;
/** 门口那块小奶油垫 (让「路 → 门」看着是连上的) */
function doorPad(approach, scale) {
  if (!padMat) {
    padMat = new THREE.MeshStandardMaterial({
      map: makeCreamTexture(), roughness: 0.9,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
  }
  const geo = new THREE.CircleGeometry(1.45 * scale, 24);
  const uv = geo.attributes.uv;
  for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 1.6, uv.getY(j) * 1.6);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, padMat);
  m.position.set(approach.x, 0.075, approach.z);
  m.receiveShadow = true;
  scene.add(m);
}

// ============================================================ 院落花球秋千 (2026-12-31, 按用户给的效果图做)
/**
 * 独立 Group, 【不进烘焙】—— 整架秋千只花 3 个 draw call:
 *   swingFrame   木架 + 棚架 + 灯笼 (静态)                     ← 图集材质 (MeshLambert; 灯笼入夜自发光)
 *   swingGarland 花球拱 (顶梁一排 + 两头垂花 + 叶子塞缝)        ← 花/叶贴图 alphaTest, 卡片 DoubleSide
 *   swingSeat    吊绳 + 长椅 + 坐垫 + 抱枕 (跟着摆)              ← 跟木架共用同一个材质
 * swingSeatGroup 的原点就在顶梁上 (摆动轴) → 以后要「正弦摆动」只要改它的 rotation.x。
 * interaction_sit = 坐下锚点 (座垫上表面, 稍靠前)。
 * 0.2.38: 原来的「贴纸花藤」(顶面 / 前后檐 / 两侧垂帘 / 四条腿那几片平面贴图) 全删了,
 *   改成用户要的花球: 一颗颗大小不一的花球紧挨着堆在顶梁上, 两头往外爆开再顺着 A 字架垂下去,
 *   球与球之间 + 球自己的缝里塞叶子 (用户: 「切叶子出来塞」)。
 */
const SWING = {
  // 世界位置 / 朝向: 本地 +z 朝院子 (+x); 0.2.33 从门前挪到房【左侧】(左墙之外); 0.2.35 再往左往后挪一点; 0.2.38 用户: 再往后挪到【房子侧面中线】(x=-32) + 再往左让出距离 (z 26.9→27.8);
  // 0.2.46: 旧洋楼放大到 1.4 倍后左墙在 z 24.63 (披檐 25.05) → 秋千往南再让 1 米 (z 27.8→28.8; 花球拱北沿 ≈ 26.25 离披檐 1.2m), 秋千本身不放大
  x: -32.0, z: 28.8, yaw: Math.PI / 2,
  beamY: 3.52, beamLen: 3.7, beamW: 0.16,          // 顶梁 (A 字架顶)
  apexX: 1.62, footX: 1.72, footZ: 1.22, legW: 0.16,     // A 字架: 顶在 z=0, 两脚前后撇开
  roofZ: 0.42, roofY: 3.76,                        // 棚架前后梁
  garlandTop: 4.7,                                 // 0.2.38 花球拱最高点 (顶上那层小花球)
  seatY: 0.82, benchW: 3.1, benchD: 0.82, ropeX: 1.45, armY: 1.06,   // 0.2.35 座椅加宽 2.6 → 3.1; 0.2.36 进深 0.62 → 0.82 (用户: 坐的面积搞深一点, 侧面看也要宽点)
};
/** 图集分区 (px, 原点左上, 512x512) —— 由 _reports/make_swing_tex.ps1 生成 */
const SWING_ATLAS = {
  wood: { x: 0, y: 0, w: 128, h: 512 },           // 一整块木板 (竖着走木纹)
  fabric: { x: 128, y: 0, w: 256, h: 256 },        // 抱枕绿白格子 (用户给的布纹图)
  cream: { x: 384, y: 0, w: 64, h: 64 },           // 米白坐垫
  rope: { x: 448, y: 0, w: 64, h: 64 },            // 麻绳
  glass: { x: 384, y: 64, w: 64, h: 64 },          // 灯笼玻璃 (入夜自发光就靠这一块)
  dark: { x: 448, y: 64, w: 64, h: 64 },           // 灯笼铜帽
};
/** 花球拱图集 (px, 原点左上, 1024x1024) —— 0.2.38: 用户的「蘑菇镇秋千花朵素材」切出来的单花 + 叶子 */
const SWING_GARLAND = {
  flowers: [                                       // 14 格, 每格 256px (前 12 格原花/改色, 底排右侧 2 格)
    ...Array.from({ length: 12 }, (_, i) => ({ x: (i % 4) * 256, y: Math.floor(i / 4) * 256, w: 256, h: 256 })),
    { x: 512, y: 768, w: 256, h: 256 }, { x: 768, y: 768, w: 256, h: 256 },
  ],
  leaves: [                                        // 8 格, 每格 128px (底排左半)
    ...Array.from({ length: 8 }, (_, i) => ({ x: (i % 4) * 128, y: 768 + Math.floor(i / 4) * 128, w: 128, h: 128 })),
  ],
};
let swingSeed = 20261231;
function swingRnd() { swingSeed = (swingSeed * 1664525 + 1013904223) % 4294967296; return swingSeed / 4294967296; }

/**
 * 秋千专用盒子: 每个面贴图集里的一个矩形。
 *   wood=true → 木纹沿这个面的长边走 (贴图 V 方向), 按尺寸在木纹区里随机取一段 (每块木头花纹都不一样)
 */
function swingBoxGeo(w, h, d, rect, wood = false) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];      // 面顺序: +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) {
    const du = dims[f][0], dv = dims[f][1];
    let rx = rect.x + 2, ry = rect.y + 2, rw = rect.w - 4, rh = rect.h - 4;
    if (wood) {
      const along = Math.max(du, dv), across = Math.min(du, dv);
      rw = Math.min(rect.w - 4, Math.max(10, Math.round(across * 256)));      // 木纹区按 256px = 1 米取
      rh = Math.min(rect.h - 4, Math.max(10, Math.round(along * 256)));
      rx = rect.x + 2 + Math.floor(swingRnd() * (rect.w - 4 - rw + 1));
      ry = rect.y + 2 + Math.floor(swingRnd() * (rect.h - 4 - rh + 1));
    }
    const U0 = rx / 512, U1 = (rx + rw) / 512, V1 = 1 - ry / 512, V0 = 1 - (ry + rh) / 512;
    const longIsU = du > dv;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k, u = uv.getX(i), v = uv.getY(i);
      const a = longIsU ? u : v, b = longIsU ? v : u;        // a = 沿木纹方向
      uv.setXY(i, U0 + (U1 - U0) * b, V0 + (V1 - V0) * a);
    }
  }
  return geo;
}

const _gUp = new THREE.Vector3(), _gT1 = new THREE.Vector3(), _gT2 = new THREE.Vector3();
/**
 * 一片花 / 叶卡片 (正方形四边形, 材质是 DoubleSide):
 *   P = 中心, n = 朝外法线 (单位向量), size = 边长, rect = 图集里的格子, bright = 顶点亮度, rot = 绕法线转角, flip = 左右镜像
 */
function swingCard(list, P, n, size, rect, bright, rot, flip) {
  const up = Math.abs(n.y) > 0.9 ? _gUp.set(1, 0, 0) : _gUp.set(0, 1, 0);
  const t1 = _gT1.crossVectors(up, n).normalize();
  const t2 = _gT2.crossVectors(n, t1).normalize();
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const ux = t1.x * cs + t2.x * sn, uy = t1.y * cs + t2.y * sn, uz = t1.z * cs + t2.z * sn;
  const vx = n.y * uz - n.z * uy, vy = n.z * ux - n.x * uz, vz = n.x * uy - n.y * ux;      // v = n × u → 正面朝外
  const h = size / 2;
  const u0 = rect.x / 1024, u1 = (rect.x + rect.w) / 1024, v1 = 1 - rect.y / 1024, v0 = 1 - (rect.y + rect.h) / 1024;
  const ua = flip ? u1 : u0, ub = flip ? u0 : u1;
  const K = [[-1, -1, ua, v0], [1, -1, ub, v0], [1, 1, ub, v1], [-1, 1, ua, v1]];
  const pos = new Float32Array(12), nor = new Float32Array(12), uv = new Float32Array(8), col = new Float32Array(12);
  for (let i = 0; i < 4; i++) {
    const k = K[i];
    pos[i * 3] = P.x + (ux * k[0] + vx * k[1]) * h;
    pos[i * 3 + 1] = P.y + (uy * k[0] + vy * k[1]) * h;
    pos[i * 3 + 2] = P.z + (uz * k[0] + vz * k[1]) * h;
    nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
    uv[i * 2] = k[2]; uv[i * 2 + 1] = k[3];
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = bright;
  }
  list.push({ pos, nor, uv, col, idx: [0, 1, 2, 0, 2, 3] });
}

/**
 * 一颗花球: 只铺「朝向 face 的那一半」(另一半埋在梁里 / 被邻居挡住, 不浪费三角),
 *   中间垫几片深色大花片当内芯挡缝, 叶子比花片靠外一点斜着戳出来。
 *   o.n = 整球花片数 (按半径平方缩放) / o.cut = 只留 dot(d, face) > cut 的那部分
 *   o.inner = 内芯片数 / o.leaves = 叶子片数 / o.sizeK = 花片边长 ÷ 半径
 */
function swingBall(list, c, r, face, o = {}) {
  const G = SWING_GARLAND, NF = G.flowers.length, NL = G.leaves.length;
  const nFull = Math.max(10, Math.round((o.n ?? 40) * (r / 0.32) * (r / 0.32)));
  const cut = o.cut ?? -0.2;
  const golden = Math.PI * (3 - Math.sqrt(5)), ph = swingRnd() * 6.283;
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < nFull; i++) {
    const y = 1 - (2 * (i + 0.5)) / nFull, rad = Math.sqrt(Math.max(0, 1 - y * y)), th = i * golden + ph;
    d.set(Math.cos(th) * rad, y, Math.sin(th) * rad);
    if (d.dot(face) < cut) continue;
    p.copy(c).addScaledVector(d, r * (0.9 + swingRnd() * 0.12));
    swingCard(list, p, d, r * (o.sizeK ?? 1.02) * (0.82 + swingRnd() * 0.34),
      G.flowers[(swingRnd() * NF) | 0], 1.0 + swingRnd() * 0.18, swingRnd() * 6.283, swingRnd() < 0.5);
  }
  for (let i = 0, m = o.inner ?? 5; i < m; i++) {                     // 内芯: 深一点的大片, 挡缝
    d.set(swingRnd() - 0.5, swingRnd() - 0.5, swingRnd() - 0.5).normalize();
    if (d.dot(face) < 0) d.negate();
    p.copy(c).addScaledVector(d, r * (0.45 + swingRnd() * 0.25));
    swingCard(list, p, d, r * 1.15, G.flowers[(swingRnd() * NF) | 0], 0.6 + swingRnd() * 0.14, swingRnd() * 6.283, swingRnd() < 0.5);
  }
  for (let i = 0, m = o.leaves ?? 6; i < m; i++) {                    // 叶子: 比花片靠外, 斜着戳出来
    d.set(swingRnd() - 0.5, swingRnd() - 0.5, swingRnd() - 0.5).normalize();
    if (d.dot(face) < -0.1) d.negate();
    const n2 = d.clone().add(_gT1.set(swingRnd() - 0.5, swingRnd() - 0.5, swingRnd() - 0.5).multiplyScalar(0.7)).normalize();
    p.copy(c).addScaledVector(d, r * (1.0 + swingRnd() * 0.18));
    swingCard(list, p, n2, r * (0.72 + swingRnd() * 0.3), G.leaves[(swingRnd() * NL) | 0], 0.62 + swingRnd() * 0.2, swingRnd() * 6.283, swingRnd() < 0.5);
  }
}
function mergeSwingCards(list) {
  const n = list.length;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 12);
  const idx = new Uint16Array(n * 6);
  list.forEach((p, i) => {
    pos.set(p.pos, i * 12); nor.set(p.nor, i * 12); uv.set(p.uv, i * 8); col.set(p.col, i * 12);
    for (let k = 0; k < 6; k++) idx[i * 6 + k] = p.idx[k] + i * 4;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

let swingLanternMat = null, swingInfo = null;
function buildHomeSwing() {
  const S = SWING;
  // ---- 贴图 / 材质 (灯笼自发光贴图: 只有「灯笼玻璃」那一块是亮的, 其它全黑 → 不多花 draw call)
  const atlas = new THREE.TextureLoader().load('./tex/swing-atlas.png', (t) => { if (TOUCH_ONLY) shrinkTexImage(t, 256); });
  const garlandTex = new THREE.TextureLoader().load('./tex/swing-garland.png', (t) => { if (TOUCH_ONLY) shrinkTexImage(t, 512); });
  for (const t of [atlas, garlandTex]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  const gc = document.createElement('canvas'); gc.width = gc.height = 128;
  const gg = gc.getContext('2d');
  gg.fillStyle = '#000'; gg.fillRect(0, 0, 128, 128);
  const gl = SWING_ATLAS.glass;
  gg.fillStyle = '#fff'; gg.fillRect(gl.x / 4, gl.y / 4, gl.w / 4, gl.h / 4);
  const glowTex = new THREE.CanvasTexture(gc);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffc45c, emissiveMap: glowTex, emissiveIntensity: 0 });
  const gmat = new THREE.MeshLambertMaterial({ map: garlandTex, alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide });
  swingLanternMat = mat;

  const group = new THREE.Group();
  group.name = 'homeSwing';
  group.position.set(S.x, 0, S.z);
  group.rotation.y = S.yaw;
  scene.add(group);
  const seatGroup = new THREE.Group();
  seatGroup.name = 'swingSeatGroup';
  seatGroup.position.set(0, S.beamY, 0);          // 原点 = 顶梁 (摆动轴)
  group.add(seatGroup);

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UPV = V(0, 1, 0);
  const W = SWING_ATLAS.wood;
  const fr = [], st = [];
  const place = (list, geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    if (rx || ry || rz) geo.applyMatrix4(_hm.compose(_hv.set(x, y, z), _hq.setFromEuler(_he.set(rx, ry, rz)), _hs.set(1, 1, 1)));
    else geo.translate(x, y, z);
    list.push(geo);
  };

  // ---- ① 木架: 顶梁 + 四条腿 + 棚架 (挑梁 / 前后梁 / 7 根横条) + 三盏灯笼
  place(fr, swingBoxGeo(S.beamLen, S.beamW, S.beamW, W, true), 0, S.beamY, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const A = V(sx * S.apexX, S.beamY, 0), F = V(sx * S.footX, 0, sz * S.footZ);
    const u = A.clone().sub(F).normalize();                          // 沿腿往上
    const side = new THREE.Vector3().crossVectors(u, UPV).normalize();
    if (side.x < 0) side.negate();                                   // 统一朝 +x (不然前后两条腿的 side 会反)
    const fb = new THREE.Vector3().crossVectors(side, u).normalize(); // 腿所在平面内, 垂直于腿
    const g = swingBoxGeo(S.legW, A.distanceTo(F), S.legW, W, true);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(side, u, fb).setPosition(F.clone().lerp(A, 0.5)));
    fr.push(g);
  }
  for (const sx of [-1, 1]) place(fr, swingBoxGeo(0.1, 0.1, S.roofZ * 2 + 0.1, W, true), sx * S.apexX, S.beamY + 0.13, 0);   // 挑梁 (比花球拱短, 不戳出花外)
  for (const sz of [-1, 1]) place(fr, swingBoxGeo(S.beamLen, 0.12, 0.12, W, true), 0, S.roofY, sz * S.roofZ);
  for (let i = 0; i < 7; i++) place(fr, swingBoxGeo(0.08, 0.06, S.roofZ * 2 + 0.08, W, true), -S.apexX + i * (S.apexX / 3), S.roofY + 0.09, 0);
  const lantern = (x, z, drop) => {                                  // 效果图: 两盏挂前梁, 一盏挂后梁
    const yTop = S.roofY - 0.06, yCap = yTop - drop - 0.025;
    place(fr, swingBoxGeo(0.02, drop, 0.02, SWING_ATLAS.rope), x, yTop - drop / 2, z);
    place(fr, swingBoxGeo(0.22, 0.05, 0.22, SWING_ATLAS.dark), x, yCap, z);
    place(fr, swingBoxGeo(0.18, 0.24, 0.18, SWING_ATLAS.glass), x, yCap - 0.145, z);
    place(fr, swingBoxGeo(0.2, 0.03, 0.2, SWING_ATLAS.dark), x, yCap - 0.28, z);
  };
  lantern(-0.85, S.roofZ, 0.30);
  lantern(0.95, S.roofZ, 0.24);
  lantern(0.15, -S.roofZ, 0.34);

  // ---- ② 长椅 (先按地面坐标建, 建完整体挪到「摆动轴」原点)
  for (const sx of [-1, 1]) place(st, swingBoxGeo(0.035, S.beamY - S.armY, 0.035, SWING_ATLAS.rope), sx * S.ropeX, (S.beamY + S.armY) / 2, 0.06);
  place(st, swingBoxGeo(S.benchW, 0.14, S.benchD, W, true), 0, 0.63, 0);                       // 座板
  for (const x of [-1.02, 0, 1.02]) place(st, swingBoxGeo(0.98, 0.12, 0.76, SWING_ATLAS.cream), x, 0.76, 0.01);   // 三个坐垫 (0.2.35 加宽 0.82→0.98; 0.2.36 加深 0.56→0.76)
  for (const sx of [-1, 1]) place(st, swingBoxGeo(0.1, 0.72, 0.1, W, true), sx * 1.49, 1.06, -0.37);             // 靠背立柱
  place(st, swingBoxGeo(S.benchW, 0.1, 0.08, W, true), 0, 1.40, -0.37);                          // 靠背顶档
  place(st, swingBoxGeo(2.98, 0.65, 0.03, W, true), 0, 1.025, -0.40);                             // 靠背薄木板 (把靠垫后面的缝挡上)
  for (const x of [-1.02, 0, 1.02]) place(st, swingBoxGeo(0.98, 0.58, 0.12, SWING_ATLAS.cream), x, 1.06, -0.30, -0.12);  // 三块靠垫 (顶到顶档下沿, 往后靠)
  for (const sx of [-1, 1]) {
    place(st, swingBoxGeo(0.1, 0.07, 0.86, W, true), sx * 1.52, S.armY, 0);                       // 扶手 (0.2.36 跟着加深 0.66→0.86)
    place(st, swingBoxGeo(0.1, 0.36, 0.1, W, true), sx * 1.52, 0.88, 0.35);                       // 扶手前立柱
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) place(st, swingBoxGeo(0.1, 0.16, 0.1, W, true), sx * 1.43, 0.48, sz * 0.33);   // 四条短腿
  const plaid = { x: 152, y: 24, w: 208, h: 208 };                                               // 抱枕取格子布中间 4.4 格
  place(st, swingBoxGeo(0.44, 0.44, 0.18, SWING_ATLAS.cream), -1.02, 1.03, -0.14, -0.30, 0.12);  // 左: 米白
  place(st, swingBoxGeo(0.46, 0.46, 0.18, plaid), 0.02, 1.00, -0.12, -0.35, -0.08);              // 中: 绿白格子
  place(st, swingBoxGeo(0.46, 0.46, 0.18, plaid), 1.02, 1.04, -0.14, -0.28, 0.10);               // 右: 绿白格子
  for (const g of st) g.translate(0, -S.beamY, 0);

  // ---- ③ 花球拱 (0.2.38: 删掉原来的贴纸花藤; 顶梁上几排大小不一的花球 + 两头爆花垂下去 + 叶子塞缝)
  const cards = [];
  const ball = (x, y, z, r, face, o) => swingBall(cards, V(x, y, z), r, face, o);
  for (let i = 0; i < 6; i++) {                                    // 顶梁中排: 压住棚架
    ball(-1.62 + i * 0.648 + (swingRnd() - 0.5) * 0.1, 4.06 + swingRnd() * 0.1, (swingRnd() - 0.5) * 0.14,
      0.33 + swingRnd() * 0.12, UPV, { n: 34 });
  }
  for (let i = 0; i < 4; i++) {                                    // 顶上再顶一层小的, 把"鼓包"堆出来
    ball(-1.2 + i * 0.8 + (swingRnd() - 0.5) * 0.2, 4.38 + swingRnd() * 0.08, (swingRnd() - 0.5) * 0.2,
      0.24 + swingRnd() * 0.08, UPV, { n: 30, inner: 3, leaves: 4 });
  }
  for (const sz of [1, -1]) {
    for (let i = 0; i < 7; i++) {                                  // 前后两排: 压住前后梁
      ball(-1.8 + i * 0.6 + (swingRnd() - 0.5) * 0.1, 3.9 + swingRnd() * 0.08, sz * (0.44 + swingRnd() * 0.1),
        0.28 + swingRnd() * 0.1, V(0, 0.55, sz * 0.83).normalize(), { n: 34 });
    }
    for (let i = 0; i < 7; i++) {                                  // 檐口: 把棚架边挡住
      ball(-1.86 + i * 0.62 + (swingRnd() - 0.5) * 0.1, 3.66 + swingRnd() * 0.08, sz * (0.7 + swingRnd() * 0.08),
        0.22 + swingRnd() * 0.08, V(0, 0.2, sz).normalize(), { n: 30, inner: 3, leaves: 4 });
    }
    for (let i = 0; i < 4; i++) {                                  // 再往下垂几颗 (避开三盏灯笼的位置)
      ball([-1.5, -0.35, 0.45, 1.5][i] + (swingRnd() - 0.5) * 0.12, 3.4 + swingRnd() * 0.08, sz * (0.78 + swingRnd() * 0.06),
        0.16 + swingRnd() * 0.06, V(0, -0.1, sz).normalize(), { n: 26, inner: 2, leaves: 3 });
    }
  }
  for (const sx of [-1, 1]) {                                      // 两头爆花 + 顺着 A 字架垂下去
    ball(sx * 2.04, 3.92, 0.04 * sx, 0.44 + swingRnd() * 0.05, V(sx * 0.45, 0.89, 0).normalize(), { n: 36 });
    ball(sx * 2.2, 3.5, 0.36, 0.35 + swingRnd() * 0.05, V(sx * 0.8, 0.35, 0.5).normalize(), { n: 34 });
    ball(sx * 2.18, 3.48, -0.36, 0.33 + swingRnd() * 0.05, V(sx * 0.8, 0.35, -0.5).normalize(), { n: 34 });
    const yBot = sx < 0 ? 1.0 : 1.5;                               // 效果图: 左边那串垂到快落地, 右边垂到扶手高
    for (let y = 3.05; y >= yBot; y -= 0.36) {                     // 中间一串 (最粗)
      const t = (3.05 - y) / (3.05 - yBot);
      ball(sx * (2.0 + t * 0.08), y + (swingRnd() - 0.5) * 0.08, (swingRnd() - 0.5) * 0.3,
        0.33 - t * 0.13 + swingRnd() * 0.05, V(sx, 0.2, 0).normalize(), { n: 32 });
    }
    for (const sz of [1, -1]) {                                    // 前后各一串, 顺着腿往下
      for (let k = sx < 0 ? 0 : 1; k < 3; k++) {                   // 沿腿: 0 = 脚, 1 = 顶 (右边那串短一截)
        const t = 0.2 + k * 0.2;
        ball(sx * (1.72 - 0.1 * t + 0.18), 3.52 * t, sz * (1.22 * (1 - t) + 0.16), 0.24 - k * 0.03 + swingRnd() * 0.04,
          V(sx * 0.9, 0.2, sz * 0.4).normalize(), { n: 28, inner: 3, leaves: 4 });
      }
      ball(sx * 2.02, 2.75, sz * 0.42, 0.26 + swingRnd() * 0.05, V(sx * 0.9, 0.15, sz * 0.4).normalize(), { n: 28, inner: 3, leaves: 4 });
      ball(sx * 2.04, 2.2, sz * 0.62, 0.22 + swingRnd() * 0.04, V(sx * 0.9, 0.15, sz * 0.4).normalize(), { n: 26, inner: 3, leaves: 4 });
    }
  }
  const NL = SWING_GARLAND.leaves.length;
  const leaf = (x, y, z, n, size, bright) => swingCard(cards, V(x, y, z), n, size,
    SWING_GARLAND.leaves[(swingRnd() * NL) | 0], bright, swingRnd() * 6.283, swingRnd() < 0.5);
  for (let i = 0; i < 60; i++) {                                   // 顶面花球之间的缝
    leaf((swingRnd() - 0.5) * 4.0, 3.75 + swingRnd() * 0.6, (swingRnd() - 0.5) * 1.3,
      V(swingRnd() - 0.5, 0.75 + swingRnd() * 0.5, swingRnd() - 0.5).normalize(), 0.18 + swingRnd() * 0.12, 0.62 + swingRnd() * 0.2);
  }
  for (const sz of [1, -1]) for (let i = 0; i < 16; i++) {          // 檐口往下垂的叶子
    leaf((swingRnd() - 0.5) * 3.9, 3.3 + swingRnd() * 0.2, sz * (0.74 + swingRnd() * 0.1),
      V(swingRnd() - 0.5, 0.1, sz).normalize(), 0.15 + swingRnd() * 0.1, 0.6 + swingRnd() * 0.2);
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 14; i++) {          // 两侧垂花末梢的叶子
    leaf(sx * (2.04 + swingRnd() * 0.14), 0.85 + swingRnd() * 2.1, (swingRnd() - 0.5) * 0.9,
      V(sx, swingRnd() - 0.5, swingRnd() - 0.5).normalize(), 0.16 + swingRnd() * 0.1, 0.6 + swingRnd() * 0.2);
  }

  const frame = new THREE.Mesh(mergeTexGeos(fr), mat);
  frame.name = 'swingFrame'; frame.castShadow = true; frame.receiveShadow = false;
  group.add(frame);
  const seat = new THREE.Mesh(mergeTexGeos(st), mat);
  seat.name = 'swingSeat'; seat.castShadow = true; seat.receiveShadow = false;
  seatGroup.add(seat);
  const garland = new THREE.Mesh(mergeSwingCards(cards), gmat);
  garland.name = 'swingGarland'; garland.castShadow = false; garland.receiveShadow = false;
  group.add(garland);
  const sit = new THREE.Object3D();
  sit.name = 'interaction_sit';
  sit.position.set(0, S.seatY - S.beamY, 0.12);
  seatGroup.add(sit);

  // 障碍圆: 中心一个大的 + 两端各一个 (本地 x = 世界 -z)
  obstacles.push({ x: S.x, z: S.z, r: 1.35 }, { x: S.x, z: S.z - 1.5, r: 1.2 }, { x: S.x, z: S.z + 1.5, r: 1.2 });
  group.updateMatrixWorld(true);
  const wp = sit.getWorldPosition(new THREE.Vector3());
  swingInfo = {
    x: S.x, z: S.z, yaw: S.yaw, top: S.garlandTop, seatY: S.seatY, meshes: 3,
    tris: (frame.geometry.index.count + seat.geometry.index.count + garland.geometry.index.count) / 3,
    sit: { x: +wp.x.toFixed(2), y: +wp.y.toFixed(2), z: +wp.z.toFixed(2) },
  };
  if (window.__town) window.__town.swing = group;
  return group;
}

// ============================================================ 二楼阳台 月季花球 (0.2.40, 用户: 大大小小的堆满栏杆 / 爆花 / 多用绿叶下垂)
/**
 * 素材: 花园素材/朱丽叶.png → 10 朵不同角度 + 4 个改色 = 14 格花 (256px), 叶子沿用秋千那 8 片 (128px);
 * 图集 tex/rose-garland.png (1024x1024, 布局与 swing-garland.png 一样)。
 * 挂法: 【房子本地坐标】(跟 buildHomeHouse 同一套) —— 栏杆正面 z=3.65 / 扶手顶 y=5.36 / 半宽 2.69, 侧面 x=±2.69。
 * 独立 Group (1 个 draw call), 不进烘焙; 位置 / 朝向从 buildPlace 记下的 homePlaceXf 取。
 * 花球: 发酵过的蓬松球 (低频起伏 + 位置偏移 + 叶子支棱), 花心基本朝外 (tilt 0.08)。
 */
const BALCONY_ROSE = { x0: -2.69, x1: 2.69, railZ: 3.65, railTopY: 5.36, sideZ0: 2.55, sideZ1: 3.55 };
let homePlaceXf = null;

function roseRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 一颗蓬松的月季花球: 低频起伏的半径 + 位置随机偏 + 叶子支棱; 花心基本朝外。
 *   q: R / n(花片数) / sizeK / sizeVar / tilt / amp / jit / side / inner / leaves / leafK / leafOut / sx,sy,sz
 */
function roseBall(list, rand, c, q) {
  const G = SWING_GARLAND, NF = G.flowers.length, NL = G.leaves.length;
  const R = q.R, sx = q.sx ?? 1, sy = q.sy ?? 1, sz = q.sz ?? 1;
  const golden = Math.PI * (3 - Math.sqrt(5)), ph = rand() * 6.283;
  const p1 = rand() * 6.283, p2 = rand() * 6.283, p3 = rand() * 6.283;      // 低频起伏相位 → 每颗鼓包位置不一样
  const d = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), tmp = new THREE.Vector3();
  const lump = (v) => 1 + q.amp * ((Math.sin(3.1 * v.x + p1) + Math.sin(2.7 * v.y + p2) + Math.sin(3.4 * v.z + p3)) / 3);
  for (let i = 0; i < q.n; i++) {
    const y = 1 - (2 * (i + 0.5)) / q.n, rad = Math.sqrt(Math.max(0, 1 - y * y)), th = i * golden + ph;
    d.set(Math.cos(th) * rad, y, Math.sin(th) * rad);
    p.copy(d).multiplyScalar(R * lump(d) * (1 + (rand() - 0.5) * 2 * q.jit));
    tmp.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).multiplyScalar(R * q.side * 2);   // 切向错位
    p.add(tmp);
    p.x *= sx; p.y *= sy; p.z *= sz;
    p.add(c);
    n.copy(d).addScaledVector(tmp.set(rand() - 0.5, rand() - 0.5, rand() - 0.5), q.tilt).normalize();
    swingCard(list, p, n, R * q.sizeK * (1 - q.sizeVar + 2 * q.sizeVar * rand()),
      G.flowers[(rand() * NF) | 0], 0.92 + rand() * 0.16, rand() * 6.283, rand() < 0.5);
  }
  for (let i = 0; i < q.inner; i++) {                                     // 内芯: 挡缝
    d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    p.copy(d).multiplyScalar(R * (0.45 + rand() * 0.3));
    p.x *= sx; p.y *= sy; p.z *= sz;
    p.add(c);
    n.copy(d).addScaledVector(tmp.set(rand() - 0.5, rand() - 0.5, rand() - 0.5), 0.5).normalize();
    swingCard(list, p, n, R * 1.05, G.flowers[(rand() * NF) | 0], 0.54 + rand() * 0.14, rand() * 6.283, rand() < 0.5);
  }
  for (let i = 0; i < q.leaves; i++) {                                    // 叶子: 支棱, 比花靠外, 法线大角度歪
    d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    p.copy(d).multiplyScalar(R * (q.leafOut + rand() * 0.3));
    p.x *= sx; p.y *= sy; p.z *= sz;
    p.add(c);
    for (let k = 0; k < 8; k++) {
      n.copy(d).addScaledVector(tmp.set(rand() - 0.5, rand() - 0.5, rand() - 0.5), 1.15).normalize();
      if (Math.abs(n.dot(d)) > 0.42) break;                                // 别正好侧对镜头 (会看成一根细条)
    }
    swingCard(list, p, n, R * q.leafK * (0.7 + rand() * 0.5), G.leaves[(rand() * NL) | 0],
      0.52 + rand() * 0.24, rand() * 6.283, rand() < 0.5);
  }
}

/** 一条垂下来的串: 起步于 (x,y,z), 往下 len 米, 往 (nx,nz) 方向倒一点; 多用叶子 + 零星几朵月季 */
function roseTrail(list, rand, o) {
  const G = SWING_GARLAND, NF = G.flowers.length, NL = G.leaves.length;
  const steps = Math.max(4, Math.round(o.len / 0.075));
  const lat = rand() * 6.283, nx = o.nx || 0, nz = o.nz || 1;
  const d = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    p.set(o.x + nx * 0.2 * o.len * t + Math.sin(t * 4.5 + lat) * 0.05,
          o.y - o.len * t,
          o.z + nz * 0.2 * o.len * t + Math.cos(t * 4.2 + lat) * 0.05);
    // 叶子: 朝外 + 随机, 大小杂 (每步 1~2 片)
    n.set(nx + (rand() - 0.5) * 0.8, (rand() - 0.5) * 0.5, nz + (rand() - 0.5) * 0.8).normalize();
    swingCard(list, p, n, 0.11 + rand() * 0.11, G.leaves[(rand() * NL) | 0], 0.5 + rand() * 0.26, rand() * 6.283, rand() < 0.5);
    if (rand() < 0.6) {
      tmp.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.07).add(p);
      n.set(nx + (rand() - 0.5) * 1.1, (rand() - 0.5) * 0.7, nz + (rand() - 0.5) * 1.1).normalize();
      swingCard(list, tmp, n, 0.12 + rand() * 0.1, G.leaves[(rand() * NL) | 0], 0.46 + rand() * 0.24, rand() * 6.283, rand() < 0.5);
    }
    // 零星月季
    if (i > 1 && rand() < 0.22) {
      tmp.set(nx + (rand() - 0.5) * 0.5, 0.1, nz + (rand() - 0.5) * 0.5).normalize();
      swingCard(list, p, tmp, 0.16 + rand() * 0.08, G.flowers[(rand() * NF) | 0], 0.92 + rand() * 0.14, rand() * 6.283, rand() < 0.5);
    }
  }
}

function buildBalconyRoses() {
  if (!homePlaceXf) return null;
  const B = BALCONY_ROSE, G = SWING_GARLAND, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rand = roseRng(20270101);
  const tex = new THREE.TextureLoader().load('./tex/rose-garland.png', (t) => { if (TOUCH_ONLY) shrinkTexImage(t, 512); });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide });
  const list = [];

  const ballAt = (x, y, z, R, extra) => {
    roseBall(list, rand, V(x, y, z), {
      R, n: 18, sizeK: 1.0, sizeVar: 0.28, tilt: 0.08, amp: 0.16, jit: 0.09, side: 0.16,
      inner: 7, leaves: 12, leafK: 0.6, leafOut: 1.02, sx: 1, sy: 0.94, sz: 1, ...(extra || {}),
    });
  };
  const W = B.x1 - B.x0;

  // ① 扶手上一整排 (大大小小, 坐在扶手上往栏外鼓)
  for (let x = B.x0 + 0.08; x <= B.x1 - 0.05; x += 0.29) {
    const R = 0.2 + rand() * 0.13;
    ballAt(x + (rand() - 0.5) * 0.08, B.railTopY + R * 0.55, B.railZ + 0.02 + R * 0.42, R,
      { n: 20, sy: 0.9 + rand() * 0.16, sx: 0.95 + rand() * 0.12 });
  }
  // ② 上面再堆几坨 (高高低低的鼓包, 中间高两头低)
  for (const mx of [-2.26, -1.18, -0.06, 1.04, 2.16]) {
    const R = 0.2 + rand() * 0.1;
    ballAt(mx + (rand() - 0.5) * 0.16, B.railTopY + 0.4 + rand() * 0.12, B.railZ + 0.02 + rand() * 0.05, R,
      { n: 18, inner: 6, leaves: 10 });
    const R2 = 0.15 + rand() * 0.07;
    ballAt(mx + (rand() < 0.5 ? -1 : 1) * (0.24 + rand() * 0.06), B.railTopY + 0.26 + rand() * 0.08, B.railZ + 0.06 + rand() * 0.05, R2,
      { n: 14, inner: 5, leaves: 8 });
  }
  // ③ 四坨大的 "爆花"
  for (const bx of [-1.82, -0.5, 0.72, 1.94]) {
    ballAt(bx + (rand() - 0.5) * 0.18, B.railTopY + 0.24 + rand() * 0.1, B.railZ + 0.13, 0.29 + rand() * 0.1,
      { n: 26, inner: 9, leaves: 15 });
  }
  // ④ 栏杆立柱那一段 (把栏杆糊住)
  for (let x = B.x0 + 0.2; x <= B.x1 - 0.15; x += 0.33) {
    const R = 0.16 + rand() * 0.1;
    ballAt(x + (rand() - 0.5) * 0.12, B.railTopY - 0.26 - rand() * 0.2, B.railZ + 0.14 + rand() * 0.1, R,
      { n: 14, inner: 5, leaves: 8 });
  }
  // ⑤ 溢出到楼板封檐外面 (往下淌)
  for (let x = B.x0 + 0.3; x <= B.x1 - 0.25; x += 0.55) {
    const R = 0.13 + rand() * 0.07;
    ballAt(x + (rand() - 0.5) * 0.2, 4.63 + rand() * 0.12, B.railZ + 0.24 + rand() * 0.06, R,
      { n: 12, inner: 4, leaves: 7 });
  }
  // ⑥ 两侧栏杆 (各一排 + 下面一排 + 角上那坨)
  for (const sx of [-1, 1]) {
    for (let z = B.sideZ0 + 0.2; z <= B.sideZ1; z += 0.3) {
      const R = 0.18 + rand() * 0.1;
      ballAt(sx * (B.x1 + 0.02 + R * 0.35), B.railTopY + R * 0.5, z + (rand() - 0.5) * 0.08, R, { n: 16, inner: 6, leaves: 10 });
    }
    for (let z = B.sideZ0 + 0.3; z <= B.sideZ1; z += 0.34) {
      const R = 0.14 + rand() * 0.07;
      ballAt(sx * (B.x1 + 0.14), B.railTopY - 0.28 - rand() * 0.14, z + (rand() - 0.5) * 0.1, R, { n: 12, inner: 4, leaves: 7 });
    }
    ballAt(sx * (B.x1 + 0.07), B.railTopY + 0.3 + rand() * 0.08, B.railZ + 0.06, 0.26 + rand() * 0.07, { n: 22, inner: 8, leaves: 13 });
  }
  // ⑦ 垂下来的串: 正面 18 条 (长短不一, 从花堆里钻出来) + 两侧各 3 条
  for (let i = 0; i < 18; i++) {
    const x = B.x0 + 0.14 + i * ((W - 0.28) / 17) + (rand() - 0.5) * 0.14;
    roseTrail(list, rand, { x, y: B.railTopY - 0.12 - rand() * 0.3, z: B.railZ + 0.24 + rand() * 0.1, len: 0.4 + rand() * 0.7, nx: 0, nz: 1 });
  }
  for (const sx of [-1, 1]) for (const z of [2.8, 3.12, 3.44]) {
    roseTrail(list, rand, { x: sx * (B.x1 + 0.17), y: B.railTopY - 0.1 - rand() * 0.2, z, len: 0.35 + rand() * 0.45, nx: sx, nz: 0 });
  }
  // ⑧ 散叶 (从花堆里支棱出来, 多用绿叶)
  for (let i = 0; i < 70; i++) {
    const x = B.x0 + 0.05 + rand() * (W - 0.1);
    const y = B.railTopY - 0.45 + rand() * 0.85;
    const z = B.railZ + 0.1 + rand() * 0.26;
    const n = new THREE.Vector3((rand() - 0.5) * 0.8, (rand() - 0.5) * 0.7, 1).normalize();
    swingCard(list, V(x, y, z), n, 0.15 + rand() * 0.13, G.leaves[(rand() * G.leaves.length) | 0], 0.55 + rand() * 0.25, rand() * 6.283, rand() < 0.5);
  }
  for (const sx of [-1, 1]) for (let i = 0; i < 8; i++) {
    const z = B.sideZ0 + 0.1 + rand() * (B.sideZ1 - B.sideZ0);
    const y = B.railTopY - 0.4 + rand() * 0.75;
    const n = new THREE.Vector3(sx, (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.8).normalize();
    swingCard(list, V(sx * (B.x1 + 0.12 + rand() * 0.14), y, z), n, 0.15 + rand() * 0.12, G.leaves[(rand() * G.leaves.length) | 0], 0.55 + rand() * 0.25, rand() * 6.283, rand() < 0.5);
  }

  const g = new THREE.Group();
  g.name = 'balconyRoses';
  g.position.set(homePlaceXf.x, 0, homePlaceXf.z);
  g.rotation.y = homePlaceXf.yaw;
  g.scale.setScalar(homePlaceXf.scale);          // 0.2.46: 卡片是房子本地坐标 → 跟着 HOME.scale (1.4 倍) 一起放大
  const mesh = new THREE.Mesh(mergeSwingCards(list), mat);
  mesh.name = 'balconyRosesMesh';
  mesh.castShadow = false; mesh.receiveShadow = false;
  g.add(mesh);
  scene.add(g);
  if (window.__town) window.__town.balconyRoses = g;
  return g;
}

// ------------------------------------------------------------ 0.2.46 新家院子: 餐桌 + 炭烤炉 + 彩色石板路
/**
 * 彩色石板路 (16 块扁方砖): 蜂蜜小屋 garden 层同参数 (见 HOME_YARD.slabs), 铺在旧房台阶前 → 接上镇上的石板路。
 *   走烘焙 (0 draw call): 挂在 bakeRoot 下, 组【不带 placeId】→ 点彩砖只当点地面 (不算点房子); 投影 / 接影跟镇上布景一样。
 *   尺寸: 横向 (世界 z) 1.4712 / 进深 (世界 x) 0.576 / 高 0.0608, 中心 y 0.0456 (顶面 0.076, 略高于旧石板路 0.06, 不打架)。
 *   ⚠️ 必须在 bakeAll() 之前调 (buildHomeEntrance 里)。
 */
function buildHomeSlabs(parent) {
  const S = HOME_YARD.slabs;
  const mats = S.colors.map((c) => mat(c, { roughness: 0.84 }));
  const g = new THREE.Group();
  g.name = 'homeYardSlabs';
  for (let i = 0; i < S.n; i++) {
    const a = i * S.phase;
    const m = mesh(new THREE.BoxGeometry(S.w, S.h, S.d), mats[i % 2], S.x0 + i * S.dx, S.y, S.z0 - S.wobbleZ * Math.sin(a));
    m.rotation.y = Math.PI / 2 + S.wobbleYaw * Math.sin(a);
    m.name = 'homeYardSlab' + i;
    g.add(m);
  }
  parent.add(g);
  return g;
}

/**
 * 0.2.46: 蜂蜜小屋院子留下的两件大件 —— 六人长桌 (+ 6 把原木软垫餐椅) / 翻盖炭烤炉, 摆进旧洋楼的房侧院地 (位置见 HOME_YARD)。
 *   几何来自 home-extras.js (buildHomeYardPieces): 长桌 1 个 Mesh + 6 把椅子 1 个 InstancedMesh + 烤炉 1 个 Mesh = 3 draw call;
 *   材质 MeshStandardMaterial + 顶点色 (受光: 昼夜 / 天气 / 雾跟镇上同一套), 投影 + 接影。
 *   同时把障碍圆并进 obstacles (餐桌: 中心 1 颗 + 椅子四个角各 1 颗; 烤炉 1 颗) → 走路 / 寻路都绕开。
 *   在 bakeAll() 之后调 (不进烘焙), 在 start() 的 shadowMap.needsUpdate 之前 → 启动时一起烘进阴影图。
 */
function buildHomeYard() {
  const pieces = buildHomeYardPieces();
  const Y = HOME_YARD, s = Y.scale;
  const g = new THREE.Group();
  g.name = 'homeYard';
  for (const [obj, place] of [[pieces.dining, Y.dining], [pieces.grill, Y.grill]]) {
    obj.position.set(place.x, 0, place.z);
    obj.rotation.y = place.yaw;
    obj.scale.setScalar(s);
    g.add(obj);
  }
  scene.add(g);
  homeYardGroup = g;
  // 障碍圆 (世界坐标; 模型外接盒 ×0.8: 餐桌+椅子 x ±1.27 / z ±1.36, 烤炉 x ±0.74 / z ±0.64):
  //   长桌长边沿世界 z (yaw π/2) → 两排椅子在 x 两侧 (x ±0.9 附近), 四个角各补一颗
  const obs = [
    { x: Y.dining.x, z: Y.dining.z, r: 1.4 },
    { x: Y.dining.x - 0.85, z: Y.dining.z - 0.55, r: 0.95 },
    { x: Y.dining.x - 0.85, z: Y.dining.z + 0.55, r: 0.95 },
    { x: Y.dining.x + 0.85, z: Y.dining.z - 0.55, r: 0.95 },
    { x: Y.dining.x + 0.85, z: Y.dining.z + 0.55, r: 0.95 },
    { x: Y.grill.x, z: Y.grill.z, r: 1.0 },
  ];
  for (const o of obs) obstacles.push(o);
  const S = Y.slabs;
  homeYardInfo = {
    dining: { x: Y.dining.x, z: Y.dining.z, yaw: Y.dining.yaw, scale: s, half: [1.27, 1.36] },
    grill: { x: Y.grill.x, z: Y.grill.z, yaw: Y.grill.yaw, scale: s, half: [0.74, 0.64] },
    pieces: HOME_YARD_PIECES,
    obstacles: obs.length,
    slabs: S.n,
    slabRangeX: [+(S.x0 - S.d / 2).toFixed(3), +(S.x0 + (S.n - 1) * S.dx + S.d / 2).toFixed(3)],
    homeScale: HOME.scale,
  };
  return g;
}

function buildCottonPlace(p) {
  const scale = p.scale || 1;
  const d = faceDir(p);
  const yaw = Math.atan2(d.x, d.z) + (p.rot || 0);
  cotton = buildCottonCottage(scene, { x: p.x, y: 0.02, z: p.z, yaw, scale });
  const clickR = 6.0, clickH = 11;
  const zone = new THREE.Mesh(
    new THREE.CylinderGeometry(clickR * scale, clickR * scale, clickH * scale, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(p.x, 0.02 + (clickH * scale) / 2, p.z);
  zone.userData.placeId = p.id;
  scene.add(zone);
  clickables.push(zone);
  for (const [lx, lz, r, h] of [[-2.75, -1, 2.95, 3.4], [2.22, -1.35, 3.25, 6.6]]) {
    const w = cotton.toWorld(lx, lz);
    const proxy = new THREE.Mesh(
      new THREE.CylinderGeometry(r * scale, r * scale, h * scale, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    proxy.position.set(w.x, 0.02 + (h * scale) / 2, w.z);
    proxy.userData.pickPlace = p.id;
    proxy.userData.cottonProxy = true;
    proxy.updateMatrixWorld(true);
    solidExtras.push(proxy);
    scene.add(proxy);
  }
  const fw = cotton.toWorld(-1.86, 0.22);          // 门厅 (foyer)
  const approach = new THREE.Vector3(fw.x, 0, fw.z);
  const look = { x: p.x - 0.4, y: 2.5, z: p.z, yaw, pitch: 0.14, dist: 18.5 };
  return { approach, look, zoneR: 3.1 };
}

function buildCafePlace(p) {
  if (!cafeData) return null;                    // 模型没拉下来 → 这间店先不建 (别留一堵看不见的碰撞)
  const scale = p.scale || 1;
  const d = faceDir(p);
  const yaw = Math.atan2(d.x, d.z) + (p.rot || 0);
  const f = { x: Math.sin(yaw), z: Math.cos(yaw) };
  cafe = buildStrawberryCafe(scene, { x: p.x, y: 0, z: p.z, yaw, scale }, cafeData);
  // 整座花园 + 屋身的隐形圆柱热区 (粗筛: 射线穿过它才去射实物 / 地面落点; 跟别家房子同一个套路)
  const clickR = 5.6, clickH = 11.4;
  const zone = new THREE.Mesh(
    new THREE.CylinderGeometry(clickR * scale, clickR * scale, clickH * scale, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(p.x, (clickH * scale) / 2, p.z);
  zone.userData.placeId = p.id;
  scene.add(zone);
  clickables.push(zone);
  // 屋身 / 屋顶的隐形代理 (点墙 / 屋顶算点中这家店; 三个圆柱取自原包壳层包围盒: 一层墙到檐口 / 穹顶 / 顶心草莓)
  for (const [r, y0, h] of [[3.9, 0, 7.2], [3.8, 7.0, 2.2], [2.2, 9.0, 2.3]]) {
    const proxy = new THREE.Mesh(
      new THREE.CylinderGeometry(r * scale, r * scale, h * scale, 16),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    proxy.position.set(p.x, (y0 + h / 2) * scale, p.z);
    proxy.userData.pickPlace = p.id;
    proxy.userData.cafeProxy = true;
    proxy.updateMatrixWorld(true);
    solidExtras.push(proxy);
    scene.add(proxy);
  }
  // 落脚点 = 一楼门内 (本地 0, 2.3; 门洞正前方, 四周没有家具) —— 点餐厅 / AI 叫「去草莓餐厅」= 走进店里站定
  const aw = cafe.toWorld(0, 2.3);
  const approach = new THREE.Vector3(aw.x, 0, aw.z);
  // 近景机位 (点餐厅 → 正对店门): dist 14 让相机停在主路和糖果屋树冠之间的空处 (-4.7, 25.9), 不会钻进对面树冠
  const look = { x: p.x + f.x * 0.6 * scale, y: 3.25, z: p.z + f.z * 0.6 * scale, yaw, pitch: 0.13, dist: 14 };
  return { approach, look, zoneR: 3.6 * scale };
}

function buildPlace(p) {
  const g = new THREE.Group();
  const scale = p.scale || 1;
  // 0.2.49: 棉花糖小屋走自己的建造流程 (不进烘焙 / 不 push 障碍圆 / 屋内碰撞由模块管)
  if (p.style === 'cotton') return buildCottonPlace(p);
  // 0.2.50: 草莓餐厅 —— 模型 + 内部碰撞走 strawberry-cafe.js (不 push 大障碍圆 / 没有门热点)
  if (p.style === 'cafe') return buildCafePlace(p);
  let approachDist = 4.7, obstacleR = 2.9, clickR = 4.1, clickH = 6.4;
  if (p.kind === 'castle') {
    // 0.2.41: 只建门头 (四座小尖顶塔 + 公园绿色灯带拱门上的立体字 + 环绕全园的长城围墙 + 气球 + 招牌); 大圆蘑菇挪到 CASTLE_MUSH 单独建 (见下);
    //   obstacleR 0 = 不用一颗大圆把整个门洞堵死 (以前人走到拱门就被顶回来 → 提示「那边过不去」);
    //   障碍改成沿长城围墙 / 四座门塔 / 拱门两柱 / 墙塔 / 大圆蘑菇分别补小圆 (见下面 castle 那段)。
    buildCastle(g, p);
    approachDist = 9.5; obstacleR = 0; clickR = 7.2; clickH = 11;
  } else if (p.style === 'mushroom') {
    buildMushroomHouse(g);
    clickH = 6.6;
  } else if (p.style === 'tower') {
    buildTowerHouse(g);
    clickH = 9.4;
  } else if (p.style === 'cupcake') {
    buildCupcakeHouse(g);
    clickH = 7.4;
  } else if (p.style === 'candy') {
    buildCandyHouse(g);
    clickH = 6.6;
  } else if (p.style === 'candytree') {
    buildCandyTreeHouse(g);
    obstacleR = 2.0; clickR = 5.2; clickH = 10.4;      // 树屋又高又大: 热区/障碍圈按它自己的尺寸来
  } else if (p.style === 'home') {
    // 0.2.46: 旧华夫洋楼回归 (+ HOME.scale 1.4 → 面宽 13.2 / 主屋脊 12.4 / 山尖 13.64); 主体由 HOME_OBSTACLES 网格铺满 (半径 ×scale), 这圈只兜住门廊一带; 热区 (clickR 6.8 × 1.4 = 9.52) 要盖住左翼 (本地 x 到 -6.25)
    buildHomeHouse(g);
    approachDist = HOME.approachDist; obstacleR = 3.2; clickR = 6.8; clickH = 10.6;
  } else {
    buildCakeHouse(g);
    clickH = 7.6;
  }
  const d = faceDir(p);
  // 2026-12-29: 门摆好之后的【实际】朝向 (含 p.rot) —— 门垫 / 站位 / 近景机位都按它算。
  //   以前只用 faceDir (正东/正西), rot 歪得多的房子 (糖果树屋 rot=-0.62) 门垫会摆到侧面去。
  const yaw = Math.atan2(d.x, d.z) + (p.rot || 0);
  const f = { x: Math.sin(yaw), z: Math.cos(yaw) };
  g.position.set(p.x, 0, p.z);
  g.rotation.y = yaw;                                   // 本地 +z (门) 朝路, 再歪一点点
  g.scale.setScalar(scale);
  // 0.2.40: 记下新家的世界摆放 (阳台月季花球要按同一套本地坐标挂上去)
  if (p.style === 'home') homePlaceXf = { x: p.x, z: p.z, yaw, scale };
  g.userData.placeId = p.id;                            // 0.2.28: 烘焙时按顶点区间记下「这块面属于哪间房」
  bakeRoot.add(g);

  if (obstacleR > 0) obstacles.push({ x: p.x, z: p.z, r: obstacleR * scale });
  // 糖果树屋伸到院子里的东西 (滑梯落地段 / 滑梯柱子 / 邮箱) 补障碍圆, 别让人从上面穿过去
  if (p.style === 'candytree') {
    g.updateMatrixWorld(true);
    for (const [lx, lz, r] of CANDYTREE_OBSTACLES) {
      const w = g.localToWorld(new THREE.Vector3(lx, 0, lz));
      obstacles.push({ x: w.x, z: w.z, r });
    }
  }
  // 0.2.21 新家: 门廊 / 台阶 / 左翼墙 / 墙角伸出主障碍圆的部分 → 补小圆障碍, 别让人从上面穿过去
  // 0.2.46: HOME_OBSTACLES 的半径是「本地米」(跟 HOME.scale=1 时一样) → 放大后世界半径要 ×scale, 不然房子大了圆还是原来的大小
  if (p.style === 'home') {
    g.updateMatrixWorld(true);
    for (const [lx, lz, r] of HOME_OBSTACLES) {
      const w = g.localToWorld(new THREE.Vector3(lx, 0, lz));
      obstacles.push({ x: w.x, z: w.z, r: r * scale });
    }
  }
  // 0.2.41: 长城围墙 (南墙压在园门线上, 门洞 = 绿色灯带拱门两柱之间) → 沿墙每 ~1 局部米补一颗小圆障碍 (r 0.62, 相邻重叠穿不过), 别让人穿墙
  //   局部: 南墙 z=R(6.5) 分两段 xW→-half / half→xE; 西墙 x=xW、东墙 x=xE 从 R 到 zN; 北墙 z=zN 从 xW 到 xE (门心 x=-3 → 东西不对称)
  //   世界 = p.x + lx*scale, p.z + lz*scale (城堡 yaw=0); 最远角世界半径 ≈94 < WALK_RADIUS 96; 墙压在园外草带边 (公园围栏在墙里侧 ~3.2m)
  if (p.kind === 'castle') {
    const WL = CASTLE_WALL;
    const at = (lx, lz, r = 0.62) => obstacles.push({ x: p.x + lx * scale, z: p.z + lz * scale, r });
    const wallObs = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len));
      for (let i = 0; i <= n; i++) at(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
    };
    wallObs(WL.xW, WL.R, -CASTLE_GATE.half, WL.R);       // 南墙西段 (西角 → 拱门西柱)
    wallObs(CASTLE_GATE.half, WL.R, WL.xE, WL.R);        // 南墙东段 (拱门东柱 → 东角)
    wallObs(WL.xW, WL.R, WL.xW, WL.zN);                  // 西墙
    wallObs(WL.xE, WL.R, WL.xE, WL.zN);                  // 东墙
    wallObs(WL.xW, WL.zN, WL.xE, WL.zN);                 // 北墙
    for (const [lx, lz] of CASTLE_WALL_TOWERS) at(lx, lz, 1.7);
    // 门头: 四座小尖顶塔 (CASTLE_TOWERS, 全在南墙线上) + 绿色拱门两根柱子 (局部 ±half, z=R) → 只堵柱子, 拱门中间 ~10m 宽的口子能走
    for (const [lx, lz] of CASTLE_TOWERS) at(lx, lz, 1.25);
    for (const sx of [-1, 1]) at(sx * CASTLE_GATE.half, WL.R, 0.6);
    // 0.2.44: 绿色拱门两柱的障碍圆 (原来在 astra1-park.js 的 park.obstacles 里: 世界 x −8 / +2, z −27.9, r 0.8)
    for (const sx of [-1, 1]) obstacles.push({ x: PARK_GREEN_ARCH.x + sx * PARK_GREEN_ARCH.r, z: PARK_GREEN_ARCH.z, r: 0.8 });
    // 大圆蘑菇: 单独建一组挂进 bakeRoot (跟着烘焙), 摆在 CASTLE_MUSH, 自己一颗 r 3.8*scale 的障碍圆 (buildProps 的 free() 查 obstacles → 随机花草会让开)
    const mg = new THREE.Group();
    buildCastleMushroom(mg);
    mg.position.set(CASTLE_MUSH.x, 0, CASTLE_MUSH.z);
    mg.rotation.y = CASTLE_MUSH.yaw;
    mg.scale.setScalar(scale);
    mg.userData.placeId = p.id;
    bakeRoot.add(mg);
    obstacles.push({ x: CASTLE_MUSH.x, z: CASTLE_MUSH.z, r: 3.8 * scale });
  }
  const zone = new THREE.Mesh(
    new THREE.CylinderGeometry(clickR * scale, clickR * scale, clickH * scale, 16),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  zone.position.set(p.x, (clickH * scale) / 2, p.z);
  zone.userData.placeId = p.id;
  scene.add(zone);
  clickables.push(zone);
  // 房门点击热点 (2026-12-28, 0.2.9): 只有开了张、且在 PLACES 里写了 doorZ 的店才有。
  //   0.2.37 (2026-12-31): 城堡没有 addDoor, 改在 PLACES 里写 gate: [x, y, z] (房子本地坐标) + gateSize: [w, h, d] 摆同一个热点。
  //   · 不能挂在房子 g 上 (g 之后会被 bakeAll 合并掉) → 单独 scene.add, 位置按房子变换算到世界坐标
  //   · 门热点在房子的圆柱热区【里面】→ 射线会先打中圆柱, 所以 onTap / hitTest 里门命中优先 (findDoorHit)
  if (p.ready && (typeof p.doorZ === 'number' || Array.isArray(p.gate))) {
    g.updateMatrixWorld(true);
    const gs = Array.isArray(p.gateSize) ? p.gateSize : [2.05, 2.85, 0.6];
    const doorW = g.localToWorld(Array.isArray(p.gate)
      ? new THREE.Vector3(p.gate[0], p.gate[1], p.gate[2])                     // 城堡拱门中心 (本地坐标)
      : new THREE.Vector3(0, 1.2, p.doorZ + 0.16));                            // 门扇中心 (局部 z 就是 addDoor 那 z)
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(gs[0], gs[1], gs[2]),                               // 比门扇 (1.75×2.45) / 拱门洞口放大一点, 手机上好点
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    door.position.copy(doorW);
    door.rotation.y = g.rotation.y;
    door.scale.setScalar(scale);
    door.userData.placeId = p.id;
    door.userData.door = true;
    scene.add(door);
    clickables.push(door);
    doorSpots[p.id] = { x: doorW.x, y: doorW.y, z: doorW.z, yaw: g.rotation.y };
  }
  const approach = new THREE.Vector3(p.x + f.x * approachDist * scale, 0, p.z + f.z * approachDist * scale);
  if (p.style !== 'home') doorPad(approach, scale);       // 0.2.20 新家门口铺的是真石板路 (buildHomeEntrance), 不用奶油垫
  // 近景机位 (点这间房 → 镜头推近看门脸): 焦点在门脸前一点, 相机站在门脸正前方 (沿门实际朝向 f)
  //   房子宽 ~2.3r*scale, 竖屏水平视野 38° → dist ≈ 8.4*scale 刚好把门脸框满
  //   糖果树屋更高更宽 (树冠顶 ~7.5 米): 单独给一组更远的机位, 焦点抬高一点, 整棵树连滑梯都框进去
  const look = p.kind === 'castle'
    ? { x: p.x + f.x * 0.9 * scale, y: 2.2, z: p.z + f.z * 0.9 * scale,
        yaw, pitch: 0.16, dist: 14 }
    : p.style === 'candytree'
      ? { x: p.x + f.x * 0.9 * scale, y: 3.0, z: p.z + f.z * 0.9 * scale,
          yaw, pitch: 0.16, dist: 10.6 }
      : p.style === 'home'
        // 0.2.46 旧洋楼 (放大 1.4 倍): 从主路正对着看 (斜着看会被旁边的占卜屋 / 糖果树屋的树冠挡住镜头); 焦点按主体中心居中 (门偏右 1.25m);
        //   面宽 13.2 + 披檐 16.4 + 山尖 13.64 → 竖屏水平视野 38° 下 26.5 米才把整栋框进去还留一圈边 (0.2.25~0.2.45: y 4.9 / 20 米)
        ? { x: p.x + f.x * 0.5 * scale + Math.cos(yaw) * HOME.bodyCx * scale, y: 6.0,
            z: p.z + f.z * 0.5 * scale - Math.sin(yaw) * HOME.bodyCx * scale,
            yaw: yaw, pitch: 0.09, dist: 26.5 }
        : { x: p.x + f.x * 0.9 * scale, y: 2.0, z: p.z + f.z * 0.9 * scale,
            yaw, pitch: 0.2, dist: Math.max(6.2, 8.4 * scale) };
  return { approach, look, zoneR: clickR * scale };     // 0.2.28: zoneR = 地面落点算不算点中这间房的半径
}

// ---------------------------------------------------------------- 喷泉 (带流动的巧克力)

const flow = { sheets: [], drops: null, dropData: [], m4: new THREE.Matrix4(), tex: null, swirl: null };

function buildFountain() {
  const g = new THREE.Group();
  bakeRoot.add(g);
  const choco = mat(0x5a2e1a, { roughness: 0.32 });
  g.add(mesh(new THREE.CylinderGeometry(2.7, 2.9, 0.6, 36), mat(0xfff3e0), 0, 0.3, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.25, 1.55, 0.85, 24), choco, 0, 1.05, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.1, 28), choco, 0, 1.47, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.85, 20), choco, 0, 1.9, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 24), choco, 0, 2.32, 0));
  g.add(mesh(new THREE.SphereGeometry(0.5, 16, 12), choco, 0, 2.78, 0));
  // 盘沿往下淌的巧克力
  for (const [r, y, n] of [[1.0, 2.26, 12], [1.6, 1.42, 16]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      const drip = mesh(new THREE.SphereGeometry(0.12, 8, 6), choco, Math.sin(a) * r, y, Math.cos(a) * r);
      drip.scale.set(1, 1.9, 1);
      g.add(drip);
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    g.add(mesh(new THREE.SphereGeometry(0.13, 10, 8), GOLD(), Math.cos(a) * 1.4, 1.56, Math.sin(a) * 1.4));
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    addProp(strawberryGeo, Math.cos(a) * 1.95, Math.sin(a) * 1.95, 0.9, a, 0.7);
  }
  // 障碍圈贴着池沿 (池底 r=2.9): 原来 3.2 太远, 走到旁边看着像隔了一截 —— 用户 2026-12-28「喷泉靠不近」
  obstacles.push({ x: 0, z: 0, r: 2.95 });

  // 巧克力帘子: 贴图往下滚
  flow.tex = makeFlowTexture();
  const flowMat = new THREE.MeshStandardMaterial({
    map: flow.tex, transparent: true, opacity: 0.94, side: THREE.DoubleSide, roughness: 0.28,
  });
  const sheets = [
    { r0: 0.42, y0: 2.74, r1: 0.74, y1: 2.36 },
    { r0: 1.0, y0: 2.3, r1: 1.2, y1: 1.52 },
    { r0: 1.6, y0: 1.45, r1: 1.9, y1: 0.66 },
  ];
  for (const s of sheets) {
    const h = s.y0 - s.y1;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r0, s.r1, h, 32, 1, true), flowMat);
    m.position.set(0, s.y1 + h / 2, 0);
    scene.add(m);
    flow.sheets.push(s);
  }

  // 往下掉的水滴
  const N = 96;
  flow.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), mat(0x8a4f2c, { roughness: 0.25 }), N);
  for (let i = 0; i < N; i++) {
    flow.dropData.push({
      sheet: i % 3, phase: rnd(), a: rnd() * Math.PI * 2,
      j: (rnd() - 0.5) * 0.08, speed: 0.75 + rnd() * 0.5,
    });
  }
  scene.add(flow.drops);

  // 池面漩涡
  flow.swirl = makeSwirlTexture();
  flow.swirl.center.set(0.5, 0.5);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.42, 40),
    new THREE.MeshStandardMaterial({ map: flow.swirl, roughness: 0.3 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.64;
  scene.add(pool);
}

function updateFlow(dt, t) {
  if (flow.tex) flow.tex.offset.y += dt * 0.9;
  if (flow.swirl) flow.swirl.rotation += dt * 0.25;
  if (!flow.drops) return;
  const m4 = flow.m4;
  for (let i = 0; i < flow.dropData.length; i++) {
    const d = flow.dropData[i], s = flow.sheets[d.sheet];
    const u = (d.phase + t * d.speed) % 1;
    const r = s.r0 + (s.r1 - s.r0) * u + d.j + 0.03;
    const y = s.y0 - (s.y0 - s.y1) * u * u;      // 越掉越快
    const sc = 0.7 + 0.5 * u;
    m4.makeScale(sc, sc * 1.4, sc);
    m4.setPosition(Math.cos(d.a) * r, y, Math.sin(d.a) * r);
    flow.drops.setMatrixAt(i, m4);
  }
  flow.drops.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- 小道具模板

let strawberryGeo = null, cakeGeo = null, cupcakeGeo = null, caneGeo = null, lollipopGeo = null;

/** 草莓蛋糕 (参考图路边种着的那种: 巧克力蛋糕 + 奶油夹层 + 顶上一颗草莓) */
function buildCakeTpl(g) {
  const choco = mat(0x5a2e1a, { roughness: 0.45 });
  const whip = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 20), choco, 0, 0.17, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.12, 20), whip, 0, 0.4, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.37, 0.39, 0.3, 20), choco, 0, 0.61, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 20), whip, 0, 0.81, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const d = mesh(new THREE.SphereGeometry(0.085, 8, 6), whip, Math.cos(a) * 0.35, 0.75, Math.sin(a) * 0.35);
    d.scale.set(1, 1.8, 1);
    g.add(d);
  }
  const sb = new THREE.Group();
  buildStrawberryTpl(sb);
  sb.position.set(0, 0.86, 0);
  sb.scale.setScalar(0.62);
  g.add(sb);
}

/**
 * 草莓: 旋转体 (尖底圆肩, 见 prof 轮廓) + 5 圈黄籽 + 6 片摊开的绿萼 + 小蒂。
 * ⚠️ 旧版是个圆锥 + 顶上一顶绿尖帽, 从上面看像「红碗里嵌个绿五边形」——别再用圆锥拼。
 */
function buildStrawberryTpl(g) {
  const prof = [
    [0.02, 0.0], [0.11, 0.08], [0.20, 0.18], [0.275, 0.30], [0.32, 0.42],
    [0.33, 0.52], [0.30, 0.60], [0.23, 0.67], [0.13, 0.71], [0.0, 0.73],
  ];
  g.add(mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18),
    mat(0xe8383f, { roughness: 0.5 })));
  const rAt = (y) => {
    for (let i = 1; i < prof.length; i++) {
      if (y <= prof[i][1]) {
        const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
        return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
      }
    }
    return 0;
  };
  // 籽: 贴着轮廓撒 5 圈, 稍微浮出来一点
  const seedMat = mat(0xffe08a, { roughness: 0.6 });
  [0.15, 0.26, 0.37, 0.48, 0.58].forEach((y, row) => {
    const n = 6 + (row % 2);
    const r = rAt(y) + 0.006;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + row * 0.55;
      g.add(mesh(new THREE.SphereGeometry(0.024, 5, 4), seedMat, Math.cos(a) * r, y, Math.sin(a) * r));
    }
  });
  // 绿萼: 6 片薄叶从顶端往外摊开、尖头微垂
  const leafMat = mat(0x4caf50, { roughness: 0.6 });
  for (let i = 0; i < 6; i++) {
    const lg = new THREE.Group();
    lg.rotation.y = -(i / 6) * Math.PI * 2;
    const lf = mesh(new THREE.SphereGeometry(0.1, 6, 4), leafMat, 0.16, 0.70, 0);
    lf.scale.set(1.6, 0.22, 0.62);
    lf.rotation.z = -0.32;
    lg.add(lf);
    g.add(lg);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 6), leafMat, 0, 0.76, 0));
}

function buildCupcakeTpl(g) {
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.36, 0.55, 16), mat(0x8a5a3b), 0, 0.28, 0));
  const cm = mat(0xfffaf2, { roughness: 0.6 });
  g.add(mesh(new THREE.SphereGeometry(0.5, 14, 10), cm, 0, 0.66, 0));
  g.add(mesh(new THREE.SphereGeometry(0.36, 14, 10), cm, 0, 0.95, 0));
  g.add(mesh(new THREE.SphereGeometry(0.22, 12, 8), cm, 0, 1.18, 0));
  const sb = new THREE.Group();
  buildStrawberryTpl(sb);
  sb.position.set(0, 1.28, 0);
  sb.scale.setScalar(0.6);
  g.add(sb);
}

function buildCaneTpl(g) {
  const white = mat(0xfffaf2), red = mat(0xe8383f, { roughness: 0.45 });
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.9, 12), white, 0, 0.95, 0));
  for (let i = 0; i < 3; i++) {
    g.add(mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.22, 12), red, 0, 0.4 + i * 0.55, 0));
  }
  g.add(mesh(new THREE.TorusGeometry(0.36, 0.13, 10, 20, Math.PI), red, 0.36, 1.9, 0));
}

function buildLollipopTpl(g) {
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 10), mat(0xfffaf2), 0, 1.4, 0));
  g.add(mesh(new THREE.SphereGeometry(0.95, 18, 14), mat(0xffffff, { roughness: 0.35 }), 0, 3.2, 0));
}

// ---------------------------------------------------------------- 布景: 路边那圈东西 + 花草

const flowerList = [];      // { x, z, s, c, rot }
const tuftList = [];        // { x, z, s }
const pearlList = [];       // { x, y, z, s }

/** 小道具模板先建好 (喷泉里的草莓也要用) */
function initPropTemplates() {
  strawberryGeo = templateGeo(buildStrawberryTpl);
  cakeGeo = templateGeo(buildCakeTpl);
  cupcakeGeo = templateGeo(buildCupcakeTpl);
  caneGeo = templateGeo(buildCaneTpl);
  lollipopGeo = templateGeo(buildLollipopTpl);
}

function buildProps() {
  const occupied = [];
  for (const s of ACTOR_STARTS) occupied.push({ x: s.x, z: s.z, r: 1.2 });
  const free = (x, z, r) => {
    if (inParkRect(x, z)) return false;           // 0.2.38: 游乐园的地盘 (z −32..−25 那一截) 不撒小镇随机花草
    if (cotton && cotton.inIsland(x, z, 0.4)) return false;   // 0.2.49: 棉花糖小屋的草地岛 (椭圆 7.5×5.7 + 0.4) 不叠小镇随机花草 / 棒棒糖树
    if (cafe && cafe.inSite(x, z, 0.6)) return false;         // 0.2.50: 草莓餐厅的花园一圈 (本地 5.68+0.6 → 世界 ≈4.9m) 不叠随机花草 / 棒棒糖树
    if (Math.hypot(x, z) > TOWN_RADIUS - 1.5) return false;
    if (Math.hypot(x, z) < PLAZA_R + 0.5) return false;
    if (distToPaths(x, z) < ROAD_W / 2 + r * 0.6 + 0.25) return false;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    for (const p of places) if (Math.hypot(x - p.approach.x, z - p.approach.z) < 2.0 + r) return false;
    for (const o of occupied) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
    return true;
  };
  const put = (x, z, r) => occupied.push({ x, z, r });
  const flowerColors = [0xff8fb1, 0xffffff, 0xffe08a, 0xb99cff, 0xffb3c7];

  /** 路边一份: 草莓 / 草莓蛋糕 / 纸杯蛋糕 / 拐杖糖 / 金珠 / 花 / 草丛 */
  const drop = (x, z) => {
    const k = rnd();
    if (k < 0.26) {
      const s = 0.9 + rnd() * 0.5;
      if (!free(x, z, 0.42 * s)) return;
      addProp(strawberryGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.38 * s);
      petSpots.push({ x, z, kind: '草莓' });
    } else if (k < 0.44) {
      const s = 0.78 + rnd() * 0.32;
      if (!free(x, z, 0.5 * s)) return;
      addProp(cakeGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.46 * s);
      petSpots.push({ x, z, kind: '草莓蛋糕' });
    } else if (k < 0.52) {
      const s = 0.55 + rnd() * 0.25;
      if (!free(x, z, 0.5 * s)) return;
      addProp(cupcakeGeo, x, z, s, rnd() * 6.28);
      put(x, z, 0.45 * s);
      petSpots.push({ x, z, kind: '纸杯蛋糕' });
    } else if (k < 0.56) {
      if (!free(x, z, 0.35)) return;
      addProp(caneGeo, x, z, 0.62 + rnd() * 0.3, rnd() * 6.28);
      put(x, z, 0.32);
    } else if (k < 0.68) {
      if (!free(x, z, 0.25)) return;
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        pearlList.push({ x: x + (rnd() - 0.5) * 0.8, y: 0.09, z: z + (rnd() - 0.5) * 0.8, s: 0.7 + rnd() * 0.6 });
      }
      put(x, z, 0.2);
    } else if (k < 0.86) {
      if (!free(x, z, 0.3)) return;
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        flowerList.push({
          x: x + (rnd() - 0.5) * 1.0, z: z + (rnd() - 0.5) * 1.0,
          s: 0.9 + rnd() * 0.7, c: Math.floor(rnd() * flowerColors.length), rot: rnd() * 6.28,
        });
      }
      put(x, z, 0.3);
    } else {
      if (!free(x, z, 0.25)) return;
      for (let i = 0; i < 3; i++) {
        tuftList.push({ x: x + (rnd() - 0.5) * 0.8, z: z + (rnd() - 0.5) * 0.8, s: 0.7 + rnd() * 0.7 });
      }
      put(x, z, 0.25);
    }
  };

  // 路边: 沿着每段路两侧成排摆 (参考图那样挨着奶油花边)
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, nx = uz, nz = -ux;
    for (let d = 0.7; d < len; d += 0.92) {
      for (const side of [-1, 1]) {
        const off = ROAD_W / 2 + 0.72 + rnd() * 1.5;
        drop(ax + ux * d + nx * off * side, az + uz * d + nz * off * side);
      }
    }
  }
  // 广场一圈
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.2;
    const r = PLAZA_R + 1.4 + rnd() * 1.1;
    drop(Math.cos(a) * r, Math.sin(a) * r);
  }
  // 路上的金珠 (参考图里路上也有)
  for (const [ax, az, bx, bz] of pathSegs) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    for (let d = 2; d < len - 1; d += 2.8 + rnd() * 2.6) {
      const t = d / len;
      pearlList.push({
        x: ax + dx * t + (rnd() - 0.5) * (ROAD_W - 0.9), y: 0.16,
        z: az + dz * t + (rnd() - 0.5) * (ROAD_W - 0.9), s: 0.7 + rnd() * 0.4,
      });
    }
  }

  // 草地里的花 / 草丛 (场景小了, 数量也少)
  let n = 0, guard = 0;
  while (n < 170 && guard++ < 4000) {
    const a = rnd() * Math.PI * 2, r = 5 + rnd() * (TOWN_RADIUS - 7);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.3)) continue;
    flowerList.push({ x, z, s: 0.75 + rnd() * 0.7, c: n % flowerColors.length, rot: rnd() * 6.28 });
    n++;
  }
  n = 0; guard = 0;
  while (n < 380 && guard++ < 5000) {
    const a = rnd() * Math.PI * 2, r = 5 + rnd() * (TOWN_RADIUS - 6);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z, 0.2)) continue;
    tuftList.push({ x, z, s: 0.65 + rnd() * 0.7 });
    n++;
  }

  // 棒棒糖树 (远处当背景, 不挡路)
  const candy = [0xff8fb1, 0x8fd3ff, 0xffe08a, 0xb99cff, 0x9be7a8];
  const lollies = [];
  n = 0; guard = 0;
  while (n < 9 && guard++ < 600) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * 18;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 7.6 && z > -25.5 && z < -7.5) continue;      // 0.2.39/0.40: 门头正门口 + 门头院子 + 去园门的过道都留空 (拱门加宽后棒棒糖树不能杵在门洞里 / 院子里)
    if (!free(x, z, 1.3)) continue;
    addProp(lollipopGeo, x, z, 0.75 + rnd() * 0.5, rnd() * 6.28);
    lollies.push({ x, z, c: candy[n % candy.length] });
    obstacles.push({ x, z, r: 0.6 });
    put(x, z, 0.9);
    n++;
  }

  buildHomeSite(lollies);      // 0.2.20: 新家 —— 先把预留地/门前通道里的随机布置撤掉, 再建石板路 + 围栏 + 灯柱 + 房子

  flushProps();

  // 花: 4 片花瓣 + 花心
  const petalGeo = new THREE.SphereGeometry(0.17, 6, 4);
  petalGeo.scale(1, 0.35, 0.62);
  const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), flowerList.length * 4);
  const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 4),
    new THREE.MeshStandardMaterial({ color: 0xffd84a, roughness: 0.6 }), flowerList.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  flowerList.forEach((f, i) => {
    for (let k = 0; k < 4; k++) {
      const a = f.rot + (k * Math.PI) / 2;
      e.set(0, -a, 0); q.setFromEuler(e);
      v.set(f.x + Math.cos(a) * 0.15 * f.s, 0.16 * f.s, f.z + Math.sin(a) * 0.15 * f.s);
      sc.set(f.s, f.s, f.s);
      m4.compose(v, q, sc);
      petals.setMatrixAt(i * 4 + k, m4);
      petals.setColorAt(i * 4 + k, col.setHex(flowerColors[f.c]));
    }
    v.set(f.x, 0.2 * f.s, f.z);
    sc.set(f.s, f.s, f.s);
    m4.compose(v, q.identity(), sc);
    centers.setMatrixAt(i, m4);
  });
  petals.instanceMatrix.needsUpdate = true;
  centers.instanceMatrix.needsUpdate = true;
  if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
  petals.receiveShadow = true;
  scene.add(petals, centers);

  // 草丛
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.55, 5),
    new THREE.MeshStandardMaterial({ color: 0x5fb04a, roughness: 0.9 }), tuftList.length);
  tuftList.forEach((t, i) => {
    m4.makeScale(t.s, t.s, t.s);
    m4.setPosition(t.x, 0.27 * t.s, t.z);
    tufts.setMatrixAt(i, m4);
  });
  tufts.instanceMatrix.needsUpdate = true;
  tufts.receiveShadow = true;
  scene.add(tufts);

  // 金珠
  const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 10, 8), GOLD(), pearlList.length);
  pearlList.forEach((p, i) => {
    m4.makeScale(p.s, p.s, p.s);
    m4.setPosition(p.x, p.y, p.z);
    pearls.setMatrixAt(i, m4);
  });
  pearls.instanceMatrix.needsUpdate = true;
  scene.add(pearls);

  // 棒棒糖树按颜色染一下 (instanceColor 乘在顶点色上)
  const lolliMesh = scene.children.find((o) => o.isInstancedMesh && o.geometry === lollipopGeo);
  if (lolliMesh) {
    lollies.forEach((l, i) => lolliMesh.setColorAt(i, col.setHex(l.c)));
    if (lolliMesh.instanceColor) lolliMesh.instanceColor.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- 角色

const overrideUrls = new Map();     // 贴图 path -> blob URL (用户换过的图)
const outfitActive = {};           // role -> 当前装扮 id
let identityNames = { ownerName: '', companionName: '', petName: '' };

function openCharDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
    const req = window.indexedDB.open('RoomCharacterDB', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('frames')) db.createObjectStore('frames', { keyPath: 'path' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('db'));
  });
}

function readAll(db, store) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch (e) { resolve([]); }
  });
}

function readOne(db, store, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

/** 读用户在「我的人物」里换过的图 / 装扮 / 名字 (跟小屋同一个库) */
async function loadOverrides() {
  try {
    const db = await openCharDb();
    const rows = await readAll(db, 'frames');
    for (const r of rows) {
      if (r && r.path && r.blob) {
        const url = URL.createObjectURL(r.blob);
        overrideUrls.set(r.path, url);
        overrideUrls.set(String(r.path).split('?')[0], url);
      }
    }
    const outfits = await readOne(db, 'meta', 'outfits');
    const roles = (outfits && outfits.roles) || {};
    for (const role of Object.keys(roles)) {
      if (roles[role] && roles[role].active) outfitActive[role] = String(roles[role].active);
    }
    const ident = await readOne(db, 'meta', 'identity');
    if (ident) {
      identityNames = {
        ownerName: ident.ownerName || '', companionName: ident.companionName || '', petName: ident.petName || '',
      };
    }
    try { db.close(); } catch (e) { /* noop */ }
  } catch (e) {
    console.warn('[蘑菇小镇] 读人物库失败, 用默认帧', e);
  }
}

function resolveFrameUrl(role, path) {
  const active = outfitActive[role];
  const bare = String(path).split('?')[0];
  if (active && active !== 'default') {
    const synth = `outfit-slot/${role}/${active}/${path}`;
    if (overrideUrls.has(synth)) return overrideUrls.get(synth);
    const synthBare = `outfit-slot/${role}/${active}/${bare}`;
    if (overrideUrls.has(synthBare)) return overrideUrls.get(synthBare);
  }
  if (overrideUrls.has(path)) return overrideUrls.get(path);
  if (overrideUrls.has(bare)) return overrideUrls.get(bare);
  return ROOM_BASE + path;
}

const texLoader = new THREE.TextureLoader();
async function loadTex(url) {
  const t = await texLoader.loadAsync(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const actors = [];
const actorsById = {};
let owner = null;

function actorById(id) { return actorsById[String(id)] || null; }
function nameOf(role) {
  if (role === 'owner') return identityNames.ownerName || '我';
  if (role === 'companion') return identityNames.companionName || '他';
  return identityNames.petName || '宠物';
}

async function loadCharacters() {
  const resp = await fetch(PACK_URL, { cache: 'no-cache' });
  if (!resp.ok) throw new Error('角色包读不到: ' + resp.status);
  const pack = await resp.json();
  await loadOverrides();

  for (const s of ACTOR_STARTS) {
    const r = pack.roles && pack.roles[s.role];
    if (!r) continue;
    const defId = r.defaultOutfit || 'default';
    const frames = (r.outfits && r.outfits[defId] && r.outfits[defId].frames) || {};
    const tex = { idle: {}, walk: {} };
    for (const dir of ['down', 'left', 'right', 'up']) {
      const idlePath = frames.idle && frames.idle[dir];
      if (idlePath) {
        try { tex.idle[dir] = await loadTex(resolveFrameUrl(s.role, idlePath)); } catch (e) { /* 缺图就空着 */ }
      }
      const walkMap = (frames.walk && frames.walk[dir]) || {};
      const keys = Object.keys(walkMap).sort((a, b) => Number(a) - Number(b));
      tex.walk[dir] = [];
      for (const k of keys) {
        try { tex.walk[dir].push(await loadTex(resolveFrameUrl(s.role, walkMap[k]))); } catch (e) { /* skip */ }
      }
    }

    const material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.35 });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set((CHAR_HEIGHT * CANVAS_W) / CANVAS_H, CHAR_HEIGHT, 1);
    sprite.center.set(ANCHOR_X / CANVAS_W, 1 - ANCHOR_Y / CANVAS_H);   // 脚踩地面
    scene.add(sprite);

    const actor = {
      role: s.role, sprite, tex,
      pos: new THREE.Vector3(s.x, 0, s.z),
      target: null, stopDist: 0.12, moving: false,
      dir: s.role === 'owner' ? 'up' : 'down', walkT: 0, vel: { x: 0, z: 0 },
      pendingPlace: null,
      onArrive: [],
      // 0.2.38: 游乐园 —— via = 进园 / 出园 / 园内绕行的路点队列 (routeVia 算出来的, 到了就弹); 队伍空 = 直奔 target
      via: [],
      /**
       * 2026-12-29: 他【现在在不在镇上】。
       *   以前三个人永远都在镇上 (加载时就建好) → 跟 2D 小屋里那份一叠加,
       *   就成了「同一个世界两个男娃」(用户原话)。
       *   现在改成: 在不在由【世界的唯一权威】说了算 (宿主根据 2D 那边的
       *   record.room 判定 —— 'mushroomTown' 才算在镇上)。
       *   不在镇上 → sprite 隐藏, 也不响应任何指令 (他在屋里, 由 2D 那边管)。
       */
      // 2026-12-31: 三个角色一开始都不在镇上, 等宿主按 2D 权威 (record.room) 同步 presence
      present: false,
      /**
       * 2026-12-29: 他【来过镇上没有】(保留字段, 2026-12-31 起不再锁存位置)
       */
      everInTown: false,
    };
    actors.push(actor);
    actorsById[s.role] = actor;
    if (s.role === 'owner') owner = actor;
  }
  if (!owner) throw new Error('角色包里没有 owner');
}

// ---------------------------------------------------------------- 走路

/**
 * 0.2.47 (云岛 / 云梯回来了): 世界坐标 (x,z) 处的「脚底下有多高」—— 云岛顶面 / 云梯坡道 / 草地 0。
 *   · 数据在 parks/cloudtop-park.js 的 groundYWorld (本地坐标的岛椭圆 + 桥带坡道, × S);
 *   · 小人每走一步、镜头跟人、点地面走路、0.5m 网格 A* 都看它; 严坎 (岛沿 / 从草地直接跳上岛顶) 由 STEP_UP 挡下。
 */
function groundYAt(x, z, hint) {
  let y = (park && park.groundYWorld) ? park.groundYWorld(x, z) : 0;
  // 0.2.49: 棉花糖小屋的草地岛 / 屋内地板 / 门洞坡道 —— 跟云岛取较高的一层
  if (cotton) { const cy = cotton.groundY(x, z); if (cy > y) y = cy; }
  // 0.2.50: 草莓餐厅 —— 同一个 (x,z) 上有 花园草地 / 一楼地板 / 楼梯坡道 / 二楼地板 好几层, 按 hint (当前脚底高) 就近选面
  if (cafe) { const cy = cafe.groundY(x, z, hint); if (cy > y) y = cy; }
  return y;
}
/** 一步能跨的最大高差 (世界米): 云梯坡道每 0.5m 格 ≈ 0.2~0.4m; 岛沿陡坎 ≥ 0.5~1.0m → 过不去 (要上云梯) */
const STEP_UP = 0.6;

function pushOutOfObstacles(v, hint) {
  for (const o of obstacles) {
    const dx = v.x - o.x, dz = v.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d < o.r) {
      if (d < 1e-4) { v.x = o.x + o.r; continue; }
      v.x = o.x + (dx / d) * o.r;
      v.z = o.z + (dz / d) * o.r;
    }
  }
  const d = Math.hypot(v.x, v.z);
  if (d > WALK_RADIUS) { v.x *= WALK_RADIUS / d; v.z *= WALK_RADIUS / d; }      // 0.2.25: 走路半径 32 → 50 (能走到后方整片草坪)
  // 0.2.49: 被障碍圆推进棉花糖小屋的墙 / 家具里 → 夹回最近的可走点 (墙环 / 门洞走廊 / 过道 / 家具 见 cotton-cottage.js cottonAllowedL)
  if (cotton) { const q = cotton.clamp(v.x, v.z); if (q) { v.x = q.x; v.z = q.z; } }
  // 0.2.50: 被障碍圆推进草莓餐厅的墙 / 家具 / 花坛里 → 按同一层 (hint = 脚底高, 缺省 0 → 一楼) 夹回最近可走点
  if (cafe) { const q = cafe.clamp(v.x, v.z, hint); if (q) { v.x = q.x; v.z = q.z; } }
}

// 0.2.43: 「走一步 + 推挤」改成按 0.2 米细分的小步扫过去 (结果写到 _sweep)
//   ⚠️ pushOutOfObstacles 是径向推: 一步跨过小圆圆心 → 落脚点在圆心另一侧 → 会被推到【对面】去 (穿墙/穿围栏)。
//      WALK_SPEED 5.0 × dt 夹到 0.2 = 一步最 1.0 米, 低帧率 (无头预览 / 低端手机 + 44 万三角的新家) 就会出现;
//      细分后每一小步 0.2 米 < 任何障碍圆的半径, 落地永远在进来那一侧。60fps (一步 0.08 米) 下 n=1, 跟原来完全一样。
const SUBSTEP = 0.2;
const _sweep = new THREE.Vector3();
function sweepOutOfObstacles(x, z, dx, dz, hint) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SUBSTEP));
  let px = x, pz = z;
  for (let i = 0; i < n; i++) {
    _sweep.set(px + dx / n, 0, pz + dz / n);
    pushOutOfObstacles(_sweep, hint);
    // 0.2.49: 棉花糖小屋 —— 候选点不能站 (墙 / 家具) → 世界 X/Z 单轴滑行; 被硬塞进墙里 → 夹回可走点
    if (cotton) { const q = cotton.slide(px, pz, _sweep.x, _sweep.z); _sweep.x = q.x; _sweep.z = q.z; }
    // 0.2.50: 草莓餐厅 —— 同一层 (hint) 的墙 / 家具 / 花坛 / 梯段边缘: 单轴滑行
    if (cafe) { const q = cafe.slide(px, pz, _sweep.x, _sweep.z, hint); _sweep.x = q.x; _sweep.z = q.z; }
    px = _sweep.x; pz = _sweep.z;
  }
  return _sweep.set(px, 0, pz);
}

function walkTo(x, z, y) {
  if (!owner) return;
  exitLook();                       // 点地面 → 回到「跟着人」的视角
  const t = new THREE.Vector3(x, y || 0, z);   // 0.2.50: y = 目标面高度 (草莓餐厅点二楼地板时 = 二楼 / 点一楼 = 一楼; 普通地面 0)
  pushOutOfObstacles(t, t.y);
  owner.target = t;
  owner.via = routeVia(owner.pos, t);   // 0.2.38: 目标 / 起点在游乐园里 → 固定路点; 镇上照旧返回 [] (原来的贪心直走)
  owner.stopDist = 0.12;
  owner.pendingPlace = null;
  owner.onArrive = [];
}

function goPlace(place) {
  if (!owner) return;
  enterLook(place);                 // 点房子 → 镜头推近看门脸 (人同时往门口走)
  owner.target = place.approach.clone();
  owner.via = routeVia(owner.pos, owner.target);   // 0.2.38: 游乐场 / 园里的设施 → 走固定路点进园
  // 0.2.46: 蜂蜜小屋的院门 / 围栏都没了 (0.2.43 那段绕院门的 via 路点一起删掉) —— 旧洋楼院子敞开, 门口站位 (-23.04, 16.3) 直奔就行;
  //   挡路的只剩房子本身的障碍圆 (HOME_OBSTACLES ×1.4) 和房侧的餐桌 / 烤炉 / 秋千, 贴到就沿圆滑开。
  owner.stopDist = 0.15;
  owner.pendingPlace = place;
  owner.onArrive = [];
  toast(place.ready ? `去${place.name}…` : `去${place.name}门口看看…`);
}

/** 走到哪儿算哪儿 (AI 命令用): 走到了 resolve(true), 超时 / 被叫停 resolve(false) */
function walkActorAndWait(a, dest, timeoutMs = 20000) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok, why) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      a.onArrive = a.onArrive.filter((w) => w !== waiter);
      resolve({ ok, why });
    };
    const waiter = () => finish(true);
    const timer = setTimeout(() => finish(false, 'timeout'), timeoutMs);
    a.onArrive.push(waiter);
    a.target = dest;
    a.via = routeVia(a.pos, dest);    // 0.2.38: 目标 / 起点在游乐园里 → 固定路点; 镇上照旧 []
    a.stopDist = 0.15;
    if (Math.hypot(dest.x - a.pos.x, dest.z - a.pos.z) <= 0.25) {
      a.target = null;
      a.via = [];
      finish(true);
    }
  });
}

/** 2026-12-31: 把停在镇上的位置回报给宿主 (写回唯一权威, 重启后从这里继续) */
function reportActorPos(a) {
  if (!a || a.role === 'owner' || !a.present) return;
  postHost({ type: 'mushroom:actorPos', id: a.role, x: +a.pos.x.toFixed(2), z: +a.pos.z.toFixed(2) });
}

function stopActor(a, why = 'stopped') {
  if (!a) return;
  a.target = null;
  a.via = [];                       // 0.2.38: 叫停也清掉公园路点 (不然下次走路会先拐去旧路点)
  a.moving = false;
  reportActorPos(a);
  const waiters = a.onArrive;
  a.onArrive = [];
  for (const w of waiters) w(false, why);
}

// 0.2.29: 贴墙滑行用的临时对象 (别每帧 new —— 手机上 GC 会卡)
const _slideProbe = new THREE.Vector3();

/**
 * 0.2.29 走路防卡死 (用户 2026-12-31: 「走几步就开始有的道路不能走了, 退出去再进来又能走了」)
 *
 *   病根: pushOutOfObstacles 是【单遍顺序推】(见 3208 行), 障碍圆一多就会形成「凹兜」——
 *     人走进去之后, 每帧朝目标走一步又被推回来, 位置永远不变, 但 dist 永远 > stopDist,
 *     → 永远卡在「走路中」。而点地面走的 walkTo() 没有超时, 所以这一卡就是永久,
 *     只有退出小镇重新进来 (重生到出生点) 才恢复。
 *
 *   两条对策:
 *     ① 贴墙滑行: 被顶回来时, 沿切线方向 ±34°/63°/89° 试走, 挑「走得动 + 更接近目标」的那个
 *        —— 大多数凹兜能自己蹭过去 (真机实测从「永远卡住」变「绕着走」)
 *     ② 卡住兜底: 1.6 秒还挪不动 → 停下来 + 提示 (宁可明确失败, 也别让用户以为整个镇子坏了)
 */
function stepActor(a, dt) {
  if (!a.target) { a.moving = false; return; }
  // 0.2.38: 游乐园路点队列 —— 先依次走到 via[0], 走到 0.6m 以内就弹掉 (不触发到达回调), 队列空了再直奔 target
  if (a.via && a.via.length) {
    const w = a.via[0];
    // 0.2.50: 草莓餐厅的路点带真实高度 (楼梯 / 二楼) —— 高度也对得上才算到 (不然人还在一楼就把二楼路点判成到了);
    //   公园 / 棉花糖小屋的路点 y=0: 照旧只看水平距离
    const sameH = !w.y || Math.abs(w.y - a.pos.y) <= 0.5;
    if (sameH && Math.hypot(w.x - a.pos.x, w.z - a.pos.z) <= 0.6) { a.via.shift(); a._stuck = null; }
  }
  const goal = (a.via && a.via.length) ? a.via[0] : a.target;
  const dx = goal.x - a.pos.x, dz = goal.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= a.stopDist) {
    a.pos.x = a.target.x; a.pos.z = a.target.z;
    a.pos.y = groundYAt(a.pos.x, a.pos.z, a.pos.y);           // 0.2.47: 落脚高度 (云岛 / 云梯); 0.2.50: hint = 到达前脚底高 (草莓餐厅一楼/二楼)
    a.target = null; a.moving = false;
    a.via = [];
    a._stuck = null;
    reportActorPos(a);
    const waiters = a.onArrive;
    a.onArrive = [];
    for (const w of waiters) w(true);
    if (a === owner && a.pendingPlace) {
      const place = a.pendingPlace;
      a.pendingPlace = null;
      arriveAtPlace(place);
    }
    return;
  }
  const step = Math.min(dist, WALK_SPEED * dt);
  const ux = dx / dist, uz = dz / dist;
  const px = a.pos.x, pz = a.pos.z, h0 = a.pos.y;
  a.vel.x = ux; a.vel.z = uz;                       // 朝向永远朝目标 (贴墙侧身走时也别面向墙)
  sweepOutOfObstacles(px, pz, ux * step, uz * step, h0);   // 0.2.43: 细分小步走 + 推挤 (低帧率一步 1 米也不会从小圆另一侧穿出去); 0.2.50: h0 传给草莓餐厅选层
  // 0.2.47: 高度 —— 云岛顶面 / 云梯坡道 (groundYAt)。一步跨不过去的落差 (岛沿陡坎: 从草地直接跳上岛顶 / 从岛顶跳下草地)
  //   当作墙 → 退回原地, 交给下面的「贴墙滑行」绕着走; 云梯坡道每步高差 ≤ 0.4m 直接上去。
  const hN = groundYAt(_sweep.x, _sweep.z, h0);
  if (Math.abs(hN - h0) > STEP_UP) { a.pos.x = px; a.pos.z = pz; a.pos.y = h0; }
  else { a.pos.x = _sweep.x; a.pos.z = _sweep.z; a.pos.y = hN; }
  let adv = Math.hypot(a.pos.x - px, a.pos.z - pz);

  // ---- ① 贴墙滑行 ----
  //   ⚠️ 判据不能看「推回来的位移够不够大」: 贴着圆走时 pushOut 必然把每步压扁,
  //     拿 step * 0.6 当阈值会把「正常贴墙滑行」误判成「走不动」(实测剩 1.4m 就卡死)。
  //     改成「这个方向完全没挪」才换方向, 然后按「离目标近 + 走得动」打分挑一个。
  //   0.2.47: 滑行候选也要过高度这一关 (不然贴着岛沿会被「滑」上岛顶 / 滑下岛顶)。
  if (adv < step * 0.55) {
    const bx = a.pos.x, bz = a.pos.z;                 // 被障碍 / 陡坎顶到的位置
    let bestScore = -Infinity, outX = bx, outZ = bz, outY = h0, outDx = 0, outDz = 0;
    for (const sgn of [1, -1]) {
      for (const ang of [0.5, 0.95, 1.4, 1.9]) {
        const c = Math.cos(sgn * ang), s = Math.sin(sgn * ang);
        const tx = ux * c - uz * s, tz = ux * s + uz * c;
        sweepOutOfObstacles(bx, bz, tx * step * 2.5, tz * step * 2.5, h0);   // 探远一点, 压扁了也量得出来 (0.2.43: 同样细分, 探针不穿墙)
        const hs = groundYAt(_sweep.x, _sweep.z, h0);
        if (Math.abs(hs - h0) > STEP_UP) continue;     // 0.2.47: 这个方向有陡坎 → 换方向
        _slideProbe.set(_sweep.x, hs, _sweep.z);
        const mv = Math.hypot(_slideProbe.x - bx, _slideProbe.z - bz);
        if (mv < 0.01) continue;                      // 完全被顶回来 → 换方向
        let score = -Math.hypot(goal.x - _slideProbe.x, goal.z - _slideProbe.z) + mv * 1.5;   // 0.2.38: 走向当前路点 (goal), 不是最终 target
        // 0.2.43: 方向惯性 —— 目标正对着圆心时, 左右两个切线方向得分几乎相等, 没有惯性会每帧来回换向原地抖 (0.2.43 新家院门柱圆切点实测);
        //   上一帧往哪边滑, 这一帧就轻微加分继续往那边滑, 绕过去就结束了
        const mx = (_slideProbe.x - bx) / mv, mz = (_slideProbe.z - bz) / mv;
        if (a._slide) score += (mx * a._slide.x + mz * a._slide.z) * 0.25;
        if (score > bestScore) { bestScore = score; outX = _slideProbe.x; outZ = _slideProbe.z; outY = hs; outDx = mx; outDz = mz; }
      }
    }
    if (outX !== bx || outZ !== bz) { a.pos.x = outX; a.pos.z = outZ; a.pos.y = outY; a._slide = { x: outDx, z: outDz }; adv = Math.hypot(a.pos.x - px, a.pos.z - pz); }
  } else a._slide = null;                             // 直走顺利 → 清掉滑行惯性

  // ---- ② 卡住兜底: 只看「位置有没有在动」, 不看「有没有更接近目标」 ----
  //   绕喷泉 / 绕房子时本来就会先远离目标, 按「没更接近」判死会把正常绕路杀掉。
  if (!a._stuck) a._stuck = { x: a.pos.x, z: a.pos.z, t: 0 };
  a._stuck.t += dt;
  if (Math.hypot(a.pos.x - a._stuck.x, a.pos.z - a._stuck.z) > 0.7) {
    a._stuck.x = a.pos.x; a._stuck.z = a.pos.z; a._stuck.t = 0;
  } else if (a._stuck.t > 2.0) {
    a.target = null; a.moving = false; a._stuck = null;
    a.via = [];                            // 0.2.38: 卡住兜底也清掉公园路点
    reportActorPos(a);
    const waiters = a.onArrive;
    a.onArrive = [];
    for (const w of waiters) w(false, 'stuck');
    if (a === owner) toast('那边过不去，点旁边空一点的地方');
    return;
  }
  a.moving = true;
}

function arriveAtPlace(place) {
  // 0.2.38: 游乐园 (城堡 / 园里的设施) 已经融进小镇同一场景 → 走到就是到了, 不再发 mushroom:open 弹「选一版」覆盖层面板
  if (place.park) { toast(`到${place.name}了`); return; }
  // 0.2.49: 棉花糖小屋 —— 人已经走进门厅站定了 (不跳房间, 不发 mushroom:open)
  if (place.style === 'cotton') { toast(`走进${place.name}啦`); return; }
  // 0.2.50: 草莓餐厅 —— 人已经走进一楼站定了 (不跳房间, 不发 mushroom:open)
  if (place.style === 'cafe') { toast(`走进${place.name}啦`); return; }
  if (!place.ready) { toast(place.closedText || `${place.name}还没开张`); return; }
  toast(`正在打开${place.name}…`);
  postHost({ type: 'mushroom:open', target: place.target, place: place.id });
}

/**
 * 点门 = 直接跳沙盒 (2026-12-28, 0.2.9): 不等女娃走到门口, 立刻发 mushroom:open。
 *   ⚠️ 必须把她「正走去某间店」的 pendingPlace 清掉 —— 不清的话等她走到门口会再发一次 open,
 *   宿主那边 openTarotRoom() / openCoveWalk() 的语义是「再点一次 = 退出」, 刚开的沙盒会被自己关掉。
 */
/**
 * 0.2.41 (用户 2027-01-01: 「出就更出不去了, 每次走到门口想出去, 点门就会弹进入游乐园…进出既然没有跳转, 感觉都有点多余」):
 *   点游乐场门头 / 城堡 = 穿门洞走过去 —— 人在园外 (门线 PARK_GATE_Z 以北) 就走到园里 (PARK_GATE_IN),
 *   人在园里就走到门外 (PARK_GATE_OUT)。不再当成点「游乐场」这个地点去 goPlace(playground) (以前在园里点门
 *   也会被带去园内落点 (-3,-32.2) → 出不去); 不打 toast / 不锁近景, 跟点地面一样只是一趟走路。
 */
function passParkGate() {
  if (!owner) return;
  const inside = owner.pos.z < PARK_GATE_Z;
  const dest = inside ? PARK_GATE_OUT : PARK_GATE_IN;
  walkTo(dest.x, dest.z);
}

function jumpIntoPlace(place) {
  if (!place) return;
  // 0.2.41: 点游乐场门头 = 穿门洞走过去 (园外→园里 / 园里→园外); 其它园内设施仍走 goPlace
  if (place.park) { if (place.id === 'playground') passParkGate(); else goPlace(place); return; }
  if (!place.ready) return;
  if (owner) {
    owner.pendingPlace = null;
    owner.target = null;
    owner.moving = false;
  }
  toast(`正在打开${place.name}…`);
  postHost({ type: 'mushroom:open', target: place.target, place: place.id });
}

function pickDirection(vx, vz) {
  // 相对镜头: 往前(远离镜头)=up, 朝镜头=down, 其余左右
  const fx = camFocus.x - camera.position.x, fz = camFocus.z - camera.position.z;
  const fl = Math.hypot(fx, fz) || 1;
  const fX = fx / fl, fZ = fz / fl;
  const rX = -fZ, rZ = fX;
  const vF = vx * fX + vz * fZ;
  const vR = vx * rX + vz * rZ;
  if (Math.abs(vF) >= Math.abs(vR)) return vF > 0 ? 'up' : 'down';
  return vR > 0 ? 'right' : 'left';
}

function animateActor(a, dt) {
  if (a.moving) {
    a.dir = pickDirection(a.vel.x, a.vel.z);
    a.walkT += dt;
    const frames = a.tex.walk[a.dir] || [];
    if (frames.length) {
      const t = frames[Math.floor(a.walkT * 8) % frames.length];
      if (t && a.sprite.material.map !== t) { a.sprite.material.map = t; a.sprite.material.needsUpdate = true; }
    }
  } else {
    const t = a.tex.idle[a.dir] || a.tex.idle.down;
    if (t && a.sprite.material.map !== t) { a.sprite.material.map = t; a.sprite.material.needsUpdate = true; }
  }
  a.sprite.position.set(a.pos.x, a.pos.y, a.pos.z);   // 0.2.47: y = 脚底高度 (云岛 / 云梯; 镇上 = 0)
}

// ---------------------------------------------------------------- 头顶气泡 (DOM, 字清楚)

const bubbles = new Map();     // role -> { el, visible, timer, actor }

function showBubble(who, text) {
  const role = who === 'petChat' ? 'pet' : String(who || 'companion');
  const a = actorById(role);
  if (!a) return false;
  // 2026-12-31: 不在镇上就不出气泡 (他在屋里, 由 2D 那边显示)
  if (role !== 'owner' && !a.present) return false;
  const body = String(text == null ? '' : text).trim();
  if (!body) return false;
  let b = bubbles.get(role);
  if (!b) {
    const el = document.createElement('div');
    el.className = 'bubble';
    if (bubblesEl) bubblesEl.appendChild(el);
    b = { el, visible: false, timer: null, actor: a };
    bubbles.set(role, b);
  }
  // 2026-12-29: 不再截到 80 字 —— 气泡改成可滚动(见 index.html 的 .bubble),
  //   用户原话:「不要缩小字体, 不要截断」。只留防呆上限。
  b.el.textContent = body.length > 2000 ? body.slice(0, 2000) + '…' : body;
  b.el.className = 'bubble show ' + role;
  b.visible = true;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => { b.visible = false; b.el.classList.remove('show'); }, 3200 + body.length * 60);
  return true;
}

const _bv = new THREE.Vector3();
function updateBubbles() {
  if (!bubblesEl) return;
  const rect = canvas.getBoundingClientRect();
  for (const b of bubbles.values()) {
    if (!b.visible) continue;
    _bv.set(b.actor.pos.x, b.actor.pos.y + CHAR_HEIGHT + 0.25, b.actor.pos.z).project(camera);
    const sx = rect.left + (_bv.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-_bv.y * 0.5 + 0.5) * rect.height;
    // 2026-12-29: 气泡变大变高了, 不能再只用 translate(-50%,-100%) ——
    //   角色站在画面上缘时会被顶出屏幕(用户就看不到 AI 说了什么)。改成算好左/上再夹紧。
    const w = b.el.offsetWidth || 320;
    const h = b.el.offsetHeight || 80;
    let left = sx - w / 2;
    let top = sy - h - 10;                 // 底边悬在头顶上方 10px
    const pad = 8;
    if (left < pad) left = pad;
    if (left + w > window.innerWidth - pad) left = window.innerWidth - w - pad;
    if (top < pad) top = pad;
    b.el.style.left = Math.round(left) + 'px';
    b.el.style.top = Math.round(top) + 'px';
    b.el.style.visibility = _bv.z < 1 ? 'visible' : 'hidden';
  }
}

// ---------------------------------------------------------------- AI 命令通道 (跟 2D 小屋一套规矩)

let revision = 0;
function snapshot() {
  return {
    place: 'mushroomTown',
    version: VERSION,
    // 2026-12-29: 只报告【在镇上】的角色 (不在镇上的他在屋里, 由 2D 那边的权威管)。
    //   以前这里无条件报三个人 → 宿主拿着这份数据会说「男娃在镇上」,
    //   而屋里那份记录也说他在这儿 → 同一个世界两个男娃 (用户原话)。
    characters: actors.filter((a) => a.present).map((a) => ({
      id: a.role, display_name: nameOf(a.role), current_room: 'mushroomTown',
      x: +a.pos.x.toFixed(2), z: +a.pos.z.toFixed(2), moving: !!a.moving, dir: a.dir,
    })),
    places: places.map((p) => ({ id: p.id, name: p.name, ready: p.ready, x: p.x, z: p.z })),
    revision: ++revision,
  };
}

function describeTown() {
  const st = snapshot();
  return {
    text: '蘑菇小镇 (真 3D): 广场中间是巧克力喷泉; 占卜屋 / 旅行社 / 冒险馆(没开张) / 游乐场 / 棉花糖小屋(可以走进去) / 草莓餐厅(可以走进去)。'
      + '你 (companion) 和宠物 (pet) 都在镇子里, 听 AI 的命令行动。',
    characters: st.characters,
    places: st.places,
  };
}

function spotNear(pos, dist) {
  // 目标身边一圈随便找个能站的地方 (0.2.47: 还要跟 pos 同一高度层 —— 在岛顶就找岛顶上的点, 别挑到岛沿下面去; 0.2.50: 草莓餐厅楼层同理)
  const h0 = groundYAt(pos.x, pos.z, pos.y);
  let fallback = null;
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const v = new THREE.Vector3(pos.x + Math.cos(a) * dist, 0, pos.z + Math.sin(a) * dist);
    const before = v.clone();
    pushOutOfObstacles(v, pos.y);
    if (before.distanceTo(v) >= 0.05) continue;
    if (!fallback) fallback = v;
    if (Math.abs(groundYAt(v.x, v.z, pos.y) - h0) <= STEP_UP) return v;
  }
  const v = fallback || new THREE.Vector3(pos.x + dist, 0, pos.z);
  pushOutOfObstacles(v, pos.y);
  return v;
}

const fail = (error) => ({ ok: false, error });

async function handleCommand(cmd) {
  const c = cmd || {};
  const kind = String(c.kind || '');
  switch (kind) {
    case 'state': return { ok: true, state: snapshot() };
    case 'describe': return { ok: true, state: describeTown() };
    /**
     * 2026-12-29: 世界坐标同步 —— 宿主告诉我「谁现在在镇上」。
     *
     *   【为什么需要】用户原话:「男娃和宠物在整个世界只能有一个坐标」。
     *   小镇和 2D 小屋以前各有一份角色状态 → 同一时间真的两个男娃。
     *   现在整份权威在宿主那边 (room-host.js 的 worldPlacement), 小镇只当渲染端:
     *   · present:true  → 画他, 位置用宿主给的 (x/z)
     *   · present:false → 不画他 (他在屋里, 那边在管)
     *
     *   形状: { kind:'presence', actors:[{ id, present, x?, z? }] }
     */
    case 'presence': {
      const list = Array.isArray(c.actors) ? c.actors : [];
      for (const item of list) {
        const a = item && actorById(item.id);
        if (!a) continue;
        const wasPresent = a.present;
        const nowPresent = !!item.present;
        a.present = nowPresent;
        if (nowPresent) {
          // 🔴 2026-12-29: 位置只在【刚到镇上】那一次设定。
          //   宿主每次刷新上下文都会同步一次 presence —— 如果每次都把位置写回去,
          //   正在镇上走路的 AI 会被一次次【拉回上一个坐标】(走路动画也断了)。
          //   所以: 已经在这儿了就别动他 (他自己会走), 只有从没来过的人才用宿主给的落点。
          //
          //   ⚠️ owner 【绝不】用宿主给的坐标定位 ——
          //     他是用户化身, 用户在 3D 镇里走动时他的位置由用户自己决定。
          //     而宿主传过来的 owner 坐标是【2D 屋里的像素格】(比如 32,70),
          //     当米制塞进来 → owner 跑到离镇中心几十米的地方 → 镜头跟着他跑 →
          //     整个镇子在镜头外 (猫点不到、房子看不见)。
          //   → owner 只切「在不在场」, 位置永远不动。
          const isOwnerActor = a.role === 'owner';
          // 2026-12-31: companion/pet 不再「只认第一次」—— 非移动中总是采用宿主的权威坐标,
          //   所以跨重启、在 2D 里被搬回屋再搬来, 都能从最后位置继续。
          if (!isOwnerActor && !a.target) {
            const x = Number(item.x), z = Number(item.z);
            if (Number.isFinite(x) && Number.isFinite(z)
              && (Math.abs(a.pos.x - x) > 0.05 || Math.abs(a.pos.z - z) > 0.05)) {
              a.pos.set(x, groundYAt(x, z), z);
              if (a.sprite) a.sprite.position.set(x, a.pos.y, z);
            }
            a.moving = false;
            a.pendingPlace = null;
            a.via = [];
            a._stuck = null;
          }
          if (wasPresent || a.present) a.sprite.visible = true;
        } else {
          // 不在镇上 → 藏起来, 别让它在镇里乱走
          a.sprite.visible = false;
          a.target = null;
          a.moving = false;
          a.pendingPlace = null;
          a.via = [];
          a.onArrive = [];
        }
      }
      return { ok: true, state: snapshot() };
    }
    case 'identity':
      if (c.owner && c.owner.name) identityNames.ownerName = c.owner.name;
      if (c.companion && c.companion.name) identityNames.companionName = c.companion.name;
      if (c.pet && c.pet.name) identityNames.petName = c.pet.name;
      return { ok: true, state: snapshot() };
    case 'say':
      return showBubble(c.who || 'companion', c.text) ? { ok: true, state: snapshot() } : fail('nothing_to_say');
    case 'stop': {
      const a = actorById(c.who || 'companion');
      if (!a) return fail('no_such_actor');
      stopActor(a);
      return { ok: true, state: snapshot() };
    }
    case 'move': {
      const a = actorById(c.who || 'companion');
      if (!a) return fail('no_such_actor');
      // 2026-12-29: 不在镇上就别指挥他 (他在屋里, 那边才管得动)。
      if (!a.present) return fail('actor_not_in_town');
      if (a === owner) exitLook();   // AI 把女娃叫走 → 别还怼着房子拍
      const t = c.target || {};
      const tk = String(t.kind || 'tile');
      let dest = null;
      if (tk === 'character') {
        const other = actorById(t.character_id || 'owner');
        if (!other) return fail('character_not_found');
        dest = spotNear(other.pos, 1.5);
        // 0.2.50: 被找的人如果在楼上 (草莓餐厅二楼) → 目标点要带上那一层的高度, 寻路才会给上楼的路点 (spotNear 返回 y=0 → 按一楼算, 人只会在楼下打转)
        dest.y = groundYAt(dest.x, dest.z, other.pos.y);
      } else if (tk === 'furniture' || tk === 'place') {
        const place = places.find((p) => p.id === (t.furniture_id || t.place_id));
        if (!place) return fail('no_such_furniture_in_town');
        dest = place.approach.clone();
      } else if (tk === 'point') {
        dest = new THREE.Vector3(Number(t.x) || 0, 0, Number(t.z) || 0);
        pushOutOfObstacles(dest);
      } else {
        return fail('unsupported_target_in_town');   // 小镇没有「格子」, 2D 的 tile 坐标在这儿没意义
      }
      // 0.2.38: 游乐园融进来以后, 从镇上一路走到园里最远 80~100m (要绕城堡) → 等待时间按距离放宽;
      //   封顶 23s: 给宿主那边 25s (猫巡视 petMove) / 15s (默认) 的超时留出余量, 别让小镇先报超时
      const waitMs = Math.min(23000, Math.max(20000, (Math.hypot(dest.x - a.pos.x, dest.z - a.pos.z) / WALK_SPEED) * 1000 * 1.6 + 6000));
      const r = await walkActorAndWait(a, dest, waitMs);
      return r.ok ? { ok: true, state: snapshot() } : fail(r.why || 'walk_failed');
    }
    case 'petWander': {
      // 跟 2D 小屋 wanderPet 一个路子: ① 优先去「猫能待的地方」(镇里 = 草莓丛 / 纸杯蛋糕)
      //   ② 附近没有 → 自己溜达一格 (不走太远, 免得跑出画面)
      const pet = actorById('pet');
      if (!pet) return fail('pet_not_here');
      if (!pet.present) return fail('actor_not_in_town');   // 2026-12-29
      const near = petSpots
        .map((s) => ({ s, d: Math.hypot(s.x - pet.pos.x, s.z - pet.pos.z) }))
        .filter((o) => o.d > 0.6 && o.d < 16)
        .sort((a, b) => a.d - b.d)
        .slice(0, 5);
      let dest = null, action = 'walk', spotKind = '';
      if (near.length && rnd() < 0.75) {
        const pick = near[Math.floor(rnd() * near.length)].s;
        dest = new THREE.Vector3(pick.x + 0.9, 0, pick.z + 0.6);
        action = 'spot'; spotKind = pick.kind;
      } else {
        dest = spotNear(pet.pos, 2 + rnd() * 5);
      }
      pushOutOfObstacles(dest);
      const r = await walkActorAndWait(pet, dest, 25000);
      if (!r.ok) return fail(r.why || 'walk_failed');
      return { ok: true, action, spot: spotKind, x: +dest.x.toFixed(2), z: +dest.z.toFixed(2), state: snapshot() };
    }
    case 'petCome': {
      const pet = actorById('pet');
      if (!pet || !owner) return fail('pet_not_here');
      if (!pet.present) return fail('actor_not_in_town');   // 2026-12-29
      const dest = spotNear(owner.pos, 1.4);
      // 0.2.50: 人在草莓餐厅二楼时, 目标点要带二楼高度 (不然寻路按一楼算, 猫只会走到主人脚下的一楼)
      dest.y = groundYAt(dest.x, dest.z, owner.pos.y);
      const r = await walkActorAndWait(pet, dest, 25000);
      return r.ok ? { ok: true, moved: true, state: snapshot() } : fail(r.why || 'walk_failed');
    }
    case 'petTravel':
      return fail('single_space');           // 小镇就一个空间, 没有「换房」
    case 'toast':
      // 宿主借小镇的提示条说话 (2026-12-28): 「你还没有聊天对象」这类出错提示。
      if (c.text) toast(String(c.text));
      return { ok: true, state: snapshot() };
    case 'capture': {
      // 抓一帧给主 API 看图 (跟 2D 小屋的 capture 一个形状)。
      // ⚠️ WebGL canvas 默认不保留绘制缓冲 → 必须先 render 再立刻画到 2D canvas 上,
      //   不然 toDataURL 出来是空的 (用户会看到 AI 说「我看不到画面」)。
      try {
        renderer.render(scene, camera);
        const src = renderer.domElement;
        const maxSize = Number(c.maxSize) > 0 ? Number(c.maxSize) : 512;
        const quality = typeof c.quality === 'number' ? c.quality : 0.55;
        const scale = Math.min(1, maxSize / Math.max(src.width, src.height));
        const w = Math.max(1, Math.round(src.width * scale));
        const h = Math.max(1, Math.round(src.height * scale));
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const ctx = out.getContext('2d');
        ctx.drawImage(src, 0, 0, w, h);
        return { ok: true, state: { ok: true, url: out.toDataURL('image/jpeg', quality), width: w, height: h } };
      } catch (err) {
        return fail('capture_failed');
      }
    }
    case 'use': case 'enterDoor': case 'travel': case 'companionTravel': case 'houseMap':
      return fail('not_supported_in_town');
    default:
      return fail('unknown_command');
  }
}

// ---------------------------------------------------------------- 镜头

/**
 * 2026-12-28 (用户: 「人物太小了」「镜头太远拉不近」「点房子能不能看近景」「旅行社门脸看不到」):
 *   · 默认镜头拉近: 16 米 → 11 米, 俯角 0.4 → 0.36
 *   · 能真拉近: 缩放下限 7 → 4.5, 上限 30 → 26 (滚轮 / 双指都改「当前正在用的那个视角」)
 *   · 点房子 → enterLook(place): 镜头平滑推到门口、正对门脸 (近景); 点地面 / 点别处 → exitLook()
 *   · 视角加了平滑 (view 追目标), 不会一跳一跳
 */
const camFocus = new THREE.Vector3(SPAWN.x, 1.4, SPAWN.z);
const CAM_NEAR = 4.5, CAM_FAR = 26;
const camFollow = { yaw: 0, pitch: 0.27, dist: 11 };      // 跟着人走的视角 (用户拖出来的); 0.2.25: 默认俯角 0.36→0.27, 多露出天空给太阳"}
const view = { yaw: 0, pitch: 0.27, dist: 11 };           // 平滑后的实际视角
let look = null;      // 近景: { placeId, yaw, pitch, dist, x, y, z } | null

function activeView() { return look || camFollow; }

/** 点房子 → 镜头推近看门脸 */
function enterLook(place) {
  const lk = place && place.look;
  if (!lk) return;
  look = { placeId: place.id, yaw: lk.yaw, pitch: lk.pitch, dist: lk.dist, x: lk.x, y: lk.y, z: lk.z };
}
function exitLook() { if (look) look = null; }

function updateCamera(dt) {
  if (!owner) return;
  const k = Math.min(1, dt * 6);
  const tx = look ? look.x : owner.pos.x;
  const ty = look ? look.y : 1.4 + (owner.pos.y || 0);   // 0.2.47: 镜头跟着小人上云岛 / 下云梯
  const tz = look ? look.z : owner.pos.z;
  camFocus.x += (tx - camFocus.x) * k;
  camFocus.y += (ty - camFocus.y) * k;
  camFocus.z += (tz - camFocus.z) * k;
  const tv = activeView();
  view.pitch += (tv.pitch - view.pitch) * k;
  view.dist += (tv.dist - view.dist) * k;
  let dy = tv.yaw - view.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));            // 走最近的那边, 别绕 2π
  view.yaw += dy * k;
  camera.position.set(
    camFocus.x + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist,
    camFocus.y + Math.sin(view.pitch) * view.dist,
    camFocus.z + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
  camera.lookAt(camFocus);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 竖屏手机: 视野放宽一点, 不然路两边的房子都被切出画面 (74°: 水平视野约 38°)
  camera.fov = w < h ? 74 : 50;
  camera.updateProjectionMatrix();
  envPlaceSky();               // 0.2.25: 只在初始化 / resize / 转屏时重算太阳月亮的世界坐标; 平时不跟着镜头动
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

// ---------------------------------------------------------------- 输入

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const pointers = new Map();
let dragMoved = 0, downAt = 0, pinchStart = 0;

/**
 * 在射线命中列表里找「正面的门热点」(2026-12-28, 0.2.9)。
 *   · 门热点在圆柱热区【里面】→ intersectObjects 按距离排序时圆柱排前面, 不能只看 hits[0],
 *     要把整串扫一遍: 有门命中就优先。
 *   · 「正面」= (镜头 − 门) · 门朝外的法线 > 0 —— 从房子背面穿过去打中的那扇门不算 (退回老规矩 goPlace)。
 *   · 门前隔着【别的房子】的圆柱热区时 (圆柱比房子本身胖, 边界会搭到隔壁那间) 不能直接跳 ——
 *     那一下看着点的到底是前面那栋楼还是后面那扇门? 拿烘好的真布景 (房子/城堡/喷泉) 沿同一条射线
 *     再射一遍: 有东西比门热点正面还近 = 门被挡住了 → 不算 (退回老规矩 goPlace)。
 *     门热点正面比它自己那扇门扇/门框都靠前 ≥0.15 米 → 自己家的门不会被误判成"挡住"。
 *     这趟真布景射线只有「隔着别的房子」才会跑 (普通点门/点房子不走这儿)。
 */
function findDoorHit(hits) {
  let firstZonePlace = null;
  for (const h of hits) {
    const ud = h.object.userData;
    // 0.2.46: 花丛代理球 / 云顶城堡代理盒 (clickables 里的新成员) 不算门 / 不算房子圆柱 —— 跳过, 别污染 firstZonePlace
    if (ud.flower || ud.parkPlace) continue;
    if (!ud.door) { if (firstZonePlace === null) firstZonePlace = ud.placeId; continue; }
    const spot = doorSpots[ud.placeId];
    if (!spot) continue;
    const facing = (camera.position.x - spot.x) * Math.sin(spot.yaw)
      + (camera.position.z - spot.z) * Math.cos(spot.yaw);
    if (facing <= 0) continue;
    // 0.2.46 (用户 2027-01-02: 「我一点游乐场里面的地面, 就会往门口那个圆走, 进不去」):
    //   游乐场门头那块门热点是 9.4×7.4m 的大盒 (PLACES playground.gateSize), 把整扇拱门的【洞口】也盖住了 ——
    //   点园内的地面 / 门洞里看到的地面时, 射线穿洞而过先撞上这个隐形盒 → 被当成点门 → passParkGate
    //   先把人送到门口的圆垫 (PARK_GATE_OUT/IN)。现在: 只有射线真的打在门头【实物】上 (粉色拱圈 / 两柱 /
    //   灯泡 / 「游 乐 园」立体字 —— 都在 bakedMeshes / solidExtras 里, placeOfHit = playground) 才算点门;
    //   穿洞打在园内地面上的 → 不算门, 往下走地面那套 walkTo (园内 / 园外照样由 0.5m 网格 A* 穿门洞)。
    //   门盒厚 0.95m (南面比拱圈靠前 ~0.64m), 斜着看时盒面比实物近 1m 上下 → 容差给 1.6m。
    if (ud.placeId === 'playground') {
      const occ = solidHit();
      if (!occ || placeOfHit(occ) !== 'playground' || occ.distance > h.distance + 1.6) continue;
    }
    if (bakedMeshes.length && firstZonePlace !== null && firstZonePlace !== ud.placeId) {
      const occ = solidHit();
      if (occ && occ.distance < h.distance - 0.05) continue;             // 真被前面的房子挡住了
    }
    const place = places.find((p) => p.id === ud.placeId);
    if (place) return { place, spot };
  }
  return null;
}

/** 0.2.28: 射线打到的最近一块「看得见的实物」(烘好的房子 / 城堡 / 喷泉 + 招牌字面 / 贴图墙) */
function solidHit() {
  let best = null;
  if (bakedMeshes.length) {
    const occ = raycaster.intersectObjects(bakedMeshes, false);
    if (occ.length) best = occ[0];
  }
  if (solidExtras.length) {
    const occ = raycaster.intersectObjects(solidExtras, false);
    if (occ.length && (!best || occ[0].distance < best.distance)) best = occ[0];
  }
  return best;
}

/** 0.2.28: 命中的实物面属于哪间房 (顶点区间二分; 喷泉 / 布景 → null) */
function placeOfHit(h) {
  const o = h.object;
  if (o.userData && o.userData.pickPlace) return o.userData.pickPlace;
  const g = o.geometry;
  const ranges = g && g.userData && g.userData.placeRanges;
  if (!ranges || !ranges.length) return null;
  const idx = g.index;
  const v = idx ? idx.getX((h.faceIndex || 0) * 3) : (h.faceIndex || 0) * 3;
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (v < ranges[m][0]) hi = m - 1;
    else if (v >= ranges[m][1]) lo = m + 1;
    else return ranges[m][2];
  }
  return null;
}

/**
 * 0.2.28: 点屏幕一下到底算点中什么 —— onTap 和探针 hitTest 共用这一份判定。
 *   ⚠️ 旧做法只拿隐形圆柱热区 (clickR × clickH) 按射线距离取最近: 圆柱又高又胖, 镜头在身后时
 *      屏幕下方「看着是地面」的射线会先穿过圆柱侧面 → 点广场 / 路上的地面却算成点烘焙坊,
 *      还会把女娃支到门口奶油垫上 + 镜头锁死在近景 (用户 0.2.27 反馈: 站到圆圈上怎么拖都走不出去)。
 *   现在的顺序:
 *     ① 猫 → ② 正面的门热点 (点门直接跳) →
 *     ③ 射线穿过了某个隐形圆柱热区时, 再看它有没有先打中看得见的实物 (烘好的房子面 / 招牌 / 贴图墙) →
 *        按那块面属于哪间房算点房子 (热点圆柱只在判「要不要去射实物」时当粗筛, 不再直接决定点中谁);
 *     ④ 射线落到地面: 落点在房子脚下一圈内 (≤ zoneR) 才算点房子, 否则就是走地面 (哪怕之后隔着房子) →
 *        再也不会「点地面变成点房子」;
 *     ⑤ 点到天上 (没落地面): 圆柱热区内仍按点房子算 (点屋顶上方那一小块空处也算它)。
 */
function pickAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(clickables, false);
  // 点猫优先: 点它 = 想跟它说话, 不是「走到它那儿去」(2026-12-28)
  if (hits.length && hits[0].object.userData.pet) return { kind: 'pet', n: hits.length };
  // 0.2.46: 点花丛 (原版: 点花丛放飞一群蝴蝶 + 落英) —— 花丛的隐形代理球 → 不算走路 / 不算点门
  // 0.2.47: 花丛代理球是「真看得见的花」上的形体 → 比隐形的门 / 房子圆柱 (粗筛) 优先:
  //   从园门往园里看时射线总是先穿过游乐场的隐形圆柱表面 → 以前只看 hits[0], 点花丛永远轮不到花丛;
  //   现在从【全部命中】里找最近的 flower, 只要它前面没有更近的「看得见的实物」(solidHit) 挡住就算点花丛。
  let solidOnce;
  const solidNow = () => (solidOnce !== undefined ? solidOnce : (solidOnce = solidHit()));
  if (hits.length) {
    const fh = hits.find((h) => h.object.userData.flower);
    if (fh) {
      const solid = solidNow();
      if (!solid || fh.distance <= solid.distance) return { kind: 'flower', flower: fh.object, n: hits.length };
    }
  }
  // 0.2.46: 点云顶城堡 (隐形代理盒 userData.parkPlace) → 当成点中「云顶城堡」这个地方 (onTap 里放烟花 + 走过去)
  // 0.2.48: 同「花丛」的坑 —— 从园门 / 镇上往城堡看时射线总是先穿过游乐场的隐形圆柱热区 (hits[0] = 圆柱, 不是城堡盒),
  //   以前只看 hits[0], 点城堡永远被判成点「游乐场」→ 只穿门洞走过去、不放烟花。
  //   现在从全部命中里找 parkPlace 代理盒: 前面没有更近的「看得见的实物」(比如真打在门头 / 围墙上) 就算点中城堡。
  if (hits.length) {
    const ph = hits.find((h) => h.object.userData.parkPlace);
    if (ph) {
      const solid = solidNow();
      if (!solid || ph.distance <= solid.distance) {
        const place = places.find((p) => p.id === ph.object.userData.parkPlace);
        if (place) return { kind: 'place', place, n: hits.length };
      }
    }
  }
  const door = findDoorHit(hits);
  if (door) return { kind: 'door', place: door.place, spot: door.spot, n: hits.length };
  // 0.2.50: 草莓餐厅 —— 点的人现在在哪一层 (0 店外 / 1 一楼 / 2 二楼)
  const cafeLvl = (cafe && owner) ? cafe.level(owner.pos.x, owner.pos.z, owner.pos.y) : 0;
  // 0.2.28: 隐形圆柱一个都没穿过 (hits 空) → 地面落点必然在所有 zoneR 圈外, 不用再射整片烘焙网格
  //   (省掉每次点地面 ~15ms, 手机上 ~50ms 的迟滞); 穿过圆柱才拿真几何确认到底点在哪儿。
  if (hits.length) {
    const solid = solidHit();
    if (solid) {
      const pid = placeOfHit(solid);
      const place = pid ? places.find((p) => p.id === pid) : null;
      // 0.2.50: 人已经在草莓餐厅店里 → 点这家店不再算「点中这处地方」(不然在店里点哪都被送回门口站位), 交给下面的地板/草地求交
      if (place && !(place.style === 'cafe' && cafeLvl > 0)) return { kind: 'place', place, n: hits.length };
    }
  }
  // 0.2.50: 草莓餐厅的面 (抬高的花园草地 / 弧形楼梯 / 一层地板 / 二层地板) —— 放在 solidHit 之后:
  //   点屋身 (代理圆柱) 时上面已经按「点中餐厅」(走进去) 返回了; 走到这里说明没打到屋顶/墙 (或人在店里点了地板)
  if (cafe) {
    const pg = cafe.pickGround(raycaster.ray, cafeLvl);
    if (pg) return { kind: 'ground', x: pg.x, z: pg.z, y: pg.y, place: null, n: hits.length };
  }
  // 0.2.47: 云岛 / 云梯是抬高的 —— 射线打在岛顶 / 云台上时, 光跟 y=0 地面求交的话落点会跑到岛后头去;
  //   先射 park.pickSurfaces (7 座岛顶 + 10 条云台隐形条带), 比 y=0 落点更近就用它 (世界坐标 x,z 就是落脚点)。
  let hitSurf = null;
  if (park && park.pickSurfaces) {
    const occ = raycaster.intersectObjects(park.pickSurfaces, false);
    if (occ.length) hitSurf = occ[0];
  }
  const pt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, pt)) {
    if (hitSurf && hitSurf.distance < raycaster.ray.origin.distanceTo(pt) - 0.01) {
      return { kind: 'ground', x: hitSurf.point.x, z: hitSurf.point.z, y: hitSurf.point.y, place: null, n: hits.length };
    }
    let bestP = null, bestD = Infinity;
    for (const p of places) {
      const r = p.zoneR || 0;
      const d = Math.hypot(pt.x - p.x, pt.z - p.z);
      if (r > 0 && d <= r && d < bestD) { bestD = d; bestP = p; }
    }
    if (bestP) return { kind: 'place', place: bestP, n: hits.length };
    return { kind: 'ground', x: pt.x, z: pt.z, place: null, n: hits.length };
  }
  if (hitSurf) return { kind: 'ground', x: hitSurf.point.x, z: hitSurf.point.z, y: hitSurf.point.y, place: null, n: hits.length };
  if (hits.length) {
    const place = places.find((p) => p.id === hits[0].object.userData.placeId);
    if (place && !(place.style === 'cafe' && cafeLvl > 0)) return { kind: 'place', place, n: hits.length };
  }
  return { kind: 'none' };
}

function onTap(clientX, clientY) {
  const r = pickAt(clientX, clientY);
  if (r.kind === 'pet') { focusPetChat(); return; }
  if (r.kind === 'flower') { if (park) park.bloomFlower(r.flower); return; }   // 0.2.46: 点花丛 → 放飞蝴蝶 (原版 garden.js bloom)
  if (r.kind === 'door') { jumpIntoPlace(r.place); return; }      // 点门 = 直接跳沙盒
  if (r.kind === 'place') {
    // 0.2.41: 点游乐场门头 / 城堡 = 穿门洞走过去 (园外→园里 / 园里→园外), 不再「进入游乐园」
    if (r.place.id === 'playground') { passParkGate(); return; }
    // 0.2.46: 点云顶城堡 = 放一轮烟花 (原版: 在城堡上点屏幕 → effects.js 三连发) + 照旧走过去
    if (r.place.id === 'castle' && park) park.launchFireworks(camera);
    // 0.2.28: 已经在看这间房的近景 → 再点它一次 = 退回「跟着人」的视角 (以前会重新 goPlace + 重新锁定近景, 像走不出去)
    if (look && look.placeId === r.place.id) { exitLook(); return; }
    goPlace(r.place); return;
  }
  if (r.kind === 'ground') walkTo(r.x, r.z, r.y);   // 0.2.50: r.y = 草莓餐厅的面高 (草地/一楼/楼梯/二楼), 普通地面 undefined → 0
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { dragMoved = 0; downAt = performance.now(); }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y) - activeView().dist;
  }
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) {
    dragMoved += Math.abs(dx) + Math.abs(dy);
    if (dragMoved > 10) {
      const v = activeView();
      v.yaw -= dx * 0.006;
      v.pitch = Math.min(1.15, Math.max(0.25, v.pitch + dy * 0.004));
    }
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const v = activeView();
    v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, Math.hypot(a.x - b.x, a.y - b.y) - pinchStart));
    dragMoved = 99;
  }
});

function onPointerEnd(e) {
  const p = pointers.get(e.pointerId);
  pointers.delete(e.pointerId);
  if (!p) return;
  if (pointers.size === 0 && dragMoved <= 10 && performance.now() - downAt < 600) {
    onTap(e.clientX, e.clientY);
    hintEl.classList.add('hide');
  }
}
canvas.addEventListener('pointerup', onPointerEnd);
canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); });

canvas.addEventListener('wheel', (e) => {
  const v = activeView();
  v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, v.dist + e.deltaY * 0.015));
}, { passive: true });

backBtn.addEventListener('click', () => postHost({ type: 'mushroom:closed' }));

// ---------------------------------------------------------------- 聊天 (2026-12-28)
//
// 跟 2D 小屋里那条窄输入条一个用法 (room-sandbox/room/room-chat.js):
//   你打的字 → postHost mushroom:chat → 宿主 handleRoomChat
//              → 写进 330 主聊天框同一个会话 + 从女娃头顶冒气泡
//   AI 的话   → 宿主发 say (已在转发白名单) → 从男娃头顶冒气泡
//   ⚠️ 只做一条窄窄的输入条, 不要消息面板 (用户 2026-12-08 定的规矩)。

function syncChatState() {
  if (chatSend) chatSend.disabled = !(chatInput && chatInput.value.trim());
}

/**
 * 点猫 = 想跟它说话 (2026-12-28, 用户:「还有点宠物能像以前一样单独跟宠物说话吗」)。
 *   跟 2D 小屋 room-chat.js 的 room:pet-tap 一个行为: 输入框自动带 @名字 + 换 placeholder。
 *   ⚠️ 猫热点要排在 clickables 里最靠外 (每帧跟着猫走), 命中了就不走路。
 */
function focusPetChat() {
  const petName = nameOf('pet');
  if (chatInput) {
    chatInput.value = '@' + petName + ' ';
    syncChatState();
    setChatPlaceholder('跟' + petName + '说点什么…');
    try {
      chatInput.focus();
      const end = chatInput.value.length;
      chatInput.setSelectionRange(end, end);
    } catch (e) { /* noop */ }
  }
  toast('跟' + petName + '说话');
}

/** 猫的点击热点 (跟着它走, 每帧更新位置) */
let petZone = null;
function buildPetZone() {
  if (petZone || !actorsById.pet) return;
  petZone = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 2.5, 0.7),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  petZone.userData.pet = true;
  scene.add(petZone);
  clickables.push(petZone);
  updatePetZone();
}
function updatePetZone() {
  const pet = actorsById.pet;
  if (!petZone || !pet) return;
  // 🔴 2026-12-29: 猫不在镇上时, 热点也得跟着消失 ——
  //   否则「猫在屋里」但镇上的老位置还留着个隐形热点 → 点那儿会触发「跟猫说话」,
  //   而猫根本不在那儿 (一个世界一个坐标: 猫在屋里, 镇上就不该有它的热点)。
  petZone.visible = !!pet.present;
  petZone.position.set(pet.pos.x, 1.15 + pet.pos.y, pet.pos.z);
}

function setChatPlaceholder(text) {
  if (chatInput) chatInput.placeholder = text || CHAT_PLACEHOLDER;
}

function sendChat() {
  if (!chatInput) return;
  const text = chatInput.value.trim();
  if (!text) return;
  postHost({ type: 'mushroom:chat', role: 'user', text });
  chatInput.value = '';
  syncChatState();
  setChatPlaceholder('对方正在输入…');
  // 打完字别让 canvas 抢焦点 (手机上会一直弹键盘)
  try { chatInput.blur(); } catch (e) { /* noop */ }
}

if (chatForm) {
  chatForm.addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
}
if (chatInput) {
  chatInput.addEventListener('input', syncChatState);
  // 输入条上的点击/触摸别穿到 canvas 上 (否则会被当成「点地面走路」)
  chatInput.addEventListener('pointerdown', (e) => e.stopPropagation());
  chatInput.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
  });
}
syncChatState();

// ---------------------------------------------------------------- 提示条 / 宿主桥

let toastTimer = null;
function toast(text, ms = 2600) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function postHost(msg) {
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
  } catch (e) { /* noop */ }
}

window.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'mushroom:init' && d.names) {
    identityNames = { ...identityNames, ...d.names };
  } else if (d.type === 'mushroom:notice') {
    // 宿主借小镇的提示条说话 (出错 / 没听清 之类) —— 复用输入框上面的 toast
    if (d.text) toast(String(d.text));
  } else if (d.type === 'mushroom:chat' && d.state) {
    // 宿主说「对方正在输入 / 说完了」→ 改输入框的 placeholder (不加别的 UI)
    setChatPlaceholder(d.state === 'typing' ? '对方正在输入…' : CHAT_PLACEHOLDER);
  } else if (d.type === 'mushroom:hostHidden') {
    // 2026-12-29: 宿主把小镇【收起来】了 (挪到屏幕外, 不销毁) ——
    //   用户离开了, 但 AI 还得能在镇上继续生活/巡视, 所以【不能停渲染循环】。
    //   ⚠️ 这跟「被占卜屋/旅行社盖住」不一样: 那种是【临时】挡住, 回来还要接着画;
    //      这里是【用户主动收起来的】, 场景要一直活着。
    //   → 置 hostHidden=true, 让下面的 500ms 巡检别把我 suspend 掉。
    hostHidden = true;
  } else if (d.type === 'mushroom:hostShown') {
    // 用户又回到镇上了 → 恢复「可以因为被盖住而暂停」的正常逻辑
    hostHidden = false;
  } else if (d.type === 'mushroom:command' && d.id) {
    Promise.resolve(handleCommand(d.cmd || {})).then((r) => {
      postHost({
        type: 'mushroom:commandResult', id: d.id,
        ok: !!(r && r.ok), state: r && r.state, error: r && r.error,
        action: r && r.action, spot: r && r.spot, moved: r && r.moved,
      });
    }).catch((err) => {
      postHost({ type: 'mushroom:commandResult', id: d.id, ok: false, error: String((err && err.message) || err) });
    });
  }
});

// ---------------------------------------------------------------- 昼夜 + 天气 (0.2.18)

// 【时间 = 本地时钟 new Date()】(0.2.18 起跟花园小屋同一个钟; 0.2.42 起时间表按用户 2027-01-02 的新要求改了):
//   19:00 ~ 次日 06:00 全夜 (05:30~06:00 天刚泛白一点点, 只是让 6 点整不是硬切) /
//   06:00 ~ 08:00 晨曦: 半明半暗 + 薄雾 (dayK 0.3→1, dawnK=1) /
//   08:00 ~ 17:00 白天 (dayK=1) / 17:00 ~ 19:00 黄昏 (dayK 1→0, 18:00 最橙, 19:00 整全黑, 用原来那套黄昏色)。
// 【晴天白天 = 跟原来一模一样】dayK=1, dawnK=0 且没雨雪阴时, 天空/雾/云的数值就是原值 (0xc8ecff / 1.55 / 2.3 / 0.25)。
// 【天气 5 种】(0.2.42): sunny 晴 / cloudy 多云 / overcast 阴 / rain 雨 / snow 雪。
//   · 多云 = 跟晴天一样亮、有影子 (天色略浅 / 太阳略淡 / 影子略软 0.84);
//   · 阴 = 用雨天那套灰光和雾, 无影子, 不下雨; 雨 = 阴的光线 + 雨丝; 雪 = 阴的光线 + 雪花 + 积雪 (雪色那套);
//   · 影子 = sun.shadow.intensity (three r170), 淡入淡出 = d × (1-阴云) × (1-晨曦) × (1-0.16×多云);
//     0.2.42 ㉑ 起阴影贴图不再是「只烘一次」: 灯跟着太阳走, 方位每挪 0.6° 重烘一次 (~10 分钟)。
// 【天气】按"日期 + 当天第几段"做整数哈希排出当天的雨/雪时段 (不用 Math.random, 刷新不变):
//   每段 3 分钟, 从 21:00 起往后排 144 段 (到次日凌晨 04:12)。
//   · 不下雪的日子: 雨 2~4 段 (每段 3~6 分钟) + 其余全晴 → 晴天占大头 (约 85%~98%)。
//   · 下雪: 只在真实世界的冬天 (12 / 1 / 2 月), 一场雪从某天起连下 2~4 天 (envSnowSpellLeft);
//     雪天只下雪不下雨 (每天 4~7 段 × 6~12 分钟, 一天比一天少一点)。冬天约 3 成日子在雪期里。
//   雨 / 雪各自淡入淡出 (~8 秒); 粒子只用 2 个 Points (雨 / 雪各 1 个 draw call, 晴天 visible=false 不画);
//   积雪层 1 个 draw call, 只在有积雪时画 (雪下起来约 25 秒铺满, 雪停后约 70 秒化掉)。
// 【性能】环境每 5 秒看一眼时间/天气; 只有数值在变 (过渡中) 才写材质/灯光。阴影贴图只在太阳方位挪够 0.6° 时重烘一次 (~10 分钟)。
// 【调试】window.__town.setEnv({ hour: 21, weather: 'sunny' | 'cloudy' | 'overcast' | 'rain' | 'snow', instant: true });
//         setEnv({}) / setEnv({ hour: null, weather: null }) 恢复"本地时钟 + 自动排班"。
// 【0.2.22 真实天气同步】上面的哈希排班现在只是【兜底】: 在线时每 10 分钟问一次 /api/weather
//   (Netlify 是 /.netlify/functions/weather), 优先高德实况 (用「设置 → MCP → 高德地图」里的 key),
//   没 key / 失败 → Open-Meteo; 拉不到 / 离线才回到哈希排班。详见下面「真实天气同步 (0.2.22)」那一节。

const ENV_SLOT_MS = 3 * 60 * 1000;          // 天气一段 3 分钟
const ENV_SLOTS_PER_DAY = 144;              // 21:00 起排 7 小时 12 分

/** 0.2.42: 小镇认的 5 种天气 (晴 / 多云 / 阴 / 雨 / 雪) —— 真实天气同步 / 调试覆盖 / 哈希排班都用这一份 */
const ENV_WEATHER_KINDS = ['sunny', 'cloudy', 'overcast', 'rain', 'snow'];

const env = {
  hourOverride: null,      // 调试: 固定小时 (null = 本地时钟)
  weatherOverride: null,   // 调试: ENV_WEATHER_KINDS 里的一种 (null = 按真实天气 / 哈希排班)
  hour: 12, targetDay: 1, dayK: 1, targetDawn: 0, dawnK: 0,
  targetWeather: 'sunny', weather: 'sunny',
  // 0.2.42: 四路天气权重 (都是 0~1, 跟 dayK 一样按 ~5~9 秒淡入淡出)
  overK: 0, cloudyK: 0,      // overK = 阴云盖住太阳 (阴/雨/雪 都是 1); cloudyK = 多云 (只改天色, 不改亮度)
  rainK: 0, snowK: 0, coverK: 0,      // coverK = 地面积雪 (跟着 snowK 慢慢铺起来, 雪停后更慢地化掉)
  lastCheck: -1e9,
  sig: '',
  refs: null,
  // 0.2.22: 真实天气同步 (当地高德实况 / Open-Meteo 兜底)
  live: null,          // 最近一次拉到的真实天气 { kind, code, label, place, temp, source, at }
  liveTryAt: 0,        // 上次尝试拉取的时间
  liveError: '',       // 上次失败原因 (空 = 最近一次成功)
};

/** 平滑阶跃: 0→1 (t 夹在 0~1) */
function envSmooth(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

/**
 * 0.2.42 时间表 (用户 2027-01-02):
 *   19:00 ~ 05:30 全夜 → 05:30~06:00 天刚泛白 (0→0.3) → 06:00~08:00 晨曦 (0.3→1) →
 *   08:00~17:00 白天 (1) → 17:00~19:00 黄昏 (1→0, 18:00 = 0.5 最橙, 19:00 整全黑)。
 * 白天系数: 1 = 大白天, 0 = 全夜; 0.5 = 黄昏正橙。颜色权重算法 (d/u/n) 不动, 所以黄昏还是原来那套色。
 */
function envDaylightOf(h) {
  if (h >= 8 && h < 17) return 1;
  if (h >= 19 || h < 5.5) return 0;
  if (h >= 17) return envSmooth((19 - h) / 2);          // 17→19: 1→0 (黄昏)
  if (h < 6) return 0.3 * envSmooth((h - 5.5) / 0.5);   // 05:30→06:00: 0→0.3 (天刚泛白)
  return 0.3 + 0.7 * envSmooth((h - 6) / 2);            // 06:00→08:00: 0.3→1 (晨曦慢慢亮起来)
}

/**
 * 0.2.42 晨曦权重 (0~1): 06:00~07:30 整 1 (最浓的晨雾), 07:30~08:00 淡出, 05:30~06:00 淡入; 其它时段 0。
 *   dawnK>0 时 envApply 会把颜色往雾色里洗 + 压暗两盏灯 + 把雾拉近。
 */
function envDawnOf(h) {
  if (h < 5.5 || h >= 8) return 0;
  if (h < 6) return envSmooth((h - 5.5) / 0.5);
  if (h < 7.5) return 1;
  return 1 - envSmooth((h - 7.5) / 0.5);
}

/** 现在处于哪个时段 (给 __town.env().phase 和探针看): 'night' | 'dawn' | 'day' | 'dusk' */
function envPhaseOf(h) {
  h = ((h % 24) + 24) % 24;
  if (h >= 6 && h < 8) return 'dawn';
  if (h >= 8 && h < 17) return 'day';
  if (h >= 17 && h < 19) return 'dusk';
  return 'night';
}

/** 32 位整数哈希 → [0,1) */
function envHash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

// 0.2.18: 雪只在真实世界的冬天 (12 月 / 1 月 / 2 月) 下, 而且「一旦下雪就连下几天」——
//   按日期哈希决定每场雪从哪天开始、下几天 (2~4 天, 不用 Math.random, 刷新不变);
//   雪天只下雪不下雨, 每天分 4~6 段、每段 2~4 格 (6~12 分钟); 不在雪天里的日子照旧是 2~4 段雨或全晴。
const ENV_WINTER_MONTHS = [11, 0, 1];          // JS 的 getMonth(): 11=12月, 0=1月, 1=2月
const ENV_SPELL_START_CHANCE = 0.12;           // 冬天某一天「开始一场雪」的概率 (约 3 成冬日会下雪)
const ENV_SPELL_MIN_DAYS = 2, ENV_SPELL_MAX_DAYS = 4;

function envYmdOf(ms) {
  const d = new Date(ms);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
function envIsWinterMs(ms) { return ENV_WINTER_MONTHS.indexOf(new Date(ms).getMonth()) >= 0; }

// 「天气日」= 本地日历日的 21:00 → 次日 04:12 (144 段 × 3 分钟)。
//   ⚠️ 不能用 (ms - 21h) / 86400000 取整: 那在中国时区 (UTC+8) 实际是本地早上 05:00 换天, 不是 21:00 ——
//      会变成 12:12 之后一直卡在当天最后一段。所以这里用本地日历日 (Date 的 setHours / getDate) 来算。
/** 某时刻所在天气日的起点: 当天 (早于 21:00 则是前一天) 本地 21:00 的 ms */
function envDayStartOf(ms) {
  const d = new Date(ms);
  d.setHours(21, 0, 0, 0);
  if (d.getTime() > ms) d.setDate(d.getDate() - 1);
  return d.getTime();
}
/** 天气日的整数序号 (按本地日历日: 2026-12-30 → 固定整数), 用来做哈希 / 缓存键 / 连续雪天计数 */
function envDayNoOf(dayStartMs) {
  const d = new Date(dayStartMs);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
/** 序号 → 那天的天气日起点 (本地 21:00) */
function envDayStartOfNo(dayNo) {
  const u = new Date(dayNo * 86400000);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 21, 0, 0, 0).getTime();
}

/** 今天是不是雪天; 返回「含今天在内还剩几天雪」0~4 (0 = 今天不下雪) */
function envSnowSpellLeft(dayNo, dayStartMs) {
  if (!envIsWinterMs(dayStartMs)) return 0;      // 今天不是冬天 → 不下雪
  for (let k = ENV_SPELL_MAX_DAYS - 1; k >= 0; k--) {
    const ms = envDayStartOfNo(dayNo - k);
    if (!envIsWinterMs(ms)) continue;          // 起雪的那天也必须是冬天 (雪不跨进春天)
    const ymd = envYmdOf(ms);
    if (envHash(ymd * 17 + 5) >= ENV_SPELL_START_CHANCE) continue;
    const len = ENV_SPELL_MIN_DAYS + Math.floor(envHash(ymd * 23 + 9) * (ENV_SPELL_MAX_DAYS - ENV_SPELL_MIN_DAYS + 1));
    if (k < len) return len - k;
  }
  return 0;
}

const envPlanCache = new Map();
/** 某一天 (21:00 起算) 排出来的天气段: 长度 144 的数组, 每格 'sunny' | 'cloudy' | 'overcast' | 'rain' | 'snow' */
function envPlanForDay(dayNo, dayStartMs) {
  if (envPlanCache.has(dayNo)) return envPlanCache.get(dayNo);
  const plan = new Array(ENV_SLOTS_PER_DAY).fill('sunny');
  const ymd = envYmdOf(dayStartMs);
  const used = new Uint8Array(ENV_SLOTS_PER_DAY);
  const place = (kind, n, seed, lenAt) => {
    for (let k = 0; k < n; k++) {
      const start = Math.floor(envHash(ymd * 131 + seed * 917 + k * 53) * ENV_SLOTS_PER_DAY);
      const len = lenAt(k);
      let put = 0;
      for (let j = 0; j < ENV_SLOTS_PER_DAY && put < len; j++) {
        const idx = (start + j) % ENV_SLOTS_PER_DAY;
        if (used[idx]) continue;
        used[idx] = 1; plan[idx] = kind; put++;
      }
    }
  };
  const spell = envSnowSpellLeft(dayNo, dayStartMs);
  if (spell > 0) {
    // 雪天: 只下雪; 一场雪的第 1 天 6 段 → 第 2 天 5 段 → 最后一天 4 段 (雪势渐小), 每段 2~4 格
    const blocks = spell >= 4 ? 7 : spell === 3 ? 6 : spell === 2 ? 5 : 4;
    place('snow', blocks, 7, (k) => 2 + Math.floor(envHash(ymd * 53 + 7 * 133 + k * 29) * 3));
  } else {
    // 0.2.42: 不下雪的日子多两档天色 —— 多云 (跟晴天一样亮、有影子) 和 阴天 (灰光、无影子、不下雨)。
    //   各占几小段, 剩下的还是晴天大头 (约 8~9 成时间)。
    const nCloudy = 2 + Math.floor(envHash(ymd * 41 + 13) * 3);   // 2~4 段, 每段 3~6 分钟
    place('cloudy', nCloudy, 5, (k) => 1 + (envHash(ymd * 43 + 5 * 211 + k * 23) < 0.4 ? 1 : 0));
    const nOver = 1 + Math.floor(envHash(ymd * 47 + 17) * 2);     // 1~2 段, 每段 3 分钟
    place('overcast', nOver, 9, () => 1);
    const nRain = 2 + Math.floor(envHash(ymd * 31 + 11) * 3);     // 2~4 段 = 6~12 分钟
    place('rain', nRain, 3, (k) => 1 + (envHash(ymd * 71 + 3 * 307 + k * 19) < 0.35 ? 1 : 0));
  }
  envPlanCache.set(dayNo, plan);
  if (envPlanCache.size > 6) envPlanCache.delete(envPlanCache.keys().next().value);
  return plan;
}

/** 这个时刻排到的天气 (本地 Date.now(), 每天 21:00 重新排一次) */
function envWeatherAt(ms) {
  const dayStart = envDayStartOf(ms);
  const idx = Math.floor((ms - dayStart) / ENV_SLOT_MS);
  const plan = envPlanForDay(envDayNoOf(dayStart), dayStart);
  return plan[Math.max(0, Math.min(ENV_SLOTS_PER_DAY - 1, idx))];
}

/** 读一次钟: 小时 (0~24) + 目标天气。hourOverride / weatherOverride 只给探针和调试用 */
function envRead() {
  const ms = Date.now(), d = new Date(ms);
  const hour = env.hourOverride != null ? env.hourOverride : d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  const weather = env.weatherOverride || envLiveWeather() || envWeatherAt(ms);
  env.hour = hour;
  env.targetDay = envDaylightOf(hour);
  env.targetDawn = envDawnOf(hour);
  env.targetWeather = weather;
}

// ---- 调色板 [白天, 黄昏/黎明, 夜] (十六进制)
const ENV_PAL = {
  sky:      [0x9bd8ff, 0xff9f6e, 0x0a1230],
  skyRain:  [0x7d8b9c, 0x6b5f6c, 0x151d2d],
  skySnow:  [0xc3d2e2, 0xc79f96, 0x212c44],
  hemiSky:  [0xfff8ee, 0xffc59a, 0x2f4278],
  hemiGnd:  [0xa8dc8c, 0x6d5a6c, 0x161d31],
  sun:      [0xffe9c4, 0xff9552, 0x9fb8ff],
  sunRain:  [0xcfd8e4, 0xc98a6a, 0x6f83b0],
  sunSnow:  [0xe6edf5, 0xe0b19c, 0x8ea2cc],
  cloud:    [0xffffff, 0xffb890, 0x2a3654],
  cloudRain:[0x8b95a4, 0x6a606e, 0x1a2233],
  cloudSnow:[0xdde5ee, 0xd9b3aa, 0x303c58],
  cloudEm:  [0xffffff, 0xff8f5e, 0x101830],
  cloudEmRain:[0x5a6270, 0x463c49, 0x0b1120],
  cloudEmSnow:[0xaab6c6, 0xb08f8c, 0x141d33],
  ground:   [0xffffff, 0xf3d9c6, 0x5d6a94],
  groundSnow: [0xdfe8f6, 0xd9cbd8, 0x5a6a94],   // 下雪时草地被雪盖 → 偏冷白
  hill:     [0xffffff, 0xf2cdb6, 0x4c5a86],
  hillSnow: [0xdde6f4, 0xd8c9d7, 0x5b6a95],     // 远山也披一层雪
  puff:     [0xffffff, 0xffd9bf, 0x7480aa],
  puffSnow: [0xf4f8ff, 0xe9dfe8, 0x8a94ba],     // 路边奶油花边落雪
  road:     [0xffffff, 0xffffff, 0x7580a8],
  roadSnow: [0xd4def0, 0xcfc2d0, 0x6d7ca6],     // 路面积雪 (淡一点, 不把路整个盖没)
  snowCap:  [0xffffff, 0xf1dfe2, 0x7f8db8],     // 积雪层本身的颜色 (夜里的雪是蓝白色)
  plaque:   [0xffffff, 0xffe4cf, 0x7d86ad],
  actor:    [0xffffff, 0xffe2cd, 0x8894bd],
  glow:     [0.0, 0.35, 1.0],
  // 0.2.42 晨曦薄雾的「雾色」[白天档, 中间档 (天刚亮微暖), 夜档] —— 晨曦时所有颜色都往它洗 (见 envApply 的 haze)
  haze:     [0xc7d4e0, 0xd9cfc8, 0x8c98b0],
  hazeRain: [0xa4b0be, 0xa8a5ac, 0x59647c],
  hazeSnow: [0xcfd8e3, 0xd6d0d2, 0x8a96b1],
};
const _ec1 = new THREE.Color(), _ec2 = new THREE.Color(), _ec3 = new THREE.Color(), _ec4 = new THREE.Color(), _ec5 = new THREE.Color();

/** out = 三色里按 (d, u, n) 权重混合; d+u+n=1 (内部用 _ec1/_ec2 当临时色) */
function envTri(out, c, d, u, n) {
  return out.setHex(c[0]).multiplyScalar(d).add(_ec1.setHex(c[1]).multiplyScalar(u)).add(_ec2.setHex(c[2]).multiplyScalar(n));
}
/** 再往阴/雨 (同一套灰光) 和 雪 两套色里靠: ok = 阴云权重 (阴/雨/雪), sk = 雪权重; 临时色用 _ec5, 所以 out 传 _ec3 也不会串 */
function envTriW(out, base, rain, snow, d, u, n, ok, sk) {
  envTri(out, base, d, u, n);
  if (ok > 0.0005) out.lerp(envTri(_ec5, rain, d, u, n), ok);
  if (sk > 0.0005) out.lerp(envTri(_ec5, snow, d, u, n), sk);
  return out;
}

/** 把当前 env 的数值写到天空 / 雾 / 灯光 / 云 / 材质 / 粒子开关 / 影子强度上 (数值没变就直接返回) */
function envApply() {
  if (!env.refs) return;
  const dK = env.dayK, dk = env.dawnK, ok = env.overK, cl = env.cloudyK, rk = env.rainK, sk = env.snowK, ck = env.coverK;
  const sig = dK.toFixed(4) + '|' + dk.toFixed(4) + '|' + ok.toFixed(4) + '|' + cl.toFixed(4) + '|' + rk.toFixed(4) + '|' + sk.toFixed(4) + '|' + ck.toFixed(4);
  if (sig === env.sig) return;
  env.sig = sig;
  const R = env.refs;
  // 三个权重: 夜 n / 黄昏 u / 白天 d (dK=0→n=1, dK=0.5→u=1, dK=1→d=1)
  const d = Math.max(0, 2 * dK - 1), n = Math.max(0, 1 - 2 * dK), u = 1 - d - n;
  const P = ENV_PAL;
  // 0.2.42 晨曦雾色 (按天气取, 也跟 (d,u,n) 走): dawnK>0 时颜色都往它洗 —— 「白暗白暗」就是原色被洗白 + 灯压暗
  const haze = envTriW(_ec4, P.haze, P.hazeRain, P.hazeSnow, d, u, n, ok, sk);

  // 天空 + 雾
  envTriW(_ec3, P.sky, P.skyRain, P.skySnow, d, u, n, ok, sk);
  if (cl > 0.0005) _ec3.lerp(_ec5.setHex(0xd9e9f7), 0.35 * cl * (1 - dk));   // 多云: 天色浅一点 (亮度不变)
  if (dk > 0.0005) _ec3.lerp(haze, 0.92 * dk);
  scene.background.copy(_ec3);
  scene.fog.color.copy(_ec3);
  // 雾: 阴/雨/雪 拉近 (原来的雨雪那套); 晨曦再拉近一大截 = 晨雾 (near 58→28, far 135→~89); 夜里放远
  scene.fog.near = Math.max(6, 58 - 22 * ok - 12 * sk - 30 * dk);
  scene.fog.far = Math.max(scene.fog.near + 24, 135 - 46 * ok - 34 * sk - 46 * dk + 30 * n * (1 - dk));

  // 两盏灯: 半球光 (环境) + 平行光 (太阳 / 夜里的月光)
  //   压暗系数: ok 同时管阴/雨/雪 (阴天 = 雨天那套光线), 雪再叠一层; 晨曦再整体压暗约 1/4
  envTriW(hemi.color, P.hemiSky, P.hemiSky, P.hemiSky, d, u, n, ok, sk);
  if (dk > 0.0005) hemi.color.lerp(haze, 0.7 * dk);
  envTriW(hemi.groundColor, P.hemiGnd, P.hemiGnd, P.hemiGnd, d, u, n, ok, sk);
  if (dk > 0.0005) hemi.groundColor.lerp(haze, 0.5 * dk);
  hemi.intensity = (1.62 * d + 1.05 * u + 0.62 * n) * (1 - 0.34 * ok) * (1 - 0.18 * sk) * (1 - 0.26 * dk);
  envTriW(sun.color, P.sun, P.sunRain, P.sunSnow, d, u, n, ok, sk);
  if (dk > 0.0005) sun.color.lerp(haze, 0.6 * dk);
  sun.intensity = (2.5 * d + 1.35 * u + 0.55 * n) * (1 - 0.68 * ok) * (1 - 0.5 * sk) * (1 - 0.24 * dk);
  // 0.2.42 影子: 只有「晴 / 多云」的白天才有 —— 阴/雨/雪 (ok=1)、黄昏/夜里 (d<1)、晨曦 (dk>0) 都淡出;
  //   多云比晴天略软 (×0.84)。用 three r170 的 shadow.intensity 淡入淡出: 不改 castShadow (不重编着色器),
  //   阴影贴图还是原来烘的那一张, 切天气只是改一个 uniform。
  sun.shadow.intensity = d * (1 - ok) * (1 - dk) * (1 - 0.16 * cl);

  // 云: 颜色 + 自发光 (夜里的云是暗的, 不能一直白着)
  if (skyRefs.cloudsMat) {
    envTriW(skyRefs.cloudsMat.color, P.cloud, P.cloudRain, P.cloudSnow, d, u, n, ok, sk);
    if (dk > 0.0005) skyRefs.cloudsMat.color.lerp(haze, 0.7 * dk);
    envTriW(skyRefs.cloudsMat.emissive, P.cloudEm, P.cloudEmRain, P.cloudEmSnow, d, u, n, ok, sk);
    if (dk > 0.0005) skyRefs.cloudsMat.emissive.lerp(haze, 0.55 * dk);
    skyRefs.cloudsMat.emissiveIntensity = (0.25 * d + 0.3 * u + 0.55 * n) * (1 - 0.35 * dk);
  }
  // 地面 / 远山 / 路边奶油 / 招牌 / 人物: 统一的明暗色调 (garden 夜景那种压暗法)
  //   0.2.18: 积雪盖上来以后 (sk*ck→1) 草地/远山/花边/路 也往雪色靠, 不然雪层边缘会跟绿草地接得生硬
  //   0.2.42: 晨曦时往雾色洗 (越远洗得越多: 远山 0.7 > 地面 0.5 → 有层次)
  if (skyRefs.groundMat) { envTriW(skyRefs.groundMat.color, P.ground, P.ground, P.groundSnow, d, u, n, ok, sk * ck); if (dk > 0.0005) skyRefs.groundMat.color.lerp(haze, 0.5 * dk); }
  if (skyRefs.hillMat) { envTriW(skyRefs.hillMat.color, P.hill, P.hill, P.hillSnow, d, u, n, ok, sk * ck); if (dk > 0.0005) skyRefs.hillMat.color.lerp(haze, 0.7 * dk); }
  if (skyRefs.puffsMat) { envTriW(skyRefs.puffsMat.color, P.puff, P.puff, P.puffSnow, d, u, n, ok, sk * ck); if (dk > 0.0005) skyRefs.puffsMat.color.lerp(haze, 0.55 * dk); }
  if (skyRefs.roadMat) { envTriW(skyRefs.roadMat.color, P.road, P.road, P.roadSnow, d, u, n, ok, sk * ck); if (dk > 0.0005) skyRefs.roadMat.color.lerp(haze, 0.55 * dk); }
  if (skyRefs.snowMat) {
    envTriW(skyRefs.snowMat.color, P.snowCap, P.snowCap, P.snowCap, d, u, n, ok, 0);
    if (dk > 0.0005) skyRefs.snowMat.color.lerp(haze, 0.5 * dk);
    skyRefs.snowMat.opacity = 0.93 * ck;
    skyRefs.snowCap.visible = ck > 0.004;      // ⚠️ 要设网格的 visible, 材质上那个 renderer 不看
  }
  for (const m of plaqueFaceMats) { envTriW(m.color, P.plaque, P.plaque, P.plaque, d, u, n, ok, sk); if (dk > 0.0005) m.color.lerp(haze, 0.45 * dk); }
  for (const a of actors) { envTriW(a.sprite.material.color, P.actor, P.actor, P.actor, d, u, n, ok, sk); if (dk > 0.0005) a.sprite.material.color.lerp(haze, 0.45 * dk); }

  // 窗面: 入夜亮暖灯
  bakedMats.glow.emissiveIntensity = P.glow[0] * d + P.glow[1] * u + P.glow[2] * n;
  // 0.2.30 秋千灯笼: 跟镇上的窗面一起入夜亮 (同一个材质里的 emissiveMap, 不多花 draw call)
  if (swingLanternMat) swingLanternMat.emissiveIntensity = bakedMats.glow.emissiveIntensity * 1.4;

  // 天体: 太阳 (白天 / 黄昏; 阴雨雪天被云挡住, 多云略淡, 晨曦藏在雾里 ×(1-dk)) / 月亮 (夜里) / 星星 (夜里才出来)
  if (R.sunSprite) {
    const vis = d + u * 0.9;
    R.sunSprite.material.opacity = Math.min(1, vis) * (1 - 0.9 * ok) * (1 - 0.8 * sk) * (1 - 0.3 * cl) * (1 - dk);
    R.sunSprite.visible = R.sunSprite.material.opacity > 0.02;
  }
  if (R.moonSprite) {
    const vis = n + u * 0.35;
    R.moonSprite.material.opacity = Math.min(1, vis) * (1 - 0.85 * ok) * (1 - 0.6 * sk) * (1 - dk);
    R.moonSprite.visible = R.moonSprite.material.opacity > 0.02;
  }
  if (R.stars) {
    R.stars.material.opacity = (n * (1 - 0.85 * ok) * (1 - 0.62 * sk) + u * 0.12) * (1 - dk);
    R.stars.visible = R.stars.material.opacity > 0.02;
  }

  // 雨 / 雪 粒子开关 (晴天两边都 visible=false → 一个 draw call 都不花)
  if (R.rain) { R.rain.pts.visible = rk > 0.01; R.rain.pts.material.opacity = 0.5 * rk; }
  if (R.snow) { R.snow.pts.visible = sk > 0.01; R.snow.pts.material.opacity = 0.95 * sk; }
  // (0.2.44: 游乐场的夜间灯光不在这里 —— cloudtop 设施的灯泡靠 frame() 里 park.update(elapsed, dt, env.dayK, viewHeight) 按 dayK 驱动)
}

/** 目标天气 → 四路目标权重 (0.2.42): 阴/雨/雪 都是「阴云盖住太阳」(over=1), 多云 / 雨 / 雪 各自再叠自己的 */
function envWeatherWeights(w) {
  return {
    over: (w === 'overcast' || w === 'rain' || w === 'snow') ? 1 : 0,
    cloudy: w === 'cloudy' ? 1 : 0,
    rain: w === 'rain' ? 1 : 0,
    snow: w === 'snow' ? 1 : 0,
  };
}

/** 0.2.42: 权重缓动一步 (离目标 < 0.0015 就直接吸到目标, 免得永远差一点) */
function envEaseTo(cur, target, k) {
  const v = cur + (target - cur) * k;
  return Math.abs(v - target) < 0.0015 ? target : v;
}

function envSnap() {
  const t = envWeatherWeights(env.targetWeather);
  env.dayK = env.targetDay;
  env.dawnK = env.targetDawn;
  env.overK = t.over; env.cloudyK = t.cloudy; env.rainK = t.rain; env.snowK = t.snow;
  env.coverK = env.snowK;
  env.weather = env.targetWeather;
  env.sig = '';
  envPlaceSky();
  envApply();
}

function envUpdate(dt) {
  const now = performance.now();
  if (env.lastCheck < 0 || now - env.lastCheck > 5000) { env.lastCheck = now; envRead(); }
  const k = 1 - Math.exp(-dt * 0.42);       // 雨 / 雪 / 阴晴 / 晨曦 / 昼夜过渡大约 5~9 秒走完
  const t = envWeatherWeights(env.targetWeather);
  env.dayK = envEaseTo(env.dayK, env.targetDay, k);
  env.dawnK = envEaseTo(env.dawnK, env.targetDawn, k);
  env.overK = envEaseTo(env.overK, t.over, k);
  env.cloudyK = envEaseTo(env.cloudyK, t.cloudy, k);
  env.rainK = envEaseTo(env.rainK, t.rain, k);
  env.snowK = envEaseTo(env.snowK, t.snow, k);
  // 地面积雪: 下着雪时慢慢铺 (约 25 秒铺到 9 成), 雪停后化得更慢 (约 70 秒) —— 不会雪一停地立刻就绿回来
  env.coverK += (t.snow - env.coverK) * (1 - Math.exp(-dt * (t.snow > env.coverK ? 0.14 : 0.05)));
  if (Math.abs(env.coverK - t.snow) < 0.0015) env.coverK = t.snow;
  // 当前「看起来」是什么天气 (探针 / __town.env().weather 看这个)
  env.weather = env.rainK > 0.5 ? 'rain' : env.snowK > 0.5 ? 'snow'
    : env.overK > 0.5 ? 'overcast' : env.cloudyK > 0.5 ? 'cloudy' : 'sunny';
  envPlaceSky();              // 0.2.25: 太阳 / 月亮按真实小时走东升西落 (世界坐标, 不看镜头)
  envApply();
}

// ---- 天空里的太阳 / 月亮 / 星星 (各 1 个 draw call; 晴天白天只有太阳这 1 个, 夜里是月亮 + 星星)
function envRadialTex(size, stops, streak) {
  const c = document.createElement('canvas');
  const t2 = new THREE.CanvasTexture(c);
  t2.colorSpace = THREE.SRGBColorSpace;
  if (streak) {
    // 0.2.18: 雨丝贴图固定 64×256 高分辨率 —— 之前 16px 宽的贴图里 2~3px 的线被拉大就糊成一指宽的白条;
    //   现在中间一条只有画面宽 ~7% 的细亮线 (64px 里约 4.5px), 两侧几乎没有晕, 上下两头淡出 → 细长雨丝
    const W = 64, H = 256, cx = W / 2, half = W * 0.035;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const gx = g.createLinearGradient(cx - half, 0, cx + half, 0);
    gx.addColorStop(0, 'rgba(214,232,255,0)'); gx.addColorStop(0.5, 'rgba(228,240,255,1)'); gx.addColorStop(1, 'rgba(214,232,255,0)');
    g.fillStyle = gx; g.fillRect(cx - half, 0, half * 2, H);
    const gy = g.createLinearGradient(0, 0, 0, H);
    gy.addColorStop(0, 'rgba(0,0,0,1)'); gy.addColorStop(0.12, 'rgba(0,0,0,0.1)'); gy.addColorStop(0.88, 'rgba(0,0,0,0.1)'); gy.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = gy; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    t2.needsUpdate = true;
    return t2;
  }
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  t2.needsUpdate = true;
  return t2;
}

/** 0.2.18: 经典六角雪花贴图 (128×128) —— 6 根主枝 + 每根两对 60° 分叉 + 中心小六边形;
 *  先画一圈柔光再画清晰的枝 (远处缩成白点, 近处能看出 ❄ 的样子) */
function envSnowflakeTex() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const R = S * 0.44;
  const draw = (lw, blur, alpha) => {
    g.save();
    g.translate(S / 2, S / 2);
    g.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
    g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
    g.shadowColor = 'rgba(222,236,255,' + alpha + ')'; g.shadowBlur = blur;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R); g.stroke();                       // 主枝
      for (const [t, l] of [[0.5, 0.34], [0.76, 0.22]]) {                              // 两对分叉
        const by = -R * t, dx = Math.sin(Math.PI / 3) * R * l, dy = Math.cos(Math.PI / 3) * R * l;
        g.beginPath(); g.moveTo(0, by); g.lineTo(dx, by - dy); g.stroke();
        g.beginPath(); g.moveTo(0, by); g.lineTo(-dx, by - dy); g.stroke();
      }
      g.restore();
    }
    g.beginPath();                                                                     // 中心小六边形
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, x = Math.cos(a) * R * 0.15, y = Math.sin(a) * R * 0.15;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.stroke();
    g.restore();
  };
  draw(8, 9, 0.4);     // 柔光 (像化开一点的雪)
  draw(4.5, 0, 1);     // 清晰的六角雪花
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 0.2.23: 满月贴图 —— 淡黄白圆盘 (0.34 半径处清晰收边) + 几块灰蓝月海 + 冷色光晕; 以前只是一团径向渐变, 像白点不像月亮 */
function envMoonTex() {
  const S = 128, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d'), m = S / 2, rd = m * 0.34;
  const halo = g.createRadialGradient(m, m, 0, m, m, m);
  halo.addColorStop(0, 'rgba(190,212,255,0.30)');
  halo.addColorStop(0.34, 'rgba(170,198,255,0.26)');
  halo.addColorStop(0.44, 'rgba(150,180,255,0.12)');
  halo.addColorStop(0.72, 'rgba(140,170,255,0.035)');
  halo.addColorStop(1, 'rgba(140,170,255,0)');
  g.fillStyle = halo; g.fillRect(0, 0, S, S);
  const disc = g.createRadialGradient(m - rd * 0.28, m - rd * 0.28, rd * 0.12, m, m, rd);
  disc.addColorStop(0, 'rgba(255,253,242,1)');
  disc.addColorStop(0.68, 'rgba(240,244,252,1)');
  disc.addColorStop(1, 'rgba(214,226,246,1)');
  g.beginPath(); g.arc(m, m, rd, 0, Math.PI * 2); g.fillStyle = disc; g.fill();
  g.save(); g.beginPath(); g.arc(m, m, rd, 0, Math.PI * 2); g.clip();
  const seas = [[-0.24, -0.10, 0.36, 0.20], [0.20, 0.14, 0.30, 0.18], [0.04, -0.36, 0.24, 0.16], [-0.16, 0.34, 0.26, 0.15], [0.36, -0.18, 0.16, 0.14], [-0.40, 0.20, 0.16, 0.12]];
  for (const [dx, dy, r, a] of seas) {
    const sx = m + dx * rd, sy = m + dy * rd, sr = r * rd;
    const gg = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
    gg.addColorStop(0, 'rgba(146,166,200,' + a + ')');
    gg.addColorStop(1, 'rgba(146,166,200,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function envMakeSky() {
  const R = env.refs = { sunSprite: null, moonSprite: null, stars: null, rain: null, snow: null };
  const mkSprite = (map, tint, order) => {
    const m = new THREE.SpriteMaterial({
      map, transparent: true, depthWrite: false, fog: false, color: tint,   // 0.2.25: depthTest 默认 true → 会被房子 / 远山 / 云挡住
    });
    const s = new THREE.Sprite(m);
    s.renderOrder = order;
    s.frustumCulled = false;
    return s;
  };
  // 0.2.25: 太阳 / 月亮是【世界坐标里的天体】, 直接挂在 scene 上 (绝不 camera.add)。
  //   用户 2026-12-30: 「别把月亮加到 camera 里, 把它放到 scene 的远景世界坐标上, 让它老老实实呆在天幕上,
  //     别跟着视线瞎转悠」「月亮始终在屏幕上的固定位置…而且太大了, 显得很近, 缩小一点, 再放高一点」。
  //   → 位置由 envPlaceSky() 按【真实小时】算成世界坐标 (半径 260): 太阳 05:30 从东(屏幕右)升起、
  //     正午爬到中天最高 (默认俯角 0.36→0.27, 多给天空留位置)、18:00 从西(屏幕左)落下; 月亮夜里同样东升西落。
  //     只在 envUpdate / envSnap / resize 更新, 绝不在 updateCamera 里跟镜头走:
  //     旋转 / 俯仰镜头时像真天体一样滑过画面、转到背后就看不到;
  //     尺寸 30 / 25 世界单位 (角直径约 6.6° / 5.5°, 以前是 11°+), 显得高而远;
  //     depthTest 默认 true → 会被房子 / 远山 / 云正常遮挡 (以前 camera.add + depthTest:false 才永远浮在最前面)。
  //   绘制顺序: 星星(-6) → 太阳(-5) → 月亮(-4) → 雨雪(5) → 雨丝 / 雪花会盖在太阳前面。
  R.sunSprite = mkSprite(envRadialTex(128, [[0, 'rgba(255,255,246,1)'], [0.18, 'rgba(255,250,214,1)'], [0.30, 'rgba(255,236,164,0.96)'], [0.42, 'rgba(255,224,132,0.42)'], [0.68, 'rgba(255,214,130,0.13)'], [1, 'rgba(255,214,130,0)']], false), 0xffffff, -5);
  R.moonSprite = mkSprite(envMoonTex(), 0xffffff, -4);
  R.sunSprite.scale.setScalar(30);
  R.moonSprite.scale.setScalar(25);
  scene.add(R.sunSprite);
  scene.add(R.moonSprite);
  envPlaceSky();

  // 星星: 220 颗小点撒在上半球 (半径 200 的球壳上) —— 1 个 Points
  const NS = 220;
  const sp = new Float32Array(NS * 3);
  let ss = 987654321;
  const sr = () => (ss = (ss * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = 0; i < NS; i++) {
    const az = sr() * Math.PI * 2, el = 0.08 + sr() * 1.35, rr = 200;
    sp[i * 3] = Math.cos(el) * Math.cos(az) * rr;
    sp[i * 3 + 1] = Math.sin(el) * rr;
    sp[i * 3 + 2] = Math.cos(el) * Math.sin(az) * rr;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  R.stars = new THREE.Points(sg, new THREE.PointsMaterial({
    map: envRadialTex(32, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(230,240,255,0.75)'], [1, 'rgba(200,220,255,0)']], false),
    size: 2.6, sizeAttenuation: true, transparent: true, depthWrite: false, fog: false, opacity: 0, color: 0xffffff,
  }));
  R.stars.renderOrder = -6;
  R.stars.visible = false;
  scene.add(R.stars);
}

/** 0.2.25: 太阳 / 月亮的【世界坐标】日轨 (东升西降, 按真实小时)。
 *  · 默认镜头 (出生点, yaw 0, 距离 11) 俯角 0.36→0.27: 多露出天空, 地平线从离顶 ~10% 降到 ~21%, 正午太阳才能挂在城堡上方。
 *  · envSkyDir(): 把「默认镜头里想要的屏幕位置 (NDC)」反推成世界方向; 再放到半径 260 的远景天幕上 (相机 far 420 内, 星星在 200)。
 *  · 太阳 06:00 东(屏幕右)升 → 12:30 正午最高 → 19:00 西(屏幕左)落; 月亮 19:00 → 次日 06:00 同样东升西落。
 *    横屏目标 NDC: x = 0.58·cos(πt) (右→中→左), y = 0.64 → 0.97 (0.2.42 用户选 B: 早晚贴地平线、正午到画面最上沿);
 *    竖屏 (fov 74) 天空更高: x = 0.50·cos(πt), y = 0.44 → 0.95, 并躲开顶部两个按钮。
 *  · ⚠️ 只在 envUpdate / envSnap / resize 里调用, 绝不在 updateCamera 里按镜头算: 旋转 / 俯仰镜头时它们是固定在世界里的天体。 */
const ENV_SKY_R = 260;
const ENV_SKY_PITCH = 0.27;          // 默认俯角 (跟 camFollow/view 初始值一致)
const ENV_SKY_RISE = 6.0, ENV_SKY_SET = 19.0;   // 0.2.42: 太阳 06:00 升 / 19:00 落; 月亮 19:00 升 / 次日 06:00 落 (跟新时间表走)
function envSkyDir(ndcX, ndcY) {
  const t = Math.tan((camera.fov || 50) * Math.PI / 360);
  const aspect = camera.aspect || 1.5;
  const p = ENV_SKY_PITCH;
  const lx = ndcX * t * aspect, ly = ndcY * t, lz = -1;          // 默认镜头局部方向 (x 右, y 上, -z 前)
  // 默认镜头 (yaw 0) 的世界基: x=(1,0,0), y=(0,cos p,-sin p), z=(0,sin p,cos p)
  return { x: lx, y: ly * Math.cos(p) + lz * Math.sin(p), z: -ly * Math.sin(p) + lz * Math.cos(p) };
}
function envPlaceSky() {
  const R = env.refs;
  if (!R || !R.sunSprite || !R.moonSprite) return;
  const p = ENV_SKY_PITCH;
  const eyeY = 1.4 + Math.sin(p) * 11, eyeZ = 25 + Math.cos(p) * 11;   // 默认镜头位置 (出生点)
  const portrait = camera.fov > 60;
  const xAmp = portrait ? 0.50 : 0.58;
  // 0.2.42 (用户 2027-01-02, 选「B」): 日弧拉高 —— 之前 y 只有 0.76→0.90 (600 高画布上全天只升 42px, 看着太阳一直很低)。
  //   现在: 早晚贴地平线 (yBase 0.76→0.64, 离画面顶 108px / 地平线在 121px), 正午顶到画面最上沿 (yPeak 0.90→0.97, 离顶 9px)。
  //   竖屏 (fov 74, 地平线 NDC 0.367, 可见天空带 0.367~1.0) 按同一比例改: 0.78/0.92 → 0.44/0.95。
  //   月亮跟太阳同一条弧线 (同 yBase / yPeak), 月出月落也跟着变。
  const yBase = portrait ? 0.44 : 0.64, yPeak = portrait ? 0.95 : 0.97;
  const place = (spr, nx, ny) => {
    const d = envSkyDir(nx, ny), len = Math.hypot(d.x, d.y, d.z) || 1;
    const k = ENV_SKY_R / len;
    spr.position.set(d.x * k, eyeY + d.y * k, eyeZ + d.z * k);
  };
  const hour = ((Number.isFinite(env.hour) ? env.hour : 12) % 24 + 24) % 24;
  // 太阳: 06:00 → 19:00; t=0 东(右)低, t≈.5 正午最高 (屏幕中上方), t=1 西(左)低
  const tSun = Math.max(0, Math.min(1, (hour - ENV_SKY_RISE) / (ENV_SKY_SET - ENV_SKY_RISE)));
  // 月亮: 19:00 → 次日 06:00 (11 小时), 同样东升西落
  const tMoon = Math.max(0, Math.min(1, (((hour - ENV_SKY_SET) % 24 + 24) % 24) / (24 - ENV_SKY_SET + ENV_SKY_RISE)));
  place(R.sunSprite, xAmp * Math.cos(Math.PI * tSun), yBase + (yPeak - yBase) * Math.sin(Math.PI * tSun));
  place(R.moonSprite, xAmp * Math.cos(Math.PI * tMoon), yBase + (yPeak - yBase) * Math.sin(Math.PI * tMoon));
  envPlaceSunLight(R.sunSprite.position);   // 0.2.42: 太阳平行光跟着太阳贴图走 (影子落在太阳的反方向)
}

// ---------------------------------------------------------------- 太阳平行光跟太阳走 (0.2.42)
// 【用户 2027-01-02】「影子本来应该在太阳位置相反的方向, 结果现在影子在照得到太阳的方向……
//   我想改成影子方位和太阳位置挂钩, 保持在太阳的相对方向上」
// 【为什么之前是反的】sun 这盏 DirectionalLight 的 position 建好就固定 (22,40,26) 再没动过;
//   每帧在动的只有天上的太阳贴图 (envPlaceSky) → 影子方向整天都一个样, 跟太阳在屏幕哪边没关系。
// 【现在的做法】
//   · 方位: 太阳贴图此刻在世界里的水平方向 (从镇中心 0,0,0 看过去) → 灯就摆在那边。
//     早上太阳在右(东) → 影子偏左; 正午太阳在正前方(北) → 影子朝镜头(南); 傍晚太阳在左(西) → 影子偏右。
//   · 高度角: 固定 ~50° = 原来那盏灯 atan2(40, hypot(22,26)) = 49.6° → 影子长短 / 亮度都不变, 只转方向。
//   · 阴影贴图: 仍然不每帧烘 (渲染循环里 autoUpdate = false)。太阳方位一小时才挪 ~3°, 所以每挪够
//     ENV_SHADOW_REBIKE_RAD (0.6°) 才设一次 needsUpdate (约 10 分钟一次)。影强是 0 的时候 (夜里 / 晨曦 / 阴天)
//     不烘 —— 等影子重新亮起来那一帧 (影强 > 0.02 且方位对不上) 再烘。
const ENV_SUN_LIGHT_DIST = 62;                     // 灯离镇中心多远 (原来 |(22,40,26)| = 52.9; 阴影相机 near 1 / far 130 够用)
const ENV_SUN_LIGHT_ELEV = 50 * Math.PI / 180;     // 高度角 (跟原来 ~49.6° 基本一样 → 影子长度不变)
const ENV_SHADOW_REBIKE_RAD = 0.6 * Math.PI / 180; // 太阳方位挪够 0.6° 才重烘阴影贴图
let envSunLightAz = null;                          // 上次烘阴影时, 灯的太阳方位角 (rad)
let envShadowBakes = 0;                            // 烘过几次阴影贴图 (探针用: 证明确实跟着太阳重烘)
/** 两个角的最短差 (带符号, -π~π) */
function envAngleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
/**
 * 0.2.42: 把太阳平行光摆到太阳方位上 (每帧调用, 很便宜, 只改 position)。
 *   sunPos = 太阳贴图此刻的世界坐标 (envPlaceSky 刚摆好的 R.sunSprite.position)。
 *   sun.target 默认就在 (0,0,0) 不动 → 光从「太阳那边」照向镇中心 → 影子落在太阳的相反方向。
 */
function envPlaceSunLight(sunPos) {
  if (!sunPos) return;
  const az = Math.atan2(sunPos.x, -sunPos.z);            // 0 = 正前方(北 / 镜头对面), + = 往右(东)
  const c = Math.cos(ENV_SUN_LIGHT_ELEV), s = Math.sin(ENV_SUN_LIGHT_ELEV);
  sun.position.set(Math.sin(az) * c * ENV_SUN_LIGHT_DIST, s * ENV_SUN_LIGHT_DIST, -Math.cos(az) * c * ENV_SUN_LIGHT_DIST);
  if (sun.shadow.intensity <= 0.02) return;              // 影子看不见 (夜里 / 晨曦 / 阴天) → 不用烘
  if (envSunLightAz != null && Math.abs(envAngleDiff(az, envSunLightAz)) < ENV_SHADOW_REBIKE_RAD) return;
  envSunLightAz = az;
  envShadowBakes++;
  renderer.shadowMap.needsUpdate = true;                 // 下一帧重烘一次阴影贴图 (autoUpdate 仍是 false)
}

// ---- 雨 / 雪 粒子 (只在雨 / 雪时显示; 局部坐标绕着自己转, 跟着人走)
const ENV_FALL_N = 900, ENV_FALL_R = 26, ENV_FALL_H = 24;     // 0.2.19: 640→900 (雨丝收细后补一点密度)
function envMakeFall(kind) {
  const pos = new Float32Array(ENV_FALL_N * 3);
  const seed = new Float32Array(ENV_FALL_N * 3);       // x0, y0, speed(或相位)
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  let s = kind === 'rain' ? 24681357 : 13579246;
  const fr = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = 0; i < ENV_FALL_N; i++) {
    seed[i * 3] = (fr() * 2 - 1) * ENV_FALL_R;
    seed[i * 3 + 1] = fr() * ENV_FALL_H;
    seed[i * 3 + 2] = fr();
  }
  const mat = kind === 'rain'
    ? new THREE.PointsMaterial({
        map: envRadialTex(16, [], true),
        size: 0.62, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0, color: 0xcfe4ff,
      })
    : new THREE.PointsMaterial({
        map: envSnowflakeTex(),
        size: 0.36, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0, color: 0xffffff,
      });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 5;
  scene.add(pts);
  return { pts, pos, seed, kind, geometry: geo };
}

function envInit() {
  weatherLoadCache();             // 0.2.22: 先用上次缓存的真实天气 (2 小时内有效), 首帧就是当地天气
  envMakeSky();
  env.refs.rain = envMakeFall('rain');
  env.refs.snow = envMakeFall('snow');
  env.lastCheck = -1e9;
  envRead();
  envSnap();
  weatherStart();                 // 0.2.22: 首拉 + 每 10 分钟刷新 (失败自动退回哈希排班)
}

/** 每帧: 雨丝 / 雪花往下落 (只更新正在显示的那种; 晴天这一步直接跳过) */
function envUpdateFall(dt, t) {
  const R = env.refs;
  if (!R) return;
  const cx = owner ? owner.pos.x : 0, cz = owner ? owner.pos.z : 0;
  for (const F of [R.rain, R.snow]) {
    if (!F || !F.pts.visible) continue;
    const isRain = F.kind === 'rain';
    const fall = isRain ? 19 : 1.7, drift = isRain ? 2.2 : 0.55, W = ENV_FALL_R * 2, N = ENV_FALL_N;
    F.pts.position.set(cx, 0, cz);
    const p = F.pos, sd = F.seed;
    for (let i = 0; i < N; i++) {
      const ph = sd[i * 3 + 2];
      let y = sd[i * 3 + 1] - ((t * (0.8 + ph * 0.4) * fall) % ENV_FALL_H);
      if (y < 0) y += ENV_FALL_H;
      let x = sd[i * 3] + (isRain ? t * drift : Math.sin(t * drift + ph * 6.283) * 1.4);
      x = ((x % W) + W * 1.5) % W - ENV_FALL_R;
      let z = sd[i * 3 + 1] * 0.37 + (isRain ? 0 : Math.cos(t * drift * 0.8 + ph * 9.1) * 1.1);
      z = ((z % W) + W * 1.5) % W - ENV_FALL_R;
      p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
    }
    F.geometry.attributes.position.needsUpdate = true;
  }
}

/** 调试 / 探针: 固定小时或天气 (0.2.42: 天气认 sunny / cloudy / overcast / rain / snow); 传 null / 不传 = 恢复自动 */
function envSet(o = {}) {
  // 传空对象 / null / 不传 = 两项都恢复自动; 只传 hour 就只固定小时, 天气恢复自动 (反过来也一样)
  if (!o || typeof o !== 'object') o = {};
  env.hourOverride = (typeof o.hour === 'number' && isFinite(o.hour)) ? ((o.hour % 24) + 24) % 24 : null;
  env.weatherOverride = ENV_WEATHER_KINDS.indexOf(o.weather) >= 0 ? o.weather : null;
  env.lastCheck = -1e9;
  envRead();
  if (o.instant) envSnap();
  return envState();
}

/** 调试 / 验证: 查某一天 (按本地 21:00 起算) 的天气排班 —— plan 是 144 个字符 (. 晴 / c 多云 / o 阴 / r 雨 / n 雪) */
function envPlanAt(ms) {
  const t = typeof ms === 'number' ? ms : Date.now();
  const dayStart = envDayStartOf(t), dayNo = envDayNoOf(dayStart);
  return {
    ymd: envYmdOf(dayStart),
    winter: envIsWinterMs(dayStart),
    spellLeft: envSnowSpellLeft(dayNo, dayStart),
    plan: envPlanForDay(dayNo, dayStart).map((w) => (w === 'rain' ? 'r' : w === 'snow' ? 'n' : w === 'cloudy' ? 'c' : w === 'overcast' ? 'o' : '.')).join(''),
  };
}

function envState() {
  return {
    hour: +env.hour.toFixed(2),
    phase: envPhaseOf(env.hour),          // 0.2.42: 'night' | 'dawn' | 'day' | 'dusk'
    day: +env.dayK.toFixed(3),
    night: env.dayK < 0.5,
    dawn: +env.dawnK.toFixed(2),          // 0.2.42: 晨曦薄雾权重 (0~1)
    weather: env.weather,
    targetWeather: env.targetWeather,
    over: +env.overK.toFixed(2),          // 0.2.42: 阴云权重 (阴/雨/雪 = 1)
    cloudy: +env.cloudyK.toFixed(2),      // 0.2.42: 多云权重
    rain: +env.rainK.toFixed(2),
    snow: +env.snowK.toFixed(2),
    cover: +env.coverK.toFixed(2),
    shadow: +sun.shadow.intensity.toFixed(2),   // 0.2.42: 影子强度 (0 = 没影子)
    sunAz: +(Math.atan2(env.refs && env.refs.sunSprite ? env.refs.sunSprite.position.x : 0,
      -(env.refs && env.refs.sunSprite ? env.refs.sunSprite.position.z : 1)) * 180 / Math.PI).toFixed(1),   // 0.2.42: 太阳贴图方位 (0 = 正前/北, + = 右/东)
    lightPos: sun.position.toArray().map((v) => +v.toFixed(1)),   // 0.2.42: 太阳平行灯的位置 (跟着太阳走)
    shadowBakes: envShadowBakes,              // 0.2.42: 烘过几次阴影贴图 (跟太阳挪方向时才会 +1)
    hourOverride: env.hourOverride,
    weatherOverride: env.weatherOverride,
    weatherSource: env.weatherOverride ? 'override' : (envLiveWeather() ? 'live' : 'schedule'),
    liveWeather: (env.live && envLiveWeather()) ? {
      kind: env.live.kind, label: env.live.label, place: env.live.place, temp: env.live.temp,
      source: env.live.source, at: env.live.at,
    } : null,
    liveError: env.liveError || '',
    sky: '#' + scene.background.getHexString(),
    sunIntensity: +sun.intensity.toFixed(2),
    hemiIntensity: +hemi.intensity.toFixed(2),
    fog: [Math.round(scene.fog.near), Math.round(scene.fog.far)],
  };
}

// ---------------------------------------------------------------- 真实天气同步 (0.2.22)
// 【干什么】问自己部署的天气代理要"当地现在的真实天气":
//   Vercel → /api/weather, Netlify → /.netlify/functions/weather (服务端逻辑在 lib/weather-core.js)。
//   服务端优先用「设置 → MCP → 高德地图」里那把 key 走高德实况 (v3/ip → v3/weather/weatherInfo),
//   没 key / 高德失败就退回免 key 的 Open-Meteo; 前端只认归一后的 sunny / rain / snow。
// 【怎么用】每 10 分钟拉一次, 结果写进 localStorage (断网时旧预报最多顶 2 小时);
//   拿到后 5 秒内 envUpdate 会读新目标, 雨/雪照旧淡入淡出。拉不到、定位失败、返回乱码 → 直接退回 0.2.18 的哈希排班。
//   真实世界的雪不看月份: 只要当地预报在下雪, 镇里就下雪 (积雪层 / 雪停 70 秒化掉那套照旧)。
//   昼夜仍按本地时钟 06:00~18:00 (跟花园小屋同一个钟), 这次不动。
// 【调试】__town.env() 里 weatherSource = 'live' | 'schedule' | 'override'; __town.weather() 看地点/天气/温度/上次时间;
//   __town.weatherRefresh(true) 立刻重拉; __town.setEnv({ weather: 'rain', instant: true }) 仍可强制覆盖;
//   __town.weatherApply({ kind:'snow', label:'中雪', temp:-2, place:'成都' }) 探针注入假预报 (只存内存, 不写缓存)。
const WEATHER_CACHE_KEY = 'mushroomTown.weather.v1';
const WEATHER_MCP_KEY = 'ephone.mcp.servers';
const WEATHER_REFRESH_MS = 10 * 60 * 1000;     // 每 10 分钟刷新一次
const WEATHER_TTL_MS = 2 * 60 * 60 * 1000;     // 断网时旧预报最多用 2 小时, 过期退回哈希排班
const WEATHER_RETRY_MS = 60 * 1000;            // 失败后 online / 回到前台时不急着连抽
const WEATHER_TIMEOUT_MS = 9000;
let weatherTimer = 0, weatherInflight = null, weatherInflightGen = -1, weatherGen = 0, weatherStarted = false;

function weatherEndpoint() {
  let host = '';
  try { host = String(location.hostname || '').toLowerCase(); } catch (e) {}
  if (host.endsWith('.vercel.app') || host === 'vercel.app') return '/api/weather';
  return '/.netlify/functions/weather';
}

// ---- 天气地点选择 (0.2.23): 用户:「我在成都, 按真实天气一辈子看不到雪…这个雪是不是可以伪造一个其他省份的天气?」
//   没选 (自动) → 服务端按请求 IP 定位 (高德 v3/ip → adcode, 或 Vercel geo 头 / ipwho.is);
//   选了城市 → 前端把 adcode + city + lat/lon 一起带上: 高德直接查 adcode, Open-Meteo 直接按经纬度查,
//   两边的 IP 定位都绕过 (开代理被定到国外 / 高德定位不准都不怕)。列表按冬天容易下雪的城市排前面。
const WEATHER_CITY_KEY = 'mushroomTown.weatherCity.v1';
const WEATHER_CITIES = [
  { name: '成都', adcode: '510100', lat: 30.67, lon: 104.07 },
  { name: '北京', adcode: '110000', lat: 39.90, lon: 116.41 },
  { name: '哈尔滨', adcode: '230100', lat: 45.80, lon: 126.53 },
  { name: '长春', adcode: '220100', lat: 43.82, lon: 125.32 },
  { name: '沈阳', adcode: '210100', lat: 41.80, lon: 123.43 },
  { name: '呼和浩特', adcode: '150100', lat: 40.84, lon: 111.75 },
  { name: '乌鲁木齐', adcode: '650100', lat: 43.83, lon: 87.62 },
  { name: '拉萨', adcode: '540100', lat: 29.65, lon: 91.14 },
  { name: '西宁', adcode: '630100', lat: 36.62, lon: 101.78 },
  { name: '兰州', adcode: '620100', lat: 36.06, lon: 103.83 },
  { name: '银川', adcode: '640100', lat: 38.49, lon: 106.23 },
  { name: '太原', adcode: '140100', lat: 37.87, lon: 112.55 },
  { name: '石家庄', adcode: '130100', lat: 38.04, lon: 114.51 },
  { name: '济南', adcode: '370100', lat: 36.65, lon: 117.12 },
  { name: '烟台', adcode: '370600', lat: 37.46, lon: 121.45 },
  { name: '威海', adcode: '371000', lat: 37.51, lon: 122.12 },
  { name: '西安', adcode: '610100', lat: 34.34, lon: 108.94 },
  { name: '郑州', adcode: '410100', lat: 34.75, lon: 113.63 },
  { name: '南京', adcode: '320100', lat: 32.06, lon: 118.80 },
  { name: '上海', adcode: '310100', lat: 31.23, lon: 121.47 },
  { name: '杭州', adcode: '330100', lat: 30.27, lon: 120.15 },
  { name: '武汉', adcode: '420100', lat: 30.59, lon: 114.31 },
  { name: '长沙', adcode: '430100', lat: 28.23, lon: 112.94 },
  { name: '重庆', adcode: '500100', lat: 29.56, lon: 106.55 },
  { name: '贵阳', adcode: '520100', lat: 26.65, lon: 106.63 },
  { name: '昆明', adcode: '530100', lat: 25.04, lon: 102.71 },
  { name: '广州', adcode: '440100', lat: 23.13, lon: 113.26 },
  { name: '深圳', adcode: '440300', lat: 22.54, lon: 114.06 },
  { name: '香港', adcode: '810000', lat: 22.32, lon: 114.17 },
  { name: '台北', adcode: '710000', lat: 25.03, lon: 121.57 },
];
function weatherCityGet() {
  try {
    const o = JSON.parse(localStorage.getItem(WEATHER_CITY_KEY) || 'null');
    if (!o || typeof o !== 'object') return null;
    const name = String(o.name || '').slice(0, 12);
    const lat = Number(o.lat), lon = Number(o.lon);
    if (!name || !isFinite(lat) || !isFinite(lon)) return null;
    return { name, adcode: /^\d{6}$/.test(String(o.adcode || '')) ? String(o.adcode) : '', lat, lon };
  } catch (e) { return null; }
}
function weatherCityQuery() {
  const c = weatherCityGet();
  if (!c) return '';
  const q = [];
  if (c.adcode) q.push('adcode=' + encodeURIComponent(c.adcode));
  q.push('city=' + encodeURIComponent(c.name));
  q.push('lat=' + c.lat.toFixed(2));
  q.push('lon=' + c.lon.toFixed(2));
  return '?' + q.join('&');
}
/** 切天气地点 (city = WEATHER_CITIES 里的一项; null / 不传 = 回到自动定位) */
function weatherCitySet(city) {
  try {
    if (city) localStorage.setItem(WEATHER_CITY_KEY, JSON.stringify({ name: city.name, adcode: city.adcode || '', lat: Number(city.lat), lon: Number(city.lon) }));
    else localStorage.removeItem(WEATHER_CITY_KEY);
  } catch (e) {}
  weatherGen++;                       // 作废还在路上的旧地点请求 (回来了也不认)
  env.live = null; env.liveError = ''; env.liveTryAt = 0;
  try { localStorage.removeItem(WEATHER_CACHE_KEY); } catch (e) {}
  env.lastCheck = -1e9;
  weatherUiRefresh();
  return weatherRefresh(true);
}

/** 高德 key 从「设置 → MCP → 高德地图」的本地配置里取 (token / URL ?key= / 自定义 Authorization 头都认); 取不到返回 '' */
function weatherAmapKey() {
  try {
    const raw = localStorage.getItem(WEATHER_MCP_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.servers) ? parsed.servers : []);
    for (const s of arr) {
      if (!s || !/amap/i.test(String(s.url || '') + ' ' + String(s.name || ''))) continue;
      const cands = [s.token, s.bearerToken, s.apiKey, s.key];
      if (Array.isArray(s.customHeaders)) for (const h of s.customHeaders) if (h && /auth|key|token/i.test(String(h.name || ''))) cands.push(h.value);
      if (s.headers && typeof s.headers === 'object') for (const k of Object.keys(s.headers)) if (/auth|key|token/i.test(k)) cands.push(s.headers[k]);
      const m = /[?&]key=([^&#]+)/.exec(String(s.url || ''));
      if (m) { try { cands.push(decodeURIComponent(m[1])); } catch (e) { cands.push(m[1]); } }
      for (const c of cands) {
        const v = String(c || '').replace(/^Bearer\s+/i, '').trim();
        if (/^[A-Za-z0-9_-]{8,128}$/.test(v)) return v;
      }
    }
  } catch (e) {}
  return '';
}

function weatherNormalize(d) {
  if (!d || typeof d !== 'object') return null;
  const kind = ENV_WEATHER_KINDS.indexOf(d.kind) >= 0 ? d.kind : null;   // 0.2.42: 多认 cloudy / overcast
  if (!kind) return null;
  const num = (v) => (typeof v === 'number' && isFinite(v)) ? Math.round(v) : null;
  return {
    kind,
    code: num(d.code),
    label: typeof d.label === 'string' ? d.label.slice(0, 16) : '',
    place: typeof d.place === 'string' ? d.place.slice(0, 24) : '',
    temp: num(d.temp),
    source: typeof d.source === 'string' ? d.source.slice(0, 16) : '',
    at: Date.now(),
  };
}

function weatherLoadCache() {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    const d = weatherNormalize(o && o.d);
    if (!d) return;
    d.at = Number(o.at) || 0;
    if (Date.now() - d.at <= WEATHER_TTL_MS) env.live = d;
  } catch (e) {}
}
function weatherSaveCache(d) {
  try { localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({ at: d.at, d })); } catch (e) {}
}

/** 真实天气 (2 小时内有效) 对应的 kind; 没有 / 过期 → null (envRead 会退回哈希排班) */
function envLiveWeather() {
  return (env.live && Date.now() - env.live.at <= WEATHER_TTL_MS) ? env.live.kind : null;
}

function weatherAccept(d, persist) {
  env.live = d;
  env.liveError = '';
  if (persist) weatherSaveCache(d);
  env.lastCheck = -1e9;      // 下一次 envUpdate (≤5 秒) 立刻读新目标; 过场照旧淡入淡出
}

function weatherRefresh(force) {
  if (weatherInflight && weatherInflightGen === weatherGen) return weatherInflight;
  const now = Date.now();
  if (!force && now - env.liveTryAt < WEATHER_RETRY_MS) return Promise.resolve(weatherState());
  env.liveTryAt = now;
  const gen = weatherGen;
  const run = (async () => {
    let d = null, err = '';
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), WEATHER_TIMEOUT_MS);
      try {
        const headers = { Accept: 'application/json' };
        const key = weatherAmapKey();
        if (key) headers['X-Amap-Key'] = key;
        const resp = await fetch(weatherEndpoint() + weatherCityQuery(), { cache: 'no-store', headers, signal: ctl.signal });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const j = await resp.json();
        if (j && j.ok === false) throw new Error(String(j.error || 'upstream'));
        d = weatherNormalize(j);
        if (!d) throw new Error('bad payload');
      } finally { clearTimeout(timer); }
    } catch (e) { err = String((e && e.message) || e).slice(0, 80); }
    if (gen !== weatherGen) return weatherState();    // 等的时候已经切了地点 → 丢弃旧结果
    env.liveError = err;
    if (d) weatherAccept(d, true);
    else env.lastCheck = -1e9;   // 失败: 旧预报还在 2 小时内就继续用, 否则立刻回到哈希排班
    return weatherState();
  })();
  weatherInflight = run; weatherInflightGen = gen;
  run.then(() => { if (weatherInflight === run) weatherInflight = null; }, () => { if (weatherInflight === run) weatherInflight = null; });
  return run;
}

function weatherSchedule() {
  if (weatherTimer) clearTimeout(weatherTimer);
  weatherTimer = setTimeout(() => {
    weatherTimer = 0;
    weatherRefresh(false).catch(() => {});
    weatherSchedule();
  }, WEATHER_REFRESH_MS);
}

/** 启动: 缓存已在 envInit 里读过; 这里只排首拉 (等首帧过去, 不抢带宽) + 定时刷新 + 联网/回前台补拉 */
function weatherStart() {
  if (weatherStarted) return;
  weatherStarted = true;
  setTimeout(() => { weatherRefresh(true).catch(() => {}); }, 1800);
  weatherSchedule();
  try {
    window.addEventListener('online', () => { weatherRefresh(false).catch(() => {}); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') weatherRefresh(false).catch(() => {});
    });
  } catch (e) {}
}

function weatherState() {
  const liveOn = envLiveWeather();
  return {
    mode: env.weatherOverride ? 'override' : liveOn ? 'live' : 'schedule',
    kind: env.weatherOverride || liveOn || envWeatherAt(Date.now()),
    live: env.live ? {
      kind: env.live.kind, label: env.live.label, place: env.live.place, temp: env.live.temp,
      source: env.live.source, at: env.live.at, ageSec: Math.max(0, Math.round((Date.now() - env.live.at) / 1000)),
      fresh: !!liveOn,
    } : null,
    lastError: env.liveError || '',
    lastTryAt: env.liveTryAt || 0,
    endpoint: weatherEndpoint(),
    hasAmapKey: !!weatherAmapKey(),
    city: (weatherCityGet() || {}).name || '',
    cities: WEATHER_CITIES.length,
  };
}

/** 探针 / 调试: 直接塞一条真实天气 (只存内存), 用来测雨雪出来后的样子 */
function weatherApply(o) {
  const d = weatherNormalize(o);
  if (!d) return weatherState();
  weatherAccept(d, false);
  envRead();
  if (o && o.instant) envSnap();
  return weatherState();
}

// ---- 右上角天气地点按钮 + 城市面板 (0.2.23)。元素写在 mushroom-town/index.html (#wcity / #wcity-panel), 这里只填内容。
let weatherChipTxt = '';
function weatherUiRefresh() {
  const el = document.getElementById('wcity-txt');
  if (!el) return;
  const st = weatherState();
  const c = weatherCityGet();
  const icon = st.kind === 'rain' ? '🌧' : st.kind === 'snow' ? '❄' : st.kind === 'overcast' ? '☁'
    : st.kind === 'cloudy' ? '⛅' : (st.mode === 'live' ? '☀' : '⛅');
  const where = c ? c.name : ((st.live && st.live.place) || '本地');
  let txt;
  if (st.mode === 'live' && st.live) txt = icon + ' ' + where + ' ' + (st.live.label || '') + (st.live.temp != null ? ' ' + st.live.temp + '°' : '');
  else if (st.mode === 'override') txt = icon + ' ' + where + ' 手动';
  else txt = icon + ' ' + where + ' 排班';
  if (txt !== weatherChipTxt) { weatherChipTxt = txt; el.textContent = txt; }
}
function weatherUiInit() {
  const btn = document.getElementById('wcity'), panel = document.getElementById('wcity-panel');
  if (!btn || !panel || btn.dataset.ready) return;
  btn.dataset.ready = '1';
  const build = () => {
    const cur = weatherCityGet();
    panel.innerHTML = '';
    const tip = document.createElement('div');
    tip.className = 'wt';
    tip.textContent = '按哪里的真实天气来？「自动」跟当前网络所在城市走；想去雪里玩，可以选哈尔滨、长春、乌鲁木齐、拉萨这些。';
    panel.appendChild(tip);
    const grid = document.createElement('div');
    grid.className = 'wg';
    const mk = (label, city, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      const on = city ? !!(cur && cur.name === city.name) : !cur;
      b.className = (cls || '') + (on ? ' on' : '');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        weatherCitySet(city);
        panel.hidden = true;
        toast(city ? '天气地点：' + city.name : '天气地点：自动定位');
      });
      return b;
    };
    grid.appendChild(mk('📍 自动定位（当前网络位置）', null, 'auto'));
    for (const c of WEATHER_CITIES) grid.appendChild(mk(c.name, c));
    panel.appendChild(grid);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (panel.hidden) { build(); panel.hidden = false; } else panel.hidden = true;
  });
  document.addEventListener('pointerdown', (e) => {
    if (panel.hidden) return;
    const t = e.target;
    if (t && (t === btn || btn.contains(t) || panel.contains(t))) return;
    panel.hidden = true;
  });
  weatherUiRefresh();
  setInterval(weatherUiRefresh, 1500);
}

// ---------------------------------------------------------------- 游乐场融合层 (0.2.38 起 / 0.2.44 换成 cloudtop-park)
//
// 0.2.44 (2027-01-02, 用户: 「把原来那个游乐场删了, 只留大门和围墙, 然后把 cloudtop-park 融入蘑菇小镇, 只要他的游乐场,
//   那些引导页, 操作按钮那些不要, 需要我的小人能走得进去, 相机像外面一样跟随我的小人」+「岛就不要了, 直接游乐场落到地上」):
//   · 旧 Lumière 游乐园 (astra1-park.js) 删掉, 只留门头 (四座小尖顶塔 + 绿色灯带拱门 + 「游 乐 园」立体字) 和长城围墙 (都在 buildCastle 里);
//   · 园子里换成 cloudtop-park 的 9 件设施 (cloudtop-park.js: 本地 × 0.8 + (0.6, −51.8), 全部落地 y=0; 范围见上面的 PARK_RECT);
//   · 走进去 / 出来: 起点或终点落进公园矩形时才走「0.5m 网格 A* + segClear 抽稀」(routeVia / navGridPath),
//     别的行走一律返回 [], 镇上原来的贪心直走 + 贴墙滑行一点不动;
//     (0.2.41) 点门头 / 城堡不再 = 「进入游乐园」: passParkGate() 穿门洞走过去 —— 园外点就进园, 园里点就出园;
//   · 巡视: 园里的 9 件设施在 PLACES 里是静态条目 (park:true) → snapshot().places 带出去 → 猫 / 男娃的「去某地」命令就能落到这里。

/** 门外 / 门里 (世界坐标): 园门线 (长城南墙) 世界 z = −27.5, 门洞 x ∈ [−7.2, 1.2] (绿色拱门两柱在 x −8 / +2) */
const PARK_GATE_OUT = new THREE.Vector3(-3, 0, -26.1);     // 围栏外 (门头南侧, 0.2.39 起拱门前后打通能直接穿过去)
const PARK_GATE_IN = new THREE.Vector3(-3, 0, -30.4);      // 围栏里
/** 0.2.41: 园门线 (= 公园南围墙 / 城堡南墙 的世界 z) —— 人以北 / 以南分「还在园里」「已经出门」 */
const PARK_GATE_Z = -27.5;
const PARK_ROUTE_MARGIN = 0.3;     // 线段 (a→b) 离障碍圆至少留 0.3m 净空 (navGridPath 抽稀用)

/**
 * 0.2.38: 线段 a→b 是不是一路通畅 (离所有障碍圆都 ≥ r + 0.3)。
 *   · 两端各缩 0.45m: 人贴着障碍被 pushOut 顶到 r 上时, 起步那一下不该判成「被挡」;
 *   · 最近点落在端点外 (t≤0 / t≥1) 的障碍在身后 / 前方, 不算挡路 (只管真正横在中间的那些);
 *   · 端点本身不能在障碍里。
 */
function segClear(ax, az, bx, bz) {
  const dx0 = bx - ax, dz0 = bz - az;
  const L = Math.hypot(dx0, dz0);
  if (L < 1e-4) return true;
  // 0.2.47: 云岛 / 云梯 —— 线段上的脚底高度要连续 (每 0.2m 采一次, 相邻高差 > 0.3m = 跨过岛沿陡坎 / 从岛顶跳下草地 → 不算通畅)
  if (park && park.groundYWorld) {
    const n = Math.max(1, Math.ceil(L / 0.2));
    let hp = groundYAt(ax, az);
    for (let i = 1; i <= n; i++) {
      const h = groundYAt(ax + (dx0 * i) / n, az + (dz0 * i) / n);
      if (Math.abs(h - hp) > 0.3) return false;
      hp = h;
    }
  }
  const trim = Math.min(0.45, L * 0.3);
  ax += (dx0 / L) * trim; az += (dz0 / L) * trim;
  bx -= (dx0 / L) * trim; bz -= (dz0 / L) * trim;
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  for (const o of obstacles) {
    const t = L2 > 0 ? ((o.x - ax) * dx + (o.z - az) * dz) / L2 : 0;
    if (t > 0 && t < 1) {
      const px = ax + dx * t - o.x, pz = az + dz * t - o.z;
      const rr = o.r + PARK_ROUTE_MARGIN;
      if (px * px + pz * pz < rr * rr) return false;
    } else {
      const ex = (t <= 0 ? ax : bx) - o.x, ez = (t <= 0 ? az : bz) - o.z;
      if (ex * ex + ez * ez < o.r * o.r) return false;     // 端点在障碍里
    }
  }
  return true;
}

// ---------------------------------------------------------------- 园内寻路: 0.5m 网格 A* (0.2.41)
//
// 用户 2027-01-01: 「既然你都修到这里来, 那就把走路一起修一下…从外面走进游乐场, 不管点任何地点,
//   小人都会先大老远回一趟正门口的位置再去, 出就更出不去了」
//   · 病根 ①: 0.2.39 的 PARK_ARCH_FRONT(0,-8.7) / PARK_ARCH_BACK(0,-24.3) 是【旧门头】的路点 ——
//     门头 0.2.41 已经挪到园门线上, 这两个点只剩「先绕到旧门口再折回来」;
//   · 病根 ②: 0.2.38 的 19 点路点图太稀 (只有 62/171 条边通), 门口直连不到旋转木马 / 过山车 / 摩天轮 →
//     去哪都得沿「入口里 → 广场北 → 西主路 …」一格一格挪, 实测门口→旋转木马 45.6m (直线约 22m);
//   · 修法: 公园矩形内铺 0.5m 网格 (障碍圆现栅格化: 离障碍 < r+0.26 的格子堵), 八方向 A* + segClear 抽稀 →
//     路线跟着真实障碍现算, 设施 / 障碍一挪自动跟着变, 不用再手挑路点。
const NAV_CELL = 0.5;
const NAV_MARGIN = 0.26;           // 格子中心离障碍圆心 ≥ r + 0.26 才算可走 (人贴障碍时被顶在 r 上, 留一点余量)
const NAV_STEP = 0.6;              // 0.2.47: 相邻两格的最大高差 (云梯坡道每 0.5m 格 ≈ 0.2~0.4m; 岛沿陡坎 ≥ 0.5m → 不连通)
let navGrid = null, navGridKey = -1;

/** 0.2.41: 懒建 / 复用网格 (障碍只增不变 → 用 obstacles.length 当缓存钥匙) */
function navGetGrid() {
  if (navGrid && navGridKey === obstacles.length) return navGrid;
  const nx = Math.ceil((PARK_RECT.x1 - PARK_RECT.x0) / NAV_CELL);
  const nz = Math.ceil((PARK_RECT.z1 - PARK_RECT.z0) / NAV_CELL);
  const free = new Uint8Array(nx * nz);
  const h = new Float32Array(nx * nz);          // 0.2.47: 每格的脚底高度 (云岛顶面 / 云梯坡道 / 草地 0)
  for (let iz = 0; iz < nz; iz++) {
    const z = PARK_RECT.z0 + (iz + 0.5) * NAV_CELL;
    for (let ix = 0; ix < nx; ix++) {
      const x = PARK_RECT.x0 + (ix + 0.5) * NAV_CELL;
      let ok = 1;
      for (const o of obstacles) {
        const dx = x - o.x, dz = z - o.z, r = o.r + NAV_MARGIN;
        if (dx * dx + dz * dz < r * r) { ok = 0; break; }
      }
      free[iz * nx + ix] = ok;
      if (ok) h[iz * nx + ix] = groundYAt(x, z);
    }
  }
  navGrid = { nx, nz, free, h };
  navGridKey = obstacles.length;
  return navGrid;
}

/** 0.2.41: 世界点 (x,z) 落在哪一格; 那一格堵着 / 出界 → 一圈一圈往外找最近的可走格 (最多 4 圈 = 2m), 找不到 → -1 */
function navCellNear(g, x, z) {
  const { nx, nz, free } = g;
  const cx = Math.floor((x - PARK_RECT.x0) / NAV_CELL), cz = Math.floor((z - PARK_RECT.z0) / NAV_CELL);
  const ok = (ix, iz) => ix >= 0 && ix < nx && iz >= 0 && iz < nz && free[iz * nx + ix] === 1;
  if (ok(cx, cz)) return cz * nx + cx;
  for (let r = 1; r <= 4; r++) {
    let best = -1, bd = Infinity;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (!ok(cx + dx, cz + dz)) continue;
        const px = PARK_RECT.x0 + (cx + dx + 0.5) * NAV_CELL, pz = PARK_RECT.z0 + (cz + dz + 0.5) * NAV_CELL;
        const d = Math.hypot(px - x, pz - z);
        if (d < bd) { bd = d; best = (cz + dz) * nx + (cx + dx); }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/**
 * 0.2.41: 网格 A* —— from → to (世界 x,z) 在园里的步行路线, 返回 THREE.Vector3 数组 (不含 from; 末项 = to 本身)。
 *   · 八方向, 斜走要求两侧正交格都可走 (不切墙角); 启发 = 八方向距离 (octile);
 *   · 路径点 = 格子中心, 首尾换成真实 from / to, 再用 segClear 抽稀 (只留拐点);
 *   · 起 / 终点不在可走格 (贴着障碍 / 在园外) → 就近找格; 找不到路 → null (调用方兜底)。
 */
function navGridPath(fromX, fromZ, toX, toZ) {
  if (Math.hypot(toX - fromX, toZ - fromZ) < 0.05) return [];
  const g = navGetGrid();
  const { nx, nz, free, h } = g;
  const s = navCellNear(g, fromX, fromZ), goal = navCellNear(g, toX, toZ);
  if (s < 0 || goal < 0) return null;
  const N = nx * nz;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      const t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m;
      }
    }
    return top;
  };
  const gx = goal % nx, gz = (goal / nx) | 0;
  const hOf = (i) => {
    const ix = i % nx, iz = (i / nx) | 0;
    const dx = Math.abs(ix - gx), dz = Math.abs(iz - gz);
    return dx > dz ? dx - dz + dz * 1.4142 : dz - dx + dx * 1.4142;
  };
  gScore[s] = 0;
  push(hOf(s), s);
  let found = false;
  while (heap.length) {
    const [, u] = pop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === goal) { found = true; break; }
    const ux = u % nx, uz = (u / nx) | 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const vx = ux + dx, vz = uz + dz;
        if (vx < 0 || vx >= nx || vz < 0 || vz >= nz) continue;
        const v = vz * nx + vx;
        if (!free[v] || closed[v]) continue;
        if (Math.abs(h[v] - h[u]) > NAV_STEP) continue;   // 0.2.47: 岛沿陡坎过不去 (只能走云梯坡道, 每格 0.2~0.4m)
        if (dx && dz && (!free[uz * nx + (ux + dx)] || !free[(uz + dz) * nx + ux])) continue;
        const ng = gScore[u] + (dx && dz ? 1.41421356 : 1);
        if (ng < gScore[v]) { gScore[v] = ng; came[v] = u; push(ng + hOf(v), v); }
      }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let c = goal; c >= 0; c = came[c]) cells.unshift(c);
  // 格子中心 → 世界点; 首尾换成真实起终点 (起终点可能在格边 / 贴近障碍)
  const pts = cells.map((c) => [PARK_RECT.x0 + ((c % nx) + 0.5) * NAV_CELL, PARK_RECT.z0 + (((c / nx) | 0) + 0.5) * NAV_CELL]);
  pts[0] = [fromX, fromZ];
  pts[pts.length - 1] = [toX, toZ];
  // 抽稀: 从当前点能直走到后面最远那个点 (segClear) → 中间全扔, 只留拐点
  const keep = [pts[0]];
  let i0 = 0;
  while (i0 < pts.length - 1) {
    if (segClear(pts[i0][0], pts[i0][1], pts[pts.length - 1][0], pts[pts.length - 1][1])) {
      keep.push(pts[pts.length - 1]);
      break;
    }
    let j = pts.length - 1;
    while (j > i0 && !segClear(pts[i0][0], pts[i0][1], pts[j][0], pts[j][1])) j--;
    if (j <= i0) j = i0 + 1;
    keep.push(pts[j]);
    i0 = j;
  }
  const out = [];
  for (let i = 1; i < keep.length; i++) out.push(new THREE.Vector3(keep[i][0], 0, keep[i][1]));
  return out;
}

/**
 * 0.2.41: 游乐园寻路 (重写, 替换 0.2.38 的 19 点路点图) —— 起点或终点在公园矩形里时, 在 0.5m 网格上跑 A*,
 *   返回途经路点数组 (调用方把它塞给 actor.via, stepActor 依次走过去)。
 *   · 起点和终点都不在公园 → [] (镇上照旧贪心直走 + 贴墙滑行, 一点不变);
 *   · 从镇上来: 第一站固定是 PARK_GATE_OUT (园门外, 镇上的路贪心直走), 再从门外按 A* 进园;
 *   · 出园: 按 A* 一直走到 PARK_GATE_OUT (园门外), 之后 stepActor 直接奔镇上的 target;
 *   · A* 算不出路: 起点在园里 → [] (退回贪心), 从镇上来 → [GATE_OUT, GATE_IN] (至少先到门口)。
 */
// 0.2.49: 多拼一段「棉花糖小屋」(cotton.via: 门厅 / 门洞 / 过道 / 外圈环绕; 世界路点, 不含终点):
//   · 起点在公园 → 公园段 (A* 到 PARK_GATE_OUT) 先走, 再接小屋段 (从门口到门厅 / 目标);
//   · 其余情况小屋段先走 (从门厅出来 → 门洞 → 门外 / 绕到背面), 要去公园再接 GATE_OUT + A*;
//   · 小屋 (z −11.8..0) 跟公园矩形 (z < −25.2) 不重叠, 两段互不干扰; 都不沾 → 小屋段也不给点 ([] → 镇上照旧贪心直走)。
function routeVia(from, to) {
  const out = [];
  const fromPark = inParkRect(from.x, from.z), toPark = inParkRect(to.x, to.z);
  const parkPts = [];
  if (fromPark || toPark) {
    let ax = from.x, az = from.z, tx = to.x, tz = to.z;
    if (!fromPark) {
      // 从镇上来: 先到园门外, 再从门外进园
      parkPts.push(PARK_GATE_OUT.clone());
      ax = PARK_GATE_OUT.x; az = PARK_GATE_OUT.z;
    }
    if (!toPark) {
      // 出园去镇上: 先按 A* 走到园门外, 之后直走奔 target
      tx = PARK_GATE_OUT.x; tz = PARK_GATE_OUT.z;
    }
    const path = navGridPath(ax, az, tx, tz);
    if (path) for (const p of path) parkPts.push(p);
    else if (!fromPark) parkPts.push(PARK_GATE_IN.clone());    // A* 算不出: 至少先到门口 (GATE_OUT 上面已 push)
  }
  const cottonPts = cotton ? cotton.via(from.x, from.z, to.x, to.z) : [];
  // 0.2.50: 草莓餐厅段 (本地 0.12m 网格 A* × 两层; 进门 / 上楼 / 下楼都在这段里; from/to 的 y 决定在哪一层: >2.9 本地米 = 二楼)
  const cafePts = cafe ? cafe.via(from.x, from.z, to.x, to.z, from.y || 0, to.y || 0) : [];
  if (fromPark) {
    for (const p of parkPts) out.push(p);
    for (const p of cottonPts) out.push(p);
    for (const p of cafePts) out.push(p);
  } else {
    for (const p of cottonPts) out.push(p);
    for (const p of cafePts) out.push(p);
    for (const p of parkPts) out.push(p);
  }
  // via 队列里不放最终 target 本身 (到了它再直奔 target 就行)
  while (out.length && Math.hypot(out[out.length - 1].x - to.x, out[out.length - 1].z - to.z) < 0.05) out.pop();
  return out;
}

// ---- cloudtop-park 游乐场 (0.2.44) ----
//   · 旧 Lumière 游乐园 (astra1-park.js) 的「乘坐」那一套 (ridePick 代理网格 / 上下车 / 座位跟随) 全删了:
//     现在设施只是园景 + 自转动画 (cloudtop 原版的乘坐 UI / 第一人称相机都不要 —— 用户: 「只要他的游乐场, 那些引导页, 操作按钮那些不要」);
//   · 园里的 9 件设施在 PLACES 里是静态条目 (park:true): snapshot().places 带出去 → 猫 / 男娃「去某设施」就走到它的
//     approach 落点 (障碍圈外的站位), 路线仍由上面的 0.5m 网格 A* (routeVia) 算。

/** 0.2.44: 把 cloudtop-park 游乐场建出来挂进小镇 (start() 里 buildHomeYard() / buildHomeSwing() / buildBalconyRoses() 之后、envInit() 之前调一次) */
function buildPark() {
  park = buildCloudtopPark(scene);   // 0.2.46: 传 scene —— 云朵 / 烟花直接挂 scene (世界坐标, 不跟着 root 缩放)
  scene.add(park.root);              // root 自己带位置 / 缩放 (CLOUDTOP_LAYOUT: 本地 × 0.8 + (0.6, −51.8), y=0 落地)
  // 0.2.46: 花丛的隐形点击球 (garden.js 的 flowerTargets, 跟着 root 缩放) 并进 clickables → 点花丛放飞蝴蝶
  // 0.2.47: 整抬的原版 garden.js 给点击球只起了名「花」, 没挂 userData.flower (0.2.46 旧版 garden.js 是自己写的、挂了) →
  //   这里补上, 否则 pickAt 的「最近命中是花丛」分支永远进不去 (点花丛会被当成点地面走过去)
  for (const m of park.flowerTargets) { m.userData.flower = true; clickables.push(m); }
  // 0.2.46: 云顶城堡的点击代理盒 (park:true 的设施没有 buildPlace 的圆柱热区) → 点城堡放烟花 + 走过去
  for (const m of park.pickables || []) clickables.push(m);
  // 障碍圆 (已经是世界坐标) 并进小镇的 obstacles → 走路的 pushOutOfObstacles / 寻路 segClear / nav 网格共用同一份
  for (const o of park.obstacles) obstacles.push({ x: o.x, z: o.z, r: o.r });
  // 0.2.41: 游乐场的落点挪到园里入口内侧 (绿色拱门背后), 不锁近景; zoneR 归 0 —— 点门前那片草地不再算「点中游乐场」
  //   (现在点地面就是走到那儿); 点门头 / 城堡走 passParkGate() 穿门洞 (园外→园里 / 园里→园外)。
  const pg = places.find((p) => p.id === 'playground');
  if (pg) { pg.park = true; pg.approach.set(-3, 0, -32.2); pg.look = null; pg.zoneR = 0; }
}

// ---------------------------------------------------------------- 启动

const clock = new THREE.Clock();
let running = false;
let elapsed = 0;
let frameCount = 0;

/**
 * 「被别的沙盒盖住就停渲染」(2026-12-28, 用户: 「从蘑菇镇点门跳到占卜屋/旅行社之后,
 *   会停掉蘑菇屋吗? 不然手机遭不住, 返回再渲染」)。
 *
 * 为什么需要: 小镇是 iframe, 占卜屋 / 旅行社沙盒是【再盖一层】全屏 iframe ——
 *   沙盒盖上来以后小镇还在跑 rAF + 每帧 22 万面, 手机等于两个场景一起烧。
 *   (底下那个 2D 小屋早就在宿主侧睡掉了, 剩下这个 3D 小镇是最后一个还在转的。)
 *
 * 怎么判断"我被盖住了": 跟宿主同源 → 能读 `window.frameElement` (我自己那个 iframe)
 *   和 `parent.document.elementFromPoint(屏幕中心)`。
 *   · 中心点命中的还是我自己那个 iframe → 我在最上层, 照常渲染
 *   · 命中的是【别的 iframe】(沙盒) → 被盖住了, 停
 *   · 命中的是我自己的 DOM (canvas / 输入条) → 我在最上层
 *   · 单独打开 (没有父页面) / 跨域读不到 → 当作在最上层 (绝不误停)
 *   ⚠️ 轮询 500ms 就够 (用户从沙盒点返回, 半秒内画面恢复, 感知不到延迟),
 *      而且【不能只在 frame() 里查】—— 停了之后就没有帧了, 得靠定时器才能醒来。
 */
let suspended = false;

/**
 * 2026-12-29: 宿主是不是把小镇【收起来】了 (用户离开了, 但场景要留着给 AI 用)。
 *
 *   ⚠️ 跟 coveredByOtherFrame() 那套「被沙盒盖住就停」是两回事:
 *     · 被沙盒盖住 → 【临时】挡住, 用户马上回来 → 停掉省电, 回来再 resume
 *     · 被宿主收起来 → 用户【主动】离开了, AI 还得在镇上继续生活 → 【不能停】
 *   以前这两件事在小镇刚上线时是同一件事 (收起来 = 销毁),
 *   现在分开了, 必须有个标志区分。
 */
let hostHidden = false;

function coveredByOtherFrame() {
  try {
    const parentWin = window.parent;
    if (!parentWin || parentWin === window) return false;      // 单独打开 (探针直开 / 新标签)
    const me = window.frameElement;
    if (!me) return false;                                     // 拿不到自己 → 不当被盖住
    const doc = parentWin.document;
    const el = doc.elementFromPoint(
      Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2));
    if (!el) return false;
    if (el.tagName !== 'IFRAME') return false;                  // 命中的是我自己的 DOM → 我在最上层
    return el !== me;                                          // 命中别的 iframe → 被盖住了
  } catch (e) {
    return false;                                              // 跨域 / 读不到 → 照常渲染
  }
}

/** 停掉渲染循环 (画面冻结在最后一帧, 状态都还在) */
function suspend() {
  if (suspended || !running) return false;
  suspended = true;
  running = false;                    // frame() 下一帧就停, 不再排 rAF
  return true;
}

/** 恢复渲染 (用户从沙盒返回) */
function resume() {
  if (!suspended) return false;
  suspended = false;
  running = true;
  clock.start();                      // 重置 delta —— 不然醒来第一帧 delta = 睡了多久那么大
  requestAnimationFrame(frame);
  return true;
}

// 500ms 一次看一眼「我是不是被盖住了」。停着的时候也照查 (要靠它醒来)。
// ⚠️ 2026-12-29: 被【宿主收起来】的时候不能停 —— 那个状态下 AI 还要在镇上继续生活。
setInterval(() => {
  if (hostHidden) {
    // 收起来了 → 保持渲染 (AI 还要走)。但如果中途又被别的沙盒盖住呢?
    //   占卜屋/旅行社只在【用户面前的小镇】开着, 收起来时用户看不到它们,
    //   所以这里直接保持运行即可。
    if (suspended) resume();
    return;
  }
  if (coveredByOtherFrame()) suspend();
  else resume();
}, 500);

function frame() {
  if (!running) return;
  frameCount++;
  // ⚠️ dt 上限放到 0.2: 之前卡 0.05, 慢机器 (软件渲染/老手机) 上小人直接变慢动作。
  const dt = Math.min(0.2, clock.getDelta());
  elapsed += dt;
  for (const a of actors) stepActor(a, dt);
  for (const a of actors) animateActor(a, dt);
  updateFlow(dt, elapsed);
  // 0.2.18: 昼夜 + 天气 (收起来只跑逻辑时跳过 —— 看不到, 省 CPU; 摆回用户面前第一帧再追上)
  if (!hostHidden) { envUpdate(dt); envUpdateFall(dt, elapsed); }
  // 0.2.44: cloudtop 游乐场动画 + 夜间灯光 (9 件设施自转 / 游船 / 灯泡光晕; 跟小镇同一个 elapsed / dayK; viewHeight = 画布物理像素高)
  // 0.2.46: 多传 camera —— 花丛 LOD 按相机位置切近/远两档, 点城堡的烟花按相机视线方向打
  if (park) park.update(elapsed, dt, env.dayK, renderer.domElement.height, camera);
  // 0.2.49: 棉花糖小屋 (蝴蝶 / 门扇 / 灯 / 昼夜) + 透视: 场上谁在屋里 → 墙体渐隐; 有人靠近门 → 门扇自动开
  if (cotton) {
    let fade = 0, open = false;
    for (const a of actors) {
      // 0.2.49: owner 在宿主里默认 present=false 也照样在镇上走 → 不能因为它不 present 就不渐隐; 只有 AI / 宠物看 present
      if (!a.present && a.role !== 'owner') continue;
      if (cotton.insideLevel(a.pos.x, a.pos.z) > fade) fade = 1;
      if (cotton.nearDoor(a.pos.x, a.pos.z)) open = true;
    }
    cotton.update(elapsed, 1 - env.dayK, 1, fade, open);
  }
  // 0.2.50: 草莓餐厅 (门 / 灯 / 渐隐): 一楼有人 → 隐外墙 + 二楼整层 (看得到一楼室内); 二楼有人 → 只隐外墙 (俯看二楼); 有人靠近店门 → 弧顶玻璃门自动推开
  if (cafe) {
    let fade = 0, upper = 0, open = false;
    for (const a of actors) {
      // ⚠️ owner 在宿主里默认 present=false 也照样在镇上走 (跟 cotton 同一坑) → 不能因为它不 present 就不渐隐; 只有 AI / 宠物看 present
      if (!a.present && a.role !== 'owner') continue;
      const lv = cafe.level(a.pos.x, a.pos.z, a.pos.y);
      if (lv > 0) fade = 1;
      if (lv === 1) upper = 1;
      if (cafe.nearDoor(a.pos.x, a.pos.z)) open = true;
    }
    cafe.update(elapsed, 1 - env.dayK, 1, fade, open, upper);
  }
  updateCamera(dt);
  updateBubbles();
  updatePetZone();
  // 🔴 2026-12-29: 被宿主【收起来】的时候 → 只跑逻辑, 不渲染。
  //
  //   用户:「改成小镇藏着的时候只跑逻辑不渲染, 这能做的话就做吧」
  //
  //   【为什么】3D 渲染是耗电大户 —— 手机上 GPU 一直转 = 一直发热、一直掉电。
  //   而「他在镇上生活」真正需要的只是逻辑 (走路/巡逻/位置变化)。
  //   → 收起来的时候跳过 renderer.render: GPU 一帧都不画, CPU 只跑逻辑。
  //   → 用户走回镇上 (mushroom:hostShown) 后下一帧就恢复渲染, 画面直接是最新状态。
  //
  //   ⚠️ 绝对不能停整个循环 (2026-12-28 踩过): 停了 AI 就冻在原地不动了。
  //      这里只跳【画】, 逻辑一步不少 —— 探针 F1/F2 就是盯这条的。
  //   ⚠️ 抓图那条路 (captureFrame) 仍然照常渲染 —— 那是用户/AI 明确要一张图。
  if (!hostHidden) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

async function start() {
  resize();
  initPropTemplates();
  buildGround();
  buildRoads();
  // 0.2.50: 草莓餐厅的量化模型 (7.72MB) 先拉下来 —— buildPlace 是同步的; 拉不到就跳过这间店 (别留看不见的碰撞), 其余照常
  try { cafeData = await loadStrawberryCafeData(); }
  catch (err) { console.warn('[蘑菇小镇] 草莓餐厅模型加载失败, 这间店先不建', err); cafeData = null; }
  for (const p of PLACES) {
    // 0.2.38: 游乐园里的设施 (park:true) 不是房子: 只登记成一个「地方」(AI 巡视 / 寻路的落点), 不建房
    if (p.park) { places.push({ ...p, approach: new THREE.Vector3(p.ax, 0, p.az), look: null, zoneR: 0 }); continue; }
    const built = buildPlace(p);
    if (!built) continue;                       // 0.2.50: 模型没拉下来的草莓餐厅不登记 (别的房子照常返回 {approach, look, zoneR})
    places.push({ ...p, approach: built.approach, look: built.look, zoneR: built.zoneR });
  }
  buildFountain();
  buildProps();
  bakeAll();
  buildHomeYard();                // 0.2.46: 蜂蜜小屋留下的餐桌 + 6 把椅子 + 炭烤炉 (bakeAll 之后挂 scene, 3 个 draw call + 障碍圆; 在 shadowMap.needsUpdate 之前一起烘进阴影图)
  buildHomeSwing();               // 0.2.30: 院落花球秋千 (独立 3 个 draw call, 不进烘焙; 必须在 envInit 之前, 灯笼要跟着入夜亮) —— 0.2.46 回到房侧面 z=28.8
  buildBalconyRoses();            // 0.2.40: 二楼阳台月季花球 (独立 1 个 draw call, 不进烘焙; 必须在 bakeAll 之后拿 homePlaceXf; 0.2.46 跟着 HOME.scale 放大)
  buildPark();                    // 0.2.44: cloudtop-park 游乐场 (9 件设施落地) 融进小镇北边长城围墙里 (障碍也在这里并进 obstacles)
  envInit();                      // 0.2.18: 昼夜 + 天气 —— 先摆到"现在"该有的样子 (跟花园小屋同一个钟)
  weatherUiInit();                // 0.2.23: 右上角「天气地点」按钮 + 城市面板 (成都看不到雪 → 手动选雪城)

  await loadCharacters();
  env.sig = ''; envApply();       // 人物 sprite 不吃灯光, 也要跟着入夜压暗
  buildPetZone();                 // 点猫 = 跟它说话 (2026-12-28)
  for (const a of actors) animateActor(a, 0);
  updateCamera(0.016);
  updateFlow(0.016, 0);
  // 2026-12-28 降负 ②: 阴影只烘一次 —— 投影者全是静态的 (房子/城堡/喷泉/花草,
  //   角色是 Sprite 不投影; 喷泉流动只改贴图偏移, 不动几何) → 以前 shadowMap.autoUpdate
  //   默认 true, 每帧白跑一趟 ~22 万面的深度图。这里关掉自动 + needsUpdate 一次:
  //   下一帧 render 时烘一遍 (three 烘完自己把 needsUpdate 置回 false), 之后一帧都不重算。
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  running = true;
  suspended = false;
  clock.start();
  requestAnimationFrame(frame);
  loadingEl.classList.add('done');
  postHost({ type: 'mushroom:ready', version: VERSION });
}

// 探针用 (自测脚本靠它读状态 / 触发点击)
window.__town = {
  version: VERSION,
  scene, camera, renderer, actors, places, obstacles, petSpots, flow,
  /** 2026-12-29: 探针/调试用 —— 猫的点击热点 (跟着猫走, 要能看到它在不在这) */
  get petZone() { return petZone; },
  /** 0.2.46: 新家院子 —— 蜂蜜小屋留下的餐桌 / 炭烤炉 (组) + 位置 / 障碍 / 三角数信息 (探针用); 彩色石板路在烘好的布景里 (名字 homeYardSlabs) */
  get yard() { return homeYardGroup; },
  get yardInfo() { return homeYardInfo; },
  get homeXf() { return homePlaceXf; },
  walkTo, goPlace, toast, showBubble,
  /** 0.2.44: 游乐场 (cloudtop-park) —— 模块实例 (root / rides / obstacles / bounds / update) / 园内寻路 / 园区矩形 (探针用; 也方便调) */
  get park() { return park; },
  /** 0.2.49: 棉花糖小屋模块实例 (root / land / cottage / garden / allowedWorld / slide / clamp / groundY / via / zone / fade …) */
  get cotton() { return cotton; },
  /** 0.2.50: 草莓餐厅模块实例 (root / meshes / groundY / allowedWorld / slide / clamp / via / level / pickGround / inSite / fade / upperFade / doorOpen …) */
  get cafe() { return cafe; },
  routeVia, PARK_RECT, CLOUDTOP_RIDES,
  /** 0.2.47: 世界坐标 (x,z) 处的脚底高度 (云岛顶面 / 云梯坡道 / 草地 0) —— 探针核对小人站高 / 路径; 0.2.50: hint = 当前脚底高 (草莓餐厅选层) */
  groundY: (x, z, hint) => groundYAt(x, z, hint),
  /**
   * 0.2.47 探针用: 【不渲染、只推走路逻辑】n 小步 (每步 dt 秒) —— 软件渲染下帧率极低时也能把「上云梯 / 岛沿被挡 / 下岛」验完;
   *   返回三个人的 { role, x, y, z, moving } (y = 脚底高度)。
   */
  simulate(dt = 0.05, n = 1) {
    for (let i = 0; i < n; i++) for (const a of actors) stepActor(a, dt);
    for (const a of actors) animateActor(a, 0);
    updateCamera(0.05);
    return actors.map((a) => ({ role: a.role, x: +a.pos.x.toFixed(2), y: +a.pos.y.toFixed(2), z: +a.pos.z.toFixed(2), moving: a.moving }));
  },
  /** 探针用: 点猫那个动作 (输入框预填 @名字) */
  focusPetChat,
  /** 探针用: 手动停 / 恢复渲染循环 (跟「被沙盒盖住」走的是同一对函数) */
  suspend, resume,
  /** 0.2.18: 昼夜 + 天气 (只读状态 / 调试固定时间或天气) */
  env: envState, setEnv: envSet, envPlanAt,
  /** 0.2.22: 真实天气同步 (来源/地点/上次时间 / 立刻重拉 / 注入假预报给探针用) */
  weather: weatherState, weatherRefresh, weatherApply,
  /** 0.2.23: 手动选天气地点 (传 WEATHER_CITIES 里的一项; null = 回到自动定位) / 城市列表 */
  weatherCity: weatherCitySet, weatherCities: WEATHER_CITIES,
  /** 探针用: 现在算不算被别的 iframe 盖住 */
  coveredByOtherFrame,
  /** 探针 / 调试: 走一遍命令通道 (跟宿主转发进来的是同一条路) */
  command: (cmd) => handleCommand(cmd),
  /** 探针用: 直接摆镜头 (截图看近景) —— 会退出近景模式, 改的是「跟着人」那套视角 */
  setCam(o = {}) {
    look = null;
    if (typeof o.yaw === 'number') camFollow.yaw = o.yaw;
    if (typeof o.pitch === 'number') camFollow.pitch = o.pitch;
    if (typeof o.dist === 'number') camFollow.dist = o.dist;
  },
  /** 探针用: 模拟滚轮 / 双指缩放 (改当前视角的 dist, 夹在 [CAM_NEAR, CAM_FAR]) */
  zoom(delta) {
    const v = activeView();
    v.dist = Math.min(CAM_FAR, Math.max(CAM_NEAR, v.dist + delta));
    return v.dist;
  },
  state() {
    return {
      running,
      /** 被别的沙盒盖住 → 渲染循环停了 (画面冻结, 状态都还在; 露出来会自动恢复) */
      suspended,
      /** 现在是不是「近景看某间房」(点房子 → 门脸近景), 没在近景就是 null */
      lookingAt: look ? look.placeId : null,
      cam: { yaw: +view.yaw.toFixed(3), pitch: +view.pitch.toFixed(3), dist: +view.dist.toFixed(2) },
      owner: owner ? {
        x: owner.pos.x, z: owner.pos.z, y: owner.pos.y, moving: owner.moving, dir: owner.dir,
        // 0.2.38: 游乐园 —— 还剩几个路点 (via)
        via: owner.via ? owner.via.length : 0,
      } : null,
      /** 女娃脚底下是不是奶油路 (不是草地) —— 用户 2026-12-28: 「一点开就要站在路面上」 */
      ownerOnRoad: owner ? (Math.hypot(owner.pos.x, owner.pos.z) <= PLAZA_R
        || distToPaths(owner.pos.x, owner.pos.z) <= ROAD_W / 2) : false,
      actors: actors.map((a) => ({
        role: a.role, x: a.pos.x, z: a.pos.z, y: a.pos.y, moving: a.moving, dir: a.dir,
        // 2026-12-29: 在不在镇上 + 画没画 (「一个世界一个坐标」的现场证据)
        present: a.present, visible: a.sprite.visible,
      })),
      /**
       * 2026-12-29: 宿主把小镇【收起来】了 (用户离开了, 但场景留着给 AI 用)。
       *   这个状态下【不能】停渲染循环 —— AI 还得在镇上走动。
       *   ⚠️ 2026-12-29 更新: 循环照跑, 但【只跑逻辑不渲染】(省手机 GPU 电)
       *     → 所以「循环在跑」和「在画画面」现在是两件事, 看 renderPaused / renderFrames。
       */
      hostHidden,
      /** 被收起来时 = 只跑逻辑不渲染 (GPU 一帧都不画); false = 正常渲染 */
      renderPaused: !!hostHidden,
      /** 真正【画】了多少帧 (Three.js 的计数) —— 收起来时它【不动】, 而 frames 照走 */
      renderFrames: renderer.info.render.frame,
      places: places.map((p) => ({ id: p.id, name: p.name, ready: p.ready, kind: p.kind, x: p.x, z: p.z, ax: p.approach.x, az: p.approach.z, park: !!p.park })),
      /** 房门热点 (2026-12-28, 0.2.9): 只有开了张的店有; x/y/z = 门热点世界中心, nx/nz = 门朝外的方向 */
      doors: Object.entries(doorSpots).map(([id, s]) => ({
        id, x: s.x, y: s.y, z: s.z, nx: Math.sin(s.yaw), nz: Math.cos(s.yaw),
      })),
      names: identityNames,
      outfits: outfitActive,
      overrides: overrideUrls.size,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      /** 0.2.30: 院落花藤秋千 (位置 / 顶高 / 座高 / 三角数 / 坐下锚点世界坐标); 没建出来 = null */
      swing: swingInfo,
      /** 0.2.44: 游乐场 (cloudtop-park) —— 世界范围 / 障碍圆数 / 落地柱数 / 9 件设施 id; 没建出来 = null */
      /** 0.2.47: 云岛回来了 —— 7 座岛顶高度 (世界米) / 10 座云梯 / 岛面地形顶点数 / 桥台开口数 / 岛底云团; 花坛 / 围栏 / 路灯 / 烟花沿用 */
      /** 0.2.50: 草莓餐厅 —— 摆放 / 各层高度 / 渐隐 / 门 / 网格统计; 没建出来 = null */
      cafe: cafe ? {
        x: cafe.x, z: cafe.z, yaw: cafe.yaw, scale: cafe.scale,
        floorY: cafe.floorY, upY: cafe.upY, lawnY: cafe.lawnY,
        fade: cafe.fade, upperFade: cafe.upperFade, doorOpen: cafe.doorOpen,
        stats: cafe.stats, rev: cafe.rev,
      } : null,
      park: park ? {
        bounds: park.bounds, obstacleCount: park.obstacles.length, posts: park.posts,
        rides: Object.keys(park.rides), children: park.root.children.length,
        islandTops: park.islandTops, bridges: park.bridgeCount, landings: park.landings,
        terrainTriangles: park.land.grounds.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0),
        beds: park.beds, rails: park.rails, lamps: park.lampCount,
        clouds: park.clouds.count, cloudsFar: park.clouds.far, cloudsBody: park.clouds.body,
        flowerTargets: park.flowerTargets.length, flowerBlooms: park.blooms,
        fireworks: park.fireworks.count, fireworksActive: park.fireworks.active, fireworkLaunches: park.launches,
      } : null,
      /** 0.2.18: 当前昼夜 / 天气 (hour 小时, day 1=白天 0=夜, weather sunny/rain/snow) */
      env: envState(),
      /** 渲染了多少帧 (探针用: 停了就冻结) */
      frames: frameCount,
      /** 猫在哪儿 + 点猫热点的位置 (探针用) */
      pet: petZone ? { x: petZone.position.x, y: petZone.position.y, z: petZone.position.z } : null,
      petSpots: petSpots.length,
      flowers: flowerList.length,
      tufts: tuftList.length,
      pearls: pearlList.length,
      props: [...propBatches.values()].reduce((n, l) => n + l.length, 0),
    };
  },
  /** 探针用: 这一下点在屏幕上会命中什么 (房门热点 / 房子圆柱热区 / 地面 / 什么都没有) —— 不改状态 */
  hitTest(clientX, clientY) {
    const r = pickAt(clientX, clientY);
    if (r.kind === 'pet' || r.kind === 'none' || r.kind === 'flower') return { kind: r.kind, n: r.n || 0 };
    if (r.kind === 'door') return { kind: 'door', placeId: r.place.id, n: r.n };
    if (r.kind === 'place') return { kind: 'place', placeId: r.place.id, n: r.n };
    return { kind: 'ground', x: r.x, z: r.z, y: r.y };
  },
  /** 把世界坐标投到屏幕, 探针用它算「点哪儿」 */
  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  },
  /** 这个点在镜头【前面】且落在画面里吗 (探针用它判断「现在点不点得到」) */
  visible(x, y, z) {
    const v = new THREE.Vector3(x, y, z);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const front = v.clone().sub(camera.position).dot(dir) > 0;
    v.project(camera);
    const rect = canvas.getBoundingClientRect();
    const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
    const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
    return {
      front, x: sx, y: sy,
      inView: front && sx > 20 && sx < rect.width - 20 && sy > 90 && sy < rect.height - 90,
    };
  },
};

start().catch((err) => {
  console.error('[蘑菇小镇] 起不来', err);
  loadingText.textContent = '小镇起不来：' + (err && err.message ? err.message : err);
});
