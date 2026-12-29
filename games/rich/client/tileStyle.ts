import type { Tile } from '../shared/world.ts'

export type SymbolKind = Tile['kind'] | 'mine' | 'stop'

// 棋盘、路线图和指南共用同一组图案。名称和说明只出现在图例与详情里。
export const tileStyles = {
  land:   { label: '地皮', hint: '停下可买房', color: '#fff6d7', top: '#fffdf3' },
  start:  { label: '起点', hint: '顺行经过领奖', color: '#d63428', top: '#ffb344' },
  fork:   { label: '选路', hint: '选择前进方向', color: '#124069', top: '#2293a7' },
  portal: { label: '传送', hint: '跃迁到星环路', color: '#291782', top: '#7749ff' },
  gift:   { label: '抽卡', hint: '免费抽道具卡', color: '#0756c1', top: '#28deff' },
  shop:   { label: '买卡', hint: '花金币选一张', color: '#008164', top: '#53efb4' },
  gold:   { label: '宝藏', hint: '挖到金币', color: '#ca5611', top: '#ffdc37' },
  tax:    { label: '维修', hint: '支付 250 金币', color: '#b72634', top: '#ff8753' },
  event:  { label: '奇遇', hint: '有奖也有罚', color: '#6426bd', top: '#d291ff' },
  visit:  { label: '邀约', hint: '礼物二选一', color: '#cc215f', top: '#ff9ad3' },
  mine:   { label: '地雷', hint: '拦停并扣 400', color: '#bf1b46', top: '#ff926d' },
  stop:   { label: '路障', hint: '拦停第一个人', color: '#a64511', top: '#ffc643' },
} satisfies Record<SymbolKind, { label: string; hint: string; color: string; top: string }>

export const kinds = Object.keys(tileStyles) as SymbolKind[]
