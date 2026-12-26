import { useEffect, useRef, useState } from 'react'
import { colors } from '../shared/world.ts'
import { priceText } from '../shared/game.ts'
import { Art } from './ui.tsx'

export function Dice({ roll }: { roll: number[] }) {
  // 每行是落定时的正面、右面和顶面。另三面依次与之相对。
  const orientations = [
    [1, 2, 3],
    [2, 6, 3],
    [3, 2, 6],
    [4, 2, 1],
    [5, 1, 3],
    [6, 5, 3],
  ]
  const points = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]]
  return (
    <div className="toss" aria-label={'掷出 ' + roll.join(' 和 ') + ' 点'}>
      {roll.map((v, i) => (
        <div className="die" key={i}>
          {[...orientations[v - 1], ...orientations[v - 1].map((face) => 7 - face)].map((n, j) => (
            <div className={'side s' + j} key={j}>
              {points[n - 1].map((p) => (
                <i
                  style={{
                    gridArea: Math.ceil(p / 3) + ' / ' + (1 + ((p - 1) % 3)),
                    background: n === 1 || n === 4 ? '#fe3a39' : '',
                  }}
                  key={p}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
export function Balance({ cash }: { cash: number }) {
  const previous = useRef(cash)
  const [change, set] = useState(0)
  useEffect(() => {
    set(cash - previous.current)
    previous.current = cash
  }, [cash])
  return (
    <>
      <Art i={12} />
      <span className="amount">{priceText(cash)}</span>
      {!!change && (
        <b key={cash} className={'delta ' + (change > 0 ? 'gain' : 'loss')} onAnimationEnd={() => set(0)}>
          {change > 0 ? '+' : ''}
          {change}
        </b>
      )}
    </>
  )
}
export function Finale() {
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: 44 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 17) % 100) + '%',
            background: [...colors, '#ffcd27'][i % 5],
            animationDelay: (i % 15) * 0.084 + 's',
            animationDuration: 1.5 + (i % 9) * 0.15 + 's',
          }}
        />
      ))}
    </div>
  )
}
