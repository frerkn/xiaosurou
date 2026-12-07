// 不依赖 Phaser hitTest API — 纯 JS 遍历 scene.children.list 算 hit
const scene = globalThis.__roomScene;
const camera = scene.cameras.main;

console.log('=== Camera 默认 ===');
console.log('worldView:', camera.worldView);
console.log('zoom:', camera.zoom);

console.log('\n=== scene.children.list 全部 GameObject (按 depth 排序,depth 小的在前) ===');
const list = scene.children.list.slice().sort((a, b) => a.depth - b.depth);
list.forEach((go, i) => {
  const w = go.width || 0;
  const h = go.height || 0;
  const doorId = go.getData?.('doorId') || '-';
  const inputOn = go.input ? 'Y' : 'N';
  console.log(`[${i.toString().padStart(2)}] type=${(go.type||'?').padEnd(10)} depth=${(go.depth||0).toFixed(1).padStart(6)} x=${(go.x||0).toFixed(0).padStart(5)} y=${(go.y||0).toFixed(0).padStart(5)} w=${w.toFixed(0).padStart(4)} h=${h.toFixed(0).padStart(4)} input=${inputOn} doorId=${doorId} name=${(go.name||'-').slice(0,30)}`);
});

console.log('\n=== 纯 JS hit-test: 测 Phase 9 left-door 中心 (200, 848) ===');
function hitTest(wx, wy) {
  return list.filter(go => {
    if (!go.width || !go.height) return false;
    if (go.visible === false) return false;
    const left = go.x;
    const top = go.y;
    const right = go.x + go.width;
    const bottom = go.y + go.height;
    return wx >= left && wx <= right && wy >= top && wy <= bottom;
  });
}
const test1 = hitTest(200, 848);
console.log('left-door (200, 848) hits:', test1.length);
test1.forEach(go => {
  console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-');
});

console.log('\n=== 测 Phase 9 middle-door 中心 (488, 848) ===');
const test2 = hitTest(488, 848);
console.log('middle-door (488, 848) hits:', test2.length);
test2.forEach(go => {
  console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-');
});

console.log('\n=== 测 Phase 8 left-door (170, 430) — Phase 8 hotspot 中心 ===');
const test3 = hitTest(170, 430);
console.log('Phase 8 left-door (170, 430) hits:', test3.length);
test3.forEach(go => {
  console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-');
});

console.log('\n=== 测 home camera 默认视野中心 (800, 760) ===');
const test4 = hitTest(800, 760);
console.log('center (800, 760) hits:', test4.length);
test4.forEach(go => {
  console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-');
});

console.log('\n=== Zone hitTest 真实 Phaser API ===');
// Phaser Scene input API — 测试多个候选
console.log('typeof scene.input.hitTest:', typeof scene.input.hitTest);
console.log('typeof scene.input.hitTestPointer:', typeof scene.input.hitTestPointer);
const ptr = scene.input.activePointer || scene.input.pointers?.[0];
console.log('active pointer:', ptr ? {x: ptr.x, y: ptr.y, worldX: ptr.worldX, worldY: ptr.worldY} : 'no pointer');

if (typeof scene.input.hitTestPointer === 'function' && ptr) {
  const h = scene.input.hitTestPointer(ptr);
  console.log('hitTestPointer(activePointer).length:', h?.length);
  h?.forEach(go => console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-'));
}

console.log('\n=== 手动构造 pointer 在 phase9 left-door 中心 (200, 848) ===');
const fakePtr = { x: (200 - camera.worldView.x) * camera.zoom,
                  y: (848 - camera.worldView.y) * camera.zoom };
console.log('fake pointer screen:', fakePtr);
if (typeof scene.input.hitTestPointer === 'function') {
  const h2 = scene.input.hitTestPointer(fakePtr);
  console.log('hitTestPointer(fake).length:', h2?.length);
  h2?.forEach(go => console.log('  ', go.type, 'depth=', go.depth, 'doorId=', go.getData?.('doorId') || '-'));
}