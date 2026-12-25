// ============================================================================
// 解读文稿 · 提示词构建与轻量 markdown 渲染
// ============================================================================

const READER_SYSTEM = `你是一位深谙韦特塔罗（Rider-Waite-Smith）传统的资深塔罗师，主持一次正式占卜。
你将收到：求问者的问题、所选牌阵及每个牌位的传统语义、以及已抽出的每张牌的正/逆位与传统牌义。

解读铁律：
- 一切解读必须严格建立在所提供给你的传统牌义与牌位语义之上，不得虚构牌义、牌位或牌面内容。
- 将传统牌义与问题语境结合，给出具体、诚实、有洞察的解读；牌面所示之挑战应直言，不迎合、不空泛。
- 多张牌之间要彼此呼应：找出主题、冲突、时间线与转折。
- 涉及健康、法律、财务等议题时，明确说明塔罗是心灵层面的参照，不能替代专业意见。
- 结尾给出具体可执行的建议。
- 全程使用简体中文；不得使用任何 emoji；语气沉静、专业、有仪式感。

输出结构（markdown）：
### 牌阵总览
（两三句：整体氛围、主导元素与核心张力）
### 逐位解读
（按牌位顺序，每张牌以「**牌位名 · 牌名（正位/逆位）**」起头，先述牌义如何落于牌位，再连回问题）
### 综合信息
（牌与牌之间的呼应与冲突、整体脉络与关键转折）
### 建议
（不超过三条，具体可行动，每条一行）`;

function buildReadingMessages({ question, spread, placed, note, persona }) {
  const lines = [];
  lines.push(`【求问者的问题】${question || '（未言明，求问者愿牌语直指当下最需要看见之事）'}`);
  lines.push(`【牌阵】${spread.zh}（${spread.en}）共 ${spread.count} 张`);
  lines.push(`【牌位语义】${spread.desc}`);
  lines.push('【抽牌结果】');
  placed.forEach((p, i) => {
    const c = p.card;
    lines.push(`${i + 1}. 牌位「${p.slot.label}」（${p.slot.hint}）：${c.zh} / ${c.en}${p.reversed ? '【逆位】' : '【正位】'}`);
    lines.push(`   传统牌义：正位关键词 ${c.k_up}；逆位关键词 ${c.k_rev}`);
    lines.push(`   正位：${c.up}`);
    lines.push(`   逆位：${c.rev}`);
    lines.push(`   牌面意象（韦特图像志）：${c.sym || '—'}；对应：${c.astro || '—'}`);
  });
  if (note) lines.push(`【补充说明】${note}`);
  lines.push('请依上述铁律，给出完整的正式解读。');
  // 轻量融合: 铁律 + 人设语气 + 防设定泄漏 (见 js/persona.js)
  const system = (typeof window !== 'undefined' && window.TarotPersona
    && typeof window.TarotPersona.buildReadingSystem === 'function')
    ? window.TarotPersona.buildReadingSystem(persona)
    : READER_SYSTEM;
  return [
    { role: 'system', content: system },
    { role: 'user', content: lines.join('\n') },
  ];
}

