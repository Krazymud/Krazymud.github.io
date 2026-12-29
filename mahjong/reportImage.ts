import { bestHand } from './honors'
import { lastHand, roundName } from './game'
import { statistics, type Replay } from './replay'
import { titles } from './rules'
import { tableOrigin } from '../shared/mahjong-links'

export const signed=(n:number)=>n>0?'+'+n:String(n)
export const caption=(r:Replay)=> !r.series ? '单局记录' : lastHand(r)?'全桌结算':'截至'+roundName(r)
export const rank=(r:Replay)=>r.points.map((score,i)=>({seat:i,score})).sort((a,b)=>b.score-a.score)
export const day=(date:number)=>new Date(date).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'})

export function paintReport(el:HTMLCanvasElement,rows:Replay[],honor:string) {
  const ctx=el.getContext('2d')
  if (!ctx) throw Error('无法生成图片')
  const last=rows.at(-1)!
  const stats=statistics(rows)
  const best=bestHand(rows)?.result.win
  const gold='#f7d99c',pale='#fff5d9',muted='#aacbbb'
  const bg=ctx.createLinearGradient(0,0,900,1200)
  bg.addColorStop(0,'#215a49')
  bg.addColorStop(1,'#062925')
  ctx.fillStyle=bg;ctx.fillRect(0,0,960,1200)
  ctx.strokeStyle='#dfc99288';ctx.lineWidth=2
  ctx.strokeRect(36,36,888,1128);ctx.strokeRect(45,45,870,1110)
  // Painted locally from seat totals only. No room, names or private hands.
  const text=(s:string,x:number,y:number,size:number,color=pale,align:CanvasTextAlign='center')=>{
    ctx.fillStyle=color;ctx.textAlign=align
    ctx.font='600 '+size+'px "STKaiti","KaiTi","Songti SC","Microsoft YaHei",serif'
    ctx.fillText(s,x,y)
  }
  ctx.save()
  ctx.translate(850,20);ctx.rotate(.38);ctx.globalAlpha=.2
  for(let i=0;i<5;i++){
    ctx.fillStyle=muted;ctx.fillRect(0,i*98,17,94)
    for(const side of [-1,1]){
      ctx.beginPath();ctx.ellipse(side*67,i*98+49,85,12,side*.57,0,Math.PI*2);ctx.fill()
    }
  }
  ctx.restore()
  text('竹 间 雀 馆   ·   牌 桌 战 报',480,124,35,gold)
  text(titles[last.mode]+'   /   '+(last.practice?'单人练习':'好友对局')+'   /   '+caption(last),480,200,31)
  text('本人净分',480,294,30,muted)
  text(signed(stats.points),480,417,128,gold)
  text(honor+'　·　收录 '+rows.length+' 局　胡 '+stats.wins+' 局　自摸 '+stats.self+' 局',480,491,29)
  text(last.series?'本桌各座累计':'本局各座得分',115,588,29,muted,'left')
  const scores=last.series?last.points:last.result.delta
  const scale=Math.max(1,...scores.map(Math.abs))
  for (const [i,{seat,score}] of rank({...last,points:scores}).entries()) {
    const y=663+i*79
    text((seat+1)+' 号位'+(seat===last.you?' · 你':''),115,y,32,seat===last.you?gold:pale,'left')
    ctx.fillStyle='#aad9b425';ctx.fillRect(295,y-22,395,14)
    ctx.fillStyle=score>=0?gold:'#84c6af';ctx.fillRect(492,y-22,195*score/scale,14)
    text(signed(score),845,y,36,pale,'right')
  }
  text(best?'本桌最佳　'+best.parts[0].name+'　'+best.points+' 分':'本桌记录　点炮 '+stats.dealtIn+' 局　流局 '+stats.draws+' 局',480,1012,34,gold)
  text(day(last.started)+'    ·    '+new URL(tableOrigin).host,480,1103,26,muted)
}
