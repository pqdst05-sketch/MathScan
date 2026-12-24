import { detect, check } from '../image/vision.js';
let armed = true;
export const rearm = () => armed = true;
let stream, timer, facing = 'environment';
export const flip = () => facing = facing === 'environment' ? 'user' : 'environment';
export async function start(video, overlay, isAuto, shoot, onLost) {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  stream.getVideoTracks()[0].onended = () => { stop(); onLost(); };
  video.srcObject = stream; await video.play();
  const c = document.createElement('canvas'); let last, stable = 0, lost = 0;
  const track = stream.getVideoTracks()[0], t = document.querySelector('#torch'); let lit = false;
  t.hidden = !track.getCapabilities?.().torch;
  t.onclick = () => track.applyConstraints({ advanced: [{ torch: lit = !lit }] });
  timer = setInterval(() => {
    if (!video.videoWidth || video.paused) return;
    c.width = overlay.width = video.videoWidth; c.height = overlay.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const say = t => document.querySelector('#cam .hint').textContent = `${t} (${c.width}×${c.height})`;
    if (!window.cv?.Mat) return say('Đang tải bộ xử lý ảnh…');
    const q = detect(c), g = overlay.getContext('2d');
    if (!q) { say('Chưa thấy đủ 4 góc giấy'); stable = 0; last = null; if (++lost >= 3) armed = true; return; }
    lost = 0;
    g.strokeStyle = '#3dff8b'; g.lineWidth = c.width / 150; g.beginPath();
    q.forEach(p => g.lineTo(p.x, p.y)); g.closePath(); g.stroke();
    const last0 = last, move = last ? Math.max(...q.map((p, i) => Math.hypot(p.x - last[i].x, p.y - last[i].y))) : 1e9;
    last = q; stable = move < c.width * .03 ? stable + 1 : 0;
    if (last0 && move > c.width * .15) armed = true; // đổi trang mới cho chụp tiếp
    const warn = check(c);
    say(warn || (!isAuto() ? 'Đã thấy giấy' : !armed ? 'Nhấc hoặc đổi trang để chụp tiếp' : 'Giữ yên…'));
    if (warn) { g.fillStyle = '#ffd400'; g.font = `${c.width / 20}px sans-serif`; g.fillText(warn, c.width * .05, c.height * .1); }
    if (isAuto() && armed && stable >= +document.querySelector('#hold').value && !warn) { armed = false; shoot(); }
  }, 300);
}
export function stop() { clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); }
