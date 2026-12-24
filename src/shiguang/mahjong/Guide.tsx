import { useLayoutEffect, useRef, useState } from 'react'
import { choices, isTurn, type Round } from './engine'
import { catalogue, examples, guideFans, lesson, outsider, practiceFaces, practiceWaits,
  rateText, scoreExample, waitNames, type Example } from './lessons'
import { OPPONENTS } from './opponents'
import { GUARD_WIN, KONG_POINTS, LIMIT, nameOf, type Face, type Seat } from './rules'
import { ScoreMath } from './Scoring'
import { Piece, Sample } from './Tiles'

type Tab='新手教程'|'牌桌规则'|'番型图鉴'|'怎么算分'
const tabs:Tab[]=['新手教程','牌桌规则','番型图鉴','怎么算分']

function HandGroups({groups}:{groups: Face[][]}){
  return <div className="mj-teach-groups">{groups.map((faces,i)=>
    <Sample key={i} faces={faces}/>)}</div>
}

function ExampleScore({sample}:{sample:Example}){
  const [self,setSelf]=useState(true)
  const {win,kong}=scoreExample(sample,self)
  return <section className="mj-example" data-testid="mj-example">
    <div className="mj-lesson-felt">
      <HandGroups groups={sample.groups}/>
    </div>
    <p>{sample.note}</p>
    {sample.bonus==='杠上花'?<p>补摸胡牌也算自摸，翻完倍再加 1 分。</p>:
      <div className="mj-method" role="group" aria-label="最后一张怎么来的">
        <button aria-pressed={!self} onClick={()=>setSelf(false)}>对方打出 · 接炮</button>
        <button aria-pressed={self} onClick={()=>setSelf(true)}>自己摸到 · 自摸</button>
      </div>}
    <div aria-live="polite">
      <ScoreMath value={win}/>
      <div className="mj-example-total">
        <span>{kong?'胡牌 '+win.points+' 分 ＋ 暗杠 '+kong+' 分':'这一手得分'}</span>
        <strong>{win.points+kong} 分</strong>
      </div>
    </div>
  </section>
}

// Let a learner look up a rule mid-exercise without losing correct answers.
function useProgress(){
  const [step,to]=useState(0)
  const [picked,pick]=useState<Face[]>([])
  const [comment,say]=useState('')
  return {step,to,picked,pick,comment,say}
}

