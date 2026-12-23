import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  HardDrive,
  Laptop,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Wrench,
} from "lucide-react";
import { EFFECT_META, type ModuleId } from "../data/modules";
import type { ProblemGroupId } from "../data/problemGroups";
import {
  ALL_UNIFIED_TOOLS,
  TOOLKIT_MODULES,
  getToolkitModule,
  searchAll,
  type UnifiedToolItem,
} from "../data/toolkit/catalog";
import { getModuleColor } from "../data/toolkit/moduleColors";
import {
  SIMPLE_GROUPS,
  getSimpleModuleMeta,
  type SimpleGroupId,
} from "../data/toolkit/plainLabels";
import { t, type AppPreferences } from "../i18n/translations";
import { collectSystemIdentity, getSystemOverview, runFullDiagnostics } from "../services/backend";
import type { DiagnosticsReport, SystemIdentity, SystemOverview, TestStatus } from "../types/hardware";
import { getModuleIcon } from "./toolkit/moduleIcons";

export type MainMenuId =
  | "home"
  | "module"
  | "tools"
  | "problems"
  | "reports"
  | "settings";

export type ToolOpenTarget = {
  moduleId?: ModuleId | "all";
  toolId?: string;
  query?: string;
  symptom?: ProblemGroupId;
};

interface SavedLabTest {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  checked_at?: string | null;
}

interface HomeHubProps {
  prefs: AppPreferences;
  pinnedModules: ModuleId[];
  recentToolIds: string[];
  onNavigate: (tab: MainMenuId, opts?: ToolOpenTarget) => void;
}

const GROUP_ICONS: Record<SimpleGroupId, typeof Stethoscope> = {
  check: Stethoscope,
  fix: Wrench,
  drives: HardDrive,
  safety: ShieldCheck,
};

const QUICK_PROBLEMS: { label: string; query: string }[] = [
  { label: "Slow laptop", query: "slow" },
  { label: "Battery dies fast", query: "battery" },
  { label: "Getting hot / loud fan", query: "overheating" },
  { label: "No sound", query: "sound" },
  { label: "Format a USB / drive", query: "format" },
  { label: "Wi-Fi keeps dropping", query: "wifi" },
  { label: "Low disk space", query: "duplicate" },
  { label: "Screen problem", query: "screen" },
];

const LAPTOP_PARTS: {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  moduleId: ModuleId;
  toolId?: string;
}[] = [
  { id: "webcam", label: "Webcam", x: 162, y: 12, w: 76, h: 18, moduleId: "media_input", toolId: "webcam" },
  { id: "screen", label: "Screen", x: 96, y: 36, w: 208, h: 94, moduleId: "media_input", toolId: "display_info" },
  { id: "ports", label: "Ports", x: 58, y: 162, w: 40, h: 52, moduleId: "diagnose", toolId: "usb_ports" },
  { id: "cpu", label: "CPU & Fans", x: 108, y: 146, w: 90, h: 28, moduleId: "thermals", toolId: "thermal" },
  { id: "storage", label: "SSD / Disk", x: 205, y: 146, w: 92, h: 28, moduleId: "disks", toolId: "disk_list" },
  { id: "keyboard", label: "Keyboard", x: 108, y: 179, w: 189, h: 30, moduleId: "media_input", toolId: "keyboard" },
  { id: "battery", label: "Battery", x: 108, y: 214, w: 72, h: 24, moduleId: "battery", toolId: "battery_truth" },
  { id: "trackpad", label: "Trackpad", x: 186, y: 214, w: 62, h: 24, moduleId: "media_input", toolId: "touchpad" },
  { id: "wifi", label: "Wi-Fi", x: 254, y: 214, w: 43, h: 24, moduleId: "network", toolId: "wifi_net" },
];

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

