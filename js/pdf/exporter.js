// PDF tối giản: nhúng thẳng JPEG, ghép bằng Blob nên không giải nén các trang vào RAM
export async function makePdf(ids, load, orient, progress) {
  const parts = [], offs = []; let pos = 0;
  const add = x => { const b = new Blob([x]); parts.push(b); pos += b.size; };
  const obj = (n, head, data) => {
    offs[n] = pos; add(`${n} 0 obj\n${head}\n`);
    if (data) { add('stream\n'); add(data); add('\nendstream\n'); }
    add('endobj\n');
  };
  add('%PDF-1.4\n');
  const kids = [];
  for (let i = 0; i < ids.length; i++) {
    const { out } = await load(ids[i]), bm = await createImageBitmap(out), w = bm.width, h = bm.height; bm.close();
    const land = orient === 'l' || (orient === 'auto' && w > h);
    const W = land ? 841.89 : 595.28, H = land ? 595.28 : 841.89;
    const s = Math.min(W / w, H / h), n = 3 + i * 3;
    const draw = `q ${w * s} 0 0 ${h * s} ${(W - w * s) / 2} ${(H - h * s) / 2} cm /I Do Q`;
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    obj(n + 1, `<</Length ${draw.length}>>`, draw);
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${out.size}>>`, out);
    kids.push(`${n} 0 R`); progress(i + 1);
  }
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.join(' ')}]>>`);
  const x = pos, size = offs.length;
  add(`xref\n0 ${size}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${size}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
// ZIP không nén (ảnh vốn đã nén), ghép bằng Blob
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const le = (...f) => { const v = new DataView(new ArrayBuffer(f.reduce((s, [, n]) => s + n, 0))); let p = 0; for (const [x, n] of f) { n === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += n; } return v.buffer; };
export async function makeZip(items, progress) {
  const parts = [], dir = []; let pos = 0, dirSize = 0;
  for (const [i, { name, get }] of items.entries()) {
    const data = await get(), bytes = new Uint8Array(await data.arrayBuffer()), id = new TextEncoder().encode(name);
    let crc = -1; for (const b of bytes) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8); crc = ~crc >>> 0;
    const info = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [crc, 4], [data.size, 4], [data.size, 4], [id.length, 2], [0, 2]];
    const head = le([0x04034b50, 4], ...info);
    const entry = le([0x02014b50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]);
    parts.push(head, id, data); dir.push(entry, id); pos += 30 + id.length + data.size; dirSize += 46 + id.length; progress(i + 1);
  }
  const end = le([0x06054b50, 4], [0, 2], [0, 2], [items.length, 2], [items.length, 2], [dirSize, 4], [pos, 4], [0, 2]);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
export async function share(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
