import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  GitCompare,
  Laptop,
  RefreshCw,
  SearchCheck,
  Store,
} from "lucide-react";
import { collectSystemIdentity, getSystemOverview } from "../services/backend";
import type { SystemIdentity, SystemOverview } from "../types/hardware";
import Dashboard from "./Dashboard";

export type MainMenuId = "home" | "check" | "buyer" | "compare" | "shop";
export type CheckSubTabId =
  | "lab"
  | "benchmarks"
  | "diagnostics"
  | "utilities"
  | "network"
  | "ai";

interface HomeHubProps {
  refreshIntervalMs: number;
  onNavigate: (tab: MainMenuId, checkSub?: CheckSubTabId) => void;
}

export default function HomeHub({ refreshIntervalMs, onNavigate }: HomeHubProps) {
  const [view, setView] = useState<"start" | "telemetry">("start");
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSpecs = async () => {
    setLoading(true);
    try {
      const [ov, id] = await Promise.all([
        getSystemOverview().catch(() => null),
        collectSystemIdentity().catch(() => null),
      ]);
      if (ov) setOverview(ov);
      if (id) setIdentity(id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSpecs();
  }, []);

  const totalRamGb = useMemo(() => {
    if (overview?.memory.total_bytes) {
      return Math.round(overview.memory.total_bytes / 1024 ** 3);
    }
    return identity?.total_memory_gb ? Math.round(identity.total_memory_gb) : null;
  }, [overview, identity]);

  const totalStorageGb = useMemo(() => {
    if (!overview) return null;
    const bytes = overview.disks
      .filter((d) => !d.is_removable)
      .reduce((acc, d) => acc + d.total_bytes, 0);
    return Math.round(bytes / 1000 ** 3);
  }, [overview]);

  const gpuText = useMemo(() => {
    const gpus = overview?.gpus?.length ? overview.gpus : identity?.gpus ?? [];
    if (gpus.length === 0) return "Detecting GPU...";
    return gpus.map((g) => g.name).join(" + ");
  }, [overview, identity]);

  const cpuText = overview?.cpu.brand || identity?.cpu_brand || "Detecting processor...";
  const modelText =
    identity && (identity.manufacturer || identity.model)
      ? `${identity.manufacturer} ${identity.model}`.trim()
      : overview?.host_name || "This machine";

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            What do you want to do?
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
            Five simple menus. Every diagnostic test, guided check, benchmark, and buyer tool is one click away.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="theme-seg">
            <button
              type="button"
              className={view === "start" ? "on" : ""}
              onClick={() => setView("start")}
            >
              Start here
            </button>
            <button
              type="button"
              className={view === "telemetry" ? "on" : ""}
              onClick={() => setView("telemetry")}
            >
              Live telemetry
            </button>
          </div>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={loadSpecs}
            disabled={loading}
            title="Refresh detected hardware specs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {view === "telemetry" ? (
        <Dashboard
          refreshIntervalMs={refreshIntervalMs}
          onOpenLaptopLab={() => onNavigate("check", "lab")}
        />
      ) : (
        <>
          <div className="card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Laptop size={18} color="var(--accent)" />
                <div>
                  <h2 className="font-bold text-base">Detected laptop — {modelText}</h2>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    {overview ? `${overview.os_name} ${overview.os_version}` : "Live hardware inventory"}
                  </p>
                </div>
              </div>
              <span
                className="text-xs font-semibold px-3 py-1 rounded-full"
                style={{
                  background: "var(--chip-bg, var(--bg-hover))",
                  border: "1px solid var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Activity size={12} className="inline mr-1.5" color="var(--accent)" />
                Live hardware detected
              </span>
            </div>

            <div
              className="rounded-xl p-3.5 font-mono-num text-xs leading-relaxed"
              style={{
                background: "var(--bg-secondary)",
                border: "1px dashed var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <div>
                {cpuText}
                {totalRamGb != null ? ` · ${totalRamGb} GB RAM` : ""}
                {totalStorageGb != null && totalStorageGb > 0 ? ` · ${totalStorageGb} GB storage` : ""}
              </div>
              <div style={{ color: "var(--text-secondary)" }}>
                {gpuText}
                {identity?.serial_number ? ` · SN: ${identity.serial_number}` : ""}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div
                className="rounded-xl p-4"
                style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
              >
                <div className="text-2xl font-extrabold font-mono-num">71</div>
                <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Hardware tests
                </div>
              </div>
              <div
                className="rounded-xl p-4"
                style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
              >
                <div className="text-2xl font-extrabold font-mono-num">12</div>
                <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Guided physical checks
                </div>
              </div>
              <div
                className="rounded-xl p-4"
                style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
              >
                <div className="text-2xl font-extrabold font-mono-num">5</div>
                <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Simple menus
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onNavigate("check", "lab")}
              className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
            >
              <CheckCircle2 size={24} color="var(--accent)" />
              <div className="font-bold text-base">Check this laptop</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Run all 71 automated hardware tests, follow the 12 guided checks, stress-test CPU/GPU/RAM, inspect logs, or diagnose network issues.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("buyer")}
              className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
            >
              <SearchCheck size={24} color="var(--accent)" />
              <div className="font-bold text-base">Buying a used laptop?</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Compare the seller&apos;s listing against real hardware, run counterfeit SSD / ownership audits, and open live market listings in your country.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("compare")}
              className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
            >
              <GitCompare size={24} color="var(--accent)" />
              <div className="font-bold text-base">Compare models</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Review 12 curated laptop baselines, expected CPU/battery/thermal ranges, upgradeability, and known buyer traps.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("shop")}
              className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
            >
              <Store size={24} color="var(--accent)" />
              <div className="font-bold text-base">Shop &amp; settings</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Live OEM warranty lookup (Dell live, HP code complete, Lenovo link-only), Shop Mode counter inspection, theme switcher, and API keys.
              </p>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
