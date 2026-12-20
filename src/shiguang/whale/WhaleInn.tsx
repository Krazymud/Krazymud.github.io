import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { WhaleGame } from './WhaleGame'

export default function WhaleInn() {
  const vault=useDarkroomVault()
  const pet=usePet()
  return <WhaleGame log={vault.whaleLog} role={pet.role} setRole={pet.setRole}
    commit={vault.playWhale} busy={vault.loading||vault.syncing} editable={vault.canEdit}
    sync={vault.tokenError?'重新验证口令':vault.unsynced?'待同步':vault.syncUnavailable?'暂时离线':vault.syncing?'同步中':'已同步'}
    retry={vault.retrySync} home={()=>pet.setActiveTab('home')} lock={vault.lock}/>
}
