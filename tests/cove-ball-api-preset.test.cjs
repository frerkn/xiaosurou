// ============================================================
// tests/cove-ball-api-preset.test.cjs
// 「旅行社 (云中漫步) 沙盒里的悬浮球切不了 API 预设」的回归测试 (2026-12-09)
//
// 跑法: node tests/cove-ball-api-preset.test.cjs
//
// 【用户原话】
//   「在旅行社沙盒里是能看见悬浮球的，但无法通过悬浮球切换API预设，
//     估计悬浮球功能没能接入云中漫步沙盒」
//
// 【真凶】不是"悬浮球没接进云中漫步" —— 悬浮球在三个沙盒里是同一份
//   modules/companion-layer.js, 旅行社那份也照样在跑。
//   坏的是【切换预设】这最后一步:
//   ① 沙盒把 data-preset-id 原样发过来 —— 那是 DOM 属性, getAttribute()
//      出来【永远是字符串】'2';
//   ② apiPresets 的主键是 ++id (数字 2);
//   ③ IndexedDB 的键比较是【分类型】的 —— 字符串 '2' 跟数字 2 【不相等】
//      → db.apiPresets.get('2') 查不到 → 返回 preset_not_found
//      → 沙盒那边冒一句"切换 API 预设失败", 预设【根本没换】。
//   ④ 宿主自己那份悬浮球一直是 parseInt(presetId) 才调进来的 —— 所以
//      只有沙盒这条路坏 (影院 / 读书屋 / 旅行社三个都是)。
//
// 【修法】在 modules/floating-ball.js 的 switchApiPreset() 里统一把 id 转成
//   数字再查 —— 三个沙盒一起修好 (宿主侧不需要各自改一遍)。
//
// 【本测试守什么】
//   ① 沙盒点「切换API预设」走的是 cove:needApiPresets, 不走 cove:ballAction
//      (走那条 = 宿主先 closeSandbox = 被踢回主页面)
//   ② 宿主回列表 → 沙盒自己画出二级菜单
//   ③ 选一个 → 沙盒发 cove:switchApiPreset
//   ④ ★ 真跑 floating-ball.js 的 switchApiPreset: 拿沙盒那个【字符串】id
//      去查一张【数字主键】的表, 必须切成功 (这条守的就是这次的 bug)
//   ⑤ IndexedDB 分类型比较的证据 (字符串查不到数字主键)
//   ⑥ 宿主侧 cove 的收发齐全
//   ⑦ 版本号
// ============================================================

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const P = (...p) => path.join(ROOT, ...p);
const read = (rel) => fs.readFileSync(P(...rel.split('/')), 'utf8');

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
// 假 DOM (够 companion-layer.js 跑起来就行) —— 跟 tests/companion-api-preset.test.cjs 同款
// ============================================================
function matches(el, sel) {
  if (!el) return false;
  sel = String(sel);
  if (sel.charAt(0) === '#') return el.id === sel.slice(1);
  if (sel.charAt(0) === '.') return el.classList.contains(sel.slice(1));
  return el.tagName === sel.toLowerCase();
}

class FakeClassList {
  constructor() { this.set = new Set(); }
  add(c) { this.set.add(c); }
  remove(c) { this.set.delete(c); }
  contains(c) { return this.set.has(c); }
  toggle(c) { if (this.set.has(c)) this.set.delete(c); else this.set.add(c); }
}

