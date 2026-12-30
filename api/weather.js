/**
 * 蘑菇小镇 · 真实天气代理 —— Vercel 版薄壳
 * 路径：/api/weather
 * 实际逻辑在 api/weather-core.js，Netlify 版共用同一份。
 */

const { handleWeather } = require('./weather-core');

function queryOf(url) {
  const out = {};
  try {
    const u = new URL(url || '/', 'http://localhost');
    u.searchParams.forEach((v, k) => { out[k] = v; });
  } catch (e) {}
  return out;
}

module.exports = async function handler(req, res) {
  const result = await handleWeather({
    method: req.method,
    headers: req.headers || {},
    query: queryOf(req.url),
  });
  res.statusCode = result.statusCode;
  Object.entries(result.headers || {}).forEach(([key, value]) => res.setHeader(key, value));
  res.end(result.body);
};
