/**
 * 蘑菇小镇 · 真实天气代理 —— 公共核心
 * ------------------------------------------------------------------
 * 路径：/api/weather (Vercel, api/weather.js) 或 /.netlify/functions/weather (Netlify)
 *
 * 为什么要有这一层：
 *   · 高德 REST (restapi.amap.com) 不返 CORS 头，浏览器直连不了；Open-Meteo 虽然能直连，
 *     但定位靠服务端 IP 更省事 (不用弹定位授权)。
 *   · 小镇 (mushroom-town/town.js) 每 10 分钟来问一次"当地现在什么天"，关心 sunny / cloudy / overcast / rain / snow
 *     (0.2.42 起多两档天色: 多云 = 一样亮有影子; 阴 = 灰光没影子, 不下雨)。
 *
 * 上游优先级：
 *   1. 高德天气 (有 key 时)：v3/ip (客户端 IP → adcode) → v3/weather/weatherInfo?extensions=base
 *      key 来源：环境变量 AMAP_KEY / AMAP_MAPS_API_KEY，或前端从「设置 → MCP → 高德地图」的配置里
 *      取出来放在请求头 X-Amap-Key 里 (同源 HTTPS 发给自己的部署；本函数不记日志、不回传 key)。
 *   2. Open-Meteo (免 key)：定位用 Vercel geo 头 (x-vercel-ip-latitude/longitude/city) → ipwho.is 兜底。
 *   3. 都不行 → 502，前端自动退回 0.2.18 的哈希排班 (不影响离线 / 本地预览)。
 *
 * 输入：{ method, headers, query }   query 可带 adcode / city (测试用) / lat / lon
 * 输出：{ statusCode, headers, body }  body 恒为 JSON 字符串，字段：
 *   { ok, source:'amap'|'open-meteo', kind:'sunny'|'cloudy'|'overcast'|'rain'|'snow', code, label, temp, place, lat, lon, fetchedAt }
 */

const AMAP_IP_URL = 'https://restapi.amap.com/v3/ip';
const AMAP_WEATHER_URL = 'https://restapi.amap.com/v3/weather/weatherInfo';
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const IPWHO_URL = 'https://ipwho.is/';
const UPSTREAM_TIMEOUT_MS = 8000;

function header(headers, name) {
  if (!headers) return '';
  const want = name.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === want) {
      const v = headers[k];
      return Array.isArray(v) ? String(v[0] || '') : String(v == null ? '' : v);
    }
  }
  return '';
}

function cleanKey(v) {
  const s = String(v == null ? '' : v).trim().replace(/^Bearer\s+/i, '').trim();
  return /^[A-Za-z0-9_-]{8,128}$/.test(s) ? s : '';
}

function validCoord(lat, lon) {
  if (lat === undefined || lat === null || lon === undefined || lon === null) return null;
  if (!String(lat).trim() || !String(lon).trim()) return null;
  const a = Number(lat), b = Number(lon);
  if (!isFinite(a) || !isFinite(b)) return null;
  if (a < -90 || a > 90 || b < -180 || b > 180) return null;
  const r = (x) => Math.round(x * 10000) / 10000;
  return { lat: r(a), lon: r(b) };
}

function cleanIp(v) {
  let s = String(v || '').trim();
  if (!s) return '';
  s = s.split(',')[0].trim();
  if (s.startsWith('[')) s = s.slice(1, s.indexOf(']'));
  else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(s)) s = s.split(':')[0];
  if (!/^[0-9a-fA-F:.]{3,45}$/.test(s)) return '';
  if (/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1$|f[cd])/i.test(s)) return '';
  return s;
}

function clientIp(h) {
  // 优先用平台自己写、客户端伪造不了的 IP 头 (Netlify: x-nf-client-connection-ip / Vercel: x-vercel-forwarded-for)
  return cleanIp(header(h, 'x-nf-client-connection-ip')) ||
    cleanIp(header(h, 'x-vercel-forwarded-for')) ||
    cleanIp(header(h, 'x-real-ip')) ||
    cleanIp(header(h, 'x-forwarded-for')) || '';
}

