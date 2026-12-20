// Coordinates and tap radii share the same 720 × 480 artboard. Each row of six
// describes one difficulty band. Positions refer to features of the drawing.
export const clues = {
  sun:'太阳与月亮', cloud:'云朵上的雨滴', birds:'飞鸟数量', flag:'旗尾形状', balloon:'气球条纹', star:'星星造型',
  lighthouse:'灯塔条纹', sail:'帆船的帆', gem:'宝石形状', wheel:'轮辐数量', flower:'花瓣数量', leaf:'叶子方向',
  sign:'指路牌方向', pot:'花盆里的枝叶', window:'窗格形状', chimney:'烟囱上的白烟', cat:'小猫的表情', lamp:'灯笼流苏',
  mug:'杯子把手方向', heart:'爱心的形状', clock:'钟表指针', letter:'信封上的封印', bread:'面包上的切口', bowl:'碗里的筷子',
  fish:'小鱼方向', bubble:'气泡数量', shell:'贝壳花纹', weed:'海草分叉', eye:'眼睛开合', bolt:'螺丝帽形状',
  planet:'行星光环', antenna:'天线分叉', rocket:'火箭舷窗', moon:'月球陨石坑', paw:'脚印趾数', book:'书脊数量',
  tree:'树冠层数', snow:'雪花造型', present:'礼盒缎带', hat:'帽子上的绒球', bell:'铃铛数量', pane:'车窗乘客',
  stripe:'车身标志', tail:'尾鳍亮斑', lampPost:'路灯数量', anchor:'船锚横杆', chime:'风铃吊坠', wave:'浪花数量',
} as const

export type SymbolName = keyof typeof clues
export type Detail = { type: SymbolName; x: number; y: number; radius: number }
type Placements = [SymbolName,number,number,number][]
function scene(name:string, sky:string[], details:Placements) {
  return { name, sky, spots: details.map(([type,x,y,radius])=>({type,x,y,radius})) }
}
export const scenes = [
  scene('云鲸的晴休日',['#65b9d6','#b5e4e5','#ffdfac'],[
    ['sun',590,84,42],['lighthouse',115,112,38],['balloon',263,65,32],['tree',240,208,34],['flag',517,163,30],['pot',480,231,28],
    ['window',356,211,24],['chimney',410,134,24],['cloud',39,210,27],['gem',427,326,24],['eye',572,308,22],['sail',604,419,26],
    ['tail',104,251,20],['birds',416,56,22],['star',352,301,19],['heart',504,342,17],['wave',160,417,23],['flower',275,280,18],
  ]),
  scene('深夜面馆',['#28335d','#704770','#fd8e76'],[
    ['lamp',140,204,36],['lamp',573,212,36],['bowl',358,330,39],['cat',480,303,37],['sign',67,364,32],['pot',639,369,32],
    ['sun',633,62,28],['window',657,155,22],['mug',219,324,23],['clock',223,122,24],['chimney',422,44,24],['letter',455,388,24],
    ['paw',291,391,20],['star',106,60,18],['heart',490,120,18],['bolt',238,219,16],['fish',357,218,24],['flower',92,280,18],
  ]),
  scene('星环补给站',['#14213f','#374883','#aa7f9f'],[
    ['planet',139,108,56],['rocket',589,145,47],['moon',441,73,35],['antenna',325,153,34],['sign',112,347,33],['flag',600,310,32],
    ['sun',661,51,26],['gem',259,384,23],['eye',329,242,25],['wheel',480,364,29],['window',447,240,26],['flower',644,400,23],
    ['bolt',330,332,17],['star',254,62,18],['star',69,202,17],['heart',397,298,17],['bubble',488,155,18],['stripe',197,279,20],
  ]),
  scene('水下邮筒',['#278aa2','#115b7e','#152d55'],[
    ['fish',171,131,38],['shell',192,389,36],['weed',624,362,43],['anchor',92,301,36],['letter',375,306,32],['fish',586,153,32],
    ['bubble',254,69,26],['eye',298,188,26],['window',407,175,26],['gem',492,398,25],['star',536,261,25],['antenna',367,91,24],
    ['heart',657,249,18],['bolt',241,236,16],['bolt',468,225,17],['leaf',274,336,18],['paw',375,397,20],['bubble',70,65,22],
  ]),
  scene('雪岭缆车',['#7699c2','#c6d7ed','#ffe6c1'],[
    ['tree',121,298,43],['sun',537,74,40],['tree',562,335,45],['present',439,398,34],['hat',257,331,30],['pane',349,187,33],
    ['flag',148,103,27],['lampPost',660,304,31],['birds',266,36,26],['window',439,187,26],['cloud',61,171,25],['sign',170,398,32],
    ['snow',668,83,22],['snow',237,193,18],['bell',451,266,20],['stripe',337,263,17],['paw',586,426,23],['heart',254,408,18],
  ]),
  scene('午睡画室',['#f2c192','#ffddab','#bd7c58'],[
    ['cat',177,338,44],['flower',391,221,44],['pot',610,315,41],['clock',573,97,38],['book',150,199,32],['mug',505,370,33],
    ['cloud',168,83,29],['sun',87,64,26],['present',271,410,30],['letter',382,389,28],['chime',265,139,27],['window',658,165,24],
    ['paw',89,411,20],['star',401,64,21],['heart',518,229,19],['leaf',610,219,20],['bolt',313,282,18],['bread',630,399,25],
  ]),
  scene('海岸慢车',['#d17b86','#ffbf8b','#fbe6a9'],[
    ['sun',159,94,44],['pane',213,271,34],['pane',463,271,34],['lighthouse',623,131,41],['sail',483,115,34],['tree',648,359,44],
    ['wheel',185,358,25],['wheel',487,358,25],['clock',340,254,25],['lampPost',74,252,31],['flag',279,159,27],['cloud',330,56,30],
    ['birds',64,115,22],['star',535,54,19],['stripe',342,329,21],['flower',275,417,18],['leaf',563,396,20],['bolt',570,315,17],
  ]),
  scene('橘子岛码头',['#45aabe','#f3d989','#ade3cf'],[
    ['balloon',131,75,40],['sail',301,123,44],['cat',476,316,36],['pot',601,316,35],['fish',155,394,36],['sun',595,71,40],
    ['cloud',421,63,26],['flag',540,160,28],['anchor',258,269,28],['sign',70,229,33],['bread',359,318,28],['wheel',578,399,28],
    ['wave',183,207,24],['birds',200,127,20],['chime',646,236,22],['gem',390,158,18],['heart',461,231,18],['flower',432,399,21],
  ]),
]
export const animated = new Set<SymbolName>(['clock','flag','fish','cloud','birds','planet','sun','wheel','chime','flower','lamp','balloon','star','snow','eye','antenna','bubble','bell','leaf'])
