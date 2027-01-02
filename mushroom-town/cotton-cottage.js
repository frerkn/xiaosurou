// 蘑菇小镇 · 棉花糖小屋 (cotton-cottage) —— 由 cotton-cottage 源文件 + 接入层拼成 (0.2.49)
import * as THREE from './vendor/three.module.min.js?v=1';

// ---- three@0.170.0 examples: RoundedBoxGeometry (原 RoundedBoxGeometry.js, 改走 THREE 命名空间) ----
const RoundedBoxGeometry = (() => {
  const { BoxGeometry, Vector3 } = THREE;
const _tempNormal = new Vector3();

function getUv( faceDirVector, normal, uvAxis, projectionAxis, radius, sideLength ) {

	const totArcLength = 2 * Math.PI * radius / 4;

	// length of the planes between the arcs on each axis
	const centerLength = Math.max( sideLength - 2 * radius, 0 );
	const halfArc = Math.PI / 4;

	// Get the vector projected onto the Y plane
	_tempNormal.copy( normal );
	_tempNormal[ projectionAxis ] = 0;
	_tempNormal.normalize();

	// total amount of UV space alloted to a single arc
	const arcUvRatio = 0.5 * totArcLength / ( totArcLength + centerLength );

	// the distance along one arc the point is at
	const arcAngleRatio = 1.0 - ( _tempNormal.angleTo( faceDirVector ) / halfArc );

	if ( Math.sign( _tempNormal[ uvAxis ] ) === 1 ) {

		return arcAngleRatio * arcUvRatio;

	} else {

		// total amount of UV space alloted to the plane between the arcs
		const lenUv = centerLength / ( totArcLength + centerLength );
		return lenUv + arcUvRatio + arcUvRatio * ( 1.0 - arcAngleRatio );

	}

}

class RoundedBoxGeometry extends BoxGeometry {

	constructor( width = 1, height = 1, depth = 1, segments = 2, radius = 0.1 ) {

		// ensure segments is odd so we have a plane connecting the rounded corners
		segments = segments * 2 + 1;

		// ensure radius isn't bigger than shortest side
		radius = Math.min( width / 2, height / 2, depth / 2, radius );

		super( 1, 1, 1, segments, segments, segments );

		// if we just have one segment we're the same as a regular box
		if ( segments === 1 ) return;

		const geometry2 = this.toNonIndexed();

		this.index = null;
		this.attributes.position = geometry2.attributes.position;
		this.attributes.normal = geometry2.attributes.normal;
		this.attributes.uv = geometry2.attributes.uv;

		//

		const position = new Vector3();
		const normal = new Vector3();

		const box = new Vector3( width, height, depth ).divideScalar( 2 ).subScalar( radius );

		const positions = this.attributes.position.array;
		const normals = this.attributes.normal.array;
		const uvs = this.attributes.uv.array;

		const faceTris = positions.length / 6;
		const faceDirVector = new Vector3();
		const halfSegmentSize = 0.5 / segments;

		for ( let i = 0, j = 0; i < positions.length; i += 3, j += 2 ) {

			position.fromArray( positions, i );
			normal.copy( position );
			normal.x -= Math.sign( normal.x ) * halfSegmentSize;
			normal.y -= Math.sign( normal.y ) * halfSegmentSize;
			normal.z -= Math.sign( normal.z ) * halfSegmentSize;
			normal.normalize();

			positions[ i + 0 ] = box.x * Math.sign( position.x ) + normal.x * radius;
			positions[ i + 1 ] = box.y * Math.sign( position.y ) + normal.y * radius;
			positions[ i + 2 ] = box.z * Math.sign( position.z ) + normal.z * radius;

			normals[ i + 0 ] = normal.x;
			normals[ i + 1 ] = normal.y;
			normals[ i + 2 ] = normal.z;

			const side = Math.floor( i / faceTris );

			switch ( side ) {

				case 0: // right

					// generate UVs along Z then Y
					faceDirVector.set( 1, 0, 0 );
					uvs[ j + 0 ] = getUv( faceDirVector, normal, 'z', 'y', radius, depth );
					uvs[ j + 1 ] = 1.0 - getUv( faceDirVector, normal, 'y', 'z', radius, height );
					break;

				case 1: // left

					// generate UVs along Z then Y
					faceDirVector.set( - 1, 0, 0 );
					uvs[ j + 0 ] = 1.0 - getUv( faceDirVector, normal, 'z', 'y', radius, depth );
					uvs[ j + 1 ] = 1.0 - getUv( faceDirVector, normal, 'y', 'z', radius, height );
					break;

				case 2: // top

					// generate UVs along X then Z
					faceDirVector.set( 0, 1, 0 );
					uvs[ j + 0 ] = 1.0 - getUv( faceDirVector, normal, 'x', 'z', radius, width );
					uvs[ j + 1 ] = getUv( faceDirVector, normal, 'z', 'x', radius, depth );
					break;

				case 3: // bottom

					// generate UVs along X then Z
					faceDirVector.set( 0, - 1, 0 );
					uvs[ j + 0 ] = 1.0 - getUv( faceDirVector, normal, 'x', 'z', radius, width );
					uvs[ j + 1 ] = 1.0 - getUv( faceDirVector, normal, 'z', 'x', radius, depth );
					break;

				case 4: // front

					// generate UVs along X then Y
					faceDirVector.set( 0, 0, 1 );
					uvs[ j + 0 ] = 1.0 - getUv( faceDirVector, normal, 'x', 'y', radius, width );
					uvs[ j + 1 ] = 1.0 - getUv( faceDirVector, normal, 'y', 'x', radius, height );
					break;

				case 5: // back

					// generate UVs along X then Y
					faceDirVector.set( 0, 0, - 1 );
					uvs[ j + 0 ] = getUv( faceDirVector, normal, 'x', 'y', radius, width );
					uvs[ j + 1 ] = 1.0 - getUv( faceDirVector, normal, 'y', 'x', radius, height );
					break;

			}

		}

	}

}
  return RoundedBoxGeometry;
})();

// ---- 伪随机 (原 sky.js 的 seeded; 云海不要) ----
function seeded(seed) {
  return () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
}

// ---- 草地岛 + 石头小路 (原 land.js) ----
const buildLand = (() => {
  const T = THREE;
function buildLand(scene){
  const rand=seeded(16354), tau=Math.PI*2
  // Painted grass and soft ambient occlusion at the foot of the two walls.
  const canvas=document.createElement('canvas')
  canvas.width=1536;canvas.height=1152
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#b6c576'
  ctx.fillRect(0,0,1536,1152)
  for(const [n,r,a] of [[505,108,.18],[6100,20,.24],[115000,3,.45]]){
    ctx.globalAlpha=a
    for(let i=0;i<n;i++){
      ctx.fillStyle=['#8aaf62','#e8dc81','#f4eeac','#a19c52','#98b067','#ccd687'][Math.floor(rand()*6)]
      ctx.beginPath()
      ctx.ellipse(rand()*1536,rand()*1152,r*(.3+rand()),r*(.18+rand()*.63),rand()*tau,0,tau)
      ctx.fill()
    }
  }
  ctx.globalAlpha=1
  for(const [x,z,r] of [[2.22,-1.35,3],[-2.75,-1,2.7]]){
    const px=(x+7.5)*102.4,py=(5.7-z)*101.05
    const sh=ctx.createRadialGradient(px,py,r*98,px,py,r*130)
    sh.addColorStop(0,'#624d35ca'); sh.addColorStop(.33,'#84612c80');sh.addColorStop(1,'#91713700')
    ctx.fillStyle=sh
    ctx.fillRect(0,0,1536,1152)
  }
  const grass=new T.CanvasTexture(canvas)
  grass.colorSpace=T.SRGBColorSpace
  grass.anisotropy=4
  const ground=new T.Mesh(new T.CylinderGeometry(1,.96,.109,112),
    [new T.MeshLambertMaterial({color:0xfed6d1}),new T.MeshLambertMaterial({map:grass}),new T.MeshLambertMaterial({color:0xf6bfce})])
  ground.scale.set(7.5,1,5.7);ground.position.y=-.056;
  const uv=ground.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getY(i),uv.getX(i))
  ground.receiveShadow=true
  scene.add(ground)
  const path=new T.CatmullRomCurve3([[-3.64,0,4.63],[-2.34,0,3.84],[-1.33,0,2.54],[-1.61,0,1.39]].map(a=>new T.Vector3(...a)))
  const tile=new T.CylinderGeometry(1,.93,1,18,2)
  const stones=new T.InstancedMesh(tile,new T.MeshStandardMaterial({roughness:.69}),70)
  let index=0
  const obj=new T.Object3D()
  function stone(p,r,d,a,h=0.031){
    obj.position.copy(p)
    obj.scale.set(r,.064,d)
    obj.position.y=h-.032
    obj.rotation.y=a
    obj.updateMatrix()
    stones.setMatrixAt(index,obj.matrix)
    stones.setColorAt(index,new T.Color([0xf8ccad,0xffead7,0xffe1ca,0xeeb8a6,0xf9dbc9][Math.floor(rand()*5)]))
    index++
  }
  for(let i=0;i<8;i++){
    const p=path.getPointAt(i/8),w=path.getTangentAt(i/8)
    const yaw=Math.atan2(w.x,w.z)
    if(i%3===1){
      stone(p.clone().addScaledVector(new T.Vector3(w.z,0,-w.x),.3),.32,.22,yaw)
      stone(p.clone().addScaledVector(new T.Vector3(w.z,0,-w.x),-.3),.31,.21,yaw)
    }else stone(p,.57+rand()*.08,.26,yaw+rand()*.04)
    for(const s of [-1,1]){
      const q=p.clone().addScaledVector(new T.Vector3(w.z,0,-w.x),s*(.64+rand()*.1))
      stone(q,.06+rand()*.041,.066+rand()*.11,yaw+.25)
    }
  }
  for(let i=0;i<10;i++)stone(new T.Vector3(-.77+i*.38,0,2.54-.34*Math.sin(3.14*i/9)),.21,.21+rand()*.15,rand()*.38)
  stones.count=index
  stones.castShadow=stones.receiveShadow=true
  scene.add(stones)
  const verts=[],colors=[]
  const tints=[0xd3e17c,0xffefaa,0x799d4a,0x9fc061,0xcfe596].map(k=>new T.Color(k))
  for(let i=0;i<14800;i++){
    const a=tau*rand(), r=.55+.45*rand(), x=Math.sin(a)*7.48*r,z=Math.cos(a)*5.68*r
    if(Math.hypot(x-2.22,z+1.35)<3||Math.hypot(x+2.75,z+1)<2.7||
      (z>1.82&&x>-4.4&&x<4.9&&r<.934)||
      (z>3&&(Math.abs(x+3.65)<1.13||Math.abs(x-2.6)<1.25))) continue
    const t=tints[Math.floor(rand()*5)]
    for(let j=0;j<3;j++){
      const f=a+j*2, dx=Math.cos(f),dz=Math.sin(f),h=(.035+rand()*.096)
      verts.push(x-.01*dx,0,z-.01*dz,x+.01*dx,0,z+.01*dz,x+h*dx*.71,h,z+h*dz*.71)
      colors.push(t.r*.6,t.g*.65,t.b*.5,t.r*.6,t.g*.65,t.b*.5,t.r,t.g,t.b)
    }
  }
  const blades=new T.BufferGeometry()
  blades.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  blades.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const turf=new T.Mesh(blades,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  blades.computeVertexNormals()
  turf.receiveShadow=true
  scene.add(turf)
  return {ground,path}
}
  return buildLand;
})();

