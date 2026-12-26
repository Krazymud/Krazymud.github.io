import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALL_CATALOGUE_PATTERNS,
  emptyCollection,
  mergeCollection,
  patternProgress,
  parseCollection,
  recordRoundOutcome,
  removeMomentCard,
  toggleMomentPin,
} from './collection'
import { CollectionPanel } from './CollectionPanel'
import { createMatch, play, type Match, type Move } from './engine'
import { Settlement } from './Panels'
import { TileSymbols } from './Tiles'

function buildDeck(dealerFaces: number[], guestFaces: number[], drawFaces: number[] = []): number[] {
  const pool = Array.from({ length: 136 }, (_, i) => i)
  const take = (f: number) => {
    const idx = pool.findIndex((t) => Math.floor(t / 4) === f)
    if (idx < 0) throw new Error(`Missing tile face ${f}`)
    return pool.splice(idx, 1)[0]
  }
  const dealt: number[] = []
  for (let i = 0; i < 27; i++) {
    if (i % 2 === 0) dealt.push(take(dealerFaces[i >> 1]))
    else dealt.push(take(guestFaces[i >> 1]))
  }
  for (const f of drawFaces) dealt.push(take(f))
  return dealt.concat(pool)
}

const skipSwap: Move = { type: 'swap', tiles: [] }

function settleToResult(match: Match): Match {
  if (match.round.phase === 'result' || match.round.phase === 'done') return match
  if (match.round.phase === 'chase') {
    return play(match, match.round.actor, { type: 'settle' })
  }
  return match
}

