import { useEffect, useState } from "react";
import { AlertTriangle, Check, ShieldAlert, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface HingeBatteryCheckProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function HingeBatteryCheck({ onComplete }: HingeBatteryCheckProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 100), 60);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-4">
      <div
        className="p-4 rounded-xl space-y-2"
        style={{
          background: "rgba(220, 38, 38, 0.08)",
          border: "1px solid rgba(220, 38, 38, 0.35)",
        }}
      >
        <div className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--red)" }}>
          <ShieldAlert size={16} /> Swollen Battery, Liquid &amp; Physical Safety Screening
        </div>
        <p className="text-xs" style={{ color: "var(--text-primary)" }}>
          Before running stress tests, check the laptop physically on a flat desk:
        </p>
        <ul className="text-xs list-disc pl-5 space-y-1" style={{ color: "var(--text-secondary)" }}>
          <li><strong>Battery swelling:</strong> Does the trackpad sit lifted, or does the chassis rock on a flat table? If swollen, hissing, or smelling sweet/chemical — <strong>STOP immediately</strong>.</li>
          <li><strong>Hinge torque (90° test):</strong> Open the lid to 90°, tap lightly with one finger — check for bezel separation, cracking, or loose wobble.</li>
          <li><strong>Bottom screws:</strong> Missing or stripped Torx/Phillips screws often indicate amateur repair attempts.</li>
        </ul>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
          Lid-Cable (eDP) Flicker Test — slowly open &amp; tilt the screen 20–30° back and forth while watching the moving bar below:
        </div>
        <div
          className="h-24 rounded-xl relative overflow-hidden flex items-center justify-center"
          style={{
            background: "linear-gradient(90deg, #111827, #1e293b, #111827)",
            border: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: `${tick}%`,
              top: 0,
              bottom: 0,
              width: "14%",
              background: "linear-gradient(90deg, transparent, #22c55e, #3b82f6, transparent)",
              opacity: 0.9,
            }}
          />
          <span className="relative z-10 text-xs font-mono-num px-3 py-1 rounded bg-black/60 text-white">
            Watch for flicker, horizontal lines, or backlight dropouts when tilting the lid
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              "Physical hinge, lid cable & flat-chassis check passed",
              "No lid-tilt flicker, zero hinge separation, flat bottom & normal trackpad height"
            )
          }
        >
          <Check size={14} /> Mark Hinge &amp; Body Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() =>
            onComplete(
              "warning",
              "Minor hinge wobble or missing bottom screw noted",
              "No display flicker, slight cosmetic chassis/hinge wear"
            )
          }
        >
          <AlertTriangle size={14} /> Minor Hinge Play (Warn)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "STOP: Lid flicker, broken hinge, or suspected swollen battery",
              "Physical structural or safety defect spotted during manual inspection"
            )
          }
        >
          <X size={14} /> Flicker / Swollen Battery STOP (Fail)
        </button>
      </div>
    </div>
  );
}