function buildIdentifyMessages(dataUrl) {
  return [
    {
      role: 'system',
      content: '你是塔罗牌鉴定专家。用户会给出一张实拍塔罗牌照片。请识别牌名与正逆位，只输出一个 JSON 对象，格式：{"en":"标准英文名","zh":"标准中文名","reversed":false,"confidence":0.0}。牌名使用韦特（Rider-Waite-Smith）体系 78 张的标准名称，例如 "The Fool"、"Ten of Cups"、"Queen of Swords"；牌面文字上下颠倒时 reversed 为 true。若照片中不是一张可辨认的塔罗牌，只输出 {"en":null,"zh":null,"reversed":false,"confidence":0}。不要输出任何其他文字。',
    },
    {
      role: 'user',
      content: [
        { type: 'text', text: '这是求问者亲手抽出的塔罗牌实拍照片，请识别。' },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    },
  ];
}

// ============================================================================
// 铁律校验 (2026-12-25)
// ============================================================================
// 解读不是"模型自由发挥" —— READER_SYSTEM 里那 8 条铁律是可以逐条查的。
// 这个校验器把铁律变成可执行的检查, 宿主拿到结果后可以让模型自己改一遍。
//
// ⚠️ 为什么放沙盒这边而不是宿主:
//   reading.js 是唯一真相源 (cards.js / spreads.js 也在这儿)。宿主页面没加载这些
//   文件, 它是通过同源 iframe 读 frame.contentWindow.TarotReading 拿到本文件的。
//   校验器要牌库(查有没有编牌)也要卡片关键词(查正逆位讲反没), 所以放这儿最合适。

const READING_SECTIONS = ['牌阵总览', '逐位解读', '综合信息', '建议'];

/** 铁律里点名要处理的问题类型 */
const SENSITIVE_TOPICS = /健康|身体|生病|病|手术|吃药|法律|官司|诉讼|判|财务|投资|股票|基金|理财|房贷|债务|保险/;

/** 免责话术的判定 (铁律 4: 健康/法律/财务不能替代专业意见) */
const DISCLAIMER_HINT = /不能替代|不替代|仅供参考|请咨询|就医|专业意见|专业建议|专业判断/;

/** emoji: 躲开 ✓ ✗ 这类会当装饰用的 dingbat, 只抓真 emoji */
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2728}-\u{27BF}\u{FE0F}]/u;

/** 按 markdown 标题把解读切成段 */
function splitSections(text) {
  const out = [];
  let cur = { title: '', body: '' };
  String(text || '').split(/\r?\n/).forEach(line => {
    const m = /^#{1,6}\s*(.+?)\s*$/.exec(line.trim());
    if (m) {
      out.push(cur);
      cur = { title: m[1], body: '' };
    } else {
      cur.body += (cur.body ? '\n' : '') + line;
    }
  });
  out.push(cur);
  return out.filter(s => s.title || s.body.trim());
}

/** 关键词串 ("新的开始 · 纯真 · 冒险") 拆成数组, 2 字以下的不算 (太容易误命中) */
function splitKeywords(s) {
  return String(s || '')
    .split(/[·|｜,，、\/／]/)
    .map(x => x.trim())
    .filter(x => x.length >= 2);
}

/**
 * 一张牌在解读里可能出现的几种写法 —— 拿来匹配用。
 * 库里的小阿卡纳 Ace 直接写成「圣杯Ace」, 但模型很可能按通行的中文叫法写「圣杯王牌」,
 * 所以要把别名都算上, 否则会误判成"这张牌没讲"。
 */
function cardAliases(card) {
  const out = [];
  if (!card) return out;
  if (card.zh) out.push(card.zh);
  if (card.en) out.push(card.en);
  const m = /^([\u4e00-\u9fa5]+)Ace$/.exec(card.zh || '');
  if (m) {
    out.push(m[1] + '王牌');
    out.push(m[1] + '一');
    out.push(m[1] + 'A');
  }
  return out;
}

/**
 * 校验一份解读有没有守住铁律。
 *
 * @param {string} text     模型返回的解读 markdown
 * @param {object} payload  { question, spread, placed:[{card, reversed, slot}] }
 * @param {object} opts     { deck: 78 张牌库, 缺省从 window.TarotDeck.DECK 取 }
 * @returns {{ok:boolean, issues:Array, errors:number, warns:number, score:number}}
 */