function Lesson({open,progress}:{open:(tab:Tab)=>void;progress:ReturnType<typeof useProgress>}){
  const {step,to,picked,pick,comment,say}=progress
  const lessonRef=useRef<HTMLDivElement>(null)
  const ready=picked.length===practiceWaits.length
  useLayoutEffect(()=>{
    const body=lessonRef.current?.closest('.mj-sheet-body')
    if(body)body.scrollTop=0
  },[step])
  useLayoutEffect(()=>{
    if(comment||ready)lessonRef.current?.querySelector<HTMLElement>('.mj-coach, .mj-advance')?.scrollIntoView?.({block:'nearest'})
  },[comment,ready])
  function go(next:number){say('');pick([]);to(next)}
  function discard(f:Face){
    if(f===outsider)return go(2)
    say(f===0||f===4?'这三张已经凑成一组，先留下。找找手里单独的那张条子。':
      '这两张可以留作一对。看看哪张既没同伴，也连不上别的牌。')
  }
  function guess(f:Face){
    if(!practiceWaits.some(w=>w.face===f)){say('这里没有能和它凑成一组的牌。看看手里的两对，补哪一对都行。');return}
    if(picked.includes(f))return
    pick([...picked,f])
    say(picked.length+1===practiceWaits.length?'':'找对了一种！哪一对也能变成三张？')
  }
  return <div className="mj-lesson" ref={lessonRef}>
    <div className="mj-step-strip" aria-label={'第 '+(step+1)+' 步，共 4 步'}>
      {['碰牌','出牌','听牌','胡牌算分'].map((text,i)=>
        <span key={text} aria-current={i===step?'step':undefined} className={i<step?'complete':''}>{i+1} {text}</span>)}
    </div>
    {step===0&&<>
      <h3>先学最常见的胡法，四组加一对</h3>
      <p>同一门里，连续三个数字叫<strong>顺子</strong>。三张一样叫<strong>刻子</strong>。它们都能算一组。最后留的一对叫<strong>将</strong>。</p>
      <div className="mj-starters">
        {[[0,1,2],[4,4,4],[31,31]].map((faces,i)=><div key={i}><Sample faces={faces}/>
          <b>{['顺子','刻子','对子'][i]}</b><small>{['一二三万','三张五万','两张红中'][i]}</small>
        </div>)}
      </div>
      <h3>对方打出东风，试着碰一次</h3>
      <p>你手里有两张东风。点「碰」，把三张东风摆到桌上，这就凑好了一组。</p>
      <div className="mj-lesson-felt mj-join">
        <div><small>你手里</small><Sample faces={[27,27]}/></div>
        <b>＋</b><div><small>对方打出</small><Sample faces={[27]}/></div>
      </div>
      <div className="mj-teach-choices">
        <button onClick={()=>say('选「过」也行，接下来自己摸。这次先试试「碰」。')}>过</button>
        <button className="answer" onClick={()=>go(1)}>碰东风</button>
      </div>
    </>}
    {step===1&&<>
      <h3>碰完不摸牌，直接打一张</h3>
      <p>三张东风已摆好。剩下的手牌里有两组、两对和一张单牌。<strong>点一下那张单牌</strong>，试着把它打出去。</p>
      <div className="mj-lesson-felt">
        <div className="mj-claimed"><Sample faces={[27,27,27]}/> 已碰东风</div>
        <div className="mj-touch-rack">
          {[...practiceFaces,outsider].sort((a,b)=>a-b).map((f,i)=><button key={i} onClick={()=>discard(f)}
            aria-label={'打出'+nameOf(f)}><Piece f={f} small/></button>)}
        </div>
      </div>
      <p className="mj-fine">三张一万、三张五万都已成组。九万和红中也都有伴。</p>
    </>}
    {step===2&&<>
      <h3>只差一张就能胡，叫做「听牌」</h3>
      <p>七条已打出。东风、一万、五万各有三张。再把剩下两对中的一对凑成三张，另一对就能做将。</p>
      <div className="mj-lesson-felt">
        <HandGroups groups={[[27,27,27],[0,0,0],[4,4,4]]}/>
        <div className="mj-join"><Sample faces={[8,8]}/><Sample faces={[31,31]}/></div>
      </div>
      <p><strong>哪两种牌能让你胡？</strong> 把它们都点出来。</p>
      <div className="mj-teach-choices guesses">
        {[8,15,31].map(f=><button key={f} aria-pressed={picked.includes(f)} disabled={ready} onClick={()=>guess(f)}>
          <Piece small f={f}/>{nameOf(f)}</button>)}
      </div>
      {ready&&<div aria-live="polite">
        <p>答对了，你听的是{waitNames}。现在你自己摸到了红中，三张红中凑成第四组，九万做将。</p>
        <button className="mj-advance" onClick={()=>go(3)}>自摸红中，看看得几分</button>
      </div>}
    </>}
    {step===3&&<>
      <h3>胡了！为什么能翻两次？</h3>
      <p>有两个条件各加 1 番，也就是从 1 分翻到 2 分，再翻到 4 分。试着切换下面两种胡法。</p>
      <ExampleScore sample={lesson}/>
      <p>同样一副牌，对方打出红中叫接炮，拿 4 分。自己摸到红中叫自摸，拿 5 分。</p>
      <button className="mj-advance" onClick={()=>open('怎么算分')}>试算清一色、开杠和封顶</button>
    </>}
    {comment&&<div role="status" className="mj-coach">{comment}</div>}
    <div className="mj-lesson-foot">
      {step>0&&<button onClick={()=>go(step-1)}>上一步</button>}
      <span>教学牌例，不影响当前对局</span>
      {step>0&&<button onClick={()=>go(0)}>重来</button>}
    </div>
  </div>
}

