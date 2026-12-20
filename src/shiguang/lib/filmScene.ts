import type { StoryPage } from './memories'
import type { StoryMedia } from './storyRenderer'
import { paintJourney } from './nightTrain'

type Draw = CanvasRenderingContext2D
const font = '"LXGW WenKai", "Kaiti SC", "KaiTi", "Songti SC", serif'
const smooth = (t: number) => { const u = Math.min(1,Math.max(0,t)); return u*u*(3-2*u) }

function lines(c: Draw, text: string, width: number, size: number, max: number) {
  c.font = size + 'px ' + font
  const result: string[] = []
  let row = ''
  for (const ch of text.trim()) {
    if (ch === '\n' || c.measureText(row + ch).width > width) {
      result.push(row)
      if (result.length === max) {
        result[max-1] = Array.from(row).slice(0,-1).join('') + '…'
        return result
      }
      row = ''
    }
    if (ch !== '\n') row += ch
  }
  if (row) result.push(row)
  return result
}

function type(c: Draw, text: string, x: number, y: number, w: number, size: number, max: number, color: string, reveal = 1) {
  const rows = lines(c, text, w, size, max)
  const glyphs = rows.map(row => Array.from(row))
  let left = Math.ceil(glyphs.reduce((s,r) => s+r.length,0)*reveal)
  c.fillStyle = color
  for (const row of glyphs) {
    const full = c.measureText(row.join('')).width
    const start = c.textAlign === 'center' ? x-full/2 : x
    c.save()
    c.textAlign = 'left'
    c.fillText(row.slice(0,Math.max(0,left)).join(''),start,y,w)
    c.restore()
    left -= row.length
    y += size*1.38
  }
  return y
}

function postcard(c: Draw, photo: HTMLImageElement, x: number, y: number, width: number, height: number, angle: number) {
  const scale = Math.min(width/photo.naturalWidth, height/photo.naturalHeight)
  const w = Math.round(photo.naturalWidth*scale), h = Math.round(photo.naturalHeight*scale)
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.shadowColor = '#0b101f80'
  c.shadowBlur = 26
  c.shadowOffsetY = 15
  c.fillStyle = '#fff5df'
  c.fillRect(-w/2-11,-h/2-11,w+22,h+29)
  c.shadowColor='transparent'
  c.drawImage(photo,-w/2,-h/2,w,h)
  c.rotate(-.028)
  c.fillStyle='#e2bd85c9'
  const tape = Math.min(106,w*.54)
  c.fillRect(-tape/2,-h/2-21,tape,27)
  c.restore()
}

