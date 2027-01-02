import {halos} from './halos.js?v=1'
import {finishRide} from './finishes.js?v=1'
import {RoundedBoxGeometry} from './addons/RoundedBoxGeometry.js?v=1'
import * as T from '../../vendor/three.module.min.js?v=1'

const {PI, sin, cos, pow} = Math, TAU=2*PI
const cream=0xfff6e5, snow=0xfffdf6, gilt=0xf5bc72, honey=0xd48b54, pale=0xffda94,
  rose=0xff8ab0, blush=0xffbdd4, ribbon=0xe5678e,
  aqua=0x9bdbf5, sky=0x76b5de, ice=0xd0f2ff, lavender=0xcab0ff,
  plum=0x633c51, light=0xfff5c9
const vec=(x,y,z)=>new T.Vector3(x,y,z)
const polar=(r,y,a)=>[r*sin(a),y,r*cos(a)]
const around=(n,fn)=>{for(let i=0;i<n;i++)fn(i*TAU/n,i)}
const points=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
const porcelain=finishRide(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.6}))
const canvas=finishRide(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}),true)
const luminous=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
const cube=new T.BoxGeometry(), bead=new T.IcosahedronGeometry(1,0)
const sphere=new T.SphereGeometry(1,10,7), small=new T.SphereGeometry(1,7,5)
const transform=(x,y,z,ry=0,rz=0,rx=0)=>new T.Matrix4().makeRotationFromEuler(
  new T.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)
function attach(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}
function view(parent,eye,sight) {
  return {camera:attach(parent,...eye),target:attach(parent,...sight)}
}

// Keep a single indexed, vertex-coloured shell for each independently moving piece.
class Enamel {
  constructor(){
    this.frame=new T.Matrix4()
    this.batches=new Map()
    this.haloCenters=[]
  }
  local(x,y,z,a,fn,rz=0,rx=0){
    const save=this.frame
    this.frame=save.clone().multiply(transform(x,y,z,a,rz,rx))
    fn()
    this.frame=save
  }
  add(geo,c,m,mat=porcelain){
    if(!this.batches.has(mat))this.batches.set(mat,{pos:[],norm:[],colors:[],idx:[]})
    const b=this.batches.get(mat), n0=b.pos.length/3, tmp=new T.Vector3()
    const tr=m?this.frame.clone().multiply(m):this.frame
    const normals=new T.Matrix3().getNormalMatrix(tr)
    const {position,normal,color}=geo.attributes
    const tint=new T.Color(c)
    for(let i=0;i<position.count;i++) {
      tmp.fromBufferAttribute(position,i).applyMatrix4(tr)
      b.pos.push(tmp.x,tmp.y,tmp.z)
      tmp.fromBufferAttribute(normal,i).applyNormalMatrix(normals)
      b.norm.push(tmp.x,tmp.y,tmp.z)
      if(color)tint.fromBufferAttribute(color,i)
      b.colors.push(tint.r,tint.g,tint.b)
    }
    if(geo.index)for(const i of geo.index.array)b.idx.push(i+n0)
    else for(let i=0;i<position.count;i++)b.idx.push(i+n0)
  }
  finish(parent){
    for(const [material,b] of this.batches){
      const g=new T.BufferGeometry()
      for(const [attr,data] of [['position',b.pos],['normal',b.norm],['color',b.colors]])
        g.setAttribute(attr,new T.Float32BufferAttribute(data,3))
      g.setIndex(b.idx)
      const mesh=new T.Mesh(g,material)
      mesh.castShadow=mesh.receiveShadow=material!==luminous
      parent.add(mesh)
    }
    halos(parent,this.haloCenters)
    this.haloCenters=[]
    this.batches.clear()
  }
  oval(x,y,z,w,h,d,c,rz=0,ry=0,rx=0){
    this.add(Math.max(w,h,d)<.175?small:sphere,c,transform(x,y,z,ry,rz,rx).scale(vec(w,h,d)))
  }
  bulb(x,y,z,r=.07){
    this.haloCenters.push(...vec(x,y,z).applyMatrix4(this.frame).toArray())
    this.add(bead,light,transform(x,y,z).scale(vec(r,r,r)),luminous)
  }
  box(x,y,z,w,h,d,c,ry=0,rz=0,rx=0){
    this.add(cube,c,transform(x,y,z,ry,rz,rx).scale(vec(w,h,d)))
  }
  lathe(profile,c,n=48,x=0,z=0){
    this.add(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),n),c,transform(x,0,z))
  }
  disk(r,y,h,c,n=48,x=0,z=0){
    this.add(new T.CylinderGeometry(r,r,h,n),c,transform(x,y,z))
  }
  ring(r,y,thick,c,n=56,sides=6,x=0,z=0){
    this.add(new T.TorusGeometry(r,thick,sides,n),c,transform(x,y,z,0,0,PI/2))
  }
  rod(a,b,r,c,n=6,rEnd=r){
    const from=vec(...a),to=vec(...b),dir=to.clone().sub(from)
    const m=new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion().setFromUnitVectors(vec(0,1,0),dir.clone().normalize()))
    this.add(new T.CylinderGeometry(rEnd,r,dir.length(),n,1,true),c,m.setPosition(from.lerp(to,.5)))
  }
  pipe(path,r,c,steps=path.length*2,sides=6){
    const curve=new T.CatmullRomCurve3(path.map(p=>vec(...p)))
    const g=new T.TubeGeometry(curve,steps,1,sides)
    const pos=g.attributes.position, norm=g.attributes.normal
    for(let i=0;i<=steps;i++){
      const u=i/steps,center=curve.getPointAt(u)
      const scale=typeof r==='number'?r:r(u)
      for(let k=0;k<=sides;k++){
        const j=i*(sides+1)+k
        pos.setXYZ(j,center.x+scale*norm.getX(j),center.y+scale*norm.getY(j),center.z+scale*norm.getZ(j))
      }
    }
    this.add(g,c)
  }
  patch(n,m,point,tint,material=porcelain){
    const g=new T.BufferGeometry(),p=[],colors=[],idx=[]
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const u=i/n,v=j/m
      p.push(...point(u,v))
      const c=new T.Color(typeof tint==='function'?tint(u,v):tint)
      colors.push(c.r,c.g,c.b)
      if(j<m&&i<n) {
        const k=j*(n+1)+i
        idx.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1)
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.add(g,0xffffff,null,material)
  }
}

