// All words and tables of the game. Owner: DIRECTOR.
export const TITLE = '牽光', SUBTITLE = '四盞賣剩的花燈';
export const CHARS = {
  koi:    { name: '阿鯉', tag: '怕水的鯉魚燈', perk: '穿梭恢復得最快', color: '#ff6a3d', flaw: '下雨天沒有人想買紙做的魚。' },
  crane:  { name: '鶴立', tag: '怕高的紙鶴燈', perk: '光線牽得最遠',   color: '#bfe9ff', flaw: '掛在竿子上會發抖，客人以為壞了。' },
  fox:    { name: '胡實', tag: '不會說謊的狐狸燈', perk: '光線最燙，靠近時更強', color: '#ffc247', flaw: '客人問「好看嗎」，牠會老實回答。' },
  dragon: { name: '龍哥', tag: '常被當成蚯蚓的龍燈', perk: '多一格燈火，救人更快', color: '#6fe0a0', flaw: '「老闆，這盞蚯蚓怎麼賣？」' },
};
export const CHAR_IDS = ['koi', 'crane', 'fox', 'dragon'];
export const DIFFS = { easy: { name: '散步', desc: '燈火多，墨怪慢。先聊天也沒關係。' }, normal: { name: '逛夜市', desc: '剛好的熱鬧，記得牽好。' }, hard: { name: '颱風夜', desc: '紙做的還敢出門？' } };
export const STAGES = [
  { id: 's1', no: '第一夜', name: '屋簷上的夜市', sub: '把路燈一盞一盞牽亮' },
  { id: 's2', no: '第二夜', name: '雨竹溪', sub: '紙做的，千萬別淋雨' },
  { id: 's3', no: '第三夜', name: '墨海', sub: '天黑到連黑都看不見' },
  { id: 'boss', no: '最後一夜', name: '月亮的床', sub: '噓，牠還沒睡' },
];
export const UPGRADES = {
  long:   { name: '長棉線', desc: '你的光線牽得更遠' },
  thick:  { name: '雙股線', desc: '你的光線燒得更快' },
  wax:    { name: '蠟封', desc: '燈火上限多 1 格' },
  spring: { name: '竹彈簧', desc: '穿梭更快恢復' },
  trail:  { name: '燭淚', desc: '穿梭後留下一道火痕' },
  bell:   { name: '銅鈴', desc: '穿梭到達時震散墨彈' },
  ember:  { name: '餘燼', desc: '救人更快，對方多亮 1 格' },
  magnet: { name: '招月', desc: '月屑會自己飛過來' },
  knot:   { name: '平安結', desc: '你的光線剪不斷' },
};
export const HOWTO = [
  { t: '牽', d: '你和夥伴之間，永遠牽著一條光。靠得越近，光越亮、越燙。' },
  { t: '燒', d: '用光線掃過墨怪、墨彈和路燈。站在哪裡，就是你的招式。' },
  { t: '穿梭', d: '沿著光線衝到夥伴身邊，途中不會受傷。兩人同時互衝，就是「交梭」。' },
  { t: '重燃', d: '夥伴熄了別慌，牽住他一會兒就會再亮。全部熄滅才算輸。' },
];
const n = (who, text, mood = 'normal') => ({ who, text, mood });
export const CUTS = {
  prologue: { scene: 'title', lines: [
    n('narr', '元宵夜，收攤時間。'),
    n('granny', '賣剩四盞。算了，明年再賣。'),
    n('granny', '奇怪，我的月亮呢？', 'surprised'),
    n('narr', '月亮不見了。沒有月亮，元宵就不算過完；沒過完，就還不能收攤。'),
    n('dragon', '等等。所以只要把月亮找回來，今晚就還能再賣？', 'happy'),
    n('crane', '月亮在天上。我怕高。', 'scared'),
    n('koi', '路上會下雨嗎？我是紙做的。', 'scared'),
    n('fox', '老實說，我們賣不掉是有原因的。'),
    n('dragon', '我賣不掉，是因為大家都說我是蚯蚓。', 'angry'),
    n('fox', '老實說，很像。'),
    n('dragon', '……手牽好，出發！', 'happy'),
  ] },
  after1: { scene: 's1', lines: [
    n('mothqueen', '你們好亮喔。我可以每天晚上來看你們嗎？', 'happy'),
    n('koi', '妳剛剛差點把我抱到燒起來。', 'scared'),
    n('mothqueen', '月亮被一團好大好大、毛毛的黑抱走了。往竹林那邊。'),
    n('crane', '毛毛的黑？'),
    n('fox', '老實說，我不想知道那是什麼。', 'scared'),
  ] },
  after2: { scene: 's2', lines: [
    n('crab', '抱歉，我是裁縫。看到線就想剪，職業病。', 'sad'),
    n('crab', '那團黑也來過，問我能不能把夜晚改短一點。'),
    n('koi', '改短一點？為什麼？', 'surprised'),
    n('crab', '牠沒說。牠只是一直往我的燈旁邊靠。'),
    n('dragon', '前面就是墨海了。龍過海，天經地義。', 'happy'),
    n('fox', '老實說，蚯蚓過海我沒看過。'),
  ] },
  after3: { scene: 's3', lines: [
    n('whale', '……原來我背上有星星。', 'happy'),
    n('whale', '我一直以為，自己只是比較大塊的黑。'),
    n('crane', '你載我們飛這麼高，我居然沒有發抖。', 'happy'),
    n('fox', '老實說，你從剛剛抖到現在。'),
    n('whale', '月亮就在上面。小聲一點，牠很容易醒。'),
  ] },
  bossIntro: { scene: 'boss', lines: [
    n('koi', '那團黑……是一隻貓？', 'surprised'),
    n('cat', '……誰？', 'sleepy'),
    n('dragon', '把月亮還來！', 'angry'),
    n('cat', '不要。這是我的。', 'angry'),
    n('cat', '……你們中間那條線，會動耶。', 'happy'),
    n('fox', '老實說，我有不好的預感。', 'scared'),
  ] },
  ending: { scene: 'ending', lines: [
    n('cat', '你們怎麼不怕？那麼黑。', 'sad'),
    n('koi', '怕啊。所以才要牽著。', 'happy'),
    n('narr', '夜其實怕黑。它每天都要關燈，卻從來沒有人留一盞給它。'),
    n('cat', '月亮還你們。那……燈，怎麼賣？', 'sad'),
    n('dragon', '你看清楚，我是龍喔。', 'happy'),
    n('cat', '我知道啊。', 'happy'),
    n('fox', '老實說，我要哭了。', 'sad'),
    n('granny', '四盞都要？那算你便宜一點。', 'happy'),
    n('narr', '夜用一把星星付了錢。從此天黑的時候，總有四盞燈亮著。'),
    n('granny', '收攤囉。', 'happy'),
  ] },
};
// short bubbles during play; sim emits {t:'talk', key}
export const TALK = {
  move:   ['koi', '往前飛！靠近彼此，光會更亮。'],
  lamp:   ['crane', '用我們中間的光，把路燈掃亮。'],
  moth:   ['fox', '墨蛾來了。讓光線切過牠們。'],
  dash:   ['dragon', '按「穿梭」，沿著光線衝到夥伴那裡！'],
  snip:   ['koi', '剪刀燕！牠會剪斷我們的光！'],
  queen:  ['mothqueen', '好漂亮的燈！讓我抱一下！'],
  rain:   ['koi', '下雨了下雨了下雨了！'],
  cloud:  ['crane', '飛高一點，從雲的旁邊切過去。……好高。'],
  squid:  ['fox', '光線擋得住墨彈。老實說，我剛剛才發現。'],
  gust:   ['crane', '起風了，牽緊！'],
  crab:   ['crab', '線頭！好多線頭！別動，我幫你們剪！'],
  dark:   ['dragon', '好黑。靠近一點，我不是怕，我是龍。'],
  stone:  ['fox', '硯龜太硬了，要用穿梭撞牠。'],
  mix:    ['koi', '前面的燈都熄了，我們一盞一盞牽回來。'],
  whale:  ['crane', '是鯨魚！牠背上有燈，點亮它們！'],
  cat1:   ['cat', '線！線！那條線是我的！'],
  cat2:   ['cat', '喵嗚！不可以搔那裡！'],
  cat3:   ['cat', '……燈呢？月亮呢？好黑，我不要！'],
  cat3b:  ['koi', '牠在發抖。把燈都點起來，快！'],
};
export const FAIL = ['紙做的，別逞強。再牽一次。', '婆婆說：熄了就再點，又不是什麼大事。', '老實說，剛剛那樣不行。', '龍哥說他只是在休息。', '下次大家不要站同一邊。'];
export const BOTNAME = { koi: '阿鯉', crane: '鶴立', fox: '胡實', dragon: '龍哥' };
export const AWARDS = { dmg: ['最燙的線', '燒掉最多墨怪'], lamps: ['點燈王', '點亮最多路燈'], cross: ['默契一百分', '交梭次數最多'], revives: ['救火隊長', '重燃最多夥伴'], dash: ['坐不住', '穿梭次數最多'], downs: ['最需要燈罩', '熄了最多次，也回來最多次'] };
export const CREDITS = [['企劃．導演', 'Claude'], ['程式．美術．音樂', 'Claude 和牠的分身們'], ['出題人', 'PP'], ['字型', '霞鶩文楷 TC、思源宋體（OFL）'], ['連線', 'PeerJS（MIT）'], ['特別感謝', '所有怕黑，還是出門了的人']];
