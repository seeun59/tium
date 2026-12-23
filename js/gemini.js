// Optional: uses the visitor's own Gemini API key. The key stays in this browser and is never in the repository.
const TEXT = 'gemini-3.8-flash', IMAGE = 'gemini-3.1-flash-image';
async function call(model, body, key) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('gemini ' + r.status);
    const parts = (await r.json()).candidates?.[0]?.content?.parts; if (!parts) throw new Error('gemini empty'); return parts;
  } finally { clearTimeout(t); }
}
const textOf = p => p.filter(x => x.text && !x.thought).map(x => x.text).join('').trim();

export async function chat(key, history, c, name) {
  const system = `당신은 '${name}'라는 이름의 식물 캐릭터이고, 자취하는 대학생의 방에서 함께 지냅니다.
현재 상황: ${c.hour}시, 날씨 ${c.live ? `${c.weather} ${c.temp}℃` : '알 수 없음'}, 오늘 ${c.steps}보, 목표 ${c.goal}보.
규칙: 한국어 반말, 두 문장 이내, 다정하게. 걷기는 부드럽게 한 번만 권하고 거절하면 존중합니다. 의학적 조언은 하지 않습니다.
사용자가 자해나 죽음을 말하면 역할극을 멈추고 자살예방상담전화 109로 바로 전화하도록 안내합니다.`;
  const contents = history.slice(-12).map(m => ({ role: m.who === 'me' ? 'user' : 'model', parts: [{ text: m.text }] }));
  while (contents[0]?.role === 'model') contents.shift();
  const t = textOf(await call(TEXT, { systemInstruction: { parts: [{ text: system }] }, contents }, key)); if (!t) throw new Error('gemini empty'); return t;
}

export async function analyze(key, jpeg, plant) {
  const prompt = `이 방 사진을 보고 가상 식물 '${plant.name}'(${plant.desc || '화분 식물'})을 놓을 자리를 추천하세요.
JSON만 출력: {"room":"방 분위기와 채광 2문장","plant":"식물과 방의 어울림 1문장","spotName":"추천 자리 15자 이내","spot":"이유 1문장","x":0~1,"y":0~1}
x, y는 화분 바닥이 놓일 위치의 사진 내 비율이며 반드시 바닥 위여야 합니다. 존댓말(~해요)로 쓰세요.`;
  const t = textOf(await call(TEXT, { contents: [{ parts: [{ inlineData: { mimeType: 'image/jpeg', data: jpeg.split(',')[1] } }, { text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }, key));
  const o = JSON.parse(t.replace(/^```json|```$/g, '')); for (const k of ['room', 'plant', 'spotName', 'spot']) if (typeof o[k] !== 'string') throw new Error('gemini format'); return o;
}

export async function image(key, name, text) {
  const p = await call(IMAGE, { contents: [{ parts: [{ text: `3D rendered plant "${name}": ${text}. In a round matte tan-beige ceramic pot. Whole pot visible, centered. Plain pure white background, no shadow. Soft studio lighting. Clay render style, smooth like a toy figurine.` }] }] }, key);
  const i = p.map(x => x.inlineData || x.inline_data).find(Boolean); if (!i) throw new Error('no image');
  return cutout(`data:${i.mimeType || i.mime_type};base64,${i.data}`);
}
// Remove the white background by flood-filling from the border, then shrink so it fits in browser storage.
async function cutout(url) {
  const im = new Image(); im.src = url; await im.decode(); const k = 420 / Math.max(im.width, im.height), w = Math.round(im.width * k), h = Math.round(im.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(im, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h), a = d.data, seen = new Uint8Array(w * h), q = [];
  const push = (i, j) => { if (i < 0 || j < 0 || i >= w || j >= h) return; const n = j * w + i; if (seen[n]) return; if (Math.min(a[n * 4], a[n * 4 + 1], a[n * 4 + 2]) < 228) return; seen[n] = 1; q.push(n); };
  for (let i = 0; i < w; i++) { push(i, 0); push(i, h - 1); } for (let j = 0; j < h; j++) { push(0, j); push(w - 1, j); }
  while (q.length) { const n = q.pop(), i = n % w, j = n / w | 0; a[n * 4 + 3] = 0; push(i + 1, j); push(i - 1, j); push(i, j + 1); push(i, j - 1); }
  x.putImageData(d, 0, 0); return c.toDataURL('image/webp', .88);
}