// ---- 双圆塔屋 (原 cottage.js) ----
const buildCottage = (() => {
// The rooms are two intersecting cylinders. Their floors share the same chord,
// so the passage between the two remains open all the way up to the ceiling.
function buildCottage(scene) {
  const { sin,cos,sqrt,PI,acos,atan2 } = Math
  const tau=PI*2, V=THREE.Vector3, M=THREE.Matrix4
  const chalk=0xffeedc, ivory=0xfff8e9, plaster=0xffebde, blush=0xffc8bd, rose=0xe9948b,
    peach=0xecab93, gold=0xf4bb67, darkGold=0xb87238, oak=0xb96854, wine=0x953e49, blue=0x8cacd7
  const asColor = new Map()
  const room=new THREE.Group()
  room.name='云屋'
  scene.add(room)
  const basic=()=>new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.83})
  const gilt=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.26,metalness:.27})
  // Glass keeps its transparency from indoors. From the outside the bright
  // sky catches the edges, while the lamps are reflected in the centre.
  const lights={dusk:{value:0},power:{value:1},tick:{value:0}}
  const glass=new THREE.ShaderMaterial({uniforms:lights,side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 pane;
      varying vec3 eye;
      varying vec3 direction;
      void main(){
        pane=uv;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;
        direction=normalMatrix*normal;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 pane;
      varying vec3 eye;
      varying vec3 direction;
      uniform float dusk,power;
      void main(){
        vec3 v=normalize(eye),n=normalize(direction);
        float f=dot(n,v), facing=smoothstep(-.12,.03,f);
        float fresnel=pow(1.-abs(f),3.);
        float center=max(0.,1.-length((pane-vec2(.5,.49))*vec2(1.73,1.47)));
        float diagonal=fract(.87*pane.x-.49*pane.y+.22*v.x-.11*v.y);
        float reflection=.27*exp(-100.*pow(abs(diagonal-.72),2.))
                         +.25*exp(-1650.*pow(abs(diagonal-.6),2.));
        vec3 sky=mix(vec3(.19,.24,.69),vec3(.064,.047,.235),dusk);
        sky+=vec3(.26,.39,.5)*fresnel+vec3(reflection)*(.85-.66*dusk);
        vec3 amber=mix(vec3(.7,.135,.038),vec3(1.46,.93,.36),center);
        vec3 tint=mix(sky,amber,power*(.24+.7*dusk)*facing);
        float alpha=mix(.087,.305+.265*fresnel+.28*dusk*power,facing);
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }`})
  glass.forceSinglePass=true
  const lum=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,emissive:0xffb44e})
  const shell=basic(), parts=new Map(), dims=new V(), orient=new THREE.Quaternion()
  let frame=new M(), group=room, bend=0
  const dir=new V(0,1,0), tmp=new V(), m3=new THREE.Matrix3()
  function transform(x,y,z,ry=0,rz=0,rx=0){
    return new M().makeRotationFromEuler(new THREE.Euler(rx,ry,rz,'YXZ')).setPosition(x,y,z)
  }
  function local(x,y,z,a,fn,rz=0,rx=0){
    const save=frame
    frame=frame.clone().multiply(transform(x,y,z,a,rz,rx))
    fn()
    frame=save
  }
  function layer(name){
    const g=new THREE.Group()
    g.name=name
    room.add(g)
    return g
  }
  const entry=layer('奶油木门'), portal=layer('门框'), lamps=layer('琥珀灯盏'), piano=layer('云中三角琴')
  const unitCube=new THREE.BoxGeometry(), oval=new THREE.SphereGeometry(1,12,8), bead=new THREE.SphereGeometry(1,7,5)
  const rods=new Map(), rounds = new Map()
  function barrel(n,ratio=1){
    const key=n+'_'+ratio
    if(!rods.has(key)) rods.set(key,new THREE.CylinderGeometry(ratio,1,1,n))
    return rods.get(key)
  }
  function bendPoint(p){
    if(!bend)return p
    const a=p.x/bend, r=bend+p.z
    p.set(sin(a)*r,p.y,cos(a)*r-bend)
    return p
  }
  function geometry(g,mat,color,m=new M()){
    if(!parts.has(group))parts.set(group,new Map())
    const batches=parts.get(group)
    if(!batches.has(mat))batches.set(mat,{p:[],n:[],c:[],idx:[],uv:[]})
    const b=batches.get(mat), offset=b.p.length/3, pos=g.attributes.position, norm=g.attributes.normal, shade=g.attributes.shade
    if(!asColor.has(color))asColor.set(color,new THREE.Color(color))
    const tint=asColor.get(color)
    const trans=bend?m:frame.clone().multiply(m)
    if(mat===glass){
      g.computeBoundingBox()
      const {max,min}=g.boundingBox
      for(let i=0;i<pos.count;i++)
        b.uv.push((pos.getX(i)-min.x)/(max.x-min.x),(pos.getY(i)-min.y)/(max.y-min.y))
    }
    m3.getNormalMatrix(trans)
    for(let i=0;i<pos.count;i++){
      tmp.fromBufferAttribute(pos,i).applyMatrix4(trans)
      const a=bend?tmp.x/bend:0
      if(bend)bendPoint(tmp).applyMatrix4(frame)
      b.p.push(tmp.x,tmp.y,tmp.z)
      tmp.fromBufferAttribute(norm,i).applyNormalMatrix(m3)
      if(bend)tmp.applyAxisAngle(dir,a).transformDirection(frame)
      b.n.push(tmp.x,tmp.y,tmp.z)
      const occlusion=shade?shade.getX(i):0
      b.c.push(tint.r*(1-.74*occlusion),tint.g*(1-occlusion),tint.b*(1-.94*occlusion))
    }
    if(g.index)for(const n of g.index.array)b.idx.push(n+offset)
    else for(let i=0;i<pos.count;i++)b.idx.push(offset+i)
  }
  const shape=(g,x,y,z,w,h,d,c,mat,ry=0,rz=0,rx=0)=>geometry(g,mat,c,transform(x,y,z,ry,rz,rx).scale(dims.set(w,h,d)))
  function box(x,y,z,w,h,d,c,mat=shell,ry=0,rz=0,rx=0){
    shape(unitCube,x,y,z,w,h,d,c,mat,ry,rz,rx)
  }
  function soft(x,y,z,w,h,d,r,c,ry=0,rz=0,rx=0){
    const key=[w,h,d,r].join()
    if(!rounds.has(key))rounds.set(key,new RoundedBoxGeometry(w,h,d,2,r))
    shape(rounds.get(key),x,y,z,1,1,1,c,shell,ry,rz,rx)
  }
  function ball(x,y,z,w,h,d,c,mat=shell,rz=0){
    shape(Math.max(w,h,d)<.09?bead:oval,x,y,z,w,h,d,c,mat,0,rz)
  }
  function cyl(x,y,z,r,h,c,mat=shell,top=r,n=20){
    shape(barrel(n,top/r),x,y,z,r,h,r,c,mat)
  }
  function stick(a,b,r,c,mat=shell,n=7){
    const d=new V().subVectors(b,a), l=d.length()
    if(l<1e-6)return
    orient.setFromUnitVectors(dir,d.normalize())
    geometry(barrel(n),mat,c,new M().compose(a.clone().lerp(b,.5),orient,dims.set(r,l,r)))
  }
  function tube(list,r,c,mat=shell,n=6,closed=false){
    const pts=list.map(a=>Array.isArray(a)?new V(...a):a)
    const ptsPerTurn=pts.length<7?Math.max(8,pts.length*3):pts.length
    geometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,closed),ptsPerTurn,r,n,closed),mat,c)
  }
  const arc=(n,fn,a=0,b=1)=>Array.from({length:n+1},(_,i)=>fn(a+(b-a)*i/n,i))
  // Smooth strips allow the wall, reveal, and carved trim to follow the same arch.
  function strip(points,c,mat=shell,ao){
    const g=new THREE.BufferGeometry(), pos=[], ids=[]
    for(let i=0;i<points.length;i++){
      pos.push(...points[i][0], ...points[i][1])
      const k=i*2
      if(i)ids.push(k-2,k,k-1,k,k+1,k-1)
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    if(ao)g.setAttribute('shade',new THREE.Float32BufferAttribute(points.flatMap(pair=>pair.map(p=>ao(p[1]))),1))
    g.setIndex(ids)
    g.computeVertexNormals()
    geometry(g,mat,c)
  }
  function extrude(path,z,depth,c,mat=shell,edge=.008){
    const geo=new THREE.ExtrudeGeometry(path,{depth,steps:1,curveSegments:16,bevelSegments:2,
      bevelEnabled:edge>0,bevelSize:edge,bevelThickness:edge})
    geometry(geo,mat,c,new M().makeTranslation(0,0,z))
  }
  function archPath(w,bottom,shoulder){
    const p=new THREE.Shape()
    p.moveTo(-w,bottom)
    p.lineTo(w,bottom)
    p.lineTo(w,shoulder)
    p.absarc(0,shoulder,w,0,PI,false)
    p.closePath()
    return p
  }
  const glowPoints=[], glowStyle=[]
  function glow(x,y,z,size=.96,weight=.88,pulse=0){
    glowPoints.push(...bendPoint(new V(x,y,z)).applyMatrix4(frame).toArray())
    glowStyle.push(size,weight,pulse)
  }
  function atAngle(a,r,fn){local(r*sin(a),0,r*cos(a),a,fn)}
  function carvedArch(w,b,s,cross,d0,d1,c,mat=shell){
    const path=q=>[[-q,b],...arc(18,a=>[q*sin(a),s+q*cos(a)],-PI/2,PI/2),[q,b]]
    const a=path(w),o=path(w+cross)
    for(const d of [d0,d1])strip(a.map((v,i)=>[[...v,d],[...o[i],d]]),c,mat)
    for(const p of [a,o])strip(p.map(v=>[[...v,d0],[...v,d1]]),c,mat)
  }
  function archTrim(w,b,s){
    carvedArch(w-.014,b,s,.143,-.01,.033,peach)
    carvedArch(w-.008,b,s,.112,.03,.055,chalk)
    carvedArch(w+.085,b,s,.021,.054,.067,gold,gilt)
    carvedArch(w-.035,b,s,.066,-.183,.074,blush)
    carvedArch(w-.049,b,s,.038,-.19,.035,ivory)
    carvedArch(w+.016,b,s,.048,-.183,-.142,chalk)
  }
  function window(w,b,s){
    archTrim(w,b,s)
    const ledge=(from,to,y,depth,c)=>{
      const p=arc(10,x=>[[x,y,from],[x,y,to]],-w-.135,w+.135)
      strip(p,c)
      strip(p.map(([a])=>[a,[a[0],y-depth,a[2]]]),c)
      strip(p.map(([a,q])=>[q,[a[0],y-depth,q[2]]]),c)
      strip(p.map(([a,q])=>[[a[0],y-depth,from],[q[0],y-depth,to]]),c)
      for(const i of [0,p.length-1]){
        const x=p[i][0][0]
        strip([[[x,y,from],[x,y,to]],[[x,y-depth,from],[x,y-depth,to]]],c)
      }
    }
    ledge(-.245,.196,b,.074,ivory)
    ledge(-.208,.145,b-.073,.047,blush)
    ledge(-.186,.165,b-.087,.018,gold)
    const former=group
    group=lamps
    // A small pendant in the window recess, fully visible from the garden.
    if(w>.52){
      const height=s+w-.325
      const x=w>.68?-.22*w:.18*w
      cyl(x,height+.276,-.529,.009,.536,gold,gilt,.009,7)
      cyl(x,height+.09,-.529,.112,.108,gold,gilt,.024,10)
      ball(x,height,-.529,.078,.096,.078,0xffe8ab,lum)
      glow(x,height,-.518,1.22,1.62)
      glow(x,height,-.092,1.96,.26)
    }
    glow(0,(b+s+w)*.5,.023,w*3.35,.19)
    group=former
    for(const x of [-w-.044,w+.044]){
      box(x,s,.043,.151,.056,.091,chalk)
      box(x,s+.036,.055,.14,.016,.062,gold,gilt)
    }
    const pane=(x)=>s+sqrt(Math.max(w*w-x*x,0))
    strip(arc(22,a=>{
      const x=w*sin(a)
      return [[x,b,-.08],[x,pane(x),-.08]]
    },-PI/2,PI/2),0x89a2ee,glass)
    const railY=Math.min(s+.09,b+(s+w-b)*.59)
    strip(arc(12,x=>[[x,railY-.022,-.03],[x,railY+.022,-.03]],-w,w),ivory)
    strip(arc(12,x=>[[x,railY-.022,-.118],[x,railY+.022,-.118]],-w,w),ivory)
    for(const x of w>.68?[-.5*w,0,.5*w]:[0]){
      const top=pane(x)
      box(x,(b+top)/2,-.07,.039,top-b,.094,ivory)
      box(x,railY,-.014,.058,.058,.02,0xffca7f,gilt,0,PI/4)
    }
    if(w<.68)for(const dir of [-1,1]){
      const x=w*.65*dir
      stick(new V(0,railY,-.065),new V(x,pane(x),-.065),.014,chalk)
    }
    // Gathered curtains with fluted fabric and brass ties, visible from either side.
    if(w>.55)for(const d of [-1,1]){
      const tie=b+(s-b)*.45
      for(let i=0;i<12;i++){
        const edge=(k,t)=>{
          const q=k/12, spread=.206+.15*t*t+.446*Math.pow(Math.max(t,0),3)
          const x=d*w*(1-q*spread), z=-.245+.057*cos(q*PI*6)*(.58+.42*Math.abs(t))
          const y=t<0?tie+(tie-b-.018-.024*cos(q*PI*4))*t:tie+t*(pane(x)-tie+.11)
          return [x,y,z]
        }
        strip(arc(11,t=>[edge(i,t),edge(i+1,t)],-1,1),[0xffdfd3,0xfaa9ac,0xdb858f,0xffb6a8][i%4])
        if(i===11)tube(arc(16,t=>edge(12,t),-1,1),.014,gold,gilt)
      }
      box(.889*w*d,tie,-.245,.258*w,.077,.118,gold,gilt)
      ball(.778*w*d,tie-.089,-.272,.026,.068,.026,gold,gilt)
    }
  }
  const L={x:-2.75,z:-1,r:2.7,top:3.12}, R={x:2.22,z:-1.35,r:3,top:5.95}
  const gap=Math.hypot(R.x-L.x,R.z-L.z)
  function join(a,b){
    const phi=atan2(b.x-a.x,b.z-a.z)
    const half=acos((gap*gap+a.r*a.r-b.r*b.r)/(2*gap*a.r))
    return [phi-half,phi+half]
  }
  const lDoor=.44, doorW=.70, doorAngle=Math.asin(doorW/L.r), doorZ=L.r*cos(doorAngle)
  const floor=.24
  function tower(t,other,upper,openings){
    const {r}=t, base=upper?3.05:-.055, height=upper?t.top:(t===L?t.top:3.05)
    const [start,end]=upper?[PI,PI]:join(t,other)
    local(t.x,0,t.z,0,()=>{
      // Modulate the plaster near the cornice and base to retain soft contact
      // shadows under the roof, even when the main sunlight is dimmed.
      function outside(points){
        const ao=y=>.41*Math.exp(-Math.max(0,height-y-.13)*2.9)
          +.31*Math.exp(-Math.max(0,y-base-.19)*5.8)
        const slice=t=>points.map(([p,q])=>[p[0],p[1]+(q[1]-p[1])*t,p[2]])
        let previous=slice(0)
        for(const t of [.1,.21,.39,.58,.74,.86,.94,1]){
          const next=slice(t)
          strip(previous.map((v,i)=>[v,next[i]]),plaster,shell,ao)
          previous=next
        }
      }
      function span(a,b,y0,y1){
        if(a>=b)return
        const path=(d,y,q)=>[(r+d)*sin(q),y,(r+d)*cos(q)]
        const n=Math.max(1,Math.ceil((b-a)*r/.154))
        outside(arc(n,q=>[path(0,y0,q),path(0,y1,q)],a,b))
        strip(arc(n,q=>[path(-.16,y0,q),path(-.16,y1,q)],a,b),0xffe4d4)
      }
      function trim(rad,depth,lo,hi,c,mat=shell){
        const coord=(s,y,q)=>[s*sin(q),y,s*cos(q)]
        for(const [dr,dy] of [[0,hi],[0,lo],[1,0]]){
          strip(arc(104,a=>dr?[coord(rad,lo,a),coord(rad,hi,a)]:[coord(rad,dy,a),coord(rad-depth,dy,a)],end,start+tau),c,mat)
        }
      }
      let prev=end
      const entries=openings.map(([theta,w,b,s,door])=>({theta:theta<end?theta+tau:theta,w,b,s,door})).sort((a,b)=>a.theta-b.theta)
      for(const {theta,w,b,s,door} of entries){
        const half=door?doorAngle:w/r
        span(prev,theta-half,base,height)
        span(theta-half,theta+half,base,b)
        atAngle(theta,r,()=>{
          bend=r
          const halfW=half*r
          const arch=arc(24,a=>[halfW*sin(a),s+w*cos(a)],-PI/2,PI/2)
          outside(arch.map(([x,y])=>[[x,y,0],[x,height,0]]))
          strip(arch.map(([x,y])=>[[x,y,-.16],[x,height,-.16]]),0xffe4d4)
          strip(arch.map(([x,y])=>[[x,y,0],[x,y,-.16]]),chalk)
          if(door){
            group=portal
            archTrim(halfW,b,s)
            group=room
          }else window(w,b,s)
          bend=0
        })
        prev=theta+half
      }
      span(prev,start+tau,base,height)
      if(!upper){
        trim(r+.04,.28,.009,.209,blush)
        trim(r+.067,.095,.184,.229,ivory)
        trim(r+.053,.083,.05,.074,peach)
      }
      trim(r+.051,.24,height-.24,height-.174,blush)
      trim(r+.109,.35,height-.174,height-.086,chalk)
      trim(r+.122,.3,height-.1,height-.083,0xffcf9c,gilt)
      trim(r+.179,.41,height-.082,height,blush)
      if(t===R&&!upper){
        // The shared edge of the two floors stays free of intersecting surfaces.
        cyl(0,3.006,0,r-.06,.088,0xffe4d7,shell,r-.06,84)
      } else cyl(0,height-.029,0,r+.01,.058,0xffdece,shell,r+.01,84)
      if(!upper){
        const points=arc(100,a=>[r*sin(a),floor,r*cos(a)],end,start+tau)
        points.push(points[0])
        strip(points.map(v=>[v,[0,floor,0]]),0xf2b899)
        const planks=arc(25,k=>k,-r+.16,r-.16)
        const dx=other.x-t.x,dz=other.z-t.z
        for(const z of planks){
          const mx=sqrt(r*r-z*z)-.09
          const joint=((gap*gap+r*r-other.r*other.r)/2-z*dz)/dx
          const x0=t===L?-mx:Math.max(-mx,joint),x1=t===L?Math.min(mx,joint):mx
          if(x1>x0)box((x0+x1)/2,floor+.001,z,x1-x0,.002,.005,0xd38a70)
        }
      }
    })
  }
  tower(L,R,false,[[-2.48,.63,.76,1.87],[-1.44,.43,.76,1.97],[-.49,.86,.76,1.73],
    [lDoor,doorW,floor,1.84,true],[2.61,.59,.76,1.88]])
  const rightWindows=[[-.78,.4,.76,1.91],[.02,.775,.76,1.801],[.78,.4,.76,1.91],
    [1.65,.72,.76,1.81],[2.62,.59,.76,1.86],[-2.54,.56,.76,1.89]]
  tower(R,L,false,rightWindows)
  tower(R,L,true,[...rightWindows.map(([a,w])=>[a,w>.75?.875:w,w>.75?3.085:3.53,w>.75?4.582:4.77]),[-1.65,.56,3.53,4.77]])

  // Balcony and marble threshold. Every rail is radial to the tower.
  function arcStep(a,b,r0,r1,y,h,color,mat=shell){
    const n=Math.ceil((b-a)*r1*9)
    const edge=(r,t,u)=>[r*sin(u),t,r*cos(u)]
    for(const r of [r0,r1])strip(arc(n,u=>[edge(r,y,u),edge(r,y-h,u)],a,b),color,mat)
    for(const t of [y,y-h])strip(arc(n,u=>[edge(r0,t,u),edge(r1,t,u)],a,b),color,mat)
    for(const u of [a,b])strip([[edge(r0,y,u),edge(r1,y,u)],[edge(r0,y-h,u),edge(r1,y-h,u)]],color,mat)
  }
  local(R.x,0,R.z,0,()=>{
    const a=-.82, b=1.12
    arcStep(a,b,2.982,3.96,3.012,.223,blush)
    arcStep(a,b,2.99,3.99,3.05,.062,ivory)
    arcStep(a,b,3.925,3.973,2.85,.025,0xffce8c,gilt)
    arcStep(a,b,3.81,3.88,2.798,.056,chalk)
    const rail=3.92
    for(let i=0;i<=32;i++){
      const q=a+(b-a)*i/32
      atAngle(q,rail,()=>{
        const huge=i%8===0
        const r=huge?.049:.023
        cyl(0,3.435,0,r,.752,ivory,shell,r,12)
        cyl(0,3.105,0,r*1.69,.105,blush,shell,r*1.36,12)
        cyl(0,3.737,0,r*1.2,.075,chalk,shell,r*1.63,12)
        ball(0,3.54,0,r*1.29,r*1.55,r*1.29,gold,gilt)
        if(huge){
          ball(0,3.881,0,.063,.086,.063,gold,gilt)
          tube([[0,2.762,-.113],[0,2.72,-.21],[0,2.535,-.652],[0,2.29,-.88]],.05,blush)
          tube([[0,2.707,-.443],[0,2.723,-.562],[0,2.61,-.652],[0,2.462,-.642]],.018,gold,gilt)
        }
      })
    }
    const p=q=>[rail*sin(q),3.82,rail*cos(q)]
    tube(arc(68,p,a,b),.046,ivory,shell,10)
    for(const angle of [a,b]){
      atAngle(angle,rail,()=>{
        stick(new V(0,3.82,0),new V(0,3.82,-.923),.043,ivory)
        for(let j=1;j<4;j++)cyl(0,3.42,-j*.23,.026,.75,ivory)
      })
    }
  })
  local(L.x,0,L.z,lDoor,()=>{
    arcStep(-.33,.33,2.608,2.85,.24,.245,blush)
    arcStep(-.339,.339,2.719,2.884,.244,.037,ivory)
    arcStep(-.336,.336,2.82,3.079,.165,.167,blush)
    arcStep(-.339,.339,2.853,3.1,.173,.035,ivory)
    arcStep(-.339,.339,3.05,3.282,.089,.095,blush)
    arcStep(-.341,.341,3.079,3.312,.092,.033,ivory)
    box(0,.219,doorZ,1.395,.042,.39,0xffdcca)
    entry.position.copy(new V(-.7,0,doorZ).applyMatrix4(frame))
  })
  entry.rotation.y=lDoor
  group=entry
  local(.70,0,0,0,()=>{
    const p=archPath(.682,.25,1.84)
    for(const d of [-1,1]){
      const aperture=new THREE.Path()
      aperture.moveTo(.039*d,1.231)
      aperture.lineTo(.039*d,2.271)
      aperture.quadraticCurveTo(.472*d,2.243,.486*d,1.8)
      aperture.lineTo(.486*d,1.231)
      aperture.closePath()
      p.holes.push(aperture)
    }
    extrude(p,-.055,.112,0xf7b2aa,shell,.009)
    for(const side of [-1,1]){
      const front=.056*side
      carvedArch(.536,.26,1.81,.03,front,.073*side,blush)
      carvedArch(.603,.26,1.82,.01,front,.061*side,gold,gilt)
      for(const d of [-1,1]){
        const x=.262*d
        box(x,.688,front,.453,.717,.041,blush)
        box(x,.688,.073*side,.401,.653,.04,0xe99696)
        box(x,.688,.092*side,.366,.61,.043,0xffbeb0)
        box(x,1.222,front,.478,.054,.05,chalk)
        box(x,1.825,front,.471,.051,.05,0xffdfc0)
        stick(new V(0,1.825,front),new V(.34*d,2.116,front),.024,0xffe3c2)
      }
      ball(0,1.822,.08*side,.047,.047,.022,gold,gilt)
      box(0,1.115,front,.158,.065,.03,gold,gilt)
      box(.518,.987,front,.058,.204,.033,darkGold,gilt)
      ball(.518,1.023,.125*side,.069,.07,.072,gold,gilt)
      ball(.518,.924,.077*side,.012,.022,.011,0x663541)
    }
    for(const y of [.48,1.22,1.8])cyl(-.673,y,-.045,.024,.127,gold,gilt)
    geometry(new THREE.ShapeGeometry(archPath(.505,1.222,1.8)),glass,0x8fbaee)
  })
  group=lamps
  function lantern(){
    box(0,1.779,.013,.13,.348,.089,darkGold,gilt,0,.08)
    tube([[0,1.824,.04],[0,2.032,.2],[0,2.093,.378],[0,1.99,.38]],.021,darkGold,gilt)
    cyl(0,2.024,.38,.027,.099,gold,gilt)
    cyl(0,1.971,.38,.192,.143,darkGold,gilt,.036,8)
    cyl(0,1.911,.38,.21,.051,gold,gilt,.193,8)
    cyl(0,1.74,.38,.121,.325,0xffdf89,lum,.16,8)
    cyl(0,1.595,.38,.098,.084,gold,gilt,.149,8)
    ball(0,1.537,.38,.046,.073,.046,darkGold,gilt)
    for(let i=0;i<8;i++){
      const a=tau*i/8
      stick(new V(.125*sin(a),1.61,.38+.125*cos(a)),new V(.166*sin(a),1.911,.38+.166*cos(a)),.011,darkGold,gilt)
    }
    glow(0,1.753,.492,2.01,1.8)
    glow(0,1.74,.085,2.17,.62)
  }
  local(L.x,0,L.z,0,()=>{
    for(const a of [.024,.86,-2.018])atAngle(a,L.r,lantern)
  })
  local(R.x,0,R.z,0,()=>{
    for(const a of [1.212,2.133,-3.085])atAngle(a,R.r,lantern)
  })
  function garland(a,b,r,y,count,drop){
    const point=t=>[r*sin(a+t*(b-a)),y-drop*sin(t*PI),r*cos(a+t*(b-a))]
    tube(arc(25,point),.007,gold,gilt,5)
    for(let i=0;i<=count;i++){
      const [x,h,z]=point(i/count)
      const extra=.041+.074*(.5+.5*sin(i*8.81+a))
      cyl(x,h-extra*.5,z,.007,extra,gold,gilt,.007,5)
      ball(x,h-extra,z,.024,.032,.024,0xffeca2,lum)
      glow(x,h-extra,z,.48,1.1,1+i)
    }
  }
  function tassel(angle,r,y){
    atAngle(angle,r,()=>{
      for(let i=-1;i<=1;i++){
        const dx=i*.098,h=.54-.196*Math.abs(i)+.059*cos(i*5+angle*16)
        cyl(dx,y-h/2,0,.006,h,gold,gilt,.006,5)
        for(let j=1;j<=3;j++){
          const yy=y-h*j/3
          ball(dx,yy,0,.019,j===3?.051:.021,.019,0xffdf93,lum)
          glow(dx,yy,0,.36,.8,j+i+2)
        }
      }
    })
  }
  local(L.x,0,L.z,0,()=>{
    for(const a of [-2.97,-1.953,-.981,-.068,.862,2.209])tassel(a,L.r+.114,2.968)
  })
  local(R.x,0,R.z,0,()=>{
    for(const a of [-2.98,-2.105,-1.224,-.452,.465,1.229,2.162]){
      tassel(a,R.r+.122,5.815)
      if(a>1||a<-2)tassel(a,R.r+.12,2.962)
    }
    for(let i=0;i<4;i++)garland(-.82+i*.485,-.82+(i+1)*.485,3.938,2.83,7,.129)
    for(let i=0;i<5;i++){
      const a=-.82+i*.485
      glow(sin(a)*3.92,3.88,cos(a)*3.92,.462,.61,1+i)
    }
  })
  function chandelier(x,y,z,r){
    local(x,y,z,0,()=>{
      cyl(0,-.033,0,.108,.091,gold,gilt,.155)
      cyl(0,-.25,0,.015,.377,gold,gilt)
      ball(0,-.454,0,.094,.113,.094,gold,gilt)
      ball(0,-.614,0,.082,.147,.082,0xffdd96,lum)
      for(let j=0;j<7;j++)local(0,0,0,j*tau/7,()=>{
        tube([[0,-.49,0],[0,-.537,r*.325],[0,-.583,r*.79],[0,-.446,r]],.016,gold,gilt)
        cyl(0,-.452,r,.034,.065,gold,gilt,.072)
        ball(0,-.35,r,.048,.086,.048,0xffe198,lum)
        ball(0,-.63,r*.8,.023,.046,.023,ivory)
        if(j%2===0)glow(0,-.379,r,.86,.99)
      })
      glow(0,-.529,0)
    })
  }
  chandelier(L.x,3.026,L.z,.373)
  chandelier(R.x,2.95,-1,.52)
  chandelier(R.x,5.68,.33,.51)
  cyl(R.x,5.79,.33,.019,.25,gold,gilt)
  group=room
  function chimney(x,y,z,h,r){
    local(x,y,z,0,()=>{
      cyl(0,-h/2,0,r,h-.041,blush,shell,r,32)
      for(let i=0;i<14;i++)atAngle(tau*i/14,r,()=>cyl(0,-h/2,0,.018,h-.13,chalk))
      for(const k of [0,.54]){
        cyl(0,-.105-k,0,r+.088,.171,chalk,shell,r+.074,36)
        cyl(0,-.21-k,0,r+.052,.049,gold,gilt,r+.065,36)
      }
      cyl(0,-.03,0,r*.88,.038,0x744a57,shell,r*.9,32)
    })
  }
  chimney(3.83,8.77,-1.76,2.85,.237)
  chimney(-4.57,5.06,-1.18,2.013,.191)

  // Drawing room. The clear path goes behind the swinging door into the music room.
  function rug(x,y,z,r,c){
    local(x,y,z,0,()=>{
      cyl(0,.009,0,r,.014,c,shell,r,64)
      for(const f of [.95,.85,.48])cyl(0,.016+(1-f)*.014,0,r*f,.006,f===.85?c:chalk,shell,r*f,64)
      for(let j=0;j<28;j++)atAngle(tau*j/28,r*.72,()=>{
        ball(0,.022,0,r*.039,.005,r*.065,chalk)
        box(0,.015,r*.263,.045,.01,.13,ivory)
      })
    })
  }
  function sofa(){
    soft(0,.242,0,1.84,.302,.683,.094,rose)
    soft(0,.558,-.269,1.932,.78,.218,.099,0xffb0ad)
    for(let i=-1;i<=1;i++){
      soft(i*.525,.435,.038,.54,.201,.561,.079,0xffd1bd)
      soft(i*.526,.703,-.135,.555,.5,.252,.082,0xffbfb5,0,0,-.12)
      ball(i*.525,.7,.005,.026,.024,.016,rose)
    }
    for(const d of [-1,1]){
      soft(.895*d,.489,0,.195,.501,.74,.088,0xffbeba)
      soft(.588*d,.718,.165,.398,.381,.161,.08,d<0?blue:0xffd68b,-d*.41,-d*.176,-.31)
      for(const f of [-.257,.256])cyl(d*.85,.081,f,.055,.16,gold,gilt,.084)
    }
  }
  function table(r){
    cyl(0,.485,0,r,.069,chalk,shell,r,40)
    cyl(0,.447,0,r-.026,.025,gold,gilt,r-.026,40)
    cyl(0,.234,0,.081,.4,peach,shell,.041)
    cyl(0,.09,0,r*.5,.116,peach,shell,.074)
    cyl(0,.028,0,r*.5,.035,gold,gilt)
    ball(0,.594,-.104,.112,.105,.121,ivory)
    cyl(0,.699,-.105,.077,.023,gold,gilt,.061)
    ball(0,.726,-.105,.019,.022,.019,rose)
    tube([[.068,.553,-.111],[.145,.582,-.111],[.184,.651,-.102]],.023,ivory)
    tube([[-.069,.541,-.104],[-.166,.594,-.104],[-.137,.658,-.105],[-.069,.65,-.105]],.012,gold,gilt)
    for(const d of [-1,1]){
      cyl(.15*d,.531,.13,.091,.014,ivory)
      cyl(.15*d,.568,.13,.036,.062,blush,shell,.064)
      cyl(.15*d,.6,.13,.065,.009,gold,gilt)
      cyl(.15*d,.606,.13,.056,.005,0xa15747)
      tube([[.15*d,.552,.17],[.15*d,.576,.218],[.15*d,.59,.192]],.008,gold,gilt)
    }
  }
  function bookshelf(){
    for(const d of [-1,1])box(.506*d,.785,0,.061,1.564,.299,peach)
    box(0,.771,-.135,.986,1.531,.036,oak)
    const bookColors=[0x9ab7c9,blush,0xe19b85,0xdf9357,0xd06a6d,0x98bba2,0x9490b7,chalk]
    for(let i=0;i<=4;i++){
      const y=.073+i*.354
      box(0,y,0,1.1,.062,.327,chalk)
      if(i===4)break
      for(let j=0;j<12;j++){
        const x=-.412+.074*j
        const h=.174+.081*(.5+.5*cos(j*15+i*2))
        box(x,y+.029+h/2,.021,.069,h,.182,bookColors[(i*7+j*3)%bookColors.length])
        box(x,y+.08,.114,.057,.014,.008,gold,gilt)
      }
    }
    box(0,1.561,0,1.115,.041,.358,peach)
    for(const d of [-1,1])ball(.495*d,1.603,0,.058,.058,.058,gold,gilt)
  }
  function floorLamp(){
    cyl(0,.026,0,.178,.041,gold,gilt,.154)
    cyl(0,.688,0,.021,1.322,gold,gilt)
    cyl(0,1.312,0,.272,.341,0xffd7b4,lum,.15,18)
    cyl(0,1.154,0,.284,.033,gold,gilt,.267)
    ball(0,1.493,0,.057,.061,.057,gold,gilt)
    glow(0,1.141,0)
  }
  rug(-2.746,.24,-1.24,1.578,0xca8792)
  local(-2.71,.24,-2.831,.065,sofa)
  local(-3.001,.271,-1.753,.05,()=>table(.432))
  local(-4.552,.24,-2.169,1.001,bookshelf)
  local(3.991,.24,-2.884,-.846,bookshelf)
  rug(2.21,3.05,-1.443,1.886,0xa996bc)
  local(2.173,3.05,-3.558,0,sofa)
  local(2.211,3.078,-2.499,0,()=>table(.449))
  local(3.948,3.05,-3.178,-.739,bookshelf)
  group=lamps
  local(-4.603,.24,.111,1.91,floorLamp)
  local(-1.307,.24,-2.57,-.5,floorLamp)
  local(3.997,.24,.35,-2,floorLamp)
  local(.578,.24,-3.145,.53,floorLamp)
  local(.312,3.05,-2.57,.334,floorLamp)
  local(4.244,3.05,-.416,-2.1,floorLamp)
  group=room

  // The two end pillars finish the inside edge of the joined cylinders.
  for(const [x,z] of [[-.339,.094],[-.533,-2.409]]){
    cyl(x,1.6,z,.162,2.75,chalk,shell,.162,26)
    for(const y of [.32,2.843]){
      cyl(x,y,z,.21,.154,blush,shell,.21,26)
      cyl(x,y+.08,z,.221,.032,gold,gilt,.221,26)
      cyl(x,y-.08,z,.221,.025,ivory,shell,.221,26)
    }
    for(let i=0;i<12;i++){
      const a=i*PI/6
      cyl(x+.163*cos(a),1.6,z+.163*sin(a),.008,2.39,blush,shell,.008,5)
    }
  }
  // Brass clock above the sofa, driven by the user's local time.
  const clockPosition=new V(-2.71,1.997,-3.414)
  local(clockPosition.x,clockPosition.y,clockPosition.z,0,()=>{
    for(const [z,r,c] of [[-.046,.418,gold],[-.01,.387,rose],[.002,.367,ivory]]){
      shape(barrel(52),0,0,z,r,.052,r,c,c===gold?gilt:shell,0,0,PI*.5)
    }
    for(let i=0;i<60;i++){
      const a=tau*i/60,major=i%5===0
      box(.319*sin(a),.319*cos(a),.033,major?.017:.007,major?.051:.018,.008,major?darkGold:peach,gilt,0,-a)
    }
    ball(0,0,.079,.032,.032,.02,darkGold,gilt)
    for(let i=0;i<3;i++){
      const d=i-1
      ball(.17*d,.47-.067*Math.abs(d),-.08,.053,.082,.021,gold,gilt,-d*.54)
    }
  })
  const hands=[.184,.276,.30].map((length,i)=>{
    const g=new THREE.BoxGeometry(i===2?.006:.023,length,.011)
    g.translate(0,length*.4,.046+.009*i)
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:i===2?0xdb6c71:0x674460}))
    mesh.position.copy(clockPosition);room.add(mesh)
    return mesh
  })
  function tick(){
    const date=new Date()
    const minutes=date.getMinutes()+date.getSeconds()/60
    hands[0].rotation.z=-(date.getHours()+minutes/60)*PI/6
    hands[1].rotation.z=-minutes*PI/30
    hands[2].rotation.z=-date.getSeconds()*PI/30
  }

  // Soft pools of shade under furniture anchor the room in both light settings.
  const patches=[
    [-2.71,-2.85,1.35,.59,.46],[-3,-1.75,.56,.46,.49],
    [-4.552,-2.169,.57,.56,.29],[3.991,-2.884,.57,.56,.3],
    [-4.603,.111,.39,.32,.43],[-1.307,-2.57,.36,.29,.4],
    [3.997,.35,.36,.31,.41],[.578,-3.145,.39,.32,.44],
    [2.22,-2.085,1.23,1.35,.37],[2.22,-.91,.49,.35,.38],
    [1.57,-1.46,.26,.22,.53],[2.86,-1.46,.26,.22,.53],
    [1.794,-2.88,.26,.23,.5]
  ]
  const shPos=[],shColor=[],shFaces=[]
  for(const [x,z,w,h,a] of patches){
    for(const r of [0,.44,.77,1]){
      for(let j=0;j<26;j++){
        const th=tau*j/26
        shPos.push(x+r*w*cos(th),.277,z+r*h*sin(th))
        shColor.push(.097,.016,.02,a*(1-r*r)**2)
        if(r){
          const i=shPos.length/3-1,n=j===25?i-25:i+1
          shFaces.push(i,n,n-26,n-26,i-26,i)
        }
      }
    }
  }
  const sh=new THREE.BufferGeometry()
  sh.setAttribute('position',new THREE.Float32BufferAttribute(shPos,3))
  sh.setAttribute('color',new THREE.Float32BufferAttribute(shColor,4))
  sh.setIndex(shFaces)
  const softness=new THREE.Mesh(sh,new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,depthWrite:false,transparent:true
  }))
  softness.material.forceSinglePass=true
  room.add(softness)

  // Grand piano. The lid, bent rim and soundboard share a single Bézier outline.
  rug(2.079,.24,-1.755,1.76,0x9b7698)
  group=piano
  const px=2.22, py=.275, pz=-1.506
  const keyColors=[], keyX=[]
  local(px,py,pz,0,()=>{
    const outline=new THREE.Shape()
    outline.moveTo(-.774,0)
    outline.lineTo(.774,0)
    outline.lineTo(.774,-.528)
    outline.bezierCurveTo(.774,-.942,.179,-.934,.173,-1.385)
    outline.bezierCurveTo(.167,-1.915,-.774,-1.844,-.774,-1.485)
    outline.closePath()
    const trace=outline.getPoints(14)
    for(const v of [[-.643,.041],[.643,.041],[-.426,-1.373]]){
      const [x,z]=v
      cyl(x,.302,z,.052,.592,ivory,shell,.072)
      for(const y of [.04,.478,.559])cyl(x,y,z,.073,.04,gold,gilt,.076)
      ball(x,.042,z,.06,.042,.06,oak)
    }
    local(0,.829,0,0,()=>extrude(outline,0,.262,ivory),0,PI/2)
    tube(trace.map(q=>[q.x,.798,q.y]),.015,gold,gilt)
    tube(trace.map(q=>[q.x,.58,q.y]),.018,peach)
    local(-.77,.849,-.117,0,()=>{
      local(.77,0,0,0,()=>extrude(outline,0,.047,0xffe6c4),0,PI/2)
      stick(new V(0,-.038,0),new V(1.545,-.038,0),.014,gold,gilt)
      tube(trace.slice(1,-1).map(q=>[q.x+.77,-.038,q.y]),.013,gold,gilt)
    },.368)
    stick(new V(.69,.814,-.523),new V(.598,1.344,-.519),.014,darkGold,gilt)
    for(let i=0;i<38;i++){
      const x=-.67+1.35*i/38
      const h=.565+1.093/(1+Math.exp((x-.191)*9))
      box(x,.843,-.104-h/2,.006,.004,h,i%3?gold:darkGold,gilt)
    }
    box(0,.581,.1,1.554,.059,.245,ivory)
    for(const d of [-1,1])soft(.728*d,.677,.096,.086,.181,.23,.021,chalk)
    box(0,.711,.012,1.412,.097,.051,blush)
    box(0,.739,.044,1.368,.008,.01,gold,gilt)
    const scale=[0,2,3,5,6] // dark keys after A, C, D, F, G
    for(let i=0;i<52;i++){
      const x=(i-25.5)*.026
      keyX.push(x)
      keyColors.push(false)
      if(i<51&&scale.includes(i%7)){
        keyX.push(x+.013)
        keyColors.push(true)
      }
    }
    box(0,.825,.048,.506,.156,.032,peach)
    local(0,1.035,.065,0,()=>{
      box(0,0,0,.631,.341,.024,chalk)
      box(0,-.156,.014,.66,.034,.074,gold,gilt)
      for(const d of [-1,1]){
        const cx=d*.141
        box(cx,0,.014,.268,.303,.011,0xfff7e2,shell,0,d*-.016)
        for(let i=0;i<3;i++){
          const y=.096-i*.097
          for(let j=0;j<5;j++)box(cx,y-.009*j,.021,.222,.0018,.002,oak)
          for(let j=0;j<8;j++){
            const x=cx-.092+j*.026, yy=y-.016+.021*sin(3*i+j*2+d)
            ball(x,yy,.023,.007,.004,.003,wine)
            box(x+.006,yy+.013,.023,.0017,.026,.002,wine)
          }
        }
      }
    },0,-.244)
    for(const x of [-.061,.061])box(x,.345,.028,.023,.442,.026,peach)
    box(0,.115,.028,.194,.04,.075,peach)
    for(const x of [-.058,0,.058])box(x,.091,.079,.021,.021,.096,gold,gilt)
    for(const d of [-1,1])for(const k of [-1,1]){
      cyl(d*.215,.161,.593+k*.136,.023,.315,gold,gilt,.041,10)
    }
    soft(0,.352,.593,.596,.103,.378,.043,rose)
    for(const x of [-.148,0,.148])ball(x,.402,.593,.014,.008,.014,peach)
  })
  group=room

  const keys=new THREE.InstancedMesh(unitCube,new THREE.MeshStandardMaterial({roughness:.35}),keyX.length)
  keys.position.set(px,py,pz)
  keys.name='八十八键'
  piano.add(keys)
  const keyMatrix=new M(), zero=new THREE.Quaternion()
  const activeKeys=new Map()
  const keyTint=new THREE.Color(),accent=new THREE.Color(0xff806f)
  function press(t,intensity){
    const beat=t*3.2, playing=30+((Math.floor(beat)*5)%34)
    const amount=intensity*Math.sin(PI*(beat-Math.floor(beat)))
    for(let i=0;i<keyX.length;i++){
      const black=keyColors[i]
      const delta=i-playing
      const remaining=activeKeys.get(i)||0
      const hit=Math.min(1,Math.max(0,(remaining-t)*5))
      if(remaining>0){
        keys.setColorAt(i,keyTint.set(black?0x582b45:ivory).lerp(accent,hit))
        keys.instanceColor.needsUpdate=true
        if(!hit)activeKeys.delete(i)
      }
      const offset=.021*Math.max(hit,(delta===0||delta===-12||delta===7)?amount:0)
      tmp.set(keyX[i],(black?.654:.629)-offset,black?.082:.125)
      dims.set(black?.014:.0244,black?.042:.039,black?.116:.204)
      keys.setMatrixAt(i,keyMatrix.compose(tmp,zero,dims))
    }
    keys.instanceMatrix.needsUpdate=true
  }
  for(let i=0;i<keyX.length;i++)keys.setColorAt(i,new THREE.Color(keyColors[i]?0x582b45:ivory))
  press(0,0)
  for(const [parent,map] of parts){
    for(const [material,b] of map){
      const g=new THREE.BufferGeometry()
      g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3))
      g.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3))
      g.setAttribute('color',new THREE.Float32BufferAttribute(b.c,3))
      if(b.uv.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2))
      g.setIndex(b.idx)
      const obj=new THREE.Mesh(g,material)
      obj.castShadow=material!==glass&&material!==lum
      obj.receiveShadow=material!==glass&&material!==lum
      obj.name=parent.name
      parent.add(obj)
    }
  }
  parts.clear()
  // One instanced draw for the candle halos. Quads avoid the hardware point
  // size limit when approaching a wall lantern or looking through a window.
  const halos=new THREE.InstancedBufferGeometry()
  const square=new THREE.PlaneGeometry()
  halos.setAttribute('position',square.attributes.position)
  halos.setIndex(square.index)
  halos.setAttribute('center',new THREE.InstancedBufferAttribute(new Float32Array(glowPoints),3))
  halos.setAttribute('style',new THREE.InstancedBufferAttribute(new Float32Array(glowStyle),3))
  halos.instanceCount=glowPoints.length/3
  const flare=new THREE.ShaderMaterial({uniforms:lights,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute vec3 center,style;
      uniform float tick;
      varying vec2 coord;
      varying float intensity;
      void main(){
        vec4 mv=modelViewMatrix*vec4(center,1.);
        float twinkle=style.z>0.?.8+.2*sin(style.z*5.+center.y+tick*1.9):1.;
        intensity=style.y*twinkle*smoothstep(.24,1.62,-mv.z);
        mv.z+=min(.144,.19*style.x);
        mv.xy+=position.xy*style.x;
        coord=2.*position.xy;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float dusk,power;
      varying vec2 coord;
      varying float intensity;
      void main(){
        float r=length(coord);
        float halo=pow(max(0.,1.-r),3.7);
        float core=pow(max(0.,1.-r*3.),4.);
        float a=power*intensity*(.65+.57*dusk);
        gl_FragColor=vec4(vec3(1.,.57,.19)*halo+vec3(1.,.94,.63)*core,a);
      }`})
  const glows=new THREE.Mesh(halos,flare)
  glows.frustumCulled=false
  glows.renderOrder=7
  glows.raycast=()=>{}
  room.add(glows)
  // Local sources keep the windows warm at dusk without extra shadow maps.
  const west=new THREE.PointLight(0xffb173,1,4.9,1.4)
  west.position.set(L.x,1.945,L.z)
  const east=west.clone()
  east.position.set(R.x,1.935,-.637)
  const top=west.clone()
  top.position.set(R.x,4.76,-.125)
  room.add(west,east,top)
  let open=false, slide=0, previous=0, lastPlaying=0
  return {
    keys, strike(i){activeKeys.set(i,previous+.28)},
    doorTargets:[entry,portal], lightTargets:[lamps], musicTargets:[piano],
    occluders:room.children.filter(o=>o.isMesh&&(o.material===shell||o.material===gilt)),
    room, softness, materials:{shell,gilt,glass,lum},
    setOpen(v){open=!!v},
    update(t,night=0,lit=1,playing=0){
      const dt=Math.min(.096,Math.max(0,t-previous))
      previous=t
      slide+=((open?1:0)-slide)*(1-Math.exp(-6.3*dt))
      entry.rotation.y=lDoor+slide*1.37
      lum.emissiveIntensity=lit*(1.51+.6*night)
      tick()
      lights.tick.value=t
      lights.power.value=lit
      lights.dusk.value=night
      west.intensity=east.intensity=top.intensity=(1.74+3.81*night)*lit+.085
      if(activeKeys.size||playing>.001||lastPlaying>.001)press(t,playing)
      lastPlaying=playing
    }
  }
}
  return buildCottage;
})();

