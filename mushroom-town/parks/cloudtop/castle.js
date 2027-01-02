import * as T from '../../vendor/three.module.min.js?v=1'
import {finishRide} from './finishes.js?v=1'

// Coordinates below are relative to the centre of the keep. The front doors face +Z.
export function buildCastle(scene, x, y, z) {
  const castle = new T.Group()
  castle.name = '蔷薇城堡'
  castle.position.set(x, y, z)
  scene.add(castle)

  const pi = Math.PI, turn = pi * 2, { sin, cos } = Math
  const ivory = 0xfff6e5, porcelain = 0xfffdf6, blushed = 0xffe1ed, peach = 0xffbdd4
  const rose = 0xffa4cd, berry = 0xd96594, shade = 0xbe7384, coral = 0xeb8f98
  const gold = 0xf5bc72, champagne = 0xffda94, honey = 0xffe6b4
  const darkGold = 0xc17b4b, cream = 0xffedb4
  const facade = finishRide(new T.MeshStandardMaterial({vertexColors: true, roughness: .88}))
  const trim = finishRide(new T.MeshStandardMaterial({vertexColors: true, metalness: .21, roughness: .46}))
  const glass = new T.MeshStandardMaterial({
    vertexColors: true, roughness: .56, emissive: 0xffb768, emissiveIntensity: .46
  })
  const lights = new T.MeshBasicMaterial({vertexColors: true})
  const awning = new T.MeshStandardMaterial({vertexColors: true, roughness: .68})
  // Two staggered courses of rounded slates. Mipmaps blend the fine edges out
  // at panorama distance, so they don't draw moving stripes on the spires.
  function slateTexture() {
    const size = 128, pixels = new Uint8Array(size*size*4)
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
      const u = x/size, v = y/size*2
      const dx = (u, row) => (u+.5*(row&1))%1-.5
      const height = row => row+1.06*dx(u,row)**2
      const row = v < height(Math.floor(v)) ? Math.floor(v)-1 : Math.floor(v)
      const t = v-height(row), d = .5-Math.abs(dx(u,row))
      const shade = t<.065 ? 250 : (d<.023 || v>height(row+1)-.052) ? 188 : 252-24*t
      pixels.set([shade,shade,shade,255],(y*size+x)*4)
    }
    const texture = new T.DataTexture(pixels,size,size)
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.minFilter = T.LinearMipmapLinearFilter
    texture.magFilter = T.LinearFilter
    texture.generateMipmaps = texture.needsUpdate = true
    return texture
  }
  const slates = new T.MeshStandardMaterial({vertexColors:true,roughness:.82,map:slateTexture()})
  const flags = []

  // Bake local transformations and vertex tints into one indexed mesh per finish.
  const batches = new Map(), colors = new Map()
  let frame = new T.Matrix4()
  function at(x, y, z, build, yaw = 0, roll = 0) {
    const parent = frame
    const local = new T.Matrix4().makeRotationY(yaw)
    if (roll) local.multiply(new T.Matrix4().makeRotationZ(roll))
    frame = parent.clone().multiply(local.setPosition(x,y,z))
    build()
    frame = parent
  }
  function add(geometry, color, material = facade, tint = null) {
    if (!batches.has(material)) batches.set(material, {v:[], n:[], c:[], i:[], uv:[]})
    if (!colors.has(color)) colors.set(color, new T.Color(color))
    const {r,g,b} = colors.get(color)
    const {v,n,c,i,uv} = batches.get(material), offset = v.length / 3
    if (material === slates) uv.push(...geometry.attributes.uv.array)
    geometry.applyMatrix4(frame)
    const {position,normal} = geometry.attributes
    for (let j = 0; j < position.count; j++) {
      v.push(position.getX(j), position.getY(j), position.getZ(j))
      n.push(normal.getX(j), normal.getY(j), normal.getZ(j))
      const s = tint ? tint[j] : 1
      if (geometry.attributes.color) {
        const col = geometry.attributes.color
        c.push(col.getX(j)*s,col.getY(j)*s,col.getZ(j)*s)
      } else if (material === glass) {
        c.push(r*s, g*s, b*s*s)
      } else c.push(r*s, g*s, b*s)
    }
    if (geometry.index) for (const index of geometry.index.array) i.push(offset + index)
    else for (let j = 0; j < position.count; j++) i.push(offset + j)
  }
  function box(x,y,z,w,h,d,color,material) {
    add(new T.BoxGeometry(w,h,d).translate(x,y,z), color, material)
  }
  function rod(x,y,z,bottom,top,height,color,material,n = 12) {
    add(new T.CylinderGeometry(top,bottom,height,n).translate(x,y,z), color, material)
  }
  function bead(x,y,z,r,color,material = trim,sy = 1) {
    add(new T.SphereGeometry(r,8,4).scale(1,sy,1).translate(x,y,z),color,material)
  }
  function rim(y,r,h,color = gold,material = trim,n = 24) {
    rod(0,y,0,r,r,h,color,material,n)
  }
  function ring(x,y,z,r,t,color,material = trim,steps = 28) {
    add(new T.TorusGeometry(r,t,6,steps).translate(x,y,z), color, material)
  }
  function profile(points,color,material = facade,n = 24,start = 0,arc = turn) {
    const p = points.map(([r,h]) => new T.Vector2(r,h))
    const g = new T.LatheGeometry(p, n, start, arc)
    const lum = []
    for(let j=0;j<=n;j++) for (const pt of points) lum.push(pt[2] ?? 1)
    add(g,color,material,lum)
  }
  function around(n,r,build,delta = 0) {
    for (let j=0; j<n; j++) {
      const a = turn*j/n + delta
      at(sin(a)*r, 0, cos(a)*r, () => build(j), a)
    }
  }

  // Connect the mouldings edge to edge, leaving a real opening around one
  // recessed pane. Stacking filled arches here causes z-fighting from afar.
  function arch(w,h,sections,n = 10) {
    const r = w/2, shoulder = h-r
    const contour = (dr,z) => {
      const p = [r+dr,0,z]
      for (let j=0; j<=n; j++) p.push((r+dr)*cos(pi*j/n),shoulder+(r+dr)*sin(pi*j/n),z)
      p.push(-r-dr,0,z)
      return p
    }
    let outer = contour(...sections[0])
    const stride = n+3
    for (const [dr,z,color,material] of sections.slice(1)) {
      const inner = contour(dr,z), idx = []
      for (let j=0; j<stride-1; j++) {
        idx.push(j,j+1,j+stride,j+1,j+stride+1,j+stride)
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute([...outer,...inner],3))
      g.setIndex(idx)
      g.computeVertexNormals()
      add(g,color,material)
      outer = inner
    }
    const pane = new T.BufferGeometry(), idx = [], tint = []
    const depth = sections[sections.length-1][1]
    outer.push(0,h*.49,depth)
    for (let i=0;i<=stride;i++) {
      tint.push(i===stride ? 1.48 : .61+.49*outer[i*3+1]/h)
      if (i<stride) idx.push(i,(i+1)%stride,stride)
    }
    pane.setAttribute('position', new T.Float32BufferAttribute(outer,3))
    pane.setIndex(idx)
    pane.computeVertexNormals()
    add(pane,honey,glass,tint)
  }
  function windowAt(x,y,z,w,h,fancy = false) {
    at(x,y,z,() => {
      arch(w,h,[
        [.115,-.15],[.115,.068,peach],[.076,.121,porcelain],
        [.023,.138,blushed],[.008,.163,champagne,trim],
        [-.019,.163,gold,trim],[-.04,.076,darkGold]
      ])
      box(0,(h-.04)/2,.108,.045,h-.04,.057,ivory)
      box(0,h*.62,.121,w-.035,.056,.056,ivory)
      box(0,.015,.068,w+.27,.1,.31,porcelain)
      if (fancy) {
        box(0,-.054,.066,w+.17,.048,.26,gold,trim)
        bead(0,h+.116,.116,.087,gold,trim,1.36)
        box(0,h*.27,.122,w-.035,.058,.056,champagne,trim)
      }
    })
  }

  // Swept, bell-shaped spires. Keep the ribs and the slates on one profile.
  function steeple(r,h,spire,blue) {
    const ribs = spire ? 10 : 8, sides = ribs*5
    const radius = t => r*(.035+.72*(1-t)**1.07+.245*(1-t)**8)
    const deep = new T.Color(blue ? 0x76b5de : 0xff83ae)
    const blush = new T.Color(blue ? 0xbfedff : 0xffc6dc)
    const v = [], idx = [], c = [], uv = []
    const segments = 12
    for (let j=0; j<=segments; j++) {
      const t = j/segments
      for (let i=0; i<=sides; i++) {
        const a = (i/sides-.5/ribs)*turn
        const k = .5-.5*cos(turn*i*ribs/sides)
        const rad = radius(t)*(1+k*.022)
        v.push(rad*sin(a),t*h,rad*cos(a))
        uv.push(4*i*ribs/sides, t*h*1.8)
        const tint = deep.clone().lerp(blush,.22+.7*Math.sqrt(t)+k*.08)
        c.push(...tint.toArray())
        if (j && i) {
          const p = j*(sides+1)+i
          idx.push(p-sides-2,p-sides-1,p-1,p-sides-1,p,p-1)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(v,3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv,2))
    g.setAttribute('color', new T.Float32BufferAttribute(c,3))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g,rose,slates)
    profile([[r*.63,-.24,.66],[r*.84,-.205,.78],[r*.972,-.094],[r,-.045],[r,0]],
      blushed,facade,sides)
    rim(-.024,r*1.017,.082,champagne,trim,sides)
    rim(-.143,r*.92,.046,gold,trim,sides)
    around(ribs,0,() => {
      const points = Array.from({length:segments+1},(_,i) => new T.Vector3(0,h*i/segments,radius(i/segments)))
      add(new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,.02*r,5,false),champagne,trim)
      bead(0,-.042,r,.058*r,champagne,trim,1.44)
    },pi/ribs)
    profile([[.123*r,.843*h],[.141*r,.859*h],[.107*r,.874*h],
      [.076*r,.927*h],[.072*r,.971*h],[.024*r,h+.067]],gold,trim,16)
    bead(0,h*.958,0,r*.09,champagne,trim,1.35)
    if (spire) {
      around(5,0,() => {
        const a = .256*h, z = radius(.165)
        at(0,a,z,() => {
          add(new T.CylinderGeometry(.467,.478,.68,24,1,true).rotateX(pi/2).translate(0,0,-.35),blushed)
          ring(0,0,0,.43,.075,champagne)
          add(new T.CircleGeometry(.395,24),honey,glass)
          star(0,0,.044,.277)
          bead(0,.506,0,.097,champagne,trim,1.47)
        })
      })
    }
  }
  function pennant(x,y,z,size) {
    const h = 1.63*size
    rod(x,y+h*.47,z,.048*size,.035*size,h,gold,trim,8)
    bead(x,y+.032,z,.126*size,champagne,trim,1.14)
    bead(x,y+h,z,.092*size,cream,lights)
    rod(x,y+h+.126*size,z,.082*size,0,.244*size,gold,trim,8)
    const v = [], idx = [], c = []
    const lining = new T.Color(0xffd48c), velvet = new T.Color(0xff80aa)
    const offsets = [0,.066,.5,.934,1]
    for (let j=0;j<=14;j++) {
      const u = j/14, notch = Math.max(0,(u-.79)/.21)
      for (let r=0; r<offsets.length; r++) {
        const frac = offsets[r], taper = .735-.3*u
        v.push((u*1.78 - (.5-Math.abs(frac-.5))*.588*notch)*size,
          (taper*(.5-frac)-.37)*size,0)
        c.push(...((frac===0 || frac===1) ? lining : velvet).toArray())
        const i = j*offsets.length+r
        if (j && r) idx.push(i-6,i-5,i-1,i-5,i,i-1)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(v,3))
    g.setAttribute('color',new T.Float32BufferAttribute(c,3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const m = new T.Mesh(g,cloth)
    m.position.set(x,y+h-.095*size,z)
    m.frustumCulled = false
    castle.add(m)
    flags.push({g,size,v,phase:x*.19+z*.16})
  }
  const cloth = finishRide(new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, emissive:0xff789f, emissiveIntensity:.08
  }),true)

  function machicolations(y,r,n) {
    profile([[r,y-.81,.74],[r*1.14,y-.36,.88],[r*1.22,y-.21],[r*1.23,y-.04],
      [r*1.22,y],[r*.92,y]],porcelain)
    rim(y-.19,1.234*r,.052,champagne)
    around(n,1.091*r,() => {
      box(0,y-.48,0,.17,.61,r*.196,blushed)
      box(0,y-.273,r*.04,.241,.126,r*.19,ivory)
    })
  }
  function gallery(y,r,n) {
    machicolations(y,r,n)
    profile([[r*1.19,y-.025],[r*1.19,y+.47],[r*1.14,y+.5],[r*.76,y+.5]],ivory)
    rim(y+.49,r*1.215,.096,porcelain,facade)
    around(n,1.18*r,() => {
      box(0,y+.22,0,.203,.245,.093,peach)
      box(0,y+.22,.05,.127,.165,.013,gold,trim)
    })
  }
  function tower(x,z,r,h,cap,flag,tiers,style = 'rose') {
    const spire = style === 'spire'
    at(x,0,z,() => {
      const crown = h - (spire ? 2.075 : 1.47)*r
      const n = spire ? 18 : 13
      profile([[1.12*r,0,.87],[1.12*r,.29],[r,.61],[r,1.12],
        [r,crown-.95],[r,crown,.64]],ivory)
      rim(.34,1.12*r,.06,champagne)
      rim(.78,1.034*r,.116,blushed,facade)
      rim(crown-.94,r*1.036,.096,peach,facade)
      gallery(crown,r,n)
      profile([[r*.903,crown+.4],[r*.903,h-.41],[r*.903,h-.2,.74],
        [r*.97,h-.118],[r,h-.027],[r*.91,h+.09]],blushed)
      rim(h-.1,r*.995,.068,gold)
      around(spire ? 8 : 6,r*.89,() => {
        const w = .41*r
        windowAt(0,crown+.6,0,w,h-crown-.88)
      })
      for (const [sill,height,width] of tiers) {
        const count = r<1.15 ? 6 : 8
        around(count,r-.018,j => {
          // Leave the bays buried inside the keep solid.
          const a = turn*j/count
          if (Math.abs(x)>8 && Math.sign(x)*sin(a)<-.5) return
          if (z>3 && cos(a)<-.5) return
          if (z<0 && x && Math.abs(x)>4 && Math.sign(x)*sin(a)<-.5) return
          if (z<-2 && cos(a)>.01 && sill<12.9) return
          if (spire && sill<4 && cos(a)>-.65) return
          windowAt(0,sill,0,width,height,true)
        })
      }
      if (r<1.15 || spire) {
        rim(8.19,r*1.062,.22,blushed,facade)
        rim(8.29,r*1.088,.076,champagne)
        rim(12.25,r*1.094,.154,blushed,facade)
        rim(12.349,r*1.076,.068,gold)
      }
      if (spire) {
        around(8,.903*r,() => {
          rod(0,h-1.72,0,.103,.074,2.781,porcelain,facade,8)
          bead(0,h-.292,0,.129,champagne,trim,1.26)
          bead(0,crown+.699,0,.142,gold)
        },pi/8)
      }
      at(0,h-.017,0,() => steeple(r*1.247,cap,spire,style === 'blue'))
    })
    pennant(x,h+cap,z,flag)
  }

  // Lower walls, rear towers, and the central spire.
  box(0,2.48,-.44,16.27,4.96,6.61,ivory)
  box(0,.42,-.44,16.5,.82,6.85,blushed)
  box(0,.85,-.44,16.54,.085,6.87,champagne,trim)
  box(0,4.69,-.44,16.58,.24,6.92,peach)
  box(0,4.87,-.44,16.68,.13,7.01,porcelain)
  box(0,4.568,-.44,16.59,.065,6.93,gold,trim)
  for (let i=-10; i<=10; i++) {
    for (const z of [-3.745,2.858]) {
      box(i*.776,5.133,z,.436,.395,.402,blushed)
      box(i*.776,5.355,z,.494,.087,.461,porcelain)
    }
    if (i%2===0 && Math.abs(i)>=6) {
      at(i*.755,0,-3.745,() => windowAt(0,1.96,0,.62,1.57,true),pi)
    }
  }
  for (const s of [-1,1]) {
    windowAt(s*5.41,2.14,2.88,.64,1.54,true)
    windowAt(s*6.52,2.14,2.88,.64,1.54,true)
    at(s*8.14,0,-1.5,() => windowAt(0,1.97,0,.62,1.57,true),s*pi/2)
    tower(s*8.39,1.67,1.245,7.11,3.474,.75,[[2.15,1.46,.533]],'blue')
    tower(s*3.79,4.04,1.31,7.185,4.142,.67,[[2.08,1.625,.6]])
    tower(s*5.68,-.75,1.396,13.14,4.841,.915,[[6.752,2.064,.64]])
    tower(s*3.05,-3.69,1.036,17.014,4.352,.69,
      [[1.715,1.644,.488],[5.433,1.564,.488],[10.05,1.495,.467],[13.1,1.376,.51]],'blue')
  }
  tower(0,-2.81,1.864,19.713,5.98,1.064,[[1.65,1.94,.71],[5.54,2.16,.724],[9.48,2.27,.724]],'spire')
  at(0,13.676,-4.752,() => roseWindow(0,0,0,.924),pi)

  // Hipped roofs and their raised gilded seams.
  function roof(y0,y1,w0,d0,w1,d1,color) {
    const v = [], idx = [], tint = [], uv = []
    const corners = [[-1,1],[1,1],[1,-1],[-1,-1]]
    function side(i,j,t) {
      const [a,b] = corners[i], [c,d] = corners[(i+1)%4]
      const k = t**.69
      return new T.Vector3((a+(c-a)*j)*(w0+k*(w1-w0))/2,(y1-y0)*t+y0,(b+(d-b)*j)*(d0+k*(d1-d0))/2)
    }
    for (let i=0;i<4;i++) {
      for (let m=0;m<9;m++) {
        const l = v.length/3
        v.push(...side(i,0,m/8).toArray(), ...side(i,1,m/8).toArray())
        const height = m/8*(y1-y0)*1.74
        uv.push(0,height,(i%2 ? d0 : w0)*2.35,height)
        tint.push(.8+m*.039,.8+m*.039)
        if (m) idx.push(l-2,l-1,l,l-1,l+1,l)
      }
      for (let j=0; j<8; j++) {
        const points = Array.from({length:9}, (_,m) => side(i,j/8,m/8))
        const path = new T.CatmullRomCurve3(points)
        add(new T.TubeGeometry(path,8,j===0?.072:.039,5,false),j===0?champagne:peach,trim)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(v,3))
    g.setIndex(idx)
    g.computeVertexNormals()
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    add(g,color,slates,tint)
    box(0,y0-.136,0,w0,.25,d0,blushed)
    box(0,y0+.003,0,w0+.054,.082,d0+.054,champagne,trim)
    box(0,y1,0,w1+.09,.164,d1+.09,porcelain)
    box(0,y1+.126,0,w1,.094,d1,gold,trim)
  }
  box(0,7.11,-.15,9.61,4.81,5.784,ivory)
  box(0,8.961,-.15,9.88,.336,5.927,blushed)
  for (const s of [-1,1]) {
    windowAt(3.58*s,7.293,2.752,.69,1.224,true)
    gable(2.943*s,9.558,2.795,1.168,1.168,.765,.899)
    windowAt(2.943*s,9.652,2.801,.62,1.052)
  }
  at(0,0,-.15,() => roof(9.29,11.423,10.657,6.359,7.76,4.18,0xff96ba))
  box(0,10.776,0,7.54,2.268,4.426,ivory)
  at(0,0,0,() => roof(11.768,15.584,8.438,5.328,5.56,2.056,0xffacc9))
  for (let j=-4; j<=4; j++) {
    rod(j*.611,15.925,.965,.061,.055,.547,champagne,trim,8)
    bead(j*.611,16.192,.965,.068,gold)
  }
  box(0,16.1,.965,5.07,.068,.088,gold,trim)
  // Gabled dormers. The eaves float outside their recessed arches.
  function gable(x,y,z,w,h,rise,d) {
    at(x,y,z,() => {
      box(0,h*.5,-d*.5,w,h,d,blushed)
      const shape = new T.Shape([new T.Vector2(-w*.5,0),new T.Vector2(w*.5,0),new T.Vector2(0,rise)])
      add(new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false}).translate(0,h,-d),ivory)
      const a = Math.atan2(rise,w*.5), l = Math.hypot(rise,w*.5)
      for(const s of [-1,1]) {
        at(s*w*.25,h+rise*.5,0,() => {
          box(0,.027,-d*.451,l+.22,.215,d+.152,rose,awning)
          box(0,.151,.18,l+.275,.122,.13,champagne,trim)
          box(0,.036,.15,l+.203,.193,.16,porcelain)
          box(0,-.065,.128,l+.18,.061,.13,peach)
          box(0,.194,-.434*d,l+.224,.088,d+.031,coral,awning)
        },0,-a*s)
        box(s*w*.484,h*.5,.05,.162,h,.161,porcelain)
        bead(s*w*.484,h+.03,.196,.137,gold)
      }
      rod(0,h+rise+.227,0,.08,.029,.682,gold,trim,8)
      bead(0,h+rise+.588,0,.104,champagne)
    })
  }
  for (const s of [-1,1]) {
    gable(s*2.456,11.938,2.657,1.376,1.486,1.111,1.14)
    windowAt(s*2.456,12.153,2.667,.713,1.30,true)
  }
  gable(0,11.36,2.821,2.487,2.305,1.42,1.628)
  for (const s of [-1,1]) windowAt(s*.477,12.13,2.825,.626,1.593)

  // The front hall, including its lanterns and radial stained-glass rose.
  function star(x,y,z,r) {
    const pts = []
    for (let j=0;j<10;j++) {
      const a = j*pi/5, k = (j%2?.49:1)*r
      pts.push(new T.Vector2(sin(a)*k,cos(a)*k))
    }
    add(new T.ExtrudeGeometry(new T.Shape(pts),{depth:.064,bevelEnabled:false}).translate(x,y,z),cream,lights)
  }
  function roseWindow(x,y,z,r) {
    at(x,y,z,() => {
      add(new T.RingGeometry(r*.81,r*1.047,36),berry,awning)
      add(new T.RingGeometry(r*.242,r*.81,36),honey,glass)
      ring(0,0,.091,r,.108*r,porcelain,facade,36)
      ring(0,0,.117,r*.853,.06*r,gold)
      ring(0,0,.145,r*.675,.034*r,ivory)
      for (let j=0;j<8;j++) {
        at(0,0,0,() => {
          ring(0,r*.492,.086,r*.185,.026*r,porcelain,facade,13)
          box(0,r*.536,.124,.036*r,r*.507,.043*r,champagne,trim)
          bead(0,r*.754,.141,.049*r,cream,lights)
        },0,turn*j/8)
      }
      ring(0,0,.128,r*.295,.057*r,cream,lights)
      add(new T.CircleGeometry(.274*r,24).translate(0,0,.111),coral,awning)
      star(0,0,.104,r*.238)
    })
  }
  function lantern(x,y,z,s) {
    at(x,y,z,() => {
      rod(0,.138*s,0,.104*s,.188*s,.276*s,gold,trim,8)
      rod(0,.458*s,0,.128*s,.194*s,.387*s,cream,lights,6)
      rod(0,.681*s,0,.25*s,.207*s,.079*s,champagne,trim,6)
      rod(0,.827*s,0,.228*s,.023*s,.249*s,rose,awning,6)
      bead(0,.962*s,0,.063*s,champagne)
      around(6,.167*s,() => box(0,.458*s,0,.034*s,.394*s,.084*s,gold,trim))
    })
  }
  box(0,4.05,3.868,5.437,8.10,2.684,ivory)
  box(0,.296,3.86,5.623,.591,2.896,blushed)
  box(0,.63,3.86,5.653,.096,2.936,champagne,trim)
  gable(0,7.436,4.129,4.447,2.927,2.434,2.594)
  roseWindow(0,10.436,4.221,.874)
  for (const s of [-1,1]) {
    windowAt(s*1.358,8.48,4.131,.629,1.531,true)
    windowAt(s*.887,5.396,5.21,.94,1.818,true)
  }
  box(0,4.961,3.887,5.685,.19,2.853,blushed)
  box(0,5.095,3.887,5.694,.073,2.9,champagne,trim)
  box(0,4.788,3.887,5.596,.083,2.86,porcelain)
  at(0,0,5.217,() => {
    arch(3.032,3.504,[
      [.63,-.134],[.618,.125,peach],[.534,.236,porcelain],
      [.389,.236,porcelain],[.311,.302,gold,trim],[.195,.321,blushed],
      [.102,.374,shade],[.041,.374,coral,awning],[0,.22,darkGold]
    ],28)
    // Fanlight and two carved door leaves.
    box(0,1.998,.354,3.075,.095,.142,champagne,trim)
    box(0,1.007,.364,.116,2.012,.113,gold,trim)
    for (let i=1; i<8; i++) {
      at(0,1.998,0,() => {
        box(0,.924,.282,.054,1.178,.075,gold,trim)
        bead(0,1.203,.345,.056,cream,lights,1.3)
      },0,pi*i/8-pi/2)
    }
    add(new T.TorusGeometry(.485,.061,8,32,pi).translate(0,1.998,.326),champagne,trim)
    add(new T.CircleGeometry(.466,32,0,pi).translate(0,1.998,.292),berry,awning)
    for (let j=-2;j<=2;j++) {
      at(0,1.998,0,() => {
        bead(0,.272,.337,.053,cream,lights,2.5)
      },0,j*pi/6)
    }
    for (const s of [-1,1]) {
      for (let i=1;i<4;i++) box(s*.384*i,1.514,.276,.054,.922,.074,peach)
      box(s*.757,.571,.354,1.51,1.142,.179,coral,awning)
      box(s*.757,1.165,.399,1.51,.109,.181,champagne,trim)
      box(s*.757,.588,.461,1.203,.814,.102,champagne,trim)
      box(s*.757,.588,.521,1.079,.701,.078,peach,awning)
      at(s*.757,.588,.581,() => box(0,0,0,.336,.336,.104,gold,trim),0,pi/4)
      for (const k of [-1,1]) bead(s*.757+k*.357,.588,.563,.061,champagne,trim,1.27)
      box(s*.161,1.538,.393,.074,.559,.147,gold,trim)
      for (const h of [1.302,1.774]) bead(s*.161,h,.448,.071,champagne)
      ring(s*.161,1.512,.517,.104,.031,gold,trim,17)
      box(s*1.896,1.055,.302,.467,2.11,.479,blushed)
      box(s*1.896,1.055,.529,.366,2.11,.17,porcelain)
      for (const h of [.2,1.919,2.099]) box(s*1.896,h,.343,.568,.121,.61,champagne,trim)
      box(s*1.896,2.008,.348,.661,.093,.621,porcelain)
      box(s*2.296,1.878,.194,.495,.182,.726,ivory)
      lantern(s*2.32,1.966,.413,1.16)
    }
    for (let j=1;j<=13;j++) {
      const a = pi*j/14
      bead(1.96*cos(a),2.01+1.96*sin(a),.246,.069,cream,lights)
    }
    roseWindow(0,4.358,.421,.491)
  })

  // Lookout terrace: a projecting half-circle with an open balustrade.
  const deck = 8.245, centre = 4.065, radius = 2.414
  at(0,deck,centre,() => {
    const section = (points,c,m) => profile(points,c,m,48,-pi/2,pi)
    section([[1.641,-.977,.63],[1.798,-.797,.75],[1.939,-.521,.839],[2.327,-.312],
      [radius,-.187],[radius,-.039],[2.358,0],[0,0]],ivory,facade)
    section([[2.342,-.318],[2.416,-.241],[2.427,-.177],[2.399,-.15]],gold,trim)
    section([[2.374,-.043],[2.421,-.015],[2.415,.09],[2.339,.132],[2.181,.133],[2.158,.039],[2.18,-.057]],blushed,facade)
    section([[2.182,.739],[2.383,.739],[2.391,.79],[2.383,.849],[2.346,.873],
      [2.184,.871],[2.161,.799],[2.182,.739]],porcelain,facade)
    section([[2.194,.865],[2.353,.867],[2.345,.906],[2.237,.907],[2.194,.865]],champagne,trim)
    for (let j=0; j<=22; j++) {
      const a = pi*(j/22-.5)
      at(2.277*sin(a),0,2.277*cos(a),() => {
        if (j===5 || j===17) {
          box(0,.518,0,.232,.986,.234,blushed)
          box(0,.95,0,.279,.077,.284,champagne,trim)
          lantern(0,.984,0,.728)
        } else {
          profile([[.074,.119],[.089,.196],[.041,.336],[.073,.543],[.068,.606],
            [.045,.664],[.073,.718],[.075,.752]],porcelain,facade,9)
          rod(0,.643,0,.068,.068,.041,gold,trim,9)
        }
        if (j%2) {
          at(0,-.111,.145,() => box(0,0,0,.111,.111,.031,gold,trim),0,pi*.25)
        }
      },a)
    }
  })

  // Climbing roses on the gatehouse and under the gallery.
  function blossom(x,y,z,r,c,angle) {
    at(x,y,z,() => {
      for (let j=0;j<6;j++) {
        const petal = new T.SphereGeometry(r,7,4).scale(.489,.556,.242)
        petal.rotateX(-.55).translate(0,r*.482,r*.135).rotateZ(j*turn/6)
        const tint = Array.from({length:petal.attributes.position.count}, (_,i) =>
          .7+.47*Math.hypot(petal.attributes.position.getX(i),petal.attributes.position.getY(i))/r)
        add(petal,c,facade,tint)
      }
      bead(0,0,r*.341,r*.302,champagne)
    },.267*sin(angle),angle)
  }
  function roses(curve,n,scale) {
    const path = new T.CatmullRomCurve3(curve.map(v=>new T.Vector3(...v)))
    add(new T.TubeGeometry(path,n,.026*scale,5,false),0x839559)
    for (let j=1;j<n;j++) {
      const pos = path.getPointAt(j/n), tangent = path.getTangentAt(j/n)
      const a = Math.atan2(tangent.y,tangent.x), side = j%2?1:-1
      const len = (.128+.04*cos(j*2.13))*scale
      const leaf = new T.SphereGeometry(1,5,3).scale(len,len*.491,len*.182)
      leaf.translate(len*.85,0,0).rotateX(.19*j).rotateZ(a+side*1.108)
      add(leaf.translate(pos.x,pos.y,pos.z),j%3?0x9dba74:0x6f985c)
      if (j%3===1) blossom(pos.x,pos.y,pos.z+.076*scale,len*1.158,
        [porcelain,rose,0xff739f,0xffcdc4][j%4],.547*j)
    }
  }
  for (const s of [-1,1]) {
    roses([[2.48*s,.03,5.487],[2.361*s,.876,5.484],[2.53*s,1.729,5.456],
      [2.43*s,2.634,5.441],[2.062*s,3.119,5.419],[1.77*s,3.559,5.359],
      [1.211*s,3.78,5.446],[.629*s,4.253,5.324]],31,1.13)
    roses([[2.566*s,4.88,5.413],[2.172*s,4.583,5.452],[1.67*s,4.45,5.457],
      [1.271*s,4.66,5.418],[.607*s,4.824,5.413]],14,.854)
    roses([[2.317*s,7.956,4.429],[2.251*s,7.852,4.836],[2.001*s,7.918,5.338],
      [1.436*s,8.076,6.048],[.637*s,7.989,6.293],[.011*s,8.056,6.498]],23,.89)
  }
  for (const [material,b] of batches) {
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(b.v,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3))
    g.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
    if (b.uv.length) g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
    g.setIndex(b.i)
    const mesh = new T.Mesh(g,material)
    mesh.castShadow = mesh.receiveShadow = material !== lights && material !== glass
    castle.add(mesh)
  }
  batches.clear()
  const camera = new T.Object3D(), target = new T.Object3D()
  camera.position.set(0,deck+1.63,5.652)
  target.position.set(-4.72,deck-5.51,25.25)
  castle.add(camera,target)

  function update(t,dt,active,action,night = 0) {
    glass.emissiveIntensity = .36 + .5*night + (active && action ? .95 : 0)
    for (const {g,size,v,phase} of flags) {
      const pos = g.attributes.position
      for (let i=0;i<pos.count;i++) {
        const u = Math.floor(i/5)/14
        const a = 7*u - 3.15*t + phase
        pos.setY(i,v[3*i+1] + size*u*(.138*sin(a)+.05*sin(2.1*a)-.067))
        pos.setZ(i,size*u*(.206*cos(a)+.13*sin(2.1*u-t*1.8)))
      }
      pos.needsUpdate = true
      g.computeVertexNormals()
    }
  }
  update(0,0,false,false)
  return {camera,target,update}
}
