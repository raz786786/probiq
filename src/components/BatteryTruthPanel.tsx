import { useEffect, useState } from "react";
import { AlertTriangle, BatteryCharging, RefreshCw } from "lucide-react";
import { getBatteryHealth } from "../services/backend";
import type { BatteryHealth } from "../types/hardware";
import { computeBatteryTruthHealth } from "../utils/diagnosticsLogic";

interface SampleLogEntry {
  sec: number;
  chargePct: number | null;
  voltageV: number | null;
  rateW: number | null;
}

const SWELLING_SIGNS = [
  "Base rocks unevenly on a completely flat table (rock test)",
  "Trackpad feels raised, stiff, or hard to physically click",
  "Bottom chassis cover is visibly bowed or bulging",
  "Seams along palmrest or chassis edges are widening",
  "Keyboard keys or deck appear lifted upward",
] as const;

export default function BatteryTruthPanel({
  onSwellingChange,
}: {
  onSwellingChange?: (swelling: boolean) => void;
}) {
  const [battery, setBattery] = useState<BatteryHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [logging, setLogging] = useState(false);
  const [log, setLog] = useState<SampleLogEntry[]>([]);
  const [swellChecked, setSwellChecked] = useState<Record<string, boolean>>({});
  const [swellPhoto, setSwellPhoto] = useState<string | null>(null);

  const loadBattery = async () => {
    setLoading(true);
    try {
      const b = await getBatteryHealth();
      setBattery(b);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBattery();
  }, []);

  const anySwelling = Object.values(swellChecked).some(Boolean);

  useEffect(() => {
    onSwellingChange?.(anySwelling);
  }, [anySwelling, onSwellingChange]);

  const start30sLog = async () => {
    setLogging(true);
    setLog([]);
    for (let s = 1; s <= 10; s++) {
      const snap = await getBatteryHealth().catch(() => null);
      if (snap) {
        setBattery(snap);
        setLog((prev) => [
          ...prev,
          {
            sec: s * 3,
            chargePct: snap.charge_percent,
            voltageV: snap.voltage_v,
            rateW: snap.energy_rate_w,
          },
        ]);
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
    setLogging(false);
  };

  const designMwh = battery?.design_capacity_wh != null ? Math.round(battery.design_capacity_wh * 1000) : null;
  const fullMwh = battery?.full_charge_capacity_wh != null ? Math.round(battery.full_charge_capacity_wh * 1000) : null;
  const computedHealth =
    fullMwh != null && designMwh != null
      ? computeBatteryTruthHealth(fullMwh, designMwh)
      : battery?.health_percent ?? null;

  const osSource = navigator.platform.toLowerCase().includes("win")
    ? "Windows powercfg / WMI BatteryFullChargedCapacity"
    : navigator.platform.toLowerCase().includes("mac")
      ? "macOS system_profiler SPPowerDataType"
      : "Linux /sys/class/power_supply / UPower";

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <BatteryCharging size={20} color="var(--accent)" />
            Battery Truth Panel
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Health % = Full ÷ Design from firmware-reported capacity ({osSource}). Thresholds: ≥80% healthy, 70–75% acceptable used, &lt;50% replace soon.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={loadBattery} disabled={loading}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <button type="button" className="btn-primary text-xs" onClick={start30sLog} disabled={logging}>
            {logging ? "Logging 30s (10 samples)..." : "Start 30-Second Live Log"}
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="card p-3.5">
          <div style={{ color: "var(--text-muted)" }}>Design Capacity</div>
          <div className="text-base font-bold font-mono-num mt-0.5">
            {designMwh != null ? `${designMwh.toLocaleString()} mWh` : "N/A"}
          </div>
          <div className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>{osSource}</div>
        </div>
        <div className="card p-3.5">
          <div style={{ color: "var(--text-muted)" }}>Full-Charge Capacity</div>
          <div className="text-base font-bold font-mono-num mt-0.5">
            {fullMwh != null ? `${fullMwh.toLocaleString()} mWh` : "N/A"}
          </div>
          <div className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>{osSource}</div>
        </div>
        <div className="card p-3.5">
          <div style={{ color: "var(--text-muted)" }}>Health % (Full ÷ Design)</div>
          <div className="text-base font-bold font-mono-num mt-0.5" style={{ color: (computedHealth ?? 100) < 50 ? "var(--red)" : (computedHealth ?? 100) < 75 ? "var(--yellow)" : "var(--accent)" }}>
            {computedHealth != null ? `${computedHealth}%` : "N/A"}
          </div>
          <div className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>Firmware estimate</div>
        </div>
        <div className="card p-3.5">
          <div style={{ color: "var(--text-muted)" }}>Cycle Count</div>
          <div className="text-base font-bold font-mono-num mt-0.5">
            {battery?.cycle_count != null ? battery.cycle_count : "N/A"}
          </div>
          <div className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>{osSource}</div>
        </div>
        <div className="card p-3.5">
          <div style={{ color: "var(--text-muted)" }}>Voltage / Rate</div>
          <div className="text-base font-bold font-mono-num mt-0.5">
            {battery?.voltage_v != null ? `${battery.voltage_v.toFixed(2)}V` : "N/A"} ·{" "}
            {battery?.energy_rate_w != null ? `${battery.energy_rate_w.toFixed(1)}W` : "N/A"}
          </div>
          <div className="text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>
            Temp: {battery?.temperature_c != null ? `${Math.round(battery.temperature_c)} °C (±~2 °C, firmware-reported)` : "N/A"}
          </div>
        </div>
      </div>

      {/* Swelling Guided Check (Mandatory in Buyer Mode) */}
      <div
        className="card p-5 space-y-3 text-xs"
        style={{ borderColor: anySwelling ? "var(--red)" : "var(--border)" }}
      >
        <div className="font-bold text-sm">
          Physical Swelling Check (Cannot verify in software)
        </div>
        <p className="font-semibold" style={{ color: "var(--yellow)" }}>
          Battery health % does not rule out swelling — a battery may report acceptable health while its pouch cells expand.
        </p>

        {anySwelling && (
          <div
            className="p-3.5 rounded-lg flex items-center gap-2.5 font-bold"
            style={{ background: "rgba(244, 63, 94, 0.14)", border: "1px solid var(--red)", color: "var(--red)" }}
          >
            <AlertTriangle size={18} />
            <span>Stop use, do not charge, do not puncture — take it to a repair shop.</span>
          </div>
        )}

        <div className="space-y-1.5">
          {SWELLING_SIGNS.map((sign) => (
            <label key={sign} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(swellChecked[sign])}
                onChange={(e) => setSwellChecked((p) => ({ ...p, [sign]: e.target.checked }))}
              />
              <span>{sign}</span>
            </label>
          ))}
        </div>

        <label className="btn-secondary inline-flex py-1.5 px-3 text-xs cursor-pointer">
          Attach Chassis Seam Photo (Local Only)
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = new FileReader();
              r.onload = () => typeof r.result === "string" && setSwellPhoto(r.result);
              r.readAsDataURL(f);
            }}
          />
        </label>
        {swellPhoto && <img src={swellPhoto} alt="Battery chassis seam check" className="max-h-32 rounded border" />}
      </div>

      {/* 30-second log table */}
      {log.length > 0 && (
        <div className="card p-4 space-y-2 text-xs font-mono-num">
          <div className="font-bold text-sm">30-Second Battery Telemetry Log</div>
          {log.map((row) => (
            <div key={row.sec} className="flex justify-between border-b py-1" style={{ borderColor: "var(--border)" }}>
              <span>t+{row.sec}s</span>
              <span>Charge: {row.chargePct ?? "N/A"}%</span>
              <span>Voltage: {row.voltageV?.toFixed(2) ?? "N/A"} V</span>
              <span>Rate: {row.rateW?.toFixed(1) ?? "N/A"} W</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
