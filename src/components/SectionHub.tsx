import { useEffect, useState } from "react";
import type { ModuleId } from "../data/modules";
import type { ProblemGroupId } from "../data/problemGroups";
import type { AppPreferences } from "../i18n/translations";
import BulkUninstaller from "./BulkUninstaller";
import ModuleWorkspace from "./ModuleWorkspace";
import ProblemsHub from "./ProblemsHub";
import ReportsHub from "./ReportsHub";

export type GroupedHubId = "hardware" | "apps_clean" | "drives_fix" | "security_net" | "buy_sell";

interface HubSubTab {
  id: string;
  label: string;
  kind: "module" | "uninstaller" | "problems" | "reports";
  moduleIds?: ModuleId[];
  moduleLabels?: string[];
}

interface HubConfig {
  title: string;
  subtitle: string;
  accent: string;
  gradient: string;
  tabs: HubSubTab[];
}

export const HUB_CONFIGS: Record<GroupedHubId, HubConfig> = {
  hardware: {
    title: "Hardware",
    subtitle: "Test every part of your laptop — just like 3uTools for PC.",
    accent: "#3b82f6",
    gradient: "linear-gradient(135deg, #3b82f6, #6366f1)",
    tabs: [
      { id: "auto", label: "Auto Check (71)", kind: "module", moduleIds: ["diagnose"] },
      { id: "media", label: "Screen & Sound", kind: "module", moduleIds: ["media_input"] },
      {
        id: "battery_heat",
        label: "Battery & Heat",
        kind: "module",
        moduleIds: ["battery", "thermals"],
        moduleLabels: ["Battery & Power", "Heat & Fans"],
      },
      { id: "speed", label: "Speed Test", kind: "module", moduleIds: ["benchmark"] },
      { id: "sensors", label: "Live Sensors", kind: "module", moduleIds: ["monitor"] },
      { id: "specs", label: "My Specs", kind: "module", moduleIds: ["system_info"] },
    ],
  },
  apps_clean: {
    title: "Apps & Clean",
    subtitle: "Bulk-uninstall programs, remove leftover files, and speed up startup.",
    accent: "#8b5cf6",
    gradient: "linear-gradient(135deg, #8b5cf6, #6366f1)",
    tabs: [
      { id: "uninstall", label: "Bulk Uninstaller", kind: "uninstaller" },
      { id: "files", label: "Junk & Duplicates", kind: "module", moduleIds: ["files"] },
      { id: "startup", label: "Startup Apps", kind: "module", moduleIds: ["startup"] },
      { id: "updates", label: "App Updates", kind: "module", moduleIds: ["apps"] },
    ],
  },
  drives_fix: {
    title: "Drives & Fix",
    subtitle: "Format or partition drives safely, repair Windows, and back up drivers.",
    accent: "#06b6d4",
    gradient: "linear-gradient(135deg, #06b6d4, #0ea5e9)",
    tabs: [
      { id: "drives", label: "Drives & Partitions", kind: "module", moduleIds: ["disks"] },
      { id: "repair", label: "Fix Windows", kind: "module", moduleIds: ["repair"] },
      { id: "drivers", label: "Drivers", kind: "module", moduleIds: ["drivers"] },
      {
        id: "backup",
        label: "Backup & Recovery",
        kind: "module",
        moduleIds: ["backup", "rescue"],
        moduleLabels: ["Backup", "Recovery & Boot"],
      },
      { id: "issues", label: "Issues Found", kind: "problems" },
    ],
  },
  security_net: {
    title: "Security & Net",
    subtitle: "Check security locks, turn off tracking/ads, and fix Wi-Fi or DNS.",
    accent: "#10b981",
    gradient: "linear-gradient(135deg, #10b981, #14b8a6)",
    tabs: [
      { id: "security", label: "Security Scan", kind: "module", moduleIds: ["security"] },
      { id: "privacy", label: "Privacy Presets", kind: "module", moduleIds: ["privacy"] },
      { id: "network", label: "Wi-Fi & Internet", kind: "module", moduleIds: ["network"] },
    ],
  },
  buy_sell: {
    title: "Buy / Sell",
    subtitle: "Inspect a used laptop, check fair pricing & warranty, and export signed reports.",
    accent: "#ec4899",
    gradient: "linear-gradient(135deg, #ec4899, #f43f5e)",
    tabs: [
      { id: "buyer", label: "Used Laptop Guide", kind: "module", moduleIds: ["trade"] },
      { id: "reports", label: "Reports & Seal", kind: "reports" },
    ],
  },
};

export function findHubForModule(moduleId: ModuleId): { hub: GroupedHubId; tabId: string } {
  for (const [hubKey, cfg] of Object.entries(HUB_CONFIGS) as [GroupedHubId, HubConfig][]) {
    for (const tab of cfg.tabs) {
      if (tab.moduleIds?.includes(moduleId)) {
        return { hub: hubKey, tabId: tab.id };
      }
    }
  }
  return { hub: "hardware", tabId: "auto" };
}

