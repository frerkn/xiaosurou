/**
 * 网易云音乐 API 代理 —— Netlify 版薄壳
 * 路径：/.netlify/functions/netease-proxy
 * 实际逻辑在 api/netease-proxy-core.js，Vercel 版共用同一份。
 *
 * 2026-12-29 拆壳：以前逻辑全写在这个文件里，Vercel 那边没有对应函数 →
 * Vercel 站上手机号登录 404。现在逻辑搬进 core，两个平台各留一个薄壳。
 * 行为跟以前完全一致 (同样的 action 白名单、同样的上游、同样的 cookie 传法)。
 */

const { handleNeteaseProxy } = require('../../api/netease-proxy-core');

exports.handler = async function handler(event) {
  const result = await handleNeteaseProxy({
    method: event && event.httpMethod,
    headers: (event && event.headers) || {},
    body: (event && event.body) || ''
  });

  return {
    statusCode: result.statusCode,
    headers: result.headers || {},
    body: result.body
  };
};
