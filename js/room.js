// Reads a room photo on the device: light, colour mood, floor line and a good spot for a plant.
const W = 96;
const COLOR_NAMES = [['화이트', 238, 236, 230], ['그레이', 158, 162, 166], ['베이지', 214, 192, 160], ['브라운', 120, 86, 60], ['블랙', 38, 38, 40], ['블루', 88, 122, 172], ['그린', 104, 138, 92], ['핑크', 224, 170, 176], ['옐로', 226, 196, 92], ['레드', 170, 62, 56]];
const nameOf = c => COLOR_NAMES.reduce((b, n) => { const d = (c[0] - n[1]) ** 2 + (c[1] - n[2]) ** 2 + (c[2] - n[3]) ** 2; return d < b[1] ? [n[0], d] : b; }, ['', 1e9])[0];

export function analyzeRoom(img) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, H = Math.round(W * ih / iw);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, H);
  return analyzePixels(x.getImageData(0, 0, W, H).data, W, H);
}

export function analyzePixels(d, w, h) {
  const n = w * h, L = new Float32Array(n); let sum = 0, R = 0, G = 0, B = 0, sat = 0;
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; L[i] = .2126 * r + .7152 * g + .0722 * b;
    sum += L[i]; R += r; G += g; B += b; const mx = Math.max(r, g, b); sat += mx ? (mx - Math.min(r, g, b)) / mx : 0;
  }
  const mean = sum / n / 255, warm = (R - B) / n / 255, satM = sat / n;
  let v = 0, bright = 0; for (const l of L) { v += (l / 255 - mean) ** 2; if (l > 235) bright++; }
  const contrast = Math.sqrt(v / n), highlight = bright / n;

  // floor line: the strongest horizontal edge that spans the picture, preferring where floors usually meet walls
  const edge = []; let peak = 0;
  for (let y = Math.round(h * .45); y < h * .84; y++) {
    let e = 0, span = 0; for (let i = 0; i < w; i++) { const g = Math.abs(L[(y + 1) * w + i] - L[(y - 1) * w + i]); e += Math.min(g, 60); if (g > 7) span++; }
    const t = y / h, v = e / w * (.2 + span / w) * Math.exp(-(((t - .6) / .16) ** 2)); edge.push([t, v]); peak = Math.max(peak, v);
  }
  // rugs and furniture make strong edges too, so take the highest edge that is nearly as strong as the best one
  const floor = peak < 2.2 ? .64 : edge.find(([, v], i) => v > peak * .55 && v >= (edge[i + 1]?.[1] ?? 0))[0];

  // where the light comes from: brightest region above the floor
  const top = []; for (let y = 0; y < h * floor; y++) for (let i = 0; i < w; i++) top.push(L[y * w + i]);
  const cut = [...top].sort((a, b) => a - b)[Math.floor(top.length * .9)]; let lx = 0, ln = 0;
  for (let y = Math.round(h * .12); y < h * floor; y++) for (let i = 0; i < w; i++) if (L[y * w + i] >= cut) { lx += i; ln++; }
  const lightX = ln ? lx / ln / w : .5, side = lightX < .42 ? '왼쪽' : lightX > .58 ? '오른쪽' : '가운데';

  // palette
  const pal = {}; for (let i = 0; i < n; i += 3) { const k = nameOf([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]); pal[k] = (pal[k] || 0) + 1; }
  const palette = Object.entries(pal).sort((a, b) => b[1] - a[1]).slice(0, 2).map(p => p[0]);

  const score = mean * .75 + Math.min(highlight * 1.4, .25);
  const light = score > .66 ? 'high' : score > .36 ? 'mid' : 'low';

  // candidate spots: calm (low texture) floor, not in the middle of the walkway, clear of the screen controls
  const spots = [];
  for (const [ri, row] of [.1, .24, .38].entries()) for (const [ci, cx] of [.2, .35, .5, .65, .8].entries()) {
    const cy = Math.min(.77, floor + (1 - floor) * row), x0 = Math.round((cx - .09) * w), x1 = Math.round((cx + .09) * w), y0 = Math.round((cy - .035) * h), y1 = Math.min(h - 2, Math.round((cy + .02) * h));
    let e = 0, m = 0, k = 0; for (let y = y0; y <= y1; y++) for (let i = x0; i <= x1; i++) { e += Math.abs(L[y * w + i + 1] - L[y * w + i]) + Math.abs(L[(y + 1) * w + i] - L[y * w + i]); m += L[y * w + i]; k++; }
    spots.push({ x: cx, y: cy, row: ri, col: ci, dist: Math.abs(cx - lightX), calm: -e / k * .03 + m / k / 255 * .4 - row * .9 - (ci === 2 ? .25 : 0) });
  }
  return { mean, warm, sat: satM, contrast, highlight, floor, lightX, side, palette, light, spots };
}
const ORDER = { low: 0, mid: 1, high: 2 };
const away = (a, plant) => ORDER[a.light] > ORDER[plant.light || 'mid']; // the room is brighter than the plant likes
export const bestSpot = (a, plant) => a.spots.reduce((b, s) => { const v = s.calm + s.dist * (away(a, plant) ? .7 : -.9); return v > b[1] ? [s, v] : b; }, [null, -1e9])[0];

