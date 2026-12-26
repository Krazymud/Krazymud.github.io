import { matchWinner, totals, type Match } from './engine'
import { face, other, tileName, type Pair, type Seat } from './rules'
import { opponentByName } from './opponents'
import { confirmedKongSeat } from './tablePresence'
import { propMeta, type TableProp } from './tableInteractions'
import type { DramaSound } from './tableAmbience'
import type { DramaMode, Scene } from './tableStyle'

export type CastRole = 'girl' | 'boy' | 'cat'
export type HumanRole = 'girl' | 'boy'
export type HumanPose = 'smile' | 'think' | 'point' | 'win' | 'shock'
export type CatPortraitPose = 'play' | 'shock' | 'cheer'

export type DramaKind =
  | 'opening'
  | 'prop'
  | 'cat-bird'
  | 'cat-pet'
  | 'pong'
  | 'kong'
  | 'chase-eye'
  | 'decider-vs'
  | 'rob-kong'
  | 'hu-tsumo'
  | 'hu-ron'
  | 'big-win'

export interface DramaEvent {
  id: string
  kind: DramaKind
  /** 'galgame' = gentle romantic visual-novel banter; 'ace' = electrifying Ace Attorney cut-in! */
  style: 'galgame' | 'ace'
  actor: CastRole
  pose: HumanPose | CatPortraitPose
  speaker: string
  /** Punchy Ace Attorney calligraphy stamp (e.g. '碰！' / '截胡！' / '胡了！'). */
  stamp?: string
  /** Accent palette theme for cut-in speedlines & seal. */
  theme: 'warm' | 'jade' | 'gold' | 'crimson' | 'cobalt'
  /** Visual-novel dialogue line rendered with typewriter effect. */
  line: string
  /** Optional subtitle tag (e.g. '清一色 · +8 分' or '江南雨夜'). */
  sub?: string
  /** Optional Ace Attorney counter-reaction (e.g. deal-in shock + puffed-up kitten!). */
  victim?: {
    actor: HumanRole
    pose: 'shock'
    speaker: string
    line: string
  }
  /** Optional cameo kitten reaction alongside dramatic events. */
  catCameo?: {
    pose: CatPortraitPose
    line?: string
  }
  /** Optional VS dual portrait showdown (平分决胜局). */
  vs?: {
    left: { actor: HumanRole; pose: HumanPose; name: string }
    right: { actor: HumanRole; pose: HumanPose; name: string }
  }
  /** Duration in milliseconds before auto-dismiss (scaled by motion pace; tap skips immediately). */
  durationMs: number
  /** Procedural Web Audio cue accompanying the reveal. */
  sound?: DramaSound
  /** True when the burst deserves a subtle Ace Attorney screen micro-shake. */
  shake?: boolean
}

export function seatCastRole(seat: Seat): HumanRole {
  return seat === 0 ? 'girl' : 'boy'
}

/**
 * Checks whether a seat belongs to our couple cast (with Style A likeness portraits),
 * rather than one of the 5 named practice AI partners (阿竹/阿桃/老周/十三姨/小狸).
 */
export function hasCouplePortrait(seat: Seat, names: Pair<string>, viewerSeat: Seat): boolean {
  if (seat === viewerSeat) return true
  return opponentByName(names[seat]) === null
}

function pick<T>(items: readonly T[], seed: number): T {
  return items[Math.abs(seed) % items.length]
}

const SCENE_OPENINGS: Record<Scene, readonly string[]> = {
  river: [
    '窗外雨声真好听，来一局暖暖手吧～',
    '江南雨夜最适合围桌听雨打麻将啦。',
    '灯影柔柔的，这局可要手下留情哦～',
  ],
  tea: ['茶香正好，午后慢悠悠切磋一局吧。', '清茶配好牌，看看今天谁的手气更旺！', '阳光洒在桌布上真舒服，开局咯～'],
  snow: [
    '外面飘雪啦，炉火正旺，输的人要给小猫加餐～',
    '雪夜围炉打牌，感觉每张牌都暖烘烘的。',
    '围着炭火来一盘，这局我可不会放水哦。',
  ],
  roof: [
    '天台晚风刚好，今晚的牌运一定很闪亮！',
    '霓虹亮起来了，来场畅快淋漓的对决吧。',
    '吹着晚风摸一张，看看谁先听牌～',
  ],
}

