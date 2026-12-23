import { greeting, reply, josa, isCrisis } from './chat.js';
import { analyzeRoom, describe, bestSpot, drawGrid, lightName } from './room.js';
import * as gemini from './gemini.js';
let p3; const three = async () => p3 ||= await import('./plant3d.js'); // the 3D library loads only when needed

// ---------- state ----------
const KEY = 'tium-v2', $ = (s, r = document) => r.querySelector(s), view = $('#view'), layer = $('#layer');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmt = n => Math.round(n).toLocaleString('ko-KR');
const START = [
  { id: 'aretheria', name: '아레테리아', img: 'assets/aretheria.webp', level: 2, light: 'mid', date: '26.05.09', prompt: '라임색 하트 잎을 가진 작은 새싹 식물, 둥근 베이지 화분', spec: { leaf: 'heart', color: '#9bd12f', count: 4, size: .8, seed: 11 } },
  { id: 'monstera', name: '몬스텔라', img: 'assets/monstera.webp', level: 1, light: 'mid', date: '26.06.09', prompt: '3D rendered baby monstera plant in a round matte tan-beige ceramic pot. Only 1-2 tiny whole leaves (no splits yet), bright lime green, short thin stems. Clay render style, smooth and glossy like a toy figurine.', spec: { leaf: 'sword', color: '#c3cf6a', count: 4, size: .5, seed: 5 } },
  { id: 'spathiluna', name: '스파틸루나', img: 'assets/spathiluna.webp', level: 5, light: 'low', date: '26.04.09', prompt: '윤기 나는 짙은 초록 잎, 달빛을 닮은 흰 백합 꽃', spec: { leaf: 'heart', color: '#2f6b34', count: 9, size: 1, seed: 21, flower: { type: 'lily', color: '#f7f5ea' } } },
  { id: 'dracobloom', name: '드라코블룸', img: 'assets/dracobloom.webp', level: 4, light: 'high', date: '26.03.21', prompt: '노란 줄무늬가 있는 긴 잎 사이로 분홍 꽃이 피는 식물', spec: { leaf: 'sword', color: '#3f7f3a', tip: '#cfd66b', count: 12, size: 1.25, seed: 33, flower: { type: 'blossom', color: '#f3b6c6' } } },
];
const RARE = [
  ['루나리스', '달빛을 닮은 반투명 흰 꽃, 은은하게 빛나는 둥근 잎', '🌙', '달빛 꽃'], ['비리디아', '라임색 고사리 잎에 작은 별 모양 흰 꽃, 귀여운', '🌿', '별꽃 고사리'],
  ['아쿠아티스', '딥틸 잎, 푸른 빛 아우라가 도는 신비로운 둥근 잎', '💧', '물의 정령'], ['엠버로즈', '짙은 붉은 잎과 금빛 테두리를 가진 뾰족한 다육', '🔥', '용의 식물'],
];
const fresh = () => ({ name: '세은', goal: 8000, key: '', plants: structuredClone(START), main: 'aretheria', days: {}, shots: [], bag: { vitamin: 0, seed: 0 } });
let S; try { S = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { S = fresh(); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch {
    S.shots = S.shots.slice(0, 1); try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { toast('저장 공간이 부족해요. 안 쓰는 식물을 정리해 주세요.'); return false; }
  }
}
const today = () => S.days[day()] ||= { steps: 0, got: [], chat: [] };
const plant = id => S.plants.find(p => p.id === id) || S.plants[0], main = () => plant(S.main);
const lv = p => p.level >= 5 ? '완성!' : `Lv.0${p.level}`;
const VIT = () => Math.round(S.goal * .75 / 100) * 100; // nutrient at 75% of the goal, rare seed at 100%

// links from the earlier version and from automations: ?steps=6500&item=vitamin
const q = new URLSearchParams(location.search);
if (/^\d{1,6}$/.test(q.get('steps') || '')) { today().steps = Math.min(100000, +q.get('steps')); save(); }

let weather = null;
async function loadWeather(ask) {
  if (!navigator.geolocation) return ask && toast('이 기기에서는 위치를 쓸 수 없어요.');
  if (!ask && !(await navigator.permissions?.query({ name: 'geolocation' }).then(p => p.state === 'granted').catch(() => false))) return;
  navigator.geolocation.getCurrentPosition(async ({ coords: c }) => {
    const at = `latitude=${c.latitude.toFixed(2)}&longitude=${c.longitude.toFixed(2)}`; // rounded to about 1 km
    try {
      const [w, a] = await Promise.all([
        fetch(`https://api.open-meteo.com/v1/forecast?${at}&current=temperature_2m,relative_humidity_2m,weather_code`).then(r => { if (!r.ok) throw 0; return r.json(); }),
        fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=pm2_5`).then(r => r.json()).catch(() => null)]);
      const k = w.current.weather_code, pm = a?.current?.pm2_5;
      const [name, icon] = k <= 1 ? ['맑음', '☀️'] : k <= 3 ? ['흐림', '☁️'] : k <= 48 ? ['안개', '🌫'] : (k >= 71 && k <= 77) || k === 85 || k === 86 ? ['눈', '🌨'] : ['비', '🌧'];
      weather = { name, icon, temp: Math.round(w.current.temperature_2m), hum: w.current.relative_humidity_2m, dust: pm == null ? '-' : pm <= 15 ? '좋음' : pm <= 35 ? '보통' : pm <= 75 ? '나쁨' : '매우 나쁨', wet: name === '비' || name === '눈' };
      if (tab === 'home' && !layer.firstChild) home();
    } catch { if (ask) toast('날씨를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
  }, () => ask && toast('위치를 허용하면 우리 동네 날씨가 보여요.'), { maximumAge: 6e5, timeout: 12000 });
}
const ctx = () => ({ steps: today().steps, goal: S.goal, reward: VIT(), hour: new Date().getHours(), weather: weather?.name || '', temp: weather?.temp, wet: !!weather?.wet, live: !!weather });

// ---------- helpers ----------
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.className = 'on'; clearTimeout(tt); tt = setTimeout(() => t.className = '', 2600); }
const I = {
  home: '<path d="M4 10.5 12 4l8 6.5V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z"/><path d="M9.5 16.5h5"/>', pen: '<path d="m4 20 1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.500 19z"/><path d="m14.500 6 3.500 3.500"/>',
  scan: '<path d="M4 9V7a3 3 0 0 1 3-3h2M15 4h2a3 3 0 0 1 3 3v2M20 15v2a3 3 0 0 1-3 3h-2M9 20H7a3 3 0 0 1-3-3v-2M4 12h16"/>', cube: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9z"/><path d="m4 7.500 8 4.500 8-4.500M12 12v9"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20c.5-4 3.500-6 7.500-6s7 2 7.500 6z"/>', undo: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5 5 0 0 1 0 10H9"/>', check: '<path d="m5 13 4.500 4.500L19 7"/>', back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', up: '<path d="M12 20V5M6 11l6-6 6 6"/>', copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M5 16V6a2 2 0 0 1 2-2h8"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const sheet = (html, cls = '') => { layer.innerHTML = `<div class="dim"><section class="sheet ${cls}" role="dialog" aria-modal="true"><button class="x" data-close aria-label="닫기">${ic('close')}</button>${html}</section></div>`; $('.dim', layer).onclick = e => { if (e.target.classList.contains('dim') || e.target.closest('[data-close]')) shut(); }; $('.sheet', layer).tabIndex = -1; $('.sheet', layer).focus({ preventScroll: true }); };
let onShut; const shut = () => { onShut?.(); onShut = null; layer.innerHTML = ''; render(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && layer.firstChild) shut(); });

let tab = 'home';
const TABS = [['home', '홈'], ['pen', '식물 만들기'], ['scan', '방 스캔'], ['cube', '내 식물 3D'], ['me', '설정']];
function render() {
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button class="${k === 'scan' ? 'mid' : ''} ${tab === k ? 'on' : ''}" data-tab="${k}" aria-label="${n}" ${tab === k ? 'aria-current="page"' : ''}>${ic(k)}</button>`).join('');
  ({ home, pen: create, cube: garden, me })[tab]();
}
$('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; if (b.dataset.tab === 'scan') return scanStart(); tab = b.dataset.tab; render(); view.scrollTop = 0; };

// ---------- home ----------
function home() {
  const d = today(), pct = Math.min(100, d.steps / S.goal * 100), m = main(), now = new Date();
  const ready = [['vitamin', '💊', '영양제', VIT()], ['seed', 'assets/seed.webp', '희귀 식물 씨앗', S.goal]];
  const locked = d.steps < VIT();
  view.innerHTML = `<div class="page home">
  <header><p>안녕하세요, ${esc(S.name)} 님 👋</p><h1>오늘도 식물과 함께</h1></header>
  <button class="steps" id="walk"><span class="goal">📍 오늘 목표 <i></i> <b>${fmt(S.goal)} 걸음</b></span><span class="lab">오늘 걸음 수 · 눌러서 걷기</span><span class="bar"><i style="width:${pct}%"></i></span><img src="assets/runner.webp" alt=""><strong>${fmt(d.steps)} 걸음</strong></button>
  <div class="row"><div><h2>🌱 나만의 식물친구, 틔우미</h2><button class="tiumi" id="chat"><span class="ava"><img src="assets/tiumi.webp" alt=""></span><span class="say"><b>‘틔우미’</b> 와 대화하며<br>함께 성장하는 하루!</span></button></div>
  <button class="weather" id="wx"><b>현재 날씨</b> <small>${now.getMonth() + 1}/${now.getDate()} ${'SUN MON TUE WED THU FRI SAT'.split(' ')[now.getDay()]}</small><hr>${weather ? `<span>${weather.icon} 기온 <b>${weather.temp}℃</b></span><span>💧 습도 <b>${weather.hum}%</b></span><span>🌫 미세먼지 <b>${weather.dust}</b></span>` : '<span class="ask">📍 눌러서<br>우리 동네<br>날씨 보기</span>'}</button></div>
  <section class="reward ${locked ? 'locked' : ''}"><h2>🌱 획득 가능한 보상</h2><div>${ready.map(([k, i, n, need]) => { const got = d.got.includes(k), ok = d.steps >= need; return `<button data-got="${k}" ${!ok || got ? 'disabled' : ''}>${i.endsWith('webp') ? `<img src="${i}" alt="">` : `<em>${i}</em>`}<b>${n}</b><small>${got ? '받았어요' : ok ? '눌러서 받기' : `${fmt(need)}보에 열려요`}</small></button>`; }).join('')}</div>${locked ? '<p>걸음 수 달성 시 획득 가능해요!</p>' : ''}</section>
  ${S.bag.vitamin || S.bag.seed ? `<div class="bag">${S.bag.vitamin ? `<button data-use="vitamin">💊 ${esc(m.name)}에게 영양제 주기 <b>${S.bag.vitamin}</b></button>` : ''}${S.bag.seed ? `<button data-use="seed">🌰 희귀 씨앗 심기 <b>${S.bag.seed}</b></button>` : ''}</div>` : ''}
  <h2>🌱 내 식물 성장 현황</h2>
  <div class="grow"><button class="big" data-plant="${m.id}"><span class="badge">MAIN</span><span class="pic"><img src="${m.img}" alt=""></span><b>${esc(m.name)}</b><i>${lv(m)}</i></button><div class="list">${S.plants.filter(p => p !== m).map(p => `<button data-plant="${p.id}"><span class="pic"><img src="${p.img}" alt=""></span><span><b>${esc(p.name)}</b><i>${lv(p)}</i></span></button>`).join('')}</div></div></div>`;
}
view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'walk') walk(); else if (b.id === 'chat') chat(); else if (b.id === 'wx') { toast('위치를 확인하고 있어요.'); loadWeather(true); }
  else if (b.dataset.got) claim(b.dataset.got); else if (b.dataset.use) use(b.dataset.use); else if (b.dataset.plant) plantSheet(b.dataset.plant);
});
function claim(k) { const d = today(); if (d.got.includes(k) || d.steps < (k === 'seed' ? S.goal : VIT())) return false; d.got.push(k); S.bag[k]++; save(); toast(k === 'seed' ? '🌸 희귀 씨앗을 받았어요!' : '💊 영양제를 받았어요!'); if (!layer.firstChild) home(); return true; }
async function use(k) {
  if (!S.bag[k]) return;
  if (k === 'vitamin') {
    const m = main(); if (m.level >= 5) return toast(`${josa(m.name, '은', '는')} 이미 다 자랐어요. 다른 식물을 MAIN으로 골라 주세요.`);
    S.bag.vitamin--; m.level++; if (m.gen === '3d') m.img = (await three()).snapshot(m.spec, m.level); save(); toast(`${josa(m.name, '이', '가')} ${lv(m)}로 자랐어요! 🌱`); render();
  } else { const left = RARE.filter(r => !S.plants.some(p => p.name === r[0])), r = (left.length ? left : RARE)[Math.floor(Math.random() * (left.length || RARE.length))]; const { snapshot, parsePrompt } = await three(), spec = parsePrompt(r[1], r[0]); S.bag.seed--; const p = addPlant(r[0], r[1], spec, snapshot(spec, 1), '3d', 1); toast(`${r[2]} ${josa(p.name, '이', '가')} 싹을 틔웠어요!`); if (layer.firstChild) return; plantSheet(p.id); }
}
function addPlant(name, prompt, spec, img, gen, level = 1) {
  const n = new Date(), p = { id: 'p' + Date.now(), name, prompt, spec, img, gen, level, light: spec.glow > .4 ? 'low' : ['spike'].includes(spec.leaf) ? 'high' : 'mid', isNew: true, date: `${String(n.getFullYear()).slice(2)}.${String(n.getMonth() + 1).padStart(2, '0')}.${String(n.getDate()).padStart(2, '0')}` };
  S.plants.unshift(p); if (!save()) { S.plants.shift(); save(); } return p;
}

// ---------- walking: counts steps with the phone's motion sensor while this screen is open ----------
function walk() {
  sheet(`<h2>오늘 걸음</h2><p class="huge" id="cnt">${fmt(today().steps)}</p><p class="mut" id="wmsg">화면을 켠 채로 걸으면 휴대폰 움직임으로 걸음을 세요.</p><button class="cta" id="go">걷기 시작</button>
  <form class="inline" id="manual"><label for="num">다른 앱의 걸음 수 옮겨 적기</label><div><input id="num" type="number" inputmode="numeric" min="0" max="100000" placeholder="예: 6530"><button>저장</button></div></form>`);
  let on = false, last = 0, g = 9.8, peak = false, got = false, lock;
  const move = e => { const a = e.accelerationIncludingGravity; if (a?.x == null) return; got = true; const v = Math.hypot(a.x, a.y, a.z); g = g * .92 + v * .08; const t = e.timeStamp; if (v - g > 1.25 && !peak && t - last > 280) { peak = true; if (t - last < 2000 || !last) { today().steps++; $('#cnt').textContent = fmt(today().steps); if (today().steps % 10 === 0) save(); } last = t; } else if (v - g < .3) peak = false; };
  const stop = () => { on = false; removeEventListener('devicemotion', move); lock?.release?.().catch(() => { }); save(); };
  onShut = stop;
  $('#go').onclick = async () => {
    const b = $('#go'); if (on) { stop(); b.textContent = '걷기 시작'; $('#wmsg').textContent = '잘했어요! 걸음이 저장됐어요.'; return; }
    try { if (window.DeviceMotionEvent?.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') return toast('움직임 센서를 허용해야 걸음을 셀 수 있어요.'); } catch { return toast('움직임 센서를 켤 수 없어요.'); }
    on = true; addEventListener('devicemotion', move); b.textContent = '그만 걷기'; $('#wmsg').textContent = '걷는 중이에요. 화면을 끄지 말고 주변을 잘 살펴 주세요.';
    navigator.wakeLock?.request('screen').then(l => lock = l).catch(() => { });
    setTimeout(() => { if (on && !got && $('#wmsg')) { stop(); b.textContent = '걷기 시작'; $('#wmsg').textContent = '이 기기에는 움직임 센서가 없어요. 아래에 직접 적어 주세요.'; } }, 2500);
  };
  $('#manual').onsubmit = e => { e.preventDefault(); const v = $('#num').value; if (v === '' || +v < 0 || +v > 100000) return toast('0부터 100,000 사이로 적어 주세요.'); today().steps = Math.round(+v); save(); toast('걸음 수를 저장했어요.'); shut(); };
}

// ---------- create ----------
function create() {
  view.innerHTML = `<div class="page make"><header><h1>새로운 식물 생성하기 🪄</h1><p>${S.key ? 'Gemini 이미지 또는 3D 모델링' : '글로 쓰면 3D 식물이 돼요'}</p></header>
  <button class="card" id="write"><b>AI 식물 생성 프롬프트<br>작성하러 가기</b><em>✨</em></button><h2>💯 프롬프트 작성이 어려운 여러분을 위한!</h2><button class="card low" id="rec"><b>AI 추천 프롬프트</b><em>✍️</em></button>
  <h2>내 작업물</h2>${S.plants.map(p => `<div class="work"><button class="pic" data-plant="${p.id}" aria-label="${esc(p.name)} 보기"><img src="${p.img}" alt=""></button><div><b>${esc(p.name)}</b><small>프롬프트 작성일 : ${p.date}</small></div><button class="chip" data-prompt="${p.id}">프롬프트</button></div>`).join('')}</div>`;
  $('#write').onclick = () => write(); $('#rec').onclick = recommend;
  view.querySelectorAll('[data-prompt]').forEach(b => b.onclick = () => { const p = plant(b.dataset.prompt); sheet(`<h2 class="g">${esc(p.name)} 프롬프트</h2><p class="prompt">${esc(p.prompt)}</p><div class="btns"><button class="ghost" id="cp">${ic('copy')} 복사</button><button class="cta" id="re">이 글로 다시 만들기</button></div>`); $('#cp').onclick = () => navigator.clipboard?.writeText(p.prompt).then(() => toast('복사했어요.'), () => toast('복사하지 못했어요.')); $('#re').onclick = () => write('', p.prompt); });
}
function recommend() { sheet(`<h2>AI 추천 프롬프트</h2><p class="mut">마음에 드는 글을 고르면 바로 고쳐 쓸 수 있어요.</p>${RARE.map((r, i) => `<button class="rec" data-i="${i}"><b>${r[2]} ${r[0]} — ${r[3]}</b><span>${r[1]}</span></button>`).join('')}`); layer.querySelectorAll('.rec').forEach(b => b.onclick = () => write(RARE[b.dataset.i][0], RARE[b.dataset.i][1])); }
const TAGS = ['보라색 잎', '하트 모양 잎', '고사리', '뾰족한 다육', '흰 꽃', '별 모양 꽃', '금빛 테두리', '달빛', '야광', '귀여운', '거대한', '풍성한'];
function write(name = '', text = '') {
  sheet(`<h2>AI 식물 만들기</h2><label for="pn">식물 이름</label><input id="pn" maxlength="12" value="${esc(name)}" placeholder="예: 루나리스"><label for="pt">어떤 식물인가요?</label><textarea id="pt" rows="4" maxlength="300" placeholder="예: 보라색 고사리 잎에 별 모양 흰 꽃, 달빛처럼 은은하게 빛나는 식물">${esc(text)}</textarea><div class="tags">${TAGS.map(t => `<button data-t="${t}">${t}</button>`).join('')}</div>
  ${S.key ? '<label class="sw"><input type="checkbox" id="useg"> Gemini 이미지로 만들기 (내 API 사용량이 들어요)</label>' : ''}<button class="cta" id="mk">식물 생성하기</button>`);
  layer.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const t = $('#pt'); t.value = (t.value.trim() ? t.value.trim().replace(/,$/, '') + ', ' : '') + b.dataset.t; });
  $('#mk').onclick = () => { const t = $('#pt').value.trim(), n = $('#pn').value.trim(); if (!t) { toast('어떤 식물인지 적어 주세요.'); return $('#pt').focus(); } make(n || '새싹이', t, $('#useg')?.checked); };
}
async function make(name, text, ai) {
  sheet(`<div class="load"><span class="spin"></span><h2>${ai ? 'Gemini가 그리고 있어요' : '식물을 빚고 있어요'}</h2><p class="mut">${esc(text)}</p></div>`); let gone = false; onShut = () => gone = true;
  try {
    const m = await three(), spec = m.parsePrompt(text, name); let img, gen = '3d';
    if (ai) try { img = await gemini.image(S.key, name, text); gen = 'gemini'; } catch { toast('Gemini 연결에 실패해서 3D로 만들었어요.'); }
    img ||= m.snapshot(spec, 3); if (gone) return; onShut = null;
    sheet(`<h2 class="g">${esc(name)}</h2><div class="stage">${gen === '3d' ? '<canvas id="v3"></canvas><small>돌려 보세요</small>' : `<img src="${img}" alt="">`}</div><p class="mut">${gen === '3d' ? (spec.found.length ? `글에서 ${spec.found.join(', ')}을(를) 읽어 만들었어요.` : '정해진 특징이 없어 모양을 골라 드렸어요.') + ' 이 기기에서 만든 3D 모델이에요.' : 'Gemini가 만든 이미지예요. AR에서는 비슷한 3D 모델로 보여요.'}</p><div class="btns"><button class="ghost" id="ag">다시 쓰기</button><button class="cta" id="sv">내 식물로 저장</button></div>`);
    let v; if (gen === '3d') { v = new m.Viewer($('#v3')); v.show(spec, 3); onShut = () => v.destroy(); }
    $('#ag').onclick = () => { v?.destroy(); onShut = null; write(name, text); };
    $('#sv').onclick = () => { v?.destroy(); onShut = null; const p = addPlant(name, text, spec, gen === '3d' ? m.snapshot(spec, 3) : img, gen, 3); sheet(`<div class="load"><img class="pop" src="${p.img}" alt=""><h2>${esc(name)} 저장 완료!</h2><p class="mut">방에 놓아 볼까요?</p><button class="cta" id="pl">방에 배치하기</button><button class="ghost" data-close>나중에</button></div>`); $('#pl').onclick = () => { layer.innerHTML = ''; scanStart(p.id); }; };
  } catch (e) { console.error(e); if (!gone) { onShut = null; sheet('<h2>만들지 못했어요</h2><p class="mut">이 기기에서 3D(WebGL)를 켤 수 없어요. 다른 브라우저에서 다시 해 주세요.</p>'); } }
}

// ---------- plants ----------
let viewer;
function garden() {
  viewer?.destroy(); viewer = null; const cur = plant(garden.id || S.main);
  view.innerHTML = `<div class="page garden"><header><h1>내 식물 3D</h1><p>손가락으로 돌려 보세요</p></header><div class="stage tall"><canvas id="gv" aria-label="${esc(cur.name)} 3D 모델"></canvas></div><h2 class="c">${esc(cur.name)} <i>${lv(cur)}</i></h2><p class="mut c">${lightName(cur.light)}를 좋아해요</p><div class="strip">${S.plants.map(p => `<button data-g="${p.id}" class="${p === cur ? 'on' : ''}" aria-label="${esc(p.name)}"><img src="${p.img}" alt=""></button>`).join('')}</div>
  <div class="btns"><button class="ghost" id="ar">실제 공간에 놓기 (AR)</button><button class="cta" id="pr">방 사진에 놓기</button></div>${S.shots.length ? `<h2>배치 기록</h2><div class="shots">${S.shots.map(s => `<img src="${s.img}" alt="${esc(s.name)} 배치 사진">`).join('')}</div>` : ''}</div>`;
  view.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { garden.id = b.dataset.g; garden(); });
  $('#pr').onclick = () => scanStart(cur.id); $('#ar').onclick = () => ar(cur);
  three().then(m => { const c = $('#gv'); if (!c) return; try { viewer = new m.Viewer(c); viewer.show(cur.spec, cur.level); } catch { c.replaceWith(Object.assign(new Image(), { src: cur.img })); } });
}
function plantSheet(id) {
  const p = plant(id); sheet(`<h2 class="g">${esc(p.name)} <small>${lv(p)}</small></h2><div class="stage"><img src="${p.img}" alt=""></div><p class="mut">${esc(p.prompt)}</p><div class="btns col"><button class="cta" id="a">방에 배치하기</button>${p.id !== S.main ? '<button class="ghost" id="b">MAIN 식물로 정하기</button>' : ''}<button class="ghost" id="c">3D로 보기</button>${S.plants.length > 1 ? '<button class="text" id="d">이 식물 지우기</button>' : ''}</div>`);
  $('#a').onclick = () => { layer.innerHTML = ''; scanStart(id); }; $('#b') && ($('#b').onclick = () => { S.main = id; save(); toast(`${josa(p.name, '이', '가')} MAIN 식물이 됐어요.`); shut(); }); $('#c').onclick = () => { garden.id = id; tab = 'cube'; shut(); };
  $('#d') && ($('#d').onclick = e => { if (e.target.dataset.sure) { S.plants = S.plants.filter(x => x.id !== id); if (S.main === id) S.main = S.plants[0].id; if (garden.id === id) garden.id = ''; save(); shut(); } else { e.target.dataset.sure = 1; e.target.textContent = '정말 지울까요? 한 번 더 누르면 지워져요'; } });
}
async function ar(p) {
  const m = await import('./ar.js'); if (!await m.arSupported()) return toast('이 기기는 AR을 지원하지 않아요. 방 사진에 놓기를 써 주세요.');
  const ui = $('#ar-ui'); ui.hidden = false; ui.innerHTML = `<p id="arm">📱 바닥을 천천히 비춰주세요</p><label>크기 <input id="ars" type="range" min=".5" max="2" step=".05" value="1"></label><button id="arx">끝내기</button>`;
  try { const s = await m.startAR({ spec: p.spec, level: p.level, overlay: ui, onState: k => $('#arm').textContent = k === 'ready' ? '원하는 자리를 화면에서 눌러 주세요' : '✓ 배치 완료! 다시 누르면 옮겨져요', onEnd: () => { ui.hidden = true; ui.innerHTML = ''; } }); $('#arx').onclick = s.end; $('#ars').oninput = e => s.scale(+e.target.value); }
  catch (e) { console.error(e); ui.hidden = true; ui.innerHTML = ''; toast('AR을 시작하지 못했어요. 카메라 권한을 확인해 주세요.'); }
}

// ---------- room scan ----------
let stream; const stopCam = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
const bar = (u = true, c = true) => `<div class="sbar"><button id="s-undo" aria-label="되돌리기" ${u ? '' : 'disabled'}>${ic('undo')}</button><button class="mid" id="s-shot" aria-label="다시 스캔">${ic('scan')}</button><button id="s-ok" aria-label="확인" ${c ? '' : 'disabled'}>${ic('check')}</button></div>`;
const top = `<button class="s-x" data-x aria-label="스캔 닫기">${ic('close')}</button>`;
function full(html) { layer.innerHTML = `<div class="scan">${html}</div>`; $('[data-x]', layer).onclick = shut; onShut = stopCam; return $('.scan', layer); }
function scanStart(id) {
  const pid = id || S.plants.find(p => p.isNew)?.id || S.main;
  sheet(`<h2>방 스캔하기</h2><p class="mut">방 전체와 바닥이 함께 보이게 찍어 주세요. 사진은 이 기기 안에서만 분석해요.${S.key ? ' Gemini 분석을 고르면 사진이 Google로 전송돼요.' : ''}</p><div class="btns col"><button class="cta" id="cam">📷 카메라로 비추기</button><button class="ghost" id="file">🖼 사진 고르기</button><button class="ghost" id="sample">🛋 샘플 방으로 해보기</button></div><input type="file" id="f" accept="image/*" hidden>`);
  const load = async src => { try { const im = new Image(); im.src = src; await im.decode(); scan(crop(im), pid); } catch { toast('이 사진은 열 수 없어요. JPG나 PNG로 골라 주세요.'); } };
  $('#sample').onclick = () => load('assets/sample-room.jpg'); $('#file').onclick = () => $('#f').click();
  $('#f').onchange = e => { const f = e.target.files[0]; if (!f) return; const u = URL.createObjectURL(f); load(u).finally(() => URL.revokeObjectURL(u)); };
  $('#cam').onclick = async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); } catch { return toast('카메라를 켤 수 없어요. 권한을 확인하거나 사진을 골라 주세요.'); }
    full(`<video id="v" autoplay playsinline muted></video><div class="frame"></div><p class="hint">📱 방 바닥이 보이게 비추고 눌러 주세요</p>${top}${bar(false, false)}`); const v = $('#v'); v.srcObject = stream; if (!stream) return;
    $('#s-shot').onclick = () => { if (!v.videoWidth) return; const c = crop(v); stopCam(); scan(c, pid); };
  };
}
function crop(src) { // fill the phone frame, like the camera preview does
  const w = src.videoWidth || src.naturalWidth, h = src.videoHeight || src.naturalHeight, box = $('#phone').getBoundingClientRect(), r = box.width / box.height, c = document.createElement('canvas'); c.height = 1200; c.width = Math.round(1200 * r);
  const k = Math.max(c.width / w, c.height / h); c.getContext('2d').drawImage(src, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k); return c;
}
const wait = ms => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.min(ms, 300) : ms));
async function scan(photo, pid) {
  const url = photo.toDataURL('image/jpeg', .86), A = analyzeRoom(photo), root = full(`<img class="bg" src="${url}" alt="스캔한 방"><div class="frame go"></div><p class="hint">📱 방을 살펴보고 있어요</p><p class="stat" role="status">방 스캔 중 ....</p>${top}${bar(false, false)}`);
  for (const t of ['방의 분위기, 채광을 분석하고 있어요...', '좋은 장소를 추천해드릴게요...']) { await wait(1000); if (!root.isConnected) return; $('.stat', root).textContent = t; } await wait(900); if (!root.isConnected) return;
  if (A.mean < .07) { sheet('<h2>방이 너무 어두워요</h2><p class="mut">불을 켜거나 커튼을 열고 다시 찍어 주세요.</p>'); return; }
  const R = { url, photo, A, pid, ai: null }; popup(R);
}
function room(R, inner, dark) { const r = full(`<img class="bg" src="${R.url}" alt="스캔한 방"><canvas class="grid"></canvas>${dark ? '<div class="shade"></div>' : ''}${inner}`), g = $('.grid', r); g.width = R.photo.width; g.height = R.photo.height; drawGrid(g, R.A.floor); const s = $('#s-shot', r); if (s) s.onclick = () => scanStart(R.pid); return r; }
function popup(R) {
  const p = plant(R.pid); room(R, `<p class="done">${ic('check')} 스캔 완료!</p><div class="newp"><span class="pic"><img src="${p.img}" alt=""></span><div><p>${p.isNew ? '새롭게<br>생성된 AI 식물이<br>있어요!' : `${esc(p.name)}<br>어디에 둘까요?`}</p><button id="put">배치하기</button></div></div><div class="strip in">${S.plants.map(x => `<button data-g="${x.id}" class="${x === p ? 'on' : ''}" aria-label="${esc(x.name)}"><img src="${x.img}" alt=""></button>`).join('')}</div>${top}${bar(true, true)}`);
  layer.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { R.pid = b.dataset.g; R.ai = null; popup(R); });
  $('#put').onclick = $('#s-ok').onclick = () => choose(R); $('#s-undo').onclick = () => scanStart(R.pid);
}
function choose(R) { room(R, `<div class="two"><button id="ai">AI 추천 식물 배치 하기</button><button id="own">직접 식물 배치 하기</button></div>${top}${bar(true, false)}`, true); $('#ai').onclick = () => result(R); $('#own').onclick = () => place(R, { x: .5, y: R.A.floor + (1 - R.A.floor) * .3 }, false); $('#s-undo').onclick = () => popup(R); }
function result(R) {
  const p = plant(R.pid), t = R.ai || describe(R.A, p);
  const r = full(`<img class="bg" src="${R.url}" alt="스캔한 방">${top}<section class="res"><i class="grab"></i><span class="tag">${R.ai ? 'Gemini 분석 완료' : '기기 내 분석 완료'}</span><h3>방 분위기 및 채광 분석</h3><p>${esc(t.room)}</p><h3>선택한 식물 분석</h3><p>${esc(t.plant)}</p><div class="spot"><h3>📍 AI 추천 배치 스팟</h3><b>[${esc(t.spotName)}]</b><p>${esc(t.spot)}</p></div>${R.ai ? '' : '<small>채광은 사진 밝기로 짐작한 값이에요.</small>'}${S.key && !R.ai ? '<button class="ghost" id="gm">Gemini로 더 자세히 분석 (사진 전송)</button>' : ''}<button class="cta" id="go">AR 배치하기</button></section>`);
  $('#go').onclick = () => { const s = R.ai && R.ai.x > .05 && R.ai.x < .95 && R.ai.y > R.A.floor && R.ai.y < .97 ? R.ai : bestSpot(R.A, p); place(R, s, true); };
  $('#gm') && ($('#gm').onclick = async e => { const b = e.target; b.disabled = true; b.textContent = '분석하고 있어요...'; try { const c = document.createElement('canvas'), k = 768 / R.photo.height; c.width = R.photo.width * k; c.height = 768; c.getContext('2d').drawImage(R.photo, 0, 0, c.width, c.height); const a = await gemini.analyze(S.key, c.toDataURL('image/jpeg', .8), { name: p.name, desc: p.prompt }); if (!r.isConnected) return; R.ai = a; result(R); } catch { if (r.isConnected) { b.disabled = false; b.textContent = '연결하지 못했어요. 다시 시도'; } } });
}
function place(R, at, auto) {
  const p = plant(R.pid), f = R.A.floor, hist = []; let pos = { x: at.x, y: Math.max(f + .02, Math.min(.92, at.y)), s: 1 }, ok = false;
  const r = room(R, `<div class="pot"><i class="mat"></i><i class="sh"></i><img src="${p.img}" alt="${esc(p.name)}" draggable="false"></div><p class="hint">${auto ? '추천 자리에 놓았어요. 끌어서 옮길 수 있어요' : '식물을 끌어서 원하는 자리에 놓아 주세요'}</p><label class="size">크기 <input type="range" min=".5" max="1.8" step=".02" value="1" aria-label="식물 크기"></label>${top}${bar()}`), pot = $('.pot', r), size = $('.size input', r);
  const draw = () => { const depth = .62 + (pos.y - f) / (1 - f) * .95, w = R.photo.width / R.photo.height; pot.style.cssText = `left:${pos.x * 100}%;top:${pos.y * 100}%;--h:${(.13 + .02 * Math.min(p.level, 5)) * depth * pos.s * 100}cqh`; size.value = pos.s; $('#s-undo').disabled = false; };
  const push = () => { hist.push({ ...pos }); if (hist.length > 30) hist.shift(); }; draw(); pot.classList.add('drop');
  let d; pot.onpointerdown = e => { if (ok) return; push(); d = { x: e.clientX, y: e.clientY, p: { ...pos }, b: r.getBoundingClientRect() }; pot.setPointerCapture(e.pointerId); pot.classList.remove('drop'); pot.classList.add('hold'); };
  pot.onpointermove = e => { if (!d) return; pos.x = Math.max(.08, Math.min(.92, d.p.x + (e.clientX - d.x) / d.b.width)); pos.y = Math.max(f + .02, Math.min(.96, d.p.y + (e.clientY - d.y) / d.b.height)); draw(); };
  pot.onpointerup = pot.onpointercancel = () => { d = null; pot.classList.remove('hold'); };
  size.onpointerdown = push; size.oninput = () => { pos.s = +size.value; draw(); };
  $('#s-undo').onclick = () => { if (ok) { ok = false; return place(R, pos, auto); } if (hist.length) { pos = hist.pop(); draw(); } else choose(R); };
  $('#s-ok').onclick = async () => {
    if (ok) return; ok = true; p.isNew = false; r.classList.add('fin'); $('.hint', r).outerHTML = `<p class="done">${ic('check')} 배치 완료!</p>`; $('.size', r).outerHTML = '<div class="fbtn"><button id="dl">사진 저장</button><button id="hm">홈으로</button></div>';
    const im = $('img', pot), c = document.createElement('canvas'); c.width = R.photo.width; c.height = R.photo.height; const x = c.getContext('2d'), h = parseFloat(pot.style.getPropertyValue('--h')) / 100 * c.height, w = h * im.naturalWidth / im.naturalHeight, px = pos.x * c.width, py = pos.y * c.height;
    x.drawImage(R.photo, 0, 0); x.save(); x.translate(px, py - h * .02); x.scale(1, .22); const g = x.createRadialGradient(0, 0, 0, 0, 0, w * .5); g.addColorStop(0, 'rgba(30,20,10,.45)'); g.addColorStop(1, 'rgba(30,20,10,0)'); x.fillStyle = g; x.fillRect(-w, -w, w * 2, w * 2); x.restore(); x.drawImage(im, px - w / 2, py - h, w, h);
    const t = document.createElement('canvas'); t.height = 480; t.width = Math.round(480 * c.width / c.height); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); S.shots.unshift({ name: p.name, img: t.toDataURL('image/jpeg', .74), date: day() }); S.shots = S.shots.slice(0, 6); save();
    $('#hm').onclick = () => { tab = 'home'; shut(); }; $('#dl').onclick = () => c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `tium-${day()}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/jpeg', .92);
  };
}

// ---------- chat ----------
function chat() {
  const d = today(), c = ctx(), n = new Date(), mood = c.steps >= c.goal ? ['목표 달성! · 기분 최고', '매우 행복 🌟'] : c.steps < 500 && c.hour >= 15 ? ['햇빛 부족 · 곁에 있을게요', '차분함 🌙'] : ['햇빛 충분 · 수분 양호', '기분 좋음 ☀️'];
  if (!d.chat.length) { const g = greeting(c); d.chat.push({ who: 'plant', text: g.text, reward: g.reward }); save(); }
  layer.innerHTML = `<div class="chat" role="dialog" aria-label="틔우미와 대화"><header><button data-x aria-label="뒤로">${ic('back')}</button><b>🌱 AI 식물 말 걸기</b><small>${S.key ? 'Gemini' : '기본 대화'}</small></header><div class="who"><span><img src="assets/tiumi.webp" alt=""></span><div><b>틔우미</b><small>${mood[0]}</small></div><em>${mood[1]}</em></div>
  <div class="facts"><div>${weather ? weather.icon : '☁️'}<b>${weather ? weather.name : '--'}</b><small>날씨</small></div><div class="${c.steps < 500 ? 'dimd' : ''}">👟<b>${fmt(c.steps)}보</b><small>걸음</small></div><div>🕒<b>${n.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</b><small>${n.getMonth() + 1}/${n.getDate()}</small></div></div>
  <div class="log" id="log" aria-live="polite"></div><form id="cf"><input id="ci" maxlength="200" placeholder="틔우미에게 말 걸기..." aria-label="메시지" autocomplete="off"><button aria-label="보내기">${ic('up')}</button></form></div>`;
  $('[data-x]', layer).onclick = shut; const log = $('#log');
  const bubble = m => m.who === 'me' ? `<div class="me">${esc(m.text)}</div>` : `<div class="it"><span><img src="assets/tiumi.webp" alt=""></span><p>${esc(m.text).replace(/\n/g, '<br>')}</p></div>${m.reward ? `<button class="rw" data-r="${m.reward}"><em>${m.reward === 'seed' ? '🌸' : '💊'}</em><span><b>${m.reward === 'seed' ? '희귀 씨앗 획득!' : '영양제 획득!'}</b><small>${today().got.includes(m.reward) ? '받았어요 · 홈에서 사용할 수 있어요' : '오늘의 보상 · 탭해서 받기 🌱'}</small></span></button>` : ''}${m.crisis ? '<div class="care sos"><b>지금 이야기할 수 있는 곳</b><a href="tel:109">자살예방상담전화 109</a><a href="tel:15770199">정신건강위기상담 1577-0199</a><small>24시간 받을 수 있어요. 바로 위험하다면 119에 전화해 주세요.</small></div>' : ''}${m.care ? '<div class="care">💚 틔우미가 곁에 있어요.<br>혼자가 아니에요.</div>' : ''}`;
  const show = (typing, quick) => { log.innerHTML = `<time>${n.getFullYear()}년 ${n.getMonth() + 1}월 ${n.getDate()}일 ${'일월화수목금토'[n.getDay()]}요일</time>` + d.chat.map(bubble).join('') + (typing ? '<div class="it"><span><img src="assets/tiumi.webp" alt=""></span><p class="dots"><i></i><i></i><i></i></p></div>' : '') + (quick ? `<div class="quick">${quick.map(x => `<button data-q="${x}">${x}</button>`).join('')}</div>` : ''); log.scrollTop = log.scrollHeight; };
  let busy = false;
  const send = async t => {
    t = t.trim(); if (!t || busy) return; busy = true; d.chat.push({ who: 'me', text: t }); show(true); let r = reply(t, ctx(), '틔우미');
    if (S.key && !isCrisis(t)) try { r = { ...r, text: await gemini.chat(S.key, d.chat, ctx(), '틔우미') }; } catch { if (!send.warned) { send.warned = 1; toast('Gemini 연결에 실패해서 기본 대화로 답해요.'); } } else await wait(650);
    d.chat.push({ who: 'plant', text: r.text, crisis: r.crisis, care: r.care }); d.chat = d.chat.slice(-60); save(); busy = false; if (log.isConnected) show(false, r.quick);
  };
  log.onclick = e => { const b = e.target.closest('button'); if (b?.dataset.q) send(b.dataset.q); else if (b?.dataset.r) { if (!claim(b.dataset.r)) toast('이미 받은 보상이에요.'); show(); } };
  $('#cf').onsubmit = e => { e.preventDefault(); const i = $('#ci'), v = i.value; if (busy) return; i.value = ''; send(v); }; show();
}

// ---------- settings ----------
function me() {
  view.innerHTML = `<div class="page me"><header><h1>설정</h1></header><form id="mf"><label for="nm">이름</label><input id="nm" maxlength="10" value="${esc(S.name)}"><label for="gl">하루 목표 걸음</label><input id="gl" type="number" inputmode="numeric" min="1000" max="30000" step="500" value="${S.goal}"><button class="cta">저장</button></form>
  <form id="kf"><h2>Gemini 연결 (선택)</h2><p class="mut">내 API 키를 넣으면 대화, 방 분석, 식물 이미지에 Gemini를 쓸 수 있어요. 없어도 모든 기능이 작동해요. 키는 이 브라우저에만 저장되니 공용 컴퓨터에서는 넣지 마세요. 연결하면 대화 내용이 Google로 전송돼요.</p><input id="ky" type="password" autocomplete="off" placeholder="${S.key ? '저장됨 · 새 키로 바꾸기' : 'API 키'}" aria-label="Gemini API 키"><div class="btns">${S.key ? '<button type="button" class="ghost" id="kd">키 지우기</button>' : ''}<button class="cta">키 저장</button></div></form>
  <h2>내 데이터</h2><p class="mut">식물, 걸음, 대화, 방 사진은 이 기기에만 저장돼요. 날씨를 켜면 약 1km 단위로 줄인 위치가 Open-Meteo로 전송돼요.</p><button class="text" id="wipe">모든 기록 지우기</button></div>`;
  $('#mf').onsubmit = e => { e.preventDefault(); const g = +$('#gl').value; if (!(g >= 1000 && g <= 30000)) return toast('목표는 1,000~30,000걸음으로 정해 주세요.'); S.name = $('#nm').value.trim() || S.name; S.goal = Math.round(g / 100) * 100; save(); toast('저장했어요.'); };
  $('#kf').onsubmit = e => { e.preventDefault(); const k = $('#ky').value.trim(); if (!k) return; S.key = k; save(); toast('키를 이 브라우저에 저장했어요.'); me(); };
  $('#kd') && ($('#kd').onclick = () => { S.key = ''; save(); toast('키를 지웠어요.'); me(); });
  $('#wipe').onclick = e => { if (e.target.dataset.sure) { localStorage.removeItem(KEY); S = fresh(); tab = 'home'; render(); toast('모두 지웠어요.'); } else { e.target.dataset.sure = 1; e.target.textContent = '되돌릴 수 없어요. 한 번 더 누르면 지워져요'; } };
}

render(); loadWeather(false);
if (location.hash === '#chat') chat(); else if (location.hash === '#scan') scanStart(); else if (location.hash === '#create') { tab = 'pen'; render(); }
