import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import type { VaultKey } from '../../vault/crypto'
import { usePet } from '../pet/PetContext'
import { PixelBoySprite, PixelGirlSprite, PixelHeart } from '../pet/sprites'
import { useConnection } from '../connection/Connection'
import { usePresence } from '../lib/usePresence'
import { allowNotifications, appBadge, notificationsEnabled, notifyPartner, useDesktop,
  currentSubscription, stopSubscription, subscribe, subscriptionMatches } from '../lib/desktop'

type Presence = ReturnType<typeof usePresence>
type Companion = Presence & ReturnType<typeof useConnection> & { settings: () => void }
const Context = createContext<Companion | null>(null)
export const useCompanion = () => useContext(Context)

const signals = { poke: '戳一戳', hug: '隔空抱抱', heart: '送一颗心' } as const
const responses = { poke: '轻轻戳了你一下', hug: '给了你一个拥抱', heart: '送来一颗心' }
const icons = {
  inbox: 'M3 6h18v13H3z M3 7l9 7 9-7',
  search: 'M16 16l5 5 M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z',
  favorites: 'M12 3l2.85 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.5l-5.75 3 1.1-6.3-4.6-4.5 6.4-.9z',
  settings: 'M4 7h4m5 0h7M4 17h8m5 0h3M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
}