// ---- 花草 / 蝴蝶 / 花丛 (原 garden.js) ----
const buildGarden = (() => {
const {sin,cos,PI,sqrt,pow} = Math;
const TAU=PI*2, V=(...p)=>new THREE.Vector3(...p);
const up=V(0,1,0);
const radial=(angle,r=1,y=0)=>V(sin(angle)*r,y,cos(angle)*r);
const c=(color)=>new THREE.Color(color);
const rot=(d,a=0)=>new THREE.Quaternion().setFromUnitVectors(up,d.clone().normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(up,a));

// Build a single model for each species. Vertex tints give the petals depth even in shade.
function sculpt(draw){
  const points=[], colors=[], indices=[];
  function vert(v,col){
    const i=points.length/3;
    points.push(v.x,v.y,v.z);
    colors.push(col.r,col.g,col.b);
    return i;
  }
  const face=(a,b,c)=>indices.push(a,b,c);
  function patch(cols,rows,sample){
    const base=points.length/3;
    for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++){
      const h=vert(...sample(i/cols,j/rows));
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
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}
function roseModel(){
  return sculpt((vert,face,patch)=>{
    [[6,.97,.18],[5,.72,.39],[4,.50,.53],[4,.32,.63],[3,.145,.65]].forEach(([n,r,h],ring)=>{
      for(let i=0;i<n;i++){
        const start=i*TAU/n+ring*1.1, phi=i*1.32+ring*2.7;
        patch(ring<2?5:4,3,(t,v)=>{
          const u=2*t-1, curl=pow(v,5);
          const angle=start + (u*(.42+.93*sqrt(v))-.56*v)*PI/n;
          const radius=r*(.14+.73*v + .092*sin(v*PI) + .13*curl + .112*u*v + .046*sin(2.8*u+phi)*curl);
          const y=-.70+(h+.70)*v+.17*sin(PI*v) - (.22*u*u+.055*cos(4*u+phi))*v;
          const tint=c(0x952244).lerp(c(0xffdccd),sqrt(v)).lerp(c(0xffffff),curl).multiplyScalar(.80+.59*curl+.075*sin(phi));
          return [radial(angle,radius,y),tint];
        });
      }
    });
    const a=vert(V(0,.40,0),c(0xab2f39));
    for(let i=0;i<7;i++)vert(radial(i*TAU/7,.128,.52),c(0xea9484));
    for(let i=0;i<7;i++)face(a,a+i+1,a+1+(i+1)%7);
  });
}

function daisyModel(){
  return sculpt((vert,face,patch)=>{
    for(let i=0;i<11;i++){
      const angle=i*TAU/11;
      const height=.18+.09*sin(i*5), r=1-.12*sin(i*4);
      const p=(u,v,w=0)=>radial(angle,v*r,height*v*v+w).add(radial(angle+PI/2,u));
      const k=vert(p(0,.08),c(0xf8b55b));
      vert(p(-.16,.53,.02),c(0xffead3)); vert(p(-.12,.94,.09),c(0xffffff));
      vert(p(.07,1,.07),c(0xfffbf8)); vert(p(.17,.6,.05),c(0xffffff));
      vert(p(0,.54,-.05),c(0xfff9ed));
      for(let j=0;j<5;j++)face(k+5,k+j,k+(j+1)%5);
    }
    patch(10,2,(u,v)=>[radial(u*TAU,.325*Math.cos(v*1.54),.19*sin(v*PI/2)),c(0xef8b18).lerp(c(0xffe258),v)]);
  });
}

// A four-lobed floret, repeated across a domed cluster or along a wisteria raceme.
function sprayModel(cluster=false){
  return sculpt((vert,face)=>{
    const count=cluster?27:1;
    for(let j=0;j<count;j++){
      const y=cluster ? 1-1.53*(j+.3)/count : 1;
      const axis=radial(j*2.39996,sqrt(1-y*y),y), q=rot(axis,4.16*j);
      const center=cluster?axis.clone().multiplyScalar(.82):V();
      const r=cluster?.405:1;
      const place=(angle,d,h)=>radial(angle,d*r,h*r).applyQuaternion(q).add(center);
      const shade=.82+.18*sin(j*6.98+1.2);
      const mid=vert(place(0,0,0),c(0xffddc8));
      for(let k=0;k<4;k++){
        const a=k*PI/2;
        const i=vert(place(a-.86,.54,.18),c(0xe1bcf8).multiplyScalar(shade));
        vert(place(a-.28,.95,.32),c(0xffffff).multiplyScalar(shade));
        vert(place(a+.41,.90,.45),c(0xfffafd));
        vert(place(a+.83,.48,.10),c(0xd3bef4).multiplyScalar(shade));
        face(mid,i,i+1);face(mid,i+1,i+2);face(mid,i+2,i+3);
      }
    }
  });
}

function leafModel(){
  return sculpt((vert,face)=>{
    vert(V(0,0,0),c(0x8b8c5b)); vert(V(-.26,.37,-.035),c(0xc4cd94));
    vert(V(-.24,.67,-.01),c(0xf0f4cd)); vert(V(.02,1,-.16),c(0xfffbc7));
    vert(V(.21,.70,-.05),c(0xe5e8b9)); vert(V(.27,.36,-.04),c(0xc8c293));
    vert(V(0,.5,.065),c(0xffffff));
    for(let i=0;i<6;i++)face(6,i,(i+1)%6);
  });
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

function buildGarden(scene){
  let seed=14096;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pick=list=>list[Math.floor(rand()*list.length)];
  const between=(a,b)=>a+(b-a)*rand();
  const garden=new THREE.Group();
  garden.name="花园与阳台"; scene.add(garden);
  const flowerTargets=[];
  const cursor=new THREE.Object3D();
  const batch=geo=>({geo,transforms:[],colors:[]});
  const segments=batch(new THREE.CylinderGeometry(.72,1,1,4,1,true));
  const leaves=batch(leafModel()), roses=batch(roseModel()), daisies=batch(daisyModel());
  const sprays=batch(sprayModel()), hydrangeas=batch(sprayModel(true)), pots=batch(potModel());
  function put(batch,pos,size,color,q){
    cursor.position.copy(pos); cursor.scale.setScalar(size);
    if(q)cursor.quaternion.copy(q);else cursor.quaternion.identity();
    cursor.updateMatrix();
    batch.transforms.push(cursor.matrix.clone()); batch.colors.push(c(color));
  }
  const shadowList=[];
  const targets=new THREE.SphereGeometry(1,8,6), pickMat=new THREE.MeshBasicMaterial({visible:false});
  function target(p,r,yScale=.86){
    const m=new THREE.Mesh(targets,pickMat);
    m.scale.set(r,r*yScale,r); m.position.copy(p);
    m.name="花"; garden.add(m); flowerTargets.push(m);
  }
  const rosePink=[0xff7e97,0xff9cbd,0xffbfce,0xff8ead,0xff7189];
  const cream=[0xffdeb0,0xfff4db,0xffefda,0xffdebb];
  const sky=[0x86caff,0x9ec5fc,0xb5caff,0xc6dcff];
  const mauve=[0xc690ff,0xe7a2ff,0xb8a6ff,0xf2c8ff,0xbc84e7];
  const ivory=[0xffffff,0xfffccf,0xffffff,0xffefb7];
  const foliage=[0x8eb857,0x728e3a,0x9eb359,0x619456,0x789741,0x849f3e,0x9eb753,0x75a96c];
  const direction=(ny=.64)=>radial(rand()*TAU,sqrt(1-ny*ny),ny);
  function stem(a,b,r){
    const d=b.clone().sub(a);
    cursor.position.copy(a).lerp(b,.5);
    cursor.scale.set(r,d.length(),r);
    cursor.quaternion.setFromUnitVectors(up,d.normalize());
    cursor.updateMatrix();
    segments.transforms.push(cursor.matrix.clone());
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
      const size=between(.92,1.14)*(small?.127:type===hydrangeas?.241:.216)*s;
      branch(base,end,s,small?3:6);
      if(i>0&&!small)rosette(base,s*.92,7);
      const dir=radial(a,.6,between(.25,.92)).add(V(0,0,.57)).normalize();
      flower(type,end,size,pick(palette),dir);
    }
    // Baby's breath, interspersed among the taller flowers.
    if(!small)for(let i=0;i<7;i++){
      const d=radial(i*2.4+start,between(.28,.52)*s,between(.19,.48)*s);
      const q=root.clone().add(d);
      branch(root,q,s*.67,2);
      flower(i%3===0?daisies:sprays,q,between(.06,.105)*s,pick(i%3===0?ivory:palette));
    }
  }
  const bed=(x,z,s,type,pal,n=4,pot=false)=>bouquet(V(x,.012,z),s,type,pal,n,pot);
  // Doorway and window border. The taller flowers lean into the gap between towers.
  bed(-.49,1.61,1.04,roses,rosePink,4,true);
  bed(.31,1.86,.89,hydrangeas,sky,5,true);
  bed(.93,2.01,.47,sprays,mauve,14);
  bed(-2.92,1.96,.655,roses,rosePink,4,true);
  bed(-3.47,1.86,.42,daisies,ivory,7,true);
  bed(-4.95,1.07,.70,daisies,ivory,7);
  bed(3.68,1.68,.84,daisies,ivory,10);
  bed(4.26,1.30,1.02,roses,[0xffb1c8,0xff8eab,0xffc5d0]);
  bed(4.97,1.13,.82,hydrangeas,mauve);
  bed(5.27,.57,1.14,daisies,[0xffbdde,0xffffff],8);
  // Crown of the island, with the two gaps for the stairway and stream.
  bed(-4.97,3.45,.81,hydrangeas,sky);
  bed(-5.59,3.15,1.03,roses,[0xffb0cd,0xffc5cd,0xff8eab]);
  bed(-5.91,2.40,1.37,daisies,ivory,9);
  bed(-6.38,2.00,.85,hydrangeas,mauve);
  bed(-5.53,2.12,.72,daisies,[0xffc36a,0xffe9c1],8);
  bed(-2.29,4.65,.565,roses,rosePink);
  bed(-3.48,3.32,.475,daisies,ivory,7);
  bed(-1.66,5.05,.4,sprays,sky,11);
  bed(-.82,5.36,.835,roses,rosePink,5);
  bed(-.23,5.20,.51,daisies,ivory,7);
  bed(.64,5.30,.54,hydrangeas,mauve,3);
  bed(1.18,5.25,.425,daisies,ivory,8);
  bed(4.53,4.05,.88,roses,cream,3);
  bed(4.98,3.83,1.10,roses,rosePink,5);
  bed(5.58,3.35,.69,daisies,ivory,7);
  bed(5.75,2.88,.96,hydrangeas,[0xf3b0d2,0xeec6fa,0xb9adff]);
  bed(6.38,1.75,1.18,daisies,ivory,9);
  // Back of the island is lower and wilder to preserve the rear view of the cottage.
  for(let i=0;i<15;i++){
    const a=1.38+i*.254;
    const pal=[rosePink,sky,ivory,mauve,cream][i%5];
    const type=[roses,hydrangeas,daisies,sprays,roses][i%5];
    const p=V(6.95*sin(a),.012,5.24*cos(a));
    bouquet(p,between(.55,1.05),type,pal,[3,3,6,10,3][i%5]);
  }

  function runners(start,end,steps,scale,flowerColor){
    let v=start;
    for(let i=1;i<=steps;i++){
      const w=start.clone().lerp(end,i/steps);
      const k=sin(i/steps*PI);
      w.x+=sin(i*.89)*.067*k; w.z+=cos(i*1.1)*.066*k;
      stem(v,w,.011*scale);
      leaf(w,radial(i*2.4,1,between(-.55,.39)),between(.111,.23)*scale);
      if(flowerColor&&rand()<.49)flower(sprays,w,.085*scale,pick(flowerColor));
      v=w;
    }
  }
  // Tapered, pendulous flower clusters.
  function raceme(top,length,palette,scale=1){
    const n=Math.max(5,Math.ceil(length*12));
    const bend=between(-.11,.11);
    let last=top;
    for(let i=0;i<=n;i++){
      const f=i/n, size=(1-.68*f)*scale;
      const p=top.clone().add(V(f*bend+.028*sin(7*f),-length*f,.045*sin(5*f)));
      if(i>0)stem(last,p,.008*size);
      last=p;
      const dir=radial(i*2.36,1,-.65);
      flower(sprays,p.clone().addScaledVector(dir,.043*size),between(.077,.126)*size,pick(palette),dir);
      if(i<3)leaf(p,radial(2.14*i,1,-.7),.154*size);
    }
  }
  const tower=(angle,r,y)=>radial(angle,r,y).add(V(2.22,0,-1.35));
  const cottage=(angle,r,y)=>radial(angle,r,y).add(V(-2.75,0,-1));
  for(const [angle,scale,palette] of [[-.68,.73,rosePink],[-.38,.62,mauve],[.27,.96,cream],[.88,.77,rosePink],[1.06,.69,rosePink]]){
    const p=tower(angle,3.785,3.05);
    bouquet(p,scale,angle===-.38?sprays:roses,palette,angle===-.38?10:3,true);
    const start=tower(angle,3.99,3.68);
    const anchor=tower(angle,4.08,3.18);
    runners(p.clone().add(V(0,.28,0)),start,6,1.1,palette);
    runners(start,anchor,7,.98,palette);
    for(let k=-1;k<=1;k++){
      const a=angle+.042*k;
      const end=tower(a,4.12,3.11+.11*k);
      runners(anchor,end,3,1.1);
      raceme(end,between(.46,1.16)*scale*(k===0?1.45:1),angle>.75?rosePink:mauve,.97);
    }
    runners(anchor,tower(angle-.04,4.1,2.10),12,.79);
    target(anchor,.36,2.1);
  }
  for(const [loc,a,r,pal] of [[tower,-.165,3,sky],[tower,.186,3,rosePink],
    [cottage,-.696,2.7,cream],[cottage,-.29,2.7,rosePink],[cottage,2.64,2.7,mauve]]){
    bouquet(loc(a,r+.088,.795),.36,daisies,pal,5,true);
  }
  // Climbing roses and small sprays loosely frame the entrance.
  for(let j=0;j<2;j++){
    let v=cottage(.745,2.85,.12);
    for(let i=1;i<=46;i++){
      const t=i/46;
      const a=.758+.032*sin(i*.33)+.021*sin(i*.56+j*2)+.053*j - (j===0 ? .7*pow(Math.max(0,(t-.61)/.39),1.3) : 0);
      const y= j===0 ? .12+Math.min(1,t/.72)*2.575 +.087*sin(i*.52)-Math.max(0,t-.87)*4.6 : .12+3*t;
      const w=cottage(a,2.847+.047*cos(.37*i),y);
      stem(v,w,.015);
      leaf(w,direction(between(.1,.75)),between(.10,.22));
      if(i%4===0){
        const end=w.clone().add(direction(.66).multiplyScalar(.25));
        branch(w,end,.57,3);
        flower(sprays,end,.09,pick(cream));
      }
      if(i%7===1 && j===1){
        flower(roses,w,.16,pick(rosePink),radial(a,1,.44));
        target(w,.22);
      }
      v=w;
    }
  }
  let last=tower(-.657,3.11,3.06);
  for(let i=1;i<=5;i++){
    const v=tower(-.642+.035*sin(2*i),3.11,3.06+.53*i);
    runners(last,v,6,.87,i%2===1?cream:null);
    runners(v,tower(-.639-.116*cos(i*PI),3.14,v.y+.245),5,.74);
    last=v;
  }
  // The trailing vines pass over the lip of the island, then hang free of the clouds.
  for(const a of [-1.14,-.113,.81,1.96,3.19,4.25]){
    for(let j=-1;j<=1;j++){
      const s=a+.029*j, top=V(7.27*sin(s),.06,5.5*cos(s));
      const mid=V(7.91*sin(s),-.12,6.10*cos(s));
      const end=V(8.20*sin(s),between(-1.14,-.61),6.42*cos(s));
      runners(top,mid,8,1.05,ivory);
      runners(mid,end,9,1.16,j===0?ivory:null);
      raceme(end,between(.58,1.14)*(j===0?1.6:1),a>0?rosePink:mauve,1.26);
    }
  }
  // Ground cover between bouquets, leaving the stair approach and pool unobstructed.
  for(let i=0;i<215;i++){
    const a=between(-PI,PI), r=between(.825,.98);
    const p=V(7.5*r*sin(a),.009,5.7*r*cos(a));
    if((p.z>3.65&&((p.x< -2.49&&p.x>-4.63)||(p.x>1.21&&p.x<4.57)))||
      (p.z>2&&p.x>3&&p.x<5.36)||(p.z>3.04&&p.z<4.67&&p.x> -1.78&&p.x<.09))continue;
    const s=between(.36,.76);
    rosette(p,s,7);
    if(i%3!==0)for(let j=0;j<3;j++){
      const q=p.clone().add(radial(j*2.4,s*.181,s*between(.18,.46)));
      stem(p,q,.006);
      flower(i%4===0?daisies:sprays,q,s*between(.067,.123),pick(i%3===1?ivory:mauve),direction(.73));
    }
  }

  // Lower tier of the border. A few compact clumps on each side of a tall plant
  // keep the beds continuous while leaving the paving clear at ankle height.
  function smallClump(p,s,palette,onSoil=true){
    const a=rand()*TAU;
    if(onSoil)shadowList.push([p,.39*s]);
    for(let i=0;i<7;i++){
      const phi=a+i*2.399;
      const d=radial(phi,s*.29*sqrt(i/7),s*(.46-.04*i+between(-.06,.08)));
      const base=p.clone().add(radial(phi,s*.10));
      const tip=p.clone().add(d);
      stem(base,tip,s*.008);
      leaf(base,radial(phi,1,.72),s*between(.23,.36));
      leaf(base.clone().lerp(tip,.46),radial(phi+1.65,1,.37),s*between(.14,.21));
      leaf(base.clone().lerp(tip,.56),radial(phi-1.64,1,.45),s*between(.11,.18));
      flower(i===0&&rand()>.38?daisies:sprays,tip,s*between(.057,.10),pick(palette),direction(.82));
    }
  }
  const blush=[0xffa9cb,0xffc5e0,0xffecf3,0xffa79a];
  for(const [loc,from,to,r,count] of [[cottage,-1.34,.041,3.06,12],[tower,-.69,1.16,3.23,16]]){
    for(let i=0;i<count;i++){
      const a=from+(to-from)*i/count;
      const p=loc(a,r+rand()*.13,.006);
      smallClump(p,between(.67,1.15),[cream,blush,ivory,mauve,sky][Math.floor(i/2)%5]);
      if(i%3===1)target(p.clone().add(V(0,.18,0)),.51,.50);
    }
  }
  for(const [x,z,s,palette] of [[-4.30,2.18,1.0,mauve],[-4.58,2.45,.92,ivory],
    [-5.19,2.17,1.05,blush],[-4.91,2.61,.84,sky],[-3.38,2.29,.87,ivory],
    [-3.87,2.16,.74,blush],[-.11,2.10,.69,ivory],[.67,1.96,.53,blush],
    [-.4,2.73,.53,mauve],[.31,2.68,.58,ivory],[1.33,2.62,.56,blush],
    [1.63,2.78,.37,cream],[2.21,2.72,.43,ivory],[5.27,1.98,1.17,cream],
    [5.6,2.24,.95,mauve],[5.21,2.39,.86,sky],[5.19,3.03,1.26,ivory],
    [4.62,3.55,.71,blush],[4.18,4.34,.91,mauve],[-2.11,4.84,.84,cream],
    [-1.85,4.96,.72,mauve],[.56,4.75,.7,sky],[1.14,4.91,.57,ivory]]){
    smallClump(V(x,.009,z),s,palette);
  }
  for(let i=0;i<46;i++){
    const a=-1.49+i*.064;
    if((a>-.704&&a<-.35)||(a>.20&&a<.56))continue;
    const p=V(7.35*sin(a),.006,5.56*cos(a));
    smallClump(p,between(.69,1.21),pick([ivory,cream,mauve,blush,sky]));
    if(i%2===1){
      // Curved sprays spill past the edge, but follow the slope of the cloud.
      const end=V(7.94*sin(a+.012),-.24,6.12*cos(a+.012));
      runners(p,end,8,1.03,pick([blush,mauve,cream]));
      flower(daisies,end,.105,pick(ivory),radial(a,1,.52));
    }
  }
  // Scatter some taller stems through the border for a less manicured silhouette.
  bed(-4.27,1.74,.82,daisies,cream,5);
  bed(-4.83,1.52,.69,hydrangeas,blush,3);
  bed(1.40,1.71,.53,daisies,blush,5);
  bed(2.98,1.79,.62,roses,cream,3);
  bed(-1.51,5.38,.57,daisies,ivory,5);
  bed(.06,5.38,.63,daisies,cream,6);

  // A light trellis to either side of the windows. Limit the vines to the
  // outer wall so they don't enter a room when viewed from inside.
  function trellis(loc,r,a,h,sign,palette){
    let p=loc(a,r,.02);
    const steps=Math.ceil(h/.10);
    for(let i=1;i<=steps;i++){
      const f=i/steps;
      const angle=a+sign*(.042*sin(6.78*f)+.018*sin(14*f));
      const q=loc(angle,r+.03*sin(10*f),h*f);
      stem(p,q,.009);
      leaf(q,radial(angle+(i%2?1.19:-1.19),1,.42),between(.09,.17));
      if(i%3===0){
        const end=q.clone().add(radial(angle+(i%2?.77:-.77),.13,.115));
        branch(q,end,.41,3);
        flower(i%9===0?daisies:sprays,end,.084,pick(palette),radial(angle,1,.19));
      }
      p=q;
    }
  }
  trellis(cottage,2.84,-.948,2.21,1,blush);
  trellis(cottage,2.82,-.079,1.62,-1,ivory);
  trellis(tower,3.132,.47,2.24,-1,cream);
  trellis(tower,3.114,-.43,1.19,1,mauve);
  for(const [a,palette] of [[-.67,blush],[-.4,mauve],[.27,ivory],[.9,mauve]]){
    const start=tower(a,3.81,3.27);
    for(const s of [-1,1]){
      const mid=tower(a+.074*s,4.01,3.34);
      const end=tower(a+.096*s,3.94,3.86);
      runners(start,mid,6,.95,palette);
      runners(mid,end,8,.89,palette);
      smallClump(mid,.71,palette,false);
      flower(daisies,end,.105,pick(palette),radial(a,1,.59));
      if(a>0)raceme(mid,.84,mauve,.88);
    }
  }

  for(const [b,name,shade] of [[leaves,"枝叶",false],[roses,"蔷薇",true],[segments,"花茎",false],
    [sprays,"紫藤",false],[hydrangeas,"绣球花",true],[daisies,"雏菊",true],[pots,"花盆",true]]){
    const material=new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:!!b.geo.attributes.color});
    const mesh=new THREE.InstancedMesh(b.geo,material,b.transforms.length);
    mesh.name=name;
    b.transforms.forEach((m,i)=>{mesh.setMatrixAt(i,m); mesh.setColorAt(i,b.colors[i]);});
    mesh.receiveShadow=true; mesh.castShadow=shade;
    mesh.computeBoundingSphere();
    garden.add(mesh);
  }
  const shadeGeo=new THREE.CircleGeometry(1,20);
  const rgba=new Float32Array(shadeGeo.attributes.position.count*4);
  rgba[3]=.34;
  shadeGeo.setAttribute("color",new THREE.BufferAttribute(rgba,4));
  const shadows=new THREE.InstancedMesh(shadeGeo,new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1
  }),shadowList.length);
  shadows.name="花丛投影";
  cursor.rotation.set(-PI/2,0,0);
  shadowList.forEach(([p,r],i)=>{
    cursor.position.copy(p);cursor.scale.setScalar(r);cursor.position.y+=.003;
    cursor.updateMatrix();shadows.setMatrixAt(i,cursor.matrix);
  });
  garden.add(shadows);

  return {flowerTargets,...butterflyGarden(garden,rand)};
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
  const resting=[[-5.46,1.62,2.8],[.31,1.45,2.28],[4.1,1.47,3.37],[2.81,4.2,2.94],[-.96,1.02,5.32],[-6.7,1.21,-1.69],[3.66,1.44,-4.87]];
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
  return buildGarden;
})();
// ================================================================ 接入蘑菇小镇 (0.2.49)
//
// 本文件 = cotton-cottage (https://github.com/xiuchao0829/cotton-cottage) 的 land.js + cottage.js + garden.js
//   + three@0.170.0 addon RoundedBoxGeometry, 原样内联 (各自包一层 IIFE 防重名; 只去掉 import / export)。
//   · 不要 sky.js (天上云海, 读 volume.webp) 和 river.js (彩虹湖 / 瀑布) —— 用户: 「只搬草地和花草和上面的房屋」;
//   · 坐标: 本地 (lx, lz) = cotton-cottage 原坐标 (米); 世界 = (x0, y0, z0) + yaw / scale。
//     yaw 规则跟 town.js buildPlace 一样 (本地 +z 是门脸朝向, rotation.y = yaw):
//       world.x = x0 + s * (lx * cos + lz * sin),  world.z = z0 + s * (-lx * sin + lz * cos)
//   · 碰撞: cottonAllowedL() 照搬 journey.js 的 allowed() (两座圆塔的墙环 / 门洞走廊 / 中间过道 / 钢琴 · 沙发 · 书架阻挡),
//     只是不再限死在椭圆岛内 (岛外是小 town 草地, 随便走)。对外: allowedWorld / blocked / slide (走一步被挡 → 单轴滑) / clamp (夹回最近可走点)。
//   · 高度: 岛面 y0; 屋内 (两塔里边) 地板 floorY = y0 + 0.24 × scale; 门洞里 2.80→3.36 本地米之间平滑上坡 (照 journey.js height())。
//   · 路点 (本地, 全部逐段验证过 allowed + 直线畅通): doorOut(门外) → doorIn(门里) → foyer(门厅) → passL / passR(过道两端);
//     外圈 16 点椭圆环 (RX 6.9, RZ 5.2) 绕背面。via(fromX, fromZ, toX, toZ) 按「在屋里 / 屋外」自动拼世界路点 (不含终点)。
//   · 透视: 任一场上角色进屋 (insideLevel > 0) → 墙体 (shell / gilt 两种材质) 渐隐到 ~0.24, 出来恢复; 有人靠近门 (nearDoor) → 门扇自动开。
//   · 小屋在 bakeAll 之前直接挂 scene (不进 bakeRoot 烘焙), 阴影照常进启动时那一次烘焙, 之后不重烘 (0.2.42 的 shadowMap.autoUpdate=false 不动)。

