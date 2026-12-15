export interface RoomProgressStats {
  photos: number
  notes: number
  lists: number
  qnaCount: number
  citiesCount: number
  backNotesCount?: number
  voiceNotesCount?: number
  capsuleNotesCount?: number
  mutualQnaCount?: number
}

export type RoomItemZone = 'wall' | 'rug' | 'furniture'

export interface RoomItemPosition {
  x: number
  y: number
}

export interface RoomItemDef {
  id: string
  name: string
  hint: string
  zone: RoomItemZone
  defaultPos: RoomItemPosition
  sizeClass: string
  isUnlocked: (stats: RoomProgressStats) => boolean
  progressLabel?: (stats: RoomProgressStats) => string
}

export interface ResolvedRoomItem extends RoomItemDef {
  unlocked: boolean
  progress?: string
}

export const COUPLE_DEFAULT_POS: RoomItemPosition = { x: 50, y: 78 }

export const ROOM_ITEMS: RoomItemDef[] = [
  {
    id: 'window',
    name: '晴光窗棂',
    hint: '初入拾光即刻点亮',
    zone: 'wall',
    defaultPos: { x: 18, y: 27 },
    sizeClass: 'w-24 h-20 sm:w-28 sm:h-24',
    isUnlocked: () => true,
  },
  {
    id: 'rug',
    name: '奶油编织毯',
    hint: '初入拾光即刻拥有',
    zone: 'rug',
    defaultPos: { x: 50, y: 81 },
    sizeClass: 'w-48 h-12 sm:w-56 sm:h-14',
    isUnlocked: () => true,
  },
  {
    id: 'sofa',
    name: '复古奶油沙发',
    hint: '珍藏 ≥ 1 张照片或写 ≥ 1 封信解锁',
    zone: 'furniture',
    defaultPos: { x: 50, y: 69 },
    sizeClass: 'w-28 h-16 sm:w-32 sm:h-18',
    isUnlocked: (s) => s.photos >= 1 || s.notes >= 1,
    progressLabel: (s) => `${Math.min(1, s.photos + s.notes)}/1`,
  },
  {
    id: 'lamp',
    name: '暖光落地灯',
    hint: '珍藏 ≥ 1 张照片解锁',
    zone: 'furniture',
    defaultPos: { x: 11, y: 64 },
    sizeClass: 'w-11 h-22 sm:w-12 sm:h-24',
    isUnlocked: (s) => s.photos >= 1,
    progressLabel: (s) => `${Math.min(1, s.photos)}/1`,
  },
  {
    id: 'bookshelf',
    name: '手写信书架',
    hint: '写下 ≥ 1 封留言解锁',
    zone: 'furniture',
    defaultPos: { x: 88, y: 61 },
    sizeClass: 'w-16 h-22 sm:w-18 sm:h-24',
    isUnlocked: (s) => s.notes >= 1,
    progressLabel: (s) => `${Math.min(1, s.notes)}/1`,
  },
  {
    id: 'cat',
    name: '打盹小橘猫',
    hint: '建立 ≥ 1 份心愿清单解锁',
    zone: 'furniture',
    defaultPos: { x: 74, y: 84 },
    sizeClass: 'w-11 h-9 sm:w-12 sm:h-10',
    isUnlocked: (s) => s.lists >= 1,
    progressLabel: (s) => `${Math.min(1, s.lists)}/1`,
  },
  {
    id: 'qna-jar',
    name: '星光问答瓶',
    hint: '写下 ≥ 1 道每日一问解锁',
    zone: 'furniture',
    defaultPos: { x: 35, y: 74 },
    sizeClass: 'w-8 h-9 sm:w-9 sm:h-10',
    isUnlocked: (s) => s.qnaCount >= 1,
    progressLabel: (s) => `${Math.min(1, s.qnaCount)}/1`,
  },
  {
    id: 'plant',
    name: '龟背竹盆栽',
    hint: '珍藏 ≥ 3 张照片解锁',
    zone: 'furniture',
    defaultPos: { x: 22, y: 68 },
    sizeClass: 'w-12 h-16 sm:w-14 sm:h-18',
    isUnlocked: (s) => s.photos >= 3,
    progressLabel: (s) => `${Math.min(3, s.photos)}/3`,
  },
  {
    id: 'tea-table',
    name: '下午茶圆桌',
    hint: '写下 ≥ 2 封留言解锁',
    zone: 'furniture',
    defaultPos: { x: 36, y: 81 },
    sizeClass: 'w-14 h-12 sm:w-16 sm:h-13',
    isUnlocked: (s) => s.notes >= 2,
    progressLabel: (s) => `${Math.min(2, s.notes)}/2`,
  },
  {
    id: 'gramophone',
    name: '复古留声机',
    hint: '珍藏 ≥ 5 张照片解锁',
    zone: 'furniture',
    defaultPos: { x: 26, y: 77 },
    sizeClass: 'w-14 h-16 sm:w-16 sm:h-18',
    isUnlocked: (s) => s.photos >= 5,
    progressLabel: (s) => `${Math.min(5, s.photos)}/5`,
  },
  {
    id: 'fairy-lights',
    name: '暖星串灯',
    hint: '双人揭晓 ≥ 1 道问答或照片 ≥ 6 张解锁',
    zone: 'wall',
    defaultPos: { x: 50, y: 12 },
    sizeClass: 'w-44 h-10 sm:w-52 sm:h-12',
    isUnlocked: (s) => (s.mutualQnaCount ?? 0) >= 1 || s.photos >= 6,
    progressLabel: (s) => ((s.mutualQnaCount ?? 0) >= 1 ? '1/1' : `${Math.min(6, s.photos)}/6`),
  },
  {
    id: 'gallery-wall',
    name: '迷你照片墙',
    hint: '珍藏 ≥ 10 张照片解锁',
    zone: 'wall',
    defaultPos: { x: 47, y: 29 },
    sizeClass: 'w-22 h-14 sm:w-24 sm:h-16',
    isUnlocked: (s) => s.photos >= 10,
    progressLabel: (s) => `${Math.min(10, s.photos)}/10`,
  },
  {
    id: 'vinyl-tape',
    name: '复古录音机',
    hint: '附带 ≥ 1 段语音信或写 ≥ 4 封信解锁',
    zone: 'furniture',
    defaultPos: { x: 64, y: 79 },
    sizeClass: 'w-12 h-11 sm:w-13 sm:h-12',
    isUnlocked: (s) => (s.voiceNotesCount ?? 0) >= 1 || s.notes >= 4,
    progressLabel: (s) => ((s.voiceNotesCount ?? 0) >= 1 ? '1/1' : `${Math.min(4, s.notes)}/4`),
  },
  {
    id: 'clock',
    name: '复古挂钟',
    hint: '写 ≥ 1 条照片背面批注或照片 ≥ 12 张解锁',
    zone: 'wall',
    defaultPos: { x: 67, y: 26 },
    sizeClass: 'w-11 h-14 sm:w-12 sm:h-16',
    isUnlocked: (s) => (s.backNotesCount ?? 0) >= 1 || s.photos >= 12,
    progressLabel: (s) => ((s.backNotesCount ?? 0) >= 1 ? '1/1' : `${Math.min(12, s.photos)}/12`),
  },
  {
    id: 'globe',
    name: '旅行地球仪',
    hint: '点亮 ≥ 1 座城市或照片 ≥ 15 张解锁',
    zone: 'furniture',
    defaultPos: { x: 75, y: 71 },
    sizeClass: 'w-12 h-14 sm:w-13 sm:h-15',
    isUnlocked: (s) => s.citiesCount >= 1 || s.photos >= 15,
    progressLabel: (s) => (s.citiesCount >= 1 ? `${s.citiesCount}/1 城` : `${Math.min(15, s.photos)}/15`),
  },
  {
    id: 'projector',
    name: '深夜投影仪',
    hint: '写下 ≥ 3 封信或建立 ≥ 2 份清单解锁',
    zone: 'wall',
    defaultPos: { x: 81, y: 31 },
    sizeClass: 'w-14 h-12 sm:w-16 sm:h-13',
    isUnlocked: (s) => s.notes >= 3 || s.lists >= 2,
    progressLabel: (s) => `${Math.max(Math.min(3, s.notes), Math.min(2, s.lists))}`,
  },
  {
    id: 'fireplace',
    name: '暖冬壁炉',
    hint: '封存 ≥ 1 封定时信或写 ≥ 5 封信解锁',
    zone: 'furniture',
    defaultPos: { x: 74, y: 63 },
    sizeClass: 'w-20 h-20 sm:w-22 sm:h-22',
    isUnlocked: (s) => (s.capsuleNotesCount ?? 0) >= 1 || s.notes >= 5,
    progressLabel: (s) => ((s.capsuleNotesCount ?? 0) >= 1 ? '1/1' : `${Math.min(5, s.notes)}/5`),
  },
  {
    id: 'telescope',
    name: '观星望远镜',
    hint: '点亮 ≥ 3 座城市或双人问答 ≥ 3 题或照片 ≥ 25 张',
    zone: 'furniture',
    defaultPos: { x: 16, y: 79 },
    sizeClass: 'w-14 h-16 sm:w-16 sm:h-18',
    isUnlocked: (s) => s.citiesCount >= 3 || (s.mutualQnaCount ?? 0) >= 3 || s.photos >= 25,
    progressLabel: (s) => `${Math.min(3, s.citiesCount)}/3 城`,
  },
]

export function computeUnlockedRoomItems(stats: RoomProgressStats): ResolvedRoomItem[] {
  return ROOM_ITEMS.map((item) => ({
    ...item,
    unlocked: item.isUnlocked(stats),
    progress: item.progressLabel?.(stats),
  }))
}
