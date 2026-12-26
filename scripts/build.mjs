import { build } from 'esbuild'
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

// 萌岛大亨按场景分包，重新构建时移除带旧文件名的产物。
await rm('dist', { recursive: true, force: true })
await cp('web/portal', 'dist', { recursive: true })
await Promise.all(['rain', 'bman', 'rich'].map(async game => {
  const src = 'web/' + game
  const dir = 'dist/' + game
  await cp(src + '/public', dir, { recursive: true })
  await build({
    entryPoints: { game: src + (game === 'rich' ? '/src/main.tsx' : '/client/main.ts') },
    bundle: true,
    target: 'es2022',
    format: 'esm',
    jsx: 'automatic',
    minify: true,
    splitting: game === 'rich',
    external: ['/' + game + '/*'],
    outdir: dir,
  })
  if (game === 'rain') {
    const font = 'node_modules/@fontsource/fusion-pixel-12px-proportional-sc'
    await cp(font + '/files', dir + '/files', { recursive: true })
    await cp(font + '/LICENSE', dir + '/OFL.txt')
    await cp(font + '/index.css', dir + '/pixel.css')
  }
  for (const file of await readdir(dir)) {
    if (!/\.(js|css)$/.test(file)) continue
    const path = dir + '/' + file
    await writeFile(path + '.gz', gzipSync(await readFile(path), { level: 9 }))
  }
}))