const PONG_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['等一下！这张牌我要收下啦！', '看招！正好凑齐一刻～', '嘿嘿，被我碰到了吧！'],
  boy: ['等一下，这张正合我意！', '收下了，节奏归我了！', '机会不错，直接碰起！'],
}

const KONG_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['四张齐聚！开杠补摸看运势！', '杠上开花预定，接招吧～', '开杠加分，这波稳了！'],
  boy: ['四张凑齐，开杠补一张！', '势不可挡，开杠乘胜追击！', '好牌配好杠，再摸一张！'],
}

const CHASE_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['才不认输！六巡之内看我逆转翻盘！', '异议！这局还没结束呢，追胡！'],
  boy: ['牌还没打完，六巡追胡定胜负！', '不急收桌，看我绝地反击！'],
}

const TSUMO_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['自摸啦！这手牌运太棒了吧～', '完美收尾！自己摸到的最香啦！', '胡了！今天的手气谁也挡不住～'],
  boy: ['自摸！稳稳收入囊中！', '就是这一张，完美自摸！', '手感火热，这局拿下！'],
}

const RON_WIN_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['抓到你啦！这张正好胡牌！', '看穿你的出牌啦，胡了！', '谢谢送牌，这局我笑纳咯～'],
  boy: ['看穿了！等的就是你这张！', '正中下怀，胡了！', '精准截胡，拿下这一局！'],
}

const RON_SHOCK_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['啊——居然点炮喂给你了？！', '等等，我刚打出去就胡了？！', '哼，这叫战略性让分啦…'],
  boy: ['糟了！居然正好点中你的牌？！', '不是吧，偏偏打中这一张…', '咳，故意喂你开心一下的！'],
}

const ROB_WIN_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['等一下！偷补杠被我当场截胡啦！', '抓个正着！抢杠胡翻倍拿下！'],
  boy: ['异议！补杠这一下被我截住了！', '想偷偷开杠？抢杠胡拿下！'],
}

const ROB_SHOCK_LINES: Record<HumanRole, readonly string[]> = {
  girl: ['呜哇——补个杠怎么还会被抢啦！', '救命，刚亮牌就被当场反杀了！'],
  boy: ['什么？！补杠居然被半路截胡了！', '失算了，早知道藏在手里了…'],
}

/**
 * Derive a gentle Galgame opening banter or dramatic Ace Attorney sudden-death VS face-off
 * when a fresh hand begins (`revision === 0`). Strictly public information only.
 */
export function deriveOpeningDrama(
  g: Match,
  seat: Seat,
  names: Pair<string>,
  scene: Scene,
  dramaMode: DramaMode,
): DramaEvent | null {
  if (dramaMode === 'off') return null
  const r = g.round
  if (r.phase === 'result' || r.phase === 'done') return null
  const enemy = other(seat)
  const bothCouple = hasCouplePortrait(0, names, seat) && hasCouplePortrait(1, names, seat)

  // Flat-tie sudden-death decider: electrifying Ace Attorney VS face-off!
  if (r.suddenDeath) {
    if (bothCouple) {
      return {
        id: `decider-vs-${g.id}-${g.past.length}`,
        kind: 'decider-vs',
        style: 'ace',
        actor: seatCastRole(seat),
        pose: 'point',
        speaker: '平分决胜局',
        stamp: '决 胜 ！',
        theme: 'crimson',
        line: '四局平分 · 先胡者胜，不再追胡！',
        sub: 'SUDDEN DEATH · 先胡者胜',
        vs: {
          left: { actor: 'girl', pose: 'point', name: names[0] },
          right: { actor: 'boy', pose: 'point', name: names[1] },
        },
        durationMs: 1750,
        sound: 'vs',
        shake: true,
      }
    }
    const myRole = seatCastRole(seat)
    return {
      id: `decider-solo-${g.id}-${g.past.length}`,
      kind: 'decider-vs',
      style: 'ace',
      actor: myRole,
      pose: 'point',
      speaker: names[seat],
      stamp: '决 胜 ！',
      theme: 'crimson',
      line: `与${names[enemy]}平分加赛！这把一锤定音，先胡者胜！`,
      sub: '决胜局 · 不设追胡',
      durationMs: 1550,
      sound: 'vs',
      shake: true,
    }
  }

  // Gentle Galgame opening greeting (only in 'full' mode).
  if (dramaMode !== 'full') return null
  const handNo = g.past.length + 1
  const score = totals(g)
  const speakerSeat = bothCouple ? enemy : seat
  const actor = seatCastRole(speakerSeat)
  const seed = g.id.length * 7 + handNo * 13 + scene.charCodeAt(0)

  let line = pick(SCENE_OPENINGS[scene], seed)
  let pose: HumanPose = 'smile'
  if (handNo === 4) {
    line =
      score[0] === score[1]
        ? '来到最后一局了，现在正好平分，屏息凝神吧～'
        : '四局最后一战啦，抓紧机会打出漂亮一局！'
    pose = 'think'
  } else if (handNo > 1 && score[speakerSeat] < score[other(speakerSeat)]) {
    line = '上局手感差了一点点，这把我要认真追回来咯～'
    pose = 'think'
  } else if (handNo > 1 && score[speakerSeat] > score[other(speakerSeat)]) {
    line = '手感正热乎着呢，继续开开心心打下一局～'
    pose = 'smile'
  }

  const sceneName: Record<Scene, string> = {
    river: '江南雨夜',
    tea: '午后茶馆',
    snow: '雪夜围炉',
    roof: '霓虹天台',
  }

  return {
    id: `open-${g.id}-${handNo}`,
    kind: 'opening',
    style: 'galgame',
    actor,
    pose,
    speaker: names[speakerSeat],
    theme: 'warm',
    line,
    sub: `第 ${handNo} / 4 局 · ${sceneName[scene]}`,
    durationMs: 3200,
    sound: actor === 'girl' ? 'blipGirl' : 'blipBoy',
  }
}

