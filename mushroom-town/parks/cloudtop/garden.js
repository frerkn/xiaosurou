// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import {breeze} from './breeze.js?v=1'
import {collision} from './park.js?v=1'
/* Flower meshes and butterflies adapted from 云绒小筑, MIT (assets/clouds-license.txt). */
import * as THREE from '../../vendor/three.module.min.js?v=1';

const {sin,cos,PI,sqrt,pow} = Math;
const TAU=PI*2, V=(...p)=>new THREE.Vector3(...p);
const up=V(0,1,0);
const radial=(angle,r=1,y=0)=>V(sin(angle)*r,y,cos(angle)*r);
const c=(color)=>new THREE.Color(color);
const rot=(d,a=0)=>new THREE.Quaternion().setFromUnitVectors(up,d.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(up,a));

// Build a single model for each species. Vertex tints give the petals depth even in shade.
function sculpt(draw){
  const points=[], colors=[], indices=[], uv=[];
  function vert(v,col){
    const i=points.length/3;
    points.push(v.x,v.y,v.z);
    colors.push(col.r,col.g,col.b);
    uv.push(.5,0)
    return i;
  }
  const face=(a,b,c)=>indices.push(a,b,c);
  function patch(cols,rows,sample){
    for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++){
      const h=vert(...sample(i/cols,j/rows));
      uv[2*h]=i/cols;uv[2*h+1]=j/rows
      if(i && j){
        const a=h-cols-2;
        face(a,a+1,h); face(h,h-1,a);
      }
    }
  }
  draw(vert,face,patch);
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}
function roseModel(detail=false){
  return sculpt((vert,face,patch)=>{
    // Reflexed outer petals gradually wrap into a narrow, twisting heart.
    const rings=[[7,1,.14],[6,.79,.34],[5,.59,.49],[4,.416,.59],[4,.269,.64],[3,.134,.67],[2,.052,.66]]
    rings.forEach(([n,r,h],ring)=>{
      for(let i=0;i<n;i++){
        const start=i*TAU/n+ring*1.38, phi=i*1.32+ring*2.7;
        const foot=c(0xe789a1), tip=c(0xfff4e9)
        patch(detail?12:ring<3?5:3,detail?6:3,(t,v)=>{
          const u=2*t-1, curl=pow(v,5), arch=sin(v*PI)
          const angle=start+(u*(.41+1.05*sqrt(v))-.59*v-.24*arch)*PI/n
          const ripple=.04*cos(4*u+phi)+.021*sin(10*u+phi)+.009*cos(16*u-phi)
          const radius=r*(.17+.68*v+.21*arch+.156*curl+.124*u*v+ripple*curl)
          const y=-.62+(h+.62)*v+.245*arch-(.202*u*u+ripple+.051*sin(phi))*v
          const tint=foot.clone().lerp(tip,.13+.87*v).multiplyScalar(
            (.91+.29*curl+.09*sin(phi))*(1-.28*u*u)*(1-.024*ring))
          return [radial(angle,radius,y),tint]
        })
      }
    })
  })
}

function daisyModel(detail=false){
  return sculpt((vert,face,patch)=>{
    for(let i=0;i<13;i++){
      const a=i*TAU/13, height=.165+.12*sin(i*4.2),r=1-.09*sin(i*4)
      patch(detail?5:2,detail?5:3,(t,v)=>{
        const u=2*t-1, w=.168*(.16+sin(2.93*v))
        const d=r*(.125+.89*v-.08*u*u*v)
        const p=radial(a,d,height*v*v+.064*u*u*.9-.045*sin(PI*v))
        return [p.add(radial(a+PI/2,w*u)),c(0xffbc4b).lerp(c(0xfffef9),Math.min(1,2.25*v))]
      })
    }
    patch(12,4,(u,v)=>[radial(u*TAU,.324*cos(v*1.558),.188*sin(v*PI/2)),c(0xce6815).lerp(c(0xffdf51),v)])
    if(detail)for(let i=0;i<40;i++){
      const d=.289*sqrt(i/40),p=radial(i*2.39996,d,.194*sqrt(1-(d/.324)**2))
      const top=vert(p.clone().add(V(0,.058,0)),c(0xfff498))
      for(let j=0;j<4;j++)vert(p.clone().add(radial(j*PI/2,.048,-.017)),c(0xf89618))
      for(let j=0;j<4;j++)face(top,top+1+j,top+1+(j+1)%4)
    }
  })
}

