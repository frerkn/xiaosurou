// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import * as T from '../../vendor/three.module.min.js?v=1'
import {V,PI,TAU,sin,cos,kit,gold,cream,pink,seed} from './park.js?v=1'

// A tile of periodic capillary waves. RG stores the slopes, B the surface
// height, A the light concentrated where neighbouring refracted rays meet.
// Mipmaps keep these fine patterns from sparkling at the scale of the park.
function waterMap(){
  const n=256,random=seed(3726),height=new Float32Array(n*n)
  const index=(x,y)=>(x&255)+((y&255)<<8)
  for(let j=0;j<24;j++){
    const angle=random()*TAU,f=3+j*.61
    const kx=Math.round(f*cos(angle))*TAU/n,ky=Math.round(f*sin(angle))*TAU/n
    const phi=random()*TAU
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++)height[i++]+=sin(x*kx+y*ky+phi)/f
  }
  const data=new Uint8ClampedArray(n*n*4),flux=new Float32Array(n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=index(x,y)
    const u=height[index(x+1,y)]-height[index(x-1,y)]
    const v=height[index(x,y+1)]-height[index(x,y-1)]
    data[4*i]=128+438*u;data[4*i+1]=128+438*v;data[4*i+2]=128+170*height[i]
    const a=x+42*u,b=y+42*v,p=Math.floor(a),q=Math.floor(b),dx=a-p,dy=b-q
    flux[index(p,q)]+=(1-dx)*(1-dy);flux[index(p+1,q)]+=dx*(1-dy)
    flux[index(p,q+1)]+=(1-dx)*dy;flux[index(p+1,q+1)]+=dx*dy
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=index(x,y),s=4*flux[i]+flux[index(x-1,y)]+flux[index(x+1,y)]+flux[index(x,y-1)]+flux[index(x,y+1)]
    data[i*4+3]=10*s-50
  }
  const map=new T.DataTexture(new Uint8Array(data.buffer),n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function waterMaterial(uniforms,falls){
  return new T.ShaderMaterial({
    transparent:falls,depthWrite:!falls,forceSinglePass:true,
    side:T.DoubleSide,uniforms,defines:falls?{FALLS:1}:{},
    vertexShader:`
      varying vec3 world;
      varying vec2 flow;
      uniform float time;
      void main(){
        flow=uv;
        world=position;
        float wave=sin(2.8*position.x+1.4*position.z+1.75*time)*.017
                  +sin(4.3*position.z-1.8*position.x-2.5*time)*.011;
        #ifdef FALLS
          float pour=smoothstep(0.,3.,uv.y);
          wave=mix(wave,.07*sin(9.*uv.x+uv.y-time*2.)+.046*sin(14.*uv.x+time),pour);
          world.x+=pour*.06*sin(17.*uv.x+uv.y-time*2.);
          world+=mix(vec3(0.,1.,0.),normal,pour)*wave;
        #else
          world.y+=wave;
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader:`
      uniform sampler2D waves;
      uniform float time,night,speed,sunset;
      uniform vec4 birds[2];
      varying vec3 world;
      varying vec2 flow;

      // Elliptic bow waves bend into two trailing arms in the swan's frame.
      vec2 wake(vec4 bird, vec2 rough, inout vec2 slope){
        vec2 q=world.xz-bird.xy;
        vec2 p=mat2(bird.z,bird.w,-bird.w,bird.z)*q;
        p.y-=.19;
        float d=length(p*vec2(1.,.74));
        float aft=smoothstep(.1,1.65,p.y);
        float r=mix(d,abs(p.x)-p.y*.31,aft)+rough.x*.16;
        float mask=smoothstep(.58,.94,d)*(1.-smoothstep(1.2,2.7+speed,d))*(1.-smoothstep(.75,1.49,abs(r-.77)));
        float crest=sin(15.*r-4.6*time);
        slope+=q/max(.1,length(q))*mask*crest*(.054+.073*speed);
        float foam=(smoothstep(.55,1.,crest)+.32)*mask*(.48+rough.y*.5);
        return vec2(1.-smoothstep(.68,1.34,d),foam);
      }

      // Soft reflections from the three lanterns beside the water.
      float lantern(vec2 xz, vec3 ray){
        vec3 l=normalize(vec3(xz.x,2.86,xz.y)-world);
        float d=clamp(dot(l,ray),0.,1.);
        return .28*pow(d,26.)+.81*pow(d,334.);
      }
      float glimmer(vec2 swan, vec3 ray){
        vec3 q=vec3(swan.x,.55,swan.y)-world;
        return 1.-smoothstep(.56,1.04,length(q-clamp(dot(q,ray),0.,4.)*ray));
      }
      vec3 spectrum(float x){
        vec3 hue=mix(vec3(1.,.44,.69),vec3(1.,.82,.49),smoothstep(-1.,-.62,x));
        hue=mix(hue,vec3(.43,.95,.83),smoothstep(-.67,-.14,x));
        hue=mix(hue,vec3(.27,.66,1.),smoothstep(-.2,.28,x));
        hue=mix(hue,vec3(.71,.52,1.),smoothstep(.23,.7,x));
        hue=mix(hue,vec3(1.,.55,.83),smoothstep(.67,1.,x));
        return hue*mix(vec3(1.),vec3(.66,.61,.89),night);
      }
      void main(){
        float t=time;
        vec2 xz=world.xz;
        vec3 eye=normalize(cameraPosition-world);
        vec4 broad=texture2D(waves,xz*.136+vec2(.026,-.043)*t);
        vec4 fine=texture2D(waves,xz.yx*.27+vec2(.063,.024)*t);
        vec2 rough=broad.rg-.5+.52*(fine.gr-.5);
        vec2 small=texture2D(waves,xz*.81+vec2(-.11,.047)*t).rg-.5;
        vec2 slope=.19*rough+.039*small;
        vec2 boat=wake(birds[0],rough,slope)+wake(birds[1],rough,slope);
        vec3 N=normalize(vec3(slope.x,1.,slope.y));
        vec3 R=reflect(-eye,N);
        float fresnel=pow(1.-clamp(dot(N,eye),0.,1.),4.);
        float light=smoothstep(-.1,.84,R.y);
        vec3 sky=mix(vec3(1.,.82,.91),vec3(.39,.67,1.),light);
        float clouds=texture2D(waves,R.xz*.56+R.y*.26+.002*t).b;
        sky=mix(sky,vec3(1.,.93,1.),smoothstep(.34,.77,clouds));
        sky=mix(sky,vec3(1.,.58,.42)+vec3(0.,.28,.21)*clouds,sunset);
        sky=mix(sky,sky*vec3(.46,.42,.72),night);

        vec2 uv=(xz-vec2(11.8,23.5))/vec2(7.43,5.27);
        float bank=smoothstep(.56,1.,length(uv));
        bank*=1.-smoothstep(26.,28.,xz.y)*(1.-smoothstep(2.3,3.3,abs(xz.x-11.8)));
        vec3 deep=mix(vec3(.163,.542,.813),vec3(.085,.226,.49),night);
        vec3 shallow=mix(vec3(.42,.92,.926),vec3(.21,.54,.777),night);
        vec3 c=mix(deep,shallow,bank*.79+.48*broad.b);
        float ribbon=uv.x+.23*sin(uv.y*3.-t*.36)+.12*rough.x+.075*sin(t*.43+uv.x*4.);
        c=mix(c,spectrum(ribbon)*(.83+.31*broad.b+.13*bank),.81);
        vec2 bed=xz*.128+slope*.27;
        float caustic=texture2D(waves,bed+.012*t).a+texture2D(waves,bed.yx-.016*t+.14).a;
        c+=vec3(.28,.33,.25)*caustic*(.43+.73*bank);
        float fres=.14+.18*sunset+.57*fresnel+.27*(1.-light);
        float reflection=glimmer(birds[0].xy,R)+glimmer(birds[1].xy,R);
        sky=mix(sky,vec3(.96,.78,.84)*(1.-.42*night),reflection);
        c=mix(c,sky,min(.94,fres+.31*reflection));
        float bulbs=lantern(vec2(1.,21.35),R)+lantern(vec2(11.3,16.25),R)+lantern(vec2(18.5,24.1),R);
        c+=vec3(1.,.624,.271)*bulbs*(.36+.67*night);
        c*=1.-.42*boat.x;
        c=mix(c,vec3(.88,1.,1.),boat.y*.79);
        float sun=max(0.,dot(R,normalize(vec3(-.54,.64,-.68))));
        c+=vec3(1.,.923,.79)*(.22*pow(sun,13.)+.79*pow(sun,272.));
        c+=vec3(.82,.98,1.)*.55*smoothstep(.45,.81,rough.y+.86*rough.x+small.y*.51);

        float opacity=1.;
        #ifdef FALLS
          // Arc distance is measured from the reservoir. The spray stretches
          // as it accelerates over the lip, keeping fine water threads attached.
          float s=flow.y, h=s-6.55, face=smoothstep(-1.,1.9,h);
          float travel=min(h,0.)+2.6*(sqrt(1.+max(h,0.)/1.3)-1.)-2.7*t;
          float u=flow.x+.011*sin(16.*flow.x+travel*.93)+.006*cos(21.*flow.x-travel*.7);
          vec4 swell=texture2D(waves,vec2(.56*u,.028*travel));
          vec4 strands=texture2D(waves,vec2(2.38*u+.033*swell.g,.021*travel));
          vec4 lace=texture2D(waves,vec2(4.64*u+.052*swell.r,.052*travel));
          float lightness=smoothstep(.15,.94,swell.b*.49+strands.b*.39+.19*lace.b);
          float foam=smoothstep(.53,.88,.36*swell.b+.45*strands.b+.19*lace.b);
          float crest=1.-smoothstep(.03,1.42,abs(h+.52-.71*swell.b));
          vec4 spray=texture2D(waves,vec2(2.6*u,.25*travel));
          float froth=crest*(.24+.63*spray.b+.39*spray.a)+.39*foam+.29*lace.a+.25*spray.a;
          vec3 pearl=mix(vec3(1.,.993,1.),vec3(.81,.91,1.),night);
          vec3 shade=mix(vec3(.25,.654,.846),vec3(.195,.292,.65),night);
          vec3 aqua=mix(vec3(.70,.96,.956),vec3(.369,.68,.86),night);
          vec3 sheet=mix(shade,aqua,lightness);
          float band=u+.042*sin(.85*h-t*.59+u*4.)+.085*(swell.g-.5);
          sheet=mix(sheet,spectrum(band)*(.78+.48*lightness),.91);
          vec3 rose=mix(vec3(1.,.81,.927),vec3(.76,.49,.91),night);
          sheet=mix(sheet,rose,.34*smoothstep(.35,.85,swell.b+.12*strands.r));
          sheet=mix(sheet,pearl,clamp(froth+.412*strands.a,0.,1.));
          float thin=1.-smoothstep(.83,.995,abs(u)+.102*(.5-swell.b)+.08*(.5-strands.b));
          float mist=smoothstep(8.,30.,h+9.*(.5-strands.b)+2.*lace.r);
          sheet=mix(sheet,pearl,.47*mist);
          opacity=mix(1.,(mix(.63,.89,1.-step(0.,world.z))+.22*lightness+.15*foam)*thin,face)*(1.-mist);
          opacity=min(1.,opacity);
          float river=world.z<0.?1.:smoothstep(0.,5.5,s);
          c=mix(c,sheet,river);
        #endif
        gl_FragColor=vec4(c,opacity);
      }
    `
  })
}

// The outlet and the lake use exactly the same 19 boundary vertices.
const segments=128,mouth=18,arc=PI*mouth/segments
function basin(scene,uniforms){
  const geo=new T.RingGeometry(0,1,segments,46,-PI/2-arc)
  geo.rotateX(-PI/2)
  geo.scale(7.43,1,5.27);geo.translate(11.8,.102,23.5)
  const mesh=new T.Mesh(geo,waterMaterial(uniforms,false))
  scene.add(mesh)
  const lip=new T.CatmullRomCurve3(Array.from({length:segments-mouth+1},(_,i)=>{
    const a=arc+i*TAU/segments
    return V(11.8+7.48*sin(a),.061,23.5+5.32*cos(a))
  }))
  const rim=new T.Mesh(new T.TubeGeometry(lip,160,.115,10),new T.MeshStandardMaterial({color:cream,roughness:.63}))
  rim.receiveShadow=true
  scene.add(rim)
  return mesh
}

function waterfall(scene,material,rows,width,outlet){
  const curve=new T.CatmullRomCurve3(rows.map(a=>V(...a)))
  const geo=new T.PlaneGeometry(1,1,mouth,96),{position,uv}=geo.attributes
  const total=curve.getLength()
  const widthAt=v=>width*(1+.036*sin(v*9)+v*.066)
  const shift=(v,a)=>outlet?5.27*(cos(a)-1)*Math.max(0,1-v*6):0
  for(let i=0;i<position.count;i++){
    const a=(uv.getX(i)*2-1)*arc,v=1-uv.getY(i)
    const p=curve.getPointAt(v),s=total*v
    const side=sin(a)/sin(arc)
    if(outlet&&v===0)position.copyAt(i,outlet,outlet.count-segments-1+i)
    else position.setXYZ(i,p.x+widthAt(v)*side,p.y,p.z+shift(v,a))
    uv.setXY(i,side,s)
  }
  geo.computeVertexNormals()
  const sheet=new T.Mesh(geo,material)
  sheet.renderOrder=-2
  scene.add(sheet)
  spray(scene,material.uniforms,curve.getPointAt(6.55/total),width)
  // Continue the basin rim along the stream, tapering it before the lip.
  const bank=new T.MeshStandardMaterial({color:cream,roughness:.72})
  for(const sign of [-1,1]){
    const edge=[]
    for(let j=0; j<=10; j++){
      const v=.54*j/total,p=curve.getPointAt(v)
      p.x+=sign*widthAt(v)
      p.y-=.053+.19*(j/10)**6
      p.z+=shift(v,arc)
      edge.push(p)
    }
    const mesh=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(edge),18,.107,8),bank)
    mesh.receiveShadow=true
    scene.add(mesh)
  }
}

// The droplets separate at the crest and fall under gravity. Each seed has
// a fixed launch velocity, so no per-frame buffer updates are necessary.
function spray(scene,uniforms,lip,width){
  const geo=new T.BufferGeometry(),rand=seed(8934)
  const points=[]
  for(let i=0;i<190;i++){
    const across=rand()*2-1
    points.push(across,rand(),rand())
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:uniforms.time,night:uniforms.night,lip:{value:lip},width:{value:width}},
    vertexShader:`
      uniform float time,night,width;
      uniform vec3 lip;
      varying float alpha;
      void main(){
        float r=position.z;
        float phase=fract(time/(.88+.42*r)+position.y);
        float age=phase*(.88+.42*r);
        vec3 p=lip+vec3(position.x*(width+.39*age),
          age*(.94+1.33*r-5.05*age),age*(3.08+1.83*r));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float size=(16.+48.*r)*projectionMatrix[1][1]/max(.3,-eye.z);
        gl_PointSize=clamp(size,2.,16.);
        alpha=smoothstep(.1,2.,size)*(.82-.21*night)
          *smoothstep(0.,.13,phase)*(1.-smoothstep(.32,1.,phase));
      }
    `,
    fragmentShader:`
      varying float alpha;
      void main(){
        vec2 q=gl_PointCoord-.5;
        gl_FragColor=vec4(.935,.992,1.,alpha*(1.-smoothstep(.04,.245,dot(q,q))));
      }
    `
  })
  const pointsMesh=new T.Points(geo,mat)
  pointsMesh.frustumCulled=false
  pointsMesh.renderOrder=-100.75
  scene.add(pointsMesh)
}


// A continuous profile from breast to crown, with oval cross-sections.
function swanNeck(){
  const profile=new T.CatmullRomCurve3([
    V(.34,.31,-.50), V(.29,.55,-.65), V(.202,.88,-.82), V(.167,1.11,-.795),
    V(.146,1.38,-.68), V(.138,1.56,-.682), V(.153,1.677,-.729),
    V(.211,1.766,-.848), V(.235,1.86,-.877), V(.215,1.95,-.88),
    V(.144,2.036,-.88), V(0,2.08,-.88)
  ])
  const geo=new T.CylinderGeometry(1,1,1,32,54,true)
  const {uv,position,normal}=geo.attributes
  for(let j=0;j<=54;j++){
    const p=profile.getPoint(1-j/54)
    for(let i=0;i<=32;i++){
      const idx=j*33+i,a=uv.getX(idx)*TAU
      position.setXYZ(idx,p.x*sin(a),p.y,p.z+p.x*cos(a)*(1.35-.26*sin(PI*j/54)))
    }
  }
  geo.computeVertexNormals()
  for(let j=0;j<=54;j++){
    const k=j*33
    const n=V().fromBufferAttribute(normal,k).add(V().fromBufferAttribute(normal,k+32)).normalize()
    normal.setXYZ(k,n.x,n.y,n.z);normal.setXYZ(k+32,n.x,n.y,n.z)
  }
  return geo
}

function swan(scene,scale,boat){
  const model=new T.Group()
  scene.add(model)
  const {bar,ball,finish}=kit()
  const shade=0xfffaf6,sphere=new T.SphereGeometry(1,28,18)
  const body=(x,y,z,a,b,c,color=shade)=>{
    const mesh=new T.Mesh(sphere,new T.MeshStandardMaterial({color,roughness:.61}))
    mesh.position.set(x,y,z);mesh.scale.set(a,b,c);model.add(mesh);return mesh
  }
  body(0,.28,.15,.76,.49,1.18)
  body(0,.41,.93,.49,.26,.65).rotation.x=-.42
  for(const s of [-1,1]){
    for(let j=0;j<5;j++){
      const feather=body((.53+.15*sin(j*.63))*s,.58-j*.043,.55-j*.169,.18,.29-.024*j,.83-.064*j,j%2?0xffedea:shade)
      feather.rotation.x=-.45+.016*j
    }
  }
  model.add(new T.Mesh(swanNeck(),new T.MeshStandardMaterial({color:shade,roughness:.72})))
  body(0,1.785,-1.243,.133,.078,.224,0xff9c48).rotation.x=-.21
  for(const s of [-1,1]){
    ball(V(s*.194,1.894,-1.014),.059,0x4c374b)
    ball(V(s*.237,1.92,-1.04),.017,0xffffff,true)
  }
  if(boat){
    body(0,.29,.34,1.14,.44,1.61,pink)
    for(const s of [-1,1]){
      body(.91*s,.633,.33,.179,.28,1.3,cream)
      bar(V(.91*s,.82,-.63),V(.91*s,.82,1.3),.054,gold)
      bar(V(.91*s,.82,.03),V(.91*s,1.12,.03),.056,gold)
      ball(V(.91*s,1.12,.03),.081,cream)
    }
    for(let j=0;j<6;j++){
      const a=j*TAU/6
      const base=V(.082*sin(a),2.048,-.88+.082*cos(a))
      const top=V(.137*sin(a),2.179,-.88+.137*cos(a))
      bar(base,top,.025,gold)
      ball(top,.039,cream)
      ball(V(.1*sin(a),2.12,-.88+.1*cos(a)),.042,j%2?pink:0x8bdaf5)
    }
    body(0,2.07,-.88,.17,.048,.17,gold)
    bar(V(-.91,1.12,.03),V(.91,1.12,.03),.056,gold)
  }
  finish(model)
  model.scale.setScalar(scale)
  const pose=new T.Vector4()
  return {model,pose,step(t,x,z,a){
    model.position.set(x,.14+sin(3*t)*.024,z);model.rotation.set(.016*sin(3*t),a,.035*cos(2*t),'YXZ')
    pose.set(x,z,cos(a)/scale,sin(a)/scale)
  }}
}

export function buildLake(scene){
  const time={value:0},night={value:0}
  const boat=swan(scene,1,true),guest=swan(scene,.83,false)
  const speed={value:0}
  const uniforms={time,night,sunset:{value:0},speed,birds:{value:[boat.pose,guest.pose]},waves:{value:waterMap()}}
  const water=basin(scene,uniforms),sheet=waterMaterial(uniforms,true)
  waterfall(scene,sheet,[[11.8,.102,28.77],[11.6,.137,32],[11.3,.19,34.23],[11.39,-.12,35.85],[11.72,-2.5,37.49],[11.74,-8.65,38.58],[11.4,-18.4,39.33],[11,-30,40],[10,-42,40.4]],7.43*sin(arc),water.geometry.attributes.position)
  waterfall(scene,sheet,[[1.5,9.52,-16.29],[.74,9.54,-13.88],[.67,9.51,-11.29],[.35,9.08,-9.86],[.15,6.63,-8.52],[-.08,3.97,-7.95],[-.05,.26,-7.63],[.14,-5.4,-7.76],[.75,-19,-8.23]],1.91)
  const camera=new T.Object3D(),target=new T.Object3D()
  camera.position.set(.52,1.92,1.22);target.position.set(2.48,.92,-4.4)
  boat.model.add(camera,target)
  let phase=.24,velocity=.18
  return {camera,target,water,update(t,dt,active,action,n,s){
    uniforms.sunset.value=s
    time.value=t;night.value=n
    velocity+=((action?.59:active?.216:.14)-velocity)*(1-Math.exp(-2.9*dt))
    speed.value=velocity/.59
    phase+=dt*velocity
    boat.step(t,11.8+4.98*cos(phase),23.5+2.94*sin(phase),Math.atan2(4.98*sin(phase),-2.94*cos(phase)))
    guest.step(t+.88,11.8+3.31*cos(phase+PI),23.5+2.74*sin(phase+PI),Math.atan2(-3.31*sin(phase),2.74*cos(phase)))
  }}
}
