import { useEffect, useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { boards, maps, type Point } from '../shared/world.ts'
import { directions, type Game } from '../shared/game.ts'
import { rendererFor } from './renderer.ts'
import { figure, studio } from './models.ts'
import { island } from './islands.ts'
import { traffic } from './traffic.ts'
import { illumination, pointer, currency, jetpack, impact, guide, wormhole } from './effects.ts'
import { building as residence } from './buildings.ts'
import { cells, paint, routeColors, side } from './road.ts'
import { sound } from './audio.ts'
import { cardProps } from './tools.ts'

function scene(
  host: HTMLDivElement,
  initial: Game,
  me: number,
  fast: boolean,
  onTile: (i: number, house: boolean) => void,
) {
  const renderer = rendererFor()
  const cpu = !(renderer instanceof T.WebGLRenderer)
  function density(w: number, h: number) {
    const pixels = cpu ? (fast ? 420000 : 1180000) : fast ? 820000 : 2800000
    return Math.min(fast ? 1.1 : 1.8, window.devicePixelRatio, Math.sqrt(pixels / (w * h)))
  }
  renderer.setPixelRatio(density(host.clientWidth, host.clientHeight))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = fast ? T.BasicShadowMap : T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const canvas = renderer.domElement
  host.appendChild(canvas)
  const world = new T.Scene()
  const camera = new T.OrthographicCamera(-7, 7, 5, -5, 0.1, 90)
  const id = initial.map,
    tiles = boards[id]
  const s = studio(fast)
  const night = id === 5 || id === 7
  const sun = new T.DirectionalLight(night ? '#ffd3fa' : '#fff3df', night ? 1.75 : 2.38)
  sun.position.set(-6, 11, 5)
  sun.castShadow = true
  const shadowSize = fast ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  Object.assign(sun.shadow.camera, { top: 10, bottom: -10, left: -11, right: 11, near: 0.1, far: 32 })
  sun.shadow.normalBias = 0.023
  sun.shadow.bias = -0.00029
  const rim = new T.DirectionalLight('#b6edff', 0.72)
  rim.position.set(3, 4, -6)
  const { ground, landmark, decor, center, lamps } = island(s, id, fast)
  const halos = illumination(world, lamps)
  const solid = landmark.material
  const faded = solid.clone()
  faded.transparent = true
  faded.opacity = 0.28
  faded.depthWrite = false
  world.add(
    new T.HemisphereLight('#fffaff', night ? '#c5a4fb' : '#ffdcc7', 1.68),
    sun,
    rim,
    ground,
    decor,
    landmark,
  )
  const floor = new T.Mesh(
    new T.PlaneGeometry(94, 94),
    new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        tint: { value: new T.Color(maps[id].sea) },
        night: { value: night ? 1 : 0 },
        desert: { value: id === 4 ? 1 : 0 },
        oasisCenter: { value: new T.Vector2(2.66, 0.01) },
      },
      vertexShader: `
      varying vec2 v;
      void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: `
      varying vec2 v;
      uniform vec3 tint;
      uniform float time;
      uniform float night;
      uniform float desert;
      uniform vec2 oasisCenter;
      void main(){
        vec2 p=v;
        float u=length(v);
        float a=sin(2.3*p.x+sin(4.*p.y+time)+time*.8)+sin(3.7*p.y+time*.45+cos(p.x))+sin(p.x*3.-p.y*3.4);
        float foam=smoothstep(2.3,2.99,a);
        float b=sin(10.*p.y+sin(p.x*4.+time)+time)*sin(3.6*p.x+cos(p.y)*2.);
        float sun=smoothstep(.94,1.,b)*smoothstep(.0,.95,sin(p.y*1.8+time));
        float shore=1.-smoothstep(4.2,8.4,u+sin(p.y)*.2+a*.082);
        float ripple=sin(5.*u+a*.74-time*1.8);
        vec3 rgb=tint*(.66+a*.048+shore*.48)+vec3(.052,.162,.112)*shore*(1.-night*.62);
        rgb+=vec3(.62,.93,1.)*(foam*.17+sun*.74+smoothstep(.7,1.,ripple)*.067*shore)*(1.-night*.89);
        rgb+=night*vec3(.084,.012,.14)*smoothstep(0.,3.,a);
        if(desert>.5){
          float ridge=p.y*2.88+p.x*.63+1.56*sin(p.x*.87+p.y*.37);
          float drift=sin(ridge*5.-time*.46+sin(p.x*1.66+p.y));
          float slope=sin(ridge)-.29*sin(ridge*2.+.46);
          vec3 dune=tint*(.98+.12*slope+.026*drift);
          dune+=vec3(.021,.058,.068)*smoothstep(.71,1.17,slope);
          float oasis=1.-smoothstep(2.54,2.98,length(v-oasisCenter)+.074*a);
          rgb=mix(dune,vec3(.019,.706,.829)*(.84+a*.072+sun*.41),oasis);
        }
        gl_FragColor=vec4(rgb,1.);
        #include <colorspace_fragment>
      }
    `,
    }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.6
  world.add(floor)
  // 圆形站牌嵌在连续的路面上，路口留出空隙，归属色只落在对应的站牌上。
  const tileGeo = new T.CylinderGeometry(0.441, 0.461, 0.203, 36)
  const Paint = fast ? T.MeshLambertMaterial : T.MeshStandardMaterial
  const road = new T.InstancedMesh(tileGeo, new Paint({ color: night ? '#aca6da' : '#e6c792' }), tiles.length)
  road.castShadow = road.receiveShadow = true
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = cells * side
  const pen = sheet.getContext('2d')!
  const texture = new T.CanvasTexture(sheet)
  texture.colorSpace = T.SRGBColorSpace
  texture.userData.width = cells * 0.872
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const disc = new T.RingGeometry(0, 0.436, 36)
  disc.rotateX(-Math.PI / 2)
  const atlasMat = new Paint({ map: texture, emissiveMap: texture, emissive: '#54545a' })
  const properties: (T.Mesh | null)[] = [],
    traps: (T.Mesh | null)[] = []
  const houses: Record<string, T.Mesh> = {}
  const marks: Record<string, T.Mesh> = {}
  const faces = tiles.map(({ x, z }, i) => {
    road.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0.009, z))
    const face = disc.clone()
    const uv = face.getAttribute('uv')
    for (let j = 0; j < uv.count; j++)
      uv.setXY(j, ((i % cells) + uv.getX(j)) / cells, 1 - (Math.floor(i / cells) + 1 - uv.getY(j)) / cells)
    return face.translate(x, 0.113, z)
  })
  const signs = new T.Mesh(mergeGeometries(faces), atlasMat)
  signs.receiveShadow = true
  disc.dispose()
  world.add(road, signs)
  if (cpu) for (const obj of [ground, decor, landmark, road, signs]) obj.userData.fixed = true
  const team = initial.players.map((p, i) => figure(s, p.hero, i))
  for (const pawn of team) world.add(pawn.group)
  const arrow = pointer(world)
  const route = guide(s, world, tiles)
  const coins = currency(s, world)
  const { pack, fire } = jetpack(s, world)
  const shock = impact(s, world)
  const props = cardProps(s, world, tiles, shock)
  const warp = tiles.some((t) => t.kind === 'portal') ? wormhole(world, tiles) : null
  let exchange: Point[] = []
  const people = team.map((p) => p.group)
  const shields = team.map(({ group }) => {
    const rim = new T.Mesh(
      new T.RingGeometry(0.391, 0.423, 26),
      new T.MeshBasicMaterial({ color: '#49efff', transparent: true, depthWrite: false }),
    )
    group.add(rim)
    rim.rotation.x = -Math.PI / 2
    return rim
  })
  const shade = new T.Mesh(
    new T.RingGeometry(0, 0.417, 32),
    new T.MeshBasicMaterial({ color: '#412754', opacity: 0.24, transparent: true, depthWrite: false }),
  )
  shade.rotation.x = -Math.PI / 2
  world.add(shade)
  const marker = new T.Mesh(
    new T.RingGeometry(0.465, 0.512, 40),
    new T.MeshBasicMaterial({ color: '#fff933', side: T.DoubleSide }),
  )
  marker.rotation.x = -Math.PI / 2
  world.add(marker)
  // 指向道路或房子时，成对勾出门牌和它所连接的地块。
  const border = new T.RingGeometry(0.616, 0.716, 4, 1, Math.PI / 4)
  border.rotateX(-Math.PI / 2)
  const glow = new T.MeshBasicMaterial({ color: '#ffd522', transparent: true, depthWrite: false })
  const parcel = new T.Mesh(border, glow)
  const entrance = new T.Mesh(new T.RingGeometry(0.423, 0.493, 36), glow)
  entrance.rotation.x = -Math.PI / 2
  let hover = -1
  world.add(parcel, entrance)
  const effects = new T.InstancedMesh(new T.OctahedronGeometry(0.058), new T.MeshBasicMaterial(), 72)
  world.add(effects)
  const burst = new T.InstancedMesh(
    new T.OctahedronGeometry(0.083),
    new T.MeshBasicMaterial({ color: '#ffde37' }),
    20,
  )
  burst.visible = false
  world.add(burst)
  // 选路时在棋盘上逐格亮起路线，气泡字母对应底部的两个选项。
  const pins = routeColors.map((color, i) => {
    const glyph = document.createElement('canvas')
    glyph.width = glyph.height = 128
    const c = glyph.getContext('2d')!
    c.fillStyle = color
    c.strokeStyle = '#fff'
    c.lineWidth = 9
    c.beginPath()
    c.arc(64, 58, 49, 0, 2 * Math.PI)
    c.fill()
    c.stroke()
    c.font = '900 69px sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.fillText(i ? 'B' : 'A', 64, 82)
    c.beginPath()
    c.moveTo(48, 103)
    c.lineTo(64, 126)
    c.lineTo(80, 103)
    c.fill()
    const tex = new T.CanvasTexture(glyph)
    tex.colorSpace = T.SRGBColorSpace
    return tex
  })
  const lights = routeColors.map((color, i) => {
    const group = new T.Group()
    world.add(group)
    const ring = new T.RingGeometry(0.382, 0.464, 36)
    const border = new T.MeshBasicMaterial({ color })
    for (let k = 0; k < 12; k++) {
      const mark = new T.Group()
      const line = new T.Mesh(ring, border)
      line.rotation.x = -Math.PI / 2
      mark.add(line)
      group.add(mark)
    }
    const tag = new T.Sprite(new T.SpriteMaterial({ map: pins[i], depthTest: false, depthWrite: false }))
    tag.scale.setScalar(0.787)
    tag.renderOrder = 5
    group.add(tag)
    return group
  })
  let framePoints: Point[] = [],
    routeZoom = 0,
    plotFocus = false,
    toolShot = false
  let location = -1
  function highlight(g: Game) {
    for (const group of lights) group.visible = false
    if (location >= 0) {
      const tile = tiles[location]
      framePoints = [tile, tile.plot!]
      plotFocus = true
      toolShot = false
      turnToHouse()
      return
    }
    const pos = g.players[g.turn].pos
    const here = tiles[pos]
    const tool = g.events.find((e) => e.seq === g.seq && e.played)?.played
    if (tool && (tool.key === 'build' || tool.key === 'break')) {
      const tile = tiles[tool.target]
      framePoints = [here, tile, tile.plot!]
      toolShot = true
      plotFocus = false
      yaw = 0
    }
    if (
      here.plot &&
      (g.phase === 'land' || (g.phase === 'next' && ['buy', 'home'].includes(g.events[0].kind)))
    ) {
      framePoints = [here, here.plot]
      plotFocus = true
      toolShot = false
      turnToHouse()
    }
    if (g.phase !== 'fork') return
    plotFocus = toolShot = false
    yaw = 0
    const options = directions(g)
    framePoints = [here, ...options.flatMap((o) => o.path.map((i) => tiles[i]))]
    for (const { path, index } of options) {
      const group = lights[index]
      group.visible = true
      for (let i = 0; i < 12; i++) {
        const mark = group.children[i]
        mark.visible = i < path.length
        if (!mark.visible) continue
        const t = tiles[path[i]]
        mark.position.set(t.x, 0.145, t.z)
      }
      // 两条路在本次移动内重合时，将标记放到各自最后一个独立格。
      const unique = path.filter((i) => !options[1 - index].path.includes(i))
      const stop = tiles[unique.at(-1)!]
      const pin = group.children[12]
      pin.userData.tile = path[0]
      pin.position.set(stop.x, 0.789, stop.z)
    }
  }
  let building = -1
  const pt = new T.Object3D()
  for (let i = 0; i < 72; i++)
    effects.setColorAt(i, new T.Color(id === 1 ? '#ffbddf' : id === 6 ? '#fff371' : '#ffffff'))
  let game = initial,
    last: Game | undefined,
    at = 0,
    speed = 1,
    hop = -1
  let follow = false,
    choose = false,
    talking = -1,
    routeScale = 1
  function update(
    g: Game,
    rate: number,
    track: boolean,
    speaker: number,
    frameArea: boolean,
    marked: number[],
    spot: number,
  ) {
    route.set(marked)
    if (location !== spot || (spot < 0 && g.seq !== last?.seq)) {
      routeScale = 1
      location = spot
      highlight(g)
    }
    if (g.seq !== last?.seq) {
      at = performance.now()
      hop = -1
      hover = -1
      canvas.title = ''
      canvas.style.cursor = ''
      if (building >= 0) properties[building]!.scale.y = 1
      building = -1
      coins.start(g, last)
      shock.clear()
      props.clear()
      exchange = []
      if (last && !reduced) {
        props.start(g)
        const end = last.path.at(-1)
        warp?.start(last.phase === 'move' ? end : undefined, g.players[g.turn].pos)
        if (last.phase === 'move' && end !== undefined && last.traps[end] && !g.traps[end]) {
          const { x, z } = tiles[end]
          shock.trigger(x, z, last.traps[end] === 'mine')
          sound('trap')
        }
        if (
          last.phase === 'roll' &&
          g.phase === 'roll' &&
          g.players[g.turn].pos !== last.players[g.turn].pos
        ) {
          exchange = last.players.map((p) => tiles[p.pos])
        }
      }
      if (g.phase === 'move' || last?.phase === 'move') {
        people[g.turn].traverse((obj) => {
          if (obj instanceof T.Mesh && obj !== shields[g.turn]) obj.castShadow = g.phase !== 'move'
        })
      }
    }
    speed = rate
    follow = track
    choose = frameArea
    talking = speaker
    game = g
    let dirty = !last
    const changed =
      !last || g.lots.some((l, i) => l.owner !== last!.lots[i].owner || l.level !== last!.lots[i].level)
    tiles.forEach((tile, i) => {
      const l = g.lots[i],
        trap = g.traps[i]
      if (changed) paint(pen, g, i, me, orientation)
      if (!last || l.owner !== last.lots[i].owner || l.level !== last.lots[i].level) {
        dirty = true
        if (properties[i]) world.remove(properties[i]!)
        properties[i] = null
        if (tile.plot) {
          if (last && l.level > last.lots[i].level) building = i
          const style = (i + tile.zone) % 4
          const key = style + '-' + l.level + '-' + l.owner
          const model = (houses[key] ??= residence(s, id, style, l.level, l.owner))
          const m = model.clone()
          const { x, z } = tile.plot
          m.position.set(x, 0.028, z)
          m.rotation.y = Math.atan2(tile.x - x, tile.z - z)
          if (!l.level) m.scale.setScalar(0.785)
          m.userData.tile = i
          m.userData.fixed = cpu
          properties[i] = m
          world.add(m)
        }
      }
      if (trap !== last?.traps[i]) {
        dirty = true
        if (traps[i]) world.remove(traps[i]!)
        traps[i] = null
        if (trap) {
          if (!marks[trap]) {
            if (trap === 'mine') {
              s.ball('#282339', 0, 0.24, 0, 0.226)
              s.rod('#bb6523', 0, 0.445, 0, 0.078, 0.55, 0, 0.038)
              s.ball('#ff4a12', 0.08, 0.56, 0, 0.077)
            } else {
              for (const k of [-1, 1]) s.box('#ff6121', k * 0.223, 0.178, 0, 0.109, 0.336, 0.112)
              s.box('#fff9ee', 0, 0.272, 0, 0.736, 0.137, 0.103)
              for (let j = -1; j <= 1; j++)
                s.box('#ff4a12', j * 0.207, 0.277, 0.005, 0.091, 0.143, 0.111, 0, 0, -0.42)
            }
            marks[trap] = s.mesh()
          }
          const m = marks[trap].clone()
          m.position.set(tile.x, 0.12, tile.z + 0.226)
          world.add(m)
          m.userData.fixed = cpu
          traps[i] = m
        }
      }
    })
    if (dirty) texture.needsUpdate = true
    if (dirty || g.phase === 'move' || last?.phase === 'move') renderer.shadowMap.needsUpdate = true
    last = g
  }
  const homeAngle = () => (host.clientWidth < host.clientHeight ? -Math.PI / 2 + 0.069 : 0.17)
  let orbit = homeAngle(),
    angle = orbit,
    yaw = 0,
    orientation = (Math.round(angle / (Math.PI / 2)) * Math.PI) / 2
  function turnToHouse() {
    if (!plotFocus) return
    // 路沿和房门在画面中错开，角色不会挡住房子。
    const [p, home] = framePoints
    const front = Math.atan2(p.x - home.x, p.z - home.z)
    const axis = orbit - front
    if (location >= 0) {
      // 从较近的一侧转向正门，让入口、橱窗和旗帜都能看清。
      const side = Math.atan2(Math.sin(axis), Math.cos(axis))
      yaw = (side < 0 ? -0.883 : 0.883) - side
      return
    }
    const small = Math.atan2(Math.sin(2 * axis), Math.cos(2 * axis)) * 0.5
    yaw = (small < 0 ? -1 : 1) * Math.max(0, 1.022 - Math.abs(small))
  }
  let zoom = 1,
    tilt = 0.88,
    w = 1,
    h = 1,
    panX = 0,
    panY = 0,
    blend = 0
  let centerX = 0,
    centerY = 0,
    whole = 0,
    close = 0,
    safeW = 0,
    safeH = 0
  const focus = new T.Vector3()
  const bounds = tiles.reduce(
    (v, t) => [Math.max(v[0], Math.abs(t.x)), Math.max(v[1], Math.abs(t.z))],
    [0, 0],
  )
  const travel = traffic(s, id, world, center, bounds[0], bounds[1])
  function frame(distance = 0) {
    angle = orbit + yaw * routeZoom
    const turn = (Math.round(angle / (Math.PI / 2)) * Math.PI) / 2
    if (orientation !== turn) {
      orientation = turn
      tiles.forEach((_, i) => paint(pen, game, i, me, orientation))
      texture.needsUpdate = true
    }
    const factor = blend / (1 + distance * 0.18)
    tilt = T.MathUtils.lerp(w < h ? 1.042 : 0.926, w < h ? 0.75 : 0.654, factor)
    let unit = T.MathUtils.lerp(whole, close, factor) / zoom
    let fx = focus.x * blend,
      fz = focus.z * blend
    if (routeZoom) {
      // 选择路线和买房时，棋子、候选路线和门口都要留在安全区内。
      const si = Math.sin(angle),
        co = Math.cos(angle)
      const across = framePoints.map((p) => p.x * co - p.z * si)
      const depth = framePoints.map((p) => p.x * si + p.z * co)
      const left = Math.min(...across),
        right = Math.max(...across)
      const far = Math.min(...depth),
        near = Math.max(...depth)
      const cx = (left + right) / 2,
        cz = (far + near) / 2
      const size = Math.max(
        close * (location >= 0 ? 0.647 : plotFocus ? 0.873 : 1.12),
        (right - left + 1.92) / safeW,
        ((near - far) * 0.8 + (toolShot ? 4.142 : 2.725)) / safeH,
      )
      unit = T.MathUtils.lerp(unit, size / routeScale, routeZoom)
      fx = T.MathUtils.lerp(fx, cx * co + cz * si, routeZoom)
      fz = T.MathUtils.lerp(fz, -cx * si + cz * co, routeZoom)
      tilt = T.MathUtils.lerp(tilt, location >= 0 ? 0.7 : plotFocus ? 0.871 : 0.912, routeZoom)
    }
    const x = (centerX + panX * (1 - routeZoom)) * unit
    const y = (centerY + panY * (1 - routeZoom)) * unit
    Object.assign(camera, { left: -x, right: w * unit - x, top: y, bottom: y - h * unit })
    camera.position.set(fx + 20 * Math.sin(angle), 20 * Math.tan(tilt), fz + 20 * Math.cos(angle))
    camera.lookAt(fx, T.MathUtils.lerp(0.28 + 0.23 * factor, toolShot ? 1.076 : 0.482, routeZoom), fz)
    camera.updateProjectionMatrix()
  }
  function resize() {
    const portrait = host.clientWidth < host.clientHeight
    if (portrait !== w < h) {
      orbit = homeAngle()
      turnToHouse()
    }
    w = host.clientWidth
    h = host.clientHeight
    const mobile = w < h
    const co = Math.abs(Math.cos(orbit)),
      si = Math.abs(Math.sin(orbit))
    const spanX = 2 * (bounds[0] * co + bounds[1] * si) + (mobile ? 3.16 : 2.89)
    const spanY =
      (2 * (bounds[1] * co + bounds[0] * si) + (mobile ? 2.67 : 1.38)) * Math.sin(mobile ? 1.042 : 0.926) +
      (mobile ? 0.67 : 0.54)
    const target = host.querySelector('.safe')!.getBoundingClientRect()
    const rect = host.getBoundingClientRect()
    centerX = target.left + target.width / 2 - rect.left
    centerY = target.top + target.height / 2 - rect.top
    safeW = target.width
    safeH = target.height
    whole = Math.max(spanX / safeW, spanY / safeH)
    close = Math.max((mobile ? 4.7 : 6.4) / target.width, 3.62 / target.height)
    frame()
    if (renderer.getPixelRatio() !== density(w, h)) renderer.setPixelRatio(density(w, h))
    if (
      canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  const pointers = new Map<number, { x: number; y: number }>()
  let distance = 0,
    moved = 0
  function down(e: PointerEvent) {
    hover = -1
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 1) moved = 0
    else {
      moved = 20
      distance = 0
    }
  }
  function adjust(f: number, x: number, y: number) {
    if (choose) {
      routeScale = T.MathUtils.clamp(routeScale * f, 0.62, 1.68)
      return
    }
    const prev = zoom
    zoom = T.MathUtils.clamp(zoom * f, 0.68, 2.4)
    if (zoom <= 1 || follow) panX = panY = 0
    else {
      panX = ((panX - x + w / 2) * zoom) / prev + x - w / 2
      panY = ((panY - y + h / 2) * zoom) / prev + y - h / 2
    }
    resize()
  }
  function drag(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse') {
        const hit = pick(e)
        hover = hit?.index ?? -1
        canvas.style.cursor = hit ? 'pointer' : ''
        canvas.title = hit ? tiles[hover].name : ''
      }
      return
    }
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y
    moved += Math.abs(dx) + Math.abs(dy)
    prev.x = e.clientX
    prev.y = e.clientY
    if (pointers.size === 2) {
      const [a, b] = pointers.values(),
        d = Math.hypot(a.x - b.x, a.y - b.y)
      if (distance) adjust(d / distance, (a.x + b.x) / 2, (a.y + b.y) / 2)
      distance = d
    } else if (moved > 5) {
      if (zoom > 1.01 && !follow && !choose) {
        panX = T.MathUtils.clamp(panX + dx, -w * zoom * 0.43, w * zoom * 0.43)
        panY = T.MathUtils.clamp(panY + dy, -h * zoom * 0.43, h * zoom * 0.43)
      } else orbit -= dx * 0.006
      resize()
    }
  }
  function pick(e: PointerEvent) {
    const box = canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - box.left) * 2) / w - 1, 1 - ((e.clientY - box.top) * 2) / h),
      camera,
    )
    if (game.phase === 'fork' && location < 0) {
      const pin = ray.intersectObjects(
        lights.map((g) => g.children[12]),
        false,
      )[0]
      if (pin) return { index: pin.object.userData.tile as number, house: false }
    }
    const hit = ray.intersectObjects([road, ...properties.filter((p): p is T.Mesh => !!p)], false)[0]
    if (hit)
      return {
        index: hit.object === road ? hit.instanceId! : (hit.object.userData.tile as number),
        house: hit.object !== road,
      }
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (moved > 5 || e.type !== 'pointerup') return
    const hit = pick(e)
    if (hit) onTile(hit.index, hit.house)
  }
  canvas.addEventListener('pointerleave', () => {
    hover = -1
  })
  function wheel(e: WheelEvent) {
    e.preventDefault()
    adjust(Math.exp(-e.deltaY * 0.001), e.offsetX, e.offsetY)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', drag)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let prior = 0
  renderer.setAnimationLoop((now: number) => {
    if (document.hidden || now - prior < (game.phase === 'move' ? 14 : 31)) return
    if (prior && document.querySelector('dialog[open]') && now - prior < 600) return
    const dt = Math.min(0.1, (now - prior) / 1000)
    prior = now
    const t = now * 0.001,
      elapsed = (now - at) * speed
    const shopping = game.phase === 'land'
    const selected = location >= 0 ? location : shopping ? game.players[game.turn].pos : hover
    const targetTile = tiles[selected]
    parcel.visible = !!targetTile?.plot
    entrance.visible = !!targetTile
    if (targetTile) {
      glow.color.set(shopping || location >= 0 ? '#ffe419' : '#83fffa')
      glow.opacity = reduced ? 0.92 : 0.855 + 0.145 * Math.sin(t * 6.7)
      entrance.position.set(targetTile.x, 0.152, targetTile.z)
      if (targetTile.plot) parcel.position.set(targetTile.plot.x, 0.074, targetTile.plot.z)
    }
    floor.material.uniforms.time.value = t * 0.54
    travel(reduced ? 2 : t)
    for (const group of lights)
      if (group.visible)
        group.children.forEach((o, i) => {
          if (i === 12) return
          o.position.y = 0.145 + (reduced ? 0 : 0.024 * (1 + Math.sin(t * 5.2 - i * 1.18)))
        })
    if (building !== -1) {
      const m = properties[building]!,
        a = reduced ? 1 : Math.min(1, elapsed / 542)
      m.scale.y = 1 + (a - 1) ** 2 * (2.72 * a - 1)
      burst.visible = a < 1
      for (let i = 0; i < 20; i++) {
        const r = 0.261 + a * 0.815
        pt.position.set(
          m.position.x + Math.cos(i * 2.4) * r,
          0.24 + (1.344 + (i % 5) * 0.326) * a - 1.189 * a * a,
          m.position.z + Math.sin(i * 2.4) * r,
        )
        pt.scale.setScalar(Math.sin(Math.PI * a))
        pt.rotation.set(a * 8, i, 0)
        pt.updateMatrix()
        burst.setMatrixAt(i, pt.matrix)
      }
      burst.instanceMatrix.needsUpdate = true
      if (a === 1) {
        building = -1
        renderer.shadowMap.needsUpdate = true
      }
    } else burst.visible = false
    route.render(t, angle, reduced, game.phase === 'fork')
    const kick = shock.render(elapsed)
    const vortex = warp?.render(elapsed)
    team.forEach(({ group, head, body, eyes, arms, mouth }, i) => {
      const p = game.players[i],
        active = i === game.turn
      group.visible = !p.out
      shields[i].visible = p.shields > 0
      shields[i].position.y = 0.114 + 0.027 * Math.sin(t * 4 + i)
      shields[i].material.opacity = 0.794 + 0.162 * Math.sin(t * 4 + i)
      const delay = game.dice.length ? 570 : 0
      const moving = active && game.phase === 'move' && game.path.length > 0 && elapsed > delay
      let { x, z } = tiles[p.pos]
      let y = 0.151
      const crowd = game.players.filter((v) => v.pos === p.pos && !v.out)
      const j = crowd.indexOf(p)
      let scale = active ? 1.08 - (plotFocus ? 0.204 * routeZoom : 0) : 0.9
      if (crowd.length > 1 && !moving) {
        // 同格时沿画面横向站开，旋转棋盘仍能看清每位角色。
        const side = (j - (crowd.length - 1) / 2) * (crowd.length === 4 ? 0.405 : 0.49)
        const front = 0.23 - Math.abs(side) * 0.45
        // 起点的两条路都在北侧和东侧，同格的棋子向外站，露出相邻的格子。
        if (p.pos === 0) {
          x -= 0.23
          z += 0.23
        }
        x += Math.cos(angle) * side + Math.sin(angle) * front
        z += -Math.sin(angle) * side + Math.cos(angle) * front
        scale *= [1, 0.85, 0.8, 0.72, 0.63][crowd.length]
      }
      const phase = Math.max(0, (elapsed - delay) / 165)
      const flying = active && game.flight && !reduced && (moving || game.phase === 'fork')
      if (moving) {
        const path = [p.pos, ...game.path],
          n = Math.min(Math.floor(phase), path.length - 2)
        const a = tiles[path[n]],
          b = tiles[path[n + 1]],
          frac = Math.min(1, phase - n)
        if (n !== hop && !flying) {
          hop = n
          sound('hop')
        }
        x = a.x + (b.x - a.x) * frac
        z = a.z + (b.z - a.z) * frac
        y += Math.sin(frac * Math.PI) * (flying ? 0.061 : 0.435)
      }
      if (active && vortex) {
        if (vortex.start) {
          x = vortex.start.x
          z = vortex.start.z
        }
        y += vortex.lift
        scale *= vortex.scale
      }
      if (active && kick) y += kick * 0.526
      if (exchange[i] && exchange[i] !== tiles[p.pos] && elapsed < 612) {
        const u = elapsed / 612,
          mix = u * u * (3 - 2 * u),
          rise = Math.sin(u * Math.PI)
        x = T.MathUtils.lerp(exchange[i].x, x, mix)
        z = T.MathUtils.lerp(exchange[i].z, z, mix)
        y += rise * (active ? 1.601 : 0.532)
      }
      if (flying) {
        const lift = game.dice.length ? Math.min(1, phase * 1.645) : 1
        const drop = game.remaining > game.path.length ? 1 : Math.min(1, (game.path.length - phase) * 1.7)
        y += 0.486 * (game.phase === 'fork' ? 1 : Math.max(0, Math.min(lift, drop)))
      }
      const idle = reduced ? 0 : Math.sin(t * 3.5 + i)
      const speak = talking === p.hero && !reduced
      const win =
        active &&
        !reduced &&
        (game.phase === 'over' ||
          (game.phase === 'next' && ['buy', 'coin', 'home'].includes(game.events[0].kind)))
      const step = moving && !reduced ? Math.sin(phase * Math.PI) : 0
      const cheer = win ? Math.max(0, Math.sin(elapsed * 0.011)) * Math.max(0, 1 - elapsed / 1700) : 0
      y += cheer * 0.27
      group.scale.set(scale, scale * (1 + idle * 0.025), scale)
      group.position.set(x, y, z)
      group.rotation.y =
        angle +
        (reduced ? 0 : 0.155 * Math.sin(t * 1.87 + i) + step * 0.19) +
        (active ? kick * 2.67 + (vortex?.angle ?? 0) : 0)
      head.rotation.x = -tilt * 0.5 + idle * 0.041 + cheer * 0.08
      head.rotation.z = idle * 0.052 + step * 0.085
      head.position.y = 0.728 + 0.009 * idle + 0.014 * cheer
      body.rotation.z = idle * 0.037 + step * 0.12
      eyes.scale.y = reduced ? 1 : T.MathUtils.clamp(Math.abs(((t + i * 0.817) % 3.9) - 1) * 11, 0.08, 1)
      mouth.scale.y = speak ? 0.66 + Math.sin(t * 30) * 0.47 : 0.78 + 0.04 * idle
      arms.forEach((arm, j) => {
        const k = j ? 1 : -1
        arm.rotation.x = -k * step * 1.13
        arm.rotation.z =
          k *
          (0.42 + idle * 0.11 + (win ? 1.89 + cheer * 0.35 : speak && j ? 1.6 + 0.32 * Math.sin(t * 12) : 0))
      })
      if (active) {
        pack.visible = flying
        if (flying) {
          pack.position.copy(group.position)
          pack.scale.copy(group.scale)
          pack.rotation.copy(group.rotation)
          fire.scale.y = 0.94 + 0.27 * Math.sin(38 * t)
        }
        arrow.icon.position.set(x, y + 1.591 * scale + idle * 0.069, z)
        arrow.icon.material.map = arrow.textures[i]
        marker.position.set(x, 0.135, z)
        shade.visible = game.phase === 'move'
        shade.position.set(x, 0.129, z)
        shade.scale.setScalar(scale - y * 0.192)
      }
    })
    const tracking = follow && game.phase !== 'over'
    const closeUp = Number(
      (choose && !vortex?.start) ||
        (tracking && !reduced && toolShot && game.phase === 'roll' && game.used && elapsed < 712),
    )
    if (tracking || blend || closeUp || routeZoom) {
      routeZoom = reduced ? closeUp : T.MathUtils.damp(routeZoom, closeUp, toolShot ? 15 : 10, dt)
      if (Math.abs(routeZoom - closeUp) < 0.001) routeZoom = closeUp
      if (routeZoom === 0) toolShot = false
      // 轮换玩家时拉远镜头，接近下一位玩家后再平滑推进。
      const target = team[game.turn].group.position
      if (!blend || reduced || Math.hypot(target.x - focus.x, target.z - focus.z) < 0.002) focus.copy(target)
      else focus.lerp(target, 1 - Math.exp(-dt * (game.phase === 'move' ? 10 : 6) * speed))
      blend = reduced ? Number(tracking) : T.MathUtils.damp(blend, Number(tracking), 6, dt)
      if (Math.abs(blend - Number(tracking)) < 0.001) blend = Number(tracking)
      frame(Math.hypot(target.x - focus.x, target.z - focus.z))
    }
    // 定位时以房子为中心消除遮挡，平时则跟随当前角色。
    const active = location >= 0 ? tiles[location].plot! : team[game.turn].group.position
    function blocks(x: number, z: number, height: number, width: number) {
      const dx = x - active.x,
        dz = z - active.z
      const front = dx * Math.sin(angle) + dz * Math.cos(angle)
      const side = dx * Math.cos(angle) - dz * Math.sin(angle)
      return front > 0.3 && front < (height - 0.35) / Math.tan(tilt) + width * 0.48 && Math.abs(side) < width
    }
    landmark.material = blocks(center.x, center.z, center.height, center.width) ? faded : solid
    properties.forEach((house, i) => {
      if (!house) return
      const p = house.position
      const height = 0.571 + 0.255 * game.lots[i].level
      house.material = blocks(p.x, p.z, height, 0.56) ? faded : solid
    })
    if (!reduced)
      for (let i = 0; i < 72; i++) {
        const u = (t * 0.17 + i * 0.543) % 1
        pt.position.set(
          7.5 * Math.cos(i * 57) + 0.32 * Math.sin(t + i),
          id === 1 || id === 2 ? 3 - 3 * u : -0.478 + u * 0.14,
          5.9 * Math.sin(i * 5.37),
        )
        pt.scale.setScalar(Math.sin(u * Math.PI) * (0.7 + 0.23 * Math.sin(t * 2.6 + i)))
        pt.rotation.y = t + i
        pt.updateMatrix()
        effects.setMatrixAt(i, pt.matrix)
      }
    effects.visible = !reduced
    effects.instanceMatrix.needsUpdate = true
    halos.render(reduced ? 1 : t, camera)
    if (!reduced) {
      coins.render(elapsed, game, people, angle, tilt)
      props.render(elapsed, angle, tilt, people[game.turn])
    }
    renderer.render(world, camera)
  })
  return {
    update,
    reset() {
      zoom = routeScale = 1
      orbit = homeAngle()
      turnToHouse()
      panX = panY = 0
      resize()
    },
    dispose() {
      observer.disconnect()
      renderer.setAnimationLoop(null)
      for (const obj of [...Object.values(houses), ...Object.values(marks)]) world.add(obj)
      world.traverse((n) => {
        if (n instanceof T.Mesh) {
          n.geometry.dispose()
          n.material.dispose()
          if (n instanceof T.InstancedMesh) n.dispose()
        }
      })
      for (const g of lights) (g.children[12] as T.Sprite).material.dispose()
      for (const map of pins) map.dispose()
      halos.dispose()
      arrow.dispose()
      faded.dispose()
      texture.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      if (!cpu) renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
export default function Board({
  game,
  me,
  tile,
  speed,
  reset,
  follow,
  speaker,
  fast,
  frameArea,
  marked,
  spot,
}: {
  spot: number
  marked: number[]
  game: Game
  me: number
  fast: boolean
  frameArea: boolean
  tile: (i: number, house: boolean) => void
  speed: number
  reset: number
  follow: boolean
  speaker: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const onPick = useRef(tile)
  onPick.current = tile
  const engine = useRef<ReturnType<typeof scene> | null>(null)
  // 保存离开或进入暂停页时，在棋盘移出页面前停止尺寸监听和动画。
  useLayoutEffect(() => {
    const board = scene(host.current!, game, me, fast, (i, house) => onPick.current(i, house))
    engine.current = board
    return () => board.dispose()
  }, [])
  useEffect(
    () => engine.current?.update(game, speed, follow, speaker, frameArea, marked, spot),
    [game, speed, follow, speaker, frameArea, marked, spot],
  )
  useEffect(() => engine.current?.reset(), [reset])
  return (
    <div className="board" ref={host} aria-label={maps[game.map].name + '，拖动旋转，双指或滚轮缩放'}>
      <div className="safe" />
    </div>
  )
}
