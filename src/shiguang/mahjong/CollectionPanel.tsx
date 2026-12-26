import { useMemo, useState, type CSSProperties } from 'react'
import { catalogue, rateText } from './lessons'
import { Panorama } from './Scenery'
import { Piece, Sample } from './Tiles'
import { catPortraitUrl, humanPortraitUrl, portraitFallback } from './portraitAssets'
import { scenes, type Scene } from './tableStyle'
import {
  MAX_MOMENT_CARDS,
  patternProgress,
  type HandSnapshot,
  type MahjongCollection,
  type MomentCard,
} from './collection'
import './collection.css'

type CollectionTab = 'moments' | 'patterns'
type MomentFilter = 'all' | 'pinned' | 'big' | 'drama'
type PatternFilter = 'all' | 'unlocked' | 'locked'

const SCENE_NAME: Record<Scene, string> = Object.fromEntries(scenes.map((s) => [s.id, s.name])) as Record<Scene, string>

const KIND_THEME: Record<MomentCard['kind'], string> = {
  limit: 'crimson-gold',
  'big-win': 'gold',
  'rob-kong': 'crimson',
  'chase-flip': 'amber',
  'chase-tie': 'amber',
  chase: 'amber',
  decider: 'cobalt',
  manual: 'jade',
}

function formatDate(ts: number): string {
  try {
    const d = new Date(ts)
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    return `${m}/${day} ${hh}:${mm}`
  } catch {
    return ''
  }
}

