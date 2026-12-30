/**
 * 蘑菇小镇 · 真实天气代理 —— Vercel 版薄壳
 * 路径：/api/weather
 * 实际逻辑在 lib/weather-core.js，Netlify 版共用同一份。
 * (放 lib/ 而不是 api/: Vercel Hobby 计划每次部署最多 12 个 Serverless Function, api/ 下每个 .js 算一个, 已占满 12 个)
 */

const { handleWeather } = require('../lib/weather-core');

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