function Basics({open}:{open:(tab:Tab)=>void}){
  return <div className="mj-basics">
    <h3>一场打四局，最后比总分</h3>
    <p>两个人轮流坐庄，各当两次庄家。谁得分就给谁加分，对方不用扣分。四局总分高的人赢；若四局打完恰好平分，双方可以选择加赛一局<strong>决胜局</strong>。</p>
    <div className="mj-key-rule">能碰、能杠，不能吃。不用定缺，胡牌时万、筒、条三门都有也行。</div>
    <h3>第一局怎么打？</h3>
    <ol className="mj-sequence">
      <li><strong>认牌。</strong>万、筒、条各有一到九，叫数牌。东南西北中发白叫字牌。每种四张，共 136 张。</li>
      <li><strong>选换牌。</strong>庄家 14 张，另一人 13 张。第一次玩可以点「原手不换」，两边都保留原牌。都想换，就各选同一门的三张互换，比如一万、五万、八万。换牌时七种字牌算一门。</li>
      <li><strong>摸一张，打一张。</strong>庄家先打。之后轮流摸打，系统帮你摸。轻点、横向滑选或长按放大看牌，再点同一张、按出牌或向上推入桌心出牌（拖回原位可撤回）。</li>
      <li><strong>凑齐就胡。</strong>顺子、刻子、杠各算一组。凑齐四组，再配两张相同的牌做「将」就能胡。七对、十三幺另有胡法。这桌 0 番也能胡。</li>
    </ol>
    <details><summary>怎么认顺子、刻子和将？</summary>
      <p>顺子是同一门的三个连续数字，比如一二三万。刻子是三张一样，比如三个五万。将是一对，比如两张红中。</p>
      <div className="mj-lesson-felt"><HandGroups groups={[[0,1,2],[4,4,4],[31,31]]}/></div>
      <p>东南西北和中发白都不能连成顺子。四张一样开成杠，也只算一组。</p>
    </details>
    <details><summary>对方打牌后，什么时候碰、杠、胡？</summary>
      <p><b>碰</b>　手里有两张相同的，拿对方打的第三张。三张亮出来，接着直接出牌。</p>
      <p><b>明杠</b>　手里已有三张相同的，对方打出第四张，可以凑四张开杠。先从牌尾补摸一张，再出牌或胡。</p>
      <p><b>胡</b>　对方打的牌刚好让你胡，你叫「接炮」，对方叫「点炮」。自己摸到能胡的牌，叫「自摸」。</p>
      <p><b>过</b>　放弃这次机会，通常轮到你摸牌。有人补杠时你选「过」，是对方继续补摸。</p>
      <p>比如你有二、三筒，对方打四筒，你不能吃来凑顺子。但如果它正好能让你胡，就可以接炮。</p>
    </details>
    <details><summary>明杠、暗杠和补杠怎么区分？</summary>
      <p><b>明杠加 {KONG_POINTS.明杠} 分。</b>手里有三张五筒，对方打出第四张，你拿来开杠。</p>
      <p><b>暗杠加 {KONG_POINTS.暗杠} 分。</b>四张五筒全在自己手里，一起开杠。</p>
      <p><b>补杠加 {KONG_POINTS.补杠} 分。</b>已经碰了五筒，再从手里拿第四张加上去。</p>
      <p>开杠成功就拿分，再从牌尾补摸一张。以后即使没胡，杠分也保留。</p>
      <p>只有补杠可以被抢。比如你想补杠五筒，对方等的就是五筒。对方选胡，你这次杠不成立，拿不到这笔杠分。</p>
    </details>
    <details><summary>听牌、牌河和「最多剩几张」怎么看？</summary>
      <p>只差一张就能胡，叫「听牌」或「下叫」。可以胡的那些牌，叫「听口」。牌桌中间没摸完的牌叫牌墙，打出的牌按顺序摆在牌河里。</p>
      <p>比如你听九万，自己有两张，桌上还看得到一张。四张减去三张，最多还剩一张。它可能在对方手里，牌墙里也可能已经没有了。</p>
    </details>
    <details><summary>先胡就结束吗？六巡追胡怎么玩？</summary>
      <p><b>先记分。</b>第一个胡的人先拿分，取下胡进来的那张，亮出其余手牌，成为守方。对方可以「收桌」结束这一局，或花一枚追胡签继续打。每人四局合计只有一枚，用不完也不带到下一场。</p>
      <p><b>六盏灯逐巡熄灭。</b>一巡就是两人各行动一次。追方先摸，桌面上方会亮起六盏追胡灯，每走完一巡熄灭一盏，到第六巡最后一盏灯亮红提示「最后一巡」。碰后出牌算一次，杠后补摸不多占一次。守方的手牌一直公开，也可以换想胡的牌。</p>
      <p><b>公开分差提示。</b>追胡抉择与进行期间，牌桌只根据公开总分自动算出追平和反超所需分数，方便判断冲大牌还是稳收桌。</p>
      <p><b>谁先再胡就结束。</b>追方照常算分，守方再胡固定加 {GUARD_WIN} 分。之前的胡分和杠分都保留，两人都没再胡就不再加胡分。</p>
      <div className="mj-chase-example">
        <strong>假设对方先得 3 分，你还没得分</strong>
        <span>你选收桌，保留追胡签<b>你 0 ∶ 3 对方</b></span>
        <span>你追胡，胡了 8 分<b>你 8 ∶ 3 对方</b></span>
        <span>你追胡，对方又胡了<b>你 0 ∶ 5 对方</b></span>
        <small>例子中双方都没有额外杠分。</small>
      </div>
    </details>
    <details><summary>四局打完平分怎么办？决胜局怎么打？</summary>
      <p><b>自愿加赛。</b>四局终场若双方总分相同，结算页会出现「加赛决胜局」按钮。联机需双方确认，本机陪练或轮打点一下即可开局；也可以直接「平分秋色」结束。</p>
      <p><b>先胡者胜。</b>决胜局重新洗牌发牌，可正常换三张、碰杠。<b>决胜局不再追胡</b>，无论之前有没有剩追胡签，先胡牌的一方立即获胜并终场结算。</p>
    </details>
    <details><summary>什么时候流局？哪些情况不能追？</summary>
      <p>牌墙摸空后不能再碰或杠。最后打出的牌仍能接炮。没人胡，叫「流局」，双方亮出残手对照听牌，已得的杠分保留。</p>
      <p>庄家还没打出第一张就起手胡，按自摸算分，直接结算。首胡时牌墙已空、另一方已用过追胡签，或处于平分决胜局，都不能追胡。</p>
    </details>
    <details><summary>五位个性陪练有什么区别？会偷看我的牌吗？</summary>
      <p>大厅可以选择五位风格各异的陪练，全部严格只依据公开牌河、明副露与当前分差做决策，<b>绝不偷看你的暗牌或牌墙</b>：</p>
      {OPPONENTS.map(op=><p key={op.id}><b>{op.name}（{op.tag}）</b>：{op.summary}。</p>)}
    </details>
    <details><summary>两台设备怎么开桌？离开后能接着打吗？</summary>
      <p>联机时，一人在主站点「开桌邀请对方」，另一人在自己的设备上进「双人麻将」点邀请。离桌后用原设备、原浏览器回来就能继续。清除浏览器数据会丢失座位标识。</p>
      <p>「同机轮打」共用一台设备，看到换手提示再交给对方。「练习模式」由你选中的陪练陪打。两种玩法共用一个本机存档位。</p>
    </details>
    <button className="mj-advance" onClick={()=>open('新手教程')}>跟着示例牌打一次</button>
  </div>
}