describe('名场面纪念卡 CG 相册与 23 种番型图鉴', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('收录全部 23 种正宗场图鉴番型，并能安全读取损坏或空白存档', () => {
    expect(ALL_CATALOGUE_PATTERNS).toHaveLength(23)
    expect(ALL_CATALOGUE_PATTERNS).toContain('清一色')
    expect(ALL_CATALOGUE_PATTERNS).toContain('十三幺')
    expect(ALL_CATALOGUE_PATTERNS).toContain('十八罗汉')

    expect(parseCollection(null)).toEqual(emptyCollection())
    expect(()=>parseCollection({v:1,moments:'broken'})).toThrow()
  })

  it('普通小胡点亮图鉴且幂等不重复计数，手动收藏可定格为 CG 卡片', () => {
    // Seat 0 wins a plain 1-point hand (鸡胡 / 平胡) by self-draw.
    const deck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 27],
      [6, 7, 8, 12, 13, 14, 15, 16, 17, 21, 22, 23, 28],
    )
    const open = play(play(createMatch(0, deck, 'plain-win-1'), 0, skipSwap), 1, skipSwap)
    const settled = settleToResult(play(open, 0, { type: 'hu' }))
    expect(settled.round.phase).toBe('result')

    const first = recordRoundOutcome(emptyCollection(), settled, 0, ['女生', '男生'], 'river', { now: 1700000001000 })
    expect(first.newPatterns.length).toBeGreaterThan(0)
    expect(first.newMoments).toHaveLength(0)

    const unlockedName = first.newPatterns[0]
    expect(first.collection.patterns[unlockedName]?.count).toBe(1)
    expect(first.collection.patterns[unlockedName]?.unlockedBy).toEqual(['girl'])
    expect(first.collection.patterns[unlockedName]?.sampleHand?.hand.length).toBeGreaterThan(0)

    // Re-running on the same settled round (e.g. reload) must be idempotent.
    const repeat = recordRoundOutcome(first.collection, settled, 0, ['女生', '男生'], 'river', { now: 1700000002000 })
    expect(repeat.newPatterns).toEqual([])
    expect(repeat.newMoments).toEqual([])
    expect(repeat.collection.patterns[unlockedName]?.count).toBe(1)

    // Manual save creates a pinned commemorative CG card.
    const manual = recordRoundOutcome(first.collection, settled, 0, ['女生', '男生'], 'river', {
      manual: true,
      now: 1700000003000,
    })
    expect(manual.newMoments).toHaveLength(1)
    expect(manual.newMoments[0].kind).toBe('manual')
    expect(manual.newMoments[0].pinned).toBe(true)
    expect(manual.newMoments[0].winnerRole).toBe('girl')
  })

  it('高番大牌（清一色）自动定格名场面 CG 并落盘持久化，支持星标切换与删除', () => {
    const pureFlushDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 4, 4],
      [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 27],
    )
    const open = play(play(createMatch(0, pureFlushDeck, 'flush-cg-1'), 0, skipSwap), 1, skipSwap)
    const settled = settleToResult(play(open, 0, { type: 'hu' }))
    expect(settled.round.wins[0].patterns).toContain('清一色')
    expect(settled.round.wins[0].points).toBeGreaterThanOrEqual(4)

    const outcome = recordRoundOutcome(emptyCollection(), settled, 0, ['女生', '男生'], 'tea', { now: 1700000010000 })
    expect(outcome.newPatterns).toContain('清一色')
    expect(outcome.newMoments).toHaveLength(1)
    expect(['big-win', 'limit']).toContain(outcome.newMoments[0].kind)
    expect(outcome.newMoments[0].scene).toBe('tea')

    const restored = parseCollection(JSON.parse(JSON.stringify(outcome.collection)))
    expect(restored.moments).toHaveLength(1)
    expect(restored.patterns['清一色']?.count).toBe(1)

    const cardId = restored.moments[0].id
    const toggled = toggleMomentPin(restored, cardId)
    expect(Boolean(toggled.moments[0].pinned)).toBe(!Boolean(restored.moments[0].pinned))

    const removed = removeMomentCard(toggled, cardId)
    expect(removed.moments).toHaveLength(0)
    const reopened=recordRoundOutcome(removed, settled, 0, ['女生','男生'], 'snow')
    expect(reopened.collection.moments).toHaveLength(0)
    expect(recordRoundOutcome(removed, settled, 0, ['女生','男生'], 'snow', {manual:true}).newMoments).toHaveLength(1)
  })

  it('多根统一计入带根一次',()=>{
    const deck=buildDeck([0,0,0,0,9,9,9,9,12,12,15,15,18,18],[1,2,3,4,5,6,7,8,10,11,13,14,16])
    const g=play(play(play(createMatch(0,deck,'roots'),0,skipSwap),1,skipSwap),0,{type:'hu'})
    expect(g.round.wins[0].patterns).toContain('2 根')
    const result = recordRoundOutcome(emptyCollection(),g,0,['女生','男生'],'tea').collection
    expect(result.patterns['带根']?.count).toBe(1)
    const legacy=structuredClone(result)
    delete legacy.patterns['带根']
    legacy.recordedRounds=[]
    const upgraded=parseCollection(legacy)
    expect(upgraded.patterns['带根'].count).toBe(1)
    expect(recordRoundOutcome(upgraded,g,0,['女生','男生'],'tea').collection.patterns['龙七对'].count).toBe(1)
    expect(parseCollection(upgraded).patterns['带根'].count).toBe(1)
  })

  it('六巡追胡打平不误报反超，并记录双方图鉴解锁者', () => {
    // Seat 0 discards tile 30, Seat 1 draws 31 & discards 31, Seat 0 draws 27 to self-draw win (not firstDeal),
    // then Seat 1 chooses chase and draws 29 to flip!
    const chaseDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 30],
      [6, 7, 8, 12, 13, 14, 15, 16, 17, 21, 22, 23, 29],
      [31, 27, 29],
    )
    const open = play(play(createMatch(0, chaseDeck, 'chase-flip-cg'), 0, skipSwap), 1, skipSwap)
    const d0 = open.round.players[0].hand.find((t) => Math.floor(t / 4) === 30)!
    const turn1 = play(open, 0, { type: 'discard', tile: d0 })
    const d1 = turn1.round.players[1].hand.find((t) => Math.floor(t / 4) === 31)!
    const turn2 = play(turn1, 1, { type: 'discard', tile: d1 })
    const afterFirstHu = play(turn2, 0, { type: 'hu' })
    expect(afterFirstHu.round.phase).toBe('chase')
    const chasing = play(afterFirstHu, 1, { type: 'chase' })
    const flipped = play(chasing, 1, { type: 'hu' })
    expect(flipped.round.phase).toBe('result')
    expect(flipped.round.wins).toHaveLength(2)

    const outcome = recordRoundOutcome(emptyCollection(), flipped, 0, ['女生', '男生'], 'snow', { now: 1700000020000 })
    const flipCard = outcome.newMoments.find((m) => m.kind === 'chase-tie')
    expect(flipCard?.title).toContain('追平')
    expect(flipCard).toBeDefined()
    expect(flipCard?.stamp).toBe('追胡成功')
    expect(flipCard?.winnerRole).toBe('boy')
    expect(outcome.collection.patterns['鸡胡']?.unlockedBy).toEqual(expect.arrayContaining(['girl', 'boy']))
  })

  it('陪练模式仅 AI 胡牌时不误解锁情侣图鉴或绑定伴侣立绘', () => {
    const aiWinDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 13],
      [6, 7, 8, 12, 14, 15, 16, 17, 21, 22, 23, 29, 29],
    )
    const open = play(play(createMatch(0, aiWinDeck, 'ai-win-1'), 0, skipSwap), 1, skipSwap)
    const tile13 = open.round.players[0].hand.find((t) => Math.floor(t / 4) === 13)!
    const settled = settleToResult(play(play(open, 0, { type: 'discard', tile: tile13 }), 1, { type: 'hu' }))

    const outcome = recordRoundOutcome(emptyCollection(), settled, 0, ['我', '阿竹'], 'roof', { manual: true })
    expect(outcome.newPatterns).toEqual([])
    expect(outcome.newMoments).toEqual([])
    expect(patternProgress(outcome.collection).unlocked).toBe(0)
  })

  it('CollectionPanel 支持 CG 画廊灯箱查看、星标、删除及 23 种番型筛选', () => {
    const pureFlushDeck = buildDeck(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 4, 4],
      [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 27],
    )
    const open = play(play(createMatch(0, pureFlushDeck, 'ui-cg-1'), 0, skipSwap), 1, skipSwap)
    const settled = settleToResult(play(open, 0, { type: 'hu' }))
    const { collection } = recordRoundOutcome(emptyCollection(), settled, 0, ['女生', '男生'], 'river', { now: 1700000030000 })
    const onTogglePin = vi.fn()
    const onRemove = vi.fn()

    render(
      <>
        <TileSymbols />
        <CollectionPanel collection={collection} onTogglePin={onTogglePin} onRemove={onRemove} />
      </>,
    )

    // Open CG card into full lightbox
    const cards = screen.getAllByTestId('mj-cg-card')
    expect(cards).toHaveLength(1)
    fireEvent.click(cards[0])

    const lightbox = screen.getByTestId('mj-cg-lightbox')
    expect(lightbox).toHaveTextContent('清一色')
    fireEvent.click(screen.getByRole('button', { name: /星标/ }))
    expect(onTogglePin).toHaveBeenCalledWith(collection.moments[0].id)

    fireEvent.click(screen.getByRole('button', { name: '返回相册' }))
    expect(screen.queryByTestId('mj-cg-lightbox')).toBeNull()

    // Switch to 23-pattern compendium tab & verify filtering
    fireEvent.click(screen.getByRole('tab', { name: /番型图鉴/ }))
    const dex = screen.getByTestId('mj-pattern-dex')
    expect(dex).toHaveTextContent('/ 23')

    fireEvent.click(screen.getByRole('button', { name: /已点亮/ }))
    const unlockedEl = dex.querySelector('[data-pattern="清一色"]')
    expect(unlockedEl).toHaveAttribute('data-unlocked', 'true')
    expect(dex.querySelector('[data-pattern="十三幺"]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /待解锁/ }))
    expect(dex.querySelector('[data-pattern="十三幺"]')).toHaveAttribute('data-unlocked', 'false')
    expect(dex.querySelector('[data-pattern="清一色"]')).toBeNull()
  })

  it('Settlement 展示新番型点亮与 CG 快捷入口，并支持一键收藏普通对局', () => {
    const deck = buildDeck(
      [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 27, 27],
      [6, 7, 8, 12, 13, 14, 15, 16, 17, 21, 22, 23, 28],
    )
    const open = play(play(createMatch(0, deck, 'settle-ribbon-1'), 0, skipSwap), 1, skipSwap)
    const settled = settleToResult(play(open, 0, { type: 'hu' }))
    const onSaveMoment = vi.fn()
    const onOpenCollection = vi.fn()

    const { rerender } = render(
      <>
        <TileSymbols />
        <Settlement
          game={settled}
          names={['女生', '男生']}
          seat={0}
          ready={vi.fn()}
          home={vi.fn()}
          review={vi.fn()}
          busy={false}
          rematch={vi.fn()}
          scale={0}
          newPatterns={['平胡']}
          capturedMomentId={null}
          onSaveMoment={onSaveMoment}
          onOpenCollection={onOpenCollection}
        />
      </>,
    )

    const ribbon = screen.getByTestId('mj-settle-unlock')
    expect(ribbon).toHaveTextContent('新点亮番型：平胡')
    fireEvent.click(screen.getByRole('button', { name: '☆ 收藏此局名场面' }))
    expect(onSaveMoment).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '番型图鉴' }))
    expect(onOpenCollection).toHaveBeenCalledWith('patterns')

    rerender(
      <>
        <TileSymbols />
        <Settlement
          game={settled}
          names={['女生', '男生']}
          seat={0}
          ready={vi.fn()}
          home={vi.fn()}
          review={vi.fn()}
          busy={false}
          rematch={vi.fn()}
          scale={0}
          newPatterns={['平胡']}
          capturedMomentId="cg:settle-ribbon-1:r0:w0"
          onSaveMoment={onSaveMoment}
          onOpenCollection={onOpenCollection}
        />
      </>,
    )

    expect(screen.getByTestId('mj-settle-unlock')).toHaveTextContent('✦ 已定格名场面 CG')
    fireEvent.click(screen.getByRole('button', { name: '查看 CG' }))
    expect(onOpenCollection).toHaveBeenCalledWith('moments', 'cg:settle-ribbon-1:r0:w0')
  })
})

