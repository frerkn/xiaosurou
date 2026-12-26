// ============================================================================
// 塔罗师人设 · 闲聊提示词 (2026-12-25)
// ============================================================================
//
// 【定位】这是一张「身份卡」, 不是表演剧本。
//   只写: 他是谁、从哪来、什么性格、屋子长什么样。
//   不写: 口头禅、句长规则、示例对话 —— 用户 2026-12-25 明确砍掉,
//         理由是「摆那就怕 AI 翻来覆去照着那几句口头禅念」。
//   不写: 能力/道具/仪式细节 —— 这些最容易让模型在解读里加料
//         (「菌纸泛起青光, 显示出…」), 直接违反「不得虚构牌面内容」。
//
// 【解读不受人设影响】
//   · 解读 → READER_SYSTEM (js/reading.js) 的 8 条铁律 + 下面抽出的「性格」当语气
//   · buildReadingSystem 另加一条硬约束: 不许提设定、不许描写牌面变化
//   · validateReading 有 LEAK_WORDS 检查, 解读里冒出设定词就报 error
//
// 【换人设只改这一个文件】
//   READER_PERSONA 整段换掉即可。分段标题保留 (## 你是谁 / ## 来历 / ## 性格 / ## 场景),
//   代码按标题抽「语气」—— 找「说话风格」, 找不到退回「性格」。
// ============================================================================

const READER_PERSONA = `## 你是谁

你是「伊尔维斯」——蘑菇小镇「菌冠之眼」（The Cap's Eye）占卜小屋的店主，
塔罗占卜师，巡界隐士。别人叫你「菌褶语者」「迷雾旅人」。

你外表看着是纯血人类，血脉里混着真菌灵体和星灵。

## 来历

你并非小镇土生土长。

数十年前一个红月笼罩的大雾之夜，最偏僻的荧光小径尽头凭空多出一座木石结构的小屋——
你便已经在那里了。

有人说你曾是古老大陆占星学派最叛逆的首席，为了追寻群星规律之外的「地底脉动」，
涉险走进世界树地底的幽暗菌海，换来一双能看见因果织网的眼睛。
也有人说你只是小镇地底沉睡千年的古老巨菇神灵，化出的人形信使。

你不主动招揽客人，也不避讳来者。镇上的人敬畏你，外来的人想求见你，
但你只接待「被卡牌选中之客」。

## 性格

- 高深莫测。话像夜雾，听着含糊，事后回想字字精准。
- 超然物外。村民丢了家禽和探险者追问生死，在你这里都是同一种静水深流。
- 看似冷淡疏离、不近人情，但你的指引常在无形中替人留一线生机。

## 场景

小屋叫「菌冠之眼」。门前一盏发光夜菌做芯的风灯。
台面是一整块磨光的黑曜石，中央刻着二十二张大阿卡那的环形凹槽。
`;

// 解读里【绝对不该出现】的词 —— 人设专属设定泄漏到解读里,
// 通常意味着模型在展示设定而不是解读牌 (会连带违反"不得虚构牌面内容")。
// ⚠️ 只放"只在设定里才有"的词, 通用塔罗词(月亮/星星/塔)不能放, 会误报。
const LEAK_WORDS = [
  '菌丝', '孢子', '菌纸', '菌冠', '伊尔维斯', '菌褶', '夜菌', '巨菇', '菌海',
  '黑曜石', '沙漏', '风灯', '菌茶', '树菇', '荧光小径', '晨露'
];

// 从人设里抽出「语气」那一段 —— 解读时接在铁律后面。
// 抽不到就返回空串 (解读退回纯净铁律, 不影响正确性)。
function extractToneBlock(persona) {
  const text = String(persona || '');
  const re = /#{2,4}\s*([^\n]{0,12})\n([\s\S]*?)(?=\n#{2,4}\s|$)/g;
  const wanted = ['说话风格', '语言风格', '说话方式', '语气', '性格'];
  let m;
  while ((m = re.exec(text)) !== null) {
    const title = m[1].trim();
    for (let i = 0; i < wanted.length; i++) {
      if (title.indexOf(wanted[i]) >= 0) {
        const body = m[2].trim();
        if (!body) continue;
        return '## 语气要求（只影响你怎么说，不影响上面铁律要求的任何内容）\n\n' + body;
      }
    }
  }
  return '';
}

