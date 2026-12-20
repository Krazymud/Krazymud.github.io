export const buildings = {
  cabin: { name: '云朵客房', cost: 46, wood: 5, effect: '多接 2 位旅客。相邻设施会给客房加成。', plus: '再添 1 张床，每趟多收 5 金币。' },
  kitchen: { name: '风铃餐厅', cost: 34, wood: 3, effect: '满足美食客。相邻每栋客房多收 6 金币。', plus: '每趟返还最多 2 份餐食。' },
  garden: { name: '屋顶花园', cost: 38, wood: 4, effect: '每航日收获 2 份食材。相邻温泉额外恢复 6 体力。', plus: '收成提高到 4 份食材。' },
  spa: { name: '云雾温泉', cost: 54, wood: 5, effect: '每趟恢复 9 体力，每栋相邻客房再加 3。', plus: '额外恢复 6 体力。' },
  scope: { name: '星砂观测台', cost: 60, wood: 6, effect: '额外发现一条航线，可进入沉星遗迹。', plus: '每趟收集 2 份漂木。' },
  stage: { name: '流萤剧场', cost: 64, wood: 6, effect: '乐团不再打扰喜静旅客，住满 3 人可赚 15 金币。', plus: '演出收入翻倍。' },
} as const
export type Facility = keyof typeof buildings
export const facilities = Object.keys(buildings) as Facility[]
export const ports = [
  { name: '晴帆港', subtitle: '风车与红瓦的故乡', weather: '顺风', icon: 'sun', fuel: 9, food: 3, wood: 2, gold: 4, sky: ['#73bed6','#f9e5b5','#ffe9c4'] },
  { name: '蜜橘湾', subtitle: '落日会把橘子染甜', weather: '暖风', icon: 'fruit', fuel: 12, food: 6, wood: 1, gold: 0, sky: ['#e59180','#ffd593','#fff2bd'] },
  { name: '流萤森林', subtitle: '在树冠间点亮一千盏灯', weather: '薄雾', icon: 'leaf', fuel: 16, food: 2, wood: 5, gold: 0, sky: ['#429e9a','#b4e4c3','#fff3b3'] },
  { name: '雪铃峰', subtitle: '冰川为鲸歌伴奏', weather: '细雪', icon: 'snow', fuel: 13, food: 2, wood: 2, gold: 9, sky: ['#7993c9','#c4dff6','#f8e6ed'] },
  { name: '鸣雷群礁', subtitle: '穿过闪电，拾取雷晶', weather: '雷雨', icon: 'storm', fuel: 29, food: 1, wood: 4, gold: 38, sky: ['#353964','#9681ad','#e2a691'] },
  { name: '沉星遗迹', subtitle: '云层下的古老天文城', weather: '星雨', icon: 'star', fuel: 25, food: 1, wood: 6, gold: 44, sky: ['#142954','#5269a2','#cf90a8'] },
  { name: '月桂王国', subtitle: '在极光中迎来远方来信', weather: '极光', icon: 'moon', fuel: 32, food: 4, wood: 4, gold: 60, sky: ['#152750','#487d92','#a9e8cf'] },
]
export const relics = [
  {name:'风车铜铃', place:'修复旧灯塔',cost:68, clue:'带一位手艺人来帮忙。', need:'聘请一位领班', gift:'每趟额外收获 1 漂木', ending:'灯塔亮了，鲸群也跟着哼起那支久违的小调。'},
  {name:'太阳果种',place:'重开果园',cost:88,clue:'种子要用第一道朝阳唤醒。',need:'拥有屋顶花园',gift:'花园每日多收 2 食材',ending:'金色的果子一颗接一颗，挂成了漫山的日出。'},
  {name:'余音八音盒',place:'萤火虫首演',cost:115,clue:'月光照上舞台，萤火虫便会现身。',need:'拥有剧场，至少一位爱热闹的旅客入住',gift:'演出售票收益 +20',ending:'空了很久的舞台，亮起了整片夜空。'},
  {name:'雪心石',place:'引出地底暖泉',cost:125,clue:'小心打穿冰层，让热流穿过鲸背。',need:'温泉与花园相邻',gift:'每次抵达额外恢复 5 体力',ending:'第一滴热水落下的时候，雪地里开出了一朵小花。'},
  {name:'磁暴罗盘',place:'收集闪电',cost:165,clue:'把风暴里最亮的一瞬装进罗盘。',need:'至少 60 体力、4 份漂木',gift:'远航耗费减少 6 体力',ending:'从今天起，那些轰鸣的闪电会为你们指路。'},
  {name:'陨星棱镜',place:'重组远古星盘',cost:225,clue:'镜面两端要同时对准遗迹的倒影。',need:'观测台升至二级',gift:'每趟额外获得 2 星光',ending:'失散在群岛间的光点，拼出了一头鲸的模样。'},
  {name:'月桂冠',place:'举办王国晚宴',cost:360,clue:'女王在等一间真正的五星旅店。',need:'已获 3 枚奖章，至少 4 人入住',gift:'每位旅客多付 6 金币',ending:'云鲸轻轻低头，接过属于你们俩的月桂冠。'},
] as const

