// 蘑菇小镇 × cloudtop-park (0.2.46 起; 0.2.47 补回云岛底云团): 云朵 —— 原版 src/sky.js 的 far + body 两批云
//   · 原版 sky.js 三层云: ① 每座云岛底下的云团 (body, 围着岛沿一圈圈往下挂, 带楼梯高度遮罩 mask 别盖住台阶)
//     ② 云海低空一团团 (far, y −43..−13) ③ 天空里一圈大云朵 (far, y 20..87)。
//   · 0.2.46 (岛删了) 只搬了 ③ + 补一圈远云; 0.2.47 (用户: 「东西抬别人的…他整个环境在一个云端岛上, 你把他放地上就行」):
//     恢复 7 座云岛 → 6 座高岛 (y 3.6/8/9.4) 底下要有云托着 → 搬回 body:
//       - 岛 0 在 y=0 (直接踩在小镇草地上) → 它底下的 body 原本就全在地下 → 跳过;
//       - 岛 1/2/6 (y 3.6): 原版 6 层云团最下面已沉到 y<0 → 看起来就是云团从岛底堆到草地;
//       - 岛 3/5 (y 8) / 岛 4 (y 9.4): 原版 6 层云团最低只到 y≈2~3.6 (在地面以上会悬空) →
//         照原版每层的摆法接着往下加几层越来越小的「落地云柱」垫到草地 y<0 (0.2.47 补, 原版没有 ——
//         原版下面是云海, 我们这里是小镇草地, 不垫的话高岛就悬在半空了)。
//   · 云是 InstancedBufferGeometry + 屏幕朝向的 quad, 片元用 gl_FragDepth 写体积感深度 / 昼夜在着色器里自己混色 (跟原版一字不差),
//     所以不挂在小镇天空球上、也不吃小镇雾 —— 直接放 world 坐标 (原版本地坐标 ×S + 平移 (OX, OZ), 即 CLOUDTOP_LAYOUT)。
//   · 云贴图 / 体积着色器来自原版 (assets/volume.webp, 云绒小筑 改 自 MIT, 见 clouds-license.txt)。
import * as T from '../../vendor/three.module.min.js?v=1'
import { islands, bridges, PI, TAU, sin, cos } from './park.js?v=1'

const tau = TAU
function seeded(seed) {
  return () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
}

