import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useImmersive } from '../app/immersive'
import { play } from '../audio/sound'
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
  | { status: 'ready'; file: VaultFile; session: VaultSession; gate?: string; autoUnlocked?: boolean }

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

  useEffect(() => {
    let alive = true
    async function open(): Promise<DarkroomState> {
      const file = await loadVaultFile(fetchBytes)
      if (!file) return { status: 'empty' }
      const saved = store ? await store.load().catch(() => null) : null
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
            }
          } catch {
            await store?.clear().catch(() => undefined)
          }
        }
      }
      return { status: 'locked', file }
    }
    open().then(
      (next) => alive && setState(next),
      () => alive && setState({ status: 'error' }),
    )
    return () => {
      alive = false
    }
  }, [fetchBytes, store, resolvedWebStore, attempt])

  const unlock = useCallback(
    async (file: VaultFile, passphrase: string, _remember: boolean) => {
      let session: VaultSession
      try {
        session = await unlockWithPassphrase(file, passphrase)
      } catch (error) {
        if (error instanceof DecryptError) return false
        throw error
      }
      if (store) await store.save(session.dek).catch(() => undefined)
      const trimmed = passphrase.trim()
      if (resolvedWebStore && trimmed !== '') {
        await resolvedWebStore.saveToken(trimmed, session.dek).catch(() => undefined)
      }
      void play('unseal')
      setState({
        status: 'ready',
        file,
        session,
        ...(trimmed !== '' ? { gate: trimmed } : {}),
        autoUnlocked: false,
      })
      return true
    },
    [store, resolvedWebStore],
  )

  const resetCredentials = useCallback(
    async (notice?: string) => {
      clearBlobUrlCache()
      // Remove private content immediately, then wait for both IndexedDB commits.
      // A reload from the unlock screen must not interrupt credential removal.
      setState(prev => prev.status === 'ready' ? { status: 'locking', file: prev.file } : prev)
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

  useImmersive(true)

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
            canRemember={store !== null}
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
          webStore={resolvedWebStore}
          webFetch={webFetch}
          initialGate={state.gate}
        >
          <div data-testid="darkroom-ready" className="sg-unlocked relative min-h-dvh">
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
