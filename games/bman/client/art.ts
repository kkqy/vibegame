import type { Vehicle } from '../shared/content.ts'
import { vehicle } from './vehicles.ts'
import { landIcon } from './terrain.ts'

// 手绘图标的每个字符对应一格像素。
type Palette = Record<string, string>
const ink: Palette = {
  x: '#17122d', k: '#302452', d: '#464172', b: '#6374ad', l: '#a7bceb', w: '#fff6dc', W: '#ffffff',
  y: '#ffcd35', Y: '#fff385', o: '#f68924', O: '#a34b22', r: '#f64740', R: '#ae2041', p: '#ff9293',
  c: '#31e2ed', C: '#2181bf', s: '#b4fffa', g: '#7de94a', G: '#239950', t: '#59f9af',
  v: '#ad78f6', V: '#6c45cc', m: '#ff79d7', a: '#b56a45', A: '#69403f', h: '#efaf67',
}

const pixels: Record<string, string> = {
  tin: `
....xxxxxxxx....
..xxWwwwwwwwxx..
.xwWwwlllbllwlx.
.xllwwwwwwllbbx.
..xddddddddddx..
..xYyoyyyyooOx..
..xyooyYYyooOx..
..xyooYYyoooOx..
..xyoyYYYYyoOx..
..xyoooYYoooOx..
..xyooyYooooOx..
..xyooooooooOx..
.xllbbbbbbbbbdx.
.xlwwllbbbbbddx.
..xxddddddddxx..
....xxxxxxxx....`,
  bell: `
......xxxx......
.....xwyyox.....
.....xYxxyx.....
....xxxxxxx.....
...xwscccccxx...
..xWssccccCCx...
..xwscwwwcCCx...
..xscWsswcCCx...
..xsccsscCCCx...
.xscccccccCCCx..
xwsssssssccccCx.
xcccccCCCCCCCdx.
.xxxxxxxxxxxxx..
.....xyyyOx.....
......xOOx......
.......xx.......`,
  coil: `
.....xxxxxx.....
....xlwwwwdx....
....xxbbbbxx....
...xxyyyyyOxx...
..xYYoOOOoyyyx..
..xoooxxxOOOOx..
...xxvWWwwxxx...
..xYYyvVvoYYyx..
..xoooyyyOOOOx..
...xxvWWwwxxx...
..xYYyvvvoYYyx..
..xoooyyyOOOOx..
...xxVvvvvxxx...
..xwllllllbbbx..
..xbdddddddddx..
...xxxxxxxxxx...`,
  flower: `
......xxxx......
.....xpwwpx.....
..xxxxppprxxxx..
.xwwpxprrrxpwwx.
xwppprxrrxrppprx
xppprrxYYxrrpprx
.xrrrxYwwyxrrrx.
..xxxYwYyyoxxx..
.xpprxyyyoxpppx.
xwppprxOOxrppprx
xppprrxrrxrrpprx
.xrrrxpprrxrrrx.
..xxxxpprrxxxx..
.....xprrrx.....
......xxxx......`,
  bento: `
.....xxxxxx.....
....xahhhAax....
...xxAxxxxAxx...
..xyyyyyyyyOOx..
.xywwwwxGGgGOOx.
xywwwwxGgggyyOOx
xywwwwxgggxOOOox
xYYYYYYYYyyyyyox
xrppprxxxxprrrRx
xrrrroxwyxrrrrRx
xrrrrrxooxrrrrRx
xRRRRRxxxxRRRRRx
.xRRRRRRRRRRRRx.
..xxxxxxxxxxxx..`,
  lamp: `
......xxxx......
.....xyoOox.....
.....xoxxOx.....
...xxxyyyOxxx...
..xyYyyyyyyoOx..
.xyyyyooooooOOx.
.xxxxxxxxxxxxxx.
..xoxkddddkxOx..
..xoxkdbldkxOx..
..xoxdblwbdxOx..
..xoxkdbldkxOx..
..xoxkkddkkxOx..
.xxxxxxxxxxxxxx.
.xyYyyyyyyyoOOx.
..xooooooooOOx..
...xxxxxxxxxx...`,
  sword: `
...............xxx
.............xxssx
............xWWscx
...........xWWscCx
..........xWWscCx.
.........xWWscCx..
........xWWscCx...
..xx...xWWscCx....
.xYox.xWWscCx.....
.xyyoxWWscCx......
..xyyowscCx.......
...xoyyocx........
....xOyyoox.......
...xraxoyyox......
..xrRxx.xoox......
.xyRx....xx.......
xYyx..............
xxx...............`,
  infinity: `
...xxxxx......xxxxx...
..xsssssx....xsssssx..
.xsWWsscsx..xsWWsscsx.
xsWscCCscsxxsWscCCscsx
xsscxxxCscsscsCxxxCssx
xscx...xCssssCx...xcsx
xscx...xcsWsscx...xcsx
xscx..xcssccsscx..xcsx
xCscxxcsccxxccscxxcscx
.xCsssscCx..xCsssscCx.
..xCcccCx....xCcccCx..
...xxxxx......xxxxx...`.replace('x','x'),
  group: `
.....xxxxx.............
....xWWsstx.....xxxx...
...xWsctttx....xYYYYx..
...xsstttGx...xYYwhyyx.
...xtttttGx...xyyyyyox.
....xGGGGx....xoyyyoox.
.....xxxx......xoooox..
...xxsssstxx....xxxx...
..xWWsctttttx.xxxYyyxx.
.xWsstttttttGxxyyyyyyox
.xstttttttttGxxyyyyyyox
.xGGGGGGGGGGGxxooooooox
..xxxxxxxxxxx..xxxxxxx.`.replaceAll('x','x'),
  cup: `
..xxxxxxxxxxxx..
..xwYYYYYYYYyx..
xxxwyyyyyyyyyxxx
xYxYwyyyyyyyoxYx
xyxYwyyyyyyyoxyx
xyxYwyyyyyyyoxyx
.xoxYyyyyyyoxox.
..xxoYyyyyyoxx..
....xoyyyyox....
.....xxooxx.....
......xyox......
.....xYYyox.....
....xxxxxxxx....
...xkhhhhhhkx...
...xAOyyyyOAx...
...xxxxxxxxxx...`.replace('x','x'),
  book: `
..xxxxx..xxxxx..
.xWWwwwxxwwwWWx.
xxYwwwYwwYwwwYxx
xpxwaaYwwYaaaxrx
xrxwwwYwwYwwwxrx
xrxwaaYwwYaaaxrx
xrxwwwYwwYwwwxrx
xrxwaaYwwYwwwxrx
xrxwwwYwwYwwwxrx
xrxwwwYwwYwwwxrx
xrxyyyyxxYYYYxrx
xrrxxxxrrxxxxrrx
xRRRRRRrrRRRRRRx
.xxxxxxxxxxxxxx.`.replaceAll('x','x'),
  sound: `
.......ww......
......www...w..
.....wwww....w.
....wwwww.w..w.
.wwwwwwww..w..w
.wwwwwwww..w..w
.wwwwwwww..w..w
.wwwwwwww..w..w
.wwwwwwww..w..w
....wwwww.w..w.
.....wwww....w.
......www...w..
.......ww......`,
  mute: `
.......ww.......
......www.......
.....wwww.......
....wwwww.rr..rr
.wwwwwwww..rrrr.
.wwwwwwww...rr..
.wwwwwwww...rr..
.wwwwwwww..rrrr.
.wwwwwwww.rr..rr
....wwwww.......
.....wwww.......
......www.......
.......ww.......`,
  gear: `
......www......
......www......
..ww.wwwww.ww..
..wwwwwwwwwww..
...wwwwwwwww...
..wwww...wwww..
wwwww.....wwwww
wwwww.....wwwww
wwwww.....wwwww
..wwww...wwww..
...wwwwwwwww...
..wwwwwwwwwww..
..ww.wwwww.ww..
......www......
......www......`,
  fullscreen: `
wwwww....wwwww
wwwww....wwwww
ww..........ww
ww..........ww
ww..........ww
..............
..............
..............
..............
ww..........ww
ww..........ww
ww..........ww
wwwww....wwwww
wwwww....wwwww`,
  leaveFull: `
...ww....ww...
...ww....ww...
...ww....ww...
wwwww....wwwww
wwwww....wwwww
..............
..............
..............
..............
wwwww....wwwww
wwwww....wwwww
...ww....ww...
...ww....ww...
...ww....ww...`,
  close: `
ww.......ww
www.....www
.www...www.
..www.www..
...wwwww...
....www....
...wwwww...
..www.www..
.www...www.
www.....www
ww.......ww`,
  arrow: `
ww....
www...
.www..
..www.
...www
..www.
.www..
www...
ww....`,
  pointer: `
xx........
xYxx......
xYYYxx....
xYYYYYxx..
xYYyyyyyxx
xyyyyyyyox
xyyyyyoxx.
xyyyoxx...
xyoxx.....
xxx.......`,
  pause: `
www..www
www..www
www..www
www..www
www..www
www..www
www..www
www..www
www..www
www..www`,
  crown: `
......xx......
.....xYYx.....
xx...xyyx...xx
xYx.xyyyyx.xYx
xYYxyyyyyyxyox
xYyyyyrryyyyox
.xyyyyrryyyox.
.xoyyyyyyyyox.
.xxooooooooxx.
.xYYYYyyyyyox.
.xxxxxxxxxxxx.`.replaceAll('x','x'),
  lock: `
...xxxx...
..xwwwwx..
.xwwxxwwx.
.xwl..lwx.
.xwl..lwx.
xYYYYyyyox
xYyyyyyyox
xYyyxxyyox
xyyyxxyyox
xyyyyyyyox
xoooooooox
.xxxxxxxx.`,
  refresh: `
...wwwww...ww
..wwwwwww..ww
.ww.....wwwww
ww.......wwww
ww......wwwww
.............
.............
wwwww......ww
wwww.......ww
wwwww.....ww.
ww..wwwwwww..
ww...wwwww...`,
  plus: `
....ww....
....ww....
....ww....
....ww....
wwwwwwwwww
wwwwwwwwww
....ww....
....ww....
....ww....
....ww....`,
  heart: `
..xxx...xxx..
.xpppx.xpppx.
xpWWrrxprrrrx
xpWrrrrrrrrrx
xrrrrrrrrrrRx
.xrrrrrrrrRx.
..xrrrrrrRx..
...xrrrrRx...
....xrrRx....
.....xRx.....
......x......`,
  star: `
......x......
.....xYx.....
.....xYx.....
....xYYYx....
xxxxYYyyyxxxx
xYYYyyyyyyyox
.xYyyyyyyyox.
..xoyyyyyox..
...xyyyyyx...
..xyyyoyyox..
..xyox.xoox..
..xx.....xx..`,
  shield: `
......xx......
....xxssxx....
..xxWWssccxx..
xxsWsscccccCxx
xWscsWsccCcCCx
xWscssscCcCCCx
xWscssscCcCCCx
.xscssscCcCCx.
.xscsssccCCCx.
..xcssccCCCx..
...xcsccCCx...
....xscCCx....
.....xccx.....
......xx......`,
  bomb: `
...........y...
.........oyWYo.
.......xx.Yyo..
......xyxx.o...
.....xhyx......
....xxbbxx.....
...xbdkkkdxx...
..xkWlkkkkkkx..
.xdWbkkkkkkkdx.
.xdlkkkkkkkkkx.
.xdkkkkkkkkkkx.
.xdkkkkkkkkkkx.
..xbkkkkkkkdx..
...xdddddddx...
....xxxxxxx....`,
  flame: `
......x......
......xr.....
.....xoor....
....xoyor....
..rxoyyor.x..
.xooyyyoorox.
.xoyYYyyyoox.
xroyYYyyyyorx
xroyYWWYyyorx
.xoyYWWYyorx.
..xoyYYyorx..
...xrooox....
....xxxx.....`,
  boots: `
.....xxxxxxx..
....xssWsssx..
....xCCCCCCx..
.....xcccCCx..
.ss..xsccCCx..
....xscccCx...
...xsccccCx...
..xscCCCccxx..
.xscCCcsssssx.
.xCCCCCCCCCCx.
.xxooooooooox.
..xxxxxxxxxx..`,
  dash: `
...ss...ss....
...scs..scs...
....scs..scs..
.....scs..scs.
......scs..scs
......scs..scs
.....scs..scs.
....scs..scs..
...scs..scs...
...ss...ss....`,
  fish: `
.........xxx....
.....xxxxccsx..x
...xxsWssccscxxc
..xssssscccccccx
.xscxcscccccsssx
.xssccccCCCCcxxC
..xCCCCCCCCCx..x
...xxxxxccxx....
........xx......`,
  bolt: `
.......xxxx..
......xYYyx..
.....xYYyx...
....xYYyx....
...xYYyx.....
..xYYyyyxxxx.
.xYYYYyyyyox.
.xxxxxyyyox..
.....xyyox...
....xyyox....
...xyyox.....
...xyox......
...xxx.......`,
  paw: `
....xx..xx....
...xYYxxYYx...
.xxxyoxxyoxxx.
xYYxxx..xxxYYx
xyox..xx..xyox
.xx..xyyx..xx.
....xyYyyx....
...xyYYyyyx...
..xyyyyyyyox..
..xyyyyyyyox..
...xooxxoox...
....xx..xx....`,
  ice: `
......s......
...s..s..s...
....scscs....
.s...ccc...s.
..sc..s..cs..
..cs.sss.sc..
ssccsssssccss
..cs.sss.sc..
..sc..s..cs..
.s...ccc...s.
....scscs....
...s..s..s...
......s......`,
  wave: `
........xxxx..
......xxssccx.
.....xssccccx.
....xsssCxxxx.
...xsccCx.....
..xsccCCx..x..
.xscscccCxxcx.
xssccscccccscx
xccccccsccsccx
.xCCCCCCCCCCx.
..xxxxxxxxxx..`,
  drill: `
.........xxx..
.......xxWWx..
.....xxlWwlx..
...xxWwlWlx...
..xoywlWwlx...
.xoyyolwlx....
.xroyyolx.....
..xroyyx......
.xdxxox.......
xdx..x........
xx............`,
  magnet: `
.xxxx..xxxx.
.xwwx..xwwx.
.xllx..xllx.
.xrrx..xCCx.
.xrrx..xccx.
.xrrx..xccx.
.xrrxxxxccx.
.xprrrccCCx.
..xprrcccx..
...xxxxxx...`.replace('x','x'),
  wing: `
..........xxx.
.......xxxWWx.
.....xxWWwwx..
....xWWwwllxx.
...xWWwwwllx..
..xWWWwwllxx..
..xwwwwlllx...
..xwlwllxx....
..xwllxx......
.xllxx........
.xxx..........`,
}