/**
 * Derive an Ace Attorney burst cut-in or cute kitten cameo from the latest confirmed public move.
 * Strictly reads ONLY public steps, visible discards, confirmed melds, and win results.
 */
export function deriveMoveDrama(
  prev: Match | null,
  g: Match,
  seat: Seat,
  names: Pair<string>,
  dramaMode: DramaMode,
): DramaEvent | null {
  if (dramaMode === 'off') return null
  if (!prev || prev.id !== g.id || prev.past.length !== g.past.length || g.revision <= prev.revision) {
    return null
  }
  const last = g.steps.at(-1)
  if (!last) return null
  const r = g.round
  const actorSeat = last.seat
  const actorHasPortrait = hasCouplePortrait(actorSeat, names, seat)
  const actorRole = seatCastRole(actorSeat)
  const seed = g.revision * 17 + g.past.length * 5

  // 1. WIN (胡牌 / 自摸 / 抢杠胡 / 大牌奥义!)
  if (last.move.type === 'hu' && r.wins.length > prev.round.wins.length) {
    const win = r.wins.at(-1)!
    const isBig = win.points >= 8
    const isRob = win.source === '抢杠'
    const isRon = win.source === '接炮'
    const victimSeat = other(win.seat)
    const victimHasPortrait = hasCouplePortrait(victimSeat, names, seat)
    const victimRole = seatCastRole(victimSeat)
    const winRole = seatCastRole(win.seat)
    const winnerHasPortrait = hasCouplePortrait(win.seat, names, seat)
    const patternTag = `${win.patterns.slice(0, 2).join(' · ')} +${win.points} 分`

    // If practice AI won and viewer dealt in, highlight viewer's comedic Ace Attorney shock!
    if (!winnerHasPortrait && (isRon || isRob) && victimHasPortrait) {
      return {
        id: `hu-victim-${g.id}-${g.revision}`,
        kind: isRob ? 'rob-kong' : 'hu-ron',
        style: 'ace',
        actor: victimRole,
        pose: 'shock',
        speaker: names[victimSeat],
        stamp: isRob ? '被 抢 杠 ！' : '放 炮 ！',
        theme: 'cobalt',
        line: pick(isRob ? ROB_SHOCK_LINES[victimRole] : RON_SHOCK_LINES[victimRole], seed),
        sub: `${names[win.seat]} · ${patternTag}`,
        catCameo: { pose: 'shock', line: '喵呜！？' },
        durationMs: 1550,
        sound: 'shock',
        shake: true,
      }
    }
    if (!winnerHasPortrait) return null

    if (isRob) {
      return {
        id: `rob-${g.id}-${g.revision}`,
        kind: 'rob-kong',
        style: 'ace',
        actor: winRole,
        pose: 'point',
        speaker: names[win.seat],
        stamp: '截 胡 ！',
        theme: 'crimson',
        line: pick(ROB_WIN_LINES[winRole], seed),
        sub: `抢杠胡 · ${patternTag}`,
        victim: victimHasPortrait
          ? {
              actor: victimRole,
              pose: 'shock',
              speaker: names[victimSeat],
              line: pick(ROB_SHOCK_LINES[victimRole], seed),
            }
          : undefined,
        catCameo: { pose: 'shock' },
        durationMs: 1700,
        sound: 'objection',
        shake: true,
      }
    }

    if (isBig) {
      return {
        id: `big-${g.id}-${g.revision}`,
        kind: 'big-win',
        style: 'ace',
        actor: winRole,
        pose: 'win',
        speaker: names[win.seat],
        stamp: win.source === '自摸' ? '大牌自摸！' : '满 堂 彩 ！',
        theme: 'gold',
        line: `${win.patterns[0]}！${pick(win.source === '自摸' ? TSUMO_LINES[winRole] : RON_WIN_LINES[winRole], seed)}`,
        sub: patternTag,
        victim:
          isRon && victimHasPortrait
            ? {
                actor: victimRole,
                pose: 'shock',
                speaker: names[victimSeat],
                line: pick(RON_SHOCK_LINES[victimRole], seed),
              }
            : undefined,
        catCameo: { pose: 'cheer', line: '太强啦喵！' },
        durationMs: 1800,
        sound: 'objection',
        shake: true,
      }
    }

    if (isRon) {
      return {
        id: `ron-${g.id}-${g.revision}`,
        kind: 'hu-ron',
        style: 'ace',
        actor: winRole,
        pose: 'win',
        speaker: names[win.seat],
        stamp: '胡 了 ！',
        theme: 'crimson',
        line: pick(RON_WIN_LINES[winRole], seed),
        sub: `接炮 · ${patternTag}`,
        victim: victimHasPortrait
          ? {
              actor: victimRole,
              pose: 'shock',
              speaker: names[victimSeat],
              line: pick(RON_SHOCK_LINES[victimRole], seed),
            }
          : undefined,
        catCameo: { pose: 'shock' },
        durationMs: 1650,
        sound: 'objection',
        shake: true,
      }
    }

    return {
      id: `tsumo-${g.id}-${g.revision}`,
      kind: 'hu-tsumo',
      style: 'ace',
      actor: winRole,
      pose: 'win',
      speaker: names[win.seat],
      stamp: '自 摸 ！',
      theme: 'gold',
      line: pick(TSUMO_LINES[winRole], seed),
      sub: `自摸 · ${patternTag}`,
      catCameo: { pose: 'cheer' },
      durationMs: 1500,
      sound: 'objection',
      shake: true,
    }
  }

  // 2. SIX-LAMP CHASE START: Dramatic Ace Attorney Eye Cut-in!
  if (last.move.type === 'chase' && actorHasPortrait) {
    return {
      id: `chase-eye-${g.id}-${g.revision}`,
      kind: 'chase-eye',
      style: 'ace',
      actor: actorRole,
      pose: 'point',
      speaker: names[actorSeat],
      stamp: '追 胡 ！',
      theme: 'crimson',
      line: pick(CHASE_LINES[actorRole], seed),
      sub: '六巡逆转 · 绝不认输',
      durationMs: 1350,
      sound: 'objection',
      shake: true,
    }
  }

  // 3. CONFIRMED KONG (明杠 / 补杠 / 暗杠): Bold gold-jade Cut-in!
  const kongSeat = confirmedKongSeat(g)
  if (kongSeat !== null && hasCouplePortrait(kongSeat, names, seat)) {
    const kRole = seatCastRole(kongSeat)
    return {
      id: `kong-${g.id}-${g.revision}`,
      kind: 'kong',
      style: 'ace',
      actor: kRole,
      pose: 'point',
      speaker: names[kongSeat],
      stamp: '开 杠 ！',
      theme: 'gold',
      line: pick(KONG_LINES[kRole], seed),
      sub: '杠牌加分 · 尾牌补摸',
      durationMs: 1120,
      sound: 'slam',
      shake: true,
    }
  }

  // 4. PONG (碰牌): Punchy Ace Attorney pointing Cut-in!
  if (last.move.type === 'pong' && actorHasPortrait) {
    return {
      id: `pong-${g.id}-${g.revision}`,
      kind: 'pong',
      style: 'ace',
      actor: actorRole,
      pose: 'point',
      speaker: names[actorSeat],
      stamp: '碰 ！',
      theme: 'jade',
      line: pick(PONG_LINES[actorRole], seed),
      sub: '顺手成刻',
      durationMs: 1020,
      sound: 'slam',
      shake: true,
    }
  }

  // 5. BIRD TILE (一条小鸟牌) — Adorable kitten cameo in 'full' mode!
  if (dramaMode === 'full' && last.move.type === 'discard' && face(last.move.tile) === 18) {
    return {
      id: `bird-${g.id}-${g.revision}`,
      kind: 'cat-bird',
      style: 'galgame',
      actor: 'cat',
      pose: 'play',
      speaker: '小橘猫',
      theme: 'warm',
      line: `喵呜～刚打出的${tileName(last.move.tile)}好像小鸟在飞！`,
      sub: '桌边彩蛋',
      durationMs: 2400,
      sound: 'blipCat',
    }
  }

  return null
}

