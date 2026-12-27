// 进菜单就开始解码，减少开局、首次放弹和首次转身时等待整张图集的时间。
function sheet(name: string) {
  const image = new Image()
  const atlas: { source: HTMLImageElement | ImageBitmap } = { source: image }
  image.onload = async () => { atlas.source = await createImageBitmap(image) }
  image.src = '/bman/art/' + name + '.webp'
  return atlas
}

export const heroes = sheet('cats'), creatures = sheet('foes'), tiles = sheet('tiles')
