import { useContext, useRef, useState } from 'react'
import { CastEnabled, castIds, portraitStrip, type PortraitMood } from './cast'
import { Avatar, Icon } from './Art'
import { names } from './rules'

// Append, never re-order. The IDs travel over the room protocol and survive upgrades.
export const portraits = [
  ...names,
  '熬夜鸭','豚总','柴不服','笑到打滚','哼哼','一碰就炸','牙很白','呱呱求胡',
  '二哈上线','瞪眼教授','朕累了','鲨不住','偷乐狐','鹅不同意','先囤为敬','慢半拍',
  '蒸不住了','蛋定','茄大人','辣翻天','桃花眼','奶茶续命','饭团脸','虾使劲',
  '泪洋葱','花椰头','虾爵士','乐菇菇','骰子大王','喜灯笼','烫手芋','壶大师',
  '卷王奶奶','大厨点赞','将军挠头','加班小张','笑掉大牙','胸有成竹','包租姨','炸毛少侠',
  '恐龙困困','兔个开心','胡子上天','掌柜愣住','扇后有戏','佛系大哥','金链老王','笑喷了',
  '红绡','霜华','凤仪','青松客','梨园春','墨生','听荷','照夜',
  '苍岚','雪狐','丹羽','玉狮','星航员','发条先生','霓音','滑板客',
  '竹间掌柜','灯市掌柜','雪夜掌柜',
]
const collections=[
  {label:'全部',ids:[68,69,70,0,1,2,3,...Array.from({length:64},(_,i)=>i+4)]},
  {label:'动态',ids:castIds},
  {label:'搞笑动物',ids:range(4,16)},
  {label:'吃货',ids:range(20,16)},
  {label:'戏精',ids:range(36,16)},
  {label:'江湖',ids:range(52,8)},
  {label:'奇想',ids:range(60,8)},
  {label:'雀馆',ids:[68,69,70,0,1,2,3]},
]
function range(start:number,n:number) {return Array.from({length:n},(_,i)=>i+start)}
const samples={idle:'待机',call:'碰杠',win:'胡牌',loss:'放炮'} as const

// Store only a public portrait number. Never put the room identity or nickname here.
export function portraitChoice(change?:{avatar?:number}) {
  return new Promise<number|undefined>((resolve,reject)=>{
    const q=indexedDB.open('zhujian.mahjong.portrait.v1',1)
    q.onupgradeneeded=()=>q.result.createObjectStore('preferences')
    q.onblocked=()=>reject()
    q.onerror=()=>reject(q.error)
    q.onsuccess=()=>{
      const db=q.result
      const tx=db.transaction('preferences',change?'readwrite':'readonly')
      const s=tx.objectStore('preferences')
      if(change) {
        if(change.avatar===undefined) s.delete('id')
        else s.put(change.avatar,'id')
      }
      const saved=s.get('id')
      tx.oncomplete=()=>{db.close();resolve(saved.result)}
      tx.onabort=()=>{db.close();reject(tx.error)}
    }
  })
}

export function PortraitShelf({current,pick,reset}:{current?:number;pick:(i:number)=>void;reset?:()=>void}) {
  const [page,select]=useState(0)
  const [hover,inspect]=useState<number>()
  const list=useRef<HTMLDivElement>(null)
  const enabled=useContext(CastEnabled)
  const [sample,setSample]=useState<PortraitMood>('idle')
  const {ids,label}=collections[page]
  const special=label==='动态'
  const choices=ids.filter(i=>i!==current)
  return <section className="portrait-shelf" aria-label="头像库">
    <div className="portrait-filters">
      {collections.map(({label},i)=><button type="button" key={label} aria-label={label} aria-pressed={page===i}
        onClick={()=>{select(i);inspect(undefined);setSample('idle');if(list.current) list.current.scrollTop=0}}>{label}
        {label==='动态' && <small aria-hidden="true">{castIds.length}</small>}</button>)}
    </div>
    {special && (enabled?
      <div className="mood-selector" role="group" aria-label="表情预览">
        <span>表情预览</span>
        {(Object.keys(samples) as PortraitMood[]).map(key=><button type="button" key={key}
          aria-pressed={key===sample} onClick={()=>setSample(key)}>{samples[key]}</button>)}
      </div>:
      <small className="mood-disabled">当前画质或减弱动态设置使用静态头像，仍可选择。</small>)}
    <div ref={list} className="portrait-grid">
      {ids.map(id=><button className="portrait-option" type="button" key={id} aria-label={portraits[id]}
        onPointerEnter={e=>{if(e.pointerType==='mouse' && !special && portraitStrip(id))inspect(id)}}
        onPointerLeave={()=>inspect(undefined)}
        onFocus={()=>{if(!special && portraitStrip(id))inspect(id)}} onBlur={()=>inspect(undefined)}
        aria-pressed={current===id} onClick={()=>pick(id)}>
        <Avatar seat={id} still={!special && hover!==id} mood={sample} preview={!special}/>
        <span>{portraits[id]}</span>
        {!special && portraitStrip(id) && <i className="motion-mark" aria-label="动态头像"/>}
        {id===current && <Icon name="check"/>}
      </button>)}
    </div>
    <footer>
      <small>{ids.length} 款{current!==undefined?' · 已选 '+portraits[current]:''}</small>
      {reset && <button type="button" className="text-btn" onClick={reset}>按座位分配</button>}
      <button type="button" className="secondary" onClick={()=>pick(choices[Math.floor(Math.random()*choices.length)])}>
        <Icon name="shuffle"/>随机挑选</button>
    </footer>
  </section>
}