function dais(b,r,top,accent) {
  b.lathe([[r*.99,.01],[r,.07],[r,.16],[r*.97,.22],[r*.96,top-.05],[r*.95,top]],blush,72)
  b.ring(r,.13,.055,gilt,72)
  b.disk(r*.956,top-.052,.104,cream,72)
  b.ring(r*.951,top,.056,pale,72)
  b.ring(r*.9,top+.004,.044,accent,72)
  b.ring(r*.875,top+.011,.014,honey,72,4)
  around(64,a=>b.bulb(...polar(r*.976,top*.63,a),.061))
  around(32,a=>b.box(...polar(r*.923,top+.011,a),.12,.016,.12,gilt,a+PI*.25))
}

// A tucked canvas with gathered seams, rising tips and a second scalloped valance.
function crown(b,R,Y,H,wide){
  const n=wide?12:10, da=TAU/n
  const lip=(s)=>.26*cos(s*TAU)
  const drape=(u,v)=>{
    const r=R*(1-.945*v)
    const puff=sin(PI*u)*sin(PI*v)
    return [r+.075*puff,Y+H*(.41*v+.59*pow(v,3))+lip(u)*pow(1-v,3)+.18*puff]
  }
  const hem=u=>Y-1.16+.42*Math.sqrt(Math.max(0,sin(PI*u)))
  const seam=u=>Y+lip(u)
  around(n,(a,i)=>{
    const point=(u,v)=>polar(...drape(u,v),a+u*da)
    const panel=wide?(i%2?rose:blush):[aqua,blush,cream,rose,ice][i%5]
    b.patch(14,12,point,(u,v)=>{
      const c=new T.Color(panel)
      const edge=Math.min(u,1-u)
      return c.lerp(new T.Color(cream),.04+.09*sin(u*PI)+.12*v)
        .multiplyScalar(.89+.15*sin(u*PI)-.16*Math.exp(-edge*15))
    },canvas)
    b.pipe(points(9,v=>point(0,v)),.052,wide?cream:pale,12)
    b.patch(10,3,(u,v)=>polar(R-.10+.10*sin(PI*v),hem(u)*(1-v)+seam(u)*v,a+u*da),cream)
    b.patch(10,2,(u,v)=>polar(R+.016,hem(u)+.18+(seam(u)-hem(u)-.34)*v,a+u*da),
      wide?(i%2?ice:aqua):i%2?blush:ice)
    for(const [line,thick,material] of [[seam,.076,gilt],[hem,.065,gilt],[u=>hem(u)+.155,.037,pale],[u=>seam(u)-.15,.04,pale]])
      b.pipe(points(9,u=>polar(R+.018,line(u),a+u*da)),thick,material,12,5)
    const mid=a+da*.5
    b.oval(...polar(R+.03,seam(.5)+.075,mid),.19,.16,.095,gilt,0,mid)
    b.oval(...polar(R+.10,seam(.5)+.075,mid),.11,.10,.047,cream,0,mid)
    b.oval(...polar(R+.01,Y-.55,a),.26,.58,.16,gilt,0,a)
    b.oval(...polar(R+.12,Y-.53,a),.196,.482,.09,cream,0,a)
    b.oval(...polar(R+.19,Y-.53,a),.13,.30,.08,wide?rose:aqua,0,a)
    b.oval(...polar(R,Y+.33,a),.116,.18,.116,pale)
    b.bulb(...polar(R,Y+.48,a),.083)
    b.oval(...polar(R,Y-1.2,a),.10,.18,.10,gilt)
    for(let j=0;j<8;j++) {
      const u=(j+.5)/8
      b.bulb(...polar(R+.026,hem(u)-.062,a+u*da),.064)
    }
    const outer=polar(R-.16,Y-1.02,a),inner=polar(1.12,Y-.8,a)
    b.rod(inner,outer,.065,gilt)
    for(let j=0;j<5;j++){
      const u=j/5
      b.bulb(...polar(1.25+(R-1.34)*u,Y-.88-.22*u,a),.075)
    }
  })
  b.lathe([[0,Y-.78],[1.2,Y-.78],[R-.15,Y-.91],[R-.15,Y-.18]],blush,60)
  b.ring(R*.68,Y-.88,.056,pale)
  b.ring(1.42,Y-.80,.086,gilt)
  const top=Y+H
  b.lathe([[.86,top-.43],[.80,top-.24],[.67,top-.15],[.39,top+.09],[.10,top+.6]],cream,32)
  b.ring(.84,top-.4,.068,gilt)
  b.ring(.69,top-.2,.043,rose)
  b.ring(.36,top+.1,.067,gilt,32)
  b.oval(0,top+.53,0,.142,.21,.142,gilt)
  b.bulb(0,top+.7,0,.085)
}

