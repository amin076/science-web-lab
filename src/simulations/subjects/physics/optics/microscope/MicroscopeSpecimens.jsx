import { useEffect, useRef } from 'react';
import { Box, Stack, Typography, Alert } from '@mui/material';

import { SPECIMENS, microscopeFieldWidthUm, renderSpecimen } from './specimenModel.js';

export { SPECIMENS, microscopeFieldWidthUm };

export default function MicroscopeSpecimens({ specimen = 'leaf', magnification = 100, focus = 0.5, light = 1 }) {
  const canvas = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return undefined;
    let lastWidth = 0;
    let raf = 0;
    const redraw = (force = false) => {
      const w = Math.max(1, Math.round(element.getBoundingClientRect().width));
      if (!force && w === lastWidth) return;
      lastWidth = w;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (w > 0 && element.isConnected) renderSpecimen(element.getContext('2d'), Math.min(w, 1400), Math.round(Math.min(w, 1400) * 0.65), specimen, magnification, focus, light, window.devicePixelRatio);
      });
    };
    redraw(true);
    const observer = new ResizeObserver(() => redraw());
    observer.observe(element.parentElement);
    return () => { observer.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [specimen, magnification, focus, light]);
  return <Stack spacing={1.2} sx={{ py: 1 }}>
    <Typography sx={{ color: '#94a3b8', fontSize: 11 }}>Schematic specimen · 10× eyepiece, 18 mm field number. Density is illustrative.</Typography>
    <Box sx={{ width: '100%', overflow: 'hidden', borderRadius: 2, border: '1px solid #36546b', bgcolor: '#071b20' }}>
      <canvas ref={canvas} aria-label="Microscopic schematic specimen with scale bar" style={{ display: 'block', width: '100%', aspectRatio: '20 / 13' }} />
    </Box>
    <Typography sx={{ fontSize: 12 }}>{SPECIMENS[specimen].size} · field diameter ≈ {microscopeFieldWidthUm(magnification).toFixed(0)} µm</Typography>
    {magnification > 400 && <Alert severity="info" sx={{ fontSize: 11 }}>Increasing display magnification does not add optical resolution. High-power objectives may need immersion oil and appropriate illumination.</Alert>}
    {specimen === 'virus' && <Alert severity="warning" sx={{ fontSize: 11 }}>Most viruses are below the ≈0.2 µm resolution limit of a conventional light microscope. This view intentionally shows no resolved viral structure.</Alert>}
  </Stack>;
}
