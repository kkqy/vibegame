import { cats, modes, regions, relics, storyLength, type Mode, type Relic, tiers, vehicles, vehicleTip } from '../shared/content.ts'
import type { Profile, Ranking, Result } from '../shared/protocol.ts'
import { icon } from './art.ts'
import { tile, escape, keycap, clock } from './menu.ts'
import { prefs } from './sound.ts'

export function button(action: string, name: string, color = '', image = '', disabled = false) {
  return `<button type="button" class="btn ${color}" data-do="${action}"${disabled ? ' disabled' : ''}>${image ? icon(image) : ''}${name}</button>`
}
export function tabs(list: string[], index: number, cmd: string) {
  return `<div class="tabs">${list.map((s, i) => `<button type="button" class="${i === index ? 'active' : ''}" data-do="${cmd}:${i}" aria-pressed="${i === index}">${s}</button>`).join('')}</div>`
}
export function panel(title: string, image: string, body: string, close = 'close') {
  return `<header>${icon(image)}<h2>${title}</h2>${close ? tile(close, 'close', '关闭') : ''}</header><div class="content">${body}</div>`
}
export function account(profile: Profile, cat: number) {
  return panel(escape(profile.name), 'cat-' + cat, `
    <div class="career">
      <div class="stats"><div><b>${profile.stats.cleared} / ${storyLength}</b>闯关进度</div><div><b>${profile.stats.endless}</b>无尽通关</div><div><b>${profile.stats.wins}</b>竞技获胜</div></div>
      <p class="sub center spaced">累计完成 ${profile.stats.games} 局　闯关最高 ${profile.stats.best} 分</p>
    </div>
    <section class="recent">
      <h3>近期战绩</h3>
      <div class="records scroll" tabindex="0" role="region" aria-label="近期战绩"><p class="sub">正在读取战绩…</p></div>
    </section>
    <div class="actions">${button('portal', '返回游戏大厅')}${button('close', '返回', 'gold')}</div>`)
}
export function results(rows: Result[], id: number) {
  if (!rows.length) return '<p class="sub">完成一场冒险或真人对战后，就能在这里看到战绩。</p>'
  return rows.map(r => {
    const pvp = r.mode === 'pvp'
    const mode = pvp ? '竞技对战' : (r.solo ? '单人' : '联机') + (r.mode === 'story' ? '闯关' : '无尽')
    const won = pvp ? r.winner === id : r.mode === 'story' && r.cleared === storyLength
    const outcome = pvp ? won ? '胜利' : r.winner === -1 ? '平局' : '落败' :
      won ? '全部通关' : r.mode === 'story' ? '止步第 ' + r.floor + ' 关' : '通过 ' + r.cleared + ' 关'
    const count = pvp ? '赢 ' + r.wins + ' 回合' : '击败 ' + r.kills
    const date = new Date(r.ended * 1000)
    return `<div class="record">
      ${icon('cat-' + r.cat)}<b>${mode} · ${cats[r.cat].name}</b><strong class="${won ? 'won' : ''}">${outcome}</strong>
      <span class="record-meta"><time title="${date.toLocaleString('zh-CN')}">${date.getMonth() + 1}/${date.getDate()}</time>
        <span>用时 ${clock(r.seconds)}</span><span>${count}</span><span>${r.score} 分</span></span>
    </div>`
  }).join('')
}
export function settings() {
  const sliders = (['music', 'effects'] as const).map((key, i) => `
    <label class="setting">${['背景音乐','游戏音效'][i]}<input type="range" name="${key}" min="0" max="100" value="${prefs[key]}"><output>${prefs[key]}</output></label>`).join('')
  const switches = (['mute', 'preview', 'shake'] as const).map((key, i) => {
    const on = key === 'mute' ? !prefs.mute : prefs[key]
    const name = ['游戏声音','爆风预警','画面震动'][i]
    return `<div class="setting">${name}<button class="switch ${on ? 'active' : ''}" data-do="toggle:${key}" role="switch" aria-label="${name}" aria-checked="${on}">${on ? '开启' : '关闭'}</button></div>`
  }).join('')
  return panel('游戏设置', 'gear', `<div class="sliders">${sliders}</div><div>${switches}</div>
    <div class="actions">${button('close', '完成', 'gold')}</div>`)
}
export function catPicker(active: number) {
  return `<div class="cats">${cats.map((c, i) => `<button type="button" class="cat ${i === active ? 'active' : ''}" aria-pressed="${i === active}" data-do="cat:${i}">${icon('cat-' + i)}${c.name}</button>`).join('')}</div>`
}
function chapters(cleared: number, chapter: number) {
  const next = Math.floor(cleared / 3) + 1
  const goal = regions[next] ? '通过第 ' + next * 3 + ' 关解锁' + regions[next].name :
    cleared < storyLength ? '击败' + regions.at(-1)!.boss + '，点亮灯塔' : '全部章节已通关'
  const cards = regions.map((r, i) => {
    const start = i * 3
    const locked = start > cleared
    const marks = r.stages.map((name, j) =>
      `<i class="${start + j < cleared ? 'done' : ''}" title="${name}"></i>`).join('')
    return `<button class="chapter ${i === chapter ? 'active' : ''}" data-do="chapter:${i}" aria-pressed="${i === chapter}" ${locked ? 'disabled' : ''}>
      <div class="banner land${i}">${locked ? icon('lock') : `<div class="marks">${marks}</div>`}</div>
      <span>${r.name}</span><small>第 ${start + 1}–${start + 3} 关</small></button>`
  }).join('')
  const intro = `<p class="tale">${regions[chapter].intro}</p>`
  return `
    <details class="chapter-note"><summary>章节故事</summary>${intro}</details>
    <div class="chapters">${cards}</div>
    <div class="milestone display"><span>已过 ${cleared}/${storyLength} 关</span>${goal}</div>
    ${intro}`
}
export function adventure(profile: Profile, cat: number, story: boolean, chapter: number) {
  const body = story ? chapters(profile.stats.cleared, chapter) : `
    <div class="endless-view">
      <div class="banner land3"></div><div><h3>无尽的长夜</h3><p>穿越 24 座轮换的岛屿，收集遗物，每三关挑战首领。第 13 关起探索新路线。</p>
      <p class="spaced">最佳纪录　<strong>${profile.stats.endless} 关</strong></p></div>
    </div>`
  const action = story && profile.stats.cleared ? '从第 ' + (chapter * 3 + 1) + ' 关出发' : '开始冒险'
  return panel(story ? '闯关冒险' : '无尽模式', story ? 'sword' : 'infinity', `
    <div class="expedition">${body}</div>
    <div class="team">
      <div class="split"><h3>出战伙伴</h3><span class="display trait">${cats[cat].name} · ${cats[cat].trait}</span></div>
      ${catPicker(cat)}
      <div class="actions">${story ? button('tutorial', '新手练习') : ''}${button('startSolo', action, 'gold', 'paw')}</div>
      <p class="sub center spaced">${story && chapter > 0 ? '火力弹仓各+1，星屑遗物重新收集' : '拾取载具，消灭全部怪物过关'}</p>
    </div>`)
}
export function guide(index: number, atHome: boolean) {
  const entries = [
    ['bomb', '放置炸弹', '放弹后拐个弯，躲开十字爆风。石墙挡火，木箱会被炸碎。爆风碰到别的炸弹可触发连锁。'],
    ['bolt', '爆风预警', '浅色边框标出自己的爆风范围。橙格变红时即将爆炸，闪电表示提前引爆。队友的青色爆风不伤你，但会点燃你的炸弹。等火熄灭再放。'],
    ['ghost', '怪物近身', '前面一格出现红爪，可以松手或转向。红爪到了头顶，这一步可能撞上怪物，快闪避！'],
    ['dash', '闪避', '向前冲刺两格，可越过炸弹，短暂无敌。撞到障碍也能原地闪避。冷却 5 秒。'],
    ['ride-bike', '拾取载具', '步行时走上载具就能驾驶。骑车后，闪避键会变成这辆车的技能键。'],
    ['sword', '冒险', '消灭所有敌人，选择遗物进入下一关。每三关有一位首领。'],
    ['heart', '合作归队', `倒下 8 秒后，点「归队」或按 ${keycap('R', 'A')} 带着 2 点生命重返战场，获得 1 秒保护。每人每关一次。也可以等队友过关后复活。`],
    ['infinity', '无尽模式', '从第 10 关起，每关都有星火瞄准队员脚下。遇上坠星雨，开战 4 秒就会出现十字红区。星火落下前拐弯躲开。'],
    ['group', '联机', '倒数时找金框里的「我」。合作时，队友的爆风不会伤到你。'],
    ['cup', '竞技', '先赢两回合获胜。开局朝向最近的车。封圈时避开红格，最后一圈先比生命，再比当轮得分。连续三次平局则对局平手。'],
    ['group', '电脑陪练', '在联机大厅创建竞技房间，添加陪练后就能挑选强度。按住方向可以连续走，过路口前先转向。练习赛不计战绩和排行。'],
    ['star', '星屑', '打怪和拾取可得。每关刷新遗物先花 3 颗，再刷花 6 颗。每次新冒险从头收集。'],
  ]
  const terrain = [
    ['land-grass', '高草', regions[0].tip],
    ['land-water', '水道', '只有气垫艇能下水。爆风会烧到第一格水面，但无法继续传向对岸。'],
    ['land-bridge', '栈桥', '步行和驾驶都能过桥，炸弹也能放在桥面。桥上的爆风会沿路扩散。'],
    ['land-vent', '熔炉喷口', '喷口点燃后向四面各喷两格火。橙色虚线会提前标出第二波爆风，避开这些格子。每个喷口只能点燃一次。'],
    ['land-star', '星纹台', '在台上放置的炸弹除了十字爆风，还能炸到身边四个斜角。'],
    ['wave', '潮汐门', '走进蓝色圆环会传送到另一端。红圈提示出口可能有怪物或爆风，转向或闪避。小锁表示出口被炸弹堵住。'],
    ['hot', '火药箱', '带炸弹标记的红箱会沿十字再炸 3 格。橙色虚线变红时，快跑出火线！'],
    ['lamp', '长夜灯塔', '在灯上或斜对面的星纹台放弹。点亮两盏金灯，破除蚀月之影的护盾。'],
  ]
  const rides = Object.entries(vehicles).map(([id, v]) => ['ride-' + id, v.name, vehicleTip(v)])
  const bestiary = [
    ['slime','果冻怪','沿路游荡，转角前放下炸弹，再引它靠近。'],
    ['bat','暮翼蝠','振翅飞行，移动很快。穿过狭窄通道时留好退路。'],
    ['beetle','铁甲虫','一枚普通炸弹炸不倒它。试试强化弹，或错开两次爆炸。'],
    ['wisp','灯火灵','会点燃你脚下的格子。趁红格的四角还没合拢，赶快跑出去。'],
    ['ghost','幽灵猫','很擅长追踪。利用拐角和连锁爆炸甩掉它。'],
    ...regions.map((r, i) => ['boss-' + i, r.boss, [
      '血条下亮起十字时，准备拐弯，躲开脚下和相邻四格的荆棘。',
      '血条下的横线预告整行潮水，往上下躲。竖线则往左右躲。',
      '三点亮起，陨石将至。陨石会点燃喷口和火药箱，留意火苗旁的十字红区。',
      '轮流使出前三位首领的招式。用爆风点亮两盏金灯才能击伤它。',
    ][i]]),
  ]
  const collection = (Object.keys(relics) as Relic[]).map(key => {
    const r = relics[key]
    return [r.icon, r.name, tiers[r.tier] + ' · ' + r.desc]
  })
  const rows = [entries, terrain, rides, collection, bestiary, cats.map((c, i) => ['cat-' + i, c.name, c.role + '冒险特长为' + c.trait + '。'])][index]
  const keys = matchMedia('(pointer: coarse)').matches ? '左手滑动方向盘移动，右手点按放弹或闪避。' :
    '<kbd>WASD</kbd> 或方向键移动　<kbd>空格</kbd> 放弹　<kbd>Shift</kbd> 闪避或载具技能　<kbd>Esc</kbd> 菜单'
  const controls = `<span class="keyboard-key">${keys}</span><span class="pad-key">左摇杆或十字键移动　<kbd>A</kbd> 放弹或确认　<kbd>B</kbd> 闪避、载具技能或返回　<kbd>X</kbd> 换乘　<kbd>Start</kbd> 菜单</span>`
  const riding = `每关步行出发，走上载具就能驾驶。停下朝向障碍，箭头框会标出破箱、跨崖或越过炸弹的落点。停在另一辆车上，按 ${keycap('E', 'X')} 或点「换乘」，原车留在地上，技能冷却不变。`
  const damage = '同时炸中一个敌人，只算最强一击。敌人挨炸后会闪烁半秒，等血条上方的黄线消失就能再炸。'
  const intro = [controls, '', riding, '', damage, regions[0].intro][index]
  return panel('冒险手册', 'book', `<div class="guide scroll">
    ${tabs(['玩法', '地形', '载具', '遗物', '敌人', '小队'], index, 'guideTab')}
    ${intro ? '<p>' + intro + '</p>' : ''}
    ${atHome && index === 0 ? `<div class="actions">${button('tutorial', '新手练习', '', 'bomb')}${button('dodge', '闪避练习', '', 'dash')}</div>` : ''}
    ${atHome && index === 1 ? button('lights', '练习星纹台点灯', 'full', 'lamp') : ''}
    ${atHome && index === 2 ? button('driving', '练习破箱、换乘和飞跃', 'full', 'ride-skiff') : ''}
    ${atHome && index === 4 ? button('dodge', '练习闪避果冻怪', 'full', 'dash') : ''}
    ${rows.map(([pic, name, desc]) => `<div class="row"><b>${icon(pic)}${name}</b><p>${desc}</p></div>`).join('')}</div>`)
}
export const modeOrder: Mode[] = ['story', 'endless', 'pvp']
export function ranking(index: number, rows: Ranking[] | undefined) {
  const line = index === 0 ? '闯关分数' : index === 1 ? '通过关数' : '获胜场次'
  const table = rows === undefined ? '<div class="empty">正在读取成绩…</div>' : rows.length ?
    `<table class="ranking"><thead><tr><th>排名</th><th>冒险者</th><th>${line}</th></tr></thead>
    <tbody>${rows.map((p, i) => `<tr><td>${i + 1}</td><td>${escape(p.name)}</td><td>${[p.best, p.endless, p.wins][index]}</td></tr>`).join('')}</tbody></table>` :
    '<div class="empty">' + icon('cup') + '<h3>等你拿下第一名</h3><p class="sub">完成挑战，就有机会上榜</p></div>'
  return panel('排行榜', 'cup', tabs(modeOrder.map(m => modes[m]), index, 'rankTab') + table)
}
