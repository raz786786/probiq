import { useRef, useState } from "react";
import { Check, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface AudioTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function AudioTest({ onComplete }: AudioTestProps) {
  const [activeChannel, setActiveChannel] = useState<string | null>(null);
  const [testedChannels, setTestedChannels] = useState<string[]>([]);
  const [distortedSteps, setDistortedSteps] = useState<string[]>([]);
  const ctxRef = useRef<AudioContext | null>(null);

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

  const playTone = (channel: "left" | "right" | "stereo" | "sweep") => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume();
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = channel === "sweep" ? "triangle" : "sine";
    if (channel === "sweep") {
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1100, ctx.currentTime + 1.1);
    } else {
      osc.frequency.setValueAtTime(channel === "left" ? 440 : channel === "right" ? 587.33 : 523.25, ctx.currentTime);
    }

    panner.pan.setValueAtTime(
      channel === "left" ? -1 : channel === "right" ? 1 : 0,
      ctx.currentTime
    );

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);

    setActiveChannel(channel);
    setTestedChannels((prev) => (prev.includes(channel) ? prev : [...prev, channel]));

    osc.start();
    osc.stop(ctx.currentTime + 1.25);
    osc.onended = () => setActiveChannel(null);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        Play isolated Left, Right, and Stereo tones to verify both laptop speakers (or headphone jack) produce clear audio without crackling.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { id: "left" as const, title: "Left Speaker", sub: "440 Hz · Pan -1.0" },
          { id: "right" as const, title: "Right Speaker", sub: "587 Hz · Pan +1.0" },
          { id: "stereo" as const, title: "Stereo Center", sub: "523 Hz · Balanced" },
          { id: "sweep" as const, title: "Freq Sweep", sub: "220 → 1100 Hz" },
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

      <div className="p-3 rounded-xl space-y-2 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="font-semibold">Objective Frequency Step Distortion Check (Disable Windows Spatial Sound / EQ first; compare speakers vs headphones):</div>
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
                  {dist ? "Rattle!" : "Clean"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              "Stereo speakers & audio output verified",
              `Channels tested: ${testedChannels.join(", ") || "manual confirmation"}`
            )
          }
        >
          <Check size={14} /> Both Channels Clear (Pass)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() =>
            onComplete("warning", "Audio imbalance or distortion noted", "One channel quieter or slight rattle")
          }
        >
          Imbalance / Warning
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete("fail", "Speaker / audio output failed", "No sound or broken channel")
          }
        >
          <X size={14} /> Mark Audio Failed
        </button>
      </div>
    </div>
  );
}
