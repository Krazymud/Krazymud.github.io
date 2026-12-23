// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { counts, face, nameOf, terminals, valueOf, waits, type Meld } from './rules'
import { distance } from './strategy'

// m/p/s for the three suits, z for winds followed by red, green and white.
function tiles(input:string){
  const seen=new Uint8Array(34)
  return [...input.matchAll(/(\d+)([mpsz])/g)].flatMap(([,ns,s])=>[...ns].map(n=>{
    const f='mpsz'.indexOf(s)*9+Number(n)-1
    if(f>=34||seen[f]===4)throw Error('invalid fixture: '+input)
    return f*4+seen[f]++
  }))
}

describe('正宗场 · 136 tiles',()=>{
  it('accepts all three suits, honor pairs and an unscored chicken hand',()=>{
    expect(valueOf(tiles('123456m345p555s11z'),[])).toMatchObject({points:1,patterns:['鸡胡']})
    expect(valueOf(tiles('123456m345p56799s'),[])?.patterns).toContain('平胡')
    expect(valueOf(tiles('123m445566p111s33z'),[],true)?.points).toBe(2)
  })
  it('does not use honors or suit boundaries to complete sequences, or count a physical tile twice',()=>{
    for(const raw of ['123456789m12355z','123m889p123456s55z','12389m1p123456s55z','11223344556p','11122333444455s']){
      const hand=tiles(raw)
      if(raw==='11122333444455s'){hand[0]=hand[1]}
      expect(valueOf(hand,[]),raw).toBeNull()
    }
  })
  it('finds thirteen orphans with any of its thirteen possible pairs, including a single missing honor',()=>{
    const thirteen=tiles('19m19p19s1234567z')
    expect(waits(thirteen,[]).map(w=>w.face)).toEqual(terminals)
    for(const f of terminals){
      const h=[...thirteen,f*4+1]
      expect(valueOf(h,[])).toMatchObject({points:16,patterns:['十三幺']})
      expect(distance(h,0)).toBe(-1)
    }
    expect(waits(tiles('119m19p19s123456z'),[]).map(t=>nameOf(t.face))).toEqual(['白板'])
    expect(valueOf(tiles('19m19p19s12234566z'),[])).toBeNull()
    expect(valueOf(tiles('19m19p19s1234567z2p'),[])).toBeNull()
  })
  it('allows big dragons with a kong, never with only a pair of one dragon',()=>{
    const melds:Meld[]=[
      {kind:'concealed',tiles:tiles('5555z')},{kind:'pong',tiles:tiles('666z')},
    ]
    expect(valueOf(tiles('234m33s777z'),melds)).toMatchObject({points:16,patterns:['大三元']})
    const small=valueOf(tiles('234m333s77z'),melds)
    expect(small?.patterns).toContain('小三元')
    expect(small?.patterns).not.toContain('大三元')
    expect(valueOf(tiles('555666777z11123m'),[])?.patterns).toContain('大三元')
    expect(valueOf(tiles('555666777z11124m'),[])).toBeNull()
    const pairs=valueOf(tiles('555566667777z11m'),[])!
    expect(pairs.patterns).toContain('龙七对')
    expect(pairs.patterns).not.toContain('大三元')
  })
  it.each([
    ['11223344556677p','七对',16],
    ['111122m3344s5566p','龙七对',8],
    ['111333m444s55599p','碰碰胡',2],
    ['123m11122233z789m','混一色',2],
    ['12334567888999s','清一色',4],
    ['11122233344455z','大四喜',16],
    ['11122233344z123p','小四喜',16],
    ['111999m111p11199s','清幺九',16],
    ['11122233355566z','字一色',16],
  ] as const)('scores %s as %s',(raw,label,points)=>{
    const v=valueOf(tiles(raw),[])
    expect(v?.patterns).toContain(label)
    expect(v?.points).toBe(points)
  })
  it('counts a fourth copy in the hand alongside a pong as one root, with no fifth copy in tips',()=>{
    const melds:Meld[]=[{kind:'pong',tiles:tiles('555p')}]
    const rest=[...tiles('114677889p'),13*4+3]
    const outs=waits(rest,melds,tiles('333p'))
    expect(outs.map(o=>o.face)).toEqual([11,14,17])
    expect(outs.map(o=>o.unseen)).toEqual([1,3,3])
    expect(outs.every(o=>o.points===8)).toBe(true)
    expect(valueOf([...rest,17*4+1],melds,true,'杠上花')?.points).toBe(16)
    expect(counts(rest)[face(rest[0])]).toBe(2)
  })
  it('scores 18 tiles as four actual kongs and an eye',()=>{
    const melds:Meld[]=['1111m','2222s','3333p','4444z'].map(t=>({kind:'open',tiles:tiles(t)}))
    expect(valueOf(tiles('77z'),melds)?.patterns).toContain('十八罗汉')
    expect(valueOf(tiles('77z'),melds.slice(0,3))).toBeNull()
  })
})
