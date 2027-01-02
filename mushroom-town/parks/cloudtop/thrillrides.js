import {halos} from './halos.js?v=1'
import {finishRide} from './finishes.js?v=1'
import * as T from '../../vendor/three.module.min.js?v=1'
import { mergeGeometries } from './addons/BufferGeometryUtils.js?v=1'

const TAU = 2 * Math.PI
const vec = (x,y,z) => new T.Vector3(x,y,z)
const up = vec(0,1,0)
const ivory = 0xfff6ec, icing = 0xffebf6, blush = 0xffbddb, rose = 0xfa80ad
const aqua = 0x9bddf9, lemon = 0xffdf8d, gilt = 0xf7ae6e, mauve = 0xc2b7fb
const china = finishRide(new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.015}))
const metal = finishRide(new T.MeshStandardMaterial({vertexColors:true,roughness:.4,metalness:.16}))
const light = new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
const tint = new T.Color()
const damp = T.MathUtils.damp

function anchor(parent,x=0,y=0,z=0) {
  const p = new T.Group()
  p.position.set(x,y,z)
  parent.add(p)
  return p
}

function shape(parent,geo,c,x,y,z,mat=china) {
  const p = anchor(parent,x,y,z)
  p.piece = {geo, c, mat}
  return p
}

// Bake only rigid parts. Each moving assembly then costs at most three draws.
function bake(root) {
  root.updateWorldMatrix(true,true)
  const inverse = root.matrixWorld.clone().invert()
  const groups = new Map(), glow=[]
  const local = new T.Matrix4()
  root.traverse(obj => {
    if(!obj.piece) return
    const {geo,c,mat} = obj.piece
    const v = geo.attributes.position
    const colors = new Float32Array(3*v.count)
    if(typeof c === 'function') {
      for(let i=0;i<v.count;i++) c(v.getX(i),v.getY(i),v.getZ(i)).toArray(colors,i*3)
    } else {
      tint.set(c)
      for(let i=0;i<v.count;i++) tint.toArray(colors,i*3)
    }
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    geo.deleteAttribute('uv')
    geo.applyMatrix4(local.multiplyMatrices(inverse,obj.matrixWorld))
    if(mat===light && geo.type==='IcosahedronGeometry')glow.push(...new T.Vector3().setFromMatrixPosition(local).toArray())
    if(!geo.index) geo.setIndex(Array.from({length:v.count},(_,i)=>i))
    if(!groups.has(mat)) groups.set(mat,[])
    groups.get(mat).push(geo)
  })
  root.clear()
  halos(root,glow)
  for(const [mat,geos] of groups) {
    const mesh = new T.Mesh(mergeGeometries(geos),mat)
    mesh.castShadow = mat !== light
    mesh.receiveShadow = true
    root.add(mesh)
  }
  return root
}

function fade(lower,upper,y0,y1) {
  const a=new T.Color(lower), b=new T.Color(upper)
  return (_,y) => tint.copy(a).lerp(b,T.MathUtils.clamp((y-y0)/(y1-y0),0,1))
}