function column(b,r,y,h,n=10){
  const s=h/5
  b.lathe([[r*1.4,y],[r*1.43,y+.21*s],[r*1.20,y+.34*s],[r,y+.66*s],
    [r,y+h-.63*s],[r*1.22,y+h-.38*s],[r*1.39,y+h-.31*s],[r*1.46,y+h]],cream)
  for(const j of [.18,.4,.64,4.41,4.63,4.8])
    b.ring((j===.18||j===4.8?1.4:j===.4||j===4.63?1.16:1.03)*r,y+s*j,.063,gilt,40)
  around(n,(a,i)=>{
    const da=TAU/n
    b.rod(polar(1.05*r,y+.6*s,a),polar(1.05*r,y+h-.55*s,a),.066,gilt)
    for(const [t,len] of [[.80,1.21],[2.25,1.9]]){
      b.local(...polar(r-.02,y+t*s,a+.5*da),a+.5*da,()=>{
        const w=.32*r,d=len*s
        b.box(0,d*.45,0,2*w,d*.9,.11,i%2?blush:ice)
        b.oval(0,d*.88,0,w,d*.15,.06,i%2?blush:ice)
        b.pipe([[-w,0,.075],[-w,d*.85,.075],[-.67*w,d,.075],[0,d*1.03,.075],[.67*w,d,.075],[w,d*.85,.075],[w,0,.075]],
          .038,pale,11,5)
        b.box(0,.05,.075,2*w,.06,.064,gilt)
        b.box(0,.47*d,.068,w*.40,.40*w,.058,cream,0,PI/4)
      })
    }
    for(let j=0;j<7;j++)b.bulb(...polar(1.12*r,y+s*(.9+.53*j),a),.05)
  })
}

