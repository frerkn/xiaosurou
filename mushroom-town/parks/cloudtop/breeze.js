// 蘑菇小镇 × cloudtop-park (0.2.46): 风场 (草 / 花共用) —— 从原版 src/breeze.js 原样移植, 只换 three 的 import 路径。
import * as T from '../../vendor/three.module.min.js?v=1'

// One wind field for grass and flowers, sampled in park coordinates.
export function breeze(material,clock,grass=false){
  const compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+(grass?'grassWind':'flowerWind')
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer)
    shader.uniforms.windTime=clock
    shader.vertexShader='uniform float windTime; attribute float rootHeight;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',T.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix',`
        vec3 w=mvPosition.xyz;
        float h=clamp(w.y-rootHeight,0.,1.6);
        float gust=sin(1.52*windTime-.84*w.x-.36*w.z)+.39*sin(2.76*windTime+.72*w.z-.43*w.x);
        float bend=${grass?'h*.235':'h*(.033+.022*h)'};
        mvPosition.xz+=bend*vec2(gust,.44*sin(w.x*.55+1.73*windTime)+.23*gust);
        mvPosition = modelViewMatrix`))
  }
}
