export const modes = { story: '闯关冒险', endless: '无尽模式', pvp: '竞技对战' }
export type Mode = keyof typeof modes

export const cats = [
  { name: '煤球', color: '#ff766f', trait: '初始火力 +1', role: '红围巾的爆破手，能听出晶石深处的心跳。' },
  { name: '雪团', color: '#5df2ec', trait: '自带 1 层护盾', role: '发明家，也是星火号飞船的领航员。' },
  { name: '橘饼', color: '#ffc352', trait: '初始速度 +1', role: '风车镇的邮差，从来没送丢过一封信。' },
  { name: '葡萄', color: '#c3a0ff', trait: '初始弹仓 +1', role: '守夜猫的学徒，偷偷收藏坠落的星屑。' },
]

export const regions = [
  {
    name: '风铃草原', boss: '荆棘大王', mark: 'leaf',
    terrain: 'grass', tip: '高草能挡一次爆风，但草里会着火。躲到草后面，别站在草里。',
    intro: '昨夜，星火灯塔突然熄灭，托起群岛的风也停了。煤球在草丛里捡到一封信，信封上印着失踪多年的守灯猫爪印。',
    stages: ['风车镇外', '失落的果园', '荆棘王庭'],
    endless: ['风车回廊', '溪谷牧场', '荆篱花冠'],
    end: '荆棘散去，第一块灯芯还在发热。信上只写了一行字。“千万别让灯塔再亮起来。”',
  },
  {
    name: '潮汐遗迹', boss: '潮汐领主', mark: 'wave',
    terrain: 'water', tip: '爆风到第一格水面就停，木桥却会传火。骑上气垫艇可以绕开桥头。',
    intro: '雪团发现海水正顺着瀑布倒流。退潮的石阶通向古老的蓄水池，墙上刻着四只猫围住一团黑影。',
    stages: ['逆流浅滩', '沉钟长廊', '深海祭坛'],
    endless: ['水镜双闸', '潮声栈道', '旋涡祭台'],
    end: '第二块灯芯里藏着一段回声。原来灯塔每亮一夜，就会在底下投出一道活着的影子。',
  },
  {
    name: '琥珀熔炉', boss: '重甲炉心', mark: 'flame',
    terrain: 'vent', tip: '用爆风点燃喷口，马上离开十字范围。喷口会向四面各喷两格火。',
    intro: '橘饼把最后一封信送进熔炉。炉火照亮了一张旧图纸，灯塔最初有两根引线，另一根通往云层之上。',
    stages: ['矿车岔口', '流火锻场', '赤铁之心'],
    endless: ['余烬分流', '悬炉天桥', '龙骨铸场'],
    end: '第三块灯芯归位，巨大的烟囱忽然吹出清风。图纸背面浮现了一条航线，终点是月亮下的浮城。',
  },
  {
    name: '月影浮城', boss: '蚀月之影', mark: 'moon',
    terrain: 'star', tip: '在星纹台放弹，四个斜角也会被炸到。气垫艇可以冲过一格断崖。',
    intro: '葡萄认出了守灯猫的笔迹。师父一直在塔顶用自己的影子困住怪物。现在，轮到小队点燃另一根引线了。',
    stages: ['云上站台', '倒悬星桥', '长夜灯塔'],
    endless: ['望星阶梯', '双月桥', '星环灯阵'],
    end: '两根引线同时闪耀，灯塔第一次向脚下投出光芒。影子化作萤火，老守灯猫从光里走来。风车又转了，群岛重新升上夜空。',
  },
]
export const storyLength = regions.length * 3
export function regionIndex(floor: number) { return Math.floor((floor - 1) / 3) % regions.length }
export function stageName(floor: number) {
  const region = regions[regionIndex(floor)]
  const stages = (floor - 1) % (2 * storyLength) < storyLength ? region.stages : region.endless
  return stages[(floor - 1) % 3]
}

export const foes = {
  slime: '果冻怪', bat: '暮翼蝠', beetle: '铁甲虫', wisp: '灯火灵', ghost: '幽灵猫', boss: '守关首领',
}
export type Foe = keyof typeof foes
export const loot = {
  heart: '爱心', flame: '火力', bomb: '弹仓', boots: '疾风', star: '星屑', shield: '护盾',
}
export type Loot = keyof typeof loot

