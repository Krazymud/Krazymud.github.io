import { roomLink } from '../shared/mahjong-links.ts'
import { assertIsolatedSite, tableLanding } from './mahjong-entry.ts'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  cacheControl,
  contentType,
  isHtmlEntry,
  isOptionalUpload,
  purgeUrlList,
  putWithRetries,
  remoteMatchesLocal,
  sitePrefix,
  syncCosSite,
  uploadOrder,
} from './sync-cos-site.ts'

describe('safe publication', () => {
  it('uses the new origin for invitations without dropping leading zeros', () => {
    expect(roomLink('001234')).toBe('https://mj.erinamae.site/?room=001234')
    expect(roomLink('123456&extra=invalid')).toBe('https://mj.erinamae.site/')
    expect(roomLink('123456', 'http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787/mahjong?room=123456')
  })
  it('keeps the static site out of the authoritative vault even with empty workflow variables', () => {
    expect(sitePrefix('')).toBe('site')
    expect(sitePrefix('static/site/')).toBe('static/site')
    for (const prefix of ['vault', 'vault/site', '/', 'site/../vault']) {
      expect(() => sitePrefix(prefix)).toThrow('Unsafe COS_SITE_PREFIX')
    }
  })

  it('refuses game assets or a replacement game bundle inside the private site', () => {
    expect(() => assertIsolatedSite(['mahjong/assets/app.js'], null)).toThrow()
    expect(() => assertIsolatedSite(['mahjong/index.html'], '<script src="other.js"></script>')).toThrow()
  })

  it('publishes exactly the fixed redirect at all three legacy paths', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'test-table-entry-'))
    const writes: string[] = []
    try {
      for (const name of ['COS_BUCKET', 'COS_REGION', 'COS_SECRET_ID', 'COS_SECRET_KEY']) vi.stubEnv(name, 'test')
      vi.stubEnv('COS_SITE_PREFIX', 'site')
      vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
        if (options.method === 'HEAD') return new Response(null, { status: 404 })
        const headers = new Headers(options.headers)
        const url = new URL(input).pathname
        writes.push(url)
        if (!url.endsWith('.js')) {
          expect(headers.get('content-type')).toBe('text/html; charset=utf-8')
          expect(headers.get('cache-control')).toBe('no-cache')
          expect(String(options.body)).toBe(tableLanding())
        }
        return new Response(null, { status: 200 })
      })
      await mkdir(path.join(dir, 'mahjong'), { recursive: true })
      await writeFile(path.join(dir, 'mahjong/index.html'), tableLanding())
      await syncCosSite(dir)
      expect(writes).toEqual(['/site/mahjong/index.html', '/site/mahjong', '/site/mahjong/'])
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('leaves existing entry pages in place if an asset cannot be uploaded', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'test-cos-site-'))
    const writes: string[] = []
    try {
      for (const name of ['COS_BUCKET', 'COS_REGION', 'COS_SECRET_ID', 'COS_SECRET_KEY']) vi.stubEnv(name, 'test')
      vi.stubEnv('COS_SITE_PREFIX', '')
      vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
        if (options.method === 'HEAD') return new Response(null, { status: 404 })
        writes.push(new URL(input).pathname)
        return new Response('<Code>AccessDenied</Code>', { status: 403 })
      })
      await mkdir(path.join(dir, 'assets'))
      for (const name of ['index.html', '404.html', 'assets/app.js']) await writeFile(path.join(dir, name), 'test')
      await expect(syncCosSite(dir)).rejects.toThrow('AccessDenied')
      expect(writes).toEqual(['/site/assets/app.js'])
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('refreshes static manifest metadata first and keeps old entry pages on a failed PUT', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'test-site-snapshot-'))
    const attempted: string[] = []
    try {
      for (const name of ['COS_BUCKET', 'COS_REGION', 'COS_SECRET_ID', 'COS_SECRET_KEY']) vi.stubEnv(name, 'test')
      vi.stubEnv('COS_SITE_PREFIX', 'site')
      vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
        attempted.push([options.method, new URL(input).pathname, new Headers(options.headers).get('cache-control')].join(' '))
        return new Response('<Code>AccessDenied</Code>', { status: 403 })
      })
      await mkdir(path.join(dir, 'vault'))
      for (const name of ['index.html', '404.html', 'sw.js', 'vault/vault.json']) await writeFile(path.join(dir, name), 'test')
      await expect(syncCosSite(dir)).rejects.toThrow('AccessDenied')
      expect(attempted).toEqual(['PUT /site/vault/vault.json no-cache'])
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('putWithRetries', () => {
  it('retries UserNetworkTooSlow then succeeds', async () => {
    const put = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () => '<Code>UserNetworkTooSlow</Code>',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => '',
      })

    await putWithRetries(put, 'site/fonts/x.woff2', { retries: 3, delayMs: 0 })
    expect(put).toHaveBeenCalledTimes(2)
  })

  it('throws after exhausting retries', async () => {
    const put = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      text: async () => '<Code>UserNetworkTooSlow</Code>',
    })

    await expect(putWithRetries(put, 'site/fonts/x.woff2', { retries: 2, delayMs: 0 })).rejects.toThrow(
      /UserNetworkTooSlow/,
    )
    expect(put).toHaveBeenCalledTimes(2)
  })

  it('retries thrown fetch failures then succeeds', async () => {
    const put = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => '',
      })

    await putWithRetries(put, 'site/fonts/x.woff2', { retries: 3, delayMs: 0 })
    expect(put).toHaveBeenCalledTimes(2)
  })
})

