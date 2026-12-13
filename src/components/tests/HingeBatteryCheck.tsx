import { useEffect, useState } from "react";
import { AlertTriangle, Check, ShieldAlert, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface HingeBatteryCheckProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

const SWELLING_SIGNS = [
  { id: "trackpad", label: "Trackpad stays level and clicks cleanly at all 4 corners (not pushed upward)" },
  { id: "rock", label: "Bottom panel sits completely flat on a table without rocking/bulging" },
  { id: "seams", label: "Palm-rest / bottom-cover seams close evenly with zero prying gap" },
  { id: "kb_flex", label: "Keyboard center sits flat without upward bulge or springiness" },
  { id: "wiggle", label: "Charger DC/USB-C plug stays stable when gently wiggled (no charge cut-out)" },
];

export default function HingeBatteryCheck({ onComplete }: HingeBatteryCheckProps) {
  const [tick, setTick] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const allOk = SWELLING_SIGNS.every((s) => Boolean(checked[s.id]));

  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 100), 60);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-4">
      <div
        className="p-4 rounded-xl space-y-2.5"
        style={{
          background: "rgba(220, 38, 38, 0.08)",
          border: "1px solid rgba(220, 38, 38, 0.35)",
        }}
      >
        <div className="flex items-center gap-2 text-sm font-bold" style={{ color: "var(--red)" }}>
          <ShieldAlert size={16} /> Swollen Battery, Charger Wiggle &amp; Physical Safety STOP Screening
        </div>
        <p className="text-xs" style={{ color: "var(--text-primary)" }}>
          If swollen, hissing, bulging, or smelling sweet/chemical — <strong>STOP immediately, do NOT charge, and do NOT puncture</strong>. Never open the chassis without disconnecting AC, unplugging the internal battery connector, and holding Power for 10s to drain capacitors.
        </p>
        <div className="space-y-1.5 pt-1">
          {SWELLING_SIGNS.map((s) => (
            <label key={s.id} className="flex items-start gap-2 text-xs cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={Boolean(checked[s.id])}
                onChange={(e) => setChecked((p) => ({ ...p, [s.id]: e.target.checked }))}
                className="mt-0.5"
              />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
          Lid-Cable (eDP) Flicker Test — slowly tilt the screen 20–30° back and forth while watching the moving bar:
        </div>
        <div
          className="h-20 rounded-xl relative overflow-hidden flex items-center justify-center"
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
            Watch for flicker, horizontal lines, or backlight dropouts during lid tilt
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
              "Physical hinge, lid cable, plug wiggle & zero-swell check passed",
              allOk
                ? "All 5 chassis/trackpad/plug safety checks confirmed"
                : "Manual confirmation recorded (tick checklist above for detailed log)"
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
              "Minor hinge wobble, missing screw, or loose charger plug noted",
              "No display flicker or battery swell observed"
            )
          }
        >
          <AlertTriangle size={14} /> Minor Play / Loose Plug (Warn)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "STOP: Lid flicker, broken hinge, or suspected swollen battery",
              "Critical physical safety or eDP flex fault — stop charging if battery swollen"
            )
          }
        >
          <X size={14} /> Swollen Battery / Broken Hinge (Fail)
        </button>
      </div>
    </div>
  );
}
