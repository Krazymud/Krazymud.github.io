import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DramaSound } from './tableAmbience'
import type { Scene } from './tableStyle'
import type { CatPortraitPose, CastRole, DramaEvent, HumanPose, HumanRole } from './tableDrama'
import { catPortraitUrl, eyeCutinUrl, humanPortraitUrl, portraitFallback } from './portraitAssets'
import './dramaStage.css'

function portraitUrl(actor: CastRole, pose: HumanPose | CatPortraitPose): string {
  if (actor === 'cat') return catPortraitUrl(pose as CatPortraitPose)
  return humanPortraitUrl(actor, pose as HumanPose)
}

function blipFor(actor: CastRole): DramaSound {
  return actor === 'cat' ? 'blipCat' : actor === 'girl' ? 'blipGirl' : 'blipBoy'
}

function useTypewriter(
  text: string,
  eventId: string,
  actor: CastRole,
  instant: boolean,
  onSound?: (kind: DramaSound) => void,
) {
  const [shown, setShown] = useState(instant ? text.length : 0)
  const soundRef = useRef(onSound)
  soundRef.current = onSound

  useEffect(() => {
    if (instant) {
      setShown(text.length)
      return
    }
    setShown(0)
    let count = 0
    const blip = blipFor(actor)
    const id = window.setInterval(() => {
      count += 1
      setShown(count)
      if (count % 3 === 1 && count <= text.length) {
        soundRef.current?.(blip)
      }
      if (count >= text.length) window.clearInterval(id)
    }, 28)
    return () => window.clearInterval(id)
  }, [text, eventId, actor, instant])

  return {
    visibleText: instant ? text : text.slice(0, shown),
    done: instant || shown >= text.length,
  }
}

/**
 * Unified Galgame visual-novel banter & Ace Attorney dramatic cut-in overlay.
 * - Gentle Galgame banners sit non-intrusively above the hand/controls without blocking tile play.
 * - Ace Attorney cut-ins burst boldly across the table on pong/kong/rob-kong/chase/hu/decider
 *   and dismiss instantly on any tap, Escape, or timeout.
 */
