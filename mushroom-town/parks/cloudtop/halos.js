import * as T from '../../vendor/three.module.min.js?v=1'
// Bulbs use local coordinates so their halos stay on the moving ride.
const night={value:0},viewHeight={value:900}
const mat=new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  uniforms:{night,viewHeight},
  vertexShader:`
    uniform float viewHeight,night;
    varying float intensity;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      float distanceToEye=-mv.z;
      mv.xyz-=normalize(mv.xyz)*.123;
      gl_Position=projectionMatrix*mv;
      float size=.42*projectionMatrix[1][1]*viewHeight/max(.2,distanceToEye);
      gl_PointSize=clamp(size,7.,108.);
      // Subpixel bulbs fade into the scenery instead of flashing as a
      // whole point crosses a narrow railing.
      intensity=(.19+.72*night)*smoothstep(.57,3.,distanceToEye)
        *mix(.28,1.,smoothstep(1.5,6.5,size));
    }
  `,
  fragmentShader:`
    varying float intensity;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float r=length(p);
      float a=exp(-34.*r*r)*.36+exp(-169.*r*r)*.67;
      gl_FragColor=vec4(1.,.69,.29,intensity*a);
    }
  `})
export function halos(parent,xyz){
  if(!xyz?.length)return
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  const spark=new T.Points(g,mat);spark.renderOrder=-101;parent.add(spark)
}
export function tuneLights(n,h){night.value=n;viewHeight.value=h}
