import * as T from 'three'

// 棋盘和看房页共用同一批模型、镜头和拾取逻辑。无 WebGL 2 时直接在 CPU 上绘制正交场景。
export function rendererFor(canvas = document.createElement('canvas')) {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  if (context) return new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true })
  return software(canvas)
}

type Surface = T.MeshStandardMaterial | T.MeshBasicMaterial | T.MeshLambertMaterial
type Layer = { rgba: Uint8ClampedArray; z: Float32Array; width: number; height: number }
const srgb = Uint8ClampedArray.from(
  { length: 1025 },
  (_, i) => 255 * (i < 3.21 ? (i / 1024) * 12.92 : 1.055 * (i / 1024) ** (1 / 2.4) - 0.055),
)
const lightSize = 512
const lightScale = lightSize / 34
const shadowView = new T.Matrix4().set(
  lightScale,
  (lightScale * 6) / 11,
  0,
  lightSize / 2,
  0,
  (-lightScale * 5) / 11,
  lightScale,
  lightSize / 2,
  0,
  -1,
  0,
  0,
  0,
  0,
  0,
  1,
)

function software(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  let scale = 1,
    animation = 0
  let base: Layer, frame: Layer
  // 镜头滑动时降低像素填充量，镜头停下的第一帧恢复完整分辨率。
  const smooth = document.createElement('canvas')
  const pen = smooth.getContext('2d')!
  function buffers(width: number, height: number) {
    const image = ctx.createImageData(width, height)
    return {
      image,
      frame: { width, height, rgba: image.data, z: new Float32Array(width * height) },
      base: {
        width,
        height,
        rgba: new Uint8ClampedArray(width * height * 4),
        z: new Float32Array(width * height),
      },
    }
  }
  let full: ReturnType<typeof buffers>, small: ReturnType<typeof buffers>
  const lastView = new T.Matrix4()
  let lighting = new WeakMap<T.Mesh, Uint8ClampedArray>()
  const shadowMap = {
    enabled: false,
    autoUpdate: false,
    type: T.BasicShadowMap as T.ShadowMapType,
    needsUpdate: true,
  }
  const light = {
    rgba: new Uint8ClampedArray(0),
    z: new Float32Array(lightSize ** 2),
    width: lightSize,
    height: lightSize,
  }
  const view = new T.Matrix4(),
    screen = new T.Matrix4(),
    previous = new T.Matrix4()
  const matrix = new T.Matrix4(),
    shadow = new T.Matrix4(),
    normal = new T.Matrix3()
  const instance = new T.Matrix4(),
    model = new T.Matrix4(),
    color = new T.Color()
  let vertices = new Float32Array(0)
  let sceneKey = ''
  const textures = new WeakMap<T.Texture, { version: number; levels: ImageData[] }>()

  // 三个重心坐标线性插值深度、顶点色及道路图集的纹理坐标。
  function triangle(target: Layer, a: number, b: number, c: number, mat: Surface, map?: ImageData) {
    const v = vertices
    const ax = v[a],
      ay = v[a + 1],
      bx = v[b],
      by = v[b + 1],
      cx = v[c],
      cy = v[c + 1]
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (!area || (target !== light && area > 0 && mat.side !== T.DoubleSide)) return
    const { width, height, z, rgba } = target
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
      x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
      y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    if (x1 < x0 || y1 < y0) return
    const dx1 = (cy - ay) / area,
      dx2 = (ay - by) / area,
      dy1 = (ax - cx) / area,
      dy2 = (bx - ax) / area
    const add = mat.blending === T.AdditiveBlending
    for (let y = y0; y <= y1; y++) {
      let u = (x0 + 0.5 - ax) * dx1 + (y + 0.5 - ay) * dy1
      let w = (x0 + 0.5 - ax) * dx2 + (y + 0.5 - ay) * dy2
      for (let x = x0, p = y * width + x0; x <= x1; x++, p++, u += dx1, w += dx2) {
        const k = 1 - u - w
        if (u < -0.00001 || w < -0.00001 || k < -0.00001) continue
        const depth = k * v[a + 2] + u * v[b + 2] + w * v[c + 2]
        if (depth > z[p]) continue
        if (target === light) {
          z[p] = depth
          continue
        }
        let r = k * v[a + 3] + u * v[b + 3] + w * v[c + 3]
        let g = k * v[a + 4] + u * v[b + 4] + w * v[c + 4]
        let blue = k * v[a + 5] + u * v[b + 5] + w * v[c + 5]
        let alpha = mat.opacity
        if (map) {
          const tx = (k * v[a + 6] + u * v[b + 6] + w * v[c + 6]) | 0,
            ty = (k * v[a + 7] + u * v[b + 7] + w * v[c + 7]) | 0
          const j = (ty * map.width + tx) * 4
          r *= map.data[j] / 255
          g *= map.data[j + 1] / 255
          blue *= map.data[j + 2] / 255
          alpha *= map.data[j + 3] / 255
        }
        const i = p * 4
        if (alpha >= 1 && !add) {
          rgba[i] = r
          rgba[i + 1] = g
          rgba[i + 2] = blue
        } else {
          const back = add ? 1 : 1 - alpha
          rgba[i] = rgba[i] * back + alpha * r
          rgba[i + 1] = rgba[i + 1] * back + alpha * g
          rgba[i + 2] = rgba[i + 2] * back + alpha * blue
        }
        rgba[i + 3] = 255
        if (mat.depthWrite) z[p] = depth
      }
    }
  }

  function draw(mesh: T.Mesh, target: Layer) {
    const mat = mesh.material as Surface
    const geo = mesh.geometry
    const local = geo.attributes.position.array,
      n = geo.attributes.position.count
    const index = geo.index?.array,
      uv = geo.attributes.uv?.array
    const normals = geo.attributes.normal.array,
      rgb = geo.attributes.color?.array
    const lit = !(mat instanceof T.MeshBasicMaterial)
    const casting = target === light
    const fixedColor = mesh.userData.fixed && lit && rgb && !casting
    const ready = fixedColor && lighting.get(mesh)
    const shade = fixedColor && (ready || new Uint8ClampedArray(n * 3))
    const receive = shadowMap.enabled && mesh.receiveShadow && !casting
    let tex: ImageData | undefined
    if (mat.map && !casting) {
      const map = mat.map,
        source = map.image as HTMLCanvasElement
      let copy = textures.get(map)
      if (copy?.version !== map.version) {
        copy = {
          version: map.version,
          levels: [source.getContext('2d')!.getImageData(0, 0, source.width, source.height)],
        }
        textures.set(map, copy)
      }
      const e = screen.elements
      const span = Math.hypot(e[0], e[4], e[8]) * (map.userData.width ?? 0)
      const level = span ? T.MathUtils.clamp(Math.round(Math.log2(source.width / span)), 0, 3) : 0
      if (!copy.levels[level]) {
        const reduced = document.createElement('canvas')
        reduced.width = source.width >> level
        reduced.height = source.height >> level
        const brush = reduced.getContext('2d')!
        brush.imageSmoothingQuality = 'high'
        brush.drawImage(source, 0, 0, reduced.width, reduced.height)
        copy.levels[level] = brush.getImageData(0, 0, reduced.width, reduced.height)
      }
      tex = copy.levels[level]
    }
    if (vertices.length < n * 8) vertices = new Float32Array(n * 8)
    const v = vertices
    const batch = mesh instanceof T.InstancedMesh ? mesh : null
    const count = batch?.count ?? 1
    for (let j = 0; j < count; j++) {
      color.copy(mat.color)
      if (batch) {
        batch.getMatrixAt(j, instance)
        if (batch.instanceColor) batch.getColorAt(j, color)
        model.multiplyMatrices(mesh.matrixWorld, instance)
      } else model.copy(mesh.matrixWorld)
      const f = matrix.multiplyMatrices(casting ? shadowView : screen, model).elements
      const l = shadow.multiplyMatrices(shadowView, model).elements
      const norm = normal.getNormalMatrix(model).elements
      for (let p = 0, i = 0, k = 0; p < n; p++, i += 3, k += 8) {
        const x = local[i],
          y = local[i + 1],
          z = local[i + 2]
        v[k] = f[0] * x + f[4] * y + f[8] * z + f[12]
        v[k + 1] = f[1] * x + f[5] * y + f[9] * z + f[13]
        v[k + 2] = f[2] * x + f[6] * y + f[10] * z + f[14]
        if (casting) continue
        if (ready) {
          v[k + 3] = ready[i]
          v[k + 4] = ready[i + 1]
          v[k + 5] = ready[i + 2]
          continue
        }
        let brightness = 1
        if (lit) {
          const a = normals[i],
            b = normals[i + 1],
            c = normals[i + 2]
          const nx = a * norm[0] + b * norm[3] + c * norm[6]
          const ny = a * norm[1] + b * norm[4] + c * norm[7]
          const nz = a * norm[2] + b * norm[5] + c * norm[8]
          const length = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz || 1)
          let sun = Math.max(0, (-nx * 0.45 + ny * 0.812 + nz * 0.369) * length)
          if (receive && sun) {
            const sx = Math.floor(l[0] * x + l[4] * y + l[8] * z + l[12])
            const sy = Math.floor(l[1] * x + l[5] * y + l[9] * z + l[13])
            const d = l[2] * x + l[6] * y + l[10] * z + l[14]
            if (sx >= 0 && sx < lightSize && d > light.z[sx + sy * lightSize] + 0.052) sun *= 0.13
          }
          brightness =
            0.518 +
            0.12 * ny * length +
            sun * 0.754 +
            0.21 * Math.max(0, (nx * 0.507 + ny * 0.54 - nz * 0.69) * length)
        }
        const t = brightness * 1024
        v[k + 3] = srgb[Math.min(1024, t * (rgb ? rgb[i] : color.r)) | 0]
        v[k + 4] = srgb[Math.min(1024, t * (rgb ? rgb[i + 1] : color.g)) | 0]
        v[k + 5] = srgb[Math.min(1024, t * (rgb ? rgb[i + 2] : color.b)) | 0]
        if (shade) {
          shade[i] = v[k + 3]
          shade[i + 1] = v[k + 4]
          shade[i + 2] = v[k + 5]
        }
        if (tex) {
          v[k + 6] = uv[p * 2] * (tex.width - 0.01)
          v[k + 7] = (1 - uv[p * 2 + 1]) * (tex.height - 0.01)
        }
      }
      if (shade && !ready) lighting.set(mesh, shade)
      if (index)
        for (let i = 0; i < index.length; i += 3)
          triangle(target, index[i] * 8, index[i + 1] * 8, index[i + 2] * 8, mat, tex)
      else for (let i = 0; i < n; i += 3) triangle(target, i * 8, i * 8 + 8, i * 8 + 16, mat, tex)
    }
  }

  // 反投影到海面，海岸和绿洲的位置在旋转、缩放时始终与地形吻合。
  function water(mat: T.ShaderMaterial) {
    const { width, height, rgba, z } = base
    const sea = mat.uniforms.tint.value as T.Color
    const coast = mat.uniforms.coast.value
    const outer = (coast + 4.5) ** 2, band = outer - coast ** 2
    const night = mat.uniforms.night.value,
      desert = mat.uniforms.desert.value,
      oasis = mat.uniforms.oasisCenter.value as T.Vector2
    const e = screen.elements
    const det = e[0] * e[9] - e[8] * e[1]
    const dx = e[9] / det,
      dz = -e[1] / det
    const sin = Math.sin
    for (let j = 0; j < height; j++) {
      const x0 = 0.5 - e[12] + 0.6 * e[4],
        y0 = j + 0.5 - e[13] + 0.6 * e[5]
      let x = (x0 * e[9] - y0 * e[8]) / det,
        v = (y0 * e[0] - x0 * e[1]) / det
      let r = 0,
        g = 0,
        b = 0
      for (let i = 0, p = j * width; i < width; i++, p++, x += dx, v += dz) {
        z[p] = e[2] * x + e[10] * v + e[14] - 0.6 * e[6]
        if (i % 3 === 0) {
          const ripple = sin(x * 2.3 + sin(v * 4)) + sin(v * 3.7 + sin(x)) + sin(x * 3 + v * 3.4)
          const shore = Math.min(1, Math.max(0, (outer - x * x - v * v) / band))
          const light = 0.73 + ripple * 0.064 + shore * 0.39
          const foam = Math.max(0, ripple - 2.31) * 0.21
          r = sea.r * light + foam + night * 0.022 * shore
          g = sea.g * light + foam
          b = sea.b * light + foam + night * 0.064 * shore
          if (desert) {
            const sand = 1 + 0.106 * sin(v * 3 - x * 0.7 + sin(x * 0.8) * 1.53)
            if ((x - oasis.x) ** 2 + (v + oasis.y) ** 2 < 12.8) {
              r = 0.019
              g = 0.71 * light
              b = 0.78 * light
            } else {
              r = 0.87 * sand
              g = 0.453 * sand
              b = 0.093 * sand
            }
          }
        }
        rgba[p * 4] = srgb[Math.min(1024, r * 1024) | 0]
        rgba[p * 4 + 1] = srgb[Math.min(1024, g * 1024) | 0]
        rgba[p * 4 + 2] = srgb[Math.min(1024, b * 1024) | 0]
        rgba[p * 4 + 3] = 255
      }
    }
  }

  function setSize(w: number, h: number, css = true) {
    const width = Math.floor(w * scale),
      height = Math.floor(h * scale)
    canvas.width = width
    canvas.height = height
    if (css) {
      canvas.style.width = w + 'px'
      canvas.style.height = h + 'px'
    }
    full = buffers(width, height)
    const factor = Math.min(1, Math.sqrt(268000 / (width * height)))
    if (factor < 1) {
      smooth.width = Math.floor(width * factor)
      smooth.height = Math.floor(height * factor)
      small = buffers(smooth.width, smooth.height)
    } else small = full
    sceneKey = ''
  }
  function render(world: T.Scene, camera: T.OrthographicCamera) {
    world.updateMatrixWorld()
    camera.updateMatrixWorld()
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const motion = shadowMap.enabled && sceneKey !== '' && !lastView.equals(view) && small !== full
    lastView.copy(view)
    const target = motion ? small : full
    const brush = motion ? pen : ctx
    base = target.base
    frame = target.frame
    const { width, height } = frame
    screen
      .set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2, 0, 0, 1, 0, 0, 0, 0, 1)
      .multiply(view)
    const fixed: T.Mesh[] = [],
      moving: T.Mesh[] = [],
      labels: T.Sprite[] = []
    let floor: T.ShaderMaterial | undefined
    let key = 'scene'
    world.traverseVisible((node) => {
      if (node instanceof T.Sprite) labels.push(node)
      if (!(node instanceof T.Mesh)) return
      if (node.material instanceof T.ShaderMaterial) {
        floor = node.material
        return
      }
      if (node.userData.fixed) {
        fixed.push(node)
        key +=
          ':' +
          node.id +
          '-' +
          node.material.id +
          '-' +
          node.scale.y +
          '-' +
          (node.material.map?.version || 0)
      } else moving.push(node)
    })
    // 通常只有角色、车辆和标记在运动，保留静态景物的颜色及深度。
    if (shadowMap.enabled && shadowMap.needsUpdate) {
      lighting = new WeakMap()
      light.z.fill(Infinity)
      for (const m of fixed) if (m.castShadow) draw(m, light)
    }
    if (!screen.equals(previous) || sceneKey !== key || shadowMap.needsUpdate) {
      if (floor) water(floor)
      else {
        base.rgba.fill(0)
        base.z.fill(Infinity)
      }
      for (const m of fixed) draw(m, base)
      previous.copy(screen)
      shadowMap.needsUpdate = false
      sceneKey = key
    }
    frame.rgba.set(base.rgba)
    frame.z.set(base.z)
    for (const m of moving) draw(m, frame)
    brush.putImageData(target.image, 0, 0)
    const unit = camera.projectionMatrix.elements[0] * width * 0.5
    for (const tag of labels) {
      const pos = new T.Vector3().setFromMatrixPosition(tag.matrixWorld).applyMatrix4(screen)
      const w = unit * tag.scale.x,
        h = unit * tag.scale.y
      brush.drawImage(tag.material.map!.image as HTMLCanvasElement, pos.x - w * 0.5, pos.y - h * 0.5, w, h)
    }
    if (motion) ctx.drawImage(smooth, 0, 0, canvas.width, canvas.height)
    return motion
  }
  function setAnimationLoop(callback: ((now: number) => void) | null) {
    cancelAnimationFrame(animation)
    if (!callback) return
    function drawFrame(t: number) {
      animation = requestAnimationFrame(drawFrame)
      callback!(t)
    }
    animation = requestAnimationFrame(drawFrame)
  }
  return {
    domElement: canvas,
    shadowMap,
    capabilities: { getMaxAnisotropy: () => 1 },
    getPixelRatio: () => scale,
    setPixelRatio: (n: number) => {
      scale = n
    },
    render,
    setAnimationLoop,
    setSize,
    dispose() {
      setAnimationLoop(null)
    },
  }
}
