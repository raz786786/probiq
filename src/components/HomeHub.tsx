import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  Laptop,
  Pin,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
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

type ModuleGroupId = "all" | "diagnose_monitor" | "disks_files" | "repair_privacy" | "network_buyer";

const MODULE_GROUPS: { id: ModuleGroupId; label: string; ids?: ModuleId[] }[] = [
  { id: "all", label: "All modules" },
  {
    id: "diagnose_monitor",
    label: "Check & Monitor",
    ids: ["diagnose", "benchmark", "monitor", "battery", "thermals", "media_input"],
  },
  {
    id: "disks_files",
    label: "Disks & Backup",
    ids: ["disks", "files", "backup", "rescue"],
  },
  {
    id: "repair_privacy",
    label: "Repair & Privacy",
    ids: ["repair", "privacy", "startup", "apps", "system_info"],
  },
  {
    id: "network_buyer",
    label: "Network, Security & Buyer",
    ids: ["network", "security", "drivers", "trade"],
  },
];

const SYMPTOMS: { label: string; query: string }[] = [
  { label: "Slow laptop", query: "slow" },
  { label: "Overheating / loud fan", query: "overheating" },
  { label: "Battery dies fast", query: "battery" },
  { label: "Won't sleep / drains overnight", query: "sleep" },
  { label: "No sound / stutter", query: "sound" },
  { label: "Screen & flicker", query: "screen" },
  { label: "Storage, format & partition", query: "partition" },
  { label: "Wi-Fi, DNS & network", query: "network" },
  { label: "Privacy & debloat", query: "debloat" },
  { label: "Startup & updates", query: "startup" },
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
  pinnedModules,
  recentToolIds,
  onNavigate,
}: HomeHubProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [activeGroup, setActiveGroup] = useState<ModuleGroupId>("all");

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

  const verdictLine = useMemo(() => {
    if (healthScore == null) {
      return "Not checked yet — run Full laptop check to measure hardware health";
    }
    if (criticalCount > 0) {
      return `${criticalCount} ${t(prefs.language, "dash.criticalStop")}`;
    }
    if (warningCount > 0) {
      return `${totalProblemCount} ${t(prefs.language, "dash.needsAttention")}`;
    }
    return t(prefs.language, "dash.healthy");
  }, [healthScore, criticalCount, warningCount, totalProblemCount, prefs.language]);

  const worstProblem = useMemo(() => {
    if (failTests.length > 0) {
      return { severity: "Critical" as const, title: failTests[0].name, summary: failTests[0].summary };
    }
    if (diagCritical.length > 0) {
      return { severity: "Critical" as const, title: diagCritical[0].title, summary: diagCritical[0].description };
    }
    if (warnTests.length > 0) {
      return { severity: "Warning" as const, title: warnTests[0].name, summary: warnTests[0].summary };
    }
    if (diagWarn.length > 0) {
      return { severity: "Warning" as const, title: diagWarn[0].title, summary: diagWarn[0].description };
    }
    return null;
  }, [failTests, warnTests, diagCritical, diagWarn]);

  const searchHits = useMemo<UnifiedToolItem[]>(() => {
    if (!searchQuery.trim()) return [];
    return searchAll(searchQuery).slice(0, 10);
  }, [searchQuery]);

  const recentTools = useMemo<UnifiedToolItem[]>(() => {
    return recentToolIds
      .map((id) => ALL_UNIFIED_TOOLS.find((t) => t.id === id))
      .filter((x): x is UnifiedToolItem => Boolean(x));
  }, [recentToolIds]);

  const activeId = identity ?? labSnapshot.identity;
  const totalRamGb = overview?.memory.total_bytes
    ? Math.round(overview.memory.total_bytes / 1024 ** 3)
    : activeId?.total_memory_gb
      ? Math.round(activeId.total_memory_gb)
      : null;

  const moduleStats = useMemo(() => {
    const map: Record<string, { total: number; windowsOnly: number }> = {};
    for (const tool of ALL_UNIFIED_TOOLS) {
      if (!map[tool.module]) map[tool.module] = { total: 0, windowsOnly: 0 };
      map[tool.module].total += 1;
      if (tool.os.length === 1 && tool.os[0] === "windows") {
        map[tool.module].windowsOnly += 1;
      }
    }
    return map;
  }, []);

  const visibleModules = useMemo(() => {
    if (activeGroup === "all") return TOOLKIT_MODULES;
    const grp = MODULE_GROUPS.find((g) => g.id === activeGroup);
    if (!grp?.ids) return TOOLKIT_MODULES;
    return TOOLKIT_MODULES.filter((m) => grp.ids!.includes(m.id));
  }, [activeGroup]);

  const scoreRingColor =
    healthScore == null
      ? "var(--border-strong)"
      : criticalCount > 0
        ? "var(--red)"
        : warningCount > 0
          ? "var(--yellow)"
          : "var(--accent)";

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5">
      {/* Compact Hero Status Banner */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
            <div
              className="w-[74px] h-[74px] rounded-2xl flex flex-col items-center justify-center shrink-0"
              style={{
                background: "var(--bg-elevated)",
                border: `2.5px solid ${scoreRingColor}`,
                boxShadow: healthScore != null ? `0 0 22px -6px ${scoreRingColor}` : "none",
              }}
            >
              <span className="text-2xl font-extrabold font-mono-num leading-none">
                {healthScore != null ? healthScore : "—"}
              </span>
              <span className="text-[10px] font-bold uppercase mt-1" style={{ color: "var(--text-muted)" }}>
                {healthScore != null ? "/ 100" : "N/A"}
              </span>
            </div>

            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  {t(prefs.language, "dash.question")}
                </h1>
              </div>
              <div
                className="text-sm font-semibold"
                style={{ color: healthScore == null ? "var(--text-secondary)" : scoreRingColor }}
              >
                {verdictLine}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-num min-w-0" style={{ color: "var(--text-muted)" }}>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md max-w-full min-w-0 overflow-hidden" style={{ background: "var(--chip-bg)" }}>
                  <Laptop size={12} className="shrink-0" aria-hidden="true" />
                  <span className="truncate min-w-0">
                    {overview?.cpu.brand || activeId?.cpu_brand || "Detecting CPU..."}
                  </span>
                </span>
                {totalRamGb != null && (
                  <span className="px-2 py-0.5 rounded-md whitespace-nowrap" style={{ background: "var(--chip-bg)" }}>
                    {totalRamGb} GB RAM
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md whitespace-nowrap" style={{ background: "var(--chip-bg)" }}>
                  {ALL_UNIFIED_TOOLS.length} tools · {TOOLKIT_MODULES.length} modules
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => onNavigate("module", { moduleId: "diagnose", toolId: "full_laptop_check" })}
            >
              <Play size={14} aria-hidden="true" /> {t(prefs.language, "dash.runFull")}
            </button>
            <button
              type="button"
              className="btn-secondary text-xs py-2"
              onClick={() => onNavigate("module", { moduleId: "monitor", toolId: "live_sensors" })}
            >
              <Activity size={14} aria-hidden="true" /> Monitor
            </button>
            <button
              type="button"
              className="btn-secondary text-xs py-2"
              onClick={() => onNavigate("reports")}
            >
              <FileCheck2 size={14} aria-hidden="true" /> Reports
            </button>
            <button
              type="button"
              className="btn-secondary text-xs py-2 px-2.5"
              aria-label="Refresh laptop status and hardware inventory"
              title="Refresh system status"
              onClick={refreshAll}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inline Worst Problem Alert */}
        {worstProblem ? (
          <div
            className="mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2 text-xs min-w-0 flex-1">
              <AlertTriangle
                size={15}
                color={worstProblem.severity === "Critical" ? "var(--red)" : "var(--yellow)"}
                className="shrink-0"
                aria-hidden="true"
              />
              <span className="font-bold uppercase tracking-wide shrink-0" style={{ color: "var(--text-muted)" }}>
                {t(prefs.language, "dash.worstProblem")}:
              </span>
              <span className="font-semibold truncate">
                {worstProblem.title} — {worstProblem.summary}
              </span>
            </div>
            <button
              type="button"
              className="btn-secondary py-1 px-3 text-xs shrink-0"
              onClick={() => onNavigate("problems")}
            >
              {t(prefs.language, "dash.showMe")}
            </button>
          </div>
        ) : (
          <div
            className="mt-4 pt-3 border-t flex items-center gap-2 text-xs"
            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
          >
            <CheckCircle2 size={13} color="var(--accent)" aria-hidden="true" />
            <span>
              {healthScore == null
                ? "Run a scan to inspect 71 automated hardware & Windows checks."
                : t(prefs.language, "dash.noneFound")}
            </span>
          </div>
        )}
      </section>

      {/* Instant Search + Pinned / Recent Compact Bar */}
      <section className="space-y-3">
        <div className="relative">
          <Search
            size={16}
            className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            color="var(--text-muted)"
            aria-hidden="true"
          />
          <input
            id="home-tool-search"
            aria-label="Search across all Probiq diagnostic, disk, repair, privacy, and security tools"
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
            placeholder='Search any tool or problem — try "format", "partition", "debloat", "winget", "no sound", "BitLocker", or "bsod"...'
            className="input-modern pl-11 pr-4 py-3 text-sm rounded-2xl"
            style={{ boxShadow: "var(--shadow-card)" }}
          />
        </div>

        {searchHits.length > 0 && (
          <div
            role="listbox"
            aria-label="Matching tools"
            className="card p-2 space-y-1 max-h-80 overflow-y-auto"
          >
            {searchHits.map((tool, idx) => {
              const eff = EFFECT_META[tool.effect];
              const modName = getToolkitModule(tool.module)?.name ?? tool.module;
              const active = idx === activeMatchIdx;
              return (
                <button
                  key={tool.id}
                  role="option"
                  aria-selected={active}
                  type="button"
                  onClick={() => onNavigate("module", { moduleId: tool.module, toolId: tool.id })}
                  className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer"
                  style={{
                    background: active ? "var(--accent-soft)" : "transparent",
                    border: active ? "1px solid var(--border-strong)" : "1px solid transparent",
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">
                      {tool.name}
                      {prefs.detailLevel === "expert" && tool.technical ? ` (${tool.technical})` : ""}
                    </div>
                    <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                      {modName} · {eff.icon} {eff.label} — {tool.plain}
                    </div>
                  </div>
                  <ArrowRight size={15} color="var(--accent)" className="shrink-0" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="card-subtle px-4 py-2.5 flex items-center gap-3 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0" style={{ color: "var(--text-muted)" }}>
              <Pin size={12} color="var(--accent)" aria-hidden="true" /> Pinned
            </span>
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {pinnedModules.length === 0 ? (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Pin favorite modules from any workspace.
                </span>
              ) : (
                pinnedModules.map((modId) => {
                  const mod = getToolkitModule(modId);
                  if (!mod) return null;
                  const Icon = getModuleIcon(mod.icon);
                  return (
                    <button
                      key={modId}
                      type="button"
                      onClick={() => onNavigate("module", { moduleId: mod.id })}
                      className="pill-tab text-[11.5px] py-1 px-2.5"
                    >
                      <Icon size={12} color="var(--accent)" aria-hidden="true" />
                      {mod.name}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="card-subtle px-4 py-2.5 flex items-center gap-3 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0" style={{ color: "var(--text-muted)" }}>
              <Clock size={12} color="var(--accent)" aria-hidden="true" /> Recent
            </span>
            <div className="flex flex-wrap gap-1.5 min-w-0">
              {recentTools.length === 0 ? (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Tools you run appear here for one-click access.
                </span>
              ) : (
                recentTools.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate("module", { moduleId: item.module, toolId: item.id })}
                    className="pill-tab text-[11.5px] py-1 px-2.5"
                  >
                    {item.name}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Workspace Modules Grid with Category Tabs */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg tracking-tight flex items-center gap-2">
              Workspace Modules
              <span
                className="text-xs font-mono-num font-semibold px-2 py-0.5 rounded-full"
                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              >
                {visibleModules.length} shown
              </span>
            </h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Pick a category or open any module for plain-English guides and safety-gated tools.
            </p>
          </div>
          <span className="text-xs font-mono-num inline-flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
            <ShieldCheck size={13} color="var(--accent)" aria-hidden="true" />
            Probiq v4 · {ALL_UNIFIED_TOOLS.length} wired tools
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter workspace modules by category">
          {MODULE_GROUPS.map((grp) => {
            const count = grp.ids ? grp.ids.length : TOOLKIT_MODULES.length;
            const active = activeGroup === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveGroup(grp.id)}
                className={`pill-tab ${active ? "pill-tab-active" : ""}`}
              >
                <span>{grp.label}</span>
                <span className="font-mono-num opacity-75 text-[11px]">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {visibleModules.map((mod) => {
            const Icon = getModuleIcon(mod.icon);
            const st = moduleStats[mod.id] ?? { total: 0, windowsOnly: 0 };
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate("module", { moduleId: mod.id })}
                className="card card-interactive p-4 text-left flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: "var(--accent-soft)" }}
                  >
                    <Icon size={18} color="var(--accent)" aria-hidden="true" />
                  </div>
                  <span
                    className="text-[11px] font-mono-num font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{ background: "var(--chip-bg)", color: "var(--text-secondary)" }}
                  >
                    {st.total} tools
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="font-bold text-[14.5px] leading-snug">{mod.name}</div>
                  <p className="text-xs leading-relaxed line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                    {mod.summary}
                  </p>
                </div>
                {st.windowsOnly > 0 && (
                  <div className="mt-auto pt-1 text-[10.5px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                    {st.windowsOnly} Windows-only
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Guided Helpers: Pick a Symptom & Interactive Laptop Diagram */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles size={16} color="var(--accent)" aria-hidden="true" />
            <h2 className="font-bold text-base">Not sure where to start? Pick a symptom</h2>
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Tap what the laptop needs help with and we&apos;ll filter the right tools immediately:
          </p>
          <div className="flex flex-wrap gap-2">
            {SYMPTOMS.map((sym) => (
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
        </div>

        <div className="card p-5 space-y-2.5">
          <div>
            <h2 className="font-bold text-base">Inspect by laptop part</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Click or tab to any component on the diagram to open its tools:
            </p>
          </div>
          <svg
            viewBox="0 0 400 250"
            className="w-full max-h-52 rounded-xl border"
            style={{ background: "var(--input-bg)", borderColor: "var(--border)" }}
            role="group"
            aria-label="Interactive laptop hardware diagram"
          >
            <rect x="80" y="6" width="240" height="132" rx="10" fill="none" stroke="var(--border-strong)" strokeWidth="2" />
            <rect x="48" y="140" width="304" height="104" rx="12" fill="none" stroke="var(--border-strong)" strokeWidth="2" />
            {LAPTOP_PARTS.map((part) => (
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
                  fill="var(--bg-card)"
                  stroke="var(--accent)"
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
            ))}
          </svg>
        </div>
      </section>
    </div>
  );
}