describe('isOptionalUpload', () => {
  it('distinguishes optional media from required entry files', () => {
    expect(isOptionalUpload('fonts/lxgw-wenkai-regular.woff2')).toBe(true)
    expect(isOptionalUpload('vault/blobs/abc.bin')).toBe(true)
    expect(isOptionalUpload('vault/vault.json')).toBe(false)
    expect(isOptionalUpload('darkroom/music/satie-gymnopedie-1.mp3')).toBe(true)
    expect(isOptionalUpload('assets/index-abc.js')).toBe(false)
    expect(isOptionalUpload('index.html')).toBe(false)
    expect(isOptionalUpload('mahjong/assets/announcer-1234.mp3')).toBe(false)
  })
})

describe('contentType', () => {
  it('maps audio, fonts and the web manifest accurately', () => {
    expect(contentType('darkroom/music/satie.mp3')).toBe('audio/mpeg')
    expect(contentType('audio/clip.wav')).toBe('audio/wav')
    expect(contentType('fonts/a.ttf')).toBe('font/ttf')
    expect(contentType('manifest.webmanifest')).toBe('application/manifest+json; charset=utf-8')
  })
})

describe('uploadOrder', () => {
  it('publishes a fresh unlock snapshot before the service worker or HTML advertises the release', () => {
    const files = uploadOrder(['index.html', 'sw.js', 'vault/vault.json', 'assets/app.js'])
    expect(files).toEqual(['assets/app.js','vault/vault.json','index.html','sw.js'])
    expect(cacheControl('vault/vault.json')).toBe('no-cache')
    expect(cacheControl('vault/blobs/photo.bin')).toBe('public, max-age=86400')
    expect(purgeUrlList('erinamae.site')).toContain('https://erinamae.site/vault/vault.json')
  })

  it('uploads radio music with assets before HTML and vault', () => {
    const ordered = uploadOrder([
      'vault/blobs/a.bin',
      'index.html',
      'darkroom/music/satie-gymnopedie-1.mp3',
      'assets/index-abc.js',
    ])
    expect(ordered.slice(0, 2)).toEqual(['assets/index-abc.js', 'darkroom/music/satie-gymnopedie-1.mp3'])
    expect(ordered[2]).toBe('index.html')
    expect(ordered[3]).toBe('vault/blobs/a.bin')
  })
})

describe('cacheControl / html put policy', () => {
  it('revalidates entry files and keeps hashed assets immutable', () => {
    expect(cacheControl('index.html')).toBe('no-cache')
    expect(cacheControl('manifest.webmanifest')).toBe('no-cache')
    expect(cacheControl('404.html')).toBe('no-cache')
    expect(cacheControl('sw.js')).toBe('no-cache')
    expect(cacheControl('assets/index-abc.js')).toMatch(/immutable/)
  })

  it('forces PUT for every html path', () => {
    expect(isHtmlEntry('index.html')).toBe(true)
    expect(isHtmlEntry('404.html')).toBe(true)
    expect(isHtmlEntry('sw.js')).toBe(false)
  })

  it('limits CDN refresh hints to the current entry points and unlock snapshot', () => {
    expect(purgeUrlList('erinamae.site')).toEqual(
      ['/', '/index.html', '/sw.js', '/vault/vault.json', '/404.html',
        '/mahjong/index.html', '/mahjong', '/mahjong/'].map(path => 'https://erinamae.site' + path),
    )
  })
})

describe('remoteMatchesLocal', () => {
  it('returns false when HEAD fetch throws (do not abort sync)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))
    const matched = await remoteMatchesLocal(
      { secretId: 'AKIDtest', secretKey: 'secret' },
      'bucket',
      'ap-shanghai',
      'site/assets/x.js',
      12,
    )
    expect(matched).toBe(false)
    fetchSpy.mockRestore()
  })

  it('requires MD5 ETag match when localMd5 is given', async () => {
    const md5 = 'd41d8cd98f00b204e9800998ecf8427e'
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { 'content-length': '12', etag: '"00000000000000000000000000000000"' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { 'content-length': '12', etag: `"${md5}"` },
        }),
      )

    const mismatched = await remoteMatchesLocal(
      { secretId: 'AKIDtest', secretKey: 'secret' },
      'bucket',
      'ap-shanghai',
      'site/assets/app.js',
      12,
      md5,
    )
    const matched = await remoteMatchesLocal(
      { secretId: 'AKIDtest', secretKey: 'secret' },
      'bucket',
      'ap-shanghai',
      'site/assets/app.js',
      12,
      md5,
    )
    expect(mismatched).toBe(false)
    expect(matched).toBe(true)
    fetchSpy.mockRestore()
  })
})
