import { useState } from 'react'
import type { PartnerRole } from '../../vault/types'
import { GuestFace, Icon, Lodge } from './Art'
import { blessings, buildings, facilities, guestBook, ports, relics, type Facility } from './world'
import { beds, buildIssue, careCost, crewName, delta, expense, expeditionReady, maxHP, mealCost, neighbors, offers, person,
  routes, seasonGoals, service, slots, temperament, voyage, type Command, type Inn } from './engine'

type Props = { s:Inn; act:Command }
export function Guests({s,act}:Props) {
  const full = s.booked.length >= beds(s)
  const food = s.food<=mealCost(s) && !(s.crew===7 && !s.booked.length)
  return <>
    <div className="wi-row wi-heading"><h2>今日来客</h2><span>{s.booked.length} / {beds(s)} 入住 · 余粮 {s.food-mealCost(s)}</span></div>
    <p className="wi-hint">每人一份餐食。满足偏好 +9 金币，顺路送达再得 14。</p>
    <div className="wi-guests">
      {offers(s).map(g=>{
        const inHouse=s.booked.includes(g.id)
        const bill=service(s,g,s.route)
        return <article key={g.id} className={'wi-ticket'+(inHouse?' booked':'')} data-testid={'inn-guest-'+g.id}>
          <div className="wi-row">
            <GuestFace guest={g}/>
            <div className="wi-grow"><h3>{g.name} <small>{g.job}</small></h3>
              <span className="wi-pay"><Icon name="coin" size={15}/>{bill.pay} <i>·</i> {g.temper==='loud'?'爱热闹':g.temper==='quiet'?'喜静':'随和'}</span>
            </div>
            <button className={inHouse?'wi-soft':'wi-small'} disabled={!inHouse&&(full||food)} aria-pressed={inHouse}
              aria-label={(inHouse?'取消入住':'接待')+g.name}
              onClick={()=>act(inHouse?'cancel':'book',g.id)}>{inHouse?'已入住':full?'满房':food?'缺餐':'接待'}</button>
          </div>
          <p>{g.quote}</p>
          <div className="wi-tags">
            <span className={bill.wish?'met':''}>{bill.wish?'✓ ':''}{buildings[g.want].name}</span>
            <span className={bill.arrives?'met':''}>{bill.arrives?'✓ ':'→ '}{ports[g.port].name}</span>
            {bill.atmosphere && <span className="warn">怕吵 −12</span>}
          </div>
        </article>
      })}
    </div>
    <p className="wi-hint">点「已入住」可取消。喜静旅客遇上爱热闹的邻居会少付 12 金币，剧场能隔音。</p>
  </>
}

export function Builder({s,act,slot,select}:{slot:number;select:(v:number)=>void}&Props) {
  const [moving,setMoving]=useState(false)
  const [armed,arm]=useState(false)
  const room=s.rooms[slot]
  const [pick,setPick]=useState<Facility>('kitchen')
  const kind=room?.kind??pick
  const spec=buildings[kind]
  const price=expense(kind,!!room)
  const issue=buildIssue(s,slot,kind,!!room)
  const removable=!!room&&(room.kind!=='cabin'||beds(s)-1-room.level>=Math.max(2,s.booked.length))
  return <>
    <div className="wi-row wi-heading"><h2>鲸背营造</h2><span>上下左右相邻可联动</span></div>
    <div className="wi-floor">
      {s.rooms.map((r,i)=><button key={i} className={i===slot?'chosen':''} aria-pressed={slot===i}
        aria-label={slots[i]+(r?buildings[r.kind].name:'空位')} onClick={()=>{
          if(moving && i!==slot) act('move',slot,i)
          select(i);setMoving(false);arm(false)
        }}>
        {r?<svg viewBox="0 0 120 110" aria-hidden><Lodge kind={r.kind} upgraded={r.level===2}/></svg>:<Icon name="plus"/>}
        <span>{r?buildings[r.kind].name+(r.level===2?' II':''):slots[i]+'空位'}</span>
      </button>)}
    </div>
    {moving&&<p className="wi-tip">再点上方格子，和目标位置互换。点原位取消。</p>}
    {!room && <div className="wi-choice">
      {facilities.map(k=><button key={k} aria-pressed={pick===k} onClick={()=>setPick(k)}>{buildings[k].name}</button>)}
    </div>}
    <section className="wi-paper">
      <div className="wi-row"><h3>{spec.name}{room?' · '+(room.level===2?'二级':'一级'):''}</h3><span>{slots[slot]}</span></div>
      <p>{spec.effect}</p><p>升级 · {spec.plus}</p>
      <p>相邻 · {neighbors(slot).map(i=>s.rooms[i]).map(r=>r?buildings[r.kind].name:'空地').join('、')}</p>
      {room?.level!==2 && <button className="wi-main" disabled={!!issue}
        onClick={()=>act(room?'upgrade':'build',slot,kind)}>{room?'升级':'建造'} · {price.gold} 金币 + {price.wood} 漂木</button>}
      {issue && room?.level!==2 && <p className="wi-warn">{issue}</p>}
      {room && <div className="wi-row wi-mt">
        <button className="wi-soft" onClick={()=>{setMoving(!moving);arm(false)}}>{moving?'取消移动':'移动 / 互换'}</button>
        <button className="wi-link" disabled={!removable} onClick={()=>{if(armed){act('remove',slot,kind);arm(false)}else arm(true)}}>
          {removable?armed?'确认拆除（返还六成）':'拆除':'至少保留所需床位'}</button>
      </div>}
    </section>
    <Market s={s} act={act}/>
  </>
}

