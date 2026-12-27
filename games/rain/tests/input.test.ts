import assert from 'node:assert/strict'
import test from 'node:test'
import { B } from '../shared/state.ts'

test('菜单按键松开后才能用于战斗，开箱前按住的跑动和普攻继续',async()=>{
  const textContent=JSON.stringify({id:1,saves:{},matches:[]})
  Object.assign(globalThis,{
    document:{getElementById:()=>({textContent}),querySelector(){},createElement:()=>({style:{}})},
    location:{pathname:'/rain/'},localStorage:{getItem:()=>null},
    addEventListener(){},setInterval(){},matchMedia:()=>({matches:false})
  })
  const pads=[0,2].map(index=>({index,axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))}))
  Object.defineProperty(navigator,'getGamepads',{value:()=>pads})
  const {padCommand,readInput,hintKey,press,release,clearInput}=await import('../client/input.ts')
  for(const [button,command,action] of [[0,'Enter',B.jump],[1,'Backspace',B.dash]] as const) {
    pads[0].buttons[button].pressed=true
    assert.equal(padCommand('menu'),command)
    assert.deepEqual(readInput(true),[0,0])
    assert.equal(hintKey(0,4),'X')
    pads[1].buttons[button].pressed=true
    padCommand('play')
    assert.deepEqual(readInput(true),[0,action])
    pads[0].buttons[button].pressed=pads[1].buttons[button].pressed=false
    padCommand('play')
    pads[0].buttons[button].pressed=true
    padCommand('play')
    assert.deepEqual(readInput(true),[action,0])
    pads[0].buttons[button].pressed=false
    padCommand('play')
  }
  for(const [button,command] of [[0,'Enter'],[12,'Enter'],[3,'Digit0'],[14,'ArrowLeft'],[15,'ArrowRight']] as const) {
    pads[1].buttons[button].pressed=true
    assert.equal(padCommand('choice',1),command)
    assert.deepEqual(readInput(true),[0,0])
    pads[1].buttons[button].pressed=false
    padCommand('play')
  }
  // 2P 在地图里向上翻页，按住十字键再按 B 返回，松开后重新按上才交互。
  pads[1].buttons[12].pressed=true
  assert.equal(padCommand('menu'),'ArrowUp')
  pads[1].buttons[1].pressed=true
  assert.equal(padCommand('menu'),'Backspace')
  assert.deepEqual(readInput(true),[0,0])
  pads[1].buttons[1].pressed=pads[1].buttons[12].pressed=false
  padCommand('play')
  pads[1].buttons[12].pressed=true
  padCommand('play')
  assert.deepEqual(readInput(true),[0,B.use])
  pads[1].buttons[12].pressed=false
  padCommand('play')
  // 两人同帧按 A 和上，只有 1P 选遗物。2P 保留开箱前的跑动和射击，松开重按才能购买。
  pads[1].buttons[15].pressed=pads[1].buttons[2].pressed=true
  padCommand('play')
  pads[0].buttons[0].pressed=pads[1].buttons[12].pressed=true
  assert.equal(padCommand('choice',0),'Enter')
  assert.deepEqual(readInput(true),[0,B.right|B.fire])
  pads[0].buttons[0].pressed=pads[1].buttons[12].pressed=false
  padCommand('play')
  pads[1].buttons[12].pressed=true
  padCommand('play')
  assert.deepEqual(readInput(true),[0,B.right|B.fire|B.use])
  pads[1].buttons[15].pressed=pads[1].buttons[2].pressed=pads[1].buttons[12].pressed=false
  padCommand('play')
  // 同屏两人跑动中开箱，1P 还在按住前进与普攻，2P 在选项中松开了方向键。
  const {settings}=await import('../client/profile.ts')
  settings.keys[0][1]='KeyX'
  for(const code of ['KeyX','KeyJ','KeyE','ArrowLeft','Comma','ArrowDown']) press(code)
  clearInput(true)
  assert.deepEqual(readInput(true),[B.right|B.fire,B.left|B.fire])
  release('ArrowLeft')
  clearInput(true)
  assert.deepEqual(readInput(true),[B.right|B.fire,B.fire])
  clearInput()
  assert.deepEqual(readInput(true),[0,0])
  // 两人同帧换向，保留刚点过的动作，松开的旧方向不能抵消新方向。
  for(const code of ['KeyX','ShiftLeft','ArrowLeft','ArrowUp']) {
    press(code)
    release(code)
  }
  press('KeyA')
  press('ArrowRight')
  assert.deepEqual(readInput(true),[B.left|B.dash,B.right|B.jump])
  press('KeyX')
  assert.deepEqual(readInput(true),[B.left|B.right,B.right])
  clearInput()
})
