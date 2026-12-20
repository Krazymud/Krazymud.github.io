import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { decryptBytes, decryptJson, type VaultKey } from './crypto'
import { CosConflictError } from './cosVault'
import * as cosVault from './cosVault'
import { GitHubWriteError, SYNC_PENDING } from './github'
import * as stsTicket from './stsTicket'
import { GATE_DENIED } from './vaultErrors'
import type { FetchBytes } from './repo'
import { makeTestVault, type TestVault } from './testVault'
import type { ListContent, VaultFile, VaultManifest } from './types'
import { useVaultMutate } from './useVaultMutate'
import { emptyWorking, openWorking, saveNote, savePairHalf, sealWorking, sealVaultFile, sendPhotoReply } from './working'
import { sealWebFile, type WebDoc } from './web'
import { createWebStore, type WebStore } from './webStore'

vi.mock('./cosVault', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cosVault')>()),
  putVaultUpdate: vi.fn(),
  readVaultFile: vi.fn(),
  readBlobFile: vi.fn(),
}))

vi.mock('./stsTicket', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./stsTicket')>()),
  fetchStsTicket: vi.fn(),
}))

const putVaultUpdate = vi.mocked(cosVault.putVaultUpdate)
const readVaultFile = vi.mocked(cosVault.readVaultFile)
const readBlobFile = vi.mocked(cosVault.readBlobFile)
const fetchStsTicket = vi.mocked(stsTicket.fetchStsTicket)

const mockCreds = { secretId: 'id', secretKey: 'key', sessionToken: 'tok', expiredTime: 9_999_999_999 }

type PutCall = Parameters<typeof cosVault.putVaultUpdate>[0]

const SYNCING = '正在同步…'
const apiFetch = vi.fn() as unknown as typeof fetch

let vault: TestVault
let manifest: VaultManifest
let store: WebStore
let counter = 0

const clock = {
  now: () => 1_000 + ++counter,
  uuid: () => `uuid-${counter}`,
}

function Harness(props: {
  dek: VaultKey
  file: VaultFile
  manifest: VaultManifest
  fetchBytes: FetchBytes
  store: WebStore | null
}) {
  const v = useVaultMutate({ ...props, apiFetch, clock })
  return (
    <div>
      {v.syncing && <p>{SYNCING}</p>}
      {v.unsynced && <p>还没同步</p>}
      {v.tokenError && <p role="alert">{v.tokenError}</p>}
      <p data-testid="last-sync">{v.lastSyncedAt ?? 'none'}</p>
      {v.syncUnavailable && <p>连接中断</p>}
      <p>{v.loading ? 'loading' : 'ready'}</p>
      <p>{v.tokenSaved ? 'token' : 'no-token'}</p>
      <p data-testid="girl-mood">{v.manifest.moods?.girl?.text ?? ''}</p>
      <p data-testid="qna-summary">
        {(v.manifest.qna ?? []).map((q) => `${q.id}:${q.girl?.text ?? ''}:${q.boy?.text ?? ''}`).join('|')}
      </p>
      <ul>
        {v.manifest.notes.map((n) => (
          <li key={n.source}>{n.title}</li>
        ))}
        {v.manifest.photos.map((p) => (
          <li key={p.source}>{`photo:${p.source}`}</li>
        ))}
      </ul>
      <button disabled={!v.canEdit} onClick={() => void v.saveNote({ title: '新笔记', date: '2026-10-13', body: '你好' })}>
        保存笔记
      </button>
      <button disabled={!v.canEdit} onClick={() => void v.saveNote({ title: '   ', date: '2026-10-13', body: '空' })}>
        保存空标题
      </button>
      <button disabled={!v.canEdit} onClick={() => void v.deleteNote('notes/a.md')}>
        删除晚安
      </button>
      <button disabled={!v.canEdit} onClick={() => void v.toggleListItem('lists/a.md', 1, true)}>
        打勾
      </button>
      <button disabled={!v.canEdit} onClick={() => void v.deletePhoto('photos/b.jpg')}>
        删除照片
      </button>
      <button onClick={() => void v.saveToken('late-token')}>保存令牌</button>
      <button onClick={() => void v.forgetToken()}>忘记令牌</button>
      <button onClick={() => void v.retrySync()}>刷新同步</button>
    </div>
  )
}