export function Market({s,act}:Props) {
  const left=3-s.taken.filter(t=>t==='buy').length
  return <section className="wi-paper">
    <div className="wi-row"><h3>码头商店</h3><span>今日还可买 {left} 次</span></div>
    <div className="wi-row wi-mt">{(['food','wood'] as const).map(r=><button key={r} className="wi-soft wi-grow"
      disabled={!left||s.gold<12} onClick={()=>act('buy',r)}>{r==='food'?'食材 ×3':'漂木 ×2'} · 12 金币</button>)}</div>
  </section>
}

export function Routes({s,act}:{s:Inn;act:Command}) {
  return <>
    <div className="wi-row wi-heading"><h2>航线图</h2><span>{s.visited.length} / 7 已到访</span></div>
    <p className="wi-hint">点岛屿向搭档提议航线。「启航」时才会结算房费和补给。</p>
    {routes(s).map(id=>{
      const p=ports[id], v=voyage(s,id)
      return <button key={id} className={'wi-route'+(s.route===id?' chosen':'')} aria-pressed={s.route===id} data-testid={'route-'+id}
        onClick={()=>{if(s.route!==id) act('pin',id)}}>
        <span className="wi-land" style={{background:'linear-gradient('+p.sky.join(',')+')'}}>
          <svg viewBox="0 0 84 72" aria-hidden>
            <circle cx="59" cy="15" r="10" fill="#ffebb0"/>
            <path fill="#475871" d="M4 42h76L60 55l-19 12-17-9Z"/>
            <path fill="#71888a" d="M15 46h34l-9 18Z"/>
            <path fill="#4b8d72" d="m4 42 26-31 13 13 8-7 29 25-40 7Z"/>
            <path d="m16 28 14-17 13 13-10-1-3 5-4-3Z" fill="#fff2c6"/>
            <path d="M47 40V30h14v11Z" fill="#ffda8e"/><path fill="#b45347" d="m44 30 10-9 10 9Z"/>
          </svg>
        </span>
        <span className="wi-grow"><strong>{p.name} <small>{p.weather}{s.visited.includes(id)?'':' · 首访 +2★'}</small></strong>
          <span className="wi-route-cost">体力 −{v.cost} · 食材 +{p.food} · 木 +{p.wood}</span>
          <span className="wi-hint">{v.passengers.some(x=>x.arrives)?'同行 · '+s.booked.filter(i=>guestBook[i].port===id).map(i=>guestBook[i].name).join('、'):p.subtitle}</span>
        </span>
        <span className="wi-route-income"><Icon name="coin" size={16}/>+{v.income}</span>
      </button>
    })}
    {s.route>=0 && <Bill s={s} />}
    <p className="wi-hint">第三栋设施起每栋增加 2 点航耗。观测台提供额外航线，云鲸会在每次抵达后休息。</p>
  </>
}

export function Bill({s}:{s:Inn}) {
  const v=voyage(s,s.route)
  return <section className="wi-paper">
    <div className="wi-row"><h3>{ports[s.port].name} → {ports[s.route].name}</h3><span>{s.booked.length} 位旅客</span></div>
    <p>付出 {v.meal} 食材、{v.cost} 体力 · 抵达后恢复 {v.restore} 体力</p>
    <p>本趟净收支 · 金币 +{v.income}，食材 {delta(v.food)}，漂木 +{v.wood}。</p>
    {v.show>0 && <p>已含演出收入 {v.show} 金币</p>}
    {v.duet && <p>两人共同经营 · 已含 10 金币和 1 星光</p>}
    {v.reason&&<p className="wi-warn">{v.reason}</p>}
  </section>
}

