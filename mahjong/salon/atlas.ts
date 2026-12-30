import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three'
import type { Detail } from './preferences'

export const columns=8, rows=5
export const backs={jade:34,amber:35,plum:36}
export type Back=keyof typeof backs
export type Finish='ivory'|'porcelain'|'bold'
export const resin={jade:'#11644d',amber:'#9b3022',plum:'#294b80'}

export function canvas(w:number,h:number,read=false){
  const image=document.createElement('canvas')
  image.width=w
  image.height=h
  const ctx=image.getContext('2d',{willReadFrequently:read})
  if (!ctx)throw Error('Canvas unavailable')
  return ctx
}

// Rasterise the same canonical 34 SVG symbols as the accessible lightweight
// view. The alpha field of the paint is also the depth of its engraved edge.
async function paint(index:number,side:number) {
  const id=index<34?'tile'+index:'back-'+Object.keys(backs)[index-34]
  const symbol=document.getElementById(id)
  if (!symbol) throw Error('Missing tile '+id)
  const w=side*3/4
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+side+'" viewBox="0 0 72 96" color="#f1cf82">'+symbol.innerHTML+'</svg>'
  const img=new Image()
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
  await img.decode()
  return img
}

export async function prepareFaces(detail:Detail) {
  const h=detail==='ultra'?320:detail==='balanced'?144:192, w=h*3/4
  const plate=canvas(columns*w,rows*h,true)
  const ink=canvas(w,h,true)
  const slopes=detail==='balanced'?null:canvas(columns*w,rows*h)
  const pics=await Promise.all(Array.from({length:37},(_,id)=>paint(id,h)))
  plate.fillStyle='#fff'
  plate.fillRect(0,0,plate.canvas.width,plate.canvas.height)
  if(slopes){
    slopes.fillStyle='#8080ff'
    slopes.fillRect(0,0,slopes.canvas.width,slopes.canvas.height)
  }
  let slice=performance.now()
  for (const [i,pic] of pics.entries()){
    // Atlas generation can span many frames on a phone. Keep the waiting
    // room responsive while the normal map is being constructed.
    if(performance.now()-slice>9){
      await new Promise(resolve=>setTimeout(resolve,0))
      slice=performance.now()
    }
    const x=i%columns*w,y=Math.floor(i/columns)*h
    ink.clearRect(0,0,w,h)
    const m=i<34?.068:.055
    ink.drawImage(pic,w*m,h*m,w*(1-2*m),h*(1-2*m))
    if(slopes){
      const mask=ink.getImageData(0,0,w,h).data
      const normals=ink.createImageData(w,h)
      const edges=normals.data
      const step=detail==='ultra'?2:1
      const dy=w*4*step,dx=4*step
      for(let k=3;k<mask.length;k+=4){
        const a=(mask[k+dx]??0)-(mask[k-dx]??0)
        const b=(mask[k-dy]??0)-(mask[k+dy]??0)
        const z=i<34?185:-300
        const f=127/Math.hypot(a,b,z)
        edges[k-3]=128+(z<0?-a:a)*f
        edges[k-2]=128+(z<0?-b:b)*f
        edges[k-1]=128+Math.abs(z)*f
        edges[k]=255
      }
      slopes.putImageData(normals,x,y)
    }
    if(i>=34){
      const base=plate.createLinearGradient(x,y,x+w,y+h)
      const paints=[['#418f75','#0c5442'],['#c94e35','#711d22'],['#547cb5','#203359']][i-34]
      base.addColorStop(0,paints[0])
      base.addColorStop(1,paints[1])
      plate.fillStyle=base
      plate.fillRect(x,y,w,h)
    }
    // The thin shaded lip survives the mip levels used by miniature rivers.
    plate.save()
    plate.shadowBlur=h*.006
    plate.shadowColor=i<34?'#51280596':'#1d1423b0'
    plate.shadowOffsetY=i<34?-h*.004:h*.005
    plate.drawImage(ink.canvas,x,y)
    plate.restore()
  }
  return {ink:plate.canvas,normals:slopes?.canvas}
}
export type FaceAtlas=Awaited<ReturnType<typeof prepareFaces>>
export function texture(source:HTMLCanvasElement,normal=false) {
  const tex=new CanvasTexture(source)
  if(!normal)tex.colorSpace=SRGBColorSpace
  tex.magFilter=LinearFilter
  tex.anisotropy=2
  return tex
}
