import { FAN, face, KONG_POINTS, LIMIT, nameOf, terminals, valueOf, waits,
  type Bonus, type Face, type Meld, type Pattern, type Tile } from './rules'

// Each group is separated visually. Only the groups explicitly marked as
// melds have been called. This matters for concealed pairs and exposed kongs.
export interface Example {
  title: string
  groups: Face[][]
  called?: Meld['kind'][]
  note: string
  bonus?: Bonus
}

export function exampleHand(example: Example){
  const copies=new Uint8Array(34)
  const hand:Tile[]=[], melds:Meld[]=[]
  let kong=0
  example.groups.forEach((group,i)=>{
    const tiles=group.map(f=>{
      if(!Number.isInteger(f)||f<0||f>=copies.length||copies[f]>=4)throw Error('示例牌无效或超过四张同牌')
      return f*4+copies[f]++
    })
    const kind=example.called?.[i]
    if(kind){
      melds.push({kind,tiles})
      if(kind!=='pong')kong+=KONG_POINTS[kind==='concealed'?'暗杠':kind==='open'?'明杠':'补杠']
    }else hand.push(...tiles)
  })
  return {hand,melds,kong}
}

export const lesson:Example={
  title:'碰碰胡配混一色',
  groups:[[27,27,27],[0,0,0],[4,4,4],[31,31,31],[8,8]],
  called:['pong'],
  note:'四组都是三张一样的牌，算碰碰胡。数牌只有万，另有东风和红中，算混一色。',
}

// Use the engine's actual waits for the exercise. The third red dragon is
// still in the wall when the learner discards the seven of bamboo.
const practice=exampleHand(lesson)
export const outsider=24
export const practiceHand=practice.hand.filter(t=>t!==31*4+2)
export const practiceFaces=practiceHand.map(face)
export const practiceWaits=waits(practiceHand,practice.melds)

const chicken:Example={
  title:'普通鸡胡',groups:[[0,1,2],[12,13,14],[19,20,21],[30,30,30],[6,6]],
  note:'三门数牌加北风也可以胡。这手有顺子也有刻子，没有额外番，接炮得底分。',
}
const dragonPairs:Example={
  title:'龙七对',groups:[[0,0],[0,0],[1,1],[10,10],[15,15],[22,22],[28,28]],
  note:'四张一万没开杠，可以拆成两对，也算一根。龙七对的分数就是七对乘上根的倍数。',
}

export const examples:Example[]=[
  chicken,
  lesson,
  {title:'清一色带根',groups:[[13,13,13],[12,13,14],[15,16,17],[15,16,17],[9,9]],called:['pong'],
    note:'全是筒，算清一色。碰过三张五筒，手里还有一张五筒，合起来算一根。没开杠，就没有杠分。'},
  {title:'暗杠后开花',groups:[[0,0,0,0],[10,11,12],[22,23,24],[3,4,5],[27,27]],called:['concealed'],bonus:'杠上花',
    note:'暗杠一万先得 2 分。胡牌时四张一万算一根，补摸的牌刚好让你胡，再算杠上花。'},
  dragonPairs,
  {title:'清七对封顶',groups:[[9,9],[10,10],[11,11],[12,12],[13,13],[14,14],[15,15]],
    note:'七对和清一色各加两番。两种都算，已经达到单次胡牌上限。'},
  {title:'封顶再加杠',groups:[[31,31,31,31],[32,32,32],[33,33,33],[2,3,4],[19,19]],called:['concealed'],
    note:'红中暗杠，发财和白板各三张，算大三元。单次胡牌最多 16 分，已经拿到的暗杠分照样保留。'},
]

export function scoreExample(sample:Example,self:boolean){
  const {hand,melds,kong}=exampleHand(sample)
  const win=valueOf(hand,melds,sample.bonus==='杠上花'||self,sample.bonus)
  if(!win)throw Error('无效的教学牌型')
  return {win,kong}
}

type GuideName = Pattern|'龙七对'
type Entry = {
  name: GuideName
  meaning: string
  tip: string
  faces?: Face[]
  alias?: string
}