// Four concave sepals around a tiny bead of pollen.
function sprayModel(cluster=false,detail=false){
  return sculpt((vert,face,patch)=>{
    const count=cluster?24:1
    for(let j=0;j<count;j++){
      const y=cluster ? 1-1.56*(j+.3)/count : 1
      const axis=radial(j*2.39996,sqrt(1-y*y),y),q=rot(axis,4.16*j)
      const center=cluster?axis.clone().multiplyScalar(.81+.032*sin(9*j)):V()
      const r=cluster?.416:1
      const place=(angle,d,h)=>radial(angle,d*r,h*r).applyQuaternion(q).add(center)
      const tint=c(0xefe3ff).lerp(c(0xffffff),.52+.48*cos(j*2)).multiplyScalar(.97+.12*y+.11*sin(j*6.98))
      for(let k=0;k<4;k++){
        const a=k*PI/2
        patch(detail?6:2,detail?4:2,(t,v)=>{
          const u=2*t-1,arc=sin(PI*v)
          const width=u*(.51+.33*arc+.2*v)
          const radius=(.09+.95*v-.159*u*u*v)*(1-.058*cos(k*8+j))
          const h=.143*v+.189*v*v+.116*u*u*v+.079*arc*u*u
          return [place(a+width,radius,h),c(0xc3a8ef).lerp(tint,sqrt(v))]
        })
      }
      patch(detail?7:4,detail?3:1,(u,v)=>[place(TAU*u,.118*cos(1.54*v),.054+.132*v),c(0xfff9c0)])
    }
  })
}

function leafModel(detail=false){
  return sculpt((vert,face,patch)=>{
    patch(detail?6:2,detail?8:3,(t,v)=>{
      const u=2*t-1,s=pow(Math.max(0,sin(v*PI)),.76)
      const w=.012+.244*s*(1.15-.37*v)
      const p=V(u*w+.056*v*v,v,s*(.116-.128*Math.abs(u))-.188*v*v+.044*u*v)
      const col=c(0x7a8b6f).lerp(c(0xe5f4ce),sqrt(v)).multiplyScalar(1-.19*u*u)
      return [p,col]
    })
  })
}

// Light through thin petals, fine radial veins and a softer rim. Keep the
// highlights filtered at distance to avoid sparkling in the panoramic view.
function botanicMaterial(leaf){
  const m=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true})
  m.customProgramCacheKey=()=>leaf?'leaf':'petal'
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 patternUV;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\npatternUV=uv;')
    shader.fragmentShader='varying vec2 patternUV;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float u=patternUV.x*2.-1.,v=patternUV.y;
        float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float nearMask=1.-smoothstep(.018,.16,fwidth(u)+fwidth(v));
        ${leaf?`
          float spine=exp(-abs(u)*28.);
          float veins=pow(.5+.5*cos((v-abs(u)*.215)*39.),9.);
          outgoingLight*=1.+nearMask*(.31*spine+.125*veins);
        `:`
          float veins=.5+.5*sin(42.*u+sin(3.*v+5.*u)*1.25);
          float tips=smoothstep(.73,.99,v);
          outgoingLight*=1.+nearMask*(.085*veins-.04);
          outgoingLight+=reflectedLight.indirectDiffuse*(.26+.23*tips+.43*pow(1.-facing,2.));
          outgoingLight+=vec3(.96,.81,.68)*reflectedLight.indirectDiffuse.r*.146*tips;
        `}
        #include <opaque_fragment>`)
  }
  return m
}
function potModel(){
  return sculpt((vert,face,patch)=>{
    const rows=[[.68,0,0xb46866],[.73,.08,0xeab797],[.71,.14,0xf7ceb7],[.91,.94,0xffeee3],
      [.99,1,0xffcb97],[1,1.14,0xffefe4],[.94,1.19,0xffe0aa],[.84,1.16,0xfff7e9],
      [.84,.99,0xb97459],[.78,.98,0x603e2d],[0,.98,0x4a2a27]];
    patch(16,rows.length-1,(u,v)=>{
      const [r,y,color]=rows[Math.round(v*(rows.length-1))];
      return [radial(u*TAU,r,y),c(color)];
    });
  });
}

