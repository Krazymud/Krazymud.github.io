// @vitest-environment node
import { describe, expect, it } from 'vitest'
// @ts-expect-error ESM script without .d.ts
import { parseByteRange, serveAudio, serveDemo } from './mahjong-local.mjs'

describe('mahjong-local 同源音频 Range 服务', () => {
  it('正确解析字节范围并返回 200、206（起止/开区间/后缀）、HEAD 与 416', () => {
    const payload = Buffer.from('0123456789abcdefghij') // 20 bytes
    expect(parseByteRange('bytes=0-1', 20)).toEqual({ start: 0, end: 1 })
    expect(parseByteRange('bytes=10-', 20)).toEqual({ start: 10, end: 19 })
    expect(parseByteRange('bytes=-5', 20)).toEqual({ start: 15, end: 19 })
    expect(parseByteRange('bytes=25-30', 20)).toBeNull()
    expect(parseByteRange('bytes=10-5', 20)).toBeNull()

    function callServe(method: string, range?: string) {
      let status = 0
      let headers: Record<string, string | number> = {}
      let body: Buffer | undefined
      const res = {
        writeHead(code: number, h: Record<string, string | number>) {
          status = code
          headers = h
        },
        end(chunk?: Buffer) {
          body = chunk
        },
      }
      serveAudio({ method, headers: range ? { range } : {} }, res, payload)
      return { status, headers, body }
    }

    const full = callServe('GET')
    expect(full.status).toBe(200)
    expect(full.headers['Accept-Ranges']).toBe('bytes')
    expect(full.body?.toString()).toBe('0123456789abcdefghij')

    const partial = callServe('GET', 'bytes=4-9')
    expect(partial.status).toBe(206)
    expect(partial.headers['Content-Range']).toBe('bytes 4-9/20')
    expect(partial.headers['Content-Length']).toBe(6)
    expect(partial.body?.toString()).toBe('456789')

    const head = callServe('HEAD', 'bytes=0-3')
    expect(head.status).toBe(206)
    expect(head.headers['Content-Length']).toBe(4)
    expect(head.body).toBeUndefined()

    const bad = callServe('GET', 'bytes=99-120')
    expect(bad.status).toBe(416)
    expect(bad.headers['Content-Range']).toBe('bytes */20')
  })

  it('serveDemo 在双窗口同源下按 Range 提供音频并正常关闭', async () => {
    const clip = Buffer.from('ID3-test-audio-bytes-0123456789')
    const demo = await serveDemo('<!doctype html><script></script>', new Map([['/assets/test.mp3', clip]]), {
      standalone: false,
    })
    try {
      expect(demo.origins).toHaveLength(2)
      for (const origin of demo.origins) {
        const res = await fetch(`${origin}/assets/test.mp3`, { headers: { Range: 'bytes=0-7' } })
        expect(res.status).toBe(206)
        expect(res.headers.get('accept-ranges')).toBe('bytes')
        expect(res.headers.get('content-range')).toBe(`bytes 0-7/${clip.length}`)
        expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('ID3-test')

        const missing = await fetch(`${origin}/assets/nope.mp3`)
        expect(missing.status).toBe(404)
      }
    } finally {
      await demo.shutdown()
    }
  })
})
