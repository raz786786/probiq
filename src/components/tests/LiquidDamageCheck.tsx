import { useState } from "react";
import { AlertTriangle, Check, Droplets, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface LiquidDamageCheckProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

const LIQUID_FLAGS = [
  { id: "sticky", label: "Sticky / crunching keys when typing gently across Shift, Space, Enter" },
  { id: "corrosion", label: "White/green mineral crust or rust inside USB, HDMI, vent grilles, or headphone jack" },
  { id: "watermark", label: "Cloudy/uneven light patches behind the LCD glass or faint sweet/chemical odor" },
  { id: "ldi", label: "Tripped pink/red Liquid Damage Indicator (LDI) sticker under keyboard, SIM tray, or vents" },
];

export default function LiquidDamageCheck({ onComplete }: LiquidDamageCheckProps) {
  const [flagged, setFlagged] = useState<string[]>([]);

  const toggle = (id: string) => {
    setFlagged((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl text-xs space-y-1.5"
        style={{ background: "rgba(217, 119, 6, 0.09)", border: "1px solid rgba(217, 119, 6, 0.35)" }}
      >
        <div className="font-bold flex items-center gap-2" style={{ color: "var(--yellow)" }}>
          <Droplets size={15} /> Liquid-Damage &amp; Delayed Corrosion Screening
        </div>
        <p style={{ color: "var(--text-primary)" }}>
          <strong>Important buyer warning:</strong> A laptop can boot and pass tests today after a spill, then fail weeks or months later as hidden motherboard corrosion spreads. Use a flashlight to check ports, vent mesh, and key gaps — remember to disconnect battery and drain capacitors before ever opening a chassis.
        </p>
      </div>

      <div className="p-3 rounded-xl space-y-2 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="font-semibold">Tap any warning sign you observe under a flashlight:</div>
        {LIQUID_FLAGS.map((item) => (
          <label key={item.id} className="flex items-start gap-2 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
            <input
              type="checkbox"
              checked={flagged.includes(item.id)}
              onChange={() => toggle(item.id)}
              className="mt-0.5"
            />
            <span>{item.label}</span>
          </label>
        ))}
        <div className="text-[11px] pt-1" style={{ color: "var(--text-muted)" }}>
          Common LDI spots: Dell/HP under bottom service cover &amp; near DIMM/fan; ThinkPad inside keyboard spill-drain tray; MacBook logic-board perimeter &amp; headphone/MagSafe edges.
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              "No physical liquid damage, port corrosion, or sticky keys observed",
              "Flashlight inspection across keys, USB/HDMI ports & exhaust grilles clear"
            )
          }
        >
          <Check size={14} /> Clean / Dry Chassis (Pass)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--yellow)" }}
          onClick={() =>
            onComplete(
              "warning",
              `Possible sticky key or residue (${flagged.length} sign(s)) — negotiate price deduction`,
              flagged.join(", ") || "Minor residue observed — deduct for delayed corrosion risk"
            )
          }
        >
          <AlertTriangle size={14} /> Sticky Residue / Risk (Warn)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "Corrosion / tripped liquid indicator — high delayed motherboard failure risk",
              flagged.join(", ") || "Visible corrosion or liquid damage signs"
            )
          }
        >
          <X size={14} /> Visible Corrosion / Liquid Damage (Fail)
        </button>
      </div>
    </div>
  );
}
