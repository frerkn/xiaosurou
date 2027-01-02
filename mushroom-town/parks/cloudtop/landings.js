// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import * as T from '../../vendor/three.module.min.js?v=1'
import {bridges,V,clamp} from './park.js?v=1'

// Signed clearance along the upper part of a stair. The end plane
// follows the final riser, not the island's radial direction.
export function stairOpenings(island){
  const slots=[]
  for(const {i,j,path,w,dy} of bridges){
    if(!dy||(dy>0?j:i)!==island)continue
    const end=dy>0?1:0,at=t=>path.getPoint(end?t:1-t)
    const first=at(1),axis=at(.999).sub(first).setY(0).normalize()
    const lines=[]
    for(let k=0;k<24;k++){
      const a=at(1-k/32),b=at(1-(k+1)/32)
      const dx=b.x-a.x,dz=b.z-a.z
      lines.push({a,dx,dz,inv:1/(dx*dx+dz*dz)})
      if(a.distanceTo(first)>4.8)break
    }
    slots.push((x,z)=>{
      const along=(x-first.x)*axis.x+(z-first.z)*axis.z
      if(along<-.6||Math.abs(x-first.x)>7||Math.abs(z-first.z)>7)return 1
      let d2=100
      for(const {a,dx,dz,inv} of lines){
        const u=x-a.x,v=z-a.z,t=clamp((u*dx+v*dz)*inv)
        d2=Math.min(d2,(u-dx*t)**2+(v-dz*t)**2)
      }
      return Math.max(Math.sqrt(d2)-w-.042,.035-along)
    })
  }
  return (x,z)=>slots.reduce((d,slot)=>Math.min(d,slot(x,z)),1)
}

// Clip indexed triangles once at build time. Keep the same opening in the
// visible mesh, picking surface and shadow pass. Interpolate every attribute.
export function cutLanding(geo,clearance){
  const pos=geo.attributes.position,idx=geo.index.array
  const distance=Array.from({length:pos.count},(_,i)=>clearance(pos.getX(i),pos.getZ(i)))
  if(distance.every(d=>d>=0))return geo
  const fields=Object.entries(geo.attributes).map(([key,attr])=>({key,n:attr.itemSize,data:Array.from(attr.array)}))
  const indices=[],edges=new Map()
  function split(a,b){
    const key=Math.min(a,b)*pos.count+Math.max(a,b)
    if(edges.has(key))return edges.get(key)
    const t=distance[a]/(distance[a]-distance[b])
    const id=fields[0].data.length/fields[0].n
    for(const {n,data} of fields)for(let k=0;k<n;k++)
      data.push(data[a*n+k]*(1-t)+data[b*n+k]*t)
    edges.set(key,id)
    return id
  }
  for(let i=0;i<idx.length;i+=3){
    const face=[]
    for(let k=0;k<3;k++){
      const a=idx[i+k],b=idx[i+(k+1)%3]
      if(distance[a]>=0)face.push(a)
      if((distance[a]>=0)!==(distance[b]>=0))face.push(split(a,b))
    }
    for(let k=2;k<face.length;k++)indices.push(face[0],face[k-1],face[k])
  }
  for(const {key,n,data} of fields)geo.setAttribute(key,new T.Float32BufferAttribute(data,n))
  geo.setIndex(indices)
  return geo
}
