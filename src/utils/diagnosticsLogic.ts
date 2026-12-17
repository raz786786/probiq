export interface VramRegion {
  name: string;
  ox: number;
  oy: number;
}

export interface BandStats {
  label: string;
  range: string;
  peakDb: number;
  medianDb: number;
  crestDb: number;
}

export interface FanAcousticVerdict {
  kind: "coil_whine" | "bearing_rattle" | "airflow" | "low_hum" | "quiet";
  text: string;
}

export function getVramSampleRegions(texSize: number, readDim: number): VramRegion[] {
  const maxOff = Math.max(0, texSize - readDim);
  const midOff = Math.floor(maxOff / 2);
  return [
    { name: "Top-Left", ox: 0, oy: 0 },
    { name: "Top-Right", ox: maxOff, oy: 0 },
    { name: "Center", ox: midOff, oy: midOff },
    { name: "Bottom-Left", ox: 0, oy: maxOff },
    { name: "Bottom-Right", ox: maxOff, oy: maxOff },
  ];
}

export function summarizeBand(values: number[], label: string, range: string): BandStats {
  if (values.length === 0) {
    return { label, range, peakDb: -120, medianDb: -120, crestDb: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const peakDb = sorted[sorted.length - 1];
  const medianDb = sorted[Math.floor(sorted.length / 2)];
  return {
    label,
    range,
    peakDb: Math.round(peakDb),
    medianDb: Math.round(medianDb),
    crestDb: Math.round((peakDb - medianDb) * 10) / 10,
  };
}

export function classifyFanAcoustic(
  low: BandStats,
  mid: BandStats,
  highMid: BandStats,
  whine: BandStats
): FanAcousticVerdict {
  if (whine.peakDb > -48 && whine.crestDb >= 14) {
    return {
      kind: "coil_whine",
      text: "Narrowband high-frequency spike (2–15 kHz, crest >=14 dB) — Electronics Coil Whine. Harmless switching/PD choke noise (does NOT damage bearings or require fan replacement deduction).",
    };
  }
  if ((mid.peakDb > -52 && mid.crestDb >= 12) || (highMid.peakDb > -52 && highMid.crestDb >= 12)) {
    return {
      kind: "bearing_rattle",
      text: "Prominent tonal spike in 250–2000 Hz (crest >=12 dB above broadband floor) — suspicious for Fan Bearing Rattle or blade rub. Note: uncalibrated laptop mic guidance.",
    };
  }
  if (mid.peakDb > -58) {
    return {
      kind: "airflow",
      text: "Broadband low-crest airflow (250–900 Hz without tonal spike) — Normal cooling fan air movement.",
    };
  }
  if (low.peakDb > -55 && low.peakDb > mid.peakDb + 5) {
    return {
      kind: "low_hum",
      text: "Low-frequency hum only (80–250 Hz) — likely desk/chassis resonance rather than bearing wear.",
    };
  }
  return {
    kind: "quiet",
    text: "Quiet ambient floor recorded (fans silent or low-RPM at idle).",
  };
}

export interface SpeakerDistortionVerdict {
  kind: "clean" | "blown_cone" | "loose_grille" | "dpc_driver" | "dsp_clipping";
  text: string;
}

export function classifySpeakerDistortion(
  distortedSteps: string[],
  busyOnlyCrackle: boolean,
  highVolOnlyClip: boolean
): SpeakerDistortionVerdict {
  if (distortedSteps.length >= 3 || (distortedSteps.includes("hz100") && distortedSteps.length >= 2)) {
    return {
      kind: "blown_cone",
      text: "Distortion across multiple steps including bass — blown cone / rubbing voice coil (replace speaker assembly).",
    };
  }
  if (distortedSteps.length === 1) {
    return {
      kind: "loose_grille",
      text: `Resonance rattle at a single frequency (${distortedSteps[0]}) — likely loose speaker grille or chassis buzz.`,
    };
  }
  if (busyOnlyCrackle) {
    return {
      kind: "dpc_driver",
      text: "Crackling only when CPU/network is busy — DPC / audio driver stall rather than broken speaker cone.",
    };
  }
  if (highVolOnlyClip) {
    return {
      kind: "dsp_clipping",
      text: "Clean at normal volume, clips only near 100% — OS EQ / Spatial DSP limiter clipping (disable audio enhancements).",
    };
  }
  return {
    kind: "clean",
    text: "Clean speaker output across all tested frequencies.",
  };
}

export function computeBatteryTruthHealth(
  fullChargeMwh: number,
  designMwh: number
): number | null {
  if (!Number.isFinite(fullChargeMwh) || !Number.isFinite(designMwh) || designMwh <= 0) {
    return null;
  }
  const pct = (fullChargeMwh / designMwh) * 100;
  return Math.round(pct * 10) / 10;
}