export default function HomeHub({
  prefs,
  onNavigate,
}: HomeHubProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [selectedGroup, setSelectedGroup] = useState<SimpleGroupId | "all">("all");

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
  const totalProblemCount = criticalCount + warningCount;

  const healthScore: number | null = useMemo(() => {
    if (doneTests.length > 0) {
      const penalty = failTests.length * 14 + warnTests.length * 5;
      return Math.max(0, Math.min(100, 100 - penalty));
    }
    if (diagReport) return diagReport.health_score;
    return null;
  }, [doneTests.length, failTests.length, warnTests.length, diagReport]);

  const headline =
    healthScore == null
      ? "Check your laptop's health"
      : criticalCount > 0
        ? `${criticalCount} important issue${criticalCount === 1 ? "" : "s"} found`
        : warningCount > 0
          ? `${totalProblemCount} thing${totalProblemCount === 1 ? "" : "s"} to check`
          : "Your laptop looks healthy";

  const subline =
    healthScore == null
      ? "Run a quick scan to check your battery, drive, heat, screen, and speed."
      : criticalCount > 0
        ? "Open Problems to see what is wrong in simple words."
        : warningCount > 0
          ? "Most things work well. Review the warnings when you have a minute."
          : t(prefs.language, "dash.healthy");

  const searchHits = useMemo<UnifiedToolItem[]>(() => {
    if (!searchQuery.trim()) return [];
    return searchAll(searchQuery).slice(0, 8);
  }, [searchQuery]);

  const activeId = identity ?? labSnapshot.identity;
  const totalRamGb = overview?.memory.total_bytes
    ? Math.round(overview.memory.total_bytes / 1024 ** 3)
    : activeId?.total_memory_gb
      ? Math.round(activeId.total_memory_gb)
      : null;

  const moduleCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tool of ALL_UNIFIED_TOOLS) {
      map[tool.module] = (map[tool.module] ?? 0) + 1;
    }
    return map;
  }, []);

  const visibleModules = useMemo(() => {
    if (selectedGroup === "all") return TOOLKIT_MODULES;
    const grp = SIMPLE_GROUPS.find((g) => g.id === selectedGroup);
    if (!grp) return TOOLKIT_MODULES;
    return TOOLKIT_MODULES.filter((m) => grp.ids.includes(m.id));
  }, [selectedGroup]);

  const scoreRingColor =
    healthScore == null
      ? "var(--border-strong)"
      : criticalCount > 0
        ? "var(--red)"
        : warningCount > 0
          ? "var(--yellow)"
          : "var(--green)";

  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    healthScore == null ? circumference : circumference * (1 - Math.max(0, Math.min(100, healthScore)) / 100);

  return (
    <div className="p-5 sm:p-8 max-w-6xl mx-auto space-y-7">
      {/* Step 1: One calm, crystal-clear Hero Action */}
      <section className="card p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-5 min-w-0 flex-1">
          <div className="relative w-[80px] h-[80px] shrink-0 flex items-center justify-center">
            <svg width="80" height="80" viewBox="0 0 80 80" className="-rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r={radius} fill="none" stroke="var(--chip-bg)" strokeWidth="6" />
              <circle
                cx="40"
                cy="40"
                r={radius}
                fill="none"
                stroke={scoreRingColor}
                strokeWidth="6"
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

          <div className="space-y-1 min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight leading-tight">
              {headline}
            </h1>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {subline}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs pt-0.5" style={{ color: "var(--text-muted)" }}>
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

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {totalProblemCount > 0 && (
            <button
              type="button"
              className="btn-secondary text-sm py-2.5 px-4"
              onClick={() => onNavigate("problems")}
            >
              <AlertTriangle
                size={15}
                color={criticalCount > 0 ? "var(--red)" : "var(--yellow)"}
                aria-hidden="true"
              />
              See Problems ({totalProblemCount})
            </button>
          )}
          <button
            type="button"
            className="btn-primary text-sm py-2.5 px-5"
            onClick={() => onNavigate("module", { moduleId: "diagnose", toolId: "full_laptop_check" })}
          >
            <Play size={15} aria-hidden="true" /> Check My Laptop
          </button>
          <button
            type="button"
            className="btn-secondary py-2.5 px-2.5"
            aria-label="Refresh status"
            title="Refresh"
            onClick={refreshAll}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Step 2: Simple Search */}
      <section className="space-y-2">
        <div className="relative">
          <Search
            size={16}
            className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            color="var(--text-muted)"
            aria-hidden="true"
          />
          <input
            id="home-tool-search"
            aria-label="Search tools or problems"
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveMatchIdx(0);
            }}
            onKeyDown={(e) => {
              if (!searchHits.length) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveMatchIdx((i) => (i + 1) % searchHits.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveMatchIdx((i) => (i - 1 + searchHits.length) % searchHits.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const picked = searchHits[activeMatchIdx] ?? searchHits[0];
                if (picked) onNavigate("module", { moduleId: picked.module, toolId: picked.id });
              }
            }}
            placeholder='What do you need help with? Try "slow laptop", "battery", "format USB", or "no sound"...'
            className="input-modern pl-11 pr-4 py-3 text-sm rounded-2xl"
            style={{ background: "var(--bg-card)", boxShadow: "var(--shadow-card)" }}
          />
        </div>

        {searchHits.length > 0 && (
          <div role="listbox" aria-label="Matching tools" className="card p-2 space-y-1 max-h-72 overflow-y-auto">
            {searchHits.map((tool, idx) => {
              const eff = EFFECT_META[tool.effect];
              const simple = getSimpleModuleMeta(tool.module);
              const pal = getModuleColor(tool.module);
              const active = idx === activeMatchIdx;
              return (
                <button
                  key={tool.id}
                  role="option"
                  aria-selected={active}
                  type="button"
                  onClick={() => onNavigate("module", { moduleId: tool.module, toolId: tool.id })}
                  className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                  style={{ background: active ? pal.softBg : "transparent" }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{tool.name}</div>
                    <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                      <span style={{ color: pal.color }}>{simple.simpleName}</span> · {eff.label} — {tool.plain}
                    </div>
                  </div>
                  <ArrowRight size={15} color={pal.color} className="shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Step 3: 4 Big Simple Goal Tiles */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold tracking-tight">What do you want to do?</h2>
          {selectedGroup !== "all" && (
            <button
              type="button"
              className="text-xs font-semibold cursor-pointer underline underline-offset-2"
              style={{ color: "var(--accent)" }}
              onClick={() => setSelectedGroup("all")}
            >
              Show all categories ({TOOLKIT_MODULES.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {SIMPLE_GROUPS.map((grp) => {
            const Icon = GROUP_ICONS[grp.id];
            const active = selectedGroup === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedGroup(active ? "all" : grp.id)}
                className="card card-interactive p-5 text-left flex flex-col gap-3"
                style={
                  active
                    ? {
                        borderColor: grp.color,
                        background: grp.softBg,
                        boxShadow: `0 0 0 1px ${grp.color}`,
                      }
                    : undefined
                }
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: grp.softBg }}
                >
                  <Icon size={20} color={grp.color} aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="font-bold text-[15.5px] leading-snug">{grp.title}</div>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {grp.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Clean Plain-English Module Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
          {visibleModules.map((mod) => {
            const Icon = getModuleIcon(mod.icon);
            const pal = getModuleColor(mod.id);
            const simple = getSimpleModuleMeta(mod.id);
            const count = moduleCounts[mod.id] ?? 0;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate("module", { moduleId: mod.id })}
                className="card card-interactive px-4 py-4 text-left flex items-center gap-3.5"
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: pal.softBg }}
                >
                  <Icon size={19} color={pal.color} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[14.5px] truncate">{simple.simpleName}</span>
                    <span className="text-[11px] font-mono-num shrink-0" style={{ color: "var(--text-muted)" }}>
                      {count}
                    </span>
                  </div>
                  <p className="text-xs leading-snug line-clamp-1" style={{ color: "var(--text-secondary)" }}>
                    {simple.simpleDesc}
                  </p>
                </div>
                <ArrowRight size={15} color="var(--text-muted)" className="shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Common Problems Shortcuts */}
      <section className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <CheckCircle2 size={15} color="var(--green)" aria-hidden="true" />
            Common problems
          </h2>
          <button
            type="button"
            className="text-xs font-semibold cursor-pointer"
            style={{ color: "var(--accent)" }}
            onClick={() => onNavigate("tools")}
          >
            Browse all {ALL_UNIFIED_TOOLS.length} tools →
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_PROBLEMS.map((sym) => (
            <button
              key={sym.label}
              type="button"
              className="pill-tab text-xs py-1.5 px-3"
              onClick={() => onNavigate("tools", { query: sym.query })}
            >
              {sym.label}
            </button>
          ))}
        </div>
      </section>

      {/* Optional Interactive Diagram (collapsed so Home stays calm & uncluttered) */}
      <details className="card p-4 group">
        <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-sm font-semibold">
          <span>Show interactive laptop diagram</span>
          <ChevronDown size={16} color="var(--text-muted)" aria-hidden="true" />
        </summary>
        <div className="pt-4">
          <svg
            viewBox="0 0 400 250"
            className="w-full max-w-xl mx-auto max-h-56 rounded-2xl"
            style={{ background: "var(--input-bg)" }}
            role="group"
            aria-label="Interactive laptop hardware diagram"
          >
            <rect x="80" y="6" width="240" height="132" rx="12" fill="none" stroke="var(--border-strong)" strokeWidth="2" />
            <rect x="48" y="140" width="304" height="104" rx="14" fill="none" stroke="var(--border-strong)" strokeWidth="2" />
            {LAPTOP_PARTS.map((part) => {
              const pal = getModuleColor(part.moduleId);
              return (
                <g
                  key={part.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${part.label}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => onNavigate("module", { moduleId: part.moduleId, toolId: part.toolId })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onNavigate("module", { moduleId: part.moduleId, toolId: part.toolId });
                    }
                  }}
                >
                  <rect
                    x={part.x}
                    y={part.y}
                    width={part.w}
                    height={part.h}
                    rx="7"
                    fill={pal.softBg}
                    stroke={pal.color}
                    strokeWidth="1.5"
                  />
                  <text
                    x={part.x + part.w / 2}
                    y={part.y + part.h / 2 + 4}
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {part.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </details>
    </div>
  );
}