export const COTTON_REV = '0.2.49';

/** 本地碰撞 / 高度常量 (本地米) */
const COTTON = {
  L: { x: -2.75, z: -1, r: 2.28, r1: 2.94, in: 2.68 },
  R: { x: 2.22, z: -1.35, r: 2.57, r1: 3.24, in: 2.97 },
  door: { x: -1.636, z: 1.37 },
  floor: 0.24,
  islandRx: 7.5, islandRz: 5.7,
  C44: Math.cos(0.44), S44: Math.sin(0.44),
  RX: 6.9, RZ: 5.2, RN: 16,
};

/** 进 / 出小屋的路点 (本地坐标) */
const COTTON_WP = {
  doorOut: [-1.209, 2.275],
  doorIn: [-1.956, 0.691],
  foyer: [-1.86, 0.22],
  passL: [-0.7, -1.15],
  passR: [0.55, -0.95],
};

/** 外圈环 16 点: x = RX sin a, z = RZ cos a (a = 0 → 正门前方) */
const COTTON_RING = [];
for (let i = 0; i < COTTON.RN; i++) {
  const a = (i / COTTON.RN) * Math.PI * 2;
  COTTON_RING.push([COTTON.RX * Math.sin(a), COTTON.RZ * Math.cos(a)]);
}

