import { moreQuestions } from './dailyQuestionsExtra'

export interface DailyQuestion {
  id: string
  category: string
  prompt: string
}

export const DAILY_QUESTIONS: DailyQuestion[] = [
  { id: 'q01', category: '回忆', prompt: '如果可以重新体验我们一起度过的某一天，你会选哪一天？' },
  { id: 'q02', category: '心意', prompt: '最近我做的哪一件微不足道的小事，让你觉得被温柔对待了？' },
  { id: 'q03', category: '日常', prompt: '如果今晚突然不用早睡也没事要做，你最想和我在家干什么？' },
  { id: 'q04', category: '未来', prompt: '想象五年后的一个普通周六早上，醒来时我们的生活是什么样子？' },
  { id: 'q05', category: '默契', prompt: '你觉得我们两个最相像、或者最互补的地方是什么？' },
  { id: 'q06', category: '回忆', prompt: '第一次见到对方时，心里闪过的第一个念头是什么？' },
  { id: 'q07', category: '心意', prompt: '什么时候你会突然觉得“有你在真是太好了”？' },
  { id: 'q08', category: '日常', prompt: '如果明天一起放一天假，只许去同一个街区散步吃饭，你想去哪？' },
  { id: 'q09', category: '未来', prompt: '下一个想和我一起解锁的季节或天气是什么（比如初雪、海风或秋夜）？' },
  { id: 'q10', category: '默契', prompt: '用三样东西来形容我们的关系，你会选什么？' },
  { id: 'q11', category: '回忆', prompt: '我们拍过的所有照片里，你私心里最喜欢哪一张？为什么？' },
  { id: 'q12', category: '心意', prompt: '如果给你十秒钟悄悄夸我一句平时不太好意思说的话，你会说什么？' },
  { id: 'q13', category: '日常', prompt: '两个人一起吃过最难忘的一顿饭，或者最喜欢的一道“深夜食堂”？' },
  { id: 'q14', category: '未来', prompt: '有没有一件一直想拉着我尝试、但还没找到机会一起做的小事？' },
  { id: 'q15', category: '默契', prompt: '我生气、犯困或者开心的时候，通常会有什么连我自己都没发现的小动作？' },
  { id: 'q16', category: '回忆', prompt: '是从哪一个瞬间开始，你觉得我们之间不只是朋友或心动了？' },
  { id: 'q17', category: '心意', prompt: '最近有没有什么小烦恼，其实一直想听我拍拍你说没关系？' },
  { id: 'q18', category: '日常', prompt: '在逛超市或便利店时，看见什么一定会顺手给对方也拿一份？' },
  { id: 'q19', category: '未来', prompt: '如果我们在远方租一间带阳台的小屋住上一周，你打算先去哪里？' },
  { id: 'q20', category: '默契', prompt: '对方说的哪句话或哪句口头禅，现在已经不知不觉被你传染了？' },
  { id: 'q21', category: '回忆', prompt: '有没有一次天气不太好或计划被打乱的出门，结果反而变成了很甜的回忆？' },
  { id: 'q22', category: '心意', prompt: '如果此刻有一张可以立刻寄给三个月后我们的明信片，你想写些什么？' },
  { id: 'q23', category: '日常', prompt: '两个人窝在家里放一首钢琴曲时，最适合搭配什么样的饮品或点心？' },
  { id: 'q24', category: '未来', prompt: '等退休之后，我们每天傍晚的固定散步路线会是什么样？' },
  { id: 'q25', category: '默契', prompt: '在我身上，你最喜欢哪个“反差感”？' },
  { id: 'q26', category: '回忆', prompt: '记得我送过你或为你挑过的东西里，你觉得最懂你的一个是哪件？' },
  { id: 'q27', category: '心意', prompt: '如果最近要互换一天生活，你最担心我做不好你的哪件事？' },
  { id: 'q28', category: '日常', prompt: '深夜睡前最常聊的话题，或者你最喜欢听我讲什么故事？' },
  { id: 'q29', category: '未来', prompt: '明年这时候回头看，希望我们已经一起完成了清单上的哪三件事？' },
  { id: 'q30', category: '默契', prompt: '选一首歌或一段旋律，当作今年我们的专属背景乐吧。' },
  { id: 'q31', category: '回忆', prompt: '一起看过的电影或展览里，散场后聊得最久的是哪一部？' },
  { id: 'q32', category: '心意', prompt: '今天这一刻，你心里对我打分的“喜爱指数”想怎么描述？' },
  { id: 'q33', category: '日常', prompt: '如果周末一起下厨做两菜一汤，各自负责哪一道才不会打架？' },
  { id: 'q34', category: '未来', prompt: '下一场说走就走的短途旅行，想去海边、山里还是古镇？' },
  { id: 'q35', category: '默契', prompt: '你觉得我什么时候看起来最认真、最好看？' },
  { id: 'q36', category: '回忆', prompt: '哪一次分别或等车的时候，让你特别想紧紧抱住对方？' },
  { id: 'q37', category: '心意', prompt: '写一个你最近发现的、我比以前进步或改变的小地方。' },
  { id: 'q38', category: '日常', prompt: '如果养一只属于我们的小动物或一盆植物，想叫它什么名字？' },
  { id: 'q39', category: '未来', prompt: '今年接下来的日子里，最想帮对方分担哪件小辛苦？' },
  { id: 'q40', category: '默契', prompt: '把今天的天空、风和心情连在一起，给今天起一个电影片名吧。' },
]

for (const [category, prompts] of moreQuestions) {
  for (const prompt of prompts) {
    DAILY_QUESTIONS.push({ id: 'q' + (DAILY_QUESTIONS.length + 1), category, prompt })
  }
}

export function pickQuestionForDate(todayIso: string, offset = 0): DailyQuestion {
  // Use a fixed common year for stable month/day pairs. Both steps are coprime to 365.
  const [, month, day] = todayIso.split('-').map(Number)
  if (month === 2 && day === 29 && offset === 0) {
    return { id: 'leap', category: '特别一页', prompt: '平白多出来的这一天，你想陪我做哪件平时舍不得花时间的事？' }
  }
  const ordinal = (Date.UTC(2001, month - 1, day) - Date.UTC(2001, 0, 1)) / 86_400_000 || 0
  const index = (ordinal * 137 + offset * 23) % DAILY_QUESTIONS.length
  return DAILY_QUESTIONS[(index + DAILY_QUESTIONS.length) % DAILY_QUESTIONS.length]
}