export const vehicles = {
  bike: {
    name: '疾风摩托', skill: '飞驰', brief: '移速提升，直冲 4 格',
    desc: '移动更快，向前冲刺最多 4 格。', cooldown: 5,
  },
  drill: {
    name: '钻头车', skill: '破箱', brief: '冲刺可钻碎一个木箱',
    desc: '冲刺 2 格，钻碎遇到的第一个木箱并停在箱子所在的格子。无法钻破岩石和火药箱。', cooldown: 6,
  },
  skiff: {
    name: '气垫艇', skill: '飞跃', brief: '水上加速，跃过窄断崖',
    desc: '可驶入水道，水上更快但不能放弹。冲刺 2 格，能越过一格断崖。', cooldown: 5,
  },
}
export type Vehicle = keyof typeof vehicles
export function vehicleTip(ride: typeof vehicles[Vehicle], blur = false) {
  if (blur) return ride.desc + '流星尾巴生效，冷却 ' + ride.cooldown / 2 + ' 秒，无敌 0.9 秒。'
  return ride.desc + (ride === vehicles.bike ? '无敌时间稍短，适合抢道。' : '') + '冷却 ' + ride.cooldown + ' 秒。'
}

export const relics = {
  fire:   { name: '星火灯芯', icon: 'flame', desc: '爆炸向四面各延伸 1 格。', tier: 0 },
  pack:   { name: '口袋工坊', icon: 'bomb', desc: '可同时放置的炸弹增加 1 枚。', tier: 0 },
  sprint: { name: '疾风长靴', icon: 'boots', desc: '每走一格少用一拍，持续整场冒险。', tier: 0 },
  milk:   { name: '月光牛奶', icon: 'heart', desc: '生命上限增加 1，立即恢复 2 点生命。', tier: 0 },
  rest:   { name: '暖炉午睡', icon: 'fish', desc: '补满生命，再获得 1 层护盾。', tier: 0 },
  charge: { name: '雷光罐头', icon: 'tin', desc: '接下来 5 枚炸弹额外造成 1 点伤害。', tier: 0 },
  guard:  { name: '海蓝琥珀', icon: 'shield', desc: '护盾立即补到 3 层。', tier: 0 },
  bubble: { name: '潮汐铃铛', icon: 'bell', desc: '每关开始时获得 1 层护盾，最多 3 层。', tier: 1 },
  pierce: { name: '破岩钻头', icon: 'drill', desc: '每个方向的爆风能穿透首个木箱。', tier: 1 },
  frost:  { name: '霜花引信', icon: 'ice', desc: '爆炸冻结小怪 2 秒，冻结首领半秒。', tier: 1 },
  blur:   { name: '流星尾巴', icon: 'dash', desc: '闪避和载具技能冷却减半，使用时无敌 0.9 秒。', tier: 1 },
  magnet: { name: '贪吃磁铁', icon: 'magnet', desc: '吸取 2 格内的掉落物。多余的爱心和护盾留给需要的队友。', tier: 1 },
  greed:  { name: '幸运金鱼', icon: 'star', desc: '星屑收益翻倍。木箱更容易掉道具，在星屑宝藏关必掉。', tier: 1 },
  pulse:  { name: '风暴线圈', icon: 'coil', desc: '连锁引爆时伤害翻倍，额外得 50 分。直接放进火里不算连锁。', tier: 1 },
  bloom:  { name: '花火之种', icon: 'flower', desc: '爆风额外覆盖炸弹四个斜角的格子。', tier: 1 },
  feast:  { name: '猎手饭盒', icon: 'bento', desc: '本次冒险每击败 5 只怪物，缺血时恢复 1 点生命。', tier: 1 },
  charm:  { name: '护身猫爪', icon: 'paw', desc: '抵挡一次自己的爆风，12 秒后恢复。', tier: 2 },
  echo:   { name: '回音海螺', icon: 'wave', desc: '首爆 0.9 秒后沿原路再炸。看到双叹号快离开。', tier: 2 },
  spark:  { name: '雷光陨星', icon: 'bolt', desc: '本次冒险每放 3 枚炸弹，第 3 枚伤害 +1、火力 +2。', tier: 2 },
  revive: { name: '第九条命', icon: 'wing', desc: '倒下时立即恢复 3 点生命。生效一次。', tier: 2 },
} as const
export type Relic = keyof typeof relics
export const tiers = ['普通', '稀有', '传说']
export const mutators = {
  normal: '平静', rush: '疾行怪群', rain: '坠星雨', rich: '星屑宝藏', armor: '铁甲祝福', dusk: '短引线',
}
export type Mutator = keyof typeof mutators
export const modifierHints: Record<Mutator, string> = {
  normal: '炸开木箱寻找道具。放弹后绕到拐角，躲开十字爆风。',
  rush: '这关怪物跑得更快。用炸弹封住狭窄的路口。',
  rain: '星火瞄准队员脚下，离开红格就能躲开。',
  rich: '木箱更容易掉道具。带幸运金鱼的队员拆箱必掉。',
  armor: '小怪多 1 血，错开引爆。用强化弹，或等黄条消失再炸。',
  dusk: '炸弹约 1.6 秒后爆炸。放弹后尽快撤离。',
}