export function DramaStage({
  event,
  scene,
  scale = 1,
  onDismiss,
  onSound,
}: {
  event: DramaEvent
  scene: Scene
  scale?: number
  onDismiss: () => void
  onSound?: (kind: DramaSound) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const layer = container.current
    const root = layer?.closest<HTMLElement>('.mj-game')
    if (!layer || !root) return
    const layout = () => {
      const rect = root.getBoundingClientRect()
      const hud = root.querySelector('.mj-top')?.getBoundingClientRect()
      const buttons = root
        .querySelector('.mj-self, .mj-settle > .mj-line-buttons, .mj-cover .mj-btn')
        ?.getBoundingClientRect()
      layer.style.setProperty('--stage-head', Math.max(0, (hud?.bottom ?? rect.top) - rect.top) + 'px')
      layer.style.setProperty('--stage-foot', Math.max(0, rect.bottom - (buttons?.top ?? rect.bottom) + 10) + 'px')
    }
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null
    const bind = () => {
      layout()
      observer?.disconnect()
      observer?.observe(root)
      root
        .querySelectorAll('.mj-top,.mj-self,.mj-settle,.mj-settle > .mj-line-buttons,.mj-cover')
        .forEach((el) => observer?.observe(el))
    }
    bind()
    const changed = new MutationObserver(bind)
    changed.observe(root, { childList: true })
    const settle = (e: AnimationEvent) => {
      if (e.animationName === 'mj-reveal') layout()
    }
    root.addEventListener('animationend', settle)
    return () => {
      observer?.disconnect()
      changed.disconnect()
      root.removeEventListener('animationend', settle)
    }
  }, [event.id])
  const instant = scale <= 0
  const { visibleText, done } = useTypewriter(event.line, event.id, event.actor, instant, onSound)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDismiss])

  // 1. Gentle Galgame Visual-Novel Banter Box (opening / table props / kitten cameo)
  if (event.style === 'galgame') {
    const src = portraitUrl(event.actor, event.pose)
    return (
      <div
        key={event.id}
        ref={container}
        className={`mj-drama-galgame is-role-${event.actor} is-theme-${event.theme}${instant ? ' is-static' : ''}`}
        data-testid="mj-drama-stage"
        data-drama-style="galgame"
        data-drama-kind={event.kind}
        data-drama-actor={event.actor}
        data-drama-pose={event.pose}
      >
        <button
          type="button"
          className="mj-gal-card"
          aria-label={`${event.speaker}：${event.line}（轻点收起）`}
          onClick={onDismiss}
        >
          <span className="mj-gal-portrait-wrap" aria-hidden="true">
            <img
              src={src}
              onError={(e) => portraitFallback(e.currentTarget, event.actor)}
              alt=""
              className="mj-gal-portrait"
              decoding="async"
            />
          </span>
          <span className="mj-gal-box">
            <span className="mj-gal-head">
              <strong className={`mj-gal-name is-${event.actor}`}>{event.speaker}</strong>
              {event.sub && <small className="mj-gal-sub">{event.sub}</small>}
            </span>
            <span className="mj-gal-text">
              {visibleText}
              {done && (
                <i className="mj-gal-caret" aria-hidden="true">
                  ▾
                </i>
              )}
            </span>
            {event.catCameo && (
              <span className="mj-gal-cat-peek" aria-hidden="true">
                <img
                  src={catPortraitUrl(event.catCameo.pose)}
                  onError={(e) => portraitFallback(e.currentTarget, 'cat')}
                  alt=""
                  decoding="async"
                />
              </span>
            )}
          </span>
        </button>
      </div>
    )
  }

  // 2. Ace Attorney Narrow Eye Cut-In (Six-lamp Chase start!)
  if (event.kind === 'chase-eye' && event.actor !== 'cat') {
    const eyeSrc = eyeCutinUrl(event.actor)
    return (
      <div
        key={event.id}
        ref={container}
        className={`mj-drama-ace is-eye is-theme-${event.theme}${event.shake && !instant ? ' is-shake' : ''}${instant ? ' is-static' : ''}`}
        data-testid="mj-drama-stage"
        data-drama-style="ace"
        data-drama-kind={event.kind}
        data-drama-actor={event.actor}
        role="status"
        aria-label={`${event.speaker} ${event.stamp ?? ''} ${event.line}`}
        onClick={onDismiss}
      >
        <div className="mj-eye-band">
          <div className="mj-ace-speedlines" aria-hidden="true" />
          <img
            src={eyeSrc}
            onError={(e) => portraitFallback(e.currentTarget, event.actor)}
            alt=""
            className="mj-eye-strip"
            decoding="async"
            aria-hidden="true"
          />
          <div className="mj-eye-copy">
            {event.stamp && <span className="mj-ace-stamp">{event.stamp}</span>}
            <div className="mj-ace-caption">
              <strong className={`mj-gal-name is-${event.actor}`}>{event.speaker}</strong>
              <p>{visibleText}</p>
            </div>
          </div>
        </div>
        <button type="button" className="mj-ace-skip" aria-label="跳过立绘演出">
          轻点跳过
        </button>
      </div>
    )
  }

  // 3. Ace Attorney Diagonal Split-Screen VS Face-Off (Flat-tie Sudden Death!)
  if (event.kind === 'decider-vs' && event.vs) {
    return (
      <div
        key={event.id}
        ref={container}
        className={`mj-drama-ace is-vs is-theme-${event.theme}${event.shake && !instant ? ' is-shake' : ''}${instant ? ' is-static' : ''}`}
        data-testid="mj-drama-stage"
        data-drama-style="ace"
        data-drama-kind={event.kind}
        data-drama-actor={event.actor}
        role="status"
        aria-label={`${event.speaker}：${event.line}`}
        onClick={onDismiss}
      >
        <div className="mj-vs-stage">
          <div className="mj-vs-half left">
            <img
              src={humanPortraitUrl(event.vs.left.actor, event.vs.left.pose)}
              onError={(e) => portraitFallback(e.currentTarget, event.vs!.left.actor)}
              alt=""
              className="mj-vs-portrait"
              decoding="async"
              aria-hidden="true"
            />
            <span className="mj-vs-name">{event.vs.left.name}</span>
          </div>
          <div className="mj-vs-half right">
            <img
              src={humanPortraitUrl(event.vs.right.actor, event.vs.right.pose)}
              onError={(e) => portraitFallback(e.currentTarget, event.vs!.right.actor)}
              alt=""
              className="mj-vs-portrait"
              decoding="async"
              aria-hidden="true"
            />
            <span className="mj-vs-name">{event.vs.right.name}</span>
          </div>
          <div className="mj-vs-bolt" aria-hidden="true" />
          <div className="mj-vs-emblem">
            <span className="mj-ace-stamp">{event.stamp ?? '决 胜 ！'}</span>
            <p className="mj-vs-line">{visibleText}</p>
          </div>
        </div>
        <button type="button" className="mj-ace-skip" aria-label="跳过立绘演出">
          轻点跳过
        </button>
      </div>
    )
  }

  // 4. Ace Attorney Signature Burst Cut-In (Pong / Kong / Rob-Kong / Hu / Big-Win + Counter-Shock!)
  const mainSrc = portraitUrl(event.actor, event.pose)
  const isBig = event.kind === 'big-win'
  return (
    <div
      key={event.id}
      ref={container}
      className={`mj-drama-ace is-burst is-kind-${event.kind} is-theme-${event.theme} is-scene-${scene}${isBig ? ' is-big' : ''}${event.shake && !instant ? ' is-shake' : ''}${instant ? ' is-static' : ''}`}
      data-testid="mj-drama-stage"
      data-drama-style="ace"
      data-drama-kind={event.kind}
      data-drama-actor={event.actor}
      data-drama-pose={event.pose}
      role="status"
      aria-label={`${event.speaker} ${event.stamp ?? ''} ${event.line}`}
      onClick={onDismiss}
    >
      <div className="mj-ace-flash" aria-hidden="true" />
      {isBig && (
        <div className={`mj-ace-particles is-${scene}`} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ '--pi': i } as React.CSSProperties} />
          ))}
        </div>
      )}
      <div className="mj-ace-slash">
        <div className="mj-ace-speedlines" aria-hidden="true" />
        <div className={`mj-ace-hero is-role-${event.actor}`}>
          <img
            src={mainSrc}
            onError={(e) => portraitFallback(e.currentTarget, event.actor)}
            alt=""
            className="mj-ace-portrait"
            decoding="async"
            aria-hidden="true"
          />
        </div>
        <div className="mj-ace-copy">
          {event.stamp && <span className="mj-ace-stamp">{event.stamp}</span>}
          {event.sub && <span className="mj-ace-sub">{event.sub}</span>}
          <div className="mj-ace-caption">
            <strong className={`mj-gal-name is-${event.actor}`}>{event.speaker}</strong>
            <p>{visibleText}</p>
          </div>
        </div>
      </div>

      {event.victim && (
        <div
          className={`mj-ace-victim is-role-${event.victim.actor}`}
          data-testid="mj-drama-victim"
          data-victim-actor={event.victim.actor}
          aria-hidden="true"
        >
          <img
            src={humanPortraitUrl(event.victim.actor, event.victim.pose)}
            onError={(e) => portraitFallback(e.currentTarget, event.victim!.actor)}
            alt=""
            className="mj-ace-victim-img"
            decoding="async"
          />
          <span className="mj-ace-victim-bubble">
            <strong>{event.victim.speaker}</strong>
            <em>{event.victim.line}</em>
          </span>
        </div>
      )}

      {event.catCameo && (
        <div
          className={`mj-ace-cat is-pose-${event.catCameo.pose}`}
          data-testid="mj-drama-cat"
          data-cat-pose={event.catCameo.pose}
          aria-hidden="true"
        >
          <img
            src={catPortraitUrl(event.catCameo.pose)}
            onError={(e) => portraitFallback(e.currentTarget, 'cat')}
            alt=""
            decoding="async"
          />
          {event.catCameo.line && <span>{event.catCameo.line}</span>}
        </div>
      )}

      <button type="button" className="mj-ace-skip" aria-label="跳过立绘演出">
        轻点跳过
      </button>
    </div>
  )
}

/**
 * Cozy Galgame epilogue portrait card displayed inside Settlement modal.
 */
export function SettlementPortrait({
  actor,
  pose,
  speaker,
  line,
}: {
  actor: CastRole
  pose: HumanPose | CatPortraitPose
  speaker: string
  line: string
}) {
  return (
    <div
      className={`mj-settle-gal is-role-${actor}`}
      data-testid="mj-settle-portrait"
      data-actor={actor}
      data-pose={pose}
    >
      <span className="mj-settle-gal-img" aria-hidden="true">
        <img
          src={portraitUrl(actor, pose)}
          onError={(e) => portraitFallback(e.currentTarget, actor)}
          alt=""
          decoding="async"
        />
      </span>
      <div className="mj-settle-gal-copy">
        <strong className={`mj-gal-name is-${actor}`}>{speaker}</strong>
        <p>{line}</p>
      </div>
    </div>
  )
}

export type { HumanRole }
