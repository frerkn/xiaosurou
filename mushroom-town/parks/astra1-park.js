// 蘑菇小镇 × Lumière Park (astra-1) 融合模块 (2026-12-31)
//   来源: mushroom-town/parks/astra-1.html (上游 satsuki-c6s/ai-3d-amusement-park, MIT, 见 parks/LICENSE 与 README.md)
//   这个模块只负责「建造 + 动画」, 不带 renderer / camera / OrbitControls / 自己的灯光 —— 用小镇的太阳、半球光和昼夜;
//   坐标是公园本地坐标: x ±39.6, z -29.8..29.3, 入口拱门在南侧 (本地 x=-3, z=27.1), 草面 y=0。
//   返回: { root, update(elapsed), setNightLevel(k), angles, obstacles:[{x,z,r}], seats, wheel, gondolas, cars, carousel, horses, walkers, coasterCurve, bounds }
import * as THREE from '../vendor/three.module.min.js?v=1';

export function buildAstraPark() {
const TAU = Math.PI * 2;
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
let seed = 73019;
function rand() {
  seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

  const root = new THREE.Group();
  const park = {
    root, obstacles: [], trees: [], lamps: [], kiosks: [],
    glowSprites: [], angles: { wheel: 0, carousel: 0, coaster: 0 },
    // 公园本地范围 (含边缘草地余量): 小镇摆随机花草 / 奶油花边时要让开这块矩形
    bounds: { x0: -39.8, x1: 39.8, z0: -29.9, z1: 29.4 },
    egress: null,
  };
  root.name = 'astraPark';

function material(color,extra={}) {
  return new THREE.MeshStandardMaterial({color,roughness:.72,...extra});
}
const M = {
  grass:material('#8cbf92'),
  grassDark:material('#619b78'),
  soil:material('#b17c60'),
  cream:material('#fff0cc'),
  white:material('#fff9e9'),
  teal:material('#287c80'),
  dark:material('#264954'),
  coral:material('#ea7969'),
  pink:material('#f0a5a4'),
  yellow:material('#eeb951'),
  blue:material('#64b6c4'),
  metal:material('#557983',{metalness:.5,roughness:.4}),
  gold:material('#d7a64a',{metalness:.45,roughness:.35}),
  wood:material('#b78153'),
  leaf:material('#4f9673'),
  leafLight:material('#82b47b'),
  leafDark:material('#33775e'),
  black:material('#26343c'),
  water:material('#51bacb',{metalness:.35,roughness:.19,emissive:'#258fbc',emissiveIntensity:.12}),
  glass:material('#8dcdd4',{metalness:.2,roughness:.23,transparent:true,opacity:.46}),
  window:material('#476f75',{emissive:'#ffc46b',emissiveIntensity:.04,roughness:.3})
};
const bulbMat = material('#fff1c5',{emissive:'#ffc779',emissiveIntensity:.35,toneMapped:false});
const aquaBulb = material('#cefaff',{emissive:'#71eaff',emissiveIntensity:.35,toneMapped:false});
const roseBulb = material('#ffe3d6',{emissive:'#ff8275',emissiveIntensity:.25,toneMapped:false});

const unitBox = new THREE.BoxGeometry(1,1,1);
const unitSphere = new THREE.SphereGeometry(1,16,12);
const unitCylinder = new THREE.CylinderGeometry(1,1,1,12);
const unitCone = new THREE.ConeGeometry(1,1,12);
const dummy = new THREE.Object3D();

function group(parent=root,x=0,y=0,z=0) {
  const g = new THREE.Group();
  g.position.set(x,y,z);
  parent.add(g);
  return g;
}
function mesh(geometry,mat,parent=root) {
  const o = new THREE.Mesh(geometry,mat);
  o.castShadow = true;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function box(parent,w,h,d,x,y,z,mat) {
  const o = mesh(unitBox,mat,parent);
  o.scale.set(w,h,d);
  o.position.set(x,y,z);
  return o;
}
function sphere(parent,x,y,z,r,mat,scale=null) {
  const o = mesh(unitSphere,mat,parent);
  o.position.set(x,y,z);
  o.scale.setScalar(r);
  if(scale) o.scale.multiply(scale);
  return o;
}
function cylinder(parent,r,h,x,y,z,mat) {
  const o = mesh(unitCylinder,mat,parent);
  o.position.set(x,y,z);
  o.scale.set(r,h,r);
  return o;
}
function cone(parent,r,h,x,y,z,mat) {
  const o = mesh(unitCone,mat,parent);
  o.position.set(x,y,z);
  o.scale.set(r,h,r);
  return o;
}
function beam(parent,a,b,r,mat) {
  const direction = b.clone().sub(a);
  const o = mesh(unitCylinder,mat,parent);
  o.position.copy(a).add(b).multiplyScalar(.5);
  o.scale.set(r,direction.length(),r);
  o.quaternion.setFromUnitVectors(V(0,1,0),direction.normalize());
  return o;
}
function torus(parent,r,t,x,y,z,mat,horizontal=false,segments=96) {
  const o = mesh(new THREE.TorusGeometry(r,t,8,segments),mat,parent);
  o.position.set(x,y,z);
  if(horizontal) o.rotation.x = Math.PI/2;
  return o;
}
function instance(geometry,mat,transforms,parent=root,shadow=true) {
  const o = new THREE.InstancedMesh(geometry,mat,transforms.length);
  transforms.forEach((t,i) => {
    dummy.position.copy(t.p);
    dummy.quaternion.copy(t.q || new THREE.Quaternion());
    dummy.scale.copy(t.s || V(1,1,1));
    dummy.updateMatrix();
    o.setMatrixAt(i,dummy.matrix);
  });
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function dots(parent,positions,mat=bulbMat,r=.1) {
  return instance(unitSphere,mat,positions.map(p=>({p,s:V(r,r,r)})),parent,false);
}
function roundShape(w,d,r) {
  const s = new THREE.Shape(), x=-w/2, y=-d/2;
  s.moveTo(x+r,y);
  s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
  s.lineTo(x+w,y+d-r);s.quadraticCurveTo(x+w,y+d,x+w-r,y+d);
  s.lineTo(x+r,y+d);s.quadraticCurveTo(x,y+d,x,y+d-r);
  s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
  return s;
}
function slab(w,d,r,height,y,mat) {
  const geo = new THREE.ExtrudeGeometry(roundShape(w,d,r),{
    depth:height,bevelEnabled:true,bevelSegments:3,steps:1,
    bevelSize:.22,bevelThickness:.18,curveSegments:10
  });
  geo.rotateX(-Math.PI/2);
  const o = mesh(geo,mat);
  o.position.y = y;
  return o;
}

slab(79,59,6,2.2,-3.0,M.soil);
slab(79.1,59.1,6,.45,-.9,M.cream);
slab(78.6,58.6,5.9,.55,-.45,M.grass);

function pavingTexture() {
  const c = document.createElement('canvas');
  c.width=c.height=256;
  const ctx = c.getContext('2d');
  ctx.fillStyle='#e9d8b6';
  ctx.fillRect(0,0,256,256);
  for(let row=0;row<8;row++) {
    for(let col=-1;col<5;col++) {
      const x=col*64+(row%2)*32;
      ctx.fillStyle=['#eddfc2','#eadabb','#f1e3c8','#e4d4b4'][Math.floor(rand()*4)];
      ctx.fillRect(x+1,row*32+1,62,30);
    }
  }
  for(let i=0;i<1800;i++) {
    ctx.fillStyle=rand()>.5?'#ffffff19':'#786b5010';
    ctx.fillRect(rand()*256,rand()*256,1.5,1.5);
  }
  const t=new THREE.CanvasTexture(c);
  t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.repeat.set(.34,.34);
  return t;
}
const pathMat = material('#ffffff',{map:pavingTexture(),roughness:.95});
function pathRect(x,z,w,d) {
  const geo = new THREE.PlaneGeometry(w,d);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*w,uv.getY(i)*d);
  const o = mesh(geo,pathMat);
  o.rotation.x=-Math.PI/2;
  o.position.set(x,.19,z);
  o.castShadow=false;
  return o;
}
function pavedCircle(x,z,r) {
  const geo=new THREE.CircleGeometry(r,80);
  const p=geo.attributes.position,uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,p.getX(i),p.getY(i));
  const o=mesh(geo,pathMat);
  o.rotation.x=-Math.PI/2;
  o.position.set(x,.205,z);
  o.castShadow=false;
}
pathRect(-3,8,5.8,40);
pathRect(0,2,67,4.3);
pathRect(0,21,65,4);
pathRect(-6,-21,53,3.5);
pathRect(-21,-6,4.5,28);
pathRect(30,10,3.5,23);
pavedCircle(-3,0,6.7);
pavedCircle(-21,13,8.4);
pathRect(-21,-9,17,8);
pathRect(8,16,12,5);
torus(root,6.4,.07,-3,.24,0,M.cream,true);

function labelTexture(title,subtitle,bg='#28575c',fg='#fff0cc') {
  const c=document.createElement('canvas');
  c.width=1024;c.height=256;
  const ctx=c.getContext('2d');
  ctx.fillStyle=bg;ctx.fillRect(0,0,1024,256);
  ctx.strokeStyle=fg;ctx.lineWidth=3;ctx.globalAlpha=.65;
  ctx.strokeRect(15,15,994,226);ctx.globalAlpha=1;
  ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 72px Georgia, serif';ctx.fillText(title,512,109,940);
  ctx.font='500 25px system-ui, sans-serif';ctx.fillText(subtitle,512,192,930);
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
function sign(parent,title,subtitle,w,h,x,y,z,bg,fg) {
  box(parent,w+.15,h+.15,.16,x,y,z-.05,M.gold);
  const m=new THREE.MeshBasicMaterial({
    map:labelTexture(title,subtitle,bg,fg),
    side:THREE.DoubleSide
  });
  const p=mesh(new THREE.PlaneGeometry(w,h),m,parent);
  p.position.set(x,y,z+.05);
  p.castShadow=false;
  return p;
}

const glowSprites=[];
const glowCanvas=document.createElement('canvas');
glowCanvas.width=glowCanvas.height=64;
{
  const c=glowCanvas.getContext('2d');
  const g=c.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(255,242,199,.9)');
  g.addColorStop(.16,'rgba(255,219,147,.42)');
  g.addColorStop(.45,'rgba(255,197,112,.10)');
  g.addColorStop(1,'rgba(255,180,90,0)');
  c.fillStyle=g;c.fillRect(0,0,64,64);
}
const glowTex=new THREE.CanvasTexture(glowCanvas);
function glow(parent,x,y,z,size=2,color='#ffdb9e') {
  const mat=new THREE.SpriteMaterial({
    map:glowTex,color,transparent:true,blending:THREE.AdditiveBlending,
    depthWrite:false,toneMapped:false
  });
  const s=new THREE.Sprite(mat);
  s.position.set(x,y,z);
  s.scale.set(size,size,1);
  s.visible=false;
  parent.add(s);
  glowSprites.push(s);
  return s;
}
// 2026-12-31 融合: 原版在这里加 PointLight; 小镇里灯数一涨全部材质的逐像素光照都变贵 → 不建灯,
//   夜里靠「自发光灯泡 + 加色光晕精灵」出效果 (跟小镇自己的夜景一个路子)。
function nightLight(parent,color,intensity,distance,x,y,z) { return null; }

// 観覧車：輪の回転を、吊り下げキャビンの逆回転で相殺する。
const wheelSite=group(root,-21,0,-9); park.obstacles.push({x:-21,z:-9,r:11.5});
cylinder(wheelSite,11.3,.35,0,.4,0,M.cream);
box(wheelSite,3.4,.32,1.8,0,.5,9.7,M.teal);
box(wheelSite,12,.45,6,0,.7,0,M.teal);
for(const z of [-2.5,2.5]) {
  for(const x of [-6,6]) {
    box(wheelSite,1.8,.5,1.8,x,.55,z,M.cream);
    beam(wheelSite,V(x,.8,z),V(0,17.6,z*.27),.34,M.coral);
  }
  beam(wheelSite,V(-4.4,5,z*.8),V(4.4,5,z*.8),.17,M.cream);
}
beam(wheelSite,V(0,17.6,-3),V(0,17.6,3),.46,M.gold);
const wheel=group(wheelSite,0,17.6,0);
const wheelRadius=11.8;
for(const z of [-.72,.72]) {
  torus(wheel,wheelRadius,.20,0,0,z,M.teal);
  torus(wheel,wheelRadius-.55,.075,0,0,z,M.cream);
}
const rimBulbs=[];
for(let i=0;i<96;i++) {
  const a=TAU*i/96;
  rimBulbs.push(V(wheelRadius*Math.cos(a),wheelRadius*Math.sin(a),.96));
}
dots(wheel,rimBulbs,bulbMat,.11);

const gondolas=[];
const cabinColors=[M.coral,M.yellow,M.blue,M.pink];
for(let i=0;i<12;i++) {
  const a=i*TAU/12,x=wheelRadius*Math.cos(a),y=wheelRadius*Math.sin(a);
  for(const z of [-.72,.72]) {
    beam(wheel,V(0,0,z),V(x,y,z),.072,M.cream);
    const b=a+TAU/12;
    beam(wheel,V(x*.53,y*.53,z),V(wheelRadius*Math.cos(b),wheelRadius*Math.sin(b),z),.033,M.gold);
  }
  beam(wheel,V(x,y,-.85),V(x,y,.85),.12,M.gold);
  const cabin=group(wheel,x,y,0);
  gondolas.push(cabin);
  beam(cabin,V(0,0,0),V(0,-.65,0),.065,M.dark);
  const col=cabinColors[i%4];
  cylinder(cabin,1.03,.19,0,-.64,0,col);
  cone(cabin,1.05,.35,0,-.43,0,col);
  cylinder(cabin,.89,.72,0,-1.94,0,col);
  cylinder(cabin,.94,.13,0,-2.34,0,M.gold);
  for(const px of [-.62,.62]) {
    for(const pz of [-.48,.48]) {
      beam(cabin,V(px,-.72,pz),V(px,-1.76,pz),.045,M.cream);
    }
  }
  box(cabin,1.25,.82,1.01,0,-1.21,0,M.glass);
  box(cabin,1.25,.16,.6,0,-1.6,0,M.cream);
  sphere(cabin,-.32,-1.27,0,.19,M.wood);
  sphere(cabin,.32,-1.27,0,.19,M.cream);
  dots(cabin,[V(-.7,-.67,.65),V(.7,-.67,.65)],bulbMat,.075);
}
sphere(wheel,0,0,1.0,.76,M.gold,V(1,1,.4));
sphere(wheel,0,0,1.28,.39,M.coral,V(1,1,.35));
torus(wheelSite,1.0,.07,0,17.6,1.45,bulbMat);
nightLight(wheelSite,'#ffb774',120,29,0,12,3);
glow(wheelSite,0,17.6,1.7,3.3);
for(let i=0;i<3;i++) {
  box(wheelSite,8,.22,1.1,0,.25+i*.22,4.4-i*.9,M.cream);
}
sign(wheelSite,'SKY WHEEL','12 CABINS · A LITTLE CLOSER TO THE SKY',7.5,1.7,0,3.2,3.6);
for(const x of [-3.3,3.3]) cylinder(wheelSite,.09,2.3,x,1.6,3.55,M.gold);

// 閉じた線路。縦ループの入口と出口は奥行きをずらして接続する。
class VerticalLoop extends THREE.Curve {
  constructor() {
    super();
    this.arcLengthDivisions=800;
  }
  getPoint(t,target=new THREE.Vector3()) {
    const a=TAU*t;
    return target.set(17+9*Math.sin(a),4+9*(1-Math.cos(a)),5-4*t);
  }
  getTangent(t,target=new THREE.Vector3()) {
    const a=TAU*t;
    return target.set(18*Math.PI*Math.cos(a),18*Math.PI*Math.sin(a),-4).normalize();
  }
}
const coasterCurve=new THREE.CurvePath();
const loopCurve=new VerticalLoop();
coasterCurve.add(loopCurve);
const slope=4/(18*Math.PI);
function bezier(a,b,c,d) {
  coasterCurve.add(new THREE.CubicBezierCurve3(V(...a),V(...b),V(...c),V(...d)));
}
bezier([17,4,1],[24,4,1-7*slope],[33,5,-1],[33,7,-9]);
bezier([33,7,-9],[33,9,-17],[29,12,-21],[19,12,-21]);
bezier([19,12,-21],[9,12,-21],[3,9,-20],[3,5,-10]);
bezier([3,5,-10],[3,1,0],[-1,4,13],[5,4,13]);
bezier([5,4,13],[11,4,13],[10,4,5+7*slope],[17,4,5]);
coasterCurve.autoClose=true;
coasterCurve.arcLengthDivisions=6000;
coasterCurve.updateArcLengths();
const trackLength=coasterCurve.getLength();

// 平行移動フレームを使うので、ループ頂上で車両が正しく上下逆さになる。
const N=1800;
const trackPoints=[],tangents=[],ups=[],rights=[],frameQuaternions=[];
let transported=V(0,1,0);
const transportQ=new THREE.Quaternion();
for(let i=0;i<=N;i++) {
  const u=i/N;
  trackPoints.push(coasterCurve.getPointAt(u));
  const tangent=coasterCurve.getTangentAt(u).normalize();
  tangents.push(tangent);
  if(i>0) {
    transportQ.setFromUnitVectors(tangents[i-1],tangent);
    transported.applyQuaternion(transportQ);
  }
  transported.addScaledVector(tangent,-transported.dot(tangent)).normalize();
  ups.push(transported.clone());
}
const seamAngle=Math.atan2(
  tangents[0].dot(ups[N].clone().cross(ups[0])),
  THREE.MathUtils.clamp(ups[N].dot(ups[0]),-1,1)
);
const basis=new THREE.Matrix4();
for(let i=0;i<=N;i++) {
  ups[i].applyAxisAngle(tangents[i],seamAngle*i/N);
  rights.push(ups[i].clone().cross(tangents[i]).normalize());
  ups[i].copy(tangents[i]).cross(rights[i]).normalize();
  basis.makeBasis(rights[i],ups[i],tangents[i]);
  frameQuaternions.push(new THREE.Quaternion().setFromRotationMatrix(basis));
}

function railTube(side,vertical,radius,mat) {
  const radial=8,positions=[],normals=[],indices=[];
  for(let i=0;i<=N;i++) {
    const center=trackPoints[i].clone()
      .addScaledVector(rights[i],side)
      .addScaledVector(ups[i],vertical);
    for(let j=0;j<radial;j++) {
      const a=TAU*j/radial;
      const normal=rights[i].clone()
        .multiplyScalar(Math.cos(a))
        .addScaledVector(ups[i],Math.sin(a));
      const p=center.clone().addScaledVector(normal,radius);
      positions.push(p.x,p.y,p.z);
      normals.push(normal.x,normal.y,normal.z);
      if(i<N) {
        const a0=i*radial+j;
        const b0=i*radial+(j+1)%radial;
        const c0=b0+radial;
        const d0=a0+radial;
        indices.push(a0,b0,d0,b0,c0,d0);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return mesh(geo,mat);
}
railTube(-.68,0,.13,M.coral);
railTube(.68,0,.13,M.coral);
railTube(0,-.43,.21,M.teal);

const sleeperTransforms=[];
const sleeperCount=Math.ceil(trackLength/1.35);
for(let j=0;j<sleeperCount;j++) {
  const i=Math.floor(j/sleeperCount*N);
  sleeperTransforms.push({
    p:trackPoints[i].clone().addScaledVector(ups[i],-.15),
    q:frameQuaternions[i],
    s:V(1.8,.15,.26)
  });
}
instance(unitBox,M.cream,sleeperTransforms);

const loopFraction=loopCurve.getLength()/trackLength;
for(let u=loopFraction+.015;u<.995;u+=5.7/trackLength) {
  const i=Math.floor(u*N);
  const p=trackPoints[i].clone().addScaledVector(ups[i],-.6);
  const foot=V(p.x,.4,p.z);
  box(root,1,.35,1,p.x,.36,p.z,M.cream);
  beam(root,foot,p,.17,M.metal);
  const cross=rights[i].clone().multiplyScalar(.8);
  beam(root,p.clone().sub(cross),p.clone().add(cross),.14,M.metal);
  if(p.y>6) {
    const f=V(p.x+1.3,.5,p.z+.9);
    box(root,.8,.3,.8,f.x,.35,f.z,M.cream);
    beam(root,f,p.clone().add(V(0,-1,0)),.115,M.metal);
  }
}
for(const [x,z] of [[26,4],[8,2]]) {
  const top=V(x,12.6,z);
  for(const dz of [-1.8,1.8]) {
    const foot=V(x+(x>17?1:-1),.45,z+dz);
    beam(root,foot,top,.2,M.teal);
    box(root,1.1,.35,1.1,foot.x,.35,foot.z,M.cream);
  }
}
const loopDots=[];
for(let i=0;i<76;i++) {
  const idx=Math.round(i/76*loopFraction*N);
  loopDots.push(trackPoints[idx].clone().addScaledVector(rights[idx],.92));
}
dots(root,loopDots,aquaBulb,.095);
nightLight(root,'#ff8873',125,26,18,8,6);

// 高架駅と待機列。
box(root,8.2,.35,3.1,5,3.4,15.6,M.cream);
for(const x of [1.3,8.7]) {
  for(const z of [14.4,16.8]) {
    cylinder(root,.13,3.15,x,1.7,z,M.teal);
    cylinder(root,.10,3.1,x,5.1,z,M.gold);
  }
}
box(root,8.8,.25,3.9,5,6.6,15.6,M.teal);
for(let i=0;i<11;i++) {
  box(root,2.4,(i+1)*.29,.52,.9,(i+1)*.145+.2,22-i*.52,M.cream);
}
for(const z of [14.3,17]) {
  beam(root,V(1.2,4.6,z),V(8.8,4.6,z),.05,M.gold);
}
sign(root,'COMET RUN','ONE LOOP · INFINITE ADVENTURE',6.6,1.5,5,5.3,17.6,'#e77b68','#fff3da');

function passenger(parent,x,y,z,shirt,skin=M.cream) {
  const p=group(parent,x,y,z);
  cylinder(p,.22,.44,0,.21,0,shirt);
  sphere(p,0,.63,0,.215,skin);
  sphere(p,0,.73,-.035,.205,M.dark,V(1,.6,1));
  return p;
}
function makeCar(index) {
  const car=group();
  box(car,1.72,.42,2.65,0,.52,0,M.yellow);
  box(car,1.8,.15,2.73,0,.34,0,M.dark);
  box(car,1.8,.2,.35,0,.65,1.23,M.cream);
  for(const x of [-.79,.79]) {
    box(car,.16,.6,2.5,x,.9,0,index%2?M.coral:M.yellow);
    for(const z of [-.86,.86]) {
      const w=cylinder(car,.29,.15,x,.16,z,M.black);
      w.rotation.z=Math.PI/2;
      const hub=cylinder(car,.14,.17,x,.16,z,M.gold);
      hub.rotation.z=Math.PI/2;
    }
  }
  for(const z of [-.65,.45]) {
    box(car,1.37,.59,.2,0,1.05,z-.38,M.coral);
    box(car,1.35,.14,.7,0,.8,z,M.coral);
    passenger(car,-.36,.85,z,M.blue,M.wood);
    passenger(car,.36,.85,z,M.pink,M.cream);
    beam(car,V(-.68,1.16,z+.3),V(.68,1.16,z+.3),.045,M.dark);
  }
  if(index===0) {
    box(car,1.4,.24,.18,0,.97,1.33,M.teal);
    dots(car,[V(-.51,.71,1.42),V(.51,.71,1.42)],bulbMat,.12);
  }
  return car;
}
const cars=[makeCar(0),makeCar(1),makeCar(2)];
const coasterCar=cars[0];
const initialCoasterProgress=.082;
let coasterProgress=initialCoasterProgress;

function placeCar(car,u) {
  u=((u%1)+1)%1;
  const f=u*N,i=Math.floor(f),alpha=f-i;
  car.position.copy(coasterCurve.getPointAt(u));
  car.quaternion.copy(frameQuaternions[i])
    .slerp(frameQuaternions[Math.min(i+1,N)],alpha);
}

// メリーゴーランド。
const carouselSite=group(root,-21,0,13); park.obstacles.push({x:-21,z:13,r:7.95});
cylinder(carouselSite,7.35,.36,0,.4,0,M.cream);
cylinder(carouselSite,6.95,.35,0,.74,0,M.coral);
torus(carouselSite,7.02,.12,0,.92,0,M.gold,true);
const carousel=group(carouselSite,0,.96,0);
cylinder(carousel,6.65,.26,0,.14,0,M.wood);
torus(carousel,6.53,.09,0,.31,0,M.cream,true);
cylinder(carousel,1.65,5.95,0,3.2,0,M.teal);
cylinder(carousel,1.83,.23,0,.48,0,M.gold);
cylinder(carousel,1.83,.23,0,6.05,0,M.gold);
for(let i=0;i<8;i++) {
  const a=i*TAU/8;
  const panel=box(carousel,1.03,3.8,.09,Math.sin(a)*1.57,3.25,Math.cos(a)*1.57,M.blue);
  panel.rotation.y=a;
  const trim=box(carousel,1.16,4.05,.055,Math.sin(a)*1.54,3.25,Math.cos(a)*1.54,M.gold);
  trim.rotation.y=a;
}
const roofSegments=32;
for(let i=0;i<roofSegments;i++) {
  const a=i*TAU/roofSegments,b=(i+1)*TAU/roofSegments;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([
    0,9.3,0,
    7.35*Math.cos(a),6.65,7.35*Math.sin(a),
    7.35*Math.cos(b),6.65,7.35*Math.sin(b)
  ],3));
  geo.computeVertexNormals();
  const roof=mesh(geo,i%2?M.cream:M.coral,carousel);
  roof.material.side=THREE.DoubleSide;
  sphere(
    carousel,
    7.05*Math.cos((a+b)/2),6.59,7.05*Math.sin((a+b)/2),
    .52,i%2?M.cream:M.coral,V(1,.65,1)
  );
}
torus(carousel,7.15,.14,0,6.62,0,M.gold,true);
cone(carousel,.43,1,0,9.66,0,M.gold);
sphere(carousel,0,10.25,0,.22,bulbMat);

const carouselBulbs=[];
for(let i=0;i<64;i++) {
  const a=i*TAU/64;
  carouselBulbs.push(V(7.25*Math.cos(a),6.49,7.25*Math.sin(a)));
  if(i%2===0) carouselBulbs.push(V(6.7*Math.cos(a),.22,6.7*Math.sin(a)));
}
dots(carousel,carouselBulbs,bulbMat,.095);

const horses=[];
function horse(parent,col) {
  const h=group(parent);
  sphere(h,0,0,0,.7,M.cream,V(.58,.72,1.28));
  sphere(h,0,.65,.6,.48,M.cream,V(.62,1.2,.65));
  sphere(h,0,1.08,.87,.37,M.cream,V(.7,.8,1.25));
  sphere(h,0,1.02,1.14,.23,M.cream,V(.95,.7,1.15));
  for(const x of [-.14,.14]) cone(h,.09,.28,x,1.46,.77,M.cream);
  for(const x of [-.29,.29]) {
    for(const z of [-.52,.5]) {
      beam(h,V(x,-.2,z),V(x,-.7,z+.14),.095,M.cream);
      beam(h,V(x,-.7,z+.14),V(x,-1.1,z-.05),.075,M.cream);
      sphere(h,x,-1.1,z-.05,.125,M.gold,V(1,.7,1.3));
    }
  }
  sphere(h,0,.43,-.04,.49,col,V(.87,.27,1.1));
  box(h,.8,.12,.65,0,.51,-.08,col);
  for(const x of [-.245,.245]) sphere(h,x,1.16,.96,.047,M.dark);
  for(let j=0;j<6;j++) {
    sphere(h,0,.45+j*.14,.34+j*.06,.16,M.gold,V(.7,1,1));
  }
  const tailCurve=new THREE.QuadraticBezierCurve3(
    V(0,.1,-.75),V(0,.1,-1.35),V(0,-.7,-1.2)
  );
  mesh(new THREE.TubeGeometry(tailCurve,10,.115,6,false),M.gold,h);
  return h;
}
for(let i=0;i<8;i++) {
  const a=i*TAU/8;
  const ride=group(carousel,4.85*Math.cos(a),0,4.85*Math.sin(a));
  ride.rotation.y=-a;
  cylinder(ride,.065,6.35,0,3.35,0,M.gold);
  const h=horse(ride,cabinColors[i%4]);
  h.position.y=2.35;
  horses.push({object:h,phase:a});
}
nightLight(carouselSite,'#ffd38b',105,21,0,4.3,0);
glow(carouselSite,0,8.4,0,4.5);
sign(carouselSite,'CAROUSEL','ROUND & ROUND, BACK TO CHILDHOOD',6.1,1.4,0,2.15,7.65,'#edaa9c','#473f3b');
for(const x of [-2.7,2.7]) cylinder(carouselSite,.08,1.6,x,1.0,7.6,M.gold);

// 噴水。
const fountain=group(root,-3,0,0); park.obstacles.push({x:-3,z:0,r:3.62});
cylinder(fountain,3.4,.3,0,.36,0,M.cream);
cylinder(fountain,3.1,.4,0,.65,0,M.teal);
cylinder(fountain,2.84,.09,0,.86,0,M.water);
torus(fountain,3.05,.18,0,.9,0,M.cream,true);
cylinder(fountain,.54,1.6,0,1.25,0,M.cream);
cylinder(fountain,1.25,.23,0,2.05,0,M.teal);
torus(fountain,1.23,.13,0,2.2,0,M.gold,true);
cylinder(fountain,1.12,.05,0,2.2,0,M.water);
sphere(fountain,0,2.5,0,.28,M.gold);

const streamMat=material('#a6eced',{
  transparent:true,opacity:.65,roughness:.1,
  emissive:'#57bed5',emissiveIntensity:.25
});
const waterArcs=[];
for(let i=0;i<8;i++) {
  const a=i*TAU/8;
  const arc=new THREE.QuadraticBezierCurve3(
    V(0,2.52,0),
    V(1.2*Math.cos(a),4.2,1.2*Math.sin(a)),
    V(2.35*Math.cos(a),.91,2.35*Math.sin(a))
  );
  waterArcs.push(arc);
  const stream=mesh(new THREE.TubeGeometry(arc,28,.027,5,false),streamMat,fountain);
  stream.castShadow=false;
}
const droplets=new THREE.InstancedMesh(unitSphere,aquaBulb,40);
droplets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
fountain.add(droplets);
dots(
  fountain,
  Array.from({length:16},(_,i)=>V(2.87*Math.cos(i*TAU/16),.96,2.87*Math.sin(i*TAU/16))),
  aquaBulb,.075
);
nightLight(fountain,'#6ddfff',55,15,0,1.5,0);

// 園内の建物。
function kiosk(x,z,w,d,color,title,sub) {
  { const rr=Math.hypot(w/4,d/2)+.25; park.obstacles.push({x:x-w/4,z,r:rr},{x:x+w/4,z,r:rr}); park.kiosks.push({x,z,w,d,title}); }
  const k=group(root,x,.2,z),h=3.7;
  box(k,w,.35,d+.25,0,.2,0,M.cream);
  box(k,w,h,d,0,h/2+.3,0,color);
  for(const px of [-w/2+.16,w/2-.16]) {
    box(k,.22,h,.2,px,h/2+.3,d/2+.06,M.cream);
  }
  box(k,w*.68,1.4,.11,0,2.1,d/2+.08,M.window);
  box(k,w*.75,.14,.45,0,1.36,d/2+.2,M.cream);
  for(const px of [-w*.34,0,w*.34]) {
    box(k,.10,1.53,.12,px,2.1,d/2+.15,M.cream);
  }
  const roofAngle=Math.atan2(1.15,d/2+.4);
  const roofLen=Math.hypot(d/2+.4,1.15);
  for(const side of [-1,1]) {
    const roof=box(k,w+.7,.19,roofLen,0,h+.88,side*(d/2+.4)/2,M.teal);
    roof.rotation.x=side*roofAngle;
  }
  box(k,w+.8,.15,.22,0,h+1.5,0,M.gold);
  for(let i=0;i<10;i++) {
    const stripe=box(
      k,(w+.4)/10,.12,1.5,
      -(w+.4)/2+(i+.5)*(w+.4)/10,3.05,d/2+.63,
      i%2?M.cream:color
    );
    stripe.rotation.x=.16;
    box(k,(w+.4)/10,.32,.1,stripe.position.x,2.79,d/2+1.35,i%2?M.cream:color);
  }
  sign(k,title,sub,w*.88,.93,0,3.8,d/2+.18);
  dots(
    k,
    Array.from({length:12},(_,i)=>V(-w/2+(i+.5)*w/12,2.78,d/2+1.43)),
    bulbMat,.06
  );
  return k;
}
kiosk(-8,-22,6.3,4.2,M.coral,'PETIT CAFÉ','COFFEE · CROISSANTS');
kiosk(25,21.3,6.7,4.5,M.pink,'SWEET CLOUD','ICE CREAM & LITTLE JOYS');
kiosk(-31,4,4.3,3.8,M.yellow,'POP!','FRESH POPCORN');
kiosk(-10,25,3.3,3.1,M.blue,'TICKETS','YOUR DAY STARTS HERE');
kiosk(7,25,3.3,3.1,M.coral,'WELCOME','MAKE A LITTLE MEMORY');
const ice=group(root,25,5.6,21.2);
const iceCone=cone(ice,.55,1.4,0,0,0,M.yellow);
iceCone.rotation.z=Math.PI;
sphere(ice,0,.94,0,.78,M.pink);
sphere(ice,.22,1.5,0,.55,M.cream);
sphere(ice,.25,2.08,0,.13,M.coral);

// 入口。
const entrance=group(root,-3,0,27.1); park.egress={x:-3,z:27.1};
park.obstacles.push({x:-8,z:27.1,r:.8},{x:2,z:27.1,r:.8});
for(const x of [-5,5]) {
  cylinder(entrance,.34,2.7,x,1.55,0,M.teal);
  cylinder(entrance,.55,.35,x,.4,0,M.cream);
  sphere(entrance,x,2.88,0,.4,M.gold);
}
const arch=mesh(new THREE.TorusGeometry(5,.24,8,64,Math.PI),M.teal,entrance);
arch.position.y=2.7;
const archDots=[];
for(let i=0;i<=28;i++) {
  const a=i*Math.PI/28;
  archDots.push(V(5*Math.cos(a),2.7+5*Math.sin(a),.27));
}
dots(entrance,archDots,bulbMat,.095);
sign(entrance,'LUMIÈRE','A LITTLE WORLD OF WONDER',8.6,1.65,0,5,0,'#255f66','#fff0c9');
for(const x of [-5,5]) {
  cylinder(entrance,.045,2.7,x,4.45,0,M.gold);
  const f=mesh(new THREE.PlaneGeometry(1.2,.65),x<0?M.coral:M.yellow,entrance);
  f.position.set(x+.6,5.4,0);
  f.material.side=THREE.DoubleSide;
}

// 柵。
const fencePosts=[],fenceRails=[],fenceCaps=[];
function fenceLine(a,b) {
  const length=a.distanceTo(b);
  { const m=Math.ceil(length/1.0); for(let i=0;i<=m;i++){ const p=a.clone().lerp(b,i/m); park.obstacles.push({x:p.x,z:p.z,r:.75}); } }
  const n=Math.ceil(length/3.1);
  const dir=b.clone().sub(a).normalize();
  for(let i=0;i<=n;i++) {
    const p=a.clone().lerp(b,i/n);
    fencePosts.push({p:V(p.x,.96,p.z),s:V(.17,1.55,.17)});
    fenceCaps.push({p:V(p.x,1.8,p.z),s:V(.16,.16,.16)});
  }
  const q=new THREE.Quaternion().setFromUnitVectors(V(1,0,0),dir);
  for(const y of [.65,1.36]) {
    fenceRails.push({
      p:a.clone().add(b).multiplyScalar(.5).setY(y),
      q,s:V(length,.11,.12)
    });
  }
}
fenceLine(V(-35,0,-27),V(35,0,-27));
fenceLine(V(-37,0,-24),V(-37,0,24));
fenceLine(V(37,0,-24),V(37,0,24));
fenceLine(V(-34,0,27.5),V(-9,0,27.5));
fenceLine(V(3,0,27.5),V(34,0,27.5));
instance(unitBox,M.cream,fencePosts);
instance(unitBox,M.cream,fenceRails);
instance(unitSphere,M.gold,fenceCaps);

// 木、花壇、ベンチ。
function tree(x,z,s=1,pine=false) {
  park.obstacles.push({x,z,r:.9*s}); park.trees.push({x,z,s,pine});
  const t=group(root,x,.15,z);
  t.scale.setScalar(s);
  cylinder(t,.23,2.8,0,1.4,0,M.wood);
  if(pine) {
    cone(t,1.8,3.1,0,3.0,0,M.leafDark);
    cone(t,1.45,2.8,0,4.2,0,M.leaf);
    cone(t,1.05,2.5,0,5.3,0,M.leafLight);
  } else {
    sphere(t,0,3.6,0,1.75,M.leaf,V(1,1.3,1));
    sphere(t,-.85,3.1,.3,1.15,M.leafDark,V(1,1.1,1));
    sphere(t,.8,3.8,.3,1.2,M.leafLight,V(1,1.15,1));
  }
  cylinder(t,1.25,.17,0,.14,0,M.grassDark);
}
[
  [-34,-21,1.1,1],[-34,-13,.85,0],[-34,-5,1,0],[-34,13,.95,1],
  [-32,22,1,0],[-26,-24,1,1],[-16,-25,.8,0],[-1,-25,.9,1],
  [8,-25,.9,1],[32,-23,1.1,0],[35,-14,.8,1],[35,-3,.95,0],
  [35,7,.9,1],[35,18,1,0],[32,25,.8,1],[-12,17,.74,0],
  [-11,-14,.75,1],[-29,-18,.7,0],[19,25,.68,0],[-17,24,.6,0]
].forEach(([x,z,s,p])=>tree(x,z,s,!!p));

function flowerbed(x,z,w=3,d=1.6) {
  park.obstacles.push({x,z,r:(w+d)/4+.2});
  box(root,w+.22,.3,d+.22,x,.3,z,M.cream);
  box(root,w,.22,d,x,.43,z,M.grassDark);
  const stems=[],blooms=[[],[],[]];
  for(let i=0;i<Math.ceil(w*d*6);i++) {
    const px=x+(rand()-.5)*(w-.15);
    const pz=z+(rand()-.5)*(d-.15);
    const h=.2+rand()*.3;
    stems.push({p:V(px,.5+h/2,pz),s:V(.026,h,.026)});
    blooms[i%3].push({p:V(px,.5+h,pz),s:V(.12,.075,.12)});
  }
  instance(unitCylinder,M.leaf,stems);
  [M.coral,M.yellow,M.cream].forEach((m,i)=>{
    instance(unitSphere,m,blooms[i],root,false);
  });
}
flowerbed(-10,6,2.2,3.3);
flowerbed(-10,21,4.4,1.4);
flowerbed(17,20,3,1.7);
flowerbed(-16,-20,4,1.5);
flowerbed(27,6,2.3,2.5);
flowerbed(1,-16,2.5,1.5);

function bench(x,z,angle=0) {
  park.obstacles.push({x,z,r:1.1});
  const b=group(root,x,.2,z);
  b.rotation.y=angle;
  for(const px of [-.95,.95]) {
    box(b,.14,.75,.75,px,.4,0,M.dark);
    box(b,.14,1.3,.14,px,.75,-.32,M.dark);
  }
  for(let j=0;j<3;j++) box(b,2.5,.12,.21,0,.8,-.26+j*.25,M.wood);
  for(let j=0;j<2;j++) box(b,2.5,.22,.11,0,1.12+j*.29,-.36,M.wood);
}
bench(-8,1,-Math.PI/2);
bench(2,-4,Math.PI/2);
bench(-13,20,Math.PI);
bench(18,18,Math.PI);
bench(-26,-3,0);
bench(29,16,-Math.PI/2);

for(const [x,z] of [[-8,3],[0,18],[19,18],[-28,0]]) {
  cylinder(root,.38,.95,x,.72,z,M.teal);
  cylinder(root,.43,.12,x,1.24,z,M.gold);
  box(root,.4,.12,.12,x,1.22,z+.38,M.dark);
}

function lamp(x,z,lit=false) {
  park.obstacles.push({x,z,r:.45}); park.lamps.push({x,z});
  const l=group(root,x,.2,z);
  cylinder(l,.27,.23,0,.12,0,M.gold);
  cylinder(l,.105,4.6,0,2.4,0,M.dark);
  cylinder(l,.2,.13,0,4.6,0,M.gold);
  sphere(l,0,4.96,0,.36,bulbMat,V(.86,1.2,.86));
  cone(l,.49,.35,0,5.42,0,M.teal);
  sphere(l,0,5.63,0,.08,M.gold);
  glow(l,0,5.0,0,3);
  if(lit) nightLight(l,'#ffce8d',70,17,0,4.9,0);
}
[
  [-7,12,true],[1,23,true],[-29,18,false],[-29,-1,false],
  [-5,-16,true],[15,19,true],[31,4,false],[27,-24,false],[-30,-23,false]
].forEach(([x,z,l])=>lamp(x,z,l));

function festoon(x1,x2,z) {
  park.obstacles.push({x:x1,z,r:.4},{x:x2,z,r:.4});
  for(const x of [x1,x2]) {
    cylinder(root,.07,6.2,x,3.3,z,M.teal);
    sphere(root,x,6.47,z,.14,M.gold);
  }
  const curve=new THREE.QuadraticBezierCurve3(
    V(x1,6.25,z),V((x1+x2)/2,3.8,z),V(x2,6.25,z)
  );
  mesh(new THREE.TubeGeometry(curve,50,.025,5,false),M.dark);
  const ps=[];
  for(let i=0;i<=16;i++) {
    const p=curve.getPoint(i/16);
    beam(root,p,p.clone().add(V(0,-.18,0)),.018,M.dark);
    ps.push(p.clone().add(V(0,-.23,0)));
  }
  dots(root,ps,bulbMat,.12);
}
festoon(-30,-12,20);
festoon(12,31,18.3);

// 風船のワゴン。
const cart=group(root,13,.2,23); park.obstacles.push({x:13,z:23,r:1.7});
box(cart,2.2,1.15,1.25,0,1.0,0,M.coral);
box(cart,2.4,.14,1.45,0,1.62,0,M.cream);
for(const x of [-.9,.9]) {
  const w=cylinder(cart,.4,.13,x,.45,0,M.dark);
  w.rotation.z=Math.PI/2;
  const hub=cylinder(cart,.2,.16,x,.45,0,M.gold);
  hub.rotation.z=Math.PI/2;
}
for(let i=0;i<7;i++) {
  const x=(rand()-.5)*2,z=(rand()-.5)*1.2,y=3.8+rand()*1.5;
  beam(cart,V(0,1.7,0),V(x,y,z),.012,M.cream);
  sphere(cart,x,y,z,.48,cabinColors[i%4],V(1,1.25,1));
}

// 来園者。
const skinMats=[M.cream,material('#d7a077'),material('#986a52')];
const shirtMats=[M.coral,M.teal,M.blue,M.yellow,M.pink,M.white];
function visitor(x,z,index) {
  const p=group(root,x,.22,z);
  const s=.7+rand()*.17;
  p.scale.setScalar(s);
  for(const px of [-.17,.17]) {
    cylinder(p,.105,.57,px,.34,0,M.dark);
    box(p,.23,.13,.34,px,.12,.07,M.dark);
  }
  const body=mesh(
    new THREE.CylinderGeometry(.27,.32,.61,8),
    shirtMats[index%shirtMats.length],p
  );
  body.position.y=.86;
  sphere(p,0,1.42,0,.27,skinMats[index%3]);
  sphere(p,0,1.54,-.04,.26,index%3?M.dark:M.wood,V(1,.6,1));
  for(const px of [-.36,.36]) {
    beam(p,V(px,1.08,0),V(px,.62,.08),.085,skinMats[index%3]);
  }
  if(index%5===0) {
    cylinder(p,.34,.09,0,1.61,0,M.yellow);
    sphere(p,0,1.68,0,.25,M.yellow,V(1,.55,1));
  }
  return p;
}
[
  [-4,24],[-1,20],[-6,9],[-9,-1],[-7,-5],[-24,4],[-27,6],
  [-15,20],[-17,21],[19,23],[21,18],[28,17],[-13,-20],[-11,-19],
  [8,18],[11,19],[1,15],[-4,-13]
].forEach(([x,z],i)=>{
  const p=visitor(x,z,i);
  p.rotation.y=rand()*TAU;
});
const walkCurve=new THREE.CatmullRomCurve3([
  V(-4.4,.22,10),V(-4.4,.22,19),V(-3,.22,23),
  V(-1.5,.22,20),V(-1.5,.22,11),V(-3,.22,8)
],true,'centripetal');
const walkers=Array.from({length:5},(_,i)=>({
  object:visitor(0,0,i+20),offset:i/5
}));

// フレーム間隔を切り詰めて積算せず、実際の経過時間から姿勢を直接求める。
// 低フレームレートでも観覧車は約45秒で一周し、速度が落ちない。
const WHEEL_ANGULAR_SPEED=.14;
const CAROUSEL_ANGULAR_SPEED=.23;
const COASTER_SPEED=6.7;
const walkDirection=V();
function updateAnimation(elapsed) {
  const wheelAngle=(elapsed*WHEEL_ANGULAR_SPEED)%TAU;
  wheel.rotation.set(0,0,wheelAngle);
  for(const cabin of gondolas) {
    cabin.rotation.set(0,0,-wheelAngle);
  }

  coasterProgress=(initialCoasterProgress+elapsed*COASTER_SPEED/trackLength)%1;
  cars.forEach((car,i)=>{
    placeCar(car,coasterProgress-i*3.15/trackLength);
  });

  carousel.rotation.y=(elapsed*CAROUSEL_ANGULAR_SPEED)%TAU;
  horses.forEach(({object,phase})=>{
    object.position.y=2.35+.28*Math.sin(elapsed*1.8+phase);
  });

  for(let i=0;i<40;i++) {
    const t=(elapsed*.62+(i%5)/5)%1;
    dummy.position.copy(waterArcs[Math.floor(i/5)].getPoint(t));
    dummy.quaternion.identity();
    dummy.scale.setScalar(.045+.025*Math.sin(t*Math.PI));
    dummy.updateMatrix();
    droplets.setMatrixAt(i,dummy.matrix);
  }
  droplets.instanceMatrix.needsUpdate=true;

  walkers.forEach(({object,offset})=>{
    const u=(elapsed*.017+offset)%1;
    object.position.copy(walkCurve.getPointAt(u));
    object.position.y+=Math.abs(Math.sin(elapsed*4+offset*TAU))*.035;
    walkDirection.copy(walkCurve.getTangentAt(u));
    object.rotation.y=Math.atan2(walkDirection.x,walkDirection.z);
  });
  park.angles.wheel=wheelAngle; park.angles.carousel=carousel.rotation.y; park.angles.coaster=coasterProgress;
}

  // ================================================================ 融合层 (2026-12-31)
  // 原版是一个独立页面, 每盏灯一个 PointLight、每个小零件一个 Mesh (900+ draw call)。
  // 搬进小镇后:
  //   · 灯光用小镇自己的半球光 + 太阳 (不建任何灯);
  //   · 静态布景按材质桶合并成「哑光 / 亮面 / 金属」×「是否自发光」几种网格;
  //   · 会动的组 (摩天轮 / 12 个吊舱 / 3 节车 / 旋转木马 / 8 匹木马 / 5 个走动的游客) 各自在组内合并;
  //   · 带贴图的招牌面、透明玻璃与水柱、InstancedMesh 圆点、夜间光晕精灵保持独立。
  const EMIS_PAIR = {
    '#ffc779': [.35, 1.55], '#71eaff': [.35, 1.4], '#ff8275': [.25, 1.25],
    '#ffc46b': [.04, 1.1], '#258fbc': [.12, .55]
  };
  const mergedMats = new Map();
  function mergedMatFor(m) {
    const bucket = m.metalness > 0.3 ? 'gold' : (m.roughness < 0.5 ? 'gloss' : 'matte');
    const eh = m.emissive && m.emissive.getHex() ? '#' + m.emissive.getHexString() : '';
    const key = bucket + '|' + eh;
    let mm = mergedMats.get(key);
    if (!mm) {
      mm = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: bucket === 'gold' ? 0.32 : bucket === 'gloss' ? 0.42 : 0.86,
        metalness: bucket === 'gold' ? 0.6 : 0
      });
      if (eh) {
        mm.emissive.set(eh);
        mm.userData.emisPair = EMIS_PAIR[eh] || [0.2, 1.0];
        mm.emissiveIntensity = mm.userData.emisPair[0];
      }
      mergedMats.set(key, mm);
    }
    return mm;
  }
  function mergeColored(items) {
    let vCount = 0, iCount = 0;
    for (const it of items) {
      vCount += it.geo.attributes.position.count;
      iCount += it.geo.index ? it.geo.index.count : it.geo.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    for (const it of items) {
      const g = it.geo, p = g.attributes.position, n = g.attributes.normal;
      nm.getNormalMatrix(it.matrix);
      const cr = it.color.r, cg = it.color.g, cb = it.color.b;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(it.matrix);
        pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z;
        col[(vo + i) * 3] = cr; col[(vo + i) * 3 + 1] = cg; col[(vo + i) * 3 + 2] = cb;
      }
      if (g.index) {
        const src = g.index.array;
        for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
        io += src.length;
      } else {
        for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
        io += p.count;
      }
      vo += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }
  function mergeable(o) {
    if (!o.isMesh || o.isInstancedMesh || o.isSprite) return false;
    const m = o.material;
    if (!m || Array.isArray(m) || !m.isMeshStandardMaterial) return false;
    if (m.map || m.transparent) return false;
    return true;
  }
  /** 把一个组里的普通网格按材质桶合并 (skip 里的子组整棵跳过, 它们自己单独合并) */
  function mergeGroup(rootObj, skip) {
    rootObj.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();
    const lists = new Map(), remove = [];
    const visit = (o) => {
      for (const c of o.children.slice()) {
        if (skip && skip.has(c)) continue;
        if (mergeable(c) && c.visible) {
          const mm = mergedMatFor(c.material);
          let arr = lists.get(mm);
          if (!arr) { arr = []; lists.set(mm, arr); }
          arr.push({ geo: c.geometry, matrix: new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld), color: c.material.color });
          remove.push(c);
        } else if (c.children && c.children.length) visit(c);
      }
    };
    visit(rootObj);
    for (const c of remove) c.parent.remove(c);
    for (const [mm, items] of lists) {
      const m = new THREE.Mesh(mergeColored(items), mm);
      m.castShadow = true; m.receiveShadow = true;
      rootObj.add(m);
    }
  }

  const dynamic = new Set([wheel, ...gondolas, ...cars, carousel, ...horses.map(h => h.object), ...walkers.map(w => w.object)]);
  mergeGroup(root, dynamic);
  for (const g of dynamic) mergeGroup(g, dynamic);

  // 夜间强度 (0=白天 1=深夜): 由小镇的昼夜系统每帧喂进来 (见 town.js 的 envApply → park.setNightLevel)
  let nightLevel = -1;
  function setNightLevel(k) {
    k = Math.max(0, Math.min(1, Number(k) || 0));
    if (Math.abs(k - nightLevel) < 0.003) return;
    nightLevel = k;
    const lerp = (x, y) => x + (y - x) * k;
    for (const mm of mergedMats.values()) {
      const pair = mm.userData.emisPair;
      if (pair) mm.emissiveIntensity = lerp(pair[0], pair[1]);
    }
    bulbMat.emissiveIntensity = lerp(.35, 1.55);
    aquaBulb.emissiveIntensity = lerp(.35, 1.4);
    roseBulb.emissiveIntensity = lerp(.25, 1.25);
    M.window.emissiveIntensity = lerp(.04, 1.1);
    M.water.emissiveIntensity = lerp(.12, .55);
    for (const s of glowSprites) { s.visible = k > 0.03; s.material.opacity = k; }
  }

  setNightLevel(0);
  updateAnimation(0);

  Object.assign(park, {
    wheel, gondolas, cars, carousel, horses, walkers, coasterCurve, coasterCar, glowSprites,
    update: updateAnimation,
    setNightLevel,
    coasterProgress: () => coasterProgress,
    /** 乘坐锚点 (本地坐标): 摩天轮 12 个吊舱 / 木马 8 匹 —— 与 updateAnimation 里的角度公式一致 */
    seats: {
      wheel: { x: -21, y: 17.6, z: -9, r: wheelRadius, n: 12, lift: -2.15, angSpeed: WHEEL_ANGULAR_SPEED },
      carousel: { x: -21, y: 0.96, z: 13, r: 4.85, n: 8, horseY: 2.35, bob: .28, bobSpeed: 1.8, lift: .56, angSpeed: CAROUSEL_ANGULAR_SPEED },
      coaster: { n: cars.length, lift: .82, back: -.25 }
    },
  });
  return park;
}
