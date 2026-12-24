export const playlist = [
  { key: 'music', title: '月下闲局' },
  { key: 'lanterns', title: '竹影摇灯' },
] as const
export type MusicKey = typeof playlist[number]['key']

// One playlist per visit to the table, independent of hand and room updates.
export function musicQueue(changed?: (index:number)=>void) {
  let index=0
  let failures=0
  return {
    get current(){return playlist[index].key},
    get next(){return playlist[(index+1)%playlist.length].key},
    playing(){failures=0},
    advance(failed=false){
      if(failed&&++failures>=playlist.length)return false
      if(!failed)failures=0
      index=(index+1)%playlist.length
      changed?.(index)
      return true
    },
  }
}

// Keep only the active decoded song in memory during normal play. Warm the
// following track near the end so that slow decoding doesn't interrupt the loop.
export function musicPlayer(ctx:AudioContext, destination:AudioNode,
  load:(key:MusicKey)=>Promise<AudioBuffer>, changed:(index:number)=>void, failed:()=>void) {
  const queue=musicQueue(changed)
  let current:AudioBufferSourceNode|null=null
  let pending:Promise<AudioBuffer>|null=null
  let warm:Promise<AudioBuffer>|null=null
  let timer:number|undefined
  let enabled=false,disposed=false,offset=0,from=0,tempo=1

  function applyTempo(node:AudioBufferSourceNode,rate:number){
    if(!node.playbackRate)return
    try{
      if(typeof node.playbackRate.setTargetAtTime==='function')node.playbackRate.setTargetAtTime(rate,ctx.currentTime,.22)
      else node.playbackRate.value=rate
    }catch{ /* Ignore playbackRate quirks. */ }
  }
  function stop(remember:boolean){
    window.clearTimeout(timer)
    pending=null
    if(current){
      if(remember)offset=Math.max(0,(ctx.currentTime-from)*tempo)
      current.onended=null
      current.stop()
      current.disconnect(destination)
      current=null
    }
  }
  function advance(failure=false){
    if(disposed)return
    stop(false)
    offset=0
    if(!queue.advance(failure)){
      warm=null
      failed()
      return
    }
    if(enabled)start()
  }
  function start(){
    if(disposed||!enabled||pending||current)return
    const request=warm??load(queue.current)
    pending=request
    warm=null
    request.then(data=>{
      if(disposed||pending!==request||!enabled)return
      if(offset>=data.duration)offset=0
      const source=ctx.createBufferSource()
      source.buffer=data
      if(tempo!==1&&source.playbackRate)source.playbackRate.value=tempo
      source.connect(destination)
      source.onended=()=>{if(current===source)advance()}
      from=ctx.currentTime-offset/tempo
      source.start(0,offset)
      current=source
      pending=null
      queue.playing()
      timer=window.setTimeout(()=>{
        if(current!==source||disposed||!enabled)return
        const promise=load(queue.next)
        warm=promise
        void promise.catch(()=>{if(warm===promise)warm=null})
      },Math.max(0,((data.duration-offset)/tempo-5)*1000))
    }).catch(()=>{
      if(pending===request)advance(true)
    })
  }
  return {
    enable(on:boolean){
      if(disposed)return
      enabled=on
      if(on)start()
      else{stop(true);warm=null}
    },
    setTempo(rate:number){
      if(disposed||tempo===rate)return
      tempo=rate
      if(current)applyTempo(current,rate)
    },
    next(){advance()},
    dispose(){disposed=true;stop(false);warm=null},
  }
}
