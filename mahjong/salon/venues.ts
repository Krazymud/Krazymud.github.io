import tea from '../art/venues/tea.webp'
import alley from '../art/venues/alley.webp'
import loft from '../art/venues/loft.webp'
import rain from '../art/venues/rain.webp'
import bamboo from '../art/venues/bamboo.webp'
import club from '../art/venues/club.webp'
import home from '../art/venues/home.webp'
import sea from '../art/venues/sea.webp'

// Colour and environment travel together; tile finish remains an independent choice.
export const venues={
  tea:{title:'私人茶室',image:tea,scene:'bamboo',felt:'#175e49',wood:'#985127',edge:'#d4a861',lamp:'#fff0ce',cup:'#8e482c',air:'grove'},
  alley:{title:'老街麻将馆',image:alley,scene:'bamboo',felt:'#236748',wood:'#9e643d',edge:'#bca17d',lamp:'#ffe5bc',cup:'#fff8db',air:'grove'},
  loft:{title:'现代棋牌室',image:loft,scene:'snow',felt:'#3d5262',wood:'#55463b',edge:'#a6b5c0',lamp:'#fff8f2',cup:'#1e2a30',air:'water'},
  rain:{title:'雨夜包间',image:rain,scene:'snow',felt:'#134963',wood:'#5c3729',edge:'#c69157',lamp:'#ffe0bc',cup:'#214855',air:'rain'},
  bamboo:{title:'山间竹舍',image:bamboo,scene:'bamboo',felt:'#39624d',wood:'#c69350',edge:'#d6bd80',lamp:'#fbffe0',cup:'#afc89b',air:'grove'},
  club:{title:'贵宾金厅',image:club,scene:'lantern',felt:'#722735',wood:'#683521',edge:'#f0b54a',lamp:'#ffd59c',cup:'#f6d9a0',air:'water'},
  home:{title:'家庭客厅',image:home,scene:'lantern',felt:'#306b58',wood:'#e1b57e',edge:'#d7ac6b',lamp:'#ffdda2',cup:'#fbf6da',air:'water'},
  sea:{title:'海景度假屋',image:sea,scene:'bamboo',felt:'#166572',wood:'#bf7946',edge:'#f1b975',lamp:'#ffdfbd',cup:'#6ecbc5',air:'shore'},
} as const
export type Venue=keyof typeof venues
export type Background=Venue|'illustrated'
export type Setting=typeof venues[Venue]
export const airNames={water:'溪水环境声',rain:'窗外雨声',shore:'海浪声',grove:'竹林风声'}
export type Ambience=keyof typeof airNames
