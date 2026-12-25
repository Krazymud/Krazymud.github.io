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