const QUAD = new T.PlaneGeometry(1, 1)
/** 本地数据 → 屏幕朝向 quad 批次 (原版 sky.js batch(), 加 layout 缩放/平移; body 额外带 mask/layout uniform) */
function makeBatch(data, kind, S, OX, OZ, shared) {
  const W = []
  for (const p of data) {
    // 位置 ×S + (OX, 0, OZ); 宽度 (style.x) ×S; 高度比例 style.y 不变; haze/motion/格子/相位照旧
    W.push([p[0] * S + OX, p[1] * S, p[2] * S + OZ, p[3] * S, p[4], p[5], p[6], p[7], p[8], p[9]])
  }
  const geo = new T.InstancedBufferGeometry()
  geo.index = QUAD.index
  geo.attributes = { ...QUAD.attributes }
  for (const [name, offset, size] of [['center', 0, 3], ['style', 3, 4], ['params', 7, 3]]) {
    geo.setAttribute(name, new T.InstancedBufferAttribute(Float32Array.from(W.flatMap(p => p.slice(offset, offset + size))), size))
  }
  geo.instanceCount = W.length
  const uniforms = {
    atlas: { value: shared.tex }, mask: { value: shared.mask }, time: shared.time, night: shared.night,
    lay: { value: new T.Vector3(OX, OZ, S) },
  }
  const mat = new T.ShaderMaterial({
    transparent: true, alphaToCoverage: true, depthWrite: true,
    uniforms,
    defines: kind === 'far' ? { FAR: 1 } : { BODY: 1 },
    vertexShader: `
      attribute vec3 center,params;
      attribute vec4 style;
      uniform float time;
      varying vec2 vUv;
      varying vec4 spec;
      varying vec3 info;
      varying vec3 rayDir;
      void main(){
        vec3 p=center;
        float size=style.x;
        float alpha=1.;
        #ifdef FAR
          p.x+=params.x*2.6*sin(.053*time+.075*center.z);
          p.y+=params.x*.29*sin(.16*time+.15*center.x);
        #endif
        vec4 view=viewMatrix*vec4(p,1.);
        float rise=abs(viewMatrix[1][2]);
        float ht=mix(style.y,1.,rise*rise);
        view.xy+=size*position.xy*vec2(1.,ht);
        gl_Position=projectionMatrix*view;
        vUv=(uv+vec2(mod(params.y,2.),floor(params.y*.5)))*.5;
        spec=vec4(size,style.z,style.w,alpha);
        info=vec3(-view.z,p.x,p.y);
        rayDir=vec3(view.xy / max(.055,-view.z),-1.)*mat3(viewMatrix);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec4 spec;
      varying vec3 info;
      varying vec3 rayDir;
      uniform sampler2D atlas,mask;
      uniform float night;
      uniform mat4 projectionMatrix;
      uniform vec3 lay;   // (OX, OZ, S): world = local * S + (OX, OZ); 注: 不能叫 layout — GLSL 保留字
      void main(){
        vec4 v=texture2D(atlas,vUv);
        if(v.a<.17) discard;
        float depth=info.x-(v.b-.5)*spec.x*.9;
        if(depth<.055) discard;
        vec3 point=cameraPosition+depth*rayDir;
        #ifdef BODY
          // 原版: 楼梯 / 台阶正上方不要被云盖住 (mask 在本地 80×80m 范围里存了每处允许的云顶高度)
          vec2 lp=(point.xz-vec2(lay.x,lay.y))/lay.z;
          float ly=point.y/lay.z;
          if(ly>texture2D(mask,lp/80.+.5).r*25.5-5.)discard;
        #endif
        gl_FragDepth=.5+.5*(projectionMatrix[3][2]/depth-projectionMatrix[2][2]);
        float pink=spec.y,occlusion=0.;
        #ifdef BODY
          occlusion=spec.z+.041;
        #endif
        float lt=v.x*.69+v.y*.29+v.b*.117+.046-occlusion;
        #ifdef FAR
          lt-=.051;
        #endif
        vec3 low=mix(vec3(.715,.657,.816),vec3(.836,.387,.584),pink);
        vec3 mid=mix(vec3(1.,.868,.855),vec3(1.,.644,.746),pink);
        vec3 high=mix(vec3(1.035,1.022,.986),vec3(1.04,.881,.907),pink);
        #ifdef FAR
          low=mix(vec3(.621,.632,.849),vec3(.774,.451,.679),pink);
          mid=mix(vec3(.994,.852,.89),vec3(1.,.671,.822),pink);
        #endif
        vec3 c=mix(low,mid,smoothstep(-.065,.47,lt));
        c=mix(c,high,smoothstep(.36,1.,lt));
        vec3 dusk=mix(vec3(.178,.144,.376),vec3(.5,.418,.73),smoothstep(-.04,.62,lt));
        dusk=mix(dusk,vec3(.943,.821,1.),smoothstep(.53,1.15,lt));
        dusk+=pink*vec3(.176,.007,.021);
        c=mix(c,dusk,night);
        #ifdef FAR
          vec3 fog=mix(vec3(.601,.749,.994),vec3(.185,.203,.461),night);
          c=mix(c,fog,min(.77,spec.z+smoothstep(68.,260.,info.x)*.134));
        #endif
        gl_FragColor=vec4(c,smoothstep(.15,.41,v.a)*spec.w);
      }`
  })
  const obj = new T.Mesh(geo, mat)
  obj.renderOrder = kind === 'far' ? -105 : -100
  obj.frustumCulled = false
  return obj
}

/**
 * @param {THREE.Scene|THREE.Object3D} scene  挂载处 (world 坐标, 别挂到缩放过的 root 下 —— 着色器直接拿 center 当世界坐标)
 * @param {{S:number, OX:number, OZ:number}} layout  CLOUDTOP_LAYOUT
 * @returns {{ objects: THREE.Mesh[], object: THREE.Mesh, update(t, night), count, far, body }}
 */
