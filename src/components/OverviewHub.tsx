import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BatteryCharging,
  Cpu,
  HardDrive,
  Laptop,
  Package,
  Play,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Wrench,
} from "lucide-react";
import type { ModuleId } from "../data/modules";
import { formatTemp, type AppPreferences } from "../i18n/translations";
import {
  collectSystemIdentity,
  getSystemOverview,
  runFullDiagnostics,
} from "../services/backend";
import type {
  DiagnosticsReport,
  SystemIdentity,
  SystemOverview,
  TestStatus,
} from "../types/hardware";

export type HubId =
  | "overview"
  | "hardware"
  | "apps_clean"
  | "drives_fix"
  | "security_net"
  | "buy_sell"
  | "tools"
  | "settings";

export interface HubNavTarget {
  tabId?: string;
  moduleId?: ModuleId;
  toolId?: string;
  query?: string;
}

interface OverviewHubProps {
  prefs: AppPreferences;
  onOpenHub: (hub: HubId, target?: HubNavTarget) => void;
}

interface SavedLabTest {
  id: string;
  status: TestStatus;
}

function loadLabSnapshot(): { tests: SavedLabTest[]; identity: SystemIdentity | null } {
  try {
    const raw = localStorage.getItem("probiq_last_hardware_lab_v1");
    if (!raw) return { tests: [], identity: null };
    const parsed = JSON.parse(raw) as { tests?: SavedLabTest[]; identity?: SystemIdentity | null };
    return {
      tests: Array.isArray(parsed.tests) ? parsed.tests : [],
      identity: parsed.identity ?? null,
    };
  } catch {
    return { tests: [], identity: null };
  }
}

const QUICK_PROBLEMS: { label: string; query: string }[] = [
  { label: "Uninstall bulky apps", hub: "apps_clean", tab: "uninstall" } as unknown as { label: string; query: string },
  { label: "Slow laptop", query: "slow" },
  { label: "Battery dies fast", query: "battery" },
  { label: "Getting hot", query: "overheating" },
  { label: "No sound", query: "sound" },
  { label: "Format a USB", query: "format" },
  { label: "Wi-Fi drops", query: "wifi" },
  { label: "Low disk space", query: "duplicate" },
];

