import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { FrameGame } from './FrameGame'

export default function FrameView(){
  const vault=useDarkroomVault()
  const pet=usePet()
  return <FrameGame log={vault.frameLog} role={pet.role} setRole={pet.setRole} commit={vault.postFrame}
    canWrite={vault.canEdit} synced={!vault.tokenError&&!vault.syncUnavailable&&!vault.unsynced}
    poll={vault.pollFrames} retry={vault.retrySync} home={()=>pet.setActiveTab('home')} lock={vault.lock}/>
}
