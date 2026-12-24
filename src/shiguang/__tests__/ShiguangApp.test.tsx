import { StrictMode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DarkroomApp } from '../../darkroom/DarkroomApp'
import { clearBlobUrlCache } from '../lib/blobUrlCache'
import { makeTestVault, TEST_PASSPHRASE } from '../../vault/testVault'

vi.mock('../../audio/sound', () => ({ playUnseal: vi.fn(async () => undefined) }))
vi.mock('../../vault/cosConfig', () => ({ COS_VAULT_CONFIG: {}, STS_ISSUER_URL: 'https://issuer.test/ticket' }))

async function renderUnlockedVault(strict = false, webFetch: typeof fetch = async () => new Response(null, { status: 503 })) {
  const vault = await makeTestVault()
  const ui = <DarkroomApp fetchBytes={vault.fetchBytes} keyStore={null} webStore={null} webFetch={webFetch} />
  render(strict ? <StrictMode>{ui}</StrictMode> : ui)
  fireEvent.change(await screen.findByLabelText('口令'), { target: { value: TEST_PASSPHRASE } })
  fireEvent.submit(screen.getByLabelText('口令').closest('form')!)
  await screen.findByTestId('shiguang-app')
  return vault
}

describe('ShiguangApp full experience', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.dataset.theme = 'day'
    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: vi.fn(() => 'blob:mock-photo'),
      })
    } else {
      vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:mock-photo')
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        value: vi.fn(),
      })
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    }
  })

  afterEach(() => {
    clearBlobUrlCache()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('opens Today and shares the selected mood identity with the pet', async () => {
    await renderUnlockedVault(true)
    expect(screen.getByTestId('home-view')).toHaveTextContent('今日重温')
    expect(screen.queryByTestId('gallery-view')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '我是男生' }))
    expect(localStorage.getItem('shiguang.partnerRole')).toBe('boy')
    const hug = screen.getByRole('button', { name: '抱抱' })
    await waitFor(() => expect(hug).toBeEnabled())
    fireEvent.click(hug)
    expect(await screen.findByTestId('pet-mood-bubbles')).toHaveTextContent('他 · 抱抱')
    fireEvent.click(screen.getByRole('button', { name: '打开小人儿互动菜单' }))
    fireEvent.click(screen.getByTestId('pet-mood-toggle'))
    expect(screen.getByLabelText('此刻心情状态')).toHaveValue('抱抱')
    fireEvent.click(screen.getByRole('button', { name: '女生' }))
    expect(screen.getByRole('button', { name: '我是女生' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens a recent photo and letter directly from Today', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getByRole('button', { name: /最近照片/ }))
    expect(await screen.findByTestId('photo-lightbox')).toHaveTextContent('第一次去海边')
    fireEvent.click(screen.getByRole('button', { name: '关闭大图' }))
    fireEvent.click(screen.getAllByRole('button', { name: '今天' })[0])
    fireEvent.click(screen.getByRole('button', { name: /最近信件/ }))
    expect(await screen.findByTestId('notes-back-to-list')).toBeInTheDocument()
  })

  it('defaults to day theme and switches cleanly to night theme', async () => {
    await renderUnlockedVault()
    expect(document.documentElement.dataset.theme).toBe('day')

    fireEvent.click(screen.getByRole('button', { name: '切换暮夜模式' }))
    expect(document.documentElement.dataset.theme).toBe('night')
    expect(localStorage.getItem('shiguang.theme')).toBe('night')

    fireEvent.click(screen.getByRole('button', { name: '切换晴昼模式' }))
    expect(document.documentElement.dataset.theme).toBe('day')
  })

  it('renders gallery photos, opens lightbox, and hides pixel couple pet while viewing', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    expect(await screen.findByTestId('gallery-view')).toBeInTheDocument()
    expect(await screen.findByText('第一次去海边')).toBeInTheDocument()

    const pet = screen.getByTestId('pixel-couple-pet')
    expect(pet.className).toContain('opacity-100')

    fireEvent.click(screen.getByText('第一次去海边').closest('button')!)
    expect(await screen.findByTestId('photo-lightbox')).toBeInTheDocument()
    expect(pet.className).toContain('opacity-0')

    fireEvent.click(screen.getByRole('button', { name: '关闭大图' }))
    expect(screen.queryByTestId('photo-lightbox')).toBeNull()
    expect(pet.className).toContain('opacity-100')

    fireEvent.click(screen.getByRole('button', { name: /收入新照片/ }))
    expect(await screen.findByTestId('photo-upload-modal')).toBeInTheDocument()
  })

  it('switches to Notes and Lists, supports toggling wishes and interactive pixel pet', async () => {
    await renderUnlockedVault()

    // Navigate to Notes
    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()
    expect((await screen.findAllByText(/今天的风很\*\*温柔\*\*/)).length).toBeGreaterThanOrEqual(1)

    // Navigate to Lists and toggle item
    fireEvent.click(screen.getAllByRole('button', { name: '清单' })[0])
    expect(await screen.findByTestId('lists-view')).toBeInTheDocument()
    const checkbox = await screen.findByRole('checkbox', { name: '去冰岛看极光' })
    expect(checkbox).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(checkbox)
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: '去冰岛看极光' })).toHaveAttribute('aria-checked', 'true')
    })

    // Tapping pixel couple triggers celebratory whisper
    const petBtn = screen.getByRole('button', { name: /点一下像素小人儿/ })
    fireEvent.click(petBtn)
    expect(screen.getByTestId('pixel-couple-pet').getAttribute('data-mood')).toBe('celebrate')

    // Dragging pixel couple moves it and persists coordinates
    fireEvent.pointerDown(petBtn, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 500, clientY: 500 })
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 380, clientY: 320 })
    expect(screen.getByTestId('pixel-couple-pet').getAttribute('data-mood')).toBe('carried')
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 380, clientY: 320 })
    expect(localStorage.getItem('shiguang.petPos')).toBeTruthy()
    expect(screen.getByTestId('pixel-couple-pet').style.left).toMatch(/px$/)

    // Piano player pill advances tracks
    const nextBtn = screen.getByRole('button', { name: '下一首钢琴曲' })
    expect(screen.getByTestId('music-pill')).toHaveTextContent('吉诺佩蒂')
    fireEvent.click(nextBtn)
    expect(screen.getByTestId('music-pill')).toHaveTextContent('夜曲 Op.37')
  })

  it('decrypts Gallery lightbox, Notes, and Lists cleanly under React StrictMode without hanging or revoking active blobs', async () => {
    await renderUnlockedVault(true)
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    fireEvent.click((await screen.findByText('第一次去海边')).closest('button')!)
    const lightbox = await screen.findByTestId('photo-lightbox')
    expect(lightbox.parentElement).toBe(document.body)
    await waitFor(() => expect(lightbox.querySelector('img')?.getAttribute('src')).toBe('blob:mock-photo'))
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '关闭大图' }))

    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()
    expect((await screen.findAllByText(/今天的风很\*\*温柔\*\*/)).length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('正在展开信纸…')).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: '清单' })[0])
    expect(await screen.findByTestId('lists-view')).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: '去冰岛看极光' })).toBeInTheDocument()
    expect(screen.queryByText('正在打开…')).toBeNull()
  })

  it('supports pixel couple interactive action tray, poses, outfits, and random memory jump', async () => {
    await renderUnlockedVault()

    const pet = screen.getByTestId('pixel-couple-pet')
    const petBtn = screen.getByRole('button', { name: /点一下像素小人儿/ })

    // Drag to a custom position first, then verify opening tray keeps exact coordinates
    fireEvent.pointerDown(petBtn, { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 500, clientY: 500 })
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 400, clientY: 360 })
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 400, clientY: 360 })
    const leftBefore = pet.style.left
    const topBefore = pet.style.top

    fireEvent.click(screen.getByRole('button', { name: '打开小人儿互动菜单' }))
    const overlay = screen.getByTestId('pet-floating-overlay')
    expect(overlay.className).toContain('absolute')
    expect(pet.style.left).toBe(leftBefore)
    expect(pet.style.top).toBe(topBefore)

    fireEvent.click(screen.getByRole('button', { name: /贴贴/ }))
    expect(pet.getAttribute('data-mood')).toBe('hug')
    expect(screen.getByRole('status')).toHaveTextContent('抱紧一点')

    fireEvent.click(screen.getByRole('button', { name: /送花/ }))
    expect(pet.getAttribute('data-mood')).toBe('flower')

    fireEvent.click(screen.getByRole('button', { name: /干杯/ }))
    expect(pet.getAttribute('data-mood')).toBe('drink')

    fireEvent.click(screen.getByRole('button', { name: '换装' }))
    expect(pet.getAttribute('data-outfit')).toBe('cozy')
    expect(localStorage.getItem('shiguang.petOutfit')).toBe('cozy')

    fireEvent.click(screen.getByRole('button', { name: /归位/ }))
    expect(localStorage.getItem('shiguang.petPos')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /翻一张/ }))
    expect(await screen.findByTestId('photo-lightbox')).toBeInTheDocument()
  })

  it('sorts notes newest-first by date and selects newly written notes', async () => {
    await renderUnlockedVault()

    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /写一封信/ }))
    fireEvent.change(screen.getByLabelText('信件标题'), { target: { value: '新的一封信' } })
    fireEvent.change(screen.getByLabelText('写信日期'), { target: { value: '2026-12-15' } })
    fireEvent.change(screen.getByLabelText('信件正文'), { target: { value: '最新的留言内容' } })
    fireEvent.click(screen.getByRole('button', { name: '收好这封信' }))

    await waitFor(() => {
      const aside = screen.getByTestId('notes-view').querySelector('aside')!
      const buttons = Array.from(aside.querySelectorAll('button'))
      expect(buttons.length).toBe(2)
      expect(buttons[0].textContent).toContain('新的一封信')
      expect(buttons[1].textContent).toContain('晚安')
    })
  })

  it('shows prominent back-to-directory button on note click and aligns Safari date input in upload modal', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    // PhotoUploadModal: native date input wrapped inside .sg-input w-full overflow-hidden
    const uploadBtn = screen.getByRole('button', { name: /收入新照片/ })
    await waitFor(() => expect(uploadBtn).toBeEnabled())
    fireEvent.click(uploadBtn)
    const modal = await screen.findByTestId('photo-upload-modal')
    const dateInput = modal.querySelector('#sg-photo-date') as HTMLInputElement
    expect(dateInput).toBeTruthy()
    expect(dateInput.className).toContain('sg-date-native')
    expect(dateInput.parentElement?.className).toContain('sg-input')
    expect(dateInput.parentElement?.className).toContain('w-full')
    expect(dateInput.parentElement?.className).toContain('overflow-hidden')
    fireEvent.click(screen.getByRole('button', { name: '关闭上传弹窗' }))

    // NotesView: clicking a note shows prominent top back button and clicking returns to directory
    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()
    const aside = screen.getByTestId('notes-view').querySelector('aside')!
    const noteCard = aside.querySelector('button')!
    fireEvent.click(noteCard)

    const backBtn = await screen.findByTestId('notes-back-to-list')
    expect(backBtn).toHaveTextContent('返回目录')
    expect(aside.className).toContain('hidden')

    fireEvent.click(backBtn)
    expect(screen.queryByTestId('notes-back-to-list')).toBeNull()
    expect(aside.className).not.toContain('hidden')
  })

  it('displays On This Day recall card, cycles memories, and jumps to photo lightbox or notes', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    const card = await screen.findByTestId('memory-recall-card')
    expect(card).toBeInTheDocument()

    // Test vault has 2 photos + 1 note -> total 3 memories, "换一条" cycles across them
    const nextRecallBtn = screen.getByRole('button', { name: '换一条' })
    const initialText = card.textContent
    fireEvent.click(nextRecallBtn)
    expect(card.textContent).not.toBe(initialText)

    // Cycle until we land on a photo memory and click "重温" -> opens lightbox
    for (let i = 0; i < 3 && !card.textContent?.includes('「'); i += 1) {
      fireEvent.click(nextRecallBtn)
    }
    expect(card.textContent).toContain('「')
    fireEvent.click(screen.getByRole('button', { name: '重温' }))
    expect(await screen.findByTestId('photo-lightbox')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '关闭大图' }))

    // Cycle until we land on the note memory 《晚安》 and click "重温" -> switches to NotesView
    for (let i = 0; i < 3 && !card.textContent?.includes('《晚安》'); i += 1) {
      fireEvent.click(screen.getByRole('button', { name: '换一条' }))
    }
    expect(card.textContent).toContain('《晚安》')
    fireEvent.click(screen.getByRole('button', { name: '重温' }))
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()
  })

  it('supports multi-photo batch selection with filename date detection in upload modal', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    const uploadBtn = screen.getByRole('button', { name: /收入新照片/ })
    await waitFor(() => expect(uploadBtn).toBeEnabled())
    fireEvent.click(uploadBtn)

    const modal = await screen.findByTestId('photo-upload-modal')
    const fileInput = modal.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput.multiple).toBe(true)

    const f1 = new File(['a'], 'IMG_20240520_100000.jpg', { type: 'image/jpeg' })
    const f2 = new File(['b'], '2025-08-15-picnic.png', { type: 'image/png' })
    fireEvent.change(fileInput, { target: { files: [f1, f2] } })

    const queue = await screen.findByTestId('upload-batch-queue')
    expect(queue).toHaveTextContent('已选 2 张照片')
    expect(screen.getAllByTestId('upload-batch-item')).toHaveLength(2)

    await waitFor(() => {
      const firstDateInput = screen.getByLabelText('第 1 张拍摄日期') as HTMLInputElement
      const secondDateInput = screen.getByLabelText('第 2 张拍摄日期') as HTMLInputElement
      expect(firstDateInput.value).toBe('2024-05-20')
      expect(secondDateInput.value).toBe('2025-08-15')
    })

    expect(screen.getByRole('button', { name: '收进相册 (2)' })).toBeInTheDocument()

    // Removing one item collapses back to the single-photo editor cleanly
    fireEvent.click(screen.getByRole('button', { name: '移除 IMG_20240520_100000.jpg' }))
    expect(screen.queryByTestId('upload-batch-queue')).toBeNull()
    expect(screen.getByRole('button', { name: '收进相册' })).toBeInTheDocument()
    expect(modal.querySelector('#sg-photo-location')).toBeTruthy()
    expect(screen.getByLabelText('拍摄地点（选填）')).toBeInTheDocument()
  })

  it('supports gallery polaroid view toggle, lightbox 3D flip + back-note editing, postcard button, and time-capsule notes', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    // 1. Dual view mode toggle persisted in localStorage
    const gallery = await screen.findByTestId('gallery-view')
    expect(gallery.getAttribute('data-view-mode')).toBe('gallery')
    fireEvent.click(screen.getByRole('button', { name: '拍立得' }))
    expect(gallery.getAttribute('data-view-mode')).toBe('polaroid')
    expect(localStorage.getItem('shiguang.galleryView')).toBe('polaroid')

    // 2. Lightbox postcard button + 3D flip + back-of-card metadata edit
    fireEvent.click((await screen.findByText('第一次去海边')).closest('button')!)
    expect(await screen.findByTestId('photo-lightbox')).toBeInTheDocument()
    expect(screen.getByTestId('lightbox-postcard-btn')).toHaveTextContent('印成明信片')

    fireEvent.click(screen.getByTestId('lightbox-flip-btn'))
    expect(screen.getByTestId('lightbox-flip-btn')).toHaveAttribute('aria-pressed', 'true')
    const backFace = screen.getByTestId('lightbox-back-face')
    expect(backFace).toBeInTheDocument()

    const editBtn = screen.getByRole('button', { name: '编辑详情 / 写背面笔记' })
    await waitFor(() => expect(editBtn).toBeEnabled())
    fireEvent.click(editBtn)
    fireEvent.change(screen.getByLabelText('拍摄地点'), { target: { value: '大理' } })
    fireEvent.change(screen.getByLabelText('背面批注 / 悄悄话'), { target: { value: '洱海的风轻轻吹过。' } })
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))

    await waitFor(() => {
      expect(screen.getByTestId('lightbox-back-face')).toHaveTextContent('洱海的风轻轻吹过。')
    })
    fireEvent.click(screen.getByRole('button', { name: '关闭大图' }))

    // 3. Time-capsule letter sealed countdown & two-tap early unseal
    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()

    const newNoteBtn = screen.getByRole('button', { name: /写一封信/ })
    await waitFor(() => expect(newNoteBtn).toBeEnabled())
    fireEvent.click(newNoteBtn)
    fireEvent.change(screen.getByLabelText('信件标题'), { target: { value: '十年之约' } })
    fireEvent.change(screen.getByLabelText('定时拆封日期'), { target: { value: '2099-12-31' } })
    fireEvent.change(screen.getByLabelText('信件正文'), { target: { value: '未来才能拆开的秘密' } })
    fireEvent.click(screen.getByRole('button', { name: '收好这封信' }))

    const sealedView = await screen.findByTestId('sealed-letter-view')
    expect(sealedView).toHaveTextContent('十年之约')
    expect(sealedView).toHaveTextContent('2099.12.31')
    expect(screen.queryByText('未来才能拆开的秘密')).toBeNull()

    // Two-tap early open
    fireEvent.click(screen.getByRole('button', { name: '提前拆封' }))
    fireEvent.click(screen.getByRole('button', { name: '确认提前拆开这封信？' }))
    expect((await screen.findAllByText('未来才能拆开的秘密')).length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByTestId('sealed-letter-view')).toBeNull()
  })

  it('supports ambient mixer console, pet live mood bubbles & fireworks, and wish draw + photo memory link', async () => {
    await renderUnlockedVault()

    // 1. Ambient sound mixer console
    fireEvent.click(screen.getByRole('button', { name: '环境音混音台' }))
    const mixer = await screen.findByTestId('ambient-mixer-panel')
    const rainBtn = mixer.querySelector('button[aria-pressed]') as HTMLButtonElement
    expect(rainBtn).toHaveTextContent('细雨')
    fireEvent.click(rainBtn)
    expect(rainBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '海边微风' }))
    fireEvent.click(screen.getByRole('button', { name: '全部关闭' }))
    expect(rainBtn).toHaveAttribute('aria-pressed', 'false')

    // 2. Pixel couple mood bubbles & fireworks
    fireEvent.click(screen.getByRole('button', { name: '打开小人儿互动菜单' }))
    fireEvent.click(screen.getByTestId('pet-mood-toggle'))
    expect(await screen.findByTestId('pet-mood-editor')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('此刻心情状态'), { target: { value: '超级想你' } })
    await waitFor(() => expect(screen.getByRole('button', { name: '挂上' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '挂上' }))

    const moodBubbles = await screen.findByTestId('pet-mood-bubbles')
    expect(moodBubbles).toHaveTextContent('她 · 超级想你')

    fireEvent.click(screen.getByRole('button', { name: '放像素烟花' }))
    expect(await screen.findByTestId('pet-fireworks')).toBeInTheDocument()

    // 3. Lists: random wish draw & wish completion linked to a photo jumping to PhotoLightbox
    fireEvent.click(screen.getAllByRole('button', { name: '清单' })[0])
    expect(await screen.findByTestId('lists-view')).toBeInTheDocument()
    const auroraCheckbox = await screen.findByRole('checkbox', { name: '去冰岛看极光' })

    const drawBtn = screen.getByTestId('wish-draw-btn')
    await waitFor(() => expect(drawBtn).toBeEnabled())
    fireEvent.click(drawBtn)
    const drawModal = await screen.findByTestId('wish-draw-modal')
    expect(drawModal).toHaveTextContent('去冰岛看极光')
    fireEvent.click(screen.getByRole('button', { name: '关闭抽签' }))

    await waitFor(() => expect(auroraCheckbox).toBeEnabled())
    fireEvent.click(auroraCheckbox)
    const prompt = await screen.findByTestId('wish-completed-prompt')
    expect(prompt).toHaveTextContent('去冰岛看极光')
    fireEvent.click(screen.getByRole('button', { name: '关联回忆' }))

    const memoryModal = await screen.findByTestId('wish-memory-modal')
    fireEvent.click(screen.getByRole('button', { name: '选择照片 第一次去海边' }))
    fireEvent.change(memoryModal.querySelector('#sg-wish-memory-note')!, {
      target: { value: '终于圆梦啦' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存回忆' }))

    const chip = await screen.findByTestId('wish-memory-chip')
    expect(chip).toHaveTextContent('终于圆梦啦')
    fireEvent.click(screen.getByRole('button', { name: '查看关联照片：第一次去海边' }))
    expect(await screen.findByTestId('photo-lightbox')).toBeInTheDocument()
  })

  it('supports Daily QnA mutual reveal, Footprint map view, Pixel Mini Room, and Voice Postcards', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    // 1. Footprint view toggle in GalleryView
    fireEvent.click(screen.getByRole('button', { name: '足迹' }))
    expect(await screen.findByTestId('footprint-view')).toBeInTheDocument()

    // 2. Daily QnA mutual-reveal yearbook tab
    fireEvent.click(screen.getAllByRole('button', { name: '问答' })[0])
    expect(await screen.findByTestId('qna-view')).toBeInTheDocument()

    const qnaInput = await screen.findByLabelText('我的问答回答')
    await waitFor(() => expect(qnaInput).toBeEnabled())
    fireEvent.change(qnaInput, { target: { value: '海风吹过的傍晚' } })
    fireEvent.click(screen.getByRole('button', { name: '封存我的回答' }))

    // Only Girl answered -> waiting lock visible, reveal card NOT visible
    expect(await screen.findByTestId('qna-waiting-partner')).toBeInTheDocument()
    expect(screen.queryByTestId('qna-revealed')).toBeNull()

    // Switch to Boy -> Girl's text is STILL hidden while Boy writes answer -> submit unlocks both!
    fireEvent.click(screen.getByRole('button', { name: '我是男生' }))
    expect(screen.queryByText('海风吹过的傍晚')).toBeNull()
    fireEvent.change(screen.getByLabelText('我的问答回答'), { target: { value: '和你吃的那顿关东煮' } })
    fireEvent.click(screen.getByRole('button', { name: '封存我的回答' }))

    const revealed = await screen.findByTestId('qna-revealed')
    expect(revealed).toHaveTextContent('海风吹过的傍晚')
    expect(revealed).toHaveTextContent('和你吃的那顿关东煮')

    // Swap to another question, Girl answers it, then Boy sees pending banner when viewing today's card
    fireEvent.click(screen.getByRole('button', { name: '我是女生' }))
    fireEvent.click(screen.getByRole('button', { name: '换一题' }))
    fireEvent.change(screen.getByLabelText('我的问答回答'), { target: { value: '换一题悄悄答的' } })
    fireEvent.click(screen.getByRole('button', { name: '封存我的回答' }))
    expect(await screen.findByTestId('qna-waiting-partner')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '我是男生' }))
    fireEvent.click(screen.getByRole('button', { name: '换一题' }))
    const pendingBanner = await screen.findByTestId('qna-partner-pending-banner')
    expect(pendingBanner).toHaveTextContent('她已写下一道问答等你揭晓')
    fireEvent.click(screen.getByRole('button', { name: /前往回应/ }))
    expect(screen.queryByTestId('qna-partner-pending-banner')).toBeNull()
    expect(screen.getByText(/她已经写好回答啦/)).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: '今天' })[0])
    expect(screen.getByRole('button', { name: '我是男生' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('换一题悄悄答的')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /1 个待回复/ }))
    expect(await screen.findByText(/她已经写好回答啦/)).toBeInTheDocument()
    expect(screen.queryByText('换一题悄悄答的')).toBeNull()

    // 3. Pixel Mini Room modal from couple toolbar
    fireEvent.click(screen.getByRole('button', { name: '打开小人儿互动菜单' }))
    fireEvent.click(screen.getByTestId('pet-room-toggle'))
    expect(await screen.findByTestId('pixel-room-modal', {}, { timeout: 4000 })).toBeInTheDocument()
    const lampBtn = screen.getByTestId('room-shelf-item-lamp')
    expect(lampBtn).toBeEnabled()
    fireEvent.click(lampBtn)
    expect(lampBtn).toHaveTextContent('收起')
    fireEvent.click(screen.getByRole('button', { name: '关闭小窝' }))

    // 4. Voice postcard upload & player in NotesView
    fireEvent.click(screen.getAllByRole('button', { name: '留言' })[0])
    expect(await screen.findByTestId('notes-view')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /写一封信/ }))
    fireEvent.change(screen.getByLabelText('信件标题'), { target: { value: '会说话的信' } })
    fireEvent.change(screen.getByLabelText('信件正文'), { target: { value: '点开听声音吧' } })
    const audioInput = screen.getByLabelText('选择语音文件') as HTMLInputElement
    const clip = new File([new Uint8Array([1, 2, 3, 4])], 'voice.webm', { type: 'audio/webm' })
    Object.defineProperty(clip, 'arrayBuffer', {
      configurable: true,
      value: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    })
    fireEvent.change(audioInput, { target: { files: [clip] } })
    await waitFor(() => expect(screen.getByRole('button', { name: '移除语音' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '收好这封信' }))

    expect(await screen.findByTestId('voice-note-player')).toBeInTheDocument()
  })

  it('keeps pet fireworks sky unobstructed, opens 8-outfit wardrobe, distinguishes Polaroid board, and drags Pixel Room items', async () => {
    await renderUnlockedVault()
    fireEvent.click(screen.getAllByRole('button', { name: '相册' })[0])
    await screen.findByTestId('gallery-view')

    // 1. Polaroid scrapbook board + wall-inline flip
    fireEvent.click(screen.getByRole('button', { name: '拍立得' }))
    expect(await screen.findByTestId('polaroid-board')).toBeInTheDocument()
    const flipAllBtn = screen.getByTestId('polaroid-flip-all')
    fireEvent.click(flipAllBtn)
    expect(flipAllBtn).toHaveTextContent('全部翻回正面')
    fireEvent.click(flipAllBtn)
    expect(flipAllBtn).toHaveTextContent('翻看全部背面')

    // 2. Unobstructed sky FX stage & 8-outfit wardrobe
    const pet = screen.getByTestId('pixel-couple-pet')
    fireEvent.click(screen.getByRole('button', { name: '打开小人儿互动菜单' }))
    const overlay = screen.getByTestId('pet-floating-overlay')
    expect(overlay.className).toContain('right-full')
    expect(overlay.className).toContain('z-20')

    fireEvent.click(screen.getByRole('button', { name: '放像素烟花' }))
    const fxStage = await screen.findByTestId('pet-fx-stage')
    expect(fxStage.className).toContain('z-30')
    expect(await screen.findByTestId('pet-fireworks')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('pet-wardrobe-toggle'))
    expect(await screen.findByTestId('pet-wardrobe-picker')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /青瓷汉服/ }))
    expect(pet.getAttribute('data-outfit')).toBe('hanfu')
    expect(localStorage.getItem('shiguang.petOutfit')).toBe('hanfu')

    // 3. Draggable furniture & couple inside Pixel Room + layout reset
    fireEvent.click(screen.getByTestId('pet-room-toggle'))
    expect(await screen.findByTestId('pixel-room-modal')).toBeInTheDocument()
    const placedLamp = screen.getByTestId('room-placed-item-lamp')
    const initialLeft = placedLamp.style.left

    fireEvent.pointerDown(placedLamp, { pointerId: 9, pointerType: 'mouse', button: 0, clientX: 60, clientY: 180 })
    fireEvent.pointerMove(window, { pointerId: 9, clientX: 210, clientY: 140 })
    fireEvent.pointerUp(window, { pointerId: 9, clientX: 210, clientY: 140 })

    expect(placedLamp.style.left).not.toBe(initialLeft)
    expect(localStorage.getItem('shiguang.roomLayout')).toContain('lamp')

    const resetBtn = await screen.findByTestId('room-reset-layout')
    fireEvent.click(resetBtn)
    expect(localStorage.getItem('shiguang.roomLayout')).toBeNull()
    expect(placedLamp.style.left).toBe(initialLeft)
    fireEvent.click(screen.getByRole('button', { name: '关闭小窝' }))
  })

  it('keeps the fixed pet and mobile navigation outside the unlock animation', async () => {
    await renderUnlockedVault()
    expect(screen.getByTestId('home-view').closest('.sg-unseal-bloom')).not.toBeNull()
    const nav = screen.getByRole('navigation', { name: '移动端主导航' })
    expect(nav.closest('.sg-unseal-bloom')).toBeNull()
    expect(screen.getByTestId('pixel-couple-pet').closest('.sg-unseal-bloom')).toBeNull()
  })

  it('exposes the full track name even when the compact player hides the label', async () => {
    await renderUnlockedVault()
    const play = screen.getByRole('button', { name: '播放钢琴曲' })
    expect(play.title).toContain('吉诺佩蒂')
    fireEvent.click(screen.getByRole('button', { name: '下一首钢琴曲' }))
    expect(play.title).toContain('夜曲')
  })

  it('can still lock the vault with the longer sync error label in the header', async () => {
    const deniedFetch = async () => Response.json({ error: 'gate' }, { status: 401 })
    await renderUnlockedVault(false, deniedFetch)
    const sync = screen.getByRole('button', { name: '云端同步与刷新' })
    await waitFor(() => expect(sync).toHaveTextContent('校验异常'))
    fireEvent.click(screen.getByRole('button', { name: '锁上' }))
    expect(await screen.findByLabelText('口令')).toBeInTheDocument()
  })

  it('opens 找不同 from both Home and Pixel Room without showing retired entries', async () => {
    await renderUnlockedVault()

    expect(screen.queryByRole('button', { name: '云鲸旅店' })).toBeNull()
    expect(screen.queryByRole('button', { name: '差一帧' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '找不同' }))
    const gameFromHome = await screen.findByTestId('frame-game')
    expect(gameFromHome.querySelector('.df-bar strong')).toHaveTextContent('找不同')
    expect(gameFromHome.querySelector('.df-intro h1')).toHaveTextContent('找不同')
    expect(gameFromHome).not.toHaveTextContent('差一帧')
    expect(gameFromHome).not.toHaveTextContent('FRAME / 02')

    fireEvent.click(screen.getByRole('button', { name: '返回拾光' }))
    expect(await screen.findByTestId('home-view')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '像素小屋' }))
    const modal = await screen.findByTestId('pixel-room-modal')
    expect(modal).not.toHaveTextContent('云鲸旅店')
    expect(modal).not.toHaveTextContent('差一帧')

    fireEvent.click(within(modal).getByRole('button', { name: '找不同' }))
    expect(await screen.findByTestId('frame-game')).toBeInTheDocument()
    expect(screen.queryByTestId('pixel-room-modal')).toBeNull()
  })
})
