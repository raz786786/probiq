import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Search, ShieldCheck, X } from "lucide-react";
import { EFFECT_META, type ModuleId, type ToolEffect } from "../data/modules";
import type { ProblemGroupId } from "../data/problemGroups";
import { EXCLUDED_ON_PURPOSE } from "../data/probiqTools";
import {
  ALL_UNIFIED_TOOLS,
  TOOLKIT_MODULES,
  getToolkitModule,
  searchAll,
  type UnifiedToolItem,
} from "../data/toolkit/catalog";
import type { AppPreferences } from "../i18n/translations";
import LegacyToolPanel from "./LegacyToolPanel";
import AdminBanner from "./toolkit/AdminBanner";
import ToolRunner from "./toolkit/ToolRunner";
import { getModuleColor } from "../data/toolkit/moduleColors";
import { getSimpleModuleMeta } from "../data/toolkit/plainLabels";
import { getModuleIcon } from "./toolkit/moduleIcons";

interface AllToolsHubProps {
  prefs: AppPreferences;
  refreshIntervalMs: number;
  initialModule?: ModuleId | "all";
  initialToolId?: string | null;
  initialQuery?: string;
  initialSymptom?: ProblemGroupId | null;
  onToast: (msg: string) => void;
  onOpenReports: () => void;
  onOpenModule: (moduleId: ModuleId) => void;
  onToolExecuted?: (toolId: string) => void;
}

const EFFECT_FILTERS: { id: ToolEffect | "all"; label: string; dotColor?: string }[] = [
  { id: "all", label: "All" },
  { id: "read_only", label: "Safe check", dotColor: "var(--success)" },
  { id: "changes_settings", label: "Changes setting", dotColor: "var(--warning)" },
  { id: "erases_data", label: "Erases data", dotColor: "var(--danger)" },
];

function effectBadgeColors(effect: ToolEffect): { bg: string; color: string } {
  if (effect === "erases_data") {
    return { bg: "rgba(244, 63, 94, 0.14)", color: "var(--danger)" };
  }
  if (effect === "changes_settings") {
    return { bg: "rgba(245, 158, 11, 0.14)", color: "var(--warning)" };
  }
  return { bg: "var(--accent-soft)", color: "var(--success)" };
}