function pony(parent,coat,locks,silk){
  const b=new Enamel()
  // Body, hindquarters, the curved neck and tapering muzzle all face the tangent (+X).
  b.oval(-.04,1.04,0,.80,.36,.326,coat)
  b.oval(-.49,1.04,0,.358,.36,.355,coat,.17)
  b.oval(.40,1.09,0,.325,.385,.313,coat,.22)
  b.pipe([[.28,.96,0],[.5,1.33,0],[.56,1.60,0],[.71,1.81,0],[.86,1.83,0]],
    u=>.306-.123*u,coat,9,10)
  b.oval(.816,1.79,0,.28,.225,.192,coat,-.43)
  b.oval(1.00,1.69,0,.295,.145,.15,coat,-.60)
  b.oval(1.20,1.553,0,.146,.143,.146,0xffdccb)
  for(const side of [-1,1]){
    const z=side*.225
    b.oval(.71,2.052,z*.51,.073,.175,.057,coat,.23)
    b.oval(.747,2.08,z*.64,.035,.098,.032,blush,.22)
    b.oval(.919,1.839,z*.786,.052,.061,.027,plum)
    b.oval(.932,1.863,z*.888,.018,.019,.012,snow)
    b.oval(1.247,1.56,z*.55,.032,.018,.014,plum)
    b.oval(.94,1.74,z*.745,.057,.032,.016,blush,-.38)
    // Bridles, buckles, and reins.
    b.pipe([[.72,2.005,z*.56],[.78,1.74,z*.87],[1.099,1.56,z*.70]],.025,silk,7,5)
    b.pipe([[1.196,1.732,0],[1.19,1.67,z*.57],[1.093,1.56,z*.68],[1.022,1.465,0]],.027,silk,7,5)
    b.pipe([[1.095,1.56,z*.72],[.70,1.355,z*1.47],[.32,1.417,z*1.48],[.16,1.52,z*.6]],.016,honey,10,5)
    b.oval(1.095,1.56,z*.74,.049,.049,.032,gilt)
    b.oval(.778,1.74,z*.87,.056,.056,.026,gilt)
    // A lifted foreleg opposite a reaching hind leg.
    const front=side>0?[[.4,1,z],[.91,.83,z],[.82,.57,z],[.69,.49,z]]:
      [[.4,1,z],[.69,.66,z],[.99,.43,z],[1.11,.34,z]]
    const hind=side<0?[[-.54,1.04,z],[-.52,.70,z],[-.82,.46,z],[-1.06,.33,z]]:
      [[-.51,1,z],[-.50,.65,z],[-.28,.38,z],[-.21,.23,z]]
    for(const leg of [front,hind]){
      b.pipe(leg,u=>.075+.083*pow(1-u,2)+.021*pow(sin(u*PI*2),4),coat,8,7)
      const [p,q]=leg[3]
      b.oval(p,q-.053,z,.114,.118,.09,honey,leg===front?.60:-.41)
      b.oval(p,q+.009,z,.106,.042,.095,pale,leg===front?.59:-.38)
    }
    b.oval(-.106,1.045,z*1.41,.295,.224,.055,silk,.11)
    b.oval(-.102,1.056,z*1.53,.272,.205,.047,pale,.11)
    b.oval(-.108,1.08,z*1.61,.246,.186,.038,silk,.11)
    b.box(-.106,1.043,z*1.76,.115,.115,.03,cream,0,PI/4)
    b.pipe([[.067,1.26,z*1.51],[.06,.91,z*1.54],[.13,.72,z*1.61],[.224,.74,z*1.59],[.114,1.225,z*1.44]],.018,gilt,8,4)
  }
  b.oval(-.074,1.37,0,.40,.09,.286,silk)
  b.oval(.208,1.44,0,.105,.135,.154,gilt)
  for(let j=0;j<5;j++)
    b.oval(.28+j*.075,1.46+j*.114,0,.212,.14,.193,locks,.77)
  b.oval(.845,1.995,0,.213,.083,.17,locks,-.28)
  b.pipe([[-.635,1.199,0],[-.953,1.084,.003],[-1.056,.802,.03],[-1.226,.668,.03],[-1.38,.79,0]],
    u=>.03+.162*pow(1-u,.65),locks,10,8)
  b.pipe([[-.635,1.31,.01],[-.94,1.26,.06],[-1.19,.901,.13],[-1.39,.971,.045]],
    u=>.015+.098*(1-u),pale,8,6)
  b.ring(.205,1.938,.019,gilt,16,5,.81)
  b.finish(parent)
}

