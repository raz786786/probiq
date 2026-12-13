import { useEffect, useMemo, useState } from "react";
import { Activity, Gauge, Play, Radar, Square, Wifi } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { pingHost, runSpeedTest, scanPorts } from "../services/backend";
import type { PortScanEntry, SpeedTestResult } from "../types/hardware";

interface NetworkSuiteProps {
  onToast: (msg: string) => void;
}

const DEFAULT_PORTS = [21, 22, 53, 80, 443, 445, 3306, 3389, 5432, 8080];

export default function NetworkSuite({ onToast }: NetworkSuiteProps) {
  const [pingTarget, setPingTarget] = useState("1.1.1.1");
  const [pinging, setPinging] = useState(false);
  const [pingHistory, setPingHistory] = useState<{ time: string; ms: number }[]>([]);

  const [scanTarget, setScanTarget] = useState("127.0.0.1");
  const [scanning, setScanning] = useState(false);
  const [portResults, setPortResults] = useState<PortScanEntry[]>([]);

  const [speedRunning, setSpeedRunning] = useState(false);
  const [speedResult, setSpeedResult] = useState<SpeedTestResult | null>(null);

  useEffect(() => {
    if (!pinging) return;
    let active = true;

    const doPing = async () => {
      try {
        const res = await pingHost(pingTarget, 443);
        if (!active) return;
        const label = new Date(res.timestamp_ms).toLocaleTimeString([], {
          hour12: false,
          minute: "2-digit",
          second: "2-digit",
        });
        setPingHistory((prev) => [
          ...prev.slice(-24),
          { time: label, ms: res.reachable && res.latency_ms != null ? res.latency_ms : 0 },
        ]);
      } catch {
        // Ignore
      }
    };

    doPing();
    const id = setInterval(doPing, 1400);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [pinging, pingTarget]);

  const pingStats = useMemo(() => {
    const valid = pingHistory.map((p) => p.ms).filter((v) => v > 0);
    if (valid.length === 0) return { avg: 0, min: 0, max: 0 };
    const sum = valid.reduce((a, b) => a + b, 0);
    return {
      avg: Math.round((sum / valid.length) * 10) / 10,
      min: Math.min(...valid),
      max: Math.max(...valid),
    };
  }, [pingHistory]);

  const handleSpeedTest = async () => {
    setSpeedRunning(true);
    try {
      const res = await runSpeedTest();
      setSpeedResult(res);
      onToast(`Download speed: ${res.download_mbps} Mbps`);
    } catch (e) {
      onToast(`Speed test failed: ${String(e)}`);
    } finally {
      setSpeedRunning(false);
    }
  };

  const handlePortScan = async () => {
    setScanning(true);
    try {
      const entries = await scanPorts(scanTarget, DEFAULT_PORTS);
      setPortResults(entries);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Network Suite</h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Cross-platform Rust TCP latency monitor, Cloudflare speed test, and concurrent port scanner
        </p>
      </div>

      {/* Live Ping + Speed Test */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-5 lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-base">
              <Activity size={17} color="var(--accent)" /> Live Latency Monitor
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={pingTarget}
                onChange={(e) => setPingTarget(e.target.value)}
                className="px-3 py-1.5 rounded-lg text-xs outline-none w-36"
                style={{
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border)",
                  color: "var(--text-primary)",
                }}
              />
              {!pinging ? (
                <button className="btn-primary" onClick={() => setPinging(true)}>
                  <Play size={13} /> Start Ping
                </button>
              ) : (
                <button className="btn-secondary" onClick={() => setPinging(false)}>
                  <Square size={13} /> Stop
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-4 text-xs" style={{ color: "var(--text-secondary)" }}>
            <span>
              Min: <strong>{pingStats.min} ms</strong>
            </span>
            <span>
              Avg: <strong style={{ color: "var(--accent)" }}>{pingStats.avg} ms</strong>
            </span>
            <span>
              Max: <strong>{pingStats.max} ms</strong>
            </span>
          </div>

          <div style={{ width: "100%", height: 210 }}>
            <ResponsiveContainer>
              <LineChart data={pingHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={11} />
                <YAxis stroke="var(--text-muted)" fontSize={11} unit=" ms" />
                <Tooltip
                  contentStyle={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="ms"
                  name="Latency"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-semibold text-base">
              <Gauge size={17} color="var(--green)" /> Download Speed Test
            </div>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Measures real HTTP throughput via 5 MB edge download.
            </p>
          </div>

          {speedResult ? (
            <div className="p-4 rounded-xl space-y-1.5" style={{ background: "var(--bg-hover)" }}>
              <div className="text-3xl font-extrabold" style={{ color: "var(--green)" }}>
                {speedResult.download_mbps} Mbps
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Latency: {speedResult.latency_ms ?? "—"} ms · {speedResult.duration_ms} ms
              </div>
              <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {speedResult.server}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl text-xs" style={{ background: "var(--bg-hover)", color: "var(--text-muted)" }}>
              Click below to measure download bandwidth.
            </div>
          )}

          <button className="btn-primary w-full" disabled={speedRunning} onClick={handleSpeedTest}>
            <Wifi size={14} /> {speedRunning ? "Testing Speed..." : "Run Speed Test"}
          </button>
        </div>
      </div>

      {/* Port Scanner */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-base">
            <Radar size={17} color="var(--cyan)" /> Concurrent Port Scanner
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={scanTarget}
              onChange={(e) => setScanTarget(e.target.value)}
              className="px-3 py-1.5 rounded-lg text-xs outline-none w-44"
              style={{
                background: "var(--bg-primary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
            <button className="btn-primary" disabled={scanning} onClick={handlePortScan}>
              <Radar size={14} /> {scanning ? "Scanning..." : "Scan Common Ports"}
            </button>
          </div>
        </div>

        {portResults.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {portResults.map((p) => (
              <div
                key={p.port}
                className="p-3 rounded-xl flex items-center justify-between text-xs"
                style={{
                  background: "var(--bg-hover)",
                  border: `1px solid ${p.open ? "rgba(34,197,94,0.45)" : "var(--border)"}`,
                }}
              >
                <div>
                  <div className="font-bold">Port {p.port}</div>
                  <div style={{ color: "var(--text-muted)" }}>{p.service}</div>
                </div>
                <span
                  className="font-bold uppercase"
                  style={{ color: p.open ? "var(--green)" : "var(--text-muted)" }}
                >
                  {p.open ? "Open" : "Closed"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
