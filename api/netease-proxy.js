/**
 * 网易云音乐 API 代理 —— Vercel 版薄壳
 * 路径：/api/netease-proxy
 * 实际逻辑在 api/netease-proxy-core.js，Netlify 版共用同一份。
 *
 * 2026-12-29 新增。加之前 Vercel 站上手机号登录报 404
 * (`[netease] captcha/sent HTTP 404`)，因为前端只会打 /.netlify/functions/netease-proxy。
 */

const { handleNeteaseProxy } = require('./netease-proxy-core');

function readRawBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(''));
  });
}

module.exports = async function handler(req, res) {
  let body = req.body;

  // Vercel 一般已经把 JSON body 解析好了；没解析就自己读流
  if (body === undefined || body === null) {
    const raw = await readRawBody(req);
    if (raw) {
      try { body = JSON.parse(raw); } catch (e) { body = raw; }
    } else {
      body = {};
    }
  }

  const result = await handleNeteaseProxy({
    method: req.method,
    headers: req.headers || {},
    body
  });

  res.statusCode = result.statusCode;
  Object.entries(result.headers || {}).forEach(([key, value]) => {
    res.setHeader(key, value);
  });
  res.end(result.body);
};