describe('收藏合并和长期保留',()=>{
  function result(id:string){
    const deck=buildDeck([31,31,31,32,32,32,33,33,33,14,14,6,7,8],[0,1,2,4,5,10,11,16,19,21,22,24,26])
    return play(play(play(createMatch(0,deck,id),0,skipSwap),1,skipSwap),0,{type:'hu'})
  }
  const capture=(id:string,now:number,base=emptyCollection(),manual=false)=>
    recordRoundOutcome(base,result(id),0,['女生','男生'],'tea',{now,manual}).collection

  it('combines independent hands and counts the same win only once',()=>{
    const a=capture('local',30,capture('both',20))
    const b=capture('far',40,capture('both',25))
    const both=mergeCollection(a,b)
    expect(both).toEqual(mergeCollection(b,a))
    expect(mergeCollection(both,a)).toEqual(both)
    expect(both.patterns['大三元'].count).toBe(3)
    expect(both.moments).toHaveLength(3)
    const id=a.moments[0].id
    const edited=toggleMomentPin(a,id)
    expect(mergeCollection(both,edited).moments.find(c=>c.id===id)?.pinned).toBe(false)
    const deleted=removeMomentCard(edited,id)
    expect(mergeCollection(both,deleted).moments.some(c=>c.id===id)).toBe(false)
    const restored=capture('local',50,deleted,true)
    expect(mergeCollection(deleted,restored).moments.some(c=>c.id===id)).toBe(true)
  })

  it('never evicts a pinned card or recounts an old hand after 80 rounds',()=>{
    let all=emptyCollection()
    for(let i=0;i<90;i++)all=capture('match-'+i,i+1,all)
    const loaded=parseCollection(JSON.parse(JSON.stringify(all)))
    expect(loaded.moments).toHaveLength(90)
    expect(capture('match-0',100,loaded).patterns['大三元'].count).toBe(90)
  })

  it('uses the actual score gap to distinguish a successful chase from a reversal',()=>{
    const game=result('before')
    const first=game.round.wins[0]
    const second={...first,seat:1 as const,points:2,patterns:['鸡胡'],calculation:{kind:'guard' as const}}
    for(const [score,kind] of [[9,'chase'],[2,'chase-tie'],[1,'chase-flip']] as const){
      const g={...game,round:{...game.round,wins:[{...first,points:score},second],points:[score,2] as [number,number],
        payments:[{seat:0 as const,points:score,label:'先胡',winIndex:0},{seat:1 as const,points:2,label:'追胡',winIndex:1}]}}
      const outcome=recordRoundOutcome(emptyCollection(),g,0,['女生','男生'],'tea')
      expect(outcome.newMoments.find(c=>c.winnerSeat===1)?.kind).toBe(kind)
    }
  })
})
