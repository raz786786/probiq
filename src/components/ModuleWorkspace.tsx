import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Pin, PinOff } from "lucide-react";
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
import { getModuleColor } from "../data/toolkit/moduleColors";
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

function effectColor(effect: string): string {
  if (effect === "erases_data") return "var(--danger)";
  if (effect === "changes_settings") return "var(--warning)";
  return "var(--success)";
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
  const modPal = getModuleColor(mod.id);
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
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5">
      {/* Clean Breadcrumb Header with Category Accent */}
      <div className="card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 relative overflow-hidden">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px]"
          style={{ background: modPal.gradient }}
        />
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="btn-secondary py-1.5 px-3 text-xs shrink-0"
            aria-label="Back to Launcher"
          >
            <ArrowLeft size={14} aria-hidden="true" /> Home
          </button>
          <ChevronRight size={14} color="var(--text-muted)" className="shrink-0 hidden sm:block" aria-hidden="true" />
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: modPal.softBg }}
          >
            <ModIcon size={21} color={modPal.color} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight flex flex-wrap items-center gap-2">
              <span className="truncate">{mod.name}</span>
              <span
                className="text-[11px] font-mono-num font-bold px-2.5 py-0.5 rounded-full shrink-0"
                style={{ background: modPal.softBg, color: modPal.color }}
              >
                {moduleTools.length} tools
              </span>
            </h1>
            <p className="text-xs mt-0.5 truncate" style={{ color: "var(--text-secondary)" }}>
              {mod.summary}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={isPinned}
          onClick={() => onTogglePin(mod.id)}
          className={isPinned ? "btn-primary py-1.5 px-3.5 text-xs shrink-0" : "btn-secondary py-1.5 px-3.5 text-xs shrink-0"}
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

      {/* Clean 2-Pane Workspace */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <aside className="w-full lg:w-72 shrink-0 card p-3 space-y-4">
          <div className="space-y-1">
            <div
              className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Sections
            </div>
            <div
              className="space-y-1"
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
                    className={`nav-item py-2 px-3 justify-between text-xs font-semibold ${active ? "nav-item-active" : ""}`}
                    style={
                      active
                        ? { background: modPal.softBg, borderInlineStartColor: modPal.color }
                        : undefined
                    }
                  >
                    <span className="truncate">{sec.title}</span>
                    <span
                      className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-full"
                      style={{
                        background: active ? "var(--bg-card)" : "var(--chip-bg)",
                        color: active ? modPal.color : "var(--text-muted)",
                      }}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t space-y-1.5" style={{ borderColor: "var(--border)" }}>
            <div
              className="px-2.5 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between"
              style={{ color: "var(--text-muted)" }}
            >
              <span>Tools in this section</span>
              <span className="font-mono-num">{displayedTools.length}</span>
            </div>
            <div className="space-y-1 max-h-[420px] overflow-y-auto pr-0.5">
              {displayedTools.map((tool) => {
                const isSel = selectedTool?.id === tool.id;
                const eff = EFFECT_META[tool.effect];
                const dotColor = effectColor(tool.effect);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setSelectedTool(tool)}
                    className="w-full text-left px-3 py-2.5 rounded-xl text-xs cursor-pointer space-y-1"
                    style={{
                      background: isSel ? "var(--bg-elevated)" : "transparent",
                      border: isSel ? `1px solid ${modPal.color}` : "1px solid transparent",
                    }}
                  >
                    <div className="font-semibold flex items-center justify-between gap-2">
                      <span className="truncate" style={{ color: isSel ? "var(--text-primary)" : "var(--text-secondary)" }}>
                        {tool.name}
                      </span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: dotColor }}
                        title={eff.label}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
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