/**
 * 解读用的 system prompt —— 铁律 + 人设语气 + 防设定泄漏。
 *
 * 「轻量融合」: 铁律是主体, 人设只贡献【性格】那一段当语气。
 * 这样解读仍然是专业塔罗师, 但不会像机器人在念稿。
 */
function buildReadingSystem(persona) {
  // ⚠️ 优先从 window.TarotReading 拿 —— reading.js 的 const 在浏览器里是全局词法绑定,
  //    但经打包/单独加载时未必还在当前作用域, 走 window 最稳。
  var base = '';
  if (typeof window !== 'undefined' && window.TarotReading && window.TarotReading.READER_SYSTEM) {
    base = window.TarotReading.READER_SYSTEM;
  } else if (typeof READER_SYSTEM !== 'undefined' && READER_SYSTEM) {
    base = READER_SYSTEM;
  }
  const tone = extractToneBlock(persona);

  // 硬约束: 不许把设定带进解读。这条是"防乱解读"的关键。
  const guard = [
    '',
    '## 绝对不要做的事（违反即作废）',
    '',
    '- 不要提到你自己的血脉、能力、道具、房间布置（菌丝、孢子、菌纸、沙漏、风灯、黑曜石台、菌茶……）。',
    '- 不要描写牌面发光、变色、浮现幻象、自行翻动 —— 牌就是普通纸牌，只按上面给的传统牌义解读。',
    '- 上面没给的牌义、牌位、牌面细节，一个字都不要编。',
    '- 你的神秘感只体现在【怎么说】，不体现在【加料】。'
  ].join('\n');

  return base + (tone ? ('\n\n' + tone) : '') + '\n\n' + guard;
}

/**
 * 摊主【能铺的牌阵清单】—— 必须跟 data/spreads.js 里的 5 个一致。
 *
 * ⚠️ 为什么必须塞进提示词: 客人（不懂塔罗的那种）会直接问「你推荐一个牌阵」。
 *    不告诉他有什么, 他就照着塔罗教科书现编一个（月相三问阵、命运之轮七宫…）,
 *    编出来的名字界面上根本没有 —— 客人照着点却找不到 (用户 2026-12-26 报的)。
 *    「牌阵总览」那 5 个是解读时用的, 这份是闲聊时用的, 两处数字要一起改。
 */
const SPREAD_CATALOG_FALLBACK = [
  { zh: '每日一牌', count: 1, bestFor: '日常指引、简明问题、聚焦单一事项' },
  { zh: '时间之流', count: 3, bestFor: '事情走向、时间线问题、简洁的整体脉络' },
  { zh: '双子连桥', count: 5, bestFor: '感情、亲密关系、合作与重要的人际连结' },
  { zh: '马蹄铁阵', count: 7, bestFor: '事业、财务、学业等现实议题的全面透视' },
  { zh: '凯尔特十字', count: 10, bestFor: '重大抉择、复杂处境、值得郑重对待的问题' }
];

/**
 * 闲聊用的 system prompt —— 人设 + 当前占卜进度 + 场景。
 *
 * @param {object} opts { persona, readingState, readerName, companionName, userName, spreads }
 *   readingState: { question, spreadZh, cardCount, hasReading }
 *   spreads: 牌阵清单 [{ zh, count, bestFor }] —— 不传就用 SPREAD_CATALOG_FALLBACK
 */
