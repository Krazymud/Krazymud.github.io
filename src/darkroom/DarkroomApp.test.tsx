import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copy } from '../config/copy'
import { makeTestVault, TEST_PASSPHRASE } from '../vault/testVault'
import { DarkroomApp } from './DarkroomApp'

vi.mock('../audio/sound', () => ({ playUnseal: vi.fn(async () => undefined) }))

async function enter(passphrase: string) {
  fireEvent.change(await screen.findByLabelText('口令'), { target: { value: passphrase } })
  fireEvent.submit(screen.getByLabelText('口令').closest('form')!)
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }))
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
})

afterEach(() => vi.unstubAllGlobals())

vi.mock('../vault/cosConfig', async importOriginal => ({
  ...(await importOriginal<typeof import('../vault/cosConfig')>()),
  STS_ISSUER_URL: 'https://issuer.test/ticket',
}))

describe('DarkroomApp', () => {
  afterEach(() => localStorage.clear())

  it('shows native unlock then ready Shiguang app without iframes', async () => {
    const vault = await makeTestVault()
    const { container } = render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} webStore={null} />)
    expect(await screen.findByLabelText('口令')).toBeTruthy()
    expect(screen.queryByTestId('darkroom-ready')).toBeNull()
    expect(screen.getByTestId('shiguang-unlock')).toBeInTheDocument()
    expect(container.querySelector('iframe')).toBeNull()
    expect(screen.getByRole('dialog', { name: '请输入口令' })).toBeInTheDocument()
    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(await screen.findByTestId('shiguang-app')).toBeInTheDocument()
    expect(container.querySelector('iframe')).toBeNull()
  })

  it('stays locked on a wrong passphrase', async () => {
    const vault = await makeTestVault()
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} />)
    await enter('wrong wrong wrong wrong')
    expect(await screen.findByRole('alert')).toHaveTextContent('口令不对')
    expect(screen.queryByTestId('darkroom-ready')).toBeNull()
  })

  it('shows empty notice when vault is missing', async () => {
    render(<DarkroomApp fetchBytes={async () => null} keyStore={null} />)
    expect(await screen.findByText(copy.darkroom.empty)).toBeInTheDocument()
  })

  it('saves the key after unlock and shows no remember checkbox', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => null),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={null} />)
    await screen.findByLabelText('口令')
    expect(screen.queryByText('在这台设备上记住')).toBeNull()
    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(keyStore.save).toHaveBeenCalledTimes(1)
    expect(keyStore.save).toHaveBeenCalledWith(vault.dek)
  })

  it('opens directly when the saved key still unwraps the vault', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => vault.dek),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={null} />)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(screen.queryByLabelText('口令')).toBeNull()
  })

  it('saves passphrase as initial sync token when webStore has no token', async () => {
    const vault = await makeTestVault()
    const webStore = {
      loadToken: vi.fn(async () => null),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} webStore={webStore} />)
    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(webStore.saveToken).toHaveBeenCalledWith(TEST_PASSPHRASE, vault.dek)
  })

  it('overwrites any existing stale sync token with the unlock passphrase', async () => {
    const vault = await makeTestVault()
    const webStore = {
      loadToken: vi.fn(async () => 'separate-gate'),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} webStore={webStore} />)
    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(webStore.saveToken).toHaveBeenCalledWith(TEST_PASSPHRASE, vault.dek)
  })

  it('re-prompts for passphrase when keyStore has DEK but webStore has no saved gate', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => vault.dek),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    const webStore = {
      loadToken: vi.fn(async () => null),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={webStore} />)
    expect(await screen.findByRole('dialog', { name: '请输入口令' })).toBeInTheDocument()
    expect(screen.queryByTestId('darkroom-ready')).toBeNull()
  })

  it('auto-opens when both keyStore DEK and webStore gate are saved', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => vault.dek),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    const webStore = {
      loadToken: vi.fn(async () => TEST_PASSPHRASE),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={webStore} />)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(screen.queryByLabelText('口令')).toBeNull()
  })

  it('clears saved credentials and returns to unlock dialog when auto-unlock hits GATE_DENIED', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => vault.dek),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    const webStore = {
      loadToken: vi.fn(async () => 'stale-old-gate'),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    const deniedFetch: typeof fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'gate' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    )

    render(
      <DarkroomApp
        fetchBytes={vault.fetchBytes}
        keyStore={keyStore}
        webStore={webStore}
        webFetch={deniedFetch}
      />,
    )

    expect(await screen.findByRole('dialog', { name: '请输入口令' })).toBeInTheDocument()
    await waitFor(() => {
      expect(keyStore.clear).toHaveBeenCalledTimes(1)
      expect(webStore.forgetToken).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByTestId('darkroom-ready')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('重新输入口令')
  })

  it('stays unlocked and shows retry prompt when manual unlock hits GATE_DENIED', async () => {
    const vault = await makeTestVault()
    const keyStore = {
      load: vi.fn(async () => null),
      save: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }
    const webStore = {
      loadToken: vi.fn(async () => null),
      saveToken: vi.fn(async () => undefined),
      forgetToken: vi.fn(async () => undefined),
      loadPending: vi.fn(async () => null),
      savePending: vi.fn(async () => undefined),
      clearPending: vi.fn(async () => undefined),
      loadSynced: vi.fn(async () => null),
      saveSynced: vi.fn(async () => undefined),
      clearSynced: vi.fn(async () => undefined),
      loadVaultPending: vi.fn(async () => null),
      saveVaultPending: vi.fn(async () => undefined),
      clearVaultPending: vi.fn(async () => undefined),
    }
    const deniedFetch: typeof fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'gate' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    )

    render(
      <DarkroomApp
        fetchBytes={vault.fetchBytes}
        keyStore={keyStore}
        webStore={webStore}
        webFetch={deniedFetch}
      />,
    )

    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('darkroom-ready')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('云端同步校验失败')
    expect(keyStore.clear).not.toHaveBeenCalled()
    expect(webStore.forgetToken).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '重新验证口令' })).toBeInTheDocument()
  })
})

describe('DarkroomApp navigation & locking', () => {
  afterEach(() => localStorage.clear())

  it('hides private content immediately but waits for storage before showing the unlock form', async () => {
    const vault = await makeTestVault()
    let complete!: () => void
    const clear = new Promise<void>(resolve => { complete = resolve })
    const keyStore = { load: async () => vault.dek, save: vi.fn(), clear: () => clear }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={null} />)
    fireEvent.click(await screen.findByRole('button', { name: '锁上' }))
    expect(screen.queryByTestId('shiguang-app')).toBeNull()
    expect(screen.queryByTestId('unlock-panel')).toBeNull()
    complete()
    expect(await screen.findByTestId('unlock-panel')).toBeInTheDocument()
  })

  it('warns if clearing the saved credentials fails', async () => {
    const vault = await makeTestVault()
    const keyStore = { load: async () => vault.dek, save: vi.fn(), clear: vi.fn().mockRejectedValue(new Error('storage failed')) }
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={keyStore} webStore={null} />)
    fireEvent.click(await screen.findByRole('button', { name: '锁上' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('未能清除本机保存的解锁信息')
    expect(screen.queryByTestId('shiguang-app')).toBeNull()
  })

  it('allows locking back to the unlock seal screen', async () => {
    const vault = await makeTestVault()
    render(<DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} webStore={null} />)
    await enter(TEST_PASSPHRASE)
    expect(await screen.findByTestId('shiguang-app')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '锁上' }))
    expect(await screen.findByRole('dialog', { name: '请输入口令' })).toBeInTheDocument()
  })
})
