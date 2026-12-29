import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as T from 'three'
import { LocateFixed } from 'lucide-react'
import { boards, cards, colors, districts, maps } from '../shared/world.ts'
import { baseRent, cost, priceText, rent, rentRow, resale, type Game } from '../shared/game.ts'
import { pastLastRoll, propertyChange } from './forecast.ts'
import { rendererFor } from './renderer.ts'
import { studio } from './models.ts'
import { building, stages } from './buildings.ts'

// 每层按八座岛的屋顶和旗尖预留空间。转到斜角时，底座最靠前的一角也要留在画面内。
const framing = [
  { center: 0.2, zoom: 1.2 },
  { center: 0.32, zoom: 1.2 },
  { center: 0.46, zoom: 1.06 },
  { center: 0.53, zoom: 0.99 },
  { center: 0.65, zoom: 0.89 },
]

// 与棋盘使用同一组模型。预览切换只改变可见的楼层，不改动对局。
function Display({ map, index, owner, level }: { map: number; index: number; owner: number; level: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const selected = useRef(level)
  selected.current = level
  const rotation = useRef(-0.434)
  useEffect(() => {
    const canvas = ref.current!
    const renderer = rendererFor(canvas)
    renderer.setSize(384, 384, false)
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 24)
    const height = 2.24
    camera.position.set(0, height, 4.43)
    camera.lookAt(0, 0, 0)
    const world = new T.Scene()
    const sun = new T.DirectionalLight('#fff5e1', 2.72)
    sun.position.set(-2.1, 4, 3)
    world.add(sun, new T.HemisphereLight('#fffaff', '#ffe4be', 1.88))
    const s = studio()
    s.box('#72b344', 0, -0.111, 0, 1.249, 0.157, 1.19, 0.178)
    s.box('#a9e759', 0, -0.062, 0, 1.26, 0.113, 1.21, 0.188)
    s.box('#edd0a4', 0, -0.025, 0, 1.07, 0.081, 1.062, 0.115)
    for (const n of [-1, 1]) {
      s.ball('#54be46', n * 0.407, 0.066, 0.435, 0.128, 0.167, 0.12)
      s.ball('#8edd22', n * 0.289, 0.068, 0.443, 0.112, 0.109, 0.105)
      s.bud('#fff589', n * 0.342, 0.141, 0.516, 0.043)
      s.box('#fff8e2', n * 0.455, 0.081, -0.272, 0.068, 0.273, 0.438)
    }
    const base = s.mesh()
    world.add(base)
    const style = (index + boards[map][index].zone) % 4
    const models = stages.map((_, i) => {
      const obj = building(s, map, style, i, owner)
      obj.position.y = 0.016
      if (!i) obj.scale.setScalar(0.894)
      base.add(obj)
      return obj
    })
    let last = 0,
      drawnLevel = -1
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    renderer.setAnimationLoop((now) => {
      if (still && drawnLevel === selected.current && base.rotation.y === rotation.current) return
      if (document.hidden || now - last < 36) return
      last = now
      drawnLevel = selected.current
      models.forEach((obj, i) => (obj.visible = i === selected.current))
      base.rotation.y = rotation.current + (still ? 0 : Math.sin(now * 0.0012) * 0.181)
      const { center, zoom } = framing[selected.current]
      camera.position.y = height + center
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      renderer.render(world, camera)
    })
    return () => {
      renderer.setAnimationLoop(null)
      for (const obj of [base, ...models]) obj.geometry.dispose()
      base.material.dispose()
      renderer.dispose()
      if (renderer instanceof T.WebGLRenderer) renderer.forceContextLoss()
    }
  }, [map, index, owner])
  return (
    <canvas
      className="showHouse"
      ref={ref}
      aria-label={stages[level] + '，左右拖动旋转'}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) rotation.current += e.movementX * 0.021
      }}
    />
  )
}

