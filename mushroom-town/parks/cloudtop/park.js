// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import * as T from '../../vendor/three.module.min.js?v=1'
export const {PI,sin,cos,hypot,sqrt,min,max,abs,floor}=Math
export const TAU=2*PI, V=(...p)=>new T.Vector3(...p), up=V(0,1,0)
export const clamp=(x,a=0,b=1)=>min(b,max(a,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x))
export const seed=s=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
export const islands=[
  // centre, top height, depth position, and ellipse radii
  [0,0,20,25,14.7],
  [-16,3.6,-2.5,9.7,9.45], [21,3.6,-.4,9.45,8.8],
  [-22,8,-22,11.5,8.8], [4,9.4,-23,14.1,11.6],
  [27,8,-17.8,7.25,6.6], [-2.2,3.6,-2.5,5.3,5.0]
]
export const rides=[
  ['wheel','摩天轮','星愿摩天轮','按住悬停',3,0,0,6.1,22.7],
  ['carousel','旋转木马','玫瑰旋转木马','按住加速',1,0,0,6.65,12],
  ['coaster','过山车','穿云过山车','按住冲刺',6,-1.3,0,1.45,2.9],
  ['cups','旋转茶杯','午后旋转茶杯','按住自转',0,-12.7,.2,6.25,6],
  ['chairs','飞椅','彩虹飞椅','按住飞高',0,4, -7.1,5.55,10],
  ['ship','海盗船','天鹅海盗船','按住高摆',2,0,0,6.1,11],
  ['tower','跳楼机','星星跳楼机','极速下落',5,0,0,3.8,24.2],
  ['lake','天鹅湖','天鹅湖游船','按住划船',0,11.8,3.5,6.7,2.4],
  ['castle','城堡','云顶城堡','绽放烟花',4,0,0,9.5,27.5]
].map(([id,short,name,action,isle,dx,dz,r,h],i)=>{
   const [x,y,z]=islands[isle]
   return {id,short,name,action,isle,x:x+dx,y,z:z+dz,r,h,i}
})
// Bridges follow the same centreline in the mesh and in the walkable surface.
export const bridges=[
 [0,1,[-9.6,10.05],[-12.3,6.9],[-14.7,5.85],1.42],
 [0,2,[16.7,11.3],[18.1,8.7],[20.4,7.27],1.48],
 [0,6,[-3.9,6.74],[-2.3,4.56],[-1.5,1.43],1.58],
 [1,3,[-16.5,-10.8],[-18.7,-12.8],[-20.5,-14.35],1.36],
 [1,6,[-7.72,-.55],[-6.7,.02],[-6.16,.19],1.18],
 [6,4,[.41,-5.51],[8.93,-7.17],[6.62,-12.82],1.57],
 [4,3,[-8.75,-21.6],[-10.2,-20.7],[-11.96,-20.98],1.4],
 [4,5,[16.27,-19.6],[18.5,-18.95],[20.97,-18.1],1.32],
 [2,5,[21,-8],[23.7,-10.1],[25.28,-12.54],1.4],
 [2,4,[13.08,-3.46],[11.08,-7.27],[12.5,-14.85],1.32]
].map(([i,j,a,b,c,w])=>{
  const y=islands[i][1],dy=islands[j][1]-y
  const path=new T.QuadraticBezierCurve3(V(a[0],y,a[1]),V(b[0],y+dy*.5,b[1]),V(c[0],y+dy,c[1]))
  return {i,j,w,path,dy}
})

export function collision(x,z,extra=0){
  for(const r of rides){
    let a=abs(x-r.x),b=abs(z-r.z)
    if(r.id==='castle'?a<10+extra&&b<6.18+extra:r.id==='lake'?
       hypot(a/(7.3+extra),b/(5.1+extra))<1:r.id==='coaster'?
       abs(a-1.16)<.19+extra&&abs(b-2.74)<.2+extra:hypot(a,b)<r.r+extra)return true
  }
  return false
}
const segments=bridges.map(({w,path})=>{
  const box=new T.Box3().setFromPoints(path.getPoints(26)).expandByScalar(w)
  const strip=path.getPoints(26).slice(1).map((b,i)=>{
    const a=path.getPoint(i/26),d=b.clone().sub(a)
    return {a,d,k:1/(d.x*d.x+d.z*d.z),rr:(w-.18)**2}
  })
  return {strip,lo:box.min,hi:box.max}
})
export function floorAt(x,z,y,ignoreRides=false){
  if(!ignoreRides&&collision(x,z,.14))return null
  let level=null,dist=Infinity
  for(const {strip,lo,hi} of segments){
    if(x<lo.x||x>hi.x||z<lo.z||z>hi.z)continue
    for(const {a,d,k,rr} of strip){
      const u=x-a.x,v=z-a.z,t=clamp((u*d.x+v*d.z)*k)
      const d2=(u-t*d.x)**2+(v-t*d.z)**2
      if(d2<rr&&d2<dist&&abs(y-(a.y+d.y*t))<.72){level=a.y+d.y*t;dist=d2}
    }
  }
  for(const [cx,h,cz,rx,rz] of islands){
    if(abs(y-h)>.72)continue
    if(((x-cx)/(rx-.42))**2+((z-cz)/(rz-.42))**2<1 && (level===null || abs(h-y)<.1&&abs(h-level)<.066))return h
  }
  return level
}
export const gold=0xffc17c, cream=0xfff1db, pink=0xffb4c8
export function kit(){
  const store=new Map(),o=new T.Object3D(),sphere=new T.SphereGeometry(1,10,7),rod=new T.CylinderGeometry(1,1,1,8),box=new T.BoxGeometry()
  function put(g,p,s,color,orientation,lit=false){
    const key=g.uuid+lit
    if(!store.has(key))store.set(key,{g,lit,items:[]})
    o.position.copy(p)
    if(orientation)o.quaternion.copy(orientation);else o.quaternion.identity()
    o.scale.copy(s);o.updateMatrix()
    store.get(key).items.push([o.matrix.clone(),new T.Color(color)])
  }
  const ball=(p,r,c,lit=false)=>put(sphere,p,typeof r==='number'?V(r,r,r):r,c,null,lit)
  const bar=(a,b,r,c,lit=false)=>{
    const d=b.clone().sub(a)
    put(rod,a.clone().lerp(b,.5),V(r,d.length(),r),c,new T.Quaternion().setFromUnitVectors(up,d.normalize()),lit)
  }
  const slab=(p,s,angle,c)=>put(box,p,s,c,new T.Quaternion().setFromAxisAngle(up,angle))
  function finish(scene,surface=new T.MeshStandardMaterial({roughness:.64})){
    for(const {g,lit,items} of store.values()){
      const m=new T.InstancedMesh(g,lit?new T.MeshBasicMaterial():surface,items.length)
      items.forEach(([matrix,c],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,c)})
      m.castShadow=m.receiveShadow=!lit
      scene.add(m)
    }
    store.clear()
  }
  return {ball,bar,slab,put,finish}
}
