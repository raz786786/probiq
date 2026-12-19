import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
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

  const filteredTools = useMemo(
    () => searchAll(query, { moduleId: selectedModule, effect: selectedEffect }),
    [query, selectedModule, selectedEffect]
  );

  if (activeTool) {
    return (
      <div className="p-6 max-w-6xl mx-auto space-y-5">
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

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          All tools ({filteredTools.length} shown · {TOOLKIT_MODULES.length} modules)
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          Every hardware test, disk partition tool, Windows repair utility, tweak, and trade check uses one consistent, safe layout.
        </p>
      </div>

      <AdminBanner compact onToast={onToast} />

      {/* Search + Effect Filter + 19 Module Pills */}
      <div className="card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" color="var(--text-muted)" aria-hidden="true" />
            <input
              aria-label="Filter all tools"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools by symptom, plain name, or technical term (e.g. format, winget, debloat, bsod)..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border text-sm outline-none"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <select
            aria-label="Filter by effect on laptop"
            value={selectedEffect}
            onChange={(e) => setSelectedEffect(e.target.value as ToolEffect | "all")}
            className="px-3 py-2 rounded-lg border text-sm"
            style={{
              background: "var(--input-bg, var(--bg-primary))",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All effects (looks, changes, erases)</option>
            <option value="read_only">○ Only looks (read-only)</option>
            <option value="changes_settings">◐ Changes settings (undoable)</option>
            <option value="erases_data">⚠ Erases data (requires confirm)</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by 19 modules">
          <button
            type="button"
            onClick={() => setSelectedModule("all")}
            className={selectedModule === "all" ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
          >
            All {TOOLKIT_MODULES.length} modules ({ALL_UNIFIED_TOOLS.length})
          </button>
          {TOOLKIT_MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedModule(m.id)}
              className={selectedModule === m.id ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {/* Tool Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredTools.map((tool) => {
          const eff = EFFECT_META[tool.effect];
          const modName = getToolkitModule(tool.module)?.name ?? tool.module;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool)}
              className="card p-4 text-left cursor-pointer hover:border-[var(--accent)] transition-colors space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base">
                  {tool.name}
                  {prefs.detailLevel === "expert" && tool.technical ? ` (${tool.technical})` : ""}
                </span>
                <span
                  className="text-xs font-semibold px-2 py-0.5 rounded shrink-0"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  {eff.icon} {eff.label}
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {tool.plain}
              </p>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                {modName} · {tool.os.join(" / ")}
                {tool.admin ? " · Admin" : ""}
              </div>
            </button>
          );
        })}
      </div>

      {/* Left out on purpose notice */}
      <div className="card p-4 space-y-2 text-xs">
        <div className="font-bold text-sm">Left out of Probiq on purpose (for user safety &amp; trust)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EXCLUDED_ON_PURPOSE.map((item) => (
            <div key={item.name} className="p-2.5 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
              <strong>{item.name}:</strong> {item.reason}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
