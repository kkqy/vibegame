import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  X,
  ChevronLeft,
  ChevronRight,
  Star,
  Check,
  BadgeDollarSign,
  MapPinned,
  Blocks,
  Backpack,
  ArrowUpRight,
  CircleHelp,
  ShieldCheck,
  UsersRound,
  Dices,
  Volume2,
  MessageCircleMore,
  ChartCandlestick,
} from 'lucide-react'
import { boards, cards, deck, heroes, maps, type Settings } from '../shared/world.ts'
import type { Game } from '../shared/game.ts'
import { progress } from './challenge.ts'
import { medals } from './album.ts'
import { RouteMap } from './RouteMap.tsx'
import { symbolURL } from './road.ts'
import { kinds, tileStyles } from './tileStyle.ts'
import { prefs, volume, sound, speak, stopLine } from './audio.ts'
import { captions, voices, cues } from './lines.ts'

export function Avatar({ hero }: { hero: number }) {
  return (
    <span
      className="face"
      role="img"
      aria-label={heroes[hero].name}
      style={{ backgroundPosition: (hero % 3) * 50 + '% ' + Math.floor(hero / 3) * 100 + '%' }}
    />
  )
}
export function Art({ i }: { i: number }) {
  return (
    <span
      className="art"
      aria-hidden
      style={{ backgroundPosition: ((i % 4) * 100) / 3 + '% ' + (Math.floor(i / 4) * 100) / 3 + '%' }}
    />
  )
}
export function Preview({ map }: { map: number }) {
  return (
    <span
      className="preview"
      role="img"
      aria-label={maps[map].name}
      style={{ backgroundPosition: (map % 2) * 100 + '% ' + (Math.floor(map / 2) * 100) / 3 + '%' }}
    />
  )
}
// 只传本人本次操作的截止时间，读秒只刷新数字，不重绘对话框内容。
export const DialogDeadline = createContext(0)
export function Timer({ end }: { end: number }) {
  const [now, set] = useState(Date.now)
  const seconds = Math.max(0, Math.ceil((end - now) / 1000))
  useEffect(() => {
    if (!seconds) return
    // 棋盘和后打开的对话框都在剩余时间跨过整秒时刷新。
    const next = end - (seconds - 1) * 1000
    const n = window.setTimeout(() => set(Date.now()), next - Date.now())
    return () => clearTimeout(n)
  }, [end, now, seconds])
  return <span className="time">{seconds} 秒</span>
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  kind = '',
}: {
  title: ReactNode
  children: ReactNode
  onClose?: () => void
  wide?: boolean
  kind?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const deadline = useContext(DialogDeadline)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={typeof title === 'string' ? title : undefined}
      ref={dialog}
      className={'panel ' + (wide ? 'wide ' : '') + kind}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClose?.()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose?.()
      }}
    >
      <div className="sheet">
        <header className="panelTitle">
          {deadline > 0 && (
            <span className="myTurn">
              <span role="status">轮到你</span>
              <Timer key={deadline} end={deadline} />
            </span>
          )}
          <h2>{title}</h2>
          {onClose && (
            <button aria-label="关闭" className="bubble close" onClick={onClose} type="button">
              <X />
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Back({ go }: { go: () => void }) {
  return (
    <button className="bubble" aria-label="返回" onClick={go}>
      <ChevronLeft />
    </button>
  )
}
export function Options({
  close,
  guide,
  fast,
  onQuality,
}: {
  close: () => void
  guide?: () => void
  fast: boolean
  onQuality: (v: boolean) => void
}) {
  const [, refresh] = useState(0)
  return (
    <Modal title="游戏设置" onClose={close}>
      <div className="stack pad">
        <button
          className="soft"
          onClick={() => {
            prefs.muted = 1 - prefs.muted
            volume()
            refresh((p) => p + 1)
          }}
        >
          {prefs.muted ? '恢复声音' : '全部静音'}
        </button>
        {(
          [
            ['music', '背景音乐'],
            ['effect', '游戏音效'],
            ['voice', '角色配音'],
            ['chat', '房间语音'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="slider">
            {label}
            <input
              type="range"
              min="0"
              max="100"
              value={prefs[k]}
              onChange={(e) => {
                prefs[k] = Number(e.target.value)
                volume()
                refresh((p) => p + 1)
              }}
              onPointerUp={() => {
                if (k === 'voice') void speak(0, 'start')
                if (k === 'effect') sound('coin')
              }}
            />
            <b>{prefs[k]}</b>
          </label>
        ))}
        <div className="choice">
          <b>画面质量</b>
          <Tabs options={['精致', '流畅']} selected={Number(fast)} select={(v) => onQuality(!!v)} />
        </div>
        {(document.fullscreenEnabled || guide) && (
          <div className="row equal quickSettings">
            {document.fullscreenEnabled && (
              <button
                className="soft"
                onClick={async () => {
                  if (document.fullscreenElement) await document.exitFullscreen()
                  else await document.documentElement.requestFullscreen()
                  refresh((p) => p + 1)
                }}
              >
                <ArrowUpRight />
                {document.fullscreenElement ? '退出全屏' : '全屏游戏'}
              </button>
            )}
            {guide && (
              <button className="soft compactGuide" onClick={guide}>
                <CircleHelp />
                玩法指南
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
export function Guide({ close, practice }: { close: () => void; practice?: () => void }) {
  const [tab, setTab] = useState(0)
  return (
    <Modal title="玩法指南" onClose={close} kind="guide">
      <Tabs options={['玩法', '图例', '卡片', '地图']} selected={tab} select={setTab} />
      <div className="stack pad" key={tab}>
        {tab === 0 && practice && (
          <button className="practiceEntry" onClick={practice}>
            <Art i={13} />
            <span>
              <b>上手练习</b>
              <small>选路、买房，试试连排收租</small>
            </span>
            <ChevronRight />
          </button>
        )}
        {tab === 0 &&
          [
            [
              BadgeDollarSign,
              '怎样获胜',
              '到达约定回合后，现金、房产价值和股票市值之和最高者获胜。总值相同先比现金，再按出发顺序。其他玩家全部破产，也能提前获胜。',
            ],
            [
              Dices,
              '掷骰出发',
              '每回合掷骰前可使用一张卡。用遥控骰子、建造锤、拆迁炮、路障或地雷时，可以直接在路线图上选目标。顺行经过起点领至少 600 金币并抽卡，点起点看本局奖励。手牌上限 6 张。被路障或地雷拦停，仍会触发所在格的效果。',
            ],
            [
              MapPinned,
              '分岔选路',
              '点「看落点」比较走法。想早点回起点领奖，跟着「近路」走。绕远路有机会遇到更多地皮和宝藏。正好停在路口可得 150 金币，下次掷骰再选。用回头箭倒退时也能在交汇处选路。',
            ],
            [
              Blocks,
              '投资与收租',
              '点方形地皮看售价和租金。停下可买房，再停下可升级，最高为 4 级酒店。同侧相邻的房屋归同一人就连成一排，金边把它们连起来。对手停在其中任一格，要付整排租金，路过免费。卖掉中间一栋，两边就分开收租。',
            ],
            [
              MapPinned,
              '探索小岛',
              '点岛名打开路线图，选好目的地后点「沿路引导」，跟着金色箭头走。拖动棋盘旋转，滚轮或双指缩放。点格子看详情。圆形设施里，宝藏送金币，邀约能挑礼物，奇遇有奖有罚，维修扣 250 金币。抽卡免费，买卡要花金币。',
            ],
            [
              ChartCandlestick,
              '海岛股市',
              '每回合掷骰前可买入或卖出一次股票，所有街区合计最多持有 8 股。街区建设会影响股价。每 4 回合，每股分红 5 金币加上该区房产总等级。',
            ],
            [
              Backpack,
              '变卖房产',
              '点头像查看资产排行、房产清单和每回合的资产走势。在房产详情里点「定位房屋」就能看到它在棋盘上的位置。掷骰前可按价值的 60% 出售。支付费用时现金不足会先卖股票，再从低价房产开始自动变卖，仍不够就破产。如果对手全是电脑，破产后可继续观战或直接结算。',
            ],
            [
              Dices,
              '键盘操作',
              '按 R 掷骰子，用数字 1 到 6 选择对应位置的手牌。遇到岔路口时按 A 或 B 选路。',
            ],
            [
              UsersRound,
              '和好友一起玩',
              '登录后在大厅创建或加入房间。准备好后由房主开局，每一步都有限时。掉线时由电脑代管，全员掉线会暂停。选「保存并离开」可暂停整局，下次从联机大厅返回原座位。',
            ],
            [
              ShieldCheck,
              '房间聊天',
              '点笑脸可发快捷消息，点麦克风开关自己的语音。点玩家旁的气泡或喇叭，可只在本机屏蔽对方的文字或语音。房主可点更多按钮对成员禁言或闭麦。解除限制后由本人重新开麦。',
            ],
          ].map(([Icon, title, body], i) => (
            <section key={i} className="info">
              <Icon />
              <div>
                <b>{String(title)}</b>
                <p>{String(body)}</p>
              </div>
            </section>
          ))}
        {tab === 1 && (
          <>
            <section className="streetKey">
              <div aria-hidden="true">
                <img src={symbolURL('land', 0, 1)} alt="" />
                <img src={symbolURL('land', 0, 1)} alt="" />
              </div>
              <b>金边相连，整排收租</b>
              <small>底色认房主，星星看等级</small>
              <p>停在任一栋，付 <b>275 + 330 = 605</b> 金币</p>
            </section>
            <div className="tileKey">
              {kinds.map((kind) => (
                <div key={kind}>
                  <img src={symbolURL(kind)} alt="" />
                  <b>{tileStyles[kind].label}</b>
                  <small>{tileStyles[kind].hint}</small>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 2 &&
          deck.map((k, i) => (
            <section key={k} className="info">
              <Art i={i} />
              <div>
                <b>{cards[k].name}</b>
                <p>{cards[k].desc}</p>
              </div>
            </section>
          ))}
        {tab === 3 &&
          maps.map((m, i) => (
            <section key={i} className="info">
              <Preview map={i} />
              <div>
                <b>{m.name}</b>
                <p>{m.desc}</p>
              </div>
            </section>
          ))}
      </div>
    </Modal>
  )
}
export function Tabs({
  options,
  selected,
  select,
}: {
  options: (string | number)[]
  selected: number
  select: (i: number) => void
}) {
  return (
    <div className="tabs">
      {options.map((v, i) => (
        <button key={i} type="button" aria-pressed={selected === i} onClick={() => select(i)}>
          {v}
        </button>
      ))}
    </div>
  )
}
export function Heroes({
  hero,
  select,
  taken = [],
}: {
  hero: number
  select: (hero: number) => void
  taken?: number[]
}) {
  const [demo, setDemo] = useState<{ id: number; line: number } | null>(null)
  const next = useRef(0)
  useEffect(() => stopLine, [])
  useEffect(() => {
    if (!demo) return
    const timer = setTimeout(() => setDemo(null), 2350)
    return () => clearTimeout(timer)
  }, [demo])
  function demoLine(id: number, line: number) {
    setDemo({ id, line })
    next.current = (line + 1) % cues.length
    void speak(id, cues[line])
  }
  return (
    <>
      <div className="heroes" role="group" aria-label="选择角色">
        {heroes.map((h, i) => (
          <button
            key={i}
            title={h.name + ' · ' + h.desc}
            disabled={taken.includes(i)}
            aria-pressed={hero === i}
            type="button"
            onClick={() => {
              if (i !== hero) select(i)
              demoLine(i, 0)
            }}
          >
            <Avatar hero={i} />
            {hero === i && <Check />}
          </button>
        ))}
        {demo?.id === hero && (
          <span role="status" key={demo.line} className="demoLine">
            {captions[cues[demo.line]][hero]}
          </span>
        )}
      </div>
      <div className="trait">
        <span>
          <b>{heroes[hero].name}</b> {heroes[hero].desc}
        </span>
        <button
          className="sample"
          type="button"
          aria-label={(voices[hero] ? '试听配音 ' : '查看台词 ') + heroes[hero].name}
          onClick={() => demoLine(hero, next.current)}
        >
          {voices[hero] ? <Volume2 size={17} /> : <MessageCircleMore size={17} />}
        </button>
      </div>
    </>
  )
}
function MapSize({ map }: { map: number }) {
  const board = boards[map]
  return (
    <span className="mapSize">
      <span>{board.length} 格 · </span>{board.filter((t) => t.kind === 'fork').length} 处岔路
    </span>
  )
}
export function Plan({ map, hero, close }: { map: number; hero: number; close: () => void }) {
  return (
    <Modal title={maps[map].name + ' · 路线图'} kind="atlas" onClose={close}>
      <div className="pad openingPlan">
        <div className="rule">
          <b><MapSize map={map} /></b>
          {maps[map].desc}
        </div>
        <RouteMap map={map} hero={hero} />
      </div>
    </Modal>
  )
}
export function Challenges({
  map,
  g,
  select,
  newMedals,
}: {
  map: number
  g?: Game
  select?: (m: number) => void
  newMedals?: number[]
}) {
  const goals = progress(map, g)
  const tip = [
    '灯塔栈桥比金砂长滩少走 2 步，更快回到起点。',
    '停在岛民邀约格可以挑礼物。买同街区的房子时，优先挑同侧相邻的，连排后一起收租。',
    '顺行过起点送护盾。少买一处房，或在收官前卖出股票，能多留些现金。',
    '每次多抽一张卡。尽早持股，每 4 回合可领一次股息。',
    '走驼铃商道能经过宝藏格。点路线图上的宝箱，算好要走的步数。',
    '选地铁快线，走 3 步到交叉口，可再转上霓虹天桥。',
    '每回合可交易一次。先分三轮各买一个街区的股票，再用建造锤升级房屋。',
    '沿星环大道、星港街到东侧岔路，走银河大道 1 步就是传送门。',
  ][map]
  const album = medals(),
    stars = album[map]
  return (
    <section className="challenges stack">
      <div className="stamp">
        <Preview map={map} />
        <div>
          <h3>{maps[map].name}</h3>
          <span className="stars" role="img" aria-label={stars.filter(Boolean).length + ' 枚星章'}>
            {stars.map((lit, i) => (
              <Star key={i} className={lit ? 'earned' : ''} />
            ))}
          </span>
        </div>
        {select && (
          <>
            <button aria-label="上一座岛" onClick={() => select((map + maps.length - 1) % maps.length)}>
              <ChevronLeft />
            </button>
            <button aria-label="下一座岛" onClick={() => select((map + 1) % maps.length)}>
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="row bookTotal">
        <b>
          {g
            ? g.phase === 'over'
              ? '本局达成 ' + goals.filter((v) => v.met).length + ' 项'
              : '本局进度'
            : '收集进度'}
        </b>
        <span>
          全部星章 {album.flat().filter(Boolean).length} / {maps.length * 3}
        </span>
      </div>
      {goals.map(({ label, target, value, met }, i) => {
        const success = g ? met : stars[i]
        let status = stars[i] ? '已收集' : '待挑战'
        if (g) {
          if (newMedals?.includes(i)) status = '新收集'
          else if (met) status = g.phase === 'over' ? '再次达成' : '已满足'
          else if (target > 1) status = value + ' / ' + target
          else status = '未达成'
        }
        const past = g?.phase === 'over' && stars[i] && !met
        return (
          <div className={'objective row' + (success ? ' done' : '')} key={i}>
            <Star className={stars[i] ? 'earned' : ''} />
            <div>
              <b>{label}</b>
              {g && map === 3 && i === 0 && value > 0 && !met && (
                <small className="playedCards">
                  用过{g.players[0].report.cardTypes.map((k, n) => (
                    <span key={k}>{cards[k].name}{n + 1 < value && '、'}</span>
                  ))}
                </small>
              )}
              {g && target > 1 && (
                <div className="goalBar">
                  <i style={{ width: (100 * value) / target + '%' }} />
                </div>
              )}
            </div>
            <small>
              {past && '之前已收集'}
              {past && target > 1 && <br />}
              {(!past || target > 1) && status}
            </small>
          </div>
        )
      })}
      {g?.phase !== 'over' && (
        <p className="rule">
          <b>岛民提示</b>
          {tip}
        </p>
      )}
      <p>
        {g?.phase === 'over'
          ? '星章按本局结算时的成绩收集，已获得的星章会一直保留。'
          : '挑战可分多局完成，结算时星章会自动保存到你的账号。'}
      </p>
    </section>
  )
}
function Album({ map, pick, close }: { map: number; pick: (m: number) => void; close: () => void }) {
  const [isle, select] = useState(map)
  return (
    <Modal title="海岛挑战" onClose={close} kind="album">
      <div className="stack pad pickIsland">
        <Challenges map={isle} select={select} />
        <button
          className="btn gold"
          onClick={() => {
            pick(isle)
            close()
          }}
        >
          选择{maps[isle].name}
        </button>
      </div>
    </Modal>
  )
}
export function MapPicker({
  map,
  hero,
  pick,
  single = false,
}: {
  map: number
  hero: number
  pick: (map: number) => void
  single?: boolean
}) {
  const [book, openBook] = useState(false)
  const earned = single ? medals().map((m) => m.filter(Boolean).length) : []
  const [plan, show] = useState(false)
  return (
    <section className="mapPicker">
      <h3>
        <MapPinned />
        选择地图
        <MapSize map={map} />
        {single && (
          <button type="button" className="medalLink" onClick={() => openBook(true)}>
            <Star />
            海岛挑战
          </button>
        )}
        <button type="button" onClick={() => show(true)}>
          查看路线
        </button>
      </h3>
      {book && <Album map={map} pick={pick} close={() => openBook(false)} />}
      {plan && <Plan map={map} hero={hero} close={() => show(false)} />}
      <div className="mapGrid">
        {maps.map((m, i) => (
          <button type="button" aria-label={m.name} key={i} aria-pressed={map === i} onClick={() => pick(i)}>
            <Preview map={i} />
            {earned[i] > 0 && <span className="medalCount">{'★'.repeat(earned[i])}</span>}
            <span>{m.name}</span>
            {map === i && <Check />}
          </button>
        ))}
      </div>
      <div className="rule">
        <b>{maps[map].rule}</b>
        {maps[map].desc}
      </div>
    </section>
  )
}
export const levels = ['休闲', '标准', '高手']
export function Setup({
  online,
  start,
  close,
  initial,
  error,
  busy,
}: {
  online: boolean
  start: (s: Settings, name: string, password: string) => void
  close: () => void
  initial: Settings
  error: string
  busy: boolean
}) {
  const [s, set] = useState(initial)
  const [name, setName] = useState(''),
    [password, setPassword] = useState('')
  return (
    <Modal title={online ? '创建房间' : '单人游戏'} onClose={close} wide kind="setup">
      <div className="setupContent pad">
        <MapPicker single={!online} map={s.map} hero={s.hero} pick={(map) => set({ ...s, map })} />
        <section className="stack choices">
          <h3>
            <UsersRound />
            选择角色
          </h3>
          <Heroes hero={s.hero} select={(hero) => set({ ...s, hero })} />
          <div className="choice">
            <b>电脑对手</b>
            <Tabs
              options={online ? ['无', '1 位', '2 位'] : ['1 位', '2 位', '3 位']}
              selected={s.bots - Number(!online)}
              select={(i) => set({ ...s, bots: i + Number(!online) })}
            />
          </div>
          {!online && (
            <div className="choice">
              <b>电脑难度</b>
              <Tabs
                options={levels}
                selected={s.difficulty ?? 1}
                select={(difficulty) => set({ ...s, difficulty })}
              />
            </div>
          )}
          <div className="choice">
            <b>回合数</b>
            <Tabs
              options={[12, 24, 40]}
              selected={[12, 24, 40].indexOf(s.rounds)}
              select={(i) => set({ ...s, rounds: [12, 24, 40][i] })}
            />
          </div>
          {online && (
            <div className="roomFields">
              <input
                aria-label="房间名"
                placeholder="房名（选填）"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={20}
              />
              <input
                type="password"
                autoComplete="new-password"
                aria-label="房间密码"
                placeholder="密码（留空公开）"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={32}
              />
            </div>
          )}
          {error && <div role="alert">{error}</div>}
          <button className="btn gold" disabled={busy} onClick={() => start(s, name, password)}>
            {online ? '创建房间' : '开始游戏'}
          </button>
        </section>
      </div>
    </Modal>
  )
}