interface SectionHubProps {
  hubId: GroupedHubId;
  initialTabId?: string;
  initialModuleId?: ModuleId;
  initialToolId?: string | null;
  initialSymptom?: ProblemGroupId | null;
  prefs: AppPreferences;
  refreshIntervalMs: number;
  pinnedModules: ModuleId[];
  onTogglePin: (moduleId: ModuleId) => void;
  onBackOverview: () => void;
  onOpenReports: () => void;
  onOpenModule: (moduleId: ModuleId) => void;
  onToolExecuted: (toolId: string) => void;
  onToast: (msg: string) => void;
}

export default function SectionHub({
  hubId,
  initialTabId,
  initialModuleId,
  initialToolId = null,
  initialSymptom = null,
  prefs,
  refreshIntervalMs,
  pinnedModules,
  onTogglePin,
  onBackOverview,
  onOpenReports,
  onOpenModule,
  onToolExecuted,
  onToast,
}: SectionHubProps) {
  const cfg = HUB_CONFIGS[hubId];
  const [activeTabId, setActiveTabId] = useState<string>(
    initialTabId && cfg.tabs.some((t) => t.id === initialTabId)
      ? initialTabId
      : cfg.tabs[0].id
  );
  const [subModuleId, setSubModuleId] = useState<ModuleId | null>(initialModuleId ?? null);

  useEffect(() => {
    const resolvedTab =
      initialTabId && cfg.tabs.some((t) => t.id === initialTabId)
        ? initialTabId
        : initialModuleId
          ? cfg.tabs.find((t) => t.moduleIds?.includes(initialModuleId))?.id ?? cfg.tabs[0].id
          : cfg.tabs[0].id;
    setActiveTabId(resolvedTab);
    setSubModuleId(initialModuleId ?? null);
  }, [hubId, initialTabId, initialModuleId, cfg]);

  const currentTab = cfg.tabs.find((t) => t.id === activeTabId) ?? cfg.tabs[0];
  const activeModId: ModuleId | null =
    currentTab.kind === "module" && currentTab.moduleIds?.length
      ? subModuleId && currentTab.moduleIds.includes(subModuleId)
        ? subModuleId
        : currentTab.moduleIds[0]
      : null;

  return (
    <div className="p-5 sm:p-7 max-w-7xl mx-auto space-y-5">
      {/* Unified Hub Header + Top Sub-Menu Tabs */}
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{cfg.title}</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            {cfg.subtitle}
          </p>
        </div>

        <div
          className="flex gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label={`${cfg.title} sub-menus`}
        >
          {cfg.tabs.map((tab) => {
            const active = tab.id === currentTab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTabId(tab.id);
                  setSubModuleId(tab.moduleIds?.[0] ?? null);
                }}
                className={`pill-tab shrink-0 py-2 px-4 text-xs ${active ? "pill-tab-active" : ""}`}
                style={active ? { background: cfg.gradient, color: "#ffffff" } : undefined}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Optional Secondary Switcher when a tab combines 2 related modules */}
        {currentTab.kind === "module" &&
          currentTab.moduleIds &&
          currentTab.moduleIds.length > 1 && (
            <div className="flex gap-2">
              {currentTab.moduleIds.map((mId, idx) => {
                const label = currentTab.moduleLabels?.[idx] ?? mId;
                const active = activeModId === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    onClick={() => setSubModuleId(mId)}
                    className={active ? "btn-secondary text-xs py-1.5 px-3 font-bold" : "text-xs py-1.5 px-3 cursor-pointer"}
                    style={
                      active
                        ? { borderColor: cfg.accent, color: cfg.accent }
                        : { color: "var(--text-muted)" }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
      </div>

      {/* Tab Body */}
      {currentTab.kind === "uninstaller" && <BulkUninstaller onToast={onToast} />}

      {currentTab.kind === "problems" && (
        <div className="-m-5 sm:-m-7">
          <ProblemsHub prefs={prefs} onToast={onToast} />
        </div>
      )}

      {currentTab.kind === "reports" && (
        <div className="-m-5 sm:-m-7">
          <ReportsHub prefs={prefs} onToast={onToast} />
        </div>
      )}

      {currentTab.kind === "module" && activeModId && (
        <ModuleWorkspace
          embedded
          moduleId={activeModId}
          initialToolId={initialModuleId === activeModId ? initialToolId : null}
          initialSymptom={initialSymptom}
          prefs={prefs}
          refreshIntervalMs={refreshIntervalMs}
          pinnedModules={pinnedModules}
          onTogglePin={onTogglePin}
          onBackHome={onBackOverview}
          onOpenReports={onOpenReports}
          onOpenModule={onOpenModule}
          onToolExecuted={onToolExecuted}
          onToast={onToast}
        />
      )}
    </div>
  );
}