/**
 * 本地 (lx, lz) 能不能站人 —— 照 journey.js allowed():
 *   · 墙 = 两座圆塔「内半径..外半径」之间的环 (L 2.28~2.94, R 2.57~3.24), 只有门洞走廊 + 中间过道放行;
 *   · 家具: 琴房矩形 / 圆 (-3,-1.78) / 沙发书架矩形 / 圆 (-4.55,-2.17) / 圆 (3.99,-2.88)。
 */
function cottonAllowedL(lx, lz) {
  const rl = Math.hypot(lx - COTTON.L.x, lz - COTTON.L.z);
  const rr = Math.hypot(lx - COTTON.R.x, lz - COTTON.R.z);
  if (rl > 4.3 && rr > 4.6) return true;                       // 离屋子远 (环外) → 随便走
  if (rl >= COTTON.L.r && rr >= COTTON.R.r && (rl < COTTON.L.r1 || rr < COTTON.R.r1)) {
    const dx = lx - COTTON.door.x, dz = lz - COTTON.door.z;
    const pass = Math.abs(COTTON.C44 * dx - COTTON.S44 * dz) < 0.502
      && Math.abs(COTTON.S44 * dx + COTTON.C44 * dz) < 0.86;
    const passage = lx > -1.31 && lx < 0.37 && lz < -0.27 && lz > -2.04;
    if (!pass && !passage) return false;
  }
  if (lx > 1.16 && lx < 3.28 && lz < -0.49 && lz > -3.21) return false;            // 琴房 (三角琴)
  if (Math.hypot(lx + 3, lz + 1.78) < 0.63) return false;                           // 圆凳 / 小桌
  if (lx < -1.48 && lx > -3.99 && lz < -2.15 && lz > -3.53) return false;           // 沙发 + 书架
  if (Math.hypot(lx + 4.55, lz + 2.17) < 0.62) return false;
  if (Math.hypot(lx - 3.99, lz + 2.88) < 0.61) return false;
  return true;
}

