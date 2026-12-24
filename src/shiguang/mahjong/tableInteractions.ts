import type { Match } from './engine'
import { face, other, type Seat } from './rules'
import type { OpponentId } from './opponents'

export type TableProp = 'tea' | 'knock' | 'peanut' | 'face'

export interface PropMeta {
  id: TableProp
  label: string
  icon: string
  selfNote: string
  replyDefault: string
  byOpponent: Record<OpponentId, string>
}

export const TABLE_PROPS: readonly PropMeta[] = [
  {
    id: 'tea',
    label: '倒茶',
    icon: '茶',
    selfNote: '斟了一盏热茶',
    replyDefault: '谢谢这杯热茶～',
    byOpponent: {
      bamboo: '清茶润喉，多谢相敬',
      peach: '刚好口渴啦，干杯！',
      zhou: '好茶好火候，不急慢慢打',
      aunt13: '茶香提神，这把准出大牌',
      fox: '呼呼有点烫，谢谢投喂～',
    },
  },
  {
    id: 'knock',
    label: '敲桌子',
    icon: '叩',
    selfNote: '轻敲三下桌沿',
    replyDefault: '别催别催，在想啦',
    byOpponent: {
      bamboo: '稍候片刻，这就落牌',
      peach: '催我干嘛，马上就碰你！',
      zhou: '莫急莫急，容老夫算清安全张',
      aunt13: '做大牌哪能着急呀',
      fox: '嘿嘿，敲我也猜不出我打啥',
    },
  },
  {
    id: 'peanut',
    label: '扔花生',
    icon: '豆',
    selfNote: '抛出一颗酥花生',
    replyDefault: '接住了，好香！',
    byOpponent: {
      bamboo: '接个正着，香脆可口',
      peach: '啊呜接住，再扔一颗！',
      zhou: '配茶正合适，多谢啦',
      aunt13: '边磕花生边听大牌，惬意',
      fox: '精准接住！小猫也盯上了呢',
    },
  },
  {
    id: 'face',
    label: '做鬼脸',
    icon: '趣',
    selfNote: '俏皮眨眼做鬼脸',
    replyDefault: '哼，看我待会儿胡你！',
    byOpponent: {
      bamboo: '哈哈，牌桌有你真热闹',
      peach: '鬼脸可吓不住我，接招！',
      zhou: '年轻人真有精神头',
      aunt13: '调皮，待会儿让你见识清一色',
      fox: '略略略，比比谁更调皮～',
    },
  },
] as const

export function propMeta(id: TableProp): PropMeta {
  return TABLE_PROPS.find((p) => p.id === id) ?? TABLE_PROPS[0]
}

export type EasterEggKind = 'bird-tile' | 'big-win' | 'rob-drama' | 'firefly' | 'steam-heart'

export interface TableEasterEgg {
  kind: EasterEggKind
  key: string
  text: string
  catInterest?: 'firefly' | 'peek' | 'cheer'
}

/**
 * Strictly public-only easter eggs derived solely from confirmed public moves,
 * visible discarded tile face, and deterministic public revision numbers.
 * Never reads opponent concealed hand, hidden swap tiles, or wall order.
 */
export function deriveTableEasterEgg(g: Match): TableEasterEgg | null {
  const last = g.steps.at(-1)
  if (!last) return null
  const r = g.round

  // 1. Publicly discarded 1-bamboo (小鸟牌): the table kitten playfully eyes the little bird!
  if (last.move.type === 'discard' && face(last.move.tile) === 18) {
    return {
      kind: 'bird-tile',
      key: `egg-bird-${g.id}-${g.revision}`,
      text: '小猫盯上了刚打出的一条小鸟',
      catInterest: 'peek',
    }
  }

  // 2. Dramatic rob-kong or >= 8pt big hand win celebration.
  const latestWin = r.wins.at(-1)
  if (last.move.type === 'hu' && latestWin) {
    if (latestWin.source === '抢杠') {
      return {
        kind: 'rob-drama',
        key: `egg-rob-${g.id}-${g.revision}`,
        text: '半路截胡！补杠被抢下啦',
        catInterest: 'cheer',
      }
    }
    if (latestWin.points >= 8) {
      return {
        kind: 'big-win',
        key: `egg-big-${g.id}-${g.revision}`,
        text: `${latestWin.patterns[0]} · 满堂彩！`,
        catInterest: 'cheer',
      }
    }
  }

  // 3. Low-probability cozy ambient easter eggs on public turn beats (strictly public hash).
  if (last.move.type === 'discard' && r.phase === 'discard' && g.revision >= 6) {
    const hash = ((g.revision * 2654435761 + r.wall.length * 40503) >>> 0) % 100
    if (hash < 11) {
      return {
        kind: 'firefly',
        key: `egg-firefly-${g.id}-${g.revision}`,
        text: '一只萤火虫掠过桌角',
        catInterest: 'firefly',
      }
    }
    if (hash >= 88 && hash < 95) {
      return {
        kind: 'steam-heart',
        key: `egg-steam-${g.id}-${g.revision}`,
        text: '茶香袅袅，灯影温柔',
      }
    }
  }

  return null
}

/**
 * Returns the seat that just dealt into a ron (接炮/放炮) win, or null otherwise.
 */
export function dealtInSeat(g: Match): Seat | null {
  const last = g.steps.at(-1)
  const latestWin = g.round.wins.at(-1)
  if (last?.move.type !== 'hu' || !latestWin || latestWin.source !== '接炮') return null
  return other(latestWin.seat)
}
