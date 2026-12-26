// 地图以格心为坐标。每条街从分岔格出发，终点回到已有道路。
type Street = [x: number, z: number, path: string, main: string, side: string]
// plots 与铺路顺序一一对应，标明路旁地块位于东南西北哪侧，横杠是公共设施。
type Route = { start: [number, number]; path: string; streets: Street[]; plots: string }
export const routes: Route[] = [
  {
    start: [0, 7],
    path: 'R4 D1 R5 U1 R3 U6 L4 U1 L5 D1 L3 D6',
    plots: '-NN--W-SS-EN-NE-E-EE-N-NW-N--NN-NN-WW-WWW-N-N-N-EE-E-N-W-E-',
    streets: [
      [4, 7, 'U3 R5 U3', '金砂长滩', '灯塔栈桥'],
      [6, 0, 'D2 L4 D2 L2', '海风大道', '椰林小径'],
    ],
  },
  {
    start: [1, 7],
    path: 'R10 U2 R1 U3 L1 U2 L10 D2 L1 D3 R1 D2',
    plots: '-NS-NN--N-EE-EE-E-E-N-NN-NN-NN-EW-WW-WW-W-W--E-N-N-',
    streets: [
      [4, 7, 'U7', '花见大街', '参道'],
      [8, 7, 'U4 R4', '月泉大道', '红桥小巷'],
    ],
  },
  {
    start: [0, 7],
    path: 'R3 U1 R5 D1 R3 U7 L3 D1 L5 U1 L3 D7',
    plots: '-NN--S-SN-WN-EE-E-EE-N-NE-NN--N-NW-WW-WWW-S-S-S-N-E-N',
    streets: [
      [3, 6, 'U2 R8', '雪松镇', '极光冰桥'],
      [3, 1, 'D2 L3', '霜月雪道', '雪橇小径'],
    ],
  },
  {
    start: [2, 8],
    path: 'R8 U2 R2 U4 L2 U2 L8 D2 L2 D4 R2 D2',
    plots: '-NS-SS-SE-NN-EE-E--E-N-NN-NN-WS-WW-WW-EWW-W-N-N-NN-N-N-N-E-SN',
    streets: [
      [5, 8, 'U4 R7', '奶油街', '甜心桥'],
      [10, 2, 'L7 D2 L3', '巧克力巷', '苏打乐园'],
    ],
  },
  {
    start: [0, 6],
    path: 'R3 D2 R6 U2 R3 U5 L4 U1 L4 D1 L4 D5',
    plots: '-NS-EW-SS-NE-NN-E-EE-E-NN-NN-NN-NN-WW-WWW-N---N-EE-E-',
    streets: [
      [3, 6, 'U2 R6 U3', '驼铃商道', '绿洲捷径'],
      [6, 4, 'U4', '黄金沙丘', '月牙泉'],
    ],
  },
  {
    start: [0, 7],
    path: 'R12 U7 L12 D7',
    plots: '-NS-NN-NN-NN-EE-E-E-N-NN-NN-NN-WW-WW-WW-W-W--E-E-EN--S-S-',
    streets: [
      [3, 7, 'U7', '南岸高街', '地铁快线'],
      [9, 7, 'U7', '星光大道', '霓虹天桥'],
      [12, 4, 'L3', '摩天街', '中央大道'],
      [9, 4, 'L6', '北岸商圈', '跨海大桥'],
    ],
  },
  {
    start: [1, 7],
    path: 'R3 D1 R4 U1 R3 U2 R1 U3 L2 U2 L8 D2 L2 D3 R1 D2',
    plots: '-NS-SS-SE-NN-EN-E-ES-E-NN--N-NN--N-WW-EWW-W-N-E-EE-E-N-E-S',
    streets: [
      [4, 7, 'U3 R4 U4', '松果步道', '林间石桥'],
      [6, 0, 'D2 L3 D1 L3', '果园大道', '蘑菇溪谷'],
    ],
  },
  {
    start: [2, 7],
    path: 'R8 U2 R2 U3 L2 U2 L8 D2 L2 D3 R2 D2',
    plots: '-NS-SN-NE-NN-EE-S-E-N-NN-NN-W--WW-WN-WW-S-E-E-E-N-N-N-S-',
    streets: [
      [5, 7, 'U2 R3 U5', '星环大道', '月轨捷径'],
      [10, 2, 'L2', '银河大道', '零号空间站'],
      [8, 2, 'L5 D1 L3', '星港街', '光速隧道'],
    ],
  },
]

export function trace(x: number, z: number, path: string) {
  const points: { x: number; z: number }[] = []
  for (const code of path.split(' ')) {
    for (let n = 0; n < Number(code.slice(1)); n++) {
      x += Number(code[0] === 'R') - Number(code[0] === 'L')
      z += Number(code[0] === 'D') - Number(code[0] === 'U')
      points.push({ x, z })
    }
  }
  return points
}