export default function AllToolsHub({
  prefs,
  refreshIntervalMs,
  initialModule = "all",
  initialToolId = null,
  initialQuery = "",
  initialSymptom = null,
  onToast,
  onOpenReports,
  onOpenModule,
  onToolExecuted,
}: AllToolsHubProps) {
  const [selectedModule, setSelectedModule] = useState<ModuleId | "all">(initialModule);
  const [selectedEffect, setSelectedEffect] = useState<ToolEffect | "all">("all");
  const [query, setQuery] = useState(initialQuery);
  const [activeTool, setActiveTool] = useState<UnifiedToolItem | null>(() =>
    initialToolId ? ALL_UNIFIED_TOOLS.find((item) => item.id === initialToolId) ?? null : null
  );

  useEffect(() => {
    setSelectedModule(initialModule);
    setQuery(initialQuery);
    if (initialToolId) {
      setActiveTool(ALL_UNIFIED_TOOLS.find((item) => item.id === initialToolId) ?? null);
    } else {
      setActiveTool(null);
    }
  }, [initialModule, initialToolId, initialQuery]);

  const moduleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tool of ALL_UNIFIED_TOOLS) {
      counts[tool.module] = (counts[tool.module] ?? 0) + 1;
    }
    return counts;
  }, []);

  const filteredTools = useMemo(
    () => searchAll(query, { moduleId: selectedModule, effect: selectedEffect }),
    [query, selectedModule, selectedEffect]
  );

  if (activeTool) {
    return (
      <div className="p-5 sm:p-7 max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={() => setActiveTool(null)}
          >
            <ArrowLeft size={14} aria-hidden="true" /> Back to All tools
          </button>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => onOpenModule(activeTool.module)}
          >
            Open {getToolkitModule(activeTool.module)?.name ?? activeTool.module} workspace
          </button>
        </div>

        <AdminBanner compact onToast={onToast} />

        {activeTool.source === "toolkit" && activeTool.toolkitTool ? (
          <ToolRunner
            tool={activeTool.toolkitTool}
            prefs={prefs}
            onToast={onToast}
            onExecuted={onToolExecuted}
          />
        ) : activeTool.legacyTool ? (
          <LegacyToolPanel
            tool={activeTool.legacyTool}
            moduleDisplayName={getToolkitModule(activeTool.module)?.name}
            prefs={prefs}
            refreshIntervalMs={refreshIntervalMs}
            initialSymptom={initialSymptom}
            onToast={onToast}
            onOpenReports={onOpenReports}
            onOpenDiagnose={() => onOpenModule("diagnose")}
            onExecuted={onToolExecuted}
          />
        ) : null}
      </div>
    );
  }

  const hasFilters = selectedModule !== "all" || selectedEffect !== "all" || query.trim() !== "";

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight flex flex-wrap items-center gap-2.5">
            <span>All tools</span>
            <span
              className="text-xs font-mono-num font-bold px-2.5 py-0.5 rounded-full"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {filteredTools.length} of {ALL_UNIFIED_TOOLS.length}
            </span>
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
            Browse every hardware test, partition tool, Windows repair utility, tweak, and trade check across {TOOLKIT_MODULES.length} modules.
          </p>
        </div>
        {hasFilters && (
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() => {
              setSelectedModule("all");
              setSelectedEffect("all");
              setQuery("");
            }}
          >
            <X size={13} aria-hidden="true" /> Clear filters
          </button>
        )}
      </div>

      <AdminBanner compact onToast={onToast} />

      {/* Search + Segmented Effect Filter + 19 Module Pills */}
      <div className="card p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              color="var(--text-muted)"
              aria-hidden="true"
            />
            <input
              aria-label="Filter all tools"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools by symptom, plain name, or technical term (e.g. format, winget, debloat, bsod)..."
              className="input-modern pl-10"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5 shrink-0"
            role="group"
            aria-label="Filter by effect on laptop"
          >
            {EFFECT_FILTERS.map((ef) => {
              const active = selectedEffect === ef.id;
              return (
                <button
                  key={ef.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedEffect(ef.id)}
                  className={`pill-tab text-xs ${active ? "pill-tab-active" : ""}`}
                >
                  {ef.dotColor && (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: active ? "var(--accent-fg)" : ef.dotColor }}
                      aria-hidden="true"
                    />
                  )}
                  {ef.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 pt-2 border-t" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Filter by 19 modules">
          <button
            type="button"
            role="tab"
            aria-selected={selectedModule === "all"}
            onClick={() => setSelectedModule("all")}
            className={`pill-tab text-[11.5px] py-1 px-3 shrink-0 ${selectedModule === "all" ? "pill-tab-active" : ""}`}
          >
            All <span className="font-mono-num opacity-75">{ALL_UNIFIED_TOOLS.length}</span>
          </button>
          {TOOLKIT_MODULES.map((m) => {
            const active = selectedModule === m.id;
            const pal = getModuleColor(m.id);
            const simple = getSimpleModuleMeta(m.id);
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedModule(m.id)}
                className={`pill-tab text-[11.5px] py-1 px-3 shrink-0 ${active ? "pill-tab-active" : ""}`}
                style={active ? { background: pal.gradient, color: "#ffffff" } : undefined}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: active ? "#ffffff" : pal.color }}
                  aria-hidden="true"
                />
                {simple.simpleName}
                <span className="font-mono-num opacity-75">{moduleCounts[m.id] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tool Cards */}
      {filteredTools.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <div className="font-bold text-base">No tools match your current filter</div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Try clearing your search text or selecting &ldquo;All modules&rdquo; and &ldquo;All effects&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredTools.map((tool) => {
            const eff = EFFECT_META[tool.effect];
            const mod = getToolkitModule(tool.module);
            const ModIcon = getModuleIcon(mod?.icon ?? "wrench");
            const pal = getModuleColor(tool.module);
            const simple = getSimpleModuleMeta(tool.module);
            const badgeStyle = effectBadgeColors(tool.effect);
            const effText =
              tool.effect === "erases_data"
                ? "Erases data"
                : tool.effect === "changes_settings"
                  ? "Changes setting"
                  : "Safe check";
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool)}
                className="card card-interactive p-4 text-left flex flex-col gap-3 relative overflow-hidden"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2.5px]"
                  style={{ background: pal.gradient }}
                />
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ background: pal.softBg }}
                    >
                      <ModIcon size={15} color={pal.color} aria-hidden="true" />
                    </div>
                    <span className="text-[11px] font-semibold truncate" style={{ color: pal.color }}>
                      {simple.simpleName}
                    </span>
                  </div>
                  <span
                    className="text-[10.5px] font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{ background: badgeStyle.bg, color: badgeStyle.color }}
                    title={eff.label}
                  >
                    {effText}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="font-bold text-[14.5px] leading-snug">
                    {tool.name}
                    {prefs.detailLevel === "expert" && tool.technical ? ` (${tool.technical})` : ""}
                  </div>
                  <p className="text-xs leading-relaxed line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                    {tool.plain}
                  </p>
                </div>

                <div className="mt-auto pt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                  {tool.os.map((osName) => (
                    <span
                      key={osName}
                      className="px-1.5 py-0.5 rounded"
                      style={{ background: "var(--chip-bg)" }}
                    >
                      {osName}
                    </span>
                  ))}
                  {tool.admin && (
                    <span
                      className="px-1.5 py-0.5 rounded font-semibold"
                      style={{ background: "rgba(245, 158, 11, 0.14)", color: "var(--warning)" }}
                    >
                      Admin
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Left out on purpose notice */}
      <div className="card p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShieldCheck size={16} color="var(--accent)" aria-hidden="true" />
          Left out of Probiq on purpose (for user safety &amp; trust)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {EXCLUDED_ON_PURPOSE.map((item) => (
            <div key={item.name} className="card-subtle p-3 space-y-0.5">
              <div className="font-bold" style={{ color: "var(--text-primary)" }}>{item.name}</div>
              <div style={{ color: "var(--text-secondary)" }}>{item.reason}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
