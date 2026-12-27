import type { Mode } from './catalog.ts'
import { contracts, regions, weather } from './catalog.ts'
import { pools, type Relic } from './relics.ts'

export type Point = { x: number, y: number }
export type Platform = Point & {
  w: number, kind: 'ground' | 'ledge' | 'bridge' | 'cave' | 'ruin'
}
export type ObjectKind = 'chest' | 'well' | 'shop' | 'shrine' | 'bell' | 'note' | 'spring'
  | 'gate' | 'secret' | 'diary' | 'cache' | 'lens' | 'altar' | 'relay' | 'trial' | 'station' | 'lamp' | 'sail' | 'tram' | 'express'
export type Site = Point & {
  kind: ObjectKind, value: number, item?: Relic
}
export type Stage = {
  seed: number, region: number, width: number, ground: Platform[], sites: Site[],
  weather: number, contract: number, puzzle: number[], hidden: number, layout: number,
  partner:number, track:[Point,Point], parcels:number[],
  express?:{site:number,rings:Point[]},
  vault: (Point & {lights:number}) | null, hazard: Point[], goal: number, entrance: number, patrols: (Point & {kind: number})[]
}

// 每个路标对应起点以东第几座岛、该岛第几层。折返路线也可由多名信使分段接力。
export const expressRoutes=[
  {title:'逐浪',seconds:19,path:[[1,1],[2,0],[3,1],[4,0],[5,1]]},
  {title:'云端',seconds:24,path:[[1,2],[2,2],[3,2],[4,2],[5,2]]},
  {title:'折返',seconds:26,path:[[1,1],[2,2],[3,1],[2,0],[3,0],[4,1],[5,1]]}
] as const

export const wiring=[0b0011,0b0111,0b1110,0b1100]
export const sounds = ['日', '月', '星']
export const siteNames: Record<ObjectKind, string> = {
  chest: '补给箱', well: '疗养泉', shop: '漂流商店', shrine: '潮汐祭坛', bell: '音钟',
  note: '褪色的谱子', spring: '弹射气流', gate: '渡口大钟', secret: '暗潮之门', diary: '漂流来信',
  cache: '隐秘邮袋', lens: '星盘', altar: '回信匣', relay: '引路灯', trial: '黑潮挑战', station:'邮站', lamp:'灯阵', sail:'黑帆', tram:'空中邮路',express:'萤火专递'
}

// 滑索走一条拱形航线，经过的邮包、车钩和信使共享同一条曲线。
export function trackHeight([a,b]:Stage['track'],x:number) {
  const t=(x-a.x)/(b.x-a.x)
  return (1-t)**2*a.y+2*t*(1-t)*48+t*t*b.y
}

export function hashSeed(value: string): number {
  let n = 2166136261
  for (const letter of value) n = Math.imul(n ^ letter.charCodeAt(0), 16777619)
  return n >>> 0
}

export function roll(source: { seed: number }): number {
  source.seed = (Math.imul(1664525, source.seed) + 1013904223) >>> 0
  return source.seed / 4294967296
}

export function prize(source: {seed: number}, floor = 0, avoid: Relic[] = []): Relic {
  const chance = roll(source)
  const grade = Math.max(floor, chance < 0.022 ? 3 : chance < 0.15 ? 2 : chance < 0.48 ? 1 : 0)
  const options = pools[grade].filter(id => !avoid.includes(id))
  return options[Math.floor(roll(source) * options.length)]
}

function regionAt(rng:{seed:number},chapter:number) {
  return chapter===4 ? 8 : chapter*2+Math.floor(roll(rng)*2)
}

