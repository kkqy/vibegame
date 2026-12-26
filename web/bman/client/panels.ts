import { cats, modes, regions, relics, type Mode, type Relic, tiers } from '../shared/content.ts'
import type { Profile, Ranking } from '../shared/protocol.ts'
import { icon } from './art.ts'
import { tile, escape } from './menu.ts'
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
    <div class="stats"><div><b>${profile.stats.cleared} / 12</b>闯关进度</div><div><b>${profile.stats.endless}</b>无尽通关</div><div><b>${profile.stats.wins}</b>竞技获胜</div></div>
    <p class="sub center spaced">累计完成 ${profile.stats.games} 局　闯关最高 ${profile.stats.best} 分</p>
    <div class="actions">${button('portal', '返回游戏大厅')}${button('close', '返回', 'gold')}</div>`)
}
export function settings() {
  const sliders = (['music', 'effects'] as const).map((key, i) => `
    <label class="setting">${['背景音乐','游戏音效'][i]}<input type="range" name="${key}" min="0" max="100" value="${prefs[key]}"><output>${prefs[key]}</output></label>`).join('')
  const switches = (['mute', 'preview', 'shake'] as const).map((key, i) => {
    const on = key === 'mute' ? !prefs.mute : prefs[key]
    return `<div class="setting">${['游戏声音','爆风预警','画面震动'][i]}<button class="switch ${on ? 'active' : ''}" data-do="toggle:${key}" role="switch" aria-checked="${on}">${on ? '开启' : '关闭'}</button></div>`
  }).join('')
  return panel('游戏设置', 'gear', sliders + switches + '<div class="actions">' + button('close', '完成', 'gold') + '</div>')
}
export function catPicker(active: number, locked: number[] = []) {
  return `<div class="cats">${cats.map((c, i) => `<button type="button" class="cat ${i === active ? 'active' : ''}" aria-pressed="${i === active}" data-do="cat:${i}" ${locked.includes(i) ? 'disabled' : ''}>${icon('cat-' + i)}${c.name}</button>`).join('')}</div>`
}
export function adventure(profile: Profile, cat: number, story: boolean, chapter: number) {
  const cards = regions.map((r, i) => {
    const locked = i * 3 > profile.stats.cleared
    return `<button class="chapter ${i === chapter ? 'active' : ''}" data-do="chapter:${i}" aria-pressed="${i === chapter}" ${locked ? 'disabled' : ''}>
      <div class="banner land${i}">${locked ? icon('lock') : ''}</div>
      <span>${r.name}</span><small>第 ${i * 3 + 1}–${i * 3 + 3} 关</small></button>`
  }).join('')
  const body = story ? `
    <div class="chapters">${cards}</div>
    <p class="tale">${regions[chapter].intro}</p>` : `
    <div class="endless-view">
      <div class="banner land3"></div><div><h3>无尽的长夜</h3><p>灯塔的影子正在蔓延。每过一关，群岛都会变换模样。收集遗物，每三关迎战一位首领，看你能走多远。</p>
      <p class="spaced">最佳纪录　<strong>${profile.stats.endless} 关</strong></p></div>
    </div>`
  return panel(story ? '闯关冒险' : '无尽模式', story ? 'sword' : 'infinity', body + `
    <div class="split"><h3>选择出战伙伴</h3><span class="display trait">${cats[cat].name} · ${cats[cat].trait}</span></div>
    ${catPicker(cat)}
    <div class="actions">${button('startSolo', story && chapter > 0 ? '从第 ' + (chapter * 3 + 1) + ' 关出发' : '开始冒险', 'gold', 'paw')}</div>
    <p class="sub center spaced">移动躲开十字爆风，消灭全部怪物即可过关</p>`)
}
export function guide(index: number) {
  const entries = [
    ['bomb', '放置炸弹', '倒计时结束后，爆风沿十字扩散。石墙挡火，木箱会被炸碎。引爆另一枚炸弹可触发连锁。'],
    ['dash', '闪避', '向前冲刺两格，可越过炸弹，短暂无敌。撞到障碍也能原地闪避。冷却 5 秒。'],
    ['wave', '潮汐门', '走进发光的蓝色圆环可瞬间到达另一个圆环。如果出口有炸弹，传送会暂时失效。'],
    ['hot', '火药箱', '带炸弹标记的红色箱子被引燃后，会沿十字再炸 3 格。小心连环爆炸！'],
    ['lamp', '长夜灯塔', '用爆风点亮两盏金灯，破除蚀月之影的护盾。可以把炸弹直接放在灯上。'],
    ['sword', '冒险', '消灭所有敌人，选择遗物进入下一关。每三关有一位首领。倒下的队友会在下一关复活。'],
    ['group', '联机', '合作时注意自己的爆风，队友不会炸伤你。竞技先赢两回合获胜，红色封锁区会淘汰玩家。最后一圈依次比较生命和当轮得分。连续三次平局则对局平手。'],
    ['star', '星屑', '消灭敌人或拾取星屑。过关时可花 3 颗刷新一次遗物。每次新冒险会重新收集。'],
  ]
  const bestiary = [
    ['slime','果冻怪','沿路游荡，转角前放下炸弹，再引它靠近。'],
    ['bat','暮翼蝠','振翅飞行，移动很快。穿过狭窄通道时留好退路。'],
    ['beetle','铁甲虫','厚重的甲壳能扛下第一次爆炸。'],
    ['wisp','灯火灵','能把脚下变成火海。看到红色预警，尽快离开。'],
    ['ghost','幽灵猫','很擅长追踪。利用拐角和连锁爆炸甩掉它。'],
    ...regions.map((r, i) => ['boss-' + i, r.boss, ['召唤荆棘，在脚下轰出十字爆风。','让潮水轮流冲刷整行和整列。','在战场上投下多枚炽热陨石。','轮流使出前三位首领的招式。用爆风点亮两盏金灯才能击伤它。'][i]]),
  ]
  const collection = (Object.keys(relics) as Relic[]).map(key => {
    const r = relics[key]
    return [r.icon, r.name, tiers[r.tier] + ' · ' + r.desc]
  })
  const rows = [entries, collection, bestiary, cats.map((c, i) => ['cat-' + i, c.name, c.role + '冒险特长为' + c.trait + '。'])][index]
  const keys = matchMedia('(pointer: coarse)').matches ? '左手滑动方向盘移动，右手点按放弹或闪避。' :
    '<kbd>WASD</kbd> 或方向键移动　<kbd>空格</kbd> 放弹　<kbd>Shift</kbd> 闪避　<kbd>Esc</kbd> 菜单'
  return panel('冒险手册', 'book', tabs(['玩法', '遗物', '敌人', '小队'], index, 'guideTab') +
    `<div class="guide">${index === 0 ? '<p>' + keys + '</p>' : index === 3 ? '<p>' + regions[0].intro + '</p>' : ''}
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
