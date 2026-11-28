import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useImmersive } from '../app/immersive'
import { play } from '../audio/sound'
import { copy } from '../config/copy'
import { DecryptError } from '../vault/crypto'
import { defaultKeyStore, type KeyStore } from '../vault/keyStore'
import { fetchVaultBytes, loadVaultFile, unlockWithKey, unlockWithPassphrase, type FetchBytes, type VaultSession } from '../vault/repo'
import { defaultWebStore, type WebStore } from '../vault/webStore'
import type { VaultFile } from '../vault/types'
import { UnlockGate } from './overlays/UnlockGate'
import { ReelShellHost } from './reel/ReelShellHost'
import { vaultToReelContent } from './reel/vaultToReelContent'
import { DR_COLORS, DR_FONTS } from './theme'
import { VaultBridge } from './VaultBridge'

type DarkroomState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error' }
  | { status: 'locked'; file: VaultFile }
  | { status: 'ready'; file: VaultFile; session: VaultSession; gate?: string }

interface DarkroomAppProps {
  fetchBytes?: FetchBytes
  keyStore?: KeyStore | null
  webStore?: WebStore | null
}

// The passphrase sits on the opening still. The projector (index.html) also
// preloads the radio scene and, a few seconds later, three.js. On iOS that
// stack crashes the tab, Safari reloads it, and then shows “a problem
// repeatedly occurred” for this URL.
const OPENING_SRC = '/reel-shell/opening.html?v=design3'

function FilmOpening({ children }: { children: ReactNode }) {
  try {
    sessionStorage.setItem('reel-vault-content', JSON.stringify(vaultToReelContent({ photos: [], notes: [], lists: [], urls: {} })))
  } catch {
    /* the opening still paints if storage is blocked */
  }
  return (
    <div data-testid="film-opening" className="relative min-h-dvh" style={{ background: DR_COLORS.void }}>
      <iframe title="暗房" src={OPENING_SRC} className="fixed inset-0 h-dvh w-full border-0" />
      {children}
    </div>
  )
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <section
      className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5"
      style={{ background: DR_COLORS.void, color: DR_COLORS.cream }}
    >
      <div className="dr-seal-card relative z-10 mx-auto w-full max-w-sm px-7 py-8 text-center">
        <p
          className="text-xs tracking-[0.24em]"
          style={{ fontFamily: DR_FONTS.display, color: DR_COLORS.creamSoft }}
        >
          {copy.siteName}
        </p>
        <div
          className="mt-4 text-sm leading-relaxed"
          style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.cream }}
        >
          {children}
        </div>
      </div>
    </section>
  )
}

export function DarkroomApp({ fetchBytes = fetchVaultBytes, keyStore, webStore }: DarkroomAppProps) {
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
          ? await resolvedWebStore.loadToken().catch(() => null)
          : null
        if (resolvedWebStore === null || Boolean(savedGate)) {
          try {
            return {
              status: 'ready',
              file,
              session: await unlockWithKey(file, saved),
              ...(savedGate ? { gate: savedGate } : {}),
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
        await resolvedWebStore.saveToken(trimmed).catch(() => undefined)
      }
      void play('unseal')
      setState({ status: 'ready', file, session, ...(trimmed !== '' ? { gate: trimmed } : {}) })
      return true
    },
    [store, resolvedWebStore],
  )

  const lock = useCallback(() => {
    void store?.clear().catch(() => undefined)
    void resolvedWebStore?.forgetToken().catch(() => undefined)
    setState((prev) => (prev.status === 'ready' ? { status: 'locked', file: prev.file } : prev))
  }, [store, resolvedWebStore])

  // Always immersive: lock / empty / ready all use darkroom chrome, never light glass shell.
  useImmersive(true)

  switch (state.status) {
    case 'loading':
      return (
        <div
          className="flex min-h-dvh flex-col items-center justify-center gap-3.5 px-4"
          style={{ background: DR_COLORS.void }}
        >
          <span className="dr-amber-dot" aria-hidden />
          <p
            className="text-xs tracking-[0.2em]"
            style={{ fontFamily: DR_FONTS.body, color: DR_COLORS.creamSoft }}
          >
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
            className="dr-btn-vermilion mt-5 px-6 py-2 text-sm tracking-[0.16em]"
            style={{ fontFamily: DR_FONTS.body }}
          >
            重试
          </button>
        </Notice>
      )
    case 'locked':
      return (
        <FilmOpening>
          <UnlockGate canRemember={store !== null} onUnlock={(passphrase, remember) => unlock(state.file, passphrase, remember)} />
        </FilmOpening>
      )
    case 'ready':
      return (
        <VaultBridge
          session={state.session}
          file={state.file}
          fetchBytes={fetchBytes}
          onLock={lock}
          webStore={resolvedWebStore}
          initialGate={state.gate}
        >
          <div data-testid="darkroom-ready" className="relative min-h-dvh">
            <ReelShellHost />
          </div>
        </VaultBridge>
      )
  }
}
