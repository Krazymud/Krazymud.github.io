import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createMatch, play, record, replay, type Move } from './engine'
import { Guide } from './Guide'
import { catalogue, exampleHand, examples, guideFans, lesson, practiceWaits, rateText, scoreExample } from './lessons'
import { FAN, LIMIT_HANDS, scoreHint, valueOf } from './rules'
import { ScoreLedger, ScoreMath } from './Scoring'

const button=(name:string)=>screen.getByRole('button',{name})
const click=(name:string)=>fireEvent.click(button(name))
const findExample=(name:string)=>examples.find(x=>x.title===name)!

describe('正宗场的入门牌例',()=>{
  it('covers every scoring rule and uses winning hands for every complete illustration',()=>{
    const entries=catalogue.flatMap(g=>g.items)
    expect(entries.map(e=>e.name).sort()).toEqual([...Object.keys(FAN), ...LIMIT_HANDS, '龙七对'].sort())
    for(const e of entries){
      if(e.faces?.length===14){
        const {hand}=exampleHand({title:e.name,groups:[e.faces],note:e.tip})
        expect(valueOf(hand,[])?.patterns,e.name).toContain(e.name)
      }
      if(e.name in FAN)expect(guideFans(e.name)).toBe(FAN[e.name as keyof typeof FAN])
      if(guideFans(e.name)===null)expect(rateText(e.name)).toBe('16 分')
    }
    expect(rateText('龙七对')).toBe('3 番 · ×8 起')
    expect(()=>exampleHand({...lesson,groups:[[0,0,0,0,0]]})).toThrow()
  })

  it('derives the two teaching waits and all the sample totals from actual hands',()=>{
    expect(practiceWaits.map(w=>[w.face,w.unseen,w.points])).toEqual([[8,2,4],[31,2,4]])
    expect(examples.map(e=>[e.title,scoreExample(e,false).win.points,scoreExample(e,true).win.points,scoreExample(e,true).kong])).toEqual([
      ['普通鸡胡',1,2,0],['碰碰胡配混一色',4,5,0],['清一色带根',8,9,0],
      ['暗杠后开花',5,5,2],['龙七对',8,9,0],['清七对封顶',16,16,0],['封顶再加杠',16,16,2],
    ])
    expect(scoreHint(scoreExample(lesson,true).win)).toBe('碰碰胡 ×2 · 混一色 ×2 · 自摸 +1')
  })

  it('teaches a legal pong, discard and two waits, with feedback, retry and restart',()=>{
    render(<Guide start="新手教程"/>)
    click('过')
    expect(screen.getByRole('status')).toHaveTextContent('自己摸')
    click('碰东风')
    fireEvent.click(screen.getAllByRole('button',{name:'打出一万'})[0])
    expect(screen.getByRole('status')).toHaveTextContent('已经凑成一组')
    fireEvent.click(screen.getAllByRole('button',{name:'打出九万'})[0])
    expect(screen.getByRole('status')).toHaveTextContent('一对')
    click('打出七条')
    click('七筒')
    expect(screen.getByRole('status')).toHaveTextContent('两对')
    click('红中')
    click('红中')
    expect(screen.queryByText('自摸红中，看看得几分')).toBeNull()
    click('牌桌规则')
    fireEvent.click(screen.getByText('明杠、暗杠和补杠怎么区分？'))
    expect(screen.getByText('暗杠加 2 分。')).toBeVisible()
    click('新手教程')
    expect(button('红中')).toHaveAttribute('aria-pressed','true')
    click('九万')
    click('自摸红中，看看得几分')
    const sample=screen.getByTestId('mj-example')
    expect(sample).toHaveTextContent('1 × 2 × 2 + 1 = 5 分')
    click('对方打出 · 接炮')
    expect(sample).toHaveTextContent('1 × 2 × 2 = 4 分')
    expect(sample).not.toHaveTextContent('自摸 +1')
    click('上一步')
    expect(button('红中')).toHaveAttribute('aria-pressed','false')
    click('重来')
    expect(button('碰东风')).toBeEnabled()
  })

  it('looks up big hands, synonyms and individual multipliers and clears both filters',()=>{
    render(<Guide start="番型图鉴"/>)
    const field=screen.getByLabelText('查找番型')
    const filter=screen.getByLabelText('按倍数筛选')
    fireEvent.change(field,{target:{value:'十三么'}})
    fireEvent.click(screen.getByText('十三幺'))
    expect(screen.getByText(/第 14 张/)).toBeVisible()
    fireEvent.change(filter,{target:{value:'2'}})
    click('清除筛选')
    expect(field).toHaveValue('')
    expect(filter).toHaveValue('all')
    expect(screen.getByText('大三元')).toBeInTheDocument()
    fireEvent.change(filter,{target:{value:'2'}})
    expect(screen.queryByText('大三元')).toBeNull()
    expect(screen.getByText('清一色')).toBeVisible()
    expect(screen.getByText('七对')).toBeVisible()
    expect(screen.queryByText('龙七对')).toBeNull()
  })

  it('separates flat kong payments, the self draw point and the 16 point limit',()=>{
    render(<Guide start="怎么算分"/>)
    const choose=(title:string)=>fireEvent.change(screen.getByLabelText('牌例'),{target:{value:String(examples.indexOf(findExample(title)))}})
    choose('暗杠后开花')
    expect(screen.queryByRole('button',{name:'对方打出 · 接炮'})).toBeNull()
    expect(screen.getByText('胡牌 5 分 ＋ 暗杠 2 分')).toBeVisible()
    expect(screen.getByText('7 分')).toBeVisible()
    choose('清七对封顶')
    expect(screen.getByText('1 × 4 × 4 + 1 = 17 分')).toBeVisible()
    expect(screen.getByText('封顶取 16 分')).toBeVisible()
    click('对方打出 · 接炮')
    expect(screen.getByText('1 × 4 × 4 = 16 分')).toBeVisible()
    choose('封顶再加杠')
    expect(screen.getByText('胡牌 16 分 ＋ 暗杠 2 分')).toBeVisible()
    expect(screen.getByText('18 分')).toBeVisible()
  })

  it('counts two roots only once each even for dragon pairs',()=>{
    const sample={...lesson,called:[],groups:[[0,0],[0,0],[1,1],[1,1],[12,12],[19,19],[31,31]]}
    const {win}=scoreExample(sample,false)
    render(<ScoreMath value={win}/>)
    expect(screen.getByText('龙七对')).toBeInTheDocument()
    expect(screen.getByText('2 根 ×4')).toBeInTheDocument()
    expect(screen.getByText('1 × 4 × 4 = 16 分')).toBeInTheDocument()
  })

  it('shows an actionable rule only to the player with the turn and explains a real replay ledger',()=>{
    // Deal a concealed kong of red dragons. The wall ends with the second
    // two of bamboo, which completes the big three dragons hand.
    const {hand,melds}=exampleHand(findExample('封顶再加杠'))
    const tail=hand.pop()!
    const dealer=hand.concat(melds[0].tiles)
    const pool=Array.from({length:136},(_,i)=>i).filter(t=>t!==tail&&!dealer.includes(t))
    const deck=dealer.flatMap((t,i)=>i<13?[t,pool.pop()!]:[t]).concat(pool,tail)
    const skip:Move={type:'swap',tiles:[]}
    const first=play(play(createMatch(0,deck),0,skip),1,skip)
    const kong=play(first,0,{type:'kong',face:31})
    const {rerender}=render(<Guide start="牌桌规则" round={kong.round} seat={1}/>)
    expect(screen.queryByText(/现在胡牌能加/)).toBeNull()
    rerender(<Guide start="牌桌规则" round={kong.round} seat={0}/>)
    expect(screen.getByText('现在胡牌能加 16 分')).toBeVisible()
    expect(screen.getByText(/大三元直接拿满/)).toBeVisible()
    const end=play(play(kong,0,{type:'hu'}),1,{type:'settle'})
    const frames=replay(record(end))
    const ledger=(at:number)=><ScoreLedger round={frames.at(at)!} names={['甲','乙']}/>
    rerender(ledger(-3))
    expect(screen.getByTestId('mj-ledger')).toHaveTextContent('暗杠')
    expect(screen.queryByText('为什么这样算')).toBeNull()
    rerender(ledger(-1))
    const slip=within(screen.getByTestId('mj-ledger'))
    expect(slip.getByText('甲本局共得 2 + 16 = 18 分')).toBeVisible()
    fireEvent.click(slip.getByText('为什么这样算'))
    expect(slip.getByText(/各凑一组刻子或杠/)).toBeVisible()
    rerender(ledger(0))
    expect(screen.queryByTestId('mj-ledger')).toBeNull()
  })
})
