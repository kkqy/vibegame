import type { Run } from './state.ts'

export const grades = ['常见', '稀有', '史诗', '传说'] as const
export const gems = ['#e1e9df', '#5cd9fd', '#dd96ff', '#ffc15f'] as const

function stormEffect(count:number,charged=false) {
  return '弹道或双刃每命中 '+(charged?2:4)+' 次，电击附近其他敌人，基础伤害 '+36*count
}

function harpoonEffect(count:number) {
  return '弹道或双刃每命中 7 次，射出穿透长矛，基础伤害 '+53*count
}

function frostEffect(count:number) {
  return '弹道或双刃使潮兽减速 '+count+' 秒，守卫免疫'
}

function emberEffect(count:number) {
  return '弹道或双刃点燃敌人，每秒造成 '+12*count+' 点伤害'
}

// 每一行的图形编号对应绘制图标的轮廓，同一轮廓可按品级和家族变色。
export const relics = {
  shell: ['回音弹壳', '所有攻击伤害提高 12%', 0, 0],
  oil: ['精密润滑剂', '普通攻击速度提高 12%', 0, 1],
  glass: ['单片瞄镜', '暴击概率提高 7 个百分点', 0, 2],
  heart: ['珊瑚心脏', '生命上限增加 22 并恢复等量生命', 0, 3],
  sole: ['防水鞋', '移动速度提高 9%', 0, 4],
  spring: ['风箱弹簧', '跳跃力度提高 8%', 0, 5],
  tea: ['焙海茶', '每 3 秒恢复 2 点生命', 0, 6],
  magnet: ['马蹄磁铁', '自动收集范围增加 80', 0, 7],
  key: ['黄铜钥匙', '开箱费用降低 12%，最多降低 72%', 0, 8],
  stamp: ['旧邮票', '每次拾取贝币额外获得 1 枚', 0, 9],
  gear: ['定时齿轮', '战技充能速度提高 16%', 0, 10],
  plate: ['叠层钢板', '每次受伤减少 2 点伤害', 0, 11],
  soda: ['汽水罐', '消灭敌人时恢复 1 点生命', 0, 12],
  tail: ['短尾帆', '冲刺充能速度提高 16%', 0, 13],
  note: ['航海笔记', '消灭敌人获得的经验提高 15%', 0, 14],
  blade: ['鲨齿匕首', '对附近的敌人伤害提高 25%', 0, 15],
  prism: ['三棱镜', '每轮普攻额外射出一枚半伤光弹', 1, 16],
  feather: ['鸥羽', '额外获得一次空中跳跃', 1, 13],
  frost: ['冷冻胶囊', frostEffect(1), 1, 12],
  ember: ['余烬灯芯', emberEffect(1), 1, 17],
  battery: ['深水电池', '绝技充能速度提高 20%', 1, 0],
  leech: ['虹吸花', '伤害的 2% 转为生命。无尽第 15 段起，每击最多按基础威力的 1.5 倍计算', 1, 18],
  seed: ['潮生种子', '过关时生命上限永久增加 15', 1, 1],
  vial: ['甘露滴瓶', '所有治疗效果增强 30%', 1, 1],
  ribbon: ['逆风缎带', '在空中造成的伤害提高 26%', 1, 13],
  stone: ['避潮石', '每次冲刺增加 4 点护盾，最多 60 点', 1, 19],
  gun: ['袖珍炮台', '一架无人机跟随并自动射击', 1, 20],
  coin: ['双面贝币', '免费刷新一次每个遗物箱的选项', 1, 9],
  thorn: ['海胆护肩', '受伤时反击周围敌人，造成 45 点伤害', 1, 11],
  flute: ['猎鲸哨', '对精英和首领的伤害提高 25%', 1, 21],
  scope: ['远洋望镜', '暴击伤害提高 60 个百分点', 1, 2],
  fuse: ['雷管', '击败敌人时爆炸，基础伤害 30', 1, 22],
  storm: ['风暴线圈', stormEffect(1), 2, 5],
  flag: ['升帆旗', '使用战技后，攻速提高 60% 持续 3 秒', 2, 13],
  watch: ['怀表', '受伤后的无敌时间延长 0.35 秒', 2, 10],
  pearl: ['海月宝珠', '每 8 秒获得 15 点护盾，最多 60 点', 2, 19],
  sun: ['人造日轮', '环绕你的太阳持续灼烧附近敌人', 2, 17],
  cross: ['急救箱', '每次升级时，全队恢复 25% 最大生命', 2, 3],
  saw: ['裂浪锯片', '冲刺时沿途造成 80 点伤害', 2, 15],
  hammer: ['锻潮锤', '敌人剩余生命低于 10% 时直接击破，上限 25%', 2, 23],
  echo: ['双生回声', '每 5 轮普攻额外发射一轮', 2, 16],
  map: ['潮汐地图', '每到一片新海域获得 35 枚贝币', 2, 14],
  star: ['归航星', '全队覆灭时复苏并恢复 60% 生命，消耗一颗', 3, 24],
  crown: ['末代皇冠', '每持有 20 枚贝币提高 5% 伤害，上限 100%', 3, 25],
  wing: ['天际之翼', '起跳时发出一圈追踪飞羽', 3, 13],
  anchor: ['永恒船锚', '受到的伤害降低 28%，多层相乘', 3, 7],
  moon: ['双月冕', '发动绝技后全队回复 30% 最大生命', 3, 25],
  wrap: ['船医绷带', '开箱时全队恢复 10 点生命，救援速度提高 25%', 0, 26],
  bounty: ['悬赏单', '每击败 6 个敌人获得 8 枚贝币', 0, 27],
  sight: ['准星吊坠', '攻击远处的敌人时伤害提高 24%', 0, 28],
  compass: ['救生罗盘', '拾取生命球时获得 5 点护盾，最多 60 点', 0, 29],
  flare: ['救生焰火', '受到攻击时向四周放出 6 枚追踪火花', 1, 30],
  spool: ['蓄力线轴', '暴击使战技冷却缩短 0.25 秒', 1, 31],
  rudder: ['折返舵', '冲刺结束时发射 3 枚追踪弹', 1, 32],
  lens: ['聚焦水晶', '拥有护盾时伤害提高 18%', 1, 33],
  harpoon: ['捕潮矛', harpoonEffect(1), 2, 34],
  moss: ['夜光苔', '击败精英或点亮邮站时，全队恢复 18% 生命', 2, 35],
  shoal: ['银鳞鱼群', '击败敌人时，3 条银鱼会继续追击附近的目标', 3, 36],
  aurora: ['白夜极光', '施放绝技后持续 6 秒落下追击敌人的光柱', 3, 37],
  letter: ['无字回信', '所有伤害提高 35%，每秒恢复 1 点生命', 3, 14]
} as const

