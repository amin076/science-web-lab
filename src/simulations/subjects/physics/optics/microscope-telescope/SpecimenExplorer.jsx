import { useState } from 'react';
import { MenuItem, Select, Slider, Stack, Typography } from '@mui/material';
import MicroscopeSpecimens, { SPECIMENS } from '../microscope/MicroscopeSpecimens';

export { SPECIMENS, microscopeFieldWidthUm } from '../microscope/specimenModel.js';

export default function SpecimenExplorer() {
  const [specimen, setSpecimen] = useState('leaf');
  const [magnification, setMagnification] = useState(100);
  const [focus, setFocus] = useState(0.5);
  const [light, setLight] = useState(1);
  return <Stack spacing={1.2} sx={{ py: 1 }}>
    <Typography sx={{ color: '#94a3b8', fontSize: 11 }}>This specimen viewer has independent controls. The ray bench below does not change its magnification.</Typography>
    <Select size="small" fullWidth value={specimen} onChange={e => setSpecimen(e.target.value)} aria-label="Select specimen">
      {Object.entries(SPECIMENS).map(([key, data]) => <MenuItem key={key} value={key}>{data.name}</MenuItem>)}
    </Select>
    <MicroscopeSpecimens specimen={specimen} magnification={magnification} focus={focus} light={light} />
    <Typography sx={{ fontSize: 12 }}>Magnification: {magnification}×</Typography>
    <Slider min={40} max={1000} step={10} value={magnification} onChange={(_, value) => setMagnification(value)} aria-label="Specimen magnification" />
    <Typography sx={{ fontSize: 12 }}>Focus</Typography>
    <Slider min={0} max={1} step={0.01} value={focus} onChange={(_, value) => setFocus(value)} aria-label="Specimen focus" />
    <Typography sx={{ fontSize: 12 }}>Illumination</Typography>
    <Slider min={0.3} max={2} step={0.05} value={light} onChange={(_, value) => setLight(value)} aria-label="Specimen illumination" />
  </Stack>;
}