export function buildGarden(scene,beds,clock){
  let rootY=0
  let seed=14096;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(rand()*list.length)];
  const between=(a,b)=>a+(b-a)*rand();
  const garden=new THREE.Group();
  garden.name="花园与阳台"; scene.add(garden);
  const flowerTargets=[];
  const cursor=new THREE.Object3D();
  const batch=geo=>({geo,transforms:[],colors:[],roots:[]});
  const segments=batch(new THREE.CylinderGeometry(.72,1,1,4,1,true));
  const leaves=batch(leafModel()), roses=batch(roseModel()), daisies=batch(daisyModel());
  const sprays=batch(sprayModel()), hydrangeas=batch(sprayModel(true)), pots=batch(potModel());
  function put(batch,pos,size,color,q){
    cursor.position.copy(pos); cursor.scale.setScalar(size);
    if(q)cursor.quaternion.copy(q);else cursor.quaternion.identity();
    cursor.updateMatrix();
    batch.roots.push(rootY); batch.transforms.push(cursor.matrix.clone()); batch.colors.push(c(color));
  }
  const shadowList=[];
  const targets=new THREE.SphereGeometry(1,8,6), pickMat=new THREE.MeshBasicMaterial({visible:false});
  function target(p,r,yScale=.86){
    const m=new THREE.Mesh(targets,pickMat);
    m.scale.set(r,r*yScale,r); m.position.copy(p);
    m.name="花"; garden.add(m); flowerTargets.push(m);
  }
  const rosePink=[0xffb4cc,0xffc6df,0xffe4db,0xffc5bc,0xff9db9];
  const cream=[0xffdeb0,0xfff4db,0xffefda,0xffdebb];
  const sky=[0xb3eaff,0xbadfff,0xd9ceff,0xdceaff];
  const mauve=[0xc690ff,0xe7a2ff,0xb8a6ff,0xf2c8ff,0xbc84e7];
  const ivory=[0xffffff,0xfffccf,0xffffff,0xffefb7];
  const foliage=[0x8fbc76,0x66985d,0x95b965,0x4b946c,0x74ab64,0x58946b,0x9eb869,0x78b487];
  const direction=(ny=.64)=>radial(rand()*TAU,sqrt(1-ny*ny),ny);
  function stem(a,b,r){
    const d=b.clone().sub(a);
    cursor.position.copy(a).lerp(b,.5);
    cursor.scale.set(r,d.length(),r);
    cursor.quaternion.setFromUnitVectors(up,d.normalize());
    cursor.updateMatrix();
    segments.roots.push(rootY); segments.transforms.push(cursor.matrix.clone());
    segments.colors.push(c(0x778a37));
  }
  function leaf(p,d,s,color=pick(foliage)){
    put(leaves,p,s,color,rot(d,between(-1.55,1.55)));
  }
  function branch(root,end,scale,n=5){
    stem(root,end,.012*scale);
    const a=rand()*TAU;
    for(let j=0;j<n;j++){
      const t=.1+.72*(j+rand()*.52)/n;
      const dir=radial(a+j*2.4,1,between(.05,.95));
      leaf(root.clone().lerp(end,t),dir,between(.18,.35)*scale*(1.16-.55*t));
    }
  }
  function rosette(root,s,count=14){
    for(let j=0;j<count;j++){
      leaf(root,direction(between(.14,.95)),between(.21,.45)*s);
    }
  }
  function flower(type,p,sz,color,d){
    put(type,p,sz,color,rot(d||direction(between(.27,.94)),rand()*TAU));
  }
  function potted(pos,r){
    put(pots,pos,r,pick([0xfff3de,0xffddd9,0xffffff]));
    shadowList.push([pos,r*.98]);
    return pos.clone().add(V(0,r,0));
  }
  function bouquet(p,s,type,palette,n=4,pot=false){
    const root=pot ? potted(p,.247*s) : p;
    const small=type===daisies||type===sprays;
    const w=(small?.31:.36)*s;
    const start=rand()*TAU;
    target(root.clone().add(V(0,.54*s,0)),(small?.59:.665)*s,1.03);
    if(type===hydrangeas&&pot)target(root.clone().add(V(.14*s,.79*s,0)),.628*s,1);
    if(!pot) shadowList.push([p,.64*s]);
    rosette(root,s,12);
    for(let i=0;i<n;i++){
      const a=i*2.399+start, offset=Math.sqrt(i/n);
      const h=.92-.39*offset+between(-.06,.1);
      const base=root.clone().add(radial(a,w*offset*(pot?.36:.57)));
      const end=root.clone().add(radial(a,w*offset*1.25,h*s));
      const size=between(.92,1.14)*(small?.134:type===hydrangeas?.259:.242)*s;
      branch(base,end,s,small?3:6);
      if(i>0&&!small)rosette(base,s*.92,7);
      const dir=radial(a,.6,between(.25,.92)).add(V(0,0,.57)).normalize();
      flower(type,end,size,pick(palette),dir);
    }
    // Baby's breath, interspersed among the taller flowers.
    if(!small)for(let i=0;i<3;i++){
      const d=radial(i*2.4+start,between(.28,.52)*s,between(.19,.48)*s);
      const q=root.clone().add(d);
      branch(root,q,s*.67,2);
      flower(i%3===0?daisies:sprays,q,between(.06,.105)*s,pick(i%3===0?ivory:palette));
    }
  }

  beds.forEach(([p,s,kind],i)=>{
    const palette=[rosePink,sky,ivory][kind], type=[roses,hydrangeas,daisies][kind]
    rootY=p.y
    bouquet(p,s,type,palette,kind===2?5:3)
    if(i%2===0)rosette(p.clone().add(V(.26,0,.26)),s*1.25,7)
  })
  rootY=0
  for(let i=0;i<900;i++){
    const x=between(-24,24),z=between(5.4,34.7)
    if(x>8&&x<15.3&&z>27.6)continue
    if((x/24.5)**2+((z-20)/14.3)**2>1||collision(x,z,1.2))continue
    const r=Math.hypot(x+12.7,z-20.2),rr=Math.hypot(x-4,z-12.9),rl=Math.hypot((x-11.8)/8.3,(z-23.5)/6.06)
    if(r<9.4||rr<8.18||rl<1.21||Math.abs(x+2.74)<2.3||Math.abs(z-25.5)<1.7&&x<5||z<14&&z>8||Math.abs(z-19)<2)continue
    const p=V(x,0,z),s=between(.6,1.3)
    rosette(p,.65*s,6)
    for(let j=0;j<2;j++){
      const end=p.clone().add(radial(j*2.4,s*.15,between(.18,.38)*s))
      stem(p,end,.009);flower(daisies,end,between(.08,.17)*s,pick(ivory))
    }
  }
  // Fine, tapering sprays soften the transition between the leafy rosettes
  // and the much wider heads of the roses and hydrangeas.
  const heads=[...roses.transforms,...hydrangeas.transforms].map(m=>
    new THREE.Sphere(V().setFromMatrixPosition(m),1.16*m.getMaxScaleOnAxis()))
  const stalk=new THREE.Line3(),nearest=V()
  beds.forEach(([p,s,kind],i)=>{
    if(kind===2||i%3===1)return
    rootY=p.y
    const nearby=heads.filter(h=>h.distanceToPoint(p)<1.1*s)
    for(const side of [-1,1]){
      // Fit the entire flower spike into a gap, including in adjacent beds.
      const angle=side*between(.89,1.54),height=between(.44,.68)*s
      const root=stalk.start,tip=stalk.end
      const fit=(offset,h)=>{
        const a=angle+offset*side
        root.copy(p).add(radial(a,.16*s))
        tip.copy(root).add(radial(a,.38*s,h))
        return !nearby.some(head=>head.distanceToPoint(stalk.closestPointToPoint(head.center,true,nearest))<.125*s)
      }
      const offsets=[0,.56,-.56,1.12,-1.12]
      if(!offsets.some(o=>fit(o,height))&&!offsets.some(o=>fit(o,.315*s)))continue
      const a=Math.atan2(tip.x-root.x,tip.z-root.z)
      branch(root,tip,.62*s,3)
      const color=c(pick(kind===0?mauve:cream))
      for(let j=0;j<6;j++){
        const u=j/5,k=j*2.4+a
        const base=root.clone().lerp(tip,.63+.37*u)
        const end=base.clone().add(radial(k,s*(.073-.044*u),s*.044))
        stem(base,end,.0045*s)
        flower(sprays,end,s*(.061-.019*u),color.clone().lerp(c(0xfff7ed),u*.81),radial(k,.74,.63+u))
      }
    }
  })
  const petal=botanicMaterial(false),leafFinish=botanicMaterial(true)
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
  breeze(depth,clock)
  const windy=new Set()
  const levels=[]
  for(const [b,name,shade,fine] of [[leaves,"枝叶",false,leafModel(true)],[roses,"蔷薇",true,roseModel(true)],
    [segments,"花茎",false],[sprays,"小花",false,sprayModel(false,true)],
    [hydrangeas,"绣球花",true,sprayModel(true,true)],[daisies,"雏菊",true,daisyModel(true)],[pots,"花盆",true]]){
    if(!b.transforms.length)continue
    const material=b===leaves?leafFinish:fine?petal:
      new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:!!b.geo.attributes.color})
    if(b!==pots&&!windy.has(material)){breeze(material,clock);windy.add(material)}
    const make=geo=>{
      geo.setAttribute('rootHeight',new THREE.InstancedBufferAttribute(new Float32Array(b.roots),1))
      const mesh=new THREE.InstancedMesh(geo,material,b.transforms.length)
      if(shade&&b!==pots)mesh.customDepthMaterial=depth
      mesh.name=name; mesh.receiveShadow=true; mesh.castShadow=shade
      garden.add(mesh)
      return mesh
    }
    const far=make(b.geo)
    b.transforms.forEach((m,i)=>{far.setMatrixAt(i,m);far.setColorAt(i,b.colors[i])})
    far.computeBoundingSphere()
    if(!fine)continue
    const near=make(fine)
    near.count=0
    near.visible=false
    near.boundingSphere=far.boundingSphere.clone()
    const useFine=new Uint8Array(b.transforms.length)
    levels.push(eye=>{
      // Hysteresis avoids changing batches repeatedly at the boundary.
      let dirty=false
      for(let i=0;i<useFine.length;i++){
        const m=b.transforms[i].elements
        const d2=(m[12]-eye.x)**2+(m[13]-eye.y)**2+(m[14]-eye.z)**2
        const fine=Number(d2<(useFine[i]?100:81))
        if(fine!==useFine[i]){useFine[i]=fine;dirty=true}
      }
      if(!dirty)return
      near.count=far.count=0
      b.transforms.forEach((m,i)=>{
        const mesh=useFine[i]?near:far
        mesh.geometry.attributes.rootHeight.setX(mesh.count,b.roots[i])
        mesh.setMatrixAt(mesh.count,m);mesh.setColorAt(mesh.count++,b.colors[i])
      })
      for(const mesh of [near,far]){
        mesh.visible=mesh.count>0
        if(mesh.visible)mesh.geometry.attributes.rootHeight.needsUpdate=mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
      }
    })
  }
  const shadeGeo=new THREE.CircleGeometry(1,20);
  const rgba=new Float32Array(shadeGeo.attributes.position.count*4);
  rgba[3]=.34;
  shadeGeo.setAttribute("color",new THREE.BufferAttribute(rgba,4));
  const shadows=new THREE.InstancedMesh(shadeGeo,new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1
  }),shadowList.length);
  shadows.name="花丛投影";
  shadows.renderOrder=-103;
  cursor.rotation.set(-PI/2,0,0);
  shadowList.forEach(([p,r],i)=>{
    cursor.position.copy(p);cursor.scale.setScalar(r);cursor.position.y+=.003;
    cursor.updateMatrix();shadows.setMatrixAt(i,cursor.matrix);
  });
  garden.add(shadows);

  const lastEye=V(0,Infinity,0)
  function detailAt(eye){
    if(eye.distanceToSquared(lastEye)<.16)return
    lastEye.copy(eye)
    for(const select of levels)select(eye)
  }
  return {flowerTargets,detailAt,...butterflyGarden(garden,rand)};
}

