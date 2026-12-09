// ============================================================
// tests/cinema-plot-sheet-layout.test.cjs
// 剧情记忆页的「关闭」按钮被房间顶栏压住 (2026-12-09)
//
// 跑法: node tests/cinema-plot-sheet-layout.test.cjs
//
// 【背景】(朋友机器上的截图)
//   影院「剧情记忆」页的「关闭」按钮跟房间顶栏的「退出」叠在一起, 点不到 ——
//   每次关不掉这个页面, 只能退出影院。
//   她的手机新系统不能全屏 → 页面可视高度比全屏矮一大截。
//
// 【真凶】
//   .cinema-plot-sheet 的高度上限写死 82vh。内容一长 (攒了几段剧情),
//   它的顶边就顶到屏幕顶部; 而房间顶栏的 z-index (99996) 永远压着所有面板
//   (99995) → 顶栏那排按钮正好盖在面板的「关闭」上面, 手指点过去命中的是顶栏。
//
// 【修法】
//   高度上限改成【顶栏下沿以下】: calc(100% - var(--cinema-topbar-h) - 10px)
//   —— 页面整体往下挪一点 (正文本来就能滚), 「关闭」跟顶栏那排按钮彻底分开。
//   ⚠️ 用 100% 而不是 vh: 100% 是【房间自己】的高度, 顶栏和面板在同一个坐标系里。
//
// 【本测试守什么】
//   ① 剧情记忆页的高度上限必须跟着 --cinema-topbar-h 走, 且不再是写死的 82vh
//   ② 顶栏的层级仍然高于面板 (别为了修这个把顶栏按钮也盖住 —— 那更严重)
//   ③ 页面挪下去之后正文还得能滚
//   ④ 顶栏高度变量 JS 真的写进去了
//   ⑤ 版本号 (?v= / CACHE_VERSION) 跟着 bump
//
// 【真浏览器验证】(探针: _reports/cinema-plot-close-probe.html)
//   真 iframe + 真沙盒页, 尺寸按她手机那台量 (393×660), 给顶栏补一段安全区留白,
//   开记忆页、灌一大坨内容让它长到顶, 然后量两件事:
//     面板头顶 vs 顶栏底边 → 新写法差 10px, 老写法压住 20px
//     elementFromPoint 点「关闭」正中 → 新写法命中按钮本身, 老写法命中顶栏
// ============================================================

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ROOM_CSS = process.env.CINEMA_ROOM_CSS_PATH || path.join(ROOT, 'modules', 'cinema-room.css');
const ROOM_JS = process.env.CINEMA_ROOM_JS_PATH || path.join(ROOT, 'modules', 'cinema-room.js');
const INDEX_PATH = process.env.INDEX_PATH || path.join(ROOT, 'index.html');
const SANDBOX_PATH = process.env.CINEMA_SANDBOX_PATH || path.join(ROOT, 'cinema-sandbox', 'index.html');
const SW_PATH = process.env.SW_PATH || path.join(ROOT, 'sw.js');

let passed = 0;
let failed = 0;
function ok(name, detail) {
  passed++;
  console.log('  [PASS] ' + name + (detail ? '  ' + detail : ''));
}
function fail(name, detail) {
  failed++;
  console.log('  [FAIL] ' + name + (detail ? '  ' + detail : ''));
}
function check(name, cond, detail) {
  if (cond) ok(name, detail);
  else fail(name, detail);
}
function section(title) {
  console.log('\n== ' + title + ' ==');
}

// ============================================================
// CSS 解析: 拆成 (选择器们, 声明体), 按【完整选择器】取规则体
// (不能直接正则找 ".x {" —— 前面还有 ".y .x {" 这种复合选择器, 会拿错规则)
// ============================================================
function parseCssRules(css) {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(noComments)) !== null) {
    rules.push({ selector: m[1].trim(), body: m[2] });
  }
  return rules;
}
function cssRule(rules, selector) {
  for (const r of rules) {
    const parts = r.selector.split(',').map((s) => s.trim());
    if (parts.indexOf(selector) >= 0) return r.body;
  }
  return null;
}
function cssDecl(body, prop) {
  if (!body) return null;
  for (const d of body.split(';')) {
    const m = d.match(/^\s*([\w-]+)\s*:\s*(.+?)\s*$/);
    if (!m) continue;
    if (m[1].toLowerCase() === prop.toLowerCase()) return m[2];
  }
  return null;
}
function verAtLeast(actual, min) {
  if (!actual) return false;
  const a = String(actual).split('.').map(Number);
  const b = String(min).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return true;
}

