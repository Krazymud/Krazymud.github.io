import type { Detail } from './preferences'

const levels={
  balanced:{dpr:1.25,pixels:950000},
  hd:{dpr:1.5,pixels:1750000},
  ultra:{dpr:2,pixels:3600000},
}

export function pixelRatio(detail:Detail,width:number,height:number,dpr:number,visit=false){
  const {pixels,dpr:limit}=levels[detail]
  const budget=visit?Math.min(pixels,960000):pixels
  return Math.min(limit,Math.max(dpr,1.25),Math.sqrt(budget/Math.max(1,width*height)))
}

// Evaluate sustained loads, not one GC pause. Recover much more slowly
// than we back off, and never change the CSS geometry of the table.
export class FrameBudget {
  private count=0
  private sum=0
  private slow=0
  private good=0
  private level=0
  get scale(){return [1,.86,.74,.65][this.level]}
  reset(){
    this.level=this.good=this.sum=this.count=this.slow=0
  }
  sample(ms:number){
    if(ms<4 || ms>240 || !Number.isFinite(ms))return
    this.sum+=ms
    this.count++
    if(ms>26)this.slow++
    if(this.count<30)return
    const average=this.sum/this.count
    const previous=this.level
    if(this.slow>=10 && average>26){
      this.level=Math.min(3,this.level+1)
      this.good=0
    }else if(this.slow<=1 && average<19.5){
      if(++this.good>=4){
        this.level=Math.max(0,this.level-1)
        this.good=0
      }
    }else this.good=0
    this.sum=this.count=this.slow=0
    return {average,changed:previous!==this.level}
  }
}
