import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { playUnseal } from '../audio/sound'
import { copy } from '../config/copy'
import { AmbientBackdrop } from '../shiguang/components/AmbientBackdrop'
import { clearBlobUrlCache } from '../shiguang/lib/blobUrlCache'
import { PetProvider } from '../shiguang/pet/PetContext'
import { ConnectionProvider } from '../shiguang/connection/Connection'
import { CompanionProvider } from '../shiguang/components/Companion'
import { stopSubscription } from '../shiguang/lib/desktop'
import { ShiguangApp } from '../shiguang/ShiguangApp'
import { ThemeProvider } from '../shiguang/theme'
import { DecryptError } from '../vault/crypto'
import { announceLock, lockVersion, watchLocks } from '../vault/deviceLock'
import { defaultKeyStore, type KeyStore } from '../vault/keyStore'
import { fetchVaultBytes, loadVaultFile, unlockWithKey, unlockWithPassphrase, type FetchBytes, type VaultSession } from '../vault/repo'
import type { VaultFile } from '../vault/types'
import { defaultWebStore, type WebStore } from '../vault/webStore'
import { UnlockGate } from './overlays/UnlockGate'
import { VaultBridge } from './VaultBridge'

type DarkroomState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error' }
  | { status: 'locking'; file: VaultFile }
  | { status: 'locked'; file: VaultFile; notice?: string }
  | { status: 'ready'; file: VaultFile; session: VaultSession; gate?: string; autoUnlocked: boolean; remembered: boolean; storageNotice?: string }

interface DarkroomAppProps {
  fetchBytes?: FetchBytes
  keyStore?: KeyStore | null
  webStore?: WebStore | null
  webFetch?: typeof fetch
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <section className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5">
      <AmbientBackdrop />
      <div className="sg-glass sg-animate-in relative z-10 mx-auto w-full max-w-sm rounded-[28px] px-7 py-9 text-center">
        <p className="text-sm tracking-[0.28em] text-[var(--sg-ink-faint)]">
          {copy.siteName}
        </p>
        <div className="mt-4 text-sm leading-relaxed text-[var(--sg-ink)]">
          {children}
        </div>
      </div>
    </section>
  )
}

