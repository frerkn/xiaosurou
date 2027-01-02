// Service Worker (sw.js)
// 白名单缓存: 只缓存已知静态资源, API 请求 pass-through
// CACHE_VERSION bump 强制清缓存
// 关键约束: URLS_TO_CACHE 增删需同步 sw.js 注释 + ?v= 版本号

// v0.2.40.0 (2026-10-09): 双耳空间音频上线。
//   ⚠️ 新增的 src/lib/tts/binaural/*.js 与 assets/audio/hrir-ku100-nf.bin
//      **故意不进 URLS_TO_CACHE**:
//        - 两个 JS 走 ?v= 版本号 + 浏览器 HTTP 缓存即可, 进预缓存纯属浪费;
//        - HRIR 有 180KB, install 期预缓存会挤占 iOS PWA 安装配额
//          (sw.js 下方 Cinema Room 那条注释记的就是这个坑: 大二进制双份占空间、
//           撑爆安装期缓存)。它按需加载, 由浏览器 HTTP 缓存自然复用。
//   本次 bump 只是为了让 index.html 里新增的 <script> 标签生效(它是被预缓存的)。
// v0.2.41.0 (2026-10-10): 双耳空间音频 —— 动态声相轨迹。
//   index.html 新增 <script src="src/lib/tts/binaural/trajectory.js">, 它是被预缓存的,
//   所以必须再 bump 一次 CACHE_VERSION 才能让新标签生效。
//   src/lib/tts/binaural/*.js 与 assets/audio/hrir-ku100-nf.bin 依旧【不进预缓存】(见下)。
// v0.2.42.0 (2026-10-10): Cinema Room 观影记忆草稿兜底。
//   用户实测: API 临时抽风 → 退出总结失败 → 两集白看, 退出后什么都不剩。
//   改造: 退出自动总结 → 手动「生成观影记忆」按钮 + 失败可重试
//        + localStorage 草稿兜底(退出时存, 下次进影院恢复, 精炼成功才清)。
//   cinema-live.js / cinema-room.js / cinema-room.css 三个都在下面 URLS_TO_CACHE 里,
//   而且 index.html 里的 ?v= 已经 bump (1.3.0 / 0.25.2 / 0.35.2),
//   所以【必须】bump CACHE_VERSION, 否则 SW 继续吐旧版, 改动等于没改。
// v0.2.43.0 (2026-10-19): Cinema Room 剧情记忆改造 —— 取消退出精炼, 改成当场落库 + 手动导出。
//   用户实测: 看 5 集短剧每集都总结得好好的, 退出时那次精炼被截断成只剩三个字,
//   而"非空即成功"的判定照样放行 —— 三个字写进长期记忆、清掉那 5 条单集记忆, 真白看。
//   根因: 那一次调用是整场唯一一次长上下文调用, 模型首字延迟超过"静默 2 秒就算说完"的判据。
//   改造: 每集 / 每 5 分钟当场写进 Dexie(cinemaEpMemories, db v69),
//        退出什么都不做(秒退), 要不要写进长期记忆由用户在「记忆」页点【导出】决定。
//   cinema-live.js / cinema-room.js / cinema-room.css / cinema-storage.js
//   四个都在下面 URLS_TO_CACHE 里, 且 index.html 的 ?v= 已 bump
//   (1.8.0 / 0.28.0 / 0.37.0 / 0.5.0), 所以【必须】bump CACHE_VERSION。
//   ⚠️ init-db-schema.js 【不在】下面这份预缓存清单里(查过了), 所以它走浏览器 HTTP 缓存,
//      靠 index.html 里的 ?v= 生效 —— 那个已经 bump 到 0.0.41。
//      忘了 bump 的话手机上 Dexie 压根不建 v69 那张表, 逐条记忆全都写不进去
//      (v66 cinemaChars 踩过这个坑; cinema-storage 的 ensureEpMemoryTable() 是第二道防线)。
// v0.2.44.0 (2026-10-20): Cinema Room 顶栏「退出」点了没反应 —— 修回被误删的 close()。
//   症状: 导完剧情记忆回聊天界面, 点顶栏「退出」毫无动静, 也不报错。
//   根因: v4.20 重构时 close() 这个函数被误删了, 但两处引用还在 ——
//        els.closeBtn.addEventListener('click', close) 和 global.CinemaRoom.close。
//        于是 close 落到了全局的 window.close, 点下去等于调浏览器的关窗口接口,
//        手机上对非脚本打开的标签页是【静默无效】的。
//   修法: 把 close() 补回来(flushProgress 落盘进度 + finishClose 收尾), 不再有任何生成。
//   index.html 的 ?v= 已 bump (cinema-room.js 0.27.0 → 0.28.0), 所以要 bump CACHE_VERSION。
// v0.2.45.0 (2026-10-20): Cinema Room 顶栏删掉「停止」按钮。
//   症状: 播放视频时顶栏变成 6 个按钮, 最后一个被挤到下一排, 视频区整个被往下推。
//   改动: 删掉顶栏那个「停止」(HTML + 事件绑定 + els 字段 + 两处 hidden + CSS 规则),
//        stopPlayback() 函数保留(读不到文件 / 删正在播的那部时还在用)。
//   为什么删得掉: 停发帧和停计时, 播放器自带的暂停早就接上了
//        (video 'pause' 事件 → CinemaLive.pauseFrames);
//        而「彻底卸掉影片源」这件事, 点片单里另一部就会做。
//   index.html 的 ?v= 已 bump (cinema-room.js 0.29.0 / cinema-room.css 0.38.0),
//   所以要 bump CACHE_VERSION。
// v0.2.46.0 (2026-10-20): Cinema Room 加「精炼前情提要」手动按钮。
//   症状: 用户看 4 集就退出, 自动提要要攒够 10 集才生成 → 这部剧在模型眼里还是零认知,
//        观影模型"搁那打胡乱说"。
//   改动: 剧情记忆页短剧那一栏加「📖 精炼前情提要」按钮, 随时能压一份;
//        提示词构造抽成 runRecapMerge (自动合并 + 手动精炼共用);
//        persistSeriesRecapSafely 加 lastEpOverride (存真实覆盖到的集号, 别用 seriesLastEp);
//        导出区加"先精炼后导出"的顺序提醒 (导出成功会删掉库里的各集剧情, 删了就没素材可精炼)。
//   精炼【不删】单集剧情 —— 提要只是给模型看的压缩版, 库里那份才是原样。
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.0), 所以要 bump CACHE_VERSION。
// v0.2.48.0 (2026-10-20): 「精炼前情提要」改成【单独调一次观影模型】+ 反馈只留记忆页。
//   用户原话: "精炼发去聊天框干嘛? 精炼的是前情提要, 要留在记忆页里的,
//              而且需要单独调一次观影模型哦, 一般都是看完剧没连接的时候精炼"
//   根因: ① 精炼走的是 requestSummary, 它硬依赖【已连接的 Live 会话】
//        (S.client.isReady()), 而精炼的正常时机恰恰是"看完剧、没连接" → 那条路是死的。
//        ② 进度/结果还留着一份 appendSystemLine(聊天框)。
//   改法: 新增 callViewerModelOnce —— 临时开一个【一次性 Live 会话】,
//        同一个模型 + 同一套人设(buildSystemPrompt) + 同一把 key,
//        只喂一条任务指令, 拿到字就 close(不留野连接);
//        精炼路径改走它, 不再看主会话连没连; 反馈全部留在记忆页那一栏。
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.2), 所以要 bump CACHE_VERSION。
// v0.2.48.1: 修「独立页通话（新）」入口横幅盖住每一个页面 + 沙盒 AI 说话报
//   Can't find variable: formatTimeAgo。
//   index.html 的 ?v= 已 bump (video-call-sandbox-host.js 0.0.2 → 0.0.3), 要 bump CACHE_VERSION。
// v0.2.48.2: 【撤回】视频通话「独立页通话（新）」功能整体撤掉 ——
//   实测独立页跑了不到 3 分钟照样烫得不行, 说明发热根本不在宿主页面的 DOM 上
//   (整份宿主文档都隔离了还是烫 → DOM 这条线彻底排除), 真凶是 Live2D 渲染
//   (3x DPR + 抗锯齿 + 60fps 满帧) / 摄像头解码 / 麦克风 ASR, 跟页面结构无关。
//   沙盒那套 (video-call-sandbox.html + sandbox-globals.js + video-call-sandbox-host.js)
//   全部删除, 准备页的「独立页通话（新）」按钮随之消失, 回到只有旧入口的状态。
//   index.html 少了那个 script 标签 → 要 bump CACHE_VERSION, 否则 SW 继续吐旧 index.html。
// v0.2.49.0 (2026-10-20): 修「精炼前情提要点了没动静」的真根因。
//   症状: 用户点了「精炼前情提要」, 界面一点变化都没有(用户实测, 连着两次)。
//   根因: setRefineMsg 里的重绘被 `!watchSession.closed && !S._leaving` 卡着。
//        这两个标志【只有退出房间时置真, 只有重新连上 Gemini 时才复位】——
//        而"看完剧 → 退出 → 重进影院 → 点精炼"是正常流程, 这条路上没人复位它们,
//        于是每一条反馈都不重绘; 四个早退分支更是连最终那次重绘都没有 → 一片死寂。
//        (精炼其实跑完了: 模型调了、提要存进库了, 只是界面不刷新。)
//   改法: 判据换成"房间还在不在 DOM 里"(新增 plotPanelCanRender);
//        重绘失败也不许把精炼本身带崩(try/catch 包住)。
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.3), 所以要 bump CACHE_VERSION。
// v0.2.50.0 (2026-10-20): 旧影院入口(open-cinema-room-btn)整个删掉。
//   原来它只是【藏起来】(index.html 的 inline !important + CSS 一条 + JS 再藏一次),
//   按钮和绑定都还在, 现在连按钮带 hideLegacyEntry() 一起清掉 —— 免得留着看不见的
//   死代码让人以为还能回退。
//   ⚠️ open() 本身留着: 沙盒页加载同一份 cinema-room.js, 自己调 CinemaRoom.open()。
//   index.html 少了那个 button、cinema-room.css 少了一条规则 → 要 bump CACHE_VERSION。
// v0.2.51.0 (2026-10-21): 修「面板有 3 集, 点精炼却说库里没有攒下的单集剧情」。
//   症状: 用户实测 —— 记忆页明明摆着第 72/73/74 集, 点「📖 精炼前情提要」却弹
//   "库里还没有攒下的单集剧情, 没东西可以精炼。先看一集再来。"
//   根因: 【面板读内存数组 watchSession.episodeMemories, 精炼读数据库
//   cinemaEpMemories】—— 两个数据源。落库那一步没成时两边就对不上, 而落库失败
//   是【静默】的(只 logWarn 一句), 用户毫无察觉。
//   更深一层: 沙盒 iframe 建的是【自己的】CinemaSandboxDB(只声明到 v65),
//   cinemaSeriesRecap(v68) / cinemaEpMemories(v69) 两张表根本不存在,
//   全靠 cinema-storage.js 的 ensure*Table() 现场补建 ——
//   而补建失败的结果被【永久缓存】, 于是那一页里所有读写全废。
//   改法: ① cinema-sandbox/index.html 的 Dexie 直接声明到 v69(不再靠补建)
//         ② cinema-storage.js 补建失败不再永久缓存, 下次能重试
//         ③ cinema-live.js 精炼/自动合并都改成取【库 ∪ 内存】并集,
//            内存里有而库里没有的顺手补写进库
//         ④ 草稿恢复出来的条目当场补写进库(原来只塞内存)
//         ⑤ 落库失败在记忆页上显示出来, 不再静默
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.3 → 1.9.4,
//   cinema-storage.js 0.5.0 → 0.5.1), 沙盒页的 script 标签也补上了 ?v=
//   (原来漏了, 沙盒 iframe 可能一直吃浏览器 HTTP 缓存里的老副本),
//   所以要 bump CACHE_VERSION。
// v0.2.52.0 (2026-10-21): 修「图片传不上去」—— DatabaseClosedError: Database has been closed。
//   症状: 用户实测截图 —— 设置里选图片存人物/茶几, 弹"存不下 /
//   影片没能存进本地数据库: DatabaseClosedError Database has been closed"。
//   人物图、影片、道具全都存不进去, 整页刷新之前什么都传不了。
//   根因: cinema-storage.js 的三处补表自愈 (v66 人物 / v68 前情提要 / v69 逐条)
//   都要对同一个库做 close() → version() → open()。并发时后一个的 db.close()
//   会【取消】前一个正在进行的 open, 库停在
//   autoOpen=false + openComplete=true + idbdb=false 的脏状态 ——
//   那个状态下任何数据库操作都抛 Database has been closed, 而且永远好不了。
//   为什么昨天才炸: v69 那张表是 2026-10-19 才加的, 之前只有一个自愈撞不起来。
//   改法: ① 沙盒库把 v66/v68/v69 三张表都声明齐 → 根本不会自愈
//         ② 三处 close() 都改成 close({disableAutoOpen:false}) →
//            不取消别人的 open, 也不把"自动重开库"永久关掉
//         ③ 三处自愈走 runHeal() 排队, 不再互相踩
//   index.html 的 ?v= 已 bump (cinema-storage.js 0.5.1 → 0.5.2), 沙盒页同步。
//   所以要 bump CACHE_VERSION。
// v0.2.53.0 (2026-10-21): 新增「今日私选」AI 每日荐歌。
//   新增 js/music-daily-discovery.js (引擎) + css/music-daily-discovery.css (样式),
//   两个都进 URLS_TO_CACHE + fetch 拦截清单, 离线也能打开今日私选 tab。
//   同时 index.html 里 js/netease-music.js (?v 0.0.39→0.0.40, 加了推荐类端点 + 批量接口)
//   和 js/netease-music-app.js (?v 0.0.42→0.0.43, 加了今日私选 tab) 的 ?v= 都 bump 了,
//   init-db-schema.js (?v 0.0.41→0.0.42, 加了 db v70 的 dailyDiscovery / dailyDiscoveryFeedback)。
//   ⚠️ init-db-schema.js 不在预缓存清单里, 靠 index.html 的 ?v= 生效 —— 忘了 bump
//      手机上 Dexie 压根不建 v70 那两张表 (v66 / v69 踩过这个坑)。
// v0.2.54.0 (2026-10-21): 修「今日私选」卡在"正在挑今天的歌"不动。
//   三个根因, 全是"等网络"等出来的:
//   ① 候选收集里一堆串行网络调用 (8 个搜索 + 3 个歌单 + 5 个歌手一个一个来)
//      → 全部改成并发跑 (searchConcurrency=4 / verifyConcurrency=3),
//        画像里的 5 个歌单也改成并行。
//   ② 走主代理通道的 LLM 请求【漏传 signal】→ 那条路上 30 秒超时【完全失效】,
//      网络一挂就永远不返回 (全项目其他 fetchViaOpenAICompatibleProxy 调用点都传了, 只有这里漏)
//      → 补上 signal: ctrl.signal。
//   ③ getSongUrlsBatch 的兜底逻辑写错: 上游返回了但 url 为 null (没版权/非VIP)
//      也被当成"没回来" → 每批触发 15 次串行单发重试, 手机上能卡好几分钟
//      → 区分"上游提到过"与"有可播 url", 只对上游压根没提到的 id 单发, 且并行, 上限 15→8。
//   另加整轮生成的总预算 (totalTimeoutMs=90s): 到点必报错, 绝不让界面无限转圈。
//   UI 侧: 加载时显示已用秒数 (让人知道它还活着), 失败时给「再试一次」按钮。
//   index.html 的 ?v= 已 bump (netease-music.js 0.0.40→0.0.41, netease-music-app.js 0.0.43→0.0.44,
//   music-daily-discovery.js 0.0.1→0.0.2, music-daily-discovery.css 0.0.1→0.0.2)。
// v0.2.55.0 (2026-10-21): 修「精炼前情提要」永远连不上模型 (WebSocket 连接错误)。
//   根因: 同一把 Gemini Live API Key 同时只允许一条连接 —— 看剧那条一直挂着占着位置,
//   精炼要单开一条去问模型, 握手就被服务端拒了。浏览器 onerror 不给任何细节,
//   界面上只能显示一句 "WebSocket 连接错误" (用户实测: 点了无数次都连不上)。
//   修法 (在 modules/cinema-live.js): 精炼前先断开主会话腾出连接位, 精炼完再连回来;
//   期间不许它自动重连 / 自动连接; 第一次失败自动重试一次; 报错翻译成人话。
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.4→1.9.5, 沙盒 cinema-sandbox/index.html 同步)。
// v0.2.56.0 (2026-10-21): 长剧也能「精炼前情提要」了 + 短剧自动精炼门槛 10 集→5 集。
//   用户要求: "长剧的每节总结也可以这样总结前情提要吗" (选: 也自动注入 + 也给人看),
//   另加 "短剧我现在觉得10集才自动总结久了点, 5集精炼差不多"。
//
//   【为什么以前长剧不能精炼】不是没素材 —— 长剧的每 5 分钟一段早就在
//   cinemaEpMemories 表里了 (跟短剧的每集剧情同一张表, 用 sessionKey 分开)。
//   真冲突在存储: 短剧和长剧共用 cinemaSeriesRecap 同一行的同一个 text 字段,
//   可它俩语义不同 —— 短剧 text=前情提要(攒够才更新), 长剧 text=滚动锚(每5分钟覆盖)。
//   长剧精炼要是直接写回 text, 锚就被冲了 → 下次进影院注入的上下文从"进度"变"提要"。
//
//   【修法】
//   · cinema-storage.js: saveSeriesRecap 改成【合并写】+ 支持第二个字段 recapText
//     (短剧 text=提要 / 长剧 text=锚 + recapText=提要, 互不覆盖);
//     deleteSeriesRecap 支持只删一个字段 (长剧删提要不连坐删锚)。
//     ⇒ 这一行本来就存整个 JSON 对象, 加字段不用加 Dexie 索引 → 不用改表版本。
//   · cinema-live.js: runRecapMerge / persistSeriesRecapSafely / refineSeriesRecap
//     都支持长剧 (单位是"段"不是"集"); 长剧面板多一个「整部剧情提要」区块 +
//     「精炼剧情提要」按钮; 注入时长剧把【锚 + 提要】都喂给模型。
//   index.html 的 ?v= 已 bump (cinema-live.js 1.9.5→1.9.6, cinema-storage.js 0.5.2→0.5.3,
//   沙盒 cinema-sandbox/index.html 同步)。
// v0.2.57.0 (2026-10-22): 修「语音/视频通话挂断后的记忆总结」报 404 Invalid URL。
//   症状: 通话结束 → 记忆总结失败, 弹「API 请求失败: 404 - Invalid URL
//   (POST /v1/v1/chat/completions)」; 换成谷歌直连能通, 但 OpenAI 兼容站点死活不行。
//   真凶: 站点地址(API 预设)自己就带 /v1, 而 summarizeCallTranscript 无条件
//   又拼了一次 /v1 → /v1/v1/chat/completions, 中转网关当然认不出这条路由。
//   修法: 只补 /chat/completions, 不再自动补 /v1 (语音 + 视频 + 通话记录手动总结
//   三条路走的是同一个函数, 一处改完三处都活)。
//   index.html 的 ?v= 已 bump (memory-summary.js 0.0.41→0.0.42)。
// v0.2.58.0 (2026-10-22): 补修同款双 /v1 —— 结构化记忆的两处调用。
//   ① 长期记忆 → 结构化记忆(批量转换): 404 被 console.warn 吞掉, 界面只弹
//      "转换失败: 所有批次都未能提取有效数据 / 可能原因: Token过多…", 看着像记忆太长。
//   ② 结构化记忆「新消息总结 / 范围总结」: 抛的是 `API 错误: ${response.statusText}`,
//      跨域请求 statusText 基本是空的 → 弹出来是「总结失败: API 错误:」, 后面什么都没有。
//   改法跟通话总结一致: 只补 /chat/completions, 不再自动补 /v1。
//   index.html 的 ?v= 已 bump (memory-summary.js 0.0.42→0.0.43)。
// v0.2.59.0 (2026-10-22): 把 memory-summary.js 剩下的几处也统一成【不拼 /v1】。
//   项目设计一直是"用户自己把站点地址填全(含 /v1), 程序只补 /chat/completions" ——
//   主聊天 ai-response.js:4913 就是 `${proxyUrl.replace(/\/+$/, '')}/chat/completions`,
//   代理通路 buildOpenAICompatibleTargetUrl、cphone / proactive / 音乐日推 也都这样。
//   但 memory-summary.js 里有 4 处老写法还在"看情况补 /v1":
//     ① 1549 变量记忆提取、② 2299 结构化记忆自动总结、③ 3440 精炼长期记忆
//        (都是 `endsWith('/v1') ? /chat/completions : /v1/chat/completions`)
//     ④ 3729 记忆页「总结」按钮 (`__useSecondary ? /chat/completions : /v1/chat/completions`)
//        —— 这处的【主站分支】拼了 /v1, 跟主聊天不一致, 主站不带 /v1 时它就是坏的。
//   现在 7 处全部统一成主聊天那一写法, 一个字不差。
//   index.html 的 ?v= 已 bump (memory-summary.js 0.0.43→0.0.44)。
// v0.2.60.0 (2026-10-22): 修「视频通话结束后, 通话记录里看不到用户说的话」。
//   症状: 视频通话挂断 → 通话记录里用户那几条是 "[object Object],[object Object]",
//   AI 那几条正常(看着特别怪); 语音通话一切正常。
//   真凶: 视频通话开了「我的画面/实时摄像头」(或上传了本地视频)时, 用户那条会存成
//   多模态数组 [{type:'text'},{type:'image_url'}] —— 那是给模型看的。
//   而通话记录弹窗 / 记忆总结都是 String(content) 当文字用 → 变成 [object Object]。
//   修法 (video-voice-call.js + misc-features.js):
//   · callHistory 里的 content 永远存【纯文字】, 多模态数组另存 visionContent,
//     只在发模型时用 (messagesForApi 用 visionContent || content) → 画面功能没坏;
//   · 通话记录弹窗和记忆总结统一走 callHistoryContentToText() 取文字,
//     【以前存坏的老记录也能正常显示】;
//   · 存进 IndexedDB 的记录只留文字 (base64 帧不进库, 免得把库撑大);
//   · 顺手补上 callHistory 的 senderName —— 以前缺这一项, 记忆总结里 AI 那几行
//     全顶着 "undefined: ", 现在是 "对方名字: 说话内容" (用角色实际名字, 不写死)。
//   index.html 的 ?v= 已 bump (video-voice-call.js 0.0.81→0.0.82, misc-features.js 0.0.43→0.0.44)。
// v0.2.61.0 (2026-10-22): 修「今日私选」每首歌的推荐理由一模一样。
//   症状: 整张卡的理由全是 "来自 X，跟你最近在听的是同一个方向。", 一点推荐味都没有。
//   真凶: 引擎读的是 state.apiConfig.proxyUrl/apiKey, 而站点预设启用后这两个字段
//   会被【清空】(只留预设引用) → callLLM 直接抛 "AI 接口没配置" → LLM 压根没被调用
//   → 整轮走确定性兜底 → 兜底的理由是写死的一句模板 → 每首都一样。
//   (实测: 拿 git HEAD 的旧引擎跑新用例, 日志原样打这句, 理由和用户截图一模一样)
//   修法 (js/music-daily-discovery.js):
//   · callLLM 改走 resolveApiSlotConfig('main') 拿 API 配置 (跟项目其它地方一致),
//     拿不到才回落到 state.apiConfig —— 站点预设模式下 LLM 终于能跑起来了;
//   · 兜底理由改成 4 句轮换, 不再整张卡一句话;
//   · 模型要是偷懒把十几首写成同一句理由, 会被检测出来并换掉;
//   · 提示词加一条: 每首的理由必须针对这一首本身, 不许套同一句模板。
//   index.html 的 ?v= 已 bump (music-daily-discovery.js 0.0.2→0.0.3)。
// v0.2.62.0 (2026-10-22): 「今日私选」兜底时必须说清楚 —— 别让用户误以为那些理由是 AI 写的。
//   起因: 我上一版把根因说成"AI 接口没配置"就下了结论, 但用户反问
//   "悬浮球/情侣空间也读 state.apiConfig, 怎么它们好好的?"
//   → 那说明"读 state.apiConfig"不是普遍坏, 只有【引用了预设的槽位】才会被清空;
//     而「今日私选」失败的真实原因还有别的路 (30 秒超时 / HTTP 出错 / 输出没通过校验)。
//   修法 (js/music-daily-discovery.js):
//   · 兜底时把真实原因翻译成人话写进卡片 note:
//     "这次 AI 没接上（原因）, 下面是按你的口味兜底挑的, 理由不是 AI 写的 —— 点「换一批」可以再试一次";
//   · strategy.llmRanked 不再一律写 true —— 兜底时如实写 false + fallbackReason。
//   以后再看到千篇一律的理由, 卡片上就写明原因, 不用再猜。
//   index.html 的 ?v= 已 bump (music-daily-discovery.js 0.0.3→0.0.4)。
// v0.2.63.0 (2026-10-23): 「今日私选」三条失败路径一起修 —— 不只是"写明原因", 还要让它们少发生。
//   起因: 同一个症状(走进兜底)其实有三条路, 上一轮只做到了"让原因可见":
//     ① 配置读不到 —— 预设解析成功、但 model 是空的时候, 代码把【整份配置丢掉】
//        回落那个空的 state.apiConfig → 还是"没配置"。地址密钥有效就该用, 模型名单独兜。
//     ② 30 秒超时 —— 提示词 ~3500 token(100 候选) + 输出 20 首带理由, 手机/免费额度上必然超。
//     ③ 模型输出 id 对不上 → 一条不中就整轮作废 → 等于没策展成。
//   修法 (js/music-daily-discovery.js):
//   · 配置: 抽出 resolveLlmConfig(), 先 resolveApiSlotConfig('main') 再 state.apiConfig;
//     只要地址+密钥有效就用, model 空了从 state.apiConfig / 预设里兜, 不再自己把配置扔了;
//   · 超时: 提示词候选 100→60 砍掉一大截预填充; LLM 超时 30s→45s; 整轮总预算 90s→150s
//     (原来 90s 顶不住"收集 + LLM + 格式重试"的最坏组合 → 硬超时让整轮直接报错, 一张卡都没有,
//      比兜底出卡糟得多); 剩余预算不够再问一次时就不问, 直接兜底;
//     浏览器 abort 出来的五花八门的错统一翻译成"AI 请求超时 (45 秒没回)"。
//   · id 对不上: 校验改成三层匹配 —— id 精确命中 → id 没中就按歌名命中 → 都没有才丢;
//     id 归一化认得 "186016.0" / 带空格 / "songId"/"song_id" 等各种写法;
//     全程记账(strategy.llmDiag): 给了几条、认上几条、靠歌名救回几条、丢了几条。
//   index.html 的 ?v= 已 bump (music-daily-discovery.js 0.0.4→0.0.5)。
// v0.2.64.0 (2026-10-23): 「API 站点预设」的快照不同步 —— 换预设后几十处还在用旧地址。
//   起因: 上一版「今日私选」修好后复查同类问题, 发现全项目读 state.apiConfig 的地方
//     有几十处 (cphone / werewolf / 通话 / 狼人杀 / 专注计时 / 角色生成 / 表情包识图 …)。
//   关键事实 (之前一直没搞清):
//     · 站点预设启用后, 数据库里只留"预设引用", 静态 proxyUrl/apiKey 会被清空。
//     · 应用启动时 (init-and-state.js) 会解析一次预设并【回填】进 state.apiConfig,
//       所以这些地方平时是能用的 —— 这就是当年用户反问"悬浮球/情侣空间读
//       state.apiConfig 怎么它们好好的"的答案。
//     · 但那是【启动时的一份快照】。换一个预设之后, 只有"预设引用"变了, 快照还是旧的
//       → 几十处继续用旧地址, 最坑的是"旧地址 + 新模型"的错配 (悬浮球切预设后必现)。
//   修法:
//   · 新增 syncApiSlotConfigIntoState() (modules/api-endpoint-presets.js):
//     把各槽位【当前实际在用的】地址/密钥/模型同步回 state.apiConfig (只改内存)。
//     换预设 / 改预设之后一律调它 —— 启动、保存设置、设置页换槽位预设、
//     悬浮球换主 API 预设、预设库里改了或删了预设, 五个入口都接上了。
//   · 真正坏掉的几处改成【实时读预设】(读 db 那行是救不回来的, 库里本来就只存引用):
//     · character-generator.js  角色生成 (原来读 db.apiConfig 那行 → 预设模式下必然空)
//     · focus-timer.js           专注计时 (同上; 顺带修掉无条件多拼 /v1 的老毛病 ——
//       地址本来就带 /v1, 再补一次就变成 /v1/v1/… 404, 就是记忆总结那个毛病;
//       现在跟主聊天一样【只补 /chat/completions】)
//     · modules/green-river.js   绿水续写/作者追更 (同上)
//     · sticker-vision.js        表情包识图 (识图专用槽位配了预设时静态字段被清空 → 误回退主 API)
//     · couple-space.js          情侣空间 (41 处调用全部改成实时解析 couplespace 槽位)
//   · modules/floating-ball.js 的"保存当前配置为预设"不再存下一个空预设。
//   index.html 的 ?v= 已 bump 10 个文件 (couple-space / character-generator /
//   focus-timer / sticker-vision / green-river / floating-ball / api-endpoint-presets /
//   settings-presets / init-and-state / init-event-bindingsA)。
// v0.2.65.0 (2026-10-23): 全项目不再自动补 /v1 —— 22 处拼地址的地方统一成主聊天写法。
//   起因: 站点预设里用户填的地址【本来就带 /v1】(用户原话: "全项目所有用户填的都带 v1")。
//     所以程序只该补 /chat/completions; 再补一次 /v1 就变成 /v1/v1/chat/completions,
//     中转网关直接回 404 "Invalid URL" —— 几天前"通话记忆总结"报的就是这个。
//   改法: 22 处统一成 `` `${proxyUrl.replace(/\/+$/, '')}/chat/completions` ``:
//     · 无条件补 /v1 的 16 处 —— ai-group ×2、ai-response ×3(直连分支)、
//       auction、avatar-library、data-management、init-event-bindingsB、
//       misc-features ×2、werewolf ×5;
//     · "带不带 /v1 都判断一下" 的 6 处 —— init-features ×3、green-river ×2、
//       character-generator ×1 (它的"智能补全"三行也一并收成一行)。
//   ⚠️ 别误伤: js/mcp-tool-bridge.js 里那几处 /v1/chat/completions 是【匹配地址】用的
//     (最终 URL 本来就该含 /v1), 不是拼地址, 保持原样。
//   index.html 的 ?v= 已 bump 11 个文件 (ai-group / ai-response / auction /
//   avatar-library / data-management / init-event-bindingsB / init-features /
//   misc-features / werewolf / character-generator / green-river)。
// v0.2.66.0 (2026-10-23): 短剧「选集面板」最后几排点不到 / 拉不动。
//   症状: 148 集的剧, 面板只显示到 73–96 集, 第 97 集起被手机底部边框盖住,
//          往上拉也拉不动(用户原话: "切掉都不是问题, 只要集数能向上滚动也好")。
//   真因: 不是 CSS, 是【HTML 嵌套错位】——
//     .cinema-episode-sheet(选集面板)被写在了 .cinema-source-sheet(添加影片面板)【里面】。
//     添加影片面板关掉时是 transform: translateY(100%)(滑出屏幕),
//     选集面板作为它的子元素被【整体一起下移了自身高度】——
//     实测整个面板底边落到屏幕外 319px, 最后几排按钮永远在可视区之外。
//   改法: 把 .cinema-source-sheet 的收尾 </div> 上移, 让选集面板变成 .cinema-room 的
//     【直接子元素】。bottom:0 这时以房间为基准, 面板底边贴住房间底部,
//     集数在 grid 内部滚动, 最后几排能点到。
//   验证: 实测(390×844)选集面板 offsetParent 从 cinema-source-sheet 变成 cinema-room,
//     底边从 1163(屏幕外 319px) 回到 844(屏幕底); 滚到底最后一颗按钮 783–820 完整可见。
//   回归: 新增 tests/cinema-episode-sheet.test.cjs(23 条, 结构/CSS/JS 三层都守)。
//   index.html 的 ?v= 已 bump 1 个文件 (cinema-room.js 0.29.1 → 0.29.2)。
// v0.2.67.0 (2026-10-23): 影院陪聊改走【主聊天的主 API】。
//   起因 (用户原话): "调用的观影模型Gemini 3.8 live又要看视频又要回话实在太蠢了,
//   性格也和外面聊天的不适配"。
//   改造: Gemini Live 只保留"看画面 + 写剧情记忆"这一件事;
//        陪聊改调主 API —— 人设 / 长期记忆 / 主聊天历史 / 影院剧情记忆 全跟外面一致。
//   新增 modules/cinema-chat.js (陪聊层, 组上文 + 调主 API + 落进主聊天历史)。
//   ⚠️ 它还必须做一件事: 把主聊天提示词里的【JSON 指令系统】剥掉 ——
//     主聊天是"输出 JSON 数组"的指令式角色扮演, 影院气泡显示的是纯文字。
//   另外 Live 新增一条【此刻画面】实况通道 (每 30 秒一句, 覆盖式),
//     因为主 API 看不见画面, 只能靠这句知道自己"刚刚"看到的是什么。
//   index.html 的 ?v= 已 bump 1 个文件 (cinema-live.js 1.9.6 → 1.9.7),
//   新挂 modules/cinema-chat.js?v=0.0.1, sw.js 预缓存清单也加了它 —— 所以要 bump CACHE_VERSION。
// v0.2.68.0 (2026-10-23): 宠物屋 (Cove 灵宠屋前端移植版) 上线 + 邮箱整体下线。
//   宠物屋: 新增 modules/pet-nest.js + css/pet-nest.css + assets/pet-nest/4 张 starter 图集
//     (共 ~590KB)。必须预缓存 —— 断网时小窝要能打开, 聊天界面角上的桌宠也要有图。
//     index.html 新挂了 script/link 标签, SW 缓存了旧 index.html 就会漏掉 → 手机上整个宠物屋不出现。
//   邮箱: 整体下线 (index.html 界面 + misc-features.js 的邮件段 + init-event-bindingsB.js 的
//     两处写信生成器 + 备份导出 + 图标槽位)。主库 db.version(71) 把 emails 表真正删掉
//     (Dexie 只从 .stores() 删名字是没用的, 必须在更高版本里设成 null)。
//     index.html 的 init-db-schema.js ?v= 已 bump (0.0.42 → 0.0.43), 忘了手机就不升版。
//   所以要 bump CACHE_VERSION。
// v0.2.69.0 (2026-10-23): 宠物屋补「回到来处」返回键。
//   index.html 的 .pn-header 里多了 <button id="pn-back-btn">,
//   modules/pet-nest.js 的 ?v= 已 bump (0.0.1 → 0.0.2), css/pet-nest.css 的 ?v= 已 bump
//     (0.0.2 → 0.0.3)。
//   ⚠️ 但 index.html 自己【不带 ?v=】, sw.js 对它是 cache-first —— 只 bump 模块的 ?v=
//     管不到 index.html, SW 会一直吐 v0.2.68.0 里缓存的旧 index.html, 返回键根本不出现。
//     所以这里必须 bump CACHE_VERSION 让 SW 重装重缓存。
// v0.2.70.0 (2026-10-25): 灵宠蛋孵出来的幻兽改成【随机盲盒 + 每天换一次造型】。
//   index.html 的 pet-nest.js ?v= 0.0.13 → 0.0.14，music-player.js / cinema-room.js /
//     reading-room.js 也 bump（它们新增了 reportSignal 上报）。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.71.0 (2026-10-25): 宠物屋四个小 bug ——
//   ① 返回键被 iPhone 状态栏（时间）挡住 → 让开 safe-area-inset-top
//   ② 喂食记录里 AI 一律写「TA喂了…」 → 改成读 AI 角色名
//   ③ 事件流加时间戳（不然不知道什么时候喂的）
//   ④ 新进聊天页时桌面宠物不显示（可见性和 sprite 渲染是两条路，只走了前者）
//   index.html 的 pet-nest.js ?v= 0.0.14 → 0.0.15、pet-nest.css ?v= 0.0.6 → 0.0.7。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.72.0 (2026-10-25): 宠物屋加「删除宠物 + 饿死机制 + 小窝齿轮面板」。
//   index.html 的 .pn-header 里多了 <button id="pn-manage-btn">，
//   并新增 <dialog id="pn-manage-dialog">（规则说明 + 放弃宠物）。
//   modules/pet-nest.js 的 ?v= 0.0.15 → 0.0.16、css/pet-nest.css ?v= 0.0.7 → 0.0.8、
//   modules/pet-image.js ?v= 0.0.1 → 0.0.2（新增 releaseAssetUrls 回收 objectURL）。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.73.0 (2026-10-26): 宠物屋加「宠物说话系统」。
//   新增 modules/pet-speech.js（宠物自己开口：事件触发 + 15 分钟本地巡视 + 唤醒即说）。
//   index.html 新挂了 <script src="modules/pet-speech.js?v=0.0.1">，
//   小窝照顾弹窗里多了两个开关（允许说话 / 允许插话到聊天框）。
//   modules/pet-nest.js 的 ?v= 0.0.16 → 0.0.17、css/pet-nest.css ?v= 0.0.8 → 0.0.9。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.74.0 (2026-10-26): 宠物屋的「成长值门槛」整体上调 + 修一个秒/毫秒单位 bug。
//   成长值门槛（用户拍板的中档）：蛋类 26/130/324/648、猫狗 130/324/648（天数 2/10/25/50 不变）。
//   ⚠️ 修 bug：陪玩/摸摸了成长值的恢复间隔，上游用的是秒（time.time()），330 这边是毫秒
//      → 原来 14.4 秒就回满 1 点（上游是 4 小时），成长门槛形同虚设 → 现在按毫秒算。
//   modules/pet-nest.js 的 ?v= 0.0.17 → 0.0.18。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.75.0 (2026-10-26): 备份/恢复带上宠物屋（PetNestDB 独立库）。
//   之前主库备份只扫 db.tables，扫不到 PetNestDB → 换设备/换窗宠物全没了。
//   现在备份里多一节 petNest（宠物 + 阶段 + 事件 + 粮仓 + 样貌图），
//   localStorage 前缀清单也加了 petNest / petSpeech（桌宠开关、生图配置、上次开口时间）。
//   modules/pet-nest.js 的 ?v= 0.0.18 → 0.0.19、backup-import-export.js 的 ?v= 0.0.38 → 0.0.39。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.76.0 (2026-10-26): 宠物屋的确认框不再被自家弹窗压住 + 换成宠物屋的样式 + 动画放慢。
//   确认框看不见的真凶：我们的界面用原生 <dialog>，showModal() 会进 top layer，
//   而 #custom-modal-overlay 是普通 z-index → top layer 永远盖在它上面。
//   现在问确认前先把 <dialog> 收起来、问完再开回去，并给确认框套暖色皮肤（pn-modal-skin）。
//   6 格姿势循环放慢：x 3s / y 6s（原来 1.8s / 3.6s）。
//   modules/pet-nest.js 的 ?v= 0.0.19 → 0.0.20、css/pet-nest.css 的 ?v= 0.0.9 → 0.0.10。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.77.0 (2026-10-26): 蛋阶段的「允许说话 / 允许插话」两个开关是灰的，但写清楚为什么。
//   用户点不动以为功能坏了 → 现在照顾弹窗里多一句「还颗蛋，说不了话，孵化之后就能用了」
//   + 还差多少成长值（按门槛常量算）。
//   modules/pet-nest.js 的 ?v= 0.0.20 → 0.0.21、css/pet-nest.css 的 ?v= 0.0.10 → 0.0.11。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.78.0 (2026-10-26): 修「刚领养的猫狗也被当成蛋禁言」。
//   原来的门是 stage<=0 → 猫狗刚领养（stage 0）也一句话不说，等 10 天升阶段才能开口，
//   跟用户定的「重新打开 App → 立刻说一句」直接冲突。
//   现在只把「蛋类 + 第 0 阶段」当真蛋禁言；猫狗第 0 阶段是活的，照说。
//   modules/pet-speech.js 的 ?v= 0.0.1 → 0.0.2。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.79.0 (2026-10-26): 修「抠完的图旁边残留色块」—— 真凶是六格串格，不是抠图精度。
//   用户实测：残留的色块「像另一格的宠物的一部分」（第三张图里那块蓝的就是邻格鸟的尾羽）。
//   根因：AI 画六格没对齐 + 宠物越出自己那格 → 邻格的东西被切进本格。
//   改法：modules/pet-image.js 改成【按格处理】——每格单独抠（自己的背景色、从自己的四边泛洪）
//   + 只留本格主体（连通域删除外来碎片）+ 主体挪到格心 + 切图范围收小 8%（宠物顶到边的那侧不切）。
//   抠图算法本身也重写：多色背景 + 局部参考生长 + 多遍递增容差，
//   安全网从「画面还剩多少不透明」改成「宠物本体有没有被啃」（12% 底线会误杀只占 9.7% 的小宠物）。
//   modules/pet-image.js 的 ?v= 0.0.2 → 0.0.3。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.80.0 (2026-10-26): 小窝里的 6 格姿势动画再放慢 —— 每 3 秒换一张。
//   用户提「还是快了，改成每 3 秒换一张」→ pn-frame-x 3s → 9s、pn-frame-y 6s → 18s（一轮 18 秒）。
//   css/pet-nest.css 的 ?v= 0.0.11 → 0.0.12。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.81.0 (2026-10-26): 桌宠菜单加「喂食 / 摸摸 / 陪玩」三个快捷照顾。
//   用户提「这些还得点进宠物屋才做得到，太麻烦」→ 点桌宠弹出的菜单里直接能照顾，
//   走的是同一份 care()，喂食照样扣粮食、宠物照样会自己开口说一句。
//   index.html 的 #pn-desktop-pet-menu 里多了三个 button + 一条分隔线,
//   modules/pet-nest.js 的 ?v= 0.0.21 → 0.0.22、css/pet-nest.css 的 ?v= 0.0.12 → 0.0.13。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.82.0 (2026-10-26): 全局通知 toast 整个换掉 —— 【屏幕居中 + 宠物屋皮肤 + 停 5 秒】。
//   用户提「这个全局弹窗本来就很简陋我早就看不惯了」→
//   不再单独给宠物屋做一套（那样全应用还是老样子），直接把全局 toast 换掉，全应用都受益。
//   老样子：顶部 top:12px + 白色胶囊 + 停 3 秒 + 超过 25 个字就截成「…」（宠物的话被砍掉半句）。
//   现在：居中、奶油渐变皮肤、停 5 秒、截断放宽到 140 字、按类型上色、深色模式跟着走。
//   index.html 的 ?v=：modules/ui-modals.js 0.0.36 → 0.0.37、css/features-3.css 0.0.36 → 0.0.37。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.83.0 (2026-10-27): 宠物屋「每日换装」的三个洞一起补上 + 六格留白。
//   ① 蜕变提示词以前【收了 subject 却一次没用】→ 发出去的只有「只改这一处」，
//      模型压根不知道今天该穿什么 → 界面上写着「抱着小水壶」，画出来还是原来那只（用户实测）。
//   ② 每日换装以前只给灵宠蛋（鹦鹉、猫狗直接跳过），而且只有一个全局守卫
//      → 一天只有「最早领养的那只」能换。现在所有种类都换，守卫改成每只一个 key。
//   ③ 生图提示词从「每格塞满」改成「宠物只占格子 75%、四周留白」→ 耳朵尾巴不再画进隔壁格，
//      本地切图就不会再削掉它们（用户 2026-10-27 定的：还是六张，动作数不改）。
//   ④ 换装改成【衣服 + 道具一起换】：当天聊不到东西时按「天 + 种子」兜底挑一个道具。
//   ⑤ 自动换装和手动「换个模样」分开计数（自动的不再吃掉手动名额）。
//   ⑥ 顺带修：petView 以前不带 seed → 界面显示的穿搭和提示词算出来的是两套。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.22 → 0.0.23、modules/pet-image.js 0.0.3 → 0.0.4。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.84.0 (2026-10-27): 影院两个用户实测的问题。
//   ① 影院里想聊天 → 「主 API 没配好（地址 / API Key / 模型缺一个）」。
//      真因：影院跑在 iframe 沙盒里，沙盒只加载了 7 个文件，【没有 api-endpoint-presets.js】
//      → 沙盒里没有 resolveApiSlotConfig，自己的库里也没有 apiPresets 表 → 拿不到主 API 配置；
//      而宿主传过去的 payload 里同样没有它。
//      修法：宿主用 resolveApiSlotConfig('main') 实时解析（预设模式下 state.apiConfig 里的
//      地址/密钥本来就被清空了，不能直接读），随 payload + 补发消息交给沙盒。
//   ② 一集短剧看完【第一次不总结单集剧情】，再放一遍才总结。
//      真因：摘要只有一条通道（pendingSummary），requestEpisodeSummary 抢不到就【静默放弃】；
//      而 2026-10-23 新加的「此刻画面」实况每 30 秒就占一次这条通道，短剧一集才 1~2 分钟，
//      播完那一刻正好撞上 → 这一集的单集剧情被扔了。失败时还会照样推进 seriesLastEp，
//      状态条写着「看到第 N 集」而库里根本没有这一集。
//      修法：单集总结改成【等】通道（最多 25 秒）；播完那一刻主动作废在途的「实况」让路；
//      失败不推进 seriesLastEp，且记忆面板上显示「第 N 集没总结出来」。
//   index.html 的 ?v=：modules/cinema-room.js 0.29.3 → 0.29.4、modules/cinema-live.js 1.9.7 → 1.9.8、
//   modules/cinema-chat.js 0.0.1 → 0.0.2；cinema-sandbox/index.html 里那三个也一起对齐。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.85.0 (2026-10-28): 影院「陪聊接不上话 / 导出丢剧情 / 长片卡住」三件一起修。
//   起因（用户实测）：看一部长剧，5 分钟时总结了剧情，然后 Live 断了重连 —— 视频模型回来了，
//   影院里主 API 聊天却接不上话；主 API 在影院里【没有外面聊天框的上文记忆】；
//   导出剧情记忆后【长期记忆里没有内容】，之前的也白看了；退出再进影院剧就卡住放不动；
//   出错退出来以后【外面也不能聊天】，只有大退才恢复。
//   ① 陪聊零上文（真因：影院跑在 iframe 沙盒里，沙盒只加载 7 个文件 —— 没有 message-store.js
//      / memory-summary.js / settings-presets.js / ai-response.js，外面的一切它都算不出来）。
//      修法：宿主算好【外面聊天框的历史 + 长期记忆 + 主聊天提示词预设】发给沙盒
//      （cinema:init 补发 + cinema:needContext 每次发消息前问一次），沙盒照单全收。
//   ② 导出只落最后一块（真因：沙盒里的 db.chats 是【假的】 —— 它只把 longTermMemory 的
//      最后一条 postMessage 给宿主，前面几条全丢；而导出紧接着把全部行从库里删掉）。
//      修法：新增显式通道 cinema:exportMemory —— 沙盒把【全部】chunk 发给宿主，
//      宿主写进真实长期记忆并回 ack，沙盒【收到 ack 才清账】，没写成功一行都不删。
//   ③ 影院里说的话不落主聊天历史 → 新增 cinema:chatMessage，宿主用 messageStore 写进去。
//   ④ 长片卡住（真因链：Live 推帧【完全没有背压保护】，连接一卡浏览器就无限缓冲待发帧；
//      服务端 goAway 之后还在猛推帧，把重连用的存档点撑爆）。
//      修法：bufferedAmount 超 2MB 就丢帧并告诉用户；goAway 立刻停推帧，重连成功再恢复。
//      另外大文件提示改成说实话（会「播一截就卡住」+ 建议走短剧库流式播）。
//   ⑤ 退出影院后「外面也不能聊天，只有大退才恢复」（真因：影院那个 iframe 是
//      position:fixed + inset:0 + z-index:2147483647 —— 整个屏幕都在它下面，
//      连外面顶栏和「再点一次退出」那个按钮都在它底下；而外面收掉它的唯一途径
//      = 影院发一条 cinema:closed，那条消息只要没送到（影院退出流程中途抛异常 /
//      影院页被重载 / 影院页崩了），整个 app 就被一个黑框盖死，外面点哪儿都没反应）。
//      修法：① 房间在 documentElement 上挂 data-cinema-room-open="1"；
//      ② 外面每 700ms 直接读 iframe 的 DOM（同一个站，读得到），标记没了就自己收掉；
//      ③ 影院页 pagehide 时也补发一条 cinema:closed（覆盖「影院页被换掉/重载」）。
//   index.html 的 ?v=：modules/cinema-room.js 0.29.4 → 0.31.0、modules/cinema-live.js 1.9.8 → 1.9.9、
//   modules/cinema-chat.js 0.0.2 → 0.0.3、modules/live-client.js 0.4.0 → 0.4.1、
//   modules/cinema-room.css 0.38.1 → 0.38.2；cinema-sandbox/index.html 里那几个也一起对齐
//   （沙盒的 live-client.js 以前还挂着一个 ?v=0.1.0 的老缓存键，这次一并对齐）。
// v0.2.86.0 (2026-10-28): 宠物屋三修（用户 2026-10-28 实测三连报）
//   ① 每日换装没换衣服也没道具：蜕变提示词里「按今天这身重画」那句被
//      "Additional detail to add: ..." 分支整条替换掉了 → 模型拿旧参考图照抄。
//      修法：那句永远保留，再加一句点名六格都要有道具。
//      另修「道具全网都是小碗」：关键词表里大半是泛词（吃/饭/饿/喝/睡/冷/热…），
//      谁的一天都有 → 全都命中「一只小碗」，而同分时又按【中文名】排 → 全体第一个都是小碗。
//      修法：泛词命中不算数 → 走【天+种子】兜底（每人每天都不一样）。
//      ⚠️ 判据是「这个词泛不泛」，不是「关键词有两个字以上」——
//         「听了一首歌」的"歌"、「读了一本书"的"书/读"都是单字，可那恰恰最该命中。
//   ② 宠物说的话不落进聊天框：window.renderChatMessages 全项目根本没定义
//      （真正渲染聊天的是 window.renderChatInterface）→ 那个 typeof 判断永远为假
//      → 话写进库了但界面从不重绘 → 必须退出聊天框再进才看得见。
//      修法：改调 renderChatInterface(chatId)（保留 renderChatMessages 兜底）。
//      另修：启动时 state.activeChatId 还没设 → 一句都没写进任何会话
//      → 新增 mostRecentChat()，按 lastMessageTimestamp 落到最近聊过的会话。
//   ③ 桌宠太小：桌面 78px → 98px、手机 66px → 83px（用户要 20~30%，取中值 25%），
//      尺寸统一走 CSS 变量 --pn-desktop-pet-size，要调只改那一个值。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.23 → 0.0.24、modules/pet-image.js 0.0.4 → 0.0.5、
//   modules/pet-speech.js 0.0.2 → 0.0.3、modules/proactive-wake.js 0.2.15 → 0.2.16、
//   modules/in-app-proactive-patrol.js 0.2.17 → 0.2.18、css/pet-nest.css 0.0.13 → 0.0.14。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.87.0 (2026-10-28 下午): 宠物屋服装库重做（用户「像奇迹暖暖那样的娃衣一堆堆」）
//   ① 衣服 BEAST_OUTFITS 20 → **72 件**，6 个系列（甜品/童话/星际/国风/海洋/魔法萌）各 12 件，
//      全部重写成"娃衣"风格；原来 200 只宠物平均每 10 只就撞同一件（最热 16/200），
//      现在最热 8/200，且连续三天基本不重样。
//   ② 道具新增 **40 件"每日造型款"**（带 series 标签）；旧的 43 件日常道具保留 ——
//      它们只从「当天记忆里挑出来」那条路出现（用户明确要"道具服饰在记忆里匹配"）。
//   ③ 兜底挑道具时按【衣服的系列】挑 → 没聊东西的日子 = 衣服+配套道具一整套（暖暖式套装感）。
//   ④ 新增 sameItem() → 衣服和道具不会撞成同一件东西。
//      → 「一块小磨刀石」「一块小砖头」这类日常杂物不再出现在服饰描述里（用户反馈）。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.24 → 0.0.25。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.88.0 (2026-10-28 下午): 生图配色跟参考图走（用户「玫红色想保持住」）
//   参考图一直是【上一次生成的那张】(row.assetRef 链式往前滚)，不是第一次破壳那张。
//   真正把颜色拉回去的是提示词: 幻兽配色领养时就定死(BEAST_PALETTES 16 选 1)，
//   每次请求都硬写 "with deep berry purple fur"，跟参考图里的玫红打架
//   (而 buildEvolvePrompt 第一句又要求 "same colors") → 颜色在紫黑↔玫红之间反复漂。
//   修法: 有参考图(蜕变) → 不写死配色，改成 "in exactly the same colours as the reference image"；
//         没有参考图(首次生成) → 照旧写盲盒配色；羽化(终形态)例外，本就该换配色。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.25 → 0.0.26。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.89.0 (2026-10-29): 家庭影院「进备份」的漏洞 —— 立绘/背景是 Blob, 一律被压成 {}。
//   起因（用户原话）：「发现一个问题，家庭影院记录是不是没进备份？」
//   查出来的事实：宿主主库 6 张影院表里两张带二进制 ——
//     cinemaChars { id, image: Blob }  ← 人物立绘 + 房间背景
//     cinemaBlobs { id, file: File }   ← 影片本体
//   备份是 JSON.stringify 出来的 → Blob/File 一律被压成 {} ⇒ 立绘整个丢掉。
//   修法：① 立绘/背景导出时转 base64 dataURL，导入时还原成 Blob（位置/大小照旧）；
//        ② 影片本体不进备份（太大，base64 会撑爆手机内存）—— 元数据/进度保留，
//           换设备后重新加一次文件；导入时老备份里的空壳 {} 会被清掉，
//           免得 createObjectURL({}) 抛异常。
//   6 条导出链路（分片ZIP/流式/传统Blob/选择性/GitHub分片/GitHub大数据）都接上了，
//   4 条导入链路（整库/选择性/高级合并/GitHub恢复）都接上了。
//   ⚠️ 还原 Blob 要 await blob.arrayBuffer()，那不是 IDB 请求 ——
//      在 Dexie 事务里 await 会让事务提前提交，所以还原放在事务【外面】做。
//   index.html 的 ?v=：modules/backup-import-export.js 0.0.39 → 0.0.40。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.91.0 (2026-10-29): 影院「越看越烫 / 一句剧情总结都没写 / 十五分钟闪退」真修法。
//   起因（用户原话）：「本地视频看的时候越看手机越烫，看了十分钟动漫一句剧情总结都没写，
//   最后十五分钟左右浏览器崩溃闪退」「以前放这种动漫不会闪退的」。
//
//   ⚠️ 上一版（本地没发出去的 v0.2.90.0）方向【错了】：当时以为是"传太多画面"，
//   于是把帧率降到 0.2 FPS、长边砍到 512。用户当场反驳：
//   「从一开始就是一秒一帧没变过，刚写好时放一集根本不会发热闪退」
//   —— 对，1 FPS 从来没被改过，而"刚写好"的那版是稳的 → 差异变量不在帧率。
//
//   【对照实验证实】探针 _reports/pet-test/probe-cinema-before-after.cjs
//   把真的 cinema-live.js + live-client.js 装进 Node vm（假时钟 + 假 WebSocket +
//   真串行 turn 队列），15 分钟秒级跑完，同一份代码只切实况通道开关：
//                        帧数   上行    turn   摘要写进   单turn最多帧  输入token累计
//     BEFORE 线上版        902  79.3MB   28       0 段        899 帧      3351K
//     AFTER  现在版        902  79.3MB    7       7 段        119 帧       165K
//   → 帧数/上行【完全一样】→ 降帧碰不到任何差异变量。
//   → 真凶 = 2026-10-23 d0f41e1 引入的「此刻画面」实况通道：
//       Live 的 turn 是【串行队列】，实况每 30 秒占一个 turn；
//       而每个 turn 都要重读会话里累积的全部帧（官方：视频输入 258 token/帧），
//       会话窗口只有 128,000 token → 实况把摘要挤到后面排队 141~173 秒
//       → 撞 90 秒超时 → 【一句剧情总结都没写】；
//       累积帧涨到 899 帧 = 单 turn 输入 232K token → 早就超了窗口
//       → 重连还带 resume handle 继承爆掉的上下文 → 重连风暴 → 狂热 + 闪退。
//
//   【改了什么】
//     · 【取消「此刻画面」实况通道】—— Live 的 turn 队列只留给剧情摘要；
//     · 帧率画质【一律不动】：1 FPS / 长边 768 / JPEG q0.6（用户明确要保画质）；
//     · 长剧摘要 5 分钟 → 2 分钟一段；内容下限 80 字 → 50 字；
//     · 每次摘要截【一张】画面给主 API，【阅后即焚】（只在内存，请求发完就烧，
//       不落库、不进备份、不进导出、不进草稿，恒定最多一张）；
//     · 【每次摘要尝试之后】换干净会话（成功失败都换）—— 单个 turn 的输入
//       永远只有这一段的量（2 分钟 @ 1 FPS = 120 帧 = 30,960 token = 预算 24%），
//       永远不撞 128,000 上限；失败也换是防止"累积帧涨→更慢→更失败"的恶性循环；
//     · 保留 v0.2.90.0 做对的部分：摘要超时 90s、失败在聊天框里明说 + 60 秒重试、
//       抽帧前先问背压、诊断日志写 localStorage。
//
//   index.html 的 ?v=：modules/cinema-live.js 2.0.0 → 2.1.0、
//   modules/cinema-chat.js 0.0.4 → 0.1.0；cinema-sandbox/index.html 里那两个也一起对齐。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.92.0 (2026-10-29): 宠物屋 —— 鹦鹉换装「只有徽章，没有新衣服」。
//   用户原话：「怎么我刚才更新了，鹦鹉只有徽章，没有新衣服」。
//
//   【真因】探针 _reports/pet-test/print-real-prompt.cjs 把【真正发出去的提示词】打出来:
//   ① 六格姿态 + 布局全是【四足哺乳动物】的词:
//        "sitting with one front paw raised" / "curled up asleep" / "lying down"
//        布局那句还写着 "its ears, tail, paws and outfit"
//      → 让模型画一只【鸟】+ 抬前爪 → 它把鹦鹉画成毛球兽
//      → 人穿的衣服(草莓裙/小熊睡衣/绣花鞋)根本穿不上去
//      → 只会把「胸口别个小东西」画成一枚徽章 ⇒ 用户看到的正是「只有徽章」
//   ② 那 72 件衣服里, 鸟穿不了一批(裙/连体衣/鞋/袜/围裙),
//      还有两件是「胸口别个小东西」(薄荷糖/珍珠胸针) → 画出来也是徽章
//   ③ 道具表里一批写的是 "in its paws" → 鸟没有爪子 → 模型给它配上两只小爪
//
//   【改了什么】只动鹦鹉, 猫狗/幻兽一行不碰:
//   · pet-image.js: 六格姿态 + 布局按种类给 —— 鹦鹉用鸟的姿态
//     (站枝头 / 闭眼 / 埋头理羽 / 低头啄食 / 仰望 / 展翅),
//     布局改成 "its beak, head, wings, tail feathers and outfit";
//   · pet-nest.js: 新增 PARROT_OUTFITS(24 件, 6 系列各 4 件) ——
//     鸟穿得上的衣服: 领结/帽/围巾/斗篷/皇冠/花环/背带/披肩/斗笠…;
//   · pet-nest.js: 鹦鹉的道具 "in its paws" → "in its beak";
//   · pet-nest.js: 把宠物的 kind 传进 dailyLookFor / 生图入口
//     (鹦鹉按 kind 挑自己那套衣服 + 用鸟的姿态画六格);
//   · pet-nest.js: currentLook / 破壳那条路也传 kind ——
//     否则【名册写的衣服】和【图上画的衣服】不是同一套(2026-10-28 刚修过的老毛病)。
//
//   index.html 的 ?v=：modules/pet-nest.js 0.0.26 → 0.0.27、
//   modules/pet-image.js 0.0.5 → 0.0.6。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.93.0 ─────────────────────────────────────────────────
//   【本轮两件事】
//   ① 生图次数不再限制 3 次 —— 用户 2026-10-29 说「反正画多少自己掌握」
//      · pet-image.js: CFG.dailyLimit 3 → 0 (0 = 不限);
//        两处上限判断加 limit > 0 守卫 (limit=0 时不能当成「用满了」)。
//      · pet-nest.js: autoLookLimit() 0 = 不限;
//        maybeDailyRedraw 的 if (limit > 0 && used >= limit) ——
//        否则 limit=0 会把【自动换装】也一起卡死。
//      · 显式设上限 / 显式 budget 仍然拦得住 (机制没坏, 只是默认不限)。
//
//   ② 影院主 API 聊天走【谷歌原生直连】
//      · cinema-room.js (宿主): resolveMainApiConfig() 标 isGeminiNative;
//        新增 handleCinemaGeminiRequest() —— 用宿主已有的
//        toGeminiRequestData / getGeminiResponseText, 不另写一份;
//        消息监听加 cinema:geminiRequest 分支, 回 cinema:geminiResponse。
//      · cinema-chat.js (沙盒): 新增 callGeminiViaHost() ——
//        沙盒里没有 ai-response.js, 所以由宿主代打;
//        沙盒没有 toGeminiRequestData 时不再直接报错, 改走宿主代打。
//
//   index.html 的 ?v=：modules/cinema-room.js 0.32.0 → 0.33.0、
//   modules/cinema-chat.js 0.1.0 → 0.2.0、
//   modules/pet-nest.js 0.0.27 → 0.0.28、
//   modules/pet-image.js 0.0.6 → 0.0.7。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.94.0 ─────────────────────────────────────────────────
//   【本轮两件事】用户 2026-10-29 实测
//
//   ① 影院「live 断了怎么都重连不上 / 再进去看再久都不总结剧情」
//      · live-client.js: reconnect() 以前【不关旧 socket】——
//        connect() 里 self.ws = ws 直接覆盖了引用, 旧 socket 变孤儿,
//        但它的 onclose 还绑在同一个 self 上:
//          旧 socket 一关 → setupDone=false → 【新连接被判死】
//          → isReady() 永远为假 → 上层 waitUntilReady 超时 →
//            判定重连失败 → 再排一次重连 → 死循环
//          → 而且 isReady() 永远为假 → 摘要那条路每次早退 → 一句都不写
//      · 现在: 先把旧 socket 的回调摘掉, 再关掉它, 最后 this.ws = null。
//        (探针 _reports/pet-test/probe-live-reconnect.cjs 实锤)
//      · cinema-live.js: resetSession() 的 promise 以前没人接 →
//        失败时是 unhandled rejection 且【不会触发任何重连安排】;
//        现在接住它, 失败就按「重连」处理。
//      · cinema-live.js: live 长时间没 ready 时, 聊天区会明说
//        「Gemini Live 还没连上 —— 剧情要靠它整理, 所以现在还没写」
//        (以前是静默早退, 用户只看到「一句总结都没写」, 完全查不到原因)
//
//   ② 宠物屋「桌宠下方很长一个空间, 点到都会挪动宠物或弹菜单」
//      · 精灵是六格图集, 宠物只占格子中间一部分, 下面那截是透明的;
//        事件又绑在整个容器 #pn-desktop-pet 上 → 空白照样能点。
//      · 实测: 宠物可见高只占格高 50%~91%, 下方平均空出 9%~20% 格高,
//        再加名字标签 → 宠物下面近 30px 看不见但能点。
//      · 现在: 运行时用 canvas 量一次图集, 算出每帧的可见包围盒;
//        点的时候按坐标判, 点了空白就当没点。量不到就保守放行。
//
//   index.html 的 ?v=：modules/live-client.js 0.5.0 → 0.6.0、
//   modules/cinema-live.js 2.1.0 → 2.2.0、
//   modules/pet-nest.js 0.0.28 → 0.0.29。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.95.0 ─────────────────────────────────────────────────
//   【本轮】影院「只总结了第一段, 之后就再也没总结」(用户 2026-10-29 实测)
//
//   【为什么之前一直没抓住】tests/cinema-heat.test.cjs 第 6 节只断言
//     `segCount >= 1` —— 而用户的症状正好是「只有第一段」, >= 1 照样通过!
//   探针 _reports/pet-test/probe-cinema-stall-ab.cjs 在同一场景下:
//     线上版(origin/main) = 1 段  ← 用户的症状原样重现
//     修好后             = 2 段  ← live 能自己爬起来
//
//   【真因】重连 5 次失败后【彻底放弃】→ live 永远回不来
//     → isReady() 永远为假 → 剧情摘要一句都不写 (只留下第一段)。
//     诊断原文: 「连续重连 5 次仍失败，已停止自动重连。」
//
//   cinema-live.js 改了这些:
//     · scheduleReconnect: MAX_RETRY 用完不再 return 死掉, 改成每 60 秒继续重试
//       (提示只说一次, 不刷屏); 重连执行体抽成 attemptReconnect()
//     · 新增【摘要看门狗】: 每 30 秒检查 —— 摘要定时器丢了就补排,
//       live 停在 closed/error/idle 就安排重连
//     · resumeFrames: live 还没 ready 也要把摘要定时器排上
//       (iOS PWA 切后台必断 WebSocket, 原来这里直接 return → 定时器永远没了)
//     · enable() 失败不再 S.enabled = false (关掉 = 摘要每次早退 + 再也没人重连)
//     · onClientState: 补 error 状态分支 (连失败一次就永不重连的老毛病)
//     · tickStageSummary: 清掉已触发的定时器句柄 (看门狗据此判断定时器不见了)
//
//   index.html 的 ?v=：modules/cinema-live.js 2.2.0 → 2.3.0。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// ── v0.2.98.0 ─────────────────────────────────────────────────
//   【本轮】宠物屋「初始物种形象」（垫图）—— 2026-10-30 用户定的
//
//   【用户原话】
//     「我之前宠物系统的设计是每天换装的时候，拿头一天的图去垫图画新衣服新形象，
//       结果因为每次垫的图都有之前的衣服和形象，导致宠物的长相越画越不像了，
//       时间久了肯定更严重，我想改成以后用用户指定的形象去垫」
//
//   【真因】generateNewLook() 的参考图一直是【上一张生成的图】→
//     /images/edits 让模型在昨天那张上改 → 脸/花纹/衣服一层层叠上去 →
//     越画越不像，时间越久越严重。
//
//   【改法】新增「用户指定的初始形象」当【固定锚点】：
//     · pet-nest.js: DB 升到 v4, 新增 speciesImages 表(主键 petId)；
//       generateNewLook 优先拿它当参考图(拿不到才回退到上一张)；
//       设置页新增「宠物初始形象」那栏, 一只宠物一张, 可上传/更换/清除。
//     · pet-image.js: 新增 prepareSpeciesImage()（上传图居中裁方 + 缩到 640 + 转 PNG）；
//       参考图是【单人像】时提示词必须换（不能再说「参考图里有六个姿势」），
//       并加一句「只取物种/长相/配色, 忽略参考图里的衣服和背景」。
//     · ⚠️ 蛋还没孵出来时不用这张图（那时画的是蛋）。
//
//   index.html 的 ?v=：modules/pet-nest.js 0.0.33 → 0.0.34、
//   modules/pet-image.js 0.0.7 → 0.0.8、css/pet-nest.css 0.0.17 → 0.0.18。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// ── v0.2.99.0 ─────────────────────────────────────────────────
//   【本轮】读书屋 —— 旧版「一起读书」小浮窗整个重做（2026-11-01）
//
//   【用户原话】
//     「这个功能非常简陋，一个是界面又小又丑，二是我加载了一个二十四史以后
//       发现手机变得非常卡，发烫，说明不是懒加载的」
//     「搞成一个独立沙盒页面，像影院，宠物屋那样的，进去一个全屏读书屋，
//       有书架，点书架的书，打开全屏页面，背景上美化阅读图片，一次只加载一页，
//       然后留一个聊天窗口供我和AI随时讨论」
//
//   【卡 + 发的真因（实测，不是猜）】
//     旧版把【整本书】塞进 readingLibrary 的一条记录的 content 字段。
//     真 IndexedDB + 真 Dexie 实测（2000 万字 / UTF-16 38.2MB）：
//       db.books.update(id,{currentPage}) = 96~126 ms  ← 每翻一页搬一遍整本书
//       db.books.orderBy().toArray()       =  39 ms    ← 开一次书库搬一遍全库
//       同样一张表, 记录里【没有 content】时: update = 2 ms, toArray = 0 ms
//       split 切行 31.4 万行 → 常驻 ≈44.8MB, 整页 JS heap 307 MB
//     再加上「书库搜索框每敲一个字就重跑一次全库 toArray」（没有防抖）。
//
//   【改法】
//     · DB 升 v72：readingBooks(只有元数据) + readingPages(一页一条, [bookId+pageNo] 复合索引)
//     · modules/reading-storage.js：分页存储 + file.stream() 流式切页导入
//       （峰值内存 = 一页，不是 38MB）+ 旧书迁移
//     · reading-sandbox/：独立 iframe 沙盒（照抄影院那套），
//       书架大厅 + 全屏阅读室 + 背景 + 一次只渲染一页 + 下半屏固定聊天窗
//     · modules/reading-room.js 重写：宿主侧桥接 + AI 请求代打
//       （沙盒里没有 ai-response.js / utils.js，谷歌原生地址自己拼必然 404）
//     · 旧浮窗 DOM 全删（index.html 里 #reading-overlay / #reading-window /
//       #reading-content / #import-book-modal / #reading-library-modal）
//     · makeDraggable 从 reading-room.js 搬到 utils.js
//       （视频/语音通话的悬浮球还在用它，搬走免得以后再被改一次弄挂）
//
//   index.html 的 ?v=：modules/reading-storage.js 新增 0.1.0、
//   modules/reading-room.js 0.0.39 → 0.1.0、modules/init-db-schema.js 0.0.43 → 0.0.44。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.100.0 ───────────────────────────────────────────────
//   【本轮】读书屋第一批真机反馈修正 (2026-11-02)
//
//   【用户原话】
//     「首先是书架大厅，没看见返回聊天框的返回键，需要加一个」
//     「点开书页以后，那个返回书架的返回键位置不要放得太高，
//       这软件要在手机PWA上用的，要腾出时间显示栏的位置出来」
//     「兼容的小说文本格式不对，有的导入全是乱码」
//     「书架上的书不想看了没有删除选择」
//     「聊天默认提示框里写个史书看不懂的尽管问，又不是所有人都要看史书，
//       这个提示不要写」
//     「和AI讨论内容的时候，用的Minimax模型，连think思维链都全露出来了」
//     「书房共读聊天用的API支持哪些线路接口，要和主聊天一样支持
//       Openai兼容和谷歌直连哦」
//
//   【七处修正】
//     ① 书架大厅顶栏加「‹ 返回聊天」（原来只有右上角一个 22px 的 ×，没人知道那是回聊天）
//     ② 顶栏避让手机状态栏 —— env(safe-area-inset-top) 在【iframe 里】基本返回 0
//        （安全区是顶层文档的概念），改由宿主量出真值 → --rr-safe-top 下发沙盒
//     ③ 导入乱码 —— 原来用 new TextDecoder('gbk') 试，标签在部分浏览器直接抛异常
//        → catch 之后回落 utf-8 → GBK 小说整本乱码。
//        现在: BOM → 严格 utf-8 → 严格 gb18030 → 严格 gbk → 兜底 utf-8，
//        而且【头尾各取 64KB】（只看头的话，小说开头的版权页/目录全是 ASCII，
//        必然误判成 utf-8）
//     ④ 删除按钮 —— CSS 是 display:none（只在 .show-del 时显示，而代码从没加过那个 class）
//        → 按钮压根没渲染出来。现在常驻显示，34px + 🗑
//     ⑤ 聊天框提示语去掉"史书里看不懂的" → 通用文案
//     ⑥ MiniMax 思维链 —— 流式加状态机（<think> 标签会跨 chunk 断开），
//        收尾再走主聊天那套 cleanMinimaxResponseText；
//        prompt 里也写死"不要输出 <think> 和思考过程"
//     ⑦ API 线路对齐主聊天 —— 补上【角色独立 API】(chat.apiOverride)，
//        并且改成【每次实时解析】预设（原来缓存了一份，用户中途切预设不生效）
//
//   index.html 的 ?v=：modules/reading-storage.js 0.1.0 → 0.1.1、
//   modules/reading-room.js 0.1.0 → 0.1.1；沙盒页 + css/js 也 0.1.0 → 0.1.1。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.101.0 ────────────────────────────────────────────────
//   【本轮】桌宠「下面一条看不见的长条, 把聊天框按钮都挡住了」（2026-11-02）
//
//   【用户原话】
//     「聊天框的那个宠物桌宠虽然图片下方看不见东西，但是好像有很长一片区域在隐形
//       遮挡聊天框的其他功能，如果桌宠放右上，我甚至点不到右下弹出来的匹配表情包，
//       就是桌宠下方很长的遮挡区域在遮挡，挪开就能点了」
//     「不是层级的问题……就不能把这个区域改得和桌宠范围一样？哪怕挡也只挡那一点啊」
//
//   【真因（真实页面实测, 不是猜）】
//     #pn-desktop-pet 是 position:fixed, CSS 写死 right:14px + bottom:92px;
//     拖拽之后 JS 又写 style.left / style.top —— 两套定位【同时生效】。
//     绝对定位元素在 top+bottom 都指定、height 是 auto 时, 高度会被撑满整段
//     (CSS2.1 §10.6.4) → 容器变成一条从顶到底的透明长条:
//       实测 430x900 视口: 默认 98x106px  →  拖一次之后 98x673px
//     连带两个副作用:
//       · offsetHeight 变成几百 px → 拖动时 maxY = innerHeight - offsetHeight ≈ 0
//         → 桌宠一旦被拉长就再也拖不到下面 (用户说"放右上"就下不来了)
//       · 菜单/气泡是 bottom:100% 定位 → 长条一撑开, 菜单跑到屏幕外, 根本点不到
//
//   【改法】
//     ① pet-nest.js 新增 useLeftTopPosition(): 切到 left/top 定位时
//        把 right/bottom 明确清成 auto (拖拽前先切, 恢复上次位置也走这条)
//     ② css/pet-nest.css 给容器写死 height:fit-content —— 兜底,
//        即使 right/bottom 还在, 高度也只跟内容走, 永远不会被拉长
//     ③ 容器 pointer-events:none —— 容器盒子有多大, 就有多大一片看不见的地方
//        在替下层按钮挡鼠标; 现在只有【宠物图片 / 名字 / 菜单】能点
//
//   index.html 的 ?v=：modules/pet-nest.js 0.0.34 → 0.0.35、css/pet-nest.css 0.0.18 → 0.0.19。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ── v0.2.102.0 ────────────────────────────────────────────────
//   【本轮】宠物抠图：浅色宠物（淡蓝色那种）自己那块被抠成透明（2026-11-02）
//
//   【用户原话】
//     「如果宠物画出来是比较浅的颜色，比如淡蓝色，就很容易在抠图处理以后
//       出来的是透明的，就是宠物自身的浅色区域也被扣掉了」
//     「现在只要稍微画深色一点点就能正常抠」
//
//   【真因（合成图 + 真实代码实测, 不是猜）】
//     ① 泛洪的"局部参考生长"能跨过【平滑渐变】走进宠物内部。
//        宠物椭圆顶部那条软边按归一化半径算，在像素上宽达 40px，每步只差 0.5~1
//        → 任何容差都拦不住（实测容差 46→8、局部上限 26→6，浅蓝宠物每次都被吃光 99.5%）。
//     ② 本体保护网(far/near)是按【离背景色的距离】算的 → 浅色宠物整个不在网里
//        → 网子只护得住那几百个深色像素（眼睛）。
//     ③ 兜底「画面还剩多少不透明」以前【只在没有深色本体时才生效】
//        → 浅色宠物有眼睛 → 走另一条分支 → 这条兜底被跳过 → 宠物被吃光没人拦。
//
//   【改法（两处，都是最小改动, 没有重写算法）】
//     ① runCutPasses 的安全网：把「不许把画面抠空」这条提成【始终生效】
//        → 浅色宠物被吃光 → 整遍回滚 → cutout() 自动走保守重试 → 宠物保住。
//     ② 保守重试的倍数 0.7 → 0.5：0.7(=容差32.2) 还会啃掉色距 25~30 的浅色宠物
//        （实测浅紫只剩 72%、浅灰蓝只剩 66%）；0.5 → 12 种浅色/深色宠物全部 100% 存活。
//     容差本身【不动】（实测调小会直接换来背景残留：容差 12 → 残留 19.6%，8 → 60.7%）。
//
//   index.html 的 ?v=：modules/pet-image.js 0.0.8 → 0.0.9。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ============================================================
// v0.2.103.0 —— 读书屋真机两个 bug (2026-11-02)
//   ① 「找不到配置的 API，没法跟 AI 讨论」
//      根因: modules/reading-room.js 的 resolveMainApiConfig() 里
//            return global.resolveApiSlotConfig('main').then(function (cfg) { main = cfg; });
//      那个回调【没有 return】→ 整条 Promise 链 resolve 成 undefined →
//      下一级 .then(function (main) {...}) 收到 undefined → 一律 return null
//      → 报「主 API 没配好（地址 / API Key / 模型缺一个）」。
//      跟用户怎么配 API 完全无关 → 读书屋永远问不了 AI。
//      修法: 直接把 Promise 往下传, 别在回调里赋值。
//   ② 「只要点击输入框，屏幕就会异常放大」
//      根因: iOS Safari 聚焦【字号 < 16px 的输入框】会自动把页面放大
//            (iOS 10+ 不认 user-scalable=no / maximum-scale=1, 拦不住)。
//      读书屋沙盒里 #rr-chat-input / #rr-search 都是 14px → 必触发。
//      修法: 两个输入框字号 14px → 16px (跟主聊天 css/chat-ui.css 一致)。
//
//   index.html 的 ?v=：modules/reading-room.js 0.1.1 → 0.1.2；
//   reading-sandbox/index.html 里的 reading-sandbox.css 0.1.1 → 0.1.2。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ============================================================
// v0.2.104.0 —— 书架 UI 局部改造 (2026-11-02)
//   ① 卡片右上角常驻的 🗑 → ⋯ 三点菜单 (CSS 画的点, 不用素材)
//      点开是一张羊皮纸小卷轴, 里面只有两项: 更换封面 / 删除书籍
//      (删除沿用原有的 confirmDelete, 没重写删除逻辑)
//   ② 新增「更换封面」: 选图 → 压到最长边 420px 的 JPEG → 预览 → 确认 → 存进
//      新表 readingCovers (db v73) → 卡片封面当场更新, 刷新后还在
//      ⚠️ 封面单独一张表, 不塞进 readingBooks —— 那张表只放元数据, 塞 base64 会
//         让"开书架"把所有封面搬一遍 (跟当年"整本书塞一条记录"同一个坑)
//
//   index.html 的 ?v=：modules/reading-storage.js 0.1.2 → 0.1.3、
//   modules/init-db-schema.js 0.0.45 → 0.0.46、modules/init-data-protection.js 0.0.36 → 0.0.38；
//   modules/reading-room.js 0.1.3、reading-sandbox 那两个版本号不变。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// ============================================================
// v0.2.105.0 —— 修「整个 app 白屏起不来」(2026-11-03)
//
//   🔴 病根: v0.2.104.0 把封面表加成了主库的 db.version(73)。
//      给主库加版本号 = 触发一次 IndexedDB 升级。而 IndexedDB 的规矩是
//      「只要还有别的连接开着旧版本，本次升级就无限期排队」。
//      升级一被挡住，db.open() 就【既不成功也不失败】(pending)，
//      启动链里 await loadAllDataFromDB() 永远等不到库 →
//      showScreen('home-screen') 永远不执行 → 白屏。
//      pending 不算 error，所以控制台一条红字都没有，极难查。
//      实证: _reports/reading-room-test/diag-boot4.cjs
//            (无头 Edge + CDP，B 标签页 indexedDB 一直停在 720，dbReady 90 秒到不了 true)
//
//   ✅ 修法: 封面改到【独立数据库 ReadingCoversDB】(跟 PetNestDB / XSocialDB 一个路子)。
//           主库版本退回 72，这次的改动对它【零影响】—— 不升级，就不可能被挡住。
//           那个库还是懒建的: 没换过封面的人，IndexedDB 里根本不会有它。
//
//   🛟 顺手加了三道保险 (以后再遇到同类问题不会是纯白屏):
//       · init-db-schema.js: 监听 blocked → 控制台明确报「被别的页面挡住了」
//       · init-data-protection.js: 开库超过 20 秒没好 → 屏幕上弹提示 + 「重新加载」按钮
//       · init-data-protection.js: 磁盘上的库版本比代码新时自动跟进(否则 Dexie 抛 VersionError)
//
//   🧨 同一批里还修了个我自己刚引入的致命错误:
//      init-data-protection.js 里写了 global.markDbBlocked —— 这个文件里根本没有 global
//      这个标识符(它是别的文件 IIFE 的形参)，会直接 ReferenceError，一样白屏。
//      已改成 window.markDbBlocked。
//
//   🩹 顺手修掉一条会误导排查的老红字:
//      init-data-protection.js 的 wrapDatabaseOperations() 用了 Dexie.Table.prototype，
//      但 Dexie 4 的 CDN 构建里【没有 Dexie.Table】(实测那份文件里连这个字符串都搜不到)
//      → 每次启动都抛 TypeError，控制台留一条红字。功能不受影响，但下次排查"起不来"
//      会被它带偏。已改成没有 Table 就安静跳过。
//      (顺带: 用户旧控制台里【没有】这条红字，反证了 dbReady 从没变 true —— 即库没打开过)
//
// ============================================================
// v0.2.106.0 —— 书架卡片只留封面 (2026-11-03)
//
//   用户看真机截图后说: "封面图占全部不好看, 下面那行说明文字是否可以不要"。
//   ① 卡片去掉说明区(书名/字数·页数/进度条) → 整张卡片只剩封面图
//   ② 封面从 background-size:cover 改成 contain → 【整张封面完整显示, 不裁切】
//      (以前竖版封面被裁掉两边; 代价是图和卡片比例不同时四周会留白)
//      容器高度用 aspect-ratio: 3/4 定住 (常见书籍开本比例)
//   ③ 顶栏补上字数统计 —— 卡片说明区去掉后, 字数信息挪到阅读页顶栏
//      (新元素 #rr-book-stat, 挨着页码)
//
//   index.html 的 ?v=：reading-sandbox/index.html 里的
//   reading-sandbox.css 0.1.3 → 0.1.4、reading-sandbox.js 0.1.2 → 0.1.3。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// ============================================================
// v0.2.109.0 —— 修「竖屏在线短剧: 一集播完没总结 / 播一半 Live 重连 / 总结只有半截」(2026-11-04)
//
//   用户 2026-11-03 晚上实测 (家庭影院 → 在线短剧):
//   "这次的短剧是竖屏的, 一集播完第一次没总结剧情, 第二次播一半观影API重连,
//    最后总结的剧情就只有半截; 测试了一下, 好像横屏的在线短剧又可以正常总结剧情"
//
//   真因不是竖屏/横屏, 是【一集长度 vs 2 分钟的摘要间隔】:
//   短剧模式下长剧式的「每 2 分钟一段」阶段摘要一直在跑, 它同时干三件事:
//     ① 抢那条唯一的摘要通道 → 一集播完那一刻正好撞上在途请求 → 这一集白看
//     ② 和「每集单集剧情」写同一张表、同一个主键 (id="<剧名>#<ep>") →
//        段号跟集号都是 1,2,3… → 短集时段落摘要在集后发, 把这一集顶成半截
//     ③ 每次阶段摘要后 S._needFreshSession=true → 帧循环里 resetSession()
//        → Live 断线重连 → 会话里累积的画面全没了 → 这一集只剩尾巴
//   长集时阶段摘要在集中间发, 单集剧情后写能盖回来 → 看着就正常 (所以"横屏没事")。
//
//   修法 (modules/cinema-live.js):
//     · 短剧一律不跑长剧式阶段摘要 (scheduleStageSummary / tickStageSummary /
//       看门狗 三处都挡) —— 短剧的载体本来就只有「每集一条」
//     · 短剧改成【每集播完换干净会话】—— 换在集与集之间, 不在一集中间,
//       这一集的全部画面都在它自己那个会话里 → 总结完整
//     · 段落记忆在短剧模式下不落库 (最后一道保险)
//     · 单集总结失败 (Live 没连上) 不再静默丢弃 → 记忆页上显示红字
//   长剧一行没动 (阶段摘要照旧)。
//
//   新增回归: tests/cinema-series-summary.test.cjs (19 条)
//   index.html 的 ?v=：modules/cinema-live.js 2.4.1 → 2.4.2 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// ============================================================
// v0.2.110.0 —— 长剧「阶段摘要失败 → 那一段整段丢」 (2026-11-04)
//
//   用户追问: "长剧如果每 2 分钟换一次会话, 是不是也会丢失部分剧情"
//   实测 (探针 _reports/cinema-test/probe-series-summary.cjs, 让模型只吐 2 个字):
//
//   旧写法 (失败也换会话): turn 120(失败) → 252(重试) → 372 → 492, 只落【2 段】
//     第 1 次失败 → 换会话 → 画面全丢 → 重试是在新会话里发的, 模型看到的是
//     重试后那 60 秒的画面, 不是原来那 2 分钟的 → 【0~120 秒那段真的没了】。
//     而且重连那一轮还得等 Live 重新 ready, 重试被拖成一整轮 (252s)。
//   新写法 (失败不换会话): turn 120(失败) → 192(重试) → 312 → 432, 落【3 段】
//     第 1 次失败 → 【不换】→ 画面留着 → 60 秒后的重试还能看到同一批画面
//     → 那一段保住了 (重试写出来的是 0~192 秒, 含失败那段), 重试也不用等重连。
//
//   修法 (modules/cinema-live.js):
//     · runStageSummary 收尾: 【成功才换会话】; 失败不换 (画面留给重试)
//     · tickStageSummary 重试分支: 连着失败【两次】才强制换
//       (那才是 2026-10-29 要防的"帧一直累积 → turn 变慢 → 更容易失败"的恶性循环)
//     · 累积上限: 正常每段换 120 帧; 失败后多攒 60 秒 = 180 帧
//       (258 token/帧 ≈ 46k token, 窗口 128K) —— 仍在预算内
//
//   新增回归: tests/cinema-series-summary.test.cjs 第 ⑤ 组 (4 条)
//   index.html 的 ?v=：modules/cinema-live.js 2.4.2 → 2.4.3 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.111.0 —— 短剧「一集播完总结时 API 抽风 → 这一集白看」 (2026-11-04)
//
//   用户追问: "短剧如果一集结束剧情总结的时候API抽风, 没能总结起, 是不是就瓜起了"
//   实测 (探针 _reports/cinema-test/probe-series-summary.cjs, 让服务端不回话):
//
//   旧写法: 一集播完 → 要一条单集剧情 → 模型 90 秒不回话 → 超时
//     → 这一集在库里【直接没了】, 而聊天区一句提示都没有 → 用户以为看过了,
//       直到几集之后点「精炼」才发现素材不对。
//     而且就算之后重试, 画面也已经不在了 (失败就换会话) → 救不回来。
//
//   修法 (modules/cinema-live.js):
//     · 一集总结失败 → 【不换会话】(这一集的画面还留在 Live 会话里)
//       → 60 秒后自动重试一次 → 重试时模型看到的还是这一集 → 补得上, 不用重播
//     · 重试成功 → 才换干净会话 (下一集从零开始看) + 聊天区「✅ 第 N 集补记上了」
//     · 重试失败 → 聊天区「⚠️ 第 N 集还是没总结出来 —— 重播这一集就能补上」
//     · 换集了就放弃重试 (画面混了会串味), 并且要跟用户说清楚
//       · 重试【已经排好】时换集 → onSeriesEpisodeChanged 取消 + 清混在一起的画面
//       · 换集【早于失败被察觉】→ scheduleEpisodeSummaryRetry 一开始就放弃
//         (模型 90 秒不回话时用户先点了下一集 → 画面已经混了 → 重试没意义)
//     · 放弃重试时【不】换会话: 新一集已经播了一会儿, 换掉就把新一集的画面也扔了
//     · 重试成功 → 换会话时必须把【前情提要】喂回新会话
//       (走 resetSessionAfterEpisode, 不能只 resetLiveSession)
//       → 少这一步, 下一集开播时模型手里是空白的 → 下一集的单集剧情少了上一集的上下文
//     · 换集时清掉上一集的画面 → 下一集不会跟上一集串味
//       (实测: 清了 = 下一集那一回合只看到 90 帧; 没清 = 180 帧, 两集混一起)
//     · 四个失败点全部补上聊天区提示 (原来只有面板红字, 用户基本不会去翻那一页)
//
//   新增回归: tests/cinema-series-summary.test.cjs 第 ⑥⑦⑧ 组 (17 条)
//             tests/cinema-episode-summary.test.cjs 第 ⑦ 组 (5 条)
//   反向验证: _reports/cinema-test/reverse-verify-episode-retry.cjs (6 个用例全报红)
//   index.html 的 ?v=：modules/cinema-live.js 2.4.3 → 2.4.4 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.112.0 —— 本地上传的短剧「一集一个文件」: 每集各成一段 (2026-11-04)
//
//   用户问: "如果本地上传路径传的是不到两分钟一集的短剧, 那播放结束的时候会总结剧情吗"
//   用户定的规则: "多于两分钟的两分钟一总结, 低于两分钟的结束的时候一总结"
//
//   实测 (探针 _reports/cinema-test/probe-local-file-summary.cjs, 真模块 + 假时钟):
//   旧写法 (走长剧路线, 播完一刀切 60 秒门槛, 且补记后不重置 2 分钟窗口):
//     · 40 秒 × 1 个文件 → 落【0 段】(低于 60 秒门槛 → 整集丢掉, 一集白看)
//     · 90 秒 × 3 个文件 → 落【4 段】, 边界全跨集:
//         段1 = 文件1 全部(91 帧)   段2 = 文件2 的前 30 秒(27 帧)
//         段3 = 文件2 的后 51 秒     段4 = 文件3 的前 55 秒
//         且文件3 最后那 35 秒【直接丢了】
//   根因: 2 分钟窗口的起点 lastSummaryStartedAt 只有 tickStageSummary 的收尾会更新,
//     而"影片播完补记最后一段"走的是 runStageSummary 直调, 绕过了那个收尾
//     → 上一个文件的时长一直算进下一个文件的窗口里。
//
//   修法 (modules/cinema-live.js, onVideoEnded 的长剧分支):
//     · 判据改成看【这个文件本身有多长】, 不再一刀切 60 秒:
//         文件 < 2 分钟  → 这一轮就是一集 → 播完【必须】总结一次 (哪怕只有 40 秒)
//         文件 ≥ 2 分钟 → 长剧那套照旧: 每 2 分钟一段 + 播完剩下一截够 60 秒才补记
//     · 补记成功后重置 2 分钟窗口的起点 → 每个文件从零起算
//       → 一个文件正好一段, 互不跨集, 尾巴也不丢
//
//   新写法实测: 40 秒 × 1 → 1 段(41 帧)  |  90 秒 × 3 → 3 段(各 90/91 帧)  |  200 秒 × 1 → 2 段
//   长剧那套一行没动: 120 秒 × 4 → stage@120/240/360/480, 4 段落库。
//
//   新增回归: tests/cinema-series-summary.test.cjs 第 ⑨ 组 (8 条, 共 53 条)
//   反向验证: _reports/cinema-test/reverse-verify-local-file.cjs (2 个用例全报红)
//   index.html 的 ?v=：modules/cinema-live.js 2.4.4 → 2.4.5 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.113.0 —— 本地影片「作品名」分组 + 前情提要真的喂给模型 (2026-11-04)
//
//   用户问: "我想通过上传本地文件看动漫, 30 多分钟一集, 很多集 ——
//            怎么能做到放第二集的时候还有第一集的说明? 同一个作品可以保留前情提要吗?"
//   用户定的方案: 「添加影片时让我填一个作品名, 同名的共用底稿」
//
//   【原来】本地影片的底稿 key = 'film:'+chatId —— 同一个聊天里【所有】本地影片共用一份
//     → 换到完全不相干的另一部作品, 也会把上一部的剧情灌给模型 (串台)。
//     而且 CinemaLive 连「现在放的是哪个文件」都不知道, 存储层的影片记录也没有作品字段。
//
//   【改法】
//     · 存储层: 影片记录加 workName (非索引字段 → 不用升 db 版本)
//     · UI: 「添加影片」面板加作品名输入框 (可留空=不分组) + 下拉以前用过的
//     · CinemaLive: watchSession.workName + setWorkName(); 底稿 key 变成
//       'film:'+chatId+':'+作品名 → 同一作品共用一份, 不同作品各存各的
//     · 换作品时清掉上一部的内存素材 → 上一部的段落不会被灌进新作品
//
//   【顺带修的一个真 bug】(用户选的第二项)
//     「上次看到哪」(滚动锚) 和「手动精炼的前情提要」【从来没被喂给过模型】——
//     注入跑在【异步读库之前】(那时 seriesRecap 还是 null), 而且 injectSeriesRecap()
//     一进来就把 seriesRecapInjectPending 落闸 → 库读完后的那次注入已是空转。
//     实测: 库里明明有提要, 10 次注入一次都没有它。
//     改法: 加 _crossReading 标记, 库没读完不注入 (pending 也就不落闸)。
//
//   【顺带修的一个既有问题】换本地文件时聊天区刷「连接断开 / 已重新连接」
//     → disable() 里 close() 会同步触发 onclose → 上层排了一次自动重连
//     → 那个重连 2 秒后回来把刚连好的新连接顶掉。
//     改法: _userDisabled 在 close 之前置真 (live-client 自己的注释就写着
//     「主动关闭 → 不做自动重连」)。
//
//   实测 (探针 _reports/cinema-test/probe-local-file-summary.cjs):
//     同一作品 (某动漫,某动漫) → 换集那一刻模型拿到 上一个文件的第 2~5 段 + 锚
//     不同作品 (某动漫,别的片) → 换集后只带新作自己的第 1 段, 段号从 1 重数, 不串台
//
//   新增回归: tests/cinema-series-summary.test.cjs 第 ⑩ 组 (10 条, 共 61 条)
//   反向验证: _reports/cinema-test/reverse-verify-work-name.cjs (3 个用例全报红)
//   index.html 的 ?v=：cinema-live.js 2.4.5 → 2.4.6 / cinema-room.js 0.34.0 → 0.34.1
//                  / cinema-room.css 0.38.2 → 0.38.3 / cinema-storage.js 0.5.3 → 0.5.4
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.114.0 —— 宠物屋: 养了两只可以自己选哪只当桌宠 (2026-11-04)
//
//   用户问: "项目里有个宠物屋, 如果我养两只宠物, 可不可以自己选择一只宠物
//            显示在聊天框上做桌宠, 现在好像是默认第一只显示"
//   → 是的, 原来写死了。currentDesktopPet() 里就是 `st.pets[0]`,
//     而 pets 是 orderBy('createdAt') 排的 → 永远是【最早领养的那只】。
//
//   【改法】
//     · 存一个「选中的 pet id」(localStorage `petNestDesktopPetId`) ——
//       这是显示偏好不是宠物数据, 丢了也只是回落第一只, 不该为它升 db 版本
//     · 抽出纯函数 pickDesktopPet(pets, wantId): 选过且还在 → 那只;
//       否则回落第一只 (= 老行为)。选的那只被删了(饿满 3 天)会顺手清掉失效记录
//     · 照顾弹窗(点宠物打开)加一个按钮「让它当桌宠」——
//       已经是桌宠时变成「✔ 聊天框里就是它」并禁用; 还是颗蛋的不给选
//       (没有模样, 选了桌宠就是个空壳)
//
//   【顺带修一个「张冠李戴」】pet-speech.js 说话时不管是谁, 泡泡都画在
//   唯一那只桌宠身上。以前桌宠固定第一只, 看着还凑合; 现在能换了不判就是
//   「小白的台词冒在小花头上」。现在只有桌宠本人才冒泡泡, 别的改走 toast。
//
//   新增回归: tests/pet-nest.test.cjs 新增一节 (20 条, 共 564 条)
//   反向验证: _reports/cinema-test/reverse-verify-deskpet-choice.cjs (4 个用例全报红)
//   index.html 的 ?v=：modules/pet-nest.js 0.0.35 → 0.0.36、modules/pet-speech.js 0.0.3 → 0.0.4。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.115.0 —— 影院聊天「慢/收不到回复」: 加分段计时, 先定位再改 (2026-11-05)
//
//   用户实测: "在影院里聊天非常慢, 好多次都没有等到回复; 但同样的 API 出来影院回复就很快;
//             同样的网络条件和 API 渠道; 以前都聊得好好的, 今天改完才变"
//   还有一次: "回复了没显示在影院聊天里, 但出去落在了外面聊天框里"
//
//   【已经查清 / 排除的】(都是逐字对比真代码, 不是推测)
//     · 影院和外面的【请求体完全一致】: model / messages / temperature / top_p /
//       presence_penalty / frequency_penalty / stream:false —— 逐字段对过
//     · 外面也不是流式 (enableStreaming 默认 false, 用户也没开)
//     · 外面也不是走谷歌原生 (用户用的是官方 DeepSeek + OpenAI 兼容路径)
//     · 影院也没有走服务端代理 (沙盒里没有 ai-response.js, useProxy 恒 false; 外面也没开)
//     · 发请求之前的等待都有上限: 取宿主上下文最多 2.5s, 取配置有快照就立刻返回
//   → 也就是说【从代码静态对比里，找不到"影院比外面慢"的依据】。
//
//   【所以这一步只加计时，不改行为】—— 再猜下去就是瞎改。
//   每条回复如果【超过 8 秒】，聊天区会多一行:
//     ⏱ 这次等了 12.3s ｜ 取上下文 0.3s ／ 建提示词 0.1s ／ 准备配置 0.0s ／ API 11.9s
//     （提示词 3210 字, 历史 20 条）
//   正常快的时候不打印, 不刷屏。这一行能直接分开三种可能:
//     ① 取上下文慢 ② 建提示词慢 ③ API 本身慢
//
//   index.html 的 ?v=：modules/cinema-chat.js 0.2.2 → 0.2.3 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.116.0 —— 影院聊天「模型回 I'm having a hard time fulfilling your request」 (2026-11-05)
//
//   用户实测: 影院里要么等不来回复, 要么回一句
//     "I'm having a hard time fulfilling your request. Can I help you with something else instead?"
//     一出去（主聊天）聊就正常; 不需要播剧、不需要图。
//
//   【对照出来的原因】(跟读书屋横向比出来的)
//     读书屋复用影院同一份 stripInstructionSystem (reading-room.js:621),
//     所以"预设里的 JSON 指令剥不干净"两边风险一样。
//     但读书屋在提示词【最末尾】追加了「输出要求（必须遵守）」, 里面明写
//     "用普通段落说话…不要用 JSON、代码块或列表符号开头" (reading-room.js:648)
//     → 残留的 JSON 要求被压住 → 书屋正常。
//     影院原来只在场景块里说「用普通文字说话」, 【从没提过 JSON】→ 压不住。
//
//   【链条】预设里那句「必须输出 JSON 数组」没被剥干净（DROP_LINE_PATTERNS 只认
//     「严格遵守 JSON / thought_chain / "type": / ```json」这几种写法, 换个说法就漏）
//     → 模型同时收到「必须输出 JSON 数组」和「用普通文字说话」两条打架的指令
//     → 它直接放弃, 回那句英文。这也解释了为什么不是"卡", 而是很快回一句废话。
//
//   【修法 A】(用户 2026-11-05 选定)
//     ① DROP_LINE_PATTERNS 补上常见说法（必须…JSON / JSON 数组 / 输出…JSON /
//        按…格式输出 等）—— 反向验证: 退回旧名单时 5 种常见写法漏 4 种
//     ② buildSystemPrompt 在【所有块之后】追加「输出要求（必须遵守）」,
//        声明「覆盖上面的一切格式要求」「那些 JSON 要求一律作废」
//        —— 跟读书屋同一个做法, 最后一句说了算
//
//   新增回归: tests/cinema-chat.test.cjs ②-b / ②-c (7 条, 共 97 条)
//   反向验证: _reports/cinema-test/reverse-verify-json-override.cjs (2 个用例全报红)
//   index.html 的 ?v=：modules/cinema-chat.js 0.2.3 → 0.2.4 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.117.0 —— 删掉影院聊天那笔临时分段计时 (2026-11-05)
//
//   上一版 (v0.2.115.0 / a58f188) 为了定位"影院聊天慢"临时加了一段计时:
//   回复超过 8 秒就在聊天区打一行「⏱ 取上下文 x s ／ 建提示词 x s ／ API x s」。
//   后来定位到真因是【提示词里两条打架的指令】(v0.2.116.0 / 7d7cde2),
//   计时没用了 —— 用户要求删掉, 不留多余代码。
//   本次只删代码, 不改任何行为。
//
//   index.html 的 ?v=：modules/cinema-chat.js 0.2.4 → 0.2.5 (沙盒同步)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.118.0 (2026-11-05): 修「家庭影院看两集短剧 → 手机发烫」
//
//   【实测依据】用户 A/B/C 三组真机实测:
//     A 宿主单独开着          → 冷冰冰
//     C 影院沙盒单独看一集    → 冷冰冰
//     B 宿主里套着影院看一集  → 开始发烫 (再聊天更烫)
//   ⇒ 单边都不烫, 合起来才烫 ⇒ 成因是【宿主 + iframe 叠加】, 不是任何单边。
//
//   【这一版改的四处】
//   ① 宿主静默 (cinema-room.css + cinema-room.js + background-activity.js + pet-nest.js)
//      iframe 一开, 宿主 UI 整个 display:none (54 个全屏面板 + 约 20 条 infinite
//      动画 + 顶栏毛玻璃全停), 后台活动模拟 / AI 提醒扫描 / 无声智能保活
//      (含屏幕 WakeLock) / 桌宠换帧定时器 也一起停; 退出影院只恢复【进来之前
//      就在跑】的那些。
//   ② 沙盒里的 60fps 时间线探针整个删掉 (cinema-room.js)
//      —— 2026-10-08 查「点击→冻结」加的实验代码, 结论早拿到了, 探针却一直
//      在影院里自己跑一条 60fps 常驻循环 (12 个全局事件监听 + MutationObserver
//      + visualViewport)。诊断收集器 diagLogPush 保留 (Live 的硬数据还要它)。
//   ③ 环境光不再每次强制布局 (cinema-room.js)
//      采样 1.8s → 4s; 两次 getBoundingClientRect 改成几何缓存 (只在屏幕
//      真的变了才重算); 颜色几乎没变就不重写那整块 radial-gradient。
//   ④ 短剧每集那个【独立的前情提要 Live 回合】删掉 (cinema-live.js)
//      提要改成并进【这一集自己的总结指令】里 —— 内容一份没少 (压缩提要 +
//      最近几集原文), 只是以前分两趟送、现在一趟送完。
//      长剧(film)保持原样。
//
//   index.html 的 ?v=：modules/cinema-room.js 0.34.1 → 0.35.0、
//   modules/cinema-room.css 0.38.3 → 0.39.0、modules/cinema-live.js 2.4.6 → 2.5.0、
//   modules/background-activity.js 0.0.49 → 0.0.50、modules/pet-nest.js 0.0.36 → 0.0.37；
//   cinema-sandbox/index.html 里那三个也一起对齐。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//   新增回归: tests/cinema-series-summary.test.cjs ⑪ 组 (4 条, 共 65 条)。
// v0.2.119.0 (2026-11-07): Live2D 表情清单上限 16 → 64 + 调试台按钮名去重。
//   ① video-voice-call.js: AI 的表情清单原来只写前 16 个进 prompt —— 那是给
//      "一堆长英文 id"的模型省 token 的长度保险。现在模型的表情 id 是中文名
//      (闭眼 / 发火 / 哦嘴 …), 几十个也就几十个字, 不该被截断 —— 用户要全部能用。
//      64 只是兜底, 防止个别模型塞几百个表情把 prompt 撑爆。
//   ② live2d-manager.js: 调试台按钮 label 原来 `cn + ' ' + name`, 而 cn 找不到
//      映射时回退成 name → 中文 id 会拼成 "闭眼 闭眼"。现在同名只显示一次
//      ('cry' 这类有中文映射的仍显示 "流泪 cry")。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.82 → 0.0.83、
//   modules/live2d-manager.js 0.0.7 → 0.0.8。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.120.0 (2026-11-11): 视频通话 —— 面部表情 / 身体动作 拆成两组, 加转头 + 视线跟随 + 戳脸歪头。
//   ① live2d-loader.js 新增 getExpressionParamMap / resetParametersByScope
//      原来"恢复默认"是整份参数快照逐参数写回, ParamPose 也在快照里 →
//      切面部表情必然把手势卸掉, 切手势也必然把表情卸掉 (两者被硬性互斥)。
//      现在按参数作用域还原: 面部组只动面部, 动作组只动 ParamPose, 两组互不干扰。
//      契约: null = 整份还原(旧行为), [] = 什么都不做 (绝不能当成整份)。
//   ② video-voice-call.js 把表情清单按"exp3 里有没有 ParamPose"拆两组
//      (不按名字判断 —— 名字是人起的, 参数是硬事实), 指令新增 [[动作:xxx]]。
//      每轮: 动作先放下(除非这轮要换新的)、再比新的; 动作只生效一轮。
//      提示词分两段: 面部表情仍"每轮必须写一条", 动作改成"默认不写、语义匹配才写"。
//   ③ 新增 attachCallGazeDriver: 手指位置驱动 ParamAngleX/Y/Z + ParamEyeBallX/Y。
//      写法是"表情基值 + 偏移"(基值由 recapture 在表情写入后刷新), 所以表情不会被抹掉。
//      眼睛跟得快(9.0)、头跟得慢(2.6) → 先看再转; 抬手 300ms 后回正;
//      手指按着不动不回正 (手机上 pointermove 不再触发, 不能误判成松手)。
//      戳脸(脸椭圆判定, 放宽 1.35 倍) → 往被戳的反方向歪头约 7°, 保持 900ms。
//      应急开关: localStorage 'mavis-call-gaze' = 'off' / 'mavis-call-action-split' = 'off'。
//   ④ 戳脸 → 下一轮告诉 AI: 命中脸椭圆时记一条 pending, 组装请求时临时 push 一条
//      ※【真实发生】... 的 user 消息 (跟 callIdleNudge 一样【不写进 callHistory】)。
//      TTL 8 秒(戳完太久就不报, 免得 AI 突然说"你干嘛戳我")、冷却 10 秒(狂戳不会死循环)、
//      报过即清。主 prompt 加了第 6 条规则解释 ※ 标记, 否则模型会跟着写 (动作) 违反禁旁白。
//      ⚠️ 主 prompt 原「错误示例」里写着「[[动作:挥手]] —— 没有 [[动作:]] 这种开关」,
//      和 ② 直接用动作开关自相矛盾, 已改成 [[心情:开心]] 的示例; 白名单从三种改四种。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.83 → 0.0.85、
//   modules/live2d-loader.js 0.3.7 → 0.3.8。
//   新增回归: tests/_call-directives.cjs / tests/_call-gaze.cjs / tests/_call-scope.cjs /
//   tests/_call-poke.cjs。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.121.0 (2026-11-11): 视频通话底部外框换成不透明奶黄底板 + 三个小动物按钮。
//   ① 素材: assets/live2d-call/视频通话正式页按钮框.png 换成 1774x887 (比例 2.0),
//      奶黄底板中央 alpha≈254/255 → 挡住 Live2D 半身的下半截, 不再看着像"断腿";
//      四角 alpha=0 (透明) → 边缘融进背景, 不会出现白边。
//      ⚠️ 踩过的坑: 上传副本会被服务端转码成 JPEG (mimeType=image/jpeg), 透明通道丢失
//      → 渲染出来是一块带白边的矩形。合成必须用 *.asset.json 里 sourcePath 指向的原始 PNG。
//   ② 布局: .video-call-controls 从 flex 居中改成 aspect-ratio:2/1 + 绝对定位,
//      并且跟 #video-call-controls-frame 用同一套 width:380/max-width:92%/left:50%/bottom:0
//      → 两者永远重合, 素材在窄屏等比缩放不变形。
//   ③ 三个按钮图案已画进素材 → HTML 按钮退化成透明点击热区, 用百分比定位
//      (left 16.5%/40%/63%, top 30%, 21%x40%) 跟着素材一起缩放。
//      踩过的坑: 原来固定 px 定位, 窄屏上 max-width:92% 把容器缩到 358px 后热区错位 23px。
//   ④ 删掉 ::before 半透明玻璃底板 → 图层从 2 层减到 1 层, 比改动前更省
//      (顺带消除 backdrop-filter 被误开的风险 —— 它背后是 60fps 的 Live2D 画布)。
//   index.html 的 ?v=：css/video-voice-call.css 0.0.50 → 0.0.51。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.122.0 (2026-11-12): 视频通话底部外框整体上移 64px。
//   用户反馈"皮套的腿不够长, 按钮框太靠近底部" → 底板往上顶, 多挡住那截短腿。
//   ① #video-call-controls-frame 和 .video-call-controls 的 bottom: 0 → 64px
//      (两个盒子仍然完全重合, 按钮的百分比定位还是同一个坐标系)。
//   ② 状态胶囊 #video-call-status-text 跟着一起上移: bottom 230px → 294px
//      → 跟底板保持原来的 40px 间隙, 不会被底板压住。
//   index.html 的 ?v=：css/video-voice-call.css 0.0.51 → 0.0.52。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.123.0 (2026-11-12): 通话发烫优化 —— 气泡 DOM 上限 + 摄像头帧阅后即焚。
//   排查结论: #video-call-main / #voice-call-main 【两个气泡容器都是隐藏的】
//   (前者 CSS display:none !important, 后者 index.html 行内 style="display:none")
//   → 之前怀疑的 "语音通话 backdrop-filter: blur(10px)" 从来没生效过 (元素不生成盒子),
//     那条不是发烫原因, 已排除。
//   真正持续累积的是【DOM 节点】: 气泡一路 appendChild 到挂断才 innerHTML='' 清空,
//   每个节点还挂着长按监听器 → 通话越久内存越大 + GC 压力 → 手机发热。
//   ① 气泡 DOM 上限: 只保留最近 20 条 (video-voice-call.js 的 CALL_FEED_MAX_BUBBLES,
//      新增 appendCallBubble/trimCallFeed, 10 处 appendChild 全走它);
//      ai-response.js 的「重新生成回应」重渲染也改成只渲染最近 20 条。
//   ② 摄像头帧阅后即焚: trimCallHistory 里 delete entry.visionContent
//      —— 帧只属于产生它的那一轮, 以前每轮都重发一遍历史图片, payload 越滚越大。
//      现在每轮 payload 恒定最多 1 张图。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.85 → 0.0.86,
//                    modules/ai-response.js 0.0.57 → 0.0.58。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.124.0 (2026-11-12): 语音通话 AudioContext 复用对齐 (抄视频侧 v0.5.0 P26)。
//   排查"通话久了手机发烫"时发现: 视频侧早就改成"整个通话复用同一个 AudioContext",
//   语音侧却漏了 —— startVoiceCallAutoListening 每轮 listening 都 new 一个 AudioContext,
//   cleanupVoiceCallAudioAnalysis 每轮又 close 掉。
//   AudioContext 不是普通对象: 每 new 一个就拉起一个【实时音频渲染线程】
//   (Android 上还会触发音频设备重配置) → 等于每 10~20 秒创建/销毁一次音频线程。
//   改动 (五处, 全部与视频侧对称):
//   ① 新增模块级 voiceCallAudioSource (原来 source 是局部变量, 从不 disconnect)。
//   ② startVoiceCall: 在用户手势链路内预创建 + resume AudioContext (抄视频侧 v0.5.0 P27),
//      避免 iOS Safari 上 analyser 永远读到全 0 → "用户说话没人听"。
//   ③ startVoiceCallAutoListening: 复用已有 context (只在 closed 时才 new) + resume 兜底。
//   ④ cleanupVoiceCallAudioAnalysis: 只 disconnect source/analyser, 【不再 close context】。
//   ⑤ endVoiceCall: 统一 close 一次 + 清引用。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.86 → 0.0.87。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.126.0 (2026-11-16): 视频通话底部按钮框换云朵相框素材 + 铺满屏幕底部。
//   用户给了新的透明 PNG 相框素材, 要求"铺满屏幕底部, 彻底遮住下面那截"。
//   ① 素材正本 assets/live2d-call/视频通话底部框.png (1536x1024, 真 PNG 带 alpha,
//      四角全透明), 原样使用未改像素。
//   ② .video-call-controls 与 #video-call-controls-frame 一起从
//      width:380px / max-width:92% / left:50% / bottom:64px / aspect-ratio:2/1
//      改成 width:100% / left:0 / bottom:0 / transform:none / aspect-ratio:3/2
//      —— 两个盒子必须同参数, 否则按钮热区与素材错位。
//   ③ 三个按钮图案从旧合成图裁成独立圆形 PNG (btn-hangup / btn-model / btn-camera),
//      .control-btn 改百分比定位 (20% 宽 + aspect-ratio:1/1, top:29%),
//      left 17%/40%/63% → 水平间隙 11.7px。
//   ④ 素材底边不是平直 (y>96% 全透明) → 加 ::before 奶油色补色垫 (bottom:0, height:8%),
//      否则最底一行会漏出深色背景。
//   index.html 的 ?v=：css/video-voice-call.css 0.0.52 → 0.0.53。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.127.0 (2026-11-16): 视频通话表情重新自动回默认 (只在"下一次 AI 说话前"恢复)。
//   用户反馈"以前一轮对话结束会清掉上一句选的表情, 现在选了就再也不恢复"。
//   查 git 确认不是这次改岔的: P22 (9cc98b8) 做过每轮强制回默认,
//   e5cac19 (v0.5.0 P24) 按当时"要真人感、让 AI 自己判断情绪"的要求整段删除,
//   只剩一段注释占位 —— 之后 AI 几乎不会主动写 [[表情:恢复]], 体感就是表情卡死在脸上。
//   当时删它的另一条理由(「恢复执行层是空操作」)已不成立: P24 起恢复改走
//   canvas._live2dInitialParams 参数快照还原, P28 的 resetParametersByScope 也已就位。
//   ① 恢复时机 = 下一轮 AI 开始回应之前 (triggerAiInCallActionInner 内, 取 AI 配置之前),
//      与老设计一致 —— 不是 TTS 播完那一刻, 也不是每说一句就清零。
//   ② 只还原 face 组参数 (scope:'face' + getCallExpressionGroups().faceParams),
//      不碰 pose 组 —— 动作/手势每轮有它自己的放下逻辑, 不能被连带卸掉。
//   ③ 只有真的还原成功 (okBase) 才清空 lastAppliedExpression;
//      失败 (模型还没挂载等) 保留记录下轮再试, 避免一次失败=永久卡住。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.88 → 0.0.89。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.128.0 (2026-11-16): 取消闪退后的「正常启动提示」弹窗。
//   用户反馈"每次闪退以后都会弹出来一个丑丑的提示框", 不要了。
//   ① init-crash-recovery.js: showCustomAlert/alert 那段长文案弹窗删掉, 改为 console.log。
//      崩溃检测、心跳、快照、通话诊断记录(localStorage mavis-call-diag-v1) 全部不动 ——
//      只是不再打扰用户; 需要复盘时开控制台仍能看到同一份文字。
//   ② 数据安全提示不再打扰, 但"上次异常退出"依旧会 console.warn。
//   index.html 的 ?v=：modules/init-crash-recovery.js 0.0.37 → 0.0.38。
//   (init-crash-recovery.js 不在 URLS_TO_CACHE 清单里, 靠 ?v= 走 HTTP 缓存)
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.129.0 (2026-11-16): 聊天快捷功能按钮改造型 —— 图标下面带中文名。
//   用户反馈"下方那一堆快捷按钮长得都很抽象, 靠图标猜不出功能, 对新手不友好"。
//   根因实测: 21 个按钮被 flex 压到 **10px 宽**(容器 374px), 24px 的图标叠成一团;
//     而且容器(css/video-voice-call.css:697)是「横滑 + 隐藏滚动条」, 手机上又没悬停看 title。
//   ① 只改按钮自己: 54x50 圆角方块, 图标 22px + 下方 10px 中文名(name 由
//      modules/init-features.js 注入 data-fn-label, CSS 用 ::after{content:attr()} 显示)。
//   ② **容器一行没动**(用户明确要求: 后期美化会重排这排按钮, 不能改结构)。
//      DOM 节点/id/顺序/applyButtonOrder 自定义排序 全部原样。
//   index.html 的 ?v=：css/chat-ui.css 0.0.37 → 0.0.38、modules/init-features.js 0.0.46 → 0.0.47。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.130.0 (2026-11-17): 视频通话底部按钮框 = 黄色奶黄底板相框 (P27 那版) + 满宽贴底。
//   用户: 「还是不好看 ... 是那个黄色的啊」—— 先要的是最早那版相框, 我先误取成
//   更早的绿色花环素材 (d242135^), 用户当场纠正不是绿色是「那个黄色的」。
//   正解 = P27 那版不透明奶黄底板 (视频通话正式页按钮框.png, 1774x887, 比例正好 2.0,
//   三个小动物按钮画在素材里)。那一版之后被 P28 云朵相框顶掉, 现在换回来并放大铺底。
//   ① 素材裁边: 原图 1774x887 左右各有 4%~6% 透明留白 + 蕾丝尖角, 直接铺满屏幕
//      会在左右各留一条约 20px 的深色缝 (用户实机反馈「框两边还有缝」)。
//      新素材 视频通话正式页按钮框-满宽.png = 裁 x=111..1650 / y=58..843 → 1540x786
//      (比例 1.9593), 内容顶到 x=0/100%, 两边一条缝都没有;
//      代价是最外侧那几处蕾丝尖角被屏幕边缘切掉 (只裁掉 0..45 art px 的尖端)。
//   ② 盒子: width:100% + aspect-ratio 1540/786 (裁后原生比例, 不拉伸)
//      → iPhone11 (414 宽) = 414x211.3; 390 宽 = 390x199.1。
//      P27 当时 380 + max-width:92% 在 390 屏上实际只有 358.8x179.4。
//   ③ 按钮退回【透明点击热区】: 图案在素材里, HTML 只留百分比热区
//      宽 24.22% (素材里按钮直径 373 art px)、left 10.39%/38.25%/66.17%、top 22.27%。
//      实测 iPhone11 三个热区 100.27x100.27, 圆心 elementFromPoint 全部命中按钮自己;
//      390 / 360 宽屏同样 OK, 无 pageerror。
//   ④ 底边: 裁后实体铺到 95%, 下面只剩一排点状花边 → ::before 垫素材同色奶油
//      (#fcf1cb = 252,241,203, bottom:0 / height:5% / 左右 0) 让底板铺到屏幕底边。
//      实测最底一行 x=0..413 全是 252,241,203 (无漏底)。
//   ⑤ #video-call-status-text bottom 294 → 200 (iPhone11 框高 211.3)。
//   ⑥ 上一轮误加的绿色花环素材 (视频通话按钮框-花环.png) 已从仓库删掉, 没用过别找它。
//   index.html 的 ?v=：css/video-voice-call.css 0.0.53 → 0.0.54。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.131.0 (2026-11-17): 桌面第二页的 X 应用删掉, 换成「图书馆」→ 一起读书。
//   用户: 「主聊天屏幕第二页有个X, 帮我把这个X相关的代码删了, 这个按钮换成图书馆,
//          然后把共读的热点链接上, 点这个按钮就进入一起读书」
//   ① X 其实是死入口: 那个小部件 onclick="showScreen('x-social-screen')",
//      可是 index.html 里【根本没有 id="x-social-screen" 这个屏】, 点了什么都不会发生。
//      删掉的东西 (全仓库已无 x-social / icon-img-x / homeAppX 残留):
//        · index.html 页2 的 X 小部件 (onclick + img#icon-img-x + data-lang-key="homeAppX")
//        · modules/translations.js 两处 homeAppX ('X')
//        · modules/chat-list.js 里 "if (screenId === 'x-social-screen') renderXSocialScreenProxy()"
//        · modules/qzone.js 里的 renderXSocialScreen 空壳 + 两个 window 代理
//      说明: init-db-schema.js / reading-storage.js 里提到 "XSocialDB" 只是注释里的举例,
//            不是代码, 没动。
//   ② 新按钮: 同一个位置 (页2 右侧 app-subgrid) 换成「图书馆」
//      图标 = 书本 SVG, img#icon-img-library 留空 (跟其它小部件一样可由主题换图),
//      data-lang-key="homeAppLibrary" (中文 图书馆 / 英文 Library),
//      onclick="openReadingRoomFromHome()"
//   ③ 共读热点接上: modules/reading-room.js 新增 openFromHome()
//      · 有当前聊天 → 直接 open(), 跟聊天里那颗「一起读书」完全同一条路
//      · 没有当前聊天 (回聊天列表时 state.activeChatId 会被置空) →
//        拿 lastMessageTimestamp 最新的那条聊天当读书对象, 只作 override 传给 open(),
//        【不改 state.activeChatId】(桌面不该被某个聊天污染);
//        一条聊天都没有 → showToast 提示, 不硬开。
//      · closeSandbox 里把 override 清掉, 免得下次从聊天进来还用上一个角色。
//      · currentChatObject / currentChatPayload / sendInit / open 四个函数加了 override 参数。
//      实测 (无头 Edge 414x896, file:// 真实 index.html):
//        图书馆 label/图标/onclick 都在, 老 X 的 img 与 lang-key 都不存在, pageerror 0;
//        没有聊天时点 → 不创建 iframe, 不抛错;
//        有聊天时点 → #reading-sandbox-frame 出现 (src=reading-sandbox/index.html?v=0.1.1),
//        ReadingRoom.isOpen() = true; 关掉后 iframe 移除, isOpen 变 false。
//   index.html 的 ?v=：modules/translations.js 0.0.36→0.0.37、modules/chat-list.js 0.0.36→0.0.37、
//                    modules/qzone.js 0.0.36→0.0.37、modules/reading-room.js 0.1.4→0.1.5。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.132.0 (2026-11-17): 外观设置里给「图书馆」补图标槽位, 老库残留的 X 槽清掉。
//   用户: 「推送后才发现, 图书馆的美化图标在外观设置里没有槽位, 外观设置里还是X,
//          所以换不了图标, 你帮我给图书馆在外观设置里弄个上传美化图标的坑位, 把X的删了」
//   根因: 外观设置的图标槽位不是固定清单, 而是遍历 state.globalSettings.appIcons 的 key ——
//        老 DB 里 appIcons 还留着 "x" (v0.2.131 只是把桌面那个 X 小部件换掉了, 没动图标字典),
//        而新键 "library" 从来没进过老库 → 结果就是 X 槽还在、图书馆没坑位。
//   ① modules/utils.js 的 DEFAULT_APP_ICONS: 把 'x': '' 换成 'library': ''。
//   ② modules/appearance-theme.js 的 appLabels: 'x': 'X' 换成 'library': '图书馆'
//      (槽位标签就是这个表给的, 不改的话新槽会显示成 "Cphone")。
//   ③ modules/init-and-state.js: appIcons 与默认值合并之后做一次归一 ——
//      delete appIcons.x; 缺 library 就补一个空值。每次启动都做, 所以老库一开就干净;
//      用户之后随便改个设置就会把清洗结果一起写进 DB。
//   实测 (无头 Edge, 真 IndexedDB): 先往库里塞一份"老库"(appIcons.x 带一张已上传的图,
//      没有 library), 重载后 state.globalSettings.appIcons → hasX=false / hasLibrary=true;
//      DOM 上 #icon-img-library 在、#icon-img-x 没了; 真跑 renderIconSettings() 渲染出 24 个槽,
//      顺序里 library 正好落在原来 x 的位置, 且不含 x; pageerror 0。
//   index.html 的 ?v=：modules/utils.js 0.0.82→0.0.83、
//                    modules/appearance-theme.js 0.0.87→0.0.88、
//                    modules/init-and-state.js 0.0.84→0.0.85。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.133.0 (2026-11-18): 视频通话里兽耳自己扇动 (一上一下), 不再靠模型物理。
//   用户: 「耳朵要能自己一上一下地摆」(兽耳四层已落地, 但摆在 330 里纹丝不动)
//   根因: 模型耳朵的物理接的是 ParamBreath / ParamMouthOpenY, 这两个参数在 moc3 里范围是
//        0~1 和 0~0.64, 默认值不在中点; Cubism 物理归一化围绕默认值算, 值 0 被当成满幅负输入
//        → ParamEarSway 被永久钉在 −1.000 (−30°) 纹丝不动 (实测 12 秒)。
//        (模型侧已删掉这两个输入, physics.scale 6/7 → 1.2, 已随模型包更新)
//   但光修模型还不够: 330 里 pixi 自己的呼吸幅度只有 0.007、头部微动 ±0.1°, 推不动耳朵。
//   → 改成在 live2d-loader.js 里直接驱动: 在 beforeModelUpdate 里写 ParamEarSway,
//     曲线 (1−cos)/2 × 1.0, 周期 2.2 秒, 峰值 1.0 = 30°, 只往下压不回弹过头;
//     白毛 ParamEarFluffSway 按 ×1.15 跟随。
//   时机是关键: beforeModelUpdate 在 coreModel.update() 之前, 此时写入才进几何;
//     在 ticker 里直写会被每帧末尾的 loadParameters() 抹成基线。
//   实测 (无头 Edge + 真实模型包 + 真实 live2d-loader.js): 9 帧内耳朵区域每帧 3000+ 像素在变,
//     差分纵向覆盖 102~579 (含耳尖到胸), 左右对称; 无 pageerror。
//   ⚠️ 挂载时拍的参数基线快照可能含驱动写的值 → 已确认快照读的是帧末基线值, 不受影响。
//   index.html 的 ?v=：modules/live2d-loader.js 0.3.9 → 0.4.0。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.134.0 (2026-11-19): 读书屋「宿主静默」—— 开读书屋时把宿主停下来, 别在 iframe 底下烧电。
//   用户: 「项目共读功能在打开长篇二十四史的时候, 部署在vercel的网站不怎么发烫, 轻微发烫,
//          部署在netlify的那是眼看着手机温度直线上升, 比视频通话、放电影还烫得快」
//   根因: 读书屋自己的数据路径是干净的 (一页一条, 常驻内存只有当前页 600 字),
//          烫的【不是】它 —— 是【宿主在 iframe 底下全速跑】。
//          iframe 是 position:fixed + inset:0 + z-index:2147483647, 盖住整屏,
//          宿主一个像素都看不见, 却还在烧:
//            · 宿主 CSS 里 58 条 infinite 动画 (visibility:hidden 只是看不见, 动画照跑)
//            · .header 上的 backdrop-filter: blur(10px) (iOS 每次重绘都重采样背后)
//            · 后台活动模拟 (每 60 秒, 可能发 AI 调用) + AI 提醒扫描 (每 30 秒)
//            · 桌宠的换帧定时器 + 呼吸动画
//          影院 2026-11-05 已经踩过同一个坑并修好 (pauseHostTimers + cinema-room.css
//          的「宿主静默」段), 读书屋一直没跟上 → 这就是"读书屋比电影烫"的差别。
//   ① modules/reading-room.js: 加 pauseHostTimers()/resumeHostTimers(),
//      open() 里停, closeSandbox() 两个出口都恢复 (少恢复一次宿主的
//      后台活动就永远醒不过来)。
//   ② css/main-ui.css: 「读书屋宿主静默」段 —— body.reading-room-active 底下
//      #phone-screen / #pn-desktop-pet / #floating-ball display:none !important,
//      底下所有元素 animation-play-state: paused !important。
//      ⚠️ 两半缺一不可: 只停 JS 定时器, CSS 动画照样烧; 只藏 CSS, 定时器照样跑。
//   ③ 「无声智能保活」整个删掉 (代码 + UI)。
//      用户: 「那个无声智能保活本来也不起作用, 帮我把代码和UI一起删了」
//      删的理由 (modules/background-activity.js + index.html):
//        · iOS Safari 没有 navigator.wakeLock → 第 1 件直接空转;
//        · iOS PWA 挂后台照样冻结 JS, 一个 5s 心跳 Worker 骗不过 WebKit 的冻结;
//        · 真能防冻结的是音频保活那套 (keep-alive-player), 不是这个;
//        · 而它自己很费电 (Worker 每 5s 醒一次 + 回来时 1000 次 Math.sqrt 预热)。
//      → modules/background-activity.js: startSmartKeepAlive / stopSmartKeepAlive /
//        getSmartKeepAliveConfig / saveSmartKeepAliveConfig / updateSmartKeepAliveStatus /
//        handleSmartVisibilityChange / handleSmartPageHide / handleSmartResume 全删,
//        开关绑定、设置读取、pause/resume 里的 keepAlive 分支、window 导出全删;
//        index.html: 「启用无声智能保活」开关 + 「无声保活状态」两块 UI 全删。
//        ⚠️ 删的是【无声】那套。音频保活 (background-keep-alive-switch / keep-alive-player)
//           是另一回事, 还在用, 没动。
//   ④ 「实时天气同步」整个删掉 (代码 + UI)。用户: 「有高德了, 不需要了」
//      → index.html: #weather-settings-section 整块 (开关 + 我的位置/对方位置配置) 删;
//        modules/ai-response.js: getWeatherDescription / fetchWeather /
//          getWeatherContextForPrompt 三个函数 + ${weatherContext} 占位符替换删;
//        modules/ai-group.js: 两处 getWeatherContextForPrompt 调用 + 模板里的 ${weatherContext} 删;
//        modules/background-activity.js / prompt-manager.js / modules/settings-presets.js /
//          modules/cinema-chat.js: 模板变量 {{weatherContext}} 删;
//        modules/init-event-bindingsA.js: 天气区块显隐 + 配置回显 + 保存三段删;
//        modules/init-event-bindingsB.js: weather 设置的存取删;
//        modules/init-pin-city.js: searchCityGeo + 两个城市搜索按钮删
//          (⚠️ 这个文件还管 PIN 激活 / 手动总结弹窗 / SW 更新检查, 只删城市搜索那一段);
//        css/chat-settings-skyblue.css + css/features-1.css: 天气样式段删。
//   ⑤ 「专属音色样本 / AI 唱歌 Cover」整个删掉 (代码 + UI)。
//      用户: 「Minimax 不让用 API 调用生成歌曲了, 所以那些个上传专属音色样本,
//             AI 唱歌 cover 用那一项也不需要了」
//      → js/music-voice-sample.js / js/role-voice-sample-ui.js 两个文件删除;
//        index.html: 「🎤 专属音色样本（AI 唱歌 Cover 用）」+ #role-voice-sample-section +
//          「角色有音色样本时自动用 Cover」开关删, 音乐模型下拉框的 Cover 那组删 (默认改 music-3.0);
//        modules/ai-music.js: generateCover / MUSIC_COVER_PREPROCESS_URL / getVoiceSampleBlob /
//          blobToBase64 / useVoiceSample / autoCoverWhenHasSample 切模型逻辑删;
//        modules/ai-response.js / modules/ai-group.js / modules/background-activity.js:
//          request_song 的 useVoiceSample 参数与工具说明删;
//        modules/init-event-bindingsA.js: 自动 Cover 开关的保存 + 音色样本区块渲染删;
//        modules/settings-presets.js: 音乐模型默认值 (music-cover → music-3.0) + 开关回显删;
//        js/ai-songs-store.js / modules/floating-ball.js: isCover 字段一律 false。
//        ⚠️ 普通生成模式 (music-3.0) 保留 —— 用户只点名删「专属音色样本 / Cover」这一项。
//           但普通模式走的也是同一个 minimaxi music_generation 端点, 若那边真封了普通模式也会失效。
//   index.html 的 ?v=：modules/reading-room.js 0.1.5→0.1.6、css/main-ui.css 0.0.68→0.0.69、
//                    modules/background-activity.js 0.0.50→0.0.51、
//                    css/features-1.css 0.0.38→0.0.39、
//                    css/chat-settings-skyblue.css 0.0.36→0.0.37、
//                    prompt-manager.js 0.0.37→0.0.38、
//                    modules/ai-response.js 0.0.58→0.0.59、
//                    modules/ai-group.js 0.0.41→0.0.42、
//                    modules/ai-music.js 0.0.80→0.0.81、
//                    js/ai-songs-store.js 0.0.79→0.0.80、
//                    modules/settings-presets.js 0.0.90→0.0.91、
//                    modules/init-pin-city.js 0.0.36→0.0.37、
//                    modules/init-event-bindingsA.js 0.0.49→0.0.50、
//                    modules/init-event-bindingsB.js 0.0.42→0.0.43、
//                    modules/cinema-chat.js 0.2.5→0.2.6、
//                    modules/floating-ball.js 0.0.39→0.0.40。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.135.0 (2026-11-24): 视频通话里模型「不会呼吸」修好 —— 视线驱动不再抹掉引擎的呼吸摆动。
//   用户: 「沈清越也有在调试台晃动但视频通话里没有呼吸效果的问题」
//   根因（不是模型问题, 是 330 代码）:
//     引擎每帧顺序 = saveParameters → 表情/眨眼 → updateFocus → updateNaturalMovements(呼吸)
//        → 物理 → pose → beforeModelUpdate → coreModel.update() → loadParameters()
//     呼吸往 ParamAngleX/Y/Z 写 ±7.5° / ±4° / ±5° 的慢摆, 这是**每帧临时值**,
//     帧末 loadParameters() 就还原了 —— 它的作用只在"这一帧进几何"。
//     而 v0.5.1 的转头/视线驱动在 beforeModelUpdate 里写 v = 表情基值(exprVals) + 偏移,
//     等于按基值把这三个参数重建一遍 → 呼吸那一份被整帧覆盖掉。
//     调试台(live2d-manager.js) 没有这个驱动, 所以那边会晃; 视频通话里就不动了。
//   修法: v = 现场值 + 偏移。现场值里已经含"基线(表情) + 呼吸 + 跟随焦点",
//     上一帧的偏移到帧末已被 loadParameters() 抹掉, 所以逐帧叠加不会累积。
//   实测 (真实 沈清越 模型 + 真实 live2d-loader.js + 真实 drive 源码, 空闲 5 秒, 单位=参数值):
//     改前 ParamAngleX/Y/Z 幅度 0.000 / 0.000 / 0.000（定死）
//     改后 ParamAngleX/Y/Z 幅度 15.000 / 7.999 / 9.999（与完全不挂驱动一致）
//     表情歪头 ParamAngleZ=30 仍保留（实测 25.001~30, 30 是参数上限）
//     按住拖动 4 秒: AngleX 峰值 18.3 且两段采样一致, 没有向 30 顶死（无累积）
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.89→0.0.90。
//   ⚠️ 只改了写入时机/基值, 手势、戳脸、表情、口型的逻辑一行没动。
// v0.2.136.0 (2026-11-25): 视频/语音通话挂断 —— 不再挂断瞬间调总结 API, 通话记录进聊天历史。
//   用户反馈: 「挂断的时候经常闪退, 排查过发现是挂断那一瞬间的任务太多(要回窗口、要发总结调用);
//     而且挂断之后聊天记录里虽然插入了视频通话的记录, 但继续和AI聊 AI 就看不到视频通话的内容」
//   ① 挂断瞬间不再调 summarizeCallTranscript。
//      原来它在 endVideoCall/endVoiceCall 末尾 fire-and-forget, 跟 openChat 的全量重渲染、
//      WebGL/摄像头/AudioContext 释放挤在同一帧 —— iPhone PWA 就是在这段峰值崩的。
//      改成: 挂断时只排队 (localStorage), 等用户在这个聊天里【下次发消息】时才真的调
//      (init-event-bindingsA.js 的 send-btn → window.callSummaryQueue.flushForChat, 内部再延后 8 秒
//       避开用户那条消息的 AI 回复并发)。视频/语音两条链路共用一套。
//   ② 通话里每一句按顺序插进 chat.history / db.messages (像普通聊天一样)。
//      以前只有一条 "通话结束，时长 X"，通话内容躺在 db.callRecords 里, AI 的上下文根本读不到。
//      ⚠️ 顺带查明: ai-response.js 的 callTranscriptContext 注入是【死代码】—— 它要求存在一条含
//      "视频通话刚刚结束" 的隐藏消息, 而那段隐藏消息早被删了, 所以从来没生效过 (这正是 AI 看不见的原因)。
//      现在走聊天本身的正常链路: ① AI 上下文 (getRecentContextMessages) 按顺序读到
//      ② 记忆总结 (triggerAutoSummary) 按顺序总结。
//      消息带 callRecordId / callTurnIndex / callTurnTotal 字段, id 固定 (重复写库不会变两条)。
//   ③ 界面上不铺开: 同一通电话的消息在聊天里折叠成一条 "📞 通话记录 · N 句", 点开才展开
//      (chat-interface.js 的 buildCallRenderUnits + createCallTranscriptGroupShell)。
//      展开时才生成那几个气泡 (懒渲染) —— 挂断那一帧只建一个壳, DOM 压力不涨。
//      结尾那条 "通话结束" 也在组里, 展开后照样能点开原来的通话记录弹窗。
//   ④ 挂断防重入: 挂断键不禁用, 而挂断流程里有好几个 await, 手机卡顿时用户很容易再点一下
//      → 流程跑第二遍会把通话记录存两条、逐句记录插两遍 (AI 上下文里同一通电话出现两次)。
//      endVideoCall/endVoiceCall 改成"外壳 + doEndXxx"两层, 外壳用 try/finally 持锁,
//      中途抛异常也会解锁, 不会把用户永久卡在通话界面。
//   index.html 的 ?v=：modules/video-voice-call.js 0.0.90→0.0.91、
//                    modules/chat-interface.js 0.0.37→0.0.38、
//                    modules/init-event-bindingsA.js 0.0.50→0.0.51、
//                    css/base.css 0.0.41→0.0.42。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.137.0 (2026-11-25): 宠物说的话也要刷进影院 / 读书屋的聊天框。
//   用户反馈: 「现在图书馆和影院都是单开的页面, 外面宠物说的话没办法刷新进影院和
//     图书馆的聊天框里, 如果用户在图书馆和影院里的时候, 能把宠物说的话也刷新进聊天框吗」
//   根因: 影院 / 读书屋都是【独立 iframe 页面】, 一打开就整屏盖住宿主。
//     宠物说话 (modules/pet-speech.js) 原本只做两件事:
//       ① 写进主聊天历史 (messageStore)  ② 重绘宿主聊天框 (renderChatInterface)
//     沙盒里的聊天框是【另一套 DOM】, 上面两件事一个都碰不到它
//     → 用户在沙盒里时那句话等于白说 (只有退出后才能在主聊天里看到)。
//   改法 (一条广播 + 两个桥 + 两侧气泡, 消息本身仍走原来的落库路径):
//     · pet-speech.js: 落库 / 重绘之后广播 window 事件 'pet:spoke'
//       (detail = { chatId, petId, petName, text, timestamp })。
//       仍然受每只宠物那个「允许插话到聊天框」开关控制 —— 关掉就一条都不发。
//       广播失败只 warn, 绝不影响宠物说话本身。
//     · cinema-room.js (宿主侧): 接 'pet:spoke' → 校验会话 → postMessage
//       { type:'cinema:petSay' } 给影院 iframe。
//     · cinema-sandbox/index.html: 收到 cinema:petSay → 调 CinemaLive.appendPetBubble。
//     · cinema-live.js 新增 appendPetBubble: 居中的虚线金边小气泡,
//       「🐾 名字：内容」跟主聊天 pet-say 一个观感。
//       聊天面板收着时用【沙盒自己的】showToast 兜一下 (宿主的 toast 也在 iframe 底下)。
//     · reading-room.js (宿主侧): 接 'pet:spoke' → 校验会话 (桌面「图书馆」进来的
//       要认 _overrideChat) → postMessage { type:'reading:petSay' }。
//     · reading-sandbox.js 新增 appendPetMsg + CSS .rr-msg.pet:
//       同样居中虚线金边; 聊天收起 / 还在书架页时用读书屋的 toast 兜一下。
//   ⚠️ 只转发给【沙盒当前绑着的那个会话】—— 别的会话的宠物说话不会串台。
//   ⚠️ 话已经落库, 所以退出沙盒后主聊天里照样看得到; 这次加的只是"在里面的界面同步"。
//   index.html 的 ?v=：modules/pet-speech.js 0.0.4→0.0.5、
//                    modules/reading-room.js 0.1.6→0.1.7、
//                    modules/cinema-room.js 0.35.0→0.35.1、
//                    modules/cinema-live.js 2.5.0→2.5.1、
//                    modules/cinema-room.css 0.39.0→0.39.1。
//   沙盒页同步：cinema-sandbox/index.html 里那三个 ?v= 一起对齐；
//              顺手把那里漏 bump 的 cinema-chat.js 0.2.5→0.2.6 对齐宿主
//              (原来 cinema-host-context 测试一直红着; 文件本身是同一份, 只改缓存号);
//              reading-sandbox/index.html 里 reading-sandbox.js/css 0.1.5→0.1.6，
//              modules/reading-room.js 的 iframe src ?v= 0.1.1→0.1.2。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.138.0 (2026-11-26): 宠物屋「装扮提示词」重写 —— 句子终于通顺了。
//   用户原话: 「什么叫奶咖一串小音符，头顶小行星？句子都不通顺，
//     如果音符是道具，那应该描述道具怎么拿，后面小行星感觉属于服饰类，
//     服饰就全部用衣服，不要再搞乱七八糟的东西」
//   → 名册那句话原来是【配色】+【道具】+【衣服】直接首尾相接拼出来的
//     → 「奶咖一串小音符、头顶小行星的霸下」: 配色粘在道具上读不出来,
//       道具只有名字没有动作, 服饰位里混着"顶着小行星"这种抽象玩意儿。
//   改造（只动 modules/pet-nest.js）:
//   · 道具加 hold(怎么拿): 「头顶飘着一串小音符」「小爪里捧着一枚香囊」;
//     英文画面描述同步加动词 + 位置(holding/carrying/wearing…),
//     以前 45 件道具的英文里根本没说东西在哪儿 → 图上位置随机, 名册和图对不上。
//   · 名册/AI 上下文改成【主体在前】: 「奶咖色霸下，头顶飘着一串小音符，穿着草莓裙」,
//     跟生图提示词一个顺序(主体+配色 → 拿/背/戴道具 → 穿衣服)。
//   · 服饰库只放【穿在身上的衣服】: 19 件手持道具(捧着马卡龙盘/举着月牙灯/头顶小行星…)
//     全换成衣物; 另外把"彗星光环/行星光环"这种抽象装饰也换成衣服。
//   · 服饰每条都是【一整套】(二次反馈:「小手套、小腰带这些不叫衣服吧?
//     把单品剔除去, 都能整件搭配的要」): 幻兽 96 套 + 鹦鹉 28 套,
//     每条 = 一件整件衣服(裙/连体衣/上衣/汉服…) + 一两件配件(手套/腰带/发夹/项链只当搭配里的一件)。
//   · 鹦鹉的中文道具说法改成「喙里叼着」(鸟没有爪子, 英文那支早就换成 beak 了)。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.37→0.0.38。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.139.0 (2026-11-26): 桌宠 + 悬浮球 跟着用户进影院 / 读书屋。
//   用户原话: 「那个宠物桌宠哦还有外面的悬浮球能也一起放进影院和图书馆吗, 跟用户一起」
//              「本来隐藏宿主页是为了避免影院和图书馆发烫, 只把这两放进来会不会发烫?」
//              「宿主的任何东西都进不来, 所以在沙盒里复刻这两样是吗?
//                那宠物被摸回话的时候收到的上文要和外面一样哦」
//   【为什么不放宿主那一层】宿主在影院/读书屋底下是【彻底静默】的
//     (2026-11-05 / 11-19 为了不发烫做的): #phone-screen / #pn-desktop-pet /
//     #floating-ball 全 display:none, 动画全停, iframe 又是 z-index:2147483647
//     (int32 上限) → 宿主里的东西【进不来】, 浮也浮不上去。
//   【怎么做的】新增 modules/companion-layer.js + css/companion-layer.css ——
//     沙盒这一侧【再画一份】同一只宠物和同一个悬浮球 (cx- 前缀的独立 id,
//     不碰宿主那两个 id, 免得被宿主静默规则直接藏掉)。
//   【宠物的话还是宿主说的】沙盒只负责"演出": 点了「摸摸」→ 宿主 care() →
//     petSpeak() (上文 = 宿主那条会话的真实聊天记录) → 广播 pet:spoke →
//     宿主桥转发进沙盒 → 沙盒冒气泡 + 聊天框一条。
//     ⇒ 宠物收到的上文跟在外面【完全一样】。
//   【不发烫】陪伴件画在【已经在渲染的 iframe 里面】, 不新增合成图层;
//     桌宠空闲 = 1 条 transform 动画 + 1 个 5200ms 换帧定时器;
//     悬浮球空闲 = 0 (没有 setInterval / requestAnimationFrame);
//     宿主静默那一段一个字没动。
//   index.html 的 ?v=：modules/pet-nest.js 0.0.38→0.0.39、
//                    modules/pet-speech.js 0.0.5→0.0.6、
//                    modules/floating-ball.js 0.0.40→0.0.41、
//                    modules/cinema-room.js 0.35.1→0.35.2、
//                    modules/reading-room.js 0.1.7→0.1.8。
//   沙盒页同步：cinema-sandbox/index.html 里 cinema-room.js 0.35.1→0.35.2；
//              reading-sandbox/index.html 里 reading-sandbox.js 0.1.6→0.1.7；
//              modules/reading-room.js 的 iframe src ?v= 0.1.2→0.1.3。
//   新增回归: tests/companion-in-sandbox.test.cjs (57 条)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// v0.2.140.0 (2026-11-26): 悬浮球在影院/读书屋里【就地换 API 预设】, 不再退出影院。
//   【用户原话】「悬浮球弄进影院就是为了方便切换API预设的, 不然都弹出去了我还弄它进来干啥呢」
//   【原来】沙盒点「切换API预设」→ 转发 ballAction → 宿主先 closeSandbox() 再执行
//         → 影院当场关掉, 用户被弹回主页面去选预设 (本末倒置)。
//   【现在】沙盒就地画二级菜单 → 选完沙盒发 'xx:switchApiPreset' → 宿主真的去切
//         → 宿主把新配置重推回沙盒 (沙盒那份只是快照, 不推它还在用旧预设)。
//   改动文件：modules/floating-ball.js (导出 listApiPresets/switchApiPreset)、
//             modules/cinema-room.js、modules/reading-room.js (宿主侧收发 + 重推配置)、
//             modules/companion-layer.js (沙盒二级菜单)、css/companion-layer.css (样式)。
//   index.html 的 ?v=：modules/floating-ball.js 0.0.41→0.0.42、
//                    modules/cinema-room.js 0.35.2→0.35.3、
//                    modules/reading-room.js 0.1.8→0.1.9。
//   沙盒页同步：companion-layer.js / companion-layer.css 0.1.0→0.2.0 (两个沙盒都要)；
//              cinema-sandbox 里 cinema-room.js 0.35.2→0.35.3；
//              modules/reading-room.js 的 iframe src ?v= 0.1.3→0.1.4。
//   新增回归: tests/companion-api-preset.test.cjs。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.142.0 (2026-11-26): Key 池语义改成「一目了然」+ 影院/读书屋回复格式跟主聊天一致。
//   · modules/gemini-key-pool.js: 池开启时【主聊天强制走谷歌直连轮询】
//     (地址+模型+Key 一起换), 池关闭时主 API 走用户自己选的渠道 —— 两条路不再打架。
//     附带修一个轮询跳号 bug: 槽位解析和 fetch 拦截器各推一次游标,
//     一次请求走两格 → 10 个 Key 实际只用 5 个。现在只有拦截器推。
//   · modules/api-endpoint-presets.js: resolveApiSlotConfig 支持「池强制改写地址/模型」。
//   · modules/cinema-live.js + modules/reading-sandbox.js: AI 气泡改走 parseMarkdown
//     (跟主聊天同一套 **加粗** / *斜体* / ~~删除~~ / ||剧透||), 以前是纯文本,
//     标记原样显示成字面符号 —— 用户反馈「影院和读书屋的格式跟主 API 回复不一样」。
//     沙盒是同源 iframe, 所以先转义 & < > 再解析, 不给父页面开 XSS 口子。
//   · 两个沙盒页新引 modules/ui-loaders.js (只为拿 parseMarkdown) → 必须预缓存。
//   index.html 的 ?v=：css/features-1.css 0.0.41→0.0.43、
//                    modules/api-endpoint-presets.js 0.0.38→0.0.39、
//                    modules/gemini-key-pool.js 0.1.2→0.2.0、
//                    modules/cinema-live.js 2.5.1→2.5.2。
//   沙盒页同步：cinema-sandbox 里 cinema-live.js 2.5.1→2.5.2、
//              reading-sandbox 里 reading-sandbox.js 0.1.7→0.1.8。
//   新增回归: tests/gemini-key-pool.test.cjs (69 条)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.0 (2026-11-27): 修 Key 池卡片把主设置页撑到「左右摆动」。
//   现象 (user 实测): 「最后那个展开错误和收起的按钮太靠右了，超出了原卡片区域，
//   导致现在整个主设置页都在左右摆动」。
//   根因: 「Key 状态」「最近错误」两行用了 .settings-right 当容器, 并给它写了
//   【行内 style="width:100%"】。.settings-right 在手机媒体查询
//   (@media max-width:768px, features-1.css:1787) 里是 flex-shrink:0 + width:120px,
//   行内宽度赢过媒体查询, 又因为 flex-shrink:0 永远缩不回去 →
//   整行比卡片宽 60~70px → 设置页出横向滚动条, 页面一晃一晃。
//   修法: 这两行改成【堆叠】布局(跟「池成员」「生效范围」一样), 彻底不用 .settings-right。
//   index.html 的 ?v=：css/features-1.css 0.0.43→0.0.44。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.1 (2026-11-27): AI 后台活动开关整合 —— 全部收进【角色聊天设置 → AI 后台活动】面板。
//   改动:
//   · 新增 modules/bg-activity-config.js (统一配置层) + modules/bg-activity-panel.js (面板 UI)
//   · 主设置页删掉: 启用后台角色活动 / 检测间隔 / 拉黑冷静期 / 后台查看用户手机 /
//     查看概率 / 启用动态功能 / 查看User手机  (全局总闸彻底没了)
//   · 角色聊天设置页删掉两个重复下拉: 启用动态功能 / 查看User手机 (由新面板接管)
//   · NPC 编辑弹窗: 「启用独立后台活动」拆成「发动态」+「评论动态」两个独立开关
//   · 情侣空间子页面 (330--main/index.html): 11 个弹窗删掉「定时自动/时间/AI自主决定/概率」,
//     只留内容设置 + 一行「去哪设」的提示; 纪念日/情侣树 不动
//   · 删掉 modules/ai-reminders.js + css/ai-reminders.css (本地 AI 提醒 UI 从未挂载, 表永远空)
//   · 删掉 create_push_task 哑链路 (prompt 教 AI 输出 → 被抹掉 → POST 到 noop 端点)
//   index.html 的 ?v=: css/features-1.css 0.0.44→0.0.45, chat-interface 0.0.38→0.0.39,
//     ai-response 0.0.59→0.0.60, ai-group 0.0.42→0.0.43, settings-presets 0.0.91→0.0.92,
//     chat-settings-presets 0.0.36→0.0.37, shopping 0.0.36→0.0.37,
//     background-activity 0.0.51→0.0.52, proactive-wake 0.2.16→0.2.17,
//     proactive-wake-ui 0.2.28→0.2.29, misc-features 0.0.45→0.0.46,
//     init-event-bindingsA 0.0.51→0.0.52, init-event-bindingsB 0.0.43→0.0.44,
//     init-and-state 0.0.85→0.0.86, couple-space 0.0.39→0.0.40。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.2 (2026-11-27): 删掉三块没人用的垃圾功能（用户原话: "没什么用的垃圾功能"）。
//   · 「记忆库」= 角色设置页的存档/读档 (chat.memoryArchives) —— 保存/加载/删除/重命名 全删,
//     css/memory.css 里那套 .memory-archive-* 样式一并删掉
//   · 「API调用历史」= 调试用的原始 prompt/响应记录 —— 角色设置页入口 + 查看器弹窗 +
//     主设置页「启用API历史记录」开关 + 「清空所有API历史记录」按钮 + 采集端
//     (ai-response.js 不再构造 requestData / 不再写 chat.apiHistory) 全删
//   · 「消息导航」= 回到第一条/最后一条消息 两个按钮 + handler 全删
//   · 老数据一次性清理: init-and-state.js 启动时静默删掉 DB 里残留的 apiHistory / memoryArchives
//     (只在有残留时写一次, 之后 0 个)
//   · ⚠️ 真·记忆系统 (vector-memory.js / memory-summary.js / structured-memory.css) 一个字节没动
//   备份导入导出里 strip apiHistory 的防御代码【保留】—— 防止导入老备份把垃圾数据再写回库
//   index.html 的 ?v=: css/memory.css 0.0.36→0.0.37, chat-settings-skyblue.css 0.0.37→0.0.38,
//     ai-response 0.0.60→0.0.61, settings-presets 0.0.92→0.0.93,
//     init-event-bindingsA 0.0.52→0.0.53, init-event-bindingsB 0.0.44→0.0.45,
//     init-features 0.0.47→0.0.48, init-and-state 0.0.86→0.0.87。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.3 (2026-11-27): 删掉 3.1MB 死文件 script.js。
//   · script.js = 项目早期混淆过的旧总包，拆分到 modules/ 之后【再没有任何 HTML 加载它】
//     (只有 sw.js 预缓存清单和 force-update.js 更新清单还提到)。不执行 → 纯占体积。
//   · 同步改: sw.js 的 URLS_TO_CACHE 去掉 './script.js'、fetch 的 isLocalAsset 去掉该匹配,
//     force-update.js 的 FILES_TO_UPDATE 去掉 'script.js'。
//   · ⚠️ 必须 bump CACHE_VERSION: activate 只删"名字不同"的旧缓存, 版本不变则旧缓存里
//     那 3.1MB 会一直留着。bump 后旧 cache 整体被清, 用户设备上真能省下这 3MB。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.4 (2026-11-27): 修「朋友圈 / 情侣空间相册从来不出图」。
//   · 朋友圈(聊天路径) 提示词里那两行把 ${ 转义成了字面量 —— 每次都在提示词里塞一段
//     没被求值的 JS 源码, 而且只认 NovelAI / Google Imagen, OpenAI 兼容压根没接。
//     ⇒ AI 从来没被告知"可以发图片动态", 所以永远只发纯文字 (四个渠道都一样)。
//     现在改成读统一生图路由 getCurrentEnabledImageProvider(), 四渠道都认。
//   · 朋友圈处理器补 openaiimag / ai_image 两个分支 (原来只有 naiimag / googleimag)。
//   · 后台发动态 (ai-group.js) 原来既没有图片选项也没有生成分支 —— 现在都补上。
//   · 情侣空间相册: 生图失败原来是全静默的 (catch 里只 console.error), 用户永远只看到
//     灰色占位。现在失败会弹 toast 说明原因 (同一原因 60 秒内只提示一次)。
//   注意: 相册的「角色生图方式」下拉本来就是独立的 (coupleAlbumSettings_<charId>)
//     默认 "无(灰色占位)", 得在 情侣空间 → 相册 → 设置 里选「OpenAI 兼容」才会生图。
//   index.html 的 ?v=: ai-response 0.0.61→0.0.62, ai-group 0.0.43→0.0.44,
//     qzone 0.0.37→0.0.38 (渲染层要认得 openaiimag / ai_image), nai-imagen 0.0.36→0.0.37 (图库扫描同补),
//     couple-space 0.0.40→0.0.41。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.5 (2026-11-27): 「独立行动冷却」修好 + 朋友圈/通用行动各算各的。
//   · 改前面板里填的冷却【白填】—— 它写 chat.settings.bgActivity.cooldownMinutes,
//     而真正判定冷却的代码读的是旧字段 chat.settings.actionCooldownMinutes(默认10), 没人读新值。
//     页面上还并存两个同名「独立行动冷却 (分钟)」输入框, 改到哪个都可能白改。
//     现在: 删掉旧输入框(连同回显/保存), 判定改读 bgActivity.cooldownMinutes。
//   · 改前 发动态/评论/点赞 跟 发消息/打电话/换头像 共用同一个 lastActionTimestamp → 互相占机会。
//     现在同一个数值、两套独立计时:
//        chat.lastActionTimestamp      管 发消息/打电话/换头像/唱歌/购物/偷看
//        chat.lastQzoneActionTimestamp 管 发动态/评论/点赞/删动态
//     提示词按「这一组是否过了冷却」过滤, 只有两组都在冷却才整轮跳过。
//   · 情侣空间本来就不走这条 —— 它有自己「每功能每天最多一次 + 每次心跳掷 5%/15%」的模型,
//     跟这个分钟冷却无关, 也没被朋友圈占用。
//   index.html 的 ?v=: ai-group 0.0.44→0.0.45, background-activity 0.0.52→0.0.53,
//     init-event-bindingsA 0.0.53→0.0.54。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.6 (2026-11-27): AI 唱歌的渠道从 MiniMax 换成【阶跃星辰 StepAudio 3 Music】。
//   背景: MiniMax 已把该账号踢出老用户队列, music_generation 名存实亡。
//   接口不是同一种协议, 所以 modules/ai-music.js 的调用层整个重写:
//     · MiniMax: 同步 POST /v1/music_generation, 返回 hex, 模型 music-3.0
//     · 阶跃:   异步 POST /v1/audio/music/submit 拿 task_id
//               → 每 5 秒轮询 /v1/audio/music/query (PENDING/RUNNING/SUCCESS/FAILED)
//               → SUCCESS 返回 base64 音频; 模型 stepaudio-3-music-preview (必须带 -preview)
//   字段映射: prompt→caption(必填曲风描述), model→model_id, lyrics/instrumental 保留
//             (官方规定 instrumental=true 时不得同时传 lyrics)
//   API Key 仍由用户自己填 (设置页「音乐生成 → API Key」→ globalSettings.musicApiKey)。
//     ⚠️ 砍掉了原来"留空回落到聊天主 API Key"的兜底 —— 那是别的厂商的 key, 发给阶跃必然 401。
//   旧库里的 musicModel (music-3.0 / music-2.6 / music-cover) 在阶跃不存在,
//     读取时一律兜回 stepaudio-3-music-preview, 避免带着旧 ID 请求直接 404 model_invalid。
//   错误按官方 error.type 转成人话 (insufficient_credit 余额不足 / not_allowed key 无效 /
//     model_invalid 无权限 / rate_limited 限流 / service_unavailable 服务繁忙),
//     FAILED 终态按 error.stage 区分 (censor 审核 / no_speech_detected / audio_transcode / internal)。
//   index.html 的 ?v=: ai-music 0.0.81→0.0.82, settings-presets 0.0.93→0.0.94。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.7 (2026-11-27): 阶跃星辰音乐 —— 提示词完善 + 断点续取。
//   · 提示词(聊天 request_song / 后台 sing_song)按阶跃的 caption 规则重写:
//     曲风描述必须写全 5 个维度(曲风 / 人声性别音色 / 速度 / 乐器编曲 / 情绪与调式),
//     并明确「优先你自己写完整歌词」——留空是交给阶跃服务端按曲风瞎编, 它不认识角色。
//   · 音乐生成开关关着时, 不再把 request_song 写进提示词(否则模型调了只会失败)。
//   · 断点续取: 提交成功即把 task_id 存 localStorage(stepfunMusicPendingTasks),
//     页面重开 10 秒后自动查一遍 —— SUCCESS 补交付(存原创曲库 + 推聊天消息),
//     RUNNING 接着轮询到完成, FAILED / task_not_found / 超 24h 丢弃,
//     30 秒内的跳过(防止和本页 live 生成抢着交付)。
//     (关页面会中断轮询但服务端照跑照计费, 没这个机制那笔钱就白花了)
//   · 三个调用方(ai-response / ai-group / background-activity)补传 title, 续取时歌名不丢。
//   index.html 的 ?v=: ai-music 0.0.82→0.0.83, ai-response 0.0.62→0.0.63,
//     ai-group 0.0.45→0.0.46, background-activity 0.0.53→0.0.54。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.8 (2026-11-27): 唱歌提示词去掉示例（笨模型会照抄示例当答案）。
//   · 删掉「示例："温柔民谣，女声独唱气声偏暖…"」整行和 5 维度里的「如 民谣 / R&B / …」举例。
//   · JSON 骨架里的占位值也清空（原来写 "title": "歌名", "prompt": "曲风描述" —— 会被原样抄出来）。
//   · 只保留【格式契约】：JSON 字段名 + 歌词结构标签语法（[Intro]/[Verse 1]/[Chorus 1]…），
//     这两个删了指令就发不对，不是"示例"。
//   · 顺带修掉「你有两个音乐工具」的错（实际有 3 个），改成不写死数量。
//   index.html 的 ?v=: ai-response 0.0.63→0.0.64, ai-group 0.0.46→0.0.47。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.9 (2026-11-27): 网易云搜歌提示词去掉歌名示例。
//   原因: 原来写着 keyword 举例（如"晴天 周杰伦"），模型每次都照抄去搜周杰伦/晴天，
//   而网易云根本没有周杰伦的版权 → 每次都搜不到。
//   · 删掉具体歌名示例，只描述"歌名 / 歌手 / 歌词片段都可以，按用户这次真正说的内容来写"。
//   · JSON 占位值清空（"song_name": "", "keyword": ""），避免被当答案填。
//   · 补一条：搜不到（没有版权/已下架）就换一首再试，别反复搜同一首。
//   index.html 的 ?v=: ai-response 0.0.64→0.0.65。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.10 (2026-11-28): 修「聊天详情 / AI 个人设置」点不开。
//   根因: v0.2.143.9 把「独立行动冷却」搬进【AI 后台活动】面板时, index.html 里
//   id="ai-cooldown-group" 那个 settings-item 区块被删了, 但
//   modules/init-event-bindingsA.js 里还有一行裸访问它:
//     document.getElementById('ai-cooldown-group').style.display = ...
//   getElementById 返回 null → null.style 抛 TypeError →
//   chat-settings-btn 的整个点击处理函数在这里中断, 后面第 3862 行的
//   showScreen('chat-settings-screen') 永远执行不到 →
//   点对话框右上角按钮「完全没动静」(控制台只有一条 unhandled rejection)。
//   连带失效的还有 4 处 .click() 跳转: 导出角色后 / 成员管理后 /
//   init-event-bindingsB / chat-interface.openChatSettings()。
//   修法: 删掉那行死代码 (DOM 已由新面板取代; 群聊那个 group-cooldown-group 保留)。
//   顺手修了 2 处【历史遗留】的同类裸访问 (不是这次改出来的, 但同一个病):
//     modules/init-event-bindingsB.js 关闭群组管理弹窗 / 「拉黑」按钮里
//       document.getElementById('chat-settings-modal').classList...
//     —— chat-settings-modal 这个 id 在项目里从来没存在过 (聊天设置早就从
//     modal 改成整屏 screen 了), null.classList 抛 TypeError。
//     其中「拉黑」那处会把后面的 renderChatInterface / renderChatList 一起带掉
//     → 拉黑之后聊天界面和列表都不刷新。
//   index.html 的 ?v=: init-event-bindingsA 0.0.54→0.0.55、init-event-bindingsB 0.0.45→0.0.46。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.11 (2026-11-28): 「消息」角色列表页 + 「动态」朋友圈 壁纸玻璃化。
//   新增 css/wallpaper-surfaces.css: 角色列表页和朋友圈都直接铺用户在
//   【外观设置 → 主屏壁纸】里上传的那张壁纸, 上面盖暗化层 + 玻璃卡片。
//   · 壁纸本体: settings-presets.js 的 applyGlobalWallpaper() 多挂一个
//     #chat-list-screen (inline background-image), 跟 home-screen 用同一张。
//   · 朋友圈原来写死 background-color:#f0f2f5 (chat-list.js switchToChatListView)
//     —— 那就是"白糊糊"的根源, 改成 transparent 露出壁纸。
//   · 朋友圈卡片【不用 backdrop-filter】(会跟左滑删除按钮的绘制顺序打架,
//     红色删除条会透出来), 改成整页暗化层 + 卡片半透明底色;
//     删除按钮默认 translateX(100%) 藏起来, .swiped 才滑回来。
//   · 回忆/收藏/NPC 三个 tab 保持原样 (显式给不透明底色, 别透出壁纸)。
//   index.html 的 ?v=: chat-list 0.0.37→0.0.38、settings-presets 0.0.94→0.0.95。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
// v0.2.143.12 (2026-11-28): 回忆 / 收藏 / NPC 三个 tab 也统一成玻璃质感。
//   用户要求"消息列表下面还有回忆、收藏、NPC，都按朋友圈那个格局来"。
//   · 三个 tab 的背景从白底/浅灰改成透明，露出主屏壁纸
//     (收藏页那个写死的 #f9f9f9 改成 transparent, 跟朋友圈一样)。
//   · 三个 tab 各自整页 ::before 做壁纸模糊 + 暗化 (跟朋友圈同一层做法),
//     顶栏是毛玻璃条, 卡片是深色玻璃圆角卡。
//   · 收藏卡复用朋友圈的 .post-* 类名, 正文/点赞条的颜色单独再改一遍。
//   · 顺手修了收藏页顶栏「编辑」按钮竖排的老毛病: base.css 把
//     .header .action-btn 写死成 width:30px, 两个字被挤成两行。
//   index.html 的 ?v=: chat-list 0.0.38→0.0.39、wallpaper-surfaces 0.0.1→0.0.2。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// 🔴 2026-11-29: 后台活动开关修复 —— 面板上 10 个开关原来只在 prompt 层过滤,
//   执行层不校验 → 用户关了开关行为照旧。
//   index.html 的 ?v=: ai-group 0.0.47→0.0.48、background-activity 0.0.54→0.0.55、
//                       bg-activity-config 0.1.0→0.1.1。
//
// 🔴 2026-11-29: 朋友圈的「说说 / 动态 / 相册」三扇门改成跟朋友圈本体一个画风。
//   用户: 「朋友圈点说说, 动态, 相册, 弹出的窗口还是白白的毛坯页面」。
//   新增 css/qzone-glass.css —— 说说/动态弹窗 (#create-post-modal) 与
//   相册两页 (#album-screen / #album-photos-screen) 统一成深色玻璃。
//   · 相册两页是独立的 .screen, 壁纸【不在它们身上】→ settings-presets.js 的
//     applyGlobalWallpaper() 多挂两个 (否则深色玻璃配纯黑底, 没有壁纸质感)。
//   · 顺手修了: 点「说说」弹出的标题还写着「发布动态」→ 现在按入口显示
//     「发个说说」/「发个动态」。
//   index.html 的 ?v=: settings-presets 0.0.95→0.0.96、init-event-bindingsB 0.0.46→0.0.47。
//
// 🔴 2026-11-29: 朋友圈「带图动态」指令还是会静默消失 —— 用户: 「改过生图, 怎么还是不配图」。
//   根因: 聊天路径(ai-response.js)和后台路径(ai-group.js)都只认
//     getCurrentEnabledImageProvider() 返回 status === 'ok' 才把带图动态那行写进提示词,
//     而它在「一个通道都没开」和「开了两个以上」时都返回非 ok，且【两种都是静默的】。
//     于是整行指令直接消失，AI 只被告知能发纯文字说说。
//     偏偏聊天里那条「发图片 ai_image」是常驻的、不走这个判断
//     → 表现成「聊天能出图 / 朋友圈从来不出图」，看着像生图坏了。
//   修法:
//     · 新增 window.resolveQzoneImageProvider(): 多通道时按固定优先级取第一个可用通道
//       并 console.warn 一次(带上开了哪几个)；真没通道才 warn「朋友圈只会出纯文字」。
//     · 带图动态那行从「列表第 3 条」提到【第 1 条】，并明写「有画面感就优先发带图动态」。
//     · 后台路径(ai-group.js)同步改成调它，两边不再各判一遍。
//   index.html 的 ?v=: ai-response 0.0.65→0.0.66、ai-group 0.0.48→0.0.49。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// 🔴 2026-11-29 (同一版追加): 用户实测「一条带图动态都没有，也没有 [图片生成失败] 字样」
//   ⇒ 排除了"生图接口报错"，那就是**指令根本没让模型产图**。三轮排查后收口如下:
//   ① 开关判定原来只认 DOM 复选框（getImageSwitchChecked 第一行 `if (el) return !!el.checked`）。
//      而 DOM 只是 localStorage 的镜像，且这个镜像会掉：
//      openai-compatible-image-settings.js 的 load 里 `await populateOpenAICompatibleImagePresetSelect()`
//      排在 `controls.enabled.checked = ...` 前面，那步要读 db.apiPresets ——
//      一旦 reject/挂住，checked 永远没人赋值，框子停在 HTML 默认的未勾选。
//      ⇒ 用户在设置里勾着、宠物换装天天出图（pet-image.js 只读 baseUrl/apiKey/model，不看开关），
//        但生图路由认为"一个通道都没开"。现在改成：框子勾着【或】存储里存的是 true 就算开。
//   ② 兜底通道 getQzoneImageFallbackProvider(): 开关彻底没被认到时，
//      若 openaiCompatImage 的 baseUrl + apiKey + model 三件套齐全，就按 OpenAI 兼容出图。
//      ⚠️ 只在存储里【从没存过】时才兜底；存过 'false'（用户真去关过）一律尊重，不偷偷烧钱。
//   ③ 【已撤回】执行层强制补图 autoAttachQzoneImage 曾做到"每条纯文字说说自动配一张图"，
//      用户明确反对：「告诉AI可以画图就行了，没必要必须每条都画图，生图渠道也遭不住」。
//      ⇒ 函数、window 暴露、四处调用点全部删干净；提示词里那句「优先发带图动态 /
//        纯文字只留给你只想说一句话」的煽动也一并去掉，只留中性的「想配图时用这条」。
//      保留的只有两件事：带图动态这行【排在该组第一条】(原第 3 条，模型基本看不到)，
//        以及它不再被开关判定静默吞掉。
//   index.html 的 ?v=: ai-response 0.0.65→0.0.68、ai-group 0.0.48→0.0.51
//     (background-activity 的强制补图已撤回, 该文件无净改动, ?v= 保持 0.0.55)。
//   ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// 🔴 2026-11-30: 修「情侣空间相册有红点提示，进去却什么都没有」。
//   用户原话: 「进去一看，什么都没有，显示还没有照片，也没有文字，这个情况出现很多次了」。
//   设置里「角色生图方式」确实选的是 OpenAI 兼容, 权限也开着 —— 不是配置问题。
//   三个缺陷叠在一起, 每一个都单独能造成这个现象:
//
//   ① 【字段名对不上 —— 主因】
//     父页面自动相册发的是 { type, photo: {...} } (内容在 e.data.photo 里),
//     而 330--main/index.html 的 handler 读的是 e.data.description / e.data.imageData
//     (顶层) —— 两个都 undefined。
//     ⇒ 存进相册的记录是 description="" / imageData=null / tags=[]
//     ⇒ 有图位、没图、没字。手动「让TA发一张」走的是顶层字段, 所以那条路一直是对的。
//     修法: 新增 csAlbumUpsert(), 两种形状都认 (e.data.photo || e.data), 并按 id 覆盖。
//
//   ② 【父页面在 iframe 打开时根本不落库】
//     sendOrSaveCoupleSpaceData 是「二选一」: iframe 开着就只 postMessage。
//     ⇒ iframe 一旦没收到(没加载完 / 正在重载 / currentCharId 还是旧角色), 这条数据永久丢失,
//       而未读红点【已经记上了】—— 于是「有更新提示, 进去什么都没有」。
//     修法: 新增 persistCoupleSpaceItem() + saveCoupleSpaceAlbumPhoto():
//     父页面永远先落库(带 id 去重) → 再发消息让 iframe 刷新 → 最后才记未读。
//     iframe 那边按 id 覆盖, 不会变成两张。
//
//   ③ 【换伴侣时 currentCharId 不更新】
//     coupleSpaceInit 原来只在 iframe.onload 时下发; 而切换伴侣时
//     iframe.src 被赋成【和上次一模一样的值】'330--main/index.html' → 浏览器不一定重载
//     → onload 不触发 → iframe 里的 currentCharId 停在【上一个角色】。
//     父页面那边 'coupleSpaceLastId' 却已经是新角色
//     ⇒ 新角色的相册照片被写进了上一个角色的相册 ⇒ 新相册一片空白, 却有红点。
//     修法: ① 下发逻辑抽成 pushInit, onload 时调 + 立刻也调一次;
//           ② 加 'coupleSpaceReady' 握手 —— iframe 加载完主动要, 父页面补发。
//
//   index.html 的 ?v=: couple-space 0.0.41→0.0.42。
//   ⚠️ 330--main/index.html 不带 ?v=, SW 对它是 cache-first → 必须 bump CACHE_VERSION.
//
// 🔴 2026-11-30: 情侣空间内容注入 —— 「AI 完全不知道自己在情侣空间里写了啥」。
//   用户原话: 「角色聊天设置里明明有情侣空间内容注入, 结果 AI 完全不知道自己在情侣空间里写了啥」。
//   三个原因:
//   ① ai-response.js 里写死了只注入【日记】和【相册】两项 —— 留言板/心情/时光轴/信件/
//      清单/情侣树/定位/睡眠/记账/纪念日 这些功能的内容从来没进过聊天提示词。
//   ② 「推进」路径(propel)的 contextMap 里 coupleSpaceContext 直接写死 ''。
//   ③ 用户用【自定义提示词】时, 自定义提示词里没有 {{coupleSpaceContext}} 占位符
//      (默认提示词里有) → replaceTemplateVars 替换不到 → 整段内容无声消失。
//   改法:
//   · 新增 modules/couple-space-context.js: 按【这个角色真正开通了哪些情侣空间功能】
//     把内容整理成一段文字注入。开通判定 = 面板勾选 OR 旧设置开了定时/AI自主 OR 该功能已有内容
//     (已经有内容 = AI 自己写过, 那就必须让它知道)。
//   · ai-response.js 单聊路径改用这个模块; 推进路径补上; 两处都加 ensureCoupleSpaceContextInjected
//     兜底 —— 自定义提示词没有占位符时直接追加到末尾, 保证内容【真的进了提示词】。
//   index.html 的 ?v=: 新增 modules/couple-space-context.js?v=0.1.0、ai-response 0.0.68→0.0.69、
//     ai-group 0.0.51→0.0.52。
// v0.2.144.0 (2026-12-01): 云中漫步 (Cove Walk) 改成独立 iframe 沙盒 + 黑市整块下线。
//   · 新增 cove-sandbox/index.html (沙盒本体) + modules/cove-sandbox.js / cove-sandbox.css
//     + modules/cove-walk-sprite-store.js (小人包 IndexedDB) + modules/cove-walk-host.js
//     (宿主桥接: 开/关沙盒 + 宿主静默 + 代打识图) + modules/cove-walk-host.css (宿主静默样式)。
//     这几个必须预缓存 —— 沙盒页被上面那条 '/index.html' 命中走 cache-first,
//     不预缓存的话断网时点「旅行社」直接白屏。
//   · 美术素材 assets/cove-walk/ (码头/云朵/小船/气球 + 16 张小人帧) 一并预缓存,
//     共约 4.8MB —— 出发页第一屏就要全画出来, 不预缓存会闪一下空白。
//   · 删除 modules/cove-walk.js / modules/cove-walk.css (旧的直挂宿主版),
//     删除 modules/auction.js (黑市整块下线, 用户拍板连代码一起真删)。
//   · index.html 变了 (桌面图标换成「旅行社」、删掉黑市界面与脚本、导航项),
//     所以必须 bump CACHE_VERSION, 否则 SW 继续吐旧 index.html。
// v0.2.145.0 (2026-12-01): 提示词库里的「拍卖会」模板真删 —— 黑市彻底清干净。
//   · prompt-manager.js: getDefaultPrompts() 里的 auction 模板整段删;
//     getAllScenes() 里的 { id: 'auction', name: '拍卖会' } 条目删;
//     mergeWithDefaults() 里显式 delete prompts.auction ——
//       ⚠️ 老用户 localStorage 里存着旧的 auction 模板, 而合并用的是 ...custom.prompts,
//          不显式剔掉的话删掉的模板会被原样带回来 (跟「删了 ?v= 忘了 bump」同级别)。
//   · 保留 (别删):
//     - modules/utils.js 的 'auction': '' —— 桌面图标槽位的清理白名单,
//       老用户桌面上存的旧黑市图标靠它被 init-and-state.js 清掉, 删了会留下打不开的坏图标。
//     - Dexie 的 auctions 表 + 备份导出里的 auctions —— 那是历史数据, 删表要升 db 版本
//       且会丢用户记录, 跟「黑市功能下线」是两件事。
//   · 顺带修了 modules/cove-sandbox.js 一个 bug: boot() 里 layoutSprites() 跑在
//     D.deck.classList.add('is-active') 之前, 码头 section 还是 display:none,
//     deckFrame.clientHeight 量到 0 → 两个小人被算成 0x0, 码头页一个人影都没有。
//     改成先显示再量尺寸 + 量到 0 时下一帧重试。该文件走 network-first, 不用 bump ?v=。
//   · index.html 的 ?v= 已 bump: css/features-2.css 0.0.36→0.0.37、
//     prompt-manager.js 0.0.38→0.0.39、modules/vision-image-service.js 0.0.37→0.0.38、
//     modules/chat-list.js 0.0.39→0.0.40、modules/appearance-theme.js 0.0.88→0.0.89。
//   · ⚠️ index.html 自己不带 ?v=，SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// v0.2.145.0 之后 (2026-12-01): 云中漫步的街景数据改成【沿序列走】—— 不 bump CACHE_VERSION。
//   改动的文件全是 network-first (带 ?v=) 或纯服务端, 升版本会让手机端重下 ~5MB 素材, 不划算:
//   · modules/cove-sandbox.js        —— 街景按 sequenceIndex 排序后逐帧走 (见该文件顶部注释)
//   · api/kartaview-proxy-core.js   —— 服务端: 序列分页透传 + 图片缓存
//   · cove-sandbox/index.html 的 ?v= 0.1.0 → 0.1.1 (换掉 JS/CSS/小人包的 URL)
//   · modules/cove-walk-host.js 的 iframe src ?v= 0.1.0 → 0.1.1
//
// v0.2.145.0 之后 (2026-12-02): 云中漫步的街景对话改走【主 API】—— 不 bump CACHE_VERSION。
//   用户原话:「应该用主API, 并不是只有识图API才能识图, 现在大部分模型都是多模态」
//             「主API有时候在用谷歌轮询, 如果开了轮询开关, 也得走轮询哦」
//   改动的文件全是 network-first (带 ?v=), 升版本会让手机端重下 ~5MB 素材, 不划算:
//   · modules/cove-walk-host.js —— 新增 coveApiConfig()/callCoveMainApi():
//     主 API (含谷歌 Key 池轮询 + 角色独立 API), 不再走「识图 API 设置」那一栏
//   · index.html 的 cove-walk-host.js ?v= 0.1.2 → 0.1.3
//   · modules/cove-sandbox.js   —— 只改了一句注释 (宿主代打的是主 API, 不是识图)
// v0.2.145.0 之后 (2026-12-02): 宠物能"看见"云中漫步里眼前那一帧 —— 【bump CACHE_VERSION】。
//   用户原话:「这个旅行画面能不能也发给宠物的API看呢？阅后即焚那种」
//   ⚠️ 这次必须 bump: 改动落在 pet-nest.js / pet-speech.js 这两个【index.html 里带 ?v= 的
//      预缓存模块】上, 而 index.html 自己是 cache-first —— 不 bump 的话手机上拿到的还是
//      旧 index.html → 旧 ?v= → 宠物永远看不见图 ("改完还是不行" 那个老毛病)。
//   · modules/pet-speech.js      —— callModel() 支持一张图 (OpenAI 兼容走 content 数组,
//                                  谷歌原生由 toGeminiRequestData 转 inline_data);
//                                  petSpeak 新增 opts.image; 看图失败自动退回纯文字
//                                  (后台那个模型不认图时不许变哑巴)
//   · modules/pet-nest.js        —— quickCare/care 把 image 透传给 petSpeak
//   · modules/cove-walk-host.js  —— cove:petAction 里的 image 转手给 quickCare
//   · modules/cove-sandbox.js    —— 点摸摸/喂食/陪玩时抓当前一帧一起递上去
//   · index.html 的 ?v= 已 bump: pet-nest.js 0.0.39→0.0.40、pet-speech.js 0.0.6→0.0.7、
//     cove-walk-host.js 0.1.5→0.1.7 (前两笔桌宠接入也漏了 bump, 一并补上)
//
//   同批还换了旅行社首页背景 (2026-12-02, 用户提供的新图):
//   · 新增 assets/cove-walk/art/deck-river.png (1024x1792, 142KB), 旧的 deck.png 留着不删
//   · cove-sandbox/index.html 的 ?v= 0.1.6→0.1.7 (CSS/JS + iframe src 一起)
//   · 云朵/热气球/小船按新图重排 (必须落在目的地卡片那个大圆【外面】, 卡片 z-index 是 4
//     会盖住它们); 两个人从小人原来站的 92.5% 挪到左下草岸 —— 新图正中是河面, 不改就站在水里
//   ⚠️ CACHE_VERSION 不用再 bump 一次: 这一批一起发, 147 有没有都无所谓,
//      关键是跟手机上现在那份 (v0.2.145.0) 不同 —— 一样会触发重装。
//
//   同批还补了「旅行社」的图标上传槽位 (2026-12-02):
//   · modules/appearance-theme.js —— 外观设置里的图标格子原来只遍历 appIcons 里【已存在的键】,
//     新 App 从没传过图 → 永远没有槽位; 而且循环里 `url !== undefined` 又把没传图的筛掉。
//     现在键从页面上真实的 icon-img-* 取, 并允许空图 (给它一个"未传图"的空格子)。
//     index.html 的 ?v= 0.0.89 → 0.0.90。
// v0.2.147.0 (2026-12-04): 旅行社第二阶段 —— 景点浏览 (景点列表 / 图集 / 单图 + 让 AI 看看)。
//   · 新增 modules/cove-sight.js + modules/cove-sight.css 两个新文件 → 必须进 URLS_TO_CACHE,
//     不进的话断网时点「旅行社」进景点页会白屏 (跟 2026-12-01 沙盒那次一样的坑)。
//   · cove-sandbox/index.html 加了三个 section + 两个 script/link 标签,
//     cove-sandbox.js 的 ?v= 0.2.0 → 0.2.1。
//   ⚠️ CACHE_VERSION 必须 bump: activate 只删「名字不同」的旧缓存, 版本不变则旧缓存里
//     躺着没有 cove-sight.js 的老 index.html —— 沙盒页被 SW 的 '/index.html' 白名单命中,
//     cache-first, 不 bump 就一直发旧版, 新模块永远加载不上。
// v0.2.148.0 (2026-12-04): 修「景点列表拉不齐」—— 神泉苑 / 兵马俑这种根本搜不出来。
//   现象 (用户实测): 搜「京都」没有神泉苑; 搜「西安」连兵马俑、秦陵、华清池都没有。
//   根因 (都是实测跑出来的, 不是猜的):
//     ① 【P31 类型白名单太窄】—— 兵马俑 P31=陵墓 Q162875、大雁塔 P31=塔 Q199451、
//        西安城墙 P31=城墙 Q9306132, 都不在原来那 40 个编号里 → 直接被过滤掉。
//        用户原话:「不是必须寺院博物馆, 景点都可以有」。
//     ② 【硬截断】—— SPARQL 取前 40 + 最终输出前 24, 神泉苑(links=9)排第 54 位就被砍了。
//     ③ 【半径 20km 不够】—— 兵马俑/秦陵/华清池在临潼, 离西安市中心直线约 29km, 20km 根本查不到。
//   改法 (api/sight-proxy-core.js):
//     · 【不再用 P31 白名单过滤】, 改成「有 Commons 分类 (P373) 就算景点」——
//       有分类 = 网上有这一地的照片, 这才是景点浏览真正要的判据。
//       类型白名单降级成【排序加权 + 显示类型名】, 另外加一张 NON_SIGHT_TYPES 黑名单
//       (城市/朝代/地铁/机场/行政区/车站/事件) 把混进来的挡掉 —— 规则是「所有类型都中黑名单才排除」。
//     · SPARQL LIMIT 800 → 2000, ORDER BY DESC(?links), 不再靠 LIMIT 随机截断。
//     · 半径 20 → 35km。
//     · 排序 = 景点类(+1000) + 知名度 + (40-距离km)*2 —— 单按知名度或单按距离都会漏:
//       神泉苑(3km, links=9) 按知名度第 454 位、按距离第 159 位;
//       兵马俑(33.4km, links=91) 按距离第 407 位。加距离权重后两个都能进前列。
//     · 最终输出前 200 条 (原来 24)。
//     · 标签 languages=en|zh → en|zh|ja, 优先级 zh → ja → en
//       (神泉苑没中文标签, 以前只显示英文 "Shinsen-en", 用户根本认不出来)。
//     · 多返回 km 字段, 列表卡片显示「离你 X 公里」。
//     · 限速队列拆成三条 (api / media / img), api 开 2 并发 ——
//       串行时 discover 要 22 秒, 并行后 8~15 秒。
//   · cove-sandbox/index.html 的 cove-sight.js ?v= 0.0.1 → 0.0.2。
//   ⚠️ CACHE_VERSION 必须 bump: cove-sandbox/index.html 被 SW 的 '/index.html' 白名单命中,
//     cache-first, 不 bump 就一直发旧版 (新 ?v= 根本到不了手机)。
// v0.2.149.0 (2026-12-04): 修「景点单图页里 AI 不认识用户 + 前缀写着『AI』」。
//   现象 (用户实测): 在图片里聊天, 它完全不认识我, 回话前缀是「AI」, 很生分。
//   查出来根因: 不是"没给人设记忆" —— 人设/长期记忆/正常上文本来就有
//   (cove-walk-host.js 的 buildCoveMessages 全都实现了, 提示词预设里也含世界书),
//   而是【角色对象整个取不到】:
//     ① 沙盒里「跟谁出门」的下拉只在码头页 → 直接进景点三屏就没人选过 → coveChatId 空
//     ② 用户没在 330 主界面打开过聊天 → state.activeChatId 空
//   → coveAiChat() 返回 null → 人设/记忆/上文全成空 + 前缀只剩 fallback 的 'AI'。
//   改法:
//     · cove-walk-host.js: coveAiChat() 加兜底 —— 取不到活跃角色就挑【聊过的那个】
//       (history 最长的), 这样人设/记忆/上文接得上。
//     · cove-sandbox/index.html: 景点三屏的共用底栏 (#cove-sight-foot) 里补一个
//       「跟谁出门」下拉 —— 三个景点屏都能自己换角色 (原来只有码头页能换)。
//     · cove-sandbox.js: renderWhoSelect / change 事件两个下拉共用一套逻辑, 换完互相同步。
//     · cove-sight.css: 底栏里那行的深色配色。
//   · ?v= bump: cove-sight.css 0.0.1→0.0.2、cove-sandbox.js 0.2.1→0.2.2、
//     cove-walk-host.js 0.1.7→0.1.8 (在主 index.html 里)。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
//
// 2026-12-05 v0.2.150.0 —— 景点搜索的【地点锚点】
//   · api/sight-proxy-core.js: 用维基条目反查 Wikidata 实体纠正搜索中心点
//     (搜「清水寺」原来会跑到福冈那个同名清水寺)。
//   · modules/cove-sight.js: 副标题在用了锚点时改成「「X」附近找到 N 个景点」。
//   · ?v= bump: cove-sight.js 0.0.2→0.0.3。
// 2026-12-05 v0.2.151.0 —— 精炼长期记忆时, 观影剧情不再被整段丢掉
//   · 现象 (用户实测): 影院里看短剧, 每集剧情都好好地导出进长期记忆了,
//     一进「精炼长期记忆」→ 剧情整段消失, 只剩一句"哪天看了什么什么剧"。
//   · 根因: 不是数据丢了 —— 剧情原文一条不少地躺在待整合列表里, 是【提示词】按规则主动扔的:
//     任务句只让模型关注"重要的事件、情绪和决定", 规则 3 还写着"已完成的过往任务/计划不保留痕迹"
//     → 剧情在它眼里就是"已完成的任务"。所以这修的是规则, 不是去捞数据。
//   · 改法 (modules/memory-summary.js, summarizeExistingLongTermMemory):
//     ① 喂给模型之前, 先把观影剧情那条打上【观影剧情】标记 —— 认据是入库时写好的 source
//        ('cinema_watch_export' / 'cinema_watch_summary'), 老数据没 source 就用正文特征兜底
//        (抬头"我和用户一起看了《剧名》" / 一条条"第 N 集：""第 N 段：")。
//        打标记是让模型在长长的记忆列表里一眼认出哪几条是剧情, 不用去猜格式。
//     ② 提示词加第 7 条「观影剧情铁律 (不许整段丢掉, 但必须压缩)」: 不许清空成只剩剧名,
//        但【也不许照抄原文】—— 每部剧另起一段, 写成浓缩剧情
//        (主角/关键事件/矛盾怎么解决/结局), 禁止逐集流水账、禁止把每集原文搬进来;
//        多部剧各起一段, 同一部合并, 不重复; 这批记忆里没剧情就当这条规则不存在, 不许硬编。
//     ③ 任务句点名剧情(有才写); 规则 6 给【观影剧情段】单独算的字数额度
//        (每部剧不超过 500 字, 不占总字数), 避免剧情跟日常记忆抢字数被挤没。
//   · 新增 tests/memory-refine-drama.test.cjs (31 项, 覆盖打标记 + 规则文本 + 语法)。
//   · ?v= bump: memory-summary.js 0.0.44→0.0.45。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.152.0 —— 景点单图页: 底栏去掉「跟谁出门」+ 提问框发完自动清空
//   · 现象 (用户实测): 景点三屏共用底栏里那个「跟谁出门」下拉挡视野 ——
//     「这个跟谁出门在旅行社首页就选了, 没必要显示在这里挡视野吧」。
//     另一个: 聊天输入框发出去了字还留在框里, 下次输入得先手动删。
//   · 改法:
//     · cove-sandbox/index.html: 删掉 #cove-sight-foot 里的 .cove-sight-who 整块
//       (含 <select id="cove-sight-who-select">); 角色改由码头页 (旅行社首页)
//       那个下拉选, 直接进景点页时宿主那边兜底挑【最近聊过的那个】角色。
//     · modules/cove-sandbox.js: renderWhoSelect 只渲染码头页那一个; change 只绑一个。
//     · modules/cove-sight.css: 删掉 .cove-sight-who 那段深色配色。
//     · modules/cove-sight.js: askAi() 取到 question 之后立刻 D.askInput.value = ''
//       (跟街景版一个口径; 没选照片/正在忙这两个 early-return 不清)。
//   · ?v= bump: cove-sight.css 0.0.2→0.0.3、cove-sight.js 0.0.3→0.0.4、
//     cove-sandbox.js 0.2.2→0.2.3、cove-sandbox/index.html 0.2.0→0.2.1
//     (在 modules/cove-walk-host.js 的 iframe src 里)、cove-walk-host.js 0.1.8→0.1.9
//     (在主 index.html 里)。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.153.0 —— 单聊提示词「活人感」改造: 压八股 / 压"乌鸦嘴" / 思维链改感受式
//   · 现象 (用户实测, 同一套 330 提示词, 两个模型对比):
//     Gemini 说话像人; MiniMax M4 满嘴八股 —— "不是…而是…" / 复述用户刚说的话 /
//     用户随口说"在吃饭"就叮嘱"慢慢吃别噎着了"。用户原话: "GPT早期的八股味儿直冲天灵盖"。
//     用户自己写过一版自定义提示词 (5 大类守则, 含"健康提醒冷却规则"这类针对性禁令),
//     但【压不住】—— 因为问题不在"写得不够细", 在提示词的【结构】。
//   · 查出来的三个根因:
//     ① 【位置】默认 single 模板最后一段是"你的回复必须充满'人气'"这种【抽象品质词】。
//        LLM 对最后读到的指令权重最高 → 前面写多少具体禁令, 都被最后这句抽象词盖掉,
//        模型退回助手腔。→ 具体规则必须压在【最后】。
//     ② 【形式】全是禁令零正例。否定式禁令会把被禁的模式【激活】
//        (dont think of an elephant): 写"禁止说慢慢吃别噎着", 模型反而更盯着这个句式;
//        而且换个说法就绕过去了(实际输出的"慢慢吃别噎着了"就不在字面清单里)。
//        → 改成【输入 → 正确输出】的对照正例。
//     ③ 【思维链污染】thought_chain 的 subtext_perception 写的是"对方这句话的潜台词是什么"
//        —— 逼模型先写一段分析报告再写台词, 分析腔会顺着污染台词 (这就是"不是…而是"的来源)。
//        且查过: subtext_perception / emotional_reaction 这两个字段【全项目没有任何代码读取】
//        (解析只读 type 和 character_thoughts, ai-response.js thought_chain 分支直接 continue),
//        唯一作用就是污染台词。→ 字段名不能改(解析器硬编码), 但描述文本改成"感受式"零风险。
//   · 改法:
//     · settings-presets.js:
//       - 新增常量 HUMAN_TONE_SINGLE_BLOCK (Part 6「说话的具体形状」: 对照正例 + 口语化规则
//         + 思维链感受式), 默认 single 模板末尾插它; 导出 window.getHumanTonePromptBlock()。
//       - 最高指令段换成用户那版 9 条 (顺手修掉重复的"5、"编号; 补第 9 条"对象是具体的人")。
//       - Part 3 拆掉"为了像真人…需要输出 JSON格式"的绑定 → "输出 JSON 是系统协议, 话要像真人"。
//       - 思维链三字段描述改感受式 (subtext_perception 改"情绪基调最多三个字"等)。
//       - Part 5 删掉"充满'人气'"这个抽象词, 留"不要做一个完美的客服"。
//     · ai-response.js:
//       - 新增 buildHumanTonePromptBlock(), 拼在【整段提示词最后】(热点日报之后)。
//         getActiveChatPrompt() 允许 customChatPromptSingle 【整段顶掉】默认预设
//         (和当初 buildChatTtsExpressionPromptBlock 同一个坑) → 对自定义预设用户在这里补一份
//         (同一个常量, 不重复; 默认预设用户走模板里的那份)。单聊 + 推进模式两条路径都接。
//   · ?v= bump: ai-response.js 0.0.69→0.0.70、settings-presets.js 0.0.96→0.0.97。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.154.0 —— 治"凭空编造共同回忆"(DeepSeek 实测: 说"那天是谁肚子疼了", 记忆和上文都没有)
//   · 现象 (用户实测, 用户原话: "记忆里也没有, 对话上文也没有的内容, 它会直接说不知道那天是谁肚子疼了,
//     其实没有肚子疼, 就是自己想一出是一出的"):
//     模型在续写"那天你…"的时候, "肚子疼"在语言分布里的先验概率很高 ——
//     它不需要"知道"这个事实, 只需要顺着上下文把最像的一句接上去。
//     (元指令式的"不要编造"压不住: 生成那一瞬间模型并没有"我在编造"这个信号。)
//   · 查出来的根因 (不是记忆抽取环节编的, 是【生成时现编的】, 而且老代码在【放大】它):
//     ① 注入只给了【单向压力】:
//        "你必须将以下记忆作为你真实的过去, 并自然地表现出你记得这些事" (vector-memory.js)
//        "你【必须】视为自己真实的过去, 不得否认" (vector-memory.js)
//        "# ⚠️ 你的近期真实记忆 (最高优先级,必须视为亲身经历)" (ai-response.js)
//        记忆条目少/不相关时, 模型为了满足"必须表现出记得", 会【自己补齐】共同回忆。
//        而且"不得否认"是在逼模型对没有出处的事表态。
//     ② 【诚实原则只在"用户询问日期/时间/数字/细节"时生效】
//        → AI 【自己主动提起往事】时完全不设防 —— 这正是"肚子疼"的漏口。
//   · 改法 (双向边界: ①列出的都真 ②【没列出的 = 没发生过】):
//     · vector-memory.js:
//       - 新增常量 MEMORY_FACT_BOUNDARY (事实边界块: 列出=全部真实经历; 没列出=没发生过;
//         禁"剧本里常见的情节"当共同经历; 并给【正确的接法】正例 —— "我真不记得了")。
//       - serializeForPrompt(): 删掉 [系统强制指令: 你必须…表现出你记得这些事], 换成事实边界块。
//       - buildMemoryContext(): 边界块加在列表【前面】(它说的是"下面列出的就是全部");
//         只在真有内容时加, 没记忆时整段不注入, 保持原有行为不变。
//       - 向量召回段的诚实原则改成【任何时候都适用】(不只是对方问的时候), 并覆盖事件/人物/动作/感受。
//     · ai-response.js:
//       - 单聊记忆块外层标题: "(最高优先级,必须视为亲身经历)" → "(列出来的都真, 没列的就没发生过)"。
//         位置不动 (system 开头, 那是 v0.2.30.5+ 特意挪过来的, LLM 注意力问题)。
//     · settings-presets.js:
//       - Part 6 加【第六节: 提起我们之间发生过的事, 每一句都要有出处】
//         (三个出处: 长期记忆/变量记忆/当前对话上文; 输入→正确输出对照正例; 说出口前自检)。
//     · ?v= bump: vector-memory.js 0.0.46→0.0.47。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.155.0 —— 口头禅监测器 + 动态风格锚 (治"每个模型都有的八股")
//   · 现象 (用户原话): "每个模型都多多少少有八股, 固定的词汇句式经常说反复说 ——
//     GPT 是那种, 其他的各有各的, 但共同点就是不管三七二十一, 通篇高频出现的词汇句式。"
//     → 用户的观察抓得很准: 八股【因模型而异】, 共同点是【同一个词/句式通篇重复】。
//   · 为什么不能写进提示词 (和前两轮同一个原则):
//     八股词因模型而异 → 提示词里写"别用口头禅"是空话, 模型执行不了, 还会激活被禁模式。
//     只有【运行时统计这个模型刚说的话】才知道它到底在重复什么。
//     而且要给【具体证据】("『其实』你用了 6 次"), 不是抽象要求("别有口头禅")。
//   · 新增 modules/style-selfcheck.js:
//     - recordAiText(chat, text): 在【AI 消息落库那一刻】喂文本进来。
//       ⚠️ 不能靠回读 chat.history —— 消息本体在 IndexedDB 的 messages 表里,
//          内存里的 history 常常是空的 (之前查"角色上下文空了"那次踩过同一个坑)。
//     - buildStyleSelfCheckBlock(chat): 生成三块, 拼到提示词【最后】(末尾权重最高):
//       ① 口头禅块: 最近 20 条回复里超频的词 + 次数 (2~3 字中文滑窗, 功能词白名单过滤,
//          长词优先去重 —— "我觉得" 5 次就不再单报 "我觉")
//       ② 句式块: 开头/结尾重复 (3 字, ≥4 条且 ≥25%) + 长度雷同 ((最长-最短)/平均 < 0.35)
//       ③ 风格锚: 拿 AI 自己最近一条"干净"的台词当语气参照 —— 干净 = 不含被点名的超频词
//          + 不含助手腔 (不然等于把八股固定下来)
//     - 数据只存在内存 Map, 不写进 chat 对象 —— 免得污染备份导出。
//     - 只对单聊生效 (群聊是多角色混说, 词频统计没意义)。
//   · ai-response.js:
//     - 新增 buildStyleSelfCheckBlock() 包装 (失败不能影响聊天) + 单聊/推进模式两条路径都注入。
//     - AI 台词落库处 (主路径 + 推进模式) 调 recordAiText()。只算"说出口的话":
//       旁白/工具动作/离线文本都不算。
//   · ?v= bump: ai-response.js 0.0.70→0.0.71, 新增 style-selfcheck.js 0.0.1。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.156.0 —— 语气范例 (few-shot): 每个角色一份, 跟着角色走
//   · 用户提问: "每个角色的聊天记录是分开的是吗? 我把聊天记录给你, 你弄成 few-shot 我放哪里呢?"
//   · 查证: 是分开的 —— db.chats 存角色对象, db.messages 按 chatId 索引,
//     人设/记忆/设置全在各自 chat 里, 互不干扰。
//   · 【关键约束】用户的聊天记录在【他自己浏览器的 IndexedDB 里】, 我改不了
//     → 必须给他一个能自己填的地方 → 加一个设置项。
//   · 新增 modules/style-few-shot.js:
//     - parseFewShot(raw, chat): 解析 "谁：内容" 格式。说话人【等于角色名】
//       (chat.originalName / chat.name) 或属于 {ai, assistant, gpt, gemini, 模型...} → 算 AI 轮,
//       其他一律算用户轮 → 用户直接粘 Gemini 原始记录就能用, 不用改格式。
//     - buildFewShotBlock(chat): 生成范例块, 最多 8 轮 (取最近的), 单句截断, 整块上限 4000 字。
//   · ⚠️ 【为什么放提示词末尾, 不塞进 messages 当对话历史】
//     塞进 messages → 模型会当成"我们之间真发生过" → 直接制造共同回忆幻觉
//     (v0.2.154.0 刚治好的病, 别又请回来)。
//     放提示词末尾 → 模型清楚那是【示范】, 语气学得到, 记忆不污染。
//     所以块尾那句"范例里的事别当成共同经历"是必须的, 不能删。
//   · UI: index.html 角色设置里, 紧跟「对方人设 (AI Persona)」下面加 textarea
//     (id=ai-style-few-shot), 带格式说明和"范例不会被当成共同回忆"的提示。
//     回显 + 保存: modules/init-event-bindingsA.js (chat.settings.styleFewShot)。
//   · 注入顺序 (提示词末尾, 末尾权重最高): 范例(目标示范) → 风格锚(连续性)
//     → 口头禅监测(具体指控放最后)。单聊 + 推进模式两条路径都接。
//   · ?v= bump: ai-response.js 0.0.71→0.0.72, init-event-bindingsA.js 0.0.55→0.0.56,
//     新增 style-few-shot.js 0.0.1。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.157.0 —— 动态挖掘 + 自动刷新 (治"固定范例被当成指标")
//   · 用户原话: "如果是固定的, 怕模型以后每轮都去说那范例里面的话, 明明只是示范, 结果变成指标,
//     能不能做一个动态自动挖掘然后填入刷新的机制?"
//     ↑ 这个担心是对的, v0.2.156.0 的静态范例确实有这个风险。
//   · 根因: 范例是【固定文本】, 每轮都原样挂在提示词末尾 → 模型可能把它当成"该说的内容"而不是
//     "语气的参考", 于是复读。模型学到的是"样本", 不是"分布"。
//   · 改法 (四层, 每层对一层):
//     ① 【动态挖掘】AI 每说一句话, 在【落库那一刻】当场判定够不够格:
//          长度合理 / 不含八股词 / 不含助手腔 / 不含叮嘱式乌鸦嘴 / 跟用户那句话有词面交集(接得住话)
//        合格的进"好样本池"。池子存 chat.settings.goodSamples ——
//        【持久化】刷新页面/重开 App 都不丢, 约束不断档 (每轮随 chat 一起写进 IndexedDB)。
//     ② 【自动刷新/轮换】生成提示词时从池子里取【最新的 2 条】, 最近用过的几条短期内不再用
//        → 模型见到的参照物每轮都不同, 学到的是分布, 不是某一句。
//     ③ 【静态范例也轮换】语气范例(用户自己贴的 Gemini 记录)每轮只给 2 组, 游标往前推
//        → 8 组范例不会永远挂着, 复读风险大幅下降。
//     ④ 【相似即跳过】用户当前这句话跟某组范例的 user 句太像(Jaccard ≥ 0.6) → 跳过那组
//        → 直接掐死"用户问了同样的问题, 模型把范例答案背出来"这个最典型的复读场景。
//   · 附带修的 bug: AI_ALIASES 认不出"你:" —— buildFewShotBlock 生成的格式就是
//     "用户:… / 你:…", 解析时把"你"当用户轮 → 范例变成"用户说了两句、AI 一句没说", 整段失效。
//   · 新增"接话感"判据: 用户消息的 2~4 字滑窗有多少出现在 AI 回复里。
//     实测能自动区分: "你不是高压锅, 你是个容易漏气的小气球"(接得住) vs
//     "不过都八点半了小傻瓜…眼睛不酸呀?"(用户问技术, 它一个字没接, 转头关心身体) ← 乌鸦嘴。
//   · ai-response.js:
//     - 拼提示词之前调 setPendingUserText(chatId, 本轮最后一条用户消息)
//       (① 接话感判定要用; ④ 相似即跳过也要用)。
//     - 推进模式是 AI 主动开口, 用户这轮没说话 → 显式清空, 否则会拿上轮用户消息误判。
//   · ?v= bump: style-selfcheck.js 0.0.1→0.0.2、style-few-shot.js 0.0.1→0.0.2、
//     ai-response.js 0.0.72→0.0.73。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.158.0 —— 回扫老历史当种子池 (动态挖掘补最后一环)
//   · 用户问: "还是要我先填语气范例吗?"
//     → 查代码发现: v0.2.157.0 的动态挖掘只在【新消息落库那一刻】判定 →
//       【只能挖到以后新写的回复】。已经聊了几百轮的会话, 历史里那些写得好的老回复
//       (比如早期 Gemini 时期写的) 永远进不了池子 → 动态挖掘退化成"从零开始攒",
//       用户得先白聊几十轮才见效。
//   · 改法: 新增 seedFromHistory(chat) —— 主动扫一遍 IndexedDB 的 messages 表,
//     把历史上合格的回复也挖进来当种子。
//     · 只【读】聊天记录, 往 chat.settings.goodSamples 里写 → 聊天记录一根汗毛不动。
//     · 配对: 每条 AI 台词找它前面最近的一条【用户】消息, 用来判"接不接得住话"。
//     · 池子上限 12→40 (回扫一次灌进几十条, 给轮换留足空间; 每轮只用 2 条, 不占提示词)。
//     · 池子必须【时间升序】(新的在末尾) —— pickGoodSamples 是从末尾往前取"最新的"。
//     · 已回扫过且历史条数没变 → 不重复扫。
//   · 触发时机 (两处, 保证第一句话就有参照物):
//     · modules/chat-interface.js openChat() —— 进会话就扫, 用户还没打字就扫完了。
//     · style-selfcheck.js buildStyleSelfCheckBlock() —— 兜底, 任何构造提示词的路径都触发。
//   · 效果: 静态「语气范例」不再是必需品 —— 池子会自动从你自己的历史里长出来。
//   · 【大历史怎么办 — 实测数据】用户问"历史有几千条又当如何":
//     - 性能: 500→5ms / 3000→15ms / 6000→28ms / 12000→83ms / 20000→119ms
//       (分批读, 每批 3000 条, 批间 setTimeout(0) 让出主线程 → 不卡界面)。
//     - ⚠️ 原来 limit(1500) 会把【最早】的好样本切掉 —— 那批恰恰质量最高
//       (用户刚上手时模型状态最好)。→ 扫描上限提到 20000, 改成分批全量读。
//     - ⚠️ 每聊一轮 chat.messageCount 就变多, 拿它当"要不要重扫"的依据
//       → 每轮都全量重扫几千条。→ 回扫只在【首次】或【新增 >= 500 条】时才做
//       (SEED_RESCAN_GAP); 日常新增由 recordAiText 增量补。
//   · 【修一个把长句全砍掉的 bug】extractGrams 返回的是【数组】, 我当 Set 用了
//     (.size 是 undefined) → 重合度恒为 0 → 所有 >18 字的回复都被误判成"没接话"。
//     实测: 修之前池子里全是短句, "你不是高压锅/小气球"这种精品全被砍掉。
//     → overlapWithGrams 改收 Set, 并缓存用户句的 grams (几千条时省掉大量重复切词)。
//   · 【池子怎么选 40 条】实测用户语料 483 条 AI 回复里合格的有 129 条, 池子只留 40 条:
//     - ⚠️ 只取"最新的 40 条" → 全被最近场景占满 (实测清一色"盖严实/安心睡/晚安")
//       → 轮换 20 轮全是催睡, 那就成了新指标。
//     - ⚠️ 只按段取"每段最新" → 每段最老的好样本被丢掉。
//     - ✅ 现在: 等间隔取样 (整个时间轴均匀覆盖) + 最早 3 条保底 + 最新 3 条保底。
//   · 【轮换改成跨段取】以前从池子末尾往前取 = 永远只给最近那一种场景。
//     现在游标每轮 +1, 第 r 轮取 {r, r+K/2} → 一轮就横跨两个场景,
//     20 轮正好把 40 条走完不重复。
//   · ?v= bump: style-selfcheck.js 0.0.2→0.0.3、chat-interface.js 0.0.39→0.0.40。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// 2026-12-05 v0.2.159.0 —— 修两个 bug: 普通文本混入语气声 + "undefined" 气泡
//   · 用户原话: "早就在那些正常文本里的语气词不爽很久了"
//   · 【根因 1: 语气声标签】(chuckle)(breath)(sighs)(emm)… 是 MiniMax TTS 的
//     【语气声控制标签】, 只在语音消息里有意义 (发给 MiniMax 才发声)。
//     普通文本消息没有 TTS, 这些标签在气泡里就是纯噪音, 直接露给用户看。
//     而 Part 6 的活人感提示词还【鼓励】模型在普通文本里写它们 ——
//     实测用户语料 77 条 AI 消息里 43 条 (56%) 带标签。
//   · 修法 (三层):
//     ① 治本(提示词): Part 6 第四条从"（chuckle）（breath）（sighs）这种形式可以有"
//        改成"情绪写进句子里" + 正例(想笑就写"你倒是会算") + 陈述事实
//        (这类标签只属于语音消息, 普通文字里写了系统会直接删掉)。
//        —— 不写纯否定式禁令 (否定式禁令会激活被禁模式), 给正例。
//     ② 保底(落库层): 新增 tts-expression.js 的 stripTtsTagsForPlainText /
//        normalizePlainTextContent, 在【AI 文本消息落库前】剥掉语气声 +
//        <#x#> 停顿标记 + [[语音:x]] 指令。5 个落库点全部接上:
//        ai-response.js ×2 (单聊主路径 + 群聊路径)、ai-group.js、message-actions.js、cphone.js。
//        ⚠️ 剥在【落库前】而不是显示层 —— 落库前剥, 下一轮进 messages 的历史也是干净的,
//        模型不会看到"自己上一轮说过 (chuckle)"而继续学。
//        ⚠️ 语音消息不受影响 (走 type=voice_message, 语气声必须原样发给 MiniMax)。
//     ③ 防御(自动挖掘): style-selfcheck.js 的 judgeSample 拦掉 undefined/null/NaN,
//        免得"undefined"被当好样本挖进语气池。
//   · 【根因 2: "undefined" 气泡】旧代码写的是 String(msgData.content || msgData.message),
//     两个字段都空时 String(undefined) === "undefined" —— 用户气泡里凭空冒出一句字面量
//     "undefined"。实测用户语料里 12/04 08:11 和 12/05 00:21 各有一条。
//     → 修法: 空内容直接【跳过这条消息】(continue), 不生成空气泡。
//   · 回归(用用户真实语料跑): 修前 43 条带标签 + 2 条 undefined;
//     修后 残留标签 0 条, 剥完没内容被丢弃 2 条 (就是那两条 undefined)。
//   · ⚠️ 【语音消息不受影响】(2026-12-05 用户专门问的):
//     语音语气声照常能用。端到端实测:
//       模型产出 "(chuckle) 你终于来了！(breath) 等你好久了。"
//       → 落库 (case 'voice_message' 是 content: msgData.content, 原样) 一字不变
//       → speechText "(chuckle) 你终于来了！<#0.26#>(breath) 等你好久了。<#0.22#>"
//       → 发给 MiniMax 的那一份里 (chuckle)(breath) 还在 → 会真的发声。
//     git diff 佐证: tts-expression.js 【纯新增零删除】, parseTtsExpression /
//     sanitizeForMiniMax / insertSpeechBreaks / stripInterjections /
//     stripTtsTagsForDisplay / 19 项白名单 一个都没动。
//     顺带说明: 语音控制协议本来就有"【只对语音消息有效】"(ai-response.js:258),
//     但同一段里"## 2) 句中语气声 (可以放心用)"没限定只在语音, 再叠上 Part 6
//     "（chuckle）（breath）（sighs）这种形式可以有"(在提示词最末尾, 权重最高)
//     → 三处口径打架, Part 6 赢了, 普通文本 56% 带标签。
//     现在 Part 6 改成"这类标签只属于语音消息", 跟 :258 口径一致了, 矛盾消失。
//   · ?v= bump: tts-expression.js 0.0.3→0.0.4、ai-response.js 0.0.73→0.0.74、
//     ai-group.js 0.0.52→0.0.53、message-actions.js 0.0.37→0.0.38、
//     cphone.js 0.0.36→0.0.37、settings-presets.js 0.0.97→0.0.98、
//     style-selfcheck.js 0.0.3→0.0.4。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// ── v0.2.160.0 ─────────────────────────────────────────────────
//   【本轮】修「宠物指令外露 + 宠物没被真的照顾」（2026-12-05 用户实机截图）
//
//   现象: AI 说的是
//     行啊, 既然安安点名要我抱, 那我就勉为其难把它抱起来。
//     (pet_action, action='play', pet='张玄楼（安安）')
//   —— 指令原样露在气泡上, 宠物也没被真的陪玩。
//
//   根因（两个叠加）:
//     ① 格式: 提示词要求的是【JSON 对象】
//          {"type": "pet_action", "action": "play", "pet": "安安"}
//        模型把它当成了【Python 元组】塞进 text 的 content 里。
//        parseAiResponse 只认 JSON → 这条消息被当成普通文本 →
//          · 没人调 handlePetAction → 宠物没被照顾
//          · 原文原样落库 → 指令外露在气泡上
//     ② 名字: 模型写的是 pet='张玄楼（安安）'（群聊角色的显示名常带这种括号后缀）,
//        而库存里的名字是 '安安' → 就算格式对了, 精确匹配也会失败。
//
//   修法（三层）:
//     ① 解析层: 新增 modules/pet-action-directive.js（extract / strip），
//        ai-response.js 的 parseAiResponse 加一层包装 applyEmbeddedPetActions ——
//        把文本里内嵌的 pet_action 提成独立的 {type:'pet_action'} 消息 → 正常执行,
//        同时把原文里的指令片段剥掉 → 气泡干净。
//        ⚠️ parseAiResponse 是顶层声明 → 全局作用域 → init-features / cphone /
//           message-actions / video-voice-call / ai-group / proactive-wake
//           等模块调的都是这个包装版 → 【一处改, 全部受益】。
//        ⚠️ 用【括号配对扫描】而不是正则: 宠物名里可能带括号
//           (pet='张玄楼（安安）'), 正则遇到这个括号就断了;
//           扫描器认得全角/半角括号, 并且跳过引号里的内容。
//     ② 落库层: tts-expression.js 的 normalizePlainTextContent 顺带调 strip() 兜底 ——
//        任何没被认出来的形态也不会露给用户。5 个落库点自动生效, 零重复改动。
//        剥在【落库前】而不是显示层 → 下一轮进 messages 的历史也是干净的,
//        模型不会看到"自己上一轮写过 (pet_action, ...)"而继续学。
//     ③ 提示词层: settings-presets.js + pet-nest.js 的 pet_action 说明补上
//        "必须【单独作为一个 JSON 数组元素】" + 对/错正例。
//        —— 不写纯否定式禁令 (否定式禁令会激活被禁模式), 给正例。
//
//   另修: pet-nest.js 的 handlePetAction 找宠物改成【模糊匹配】
//     ① 完全相等 ② 去掉括号后缀后相等 ③ 括号里的内容当别名
//     ④ 一方包含另一方 (较短的一方至少 2 个字)
//     → '张玄楼（安安）' 能找到 '安安'。
//
//   另修②（这才是"AI 为什么把群里的人当宠物"的根因）:
//     pet-nest.js 的 buildPromptContext —— 小窝【空着】时原来返回空串,
//     提示词里【当前小窝状态】整段消失 → AI 根本不知道家里有没有宠物,
//     于是把聊天里的人当宠物, 乱发 pet_action (实测截图: pet='张玄楼（安安）',
//     那是群里的人)。现在小窝空着时明确告诉 AI "家里没有宠物, 不要发 pet_action"。
//     ⚠️ 缓存会跟着刷新: 领养走 doAdpet → refreshAll → renderAll → refreshCachedContext,
//        所以领了宠物之后这段会自动换成真正的宠物列表。
//
//   另修③: tts-expression.js 加了 stripPetActionFallback —— pet-action-directive.js
//     万一没加载上, 至少别让指令外露 (兜底只剥不执行: 宁可少做一次照顾, 也别露乱码)。
//     ai-response.js 的 applyEmbeddedPetActions 同样有这条兜底。
//
//   新增回归: tests/pet-action-directive.test.cjs
//   index.html 的 ?v=：新增 pet-action-directive.js 0.0.1、
//     tts-expression.js 0.0.4→0.0.5、ai-response.js 0.0.74→0.0.75、
//     pet-nest.js 0.0.40→0.0.41、settings-presets.js 0.0.98→0.0.99。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// ── v0.2.161.0 ─────────────────────────────────────────────────
//   【本轮】沙盒（影院 / 读书屋 / 旅行社）接上「说话规训」
//
//   用户实测原话（2026-12-06）:
//     "昨天去试聊了一下, 有明显感觉提示词和示例对模型有规训效果, 但是。。。
//      在旅行社沙盒里, 那货说话又开始难听起来, 乌鸦嘴,
//      在影院, 图书馆, 旅行社这些沙盒里是不是没有给他加入内置提示词和示例?"
//
//   —— 查下来是【真缺】, 不是错觉。主聊天 (ai-response.js) 在 system prompt 末尾
//      手动拼了三块, 而三个沙盒走的是完全另一条路, 这三块一个都没有:
//        ① Part 6 活人感兜底  buildHumanTonePromptBlock (只对自定义预设用户)
//        ② 语气范例 few-shot   buildStyleFewShotBlock
//        ③ 口头禅监测 / 动态风格锚 / 好样本池  buildStyleSelfCheckBlock
//
//   实测数据 (用脚本模拟 stripInstructionSystem 跑默认 single 模板):
//     模板 7073 字 → 沙盒只拿到 2334 字 (砍掉 67%)。
//     Part 6 的一/二/三/四/六条都还在, 但【语气范例】【口头禅监测】两条全无 ——
//     而这两块恰恰是最近几天专门做的规训, "外面有效、沙盒难听"的落差就在这儿。
//
//   修法: 新增一个托管入口, 三家沙盒共用一份, 不各写一遍。
//     · modules/style-selfcheck.js 新增 buildSandboxStyleBlock(chat):
//         拼 ① Part6兜底(仅自定义预设) + ② 语气范例 + ③ 口头禅监测,
//         顺序跟主聊天一字不差 (抽象规则 → 目标示范 → 具体指控, 末尾权重最高)。
//         没数据时返回空串, 不打扰正常对话; 任何异常都吞掉, 不能影响聊天。
//     · 三处接入 (都在宿主侧 —— 沙盒自己没加载这两个模块):
//         旅行社 modules/cove-walk-host.js: system 末尾 += 该块 (排在输出要求之后)
//         读书屋 modules/reading-room.js:  buildSystemPrompt 末尾 += 该块
//         影院   宿主 modules/cinema-room.js 的 buildCinemaHostContext 算好 ctx.styleText
//                → 走已有 cinema:context 通道发给沙盒
//                → 沙盒 modules/cinema-chat.js 的 buildSystemPrompt 末尾 += hostCtx.styleText
//
//   ⚠️ 为什么影院必须绕宿主: 影院沙盒的 script 清单里【没有】
//      style-selfcheck.js / style-few-shot.js, 沙盒自己调不到这两个模块。
//      跟 promptText 同一个道理 —— 宿主算好发过去。
//
//   新增回归: tests/sandbox-style.test.cjs
//   index.html 的 ?v=：style-selfcheck.js 0.0.4→0.0.5、cove-walk-host.js 0.1.9→0.1.10、
//     reading-room.js 0.1.9→0.1.10、cinema-room.js 0.35.3→0.35.4、cinema-chat.js 0.2.6→0.2.7。
//   ⚠️ cinema-sandbox/index.html 里那两个（cinema-room / cinema-chat）【也要同步 bump】——
//      那个 iframe 页面有自己的 script 标签, 只改主 index.html 管不到它。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//      不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
//      另外 cinema-sandbox/index.html 也会被 '/index.html' 那条命中走 cache-first,
//      bump 之后新 cache 是空的 → 首次走网络 → 沙盒页里新的 ?v= 才生效。
// ── v0.2.162.0 ─────────────────────────────────────────────────
//   【本轮】角色设置里能看到「自动学到的语气」了
//
//   用户原话（2026-12-06）:
//     "角色设置里的语气范例一直是最开始我提炼的内容, 不是说动态挖掘吗?
//      后面挖掘的什么我看不到吗"
//
//   —— 挖掘一直在跑, 也能看到, 只是没做界面。查证:
//     · 入口: ai-response.js ×2 (单聊主路径 8211 / 推进模式 8804) 调
//             StyleSelfCheck.recordAiText(chat, aiMessage.content)
//     · 判定: style-selfcheck.js 的 recordAiText → judgeSample 通过 →
//             push 进 chat.settings.goodSamples (上限 40)
//     · 落库: 紧接着 messageStore.addMessageToChat → persistChatMeta →
//             db.chats.put(chat) —— settings 一起存了, 刷新/重开 App 都不丢
//     · 注入: pickGoodSamples 每轮挑 2 条拼进提示词
//   真正的问题: 设置界面的 textarea 绑的是 chat.settings.styleFewShot(手填的),
//   而 goodSamples 从来没在任何界面上出现过 → 用户以为挖掘没生效。
//
//   修法: index.html 在【语气范例】输入框下面加一块只读展示 (#ai-style-auto-samples),
//     init-event-bindingsA.js 打开设置时把池子摊开:
//       · 显示条数 + 最新在最上面 (池子是 push 顺序)
//       · 每条截断 60 字, textContent 渲染 (AI 说的话不能当 HTML 解析)
//       · 池子空时区分两种原因: 没回扫过 vs 回扫了但还没挖到
//
//   ⚠️ 只展示, 【不回写】textarea —— 手填的是"完整对话范例", 自动池是"单句好台词",
//      两个来源都会进提示词, 混在一起就分不清哪句是哪来的。
//
//   index.html 的 ?v=：init-event-bindingsA.js 0.0.56→0.0.57。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//      不 bump 就一直发旧 index.html, 那块新界面根本到不了手机。
// ── v0.2.163.0 ─────────────────────────────────────────────────
//   【本轮】好样本池支持【收藏】—— 喜欢的不再被挤掉
//
//   用户原话（2026-12-06）:
//     "不如设置一个收藏, 看到喜欢的不愿意被挤掉的, 手动收藏固定, 没收藏的正常挤掉"
//
//   背景: 池子上限 40 条, 原来的淘汰是纯先进先出 (while (pool.length > MAX) pool.shift()),
//   不看好坏 —— 早期挖到特别好的句子, 聊久了会被后来的挤出去。
//
//   修法:
//     · 好样本每条多一个 pin 字段。在角色设置里点 ☆ 就收藏, 点 ★ 取消。
//     · 新增 trimGoodPool(pool): 收藏的【不占】GOOD_POOL_MAX 名额, 永远保留;
//       只从【没收藏的】里从旧到新挤。所以 GOOD_POOL_MAX 现在的准确含义是
//       【非收藏条数的上限】, 池子总量可以是 40 + 收藏数。
//     · 新增 toggleGoodSamplePin(chat, text): 改 pin + 立刻落库
//       (走 messageStore.persistChatMeta, 跟 seedFromHistory 同一条路)。
//       收藏上限 GOOD_PIN_MAX = 20, 满了拒绝并返回 reason='pin_full'。
//     · 界面上收藏的排最上面, 一眼能看出哪些被固定了。
//
//   ⚠️ 顺带修了一个真 bug (seedFromHistory 里):
//      回扫老历史时合并池子写的是 merged.push({ t: p.t, ts: ... }) ——
//      【pin 字段被丢掉】。回扫一次所有收藏就没了, 合并完还会被当普通样本挤掉。
//      现在合并时带上 pin, 并且采样前先把收藏全保住 (它们不参与采样、不占名额)。
//
//   index.html 的 ?v=：style-selfcheck.js 0.0.5→0.0.6、init-event-bindingsA.js 0.0.57→0.0.58。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//      不 bump 就一直发旧 index.html, 收藏按钮根本到不了手机。

// ── v0.2.169.0 ─────────────────────────────────────────────────
//   【本轮】撤掉「自动挖掘」, 改成用户手动设精选
//
//   用户原话 (2026-12-06):
//     "你这自动挖的全是低质量对话啊, 甚至把那个别什么什么的乌鸦嘴都挖进去了"
//     "真的没必要去规定长短 ... 越是在聊天记录里出现得少的语料, 说明越活"
//     "算了, 我看我们别忙活了, 想用一种机械的办法去评判一句话说好是坏本来就难实现,
//      不如这样, 撤掉这个自动挖掘, 改为在每句气泡上长按弹出来的那个多选, 复制, 引用的
//      弹窗里增加一个设精选, 到时候我自己看着什么写得好, 自己把那句手动加入精选"
//
//   【为什么机械判据做不成 —— 有实测数据】
//     自动挖掘靠 judgeSample 判"这句够不够格当范例"。逐条查下来:
//       · 乌鸦嘴的定义我【记错了】—— 用户说的是"做个啥 + 别 + 后面必是诅咒"
//         (吃饭别噎着 / 走路别摔着), 不是"叮嘱式关心"。
//       · 【接话感】判据在误杀用户认可的好句: 用户亲手给的 8 组语料里 4 句
//         词面重合度 = 0 被判"没接话"杀掉 —— 因为那几句是"接住了但换了说法"
//         ("我们三抱一团" -> "留个位子"), 字面天然没交集。
//       · 拿"认错/服软"当淘汰理由 —— 用户当面纠正: "不是不能认错服软, 但说话要活人气啊"。
//     → 机械判"好"本来就是死胡同, 交给人判断。
//
//   【改动明细】
//     · modules/style-selfcheck.js
//       - 新增 AUTO_MINING_ENABLED = false: 自动入池 + 回扫历史整个停掉
//         (判定代码保留, 不执行 —— 以后想开回来翻一下开关就行)
//       - 新增 addFeaturedSample(chat, text): 手动加入, 一律 pin=true (不会被挤掉)
//       - 新增 removeGoodSample / clearGoodPool: 删精选 (+ 写黑名单)
//       - recordAiText 的【词频统计】保留 —— 口头禅监测全靠它
//     · modules/message-actions.js: 长按菜单里「设精选」只对 AI 说的话显示
//     · modules/init-event-bindingsB.js: 绑定「设精选」按钮
//     · modules/init-event-bindingsA.js: 角色设置里改成「我精选的语气」, 只留删除
//     · index.html: 菜单加 mark-featured-message-btn; 设置区文案改写
//     · index.html 的 ?v=: style-selfcheck 0.0.8->0.0.9 / init-event-bindingsA
//       0.0.58->0.0.59 / init-event-bindingsB 0.0.47->0.0.48 / message-actions
//       0.0.38->0.0.39
//     · tests/good-sample-quality.test.cjs: 新增 (64/64)
//       锁住用户给的 8 句好样本 + 手动精选 + 自动挖掘已关
//     · tests/auto-style-visible.test.cjs: 文案断言跟着改
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first。
//
// ── v0.2.170.0 ─────────────────────────────────────────────────
//   【本轮】加「设反例」—— 用户手动标"这句 AI 不要学"
//
//   用户原话 (2026-12-06):
//     "我的意思是, 需要惩罚的句子也由我来选, 但是如何才能让模型觉得受了惩罚下次避免,
//      有什么模型微调的方法可以用吗"
//     → 拍板: 批注可选, 现在就做。
//
//   【先说清楚机制 —— 模型没有奖惩】
//     模型不记得上次被罚过, 也不在乎。它只是把上下文当指令读。
//     所以"惩罚"在提示词层面【只有一种实现】:
//       把不该学的东西, 连同"为什么不对 / 该变成什么"一起写进上下文。
//     三条有项目依据的规矩:
//       ① 直接贴坏句子有风险 —— 模型可能当成"要学的范例"
//          (v0.2.157 范例复读的根因: 固定文本原样挂末尾 -> 模型当成"该说的内容")
//          → 反例必须【明确标注是反例】且【配一条正例】
//       ② 说"改成什么", 不说"不要什么" —— 否定式禁令会激活被禁模式
//          (style-selfcheck.js 顶部注释原话: "模型执行不了, 只会激活被禁模式")
//       ③ 给具体证据, 不给抽象评价 —— "只表态, 不给东西" 能执行, "不像你平时说话" 不能
//
//   【关于"模型微调" —— 结论是不可行, 但正负配对能拿到 80% 效果】
//     真正的 fine-tuning / LoRA 在这个项目里做不到:
//       · 用户调的是 API 模型 (DeepSeek/Gemini), 不是自己的模型
//       · 要 GPU + 训练环境 + 成对正负样本
//       · 用户用免费档, 额度是硬约束
//     替代 (按性价比):
//       正负配对 few-shot (本轮做的) > 思维链自检 (scene_check) > 前缀固化
//
//   【实测: "整句模板成簇"这个思路不成立】
//     试过用两两 Jaccard 相似度抓"同一模子套出来的句子" —— 用户给的 5 条坏样本
//     彼此相似度是 0.000 (它们是五种不同的坏, 不是一个模子), 真实语料里也一对都找不出。
//     → 所以不加这个维度。惩罚只抓【客观重复】(词重复/首尾重复/长度雷同),
//       那三块本来就有, 本轮没动。
//
//   【改动明细】
//     · modules/style-selfcheck.js
//       - 新增 addAntiSample(chat, text, note) / removeAntiSample(chat, text)
//       - 新增 buildAntiSampleBlock(chat): "【这几句不要学】" + 理由 + "改成这样"配正例
//       - autoAntiReason(t): 没批注时用客观信号自动分类 (敷衍/诅咒/八股/太短)
//       - buildStyleSelfCheckBlock 里把反例块插在精选块【后面】(正反相邻, 对比清楚)
//       - 上限 ANTI_MAX = 20 (反例比正例危险, 多了污染上下文)
//     · modules/message-actions.js: 「设反例」也只对 AI 说的话显示
//     · modules/init-event-bindingsB.js: 绑定「设反例」+ 可选批注输入框
//     · modules/init-event-bindingsA.js: 角色设置加「我标的反例」展示区 (可删)
//     · index.html: 菜单加 mark-anti-sample-btn; 设置区加反例区块
//     · index.html 的 ?v=: style-selfcheck 0.0.9->0.0.10 / init-event-bindingsA
//       0.0.59->0.0.60 / init-event-bindingsB 0.0.48->0.0.49 / message-actions
//       0.0.39->0.0.40
//     · tests/anti-sample.test.cjs: 新增 (37/37)
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first。
//
// ── v0.2.171.0 ─────────────────────────────────────────────────
//   【本轮】把今天所有「治逻辑」的改动全部撤销, 回到 v0.2.160.0 的基线
//
//   用户实测原话 (2026-12-06 晚):
//     "遭了, 我试聊了一下, 我们今天一番骚操作搞砸了, 现在所有的模型, 包括Gemini,
//      回复都有一种淡淡的死感, 每次回复必然只有两个气泡, 偶尔三个, 说的全是极度安全的话,
//      虽然没看出来幻觉, 乌鸦嘴, 八股和逻辑错误, 但所有的模型变成了那种特别死的感觉,
//      没有角色性格, 既不风趣幽默, 也不毒舌嘴贱, 感觉是模型为了安全, 只说那绝对安全
//      不出错的万金油话术, 甚至不像跟我聊催我睡觉。"
//     "我仔细回想了一下, 昨天晚上还嘴贱的不行, 虽然有逻辑错误, 那肯定是今天的改动有问题"
//     → 决定: "先把所有治逻辑的改动全部撤销, 包括在思维链上动的手脚"
//
//   【撤销了什么】
//     · modules/settings-presets.js 整个回到 v0.2.160.0 (逐字节比对确认一致)
//       - v0.2.164.0 的 Part 6 第七条 (三类自问 + 3 对正反例)
//       - v0.2.166.0 的思维链 scene_check 字段 + 2.1 专节 + 群聊模板 + 禁漏名单
//     · modules/ai-response.js 整个回到 v0.2.160.0 (逐字节比对确认一致)
//       - v0.2.165.0 的推进模式 continue + 兜底剥思维链 (stripThoughtChainFromRawText)
//     · modules/style-selfcheck.js: 删掉 buildSandboxSceneCheckBlock
//       (v0.2.167.0 / v0.2.168.0 的沙盒画面自检)
//     · modules/cinema-chat.js: 回到 v0.2.161.0 (去掉 dropSceneCheckParagraphs)
//
//   【为什么这会造成"死感"】(复盘, 供以后别再犯)
//     新增的提示词内容全是【强结构化的对偶/清单/三段式】:
//       · "三类最容易翻车的地方, 挨个问自己一句" + ①②③
//       · "✗ ... ✓ ..." 三对正反例
//       · "发现问题 → 改成什么"
//     模型直接学成了【分点作答的格式 + 只挑不会出错的说法】——
//       · 每次回复规整成两三段 -> 用户看到的"必然两个气泡, 偶尔三个"
//       · 每句先自我审查一遍 -> 只敢选最安全的那版 -> "极度安全的话"
//       · 3 对正反例的正解全是"改得更准确"(侧过脸冲我笑 / 谁蹬都行),
//         没有一个是"改得更有趣/更嘴贱" -> 学到的映射是"发现不对 -> 改成更平淡"
//     ⚠️ 而且"✗ scene_check: 空 (默认没错, 实际错了)"这句明确告诉模型
//        "留空 = 错" -> 模型不敢留空 -> 每句都被审一遍 -> 保守。
//
//   【保留了什么】
//     · v0.2.161.0 沙盒接说话规训 (buildSandboxStyleBlock + 三个调用点 + cinema-chat.js)
//     · v0.2.162.0 / v0.2.163.0 展示与收藏的底子
//     · v0.2.169.0 手动「设精选」+ 删除 + 黑名单
//     · v0.2.170.0 手动「设反例」+ 可选批注
//     ⚠️ 已删 tests/thought-chain-leak.test.cjs (它测的是被撤销的 v0.2.165.0)
//
//   【回归测试】
//     - tests/good-sample-quality.test.cjs (新建)
//     - tests/anti-sample.test.cjs (新建)
//     - tests/auto-style-visible.test.cjs (文案跟着改)
//     - tests/sandbox-style.test.cjs (v0.2.161.0 带回来的)
//     全套 29 过 / 6 失败 (与 v0.2.160.0 基线逐项一致: 5 个缺 puppeteer-core + 1 个 pet-image)
//
//   index.html 的 ?v=: style-selfcheck 0.0.10->0.0.11 / init-event-bindingsA
//     0.0.60->0.0.61 / init-event-bindingsB 0.0.49->0.0.50 / message-actions
//     0.0.40->0.0.41 / cinema-chat 0.2.8->0.2.9 / cinema-room 0.35.5->0.35.6 /
//     reading-room 0.1.11->0.1.12 / cove-walk-host 0.1.11->0.1.12
//   cinema-sandbox/index.html 的 ?v=: cinema-chat 0.2.6->0.2.9 / cinema-room 0.35.3->0.35.6
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first。
// ── v0.2.173.0 ─────────────────────────────────────────────────
//   【本轮】让用户手填的「语气范例」真正起作用
//
//   用户实测原话 (2026-12-06 晚, 附截图):
//     "起码红圈里的得起作用吧"
//     "那是你改版之前精选的, 但除了精选, 之前红圈里填的有用户语言啊"
//     "你是不是弄了个示例句子框, 合着模型根本没看见？"
//
//   【真凶】不是"没被看见", 是【被末尾那块压过去了】:
//     提示词末尾的顺序 (改之前):
//       ① 语气范例 (用户手填, 【带用户上下文的完整对话】)  ← 真正的示范
//       ② 精选块 (【两句没有上下文的孤立金句】) + "照这个语气接着说" "学这个腔调"
//     ② 在【最后】→ 末尾权重最高 → 模型被锚定成"学这两句短金句的腔调",
//     而不是"看这几段完整问答怎么接话"。
//     结果: 用户手填的完整范例明明在里面, 一点没学到。
//
//   【改了什么】
//     · modules/ai-response.js (单聊 + 推进模式) / modules/style-selfcheck.js
//       (buildSandboxStyleBlock): 【few-shot 挪到整段提示词的最后】,
//       精选/反例/口头禅监测挪到前面。三条链路顺序统一。
//     · modules/style-selfcheck.js:
//       - addFeaturedSample(chat, text, prevUser): 精选连同它【前面那句用户说的话】
//         一起存 (u 字段)
//       - 新增 enrichFeaturedWithUserCtx(chat): 给存量精选补配对用户句
//         (按 ts 去 messages 表找前面最近的用户消息)
//       - 精选块渲染成对话形式 ("用户：xxx / 你：yyy"), 跟手填范例形态一致
//     · modules/init-event-bindingsB.js: 设精选时往前找最近的用户消息一起存
//       (Gemini 一句话拆成多个气泡连发 → 要跨过好几条)
//     · modules/init-event-bindingsA.js:
//       - 【语气范例输入即自动保存】(700ms debounce → chat.settings + 落库)
//         起因: 填了但没点【保存】→ 界面上有内容, 提示词里是空的, 看不出来
//       - 新增 updateFewShotHint: 在框下面显示"现在有几组范例真的进了提示词"
//         + 精选/反例条数 → 把"填的东西进没进提示词"变成【看得见】的
//       - 顺手删掉一行残留的无意义表达式
//     · index.html: 加 hint 元素 + 说明补"打字即自动保存"
//     · ?v= bump: style-selfcheck 0.0.11→0.0.12、ai-response 0.0.76→0.0.77、
//       init-event-bindingsA 0.0.61→0.0.62、init-event-bindingsB 0.0.50→0.0.51。
//
//   【要用户自己做的一件事】
//     把语气范例重新粘一次 (或者不用重粘 —— 自动保存已经在了, 但旧内容的
//     DOM 值刷新就没了, 粘一次最稳)。贴完看框下面那行提示:
//     "语气范例 N 组会进提示词" —— 有这行字就是真的进去了。
//
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机.
////
// ── v0.2.172.0 ─────────────────────────────────────────────────
//   【本轮】修「语气范例根本没进提示词」+ Part 6 正例在教平淡
//
//   用户实测原话 (2026-12-06 晚):
//     "为什么加了示例句型, DeepSeek 还是一点没学到 Gemini 那种活人感十足的嘴贱语气呢,
//      是示例没被看见吗"
//     "你不是弄了个示例句子框吗？合着模型根本没看见？"
//     "去其实聊天测试之前都是把原来的聊天记录清空了才聊的"
//
//   【诊断结论】(用用户真实语料 + 导出 settings 实证, 不是猜)
//     ① 范例块是【空的】—— 用户导出的 chatData.settings (73 个键全在) 里
//        没有 styleFewShot / goodSamples / antiSamples。
//        buildFewShotBlock 第一行就是 if (!raw) return '' → 返回空串。
//        → 语气范例框从来没被填过并保存过 (两个角色都确认)。
//     ② 就算填了, 解析器会把它打残 —— 用真实语料 (610 行) 实测:
//        Gemini 习惯一句话拆成 2-3 个气泡连发 → 原来每个气泡单独成一组,
//        于是提示词里【一行「用户：」都没有】, 全是孤立金句。
//        模型只能学到"这人爱说怪句子", 学不到"怎么接话"。
//        实测修复前: 2 组 / 0 行用户上下文 / 2 行台词 / 块长 195 字。
//     ③ Part 6 第一节的正例本身在教平淡 ——
//        原来的 ✓ 全是"吃的啥呀 / 走去哪儿啊 / 嗯！为啥 / 好事啊",
//        换任何一个角色都说得通 = 通用模板句 = 助手腔 = 死感。
//        而第四节在教"想嘲就写'哟，翅膀硬了是不是'"(带情绪),
//        但第一节那 6 组 ✗/✓ 对照是强格式信号, 模型跟着第一节走。
//     ④ 量级差 222 倍 —— few-shot 给 2 组, messages 数组里 AI 台词 443 条。
//        (注: 用户测试前会清空聊天记录, 所以他那个场景下历史是空的,
//         提示词里唯一的示范来源就是 Part 6 + 语气范例框。)
//
//   【改了什么】
//     · modules/style-few-shot.js:
//       - parseFewShot: AI 连着发好几个气泡 → 并进同一组 (多行连起来),
//         不再拆成没有用户上文的孤立组。对外契约不变 (ai 仍是字符串)。
//       - 截断优先留【有用户上文】的组, 剩下的名额才给"AI 主动开口"的组。
//       - TURNS_PER_ROUND 2→4: 一轮给 4 组, 模型才看得到"怎么接话"。
//       - MAX_AI_PER_TURN=3: 一组里 AI 气泡最多留 3 条 (防止学到"一次回一大串")。
//       - 新增 parseFewShotJson: 直接粘 330 导出的 JSON 也能解析
//         (原来要手工把几百条整理成 "谁：内容", 实际上根本做不到)。
//       实测修复后: 4 组 / 4 行用户上下文 / 12 行台词 / 块长 ~530 字。
//     · modules/settings-presets.js:
//       - Part 6 第一节【只换正例内容, 不动结构】—— ✗ 一律不动,
//         ✓ 全换成"带用户刚给的那个具体东西 / 带情绪落点"的形态。
//         ⚠️ 刻意【不新加章节】: 提示词里的结构化清单会被模型当格式模仿
//            (2026-12-06 刚踩过这个坑, 死感就是这么来的)。
//       - ⚠️ 没塞角色专属的词 (沈清越的"崽"/"傻宝贝") —— Part 6 是全局常量,
//         所有角色共用; 角色专属的味道靠 few-shot (用户自己贴的记录)。
//     · index.html: 语气范例框的说明补一句"可以直接粘导出的 JSON"。
//
//   【要用户自己做的一件事】
//     去【角色设置 → 语气范例】把导出的 JSON 粘进去, 并【点保存】——
//     之前两个角色的 settings 里都没这个键, 说明从没保存过。
//     (清空聊天记录不影响它: 它存在 chat.settings 里, 不在 messages 表。)
//
//   ?v= bump: style-few-shot.js 0.0.2→0.0.3、settings-presets.js 0.0.101→0.0.102。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
//
//
// v0.2.174.0 (2026-12-07): 花园小屋接入 330 首页 (room-mcp-kit 纯前端化后并入 330 主线)。
//   · index.html:
//     - 首页 dock 原「字体」图标位 → 改成「花园小屋」(onclick=openGardenRoom())。
//     - 「字体设置」整页搬到【外观设置】(#wallpaper-screen) 里, 字体设置页自己的返回键
//       从 showScreen('home-screen') 改成 showScreen('wallpaper-screen')。字体设置页本身没动。
//     - 新增 <script src="modules/room-host.js?v=0.1.0" defer> —— 宿主桥接。
//   · modules/room-host.js (新建): 全屏 iframe 打开 room-sandbox/, 再点一次退出;
//     暴露 window.gardenRoomCommand(cmd) 给 330 的 AI 指挥 companion
//     (取代以前那套 room-mcp-kit MCP 工具 —— MCP 注册已删, 不再有 18452 服务)。
//   · room-sandbox/ (新建, 28.8MB): 小屋本体。room/embed-bridge.js 是 330 专属桥接
//     (沙盒里点左上角 ⌂ HOME = 退出回 330 首页; 宿主命令转给沙盒自己的 __roomServiceClient)。
//   · translations.js: 加 homeAppRoom (中/英)。
//
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 就一直发旧 index.html, 那个新加的 room-host.js script 标签根本到不了手机,
//     表现是「首页没有花园小屋图标」而不是「图标点了没反应」。
//
//   · 预缓存只放【壳】(~1.7MB): 小屋页面 + 三个 js + room.css + phaser + 5 个房间种子。
//     那些大 PNG (garden/ground.png 6MB 等) 不进预缓存 —— SW install 期拉 28MB 会拖垮安装。
//     它们靠下面 fetch 拦截里的 '/room-sandbox/' 走 cache-first, 第一次进小屋之后自动进缓存,
//     之后断网也能开 (跟 cove-walk / reading-sandbox 一个套路)。
//   · fetch 拦截加 '/room-sandbox/': 带 ?v= 的走 network-first (改了立刻生效),
//     不带 ?v= 的走 cache-first + 后台更新 (资源/种子/大图)。
//     ⚠️ room-sandbox/index.html?v=0.1.0 自带 ?v= → network-first, 不会被旧缓存卡住。
//
//   · 顺手清掉 X 功能的最后残留: index.html 里那行 pp.js (5MB 混淆的「X 社交 App」
//     子系统) 的 script 标签 + sw.js 里它的两处引用 (预缓存 + fetch 拦截)。
//     X 的 UI 早就删干净了, 但这行外部 script 一直留着 → 它每次都在跑,
//     自己注入 35 个 x-* DOM + 往 window 挂 531 个全局。
//     ⚠️ 它是 defer 链第 3 个脚本 —— 网络一挂, 后面 126 个模块脚本【全部不执行】,
//        症状是整页所有全局消失 + 控制台零报错 (全新环境/清缓存必踩)。
//     已核对活代码对它的全局零依赖 (submitComment / switchProfileTab /
//     addNewCategory / deleteCategory 四处同名命中全是别的功能, 自己有定义)。
//     ⚠️ 同域的 1-second-of-silence.mp3 保留 —— modules/tts-audio.js 在用。
// v0.2.176.0 (2026-12-07): 精炼长期记忆的【观影剧情段】补字数下限 + 必须写明看到第几集。
//   · modules/memory-summary.js 规则 6/7: 剧情段【至少 200 字】(原来只有上限 500、没有下限 ——
//     模型最省力又全合规的写法就是"剧名 + 一句概括", 用户实测就是这样被压成一句);
//     剧情段必须写清"看到第 N 集 / 第 N 段"; 剧情段完全不占总字数额度。
//   · ?v= bump: memory-summary.js 0.0.45→0.0.46。
// v0.2.179.0 (2026-12-08): 花园小屋·聊天 (窄输入条 + 头顶气泡) + 后台巡视改走【后台活动 API】。
//   · room-sandbox/room/room-chat.js (新建): 小屋里的聊天【输入条】—— 屋里不再有浮层面板,
//     只剩卡片最底下一条窄输入框。消息走 parent.postMessage 给 330 宿主 → 宿主写进
//     【330 主聊天框的同一个会话】→ 调 triggerAiResponse() (主聊天框那条完整链路)。
//     所以人设 / 预置提示词 / 记忆 / 世界书 / 历史 一个字没少 —— 因为那就是同一套。
//   · room-sandbox/index.html: 顶栏「聊天」按钮和 #room-chat-panel 整个删掉,
//     换成 #room-chat-form (输入框 + 发送按钮) + room-chat.js 标签。
//   · room-sandbox/room/room.css: 面板那一整段样式删掉, 换成 .room-chat-bar (胶囊条)。
//   · room-sandbox/room/RoomServiceClient.js: 新增 sayOwner() —— 【用户自己】头顶冒泡。
//   · room-sandbox/room/embed-bridge.js: kind:'say' 支持 who:'owner' (默认 companion)。
//   · room-sandbox/room/scenes/RoomScene.js: 长气泡按字数自动降字号 (26→21→18px)
//     + 多停一会儿 (4.5s~12s), 上限 80 字 —— 不然长回复能盖住半个屏幕。
//   · modules/room-host.js: handleRoomChat() 里给【owner】也冒一个泡;
//     speakInRoom() 改成【只冒头顶气泡, 全文留 330 主聊天框】。
//   · modules/ai-response.js: 一次 AI 回复只冒一个气泡 (多段合并 / say 台词并进去),
//     修掉"后一个气泡把前一个盖掉"。
//   · modules/room-proactive.js: 后台自主巡视改走【后台活动槽位】
//     (resolveApiSlotConfig('background'), 跟宠物屋说话同一套), 不再调主 API。
//     ⚠️ 只换【API】—— 上下文一个字没少: 还是 buildProactiveContext 那套完整的
//     (人设 / 预置提示词 / 记忆 / 世界书 / 多层总结 / 关联记忆 / 亲属卡 / 表情包 / 历史)。
//     (用户 2026-12-08 原话:「巡视也给全套, 我只是换API, 不是要精简内容」)
//
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v=, SW 对它是 cache-first ——
//     不 bump 手机上还是旧版, 表现是"小屋还弹那个旧面板 / 巡视还在烧主 API"。
//   · 预缓存加 './room-sandbox/room/room-chat.js' (共 137 项)。
//   · 2026-12-08 浴室新增用户新画的「浴缸」:
//     贴图 room-sandbox/room/assets/room-v2/game/furniture/bathtub/back.png (运行时加载, 不进预缓存);
//     manifest 加贴图键 v2-bathtub-back (?v=furniture8→furniture9);
//     data/rooms/bathroom/initial-state.json 加家具 bathroom-bathtub-1 (含逐格 solid 遮罩)。
//     ⚠️ bathroom/initial-state.json **在**预缓存清单里 → 必须跟着 CACHE_VERSION 一起 bump,
//        否则手机上还是没有浴缸的旧种子数据。
//   · 2026-12-08 小屋页支持 ?room=<roomId> 直接打开某间房 (例: room-sandbox/index.html?room=bathroom),
//     方便直接看某间屋子的效果, 不用先在客厅走门。
//   · 2026-12-08 用户要求删掉「摆位」那套 (原话:「我看见这个界面多了一个摆位,
//     其实点那个建造模式按钮就可以挪动家具了, 你把这个摆位的相关删了吧」):
//     room-sandbox/index.html 去掉 .room-pose-controls 整块; room.css 去掉 .room-pose-* ;
//     room/main.js 去掉摆位面板逻辑 + room:pose-* 事件协议;
//     RoomScene.js 去掉摆位手柄 / 拖拽 / 面板状态广播那套。
//     ⚠️ 保留 applyLocalSlots / saveFurnitureSlots / furnitureSlotsSnapshot ——
//        那是槽位数据的存取底座 (RoomServiceClient.updateFurnitureSlots 公开 API 在用),
//        删了用户以前调好的坐姿会丢, 公开 API 也会坏。
//     ?v= bump: room/room.css pose7→pose8、room/main.js pose48→pose49、
//     scenes/RoomScene.js pose56→pose57 (main.js 里 import 那行)。
//
// v0.2.180.0 (2026-12-09): 修「生图站出了图, PWA 里哪哪都看不见图」。
//   症状: 用户实测生图站有 2 条生成记录 (1024x1792), 但相册/朋友圈/聊天里都没有图。
//   根因: 情侣空间相册把整张 base64 图【原样塞进 localStorage】(coupleAlbum_<charId>)。
//     浏览器给 localStorage 的总上限约 5MB, 一张 1024x1792 的图转 base64 就有 3~5MB
//     ⇒ setItem 必抛 QuotaExceededError; 而旧代码把它 catch 掉只打一行 console
//     ⇒ 照片【整条】没落库 (连配文都没了), 用户全程不知情, 图也白花了。
//   改动:
//   · 新增 modules/couple-album-store.js —— 统一压缩 (长边 1024 + webp/jpeg, 目标 ≤140KB)
//     + 落库兜底 (父页面和相册子页共用这一份实现),
//     父页面和 330--main/index.html 两边共用;
//   · couple-space.js: 落库前压图 + 把老照片一起瘦身 + 配额满了把最早一张降级成文字 + 明确报错;
//   · 330--main/index.html: saveAlbumPhotos 改成 async(压图+兜底), 所有调用点改 await;
//   · 自动相册生图那个【空的 catch】补上报 (生图失败不再无声无息);
//   · 生图站返回【图片链接】时 fetch 跨域失败不再整张丢掉, 退回存链接 (至少 <img> 能显示)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v=, SW 对它是 cache-first;
//     330--main/index.html 也不带 ?v= (走 '/index.html' 那条 cache-first)
//     ⇒ 不 bump 手机上还是旧版, 改动等于没改。
//   ?v= bump: couple-space.js 0.0.42→0.0.43 (新挂 modules/couple-album-store.js?v=0.0.1)。
//
// v0.2.181.0 (2026-12-09): 宠物屋 —— 宝宝分不清谁是谁爸谁是谁妈。
//   症状: 用户实测「现在宠物屋的宠物分不清谁是爸爸谁是妈妈」。
//   改动:
//   · 小屋管理(齿轮)面板里加一栏「爸爸妈妈」: 谁是爸爸 (没定 / 我 / TA);
//   · 存的是【相对值】(我 / TA) 不是名字 —— 宠物是在【当前聊天】里说话的,
//     AI 家长 = 那个会话的角色, 换个角色「TA 是爸爸」照样成立, 存名字反而会串;
//   · 默认「没定」→ 提示词还是老样子(只叫「爸爸妈妈」, 不判谁是谁),
//     别替用户瞎定 —— 之前提示词里是刻意不判的(见 pet-speech.js 硬规矩⑤);
//   · 用户定了之后, 宠物说话才写明「X 是你的爸爸, Y 是你的妈妈」;
//   · 顺带修: 用户昵称是 '{{user}}' 占位符时不再漏到提示词/界面上。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v=, SW 对它是 cache-first。
//   ?v= bump: pet-nest.js 0.0.41→0.0.42、pet-speech.js 0.0.7→0.0.8、
//             css/pet-nest.css 0.0.20→0.0.21。
// v0.2.182.0 (2026-12-09): 旅行社 (云中漫步) 写回主聊天时【每组对话都是反着的】。
//   症状 (用户实测): 「在旅行社沙盒里聊天的内容在写入主聊天框的时候,
//     会把用户先发的信息放在 AI 后回答信息的后面, 每一组对话都是反着的」。
//   根因: 不是沙盒发反了 (沙盒是 user 先 post、assistant 后 post, 顺序本来是对的),
//         顺序是在【写回主聊天】这一步丢的:
//         ① 沙盒 await 完 AI 回答后【一口气 post 两条】, 两条 timestamp 都是
//            Date.now() → 几乎必然落在同一个毫秒;
//         ② 主聊天历史在 Dexie messages 表, 复合索引是 [chatId+timestamp];
//            同一毫秒的两条在索引里分不出先后, IndexedDB 拿【主键 id】兜底 ——
//              id = `${chatId}::${timestamp}::${role}::${type}::${index}`
//            'assistant' 在字典序上【小于】'user' → 索引里 AI 排在前面;
//            退出沙盒进主聊天走 renderChatInterface → loadRecentMessages
//            (就是按那个索引读的) → 每组对话都被读成【AI 在前、我在后】;
//         ③ 两条原本还是【并发】写库的 → 内存窗口 / 界面上的顺序也飘。
//   修法: 只动宿主桥接 (cove-walk-host.js), 不碰 message-store 的全局排序
//         (那是主聊天 / 影院 / 读书屋 / 宠物屋共用的层, 改 id 排序规则会牵动已有数据):
//         · 写库【排队】—— 同一会话的写回按【到达顺序】一条一条来, 不并发;
//         · 时间戳【严格递增】—— 写进主聊天的时间戳一律比同会话上一条大,
//           让索引顺序 == 到达顺序, 再读回来就不会反。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first。
//   ?v= bump: cove-walk-host.js 0.1.12→0.1.13。
//   新增回归: tests/cove-chat-order.test.cjs
// v0.2.183.0 (2026-12-09): 旅行社 (云中漫步) 沙盒里的悬浮球切不了 API 预设。
//   症状 (用户实测): 「在旅行社沙盒里是能看见悬浮球的, 但无法通过悬浮球切换API预设,
//     估计悬浮球功能没能接入云中漫步沙盒」。
//   根因: 不是"悬浮球没接进云中漫步" —— 三个沙盒 (影院 / 读书屋 / 旅行社) 用的是
//         同一份 modules/companion-layer.js, 旅行社那份也照样在跑。
//         坏的是【切换预设】这最后一步:
//         ① 沙盒把 data-preset-id 原样发过来 —— 那是 DOM 属性, getAttribute()
//            出来【永远是字符串】'2';
//         ② apiPresets 的主键是 ++id (数字 2);
//         ③ IndexedDB 的键比较是【分类型】的 —— 字符串 '2' 跟数字 2 【不相等】
//            → db.apiPresets.get('2') 查不到 → 返回 preset_not_found
//            → 沙盒冒一句"切换 API 预设失败", 预设【根本没换】。
//         ④ 宿主自己那份悬浮球一直是 parseInt(presetId) 才调进来的 —— 所以
//            只有沙盒这条路坏 (三个沙盒都坏, 只是用户在旅行社里先碰上了)。
//   修法: 在 modules/floating-ball.js 的 switchApiPreset() 里统一把 id 转成数字再查
//         (拿原值兜一次, 万一某个库里存的是字符串主键) —— 三个沙盒一起修好,
//         宿主侧不用各改一遍。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first。
//   ?v= bump: floating-ball.js 0.0.42→0.0.43。
//   新增回归: tests/cove-ball-api-preset.test.cjs
// v0.2.184.0 (2026-12-09): 影院陪聊 —— 发消息时把【此刻】屏幕上那一帧一起给聊天 AI。
//   用户原话: 「家庭影院里聊天用的是主API, 但看剧的是单独的live模型, 但是有时候剧情
//     看到精彩处又想立即跟对面吐槽一句, 可那时候一集没播完, 视频AI还没总结剧情,
//     对面聊天AI一点都不知道剧情画面, 我想搞成用户发送信息的时候立刻把当时暂停的
//     画面帧一起发送给聊天AI, 其实聊天AI也是多模态的, 看一张把你张图还是可以的,
//     阅后即焚就好了」
//   根因: 影院里是两条独立的路 —— 看剧走【Live 模型】(一直在看画面 + 写剧情总结),
//         陪聊走【主 API】(人设/记忆/历史都跟外面一致), 两者互不相通。
//         而陪聊以前只附【一段剧情结束时】抓的那张图 (2026-10-29 那套):
//         一集还没播完 → 那张图根本不存在 → 陪聊 AI 对着屏幕一无所知。
//   改法:
//   · modules/cinema-live.js: 新增 captureCurrentFrame() —— 抓【此刻】屏幕上那一帧。
//     关键是 grabFrameBase64 新增 allowPaused 开关: 那个函数默认【暂停就不抽】
//     (给 Live 推帧用的, 暂停时画面不动, 抽了白做一次 JPEG 编码);
//     而用户恰恰是停在精彩处才发消息的 → 这一路必须能抽暂停中的画面。
//     Live 推帧那条路【一个字没改】, 照旧暂停不抽。
//   · modules/cinema-chat.js: send() 的【第一件事】就是抓这一帧, 附进这一次请求。
//     ① 优先「此刻那一帧」; ② 抓不到 (没在播 / 跨域污染了画布 / 视频还没就绪)
//     → 退回「剧情段落结束那张」(2026-10-29 那套还在); ③ 都没有 → 纯文字,
//     绝不因为抓不到图就发不出话。
//     提示词里那句说明也跟着换 (「你此刻看到的画面」vs「最近一段的画面」) ——
//     说法跟实际附的那张图对不上, 模型会把画面当成"刚刚发生的事", 吐槽接不上茬。
//   · 【阅后即焚】: 「此刻那一帧」只是局部变量 —— 不落库、不进聊天记录、
//     不进备份/导出, 请求一完就没了。只有「段落结束那张」才烧 (烧了它模型就白看了)。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first;
//     cinema-sandbox/index.html 也被 '/index.html' 白名单命中走 cache-first。
//   ?v= bump: cinema-live.js 2.5.2→2.5.3、cinema-chat.js 0.2.9→0.2.10
//     (index.html 和 cinema-sandbox/index.html 两处都同步了)。
//   新增回归: tests/cinema-chat-frame.test.cjs
//
// v0.2.185.0 (2026-12-09): 花园小屋从桌面进屋时【一句话也说不出去】。
//   用户原话: 「现在我在花园小屋里的聊天框发送信息，为什么提示我房间里没有对话对象？
//     跟AI交流不起来」
//   根因: 小屋是从【桌面图标】进的, 而桌面那一屏是"聊天列表" —— 点聊天框的
//     "返回列表" (init-event-bindingsA.js 的 forceGlobalCleanup) 会把
//     state.activeChatId 置空。老代码 handleRoomChat() 里直接
//     `state.chats[state.activeChatId]` 取会话, 取不到就报「屋里现在没有聊天对象。」收工。
//     就算找到了会话还不够: triggerAiResponse() 硬依赖 state.activeChatId
//     (modules/ai-response.js 第 2610 行, 没当前会话它第一行就 return, 什么都不做)。
//   改法:
//   · modules/room-host.js: 新增 resolveRoomChat() —— 当前会话 → 最近聊过的那条
//     (跟读书屋 modules/reading-room.js 的 pickLatestChat() 同一套路);
//     handleRoomChat() 改成用它, 并在调 triggerAiResponse() 期间临时【借】一下
//     state.activeChatId, AI 回完再【还】回去 (不污染桌面的"当前聊天")。
//   · modules/room-proactive.js: currentChat() 是同一个坑 —— 后台自主生活
//     (用户不在时 AI 在屋里自己过日子) 也要求 activeChatId, 没有就整轮跳过,
//     控制台只写一行「没有当前会话, 跳过」。现在也统一走 resolveRoomChat()。
//   · 只有真的【一条会话都没有】时才提示"你还没有聊天对象 —— 先在 330 里跟他聊一句"。
//   ⚠️ CACHE_VERSION 必须 bump: 主 index.html 自己不带 ?v=, SW 对它是 cache-first;
//     './modules/room-host.js' 和 './modules/room-proactive.js' 都在预缓存清单里。
//   ?v= bump: room-host.js 0.2.0→0.2.1、room-proactive.js 0.1.0→0.1.1 (index.html)。
//   新增回归: _reports/probe_room_chat_noactive.mjs (17 项; 旧代码跑同一个探针 6/17 红)
//
// v0.2.186.0 (2026-12-09): 浴室多了三件用户新画的家具。
//   用户原话: 「帮我把这三个素材放到浴室里去，洗漱台放马桶和浴缸中间，
//   浴室地毯放浴缸前的空地上，稍微大一点，花瓶扔进去就行」
//   改动:
//   · room-sandbox/room/data/rooms/bathroom/initial-state.json 加三件家具:
//     bathroom-washbasin-1 (洗漱台, 柜体 111cm 宽, 摆马桶和浴缸中间)
//     bathroom-bath-rug-1   (浴室地毯, 90cm 宽, 铺在浴缸前面的空地上, 地板层不挡路)
//     bathroom-flower-pot-1 (装饰花盆, 127cm 高, 浴缸左前方)
//   · room-sandbox/room/assets/room-v2/config/furniture-manifest.json 加三个贴图键:
//     v2-washbasin-back / v2-bath-rug-back / v2-flower-pot-back
//   · room-sandbox/room/scenes/RoomScene.js: FURNITURE_NAMES 加三个中文名
//     (AI 得认得出屋里有啥, 跟别的家具一个路子)
//   · 三张贴图【不进预缓存】(运行时加载, 跟浴缸那张一个待遇) —— 三张加起来 4MB,
//     塞进 install 期会把安装拖垮; '/room-sandbox/' 的 fetch 拦截会自动把它们缓存起来。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/room/data/rooms/bathroom/initial-state.json'
//     在预缓存清单里 —— 不 bump, 手机上还是旧的种子数据 (只有浴缸, 没有这三件)。
//   ?v= bump: main.js 的 furnitureManifest furniture9→furniture10;
//     RoomScene.js 的 initial-state.json v=9→v=10。
//
// v0.2.187.0 (2026-12-09): 影院设置的 Gemini Live API Key 存不住 (点保存, 退出又没了)。
//   用户原话: 「我有一个朋友玩这个一直说那个 live 的 key 保存不下来,
//   在设置里点了保存, 退出又没了, 但我没这问题, 你看看代码有没有什么问题」
//   真凶: 影院跑在 iframe 沙盒 (cinema-sandbox/index.html) 里, 沙盒那个假的
//     cdb.chats.put 只写自己的 localStorage, 从来不告诉宿主 ——
//     用户保存 key → key 只落在沙盒本地副本 → 退出影院, 宿主真库里的 key 还是空的
//     → 下次进影院, 宿主 cinema:init 发下来的是【空 key】, 盖掉本地那份 → 没了。
//     宿主那边的接收口 ('cinema:keyChanged' 分支) 从 2026-10-09 建成起就没人发过。
//   为什么用户自己没事: 他这把 key 是沙盒架构上线【之前】存的 (那时房间装在宿主页面里,
//     写的是宿主真库的 chats 表), 一直活到今天, 宿主每次 init 都把它发下去。
//   改法:
//     · cinema-sandbox/index.html: 新增 syncKeyToHost() —— key 变了就 post
//       {type:'cinema:keyChanged', key, chatId} 给宿主; init 时记下宿主那份 key,
//       宿主没存着但本机存着时把本地的接上并推上去 (朋友的 key 就是这么捡回来的)。
//     · modules/cinema-room.js: 'cinema:keyChanged' 分支认 chatId —— 影院开着时
//       proactive-wake.js / room-host.js 都会改 state.activeChatId, 光认 activeChatId
//       会把 key 写进别的聊天。
//   ⚠️ CACHE_VERSION 必须 bump: cinema-sandbox/index.html 被上面 '/index.html'
//     那条命中 → 走 cache-first, 不 bump 手机上还是旧沙盒页 (key 还是存不住)。
//   ?v= bump: cinema-room.js 0.35.6→0.35.7 (index.html + cinema-sandbox/index.html 同步)。
//
// v0.2.188.0 (2026-12-09): 影院「剧情记忆」页的「关闭」按钮被房间顶栏压住, 点不到。
//   用户原话: 「她的手机新系统不能全屏, 导致记忆页面那个关闭和退出重合了,
//     每次关不了记忆页面只能退出, 给这个页面稍微挪下去一点点吧, 反正是可以拉动的」
//   真凶: .cinema-plot-sheet 的高度上限写死 82vh。内容一长 (攒了几段剧情),
//     它的顶边就顶到屏幕顶部; 而房间顶栏的 z-index (99996) 永远压着所有面板
//     (99995) → 顶栏那排按钮正好盖在面板的「关闭」上面, 手指点过去命中的是顶栏。
//     她那台不能全屏 → 页面可视高度比全屏矮一大截 → 顶得更高 → 正好撞上。
//   改法: 高度上限改成【顶栏下沿以下】—— calc(100% - var(--cinema-topbar-h) - 10px)
//     页面整体往下挪一点 (正文本来就能滚), 「关闭」跟顶栏那排按钮彻底分开。
//     ⚠️ 用 100% 不用 vh: 100% 是【房间自己】的高度, 顶栏和面板同一个坐标系。
//     ⚠️ 层级一个字没动 —— 顶栏仍然压在面板上 (反过来的话顶栏按钮也点不到, 更严重)。
//   ⚠️ CACHE_VERSION 必须 bump: cinema-sandbox/index.html 被上面 '/index.html'
//     那条命中 → 走 cache-first, 不 bump 手机上还是旧沙盒页 (引的还是旧 CSS 的 ?v=)。
//   ?v= bump: cinema-room.css 0.39.2→0.39.3 (index.html + cinema-sandbox/index.html 同步)。
//
// v0.2.189.0 (2026-12-09): 花园小屋 —— 角色名卡在种子值 + 「我的人物」页没有保存按钮 + 入口藏在外观设置里。
//   用户原话: 「男娃的名字一直是 Companion, 在设置里存也存不起, 要读取 AI 角色信息啊,
//     你人物图片上传页连个保存都没有, 还有这个保存页弄到外观设置页里谁找得到,
//     把这个设置页入口弄到家园里来, 画面下方或者上方搞个设置按钮就行, 造型参考旅行社那个设置按钮」
//   三个毛病, 三个根因:
//   ① 卡片上的名字停在种子值 ("Companion" / "糖糖")。
//      卡片只在 room:authority-state 时重画, 而那个权威快照只在小屋启动时来一次;
//      之后 applyNamesToScene() 改了 record.display_name, 没人通知界面层 → 卡片永远不更新。
//      改法: room-character-store.js 改名后派一个 room:identity-change 事件,
//        main.js 收到就把卡片上那两栏重画 (名字的优先级也改成【实时身份 > 快照 > 种子】)。
//   ② 「我的人物」页存不住名字。
//      真凶: 输入框填的是 role.displayName (角色包的种子名), 不是 IndexedDB 里存的那份。
//      用户改完切到另一个页签, 输入框又被种子值盖回去 → 看着就像"存不住"。
//      改法: renderName() 改读 Store.getIdentity(); 另外补一个【保存】按钮
//        (room-char-name-save-btn) —— 以前只有"失焦自动存", 看不见摸不着。
//   ③ 入口没人找得到 → 挪进花园小屋: 画面右上角加一个齿轮按钮 (SVG, 照抄旅行社那个的造型),
//      点它 → postMessage 给宿主 → 宿主把「我的人物」那页显示出来;
//      返回键改成【回小屋】(从别的来路进来的再回外观设置)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v=, SW 对它是 cache-first;
//     './room-sandbox/index.html' / './room-sandbox/room/main.js' / './room-sandbox/room/room.css'
//     / './room-sandbox/room/embed-bridge.js' / './room-sandbox/room/room-character-store.js'
//     / './modules/room-host.js' / './modules/room-character-ui.js' 都在预缓存清单里。
//   ?v= bump: room-host.js 0.2.1→0.2.2、room-character-ui.js 0.1.0→0.2.0 (index.html);
//     room-sandbox/index.html 里 room.css pose8→pose9、main.js pose49→pose50、
//     embed-bridge.js 0.1.0→0.2.0、room-character-store.js 0.1.0→0.2.0。
//
// v0.2.190.0 (2026-12-09): 外观设置里「花园小屋」的图标槽位认不出来。
//   用户原话: 「对了, 花园小屋也是在外观设置里没有槽位, 帮我安排一个上传按钮图片的槽位」
//   查下来的真相跟"没有槽位"不一样 —— 槽位其实一直在 (icon-img-room 在 DOM 里,
//   2026-12-02 那版 domIconIds 兜底已经把它算进去了), 坏的是两件小事叠在一起:
//   ① appLabels 映射表里【没有 'room'】→ 名字落到兜底的 'Cphone'。
//   ② buildIconSettingItem 只造了【图 + 更换按钮】, 一个字的名字都没有 ——
//      26 个格子长得一模一样, 花园小屋排在第 20 个, 谁认得出是哪个?
//      所以用户看到的是"一排空方块", 结论自然是"没有槽位"。
//   改法:
//     · appLabels 补 'room': '花园小屋' (顺带说明: 'auction' 也兜底成 Cphone, 那是黑市,
//       App 2026-12-01 已下线、但用户以前传的图标还留在 appIcons 里 → 留了这个死格子。
//       删不删归用户裁决, 这版没动。)
//     · buildIconSettingItem 末尾加一个 .icon-setting-label, 每个格子都写清楚是哪个 App。
//   验: 新增 _reports/probe_icon_slots.mjs (7 项) —— 打开外观设置把 26 个格子逐个读出来,
//     改之前 room 的可见名字是 null+Cphone, 改完是「花园小屋」; 每个格子都有名字。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v= 且 SW 对它 cache-first
//     (模块的 ?v= 管不到 index.html 本身), 不 bump 手机上还是旧 index.html。
//   ?v= bump: appearance-theme.js 0.0.90→0.0.91 (index.html)。
//     ⚠️ 这个文件【不在】URLS_TO_CACHE 里 (查过了), 靠 index.html 的 ?v= 生效。
//
// v0.2.191.0 (2026-12-09): 主聊天框下面的快捷功能里, 加「旅行社 / 花园小屋」两个入口。
//   用户原话: 「再帮我给旅行社和花园小屋在主聊天框下面的快捷键那里安排两个入口」
//   以前这两个只能从桌面图标进 —— 聊着天想带 AI 出门/进屋, 得先退回桌面。
//   改法:
//     · index.html 的 #chat-input-actions-top 加两个按钮 (id: open-cove-walk-btn /
//       open-garden-room-btn), 图标直接用桌面上那两个的 SVG, 名字 ≤4 字挂 data-fn-label
//       (手机没有悬停, 名字靠 CSS ::after{content:attr(data-fn-label)} 显示在图标下面)。
//     · ⚠️ 用【内联 onclick】而不是在 init-features 里 addEventListener ——
//       那个列表漏一个元素就是 TypeError, 会把后面整个初始化带崩 (2026-11 踩过)。
//     · modules/misc-features.js: 两个 id 登记进 DEFAULT_BUTTON_ORDER;
//       另加 resolveButtonOrder() —— 用户拖过顺序后 chatActionButtonsOrder 就固定了,
//       新按钮不在旧清单里 → 排序编辑器里看不到它 ("一起读书"当年就是这个毛病)。
//       现在老存档会自动补上新按钮, 不用点「恢复默认」(那会把用户排好的顺序全冲掉)。
//     · modules/init-features.js: 两个按钮的中文名补进 LABELS。
//   验: 新增 _reports/probe_chat_shortcuts.mjs (14 项) —— 真去点这两个按钮:
//     旅行社 → cove-walk-active 起来了; 花园小屋 → iframe 100% 可见 + ready。
//     顺带验了排序编辑器里两项都在 (26 项)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v= 且 SW 对它 cache-first,
//     模块的 ?v= 管不到 index.html 本身 (新按钮是加在 index.html 里的)。
//   ?v= bump: misc-features.js 0.0.46→0.0.47、init-features.js 0.0.48→0.0.49 (index.html)。
//     ⚠️ 这两个文件【不在】URLS_TO_CACHE 里 (查过了), 靠 index.html 的 ?v= 生效。
//
// v0.2.192.0 (2026-12-09): 外观设置里删掉 4 个已经用不上的图标槽位 (黑市 / 论坛 / 字体 / 教程)。
//   用户原话: 「那个外观设置的槽位我看了一下, 除了黑市, 论坛, 字体, 教程都不需要槽位了,
//     其他的功能都删了, 字体放外观设置里了」→ 又补一句「意思就是黑市也不要了」。
//   为什么光删页面上的图标没用: 这四个【不在 DOM 里】(桌面上早没这几张 icon-img-* 了),
//     它们是从 state.globalSettings.appIcons 里冒出来的 —— 用户以前给这些 App 传过图,
//     键一直留在本地设置里, renderIconSettings 的 Object.keys(dict) 又把它们算回槽位。
//   改法: 加 RETIRED_ICON_IDS = ['auction','forum','font','tutorial'] 显式排掉。
//     ⚠️ 只是【不显示槽位】, 那些旧 base64 没删 —— 万一以后要恢复还能拿回来。
//   结果: 26 个格子 → 22 个; 该有的 22 个一个没少。
//   验: _reports/probe_icon_slots.mjs 扩到 9 项 —— 四个已消失 + 22 个该有的一一核对。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v= 且 SW 对它 cache-first。
//   ?v= bump: appearance-theme.js 0.0.91→0.0.92 (index.html)。
//     ⚠️ 这个文件【不在】URLS_TO_CACHE 里 (查过了), 靠 index.html 的 ?v= 生效。
// v0.2.193.0 (2026-12-10): 修「在小屋聊天框打字时整个屏幕变大 + 不能自动恢复 + 发送点不到」。
//   用户原话: 「在小屋那个聊天框输入文字的时候整个屏幕会变大, 并且不能自动恢复,
//     导致发送都点不到, 老问题了」。
//   真凶: 小屋聊天输入框的字号只有 13px。iOS Safari 的硬规矩是【文本框字号 < 16px 时,
//     一聚焦就把整个视觉视口放大 (focus zoom), 而且放大完不会自己缩回去】
//     (iOS 10+ 无视 user-scalable=no, 网页也改不回来)。
//     画面一大 → 可视区变小 → 这条输入条被顶出去 → 发送按钮点不到。
//     (330 主聊天框 #chat-input 本来就是 16px, 所以只有小屋会犯这个毛病。)
//   改法:
//     ① room-sandbox/room/room.css —— .room-chat-input 字号 13px → 16px (iOS 门槛);
//        .room-chat-send 12px → 14px (配平); html/body 加 text-size-adjust: 100%
//        (关掉 Android Chrome 的字体膨胀)。
//     ② room-sandbox/index.html —— viewport 加 maximum-scale=1 (安卓 Chrome 靠它关 focus zoom)。
//     ③ index.html (顶层) —— viewport 加 maximum-scale=1。
//   ⚠️ CACHE_VERSION 必须 bump: 顶层 index.html 自己不带 ?v= 且 SW 对它 cache-first;
//     room-sandbox/index.html 也在预缓存清单里 (改了 viewport + room.css 的 ?v=)。
//   ?v= bump: room.css pose9→pose10 (room-sandbox/index.html)。
//   验: _reports/probe_room_input_zoom.mjs 12 项 —— 改前红 4 项 (字号 13px / 两个 viewport
//     都没有 maximum-scale / 字体膨胀没关), 改后 12 项全绿。
// v0.2.194.0 (2026-12-10): 小屋改成【按屏幕真实像素渲染】—— 治「娃头上气泡字体很模糊」。
//   用户原话: 「娃头上气泡字体很模糊, 整个这个小屋还有像素化效果吗」
//     → 后续又补: 「不行, 第二张也看不清, 怎么办」。
//   先分清两件事:
//     · 像素化 —— 早就没了。2026-10-12 就把 pixelArt/antialias/roundPixels 全关了,
//       画面是平滑放大, 不是马赛克。
//     · 模糊 —— 真凶是【画布没按屏幕像素渲染】。
//   Phaser 4 的 ScaleManager 在 RESIZE 模式下: canvas.width = 父容器【CSS 宽度】,
//     一个 DPR 都不乘 → 手机 (DPR=3) 上浏览器把 398×630 的画布拉伸成 1194×1890 → 整屏都软。
//     气泡文字最惨: 26px 的文字纹理被相机缩到 14.7 个画布像素, 笔画细节当场被抹掉;
//     贴图源分辨率高所以不糊 —— 跟用户观察到「只有字糊」完全对上。
//   改法:
//     ① room-sandbox/room/main.js —— scale mode RESIZE → EXPAND, 且 config 尺寸 =
//        父容器 CSS × dpr (上限 3)。EXPAND 给的正好是 backing = CSS×dpr 而
//        canvas.style 仍是 CSS 尺寸 → 布局一点不动。
//        取景规则 cameraBaseZoomFor = 画布宽 ÷ 864 → 画布 ×dpr → zoom 自动 ×dpr
//        → 看到的世界范围不变 → 构图一点不动。
//        外加 ResizeObserver: 父容器尺寸变了就把 config 尺寸同步成新的 CSS × dpr。
//     ② room-sandbox/room/scenes/RoomScene.js —— 给 HTML 用的尺寸 (家具操作面板
//        anchor / 视口宽高) 全部 ÷ dpr, 否则面板会飞到屏幕外面。
//     ③ room-sandbox/room/main.js —— room:ready / room:camera 里的视口尺寸 ÷ dpr。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js' 都在预缓存清单里。
//   ?v= bump: room-sandbox/index.html 里 main.js pose50→pose51;
//     room/main.js 里 RoomScene.js pose57→pose58。
//   验: _reports/probe_room_hidpi.mjs 10 项 —— 改前红 3 项 (backing 只有 1x /
//     canvas.style 没设 / 像素比没记全局), 改后 10 项全绿。
//     另外 9 个原有探针 164 项全过。
// v0.2.195.0 (2026-12-10): 浴室浴缸加【泡澡】交互 —— 点浴缸出「泡澡」按钮, 男娃换泡澡姿势。
//   用户原话: 「然后咱们来做浴室里浴缸的交互, 点击浴缸出现泡澡,
//     然后男娃女娃的泡澡素材如前, 你先做男娃的, 贴上去右边浏览器起个页面给我看看」
//   改法:
//     ① room-sandbox/room/assets/room-v2/config/character-pack.json ——
//        actionCanvases.bathe = 'free' (走【原图尺寸】通道, 不套统一画布约定);
//        companion 的 actions.bathe = 'room/assets/companion/poses/bathe.png'。
//     ② room-sandbox/room/scenes/RoomScene.js —— INTERACTION_ACTIONS.bathe = 'bathing';
//        ACTION_BADGES.bathing = '泡澡'; ACTION_POSES.bathe = { pose:'bathe', free:true };
//        预载姿势列表加 'bathe'; initial-state.json?v=10 → v=11 (破缓存)。
//     ③ room-sandbox/room/main.js —— INTERACTION_LABELS.bathee = '泡澡';
//        按钮 dataset.actorId 改从家具 interactionSlots[].actorIds[0] 读
//        (原来写死 owner —— 这才是「谁来演这个动作」);
//        characterPack?v=pose30→pose31; RoomScene.js?v=pose58→pose59。
//     ④ room-sandbox/room/data/rooms/bathroom/initial-state.json ——
//        浴缸加 interactions:['bathe'] / actionScale:0.5 / actionAnchors.bathe /
//        interactionSlots.bathe (actorIds:['companion']) —— 只接男娃, 女娃这轮不做。
//     ⑤ room-sandbox/index.html —— room/main.js?v=pose51 → pose52。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js' / './room-sandbox/room/assets/room-v2/config/character-pack.json'
//     / './room-sandbox/room/data/rooms/bathroom/initial-state.json' 都在预缓存清单里。
//   新素材 room/assets/companion/poses/bathe.png (467KB) 不进预缓存清单 ——
//     大 PNG 靠下面 fetch 拦截里的 '/room-sandbox/' 走 cache-first。
//   验: _reports/probe_room_bathe.mjs。
// v0.2.196.0 (2026-12-10): 女娃(糖糖)泡澡贴图重新定位 —— 往下挪 + 往左挪。
//   用户原话: 「女娃的泡沫也有点悬空, 把她往下挪一点, 然后往左挪, 让她的手去靠浴缸左侧的缸壁」
//   改法: room-sandbox/room/data/rooms/bathroom/initial-state.json 里
//     浴缸 actionAnchors.bathe 与 interactionSlots.bathe[bath-owner].anchor
//     由 {x:-60, y:-99} 改成 {x:-120, y:-50};
//     RoomScene.js 里 initial-state.json?v=11 → v=12 (破缓存)。
//   依据 (像素级量出来的, 不是目测):
//     浴缸贴图 1350×788, scale 0.5067 → 世界 x579..1263 / y301..700;
//     缸内蓝色水面区 = 源图 y337..472 → 世界 y473..540; 缸内左壁 = 世界 x671..741。
//     女娃图 1536×1024, scale 0.32: 泡沫主团 = 源图 y463..669, 手指最左 = 源图 x370。
//     规则: 泡沫带【顶】对齐缸内水面后沿 (世界 470) —— 和男娃同一套;
//           手指左缘落到缸内左壁 (世界 ~673)。
//   ⚠️ CACHE_VERSION 必须 bump: bathroom/initial-state.json 在预缓存清单里。
// 2026-12-10: 双人泡澡 GIF 拆成多帧大图接进小屋 (action-pack.json 加了一条 bathtub/bathe 动画条目)。
//   action-pack.json 在预缓存清单里, 必须 bump; 新增的 bath-duo-sheet.png 由 Phaser 运行时按需加载, 不进预缓存。
// v0.2.199.0 (2026-12-10): 花园小屋 AI 自主生活 —— 纯前端本地巡视, 不上服务器。
//   用户原话: 「算了…不如就还是跑本地巡视, 时间间隔改短一点, 聊天的时候不巡视,
//     停止聊天五分钟就巡视, 然后像宠物一样, PWA首次激活的时候跑一次」
//   改法:
//     · modules/room-proactive.js —— DEFAULT_INTERVAL_MIN 10→5 分钟;
//       新增 isMainChatBusy() 聊天门禁 (AI 正在生成 / 最后一条真实对话 5 分钟内 → 这一轮不巡视);
//       start() 里延迟 2.5 秒跑一次 runTick({force:true}) —— 照宠物屋 pet-nest.js:4897-4903;
//       提示词「台词」改成「一句心里话」, 这句跟着播报一起发;
//       播报【进】AI 上下文 (用户 2026-12-10 改口: 「如果是聊天时不巡视的话, 那个播报就要进入聊天上下文哦」
//       —— 聊天时本来就不巡视了, 反过来 AI 得知道自己干过什么)。
//     · modules/room-host.js —— 新增 gardenRoomIdentity() (播报要角色名)。
//   ⚠️ CACHE_VERSION 必须 bump: './modules/room-proactive.js' / './modules/room-host.js'
//     都在预缓存清单里 (sw.js:3404-3406)。
//   ?v= bump: room-proactive.js 0.2.0→0.2.1、room-host.js 0.2.3→0.2.4。
// v0.2.200.0 (2026-12-10): 花园小屋「AI 自主生活」加开关 —— 放进小屋设置页 (右上角齿轮 → 我的人物)。
//   用户原话: 「这个花园小屋的后台巡视最好在设置里加个开关,
//     万一有的时候或者有的用户不想玩这个, 得允许把自动巡视关掉」
//   改法:
//     · index.html —— 「我的人物」页 (#room-character-screen) 加一个 toggle-switch
//       (#garden-room-autonomy-toggle)。
//     · modules/room-character-ui.js —— 回显 + 写全局设置 gardenRoomAutonomyEnabled
//       (db.globalSettings.put), 关掉顺手 RoomProactive.stop(), 打开重新 start()
//       (App 启动时如果是关的, room-proactive.js 压根没起定时器)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 和 ./modules/room-character-ui.js 都在预缓存清单里。
//   ?v= bump: room-character-ui.js 0.2.0→0.2.1。
// v0.2.201.0 (2026-12-10): 巡视时机 + 状态卡刷新。
//   用户原话: 「PWA打开首跑不要受聊天限制，打开必须跑一次，这个更新状态，
//     后续最好做到最后一条消息之后5分钟就跑，PWA活着的时间真不长」
//   改法:
//     · modules/room-proactive.js ——
//         ① force (激活首跑 / 手动触发) 现在【跳过聊天门禁】: 打开 App 一定跑一次;
//         ② 被门禁拦下时排一个一次性定时器 (scheduleChatResume),
//            算准「最后一条真实对话 + 5 分钟」那一刻就跑 —— 不用再等 5 分钟 setInterval 敲钟;
//         ③ stop() 顺手清掉补跑定时器。
//     · room-sandbox/room/main.js —— 底部状态卡改成【每次 room:state 都重画】
//       (以前是 `if (!latestAuthorityState)`, 权威快照启动就有 → 条件永远为假 → 卡片不刷新);
//       实时状态里没有的角色退回权威快照那份。
//   ⚠️ CACHE_VERSION 必须 bump: index.html / ./modules/room-proactive.js / 沙盒都在预缓存清单里。
//   ?v= bump: room-proactive.js 0.2.1→0.2.2、room-sandbox/room/main.js pose63→pose64。
// v0.2.202.0 (2026-12-10): 打开首跑「全放开」。
//   用户在问卷里选: 「全放开：打开就把小屋懒加载起来，等它 ready 再跑一次」
//   背景: everOpened / ready 都是内存里的标志 (room-host.js:30 / :364), PWA 被杀重开就归零 ——
//     冷启动时「这次还没开过小屋」→ 首跑在 hasUsedGardenRoom 那关直接 return;
//     就算懒加载了, 7.5 秒时多半还没 ready → 第二关又拦。
//   改法 (modules/room-proactive.js):
//     · force (激活首跑 / 手动触发) 不再查 hasUsedGardenRoom, 直接 ensureGardenRoom()
//       把隐藏小屋拉起来, 还没 ready 就用 waitForRoomReady() 等 (最多 60 秒) 再跑这一轮;
//     · 平时 (非 force) 保持原样 —— 没开过小屋就不懒加载 (省电)。
//   ⚠️ CACHE_VERSION 必须 bump; ?v= bump: room-proactive.js 0.2.2→0.2.3。
// v0.2.203.0 (2026-12-10): 朋友圈评论改成「有人回复了你, 你才回」。
//   用户原话: 「不管谁的贴，起码要有人回复了你再回复嘛」
//     「他经常发了贴以后，我回复过一次，后续就一直不停的在下面评论，哪怕我没在回复他」
//     「像发什么就开新的」
//   查到的根因 (不是「AI 知道用户在逛朋友圈」—— 全仓没有这句话):
//     · ai-group.js:680「即使你已经评论过…也应该主动去回复…以保持对话的持续性」
//     · ai-group.js:739「上次是发动态 → 这次优先考虑评论」
//     · ai-group.js:718 每轮开头「你已经有一段时间没有和用户互动了」
//     · 触发层完全不查「有没有人回复过他」(NPC 路径有, AI 角色路径没有)
//   改法 (modules/ai-group.js):
//     · 新增 window.qzoneCommentGate(post, aiOriginalName): AI 评论过 + 之后又有人评论 → 可回一次;
//       从没评论过 / 回过之后没人再说话 → 不许评;
//     · 动态列表里逐条标注 ⚠️可回 / 🚫禁止;
//     · 「社交义务指南」整段重写 + 行为多样性那句不再逼他换去评论;
//     · 执行层兜底: 不合闸门的 qzone_comment 直接丢弃 (模型不一定听话)。
//   ⚠️ CACHE_VERSION 必须 bump; ?v= bump: ai-group.js 0.0.53→0.0.54。
// v0.2.204.0 (2026-12-10): 修主屏幕第二页的「黑胶唱片机」装饰。
//   用户原话: 「现在主屏幕第二页那个装饰唱片机怎么出问题了？」
//   根因: beccf73 (2026-11-30「云中漫步上线 + 黑市整块下线」) 重写 css/features-2.css 时
//     把「透明黑胶唱片机」那一整段样式删了 —— 现在 .vinyl-transparent-widget / .vinyl-disc-bg /
//     .vinyl-cover / .vinyl-arm-wrapper 和它所在的 .right-column-stack 都没样式了,
//     表现成: 唱片塌成 0 高 + 封面 display:none + 唱臂变成普通方块, 只剩一根白杆悬在玻璃框里。
//   改法: css/features-2.css 末尾原样找回那几段规则 (原文件里是顶层作用域)。
//   ⚠️ CACHE_VERSION 必须 bump; ?v= bump: features-2.css 0.0.37→0.0.38。
// 2026-12-11 v0.2.205.0 —— 主聊天 API 认识小屋里 (用户实测反馈)
//   · 现象: 他在小屋沙盒里跟 AI 说话, 主 API 不知道自己住在屋里, 不知道自己在哪间房哪个位置,
//     不知道屋里有啥家具、不知道用户(糖糖)在哪, 让他去别的房间就说「没告诉我命令是什么」。
//   · 根因①: 主聊天读的是 room-host.js 的缓存, 而那个缓存【只在 room:ready 和动作执行后刷新】
//     —— 小屋一直开着时, AI 换了房间/用户换了位置, 喂给模型的还是旧数据。
//     → 现在缓存 20 秒过期就重拉, 且 ai-response.js 拼提示词前 await 一次刷新。
//   · 根因②: 缓存内容本身只有「当前这间的家具 + 当前这间的门」。
//     → 现在加: 你的坐标、用户的位置、全屋房间清单、全屋的门 (跨房间就靠它)。
//   · 根因③: 巡视播报是 type:'narration' → 进历史变「[旁白] (沈清越)走到卧室」
//     → 模型觉得那是「系统巡视」干的, 不认领。→ 改成独立 type 'room_autonomy',
//       界面带角色名, AI 上下文转成第一人称「你走到卧室…」。
//   · 开关为准: 「AI 自主生活」开关关着 = 小屋对他不存在 (提示词里一个字不提)。
//   · ?v= bump: chat-interface.js 0.0.40→0.0.41、ai-response.js 0.0.77→0.0.78、
//     room-host.js 0.2.4→0.2.5、room-proactive.js 0.2.3→0.2.4。
//   ⚠️ CACHE_VERSION 必须 bump: './modules/room-host.js' / './modules/room-proactive.js'
//     都在预缓存清单里。
// 2026-12-11 v0.2.206.0 —— 补上「家具位置」这一格 (上一笔 v0.2.205.0 的沙盒侧尾巴)
//   · 现象: 上下文里「这屋里有这些可以用的东西」那几行, 家具【永远没有位置】。
//   · 根因: 沙盒 describeRoom() 取的是 st.x / st.y, 而家具 state 里根本没有这两个字段
//     (位置在 state.position = 贴图底边中点的世界像素, state.footprint = 16px 一格的格子坐标)
//     → x / y 永远是 null → 宿主拼提示词时那一段直接不输出位置。
//   · 改法: room-sandbox/room/scenes/RoomScene.js —— 改报 footprint 的格子坐标,
//     和角色位置 (state.position = 格子) 同一套单位; 宿主文案同步成「位置：格子 (x=, y=)」。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js' 都在预缓存清单里 (且不带 ?v=, SW 对它是 cache-first)。
//   ?v= bump: room-sandbox/index.html 里 main.js pose64→pose65; room/main.js 里
//     RoomScene.js pose65→pose66。
// 2026-12-11 v0.2.207.0 —— 给 AI 加「用户娃在做什么」的提示 (上一笔 v0.2.206.0 的后续)
//   · 用户原话: 「还有再给AI一个用户娃在做什么的提示, 比如睡觉, 比如休息什么的」
//   · 数据本来就有 (沙盒 state.characters[].activity / .active_furniture_id / .interaction),
//     以前只是没喂给模型 —— 模型只知道用户在客厅 (32,70), 不知道他在睡觉。
//   · 改法: modules/room-host.js 加 ACTIVITY_LABELS / INTERACTION_LABELS / furnitureIndex /
//     describeOwnerDoing, 上下文里那行变成
//     「「用户」现在在**卧室**，格子 (x=30, y=40)，正在**睡觉**（在「粉色欧式大床」上）。」
//   ⚠️ CACHE_VERSION 必须 bump: './modules/room-host.js' 在预缓存清单里。
//   ?v= bump: room-host.js 0.2.5 → 0.2.6 (index.html)。
// 2026-12-11 v0.2.208.0 —— 让主 API 【真的看到】屋里的画面 (不是文字描述)
//   · 用户原话: 「主聊天那套通过别的模型识图的方式也不会好, 主API还是只能看到文字描述,
//     我其实是想让他自己看到图」「怕其他API句句都发图贵」
//   · 事实: 330 从来没把图片像素发给过主 API —— 用户自己发的图进历史时会被
//     textForUserImageMessageInPrompt 降级成「[用户发送了一张图片, 识图描述如下: "…」],
//     base64 直接丢掉。所以这次是【新开一条路】。
//   · 改法:
//     ① 沙盒 main.js —— render.preserveDrawingBuffer = true (WebGL canvas 默认不保留
//        绘制缓冲, 不开这个 toDataURL 抓出来是全白) + __roomCaptureFrame()
//        (缩到 512px 的 jpeg, 主 API 按 token 收费, 不能再大);
//        embed-bridge.js 加 kind:'capture'。
//     ② modules/room-host.js —— gardenRoomCaptureFrame() + 场景签名 (画面变了没)
//        + 帧策略 (每 6 轮兜底一张) + gardenRoomVisionEnabled 开关。
//     ③ modules/ai-response.js —— 单聊路径把这一帧挂进 payload 末尾 (只这一轮,
//        不进 chat.history: 进历史会被降级成文字, base64 还会撑爆 IndexedDB);
//        只在小屋那轮发 (room-host.js 打的 gardenRoomChatTurn 标记),
//        画面没变不发; 模型认不出是 vision 就不发 (宁可没有, 也别让请求 400)。
//   · 开关: 小屋设置页加「给 AI 看画面」(全局设置 gardenRoomVisionEnabled), 关掉 = 一张都不发。
//   ⚠️ CACHE_VERSION 必须 bump: './modules/room-host.js' / './modules/ai-response.js' /
//     './modules/room-character-ui.js' / './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     都在预缓存清单里。
//   ?v= bump: room-host.js 0.2.6→0.2.7、ai-response.js 0.0.78→0.0.79、
//     room-character-ui.js 0.2.1→0.2.2; room-sandbox/index.html 里 embed-bridge.js 0.3.0→0.3.1、
//     main.js pose65→pose66。
// 2026-12-11 v0.2.209.0 —— 去掉 vision 模型名白名单: 开着「给 AI 看画面」就带图
//   · 用户原话: 「模型名认不出是 vision 就不带图, 这个不需要, 模型名现在基本都没有 vision」
//   · 改法: modules/ai-response.js 删掉 VISION_MODEL_HINTS + mainApiModelSupportsVision,
//     挂图条件只剩 gardenRoomVisionEnabled 开关 + gardenRoomCaptureFrame 可用。
//   · 收不下图的模型/嫌贵 → 把小屋设置里的「给 AI 看画面」关掉即可 (一张都不发)。
//   ⚠️ CACHE_VERSION 必须 bump: './modules/ai-response.js' 在预缓存清单里。
//   ?v= bump: ai-response.js 0.0.79 → 0.0.80 (index.html)。
// 2026-12-11 v0.2.210.0 —— 修「女娃点床的休息上不了床」
//   · 用户原话: 「女娃上不了床了, 我记得以前做过休息的, 现在只能睡觉了」
//   · 真因: room-sandbox/room/main.js 的按钮派发只看了 slots[0] 的 actorIds;
//     床的 rest 槽位是 [0]=restLeft(companion) [1]=restRight(owner),
//     于是点「休息」把男娃派上了床 (睡觉的 slots[0] 正好是 owner, 所以只有睡觉正常)。
//   · 改法: 先找【允许 owner 的那个槽位】, 找不到才退回老逻辑。
//   · 素材一直在: assets/owner/default-padded/actions/rest.png (owner 有 rest 贴图)。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/room/main.js' 在预缓存清单里。
//   ?v= bump: room-sandbox/index.html 里 main.js pose66 → pose67。
// 2026-12-11 v0.2.211.0 —— 轮询只管主 API (识图/副 API/后台/情侣空间不再被池接管)
//   · 用户原话: 「本来谷歌轮询做的时候想的是开关打开只影响主API, 但现在感觉
//     打开以后, 什么识图, 副API, 后台活动, 情侣空间全走这条路了, 导致经常
//     key 在冷却的时候, 识图也报错」
//   · 改法:
//     ① modules/gemini-key-pool.js getSlotKeyOverride: 非 main 槽位一律 return null
//        (原来「自己走谷歌直连 + Key 在池里」就接管)。
//     ② 同文件 fetch 拦截器: 只接管【主槽位下发过的 Key】(mainActiveKeys),
//        其它功能位的请求即使 Key 在池里也原样放行 —— 不轮询、不换 Key、不受冷却影响。
//   · 开关语义不变: 开 → 主 API 强制走谷歌轮询; 关 → 主 API 走你选的渠道。
//   ⚠️ 已知边界: 某个功能位和主 API 用【同一个 Key】时区分不了, 仍走池。
//   ⚠️ CACHE_VERSION 必须 bump: 这两个模块都在预缓存清单里。
//   ?v= bump: api-endpoint-presets.js 0.0.39→0.0.40、gemini-key-pool.js 0.2.0→0.2.1。
// 2026-12-11 v0.2.212.0 —— 「我的人物」设置页补上【双人效果图】上传槽位
//   · 用户原话: 「那个设置页的图片上传槽位只包括了单人图, 没统计双人效果图哦,
//     就是家具如果两个人同时交互一个家具是会换图的, 你看看有多少双人效果图, 都加上」
//     「上传的时候压缩不行吗? 那就要求用户自己压缩」
//   · 清单: modules/room-character-spec.js 读 action-pack.json 的 duoActions,
//     按【物理文件】去重 (客厅沙发和书房影院沙发共用同一张 sofa-sit.png) → 4 张。
//   · 上传: 双人图【不缩放不压缩, 原样存】, 尺寸必须和内置那张一模一样, 不对就拒收
//     (transform.scale / spritesheet 帧尺寸都是按内置图像素算的)。
//   · 生效: room-sandbox/room/room-character-store.js overrideFrames 覆盖
//     actionPack.duoActions[].path (按去掉 ?v= 的物理路径匹配, 传一次两条 entry 都换)。
//   ⚠️ CACHE_VERSION 必须 bump: 这几个模块都在预缓存清单里。
//   ?v= bump: room-character-spec.js 0.1.0→0.1.1、room-character-store.js 0.1.0→0.1.1、
//     room-character-ui.js 0.2.2→0.2.3; 沙盒 room/room-character-store.js 0.2.0→0.2.1。
// 2026-12-11 v0.2.213.0 —— 浴室地垫加「搓泡泡」交互 (两个娃坐板凳上搓泡泡)
//   · 用户原话: 「再帮我给浴室地垫做个交互, 这两个娃放板凳上搓泡泡, 图片人物有点大, 注意缩小一些」
//   · 素材: local-assets/tangtang/搓泡泡.png (1243×1265)、
//     local-assets/沈清越/浴室板凳搓泡泡.png (1140×1380) →
//     assets/owner/poses/scrub.png、assets/companion/poses/shen-scrub.png
//   · 新动作 scrub: 走 free (原图尺寸) 通道, 跟泡澡一样 —— 位置大小靠槽位 scale 调
//     (糖糖 0.2 → 249×253, 沈清越 0.18 → 205×248; 站立角色 192×304)。
//   · 交互挂在浴室地垫 (bathroom-bath-rug-1): interactions ['scrub'] + 两个槽位
//     (owner 左 x-138 / companion 右 x-48, 都面向下)。
//   · 命中区 (用户原话「不圈地垫, 圈那个板凳就是了嘛」): 地垫原来整块
//     pointerPassthrough → 点不动。现在给地垫加 solid 遮罩, 只圈【板凳那 13×9 格】
//     (贴图 279~751 × 338~675, 换算成 footprint 局部格 row 9~17 / col 7~19):
//     点凳子弹「搓泡泡」, 点地垫其余部分照常能走过去。
//   · 改动文件: character-pack.json、RoomScene.js、bathroom/initial-state.json、
//     main.js、RoomServiceClient.js、modules/room-host.js、room-proactive.js、
//     room-character-spec.js。
//   ⚠️ CACHE_VERSION 必须 bump: 这些模块都在预缓存清单里。
//   ?v= bump: character-pack pose32→pose34、RoomScene.js pose67→pose68、
//     沙盒 main.js pose68→pose69; initial-state.json?v=13→14;
//     room-host.js 0.2.7→0.2.8、room-proactive.js 0.2.4→0.2.5、
//     room-character-spec.js 0.1.1→0.1.2。

// 2026-12-11 v0.2.214.0 —— 「搓泡泡」状态词漏英文 (补 scrub 别名键)
//   · 现象: 男娃搓泡泡时, AI 巡视提示词里写成「你现在scrub, 没在做别的事」,
//     沙盒底部角色卡的「状态」栏也显示英文 scrub。
//   · 根因: 快照里的活动名是 scrub (RoomServiceClient.ACTIVITY_BY_ACTION 把
//     scrubbing 映射成 scrub), 但三张中文词表里上一批加的键是 scrubbing → 对不上。
//   · 改法: modules/room-host.js / modules/room-proactive.js / 沙盒 room/main.js 的
//     ACTIVITY_LABELS 各补一个 scrub 别名键 (不动映射, 已经存下的老记录也不会坏)。
//   · ?v= bump: room-host.js 0.2.8→0.2.9、room-proactive.js 0.2.5→0.2.6、
//     room-sandbox/index.html 里 main.js pose70→pose71。
//   ⚠️ CACHE_VERSION 必须 bump: 这三个文件都在预缓存清单里, index.html 自己是 cache-first。
// 2026-12-11 v0.2.215.0 —— 删掉「提示词管理」这个没开发好的遗留功能
//   · 查证结论: 这功能【没人用】——
//     ① 入口按钮 (API 设置 → 管理提示词) 点了只弹「功能开发中」,
//        真正的界面 showScreen('prompt-manager-screen') 早被注释掉了;
//     ② 给 AI 用的那两个钩子 hasCustomPrompt / getCustomPromptIfExists
//        全仓库【零调用】—— AI 真正用的提示词来自 modules/settings-presets.js;
//     ③ prompt-manager.js 里那份默认提示词是【旧拷贝】, 内容已经和现在用的不一致。
//   · 删掉: prompt-manager.js、modules/prompt-manager-ui.js、index.html 里的
//     「提示词管理」标题 + 「自定义AI提示词」那段 + 提示词管理整屏 + 提示词编辑器模态框、
//     css/features-4.css 里的提示词管理器样式。
//   · ⚠️ 保住一个: API 设置页里的【持久化存储保护 → 检查状态】跟提示词无关,
//     它的代码恰好住在 prompt-manager-ui.js 里 → 拆到 modules/storage-persistence-ui.js。
//   · 同步清理: force-update.js 的更新清单、tests/no-duplicate-declarations.test.cjs 的扫描清单。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己不带 ?v=, SW 对它是 cache-first。
//   ?v= bump: css/features-4.css 0.0.36→0.0.37 (index.html)、
//     新增 modules/storage-persistence-ui.js?v=0.1.0 (index.html)。
// 2026-12-12 v0.2.216.0 —— 花园小屋加「宠物」第三角色 (渺渺)
//   · 角色包 character-pack.json 加 roles.pet: 16 张站走帧 + 7 张动作帧
//     (素材在 room-sandbox/room/assets/pet/, 不进预缓存 —— 大 PNG 靠下面
//      fetch 拦截里的 '/room-sandbox/' 走 cache-first, 第一次进小屋后自动进缓存)。
//   · 5 间房的 initial-state.json 各加一条 pet 种子 (站位挑的是可走、
//     且不在家具占地里的格子 —— RoomScene.isWalkable 会排除家具格)。
//   · RoomScene.js: WALK_PLAY_SEQUENCE_BY_ROLE 加 pet (帧号 1/2/3);
//     configureCharacterTextures 缺姿势改成【跳过】不再 throw
//     (preload 早就跳过了, 两处自相矛盾 —— 少一个姿势整间房白屏);
//     新增 actorSupportsInteraction: 角色没画这个姿势就别硬上。
//   · modules/room-character-spec.js: ROLE_LABELS 加 pet → 上传页出现「宠物」页签。
//   ⚠️ CACHE_VERSION 必须 bump: character-pack.json / 5 个 initial-state.json /
//     RoomScene.js / room-character-spec.js 都在预缓存清单里。
//   ?v= bump: room-sandbox/room/main.js 里 characterPack pose34→pose35。
// 2026-12-12 v0.2.217.0 —— 「我的人物」上传尺寸放宽 (用户: 「要求大小和原图一模一样,
//   差一个像素都不行, 这也太苛刻了, 你规定个不超过多少就行了啊 …
//   至于显示大小在屋里规定一个大小不就行了」+「单人图也看看」)
//   · modules/room-character-store.js: MAX_UPLOAD_EDGE=2048 (长边上限, 超了才拒);
//     compress() 加 align (内容贴哪边: 脚底贴底/臀居中/枕贴顶) + maxEdge;
//     新增 fitToSheet() (泡澡双人图 3×3 九宫格按格子归一化) + detectAlpha()。
//   · modules/room-character-spec.js: 新增 canvasAlign() —— 从锚点位置推对齐方向;
//     槽位带 align; 双人图槽位 align='bottom'。
//   · modules/room-character-ui.js: saveDuoFrame (差一像素就拒) → saveSlotFrame
//     (统一自动归一化到屋里规定的大小); 文案改成「大小随便」。
//   ⚠️ CACHE_VERSION 必须 bump: 上面三个模块都在预缓存清单里。
//   ?v= bump: room-character-spec.js 0.1.2→0.1.3、room-character-store.js 0.1.1→0.1.2、
//     room-character-ui.js 0.2.3→0.2.4 (index.html)。
// 2026-12-12 v0.2.218.0 —— 渺渺的巡视从主聊天框搬进小屋体系
//   用户原话:「要不把渺渺在主聊天框的巡视停掉, 主聊天框就只在喂食, 摸摸, 陪玩的时候说话,
//     然后给它加上小屋巡视, 那个心里话不用灰色播报, 直接还是用它那个宠物名的气泡渲染,
//     跟以前在主聊天框巡视一样的造型, 意思就是把渺渺的巡视从主聊天框搬进小屋体系」
//   · 新增 modules/room-pet-proactive.js: 猫的小屋巡视 (跟「AI 自主生活」一个开关)。
//   · modules/pet-nest.js: 主聊天框不再开定时巡视 (喂食/摸摸/陪玩的事件接线不动)。
//   · modules/pet-speech.js: petSpeak 加 noChat; patrolTick 支持只挑某一只 (petId/petName)。
//   · modules/room-proactive.js: 自主生活的 start/stop 顺带起停猫的巡视。
//   · room-sandbox: RoomServiceClient 加 wanderPet/sayPet; embed-bridge 加 petWander 路由;
//     RoomScene 加 showPetBubble (宠物名气泡 = 以前主聊天框桌宠气泡那个造型)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   ?v= bump: index.html 的 room-proactive.js 0.2.6→0.2.7、pet-nest.js 0.0.42→0.0.43、
//     pet-speech.js 0.0.8→0.0.9, 新增 room-pet-proactive.js 0.1.0;
//     room-sandbox/index.html 的 embed-bridge.js 0.3.1→0.3.2、main.js pose71→pose72;
//     room/main.js 里 RoomScene pose68→pose69、RoomServiceClient store3→store4。
// 2026-12-12 v0.2.219.0 —— 渺渺: 能单独对话 + 巡视全屋 (含大花园)
//   用户原话: 「巡视每个房间都可以去嘛，包括大花园，它最喜欢去花园，巡视按男娃标准，
//     给它全部房间家具信息，和其他人坐标，对了，男娃现在的坐标也要加上渺渺的位置」
//     「先做让渺渺能单独对话，点它一下弹个跟渺渺聊，输入框就自动加一个@渺渺
//     （自动替换别的用户宠物名）然后再打字就是给渺渺的，渺渺回话就在头上出一个
//     淡黄白相间的气泡，样式类似于小人的样式，就颜色不一样，字体颜色一样」
//     「给它说话以后，也像男娃一样，新房间发一张屋子快照，都抄男娃的」
//   · 点渺渺 → 沙盒 dispatch room:pet-tap → room-chat.js 输入框自动带「@渺渺 」(名字取角色包)
//   · room-host.js: handleRoomChat 开头认 @渺渺 → 转 handlePetChat (不走主聊天/不惊动男娃);
//     宠物对话也按男娃那套判据发屋子快照 (画面变了 / 每 6 轮); 男娃上下文加一段渺渺在哪。
//   · modules/room-pet-proactive.js: 新增 replyToUser() (宠物自己的提示词回话);
//     runTick 用全屋家具 + 所有人坐标挑下一站, 五间房等概率 (用户: 「它想去哪间就去哪间，
//     也别给房间加权重」)。猫只做 sit / sit_floor / rest / sleep —— 不会看书工作
//     (用户指正: 「渺渺哪会看书工作？它是吃饭吧」)。
//   · RoomScene.js: 淡黄白对话气泡 (小人同款几何, 只换颜色); 宠物按 current_room 显示
//     (不再永远跟着用户 —— 否则它永远不可能出现在花园); 点击判定收窄到猫身上。
//   · pet-speech.js: 新增 userchat 事件 + 允许外部补提示词 (回复对象/所在房间)。
//   ⚠️ CACHE_VERSION 必须 bump: 以上文件都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.1.0→0.2.0、pet-speech.js 0.0.9→0.1.0、
//     room-host.js 0.2.9→0.3.0、room-proactive.js 0.2.7→0.2.8;
//     room-sandbox: embed-bridge.js 0.3.2→0.4.0、room-chat.js 0.1.0→0.2.0、
//     main.js pose72→pose73; room/main.js 里 RoomScene pose69→pose70、RoomServiceClient store4→store5。
// 2026-12-12 v0.2.220.0 —— 修正: 猫不会看书工作 (那两格其实是吃饭), 巡视不给房间加权
//   · character-pack.json: 从 pet 的 actions 里删掉 read / work (引擎因此拒绝它上书房/工作台)。
//   · room-pet-proactive.js: PET_POSES 只剩 sit / sit_floor / rest / sleep;
//     删掉 ROOM_WEIGHT 与「55% 留在你正看的房间」的偏置 —— 五间房等概率。
//   ⚠️ CACHE_VERSION 必须 bump: character-pack.json / room-pet-proactive.js 都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.2.0→0.2.1; room/main.js 里 characterPack pose35→pose36。
// 2026-12-12 v0.2.221.0 —— 书房墙上那台大电视: 点一下跳家庭影院沙盒
//   用户原话: 「再去给书房墙上那块大电视做个交互, 点击就跳转去家庭影院沙盒」
//             「沙发上加了个透明遮罩然后做的交互」
//   · 新素材 room/assets/room-v2/game/furniture/cinema-tv/hotspot.png (600×323 全透明)
//     —— 照书房那张沙发 (cinema-sofa/invisible.png) 的做法: 画面还是原来那张贴图,
//     另加一张同尺寸透明遮罩盖在上面当点击热区, 所以没有贴图叠贴图的接缝。
//   · study/initial-state.json: 电视加 hotspot 层 / interactiveLayer=hotspot / openTarget='cinema'。
//   · RoomScene.js: 带 openTarget 的家具点了直接跳 (不弹菜单, 也不让谁走过去)。
//   · embed-bridge.js: room:open-target → postMessage 给宿主;
//     room-host.js: 收到就开影院沙盒 (复用宿主现成的「影院」入口, 不重建 iframe)。
//   ⚠️ CACHE_VERSION 必须 bump: study/initial-state.json / RoomScene.js /
//     embed-bridge.js / room/main.js / room-sandbox/index.html / modules/room-host.js
//     都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene pose70→pose71、furnitureManifest furniture10→furniture11;
//     room-sandbox/index.html 里 embed-bridge.js 0.4.0→0.5.0、main.js pose73→pose74;
//     index.html 里 modules/room-host.js 0.3.0→0.4.0。
// 2026-12-13 v0.2.222.0 —— 宠物系统大修: 巡视播报进主聊天框 / 男娃聊天时不插播 / 名字解绑
//   用户原话 (试了两天之后):
//     「宠物巡视之后应该给主聊天框发一条巡视播报加宠物发言, 结果没有」
//     「本来应该是, 男娃在主聊天停聊五分钟之后开始巡视, 之后每五分钟一次」
//     「倒是聊天还正在聊着聊着就来一条AI男娃的巡视播报」
//     「在素材图片上传页也是, AI角色名和宠物角色名是绑定的, 改一个两个都会变」
//     「在小屋里问宠物能不能去哪间屋, 能不能去和家具交互, 都是不会, 呆呆的站在客厅里一动不能动」
//     「宠物巡视是瞬移, 眨眼就不见了, 根本看不到走路动画」
//     「要求是它自己决定它去哪, 跟用户不要绑定, 自己每15分钟巡视一次, 自己选择去哪,
//       或者用户在的时候让它去哪它通过命令去」
//   · room-pet-proactive.js: ① 巡视不再被「用户没在看小屋」挡住 (原来 → 主聊天框永远没有播报);
//     ② 巡视心里话【进聊天框】+ 另发一条「巡视播报」(它去哪儿了);
//     ③ 先动后说 —— 播报说的是它刚做了什么;
//     ④ 提示词补全屋房间 + 每间房的家具 + 所有人坐标 + 自己会做什么 → 它答得出「能不能去花园」;
//     ⑤ parsePetCommand/runPetCommand: 用户在屋里可以命令它去哪 (走宠物 API);
//     ⑥ 激活首跑不再 force (force 会跳过「距上次说话 15 分钟」→ 每次开 App 都发一条)。
//   · room-proactive.js (男娃): 聊天门禁【force 也不绕】—— 以前每次 App 回前台都硬播一条,
//     这就是「聊着聊着就来一条」的根因; 现在聊着就跳过, 停聊满 5 分钟自动补跑。
//   · RoomServiceClient.js: ownerEnterDoor 不再把猫带进用户的房间 (宠物不跟用户绑定);
//     travelPet 换房前先【走到门口】(走路动画, 不再瞬移)。
//   · room-character-store/ui.js (宿主+沙盒): identity 加 petName ——
//     AI 角色名和宠物角色名各存各的 (以前共用 companionName → 改一个两个都变)。
//   · room-host.js: identity 命令带上 pet; 宠物名缓存会失效; handlePetChat 里执行用户命令。
//   · chat-interface.js + pet-nest.css: 巡视播报用虚线淡底, 跟宠物自己说的话分开看。
//   ⚠️ CACHE_VERSION 必须 bump: 以上文件都在预缓存清单里。
//   ?v= bump: chat-interface.js 0.0.41→0.0.42、room-host.js 0.4.0→0.4.1、
//     room-proactive.js 0.2.8→0.2.9、room-pet-proactive.js 0.2.1→0.2.2、
//     room-character-store.js 0.1.3→0.1.4、room-character-ui.js 0.2.5→0.2.6、
//     pet-speech.js 0.1.0→0.1.1、pet-nest.css 0.0.21→0.0.22;
//     room-sandbox/index.html 里 room-character-store.js 0.2.1→0.2.2、main.js pose74→pose75。
// 2026-12-14 v0.2.224.0 —— 男娃「你让他去哪他就去哪」: 规则认指令 + 跨房间一气呵成
//   用户原话:「现在AI男娃卡浴室里了, 浴室是他自动巡视进去的, 然后我进去找他,
//     跟他对话让他去客厅, 就死活去不了…… 一直在说自己出去了出去了」
//   追加原话:「晚上我们在浴室泡了澡, 说要回卧室睡觉了, 这时候我让AI先走,
//     他一定回不了卧室, 他只能先去客厅, 下一句话再发指令去卧室, 这种跨两个房间的,
//     就不能一气呵成直接让他自己去客厅再去卧室吗」
//   · 机制没坏 (探针实测): enterDoor 从浴室→客厅 ok=true、门口 (12,60) 能走到。
//     真因是【指令没被生成/没被认出来】, 而且全程静默 —— 用户和 AI 都不知道失败。
//   · 宠物早就有「规则认指令」那条路 (parsePetCommand), 男娃没有 —— 全靠模型自发
//     输出 room_action。模型这次没配合, 就只剩一张嘴。
//   · room-host.js: 新增 recognizeCompanionCommand (同步) + parseCompanionCommand
//     (带状态) + findRoomPath (BFS 寻路) + travelCompanionTo (多跳执行)。
//     用户说「去客厅/回卧室睡觉/出来/过来/回来」→ 直接调命令, 不等模型。
//     问句 («你回卧室了吗?») / 征询语气 («好不好») / 陈述句 («你回卧室了») 不误伤。
//   · 屋里是星形拓扑 (所有门都挂客厅) → 浴室回卧室要经客厅。findRoomPath 算路径,
//     一条指令走到底 (浴室 → 客厅 → 卧室), 不用分两句。
//   · RoomServiceClient.js: enterDoor 的 roomId 现在是【目标房间】(可只给房间名,
//     按目标房间在当前房间里反查那扇门); 换房前先 stopActor (退出泡澡/坐躺);
//     走不到门口就把他挪到门口再跨房 (泡澡时位置卡在浴缸槽位上 → findPath 找不到路);
//     新增 travelCompanion (不在同一场景时瞬移)。
//   · room-action-directive.js: enter 只给 room_id 也认 (以前整条丢弃)、中文房间名归一、
//     action 里写房间名也当 enter、别名补 enterroom/换房。
//   · ai-response.js: 规则接管换房时跳过模型那条 enter (免得两边打架);
//     命令在【气泡之后】执行 —— 气泡先冒, 命令后走 (跟宠物那条一样)。
//   · 失败不再静默: 命令没执行成时屋里会冒一句「他没能走到…」。
//   ⚠️ CACHE_VERSION 必须 bump: room-host.js / room-action-directive.js / ai-response.js /
//     RoomServiceClient.js / embed-bridge.js 都在预缓存清单里。
//   ?v= bump: ai-response.js 0.0.80→0.0.81、room-host.js 0.4.1→0.4.2、
//     room-action-directive.js 0.1.0→0.1.1; room-sandbox/index.html 里
//     embed-bridge.js 0.5.0→0.5.1; main.js 里 RoomServiceClient.js store5→store6。
// 2026-12-14 v0.2.223.0 —— 「我的人物」上传页: 素材能自己再缩放移动 + 组内统一大小
//   用户原话:「我们内置动作图片倒是可以调好了再上, 后续别的用户替换的图片,
//   传进去就大小不等, 很可能位置、大小不太满意, 能不能搞一个像家庭影院那种,
//   传个图自己再缩放移动的功能呢? 主要是走路帧是很多张叠一起的」
//   (用户选了「不做切片器」: 走路 12 张还是一张张分开传)
//   · 真因: compress() 每一张图各算各的缩放系数 → 12 张走路帧 12 个系数
//     → 同一只角色走起来一帧大一点一帧小一点。这就是「大小不等」。
//   · room-character-spec.js: 槽位加 groupKey / anchor / anchorMode。
//     锚点模式是量 11 张内置素材的 alpha 包围盒反推的 (脚本 measure_builtin_bbox.py):
//     站立/走路 内容底边=296 (四张分毫不差)、坐 内容顶端+0.6×内容高=152 (两张精确命中)、
//     躺 内容顶端=62-23 (40 / 38)。
//   · room-character-store.js: 新增原图库 RoomCharacterSourceDB (存原图, 方便回来微调;
//     单独一个库是因为小屋那边 getAll() 会把整条记录拉进内存, 原图跟着进去几十 MB);
//     新增 measureContent() / planDraw() / fitScale() / renderFrame() ——
//     按【内容】对齐到锚点 (原来按整张图贴边, 四周有透明留白时脚底会离锚点差一截)。
//   · room-character-ui.js: 每格加「调整」按钮 → 全屏编辑器 (拖动移动 + 双指捏合 + 缩放条),
//     变换【烘焙】进那张画布 (引擎一行都不用改); 「这一组一起调」把调整套到整组;
//     顶部加「统一大小」按钮; 批量填充改成传完再统一重画。
//   · 站立和走路差 1/1.09: 引擎播走路时把贴图放大 1.09 倍, 走路帧本来就该画小 1/1.09
//     (实测内置: 站立内容高 240 / 走路 220 = 240/1.09)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面三个模块 + room-character.css 都在预缓存清单里。
//   ?v= bump: room-character-spec.js 0.1.4→0.1.5、room-character-store.js 0.1.4→0.1.5、
//     room-character-ui.js 0.2.6→0.2.7、room-character.css 0.1.0→0.1.1。
// 2026-12-14 v0.2.225.0 —— 宠物巡视间隔 15 分钟 → 10 分钟
//   用户原话:「宠物巡视时间间隔改成10分钟算了，15太久了」
//   · modules/room-pet-proactive.js: DEFAULT_INTERVAL_MIN 15 → 10
//     (巡视定时器本身多久响一次)
//   · modules/pet-speech.js: DEFAULT_INTERVAL_MIN 15 → 10
//     (「距上次说话至少 N 分钟」那道门)
//   ⚠️ CACHE_VERSION 必须 bump: 两个文件都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.2.2→0.2.3、pet-speech.js 0.1.1→0.1.2。
// 2026-12-14 v0.2.226.0 —— 宠物巡视「一条播报都没有」大修
//   用户原话:「我都聊了几十分钟了, 没看见一条宠物巡视和说话播报,
//     宠物巡视不应该受主聊天影响哦, 因为主聊天也没跟宠物聊, 它应该时不时出来冒个泡」
//   探针实测 (diag_patrol_boot / diag_patrol_realistic / diag_patrol_hidden_room):
//     ① 定时器一直活着 (猫 10 分钟 / 男娃 5 分钟);
//     ② 主聊天正在生成【不影响】宠物巡视 (实测: 一模一样跑通);
//     ③ 小屋从没打开过也能懒加载跑通 (7 秒就绪, 播报照落);
//     ④ 但每轮都要求「宠物屋里有可用的宠物」→ 用户没领养过 → 整轮跳过, 一条都没有。
//   · room-pet-proactive.js: 没有可用宠物时合成兜底身份 (fallbackPetRow) 顶上;
//     挪不动时也写一条播报 (别让这一轮空掉)。
//   · pet-speech.js: patrolTick 接受外部传进来的身份 (o.petRow)。
//   ⚠️ CACHE_VERSION 必须 bump: 两个文件都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.2.3→0.2.4、pet-speech.js 0.1.2→0.1.3。
// 2026-12-14 v0.2.227.0 —— 宠物能待的家具扩到 7 件 + 「让它到我这儿来」真会走过来
//   用户原话:「刚才我让宠物去别的房间, 它都能去, 但让它到我这里来, 就不行它就没动」
//     「宠物好像只能跟几个家具互动, 我要的是它能跟每个家具互动, 反正它很小一坨,
//       你给每个家具都搞一个宠物的槽位吧, 如果我后续指定了贴图就用指定的贴图,
//       没指定的就随便用它的动作图, 反正宠物什么动作都正常...好像只有吧凳放不下它, 吧凳就算了」
//     「忘了说, 没有人类交互的家具就算了」
//     「不只四件吧? 书房沙发, 它自己的窝, 卧室地垫都能去吗」
//   · 宠物能待的家具 = 7 件 (客厅沙发/宠物角/卧室地毯/粉色欧式大床/书房影院沙发/浴缸/浴室地垫);
//     唯一去不了的还是吧凳 (用户:「吧凳就算了」); 没人类交互的家具一律不加。
//     宠物位置写进家具自己的 petSlots —— 人类那边 (interactionSlots / interactions) 一个字没动。
//   · houseMap 的 petInteractions 改成同时算 petSlots + 老 interactionSlots 里 actorIds=pet 的槽位
//     (宠物角/卧室地毯/影院沙发/大床 一直写在那儿)。之前只算 petSlots → 这几件报成空数组,
//     宿主拿到的可用交互是空的 → 猫巡逻时压根不会挑中它们。
//   · modules/room-pet-proactive.js: petSpots / 「趴到XX上」改用「petInteractions 是数组就以它为准」
//     (空数组是 truthy, 原来的 || 回退是错的)。
//   · RoomScene.js: selectInteractionSlot 把 petSlots 和 interactionSlots 合起来用 (谁能用哪个槽位
//     由槽位自己的 actorIds 决定); 槽位可写 pose (以后指定贴图的入口); 角色没画那张姿势就用
//     fallbackActionDefinition 顶上; 宠物不再被「没画这个姿势」挡住 (只剩吧凳)。
//   · RoomServiceClient.js: comeToOwner/tileNearOwner —— 同房就真的走过来 (不是空操作);
//     搜索半径 3→8 + nearestWalkableTile 兜底 (实测用户脚下压在厨房橱柜+吧凳上, 3 格内 0 个可站格);
//     travelPet 换房时写种子位置 (别删成空, 否则 position 变 null, 宿主拿不到猫的坐标)。
//   ⚠️ CACHE_VERSION 必须 bump: room-pet-proactive.js / RoomScene.js / RoomServiceClient.js /
//     embed-bridge.js / 3 个 initial-state.json 都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.2.4→0.2.5、embed-bridge.js 0.5.1→0.5.2、
//     RoomScene.js pose71→pose72、RoomServiceClient.js store6→store7、initial-state.json 14→15。
// 2026-12-14 v0.2.228.0 —— 宠物听得懂口语 + 巡视到点就冒泡 (带聊天上文)
//   用户原话:「我不是说上浴缸, 我是对它说让它去浴缸里泡泡, 或者叫它去洗澡澡这样的」
//     「宠物怎么能有什么聊天冷却呢? ...宠物是无脑每10分钟巡视一次,
//       因为基本都不会跟宠物说话, 它需要定时冒泡说话」
//   · 根因 (实测, 不是「引擎不让它上」): 引擎层完全正常 —— 猫能上浴缸 (趴进缸里 +
//     用自己的动作图), 也能上书房影院沙发; 卡住的是【指令识别】:
//     动词表里没有「上」→ 「让它上浴缸」压根没被当成命令 → 猫站着不动 → 看着像「它进不去」。
//   · room-pet-proactive.js:
//     - 动词表补齐 (上/爬/攀/钻/跳/搓/擦/刷/洗/泡泡/澡...)
//     - 家具分支提到房间分支【前面】(「去浴室的浴缸上」= 上浴缸, 不是「去浴室」)
//     - 按【最长 label】匹配 (「上影院沙发」不该先撞上客厅的「沙发」)
//     - 加【口语意图 → 动作】映射: 洗澡/泡泡=bathe(浴缸), 搓/擦=scrub(浴室地垫),
//       睡=sleep(大床), 歇/躺=rest(猫窝), 坐/靠=sit(沙发)
//     - 跨房间的指令先把它送过去, 不再一声不吭
//   · 宠物巡视【没有聊天冷却】(用户 2026-12-14:「宠物是无脑每10分钟巡视一次」):
//     巡视自己的定时器 10 分钟, 外面还压着一道「距上次说话至少 10 分钟」的门
//     (桌宠时代防重复留下的) → 你刚跟它聊过天, 那轮就被门挡住 → 只剩一条「从X溜达到Y」的播报,
//     猫自己一句话都没有。现在 always=true: 到点就说; 并显式传 chat →
//     猫的话和巡视频报写进【同一个会话】, 上下文就是你们刚聊的那段。
//   · pet-speech.js: patrolTick 认 always。
//   · RoomScene.js: actorSupportsInteraction 里重复插了 3 段的宠物放行 → 留 1 段。
//   ⚠️ CACHE_VERSION 必须 bump: room-pet-proactive.js / pet-speech.js /
//     RoomScene.js 都在预缓存清单里。
//   ?v= bump: room-pet-proactive.js 0.2.5→0.2.6、pet-speech.js 0.1.3→0.1.4、
//     RoomScene.js pose72→pose73。
// 2026-12-14 v0.2.229.0 —— 「我的人物」: 在小屋实际画面上调大小 + 统一大小改成只动勾选的
//   用户原话:「还有一个问题, 那个图片上传调整大小, 我本来以为的是, 在哪个图片下方点击调整,
//     就像家庭影院那样, 去小屋实际画面上去调整, 让那张图片显示, 然后用户可以手指移动缩放,
//     合适了点保存, 结果现在是在设置里缩放, 完了又看不到效果... 还有, 那个一组统一大小的,
//     最好能选择哪些图是一组的, 不可能走路帧和躺床图一样大小啊。不小心图上传完了再点
//     统一大小, 会所有图全部统一」
//   · ①【在屋里调】: 每格上那个按钮改名「在屋里调」→ 把小屋拉出来 → 那张图摆出来 →
//     手指拖动/双指捏合 → 点【完成】。交互抄家庭影院 (单指拖 + 双指捏合, touch/pointer 双路)。
//     - 调的是【单张图】(用户 2026-12-14 纠正:「怎么可能整个角色一起调, 不同位置大小地方
//       都不一样, 必须单张调, 至于解决走路忽大忽小的是统一大小, 要加了一组的才统一一起调整」)
//       → key = 那一格的贴图路径, 每张图各有自己的 {scale, dx, dy}
//     - 存 IndexedDB RoomCharacterDB/meta, id = "slotlayout:<贴图路径>" → 下次进小屋自动套上
//     - 引擎: setActorPosition 统一落位 (逻辑位置 + 这张图的偏移), 按当前贴图 key 查 layout
//       (贴图 key → 原始路径 → slotLayouts); 站着/走路/坐姿各按自己那张的倍数显示
//     - 动作图 (躺/坐/泡澡) 会直接摆到能做的家具上 (躺着调大小才准)
//     - 走路帧忽大忽小 → 靠 ②「统一选中的」勾一组来统一, 不靠"角色级一起调"
//     - 取消 / 还原 / 调完提示条留一句「调好了 · 150%」
//   · ②【统一大小】→「统一选中的」: 每格加「选」按钮 (勾上描一圈) + 工具栏「全选」「清空」;
//     一个都没勾点统一 → 提示「先勾几张」, 什么都不动 (不会再误伤全部)。
//   · ③ groupPlan / rerenderGroup 改成能算【任意一组格子】 (planForSlots / rerenderSlots)。
//   · ④ 小屋 store: overrideFrames 记 blob URL → 原始路径 (pathMap), 读 layout。
//   ⚠️ CACHE_VERSION 必须 bump: room-character-*.js / room-host.js / RoomScene.js /
//     embed-bridge.js / main.js / room.css 都在预缓存清单里。
//   ?v= bump: room-character-ui.js 0.2.7→0.2.8、room-character-store.js 0.1.5→0.1.6、
//     room-host.js 0.4.2→0.4.3、room-character.css 0.1.1→0.1.2、
//     embed-bridge.js 0.5.2→0.5.3、sandbox store 0.2.2→0.2.3、
//     main.js pose75→pose76、RoomScene.js pose73→pose74、room.css pose10→pose11。
// 2026-12-14 v0.2.230.0 —— 「在屋里调」重做: 照抄家庭影院那套拖动 + 加缩放滑条
//   用户真机实测上一版 (原话):
//     「点图片下方的在屋里调整, 又不临时把图贴出来」
//     「还要调API让AI去做个动作」
//     「必须两个手指才能拖动, 缩放就异常困难」
//     「我有一个图试了一晚上也没缩放动」
//     「那个家庭影院的拖动缩放那么灵活的, 你照那个抄不行吗」
//   三个真问题, 三个真修法:
//   ① 图没贴出来
//      上一版拿【屋里那个角色】当参照, 而屋里启动时只从 IndexedDB 读一次图 ——
//      用户后来才传的那张屋里根本没有 → 贴图 key 反查不到 → 屏幕上什么都没有。
//      这一版新开 room-sandbox/room/room-char-adjust.js: 把【用户上传的那张图】
//      直接从 IndexedDB 读出来, 贴成一层浮在画面上的 DOM 图层 —— 跟屋里贴图在不在无关。
//   ② 还要 AI 去做个动作
//      上一版得「把角色摆到能摆这个姿势的家具上」才看得到图。
//      这一版不碰家具、不调 API、不等动作 —— 图直接浮在画面上。
//   ③ 缩放太难
//      上一版只有双指捏合, 手大一点就捏不动。
//      这一版照抄影院 (modules/cinema-room.js 的 bindCharGestures):
//      单指拖动走 pointer 事件 + 双指捏合走 touch 事件 (两路并存),
//      **再加一条缩放滑条** —— 单手也能精调。
//   · 新增 room-sandbox/room/room-char-adjust.js (DOM 图层 + 两路手势 + 滑条 + 提示条)
//   · RoomScene.js: 旧的 charAdjustStart/Pointer*/SetScale/SetOffset/Stop/Finish/Reset
//     整块换成三件事 —— charAdjustWorldSize (这张图该多大) / charAdjustBaseline (该贴哪)
//     / charAdjustApply (调完怎么套回去); 调整时 Phaser 输入不再抢手指。
//   · 沙盒 store: 加 readFrame(path) —— 「在屋里调」回库取用户上传的那张图。
//   · main.js: __roomCharAdjust 改成委托给新模块 (原来是等 room:char-adjust-done 事件)。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html / room-char-adjust.js /
//     room-character-store.js / main.js / room.css / RoomScene.js 都在预缓存清单里。
//   ?v= bump: 沙盒 room-character-store.js 0.2.3→0.2.4、room-char-adjust.js 新增 0.1.0、
//     main.js pose76→pose77、room.css pose11→pose12; 宿主 room-host.js 的
//     SANDBOX_URL 0.1.0→0.1.1。
// 2026-12-15 v0.2.231.0 —— 书房沙发前面的书桌: 摆到地上 + 点一下跳图书馆沙盒
//   用户原话:
//     「手势做完了帮我把这个书桌放书房沙发前面的地上，再给它做个点击热点，点它可以跳转去图书馆沙盒」
//   · 贴图: local-assets/房屋素材/书房书桌.png (1536x1024, 本身带 alpha)
//     → 裁到 alpha 包围盒 → 1082x990 的 WebP (256KB)
//     → room-sandbox/room/assets/room-v2/game/furniture/study-desk/back.webp
//     ⚠️ 【必须裁边】: 家具 sprite 的矩形 = 它的点击热区, 不裁的话点书桌旁边的空白也跳。
//   · 家具清单 furniture-manifest.json 加 "v2-study-desk-back";
//     沙盒 main.js 的 furnitureManifest ?v=furniture11 → furniture12。
//   · data/rooms/study/initial-state.json 加家具 study-desk-1:
//     position (520,1328) / footprint x23 y80 w19 h3 / scale 0.28 / openTarget "library"。
//     摆位是【沙发前面】= y 更大 (屏幕更下方): 沙发占 y70..73, 书桌占 y80..82。
//   · 宿主 modules/room-host.js: room:open-target 改成按 target 分派 ——
//     'library' → openReadingSandbox() (新加), 其余 → openCinemaSandbox()。
//     openReadingSandbox() 先查 ReadingRoom.isOpen(): 那个入口是【开关】, 开着再点会退出。
//     并且走 openReadingRoomFromHome (带「最近聊过的那条顶上」的兜底), 不是 openReadingRoom。
//   ⚠️ CACHE_VERSION 必须 bump: study/initial-state.json / modules/room-host.js /
//     room-sandbox/index.html / room-sandbox/room/main.js 都在预缓存清单里。
//   ?v= bump: 沙盒 room/main.js pose77 → pose78; 宿主 room-host.js 0.4.3 → 0.4.4。
// 2026-12-15 v0.2.232.0 —— 书桌放大三分之一 (用户:「感觉书桌小了, 再放大一点」「放大三分之一」)
//   · 贴图 scale 0.28 → 0.3733 (×4/3): 303x277 px → 404x370 px
//   · footprint x23 w19 → x21 w25 (占地跟着加宽, 否则贴图鼓出占地)
//   · position 520 → 536 (中心右移 1 格: 加宽后的占地 x19..45 会压住
//     糖糖的初始位 (20,80), 右移一格后占地 x21..45 刚好让开)
//   ⚠️ CACHE_VERSION 必须 bump: study/initial-state.json 在预缓存清单里
//     (v0.2.231.0 还没上线过, 但本机 SW 已经缓存了 0.28 那版, 不 bump 刷不出来)
// 2026-12-15 v0.2.233.0 —— 客厅宠物窝放大两成 (窝和猫同步放大)
//   用户原话:
//     「再把客厅的宠物窝稍微放大一点, 现在看着又有点小了」
//     「猫也可以大一点嘛, 同步放大」
//   · data/rooms/home/initial-state.json 的 home-pet-zone-1:
//     scale 0.667 → 0.8 (显示 480x434 → 576x520)
//     position.x 1355 → 1307 —— 右边缘 1595 不变, 贴着房间那面墙往左长;
//       再往右就出房间了 (地图 100 格 x 16px = 1600 宽)
//     footprint 70,68,30,28 → 63,63,37,33
//       (sortY = (63+33)*16 = 1536, 与原来一致 → 深度排序一点没动)
//     solid 遮罩按新贴图 + 新占地重算 (逐格 alpha 覆盖率 >= 0.5)
//       —— 不重算的话会「看着是空地却点不了 / 小人走不过去」
//     槽位锚点 {55,-196} → {66,-235}: 锚点是【绝对像素】不随家具缩放走,
//       窝变大猫就会跑出篮子 → 重算成同一个贴图位置
//     槽位缩放 1.2 → 1.44: 猫跟着窝同步放大两成
//     default_position / default_footprint 跟着改 (原来那组值是过期的, 与实际对不上)
//   ⚠️ CACHE_VERSION 必须 bump: home/initial-state.json 在预缓存清单里
// 2026-12-15 v0.2.234.0 —— 客厅三件家具位置固定下来 (用户在建造模式里摆好的)
//   用户原话:「哦位置调好了点, 就这个吧凳, 橱柜和宠物窝的位置, 帮我固定下来」
//   · data/rooms/home/initial-state.json (只动 position / footprint / default_*):
//     home-kitchen-cabinet-1  position (463,1555) → (590,1600)
//                              footprint (2,70,54,27) → (10,73,54,27)
//     home-stool-1            position (552,1304) → (382,1293)
//                              footprint (26,53,17,29) → (15,52,17,29)
//     home-pet-zone-1         position (1307,1514) → (1312,1572)
//                              footprint (63,63,37,33) → (63,67,37,33)
//   · footprint 按 RoomScene.layoutFromDefinition() 的口径反推:
//       x = defaultFootprint.x + Math.round((pos.x - defaultPosition.x) / 16)
//       y = defaultFootprint.y + Math.round((pos.y - defaultPosition.y) / 16)
//     (JS Math.round = floor(x+0.5), 不是银行家舍入 —— Python round() 会算错)
//   · 只挪位置 → footprint 的 width/height 不变 → solid 遮罩 (footprint 局部 0/1 网格)
//     原样有效, 不用重算 (遮罩是【贴图形状】, 跟着家具整体平移)
//   · default_position / default_footprint 跟上 (原来那组值是过期的, 与实际对不上)
//   · 三件的占地都在 100x100 地图内 (宠物窝 x[63,100) y[67,100) 正好贴住右下角)
//   ⚠️ CACHE_VERSION 必须 bump: home/initial-state.json 在预缓存清单里
// 2026-12-15 v0.2.235.0 —— 修「角色在家具上做动作时被物理体拽回房间边界」
//   现象: 客厅宠物窝被摆到最下面一排后, 猫趴进去会浮在帘子前面 (窝挪多少它浮多少)。
//   根因: placeActorAtFurnitureAction 只挪了 sprite, 没挪 physics body;
//     body 留在走过来的那格, Arcade 的【世界边界碰撞】下一帧就把 sprite 拽回去。
//     宠物窝的槽位锚点让猫的贴图底边落到 y≈1731, 而房间世界边界只有 1600 高。
//   改法:
//     ① RoomScene.js 新增 detachActorFromWorldBounds / reattachActorToWorldBounds
//     ② placeActorAtFurnitureAction 落位后: 关世界边界碰撞 + body 同步到落位位置
//     ③ restoreActorFootAnchor 离开家具时: 装回世界边界碰撞 + body 同步
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html / room-sandbox/room/main.js /
//     room-sandbox/room/scenes/RoomScene.js 都在预缓存清单里
//   ?v= bump: main.js 里 RoomScene.js pose74→pose75;
//     room-sandbox/index.html 里 main.js pose78→pose79
// v0.2.237.0 (2026-12-15): 修「AI 男娃 / 宠物往门那边走 → 悬空走路」。
//   根因: 客厅墙体贴图下边界在 world y=637, 但地图 walls 层只画到第 35 行 —— 第 36~39 行
//   (world 576..640) 那条【墙带】被当成可走地板, 寻路会横穿过去; 4 个门的 approach 又都写死
//   在 y=37 (world 600), 人停在墙里, 比地板线高 37px → 一路悬空。
//   改法: home/room-map.json 的 walls 第 36..39 行整行补成墙 (可走区从第 40 行/world 640 起);
//        home/initial-state.json 的 4 个门 approach y 37 -> 40 (人站在门前地板上)。
//   ⚠️ 这两个文件都在预缓存清单里 (且不带 ?v=, SW 对它们是 cache-first) → 必须 bump CACHE_VERSION。
// v0.2.236.0 (2026-12-15): 厨房橱柜加「做饭」交互 (点橱柜 → 「做饭」按钮 → 出现做饭图)。
//   · 新增两张素材: room/assets/owner/poses/cook.png (糖糖) + room/assets/companion/poses/cook.png (沈清越)
//   · character-pack.json 加了 "cook": "free" + 两个角色的 actions.cook → ?v=pose38
//   · RoomScene.js 加了 INTERACTION_ACTIONS.cook / ACTION_BADGES.cooking / ACTION_POSES.cook → ?v=pose76
//   · room-sandbox/room/main.js 加了菜单文案「做饭」+ 角色卡「做饭中」 → ?v=pose80
//   · 客厅 initial-state.json 的 home-kitchen-cabinet-1 加了 interactions/interactionSlots → ?v=17
//   ⚠️ 这四个文件都在预缓存清单里 (且不带 ?v=, SW 对它们是 cache-first),
//     所以 CACHE_VERSION 必须 bump, 否则 SW 一直吐旧版, 改动等于没改。
// v0.2.238.0 (2026-12-15): 修「我的人物」页 素材那一项 5 个按钮压住说明文字。
//   症状: 430px 手机上实测, 按钮行 (x 30..389) 和说明文字 (x 57..237) 重叠 5040 平方像素。
//   根因: 5 个按钮塞在 .settings-right 里 (和标题/说明同一排), .settings-right 是
//         justify-content:flex-end + flex-grow:1 + min-width:0, 内容比容器宽时按钮往【左】溢出,
//         直接盖在说明文字上; 而 .settings-item 有 flex-direction:row !important, 改内联 display:block 也没用。
//   改法: index.html 素材那一项改成 .room-char-materials-item (标题/说明 + 按钮行上下两排);
//         css/room-character.css 加对应规则 (更高权重覆盖 row!important, 按钮行 flex-wrap 自动换行)。
//   ⚠️ index.html 在预缓存清单里 (不带 ?v=, SW 对它是 cache-first) → 必须 bump CACHE_VERSION。
//   ?v= bump: index.html 里 css/room-character.css 0.1.2 -> 0.1.3。
// v0.2.239.0 (2026-12-15): 修「别的用户上传走路帧 → 一点走路人物原地打转」。
//   复现 (探针 _reports/probe_room_char_upload_walk.mjs, 合成图模拟别的用户上传):
//     · 内置实测: owner 站立内容高 241px / 走路 221px (= 241/1.09); companion 253/233。
//     · 用户只传每方向第1帧时, 步态循环变成 [内置 221px → 用户 296px → 内置 221px] →
//       同一个循环里两个角色 + 两个尺寸轮流出现, 人物每 180ms 忽大忽小 = 看着原地打转。
//     · 帧顺序本身没问题: 每个方向都播「第3帧→第1帧→第2帧」, 那只是循环起点不同。
//   改法:
//     ① RoomScene.js walkPlaySequence: 这个方向只要用户换过帧, 就只播用户那些帧,
//        不再把内置帧混进同一个步态循环。
//     ② modules/room-character-ui.js planForSlots: 用户没传站立帧时, 走路帧的归一化
//        基准改用【站立帧】的高度 (用户传的优先, 没传就量内置站立那张的实测内容高)。
//   ⚠️ index.html / room-sandbox/index.html / main.js / RoomScene.js / room-character-ui.js
//     都在预缓存清单里 → 必须 bump CACHE_VERSION。
//   ?v= bump: main.js 里 RoomScene.js pose76→pose77; room-sandbox/index.html 里 main.js
//     pose80→pose81; index.html 里 room-character-ui.js 0.2.8→0.2.9。
// v0.2.240.0 (2026-12-15): 修「走路时人物四个方向打转」的另一条真因 —— 某张走路帧被「在屋里调」单独调过位置。
//   线索: 别的用户(琪琪)发来的截图里 16 格全传对、都缩到 192×304; 拿合成图照「16 张全传」跑
//         基线/当前代码, 走路都正常 → 说明不是「帧顺序 / 少传」。
//   复现 (探针 _reports/probe_walk_layout.mjs, 基线): 只给 走路·正面 第1帧 (down-h3-02.png)
//     写一个 slotLayout dx=-30 (「在屋里调」拖过这张), 再从 (32,70) 直线向下走到 (32,78):
//     4 秒内方向跳 29 次、贴图跳 31 次 (down-2 / left-5 / right-3 轮着闪) = 原地四个方向打转。
//   根因: updateActor 用 layoutForActor(actor) (= 当前那张贴图的 slotLayout) 去还原逻辑位置:
//     走路时贴图每 180ms 换一帧、sprite 位置却不动 → 各帧 offset 不同 → 算出来的方向每帧翻一个样。
//   改法: 记 actor.posOffset = sprite 位置里【实际加过】的偏移; updateActor 减它;
//         到格用 setActorPosition(..., true) 保持走路中的偏移, 不按当前走路帧的 offset 重落位。
//   复测: 同一场景 dirFlips 29 → 0, keyFlips 31 → 7 (正常步态), 4 秒走到 (32,78) 正常停。
//   ⚠️ room-sandbox/room/scenes/RoomScene.js / room-sandbox/index.html / room-sandbox/room/main.js
//     都在预缓存清单里 → 必须 bump CACHE_VERSION。
//   ?v= bump: main.js 里 RoomScene.js pose77→pose78; room-sandbox/index.html 里 main.js pose81→pose82。
// v0.2.241.0 (2026-12-15): 修「在屋里调」真机用不了 —— 卡死 / 调不了 / 关不掉 / 保存后图没了。
//   线索: 用户原话「一点在屋里调整, 不是弹出旧的那个拖动条, 然后什么也调不了, 缩放复原保存
//         都没用, 也关不到, 卡死, 必须退出软件才能退出调整, 要不就是偶尔弄出来一个带框的图片,
//         调整好大小点保存以后, 那张图直接消失了」。
//   根因① (卡死): 从齿轮进「我的人物」时小屋 iframe 被藏成 1×1 → canvas 高度 0;
//     showGardenRoom 同步改完样式, 布局要下一帧才更新; 以前 start() 立刻 canvasBox() → null
//     → 返回 no_canvas, 而 ensureBar() 已经把提示条挂出来且没设 hidden → 一根按钮全失灵
//     (state 是 null, finish 第一行就 return) 的条子糊在屏幕上 → 只能退出软件。
//     改法: start() 先等 canvas 有尺寸 (rAF 轮询, 最多 3 秒); 提示条默认 hidden, 真进调整才显示;
//           失败路径一律 hideUI(); finish() 在 state 为空时也能把残条收掉。
//   根因② (保存后图没了): 以前只改「角色当前正显示的那张」—— 调的要是别的朝向 / 走路帧, 预览一收
//     屋里什么都不会变; 而且图能拖出画面 / 缩到 10% → 存下去就像图没了。
//     改法: scene.charAdjustApply 把角色切到刚调的那张站立图; 拖动夹在可视区 (至少 25% 看得见),
//           缩放收到 30%~300%; 基准位置由场景夹进可视区 (拉回的量算进 dx/dy)。
//   根因③ (还原救不回来): 以前还原 = 回到刚进来时的样子, 而那里面含着上次存进去的偏移 →
//     再点完成又把旧偏移原样写回去。现在还原 = 回到原样 (1 倍、不偏移), 点完成就存成 {1,0,0}。
//   另外: 调完回到「我的人物」页 (以前把人留在屋里); 重新上传 / 恢复内置时清掉旧的 slot layout。
//   同一批还加了【整组同步】: 素材页勾一组 → 「按调过的那张」→ 全组按那一帧的倍数一起缩。
//     用户原话「我后来画的走路帧传上去以后全部都大了」「我只缩放一个图, 全部图都能一起缩小吗,
//     还是照样在取平均值」——「统一选中的」是【重画成一样大】(目标高度取平均/站立基准),
//     不跟单张的倍数走; 新按钮以【你调过的那一帧】为准 (取最后改的那张)。
//     链路: room-character-ui.js handleSyncGroup → Store.setSlotLayout → gardenRoomRequest
//     {kind:'charApply'} → embed-bridge → main.js __roomCharApply → RoomScene.applyCharLayouts。
//     (走路帧跟站立帧是一组的: 引擎走路时 ×1.09, 所以勾了走路帧会把站立帧一起带上)
//   ?v= bump: room-sandbox/index.html 里 room-char-adjust.js 0.1.0→0.2.0、main.js pose82→pose83、
//     embed-bridge.js 0.5.3→0.5.4; main.js 里 RoomScene.js pose78→pose79;
//     index.html 里 room-host.js 0.4.5→0.4.6、room-character-store.js 0.1.6→0.1.7、
//     room-character-ui.js 0.2.9→0.2.10。
// v0.2.245.0 (2026-12-16): 修 v0.2.244.0 自己引入的坑 —— character-pack.json 里多出第 7 个「动作」。
//   上一版往 pet.outfits.default.frames.actions 里塞了一条中文说明 _batheScrubNote ——
//   但 frames.actions 的【每个键】都会被当成一个动作槽位:
//     · modules/room-character-spec.js 的 buildSlots() → 素材页多出一格假槽位 (path = 说明文字)
//     · room-sandbox/room/scenes/RoomScene.js:1356 → 引擎也多出一个假贴图 key
//   → 素材页里宠物变成 7 张动作图; 给那格传图时 slotTarget() → ensureBuiltinSize()
//     读不到「屋里内置那张」的尺寸 → 直接抛错 → 素材页崩。
//   修法: 说明挪到角色级 (pet._batheScrubNote, 跟同文件里的 _actionsNote 同一层) —— 那里不会被扫。
//   ?v= bump: room-sandbox/room/main.js 里 characterPack pose39→pose40;
//         room-sandbox/index.html 里 main.js pose87→pose88。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/room/assets/room-v2/config/character-pack.json'
//     './room-sandbox/room/main.js' './room-sandbox/index.html' 都在预缓存清单里。
// v0.2.244.0 (2026-12-16): 宠物有了【自己的】泡澡图 / 搓澡图 (之前用的是它的「坐」图)。
//   线索: 用户原话「给宠物的浴缸家具和浴室地垫单独弄两个交互槽位吧, 贴图用这两个,
//          浴缸用泡澡, 地垫用搓澡」+ 给了两张源图
//          (room-mcp-kit/local-assets/渺渺/泡澡.png、搓澡宠物.png, 各 1254x1254)。
//   真因: 宠物的 character-pack 里只有 sit / sit_floor / rest / sleep 四张动作图
//         → 它上浴缸/地垫时引擎走 fallbackActionDefinition → 退到它自己的「坐」图
//         → 画面上是一只坐着的小猫, 不是在泡澡; 而且素材页里也没有这两格可调。
//         另外那两个宠物槽位的 anchor 是照抄【人的第一个槽位】
//         (bathe: (-120,-50) 同 bath-owner; scrub: (-138,-203) 同 scrub-owner)
//         → 宠物跟人画在同一个位置。
//   改法:
//     ① character-pack.json: pet.outfits.default.frames.actions 加
//          "bathe": "room/assets/pet/actions/bathe.png"
//          "scrub": "room/assets/pet/actions/scrub.png"
//        → 引擎不再 fallback, 宠物有自己的两张图; 素材页自动多出这两格 (能分别上传/分别调)。
//     ② bathroom/initial-state.json: 两个宠物槽位挪到【不跟人重叠】的位置,
//        scale 按新贴图重算 (bathe scale 0.14 → 175x175 世界像素, anchor (159,-170);
//                            scrub  scale 0.2  → 251x251 世界像素, anchor (169,-191))。
//        (人是「半身露在缸外」, 猫是「泡在泡泡里」, 两张图的尺寸逻辑不一样)
//     ③ 两张新贴图 (各 1.3MB) 不进预缓存清单 —— 跟 room/assets/pet/ 其余贴图一个待遇,
//        靠 fetch 拦截里的 '/room-sandbox/' 走 cache-first。
//     ④ 沙盒加演示参数 ?demo=pet-bathe / ?demo=pet-scrub (只影响演示, 不改产品语义)。
//   验收: 新探针 _reports/probe_pet_bath_slots.mjs (12/13; 唯一那条红是「人和猫的图
//         外框重叠 79px」—— 透明像素算进去的, 实际画面上不重叠, 见截图)。
//   ?v= bump: room-sandbox/room/main.js 里 RoomScene.js pose80→pose82、characterPack pose38→pose39;
//         room-sandbox/index.html 里 main.js pose84→pose87、room-character-store.js 0.2.5→0.2.6;
//         room-sandbox/room/scenes/RoomScene.js 里 initial-state.json v=18→20。
// v0.2.243.0 (2026-12-16): 修「双人睡觉图调了不生效」+「有的图拖不动」。
//   线索: 用户原话「那个双人睡觉图, 昨天我传了一张上去, 觉得有点小了, 就点在屋里调, 放大了, 位置也放好了,
//         结果点了确定以后, 再让AI和我自己躺去睡觉, 还是小小的一张图, 改了的状态没被用上」
//         +「单人图能保存上, 是双人图不能」
//         +「宠物的图, 可以放大, 但有的能拖动, 有的不能, 卧室床上的宠物图能拖,
//            浴室泡澡它没趴对地方, 我想换换又不能拖」
//   真因① (双人图根本不读 slotLayouts): 双人图 (action-pack.json 的 duoActions) 画的时候
//         直接用 definition.transform.scale/x/y, 压根不理用户存的大小/位置 → 放大了还是小小的一张。
//         修法: placeDuoAtFurnitureAction / placeAnimatedDuoAction 两处都套上 duoLayout
//               (= slotLayout(物理路径), scale 乘、位置加 dx/dy)。
//   真因② (预览贴在角色脚边): 双人图在「我的人物」里 group='duo' → adjustInRoom 传的 pose=null
//         → charAdjustBaseline 走「角色站着」那条分支 → 预览跟床上的位置毫无关系。
//         修法: charAdjustBaseline 加双人图分支 = 家具位置 + transform;
//               大小用贴图真实像素 (bed-sleep.png 237x415, 不是退化的 192x304)。
//   真因③ (有的图不能拖): 动作图摆位定不下来时 (家具在别的房间) 直接 offsetAllowed=false 禁掉拖动,
//         但偏移其实有用 (placeActorAtFurnitureAction → setActorPosition → layoutForActor 会把 dx/dy
//         加在真实摆位上) → 现在也允许拖; 并且先自动切到那件家具所在的房间, 拖动才有意义。
//   真因④ (预览大半在屏幕外, 拖都拖不动): 相机默认 centerOn(房间中心), 床在卧室最左边 (x=211)
//         → 预览 rect.x = -75, 手指落在屏幕外 → 拖不动、点完成也存不下。
//         修法: 新增 focusCharAdjustCamera() —— 对准【真实摆位】(不是被夹过的预览位置)。
//   配套: room-sandbox/room/room-character-store.js 里 overrideFrames 把双人图的 blob URL 也记进
//         pathMap (原来只记角色贴图的) → 场景能反查回「这张双人图是哪张」。
//   验收: 新探针 _reports/probe_duo_and_drag.mjs —— 22/22 全绿;
//         基线对照 (把 focusCharAdjustCamera 关掉) = 20/22 (拖动 + 保存两条红)。
//   ?v= bump: room-sandbox/room/main.js 里 RoomScene.js pose79→pose80;
//         room-sandbox/index.html 里 main.js pose83→pose84、room-character-store.js 0.2.4→0.2.5。
// v0.2.242.0 (2026-12-16): 修「弱模型让屋里的人换个房间 → API 调用失败 + 毫无动静」。
//   线索: 用户原话「进去不管是跟AI男娃说话还是宠物，让他们换个房间, 弱一点的模型就会出现这种报错,
//         然后毫无动静，但换好一点的模型又能动, 以前没这情况, 宠物不太可能一直用好模型」。
//   弹窗那一句是 "Attempted to assign to readonly property." —— 这是 Safari/iOS (JavaScriptCore) 的说法
//   (MDN: const 重新赋值 → V8 "Assignment to constant variable." / Firefox "invalid assignment to const" /
//    Safari "Attempted to assign to readonly property.") → 说明是【给 const 赋值】。
//   真因 (本地复现 + CDP 抓堆栈确认): modules/ai-response.js 的 applyEmbeddedRoomActions():
//       const execActions = [];        // 1729 行
//       execActions = keptActions;     // 1757 行  ← 给 const 赋值 → TypeError
//     → 异常顺着 parseAiResponse → triggerAiResponse 冒到最外层 catch
//     → 弹「API 调用失败」, 而且【炸在小屋指令执行之前】→ 屋里的人纹丝不动 (毫无动静)
//     → 只有【模型自己吐了 room_action】才会走到 1757 行 → 所以弱模型才炸, 强模型不炸。
//   改法:
//     ① execActions 改成 let, 并且用 filter 重新赋值 (不再给 const 赋值)
//     ② applyEmbeddedRoomActions 外面包一层安全壳 —— 小屋指令坏了不许拖垮整条 AI 回复
//     ③ 规则层 (「让他去哪」) 挪进 finally —— 上面哪一步炸了, 他照样走 (不依赖模型强弱)
//     ④ parseAiResponse 调用点加兜底 —— 解析失败退回纯文本, 至少让用户看见 AI 说的话
//   同一批还扫出【第二处】同类隐患: modules/ai-response.js 的 narratorInstruction
//     (const 声明后又被赋值) —— 开了「旁白模式」的用户每条消息都会炸 → 也改成 let。
//     (配套扫描器: _reports/scan_const_reassign.mjs —— 按作用域扫全仓「给 const 赋值」, 现在 0 处)
//   ?v= bump: index.html 里 modules/ai-response.js 0.0.81 → 0.0.82。
// v0.2.246.0 (2026-12-16): 悬浮球里加「谷歌直连轮询」开关 —— 不用来回跑设置页了。
//   用户原话: 「谷歌直连轮询时能用时不能用, 完了不能用又返回设置去关掉」
//   → 以前试不中就得跑去设置页翻「启用 Key 池」那个开关, 用完再回来。
//     现在悬浮球菜单里点一下就能开/关, 试完不用来回跑。
//
//   改法:
//     ① modules/gemini-key-pool.js: 新增 setEnabled(on) ——
//        存配置 + 作废池缓存 + 同步设置页那个 #gemini-pool-enabled 复选框 + 重画面板。
//        (光写 localStorage 不够: 设置页的复选框和「生效范围」那段文字要跟着变,
//         否则用户下次打开设置页看到的是老状态, 以为没生效。)
//     ② modules/floating-ball.js: 菜单加「谷歌直连轮询」一项, 文案跟着当前状态走
//        (开 → 「谷歌直连轮询 · 开」/ 关 → 「谷歌直连轮询 · 关」);
//        导出 setGeminiPoolEnabled / getGeminiPoolEnabled 给沙盒用。
//     ③ modules/companion-layer.js: 沙盒那份悬浮球也加同一项, 【就地】转发给宿主
//        (不退出影院/读书屋 —— 正在影院里试的时候最需要这个开关, 踢出去就白试了)。
//     ④ 三个沙盒宿主接住转发: cinema-room.js / reading-room.js / cove-walk-host.js。
//        ⚠️ 影院/读书屋必须作废主 API 配置缓存 (_mainApiCfg / _apiCfg) 再重推 ——
//           池开着时主槽位被强制改成【谷歌直连地址 + 池的模型】, 池关掉又变回
//           用户自己选的渠道; 不作废的话沙盒里还在用切之前的旧配置, 等于白切。
//   ⚠️ 不用刷新页面就生效: 主聊天每次发消息都现调 resolveApiSlotConfig('main')
//      → getSlotKeyOverride() → loadConfig() 现读 localStorage;
//      fetch 拦截器那边也是每次请求现 loadConfig()。
//      → 开关一变, 下一条消息立刻换渠道。
//   ?v= bump: floating-ball.js 0.0.43→0.0.44、gemini-key-pool.js 0.2.1→0.2.2、
//              companion-layer.js 0.2.0→0.2.1 (三个沙盒页一起)、
//              cinema-room.js 0.35.7→0.35.8、reading-room.js 0.1.12→0.1.13、
//              cove-walk-host.js 0.1.13→0.1.14。
//   ⚠️ CACHE_VERSION 必须 bump: 顶层 index.html 自己不带 ?v= 且 SW 对它 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
//   新增回归: tests/floating-ball-pool-toggle.test.cjs。
// v0.2.247.0 (2026-12-16): 悬浮球「谷歌直连轮询」开关 —— 收尾补一刀。
//   ① modules/companion-layer.js: buildBallDom() 建完菜单 DOM 立刻刷一次文案
//      (跟宿主 floating-ball.js 的 createFloatingBallDOM 对齐)。
//      少了这一步: 用户先在设置页把池打开 → 再进影院 → 菜单还显示「关」
//      → 用户以为没生效, 白点一下又把它关了。
//   ② 初始菜单文案从「谷歌直连轮询」改成「谷歌直连轮询 · 关」:
//      光有初始文案不够 —— DOM 建完会立刻被 refreshGeminiPoolLabel() 覆盖成真状态,
//      但万一 refresh 没跑到 (比如沙盒里 localStorage 读不到), 至少文案格式跟开启时一致,
//      不会出现「有的页面带状态有的不带」的样子。
//   ?v= 再 bump 一次 (① ② 改了这两个文件):
//      floating-ball.js 0.0.44→0.0.45、companion-layer.js 0.2.1→0.2.2 (三个沙盒页一起)。
//   ⚠️ CACHE_VERSION 必须 bump: 顶层 index.html 自己不带 ?v= 且 SW 对它 cache-first ——
//     不 bump 就一直发旧 index.html, 宿主那个新 ?v= 根本到不了手机。
// v0.2.248.0 (2026-12-16): 修「浴缸双人泡澡图那一格, 上传什么图都显示得乱七八糟」。
//   线索: 用户原话「之前为了好看, 给浴室浴缸那个双人共浴图弄了一个动图,
//         结果现在我其他用户和我别的PWA随便传什么图上去都显示得乱七八糟的」。
//   真因 (探针 _reports/probe_duo_sheet_upload.mjs 实测):
//     浴缸那条 duoAction 带 sprite {frameWidth:512, frameHeight:341, frameCount:9}
//     → 引擎用 load.spritesheet 播 9 帧
//     → 素材页上传这一格走【九宫格分支】: Store.fitToSheet(file, 3, 3, 512, 341)
//       = 把用户传的【普通图】切成 3x3 九块, 每块塞进一帧
//     → 播起来 = 用户那张图的九块碎片在闪 (实测 9 格平均色差 352, 正常该是 0)
//     → 所有用户、所有 PWA 都一样 (是代码逻辑, 不是某个人的数据)。
//   改法:
//     ① modules/room-character-store.js 新增 fitToSheetStatic():
//        整张图等比缩进【一格】再复制到所有格 → 静态图铺满 9 格 → 播起来是一张图。
//        还新增 unshardSheet(): 把被切开的九块按 srcW/srcH 反算拼回原图 (修老数据用)。
//     ② modules/room-character-ui.js 的 saveSlotFrame():
//        判源图是不是【同格数的多帧 sheet】(容差 2%) —— 是才切帧, 否则走静态图模式;
//        存的时候写 sheetMode 标记 ('frames' / 'static')。
//     ③ modules/room-character-ui.js 新增 repairSheetFrames():
//        修【已经存坏的老记录】(没有 sheetMode 标记 = 旧逻辑切碎的):
//        拼回原图 → 再按静态图铺一遍 → 写回库里。
//     ④ modules/room-host.js 的 openGardenRoom(): 先修再开小屋 ——
//        小屋一启动就把 IndexedDB 里的图读进角色包, 修晚了它会读到还没修的坏数据。
//   ?v= bump: index.html 里 room-character-store 0.1.7→0.1.8、room-character-ui 0.2.10→0.2.11、
//         room-host 0.4.6→0.4.7。
//   ⚠️ CACHE_VERSION 必须 bump: 这三个模块都在预缓存清单里 (URLS_TO_CACHE)。
// v0.2.249.0 (2026-12-16): 修「宠物从卧室/浴室/书房去另一间房 → 1 毫秒瞬移」+ 按房间图逐跳走。
//   线索: 用户原话「跟宠物说让它去哪间房, 它还是瞬移的, 一秒就不见了,
//         至少在用户眼前走两步嘛」 + 「卧室到书房让它先去客厅再去书房不就完了」
//   真因 (探针 _reports/probe_pet_travel_side_room.mjs 实测):
//     房间图是【客厅做枢纽】—— 客厅有 4 扇门直达各侧房;
//     侧房 (卧室/浴室/书房/花园) 只有【一扇回客厅】的门。
//     travelPet → walkPetToDoor(target) 只找【当前房间里 to === target 的直达门】:
//       · 客厅 → 任意房: 找得到 → 走到门口 (实测 6 秒, 位置变 66 次)
//       · 卧室 → 书房:   找不到 → return false → 1 毫秒瞬移 (walked:false / 1ms)
//   改法 (room-sandbox/room/RoomServiceClient.js):
//     ① travelPet 按房间图逐跳走 (新增 petRoomPath: 按 initial-state.doors 求最短路):
//        卧室 → 书房 = ['home', 'study'] —— 真的先到客厅, 再去书房。
//        每一跳: 猫就在用户正看的那间房 → 先走到那扇门; 然后 record.room = 这一跳的房间。
//     ② walkPetToDoor 找不到直达门时退一步走【回客厅那扇门】 (缓存缺失时的兜底)。
//     客厅出发仍然是直达门, 一跳不变。
//   ?v= bump: room/main.js 里 RoomServiceClient.js?v=store7→store9;
//         room-sandbox/index.html 里 main.js?v=pose88→pose90。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html 在预缓存清单里。
// v0.2.250.0 (2026-12-16): 花园小屋「换装系统」——
//   · 卧室衣柜点一下弹【衣柜弹窗】(room-sandbox/room/room-wardrobe.js, 新增): 按角色分区 (我/AI/宠物),
//     卡面 = 正面站立预览图; 点卡片立刻原地换装; 可新建/改名/删除装扮; 粉黄奇迹暖暖风 (纯 CSS 花纹)。
//   · 装扮 = 一整套图; 没传图的格子【每格独立回落】到原装同名那张 (RoomScene 贴图 key 解析成原装的 key)。
//   · 素材页「我的人物」角色页签下面加【装扮切换条】, 每套装扮分开上传; 衣柜「管理素材 →」跳过去预选。
//   · 装扮表存 RoomCharacterDB/meta (id='outfits'); 装扮格的帧存专属路径 outfit-slot/<role>/<outfit>/<原装路径>。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html / room-wardrobe.js / RoomScene.js /
//     room-character-store.js (沙盒+宿主) / modules/room-character-*.js / room-host.js /
//     bedroom/initial-state.json 都在预缓存清单里。
//   ?v= bump: index.html 里 room-character.css 0.1.3→0.1.4、room-character-spec 0.1.6→0.1.7、
//     room-character-store 0.1.8→0.1.9、room-character-ui 0.2.11→0.2.12、room-host 0.4.7→0.4.8;
//     room-sandbox/index.html 里 room-character-store 0.2.6→0.2.7、新增 room-wardrobe.js 0.1.0、main.js pose90→pose91;
//     main.js 里 RoomScene pose82→pose83; RoomScene 里 initial-state.json v=20→v=21。
// v0.2.251.0 (2026-12-17): 花园小屋「家具点击热区收窄」——
//   症状: 用户报「卧室的地毯/床点击范围太大, 前后左右点哪里都弹坐下/休息/睡觉,
//          小人想在屋里走动一下都没有下脚的点」。
//   根因: 家具 sprite 的命中区是【整个矩形】。地毯那张图 571x371 全是可点的
//         (它连 solid 都没有 -> furniturePointIsSolid 直接 return true),
//         床那张图 536x468 而 footprint 只有底下 416x128 一条,
//         床头/床垫整片都在 footprint 之外 -> 同样被当成实心。
//   改法: 新增家具可选字段 hitRect (交互层贴图的像素矩形, 左上角原点),
//         RoomScene.furnitureHitRectWorld() 换算成世界矩形,
//         furniturePointIsInteractive() 用它【替代】solid 判据 (solid 是碰撞, 不动)。
//         床只留床头(含枕头)那一块, 地毯只留中间花徽章那一块; 没写 hitRect 的家具行为不变。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html / RoomScene.js /
//     bedroom/initial-state.json 都在预缓存清单里。
//   ?v= bump: room-sandbox/index.html 里 main.js pose91→pose92;
//     main.js 里 RoomScene pose83→pose84; RoomScene 里 initial-state.json v=21→v=22。
// v0.2.252.0 (2026-12-17): 聊天文件互传 —— 移植自 wq70/111 (EPhone) 的「聊天和群聊」文件功能。
//   新增: modules/chat-file-formats.js (Word/Excel/ZIP/网页 读写) +
//         modules/chat-file-messages.js (收发/预览/下载 + 给模型的文件资料) +
//         css/chat-file-messages.css (文件卡片 + 预览弹窗)。
//   改动: index.html (发送文件按钮 + 文件选择框 + 聊天详情里的「文件互传」开关)、
//         modules/chat-interface.js (渲染文件卡片 + 输入栏按钮跟着开关走)、
//         modules/ai-response.js (4 条 AI 路径注入文件提示词/附件资料 + send_file/edit_file 动作)、
//         modules/ai-group.js (后台独立行动也能收发文件)、
//         modules/init-event-bindingsA.js (开关的读取与保存)、
//         modules/misc-features.js (按钮顺序清单里登记 send-file-btn)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己在预缓存清单里且走 cache-first,
//     不 bump 的话 SW 一直吐旧 index.html -> 新加的 script/link 标签根本不生效。
//   ?v= bump: modules/chat-interface.js 0.0.42→0.0.43、modules/ai-response.js 0.0.82→0.0.83、
//     modules/init-event-bindingsA.js 0.0.62→0.0.63、modules/misc-features.js 0.0.47→0.0.48。
//   (2026-12-17 推送前补: modules/ai-group.js 也改了 后台独立行动收发文件 -> ?v= 0.0.54→0.0.55)
// v0.2.253.0 (2026-12-17): 聊天垫图生图 —— 拿用户发的那张图当参考图去生图。
//   新增: modules/chat-image-reference.js (找最近那张用户图 + 转 Blob + 调 /images/edits + 给模型的能力说明)。
//     走的是宠物每天垫图生新衣服同一条路 (POST {baseUrl}/images/edits, multipart, image[]),
//     但不裁方、不透明底 —— 聊天垫图要保留用户自己照片的构图。
//   改动: index.html (引入新模块)、
//     modules/ai-response.js (能力说明追加到 systemPrompt + reference_image 动作 +
//       openaiimag 动作支持 use_reference; 用户最后一条消息就是图片时自动垫图)、
//     modules/chat-interface.js (垫图生成的图加「基于你发的那张图改的」角标)、
//     css/image-nai.css (角标样式)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己在预缓存清单里且走 cache-first,
//     不 bump 的话 SW 一直吐旧 index.html -> 新加的 script/link 标签根本不生效。
//   ?v= bump: modules/chat-interface.js 0.0.43→0.0.44、modules/ai-response.js 0.0.83→0.0.84、
//     css/image-nai.css 0.0.36→0.0.37。
// v0.2.254.0 (2026-12-17): 花园小屋「隔空喊话也能动」——
//   症状: 用户报「我在客厅喊他从浴室出来, 他能看见我的话, 回的话只能出现在主聊天框,
//          也不能从浴室出来」; 「不同房间看不见话就算了, 但我想让我在客厅喊他从浴室出来,
//          他能自己从浴室出来」。
//   诊断 (探针 _reports/probe_shout_room.mjs 实测, 不是猜):
//     ① AI 自己写的 room_action 【确实】作用到小屋了 (用户说「嗨」不是命令,
//        只有 AI 写了 enter home, 男娃照样从浴室出来了) —— 「他写的话没作用在小屋」不成立。
//     ② 规则层也认得「出来」「快出来」「过来」-> 男娃都能从浴室出来。
//     ③ 【唯一的真 bug】: 「从浴室出来」被解析成 { roomId:'bathroom' } (=「去卫生间」)
//        -> 他本来就在浴室 -> 原地不动 -> 用户看到的现象就是「他不能从浴室出来」。
//        根因: 规则层是「先抓房名, 再看动词」—— 房名是【他现在待的地方】(来源),
//        却被当成了【要去的地方】(目的地)。
//   改法 (modules/room-host.js):
//     · recognizeCompanionCommand: 加【出口】语义 (出来/出去/离开/走出) ——
//       带【从/在/离开/走出】前缀的房 = 来源, 出口词【后面】的房 = 目的地;
//       「从X出来」-> 出来找我 (用户所在那间房), 「从X出来到Y」-> 去 Y,
//       「出来」「出去」(没点名房间) 仍回客厅, 「去X/回X/到X」仍去那间房。
//     · parseCompanionCommand: 不知道用户在哪间房时, 「出来找我」兜底回客厅 (别整条丢掉)。
//   ⚠️ CACHE_VERSION 必须 bump: modules/room-host.js 在预缓存清单里。
//   ?v= bump: index.html 里 room-host.js 0.4.8->0.4.9 (下一批 v0.2.255.0 又接着到 0.4.10)。
// v0.2.255.0 (2026-12-17): 花园小屋「你不在屋里时, 不再报你的坐标」——
//   症状: 用户问「我离开小屋回主聊天框以后, 他知道我不在家了吗」
//         +「那个跑后台的副API 还有我的小人的位置吗」。
//   实测 (_reports/probe_owner_away.mjs, 抓的是主API / 后台副API 真实收到的请求体):
//     ① 主 API 的 system prompt 里仍有「「用户」现在在**客厅**, 格子 (x=32, y=70)」,
//        整份 prompt 搜「不在家 / 不在屋里 / 没进屋」全 false -> 他以为你人还站在客厅。
//     ② 后台副API 的提示词里【同时】有「用户这会儿不在家, 屋里就你一个」
//        和「「用户」现在在**客厅**, 格子 (x=32, y=70)」-> 自相矛盾。
//   根因: 退出小屋 = iframe 隐藏【不销毁】, 沙盒照跑, 你的小人停在原地;
//         buildSceneContext() 只看沙盒坐标, 不看 visible -> 坐标永远是退出前那一格。
//   改法 (全在 modules/, 不碰沙盒):
//     · room-host.js buildSceneContext(): 加 userPresent 参数; 用户不在小屋里时
//       改成「这会儿不在屋里（在 330 的聊天框里跟你说话）」, 不给坐标。
//     · room-pet-proactive.js petRoomContext(): 同样处理 (猫的自主巡视)。
//   ?v= bump: index.html 里 room-host.js 0.4.9->0.4.10, room-pet-proactive.js 0.2.6->0.2.7。
//   ⚠️ CACHE_VERSION 必须 bump: 这两个模块都在预缓存清单里。
// v0.2.256.0 (2026-12-17): 花园小屋「刷新后动作/状态被重置」——
//   症状: 用户报「离开小屋或者上传了图片之后小屋会刷新一次, 刷新之后大家的动作和状态就变了,
//          比如明明之前是睡床上的, 刷新进来这个状态就打断了, 人就呆站着了」。
//   根因 (探针 _reports/probe_reload_state.mjs 实测):
//     · room-sandbox/room/RoomServiceClient.js 的 captureSceneState():
//       【位置】那层有 `if (roomId && this.capturing)` 保护 (防止「场景刚建好时的种子位置」
//       覆盖本地记着的「上次站的位置」), 但【动作 + 正坐在哪件家具上】那层漏了同一个保护
//       → 页面刚起来那一次 publishState (idle) 把本地记着的「正在睡觉 / 坐着」覆盖掉
//       → 之后 connect() 拿 authority 快照时已经没有「坐哪件家具」可还原 → 人就呆站着。
//   改法: 把动作/家具那一段也放进 `if (this.capturing)` 里 (跟位置同一个保护)。
//          巡视 AI 下命令改状态走正常路径 → 行为不变。
//   ?v= bump: room-sandbox/room/main.js 里 RoomServiceClient.js store9->store10;
//             room-sandbox/index.html 里 main.js pose92->pose93。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/ 在预缓存清单里 (cache-first, 不 bump 就发旧的)。
// v0.2.257.0 (2026-12-18): 「发送文件」按钮改成快捷功能面板里的常驻入口 ——
//   用户原话: 「我怎么没见着所谓的回形针按钮在哪? 我聊天框有美化, 你不要搞什么多余的按钮,
//              发文件的按钮就加入聊天框下面那些快捷键面板里」。
//   根因: ① 按钮写的是 hidden —— 要开了「文件互传」开关才出现, 用户根本找不到入口;
//        ② 没登记进 modules/init-features.js 的快捷功能中文名表 → 在面板里是个没名字的图标块,
//            跟旁边「图片」「表情」那排格格不入 (用户说"不要搞多余的按钮"就是嫌这个)。
//   改法: ① 按钮不再 hidden, 固定待在 #chat-input-actions-top
//          (就是「主聊天框下面的快捷功能」那一排 —— 用户 2026-12-09 加旅行社/花园小屋用的同一个位置);
//        ② modules/init-features.js 的 LABELS 加 'send-file-btn': '文件', 图标下面显示中文名;
//        ③ 「文件互传」开关改成【发第一个文件时自动打开】—— 不然文件发出去了角色却看不见, 等于白发;
//           开关本身还在「聊天详情」里, 想关随时关 (它管角色能不能收发文件, 不管入口在不在)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己在预缓存清单里且走 cache-first。
//   ?v= bump: modules/chat-file-messages.js 0.0.1→0.0.2、modules/init-features.js 0.0.49→0.0.50。

// v0.2.258.0 (2026-12-18): 花园小屋的状态进备份 ——
//   · 新增 modules/room-backup.js: 打包/还原小屋那几份数据
//     (localStorage 的 room-mcp-kit* 位置/摆位/槽位 + RoomCharacterDB 的 meta 表:
//      三个名字 / 装扮表 / 在屋里调好的大小位置)。
//   · 人物贴图【不带】(用户 2026-12-18 拍板:「备份先做不带图的」):
//     贴图是二进制, 进 JSON 要转 base64 → 体积胀 4/3。项目里已有先例 ——
//     影院「影片本体」不进备份 (backup-import-export.js:304-306 的原话:
//     一部 24MB 的片子进 JSON 就是 32MB, 手机上导出会把内存打爆)。
//   · 贴图没带不会炸: 沙盒 cloneOutfitFrames() 认不到记录就自动回落用【原装那张】,
//     装扮表还在 (名字还在), 想用再上传一次即可。
//   · ⚠️ 还原是【合并】不是清空: 故意没把 room-mcp-kit 加进 EXTRA_LOCALSTORAGE_PREFIXES ——
//     那个数组导入时会【无条件先清】再恢复, 加进去的话导入任何一份旧备份都会把小屋状态清空。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己在预缓存清单里且走 cache-first。
//   ?v= bump: modules/backup-import-export.js 0.0.40→0.0.41;
//     新增 modules/room-backup.js 0.0.1 (新文件不进 URLS_TO_CACHE, 走网络)。

// ============================================================
// 2026-12-18: 花园小屋二期 · 独立库存库 GardenDB (S1 第一步)
// ============================================================
//
// 这次加了什么:
//   · modules/garden-catalog.js  品种库【单一真相源】
//     12 个作物(蔬菜/水果/花卉) + 6 种鱼 + 10 种厨房常备 + 13 道初始菜谱 + 6 种花束。
//     库存表/菜谱表/插花/AI 提示词全都引用同一批 itemKey ——
//     【为什么必须是单一真相源】: 之前差点在 room-sandbox 里另存一份 garden-crops.json,
//     两份数据必然不同步 (沙盒那份改了宿主那份没改 = 生长时间和库存对不上)。
//     现在改成: 沙盒要的子集由宿主通过 embed 桥下发, 不落第二份文件。
//   · modules/garden-store.js    独立 Dexie 库 GardenDB
//     5 张表: inventory(库存) / crops(地块上的作物) / recipes(菜谱)
//            / fishLog(钓鱼记录) / arrangements(插花成品)
//     ⚠️ 主库 GeminiChatDB 冻结在 v72 —— 当年 v73 加表直接全站白屏。
//        二期数据一律进独立库, 跟 PetNestDB / ReadingCoversDB 一个套路。
//     ⚠️ 表【一次声明齐】, 不做运行时补表 (cinema-sandbox 那次教训:
//        靠 ensure*Table() 现场补建 → 里面有一句 db.close() → Dexie 的 close 默认
//        disableAutoOpen:true → iOS Safari 息屏后整页存不进去)。
//     ⚠️ 失败时把 dbPromise 置 null 让下次能重试 (room-character-store 缺这一步,
//        一旦 open 被拒, 失败结果被永久缓存, 之后所有读写永远失败)。
//   · modules/garden-backup.js   二期数据进备份
//     主库备份只扫 GeminiChatDB 的表, 扫不到独立库 → 得单独带 (跟宠物屋/小屋同一套路)。
//     还原语义 = 【合并】(只覆盖备份里有的, 备份里没有的一个都不动), 跟小屋一致。
//     ⚠️ GardenDB 绝对不能加进 EXTRA_LOCALSTORAGE_PREFIXES:
//        那个数组只管 localStorage, 而且导入时无条件先清 —— 加进去会清空二期库存。
//   · modules/backup-import-export.js 加了 14 处接线:
//     四条导出路径 (v1 / v3 blob / 流式 / ZIP 分片) + 三条导入路径
//     (流式全量 / 旧版全量 / 选择性合并) + 两处预览计数。
//     ⚠️ ZIP 分片那条是 UI 上标「推荐」的路径 —— 漏了就等于二期数据在这条路上直接丢。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 自己在预缓存清单里且走 cache-first。
//   ?v= bump: modules/backup-import-export.js 0.0.41→0.0.42;
//     新增 garden-catalog.js / garden-store.js / garden-backup.js 各 0.0.1
//     (三个新文件都不进 URLS_TO_CACHE, 走网络)。
// v0.2.260.0 (2026-12-18): 客厅加【冰箱】+ 屋里弹「库存清单」面板 (S1 第二步)
//   · room-sandbox/room/data/rooms/home/initial-state.json —— 加家具 home-fridge-1
//     (贴墙摆 600,736 / scale 0.45 / openPanel:"fridge" / hitRect 整张贴图 / solid 10x14)。
//   · room-sandbox/room/assets/room-v2/config/furniture-manifest.json —— 加 v2-fridge-back。
//   · room-sandbox/room/scenes/RoomScene.js —— FURNITURE_NAMES 加 fridge:"冰箱";
//     initial-state.json ?v=22→23。
//   · room-sandbox/room/room-fridge.js (新) —— 冰箱面板: 库存清单 + 现在能做的菜。
//     样式照衣柜弹窗 (room-wardrobe.js) 那一套粉黄风, 冰箱点缀薄荷绿。
//   · room-sandbox/index.html —— 挂 room-fridge.js?v=0.1.0。
//   · room-sandbox/room/main.js —— furniture-manifest.json ?v=furniture12→furniture13。
//   · 冰箱贴图 back.png 裁掉了透明边 (1024x1536 → 495x1073), 跟屋里其他家具一样。
//   · modules/backup-import-export.js —— ZIP 分片导出补上 room.json (小屋摆位/装扮表,
//     上一轮漏了); 并且 handleSmartImport 现在认得 localStorage.json / petNest.json /
//     room.json / garden.json 这几个「单独一节的文件」—— 以前选它们导入直接报
//     「文件格式无法识别」, 等于这几节导出了也还原不回来。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js' / './room-sandbox/room/room-fridge.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: modules/backup-import-export.js 0.0.42→0.0.43;
//     room-sandbox/index.html 里 room-fridge.js 新增 0.1.0;
//     room-sandbox/room/main.js 里 furniture-manifest.json furniture12→furniture13;
//     RoomScene.js 里 initial-state.json v=22→23。

// v0.2.261.0 (2026-12-18): 冰箱挪进厨房缺口 + 生长节奏按 QQ 农场重做
//   · room-sandbox/room/data/rooms/home/initial-state.json —— home-fridge-1 重摆:
//     position (600,736) → (113,1600); scale 0.45 → 0.43;
//     footprint (31,36,14,10) → (0,90,13,10); solid 跟着改成 13 列 x 10 行。
//     位置是量出来的, 不是目测: 吧台占 x[43,379] y[692,1388], 厨房橱柜占 x[158,1022]
//     y[1168,1600], 两边交接的缺口 = x[43,158] y[1388,1600]。
//     0.43 的显示高是 461, 比橱柜的 432 高 6.7% —— 就是用户要的「略高一丢丢」,
//     顶边 y=1139 比橱柜顶边 1168 高一点, 但离相机上沿 (worldTop=235) 远得很,
//     不会再出现「顶到天花板」。也不再压书房/卧室那两扇门 (门的 hotspot 都在 y<=630)。
//   · room-sandbox/room/scenes/RoomScene.js —— initial-state.json ?v=23 → ?v=24。
//   · modules/garden-catalog.js v0.0.1 → v0.0.2 —— 生长节奏重做 (用户:
//     「你这两小时就熟了, 一天不得收多少菜? 你去看看 QQ 农场是怎么个长法」):
//     ① 阶段 3 段 → 5 段: 发芽 → 小叶 → 大叶 → 开花 → 结果;
//     ② 时间量级 2~12 小时 → 10~61 小时 (对齐 QQ 农场真实数据:
//        白萝卜10 胡萝卜13 玉米14 番茄17 辣椒20 南瓜22 草莓24
//        小雏菊17 粉玫瑰28 摇钱树37 郁金香52 薰衣草61);
//     ③ 浇水从「剩余 ×0.7」改成「每阶段限浇一次, 每次该阶段剩余 ×0.9」;
//     ④ 重复收获轮 = 初熟 × 0.44 (QQ 农场「再熟时间」实测 0.42~0.46)。
//     ⚠️ garden-catalog.js 不在预缓存清单里 (走 network-first), 改 ?v= 就够。
//   · index.html —— garden-catalog.js ?v=0.0.1 → ?v=0.0.2。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: room-sandbox/room/main.js 里 RoomScene.js pose84→pose85;
//     room-sandbox/index.html 里 main.js pose93→pose94;
//     RoomScene.js 里 initial-state.json v=23→v=24;
//     index.html 里 garden-catalog.js 0.0.1→0.0.2。

// v0.2.262.0 (2026-12-19): 冰箱换「完全正面」新贴图 (用户: 「还是个斜放的,
//   你能不能画个完全正面的小冰箱? 我怎么看着这冰箱比橱柜高多了呢?」)
//   · room-sandbox/room/assets/room-v2/game/furniture/fridge/back.png —— 换图:
//     旧图 495x1073 是 3/4 侧视 (画了右侧板 + 顶面), 显示高 432、顶边 y=1168,
//     比厨房台面后沿 (y=1282) 还高 143px —— 这就是用户说的「比橱柜高多了」。
//     新图 1815x3122 是纯正面平视立面 (奶白机身 + 粉门芯 + 金描边/金把手 + 两只小脚),
//     按「顶边与台面齐平」配: 显示高 318 → scale 0.10186, 显示宽 185, 顶边 y=1282。
//   · room-sandbox/room/data/rooms/home/initial-state.json —— home-fridge-1:
//     position (113,1600) -> (93,1600); scale 0.4026 -> 0.10186;
//     hitRect {0,0,495,1073} -> {0,0,1815,3122};
//     footprint (1,90,13,10) -> (0,92,10,8); solid 跟着改成 10 列 x 8 行。
//   · room-sandbox/room/assets/room-v2/config/furniture-manifest.json ——
//     冰箱贴图路径加 ?v=fridge2 (贴图本身走 cache-first, 不加 ?v= 手机上换不掉)。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: room-sandbox/room/main.js 里 RoomScene.js pose85->pose86;
//     furniture-manifest.json furniture13->furniture14;
//     RoomScene.js 里 initial-state.json v=24->v=25;
//     room-sandbox/index.html 里 main.js pose94->pose95。

// v0.2.263.0 (2026-12-19): 冰箱重画成【双门】款 (用户: 「你这看着不像冰箱啊,
//   像张卡牌，能不能重新画张冰箱图啊，小是小还是要有两层嘛」)
//   · 上一版问题: 单门 + 粉色门板 + 金色描边 + 扁平无体积感 -> 视觉上就是一张扑克牌。
//   · room-sandbox/room/assets/room-v2/game/furniture/fridge/back.png —— 换图:
//     纯正面平视, 双门 (上冷冻短门 ~30% / 下冷藏长门 ~70%, 中间有明显横向分缝),
//     每扇门一个竖把手 (哑光浅灰金属), 机身哑光奶白 (不用粉门板/不描金边),
//     靠左亮右暗的明暗 + 顶盖高光做出金属箱体体积感, 底部两只方脚。
//     裁透明边后 2193x4835 -> 压到 726x1600 (显示 318px 的 5 倍), 1.0 MB。
//   · room-sandbox/room/data/rooms/home/initial-state.json —— home-fridge-1:
//     scale 0.10186 -> 0.19875 (显示高仍是 318, 顶边 y=1282 跟台面齐平);
//     hitRect {0,0,1815,3122} -> {0,0,726,1600};
//     position (93,1600) -> (72,1600); footprint (0,92,10,8) -> (0,92,9,8);
//     solid 跟着改成 9 列 x 8 行。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose86->pose87; furniture-manifest furniture14->furniture15;
//     RoomScene.js 里 initial-state.json v=25->v=26;
//     room-sandbox/index.html 里 main.js pose95->pose96。

// v0.2.264.0 (2026-12-19): 冰箱改回【粉金双门 + 矮胖】(用户: 「大家都是粉金色家具,
//   我只是让你改双门，没让你画成白色，还是弄成粉金色，而且高了，整矮胖一点，
//   和橱柜差不多高就行」)
//   · 上一版 (v0.2.263.0) 把配色画成白色 + 比例 1:2.2 瘦高条, 两处都改错了 ——
//     用户要的只是【加双门】, 配色一直是要保留粉金的。
//   · room-sandbox/room/assets/room-v2/game/furniture/fridge/back.png —— 换图:
//     奶白柜体 + 粉色门板 + 金色包边 + 金色竖把手 (跟厨房橱柜同一套粉金);
//     双门 (上冷冻短门 ~30% / 下冷藏长门 ~70%, 中间有明显横向分缝);
//     宽高比 0.664 (1:1.5) —— 比上一版 0.454 明显矮胖;
//     裁透明边后 2471x3724 -> 压到 929x1400 (显示 318px 的 4.4 倍), 1.4 MB。
//   · room-sandbox/room/data/rooms/home/initial-state.json —— home-fridge-1:
//     scale 0.19875 -> 0.22714 (显示高仍是 318, 顶边 y=1282 跟台面齐平);
//     hitRect {0,0,726,1600} -> {0,0,929,1400};
//     position (72,1600) -> (105,1600); footprint (0,92,9,8) -> (0,92,13,8);
//     solid 跟着改成 13 列 x 8 行。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose87->pose88; furniture-manifest furniture15->furniture16;
//     RoomScene.js 里 initial-state.json v=26->v=27;
//     room-sandbox/index.html 里 main.js pose96->pose97。

// v0.2.265.0 (2026-12-19): 冰箱换成【用户自己画的】那一张
//   (用户: 「哎呀我遭不住你那个冰箱了，我自己画了一个 …冰箱.png，
//     你把这个缩小给我放屋里，记住跟橱柜一样高」)
//   · 素材: room-mcp-kit/local-assets/房屋素材/冰箱.png (用户手绘, 1086x1448 已带透明底)
//     -> 裁透明边 1054x1423 -> 压到 966x1300 (显示 306px 的 4.25 倍), 写进
//     room-sandbox/room/assets/room-v2/game/furniture/fridge/back.png
//   · 「跟橱柜一样高」的口径: 橱柜贴图 720x360 scale 1.2, 台面顶沿在贴图 y=105
//     -> 世界 y = 1600-(360-105)*1.2 = 1294; 冰箱显示高 = 1600-1294 = 306
//     -> scale = 306/1300 = 0.23538, 显示宽 966*0.23538 = 227
//   · room-sandbox/room/data/rooms/home/initial-state.json —— home-fridge-1:
//     scale 0.22714 -> 0.23538; hitRect -> {0,0,966,1300};
//     position -> (114,1600); footprint -> (0,92,14,8); solid 14 列 x 8 行。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose88->pose89; furniture-manifest furniture16->furniture17;
//     RoomScene.js 里 initial-state.json v=27->v=28;
//     room-sandbox/index.html 里 main.js pose97->pose98。

// v0.2.267.0 (2026-12-19): 记录用户摆好的 4 件家具位置 + 冰箱贴图裁掉透明边
//   (用户: 「好，我又调了一下，以现在的摆放为准，另外冰箱的点击热点范围不要大了，
//     不要超过冰箱贴图」)
//   · room-sandbox/room/data/rooms/home/initial-state.json —— 4 件家具的 position /
//     footprint / default_position / default_footprint 全部按用户建造模式里的摆位写回,
//     footprint 用 RoomScene.layoutFromDefinition 的同一套算法推:
//       footprint = 旧footprint + round((新position - 旧position) / 16)
//     · home-fridge-1          (875,1589)  fp(49,91,11,8)
//     · home-kitchen-cabinet-1 (405,1610)  fp(-2,74,54,27)
//     · home-coffee-bar-1      (164,1495)  fp(0,50,21,44)
//     · home-stool-1           (382,1293)  未动
//   · room-sandbox/room/assets/room-v2/game/furniture/fridge/back.png —— 裁掉四周透明空白:
//     上一版 bbox 用 alpha>0 求, 被极淡杂边拉满到 963x1300, 冰箱本体只占中间
//     552x1017 (左右各 23% 全透明) -> 实际显示高只有 268, 比台面 (306) 还矮,
//     这就是用户一直觉得「小」的真正原因。改用 alpha>40 的 bbox 裁成 552x1043,
//     scale 0.26385 -> 0.32886, 显示高恢复 343 (比台面高 37), 显示宽 182。
//   · 冰箱 hitRect 跟着改成 {0,0,552,1043} —— 裁切后整张贴图就是冰箱本体,
//     点击热区不会再超出可见冰箱 (用户明确要求)。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose90->pose91; furniture-manifest furniture18->furniture19;
//     RoomScene.js 里 initial-state.json v=29->v=30;
//     room-sandbox/index.html 里 main.js pose99->pose100。

// v0.2.268.0 (2026-12-19): 冰箱摆位再更新 (用户: 「那你这样修了以后，我又挪了一下
//   冰箱的位置，你再重新记一下」)
//   · room-sandbox/room/data/rooms/home/initial-state.json —— 只改 home-fridge-1:
//     position (875,1589) -> (909,1568);
//     footprint (49,91,11,8) -> (51,90,11,8)
//     (算法同 RoomScene.layoutFromDefinition: 旧fp + round((新pos-旧pos)/16))
//     其他家具一个字没动。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose91->pose92;
//     RoomScene.js 里 initial-state.json v=30->v=31;
//     room-sandbox/index.html 里 main.js pose100->pose101。

// v0.2.269.0 (2026-12-19): 橱柜 / 吧台 / 吧凳 的摆位写进种子
//   (用户: 「把橱柜、吧台、吧凳你刚摆的新位置也一起记进种子」)
//   · room-sandbox/room/data/rooms/home/initial-state.json —— 3 件家具 position /
//     footprint / default_position / default_footprint 按用户建造模式里的摆位写回:
//     · home-kitchen-cabinet-1 (405,1610) -> (421,1613)  fp(-2,74,54,27) -> (-1,74,54,27)
//     · home-coffee-bar-1      (164,1495) -> (166,1440)  fp(0,50,21,44)  -> (0,47,21,44)
//     · home-stool-1           (382,1293) -> (368,1356)  fp(15,52,17,29) -> (14,56,17,29)
//     footprint 用 RoomScene.layoutFromDefinition 的同一套算法推, 并校验占地区间
//     中心跟 position 对齐 (差半格以内)。
//     ⚠️ 冰箱 home-fridge-1 这次一个字没动。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' / './room-sandbox/room/main.js'
//     / './room-sandbox/room/scenes/RoomScene.js'
//     / './room-sandbox/room/data/rooms/home/initial-state.json' 都在预缓存清单里。
//   ?v= bump: main.js 里 RoomScene.js pose92->pose93;
//     RoomScene.js 里 initial-state.json v=31->v=32;
//     room-sandbox/index.html 里 main.js pose101->pose102。

// v0.2.270.0 (2026-12-19): 花卉品种扩充 —— 月季拆成 5 个真实品种 + 新增绣球
//   (用户: 「粉龙和卡罗拉，自由精神不要，改成红色龙沙，蓝色阴雨换成蓝色风暴，艾帕索」)
//   · modules/garden-catalog.js v0.0.2 -> v0.0.3 —— 花卉 5 种 -> 10 种:
//     · flower_rose          卡罗拉      24h regrow2 yield2 正红丝绒, 多头切花
//     · flower_rose_pink     粉龙        30h regrow2 yield2 粉色龙沙宝石, 花墙顶流
//     · flower_rose_crimson  红龙        34h regrow3 yield2 红色龙沙宝石, 多季重复开
//     · flower_rose_blue     蓝色风暴    40h regrow3 yield2 青紫转粉紫, 抗病最强
//     · flower_rose_elpaso   艾帕索      46h regrow3 yield2 橙黄渐变粉, 波浪边大花微月
//     · flower_hydrangea     无尽夏      42h regrow3 yield2 绣球, 粉蓝随酸碱变色 (新增类别)
//     原「玫瑰」key 保留为 flower_rose (现在叫卡罗拉), 已有存档不会废。
//     时间轴重排: 雏菊17 卡罗拉24 粉龙30 红龙34 向日葵37 蓝风暴40 无尽夏42 艾帕索46 郁金香52 薰衣草61
//   · 花束 6 -> 11 个: 新增 粉龙/红龙/蓝风暴/艾帕索/无尽夏 五种花束,
//     原「玫瑰花束」改名「卡罗拉花束」(配方 2 卡罗拉 + 2 雏菊)。
//   ⚠️ CACHE_VERSION 必须 bump: './index.html' 在预缓存清单里 (catalog 走 network-first, 但 index 是 cache-first)。
//   ?v= bump: index.html 里 garden-catalog.js 0.0.2->0.0.3。

// v0.2.271.0 (2026-12-19): 花卉品种定稿 —— 按用户点名的 6 个月季重做
//   (用户: 「粉龙，卡罗拉，自由精神都不要，要黄金庆典，朱丽叶，真宙，蓝色风暴，果汁阳台，艾帕索」)
//   · modules/garden-catalog.js v0.0.3 -> v0.0.4 —— 上一版加错了品种，这一版删掉重加:
//     ❌ 删: flower_rose (卡罗拉) / flower_rose_pink (粉龙) / flower_rose_crimson (红龙)
//     ✅ 最终 6 个月季:
//       · flower_rose_gold    黄金庆典   22h regrow3 yield2 金黄大花, 没药+柠檬浓香, 耐寒
//       · flower_rose_juliet  朱丽叶     27h regrow2 yield1 杏色杯状, 90+ 瓣, 婚礼手捧花首选
//       · flower_rose_masora  真宙       31h regrow3 yield2 杏粉荔枝香, 耐热抗病
//       · flower_rose_juicy   果汁阳台   38h regrow3 yield3 橙黄渐粉, 微月, 一盆开爆
//       · flower_rose_blue    蓝色风暴   42h regrow3 yield2 青紫转粉紫, 蓝系最抗病
//       · flower_rose_elpaso  艾帕索     50h regrow3 yield2 橙黄渐变粉, 波浪边大花微月
//     ✅ 绣球: flower_hydrangea 无尽夏 46h regrow3 yield2 粉蓝随酸碱变色
//     ✅ 保留: 雏菊 17 / 向日葵 35 / 郁金香 54 / 薰衣草 61
//     时间轴 11 种花: 雏菊17 黄金庆典22 朱丽叶27 真宙31 向日葵35 果汁阳台38 蓝风暴42
//       无尽夏46 艾帕索50 郁金香54 薰衣草61
//   · 花束 11 -> 12 个: 删 卡罗拉/粉龙/红龙 三束, 加 黄金庆典/朱丽叶/真宙/果汁阳台 四束。
//   ⚠️ CACHE_VERSION 必须 bump: './index.html' 在预缓存清单里。
//   ?v= bump: index.html 里 garden-catalog.js 0.0.3->0.0.4。

// v0.2.272.0 (2026-12-19): 红龙加回 (用户: 「红龙也要」)
//   · modules/garden-catalog.js v0.0.4 -> v0.0.5 —— 最终 12 种花:
//     · 月季 7 个: 黄金庆典21 / 朱丽叶25 / 真宙29 / 红龙32 / 果汁阳台38 / 蓝色风暴42 / 艾帕索50
//     · 绣球: 无尽夏 46h
//     · 其他: 雏菊17 / 向日葵35 / 郁金香54 / 薰衣草61
//     花束 13 个 (加「红龙束」)。
//   ⚠️ CACHE_VERSION 必须 bump: './index.html' 在预缓存清单里。
//   ?v= bump: index.html 里 garden-catalog.js 0.0.4->0.0.5。

// v0.2.273.0 (2026-12-19): 删掉辣椒 (用户: 「我感觉辣椒没啥用吧？干脆辣椒不要」)
//   · modules/garden-catalog.js v0.0.5 -> v0.0.6 ——
//     ❌ 删作物 veg_chili (辣椒 20h)
//     ❌ 删菜谱 dish_chili_sauce (辣椒酱) —— 食材依赖 veg_chili, 留着就是幽灵菜谱
//     蔬菜从 6 种 -> 5 种: 生菜10 胡萝卜13 玉米14 番茄17 南瓜22
//     菜谱 13 -> 12 道
//   ⚠️ CACHE_VERSION 必须 bump: './index.html' 在预缓存清单里。
//   ?v= bump: index.html 里 garden-catalog.js 0.0.5->0.0.6。

// v0.2.274.0 (2026-12-19): S2a 第一步 —— 花园加「菜畦」家具 (先只摆出来看位置)
//   · room-sandbox/room/assets/room-v2/game/furniture/veg-plot/back.png (新建)
//     用户画的「未翻土种植箱」, 压到 1618x768, 显示宽 192 (12 格) x 91。
//   · room-sandbox/room/data/rooms/garden/initial-state.json —— 加 garden-veg-plot-1
//     位置 (1000,1450) 下方草地; blocking:false (菜畦不挡路); hitRect 盖整张箱体。
//   · RoomScene.js —— FURNITURE_NAMES 加 "veg-plot": "菜畦"。
//   · ⚠️ 生长逻辑/播种/收获都还没做, 这一步只是把箱子摆出来让用户看位置。
//   ?v= bump: main.js 里 furniture-manifest furniture19->furniture20; RoomScene pose93->pose94;
//     room-sandbox/index.html 里 main.js pose102->pose103。

// v0.2.275.0 (2026-12-19): 菜畦放大 (用户: 「你自己看看太小了，放大放大」)
//   · 192x91 -> 640x304 (scale 0.11867 -> 0.39555);
//     花园地图 2000x1600, 640 占 32% 宽, canvas 493px 下显示 ~158px, 跟沙发视觉占比接近。
//   · footprint (56,85,12,6) -> (38,72,40,19); 位置保持中心 (1000,1450)。
//   ?v= bump: RoomScene initial-state v32->v33; main.js pose94->pose95;
//     room-sandbox/index.html main.js pose103->pose104。

// v0.2.276.0 (2026-12-19): 菜畦再放大一倍 (用户: 「再放大一倍」)
//   · 显示 192x91 -> 640x304 -> 1280x608 (scale 0.11867 -> 0.39555 -> 0.79110);
//     花园地图 2000x1600, 1280 占 64% 宽, canvas 493px 下显示 ~315px。
//   · footprint (38,72,40,19) -> (22,57,80,38); 位置保持中心 (1000,1450)。
//   ?v= bump: RoomScene initial-state v33->v34; main.js pose95->pose96;
//     room-sandbox/index.html main.js pose104->pose105。

// v0.2.277.0 (2026-12-19): 菜畦缩小三分之一 (用户: 「种植箱大了又，缩小三分之一吧」)
//   · 显示 1280x608 -> 853x405 (scale 0.79110 -> 0.52720);
//     花园地图 2000x1600, 853 占 43% 宽。
//   · footprint (22,57,80,38) -> (35,73,53,25); 位置保持中心 (1000,1450)。
//   ?v= bump: RoomScene initial-state v34->v35; main.js pose96->pose97;
//     room-sandbox/index.html main.js pose105->pose106。

// v0.2.278.0 (2026-12-19): 记下用户摆好的菜畦位置
//   · garden-veg-plot-1 (1000,1450) -> (853,1581), fp(36,65,53,25) -> (27,86,53,25)
//   · 顺带把摆位回收工具改成支持任意房间: collector.html?room=garden,
//     落盘到 _reports/user_layout_garden.json (house 的仍是 user_layout.json)。
//   ?v= bump: RoomScene initial-state v35->v36; main.js pose97->pose98;
//     room-sandbox/index.html main.js pose106->pose107。

// v0.2.279.0 (2026-12-19): S2a 菜地 —— 蔬菜种植全链路
//   · 品种库 v0.1.0: 阶段改成【每个品种自带】(菜 3 段 发芽/长成/成熟, 花仍 5 段);
//     浇水从「加速器」改成【开关】(每段一开始是干的, 浇一次才走; WATER_FACTOR 删除);
//     蔬菜时长整体 ×3 (生菜 30 / 胡萝卜 39 / 玉米 42 / 番茄 51 / 南瓜 66 小时);
//     新增【肥料】fert_general (每坑 +1, 每轮最多 1 次, 开局白送 3 份)。
//   · 库存库 v0.2.0: GardenDB 升 v2 —— crops 表加 stageKey/stageStartedAt/harvestsDone/fertCount,
//     新增 plots (地块状态) 和 meta (一次性标记) 两张表。
//   · 菜畦贴图整套换新: 3 张底图 (未翻土/已翻土/已播种, 裁到箱子本体后统一 1618x768)
//     + 10 张作物图 (通用发芽苗 / 4 张中苗 / 5 张成熟图), 贴图路径都带 ?v=plot2。
//   · 新增 room-sandbox/room/room-vegplot.js: 菜畦面板 (翻土/播种/浇水/施肥/收获)
//     + 作物层渲染 + 「该浇水啦 / 可以收啦」提醒浮标。
//   ?v= bump: main.js pose98->pose99; main.js furniture20->furniture21;
//     room-sandbox/index.html main.js pose107->pose108;
//     index.html garden-catalog 0.0.6->0.1.0, garden-store 0.0.1->0.2.0。

// v0.2.284.0 (2026-12-19): S2a 菜地 —— 「已播种」底图换成「已翻土」(种子露出来了)
//   【真 bug 1】施肥不查库存: addItem(key, -1) 扣不动时会把数量【钳在 0】(不会扣成负数),
//     原来「先加成果效、再扣肥料」的顺序 = 库存 0 也能白拿 +1 产量。
//     改成: 先查库存 -> 再看这轮能不能施 -> 先扣肥料 -> 最后写加成。
//   【真 bug 2】一次性肥料只有 onRoomReady 调 ensureSeeded, 别的入口进来拿不到。
//     现在 open() 里也补调一次 (meta 保证仍然只发一次)。
//   · 预缓存加 './room-sandbox/room/room-vegplot.js' (新模块, 原来不在清单里)
//     和 './room-sandbox/room/assets/room-v2/config/veg-plot-config.json'。
//   ⚠️ 13 张菜畦贴图【不进预缓存】(合计 7.2MB, 其中 3 张底图各 1.5MB) ——
//     跟浴缸/冰箱贴图一个待遇, 走下面的 fetch 拦截 cache-first。
//   【真 bug 3】面板异步渲染竞态: renderPanel 是异步的 (先清空 body, 读完库再画),
//     而 drawPanel 自己不清空。两次渲染交叠 → 后一次把内容【追加】到前一次上面
//     → 面板里出现 12 个坑格 (应为 6)。
//     修法: drawPanel 开头自己清一次 + 加 renderSeq 渲染序号 (后发起的那次说了算)。
//   【视觉 bug 1】作物贴图没跟箱子一起缩放: 贴图按 1618x768 的贴图空间烘焙 (成熟胡萝卜 372x320),
//     箱子在游戏里只显示 853x405 (scale 0.527), 作物却是 scale 1
//     -> 372px 宽的菜塞进 284px 宽的坑里, 6 棵的叶子连成一片把箱子盖住。
//     修法: 作物 sprite 用箱子的 scale 缩放。
//   【视觉 bug 2】提醒浮标埋在菜叶里: 原来固定放在箱体顶边 - 34, 可成熟菜比箱顶还高 200 多 px。
//     修法: 放在【最高的那株作物】上面。
//   【视觉 bug 3】提醒浮标【根本看不见】(最严重的一个):
//     createBubble() 把上下浮动的 tween 直接挂在 container 上, 而 Phaser 的 tween
//     每帧都【写】目标的 y -> setBubble() 里算好的「浮在作物上面」的位置被覆盖回 0,
//     浮标实际一直停在世界原点 (853, ~0), 飞到房间顶上去了。
//     探针只断言了 visible=true 没断言位置, 所以没抓到 —— 截图才看出来。
//     修法: 分两层 (holder 管位置 + inner 管浮动), tween 只动 inner。
//   · 【用户反馈】「用播种箱做底图, 幼苗都没能覆盖种子, 种子全部露出来了」。
//     换「已翻土」底图 —— 定位不受影响: 6 个坑的坐标是从「已播种」那张图的种子里
//     量出来再归一化的, 三张底图已对齐到同一个 1618x768 箱体;
//     实测把坑画到「已翻土」图上, 红圈正好落在垄的波峰上 (见 _reports/veg_plot_compare.png)。
//     顺带: veg-plot-config.json 的读取 URL 加 ?v=plot1 —— 不带 ?v= 走 cache-first,
//     改了手机上第一次还是旧的 (sw.js '/room-sandbox/' 分支: 带 ?v= 才 network-first)。
//   ?v= bump: room-sandbox/index.html 里 room-vegplot.js 0.1.0->0.1.5;
//     room-sandbox/room/main.js 里 furniture-manifest.json furniture21->furniture22。

// v0.2.285.0 (2026-12-19): S2b —— AI 男娃会自己去照顾菜地了 (浇水 / 施肥 / 收获)
//   【用户原话】「那些浇水, 翻土, 播种的操作 AI 男娃如何操作? 如何获得状态提醒?
//     这些做了吗? 他会在巡视的时候选择自己去照顾菜地吗?」
//   → 之前三个缺口, 这次全补上:
//   ① AI 看不见菜畦: 家具清单只列【带 interactions】的家具, 而菜畦种子写的是 [] →
//      他压根不知道这块地能干活。现在种子写上 water/fertilize/harvest
//      (翻土/播种【故意不给】—— 种什么由玩家决定)。
//   ② AI 拿不到状态: 提示词里只说「菜畦可以浇水」, 不说【现在该不该浇】→ 只能瞎挑。
//      新增 garden-catalog.plotStatus() (纯函数), 算出「渴了/熟了/能施肥/不用管」
//      + 一个 urgentAction; 沙盒 houseMap() 把它挂到家具上带上来
//      (houseMap 因此变成 async, 调用方只有 embed-bridge 一处, 不受影响)。
//   ③ use 直接报错: performInteraction 第一步查 INTERACTION_ACTIONS, 没有 water/fertilize/
//      harvest 就 return false。现在补上这三个 action —— 【故意不配 ACTION_POSES】
//      → actorSupportsInteraction 直接放行 → 不需要动作贴图, 人只是走到菜畦旁边站住
//      (用户还没画「浇水」素材, 动作表现留到素材齐了再加)。
//   · 到位之后【真的干活】: RoomScene.executeFurnitureAction 加 runFurnitureSideEffect 钩子
//     → room-vegplot.js 的 onFurnitureAction() 落地 (浇水/施肥/收获都走它, 逻辑只有一份)。
//   · 提示词里单独拎一段「现在屋里需要你动手的事」放最前面 + 一条优先级规则
//     (菜地的事优先, 别挑别的)。
//   · 农活急事可以穿「用户在屋里看着就不换房间」那条门禁 —— 不然他永远等不到你离开才浇水。
//   ?v= bump: index.html garden-catalog 0.1.0->0.2.0, room-host 0.4.10->0.4.11,
//     room-proactive 0.2.10->0.2.11; room-sandbox/index.html room-vegplot 0.1.5->0.2.0,
//     main.js pose108->pose109; room-sandbox/room/main.js RoomServiceClient store10->store11,
//     RoomScene pose99->pose100; garden/initial-state.json v=36->37 (加了 interactions)。

// v0.2.286.0 (2026-12-19): S2b 收尾 —— 给 AI 配上「浇水」动作贴图 + 撤掉切房间例外
//   【用户 2026-12-19 三句话】
//     ① 「我给 AI 画了一张浇水图, 你给他配上」
//        → 素材: room-mcp-kit/local-assets/沈清越/浇水素材.png (1024x1536) →
//           room-sandbox/room/assets/companion/poses/water.png
//        → character-pack.json: actions.water + actionCanvases.water='free'
//          (跟 做饭/泡澡/搓泡泡 一样走「原图尺寸」通道)
//        → RoomScene.js: ACTION_POSES.water = {pose:'water', free:true} +
//          预载列表加 water (缺图会跳过, 不会白屏)
//        → 菜畦 initial-state.json 加 interactionSlots.water (anchor/scale 先给默认值,
//          位置不对用「我的人物 → 在屋里调」拖, 拖完把数字给我记进配置)
//     ② 「素材图集栏里也加上这个浇水的槽位, 方便以后更换」
//        → room-character-spec.js 的 ACTION_LABELS 加 water:'浇水' +
//          FALLBACK_ACTION_CANVASES.water='free' → 「我的人物」页自动多一行「浇水」
//     ③ 「巡视时不要加优先去照顾菜地的规矩, 他爱浇就浇, 不爱浇就不浇;
//         什么切房间就更不允许了」
//        → 删掉提示词里「先看需要你动手的事, 菜地优先」那条硬规矩
//        → 提示词里那段状态改名【屋里现在的状态】(仅供参考, 做不做你自己定)
//        → runAutonomyActions 撤掉「农活急事可以穿用户看着门禁」的例外 ——
//          用户在屋里看着就【一律不换房间】, 画面不会再被切走。
//   ?v= bump: index.html room-character-spec 0.1.7->0.1.8 / room-proactive 0.2.11->0.2.12;
//     room-character-spec.js 里 character-pack.json v=3->v=4;
//     room-sandbox/room/main.js characterPack pose40->pose41 / RoomScene pose100->pose101;
//     room-sandbox/index.html main.js pose109->pose110;
//     garden/initial-state.json v=37->38 (加 interactionSlots)。
//   ⚠️ water.png (1.9MB) 不进预缓存清单 —— 跟 bathe.png 一个待遇, 走 cache-first。

// v0.2.287.0 (2026-12-20): 修「后台巡视跨不了房间」—— travelCompanion 撞名覆盖
//   【用户原话】「要紧, 我是说看播报说去哪了, 要我进了房间他才开始走, 那就修嘛,
//     修了是不是他后台巡视到哪, 我进去他就在哪?」
//   【根因】RoomServiceClient.js 里 travelCompanion 定义了两遍:
//     · 782 行那版: 真的切画面 (applyState + scene.switchRoom + applyState)
//     · 1213 行那版: 只改角色记录, 画面不动 (当初给「用户正看着别的房间」用的)
//     类里后定义的覆盖先定义的 → 实际只跑第二版 → 后台巡视跨房间永远只改记录。
//     后果: 播报说「走到卧室」, 人还在客厅; 接着用卧室的床 → furniture_not_found,
//     这一轮白干, 播报也不发 (动作失败就不播报) → 用户看到的就是「他老是待着不动」。
//   【修法】两个各管各的, 不覆盖:
//     · travelCompanion()        —— 会切画面。给【后台巡视】用
//       (巡视一定在用户停聊 5 分钟之后才开始, 那时他本来就不在屋里 → 切画面不影响他)
//     · travelCompanionInstant() —— 只改记录、绝不切画面。给【用户正看着别的房间】用
//   · embed-bridge.js: kind:'travel'(巡视) → travelCompanion; kind:'companionTravel'
//     (travelCompanionTo 里「他不在画面里」那条) → travelCompanionInstant
//   ⚠️ 用户正在小屋里看着时, runAutonomyActions 依旧【一律不换房间】(用户 12-19 定的,
//      这次没动) —— 只有后台巡视才换。
//   ?v= bump: main.js RoomServiceClient store11->store12; embed-bridge.js 0.5.4->0.5.5。
//   验: _reports/probe_s2d_travel.mjs (18/0)。

// v0.2.289.0 (2026-12-20): 用户自己种菜 —— 翻完土点不了「播种」(面板卡在未翻土)
//   【用户原话】「他可以浇水了, 我呢? 我要浇水翻土这些操作有没有按钮可以点?」
//   【根因 1 · 真 bug】drawPanel 第一个分支的条件写的是
//     `if (plotState === PLOT_IDLE || !crops.length)` ——
//     「刚翻完土」正好就是【没有作物】的状态 → 被判成「未翻土」→
//     面板永远停在「翻 土」, 下面「选种 + 播种」那段永远走不到。
//     而且那段代码在取 `crops[0].itemKey` 之后才判断 PLOT_TILLED →
//     真走到那儿还会因为 crops[0] 是 undefined 直接抛异常, 面板卡在旧画面上不动。
//   【修法】按【地块状态】分支, 不按「有没有作物」分支; 并且把
//     「已翻土 → 选种 + 播种」整段提到【碰 crops[0] 之前】。
//   【根因 2 · 假按钮】已播种状态下, 主按钮两个分支都写「浇 水」:
//     `actionBtn.textContent = allRipe ? '收 获' : (needWater ? '浇 水' : '浇 水')`
//     → 菜正在长、地是湿的时候按钮还写着浇水, 点了却什么都不发生 (看着像坏了)。
//     现在: 熟了→收 获 / 干了→浇 水 / 正在长→「正在长…」并禁用。
//   【根因 3】施肥按钮没区分「没有肥料」和「这轮施过了」, 两种都显示「施 肥」;
//     现在分别显示「没有肥料了」/「这轮已经施过肥了」/「施 肥 (+1/坑)」。
//   ?v= bump: room-sandbox/index.html 里 room-vegplot.js 0.2.0->0.2.1。
//   验: _reports/probe_s2e_user_buttons.mjs (22/0, 每种状态点一次按钮验证真的生效)。
//
// v0.2.296.0 (2026-12-20) —— 后台巡视会喂宠物了
//   【用户原话】「那个宠物安安经常饿得哇哇叫, AI 男娃后台巡视又没办法喂它 ——
//     给后台巡视的 AI 加一个喂宠物的功能, 那个宠物饿了就可以喂一喂」。
//   【改了什么】
//     · modules/room-proactive.js 0.2.12 -> 0.2.13:
//       巡视提示词加「你的宠物」段 (谁饿了/谁不饿/粮仓剩几粒) + 第 4 条规矩;
//       解析层认 pet_action (JSON 和 Python 元组两种写法);
//       执行层 pet_action → PetNest.handlePetAction (直接复用宠物屋的 care,
//       饱腹上限 / 粮食 / 成长 / 事件流 / 宠物说话 全沿用, 不另写一套);
//       播报「给「安安」喂了食」; 吃饱了/没粮了 不算成功, 不播报。
//       ⚠️ 顺手修: 巡视上文里的 system 消息 (pet_say / room_autonomy) 原来原样
//         透传给 API → 现在跟主聊天一样转成 user 行 (「[宠物 安安] …」),
//         否则模型容易把宠物的话当成给自己下的指令, 部分 API 还会拒收。
//     · index.html: room-proactive.js 的 ?v= 0.2.12 -> 0.2.13。
//   【为什么 bump CACHE_VERSION】'./modules/room-proactive.js' 在预缓存清单里,
//     不 bump 的话离线回落还是旧那份 (用户那次「猫饿死了」就是这么来的)。
//   ?v= bump: index.html 里 modules/room-proactive.js 0.2.12->0.2.13。
//   验: _reports/test_room_proactive.cjs (52/0) + _reports/probe_pet_feed.mjs (22/0)。

// v0.2.297.0 (2026-12-20) —— 菜地加「播种」阶段
//   【用户原话】「我刚种上番茄, 图上就是发芽的嫩芽, 不应该先是播种照吗?
//     然后过多长时间才发芽」+「我不是画了一个播种图的吗? 用这个啊」
//   【改了什么】
//     · modules/garden-catalog.js 0.3.0 -> 0.3.1:
//       蔬菜 3 段 -> 4 段: 播种 / 发芽 / 长成 / 成熟。
//       总时长不变 (番茄 51h = 5 + 10 + 19 + 17), 只是把「发芽」那一段拆成两段。
//       重复轮从「发芽」接着长, 不回播种 (植株还在)。
//     · room-vegplot 0.3.0 -> 0.3.1: 播种段不画苗 (种子在底图上);
//       全部坑都还在播种段时, 底图用用户画的「已播种种植箱」, 一有坑发芽就切回垄。
//     · 新增贴图 veg-plot/sown.png (用户画的原图裁到箱体后缩放到 1618x768)。
//     · veg-plot-config.json / furniture-manifest.json 的 ?v= plot1/plot2 -> plot3。
//   ?v= bump: index.html 里 garden-catalog.js 0.3.0->0.3.1、
//            room-sandbox/index.html 里 room-vegplot.js 0.3.0->0.3.1。
//   验: test_veg_logic 118/0 · test_garden_catalog 37/0 · probe_s2a 64/0。

// v0.2.298.0 (2026-12-20) —— S3 做菜 (库存 / 菜谱 / 自由配菜)
//   【用户原话】
//     「作物收获以后能不能进冰箱库存, 进了库存以后 AI 能不能知道用冰箱里的
//       物资做菜? 他会根据物资搭配菜谱吗? …菜用掉以后库存会减少吗?」
//     「菜谱不要固定…让 AI 也可以自己决定菜谱, 反正用冰箱里的主料就行,
//       别的配料默认有」
//   【改了什么】
//     · garden-catalog 0.4.0: recipeStatus() —— 至少一样自己种的 + 调料免费 + 数量够
//     · garden-store  0.4.0: cook() 照菜谱做 / cookFree() 自由配菜 / cookable() / inventoryBrief()
//     · 新增 room-cook.js: 库存+菜谱给 AI 看, 走到橱柜旁真做菜
//     · RoomServiceClient: houseMap 顶层带 cook 状态; use 命令支持 recipe/dish/ingredients
//     · room-host 0.4.12 / room-proactive 0.3.0: 提示词加【冰箱里的东西】段 + 两种报法
//     · room-fridge 0.2.0: 菜谱行可点, 点一下就做
//   ?v= bump: index.html 里四个模块版本、room-sandbox 里 main/RoomScene/RoomServiceClient/fridge/cook。
//   验: _reports/test_cook.mjs + probe_s2f_cook.mjs。

// v0.2.299.0 (2026-12-22) —— 花园四个花箱的摆位定稿 (用户在建造模式里亲手摆的)
//   【用户原话】「四个花箱我摆好位置了, 你记下来就这么定了」
//   【做了什么】用同源收集页 (_reports/collector.html?room=garden) 读出浏览器
//     localStorage 里 room-mcp-kit:layout:garden:v1 的真实位置, 按 sprite 显示尺寸
//     (横向 1200x600x0.2 = 240x120 / 竖向 600x900x0.42 = 252x378) 反推 16px 格占地,
//     写回 garden/initial-state.json 的 position / footprint / default_position /
//     default_footprint 四组字段 (其它字段一行没动):
//       garden-flower-box-h1  420,760 -> 848,585    fp 19,40 -> 46,29  15x8
//       garden-flower-box-h2 1050,760 -> 1082,588   fp 58,40 -> 60,29  15x8
//       garden-flower-box-h3 1680,760 -> 1312,590   fp 98,40 -> 75,29  15x8
//       garden-flower-box-v1  250,1150 -> 113,1083  fp  8,48 ->  0,44  16x24
//     ⚠️ v1 反推出来 fp.x = -1 (贴图左边缘压在房间外墙上 13px), 已钳到 0 ——
//        只动碰撞格, 贴图位置按用户摆的原样不动。
//   【为什么 bump CACHE_VERSION】'./room-sandbox/room/data/rooms/garden/initial-state.json'
//     在下面 URLS_TO_CACHE 预缓存清单里, 不 bump 会继续吐旧位置。
//   ?v= bump: RoomScene.js 里 initial-state.json v=52 -> v=53。
//   验: _reports/probe_flowerbox4.mjs (清 localStorage 冷启动, 四个花箱位置/占地图对)。

// v0.2.300.0 (2026-12-22) —— 客厅茶几换用户新画的 (无花瓶版) + 花瓶独立成家具
//   【用户原话】「图我画好了 客厅茶几.png 客厅茶几花瓶.png 你先把茶几和花瓶替换一下」
//              +「两个都是家具贴图的话, 你把大小控制在和之前的一样, 位置我可以用建造模式摆」
//   【做了什么】
//     · 茶几贴图换新的: 裁到 alpha 内容 (1743x829) 再缩到 1443 宽 —— 和旧贴图【同宽】,
//       所以 scale 0.369 下显示宽度还是 532px, 位置/占地一律不动 (新图没有花瓶, 自然比旧图矮:
//       312 -> 253px, 这是画本身的差别, 不是缩放错)。
//     · 花瓶单独一件家具 home-vase-1 (asset "vase", 贴图 v2-vase-back):
//       裁掉淡淡的外发光 (alpha>16) 后缩到 600 宽, scale 0.2 -> 显示 120x144px。
//       起点摆在被替换掉的那只旧花瓶的位置 (1126,675), 用户自己在建造模式里拖。
//     · ⚠️ 花瓶 footprint 故意放在【茶几脚底】(y=53,h=1 → sortY=848) 而不是花瓶自己的
//       视觉底边 (675): furnitureSortY() 用 footprint 底边算渲染深度, 放上面会被茶几挡住。
//       blocking:false, 不挡路。
//   【为什么 bump CACHE_VERSION】'./room-sandbox/room/data/rooms/home/initial-state.json'
//     在下面预缓存清单里; manifest 与贴图走 ?v= (main.js furniture25->26, coffee2->coffee3)。
//   ?v= bump: RoomScene.js initial-state.json v=53->54; main.js furniture-manifest furniture25->26;
//            furniture-manifest.json coffee-table ?v=coffee2->coffee3 + 新增 v2-vase-back。
//   验: _reports/probe_vase_table.mjs (茶几 532 宽 / 花瓶 120x144 / 花瓶在茶几之前渲染)。

// v0.2.301.0 (2026-12-22) —— 花瓶缩小一点 (用户实测「花瓶大了」)
//   花瓶 scale 0.2 -> 0.16: 显示 120x144 -> 96x115 (缩到原来的 80%)。
//   贴图本身不动 (还是 600x721), 只改 seed 里的 transform.scale。
//   ?v= bump: RoomScene.js initial-state.json v=54->55。
//   验: _reports/probe_vase_table.mjs。

// v0.2.302.0 (2026-12-22) —— 花瓶再缩小一点点 (用户实测「好像还有一点大」)
//   花瓶 scale 0.16 -> 0.14: 显示 96x115 -> 84x101。贴图不动。
//   ?v= bump: RoomScene.js initial-state.json v=55->56。

// v0.2.303.0 (2026-12-22) —— S5 插花系统 (花瓶 / 花材库存 / 现画花束 / 送花卡片)
//   【用户原话】
//     「花应该收进那个准备插花的花瓶？点那个花瓶看可用于插花的花」
//     「勾选有库存的品种，再点插花」
//     「每次由生图接口现生成一束花，包装好了的那种，直接抠图或者生成透明背景图，
//       插到花瓶里」
//     「AI 插了花，还可以弹出一个卡片弹窗给用户，上面写某某（AI名）送你一束
//       他自己插的花」
//   【改了什么】
//     · modules/garden-catalog.js 0.4.1 -> 0.4.2: 花卉 13 -> 20 种
//       (新增 洋桔梗 / 毛茛 / 非洲菊 / 飞燕草 / 小苍兰 / 银叶菊 / 尤加利叶,
//        贴图 bloom-lisianthus / ranunculus / gerbera / delphinium / freesia /
//        dusty_miller / eucalyptus, 280x280 底边对齐, 跟老规则一致)
//     · modules/garden-store.js 0.4.0 -> 0.5.0: saveArrangement / latestArrangement /
//       listArrangements —— arrangements 表早就在, 这次正式启用 (blob 直接进库)
//     · modules/pet-image.js 0.0.9 -> 0.1.0: 新增 generateSingle() —— 单张透明底生图,
//       postprocess 加 opts.single 跳过六格切分 (走同一条 OpenAI 兼容通道)
//     · 新增 room-sandbox/room/room-vase.js: 花瓶面板 (勾选花材 -> 插花),
//       样式照冰箱; 插完把 blob 交给 RoomScene 换贴图; AI 插的弹送花卡片
//     · RoomScene.js: setVaseBouquetImage() / clearVaseBouquet()
//       —— 花束是运行时纹理, 不能进 furniture-manifest (否则整间房建不起来)
//     · RoomServiceClient: houseMap 带 vase (能插的花 + 现在插着什么);
//       useCompanionFurniture 认 interaction:'arrange'
//     · room-host 0.4.12->0.4.13 / room-proactive 0.3.0->0.3.1: 提示词加【花瓶】段
//     · room-action-directive 0.1.1->0.1.2: 认 flowers 字段
//     · room-fridge 0.2.0->0.2.1: 花卉栏从冰箱移除 (花在花瓶里)
//     · 种子 home: home-vase-1 加 bouquet 层 (1x1 透明占位 v2-vase-empty) + openPanel:'vase'
//   【为什么 bump CACHE_VERSION】pet-image.js / room-sandbox/index.html / room-fridge.js /
//     home/initial-state.json 都在下面预缓存清单里, 不 bump 会继续吐旧版。
//   ?v= bump: index.html garden-catalog 0.4.1->0.4.2、garden-store 0.4.0->0.5.0、
//            pet-image 0.0.9->0.1.0、room-host 0.4.12->0.4.13、
//            room-action-directive 0.1.1->0.1.2、room-proactive 0.3.0->0.3.1;
//            room-sandbox/index.html embed-bridge 0.5.5->0.5.6、room-fridge 0.2.0->0.2.1、
//            main.js pose115->pose116、新增 room-vase.js?v=0.1.0、
//            ../modules/{garden-catalog,garden-store,pet-image}.js (沙盒独立跑用);
//            RoomScene initial-state.json v=56。
//   验: _reports/probe_vase_flow.mjs。

// v0.2.304.0 (2026-12-22) —— 花箱补三件事 (AI 能施肥 / 播报不叫「菜畦」/ 有自己的面板)
//   【用户原话】「花有没有浇水施肥体系」→ 有, 跟菜共用一套;
//     但查到三处不顺, 用户拍板「三个都修吧, 一劳永逸」:
//   ① AI 只能浇水不能施肥: room-flowerplot.runFarmAction 里写死 fertilize:false,
//      且 describeStatus 传 fertHave=0 → 现在传真实肥料数, 按状态放行。
//   ② AI 播报把花箱说成「菜畦」: garden-catalog.plotStatus 加第 5 个参数 plotLabel,
//      默认还是「菜畦」(菜畦那边一个字没改), 花箱传「花箱」。
//   ③ 花箱没有面板 (renderPanel 是空函数) —— 点花箱弹的 room:open-panel 没人接,
//      等于浇水/施肥/收获只能靠 AI。现在 room-flowerplot.js 里做了完整面板:
//      翻土 / 选花 / 点空坑栽 / 浇水 / 施肥 / 收获, 两个坑各自显示品种+阶段+剩余时间。
//   ?v= bump: room-sandbox/index.html room-flowerplot.js 0.2.0->0.2.1、
//            garden-catalog.js 0.4.2->0.4.3 (两处 index.html 都改);
//            RoomScene 没动, 但 garden-catalog 走网络缓存 → 靠 ?v=。
//   ⚠️ CACHE_VERSION 必须 bump: room-flowerplot.js 在下面预缓存清单里。
//   验: _reports/probe_flowerbox_panel.mjs。

// v0.2.305.0 (2026-12-22) —— 堆肥小屋进花园 (先只摆家具, 堆肥逻辑下一步)
//   【用户原话】「我画了一个堆肥小屋，你把它放花园里，我去建造模式摆地方」
//   素材: local-assets/花园素材/堆肥小屋.png (文件名里带零宽空格) 1312x1199。
//   处理: 裁到 alpha 内容 (1274x1180) → 缩到 900 宽 → seed 里 scale 0.2 → 显示 180x167。
//   家具: garden-compost-hut-1, 起点 (420,1150) fp 21,61 11x10, blocking:true。
//   ⚠️ 现在只有「摆件」—— 没有 openPanel / 交互, 点它不会弹面板。堆肥面板 + 厨余产出
//      要等数值定稿再做 (讨论中的方案: 做菜 +1 厨余 / 3 厨余 12 小时 → 1 肥)。
//   ?v= bump: main.js furniture-manifest furniture26->27; RoomScene initial-state v=56->57。
//   验: _reports/probe_compost_hut.mjs。

// v0.2.306.0 (2026-12-22) —— 堆肥小屋放大一点点 (用户实测「感觉稍微有点小」)
//   scale 0.2 -> 0.22: 显示 180x167 -> 198x183; 占地 fp 21,61 11x10 -> 20,60 12x11。
//   ?v= bump: RoomScene initial-state v=57->58。

// v0.2.307.0 (2026-12-22) —— 堆肥小屋位置定稿 (用户在建造模式里摆的)
//   用户摆到 (1513,579) fp 88,25 12x11 —— 记进种子, 不再用我给的起点。
//   ?v= bump: RoomScene initial-state v=58->59。

// v0.2.308.0 (2026-12-22) —— S6 堆肥 (厨余 / 投料 / 取肥) + 施肥改成按坑扣
//   【用户原话】
//     「想要肥还是得干点活……堆肥，正好用做饭剩下的厨余来堆」
//     「自动累积 + 手动投料」「面板还是做成冰箱那种风格」
//     「就按一道菜 1 份」+「改成按坑扣，1 份肥施 1 个坑」
//     「初始肥留着」+「到时候我哪知道哪个坑施过肥？」
//   【做了什么】
//     · 厨余: 每做一道菜 +1 (cook / cookFree 里自动加 —— AI 做的和用户做的都走这两个函数,
//       不用区分谁做的)。堆肥箱上限 9 份。
//     · 堆肥: 3 份厨余 → 投料 → 12 小时 → 取 1 份通用肥。投料/取肥都要手动点。
//       新增 GardenDB.compost 表 (DB_VERSION 2 -> 3, 不升版本表不会建)。
//     · 新增 room-sandbox/room/room-compost.js: 堆肥小屋面板 (冰箱风格),
//       显示厨余份数/进度/按钮; 家具 garden-compost-hut-1 加 openPanel:'compost'。
//     · ⚠️ 施肥改成【按坑扣】: 以前写死 addItem(-1) → 施 6 个坑只扣 1 份;
//       现在施几个坑扣几份, 肥料不够就只施几个 (菜畦 room-vegplot + 花箱 room-flowerplot)。
//     · 「哪个坑施过肥」: 菜畦 + 花箱的坑格加 🌱 角标和「已施肥 +N」, 一眼能看出来。
//     · 提示词: room-host 0.4.13->0.4.14 / room-proactive 0.3.1->0.3.2 加【堆肥小屋】段,
//       RoomServiceClient.houseMap 顶层带 compost。
//   【为什么 bump CACHE_VERSION】garden-store.js 的 Dexie 升到 v3 (新表)、
//     room-vegplot/room-flowerplot/room-compost/room-sandbox/index.html 都在预缓存清单里。
//   ?v= bump: index.html garden-catalog 0.4.3->0.5.0、garden-store 0.5.0->0.6.0、
//            room-host 0.4.13->0.4.14、room-proactive 0.3.1->0.3.2;
//            room-sandbox/index.html garden-catalog 0.5.0、garden-store 0.6.0、
//            room-flowerplot 0.2.1->0.2.2、room-vegplot 0.3.1->0.3.2、
//            room-vase 0.1.0->0.1.1、main.js pose116->pose117、
//            新增 room-compost.js?v=0.1.0;
//            RoomScene initial-state.json v=59->60。
//   验: _reports/probe_compost_flow.mjs。

// v0.2.309.0 (2026-12-22) —— S7 花园秋千 (拆素材 / 摆动 / 复用沙发坐姿)
//   【用户原话】
//     「请为 330 家园系统的花园场景接入一架可交互、可摆动的双人木质秋千」
//     「固定木架在底层，始终静止」「悬挂组件围绕链条顶部的悬挂轴摆动」
//     「直接复用现有沙发坐姿素材」「人物坐下后应当跟随秋千的摆动一起运动」
//   【素材拆分】(原图 1536x1024, 两个部件【左右分开画】, 不是叠在一起)
//     · swing_frame.png —— 木架, 源区域 (0,9)-(948,1024) = 948x1015
//     · swing_seat.png  —— 悬挂组件 (两条链条 + 座椅 + 坐垫靠枕), 源区域 (932,0)-(1530,1000) = 598x1000
//     · 悬挂轴心 = 两条链条顶端中点 (原图 1222,122) → 裁切后图内 (290,122)
//       → origin (0.48495, 0.122)
//     · 偏移记录在 swing-parts.json (代码注释里也写了)
//   【摆动】
//     · 悬挂组件 origin 设在链条顶部 → setRotation 天然绕轴心转, 木架不动。
//     · sin 曲线, 周期 3.6s, 空闲 4.5° / 有人 10°, 幅度用 380ms 平滑过渡
//       (坐下/离开不会突跳)。
//     · 坐着的人: 用 actionPlacementFor 算出「未旋转落点」, 再绕同一轴心转同样角度,
//       贴图 rotation 也设成同一个角度 → 人和座椅相对位置不变。
//   【复用现有坐姿素材】(没画任何新人物图)
//     · 单人: 现有 character-pack 的 sit 姿势 (owner actions/sit.png / companion shen-sit.png)
//     · 双人: 现有 duo/sofa-sit.png (action-pack 新增 furniture:"swing" 那条, 复用同一张图)
//   【状态】idle / occupied_ai / occupied_user / occupied_both / swinging / stopping
//     (stopping = 人走后幅度缓动衰减回 idle, 由 ampCurrent 的平滑过渡实现)
//   【⚠️ 改了 RoomScene 两处通用代码】(都带缺省, 别的家具不受影响)
//     ① 家具图层支持 layer.origin (缺省 0.5,1) —— 悬挂组件需要 origin 在链条顶部。
//     ② 家具图层创建时也读 layer.origin。
//     ⚠️ 踩过的坑: Phaser 的 sprite.x/y 就是 origin 点的世界坐标, 第一版多减了一次
//        (ox-0.5)*dw → 链条顶偏了 4px, 已修。
//   ?v= bump: main.js furniture-manifest furniture27->28、action-pack pose33->pose34;
//            RoomScene initial-state.json v=60->61; 沙盒新增 room-swing.js?v=0.1.0。
//   验: _reports/probe_swing.mjs (21/21) + _reports/probe_sofa_regress.mjs (6/6, 沙发没被改坏)。

// v0.2.310.0 (2026-12-22) —— 秋千链条顶端挪进横梁 (用户实测「晃的时候链头和横梁脱节」)
//   【用户原话】「链条如果左右摇晃的话，上端和横梁是脱节的」+「我有一个办法，
//     链条顶端往上挪一点，让它就算晃也在横梁上」
//   链条顶原来正好卡在【横梁下沿】(world y 885 = 梁底 887)，一转到 10° 链头横向滑 22px
//   就滑出梁外了。现在往上挪 17px 到 world y 868 —— 梁的范围是 823..887，链头落在梁【里面】，
//   晃 22px 也还在梁上。
//   同步: 坐姿锚点 y -86 -> -103 (座椅整体上移 17px)，双人贴图 y -118 -> -135。
//   ?v= bump: RoomScene initial-state v=61->62; main.js action-pack pose34->pose35。
//   验: _reports/probe_swing.mjs (23/23，新增 chain_top_inside_beam / chain_stay_on_beam_when_swinging)。

// v0.2.311.0 (2026-12-22) —— 花园重新摆位 + 堆肥屋放大 + 菜畦缩小
//   【用户原话】「我重新调整了一下花箱，堆肥屋和秋千的位置，你记一下」
//              +「堆肥屋可以再放大一点，我把它放树下了」
//              +「现在那个菜箱子显得太大了，改小一点」
//   新位置 (建造模式实测):
//     h1 1136,576  h2 1428,581  h3 1715,585  v1 113,1083 (没动)
//     堆肥屋 102,546 (放树下了)   秋千 829,613
//   尺寸: 堆肥屋 scale 0.22 -> 0.26 (198x183 -> 234x217);
//         菜畦 scale 0.52719 -> 0.448 (853x405 -> 725x344, 缩 15%)。
//   占地全部按新位置重算并钳进地图。
//   ?v= bump: RoomScene initial-state.json v=62->63。
//   验: _reports/probe_garden_layout.mjs。

// v0.2.312.0 (2026-12-22) —— 修「女娃坐完秋千下来, 人一直斜着站」
//   【用户原话】「发现一个 bug，女娃坐完秋千下来，人就往左斜起站了」
//   【根因】坐下时 RoomSwing 给人物贴图设了 rotation (跟着秋千摆),
//     离开时 restoreActorFootAnchor / clearActorActionVisual 都没把它转回来 → 一直保持斜的。
//   【修法】① restoreActorFootAnchor 里 setRotation(0)
//          ② clearActorActionVisual 里 setRotation(0) (兜住别的离开路径)
//          ③ RoomSwing 每帧兜底: 上帧还坐着、这帧下来的 → 转正
//   ?v= bump: RoomScene initial-state.json v=63->64。
//   验: _reports/probe_swing.mjs (29/29, 新增 owner_upright_after_leave / companion_upright_after_leave)。

// v0.2.313.0 (2026-12-22) —— 秋千架子横向拉长, 让拉环和链条顶端对上
//   【用户原话】「秋千右边吊环和架子上的拉环没对上，我感觉需要把架子横向拉长一丢丢」
//   【实测】架子拉环中心 x=286/621 (跨度 335), 链条顶端 x=89/491 (跨度 402) → 差 67px。
//     架子横向拉 1.2 倍: scaleX 0.443 -> 0.532 (显示宽 420 -> 504), scaleY 不动 (不拉伸高度)。
//     再右移 5.5px 让拉环中心对齐链条中心 (架子 origin 在图心 474, 拉环中心在 453.5)。
//   结果: 拉环 740/918.2, 链条 740/918 —— 完全重合。
//   占地宽度 26 -> 32 格。
//   ?v= bump: RoomScene initial-state.json v=64->65。
//   验: _reports/probe_swing.mjs (30/30, 新增 rings_align_with_chains)。

// v0.2.314.0 (2026-12-22) —— 坐秋千的人物放大一点 (用户实测「把坐秋千上的女娃稍微调大一点」)
//   秋千坐姿槽位 scale 1.05 -> 1.15 (+9.5%)。两个座一起改, 否则单人/双人大小会不一致。
//   ?v= bump: RoomScene initial-state.json v=65->66。
//   验: _reports/probe_swing.mjs。

// v0.2.315.0 (2026-12-22) —— 修「两人一起坐秋千时, 双人图 360 度乱转」
//   【用户原话】「我的天，我让女娃坐上秋千以后，那张双人图在那360度旋转」
//   【根因】applyRidersRotation 里旋转双人图时, 拿的是【当前 x/y】当基准:
//     e.actionSprite.setPosition(pivot + rotate(current - pivot))
//     当前值每帧已经被转过了 → 一帧一帧累加 → 图绕着秋千越转越远 (实测 x 从 612 一路跳到 1063)。
//   【修法】新增 duoBasePosition(): 每帧从「家具位置 + 动作包 transform + 摆位微调」
//     【重算未旋转的基准位置】(跟 RoomScene.placeDuoAtFurnitureAction 同一套算法), 再拿它去转。
//     实测: 双人图稳定在 x 786..872 / y 477 附近, 旋转角最大 10°, 不再累加。
//   ?v= bump: room-swing.js 0.1.2->0.1.3。
//   验: _reports/probe_swing.mjs (31/31, 新增 duo_does_not_orbit: 连续采样 12 次旋转角必须 < 14°)。

// v0.2.316.0 (2026-12-22) —— 秋千双人图缩小 (用户实测「老大一张双人图，还坐在半空中」)
//   实测: 双人图 1660x948 @ scale 0.40 -> 显示 664x379, 而秋千座椅只有 265 宽 (2.5 倍)。
//   改 scale 0.19 -> 显示 315x180 (座椅的 1.19 倍, 两人肩并肩略超出, 腿垂在外面)。
//   底边仍锚在座椅面 (world y 465) 附近: 双人图底边 474, 屁股线约 461 —— 正好坐在座板上。
//   ?v= bump: main.js action-pack pose35->pose36 (action-pack.json 在预缓存清单里, 必须 bump CACHE_VERSION)。
//   验: _reports/measure_duo.mjs (宽高比 1.19, 底边与座椅面差 9px)。

// v0.2.317.0 (2026-12-22) —— 秋千双人图再调: 往下挪 + 放大一点
//   用户实测「这下又小了，而且两人屁股落在椅背上了，往下挪」
//   scale 0.17 -> 0.19 (显示 282x161 -> 315x180);
//   transform.y -102 -> -70 (底边 507 -> 539, 往下 36px, 让屁股从椅背落到座板上)。
//   ?v= bump: main.js action-pack pose37->pose38 (action-pack.json 在预缓存清单里)。
//   验: _reports/measure_duo.mjs (宽 1.19 倍, 底边 539)。

// v0.2.318.0 (2026-12-22) —— 秋千双人图: 屁股落到白色垫子上
//   用户实测「屁股还高的多，落到白色垫子上」。
//   实测: 白色垫子 world y 477..546 (中心 511); 双人图最宽处(屁股线)在图内 y=640/948 -> 距底 58.5px。
//   要屁股落在垫子中心 511 -> 底边 569 -> transform.y = 569-613 = -44 (上一版 -70 太高)。
//   scale 0.19 不动 (315x180)。
//   ?v= bump: main.js action-pack pose39->pose40。
//   验: _reports/measure_duo.mjs (底边 564, 屁股 505, 落在垫子 477..546 内)。

// v0.2.319.0 (2026-12-22) —— 秋千双人图定稿 (用户在调参页亲手拖出来的值)
//   用户实测「y=12 scale=0.270这个才是对的」→ transform { x: 0, y: 12, scale: 0.27 }。
//   显示 1660x948 x 0.27 = 448x256 (座椅 265 宽的 1.69 倍, 两个人肩并肩略超出, 腿垂在外面)。
//   底边 world y = 613 + 12 = 625, 屁股线约 625-58 = 567 —— 落在座板下沿, 腿自然垂在秋千前面。
//   ?v= bump: main.js action-pack pose40->pose41。
//   验: _reports/probe_swing.mjs。

// v0.2.320.0 (2026-12-23) —— 修花箱面板「下拉列表一拉就弹回顶部」
//   【用户原话】「昨天的种花体系有点问题，我翻完土准备种花，那个花箱弹窗里选择花卉品种的下拉列表
//     菜单总是拉不到最下面，想种点下面的花，一拉下去就弹回顶部」
//   【根因】花箱面板的 tick 每 5 秒自动 refresh() → renderPanel() → body.innerHTML = '' 整块重建
//     → .fp-seeds 这个 max-height:190px 的内滚列表 scrollTop 被清成 0。
//     另外按住屏幕拖的时候若正好撞上重建, DOM 被换掉 → 手势被打断, 表现为「拉不到底」。
//   【修法】(只改 room-flowerplot.js, 没动数据/数值/别的面板)
//     ① renderPanel 重建前 captureScroll() 记下 body + .fp-seeds 的 scrollTop,
//        drawPanel 画完 restoreScroll() 放回去。
//     ② ensureDom 里记 panelTouched (pointerdown/up/cancel) —— 手指正按在面板上时跳过自动刷新,
//        避免重建把正在拖的列表打断。
//   ?v= bump: room-sandbox/index.html room-flowerplot.js 0.2.2->0.2.3。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/index.html' 在预缓存清单里 (cache-first)，
//      不 bump 的话浏览器拿到的还是旧的 index.html，?0.2.3 根本不会被请求。
//      (room-flowerplot.js 本身不在预缓存清单里，靠 index.html 里的 ?v= 走网络拿新的。)
//   验: 手工 (打开花箱面板, 把花卉列表拉到最下面等 10 秒, 位置不变)。

// v0.2.321.0 (2026-12-23) —— 花箱三件事 (AI 知道能种什么花 / 幼苗底图换成翻土 / 换幼苗贴图)
//   【用户原话】
//     「今天种花发现 AI 不知道有哪些品种的花种可以种, 想询问他的意见种什么也不行」
//     「种花的花箱贴图你用错了, 明明已经翻了土的花箱里的图颜色深些,
//       结果你在种上幼苗的花箱用了未翻土花箱素材, 导致幼苗像是种在干涸的土地上」
//     「我把幼苗图重新 P 了一下, 把下面的土去掉了 … 你重新换一下图」
//     「种花幼苗要用这两张图: 已翻土花箱横向 / 已翻土花箱竖向」
//   【做了什么】
//   ① 幼苗阶段底图用错: room-flowerplot.bottomAlias 以前写 `state === PLOT_TILLED ? 'tilled' : 'idle'`,
//      而种上苗之后地块状态是 'sown' → 一律落到 idle (浅色未翻土)。现在只有 idle 才用 idle,
//      其它状态 (tilled / sown) 一律用 tilled —— 也就是用户说的「已翻土花箱」那两张。
//   ② 换幼苗贴图: 新素材 花苗幼苗.png (1536x1024, 用户已把土去掉) → 按 alpha>16 裁到
//      (513,185)-(1063,780) = 550x595 → 等比缩到 170 高 → 放进 220x220 透明画布底边对齐,
//      跟 small-leaf / big-leaf 同一套尺寸 (它们内容高都是 200, 旧幼苗含土 200)。
//      manifest: v2-flower-seedling ?v=fp1 -> fp3。
//   ③ AI 知道能种什么花: RoomServiceClient.readFlowerCatalog() 从 GardenCatalog.CROPS 捞全部
//      花卉品种 (key/名称/开花时长/每坑几朵/可收几次) + 四个花箱各自状态 (idle/tilled/sown),
//      挂到 houseMap 顶层 flowerCatalog; room-host / room-proactive 各加一段
//      「花园的花箱(能种这些花)」, 花箱空着也照常列 (以前只在有作物时才提一句现状)。
//      ⚠️ 种花仍然只有用户能在面板里点; AI 能浇水/施肥/收花 (onFurnitureAction 没加 plant)。
//   ?v= bump: index.html room-host 0.4.14->0.4.15、room-proactive 0.3.2->0.3.3;
//            room-sandbox/index.html room-flowerplot 0.2.3->0.2.4;
//            room/main.js RoomServiceClient store13->store14。
//   ⚠️ CACHE_VERSION 必须 bump: room-host / room-proactive / RoomServiceClient / room-flowerplot /
//      furniture-manifest.json / index.html 都在预缓存清单里。
//   验: _reports/probe_veg_flow.mjs (菜畦流程 11/11) + _reports/probe_flowerbox_bottom.mjs (花箱底图/花种清单)。

// v0.2.322.0 (2026-12-23) —— 施肥重做成 QQ 农场式「按阶段催熟」 + 堆肥概率产出
//   【用户原话】
//     「这个施肥感觉也有问题……刚把幼苗种上去, 立马就自动少了一份肥」
//     「我觉得吧, 这个肥是不是改成每个阶段施一次啊? ……然后也不增加产量了,
//         QQ农场施肥是增加什么? 减少成长时间? 你搜一下我们重新想一下」
//     「普通/高速/极速 每个阶段用一次普通肥」+「概率用 B, 有机肥不能那么容易出, 必须稀有」
//     「双份暴击你要做在堆肥投料的时候要告知用户, 不然都不知道可以多投料, 保底也做」
//     「堆肥这个事既然加上了暴击和保底玩法, 就可以也让 AI 参与进来」
//   【QQ 农场真实规则(查证)】6 阶段 / 每阶段只能用 1 次 / 普通-1h 高速-2.5h 极速-5.5h /
//     有机肥无限催熟 / 只作用于当前阶段 / 【不增产】/ 施过肥的土颜色更深。
//   【做了什么】
//   ① 肥料 4 种: fert_normal(-15%) / fert_fast(-35%) / fert_rapid(-60%) / fert_organic(阶段直接结束)。
//      每种肥在每个坑的【每个阶段】各 1 次, 有机肥不限次数。
//   ② 施肥不再增产: plotRowYield 去掉 fert 加成; 改成 row.stageTimeCut(已扣小时) +
//      row.fertUsed{阶段:[肥key]}, plotSlotState 用 effStageHours = stageHours - stageTimeCut。
//   ③ 库存 key 迁移: 开库时 fert_general 1:1 转成 fert_normal (migrateLegacyFert)。
//   ④ 开局白送 14 份普通肥 (花箱 8 坑 + 菜畦 6 坑)。
//   ⑤ 堆肥概率产出: 普通70/高速20/极速8/有机2; 12% 双份暴击; 连续 10 次没出极速/有机
//      → 下一炉必出极速。投料时就掷好存进 compost.pending, 取肥只是领取。
//   ⑥ 堆肥面板显示概率表 + 暴击 + 保底进度; 取到什么会弹提示。
//   ⑦ AI 能参与堆肥: 家具 interactions 加 compost_add / compost_collect,
//      room-compost.js 加 onFurnitureAction, RoomScene 挂第 ④ 个模块。
//   ⑧ 面板交互: 选一种肥 → 点坑施肥 (空坑仍是种植); 「全部施肥」按钮施所有能施的坑。
//   ?v= bump: index.html room-host 0.4.15->0.4.16、room-proactive 0.3.3->0.3.4;
//            room-sandbox/index.html room-flowerplot 0.2.4->0.2.5、room-compost 0.1.0->0.1.1、
//            room-vegplot 0.3.2->0.3.3; room/main.js RoomServiceClient store14->store15;
//            garden/initial-state.json (堆肥小屋 interactions) 需要 bump → 见下面 v= 号。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件 + garden-store/garden-catalog/RoomScene 都在预缓存清单里。
//   验: _reports/probe_fert_v2.mjs。

// v0.2.323.0 (2026-12-23) —— 鱼塘 (钓鱼)
//   【用户原话】
//     「要不咱们把鱼塘做了再推？」
//     「有没有什么钓鱼游戏可以参考规则的？」
//     「AB式AI能玩吗？几秒钓一条鱼也太简单了，都这样钓鱼佬就不至于钓到大鱼满城炫耀了」
//     「人类用户就看影子下杆，AI 直接等够时间看概率？那这个钓到鱼的概率不能太大了，
//       普通鱼也只能有 50 概率才行」+「人类钓直接看收杆技巧，收得准就有，收不准就没有」
//     「那个 5-10 秒的等待时间也太短了，至少 20 秒起」
//     「面板里最好给人类用户写个玩法说明，不然会懵逼的」
//     「鱼池的图呢？我都没看见鱼池怎么调」→ 已放好 (garden-fish-pond-1, 用户调完的 1802,1321, scale 0.56)
//   【玩法】(学动物森友会: 看鱼影 → 抛竿 → 等咬钩 → 3 秒内收竿)
//     · 水面每 5~10 秒冒鱼影, 同时最多 2 个
//     · 影子四档: 小影(鲫鱼, 20~40 秒) / 中影(鲤鱼·鲶鱼, 40~90 秒) /
//       大影(鲈鱼·鲷鱼, 90~180 秒) / 特大影(金枪鱼, 3~6 分钟)
//     · 咬钩后 3 秒窗口, 收早/收晚鱼跑 —— 人类靠时机, 不看概率
//     · AI 按影子稀有度掷成功率: 50% / 35% / 22% / 10%, 每塘 5 分钟一竿
//     · 时段生效: 鲶鱼·金枪鱼夜里, 鲈鱼清晨/傍晚, 鲷鱼中午
//     · 大影/特大影 → 弹卡片 + 房间播报 + 本塘纪录 (用户要「满城炫耀」)
//   【鱼影怎么画】不用美术素材 —— 面板里纯 DOM 画 (椭圆鱼身 + 三角尾巴 + 摆动动画),
//     四种影子只有大小/时长不同。以后想换风格只改 CSS。
//   【数据】GardenDB 升 v4 新增 ponds 表; fishLog 记每次渔获。
//   ?v= bump: index.html room-host 0.4.16->0.4.17、room-proactive 0.3.4->0.3.5;
//            room-sandbox/index.html 新增 room-fishpond.js 0.1.1;
//            room/main.js RoomScene pose107->pose108、RoomServiceClient store15->store16;
//            RoomScene initial-state.json v=71->72 (鱼池/花箱/秋千/花瓶新摆位)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件 + garden-store/garden-catalog/RoomScene 都在预缓存清单里。
//   验: _reports/probe_fishpond.mjs。

// v0.2.324.0 (2026-12-23 晚上) —— 钓鱼改版: 主战场搬到鱼池本体 + 1 秒窗口 + 淡黑影
//   【用户原话】
//     「你收竿就写收竿，写什么会吓跑」
//     「还有我觉得这钓鱼是盯着面板玩吗？不是盯着鱼池玩吗？」
//     「增加一点难度，三秒时间太长了，对于人类来说只要盯着的就不会空竿，
//       整个一秒收竿就行了，这样才有概率钓不到鱼」
//     「还有那个鱼影看着太扯淡了，能不能搞真实一点，那种淡淡的黑影」
//   【改了什么】
//     · 收竿按钮就写「收竿」—— 不写「(会吓跑)」。
//     · 钓鱼主战场从【面板】搬到【鱼池本体】: 鱼影画在花园鱼池的水面上 (Phaser 图层),
//       点水面抛竿; 咬钩时池子上方冒「咬钩了! 快收竿!」; 1 秒内点水面 = 收竿。
//       面板退居辅助 (只报数值 + 本塘纪录 + 最近渔获), 点石头还是照旧弹面板。
//     · 咬钩窗口 3 秒 → 1 秒 (garden-catalog.js FISHING.biteWindowMs 3000->1000)。
//     · 鱼影改成水面上一团淡黑的鱼形影子 (椭圆身 + 摆尾), 不再用蓝灰渐变。
//   【水面几何】鱼池贴图 back.png (900x1323) 实测: 中心 (0.5233, 0.5026),
//     半径 (0.3856, 0.4331) —— 贴图比例, 每帧从 sprite 重算, 鱼池挪了也不跑偏。
//   【新增钩子】RoomScene.onFurnitureTap(furnitureId, worldPoint) —— 家具点击先问模块
//     要不要自己处理 (鱼塘接了: 点水面钓鱼; 点石头不接 → 照旧弹面板)。
//     RoomScene 还挂了 RoomFishPond.onRoomReady / onRoomCleanup / tick。
//   ?v= bump: index.html room-host 0.4.17->0.4.18、garden-catalog 0.5.0->0.5.1、
//            garden-store 0.6.0->0.6.1;
//            room-host.js 里 SANDBOX_URL ?v=0.1.1->0.1.2;
//            room-sandbox/index.html 里 room-fishpond.js 0.1.1->0.2.0、main.js pose117->pose118、
//            garden-catalog 0.5.0->0.5.1、garden-store 0.6.0->0.6.1;
//            room/main.js 里 RoomScene pose108->pose109。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件都在预缓存清单里。
//   验: _reports/probe_fishpond.mjs + _reports/probe_fishpond_scene.mjs。

// v0.2.325.0 (2026-12-23 晚) —— 鱼影会在池里游了
//   【用户原话】「我这个鱼池黑影是静止的吗，不能游动的吗」+「不是旋转，是在池里移动」
//   · 鱼影不再钉在出生点: 以库里的基准点为中心, 叠两个不同频率的正弦
//     (x 11 秒一圈 / y 13.7 秒一圈) → 李萨如轨迹, 不像绕圈那么机械。
//   · 幅度按「离水边至少留 5%」夹紧, 所以鱼影刷在哪个位置都不会游到石头上。
//   · 身体不旋转 (用户明确说不是旋转), 只有尾巴继续摆。
//   · 抛竿时浮漂落在【鱼影此刻游到的位置】, 不是库里的基准点。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.0->0.2.1。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html 在预缓存清单里。
//   验: _reports/probe_fishpond_scene.mjs 23/23 (新增 shadow_moves / shadow_stays_in_water)。

// v0.2.326.0 (2026-12-23 晚) —— 钓鱼改「耐心游戏」+ 鱼影随机转向
//   【用户原话】
//     「还是很容易就钓到了，话说我这个鱼池黑影是静止的吗，不能游动的吗」
//     「不是旋转，是在池里移动」
//     「一直头朝着一个方向移动，可以偶尔让它随机转向移动吗」
//     「其实我觉得吧，把提示去掉，让浮漂动得明显一点，然后加一点钓上来的概率算了，
//       这个钓鱼本来就是耐心游戏」
//   【改了什么】
//     ① 删掉「咬钩了! 快收竿!」那行大字 —— 只看浮漂动才知道咬钩。
//     ② 浮漂咬钩时: 沉 18px + ~3.5Hz 上下抖 8px + 两圈扩散水花 (原来只沉 12px, 看不出来)。
//        等待时只轻轻上下浮 2px, 不误导。
//     ③ 收准了也**不是必中**: 按影子档位掷 humanRate ——
//        小影 92% / 中影 82% / 大影 68% / 特大影 45%。失败 reason = 'slipped'(脱钩)。
//     ④ 鱼影游动改成「朝向 + 速度 + 偶尔随机转向」:
//        每 3.5~9 秒随机换朝向, 撞到水面边就夹回来掉头 —— 不再是一条直线游到底。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.1->0.2.2;
//            index.html + room-sandbox/index.html 里 garden-catalog 0.5.1->0.5.2、
//            garden-store 0.6.1->0.6.2。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件都在预缓存清单里。
//   验: probe_fishpond.mjs 37/37、probe_fishpond_scene.mjs 26/26。

// v0.2.327.0 (2026-12-23 晚) —— 钓鱼再调: 概率下调 + 等待统一 30~60 秒
//   【用户原话】
//     「概率改一下，小影 70%、中影 60%、大影 50%、特大影 20%。脱钩时提示『脱钩了…』。
//       然后既然有了概率，我觉得让人类一动不动的盯屏幕时间太长了不太好，
//       那就改成 30 秒到一分钟之间，盯久了没提示会没耐心的」
//   【改了什么】
//     · humanRate: 92/82/68/45 → **70/60/50/20**。
//     · 等待区间: 原来四档各不同 (20~40 / 40~90 / 90~180 / 180~360 秒)
//       → **四档统一 30~60 秒**。档位现在只决定「鱼种池 + 成功率」, 不再决定等多久。
//       (没提示干瞪眼等 6 分钟太熬人 —— 用户明确说盯久了没耐心)
//     · 脱钩提示就是「脱钩了…」(上一版已经是这个文案, 确认一致)。
//     · 面板玩法说明 / 状态文案 / AI 提示词 (room-host / room-proactive) 全部同步。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.2->0.2.3;
//            index.html 里 garden-catalog 0.5.2->0.5.3、garden-store 0.6.2->0.6.3、
//            room-host 0.4.18->0.4.19、room-proactive 0.3.5->0.3.6。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件都在预缓存清单里。
//   验: probe_fishpond.mjs 37/37、probe_fishpond_scene.mjs 26/26。

// v0.2.328.0 (2026-12-23 晚) —— 鱼影会跟着游动方向转头
//   【用户原话】「对了，鱼影的轨迹是在改变了，但头没转向啊，让它时不时的转头行吗？
//     现在是一直横着的」
//   · 上一版鱼影的身体是【水平画死】的 (fillEllipse 画不出旋转), 只有位置在动。
//   · 改成整条鱼按【游动方向】转: fillRotEllipse (多边形拼旋转椭圆) 画鱼身,
//     尾巴也跟着转 + 左右摆。
//   · 朝向必须用【世界坐标】算: 水面是竖椭圆, u/v 尺度不同, 直接拿 dir 当角度
//     会让鱼头往斜上方偏 → face = atan2(sin(dir)*0.85*ry, cos(dir)*rx)。
//   · 再叠一个缓慢的左右摆头 (±0.26 弧度, ~2 秒一个来回) → 像在找食, 不是一根横线平移。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.3->0.2.4。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html 在预缓存清单里。
//   验: _reports/probe_fish_face.mjs (连拍 5 帧量主轴角度, 跨度 76° → 确实在转头)。

// v0.2.329.0 (2026-12-23 晚) —— 鱼影刷新节奏: 一条鱼游久一点再换品种
//   【用户原话】
//     「每次只刷新一条鱼吗？收竿的时候是点鱼池哪里都可以，还是只能点浮漂？
//       大小鱼过多长时间刷新品种」
//     → 问卷回答: 「就 1 条」/「水面任意位置都行」/「一条鱼还是游久一点再换品种嘛」
//   【改了什么】
//     · maxShadows 2 → **1**(配置本来写了 2 但补影逻辑只补「完全没影」, 一直是死值,
//       现在改成 1 让它名副其实)。
//     · respawnMs 5~10 秒 → **30~60 秒**: 上一条被钓走/跑掉/超时游走后,
//       要等 30~60 秒才补下一条 —— 一条鱼能游挺久, 不是刚冒出来就换品种。
//     · 实现位置: room-fishpond.js 场景侧 (hadShadow + respawnNotBefore)。
//       store.ensureShadow 是「没影就补」, 不自己计时, 所以间隔只能在场景侧做。
//       判定用「上一帧有影、这一帧没影」→ 才启动间隔; 刚进房间(本来就没影)还是立刻补,
//       不然进花园要干等半分钟。
//     · 收竿点击范围不变: 水面任意位置都算 (用户确认保持)。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.4->0.2.5;
//            index.html + room-sandbox/index.html 里 garden-catalog 0.5.3->0.5.4、
//            garden-store 0.6.3->0.6.4。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件都在预缓存清单里。
//   验: probe_fishpond.mjs 37/37、probe_fishpond_scene.mjs 29/29、
//       probe_fish_face.mjs PASS (跨度 65°)、check_pond_play.mjs 6/6。

// v0.2.330.0 (2026-12-23 晚) —— 一条鱼游 3 分钟 + 走了之后隔 20~40 秒再来
//   【用户原话】
//     「上一条被钓走/跑掉/超时游走后，要让这条鱼游够 30~60 秒才补下一条。
//       我说的不是鱼出现的间隔，是一条鱼，比如现在游的小鱼，
//       会在池子里游多长时间才会变成别的鱼」
//     「鱼游完时间也可以间隔 20-40 秒再出现别的鱼」
//   【改了什么】
//     · shadowLifeMs 30 秒 → **3 分钟**: 一条鱼在池里游 3 分钟才走
//       (原来 30 秒, 刚看清是什么鱼就没了)。
//     · respawnMs 30~60 秒 → **20~40 秒**: 上一条游走后空 20~40 秒,
//       再来一条新的(重新随机品种/大小)。
//     · 到点仍然是【游走消失】, 不是原地换品种 —— 用户说的是
//       「鱼游完时间也可以间隔 20-40 秒再出现别的鱼」。
//     · 面板玩法说明同步。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.5->0.2.6;
//            index.html + room-sandbox/index.html 里 garden-catalog 0.5.4->0.5.5、
//            garden-store 0.6.4->0.6.5。
//   ⚠️ CACHE_VERSION 必须 bump: 上面所有文件都在预缓存清单里。
//   验: probe_fishpond_scene.mjs 30/30 (新增 shadow_life_3min / respawn_20to40s)。

// v0.2.331.0 (2026-12-23 晚) —— 面板上不写脱钩概率
//   【用户原话】「那个面板里面脱钩概率就不要写了」
//   · 面板「怎么玩」里那行「收准了也偶尔会脱钩: 小影 70% / 中影 60% / 大影 50% / 特大影 20%」删掉。
//   · 状态文案里「影子越大, 鱼越值钱, 也越容易脱钩」也去掉, 只留「影子越大, 鱼越值钱」。
//   · 概率本身不变 (代码里照旧 70/60/50/20), 脱钩时那句「脱钩了…」也保留
//     (用户上一轮明确要这个提示)。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.6->0.2.7。
//   ⚠️ CACHE_VERSION 必须 bump: room-sandbox/index.html 在预缓存清单里。
//   验: probe_fishpond_scene.mjs 30/30。

// v0.2.332.0 (2026-12-23 晚) —— 抛竿点击范围缩小 (点石头不再抛竿)
//   【用户原话】「点岸边的石头（左边那个大石头也会抛竿）而不是出面板,
//                你把抛竿的点击范围缩小一点, 稍微比石头范围小一圈, 不然老是误点」
//   · 之前判定「点的是不是水面」用的是 back.png 里水面【外接矩形】算出来的椭圆 ——
//     那个椭圆边上把岸边的石头 (尤其左边那块大石头) 也圈进去了 → 点石头也抛竿。
//   · 改成【运行时把鱼池贴图的像素读出来, 按颜色挑出真正的水】做一张掩膜:
//     石头 / 草 / 泥土都不在掩膜里 → 点它们 handleTap 返回 false,
//     RoomScene 照旧弹面板 (看纪录), 不会误抛竿。
//   · 掩膜再内缩一圈 (MASK_INSET=2 掩膜像素 = 8 贴图像素) ——「比石头范围小一圈」。
//   · 掩膜建不起来时退回「缩小到 0.85 的椭圆」, 不至于整个点不了。
//   · 贴图本身没改 → 不用改 furniture-manifest.json。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.2.7->0.3.0;
//            room-host.js 0.4.19->0.4.20 (SANDBOX_URL ?v= 0.1.2->0.1.3);
//            index.html 里 room-host.js ?v= 0.4.19->0.4.20。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: probe_pond_castarea.mjs 23/23 (新增: 掩膜建起来 / 石头点不到 / 点水面能抛竿);
//       probe_fishpond_scene.mjs 30/30。

// v0.2.333.0 (2026-12-23 晚) —— 鱼影不再游到岸边的石头上
//   【用户原话】「鱼也经常游到石头上还在游」
//   · 鱼影游动的范围还是老椭圆 (比真水面宽) → 鱼游到岸边的石头上。
//   · 改成用【水面掩膜的离岸距离】(倒角距离变换) 来约束:
//     鱼身中心必须离岸 >= 余量 (身子 + 外圈淡影 + 尾巴都得在水里),
//     撞岸就退回来 + 换个方向 (贴着岸滑过去, 不会原地打转)。
//   · 出生点落在石头上 (老坐标) → 出生时拉回水里。
//   · 余量有上限 (39 掩膜像素): 池子就那么大, 特大影整条塞进去只剩一条细缝,
//     它会一直撞岸 → 给个上限让它还能游得开 (尾巴偶尔擦到岸, 约 3% 的时间)。
//   · 贴图本身没改 → 不用改 furniture-manifest.json。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.3.0->0.4.0;
//            room-host.js 0.4.20->0.4.21 (SANDBOX_URL ?v= 0.1.3->0.1.4);
//            index.html 里 room-host.js ?v= 0.4.20->0.4.21。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: probe_pond_fish_stays.mjs 24/24 (四档鱼各连游 3 分钟, 身子/头全程在水里),
//       probe_fish_face.mjs PASS (角度跨度 116 度, 方向变化 5/11 —— 不再原地打转),
//       probe_pond_castarea.mjs 23/23、probe_fishpond_scene.mjs 30/30、
//       probe_fishpond.mjs 37/37、check_pond_play.mjs 6/6。

// v0.2.334.0 (2026-12-23 晚) —— 鱼池可以种碗莲了
//   【用户】「我想再在鱼池里种点碗莲」→ 用户画了 5 个品种 (绛云映日/金凤秀色/秦淮彩灯/
//   水墨丹青/人面桃花) + 幼叶/中叶两张共用图。
//   · 入口: 面板里「种碗莲」按钮 → 选品种 → 点水面种下 (岸边种不上)。
//     再点按钮取消; 不种的时候点水面还是抛竿。
//   · 生长: 3 段 (幼叶 24h → 中叶 24h → 开花 24h, 共 72 小时), 靠 plantedAt 现场算,
//     关页面照长。幼叶/中叶所有品种共用贴图, 只有开花图按品种。
//   · 最多 5 朵 (用户: 「那个池子放五朵的坑位没问题」)。
//   · 位置存【水面椭圆归一化坐标】, 鱼池挪了/缩放了不会跑偏; 跟已有碗莲太近会拦。
//   · 碗莲画在鱼影【上面】(它浮在水面, 鱼在水下游) —— 不挡钓鱼。
//   · 开花了能「摘花」, 没开能「拔掉」(种错位置可以改)。
//   · 新增 lotus 表 (GardenDB v5) + LOTUS 品种表 (garden-catalog)。
//   · 贴图: room/assets/room-v2/game/furniture/lotus/*.png (8 张), 已登记 manifest。
//     贴图按【植物主体宽度】归一化 (幼叶 120 / 中叶 160 / 开花 200 像素) ——
//     贴图宽度里大部分是透明的 (幼叶只有 31% 是植物), 按贴图宽度缩放会太小。
//   · 品种 6 个: 绛云映日 / 金凤秀色 / 秦淮彩灯 / 水墨丹青 / 人面桃花 / 故园旧梦
//     (故园旧梦 = 用户亲手刨土烫土种出来过、后来被人偷走、现在连品种都没有了的那个)。
//   ?v= bump: room-fishpond.js 0.4.0->0.5.1、garden-catalog 0.5.5->0.6.1、
//            garden-store 0.6.5->0.7.0、room-host 0.4.21->0.4.23 (SANDBOX_URL 0.1.4->0.1.6)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: probe_lotus.mjs 28/28。

// v0.2.337.0 (2026-12-23 晚) —— 摘下来的碗莲花能进插花系统
//   【用户】「这个碗莲也可以收获吧？也进插花系统」
//   · 开花了摘花 → 库存 +1 朵 flower_lotus_* (cat = 'flower') → 插花系统自动能选
//     (插花是按 cat === 'flower' 从库存里列花材的, 不用改插花面板)。
//   · 没开花「拔掉」→ 不给花材 (只是把位置腾出来)。
//   · garden-catalog 新增 LOTUS_FLOWERS (6 条花材, 只进 ITEMS, 不进 CROPS ——
//     花箱里种不了碗莲, 它只在鱼池里长)。
//   · room-vase 的 EN 映射加 6 个碗莲英文名 (写进生图提示词)。
//   ?v= bump: garden-catalog 0.6.1->0.6.2、garden-store 0.7.0->0.7.1、
//            room-vase 0.1.1->0.1.2、room-fishpond 0.5.1->0.5.2、
//            room-host 0.4.23->0.4.24 (SANDBOX_URL 0.1.6->0.1.7)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: probe_lotus.mjs (加了摘花得花材 / 插花能选的用例)。
//
// ── v0.2.338.0: 鱼塘种植模式不再挡死面板和钓鱼 + 手动退出入口 ──
//   用户 2026-12-23 试玩报:
//   「选了种碗莲, 种了五颗以后, 再点水面显示池子满了, 但再点石头想看看面板,
//     居然提示我要种在水里, 岸边种不上, 关键是我都种完了, 这是不打算让我再开
//     面板了吗? 鱼也莫法钓了, 应该有个结束种花状态的区分吧」
//   「万一用户不想种满5棵呢? 就不能安排一个手动退出?」
//   · 种植模式下点【岸边/石头】→ 不再拦, 让 RoomScene 照旧弹鱼塘面板。
//   · 种满 5 朵 → 自动退出种植模式 (不然钓鱼被挡死)。
//   · 场景里加一条「种碗中 · 点水面种」+【完成】按钮 → 随时手动退出,
//     不用非开面板不可。面板按钮文案「取消种植」→「完成种植」。
//   ?v= bump: room-fishpond 0.5.2->0.5.3、room-host 0.4.24->0.4.25
//            (SANDBOX_URL 0.1.7->0.1.8)。
//   ⚠️ CACHE_VERSION 必须 bump: room-fishpond.js / room-host.js /
//     room-sandbox/index.html 都在预缓存清单里。
//   验: probe_lotus.mjs 39/39 (含自动退出/点石头弹面板/退出条用例) +
//        probe_pond_castarea 23/23、probe_pond_click_e2e 8/8、
//        probe_pond_fish_stays 22/22、probe_fishpond_scene 30/30、
//        probe_fishpond 37/37、probe_fish_face PASS、check_pond_play 6/6。
//
// ── v0.2.339.0: 「种碗中」退出条挪进画布里, 别压住底部聊天框 ──
//   截图验收时发现: 退出条原来是 fixed 到 body 底部 → 正好压在相机滑块 /
//   建造模式 / 聊天输入框那一行 (手机上直接挡住打字框)。用户反馈过
//   「别做多余的东西挡路」, 这里改成挂进 #room-game (画布容器,
//   position:relative) 里, absolute 贴【画面内】底部, 不碰页面底部 UI。
//   ?v= bump: room-fishpond 0.5.3->0.5.4、room-host 0.4.25->0.4.26
//            (SANDBOX_URL 0.1.8->0.1.9)。
//   ⚠️ CACHE_VERSION 必须 bump: room-fishpond.js / room-host.js /
//     room-sandbox/index.html 都在预缓存清单里。
//   验: probe_lotus.mjs 39/39 + 截图 shot_lotus_bar.mjs (退出条在画布内底部)。

//   验: probe_lotus.mjs 39/39 + 截图 shot_lotus_bar.mjs (退出条在画布内底部)。
//
// ── v0.2.340.0: 宠物话术治雷同 + 不再命令它汇报位置 ──
//   用户 2026-12-23 报:
//   「那个宠物的后台话术每次都非常非常雷同, 而且很神的是它明明刚转移到
//     一个地方, 必然要问一句我能去,,,(别的地点)吗? 这个宠物发言提示词
//     有暗示它什么话术套路吗」
//   「让它换地方是换地方, 但说什么别规定, 想说什么说什么」
//   「可以暗示一句爸爸妈妈刚才聊天聊了什么事, 它可以发表一点意见」
//
//   【根因一】room-pet-proactive.js petRoomContext() 里有一句每轮都在的硬命令:
//     「- 回话的时候说清楚: 你现在在哪、能去哪儿、能跟什么东西互动。」
//     配合上面「这间屋子一共有这些房间（哪间你都能去）」的全屋清单
//     → 模型每轮都被要求汇报"能去哪儿" → 必然产出"我能去书房吗/我也想去看"。
//     → 删掉这句命令, 但【全屋房间清单/会做的动作/听指令】全保留
//       (用户 2026-12-13 要的「问它能不能去哪它答得出」靠这个, 删了就退回
//        「呆呆站在客厅一动不能动」)。
//
//   【根因二】完全没有内容去重, 只有「距上次说话 N 分钟」的时间门, 而巡视那条
//     还是 always=true 连时间门都跳过 → 输入几乎一样, 输出必然雷同。
//     → 新增 recentPetLines(): 从聊天记录里捞这只宠物最近说过的 4 条
//       (type==='pet_say' 且 senderName 是它自己), 塞进提示词当「废稿清单」,
//       明写「已经作废, 别再原样说一遍」。零新增存储。
//
//   【根因三】话题菜单 4 条并列 → 模型每轮都在这 4 条里挑 (几乎总挑第一条)。
//     → TOPIC_MENU 收敛成【一条暗示】「爸爸妈妈刚才聊的那件事, 你有想法就说一点」,
//       别的方向不再列。用户规矩 ① 仍然守着 (不许写说话示例)。
//
//   【顺带】巡视那条原来固定传 event:'idle' → 提示词里多一行「一个人在窝里待着」,
//     可它这会儿在花园/书房, 自相矛盾。改成传空串 = 这次不写「刚发生什么」;
//     patrolTick 不传 event 时仍回落 idle (speakOnWake 那条靠它)。
//
//   ?v= bump: pet-speech 0.1.4->0.1.5、room-pet-proactive 0.2.7->0.2.8。
//   ⚠️ CACHE_VERSION 必须 bump: 这两个文件都在预缓存清单里。
//   验: tests/pet-speech.test.cjs 170/170 (新增 3 节: 废稿清单 / recentPetLines /
//       「不许再命令它汇报位置」)。
//
// ── v0.2.341.0: 秋千双人图放大 (0.270 -> 0.310) ──
//   用户 2026-12-23:「最后再帮我把秋千上的双人同坐小人图改大一点点, 现在看着
//   还是有点小」
//   · 只改 action-pack.json 里 furniture:"swing" 那一条的 transform.scale
//     0.270 -> 0.310 (+15%), 沙发那条 (0.3554) 一个字没动。
//   · y=12 不动 —— 缩放锚点是 origin(0.5,1) 底部中心, 底部位置不变, 只是往上长。
//   · 怎么定的: 出了 4 档并排对比图 (0.270 / 0.290 / 0.310 / 0.340) 让用户挑,
//     他选 0.310 (图里人坐着刚好填满座椅, 不贴扶手)。
//   ?v= bump: main.js action-pack pose41->pose42。
//   ⚠️ CACHE_VERSION 必须 bump: action-pack.json 在预缓存清单里。
//   验: _reports/shot_swing_scale.mjs (同一机位同一姿势, 只改 scale 出 4 档对比)。
//
// ── v0.2.342.0: 钓鱼面板删掉进度条 (钓鱼要的是惊喜) ──
//   用户 2026-12-23:「这个钓鱼面板里就不要用进度条告诉用户还有多长时间了,
//   钓鱼本来就是图一个惊喜」
//   · 删掉整个 .fp2-bar (CSS 三条 + DOM 创建 + append)。
//   · 连带删掉两处【文字剧透】—— 跟进度条是同一件事:
//       「鱼影是XX, 还要等 X 秒」→「鱼影是XX。」(不再报秒数)
//       「只剩 X 秒 —— 现在点水面收竿!」→「现在点水面收竿!」
//   · 删掉 progressPct() / updateProgress() / fmtMs() 三个只为进度条存在的函数;
//     轮询里「等待中更新进度条」那个 else 分支也没了 (阶段变了才重画)。
//   · windowMs() 保留 —— 咬钩窗口判定 (liveView) 还在用它。
//   ?v= bump: room-fishpond 0.5.4->0.5.5、room-host 0.4.26->0.4.27
//            (SANDBOX_URL 0.1.9->0.1.10)。
//   ⚠️ CACHE_VERSION 必须 bump: room-fishpond.js / room-host.js /
//     room-sandbox/index.html 都在预缓存清单里。
//   验: probe_fishpond 37/37、probe_fishpond_scene 30/30、probe_lotus 39/39、
//       probe_pond_castarea 23/23、probe_pond_click_e2e 8/8、
//       probe_pond_fish_stays 22/22、check_pond_play 6/6 + 面板截图确认没有进度条。
//
// ── v0.2.343.0: 钓的鱼能做菜了 (ANY_FISH 两处修复) ──
//   用户 2026-12-24 问:「钓的鱼能进冰箱做食材做饭嘛?」
//   查下来是「一半能一半不能」:
//     ✅ 能进冰箱 —— 收竿 addItem(fishKey) 直接进库存, 冰箱 CAT_ORDER 里就有 fish
//        (实测能看到「鲤鱼 x2」), 鱼不会坏 (整个库存系统没有保质期机制)。
//     ❌ 但一道鱼菜都做不出来 —— 菜谱里【早就写好三道鱼菜】
//        (清蒸鱼 / 鱼汤 / 糖醋鱼), 全被 recipeStatus 的「菜谱里至少要有一样
//        自己种的 (veg_/fruit_)」这条门槛挡住 → reason:'no_planted'。
//        鱼是 cat:'fish', isPlantedKey 不认它。ANY_FISH 那段注释还写着
//        「鱼还没实装, 先按『要有鱼』判」—— 鱼菜谱是提前占位的, 钓鱼做完后
//        这条规则没跟着改。
//   用户拍板:「鱼算主料, 直接能做」。
//
//   【改动一】ANY_FISH 命中 → plantedUsed.push('ANY_FISH') → 满足「有主料」门槛。
//     只放宽不收紧: 其它菜本来就有 veg_/fruit_, 判定不变。
//   【改动二·顺手抓到的真 bug】原来 ANY_FISH 只做【存在性检查】就 continue,
//     鱼压根没进 needMap → consume 不扣鱼 → 【白吃一条鱼】
//     (实测: 做完成蒸鱼, 库存里鲫鱼还是 1 条, 菜却 +1)。
//     现在按实际库存挑具体的鱼进 needMap, 数量不够就跨品种接着扣。
//
//   ⚠️ room-fridge.js 的 dishStatus() 本来就没有这道门槛 (只查 missing),
//     所以改之前是「冰箱显示能做, 真做却失败」两边不一致; 改完一致了。
//   ⚠️ cookFree() (AI 自由做菜) 本来就能用鱼 (它只要求库存里有这个料)。
//
//   ?v= bump: garden-catalog 0.6.2->0.6.3。
//   ⚠️ CACHE_VERSION 必须 bump: garden-catalog.js 在预缓存清单里。
//   验: _reports/probe_fish_to_cook.mjs 10/10
//     (清蒸鱼/鱼汤 ok、糖醋鱼仍缺鲤鱼、做菜扣掉鲫鱼、菜 +1、冰箱鱼栏清空)
//     + check_eol_all 0 问题、check_syntax 0 问题、no-duplicate-declarations 7/7。
//
// ── v0.2.344.0: 鱼池做成「家具交互」—— 点鱼池出菜单（钓鱼 / 种莲花）──
//   用户 2026-12-24:
//   「最后给鱼池做个交互, 跟其他家具交互一个道理, 点鱼池出挥杆字样,
//     用户点击在鱼池旁用女娃钓鱼图, AI钓鱼出AI男娃图」
//   「我建议改一下名字, 点鱼池出两个选择, 一个钓鱼…另一个改名为种莲花, 点就弹菜单」
//   「我点挥杆没看见女娃的钓鱼图」
//
//   【素材】用户画的两张 (都自带折叠椅 + 鱼竿, 朝右, 透明底):
//     room-mcp-kit/local-assets/tangtang/用户女娃钓鱼.png   -> assets/owner/poses/fish.png
//     room-mcp-kit/local-assets/沈清越/AI男娃钓鱼.png        -> assets/companion/poses/fish.png
//
//   【根因: 贴图没预载】RoomScene 有个动作贴图白名单
//     ["sit","sit_floor",...,"cook","water"] —— 新加的 fish 不在里面,
//     于是这张图压根没 load 进 textures → 菜单点得出来、人走得过去、就是没图。
//     修法: 白名单加 "fish"。⚠️ 以后加动作贴图必须同步这个数组。
//
//   【玩法改动】
//   · 鱼池去掉 openPanel (原来点它直接弹面板, 走不到操作菜单),
//     改成 interactions: ["fish","fishpond"] + 走 showFurnitureActions。
//   · 菜单两项: 「钓鱼」(fish) / 「种莲花」(fishpond)。
//     「种莲花」在 performInteraction 里被特殊处理成「开面板」—— 它不是动作。
//   · 用户点「钓鱼」→ 女娃走到岸边坐下 + 摆钓鱼图 + 自动抛竿 (onFurnitureAction)。
//   · AI 自己决定钓 → 服务端推 active_furniture_id=fish-pond + interaction=fish
//     → applyRemoteState → executeFurnitureAction → 男娃摆他自己的钓鱼图。
//     ⚠️ 用户点菜单【指挥不动男娃】(他的状态由 AI 服务管, applyRemoteState 会
//        把本地 pendingInteraction 清掉) —— 这是原有架构, 不是 bug。
//   · 点水面不再直接抛竿 (那是上一版的行为), 现在必须先点「钓鱼」。
//     已经在钓时, 点水面仍然收竿 (玩法核心保留)。
//
//   【槽位】鱼池两个槽位 (一个槽位只能坐一个人):
//     fishBank      (owner)      anchor (-267, -251) scale 0.28  ← 用户在调参页自己拖的
//     fishBankBack  (companion)  anchor (-229, -420) scale 0.28  ← 用户在调参页自己拖的
//     另加 actionAnchors.fish 兜底 —— 服务端推的 slot_id 对不上时也能摆姿势。
//     ⚠️ 用户 2026-12-24 原话:「女娃坐的位置太靠下了, 你干脆搞个调试页让我自己挪
//        位置和大小」→ 做了 _reports/fish_tuner.html (拖滑条实时改 + 存 JSON)。
//        踩到的坑: ① 相机被 RoomScene 初始化覆盖 → 要连着设好几次;
//                 ② 男娃摆不住 —— executeFurnitureAction 会顺带触发
//                    RoomFishPond.onFurnitureAction (runFurnitureSideEffect),
//                    于是摆个姿势就真去 aiFish() 了, 被 cooldown 挡住;
//                    再加上 applyAuthorityCharacter 每几百毫秒把他推回 idle。
//                    调参页里这两个都要临时屏蔽 + 加守护定时器。
//
//   ?v= bump: RoomScene pose109->pose110、main.js pose118->pose119、
//            room-fishpond 0.5.5->0.5.6、room-host 0.4.27->0.4.28
//            (SANDBOX_URL 0.1.10->0.1.11)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: _reports/diag_fish_pose.mjs (贴图已加载 1239x1270 / 女娃 fishing +
//       贴图 key 正确 + 372x381) + _reports/verify_comp_fish.mjs
//       (男娃 executeFurnitureAction 立刻读 = fishing + fish 贴图 + fishBankBack;
//        900ms 后被 applyRemoteState 推回 idle —— 预期行为, AI 那条路走服务端推送)。

//        踩到的坑: ① 相机被 RoomScene 初始化覆盖 → 要连着设好几次;
//                 ② 男娃摆不住 —— executeFurnitureAction 会顺带触发
//                    RoomFishPond.onFurnitureAction (runFurnitureSideEffect),
//                    于是摆个姿势就真去 aiFish() 了, 被 cooldown 挡住;
//                    再加上 applyAuthorityCharacter 每几百毫秒把他推回 idle。
//                    调参页里这两个都要临时屏蔽 + 加守护定时器。
//
// ── v0.2.345.0: AI 钓鱼改成「完整流程」—— 不再秒钓, 且不占塘 ──
//   用户 2026-12-24 追问:「那AI钓一次鱼不是秒钓？」
//   查下来确实是: 老 aiFish() 就是一次 Math.random() < aiRate 立刻出结果,
//   没有抛竿、没有浮漂、不等咬钩 (代码注释写着「AI 不会卡咬钩窗口」)。
//   用户选了:「改成完整流程（抛竿等咬钩）」+「不占，可以同时钓」。
//
//   【改动】新增 store.aiCast() / store.aiReel(), 用【独立字段 aiSession】,
//     跟玩家的 rec.session 彻底分开 —— 两边各钓各的, 互不阻塞。
//     · aiCast: 建 aiSession (biteAt = now + biteDelayMs), 【不清 shadow】
//       —— 玩家的鱼影要留着, 不然 AI 一抛竿用户就钓不成了。
//     · aiReel: 到 biteAt 后掷影子档位的 aiRate (小影 50/中影 35/大影 22/特大影 10),
//       中了 addItem + 写 fishLog(by:'ai'), 设 lastAiAt 起算 5 分钟冷却。
//     · 定时器放场景层 (tick 里 aiTick()), 不放 store。
//     · 场景多画一根【AI 的浮漂】(aiBobber), 跟玩家的 bobber 分开。
//   · 老 aiFish() 保留 (不需要「过程」的调用方还能用), 但小屋这条路已经不走它。
//   · 提示词同步: room-proactive 的 formatFishPondStatus 改成
//     「你（AI）抛竿后【也等咬钩】, 到点自动收竿…你和用户各钓各的, 互不占塘」。
//
//   ?v= bump: garden-store 0.7.1->0.7.2 (沙盒) / 0.6.5->0.6.6 (顶层)、
//            room-fishpond 0.5.6->0.5.7、room-proactive 0.3.6->0.3.7、
//            room-host 0.4.28->0.4.29 (SANDBOX_URL 0.1.11->0.1.12)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: _reports/probe_ai_fish_flow.mjs 11/11
//     (AI 抛竿建 aiSession / 不占玩家 session / 抛竿后鱼影还在 /
//      咬钩时间在 20~60 秒 / 玩家同时能抛 / 两个 session 共存 /
//      到点收竿清 aiSession / 玩家 session 没被动 / 记 lastAiAt /
//      鱼数变化符合中了+1或不变)
//
// ── v0.2.346.0: 做饭改成「走过去摆动作 → 弹面板选菜」+ AI 自己想菜谱 ──
//   用户 2026-12-24 两次澄清:
//   ①「那个自动做第一道菜我不喜欢, 要自己决定做什么菜」
//   ②「应该是选完做饭, 跟现在一样走过去播做饭那个动作, 然后弹菜单,
//      选食材做饭。我的意思是不太想让他按固定菜谱做菜, 像让他自己想菜谱」
//
//   【用户侧】room-cook.js 的 onFurnitureAction:
//     以前没指定菜谱时 = cookable().filter(ok)[0] 挑第一道直接做掉 (用户没参与决策)。
//     现在 = 弹冰箱那个面板 (库存分区 + 菜谱列表 + 「做一份」), 让用户自己点。
//     ⚠️ RoomScene 那边【不拦】—— 人照原有逻辑走过去、播 cooking 动作,
//        走到位后才调 onFurnitureAction, 那时才弹面板。
//        (我第一次改成「在 performInteraction 里拦掉、不走动」是理解错了, 已回退)
//
//   【AI 侧】room-proactive.js 的 formatCookStatus:
//     以前把「照着菜谱能做的」和 recipe 调用格式一起列出来 → 模型当然挑省事的
//     走固定菜谱 (等于照抄)。
//     现在【只给冰箱里有什么】+ 只做「自己配菜」一种调用格式,
//     并加一句「别老做同一道, 看冰箱里有什么就做什么」。
//     固定菜谱那条路代码里还留着 (用户点面板时用), 但不主动喂给模型。
//
//   ?v= bump: room-cook 0.2.0->0.2.1、room-proactive 0.3.7->0.3.8、
//            room-host 0.4.29->0.4.30 (SANDBOX_URL 0.1.12->0.1.13)。
//   ⚠️ CACHE_VERSION 必须 bump: 上面这些文件都在预缓存清单里。
//   验: _reports/probe_cook_panel.mjs 11/11
//     (点做饭 → 走了过去 + 摆 cooking 动作 + 弹面板 + 库存没变(没自动做) /
//      面板里点「做一份」→ 菜 +1 / AI 带 recipe 仍直接做 / AI 自由配菜也能做)
//     + formatCookStatus 实测: 不再出现「照着菜谱」和 recipe 格式, 只给冰箱清单。

// ── v0.2.347.0: 菜畦/花箱也做成「菜单化」—— 浇水 / 种植 ──
//   用户 2026-12-24:「那些种菜箱种花箱我觉得也要像鱼池一样规范一下, 做个交互弹窗,
//   植物渴了提示浇水, 然后点种植箱出浇水和种植选项, 点浇水播放AI和用户的浇水贴图
//   并浇水, 点种植才弹之前那个弹窗, 种收施肥什么的在面板里干」
//
//   【菜单】去掉 openPanel, 改成菜单两项:
//     「浇水」(water) → 走过去播浇水动作 + 真浇水
//     「种植」(plant) → 弹原来那个面板 (种收施肥都在里面)
//   ⚠️ interactions 仍然【保留全部】(water/fertilize/harvest/till/plant) ——
//     不然 AI 调 performInteraction 第一步就被 includes 检查挡掉、干不了活。
//     菜单只显示两项靠新字段 menuInteractions, showFurnitureActions 用它生成按钮。
//     (存档快照会覆盖回 interactions, 所以不能靠"少写几项"来隐藏)
//
//   【素材】用户画的女娃浇水图 -> assets/owner/poses/water.png (864x1152, 透明底)
//     男娃那张本来就有 (companion/poses/water.png, 1024x1536)。
//     两张都是竖长 + 底部贴边, 正好符合 free 通道「锚点在底边中点」的约定。
//
//   【顺手修的真 bug ①】动作一闪就没:
//     room-vegplot / room-flowerplot 的 onFurnitureAction 在 runFarmAction().then()
//     里立刻调 restoreActorFootAnchor —— 本地 IndexedDB 几毫秒就回来,
//     动作刚摆出来就被抹掉 (实测 immediate=watering, 700ms 后已 idle)。
//     改成延迟 1.4 秒再还原。
//
//   【顺手修的真 bug ②】INTERACTION_LABELS 里【根本没登记】
//     water/fertilize/harvest/till → 菜单上直接显示英文 "water"。已补中文名。
//
//   【没贴图的兜底】performInteraction 对「干活类」交互
//     (water/fertilize/harvest/cook) 即使角色没这个姿势也【放行】
//     —— 走过去把活干了, 只是不播动作。为什么: 女娃的浇水图是后补的,
//     之前没图时不能因此浇不了水。
//
//   ?v= bump: room-vegplot 0.3.3->0.3.4、room-flowerplot 0.2.5->0.2.6、
//            main.js pose119->pose120 (RoomScene pose110->pose111,
//            initial-state.json ?v=73->74)、room-host 0.4.30->0.4.31
//            (SANDBOX_URL 0.1.13->0.1.14)。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_plot_menu.mjs 13/13
//       (菜畦/花箱菜单只有「浇水/种植」/ 点种植弹对应面板 /
//        点浇水真浇上 needsWater->false / 菜单文案是中文不是英文)
//     + _reports/verify_water_pose.mjs 5/5 (女娃浇水贴图已加载 864x1152 /
//       动作 watering / 用自己的槽位 / 264x351)

// v0.2.348.0 (2026-12-24): 花箱的「渴了 / 可以收啦」场景浮标。
//   用户实测: 「菜箱子的菜渴了有提示, 花箱子的花渴了一概没有提示」。
//   菜畦一直有 setBubble('water'/'ready') 的场景浮标, 花箱只有面板里的文字,
//   站在花园里看花箱根本不知道它渴了。
//   做法: 花箱是 4 个【独立家具】(h1/h2/h3/v1), 每个各挂一个浮标容器
//   (holder 管位置 + inner 管上下浮动, tween 挂 inner 不挂 holder)。
//   优先级跟菜畦一致: 全熟 → 「可以收啦」, 否则有坑渴了 → 「该浇水啦」。
//   位置取「箱子顶边」和「最高那棵花」里更高的那个, 免得开花后埋进花里。
//   ?v= bump: room-flowerplot 0.2.6->0.2.7。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_flower_bubble.mjs

// v0.2.349.0 (2026-12-24): AI 钓鱼「看得见 + 知道」。
//   用户原话:
//     ①「他往那一坐, 也没有浮漂, 也不知道什么时候该收竿, 我站旁边看也看不出」
//     ②「鱼没钓到没有失败播报, 钓到了…AI 完全不知道他钓到鱼了, 还一直坐那钓」
//     ③「鱼跑了, 钓上来了什么的, 都给AI说一声」+「干脆水池上方弄个播报」
//   根因 (实测):
//     · AI 浮漂【一直在画】, 但落点写死 u=0.34~0.42 / v=0.56~0.66 ——
//       正好是池子【最下沿】, 一半压在岸边石头上, 加上只有 13px → 等于看不见。
//     · AI 那条路只发 room:notice (底部状态栏 1.4 秒小字), sceneNotice 从没被调用。
//     · AI 的上下文里【完全没有 aiSession / 上一竿结果】→ 它一直以为还在等鱼。
//   做法:
//     · pickAiBobber(): 落点改到水面【中上】(snapToWater 兜底), 咬钩前 1.4 秒开始抖。
//     · 池上播报条 (Phaser, depth 999999): 抛竿 / 咬钩了 / 钓到 / 鱼跑了,
//       左右上下都夹在可见范围内, 不被棕榈/栅栏挡。
//     · garden-store.aiReel 记 lastAiResult {hit,fishKey,name,size,showOff} 进塘记录;
//       room-proactive.formatFishPondStatus 把「你正在钓鱼 / 上一竿结果」写进 AI 的 prompt
//       —— 它知道这一竿结束了, 自然会发下一条指令, 人自己就起来了 (起身不硬掰)。
//     · AI 收完会自己 sayAs 说一句 (钓到一条鲤鱼。/ 唉，跑了。)。
//   ?v= bump: room-fishpond 0.5.7->0.5.8、garden-store 0.6.6->0.6.7 / 0.7.2->0.7.3、
//            room-proactive 0.3.8->0.3.9。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_ai_fish_feedback.mjs 15/15

// v0.2.350.0 (2026-12-24): 大鱼炫耀播报带【鱼图鉴】。
//   用户画了 3 张: 鲈鱼 / 鲷鱼 / 金枪鱼 (正好就是「大影 / 特大影」那三种会触发炫耀的)。
//   接入: furniture-manifest 加 v2-fish-tuna/-bass/-snapper
//        (furniture-manifest.json?v=furniture28->furniture29);
//        池上播报条左边放鱼图 (108px 高) + 右边文字, 金色边框;
//        玩家「大鱼」卡片里也放同一张图。
//   其余鱼 (鲫鱼/鲤鱼/鲶鱼) 没有图 → 只显示文字。
//   ?v= bump: room-fishpond 0.5.8->0.5.9、main.js pose121->pose122。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_fish_art.mjs

// v0.2.351.0 (2026-12-24): 花箱「开花做大一点」。
//   用户原话:「横向花箱里的花, 成熟植株也很小, 那个花开了就做大一点, 才好看嘛」。
//   根因: 所有阶段都用同一个 scale, 而贴图里开花只比幼苗大 280/220 = 1.27 倍
//        → 画出来几乎一样大, 花开到成熟还是小小一团。
//   做法: 按阶段给显示倍率 幼苗 1 / 小叶 1.05 / 大叶 1.12 / 开花 1.6。
//         sprite 原点是 (0.5, 1) = 土面, 放大往上长, 不扎进土里。
//         1.6 = 花开到箱沿之上、播报条还露得出来 (2.2 会把「可以收啦」挡住)。
//   播报条位置本来取「最高那棵花」, 所以花变大后它会自动跟着升高 (实测 y 421->388)。
//   ?v= bump: room-flowerplot 0.2.7->0.2.8。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_flower_bubble.mjs 14/14

// v0.2.352.0 (2026-12-24): 花箱开花倍率 1.6 -> 2.2 (用户亲手挑的档)。
//   用户原话:「我就喜欢第三副图的大小, 最大那副, 就用那个吧, 花看得清楚」。
//   播报条位置取「最高那棵花」, 花变大后自动跟着升高, 实测不会被挡。
//   ?v= bump: room-flowerplot 0.2.8->0.2.9。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_flower_bubble.mjs 14/14
//
// 2026-12-24 删 MyPhone + 新增占卜屋入口
//   · modules/myphone.js 整个文件删除, 首页第 1 页「联机」图标位改为「占卜屋」。
//   · 新增 modules/tarot-room.js + tarot-sandbox/ (占卜屋 iframe 沙盒)。
//   · 首页第 3 页删掉 Myphone 图标, 该位改为「联机」。
//   · 「偷看我的手机」(peek / view_myphone) 一并删除 —— 数据源 myPhone* 字段已不存在。
//   ?v= bump: tarot-room.js 0.1.0。
//   ⚠️ CACHE_VERSION 必须 bump, 否则旧 SW 会继续吐旧 index.html。

// v0.2.354.0 (2026-12-24): 做菜扣料修复 —— AI 报中文名/泛称也能扣对。
//   用户报:「冰箱里上午钓了一条鱼, 下午 AI 说去炖鱼, 炖了三次, 鱼还躺在冰箱里,
//           他选做饭没用鱼做菜, 还是做了根本没扣减食材? 厨余也没产生」。
//   根因 (实测): AI 报的是【中文名】(鲫鱼) 或【泛称】(fish), 不是 itemKey (fish_crucian)。
//     老逻辑只按 itemKey 查库存 → 查不到就当「买的」不扣 →
//       · 全是这种料时 usable 为空 → no_stock (什么都没发生: 鱼还在, 没菜, 没厨余)
//       · 混进一样真有的料时 → 菜做出来了, 但鱼一分没扣 (白做菜)
//   修复:
//     · cookFree 增加【名字/类别解析】(用户原话「库存名校验能不能宽松一点啊, 有那个字就算」):
//       ① itemKey 精确 (fish_crucian) → ② 中文名精确 (鲫鱼) → ③ 去品类前缀
//       → ④ 子串 (「一条鲫鱼」「鲫鱼一条」) → ⑤ 核心字 (「新鲜的鱼」含「鱼」→ 任意鱼)
//       → ⑥ 类别泛称 (fish/鱼/菜 → 任意有库存的该品类)。
//       多个命中时优先【有库存】的, 再优先【名字最长】的 (最具体)。
//     · 收紧一条: 图鉴里有、但冰箱里没有的料 = 缺料, 不再当「买的」
//       (否则 AI 报「鱼」而冰箱没鱼时会拿番茄做出一盘「炖鱼」= 凭空产菜)。
//       报的数量不够也判缺料 (报 2 条鱼只有 1 条 → 不做)。
//     · AI 只报菜名不报 ingredients → 判 no_ingredients, 不再去弹【给用户点的】面板。
//     · 记 lastCook 结果 (meta 表), 写进 AI 的上下文 —— 它知道自己上一道菜成没成,
//       不会一直重复同一句。
//   ?v= bump: room-cook 0.2.1->0.2.2、garden-store 0.6.7->0.6.8 / 0.7.3->0.7.4。
//   ⚠️ CACHE_VERSION 必须 bump。
//   验: _reports/probe_cook_fish.mjs 17/17

// v0.2.356.0 (2026-12-24): 占卜屋牌桌顶栏补「返回」按钮 ——
//   #tr-stage (z-index 40) 盖住了场景顶栏 #tr-top (z-index 20) 的返回键,
//   摊开牌之后点返回没反应 (点在遮罩上), 用户出不来。
//   修: #tr-stage-top 里加 #tr-stage-back, 和场景层返回一样 post tarot:close。
//   ?v= bump: tarot-sandbox/index.html 0.2.0->0.2.1。
//   ⚠️ CACHE_VERSION 必须 bump。
//
// v0.2.357.0 (2026-12-24): 占卜屋摊主外观 —— 设置面板 + Live2D 渲染 + 贴图上传。
//   用户原话: 「感情Live2d模型上传渲染等等什么都没做啊」
//   用户补充: 「齿轮按钮样式参考旅行社，位置不要太高，就安排在占卜屋里，
//             点击齿轮弹设置页，手机PWA顶部有时间栏，齿轮位置太高会被遮挡点不到」
//   改: tarot-sandbox/index.html (右下角齿轮 + 摊主设置面板 + 摊主渲染降级链)、
//       modules/cinema-storage.js (cinemaChars 加 tarot_reader slot, 不动主库版本)、
//       modules/tarot-room.js (沙盒 ?v= 0.2.1 → 0.3.0)。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.358.0 (2026-12-25): 占卜屋摊主人格拆分 —— 摊主改成独立的固定人设「塔罗师」。
//   用户原话: 「一个形象两人格不觉得分裂吗？…摊主不能是主聊天AI，只能是神秘陌生人」
//   问题: 之前是「一副形象两副声音」—— 解读用塔罗师人设, 转述又借聊天角色的人设。
//   改: 删掉整层「转述」(retell 第二次 AI 调用 + 气泡「XX说」块 + 聊天角色头像回退),
//       只剩一次调用 = 塔罗师本人的解读; 气泡和 TTS 念的是解读的第一段总述
//       (readingOpening, 宿主/沙盒同规则两份实现); 主聊天 prompt 的 tarotContext
//       里明说「塔罗师是另一个人, 不是你」。
//   ?v= bump: modules/tarot-room.js 0.2.0→0.3.0, tarot-sandbox/index.html 0.4.0→0.5.0。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.359.0 (2026-12-25): 占卜屋铁律校验 + 修一个更要紧的 bug。
//   【bug】宿主页面 (index.html) 从来没加载过 tarot-sandbox/data/*.js —— 那些脚本
//     只在沙盒 iframe 里跑。于是宿主拿不到 reading.js, 走的是残废兜底:
//     人设只剩一句话、只喂牌名和关键词 —— 8 条铁律、完整牌义、牌面意象、
//     占星对应、牌位语义全都没发出去。⇒ 真实 app 里的解读一直是"纯靠模型自由发挥"。
//     修: 宿主改成读同源 iframe 的 window (frame.contentWindow.TarotReading /
//     TarotDeck), 兜底也补成完整版 (测试盯着两份 READER_SYSTEM 不许漂)。
//   【新增】铁律校验器 validateReading (reading.js): 输出结构 / 每张牌逐位解读 /
//     牌位语义 / 正逆位讲反 / 牌义关键词命中 / 编牌 / emoji / 建议条数 / 免责声明。
//     宿主校验不过就把违规清单喂回给模型让它重写一遍 (最多一次), 沙盒抽屉顶部显示徽章。
//   ?v= bump: modules/tarot-room.js 0.3.0→0.4.0, tarot-sandbox/index.html 0.5.0→0.6.0,
//             tarot-sandbox 里的 4 个 js 加 ?v= (走 network-first, 改了立刻生效)。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.360.0 (2026-12-25): 占卜屋写主聊天时补 senderName。
//   之前解读那条消息没有 senderName → 聊天列表/群聊 prompt 都退回 chat.name,
//   看起来像是主聊天角色自己做的塔罗解读。现在解读记在「塔罗师」名下,
//   用户提问记在「我」名下 (跟 reading-room.js 的写法一致)。
//   ?v= bump: modules/tarot-room.js 0.4.0→0.5.0。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.361.0 (2026-12-25): 占卜屋从「问一次得一篇」改成【三方聊天室】。
//   用户拍板: 「占卜师同时接待我们两个人」—— 我和主聊天那个角色一起进屋。
//   · 输入框默认发给伊尔维斯 (占卜师); 开头写 @同伴名 才发给主聊天角色。
//   · 同伴走主聊天全套上下文 (人设/长期记忆/世界书/StyleSelfCheck) + 占卜屋 50 条上文。
//   · 每条都写进主聊天 (带 senderName + via:'tarot' 标记, 靠这个筛 50 条)。
//   · 人设: tarot-sandbox/js/persona.js (用户给的「伊尔维斯」身份卡)。
//     解读只抽【性格】当语气 + 硬约束禁止提设定/描写牌面变化; 校验器加 LEAK_WORDS。
//   · 塔罗师 API 独立: 占卜屋设置面板里选预设 (下拉 db.apiPresets), 存 localStorage;
//     不选就继承主槽位。不碰 API 设置页。
//   ?v= bump: modules/tarot-room.js 0.5.0→0.6.0, tarot-sandbox/index.html 0.6.0→0.7.0,
//            新增 tarot-sandbox/js/persona.js 进预缓存。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.362.0 (2026-12-25): 占卜屋 Live2D 皮套独立 + 全身站姿不挡牌桌。
//   ① 摊主原来读的是 getActiveModelIdForChat(chatId) —— 那是【聊天角色】的模型,
//      给聊天角色传皮套, 摊主就长成你角色的样子 (一个形象两副声音)。
//      改成独立 key: live2d.tarotReaderModelId (localStorage, 不碰主库版本)。
//   ② 全身站姿的皮套腿会压在牌桌上 → #tr-reader 下沿收到桌沿 + overflow:hidden
//      + 底部 mask 淡出, 看着像「站在桌后」。
//   ③ 每个模型构图不同 → 设置面板加「模型大小 / 上下位置」两个滑块,
//      存 live2d.tarotReaderScale / live2d.tarotReaderY。
//   ?v= bump: tarot-sandbox/index.html 0.7.0→0.8.0。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.363.0 (2026-12-25): 占卜屋「精灵伯爵」皮套内嵌成默认形象 + 桌子前景层。
//   用户给了新皮套 (assets/占卜屋/live2d/精灵伯爵/, 9MB) 和两张手画素材:
//     · 占卜屋背景.png (941x1672, 无桌无椅, 底部有星月地毯)
//     · 占卜屋桌子.png (1312x1199, 透明底, 摆在毯子上)
//   层级: 背景(0) → 皮套(8) → 桌子(12) → 聊天/气泡(17~20)。
//   新增 #tr-stage-wrap: 由 JS 摆到「背景图内容区」上, 桌子/人物用百分比定位,
//   竖屏 cover / 横屏 contain 两种裁切下都不会跑位。
//   数值是用户在 table_debug.html 上调出来的: 桌子 57.7/3.8/68, 人物 58.2/7.1/77, 缩放 1.2x。
//   加载器把 scale 锁在 0.42 上限, 所以 1.2x 通过 CSS transform 施加 (--tr-l2d-scale)。
//   ?v= bump: tarot-sandbox/index.html 0.8.0→0.9.0。
//   ⚠️ CACHE_VERSION 必须 bump。

// v0.2.364.0 (2026-12-25): 占卜屋「内嵌精灵伯爵皮套不渲染」修好 + 摊主外观状态机重构。
//   根因: loadReaderLook() 会被调两次 (初始化 + 收到 tarot:context), 第二次抬高 readerToken 后,
//        第一次 await 回来发现 token 对不上 → 掉进 showPlaceholder() → elReader.innerHTML=&#39;&#39;
//        → 把刚挂好的 canvas 冲掉。表现: 网络面板看得到 blob 请求 (模型确实挂上了), 画面上没人。
//   改法: 摊主外观改成「期望状态 + 幂等渲染」(readerWant / readerMounted / readerMountedId),
//        拿到想要的东西就直接 return, 不再靠 token 判断; showPlaceholder / showTexture 在
//        「已经有活的形象」时一律不碰 DOM。
//   顺带: 优先级改成 用户自选 Live2D → 用户上传贴图 → 内嵌皮套 → 占位
//        (以前上传贴图会触发 9MB 皮套下载, 传了图也看不见)。
//   沙盒加了 ?dbg=1 调试 HUD (只在带这个参数时显示), 平时不出现。
//   ?v= bump: tarot-sandbox/index.html 0.9.0→0.9.1, modules/tarot-room.js 0.6.0→0.6.1。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.365.0 (2026-12-25): 占卜屋「精灵伯爵补眨眼/呼吸」。
//   这个皮套包【没导出 Motions】(model3.json 无 Motions 段, Groups.EyeBlink.Ids 为空)
//   → 挂上去完全静止。现在代码自己驱动 ParamEyeLOpen / ParamEyeROpen / ParamBreath。
//   节奏: 闭 80ms → 停 50ms → 睁 160ms, 间隔随机 2.4~5.6s, 12% 概率双眨; 闭眼留 6% 不闭到底。
//   ⚠️ 驱动写在 rAF 里, 不挂 beforeModelUpdate —— 实测挂事件里写进去的值不生效
//      (目标 -1.000, 读回来还是 1.000)。rAF 里写能生效是因为库里 update() 顺序是
//      motionManager.update() → saveParameters() → emit(beforeModelUpdate) → update() →
//      loadParameters(); saveParameters() 会把我们写的值存进 _savedParameters, 不会丢。
//   ⚠️ 这个 coreModel 上【没有】getParameterMinimumValueByIndex (库里 0 次引用),
//      范围只能读 _parameterMinimumValues / _parameterMaximumValues, 读不到就用 -1~1。
//   设置面板加两个开关 (眨眼默认开 / 呼吸默认关), 存 tarotReaderBlink / tarotReaderBreath。
//   ?v= bump: tarot-sandbox/index.html 0.9.1→0.9.2。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.366.0 (2026-12-25): 占卜屋「摊主自己的音色 ID + 自动语音开关」。
//   以前 speakText 读的是 chat.settings.minimaxVoiceId —— 等于借了聊天角色的声音,
//   一人两角, 而且用户没单独设过也没法关。
//   现在跟角色聊天设置一个机制: 音色 ID 每人各填各的, 语音地址 / API Key 还是走
//   设置里那套全局的 (TTSService 自己读)。
//   规则: 开关开着 + 填了中文音色 ID 才念; 开关关 / 没填 → 不念。
//   触发点: 解读念第一段总述 (不变), 闲聊也念开头 120 字 (新增)。
//   设置面板: 自动语音开关 + 中/日/英三个音色 ID + 试听按钮。
//   ⚠️ 音色配置存 localStorage (tarotReaderTtsEnabled / tarotReaderVoiceId / ...Ja / ...En),
//      不存 chat.settings —— 摊主不是 chat 对象。沙盒与宿主同源, 读同一份。
//   ?v= bump: tarot-sandbox/index.html 0.9.2→0.9.3。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.370.0 (2026-12-26): 修「进花园看水池没有莲花, 要点一下种植面板水面才出现」。
//   真根因: room-fishpond.js 的 onRoomReady() 只 attach() 建碗莲图层, 从没读过库,
//   而 loadLotus() 只在点开种植面板时 (load()) 才调 → lotusList 一直是空的, 画面上没莲花。
//   改法: onRoomReady() 里补一次 loadLotus() (不打开面板, 只读库画图)。
//   ?v= bump: room-sandbox/index.html 里 room-fishpond.js 0.5.11→0.5.12。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.371.0 (2026-12-26): 修花箱「点已种的坑会把那棵覆盖掉」+ 单坑施肥。
//   真根因: room-flowerplot.js 渲染坑卡片时绑的是 plantInto (种花), 而 store.saveCrops
//   是按 (plotId, slotIndex) upsert → 往已占的坑里种 = 直接覆盖
//   (用户实测: 点了快要开花的无尽夏, 立刻被换成当前选中的雏菊)。
//   改法: ① 已种的坑不再整卡可点, 改成两个明确的小按钮 —— 「施肥」(只施这个坑)
//   / 「拔掉」(想换花先拔, 两段式确认); ② plantBox/plantInto 双层护栏, 坑里
//   有花就不许种; ③ 肥料区从面板最底下挪到最上面, 「本箱全部施肥」跟着走 ——
//   用户原话「我拉到最下面才看见有个施肥按钮」。
//   ?v= bump: room-sandbox/index.html 里 room-flowerplot.js 0.2.11→0.2.12。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.372.0 (2026-12-26): 修咖啡吧台「吃饭」的摆位与层级。
//   ① 菜的位置: 以前按「触发这次吃饭的那件家具」的 position 算偏移, 而 eat 在
//      吧台和高脚凳上各配了一份槽位 → 女娃点高脚凳吃饭时菜跑到男娃平时的位置。
//      现在不管谁吃、点哪件家具, 菜一律摆到【咖啡吧台】那个位置
//      (用户: 「男娃单人是对的, 女娃菜的位置放到男娃单人的位置上就行了」)。
//   ② 层级: eat 一律按咖啡吧台算基准 —— 两件家具 sortY 差 80, 女娃坐高脚凳(1405)
//      会被坐吧台(1475)的男娃盖住 (用户: 「男娃人在后面, 贴图却挡住了女娃」)。
//   ③ 交互文案: main.js 的 INTERACTION_LABELS 补 eat → 「吃饭」
//      (以前没登记, 菜单上直接显示英文 eat)。
//   ?v= bump: RoomScene.js pose119→pose120、main.js pose129→pose130。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.373.0 (2026-12-27): 做菜「一次只做一道」—— 用户实测「收了的菜必须一顿全部做完,
//   这不合理…不能选择一个菜品只做一个菜」。
//   实测结论: 面板那条路本来就是点一道做一道 (probe_cook_one_dish 验过: 点一道 →
//   菜 +1, 料只扣菜谱要的那几份), 问题在【AI 那条路】—— AI 一次回复里报几道 cook,
//   runActions / runAutonomyActions 就一道不落地全做了。
//   改法: 两个批处理里都加「一轮最多做一道菜」的闸 (其余动作标 skipped:
//   'cook_once_per_turn'), 提示词里也写明「一次只做一道菜, 做完就停」。
//   ?v= bump: room-host.js 0.4.34→0.4.35、room-proactive.js 0.3.11→0.3.12。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.374.0 (2026-12-27): 蘑菇小镇 —— 花园花拱门点出去的一个真 3D 新场景 (另开入口,
//   旧的 2D 房间一行没动)。
//   用户原话: 「从 330 花园那个花拱门点出去, 再开一个蘑菇小镇的场景…三间蘑菇房,
//   一个游乐场入口」「就等于是把以前的 2D 地图和环境换成 3D 的, 还是要能走能进」。
//   · 新增 mushroom-town/index.html + town.js + vendor/three.module.min.js (three r170,
//     离线包必须本地化, 不能走 CDN) —— 全部进预缓存, 断网也能进小镇。
//   · 新增 modules/mushroom-town-host.js (宿主桥接: 开/关沙盒 + 小镇里点门时开
//     【已有的】占卜屋 / 旅行社)。
//   · garden/initial-state.json 加一件跳转类家具 garden-mushroom-arch-1
//     (全透明遮罩盖在花拱门上, openTarget: 'mushroomTown') —— 照书房大电视那套做法。
//   · modules/room-host.js: room:open-target 多认一个 'mushroomTown'。
//   ?v= bump: RoomScene.js 里 initial-state.json v=81→v=82; 宿主 index.html 里
//     modules/mushroom-town-host.js?v=0.1.0; 沙盒 index.html 里 town.js?v=0.1.1
//     (0.1.1: 房子收到 x=±12.5 / 竖屏视野 70° —— 一进小镇三间房都在画面里;
//      广场边那圈甜点不再摆在通往房子的路上)。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.375.0 (2026-12-27): 聊天设置页的「上文 token 统计」改成统计【真实发出去的】东西。
//   用户实测: 设置页显示 2~3 万, 中转站那边每次 5~6 万 —— 差额找不到。
//   查出来三个原因:
//   ① 【聊天上下文那项恒为 0】—— v60 schema 把消息从 chat.history 拆进了 IndexedDB
//      的 messages 表 (init-db-schema.js 里 delete chat.history), 但设置页还在读
//      chat.history (memory-summary.js / utils.js)。那里面只剩渲染窗口(30~50条),
//      真实请求用的是 200 条 → 设置页这项算出来永远是 0。
//   ② 【整块没算】—— 人设模板本体(getDefaultChatPrompt 的 Part1~5, 16,880 字符)、
//      记忆档案(向量召回 + 日记记忆)、TTS 语音控制协议、每条消息的时间戳前缀 +
//      assistant 的 JSON 包装 —— 全都不在那 7 项里。
//   ③ 【中文被低估】—— estimateTokens 用 length/1.5, 那是英文的经验值;
//      330 的上下文几乎全是中文, 真实 token 约等于 length/1.2~1.5。实测 6 个真实样本:
//      旧算法平均误差 30.6%(最差 48.7%), 换成【中文 cjk×1.4 + 其它÷3.7】后
//      平均误差 4.7%(最差 9.8%)。
//   改法:
//   · modules/ai-response.js: 加一个【上下文记录器】—— 主聊天每次真的把请求发出去之前,
//     按块登记 system prompt 的增量, 再把整份 (system prompt + 历史消息数组) 原样存一份
//     快照到 window.__mainChatSnapshots[chatId]。只是旁观, 不改任何实际内容。
//   · modules/memory-summary.js: 设置页弹窗改成直接统计这份快照 —— 和中转站看到的
//     逐字一致, 不会再有第二套口径。按块列(SYSTEM PROMPT / 聊天上下文), 不列变量明细。
//     这个会话还没发过消息时, 只提示「先发一条消息再来看」。
//   · modules/utils.js: estimateTokens 换中文感知公式; calculateCurrentContextTokens
//     优先读快照; 设置页那个总数没快照时不显示估算值。
//   ?v= bump: utils.js 0.0.83→0.0.84、ai-response.js 0.0.87→0.0.88、
//     memory-summary.js 0.0.46→0.0.47。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.376.0 (2026-12-28): 修「AI 钓鱼抛了竿没收竿 → 永久卡住 → 傻坐一上午」。
//   用户原话:「他抛了竿没收竿，所以卡住了？他到时间了不是自动收竿的吗？」
//              +「AI 钓鱼的路全靠概率的啊？」
//   查代码的结论 (自动收竿【是有的】, 但有两个洞):
//   ① 自动收竿挂在【场景 tick】上 —— room-fishpond.js 的 tick() → aiTick() → store.aiReel()。
//      而 tick() 第一行是 `if (!scene || sceneRef !== scene) return;` —— 鱼塘模块
//      只在【花园场景】挂着时才跑。玩家一进屋 / 页面切走 / 场景重建, 那一竿就永远
//      停在 biteAt, 没人收它。
//   ② aiSession【没有任何超时自愈】, 而 aiCast() 见到 aiSession 还在就直接
//      `already_casting` 拒绝 → AI 从此【再也抛不了竿】, 只能坐在塘边;
//      AI 的上下文又一直说「你正在钓鱼, 这一竿还没收」→ 用户看到的「傻坐一上午」。
//      (顺带: 玩家那条竿也一样 —— castLine 清掉 shadow 只留 session, 不收就一直挂着,
//        ensureShadow 第一句 `if (st.session) return` → 水面永远没鱼影 → AI 也抛不了)
//   【改了什么】
//   · modules/garden-store.js:
//     - 抽出 settleAiCast(): 结算 AI 那一竿的一套逻辑 (aiReel 和 getPond 兜底共用)。
//       认领制: 只有「这一竿还在、而且是同一竿」才结算 → 不会把一条鱼算两次。
//     - getPond(): aiSession 过了咬钩时间 + 30 秒还没结算 → store 兜底结算这一竿
//       (掷 aiRate → 中了进冰箱 + 记 biggest + 写 lastAiResult)。跟场景 tick 无关了。
//     - aiReel(pondId, expectedBiteAt): 已被兜底结算过的 → 把那次结果【原样返回】,
//       场景照常播报「钓到/鱼跑了」, 不会播成「什么也没钓到」。
//     - getPond(): 玩家那条僵死 session 过了咬钩窗口 60 秒 → 自动作废 (自愈)。
//   · modules/room-host.js: 鱼塘说明补上「你正在钓鱼 / 你上一竿的结果」——
//     以前聊天这条路只有「水面有没有鱼影」, AI 不知道自己是钓到了还是鱼跑了。
//   · room-sandbox/room/room-fishpond.js: aiTick 把 biteAt 传给 aiReel。
//   ?v= bump: garden-store 0.7.6->0.7.7 (沙盒) / 0.6.8->0.6.9 (顶层)、
//            room-fishpond 0.5.12->0.5.13。
//   ⚠️ CACHE_VERSION 必须 bump: garden-store / room-fishpond / room-host /
//     room-sandbox/index.html 都在预缓存清单里。
//   验: _reports/probe_fishing_stuck.mjs + _reports/probe_fishing_ai_stuck.mjs。
// v0.2.379.0 (2026-12-28): 蘑菇小镇大改 (用户看完第一版截图后的两轮要求)。
//   ① 沿路一条街: 5 间小房子左右错落 (占卜屋=红橙蘑菇顶 / 烘焙坊=巧克力淋面蛋糕房 /
//      旅行社=奶油尖顶塔 / 冒险馆=纸杯蛋糕房 / 糖果屋=粉蘑菇+拐杖糖), 路尽头是
//      粉色蘑菇城堡 (游乐场)。房子一律朝路, x/z 都不等距。
//   ② 人物出生【就在奶油路正中】; 路铺到镜头背后; 路两侧是挤出来的奶油花边;
//      路边种草莓 / 草莓蛋糕 / 纸杯蛋糕 / 拐杖糖 / 金珠 / 花 / 草。
//   ③ 地面换成带草叶的贴图; 喷泉加流动的巧克力 (帘子贴图往下滚 + 水滴 + 池面漩涡)。
//   ④ 招牌不再挂门头: 雕花牌 (扇贝边 + 卷草纹 + 金钉), 六处放的位置各不相同
//      (立牌 / 两杆之间 / 墙上侧面 / 靠地 / 吊牌 / 城堡角塔)。
//   ⑤ 男娃 / 猫【不跟班】, 改 AI 控制 (跟 2D 小屋一个规矩):
//      · mushroom-town/town.js: 命令通道 (move / say / stop / petWander / petCome /
//        state / describe / identity) + 头顶气泡 (DOM)。
//      · modules/mushroom-town-host.js: mushroom:command 转发 → global.mushroomTownRequest。
//      · modules/room-host.js: requestCommand 入口加【白名单转发】—— 小镇开着才转,
//        只转 move / say / stop / petWander / petCome;
//        state / describe / houseMap / use 照旧发给 2D 小屋 (提示词上下文 / 做菜不能断)。
//   ⑥ 场景收小 (可走半径 56→32), 视口 70°→74°、镜头 17→18。
//   ?v= bump: 宿主 index.html 里 mushroom-town-host.js?v=0.2.0、room-host.js?v=0.4.36;
//     沙盒 index.html 里 town.js?v=0.2.0。
//   ⚠️ CACHE_VERSION 必须 bump: index.html / room-host.js / mushroom-town-host.js /
//     mushroom-town/index.html / mushroom-town/town.js 都在预缓存清单里。
// v0.2.380.0 (2026-12-28): 蘑菇小镇看图修 (town.js 0.2.0→0.2.2)。
//   ① 草莓造型: 原来是「圆锥 + 顶上一顶绿尖帽」, 从上面看像红碗里嵌了个绿五边形
//      → 改成旋转体 (LatheGeometry 尖底圆肩) + 5 圈黄籽 + 6 片摊开的绿萼 + 小蒂。
//   ② 烘焙坊 (蛋糕房) / 纸杯蛋糕房 顶上那颗大草莓原来是 scene.add(top) 挂在
//      世界原点 —— 悬在喷泉上空 (城堡前那团红东西就是它) → 改回挂房子自身,
//      加 noBake (烘焙只认材质单色, 会把草莓的顶点色抹掉)。
//   ③ 烘焙坊横幅牌: 文字改对 (原来写成「冒险馆」) + 朝向改朝路 (原来背对道路,
//      从路上只看到一块空奶油背板); 奶油路压进广场 0.8 米, 补掉路和广场间的绿草缝。
//   ④ 镜头 (town.js 0.2.3): 默认 16→11 米、俯角 0.4→0.36; 缩放范围 7~30 → 4.5~26;
//      点房子 → 镜头推近看门脸近景 (enterLook), 点地面 / AI 叫走 → 回到跟人视角;
//      视角平滑过渡; 喷泉障碍 3.2→2.95 (能贴到池边); 提示条补「点房子看近景 · 双指/滚轮缩放」。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.3; 宿主 index.html 里 mushroom-town-host.js?v=0.2.3。
// v0.2.383.0 (2026-12-28): 蘑菇小镇 (town.js 0.2.4) —— 游乐场大门两边各加一道米色城墙。
//   ⑤ 用户: 「可以给游乐场再两边加点米色城墙吗? 现在不太像大型游乐场的大门」
//      → buildCastle 在拱门柱外侧加直墙 + 垛口 + 尽头小墩粉球 (局部 |x| 2.3~10.2, z=R 6.5);
//        墙伸到了城堡圆形障碍圈 (obstacleR 7.0) 外面 → buildPlace 沿墙补小圆障碍 (r 0.62), 不能穿墙。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.4; 宿主 index.html 里 mushroom-town-host.js?v=0.2.4。
// v0.2.384.0 (2026-12-28): 蘑菇小镇 (town.js 0.2.5) —— 人物贴图放大: CHAR_HEIGHT 1.9 → 2.4 米
//   ⑥ 用户: 「能不能把人物贴图再放大一点, 现在人看着太小了」→ 选了「2.4 米 (屏幕约 135px)」那一档。
//      sprite 尺寸 / 头顶气泡高度都跟着 CHAR_HEIGHT 走, 只改一个常量。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.5; 宿主 index.html 里 mushroom-town-host.js?v=0.2.5。
// v0.2.385.0 (2026-12-28): 蘑菇小镇 (town.js 0.2.6) —— 城墙加高加长。
//   ⑦ 用户: 「城墙再画高一点, 长一点」→ 选的是「高 2.6 米 / 每边 18 米」那一档:
//      buildCastle 的 wallH 1.95→2.74 (局部, ×0.95=2.6 米)、x1 9.4→21.25 (每边伸 18 米)、
//      垛口数改成跟着墙长走 (Math.round(len/0.82)); buildPlace 沿墙小圆障碍同步伸到 |x|22.1。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.6; 宿主 index.html 里 mushroom-town-host.js?v=0.2.6。
// v0.2.386.0 (2026-12-28): 蘑菇小镇 —— AI 男娃 / 猫 / 后台巡视 都知道镇上的地点。
//   ⑧ 用户: 「把这两件事补了, 让AI男娃和宠物都知道这些地点, 后台巡视也加入这些地点」
//      (上一轮的结论: 小镇的 move 通道通了, 但 state/describe 不转发 → 提示词里一个小镇地点都没有)
//   · modules/room-host.js:
//       - 新增小镇现状缓存 (refreshTownState): 开着时单独向小镇要一次 state
//         (地点 id/名字/开没开张/坐标 + 三个人站位) —— 小屋那边的 state/describe/houseMap 一个字不动。
//       - buildSceneContext 加「## 蘑菇小镇」段: 地点清单 + 谁在哪 + move(place_id) 的写法;
//         开着时把「你现在在**花园**」改成「你人现在在蘑菇小镇」。
//       - 规则层加 COMPANION_TOWN_WORDS (占卜屋/烘焙坊/旅行社/冒险馆/糖果屋/游乐场),
//         只在小镇开着时认; 认出来 → move + place_id (不再发 2D 的 enter)。
//       - 新增对外: gardenRoomTownStatus / gardenRoomTownText / gardenRoomMatchTownPlace /
//         gardenRoomTownPlaceName (猫和巡视共用同一份, 别各写一套词表)。
//   · modules/mushroom-town-host.js: 开/关时在 window 上派发 mushroom-town:ready / :closed
//       —— 以前上下文只在 room:ready + TTL 时刷, 一进小镇 AI 还以为自己在花园。
//   · modules/room-proactive.js (男娃巡视): formatSelfState 小镇优先; 巡视提示词允许
//       「去镇上某个地点」作为这一轮的事 (move + place_id); 播报说「走到占卜屋门口」。
//   · modules/room-pet-proactive.js (猫): petRoomContext 带小镇段; 用户说「去占卜屋」
//       → move(who:'pet'); 巡视在小镇开着时改成带它去镇上某个地点。
//   · modules/room-action-directive.js: move 的 target 放行 kind:'place'
//       —— 以前只放 furniture / character / tile, AI 写小镇地点会被【整条丢掉】(不报错, 人不动)。
//   ?v= bump: 宿主 index.html 里 room-host.js?v=0.4.37 / mushroom-town-host.js?v=0.2.7 /
//             room-proactive.js?v=0.3.13 / room-pet-proactive.js?v=0.2.10 /
//             room-action-directive.js?v=0.1.3。
// v0.2.387.0 (2026-12-28): 蘑菇小镇 —— ① 小镇里能跟 AI 聊天 (写回主聊天框) ② 「过来 / 回花园」在镇上也能用。
//   ⑨ 用户: 「在小镇里, 可以像在2D房里一样, 用户和AI聊天吗? 聊天的内容能写回主聊天框吗」
//      + 「在小镇里喊『过来』他不会动; 『回花园』也一样。要不要一起补?」
//   · mushroom-town/index.html + town.js (0.2.7): 底下加一条窄输入条 (跟小屋那条一个用法),
//       打字 → mushroom:chat; 新增 capture (抓一帧给主 API 看图) / toast (宿主借提示条说话)。
//   · modules/mushroom-town-host.js: mushroom:chat → room-host 的 handleRoomChat (同一个函数);
//       对外 townNotice / townChatState / townCapture。
//   · modules/room-host.js: 导出 gardenRoomSendChat; notifyRoom 在小镇开着时改走小镇提示条
//       (2D 那条被盖在下面, 用户看不见 = 看起来「没反应」); capture 进转发白名单;
//       规则层加 leaveTown (回花园) / moveToOwner (过来); 聊天时推「对方正在输入」。
//   · modules/room-pet-proactive.js: 猫在小镇里「过来」→ move(character owner)。
//   ?v= bump: 宿主 index.html 里 room-host.js?v=0.4.38 / mushroom-town-host.js?v=0.2.8 /
//             room-pet-proactive.js?v=0.2.11; 沙盒 index.html 里 town.js?v=0.2.7。
// v0.2.388.0 (2026-12-28): 蘑菇小镇降负 (用户选的 3 项 —— 「小镇是2D小屋同一个世界」, 不另开入口)。
//   ① 小镇开着时 2D 小屋的渲染循环睡掉 (modules/room-host.js):
//        sleepRoomLoop / wakeRoomLoop —— 直接让 Phaser 的 TimeStep 睡觉 (loop.pause → loop.sleep,
//        raf.stop() 一帧都不画); 回花园时 loop.resume → loop.wake (resume 先 resetDelta,
//        醒来第一帧 delta 不会爆)。触发点: mushroom-town:ready / :closed 两个事件 +
//        room:ready 里「小镇已经开着」的兜底 (人蹲在小镇里时猫的巡视 ensureGardenRoom
//        会把隐藏小屋拉起来 → 立刻睡回去)。state / describe / houseMap 直接读 RoomServiceClient
//        的数据, 睡了照常能拉。
//   ② 阴影只烘一次 (mushroom-town/town.js 0.2.8): shadowMap.autoUpdate=false + needsUpdate=true 一次
//        (投影者全是静态布景; 角色是 Sprite 不投影) → 每帧少一整趟约 22 万面的深度图。
//   ③ 手机像素比上限 2 → 1.5 (触屏设备走 1.5, 桌面保留 2) → 手机上像素量少约 44%。
//   ?v= bump: 宿主 index.html 里 room-host.js?v=0.4.39; 沙盒 index.html 里 town.js?v=0.2.8。
//   ⚠️ CACHE_VERSION 必须 bump: index.html / room-host.js / mushroom-town/index.html /
//     mushroom-town/town.js 都在预缓存清单里。
// v0.2.389.0 (2026-12-28): 蘑菇小镇 —— 旅行社 / 占卜屋的【房门】点了直接跳对应沙盒 (town.js 0.2.9)。
//   用户: 「给旅行社小屋房门加点击热点, 点就跳转旅行社沙盒; 占卜屋房门也加点击跳转占卜屋沙盒」。
//   · buildPlace: 开了张且在 PLACES 里写了 doorZ 的店 (tarot 2.55 / travel 2.35) 各建一块门热点盒子
//     (跟门一样跟着房子走, 2.05×2.85×0.6, 比门扇放大一点好点; 不能挂进 g —— 会被 bakeAll 合并掉)。
//   · 门热点在房子的圆柱热区【里面】→ onTap / hitTest 走 findDoorHit: 扫整串命中, 门优先,
//     但镜头得在门正面那侧 (从房子背面穿过去打中的门不算)。
//   · 点门 = jumpIntoPlace: 立刻发 mushroom:open (不等女娃走到门口), 并清掉她正走着的 pendingPlace
//     (不清的话到门口会再发一次 open → 宿主 openTarotRoom/openCoveWalk「再点一次=退出」会把刚开的关掉)。
//     点房子其它地方 = 老规矩 (近景 + 走过去 + 到门口才开)。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.9。
//   同一批还补了一条 (用户: 「点了跳沙盒之后会停掉蘑菇屋吗? 不然手机遭不住, 返回再渲染」):
//     town.js 每 500ms 查一次「屏幕中心是不是被别的 iframe 盖住了」(同源读 window.frameElement +
//     parent.document.elementFromPoint), 被占卜屋 / 旅行社沙盒盖住就 suspend (停 rAF, 画面冻结,
//     状态全留), 露出来自动 resume (clock.start 重置 delta)。以前沙盒盖上来小镇还在满速跑
//     22 万面 —— 手机上等于两个场景一起烧。单独打开 / 跨域读不到时一律当作最上层, 绝不误停。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html / mushroom-town/town.js 在预缓存清单里。
//   同一批发布里还有【花园小屋】那批 (另一个窗口改的, 一起发):
//   · 贴图按房间加载 (新增 room-sandbox/room/assets/room-v2/config/room-textures.json 映射表)
//     + 大图动作帧按需加载: preload 不再一次装 94 张家具图 + 6 张双人图 (原来 166MB 常驻显存)。
//     映射表取不到时 RoomScene 退回「加载全部贴图」的老行为, 房间照样完整。
//   · 「动画在相机外就跳过」: 鱼池 / 三个花箱 / 菜畦 / 秋千 / 路灯光晕在画面外时不再算
//     (RoomScene 新增 spriteInCameraView / rectInCameraView)。
//   · 家具动作加「到点自动起身」兜底, 防止一坐就是几小时。
//   · 修 AI 插花: room-vase.onFurnitureAction 以前【根本不存在】(命令没人接) +
//     arrange() 里 els 为 null 时 busy 卡死 → 之后每次都被判「正在插另一束」。
//   · 修花箱: RoomServiceClient 把整个 id→status 字典塞给每件家具的 status 字段
//     → AI 提示词里一个字都没有花箱; formatFarmStatus 遇到第一件就 return → 只报一个箱子。
//   · 修花箱成熟提示: 以前要「全部坑都熟」才提示, 现在「有一棵熟」就提示。
//   · 修「退回主聊天框后 AI 不干活」: 隐藏的小屋 iframe 以前缩成 1×1 px, Phaser 跟着 resize,
//     换房 + 走路全废 → 改成保持 100% 尺寸只挪到屏幕外 (-9999px); 换房失败不再静默。
//   ⚠️ 这批里 RoomServiceClient.js / room-swing.js / room-vegplot.js 在下面预缓存清单里
//     → 同样靠这次 CACHE_VERSION bump 刷新; 其余靠 room-sandbox/index.html 里的 ?v= 走 network-first。
//     (⚠️ room-flowerplot / room-fishpond / room-swing / room-vegplot / room-garden-night /
//       RoomServiceClient 的 ?v= 号这次没跟着内容 bump —— 带 ?v= 就是 network-first,
//       所以照样拿得到新代码, 只是版本号没体现改动。)
// v0.2.390.0 (2026-12-28): 修 v0.2.389.0 带出来的两个问题 (用户实测)。
//   ① 【严重】RoomScene.executeFurnitureAction 里用了没在签名解构的 flowers
//        → 任何家具交互 (坐下/吃饭/浇水/插花) 全抛 ReferenceError: flowers is not defined,
//        后面的 publishState 都不执行。补上 performInteraction / pendingInteraction /
//        executeFurnitureAction 三处 flowers 透传。
//   ② 退出小镇没关干净: closeMushroomTown 按 id 兜底移除 (#mushroom-town-frame 还留在 DOM 里
//        就一起删), openMushroomTown 先清僵尸 iframe 再用 isConnected 判断「已经开着」;
//        room-host 的 closeGardenRoom / createFrame / showGardenRoom 三处也兜一道
//        —— 退出小屋 = 离开整个「小屋 + 小镇」体系, 不该还留个盖在最上层的小镇。
//        表现就是用户报的「退出小镇 + 退出小屋之后, 点悬浮球/聊天栏又进了小镇」。
//   ?v= bump: room-sandbox/index.html 里 main.js pose137→pose138;
//             room/main.js 里 RoomScene.js pose127→pose128。
//   ⚠️ CACHE_VERSION 必须 bump: './room-sandbox/room/scenes/RoomScene.js' 在预缓存清单里。
// v0.2.391.0 (2026-12-28): 小镇里聊天的两件事 (用户实测)。
//   ① 「我在里面的聊天框说话, 他回的话好像不能显示, 但显示在主聊天框里了」
//        —— 以前只有 AI 自己在回复里写了 say 指令才会冒泡, 它不写, 屋里就一个字都没有。
//        现在 room-host 的 handleRoomChat 在 triggerAiResponse() 之后兜一道 speakBackToRoom():
//        取这一轮最后一条 assistant 消息 → 剥掉指令标记 → 它没自己 say 就把正文从男娃头顶
//        冒出来 (超 90 字截断)。已经自己 say 过的不重复。
//   ② 「还有点宠物能像以前一样单独跟宠物说话吗」
//        —— 2D 小屋一直有 (点猫 → 输入框预填 @渺渺), 小镇里没有。
//        现在 town.js 建了一个跟着猫走的点击热点: 点猫 = focusPetChat()
//        (输入框预填 @名字 + 换 placeholder), 命中了就不当「走路」。
//   ?v= bump: 沙盒 index.html 里 town.js 0.2.9→0.2.10;
//             宿主 index.html 里 room-host.js 0.4.39→0.4.40。
//   ⚠️ CACHE_VERSION 必须 bump: room-host.js / mushroom-town/town.js 都在预缓存清单里。
// v0.2.392.0 (2026-12-28): 修「AI 插花」+「隔空喊人」。
//   【插花】modules/room-host.js 的 actionToCommand 只传 recipe/dish/ingredients,
//     【把 flowers 丢了】→ embed-bridge 收到 cmd.flowers=undefined
//     → RoomServiceClient 那边的 `Array.isArray(extra?.flowers) ? extra.flowers : []`
//     → 插花拿到空数组, 一根花都不插 (用户:「插花还是没生成新的花」)。
//     → 现在原样透传 flowers (对照实验: 带 flowers → arrange 收到 2 种, 不带 → 空数组)。
//   【隔空喊人】用户原话:「我站客厅叫其他房间的AI过来, 还是没修好」
//     · 「来客厅」这类说法【整条命令被丢掉】—— 方向动词表里没有「来」,
//       用户最自然的说法认不出来 → 屋里只剩 AI 回一句「来了来了」。
//       → 方向动词必须【贴着房名】才算命令 (来客厅✓ / 今天的客厅真好看✗ / 客厅来客人了✗)。
//     · 男娃【没有「走到用户身边」的命令】—— 猫有 petCome→comeToOwner, 男娃只有
//       瞬移到房间种子位置; 同房间时 curRoom===target 直接 return, 他一动不动。
//       → 补 companionCome (沙盒 comeToOwnerCompanion), 喊完他真的走到你旁边。
//     · 「到你这儿来」的目标房间改成【用户当前视野】(state.scene.id),
//       不再用 owner 的权威 current_room (它只在 applyState 时才更新, 会落后于用户视野)。
//   【猫那边同步改 (两边不能各写一套, 否则「男娃动、猫不动」)】
//     · PET_COME_WORDS 补口语 (快来/来吧/来啊/过来吧…);
//     · ③ 房名分支也改成「方向动词贴着房名」(共用 room-host 暴露的 roomHasGoVerb),
//       「来客厅」认得出来了, 「它在客厅待着」不再被误判成「去客厅」;
//     · 「到我这儿来」的目标房间也改用 state.scene.id。
//   ?v= bump: 宿主 index.html 里 room-host.js 0.4.40→0.4.41、ai-response.js 0.0.88→0.0.89、
//             room-pet-proactive.js 0.2.11→0.2.12;
//             沙盒 index.html 里 embed-bridge.js 0.5.6→0.5.7;
//             room/main.js 里 RoomServiceClient.js store17→store18。
//   ⚠️ CACHE_VERSION 必须 bump: room-host.js / embed-bridge.js / RoomServiceClient.js
//     都在预缓存清单里, 且主 index.html 自己不带 ?v= (SW 对它是 cache-first)。
// v0.2.393.0 (2026-12-29): 「一个世界一个坐标」+ 小镇改成隐藏不销毁。
//   用户原话:
//     「其实之前我想像中的是, 蘑菇小镇只是小屋的一个延伸, 以为是一体的,
//       所以AI巡视的时候也可以去小镇, 但我发现如果我不在小屋里的话,
//       AI想真的在小屋生活, 小屋的页面不能关, 如果还要巡视到小镇去,
//       是不是意味着小镇也不能关?」
//     +「为什么同一个世界要有两个男娃? 我在客厅喊, 会投到小镇上?
//       小镇和花园同时有两个男娃? 还是说开着我就在镇上?
//       其实也可以我离开镇上, 就把小镇像小屋一样挪到屏幕外啊?
//       之前必然关是因为我离开小镇了, 但点主聊天框的悬浮球或其他什么都会回到小镇,
//       其实这个问题的修法应该是把小镇挪到屏幕外防误点, 而不是必然关掉?
//       男娃和宠物在整个世界只能有一个坐标」
//
//   【① 小镇不再销毁, 改成「收起来」】
//     · 以前 closeMushroomTown() = frame.remove() → 整个镇子连同 AI 的位置一起没了。
//     · 现在 hideMushroomTown() = 挪到屏幕外 (opacity 0 + z-index -1 + pointer-events none,
//       【留在视口内】保 rAF) → 场景还活着, AI 还能在镇上继续生活/巡视。
//     · ⚠️ 上一版「退出小屋就一并 closeMushroomTown()」是用【销毁】盖住了【盖住】这个
//       真根因 —— 小镇 iframe 全屏 + z-index 顶满 → 它挡住了宿主界面 (点悬浮球又进小镇)。
//       正确修法就是把它挪到屏幕外, 现在这么改了。
//     · 配套: 小镇侧新增 hostHidden 标志 —— 收起来时【不能停渲染循环】
//       (以前那套「被沙盒盖住就 suspend」是临时的省电机制, 收起来是用户主动离开, 停了 AI 就冻住)。
//
//   【② 修「我在客厅喊, 命令投到小镇上」】
//     · room-host.js 的 requestCommand 以前只判「小镇开着且桥通了」, 注释里写的却是
//       「用户当前在小镇里」—— 注释和代码不一致。以前被「离开小镇必关」这个巧合掩盖了,
//       小镇改成常驻后台以后立刻变成真 bug。
//     · 现在判 userInTown() (新增: MushroomTownHost.isUserFacing())。
//     · 同一个改法也用在 notifyRoom / capture / sceneSignature / townChatState /
//       提示词「你现在在蘑菇小镇」那几处 —— 它们以前全是按「小镇开着」判的。
//
//   【③ 一个世界一个坐标】
//     · 权威统一在 2D 小屋的 characterRecords (本地持久化那份):
//       record.room = 'mushroomTown' 表示「他在镇上」。
//       → 2D 那边的 current_room 过滤规则 (RoomScene.applyAuthorityState:
//         roleRoom !== currentRoomId → 销毁 actor) 【自动】把他从每间屋的画面里抹掉,
//         一行 Phaser 代码都不用改。
//     · 小镇侧新增 presence 命令: 宿主告诉它「谁在镇上 + 站哪儿」, 不在场的【不画】。
//       snapshot() 也只报在场的角色。
//     · 新增跨区移动 travelAcrossZones (屋里 ↔ 镇上) + setTownPosition (镇上坐标写回权威)。
//     · ⚠️ captureSceneState / captureLivePositions 要跳过在镇上的角色,
//       否则会把他拽回屋里 → 「两个男娃」立刻回来。
//
//   ?v= bump: 宿主 index.html 里 room-host.js 0.4.41→0.4.42、mushroom-town-host.js 0.2.8→0.2.9、
//             room-proactive.js 0.3.13→0.3.14、room-pet-proactive.js 0.2.12→0.2.13;
//             沙盒 index.html 里 embed-bridge.js 0.5.7→0.5.8。
//   ⚠️ CACHE_VERSION 必须 bump: room-host.js / mushroom-town-host.js / mushroom-town/town.js /
//     embed-bridge.js / RoomServiceClient.js 都在预缓存清单里, 且主 index.html 自己不带 ?v=。
// v0.2.394.0 (2026-12-29): 蘑菇小镇新增「糖果树屋」(candytree, 照用户给的参考图捏的)。
//   用户原话: 「在第一个蘑菇房子前面的草地后面再增加一个这个糖果屋…就是人物从2D花园出来,
//            那条小路旁边后面的草地上」。
//   · 位置: 小路左侧、占卜屋(第一间蘑菇房)前面(南边)的草地上 —— PLACES 新条目 id 'candytree',
//     x:-8.6 z:19.0 rot:-0.62 scale:0.78 (rot 让门脸朝小路 + 花园出口, 从出生点第一眼能看到门和滑梯)。
//     旧的 candy 条目(远处的粉蘑菇糖果屋)没动; 新条目也显示「糖果屋」, 只是 id 不同。
//   · 外观 (mushroom-town/town.js 的 buildCandyTreeHouse, 纯 mesh/mat 走烘焙, 不贴图):
//     奶油螺旋纹拐杖糖树干 + 圆拱木门(发光圆窗 / 两盏小灯笼) + 薄荷绿挂铃 + 圆阳台 + 两扇暖光格子窗
//     + 彩球糖果树冠(糖球 / 小花 / 挂下来的滴状糖) + 粉白条纹人字顶小阁楼 + 红白条纹旋转滑梯(盘到地上, 深色洞口)
//     + 邮箱 / 矮栅栏 / 踏脚石 / 马卡龙 / 「糖果屋」立牌。
//     随机量全走本地种子, 不动全局 rnd() → 满镇花草道具的位置一个都不变。
//   · 还没开张: ready:false 且不设 doorZ → 点它只是走过去看, 走到门口提示「糖果屋还在布置 —— 以后再来」。
//   · buildPlace: 门垫 / 站位 / 近景机位改用【含 p.rot 的实际门朝向】(以前只用正东/正西, 歪得多的房子门垫会摆偏);
//     树屋近景单独一组 (y:3.0, pitch:0.16, dist:10.6, 整棵树连滑梯框进去), 热区 5.2×10.4,
//     另补 3 个障碍圆 (滑梯落地段 / 滑梯柱 / 邮箱), 人不会从上面穿过去。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.11→0.2.12 (town.js 里 VERSION 0.2.10→0.2.12)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/town.js 在下面的 URLS_TO_CACHE 预缓存清单里, 不 bump
//     断网时会回落到预缓存里的旧 town.js (没有糖果树屋)。
//
// v0.2.395.0 (2026-12-29): 小镇藏着的时候【只跑逻辑, 不渲染】—— 省手机 GPU 的电。
//   用户:「改成小镇藏着的时候只跑逻辑不渲染, 这能做的话就做吧」
//   · town.js 的 frame() 循环: hostHidden 时【跳过 renderer.render】, 逻辑一步不少
//     (走路/巡逻/位置变化照跑) → GPU 一帧都不画, AI 还在镇上生活。
//     ⚠️ 不能停整个循环 —— 停了 AI 就冻在原地 (2026-12-28 踩过)。
//     ⚠️ 抓图那条路 (captureFrame) 仍然照常渲染 (那是明确要一张图)。
//   · state() 多两个字段给探针/调试看: renderPaused (现在是不是只跑逻辑) +
//     renderFrames (Three.js 真正画了多少帧 —— 收起来时它不动, 而 frames 照走)。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.12→0.2.13 (town.js 里 VERSION 0.2.12→0.2.13)。
//
// v0.2.396.0 (2026-12-29): 糖果树屋照参考图调整 + 挪远 (用户: 树冠上有很多棉花糖 / 树干两色 / 离蘑菇小屋远一点 / 按现有减负写)。
//   · 树冠重做: 之前按文字猜的「小枕头棉花糖」(34 颗 LatheGeometry) 删掉, 照参考图改成 44 颗裹糖霜的彩色大糖球
//     (40 颗黄金角螺旋 + 4 颗正面补位, 红/橙/黄/绿/粉/紫/蓝/青) + 22 个叶团 + 20 朵粉白小花铺满树冠;
//     小阁楼格子窗 / 粉白雨棚那一块留空, 不挡窗。
//     · 树冠下沿 (站树底下看得见的一圈, theta 1.56~1.92) 另补 18 颗糖球 + 8 朵小花 + 7 串挂下来的棉花糖 (每串 2~3 颗软糖球):
//       之前下沿是光秃秃的绿壳, 走到树底下只看得见滴状糖 (用户: 「人是站在树下的, 树冠下方能看到棉花糖吗」)。
//   · 树干双色: 深棕树干 + 奶油色软糖绳 3 股×半径 0.22×绕 1.35 圈 (奶油约 44% / 深棕约 56%)。
//   · 位置: PLACES 里 candytree (-8.6, 19.0) → (-8.8, 21.4), 离占卜屋中心 6.7→9.1 米 (两顶之间空出约 3.5 米草地);
//     门垫 / 站位 / 近景机位 / 障碍圆都随 p.x/z 自动跟随, CANDYTREE_OBSTACLES 不用改。
//   · 减负: 用户澄清是指小镇现有三件套 —— ① 小镇开着时暂停/静默 2D 小屋渲染 (modules/room-host.js)
//     ② 阴影只烘一次 (renderer.shadowMap.autoUpdate=false) ③ 手机像素比上限 2→1.5。三件套一处没动;
//     树屋全走现有静态烘焙 (mesh()/mat() → 只并进原来 3 个顶点色网格, 不加 draw call / 每帧开销), 全局 rnd() 也没动。
//     另外顺手把 buildCandyTreeHouse 里的几何分段压低 (不是三件套的一部分)。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.13→0.2.14 (town.js 里 VERSION 0.2.13→0.2.14)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/town.js 在下面的 URLS_TO_CACHE 预缓存清单里, 不 bump
//     断网时会回落到预缓存里的旧 town.js (还是旧树冠 + 旧位置)。
//
// v0.2.397.0 (2026-12-29): 糖果树屋下沿铺满 + 棉花糖变蓬松 (用户: 「图片看着下面还是光秃秃的绿壳壳, 把下面也贴满棉花糖和花花」
//   「棉花糖太光滑了, 能不能做得蓬松点」)。
//   · 蓬松棉花糖团: 一颗棉花糖 = 1 个主球 (8×6 段) + 5 个鼓出来的小包 (5×4 段) 合成的一团 (≈230 面, 3 种排列轮着用),
//     原来是单个光滑圆球; 44 颗上层糖球 + 下沿糖球 + 檐下挂的软棉花糖全换成这种蓬松团。
//   · 树冠下沿 (theta 1.44~1.93, 从栏杆外到檐口那一圈) 彻底铺满: 叶团 12 个垫底 + 三层错开的蓬松糖球
//     (上圈 20 / 中圈 18 / 檐口 16, 共 54 颗) + 小花 16 朵 + 檐下 8 串软棉花糖 (每串 2~3 颗); 小阁楼那一扇的球往下压到檐口, 不挡窗和雨棚。
//   · 仍在 buildCandyTreeHouse 里静态烘焙 (mesh()/mat() → 只并进 3 个顶点色网格): draw call 不变, 出生点 56 / 近景 25;
//     三角形出生点约 27.0 万 (上一版 25.0 万, 多出来的 ~2 万是为了蓬松团 + 铺满下沿); 全局 rnd() 没动。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.14→0.2.15 (town.js 里 VERSION 0.2.14→0.2.15)。
//   ⚠️ CACHE_VERSION 必须 bump: 不 bump 断网时会回落到预缓存里旧 town.js (光壳下沿 + 光滑糖球)。
//
// v0.2.398.0 (2026-12-29): 糖果树屋: 挡住阁楼雨棚的绿球取消, 旁边改放一朵花
//   (用户: 「有一个绿球把二楼窗户那个雨棚挡住了, 把那个绿球取消, 恢复雨棚, 旁边放朵花吧」)。
//   · 上层 22 个叶团里的第 18 个 (浅绿, 半径 ~0.76) 正好长在阁楼雨棚左半边的正前方, 把雨棚左段粉白条和窗框左上角都盖住了 →
//     不放进场景 (几何和 r() 照旧生成, 后面所有糖球 / 花 / 滴状糖的位置一个都不动), 雨棚左段露出来。
//   · 原位置旁边 (雨棚左外侧、窗框左上角外面) 改放一朵粉瓣黄心小花。
//   ?v= bump: 沙盒 index.html 里 town.js?v=0.2.15→0.2.16 (town.js 里 VERSION 0.2.15→0.2.16)。
//   ⚠️ CACHE_VERSION 必须 bump: 不 bump 断网时会回落到预缓存里旧 town.js (绿球还挡着雨棚)。
//
// v0.2.399.0 (2026-12-29): 影院观影模型 Gemini Live 3.8 → 4.0。
//   用户:「昨天发现谷歌的live模型更新到4.0live了，我330项目里的影院是不是还在用3.8live？」
//   · 改动只有【一行】: modules/live-client.js 的 MODEL_ID 'gemini-3.8-live' → 'gemini-4-live'。
//     官方模型 ID 就是 gemini-4-live (没有 "4.0" 这个写法), 走同一个 BidiGenerateContent 端点。
//   · 官方「Migrating from Gemini 3.8 Live」原文: "Change your model string to gemini-4-live.
//     Omit thinking_level or set MINIMAL to keep the same turnComplete lifecycle and function
//     calling behavior." → 我们继续【省略】thinking_level = 行为跟 3.8 一模一样 (快档默认)。
//     thinkingConfig / proactive_video 都【故意不设】(4-live 支持 thinking_level 和
//     proactive_video, 但影院不需要它主动插话)。
//   · setup 消息结构一个字没改: responseModalities 仍只有 AUDIO + outputAudioTranscription
//     (4-live 能输出文字, 但影院只要语音 + 转写字幕), turnCoverage=ALL_VIDEO 照旧。
//   ?v= bump: index.html 与 cinema-sandbox/index.html 里 live-client.js 0.6.0→0.6.1。
//   ⚠️ CACHE_VERSION 必须 bump: live-client.js 在下面的 URLS_TO_CACHE 预缓存清单里,
//     不 bump 断网时会回落到预缓存里的旧 3.8。
//
// v0.2.400.0 (2026-12-29): 主聊天新增「Live 实时通道」—— 一个独立开关, 默认关。
//   用户原话: 「免费层级的用户，一天都挤不上谷歌那些模型…但之前做影院发现 live 模型几乎没人用,
//             我想着看看能不能加个 live, 弄到主聊天去聊天, 不是换掉原来的, 是新增一个」
//   「但这个 live 只是一个尝试, 你千万不要碰原来主API那一套, 另外单独整个开关, 打开才走 live,
//     关掉就走老路」
//   · 新增 modules/live-chat.js (自包含): 连 Live → 发一轮 → 等它说完 → 收字; 空闲 5 分钟自动断开让位。
//   · ai-response.js 里【只加了一个 if 分支】, 原有 REST 流程一行没改:
//     window.LiveChat.isEnabled() 为假 → 一步都不进, 行为跟以前完全一样;
//     为真但连不上 / 超时 / 一个字没吐 / 跟影院抢连接位 → 收掉空气泡, 自动落到原来的 if (isGemini)/else。
//   · 设置页新增开关「主聊天走 Live 实时连接」(id=live-chat-enabled), 默认关。
//   ?v= bump: ai-response.js 0.0.89→0.0.90; 新增 modules/live-chat.js?v=1.0.0。
//   ⚠️ CACHE_VERSION 必须 bump: 新 script 标签写在 index.html 里, 不 bump 弱网首屏会拿到旧 index.html
//     (没有那个标签 → window.LiveChat 不存在 → 开关点了没反应)。
//
// v0.2.401.0 (2026-12-29): 网易云登录在 Vercel 站上 404 —— 补 Vercel 版代理函数。
//   用户实测: Vercel 站上手机号登录报 `[netease] captcha/sent HTTP 404: The page could not be found`,
//   同一个操作在 Netlify 站上正常。截图里的 `hnd1:...` 就是 Vercel 自己的 404 页标识。
//   根因: 前端把代理地址写死成 /.netlify/functions/netease-proxy, 而 api/ 目录里【没有】
//         netease-proxy —— Vercel 自然 404。Netlify 之所以好的原因是它认 netlify/functions/。
//   · 新增 api/netease-proxy-core.js (公共核心, 逻辑一行没改, 只是从 Netlify 壳里搬出来)
//   · 新增 api/netease-proxy.js (Vercel 薄壳: /api/netease-proxy)
//   · netlify/functions/netease-proxy.js 改成薄壳, 共用同一份 core (行为跟以前完全一样)
//   · js/netease-music.js: 代理地址按 hostname 选 —— *.vercel.app 走 /api/netease-proxy,
//     其余走 /.netlify/functions/netease-proxy。规则跟街景/景点 (cove-sandbox.js) 那套一致。
//   ?v= bump: netease-music.js 0.0.41→0.0.42、netease-music-app.js 0.0.44→0.0.45。
//   ⚠️ CACHE_VERSION 必须 bump: js/netease-music.js 在下面的 URLS_TO_CACHE 预缓存清单里,
//     不 bump 弱网/离线首屏会拿到旧版 (还是打 Netlify 那条 → Vercel 继续 404)。
//
// v0.2.402.0 (2026-12-29): 「带 AI 和宠物去蘑菇小镇」—— 四处断点一起补。
//   用户原话:「我想带AI和宠物去蘑菇小镇上玩的时候, 发现不知道怎么去?
//     告诉他们让他们腿儿着去吧, 他们说提示词里没有坐标, 不知道怎么能进蘑菇小镇,
//     我自己一个人点蘑菇小镇, 他们也不在」
//   探针 _reports/probe_town_bring.mjs 实测复现 (5/12 → 12/12):
//   ① 小镇是【懒加载】的 —— 用户没点过花拱门 → iframe 不存在 → townReady()=false
//      → cachedTownState=null → 「小镇那一段提示词」整个不出现 → AI 脑子里没这个地方
//      (这就是「提示词里没有坐标」)。而且 recognizeCompanionCommand 也用 townReady() 当门
//      → 用户说「去糖果屋」也认不出来。
//      → 新增 TOWN_PLACES_STATIC 静态兜底表 + townPlaces() (小镇报的优先, 静态表兜底);
//        提示词 / 认地名 / 播报地名 三处都走它。改 town.js 的 PLACES 要同步这张表
//        (探针会拿两边 id 对账)。
//      → 提示词里补上「怎么过去」: 在屋里挑一个地点走出去 = 自动从花拱门走进去, 不用坐标。
//   ② 用户在镇上喊「过来」, 人还在屋里 → 命令投给小镇 → 小镇判 actor_not_in_town →
//      一动不动 (而且静默)。→ runCompanionCommand 的 moveToOwner 先 bringToTown 再走。
//   ③ 「去小镇玩」这种【不带具体地点】的说法不认 → 新增 kind:'enterTown' +
//      COMPANION_TOWN_ENTER_WORDS; 顺带补上 candytree(糖果树屋) 的地点词
//      (另一个窗新加的, 词表原来漏了它)。
//   ④ 「你们一起过来」只有男娃收到命令 (猫那条路只在 @猫 时才走) →
//      COMPANION_TOGETHER_WORDS → 命令带 alsoPet → 顺手把猫也搬进镇。
//   ⑤ 用户追补:「你要把宠物一起修哦, 我刚才在镇上隔空喊AI男娃, 男娃进来了, 宠物进不来」
//      +「关键不止要隔空, 还要他们自己能自主进去」
//      · 猫那边 runPetCommand 的 moveOwner / movePlace 之前【不跨区】→ 猫在屋里时
//        小镇判 actor_not_in_town → 永远进不来。现在先跨区再走。
//      · 猫的【自主巡视】patrolMove 以前直接发 move (没有跨区) → 它自己溜达不进去。
//        现在先 bringToTown。⚠️ 顺手加了概率 (在镇上 60% 留镇上换地点 / 在屋里 30% 自己溜进去):
//        不然 townPlaceList() 现在有静态兜底表 → 每轮都命中 → 猫会每轮都往镇上跑、一直住镇上。
//      · 【能进还得能出】RoomServiceClient.travelPet 对「人在镇上的猫」是拒的 (actor_in_town,
//        防屋里出现第二只猫) → 猫一旦进镇, 走换房这条路【永远回不来】。
//        现在巡视里加了「在镇上待够了 → travelAcrossZones 自己走回屋里」,
//        不然它就永远住在镇上、屋里再也没猫。
//      · AI 的提示词加一句「去镇上不用谁叫你」—— 自主巡视能自己决定去。
//      · 【总闸】requestCommand 入口: 用户在镇上 + 被命令的人还在屋里 + kind==='move'
//        → 先 bringToTown 再投给小镇。这样聊天里 AI 自己写的 move、猫的 move、
//        规则层认出来的 move, 三条路一起通 (以前每条各判一次, 漏一条就是静默不动)。
//   ⑥ 新增 preloadMushroomTown() —— 后台加载小镇但不摆到用户面前。
//   配套:
//   · modules/mushroom-town-host.js 新增 preloadMushroomTown() —— 后台把小镇加载起来
//     但不摆到用户面前。⚠️ 不先加载就跨区搬人 = 2D 那边把屋里的人抹掉、小镇那边接不住
//     → 人凭空消失。bringToTown 搬之前先 preload + 等 ready。
//   · 猫那边 parsePetCommand ⓪.5 放宽成「猫在镇上 或 用户正面对着小镇」→
//     「过来」走 moveOwner (以前用户看着小镇、猫在屋里 → 落到 petTravel(花园) → 等于没来)。
//   ?v= bump: room-host.js 0.4.42→0.4.43、mushroom-town-host.js 0.2.9→0.2.10、
//             room-proactive.js 0.3.14→0.3.15、room-pet-proactive.js 0.2.13→0.2.14。
//   ⚠️ CACHE_VERSION 必须 bump: 这四个模块都在 URLS_TO_CACHE 预缓存清单里,
//     不 bump 弱网/离线首屏会拿到旧版 (还是「不知道怎么去小镇」)。
// v0.2.403.0: 仅单聊模式开关 + 单聊内置提示词去重精简。
//   index.html / settings-presets.js / ai-response.js / init-and-state.js /
//   init-event-bindingsA.js / misc-features.js 都有改动, 必须 bump 让旧缓存失效。
//
// v0.2.404.0 (2026-12-29): Live 实时聊天 —— 补「Live 专用 Key」+ 中途推新设定。
//   用户实测发现:「我现在在花园小镇上，问他我穿什么衣服，他看得清清楚楚？不会是你那个开关
//   打开没起作用吧？主API填的其他中转站，谷歌轮询是关的」→ 确实没起作用。
//   根因: 主 API 是中转站 (sk- 开头的站 Key) + 谷歌直连池关着 (getPoolKeys 直接返回 []),
//         Live 手里一把谷歌 Key 都没有 → 连不上 → 静默回退到主 API。
//         所以「看得清清楚楚」是主 API 在答 (它有看画面), 不是 Live。
//   · 设置页新增「Live 专用 Key」输入框 (type=password), 填 AIza… / AQ.Ab… 就能用;
//     留空则照旧先试主 API、再试池里的。取 Key 顺序: 专用 Key → 主 API → 池。
//   · 全部 Key 都不是谷歌 Key 时, 报错说人话 ("这几把 Key 都不是谷歌 Key…"),
//     不再只丢一句 "WebSocket 连接错误"。
//   · 新增 contextUpdate (官方 BidiGenerateContentContextUpdate, 3.8/4 Live 支持):
//     同一聊天连续多轮只连一次, 设定变了就用 {contextUpdate:{systemInstruction:…}}
//     推给模型 —— 既省掉每次握手 + 重传 16 轮历史, 又能保证人设/记忆每轮都是最新的。
//     ⚠️ 官方提醒: 只在设定真变了才发, 每次都发会让服务端前缀缓存失效。
//   ?v= bump: modules/live-chat.js 1.0.0→1.0.1。
//   ⚠️ CACHE_VERSION 必须 bump: live-chat.js 在下面的 URLS_TO_CACHE 预缓存清单里。
// v0.2.405.0: 聊天「语音控制 (TTS)」提示词精简 (ai-response.js ?v=0.0.92, 需让 index.html 重新进预缓存)。
//
// v0.2.406.0 (2026-12-29): Live 实时聊天 —— 补「看图」。
//   用户:「live连视频都能看，你怎么不给我做看图功能？」—— 第一版确实只做了文字, 把图丢了。
//   · 主聊天在【小屋那一轮】会抓当前画面 (gardenRoomCaptureFrame), 原来只给主 API 用;
//     现在也递给 Live: realtimeInput.image (JPEG, 官方规格 <= 1 FPS)。
//   · 发送顺序: 画面 → 新设定 (contextUpdate) → 本轮发言, 官方保证按序处理。
//   · ⚠️ 只在【真的有图】的那一轮发 (不是每轮) —— 每轮都发会把会话上下文撑爆。
//   · 图不是 data:image/...;base64 就跳过并当纯文字聊, 不会因为这个炸掉一轮。
//   ?v= bump: modules/live-chat.js 1.0.1→1.0.2。
//   ⚠️ CACHE_VERSION 必须 bump: live-chat.js 在下面的 URLS_TO_CACHE 预缓存清单里。
//
// v0.2.407.0 (2026-12-29): 网易云登录「发验证码」超时 —— 不是没修好, 是超时太短。
//   用户实测 Vercel 站报 `[netease] captcha/sent timeout after 10000ms`。
//   实测线上: POST /api/netease-proxy + captcha/sent → HTTP 200, 耗时 10.43s
//   (api-enhanced → 网易云那一发稳定要 ~10 秒), 而前端默认超时正好 10000ms
//   → 每次都卡在回包前被 abort。
//   · js/netease-music.js 新增 SLOW_ACTION_TIMEOUT_MS:
//     captcha/sent / captcha/verify / login/cellphone → 45000ms。
//   ⚠️ 不动全局默认 10s —— 其它接口靠 10s 快速失败, 调大会让搜索/播放跟着卡。
//   ?v= bump: js/netease-music.js 0.0.42→0.0.43。
//   ⚠️ CACHE_VERSION 必须 bump: js/netease-music.js 在下面的 URLS_TO_CACHE 预缓存清单里。
//
// v0.2.408.0 (2026-12-29): Live「回两三句就断」—— 加自动兜底 + goAway 处理。
//   用户实测:「这个 live 回个两三句话就连接超时，能回的时候倒是很快」。
//   高度怀疑是 contextUpdate 把连接弄断了 —— 因为【第 1 轮不推、第 2 轮开始推】,
//   正好是"回两句就坏"的节奏。现在:
//   · 推完 contextUpdate 紧接着这一轮就失败 → 判定"这个服务端不吃 contextUpdate",
//     本页后续不再推它 (重连时 setup 里就带着最新设定, 不需要推),
//     并【立刻重连重试这一轮】—— 用户不该看到失败。
//   · 修一个隐患: 以前是"先发 contextUpdate 再登记等回复", 万一连接被秒掐,
//     那个错误没人接 → 这一轮干等到 150 秒超时。现在先登记再发。
//   · 接上 goAway: 服务端说"我要断了"时记下来并打日志 (以前完全没接)。
//   ?v= bump: modules/live-chat.js 1.0.2→1.0.3。
//   ⚠️ CACHE_VERSION 必须 bump。
//
// v0.2.409.0 (2026-12-29): Live「断了接着聊」—— 接上 sessionResumption。//   用户:「肯定要断了接着聊啊？」
//   以前: 连接断了(约 10 分钟一次) → 重建会话 → 只重放最近 16 轮, 更早的聊天记录就没了。
//   现在: 服务端给的存档点 (sessionResumptionUpdate.newHandle) 存下来, 重连时带进 setup:
//     · 续上了 → 整段聊天记录都在, 不用重放 (只发新的一句);
//     · 续不上 → 立刻退回"重放最近 16 轮", 用户看不到失败;
//     · 换聊天 → 旧存档点作废。
//   ⚠️ 修一个坑: 存档点可能在 setupComplete 前后就到, 那时 S.chatId 还没写 →
//      认不出 handle 是哪个聊天的。现在 closeSession 之后立刻先写 S.chatId 再连。
//   ?v= bump: modules/live-chat.js 1.0.3→1.0.4。
//   ⚠️ CACHE_VERSION 必须 bump。
//
// v0.2.410.0 (2026-12-29): 小屋头顶气泡改成 DOM 版 —— 字号固定 / 框更大 / 能上下滑 / 不截断。
//   用户原话:「我的AI每次回复都比较多，在外面一条一条的气泡倒是不觉得，但在小屋里，
//             一个框显示，不但字小，还会截断，基本上看不清说了什么，要退出去主聊天框看。
//             我想的是把框加大，字体还的保持几个字那个大小，字多了显示不完就往上滑动看，
//             不要缩小字体，不要截断」
//   三个原因叠在一起:
//   ① RoomScene.bubbleFontSize 按字数降档: 26→23→21→18, 回复一长就缩成 18px,
//      再被相机缩小 → 又小又糊;
//   ② 框宽只有 300 (男娃 230), 长回复挤成一长条;
//   ③ 宿主 room-host.js 把文本截到 80 / 90 字。
//   · 新增 room-sandbox/room/room-speech-dom.js: DOM 气泡层 (固定 15px / 宽 420 或 84vw /
//     最高 46vh + 自己滚 / 一个字都不截)。没有它时 RoomScene 自动退回原来的 Phaser 画法。
//   · RoomScene.showSpeechBubble 优先走 DOM; update() 里每帧摆位; hide 里收掉。
//   · room-host.js: 80/90 字截断取消 (留 2000 字防呆上限)。
//   · 蘑菇小镇是【另一套】气泡(mushroom-town/index.html 的 .bubble): 13px 字 / 62vw 宽 /
//     80 字硬截断 / 不能滚 —— 同一轮一起改了: 字号用同一个 clamp、宽 420 或 84vw、
//     46vh 自己滚、去掉 80 字截断; 摆位也从 translate(-50%,-100%) 改成算好左/上再夹紧
//     (角色站在画面上缘时不会被顶出屏幕)。
//   ?v= bump: room.css pose12→pose14 (气泡字号改成跟旧版同一个规则: 26×屏宽/864, 下限 15px)、
//             RoomScene pose128→pose129、room-host 0.4.43→0.4.44、
//             mushroom-town-host 0.2.10→0.2.11、town.js 0.2.16→0.2.17、小镇壳 v0.2.7→0.2.8、
//             新增 room-speech-dom.js?v=1.0.0。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 改了 (room-host 的 ?v=)。
//
// v0.2.412.0 (2026-12-29): 情侣空间「信件」加信纸背景。
//   用户原话:「就是想给他写的信页面加点信纸背景，现在白白的不好看」+ 给了 5 张图。
//   · 5 张信纸放进 assets/letter-papers/ (信纸-咖啡馆 / 蓝蝴蝶 / 粉金玫瑰 / 旧乐谱 / 布与饼干)。
//   · 330--main/index.html: .letter-detail-content 从 white 改成信纸背景,
//     按信封类型自动配: love→粉金玫瑰 / classic→旧乐谱 / seasonal→蓝蝴蝶 /
//     handwrite→布与饼干 / 其余(普通)→咖啡馆。想换某一张, 改对应那条 background-image 即可。
//   · 加了一层 52% 的白纱 (::before), 只压字下面那一块 —— 信纸中间本来是空的,
//     这层保证长回复也能读清, 又不把信纸糊掉。
//   ⚠️ 5 张图右下角都带「小红书」水印。没裁 (本机没有图像处理工具), 先用着;
//     要干净版得裁掉底部再替换同名文件。
//   ⚠️ 330--main/index.html 不带 ?v=, SW 对它是 cache-first → 必须 bump CACHE_VERSION。
//
// v0.2.413.0 (2026-12-30): 信件页装饰（用户:「信好了，但整个页面白乎乎的像清水房，加点色彩花纹」）。
//   方案 B（用户拍板）: 米色渐变 + 细斜织纹 + 左上/右下金色花枝（内联 SVG, 不加载图片）。
//   · #letter-detail-page 背景换成 4 层渐变/织纹; 花枝 SVG 绝对定位铺满, 内容层 z-index 抬到 1。
//   · 底部批注栏从纯白改成半透明暖白 + 毛玻璃 (原来那条白边跟新背景不搭)。
//   · 信纸正文字色 #4a2c18 (用户:「浅色字体看着太模糊，弄成深褐色字体」)。
//   ⚠️ 330--main/index.html 不带 ?v= → 必须 bump。
// v0.2.414.0 (2026-12-30): 蘑菇小镇加「昼夜变化 + 天气」(town.js 0.2.18)。
//   用户原话:「这个蘑菇小镇能做一下昼夜变化吗？时间跟随花园小屋那边的时间，
//             有可能的话，再做点晴天，雨天，雪天随机变化的效果可以吗？特殊天气占比小，大部分是晴天」
//   · 时间跟花园小屋同一套 (room-garden-night.js): 本地 new Date(), 18:00~次日 06:00 夜 / 06:00~18:00 昼,
//     17→18 慢慢暗、5→6 慢慢亮。天空/雾/半球光/太阳光(夜里当月光)/云/地面/招牌/人物一起变; 夜里出月亮+星星,
//     窗面亮暖灯 (静态烘焙多 1 个 glow 桶)。白天晴天数值跟原来一模一样 (天空 #c8ecff / 太阳 2.3 / 半球 1.55)。
//   · 天气按「日期+段号」整数哈希排班 (不用 Math.random, 刷新不变): 每段 3 分钟, 每天本地 21:00 起排 144 段,
//     多数日子 2~4 段雨 (每段 3~6 分钟) + 其余全晴; 雨雪淡入淡出约 8 秒, 夜里也照下。
//     (降雪改成「只在冬天 + 连下几天」以及地面积雪见 v0.2.417.0。)
//   · 粒子只用 2 个 Points (雨/雪各 1 个, 晴天 visible=false 不花 draw call); 阴影仍只烘一次; 像素比/小屋暂停不动。
//   · 调试: __town.setEnv({ hour: 21, weather: 'rain' | 'snow' | 'sunny', instant: true }), setEnv({}) 恢复自动。
//   ?v= bump: town.js 0.2.17→0.2.18, 小镇壳 mushroom-town/index.html 里 town.js?v= 跟着 0.2.17→0.2.18。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 本身不带 ?v= (cache-first), 不 bump 壳还会拿旧的 ?v=0.2.17。
//
// v0.2.415.0 (2026-12-30): Live 加「测试连接」+ 收紧超时。
//   用户:「你的修复推上去以后，live根本连接超时怎么办」→ 接着说「按经验 live 应该是飞快的，
//   我填了 key，不存在兜底啊，还是一直超时不回，网是通的」。
//   · 设置页 Live 那栏加【测试连接】按钮: 连上 → 发"你好" → 等第一个字, 直接显示
//     "连接 X.Xs / 首字 X.Xs / 模型回了「通了」" 或 "❌ 失败(Ns)：<原因>"。
//     这样"卡在哪一步"不用再猜 (setup 超时 = 提示词/服务端不认; 没出第一个字 = 模型不生成)。
//   · 超时收紧: 整轮 150s → 60s; 新增首字超时 30s (Live 卡住时别再让用户干等 2 分半)。
//   · 「当前状态」那行会追加"最近一轮: ✅ X.Xs / ❌ Ns —— 原因"。
//   ?v= bump: modules/live-chat.js 1.0.4→1.0.5。
//   ⚠️ CACHE_VERSION 必须 bump。
//
// v0.2.416.0 (2026-12-30): 小屋气泡三处微调（用户看效果图后:「字体又太大了，就之前的 12 就差不多了，
//   还有对话框放人物头顶上，不要把人挡了，停留的时间长一丢丢，有时候内容看不完」）。
//   · 字号: clamp(15px,3.01vw,26px) → clamp(12px,2.4vw,14px)（回到 12 起步，跟旧气泡一样大）。
//   · 框宽: min(420px,84vw) → min(360px,76vw)，高度 46vh → 42vh（别占满屏、别挡人）。
//   · 停留: 9~45s → 12~60s（长回复多给时间）。
//   · 🔴 修定位偏移: 世界坐标→屏幕坐标原来用 (wx-view.left)*zoom*(rect/scale),
//     zoom 和 scale 只要有一层对不上就整体偏（实测气泡跑到人下面、还偏左）。
//     改成【比例映射】(世界视野矩形 ↔ 画布矩形), 不依赖 zoom/scale 具体数值。
//   ?v= bump: room.css pose14→pose15、room-speech-dom.js 1.0.0→1.0.1。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.417.0 (2026-12-30): 蘑菇小镇天气再调 —— 雨丝收细 / 经典六角雪花 / 雪只在冬天且连下几天 / 地面积雪
//   (town.js 0.2.18→0.2.19)。用户原话:「雨看着好像还粗，另外雪没有能力画成那种经典雪花图案吗，
//   没能力就算了，有能力可以改一改」「不过如果下雪的话可以安排在真实世界时间的冬天，一旦下雪可以管几天」
//   「下雪天地上可以铺上雪吗？」
//   · 雨丝: 贴图从 16px 宽换成固定 64×256, 线宽只有画面宽 ~7% 的细亮线 + 不透明度 0.5→0.42、size 0.72→0.62
//     (之前 16px 贴图里 2~3px 的线被拉大就糊成白条)。
//   · 雪花: 换成程序画的六角雪花贴图 (6 根主枝 + 每根两对分叉 + 中心小六边形, 带一圈柔光), size 0.36。
//   · 降雪排班: 只在真实世界的冬天 (12 / 1 / 2 月); 按日期哈希决定每场雪从哪天起连下 2~4 天
//     (雪天只下雪不下雨, 每天 4~7 段 × 6~12 分钟, 一天比一天少); 非雪天照旧 2~4 段雨或全晴。
//     冬天约 6 成日子有雨/雪, 其中约 14 天是雪天 (约 4 场雪), 其余全晴; 夏天 0 雪。刷新不变。
//   · 🔴 修排班换天基准: 原先把 (ms-21h)/86400000 取整 —— 在中国时区实际是本地 05:00 换天, 且 12:12 之后
//     一直卡在当天最后一段 (晚间天气其实是固定的一段)。改成按本地日历日 21:00 分天 (envDayStartOf)。
//   · 地面积雪: 在草地上叠一层透明积雪层 (CircleGeometry, y=0.02, 在路 0.05 之下, 路/广场/花边/草莓 还在雪上面),
//     雪下起来约 25 秒铺到 9 成白, 雪停后约 70 秒慢慢化掉; 同时草地/远山/路边花边/路面的颜色也往雪色靠。
//     晴天/雨天/雪化完后积雪层 visible=false 不画; 下雪时多 2 个 draw call (积雪层 + 雪粒子)。
//   · 调试: __town.setEnv({ hour, weather: 'sunny' | 'rain' | 'snow', instant }); __town.setEnv({}) 恢复自动;
//     __town.envPlanAt(ms) 可查某天排班 (. 晴 / r 雨 / n 雪, 144 段)。
//   ?v= bump: town.js 0.2.18→0.2.19, mushroom-town/index.html 的 town.js?v= 0.2.18→0.2.19。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
//
// v0.2.418.0 (2026-12-30): 小屋气泡再收一轮（用户:「怎么现在气泡还在挡脸啊。。。而且气泡框确实太大了，
//   感觉已经超出说话的范畴了，还是限制高度，字滚动显示算了」）。
//   · 🔴 挡脸的真正原因: 高度写死 42vh, 角色站得靠上时 top 算成负数 → 被夹回 8px → 反而盖住脸。
//     改成【按头顶上方的剩余空间现算 max-height】(上限 34vh, 下限 96px), 永远不盖住人;
//     空间不够时气泡自己变扁, 内容在里面滚。
//   · 框再收窄: max-width min(320px,70vw), 高度上限 34vh; 宽度改 max-content —— 短回复不再是大方框。
//   · 内边距 12/16 → 9/13。
//   ?v= bump: room.css pose15→pose16、room-speech-dom.js 1.0.1→1.0.2。
//   ⚠️ CACHE_VERSION 必须 bump。
//
// v0.2.419.0 (2026-12-30): 小屋气泡定位第二次修（用户发两张截图:「我真的服了，你昨天改的气泡专门挡脸」）。
//   截图里气泡压在角色腰上 —— 不是高度问题, 是【相机视口偏移 cam.x / cam.y 没算】:
//   相机不是从画布 (0,0) 开始铺的, 上次只做了「世界视野矩形 ↔ 画布矩形」的比例映射,
//   整体往下偏了 ~77px。
//   · 改成: 先算在【相机视口】里的位置 (cam.x + 比例 × cam.width), 再换算成 CSS 像素。
//   · 加一道保险: 拿脚的位置当参照（头脚同一个投影, 常数偏差会抵消）, 气泡底边绝不低于头顶。
//   · 探针 8/8: 无偏移落在画布中点 / cam.y=72 整体下移 72 / 画布 CSS 放大 2 倍跟着放大 /
//     相机比画布小只映射到相机那块 / 头在脚上方。
//   ?v= bump: room-speech-dom.js 1.0.2→1.0.3。
//   ⚠️ CACHE_VERSION 必须 bump。
// v0.2.420.0 (2026-12-30): 主聊天 Live「一点都连不上」+ 设置区排版竖排（用户:「还有这个live 也一点都连不上了，
//   关键是这个排版啊，竖起的，整得稀碎，话说你昨天改我影院那个live没？怎么现在影院播放也连不上了？网是通的啊」）。
//   · 🔴 真凶 ①: modules/live-chat.js 的 streamTurn() 里 t0 【根本没声明】(只在 testConnection() 里有),
//     而文件是 'use strict' → 每轮跑到最后记账那行都抛 ReferenceError:
//       成功的那轮 → 冒到 ai-response.js 被当成失败 → 自动回老路 → 用户看着像"Live 从没成功过"
//       (其实连上了、也回话了, 只是最后被扔了); 失败的那轮 → 真原因被 "t0 is not defined" 吃掉。
//     → 补上 `var t0 = Date.now();`。
//   · 🔴 真凶 ②: S._firstAt 从来没被赋值 → 30 秒首字超时必定误杀 (哪怕模型已经在吐字)。
//     → onModelText 里第一次收到字就记时间 + 撤掉那个计时器。
//   · 🔴 真凶 ③: 一轮失败后只有错误文案命中 /断开|超时|连接|setup|goAway/ 才关会话,
//     "这一轮一个字都没吐"这种不命中 → 会话一直挂着【占着这把 Key 的并发名额】→ 影院再也连不上。
//     → 任何失败都关掉会话 (存档点留着, 下一轮重连还能接着聊)。
//   · 🔴 影院那边: 影院跑在 iframe 里, 跟宿主不是一个 window, 原来两边谁都不知道对方占没占位。
//     → 加 postMessage 双向通道: 影院要连之前发 cinema:needLiveSlot (宿主把主聊天那条关掉, 影院优先),
//       影院连上/断开发 cinema:liveBusy (宿主知道该不该让路)。
//   · 设置区排版: features-1.css 的 .settings-item 带 flex-direction:row !important (行内 style 干不过它),
//     Live 那几行有 2~4 个子元素 → 被挤成一行 → 文字块压到一字宽 → 中文一行一个字 = 用户说的"竖着的、稀碎"。
//     → #live-chat-section 定向: 开关那行保持左右两列, 其余竖排; 说明文字 word-break 正常。
//   · ?v= bump: live-chat 1.0.5→1.0.6、cinema-live 2.5.3→2.5.4、features-1.css 0.0.45→0.0.46。
//   · 新探针: tests/live-chat-turn.test.cjs 26/26。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 不带 ?v= (cache-first)。
// v0.2.421.0 (2026-12-30): Live 直连谷歌「一直连不通」的真凶是网络 + 干等超时（用户:「网是好的…一直连不通」）。
//   · 实测: 本机直连 generativelanguage.googleapis.com 8 秒超时, 百度 0.3 秒 200 → 当前网络直连不了谷歌。
//     浏览器自己等 WebSocket 握手要 20~30 秒, 每把 Key 都干等, 主聊天/影院看着就像卡死。
//   · live-client.js: 新增 CONNECT_TIMEOUT_MS = 6000, 6 秒没 open 就判超时 (code=CONNECT_TIMEOUT, network=true, 文案直说网络连不上谷歌)。
//   · live-chat.js: ① collectKeys 只收 AIza…/AQ.Ab… (中转站 sk- Key 不再拿去连谷歌白等);
//     ② 连不上谷歌后冷却 60 秒, 期间主聊天直接走老路; ③ 「测试连接」无视冷却。
//   · ?v= bump: live-client 0.6.1→0.6.2、live-chat 1.0.6→1.0.7。
//   · 新探针: tests/live-connect-timeout.test.cjs 14/14; tests/live-chat-turn.test.cjs 26/26。
// v0.2.422.0 (2026-12-30): Live 能连上了, 但主聊天「只回一句话」。
//   · 真凶: live-chat.js 的 onTurnComplete 一收到第一个 turnComplete 就 resolve ——
//     而 Live 的 turnComplete 只是【音频回合】边界, 一个完整回复常横跨好几个 turn → 只拿到第一句。
//     (影院那边 2026-10 就改成"静默 2s 没新字才算说完"了, 主聊天没跟上)
//   · 改法: 每来一段新字就重置静默计时 (REPLY_SETTLE_MS = 2000), 连续 2s 没新字才收尾;
//     turnComplete 时一个字都没有 → 仍立刻按"没吐字"结束。
//   · ?v= bump: live-chat 1.0.7→1.0.8。 tests/live-connect-timeout.test.cjs 17/17。
// v0.2.423.0 (2026-12-30): 用户要求回退「6 秒连接超时」+「连不上冷却 60 秒走老路」——
//   「6秒超时的太短了，我这边首字10秒多，我也不想回退别的路径」。
//   · live-client.js: 去掉 CONNECT_TIMEOUT_MS / connectTimer, 恢复浏览器默认等待 (v0.6.2→0.6.3)。
//   · live-chat.js: 去掉 DOWN_COOLDOWN_MS / downUntil 冷却 (v1.0.8→1.0.9);
//     保留 ① 中转站 Key 不直连谷歌 ② 多回合静默 2s 收全回复 (REPLY_SETTLE_MS)。
//   · 探针改名 tests/live-chat-live-fixes.test.cjs 10/10。
// v0.2.424.0 (2026-12-30): 两处可选 Live 模型 + 影院剧情总结截断。
//   · 用户原话「我觉得这个4连接好慢啊，之前3.8的时候飞快，要不你让我两个地方可以选模型？」
//     → live-client.js: 每实例 model (opts.model, 白名单 4-live / 3.8-live, 非法回退 4-live),
//       sendSetup 用 models/<this.model>, 导出 GEMINI_LIVE_MODELS (v0.6.3→0.6.4)。
//     → 主聊天: index.html 「实时聊天」加 #live-chat-model 下拉; live-chat.js setModel() 存 config.model,
//       换模型断开旧会话, ensureSession 传 model (v1.0.9→1.0.10)。
//     → 影院: 设置面板加 #cinema-model-select; 模型存 chat.watchTogetherSettings.geminiLiveModel
//       (cinema-live.js getGeminiModel/setGeminiModel, 两处 new LiveClient 传 model, v2.5.4→2.5.5);
//       沙盒↔宿主走 cinema:keyChanged 带 liveModel / cinema:init 带 geminiLiveModel
//       (cinema-room.js 0.35.8→0.35.9, cinema-room.css 0.39.3→0.39.4)。
//   · 影院剧情总结 / 精炼截断: callViewerModelOnce 的 onTurnComplete 一收到第一个 turnComplete 就 finish
//     → 改成 armSettle() 静默 2s 收尾 (跟主聊天/handleModelText 同一套)。
//   · 新探针 tests/live-model-select.test.cjs。
// v0.2.425.0 (2026-12-30): 蘑菇小镇「新家」第一期 (town.js 0.2.19→0.2.20)。
//   · 正在写一个两层薄荷绿小屋 (房子 x=13.2 z=12.2 门朝路, 高约 8.9 米): 薄荷绿灰泥墙 + 华夫焦糖瓦双坡屋顶 + 前山墙大拱窗 / 小圆阁窗
//     + 侧坡两扇老虎窗 (拱窗 + 花箱) + 石砌烟囱 (淋面滴糖帽) + 二层木阳台 / 栏杆花箱 + 门廊焦糖瓦雨棚 / 木立柱
//     + 拱形木门 (花环 / 双壁灯) + 石阶 / 花盆 + 侧墙小披檐。
//   · 入口: 饼干围栏 ×2 段 (各 3 块板; HOME.fences 按世界坐标线段写, 以后加线段就能延长 / 围合) + 奶油顶灯柱 ×2 + 门前石板路 + 花丛;
//     窗面 / 灯罩进 glow 桶, 入夜亮灯。不包园: 院子预留 9m×9m 空地, 门前通道里不摆镇上的随机花草 / 金珠 / 小道具 / 棒棒糖树。
//   · 贴图: mushroom-town/tex/ 新加 9 张 1024 无缝 WebP (墙 / 屋顶 / 石材 / 围栏 / 木板 / 石板路 / 月季 / 无尽夏 / 朱丽叶, 共约 2.4MB),
//     按材质各并成 1 个 noBake 网格 (UV 按真实尺寸平铺), bumpMap 由贴图明暗现算; 全部进 URLS_TO_CACHE 预缓存。
//   · 2D 房间一行没动; 新家 ready=false (走到门口提示「新家还在收拾 —— 以后这里就是你的小家」), 家具交互以后再接。
// v0.2.426.0 (2026-12-30): 蘑菇小镇「新家」按参考图 5 视角重做 + 挪到棉花糖树屋西边空草地 (town.js 0.2.20→0.2.21)。
//   · 位置: HOME → (-22.6, 16.3), scale 1.0, 比上一版再往后挪 4.6m 靠后坐 —— 台阶前留出约 13m 深的院坝 (院子预留地 14.2m×10.5m 敞开草地, 以后加锦鲤池 / 花圃 / 秋千 / 长桌)。
//     大门正对主路 (world +x), 石板路从主路西沿一直通到新台阶 (台阶前缘 x≈-18.0); 入口饼干围栏 / 灯柱位置不变, 通道里不摆随机花草。
//     房子放大到面宽 6.9m / 进深 5.0m / 主屋脊 9.05m / 山尖 9.70m (+ 0.56m 石基), 烟囱顶 11m。
//   · 屋顶贴图: roof-caramel.webp 换成「屋顶纹理图」(裁 3×3 个华夫格周期 + 边缘环形融合成无缝 1024), 格子放大到每 2.4m 一格 (原 1.2m, 一格华夫约 0.4m)。
//   · 造型 (按参考图正 / 左右侧 / 背 / 屋顶俯视 1:1 重捏): 前十字山墙 (脊沿 z 正对大门, 半宽 2.12 → 右檐口收在右侧墙内) + 主屋顶前坡 2 扇老虎窗 / 后坡 1 扇 (沿坡往下挪, 侧面不露头) + 后坡靠左石砌烟囱
//     + 二层阳台大拱窗 (扇形窗棂) + 两侧各一扇窄拱窗 + 栏杆花箱 ×3 + 山尖吊灯 + 门廊焦糖雨棚滴糖 + 拱形木门 / 花环 / 石阶 + 左翼两层 (2F 联排三格拱窗带花箱, 往左让开斜檐)
//     + 左右腰线焦糖披檐 + 奶油隅石 + 侧 / 背拱窗花箱: 右侧墙一层两扇拱窗 + 二层一扇拱窗, 左侧墙二层补一扇拱窗, 壁灯在后角; 两侧山墙加高到屋脊下不漏缝。
//   · 修过: 屋脊 / 檐口圆条朝向 (沿 x)、主屋顶前坡分三段让开山墙 (檐口 + 滴糖也分段, 不穿过山墙斜檐)。
//   · 碰撞 / 机位: 主障碍圆 r 3.7, 补 HOME_OBSTACLES (门廊 / 台阶 / 墙角 / 左翼); 点击热区 r 5.2 高 12.4; 近景机位改成正对 yaw、高 5.3、dist 13.2。
//   · 贴图仍是 9 张 (只替换 roof-caramel.webp, 路径不变), URLS_TO_CACHE 不加新项; 2D 房间一行没动。
// v0.2.427.0 (2026-12-30): 花园小屋头顶气泡「精准挡脸」第 3 次修 —— 这次找到真因了。
//   · 真因 (CSS 包含块): .room-speech-layer / .room-speech 之前是 position:fixed, 但它们的祖先 .room-card 设了
//     backdrop-filter: blur(20px) —— 按 CSS 规范, 带 filter / backdrop-filter 的元素会成为 fixed 后代的包含块。
//     所以气泡的 left/top 一直相对 .room-card 左上角算, 不是相对窗口 (实测整体往下偏 ~51px、往右偏 ~11px),
//     正好压在角色头上。前两次修的投影本身没错, 错的是定位原点。
//   · 修法: 气泡层 / 气泡改 position:absolute (相对 .room-game-frame), tick() 每帧量气泡层自己的
//     getBoundingClientRect(), 把投影结果换算成相对层的坐标再写 left/top, 边界也按层尺寸夹。
//   · 额外: 角色贴着画面上沿、头顶上方不足 72px 时, 气泡自动躲到角色左侧 / 右侧 (横向让开贴图);
//     两侧都太窄才退回贴层顶并压扁滚动。角色贴图本身的透明上边距 (30px 左右) 保留, 气泡不盖脸。
//   · ?v= bump: room.css pose16→pose17、room-speech-dom.js 1.0.3→1.0.4。
// v0.2.428.0 (2026-12-30): 蘑菇小镇天气接入真实世界 (town.js 0.2.21→0.2.22)。
//   · 用户:「能不能读一下当地的天气预报，然后让小镇的天气和真实世界同步呢？」「我项目里有一个高德地图的MCP可以实时查询天气」
//   · 新增 api/weather-core.js (公共核心) + api/weather.js (Vercel 薄壳 /api/weather) + netlify/functions/weather.js (/.netlify/functions/weather):
//     优先高德实况 (v3/ip 客户端 IP→adcode → v3/weather/weatherInfo?extensions=base; key 取环境变量 AMAP_KEY 或前端从
//     「设置 → MCP → 高德地图」本地配置带来的 X-Amap-Key 头, 不记日志不回传), 没 key / 高德失败 → Open-Meteo
//     (Vercel geo 头 / ipwho.is 定位); 上游全挂返回 502。只返回 sunny / rain / snow + 中文天气现象 + 温度 + 地点。
//   · town.js: 每 10 分钟拉一次 (首帧后 1.8s 首拉; online / 回到前台补拉), 结果缓存 localStorage 2 小时;
//     拿到后 envUpdate 5 秒内切目标, 雨雪淡入淡出 / 积雪层照旧; 拉不到 / 离线 / 旧缓存过期 → 自动退回 0.2.18 哈希排班;
//     真实世界下雪不看月份。昼夜没动 (仍本地时钟 06:00~18:00 跟花园小屋对齐)。
//     调试: __town.weather() / __town.weatherRefresh(true) / __town.weatherApply({...})。
//   · ?v= bump: town.js 0.2.21→0.2.22, mushroom-town/index.html 的 town.js?v= 0.2.21→0.2.22。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first); 新 api 函数不进 URLS_TO_CACHE (API pass-through)。
// v0.2.429.0 (2026-12-30): 蘑菇小镇 天空有太阳/月亮 + 右上角可切天气地点 (town.js 0.2.22→0.2.23, mushroom-town/index.html 加了 #wcity 按钮+面板+CSS)。
//   · 用户:「晚上天上有星星没月亮, 白天都是阴天没有大太阳的晴天, 天上也没有太阳, 可以增加吗」
//     → 太阳/月亮 0.2.18 就有, 但固定在世界坐标仰角 36°~41°, 默认镜头俯角 20.6°+fov50° 顶边只到仰角 4.4° → 永远在画外;
//       现在挂到 camera 上, 每帧由 envPlaceSky() 按 fov/aspect 摆到画面天空 (太阳右上 / 月亮左上), depthTest:false 不被山挡;
//       月亮换成有圆盘+月海的新贴图; 晴天天空色 0xc8ecff→0x9bd8ff, 白天两盏灯略亮; 星星 2.0→2.6。
//   · 用户:「我在成都按真实天气一辈子看不到雪, 可以伪造其他省份的天气吗?」
//     → 右上角新增「天气地点」按钮 (☀ 成都 晴 8°), 点开城市面板: 自动定位 + 30 个城市 (哈尔滨/长春/乌鲁木齐/拉萨/西宁…在前);
//       选了城市 → 请求带 adcode+city+lat+lon (高德直接查 adcode, Open-Meteo 直接按经纬度), 绕过 IP 定位; 存 mushroomTown.weatherCity.v1。
//     → 顺带修: 切换地点时作废在飞的旧请求 (weatherGen)、清掉旧地点缓存; 调试 __town.weatherCity(city|null) / __town.weatherCities。
//   · 服务端: api/weather-core.js 挪到 lib/weather-core.js (Vercel Hobby 每次部署最多 12 个 Serverless Function, api/ 已占满 12 个)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.430.0 (2026-12-30): 蘑菇小镇 横屏太阳抬高 (town.js 0.2.23→0.2.24, index.html ?v=0.2.24)。
//   · 用户:「太阳都要落到地平线了…太阳不是应该放在天上吗」—— 横屏 fov50 + 俯角0.36 时地平线在离顶边 ~10% 处,
//     太阳放在 (0.58, 0.80) 正好贴远山; 现在横屏改 (0.34, 0.90)、缩放 0.56→0.42, 整颗悬空且避开右上角天气按钮。
//     竖屏 fov74 地平线在 ~25%, 太阳 (0.58, 0.80) 本来就高, 不变。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.431.0 (2026-12-30): 蘑菇小镇 太阳/月亮改回世界坐标 + 东升西降 (town.js 0.2.24→0.2.25, index.html ?v=0.2.25)。
//   · 用户:「月亮始终在屏幕上的固定位置, 旋转镜头月亮没移动…别加到 camera 里, 放到 scene 的远景世界坐标上…缩小一点, 再放高一点」
//     「太阳还是矮了, 除非你做的东升西降」。
//   · 太阳/月亮从 camera.add 改回 scene.add, 半径 260, 尺寸 30/25 (角直径约 6.6°/5.5°), depthTest 恢复 true 会被房子远山云挡住;
//   · envPlaceSky() 按真实小时算世界坐标日轨: 太阳 05:30 右(东)升 → 正午中天最高 → 18:00 左(西)落; 月亮 18:00→06:00 东升西落;
//     默认俯角 0.36→0.27 多露天空 (地平线离顶 ~10%→~21%), 正午太阳挂在城堡上方; 只在 envUpdate/envSnap/resize 更新, 绝不跟镜头。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.432.0 (2026-12-30): 蘑菇小镇 新家按效果图重做 (town.js 0.2.25→0.2.26, index.html ?v=0.2.26)。
//   · 用户:「放开当前视野可见范围的圆形移动边界」「整栋新洋楼向后方绿地大幅后退、朝向转正」
//     「主体横向拉宽 1.3~1.5 倍」「华夫格屋顶增大 repeat 平铺密度、roughness 约 0.75」
//     「移除窗户下方机械等间距排列的月季阵列, 改为贴合栏杆的自然藤蔓」。
//   · 走路半径 32→50 (草地圆 58 / 积雪 56 / 阴影相机 ±48 + mapSize 2048); 房子 x -22.6→-32 后退 9.4m、
//     朝向转正、门前留 25.5×13.2m 院坝; 面宽 6.9→9.4 (×1.36); 屋顶 repeat ×1.5 + normal 1.5;
//     门廊两根奶油石柱承重; 窗下月季阵列换贴栏杆藤蔓; 四角铜落水管。
//   · 顺手修两个旧 bug: homePathGeo 三角形朝下被背面剔除 (石板路从没画出来过) / addArchWindow 窗面 z 0.034→0.042
//     (矩形窗面被窗套底板挡住, 夜里只有半圆拱亮)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.435.0 (2026-12-30): 蘑菇小镇 糖果树屋挪开让出门口小路 + 删掉石板路两侧等距花排 (town.js 0.2.26→0.2.27, index.html ?v=0.2.27)。
//   · 用户:「房子门口那条直通主路的小路很难顺利走出来, 路口挤着树屋和占卜屋…能不能把树屋往远离游乐场那个方向挪开一点」
//     「小路两边整整齐齐的那一排等间距摆放的花也太扯淡了先删掉, 我以后做院子再想怎么安排花草」。
//   · PLACES candytree (-8.8, 21.4) → (-9.4, 25.0) (南移 3.6m, 远离游乐场): 树冠离石板路边约 1.2→4.8m,
//     点击热区离石板路边约 0.2→3.8m, 离占卜屋 9.1→12.7m; 滑梯/邮箱障碍跟着房子走, CANDYTREE_OBSTACLES 不用改。
//   · buildHomeEntrance 删掉石板路两侧 16 丛等距 homeFlower (无尽夏/朱丽叶); 墙脚花丛 / 花箱 / 藤蔓不动。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.436.0 (2026-12-30): 蘑菇小镇 五间店退后拉开间距 + 点地面不再被算成点房子 + 家门口石板纹理放大 (town.js 0.2.27→0.2.28, index.html ?v=0.2.28)。
//   · 用户:「每次走到烘焙坊、旅行社和前面糖果屋那一坨就卡住…明明点击的是地面, 总被算成点烘焙坊或者旁边那个房子; 把这些房子退后一点,
//     占卜屋和旅行社一起往游乐场那个方向挪一点, 给家的出门小路留点开阔空间, 房屋之间都留一点距离」。
//   · PLACES: 占卜屋 (-6.6,12.6)→(-7.7,10.4), 旅行社 (-7.6,5.4)→(-9.0,2.2), 糖果屋 (-8.0,-3.8)→(-8.4,-6.0),
//     烘焙坊 (7.1,9.4)→(7.9,9.4), 冒险馆 (7.4,1.4)→(8.4,1.4); 屋顶间距 占卜屋↔旅行社 1.0→2.1m, 旅行社↔糖果屋 0.5→2.2m,
//     占卜屋蘑菇顶离石板路北沿 压路上0.35m→留1.85m; 门口奶油垫 / 近景机位 / 障碍圈 / 热区全按 p.x/z 自动跟随。
//   · 点选 (onTap + 探针 hitTest 共用 pickAt): 不再只靠隐形圆柱热区按射线距离取最近 (圆柱又高又胖, 点地面的射线先穿过它 → 算成点房子,
//     还把女娃支到门口奶油垫 + 镜头锁死近景)。现在: 猫 → 正面门热点 → 真几何命中 (mergeGeos 按顶点区间记 placeRanges, 招牌/贴图墙记 pickPlace)
//     → 地面落点在 zoneR 圈内才算点房子, 否则走地面 → 点天: 圆柱热区兜底。近景里再点同一间房 = 退出近景回到跟着人。
//   · 家门口石板路用的就是 房屋素材/石板纹理.png (tex/path-flagstone.webp); 平铺 1.15→2.0 米一格 + 底色微暖 (石板缝更清楚)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.437.0 (2026-12-30): 花园小屋 AI 男娃自主巡视修复 —— 一次巡视 = 一句心里话 + 一个行动 (room-proactive.js 0.3.15→0.3.18, ai-group.js 0.0.56→0.0.58)。
//   · 巡视专用 room-autonomy 上下文 (人设/记忆/世界书/总结/历史全保留, 只换后台活动 API), 不再套用「主动发消息」提示词。
//   · 反重复: 自己的废稿 + 只取上一轮之后宠物的新话; 撞回声重试一次, 还重复就保留动作、台词不播; temperature 0.95。
//   · 宠物的话 (最近 6 条 + 历史里 [宠物 名字]) 必须用自己的话回应, 不许照抄 / 复述 / 只喊名字。
//   · 每轮必写一句心里话: 只给动作没写 text → 补问一次; 只说话没给动作 → 补问一次, 仍无动作则整轮跳过。
//   · 用户看着这间屋时家具清单只列当前房 (封住「挑别屋家具 → 每轮被 user_watching 跳过 → 死循环」); 失败家具下一轮点名别再挑。
//   · 行动播报改第一人称 room_autonomy (含 enter); 人在镇上做屋内 use 先跨区回屋, 失败原因向上冒泡不静默; 用户看着时绝不切房。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.438.0 (2026-12-30): 花园小屋巡视「完全没有行动小字」—— 认不出的动作不再静默丢掉 (room-proactive.js 0.3.18→0.3.19)。
//   · parseAutonomy 兜底: action 写成动词 (fish/sit/water…) 但带 furniture_id、没写 action 只写家具+交互、
//     action 写成 go 但带 target.place、给了中文房间名 → 都能救回成 use/move/enter; 真认不出的记进 dropped。
//   · action:"say" 不算动作 (播报行动时没词可播 → 只有话没有行动小字), 当台词处理并触发补问。
//   · 只说话没动作的补问里把认不出的动作原样贴给模型看 + 给出正确格式; 末了还不行把模型原样打进日志。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.439.0 (2026-12-30): 花园小屋巡视「像猫那样」代码兜底动作 + 播报带出发地 (room-proactive.js 0.3.19→0.3.20)。
//   · 行动播报写成「从客厅走到卧室，躺到…」/「从蘑菇小镇回到了花园」/「从客厅走到了花园」(同屋/没传出发地保持旧文本)。
//   · 模型两轮都只给心里话、不给动作 → pickFallbackAction 代码兜底挑一件稳当的事做
//     (坐/躺/泡澡/搓泡泡/看书/忙活/开电视/钓鱼; 不碰做菜/农活/插花/堆肥; 跳过上一轮失败的家具; 优先别的房间;
//      人在镇上→先 enter 回花园; 用户看着→只挑当前这间房); 没东西可兜底才整轮跳过。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.440.0 (2026-12-31): 主聊天 Live 先【不推 contextUpdate】 (live-chat.js 1.0.10→1.0.11)。
//   · 用户判断「聊几句就断」是每轮推新设定/记忆把连接弄断的, 拍板先不推, 等 10 分钟重连时 setup 再刷新。
//   · live-chat.js 新增 PUSH_CONTEXT_UPDATE = false: 连接复用期间不再因 systemPrompt 变化而推 contextUpdate;
//     改回 true 即恢复老行为。其余 (首字/回合计时、Key 轮询、回退主 API) 一行未动。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.441.0 (2026-12-31): 悬浮球加「实时聊天」开关 + 删掉「宠物屋」那项。
//   · 用户原话:「给那个 live 实时聊天在悬浮球里加个开关, 我想开就开, 想关就关, 免得每次都去设置里搞;
//     另外把悬浮球里的宠物屋那个选项删掉, 宠物屋可以直接点宠物进, 那个悬浮球里的有点多余」
//   · floating-ball.js: 菜单删掉 data-action="pet-nest" 项 (openPetNest 入口不动, 桌宠/宠物屋图标照旧);
//     新增「实时聊天 · 开/关」项 → setLiveChatEnabled → LiveChat.setEnabled (顺带同步设置页复选框 + 关掉时断连接)。
//   · companion-layer.js: 沙盒那份悬浮球同步删「宠物屋」+ 加「实时聊天」; 就地转发给宿主, 不退出影院/读书屋/云中漫步。
//   · cinema-room.js / reading-room.js / cove-walk-host.js: 接住 xx:toggleLiveChat 转发。
//   · ?v= bump: floating-ball.js 0.0.45→0.0.46、cinema-room.js 0.35.9→0.35.10、
//     reading-room.js 0.1.13→0.1.14、cove-walk-host.js 0.1.14→0.1.15、
//     companion-layer.js 0.2.2→0.2.3 (三个沙盒页一起)、cinema-sandbox 的 cinema-room.js 0.35.9→0.35.10。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.442.0 (2026-12-31): 蘑菇小镇 走路防卡死 + 手机降负 (town.js 0.2.28→0.2.29, index.html ?v=0.2.29)。
//   · 用户:「走到巧克力喷泉那里就怎么都绕不进去那个弧形路面, 到不了游乐场那里去, 怎么点地面都没用,
//     别的地方又能去, 但后来退出去再进, 又行了」
//     「刚进是正常的, 但走几步就开始有的道路不能走了…如果频繁缩放旋转角度看小屋, 就会闪退, 踢回桌面」
//   · 病根 ① (卡死): pushOutOfObstacles 是单遍顺序推, 障碍圆一多就形成「凹兜」; stepActor 里每帧朝目标走
//     又被推回来 → 位置永远不变但 dist 永远 > stopDist → 永久卡在「走路中」。而点地面的 walkTo() 没有
//     超时, 所以这一卡就是永久, 只有退出小镇重生才恢复。实测 (探针 walk2): 喷泉南缘 → 游乐场那条路
//     【一步都走不动, 11.8 秒停在 (0, 2.95)】= 正好是喷泉障碍半径 2.95。
//     → 修法: ① 贴墙滑行 (被顶回来时沿切线 ±29°/54°/80°/109° 试走, 挑「走得动 + 更接近目标」的)
//            ② 卡住兜底 (2 秒位置没动 → 停下 + 提示「那边过不去」, 不再永久卡着)。修后 7 段里 6 段到得了。
//   · 病根 ② (闪退): 手机贴图为 1024² 的 9 张 webp ≈ 51 MB 显存, 在 412pt 屏上每米要 162 像素而屏幕只要
//     约 25 → 6 倍白烧。iPhone 11 上「频繁缩放旋转 = 整屏重绘 → 显存顶不住 → 被系统杀」。
//     → 手机: 贴图 1024²→512² (51→13 MB)、法线图 512²→256²、关 MSAA、阴影 2048²→1024²;
//       实测贴图 11.93 MP → 4.40 MP、显存 60.5 → 22.3 MB (-63%), 桌面不受影响。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.445.0 (2026-12-31): 2D 小屋 + 3D 蘑菇小镇 = 同一个虚拟生活空间 (一个世界一个坐标)。
//   · 小镇只渲染: companion/pet 初始不在场, presence 不再锁存位置 (非移动中总是采用 2D 权威坐标);
//     走到/停下时回报 actorPos → 宿主写回 2D 存档 (跨重启从最后位置继续)。
//   · room-host: 去掉 syncWorldPlacement 用小镇状态回写 2D 的旧逻辑; 命令按【被命令角色所在区】路由
//     (不管用户在不在镇上); 只有去镇上地点的 move 才自动搬进镇。
//   · 男娃/宠物 10 分钟节奏 + 用户 10 分钟不说话才开始巡视; 巡视不再要求「这次先开过小屋」;
//     激活首跑不再 force; 说话位置按角色所在区 (2D 小屋或小镇)。
//   · 宠物 ↔ 爸爸: 宠物说话后不立刻回 —— 先记下 (pet:spoke), 男娃下一次巡视开口时那一句直接回它 (room_say direct);
//     宠物下一次巡视说话时会看到爸爸这句 (chatLines 里「名字（对你说）：…」) 再接回去。room-proactive 0.3.22 / pet-speech 0.1.7。
//   · RoomServiceClient: 首次进镇默认落点按角色区分。
//   · ?v= bump: index.html (chat-interface 0.0.47 / ai-response 0.0.93 / ai-group 0.0.59 /
//     room-host 0.4.45 / mushroom-town-host 0.2.12 / room-proactive 0.3.22 /
//     room-pet-proactive 0.2.15 / pet-speech 0.1.7 / pet-nest.css 0.0.25); room-sandbox 0.1.25 (main.js pose139)。
//   ⚠️ CACHE_VERSION 必须 bump: index.html 的 ?v= 对 PWA 老标签页不生效。
// v0.2.447.0 (2026-12-31): 院落花藤秋千【只挪位置】(town.js 0.2.33)。
//   用户: 「只保留秋千位置的移动, 花的改动先回退」→ 秋千从门前挪到房子左侧 (SWING x=-28.5, z=26.0;
//   HOME.yard z1 24.2→28.6), 0.2.32 的花团/抱枕/木料改动全部回退 (花又变回原来的花片)。
//   ?v= bump: mushroom-town/index.html 里 town.js?v=0.2.32→0.2.33。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.448.0 (2026-12-31): 蘑菇小镇新家外观 (手机 AI 改的, 由电脑端合并进 0.2.33 → town.js 0.2.34)。
//   · 删掉全部蜂蜜滴 (檐口 / 山尖 / 烟囱挂滴)、阳台两侧石壁柱、门廊陶盆与花箱、栏杆花箱、藤蔓、墙脚花丛;
//   · 左翼正面改 二层两个小拱窗 + 一层两个大拱窗; 左/右侧 阁楼小窗 + 二楼三窗 + 一层三窗;
//     背面 一层三窗; 屋檐侧板法线参数修正; 老虎窗花箱删掉。
//   · ⚠️ 手机那份是 0.2.29 的底 (没有秋千) → 用 git merge-file 三方合并到 0.2.33: 秋千 / 位置移动都保留。
//   ?v= bump: mushroom-town/index.html 里 town.js?v=0.2.33→0.2.34。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.449.0 (2026-12-31): 秋千再往左往后挪一点 (离房子更远) + 座椅加宽 2.6→3.1 (town.js 0.2.35)。
//   HOME.yard z1 28.6→29.4; ?v= bump: mushroom-town/index.html 里 town.js?v=0.2.34→0.2.35。
// v0.2.450.0 (2026-12-31): 秋千座椅进深 0.62→0.82 (坐垫 0.76 深, 靠背/扶手/腿/抱枕跟着后移) (town.js 0.2.36)。
//   ?v= bump: mushroom-town/index.html 里 town.js?v=0.2.35→0.2.36。
// v0.2.451.0 (2026-12-31): 蘑菇小镇 · 游乐场开张 —— 点城堡拱门 → 选一版 → 进 Astra 游乐园 (全屏覆盖层)。
//   · 新增 mushroom-town/parks/: astra-1.html (Lumière Park) / astra-2.html (LUNA PARK) —— 来自
//     satsuki-c6s/ai-3d-amusement-park (MIT, LICENSE 同目录), importmap 改本地 vendor;
//     vendor/three.module.min.js (three r169) + vendor/controls/OrbitControls.js + 两张缩略图 thumb-1/2.png;
//     两版右上角加了「← 回蘑菇小镇」「换 … 看看」(仅 iframe 内显示)。
//   · mushroom-town/town.js 0.2.36→0.2.37: PLACES 的 playground 改成 ready: true + 城堡拱门点击热点 (gate/gateSize)。
//   · modules/mushroom-town-host.js 0.2.12→0.2.13: mushroom:open target 'playground' → 选一版面板 + 覆盖层 iframe
//     (openParkPicker / openPark / closePark; park:back / park:swap 消息)。
//   ?v= bump: 宿主 index.html 里 mushroom-town-host.js?v=0.2.12→0.2.13; 沙盒 index.html 里 town.js?v=0.2.36→0.2.37;
//     mushroom-town-host.js 里 SANDBOX_URL ?v=0.2.9→0.2.10。
//   ⚠️ CACHE_VERSION 必须 bump: URLS_TO_CACHE 新增 parks/* 且 mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.452.0 (2026-12-31): Lumière 游乐园 (astra-1) 融进蘑菇小镇同一场景 (town.js 0.2.37→0.2.38)。
//   · 用户: 「怎么才能像蘑菇小镇一样让我们进去走动, 乘坐游乐设施, 还要 AI 能去巡视」
//     → 不再是城堡拱门弹「选一版」全屏覆盖层, 而是小镇北边同一片草地上的园区 (PARK_Z=-55), 点拱门 / 点地面就走进去。
//   · town.js 0.2.38: import ./parks/astra1-park.js (buildAstraPark) 挂进 scene; 公园障碍圆折成世界坐标并进 obstacles;
//     进园 / 出园 / 园内绕行在「门外 + 门里 + 园内 17 个路点」上跑可见性图 + Dijkstra (routeVia), 镇上走路一点不变;
//     点旋转木马 / 摩天轮 / 过山车 (ridePick 不可见代理) → 走到上客点 → 坐下 → 每帧跟着座位走, 再点一次下车;
//     PLACES 末尾加 carousel / ferris / coaster / fountain 四条 (park:true, 只登记地方不建房) → 猫 / 男娃能被叫去巡视;
//     园里没有一盏 PointLight (只调自发光 + 光晕 sprite 显隐), 会动的组不投影, 太阳阴影范围不变, 手机不加灯。
//   · modules/room-host.js 0.4.45→0.4.46: TOWN_PLACES_STATIC + COMPANION_TOWN_WORDS 补 4 个园内地点 + 「游乐园」(playground)。
//   · ?v= bump: 宿主 index.html 里 room-host.js?v=0.4.45→0.4.46; mushroom-town-host.js?v=0.2.13→0.2.14
//     (SANDBOX_URL ?v=0.2.10→0.2.11); 沙盒 mushroom-town/index.html 里 town.js?v=0.2.37→0.2.38。
//   ⚠️ CACHE_VERSION 必须 bump: URLS_TO_CACHE 新增 parks/astra1-park.js 且 mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.453.0 (2027-01-01): 游乐场正门 (门头) 打通 + 拱门加宽到跟园区绿色门一样宽 + 「游 乐 园」三个立体字挂在外面拱门上 (town.js 0.2.38→0.2.39)。
//   · 用户: 「从正门进, 点进入游乐场, 却进不去, 卡在门缝里」「小尖顶蘑菇不挪走要做门头, 大圆蘑菇挪走」「游乐园三字能做成立体字吗? 一个一个地放到外面的拱门上面去,
//     不要卡在绿色门上, 外面的拱门才是游乐园的正门」「外面拱门的宽度和里面原游乐园的门宽度不一致, 给外面的加宽, 和绿色门一致」。
//   · town.js 0.2.39: buildCastle 只建门头 (四角小尖顶塔 + 垛口矮墙 ± 前后各留洞口 + 加宽的粉拱门 + 两侧城墙);
//     原来那颗大圆蘑菇拆成 buildCastleMushroom, 摆到门头东侧城墙后 (CASTLE_MUSH 14.6,-18.4), 单独一组进烘焙 + 自己一颗 r=3.8*scale 障碍圆;
//     拱门加宽: CASTLE_GATE { half:5.263, postH:2.842, tube:0.26 } (局部 = 世界/0.95) → 世界柱距 10m、拱圈半径 5m, 跟园区绿色门 (本地 x=-3, 柱 ±5) 一致;
//       castleWallOpen(a) 拆掉正面整段矮墙, CASTLE_TOWERS 把前面两座门塔挪到拱门两侧外面 (±6.85, 6.5), 两侧直墙从 half-0.36 开始接上,
//       障碍: 正面只堵柱子 (r0.6 @ ±5.0) + 门塔 r1.25 → 中间约 6.6m 净宽能走; 门头正门口不再长棒棒糖树 (buildProps lollipop 跳过 |x|<7.6, z -15..-7.5);
//     「游 乐 园」三个【立体字】: glyphLoopsPx (canvas 画字 → marching squares 取轮廓含内孔 → 环劈两半 RDP 抽稀) + extrudeGlyph (ExtrudeGeometry, 厚 0.4 局部 ≈ 0.38m),
//       CASTLE_LETTERS [游 粉, 乐 黄, 园 蓝] 沿拱顶弧线逐个排开 (中间「乐」最高), 字高 1.62 局部 ≈ 1.54m, 带 emissive 0.28 夜里也看得清, castShadow false, noBake 留实物;
//       ⚠️ 坑: 闭合折线首尾同点直接 RDP 基线长 0 → 点全被扔光 → 字变成空网格, 已先劈成两段再抽;
//     绿色门 (大圆蘑菇那扇原来的入口, 公园本地 x=-3) 不再挂招牌 (去掉 LUMIÈRE 牌, parks/astra1-park.js 1 行改动); 门头小木牌「游乐场」挂到右门塔 (6.85, 3.3, 6.5);
//     PLACES playground 门热点 gate [0,4.0,6.5] / gateSize [9.9, 7.8, 1.0] (整扇大门能点);
//     routeVia 新增 PARK_ARCH_FRONT (0,-8.7) / PARK_ARCH_BACK (0,-24.3): 从镇上去园区先穿门头拱门, 出园回镇上反过来穿。
//   · ?v= bump: 宿主 index.html 里 mushroom-town-host.js?v=0.2.14→0.2.15 (SANDBOX_URL ?v=0.2.11→0.2.12);
//     沙盒 mushroom-town/index.html 里 town.js?v=0.2.38→0.2.39。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= 走 cache-first; astra1-park.js 预缓存 URL 不带 ?v= (模块里 import 带 ?v=1 → 去 query 匹配)。
// v0.2.454.0 (2027-01-01): 游乐园门头挪到园门线 + 长城围墙包住全园 + 圆体立体字 + 二楼阳台月季 + 走路改网格 A* / 点门穿门洞 (town.js 0.2.39→0.2.41)。
//   · 用户: 「用正门的长城围墙把后面的游乐园全部包围起来」「整个围墙向后推进」「小尖顶蘑菇不挪走要做门头, 大圆蘑菇挪走」
//     「三个字改用系统圆体 (iPhone 圆体-简 / Windows 幼圆)…胖胖的糖霜字」「既然你都修到这里来, 那就把走路一起修一下…
//      从外面走进游乐场, 不管点任何地点, 小人都会先大老远回一趟正门口的位置再去; 出就更出不去了, 每次走到门口想出去,
//      点门就会弹进入游乐园, 出不去又给小人放门口, 等于是把从里面点击游乐园的门当成从外面点击了」。
//   · town.js 0.2.41:
//     ① 门头 (buildCastle) 挪到园门线: PLACES.playground x/z = (-3,-33.675), scale 0.95 → 局部 R=6.5 正好压在公园南围栏 z=-27.5 上;
//        圆弧低墙删掉、四座小尖顶塔留门口、绿色灯带拱门 (PARK_GREEN_ARCH) 外移替换粉拱、大圆蘑菇单独建在 CASTLE_MUSH (14.6,-18.4);
//        长城围墙 南 z=-27.5 / 西 x=-40.2 / 东 x=40.2 / 北 z=-85.2 + 8 座墙塔; 门洞 = 绿色拱门两柱之间 (x∈[-7.2,1.2]);
//        buildPlace 城堡障碍圈按南/西/东/北墙段 + 门塔 + 墙塔 + 拱门两柱 + 大圆蘑菇逐一补 (obstacles 637 个);
//     ② 「游 乐 园」三个圆体立体字 (系统圆体轮廓 + 圆头描边, 方案B 粉/奶黄/天蓝) 按绿色拱门弧顶重排, 字高 1.69m; 气球/招牌跟着门塔挪;
//     ③ 走路: routeVia 里的旧门头路点 PARK_ARCH_FRONT/BACK(0,-8.7)/(0,-24.3) + 19 点路点图 PARK_NODES 全删 → 园内 0.5m 网格 A*
//        (navGetGrid / navGridPath, 障碍现栅格化 margin 0.26, segClear 抽稀), 镇上的贪心直走不变;
//        实测 门口→旋转木马 45.6m→31.1m、园内(-3,-40)→游乐场落点 20m 绕→7.8m 直走、旋转木马→镇上 70.7m→36.1m;
//     ④ 点游乐场门头/城堡不再 goPlace(playground): passParkGate() 园外点→走到园里 (-3,-30.4), 园里点→走到门外 (-3,-26.1) (无 toast);
//        pg.zoneR=0 → 点门口草地 = 普通走到那块地;
//     ⑤ 0.2.40: 二楼阳台月季花球 buildBalconyRoses (tex/rose-garland.png) + 秋千花球换新图集 (tex/swing-garland.png)。
//   · ?v= bump: 沙盒 mushroom-town/index.html 里 town.js?v=0.2.39→0.2.41。
//   ⚠️ CACHE_VERSION 必须 bump: URLS_TO_CACHE 新增 swing-garland.png / rose-garland.png 且 mushroom-town/index.html 不带 ?v= (cache-first)。
// v0.2.455.0 (2027-01-02): 蘑菇小镇新天色时间表 (晨曦 + 晨雾) + 白天分晴天/多云/阴天/雨天/雪天 + 影子只跟晴/多云走 (town.js 0.2.41→0.2.42)。
//   · 用户: 「现在早上 6 点就直接大天白亮了, 而实际天色还黑乎乎的, 我想的是早上 6 点到 8 点定为晨曦, 世界光线白暗白暗的,
//     弄点雾气; 8 点到下午 5 点定为白天, 分晴天 (光线最亮堂, 地上建筑有影子), 阴天 (光线不那么亮, 建筑没有影子),
//     雨天 (下雨加阴天那个光线和无影子), 雪天 (下雪加阴天光线无影子); 只有晴和多云才最亮有影子;
//     晚上 5 点到 7 点叫黄昏, 按现在的来, 7 点以后彻底天黑」。
//   · 时间 (town.js envDaylightOf / envDawnOf): 19:00~05:30 全夜 → 05:30~06:00 天刚泛白 → 06:00~08:00 晨曦
//     (dayK 0.3→1, 晨雾权重 dawnK=1; 颜色往雾色洗白 + 雾 near 58→28 / far 135→~89 + 两盏灯压暗约 1/4) →
//     08:00~17:00 白天 → 17:00~19:00 黄昏 (18:00 最橙, 19:00 整全黑; 还是原来那套 d/u/n 黄昏色)。
//     太阳改 06:00 升 / 19:00 落, 月亮 19:00 升 / 次日 06:00 落; 晨曦里星星/月亮淡出。
//   · 天气 5 种: sunny 晴 / cloudy 多云 / overcast 阴 / rain 雨 / snow 雪。多云 = 跟晴天一样亮、有影子 (天色略浅/太阳略淡/影子 0.84);
//     阴 = 雨天那套灰光 + 雾, 无影子, 不下雨; 雨 = 阴的光线 + 雨丝; 雪 = 阴的光线 + 雪花 + 积雪。
//   · 影子: 改用 three r170 的 sun.shadow.intensity 淡入淡出 = d × (1-阴云) × (1-晨曦) × (1-0.16×多云); 阴影贴图仍只烘一次。
//   · 真实天气 (lib/weather-core.js): 高德文字 多云/少云→cloudy, 阴/雾/霾/沙尘→overcast; WMO 2→cloudy, 3/45/48→overcast。
//     兜底哈希排班多 2~4 段多云 + 1~2 段阴; 右上角天气小标多 ☁ / ⛅ 两个图标。
//   · 探测: __town.setEnv({ hour, weather: 'sunny'|'cloudy'|'overcast'|'rain'|'snow', instant }); __town.env() 多 phase/dawn/over/cloudy/shadow。
//   · ㉑ 影子方向跟太阳走 (2027-01-02 用户: 「影子本来应该在太阳位置相反的方向, 结果现在影子在照得到太阳的方向」):
//     太阳平行光 sun.position 之前写死 (22,40,26) 不跟太阳贴图 → 现在 envPlaceSunLight 每帧按「镇中心 → 太阳贴图」的
//     水平方位摆灯 (高度角保持 ~50°, 影长/亮度不变): 早上影子偏左, 正午朝镜头, 傍晚偏右。阴影贴图仍不每帧烘,
//     太阳方位每挪够 0.6° (~10 分钟) 才 needsUpdate 重烘一次; 影强为 0 (夜/晨曦/阴) 时不烘。__town.env() 多 sunAz/lightPos/shadowBakes。
//   · ㉒ 太阳日弧拉高 (2027-01-02 用户选 B): y 由 0.76→0.90 (全天只升 42px, 看着很低) 改成 0.64→0.97 (早晚贴地平线、12:30 正午顶到画面最上沿);
//     竖屏 0.78/0.92 → 0.44/0.95; 月亮共用同一条弧线。
//   · ?v= bump: 沙盒 mushroom-town/index.html 里 town.js?v=0.2.41→0.2.42。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= 走 cache-first, town.js 在预缓存清单里。
// v0.2.456.0 (2027-01-02): 蘑菇小镇新家换模型 —— 「糖糖的蜂蜜华夫小屋」(薄荷绿墙 + 饼干/华夫屋顶的两层小屋 + 自带整座院子: 围栏/院门/秋千/锦鲤池/六人长桌/炭烤炉/绣球花境/串灯) (town.js 0.2.42→0.2.43)。
//   · 用户: 「先把旧的『新家房子 + 旁边的秋千』暂时隐藏但不删除, 再把蜂蜜华夫小屋放到原来的小屋位置; 要融入蘑菇小镇, 角色能自行走进去, 不要它原自带的操作按钮」。
//   · town.js 0.2.43: 模型 models/honey-house.glb (16MB, 444k 三角) 由新模块 honey-house.js (?v=2) 自己拆 glb (不引 GLTFLoader) → 66 个网格并成 2 个几何体
//     (不透明 + 窗格) = 2 个 draw call; 节点 extras (原查看器的坐下/躺下交互点) 全丢掉, 查看器按钮一个都不接。模型不进烘焙 (bakeAll 之后单独挂 scene,
//     castShadow/receiveShadow 照旧, 启动时一起进那张只烘一次的阴影图); MeshStandardMaterial + 顶点色 → 昼夜/天气/雾/影子跟镇上同一套。
//     · 窗格入夜亮暖灯: 导出时「窗玻璃」材质没被任何网格引用 (窗格跟墙混在不透明堆里) → honey-house.js 按顶点色 (浅金黄 fff6a5 / ffcf68, 只有窗格用)
//       把 2496 个窗格三角拆进第二桶, 套「白天金黄、入夜自发光」的 MeshStandardMaterial, emissiveIntensity 由 envApply 按 bakedMats.glow 驱动 (跟镇上窗面同步)。
//   · 旧华夫洋楼 (buildHomeHouse) + 院落秋千 (buildHomeSwing) + 二楼阳台月季 (buildBalconyRoses) 隐藏不删: town.js 里 HOME_OLD = true 就整套恢复
//     (旧代码/旧障碍/旧机位都在); 新模型加载失败也自动回退旧房子。新家地点仍叫「新家」, 热区圆柱/近景机位/地面落点判定都还以 HOME.x/z (-32, 16.3) 为准。
//   · 摆放: 组在 (-27.92, 0, 16.3), yaw = π/2 (正面/院门朝主路), 缩放 0.8 → 房体中心正好落在旧房子那块, 院子世界范围 x[-39.3,-16.5] z[7.0,25.6]。
//     点击: 444k 三角不进 solidExtras 射线 → 另放 12 面隐形代理盒 (pickPlace='home') 当「看得见的房子」。门口站位 approach 在本地 z=3.25 (世界 -25.32, 16.3)。
//   · 障碍: HONEY_OBSTACLES (本地坐标, 按组变换转世界) 共 118 颗: 房体 7×6 / 两侧花境 2×12 / 前围栏门洞两侧各 11 (间距 0.9 半径 0.8, 相邻圆重叠 0.56 世界米) / 后围栏 3 / 秋千·锦鲤池·长桌 3;
//     中间留直路 (院门 |本地 x|<1.0 → 前院 → 门廊台阶前), 点新家 → 近景推近 + 女娃沿石板路穿过院门走到门口站住。镇上石板路 HOME.path 缩短到院门口;
//     新家预留地 HOME.yard (x -39.7~-16.0, z 6.7~25.9) / 门前通道 HOME.walk (x -18.0~-1.5) 按新院子改 → 随机花草/棒棒糖/奶油花边让开。
//   · 走路 (探针抓到两个老毛病, 顺手修了):
//     ① 低帧率穿墙/穿围栏: WALK_SPEED 5.0 × dt 夹 0.2 = 一步最 1.0 米, 径向推挤一旦落脚越过小圆圆心就把人推到圆心【另一侧】 → 从北边斜着走向新家会从围栏圆之间挤过去。
//        改成 stepActor 用 sweepOutOfObstacles 按 0.2 米细分小步走、每小步推一次 (60fps 一步 0.08 米 → 1 步, 跟原来完全一样); 贴墙滑行的探针同样细分。
//     ② 贴墙滑行在「目标正对圆心」的切点上来回换向原地抖 (院门柱圆切点): 加方向惯性 (上一帧的滑行方向轻微加分), 绕过去就结束。
//     ③ 点新家时人不在「院门↔门口」直线上 → goPlace 追加路点: 先到院门正前方主路 (-14.4,16.3), 人在院子西/北/南侧再先绕外侧南北通道 (z 4.2 / 27.8), 然后直走穿院门到门口。
//   · 预缓存: 新增 './mushroom-town/honey-house.js' (town.js import 带 ?v=2 → network-first, 预缓存那份是断网回落);
//     glb (16MB) 【不进】预缓存 —— 跟花园 ground.png 一个道理, install 期拉 16MB 会拖垮安装; 它带 ?v=1 走 network-first, 第一次打开后由 fetch 拦截自动缓存。
//   · ?v= bump: 沙盒 mushroom-town/index.html 里 town.js?v=0.2.42→0.2.43。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= 走 cache-first, town.js 在预缓存清单里。
// v0.2.457.0 (2027-01-02): 蘑菇小镇游乐场换成 cloudtop-park (town.js 0.2.43→0.2.44)。
//   · 用户: 「把原来那个游乐场删了, 只留大门和围墙, 然后把这个 cloudtop-park 融入蘑菇小镇, 只要他的游乐场, 那些引导页/操作按钮那些不要,
//     需要我的小人能走得进去, 相机像外面一样跟随我的小人」+「岛就不要了, 直接游乐场落到地上」。
//   · 旧 Lumière 游乐园 (astra-1/2 页面 + astra1-park.js + parks/vendor + 缩略图 + LICENSE) 删掉; 绿色灯带拱门搬到 town.js buildCastle 里重建;
//     宿主 modules/mushroom-town-host.js 的「选一版」覆盖层面板整块删掉; 旧乘坐代理 (ridePick/mountActor/updateRiders) 也删了。
//   · 新模块 mushroom-town/parks/cloudtop-park.js + cloudtop/* (9 件设施: 摩天轮/木马/过山车/茶杯/飞椅/海盗船/跳楼机/天鹅湖/城堡;
//     本地 ×0.8 + (0.6,−51.8), 全部落地 y=0; 过山车打落地柱 15 根, 天鹅湖砍掉瀑布闭合; 障碍圆 48 颗进 town obstacles);
//     frame() 里 park.update(elapsed, dt, env.dayK, 画布高) 驱动自转 + 夜间灯泡光晕。
//   · PLACES 里的 9 件设施 + modules/room-host.js 的 TOWN_PLACES_STATIC / COMPANION_TOWN_WORDS 同步 (ferris/fountain 换成 wheel/cups/chairs/ship/tower/lake/castle)。
//   · ?v= bump: 沙盒 mushroom-town/index.html 里 town.js?v=0.2.43→0.2.44。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= 走 cache-first, town.js 在预缓存清单里。
// v0.2.458.0 (2027-01-02): 小镇门头绿色灯带拱门换成粉色 (town.js 0.2.44→0.2.45)。
// v0.2.459.0 (2027-01-02): 蘑菇小镇新家【撤回】蜂蜜华夫小屋 —— 恢复旧华夫洋楼 (放大 1.4 倍: HOME.scale 1.0→1.4, 房子障碍圆半径跟着 ×1.4,
//   阳台月季跟着放大, 近景机位 y 6.0 / 26.5 米) + 旧秋千 (房侧面 z 27.8→28.8) + 旧家具; 只留下蜂蜜院子的六人餐桌 (含 6 把椅子) + 炭烤炉 +
//   门口彩色石板路 16 块搬进旧院子 (town.js 0.2.45→0.2.46)。
//   · 新增模块 mushroom-town/home-extras.js (216KB): 餐桌 / 椅子 / 烤炉 三个网格离线量化 (三角 18216 / 顶点 7365, 6 把椅子 InstancedMesh);
//     餐桌 (-21.6, 9.4) + 炭烤炉 (-24.4, 6.7), 缩放 0.8, bakeAll 之后挂 scene (3 draw call, 顶点色受光材质) 并补 6 颗障碍圆 (餐桌 5 + 烤炉 1)。
//   · 彩色石板路: 16 块扁方砖跟蜂蜜 garden 层同参数摆 — 从旧房台阶前 (-24.2) 铺到 -14.7 (世界 x), 接上镇上旧石板路 (HOME.path 路尾 -16.9→-14.7),
//     进烘焙 (0 draw call); 新家预留地 HOME.yard 改 { x -39.8~-15.8, z 5.6~32.2 }; 门口站位 = (-23.04, 16.3)。
//   · 删掉: mushroom-town/honey-house.js + mushroom-town/models/honey-house.glb (16.4MB) + town.js 里 0.2.43 的 HONEY / HONEY_OBSTACLES /
//     buildHoneyHome / 院门绕行路点 / 窗格夜灯 / import; (0.2.43 修的两个通用走路问题 sweepOutOfObstacles 细分小步 + 滑行方向惯性 保留)。
//   · ?v= bump: 沙盒 mushroom-town/index.html 里 town.js?v=0.2.45→0.2.46; 预缓存删 './mushroom-town/honey-house.js',
//     加 './mushroom-town/home-extras.js' (town.js import 带 ?v=1 → network-first, 预缓存那份是断网回落)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= 走 cache-first, town.js 在预缓存清单里。
// v0.2.460.0 (2027-01-02): cloudtop-park 补齐原版环境件 (town.js 仍 0.2.46 —— 同一版的另一半改动) + 园内点地面走回门口圆垫的修复。
//   · 新模块 mushroom-town/parks/cloudtop/{meadow,garden,breeze,decor,clouds,fireworks}.js + volume.webp (187KB 云贴图):
//     粉色地砖小路 (原版 land.js 的 rings/curves + 粉砖着色器) / 花圃 (花境 + 野花 + 蝴蝶 + 落英) / 路灯 + 玻璃灯罩 + 光晕 /
//     白围栏 + 蝴蝶结花边 / 湖边鹅卵石 / 天上云朵 (原版 sky.js far 云) / 烟花 (原版 fireworks.js + effects.js 三连发) /
//     城堡前彩虹瀑布 (lake.js 的 FALLS 分支重新接上);
//   · frame() 里 park.update(..., camera) 多传相机 (花丛 LOD + 点城堡放烟花的方向); 点花丛放飞蝴蝶 (clickables 加 flowerTargets);
//   · fix: findDoorHit 对 playground 门热点用 solidHit 校验 (只有射线真打在门头实物上才算点门, 穿洞打在园内地面 → 走 walkTo)。
//   · ?v= 不用再 bump (index.html 已是 town.js?v=0.2.46); 但 URLS_TO_CACHE 新增 7 个文件 → CACHE_VERSION 必须再 bump。
// v0.2.470.0 (2027-01-02, town.js 0.2.47): cloudtop-park 改回【整抬原版】—— 用户:「东西抬别人的, 只是他整个环境在一个云端岛上,
//   你把他放地上就行了, 把我小人接进去」+「有的设施在云朵上放在高处, 所以有梯子, 那个水池还有波纹, 这些效果你都要照搬,
//   只是不要把整个游乐场弄到空中」。
//   · 原版 src 的 park.js (islands / bridges / collision / floorAt) / landings.js / lamps.js / land.js / garden.js / lake.js /
//     coaster.js 整份抬进 cloudtop/ (只换 import 路径; coaster 多收一行 posts = 西侧落地柱坐标); meadow.js / decor.js 被 land.js 取代 → 删掉;
//   · 7 座云岛 + 10 座云梯台阶 + 岛面地形 (粉色小路 / 桥口开口) + 花圃 / 围栏 / 路灯 / 鹅卵石 + 天鹅湖波纹 + 城堡前彩虹瀑布 +
//     原版湖岸出水口瀑布 全按原版; 9 件设施回到各自岛顶高度; 云 = 天上 far + 云岛底 body (原版 sky.js, 高岛另补落地云柱到草地);
//   · 布局: 本地 × 0.73 + (−1.54, −53.08) (园门 ↔ 原版入口); town.js 小人 / 镜头 / 0.5m 网格 A* 按 park.groundYWorld 走高度
//     (上云梯 / 岛沿陡坎当墙), 点岛顶 / 云台 = 走上去 (park.pickSurfaces)。
//   · ?v= bump: index.html town.js?v=0.2.46→0.2.47; 预缓存删 meadow.js / decor.js, 加 land.js / landings.js / lamps.js。
// v0.2.490.0 (2027-01-02, town.js 0.2.49): 棉花糖小屋 (cotton-cottage) 接进蘑菇小镇 —— 替掉游乐场门口那间粉色蘑菇糖果屋 (candy)。
//   · 用户: 「把这个 https://github.com/xiuchao0829/cotton-cottage 一个棉花糖小屋接进蘑菇小镇, 把游乐场门口那个粉色蘑菇糖果屋先删了,
//     把这个放那里 … 你只搬草地和花草和上面的房屋, 那个彩虹湖和瀑布不要了 … 让我和AI, 宠物的小人能走进房子里就行」。
//   · 新模块 mushroom-town/cotton-cottage.js (84KB): 原版 land.js (草地岛 + 石头小路) + garden.js (花草 / 花丛 / 蝴蝶) + cottage.js
//     (双圆塔屋 / 门厅 / 琴房 / 三角琴 / 灯 / 软影) + three@0.170.0 的 RoundedBoxGeometry 内联; sky.js (volume.webp 云海) 与 river.js (彩虹湖 / 瀑布) 不要;
//   · town.js: PLACES 的 candy → style 'cotton' / name「棉花糖小屋」/ ready:true, 坐标 (-8.4, -6.0) / rot 0.06 / scale 0.78 不动; buildCottonPlace 直接挂 scene
//     (不进烘焙, 阴影进启动那一次烘焙); 隐形圆柱热区 + 两座圆塔的隐形代理圆柱进 solidExtras (pickPlace='candy');
//   · 走进屋: cotton-cottage.js 的 allowedWorld / slide / clamp 接进 sweepOutOfObstacles · pushOutOfObstacles · groundYAt; routeVia 拼 cotton.via
//     (门外 → 门里 → 门厅 → 过道 → 琴房, 背面绕外圈 16 点) → owner / companion / pet 三个人都能进屋;
//   · 透视: 场上谁在屋里 → 墙体 (shell / gilt) 渐隐到 0.24, 出来恢复; 有人靠近门 → 门扇自动开; 入夜灯 / 蝴蝶照原版走;
//   · modules/room-host.js: candy 的名字 / 词表 → 棉花糖小屋 (旧叫法 糖果屋 / 糖果 保留);
//   · ?v= bump: mushroom-town/index.html town.js?v=0.2.47→0.2.49; URLS_TO_CACHE 加 './mushroom-town/cotton-cottage.js' (import 带 ?v=1 → network-first, 这份是断网回落)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first); town.js / room-host.js 在预缓存清单里。
// v0.2.500.0 (2027-01-02, town.js 0.2.50): 糖糖的草莓餐厅放到糖果屋 (棉花糖树屋) 街对面草地上 (用户: 「按钮交互不要, 内部空间要打通, 我和AI的小人, 宠物要能进的去」)。
//   · 新模块 mushroom-town/strawberry-cafe.js + models/strawberry-cafe.bin (7.72MB, 12 块量化网格; 不进预缓存 —— 带 ?v=0.2.50 走 /mushroom-town/ 的 network-first 缓存);
//   · town.js: PLACES 加 cafe (9.6, 25.0, rot 0.06, scale 0.78, 主路东侧正对糖果屋); buildCafePlace (隐形热区 + 屋身/屋顶代理, approach = 一楼门内, 无门热点);
//     groundYAt / sweepOutOfObstacles / pushOutOfObstacles 带 hint 选层 (草地 / 一楼 / 楼梯坡道 / 二楼); routeVia 拼 cafe.via (本地 A* × 两层);
//     pickAt: 店里点地板/楼梯/草地 = 走 (一楼不认二楼; 二楼点楼梯口 = 下楼), 店外点屋身 = 点中餐厅走进去; frame: 一楼有人 → 外墙 + 二楼整层渐隐, 二楼有人 → 只隐外墙, 靠近门自动开门;
//   · ?v= bump: mushroom-town/index.html town.js?v=0.2.49→0.2.50; URLS_TO_CACHE 加 './mushroom-town/strawberry-cafe.js' (import 带 ?v=1 → network-first, 这份是断网回落)。
//   ⚠️ CACHE_VERSION 必须 bump: mushroom-town/index.html 不带 ?v= (cache-first); town.js / room-host.js 在预缓存清单里。
// v0.2.501.0 (2027-01-02, town.js 0.2.50 续 · 棉花糖小屋 0.2.49b): 屋顶棉花糖云朵 + 烟囱蒸汽补搬进 cotton-cottage.js。
//   · 用户: 「看人家的效果图, 房顶上堆满了云朵, 你的房顶是空的, 不会是把云放天上去了吧」—— 屋顶粉云原版生成在 sky.js 的 roof() 里, 之前没搬。
//   · cotton-cottage.js: 新增 buildRoofClouds (两座塔顶 102 朵粉云 + 24 朵烟囱白汽 + 2 个粉色内胆球; 原 sky.js 的 puff/roof/batch 着色器, seeded(4410) 顺序不变);
//     贴图 './mushroom-town/cotton-clouds.webp' (= cotton-cottage/assets/volume.webp 原样复制, 187KB; 不带 ?v= → 走 /mushroom-town/ network-first, 预缓存作断网回落);
//     town.js import 改 './cotton-cottage.js?v=2'; 云海 / 云枕 / 星星 / 彩虹湖 / 瀑布仍然不要。
//   ⚠️ CACHE_VERSION 必须 bump: 预缓存清单加了 cotton-clouds.webp, cotton-cottage.js 内容变了。
const CACHE_VERSION = 'v0.2.501.0';
const CACHE_NAME = `ephone-cache-${CACHE_VERSION}`;

const URLS_TO_CACHE = [
  './index.html',
  './online-app.css',
  // v0.2.374.0 (2026-12-27): 蘑菇小镇 (花园花拱门点出去的 3D 场景)。
  //   壳 + three.js 一共不到 1MB, 全进预缓存 —— 断网也能进小镇。
  './mushroom-town/index.html',
  './mushroom-town/town.js',
  './mushroom-town/vendor/three.module.min.js',
  // v0.2.425.0 (2026-12-30): 新家 9 张贴图 (1024 无缝 WebP) —— 一起进预缓存, 断网时新家的墙 / 屋顶 / 围栏 / 石板路 / 花也都在。
  './mushroom-town/tex/wall-mint.webp',
  './mushroom-town/tex/roof-caramel.webp',
  './mushroom-town/tex/stone-masonry.webp',
  './mushroom-town/tex/fence-cookie.webp',
  './mushroom-town/tex/wood-plank.webp',
  './mushroom-town/tex/path-flagstone.webp',
  './mushroom-town/tex/roses-juliet.webp',
  './mushroom-town/tex/hydrangea.webp',
  './mushroom-town/tex/juliet.webp',
  // v0.2.443.0 (2026-12-31): 院落花藤秋千的两张 512 贴图 (木纹/布纹图集 + 花藤图集, 共约 1MB)。
  './mushroom-town/tex/swing-atlas.png',
  './mushroom-town/tex/swing-flowers.png',
  // v0.2.454.0 (2027-01-01): 花藤拱 / 二楼阳台月季的新图集 (town.js 0.2.41 起加载; 旧的 swing-flowers.png 已不再被引用, 仍留清单里)。
  './mushroom-town/tex/swing-garland.png',
  './mushroom-town/tex/rose-garland.png',
  // v0.2.457.0 (2027-01-02): 游乐场换成 cloudtop-park 融入版 (town.js 0.2.44) —— 旧 Astra 两版页面/模块/许可/缩略图全删了。
  //   cloudtop 模块 (town.js import 的 cloudtop-park.js 与 cloudtop/*.js) 不带 ?v= → 必须进预缓存; three 已在上面的 mushroom-town/vendor 里。
  './mushroom-town/parks/cloudtop-park.js',
  './mushroom-town/parks/cloudtop/park.js',
  './mushroom-town/parks/cloudtop/finishes.js',
  './mushroom-town/parks/cloudtop/halos.js',
  './mushroom-town/parks/cloudtop/roundrides.js',
  './mushroom-town/parks/cloudtop/thrillrides.js',
  './mushroom-town/parks/cloudtop/coaster.js',
  './mushroom-town/parks/cloudtop/castle.js',
  './mushroom-town/parks/cloudtop/lake.js',
  // v0.2.460.0 (2027-01-02): 0.2.46 原版环境件 —— 花圃 / 云朵 / 烟花 模块 + 云体积贴图。
  // v0.2.470.0 (town.js 0.2.47): 原版 land.js / landings.js / lamps.js / 原版 garden.js 整份抬回来 (meadow.js / decor.js 被 land.js 取代, 已从清单删掉)。
  './mushroom-town/parks/cloudtop/land.js',
  './mushroom-town/parks/cloudtop/landings.js',
  './mushroom-town/parks/cloudtop/lamps.js',
  './mushroom-town/parks/cloudtop/garden.js',
  './mushroom-town/parks/cloudtop/breeze.js',
  './mushroom-town/parks/cloudtop/clouds.js',
  './mushroom-town/parks/cloudtop/fireworks.js',
  './mushroom-town/parks/cloudtop/volume.webp',
  './mushroom-town/parks/cloudtop/addons/RoundedBoxGeometry.js',
  './mushroom-town/parks/cloudtop/addons/BufferGeometryUtils.js',
  // v0.2.456.0 (2027-01-02): 新家蜂蜜华夫小屋的 glb 读取器 —— v0.2.459.0 (0.2.46) 撤掉蜂蜜小屋时整块删除 (honey-house.js + models/honey-house.glb 都删了),
  //   换成新家院子留下的三件 (餐桌 + 椅子 + 烤炉) 的量化网格模块 (town.js import 带 ?v=1 → network-first, 这份预缓存是断网回落)。
  './mushroom-town/home-extras.js',
  // v0.2.490.0 (2027-01-02): 棉花糖小屋 (cotton-cottage 草地岛 + 花草 + 双圆塔屋, town.js 0.2.49 接入)。
  //   town.js import 带 ?v=2 → network-first, 这份预缓存是断网回落。
  './mushroom-town/cotton-cottage.js',
  // v0.2.501.0 (2027-01-02): 棉花糖小屋屋顶粉云 / 烟囱蒸汽的云朵图集 (原 cotton-cottage/assets/volume.webp, 187KB; 不带 ?v= → network-first, 这份预缓存是断网回落)。
  './mushroom-town/cotton-clouds.webp',
  // v0.2.500.0 (2027-01-02): 草莓餐厅 (原包 scene.js 量化网格读取器, town.js 0.2.50 接入)。
  //   town.js import 带 ?v=1 → network-first, 这份预缓存是断网回落; 模型数据 models/strawberry-cafe.bin 走 ?v=0.2.50 (network-first 缓存), 不进预缓存。
  './mushroom-town/strawberry-cafe.js',
  './modules/mushroom-town-host.js',
  // v0.2.180.0 (2026-12-09): 情侣空间相册图片压缩。
  //   父页面 + 330--main/index.html 两边都要用 —— 断网时相册也得能看/能存。
  './modules/couple-album-store.js',
  // 🔴 2026-11-27: './script.js' 从这里删掉了 —— 那个 3.1MB 的混淆旧包
  //   全项目【没有任何 HTML 加载它】(读档见 _reports/reading-room-audit-2026-11-01.md),
  //   属于纯死文件, 用户已确认删除。下面的 activate 会清掉带它的旧缓存。
  './modules/hot-news.js',
  './modules/runtime-diagnostics.js',
  // v0.1.28 新增：AI 唱歌�? 个新模块�?
  './modules/ai-music.js',
  // 🔴 2026-11-19: './js/music-voice-sample.js' 和 './js/role-voice-sample-ui.js'
  //   随「专属音色样本 / Cover 模式」一起删掉了 (那两个文件已不存在) —— 预缓存里必须同步删,
  //   否则 install 期去拉这两个文件会 404 (allSettled 会跳过, 但白白发两次请求)。
  // v0.1.29 新增：AI 原创�?IndexedDB 持久化层
  './js/ai-songs-store.js',
  './js/netease-music.js',
  // v0.2.53.0 新增: 「今日私选」AI 每日荐歌引擎 + 样式
  './js/music-daily-discovery.js',
  './css/music-daily-discovery.css',
  // v1.0.0 改�? 通用 MCP 工具（删 mcd/luckin 硬编�? 删旧 mcp-ui-init + 3 �?css, �?generic-client + ui-list�?
  './js/mcp-generic-client.js',
  './js/mcp-tool-bridge.js',
  './js/mcp-ui-list.js',
  // v0.1.55 新增: MCP 菜单卡片渲染（粉白色系浮动按�?+ 全屏 sheet�?
  './js/mcp-menu-card.js',
  './js/mcp-pay-card.js',
  './js/mcp-tool-call-log.js',
  // v0.2.31.9: 工具调用实时进度 (紧跟 AI 气泡, 完成后移除)
  './js/mcp-tool-progress.js',
  './css/mcp-miniapp-pink.css',
  // v0.2.0 新增：Live2D 视频通话（PIXI v8 + untitled-pixi-live2d-engine + 视频通话主文件）
  // v0.2.31.53 引擎本地化 + 进预缓存: 引擎原来只靠"运行时缓存"活着, 一旦 CACHE_VERSION bump
  //   旧 cache 被 activate 删掉, 引擎就得重新走 CDN, 网络一抖就 PIXI.live2d 不存在 → 模型加载不出。
  //   现在四个引擎文件全在本地 lib/ 且进 URLS_TO_CACHE, 版本 bump / 断网都不影响。
  './lib/live2dcubismcore.min.js',
  './lib/live2d.min.js',
  './lib/pixi.min.js',
  './lib/pixi-live2d-display.cubism4.min.js',
  './modules/live2d-loader.js',
  './modules/video-voice-call.js',
  // v0.2.31.43: 视频通话 AI 说话口型 (独立模块)
  './modules/call-lip-sync.js',
  'https://unpkg.com/dexie/dist/dexie.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  // 2026-12-07 删掉 pp.js (X 社交 App 那个 5MB 混淆包) —— X 已下线, 活代码零依赖。
  // ⚠️ 同域的 1-second-of-silence.mp3 没动 —— modules/tts-audio.js 的 playSilentAudio() 在用。
  'https://cdn.jsdelivr.net/npm/streamsaver@2.0.6/StreamSaver.min.js',
  './assets/icon-192.png',
  // v0.2.15.1 新增: �?ByteString 涉及�?3 �?modules (之前漏了, 现在加进白名�? SW 主动缓存)
  './modules/proactive-wake.js',
  './modules/notification-battery.js',
  './modules/background-activity.js',
  // v0.2.31.69: Cinema Room 第一阶段 (2026-10-04) 新模块。
  //   影片本体走 IndexedDB 直存 Blob, 不经过 SW —— 视频永远不进 Cache API
  //   (进 Cache 会双份占空间, 且 24MB+ 直接撑爆安装期缓存), 只把这三个静态壳文件预缓存。
  './modules/cinema-storage.js',
  './modules/cinema-img.js',
  './modules/cinema-room.js',
  './modules/cinema-room.css',
  './modules/cinema-live.js',
  // 2026-10-23 影院陪聊层 (陪聊改走主 API)。跟上面三个一样必须预缓存 ——
  // SW 缓存了旧 index.html 就会漏掉这个新 script 标签, 手机上影院聊天直接报错。
  './modules/cinema-chat.js',
  // 🔴 2026-11-26: 谷歌直连 Key 池（多 Key 轮询 + 失败自动换 Key）。
  //   这个模块在【fetch 链底】包了一层 window.fetch —— 池的拦截器要是没预缓存，
  //   弱网/离线首屏就会漏掉它，window.fetch 没被包住 → 池静默失效，
  //   用户以为开关生效了其实没生效。必须预缓存。
  './modules/gemini-key-pool.js',
  // 🔴 2026-12-29: 主聊天 Live 实时通道 (独立开关, 默认关)。
  //   它挂在 ai-response.js 的一个 if 分支里 —— 没预缓存的话, SW 吐出旧 ai-response.js
  //   时新分支会找不到 window.LiveChat (老代码里也没这个分支, 所以不会报错, 只是不生效)。
  './modules/live-chat.js',
  // 🔴 2026-11-26: 两个沙盒 (影院/读书屋) 现在也引 ui-loaders.js ——
  //   只为拿 parseMarkdown, 让 AI 回复的 **加粗** / ||剧透|| 跟主聊天一样渲染。
  //   不预缓存的话断网进影院, 沙盒 script 加载失败 → 整页 JS 挂掉。
  './modules/ui-loaders.js',
  // 🔴 2026-11-26: 桌宠 + 悬浮球 跟着用户进影院/读书屋。
  //   这两个文件是【沙盒页】要引的 —— 不预缓存的话断网进影院,
  //   桌宠和悬浮球直接消失 (读书屋沙盒页在预缓存里, 断网进得去, 却少了宠物)。
  './modules/companion-layer.js',
  './css/companion-layer.css',
  // 房间背景图 93KB, 预缓存是为了离线也能开房间 + 首屏不闪白。
  // jpg 兜底不预缓存 —— 只给不认 webp 的老 WebView 用, 按需拉就行。
  './assets/cinema-room-bg.webp',
  // 2026-10-23 宠物屋 (Cove 灵宠屋前端移植版)。
  // 4 张 starter 图集共 ~590KB, 必须预缓存 —— 断网时小窝要能打开, 桌宠也要有图。
  './modules/pet-nest.js',
  './modules/pet-image.js',
  './modules/pet-speech.js',
  './css/pet-nest.css',
  './assets/pet-nest/room-light.webp',
  './assets/pet-nest/room-star.webp',
  './assets/pet-nest/cat-sprites-light.webp',
  './assets/pet-nest/dog-sprites-light.webp',
  './assets/pet-nest/egg-sprites-light.webp',
  // v0.2.99.0 新增: 读书屋 (2026-11-01)。
  // 沙盒页 + 两个模块必须预缓存 —— 沙盒页被 SW 的 '/index.html' 白名单命中,
  // 不预缓存的话断网时点「一起读书」直接白屏。
  './reading-sandbox/index.html',
  './modules/reading-storage.js',
  './modules/reading-room.js',
  './modules/reading-sandbox.js',
  './modules/reading-sandbox.css',
  // 两张背景图 + 两张书架卡片缩略图, 共 254KB。
  // 背景图是整页铺的, 不预缓存的话每次进读书屋都先闪一下白底。
  './assets/reading-room/reading-hall-bg.webp',
  // ⚠️ 2026-12-29 的信纸【故意不进预缓存】: 5 张一共 3.4MB, iOS PWA 安装期缓存配额有限
  //   (HRIR 那 180KB 就是因此被挡在门外的)。信纸只在【打开某封信】时才用,
  //   走浏览器 HTTP 缓存就够; 真要离线也能看, 再单独搬进来。
  './assets/reading-room/reading-page-bg.webp',
  './assets/reading-room/reading-hall-bg-thumb.webp',
  './assets/reading-room/reading-page-bg-thumb.webp',
  // v0.2.104.0 新增: 卡片菜单的羊皮纸卷轴 (45KB)。
  // 不预缓存的话, 第一次点 ⋯ 会有一下白闪 (菜单底图是异步拉的)。
  './assets/reading-room/menu-scroll.webp',
  // v0.2.143.11 新增: 「消息」角色列表页 + 「动态」朋友圈 的壁纸玻璃化样式。
  // 不预缓存的话, 断网时这两个页面会退回纯白底 (旧 CSS 才是白底, 用户说的"白糊糊")。
  './css/wallpaper-surfaces.css',
  // v0.2.143.14 新增: 朋友圈的「说说 / 动态 / 相册」深色玻璃样式。
  // 不预缓存的话, 断网时这三个窗口会退回白底毛坯 (旧 CSS 才是白底)。
  './css/qzone-glass.css',
  // v0.2.144.0 新增: 云中漫步沙盒 (2026-12-01)。沙盒页 + 四个模块必须预缓存 ——
  //   沙盒页被 SW 的 '/index.html' 白名单命中, 不预缓存的话断网时点「旅行社」直接白屏。
  './cove-sandbox/index.html',
  './modules/cove-sandbox.js',
  './modules/cove-sandbox.css',
  // v0.2.147.0 (2026-12-04): 景点浏览新模块 (景点列表 / 图集 / 单图 + 让 AI 看看)。
  //   不预缓存的话, 断网时点「旅行社」→ 景点页会白屏。
  './modules/cove-sight.js',
  './modules/cove-sight.css',
  './modules/cove-walk-sprite-store.js',
  './modules/cove-walk-host.js',
  './modules/cove-walk-host.css',
  // 美术素材: 出发页四张 + 小人 16 帧 (idle 4 + walk 12)
  './assets/cove-walk/art/deck.png',
  // v0.2.146.0 之后 (2026-12-02): 旅行社首页背景换成卡通河谷那张 (用户提供),
  //   旧 deck.png 留着不删 (万一要回退)。
  './assets/cove-walk/art/deck-river.png',
  './assets/cove-walk/art/cloud.png',
  './assets/cove-walk/art/boat.png',
  './assets/cove-walk/art/balloon.png',
  './assets/cove-walk/sprite/idle/down.png',
  './assets/cove-walk/sprite/idle/left.png',
  './assets/cove-walk/sprite/idle/up.png',
  './assets/cove-walk/sprite/idle/right.png',
  './assets/cove-walk/sprite/walk/down-1.png',
  './assets/cove-walk/sprite/walk/down-2.png',
  './assets/cove-walk/sprite/walk/down-3.png',
  './assets/cove-walk/sprite/walk/left-1.png',
  './assets/cove-walk/sprite/walk/left-2.png',
  './assets/cove-walk/sprite/walk/left-3.png',
  './assets/cove-walk/sprite/walk/up-1.png',
  './assets/cove-walk/sprite/walk/up-2.png',
  './assets/cove-walk/sprite/walk/up-3.png',
  './assets/cove-walk/sprite/walk/right-1.png',
  './assets/cove-walk/sprite/walk/right-2.png',
  './assets/cove-walk/sprite/walk/right-3.png',
  // AI 陪走那套 (沈清越 · companion): 跟你那套同规格, 两个一起走
  './assets/cove-walk/ai-sprite/idle/down.png',
  './assets/cove-walk/ai-sprite/idle/left.png',
  './assets/cove-walk/ai-sprite/idle/up.png',
  './assets/cove-walk/ai-sprite/idle/right.png',
  './assets/cove-walk/ai-sprite/walk/down-1.png',
  './assets/cove-walk/ai-sprite/walk/down-2.png',
  './assets/cove-walk/ai-sprite/walk/down-3.png',
  './assets/cove-walk/ai-sprite/walk/left-1.png',
  './assets/cove-walk/ai-sprite/walk/left-2.png',
  './assets/cove-walk/ai-sprite/walk/left-3.png',
  './assets/cove-walk/ai-sprite/walk/up-1.png',
  './assets/cove-walk/ai-sprite/walk/up-2.png',
  './assets/cove-walk/ai-sprite/walk/up-3.png',
  './assets/cove-walk/ai-sprite/walk/right-1.png',
  './assets/cove-walk/ai-sprite/walk/right-2.png',
  './assets/cove-walk/ai-sprite/walk/right-3.png',
  // v0.2.174.0 花园小屋 (room-sandbox/) —— 只预缓存【壳】, 大 PNG 不进 (install 期拉 28MB 会拖垮安装)。
  //   大图/贴图靠下面 fetch 拦截里的 '/room-sandbox/' 走 cache-first, 第一次进小屋后自动进缓存。
  './modules/room-host.js',
  './modules/room-action-directive.js',
  './modules/room-proactive.js',
  './modules/room-pet-proactive.js',
  './room-sandbox/index.html',
  './room-sandbox/room/room-chat.js',
  './room-sandbox/room/main.js',
  './room-sandbox/room/RoomServiceClient.js',
  './room-sandbox/room/scenes/RoomScene.js',
  './room-sandbox/room/embed-bridge.js',
  './modules/room-character-spec.js',
  './modules/room-character-store.js',
  './modules/room-character-ui.js',
  './css/room-character.css',
  './room-sandbox/room/room-character-store.js',
  // 2026-12-14: 「在屋里调」的新模块 (DOM 图层 + 影院那套手势 + 缩放滑条)
  './room-sandbox/room/room-char-adjust.js',
  './room-sandbox/room/room-wardrobe.js',
  // 2026-12-18: 冰箱面板 (库存清单 + 现在能做的菜)
  './room-sandbox/room/room-fridge.js',
  // 2026-12-22 S5: 花瓶 / 插花 (点茶几上的花瓶弹面板, 勾选花材现画一束插进去)
  './room-sandbox/room/room-vase.js',
  // 2026-12-22 S7: 花园秋千 (木架静止 / 悬挂组件绕链条顶部摆 / 坐着的人跟着摆)
  './room-sandbox/room/room-swing.js',
  // 2026-12-22 S6: 堆肥小屋 (做菜攒厨余, 投料发酵换肥)
  './room-sandbox/room/room-compost.js',
  // 2026-12-19 S2a: 菜畦面板 (翻土/播种/浇水/施肥/收获) + 地块配置
  './room-sandbox/room/room-vegplot.js',
  './room-sandbox/room/assets/room-v2/config/veg-plot-config.json',
  './room-sandbox/room/room.css',
  './room-sandbox/vendor/phaser/phaser.min.js',
  './room-sandbox/room/data/bundle.json',
  './room-sandbox/room/assets/room-v2/config/action-pack.json',
  './room-sandbox/room/assets/room-v2/config/character-pack.json',
  './room-sandbox/room/data/rooms/home/initial-state.json',
  './room-sandbox/room/data/rooms/home/room-map.json',
  './room-sandbox/room/data/rooms/bedroom/initial-state.json',
  './room-sandbox/room/data/rooms/bedroom/room-map.json',
  './room-sandbox/room/data/rooms/study/initial-state.json',
  './room-sandbox/room/data/rooms/study/room-map.json',
  './room-sandbox/room/data/rooms/bathroom/initial-state.json',
  './room-sandbox/room/data/rooms/bathroom/room-map.json',
  './room-sandbox/room/data/rooms/garden/initial-state.json',
  './room-sandbox/room/data/rooms/garden/room-map.json',
  // 2026-12-24 占卜屋 (iframe 沙盒, 照 room-sandbox 的路子) —— 只预缓存壳,
  //   背景图/牌背图走 fetch 拦截自动缓存, 不进 install 清单。
  './modules/tarot-room.js',
  './tarot-sandbox/index.html',
  // 牌义数据 + 解读 prompt + 程序化牌面 (共 ~88KB, 进 install 清单)
  './tarot-sandbox/data/cards.js',
  './tarot-sandbox/data/spreads.js',
  './tarot-sandbox/js/reading.js',
  './tarot-sandbox/js/persona.js',
  './tarot-sandbox/js/cardface.js'
];

self.addEventListener('install', event => {
  console.log('[SW] Installing service worker...');
  // v0.2.24 �? iOS PWA 模式�?service worker install 后卡 waiting (�?SW 永不关闭), �?self.skipWaiting() 强制 activate
  //   之前 v0.2.23 部署了但 PWA �?SW 没真激�? 报错没变. skipWaiting() 让新 SW 跳过 waiting 立刻 activate.
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Cache opened, caching core files...');
        // 2026-07-24 修复：cache.addAll �?allSettled 单独缓存每个文件
        // 原因：URLS_TO_CACHE 里有 25 个文件（�?5 个外�?CDN），任何一�?fetch
        // 失败（CDN 抽风 / CORS / 404）整�?addAll 就会 reject，导�?SW install
        // 永远�?installing 状�?�?navigator.serviceWorker.register() 抛错 �?
        // "一键修复通知" alert 里看不到"已重新注�?的成功提示�?
        // 改宽容后：单个失败只 warn 跳过，整�?install 必成功�?
        return Promise.allSettled(
          URLS_TO_CACHE.map(url =>
            cache.add(url).catch(err => {
              console.warn('[SW] 缓存失败（已跳过�?', url, err.message || err);
              return null;
            })
          )
        ).then(results => {
          const ok = results.filter(r => r.status === 'fulfilled').length;
          const fail = results.length - ok;
          console.log(`[SW] Core files cached: ${ok} ok, ${fail} failed.`);
        });
      })
      .then(() => {
        console.log('[SW] skipWaiting()');
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', event => {
  console.log('[SW] Activating service worker...');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            console.log('[SW] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      console.log('[SW] Service worker activated.');
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;

  const isLocalAsset = url.startsWith(self.location.origin) &&
    (url.includes('/index.html') ||
     url.includes('/online-app.css') ||
     url.includes('/modules/hot-news.js') ||
     url.includes('/modules/runtime-diagnostics.js') ||
     // v0.2.180.0 (2026-12-09): 情侣空间相册图片压缩 —— 带 ?v= 走 network-first
     //   (改了立刻生效, 断网回落到预缓存那份)。
     url.includes('/modules/couple-album-store.js') ||
     // v0.1.28 新增：AI 唱歌模块
     url.includes('/modules/ai-music.js') ||
       // v0.1.29 新增：AI 原创曲存储层
     url.includes('/js/ai-songs-store.js') ||
     // v0.2.53.0 新增: 「今日私选」引擎 + 样式
     url.includes('/js/music-daily-discovery.js') ||
     url.includes('/css/music-daily-discovery.css') ||
     // v1.0.0 改�? 通用 MCP 文件命中拦截, 走缓存（请求带回 ?v= 时也�?fetch�?
     url.includes('/js/mcp-generic-client.js') ||
     url.includes('/js/mcp-tool-bridge.js') ||
     url.includes('/js/mcp-ui-list.js') ||
     // v0.3.2 更新：Live2D 视频通话（loader + 视频通话主文件 + Cubism 4 core 本地；模型走 IDB 不再 fetch assets/）
     // v0.2.31.53: 引擎四个文件本地化, 一起纳入拦截 (命中预缓存, Netlify/PWA 断网也能起引擎)
     url.includes('/lib/live2dcubismcore.min.js') ||
     url.includes('/lib/live2d.min.js') ||
     url.includes('/lib/pixi.min.js') ||
     url.includes('/lib/pixi-live2d-display.cubism4.min.js') ||
     url.includes('/modules/live2d-loader.js') ||
     url.includes('/modules/video-voice-call.js') ||
     // v0.2.68.0 (2026-10-23): 宠物屋。4 张图集走 cache-first (不带 ?v=, 命中预缓存直接用),
     //   js/css 带 ?v= 走 network-first + 缓存兜底 —— 改了能立刻生效, 断网也能起。
     url.includes('/modules/pet-nest.js') ||
     url.includes('/modules/pet-image.js') ||
     url.includes('/modules/pet-speech.js') ||
     url.includes('/css/pet-nest.css') ||
     url.includes('/assets/pet-nest/') ||
     // v0.2.99.0: 读书屋 (2026-11-01)。
     // ⚠️ reading-sandbox/index.html 会被上面那条 '/index.html' 命中 → 走 cache-first。
     //   它自己带 ?v= (见 modules/reading-room.js 的 iframe src) → 实际是 network-first,
     //   改了立刻生效, 断网回落到预缓存那份。
     url.includes('/modules/reading-storage.js') ||
     url.includes('/modules/reading-room.js') ||
     url.includes('/modules/reading-sandbox.js') ||
     url.includes('/modules/reading-sandbox.css') ||
     // v0.2.142.0: 影院/读书屋沙盒新引 ui-loaders.js (拿 parseMarkdown) → 纳入拦截
     url.includes('/modules/ui-loaders.js') ||
     url.includes('/assets/reading-room/') ||
     // v0.2.144.0: 云中漫步沙盒 (2026-12-01)。
     //   带 ?v= 的走 network-first (改了立刻生效, 断网回落到预缓存那份);
     //   assets/cove-walk/ 不带 ?v= → cache-first, 第一次拉过之后就一直命中。
     url.includes('/modules/cove-sandbox.js') ||
     url.includes('/modules/cove-sandbox.css') ||
     // v0.2.147.0: 景点浏览 (2026-12-04)。带 ?v= → network-first, 改了立刻生效;
     //   断网回落到预缓存那份。
     url.includes('/modules/cove-sight.js') ||
     url.includes('/modules/cove-sight.css') ||
     url.includes('/modules/cove-walk-sprite-store.js') ||
     url.includes('/modules/cove-walk-host.js') ||
     url.includes('/modules/cove-walk-host.css') ||
     url.includes('/assets/cove-walk/') ||
    // v0.2.175.0: 「我的人物」设置页 (2026-12-07)。
//   别的玩家可以在「外观设置 → 我的人物」上传自己的人物图 → 花园小屋直接用。
//   清单从房间的角色包推导 (modules/room-character-spec.js), 上传自动缩放到规定画布
//   并压缩 (modules/room-character-store.js), 存在独立 IndexedDB RoomCharacterDB
//   (不碰 GeminiChatDB 的版本号)。小屋侧 room-sandbox/room/room-character-store.js
//   读同一份库, 把角色包里的贴图换成用户的 blob: URL —— RoomScene 一行都不用改。
// v0.2.174.0: 花园小屋 (room-sandbox/)。
    //   带 ?v= 的走 network-first (改了立刻生效); 不带 ?v= 的走 cache-first + 后台更新。
    //   ⚠️ room-sandbox/index.html 也会被上面 '/index.html' 那条命中 → 缓存优先,
    //     但它自己带 ?v=0.1.0 → 实际是 network-first, 改了立刻生效, 断网回落预缓存那份。
    url.includes('/room-sandbox/'));

  // v0.2.353.0: 占卜屋沙盒 (2026-12-24)。
  //   index.html 带 ?v= → network-first (改了立刻生效); 背景图/牌背图不带 ?v= → cache-first。
  const isTarotAsset =
    url.includes('/tarot-sandbox/') ||
    url.includes('/modules/tarot-room.js') ||
    url.includes('/assets/%E5%8D%A0%E5%8D%9C%E5%B1%8B/') ||
    url.indexOf('/assets/占卜屋/') >= 0;

  // v0.2.374.0: 蘑菇小镇 (2026-12-27)。
  //   index.html / town.js 带 ?v= → network-first (改了立刻生效);
  //   vendor/three.module.min.js 也带 ?v=1; 断网回落到预缓存那份。
  const isMushroomAsset =
    url.includes('/mushroom-town/') ||
    url.includes('/modules/mushroom-town-host.js');

  const isKnownCDN =
    url.includes('unpkg.com/dexie') ||
    url.includes('cdnjs.cloudflare.com/ajax/libs/html2canvas') ||
    url.includes('cdn.jsdelivr.net/npm/streamsaver') ||
    url.includes('i.postimg.cc/') ||
    // v0.3.0 回退：Live2D 引擎 (PIXI v6 + pixi-live2d-display 0.4.0 + Cubism 4 core 本地, 330 v0.1.30 旧栈)
    url.includes('cdn.jsdelivr.net/npm/pixi.js@6.5.0') ||
    url.includes('cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0') ||
    url.includes('cdn.jsdelivr.net/gh/dylanNew/live2d');

  if (isLocalAsset || isKnownCDN || isTarotAsset || isMushroomAsset) {
    const isVersioned = url.includes('?v=');
    if (isVersioned) {
      event.respondWith(
        fetch(event.request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            const noQueryUrl = url.split('?')[0];
            caches.open(CACHE_NAME).then(cache => cache.put(noQueryUrl, clone));
          }
          return response;
        }).catch(() => caches.match(url.split('?')[0]))
      );
      return;
    }

    event.respondWith(
      caches.match(event.request).then(cachedResponse => {
        const fetchPromise = fetch(event.request).then(response => {
          if (response && response.status === 200) {
            caches.open(CACHE_NAME).then(cache => {
              cache.put(event.request, response.clone());
            });
          }
          return response;
        }).catch(() => null);

        return cachedResponse || fetchPromise;
      })
    );
  }
});

// 330 v0.1.83 wake-up 模式 push handler
// 收到 push-server 发来�?{type: 'proactive-wake', chatId, charId, charName, taskId, fixedMessage, aiPrompt} payload
//   v0.2.26 �? �?fixedMessage (不管 messageType, 包括 patrol/fixed/guided/auto) �?直接显示真内�?+ �?IndexedDB
//     + postMessage 主页�?PROACTIVE_WAKE_PUSHED. fixedMessage �?null 时才走�?guided/auto 占位 + postMessage PROACTIVE_WAKE
self.addEventListener('push', event => {
  console.log('[SW] Push received:', event);

  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { body: event.data.text() };
    }
  }

  // ===== wake-up 模式 (v0.1.83+, v0.2.26 �? =====
  if (data.type === 'proactive-wake') {
    const charName = data.charName || data.charId || 'AI 角色';
    const chatId = data.chatId;
    const taskId = data.taskId;
    const messageType = data.messageType || 'fixed';
    const fixedMessage = data.fixedMessage;

    // ===== v0.2.26 优先路径: �?fixedMessage (不管 messageType) 直接用真内容 =====
    //   真凶: 老逻辑 messageType==='fixed' 才用 fixedMessage, push-server patrol 模式 messageType='patrol' 
    //   �?SW �?guided/auto 占位分支 �?通知显示 "X 想跟你说点什�?.." 占位, 完整内容�?fixedMessage 字段被忽�?
    //   �?主页�?handleProactiveWake 又调一�?LLM (浪费 token) + UPDATE_NOTIFICATION 失败时占位保�?
    if (fixedMessage && String(fixedMessage).trim()) {
      event.waitUntil((async () => {
        // 1. �?IndexedDB (native indexedDB API, PWA 完全关掉再开也能看到消息)
        try {
          await writeProactiveMessageToIDB({
            chatId,
            role: 'assistant',
            content: fixedMessage,
            timestamp: Date.now(),
            taskId,
            charId: data.charId,
            charName
          });
          console.log(`[SW v0.2.26] �?已落 IndexedDB: chatId=${chatId} content="${fixedMessage.substring(0, 30)}..."`);
        } catch (e) {
          console.warn('[SW v0.2.26] �?IndexedDB 失败 (不阻塞通知):', e.message);
        }

        // 2. 弹真内容通知 (body 截前 30 字符避免 iOS 178 限制截成乱码省略�? 完整内容�?data.message)
        const notifBody = fixedMessage.length > 30
          ? fixedMessage.substring(0, 30) + '...'
          : fixedMessage;
        await self.registration.showNotification(`💬 ${charName}`, {
          body: notifBody,
          icon: data.icon || './assets/icon-192.png',
          badge: data.badge || './assets/icon-192.png',
          tag: `task-${taskId}`,
          data: { chatId, taskId, type: 'proactive-wake', messageType, message: fixedMessage },
          requireInteraction: true,
          vibrate: [200, 100, 200],
          timestamp: Date.now()
        });

        // 3. postMessage 主页�?(强制 reload chat window, PWA 在前台时立刻显示)
        try {
          const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const client of clientList) {
            client.postMessage({
              type: 'PROACTIVE_WAKE_PUSHED',
              chatId,
              taskId,
              charId: data.charId,
              charName,
              message: fixedMessage,
              sentAt: data.sentAt
            });
          }
        } catch (e) {
          console.warn('[SW v0.2.26] postMessage 失败 (不阻�?:', e.message);
        }
      })());
      return;
    }

    // ===== �?guided/auto 模式 (fixedMessage �?null): 弹占�?+ postMessage 主页面让 AI 生成 =====
    //   保留兼容 push-config.js 老接�?(messageType=guided/auto + aiPrompt), 让主页面�?LLM
    const placeholderTitle = `💬 ${charName}`;
    const placeholderBody = `${charName} 想跟你说点什�?..`;
    const placeholderOptions = {
      body: placeholderBody,
      icon: data.icon || './assets/icon-192.png',
      badge: data.badge || './assets/icon-192.png',
      tag: `task-${taskId}`,
      data: { chatId, taskId, type: 'proactive-wake', messageType, generating: true },
      requireInteraction: true,
      vibrate: [200, 100, 200],
      timestamp: Date.now()
    };

    event.waitUntil((async () => {
      // 1. 弹占位通知
      await self.registration.showNotification(placeholderTitle, placeholderOptions);

      // 2. postMessage 主页�?(如果�?, 让主页面�?LLM 生成 + �?UPDATE_NOTIFICATION
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        client.postMessage({
          type: 'PROACTIVE_WAKE',
          chatId,
          taskId,
          charId: data.charId,
          charName,
          messageType,
          aiPrompt: data.aiPrompt || null,
          sentAt: data.sentAt
        });
      }
    })());
    return;
  }

  // ===== �?payload 格式兼容 (测试推送等) =====
  const title = data.title || 'EPhone';
  const options = {
    body: data.body || 'You have a new message',
    icon: data.icon || './assets/icon-192.png',
    badge: data.badge || './assets/icon-192.png',
    tag: data.tag || 'default',
    data: data.data || {},
    requireInteraction: true,
    vibrate: [200, 100, 200],
    timestamp: Date.now()
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// v0.2.26 �? SW �?native indexedDB API 写主动消�?(PWA 关掉再开也能看到)
// 真凶: SW 是独�?worker context, 拿不�?window.db (Dexie) 也没 modules 脚本, 必须�?native indexedDB
// 同步主线 (init-db-schema.js v60): messages �?schema &id, chatId, timestamp, [chatId+timestamp], role, type
//                                chats �?schema &id, isGroup, ..., lastMessageTimestamp, messageSchemaVersion
// 消息 id 格式: ${chatId}::${timestamp}::${role}::${type}::${index} (�?init-db-schema.js / message-store.js 保持一�?
function writeProactiveMessageToIDB(msg) {
  return new Promise((resolve, reject) => {
    let db;
    try {
      const openReq = indexedDB.open('GeminiChatDB');
      openReq.onerror = () => reject(openReq.error || new Error('open GeminiChatDB 失败'));
      openReq.onsuccess = () => {
        db = openReq.result;
        try {
          if (!db.objectStoreNames.contains('messages')) {
            db.close();
            return reject(new Error('messages store 不存�?(PWA 数据�?schema 未升级到 v60)'));
          }
          if (!db.objectStoreNames.contains('chats')) {
            db.close();
            return reject(new Error('chats store 不存�?'));
          }
          const tx = db.transaction(['messages', 'chats'], 'readwrite');
          const messagesStore = tx.objectStore('messages');
          const chatsStore = tx.objectStore('chats');

          // 1. 写消息到 messages �?
          const messageId = `${msg.chatId}::${msg.timestamp}::assistant::text::0`;
          const messageRow = {
            id: messageId,
            chatId: msg.chatId,
            role: 'assistant',
            content: msg.content,
            timestamp: msg.timestamp,
            type: 'text',
            proactive: true,
            taskId: msg.taskId || null
          };
          messagesStore.put(messageRow);

          // 2. 更新 chat 元数�?(lastMessageTimestamp + lastMessagePreview + messageCount)
          const chatReq = chatsStore.get(msg.chatId);
          chatReq.onsuccess = () => {
            const chat = chatReq.result;
            if (chat) {
              chat.lastMessageTimestamp = msg.timestamp;
              const previewText = String(msg.content || '').replace(/\s+/g, ' ').trim();
              chat.lastMessagePreview = previewText.length > 80 ? previewText.slice(0, 80) + '...' : previewText;
              chat.lastMessageRole = 'assistant';
              chat.lastMessageType = 'text';
              chat.messageCount = (Number(chat.messageCount) || 0) + 1;
              // v0.2.60+ 已经拆表, chat 上不�?history 字段
              delete chat.history;
              chatsStore.put(chat);
            }
          };

          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { const err = tx.error; db.close(); reject(err || new Error('transaction 失败')); };
          tx.onabort = () => { const err = tx.error; db.close(); reject(err || new Error('transaction aborted')); };
        } catch (innerErr) {
          if (db) db.close();
          reject(innerErr);
        }
      };
    } catch (e) {
      if (db) db.close();
      reject(e);
    }
  });
}

// 330 v0.1.83: 主页面调 LLM 生成完消息后, �?UPDATE_NOTIFICATION 替换占位通知
self.addEventListener('message', event => {
  console.log('[SW] Message received:', event.data);

  if (!event.data) return;

  // ===== 兼容�?SHOW_NOTIFICATION =====
  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data;
    event.waitUntil(
      self.registration.showNotification(title, options)
    );
    return;
  }

  // ===== �? UPDATE_NOTIFICATION 替换占位通知 =====
  if (event.data.type === 'UPDATE_NOTIFICATION') {
    const { tag, title, body, data: notifData } = event.data;
    if (!tag) return;
    event.waitUntil((async () => {
      // 关闭旧的占位通知 (用同一�?tag)
      const existing = await self.registration.getNotifications({ tag });
      for (const n of existing) n.close();

      // 弹新通知
      await self.registration.showNotification(title, {
        body,
        icon: './assets/icon-192.png',
        badge: './assets/icon-192.png',
        tag,
        data: notifData || {},
        requireInteraction: true,
        vibrate: [200, 100, 200],
        timestamp: Date.now()
      });
    })());
    return;
  }
});

self.addEventListener('notificationclick', event => {
  console.log('[SW] Notification clicked:', event);

  event.notification.close();

  const chatId = event.notification.data?.chatId;
  const urlToOpen = chatId ? `/?openChat=${chatId}` : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(clientList => {
        for (let client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            return client.focus().then(client => {
              if (chatId) {
                client.postMessage({ type: 'OPEN_CHAT', chatId });
              }
              return client;
            });
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(urlToOpen);
        }
      })
  );
});
