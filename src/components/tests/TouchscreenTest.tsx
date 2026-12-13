import { useMemo, useState } from "react";
import { Ban, Check, PenTool, RotateCcw, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface TouchscreenTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

const COLS = 8;
const ROWS = 5;
const TOTAL_CELLS = COLS * ROWS;

export default function TouchscreenTest({ onComplete }: TouchscreenTestProps) {
  const [hitCells, setHitCells] = useState<Set<number>>(new Set());
  const [pointerTypes, setPointerTypes] = useState<Set<string>>(new Set());
  const [activePointers, setActivePointers] = useState<Set<number>>(new Set());
  const [maxSimultaneous, setMaxSimultaneous] = useState(0);
  const [lastPressure, setLastPressure] = useState<number | null>(null);
  const [lastTilt, setLastTilt] = useState<{ x: number; y: number } | null>(null);
  const maxTouchPoints = typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0;

  const hitCount = hitCells.size;
  const pct = Math.round((hitCount / TOTAL_CELLS) * 100);
  const pointersSummary = useMemo(
    () => (pointerTypes.size > 0 ? Array.from(pointerTypes).join(", ") : "None yet"),
    [pointerTypes]
  );

  const recordPointer = (e: React.PointerEvent<HTMLDivElement>, cellIdx?: number) => {
    setPointerTypes((prev) => {
      if (prev.has(e.pointerType)) return prev;
      const next = new Set(prev);
      next.add(e.pointerType);
      return next;
    });
    if (e.pressure > 0) {
      setLastPressure(Math.round(e.pressure * 100) / 100);
    }
    if (e.tiltX || e.tiltY) {
      setLastTilt({ x: Math.round(e.tiltX), y: Math.round(e.tiltY) });
    }
    if (cellIdx !== undefined && e.buttons > 0) {
      setHitCells((prev) => {
        if (prev.has(cellIdx)) return prev;
        const next = new Set(prev);
        next.add(cellIdx);
        return next;
      });
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div>
          <div className="font-semibold flex items-center gap-2">
            <PenTool size={14} color="var(--accent)" />
            Touchscreen &amp; Active Stylus Digitizer Grid ({COLS}×{ROWS} = {TOTAL_CELLS} Zones)
          </div>
          <div style={{ color: "var(--text-secondary)" }}>
            Swipe a finger or active pen across every tile (top-to-bottom, corners &amp; edges). Non-touch laptops can click &quot;Not Equipped (Non-Touch)&quot;.
          </div>
        </div>
        <button
          className="btn-secondary"
          onClick={() => {
            setHitCells(new Set());
            setPointerTypes(new Set());
            setMaxSimultaneous(0);
            setLastPressure(null);
            setLastTilt(null);
          }}
        >
          <RotateCcw size={13} /> Clear Grid
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
          <div style={{ color: "var(--text-muted)" }}>OS Max Touch Points</div>
          <div className="font-bold mt-0.5">{maxTouchPoints > 0 ? `${maxTouchPoints}-Point Digitizer` : "0 (Non-Touch / Mouse Only)"}</div>
        </div>
        <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
          <div style={{ color: "var(--text-muted)" }}>Grid Coverage</div>
          <div className="font-bold mt-0.5 font-mono-num">{hitCount}/{TOTAL_CELLS} ({pct}%)</div>
        </div>
        <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
          <div style={{ color: "var(--text-muted)" }}>Inputs Observed</div>
          <div className="font-bold mt-0.5">{pointersSummary} (Peak {maxSimultaneous} simultaneous)</div>
        </div>
        <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
          <div style={{ color: "var(--text-muted)" }}>Stylus Pressure / Tilt</div>
          <div className="font-bold mt-0.5 font-mono-num">
            {lastPressure !== null ? `${Math.round(lastPressure * 100)}%` : "N/A"}
            {lastTilt ? ` · ${lastTilt.x}°/${lastTilt.y}°` : ""}
          </div>
        </div>
      </div>

      <div
        className="grid gap-1.5 select-none touch-none p-2 rounded-xl"
        style={{
          gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
          background: "var(--bg-primary)",
          border: "1px solid var(--border)",
        }}
        onPointerDown={(e) => {
          setActivePointers((prev) => {
            const next = new Set(prev);
            next.add(e.pointerId);
            setMaxSimultaneous((m) => Math.max(m, next.size));
            return next;
          });
          recordPointer(e);
        }}
        onPointerUp={(e) => {
          setActivePointers((prev) => {
            const next = new Set(prev);
            next.delete(e.pointerId);
            return next;
          });
        }}
        onPointerCancel={(e) => {
          setActivePointers((prev) => {
            const next = new Set(prev);
            next.delete(e.pointerId);
            return next;
          });
        }}
      >
        {Array.from({ length: TOTAL_CELLS }, (_, idx) => {
          const hit = hitCells.has(idx);
          return (
            <div
              key={idx}
              onPointerDown={(e) => {
                setHitCells((prev) => new Set(prev).add(idx));
                recordPointer(e, idx);
              }}
              onPointerMove={(e) => recordPointer(e, idx)}
              onPointerEnter={(e) => recordPointer(e, idx)}
              className="h-11 rounded-md flex items-center justify-center text-[10px] font-mono-num transition-colors cursor-crosshair"
              style={{
                background: hit ? "rgba(22, 163, 74, 0.25)" : "var(--bg-hover)",
                border: `1px solid ${hit ? "var(--green)" : "var(--border)"}`,
                color: hit ? "var(--green)" : "var(--text-muted)",
              }}
            >
              {hit ? "OK" : idx + 1}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Touch/Stylus verified (${hitCount}/${TOTAL_CELLS} zones · ${pointersSummary})`,
              `MaxTouchPoints=${maxTouchPoints}, Simultaneous=${maxSimultaneous}, Pressure=${lastPressure ?? "N/A"}`
            )
          }
        >
          <Check size={14} /> Pass (All Zones Responsive)
        </button>
        <button
          className="btn-secondary"
          onClick={() =>
            onComplete(
              "na",
              "Non-Touch Panel (No touchscreen digitizer installed)",
              `OS reported maxTouchPoints=${maxTouchPoints}`
            )
          }
        >
          <Ban size={14} /> Not Equipped (Non-Touch)
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              `Touch/Stylus dead zone detected (${hitCount}/${TOTAL_CELLS} hit)`,
              `Inputs=${pointersSummary}, MaxTouchPoints=${maxTouchPoints} — digitizer glass/ribbon fault`
            )
          }
        >
          <X size={14} /> Fail (Dead Strip / Ghost Touch)
        </button>
      </div>
    </div>
  );
}