function Catalogue(){
  const [q,search]=useState('')
  const [filter,select]=useState('all')
  const shown=catalogue.map(group=>({...group,items:group.items.filter(x=>
    (filter==='all'||String(guideFans(x.name))===filter)&&
    (x.name+' '+(x.alias??'')+' '+x.meaning+' '+x.tip).includes(q.trim())
  )})).filter(group=>group.items.length)
  return <>
    <div className="mj-look-up">
      <input type="search" aria-label="查找番型" placeholder="搜牌名或别名" value={q} onChange={e=>search(e.target.value)}/>
      <select aria-label="按倍数筛选" value={filter} onChange={e=>select(e.target.value)}>
        <option value="all">所有倍数</option>
        {[0,1,2,3].map(n=><option key={n} value={n}>×{2**n}</option>)}
        <option value="null">直接 {LIMIT} 分</option>
      </select>
    </div>
    <p className="mj-fine">点开看例子。这里标的是单项倍数，一手牌可能同时有好几项。</p>
    {shown.map(group=><section key={group.section}>
      <h3>{group.section}</h3>
      {group.items.map(x=><details key={x.name} className="mj-pattern">
        <summary>
          <strong>{x.name}</strong>
          <span>{rateText(x.name)}</span>
          <small>{x.meaning}</small>
        </summary>
        <p>{x.tip}</p>
        {x.faces&&<div className="mj-lesson-felt mj-pattern-face">
          <span>{x.faces.length===14?'整手示例':'关键牌'}</span><Sample faces={x.faces}/>
        </div>}
      </details>)}
    </section>)}
    {!shown.length&&<div className="mj-coach">没找到这个番型。<button onClick={()=>{search('');select('all')}}>清除筛选</button></div>}
  </>
}

