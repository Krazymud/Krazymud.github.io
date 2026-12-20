// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { mergeWhaleLog, rebaseWhaleLog, type WhaleEvent } from '../../vault/whaleLog'
import { course, pass } from './Flight'
import { beds, careCost, expeditionReady, links, maxHP, mealCost, night, offers, openInn, play, routes, service, voyage } from './engine'
import { guestBook, ports, relics } from './world'

function run() {
  let events: WhaleEvent[]=[]
  let s=openInn()
  function move(kind:string,target:string|number,value?:string|number,role:'girl'|'boy'='girl'){
    const seq=events.length+1
    events.push({kind,day:s.day,arrival:s.arrival,target:String(target),value:value===undefined?undefined:String(value),role,id:'m'+seq,seq})
    s=play(events)
    return s
  }
  return {move,events,get s(){return s}}
}
describe('cloud whale inn',()=>{
  it('settles a joint journey once, even after retries and simultaneous sailing',()=>{
    const g=run()
    g.move('book',1)
    g.move('book',0,undefined,'boy')
    g.move('book',5)
    expect(g.s.booked).toEqual([1,0])
    expect(g.s.log[0].skipped).toBe(true)
    g.move('build',3,'kitchen')
    g.move('pin',1)
    const projected=voyage(g.s,1)
    expect(projected.duet).toBe(true)
    const previous=g.s.gold
    const settled=g.move('sail',1,0)
    expect(settled.gold).toBe(previous+projected.income)
    const competing=[{...g.events.at(-1)!,role:'boy' as const,id:'z'}]
    expect(play(mergeWhaleLog([...g.events,...g.events],competing))).toEqual(settled)
    expect(settled.totalGuests).toBe(2)
  })

  it('does not rewrite a settled trip with a delayed guest or apply an edit from a different island',()=>{
    const online=run()
    online.move('book',0)
    const published=online.move('sail',1,0)
    const late=run()
    late.move('book',5)
    late.move('sail',3,0)
    late.move('name','from a different leg')
    const incoming=late.events.map(e=>({...e,id:e.id+'other'}))
    const result=play(rebaseWhaleLog(online.events,incoming))
    expect(result.last).toEqual(published.last)
    expect(result.day).toBe(2)
    expect(result.name).toBe(published.name)
    expect(result.log[0].skipped).toBe(true)
  })

  it('reserves meals, keeps a cabin and makes layout and guest pairing matter',()=>{
    const g=run()
    g.move('remove',4,'cabin')
    expect(beds(g.s)).toBe(2)
    g.move('build',3,'kitchen')
    g.move('book',1)
    const before=voyage(g.s,1)
    g.move('move',3,0)
    expect(links(g.s,'cabin','kitchen')).toBe(0)
    expect(voyage(g.s,1).income).toBe(before.income-6)
    expect(careCost({...g.s,food:1})).toBeTruthy()
    const s={...g.s,booked:[0,3]}
    expect(service(s,guestBook[0],1).atmosphere).toBe(true)
    s.rooms[3]={kind:'stage',level:1}
    expect(service(s,guestBook[0],1).atmosphere).toBe(false)
  })

  it('shares decisions and limits each keeper to one expedition payout and care action per day',()=>{
    const g=run()
    g.move('choice',0,0)
    const {wood,food}=g.s
    g.move('choice',0,1, 'boy')
    g.move('collect',19)
    expect([g.s.wood,g.s.food]).toEqual([wood,food])
    const one=g.move('collect',12)
    g.move('collect',18)
    expect(g.s.gold).toBe(one.gold)
    g.move('collect',4,undefined,'boy')
    expect(g.s.gold).toBe(one.gold+8)
    g.move('care','song')
    g.move('care','song')
    expect(g.s.bond).toBe(3)
    g.move('care','song',undefined,'boy')
    expect(g.s.bond).toBe(6)
  })

  it('has a recovery route even with no money, energy or food',()=>{
    const s={...openInn(),gold:0,hp:0,food:0}
    expect(routes(s).every(p=>voyage(s,p).reason)).toBe(true)
    expect(routes(s).some(p=>!voyage({...s,hp:55},p).reason)).toBe(true)
    const g=run()
    for(let day=1;day<=70;day++){
      expect(g.s.day).toBe(day)
      if(g.s.hp<45)g.move('rest',0)
      const port=routes(g.s).find(p=>!voyage(g.s,p).reason)!
      g.move('sail',port,g.s.port)
      expect(g.s.hp).toBeGreaterThanOrEqual(0)
    }
  })

  it('offers a playable route to all seven relics with seasonal settlement and no real-time waiting',()=>{
    const g=run()
    const plan=['cabin','kitchen','garden','spa','scope','stage'] as const
    const positions=[4,3,1,0,2,5]
    for(let day=1;day<=84;day++){
      expect(g.s.day).toBe(day)
      expect(night(g.s)).toBe((day-1)%7+1)
      g.move('collect',13)
      if(!careCost(g.s))g.move('care','food')
      else g.move('care','song')
      if(g.s.hp<45)g.move('rest',0)
      if(day===1)g.move('choice',0,0)
      if(g.s.crew===-1){
        const eligible=g.s.hosted.findIndex(n=>n>=2)
        if(eligible!==-1)g.move('hire',eligible)
      }
      for(const [i,k] of plan.entries())if(!g.s.rooms[positions[i]])g.move('build',positions[i],k)
      for(const [pos,k] of [[4,'cabin'],[2,'scope']] as const)if(g.s.rooms[pos]?.level===1)g.move('upgrade',pos,k)
      // Add a fourth bed for the royal banquet, then rebuild as needed.
      if(g.s.port===6 && beds(g.s)<4){
        if(g.s.rooms[3]?.kind==='kitchen')g.move('remove',3,'kitchen')
        if(!g.s.rooms[3])g.move('build',3,'cabin')
      }
      if(g.s.gifts)g.move('perk',g.s.perks.findIndex(n=>n<3))
      const people=offers(g.s).sort((a,b)=>Number(b.temper==='loud')-Number(a.temper==='loud'))
      for(const p of people)if(g.s.booked.length<beds(g.s))g.move('book',p.id)
      expect(g.s.food).toBeGreaterThanOrEqual(mealCost(g.s))
      if(!g.s.relics.includes(g.s.port) && expeditionReady(g.s) && g.s.gold>=relics[g.s.port].cost)g.move('explore',g.s.port)
      const paths=routes(g.s).filter(p=>!voyage(g.s,p).reason)
      expect(paths.length).toBeGreaterThan(0)
      const next=paths.find(p=>!g.s.visited.includes(p))??paths.find(p=>!g.s.relics.includes(p))??paths[day%paths.length]
      g.move('sail',next,g.s.port)
      expect(Math.min(g.s.gold,g.s.food,g.s.wood,g.s.hp)).toBeGreaterThanOrEqual(0)
      expect(g.s.hp).toBeLessThanOrEqual(maxHP(g.s))
      if(g.s.relics.length===ports.length && day>=21) break
    }
    expect(g.s.visited.slice().sort()).toEqual([0,1,2,3,4,5,6])
    expect(g.s.relics.slice().sort()).toEqual([0,1,2,3,4,5,6])
    expect(g.s.voyages).toBeGreaterThanOrEqual(3)
    expect(g.s.medals).toBeGreaterThan(0)
    expect(play(g.events.slice().reverse())).toEqual(g.s)
  },15000)

  it('runs a deterministic flight with 18 stars and 6 avoidable storms',()=>{
    const route=course(1)
    expect(route).toEqual(course(1))
    expect(route).not.toEqual(course(2))
    expect(route.filter(i=>i.type==='star')).toHaveLength(18)
    expect(route.reduce((n,item)=>pass(item,item.type==='star'?item.y:330-item.y>48?330:25,n),0)).toBe(18)
    expect(pass(route[2],route[2].y,1)).toBe(0)
  })
})