export function makeStage(key: string, mode: Mode, depth: number, detour = 0, black = false): Stage {
  const prefix=key+':'+mode+':'
  const title=prefix+depth+':'+detour
  const seed=hashSeed(title+(black?':黑帆':''))
  const rng = { seed }
  const int = (n: number) => Math.floor(roll(rng) * n)
  const shuffle = <T>(items: T[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = int(i + 1)
      ;[items[i], items[j]] = [items[j], items[i]]
    }
    return items
  }
  const chapter = (depth - 1) % 5
  const region = detour || (black?regionAt({seed:hashSeed(title)},chapter)^1:regionAt(rng,chapter))
  const layout = int(5)
  const ground: Platform[] = []
  const sites: Site[] = []
  const hazard: Point[] = []
  const roofs:Point[]=[]
  const decks:Platform[][]=[]
  function site(kind: ObjectKind, x: number, y: number, value = 0, item?: Relic) {
    sites.push(item ? { kind, x, y, value, item } : { kind, x, y, value })
  }
  const A = (x: number, y: number, w: number, kind: Platform['kind']): Platform => {
    const block = { x, y, w, kind }
    ground.push(block)
    return block
  }
  const count = detour ? 6 : 8 + int(3) + (chapter === 4 ? 1 : 0)
  const cave = 1 + int(count - 2)
  const order = shuffle([0,1,2])
  const puzzle = shuffle([0,1,2])
  if (depth > 1 && int(2)) puzzle.push(int(3))
  const hidden = 9 + int(2)
  const entrance = 372
  let y = entrance
  let x = 368
  A(0, y, x, 'ground')
  A(228, y - 74, 128, 'ledge')
  A(38, y - 145, 134, 'ruin')
  site('chest', 177, y, 0)
  site('diary', 270, y - 74)
  if (!detour) site('note', 310, y)
  else site('lens', 310, y)
  site('relay', 92, y - 145)
  const shops = shuffle<ObjectKind>(['well', 'shrine', 'chest', 'shop', 'chest', 'trial', 'shop', 'shrine', 'chest', 'well', 'chest'])
  const stops = [1,Math.floor(count/2),count-3]
  const missions=shuffle([0,1,2])
  const bells = [0, Math.floor(count / 2) - 1, count - 2]
  // 下层主路的高度差和间隙独立限制。上层支路从每个主岛都能用二段跳进入。
  for (let i = 0; i < count; i++) {
    const gap = 20 + int(layout === 3 ? 59 : 43)
    const w = 158 + int(101)
    const rise = layout === 0 ? (i < count / 2 ? -31 : 30)
      : layout === 1 ? (i % 2 ? -38 : 38)
      : layout === 2 ? (i < count / 2 ? 24 : -28) : int(85) - 42
    y = Math.min(406, Math.max(262, y + rise))
    x += gap
    const center = x + Math.floor(w / 2)
    const upperY = y - 62 - int(25)
    const highY = upperY - 62 - int(28)
    const left = int(2) === 1
    decks.push([
      A(x, y, w, 'ground'),
      A(x + (left ? -9 : w - 124), upperY, 132, int(2) ? 'ledge' : 'bridge'),
      A(x + (left ? w - 112 : -6), highY, 118, 'ruin')
    ])
    if (layout === 4 || int(3) === 0) {
      A(x - gap - 18, highY - 47, 92 + gap, 'bridge')
    }
    const bell = bells.indexOf(i)
    if (bell >= 0) {
      if (detour) site('lens', center, y, bell + 1)
      else site('bell', center, y, order[bell])
    } else if (!detour && stops.includes(i)) {
      site('station',center,y,missions[stops.indexOf(i)])
    } else if (i === count - 1) site('well', center, y)
    else if (int(2)) site('spring', x + 45, y)
    else hazard.push({ x: center, y })
    const kind = shops[i]
    site(kind, x + (left ? 57 : w - 58), upperY, kind === 'chest' ? 1 : 0, kind === 'shop' ? prize(rng, 1) : undefined)
    if (i === cave) {
      A(x + 8, y + 62, w - 16, 'cave')
      site('cache', center, y + 62, 0, prize(rng, 2))
    }
    if (i % 3 === 1) site('chest', x + (left ? w - 53 : 55), highY, 2)
    else if (i === 0) site('well', x + (left ? w - 53 : 55), highY)
    else roofs.push({x:x+(left?w-53:55),y:highY})
    x += w
  }
  const goal = x + 294
  const width = x + 556
  const dock=A(x, y, 556, 'ground')
  const ledge=A(x + 10, y - 69, 152, 'ledge')
  A(x + 388, y - 69, 136, 'ledge')
  decks.push([dock,ledge,A(goal - 88, y - 143, 176, 'ruin')])
  const next=regionAt({seed:hashSeed(prefix+(depth+1)+':0')},depth%5)
  site('gate',goal,y,next)
  if (next!==8 && !(mode==='story' && depth===5)) site('sail',goal-207,y-69,next^1)
  if (detour) site('altar', goal + 146, y)
  else site('secret', goal + 146, y)
  site('relay', goal, y - 143)
  const types=regions[region].foes
  const patrols=ground.filter(o=>o.kind==='ground' && o.x>0 && o.x<goal-300).map(o=>({
    x:o.x+Math.floor(o.w*0.74), y:o.y, kind:types[int(types.length)]
  }))
  const climate=depth===1 && !detour ? int(2)*3 : int(weather.length)
  const contract=int(contracts.length)
  let vault:Stage['vault']=null
  if (!detour) {
    const islands=ground.filter(o=>o.kind==='ground').slice(1,-1)
    const choices=islands.filter((o,i)=>i!==cave && !sites.some(a=>a.kind==='spring' && a.x>o.x && a.x<o.x+o.w))
    const island=choices[int(choices.length)]
    const center=island.x+Math.floor(island.w/2)
    // 从全亮的状态逆拨两至三次，保证每个种子都有解。
    const switches=shuffle([0,1,2,3]).slice(0,2+int(2))
    const lights=switches.reduce((mask,i)=>mask^wiring[i],15)
    vault={x:center,y:island.y+76,lights}
    A(center-78,vault.y,156,'cave')
    for(let i=0;i<4;i++) site('lamp',center-66+44*i,vault.y,i)
  }
  const start=roofs[roofs.length>4?int(2):0]
  const end=roofs[roofs.length-1]
  site('tram',start.x,start.y,1)
  site('tram',end.x,end.y,-1)
  const parcels=[.22,.5,.78].map(u=>Math.round(start.x+(end.x-start.x)*(u+(int(5)-2)*.01)))
  const partner=mode==='endless' && region===8 && depth>=10 ? [0,1,2,3,4,5,6,7,9,10][int(10)] : -1
  let express:Stage['express']
  if(!detour) {
    // 第三、四座岛各有一个空置高台，避开滑索起点。末站最远落在渡口。
    const post=roofs[0]===start?roofs[1]:roofs[0]
    const base=post===roofs[0]?2:3
    const route=int(expressRoutes.length)
    const rings=expressRoutes[route].path.map(([ahead,row])=>{
      const tile=decks[base+ahead][row]
      return {x:tile.x+Math.floor(tile.w/2)+(row?34:43),y:tile.y}
    })
    express={site:sites.length,rings}
    site('express',post.x,post.y,route)
  }
  // 猎潮行动不必原地等精英。倒数第二个空高台避开滑索和萤火旗，追加到末尾保留存档里的设施编号。
  if(contract===5 && !sites.some(o=>o.kind==='trial')) {
    const roof=roofs[roofs.length-2]
    site('trial',roof.x,roof.y)
  }
  return {
    seed, region, width, partner, express, track:[start,end], parcels, ground, sites, weather:black?6:climate, vault,
    contract, puzzle, hidden, layout, hazard, goal, entrance, patrols
  }
}
