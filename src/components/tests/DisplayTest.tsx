import { useEffect, useRef, useState } from "react";
import { Check, Maximize2, Minimize2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface DisplayTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

const PATTERNS = [
  { name: "Pure Red", bg: "#ff0000", desc: "Inspect for stuck dark or green/blue subpixels" },
  { name: "Pure Green", bg: "#00ff00", desc: "Inspect for dead green subpixels" },
  { name: "Pure Blue", bg: "#0000ff", desc: "Inspect for dead blue subpixels" },
  { name: "Pure White", bg: "#ffffff", desc: "Inspect for dark dust spots, tint, or yellowing" },
  { name: "Pure Black", bg: "#000000", desc: "Inspect for bright stuck pixels & IPS backlight bleed" },
  { name: "5% Dark Gray (OLED)", bg: "#0d0d0d", desc: "Critical OLED test: reveals near-black burn-in & faint uniformity banding" },
  { name: "25% Gray", bg: "#404040", desc: "OLED burn-in, vertical banding & near-black uniformity" },
  { name: "50% Gray", bg: "#808080", desc: "Inspect panel uniformity, pressure mura & retention" },
  { name: "75% Gray", bg: "#bfbfbf", desc: "Check bright panel bruising & taskbar ghosting" },
  { name: "Magenta (OLED)", bg: "#ff00ff", desc: "Exposes worn OLED blue/red subpixel burn-in ghosts" },
  {
    name: "RGB Gradient",
    bg: "linear-gradient(90deg, #000000, #ff0000, #00ff00, #0000ff, #ffffff)",
    desc: "Inspect color banding & bit-depth smoothness",
  },
];

const UNIFORMITY_ZONES = [
  "Top-Left",
  "Top-Center",
  "Top-Right",
  "Mid-Left",
  "Center",
  "Mid-Right",
  "Bot-Left",
  "Bot-Center",
  "Bot-Right",
];

export default function DisplayTest({ onComplete }: DisplayTestProps) {
  const [patternIdx, setPatternIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [flaggedZones, setFlaggedZones] = useState<string[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const infoText = `${window.screen.width}×${window.screen.height} · DPR ${window.devicePixelRatio.toFixed(2)} · ${window.screen.colorDepth}-bit`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setPatternIdx((p) => (p + 1) % PATTERNS.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPatternIdx((p) => (p - 1 + PATTERNS.length) % PATTERNS.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageRef.current) {
        await stageRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection
    }
  };

  const current = PATTERNS[patternIdx];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Detected Panel: <strong style={{ color: "var(--text-primary)" }}>{infoText}</strong> ·{" "}
          Click pattern or use Arrow keys to cycle
        </div>
        <button className="btn-secondary" onClick={toggleFullscreen}>
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          {isFullscreen ? "Exit Fullscreen" : "Fullscreen Inspection"}
        </button>
      </div>

      <div
        ref={stageRef}
        onClick={() => setPatternIdx((p) => (p + 1) % PATTERNS.length)}
        className="rounded-xl cursor-pointer relative overflow-hidden flex items-end justify-between p-4 select-none"
        style={{
          height: isFullscreen ? "100vh" : 260,
          background: current.bg,
          border: "1px solid var(--border)",
        }}
      >
        <div
          className="px-3 py-2 rounded-lg text-xs"
          style={{
            background: "rgba(15, 23, 42, 0.78)",
            color: "#f8fafc",
            backdropFilter: "blur(6px)",
          }}
        >
          <strong>
            {patternIdx + 1}/{PATTERNS.length}: {current.name}
          </strong>{" "}
          — {current.desc}
        </div>
        {isFullscreen && (
          <button
            className="btn-secondary"
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
          >
            Exit Fullscreen (Esc)
          </button>
        )}
      </div>

      <div
        className="p-2.5 rounded-lg text-xs"
        style={{
          background: "var(--bg-primary)",
          border: "1px solid var(--border)",
          color: "var(--text-secondary)",
        }}
      >
        <strong>Inspection Tip:</strong> Wipe dust off first (dust mimics dead pixels).{" "}
        <strong>IPS glow</strong> shifts as you tilt your head; <strong>backlight bleed</strong> stays fixed.{" "}
        Temporary image retention fades in minutes; <strong>OLED burn-in</strong> stays permanent.
      </div>

      <div className="flex flex-wrap gap-2">
        {PATTERNS.map((p, idx) => (
          <button
            key={p.name}
            onClick={() => setPatternIdx(idx)}
            className={idx === patternIdx ? "btn-primary" : "btn-secondary"}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
          3×3 Panel Uniformity / Backlight Bleed / Mura Map (tap any affected zone to log in report):
        </div>
        <div className="grid grid-cols-3 gap-1.5 max-w-sm">
          {UNIFORMITY_ZONES.map((z) => {
            const active = flaggedZones.includes(z);
            return (
              <button
                key={z}
                type="button"
                onClick={() =>
                  setFlaggedZones((prev) =>
                    prev.includes(z) ? prev.filter((x) => x !== z) : [...prev, z]
                  )
                }
                className="py-1.5 px-2 rounded text-[11px] font-medium transition-colors"
                style={{
                  background: active ? "rgba(220, 38, 38, 0.16)" : "var(--bg-primary)",
                  border: `1px solid ${active ? "var(--red)" : "var(--border)"}`,
                  color: active ? "var(--red)" : "var(--text-secondary)",
                }}
              >
                {z} {active ? "(!)" : ""}
              </button>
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
              `Display verified (${infoText})`,
              flaggedZones.length > 0
                ? `Flagged zones noted: ${flaggedZones.join(", ")}`
                : "No dead pixels, OLED burn-in, or uniformity defects observed"
            )
          }
        >
          <Check size={14} /> Mark Display Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() =>
            onComplete(
              "warning",
              `Minor display blemish (${infoText})`,
              flaggedZones.length > 0
                ? `Bleed / mura marked in: ${flaggedZones.join(", ")}`
                : "Slight backlight bleed, IPS glow, or temporary retention noted"
            )
          }
        >
          Minor Bleed / Warning
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              `Display defect detected (${infoText})`,
              flaggedZones.length > 0
                ? `Severe defect in zones: ${flaggedZones.join(", ")}`
                : "Dead/stuck pixels, OLED burn-in, or severe panel defect"
            )
          }
        >
          <X size={14} /> Mark Display Failed
        </button>
      </div>
    </div>
  );
}