export function buildCarousel(scene,x,y,z){
  const base=attach(scene,x,y,z), deck=attach(base)
  const b=new Enamel()
  dais(b,6.25,.58,rose)
  b.ring(4.53,.585,.043,gilt,80)
  b.ring(3.87,.58,.029,blush,80)
  column(b,1.34,.58,5.87)
  crown(b,6.235,7.21,3.96,true)
  const horses=[]
  around(8,(a,i)=>{
    const r=4.55
    const pole=polar(r,0,a-.101)
    b.rod([pole[0],.58,pole[2]],[pole[0],6.36,pole[2]],.056,gilt,9)
    for(const h of [.63,.8,5.93,6.18])
      b.oval(pole[0],h,pole[2],.115,.139,.115,pale)
    const p=attach(deck,...polar(r,1.21,a))
    p.rotation.y=a
    const silk=[rose,sky,lavender,gilt][i%4]
    pony(p,i%4===3?0xffe3cc:snow,i%2?0xf7cb97:blush,silk)
    horses.push(p)
  })
  b.finish(deck)
  const seat=view(horses[0],[-.078,2.62,0],[4.2,2.08,.73])
  let speed=.21,phase=0
  return {...seat,update(t,dt,active,action){
    speed=T.MathUtils.damp(speed,active ? (action ? .68 : .37) : .21,1.85,dt)
    phase+=dt*speed
    deck.rotation.y=phase
    for(let i=0;i<8;i++){
      const theta=phase*3+i*PI*.75
      horses[i].position.y=1.29+.46*sin(theta)
      horses[i].rotation.z=.064*cos(theta)
    }
  }}
}