export function Property({
  g,
  index,
  seat,
  sell,
  canSell,
  locate,
  routeButton,
}: {
  g: Game
  index: number
  seat: number
  sell?: () => void
  canSell: boolean
  locate?: () => void
  routeButton?: ReactNode
}) {
  const [preview, view] = useState<number>()
  const lot = g.lots[index],
    t = boards[g.map][index]
  const l = preview ?? lot.level
  const owner = lot.owner < 0 ? seat : lot.owner
  const sale = sell && lot.owner === seat ? propertyChange(g, index, seat, true) : null
  const row = sale?.row ?? rentRow(g, index, seat)
  const at = row.indexOf(index)
  const afterSale = sale?.remaining.map((part) => {
    const rest = row.indexOf(part.index) < at ? row.slice(0, at) : row.slice(at + 1)
    const names = rest.map((i) => boards[g.map][i].name).join('、')
    return names + (rest.length > 1 ? '共收 ' : '收 ') + priceText(part.rent)
  }).join('，')
  return (
    <section className="property stack">
      <div className="houseTop">
        <Display map={g.map} index={index} owner={owner} level={l} />
        <div>
          <span className="zoneBadge">
            <i style={{ background: districts[t.zone] }} />
            {maps[g.map].streets[t.zone]}街区
          </span>
          {g.traps[index] && <small className="risk"> 已放置{cards[g.traps[index]].name}</small>}
          <h3>
            <span>{stages[l]}</span>
            {l !== lot.level && <small>预览</small>}
          </h3>
          <p>
            {lot.owner >= 0 ? (
              <>
                <i style={{ background: colors[owner] }} />
                {g.players[owner].name} · 现为 {lot.level} 级
              </>
            ) : (
              '当前为待售小屋'
            )}
          </p>
          <strong>
            {lot.level === 4
              ? '已达满级'
              : (lot.level ? '升到 ' + (lot.level + 1) + ' 级' : '买入 1 级') +
                ' · ' +
                priceText(cost(g, index, g.players[owner])) +
                ' 金币'}
          </strong>
        </div>
      </div>
      {t.row.length > 1 && (
        <div className="rentStreet">
          <b>
            {row.length > 1
              ? (lot.level ? '' : '买后 ') + row.length + ' 栋连排 · 停任一格收 ' + priceText(rent(g, index, l || 1, seat))
              : '同侧相邻的房屋归同一人就能连排'}
          </b>
          <div>
            {t.row.map((i) => {
              const linked = row.includes(i)
              const { owner: landlord, level } = g.lots[i]
              const status = landlord < 0 ? '待售' : landlord === owner ? '未连排' : landlord === seat ? '我的' : '他人'
              return (
                <span key={i} className={linked ? 'linked' : ''} aria-current={i === index}>
                  <svg viewBox="0 0 24 20" aria-hidden="true">
                    <path fill="#fffcdf" stroke="#70402a" d="M4 9v10h16V9l-8-6Z" />
                    <path
                      fill={linked ? colors[owner] : colors[landlord] ?? '#a9b9c7'}
                      stroke="#70402a"
                      strokeLinejoin="round"
                      d="M1 10 12 1l11 9-2 2-9-7-9 7Z"
                    />
                    <path fill="#905431" d="M9 19v-6a3 3 0 0 1 6 0v6Z" />
                  </svg>
                  {boards[g.map][i].name}
                  <strong>{linked ? priceText(baseRent(g.map, i, i === index ? l || 1 : level)) : status}</strong>
                </span>
              )
            })}
          </div>
        </div>
      )}
      <div className="row previewLine">
        <b>{row.length > 1 ? '各级整排租金' : '各级租金'}</b>
        {l !== lot.level ? (
          <button onClick={() => view(undefined)}>查看现状</button>
        ) : (
          <small>点等级预览</small>
        )}
      </div>
      <div className="rents">
        {[1, 2, 3, 4].map((v) => (
          <button key={v} aria-pressed={v === l} onClick={() => view(v)}>
            {v} 级<b>{priceText(rent(g, index, v, seat))}</b>
          </button>
        ))}
      </div>
      {sale && canSell && (
        <p className="saleImpact">
          <b>售后现金 {priceText(sale.cash)} · 总资产 −{priceText(-sale.gain)}</b>
          <span>六折卖出后，{afterSale || '不再收取本处 ' + priceText(rent(g, index)) + ' 租金'}</span>
        </p>
      )}
      {sale && !canSell && <p>{pastLastRoll(g, seat) ? '最后一回合已掷骰，不能再卖房。' : '轮到你时，掷骰前可以卖房。'}</p>}
      {(locate || sale || routeButton) && (
        <div className="row propertyActions">
          {locate && (
            <button className="soft" onClick={locate}>
              <LocateFixed size={18} />
              定位房屋
            </button>
          )}
          {sale ? (
            <button className="btn blue" disabled={!canSell} onClick={sell}>
              出售 {lot.level} 级房 · +{priceText(resale(g, index))}
            </button>
          ) : routeButton}
        </div>
      )}
    </section>
  )
}
