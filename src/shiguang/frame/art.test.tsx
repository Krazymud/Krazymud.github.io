// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import { expect, it } from 'vitest'
import { scenes } from './scenes'
import { Postcard } from './Postcard'

async function raster(index:number,changes:string) {
  const svg=renderToStaticMarkup(<Postcard index={index} changes={changes}/>).replace('<svg ',
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" ')
  return sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer()
}
it.each(scenes.map((scene,i)=>[i,scene.name] as const))('checks every change at phone width in scene %i %s',async index=>{
  const {spots}=scenes[index]
  const reference=await raster(index,'')
  const changed=await raster(index,spots.map((_,i)=>i).join(','))
  for(const spot of spots) {
    let pixels=0
    for(let y=0;y<200;y++)for(let x=0;x<300;x++){
      if((x*2.4-spot.x)**2+(y*2.4-spot.y)**2>(spot.radius+5)**2) continue
      const pos=(y*300+x)*3
      if([0,1,2].some(k=>Math.abs(changed[pos+k]-reference[pos+k])>=36))pixels++
    }
    expect(pixels,spot.type).toBeGreaterThanOrEqual(8)
  }
})
