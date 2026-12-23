import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { homePatch, mergeHome } from '../../vault/sharedHome'
import type { HomeChange, PartnerRole, SharedHome } from '../../vault/types'
import { PixelRoomModal, type RoomDraft } from './PixelRoomModal'

const hooks = vi.hoisted(() => ({
  vault: vi.fn(), pet: vi.fn(), open: vi.fn(), tab: vi.fn(), change: vi.fn(), toggle: vi.fn(), map: vi.fn(),
}))
vi.mock('../../darkroom/VaultBridge', () => ({ useDarkroomVault: hooks.vault }))
vi.mock('./PetContext', () => ({ usePet: hooks.pet }))
vi.mock('../theme', () => ({ useTheme: () => ({ theme:'day', sky:'noon', toggleTheme:hooks.toggle }) }))

function Room({ onClose = () => {} }: { onClose?: () => void }) {
  const [role, setRole] = useState<PartnerRole>('girl')
  const [draft, setDraft] = useState<RoomDraft>({})
  const [home, setHome] = useState<SharedHome>({ care:[], furniture:{ lamp:{ x:44, y:50, hidden:false, updatedAt:1 } } })
  hooks.pet.mockReturnValue({ role, setRole, requestOpenNote:hooks.open, setActiveTab:hooks.tab, requestFootprint:hooks.map })
  hooks.vault.mockReturnValue({
    canEdit:true, sharedHome:home,
    notes:[
      { source:'sealed', date:'2099-01-01', audioBlob:'voice', unlockAt:'2099-01-01' },
      { source:'old', date:'2020-01-01', audioBlob:'old' },
      { source:'latest', date:'2021-01-01', audioBlob:'new' },
    ],
    updateHome:async (change:HomeChange) => {
      hooks.change(change)
      const patch = homePatch(home, change, Date.now())
      if (patch) setHome(mergeHome(home, patch)!)
      return { ok: !!patch }
    },
  })
  return <PixelRoomModal open draft={draft} setDraft={setDraft} onClose={onClose}
    stats={{photos:100, notes:100, lists:100, qnaCount:100, citiesCount:100, voiceNotesCount:10}}/>
}

afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks() })

it('keeps shared positions above local preferences and only submits edited pieces after explicit save', async () => {
  localStorage.setItem('shiguang.roomLayout', JSON.stringify({lamp:{x:11,y:22}}))
  render(<Room/>)
  expect(screen.getByTestId('room-placed-item-lamp').style.left).toBe('44%')
  const windowItem = screen.getByTestId('room-placed-item-window')
  fireEvent.pointerDown(windowItem, { pointerId:1, clientX:30, clientY:40 })
  fireEvent.pointerMove(window, { pointerId:1, clientX:80, clientY:90 })
  fireEvent.pointerUp(window, { pointerId:1, clientX:80, clientY:90 })
  fireEvent.click(windowItem)
  expect(hooks.toggle).not.toHaveBeenCalled()
  expect(hooks.change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText(/保存共享布局/))
  await screen.findByText('已保存到共同小屋')
  expect(hooks.change).toHaveBeenCalledWith({type:'layout',items:{window:{x:27.6,y:43.7,hidden:false}}})
  fireEvent.pointerDown(windowItem, { pointerId:2, clientX:30, clientY:40 })
  fireEvent.pointerMove(window, { pointerId:2, clientX:32, clientY:41 })
  fireEvent.pointerUp(window, { pointerId:2 })
  fireEvent.click(windowItem)
  expect(hooks.toggle).toHaveBeenCalledOnce()
})

it('opens the newest unsealed audio letter and links the sofa and animated story', () => {
  render(<Room/>)
  fireEvent.click(screen.getByTestId('room-placed-item-gramophone'))
  expect(hooks.open).toHaveBeenCalledWith('latest')
  fireEvent.click(screen.getByTestId('room-placed-item-sofa'))
  expect(hooks.tab).toHaveBeenCalledWith('qna')
  fireEvent.click(screen.getByText('播放回忆动画'))
  expect(hooks.tab).toHaveBeenCalledWith('story')
})

it('closes the room when opening 找不同', () => {
  const onClose = vi.fn()
  render(<Room onClose={onClose}/>)
  expect(screen.queryByRole('button', { name: '云鲸旅店' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '差一帧' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '找不同' }))
  expect(hooks.tab).toHaveBeenCalledWith('frame')
  expect(onClose).toHaveBeenCalledOnce()
})

it('shares a name and daily care while allowing both partners their own turns', async () => {
  render(<Room/>)
  fireEvent.click(screen.getByText('改名'))
  fireEvent.change(screen.getByLabelText('小猫名字'), {target:{value:'栗子'}})
  fireEvent.click(screen.getByText('确定'))
  await screen.findByText('栗子')
  fireEvent.click(screen.getByText('喂食'))
  expect(await screen.findByText('✓ 喂食')).toBeDisabled()
  fireEvent.click(screen.getByText(/男生 0/))
  fireEvent.click(screen.getByText('喂食'))
  await screen.findByText(/一起照顾了 2 次/)
  expect(screen.getByText('✓ 喂食')).toBeDisabled()
  expect(hooks.change).toHaveBeenCalledTimes(3)
  expect(localStorage.length).toBe(0)
})