function round(g,x,y,z,rx,ry,rz,c,n=12,mat=china) {
  const p=shape(g,new T.SphereGeometry(1,n,Math.max(4,n/2)),c,x,y,z,mat)
  p.scale.set(rx,ry,rz)
  return p
}
function bulb(g,x,y,z,r,c=0xfff7d1) {
  return shape(g,new T.IcosahedronGeometry(r),c,x,y,z,light)
}
function block(g,x,y,z,w,h,d,c,mat) {
  return shape(g,new T.BoxGeometry(w,h,d),c,x,y,z,mat)
}
function drum(g,x,y,z,r,h,c,n=32,mat=china,base=r) {
  return shape(g,new T.CylinderGeometry(r,base,h,n),c,x,y,z,mat)
}
function hoop(g,x,y,z,r,t,c,n=48,flat=true,mat=metal) {
  const p=shape(g,new T.TorusGeometry(r,t,6,n),c,x,y,z,mat)
  if(flat)p.rotation.x=-Math.PI/2
  return p
}
function link(g,a,b,r,c,mat=metal,r1=r,n=7) {
  const d=vec(...b).sub(vec(...a))
  const m=vec(...a).lerp(vec(...b),.5)
  const p=shape(g,new T.CylinderGeometry(r1,r,d.length(),n,1,true),c,m.x,m.y,m.z,mat)
  p.quaternion.setFromUnitVectors(up,d.normalize())
  return p
}
function pipe(g,points,r,c,n=16,mat=metal,sides=6) {
  const path=new T.CatmullRomCurve3(points.map(a=>vec(...a)))
  return shape(g,new T.TubeGeometry(path,n,r,sides),c,0,0,0,mat)
}
function turned(g,profile,c,n=32,start=0,arc=TAU,mat=china) {
  return shape(g,new T.LatheGeometry(profile.map(a=>new T.Vector2(...a)),n,start,arc),c,0,0,0,mat)
}
function star(g,x,y,z,r,d,c,soft=.12,mat=china) {
  const path=new T.Shape()
  const points=Array.from({length:10},(_,i)=>{
    const a=i*TAU/10
    return new T.Vector2(-Math.sin(a),Math.cos(a)).multiplyScalar((i%2?.52:1)*r)
  })
  for(let i=0;i<10;i++){
    const m=points[i], a=m.clone().lerp(points[(i+9)%10],soft)
    const b=m.clone().lerp(points[(i+1)%10],soft)
    if(i===0) path.moveTo(a.x,a.y)
    else path.lineTo(a.x,a.y)
    path.quadraticCurveTo(m.x,m.y,b.x,b.y)
  }
  path.closePath()
  const edge=Math.min(d*.4,r*.07)
  const geo=new T.ExtrudeGeometry(path,{depth:d,curveSegments:3,bevelSegments:3,
    bevelThickness:edge,bevelSize:edge,bevelEnabled:true})
  return shape(g,geo,c,x,y,z-d/2,mat)
}

function dais(g,r,c) {
  turned(g,[[r-.06,0],[r,.06],[r,.17],[r-.09,.23],[r-.2,.23],[r-.26,.36],
    [r-.33,.39],[.001,.39]],fade(c,ivory,0,.39),64)
  hoop(g,0,.203,0,r-.04,.043,gilt,64)
  hoop(g,0,.37,0,r-.28,.04,lemon,64)
  drum(g,0,.39,0,r-.61,.015,c,64)
  drum(g,0,.4,0,r-.76,.015,icing,64)
  hoop(g,0,.407,0,r-.93,.019,gilt,64)
  for(let i=0;i<36;i++){
    const a=TAU*i/36
    bulb(g,r*Math.cos(a),.11,r*Math.sin(a),.057)
  }
}

// Cup-shaped cabins hang independently from fixed pins between the two rims.
function gondola(c) {
  const g=new T.Group()
  const paint = fade(c,ivory,-2.4,-1.59)
  turned(g,[[.01,-2.4],[.67,-2.36],[.93,-2.22],[1.08,-1.92],[1.13,-1.56],
    [1.047,-1.55],[1,-1.9],[.9,-2.1],[.01,-2.12]],paint,24)
  hoop(g,0,-1.57,0,1.103,.055,gilt,24)
  hoop(g,0,-2.27,0,.845,.038,gilt,24)
  drum(g,0,-1.66,0,1.134,.12,c,24,china,1.109)
  for(let i=0;i<8;i++){
    const a=TAU*(i+.5)/8
    const p=anchor(g)
    p.rotation.y=a
    if(i%2===0){
      const post=anchor(g)
      post.rotation.y=TAU*i/8
      link(post,[0,-1.57,1.1],[0,-.47,.92],.038,gilt)
      round(post,0,-1.56,1.093,.091,.091,.091,lemon,8,metal)
    }
    link(p,[0,-2.32,.76],[0,-1.6,1.12],.033,gilt)
    bulb(p,0,-1.56,1.11,.072)
    turned(p,[[1.145,-.53],[1,-.28],[.68,-.091],[.33,-.013],[.01,0]],
      i%2?c:ivory,3,0,TAU/8)
    link(p,[0,-.52,1.144],[0,-.22,.93],.026,lemon)
    link(p,[0,-.22,.93],[0,-.01,.32],.026,lemon)
  }
  hoop(g,0,-.51,0,1.115,.054,gilt,24)
  drum(g,0,-.522,0,1.108,.062,blush,24)
  for(const s of [-1,1]) {
    block(g,0,-1.91,.58*s,1.32,.3,.45,c)
    round(g,0,-1.75,.58*s,.72,.104,.28,blush,10)
    round(g,1.09*s,-1.84,0,.06,.237,.181,lemon,8,metal)
  }
  round(g,0,0,0,.19,.153,.22,gilt,8,metal)
  return bake(g)
}

