// Educational dimensions are representative, not measurements of a photographed specimen.
export const SPECIMENS = {
  leaf: { name: 'Elodea leaf', size: 'Cells ~50–100 µm', color: '#4ade80' },
  onion: { name: 'Onion epidermis', size: 'Cells ~200–400 µm', color: '#c4b5fd' },
  yeast: { name: 'Budding yeast', size: 'Cells ~3–8 µm', color: '#fcd34d' },
  bacteria: { name: 'Rod bacteria', size: 'Cells ~1–3 µm', color: '#67e8f9' },
  virus: { name: 'Virus (optically unresolved)', size: 'Particles ~0.05–0.15 µm', color: '#fb7185' },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function microscopeFieldWidthUm(magnification) {
  // Representative 18 mm eyepiece field number with a 10x eyepiece.
  if (!Number.isFinite(magnification) || magnification <= 0) throw new RangeError('Magnification must be positive');
  return 18000 / (magnification / 10);
}
// Retain at most one scratch surface per mounted viewer. A filtered draw for
// every cell and organelle can otherwise queue thousands of filter passes.
const specimenLayers = new WeakMap();
function layerFor(target, w, h) {
  const host = target.canvas;
  let layer = specimenLayers.get(host);
  if (!layer) {
    const surface = host.ownerDocument?.createElement('canvas') ??
      (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : null);
    layer = surface?.getContext('2d');
    if (!layer) return null;
    specimenLayers.set(host, layer);
  }
  if (layer.canvas.width !== w) layer.canvas.width = w;
  if (layer.canvas.height !== h) layer.canvas.height = h;
  return layer;
}
export function renderSpecimen(ctx, width, height, specimen, magnification, focus, light, pixelRatio = 1) {
  if (!ctx || width < 1 || height < 1) return;
  const dpr = Math.min(2, pixelRatio || 1);
  const pixelW = Math.round(width * dpr);
  const pixelH = Math.round(height * dpr);
  if (ctx.canvas.width !== pixelW) ctx.canvas.width = pixelW;
  if (ctx.canvas.height !== pixelH) ctx.canvas.height = pixelH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#071b20'; ctx.fillRect(0, 0, width, height);
  const field = microscopeFieldWidthUm(magnification);
  // The eyepiece field spans the circular aperture, not the rectangular canvas.
  const radius = Math.min(width, height) * 0.47;
  const pxPerUm = 2 * radius / field;
  const blur = Math.abs(focus - 0.5) * 13;
  const brightness = clamp(light, 0.2, 2);
  const filtered = specimen !== 'virus' && (blur > 0 || brightness !== 1);
  const filter = `blur(${blur.toFixed(1)}px) brightness(${brightness})`;
  const target = ctx;
  const layer = filtered ? layerFor(target, pixelW, pixelH) : null;
  if (layer) {
    ctx = layer;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#071b20';
    ctx.fillRect(0, 0, width, height);
  }
  const cell = (x, y, cw, ch, stroke, fill) => {
    ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, cw, ch, Math.min(10, cw / 8)); ctx.fill(); ctx.stroke();
  };
  ctx.save();
  ctx.beginPath(); ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2); ctx.clip();
  if (filtered && !layer) ctx.filter = filter; // Non-DOM canvas fallback.
  if (specimen === 'leaf' || specimen === 'onion') {
    const cw = (specimen === 'leaf' ? 75 : 280) * pxPerUm;
    const ch = (specimen === 'leaf' ? 45 : 95) * pxPerUm;
    const cols = Math.ceil(radius / cw) + 1;
    const rows = Math.ceil(radius / ch) + 1;
    const inset = Math.min(1, cw / 4, ch / 4);
    for (let ix = -cols; ix <= cols; ix++) for (let iy = -rows; iy <= rows; iy++) {
      const x = width / 2 + ix * cw - cw / 2, y = height / 2 + iy * ch - ch / 2;
      if (x < -cw || x > width || y < -ch || y > height) continue;
      cell(x + inset, y + inset, cw - 2 * inset, ch - 2 * inset, specimen === 'leaf' ? '#5ce38c' : '#c7a3f2', specimen === 'leaf' ? '#173c2b' : '#33283b');
      if (specimen === 'leaf') {
        for (let k = 0; k < 10; k++) {
          const ax = x + cw * (0.12 + (k % 5) * 0.18), ay = y + ch * (k < 5 ? 0.16 : 0.78);
          ctx.fillStyle = '#80f478'; ctx.beginPath(); ctx.ellipse(ax, ay, Math.max(1, cw * 0.048), Math.max(1, ch * 0.10), 0.4, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        ctx.fillStyle = '#8865ab'; ctx.beginPath(); ctx.ellipse(x + cw * 0.58, y + ch * 0.52, Math.max(1, cw * 0.075), Math.max(1, ch * 0.16), 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (specimen !== 'virus') {
    // Deterministic coordinates in micrometres keep features in place as zoom changes.
    const length = specimen === 'yeast' ? 6 : 2.5;
    const spacing = specimen === 'yeast' ? 17 : 9;
    // Subsample over the whole field at low zoom rather than truncating its edges.
    const halfCount = Math.ceil(field / (2 * spacing)) + 2;
    const stride = 2 ** Math.max(0, Math.ceil(Math.log2(halfCount / 60)));
    const limit = Math.ceil(halfCount / stride) * stride;
    for (let i = -limit; i <= limit; i += stride) for (let j = -limit; j <= limit; j += stride) {
      if (i * i + j * j > halfCount * halfCount) continue;
      const hash = Math.sin(i * 97.1 + j * 31.7) * 43758.5453;
      const part = hash - Math.floor(hash);
      if (part < 0.24) continue;
      const x = width / 2 + (i * spacing + (part - 0.5) * spacing * 0.6) * pxPerUm;
      const y = height / 2 + (j * spacing + (part - 0.5) * spacing * 0.5) * pxPerUm;
      ctx.save(); ctx.translate(x, y); ctx.rotate(part * Math.PI);
      if (specimen === 'yeast') {
        ctx.fillStyle = '#f3d68a'; ctx.strokeStyle = '#9e7c44'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(0, 0, Math.max(1, length * pxPerUm / 2), Math.max(1, length * pxPerUm * 0.38), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(length * pxPerUm * 0.48, -length * pxPerUm * 0.2, Math.max(1, length * pxPerUm * 0.2), Math.max(1, length * pxPerUm * 0.18), 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#68d4d7'; ctx.beginPath(); ctx.roundRect(-length * pxPerUm / 2, -0.4 * pxPerUm, length * pxPerUm, Math.max(1, 0.8 * pxPerUm), Math.max(1, 0.4 * pxPerUm)); ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
  if (layer) {
    // Filter the assembled image once. Retain the hard circular aperture,
    // and restore the unfiltered context before drawing labels or the ruler.
    ctx = target;
    ctx.save();
    ctx.beginPath(); ctx.arc(width / 2, height / 2, radius, 0, Math.PI * 2); ctx.clip();
    ctx.filter = filter;
    ctx.drawImage(layer.canvas, 0, 0, width, height);
    ctx.restore();
  }
  // A virus smaller than the ~0.2 µm diffraction limit cannot be optically resolved.
  if (specimen === 'virus') {
    ctx.fillStyle = '#d3dae6'; ctx.font = '13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('No virus particles resolved', width / 2, height / 2 - 8);
    ctx.font = '11px system-ui'; ctx.fillStyle = '#95a8bd';
    ctx.fillText('Electron microscopy is required for particle detail', width / 2, height / 2 + 14);
    ctx.textAlign = 'left';
  }
  // Choose a legible label first. The bar uses the same transform as the specimen.
  const barUm = Math.round(field / 10);
  const barPx = barUm * pxPerUm;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  const bx = 22, by = height - 29;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + barPx, by); ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.moveTo(bx + barPx, by - 5); ctx.lineTo(bx + barPx, by + 5); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '12px system-ui'; ctx.fillText(`${barUm} µm`, bx, by - 10);
}
