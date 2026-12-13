import { useEffect, useState } from "react";
import {
  Activity,
  BatteryCharging,
  Cpu,
  HardDrive,
  Laptop,
  MemoryStick,
  Network,
  RefreshCw,
  Thermometer,
  Monitor,
  ArrowRight,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatBytes,
  formatUptime,
  getLiveTelemetry,
  getSystemOverview,
} from "../services/backend";
import type { LiveTelemetry, SystemOverview } from "../types/hardware";

interface TelemetryPoint {
  time: string;
  cpu: number;
  ram: number;
}

interface DashboardProps {
  refreshIntervalMs: number;
  onOpenLaptopLab: () => void;
}

export default function Dashboard({
  refreshIntervalMs,
  onOpenLaptopLab,
}: DashboardProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetry | null>(null);
  const [history, setHistory] = useState<TelemetryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSystemOverview();
      setOverview(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const snap = await getLiveTelemetry();
        if (!active) return;
        setTelemetry(snap);
        const label = new Date(snap.timestamp_ms).toLocaleTimeString([], {
          hour12: false,
          minute: "2-digit",
          second: "2-digit",
        });
        setHistory((prev) => [
          ...prev.slice(-24),
          {
            time: label,
            cpu: Number(snap.cpu_usage_percent.toFixed(1)),
            ram: Number(snap.memory_usage_percent.toFixed(1)),
          },
        ]);
      } catch {
        // Ignore transient poll failure
      }
    };

    poll();
    const id = setInterval(poll, refreshIntervalMs);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [refreshIntervalMs]);

  if (loading && !overview) {
    return (
      <div className="p-8 flex flex-col items-center justify-center h-full gap-3">
        <RefreshCw className="animate-spin" size={28} color="var(--accent)" />
        <p style={{ color: "var(--text-secondary)" }}>
          Scanning hardware across OS subsystems...
        </p>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="p-8">
        <div className="card p-6">
          <h2 className="text-lg font-bold mb-2">Hardware Scan Error</h2>
          <p className="text-sm mb-4" style={{ color: "var(--red)" }}>
            {error ?? "Unable to load hardware overview"}
          </p>
          <button className="btn-primary" onClick={loadOverview}>
            <RefreshCw size={15} /> Retry Scan
          </button>
        </div>
      </div>
    );
  }

  const cpuPct = telemetry?.cpu_usage_percent ?? overview.cpu.global_usage_percent;
  const ramPct = telemetry?.memory_usage_percent ?? overview.memory.usage_percent;
  const perCore = telemetry?.per_core_usage ?? overview.cpu.per_core_usage;
  const primaryDisk = overview.disks[0];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header + Quick Laptop Lab Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System Overview</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {overview.os_name} {overview.os_version} · Kernel {overview.kernel_version} · Host{" "}
            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
              {overview.host_name}
            </span>{" "}
            · Uptime {formatUptime(overview.uptime_seconds)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-secondary" onClick={loadOverview}>
            <RefreshCw size={14} /> Refresh Hardware
          </button>
          <button className="btn-primary" onClick={onOpenLaptopLab}>
            <Laptop size={15} /> Inspect This Laptop <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card card-interactive p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Processor
            </span>
            <Cpu size={18} color="var(--accent)" />
          </div>
          <div className="text-2xl font-bold font-mono-num">{cpuPct.toFixed(1)}%</div>
          <div className="text-xs mt-1 truncate" style={{ color: "var(--text-secondary)" }} title={overview.cpu.brand}>
            {overview.cpu.brand}
          </div>
          <div className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
            {overview.cpu.physical_cores}C / {overview.cpu.logical_cores}T ·{" "}
            {telemetry?.cpu_freq_mhz ?? overview.cpu.frequency_mhz} MHz · {overview.cpu.arch}
          </div>
        </div>

        <div className="card card-interactive p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Memory
            </span>
            <MemoryStick size={18} color="var(--purple)" />
          </div>
          <div className="text-2xl font-bold font-mono-num">{ramPct.toFixed(1)}%</div>
          <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            {formatBytes(telemetry?.memory_used_bytes ?? overview.memory.used_bytes)} /{" "}
            {formatBytes(overview.memory.total_bytes)}
          </div>
          <div className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
            Available: {formatBytes(overview.memory.available_bytes)} · Swap:{" "}
            {formatBytes(overview.memory.swap_total_bytes)}
          </div>
        </div>

        <div className="card card-interactive p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Power & Battery
            </span>
            <BatteryCharging size={18} color="var(--green)" />
          </div>
          {overview.battery.present ? (
            <>
              <div className="text-2xl font-bold font-mono-num">
                {telemetry?.battery_percent ?? overview.battery.charge_percent ?? 0}%
              </div>
              <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                Health {overview.battery.health_percent?.toFixed(1)}% · Wear{" "}
                {overview.battery.wear_percent?.toFixed(1)}%
              </div>
              <div className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
                {overview.battery.state}
                {overview.battery.cycle_count != null
                  ? ` · ${overview.battery.cycle_count} cycles`
                  : ""}
              </div>
            </>
          ) : (
            <>
              <div className="text-2xl font-bold">AC Power</div>
              <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                Desktop / AC-only system
              </div>
              <div className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
                No internal battery reported
              </div>
            </>
          )}
        </div>

        <div className="card card-interactive p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
              Storage & Thermal
            </span>
            <Thermometer size={18} color="var(--cyan)" />
          </div>
          <div className="text-2xl font-bold font-mono-num">
            {telemetry?.max_temp_c != null ? `${telemetry.max_temp_c.toFixed(1)}°C` : "No Sensor"}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            {primaryDisk
              ? `${primaryDisk.mount_point} ${primaryDisk.used_percent.toFixed(0)}% used (${formatBytes(primaryDisk.available_bytes)} free)`
              : "No disks detected"}
          </div>
          <div className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
            {overview.disks.length} volume(s) · {overview.sensors.length} sensor(s)
          </div>
        </div>
      </div>

      {/* Live Chart + Per-Core Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity size={17} color="var(--accent)" />
              <h2 className="font-semibold text-base">Live CPU & Memory Telemetry</h2>
            </div>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Polling every {(refreshIntervalMs / 1000).toFixed(1)}s
            </span>
          </div>
          <div style={{ width: "100%", height: 220 }}>
            <ResponsiveContainer>
              <AreaChart data={history}>
                <defs>
                  <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ramFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={11} unit="%" />
                <Tooltip
                  contentStyle={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU %"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fill="url(#cpuFill)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="ram"
                  name="RAM %"
                  stroke="#a855f7"
                  strokeWidth={2}
                  fill="url(#ramFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-base">Per-Core Load</h2>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              {perCore.length} logical threads
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
            {perCore.map((val, idx) => (
              <div
                key={idx}
                className="p-2 rounded-lg"
                style={{ background: "var(--bg-hover)" }}
              >
                <div className="flex justify-between text-xs mb-1">
                  <span style={{ color: "var(--text-secondary)" }}>Core {idx}</span>
                  <span className="font-semibold">{val.toFixed(0)}%</span>
                </div>
                <div
                  className="w-full h-1.5 rounded-full overflow-hidden"
                  style={{ background: "var(--border)" }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, val)}%`,
                      background:
                        val > 85
                          ? "var(--red)"
                          : val > 60
                          ? "var(--yellow)"
                          : "var(--accent)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hardware Details: Disks, GPUs, Network */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <HardDrive size={17} color="var(--accent)" />
            <h2 className="font-semibold text-base">Storage Volumes</h2>
          </div>
          <div className="space-y-3">
            {overview.disks.map((d, i) => (
              <div key={i} className="p-3 rounded-xl" style={{ background: "var(--bg-hover)" }}>
                <div className="flex items-center justify-between text-sm font-medium">
                  <span className="truncate">
                    {d.mount_point} {d.name ? `(${d.name})` : ""}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: "var(--bg-card)", color: "var(--text-secondary)" }}>
                    {d.kind} · {d.file_system}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full mt-2 overflow-hidden" style={{ background: "var(--border)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, d.used_percent)}%`,
                      background: d.used_percent > 90 ? "var(--red)" : "var(--accent)",
                    }}
                  />
                </div>
                <div className="flex justify-between text-xs mt-1.5" style={{ color: "var(--text-muted)" }}>
                  <span>{d.used_percent.toFixed(1)}% used</span>
                  <span>
                    {formatBytes(d.available_bytes)} free / {formatBytes(d.total_bytes)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Monitor size={17} color="var(--purple)" />
            <h2 className="font-semibold text-base">Graphics Adapters</h2>
          </div>
          <div className="space-y-3">
            {overview.gpus.map((gpu, i) => (
              <div key={i} className="p-3 rounded-xl" style={{ background: "var(--bg-hover)" }}>
                <div className="font-medium text-sm">{gpu.name}</div>
                <div className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  {gpu.vendor}
                </div>
                <div className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                  {gpu.details}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Network size={17} color="var(--green)" />
            <h2 className="font-semibold text-base">Network Interfaces</h2>
          </div>
          <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            {overview.networks.slice(0, 8).map((n, i) => (
              <div key={i} className="p-3 rounded-xl" style={{ background: "var(--bg-hover)" }}>
                <div className="flex justify-between items-center text-sm font-medium">
                  <span className="truncate">{n.name}</span>
                  <span className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
                    {n.mac_address}
                  </span>
                </div>
                <div className="flex justify-between text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                  <span>RX: {formatBytes(n.received_bytes)}</span>
                  <span>TX: {formatBytes(n.transmitted_bytes)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
