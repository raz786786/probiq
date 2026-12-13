import { useState } from "react";
import { AlertTriangle, Check, Mic, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface FanNoiseTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function FanNoiseTest({ onComplete }: FanNoiseTestProps) {
  const [sampling, setSampling] = useState(false);
  const [peakHz, setPeakHz] = useState<number | null>(null);
  const [relDb, setRelDb] = useState<number | null>(null);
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
      let maxVal = -120;
      let maxFreq = 0;

      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 280));
        analyser.getFloatFrequencyData(bins);
        for (let b = 2; b < bins.length; b++) {
          const hz = b * binHz;
          if (hz < 80 || hz > 16000) continue;
          if (bins[b] > maxVal) {
            maxVal = bins[b];
            maxFreq = hz;
          }
        }
      }

      setPeakHz(Math.round(maxFreq));
      setRelDb(Math.round(maxVal));
      if (maxFreq >= 2000 && maxFreq <= 15000) {
        setClassification(
          "Thin high-frequency band (2–15 kHz) — typical harmless electronics Coil Whine (does NOT damage hardware or require price deduction like a dying fan)."
        );
      } else if (maxFreq > 0) {
        setClassification(
          "Low-mid frequency peak (<2 kHz) — airflow, chassis resonance, or potential fan bearing wear if grinding/rattling is audible."
        );
      } else {
        setClassification("Quiet ambient floor recorded.");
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
          Fan Bearing &amp; Coil-Whine Acoustic Assessment (100% Local — Never Uploaded)
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Hold the laptop at ~30 cm in a quiet room (optionally during CPU Stress). Note: Laptop microphones are uncalibrated — treat readings as relative guidance alongside your ears.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={sampling} onClick={runAcousticSample}>
          <Mic size={14} /> {sampling ? "Listening (~3.5s)..." : "Sample 3.5s Acoustic Spectrum"}
        </button>
        {peakHz !== null && (
          <div className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
            Dominant Peak: <strong style={{ color: "var(--text-primary)" }}>{peakHz} Hz</strong> · Relative Level:{" "}
            <strong>{relDb} dBFS</strong>
          </div>
        )}
      </div>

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