export function buildWheel(scene,x,y,z) {
  const base=anchor(scene,x,y,z)
  base.rotation.y=.245
  const axle=12.78, R=9.68, layers=[-1,1]
  const stand=anchor(base)
  dais(stand,5.93,blush)
  // Splayed trestles with a row of enamel bulbs on the outer faces.
  for(const f of layers) {
    for(const s of layers){
      const foot=[s*4.16,.45,f*2.3], end=[0,axle,f*1.83]
      const shift=(p,d)=>[p[0],p[1],p[2]+d*f]
      link(stand,foot,end,.588,ivory,china,.374,16)
      link(stand,shift(foot,.255),shift(end,.182),.414,rose,china,.26,14)
      for(let i=0;i<20;i++){
        const t=(i+.4)/20
        const [u,v,w]=foot.map((a,j)=>a*(1-t)+end[j]*t)
        bulb(stand,u,v,w+(.656-.22*t)*f,.076)
      }
      drum(stand,foot[0],.56,foot[2],.75,.31,blush,20,china,.88)
      hoop(stand,foot[0],.7,foot[2],.73,.051,gilt,20)
      hoop(stand,foot[0],.436,foot[2],.852,.052,gilt,20)
    }
    link(stand,[-3.17,3.4,f*2.17],[3.17,3.4,f*2.17],.106,lemon)
  }
  // The boarding portal sits below the wheel on the front deck.
  for(const s of layers){
    drum(stand,s*1.79,1.07,3.75,.127,1.34,ivory,12)
    drum(stand,s*1.79,.56,3.75,.239,.3,gilt,12)
    round(stand,s*1.79,1.69,3.75,.184,.184,.184,gilt,8,metal)
  }
  for(let i=0;i<2;i++) {
    shape(stand,new T.TorusGeometry(1.79-i*.156,i?.038:.126,8,32,Math.PI),
      i?gilt:blush,0,1.7,3.75)
  }
  for(let i=1;i<18;i++){
    const a=i*Math.PI/18
    bulb(stand,1.79*Math.cos(a),1.7+1.79*Math.sin(a),3.877,.052)
  }
  star(stand,0,3.49,3.94,.353,.115,lemon)
  link(stand,[0,axle,-2.21],[0,axle,2.21],.724,gilt,metal,.724,24)
  bake(stand)

  const rotor=anchor(base,0,axle,0)
  for(const f of layers) {
    const w=f*1.39
    hoop(rotor,0,0,w,R,.195,blush,144,false,china)
    hoop(rotor,0,0,w,R+.169,.039,gilt,144,false)
    hoop(rotor,0,0,w,R-.169,.041,gilt,144,false)
    hoop(rotor,0,0,w,R*.672,.064,blush,84,false)
    for(let i=0;i<108;i++){
      const a=i*TAU/108
      bulb(rotor,Math.sin(a)*R,Math.cos(a)*R,w+f*.193,.082)
    }
    for(let i=0;i<12;i++){
      const p=anchor(rotor)
      p.rotation.z=TAU*i/12
      link(p,[0,.5,w],[0,R,w],.163,blush,china,.119,10)
      link(p,[-.18,1,w],[-.23,R,w],.024,gilt)
      link(p,[.18,1,w],[.23,R,w],.024,gilt)
      for(let j=0;j<10;j++)bulb(p,0,1.71+j*.765,w+f*(.153-.003*j),.071)
      link(p,[0,6.51,w],[2.167,8.086,w],.028,ivory)
      link(p,[0,6.51,w],[-2.167,8.086,w],.028,ivory)
      link(p,[0,3.2,w],[.82,5.11,w],.029,lemon)
      link(p,[0,7,w],[.82,5.11,w],.029,lemon)
      link(p,[0,3.2,w],[-.82,5.11,w],.029,lemon)
      link(p,[0,7,w],[-.82,5.11,w],.029,lemon)
      round(p,0,R,w,.253,.253,.229,rose,8)
      if(f===1) link(p,[0,R,-w],[0,R,w],.087,gilt)
    }
    const hub=anchor(rotor)
    if(f<0) hub.rotation.y=Math.PI
    drum(hub,0,0,2.24,1.398,.306,blush,48).rotation.x=Math.PI/2
    drum(hub,0,0,2.431,1.23,.14,rose,48).rotation.x=Math.PI/2
    hoop(hub,0,0,2.446,1.28,.108,gilt,48,false)
    hoop(hub,0,0,2.513,1.122,.041,lemon,48,false)
    for(let i=0;i<24;i++){
      const a=i*TAU/24
      bulb(hub,1.28*Math.cos(a),1.28*Math.sin(a),2.545,.067)
    }
    star(hub,0,0,2.564,.951,.166,ivory,.164)
  }
  bake(rotor)

  const types=[rose,aqua,lemon,mauve].map(gondola)
  const cars=[]
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    const car=types[i%4].clone()
    car.position.set(R*Math.cos(a),R*Math.sin(a),0)
    rotor.add(car)
    cars.push(car)
  }
  const camera=anchor(cars[4],.358,-.826,.419)
  const target=anchor(cars[4],2.262,-1.983,2.324)
  let angle=.154, speed=.14, sway=0, swaySpeed=0
  function update(t,dt,active,action) {
    const last=speed
    speed=damp(speed,active&&action?0:.14,5.4,dt)
    angle+=speed*dt
    rotor.rotation.z=-angle
    const step=Math.min(.064,dt)
    swaySpeed+=(-45*sway-4*swaySpeed)*step+(speed-last)*1.9
    sway+=swaySpeed*step
    cars.forEach((car,i)=>{
      const a=i*TAU/12-angle
      car.rotation.z=angle+(.019+sway)*Math.sin(a)+.013*Math.sin(t*1.9+i*1.79)
    })
    // Look over the park at the top, then up past the arch near the platform.
    const low=T.MathUtils.smoothstep(-Math.sin(TAU/3-angle),-.58,1)
    target.position.set(2.262+.6*low,-1.983+1.9*low,2.324-.8*low)
  }
  update(0,0,false,false)
  return {update,camera,target}
}

