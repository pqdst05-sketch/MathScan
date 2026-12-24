import * as db from './storage/database.js';
import { detect, warp, toBlob, ready } from './image/vision.js';
import { makePdf, makeZip, share } from './pdf/exporter.js';
import * as camera from './camera/camera-manager.js';
const $ = s => document.querySelector(s), video = $('video'), crop = $('#crop');
let project, raw, quad, editing = null, drag = -1, urls = [];
const msg = t => $('#msg').textContent = t;
const load = id => db.get('pages', id);
const stamp = () => new Date(Date.now() + 25200000).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_');
async function render() {
  const list = await db.all('projects');
  if (!list.length) return create('Tài liệu 1');
  project = list.find(p => p.id === project?.id) || list.at(-1);
  $('#proj').replaceChildren(...list.map(p => new Option(`${p.name} (${p.pages.length})`, p.id, false, p.id === project.id)));
  urls.forEach(URL.revokeObjectURL); urls = [];
  const figs = [];
  for (const [i, id] of project.pages.entries()) {
    const p = await load(id), f = document.createElement('figure'), img = new Image();
    urls.push(img.src = URL.createObjectURL(p.thumb)); img.loading = 'lazy';
    img.onclick = () => edit(p.raw, p);
    const grip = document.createElement('span'); grip.textContent = '⠿ '; grip.style.cssText = 'touch-action:none;cursor:grab;font-size:24px';
    f.dataset.i = i;
    grip.onpointerdown = e => grip.setPointerCapture(e.pointerId);
    grip.onpointerup = async e => {
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest('figure')?.dataset.i;
      if (to === undefined || +to === i) return;
      project.pages.splice(+to, 0, ...project.pages.splice(i, 1)); await db.put('projects', project); render();
    };
    const btn = (t, fn) => Object.assign(document.createElement('button'), { textContent: t, onclick: fn });
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'sel', value: id, ariaLabel: `Chọn trang ${i + 1}` });
    const tag = Object.assign(document.createElement('small'), { textContent: p.error ? 'Lỗi xử lý' : p.dpi ? `Đã xử lý, ${p.dpi} DPI${p.dpi < 200 ? ' (thấp)' : ''}` : 'Đã xử lý' });
    tag.style.cssText = `display:block;color:${p.error ? '#c62828' : '#15803d'}`;
    const again = btn('Chụp lại', () => { replace = id; camera.rearm(); openCamera(); msg(`Đang chụp lại trang ${i + 1}. Nếu camera không mở, dùng Chọn ảnh.`); });
    f.append(img, box, grip, `Trang ${i + 1} `, tag, document.createElement('br'), btn('◀', () => move(i, -1)), btn('▶', () => move(i, 1)), Object.assign(btn('Xóa', () => remove(i)), { className: 'danger' }), btn('Xem', () => { if (p.error) return; const z = $('#zoom img'); z.src = URL.createObjectURL(p.out); urls.push(z.src); z.className = ''; $('#zoom').hidden = false; }), again);
    figs.push(f);
  }
  $('#grid').replaceChildren(...figs);
  const s = await navigator.storage?.estimate?.();
  msg(figs.length ? 'Chạm vào ảnh để sửa lại.' : 'Chưa có trang nào. Bấm Scan để chụp.');
  if (s?.quota && s.usage / s.quota > .8) msg('Bộ nhớ sắp đầy. Hãy xuất file và xóa dự án cũ.');
}
async function create(name) {
  project = { id: crypto.randomUUID(), name, pages: [], created: Date.now() };
  await db.put('projects', project); navigator.storage?.persist?.(); return render();
}
async function move(i, d) {
  const a = project.pages, j = i + d; if (!a[j]) return;
  [a[i], a[j]] = [a[j], a[i]]; await db.put('projects', project); render();
}
async function remove(i) {
  if (!confirm(`Xóa trang ${i + 1}?`)) return;
  const [id] = project.pages.splice(i, 1);
  await db.put('projects', project); await db.del('pages', id); render();
}
let fromCam = false, replace = null;
// iOS trong một số app ép video toàn màn hình, che mất các nút
function forcedFullscreen() {
  if ($('#cam').hidden) return;
  try { video.webkitExitFullscreen?.(); } catch {}
  closeCamera();
  msg('Trình duyệt này phóng camera toàn màn hình nên che mất nút. Hãy mở link bằng Safari, hoặc bấm Chọn ảnh rồi chọn Chụp ảnh.');
}
video.addEventListener('webkitbeginfullscreen', forcedFullscreen);
async function openCamera() {
  fromCam = true;
  editing = null; $('#cam').hidden = false; $('#pause').textContent = 'Tạm dừng'; $('#count').textContent = `${project.pages.length} trang`;
  try { await camera.start(video, $('#overlay'), () => $('#auto').checked, shoot, () => { closeCamera(); msg('Camera bị ngắt. Bấm Scan để mở lại.'); }); }
  catch (e) { closeCamera(); msg('Không mở được camera (cần HTTPS và quyền truy cập): ' + e.message); }
}
function closeCamera() { camera.stop(); $('#cam').hidden = true; }
async function shoot() {
  if (!video.videoWidth) return;
  const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0); closeCamera();
  edit($('#lossless').checked ? await new Promise(ok => c.toBlob(ok, 'image/png')) : await toBlob(c, .95));
}
async function edit(blob, page) {
  if (!ready()) return alert('OpenCV đang tải, chờ vài giây rồi thử lại.');
  editing = page || null; if (!page) await db.put('pages', { id: 'draft', raw: blob }); raw = await createImageBitmap(blob); raw.blob = blob;
  $('#filter').value = page?.filter || 'color'; $('#bright').value = page?.bright || 0;
  $('#retake').textContent = page ? 'Đóng' : 'Chụp lại';
  crop.width = raw.width; crop.height = raw.height; crop.getContext('2d').drawImage(raw, 0, 0);
  const w = raw.width, h = raw.height;
  quad = page?.quad || detect(crop) || [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  $('#edit').hidden = false; draw();
}
function draw() {
  const g = crop.getContext('2d'); g.drawImage(raw, 0, 0);
  g.strokeStyle = g.fillStyle = '#19d06b'; g.lineWidth = raw.width / 200; g.beginPath();
  quad.forEach(p => g.lineTo(p.x, p.y)); g.closePath(); g.stroke();
  quad.forEach(p => { g.beginPath(); g.arc(p.x, p.y, raw.width / 40, 0, 7); g.fill(); });
}
const point = e => { const r = crop.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * crop.width, y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * crop.height }; };
crop.onpointerdown = e => { const p = point(e), d = quad.map(q => Math.hypot(q.x - p.x, q.y - p.y)); drag = d.indexOf(Math.min(...d)); crop.setPointerCapture(e.pointerId); };
crop.onpointermove = e => { if (drag >= 0) { quad[drag] = point(e); draw(); } };
crop.onpointerup = crop.onpointercancel = () => drag = -1;
$('#rot').onclick = async () => {
  const c = document.createElement('canvas'), W = raw.width, H = raw.height; c.width = H; c.height = W;
  const g = c.getContext('2d'); g.translate(H, 0); g.rotate(Math.PI / 2); g.drawImage(raw, 0, 0);
  const q = quad.map(p => ({ x: H - p.y, y: p.x })), blob = raw.blob.type === 'image/png' ? await new Promise(ok => c.toBlob(ok, 'image/png')) : await toBlob(c, .95);
  raw.close(); raw = await createImageBitmap(blob); raw.blob = blob; crop.width = H; crop.height = W;
  quad = [q[3], q[0], q[1], q[2]]; draw();
};
$('#ok').onclick = async () => {
  const done = () => { $('#ok').disabled = false; $('#ok').textContent = 'Chấp nhận'; };
  $('#ok').disabled = true; $('#ok').textContent = 'Đang xử lý…';
  await new Promise(r => setTimeout(r, 30));
  try {
    crop.getContext('2d').drawImage(raw, 0, 0);
    const filter = $('#filter').value, bright = +$('#bright').value, res = warp(crop, quad, filter, bright), t = document.createElement('canvas');
    t.width = 260; t.height = 260 * res.height / res.width; t.getContext('2d').drawImage(res, 0, 0, t.width, t.height);
    const id = editing?.id || crypto.randomUUID();
    await db.put('pages', { id, raw: raw.blob, quad, filter, bright, dpi: Math.round(Math.max(Math.min(res.width, res.height) / 8.27, Math.max(res.width, res.height) / 11.69)), out: await toBlob(res, .95), thumb: await toBlob(t, .7) });
    const at = project.pages.indexOf(replace), redo = !editing && at >= 0;
    if (!editing) {
      if (redo) project.pages[at] = id; else project.pages.push(id);
      await db.put('projects', project);
      if (redo) { await db.del('pages', replace); replace = null; fromCam = false; }
    }
    if (!editing) await db.del('pages', 'draft');
    const again = !editing && fromCam; $('#edit').hidden = true; raw.close(); await render();
    done(); if (again) openCamera();
  } catch (e) {
    done(); draw();
    try { // giữ ảnh gốc để xử lý lại sau
      const id = editing?.id || crypto.randomUUID();
      await db.put('pages', { id, raw: raw.blob, quad, filter: $('#filter').value, bright: +$('#bright').value, thumb: raw.blob, error: true });
      if (!editing) { project.pages.push(id); await db.put('projects', project); await db.del('pages', 'draft'); }
      $('#edit').hidden = true; await render(); msg('Trang xử lý lỗi, đã giữ ảnh gốc. Chạm vào ảnh để thử lại.');
    } catch { alert('Không lưu được, có thể thiếu dung lượng: ' + (e?.message || e)); }
  }
};
$('#retake').onclick = () => {
  if (!editing) db.del('pages', 'draft'); $('#edit').hidden = true; raw.close(); if (!editing && fromCam) { camera.rearm(); openCamera(); } };
