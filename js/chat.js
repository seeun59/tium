// Plant chat that works offline. It reads weather, steps and time, so the same words get different answers.
const last = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c < 11172 ? c % 28 : 0; };
export const josa = (w, a, b) => w + (last(w) ? a : b); // josa('틔우미','이','가')
const pick = a => a[Math.floor(Math.random() * a.length)];

export function scene(c) { // the three scenarios in the design
  if (c.steps >= c.goal) return 'achieved';
  if (c.steps < 500 && (c.hour >= 15 || c.hour < 5)) return 'low';
  return 'day';
}
export function greeting(c) {
  const s = scene(c), left = Math.max(0, c.reward - c.steps);
  if (s === 'achieved') return { text: c.wet ? '비 오는데도 나갔다 왔어?! 대박이야 🥹\n오늘 목표 달성! 희귀 씨앗 받았어!' : '오늘 목표 달성! 정말 대단해 🥹\n희귀 씨앗이 도착했어!', reward: 'seed' };
  if (s === 'low') return { text: '...오늘 많이 힘들어?\n나도 좀 기운이 없네. 말 걸어줘서 다행이야.' };
  if (c.steps >= c.reward) return { text: `벌써 ${c.steps.toLocaleString()}보나 걸었네! 영양제 받아 가 💊\n목표까지 ${(c.goal - c.steps).toLocaleString()}보 남았어.`, reward: 'vitamin' };
  if (c.wet) return { text: '밖에 비가 오나 봐. 빗소리 들려? 🌧\n오늘은 창가에서 같이 쉬어도 좋겠다.' };
  if (c.hour >= 21 || c.hour < 5) return { text: '오늘 하루 어땠어? 🌙\n나는 이제 잎을 살짝 접고 쉬는 중이야.' };
  return { text: `오늘 날씨 ${c.weather === '맑음' ? '진짜 좋다~' : '걷기 괜찮은데?'}\n밖에 나갔다 왔어? ${left ? '나 햇빛 좀 더 받고 싶어 🌞' : ''}` };
}

const CRISIS = /죽고\s*싶|죽을래|죽어버|자살|자해|사라지고\s*싶|살기\s*싫|끝내고\s*싶/;
export const isCrisis = t => CRISIS.test(t);

export function reply(t, c, name) {
  const left = Math.max(0, c.reward - c.steps), toGoal = Math.max(0, c.goal - c.steps), night = c.hour >= 21 || c.hour < 5;
  if (isCrisis(t)) return { text: '그렇게 힘들었구나. 말해줘서 고마워.\n나는 앱 속 식물이라 충분히 도와줄 수 없어. 지금 바로 사람과 이야기해 줘.', crisis: true };
  if (/그냥\s*쉴|쉴게|쉬고\s*싶|못\s*나가겠/.test(t)) return { text: '쉬어도 돼. 억지로 안 해도 괜찮아.\n내일 또 얘기하자 🌿', care: true };
  if (/나가\s*볼게|나갈게|걸어\s*볼게|걸을게|다녀올게|갔다\s*올게/.test(t)) return { text: `좋아! 천천히 다녀와, 기다릴게 🌿\n${left ? `${left.toLocaleString()}보만 더 걸으면 영양제를 줄 수 있어.` : toGoal ? `목표까지 ${toGoal.toLocaleString()}보야.` : '오늘은 이미 충분히 걸었어!'}`, walk: true };
  if (/나가기\s*싫|귀찮|우울|힘들|외로|지쳤|지쳐|무기력|슬퍼|불안|스트레스/.test(t)) return { text: pick([`그럴 수도 있어. 나도 가끔 햇빛 없어도\n버티잖아. ${c.wet ? '창문만 살짝 열어볼까? 🪟' : '편의점이라도 같이 갈까? 🏪'}`, '오늘은 조금 무거운 날이구나.\n말해줘서 고마워. 물 한 잔 마시고 창문만 열어볼까? 🪟']), quick: ['그래, 잠깐 나가볼게', '오늘은 그냥 쉴게'] };
  if (/아직|못\s*나갔|안\s*나갔|집에만/.test(t)) return { text: left ? `그렇구나! 우리 같이 조금만 걸어볼까?\n${left.toLocaleString()}보만 더 하면 영양제 줄 수 있어 🌱` : `그래도 ${c.steps.toLocaleString()}보나 걸었는걸?\n이미 잘하고 있어 🌱`, quick: c.wet ? null : ['그래, 잠깐 나가볼게', '오늘은 그냥 쉴게'] };
  if (/나갔다|다녀왔|걸었|산책했|갔다\s*왔/.test(t)) return { text: c.steps > 500 ? `오늘 ${c.steps.toLocaleString()}보 걸었네! 덕분에 나도 기분이 좋아졌어 ☀️` : '정말? 잘했어! ☀️\n홈에서 걸음 수를 기록하면 보상도 받을 수 있어.' };
  if (/날씨|비\s*와|더워|추워|우산|미세먼지/.test(t)) return { text: c.live ? `지금 ${c.weather}, ${c.temp}℃야. ${c.wet ? '우산 꼭 챙겨! ☔' : c.temp < 5 ? '따뜻하게 입고 나가자 🧣' : c.temp > 28 ? '더우니까 그늘로 걷자 🧢' : '걷기 좋은 날이야 🌿'}` : '아직 날씨를 못 불러왔어.\n홈에서 날씨 카드를 눌러 위치를 허용해 줘 ☁️' };
  if (/걸음|몇\s*보|목표|얼마나/.test(t)) return { text: toGoal ? `지금 ${c.steps.toLocaleString()}보야. 목표까지 ${toGoal.toLocaleString()}보 남았어 👟` : `${c.steps.toLocaleString()}보! 오늘 목표는 이미 달성했어 🌟` };
  if (/잘\s*자|굿나잇|자야겠|졸려/.test(t)) return { text: '오늘 정말 고생했어. 잘 자~ 🌙\n내일도 같이 나가자!' };
  if (/물\s*줘|물\s*줄|목말|영양제/.test(t)) return { text: '고마워! 뿌리까지 시원하다 💧\n너도 물 한 잔 마셔.' };
  if (/고마|사랑|좋아해|최고|귀여/.test(t)) return { text: pick(['헤헤, 나도 네가 있어서 좋아 💚', '그 말 들으니까 새잎이 날 것 같아 🌱']) };
  if (/어디|추천|뭐\s*하|심심/.test(t)) return { text: c.wet ? '비 오니까 실내가 좋겠다.\n가까운 서점이나 도서관은 어때? 📚' : night ? '밤이니까 집 앞 한 바퀴만 어때?\n밝은 길로만 다녀와 🌙' : '가까운 공원 나무 하나 골라서\n사진 찍어 오기, 어때? 🌳' };
  if (/안녕|하이|반가|ㅎㅇ|hello/i.test(t)) return { text: `안녕! ${josa(name, '이야', '야')} 🌿\n오늘은 어떤 하루야?` };
  if (/배고|밥|먹었|점심|저녁/.test(t)) return { text: '나는 햇빛이 밥이야 ☀️\n너는 따뜻한 거 챙겨 먹었어?' };
  if (/시험|과제|공부|학교|일이|회사/.test(t)) return { text: '집중하느라 고생이 많아.\n50분 했으면 5분만 창밖 보면서 쉬자 🍃' };
  return { text: pick(['응응, 더 들려줘 🌿', '그랬구나. 그때 기분은 어땠어?', '옆에서 듣고 있어 🍃\n오늘 제일 기억나는 순간은 뭐야?']) };
}
