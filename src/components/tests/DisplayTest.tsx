import { useEffect, useRef, useState } from "react";
import { Check, Clock, Maximize2, Minimize2, Sparkles, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface DisplayTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

const OLED_RECHECK_KEY = "probiq_oled_recheck_v1";

interface OledRecheckLog {
  timestamp: string;
  flaggedZones: string[];
}

function loadOledRecheck(): OledRecheckLog | null {
  try {
    const raw = localStorage.getItem(OLED_RECHECK_KEY);
    return raw ? (JSON.parse(raw) as OledRecheckLog) : null;
  } catch {
    return null;
  }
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
  const [sweepSecondsLeft, setSweepSecondsLeft] = useState(0);
  const [sweepHue, setSweepHue] = useState(0);
  const [motionPos, setMotionPos] = useState(0);
  const [measuredHz, setMeasuredHz] = useState<number | null>(null);
  const [recheckLog, setRecheckLog] = useState<OledRecheckLog | null>(() => loadOledRecheck());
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

  useEffect(() => {
    if (sweepSecondsLeft <= 0) return;
    const t = setInterval(() => {
      setSweepSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
      setSweepHue((h) => (h + 45) % 360);
    }, 500);
    return () => clearInterval(t);
  }, [sweepSecondsLeft > 0]);

  useEffect(() => {
    let raf = 0;
    let frameCount = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      frameCount++;
      setMotionPos((p) => (p + 2.2) % 100);
      if (now - startTs >= 1000 && measuredHz === null) {
        setMeasuredHz(Math.round((frameCount * 1000) / Math.max(1, now - startTs)));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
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
          background:
            sweepSecondsLeft > 0
              ? `linear-gradient(${sweepHue}deg, #ffffff, #000000, #ff0000, #00ff00, #0000ff)`
              : current.bg,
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
        <strong>Inspection Tip:</strong> Wipe dust off first (never press hard on an OLED panel).{" "}
        <strong>IPS glow</strong> shifts as you tilt your head; <strong>backlight bleed</strong> stays fixed.{" "}
        Tilt lid slowly — flicker changing with lid angle indicates an <strong>eDP flex cable</strong> fault. Software cannot measure PWM Hz (use phone slow-mo/1/2000s shutter for PWM flicker risk).
        <div className="mt-2 flex items-center gap-3">
          <span className="font-mono-num">
            Frame-Locked Motion Bar ({measuredHz ? `${measuredHz} Hz` : "measuring..."}):
          </span>
          <div className="flex-1 h-4 rounded relative overflow-hidden" style={{ background: "#0f172a" }}>
            <div style={{ position: "absolute", left: `${motionPos}%`, top: 0, bottom: 0, width: 14, background: "#38bdf8" }} />
          </div>
        </div>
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

        <div className="space-y-2 p-3 rounded-xl" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Sparkles size={13} color="var(--accent)" />
            OLED Burn-In vs Image Retention Protocol (5% Gray + 24-Hour Re-Check)
          </div>
          <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
            1) Inspect <strong>5% Dark Gray (#0d0d0d)</strong> above. If a ghost logo/taskbar appears, run the 60s color-bar sweep, wait, or log a 24-hour re-check. Retention fades; true OLED burn-in stays permanent.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary py-1 px-2.5 text-xs"
              onClick={() => {
                setPatternIdx(5);
                setSweepSecondsLeft((s) => (s > 0 ? 0 : 120));
              }}
            >
              <Sparkles size={12} />{" "}
              {sweepSecondsLeft > 0
                ? `Stop Sweep (${Math.ceil(sweepSecondsLeft / 2)}s)`
                : "Run 60s Pixel-Refresh Sweep"}
            </button>
            <button
              type="button"
              className="btn-secondary py-1 px-2.5 text-xs"
              onClick={() => {
                const entry: OledRecheckLog = {
                  timestamp: new Date().toISOString(),
                  flaggedZones,
                };
                setRecheckLog(entry);
                try {
                  localStorage.setItem(OLED_RECHECK_KEY, JSON.stringify(entry));
                } catch {
                  // Ignore
                }
              }}
            >
              <Clock size={12} /> Log 5% Gray Baseline for 24h Re-Check
            </button>
          </div>
          {recheckLog && (() => {
            const hrs = Math.max(
              0,
              Math.round(((Date.now() - new Date(recheckLog.timestamp).getTime()) / 3600000) * 10) / 10
            );
            return (
              <div className="text-[11px] font-mono-num" style={{ color: hrs >= 24 ? "var(--green)" : "var(--yellow)" }}>
                Baseline logged {new Date(recheckLog.timestamp).toLocaleString()} ({hrs}h elapsed —{" "}
                {hrs >= 24
                  ? "24h window reached! Re-open 5% Dark Gray (#0d0d0d): if ghost remains, FAIL as permanent OLED burn-in."
                  : "re-check after 24h to distinguish permanent burn-in from temporary retention."}
                {recheckLog.flaggedZones.length > 0 ? ` · Zones: ${recheckLog.flaggedZones.join(", ")}` : ""})
              </div>
            );
          })()}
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
