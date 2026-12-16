import { useEffect, useState } from "react";
import { AlertTriangle, Bell, History } from "lucide-react";
import { formatAppDate, formatTemp, type AppPreferences } from "../i18n/translations";
import { getLiveTelemetry } from "../services/backend";
import Dashboard from "./Dashboard";

interface MonitorHubProps {
  refreshIntervalMs: number;
  prefs: AppPreferences;
  onOpenDiagnose: () => void;
}

interface AlertThresholds {
  maxCpuTempC: number;
  minBatteryHealthPct: number;
  minSsdHealthPct: number;
}

interface AlertLogEntry {
  time: string;
  message: string;
}

interface LabHistoryEntry {
  timestamp: string;
  passed: number;
  warning: number;
  fail: number;
}

const ALERTS_KEY = "probiq_monitor_alerts_v1";

function loadThresholds(): AlertThresholds {
  try {
    const raw = localStorage.getItem(ALERTS_KEY);
    if (!raw) return { maxCpuTempC: 90, minBatteryHealthPct: 70, minSsdHealthPct: 75 };
    const parsed = JSON.parse(raw) as Partial<AlertThresholds>;
    return {
      maxCpuTempC: Number(parsed.maxCpuTempC) || 90,
      minBatteryHealthPct: Number(parsed.minBatteryHealthPct) || 70,
      minSsdHealthPct: Number(parsed.minSsdHealthPct) || 75,
    };
  } catch {
    return { maxCpuTempC: 90, minBatteryHealthPct: 70, minSsdHealthPct: 75 };
  }
}

