/**
 * 持久化存储保护 (2026-12-11 从 modules/prompt-manager-ui.js 拆出来)
 *
 * 【为什么拆出来】
 *   「提示词管理」那个功能没开发好, 入口被锁着 (点按钮只弹「功能开发中」),
 *   它自己的两个文件 (prompt-manager.js / modules/prompt-manager-ui.js) 已经删掉。
 *   但 API 设置页里紧挨着的【持久化存储保护 → 检查状态】跟提示词毫无关系,
 *   它的实现代码恰好住在 prompt-manager-ui.js 里 —— 删的时候得把它单独保住。
 *
 * 【它干什么】
 *   ① 查浏览器有没有给本站【持久化存储】保护 (navigator.storage.persisted())
 *      —— 没有的话, 存储紧张时浏览器可能把用户数据清掉;
 *   ② 显示已用空间 / 配额;
 *   ③ 让用户手动申请一次持久化保护。
 *
 * 【依赖】
 *   window.checkStoragePersistence / window.getStorageEstimate
 *   —— 在 modules/init-data-protection.js 里定义。
 */
function initStoragePersistenceUI() {
  const storagePersistBtn = document.getElementById('check-storage-persistence-btn');
  const infoDiv = document.getElementById('storage-persistence-info');
  if (!storagePersistBtn || !infoDiv) return;

  const storagePersistHandler = async () => {
    infoDiv.style.display = 'block';
    infoDiv.innerHTML = '<span style="color:#999;">检查中...</span>';

    try {
      const persisted = await window.checkStoragePersistence();
      const estimate = await window.getStorageEstimate();

      let html = '';

      // 持久化状态
      if (persisted === true) {
        html += '<div style="margin-bottom:8px;">🛡️ <strong style="color:#34c759;">已启用持久化保护</strong><br><span style="font-size:12px;">浏览器不会自动清除本站数据</span></div>';
      } else if (persisted === false) {
        html += '<div style="margin-bottom:8px;">⚠️ <strong style="color:#ff9500;">未获得持久化保护</strong><br><span style="font-size:12px;">浏览器可能在存储压力下自动清除数据，建议定期备份</span></div>';
        html += '<button id="request-persist-btn" style="margin:6px 0 10px;padding:6px 14px;border:none;border-radius:8px;background:#007aff;color:#fff;font-size:13px;cursor:pointer;">请求持久化保护</button>';
      } else {
        html += '<div style="margin-bottom:8px;">❓ <strong style="color:#999;">浏览器不支持持久化存储 API</strong></div>';
      }

      // 存储用量
      if (estimate) {
        const usageMB = (estimate.usage / 1024 / 1024).toFixed(1);
        const quotaMB = (estimate.quota / 1024 / 1024).toFixed(0);
        const percent = estimate.usagePercent;
        const barColor = percent > 80 ? '#ff3b30' : percent > 50 ? '#ff9500' : '#34c759';
        html += '<div style="margin-top:4px;">';
        html += `📦 已用 <strong>${usageMB} MB</strong> / ${quotaMB} MB（${percent}%）`;
        html += `<div style="margin-top:6px;height:6px;background:#e0e0e0;border-radius:3px;overflow:hidden;">`;
        html += `<div style="height:100%;width:${Math.min(percent, 100)}%;background:${barColor};border-radius:3px;transition:width 0.3s;"></div>`;
        html += '</div></div>';
      }

      infoDiv.innerHTML = html;

      // 绑定手动请求按钮 (每次检查都会重画 infoDiv, 所以按钮每次都要重新绑)
      const requestBtn = document.getElementById('request-persist-btn');
      if (requestBtn) {
        const requestPersistHandler = async () => {
          try {
            const granted = await navigator.storage.persist();
            if (granted) {
              await showCustomAlert('成功', '已获得持久化存储保护，浏览器不会自动清除数据。');
            } else {
              await showCustomAlert('提示', '浏览器拒绝了请求。\n\n建议：将本站添加到主屏幕（PWA安装）或开启通知权限，可提高授权概率。');
            }
            // 刷新显示
            storagePersistBtn.click();
          } catch (err) {
            await showCustomAlert('错误', '请求失败: ' + err.message);
          }
        };
        requestBtn.addEventListener('click', requestPersistHandler);
        requestBtn.addEventListener('touchend', (e) => {
          e.preventDefault();
          requestPersistHandler();
        }, { passive: false });
      }
    } catch (error) {
      infoDiv.innerHTML = '<span style="color:#ff3b30;">检查失败: ' + error.message + '</span>';
    }
  };

  storagePersistBtn.addEventListener('click', storagePersistHandler);
  storagePersistBtn.addEventListener('touchend', (e) => {
    e.preventDefault();
    storagePersistHandler();
  }, { passive: false });
}