export default function OverviewHub({ prefs, onOpenHub }: OverviewHubProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);

  const labSnapshot = useMemo(() => loadLabSnapshot(), []);

  const refreshAll = async () => {
    setLoading(true);
    try {
      const [ov, id, diag] = await Promise.all([
        getSystemOverview().catch(() => null),
        collectSystemIdentity().catch(() => null),
        runFullDiagnostics().catch(() => null),
      ]);
      if (ov) setOverview(ov);
      if (id) setIdentity(id);
      if (diag) setDiagReport(diag);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const doneTests = labSnapshot.tests.filter(
    (item) => item.status !== "pending" && item.status !== "running"
  );
  const failTests = labSnapshot.tests.filter((item) => item.status === "fail");
  const warnTests = labSnapshot.tests.filter((item) => item.status === "warning");
  const diagCritical = (diagReport?.issues ?? []).filter((i) => i.severity === "critical");
  const diagWarn = (diagReport?.issues ?? []).filter((i) => i.severity === "warning");

  const criticalCount = failTests.length + diagCritical.length;
  const warningCount = warnTests.length + diagWarn.length;
  const totalIssues = criticalCount + warningCount;

  const healthScore: number | null = useMemo(() => {
    if (doneTests.length > 0) {
      const penalty = failTests.length * 14 + warnTests.length * 5;
      return Math.max(0, Math.min(100, 100 - penalty));
    }
    if (diagReport) return diagReport.health_score;
    return null;
  }, [doneTests.length, failTests.length, warnTests.length, diagReport]);

  const primaryDisk = overview?.disks[0];
  const freeGb = primaryDisk ? Math.round(primaryDisk.available_bytes / 1024 ** 3) : null;
  const totalGb = primaryDisk ? Math.round(primaryDisk.total_bytes / 1024 ** 3) : null;

  const bat = overview?.battery;
  const maxTemp = useMemo(() => {
    const temps = (overview?.sensors ?? [])
      .map((s) => s.temperature_c)
      .filter((x): x is number => typeof x === "number" && x > 0);
    return temps.length > 0 ? Math.max(...temps) : null;
  }, [overview]);

  const activeId = identity ?? labSnapshot.identity;
  const totalRamGb = overview?.memory.total_bytes
    ? Math.round(overview.memory.total_bytes / 1024 ** 3)
    : activeId?.total_memory_gb
      ? Math.round(activeId.total_memory_gb)
      : null;

  const scoreColor =
    healthScore == null
      ? "var(--border-strong)"
      : criticalCount > 0
        ? "var(--red)"
        : warningCount > 0
          ? "var(--yellow)"
          : "var(--green)";

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    healthScore == null
      ? circumference
      : circumference * (1 - Math.max(0, Math.min(100, healthScore)) / 100);

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* Calm Hero Card — 1 Clear Smart Scan Action */}
      <section className="card p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-5 min-w-0 flex-1">
          <div className="relative w-[86px] h-[86px] shrink-0 flex items-center justify-center">
            <svg width="86" height="86" viewBox="0 0 86 86" className="-rotate-90" aria-hidden="true">
              <circle cx="43" cy="43" r={radius} fill="none" stroke="var(--chip-bg)" strokeWidth="7" />
              <circle
                cx="43"
                cy="43"
                r={radius}
                fill="none"
                stroke={scoreColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                style={{ transition: "stroke-dashoffset 450ms ease" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-extrabold font-mono-num leading-none">
                {healthScore != null ? healthScore : "—"}
              </span>
              <span className="text-[9.5px] font-bold uppercase mt-0.5" style={{ color: "var(--text-muted)" }}>
                {healthScore != null ? "/ 100" : "Ready"}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight leading-tight">
              {healthScore == null
                ? "Ready to check your laptop"
                : criticalCount > 0
                  ? `${criticalCount} important issue${criticalCount === 1 ? "" : "s"} found`
                  : warningCount > 0
                    ? `${totalIssues} thing${totalIssues === 1 ? "" : "s"} to review`
                    : "Your laptop is healthy"}
            </h1>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              One click tests hardware, battery, storage, speed, and safety.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
              <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                <Laptop size={12} className="shrink-0" aria-hidden="true" />
                <span className="truncate font-mono-num">
                  {overview?.cpu.brand || activeId?.cpu_brand || "Detecting CPU..."}
                </span>
              </span>
              {totalRamGb != null && <span className="font-mono-num whitespace-nowrap">{totalRamGb} GB RAM</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            className="btn-primary text-sm py-3 px-6"
            onClick={() => onOpenHub("hardware", { tabId: "auto", moduleId: "diagnose", toolId: "full_laptop_check" })}
          >
            <Play size={15} aria-hidden="true" /> Start Smart Scan
          </button>
          <button
            type="button"
            className="btn-secondary py-3 px-3"
            aria-label="Refresh system status"
            title="Refresh"
            onClick={refreshAll}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* 4 Live Status Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onOpenHub("hardware", { tabId: "auto" })}
          className="card card-interactive p-4 text-left space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
            <span>Health Score</span>
            <ShieldCheck size={15} color={scoreColor} aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono-num">
            {healthScore != null ? `${healthScore} / 100` : "Not scanned"}
          </div>
          <div className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
            {doneTests.length > 0 ? `${doneTests.length} checks completed` : "Click to run checks"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenHub("drives_fix", { tabId: "drives" })}
          className="card card-interactive p-4 text-left space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
            <span>Free Storage</span>
            <HardDrive size={15} color="#06b6d4" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono-num">
            {freeGb != null ? `${freeGb} GB` : "—"}
          </div>
          <div className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
            {totalGb != null ? `Free of ${totalGb} GB on main drive` : "View drives & partitions"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenHub("hardware", { tabId: "battery_heat" })}
          className="card card-interactive p-4 text-left space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
            <span>Battery &amp; Temp</span>
            <BatteryCharging size={15} color="#f59e0b" aria-hidden="true" />
          </div>
          <div className="text-2xl font-extrabold font-mono-num">
            {bat?.present && bat.charge_percent != null
              ? `${Math.round(bat.charge_percent)}%`
              : maxTemp != null
                ? formatTemp(maxTemp, prefs.tempUnit)
                : "AC Power"}
          </div>
          <div className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
            {maxTemp != null
              ? `Max temp ${formatTemp(maxTemp, prefs.tempUnit)}`
              : bat?.health_percent != null
                ? `Health ${Math.round(bat.health_percent)}%`
                : "Check cooling & battery"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenHub("drives_fix", { tabId: "issues" })}
          className="card card-interactive p-4 text-left space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
            <span>Issues Found</span>
            <AlertTriangle
              size={15}
              color={criticalCount > 0 ? "var(--red)" : warningCount > 0 ? "var(--yellow)" : "var(--green)"}
              aria-hidden="true"
            />
          </div>
          <div
            className="text-2xl font-extrabold font-mono-num"
            style={{ color: criticalCount > 0 ? "var(--red)" : warningCount > 0 ? "var(--yellow)" : "var(--green)" }}
          >
            {totalIssues}
          </div>
          <div className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
            {totalIssues === 0 ? "No active problems" : `${criticalCount} critical · ${warningCount} warnings`}
          </div>
        </button>
      </section>

      {/* 4 Big Quick-Start Cards */}
      <section className="space-y-3">
        <h2 className="text-base font-extrabold tracking-tight">What would you like to do?</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              hub: "hardware" as HubId,
              title: "Test Hardware",
              desc: "Run 71 auto checks, screen, speakers, mic, keyboard, battery health, heat, and speed tests.",
              color: "#3b82f6",
              soft: "rgba(59, 130, 246, 0.14)",
              Icon: Cpu,
            },
            {
              hub: "apps_clean" as HubId,
              title: "Bulk Uninstall & Clean",
              desc: "Remove multiple apps & Store apps cleanly (RBU-style), delete leftover folders, junk, and startup apps.",
              color: "#8b5cf6",
              soft: "rgba(139, 92, 246, 0.14)",
              Icon: Package,
            },
            {
              hub: "drives_fix" as HubId,
              title: "Drives & Repair",
              desc: "Format USBs, resize partitions, fix Windows crashes, back up drivers, and create recovery drives.",
              color: "#06b6d4",
              soft: "rgba(6, 182, 212, 0.14)",
              Icon: Wrench,
            },
            {
              hub: "buy_sell" as HubId,
              title: "Check Used Laptop & Reports",
              desc: "Follow the 11-step buyer guide, verify serials, check fair price & warranty, and export signed PDFs.",
              color: "#10b981",
              soft: "rgba(16, 185, 129, 0.14)",
              Icon: ShoppingBag,
            },
          ].map(({ hub, title, desc, color, soft, Icon }) => (
            <button
              key={hub}
              type="button"
              onClick={() => onOpenHub(hub)}
              className="card card-interactive p-5 text-left flex items-start gap-4 relative overflow-hidden"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[3px]"
                style={{ background: color }}
              />
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: soft }}
              >
                <Icon size={24} color={color} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-bold text-base flex items-center justify-between gap-2">
                  <span>{title}</span>
                  <ArrowRight size={16} color={color} className="shrink-0" aria-hidden="true" />
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {desc}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Common Problems Strip */}
      <section className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-sm">Quick shortcuts</h2>
          <button
            type="button"
            className="text-xs font-semibold cursor-pointer"
            style={{ color: "var(--accent)" }}
            onClick={() => onOpenHub("tools")}
          >
            Browse all 288 tools →
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_PROBLEMS.map((item) => {
            const special = item as unknown as { label: string; hub?: HubId; tab?: string; query?: string };
            return (
              <button
                key={item.label}
                type="button"
                className="pill-tab text-xs py-1.5 px-3"
                onClick={() =>
                  special.hub
                    ? onOpenHub(special.hub, { tabId: special.tab })
                    : onOpenHub("tools", { query: special.query })
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
