import type { DailyPair } from '../../vault/types'
import { wrapPostcardLines } from './postcard'

const prompts = [
  '拍下今天第一抹蓝', '一件长得像脸的东西', '把影子当作主角', '今天最香的一口',
  '窗外的平行世界', '手边最圆的东西', '给今天找个笑脸', '走过的一小段路',
  '假装自己只有十厘米高', '今天的光落在哪里', '想分你一半的东西', '镜子以外的倒影',
  '拍一张有声音的照片', '寻找藏在角落的绿', '此刻抬头看到的画面', '今天最柔软的地方',
  '假装在拍电影海报', '给你留一个空座', '发现一对好朋友', '今天的天空像什么',
  '一件用了很久的小物', '今天最喜欢的颜色', '寻找一颗藏起来的心', '拍下风来过的证据',
  '如果今天是一张唱片', '今天的桌面小宇宙', '一扇想和你推开的门', '记录一场小小的偶遇',
  '会让你想起我的东西', '今天最安静的角落', '拍下此刻的温度',
]

export function pairTheme(date: string) {
  const day = Date.parse(date + 'T00:00:00Z') / 86400000
  return prompts[((day % prompts.length) + prompts.length) % prompts.length]
}

export function pairTime(time: number) {
  return new Date(time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export async function exportPair(pair: DailyPair, urls: string[]) {
  if (!pair.girl || !pair.boy || urls.length !== 2) throw new Error('缺少照片')
  const images = await Promise.all(urls.map(async url => {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  }))
  const canvas = document.createElement('canvas')
  canvas.width = 1440
  canvas.height = 1220
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法合成图片')
  ctx.fillStyle = '#fcf6e9'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = '#ba9773'
  ctx.lineWidth = 2
  ctx.strokeRect(26, 26, 1388, 1168)
  ctx.fillStyle = '#55372c'
  ctx.font = 'bold 48px serif'
  ctx.fillText(pair.theme, 72, 123, 835)
  ctx.fillStyle = '#aa5340'
  ctx.font = '32px serif'
  ctx.textAlign = 'right'
  ctx.fillText('拾光  ♡  ' + pair.date, 1368, 120)
  ctx.textAlign = 'left'
  const halves = [pair.girl, pair.boy]
  images.forEach((image, index) => {
    const half = halves[index]
    const x = 72 + index * 664
    const size = Math.min(image.naturalWidth, image.naturalHeight)
    ctx.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, x, 184, 632, 632)
    ctx.fillStyle = '#906042'
    ctx.font = '28px sans-serif'
    ctx.fillText([index ? '男生' : '女生', pairTime(half.updatedAt), half.location].filter(Boolean).join('  ·  '), x, 883, 632)
    ctx.fillStyle = '#432f24'
    ctx.font = '34px serif'
    wrapPostcardLines(half.caption ?? '', 34, 5).forEach((line, i) => ctx.fillText(line, x, 948 + i * 48, 632))
  })
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94))
  if (!blob) throw new Error('无法生成图片')
  const link = document.createElement('a')
  link.download = '拾光-双人明信片-' + pair.date + '.jpg'
  link.href = URL.createObjectURL(blob)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