function DarkroomInner({ fetchBytes = fetchVaultBytes, keyStore, webStore, webFetch }: DarkroomAppProps) {
  const [store] = useState(() => (keyStore === undefined ? defaultKeyStore() : keyStore))
  const [resolvedWebStore] = useState(() => (webStore === undefined ? defaultWebStore() : webStore))
  const [state, setState] = useState<DarkroomState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const generation = useRef(0)
  const listener = useRef<ReturnType<typeof watchLocks> | null>(null)
  // Session-only users still need offline edits and encrypted pending writes.
  const sessionStore = useMemo<WebStore | null>(() => resolvedWebStore && ({
    ...resolvedWebStore,
    loadToken: async () => null,
    saveToken: async () => {},
  }), [resolvedWebStore])

  useEffect(() => {
    function closeLocal(notice?: string) {
      generation.current++
      clearBlobUrlCache()
      setState(prev => prev.status === 'ready' || prev.status === 'locked'
        ? { status: 'locked', file: prev.file, notice }
        : prev)
    }
    const changes = watchLocks(() => closeLocal('已在其他页面锁上，请重新输入口令。'))
    listener.current = changes
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted) closeLocal()
    }
    const restore = (event: PageTransitionEvent) => {
      // A frozen history entry can miss BroadcastChannel messages.
      if (!event.persisted) return
      closeLocal()
      setState({ status: 'loading' })
      setAttempt(n => n + 1)
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    return () => {
      generation.current++
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      changes.dispose()
      listener.current = null
    }
  }, [])

  useEffect(() => {
    let alive = true
    const start = generation.current
    const version = lockVersion()
    async function open(): Promise<DarkroomState> {
      const file = await loadVaultFile(fetchBytes)
      if (!file) return { status: 'empty' }
      const saved = store && version !== null ? await store.load(version).catch(() => null) : null
      if (saved) {
        const savedGate = resolvedWebStore
          ? await resolvedWebStore.loadToken(saved).catch(() => null)
          : null
        if (resolvedWebStore === null || Boolean(savedGate)) {
          try {
            return {
              status: 'ready',
              file,
              session: await unlockWithKey(file, saved),
              ...(savedGate ? { gate: savedGate } : {}),
              autoUnlocked: true,
              remembered: true,
            }
          } catch { /* A stale or incompatible key must not be tried on subsequent visits. */ }
        }
        // Partial credentials (including a missing gate) cannot authorize auto-unlock.
        await Promise.allSettled([store?.clear(), resolvedWebStore?.forgetToken()])
      }
      return { status: 'locked', file }
    }
    open().then(
      (next) => {
        if (!alive) return
        if (next.status === 'ready' && (start !== generation.current || lockVersion() !== version)) {
          setState({ status: 'locked', file: next.file })
        } else setState(next)
      },
      () => alive && setState({ status: 'error' }),
    )
    return () => {
      alive = false
    }
  }, [fetchBytes, store, resolvedWebStore, attempt])

  const unlock = useCallback(
    async (file: VaultFile, passphrase: string, remember: boolean) => {
      const start = generation.current
      const version = lockVersion()
      const valid = () => start === generation.current && version === lockVersion()
      let session: VaultSession
      try {
        session = await unlockWithPassphrase(file, passphrase)
      } catch (error) {
        if (error instanceof DecryptError) return false
        throw error
      }
      if (!valid()) return false
      const trimmed = passphrase.trim()
      let remembered = false
      if (remember && store && version !== null) {
        try {
          await resolvedWebStore?.saveToken(trimmed, session.dek)
          if (valid()) {
            await store.save(session.dek, version)
            remembered = valid()
          }
        } catch { /* Unlock this page only. Never leave a partial saved login. */ }
        if (!remembered) await Promise.allSettled([store.clear(), resolvedWebStore?.forgetToken()])
      }
      if (!valid()) return false
      void playUnseal()
      setState({
        status: 'ready',
        file,
        session,
        ...(trimmed !== '' ? { gate: trimmed } : {}),
        autoUnlocked: false,
        remembered,
        storageNotice: remember && !remembered ? '未能记住设备，本次仅在当前页面解锁。' : undefined,
      })
      return true
    },
    [store, resolvedWebStore],
  )

  const resetCredentials = useCallback(
    async (notice?: string) => {
      generation.current++
      clearBlobUrlCache()
      // Remove private content immediately, then wait for both IndexedDB commits.
      // A reload from the unlock screen must not interrupt credential removal.
      setState(prev => prev.status === 'ready' ? { status: 'locking', file: prev.file } : prev)
      const version = announceLock()
      listener.current?.note(version)
      void stopSubscription().catch(() => {})
      const results = await Promise.allSettled([store?.clear(), resolvedWebStore?.forgetToken()])
      const warning = results.some(result => result.status === 'rejected')
        ? '未能清除本机保存的解锁信息，请在离开前检查浏览器存储。'
        : notice
      setState(prev => prev.status === 'locking' ? { status: 'locked', file: prev.file, notice: warning } : prev)
    },
    [store, resolvedWebStore],
  )

  const lock = useCallback(() => {
    void resetCredentials()
  }, [resetCredentials])

  const handleAutoGateDenied = useCallback(() => {
    void resetCredentials('本地记住的口令已失效，请重新输入口令')
  }, [resetCredentials])


  switch (state.status) {
    case 'locking':
      return <div className="min-h-dvh" aria-busy="true"><AmbientBackdrop /></div>
    case 'loading':
      return (
        <div className="relative flex min-h-dvh flex-col items-center justify-center gap-3.5 px-4">
          <AmbientBackdrop />
          <span
            className="sg-motion-loop relative z-10 h-2.5 w-2.5 rounded-full bg-[var(--sg-rose)]"
            style={{ animation: 'sg-mote-drift 2.4s ease-in-out infinite' }}
            aria-hidden
          />
          <p className="relative z-10 text-xs tracking-[0.22em] text-[var(--sg-ink-soft)]">
            {copy.darkroom.opening}
          </p>
        </div>
      )
    case 'empty':
      return <Notice>{copy.darkroom.empty}</Notice>
    case 'error':
      return (
        <Notice>
          <p>{copy.darkroom.broken}</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((n) => n + 1)
            }}
            className="sg-btn-primary mt-5 cursor-pointer rounded-full px-6 py-2 text-xs tracking-[0.18em]"
          >
            重试
          </button>
        </Notice>
      )
    case 'locked':
      return (
        <div className="relative min-h-dvh">
          <AmbientBackdrop />
          <UnlockGate
            key={generation.current}
            canRemember={store !== null && lockVersion() !== null}
            notice={state.notice}
            onUnlock={(passphrase, remember) => unlock(state.file, passphrase, remember)}
          />
        </div>
      )
    case 'ready':
      return (
        <VaultBridge
          session={state.session}
          file={state.file}
          fetchBytes={fetchBytes}
          onLock={lock}
          onGateDenied={state.autoUnlocked ? handleAutoGateDenied : undefined}
          webStore={state.remembered ? resolvedWebStore : sessionStore}
          webFetch={webFetch}
          initialGate={state.gate}
        >
          <div data-testid="darkroom-ready" className="sg-unlocked relative min-h-dvh">
            {state.storageNotice && <p role="status" className="px-3 py-2 text-center text-sm">{state.storageNotice}</p>}
            <PetProvider>
              <ConnectionProvider>
                <CompanionProvider dek={state.session.dek} gate={state.gate} api={webFetch ?? globalThis.fetch}>
                  <ShiguangApp justUnsealed={state.autoUnlocked === false} />
                </CompanionProvider>
              </ConnectionProvider>
            </PetProvider>
          </div>
        </VaultBridge>
      )
  }
}

export function DarkroomApp(props: DarkroomAppProps) {
  return (
    <ThemeProvider>
      <DarkroomInner {...props} />
    </ThemeProvider>
  )
}
