// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import {lightPaths} from './lamps.js?v=1'
import {stairOpenings,cutLanding} from './landings.js?v=1'
import {breeze} from './breeze.js?v=1'
import * as T from '../../vendor/three.module.min.js?v=1'
import {V,PI,TAU,sin,cos,hypot,kit,up,islands,rides,bridges,seed,gold,cream,pink} from './park.js?v=1'
import {buildGarden} from './garden.js?v=1'
import {finishRide} from './finishes.js?v=1'

// Independent planting seed keeps the existing garden layout.
const random=seed(1226466503)
const treadPink=0xffd5d9
function meadow(scene,clock,evening){
  const rings=[],paths=[]
  const ring=(x,z,a,b=a)=>rings.push({x,z,a,b})
  function curve(...points){
    const segments=[]
    paths.push(segments)
    const line=new T.CatmullRomCurve3(points.map(([x,z])=>V(x,0,z)))
    const samples=line.getPoints(Math.ceil(line.getLength()/.35))
    samples.slice(1).forEach((p,i)=>{
      const {x,z}=samples[i],dx=p.x-x,dz=p.z-z
      segments.push({x,z,dx,dz,inv:1/(dx*dx+dz*dz)})
    })
  }
  ring(-12.7,20.2,7.78);ring(4,12.9,6.8)
  ring(11.8,23.5,8.3,6.06)
  curve([-2,34.8],[-1.7,29.3],[-3.9,25.2],[-3,20],[-1.8,16],[-4,11.4],[-3.9,5])
  curve([-12.8,13],[-10,10],[-5.1,11.2],[-2.5,11.9])
  curve([-8,26.4],[-4,25.1],[.4,26.3],[4.5,26.1])
  curve([-5,19.4],[-1.9,19.1],[1.4,19.1],[6.3,18.98])
  curve([10.7,12.6],[14,13],[16.7,11.3],[17.9,9])
  curve([18,10.4],[16.9,13.5],[18.4,16],[18,19.5])
  ring(-16,-2.5,7.88);ring(21,-.4,7.53)
  ring(-22,-22,9.13,7.29);ring(27,-17.8,5.43,5.07)
  ring(4,-23,12,9.32)
  curve([4,-19],[4,-13.48],[6.7,-12])
  curve([-6.9,0],[-2.3,-.1],[-.24,-1.7],[.6,-6.1])
  curve([-1.4,2.9],[-1.6,-.8])
  // Interpolate distance, not colour, to keep the curved borders smooth.
  // Round junctions between whole paths, never between samples of one curve.
  function join(a,b){
    const radius=1.42
    const blend=Math.max(0,radius-Math.abs(a-b))
    return Math.min(a,b)-blend*blend/(4*radius)
  }
  function distance(x,z){
    let d=4
    for(const r of rings){
      const u=(x-r.x)/r.a,v=(z-r.z)/r.b
      const len=Math.sqrt(u*u+v*v)
      if(len>.001)d=join(d,Math.abs(len-1)*len/Math.hypot(u/r.a,v/r.b))
    }
    for(const segments of paths){
      let squared=16
      for(const e of segments){
        const u=x-e.x,v=z-e.z
        if(Math.abs(u)>4.4||Math.abs(v)>4.4)continue
        const t=Math.max(0,Math.min(1,(u*e.dx+v*e.dz)*e.inv))
        squared=Math.min(squared,(u-t*e.dx)**2+(v-t*e.dz)**2)
      }
      if(squared<16)d=join(d,Math.sqrt(squared))
    }
    return d
  }
  const grassRand=seed(675),blades=[],tones=[]
  function tuft(x,y,z){
    const h=.048+.065*grassRand(),tone=.72+.46*grassRand()
    for(let i=0;i<4;i++){
      const angle=TAU*grassRand(),dx=cos(angle),dz=sin(angle)
      const w=.014+.014*grassRand(),height=h*(.53+.55*grassRand())
      const bx=x+dx*.027,bz=z+dz*.027
      blades.push(bx-w*dz,y-.025,bz+w*dx,bx+w*dz,y-.025,bz-w*dx,bx+dx*h*.5,y+height,bz+dz*h*.5)
      tones.push(.24,.42,.10,.29,.46,.13,.63*tone,.86*tone,.35*tone)
    }
  }
  // Staggered paving with a narrow bevel. Wrap the half bricks at the seam.
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=768
  const ctx=sheet.getContext('2d'),stoneRand=seed(88)
  ctx.fillStyle='#a28f9a';ctx.fillRect(0,0,768,768)
  for(let row=0;row<8;row++)for(let col=0;col<6;col++){
    const x=128*col+64*(row%2),y=96*row
    const fill=['#efdfe2','#e7ebf2','#ede9e7','#e8d9dc','#edeeea'][Math.floor(stoneRand()*5)]
    const bevel=ctx.createLinearGradient(0,y,0,y+96)
    bevel.addColorStop(0,'#fffdf6');bevel.addColorStop(.065,fill)
    bevel.addColorStop(.93,fill);bevel.addColorStop(1,'#c4abb1')
    ctx.fillStyle=bevel
    for(const left of [x,x-768]){
      ctx.beginPath();ctx.roundRect(left+1,y+1,126,94,7);ctx.fill()
      ctx.strokeStyle='#fff4e9';ctx.lineWidth=1.25;ctx.stroke()
    }
  }
  const paving=new T.CanvasTexture(sheet)
  paving.wrapS=paving.wrapT=T.RepeatWrapping
  paving.anisotropy=8
  const mat=new T.MeshLambertMaterial({vertexColors:true}),surfaces=[]
  mat.onBeforeCompile=shader=>{
    shader.uniforms.paving={value:paving}
    shader.vertexShader='attribute float pathDistance; varying float road; varying vec2 paveUV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nroad=pathDistance; paveUV=position.xz/5.76;')
    shader.uniforms.evening=evening
    shader.uniforms.tread={value:new T.Color(treadPink)}
    shader.uniforms.borderTint={value:new T.Color(cream)}
    shader.fragmentShader='uniform sampler2D paving; varying vec2 paveUV; uniform float evening; uniform vec3 tread,borderTint; varying float road;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
        float aa=clamp(fwidth(road)*.6,.012,.18);
        float relief=mix(1.32,.19,smoothstep(6.,60.,length(vViewPosition)));
        vec3 tile=tread*(1.+relief*(texture2D(paving,paveUV).rgb-vec3(.92,.88,.89)));
        vec3 path=mix(tile,borderTint,smoothstep(1.273-aa,1.273+aa,road));
        path*=1.-.075*smoothstep(1.19,1.275,road)+.106*smoothstep(1.275,1.32,road);
        vec3 grass=mix(vec3(.356,.646,.37),vec3(.325,.79,.52),evening)*(.76+.24*smoothstep(1.35,1.62,road));
        diffuseColor.rgb=mix(path,grass,smoothstep(1.35-aa,1.35+aa,road));
        #include <color_fragment>`)
  }
  // Fade the skirt below the rim into the cloud bank. Writing a hard
  // depth there would slice through the drifting, translucent wisps.
  const skirt=new T.CylinderGeometry(.998,.84,1.48,88,4,true)
  const pos=skirt.attributes.position, fade=new Float32Array(4*pos.count)
  for(let i=0;i<pos.count;i++){
    const v=skirt.attributes.uv.getY(i)
    fade.set([1,.64+.22*v,.79+.12*v,1-(1-v)**1.7],4*i)
  }
  skirt.setAttribute('color',new T.BufferAttribute(fade,4))
  const porcelain=new T.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false})
  for(const [index,[x,y,z,a,b]] of islands.entries()){
    const clearance=stairOpenings(index)
    const geo=new T.RingGeometry(0,1,Math.max(112,Math.ceil(TAU*a/.29)),Math.ceil(a/.28))
    geo.rotateX(-PI/2);geo.scale(a,1,b);geo.translate(x,y,z)
    const p=geo.attributes.position
    const dist=new Float32Array(p.count),colors=new Float32Array(3*p.count)
    const objects=rides.filter(r=>r.y===y)
    for(let i=0;i<p.count;i++){
      const px=p.getX(i),pz=p.getZ(i)
      dist[i]=distance(px,pz)
      let shade=1
      for(const r of objects){
        const dx=(px-r.x)/r.r,dz=(pz-r.z)/r.r
        const radius=r.id==='lake'?hypot(dx/1.15,dz/.8):r.id==='coaster'?hypot(dx/1.13,dz/2.17):hypot(dx,dz)
        shade*=.57+.43*T.MathUtils.smoothstep(radius,.61,1.12)
      }
      // Keep platforms, the lake and both waterfall lips level.
      const clear=T.MathUtils.smoothstep(shade,.71,.96)
      const outlet=(y===0&&pz>26&&Math.abs(px-11.8)<3.6)||(y===9.4&&pz>-18&&Math.abs(px-.65)<2.8)
      const lawn=outlet?0:clear*T.MathUtils.smoothstep(dist[i],1.18,1.67)
      const roll=sin(px*1.83+pz)*cos(pz*2.22-px*.71)
      const jitter=grassRand()-.5
      const rise=lawn*(.085+.026*roll+.021*jitter)
      p.setY(i,y+rise)
      shade*=1+lawn*(.095*roll+.14*jitter)
      if(lawn>.96&&grassRand()<.48*Math.min(1,hypot((px-x)/a,(pz-z)/b)*1.45)&&clearance(px,pz)>.08)
        tuft(px+grassRand()*.12-.06,y+rise,pz+grassRand()*.12-.06)
      colors.fill(shade,3*i,3*i+3)
    }
    geo.computeVertexNormals()
    geo.setAttribute('pathDistance',new T.BufferAttribute(dist,1))
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    const m=new T.Mesh(cutLanding(geo,clearance),mat)
    m.receiveShadow=true;scene.add(m);surfaces.push(m)
    // A shallow opaque underside blocks the reverse side of the flower beds.
    const shell=new T.SphereGeometry(1,88,12,0,TAU,PI/2,PI/2)
    shell.scale(a*.993,1.24,b*.993).translate(x,y-.05,z)
    scene.add(new T.Mesh(shell,new T.MeshLambertMaterial({color:0xffd3e4})))
    const side=skirt.clone().scale(a,1,b).translate(x,y-.751,z)
    const under=new T.Mesh(cutLanding(side,clearance),porcelain)
    under.renderOrder=-102
    scene.add(under)
    for(const [dy,r,c] of [[.096,.109,cream],[.214,.045,gold]]){
      const lip=new T.TorusGeometry(1,r/a,6,256).rotateX(PI/2).scale(a,a,b).translate(x,y-dy,z)
      const edge=new T.Mesh(cutLanding(lip,clearance),new T.MeshStandardMaterial({color:c,roughness:.61,transparent:true,depthWrite:false}))
      edge.renderOrder=-101.5
      scene.add(edge)
    }
  }
  const turf=new T.BufferGeometry()
  turf.setAttribute('position',new T.Float32BufferAttribute(blades,3))
  turf.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  const normals=new Float32Array(blades.length)
  for(let i=1;i<normals.length;i+=3)normals[i]=1
  turf.setAttribute('normal',new T.BufferAttribute(normals,3))
  const grass=new T.Mesh(turf,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  // Both sides of a thin blade receive transmitted skylight.
  grass.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;")
  }
  const roots=new Float32Array(blades.length/3)
  for(let i=0;i<roots.length;i+=3)roots.fill(blades[i*3+1],i,i+3)
  turf.setAttribute('rootHeight',new T.BufferAttribute(roots,1))
  breeze(grass.material,clock,true)
  grass.receiveShadow=true
  scene.add(grass)
  return {surfaces,grass}
}