function mount(overrides: Partial<Parameters<typeof Harness>[0]> = {}) {
  return render(
    <Harness dek={vault.dek} file={vault.file} manifest={manifest} fetchBytes={vault.fetchBytes} store={store} {...overrides} />,
  )
}

function saveButton() {
  return screen.getByRole('button', { name: '保存笔记' })
}

async function ready() {
  await waitFor(() => expect(screen.getByText('ready')).toBeInTheDocument())
}

async function committedManifest(call: PutCall): Promise<VaultManifest> {
  return decryptJson<VaultManifest>(vault.dek, call.vaultFile.manifest)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(async () => {
  counter = 0
  vault = await makeTestVault()
  manifest = await decryptJson<VaultManifest>(vault.dek, vault.file.manifest)
  store = createWebStore(new IDBFactory())!
  await store.saveToken('tok', vault.dek)
  putVaultUpdate.mockReset()
  readVaultFile.mockReset()
  readBlobFile.mockReset()
  fetchStsTicket.mockReset()
  fetchStsTicket.mockResolvedValue(mockCreds)
  readVaultFile.mockResolvedValue({ file: vault.file, etag: 'base0' })
  putVaultUpdate.mockResolvedValue({ etag: 'commit1' })
})

afterEach(() => {
  cleanup()
})

describe('useVaultMutate', () => {
  it('locks edits with the syncing message until the commit finishes', async () => {
    const gate = deferred<{ etag: string }>()
    putVaultUpdate.mockReturnValue(gate.promise)
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(screen.queryByText(SYNCING)).toBeNull()

    fireEvent.click(saveButton())

    expect(await screen.findByText(SYNCING)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: '打勾' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '删除晚安' })).toBeDisabled()
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    expect(screen.getByText('新笔记')).toBeInTheDocument()

    await act(async () => {
      gate.resolve({ etag: 'commit1' })
      await gate.promise
    })

    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(saveButton()).toBeEnabled()
    expect(screen.queryByText('还没同步')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(putVaultUpdate).toHaveBeenCalledTimes(1)
    await waitFor(async () => expect(await store.loadVaultPending()).toBeNull())

    const call = putVaultUpdate.mock.calls[0][0]
    expect(fetchStsTicket).toHaveBeenCalled()
    const sent = await committedManifest(call)
    expect(sent.notes.map((n) => n.title).sort()).toEqual(['新笔记', '晚安'])
    const added = sent.notes.find((n) => n.title === '新笔记')!
    expect(Object.keys(call.blobs)).toEqual([added.blob])
    expect(new TextDecoder().decode(await decryptBytes(vault.dek, call.blobs[added.blob]))).toBe('你好')
  })

  it('does not upload previously acknowledged media again with the next edit', async () => {
    mount()
    await ready()
    fireEvent.click(saveButton())
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(Object.keys(putVaultUpdate.mock.calls[0][0].blobs)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '删除晚安' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    expect(putVaultUpdate.mock.calls[1][0].blobs).toEqual({})
    expect((await committedManifest(putVaultUpdate.mock.calls[1][0])).notes.some(n => n.title === '新笔记')).toBe(true)
  })

  it('shows the token error and keeps the edit pending when GitHub answers 401', async () => {
    putVaultUpdate.mockRejectedValue(new GitHubWriteError(GATE_DENIED))
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(saveButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(GATE_DENIED)
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(screen.getByText('还没同步')).toBeInTheDocument()
    expect(screen.getByText('新笔记')).toBeInTheDocument()
    expect(saveButton()).toBeEnabled()

    const sealed = await store.loadVaultPending()
    expect(sealed).not.toBeNull()
    const pending = await openWorking(vault.dek, sealed!)
    expect(pending.manifest.notes.map((n) => n.title)).toContain('新笔记')
  })

  it('shows 还没同步 without a token error for a network failure', async () => {
    putVaultUpdate.mockRejectedValue(new GitHubWriteError(SYNC_PENDING))
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(saveButton())

    expect(await screen.findByText('还没同步')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(SYNCING)).toBeNull()
  })

  it('does not commit an invalid note and releases the lock', async () => {
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '保存空标题' }))

    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate).not.toHaveBeenCalled()
    expect(screen.queryByText('空')).toBeNull()
    expect(saveButton()).toBeEnabled()
    expect(await store.loadVaultPending()).toBeNull()
  })

  it('disables every edit without a saved token and never commits', async () => {
    await store.forgetToken()
    mount()
    await ready()

    expect(screen.getByText('no-token')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: '打勾' })).toBeDisabled()
    expect(readVaultFile).not.toHaveBeenCalled()
    expect(putVaultUpdate).not.toHaveBeenCalled()
    expect(screen.getByText('晚安')).toBeInTheDocument()
  })

  it('enables editing after a token is saved and syncs the latest remote vault first', async () => {
    await store.forgetToken()
    mount()
    await ready()
    expect(saveButton()).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: '保存令牌' }))

    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(await store.loadToken(vault.dek)).toBe('late-token')
    expect(readVaultFile).toHaveBeenCalled()
    expect(fetchStsTicket).toHaveBeenCalledWith(expect.objectContaining({ gate: 'late-token' }))
    expect(putVaultUpdate).not.toHaveBeenCalled()

    fireEvent.click(saveButton())
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: '忘记令牌' }))
    await waitFor(() => expect(saveButton()).toBeDisabled())
    expect(await store.loadToken(vault.dek)).toBeNull()
  })

  it('starts from the vault in the repository when a token is saved', async () => {
    const remoteManifest: VaultManifest = {
      ...manifest,
      notes: [...manifest.notes, { title: '别处写的', date: '2026-10-12', blob: 'remote-note', source: 'web/notes/remote', hash: 'r' }],
    }
    readVaultFile.mockResolvedValue({
      file: await sealVaultFile(vault.dek, emptyWorking(remoteManifest), vault.file),
      etag: 'remote1',
    })
    mount()
    expect(await screen.findByText('别处写的')).toBeInTheDocument()
  })

  it('retries once against the latest repository vault after a non-fast-forward update', async () => {
    const remoteManifest: VaultManifest = {
      ...manifest,
      notes: [...manifest.notes, { title: '别处写的', date: '2026-10-12', blob: 'remote-note', source: 'web/notes/remote', hash: 'r' }],
    }
    const remoteFile = await sealVaultFile(vault.dek, emptyWorking(remoteManifest), vault.file)
    putVaultUpdate.mockRejectedValueOnce(new CosConflictError())
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    readVaultFile.mockResolvedValue({ file: remoteFile, etag: 'remote1' })

    fireEvent.click(saveButton())

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(screen.queryByText('还没同步')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    expect(putVaultUpdate.mock.calls[0][0].etag).toBe('base0')
    const retry = putVaultUpdate.mock.calls[1][0]
    expect(retry.etag).toBe('remote1')
    const sent = await committedManifest(retry)
    expect(sent.notes.map((n) => n.title).sort()).toEqual(['别处写的', '新笔记', '晚安'])
    const added = sent.notes.find((n) => n.title === '新笔记')!
    expect(Object.keys(retry.blobs)).toEqual([added.blob])
    expect(screen.getByText('别处写的')).toBeInTheDocument()
    expect(await store.loadVaultPending()).toBeNull()
  })

  it('never overwrites a commit another device pushed after unlock', async () => {
    const remote = { tip: 'base0', file: vault.file, commits: 0 }
    readVaultFile.mockImplementation(async () => ({ file: remote.file, etag: remote.tip }))
    putVaultUpdate.mockImplementation(async (call) => {
      if (call.etag !== remote.tip) throw new CosConflictError()
      remote.tip = `mine${++remote.commits}`
      remote.file = call.vaultFile
      return { etag: remote.tip }
    })
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(readVaultFile).toHaveBeenCalledTimes(1)

    const otherManifest: VaultManifest = {
      ...manifest,
      notes: [...manifest.notes, { title: '别处写的', date: '2026-10-12', blob: 'remote-note', source: 'web/notes/remote', hash: 'r' }],
    }
    remote.file = await sealVaultFile(vault.dek, emptyWorking(otherManifest), vault.file)
    remote.tip = 'other1'

    fireEvent.click(saveButton())

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate.mock.calls.map(([call]) => call.etag)).toEqual(['base0', 'other1'])
    expect(remote.tip).toBe('mine1')
    const published = await decryptJson<VaultManifest>(vault.dek, remote.file.manifest)
    expect(published.notes.map((n) => n.title).sort()).toEqual(['别处写的', '新笔记', '晚安'])
    expect(screen.queryByText('还没同步')).toBeNull()
    expect(screen.getByText('别处写的')).toBeInTheDocument()

    const reads = readVaultFile.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: '删除晚安' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate.mock.calls[2][0].etag).toBe('mine1')
    expect(readVaultFile).toHaveBeenCalledTimes(reads)
    expect(remote.tip).toBe('mine2')
  })

  it('gives up after a second non-fast-forward and keeps the edit', async () => {
    putVaultUpdate.mockRejectedValue(new CosConflictError())
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(saveButton())

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('还没同步')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('新笔记')).toBeInTheDocument()
    expect(await store.loadVaultPending()).not.toBeNull()
  })

  it('removes deleted records without uploading blobs', async () => {
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '删除晚安' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())

    const call = putVaultUpdate.mock.calls[0][0]
    expect((await committedManifest(call)).notes).toEqual([])
    expect(call.blobs).toEqual({})
    expect(screen.queryByText('晚安')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '删除照片' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    const second = await committedManifest(putVaultUpdate.mock.calls[1][0])
    expect(second.photos.map((p) => p.source)).toEqual(['photos/a.jpg'])
    expect(second.notes).toEqual([])
  })

  it('hydrates a published list from the site before toggling and uploads only the new blob', async () => {
    readBlobFile.mockRejectedValue(new GitHubWriteError(SYNC_PENDING))
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '打勾' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())

    expect(readBlobFile).not.toHaveBeenCalled()
    const call = putVaultUpdate.mock.calls[0][0]
    const sent = await committedManifest(call)
    const list = sent.lists.find((l) => l.source === 'lists/a.md')!
    expect(list.blob).not.toBe('list-a')
    expect(Object.keys(call.blobs)).toEqual([list.blob])
    const content = JSON.parse(new TextDecoder().decode(await decryptBytes(vault.dek, call.blobs[list.blob]))) as ListContent
    expect(content.items).toEqual([
      { text: '去看海', done: true },
      { text: '去冰岛看极光', done: true },
    ])
  })

  it('falls back to GitHub when the site is missing the list blob', async () => {
    const original = await vault.fetchBytes('blobs/list-a.bin')
    const siteMiss: FetchBytes = async (path) => (path === 'blobs/list-a.bin' ? null : vault.fetchBytes(path))
    readBlobFile.mockResolvedValue(original!)
    mount({ fetchBytes: siteMiss })
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '打勾' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    expect(readBlobFile).toHaveBeenCalledWith(expect.objectContaining({ blobName: 'list-a' }))
  })

  it('does not commit when the list blob cannot be read from the site or GitHub', async () => {
    const siteMiss: FetchBytes = async (path) => (path === 'blobs/list-a.bin' ? null : vault.fetchBytes(path))
    readBlobFile.mockRejectedValue(new GitHubWriteError(GATE_DENIED))
    mount({ fetchBytes: siteMiss })
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '打勾' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(GATE_DENIED)
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate).not.toHaveBeenCalled()
    expect(await store.loadVaultPending()).toBeNull()
  })

  it('only shows a newly saved edit after its encrypted local transaction finishes', async () => {
    const barrier = deferred<void>()
    const delayed = { ...store, saveVaultPending: vi.fn(() => barrier.promise) }
    mount({ store: delayed })
    await ready()
    fireEvent.click(saveButton())
    await waitFor(() => expect(delayed.saveVaultPending).toHaveBeenCalledOnce())
    expect(screen.queryByText('新笔记')).toBeNull()
    expect(putVaultUpdate).not.toHaveBeenCalled()
    await act(async () => { barrier.resolve(undefined) })
    expect(await screen.findByText('新笔记')).toBeInTheDocument()
    await waitFor(() => expect(saveButton()).toBeEnabled())
  })

  it.each([true, false])('restores pending links missing from the static site, remote photo kept: %s', async kept => {
    const extra = { ...manifest.photos[0], source: 'web/photos/new-on-partner' }
    const cloud = { ...manifest, photos: [...manifest.photos, extra] }
    const withReply = sendPhotoReply(emptyWorking(cloud), extra.source, 'girl', '云朵', clock)
    const pending = await savePairHalf(withReply, {
      date: '2026-12-18', role: 'girl', photoSource: extra.source, theme: '今天的光',
    }, clock, vault.dek)
    await store.saveVaultPending(await sealWorking(vault.dek, pending))
    readVaultFile.mockRejectedValue(new TypeError('offline'))
    mount()
    expect(await screen.findByText('photo:' + extra.source)).toBeInTheDocument()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    readVaultFile.mockResolvedValue({
      file: await sealVaultFile(vault.dek, emptyWorking(kept ? cloud : manifest), vault.file),
      etag: 'fresh',
    })
    fireEvent.click(screen.getByRole('button', { name: '刷新同步' }))
    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledOnce())
    const pushed = await committedManifest(putVaultUpdate.mock.calls[0][0])
    expect(pushed.photos.some(p => p.source === extra.source)).toBe(kept)
    expect(pushed.photoReplies?.[0].text).toBe(kept ? '云朵' : undefined)
    expect(pushed.dailyPairs?.[0].girl?.photoSource).toBe(kept ? extra.source : undefined)
    expect(putVaultUpdate.mock.calls[0][0].blobs).toEqual({})
  })

  it('replays a pending edit from an earlier visit once a token is available', async () => {
    putVaultUpdate.mockRejectedValueOnce(new GitHubWriteError(SYNC_PENDING))
    const first = mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    fireEvent.click(saveButton())
    expect(await screen.findByText('还没同步')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    first.unmount()
    expect(putVaultUpdate).toHaveBeenCalledTimes(1)

    mount()

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(screen.getByText('新笔记')).toBeInTheDocument()
    expect(screen.queryByText('还没同步')).toBeNull()
    const call = putVaultUpdate.mock.calls[1][0]
    const sent = await committedManifest(call)
    const added = sent.notes.find((n) => n.title === '新笔记')!
    expect(Object.keys(call.blobs)).toEqual([added.blob])
    expect(await store.loadVaultPending()).toBeNull()
  })

  it('shows a pending edit as unsynced and read-only when there is no token', async () => {
    await store.forgetToken()
    const pending = await saveNote(
      emptyWorking(manifest),
      { title: '离线写的', date: '2026-10-13', body: 'x' },
      { now: () => 5, uuid: () => 'off' },
      vault.dek,
    )
    await store.saveVaultPending(await sealWorking(vault.dek, pending))

    mount()

    expect(await screen.findByText('离线写的')).toBeInTheDocument()
    expect(screen.getByText('还没同步')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(putVaultUpdate).not.toHaveBeenCalled()
  })

  it('drops an unreadable pending seal and starts from the vault', async () => {
    await store.saveVaultPending('not a seal')
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(putVaultUpdate).not.toHaveBeenCalled()
    expect(await store.loadVaultPending()).toBeNull()
    expect(screen.queryByText('还没同步')).toBeNull()
  })

  it('falls back to the site vault and rebases before the first commit when the repository read fails', async () => {
    readVaultFile.mockRejectedValueOnce(new GitHubWriteError(SYNC_PENDING))
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(screen.getByText('晚安')).toBeInTheDocument()
    expect(readVaultFile).toHaveBeenCalledTimes(1)

    fireEvent.click(saveButton())

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    expect(readVaultFile).toHaveBeenCalledTimes(2)
  })

  it('reports a rejected token while loading the repository vault', async () => {
    readVaultFile.mockRejectedValue(new GitHubWriteError(GATE_DENIED))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(GATE_DENIED)
    expect(screen.getByText('晚安')).toBeInTheDocument()
  })

  it('reports a bad gate from the STS issuer on hydrate and after saveToken', async () => {
    fetchStsTicket.mockRejectedValue(new GitHubWriteError(GATE_DENIED))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(GATE_DENIED)
    expect(readVaultFile).not.toHaveBeenCalled()

    await store.forgetToken()
    fetchStsTicket.mockClear()
    fetchStsTicket.mockRejectedValue(new GitHubWriteError(GATE_DENIED))
    fireEvent.click(screen.getByRole('button', { name: '保存令牌' }))
    await waitFor(() => expect(fetchStsTicket).toHaveBeenCalled())
    expect(await screen.findByRole('alert')).toHaveTextContent(GATE_DENIED)
  })

  it('reaches ready read-only when IndexedDB cannot load the token', async () => {
    const brokenStore: WebStore = {
      ...store,
      loadToken: vi.fn().mockRejectedValue(new DOMException('IDB read failed')),
      loadVaultPending: vi.fn().mockRejectedValue(new DOMException('IDB read failed')),
    }
    mount({ store: brokenStore })
    await ready()
    expect(screen.getByText('no-token')).toBeInTheDocument()
    expect(screen.getByText('晚安')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(readVaultFile).not.toHaveBeenCalled()
    expect(putVaultUpdate).not.toHaveBeenCalled()
  })

  it('does not commit when list hydration hits a network TypeError on GitHub and the site misses the blob', async () => {
    const siteMiss: FetchBytes = async (path) => (path === 'blobs/list-a.bin' ? null : vault.fetchBytes(path))
    readBlobFile.mockRejectedValue(new TypeError('Failed to fetch'))
    mount({ fetchBytes: siteMiss })
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: '打勾' }))

    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(await store.loadVaultPending()).toBeNull()
  })

  it('absorbs site web.json into the vault on unlock and clears old web pending keys', async () => {
    const doc: WebDoc = {
      notes: [{ id: 'n1', title: '网页笔记', date: '2024-06-01', body: '正文', updatedAt: 50 }],
      lists: [],
      checks: {},
      tombstones: { notes: [], lists: [] },
    }
    const webText = await sealWebFile(vault.dek, doc)
    const fetchWithWeb: FetchBytes = async (path) =>
      path === 'web.json' ? new TextEncoder().encode(webText) : vault.fetchBytes(path)
    await store.savePending(webText)
    await store.saveSynced(webText)

    mount({ fetchBytes: fetchWithWeb })

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    const call = putVaultUpdate.mock.calls[0][0]
    const sent = await committedManifest(call)
    expect(sent.notes.find((n) => n.source === 'web/notes/n1')?.title).toBe('网页笔记')
    expect(screen.getByText('网页笔记')).toBeInTheDocument()
    expect(await store.loadPending()).toBeNull()
    expect(await store.loadSynced()).toBeNull()
  })

  it('clears IDB web pending after absorbing legacy pending with no site web.json', async () => {
    const doc: WebDoc = {
      notes: [{ id: 'n-idb', title: '本地遗留', date: '2024-06-01', body: '正文', updatedAt: 50 }],
      lists: [],
      checks: {},
      tombstones: { notes: [], lists: [] },
    }
    await store.savePending(await sealWebFile(vault.dek, doc))
    await store.saveSynced(await sealWebFile(vault.dek, doc))

    mount()

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    const call = putVaultUpdate.mock.calls[0][0]
    const sent = await committedManifest(call)
    expect(sent.notes.find((n) => n.source === 'web/notes/n-idb')?.title).toBe('本地遗留')
    expect(screen.getByText('本地遗留')).toBeInTheDocument()
    expect(await store.loadPending()).toBeNull()
    expect(await store.loadSynced()).toBeNull()
  })

  it('pulls remote girl mood and QnA updates on manual retrySync without uploading when clean', async () => {
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(screen.getByTestId('girl-mood')).toHaveTextContent('')

    const partnerManifest: VaultManifest = {
      ...manifest,
      moods: { girl: { text: '刚下班好想你', updatedAt: 99_000 } },
      qna: [
        {
          id: 'q02',
          question: '最近的小事',
          date: '2026-12-15',
          girl: { text: '你帮我吹头发', updatedAt: 99_001 },
        },
      ],
    }
    readVaultFile.mockResolvedValue({
      file: await sealVaultFile(vault.dek, emptyWorking(partnerManifest), vault.file),
      etag: 'partner-etag-2',
    })

    fireEvent.click(screen.getByRole('button', { name: '刷新同步' }))

    await waitFor(() => expect(screen.getByTestId('girl-mood')).toHaveTextContent('刚下班好想你'))
    expect(screen.getByTestId('qna-summary')).toHaveTextContent('q02:你帮我吹头发:')
    expect(putVaultUpdate).not.toHaveBeenCalled()
  })

  it('automatically pulls remote mood and QnA updates on visibilitychange after throttle window', async () => {
    let fakeNow = 10_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)
    try {
      mount()
      await ready()
      await waitFor(() => expect(saveButton()).toBeEnabled())

      const partnerManifest: VaultManifest = {
        ...manifest,
        moods: { girl: { text: '在喝热拿铁', updatedAt: 55_000 } },
        qna: [
          {
            id: 'q05',
            question: '最像的地方',
            date: '2026-12-15',
            girl: { text: '都爱吃宵夜', updatedAt: 55_001 },
          },
        ],
      }
      readVaultFile.mockResolvedValue({
        file: await sealVaultFile(vault.dek, emptyWorking(partnerManifest), vault.file),
        etag: 'partner-etag-3',
      })

      fakeNow += 3_000
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
      document.dispatchEvent(new Event('visibilitychange'))

      await waitFor(() => expect(screen.getByTestId('girl-mood')).toHaveTextContent('在喝热拿铁'))
      expect(screen.getByTestId('qna-summary')).toHaveTextContent('q05:都爱吃宵夜:')
      expect(putVaultUpdate).not.toHaveBeenCalled()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('never presents the site snapshot as a successful cloud read and retains the last success on errors', async () => {
    readVaultFile.mockRejectedValueOnce(new TypeError('offline'))
    mount()
    await ready()
    const last = screen.getByTestId('last-sync')
    expect(last).toHaveTextContent('none')
    expect(screen.getByText('连接中断')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '刷新同步' }))
    await waitFor(() => expect(last).not.toHaveTextContent('none'))
    const confirmed = last.textContent
    expect(screen.queryByText('连接中断')).toBeNull()
    readVaultFile.mockRejectedValueOnce(new TypeError('offline'))
    fireEvent.click(screen.getByRole('button', { name: '刷新同步' }))
    expect(await screen.findByText('连接中断')).toBeInTheDocument()
    expect(last.textContent).toBe(confirmed)
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(screen.queryByText('连接中断')).toBeNull())
    expect(putVaultUpdate).not.toHaveBeenCalled()
  })

  it('ignores a stale silent request finishing after a successful manual refresh', async () => {
    mount()
    await ready()
    // The ready DOM is committed before React installs the connectivity listeners.
    await waitFor(() => {
      fireEvent(window, new Event('offline'))
      expect(screen.getByText('连接中断')).toBeInTheDocument()
    })
    const old = deferred<Awaited<ReturnType<typeof readVaultFile>>>()
    readVaultFile.mockReturnValueOnce(old.promise)
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(readVaultFile).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: '刷新同步' }))
    await waitFor(() => expect(readVaultFile).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(screen.queryByText('连接中断')).toBeNull()
    await act(async () => {
      old.reject(new TypeError('stale failure'))
      await old.promise.catch(() => undefined)
    })
    expect(screen.queryByText('连接中断')).toBeNull()
  })

  it('automatically flushes pending local edits when online event fires', async () => {
    putVaultUpdate.mockRejectedValueOnce(new GitHubWriteError(SYNC_PENDING))
    mount()
    await ready()
    await waitFor(() => expect(saveButton()).toBeEnabled())

    fireEvent.click(saveButton())
    expect(await screen.findByText('还没同步')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(SYNCING)).toBeNull())
    expect(putVaultUpdate).toHaveBeenCalledTimes(1)

    putVaultUpdate.mockResolvedValueOnce({ etag: 'flushed-1' })
    window.dispatchEvent(new Event('online'))

    await waitFor(() => expect(putVaultUpdate).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText('还没同步')).toBeNull())
  })
})