const LIGHT = { high: ['양지', '빛이 넉넉하게 들어오는'], mid: ['반양지', '은은한 빛이 드는'], low: ['음지', '빛이 적은 편인'] };
export const lightName = l => LIGHT[l][0];
export function describe(a, plant) {
  const tone = a.sat > .38 ? '색감이 또렷한' : a.warm > .06 ? '따뜻한 내추럴 톤의' : a.warm < -.02 ? '차분하고 시원한 톤의' : '깔끔한 뉴트럴 톤의';
  const room = `${a.palette.join('·')} 색이 많은 ${tone} 공간이에요. ${a.side === '가운데' ? '앞쪽' : a.side}에서 ${LIGHT[a.light][1]} ${LIGHT[a.light][0]} 환경으로 보여요.`;
  const s = bestSpot(a, plant), need = plant.light || 'mid', diff = ORDER[a.light] - ORDER[need];
  const fit = diff === 0 ? `${lightName(need)}를 좋아하는 식물이라 이 방과 잘 맞아요!` : diff > 0 ? `${lightName(need)}를 좋아해서, 빛에서 조금 비켜난 자리가 좋아요.` : `${lightName(need)}를 좋아해서, 가장 밝은 자리를 골랐어요.`;
  const col = ['왼쪽', '왼쪽', '가운데', '오른쪽', '오른쪽'][s.col], row = ['벽 앞', '중간', '앞쪽'][s.row];
  const near = diff > 0 ? '강한 빛을 피할 수 있고, ' : s.dist < .3 ? '빛이 가까워 잘 자라고, ' : '';
  return { room, plant: fit, spotName: `${col} ${row} 바닥`, spot: `${near}다니는 길을 막지 않으면서 바닥 무늬가 단순해 화분이 안정감 있게 보여요.` };
}

// Perspective grid like the scan screens in the design: back wall, floor and ceiling fans.
export function drawGrid(cv, floor, alpha = 1) {
  const w = cv.width, h = cv.height, x = cv.getContext('2d'), fy = floor * h, cy = Math.min(.17, floor * .3) * h, vx = w / 2, vy = (fy + cy) / 2; x.clearRect(0, 0, w, h);
  x.strokeStyle = `rgba(150,240,170,${.85 * alpha})`; x.lineWidth = w / 330; x.shadowColor = 'rgba(80,220,120,.9)'; x.shadowBlur = w / 60; x.beginPath();
  const step = w / 8; for (let i = 0; i <= 8; i++) { const px = i * step; x.moveTo(px, cy); x.lineTo(px, fy); }
  const rows = Math.round((fy - cy) / step); for (let i = 0; i <= rows; i++) { const y = cy + (fy - cy) * i / rows; x.moveTo(0, y); x.lineTo(w, y); }
  for (const [edge, end] of [[fy, h], [cy, 0]]) {
    for (let i = -10; i <= 18; i++) { const px = i * step, k = (end - vy) / (edge - vy); x.moveTo(px, edge); x.lineTo(vx + (px - vx) * k, end); }
    for (let z = 1; z < 12; z++) { const y = vy + (edge - vy) / (1 - z * .13 * Math.abs(edge - vy) / Math.abs(end - vy) * 1.4); if (z * .13 * Math.abs(edge - vy) / Math.abs(end - vy) * 1.4 >= 1 || (end > edge ? y > end : y < end)) break; x.moveTo(0, y); x.lineTo(w, y); }
  }
  x.stroke(); x.shadowBlur = 0;
}
