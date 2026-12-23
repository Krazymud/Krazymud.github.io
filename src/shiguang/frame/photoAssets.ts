import { useEffect, useSyncExternalStore } from 'react'
import { photos } from './photoScenes'

type Asset =
  | { status: 'loading' }
  | { status: 'ready'; objectUrl: string; image: HTMLImageElement }
  | { status: 'error'; message: string }

export type SceneAssetsStatus = {
  isPhoto: boolean
  status: 'ready' | 'loading' | 'error'
  error: string
  retry: () => void
}

// Only the gallery's fixed set of public images is retained. The board and its
// loader share decoded blobs so a second SVG request cannot lose the patch.
const assets = new Map<string, Asset>()
const listeners = new Set<() => void>()
let version = 0
function emit() {
  version++
  for (const listener of listeners) listener()
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const snapshot = () => version

function decode(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const failed = () => reject(new Error('图片解码失败'))
    signal.onabort = failed
    image.onerror = failed
    image.onload = () => {
      if (image.decode) void image.decode().then(() => resolve(image), failed)
      else resolve(image)
    }
    image.src = url
  })
}

async function load(url: string, width: number, height: number, reload: boolean) {
  const previous = assets.get(url)
  if (previous?.status === 'ready' || previous?.status === 'loading') return
  const pending: Asset = { status: 'loading' }
  assets.set(url, pending)
  emit()

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 15_000)
  let objectUrl: string | undefined
  let reason = '请检查网络连接'
  try {
    const response = await fetch(url, {
      cache: reload || previous?.status === 'error' ? 'reload' : 'default',
      signal: controller.signal,
    })
    if (!response.ok) {
      reason = 'HTTP ' + response.status
      return
    }
    const blob = await response.blob()
    if (controller.signal.aborted) return
    reason = '图片格式不正确'
    if (!blob.size || (blob.type && !/^(image\/webp|application\/octet-stream)\b/i.test(blob.type))) return
    objectUrl = URL.createObjectURL(blob)
    reason = '图片解码失败'
    const image = await decode(objectUrl, controller.signal)
    if (image.naturalWidth !== width || image.naturalHeight !== height) {
      reason = '图片尺寸不匹配'
      return
    }
    if (assets.get(url) !== pending) return
    assets.set(url, { status: 'ready', image, objectUrl })
    objectUrl = undefined // Ownership transferred to the cache.
  } catch {
    // The step-specific message omits request URLs and internal browser errors.
  } finally {
    window.clearTimeout(timer)
    controller.signal.onabort = null
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    if (assets.get(url) === pending) {
      assets.set(url, { status: 'error', message: controller.signal.aborted ? '加载超时' : reason })
    }
    emit()
  }
}

function loadPair(photo: (typeof photos)[number], reload = false) {
  void load(photo.base, 960, 640, reload)
  void load(photo.atlas, photo.atlasW, photo.atlasH, reload)
}

export function useSceneAssets(sceneIndex: number, active = true): SceneAssetsStatus {
  useSyncExternalStore(subscribe, snapshot, snapshot)
  const photo = photos[sceneIndex - 32]
  useEffect(() => {
    if (active && photo) loadPair(photo)
  }, [active, photo])

  const retry = () => { if (photo) loadPair(photo, true) }
  if (!photo) return { isPhoto: false, status: 'ready', error: '', retry }
  const base = assets.get(photo.base)
  const atlas = assets.get(photo.atlas)
  const error = base?.status === 'error' ? '原图加载失败，' + base.message
    : atlas?.status === 'error' ? '差异图加载失败，' + atlas.message : ''
  const ready = base?.status === 'ready' && atlas?.status === 'ready'
  return { isPhoto: true, status: ready ? 'ready' : error ? 'error' : 'loading', error, retry }
}

export function useResolvedPhoto(sceneIndex: number) {
  useSyncExternalStore(subscribe, snapshot, snapshot)
  const photo = photos[sceneIndex - 32]
  if (!photo) return null
  const base = assets.get(photo.base)
  const atlas = assets.get(photo.atlas)
  return {
    base: base?.status === 'ready' ? base.objectUrl : photo.base,
    atlas: atlas?.status === 'ready' ? atlas.objectUrl : photo.atlas,
  }
}

export function resetPhotoAssetsForTest() {
  for (const entry of assets.values()) {
    if (entry.status === 'ready') URL.revokeObjectURL(entry.objectUrl)
  }
  assets.clear()
  emit()
}
