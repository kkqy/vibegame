import { cp } from 'node:fs/promises'

// 航程页面使用分片字体，随游戏一并打包许可。
export async function prepare(dir) {
  const font = 'node_modules/@fontsource/fusion-pixel-12px-proportional-sc'
  await cp(font + '/files', dir + '/files', { recursive: true })
  await cp(font + '/LICENSE', dir + '/OFL.txt')
  await cp(font + '/index.css', dir + '/pixel.css')
}