function butterflyGarden(parent,rand){
  const wingModel=sculpt((vert,face,patch)=>{
    function lobe(outline,origin,tint){
      const v=vert(V(origin[0],0,origin[1]),c(tint));
      const n=outline.length;
      for(let i=0;i<n;i++){
        const [x,z]=outline[i];
        vert(V(x*.86,.024,z*.86),c(0xfff4ed));
        vert(V(x,.04,z),c(0x8f5774));
      }
      for(let i=0;i<n;i++){
        const a=v+1+2*i,b=v+1+2*((i+1)%n);
        face(v,a,b);face(a,b,b+1);face(b+1,a+1,a);
      }
    }
    lobe([[.014,-.14],[.2,-.52],[.34,-.68],[.48,-.55],[.6,-.54],[.73,-.4],[.72,-.20],[.51,.09],[.1,.19]],[.25,-.2],0xd784ee);
    lobe([[.02,-.12],[.45,-.22],[.83,-.1],[.99,.22],[.95,.47],[.74,.45],[.37,.3],[.04,.14]],[.52,.12],0xffda8f);
    patch(5,2,(u,v)=>[V(.03*cos(TAU*u),.03*sin(TAU*u),v*.61-.32),c(0x633858)]);
  });
  const petalModel=sculpt((vert,face,patch)=>{
    patch(3,3,(u,v)=>[V((u-.5)*(.42+.73*sin(2.68*v)),.16*(1-v)+.12*cos(TAU*u),v-.55),c(0xff779a).lerp(c(0xfffaf1),v)]);
  });
  const wingMat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true,emissive:0xffc289,emissiveIntensity:.17});
  const petalMat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true,emissive:0xffad9c,emissiveIntensity:.13});
  const wings=new THREE.InstancedMesh(wingModel,wingMat,32);
  const petals=new THREE.InstancedMesh(petalModel,petalMat,68);
  petals.name="落英"; wings.name="蝴蝶";
  for(const m of [wings,petals]){
    m.frustumCulled=false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(m);
  }
  const colors=[0x89cfff,0xffb3d9,0xffdb76,0xc9afff,0xffedbd];
  for(let i=0;i<wings.count;i++)wings.setColorAt(i,c(colors[Math.floor(i/2)%colors.length]));
  for(let i=0;i<petals.count;i++)petals.setColorAt(i,c([0xffffff,0xffcacc,0xffacd6,0xffddae,0xffeaff][i%5]));
  const resting=[[-5.1,1.4,28.5],[.5,1.6,24],[18,2.1,26],[10,1.8,17],[-8,1.6,12],[9,11,-16],[-11,5.1,3]];
  const burst=Array.from({length:petals.count},(_,i)=>({
    a:i*2.4,r:.53+rand()*1.95,h:1.18+rand()*2.35,s:.54+rand()*.54,l:2.04+rand()*1.63
  }));
  let now=0,start=-100;
  const center=V(), body=new THREE.Object3D(), local=new THREE.Matrix4(), out=new THREE.Matrix4();
  function bloom(x,y,z){
    center.set(x,y,z); start=now;
  }
  function update(t,night){
    now=t;
    wingMat.emissiveIntensity=.12+.26*night;
    petalMat.emissiveIntensity=.06+.30*night;
    const time=now-start;
    wings.count=time<4.6?32:resting.length*2;
    petals.count=time<3.72?burst.length:0;
    for(let i=0;i<wings.count/2;i++){
      const theta=t*(.66+.072*i)+i*2.37;
      let turn=theta+PI/2,s=.085+.021*cos(i*4.52);
      if(i<resting.length){
        const [x,y,z]=resting[i];
        body.position.set(x+.68*sin(theta),y+.211*sin(3.7*theta)+.114*cos(theta*2.47),z+.41*cos(theta));
      }else{
        const f=time/4.6,a=i*2.4+1.33*sin(f*2.51);
        turn=a+.35;
        const d=.085+f*5*burst[i].s;
        body.position.set(center.x+sin(a)*d,center.y+f*4.4*burst[i].s+.187*sin(11*f+i),center.z+cos(a)*d);
        s*=1.65*Math.min(1,f*9,(1-f)*3.5);
      }
      body.rotation.set(-.38+.16*sin(theta*3),turn,.27*sin(theta*2),"YXZ");
      body.scale.setScalar(s);
      body.updateMatrix();
      const flap=.54+.61*sin(t*(26.2+i*.42)+i*3.1);
      wings.setMatrixAt(2*i,out.multiplyMatrices(body.matrix,local.makeRotationZ(flap)));
      wings.setMatrixAt(2*i+1,out.multiplyMatrices(body.matrix,local.makeRotationZ(PI-flap)));
    }
    wings.instanceMatrix.needsUpdate=true;
    for(let i=0;i<petals.count;i++){
      const p=burst[i], f=Math.min(1,time/p.l);
      const a=p.a+f*2.97, w=p.r*(1-pow(1-f,2));
      body.position.set(center.x+sin(a)*w,center.y+4*f*(1-f)*p.h-.34*f,center.z+cos(a)*w);
      body.scale.setScalar(.154*p.s*Math.min(1,11*f,(1-f)*3));
      body.rotation.set(p.a+11*f,a*2,sin(a*1.4)*PI);
      body.updateMatrix();
      petals.setMatrixAt(i,body.matrix);
    }
    if(petals.count)petals.instanceMatrix.needsUpdate=true;
  }
  update(0,0);
  return {bloom,update};
}
