import { useState, useEffect, type CSSProperties } from 'react'
import { ChevronRight, Home, RotateCcw } from 'lucide-react'
import { act, createGame, directions, cost, moveDuration, rent, rentRow, type Action } from '../shared/game.ts'
import { boards, colors, deck, maps } from '../shared/world.ts'
import { speak, sound, stopLine } from './audio.ts'
import { routeColors } from './road.ts'
import { Art, Avatar, Modal } from './ui.tsx'
import { Dice, Balance, Finale } from './PlayHud.tsx'
import { Property } from './Property.tsx'
import Board from './Board.tsx'
import './match.css'
import './practice.css'

// B 路预置一栋相邻的小屋。买房、收费和升级都走正式规则。
function firstTrip() {
  const g = createGame(0, 2, [
    { id: 0, hero: 0, name: '飞飞（你）' },
    { id: -1, hero: 1, name: '桃桃' },
  ])
  g.players[0].hand = ['steer', 'build']
  g.players[1].hand = ['steer']
  const side = boards[0].find((tile) => tile.next.length > 1)!.next[1]
  for (const i of boards[0][side].row) {
    if (i !== side) g.lots[i] = { owner: 0, level: 1 }
  }
  return g
}

export default function Practice({
  fast,
  close,
  single,
}: {
  fast: boolean
  close: () => void
  single: () => void
}) {
  const [g, set] = useState(firstTrip)
  const [attempt, restart] = useState(0)
  const [detail, inspect] = useState(-1)
  const [talking, say] = useState(-1)
  const [me, friend] = g.players
  const road = boards[0]
  const mine = g.turn === 0
  const moving = g.phase === 'move'
  const fork = g.phase === 'fork'
  const forSale = g.phase === 'land'
  const home = me.pos
  const connected = rentRow(g, home, 0).length > 1
  const built = g.lots[home].owner === 0
  const done = g.lots[home].level === 2
  const paid = !mine && g.phase === 'next'
  const focus = paid || g.round === 2
  const ways = fork ? directions(g) : []
  const step = g.round === 2 ? 5 : built ? 4 : forSale ? 3 : fork || g.path.length === 1 ? 2 : 1

  function play(action: Action) {
    const game = structuredClone(g)
    if (act(game, action)) set(game)
  }
  function retry() {
    inspect(-1)
    restart((n) => n + 1)
    set(firstTrip())
  }

  useEffect(() => {
    if (moving) {
      const id = setTimeout(() => play({ type: 'settle' }), moveDuration(g))
      return () => clearTimeout(id)
    }
    if (fork && !mine) {
      const index = ways.findIndex((way) => way.path.includes(home))
      const id = setTimeout(() => play({ type: 'fork', index }), 960)
      return () => clearTimeout(id)
    }
    if (mine && g.phase === 'next') {
      const id = setTimeout(() => play({ type: 'next' }), 1500)
      return () => clearTimeout(id)
    }
  }, [g])

  useEffect(() => {
    const event = g.events[0]
    if (event.seq === g.seq) sound(event.kind === 'buy' ? 'home' : event.kind)
    const cue = !g.seq
      ? 'start'
      : paid
        ? 'rent'
        : done
          ? 'upgrade'
          : forSale
            ? 'land'
            : event.seq === g.seq && event.kind === 'buy'
              ? 'buy'
              : moving && !mine && g.dice.length
                ? 'card'
                : null
    if (!cue) return
    const hero = cue === 'card' ? friend.hero : me.hero
    say(hero)
    void speak(hero, cue)
    const id = setTimeout(() => say(-1), 2200)
    return () => {
      clearTimeout(id)
      say(-1)
    }
  }, [g])
  useEffect(() => stopLine, [])

  function pick(i: number, house: boolean) {
    if (mine && fork && !house) {
      const route = ways.find((o) => o.path.includes(i))
      if (route) play({ type: 'fork', index: route.index })
    } else if ((forSale || paid || g.round === 2) && i === home) inspect(i)
  }
  const title = done ? '练习完成' : ['遥控骰子', '分岔选路', '买下小屋', '收取租金', '升级房屋'][step - 1]
  return (
    <main
      className="match practice"
      style={{ '--sea': maps[0].sea, '--turn': colors[g.turn] } as CSSProperties}
    >
      <Board
        game={g}
        me={0}
        fast={fast}
        speed={1}
        follow
        reset={attempt}
        frameArea={fork || forSale || g.phase === 'next' || focus}
        tile={pick}
        spot={focus ? home : -1}
        marked={[]}
        speaker={talking}
      />
      <header className="gameTop">
        <button className="bubble" onClick={close} aria-label="退出练习">
          <Home />
        </button>
        <div className="mapName">
          <b>练习 {step} / 5</b>
          {title}
        </div>
        <button className="bubble" onClick={retry} aria-label="重新练习">
          <RotateCcw />
        </button>
      </header>
      <div className="score" key={attempt}>
        {g.players.map((v, i) => (
          <div
            key={v.id}
            className={'person ' + (i === g.turn ? 'active' : '')}
            style={{ '--owner': colors[i] } as CSSProperties}
          >
            <Avatar hero={v.hero} />
            <span className="personName">{v.name}</span>
            <span className="cash">
              <Balance cash={v.cash} />
            </span>
          </div>
        ))}
      </div>
      {moving && g.dice.length > 0 && <Dice roll={g.dice} />}
      {done && <Finale />}
      {fork && mine ? (
        <section className="forkChoice panel" aria-label="选择路线">
          <h3>还剩 1 步，选 B 可与自家小屋连排</h3>
          <div className="row equal">
            {ways.map(({ name, index, path }) => (
              <button
                key={name}
                style={{ '--route': routeColors[index] } as CSSProperties}
                onClick={() => play({ type: 'fork', index })}
              >
                <b>{index ? 'B' : 'A'}</b>
                <span>
                  {name}
                  <small>
                    {road[path[0]].name} · 售价 {cost(g, path[0])}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="panel practiceCard" key={g.seq} aria-live="polite">
          {moving || fork || (mine && g.phase === 'next') ? (
            <>
              <Avatar hero={g.turn} />
              <div>
                <h3>{fork ? '桃桃也来到了岔路口' : g.events[0].text}</h3>
                <p>
                  {mine && built
                    ? connected ? '两栋连成一排，停在哪栋都收两栋的租金。' : '小屋挂上红旗，已经属于你了。'
                    : mine
                      ? '经过路口时，剩下的步数会保留。'
                      : '桃桃正沿着你的路线前进。'}
                </p>
              </div>
            </>
          ) : forSale ? (
            <>
              <button className="tryHouse" onClick={() => inspect(home)}>
                <Art i={13} />
                看房
              </button>
              <div>
                <h3>{road[home].name} · 待售小屋</h3>
                <p>{connected ? '买下后两栋连排，停任一格收' : '对手停在门前，收租'} {rent(g, home, 1)} 金币。</p>
              </div>
              <button className="btn gold" onClick={() => play({ type: 'buy' })}>
                购买 {cost(g, home)}
              </button>
            </>
          ) : paid ? (
            <>
              <Art i={12} />
              <div>
                <h3>收到第一笔租金！</h3>
                <p>
                  桃桃停在{road[home].name}，{connected ? '两栋共收' : '付给你'} {me.report.collected} 金币。
                </p>
              </div>
              <button className="btn gold" onClick={() => play({ type: 'next' })}>
                下回合
              </button>
            </>
          ) : done ? (
            <>
              <Art i={14} />
              <div>
                <h3>{road[home].name} · 双层别墅</h3>
                <p>
                  {connected ? '整排租金' : '租金'}从 {me.report.collected} 涨到 {rent(g, home)} 金币。点房屋可预览更高等级。
                </p>
              </div>
              <div className="row">
                <button className="soft" onClick={retry}>
                  再练一次
                </button>
                <button className="btn gold" onClick={single}>
                  单人游戏
                </button>
              </div>
            </>
          ) : g.round === 2 ? (
            <>
              <Art i={deck.indexOf('build')} />
              <div>
                <h3>掷骰前，试试建造锤</h3>
                <p>免费给{road[home].name}加一层，租金更高。</p>
              </div>
              <button className="btn gold" onClick={() => play({ type: 'card', index: 0, target: home })}>
                免费升级
              </button>
            </>
          ) : (
            <>
              <Art i={deck.indexOf('steer')} />
              <div>
                <h3>{mine ? '用遥控骰子指定步数' : '请桃桃来做客'}</h3>
                <p>{mine ? '第 4 步是岔路口，再走 1 步就能买房。' : '桃桃也有遥控骰子，让她走同一条路。'}</p>
              </div>
              <button className="btn gold" onClick={() => play({ type: 'card', index: 0, target: 5 })}>
                {mine ? '前进 5 步' : '桃桃出发'}
              </button>
            </>
          )}
        </section>
      )}
      {detail >= 0 && (
        <Modal title={road[detail].name} onClose={() => inspect(-1)}>
          <div className="pad">
            <Property g={g} seat={0} index={detail} canSell={false} />
          </div>
        </Modal>
      )}
    </main>
  )
}