/**
 * Derive a sweet Galgame portrait reaction when sending one of the 4 table props
 * (倒茶 / 敲桌子 / 扔花生 / 做鬼脸) or petting the table kitten.
 */
export function derivePropDrama(
  prop: TableProp | 'pet',
  seat: Seat,
  names: Pair<string>,
  dramaMode: DramaMode,
  seq: number,
  received = false,
): DramaEvent | null {
  if (dramaMode !== 'full') return null
  if (prop === 'pet') {
    const lines = ['呼噜呼噜～被摸头好舒服喵！', '喵呜～今天的牌运加持给你啦！', '蹭蹭手心，这把一定能自摸哦喵～']
    return {
      id: `prop-pet-${seq}`,
      kind: 'cat-pet',
      style: 'galgame',
      actor: 'cat',
      pose: seq % 2 === 0 ? 'cheer' : 'play',
      speaker: '小橘猫',
      theme: 'warm',
      line: pick(lines, seq),
      sub: received ? names[other(seat)] + '摸了摸小猫' : '摸猫好运加成',
      durationMs: 2400,
      sound: 'blipCat',
    }
  }

  const enemy = other(seat)
  const partnerHasPortrait = hasCouplePortrait(enemy, names, seat)
  const meta = propMeta(prop)
  const opp = opponentByName(names[enemy])

  // If throwing peanut, also let the chubby kitten peek excitedly!
  if (!partnerHasPortrait) {
    const myRole = seatCastRole(seat)
    const poseMap: Record<TableProp, HumanPose> = {
      tea: 'smile',
      knock: 'think',
      peanut: 'win',
      face: 'point',
    }
    return {
      id: `prop-self-${prop}-${seq}`,
      kind: 'prop',
      style: 'galgame',
      actor: myRole,
      pose: poseMap[prop],
      speaker: names[seat],
      theme: 'warm',
      line: `${meta.selfNote} · ${opp ? `${opp.name}：「${meta.byOpponent[opp.id]}」` : meta.replyDefault}`,
      catCameo: prop === 'peanut' ? { pose: 'play', line: '花生香气喵～' } : undefined,
      durationMs: 2600,
      sound: myRole === 'girl' ? 'blipGirl' : 'blipBoy',
    }
  }

  const partnerRole = seatCastRole(enemy)
  if (received) {
    const messages: Record<TableProp, [HumanPose, string]> = {
      tea: ['smile', '给你倒了杯茶，慢慢喝，小心烫～'],
      knock: ['think', '叩叩叩，在想哪张牌呢？'],
      peanut: ['win', '给你一颗花生，接好啦！'],
      face: ['point', '看这边！略略略～'],
    }
    const [pose, line] = messages[prop]
    return {
      id: 'received-' + prop + '-' + seq,
      kind: 'prop',
      style: 'galgame',
      actor: partnerRole,
      pose,
      speaker: names[enemy],
      line,
      sub: meta.label,
      theme: 'jade',
      durationMs: 3000,
      catCameo: prop === 'peanut' ? { pose: 'play' } : undefined,
      sound: partnerRole === 'girl' ? 'blipGirl' : 'blipBoy',
    }
  }
  const replyByProp: Record<TableProp, { pose: HumanPose; lines: readonly string[] }> = {
    tea: {
      pose: 'smile',
      lines: ['谢谢这杯热茶～暖到手心里啦！', '茶香真好闻，喝一口接着打～'],
    },
    knock: {
      pose: 'think',
      lines: ['别催别催，正在认真算牌呢～', '敲桌子也猜不到我留的哪张哦！'],
    },
    peanut: {
      pose: 'win',
      lines: ['精准接住！好香脆的花生～', '啊呜接到了，小猫也盯上啦！'],
    },
    face: {
      pose: 'point',
      lines: ['哼，鬼脸吓不住我，待会儿胡你！', '居然做鬼脸，看我等下反杀你哦～'],
    },
  }
  const choice = replyByProp[prop]
  return {
    id: `prop-partner-${prop}-${seq}`,
    kind: 'prop',
    style: 'galgame',
    actor: partnerRole,
    pose: choice.pose,
    speaker: names[enemy],
    theme: prop === 'face' ? 'crimson' : 'warm',
    line: pick(choice.lines, seq),
    sub: `${names[seat]}${meta.selfNote}`,
    catCameo: prop === 'peanut' ? { pose: 'play' } : undefined,
    durationMs: 2600,
    sound: partnerRole === 'girl' ? 'blipGirl' : 'blipBoy',
  }
}