export const guests = [
  ['赤尾邮差','栖栖','还有一封信，要在花开前送到。','garden',2,'fox','quiet',18, '每趟多带回 2 份食材'],
  ['行脚面包师','栗子','我想借个烤炉，烤一点云朵面包。','kitchen',1,'bear','warm',16,'每位客人的房费 +5'],
  ['极光领航员','白芍','雪停以前，借我一池温水吧。','spa',3,'rabbit','quiet',23,'每段航程少耗 5 体力'],
  ['萤火虫乐团','七弦','我们只在日落之后排练。','stage',2,'moth','loud',27,'演出不再受人数限制'],
  ['观星学徒','北辰','我把故乡的坐标写在了星图上。','scope',5,'cat','quiet',25,'无需观测台也能进入遗迹'],
  ['修船木匠','榛果','能把那只小风车借我看一眼吗？','cabin',0,'otter','warm',15,'每趟额外打捞 2 份漂木'],
  ['追雷摄影师','阿响','我听说雷晶能照亮整座城市。','scope',4,'fox','loud',26,'鸣雷群礁的收入 +35'],
  ['王室糕点师','桃酥','想要做出一小块月亮的味道。','kitchen',6,'rabbit','warm',24,'每天免费供应第一份餐食'],
  ['种子商人','芽芽','听说蜜橘湾还有最后一株太阳花。','garden',1,'cat','warm',19,'花园每趟额外收获 2 食材'],
  ['巡游剧作家','回声','把戏演给满天的星星看吧。','stage',5,'bear','loud',23,'每位满意旅客再给 8 金币'],
  ['冰川医生','小满','要让云鲸也泡个暖暖的澡。','spa',3,'otter','warm',22,'每次喂食多恢复 12 体力'],
  ['山谷风琴师','弦月','让海风吹进每一根琴管。','cabin',0,'moth','loud',21,'满房时收获额外 2 颗星'],
] as const

export type GuestId = number
export const guestBook = guests.map(([job,name,quote,want,port,species,temper,fee,skill],id) =>
  ({job,name,quote,want,port,species,temper,fee,skill,id}))
export type Guest = typeof guestBook[number]

export const events = [
  { title: '第一封空邮', story: '码头留下一只无人认领的木匣，里面是给新店主的开航礼。', choices: [
    { name:'拆成建材', text:'漂木 +3', wood:3 }, { name:'把匣子当花盆', text:'食材 +4，亲密 +1', food:4, bond:1 },
  ] },
  { title:'顺风邮袋', story:'一群燕子请你们代送邮件。它们付得很大方，邮袋却比看起来重。', choices:[
    {name:'捎上邮袋',text:'金币 +28，体力 −12',gold:28,hp:-12}, {name:'换一段顺风',text:'体力 +10',hp:10},
  ] },
  { title:'云鲸低烧', story:'萤火虫乐团准备演出，鲸背却烫得厉害。水箱只够做一件事。', choices:[
    {name:'散热水浴',text:'食材 −2，体力 +32，亲密 +2',food:-2,hp:32,bond:2}, {name:'点亮舞台',text:'金币 +24，体力 −10；有温泉免消耗',gold:24,hp:-10},
  ] },
  { title:'暴风里的求救灯',story:'一艘迷航的小艇在求援。救援需要拆下一些栏杆。',choices:[
    {name:'搭一座浮桥',text:'漂木 −3，星光 +3，亲密 +2',wood:-3,stars:3,bond:2}, {name:'放飞信鸥',text:'星光 +1',stars:1},
  ] },
  { title:'流星落在窗台',story:'一颗微微发烫的星核在夜里长出两片新叶。',choices:[
    {name:'送到拍卖会',text:'金币 +35',gold:35}, {name:'喂给云鲸',text:'亲密 +4，体力 +12',bond:4,hp:12},
  ] },
  { title:'天气收藏家',story:'旅客想换走一瓶晨雾，开出的两种报酬都让人心动。',choices:[
    {name:'换一张星图',text:'星光 +2', stars:2}, {name:'换一箱食材',text:'食材 +5',food:5},
  ] },
  { title:'夜市的最后一盏灯',story:'商队即将离港，木料商急着清空货舱。',choices:[
    {name:'买下整箱',text:'金币 −16，漂木 +6',gold:-16,wood:6}, {name:'帮忙卸货',text:'金币 +12，亲密 +1',gold:12,bond:1},
  ] },
  { title:'悬浮灯塔',story:'一座尚未点亮的灯塔悬在云边。鲸歌能把它唤醒。',choices:[
    {name:'请云鲸唱歌',text:'体力 −14，星光 +4',hp:-14,stars:4}, {name:'原地听风',text:'体力 +18',hp:18},
  ] },
] as const
export const blessings = [
  {name:'轻羽风帆', effect:'每级航程体力 −2'}, {name:'满盈茶罐',effect:'每级每日多收 1 食材'}, {name:'镀金房卡',effect:'每级每位旅客多付 3 金币'},
]
