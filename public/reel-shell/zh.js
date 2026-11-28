// 中文版：设置里选了「中文」（localStorage 的 aroll.lang = 'zh'）才生效，英文版这里什么都不做。
// 规矩（她 10.30-10.31 定的，详见 darkroom/中文版.md）：片头全英文；所有镜头框四角的角标不改；胶片、冲印单、看片台纸上的印字不改；
// 第 4 幕页面那两行标题不改；照片墙的小纸牌和贴纸不改；书旁边那一堆、借书卡、读书卡不改。
// 换字是整句对整句（roll-link.js 在网页文字、画布 fillText 上换），所以这里只放「要换」的句子，没列出来的就保持英文。
(()=>{
let lang='zh';try{lang = localStorage.getItem('aroll.lang') || 'zh'}catch(e){}
window.ROLL_LANG=lang;
// 中文字体：英文版也要有——客人在换片页写的中文（照片背面、信……）不跟语言变，可也得用手写中文字体写出来（11.01）
window.ZH_FONT={
  // 英文字体缺中文字的时候用哪个中文字体顶上：好玩的手写 → 沐瑶软笔；花体签名 → 清松手写体 8；衬线、打字机 → 霞鹜文楷；小标签 → 写意体
  fonts:[
    [/Reenie|Allura|Sacramento|Corinthia|Ephesis|Herr Von|Mrs Saint/i,'ZH Kai'],
    [/./,'ZH Kai']],
  // 某一幕想换别的中文字体就写在这里，比如 'tray.html':[[/Reenie/i,'JasonHandwriting8']]（10.31 试过清松，她说还是原来的好）
  fontsFor:{},
  // 10.31 起放在我们自己服务器上（font/zh/，出处见那里的 LICENSE.txt），不再现拿外面的
  fontCSS:['font/zh/122/result.css','font/zh/943/result.css','font/zh/802/result.css'],
};
if(lang!=='zh')return;
const MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
window.ZH={
  // 每一幕自己的句子（按网页文件名分开，免得一个短词在别的地方被误换）
  page:{
    'roll.html':{
      'settings':'设置','audio':'声音','view':'画面与纪念','vault':'暗房','music':'音乐','on':'开','off':'关','volume':'音乐音量','sound':'音效音量','clarity':'清晰度',
      'smooth':'流畅','standard':'标准','sharp':'清晰','polaroids':'拍立得','take them home':'带它们回家','scenes':'幕次',
      'opening':'片头','radio':'收音机','notes':'留言','lists':'清单','wall':'照片墙','language':'语言',
      'sync':'同步','darkroom':'暗房','lock':'上锁','retry':'重试',
      'developing the next frame…':'正在显影…','loading the next reel':'正在显影…',
      'the eight from the wall · front and back':'照片墙上那八张 · 正面和背面','download photos':'下载照片','print & cut':'打印下来剪',
      'just a moment…':'稍等一下…','getting the prints ready…':'正在冲印…',
      'cut along the dashed line · fold on the dotted line · glue the backs together · print at 100% (actual size)':'沿虚线剪下 · 在点线处对折 · 背面粘起来 · 打印时选「实际大小」',
      'Gymnopédie No.1 · Erik Satie':'《吉诺佩蒂》第一号 · 萨蒂','Liebestraum No.3 · Franz Liszt':'《爱之梦》第三号 · 李斯特',
      'Let Me Call You Sweetheart · Lewis James, 1924':'《让我叫你甜心》· 刘易斯·詹姆斯，1924','Comfort · imaboo':'《Comfort》· imaboo'},
    'index.html':{
      'settings':'设置','audio':'声音','view':'画面与纪念','vault':'暗房','music':'音乐','on':'开','off':'关','volume':'音乐音量','sound':'音效音量','clarity':'清晰度',
      'smooth':'流畅','standard':'标准','sharp':'清晰','polaroids':'拍立得','take them home':'带它们回家','scenes':'幕次',
      'opening':'片头','radio':'收音机','notes':'留言','lists':'清单','wall':'照片墙','language':'语言',
      'sync':'同步','darkroom':'暗房','lock':'上锁','retry':'重试',
      'developing the next frame…':'正在显影…','loading the next reel':'正在显影…',
      'the eight from the wall · front and back':'照片墙上那八张 · 正面和背面','download photos':'下载照片','print & cut':'打印下来剪',
      'just a moment…':'稍等一下…','getting the prints ready…':'正在冲印…',
      'cut along the dashed line · fold on the dotted line · glue the backs together · print at 100% (actual size)':'沿虚线剪下 · 在点线处对折 · 背面粘起来 · 打印时选「实际大小」',
      'Gymnopédie No.1 · Erik Satie':'《吉诺佩蒂》第一号 · 萨蒂','Liebestraum No.3 · Franz Liszt':'《爱之梦》第三号 · 李斯特',
      'Let Me Call You Sweetheart · Lewis James, 1924':'《让我叫你甜心》· 刘易斯·詹姆斯，1924','Comfort · imaboo':'《Comfort》· imaboo'},
    'opening.html':{'roll it, darling':'宝宝，往下看'},
    'frame-lists.html':{'Some things':'有些东西','take time':'要慢慢','to develop':'才显影','tear here':'从这里撕开'},
    'frame-c.html':{
      'pull me':'拉我','scroll down':'往下滚','swipe down':'往下划','On air · request line':'正在直播 · 点歌热线','Now playing · Side A ·':'正在播放 · A 面 ·','pick a song ▴':'换一首 ▴',
      'Gymnopédie No.1':'《吉诺佩蒂》第一号','Erik Satie':'萨蒂','Liebestraum No.3':'《爱之梦》第三号','Franz Liszt':'李斯特',
      'Let Me Call You Sweetheart':'《让我叫你甜心》','Lewis James, 1924':'刘易斯·詹姆斯，1924','Comfort':'《Comfort》'},
    'frame-e.html':{'Some things':'有些东西','take time':'要慢慢','to develop':'才显影','tear here':'从这里撕开'},
    'wall.html':{
      'follow the red thread →':'顺着红线走 →','tap to turn it over':'点一下，翻过来','something on the back. tap to turn it over':'背面写了字，点一下翻过来',
      'tap anywhere to pin it back':'随便点哪儿，把它钉回去','tap outside to pin it back':'点外面，钉回去','buy more film. (and snacks)':'再买点胶卷。（还有零食）',
      'for the next one.':'留给下一张','for the first one.':'留给第一张','add photo':'+ 挂新照片','to end →':'到末尾 →','polaroids':'拍立得',
      'remove photo':'从墙上取下','confirm remove?':'确认取下？','delete photo':'撕下这张'},
  },
  // 带数字、拼起来的句子
  rx:{},
  // 客人在换片页填的字（信、票、署名、书里那些）不跟着语言变：客人写什么就是什么（她 10.31 定的）
  // 片尾字幕整份换（客人改不了这里）；片名 A Roll for Two 保持英文
  credits:[
    ['big','A Roll <em>for Two</em>'],
    ['role','导演'],['name','{both}'],
    ['role','主演'],['name','你<em>和</em>我'],
    ['ph',-3],['ph',4],
    ['role','拍摄器材'],['name','一台胶片机'],
    ['role','冲洗于'],['name','第七暗房'],
    ['role','音乐'],['name','<em>{song}</em>'],
    ['ph',2],['ph',-4],
    ['role','出品'],['name','第七暗房'],
    ['role','特别感谢'],['name','每一张拍糊了的'],
    ['red','下一卷见'],
  ],
};
Object.assign(window.ZH,window.ZH_FONT);
})();
