// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { scenes } from './scenes'
import { Postcard } from './Postcard'

const images=new Map<string,string>()
async function raster(index:number,changes:string) {
  if(index>=32)for(const suffix of ['','p']){
    const path='/frame/p'+(index-32)+suffix+'.webp'
    if(!images.has(path))images.set(path,(await sharp(readFileSync('public'+path)).png().toBuffer()).toString('base64'))
  }
  const svg=renderToStaticMarkup(<Postcard index={index} changes={changes}/>).replace('<svg ',
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" ')
  const embedded=svg.replace(/href="(\/frame\/p\d+p?\.webp)"/g,(_,path)=>'xlink:href="data:image/png;base64,'+images.get(path)+'"')
    .replace('<svg ','<svg xmlns:xlink="http://www.w3.org/1999/xlink" ')
  return sharp(Buffer.from(embedded)).removeAlpha().raw().toBuffer()
}
it.each(scenes.map((scene,i)=>[i,scene.name] as const))('checks every change at phone width in scene %i %s',async index=>{
  const {spots}=scenes[index]
  const reference=await raster(index,'')
  for(const [id,spot] of spots.entries()) {
    // Isolate each change so adjacent edits cannot mask an invisible target.
    const changed=await raster(index,String(id))
    let pixels=0
    for(let y=0;y<200;y++)for(let x=0;x<300;x++){
      if((x*2.4-spot.x)**2+(y*2.4-spot.y)**2>(spot.radius+5)**2) continue
      const pos=(y*300+x)*3
      if([0,1,2].some(k=>Math.abs(changed[pos+k]-reference[pos+k])>=36))pixels++
    }
    expect(pixels,spot.clue??spot.type).toBeGreaterThanOrEqual(8)
  }
})