// 每次经过无尽灯塔时，所选航线附赠一件同名信物。再到灯塔时替换航线，背包里的信物保留。
export const tides={
  sun:['逐日航线','每 4 秒向周围释放一次大范围冲击波'],
  ribbon:['飞鸟航线','多一次空中跳跃，空中普攻速度提高 50%'],
  map:['商船航线','补给箱与商店半价，精英掉落双倍贝币'],
  watch:['静时航线','敌弹减速 35%，冲刺冷却减半'],
  vial:['春雨航线','溢出的治疗转为护盾，最多 80 点'],
  battery:['奔雷航线','绝技冷却减半，施放绝技重置战技']
} as const
export type Tide=keyof typeof tides

export type Relic = keyof typeof relics
export type Bag = Partial<Record<Relic, number>>
// 只列出再拿一件也不会增强的遗物。单片瞄镜加上初始 5% 暴击率，14 件时必定暴击。
export const rewardCaps:Bag={hammer:3,key:6,spring:6,sole:10,glass:14,pearl:4}

export function relicLimit(item:Relic,bag:Bag) {
  if(item==='pearl' && bag.plate) return 2
  return rewardCaps[item]??Infinity
}

export function pearlCharge(bag:Bag,count:number) {
  return count*(bag.plate?30:15)
}

export const relicIds = Object.keys(relics) as Relic[]
export const pools = grades.map((_, g) => relicIds.filter(id => relics[id][2] === g && id !== 'letter'))

export function leechLimited(s:Run) {
  return s.mode==='endless' && s.depth>=15
}

// 预览时传入选好后的件数，让组合触发间隔、击破线和基础伤害与拾取后相同。
export function relicEffect(item:Relic,s:Run,count:number) {
  const bag=s.bag
  if(item==='leech') {
    return '伤害的 '+2*count+'% 转为生命'+(leechLimited(s)?'，每击最多按基础威力的 1.5 倍计算':'')
  }
  if(count>relicLimit(item,bag)) return '已达上限，效果不再叠加'
  if(item==='pearl') {
    const amount=pearlCharge(bag,count)
    return '每 8 秒'+(amount===60?'补足 60 点护盾':'补充 '+amount+' 点护盾，上限 60')+(bag.plate?'（含铁壁）':'')
  }
  if(item==='glass' && count===rewardCaps.glass) return '暴击率达到 100%'
  if(item==='frost') return frostEffect(count)
  if(item==='ember') return emberEffect(count)
  if(item==='storm') return stormEffect(count,!!bag.battery)
  if(item==='harpoon') return harpoonEffect(count)
  if(item==='hammer' && count>1) return '命中后生命低于 '+Math.min(25,count*10)+'% 时直接击破'
  return relics[item][1]
}

export const combos: [string, Relic, Relic, string][] = [
  ['沸腾', 'ember', 'frost', '直接伤害提高 20%，对守卫也有效'],
  ['流星', 'wing', 'ribbon', '在空中暴击率额外增加 25 个百分点'],
  ['磁暴', 'storm', 'battery', '每 2 次命中触发闪电'],
  ['白帆', 'flag', 'tail', '冲刺也会触发升帆旗'],
  ['铁壁', 'plate', 'pearl', '自动充盾翻倍，最多补到 60 点'],
  ['盛放', 'seed', 'tea', '焙海茶每次额外恢复 6 点生命'],
  ['黄金航道', 'stamp', 'key', '开箱额外返还 5 枚贝币'],
  ['礼花', 'fuse', 'prism', '击破爆炸的范围和伤害提高 50%'],
  ['应急包', 'wrap', 'cross', '开箱和救援时，全队额外获得 15 点护盾'],
  ['金色悬赏', 'bounty', 'stamp', '悬赏奖励改为每 3 次击败发放'],
  ['神射手', 'sight', 'scope', '远距离攻击的暴击率提高 20 个百分点'],
  ['寻宝人', 'compass', 'magnet', '每拾取一份贝币，战技冷却缩短 0.2 秒'],
  ['校时', 'spool', 'glass', '暴击也会缩短绝技冷却 0.25 秒'],
  ['破浪', 'rudder', 'saw', '冲刺结束发射的追踪弹数量翻倍'],
  ['碎光', 'lens', 'stone', '护盾耗尽时引发冲击波，震晕身边的潮兽'],
  ['不落月', 'aurora', 'moon', '极光持续时间延长至 9 秒']
]

// 背包从已持有的一件看还缺什么，选择奖励时从待领取的一件看能触发什么。
export function pairings(bag:Bag,item:Relic) {
  return combos.filter(([,a,b])=>(a===item || b===item) && !!bag[a]!==!!bag[b])
}