function loadHistory(): LabHistoryEntry[] {
  try {
    const raw = localStorage.getItem("probiq_lab_history_v1");
    return raw ? (JSON.parse(raw) as LabHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export default function MonitorHub({
  refreshIntervalMs,
  prefs,
  onOpenDiagnose,
}: MonitorHubProps) {
  const [thresholds, setThresholds] = useState<AlertThresholds>(() => loadThresholds());
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [activeAlert, setActiveAlert] = useState<string | null>(null);
  const [history] = useState<LabHistoryEntry[]>(() => loadHistory());
  const [stats, setStats] = useState<{
    samples: number;
    cpuMin: number;
    cpuMax: number;
    cpuSum: number;
    ramMin: number;
    ramMax: number;
    ramSum: number;
    tempMin: number | null;
    tempMax: number | null;
    tempSum: number;
    tempSamples: number;
  }>({
    samples: 0,
    cpuMin: 100,
    cpuMax: 0,
    cpuSum: 0,
    ramMin: 100,
    ramMax: 0,
    ramSum: 0,
    tempMin: null,
    tempMax: null,
    tempSum: 0,
    tempSamples: 0,
  });

  useEffect(() => {
    try {
      localStorage.setItem(ALERTS_KEY, JSON.stringify(thresholds));
    } catch {
      // Ignore
    }
  }, [thresholds]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const snap = await getLiveTelemetry();
        if (!active) return;

        setStats((prev) => {
          const t = snap.max_temp_c;
          return {
            samples: prev.samples + 1,
            cpuMin: Math.min(prev.cpuMin, snap.cpu_usage_percent),
            cpuMax: Math.max(prev.cpuMax, snap.cpu_usage_percent),
            cpuSum: prev.cpuSum + snap.cpu_usage_percent,
            ramMin: Math.min(prev.ramMin, snap.memory_usage_percent),
            ramMax: Math.max(prev.ramMax, snap.memory_usage_percent),
            ramSum: prev.ramSum + snap.memory_usage_percent,
            tempMin: t != null ? (prev.tempMin == null ? t : Math.min(prev.tempMin, t)) : prev.tempMin,
            tempMax: t != null ? (prev.tempMax == null ? t : Math.max(prev.tempMax, t)) : prev.tempMax,
            tempSum: t != null ? prev.tempSum + t : prev.tempSum,
            tempSamples: t != null ? prev.tempSamples + 1 : prev.tempSamples,
          };
        });

        if (snap.max_temp_c != null && snap.max_temp_c >= thresholds.maxCpuTempC) {
          const msg = `Temperature limit reached: ${formatTemp(snap.max_temp_c, prefs.tempUnit)} >= ${formatTemp(thresholds.maxCpuTempC, prefs.tempUnit)}`;
          setActiveAlert(msg);
          setAlertLogs((prev) => [{ time: new Date().toISOString(), message: msg }, ...prev.slice(0, 14)]);
        }
      } catch {
        // Ignore transient poll errors
      }
    };
    poll();
    const timer = setInterval(poll, Math.max(1000, refreshIntervalMs));
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshIntervalMs, thresholds.maxCpuTempC, prefs.tempUnit]);

  const cpuAvg = stats.samples > 0 ? (stats.cpuSum / stats.samples).toFixed(1) : "—";
  const ramAvg = stats.samples > 0 ? (stats.ramSum / stats.samples).toFixed(1) : "—";
  const tempAvg = stats.tempSamples > 0 ? stats.tempSum / stats.tempSamples : null;

  return (
    <div className="space-y-5">
      {activeAlert && (
        <div className="px-6 pt-5 max-w-7xl mx-auto">
          <div
            className="card p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold"
            style={{
              background: "rgba(244, 63, 94, 0.14)",
              borderColor: "var(--red)",
              color: "var(--text-primary)",
            }}
          >
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} color="var(--red)" />
              <span>{activeAlert}</span>
            </div>
            <button
              type="button"
              className="btn-secondary py-1 px-2.5 text-[11px]"
              onClick={() => setActiveAlert(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Session Min / Max / Avg & Adjustable Alert Limits */}
      <div className="px-6 pt-5 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4 space-y-2">
          <div className="text-sm font-bold">Session Min / Max / Average ({stats.samples} samples)</div>
          <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
            <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
              <div style={{ color: "var(--text-muted)" }}>CPU Usage</div>
              <div className="font-bold mt-0.5">
                {stats.samples > 0 ? `${stats.cpuMin.toFixed(0)}% / ${stats.cpuMax.toFixed(0)}% / ${cpuAvg}%` : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
              <div style={{ color: "var(--text-muted)" }}>RAM Usage</div>
              <div className="font-bold mt-0.5">
                {stats.samples > 0 ? `${stats.ramMin.toFixed(0)}% / ${stats.ramMax.toFixed(0)}% / ${ramAvg}%` : "—"}
              </div>
            </div>
            <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
              <div style={{ color: "var(--text-muted)" }}>Temp (Min/Max/Avg)</div>
              <div className="font-bold mt-0.5">
                {stats.tempSamples > 0
                  ? `${formatTemp(stats.tempMin, prefs.tempUnit)} / ${formatTemp(stats.tempMax, prefs.tempUnit)} / ${formatTemp(tempAvg, prefs.tempUnit)}`
                  : "No sensor"}
              </div>
            </div>
          </div>
        </div>

        <div className="card p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Bell size={15} color="var(--accent)" />
            Alert Limits (silent popup &amp; log — no sound)
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div>
              <label className="block mb-1" style={{ color: "var(--text-muted)" }}>Max Temp (°C)</label>
              <input
                type="number"
                value={thresholds.maxCpuTempC}
                onChange={(e) => setThresholds((p) => ({ ...p, maxCpuTempC: Number(e.target.value) || 90 }))}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
            </div>
            <div>
              <label className="block mb-1" style={{ color: "var(--text-muted)" }}>Min Battery (%)</label>
              <input
                type="number"
                value={thresholds.minBatteryHealthPct}
                onChange={(e) => setThresholds((p) => ({ ...p, minBatteryHealthPct: Number(e.target.value) || 70 }))}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
            </div>
            <div>
              <label className="block mb-1" style={{ color: "var(--text-muted)" }}>Min SSD (%)</label>
              <input
                type="number"
                value={thresholds.minSsdHealthPct}
                onChange={(e) => setThresholds((p) => ({ ...p, minSsdHealthPct: Number(e.target.value) || 75 }))}
                className="w-full px-2.5 py-1.5 rounded-lg outline-none"
                style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live Sensor Charts */}
      <Dashboard refreshIntervalMs={refreshIntervalMs} onOpenLaptopLab={onOpenDiagnose} />

      {/* Local Scan History & Trend + Alert Log */}
      <div className="px-6 pb-6 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-2.5">
          <div className="flex items-center gap-2 font-bold text-sm">
            <History size={16} color="var(--accent)" />
            Scan History &amp; Trend ({history.length})
          </div>
          {history.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              No historical scans stored yet. Run a full diagnosis to record baseline trends over time.
            </p>
          ) : (
            <div className="space-y-1.5 text-xs font-mono-num">
              {history.slice(0, 8).map((entry, idx) => {
                const prev = history[idx + 1];
                const deltaFail = prev ? entry.fail - prev.fail : 0;
                return (
                  <div
                    key={entry.timestamp}
                    className="p-2.5 rounded-lg flex items-center justify-between gap-2"
                    style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                  >
                    <span>{formatAppDate(entry.timestamp, prefs.dateFormat)}</span>
                    <span>
                      {entry.passed}P · {entry.warning}W · {entry.fail}F
                      {prev && deltaFail !== 0
                        ? deltaFail < 0
                          ? ` (${deltaFail} fail — improved)`
                          : ` (+${deltaFail} fail — worse)`
                        : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card p-5 space-y-2.5">
          <div className="font-bold text-sm">Threshold Alert Log</div>
          {alertLogs.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              No sensor thresholds exceeded during this session.
            </p>
          ) : (
            <div className="space-y-1.5 text-xs font-mono-num">
              {alertLogs.map((a, i) => (
                <div key={i} className="p-2 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
                  {formatAppDate(a.time, prefs.dateFormat)} — {a.message}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
