// Run when a room plate changes. Pack the gallery without shipping the
// full-size interiors on first opening, or decoding eleven large bitmaps.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { stat } from 'node:fs/promises'
import images from '../mahjong/art/room-previews.json' with {type:'json'}

const file=name=>fileURLToPath(new URL('../mahjong/art/'+name+'.webp',import.meta.url))
const w=256,h=144,cols=4
const pieces=await Promise.all(images.map(async(name,i)=>({
  input:await sharp(file(name)).resize(w,h).png().toBuffer(),
  top:Math.floor(i/cols)*h,left:i%cols*w,
})))
const result=await sharp({create:{width:cols*w,height:Math.ceil(pieces.length/cols)*h,channels:3,background:'#153935'}})
  .composite(pieces).webp({quality:79,effort:5}).toFile(file('room-previews'))
const full=(await Promise.all(images.map(name=>stat(file(name))))).reduce((s,f)=>s+f.size,0)
console.log('Room preview sheet',pieces.length,'cards',full,'to',result.size,'bytes')
