const $ = selector => document.querySelector(selector)
const alert = $('[role="alert"]')
const accountKey = 'vibe.account'
const id = document.body.dataset.player

addEventListener('storage', event => {
  if (event.key === accountKey && (event.newValue || '') !== id) location.reload()
})
addEventListener('pageshow', event => {
  if (event.persisted) location.reload()
})

async function submit(button, action, credentials, destination) {
  button.disabled = true
  alert.textContent = ''
  try {
    const response = await fetch('/api/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    const result = await response.json()
    if (!response.ok) {
      alert.textContent = result.error
      return
    }
    if (result) localStorage.setItem(accountKey, String(result.id))
    else localStorage.removeItem(accountKey)
    location.replace(destination)
  } catch {
    alert.textContent = '连接中断，请稍后再试'
  } finally {
    button.disabled = false
  }
}

if (id) {
  $('#logout').onclick = event => submit(event.currentTarget, 'logout', null, '/')
  const games = Array.from(document.querySelectorAll('nav a'))
  document.addEventListener('keydown', event => {
    const i = games.indexOf(document.activeElement)
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const right = event.key === 'ArrowRight'
      const start = right ? 0 : games.length - 1
      games[i < 0 ? start : (i + (right ? 1 : -1) + games.length) % games.length].focus()
    } else if (event.key === 'Enter' && document.activeElement === document.body) {
      games[0].click()
    }
  })
} else {
  const next = new URLSearchParams(location.search).get('next') || '/'
  const game = Array.from(document.querySelectorAll('[data-game]')).find(
    item => item.dataset.game === next.split('?')[0],
  )
  if (game) {
    $('#destination').hidden = false
    const room = new URL(next, location.origin).searchParams.has('room')
    $('#destination').textContent = '登录后进入《' + game.textContent + '》' + (room ? '的邀请房间' : '')
  }

  const name = $('#nickname')
  const password = $('#password')
  const toggle = $('#reveal')
  let registering = false
  function mode(create) {
    registering = create
    $('#signin').setAttribute('aria-pressed', String(!create))
    $('#signup').setAttribute('aria-pressed', String(create))
    name.placeholder = create ? '取一个 2～12 字的昵称' : '请输入昵称'
    password.placeholder = create ? '设置 6～72 位密码' : '请输入密码'
    password.autocomplete = create ? 'new-password' : 'current-password'
    $('.play span').textContent = create ? '注册并进入' : game ? '登录并进入' : '进入游戏大厅'
    alert.textContent = ''
  }
  mode(false)
  $('#signup').onclick = () => mode(true)
  $('#signin').onclick = () => mode(false)
  toggle.onclick = () => {
    const show = password.type === 'password'
    password.type = show ? 'text' : 'password'
    toggle.setAttribute('aria-label', show ? '隐藏密码' : '显示密码')
  }
  $('#login').onsubmit = event => {
    event.preventDefault()
    submit($('.play'), registering ? 'register' : 'login', {
      name: name.value.trim(), password: password.value,
    }, game ? next : '/')
  }
}