/** 本地线段每 0.1m 采一次 allowed */
function cottonSegClearL(ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(2, Math.ceil(len / 0.1));
  for (let i = 0; i <= n; i++) {
    if (!cottonAllowedL(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  }
  return true;
}

/** 环上 i → j 的较短弧: { nodes: 中间点下标 (不含 j), len } */
function cottonRingArc(i, j) {
  if (i === j) return { nodes: [], len: 0 };
  const N = COTTON.RN, cw = [], ccw = [];
  for (let k = (i + 1) % N; k !== j; k = (k + 1) % N) cw.push(k);
  for (let k = (i - 1 + N) % N; k !== j; k = (k - 1 + N) % N) ccw.push(k);
  const lenOf = (arr) => {
    let d = 0, p = COTTON_RING[i];
    for (const k of arr) { d += Math.hypot(COTTON_RING[k][0] - p[0], COTTON_RING[k][1] - p[1]); p = COTTON_RING[k]; }
    return d + Math.hypot(COTTON_RING[j][0] - p[0], COTTON_RING[j][1] - p[1]);
  };
  const lc = lenOf(cw), lccw = lenOf(ccw);
  return lc <= lccw ? { nodes: cw, len: lc } : { nodes: ccw, len: lccw };
}

/** 屋外两点 (本地) 直走不通 → 经外圈环绕过去 (返回本地环点, 不含起终点); 直走通 → [] ; 环也找不到 → null */
function cottonOutLegL(fx, fz, tx, tz) {
  if (cottonSegClearL(fx, fz, tx, tz)) return [];
  let best = null, bc = Infinity;
  for (let i = 0; i < COTTON.RN; i++) {
    const ri = COTTON_RING[i];
    if (!cottonSegClearL(fx, fz, ri[0], ri[1])) continue;
    const d0 = Math.hypot(ri[0] - fx, ri[1] - fz);
    if (d0 >= bc) continue;
    for (let j = 0; j < COTTON.RN; j++) {
      const rj = COTTON_RING[j];
      if (!cottonSegClearL(rj[0], rj[1], tx, tz)) continue;
      const arc = cottonRingArc(i, j);
      const cost = d0 + arc.len + Math.hypot(rj[0] - tx, rj[1] - tz);
      if (cost < bc) { bc = cost; best = { i, j, mid: arc.nodes }; }
    }
  }
  if (!best) return null;
  const pts = [COTTON_RING[best.i]];
  for (const k of best.mid) pts.push(COTTON_RING[k]);
  if (best.j !== best.i) pts.push(COTTON_RING[best.j]);
  return pts.map((p) => [p[0], p[1]]);
}

/**
 * 0.2.49: 把棉花糖小屋 (连同草地 / 石头路 / 花草 / 圆塔屋 / 软影) 建到 parent (scene) 里。
 *   opts: { x, y=0.02, z, yaw, scale }
 */
// ---- 屋顶棉花糖云朵 (原 sky.js 的 roof() / puff() + 云朵 billboard 着色器; 只取两座塔顶的粉云 + 烟囱蒸汽, 不要云海 / 云枕 / 星星) ----
//   用户 2027-01-02 指出: 效果图里屋顶堆满粉云, 之前屋顶是空的 —— 因为原版屋顶云朵生成在 sky.js 里 (blocks.body), 之前整份没搬。
//   贴图 cotton-clouds.webp = cotton-cottage/assets/volume.webp (原样复制的 atlas: rgb = 明暗, a = 覆盖, b = 厚度);
//   生成顺序 / seeded(4410) 跟原版一致 → 云朵位置、大小、粉色深浅都和原版一样。
function buildRoofClouds(root, origin, yaw, s) {
  const tau = Math.PI * 2;
  const random = seeded(4410);
  // 非浏览器环境 (node 冒烟) 里没有 Image → try/catch, 浏览器里必定加载
  let atlas = null;
  try { atlas = new THREE.TextureLoader().load(new URL('./cotton-clouds.webp', import.meta.url).href); atlas.anisotropy = 2; } catch (e) {}
  const time = { value: 0 }, night = { value: 0 };
  const blocks = { body: [], steam: [] };
  function puff(target, x, y, z, r, h, pink, shade = 0, motion = 0) {
    target.push([x, y, z, 2 * r, h, pink, shade, motion, Math.floor(random() * 4), random() * tau]);
  }
  function roof(x, y, z, r, height, phase) {
    const volume = (x1, y1, z1, w, h, p = 0.5, sh = 0) => puff(blocks.body, x + x1, y + y1, z + z1, w, h, p, sh);
    // 内胆封住屋顶下沿 (从屋里往上看不会透)
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 20), new THREE.MeshLambertMaterial({ color: 0xffc7c9 }));
    core.scale.set(r * 1.035, 0.48, r * 1.035);
    core.position.set(x, y + 0.15, z);
    core.castShadow = true;
    root.add(core);
    volume(-0.28, height * 0.6, 0.1, r * 0.7, 0.65, 0.36, 0.16);
    for (let layer = 0; layer < 3; layer++) {
      const count = [21, 14, 7][layer], rad = [0.965, 0.695, 0.34][layer] * r;
      for (let i = 0; i < count; i++) {
        const a = (tau * (i + 0.13 * layer)) / count + phase;
        const dx = Math.sin(a) * rad, dz = Math.cos(a) * rad;
        if (x < 0 && dx + x > -0.68) continue;
        const w = (0.33 + 0.155 * random()) * r;
        const u = (0.139 + 0.231 * layer) * height + 0.12 * Math.sin(4 * a) + 0.1 * random();
        const tint = 0.36 + 0.33 * Math.sin(3 * a + 2.2 * phase + layer) + 0.45 * random();
        volume(dx, u, dz, w, 0.73 + random() * 0.21, Math.min(1, Math.max(0.03, tint)), 0.09 - 0.052 * layer);
        if (layer === 0 && random() < 0.67) volume(dx * 1.17, u + 0.025, dz * 1.17, w * 0.54, 1, tint * 0.84, 0);
      }
    }
    volume(-0.33, height * 0.72, -0.05, r * 0.53, 0.84, 0.4, -0.1);
  }
  roof(-2.75, 3.12, -1, 2.7, 2.02, 0.32);
  roof(2.22, 5.95, -1.35, 3, 2.67, 0);
  // 烟囱白汽 (原版 steam; 往上冒 + 转着飘)
  for (const [x, y, z] of [[3.83, 8.77, -1.76], [-4.57, 5.06, -1.18]]) {
    for (let i = 0; i < 12; i++) puff(blocks.steam, x, y, z, 1, 1, 0, 0, (i + 0.05) / 12);
  }

  const cY = Math.cos(yaw), sY = Math.sin(yaw);
  const batches = [];
  function batch(data, kind) {
    if (!data.length) return;
    const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.attributes = { ...quad.attributes };
    for (const [name, offset, size] of [['center', 0, 3], ['style', 3, 4], ['params', 7, 3]]) {
      geo.setAttribute(name, new THREE.InstancedBufferAttribute(Float32Array.from(data.flatMap((p) => p.slice(offset, offset + size))), size));
    }
    geo.instanceCount = data.length;
    const mat = new THREE.ShaderMaterial({
      transparent: true, alphaToCoverage: kind !== 'steam', depthWrite: kind !== 'steam',
      uniforms: {
        atlas: { value: atlas }, time, night,
        uOrigin: { value: new THREE.Vector3(origin.x, origin.y, origin.z) },
        uRot: { value: new THREE.Vector2(cY, sY) },
        uInvScale: { value: 1 / s },
      },
      defines: { [kind.toUpperCase()]: 1 },
      vertexShader: `
attribute vec3 center,params;
attribute vec4 style;
uniform float time;
varying vec2 vUv;
varying vec4 spec;
varying vec3 info;
varying vec3 rayDir;
void main(){
  vec3 p=center;
  float size=style.x;
  float alpha=1.;
  #ifdef STEAM
    float f=fract(params.x+time*.137);
    p+=vec3(2.22*f*f+.065*sin(11.*f+time),1.06*(1.-pow(1.-f,3.))+.119*sin(f*9.+time)+.11*sin(params.z)*f,.12*sin(f*8.));
    size=.42+f*1.37+.13*sin(params.z);
    alpha=(1.-smoothstep(.61,1.,f))*.69;
  #endif
  vec4 view=viewMatrix*modelMatrix*vec4(p,1.);
  float rise=abs(viewMatrix[1][2]);
  float ht=mix(style.y,1.,rise*rise);
  view.xy+=size*position.xy*vec2(1.,ht);
  gl_Position=projectionMatrix*view;
  vUv=(uv+vec2(mod(params.y,2.),floor(params.y*.5)))*.5;
  spec=vec4(size,style.z,style.w,alpha);
  info=vec3(-view.z,p.x,p.y);
  rayDir=vec3(view.xy/max(.055,-view.z),-1.)*mat3(viewMatrix);
}
`,
      fragmentShader: `
varying vec2 vUv;
varying vec4 spec;
varying vec3 info;
varying vec3 rayDir;
uniform sampler2D atlas;
uniform float night;
uniform mat4 projectionMatrix;
uniform vec3 uOrigin;
uniform vec2 uRot;
uniform float uInvScale;
vec3 toLocal(vec3 w){
  vec2 d=(w.xz-uOrigin.xz)*uInvScale;
  return vec3(d.x*uRot.x-d.y*uRot.y, (w.y-uOrigin.y)*uInvScale, d.x*uRot.y+d.y*uRot.x);
}
void main(){
  vec4 v=texture2D(atlas,vUv);
  if(v.a<.17) discard;
  float depth=info.x-(v.b-.5)*spec.x*.9;
  if(depth<.055) discard;
  #ifdef BODY
    vec3 pos=toLocal(cameraPosition+rayDir*depth);
    if(info.z>2.8 && pos.y<3.075 && distance(pos.xz,vec2(-2.75,-1.))<2.65)discard;
    if(info.z>5.6 && pos.y<5.9 && distance(pos.xz,vec2(2.22,-1.35))<2.95)discard;
    if(info.z<0. && pos.y>-.04 && length(pos.xz/vec2(7.5,5.7))<.963)discard;
  #endif
  gl_FragDepth=.5+.5*(projectionMatrix[3][2]/depth-projectionMatrix[2][2]);
  float pink=spec.y,occlusion=0.;
  #ifdef BODY
    occlusion=spec.z;
  #endif
  float lt=v.x*.69+v.y*.29+v.b*.117+.046-occlusion;
  #ifdef STEAM
    lt+=.013;
  #endif
  #ifdef BODY
    lt-=clamp(info.z<0.?-.005*info.z:.023*(info.z<5.?(info.z>3.?info.z-3.:0.):(8.1-info.z)),0.,.07);
    lt-=.061*clamp(info.z>0.?info.z>5.?(info.z-6.65)*-.94:(info.z-3.58)*-1.:1.,0.,1.);
    lt+=clamp(-info.y*.013,-.066,.078);
  #endif
  vec3 low=mix(vec3(.715,.657,.816),vec3(.836,.387,.584),pink);
  vec3 mid=mix(vec3(1.,.868,.855),vec3(1.,.644,.746),pink);
  vec3 high=mix(vec3(1.035,1.022,.986),vec3(1.04,.881,.907),pink);
  vec3 c=mix(low,mid,smoothstep(-.065,.47,lt));
  c=mix(c,high,smoothstep(.36,1.,lt));
  vec3 dusk=mix(vec3(.178,.144,.376),vec3(.5,.418,.73),smoothstep(-.04,.62,lt));
  dusk=mix(dusk,vec3(.943,.821,1.),smoothstep(.53,1.15,lt));
  dusk+=pink*vec3(.176,.007,.021);
  #ifdef BODY
    dusk+=vec3(.19,.055,.012)*(1.-smoothstep(.1,1.8,abs(info.z+.22)));
  #endif
  c=mix(c,dusk,night);
  gl_FragColor=vec4(c,smoothstep(.15,.41,v.a)*spec.w);
  #ifdef STEAM
    gl_FragColor.a=spec.w*v.a;
  #endif
}
`,
    });
    const obj = new THREE.Mesh(geo, mat);
    obj.renderOrder = kind === 'body' ? -100 : -80;
    obj.frustumCulled = false;
    root.add(obj);
    batches.push({ obj, mat, kind });
  }
  batch(blocks.body, 'body');
  batch(blocks.steam, 'steam');

  return {
    body: blocks.body.length, steam: blocks.steam.length, batches,
    update(t, nightK) { time.value = t; night.value = nightK || 0; },
  };
}