async function fetchJson(url, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs || UPSTREAM_TIMEOUT_MS);
  try {
    const resp = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    const text = await resp.text();
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    try { return JSON.parse(text); } catch (e) { throw new Error('bad JSON'); }
  } finally {
    clearTimeout(timer);
  }
}

/** 高德天气现象文字 → 小镇天气 (晴 / 多云 / 阴 / 雨 / 雪)；雪优先 (雨夹雪算雪), 雨其次, 再阴/雾/霾, 再多云 */
function kindOfAmapText(text) {
  const t = String(text || '');
  if (/雪/.test(t)) return 'snow';
  if (/雨|冰雹|霰/.test(t)) return 'rain';
  // 0.2.42: 阴天单独一档 (灰光、没影子、不下雨); 雾 / 霾 / 沙尘也是灰蒙蒙没太阳, 都按阴天算
  if (/阴|雾|霾|沙尘|浮尘|扬沙/.test(t)) return 'overcast';
  if (/多云|少云/.test(t)) return 'cloudy';
  return 'sunny';
}

/** WMO 天气码 (Open-Meteo) → 小镇天气: 0/1 晴, 2 多云, 3/45/48 阴 (阴 / 雾 / 雾凇), 雨码 雨, 雪码 雪 */
function wmoKind(code) {
  const c = Number(code);
  if (!isFinite(c)) return 'sunny';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || (c >= 95 && c <= 99)) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c === 3 || c === 45 || c === 48) return 'overcast';
  if (c === 2) return 'cloudy';
  return 'sunny';
}

const WMO_TEXT = {
  0: '晴', 1: '晴间少云', 2: '多云', 3: '阴', 45: '雾', 48: '雾凇',
  51: '小毛毛雨', 53: '毛毛雨', 55: '大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '米雪',
  80: '阵雨', 81: '阵雨', 82: '强阵雨', 85: '阵雪', 86: '强阵雪',
  95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '强雷阵雨伴冰雹',
};

async function amapLocate(ip, key) {
  if (!ip) return null;
  const j = await fetchJson(AMAP_IP_URL + '?ip=' + encodeURIComponent(ip) + '&key=' + encodeURIComponent(key));
  if (!j || j.status !== '1') throw new Error('amap ip ' + ((j && j.info) || ('status ' + (j && j.status))));
  const adcode = typeof j.adcode === 'string' && /^\d{6}$/.test(j.adcode) ? j.adcode : '';
  if (!adcode) return null;
  const place = (typeof j.city === 'string' && j.city) || (typeof j.province === 'string' && j.province) || '';
  return { adcode, place };
}

async function amapLive(city, key) {
  const url = AMAP_WEATHER_URL + '?city=' + encodeURIComponent(city) + '&key=' + encodeURIComponent(key) + '&extensions=base';
  const j = await fetchJson(url);
  if (!j || j.status !== '1') throw new Error('amap weather ' + ((j && j.info) || ('status ' + (j && j.status))));
  const live = Array.isArray(j.lives) ? j.lives[0] : null;
  if (!live) throw new Error('amap weather no lives');
  const text = String(live.weather || '');
  const t = Number(live.temperature);
  return {
    source: 'amap',
    kind: kindOfAmapText(text),
    code: null,
    label: (text || '晴').slice(0, 16),
    temp: isFinite(t) ? Math.round(t) : null,
    place: String(live.city || '').slice(0, 24),
    adcode: String(live.adcode || ''),
    reporttime: String(live.reporttime || '').slice(0, 32),
  };
}

