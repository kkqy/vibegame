// 两名玩家共享同一局的进度，第二位玩家应看到第一位的操作。
export async function play({ a, b, click }) {
  await b.goto(a.url())
  await b.getByText('大家点亮了 0 颗星星').waitFor()
  await click(a, '点亮星星')
  await b.getByText('大家点亮了 1 颗星星').waitFor()
}
