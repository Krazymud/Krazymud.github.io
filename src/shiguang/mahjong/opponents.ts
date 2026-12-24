export type OpponentId = 'bamboo' | 'peach' | 'zhou' | 'aunt13' | 'fox'

export interface OpponentProfile {
  id: OpponentId
  name: string
  badge: string
  tag: string
  summary: string
  thinkMs: number
  accent: string
  quips: {
    pong: string
    kong: string
    chase: string
    win: string
    suddenDeath: string
  }
}

export const OPPONENTS: readonly OpponentProfile[] = [
  {
    id: 'bamboo',
    name: '阿竹',
    badge: '竹',
    tag: '均衡稳健',
    summary: '攻守平衡，节奏温和，适合日常练手',
    thinkMs: 840,
    accent: '#6dc098',
    quips: {
      pong: '先借一张理顺手牌',
      kong: '正好凑齐，补一张看看',
      chase: '还有六巡，追一追看',
      win: '承让，这手来得正好',
      suddenDeath: '一局定胜负，专心打好每一张',
    },
  },
  {
    id: 'peach',
    name: '阿桃',
    badge: '桃',
    tag: '碰杠猛攻',
    summary: '爱碰爱杠，节奏明快，进攻非常积极',
    thinkMs: 680,
    accent: '#ef929b',
    quips: {
      pong: '这张我要啦，快手碰起！',
      kong: '开杠加分，顺便摸尾牌！',
      chase: '才不认输，六巡追回来！',
      win: '哈哈，先手拿下！',
      suddenDeath: '决胜局拼手速，看谁先胡！',
    },
  },
  {
    id: 'zhou',
    name: '老周',
    badge: '茶',
    tag: '谨慎防守',
    summary: '擅长看河辨险，优先打熟张与安全牌',
    thinkMs: 980,
    accent: '#98b4c9',
    quips: {
      pong: '稳妥起见，先收下这组',
      kong: '有把握再开杠',
      chase: '牌型已定，不妨追这几巡',
      win: '沉住气，机会自然来',
      suddenDeath: '决胜切忌放炮，步步为营',
    },
  },
  {
    id: 'aunt13',
    name: '十三姨',
    badge: '雀',
    tag: '专做大牌',
    summary: '钟情清一色、七对与带根，敢冲高番',
    thinkMs: 920,
    accent: '#f0b865',
    quips: {
      pong: '离大牌又近一步',
      kong: '带根加杠，翻倍才过瘾',
      chase: '大牌已在手里，岂能收桌？',
      win: '要做就做漂亮大牌',
      suddenDeath: '一锤定音，看我做一把大的',
    },
  },
  {
    id: 'fox',
    name: '小狸',
    badge: '狸',
    tag: '灵动奇兵',
    summary: '路数多变难猜，常出奇招反制节奏',
    thinkMs: 740,
    accent: '#e8a16b',
    quips: {
      pong: '嘿嘿，打乱一下牌序～',
      kong: '藏了这么久，亮出来啦！',
      chase: '还没完呢，看我奇袭翻盘！',
      win: '意不意外，胡啦～',
      suddenDeath: '猜猜我这把留的是什么牌？',
    },
  },
] as const

export const DEFAULT_OPPONENT: OpponentId = 'bamboo'
export const opponentKey = 'shiguang.mahjong.opponent.v1'

export function isOpponentId(value: unknown): value is OpponentId {
  return typeof value === 'string' && OPPONENTS.some((o) => o.id === value)
}

export function opponentById(id?: string | null): OpponentProfile {
  return OPPONENTS.find((o) => o.id === id) ?? OPPONENTS[0]
}

export function opponentByName(name: string): OpponentProfile | null {
  return OPPONENTS.find((o) => o.name === name) ?? null
}

export function readOpponent(): OpponentId {
  try {
    const saved = localStorage.getItem(opponentKey)
    if (isOpponentId(saved)) return saved
  } catch {
    /* Storage optional in private mode. */
  }
  return DEFAULT_OPPONENT
}

export function saveOpponent(id: OpponentId) {
  try {
    localStorage.setItem(opponentKey, id)
  } catch {
    /* Ignore storage errors. */
  }
}