export const catalogue:{section:string;items:Entry[]}[]=[
  {section:'常见的胡法',items:[
    {name:'鸡胡',meaning:'凑齐四组和一对，牌型本身没有额外的番。',tip:'0 番也能胡。对方打给你得 1 分，普通自摸得 2 分。',faces:chicken.groups.flat()},
    {name:'平胡',meaning:'四组都是顺子，最后一对是数牌。',tip:'顺子是同一门连着的三个数字，比如三、四、五筒。将牌要用万、筒或条。',faces:[0,1,2,3,4,5,11,12,13,19,20,21,26,26]},
    {name:'碰碰胡',alias:'大对子 对对胡',meaning:'四组都由相同的牌组成，另有一对。',tip:'三张一样叫刻子，开过杠也算一组。自己摸成刻子也行，不必真的碰四次。',faces:[0,0,0,11,11,11,20,20,20,31,31,31,5,5]},
    {name:'七对',alias:'七小对',meaning:'手里的 14 张牌正好配成七对。',tip:'不能碰或开杠。四张一样可以当两对，还能多算一根。',faces:[0,0,8,8,9,9,12,12,21,21,24,24,27,27]},
    {name:'龙七对',meaning:'七对里有四张相同的牌，至少有一根。',tip:'下例四张一万算两对。七对 ×4，再算一根 ×2，共 ×8。多一根再翻一次，已经算过的根不重复算。',faces:dragonPairs.groups.flat()},
  ]},
  {section:'看花色和数字',items:[
    {name:'混一色',meaning:'只用一种数牌，再加字牌。',tip:'例如只有万、东风和红中。有万又有筒就不算混一色。',faces:lesson.groups.flat()},
    {name:'清一色',meaning:'整手只有万、只有筒或只有条。',tip:'碰出去或杠出去的牌也要看。多一张字牌就不算清一色。',faces:[9,9,9,10,11,12,12,13,14,14,15,16,17,17]},
    {name:'混幺九',meaning:'只有一、九和字牌，数牌和字牌都要有。',tip:'例如一万、九条、红中、白板各三张，再加一对东风。',faces:[0,0,0,26,26,26,31,31,31,33,33,33,27,27]},
  ]},
  {section:'看中发白、东南西北',items:[
    {name:'小三元',meaning:'中、发、白有两种成组，另一种做将。',tip:'例如三个红中、三个发财和一对白板。还要补齐另外两组。',faces:[31,31,31,32,32,32,33,33]},
    {name:'小四喜',meaning:'四种风里，三种成组，另一种做将。',tip:'例如东南西各三张，加一对北风。还要再凑一组。',faces:[27,27,27,28,28,28,29,29,29,30,30]},
  ]},
  {section:'胡牌时还能加番',items:[
    {name:'带根',alias:'四张一样',meaning:'每凑齐四张一样的牌，就多一番。',tip:'开杠算根，碰过三张、手里留一张也算根。两根就翻两次。杠分另算。',faces:[13,13,13,13]},
    {name:'金钩钓',alias:'单钓',meaning:'四组都已经碰或杠，只剩一张等配对。',tip:'手里剩一张七条，再来一张七条就胡。这张单牌叫单钓。',faces:[24,24]},
    {name:'杠上花',alias:'杠上开花',meaning:'杠后补摸的牌，正好让你胡。',tip:'这次算自摸。先乘上杠上花的倍数，最后再加自摸的 1 分。'},
    {name:'杠上炮',meaning:'对方杠后刚补摸，打出的牌让你胡。',tip:'这番加给胡牌的人。对方已经拿到的杠分仍保留。'},
    {name:'抢杠胡',meaning:'对方想补杠，你正好能胡这张牌。',tip:'只能抢补杠。你胡了，对方这次补杠没成功，也拿不到这笔杠分。'},
    {name:'海底捞月',alias:'海底自摸',meaning:'摸到牌墙最后一张，刚好自摸。',tip:'如果这张也是杠后补摸，只算杠上花这一种特殊情况。'},
    {name:'海底炮',meaning:'牌墙摸空后，对方最后打出的牌让你胡。',tip:'若同一张也是杠上炮，只算杠上炮，不重复翻倍。'},
  ]},
  {section:'直接拿满 16 分',items:[
    {name:'十三幺',alias:'十三么',meaning:'三门的一和九，加上七种字牌，再重复其中一种。',tip:'一万、九万、一筒、九筒、一条、九条，再加东南西北中发白，各拿一张。第 14 张和其中任意一张配对。不能碰或开杠。下例多一张红中。',faces:[...terminals,31]},
    {name:'大三元',alias:'中发白',meaning:'红中、发财、白板各凑一组刻子或杠。',tip:'还需要一组和一对。下例另有一二三万和一对六筒。中、发、白碰出来也算。',faces:[31,31,31,32,32,32,33,33,33,0,1,2,14,14]},
    {name:'大四喜',meaning:'东、南、西、北各成一组刻子或杠，再配一对。',tip:'任意一对都可以做将。下例用五筒做将。',faces:[27,27,27,28,28,28,29,29,29,30,30,30,13,13]},
    {name:'字一色',meaning:'整手都用东南西北中发白。',tip:'字牌不能连成顺子。仍然要凑四组和一对，或凑成七对。',faces:[27,27,27,28,28,28,29,29,29,31,31,31,32,32]},
    {name:'清幺九',meaning:'整手只用一和九，没有字牌。',tip:'万、筒、条可以混着用。这里的“幺”指数字一。',faces:[0,0,0,8,8,8,9,9,9,26,26,26,18,18]},
    {name:'十八罗汉',meaning:'已经开了四次杠，最后凑成一对。',tip:'每次杠都补摸一张。四组杠占 16 张，再加一对，一共 18 张。每笔杠分照算。'},
  ]},
]

export const definitions=new Map<string,Entry>(catalogue.flatMap(group=>group.items.map(item=>[item.name,item] as const)))

export function guideFans(name:GuideName){
  if(name==='龙七对')return FAN.七对+FAN.带根
  return name in FAN?FAN[name as keyof typeof FAN]:null
}
export function rateText(name:GuideName){
  const n=guideFans(name)
  if(n===null)return LIMIT+' 分'
  const unit=name==='带根'?'每根 ':''
  return unit+n+' 番 · ×'+2**n+(name==='龙七对'?' 起':'')
}

export const waitNames=practiceWaits.map(w=>nameOf(w.face)).join('、')