type Frame = [number, number, number, number]
const faces: Record<string, Frame> = {
  slime: [47, 24, 278, 311], bat: [361, 58, 383, 264],
  beetle: [747, 46, 321, 292], wisp: [1103, 8, 336, 337],
  ghost: [25, 363, 332, 317],
  charge: [420, 363, 260, 321], hot: [768, 363, 259, 321], gold: [1115, 363, 264, 321],
  'boss-0': [5, 694, 349, 353], 'boss-1': [356, 688, 340, 348],
  'boss-2': [696, 700, 382, 346], 'boss-3': [1084, 689, 354, 367],
}
function sheet(name: string) {
  const image = new Image()
  image.src = '/bman/art/' + name + '.webp'
  return image
}
const heroes = sheet('cats'), creatures = sheet('foes')
function hero(i: number, pose: number): Frame {
  return [[14,321,635,947][pose], [11,320,637,949][i], 281, 298]
}
const cache = new Map<string, HTMLCanvasElement>()
export function sprite(name: string) {
  const saved = cache.get(name)
  if (saved) return saved
  const s = document.createElement('canvas')
  const ctx = s.getContext('2d')!
  if (name.startsWith('cat-') || faces[name]) {
    const [, variant, face, frame] = name.split('-').map(Number)
    const pose = face === 0 ? 3 : face % 2 === 1 ? frame || 1 : 0
    const [x, y, w, h] = faces[name] || hero(variant, pose)
    const atlas = faces[name] ? creatures : heroes
    if (!atlas.naturalWidth) return s
    s.width = s.height = 80
    if (face === 3 || ((face === 0 || face === 2) && frame === 1)) {
      ctx.translate(s.width, 0)
      ctx.scale(-1, 1)
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(atlas, x, y, w, h, 0, 0, s.width, s.height)
  } else if (name.startsWith('ride-')) {
    s.width = 36
    s.height = 28
    ctx.translate(17, 14)
    vehicle(ctx, name.slice(5) as Vehicle, 1, 0)
  } else if (name.startsWith('land-')) {
    s.width = s.height = 32
    landIcon(ctx, name.slice(5))
  } else {
    const map = pixels[name].trim().split('\n')
    s.width = Math.max(...map.map(row => row.length))
    s.height = map.length
    for (const [y, row] of map.entries()) for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue
      ctx.fillStyle = ink[row[x]]
      ctx.fillRect(x, y, 1, 1)
    }
  }
  cache.set(name, s)
  return s
}
const urls = new Map<string, string>()
export function icon(name: string, cls = '') {
  if (name.startsWith('cat-') || faces[name]) {
    const [x,y,w,h] = faces[name] || hero(Number(name.split('-')[1]), 0)
    const file = faces[name] ? 'foes' : 'cats'
    const [width,height] = faces[name] ? [1448,1086] : [1254,1254]
    return `<svg class="pixel avatar ${cls}" viewBox="${x} ${y} ${w} ${h}" aria-hidden="true" preserveAspectRatio="none"><image href="/bman/art/${file}.webp" width="${width}" height="${height}"/></svg>`
  }
  if (!urls.has(name)) urls.set(name, sprite(name).toDataURL())
  return '<img class="pixel ' + cls + '" draggable="false" aria-hidden="true" alt="" src="' + urls.get(name) + '">'
}
