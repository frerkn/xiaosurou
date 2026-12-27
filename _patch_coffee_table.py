# -*- coding: utf-8 -*-
"""客厅茶几换成用户新画的图 (2026-12-27)。

用户原话:「如果茶几上的花瓶不插花了, 就把茶几还是换成这个茶几.png」

新图 1443x847, 老图 1443x686 —— 宽度一样, 新图高出来的那一截就是桌上那瓶玫瑰。
所以【宽度缩放不用变】(scale 保持 0.369), 只要换贴图 key 就行;
origin 是 (0.5, 1) 底边中点, 桌子底边位置不变, 多出来的花自然往上长。
"""
import io

P = r'room-sandbox/room/data/rooms/home/initial-state.json'
text = io.open(P, 'rb').read().replace(b'\r\n', b'\n').decode('utf-8')

start = text.index('"id": "coffee-table"')
end = text.index('"id": "home-vase-1"')
block = text[start:end]

old = '"texture": "v2-coffee-table-back"'
new = '"texture": "v2-coffee-table-back2"'
n = block.count(old)
if n != 1:
    raise SystemExit('茶几贴图锚点命中 %d 次, 应为 1' % n)

block = block.replace(old, new)
text = text[:start] + block + text[end:]
io.open(P, 'w', encoding='utf-8', newline='').write(text)
print('OK 茶几贴图 -> v2-coffee-table-back2 (scale 0.369 不变)')
