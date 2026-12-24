import { useDarkroomVault } from '../../darkroom/VaultBridge'
import { usePet } from '../pet/PetContext'
import { MahjongGame } from './MahjongGame'

export default function MahjongView(){
  const vault=useDarkroomVault()
  const pet=usePet()
  return <MahjongGame io={vault.table} network preferred={pet.role==='girl'?0:1}
    sharedOutfit={vault.sharedHome?.outfit?.value}
    lock={vault.lock} back={()=>pet.setActiveTab('home')}/>
}
