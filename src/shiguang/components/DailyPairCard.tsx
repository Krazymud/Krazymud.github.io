import { useEffect, useRef, useState } from 'react'
import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { preparePhotoUpload, todayLocalIso } from '../lib/imagePrep'
import { getOrCreateBlobUrl } from '../lib/blobUrlCache'
import { exportPair, pairTheme, pairTime } from '../lib/dailyPair'
import { Thumbnail } from './Thumbnail'

const sides = ['girl', 'boy'] as const
const names = { girl: '女生', boy: '男生' }
const ghost = 'sg-btn-ghost cursor-pointer rounded-full px-3 py-2 text-xs'
const primary = 'sg-btn-primary cursor-pointer rounded-full px-4 py-2 text-xs'

export function DailyPairCard({ date }: { date: string }) {
  const { role } = usePet()
  return <PairCard key={date + role} date={date} />
}

function PairCard({ date }: { date: string }) {
  const { dailyPairs = [], photos, canEdit, savePairHalf, readBlob } = useDarkroomVault()
  const { role } = usePet()
  const pair = dailyPairs.find(item => item.date === date)
  const theme = pair?.theme || pairTheme(date)
  const mine = pair?.[role]
  const complete = pair?.girl && pair.boy
  const today = date === todayLocalIso()
  const [editing, setEditing] = useState(false)
  const [source, setSource] = useState('')
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  const [caption, setCaption] = useState('')
  const [location, setLocation] = useState('')
  const [album, setAlbum] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const findPhoto = (key?: string) => photos.find(photo => photo.source === key)
  const selected = findPhoto(source)

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function edit() {
    setSource(mine?.photoSource ?? '')
    setCaption(mine?.caption ?? '')
    setLocation(mine?.location ?? '')
    setError('')
    setAlbum(false)
    setEditing(true)
  }

  async function save() {
    if (busy || !canEdit || (!file && !selected)) return
    setError('')
    setBusy(true)
    try {
      const fields = { date, caption: caption.trim(), location: location.trim() }
      const image = file ? { photo: { ...fields, ...await preparePhotoUpload(file) } } : { photoSource: source }
      if (date !== todayLocalIso()) {
        setError('已过午夜，往日明信片仅供重温')
        return
      }
      const result = await savePairHalf({ ...fields, ...image, theme, role })
      if (result.ok) {
        setFile(undefined)
        setEditing(false)
      } else setError('保存失败，请检查同步状态后重试')
    } catch {
      setError('图片处理或保存失败，请换一张照片重试')
    } finally {
      setBusy(false)
    }
  }

  async function printCard() {
    if (busy || !pair) return
    setBusy(true)
    setError('')
    try {
      const urls = await Promise.all(sides.map(async side => {
        const photo = findPhoto(pair[side]?.photoSource)
        if (!photo) throw new Error('照片已移出')
        const entry = await getOrCreateBlobUrl(photo.full, () => readBlob(photo.full))
        if (!entry) throw new Error('原图不可用')
        return entry.url
      }))
      await exportPair(pair, urls)
    } catch {
      setError('无法印制，请确认两张原图均可读取后重试')
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label="双人明信片" className="sg-card min-w-0 rounded-3xl p-4 text-[var(--sg-ink)] sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs tracking-wider text-[var(--sg-ink-soft)]">
      <span>{today ? '今日合拍' : '合拍回忆'} · {date}</span>
      <span className="-rotate-3 rounded-md border border-dashed border-current px-2 py-1 text-[var(--sg-rose)]">
        {complete ? '双人明信片 ♡' : '一人一张'}
      </span>
    </div>
    <h3 className="my-3 text-lg font-medium tracking-wide">{theme}</h3>
    <div className="grid grid-cols-2 gap-3 border-y border-dashed border-[var(--sg-line)] py-4">
      {sides.map(side => {
        const half = pair?.[side]
        const photo = findPhoto(half?.photoSource)
        return <figure key={side} className="min-w-0 [overflow-wrap:anywhere]">
          <div className={`grid aspect-square grid-cols-1 grid-rows-1 place-items-center overflow-hidden rounded-xl text-center text-xs text-[var(--sg-ink-soft)] ${
            side === 'girl' ? 'bg-[var(--sg-rose-soft)]' : 'bg-[var(--sg-sage-soft)]'
          }`}>
            {photo ? <Thumbnail blobKey={photo.thumb} alt={names[side] + '的合拍照片'} className="h-full w-full object-cover" />
              : half ? '照片已移出' : today && side === role && !editing ?
                <button type="button" onClick={edit} disabled={!canEdit || busy}
                  className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--sg-rose)]/40 disabled:opacity-60">
                  <svg aria-hidden="true" viewBox="0 0 32 28" className="w-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
                    <path d="M3 7h6l3-4h8l3 4h6v18H3z"/><circle cx="16" cy="16" r="5.5"/><path d="M24 11h3"/>
                  </svg>
                  添加我的照片
                </button>
              : <span className="flex flex-col gap-2"><span aria-hidden="true" className="text-2xl opacity-75">♡</span>
                  {!today ? '当日留白' : side === role ? '留给你的画面' : '等对方来合拍'}
                </span>}
          </div>
          <figcaption className="mt-2 space-y-1">
            <p className="text-xs text-[var(--sg-ink-soft)]">{names[side]}{side === role && '（我）'}{half && ' · ' + pairTime(half.updatedAt)}{half?.location && ' · ' + half.location}</p>
            {half?.caption && <p className="text-sm leading-relaxed">{half.caption}</p>}
          </figcaption>
        </figure>
      })}
    </div>
    {today && editing ? <form onSubmit={event => { event.preventDefault(); void save() }}>
      <fieldset disabled={busy} className="mt-4 min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={ghost} aria-expanded={album} onClick={() => setAlbum(!album)}>从相册选</button>
          <button type="button" className={ghost} onClick={() => picker.current?.click()}>上传本地照片</button>
          <input hidden ref={picker} aria-label="选择本地图片" type="file" accept="image/*" onChange={event => {
            const next = event.target.files?.[0]
            event.target.value = ''
            if (next) {
              setSource('')
              setFile(next)
              setAlbum(false)
            }
          }} />
        </div>
        {album && <div className="grid max-h-52 grid-cols-3 gap-2 overflow-auto p-1 sm:grid-cols-5">
          {!photos.length && <p className="col-span-full text-xs">相册还是空的，可以直接上传照片。</p>}
          {photos.map(photo => <button type="button" key={photo.source} aria-pressed={source === photo.source} aria-label={photo.caption || photo.date}
            className="aspect-square overflow-hidden rounded-lg aria-pressed:ring-2 aria-pressed:ring-[var(--sg-rose)]"
            onClick={() => { setFile(undefined); setSource(photo.source); setAlbum(false) }}>
            <Thumbnail blobKey={photo.thumb} alt={photo.caption || photo.date} className="h-full w-full object-cover" />
          </button>)}
        </div>}
        {(file || selected) && <div className="flex items-center gap-3 text-xs">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
            {file ? preview && <img src={preview} alt="本地预览" className="h-full w-full object-cover" /> :
              selected && <Thumbnail blobKey={selected.thumb} alt="已选照片" className="h-full w-full object-cover" />}
          </div>
          {file ? '保存后也会加入相册' : '已从相册选取'}
        </div>}
        <input aria-label="合拍配文" placeholder="写一句话…" maxLength={80} value={caption} onChange={e => setCaption(e.target.value)} className="sg-input block w-full rounded-xl px-3 py-2 text-base sm:text-sm" />
        <input aria-label="合拍城市" placeholder="所在城市（可选）" maxLength={20} value={location} onChange={e => setLocation(e.target.value)} className="sg-input block w-full rounded-xl px-3 py-2 text-base sm:text-sm" />
        <div className="flex flex-wrap justify-end gap-2">
          <button className={ghost} type="button" onClick={() => { setEditing(false); setFile(undefined); setError('') }}>取消</button>
          <button className={primary} disabled={!canEdit || (!file && !selected)}>{busy ? '保存中…' : '保存我的一半'}</button>
        </div>
      </fieldset>
    </form> : <div className="flex flex-wrap justify-end gap-2 empty:hidden mt-3">
      {today && canEdit && <button type="button" className={mine ? ghost : primary} disabled={busy} onClick={edit}>{mine ? '重选我的一半' : '加入合拍'}</button>}
      {complete && <button type="button" className={primary} disabled={busy} onClick={printCard}>{busy ? '印制中…' : '导出双人明信片'}</button>}
    </div>}
    {error && <p role="alert" className="mt-2 text-xs text-[var(--sg-rose)]">{error}</p>}
  </section>
}