// The tower's star is a beveled solid, with a face on both sides.
function luckyStar(g) {
  const p=anchor(g,0,15.988,0)
  p.rotation.y=-.271
  star(p,0,0,0,2.003,.507,fade(0xffaf52,0xffed9c,-1.32,1.36),.246)
  for(const f of [-1,1]){
    const face=anchor(p,0,0,0)
    if(f<0)face.rotation.y=Math.PI
    for(const s of [-1,1]){
      round(face,s*.465,.13,.401,.127,.191,.06,0x9e4952,14)
      round(face,s*.437,.197,.46,.045,.059,.014,0xfffaf9,10,light)
      round(face,s*.617,-.138,.402,.158,.094,.036,0xff828d,12)
    }
    pipe(face,[[-.228,-.072,.401],[-.147,-.185,.406],[0,-.23,.41],
      [.147,-.185,.406],[.228,-.072,.401]],.047,0xac414c,12,china,8)
    round(face,.656,.557,.41,.238,.056,.026,0xffffe5,10,light)
  }
}

function liftBench(g,i) {
  const p=anchor(g)
  p.rotation.y=TAU*i/8
  const paint=[rose,blush,aqua,blush][i%4]
  // Scooped seat, curved trim, individually upholstered backs and swing-over lap bars.
  round(p,0,.54,1.893,.61,.158,.53,paint,16)
  round(p,0,1.065,1.61,.537,.81,.239,paint,16)
  round(p,0,1.089,1.749,.414,.671,.154,icing,14)
  round(p,0,.683,2.04,.47,.125,.413,icing,14)
  for(const s of [-1,1]){
    const x=.527*s
    pipe(p,[[x,1.684,1.465],[x,1.63,1.647],[x,.748,1.862],
      [x,.593,2.122],[x,.686,2.48]],.078,gilt,14)
    pipe(p,[[x,1.248,1.677],[x,.952,2.211],[x,.924,2.493]],.046,lemon,10)
    round(p,x,.697,2.49,.105,.104,.102,lemon,8,metal)
    link(p,[x*.55,.504,2.13],[x*.55,.023,2.217],.036,gilt)
    round(p,x*.55,.032,2.23,.11,.06,.13,gilt,8)
  }
  link(p,[-.53,.928,2.509],[.53,.928,2.509],.05,gilt,metal,.05,16)
  link(p,[-.355,.928,2.509],[.355,.928,2.509],.069,paint,china,.069,24)
  for(const s of [-1,1]){
    link(p,[.244*s,.928,2.509],[.287*s,.928,2.509],.072,lemon,metal,.072,24)
    link(p,[.303*s,.928,2.509],[.314*s,.928,2.509],.072,ivory,china,.072,24)
    link(p,[.34*s,.928,2.509],[.357*s,.928,2.509],.073,gilt,metal,.073,24)
    round(p,.355*s,.928,2.509,.027,.073,.073,gilt,20,metal)
  }
}

