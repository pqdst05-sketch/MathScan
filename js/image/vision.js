export const ready = () => !!window.cv?.Mat;
export const toBlob = (c, q = .92) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Không tạo được ảnh')), 'image/jpeg', q));
const order = p => {
  const s = [...p].sort((a, b) => a.x + a.y - b.x - b.y), d = [...p].sort((a, b) => a.y - a.x - b.y + b.x);
  return [s[0], d[0], s[3], d[3]]; // TL, TR, BR, BL
};
export function detect(canvas) {
  if (!ready()) return null;
  const t = +document.querySelector('#sens').value;
  const k = Math.min(1, 600 / Math.max(canvas.width, canvas.height));
  const small = document.createElement('canvas');
  small.width = canvas.width * k; small.height = canvas.height * k;
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height);
  const gray = cv.imread(small), e = new cv.Mat(), K = cv.Mat.ones(5, 5, cv.CV_8U);
  cv.cvtColor(gray, gray, cv.COLOR_RGBA2GRAY); cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
  // thử lần lượt: biên theo độ nhạy, vùng sáng (giấy), biên rất nhạy
  const ways = [
    () => { cv.Canny(gray, e, t, t * 3); cv.dilate(e, e, K); },
    () => { cv.threshold(gray, e, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(e, e, cv.MORPH_CLOSE, K); cv.morphologyEx(e, e, cv.MORPH_OPEN, K); },
    () => { cv.Canny(gray, e, 6, 18); cv.dilate(e, e, K); }
  ];
  let q = null;
  for (const way of ways) { way(); q = quadIn(e, k); if (q) break; }
  [gray, e, K].forEach(x => x.delete());
  return q;
}
function quadIn(bin, k) {
  const cs = new cv.MatVector(), h = new cv.Mat(), total = bin.cols * bin.rows;
  cv.findContours(bin, cs, h, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
  let best = null, max = total * .15;
  for (let i = 0; i < cs.size(); i++) {
    const c = cs.get(i), hull = new cv.Mat(), a = new cv.Mat();
    cv.convexHull(c, hull);
    const size = cv.contourArea(hull), len = cv.arcLength(hull, true);
    if (size > max && size < total * .97) for (const eps of [.02, .035, .05]) {
      cv.approxPolyDP(hull, a, eps * len, true);
      if (a.rows !== 4) continue;
      const pts = order([0, 1, 2, 3].map(j => ({ x: a.data32S[j * 2] / k, y: a.data32S[j * 2 + 1] / k })));
      if (new Set(pts).size === 4 && Math.abs(cv.contourArea(a)) > size * .85) { max = size; best = pts; }
      break;
    }
    c.delete(); hull.delete(); a.delete();
  }
  cs.delete(); h.delete();
  return best;
}
export function check(canvas) {
  const s = document.createElement('canvas'); s.width = 600; s.height = 600 * canvas.height / canvas.width;
  s.getContext('2d').drawImage(canvas, 0, 0, s.width, s.height);
  const m = cv.imread(s), l = new cv.Mat(), mean = new cv.Mat(), sd = new cv.Mat();
  cv.cvtColor(m, m, cv.COLOR_RGBA2GRAY);
  const light = cv.mean(m)[0]; cv.Laplacian(m, l, cv.CV_64F); cv.meanStdDev(l, mean, sd);
  const sharp = sd.data64F[0] ** 2;
  [m, l, mean, sd].forEach(x => x.delete());
  return light < 70 ? 'Thiếu sáng' : sharp < 20 ? 'Ảnh còn mờ, giữ yên máy' : '';
}
// Giảm bóng: chia ảnh xám cho nền giấy ước lượng từ bản thu nhỏ
function flatten(g) {
  const bg = new cv.Mat(), K = cv.Mat.ones(5, 5, cv.CV_8U);
  cv.resize(g, bg, new cv.Size(Math.max(1, g.cols >> 3), Math.max(1, g.rows >> 3)), 0, 0, cv.INTER_AREA);
  cv.dilate(bg, bg, K); cv.GaussianBlur(bg, bg, new cv.Size(21, 21), 0);
  cv.resize(bg, bg, g.size(), 0, 0, cv.INTER_LINEAR);
  cv.divide(g, bg, g, 255, -1); bg.delete(); K.delete();
}
export function warp(canvas, q, filter, bright = 0) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = Math.round(Math.max(d(q[0], q[1]), d(q[3], q[2]))), h = Math.round(Math.max(d(q[0], q[3]), d(q[1], q[2])));
  const src = cv.imread(canvas), out = new cv.Mat();
  const a = cv.matFromArray(4, 1, cv.CV_32FC2, q.flatMap(p => [p.x, p.y]));
  const b = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
  const M = cv.getPerspectiveTransform(a, b);
  cv.warpPerspective(src, out, M, new cv.Size(w, h), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
  if (filter !== 'color' && filter !== 'contrast') cv.cvtColor(out, out, cv.COLOR_RGBA2GRAY);
  if (filter === 'shadow' || filter === 'clear') flatten(out);
  if (filter === 'clear') { const blur = new cv.Mat(); cv.GaussianBlur(out, blur, new cv.Size(0, 0), 2); cv.addWeighted(out, 1.6, blur, -.6, 0, out); blur.delete(); }
  if (filter === 'contrast') out.convertTo(out, -1, 1.35, -45);
  if (bright) out.convertTo(out, -1, 1, bright);
  if (filter === 'bw') cv.adaptiveThreshold(out, out, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 31, 12);
  const c = document.createElement('canvas'); cv.imshow(c, out);
  [src, out, a, b, M].forEach(x => x.delete());
  return c;
}