function HandStrip({ hand }: { hand: HandSnapshot }) {
  const count=hand.melds.reduce((n,m)=>n+m.length,hand.hand.length+1)
  return (
    <div className="mj-cg-hand" aria-label="胡牌手牌快照" style={{'--cards':count,'--sets':hand.melds.length} as CSSProperties}>
      {hand.melds.map((group, idx) => (
        <span key={idx} className="mj-cg-group">
          {group.map((f, j) => (
            <Piece key={j} f={f} small />
          ))}
        </span>
      ))}
      <span className="mj-cg-group">
        {hand.hand.map((f, idx) => (
          <Piece key={idx} f={f} small />
        ))}
      </span>
      <span className="mj-cg-win-tile" title="胡牌张">
        <Piece f={hand.winTile} small />
      </span>
    </div>
  )
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

async function exportMomentPoster(card: MomentCard): Promise<boolean> {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 760
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    // Rich themed backdrop gradient
    const palettes: Record<MomentCard['kind'], [string, string, string]> = {
      limit: ['#3b0d14', '#7e1e26', '#1a0a10'],
      'big-win': ['#3b2109', '#7d4a16', '#16100a'],
      'rob-kong': ['#400f18', '#96222c', '#140c14'],
      'chase-flip': ['#3d1a0d', '#8c3919', '#151014'],
      'chase-tie': ['#3d1a0d', '#8c3919', '#151014'],
      chase: ['#3d1a0d', '#8c3919', '#151014'],
      decider: ['#0d2240', '#1c4d66', '#0a1424'],
      manual: ['#0b3029', '#195c4e', '#081a17'],
    }
    const [c0, c1, c2] = palettes[card.kind]
    const grad = ctx.createLinearGradient(0, 0, 1200, 760)
    grad.addColorStop(0, c0)
    grad.addColorStop(0.55, c1)
    grad.addColorStop(1, c2)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1200, 760)

    // Subtle speedline streaks
    ctx.strokeStyle = 'rgba(255, 232, 165, 0.08)'
    ctx.lineWidth = 3
    for (let i = -4; i < 24; i++) {
      ctx.beginPath()
      ctx.moveTo(i * 68, 0)
      ctx.lineTo(i * 68 - 220, 760)
      ctx.stroke()
    }

    // Gold decorative border frame
    ctx.strokeStyle = 'rgba(246, 212, 134, 0.72)'
    ctx.lineWidth = 4
    ctx.strokeRect(24, 24, 1152, 712)
    ctx.strokeStyle = 'rgba(246, 212, 134, 0.28)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(34, 34, 1132, 692)

    // Draw Style A character portrait(s) + kitten cameo
    const mainImg = await loadImg(humanPortraitUrl(card.winnerRole, card.winnerPose))
    const scale = Math.min(500 / mainImg.width, 610 / mainImg.height)
    const dw = mainImg.width * scale
    const dh = mainImg.height * scale
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'
    ctx.shadowBlur = 28
    ctx.drawImage(mainImg, 44, 736 - dh, dw, dh)
    ctx.restore()

    try {
      const catImg = await loadImg(catPortraitUrl(card.catPose))
      const cs = Math.min(176 / catImg.width, 176 / catImg.height)
      ctx.drawImage(catImg, 40, 526, catImg.width * cs, catImg.height * cs)
    } catch {
      /* Optional kitten cameo. */
    }

    // Typography & seal
    ctx.fillStyle = '#ffe599'
    ctx.font = '700 22px "Microsoft YaHei", sans-serif'
    ctx.fillText(`拾光 · 双人麻将 · ${SCENE_NAME[card.scene]} · ${card.stamp}`, 548, 114, 600)

    ctx.fillStyle = '#fff9e6'
    ctx.font = '900 52px "STSong", "SimSun", serif'
    ctx.fillText(card.title, 548, 192, 600)

    ctx.fillStyle = '#f8d78e'
    ctx.font = '700 27px "Microsoft YaHei", sans-serif'
    ctx.fillText(`${card.subtitle}   ·   总分 ${card.scores[0]} ∶ ${card.scores[1]}`, 548, 248, 600)

    // Patterns row
    ctx.fillStyle = '#d9f2e6'
    ctx.font = '600 22px "Microsoft YaHei", sans-serif'
    ctx.fillText(`番型：${card.patterns.join(' · ')}`, 548, 302, 600)

    // Galgame dialogue box (positioned cleanly above bottom-right cameo)
    ctx.fillStyle = 'rgba(7, 28, 24, 0.88)'
    ctx.strokeStyle = 'rgba(240, 206, 128, 0.72)'
    ctx.lineWidth = 2
    ctx.fillRect(545, 344, 590, 146)
    ctx.strokeRect(545, 344, 590, 146)

    ctx.fillStyle = '#ffe29a'
    ctx.font = '700 22px "Microsoft YaHei", sans-serif'
    ctx.fillText(card.winnerName, 574, 386)

    ctx.fillStyle = '#fff7e4'
    ctx.font = '500 24px "Microsoft YaHei", sans-serif'
    const quote = card.quote
    const line1 = quote.slice(0, 20)
    const line2 = quote.slice(20)
    ctx.fillText(line1, 574, 430, 535)
    if (line2) ctx.fillText(line2, 574, 466, 535)

    if (card.loserRole) {
      try {
        const loseImg = await loadImg(humanPortraitUrl(card.loserRole, 'shock'))
        const ls = Math.min(220 / loseImg.width, 224 / loseImg.height)
        const lw = loseImg.width * ls
        const lh = loseImg.height * ls
        ctx.save()
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)'
        ctx.shadowBlur = 18
        ctx.drawImage(loseImg, 916, 736 - lh, lw, lh)
        ctx.restore()
      } catch {
        /* Optional counter portrait. */
      }
    }

    ctx.fillStyle = 'rgba(255, 243, 214, 0.74)'
    ctx.font = '500 18px "Microsoft YaHei", sans-serif'
    ctx.fillText(`定格于 ${formatDate(card.createdAt)}`, 548, 694)

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
    if (!blob) return false
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `shiguang-mahjong-cg-${card.kind}-${card.points}pt.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  } catch {
    return false
  }
}

export function CollectionPanel({
  collection,
  notice, retry,
  initialTab = 'moments',
  initialCardId = null,
  onTogglePin,
  onRemove,
}: {
  collection: MahjongCollection
  notice?: string
  retry?: () => void
  initialTab?: CollectionTab
  initialCardId?: string | null
  onTogglePin: (id: string) => void
  onRemove: (id: string) => void
}) {
  const [tab, setTab] = useState<CollectionTab>(initialTab)
  const [momentFilter, setMomentFilter] = useState<MomentFilter>('all')
  const [patternFilter, setPatternFilter] = useState<PatternFilter>('all')
  const [activeId, setActiveId] = useState<string | null>(initialCardId)
  const [exportNote, setExportNote] = useState('')

  const progress = useMemo(() => patternProgress(collection), [collection])

  const filteredMoments = useMemo(() => {
    return collection.moments.filter((m) => {
      if (momentFilter === 'pinned') return Boolean(m.pinned)
      if (momentFilter === 'big') return m.points >= 4 || m.kind === 'limit'
      if (momentFilter === 'drama') return m.kind === 'rob-kong' || m.kind.startsWith('chase') || m.kind === 'decider'
      return true
    })
  }, [collection.moments, momentFilter])

  const activeCard = useMemo(
    () => (activeId ? collection.moments.find((m) => m.id === activeId) ?? null : null),
    [activeId, collection.moments],
  )

  const handleExport = async (card: MomentCard) => {
    setExportNote('正在生成海报…')
    const ok = await exportMomentPoster(card)
    setExportNote(ok ? '已保存纪念海报 PNG' : '当前浏览器暂不支持导出海报')
    window.setTimeout(() => setExportNote(''), 2600)
  }

  return (
    <div className="mj-col" data-testid="mj-collection">
      {notice&&<p className="mj-cg-note" role={retry?'alert':'status'}>
        {notice}{retry&&<button className="mj-link" onClick={retry}>重试</button>}
      </p>}
      <div className="mj-tabs mj-col-tabs" role="tablist" aria-label="收藏分类">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'moments'}
          aria-pressed={tab === 'moments'}
          onClick={() => {
            setTab('moments')
            setActiveId(null)
          }}
        >
          名场面 CG 相册 · {collection.moments.length}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'patterns'}
          aria-pressed={tab === 'patterns'}
          onClick={() => {
            setTab('patterns')
            setActiveId(null)
          }}
        >
          番型图鉴 · {progress.unlocked}/{progress.total}
        </button>
      </div>

      {tab === 'moments' ? (
        activeCard ? (
          <section
            className={`mj-cg-lightbox is-theme-${KIND_THEME[activeCard.kind]}`}
            data-testid="mj-cg-lightbox"
            aria-label={activeCard.title}
          >
            <div className="mj-cg-hero">
              <Panorama scene={activeCard.scene} />
              <div className="mj-cg-vignette" aria-hidden="true" />
              <div className="mj-cg-hero-top">
                <span className="mj-cg-stamp">{activeCard.stamp}</span>
                <span className="mj-cg-score-pill">+{activeCard.points} 分</span>
              </div>
              <div className={`mj-cg-cast${activeCard.dualPortrait ? ' is-dual' : ''}`}>
                <img
                  src={humanPortraitUrl(activeCard.winnerRole, activeCard.winnerPose)}
                  onError={e=>portraitFallback(e.currentTarget,activeCard.winnerRole)}
                  alt=""
                  className="mj-cg-hero-portrait"
                  decoding="async"
                />
                {activeCard.dualPortrait && (
                  <img
                    src={humanPortraitUrl(activeCard.winnerRole === 'girl' ? 'boy' : 'girl', 'point')}
                    onError={e=>portraitFallback(e.currentTarget,activeCard.winnerRole==='girl'?'boy':'girl')}
                    alt=""
                    className="mj-cg-hero-portrait second"
                    decoding="async"
                  />
                )}
                {!activeCard.dualPortrait && activeCard.loserRole && (
                  <img
                    src={humanPortraitUrl(activeCard.loserRole, 'shock')}
                    onError={e=>portraitFallback(e.currentTarget,activeCard.loserRole!)}
                    alt=""
                    className="mj-cg-loser-portrait"
                    decoding="async"
                  />
                )}
                <img
                  src={catPortraitUrl(activeCard.catPose)}
                  onError={e=>portraitFallback(e.currentTarget,'cat')}
                  alt=""
                  className="mj-cg-cat-portrait"
                  decoding="async"
                />
              </div>
              <div className="mj-cg-dialogue">
                <div className="mj-cg-dialogue-head">
                  <strong className={`mj-gal-name is-${activeCard.winnerRole}`}>{activeCard.winnerName}</strong>
                  <span>{SCENE_NAME[activeCard.scene]} · {formatDate(activeCard.createdAt)}</span>
                </div>
                <p>{activeCard.quote}</p>
              </div>
            </div>

            <div className="mj-cg-meta">
              <h3>{activeCard.title}</h3>
              <p className="mj-cg-sub">{activeCard.subtitle} · 总分 {activeCard.scores[0]} ∶ {activeCard.scores[1]}</p>
              <div className="mj-cg-tags">
                {activeCard.patterns.map((p) => (
                  <span key={p}>{p}</span>
                ))}
              </div>
              <HandStrip hand={activeCard.hand} />
            </div>

            {exportNote && <p className="mj-cg-note" role="status">{exportNote}</p>}

            <div className="mj-line-buttons mj-cg-actions">
              <button type="button" className="mj-btn quiet" onClick={() => setActiveId(null)}>
                返回相册
              </button>
              <button
                type="button"
                className={`mj-btn ${activeCard.pinned ? 'gold' : 'quiet'}`}
                onClick={() => onTogglePin(activeCard.id)}
              >
                {activeCard.pinned ? '★ 已星标' : '☆ 星标收藏'}
              </button>
              <button type="button" className="mj-btn jade" onClick={() => void handleExport(activeCard)}>
                保存海报 PNG
              </button>
              <button
                type="button"
                className="mj-btn quiet"
                onClick={() => {
                  onRemove(activeCard.id)
                  setActiveId(null)
                }}
              >
                删除
              </button>
            </div>
          </section>
        ) : (
          <div className="mj-cg-wrap">
            <p className="mj-cg-note">星标不自动清理，其余保留最新 {MAX_MOMENT_CARDS} 张。</p>
            <div className="mj-col-filters" role="group" aria-label="筛选名场面">
              {(
                [
                  ['all', '全部'],
                  ['pinned', '★ 星标'],
                  ['big', '大牌满贯'],
                  ['drama', '追胡与决胜'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={momentFilter === id}
                  onClick={() => setMomentFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {!filteredMoments.length ? (
              <div className="mj-cg-empty" data-testid="mj-cg-empty">
                <img src={catPortraitUrl('cheer')} alt="" decoding="async" />
                <div>
                  <strong>{collection.moments.length ? '该分类暂无名场面' : '还没有定格名场面 CG'}</strong>
                  <p>
                    打出 <b>4 分以上大牌</b>、<b>抢杠胡</b>、<b>六巡追胡成功</b>或<b>平分决胜局</b>会自动定格为精美纪念卡，也可以在任意结算页点「收藏此局名场面」留存喵～
                  </p>
                </div>
              </div>
            ) : (
              <div className="mj-cg-grid" data-testid="mj-cg-grid">
                {filteredMoments.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    className={`mj-cg-card is-theme-${KIND_THEME[card.kind]}`}
                    data-testid="mj-cg-card"
                    onClick={() => setActiveId(card.id)}
                  >
                    <div className="mj-cg-thumb">
                      <Panorama scene={card.scene} />
                      <div className="mj-cg-vignette" aria-hidden="true" />
                      <span className="mj-cg-stamp">{card.stamp}</span>
                      {card.pinned && <span className="mj-cg-star" aria-label="已星标">★</span>}
                      <img
                        src={humanPortraitUrl(card.winnerRole, card.winnerPose)}
                        onError={e=>portraitFallback(e.currentTarget,card.winnerRole)}
                        alt=""
                        className="mj-cg-thumb-portrait"
                        decoding="async"
                      />
                      <img
                        src={catPortraitUrl(card.catPose)}
                        alt=""
                        className="mj-cg-thumb-cat"
                        decoding="async"
                      />
                      <span className="mj-cg-pts">+{card.points} 分</span>
                    </div>
                    <div className="mj-cg-card-copy">
                      <strong>{card.title}</strong>
                      <small>{card.winnerName} · {SCENE_NAME[card.scene]} · {formatDate(card.createdAt)}</small>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      ) : (
        <div className="mj-dex" data-testid="mj-pattern-dex">
          <div className="mj-dex-banner">
            <div className="mj-dex-head">
              <strong>双人番型图鉴</strong>
              <span>已点亮 <b>{progress.unlocked}</b> / {progress.total} 种（{progress.percent}%）</span>
            </div>
            <div className="mj-dex-bar" aria-hidden="true">
              <i style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="mj-col-filters" role="group" aria-label="筛选番型">
              {(
                [
                  ['all', `全部 ${progress.total}`],
                  ['unlocked', `已点亮 ${progress.unlocked}`],
                  ['locked', `待解锁 ${progress.total - progress.unlocked}`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={patternFilter === id}
                  onClick={() => setPatternFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {catalogue.map((group) => {
            const visibleItems = group.items.filter((item) => {
              const unlocked = (collection.patterns[item.name]?.count ?? 0) > 0
              if (patternFilter === 'unlocked') return unlocked
              if (patternFilter === 'locked') return !unlocked
              return true
            })
            if (!visibleItems.length) return null
            return (
              <section key={group.section} className="mj-dex-section">
                <h3>{group.section}</h3>
                <div className="mj-dex-grid">
                  {visibleItems.map((item) => {
                    const rec = collection.patterns[item.name]
                    const unlocked = Boolean(rec && rec.count > 0)
                    return (
                      <details
                        key={item.name}
                        className={'mj-dex-item' + (unlocked ? ' is-unlocked' : ' is-locked')}
                        data-pattern={item.name}
                        data-unlocked={unlocked ? 'true' : 'false'}
                      >
                        <summary>
                          <div className="mj-dex-row">
                            <strong>{item.name}</strong>
                            <span className="mj-dex-rate">{rateText(item.name)}</span>
                          </div>
                          <div className="mj-dex-meta">
                            {unlocked && rec ? (
                              <>
                                <em className="mj-dex-badge">已点亮 · {rec.count} 次 · 最高 {rec.bestPoints} 分</em>
                                <span className="mj-dex-who">
                                  {rec.unlockedBy.includes('girl') && <i className="g">她</i>}
                                  {rec.unlockedBy.includes('boy') && <i className="b">他</i>}
                                </span>
                              </>
                            ) : (
                              <em className="mj-dex-badge locked">待解锁</em>
                            )}
                          </div>
                        </summary>
                        <div className="mj-dex-detail">
                          <p>{item.meaning}</p>
                          <small>{item.tip}</small>
                          {unlocked && rec?.sampleHand ? (
                            <div className="mj-dex-hand-box">
                              <span>最佳达成手牌</span>
                              <HandStrip hand={rec.sampleHand} />
                            </div>
                          ) : item.faces ? (
                            <div className="mj-dex-hand-box sample">
                              <span>图鉴牌例</span>
                              <Sample faces={item.faces} />
                            </div>
                          ) : null}
                        </div>
                      </details>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
