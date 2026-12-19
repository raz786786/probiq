import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pin, PinOff } from "lucide-react";
import { EFFECT_META, type ModuleId } from "../data/modules";
import type { ProblemGroupId } from "../data/problemGroups";
import {
  getToolkitModule,
  getToolsForModule,
  type UnifiedToolItem,
} from "../data/toolkit/catalog";
import type { AppPreferences } from "../i18n/translations";
import LegacyToolPanel from "./LegacyToolPanel";
import AdminBanner from "./toolkit/AdminBanner";
import DiskMap, { type DiskPartitionSelection } from "./toolkit/DiskMap";
import ToolRunner from "./toolkit/ToolRunner";
import { getModuleIcon } from "./toolkit/moduleIcons";

interface ModuleWorkspaceProps {
  moduleId: ModuleId;
  initialToolId?: string | null;
  initialSymptom?: ProblemGroupId | null;
  prefs: AppPreferences;
  refreshIntervalMs: number;
  pinnedModules: ModuleId[];
  onTogglePin: (moduleId: ModuleId) => void;
  onBackHome: () => void;
  onOpenReports: () => void;
  onOpenModule: (moduleId: ModuleId) => void;
  onToolExecuted: (toolId: string) => void;
  onToast: (msg: string) => void;
}

export default function ModuleWorkspace({
  moduleId,
  initialToolId = null,
  initialSymptom = null,
  prefs,
  refreshIntervalMs,
  pinnedModules,
  onTogglePin,
  onBackHome,
  onOpenReports,
  onOpenModule,
  onToolExecuted,
  onToast,
}: ModuleWorkspaceProps) {
  const mod = getToolkitModule(moduleId);
  const moduleTools = useMemo(() => getToolsForModule(moduleId), [moduleId]);

  const initialTool = useMemo(() => {
    if (initialToolId) {
      const hit = moduleTools.find((t) => t.id === initialToolId);
      if (hit) return hit;
    }
    return moduleTools[0] ?? null;
  }, [moduleTools, initialToolId]);

  const [activeSection, setActiveSection] = useState<string>(
    initialTool?.section ?? mod?.sections[0]?.id ?? "overview"
  );
  const [selectedTool, setSelectedTool] = useState<UnifiedToolItem | null>(initialTool);
  const [diskPreset, setDiskPreset] = useState<Record<string, string> | undefined>(undefined);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (initialToolId) {
      const hit = moduleTools.find((t) => t.id === initialToolId);
      if (hit) {
        setSelectedTool(hit);
        setActiveSection(hit.section);
        return;
      }
    }
    const firstSec = mod?.sections[0]?.id ?? "overview";
    setActiveSection(firstSec);
    setSelectedTool(moduleTools.find((t) => t.section === firstSec) ?? moduleTools[0] ?? null);
  }, [moduleId, initialToolId, mod, moduleTools]);

  if (!mod) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <button type="button" className="btn-secondary text-sm" onClick={onBackHome}>
          <ArrowLeft size={14} aria-hidden="true" /> Back to Launcher
        </button>
        <p className="mt-4 text-sm">Unknown module: {moduleId}</p>
      </div>
    );
  }

  const ModIcon = getModuleIcon(mod.icon);
  const isPinned = pinnedModules.includes(mod.id);
  const sectionTools = moduleTools.filter((t) => t.section === activeSection);
  const displayedTools = sectionTools.length > 0 ? sectionTools : moduleTools;

  const handleSelectSection = (secId: string) => {
    setActiveSection(secId);
    const inSection = moduleTools.filter((t) => t.section === secId);
    if (inSection.length > 0 && (!selectedTool || selectedTool.section !== secId)) {
      setSelectedTool(inSection[0]);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="btn-secondary py-1.5 px-3 text-xs"
            aria-label="Back to Launcher"
          >
            <ArrowLeft size={14} aria-hidden="true" /> Launcher
          </button>
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
          >
            <ModIcon size={20} color="var(--accent)" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight flex items-center gap-2">
              {mod.name}
              <span className="text-xs font-mono-num px-2 py-0.5 rounded" style={{ background: "var(--bg-secondary)", color: "var(--text-muted)" }}>
                {moduleTools.length} tools
              </span>
            </h1>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {mod.summary}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={isPinned}
          onClick={() => onTogglePin(mod.id)}
          className={isPinned ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
        >
          {isPinned ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
          {isPinned ? "Pinned in sidebar" : "Pin to sidebar"}
        </button>
      </div>

      <AdminBanner compact onToast={onToast} />

      {mod.id === "disks" && (
        <DiskMap
          onSelectPartition={(sel: DiskPartitionSelection) => {
            setDiskPreset({
              disk: sel.disk,
              partition: sel.partition,
              letter: sel.letter,
            });
            onToast(
              `Selected Disk ${sel.disk} Partition ${sel.partition}${sel.letter ? ` (${sel.letter}:)` : ""}`
            );
          }}
        />
      )}

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* Left Sub-Menu of Sections */}
        <aside className="w-full lg:w-64 shrink-0 space-y-4">
          <div
            className="card p-2 space-y-1"
            role="tablist"
            aria-label={`${mod.name} sections`}
            aria-orientation="vertical"
          >
            {mod.sections.map((sec, idx) => {
              const count = moduleTools.filter((t) => t.section === sec.id).length;
              const active = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectSection(sec.id)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      const nextIdx = (idx + 1) % mod.sections.length;
                      handleSelectSection(mod.sections[nextIdx].id);
                      tabRefs.current[nextIdx]?.focus();
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      const prevIdx = (idx - 1 + mod.sections.length) % mod.sections.length;
                      handleSelectSection(mod.sections[prevIdx].id);
                      tabRefs.current[prevIdx]?.focus();
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer"
                  style={{
                    background: active ? "var(--text-primary)" : "transparent",
                    color: active ? "var(--bg-primary)" : "var(--text-secondary)",
                  }}
                >
                  <span className="truncate">{sec.title}</span>
                  <span className="font-mono-num opacity-75">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Section Tools Picker */}
          <div className="card p-2 space-y-1">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Tools in this section
            </div>
            <div className="space-y-1 max-h-[420px] overflow-y-auto">
              {displayedTools.map((tool) => {
                const isSel = selectedTool?.id === tool.id;
                const eff = EFFECT_META[tool.effect];
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setSelectedTool(tool)}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer space-y-0.5 transition-colors"
                    style={{
                      background: isSel ? "var(--bg-hover)" : "transparent",
                      border: isSel ? "1px solid var(--accent)" : "1px solid transparent",
                    }}
                  >
                    <div className="font-bold flex items-center justify-between gap-1.5">
                      <span className="truncate">{tool.name}</span>
                      <span aria-hidden="true" title={eff.label}>
                        {eff.icon}
                      </span>
                    </div>
                    <div className="line-clamp-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {eff.label}
                      {tool.admin ? " · Admin" : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right Detail Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-4">
          {selectedTool ? (
            selectedTool.source === "toolkit" && selectedTool.toolkitTool ? (
              <ToolRunner
                tool={selectedTool.toolkitTool}
                prefs={prefs}
                presetParams={mod.id === "disks" ? diskPreset : undefined}
                onToast={onToast}
                onExecuted={onToolExecuted}
              />
            ) : selectedTool.legacyTool ? (
              <LegacyToolPanel
                tool={selectedTool.legacyTool}
                moduleDisplayName={mod.name}
                prefs={prefs}
                refreshIntervalMs={refreshIntervalMs}
                initialSymptom={initialSymptom}
                onToast={onToast}
                onOpenReports={onOpenReports}
                onOpenDiagnose={() => onOpenModule("diagnose")}
                onExecuted={onToolExecuted}
              />
            ) : null
          ) : (
            <div className="card p-6 text-sm" style={{ color: "var(--text-muted)" }}>
              Select a tool from the left section list.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