/**
 * Derive a warm Galgame epilogue reaction for the Settlement screen so finishing a round
 * feels like a cozy visual-novel chapter end.
 */
export function deriveSettlementDrama(
  g: Match,
  seat: Seat,
  names: Pair<string>,
  dramaMode: DramaMode,
): { actor: CastRole; pose: HumanPose | CatPortraitPose; speaker: string; line: string } | null {
  if (dramaMode === 'off') return null
  const r = g.round
  const done = r.phase === 'done'
  const lastWin = r.wins.at(-1) ?? null
  const winner = matchWinner(g)
  const myRole = seatCastRole(seat)
  const enemy = other(seat)
  const enemyRole = seatCastRole(enemy)
  const enemyCouple = hasCouplePortrait(enemy, names, seat)

  if (done) {
    if (r.suddenDeath && lastWin) {
      const role = hasCouplePortrait(lastWin.seat, names, seat) ? seatCastRole(lastWin.seat) : myRole
      return {
        actor: role,
        pose: role === myRole && lastWin.seat !== seat ? 'smile' : 'win',
        speaker: names[lastWin.seat === enemy && !enemyCouple ? seat : lastWin.seat],
        line:
          lastWin.seat === seat
            ? '决胜局抢先胡牌，这次我赢啦！'
            : enemyCouple
              ? '先胡为胜！这局我拿下啦～'
              : '差一点就抢到了，下次再来！',
      }
    }
    if (winner === null) {
      return {
        actor: 'cat',
        pose: 'cheer',
        speaker: '小橘猫',
        line: r.suddenDeath ? '决胜流局，平分秋色喵～' : '旗鼓相当的平局喵！要不要加赛一局决胜局？',
      }
    }
    const iWon = winner === seat
    if (iWon) {
      return {
        actor: myRole,
        pose: 'win',
        speaker: names[seat],
        line: r.suddenDeath ? '决胜局流局，靠杠分险胜啦！' : '四局大获全胜！今晚的幸运值全点满啦～',
      }
    }
    if (enemyCouple) {
      return {
        actor: enemyRole,
        pose: 'win',
        speaker: names[enemy],
        line: '承让啦～下次再来切磋，我请你喝热茶！',
      }
    }
    return {
      actor: myRole,
      pose: 'smile',
      speaker: names[seat],
      line: '差一点点就反超了，下次一定赢回来！',
    }
  }

  if (!lastWin) {
    return {
      actor: 'cat',
      pose: 'play',
      speaker: '小橘猫',
      line: '这局流局收尾啦，换副好牌下局继续喵～',
    }
  }

  if (lastWin.seat === seat) {
    return {
      actor: myRole,
      pose: 'win',
      speaker: names[seat],
      line:
        lastWin.points >= 8
          ? `大牌「${lastWin.patterns[0]}」到手，这手感太棒啦！`
          : `漂亮拿下 +${lastWin.points} 分，乘胜追击下一局！`,
    }
  }

  if (lastWin.source === '接炮' || lastWin.source === '抢杠') {
    return {
      actor: myRole,
      pose: 'shock',
      speaker: names[seat],
      line:
        lastWin.source === '抢杠'
          ? '居然被半路抢杠了…下局一定要扳回来！'
          : '不小心点炮啦，下局看我谨慎防守再反杀！',
    }
  }

  return {
    actor: enemyCouple ? enemyRole : myRole,
    pose: enemyCouple ? 'win' : 'think',
    speaker: enemyCouple ? names[enemy] : names[seat],
    line: enemyCouple ? `嘿嘿，自摸 +${lastWin.points} 分，下局继续哦～` : '对方手气好旺，下局换个思路稳住节奏！',
  }
}
