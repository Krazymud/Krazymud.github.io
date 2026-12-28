import { describe, expect, it } from 'vitest'
import { combine, patterns, type Pattern } from './patterns'
import { score, sequences, type Meld, type Mode } from './rules'

function tiles(spec: string) {
  return Array.from(spec.matchAll(/([1-9]+)([mpsz])/g)).flatMap(([, numbers, suit]) =>
    [...numbers].map(c => 'mpsz'.indexOf(suit) * 9 + Number(c) - 1))
}
const judge = (spec: string, mode: Mode = 'classic', self = true, melds: Meld[] = []) =>
  score(tiles(spec), melds, mode, self)
const parts = (spec: string) => judge(spec)?.parts.map(part => part.name)

describe('基本番型与叠加', () => {
  const examples: Partial<Record<Pattern, string>> = {
    鸡胡: '123m456p789s11122z', 混一色: '123345678m11122z', 七小对: '1122m3344p5566s11z',
    清一色: '12323445678999m', 小三元: '123m456p55566677z', 龙七对: '111122m3344p5566s',
    混幺九: '111m999p111999s11z', 四暗刻: '111m222p333s44455z', 十三幺: '19m19p19s12345677z',
    小四喜: '123m11122233344z', 双龙七: '11112222m3344p66s', 蓝一色: '888p11122244477z',
    绿一色: '22233344466688s', 大三元: '123m22p555666777z', 字一色: '11122255566644z',
    清幺九: '111999m111p999s11s', 九莲宝灯: '11123455678999m', 大七星: '11223344556677z',
    大四喜: '11m111222333444z', 三龙七: '11112222m4444s11z',
  }
  it.each(Object.entries(examples))('%s 能被识别', (name, spec) => {
    expect(parts(spec)).toContain(name)
  })

  it('四暗刻只能在自摸或单骑接炮时成立，明碰计碰碰胡', () => {
    expect(judge('111m222p333s44455z', 'big', false)?.points).toBe(10)
    expect(judge('111m222p333s55444z', 'big', false)?.points).toBe(2.5)
    expect(judge('222p333s44455z', 'big', true, [{ kind: '碰', tiles: tiles('111m') }])?.points).toBe(2.5)
  })
  it('绿一色加清一色给 13 分，十八罗汉加四暗刻给 24 分', () => {
    expect(judge('22233344466688s')?.parts).toContainEqual({ name: '清一色', value: 13 })
    const kongs: Meld[] = [0, 10, 20, 27].map(f => ({ kind: '暗杠', tiles: [f, f, f, f] }))
    expect(judge('88s', 'big', true, kongs)).toMatchObject({
      points: 48, parts: [{ name: '十八罗汉', value: 24 }, { name: '四暗刻', value: 24 }],
    })
    expect(patterns).toHaveLength(22)
  })
  it('蓝一色包括风、白板、八饼，不包括二饼、四饼和发财', () => {
    for (const tile of ['222p', '444p', '666z']) expect(parts(tile + '11122244477z')).not.toContain('蓝一色')
    expect(parts('888p11122244477z')).toContain('蓝一色')
  })
  it('按表允许七对的四张兼算三元、四喜，多个等级不重复加分', () => {
    expect(parts('22m33p5555666677z')).toEqual(['双龙七', '小三元'])
    expect(parts('55556666777711z')).toEqual(['三龙七', '字一色', '大三元'])
    expect(parts('11112222333344z')).toEqual(['三龙七', '字一色', '蓝一色', '小四喜'])
    expect(combine(new Set(['鸡胡', '碰碰胡', '四暗刻', '混一色']), []).points).toBe(13)
    expect(judge('11123455678999m')?.points).toBe(24)
  })
})

describe('三种玩法', () => {
  it('十三幺的第十四张必须组成幺九或字牌对子，红中可以替代缺少的对子', () => {
    expect(judge('19m19p19s1234567z5m')).toBeNull()
    expect(judge('19m19p19s1234567z5m', 'big', false)).toBeNull()
    expect(judge('19m19p19s1234567z5z', 'red')?.points).toBe(13)
    expect(judge('19m19p19s1234567z9p', 'big', false)?.points).toBe(13)
  })
  it('大众和红中变鸡胡限自摸，大牌自摸也不接受鸡胡', () => {
    const spec = '123m456p789s11122z'
    for (const mode of ['classic', 'red', 'big'] as const) {
      expect(judge(spec, mode, false)).toBeNull()
      expect(judge(spec, mode)?.points).toBe(mode === 'big' ? undefined : 1)
      expect(judge('1122m3344p5566s11z', mode, false)?.points).toBe(4)
    }
  })
  it('红中只在该模式中百搭，选最高分，可补顺子、七对或十三幺', () => {
    const spec = '123m45p789s111225z'
    expect(judge(spec)).toBeNull()
    expect(judge(spec, 'red')?.points).toBe(1)
    expect(judge(spec, 'red', false)).toBeNull()
    expect(judge('1122m3344p5566s15z', 'red')?.points).toBe(4)
    expect(judge('19m19p19s12345557z', 'red')?.points).toBe(13)
    expect(judge('1112345678999m5z', 'red')?.points).toBe(24)
    expect(judge('111222333444m55z', 'red')?.wild).toHaveLength(2)
  })
  it('顺子不得跨门或包含字牌，允许同一张牌的多种吃法', () => {
    expect(sequences([7, 8], 9)).toEqual([])
    expect(sequences([27, 28], 29)).toEqual([])
    expect(sequences([1, 2, 4, 5], 3)).toEqual([1, 2, 3])
    expect(judge('123m456p789s12344z')).toBeNull()
  })
})
