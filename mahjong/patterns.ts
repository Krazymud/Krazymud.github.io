// Each row lists only lower rows it may combine with, in the supplied
// scoring sheet's order. The same data powers the guide and the ledger.
export const values = {
  鸡胡: 1, 碰碰胡: 2.5, 混一色: 3, 七小对: 4, 清一色: 5, 小三元: 6, 龙七对: 8, 混幺九: 9, 四暗刻: 10,
  十三幺: 13, 小四喜: 13, 双龙七: 13, 蓝一色: 13, 绿一色: 13, 大三元: 13, 字一色: 16, 清幺九: 20,
  九莲宝灯: 24, 大七星: 24, 大四喜: 24, 三龙七: 24, 十八罗汉: 24,
} as const
export type Pattern = keyof typeof values
export const patterns = Object.keys(values) as Pattern[]
const high: Pattern[] = ['混一色', '清一色', '小三元', '混幺九', '小四喜', '蓝一色', '绿一色', '大三元', '字一色', '清幺九']
export const additions: Record<Pattern, Pattern[]> = {
  鸡胡: [], 碰碰胡: [], 混一色: ['碰碰胡'], 七小对: ['混一色'], 清一色: ['碰碰胡', '七小对'],
  小三元: ['碰碰胡', '混一色'], 龙七对: ['混一色', '清一色'],
  混幺九: ['混一色', '七小对', '小三元', '龙七对'],
  四暗刻: ['混一色', '清一色', '小三元', '混幺九'], 十三幺: [],
  小四喜: ['碰碰胡', '混幺九', '四暗刻'], 双龙七: ['混一色', '清一色', '小三元', '混幺九'],
  蓝一色: ['龙七对', '四暗刻', '小四喜', '双龙七'],
  绿一色: ['碰碰胡', '龙七对', '四暗刻', '双龙七', '清一色'],
  大三元: ['碰碰胡', '混一色', '混幺九', '四暗刻'],
  字一色: ['小三元', '龙七对', '小四喜', '四暗刻', '双龙七', '蓝一色'],
  清幺九: ['龙七对', '四暗刻', '双龙七'], 九莲宝灯: [], 大七星: [],
  大四喜: ['混幺九', '四暗刻', '蓝一色', '字一色'], 三龙七: high,
  十八罗汉: [...high, '大四喜', '四暗刻'],
}

export function extra(name: Pattern, included: Pattern[]) {
  if (name === '清一色' && included.includes('绿一色')) return 13
  if (name === '四暗刻' && included.includes('十八罗汉')) return 24
  return values[name]
}

export interface Win {
  parts: { name: Pattern; value: number }[]
  points: number
  wild: number[]
}

// A row defines the allowed bonuses for that base. For example 三龙七 can
// include both 字一色 and 大三元, even though 字一色 has its own shorter row.
export function combine(found: Set<Pattern>, wild: number[]): Win {
  const candidates = patterns.filter(p => found.has(p)).reverse()
  let best: Win = { parts: [], points: 0, wild }
  for (const base of candidates) {
    const chosen = candidates.filter(p => p === base || additions[base].includes(p))
    const parts = chosen.map(name => ({ name, value: extra(name, chosen) }))
    const points = parts.reduce((sum, part) => sum + part.value, 0)
    if (points > best.points) best = { parts, points, wild }
  }
  return best
}
