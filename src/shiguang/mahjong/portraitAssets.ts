import girlSmile from './portraits/mj-cast-girl-smile.webp'
import girlThink from './portraits/mj-cast-girl-think.webp'
import girlPoint from './portraits/mj-cast-girl-point.webp'
import girlWin from './portraits/mj-cast-girl-win.webp'
import girlShock from './portraits/mj-cast-girl-shock.webp'
import girlEye from './portraits/mj-cast-girl-eye.webp'

import boySmile from './portraits/mj-cast-boy-smile.webp'
import boyThink from './portraits/mj-cast-boy-think.webp'
import boyPoint from './portraits/mj-cast-boy-point.webp'
import boyWin from './portraits/mj-cast-boy-win.webp'
import boyShock from './portraits/mj-cast-boy-shock.webp'
import boyEye from './portraits/mj-cast-boy-eye.webp'

import catPlay from './portraits/mj-cast-cat-play.webp'
import catShock from './portraits/mj-cast-cat-shock.webp'
import catCheer from './portraits/mj-cast-cat-cheer.webp'

import type { CatPortraitPose, HumanPose, HumanRole } from './tableDrama'

const HUMAN_PORTRAITS: Record<HumanRole, Record<HumanPose, string>> = {
  girl: {
    smile: girlSmile,
    think: girlThink,
    point: girlPoint,
    win: girlWin,
    shock: girlShock,
  },
  boy: {
    smile: boySmile,
    think: boyThink,
    point: boyPoint,
    win: boyWin,
    shock: boyShock,
  },
}

const EYE_CUTINS: Record<HumanRole, string> = {
  girl: girlEye,
  boy: boyEye,
}

const CAT_PORTRAITS: Record<CatPortraitPose, string> = {
  play: catPlay,
  shock: catShock,
  cheer: catCheer,
}

export function humanPortraitUrl(role: HumanRole, pose: HumanPose): string {
  return HUMAN_PORTRAITS[role][pose]
}

export function eyeCutinUrl(role: HumanRole): string {
  return EYE_CUTINS[role]
}

export function catPortraitUrl(pose: CatPortraitPose): string {
  return CAT_PORTRAITS[pose]
}

// Keep decoded images for the duration of this lazy-loaded game module. A cold
// cache or one transient CDN error shouldn't consume a short portrait cue.
const decoded = new Map<string, HTMLImageElement>()
const pending = new Map<string, Promise<void>>()
function prepare(url: string): Promise<void> {
  if (decoded.has(url)) return Promise.resolve()
  const started = pending.get(url)
  if (started) return started
  const work = (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const image = new Image()
      image.src = url
      try {
        await image.decode()
        if (image.naturalWidth) {
          decoded.set(url, image)
          return
        }
      } catch {
        /* The element will use a same-character fallback on failure. */
      }
    }
  })().finally(() => pending.delete(url))
  pending.set(url, work)
  return work
}

export function prewarmPortraits() {
  if (typeof Image === 'undefined' || !Image.prototype.decode) return
  for (const url of [
    ...Object.values(HUMAN_PORTRAITS.girl),
    ...Object.values(HUMAN_PORTRAITS.boy),
    ...Object.values(EYE_CUTINS),
    ...Object.values(CAT_PORTRAITS),
  ])
    void prepare(url)
}

export function prepareDrama(event: import('./tableDrama').DramaEvent) {
  if (typeof Image === 'undefined' || !Image.prototype.decode) return
  const urls = event.vs
    ? [
        humanPortraitUrl(event.vs.left.actor, event.vs.left.pose),
        humanPortraitUrl(event.vs.right.actor, event.vs.right.pose),
      ]
    : [
        event.actor === 'cat'
          ? catPortraitUrl(event.pose as CatPortraitPose)
          : event.kind === 'chase-eye'
            ? eyeCutinUrl(event.actor)
            : humanPortraitUrl(event.actor, event.pose as HumanPose),
      ]
  if (event.victim) urls.push(humanPortraitUrl(event.victim.actor, 'shock'))
  if (event.catCameo) urls.push(catPortraitUrl(event.catCameo.pose))
  if (urls.every((url) => decoded.has(url))) return
  return Promise.all(urls.map(prepare))
}

export function portraitFallback(image: HTMLImageElement, actor: 'girl' | 'boy' | 'cat') {
  // Also handle failure of the default smile itself. Only substitute another
  // picture of this character, and stop after trying each alternative once.
  const substitutes = actor === 'cat' ? Object.values(CAT_PORTRAITS) : Object.values(HUMAN_PORTRAITS[actor])
  const attempted = Number(image.dataset.tried ?? 0)
  const current = image.getAttribute('src')
  const ranked = substitutes.sort((a, b) => Number(decoded.has(b)) - Number(decoded.has(a)))
  for (let i = attempted; i < ranked.length; i++) {
    if (ranked[i] === current) continue
    image.dataset.tried = String(i + 1)
    image.src = ranked[i]
    return
  }
  image.style.visibility = 'hidden'
}