export function buildCottonCottage(parent, opts = {}) {
  const x0 = Number(opts.x) || 0, z0 = Number(opts.z) || 0;
  const y0 = opts.y == null ? 0.02 : Number(opts.y);
  const yaw = Number(opts.yaw) || 0;
  const s = opts.scale || 1;
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const floorY = y0 + COTTON.floor * s;

  const root = new THREE.Group();
  root.name = 'cotton-cottage';
  root.position.set(x0, y0, z0);
  root.rotation.y = yaw;
  root.scale.setScalar(s);
  parent.add(root);

  const land = buildLand(root);          // 草地岛 + 石头小路
  const cottage = buildCottage(root);    // 双圆塔屋 + 家具 + 灯 + 三角琴 + 软影
  const garden = buildGarden(root);      // 花草 + 蝴蝶 + 花丛
  const clouds = buildRoofClouds(root, { x: x0, y: y0, z: z0 }, yaw, s);   // 屋顶粉色棉花糖云朵 + 烟囱蒸汽 (原 sky.js 的 roof())

  // ---- 坐标换算
  const toWorld = (lx, lz) => ({ x: x0 + s * (lx * c + lz * sn), z: z0 + s * (-lx * sn + lz * c) });
  const toLocal = (wx, wz) => {
    const dx = wx - x0, dz = wz - z0;
    return [(dx * c - dz * sn) / s, (dx * sn + dz * c) / s];
  };
  const infoL = (lx, lz) => {
    const rl = Math.hypot(lx - COTTON.L.x, lz - COTTON.L.z);
    const rr = Math.hypot(lx - COTTON.R.x, lz - COTTON.R.z);
    const indoor = rl < COTTON.L.in || rr < COTTON.R.in;
    return { rl, rr, indoor, zone: indoor ? (rl <= rr ? 'L' : 'R') : 'out' };
  };

  // ---- 对外: 碰撞 / 区域 / 高度
  const allowedWorld = (wx, wz) => { const l = toLocal(wx, wz); return cottonAllowedL(l[0], l[1]); };
  const blocked = (wx, wz) => !allowedWorld(wx, wz);
  const zone = (wx, wz) => { const l = toLocal(wx, wz); return infoL(l[0], l[1]).zone; };

  /** 谁在屋里 (墙体渐隐用): 站在两塔外墙 (2.94 / 3.24 本地米) 以内 = 1, 否则 0 */
  const insideLevel = (wx, wz) => {
    const l = toLocal(wx, wz);
    const rl = Math.hypot(l[0] - COTTON.L.x, l[1] - COTTON.L.z);
    const rr = Math.hypot(l[0] - COTTON.R.x, l[1] - COTTON.R.z);
    return (rl < COTTON.L.r1 || rr < COTTON.R.r1) ? 1 : 0;
  };
  /** 有人靠近门 (本地 1.9m 内) → 门扇自动开 */
  const nearDoor = (wx, wz) => {
    const l = toLocal(wx, wz);
    return Math.hypot(l[0] - COTTON.door.x, l[1] - COTTON.door.z) < 1.9;
  };
  /** 落在草地岛里 (椭圆 7.5 × 5.7 本地米, margin = 往外放多少本地米) */
  const inIsland = (wx, wz, margin = 0) => {
    const l = toLocal(wx, wz);
    return Math.hypot(l[0] / (COTTON.islandRx + margin), l[1] / (COTTON.islandRz + margin)) <= 1;
  };
  /** 脚底高度 (世界 y): 岛面 y0 / 屋内地板 floorY / 门洞走廊平滑坡 / 岛外 0 */
  const groundY = (wx, wz) => {
    const l = toLocal(wx, wz);
    const lx = l[0], lz = l[1];
    const rl = Math.hypot(lx - COTTON.L.x, lz - COTTON.L.z);
    const rr = Math.hypot(lx - COTTON.R.x, lz - COTTON.R.z);
    if (rl < COTTON.L.in || rr < COTTON.R.in) return floorY;
    if (rl < 3.36 && Math.abs(Math.atan2(Math.sin(Math.atan2(lx - COTTON.L.x, lz - COTTON.L.z) - 0.44), Math.cos(Math.atan2(lx - COTTON.L.x, lz - COTTON.L.z) - 0.44))) < 0.36) {
      const t = Math.min(1, Math.max(0, (rl - 2.80) / (3.36 - 2.80)));
      return y0 + (floorY - y0) * (1 - t * t * (3 - 2 * t));
    }
    if (inIsland(wx, wz, 0.1)) return y0;
    return 0;
  };

  /**
   * 走一步被挡 (候选点 nx,nz 不能站) → 世界 X / Z 单轴滑行 (挑离候选更近且能站的);
   *   前一点也不行 (被硬塞进墙里) → clamp 到最近可走点; 都不行 → 退回原位。
   * 返回 { x, z, hit } (hit = true 表示被挡过 / 改过位置)。
   */
  const slide = (px, pz, nx, nz) => {
    if (cottonAllowedL(toLocal(nx, nz)[0], toLocal(nx, nz)[1])) return { x: nx, z: nz, hit: false };
    let bx = 0, bz = 0, bd = Infinity, ok = false;
    if (allowedWorld(nx, pz)) { bx = nx; bz = pz; bd = Math.abs(nz - pz); ok = true; }
    if (allowedWorld(px, nz)) {
      const d = Math.abs(nx - px);
      if (d < bd) { bx = px; bz = nz; ok = true; }
    }
    if (ok) return { x: bx, z: bz, hit: true };
    if (allowedWorld(px, pz)) return { x: px, z: pz, hit: true };
    const cl = clamp(px, pz);
    return cl ? { x: cl.x, z: cl.z, hit: true } : { x: px, z: pz, hit: true };
  };

  /**
   * 不在可走点 (被塞进墙 / 家具 / 障碍推挤推歪了) → 本地 24 方向 × 0.12m 步进找最近的 allowed 点, 转回世界;
   *   已经在可走点 → null。
   */
  const clamp = (wx, wz) => {
    const l = toLocal(wx, wz);
    if (cottonAllowedL(l[0], l[1])) return null;
    for (let r = 0.12; r <= 2.4; r += 0.12) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const lx = l[0] + Math.sin(a) * r, lz = l[1] + Math.cos(a) * r;
        if (cottonAllowedL(lx, lz)) return toWorld(lx, lz);
      }
    }
    return null;
  };

  /**
   * 0.2.49: 小屋段的绕行路点 (THREE.Vector3[], 世界坐标, 不含终点本身):
   *   · 同区 (L→L / R→R) → [];
   *   · 门厅 / 过道: 门里↔门外 [foyer, doorIn, doorOut]; 过道 L↔R [passL, passR] / [passR, passL];
   *   · 屋外 ↔ 屋外: 直线被屋子挡住 → 经外圈环绕到背面;
   *   · 屋外 → 屋里: [环点…, doorOut, doorIn, foyer] (+ 去 R 再 [passL, passR]);
   *   · 屋里 → 屋外: [foyer, doorIn, doorOut] (+ 从 L 出来先去 passL; 从 R 出来 [passR, passL]) + [环点…]。
   */
  const via = (fromX, fromZ, toX, toZ) => {
    const fl = toLocal(fromX, fromZ), tl = toLocal(toX, toZ);
    const za = infoL(fl[0], fl[1]).zone, zb = infoL(tl[0], tl[1]).zone;
    const pts = [];        // 本地路点
    const W = (p) => pts.push(p);
    const outLeg = (fx, fz, tx, tz) => {
      const leg = cottonOutLegL(fx, fz, tx, tz);
      if (!leg) return false;
      for (const p of leg) W(p);
      return true;
    };
    if (za === 'out' && zb === 'out') {
      outLeg(fl[0], fl[1], tl[0], tl[1]);
    } else if (za === 'out') {
      if (outLeg(fl[0], fl[1], COTTON_WP.doorOut[0], COTTON_WP.doorOut[1])) {
        W(COTTON_WP.doorOut); W(COTTON_WP.doorIn); W(COTTON_WP.foyer);
        if (zb === 'R') { W(COTTON_WP.passL); W(COTTON_WP.passR); }
      }
    } else if (zb === 'out') {
      if (za === 'R') W(COTTON_WP.passR);
      if (za === 'R' || za === 'L') W(COTTON_WP.passL);
      W(COTTON_WP.foyer); W(COTTON_WP.doorIn); W(COTTON_WP.doorOut);
      outLeg(COTTON_WP.doorOut[0], COTTON_WP.doorOut[1], tl[0], tl[1]);
    } else if (za !== zb) {
      if (za === 'L' && zb === 'R') { W(COTTON_WP.passL); W(COTTON_WP.passR); }
      else { W(COTTON_WP.passR); W(COTTON_WP.passL); }
    }
    // 本地路点 → 世界 Vector3
    const out = [];
    for (const p of pts) {
      const w = toWorld(p[0], p[1]);
      const prev = out.length ? out[out.length - 1] : null;
      if (prev && Math.hypot(prev.x - w.x, prev.z - w.z) < 0.25) continue;     // 相邻重复的去重
      out.push(new THREE.Vector3(w.x, 0, w.z));
    }
    return out;
  };

  // ---- 透视渐隐 + 门扇 + 昼夜灯光
  const wallMats = [];
  const cm = cottage.materials || {};
  if (cm.shell) wallMats.push(cm.shell);
  if (cm.gilt) wallMats.push(cm.gilt);
  let fadeNow = 0, fadeTarget = 0, prevT = 0;
  const applyFade = (f) => {
    const trans = f > 0.01;
    for (const m of wallMats) {
      if (m.transparent !== trans) { m.transparent = trans; m.needsUpdate = true; }
      m.opacity = trans ? (1 - 0.76 * f) : 1;
      const dw = !(trans && f > 0.35);
      if (m.depthWrite !== dw) m.depthWrite = dw;
    }
  };

  /**
   * 每帧 (frame() 里调): t = elapsed 秒; night = 0 白天..1 深夜 (town: 1 - env.dayK); lit = 1;
   *   fade = 0..1 (有人屋里 → 1, 墙体渐隐); open = 门扇是否打开 (有人靠近门 → true)。
   */
  const update = (t, night = 0, lit = 1, fade = 0, open = false) => {
    const dt = Math.min(0.1, Math.max(0, t - prevT));
    prevT = t;
    fadeTarget = Math.max(0, Math.min(1, fade || 0));
    if (dt > 0) {
      const k = 1 - Math.exp(-(fadeTarget > fadeNow ? 7 : 4.5) * dt);
      fadeNow += (fadeTarget - fadeNow) * k;
      if (Math.abs(fadeNow - fadeTarget) < 0.004) fadeNow = fadeTarget;
    }
    if (fadeNow < 0.004) fadeNow = 0;
    applyFade(fadeNow);
    cottage.setOpen(!!open);
    cottage.update(t, night, 1, 0);
    if (garden && garden.update) garden.update(t, night);
    clouds.update(t, night);
  };

  return {
    rev: COTTON_REV,
    x: x0, y: y0, z: z0, yaw, scale: s, floorY,
    root, land, cottage, garden, clouds,
    occluders: cottage.occluders, room: cottage.room,
    materials: cottage.materials,
    toWorld, toLocal, allowedWorld, blocked, zone, insideLevel, nearDoor, inIsland, groundY, slide, clamp, via, update,
    get fade() { return +fadeNow.toFixed(3); },
    get fadeTarget() { return fadeTarget; },
  };
}
