import { build } from 'esbuild'
import { existsSync } from 'node:fs'
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

export async function buildWeb({ games, dist }) {
  // 只清理当前构建目录，其他游戏的开发服务可以继续使用自己的资源。
  await rm(dist, { recursive: true, force: true })
  await cp('web/portal', dist, { recursive: true })
  const cards = games.map(({ devPort, order, ...card }) => card)
  await writeFile(dist + '/games.json', JSON.stringify(cards))
  await Promise.all(games.map(async ({ id }) => {
    const src = 'games/' + id
    const dir = dist + '/' + id
    await cp(src + '/public', dir, { recursive: true })
    await build({
      entryPoints: { game: './' + src + '/client/main' },
      bundle: true,
      target: 'es2022',
      format: 'esm',
      jsx: 'automatic',
      minify: true,
      splitting: true,
      external: ['/' + id + '/*', '/common/*'],
      outdir: dir,
    })
    if (existsSync(src + '/prepare.mjs')) {
      const { prepare } = await import('../' + src + '/prepare.mjs')
      await prepare(dir)
    }
    for (const file of await readdir(dir)) {
      if (!/\.(js|css)$/.test(file)) continue
      const path = dir + '/' + file
      await writeFile(path + '.gz', gzipSync(await readFile(path), { level: 9 }))
    }
  }))
}