function Preferences({ close, live }: { close: () => void; live: Presence }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const desktop = useDesktop()
  const [notices, setNotices] = useState(notificationsEnabled)
  const [status, setStatus] = useState('')
  const { syncing, unsynced, pushPublicKey, connection, changeConnection, canEdit } = useDarkroomVault()
  const { role } = usePet()
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [busy, setBusy] = useState(false)
  const remote = connection?.push?.[role]?.endpoint
  const linked = !!subscription && subscription.endpoint === remote
  const subscribed = linked && !!pushPublicKey && subscriptionMatches(subscription, pushPublicKey)
  useEffect(() => {
    let active = true
    void currentSubscription().then(value => { if (active) setSubscription(value) }).catch(() => {})
    return () => { active = false }
  }, [desktop.ready])
  async function togglePush() {
    if (!pushPublicKey || busy) return
    setBusy(true)
    try {
      if (subscribed) { await stopSubscription(); setSubscription(null) }
      const next = subscribed ? null : await subscribe(pushPublicKey)
      const saved = await changeConnection(role, { type: 'push', endpoint: next?.endpoint ?? '' })
      if (!saved.ok) throw new Error()
      setSubscription(next)
      setStatus('')
    } catch {
      setStatus('推送设置未完成，请确认已添加到主屏幕、通知权限和网络连接。')
    } finally { setBusy(false) }
  }
  useEffect(() => {
    const el = dialog.current!
    el.showModal?.()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { el.close?.(); document.body.style.overflow = old }
  }, [])
  async function toggleNotices() {
    try {
      if (notices && subscription) {
        await stopSubscription()
        if (linked) await changeConnection(role, { type: 'push', endpoint: '' })
        setSubscription(null)
      }
      if (await allowNotifications(!notices)) { setNotices(!notices); setStatus(''); return }
    } catch { /* show instructions below */ }
    setStatus('暂时无法开启。请先添加到主屏幕，并在系统设置里允许通知。')
  }
  return <dialog ref={dialog} aria-labelledby="sg-settings-title" onCancel={close}
    className="sg-preferences" onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div className="p-5 sm:p-7">
      <div className="mb-5 flex items-center justify-between">
        <h2 id="sg-settings-title" className="text-xl tracking-widest">陪伴设置</h2>
        <button type="button" className="sg-btn-ghost rounded-full px-4 py-2 text-sm" onClick={close}>关闭</button>
      </div>
      {[
        { name: '共享在线状态', checked: live.enabled, action: live.toggle,
          help: '双方开启后可以看到彼此在线、进入小屋和一起看照片。退出或切到后台后最多保留约 42 秒。' },
        { name: '系统提醒与角标', checked: notices, action: toggleNotices,
          help: '应用运行时提示新互动，只显示通用文案。后台可能延迟。' },
      ].map(item => <div className="border-t border-[var(--sg-line)] py-4" key={item.name}>
        <button className="flex min-h-10 w-full items-center justify-between" role="switch" type="button"
          aria-checked={item.checked} onClick={item.action}>{item.name}
          <span aria-hidden className={'sg-toggle ' + (item.checked ? 'is-on' : '')} />
        </button>
        <p className="mt-1 text-xs leading-6 text-[var(--sg-ink-soft)]">{item.help}</p>
      </div>)}
      {notices && pushPublicKey && <div className="border-t border-[var(--sg-line)] py-4">
        <button type="button" role="switch" aria-checked={subscribed} disabled={busy || !canEdit}
          onClick={togglePush} className="flex min-h-10 w-full items-center justify-between">
          关闭应用后也提醒<span aria-hidden className={'sg-toggle ' + (subscribed ? 'is-on' : '')} />
        </button>
        <p className="mt-1 text-xs leading-6 text-[var(--sg-ink-soft)]">每个身份保留最近启用的一台设备。订阅地址加密同步，锁上或切换身份后在此设备停用。</p>
        {linked && !subscribed && <p role="status" className="mt-1 text-xs leading-6 text-[var(--sg-rose)]">旧订阅已失效，请重新开启。</p>}
        {subscribed && unsynced && <p role="status" className="mt-1 text-xs leading-6 text-[var(--sg-gold)]">订阅还在本机，云端同步后生效。</p>}
      </div>}
      {notices && !pushPublicKey && <p className="border-t border-[var(--sg-line)] py-3 text-xs leading-6 text-[var(--sg-ink-soft)]">
        当前连接尚未提供后台推送，打开拾光时仍可收到提醒。
      </p>}
      <div className="border-t border-[var(--sg-line)] pt-4">
        <h3>{desktop.installed ? '已添加到桌面' : '添加到主屏幕'}</h3>
        {!desktop.installed && (desktop.canInstall
          ? <button type="button" className="sg-btn-primary mt-3 rounded-full px-4 py-2 text-sm" onClick={() => void desktop.install().catch(() => setStatus('请使用浏览器菜单安装。'))}>安装拾光</button>
          : <p className="mt-2 text-xs leading-6 text-[var(--sg-ink-soft)]">iPhone 在 Safari 点「分享 → 添加到主屏幕」。安卓在浏览器菜单选择「安装应用」或「添加到主屏幕」。</p>)}
        <p className="mt-3 text-xs leading-6 text-[var(--sg-ink-soft)]">{desktop.ready
          ? '离线入口已就绪。断网时可打开已缓存的加密记录，部分原图需要联网。' : '首次使用请保持联网，离线入口暂未就绪。'}</p>
        {desktop.canUpdate && <button type="button" disabled={syncing || unsynced} onClick={desktop.reload}
          className="sg-btn-primary mt-3 rounded-full px-4 py-2 text-xs">保存好编辑后，刷新到新版</button>}
        {status && <p role="status" className="mt-3 text-sm text-[var(--sg-rose)]">{status}</p>}
      </div>
    </div>
  </dialog>
}