function swing(parent,shade){
  const b=new Enamel()
  const cushion=new T.Color(shade).lerp(new T.Color(cream),.38)
  const lining=new T.Color(shade).multiplyScalar(.68)
  const rounded=(x,y,z,w,h,d,r,c,mat)=>b.add(new RoundedBoxGeometry(w,h,d,2,r),c,transform(x,y,z),mat)
  rounded(-.05,.025,0,.9,.18,1,.075,shade)
  rounded(-.05,-.053,0,.842,.078,.965,.034,gilt)
  rounded(-.008,.14,0,.728,.146,.851,.07,cushion,canvas)

  // One curved shell with beaded piping. The insets follow its profile
  // on different depth planes instead of cutting into the backrest.
  b.local(-.398,.066,0,0,()=>{
    const outline=new T.Shape()
    outline.moveTo(-.37,0)
    outline.quadraticCurveTo(-.442,0,-.442,.1)
    outline.lineTo(-.442,.605)
    outline.bezierCurveTo(-.442,.81,-.244,.74,-.151,.825)
    outline.bezierCurveTo(-.064,.917,.064,.917,.151,.825)
    outline.bezierCurveTo(.244,.74,.442,.81,.442,.605)
    outline.lineTo(.442,.1)
    outline.quadraticCurveTo(.442,0,.37,0)
    outline.closePath()
    function relief(shape,x,scale,y,depth,r,c,material){
      const geo=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:r,
        bevelThickness:r,bevelSegments:3,curveSegments:8})
      b.add(geo,c,transform(x,y,0,-PI/2).scale(vec(scale,scale,1)),material)
    }
    relief(outline,.066,1,0,.111,.026,shade)
    relief(outline,-.07,.94,.034,.014,.012,gilt)
    relief(outline,-.095,.87,.072,.009,.013,lining,canvas)
    relief(outline,.153,.85,.125,.087,.029,cushion,canvas)
    // Winged star and a string of pearl studs on the outer upholstery.
    const star=new T.Shape()
    const corners=Array.from({length:10},(_,i)=>{
      const r=i%2?.091:.174
      return new T.Vector2(r*sin(i*PI/5),r*cos(i*PI/5))
    })
    corners.forEach((p,i)=>{
      const a=p.clone().lerp(corners[(i+9)%10],.16)
      const z=p.clone().lerp(corners[(i+1)%10],.16)
      if(i)star.lineTo(a.x,a.y)
      else star.moveTo(a.x,a.y)
      star.quadraticCurveTo(p.x,p.y,z.x,z.y)
    })
    star.closePath()
    relief(star,-.116,1,.494,.022,.012,gilt)
    relief(star,-.148,.74,.494,.01,.006,cream)
    b.oval(-.169,.499,0,.021,.043,.043,pale)
    for(const d of [-1,1]){
      for(let j=0;j<3;j++){
        const y=.479-j*.052
        b.pipe([[-.122,y,.118*d],[-.126,y+.024,(.216-j*.014)*d],
          [-.122,y+.095,(.323-j*.031)*d]],u=>.024*(1-.81*u),j===1?pale:cream,9,7)
      }
      for(let j=0;j<4;j++)b.oval(-.12,.228+.079*j,.317*d,.013,.014,.014,cream)
      b.pipe([[-.12,.25,0],[-.12,.207,.161*d],[-.12,.22,.26*d]],.009,pale,10)
    }
    b.oval(-.124,.243,0,.019,.031,.031,gilt)
  },.14)
  for(const d of [-1,1]){
    const z=.46*d
    rounded(-.049,.219,z,.808,.279,.115,.052,shade)
    b.pipe([[-.50,.723,z],[-.406,.472,z],[-.154,.36,z],[.308,.365,z],[.357,.11,z]],.035,gilt,17,9)
    b.rod([.20,.358,z],[.026,4.128,.267*d],.026,gilt,12)
    b.rod([-.473,.713,z],[.131,1.85,.383*d],.02,honey,10)
    for(const [x,y] of [[-.473,.713],[.2,.375]]){
      b.oval(x,y,z,.069,.069,.072,gilt)
      b.oval(x,y,z+.062*d,.036,.036,.022,cream)
    }
  }
  b.rod([.283,.397,-.46],[.283,.397,.46],.049,gilt,12)
  b.rod([.283,.397,-.23],[.283,.397,.23],.061,cream,12)
  b.finish(parent)
}

export function buildChairs(scene,x,y,z){
  const base=attach(scene,x,y,z), crownHub=attach(base), rotor=attach(crownHub)
  const b=new Enamel()
  dais(b,3.58,.42,rose)
  b.ring(2.211,.428,.035,pale)
  b.ring(2.495,.423,.031,aqua)
  column(b,1.03,.42,5.18,9)
  b.lathe([[1.45,5.48],[1.06,5.72],[1.06,6.51]],blush)
  b.ring(1.09,5.74,.058,gilt)
  b.finish(base)
  crown(b,3.87,6.83,2.25,false)
  b.ring(3.267,5.867,.104,honey)
  b.ring(3.267,5.826,.068,pale)
  b.finish(rotor)
  const pivots=[]
  around(12,(a,i)=>{
    const bracket=attach(rotor,...polar(3.267,5.854,a))
    bracket.rotation.y=a
    const pivot=attach(bracket), gondola=attach(pivot,0,-4.128,0)
    swing(gondola,[rose,aqua,lavender,rose,sky,gilt][i%6])
    pivots.push({pivot,gondola})
  })
  const seat=view(pivots[0].gondola,[-.165,1.32,0],[4.4,.45,1.16])
  let speed=.313, phase=0, lift=0
  return {...seat,update(t,dt,active,action){
    speed=T.MathUtils.damp(speed,active ? (action ? .93 : .55) : .313,1.04,dt)
    lift=T.MathUtils.damp(lift,active&&action ? .581 : 0,1.2,dt)
    phase+=dt*speed
    rotor.rotation.y=phase
    crownHub.position.y=lift
    // A conical pendulum widens as the chains take more centrifugal load.
    const lean=Math.atan(speed*speed*4.43/9.81)
    for(let i=0;i<pivots.length;i++){
      const {pivot}=pivots[i]
      pivot.rotation.x=-lean-.016*sin(t*2+i*1.9)
      pivot.rotation.z=-.046+.017*sin(t*1.29+i)
    }
  }}
}

