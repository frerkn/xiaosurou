import * as T from '../../vendor/three.module.min.js?v=1'
import {seed} from './park.js?v=1'

// A tile fixed to the part, with mipmaps so the weave disappears gently at
// a distance. R is fine grain, G carries interlaced warp and weft.
const size=256, pixels=new Uint8Array(size*size*2), random=seed(130)
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=2*(y*size+x)
  const odd=((x>>2)+(y>>2))&1
  pixels[i]=255*random()
  pixels[i+1]=128+74*Math.sin(Math.PI*.5*(odd?x:y))+47*(random()-.5)
}
const surface=new T.DataTexture(pixels,size,size,T.RGFormat)
surface.wrapS=surface.wrapT=T.RepeatWrapping
surface.magFilter=T.LinearFilter
surface.minFilter=T.LinearMipmapLinearFilter
surface.generateMipmaps=true
surface.needsUpdate=true

// Many rigid parts share a single draw. The warm brass palette is distinct
// from the painted panels, so keep different responses within the batch.
export function finishRide(mat,fabric=false){
  mat.roughness=fabric ? .89 : Math.max(mat.roughness,mat.metalness>.12 ? .39 : .59)
  mat.customProgramCacheKey=()=>fabric?'woven':'paint'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.surfaceTile={value:surface}
    shader.vertexShader='varying vec3 vLocal;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      vLocal=position;
      #ifdef USE_INSTANCING
        vLocal=(instanceMatrix*vec4(position,1.)).xyz;
      #endif`)
    shader.fragmentShader='varying vec3 vLocal; uniform sampler2D surfaceTile;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        vec2 uvPart=vLocal.xy+vec2(.71,.52)*vLocal.z;
        vec2 grain=texture2D(surfaceTile,uvPart*1.13).rg-.5;
        ${fabric?`
          diffuseColor.rgb*=1.+grain.r*.105+grain.g*.24;
        `:`
          float brass=smoothstep(.085,.22,diffuseColor.g-diffuseColor.b)
                     *smoothstep(.04,.22,diffuseColor.r-diffuseColor.g);
          diffuseColor.rgb*=1.+grain.r*.06;
          roughnessFactor=mix(roughnessFactor,.39,brass)+.084*grain.r;
          metalnessFactor=mix(metalnessFactor,.32,brass);
        `}
      `)
      .replace('#include <opaque_fragment>',`
        float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        ${fabric?`
          outgoingLight+=totalDiffuse*(.34*rim*rim);
        `:`
          // A broad, warm horizon reflected by the brass. Scale it with
          // indirect illumination so it fades as night falls.
          vec3 refl=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
          float sky=smoothstep(-.4,.44,refl.y);
          float band=exp(-18.*(refl.y-.14)*(refl.y-.14));
          outgoingLight+=reflectedLight.indirectDiffuse*brass*(.19+.37*sky+.72*band);
          outgoingLight+=reflectedLight.indirectDiffuse*rim*rim*.115;
        `}
        #include <opaque_fragment>`)
  }
  return mat
}
