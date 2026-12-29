import { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { boards, colors, maps, type Point } from '../shared/world.ts'
import { cost, directions, priceText, rent, rentRow, type Game } from '../shared/game.ts'
import { routeLimit } from './itinerary.ts'
import { elapsedAt, playback } from './timing.ts'
import { rendererFor } from './renderer.ts'
import { figure, studio } from './models.ts'
import { island } from './islands.ts'
import { traffic } from './traffic.ts'
import { illumination, pointer, currency, jetpack, impact, guide, wormhole } from './effects.ts'
import { building as residence } from './buildings.ts'
import { columns, iconSlot, roadAtlas, routeColors } from './road.ts'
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
  const bounds = tiles.reduce(
    (v, t) => [Math.max(v[0], Math.abs(t.x)), Math.max(v[1], Math.abs(t.z))],
    [0, 0],
  )
  const extent = Math.ceil(Math.hypot(...bounds) + 3)
  const sun = new T.DirectionalLight(night ? '#ffd3fa' : '#fff3df', night ? 1.75 : 2.38)
  sun.position.set(-12, 22, 10)
  sun.castShadow = true
  const shadowSize = fast ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  Object.assign(sun.shadow.camera, { top: extent, bottom: -extent, left: -extent, right: extent, near: 0.1, far: 54 })
  sun.shadow.normalBias = 0.023
  sun.shadow.bias = -0.00029
  const rim = new T.DirectionalLight('#b6edff', 0.72)
  rim.position.set(3, 4, -6)
  const { ground, landmark, decor, center, lamps } = island(s, id, fast)
  const halos = illumination(world, lamps)
  const solid = landmark.material
  const faded = solid.clone()
  faded.transparent = true
  faded.opacity = 0.16
  faded.depthWrite = false
  const behindSign = faded.clone()
  behindSign.opacity = 0.68
  // 双层别墅开始屋檐外扩，高层的层高又会收窄。雪境另有陡坡屋顶和积雪。
  const roofHeights = [0.56, 0.83, 1.21, 1.35, 1.59].map((height) => height + (id === 2 ? 0.18 : 0))
  world.add(
    new T.HemisphereLight('#fffaff', night ? '#c5a4fb' : '#ffdcc7', 1.68),
    sun,
    rim,
    ground,
    decor,
    landmark,
  )
  const floor = new T.Mesh(
    // 长屏全景缩到最远后，转过对角线也要覆盖上下两端。
    new T.PlaneGeometry(160, 160),
    new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        tint: { value: new T.Color(maps[id].sea) },
        night: { value: night ? 1 : 0 },
        desert: { value: id === 4 ? 1 : 0 },
        oasisCenter: { value: new T.Vector2(14.84 - bounds[0], bounds[1] - 8) },
        coast: { value: Math.max(...bounds) },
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
      uniform float coast;
      uniform vec2 oasisCenter;
      void main(){
        vec2 p=v;
        float u=length(v);
        float a=sin(2.3*p.x+sin(4.*p.y+time)+time*.8)+sin(3.7*p.y+time*.45+cos(p.x))+sin(p.x*3.-p.y*3.4);
        float foam=smoothstep(2.3,2.99,a);
        float b=sin(10.*p.y+sin(p.x*4.+time)+time)*sin(3.6*p.x+cos(p.y)*2.);
        float sun=smoothstep(.94,1.,b)*smoothstep(.0,.95,sin(p.y*1.8+time));
        float shore=1.-smoothstep(coast,coast+4.5,u+sin(p.y)*.2+a*.082);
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
          float oasis=1.-smoothstep(3.38,3.78,length(v-oasisCenter)+.074*a);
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
  // 站牌之间露出一段道路，便于追踪支路和阅读路面的方向箭头。
  const tileGeo = new T.CylinderGeometry(0.405, 0.425, 0.17, 32)
  const Paint = fast ? T.MeshLambertMaterial : T.MeshStandardMaterial
  const road = new T.InstancedMesh(tileGeo, new Paint({ color: night ? '#aca6da' : '#e6c792' }), tiles.length)
  road.castShadow = road.receiveShadow = true
  const texture = new T.CanvasTexture(roadAtlas())
  texture.colorSpace = T.SRGBColorSpace
  texture.userData.width = columns * 0.8
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const disc = new T.CircleGeometry(0.4, 32)
  disc.rotateX(-Math.PI / 2)
  const atlasMat = new T.MeshBasicMaterial({ map: texture, transparent: true })
  const properties: (T.Mesh | null)[] = [],
    links: (T.Mesh | null)[] = [],
    traps: (T.Mesh | null)[] = []
  const houses: Record<string, T.Mesh> = {}
  const marks: Record<string, T.Mesh> = {}
  const faces = tiles.map(({ x, z, plot }, i) => {
    road.setMatrixAt(i, new T.Matrix4().makeTranslation(x, plot ? 0.018 : 0.025, z))
    return disc.clone().translate(x, 0.113, z)
  })
  const signs = new T.Mesh(mergeGeometries(faces), atlasMat)
  const source = disc.getAttribute('uv')
  const uv = signs.geometry.getAttribute('uv') as T.BufferAttribute
  uv.setUsage(T.DynamicDrawUsage)
  disc.dispose()
  // 先画淡出的房屋，再画路面图标。软件渲染按加入顺序绘制。
  const neighborhood = new T.Group()
  landmark.renderOrder = -2
  signs.renderOrder = -1
  world.add(road, neighborhood, signs)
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
  // 圆环指向脚下这一格，方框标出一起收租的房屋。
  const border = new T.RingGeometry(0.616, 0.716, 4, 1, Math.PI / 4)
  border.rotateX(-Math.PI / 2)
  const glow = new T.MeshBasicMaterial({ color: '#ffd522', transparent: true, depthWrite: false })
  const parcels = Array.from({ length: Math.max(...tiles.map((t) => t.row.length)) }, () => new T.Mesh(border, glow))
  const entrance = new T.Mesh(new T.RingGeometry(0.423, 0.493, 36), glow)
  entrance.rotation.x = -Math.PI / 2
  let hover = -1
  world.add(...parcels, entrance)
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
    group.visible = false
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
  const forkPins = lights.map((group) => group.children[12])
  let framePoints: Point[] = [],
    routeZoom = 0,
    plotFocus = false,
    toolShot = false
  let location = -1
  function frameHomes(g: Game, index: number) {
    const here = tiles[index]
    framePoints = [here, here.plot!]
    // 也拍到本次买入能连起来的两侧，保留前两个点作为镜头对准的门口。
    for (const i of rentRow(g, index, location >= 0 ? me : g.turn)) {
      if (i !== index) framePoints.push(tiles[i], tiles[i].plot!)
    }
    plotFocus = true
    toolShot = false
    turnToFocus()
  }
  function highlight(g: Game) {
    for (const group of lights) group.visible = false
    if (location >= 0) {
      frameHomes(g, location)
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
      frameHomes(g, pos)
    }
    if (g.phase !== 'fork') return
    plotFocus = toolShot = false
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
      const stop = path.findLast((i) => !options[1 - index].path.includes(i))!
      const pin = forkPins[index]
      pin.userData.entry = path[0]
      pin.userData.tile = stop
      // 路标的尖端对着格子上沿，露出下面的图案。
      pin.position.set(tiles[stop].x, 1.17, tiles[stop].z)
    }
    turnToFocus()
  }
  let building = -1
  const pt = new T.Object3D()
  for (let i = 0; i < 72; i++)
    effects.setColorAt(i, new T.Color(id === 1 ? '#ffbddf' : id === 6 ? '#fff371' : '#ffffff'))
  let game = initial,
    last: Game | undefined,
    clock = playback(0, 1),
    hop = -1
  let follow = false,
    choose = false,
    talking = -1,
    routeScale = 1
  let needsDraw = true,
    drawnHover = -1
  function update(
    g: Game,
    rate: number,
    track: boolean,
    speaker: number,
    frameArea: boolean,
    marked: number[],
    spot: number,
  ) {
    needsDraw = true
    follow = track
    if (!last) blend = Number(follow)
    route.set(marked, routeLimit(g, marked, me))
    // 定位期间只在这一排有房产易主时重新取景，其他玩家行动不打断查看。
    const reframe = spot < 0
      ? g.seq !== last?.seq
      : tiles[spot].row.some((i) => g.lots[i].owner !== last?.lots[i].owner)
    if (location !== spot || reframe) {
      routeScale = 1
      location = spot
      highlight(g)
    }
    if (g.seq !== last?.seq) {
      clock = playback(performance.now(), rate)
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
        if (g.events[0].seq === g.seq && g.events[0].played?.key === 'swap') {
          exchange = last.players.map((p) => tiles[p.pos])
        }
      }
      if (g.phase === 'move' || last?.phase === 'move') {
        people[g.turn].traverse((obj) => {
          if (obj instanceof T.Mesh && obj !== shields[g.turn]) obj.castShadow = g.phase !== 'move'
        })
      }
    } else if (clock.speed !== rate) clock = playback(performance.now(), rate, clock)
    choose = frameArea
    talking = speaker
    game = g
    area = decisionArea()
    if (follow) fitFollow()
    let dirty = !last
    tiles.forEach((tile, i) => {
      const l = g.lots[i],
        trap = g.traps[i]
      if (!last || l.owner !== last.lots[i].owner || l.level !== last.lots[i].level) {
        dirty = true
        if (properties[i]) neighborhood.remove(properties[i]!)
        properties[i] = null
        if (tile.plot) {
          orientation = NaN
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
          m.renderOrder = -2
          properties[i] = m
          neighborhood.add(m)
        }
      }
      // 同主相邻两栋在路面上扣一条镶金的房主色带，卖掉中间一栋时两端同时断开。
      const next = tile.next[0]
      if (tile.plot && tile.row.includes(next)) {
        const owner = l.owner === g.lots[next].owner ? l.owner : -1
        if (links[i] && links[i]!.userData.owner !== owner) {
          neighborhood.remove(links[i]!)
          links[i] = null
        }
        if (owner >= 0 && !links[i]) {
          const key = 'row' + owner
          if (!marks[key]) {
            s.box('#ffcf2c', 0, 0.094, 0, 0.532, 0.032, 0.712)
            s.box(colors[owner], 0, 0.103, 0, 0.534, 0.018, 0.502)
            s.box('#ffe55c', 0, 0.13, 0, 0.131, 0.035, 0.131, 0, Math.PI / 4)
            s.box('#ffce39', 0, 0.061, -0.5, 1, 0.064, 0.18)
            s.box(colors[owner], 0, 0.096, -0.5, 1, 0.018, 0.105)
            marks[key] = s.mesh()
          }
          const link = marks[key].clone()
          const end = tiles[next]
          link.position.set((tile.x + end.x) / 2, 0, (tile.z + end.z) / 2)
          link.rotation.y = Math.atan2(tile.x - tile.plot.x, tile.z - tile.plot.z)
          link.userData.owner = owner
          link.userData.fixed = cpu
          neighborhood.add(link)
          links[i] = link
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
    if (dirty || g.phase === 'move' || last?.phase === 'move') renderer.shadowMap.needsUpdate = true
    last = g
  }
  const portraitOffset = 0.069
  const followTurn = Math.PI / 4 - portraitOffset
  const homeAngle = () => (host.clientWidth < host.clientHeight ? -Math.PI / 2 + portraitOffset : 0.17)
  let orbit = homeAngle(),
    angle = orbit,
    diagonal = 0,
    yaw = 0,
    orientation = NaN
  function turnToFocus() {
    if (lights[0].visible) {
      // 相邻格与角色正好前后排成一线时，字母会挡脸或盖住头顶箭头。
      yaw = 0
      const heading = orbit + (follow && host.clientWidth < host.clientHeight ? followTurn : 0)
      const here = framePoints[0]
      const aligned = forkPins.some(({ position: p }) => {
        const dx = p.x - here.x,
          dz = p.z - here.z
        return Math.hypot(dx, dz) === 1 && Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading)) > 0.8
      })
      if (aligned) {
        const [a, b] = forkPins.map((pin) => tiles[pin.userData.entry])
        const diff = Math.atan2(a.z - b.z, b.x - a.x) - heading
        const turn = Math.atan2(Math.sin(2 * diff), Math.cos(2 * diff)) / 2
        yaw = T.MathUtils.clamp(turn, -0.97, 0.97)
      }
      return
    }
    if (!plotFocus) return
    // 路沿和房门在画面中错开，角色不会挡住房子。
    const [p, home] = framePoints
    const front = Math.atan2(p.x - home.x, p.z - home.z)
    const axis = orbit - front
    if (location >= 0 || framePoints.length > 2) {
      // 两栋并排看正门。竖屏长街沿对角线展开，避免前面的酒店遮住后排。
      const side = Math.atan2(Math.sin(axis), Math.cos(axis))
      const longStreet = framePoints.length > 4 && host.clientWidth < host.clientHeight
      const view = framePoints.length === 2 ? 0.883 : longStreet ? 0.765 : 0.42
      yaw = (side < 0 ? -view : view) - side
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
    panZ = 0,
    blend = 0
  let centerX = 0,
    centerY = 0,
    whole = 0,
    close = 0,
    safeW = 0,
    safeH = 0
  const focus = new T.Vector3()
  const lead = new T.Vector2()
  // 从当前格看到前方四步，遇到路口就停。靠近海岸时稍向岛内取景。
  const streets = tiles.map((here) => {
    let end = here
    for (let i = 0; i < 4 && end.next.length === 1; i++) end = tiles[end.next[0]]
    return new T.Vector2(
      (end.x - here.x) * 0.52 - here.x / bounds[0],
      (end.z - here.z) * 0.52 - (here.z / bounds[1]) * 1.32,
    )
  })
  let firstFrame = true
  // 选项内容会换行，横屏下不能只按固定比例给底栏留位置。
  function decisionArea() {
    if (!choose) return
    const root = host.parentElement!
    const panel = root.querySelector<HTMLElement>(
      game.phase === 'fork' ? '.forkChoice' : '.purchase, .practiceCard, .locateBar',
    )
    if (!panel) return
    const tools = root.querySelector<HTMLElement>('.gameTop')!
    const comm = root.querySelector<HTMLElement>('.comm')
    const top = w < h ? centerY - safeH / 2 : tools.offsetTop + tools.offsetHeight
    const left = centerX - safeW / 2
    const right = w >= h && comm ? comm.offsetLeft : left + safeW
    return {
      x: (left + right) / 2,
      y: (top + panel.offsetTop) / 2,
      width: right - left - 12,
      height: panel.offsetTop - top - 12,
    }
  }
  let area: ReturnType<typeof decisionArea>
  let followTop = 0,
    minFollowUnit = 0
  function fitFollow() {
    const root = host.parentElement!
    const tools = root.querySelector<HTMLElement>('.gameTop')!
    const banner = root.querySelector<HTMLElement>('.banner')
    followTop = Math.max(centerY - safeH / 2, tools.offsetTop + tools.offsetHeight)
    const bottom = Math.min(centerY + safeH / 2, banner?.offsetTop ?? h)
    // 给跳起的头顶箭头留 1.75 格，脚下的光环留 0.75 格。
    minFollowUnit = 2.5 / (bottom - followTop)
  }
  const travel = traffic(s, id, world, center, bounds[0], bounds[1])
  function faceBoard() {
    // 竖屏跟随时沿对角线看棋盘，前两格不会排在角色和箭头正后方。
    // 经过路口保留跟随方向，房产和用卡特写仍从正门一侧看。
    diagonal = w < h ? blend * (plotFocus || toolShot ? 1 - routeZoom : 1) : 0
    angle = orbit + yaw * routeZoom + followTurn * diagonal
  }
  // 图标始终面向玩家。只有旋转镜头或房屋改变时需要更新贴图坐标。
  function faceIcons() {
    if (orientation !== angle) {
      orientation = angle
      const si = Math.sin(angle), co = Math.cos(angle)
      for (let i = 0; i < tiles.length; i++) {
        const lot = game.lots[i]
        const slot = iconSlot(tiles[i].kind, lot.owner, lot.level)
        const x = (slot % columns) + 0.5, y = Math.floor(slot / columns) + 0.5
        for (let j = 0; j < source.count; j++) {
          const u = source.getX(j) - 0.5, v = source.getY(j) - 0.5
          uv.setXY(i * source.count + j, (x + u * co + v * si) / columns, 1 - (y + u * si - v * co) / columns)
        }
      }
      uv.needsUpdate = true
    }
  }
  function frame(distance = 0) {
    const fork = game.phase === 'fork' && area
    const factor = blend / (1 + distance * 0.18)
    tilt = T.MathUtils.lerp(w < h ? 1.12 : 1.038, w < h ? 1.03 : 0.932, factor)
    let unit = T.MathUtils.lerp(whole, close, factor) / zoom
    let fx = focus.x * blend + panX,
      fz = focus.z * blend + panZ
    let screenX = centerX,
      screenY = centerY
    if (blend) {
      // 镜头围绕棋子转动。横屏给前路留位置，竖屏让人物和路牌在对角线上错开。
      const nearest = Math.max(close / zoom, minFollowUnit)
      unit = Math.max(unit, nearest)
      const along = (lead.x * Math.cos(angle) - lead.y * Math.sin(angle)) / nearest
      const depth = ((lead.x * Math.sin(angle) + lead.y * Math.cos(angle)) * Math.sin(tilt)) / nearest
      const roomX = Math.max(0, Math.min(0.29 * safeW, safeW / 2 - 0.92 / nearest))
      const maxUp = Math.min(safeH * 0.24, centerY - followTop - 1.75 / nearest)
      const maxDown = Math.min(safeH * 0.24, safeH / 2 - 0.8 / nearest)
      screenX -= factor * T.MathUtils.clamp(along, -roomX, roomX)
      screenY -= factor * T.MathUtils.clamp(depth * (w < h ? 1 : 1.75), -maxDown, maxUp)
    }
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
      let cx = (left + right) / 2,
        cz = (far + near) / 2
      let size = Math.max(
        close * (location >= 0 ? 0.647 : plotFocus ? 0.873 : 1.12),
        (right - left + 1.92) / safeW,
        ((near - far) * 0.8 + (toolShot ? 4.142 : 2.725)) / safeH,
      )
      if (fork) {
        // 选路俯角下，每格纵深约占横向格宽的 78%。给同格棋子和飞行时的箭头留位置。
        const pitch = 0.78
        let minX = across[0] - 0.86,
          maxX = across[0] + 0.86,
          minY = depth[0] * pitch - (game.flight ? 1.42 : 1.11),
          maxY = depth[0] * pitch + 0.54
        for (const { position: p } of forkPins) {
          const x = p.x * co - p.z * si
          const y = (p.x * si + p.z * co) * pitch
          minX = Math.min(minX, x - 0.49)
          maxX = Math.max(maxX, x + 0.49)
          minY = Math.min(minY, y - 0.91)
          maxY = Math.max(maxY, y + 0.25)
        }
        // 初始看全路。放大时允许中段移出画面，两个路标和角色始终留在操作区。
        const full = Math.max(size, (right - left + 1) / fork.width, ((near - far) * pitch + 1.4) / fork.height)
        size = Math.max(full / routeScale, (maxX - minX) / fork.width, (maxY - minY) / fork.height)
        const halfW = (size * fork.width) / 2
        const halfH = (size * fork.height) / 2
        cx = T.MathUtils.clamp(cx, maxX - halfW, minX + halfW)
        cz = T.MathUtils.clamp(cz, (maxY - halfH) / pitch, (minY + halfH) / pitch)
        screenX = T.MathUtils.lerp(screenX, fork.x, routeZoom)
        screenY = T.MathUtils.lerp(screenY, fork.y, routeZoom)
      } else {
        if (plotFocus && framePoints.length > 2) {
          // 买入说明可能换行，按实际空余高度放下整排房屋和脚下的格子。
          if (area) {
            size = Math.max(size, (right - left + 1.45) / area.width, ((near - far) * 0.78 + 1.92) / area.height)
          }
          screenX = T.MathUtils.lerp(screenX, area?.x ?? centerX, routeZoom)
          screenY = T.MathUtils.lerp(screenY, area?.y ?? centerY, routeZoom)
        }
        size /= routeScale
      }
      unit = T.MathUtils.lerp(unit, size, routeZoom)
      fx = T.MathUtils.lerp(fx, cx * co + cz * si, routeZoom)
      fz = T.MathUtils.lerp(fz, -cx * si + cz * co, routeZoom)
      tilt = T.MathUtils.lerp(tilt, location >= 0 ? 0.7 : plotFocus ? 0.871 : 0.912, routeZoom)
    }
    if (game.phase === 'fork') {
      // 一次走十多格时路标也要能点到。两条路快汇合时，给相邻字母留出间隔。
      const gap = forkPins[0].position.distanceTo(forkPins[1].position)
      const limit = fork ? Math.min(3.2, Math.max(unit * 24, gap * 0.92)) : 1
      const size = T.MathUtils.clamp(unit * 34, 0.787, limit)
      for (const sign of forkPins) sign.scale.setScalar(size)
    }
    const x = screenX * unit
    const y = screenY * unit
    Object.assign(camera, { left: -x, right: w * unit - x, top: y, bottom: y - h * unit })
    camera.position.set(fx + 20 * Math.sin(angle), 20 * Math.tan(tilt), fz + 20 * Math.cos(angle))
    camera.lookAt(fx, T.MathUtils.lerp(0.28 + 0.23 * factor, toolShot ? 1.076 : 0.482, routeZoom), fz)
    camera.updateProjectionMatrix()
  }
  function resize() {
    needsDraw = true
    const portrait = host.clientWidth < host.clientHeight
    if (portrait !== w < h) {
      orbit = homeAngle()
      turnToFocus()
    }
    w = host.clientWidth
    h = host.clientHeight
    const mobile = w < h
    const co = Math.abs(Math.cos(orbit)),
      si = Math.abs(Math.sin(orbit))
    const spanX = 2 * (bounds[0] * co + bounds[1] * si) + (mobile ? 3.16 : 2.89)
    const spanY =
      (2 * (bounds[1] * co + bounds[0] * si) + (mobile ? 2.67 : 1.38)) * Math.sin(mobile ? 1.12 : 1.038) +
      (mobile ? 0.67 : 0.54)
    const target = host.querySelector('.safe')!.getBoundingClientRect()
    const rect = host.getBoundingClientRect()
    centerX = target.left + target.width / 2 - rect.left
    centerY = target.top + target.height / 2 - rect.top
    safeW = target.width
    safeH = target.height
    area = decisionArea()
    if (follow) fitFollow()
    whole = Math.max(spanX / safeW, spanY / safeH)
    // 小屏缩短可见路段，让普通跟随视角下的图标也能辨认。
    close = Math.max(1 / 132, Math.min(1 / 64, Math.max(
      (mobile ? 5.35 : 9.25) / target.width, (mobile ? 3.4 : 5.1) / target.height,
    )))
    faceBoard()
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
  let moved = 0
  function down(e: PointerEvent) {
    hover = -1
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    moved = pointers.size === 1 ? 0 : 20
  }
  // 视野中心跟着棋盘坐标走。拖到边缘时仍能看见外圈道路，横竖屏切换也留在同一片街区。
  function pan(dx: number, dy: number) {
    const co = Math.cos(orbit),
      si = Math.sin(orbit)
    const unit = whole / zoom
    const depth = dy / Math.sin(tilt)
    panX = T.MathUtils.clamp(panX - (dx * co + depth * si) * unit, -bounds[0], bounds[0])
    panZ = T.MathUtils.clamp(panZ - (depth * co - dx * si) * unit, -bounds[1], bounds[1])
  }
  function adjust(f: number, x: number, y: number, dx = 0, dy = 0) {
    if (choose) {
      routeScale = T.MathUtils.clamp(routeScale * f, 0.62, 1.68)
      needsDraw = true
      return
    }
    const prev = zoom
    const limit = follow ? T.MathUtils.clamp(close / minFollowUnit, 1, 2.4) : 2.4
    zoom = T.MathUtils.clamp(Math.min(zoom, limit) * f, 0.68, limit)
    if ((zoom <= 1 && pointers.size < 2) || follow) panX = panZ = 0
    else {
      // 棋盘以可用区域为中心。保留手指下的格子，再跟随双指中点平移。
      const change = 1 - zoom / prev
      pan((x - centerX) * change + dx, (y - centerY) * change + dy)
    }
    resize()
  }
  function drag(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse') {
        const hit = pick(e)
        const index = hit?.index ?? -1
        if (hit && hover === index) return
        hover = index
        canvas.style.cursor = hit ? 'pointer' : ''
        const t = tiles[hover]
        let title = t?.name ?? ''
        if (t?.plot) {
          const lot = game.lots[hover]
          const count = rentRow(game, hover, me).length
          if (lot.owner < 0) {
            title += ' · 售价 ' + priceText(cost(game, hover, game.players[me]))
            if (count > 1) title += ' · 买后 ' + count + ' 栋共收 ' + priceText(rent(game, hover, 1, me))
          } else {
            title += ' · ' + game.players[lot.owner].name
            title += count > 1 ? ' · ' + count + ' 栋总租金 ' : ' · 租金 '
            title += priceText(rent(game, hover))
          }
        }
        canvas.title = title
      }
      return
    }
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y
    moved += Math.abs(dx) + Math.abs(dy)
    if (pointers.size === 2) {
      const [a, b] = pointers.values()
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2
      prev.x = e.clientX
      prev.y = e.clientY
      if (distance) adjust(Math.hypot(a.x - b.x, a.y - b.y) / distance, x, y, dx / 2, dy / 2)
      return
    }
    prev.x = e.clientX
    prev.y = e.clientY
    if (moved > 5) {
      if (zoom > 1.01 && !follow && !choose) pan(dx, dy)
      else orbit -= dx * 0.006
      resize()
    }
  }
  function pick(e: MouseEvent) {
    const box = canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - box.left) * 2) / w - 1, 1 - ((e.clientY - box.top) * 2) / h),
      camera,
    )
    if (game.phase === 'fork' && location < 0) {
      const pin = ray.intersectObjects(forkPins, false)[0]
      if (pin) return { index: pin.object.userData.tile as number, house: false }
    }
    const hits = ray.intersectObjects([road, ...properties.filter((p): p is T.Mesh => !!p)], false)
    // 透过屋顶能看见的站牌可以直接点，点房子其余部分仍查看房产。
    const first = hits[0]
    const throughRoof =
      first?.object instanceof T.Mesh && (first.object.material === faded || first.object.material === behindSign)
    const hit = throughRoof ? hits.find((h) => h.object === road) ?? first : first
    if (hit)
      return {
        index: hit.object === road ? hit.instanceId! : (hit.object.userData.tile as number),
        house: hit.object !== road,
      }
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId)
    // 双指移动分两次上报，中途可能短暂缩小。手势结束时才把全景居中。
    if (pointers.size === 1 && zoom <= 1) {
      panX = panZ = 0
      resize()
    }
  }
  // 触屏松手后还有一次点击。等点击送到棋盘才打开详情，避免它又点到弹窗背景。
  function tap(e: MouseEvent) {
    if (moved > 5) return
    const hit = pick(e)
    if (hit) onTile(hit.index, hit.house)
  }
  canvas.addEventListener('pointerleave', () => {
    hover = -1
    canvas.title = ''
  })
  function wheel(e: WheelEvent) {
    e.preventDefault()
    adjust(Math.exp(-e.deltaY * 0.001), e.offsetX, e.offsetY)
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', drag)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  // 快速转动棋盘后，浏览器的惯性滚动会吞掉紧跟着的选路点击。
  canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false })
  canvas.addEventListener('click', tap)
  canvas.addEventListener('wheel', wheel, { passive: false })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let prior = 0
  renderer.setAnimationLoop((now: number) => {
    if (reduced && !needsDraw && hover === drawnHover && game.phase !== 'move') return
    if (document.hidden || now - prior < (game.phase === 'move' ? 14 : 31)) return
    if (prior && document.querySelector('dialog[open]') && now - prior < 600) return
    const dt = Math.min(0.1, (now - prior) / 1000)
    prior = now
    const t = reduced ? 0 : now * 0.001,
      elapsed = elapsedAt(clock, now)
    const shopping = game.phase === 'land'
    const selected = location >= 0 ? location : shopping ? game.players[game.turn].pos : hover
    const targetTile = tiles[selected]
    const row = targetTile?.plot ? rentRow(game, selected, shopping ? game.turn : me) : []
    parcels.forEach((parcel, j) => {
      parcel.visible = j < row.length
      if (!parcel.visible) return
      const plot = tiles[row[j]].plot!
      parcel.position.set(plot.x, 0.074, plot.z)
    })
    entrance.visible = !!targetTile
    if (targetTile) {
      glow.color.set(shopping || location >= 0 ? '#ffe419' : '#83fffa')
      glow.opacity = reduced ? 0.92 : 0.855 + 0.145 * Math.sin(t * 6.7)
      entrance.position.set(targetTile.x, 0.152, targetTile.z)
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
    const kick = shock.render(elapsed)
    const vortex = warp?.render(elapsed)
    // 同一帧先确定镜头朝向，再排同格角色和路标。减少动态效果时切换视角只画一帧。
    const tracking = follow && game.phase !== 'over'
    const closeUp = Number(
      (choose && !vortex?.start) ||
        (tracking && !reduced && toolShot && game.phase === 'roll' && game.used && elapsed < 712),
    )
    const framing = tracking || blend || closeUp || routeZoom
    const startTracking = firstFrame || !blend
    if (framing) {
      routeZoom = reduced ? closeUp : T.MathUtils.damp(routeZoom, closeUp, toolShot ? 15 : 10, dt)
      if (Math.abs(routeZoom - closeUp) < 0.001) routeZoom = closeUp
      if (routeZoom === 0) toolShot = false
      blend = reduced ? Number(tracking) : T.MathUtils.damp(blend, Number(tracking), 6, dt)
      if (Math.abs(blend - Number(tracking)) < 0.001) blend = Number(tracking)
      faceBoard()
    }
    route.render(t, angle, reduced, game.phase === 'fork')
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
      let scale = active ? 1.08 - 0.11 * diagonal - (plotFocus ? 0.204 * routeZoom : 0) : 0.9
      if (crowd.length > 1 && !moving) {
        // 同格时沿画面横向站开，旋转棋盘仍能看清每位角色。
        const side = (j - (crowd.length - 1) / 2) * (crowd.length === 4 ? 0.405 : 0.49)
        // 斜看时两侧各有一条路，整排站到格子前沿，脚下光环也跟着棋子缩小。
        const front = T.MathUtils.lerp(0.23 - Math.abs(side) * 0.45, 0.27, diagonal)
        // 起点的两条路都在北侧和东侧，同格的棋子向外站，露出相邻的格子。
        if (p.pos === 0) {
          x -= 0.23 * (1 - diagonal)
          z += 0.23 * (1 - diagonal)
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
        marker.scale.setScalar(T.MathUtils.lerp(1, scale, plotFocus ? Math.max(diagonal, routeZoom) : diagonal))
        shade.visible = game.phase === 'move'
        shade.position.set(x, 0.129, z)
        shade.scale.setScalar(scale - y * 0.192)
      }
    })
    if (framing) {
      // 轮换玩家时拉远镜头，接近下一位玩家后再平滑推进。
      const target = team[game.turn].group.position
      const here = game.phase === 'move' && hop > 0 ? game.path[hop - 1] : game.players[game.turn].pos
      const next = streets[here]
      if (startTracking || reduced) lead.copy(next)
      else lead.lerp(next, 1 - Math.exp(-dt * 5 * clock.speed))
      if (startTracking || reduced || Math.hypot(target.x - focus.x, target.z - focus.z) < 0.002) focus.copy(target)
      else {
        const pace = game.phase === 'move' ? 10 * Math.max(1, zoom) : 6
        focus.lerp(target, 1 - Math.exp(-dt * pace * clock.speed))
      }
      frame(Math.hypot(target.x - focus.x, target.z - focus.z))
    }
    firstFrame = false
    // 定位时以房子为中心消除遮挡，平时则跟随当前角色。
    const active = location >= 0 ? tiles[location].plot! : team[game.turn].group.position
    const sin = Math.sin(angle),
      cos = Math.cos(angle),
      slope = Math.tan(tilt)
    function blocks(p: Point, height: number, width: number, target = active, y = 0.35) {
      const dx = p.x - target.x,
        dz = p.z - target.z
      const front = dx * sin + dz * cos
      const side = dx * cos - dz * sin
      return front > 0.3 && front < (height - y) / slope + width * 0.56 && Math.abs(side) < width
    }
    // 灯塔等地标也会从邻街的站牌前扫过。和房屋一样，先绘制建筑再显示牌面。
    const coversSign = tiles.some((t) => blocks(center, center.height, center.width, t, 0.113))
    landmark.material = blocks(center, center.height, center.width) ? faded : coversSign ? behindSign : solid
    properties.forEach((house, i) => {
      if (!house) return
      const p = house.position
      const level = game.lots[i].level
      const height = roofHeights[level]
      const width = level < 2 ? 0.56 : 0.68
      // 特写时镜头已转向门口，保留正在查看的房子。
      const inspecting = choose && plotFocus && framePoints[0] === tiles[i]
      // 斜对着房屋时屋檐两角更宽，可能挡到旁边的图标。
      const coversRoad = !inspecting && tiles.some((tile) => blocks(p, height, width + 0.13 * diagonal, tile, 0.113))
      house.material = blocks(p, height, width) ? faded : coversRoad ? behindSign : solid
    })
    if (!reduced)
      for (let i = 0; i < 72; i++) {
        const u = (t * 0.17 + i * 0.543) % 1
        pt.position.set(
          (bounds[0] + 2.5) * Math.cos(i * 57) + 0.32 * Math.sin(t + i),
          id === 1 || id === 2 ? 3 - 3 * u : -0.478 + u * 0.14,
          (bounds[1] + 2) * Math.sin(i * 5.37),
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
    drawnHover = hover
    faceIcons()
    // 软件渲染在镜头移动时先画缩略图，停下后再补一帧完整画面。
    needsDraw = renderer.render(world, camera) === true
  })
  return {
    update,
    reset() {
      zoom = routeScale = 1
      orbit = homeAngle()
      turnToFocus()
      panX = panZ = 0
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
      behindSign.dispose()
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
  // 首次绘制前同步房屋和镜头，否则会先闪过一帧没有房屋的全景。
  useLayoutEffect(
    () => engine.current?.update(game, speed, follow, speaker, frameArea, marked, spot),
    [game, speed, follow, speaker, frameArea, marked, spot],
  )
  useLayoutEffect(() => engine.current?.reset(), [reset])
  return (
    <div className="board" ref={host} aria-label={maps[game.map].name + '，拖动旋转，双指或滚轮缩放'}>
      <div className="safe" />
    </div>
  )
}
