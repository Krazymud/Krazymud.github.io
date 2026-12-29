import assert from 'node:assert/strict'
import { RoomService } from '../../mahjong-server/rooms.ts'

// Fixed point totals only for local checks that specifically exercise a
// host's first turn. The normal server and players never receive this hook.
export const firstSeatWins = () => new RoomService(i=>i===0?[6,6]:[i,2])

// Press each eligible player's actual button. Repeated ties are valid.
export async function chooseDealer(...players) {
  await Promise.all(players.map(async p=>{
    let previous=0
    while(true){
      await p.waitForFunction(round=>{
        const d=document.querySelector('.dealer-screen')
        return !!document.querySelector('.table') || (Number(d?.dataset.round)>round && d?.querySelector('.dealer-trigger:enabled'))
      },previous,{timeout:22000})
      if (await p.locator('.table').count()) break
      previous=Number(await p.locator('.dealer-screen').getAttribute('data-round'))
      await p.getByRole('button',{name:'摇骰子',exact:true}).click()
    }
    assert(previous>0,'A new table needs a manual first roll')
  }))
}

// Check the public result and the player's current wind independently of
// the rules module. Do not assume that the next East is one seat further on.
export async function checkSuccession(p,you,finished=false) {
  const wind=await p.locator('.command-row .portrait b').first().textContent()
  const offset='东南西北'.indexOf(wind)
  assert(offset>=0)
  const dealer=(you-offset+4)%4
  const winner=p.locator('.result tr[data-winner=true]')
  const marked=p.locator('.result .next-dealer')
  if (finished) {
    assert.equal(await marked.count(),0)
    return null
  }
  const drawn=await winner.count()===0
  if(drawn)assert.equal((await p.locator('.win-heading span').textContent()).trim(),'流局')
  const expected=drawn?dealer:Number(await winner.getAttribute('data-seat'))
  assert.equal(await marked.count(),1)
  assert.equal(await marked.evaluate(el=>Number(el.closest('tr').dataset.seat)),expected)
  assert.equal(await marked.textContent(),dealer===expected?'连庄':'接庄')
  return expected
}

export async function checkOpeningSeat(p,you,dealer) {
  const wind='东南西北'[(you-dealer+4)%4]
  assert.equal(await p.locator('.command-row .portrait b').first().textContent(),wind)
  assert.equal(await p.locator('.hand-tile').count(),you===dealer?14:13)
}

// Practice can now start on any seat. Let the bots play and pass optional
// claims until the human player holds a full hand of fourteen tiles.
export async function humanTurn(p) {
  await p.locator('.hand-tile').first().waitFor({timeout:16500})
  for(let i=0;i<7;i++){
    await p.waitForFunction(()=>document.querySelector('.hint,.calls,.result'),null,{timeout:8000})
    if(await p.locator('.hint').count()){
      await p.waitForFunction(()=>{
        const c=document.querySelector('.physical-table')
        return !c || !c.dataset.moving || c.dataset.moving==='0'
      })
      assert.equal(await p.locator('.hand-tile').count(),14)
      return
    }
    await p.getByRole('button',{name:'过',exact:true}).click()
    const confirm=p.getByText('再按一次放弃胡牌')
    if(await confirm.count())await p.getByRole('button',{name:'过',exact:true}).click()
  }
  throw Error('No first draw for the human player')
}
