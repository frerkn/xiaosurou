// 蘑菇小镇 × cloudtop-park (0.2.47): 原版 src 文件整份抬来 (只改 import 路径: three 用小镇 vendor, 同目录模块带 ?v=1)
import * as T from '../../vendor/three.module.min.js?v=1'

// Fixed lamps. Bake their footprints on the dense terrain mesh, then
// modulate with the time of day. No shadow-map passes per lamp.
export function lightPaths(grounds,fixtures,lamps,level){
  const tint='vec3(1.,.565,.205)'
  function illuminate(material,vertex,fragment,key){
    const prev=material.onBeforeCompile
    const base=material.customProgramCacheKey()
    material.customProgramCacheKey=()=>base+key
    material.onBeforeCompile=(shader,renderer)=>{
      prev.call(material,shader,renderer)
      shader.uniforms.lampLevel=level
      shader.vertexShader=vertex[0]+"\n"+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n'+vertex[1])
      shader.fragmentShader='uniform float lampLevel;'+fragment[0]+"\n"+shader.fragmentShader.replace(
        '#include <opaque_fragment>',fragment[1]+'\n#include <opaque_fragment>')
    }
  }
  for(const {geometry:g} of grounds){
    const p=g.attributes.position,pool=new Float32Array(p.count)
    for(let i=0;i<p.count;i++){
      for(const lamp of lamps){
        const y=lamp.y-p.getY(i)
        if(y<1.7||y>4)continue
        const d2=(p.getX(i)-lamp.x)**2+(p.getZ(i)-lamp.z)**2
        if(d2<36)pool[i]+=.63*Math.exp(-d2*.34)+.21*Math.exp(-d2*.14)
      }
    }
    g.setAttribute('lampPool',new T.BufferAttribute(pool,1))
  }
  for(const material of new Set(grounds.map(m=>m.material)))illuminate(material,
    ['attribute float lampPool; varying float lightAt;','lightAt=lampPool;'],
    ['varying float lightAt;',`outgoingLight+=diffuseColor.rgb*${tint}*lampLevel*min(lightAt,1.05);`],'pools')
  // Railings and steps are large instances. Evaluate the two closest lamps
  // at each fragment so the pool flows smoothly across individual treads.
  for(const mesh of fixtures){
    if(!mesh.isInstancedMesh)continue
    const a=[],b=[],m=new T.Matrix4(),p=new T.Vector3()
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,m);p.setFromMatrixPosition(m)
      const near=lamps.slice().sort((x,y)=>p.distanceToSquared(x)-p.distanceToSquared(y))
      a.push(...near[0].toArray());b.push(...near[1].toArray())
    }
    mesh.geometry.setAttribute('lampA',new T.InstancedBufferAttribute(new Float32Array(a),3))
    mesh.geometry.setAttribute('lampB',new T.InstancedBufferAttribute(new Float32Array(b),3))
  }
  const vary='varying vec3 toA,toB;'
  illuminate(fixtures[0].material,
    ['attribute vec3 lampA,lampB;'+vary,`
      vec3 at=(instanceMatrix*vec4(position,1.)).xyz;
      toA=lampA-at;toB=lampB-at;`],
    [vary+`float pool(vec3 d){
      return exp(-.23*dot(d.xz,d.xz)-.22*(d.y-2.4)*(d.y-2.4));
    }`,`outgoingLight+=diffuseColor.rgb*${tint}*lampLevel*.71*(pool(toA)+pool(toB));`],'lamplit')
}
