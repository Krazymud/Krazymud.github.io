export interface FestivalEvent {
  id: string
  label: string
  greeting: string
}

const FESTIVALS: Record<string, FestivalEvent> = {
  '01-01': {
    id: 'new-year',
    label: '元旦烟火',
    greeting: '新年快乐！新的一年也要继续一起拾光 ✦',
  },
  '02-14': {
    id: 'valentine',
    label: '情人节',
    greeting: '情人节快乐，送你满屏的小心心 ♥',
  },
  '05-20': {
    id: '520',
    label: '520 告白日',
    greeting: '520 快乐，今天比昨天更喜欢你一点 ♥',
  },
  '05-21': {
    id: '521',
    label: '521 告白日',
    greeting: '521 快乐，每一天都有你的回音 ✦',
  },
  '12-24': {
    id: 'christmas-eve',
    label: '平安夜',
    greeting: '平安夜快乐，愿今晚的风也带着暖意 ✦',
  },
  '12-25': {
    id: 'christmas',
    label: '圣诞夜',
    greeting: '圣诞快乐！一起把小提灯点亮吧 ✦',
  },
  '12-31': {
    id: 'nye',
    label: '跨年夜',
    greeting: '今年最后一天也要好好拥抱，跨年烟火预备 ✦',
  },
}

export function detectFestival(todayIso: string): FestivalEvent | null {
  const m = todayIso.trim().match(/^\d{4}-(\d{2}-\d{2})$/)
  if (!m) return null
  return FESTIVALS[m[1]] ?? null
}
