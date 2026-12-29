import { measure,slotYaw,project,unproject,rest,tilt,type Pose,type View,type Frame } from './space.ts'

export function tableFrame(frame:Frame,stageTop:number,stageBottom:number):View {
  const {width:w,height:h}=frame
  const far=unproject(frame,0,h*.014).y
  const near=unproject(frame,0,h*.98).y
  const half=unproject(frame,w*.992,h*.98).x
  const rail=Math.min(w*.019,h*.042)
  const top=Math.min(far-rail,unproject(frame,0,stageTop+5).y)
  const bottom=unproject(frame,0,stageBottom-3).y
  const unit=Math.min((top-bottom)/24.68,half/14.4)
  const spare=Math.max(0,top-bottom-24.68*unit)
  // Split unused depth on taller tablets instead of pinning play against
  // the top rail. Leave clearance for the rear rack over a two-high wall.
  const cy=top-13.74*unit-.54*spare
  // Physical positions are in tile units. Every bank has the same pitch;
  // side banks are parallel to the corresponding side rails.
  const rimX=Math.max(12.07*unit,Math.min(half-rail-unit*1.2,half*.792))
  const bankX=Math.min(rimX-unit*2.26,Math.max(unit*9.79,half*.561))
  return {...frame,far,near,half,rail,unit,cy,bankX,bankY:9.7*unit+.24*spare,
    rimY:12.08*unit+.38*spare,rimX,pieces:[]}
}

export function seatAxis(v:View,seat:number,lateral:number,radial:number) {
  const sin=[0,1,0,-1][seat],cos=[1,0,-1,0][seat]
  return {x:lateral*cos+radial*sin,y:v.cy+lateral*sin-radial*cos}
}
export function stackTile(v:View,seat:number,pile:number,level:number):Pose {
  const size=v.unit
  const pt=seatAxis(v,seat,(pile-8)*1.018*size,seat%2?v.bankX:v.bankY)
  return {key:'wall-'+seat+'-'+pile+'-'+level,face:-1,seat,place:'wall',...pt,
    z:(.34+level*.682)*size,size,pitch:0,roll:0,yaw:slotYaw(seat),back:true,emphasis:0}
}

// A three-row river keeps the top of a double stack from hiding the
// fourth row at a grazing angle. Use lateral space first on wide phones.
export function riverSlot(v:View,seat:number,index:number,count:number) {
  const wide=Math.min(10,Math.max(7,Math.floor(7+(v.bankX/v.unit-9.78)*1.5)))
  const maxColumns=seat%2?7:wide
  const columns=Math.max(maxColumns,Math.ceil(count/3))
  const size=v.unit*maxColumns/columns
  const radius=(seat%2?wide*.52+1.31:4.62)*v.unit
  const pt=seatAxis(v,seat,(index%columns-(columns-1)/2)*size*1.05,radius+Math.floor(index/columns)*1.417*size)
  return {...pt,size}
}