async function openMeteo(lat, lon) {
  const url = OPEN_METEO_URL + '?latitude=' + lat + '&longitude=' + lon +
    '&current=weather_code,temperature_2m,is_day&timezone=auto&forecast_days=1';
  const j = await fetchJson(url);
  const cur = j && j.current;
  if (!cur) throw new Error('open-meteo no current');
  const code = Number(cur.weather_code);
  const t = Number(cur.temperature_2m);
  return {
    source: 'open-meteo',
    kind: wmoKind(code),
    code: isFinite(code) ? code : null,
    label: WMO_TEXT[code] || '晴',
    temp: isFinite(t) ? Math.round(t) : null,
    place: '',
  };
}

async function ipWhoLocate(ip) {
  const url = IPWHO_URL + (ip ? encodeURIComponent(ip) : '') + '?fields=success,city,region,country,latitude,longitude';
  const j = await fetchJson(url);
  if (!j || j.success === false) throw new Error('ipwho ' + ((j && j.message) || 'failed'));
  const c = validCoord(j.latitude, j.longitude);
  if (!c) throw new Error('ipwho no coords');
  return { lat: c.lat, lon: c.lon, place: String(j.city || j.region || j.country || '').slice(0, 24) };
}

async function handleWeather(opts) {
  const o = opts || {};
  const method = String(o.method || 'GET').toUpperCase();
  const headers = o.headers || {};
  const query = o.query || {};
  const json = (statusCode, obj) => ({
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, max-age=300',
    },
    body: JSON.stringify(obj),
  });

  if (method === 'OPTIONS') return { statusCode: 204, headers: {}, body: '' };
  if (method !== 'GET') return json(405, { ok: false, error: 'method not allowed' });

  const amapKey = cleanKey(process.env.AMAP_KEY || process.env.AMAP_MAPS_API_KEY || '') ||
    cleanKey(header(headers, 'x-amap-key'));
  const ip = clientIp(headers);
  const notes = [];
  const fetchedAt = new Date().toISOString();

  // 1) 高德 (有 key 时优先)：IP → adcode → 实况天气
  if (amapKey) {
    try {
      let target = '';
      let placeHint = '';
      if (/^\d{6}$/.test(String(query.adcode || ''))) target = String(query.adcode);
      else if (query.city) target = String(query.city).slice(0, 24);
      if (!target) {
        const loc = await amapLocate(ip, amapKey);
        if (loc) { target = loc.adcode; placeHint = loc.place; }
      }
      if (target) {
        const w = await amapLive(target, amapKey);
        if (!w.place) w.place = placeHint;
        return json(200, Object.assign({ ok: true, fetchedAt }, w));
      }
      notes.push('amap: no adcode');
    } catch (e) {
      notes.push('amap: ' + String((e && e.message) || e).slice(0, 100));
    }
  }

  // 2) Open-Meteo (免 key 兜底)
  try {
    let loc = validCoord(query.lat, query.lon) ||
      validCoord(header(headers, 'x-vercel-ip-latitude'), header(headers, 'x-vercel-ip-longitude'));
    let place = '';
    if (loc) {
      const c = header(headers, 'x-vercel-ip-city');
      if (c) { try { place = decodeURIComponent(c); } catch (e) { place = c; } }
    } else {
      loc = await ipWhoLocate(ip);
      place = loc.place;
    }
    if (!loc) throw new Error('no location');
    const w = await openMeteo(loc.lat, loc.lon);
    if (!place) place = w.place || '';
    return json(200, Object.assign({ ok: true, lat: loc.lat, lon: loc.lon, place: String(place).slice(0, 24), fetchedAt }, w, {
      place: String(place).slice(0, 24),
      fallback: notes.length ? notes.join(' | ') : undefined,
    }));
  } catch (e) {
    notes.push('open-meteo: ' + String((e && e.message) || e).slice(0, 100));
  }

  return json(502, { ok: false, error: 'weather upstream unavailable', detail: notes.join(' | ').slice(0, 240), fetchedAt });
}

module.exports = { handleWeather, kindOfAmapText, wmoKind, WMO_TEXT };
