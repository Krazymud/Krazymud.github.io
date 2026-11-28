import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fxSource = readFileSync(join(process.cwd(), 'public/reel-shell/darkroom-fx.js'), 'utf8')
const SCENES = ['opening.html', 'frame-c.html', 'frame-e.html', 'frame-lists.html', 'wall.html']

type DarkroomFxApi = {
  BAYER4: number[]
  mountGrain: (el: Element, opts?: Record<string, unknown>) => { destroy: () => void }
  autoGrain: () => Array<{ destroy: () => void }>
  particleReveal: (el: Element, src: string, opts?: Record<string, unknown>) => { cancel: () => void }
}

function bootFx(opts?: { reducedMotion?: boolean; coarse?: boolean }) {
  document.body.innerHTML = '<div class="grain"></div><div id="box"></div>'
  const w = window as unknown as Window & { DARKROOM_FX?: DarkroomFxApi }
  delete w.DARKROOM_FX

  const rafCallbacks: FrameRequestCallback[] = []
  let nextRaf = 1
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    rafCallbacks.push(cb)
    return nextRaf++
  })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches:
        (query.includes('prefers-reduced-motion') && !!opts?.reducedMotion) ||
        (query.includes('pointer: coarse') && !!opts?.coarse),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  })

  new Function(fxSource)()
  return {
    fx: w.DARKROOM_FX!,
    rafCallbacks,
  }
}

describe('darkroom-fx module & wiring', () => {
  afterEach(() => {
    document.querySelectorAll<HTMLElement & { __drGrainDestroy?: () => void }>('.grain').forEach((el) => {
      el.__drGrainDestroy?.()
    })
    document.body.innerHTML = ''
    delete (window as unknown as { DARKROOM_FX?: DarkroomFxApi }).DARKROOM_FX
    vi.restoreAllMocks()
  })

  it('ships Bayer 4x4 dither grain and WebGL particle reveal with mobile & motion guards', () => {
    expect(fxSource).toContain('BAYER4')
    expect(fxSource).toContain('WEBGL_lose_context')
    expect(fxSource).toContain('prefers-reduced-motion')
    expect(fxSource).toContain('mountGrain')
    expect(fxSource).toContain('particleReveal')
  })

  it('mounts animated Bayer dither grain and cleans up cleanly on destroy', () => {
    const { fx, rafCallbacks } = bootFx()
    const grainEl = document.querySelector('.grain')!

    const canvas = grainEl.querySelector<HTMLCanvasElement>('canvas.dr-dither-grain')
    expect(canvas).not.toBeNull()
    expect(grainEl.classList.contains('dr-grain-live')).toBe(true)
    expect(rafCallbacks.length).toBeGreaterThanOrEqual(1)

    const ctx = canvas!.getContext('2d')!
    const pixels = ctx.getImageData(0, 0, canvas!.width, canvas!.height).data
    let nonZeroAlpha = 0
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 0) nonZeroAlpha++
    }
    expect(nonZeroAlpha).toBeGreaterThan(50)

    const handle = fx.mountGrain(grainEl)
    handle.destroy()
    expect(grainEl.querySelector('canvas.dr-dither-grain')).toBeNull()
    expect(grainEl.classList.contains('dr-grain-live')).toBe(false)
  })

  it('draws a single static grain frame without RAF when prefers-reduced-motion is enabled', () => {
    const { rafCallbacks } = bootFx({ reducedMotion: true })
    const canvas = document.querySelector<HTMLCanvasElement>('.grain canvas.dr-dither-grain')
    expect(canvas).not.toBeNull()
    expect(rafCallbacks.length).toBe(0)
  })

  it('mounts and cancels particleReveal canvas cleanly, and skips on reduced motion', () => {
    const { fx } = bootFx()
    const box = document.getElementById('box')!
    const handle = fx.particleReveal(box, 'img/p129.jpg', { duration: 600 })
    expect(box.querySelector('canvas.dr-reveal-canvas')).not.toBeNull()
    handle.cancel()
    expect(box.querySelector('canvas.dr-reveal-canvas')).toBeNull()

    const reduced = bootFx({ reducedMotion: true })
    const rBox = document.getElementById('box')!
    let done = false
    reduced.fx.particleReveal(rBox, 'img/p129.jpg', {
      onDone: () => {
        done = true
      },
    })
    expect(done).toBe(true)
    expect(rBox.querySelector('canvas.dr-reveal-canvas')).toBeNull()
  })

  it('wires darkroom-fx.js and updated tokens.css across all 5 scenes and Photo Wall', () => {
    for (const page of SCENES) {
      const html = readFileSync(join(process.cwd(), 'public/reel-shell', page), 'utf8')
      expect(html, page).toContain('tokens.css?v=design2')
      expect(html, page).toContain('darkroom-fx.js?v=fx1')
    }
    const wall = readFileSync(join(process.cwd(), 'public/reel-shell/wall.html'), 'utf8')
    expect(wall).toContain('DARKROOM_FX.particleReveal(b,p.fr.photo')
    expect(wall).toContain('DARKROOM_FX.particleReveal(upPrevBox,prevUrl')

    const tokens = readFileSync(join(process.cwd(), 'public/reel-shell/tokens.css'), 'utf8')
    expect(tokens).toContain('.grain.dr-grain-live')
    expect(tokens).toContain('.dr-dither-grain')
    expect(tokens).toContain('.dr-reveal-canvas')
  })
})