export function buildClouds(scene, layout) {
  const { S, OX, OZ } = layout
  const randomFar = seeded(4410)
  const randomBody = seeded(4411)
  const tex = new T.TextureLoader().load(new URL('./volume.webp', import.meta.url).href)
  tex.anisotropy = 2
  const time = { value: 0 }, night = { value: 0 }

  // ---- 原版 sky.js L134-147: 楼梯高度遮罩 (本地 80×80m, 512², 桥上只允许云顶低于台阶面 −0.6) ----
  const size = 512, heights = new Uint8Array(size * size).fill(255)
  for (const { path, w: bw } of bridges) {
    const width = (bw + .11) * size / 80
    path.getPoints(88).forEach(p => {
      const cx = (p.x + 40) * size / 80, cz = (p.z + 40) * size / 80
      for (let y = Math.floor(cz - width); y <= cz + width; y++) for (let x = Math.floor(cx - width); x <= cx + width; x++) {
        if ((x - cx) ** 2 + (y - cz) ** 2 > width * width) continue
        const idx = x + y * size
        heights[idx] = Math.min(heights[idx], Math.floor((p.y + 4.4) * 10))
      }
    })
  }
  const mask = new T.DataTexture(heights, size, size, T.RedFormat)
  mask.needsUpdate = true
  const shared = { tex, mask, time, night }

  // ---- far: 天上那圈云 (原版 L99-132; y<0 的云海低云不要 —— 小镇有地面) + 0.2.46 补的一圈远云 ----
  const farData = []
  const puff = (x, y, z, r, h, pink, haze = 0, motion = 0) => {
    farData.push([x, y, z, 2 * r, h, pink, haze, motion, Math.floor(randomFar() * 4), randomFar() * tau])
  }
  function cloud(x, y, z, s, haze) {
    const a = Math.atan2(-x, -z)
    const step = (dx, dy, dz, r, ht, pink) => puff(x + s * (dx * Math.cos(a) + dz * Math.sin(a)), y + dy * s, z + s * (-dx * Math.sin(a) + dz * Math.cos(a)), r * s, ht, pink, haze, 1.34)
    step(-.1, 0, 0, 1.31, .43, .08)
    for (let j = 0; j < 6; j++) {
      const f = (j + .25 * randomFar()) * .4 - 1, q = 1 - f * f
      step(f * 1.29, (randomFar() * .35 + .33) * q - .19, randomFar() * .54, .50 + q * randomFar() * .45, .64 + randomFar() * .34, .08 + randomFar() * .32)
    }
    step(.25, .61, -.26, .85, .83, .11)
  }
  for (let j = 0; j < 28; j++) {
    const a = tau * j / 28, d = 124 + randomFar() * 86
    cloud(d * Math.sin(a), 20 + randomFar() * 67, d * Math.cos(a), 5 + randomFar() * 14, .12 + randomFar() * .22)
  }
  cloud(-134, 28, -52, 9, .19)
  cloud(80, 9, -34, 15.2, .116)
  cloud(-99, 3, -55, 19, .12)
  cloud(64, 18, -62, 11.3, .093)
  cloud(-64, 56, -51, 13, .21)
  for (let j = 0; j < 22; j++) {
    const a = tau * (j + .37) / 22, d = 150 + randomFar() * 120
    cloud(d * Math.sin(a), 26 + randomFar() * 52, d * Math.cos(a), 7 + randomFar() * 12, .14 + randomFar() * .24)
  }

  // ---- body: 云岛底云团 (原版 sky.js L72-98 逐行搬; 见文件头: 岛 0 跳过, 高岛加落地云柱) ----
  const bodyData = []
  const bpuff = (x, y, z, r, h, pink, shade) => {
    bodyData.push([x, y, z, 2 * r, h, pink, shade, 0, Math.floor(randomBody() * 4), randomBody() * tau])
  }
  const landings = bridges.flatMap(({ path }) => [path.getPoint(0), path.getPoint(1)])
  for (const [k, [x, y, z, a, b]] of islands.entries()) {
    if (k === 0) continue                                  // 岛 0 直接坐在草地上, 它底下的云团全在地下 (看不见) → 不要
    const s = k === 6 ? .66 : .99
    const layers = [
      [1.026, -.98, 1.85, .70], [1.035, -2.22, 3.14, .78], [.93, -3.38, 3.38, .78],
      [.69, -4.52, 3.23, .72], [.34, -5.4, 3.42, .76], [0, -5.88, 3.3, .7],
    ]
    // 0.2.47 落地云柱: 岛 3/4/5 (y 8 / 9.4) 原版云底够不着地 → 接着往下垫到 y<0 (每层越来越收)
    if (y >= 7) {
      const need = Math.ceil((y + s * -5.9 - (-1.2)) / (s * .72))
      const shrink = [.26, .24, .22, .2, .18, .16, .14, .13, .12]
      for (let e = 0; e < need; e++) layers.push([shrink[Math.min(e, shrink.length - 1)], -6.62 - e * .74, 3.65 - e * .12, .72])
    }
    for (let i = 0; i < layers.length; i++) {
      const [scale, low, rad, h] = layers[i]
      const n = Math.ceil(Math.PI * (a + b) * scale / (s * rad * (i < 2 ? .84 : 1.19))) || 1
      for (let j = 0; j < n; j++) {
        const dir = tau * (j + .22 * i + randomBody() * .34) / n
        const size = s * rad * (.85 + .35 * randomBody())
        const f = scale + .057 * (randomBody() - .5)
        const shade = i * .021 + randomBody() * .053
        const pink = .19 + randomBody() * .34 + .24 * Math.sin(dir * 3 + i * .52) + .045 * i
        const px = x + Math.sin(dir) * a * f, pz = z + Math.cos(dir) * b * f
        const atWater = (k === 0 && pz > 29 && Math.abs(px - 11.6) < 4.7) || (k === 4 && pz > -15 && Math.abs(px - .65) < 2.6)
        const nearStep = landings.some(p => p.y === y && Math.hypot(p.x - px, p.z - pz) < 2.74 + size * .68)
        const edgeOffset = nearStep ? .139 : 0
        bpuff(px - (px - x) * edgeOffset, y + s * (low + randomBody() * .32) - (atWater ? 1.55 : nearStep ? 1.58 : .05),
          pz - (pz - z) * edgeOffset, size, h, pink, shade)
      }
    }
  }

  const far = makeBatch(farData, 'far', S, OX, OZ, shared)
  far.name = '天上云朵'
  scene.add(far)
  const body = makeBatch(bodyData, 'body', S, OX, OZ, shared)
  body.name = '云岛底云团'
  scene.add(body)

  return {
    objects: [far, body], object: far,
    count: farData.length + bodyData.length, far: farData.length, body: bodyData.length,
    update(t, n) { time.value = t; night.value = n },
  }
}