export function buildTower(scene,x,y,z) {
  const base=anchor(scene,x,y,z), pedestal=anchor(base)
  const extension=6.2
  dais(pedestal,3.65,aqua)
  drum(pedestal,0,.637,0,1.104,.436,ivory,32,china,1.47)
  hoop(pedestal,0,.821,0,1.108,.077,gilt)
  drum(pedestal,0,7.133+extension/2,0,.871,13.317+extension,ivory,32)
  for(let i=0;i<8;i++){
    const p=anchor(pedestal)
    p.rotation.y=TAU*(i+.5)/8
    block(p,0,7.092+extension/2,.861,.533,12.95+extension,.162,i%2?blush:aqua)
    for(const s of [-1,1])link(p,[.289*s,.62,.931],[.289*s,13.624+extension,.931],.047,gilt)
    for(let k=0;k<9;k++){
      const h=1.953+k*2.082
      const jewel=block(p,0,h,.958,.217,.217,.054,ivory)
      jewel.rotation.z=Math.PI/4
      jewel.scale.set(1.06,1.06,1)
      bulb(p,0,h+1.041,.96,.067)
    }
  }
  const crown=anchor(pedestal,0,extension)
  turned(crown,[[.915,13.386],[1.415,13.632],[1.421,14.287],[1.143,14.443],[.005,14.443]],
    fade(0xfeb0c9,ivory,13.39,14.11),48)
  for(const v of [13.658,14.297])hoop(crown,0,v,0,1.407,.079,gilt)
  for(let i=0;i<16;i++){
    const p=anchor(crown)
    p.rotation.y=i*TAU/16
    if(i%2)bulb(p,0,13.966,1.431,.102)
    else {
      block(p,0,13.966,1.427,.29,.29,.065,gilt,metal).rotation.z=Math.PI/4
      block(p,0,13.966,1.49,.183,.183,.126,rose).rotation.z=Math.PI/4
    }
  }
  drum(crown,0,14.612,0,.117,.753,lemon,16,metal)
  round(crown,0,14.638,0,.272,.272,.272,gilt,12,metal)
  bake(pedestal)
  const topper=anchor(base,0,extension)
  luckyStar(topper)
  bake(topper)

  const car=anchor(base)
  car.rotation.y=-.908
  turned(car,[[1.005,.26],[1.489,.338],[1.616,.54],[1.445,1.123],[1.53,1.658],
    [1.942,1.972],[1.927,2.25],[1.814,2.35],[1.023,2.35]],fade(0xf45a92,blush,.57,2.35),48)
  hoop(car,0,2.191,0,1.936,.077,lemon)
  hoop(car,0,1.991,0,1.914,.047,gilt)
  hoop(car,0,2.337,0,1.816,.067,gilt)
  for(let i=0;i<8;i++)liftBench(car,i)
  for(let i=0;i<48;i++)bulb(car,1.955*Math.sin(i*TAU/48),2.101,1.955*Math.cos(i*TAU/48),.051)
  bake(car)
  const camera=anchor(car), target=anchor(car)
  const motion={fov:0,wind:0}
  const low=.76, high=10.993+extension, travel=high-low
  const smooth=T.MathUtils.smoothstep
  let height=12.4, start=height, phase='rise', elapsed=0, pressed=false, queued=false
  let was=false,speed=0,stopSpeed=0,lean=0,rebound=0
  function change(next) { phase=next;elapsed=0;start=height }
  function update(t,dt,active,action) {
    if(active&&!was){
      height=low;change('rise')
      speed=lean=rebound=motion.fov=motion.wind=0
    }
    was=active
    const previous=height
    if(active&&action&&!pressed)queued=true
    if(!active)queued=false
    pressed=!!(active&&action)
    // A tap near the ground calls a fast lift first. At height, arrest the
    // upward motion briefly so the seat never reverses velocity in one frame.
    if(queued&&(phase==='top'||phase==='rise'&&height>low+travel*.62)){
      queued=false
      stopSpeed=Math.max(0,speed)
      change(phase==='top'?'fall':'hold')
    }
    elapsed+=dt
    if(phase==='rise') {
      const duration=(high-start)/4.1
      elapsed+=dt*(queued?.87:active?0:-.32)
      height=start+(high-start)*smooth(elapsed,0,duration)
      if(elapsed>=duration)change('top')
    } else if(phase==='hold') {
      const duration=Math.min(.2,2*(high-start)/Math.max(.1,stopSpeed))
      const f=Math.min(elapsed,duration)
      height=start+stopSpeed*f*(1-.5*f/Math.max(.001,duration))
      if(elapsed>=duration)change('fall')
    } else if(phase==='top') {
      // A false release, a beat of suspense, then the full drop.
      height=high-.54*smooth(elapsed,.83,1.15)
      if(elapsed>2.06)change('fall')
    } else if(phase==='fall') {
      const distance=start-low
      const f=Math.min(1,elapsed/Math.sqrt(distance/7.6))
      // Join free fall to magnetic braking with continuous position and speed.
      height=start-distance*(f<.77?f*f/.77:1-(1-f)**2/.23)
      if(f>=1){
        rebound=active&&distance>9?distance*.44:0
        change(rebound?'bounce':'settle')
      }
    } else if(phase==='bounce'){
      height=low+rebound*smooth(elapsed,.08,1.14)
      if(elapsed>=1.24){queued=false;change('fall')}
    } else {
      height=low+.19*Math.exp(-elapsed*4.8)*(1-Math.cos(13*elapsed))
      if(elapsed>(queued?.2:1.05))change('rise')
    }
    if(dt>0)speed=(height-previous)/dt
    const altitude=smooth(height,low,high), dive=smooth(-speed,0,21)
    motion.wind=damp(motion.wind,Math.min(1,Math.abs(speed)/21),12,dt)
    motion.fov=damp(motion.fov,13*dive-6*altitude+2*motion.wind,9,dt)
    // Look down over the lap bar at the summit, then sit back under braking.
    lean=damp(lean,Math.min(1,altitude+.53*dive),7,dt)
    camera.position.set(0,1.53+.09*lean,1.95+.34*lean)
    target.position.set(0,camera.position.y-2.3*Math.tan(.25+.48*lean),camera.position.z+2.3)
    car.position.y=height
    topper.rotation.y=.131*Math.sin(t*.83)
  }
  update(0,0,false,false)
  return {update,camera,target,motion}
}

