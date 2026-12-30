/**
 * 蘑菇小镇 · 真实天气代理 —— Netlify 版薄壳
 * 路径：/.netlify/functions/weather
 * 实际逻辑在 api/weather-core.js，Vercel 版共用同一份。
 */

const { handleWeather } = require('../../api/weather-core');

exports.handler = async function handler(event) {
  const result = await handleWeather({
    method: event && event.httpMethod,
    headers: (event && event.headers) || {},
    query: (event && event.queryStringParameters) || {},
  });

  return {
    statusCode: result.statusCode,
    headers: result.headers || {},
    body: result.body,
  };
};