class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toLowerCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this.attrs = {};
    this.id = '';
    this.hidden = false;
    this.classList = new FakeClassList();
    this.listeners = {};
    this._text = '';
    this._html = '';
    this.offsetWidth = 200;
    this.offsetHeight = 200;
  }
  set className(v) {
    this.classList.set = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }
  get className() { return Array.from(this.classList.set).join(' '); }
  set innerHTML(v) { this.children = []; this._html = String(v == null ? '' : v); }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = String(v == null ? '' : v); this.children = []; }
  get textContent() {
    if (this.children.length) return this.children.map((c) => c.textContent).join('');
    return this._text;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'id') this.id = String(v);
  }
  getAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    if (child.id) registry[child.id] = child;
    return child;
  }
  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }
  dispatch(type, ev) {
    (this.listeners[type] || []).forEach((fn) => { fn(ev); });
  }
  contains(node) {
    let n = node;
    while (n) { if (n === this) return true; n = n.parentNode; }
    return false;
  }
  closest(sel) {
    let n = this;
    while (n) { if (matches(n, sel)) return n; n = n.parentNode; }
    return null;
  }
  getBoundingClientRect() {
    return { left: 10, top: 100, right: 60, bottom: 150, width: 50, height: 50 };
  }
}

const registry = {};
const docListeners = {};
const document = {
  readyState: 'complete',
  createElement: (tag) => new FakeEl(tag),
  getElementById: (id) => registry[id] || null,
  addEventListener: (type, fn) => {
    (docListeners[type] = docListeners[type] || []).push(fn);
  },
  body: new FakeEl('body'),
  head: new FakeEl('head')
};

/** 把 companion-layer.js 装进一个假窗口里跑起来 (ns = 消息前缀) */
function bootSandbox(ns) {
  for (const k of Object.keys(registry)) delete registry[k];
  for (const k of Object.keys(docListeners)) delete docListeners[k];

  const winListeners = {};
  const sent = [];
  const store = {};
  const win = {
    innerWidth: 390,
    innerHeight: 844,
    document: document,
    addEventListener: (type, fn) => {
      (winListeners[type] = winListeners[type] || []).push(fn);
    },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    setTimeout, clearTimeout, setInterval, clearInterval,
    Image: function () { this.onload = null; this.onerror = null; this.src = ''; }
  };
  win.parent = { postMessage: function (msg) { sent.push(msg); } };

  const sandbox = {
    window: win,
    document: document,
    console: console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: win.localStorage,
    Image: win.Image
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('modules/companion-layer.js'), sandbox, { filename: 'companion-layer.js' });

  const layer = sandbox.window.CompanionLayer;
  layer.init({ ns: ns });

  function hostMessage(data) {
    (winListeners.message || []).forEach((fn) => { fn({ source: win.parent, data: data }); });
  }
  function clickMenuItem(action) {
    const item = new FakeEl('div');
    item.className = 'cx-ball-item';
    item.setAttribute('data-action', action);
    registry['cx-ball-menu'].dispatch('click', { target: item, stopPropagation() {} });
    return item;
  }
  return { layer, sent, hostMessage, clickMenuItem };
}