export function CompanionProvider({ dek, gate, api, children }: {
  dek: VaultKey; gate?: string; api: typeof fetch; children: ReactNode
}) {
  const connection = useConnection()
  const live = usePresence(dek, gate, api)
  const { role, roomOpen, lightboxOpen, requestOpenPhoto } = usePet()
  const { photos, loading } = useDarkroomVault()
  const [settings, setSettings] = useState(false)
  const [reaction, setReaction] = useState<typeof connection.incoming>(null)
  const last = useRef<{ role: string; unread: number } | null>(null)
  const previousRole = useRef(role)
  useEffect(() => {
    if (previousRole.current !== role) void stopSubscription().catch(() => {})
    previousRole.current = role
  }, [role])
  const { incoming, unread } = connection
  const invited = live.peer?.photo
  const index = invited ? photos.findIndex(p => p.source === invited) : -1
  useEffect(() => {
    if (!incoming) return
    setReaction(incoming)
    const timer = window.setTimeout(() => setReaction(null), 3500)
    return () => { window.clearTimeout(timer); setReaction(null) }
  }, [incoming?.id, role])
  useEffect(() => {
    if (loading) return
    if (notificationsEnabled()) {
      appBadge(unread)
      if (last.current?.role === role && last.current.unread < unread) void notifyPartner()
    } else appBadge(0)
    last.current = { role, unread }
  }, [role, unread, loading, settings])
  useEffect(() => {
    if (live.following && index >= 0) requestOpenPhoto(index)
  }, [invited, live.following, index, requestOpenPhoto])
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data === 'open-inbox' && !roomOpen && !lightboxOpen) connection.open('inbox')
    }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [connection, roomOpen, lightboxOpen])
  useEffect(() => () => appBadge(0), [])

  return <Context.Provider value={{ ...connection, ...live, settings: () => setSettings(true) }}>
    {children}
    {settings && <Preferences live={live} close={() => setSettings(false)} />}
    {index >= 0 && !lightboxOpen && !roomOpen && !live.photo && !live.following &&
      <button type="button" className="sg-glass fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-3 text-sm whitespace-nowrap text-[var(--sg-rose)]"
        onClick={() => live.setFollowing(true)}>对方邀请你一起看照片 ›</button>}
    {reaction && <div key={reaction.id} role="status" className="sg-reaction" data-motion={reaction.kind}>
      <div className="flex items-end justify-center" aria-hidden>
        <PixelGirlSprite className="h-14 w-12" blush />
        <PixelHeart className="mb-9 h-5 w-5" />
        <PixelBoySprite className="h-14 w-12" blush />
      </div>
      <span>{role === 'girl' ? '他' : '她'}{responses[reaction.kind]}</span>
    </div>}
  </Context.Provider>
}

export function TodayTools() {
  const live = useCompanion()
  const desktop = useDesktop()
  if (!live) return null
  const actions = { inbox: '消息', search: '搜索', favorites: '收藏', settings: '设置' }
  return <div className="sg-tools" aria-label="拾光工具" role="group">
    {(Object.keys(actions) as (keyof typeof actions)[]).map(id =>
      <button type="button" key={id} aria-label={id === 'inbox' ? '消息中心' : id === 'settings' ? '陪伴设置' : actions[id]}
        onClick={() => id === 'settings' ? live.settings() : live.open(id)}>
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[id]} /></svg>
        {actions[id]}
        {id === 'inbox' && live.unread > 0 && <sup data-testid="unread-count">{live.unread > 99 ? '99+' : live.unread}</sup>}
        {id === 'settings' && desktop.canUpdate && <sup>新</sup>}
      </button>)}
  </div>
}

export function Together() {
  const live = useCompanion()
  const { canEdit, unsynced } = useDarkroomVault()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')
  if (!live) return null
  const send = async (kind: keyof typeof signals) => {
    setBusy(true)
    try {
      const sent = await live.send(kind)
      setResult(sent ? signals[kind] : '未能送出，请稍后重试')
    } catch { setResult('未能送出，请稍后重试') }
    finally { setBusy(false) }
  }
  return <div className="sg-together">
    <button type="button" data-testid="presence" onClick={live.settings} className="inline-flex items-center gap-1.5 text-xs">
      <i className={'size-2 rounded-full ' + (live.peer ? 'bg-[var(--sg-sage)]' : 'bg-[var(--sg-ink-faint)]')} />
      {!live.enabled ? '分享在线状态' : live.failed ? '暂时断开' : live.peer?.room ? '对方在小屋' : live.peer ? '一起在线' : '等待对方上线'}
    </button>
    <div className="flex flex-wrap items-center gap-1">
      {(Object.keys(signals) as (keyof typeof signals)[]).map(k => <button type="button" key={k}
        className="rounded-full px-2 py-2 text-xs hover:bg-[var(--sg-rose-soft)] disabled:opacity-50"
        disabled={busy || !canEdit} onClick={() => void send(k)}>{signals[k]}</button>)}
    </div>
    {result && <p role="status" className="w-full text-right text-xs text-[var(--sg-ink-soft)]">{result}
      {Object.values(signals).some(label => label === result) && (unsynced ? ' · 等待同步' : ' · 已送出')}
    </p>}
  </div>
}