export function WhaleCare({s,role,act}:Props&{role:PartnerRole}) {
  const [name,setName]=useState(s.name)
  const done=s.taken.includes('care/'+role)
  const rest=s.taken.includes('rest')
  return <>
    <div className="wi-row wi-heading"><h2>{s.name}</h2><span>亲密 {s.bond} · {temperament(s)}</span></div>
    <section className="wi-paper">
      <div className="wi-row"><b>体力 {s.hp} / {maxHP(s)}</b><span>{done?'今天已照料':'每人每天一次'}</span></div>
      <div className="wi-bar"><i style={{width:s.hp/maxHP(s)*100+'%'}}/></div>
      <div className="wi-row">
        <button className="wi-soft wi-grow" disabled={done||!!careCost(s)} onClick={()=>act('care','food')}>喂蜜橘 · 食材 −1</button>
        <button className="wi-soft wi-grow" disabled={done} onClick={()=>act('care','song')}>哼歌 · 体力 +11</button>
      </div>
      <p>{!done && careCost(s) ? careCost(s)+'。':''}喂食恢复 {24+(s.crew===10?12:0)+(temperament(s)==='贪吃'?5:0)} 体力。亲密达到 5 后，常喂食会多恢复 5，常哼歌能让远航少用 5 体力。</p>
      {s.hp<45&&<button disabled={rest} className="wi-main" onClick={()=>act('rest',0)}>靠港休整 · 体力 +55，花费 {Math.min(8,s.gold)} 金币</button>}
      <form className="wi-row wi-mt" onSubmit={e=>{e.preventDefault();act('name',name.trim())}}>
        <input value={name} maxLength={8} aria-label="云鲸名字" onChange={e=>setName(e.target.value)} />
        <button type="submit" className="wi-small" disabled={!name.trim()||name.trim()===s.name}>取名</button>
      </form>
    </section>
    <Market s={s} act={act}/>
    <section className="wi-paper">
      <h3>领班 · {crewName(s)}</h3>
      <p>同一位旅客接待满两次后，可花 25 金币聘请。新领班会替换原领班，不占床位。</p>
      {guestBook.filter(g=>s.hosted[g.id]||s.crew===g.id).map(g=><div key={g.id} className="wi-row wi-mt">
        <GuestFace guest={g}/><span className="wi-grow"><b>{g.name} · {s.hosted[g.id]} 次</b><small>{g.skill}</small></span>
        <button className="wi-soft" disabled={s.hosted[g.id]<2||s.gold<25||s.crew===g.id||s.booked.includes(g.id)}
          onClick={()=>act('hire',g.id)}>{s.crew===g.id?'在职':s.booked.includes(g.id)?'住店中':'聘请'}</button>
      </div>)}
    </section>
  </>
}

export function Journal({s,act}: Props) {
  return <>
    <div className="wi-row wi-heading"><h2>航海手账</h2><span>奖章 {s.medals} · 共接待 {s.totalGuests} 人</span></div>
    <section className="wi-paper">
      <h3>{s.relics.length===7?'七岛大旅店 · 全部珍宝已收齐':'群岛珍宝 · '+s.relics.length+' / 7'}</h3>
      <p>抵达各岛后，满足当地委托。每件珍宝会带来永久加成。</p>
      {relics.map((relic,i)=><details key={relic.name} open={i===s.port||undefined} className="wi-relic">
        <summary>{s.relics.includes(i)?'★ ':i===s.port?'在港 · ':''}{ports[i].name} · {relic.name}</summary>
        <p>{relic.gift}</p>
        {s.relics.includes(i)?<p>{relic.ending}</p>:<>
          <p>{relic.clue}<br/>{relic.need} · {relic.cost} 金币</p>
          {s.port===i && <button className="wi-soft" onClick={()=>act('explore',i)}
            disabled={!expeditionReady(s)||s.gold<relic.cost}>{relic.place}</button>}
        </>}
      </details>)}
    </section>
    <section className="wi-paper">
      <h3>七日委托</h3>
      <p>每季末按完成数授勋，完成任意两项可选一件永久礼物。</p>
      {seasonGoals(s).map(g=><div key={g.label}>
        <div className="wi-row"><span>{g.label}</span><b>{g.n} / {g.goal}</b></div>
        <div className="wi-bar"><i style={{width:Math.min(100,g.n/g.goal*100)+'%'}}/></div>
      </div>)}
      {blessings.map((gift,i)=><div key={i} className="wi-row wi-mt"><span><b>{gift.name} · {s.perks[i]} 级</b><small>{gift.effect}</small></span>
        <button className="wi-soft" disabled={!s.gifts||s.perks[i]>=3} onClick={()=>act('perk',i)}>{s.perks[i]>=3?'满级':'领取'}</button></div>)}
    </section>
    <section className="wi-paper">
      <h3>航印 · {s.visited.length} / {ports.length}</h3>
      <div className="wi-stamps">{ports.map((p,i)=><span className={s.visited.includes(i)?'stamped':''} key={p.name}>{p.name}</span>)}</div>
      <p>建观测台或聘请北辰可探访沉星遗迹。到访 4 座岛、亲密达到 12 后，可以发现月桂王国。</p>
    </section>
    <section className="wi-paper">
      <h3>双人值班簿</h3>
      {!s.log.length && <p>两位店主的行动会写在这里。</p>}
      {s.log.map((entry,i)=><p key={i} className={entry.skipped?'wi-warn':''}>第 {entry.day} 日 · {person(entry.role)}{entry.text}</p>)}
    </section>
  </>
}