function scallops(b,rAt,y,h,n,paint){
  // Painted drops wrap the curved ceramic surface.
  around(n,(a,i)=>{
    const da=TAU/n
    const bottom=u=>y-h*pow(Math.max(0,sin(u*PI)),1.32)
    const pos=(u,v)=>{
      const yy=bottom(u)*(1-v)+y*v
      return polar(rAt(yy)+.008,yy,a+da*u)
    }
    b.patch(8,4,pos,paint[i%paint.length])
    b.pipe(points(8,u=>pos(u,0)),.02,gilt,10,4)
  })
}

function teapot(b){
  const wall=y=>1.389-.206*(y-2.134)**2
  b.lathe([[1.17,.45],[1.22,.598],[1.19,.706],[.99,.807],...points(16,u=>{
    const y=.873+u*3.135
    return [wall(y),y]
  }),[.731,4.166],[.845,4.369],[.875,4.51]],cream,56)
  b.ring(1.166,.644,.077,gilt)
  b.ring(1.012,.832,.051,rose)
  b.ring(.855,4.42,.084,gilt)
  b.ring(.84,4.535,.042,blush)
  scallops(b,wall,2.682,.60,12,[blush,aqua])
  b.ring(wall(2.7),2.69,.043,pale)
  around(12,(a,i)=>{
    const p=polar(1.36,1.768,a+PI/12)
    b.box(...p,.191,.191,.048,i%2?rose:sky,a+PI/12,PI/4)
  })
  b.lathe([[.98,4.527],[.96,4.64],[.81,4.712],[.649,4.866],[.323,4.987],[.08,5.009]],blush)
  b.ring(.975,4.558,.056,gilt)
  b.ring(.73,4.783,.034,cream)
  b.oval(0,5.074,0,.29,.161,.29,gilt)
  b.oval(0,5.289,0,.212,.27,.212,cream)
  b.oval(0,5.54,0,.12,.17,.12,pale)
  // Spout and ear rise above the sweep of the passing teacup handles.
  b.pipe([[-1.078,1.893,0],[-1.698,2.42,0],[-1.93,3.442,0],[-2.15,3.84,0],[-2.646,4.132,0]],
    u=>.476-.386*Math.sin(u*1.45)+.175*pow(u,6),cream,24,16)
  b.local(-2.646,4.132,0,0,()=>{
    b.ring(.26,0,.046,gilt,32)
    b.disk(.237,.008,.019,honey,24)
    b.disk(.165,.021,.016,plum,24)
  },1.09)
  b.pipe([[.70,3.89,0],[1.578,4.186,0],[2.051,3.839,0],[1.966,3.05,0],[1.16,2.41,0]],
    u=>.126+.064*cos(u*TAU),cream,26,12)
  b.oval(.78,3.951,0,.226,.205,.222,gilt)
  b.oval(1.315,2.548,0,.223,.227,.227,gilt)
}