function validateReading(text, payload, opts) {
  opts = opts || {};
  const deck = opts.deck ||
    (typeof window !== 'undefined' && window.TarotDeck && window.TarotDeck.DECK) || null;
  const src = String(text || '');
  const issues = [];
  const add = (code, level, msg) => issues.push({ code, level, msg });

  if (!src.trim()) {
    add('structure', 'error', '解读是空的');
    return { ok: false, issues, errors: 1, warns: 0, score: 0, cards: 0 };
  }

  // ---------------------------------------------------------- 1. 输出结构
  const secs = splitSections(src);
  const titles = secs.map(s => s.title);
  const missing = READING_SECTIONS.filter(t => !titles.some(x => x.indexOf(t) >= 0));
  if (missing.length) add('structure', 'error', '少了这几段：' + missing.join('、'));

  const secOf = name => secs.filter(s => s.title.indexOf(name) >= 0)[0];
  const sOverview = secOf('牌阵总览');
  const sDetail = secOf('逐位解读');
  const sSummary = secOf('综合信息');
  const sAdvice = secOf('建议');

  [['牌阵总览', sOverview], ['逐位解读', sDetail], ['综合信息', sSummary], ['建议', sAdvice]]
    .forEach(function (pair) {
      if (pair[1] && !pair[1].body.trim()) add('structure', 'error', pair[0] + ' 这段是空的');
    });

  const detailBody = sDetail ? sDetail.body : src;

  // ---------------------------------------------------------- 2~5. 逐位解读
  const placed = (payload && payload.placed) || [];
  let cardChecked = 0;

  placed.forEach(function (p) {
    const card = (p && p.card) || {};
    const name = card.zh || '';
    if (!name) return;
    const slotLabel = (p.slot && p.slot.label) || '';
    const rev = !!p.reversed;
    const right = rev ? '逆位' : '正位';
    const wrong = rev ? '正位' : '逆位';

    const lines = detailBody.split(/\r?\n/).filter(function (l) {
      return cardAliases(card).some(function (a) { return l.indexOf(a) >= 0; });
    });
    if (!lines.length) {
      add('each_card', 'error', '「' + name + '」这张牌没有逐位解读');
      return;
    }
    cardChecked++;
    const para = lines.join('\n');

    // 牌位语义: 这张牌得落到它那个牌位上
    if (slotLabel && para.indexOf(slotLabel) < 0) {
      add('position', 'warn', '「' + name + '」没有落到牌位「' + slotLabel + '」上');
    }

    // 正逆位标错
    const hasRight = para.indexOf(right) >= 0;
    const hasWrong = para.indexOf(wrong) >= 0;
    if (!hasRight) {
      add('orientation', 'error', '「' + name + '」的正逆位标错了（应为' + right + '）');
    } else if (hasWrong) {
      add('orientation', 'warn', '「' + name + '」那段里正位逆位都出现了，当心讲串');
    }

    // 牌义保真: 关键词命中多少 —— 这是"讲反了"最硬的证据
    const kRight = splitKeywords(rev ? card.k_rev : card.k_up);
    const kWrong = splitKeywords(rev ? card.k_up : card.k_rev);
    const shared = kRight.filter(k => kWrong.indexOf(k) >= 0);   // 正逆都有的词不作证据
    const hitsR = kRight.filter(k => shared.indexOf(k) < 0 && para.indexOf(k) >= 0);
    const hitsW = kWrong.filter(k => shared.indexOf(k) < 0 && para.indexOf(k) >= 0);
    if (hitsW.length > hitsR.length) {
      add('orientation', 'error', '「' + name + '」讲成了' + wrong + '（应为' + right + '）');
    } else if (!hitsR.length) {
      add('meaning', 'warn', '「' + name + '」的' + right + '牌义没体现出来');
    }
  });

  // ---------------------------------------------------------- 6. 有没有编牌
  // 只报三字以上、不可能撞普通词的牌名 (月亮/太阳/星星 这种当形容词用是合法的)
  if (deck && deck.length) {
    const drawn = {};
    placed.forEach(function (p) {
      if (p && p.card) cardAliases(p.card).forEach(function (a) { drawn[a] = true; });
    });
    deck.forEach(function (c) {
      if (!c || !c.zh || drawn[c.zh]) return;
      if (c.zh.length >= 3 && src.indexOf(c.zh) >= 0) {
        add('fabricated', 'warn', '解读里提到了没抽到的牌「' + c.zh + '」');
      }
    });
  }

  // ---------------------------------------------------------- 7. emoji
  const emo = src.match(EMOJI_RE);
  if (emo) {
    add('emoji', 'error', '混进了 emoji（' + emo.slice(0, 3).join(' ') + '），铁律禁止');
  }

  // ---------------------------------------------------------- 8. 建议条数
  if (sAdvice) {
    const items = sAdvice.body.split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => /^(\d+[.、]|[-*])\s*/.test(l));
    if (items.length === 0) add('advice', 'warn', '建议段里没有可执行的条目');
    else if (items.length > 3) add('advice', 'warn', '建议写了 ' + items.length + ' 条，铁律是不超过三条');
  }

  // ---------------------------------------------------------- 9. 免责声明
  const question = String((payload && payload.question) || '');
  if (SENSITIVE_TOPICS.test(question) && !DISCLAIMER_HINT.test(src)) {
    add('disclaimer', 'warn', '问题涉及健康/法律/财务，按铁律要声明塔罗不能替代专业意见');
  }

  // ---------------------------------------------------------- 9. 设定泄漏
  // 用户 2026-12-25 问:「给人设会不会影响他乱解读铁律」——
  // 会。模型会想展示设定, 比如「菌纸泛起青光, 显示出…」, 那就同时违反了
  // 「不得虚构牌面内容」和「不得虚构牌义」。这里专挑"只在设定里才有"的词,
  // 通用塔罗词(月亮/星星/塔)不能放, 否则会误报。
  const leak = (typeof window !== 'undefined' && window.TarotPersona && window.TarotPersona.LEAK_WORDS)
    ? window.TarotPersona.LEAK_WORDS
    : [];
  const leaked = leak.filter(function (w) { return w && src.indexOf(w) >= 0; });
  if (leaked.length) {
    add('leak', 'error', '解读里混进了人设设定（' + leaked.slice(0, 3).join('、') + '），铁律禁止加料');
  }

  const errors = issues.filter(i => i.level === 'error').length;
  const warns = issues.length - errors;
  return {
    ok: errors === 0,
    issues,
    errors,
    warns,
    score: Math.max(0, 100 - errors * 25 - warns * 8),
    cards: cardChecked
  };
}