export function makeLand(scene){
  const clock={value:0},evening={value:0},{surfaces:grounds,grass}=meadow(scene,clock,evening)
  const kit1=kit(),{slab,bar,ball,put}=kit1
  const add=(p,y)=>p.clone().addScaledVector(up,y)
  const lamps=[]
  const lathe=(points,n=20)=>new T.LatheGeometry(points.map(([r,h])=>new T.Vector2(r,h)),n)
  const unit=V(1,1,1)
  const plinth=lathe([[.129,0],[.154,.035],[.154,.078],[.126,.105],
    [.108,.298],[.09,.361],[.083,.76],[.102,.9],[.13,.947],[.135,1.063],[.07,1.139],[0,1.139]],12)
  const collar=lathe([[.092,-.048],[.139,-.035],[.153,-.014],[.153,.018],[.14,.033],[.093,.046]],12)
  const cap=lathe([[0,3.1],[.326,3.1],[.306,3.159],[.2,3.193],[.156,3.285],[.078,3.318],[0,3.325]],24)
  const stem=lathe([[.135,1.085],[.128,1.24],[.082,1.306],[.061,1.364],
    [.05,2.283],[.107,2.39],[.107,2.481],[.17,2.55],[0,2.55]])
  const rim=new T.TorusGeometry(1,.085,6,24).rotateX(PI/2)
  const pearl=new T.SphereGeometry(1,18,12)
  const brass=0xe9ab64
  function post(p,lamp=false){
    put(plinth,p,unit,cream)
    for(const [h,c] of [[.137,pink],[.208,brass],[.985,brass],[1.063,cream]])put(collar,add(p,h),unit,c)
    if(!lamp){
      put(pearl,add(p,1.209),V(.131,.136,.131),gold)
      return
    }
    put(stem,p,unit,brass)
    const p0=add(p,2.86)
    lamps.push(p0)
    for(let i=0;i<6;i++){
      const d=V(sin(i*TAU/6),0,cos(i*TAU/6))
      bar(add(p,2.54).addScaledVector(d,.15),add(p,3.104).addScaledVector(d,.277),.016,brass)
      ball(add(p,3.101).addScaledVector(d,.288),V(.027,.053,.027),gold)
    }
    for(const [h,r] of [[2.417,.111],[2.55,.16],[3.09,.309],[3.142,.31],[3.293,.154]])
      put(rim,add(p,h),V(r,r,r),gold)
    put(cap,p,unit,0xe7859f)
    put(pearl,add(p,3.376),V(.067,.1,.067),gold)
  }
  const raised=(p,h)=>add(p,h)
  let railCount=0
  function rail(a,b,finial=false){
    railCount++
    bar(raised(a,.15),raised(b,.15),.08,cream)
    bar(raised(a,.98),raised(b,.98),.077,cream)
    bar(raised(a,1.05),raised(b,1.05),.042,gold)
    if(finial)post(a)
    else bar(a,add(a,.99),.048,0xfff4ec)
  }
  const landings=[]
  for(const {w,path,dy,i:from,j:to} of bridges){
    const n=Math.ceil(path.getLength()/.321)
    function edge(t,dir){const d=path.getTangent(t);return path.getPoint(t).addScaledVector(V(-d.z,0,d.x).normalize(),dir*w)}
    for(let i=0;i<n;i++){
      const t=(i+.5)/n,p=path.getPoint(t),d=path.getTangent(t)
      const angle=Math.atan2(d.x,d.z)
      // The top tread finishes flush with the landing. Raise the last
      // riser to the floor rather than leaving a slot below the platform.
      if(dy&&(dy>0?i===n-1:i===0))p.y=path.getPoint(dy>0?1:0).y-.022
      const s=path.getPoint(i/n),e=path.getPoint((i+1)/n)
      const len=hypot(e.x-s.x,e.z-s.z)
      slab(add(p,-.245),V(w*2+.27,.48,len+.159),angle,0xf4abb5)
      slab(add(p,-.044),V(w*2+.19,.14,len+.113),angle,cream)
      slab(add(p,.028),V(w*1.64,.038,len+.01),angle,treadPink)
      for(const sign of [-1,1])rail(edge(i/n,sign),edge((i+1)/n,sign),i%7===0&&i!==0)
    }
    for(const t of [0,1]){
      const p=path.getPoint(t)
      landings.push(p)
      if(dy&&(dy>0?t===1:t===0)){
        const d=path.getTangent(t),angle=Math.atan2(d.x,d.z)
        slab(add(p,-.196),V(2*w+.23,.38,.27),angle,cream)
        // Close the exposed sides of the stairwell up to the curved island rim.
        const [cx,level,cz,rx,rz]=islands[t?to:from]
        for(const sign of [-1,1]){
          for(let k=0;k<n;k++){
            const u=t?1-(k+.5)/n:(k+.5)/n
            const q=edge(u,sign*(1+.065/w))
            if(((q.x-cx)/rx)**2+((q.z-cz)/rz)**2>1.005)break
            const tangent=path.getTangent(u),h=level-q.y+.18
            const next=t?n-k-1:k
            const span=edge(next/n,sign).distanceTo(edge((next+1)/n,sign))
            q.y=level-h*.5-.009
            slab(q,V(.135,h,span+.035),Math.atan2(tangent.x,tangent.z),0xffddda)
          }
        }
      }
      for(const s of [-1,1])post(edge(t,s),s===1&&path.getLength()>4.2)
    }
  }
  const beds=[]
  for(const [index,[x,y,z,a,b]] of islands.entries()){
    const rim=(t,at)=>V(x+sin(t)*(a-at),y,z+cos(t)*(b-at))
    const blocked=p=>landings.some(q=>p.distanceTo(q)<2.32)||
      (index===0&&p.z>29.5&&((p.x>6&&p.x<16)||Math.abs(p.x+2)<2.5))||
      (index===4&&p.z>-15&&Math.abs(p.x-1)<3)
    const count=Math.round(PI*(a+b)/.455)
    for(let j=0;j<count;j++){
      const p=rim(TAU*j/count,.32),q=rim(TAU*(j+1)/count,.32)
      if(blocked(p)||blocked(q))continue
      if(index!==0||p.z<24||p.x<-14)rail(p,q,j%10===0)
      if(j%3===1&&index!==6){
        const t=TAU*j/count
        const s=.88+random()*.9
        const b=rim(t,index===0&&p.z>23?.73+random()*.59:.32+random()*.48)
        beds.push([b,s,j%15<5?1:j%9<5?0:2])
      }
    }
  }
  for(const [x,z,s] of [[-6.7,12,1.77],[-7,12.65,1.29],[-7.35,11.8,1.38],[1,24.6,1.36],[.3,24.5,.9],[1.2,25.3,1.23],[-6.3,29,1.92],[-7.1,29,1.52],[-5.1,29,1.51],[-4.2,28.75,.72],[7.23,29.76,1.24],[17,27,2.1],[17.7,26.2,1.4],[18.3,25.1,2.1],[19,24.4,1.9],[13.1,16.35,1.56],[12,16.56,1.08],[11.2,16.3,1.26],[12,10.5,1.57],[13,10.2,1.17],[-.6,21,1.01],[-1.2,21.2,1.13]]){
    beds.push([V(x,0,z),s,random()<.38?1:0])
  }
  for(let i=-10;i<=10;i++)if(Math.abs(i)>1.8)beds.push([V(4+i,9.4,-16.73+random()*.45),1.2+random()*.62,i%4===0?1:0])
  for(const [x,z] of [[-4.05,28.5],[1,21.35],[-6.75,13.22],[11.3,16.25],[18.5,24.1],[12.55,10.26]])post(V(x,0,z),true)
  // Short, open garden borders follow the lawn, leaving the junctions free.
  function border(points,n){
    const path=new T.CatmullRomCurve3(points.map(([x,z])=>V(x,0,z)))
    const scale=.75, base=.066
    const white=0xfff8eb
    for(let i=0;i<=n;i++){
      const p=path.getPointAt(i/n),d=path.getTangentAt(i/n)
      const major=i%3===0,h=base+scale*((major?.49:.382)-base)
      const yaw=Math.atan2(-d.z,d.x)
      slab(add(p,h/2),V(scale*(major?.097:.08),h,.069*scale),yaw,white)
      ball(add(p,h),scale*(major?.074:.042),major?0xffd593:white)
      if(major)bar(add(p,h-.072*scale),add(p,h-.045*scale),.068*scale,gold)
      if(i<n){
        const q=path.getPointAt((i+1)/n)
        for(const y of [.17,.319])bar(add(p,base+(y-base)*scale),add(q,base+(y-base)*scale),.029*scale,white)
      }
      if(i===3){
        const knot=add(p,base+(.355-base)*scale).add(V(-d.z,0,d.x).multiplyScalar(.068*scale))
        for(const side of [-1,1]){
          const loop=knot.clone().addScaledVector(d,.092*side*scale)
          put(smallBow,add(loop,.016*scale),V(.098,.072,.04).multiplyScalar(scale),0xff98bd,new T.Quaternion().setFromAxisAngle(up,yaw))
          bar(knot,add(loop,-.129*scale),.024*scale,0xff84ac)
        }
        ball(knot,.055*scale,0xff749f)
      }
    }
  }
  const smallBow=new T.SphereGeometry(1,12,8)
  border([[-2.02,22.48],[-2.06,23.17],[-1.7,23.79],[-.91,24.26],[-.13,24.38]],9)
  border([[-7.03,28.22],[-5.86,27.67],[-4.73,27.6],[-3.93,28.22]],9)
  border([[-.04,29.35],[-.12,28.48],[.3,28.08],[1.37,27.99],[2.46,28.07]],9)
  const pebble=new T.SphereGeometry(1,16,10)
  for(const [start,end] of [[.52,1.23],[2.24,2.95],[3.41,4.28],[5.04,5.72]]){
    const count=Math.ceil((end-start)*10)
    for(let i=0;i<count;i++){
      const a=start+(end-start)*(i+.5)/count
      const yaw=Math.atan2(5.32*sin(a),7.48*cos(a))
      const len=hypot(7.48*cos(a),5.32*sin(a))*(end-start)/count
      put(pebble,V(11.8+7.48*sin(a),.092,23.5+5.32*cos(a)),V(len*.54,.14+.014*sin(13*a),.174),
        [0xffedd9,0xfff6e9,0xffdfcf][i%3],new T.Quaternion().setFromAxisAngle(up,yaw))
    }
  }
  const firstFixture=scene.children.length,lampLevel={value:0}
  kit1.finish(scene,finishRide(new T.MeshStandardMaterial({roughness:.68})))
  lightPaths([...grounds,grass],scene.children.slice(firstFixture),lamps,lampLevel)
  // A single batch of frosted panes. The glass narrows beneath each rib
  // and glows more warmly just above the lamp's brass socket.
  const pane=lathe([[.14,-.32],[.157,-.237],[.181,-.104],[.222,.066],[.249,.233]],24)
  const shades=[0xffad61,0xffd78b,0xfff4c2,0xfff9df,0xffda97].map(c=>new T.Color(c))
  const tint=new Float32Array(pane.attributes.position.count*3)
  for(let j=0;j<tint.length/3;j++)shades[j%shades.length].toArray(tint,3*j)
  pane.setAttribute('color',new T.BufferAttribute(tint,3))
  const glass=new T.InstancedMesh(pane,new T.MeshBasicMaterial({vertexColors:true}),lamps.length)
  lamps.forEach((p,i)=>glass.setMatrixAt(i,new T.Matrix4().makeTranslation(p.x,p.y,p.z)))
  scene.add(glass)
  const glow=document.createElement('canvas');glow.width=glow.height=96
  const c=glow.getContext('2d'),bg=c.createRadialGradient(48,48,0,48,48,48)
  bg.addColorStop(0,'#fffddd');bg.addColorStop(.17,'#ffcf8777');bg.addColorStop(.46,'#ffab5425');bg.addColorStop(1,'#ffa04700')
  c.fillStyle=bg;c.fillRect(0,0,96,96)
  const light=new T.SpriteMaterial({map:new T.CanvasTexture(glow),depthWrite:false,blending:T.AdditiveBlending,opacity:.65})
  for(const p of lamps){
    const s=new T.Sprite(light);s.position.copy(p);s.scale.setScalar(2.8);s.renderOrder=-101;scene.add(s)
  }
  const garden=buildGarden(scene,beds,clock)
  // 0.2.47: 多回几个只读统计 (beds/rails/lamps/landings + terrain 顶点数), 给 town.js 的 state() / 探针用; 视觉/行为一字不改
  return {grounds,garden,beds:beds.length,rails:railCount,lamps:lamps.length,landings:landings.length,lampsPos:lamps,
    update(t,n,reduced,s){lampLevel.value=Math.max(0,n-.37*s)**2;evening.value=s;clock.value=reduced?0:t;garden.update(t,n);light.opacity=.25+.66*n}}
}