$('#scan').onclick = openCamera; $('#shot').onclick = shoot; $('#close').onclick = () => { replace = null; closeCamera(); };
$('#scan').addEventListener('click', () => replace = null);
$('#new').onclick = () => { const n = prompt('Tên dự án', `Tài liệu ${$('#proj').length + 1}`); if (n) create(n); };
$('#proj').onchange = e => { project = { id: e.target.value }; render(); };
$('#del').onclick = async () => {
  if (!confirm(`Xóa dự án "${project.name}" và toàn bộ ảnh?`)) return;
  for (const id of project.pages) await db.del('pages', id);
  await db.del('projects', project.id); project = null; render();
};
// Chia sẻ phải xuất phát từ một lần chạm, nên tạo file xong mới hiện nút lưu
const offer = files => {
  msg(''); files.forEach(([blob, name]) => $('#msg').append(Object.assign(document.createElement('button'), { textContent: 'Lưu ' + name, onclick: () => share(blob, name) })));
  files.filter(([, name]) => name.endsWith('.pdf')).forEach(([blob]) => $('#msg').append(Object.assign(document.createElement('a'), { textContent: 'Mở PDF', className: 'open', target: '_blank', href: URL.createObjectURL(blob) })));
};
async function exportPdf(name) {
  try {
    const ids = [];
    for (const id of project.pages) if (!(await load(id)).error) ids.push(id);
    if (!ids.length) return msg('Chưa có trang để xuất.');
    await db.put('pages', { id: 'job', project: project.id, name });
    const pdf = await makePdf(ids, shrink, $('#orient').value, i => msg(`Đang xuất ${i}/${ids.length}`));
    await db.del('pages', 'job');
    offer([[pdf, name + '.pdf']]);
    const bad = project.pages.length - ids.length;
    if (bad) $('#msg').append(` Đã bỏ qua ${bad} trang lỗi.`);
  } catch (e) { msg('Xuất lỗi: ' + e.message); }
}
$('#pdf').onclick = async () => {
  const n = await askName(); if (n) exportPdf(n);
};
const askName = async () => prompt('Tên file PDF', 'MathScan_' + stamp());
$('#see').onclick = () => {
  crop.getContext('2d').drawImage(raw, 0, 0);
  const res = warp(crop, quad, $('#filter').value, +$('#bright').value);
  crop.width = res.width; crop.height = res.height; crop.getContext('2d').drawImage(res, 0, 0);
  setTimeout(() => { crop.width = raw.width; crop.height = raw.height; draw(); }, 3000);
};
$('#ren').onclick = async () => {
  const n = prompt('Tên dự án', project.name);
  if (n) { project = await db.get('projects', project.id); project.name = n; await db.put('projects', project); render(); }
};
async function shrink(id) {
  const p = await load(id), q = +$('#quality').value;
  if (q === 1) return p;
  const bm = await createImageBitmap(p.out), c = document.createElement('canvas');
  c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close();
  return { out: await toBlob(c, q) };
}
$('#delsel').onclick = async () => {
  const ids = [...document.querySelectorAll('.sel:checked')].map(x => x.value);
  if (!ids.length) return msg('Hãy đánh dấu các trang cần xóa.');
  if (!confirm(`Xóa ${ids.length} trang đã chọn?`)) return;
  project.pages = project.pages.filter(id => !ids.includes(id)); await db.put('projects', project);
  for (const id of ids) await db.del('pages', id);
  render();
};
$('#flip').onclick = async () => { camera.stop(); camera.flip(); await openCamera(); };
// Chỉ tạo ảnh khi bấm lưu, nên không giữ cả tài liệu trong RAM
async function pngOf(p) {
  const bm = await createImageBitmap(p.raw), c = document.createElement('canvas');
  c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close();
  return new Promise(ok => warp(c, p.quad, p.filter, p.bright).toBlob(ok, 'image/png'));
}
async function images(ext) {
  const sel = [...document.querySelectorAll('.sel:checked')].map(x => x.value), items = [];
  for (const [i, id] of project.pages.entries()) {
    if ((sel.length && !sel.includes(id)) || (await load(id)).error) continue;
    items.push({ name: `MathScan_Trang_${String(i + 1).padStart(3, '0')}.${ext}`, get: async () => ext === 'jpg' ? (await shrink(id)).out : pngOf(await load(id)) });
  }
  if (!items.length) return msg('Chưa có trang để xuất.');
  try {
    if (items.length === 1) return offer([[await items[0].get(), items[0].name]]);
    const zip = await makeZip(items, i => msg(`Đang tạo ảnh ${i}/${items.length}`));
    offer([[zip, `MathScan_${ext}_${stamp()}.zip`]]);
  } catch (e) { msg('Xuất lỗi: ' + e.message); }
}
$('#jpg').onclick = () => images('jpg');
$('#png').onclick = () => images('png');
const count = () => $('#count').textContent = `${project.pages.length} trang`;
$('#scan').addEventListener('click', count);
$('#pause').onclick = () => {
  const off = !video.paused; off ? video.pause() : video.play();
  $('#pause').textContent = off ? 'Tiếp tục' : 'Tạm dừng';
};
$('#rotl').onclick = async () => { for (let i = 0; i < 3; i++) await $('#rot').onclick(); };
$('#reset').onclick = () => {
  crop.getContext('2d').drawImage(raw, 0, 0);
  const w = raw.width, h = raw.height;
  quad = detect(crop) || [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]; draw();
};
$('#zclose').onclick = () => $('#zoom').hidden = true;
$('#zoom img').onclick = e => e.target.classList.toggle('big');
$('#pick').onchange = async e => { fromCam = false; const f = e.target.files[0]; e.target.value = ''; if (f) { editing = null; await edit(f); } };
$('#orig').onclick = () => {
  $('#filter').value = 'color'; $('#bright').value = 0;
  const w = raw.width, h = raw.height;
  quad = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]; draw();
};
for (const id of ['#sens', '#hold']) {
  try { const v = localStorage.getItem(id); if (v) $(id).value = v; } catch {}
  $(id).addEventListener('change', e => { try { localStorage.setItem(id, e.target.value); } catch {} });
}
async function home() {
  const list = (await db.all('projects')).sort((a, b) => b.created - a.created).slice(0, 5);
  $('#recent').replaceChildren(...list.map(p => Object.assign(document.createElement('button'), {
    textContent: `${p.name} (${p.pages.length} trang)`,
    onclick: async () => { project = { id: p.id }; await render(); $('#home').hidden = true; } })));
  $('#home').hidden = false;
}
$('#gohome').onclick = home;
$('#h-docs').onclick = () => $('#home').hidden = true;
$('#h-set').onclick = $('#openset').onclick = () => $('#settings').showModal();
$('#h-new').onclick = async () => {
  if (project.pages.length) await create(`Tài liệu ${(await db.all('projects')).length + 1}`);
  $('#home').hidden = true; openCamera();
};
navigator.serviceWorker?.register('sw.js');
render().then(async () => {
  const job = await load('job');
  if (job && await db.get('projects', job.project)) {
    project = { id: job.project }; await render(); msg('Lần xuất PDF trước bị gián đoạn. ');
    $('#msg').append(Object.assign(document.createElement('button'), { textContent: 'Xuất lại', onclick: () => exportPdf(job.name) }));
  }
  const d = await load('draft'); if (!d) { if (!job) home(); return; }
  const wait = setInterval(() => { if (ready()) { clearInterval(wait); edit(d.raw); } }, 500);
});