// Parametric surfaces share the same sheer line for the shell, deck, and rails.
function patch(g,n,m,point,c) {
  const pos=[],indices=[]
  for(let i=0;i<=n;i++) for(let j=0;j<=m;j++) {
    pos.push(...point(i/n,j/m))
    if(i<n&&j<m) {
      const a=i*(m+1)+j,b=a+m+1
      indices.push(a,b,a+1,b,b+1,a+1)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  shape(g,geo,c,0,0,0)
}
const beam=u=>1.536*(1-.49*Math.abs(u)**3-.49*u**8)
const rim=u=>2.682+.655*u**2+1.11*u**6
const keel=u=>1.113+.655*u**2+2.204*u**6
const shell=(u,a)=>[4.81*u,rim(u)-(rim(u)-keel(u))*Math.cos(a),beam(u)*Math.sin(a)]

function hull(g) {
  patch(g,52,24,(f,h)=>shell(2*f-1,(h-.5)*Math.PI),fade(0xf8b1c5,ivory,1.11,2.66))
  patch(g,50,2,(f,h)=>{
    const u=2*f-1
    return [4.81*u,rim(u)-.627*(1-u**6),beam(u)*(1-2*h)*.929]
  },fade(0xe99975,lemon,2.04,3.58))
  for(const s of [-1,1]) {
    const strip=(ang,thickness,c)=>pipe(g,Array.from({length:33},(_,i)=>shell(i/16-1,s*ang)),thickness,c,44)
    strip(Math.PI*.5,.094,gilt)
    strip(1.368,.057,blush)
    strip(1.293,.026,gilt)
    strip(.79,.053,gilt)
    strip(.909,.042,aqua)
    patch(g,40,1,(f,h)=>{
      const u=2*f-1, a=s>0?h:1-h
      return [4.81*u,rim(u)-.631*(1-u**6)*a,s*beam(u)*(1-.08*a)]
    },fade(0xe99e74,lemon,2.068,2.658))
    for(let i=0;i<32;i++) {
      const a=i/16-.953125
      const [x,y,z]=shell(a,1.12*s)
      bulb(g,x,y,z,.055)
    }
  }
  // Gold scroll over the stern and a pair of pearl swan wings.
  const curl=[]
  for(let i=0;i<=28;i++) {
    const a=TAU*i/22,r=.496-.011*i
    curl.push([4.929-r*Math.cos(a),4.164+r*Math.sin(a),0])
  }
  pipe(g,curl,.133,gilt,36,metal,10)
  round(g,4.95,4.13,0,.398,.401,.158,ivory,16)
  for(const s of [-1,1]){
    for(let i=0;i<4;i++) {
      const f=round(g,-3.439+i*.091,3.01-.21*i,s*(1.022+.027*i),1.025-i*.073,.264,.173,ivory,16)
      f.rotation.set(0,-s*.357,.524-.114*i)
      const h=round(g,3.77-i*.058,3.015-.18*i,s*.826,.794-i*.09,.192,.143,ivory,14)
      h.rotation.set(0,s*.61,.561-.109*i)
    }
  }
}

function swanNeck(g) {
  // Sweep the neck in a vertical plane while gradually reducing its radius.
  const curve=new T.CatmullRomCurve3([
    vec(-4.053,3.148,0),vec(-4.429,3.953,0),vec(-4.626,4.638,0),
    vec(-4.091,5.657,0),vec(-3.954,6.228,0),vec(-4.222,6.589,0),vec(-4.635,6.535,0)
  ])
  patch(g,36,18,(f,h)=>{
    const p=curve.getPoint(f),d=curve.getTangent(f),a=-h*TAU,r=.305+.478*(1-f)**4+.141*f**7
    return [p.x-d.y*r*Math.cos(a),p.y+d.x*r*Math.cos(a),r*Math.sin(a)]
  },fade(0xffc8db,ivory,3.21,4.382))
  const collar=anchor(g,-4.525,4.18,0)
  collar.rotation.z=.404
  drum(collar,0,0,0,.486,.217,aqua,28,china,.533)
  hoop(collar,0,.104,0,.487,.037,gilt,28)
  hoop(collar,0,-.104,0,.531,.037,gilt,28)
  const jewel=anchor(collar,.511,0,0)
  jewel.rotation.y=Math.PI/2
  round(jewel,0,0,.024,.214,.207,.059,gilt,16,metal)
  round(jewel,0,0,.071,.162,.162,.061,blush,16)
  star(jewel,0,0,.142,.124,.025,ivory,.15,light)
  for(let i=0;i<18;i++) {
    const a=TAU*i/18
    bulb(collar,.517*Math.sin(a),0,.517*Math.cos(a),.037)
  }
  const head=anchor(g,-4.475,6.579,0)
  head.rotation.z=.252
  round(head,0,0,0,.675,.55,.476,ivory,24)
  round(head,-.521,-.054,0,.24,.208,.323,0x713d52,16)
  round(head,-.865,-.128,0,.482,.133,.269,0xffab36,18).rotation.z=.157
  round(head,-.864,-.224,0,.419,.054,.232,0xed7745,16).rotation.z=.173
  for(const s of [-1,1]){
    round(head,-.292,.026,.421*s,.097,.121,.066,0x53394c,14)
    round(head,-.324,.077,.479*s,.028,.028,.019,ivory,8,light)
    round(head,-.177,-.177,.438*s,.114,.067,.028,blush,10)
    round(head,-.885,-.073,.241*s,.046,.023,.016,0x993f4e,8)
  }
  const crown=anchor(head,.101,.522,0)
  drum(crown,0,.069,0,.214,.156,lemon,18,metal,.178)
  hoop(crown,0,.018,0,.195,.027,gilt,18)
  for(let i=0;i<5;i++){
    const p=anchor(crown)
    p.rotation.y=TAU*i/5
    drum(p,0,.177,.171,.007,.208,lemon,7,metal,.1)
    bulb(p,0,.289,.175,.039)
  }
}

function bench(g,x,i) {
  const h=rim(x/4.81)
  const p=anchor(g,x,h,0)
  const paint=i%2?aqua:blush
  block(p,0,-.402,0,.693,.444,2.339,0xe8a17d)
  round(p,0,-.16,0,.48,.153,1.227,paint,18)
  block(p,.288,-.006,0,.135,.622,2.107,gilt,metal).rotation.z=-.098
  round(p,.355,.085,0,.092,.305,1.152,ivory,16)
  round(p,.307,.333,0,.164,.264,1.278,paint,18)
  for(const s of [-1,1]){
    block(p,.176,.122,s*1.115,.093,.694,.102,lemon,metal).rotation.z=-.098
    round(p,.122,.185,s*.509,.123,.314,.517,icing,14)
    pipe(p,[[.229,.099,1.069*s],[-.366,.173,1.068*s],[-.736,.36,1.085*s],
      [-.736,.47,1.085*s]],.059,gilt,12)
    const m=anchor(p,-.041,.099,beam(x/4.81)*s)
    if(s<0)m.rotation.y=Math.PI
    round(m,0,.045,0,.356,.376,.104,ivory,16)
    for(const face of [-1,1]){
      hoop(m,0,.056,.084*face,.278,.059,gilt,24,false)
      round(m,0,.058,.101*face,.213,.225,.085,paint,12)
      bulb(m,-.064,.134,.179*face,.048)
    }
  }
  link(p,[-.737,.472,-1.085],[-.737,.472,1.085],.057,gilt)
  for(const s of [-1,1]){
    link(p,[-.737,.472,.143*s],[-.737,.472,.913*s],.079,paint,china)
    round(p,-.737,.472,1.085*s,.087,.087,.087,lemon,10,metal)
  }
}

export function buildShip(scene,x,y,z) {
  const base=anchor(scene,x,y,z)
  base.rotation.y=.306
  const support=anchor(base)
  const height=9.738
  dais(support,5.844,mauve)
  // Candy-striped trestles stand outside the hull's whole swept volume.
  for(const s of [-1,1]){
    for(const f of [-1,1]){
      const a=[4.433*s,.43,2.811*f],b=[0,height,2.337*f]
      const p=anchor(support,...a)
      p.quaternion.setFromUnitVectors(up,vec(...b).sub(vec(...a)).normalize())
      const len=vec(...a).distanceTo(vec(...b))
      block(p,0,len*.5,0,.596,len,.557,ivory)
      block(p,0,len*.5,.285*f,.347,len,.041,f>0?blush:aqua)
      for(const side of [-1,1])link(p,[side*.269,.116,.268*f],[side*.269,len,.268*f],.042,gilt)
      for(let i=0;i<17;i++)bulb(p,0,i*.538+.913,.313*f,.069)
      drum(support,a[0],.706,a[2],.412,.545,blush,20,china,.628)
      hoop(support,a[0],.491,a[2],.591,.062,gilt,20)
      const foot=anchor(support,a[0],.726,a[2]+.331*f)
      hoop(foot,0,0,0,.385,.075,gilt,28,false)
      round(foot,0,0,0,.35,.35,.079,ivory)
      round(foot,0,0,.056*f,.206,.206,.083,rose)
    }
    const hub=anchor(support,0,height,2.549*s)
    if(s<0)hub.rotation.y=Math.PI
    drum(hub,0,0,0,.806,.32,gilt,48,metal).rotation.x=Math.PI/2
    round(hub,0,0,.145,.736,.736,.158,blush,24)
    hoop(hub,0,0,.218,.686,.051,lemon,36,false)
    for(let i=0;i<15;i++){
      const a=i*TAU/15
      bulb(hub,.68*Math.cos(a),.68*Math.sin(a),.273,.058)
    }
    star(hub,0,0,.324,.526,.117,ivory,.169)
  }
  link(support,[0,height,-2.567],[0,height,2.567],.316,gilt,metal,.316,24)
  bake(support)

  const axle=anchor(base,0,height,0)
  const g=anchor(axle,0,-height,0)
  hull(g)
  swanNeck(g)
  for(let i=0;i<4;i++)bench(g,(i-1.5)*1.469,i)
  for(const s of [-1,1]) {
    for(const f of [-1,1]){
      const a=[f*2.891,2.941,s*1.389],b=[0,height,s*1.456]
      link(g,a,b,.072,gilt)
      for(let i=0;i<4;i++){
        const [u,v,w]=a.map((x,j)=>x+(b[j]-x)*i*.251)
        round(g,u,v,w,.117,.148,.117,lemon,10,metal)
      }
      link(g,[0,height-2.19,s*1.432],[f*.942,height-2.19,s*1.432],.045,gilt)
    }
    drum(g,0,height,1.437*s,.466,.31,blush,24).rotation.x=Math.PI/2
  }
  bake(g)
  const camera=anchor(g,.631,4.121,.763)
  const target=anchor(g,-4.822,4.05,-2.18)
  let phase=.285,amplitude=.403
  function update(t,dt,active,action) {
    amplitude=damp(amplitude,active?(action?1.04:.629):.403,.943,dt)
    phase+=dt*Math.sqrt(9.81/6.841)*(1-amplitude**2/16)
    axle.rotation.z=amplitude*Math.sin(phase)
    // Riders naturally raise their eyes as the bow dips.
    target.position.y=4.05+1.28*Math.sin(axle.rotation.z)
  }
  update(0,0,false,false)
  return {update,camera,target}
}