function main() {
  const css = fs.readFileSync(ROOM_CSS, 'utf8');
  const js = fs.readFileSync(ROOM_JS, 'utf8');
  const rules = parseCssRules(css);

  // ------------------------------------------------------------
  section('① 剧情记忆页不许顶到房间顶栏上');
  {
    const sheet = cssRule(rules, '.cinema-plot-sheet');
    check('找得到 .cinema-plot-sheet 规则', !!sheet);
    if (sheet) {
      const maxH = cssDecl(sheet, 'max-height') || '';
      check('高度上限跟着 --cinema-topbar-h 走 (顶栏多高, 页面就矮多少)',
        /--cinema-topbar-h/.test(maxH), maxH);
      check('高度上限用的是 100% (房间自己的高度, 跟顶栏同一个坐标系)',
        /100%/.test(maxH), maxH);
      check('不再是写死的 82vh (那正是她朋友踩到的坑)',
        !/82vh/.test(maxH), maxH);
      check('页面仍贴着房间底部 (bottom: 0)',
        (cssDecl(sheet, 'bottom') || '').trim() === '0', cssDecl(sheet, 'bottom'));
      check('页面仍是 flex 列 (头固定 + 正文滚)',
        (cssDecl(sheet, 'display') || '').trim() === 'flex', cssDecl(sheet, 'display'));
    }
  }

  // ------------------------------------------------------------
  section('② 顶栏仍然压在面板上面 (别为了修这个把顶栏按钮也盖住)');
  {
    const bar = cssRule(rules, '.cinema-room-topbar');
    const sheet = cssRule(rules, '.cinema-plot-sheet');
    const barZ = parseInt(cssDecl(bar, 'z-index') || '0', 10);
    const sheetZ = parseInt(cssDecl(sheet, 'z-index') || '0', 10);
    check('顶栏 z-index 高于剧情记忆页', barZ > sheetZ, '顶栏=' + barZ + ' 面板=' + sheetZ);
    check('顶栏 z-index 压得住所有底部面板',
      barZ >= 99995, '顶栏=' + barZ);
  }

  // ------------------------------------------------------------
  section('③ 页面挪下去之后正文还得能滚');
  {
    const panel = cssRule(rules, '.cinema-plot-panel');
    check('找得到 .cinema-plot-panel 规则', !!panel);
    if (panel) {
      check('正文区 overflow-y: auto (页面变矮了, 内容照样能看)',
        /auto/.test(cssDecl(panel, 'overflow-y') || ''), cssDecl(panel, 'overflow-y'));
      check('正文区 min-height: 0 (flex 子项里才能真的收缩并自己滚)',
        (cssDecl(panel, 'min-height') || '').trim() === '0', cssDecl(panel, 'min-height'));
      check('正文区 flex: 1 1 auto (吃掉面板剩下的高度)',
        /1\s+1\s+auto/.test(cssDecl(panel, 'flex') || ''), cssDecl(panel, 'flex'));
    }
  }

  // ------------------------------------------------------------
  section('④ 顶栏高度是 JS 实测写进去的');
  {
    check('syncTopbarHeight 真的写 --cinema-topbar-h',
      /setProperty\(\s*['"]--cinema-topbar-h['"]/.test(js));
    check('测的是顶栏的真实高度 (getBoundingClientRect)',
      /function syncTopbarHeight\(\)[\s\S]{0,400}getBoundingClientRect\(\)\.height/.test(js));
    check('CSS 里有 --cinema-topbar-h 的默认值 (JS 没跑起来时不至于算成 0)',
      /--cinema-topbar-h\s*:/.test(css));
  }

  // ------------------------------------------------------------
  section('⑤ 版本号');
  {
    const idx = fs.readFileSync(INDEX_PATH, 'utf8');
    const sbx = fs.readFileSync(SANDBOX_PATH, 'utf8');
    const sw = fs.readFileSync(SW_PATH, 'utf8');

    const hostCss = /modules\/cinema-room\.css\?v=([0-9.]+)/.exec(idx);
    check('index.html 的 cinema-room.css ?v= 不低于 0.39.3',
      !!hostCss && verAtLeast(hostCss[1], '0.39.3'), hostCss ? hostCss[1] : '没找到');

    const sbCss = /modules\/cinema-room\.css\?v=([0-9.]+)/.exec(sbx);
    check('cinema-sandbox 的 cinema-room.css ?v= 不低于 0.39.3',
      !!sbCss && verAtLeast(sbCss[1], '0.39.3'), sbCss ? sbCss[1] : '没找到');

    const cv = /const CACHE_VERSION\s*=\s*'v([0-9.]+)'/.exec(sw);
    check('sw.js 的 CACHE_VERSION 不低于 v0.2.188.0',
      !!cv && verAtLeast(cv[1], '0.2.188.0'), cv ? 'v' + cv[1] : '没找到');
  }

  console.log('\n========================================');
  console.log('  通过 ' + passed + ' / 失败 ' + failed);
  console.log('========================================');
  if (failed > 0) process.exit(1);
}

try {
  main();
} catch (e) {
  console.error('\n测试崩了:', e);
  process.exit(1);
}
