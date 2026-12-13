import { useRef, useState } from "react";
import { Check, Mic, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";
import { classifySpeakerDistortion } from "../../utils/diagnosticsLogic";

interface AudioTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function AudioTest({ onComplete }: AudioTestProps) {
  const [activeChannel, setActiveChannel] = useState<string | null>(null);
  const [testedChannels, setTestedChannels] = useState<string[]>([]);
  const [distortedSteps, setDistortedSteps] = useState<string[]>([]);
  const [busyOnlyCrackle, setBusyOnlyCrackle] = useState(false);
  const [highVolOnlyClip, setHighVolOnlyClip] = useState(false);
  const [micHarmonicNote, setMicHarmonicNote] = useState<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  const playTone = (channel: "left" | "right" | "stereo" | "sweep") => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctxRef.current) ctxRef.current = new AudioCtx();
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = channel === "sweep" ? "triangle" : "sine";
    if (channel === "sweep") {
      osc.frequency.setValueAtTime(20, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(20000, ctx.currentTime + 2.4);
    } else {
      osc.frequency.setValueAtTime(channel === "left" ? 440 : channel === "right" ? 587.33 : 523.25, ctx.currentTime);
    }

    panner.pan.setValueAtTime(
      channel === "left" ? -1 : channel === "right" ? 1 : 0,
      ctx.currentTime
    );

    const dur = channel === "sweep" ? 2.45 : 1.25;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur - 0.05);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);

    setActiveChannel(channel);
    setTestedChannels((prev) => (prev.includes(channel) ? prev : [...prev, channel]));

    osc.start();
    osc.stop(ctx.currentTime + dur);
    osc.onended = () => setActiveChannel(null);
  };

  const playFreqStep = (id: string, hz: number) => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctxRef.current) ctxRef.current = new AudioCtx();
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.0);
    osc.connect(gain);
    gain.connect(ctx.destination);
    setActiveChannel(id);
    setTestedChannels((p) => (p.includes(id) ? p : [...p, id]));
    osc.start();
    osc.stop(ctx.currentTime + 1.05);
    osc.onended = () => setActiveChannel(null);
  };

  const runMicHarmonicEstimate = async () => {
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!ctxRef.current) ctxRef.current = new AudioCtx();
      const ctx = ctxRef.current;
      if (ctx.state === "suspended") await ctx.resume();

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      const micSrc = ctx.createMediaStreamSource(stream);
      micSrc.connect(analyser);

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      g.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      await new Promise((r) => setTimeout(r, 450));

      const bins = new Float32Array(analyser.frequencyBinCount);
      analyser.getFloatFrequencyData(bins);
      osc.stop();

      const binHz = ctx.sampleRate / analyser.fftSize;
      const f1 = bins[Math.round(440 / binHz)] ?? -100;
      const f2 = bins[Math.round(880 / binHz)] ?? -100;
      const f3 = bins[Math.round(1320 / binHz)] ?? -100;
      const harmonicGap = Math.round((Math.max(f2, f3) - f1) * 10) / 10;
      setMicHarmonicNote(
        `440Hz fundamental ${Math.round(f1)} dBFS vs 2nd/3rd harmonic diff ${harmonicGap} dB (estimated, uncalibrated mic — never a lab dB THD figure).`
      );
    } catch {
      setMicHarmonicNote("Mic unavailable or permission denied for harmonic estimation.");
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  };

  const verdict = classifySpeakerDistortion(distortedSteps, busyOnlyCrackle, highVolOnlyClip);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        Disable Windows Spatial Sound / EQ enhancements first, and compare speakers vs headphones to separate damaged speaker cones from driver/DPC crackle.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { id: "left" as const, title: "Left Speaker", sub: "440 Hz · Pan -1.0" },
          { id: "right" as const, title: "Right Speaker", sub: "587 Hz · Pan +1.0" },
          { id: "stereo" as const, title: "Stereo Center", sub: "523 Hz · Balanced" },
          { id: "sweep" as const, title: "Full Sweep", sub: "20 Hz → 20 kHz" },
        ].map((btn) => {
          const isPlaying = activeChannel === btn.id;
          const wasTested = testedChannels.includes(btn.id);
          return (
            <button
              key={btn.id}
              onClick={() => playTone(btn.id)}
              className="p-4 rounded-xl text-left cursor-pointer transition-all"
              style={{
                background: isPlaying ? "var(--accent-glow)" : "var(--bg-hover)",
                border: `1px solid ${
                  isPlaying
                    ? "var(--accent)"
                    : wasTested
                    ? "rgba(34, 197, 94, 0.45)"
                    : "var(--border)"
                }`,
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-sm">{btn.title}</span>
                <Volume2 size={16} color={isPlaying ? "var(--accent)" : "var(--text-secondary)"} />
              </div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                {isPlaying ? "Playing tone..." : btn.sub}
              </div>
            </button>
          );
        })}
      </div>

      <div className="p-3 rounded-xl space-y-2.5 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">Step Distortion &amp; Harmonic Classifier:</span>
          <button type="button" className="btn-secondary py-1 px-2.5 text-xs" onClick={runMicHarmonicEstimate}>
            <Mic size={12} /> Estimate 440Hz Harmonics (Uncalibrated Mic)
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: "hz100", hz: 100, label: "100 Hz (Voice Coil/Buzz)" },
            { id: "hz440", hz: 440, label: "440 Hz (Mid)" },
            { id: "hz1000", hz: 1000, label: "1 kHz (Grille Rattle)" },
            { id: "hz3000", hz: 3000, label: "3 kHz (Treble)" },
          ].map((step) => {
            const dist = distortedSteps.includes(step.id);
            return (
              <div key={step.id} className="flex items-center gap-1 rounded-lg p-1" style={{ background: "var(--bg-hover)" }}>
                <button type="button" className="btn-secondary py-1 px-2 text-xs" onClick={() => playFreqStep(step.id, step.hz)}>
                  {activeChannel === step.id ? "Playing..." : step.label}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDistortedSteps((p) => (p.includes(step.id) ? p.filter((x) => x !== step.id) : [...p, step.id]))
                  }
                  className="px-2 py-1 rounded text-[10px] font-semibold"
                  style={{
                    background: dist ? "rgba(220,38,38,0.2)" : "rgba(22,163,74,0.16)",
                    color: dist ? "var(--red)" : "var(--green)",
                  }}
                >
                  {dist ? "Distorted!" : "Clean"}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-4" style={{ color: "var(--text-secondary)" }}>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={busyOnlyCrackle} onChange={(e) => setBusyOnlyCrackle(e.target.checked)} />
            <span>Crackles only when CPU/Wi-Fi is busy (DPC stall)</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={highVolOnlyClip} onChange={(e) => setHighVolOnlyClip(e.target.checked)} />
            <span>Distorts only above 85% volume (DSP clipping)</span>
          </label>
        </div>
        {micHarmonicNote && <div className="font-mono-num" style={{ color: "var(--text-muted)" }}>{micHarmonicNote}</div>}
        <div className="p-2 rounded" style={{ background: "var(--bg-hover)" }}>
          <strong>Diagnosis:</strong> {verdict.text}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              "Stereo speakers & sweep verified",
              `${verdict.text} · Channels: ${testedChannels.join(", ") || "manual"}`
            )
          }
        >
          <Check size={14} /> Both Channels Clear (Pass)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() => onComplete("warning", `Speaker warning: ${verdict.kind}`, verdict.text)}
        >
          Loose Grille / DPC Warning
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() => onComplete("fail", `Speaker fault: ${verdict.kind}`, verdict.text)}
        >
          <X size={14} /> Blown Cone / Dead Channel (Fail)
        </button>
      </div>
    </div>
  );
}