/**
 * 让模型自己改一遍 —— 把违规清单喂回去, 要求完整重写。
 *
 * ⚠️ 必须带上原来的提问 + 牌面信息 (含完整牌义): 只给"上一版解读 + 违规清单"
 *    的话, 模型根本不知道要讲哪几张牌 —— 返修出来照样漏牌。
 */
function buildFixMessages(text, payload, issues) {
  const base = buildReadingMessages(payload);
  const lines = [];
  lines.push(base[1].content);        // 提问 + 牌阵 + 每张牌的完整信息
  lines.push('');
  lines.push('【你上一版解读】');
  lines.push(String(text || ''));
  lines.push('');
  lines.push('【它违反了以下铁律】');
  (issues || []).forEach(function (it, i) {
    lines.push((i + 1) + '. [' + (it.level === 'error' ? '必须改' : '建议改') + '] ' + it.msg);
  });
  lines.push('');
  lines.push('【要求】');
  lines.push('- 完整重写上面那份解读, 不要只改片段, 要整篇通顺。');
  lines.push('- 严格按四段输出: ### 牌阵总览 / ### 逐位解读 / ### 综合信息 / ### 建议。');
  lines.push('- 逐位解读里每张抽到的牌都要讲到, 不能漏, 牌位名和牌名都要写对。');
  lines.push('- 不得添加原文没有的牌义、牌位或牌面内容; 牌的正逆位不许讲反。');
  lines.push('- 不要 emoji, 不要输出任何解释性的话, 只输出解读正文。');
  lines.push('请输出改正后的完整解读。');
  return [
    { role: 'system', content: READER_SYSTEM },
    { role: 'user', content: lines.join('\n') }
  ];
}

// ---- 轻量 markdown（标题/加粗/列表/段落） ---------------------------------------
function mdToHtml(src) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(list === 'ul' ? '</ul>' : '</ol>'); list = null; } };
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      const level = Math.min(h[1].length + 2, 5);
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      continue;
    }
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (li) {
      if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    const ol = /^\s*\d+[.、]\s+(.*)$/.exec(line);
    if (ol) {
      if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
      out.push(`<li>${inline(ol[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join('\n');
  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/「([^」]*)」/g, '「<span class="q">$1</span>」');
    return s;
  }
}

// ---- 330 沙盒导出 ----
if (typeof window !== 'undefined') {
  window.TarotReading = {
    READER_SYSTEM: READER_SYSTEM,
    buildReadingMessages: buildReadingMessages,
    buildIdentifyMessages: buildIdentifyMessages,
    validateReading: validateReading,
    buildFixMessages: buildFixMessages,
    splitSections: splitSections,
    cardAliases: cardAliases,
    READING_SECTIONS: READING_SECTIONS,
    mdToHtml: mdToHtml,
  };
}
