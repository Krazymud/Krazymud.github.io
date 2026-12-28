import { useEffect, useRef, useState } from 'react'
import { earned, bestHand, milestones, title, type Honors } from './honors'
import { patterns, values } from './patterns'
import { statistics, type Replay } from './replay'
import { titles, winds } from './rules'
import { caption, day, rank, signed, paintReport } from './reportImage'
import { roundName } from './game'

export function Trend({rows}:{rows:Replay[]}) {
  const points=[0]
  for (const r of rows) points.push(points.at(-1)!+r.result.delta[r.you])
  const min=Math.min(...points), range=Math.max(1,Math.max(...points)-min)
  const coords=points.map((n,i)=>({x:10+480*i/rows.length,y:76-60*(n-min)/range}))
  const path=coords.map(({x,y})=>x+','+y).join(' ')
  return <div className="trend">
    <div><b>净分走势</b><small>从早到晚 · {rows.length} 局</small></div>
    <svg viewBox="0 0 500 88" role="img" aria-label={'累计净分 '+points.join('、')}>
      <line x1="10" x2="490" y1={coords[0].y} y2={coords[0].y} stroke="#d1e3c985" strokeDasharray="4 4"/>
      <polygon points={'10,84 '+path+' 490,84'} fill="#e4ba661c"/>
      <polyline points={path} stroke="#f6d591" strokeWidth="2.6" fill="none" strokeLinejoin="round"/>
      {coords.map(({x,y},i)=><circle key={i} cx={x} cy={y} r="3.6" fill="#ffe4a1"><title>{i+' 局 · '+signed(points[i])}</title></circle>)}
    </svg>
    <strong>{signed(points.at(-1)!)}</strong>
  </div>
}

export function MedalCase({honors,mode}:{honors:Honors;mode:string}) {
  const unlocked=(s:string)=>earned(honors,s,mode)
  const count=patterns.filter(p=>unlocked(p)!==undefined).length
  return <section className="honor-case">
    <div className="honor-title"><div><small>当前称号</small><h3>{title(honors,mode)}</h3></div>
      <div><b>番型图鉴　{count} / {patterns.length}</b>
        <progress value={count} max={patterns.length}/></div>
    </div>
    <div className="badges">{milestones.map(([label,detail,seal])=>{
      const date=unlocked(label)
      return <div key={label} data-lit={date!==undefined}>
        <b>{seal}</b><div><strong>{label}</strong><small>{detail}</small>
          {date!==undefined && <small>{day(date)}</small>}</div>
      </div>
    })}</div>
    <p>胡牌结算时计分的番型自动点亮。练习和联机分别收集，称号随成就更新。</p>
    <div className="album">{patterns.map(p=>{
      const date=unlocked(p)
      return <div key={p} data-lit={date!==undefined}><strong>{p}</strong>
        <small>{date!==undefined ? day(date):values[p]+' 分 · 待收集'}</small></div>
    })}</div>
  </section>
}

function ShareCard({rows,honor,close}:{rows:Replay[];honor:string;close:()=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const [file,save]=useState<File>()
  const [url,preview]=useState('')
  const [message,notice]=useState('')
  useEffect(()=>{
    let active=true
    let src=''
    const el=canvas.current!
    el.parentElement?.scrollIntoView({block:'center',inline:'nearest'})
    try {
      paintReport(el,rows,honor)
      el.toBlob(blob=>{
        if (!active) return
        if (!blob) {notice('生成图片失败，请改用截图。');return}
        const f=new File([blob],'竹间雀馆-战报.png',{type:'image/png'})
        src=URL.createObjectURL(f)
        save(f);preview(src)
      },'image/png')
    } catch { notice('浏览器暂不支持生成图片。') }
    return ()=>{active=false;if(src)URL.revokeObjectURL(src)}
  },[rows,honor])
  return <div className="share-card">
    <canvas hidden ref={canvas} width={960} height={1200}/>
    {url && <img src={url} alt="我的匿名战报"/>}
    <div>
      <h3>分享战报</h3><p>只展示座位和分数，隐藏房号、昵称和手牌。也可以长按图片保存。</p>
      {file && navigator.canShare?.({files:[file]}) && <button className="primary" onClick={async()=>{
        try { await navigator.share({files:[file]}) }
        catch(e) { if ((e as Error).name!=='AbortError') notice('请先保存图片再分享。') }
      }}>分享图片</button>}
      {url && <a className="secondary" download={file?.name} href={url}>保存图片</a>}
      <button className="text-btn" onClick={close}>返回战报</button>
      <p role="status">{message}</p>
    </div>
  </div>
}

type ReportProps={rows:Replay[]; honors:Honors; open?:(record:Replay)=>void}
export function TableReport({rows,honors,open}:ReportProps) {
  const [sharing,setSharing]=useState(false)
  const last=rows.at(-1)!
  const stats=statistics(rows)
  const best=bestHand(rows)?.result.win
  const honor=title(honors,last.practice?'练习':'联机')
  if (sharing) return <ShareCard rows={rows} honor={honor} close={()=>setSharing(false)}/>
  return <div className="table-report">
    <div className="report-title"><div><b>{titles[last.mode]} · {caption(last)}</b>
      <small>{day(last.started)}　{last.practice?'单人练习':'好友房'}　{honor}</small></div>
      <button className="secondary" onClick={()=>setSharing(true)}>分享战报</button>
    </div>
    <Trend rows={rows}/>
    <div className="report-ranks">{rank(last.series?last:{...last,points:last.result.delta}).map(({seat,score})=>
      <div key={seat} data-mine={seat===last.you}><small>{winds[seat]}座{seat===last.you?' · 你':''}</small>
        <strong>{signed(score)}</strong></div>)}</div>
    <p>收录 {rows.length} 局　胡 {stats.wins} 局　自摸 {stats.self} 局　点炮 {stats.dealtIn} 局
      {best && '　最佳 '+best.parts[0].name+' '+best.points+' 分'}</p>
    {last.series && rows.length<last.series.number && <p>座位分包含此前对局，个人统计和走势仅计算本机收录的牌局。</p>}
    {open && <div className="round-links">{rows.map(r=><button className="secondary" key={r.id} onClick={()=>open(r)}>
      {roundName(r)}　{signed(r.result.delta[r.you])}</button>)}</div>}
  </div>
}
