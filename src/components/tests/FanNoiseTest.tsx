import { useState } from "react";
import { AlertTriangle, Check, Mic, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface FanNoiseTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

interface BandStats {
  label: string;
  range: string;
  peakDb: number;
  medianDb: number;
  crestDb: number;
}

function summarizeBand(values: number[], label: string, range: string): BandStats {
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

export default function FanNoiseTest({ onComplete }: FanNoiseTestProps) {
  const [sampling, setSampling] = useState(false);
  const [peakHz, setPeakHz] = useState<number | null>(null);
  const [relDb, setRelDb] = useState<number | null>(null);
  const [bands, setBands] = useState<BandStats[]>([]);
  const [classification, setClassification] = useState<string | null>(null);

  const runAcousticSample = async () => {
    setSampling(true);
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser);

      const bins = new Float32Array(analyser.frequencyBinCount);
      const binHz = ctx.sampleRate / analyser.fftSize;
      const accum = new Float32Array(bins.length);
      const frames = 12;
      let maxVal = -120;
      let maxFreq = 0;

      for (let i = 0; i < frames; i++) {
        await new Promise((r) => setTimeout(r, 280));
        analyser.getFloatFrequencyData(bins);
        for (let b = 2; b < bins.length; b++) {
          const val = Number.isFinite(bins[b]) ? bins[b] : -120;
          accum[b] += val;
          const hz = b * binHz;
          if (hz >= 80 && hz <= 16000 && val > maxVal) {
            maxVal = val;
            maxFreq = hz;
          }
        }
      }

      const lowBins: number[] = [];
      const midBins: number[] = [];
      const highMidBins: number[] = [];
      const whineBins: number[] = [];

      for (let b = 2; b < bins.length; b++) {
        const avgDb = accum[b] / frames;
        const hz = b * binHz;
        if (hz >= 80 && hz < 250) lowBins.push(avgDb);
        else if (hz >= 250 && hz < 900) midBins.push(avgDb);
        else if (hz >= 900 && hz < 2000) highMidBins.push(avgDb);
        else if (hz >= 2000 && hz <= 15000) whineBins.push(avgDb);
      }

      const low = summarizeBand(lowBins, "Chassis Resonance", "80–250 Hz");
      const mid = summarizeBand(midBins, "Airflow vs Bearing", "250–900 Hz");
      const highMid = summarizeBand(highMidBins, "High-RPM / Scrape", "0.9–2 kHz");
      const whine = summarizeBand(whineBins, "Coil Whine", "2–15 kHz");
      setBands([low, mid, highMid, whine]);
      setPeakHz(Math.round(maxFreq));
      setRelDb(Math.round(maxVal));

      if (whine.peakDb > -48 && whine.crestDb >= 14) {
        setClassification(
          "Narrowband high-frequency spike (2–15 kHz, high spectral crest) — Electronics Coil Whine. Normal switching noise, does NOT wear bearings or harm components."
        );
      } else if ((mid.peakDb > -52 && mid.crestDb >= 12) || (highMid.peakDb > -52 && highMid.crestDb >= 12)) {
        setClassification(
          "Sharp tonal spike in 250–2000 Hz (crest >= 12 dB above broadband floor) — suspicious for Fan Bearing Rattle, loose fin buzz, or blade rub. Inspect carefully."
        );
      } else if (mid.peakDb > -58) {
        setClassification(
          "Broadband low-crest airflow noise (250–900 Hz without tonal rattle) — Normal cooling fan airflow whoosh."
        );
      } else if (low.peakDb > -55 && low.peakDb > mid.peakDb + 5) {
        setClassification(
          "Low-frequency hum only (80–250 Hz) — surface/desk resonance or transformer hum rather than fan bearing defect."
        );
      } else {
        setClassification("Quiet ambient floor recorded (fans silent or off at idle).");
      }
    } catch {
      setClassification("Microphone unavailable or OS permission denied.");
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
      setSampling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl text-xs space-y-1.5"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div className="font-semibold flex items-center gap-2">
          <Volume2 size={14} color="var(--accent)" />
          Fan Bearing &amp; Coil-Whine Acoustic Assessment (4-Band Crest FFT · 100% Local)
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Hold the laptop at ~30 cm in a quiet room (optionally during CPU Stress). Separates broadband airflow (low crest) from tonal bearing clicks (high crest 250–2000 Hz) and high-frequency coil whine (2–15 kHz).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={sampling} onClick={runAcousticSample}>
          <Mic size={14} /> {sampling ? "Listening (~3.5s)..." : "Sample 3.5s 4-Band Spectrum"}
        </button>
        {peakHz !== null && (
          <div className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
            Dominant Peak: <strong style={{ color: "var(--text-primary)" }}>{peakHz} Hz</strong> · Peak Level:{" "}
            <strong>{relDb} dBFS</strong>
          </div>
        )}
      </div>

      {bands.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {bands.map((b) => (
            <div key={b.label} className="p-2.5 rounded-lg text-xs" style={{ background: "var(--bg-hover)" }}>
              <div className="font-semibold">{b.label}</div>
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{b.range}</div>
              <div className="font-mono-num mt-1">
                Peak {b.peakDb} dB · Crest <strong>{b.crestDb} dB</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      {classification && (
        <div
          className="p-3 rounded-lg text-xs"
          style={{
            background: "var(--bg-hover)",
            borderLeft: "3px solid var(--accent)",
          }}
        >
          {classification}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Acoustic check normal${peakHz ? ` (peak ${peakHz} Hz)` : ""}`,
              classification ?? "Smooth airflow / silent idle without bearing grind"
            )
          }
        >
          <Check size={14} /> Normal Airflow / Harmless Coil Whine
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() =>
            onComplete(
              "warning",
              `Loud airflow / minor fan buzz${peakHz ? ` (${peakHz} Hz)` : ""}`,
              "Likely dusty vents or mild fan wear — clean vents first"
            )
          }
        >
          <AlertTriangle size={14} /> Loud / Needs Dust Clean
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              `Grinding / rattling fan bearing detected${peakHz ? ` (${peakHz} Hz)` : ""}`,
              "Audible clicking/grinding bearing defect — factor fan replacement into budget"
            )
          }
        >
          <X size={14} /> Grinding Bearing / Dead Fan
        </button>
      </div>
    </div>
  );
}