// Every frame is a pure function of the same playhead for seek, replay and export.
export function paintFilm(c: Draw, page: StoryPage, media: StoryMedia, time: number, t: number, progress: number, reduced: boolean) {
  const w = c.canvas.width, h = c.canvas.height, tall = h>w
  const first = page.kind==='封面', last = page.kind==='封底'
  const elapsed = reduced ? 2 : time
  const enter = reduced ? 1 : smooth(t/.19)
  const exit = reduced || last ? 0 : smooth((t-.85)/.15)
  c.save()
  paintJourney(c,w,h,elapsed,progress)
  c.globalAlpha = (first ? 1 : .08+.92*enter)*(1-exit)
  c.translate(0,(1-enter)*21-exit*17)
  const pics = page.pictures.map(p => media.images.get(p.thumb)).filter((p): p is HTMLImageElement => !!p)
  const detail = page.noteBlob ? media.letters.get(page.noteBlob) ?? '信件暂时未能打开' : page.text
  const light = '#ffdfab'
  c.shadowColor='#131b3c88'
  c.shadowBlur=12
  c.shadowOffsetY=3
  if (first || last) {
    c.textAlign='center'
    const x = w*.5, y = h*(tall ? .32 : .25)
    type(c, first ? '拾 光    /    夜 行 列 车' : '拾 光    /    终 点 站', x, y-30, w*.86, tall?28:26,1,light)
    const titleY = y+(tall?72:68)
    const end = type(c,page.title,x,titleY,w*.9,tall?74:82,1,'#fff9e9')
    type(c,detail,x,end-18,w*.82,tall?34:33,3,'#fff1db',first||reduced?1:smooth(t/.48))
    c.shadowColor='transparent'
    if (first) {
      for(let i=-3;i<=3;i++) {
        c.fillStyle=i===0?'#ffdd9a':'#ffedbf9e'
        c.beginPath()
        c.arc(x+i*23,y-85+Math.sin(elapsed*2+i)*3,i===0?5:2.5,0,2*Math.PI)
        c.fill()
      }
    }
  } else if (pics.length) {
    const dual = pics.length>1
    const pw = tall ? (dual?293:575) : (dual?278:549)
    const ph = tall ? (dual?354:404) : 364
    const centerX = tall ? w*.5 : w*.27
    const centerY = tall ? h*.284 : h*.344
    pics.forEach((photo,i) => {
      const sign = dual ? (i?1:-1) : -1
      const rise = reduced ? 0 : Math.sin(time*1.55+i)*5
      const turn = sign*(.045+(1-enter)*.22+exit*.1) + (reduced?0:.012*Math.sin(time*1.1))
      const x = centerX + (dual ? sign*(pw/2+5):0) + sign*((1-enter)*w*.42+exit*w*.42)
      postcard(c,photo,x,centerY+rise+(dual?sign*15:0),pw,ph,turn)
    })
    c.textAlign = tall ? 'center':'left'
    const x=tall?w*.5:w*.542, y=tall?h*.535:h*.255
    const width=tall?w*.87:w*.418
    type(c,page.date.replaceAll('-',' . ')+'     /     '+page.kind,x,y,width,tall?27:25,1,light)
    const bottom = type(c,page.title,x,y+(tall?58:66),width,tall?42:48,tall?1:2,'#fff8e4')
    type(c,detail,x,bottom+1,width,tall?29:30,2,'#ffebcf')
  } else {
    // A folded sheet swings free of the envelope. The line lengths stay fixed while the ink appears.
    const width=tall?596:818, height=tall?526:370
    c.translate(w/2,h*(tall?.395:.35)+(1-enter)*h*.42)
    c.rotate((reduced?0:Math.sin(time*1.45)*.011)+(1-enter)*.14)
    c.fillStyle='#b7654e'
    c.fillRect(-width/2-10,-height/2+35,width+20,height-18)
    c.fillStyle='#fff2d8'
    c.fillRect(-width/2,-height/2,width,height)
    c.shadowColor='transparent'
    c.textAlign='left'
    const left=-width/2+36, top=-height/2, max=width-72
    type(c,page.kind+'   /   '+page.date.replaceAll('-','.'),left,top+53,max,25,1,'#985044')
    c.fillStyle='#ce947b'
    c.fillRect(left,top+72,max,1.5)
    const bottom=type(c,page.title,left,top+132,max,tall?42:43,2,'#39283b')
    const split=page.kind==='问答'?detail.indexOf('\n他 · '):-1
    const words=split>=0?[detail.slice(0,split),detail.slice(split+1)]:[detail]
    let y=bottom+7
    words.forEach((text,i)=>{
      const display=reduced?1:smooth((t-.1-i*.17)/.45)
      const n=words.length>1 ? (tall?2:1) : (tall?5:3)
      y=type(c,text,left,y,max,tall?31:29,n,i?'#246353':'#88473e',display)+10
    })
    c.fillStyle='#ba604e'
    c.beginPath()
    c.arc(width/2-58,top+37,24,0,Math.PI*2)
    c.fill()
    c.fillStyle='#fff0ca'
    c.font='25px serif'
    c.fillText('♥',width/2-69,top+46)
  }
  c.restore()
}