function teacup(parent,accent,edge){
  const b=new Enamel()
  b.lathe([[.01,.021],[.93,.021],[1.235,.076],[1.47,.167],[1.55,.258],[1.53,.312],[1.356,.275],[1.126,.20],[0,.184]],cream,42)
  b.ring(1.538,.285,.034,gilt,42)
  b.ring(1.266,.264,.048,accent,40)
  b.lathe([[.653,.17],[.69,.287],[.603,.398]],accent,36)
  b.ring(.673,.255,.04,gilt,36)
  const wall=y=>1.19-.354*(1.698-y)**2
  const outer=points(10,u=>{
    const y=.394+1.281*u
    return [wall(y),y]
  })
  b.lathe([...outer,[1.137,1.675],[1.106,1.625],[1.075,1.20],[.957,.976],[.829,.771],[.71,.62],[0,.597]],cream,42)
  b.ring(1.174,1.684,.053,gilt,42)
  b.ring(1.178,1.537,.037,edge,42,5)
  scallops(b,wall,1.50,.388,8,[accent,snow])
  b.ring(.695,.476,.045,accent,32)
  around(8,a=>{
    const angle=a+PI/8
    b.local(...polar(1.0,.964,angle),angle,()=>{
      b.box(0,0,0,.133,.133,.041,edge,0,PI/4)
    },0,-.46)
  })
  b.pipe([[1.145,1.422,0],[1.476,1.563,0],[1.678,1.38,0],[1.51,.99,0],[.932,.833,0]],.107,accent,18,9)
  b.oval(1.181,1.453,0,.108,.135,.125,gilt)
  b.oval(.992,.841,0,.131,.151,.135,gilt)
  // Upholstered annular seat and a three-spoke brass handwheel.
  b.lathe([[.57,.68],[.57,.856],[.627,.96],[.979,.96],[1.042,1.124],[1.078,1.305]],accent,36)
  b.ring(.599,.906,.048,pale,32)
  b.disk(.107,1.048,.924,gilt,14)
  b.disk(.169,1.50,.075,accent,20)
  b.ring(.355,1.519,.045,pale,32,7)
  around(3,a=>b.rod([0,1.489,0],polar(.344,1.519,a),.029,gilt))
  b.oval(0,1.554,0,.097,.04,.097,pale)
  b.finish(parent)
}

export function buildCups(scene,x,y,z){
  const base=attach(scene,x,y,z), turntable=attach(base)
  const b=new Enamel()
  dais(b,6.135,.423,aqua)
  b.ring(2.174,.433,.042,pale)
  b.ring(2.325,.429,.028,blush)
  around(24,(a,i)=>{
    b.box(...polar(2.077,.433,a),.256,.021,.256,i%2?ice:blush,a+PI/4)
  })
  teapot(b)
  b.finish(turntable)
  // Guard rail has an entrance facing the central promenade (+X).
  const arc=u=>PI*.5+.231+u*(TAU-.462)
  for(const h of [.61,1.461]) b.pipe(points(44,u=>polar(5.988,h,arc(u))),.058,cream,80)
  b.pipe(points(44,u=>polar(5.988,1.512,arc(u))),.027,pale,80,4)
  for(let i=0;i<=96;i++){
    const angle=arc(i/96)
    b.rod(polar(5.988,.315,angle),polar(5.988,1.471,angle),i%8 ? .035 : .068,cream)
    if(i%8===0){
      b.oval(...polar(5.988,1.519,angle),.105,.145,.105,gilt)
      b.bulb(...polar(5.988,1.63,angle),.103)
    }
  }
  b.finish(base)
  const cups=[]
  around(6,(a,i)=>{
    const cup=attach(turntable,...polar(3.978,.448,a))
    teacup(cup,[blush,aqua,rose,lavender,blush,ice][i],[rose,sky,ribbon,sky,rose,sky][i])
    cup.rotation.y=a
    cups.push(cup)
  })
  // Face across the little wheel and over the lip of the cup.
  const seat=view(cups[0],[0,2.083,.75],[0,1.049,-4.128])
  let speed=.159, phase=0, spin=0
  return {...seat,update(t,dt,active,action){
    speed=T.MathUtils.damp(speed,active ? .365 : .159,1.51,dt)
    phase+=dt*speed
    turntable.rotation.y=phase
    spin=T.MathUtils.damp(spin,active&&action?1.47:0,2.93,dt)
    for(let i=0;i<cups.length;i++){
      const omega=i===0 ? (active ? .062 : .185)+spin : (i%2 ? -.291 : .237)
      cups[i].rotation.y+=omega*dt
    }
  }}
}
