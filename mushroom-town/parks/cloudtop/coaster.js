// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import * as T from '../../vendor/three.module.min.js?v=1'
import {RoundedBoxGeometry} from './addons/RoundedBoxGeometry.js?v=1'
import {mergeGeometries} from './addons/BufferGeometryUtils.js?v=1'
import {finishRide} from './finishes.js?v=1'
import {V,PI,sin,cos,kit,up,clamp,smooth,gold,cream,pink} from './park.js?v=1'

// A periodic cubic spline keeps curvature continuous through both dive entries.
// Distances along it, including the car spacing, are measured in world units.
class CoasterSpline extends T.Curve{
  nodes=[
    [-3.5,6.65,-2.5],[-3.5,6.65,-7.1],[-5.8,10.3,-10.9],
    [-9.5,18.7,-16],[-8.8,26.7,-23.5],[-9.7,28.5,-30.1],
    [-12.9,23.4,-34.2],[-16.8,8.2,-38.6],[-23.3,7.0,-39.2],
    [-30.8,10.4,-37.4],[-35.1,23.1,-34],[-39.8,24.1,-27.5],
    [-40.3,19.2,-20],[-38.7,2.6,-13.9],[-32,1.6,-8],
    [-28.8,9.1,-1.8],[-31.3,9.1,4.6],[-35.3,1.4,11.9],
    [-31.8,1.4,19.7],[-26.3,2.3,21.3],[-22.6,3.3,18.1],[-21.4,4,12.6],
    [-18,10.4,8.5],[-11.5,11.1,8.6],[-6.3,7.2,6.7],
    [-3.5,6.65,2],[-3.5,6.65,0]
  ].map(p=>V(...p))
  getPoint(t,out=V()){
    const a=this.nodes,n=a.length,i=Math.floor(t*n),u=t*n-i,v=1-u
    return out.copy(a[(i+n-1)%n]).multiplyScalar(v**3/6)
      .addScaledVector(a[i%n],(4-6*u*u+3*u**3)/6)
      .addScaledVector(a[(i+1)%n],(4-6*v*v+3*v**3)/6)
      .addScaledVector(a[(i+2)%n],u**3/6)
  }
}
export function buildCoaster(scene){
  const path=new CoasterSpline()
  path.arcLengthDivisions=2100
  const length=path.getLength(),wrap=s=>((s%length)+length)%length/length
  const at=s=>path.getPointAt(wrap(s))
  const tangent=s=>at(s+.19).sub(at(s-.19)).normalize()
  function frame(s){
    const p=at(s),f=tangent(s),r=V().crossVectors(f,up).normalize()
    const bend=tangent(s+3.2).sub(tangent(s-3.2)).dot(r)
    const offPlatform=smooth((Math.min(wrap(s),1-wrap(s))*length-3.5)/4)
    r.applyAxisAngle(f,offPlatform*.91*Math.tanh(bend*1.35))
    const u=V().crossVectors(r,f).normalize()
    return {p,f,r,u,point:(x,h)=>p.clone().addScaledVector(r,x).addScaledVector(u,h)}
  }
  const {bar,ball,put,finish}=kit()
  const kit2=kit()
  const n=Math.floor(length/.68)
  const railGroup=new T.Group()
  scene.add(railGroup)
  const ties=Array.from({length:n},(_,i)=>frame(i*length/n))
  const posts=[]   // 0.2.47: 西侧落地支撑柱的本地 (x,z) —— 交给 town.js 当障碍圆, 别让小人穿柱子
  for(let j=0;j<n;j++){
    const s=j*length/n,{p,point}=ties[j]
    bar(point(-.87,0),point(.87,0),.082,j%3===1?0xf2c0ce:0xffe6c8)
    for(const d of [-1,1]){
      bar(point(0,-.32),point(.68*d,0),.049,0xef87b0)
      if(j%4===0)ball(point(.82*d,.018),.089,0xfff7be,true)
    }
    if(j%16===0&&p.x<-19&&p.z<0){
      posts.push([p.x,p.z])
      const bottom=p.clone().setY(-35)
      bar(bottom,point(0,-.25),.152,0xffd1d1)
      ball(point(0,-.56),V(.28,.33,.28),gold)
      bar(bottom.clone().lerp(p,.79),frame(s-2).point(0,-.27),.104,cream)
      bar(bottom.clone().lerp(p,.79),frame(s+2).point(0,-.27),.104,cream)
    }
  }
  // Small, close-set illuminated arches make the train's acceleration legible.
  const arch=new T.TorusGeometry(1.62,.077,8,32,PI)
  for(const dive of [49,105]){
    for(let i=0;i<3;i++){
      const {r,u,f,point}=frame(dive+i*3.48)
      const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(r,u,f.negate()))
      const tint=[0xff91b3,0xffc675,0x8ed5e9][i]
      put(arch,point(0,1.14),V(1,1,1),tint,q)
      for(const d of [-1,1]){
        bar(point(.69*d,0),point(1.62*d,0),.089,cream)
        bar(point(1.62*d,0),point(1.62*d,1.14),.08,tint)
        ball(point(1.62*d,1.14),.131,gold)
      }
      for(let j=1;j<12;j++){
        const a=j*PI/12
        ball(point(1.57*cos(a),1.14+1.57*sin(a)),j===6?.122:.063,0xffefbe,true)
      }
    }
  }
  for(const [x,h,r,c] of [[-.638,.054,.084,0xd986b8],[.638,.054,.084,0xd986b8],[0,-.32,.11,0xb1a3e6],[-.64,.118,.035,cream],[.64,.118,.035,cream]]){
    const curve=new T.CatmullRomCurve3(ties.map(({point})=>point(x,h)),true)
    const tube=new T.Mesh(new T.TubeGeometry(curve,n*3,r,8,true),new T.MeshStandardMaterial({color:c,roughness:.55,metalness:.1}))
    tube.castShadow=tube.receiveShadow=true
    railGroup.add(tube)
  }
  finish(railGroup)
  for(const z of [-5.25,.23]){
    for(const x of [-4.66,-2.34]){
      kit2.bar(V(x,3.59,z),V(x,6.54,z),.117,cream)
      for(const h of [3.83,5.91,6.22])kit2.bar(V(x,h-.096,z),V(x,h+.096,z),.19,gold)
    }
    kit2.slab(V(-3.5,6.32,z),V(3.29,.22,.27),0,pink)
  }
  for(const x of [-4.76,-2.24])kit2.slab(V(x,6.47,-2.5),V(.85,.22,5.85),0,cream)
  kit2.finish(railGroup)
  // Leave room for the inside corners of adjacent cars on the low hairpin.
  const cars=[],spacing=2.8
  const paint=finishRide(new T.MeshStandardMaterial({vertexColors:true,roughness:.62}))
  const upholstery=finishRide(new T.MeshStandardMaterial({vertexColors:true}),true)
  const pearl=new T.SphereGeometry(1,24,12)
  for(let k=0;k<3;k++){
    const car=new T.Group()
    const deco=kit()
    const panels=[],pads=[]
    const piece=(g,color,batch=panels)=>{
      const tint=new T.Color(color),rgb=new Float32Array(g.attributes.position.count*3)
      for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i)
      g.setAttribute('color',new T.BufferAttribute(rgb,3))
      batch.push(g)
    }
    const shell=(x,y,z,w,h,d,color,r=.07,batch)=>{
      piece(new RoundedBoxGeometry(w,h,d,2,r).translate(x,y,z),color,batch)
    }
    // The grip and each ferrule have their own turned profile. Only the
    // narrow necks enter the metal, leaving no coplanar decorative strips.
    function grip(y,z,half,r,color){
      const sleeve=(x,width,radius,tint,batch)=>{
        const bevel=Math.min(.016,width*.43)
        const end=[[width-2*bevel,radius],[width-bevel,radius*.96],[width,radius*.8],[width,0]]
        const profile=end.map(([a,b])=>[-a,b]).reverse().concat(end)
        const g=new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(b,a)),24)
        piece(g.rotateZ(-PI/2).translate(x,y,z).toNonIndexed(),tint,batch)
      }
      sleeve(0,half,r,color,pads)
      for(const d of [-1,1]){
        sleeve(d*(half+.023),.036,r*1.08,gold)
        sleeve(d*(half-.038),.008,r*1.035,cream)
      }
    }
    const pastel=[0xff8cb4,0x97d7ff,0xffbd7e][k]
    shell(0,.36,0,1.75,.35,2.06,pastel,.15)
    shell(0,.55,0,1.72,.085,1.99,cream)
    shell(0,.765,-.873,1.74,.65,.29,pastel,.13)
    shell(0,1.059,-.873,1.74,.076,.28,gold)
    grip(1.083,-.862,.486,.082,0xffc592)
    grip(1.1,-.44,.43,.069,0xa45465)
    shell(0,.73,.25,1.31,.31,1.07,0xffdee4,.14,pads)
    shell(0,1.09,.67,1.22,1.06,.31,0xde709c,.14,pads)
    for(const dir of [-1,1]){
      shell(.79*dir,.81,0,.174,.68,1.96,pastel)
      shell(.79*dir,1.15,0,.183,.11,1.96,cream)
      const arm=new T.CatmullRomCurve3([V(.54*dir,.96,-.79),V(.54*dir,1.078,-.535),
        V(.526*dir,1.098,-.461),V(.47*dir,1.1,-.44)])
      piece(new T.TubeGeometry(arm,12,.046,12).toNonIndexed(),gold)
      piece(new T.TorusGeometry(.061,.013,8,24).rotateX(PI/2).translate(.623*dir,1.103,-.876).toNonIndexed(),cream)
      deco.put(pearl,V(.623*dir,1.098,-.876),V(.055,.073,.055),0xfff4cc,null,true)
      for(const sign of [-1,1])deco.ball(V(.65*dir,.26,.64*sign),V(.11,.185,.185),0x90587a)
    }
    if(k>0)deco.ball(V(0,.37,-1.06),.113,gold)
    if(k<2)deco.ball(V(0,.37,1.06),.113,gold)
    deco.ball(V(0,.876,-1.04),V(.241,.241,.09),0xffde80)
    deco.finish(car)
    for(const [batch,mat] of [[panels,paint],[pads,upholstery]]){
      const mesh=new T.Mesh(mergeGeometries(batch),mat)
      mesh.castShadow=true
      car.add(mesh)
    }
    railGroup.add(car);cars.push(car)
  }
  const shaft=new T.CylinderGeometry(.074,.074,1,12)
  const brass=finishRide(new T.MeshStandardMaterial({color:gold,metalness:.23,roughness:.42}))
  const couplers=cars.slice(1).map(()=>{
    const rod=new T.Mesh(shaft,brass)
    rod.castShadow=true
    railGroup.add(rod)
    return rod
  })
  const jointA=V(),jointB=V()
  const camera=new T.Object3D(),target=new T.Object3D()
  camera.position.z=.09;cars[0].add(camera);railGroup.add(target)
  const motion={fov:0,wind:0}
  const damp=T.MathUtils.damp
  const crest=ties.reduce((best,{p},i)=>p.y>ties[best].p.y?i:best,0)
  const peak=ties[crest].p.y,lift=length*crest/n
  let s=0,v=5,was=false,boost=0
  function update(t,dt,active,action){
    if(active&&!was){s=0;v=5;boost=0;motion.fov=motion.wind=0}
    was=active
    // Chain lift, roll over the lip, then exchange altitude for speed. Slow
    // before tight curves and the station, even with the boost held down.
    boost=damp(boost,active&&action?1:0,5,dt)
    const curvature=tangent(s+4).sub(tangent(s-2)).length()/6
    const gravity=Math.sqrt(4.2**2+19.62*Math.max(0,peak-at(s).y))
    const cruise=s<lift?8.3-4.1*smooth((s-lift+10)/10):gravity
    const limit=Math.min(28,2.5/curvature)
    const approach=smooth((s-length+27)/24)
    const desired=Math.min(limit,cruise*(1+.42*boost))*(1-approach)+(8.3+boost*3.5)*approach
    v=damp(v,desired*(active?1:.46),5.5,dt)
    s=(s+v*dt)%length
    cars.forEach((car,i)=>{
      const {p,f,r,u}=frame(s-i*spacing)
      car.position.copy(p)
      car.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(r,u,f.negate()))
      if(i){
        const front=cars[i-1],rod=couplers[i-1]
        jointA.set(0,.37,1.06).applyQuaternion(front.quaternion).add(front.position)
        jointB.set(0,.37,-1.06).applyQuaternion(car.quaternion).add(car.position)
        rod.position.lerpVectors(jointA,jointB,.5)
        rod.scale.y=jointB.sub(jointA).length()
        rod.quaternion.setFromUnitVectors(up,jointB.normalize())
      }
    })
    motion.wind=clamp((v-5)/21)
    motion.fov=damp(motion.fov,-5+15*motion.wind+3*boost,5,dt)
    camera.position.y=1.92+.08*clamp(-tangent(s).y)-.046*boost
    target.position.copy(frame(s+4.65+1.12*motion.wind).point(0,1.38))
  }
  update(0,0,false,false)
  return {camera,target,update,railGroup,path,motion,cars,couplers,posts}
}
