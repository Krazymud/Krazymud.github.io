import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

function compactFromSource(): (w: number, h: number) => boolean {
  const src = readFileSync(join(process.cwd(), 'public/reel-shell/roll-link.js'), 'utf8')
  const m = src.match(/compact\(w,h\)\{return ([^}]+)\}/)
  if (!m) throw new Error('ROLL.compact missing')
  return new Function('w', 'h', 'return (' + m[1] + ')') as (w: number, h: number) => boolean
}

describe('ROLL.compact', () => {
  const compact = compactFromSource()
  it('is true for phones and a tall iPad', () => {
    expect(compact(390, 844)).toBe(true)
    expect(compact(390, 664)).toBe(true)
    expect(compact(844, 390)).toBe(true)
    expect(compact(820, 1180)).toBe(true)
  })
  it('is false for a desktop and a landscape iPad', () => {
    expect(compact(1440, 900)).toBe(false)
    expect(compact(1180, 820)).toBe(false)
  })
})

const PAGES = ['opening.html', 'frame-c.html', 'frame-e.html', 'frame-lists.html', 'wall.html']

it('gives the opening a readable portrait title and cue', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  expect(css).toContain('#stage.portrait .title h1{font-size:clamp(40px,12vw,64px)}')
  expect(css).toContain('#stage.portrait .mark span{font-size:30px}')
  expect(css).toContain('#stage.portrait .mark{min-width:44px;min-height:44px}')
})

it('places the radio under the bulb with a 22px song and drops deleted-scene rules', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  expect(css).toContain('#stage.portrait .now .song{font-size:22px}')
  expect(css).toContain('#stage.portrait .cord{min-width:44px;min-height:44px}')
  expect(css).toContain('#stage.portrait .radio{left:8%;top:36%;width:74%;height:auto;aspect-ratio:428/296}')
  expect(css).toContain('#stage.portrait .below>.scrolly')
  expect(css).toContain('#stage.portrait .pull')
  expect(css).toContain('#stage.portrait .dj')
  expect(css).toContain('#stage.portrait .plist')
  expect(css).toContain('#stage.portrait .shelf')
  expect(css).not.toContain('.credits')
  expect(css).not.toContain('.thend')
  expect(css).not.toContain('#desk')
  const radio = readFileSync(join(process.cwd(), 'public/reel-shell/frame-c.html'), 'utf8')
  expect(radio).toContain('ROLL.prep()')
  expect(radio).toContain('touch-action:none')
  expect(radio).toContain('touchmove')
  expect(radio).toContain('Math.abs(dy)')
  expect(radio).toContain('swipe down')
})

it('keeps the letter body at 17px in portrait and 44px tall buttons', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  const js = readFileSync(join(process.cwd(), 'public/reel-shell/paper-edit.js'), 'utf8')
  expect(css).toContain('#stage.portrait .letter pre{font-size:17px}')
  expect(js).toContain("minHeight = mode ? '44px'")
  expect(js).toContain("reel-fit")
  expect(js).toContain("liveBodySize = '17px'")
  expect(js).toContain('16 / cover')
  expect(js).toContain("b.style.fontSize = mode ? '15px' : btnFont.get(b)")
  expect(js).toContain('fitBar({ detail: { cover: mountCover } })')
})

it('stops the portrait letter above the measured edit bar', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  const js = readFileSync(join(process.cwd(), 'public/reel-shell/paper-edit.js'), 'utf8')
  expect(css).toContain('#stage.portrait .letter{left:16px;top:48px;width:calc(100% - 32px);height:calc(100% - 56px - var(--pe-bar,92px));transform:none}')
  expect(css).toContain('#stage.portrait .opened .letter{animation-name:pletter}')
  expect(css).not.toContain('height:calc(100% - 148px)')
  expect(js).toContain("root.style.setProperty('--pe-bar'")
  expect(js).toContain("addEventListener('reel-fit', pinBar)")
})

it('covers the phone-wide screen with the gate even while it jitters', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  expect(css).toContain('#stage.phonewide .proj{left:50%;top:50%;width:1040px;height:694px;translate:-50% -50%;scale:var(--cover)}')
  expect(css).not.toContain('scale(var(--cover))')
  expect(css).toMatch(/#stage\.portrait \.frame\{-webkit-mask:url\("[^"]*preserveAspectRatio='none'/)
})

it('keeps the envelope at desk size and scales the tear with it', () => {
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  expect(css).toContain('#stage.portrait .env{left:calc(16px + 22px * var(--env,1));top:auto;bottom:30%;transform-origin:0 100%;scale:var(--env,1)}')
  expect(css).toContain('#stage.portrait .frame>.strip{left:auto;right:3%;width:78px}')
  expect(css).not.toContain('#stage.portrait .strip{')
  expect(css).not.toMatch(/\.env\{[^}]*height:auto/)
  for (const page of ['frame-e.html']) {
    const html = readFileSync(join(process.cwd(), 'public/reel-shell', page), 'utf8')
    expect(html, page).toContain("es=box.mode==='portrait'?Math.min(1,(f.clientWidth-32)/470):1")
    expect(html, page).toContain('const tearX=e=>local(e)[0]/es')
    expect(html, page).toContain('startX=tearX(e)-p')
    expect(html, page).toContain('tearX(e)-startX')
  }
  const lists = readFileSync(join(process.cwd(), 'public/reel-shell/frame-lists.html'), 'utf8')
  expect(lists).toContain('class="letter ledger"')
  expect(lists).toContain("PAPER.mount({ kind: 'list', root: fr })")
  expect(lists).not.toContain('tearX')
})

it('warms the scene version of roll-link', () => {
  const html = readFileSync(join(process.cwd(), 'public/reel-shell/index.html'), 'utf8')
  expect(html).toContain('"roll-link.js":"portrait1"')
})

it('points every kept scene at fitStage and the portrait sheet', () => {
  for (const page of PAGES) {
    const html = readFileSync(join(process.cwd(), 'public/reel-shell', page), 'utf8')
    expect(html, page).toContain('portrait.css?v=portrait3')
    expect(html, page).toContain('ROLL.fitStage(')
    expect(html, page).not.toContain('innerWidth/1600')
  }
})

it('styles the photo wall bar, peek card, and upload modal for phones', () => {
  const html = readFileSync(join(process.cwd(), 'public/reel-shell/wall.html'), 'utf8')
  const css = readFileSync(join(process.cwd(), 'public/reel-shell/portrait.css'), 'utf8')
  expect(html).toContain('class="wall-bar"')
  expect(css).toContain('#stage.portrait .wall-bar')
  expect(css).toContain('#stage.portrait .peek .big')
  expect(css).toContain('#stage.portrait .up-box')
})