function Scoring({open}:{open:(tab:Tab)=>void}){
  const [which,pick]=useState(1)
  return <>
    <h3>一番就是翻一倍</h3>
    <p>底分就是起步的 1 分。每多 1 番，就把上一步的分数乘 2。所以 2 番是 4 倍，3 番是 8 倍。</p>
    <div className="mj-ladder" aria-label="番数与倍数对照">
      {[0,1,2,3,4].map(n=><div key={n}><span>{n} 番</span><b>×{2**n}</b></div>)}
    </div>
    <ol className="mj-sequence">
      <li><strong>先乘。</strong>能加番的条件叫「番型」。把符合的倍数乘起来，比如碰碰胡 ×2、混一色 ×2，合起来就是 ×4。</li>
      <li><strong>再加。</strong>自己摸到胡牌的那一张，最后加 1 分。接炮不加这 1 分。</li>
      <li><strong>看上限。</strong>一次胡牌最多得 {LIMIT} 分。十三幺、大三元等直接拿满。</li>
      <li><strong>杠分另记。</strong>明杠、补杠各加 {KONG_POINTS.明杠} 分，暗杠加 {KONG_POINTS.暗杠} 分。只限制胡牌分，所以一局可以超过 {LIMIT} 分。</li>
    </ol>
    <h3>选一手牌算算看</h3>
    <label className="mj-case-picker">牌例
      <select aria-label="牌例" value={which} onChange={e=>pick(Number(e.target.value))}>
        {examples.map((x,i)=><option key={x.title} value={i}>{x.title}</option>)}
      </select>
    </label>
    <ExampleScore key={which} sample={examples[which]}/>
    <details><summary>哪些能一起算？</summary>
      <p>碰碰胡可以和混一色一起算，清一色可以和七对一起算。七对、碰碰胡、平胡若有多种拆法，按这个先后顺序只选一项。</p>
      <p>四张一样称为一根，每根再翻一次。龙七对按七对加根计分。开杠时拿的杠分和胡牌时的根可以同时拿。</p>
      <p>杠上花、杠上炮、抢杠胡和海底的加番，一次只算一种。直接拿满的牌型不会再叠加。追胡时，守方再次胡牌固定加 {GUARD_WIN} 分。平分决胜局不追胡，先胡即胜。</p>
    </details>
    <button className="mj-advance" onClick={()=>open('番型图鉴')}>查每种牌能翻几倍</button>
  </>
}

function actionTip(r:Round,canKong:boolean){
  switch(r.phase){
    case 'swap':return r.suddenDeath?'决胜局不追胡、先胡者胜。选三张同一门互换，或点「原手不换」直接开局。':
      '选三张同一门的牌和对方换。不想拆开好牌，可以点「原手不换」。'
    case 'chase':return '收桌就按当前得分结束这一局。用签后你先摸，最多各出六次牌。你胡了正常算分，对方再胡固定加 '+GUARD_WIN+' 分。'
    case 'reply':return canKong?'碰完要直接打牌。明杠先得 '+KONG_POINTS.明杠+' 分，还会从牌尾补一张。':
      '点「碰」把三张相同的牌摆出来，再打一张。点「过」就自己摸。'
    case 'discard':
      if(canKong)return '杠后从牌尾补一张。暗杠加 '+KONG_POINTS.暗杠+' 分，补杠加 '+KONG_POINTS.补杠+' 分，补杠时对方有机会抢杠胡。'
      if(r.drawn===null&&r.players[r.actor].melds.length)return '刚碰完，不用再摸。选一张不想留的牌，再点一次打出去。'
      return r.suddenDeath?'决胜局不追胡，先胡即胜。轻点、滑选或长按放大看牌，再打出。':
        '轮到你出牌。轻点手牌先看提示，再点一次打出去。看到「听」时，后面列出的牌都能让你胡。'
    default:return ''
  }
}

function ThisTurn({round:r,seat}:{round:Round;seat:Seat}){
  if(!isTurn(r,seat))return null
  const c=choices(r)
  if(c.hu)return <section className="mj-now"><b>现在胡牌能加 {c.hu.points} 分</b><ScoreMath value={c.hu}/></section>
  const tip=actionTip(r,c.kongs.length>0)
  return tip?<section className="mj-now"><b>这一步怎么选？</b><p>{tip}</p></section>:null
}

export function Guide({start,round,seat=0}:{start:Tab;round?:Round;seat?:Seat}){
  const [tab,change]=useState<Tab>(start)
  const progress=useProgress()
  const root=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{if(root.current?.parentElement)root.current.parentElement.scrollTop=0},[tab])
  return <div ref={root} className="mj-guide">
    <div className="mj-tabs mj-guide-tabs">
      {tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>change(t)}>{t}</button>)}
    </div>
    {tab==='牌桌规则'&&round&&<ThisTurn round={round} seat={seat}/>}
    {tab==='新手教程'?<Lesson open={change} progress={progress}/>:tab==='牌桌规则'?<Basics open={change}/>:tab==='番型图鉴'?<Catalogue/>:<Scoring open={change}/>}
  </div>
}
