// Existing gameplay tests measure precise timestamps from the first deal.
// Complete an actual dealer draw before starting their simulated clocks.
import { revealMs } from '../mahjong/dealer.ts'
import type { Session } from '../mahjong/protocol.ts'
import { RoomService } from './rooms.ts'

export function seatedFixture() {
  const service = new RoomService(i=>i===0?[6,6]:[2,3])
  let offset=0
  const request=(input:unknown,time:number)=>service.request(input,offset+time)
  function open(players:Session[],time:number,version:number,leadIn=0) {
    const host=players[0]
    const draw=request({...host,op:'start',version,leadIn},time).room!.draw!
    for (const seat of players) request({...seat,op:'roll',id:draw.id,round:1},time)
    if (players.length<4) {
      offset+=1600
      request({...host,op:'poll'},time)
    }
    offset+=revealMs
    return request({...host,op:'poll'},time).room!
  }
  return {request,open}
}
