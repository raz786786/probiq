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

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      {/* Top Prompt */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t(prefs.language, "dash.question")}
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
            Universal Laptop Toolkit: {ALL_UNIFIED_TOOLS.length} real tools organized across {TOOLKIT_MODULES.length} workspace modules.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary text-sm"
          aria-label="Refresh laptop status and hardware inventory"
          onClick={refreshAll}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" /> Refresh
        </button>
      </div>

      {/* Way 1: Search Bar */}
      <div className="card p-4 space-y-3">
        <label htmlFor="home-tool-search" className="block text-sm font-bold">
          1. Type your problem or tool name
        </label>
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2" color="var(--text-muted)" aria-hidden="true" />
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
            placeholder='Try "format", "partition", "debloat", "winget", "no sound", "BitLocker", or "bsod"...'
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border text-base outline-none"
            style={{
              background: "var(--input-bg, var(--bg-primary))",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          />
        </div>

        {searchHits.length > 0 && (
          <div role="listbox" aria-label="Matching tools" className="space-y-1.5">
            {searchHits.map((tool, idx) => {
              const eff = EFFECT_META[tool.effect];
              const modName = getToolkitModule(tool.module)?.name ?? tool.module;
              return (
                <button
                  key={tool.id}
                  role="option"
                  aria-selected={idx === activeMatchIdx}
                  type="button"
                  onClick={() => onNavigate("module", { moduleId: tool.module, toolId: tool.id })}
                  className="w-full p-3 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer border"
                  style={{
                    background: idx === activeMatchIdx ? "var(--bg-hover)" : "var(--bg-secondary)",
                    borderColor: idx === activeMatchIdx ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">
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
      </div>

      {/* Pinned & Recent Quick Rows */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
            <Pin size={13} color="var(--accent)" aria-hidden="true" /> Pinned modules
          </div>
          <div className="flex flex-wrap gap-2">
            {pinnedModules.length === 0 ? (
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                Open any module below and click &ldquo;Pin to sidebar&rdquo;.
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
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    <Icon size={13} aria-hidden="true" />
                    {mod.name}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="card p-4 space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
            <Clock size={13} color="var(--accent)" aria-hidden="true" /> Recent tools
          </div>
          <div className="flex flex-wrap gap-2">
            {recentTools.length === 0 ? (
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                Tools you run will appear here for one-click access.
              </span>
            ) : (
              recentTools.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate("module", { moduleId: item.module, toolId: item.id })}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  {item.name}
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Health Score & Worst Problem Summary */}
      <div className="card p-5 grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
        <div className="flex items-center gap-4">
          <div
            className="w-20 h-20 rounded-2xl flex flex-col items-center justify-center shrink-0"
            style={{
              background: "var(--bg-secondary)",
              border: `3px solid ${
                healthScore == null
                  ? "var(--border)"
                  : criticalCount > 0
                    ? "var(--red)"
                    : warningCount > 0
                      ? "var(--yellow)"
                      : "var(--accent)"
              }`,
            }}
          >
            <span className="text-2xl font-extrabold font-mono-num">
              {healthScore != null ? healthScore : "—"}
            </span>
            <span className="text-xs font-bold uppercase" style={{ color: "var(--text-muted)" }}>
              {healthScore != null ? "/ 100" : "N/A"}
            </span>
          </div>
          <div className="space-y-1">
            <div
              className="text-sm font-bold"
              style={{
                color:
                  healthScore == null
                    ? "var(--text-primary)"
                    : criticalCount > 0
                      ? "var(--red)"
                      : warningCount > 0
                        ? "var(--yellow)"
                        : "var(--accent)",
              }}
            >
              {verdictLine}
            </div>
            <div className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
              <Laptop size={12} className="inline mr-1" aria-hidden="true" />
              {overview?.cpu.brand || activeId?.cpu_brand || "Detecting CPU..."}
              {totalRamGb != null ? ` · ${totalRamGb} GB RAM` : ""}
            </div>
          </div>
        </div>

        <div
          className="lg:col-span-2 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            background: "var(--bg-secondary)",
            border: worstProblem ? "1px solid var(--yellow)" : "1px solid var(--border)",
          }}
        >
          <div className="space-y-1 min-w-0 flex-1">
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "dash.worstProblem")}
            </div>
            {worstProblem ? (
              <div className="font-bold text-sm flex items-center gap-1.5">
                <AlertTriangle size={15} color={worstProblem.severity === "Critical" ? "var(--red)" : "var(--yellow)"} aria-hidden="true" />
                <span>
                  {worstProblem.title}: {worstProblem.summary}
                </span>
              </div>
            ) : (
              <div className="text-xs flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
                <CheckCircle2 size={14} color="var(--accent)" aria-hidden="true" />
                <span>
                  {healthScore == null
                    ? "Run a scan to inspect 71 automated hardware & Windows checks."
                    : t(prefs.language, "dash.noneFound")}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {worstProblem && (
              <button type="button" className="btn-secondary text-sm" onClick={() => onNavigate("problems")}>
                {t(prefs.language, "dash.showMe")}
              </button>
            )}
            <button
              type="button"
              className="btn-primary text-sm"
              onClick={() => onNavigate("module", { moduleId: "diagnose", toolId: "full_laptop_check" })}
            >
              <Play size={14} aria-hidden="true" /> {t(prefs.language, "dash.runFull")}
            </button>
          </div>
        </div>
      </div>

      {/* Way 2 + Way 3: Pick a Symptom & Click a Part on Laptop Picture */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="font-bold text-base">2. Pick a symptom</div>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Not sure which tool to open? Tap what the laptop needs help with:
          </p>
          <div className="flex flex-wrap gap-2">
            {SYMPTOMS.map((sym) => (
              <button
                key={sym.label}
                type="button"
                className="btn-secondary text-sm py-2 px-3"
                onClick={() => onNavigate("tools", { query: sym.query })}
              >
                {sym.label}
              </button>
            ))}
          </div>
          <div className="pt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary text-sm"
              onClick={() => onNavigate("module", { moduleId: "monitor", toolId: "live_sensors" })}
            >
              <Activity size={14} aria-hidden="true" /> Open Monitor
            </button>
            <button type="button" className="btn-secondary text-sm" onClick={() => onNavigate("reports")}>
              <FileCheck2 size={14} aria-hidden="true" /> Open Signed Reports
            </button>
          </div>
        </div>

        <div className="card p-5 space-y-2">
          <div className="font-bold text-base">3. Click a part on the laptop</div>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Interactive parts diagram (keyboard-focusable):
          </p>
          <svg
            viewBox="0 0 400 250"
            className="w-full max-h-52 rounded-xl border"
            style={{ background: "var(--bg-secondary)", borderColor: "var(--border)" }}
            role="group"
            aria-label="Interactive laptop hardware diagram"
          >
            <rect x="80" y="6" width="240" height="132" rx="8" fill="none" stroke="var(--border)" strokeWidth="2" />
            <rect x="48" y="140" width="304" height="104" rx="10" fill="none" stroke="var(--border)" strokeWidth="2" />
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
                  rx="6"
                  fill="var(--chip-bg, var(--bg-card))"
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
      </div>

      {/* Way 4: 19 Launcher Modules */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-lg">4. Open a workspace module ({TOOLKIT_MODULES.length} modules)</h2>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Click any module to open its dedicated workspace with left section tabs, safety gates, and plain-English outputs.
            </p>
          </div>
          <span className="text-xs font-mono-num" style={{ color: "var(--accent)" }}>
            <ShieldCheck size={13} className="inline mr-1" aria-hidden="true" />
            Probiq v4 · {ALL_UNIFIED_TOOLS.length} wired tools
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {TOOLKIT_MODULES.map((mod) => {
            const Icon = getModuleIcon(mod.icon);
            const st = moduleStats[mod.id] ?? { total: 0, windowsOnly: 0 };
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate("module", { moduleId: mod.id })}
                className="p-4 rounded-xl text-left border cursor-pointer transition-colors hover:border-[var(--accent)] space-y-1.5"
                style={{ background: "var(--bg-secondary)", borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon size={17} color="var(--accent)" className="shrink-0" aria-hidden="true" />
                    <span className="font-bold text-base truncate">{mod.name}</span>
                  </div>
                  <span
                    className="text-xs font-mono-num px-2 py-0.5 rounded shrink-0"
                    style={{ background: "var(--chip-bg, var(--bg-card))", color: "var(--text-muted)" }}
                  >
                    {st.total}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {mod.summary}
                </p>
                {st.windowsOnly > 0 && (
                  <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                    {st.windowsOnly} Windows-only
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
