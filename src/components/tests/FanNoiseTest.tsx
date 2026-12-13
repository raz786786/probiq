import { useState } from "react";
import { AlertTriangle, Check, Mic, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";
import {
  classifyFanAcoustic,
  summarizeBand,
  type BandStats,
  type FanAcousticVerdict,
} from "../../utils/diagnosticsLogic";

interface FanNoiseTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

interface CaptureResult {
  timestamp: string;
  peakHz: number;
  relDb: number;
  bands: BandStats[];
  verdict: FanAcousticVerdict;
}

export default function FanNoiseTest({ onComplete }: FanNoiseTestProps) {
  const [samplingFor, setSamplingFor] = useState<"battery" | "pd_charger" | null>(null);
  const [batteryResult, setBatteryResult] = useState<CaptureResult | null>(null);
  const [pdResult, setPdResult] = useState<CaptureResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCapture = async (ctxMode: "battery" | "pd_charger") => {
    setSamplingFor(ctxMode);
    setErrorMsg(null);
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
      const verdict = classifyFanAcoustic(low, mid, highMid, whine);

      const capture: CaptureResult = {
        timestamp: new Date().toLocaleTimeString(),
        peakHz: Math.round(maxFreq),
        relDb: Math.round(maxVal),
        bands: [low, mid, highMid, whine],
        verdict,
      };
      if (ctxMode === "battery") setBatteryResult(capture);
      else setPdResult(capture);
    } catch {
      setErrorMsg("Microphone unavailable or OS permission denied.");
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
      setSamplingFor(null);
    }
  };

  const activeCapture = pdResult ?? batteryResult;
  const bothRecorded = batteryResult !== null && pdResult !== null;
  const pdOnlyWhine =
    bothRecorded && pdResult.verdict.kind === "coil_whine" && batteryResult.verdict.kind !== "coil_whine";

  const comparisonSummary = bothRecorded
    ? `Battery: ${batteryResult.verdict.kind} (${batteryResult.peakHz} Hz @ ${batteryResult.timestamp}) — PD charger: ${pdResult.verdict.kind} (${pdResult.peakHz} Hz @ ${pdResult.timestamp}).${
        pdOnlyWhine
          ? " Coil whine appears only on PD charging — very common with PD circuits + VRM chokes, harmless, does not predict failure."
          : ""
      }`
    : batteryResult
      ? `Recorded on battery only (${batteryResult.verdict.kind}, ${batteryResult.peakHz} Hz @ ${batteryResult.timestamp}) — switch context and record on PD charger to compare.`
      : pdResult
        ? `Recorded on PD charger only (${pdResult.verdict.kind}, ${pdResult.peakHz} Hz @ ${pdResult.timestamp}) — unplug and record on battery to compare.`
        : null;

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl text-xs space-y-1.5"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div className="font-semibold flex items-center gap-2">
          <Volume2 size={14} color="var(--accent)" />
          Dual-Capture Fan Bearing &amp; PD Coil-Whine Comparison (4-Band Crest FFT · 100% Local)
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Record once on battery and once with the USB-C/AC charger plugged in (~3.5s each at 30 cm). Separating PD charger coil whine from fan bearing rattle prevents false price deductions.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          className={batteryResult ? "btn-secondary" : "btn-primary"}
          disabled={samplingFor !== null}
          onClick={() => runCapture("battery")}
        >
          <Mic size={14} />{" "}
          {samplingFor === "battery"
            ? "Recording on Battery (~3.5s)..."
            : batteryResult
              ? `Re-record on Battery (${batteryResult.timestamp})`
              : "Record on battery"}
        </button>
        <button
          type="button"
          className={pdResult ? "btn-secondary" : "btn-primary"}
          disabled={samplingFor !== null}
          onClick={() => runCapture("pd_charger")}
        >
          <Mic size={14} />{" "}
          {samplingFor === "pd_charger"
            ? "Recording on PD Charger (~3.5s)..."
            : pdResult
              ? `Re-record on PD Charger (${pdResult.timestamp})`
              : "Record on PD charger"}
        </button>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg text-xs" style={{ color: "var(--red)", background: "rgba(220,38,38,0.1)" }}>
          {errorMsg}
        </div>
      )}

      {bothRecorded ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { title: `Battery Capture @ ${batteryResult.timestamp}`, cap: batteryResult },
            { title: `PD Charger Capture @ ${pdResult.timestamp}`, cap: pdResult },
          ].map((col) => (
            <div key={col.title} className="p-3 rounded-xl space-y-2" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
              <div className="text-xs font-bold">{col.title} (Peak {col.cap.peakHz} Hz)</div>
              <div className="grid grid-cols-2 gap-1.5">
                {col.cap.bands.map((b) => (
                  <div key={b.label} className="p-2 rounded text-[11px]" style={{ background: "var(--bg-hover)" }}>
                    <div className="font-semibold">{b.label}</div>
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{b.range}</div>
                    <div className="font-mono-num">
                      {b.peakDb} dB · Crest <strong>{b.crestDb} dB</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : activeCapture ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {activeCapture.bands.map((b) => (
            <div key={b.label} className="p-2.5 rounded-lg text-xs" style={{ background: "var(--bg-hover)" }}>
              <div className="font-semibold">{b.label}</div>
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{b.range}</div>
              <div className="font-mono-num mt-1">
                Peak {b.peakDb} dB · Crest <strong>{b.crestDb} dB</strong>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {comparisonSummary && (
        <div
          className="p-3 rounded-lg text-xs space-y-1"
          style={{
            background: "var(--bg-hover)",
            borderLeft: "3px solid var(--accent)",
          }}
        >
          <div className="font-semibold">{comparisonSummary}</div>
          {activeCapture && <div style={{ color: "var(--text-secondary)" }}>{activeCapture.verdict.text}</div>}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Acoustic check normal${activeCapture ? ` (peak ${activeCapture.peakHz} Hz)` : ""}`,
              comparisonSummary ?? "Smooth airflow / silent idle without bearing grind"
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
              `Loud airflow / minor fan buzz${activeCapture ? ` (${activeCapture.peakHz} Hz)` : ""}`,
              comparisonSummary ?? "Likely dusty vents or mild fan wear — clean vents first"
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
              `Grinding / rattling fan bearing detected${activeCapture ? ` (${activeCapture.peakHz} Hz)` : ""}`,
              comparisonSummary ?? "Audible clicking/grinding bearing defect — factor fan replacement into budget"
            )
          }
        >
          <X size={14} /> Grinding Bearing / Dead Fan
        </button>
      </div>
    </div>
  );
}
