import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Pin, PinOff } from "lucide-react";
import { EFFECT_META, type ModuleId } from "../data/modules";
import type { ProblemGroupId } from "../data/problemGroups";
import {
  getToolkitModule,
  getToolsForModule,
  type UnifiedToolItem,
} from "../data/toolkit/catalog";
import { getModuleColor } from "../data/toolkit/moduleColors";
import { getSimpleModuleMeta } from "../data/toolkit/plainLabels";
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
  embedded?: boolean;
}

function effectLabelSimple(effect: string): { text: string; color: string } {
  if (effect === "erases_data") return { text: "Erases data", color: "var(--danger)" };
  if (effect === "changes_settings") return { text: "Changes setting", color: "var(--warning)" };
  return { text: "Safe check", color: "var(--success)" };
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
  embedded = false,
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
          <ArrowLeft size={14} aria-hidden="true" /> Back Home
        </button>
        <p className="mt-4 text-sm">Unknown category: {moduleId}</p>
      </div>
    );
  }

  const ModIcon = getModuleIcon(mod.icon);
  const modPal = getModuleColor(mod.id);
  const simple = getSimpleModuleMeta(mod.id);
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
    <div className={embedded ? "space-y-4" : "p-5 sm:p-7 max-w-7xl mx-auto space-y-5"}>
      {/* Simple Header (omitted when embedded inside SectionHub) */}
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="btn-secondary py-2 px-3 text-xs shrink-0"
              aria-label="Back to Home"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Home
            </button>
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: modPal.softBg }}
            >
              <ModIcon size={22} color={modPal.color} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                {simple.simpleName}
              </h1>
              <p className="text-xs sm:text-sm truncate" style={{ color: "var(--text-secondary)" }}>
                {simple.simpleDesc}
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
            {isPinned ? "Saved to Favorites" : "Add to Favorites"}
          </button>
        </div>
      )}

      {/* Horizontal Section Tabs (replaces the old double vertical sidebar!) */}
      <div
        className="flex gap-2 overflow-x-auto pb-1"
        role="tablist"
        aria-label={`${simple.simpleName} sections`}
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
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  const nextIdx = (idx + 1) % mod.sections.length;
                  handleSelectSection(mod.sections[nextIdx].id);
                  tabRefs.current[nextIdx]?.focus();
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  const prevIdx = (idx - 1 + mod.sections.length) % mod.sections.length;
                  handleSelectSection(mod.sections[prevIdx].id);
                  tabRefs.current[prevIdx]?.focus();
                }
              }}
              className={`pill-tab shrink-0 ${active ? "pill-tab-active" : ""}`}
              style={active ? { background: modPal.gradient, color: "#ffffff" } : undefined}
            >
              <span>{sec.title}</span>
              <span className="font-mono-num text-[11px] opacity-80">{count}</span>
            </button>
          );
        })}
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

      {/* Simple 2-Column Split: Single Tool List + Active Tool */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <aside className="w-full lg:w-72 shrink-0 card p-2.5 space-y-1 max-h-[560px] overflow-y-auto">
          {displayedTools.map((tool) => {
            const isSel = selectedTool?.id === tool.id;
            const eff = effectLabelSimple(tool.effect);
            const effTitle = EFFECT_META[tool.effect].label;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setSelectedTool(tool)}
                className="w-full text-left px-3.5 py-2.5 rounded-xl cursor-pointer space-y-0.5"
                style={{
                  background: isSel ? modPal.softBg : "transparent",
                  borderInlineStart: isSel ? `3px solid ${modPal.color}` : "3px solid transparent",
                }}
              >
                <div className="font-semibold text-[13.5px] leading-snug" style={{ color: isSel ? "var(--text-primary)" : "var(--text-secondary)" }}>
                  {tool.name}
                </div>
                <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }} title={effTitle}>
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: eff.color }} aria-hidden="true" />
                  <span>{eff.text}</span>
                  {tool.admin && <span>· Admin</span>}
                </div>
              </button>
            );
          })}
        </aside>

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
                moduleDisplayName={simple.simpleName}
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
              Pick a tool from the list on the left.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