// ============================================================
// 从 floating-ball.js 里【原样抠出】switchApiPreset 这一个函数来跑
// (不想为了测试把整个 2000 行模块拉起来)
// ============================================================
function extractFunction(src, name) {
  const start = src.indexOf('async function ' + name + '(');
  if (start < 0) throw new Error('floating-ball.js 里找不到 ' + name);
  const open = src.indexOf('{', start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  if (end < 0) throw new Error('抠 ' + name + ' 时括号没配平');
  return src.slice(start, end);
}

/**
 * 一张【主键是数字】的假表, 严格照 IndexedDB 的键比较来查:
 * 类型不同就不相等 (字符串 '2' 跟数字 2 不是同一个键)。
 */
function makeFakeDb(presetRows) {
  const rows = new Map();
  presetRows.forEach((p) => rows.set(p.id, p));   // key = 数字
  return {
    rows: rows,
    apiPresets: {
      get(key) {
        for (const [k, v] of rows) {
          if (k === key) return Promise.resolve(v);   // 严格相等, 不做类型转换
        }
        return Promise.resolve(undefined);
      },
      toArray() { return Promise.resolve(Array.from(rows.values())); }
    },
    apiConfig: { put: () => Promise.resolve() },
    globalSettings: { put: () => Promise.resolve() }
  };
}

/** 在一个假宿主环境里跑真的 switchApiPreset */
function runSwitchApiPreset(presetId, presetRows) {
  const src = extractFunction(read('modules/floating-ball.js'), 'switchApiPreset');
  const db = makeFakeDb(presetRows);
  const logs = [];
  const sandbox = {
    console: console,
    db: db,
    state: { apiConfig: {}, globalSettings: {} },
    logFloatingApiPresetSwitch: (event, payload) => { logs.push({ event, payload }); },
    getFloatingApiPresetDefaultModel: (p) => (p ? (p.defaultModel || p.model || '') : ''),
    syncApiSlotConfigIntoState: async () => {},
    updateMainApiDisplayFromFloatingSwitch: () => {},
    refreshAllEndpointPresetUi: async () => {},
    loadApiPresetsDropdown: async () => {},
    showToast: () => {},
    Promise: Promise
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\nglobalThis.__switch = switchApiPreset;', sandbox, { filename: 'switchApiPreset.js' });
  return sandbox.__switch(presetId, { silent: true }).then((res) => ({ res, logs, db }));
}

// ============================================================
(async function () {

  section('① 沙盒点「切换API预设」不退出旅行社');
  {
    const app = bootSandbox('cove');
    app.clickMenuItem('switch-api');
    const types = app.sent.map((m) => m.type);
    check('没有发 cove:ballAction (那一条会让宿主 closeSandbox)',
      types.indexOf('cove:ballAction') < 0, '发出的是: ' + JSON.stringify(types));
    check('没有发任何"关掉旅行社"的消息', types.indexOf('cove:closed') < 0);
    check('向宿主要了预设列表', types.indexOf('cove:needApiPresets') >= 0,
      '发出的是: ' + JSON.stringify(types));
  }

  section('② 宿主回列表 → 沙盒自己画二级菜单');
  {
    const app = bootSandbox('cove');
    app.clickMenuItem('switch-api');
    app.hostMessage({
      type: 'cove:apiPresets',
      ok: true,
      currentId: 1,
      presets: [{ id: 1, name: '线路A' }, { id: 2, name: '线路B' }]
    });
    const sub = registry['cx-ball-submenu'];
    check('二级菜单建出来了', !!sub);
    check('二级菜单显示出来了 (show)', !!sub && sub.classList.contains('show'));
    const names = sub ? sub.children.map((c) => c.textContent) : [];
    check('两个预设的名字都在', names.indexOf('线路A') >= 0 && names.indexOf('线路B') >= 0,
      JSON.stringify(names));
  }

  section('③ 选一个 → 沙盒发指令给宿主去切');
  {
    const app = bootSandbox('cove');
    app.clickMenuItem('switch-api');
    app.hostMessage({
      type: 'cove:apiPresets', ok: true, currentId: 1,
      presets: [{ id: 1, name: '线路A' }, { id: 2, name: '线路B' }]
    });
    const sub = registry['cx-ball-submenu'];
    const target = sub && sub.children[2];   // 线路B
    check('二级菜单里有可选的预设 (线路B)', !!target);
    if (target) sub.dispatch('click', { target: target, stopPropagation() {} });

    const sw = app.sent.filter((m) => m.type === 'cove:switchApiPreset');
    check('发出了 cove:switchApiPreset', sw.length === 1, 'count=' + sw.length);
    check('带的是被选中的那个 id', sw.length === 1 && String(sw[0].id) === '2',
      sw.length ? 'id=' + sw[0].id : 'n/a');
    // ★ 这就是根因: 沙盒发过来的是【字符串】(DOM 属性 getAttribute 的结果)
    check('★ 沙盒发过来的 id 是【字符串】(根因就这儿)',
      sw.length === 1 && typeof sw[0].id === 'string',
      sw.length ? 'typeof=' + typeof sw[0].id : 'n/a');
  }

  section('④ IndexedDB 的键比较是【分类型】的');
  {
    const db = makeFakeDb([{ id: 2, name: '线路B' }]);
    const byString = await db.apiPresets.get('2');
    const byNumber = await db.apiPresets.get(2);
    check("字符串 '2' 查不到数字主键 2", byString === undefined, String(byString));
    check('数字 2 能查到', !!byNumber && byNumber.name === '线路B');
  }

  section('⑤ ★ 真跑 floating-ball.js 的 switchApiPreset (拿沙盒那个字符串 id)');
  {
    const rows = [{ id: 1, name: '线路A' }, { id: 2, name: '线路B' }];

    const withString = await runSwitchApiPreset('2', rows);   // 沙盒发过来的原样
    check('★ 用字符串 id 也能切成 (这次修的就是这个)',
      withString.res && withString.res.ok === true,
      JSON.stringify(withString.res));
    check('切完返回的是那个预设的名字',
      withString.res && withString.res.name === '线路B',
      withString.res ? String(withString.res.name) : 'n/a');

    const withNumber = await runSwitchApiPreset(2, rows);
    check('数字 id 当然也能切 (没把正常路径弄坏)',
      withNumber.res && withNumber.res.ok === true, JSON.stringify(withNumber.res));

    const bogus = await runSwitchApiPreset('999', rows);
    check('不存在的 id 还是老老实实报 preset_not_found',
      bogus.res && bogus.res.ok === false && bogus.res.error === 'preset_not_found',
      JSON.stringify(bogus.res));

    const garbage = await runSwitchApiPreset('abc', rows);
    check('乱七八糟的 id 也不会把程序搞炸',
      garbage.res && garbage.res.ok === false, JSON.stringify(garbage.res));
  }

  section('⑥ 宿主侧: 旅行社的收发齐全');
  {
    const cove = read('modules/cove-walk-host.js');
    check('收 cove:needApiPresets', /cove:needApiPresets/.test(cove));
    check('收 cove:switchApiPreset', /cove:switchApiPreset/.test(cove));
    check('回 cove:apiPresets', /type:\s*'cove:apiPresets'/.test(cove));
    check('回 cove:apiPresetSwitched', /type:\s*'cove:apiPresetSwitched'/.test(cove));
    check('切预设用的是宿主那份 FloatingBall.switchApiPreset',
      /switchApiPreset\(id,\s*\{\s*silent:\s*true\s*\}\)/.test(cove));

    // 三个沙盒共用这一份 switchApiPreset —— 改一处, 三边一起好
    const fb = read('modules/floating-ball.js');
    check('switchApiPreset 里把 id 转成了数字再查',
      /parseInt\(presetId,\s*10\)/.test(fb) && /db\.apiPresets\.get\(lookupId\)/.test(fb));
  }

  section('⑦ 版本号 (漏 bump → 手机上还是旧代码)');
  {
    const home = read('index.html');
    const sw = read('sw.js');
    const m = home.match(/floating-ball\.js\?v=(\d+(?:\.\d+)*)/);
    const ver = m ? m[1] : '';
    const atLeast = (v, min) => {
      for (let i = 0; i < min.length; i++) {
        const x = Number.isFinite(v[i]) ? v[i] : 0;
        const y = Number.isFinite(min[i]) ? min[i] : 0;
        if (x > y) return true;
        if (x < y) return false;
      }
      return true;
    };
    check('index.html 的 floating-ball.js ?v= ≥ 0.0.43', atLeast(ver.split('.').map(Number), [0, 0, 43]), ver);

    const cv = (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1] || '';
    const cvParts = cv.replace(/^v/, '').split('.').map(Number);
    check('sw.js 的 CACHE_VERSION ≥ v0.2.183.0', atLeast(cvParts, [0, 2, 183, 0]), cv);
    check('SW 里有这次的变更记录', /悬浮球/.test(sw) && /预设/.test(sw));
  }

  console.log('\n----------------------------------------');
  console.log('通过 ' + passed + ' / ' + (passed + failed));
  if (failed) {
    console.log('❌ 有 ' + failed + ' 条没过');
    process.exit(1);
  } else {
    console.log('✅ 全过');
  }
})().catch((e) => { console.error(e); process.exit(1); });