// The near tray is intentionally enlarged for fingers. It is one line at
// constant elevation, parallel to the rail. The tiles rest on their own edge
// and their centres project onto the same tap targets in all orientations.
const stand=tilt+.305
export function naturalZoom(v:View,y:number,buttonWidth:number){
  const worldPerPixel=unproject(v,0,y,v.unit*rest(stand)).k
  return v.unit/Math.max(.001,worldPerPixel*buttonWidth*.96)
}
function tray(v:View,el:HTMLElement,pt:{x:number;y:number},slot:number,place:Pose['place'],selected:boolean,turned:boolean,zoom?:number):Pose{
  const pitch=place==='hand'&&!turned?stand:0
  if(turned)pt.y-=el.offsetHeight*.65*(zoom??1)
  const width=el.offsetWidth*(turned?.944:.96)
  let size=v.unit
  const lift=selected?.17:0
  if(!zoom)for(let i=0;i<4;i++)size=width*unproject(v,pt.x,pt.y,(rest(pitch)+lift)*size).k
  const z=(rest(pitch)+lift)*size
  const p=unproject(v,pt.x,pt.y,z)
  return {key:place+'-0-'+slot,place,seat:0,face:Number(el.dataset.face),size,x:p.x,y:p.y,z,
    pitch,yaw:0,roll:0,back:Number(el.dataset.face)<0,emphasis:selected?1:Number(el.classList.contains('matched'))*.9,
    drawn:el.parentElement!.classList.contains('drawn'),selected}
}
export function readLayout(root:HTMLElement,winner=-1,natural=false):View {
  const frame={width:root.clientWidth,height:root.clientHeight}
  const centre=measure(root)
  const stage=root.querySelector<HTMLElement>('.stage')!
  // The HTML action strip grows when claims or waits appear. It must
  // never resize the world or move the walls during a live transition.
  const hand=root.querySelector<HTMLElement>('.hand')!
  const small=getComputedStyle(root).getPropertyValue('--compact-table').trim()==='1'
  const trayTop=centre(hand).y-hand.offsetHeight*.5
  const stageBottom=small ? trayTop-Math.max(9,frame.height*.028)
    : Math.min(frame.height*.73,trayTop-Math.min(104,frame.height*.14))
  const v=tableFrame(frame,Math.round(centre(stage).y-stage.offsetHeight*.5),Math.round(stageBottom))
  const u=v.unit
  const button=hand.querySelector<HTMLElement>('.hand-tile')
  const zoom=natural && button?.offsetWidth ? naturalZoom(v,centre(hand).y,button.offsetWidth) : undefined
  if(zoom){
    root.dataset.proportion='natural'
    hand.style.setProperty('--hand-zoom',String(zoom))
  }else{
    delete root.dataset.proportion
    hand.style.removeProperty('--hand-zoom')
  }
  const nodes=(s:string)=>Array.from(root.querySelectorAll<HTMLElement>(s))
  for(let i=0;i<4;i++){
    const rack=i?'.side-'+i+' .rack':'.hand'
    const concealed=nodes(i?rack+' > span > .piece':'.hand-tile > .piece')
    const melds=nodes(rack+' > .set > .piece')
    const piles=nodes(rack+' > .set[title="补杠"]')
    const length=(concealed.length+melds.length-piles.length-1)*1.022
    let stacked=0
    const yaw=slotYaw(i)
    const pitch=-1.04
    const radius=i%2?v.rimX:v.rimY
    for (const [n,el] of [...melds,...concealed].entries()){
      const hand=n>=melds.length
      const index=n-(hand?melds.length:0)
      const face=Number(el.dataset.face)
      const place=hand?'hand':'set'
      const body=el.parentElement!
      const drawn=body.classList.contains('drawn')
      const selected=body.getAttribute('aria-pressed')==='true'
      const stackedTile=!hand && body.title==='补杠' && el===body.lastElementChild
      // A promoted kong may precede several complete melds. Inserting
      // its fourth tile must not steal the following meld's identity.
      const key=hand?[place,i,index].join('-'):
        [place,i,body.dataset.meld,Array.from(body.children).indexOf(el)].join('-')
      if(stackedTile) {
        const lower=v.pieces.at(-2)!
        v.pieces.push({...lower,key,face,z:lower.z+lower.size*.682})
        stacked++
        continue
      }
      if(!i){
        const pose=tray(v,el,centre(el),Number(body.dataset.index??index),place,selected,winner===0&&hand,zoom)
        if(!hand){
          pose.key=key
          if(body.title==='暗杠' && winner!==0 && (el===body.firstElementChild||el===body.lastElementChild)){
            pose.back=true;pose.face=-1
          }
        }
        v.pieces.push(pose)
        continue
      }
      const angle=hand && winner!==i?pitch:0
      const inset=small && i%2 ? (i===1?1:-1)*Math.min(1.66,.72+Math.max(0,length/2-6.1)):0
      const lateral=((n-stacked)*1.022-length/2+(drawn?.24:0)+inset)*u
      const pt=seatAxis(v,i,lateral,radius-(winner===i?.25:0)*u)
      v.pieces.push({key,place,seat:i,face,size:u,...pt,z:u*rest(angle),
        pitch:angle,roll:0,yaw,back:face<0,emphasis:Number(el.classList.contains('matched'))*.9,drawn})
    }
    const pond=nodes('.side-'+i+' .river > span > .piece')
    for(const [j,el] of pond.entries()){
      const {size,...pt}=riverSlot(v,i,j,pond.length)
      const face=Number(el.dataset.face)
      const recent=el.parentElement!.classList.contains('recent')
      v.pieces.push({key:'river-'+i+'-'+j,place:'river',seat:i,face,size,...pt,z:size*.34,yaw,pitch:0,roll:0,
        back:false,emphasis:recent?.95:Number(el.classList.contains('matched'))*.8})
      if(recent){
        const at=project(v,pt.x,pt.y,size*.71)
        root.style.setProperty('--recent-left',at.x+'px')
        root.style.setProperty('--recent-top',at.y+'px')
        root.style.setProperty('--recent-size',at.k*size+'px')
      }
    }
    nodes('.bank-'+i+' > i').forEach((el,j)=>{
      const layers=Number(el.dataset.layers)
      for(let level=0;level<layers;level++){
        const tile=stackTile(v,i,j,level)
        tile.top=!!el.dataset.next && level===layers-1
        tile.tail=!!el.dataset.tail && level===layers-1
        v.pieces.push(tile)
      }
    })
  }
  return v
}