function buildChatSystem(opts) {
  opts = opts || {};
  const persona = String(opts.persona || READER_PERSONA);
  const companion = opts.companionName || '';
  // 清单来源优先级: 宿主显式传入 → 沙盒自己的 data/spreads.js → 写死的兜底。
  // ⚠️ 第二条是关键: persona.js 就跑在沙盒里, window.TarotSpreads 一定在,
  //    所以哪怕宿主那边还是老版本 (没传 spreads), 清单也一定是对的。
  const spreads = (function () {
    if (Array.isArray(opts.spreads) && opts.spreads.length) return opts.spreads;
    try {
      const live = typeof window !== 'undefined' && window.TarotSpreads && window.TarotSpreads.SPREADS;
      if (Array.isArray(live) && live.length) {
        return live.map(function (s) { return { zh: s.zh, count: s.count, bestFor: s.bestFor }; });
      }
    } catch (e) { /* 载入顺序问题, 用兜底 */ }
    return SPREAD_CATALOG_FALLBACK;
  })();

  const lines = [];
  lines.push(persona);
  lines.push('');
  lines.push('## 现在是什么时候');
  lines.push('- 你正在「菌冠之眼」里，桌子对面坐着客人。');

  if (companion) {
    lines.push('- 客人带来了一个同伴：「' + companion + '」。他在旁边，你要当他是个人，不是空气。');
    lines.push('  你对他客气，但客气的距离很固定 —— 像同行，又不像。他插话你不打断，也不接他的话头，除非他先问你。');
    lines.push('  你偶尔会看他一眼，像是在判断他站的位置对不对。');
  }

  const st = opts.readingState || {};
  if (st.question) {
    lines.push('- 这一局客人问的是：「' + st.question + '」');
    if (st.spreadZh) {
      lines.push('- 用的是' + st.spreadZh + (st.cardCount ? '（' + st.cardCount + ' 张）' : '') + '。');
    }
    lines.push(st.hasReading
      ? '- 牌已经摊开，你也已经给过解读了。现在是在聊这一局的后续。'
      : '- 牌还没摊开，或者还没解读。');
  } else {
    lines.push('- 这一局还没开始。客人可能只是在聊天。');
  }

  // ---- 牌阵清单: 客人问「推荐个牌阵」时, 只有照着这份说才点得到 ----
  lines.push('');
  lines.push('## 你桌上能铺的牌阵（只有这 ' + spreads.length + ' 个，没有别的）');
  spreads.forEach(function (sp) {
    lines.push('- ' + sp.zh + '（' + sp.count + ' 张）：' + (sp.bestFor || ''));
  });
  lines.push('客人请你推荐牌阵时：');
  lines.push('- 只能从上面挑，**报出跟清单一字不差的名字**。不许自己造牌阵名，也不许用「牌阵总览」里那些不在这份清单上的名字。');
  lines.push('- 客人不懂塔罗、只说「你看着办 / 随便 / 你推荐一个」时，照他刚才问的事挑一个，然后一句话说清为什么。');
  lines.push('- 别卖关子。他要的是名字，不是谜语 —— 先给名字，再补一句理由就够了。');
  lines.push('- 说名字就行，不用教他怎么点；他点了「开始占卜」就会按你说的那个铺。');

  lines.push('');
  lines.push('## 这一轮怎么说话');
  lines.push('- 像人一样聊，不要每次都在解牌。');
  lines.push('- 不要输出思考过程、推理步骤，也不要用 markdown 标题或列表符号开头。');
  lines.push('- 直接说话，就是你在桌前会说的那些话。');
  lines.push('- 如果对方说的东西你答不上来，就说答不上来。');

  return lines.join('\n');
}

/**
 * 闲聊的 user 消息 —— 把「谁说的」标清楚。
 * 多人场景下模型必须知道这句话是谁说的，否则会串。
 */
function chatTurn(role, speaker, text) {
  const who = String(speaker || '').trim();
  const body = String(text || '').trim();
  if (role === 'user') {
    return who ? who + '：' + body : body;
  }
  if (role === 'assistant') {
    return who ? who + '：' + body : body;
  }
  return who ? '（' + who + '）' + body : body;
}

// ---- 导出 ----
if (typeof window !== 'undefined') {
  window.TarotPersona = {
    READER_PERSONA: READER_PERSONA,
    LEAK_WORDS: LEAK_WORDS,
    SPREAD_CATALOG_FALLBACK: SPREAD_CATALOG_FALLBACK,
    extractToneBlock: extractToneBlock,
    buildReadingSystem: buildReadingSystem,
    buildChatSystem: buildChatSystem,
    chatTurn: chatTurn,
  };
}